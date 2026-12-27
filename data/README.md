# 資料目錄與重建說明

這個資料夾放原始資料與管線的中間產物。`data/raw/` 與 `data/processed/` 內容不提交到 git（檔案大，且授權與是否可再發布需另外確認）。這份文件說明如何從原始 CSV 重建網站資料與 SQLite 資料庫。

## 1. 原始資料（`data/raw/`）

網站的統計只使用以下三組檔案：

| 檔案 | 來源 | 用途 |
|---|---|---|
| `2025Q1-rental-records.csv` ～ `2026Q2-rental-records.csv`（共 6 檔） | 內政部不動產交易實價查詢服務網，租賃案件（臺北市） | 租賃統計（實價登錄，成交租金） |
| `臺北市門牌位置數值資料_YYYYMMDD.CSV` | 臺北市民政局 | 門牌對應村里 |
| `G97_A_CAVLGE_P.shp`（連同 `.dbf`、`.shx` 等同名檔） | 內政部國土測繪中心村里界圖 | 村里多邊形 |

`data/raw/` 中的其他檔案（`202603-rental-market.csv`、`g0v-202604/`、`osm/`）不屬於網站的公開資料流程，run script 不會讀取。

管線會自動讀取 `data/raw/` 內所有 `*-rental-records.csv`，並把檔名記錄在 `window_b.json`。新增季度時只需放入新檔。

### 原始檔的 SHA-256

下表是重建時用來確認輸入檔相同的雜湊值。檢查方式：

```bash
shasum -a 256 data/raw/*-rental-records.csv data/raw/*.CSV
```

| 檔案 | SHA-256 |
|---|---|
| `2025Q1-rental-records.csv` | `ac7445e34a58770ae80eae36da843c29f1041c4b3b35ec525534e83bcbaafd26` |
| `2025Q2-rental-records.csv` | `8a5c46849dfd38e976801828d9e5d21d13ffa78f2147265ded2b0da261d29876` |
| `2025Q3-rental-records.csv` | `c6170d7b1aeef239a351f794ac290f65fb4779e89cb585c4dd4591058c08e6ed` |
| `2025Q4-rental-records.csv` | `ba0c37cdf5530cd40e80e17560e7b66806da3600f9dd247d33c85e1a710b86fd` |
| `202603-rental-market.csv` | `1abd4457e7c904314d7c17d873eee38854176a6d89d1ee06cb9c9e308b2f50de` |
| `2026Q1-rental-records.csv` | `fd9bc02894f12be678cf5b7163875005833369bd7ea5e1e0db71ac3b4980524b` |
| `2026Q2-rental-records.csv` | `532bb0155886e481c174bc7228044087992e61ca093fe4ac4950763980028f8c` |
| `臺北市門牌位置數值資料_20261202.CSV` | `d9f15cd5e77e19bd21dea5e87876fc140a48248b68c987ce565806effce42beb` |

## 2. 更新流程（目前採用：本機建置，提交 JSON）

1. 把新的季度 CSV 放入 `data/raw/`，並更新本文件中的雜湊值清單。
2. 在本機執行管線（見下方「重建步驟」）。
3. 確認 `build_public_data.py` 通過公開輸出檢查，並檢視 `src/web/data/generated/` 的變更。
4. 只提交 `src/web/data/generated/` 內的 JSON 與文件變更。`data/` 不提交。
5. 推送後由網站主機部署。主機不執行管線，也不需要資料庫或金鑰。

之後若改為伺服器自動建置，需另外決定金鑰如何在排程環境中保存。

### 2.1 重建步驟

```bash
# 1. 安裝 Python 相依套件（只需要一次）
pip install -r requirements.txt

# 1b. 建立加密金鑰（只需一次；寫入 .env，不會覆寫既有金鑰）
python3 -I src/pipeline/privacy.py --init

# 2. 確認 data/raw/ 內的檔案與上表的雜湊值相同

# 3. 執行管線（於專案根目錄）
bash src/pipeline/run_public_pipeline.sh          # 統計期間預設 18 個月
bash src/pipeline/run_public_pipeline.sh 12       # 或指定月數
```

管線依序執行：

