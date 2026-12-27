#!/usr/bin/env bash
# Rebuild the public website data from the government transaction files (臺北市 PoC).
#
# Steps:
#   1. clean_rental_b.py               cleaning, exclusions, social-housing flag, statistics window
#   2. calculate_transaction_index.py  provisional facet scores (window records)
#   3. build_village_data.py           match lease addresses to house numbers and 村里 (match report)
#   4. build_db.py                     SQLite working database (data/db/tw_rental.sqlite)
#   5. build_public_data.py            website JSON (src/web/data/generated/), read from the database
#
# Inputs (not committed; see data/README):
#   data/raw/*-rental-records.csv                 every quarterly 實價登錄 租賃 file for 臺北市
#   data/raw/臺北市門牌位置數值資料_*.CSV            臺北市民政局 house numbers (latest file is used)
#   data/raw/G97_A_CAVLGE_P.shp                   臺北市 村里界 polygons (TWD97)
#
# The window ends at the latest lease date in the inputs and covers WINDOW_MONTHS months (default 18).
#
# Usage (from the repo root):
#   bash src/pipeline/run_public_pipeline.sh [WINDOW_MONTHS]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
WINDOW_MONTHS="${1:-18}"

python3 -I src/pipeline/clean_rental_b.py --out data/processed --window-months "$WINDOW_MONTHS" \
    data/raw/*-rental-records.csv

python3 -I src/pipeline/calculate_transaction_index.py --out data/processed \
    data/processed/rmfi_primary_b.csv

python3 -I src/pipeline/build_village_data.py > /dev/null
echo "village match report: data/processed/village_report.md"

python3 -I src/pipeline/build_db.py

# The stage CSVs above hold full addresses in plain text. The database now holds them encrypted,
# so the plain-text copies are removed. They are regenerated on the next run.
rm -f data/processed/rental_b_all_with_flags.csv data/processed/rmfi_primary_b.csv data/processed/lease_village_b.csv

python3 -I src/pipeline/build_public_data.py
