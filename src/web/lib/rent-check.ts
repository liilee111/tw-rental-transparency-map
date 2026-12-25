/**
 * 「這個租金落在市場什麼位置？」比較：把使用者的每坪月租金放到某區域、某房屋類型的成交每坪租金分布中。
 *
 * 比較單位是每坪月租金（月租金 ÷ 坪數），不是月租金總額。
 * 比較區域：村里 → 村里＋相鄰里 → 行政區，取第一個樣本足夠的（並告知使用者用了哪一個）。
 * 只有 P25、中位數、P75 三個值，所以只回報落在哪個區間，不推算精確百分位。
 * 這是比較工具，不是法律判斷或公平租金的認定。
 */
import type { PooledStat, Stat } from "./areas";

export type RentBand = "below" | "lowerMid" | "upperMid" | "above";

export type ComparisonArea = {
  scope: "village" | "pooled" | "district";
  name: string;
  stat: Stat;
  /** scope 為 pooled 時，合併的相鄰里數（不含本里）。 */
  neighboursUsed?: number;
};

export type RentComparison =
  | { ok: false; reason: "invalid" | "insufficient" }
  | {
      ok: true;
      band: RentBand;
      /** 使用者的每坪月租金（四捨五入到元）。 */
      pingRent: number;
      /** 與中位數的差距（%），正數＝高於中位數。四捨五入到整數。 */
      diffFromMedianPct: number;
      median: number;
      p25: number;
      p75: number;
      n: number;
      buildings: number;
    };

export const BAND_TEXT: Record<RentBand, string> = {
  below: "低於中間 50% 的範圍：至少約 75% 的比較樣本每坪租金比這個高",
  lowerMid: "在中間 50% 的範圍內，低於中位數",
  upperMid: "在中間 50% 的範圍內，高於或等於中位數",
  above: "高於中間 50% 的範圍：至少約 75% 的比較樣本每坪租金比這個低",
};

function hasPingStats(stat: Stat | undefined): stat is Stat & {
  pingRentMedian: number;
  pingRentP25: number;
  pingRentP75: number;
} {
  return Boolean(
    stat?.sufficient &&
      stat.pingRentMedian !== null &&
      stat.pingRentP25 !== null &&
      stat.pingRentP75 !== null,
  );
}

/**
 * 選擇比較區域：本里足夠 → 本里；否則與相鄰里合併後足夠 → 合併；否則 → 行政區。
 * 回傳 null 表示連行政區都沒有資料。
 */
export function chooseArea(
  village: {
    name: string;
    byType: Record<string, Stat>;
    pooled: Record<string, PooledStat | null>;
  } | null,
  district: { name: string; byType: Record<string, Stat> } | null,
  type: string,
): ComparisonArea | null {
  if (village && hasPingStats(village.byType[type])) {
    return { scope: "village", name: village.name, stat: village.byType[type] };
  }
  const pooled = village?.pooled[type];
  if (village && pooled && hasPingStats(pooled)) {
    return {
      scope: "pooled",
      name: village.name,
      stat: pooled,
      neighboursUsed: pooled.villages.length - 1,
    };
  }
  if (district && district.byType[type]) {
    return { scope: "district", name: district.name, stat: district.byType[type] };
  }
  return null;
}

export function compareRent(
  monthlyRent: number,
  ping: number,
  stat: Stat | undefined,
): RentComparison {
  if (!Number.isFinite(monthlyRent) || monthlyRent <= 0 || !Number.isFinite(ping) || ping <= 0) {
    return { ok: false, reason: "invalid" };
  }
  if (!hasPingStats(stat)) return { ok: false, reason: "insufficient" };

  const { pingRentMedian: median, pingRentP25: p25, pingRentP75: p75 } = stat;
  const pingRent = Math.round(monthlyRent / ping);

  let band: RentBand;
  if (pingRent < p25) band = "below";
  else if (pingRent < median) band = "lowerMid";
  else if (pingRent <= p75) band = "upperMid";
  else band = "above";

  return {
    ok: true,
    band,
    pingRent,
    diffFromMedianPct: Math.round(((pingRent - median) / median) * 100),
    median,
    p25,
    p75,
    n: stat.pingRentN,
    buildings: stat.buildings,
  };
}

/**
 * 位置條（0～1）：把 P25～P75 放在條的中段，兩端各留空間給範圍外的值。
 * 只用於畫圖，不代表百分位。
 */
export function barPosition(value: number, p25: number, p75: number): number {
  const span = p75 - p25 || 1;
  const lo = p25 - span; // 條的左端
  const hi = p75 + span; // 條的右端
  return Math.min(1, Math.max(0, (value - lo) / (hi - lo)));
}
