/**
 * 地圖上色用的資料與樣式：村里面（主要）＋行政區界線與名稱。
 *
 * 行政區邊界：內政部 鄉鎮市區界線（經 taiwan-atlas 轉換），src/pipeline/build_district_boundaries.py 產生。
 * 村里邊界：內政部 村里界（臺北市），src/pipeline/build_public_data.py 簡化後輸出。
 * 顏色只代表價格：依所選房屋類型的「每坪月租金中位數」上色，淺藍＝較低、深藍＝較高。
 * 里的數字優先用本里，樣本不足時用「本里＋相鄰里」，仍不足為灰色（比較時改用行政區）。
 * 是否合併不在地圖上標示（多數里都是），改在滑過與面板中說明；也不用深淺表示，避免看起來像租金低。
 * 不同房屋類型不合併計算（methodology §1），所以一次只顯示一種類型。
 */
import boundariesJson from "@/data/generated/taipei-districts.json";
import villageShapesJson from "@/data/generated/taipei-villages.json";
import type { DistrictArea, Stat, VillageArea } from "@/lib/areas";

export type RentType = "套房" | "雅房" | "整棟／整戶及其他";

export const RENT_TYPES: readonly { key: RentType; label: string }[] = [
  { key: "套房", label: "套房" },
  { key: "雅房", label: "雅房" },
  { key: "整棟／整戶及其他", label: "整層／整棟" },
];

export function rentTypeLabel(type: RentType): string {
  return RENT_TYPES.find((t) => t.key === type)?.label ?? type;
}

/**
 * 由淺到深的單一色相（藍），淺色＝較便宜，深色＝較貴。
 * 最淺的一階仍是明顯的藍色，才不會和「資料不足」的灰色混淆。
 */
export const RAMP = ["#a8d0f5", "#6aa9ec", "#3579dc", "#1f4fb0", "#172f75"] as const;
export const NO_DATA_COLOR = "#d4d4d8";

type Polygon = { type: "Polygon"; coordinates: number[][][] };
type Geometry = Polygon | { type: "MultiPolygon"; coordinates: number[][][][] };

const districtShapes = (
  boundariesJson as unknown as {
    features: { properties: { name: string }; geometry: Geometry }[];
  }
).features;

const villageShapes = new Map(
  (
    villageShapesJson as unknown as {
      features: { properties: { id: number }; geometry: Polygon }[];
    }
  ).features.map((f) => [f.properties.id, f.geometry]),
);

const thousands = new Intl.NumberFormat("zh-TW");

/** 例：1819 → "1,819" */
export function formatNumber(v: number): string {
  return thousands.format(v);
}

/** 每坪租金標籤，例：1819 → "1,819 元/坪" */
export function formatPing(v: number): string {
  return `${thousands.format(v)} 元/坪`;
}

export function formatWan(rent: number): string {
  return `${(rent / 10000).toFixed(1)}萬`;
}

/** 有足夠樣本時回傳每坪租金中位數，否則 null。 */
export function pingMedian(stat: Stat | null | undefined): number | null {
  return stat?.sufficient && stat.pingRentMedian !== null ? stat.pingRentMedian : null;
}

