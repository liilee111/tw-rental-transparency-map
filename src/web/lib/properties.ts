/**
 * 建物資料的型別與資料來源。
 *
 * 目前沒有任何建物資料（範例資料已移除）。臺北市試點的刊登租金資料匯入後，
 * 會填入 PROPERTIES；匯入流程與來源需先確認（見 docs/data-sources.md）。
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

export const PROPERTIES: readonly Property[] = [];
