import { COUNTIES, type County } from "./counties.ts";

/**
 * 將使用者輸入正規化，讓常見的寫法差異可以互相比對（US-01）：
 * - 全形英數轉半形（NFKC）
 * - 移除所有空白
 * - 「臺」視為「台」
 * - 英文字母轉小寫
 */
export function normalize(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/臺/g, "台")
    .toLowerCase();
}

/** 搜尋字串比對結果的優先順序，數字越小越前面。 */
const Rank = { Exact: 0, Prefix: 1, Substring: 2 } as const;
type Rank = (typeof Rank)[keyof typeof Rank];

function rankCandidate(candidate: string, query: string): Rank | null {
  if (candidate === query) return Rank.Exact;
  if (candidate.startsWith(query)) return Rank.Prefix;
  if (candidate.includes(query)) return Rank.Substring;
  return null;
}

/**
 * 依使用者輸入搜尋縣市。
 *
 * 「台北」「臺北」「台北市」「臺北市」都會找到臺北市；
 * 「新竹」會同時找到新竹市與新竹縣，「新竹縣」則只會找到新竹縣。
 *
 * 結果依符合程度排序（完全相同 → 開頭相同 → 包含），
 * 同一等級維持 COUNTIES 的順序。輸入為空時回傳空陣列。
 */
export function searchCounties(
  query: string,
  counties: readonly County[] = COUNTIES,
): County[] {
  const q = normalize(query);
  if (q === "") return [];

  const matches: { county: County; rank: Rank; index: number }[] = [];

  counties.forEach((county, index) => {
    let best: Rank | null = null;
    for (const candidate of [county.name, ...county.aliases]) {
      const rank = rankCandidate(normalize(candidate), q);
      if (rank !== null && (best === null || rank < best)) best = rank;
    }
    if (best !== null) matches.push({ county, rank: best, index });
  });

  return matches
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((match) => match.county);
}