/** 某里某類型在地圖上顯示的數字：本里足夠用本里，否則用合併相鄰里的數字。 */
export function villageDisplay(
  v: VillageArea,
  type: RentType,
): { median: number; pooled: boolean; stat: Stat } | null {
  const own = v.byType[type];
  const ownMedian = pingMedian(own);
  if (ownMedian !== null) return { median: ownMedian, pooled: false, stat: own };
  const pooled = v.pooled[type];
  const pooledMedian = pingMedian(pooled);
  if (pooled && pooledMedian !== null) return { median: pooledMedian, pooled: true, stat: pooled };
  return null;
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/**
 * 色階範圍：所有里（本里或合併）與行政區的每坪中位數取 P5～P95，避免少數極端值拉開色階。
 * 超出範圍的值使用兩端的顏色。
 */
export function colorRange(
  districts: readonly DistrictArea[],
  villages: readonly VillageArea[],
  type: RentType,
): { min: number; max: number } | null {
  const values = [
    ...districts.map((d) => pingMedian(d.byType[type])),
    ...villages.map((v) => villageDisplay(v, type)?.median ?? null),
  ]
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  if (values.length === 0) return null;
  return {
    min: Math.round(quantile(values, 0.05)),
    max: Math.round(quantile(values, 0.95)),
  };
}

/** 行政區面：界線與名稱（不上色，顏色由村里呈現）。 */
export function buildDistrictFeatures(districts: readonly DistrictArea[]) {
  const names = new Set(districts.map((d) => d.name));
  return {
    type: "FeatureCollection" as const,
    features: districtShapes
      .filter((f) => names.has(f.properties.name))
      .map((f) => ({
        type: "Feature" as const,
        properties: { name: f.properties.name },
        geometry: f.geometry,
      })),
  };
}

/** 村里面：有 `median` 才上色；`pooled` = 1 表示用了相鄰里合併的數字。 */
export function buildVillageFeatures(villages: readonly VillageArea[], type: RentType) {
  return {
    type: "FeatureCollection" as const,
    features: villages.flatMap((v) => {
      const geometry = villageShapes.get(v.id);
      if (!geometry) return [];
      const shown = villageDisplay(v, type);
      const properties: Record<string, string | number> = {
        id: v.id,
        name: v.name,
        district: v.district,
        pooled: shown?.pooled ? 1 : 0,
        n: shown?.stat.pingRentN ?? v.byType[type]?.pingRentN ?? 0,
      };
      if (shown) properties.median = shown.median;
      return [{ type: "Feature" as const, id: v.id, properties, geometry }];
    }),
  };
}

/** 色階的分界值：在 min～max 之間平均切成 RAMP.length 段。 */
export function rampStops(range: { min: number; max: number }): number[] {
  const { min, max } = range;
  if (max === min) return RAMP.map(() => min);
  return RAMP.map((_, i) => min + ((max - min) * i) / (RAMP.length - 1));
}

/** MapLibre 顏色表達式：有 median 依色階上色，否則灰色。 */
export function colorExpression(range: { min: number; max: number } | null): unknown {
  if (!range || range.min === range.max) {
    return ["case", ["has", "median"], RAMP[2], NO_DATA_COLOR];
  }
  const stops = rampStops(range).flatMap((v, i) => [v, RAMP[i]]);
  return [
    "case",
    ["has", "median"],
    ["interpolate", ["linear"], ["get", "median"], ...stops],
    NO_DATA_COLOR,
  ];
}

function boundsOf(rings: number[][][]): [[number, number], [number, number]] | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const ring of rings) {
    for (const [x, y] of ring) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return Number.isFinite(minX) ? [[minX, minY], [maxX, maxY]] : null;
}

/** 臺北市範圍（由行政區邊界計算），用於縣市模式的鏡頭。 */
export function boundariesBounds(): [[number, number], [number, number]] | null {
  return boundsOf(
    districtShapes.flatMap((f) =>
      f.geometry.type === "Polygon" ? f.geometry.coordinates : f.geometry.coordinates.flat(),
    ),
  );
}

/** 某行政區的範圍，用於搜尋或選取行政區時移動鏡頭。 */
export function districtBounds(name: string): [[number, number], [number, number]] | null {
  const g = districtShapes.find((f) => f.properties.name === name)?.geometry;
  if (!g) return null;
  return boundsOf(g.type === "Polygon" ? g.coordinates : g.coordinates.flat());
}

/** 某里的範圍，用於從下拉選單選里時移動鏡頭。 */
export function villageBounds(id: number): [[number, number], [number, number]] | null {
  const g = villageShapes.get(id);
  return g ? boundsOf(g.coordinates) : null;
}
