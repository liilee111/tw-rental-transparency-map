/**
 * ⚠️ 範例資料（非真實資料）
 *
 * 這是為了開發地圖互動與介面用的假資料：地址、座標與租金皆為虛構或約略位置，
 * 不代表任何真實建物或真實租金。正式資料上線前（需待資料來源與法律檢視，
 * 見 docs/architecture.md §7.2 與 docs/data-sources.md），請以真實資料取代此檔。
 */

export type PropertyType = "套房" | "雅房" | "整層住家" | "未提供";

export type Property = {
  id: string;
  /** 所屬縣市 slug，對應 lib/counties.ts。 */
  countySlug: string;
  address: string;
  /** [經度, 緯度] */
  position: [number, number];
  propertyType: PropertyType;
  /** 刊登租金（新臺幣／月）。刊登租金不等於實際成交租金（US-06）。 */
  listedRentPerMonth: number;
  /** 資料來源名稱。 */
  source: string;
  /** 資料更新日期（ISO 格式）。 */
  updatedAt: string;
};

export const SAMPLE_PROPERTIES: readonly Property[] = [
  {
    id: "sample-taipei-1",
    countySlug: "taipei",
    address: "臺北市大安區範例路1號",
    position: [121.5436, 25.0264],
    propertyType: "套房",
    listedRentPerMonth: 18000,
    source: "範例資料",
    updatedAt: "2026-11-01",
  },
  {
    id: "sample-taipei-2",
    countySlug: "taipei",
    address: "臺北市信義區範例路25號",
    position: [121.5645, 25.0334],
    propertyType: "雅房",
    listedRentPerMonth: 9500,
    source: "範例資料",
    updatedAt: "2026-11-01",
  },
  {
    id: "sample-new-taipei-1",
    countySlug: "new-taipei",
    address: "新北市板橋區範例路8號",
    position: [121.4635, 25.0137],
    propertyType: "整層住家",
    listedRentPerMonth: 26000,
    source: "範例資料",
    updatedAt: "2026-11-01",
  },
  {
    id: "sample-taichung-1",
    countySlug: "taichung",
    address: "臺中市西屯區範例路12號",
    position: [120.6512, 24.1812],
    propertyType: "套房",
    listedRentPerMonth: 13500,
    source: "範例資料",
    updatedAt: "2026-11-01",
  },
  {
    id: "sample-kaohsiung-1",
    countySlug: "kaohsiung",
    address: "高雄市前鎮區範例路3號",
    position: [120.3125, 22.6021],
    propertyType: "未提供",
    listedRentPerMonth: 11000,
    source: "範例資料",
    updatedAt: "2026-11-01",
  },
];
