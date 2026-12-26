import { COUNTIES, type County } from "./counties.ts";
import { normalize } from "./county-search.ts";
import { PROPERTIES, type Property } from "./properties.ts";

/**
 * 在建物資料中，依地址尋找完全相符的建物（正規化後比對）。
 *
 * 比對採「完全相符」而非「包含」，避免「1號」誤中「12號」。
 * 查無資料時回傳 null。
 */
export function findPropertyByAddress(
  query: string,
  properties: readonly Property[] = PROPERTIES,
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
  // 去掉開頭的郵遞區號，例如「104臺北市…」
  const q = normalize(query).replace(/^\d+/, "");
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

/** 取得某縣市內的建物。 */
export function getPropertiesInCounty(
  countySlug: string,
  properties: readonly Property[] = PROPERTIES,
): Property[] {
  return properties.filter((p) => p.countySlug === countySlug);
}

/**
 * 從地址文字找出行政區與里。只比對文字，不做地理編碼，也不把地址傳到外部服務。
 *
 * - 地址寫了行政區 → 該行政區；另外寫了該區的里 → 同時回傳里。
 * - 只寫了里 → 里名在該縣市只有一個時才採用（例如「中央里」有兩個，回傳 null）。
 */
export function resolvePlaceFromAddress<V extends { name: string; district: string }>(
  query: string,
  districts: readonly { name: string }[],
  villages: readonly V[],
): { district: string; village: V | null } | null {
  const q = normalize(query);
  const district = districts.find((d) => q.includes(normalize(d.name)));
  const rest = district ? q.slice(q.indexOf(normalize(district.name)) + normalize(district.name).length) : q;
  const matches = villages.filter(
    (v) => (!district || v.district === district.name) && rest.includes(normalize(v.name)),
  );
  const village = matches.length === 1 ? matches[0] : null;
  if (district) return { district: district.name, village };
  return village ? { district: village.district, village } : null;
}
