# 台灣租屋透明地圖
### Taiwan Rental Transparency Map

讓租屋市場資訊更透明，幫助租屋者了解台灣各地的租屋行情。

## 專案介紹

台灣租屋透明地圖是一個開源公民科技專案，希望透過資料整理與視覺化，讓租屋者更容易了解不同縣市的租屋市場資訊。

每一個租金數字都會附上**資料來源、租金類型、樣本數、統計期間與計算方法**，讓使用者知道這個數字從哪裡來、代表什麼、有哪些限制。

## 開發目標

- 提供縣市租屋資訊搜尋。
- 呈現租屋市場統計數據。
- 公開資料來源、更新時間與統計方法。
- 提升租屋市場資訊透明度。

## 開發進度

目前開發階段：**MVP 1（進行中）**

已完成的部分：

- 資料清理與統計流程（`src/pipeline/`），可產出網站使用的靜態資料。
- 網站（`src/web/`）：縣市搜尋、地址搜尋、地圖，以及統計方法頁。
- 每項統計會標示統計期間、資料整理日期與統計方法。

目前的限制：

- 僅有**臺北市**的資料，其他縣市尚未納入。
- 資料需手動執行更新流程，網站目前不會提醒資料已過期。

| 階段 | 目標 | 狀態 |
|---|---|---|
| MVP 1 | 縣市搜尋與基本租屋市場統計 | 進行中 |
| MVP 2 | 行政區資訊與租金分布 | 規劃中 |
| MVP 3 | 租金趨勢與區域比較 | 規劃中 |

後續規劃包括單一建物的資訊查詢，詳見[系統架構 §8](docs/architecture.md#8-分階段建置)。

## 文件

| 文件 | 內容 |
|---|---|
| [User Stories](docs/user-stories.md) | 使用者需求、驗收條件、各階段範圍 |
| [系統架構](docs/architecture.md) | 設計原則、技術選擇、資料模型、分階段建置 |
| [資料來源](docs/data-sources.md) | 各資料來源的授權、涵蓋範圍、更新頻率與限制 |
| [統計方法](docs/methodology.md) | 統計量、資料清理、最低樣本數、過期判定 |
| [參與貢獻](CONTRIBUTING.md) | 如何參與、工作流程、撰寫慣例 |

## 目錄結構

```
├── docs/          需求、架構、資料來源、統計方法
├── notebooks/     資料探索（第一步從這裡開始）
├── data/          原始資料與統計輸出（不提交到 git）
└── src/
    ├── pipeline/  Python 資料匯入與統計
    └── web/       Next.js 網站
```

各資料夾的用途與從哪裡開始，見 [CONTRIBUTING.md §6](CONTRIBUTING.md#6-開發環境)。

## 技術

| 用途 | 技術 |
|---|---|
| 資料匯入與統計 | Python + pandas |
| 網站 | Next.js（TypeScript） |
| 地圖 | MapLibre GL |
| 資料庫（後續階段） | PostgreSQL + PostGIS |

見[4](docs/architecture.md#4-技術選擇)。

## 如何參與

歡迎對租屋議題、開放資料、資料分析或網頁開發有興趣的朋友一起參與。

請先閱讀 [CONTRIBUTING.md](CONTRIBUTING.md)。有任何想法或建議，歡迎透過 [GitHub Issues](https://github.com/liilee111/tw-rental-transparency-map/issues) 提出。

[這裡](https://github.com/users/liilee111/projects/2)或點選上方選單的Projects，可以看到目前進度。

## 注意事項

本專案仍在早期開發階段，功能與資料來源可能持續調整。

**刊登租金不等於實際成交租金。** 本專案會盡可能清楚標示資料來源與限制，避免誤解租金資訊。

**實價登錄的租賃資料不是全部的租屋市場。** 房東與房客直接簽約的案件通常不需申報，統計結果可能偏向特定類型的物件，詳見[資料來源 §3.2](docs/data-sources.md#32-已知限制)。

## 本機開發環境 

以下指令都在 repo 根目錄執行，不需要先 `cd src/web`。

### 1. Install dependencies

```bash
npm install
```

會自動安裝 `src/web` 網站所需的套件。

### 2. Start the development server

```bash
npm run dev
```

啟動後，使用瀏覽器開啟：

http://localhost:3000

即可查看網站。

### 3. Other commands

| 指令 | 用途 |
|---|---|
| `npm test` | 執行測試 |
| `npm run lint` | 檢查程式碼風格 |
| `npm run build` | 建置正式版網站 |

### 4. 更新網站資料（後端，批次執行）

後端是批次處理程式，**不是伺服器**，不需要另外開一個終端機。網站讀取的是靜態 JSON（`src/web/data/generated/`），只有資料更新時才需要重新執行：

```bash
bash src/pipeline/run_public_pipeline.sh 2026-12-13
```

這個指令依序執行清理、指數計算，並輸出網站資料。最後的日期參數是計算的參考日期，預設為今天。

執行前需要：

- Python 3
- 原始資料放在 `data/raw/`（不提交到 git）：`2026Q1-rental-records.csv`、`2026Q2-rental-records.csv`
- `data/processed/district_geocoded_taipei.csv`（行政區中心點，一次性地理編碼的結果）
- 選用：`data/processed/road_geocoded_taipei.csv`（路段中心點）。沒有這個檔案時，網站不顯示路段標記，其他內容照常產生。

執行完成後，重新執行 `npm run dev`（或重新建置）即可看到更新後的資料。

**環境需求**： Node.js 和 npm，以及（更新資料時）Python 3

## 初步構想

![wireframe](docs/images/wireframe.png)


## 授權

- **程式碼**：[Apache License 2.0](LICENSE)
- **資料**：本專案發布的統計資料授權方式尚未決定，將依各資料來源的授權條款訂定。各來源的授權見[資料來源](docs/data-sources.md)。

