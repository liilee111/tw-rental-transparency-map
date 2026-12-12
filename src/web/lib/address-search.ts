import { COUNTIES, type County } from "./counties.ts";
import { normalize } from "./county-search.ts";
import { SAMPLE_PROPERTIES, type Property } from "./sample-properties.ts";

/**
 * 在建物資料中，依地址尋找完全相符的建物（正規化後比對）。
 *
 * 比對採「完全相符」而非「包含」，避免「範例路1號」誤中「範例路12號」。
 * 查無資料時回傳 null。
 */
export function findPropertyByAddress(
  query: string,
  properties: readonly Property[] = SAMPLE_PROPERTIES,
): Property | null {
  const q = normalize(query);
  if (q === "") return null;
  return properties.find((p) => normalize(p.address) === q) ?? null;
}

/**
 * 從地址開頭判斷所屬縣市，用於「查無此地址時退回附近區域」。
 *
 * - 先比對完整名稱或別名（例如「新竹縣」「臺北市」「馬祖」）。
 * - 若只寫了簡稱（例如「新竹」），且只對應到一個縣市才採用；
 *   「新竹」同時對應新竹市與新竹縣，此時回傳 null。
 * - 無法判斷時回傳 null。
 */
export function resolveCountyFromAddress(
  query: string,
  counties: readonly County[] = COUNTIES,
): County | null {
  const q = normalize(query);
  if (q === "") return null;

  // 1. 完整名稱或別名開頭：取最長的符合者（避免短名稱搶先）
  let bestFull: { county: County; length: number } | null = null;
  for (const county of counties) {
    for (const candidate of [county.name, ...county.aliases]) {
      const c = normalize(candidate);
      if (q.startsWith(c) && (!bestFull || c.length > bestFull.length)) {
        bestFull = { county, length: c.length };
      }
    }
  }
  if (bestFull) return bestFull.county;

  // 2. 簡稱（去掉「市／縣」）開頭：只有唯一對應時才採用
  const shortMatches = counties.filter((county) => {
    const short = normalize(county.name.replace(/[市縣]$/, ""));
    return short !== "" && q.startsWith(short);
  });
  return shortMatches.length === 1 ? shortMatches[0] : null;
}

/** 取得某縣市內的範例建物。 */
export function getPropertiesInCounty(
  countySlug: string,
  properties: readonly Property[] = SAMPLE_PROPERTIES,
): Property[] {
  return properties.filter((p) => p.countySlug === countySlug);
}
