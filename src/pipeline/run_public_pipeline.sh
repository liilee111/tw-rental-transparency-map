#!/usr/bin/env bash
# Rebuild the public website data from the government transaction files (臺北市 PoC).
#
# Steps:
#   1. clean_rental_b.py            cleaning and exclusions (data/processed/)
#   2. calculate_transaction_index.py  provisional facet scores (default window)
#   3. build_public_data.py         website JSON (src/web/data/generated/)
#
# Inputs (not committed; see data/README):
#   data/raw/2026Q1-rental-records.csv
#   data/raw/2026Q2-rental-records.csv
#   data/processed/district_geocoded_taipei.csv   (one-time geocoder run, district centres)
#
# Usage (from the repo root):
#   bash src/pipeline/run_public_pipeline.sh [YYYY-MM-DD]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
AS_OF="${1:-$(date +%Y-%m-%d)}"

python3 -I src/pipeline/clean_rental_b.py --out data/processed --as-of "$AS_OF" \
    data/raw/2026Q1-rental-records.csv data/raw/2026Q2-rental-records.csv

python3 -I src/pipeline/calculate_transaction_index.py --out data/processed \
    data/processed/rmfi_primary_b.csv

python3 -I src/pipeline/build_public_data.py --as-of "$AS_OF"
