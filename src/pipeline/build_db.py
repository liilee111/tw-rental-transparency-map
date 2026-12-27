#!/usr/bin/env python3
"""Rebuild the SQLite working database (data/db/tw_rental.sqlite) from the inputs and stage outputs.

Run after the cleaning, index and village-matching stages, before build_public_data.py.

Imported tables (every value is stored as TEXT, exactly as read from the CSV):

    raw_rental_records   every data row of data/raw/*-rental-records.csv (English header rows skipped)
    raw_house_numbers    data/raw/臺北市門牌位置數值資料_*.CSV
    rental_clean         data/processed/rental_b_all_with_flags.csv   (all rows, with exclusion flags)
    rmfi_primary         data/processed/rmfi_primary_b.csv            (primary dataset)
    transaction_index    data/processed/transaction_index_b.csv
    lease_village_match  data/processed/lease_village_b.csv
    pipeline_meta        key/value JSON (statistics window from window_b.json)
    import_log           one row per imported file: SHA-256 and row count

The database is rebuilt from scratch on every run, so it can be deleted and regenerated at any time.
The original CSV files are only read, never written.

Usage (from the repo root):
    python3 -I src/pipeline/build_db.py [--db PATH]
"""
import argparse
import glob
import hashlib
import json
import os
import sqlite3
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))  # run with -I, so add this folder explicitly
import privacy  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"
PROCESSED = ROOT / "data" / "processed"
DEFAULT_DB = ROOT / "data" / "db" / "tw_rental.sqlite"

ENGLISH_HEADER_MARKER = "The villages and towns urban district"  # second row of each 實價登錄 export

# (table name, path relative to PROCESSED) for the stage outputs that are imported as-is.
STAGE_TABLES = [
    ("rental_clean", "rental_b_all_with_flags.csv"),
    ("rmfi_primary", "rmfi_primary_b.csv"),
    ("transaction_index", "transaction_index_b.csv"),
    ("lease_village_match", "lease_village_b.csv"),
]
# Tables that must have one row per record_id (build_public_data.py indexes them by record_id).
UNIQUE_RECORD_ID = {"rental_clean", "rmfi_primary", "transaction_index", "lease_village_match"}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def read_text_csv(path: Path, encoding: str) -> tuple[pd.DataFrame, int]:
    """Read a CSV as text. Returns (frame, number of English header rows skipped)."""
    df = pd.read_csv(path, dtype=str, keep_default_na=False, na_filter=False, encoding=encoding)
    df.columns = [c.strip() for c in df.columns]
    df = df.fillna("")
    skipped = 0
    if len(df.columns) and not df.empty:
        is_marker = df.iloc[:, 0].str.strip() == ENGLISH_HEADER_MARKER
        skipped = int(is_marker.sum())
        df = df[~is_marker]
    return df.reset_index(drop=True), skipped


def protect(table: str, df: pd.DataFrame) -> pd.DataFrame:
    """Encrypt the sensitive columns of a table (see privacy.SENSITIVE_COLUMNS). Other columns are untouched."""
    df = df.copy()
    for col in privacy.SENSITIVE_COLUMNS.get(table, []):
        if col not in df.columns:
            raise SystemExit(f"{table}: expected sensitive column {col!r} is missing")
        cache: dict[str, str] = {}  # addresses repeat a lot; encrypt each distinct value once
        df[col] = df[col].map(lambda v: cache[v] if v in cache else cache.setdefault(v, privacy.encrypt(v)))
    return df


def import_frame(conn, table: str, df: pd.DataFrame, source: str, digest: str, log: list) -> None:
    df = protect(table, df)
    df.to_sql(table, conn, if_exists="replace", index=False, chunksize=10000)
    if table in UNIQUE_RECORD_ID:
        conn.execute(f'CREATE UNIQUE INDEX "ux_{table}_record_id" ON "{table}" (record_id)')
    log.append((table, source, digest, len(df)))
    print(f"  {table:<22} {len(df):>8} rows  <- {source}")


def build(db_path: Path) -> None:
    tmp = db_path.with_suffix(".tmp")
    if tmp.exists():
        tmp.unlink()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(tmp)
    log: list[tuple[str, str, str, int]] = []

    try:
        print("raw inputs:")
        raw_frames = []
        for path in sorted(RAW.glob("*-rental-records.csv")):
            df, skipped = read_text_csv(path, "utf-8-sig")
            df.insert(0, "source_file", path.name)
            raw_frames.append(df)
            log.append(("raw_rental_records", path.name, sha256(path), len(df)))
            print(f"  {path.name:<30} {len(df):>8} data rows  ({skipped} English header row skipped)")
        raw_all = protect("raw_rental_records", pd.concat(raw_frames, ignore_index=True))
        raw_all.to_sql("raw_rental_records", conn, if_exists="replace", index=False, chunksize=10000)
        print(f"  {'raw_rental_records':<22} {len(raw_all):>8} rows total")

        addr_files = sorted(glob.glob(str(RAW / "臺北市門牌位置數值資料_*.CSV")))
        if not addr_files:
            sys.exit("missing data/raw/臺北市門牌位置數值資料_*.CSV")
        addr = Path(addr_files[-1])
        addr_df, _ = read_text_csv(addr, "utf-8-sig")
        import_frame(conn, "raw_house_numbers", addr_df, addr.name, sha256(addr), log)

        for table, name in STAGE_TABLES:
            path = PROCESSED / name
            if not path.exists():
                sys.exit(f"missing {path.relative_to(ROOT)}: run the pipeline stages before build_db.py")
            df, _ = read_text_csv(path, "utf-8")
            import_frame(conn, table, df, name, sha256(path), log)

        window_path = PROCESSED / "window_b.json"
        conn.execute("CREATE TABLE pipeline_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        conn.execute(
            "INSERT INTO pipeline_meta (key, value) VALUES (?, ?)",
            ("window_b", json.dumps(json.loads(window_path.read_text(encoding="utf-8")), ensure_ascii=False)),
        )
        log.append(("pipeline_meta", window_path.name, sha256(window_path), 1))

        conn.execute("CREATE TABLE import_log (table_name TEXT, source TEXT, sha256 TEXT, row_count INTEGER)")
        conn.executemany("INSERT INTO import_log VALUES (?, ?, ?, ?)", log)

        check(conn)
        conn.commit()
    finally:
        conn.close()

    os.replace(tmp, db_path)
    print(f"wrote {db_path}")


def check(conn) -> None:
    """Cross-table consistency checks. Any failure stops the build."""
    def count(sql: str) -> int:
        return conn.execute(sql).fetchone()[0]

    raw_n = count("SELECT COUNT(*) FROM raw_rental_records")
    clean_n = count("SELECT COUNT(*) FROM rental_clean")
    if raw_n != clean_n:
        raise SystemExit(f"row count mismatch: raw_rental_records={raw_n} rental_clean={clean_n}")

    # Every primary record must have a transaction-index row and a village-match row.
    primary_n = count("SELECT COUNT(*) FROM rmfi_primary")
    for table in ("transaction_index", "lease_village_match"):
        matched = count(
            f'SELECT COUNT(*) FROM rmfi_primary p WHERE EXISTS '
            f'(SELECT 1 FROM "{table}" t WHERE t.record_id = p.record_id)'
        )
        if matched != primary_n:
            raise SystemExit(f"{table}: {matched} of {primary_n} primary records have a row")

    print(f"checks passed: raw={raw_n} rental_clean={clean_n} rmfi_primary={primary_n}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--db", default=str(DEFAULT_DB), help="output database path")
    args = ap.parse_args()
    build(Path(args.db))


if __name__ == "__main__":
    main()
