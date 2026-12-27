# 隱私與資料安全

**相關文件：** [資料來源](data-sources.md)｜[系統架構](architecture.md)｜[資料目錄與重建](../data/README.md)

這份文件說明資料分成哪幾類、哪些欄位受保護、公開的 JSON 如何產生，以及檢查與金鑰的做法。

---

## 1. 三種資料層級

| 層級 | 位置 | 內容 | 是否公開 |
|---|---|---|---|
| **私有原始資料** | `data/raw/` | 政府提供的原始 CSV，含完整門牌 | 否。不提交到 git |
| **內部資料庫** | `data/db/tw_rental.sqlite` | 原始資料與中間結果；敏感欄位以應用層加密儲存 | 否。不提交到 git |
| **公開輸出** | `src/web/data/generated/*.json` | 區域統計與村里邊界 | 是（提交到 git，網站讀取） |

---

## 2. 欄位清單

### 2.1 私有且加密（資料庫內，以 `enc:v1:` 開頭的密文儲存）

加密規則定義在 [`src/pipeline/privacy.py`](../src/pipeline/privacy.py) 的 `SENSITIVE_COLUMNS`。

| 資料表 | 欄位 | 內容 | 用途 |
|---|---|---|---|
| `raw_rental_records` | `土地位置建物門牌` | 租賃案件的完整門牌 | 門牌比對 |
| `raw_rental_records` | `備註` | 自由文字（可能含親友關係等資訊） | 排除特殊關係交易 |
| `raw_house_numbers` | `街路段`、`巷`、`弄`、`號` | 門牌各部分 | 門牌比對 |
| `raw_house_numbers` | `橫座標`、`縱座標` | 門牌座標（TWD97） | 村里判定 |
| `rental_clean` | `address`、`raw_土地位置建物門牌`、`raw_備註` | 清理後的地址與原始副本 | 統計前的清理 |
| `rmfi_primary` | `address` | 清理後的完整地址 | 門牌比對 |
| `lease_village_match` | `lng`、`lat` | 每筆租賃對應的門牌座標（WGS84） | 依建物分組（見 §4） |

### 2.2 內部使用，不加密，不公開

| 欄位 | 位置 | 說明 |
|---|---|---|
| `record_id`（即政府的 `編號`） | 所有資料表 | 跨資料表的連接鍵。加密會破壞連接，因此保留明文。單獨不足以識別地址，但不應公開 |
| `村里`、`鄉鎮市區代碼`、`village` | `raw_house_numbers`、`lease_village_match` | 行政區層級資訊，用於統計 |
| 租金、面積、日期、建物型態等統計欄位 | `rental_clean`、`rmfi_primary`、`transaction_index` | 用於統計，公開時只輸出彙總值 |

### 2.3 公開欄位

| 公開檔案 | 欄位 | 產生方式 |
|---|---|---|
| `areas.json` 頂層 | `minSample`、`minBuildings`、`buildingCap`、`methodVersion`、`period`、`dataLeaseDates` | 設定值與統計期間，不含資料列 |
| `areas.json` → `districts[]` | `name`、`total`、`byType`、`socialHousing` | `build_public_data.py`：每個行政區的計數與分位數。`position` 保留欄位，目前為 `null`，不含座標 |
| `areas.json` → `villages[]` | `id`、`name`、`district`、`neighbours`、`total`、`byType`、`pooled` | `build_public_data.py`：每個村里的計數與分位數，`pooled` 為合併相鄰里後的結果 |
| `taipei-villages.json` | `features[].properties.id`、`features[].geometry` | `build_village_data.py` 與 `build_public_data.py`：村里邊界多邊形（WGS84，簡化後）。邊界來自內政部村里界圖，屬公開資料 |
| `sources.json` | 來源名稱、統計期間、方法版本、產生時間 | `build_public_data.py`：不含資料列 |

`areas.json` 中的建物相關數字（`buildings`、`effectiveN`）只是計數。每筆單獨的租約或建物座標都不輸出。

公開檔案中**沒有**：完整地址、門牌號碼、單筆座標、`record_id`、`備註`、`編號`。

---

## 3. 公開輸出的檢查

`build_public_data.py` 在寫入任何 JSON 前會檢查（`check_public_safe`）：

- 不得出現禁止的鍵名（`lng`、`lat`、`address`、`record_id`、`備註`、`編號`、`號`、`巷`、`弄` 等）。
- 不得出現像門牌號碼的文字（例如「12號」「3巷」「5弄」或「路 12」）。

違反任一條時，建置會停止，不會寫出檔案。

---

## 4. 建物的處理

同一棟建物最多計 3 筆（`BUILDING_CAP`），以門牌座標判定建物。座標只在記憶體中解密並用於分組，**不會寫入公開檔案**。

任何未來的建物層級公開頁面，都只能顯示到村里層級，且沿用 `MIN_BUILDINGS = 3` 的門檻，少於 3 棟建物的格子不顯示。

---

## 5. 金鑰

- 金鑰存放於專案根目錄的 `.env`，格式為 `TW_RENTAL_DATA_KEY=<金鑰>`。`.env` 已列入 `.gitignore`，不會進入 git。
- 檔案權限為僅擁有者可讀寫（`600`）。
- 金鑰不寫入程式碼、資料庫、公開 JSON，也不傳到前端。
- 建立金鑰（只需一次，不會覆寫既有金鑰）：

```bash
python3 -I src/pipeline/privacy.py --init
```

- **金鑰遺失或更換**：用舊金鑰加密的資料庫將無法解密。這時重新執行管線即可，因為資料庫可由 `data/raw/` 重建。
- **備份金鑰**：請另外保存（例如密碼管理器），不要與資料庫放在同一處。

---

## 6. 備份

- 資料庫與 `data/raw/` 含完整門牌，備份時必須加密。
- 加密備份的金鑰須與資料金鑰分開保存。
- 不要把未加密的備份放入 git、雲端同步資料夾或公開分享。

---

## 7. 報告與中間檔

- `data/processed/village_report.md` 的未對應地址範例只保留路名，門牌號碼以「（號碼已遮罩）」取代。完整地址仍在資料庫中。
- 管線的中間 CSV（`rental_b_all_with_flags.csv`、`rmfi_primary_b.csv`、`lease_village_b.csv`）含明文地址，於匯入資料庫後由 `run_public_pipeline.sh` 刪除，下次執行會重新產生。
- 未被管線使用的舊檔案（如 `pilot_*.csv`、`house_sample_50.csv`）可能含明文地址，不應公開。

---

## 8. 目前的限制

- 欄位加密是應用層加密。能讀取 `.env` 的人可以解密資料庫。保護重點在於不讓金鑰與資料庫一起外流，並保護備份。
- `record_id` 為政府的案件編號，保留明文以維持連接。它本身不含地址，但與原始資料結合可能追溯到案件。
- 村里層級的統計仍可能在小樣本時推測出個別租約。門檻（`MIN_SAMPLE`、`MIN_BUILDINGS`）是控制這個風險的主要方式。