| 步驟 | 腳本 | 輸入 | 輸出 |
|---|---|---|---|
| 1 | `clean_rental_b.py` | 6 個租賃 CSV | `data/processed/rmfi_primary_b.csv`、`rental_b_all_with_flags.csv`、`window_b.json`、`cleaning_report_b.md` |
| 2 | `calculate_transaction_index.py` | `rmfi_primary_b.csv` | `transaction_index_b.csv`、`transaction_index_b.md` |
| 3 | `build_village_data.py` | 門牌 CSV、村里界 `.shp`、`rmfi_primary_b.csv` | `lease_village_b.csv`、`taipei-villages.geojson`、`village_report.md` |
| 4 | `build_db.py` | 原始 CSV 與步驟 1–3 的輸出 | `data/db/tw_rental.sqlite` |
| 5 | `build_public_data.py` | SQLite 資料庫、`taipei-villages.geojson` | `src/web/data/generated/*.json` |

## 3. SQLite 資料庫（`data/db/tw_rental.sqlite`）

每次執行都會從頭重建，可隨時刪除後重新產生。所有欄位以文字儲存，與 CSV 內容一致。

| 資料表 | 內容 |
|---|---|
| `raw_rental_records` | 6 個租賃 CSV 的所有資料列（已略過英文表頭列），含 `source_file` |
| `raw_house_numbers` | 門牌 CSV 的所有資料列 |
| `rental_clean` | 清理後的全部租賃資料（含排除旗標） |
| `rmfi_primary` | 主要資料集（不含排除的資料） |
| `transaction_index` | 每筆資料的暫定三構面分數 |
| `lease_village_match` | 每筆租賃的門牌比對結果與村里 |
| `pipeline_meta` | 統計期間（`window_b` 的 JSON） |
| `import_log` | 每個匯入檔的 SHA-256 與資料列數 |

匯入時會檢查：`raw_rental_records` 與 `rental_clean` 的資料列數相同，且 `rmfi_primary` 的每筆資料在 `transaction_index` 與 `lease_village_match` 中都有對應列。檢查失敗時，建置會停止，不會產生不完整的資料庫。

敏感欄位以應用層加密儲存（見 [docs/privacy.md](../docs/privacy.md)），因此每次建置的密文不同；解密後的內容對同樣的輸入是相同的。

沒有 `.env` 金鑰或金鑰不符時，建置會停止，不會寫出不完整或明文的資料庫。

## 4. 驗證

- 管線輸出與目前提交的 `src/web/data/generated/*.json` 比對。`sources.json` 的 `generatedAt` 會隨執行時間改變，其餘欄位應完全相同。
- 比對方式：`cmp` 比對 `areas.json`、`taipei-districts.json`、`taipei-villages.json`。
- 統計方法（加權中位數與 P25／P75）仍在 Python 中計算，未改用 SQL 視窗函數。

## 5. 隱私

- `data/raw/` 與 `data/db/` 含完整門牌，不提交到 git，備份時必須加密。
- 金鑰在 `.env`（已列入 `.gitignore`），請另外備份金鑰。遺失金鑰時，用 `data/raw/` 重建即可，但需要新的金鑰。
- 管線結束時會刪除含明文地址的中間 CSV（`rental_b_all_with_flags.csv`、`rmfi_primary_b.csv`、`lease_village_b.csv`）。
- 完整說明見 [docs/privacy.md](../docs/privacy.md)。

## 6. 注意事項

- **最低樣本數：程式碼使用 10，方法文件（`docs/methodology.md` §5）為 30。** 在決定之前維持 10，這會影響網站上公開顯示的數字，需另行決定。
  - 實際門檻（10）：`build_public_data.py`（`MIN_SAMPLE`，網站統計與 `areas.json` 的 `minSample`）、`build_village_data.py`（`MIN_SAMPLE`，村里比較）、`clean_rental_b.py`（`MIN_SAMPLE`，報告用）、`clean_listings_a.py`（`MIN_SAMPLE`）、`calculate_transaction_index.py` 與 `calculate_rmfi_facets.py`（`MIN_COMPARABLE`，暫定分數的比較組）。
  - 文字寫死為 30：`calculate_transaction_index.py` 產生的 `transaction_index_b.md` 與方法說明（「≥30 筆」「不足 30 筆時放寬面積」），與實際門檻不符。
  - 網站透過 `src/web/lib/areas.ts` 讀取 `areas.json` 的 `minSample`（元件如 `district-panel.tsx` 由此匯入），因此網站顯示的門檻跟著管線的 10。
- 地址比對（`build_village_data.py`）目前沿用既有規則，未做改善。
