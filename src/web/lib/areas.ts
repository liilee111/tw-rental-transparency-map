/**
 * 行政區與村里統計資料（靜態 JSON，由 src/pipeline/build_public_data.py 產生）。
 *
 * 只包含政府實價登錄的成交租金（PoC：臺北市）。刊登租金與成交租金不合併（methodology §1）。
 * 市場行情不含社會住宅包租代管（另以參考數字顯示）；同一棟建物最多計 buildingCap 筆。
 * 主要比較單位是每坪月租金；月租金總額只作為參考。
 * 每個數字都附有樣本數；樣本不足時中位數為 null，不顯示數字。
 */
import areasJson from "@/data/generated/areas.json";
import sourcesJson from "@/data/generated/sources.json";

export type Stat = {
  /** 成交筆數。 */
  n: number;
  /** 不同建物數。 */
  buildings: number;
  /** 依建物加權後的樣本數（每棟最多計 buildingCap 筆）。 */
  effectiveN: number;
  /** 每坪租金樣本是否足夠（加權樣本數與建物數都達門檻）。 */
  sufficient: boolean;
  monthlyRentMedian: number | null;
  monthlyRentP25: number | null;
  monthlyRentP75: number | null;
  pingRentMedian: number | null;
  pingRentP25: number | null;
  pingRentP75: number | null;
  pingRentN: number;
  provisionalIndexMedian: number | null;
  provisionalIndexN: number;
};

/** 與相鄰里合併後的統計；`villages` 為合併的里 id（第一個是本里）。 */
export type PooledStat = Stat & { villages: number[] };

export type SocialHousingStat = { n: number; pingRentMedian: number | null };

export type DistrictArea = {
  name: string;
  position: [number, number] | null;
  total: { n: number; sufficient: boolean };
  byType: Record<string, Stat>;
  /** 社會住宅包租代管的參考數字（不列入市場行情）。 */
  socialHousing: Record<string, SocialHousingStat>;
};

export type VillageArea = {
  id: number;
  name: string;
  district: string;
  neighbours: number[];
  total: { n: number };
  byType: Record<string, Stat>;
  /** 本里樣本不足、合併相鄰里後足夠時才有。 */
  pooled: Record<string, PooledStat | null>;
};

type AreasFile = {
  minSample: number;
  minBuildings: number;
  buildingCap: number;
  methodVersion: string;
  period: { from: string; to: string; months: number };
  dataLeaseDates: { first: string | null; last: string | null };
  county: {
    slug: string;
    name: string;
    total: { n: number; sufficient: boolean };
    socialHousingN: number;
  };
  districts: DistrictArea[];
  villages: VillageArea[];
};

type SourcesFile = {
  methodVersion: string;
  generatedAt: string;
  sources: {
    id: string;
    name: string;
    rentType: string;
    coverage: string;
    license: string;
    rentDefinition: string;
    updatedAt: string;
  }[];
  notes: string[];
};

const areas = areasJson as unknown as AreasFile;
const sources = sourcesJson as SourcesFile;

export const MIN_SAMPLE = areas.minSample;
export const MIN_BUILDINGS = areas.minBuildings;
export const BUILDING_CAP = areas.buildingCap;
export const METHOD_VERSION = areas.methodVersion;
export const STAT_PERIOD = areas.period;
export const LEASE_DATE_RANGE = areas.dataLeaseDates;
export const SOCIAL_HOUSING_N = areas.county.socialHousingN;
/** 本網站統計資料的產生日期（YYYY-MM-DD）。 */
export const GENERATED_ON = sources.generatedAt.slice(0, 10);
export const SOURCES = sources.sources;
export const SOURCE_NOTES = sources.notes;

/** 取得某縣市的行政區統計；目前只有臺北市有資料。 */
export function getDistrictsForCounty(countySlug: string): DistrictArea[] {
  return countySlug === areas.county.slug ? areas.districts : [];
}

export function getDistrict(countySlug: string, name: string): DistrictArea | null {
  return getDistrictsForCounty(countySlug).find((d) => d.name === name) ?? null;
}

/** 某縣市所有村里；目前只有臺北市有資料。 */
export function getVillagesForCounty(countySlug: string): VillageArea[] {
  return countySlug === areas.county.slug ? areas.villages : [];
}

export function getCountyAreaTotal(countySlug: string): { n: number; sufficient: boolean } | null {
  return countySlug === areas.county.slug ? areas.county.total : null;
}
