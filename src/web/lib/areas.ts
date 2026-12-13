/**
 * 行政區統計資料（靜態 JSON，由 src/pipeline/build_public_data.py 產生）。
 *
 * 只包含政府實價登錄的成交租金（PoC：臺北市）。刊登租金與成交租金不合併（methodology §1）。
 * 每個數字都附有樣本數；樣本數低於 30 筆（minSample）時，中位數為 null，不顯示數字。
 */
import areasJson from "@/data/generated/areas.json";
import sourcesJson from "@/data/generated/sources.json";

export type Stat = {
  n: number;
  sufficient: boolean;
  monthlyRentMedian: number | null;
  monthlyRentP25: number | null;
  monthlyRentP75: number | null;
  pingRentMedian: number | null;
  pingRentN: number;
  provisionalIndexMedian: number | null;
  provisionalIndexN: number;
};

export type DistrictArea = {
  name: string;
  /** [經度, 緯度]；行政區中心點（OpenStreetMap，行政區精度）。 */
  position: [number, number] | null;
  total: { n: number; sufficient: boolean };
  byType: Record<string, Stat>;
};

/** 路段層級的統計。位置是路段中心點（約略），不是建物位置。 */
export type RoadArea = {
  name: string;
  district: string;
  /** [經度, 緯度] */
  position: [number, number];
  precision: string;
  total: { n: number };
  byType: Record<string, Stat>;
};

type AreasFile = {
  minSample: number;
  methodVersion: string;
  period: { from: string; to: string };
  dataLeaseDates: { first: string | null; last: string | null };
  county: { slug: string; name: string; total: { n: number; sufficient: boolean } };
  districts: DistrictArea[];
  roads: RoadArea[];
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
export const METHOD_VERSION = areas.methodVersion;
export const STAT_PERIOD = areas.period;
export const LEASE_DATE_RANGE = areas.dataLeaseDates;
export const SOURCES = sources.sources;
export const SOURCE_NOTES = sources.notes;

/** 取得某縣市的行政區統計；目前只有臺北市有資料。 */
export function getDistrictsForCounty(countySlug: string): DistrictArea[] {
  return countySlug === areas.county.slug ? areas.districts : [];
}

export function getDistrict(countySlug: string, name: string): DistrictArea | null {
  return getDistrictsForCounty(countySlug).find((d) => d.name === name) ?? null;
}

/** 某縣市某行政區內，有路段座標的路段。 */
export function getRoadsForDistrict(countySlug: string, district: string): RoadArea[] {
  if (countySlug !== areas.county.slug) return [];
  return areas.roads.filter((r) => r.district === district);
}

export function getCountyAreaTotal(countySlug: string): { n: number; sufficient: boolean } | null {
  return countySlug === areas.county.slug ? areas.county.total : null;
}
