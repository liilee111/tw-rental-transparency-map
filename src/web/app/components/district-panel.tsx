import type { ReactNode } from "react";
import {
  BUILDING_CAP,
  GENERATED_ON,
  MIN_BUILDINGS,
  MIN_SAMPLE,
  STAT_PERIOD,
  type PooledStat,
  type SocialHousingStat,
  type Stat,
} from "@/lib/areas";
import { formatNumber, rentTypeLabel, type RentType } from "@/lib/district-map";

const ICONS = {
  building: "M4 21V4h10v17M14 9h6v12M2 21h20M7 8h1M10 8h1M7 12h1M10 12h1M7 16h1M10 16h1M17 13h.5M17 17h.5",
  layers: "m12 3 9 5-9 5-9-5 9-5ZM3 12.5l9 5 9-5M3 17l9 5 9-5",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9.5C7.500 20 4 17 4 12V6l8-3ZM9 12l2 2 4-4",
};

function InfoRow({ icon, children }: { icon: keyof typeof ICONS; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="mt-0.5 h-6 w-6 shrink-0 fill-none stroke-zinc-500 stroke-[1.5]"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={ICONS[icon]} />
      </svg>
      <div className="min-w-0 flex-1 text-sm">{children}</div>
    </li>
  );
}

const muted = "text-xs text-zinc-600 dark:text-zinc-400";

/**
 * 行政區或村里的區域統計（只顯示地圖上選的房屋類型；市場行情不含社會住宅包租代管）。
 * 三列：租金、紀錄筆數與範圍、資料來源與期間。計算方法放在「資料與方法」頁。
 */
export function DistrictPanel({
  area,
  village,
  social,
  rentType,
}: {
  area: { byType: Record<string, Stat> };
  /** 有值表示這是村里。 */
  village?: {
    pooled: Record<string, PooledStat | null>;
    villageName: (id: number) => string;
  };
  /** 行政區：社會住宅包租代管的參考數字。 */
  social?: Record<string, SocialHousingStat>;
  rentType: RentType;
}) {
  const own = area.byType[rentType];
  if (!own) return null;
  const pooled = own.sufficient ? null : (village?.pooled[rentType] ?? null);
  const stat = own.sufficient ? own : pooled;
  const label = rentTypeLabel(rentType);
  const socialStat = social?.[rentType];

  return (
    <section aria-label="區域統計">
      <ul className="flex flex-col gap-5">
        <InfoRow icon="building">
          <p className={muted}>{label}每坪月租金中位數</p>
          {stat ? (
            <>
              <p className="text-2xl font-semibold">{formatNumber(stat.pingRentMedian ?? 0)} 元/坪</p>
              <p className={muted}>
                中間 50%：{formatNumber(stat.pingRentP25 ?? 0)} ～ {formatNumber(stat.pingRentP75 ?? 0)}{" "}
                元/坪
              </p>
            </>
          ) : (
            <>
              <p className="text-lg font-semibold">資料不足</p>
              <p className={muted}>
                需要至少 {MIN_SAMPLE} 筆（每棟最多計 {BUILDING_CAP} 筆）且 {MIN_BUILDINGS} 棟以上
                {village ? "，合併相鄰里後仍不足，比較時改用行政區" : ""}
              </p>
            </>
          )}
        </InfoRow>

        <InfoRow icon="layers">
          <p>
            {formatNumber((stat ?? own).pingRentN)} 筆租賃紀錄，{formatNumber((stat ?? own).buildings)}{" "}
            棟建物
          </p>
          {pooled && (
            <p className={muted}>
              本里只有 {formatNumber(own.pingRentN)} 筆，已合併相鄰的
              {pooled.villages
                .slice(1)
                .map((id) => village?.villageName(id) ?? "")
                .join("、")}
            </p>
          )}
        </InfoRow>

        <InfoRow icon="shield">
          <p>內政部實價登錄的成交租金</p>
          <p className={muted}>
            {STAT_PERIOD.from} ～ {STAT_PERIOD.to}，不含網路刊登（{GENERATED_ON} 整理）
          </p>
        </InfoRow>
      </ul>

      {(stat || (socialStat && socialStat.n > 0)) && (
        <details className="mt-4 text-xs">
          <summary className="cursor-pointer font-medium">更多統計</summary>
          <dl className="mt-2 flex flex-col gap-2 text-zinc-600 dark:text-zinc-400">
            {stat && stat.monthlyRentMedian !== null && (
              <div>
                <dt>月租金中位數（參考）</dt>
                <dd>NT$ {formatNumber(stat.monthlyRentMedian)}，總價受面積影響，請以每坪租金比較</dd>
              </div>
            )}
            {stat && stat.provisionalIndexMedian !== null && (
              <div>
                <dt>暫定指數中位數</dt>
                <dd>
                  {stat.provisionalIndexMedian}（{formatNumber(stat.provisionalIndexN)}{" "}
                  筆）。暫定三構面分數，額外費用缺漏，不可與完整分數比較
                </dd>
              </div>
            )}
            {socialStat && socialStat.n > 0 && (
              <div>
                <dt>社會住宅包租代管（參考，不列入行情）</dt>
                <dd>
                  {socialStat.pingRentMedian !== null
                    ? `中位數 ${formatNumber(socialStat.pingRentMedian)} 元/坪`
                    : "資料不足"}
                  （{formatNumber(socialStat.n)} 筆）
                </dd>
              </div>
            )}
          </dl>
        </details>
      )}
    </section>
  );
}
