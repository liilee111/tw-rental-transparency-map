#!/usr/bin/env python3
"""Application-level encryption for the sensitive columns of the internal database.

Only the columns listed in SENSITIVE_COLUMNS are encrypted (Fernet: AES-128-CBC + HMAC-SHA256).
Everything else stays readable, so the public exports and the statistics do not change.

Key:
    Stored in the git-ignored file .env at the repo root, as TW_RENTAL_DATA_KEY=<key>.
    The environment variable of the same name takes precedence.
    The key is never printed, never committed, and never written into the database or the public JSON.

Create the key once (does not overwrite an existing key):
    python3 -I src/pipeline/privacy.py --init

Encrypted values carry the prefix ENC_PREFIX. Empty strings stay empty, so existing
"is this value present?" checks keep working. decrypt() refuses plaintext in a column that
should be encrypted, so a missed encryption step fails loudly instead of leaking data.
"""
import argparse
import base64
import os
import stat
import sys
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ENV_PATH = ROOT / ".env"
KEY_NAME = "TW_RENTAL_DATA_KEY"
ENC_PREFIX = "enc:v1:"

# table -> columns that hold full addresses, remarks, or per-address coordinates
SENSITIVE_COLUMNS = {
    "raw_rental_records": ["土地位置建物門牌", "備註"],
    "raw_house_numbers": ["街路段", "巷", "弄", "號", "橫座標", "縱座標"],
    "rental_clean": ["address", "raw_土地位置建物門牌", "raw_備註"],
    "rmfi_primary": ["address"],
    "lease_village_match": ["lng", "lat"],
}


def _read_env_file(path: Path) -> dict:
    values = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        values[k.strip()] = v.strip().strip('"').strip("'")
    return values


@lru_cache(maxsize=1)
def _fernet():
    try:
        from cryptography.fernet import Fernet
    except ImportError:
        sys.exit("cryptography is not installed: pip install -r requirements.txt")
    key = os.environ.get(KEY_NAME) or _read_env_file(ENV_PATH).get(KEY_NAME)
    if not key:
        sys.exit(f"missing {KEY_NAME}: run `python3 -I src/pipeline/privacy.py --init` to create {ENV_PATH.name}")
    try:
        return Fernet(key.encode())
    except (ValueError, TypeError):
        sys.exit(f"{KEY_NAME} is not a valid Fernet key")


def encrypt(value: str) -> str:
    if value == "":
        return ""
    token = _fernet().encrypt(value.encode("utf-8")).decode("ascii")
    return ENC_PREFIX + token


def decrypt(value: str) -> str:
    if value == "":
        return ""
    if not value.startswith(ENC_PREFIX):
        raise ValueError("expected an encrypted value; found plaintext in a sensitive column")
    from cryptography.fernet import InvalidToken
    try:
        return _fernet().decrypt(value[len(ENC_PREFIX):].encode("ascii")).decode("utf-8")
    except InvalidToken:
        sys.exit(f"cannot decrypt: {KEY_NAME} does not match the key used to build this database")


def init_key(path: Path = ENV_PATH) -> None:
    """Create .env with a new key if no key exists. Never overwrites an existing key."""
    if _read_env_file(path).get(KEY_NAME):
        print(f"{KEY_NAME} already set in {path.name}; nothing changed")
        return
    from cryptography.fernet import Fernet
    key = Fernet.generate_key().decode("ascii")
    existing = path.read_text(encoding="utf-8") if path.exists() else ""
    if existing and not existing.endswith("\n"):
        existing += "\n"
    path.write_text(existing + f"{KEY_NAME}={key}\n", encoding="utf-8")
    os.chmod(path, stat.S_IRUSR | stat.S_IWUSR)  # owner read/write only
    print(f"created {KEY_NAME} in {path.name} (owner read/write only). Back this key up separately.")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--init", action="store_true", help="create the key in .env if missing")
    args = ap.parse_args()
    if args.init:
        init_key()
    else:
        ap.print_help()


if __name__ == "__main__":
    main()
