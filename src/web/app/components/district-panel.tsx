import {
  BUILDING_CAP,
  GENERATED_ON,
  LEASE_DATE_RANGE,
  METHOD_VERSION,
  MIN_BUILDINGS,
  MIN_SAMPLE,
  SOURCE_NOTES,
  SOURCES,
  STAT_PERIOD,
  type PooledStat,
  type SocialHousingStat,
  type Stat,
} from "@/lib/areas";
import { formatNumber, rentTypeLabel, type RentType } from "@/lib/district-map";

const currency = new Intl.NumberFormat("zh-TW");

function money(v: number | null): string {
  return v === null ? "—" : `NT$ ${currency.format(v)}`;
}

function StatRows({ stat }: { stat: Stat }) {
  return (
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt className="text-zinc-600 dark:text-zinc-400">每坪月租金中位數</dt>
      <dd className="font-semibold">{formatNumber(stat.pingRentMedian ?? 0)} 元/坪</dd>
      <dt className="text-zinc-600 dark:text-zinc-400">中間 50%</dt>
      <dd>
        {formatNumber(stat.pingRentP25 ?? 0)} ～ {formatNumber(stat.pingRentP75 ?? 0)} 元/坪
      </dd>
      <dt className="text-xs text-zinc-600 dark:text-zinc-400">月租金中位數（參考）</dt>
      <dd className="text-xs text-zinc-600 dark:text-zinc-400">
        {money(stat.monthlyRentMedian)}
        <span className="block">總價受面積影響，請以每坪租金比較</span>
      </dd>
      {stat.provisionalIndexMedian !== null && (
        <>
          <dt className="text-xs text-zinc-600 dark:text-zinc-400">暫定指數中位數</dt>
          <dd className="text-xs text-zinc-600 dark:text-zinc-400">
            {stat.provisionalIndexMedian}（n = {stat.provisionalIndexN}）
            <span className="block">暫定三構面分數，額外費用缺漏，不可與完整分數比較</span>
          </dd>
        </>
      )}
    </dl>
  );
}

function counts(stat: Stat): string {
  return `${formatNumber(stat.pingRentN)} 筆、${formatNumber(stat.buildings)} 棟`;
}

function TypeCard({
  label,
  stat,
  pooled,
  pooledNames,
  social,
  active,
}: {
  label: string;
  stat: Stat;
  pooled?: PooledStat | null;
  pooledNames?: string[];
  social?: SocialHousingStat;
  active: boolean;
}) {
  return (
    <div
      className={
        active
          ? "rounded-lg border-2 border-blue-600 p-3"
          : "rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
      }
    >
      <h3 className="text-sm font-semibold">
        {label}（{counts(stat)}）
      </h3>
      {stat.sufficient && stat.pingRentMedian !== null ? (
        <StatRows stat={stat} />
      ) : pooled && pooled.pingRentMedian !== null ? (
        <>
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
            本里樣本不足，以下為本里＋相鄰 {pooled.villages.length - 1} 里合併（{counts(pooled)}）
            {pooledNames && pooledNames.length > 0 && `：${pooledNames.join("、")}`}
          </p>
          <StatRows stat={pooled} />
        </>
      ) : (
        <p className="mt-2 text-sm">
          <span className="text-zinc-500">樣本不足</span>
          <span className="block text-xs text-zinc-600 dark:text-zinc-400">
            需要至少 {MIN_SAMPLE} 筆（每棟最多計 {BUILDING_CAP} 筆）且 {MIN_BUILDINGS} 棟以上
            {pooled === null ? "；合併相鄰里後仍不足，比較時改用行政區" : ""}
          </span>
        </p>
      )}
      {social && social.n > 0 && (
        <p className="mt-2 border-t border-zinc-200 pt-2 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
          社會住宅包租代管（參考，不列入行情）：
          {social.pingRentMedian !== null
            ? `中位數 ${formatNumber(social.pingRentMedian)} 元/坪`
            : "樣本不足"}
          （n = {social.n}）
        </p>
      )}
    </div>
  );
}

/**
 * 行政區或村里的面板：依房屋類型分開顯示每坪成交租金（市場行情，不含社會住宅包租代管），
 * 每個數字都附筆數、建物數與期間。村里樣本不足時顯示與相鄰里合併的數字並註明。
 */
export function DistrictPanel({
  area,
  village,
  social,
  rentType,
}: {
  area: { name: string; total: { n: number }; byType: Record<string, Stat> };
  /** 有值表示這是村里面板。 */
  village?: {
    district: string;
    pooled: Record<string, PooledStat | null>;
    villageName: (id: number) => string;
  };
  /** 行政區面板：社會住宅包租代管的參考數字。 */
  social?: Record<string, SocialHousingStat>;
  rentType?: RentType;
}) {
  // 只顯示地圖上方選的類型；要看其他類型請切換該按鈕
  const types = Object.entries(area.byType);
  const activeType = types.find(([label]) => label === rentType) ?? types[0];
  const source = SOURCES.find((s) => s.id === "moi-lvr-rental");

  function renderCard([label, stat]: [string, Stat]) {
    const pooled = village?.pooled[label];
    return (
      <TypeCard
        key={label}
        label={rentTypeLabel(label as RentType)}
        stat={stat}
        pooled={village ? (pooled ?? null) : undefined}
        pooledNames={pooled?.villages.slice(1).map((id) => village?.villageName(id) ?? "")}
        social={social?.[label]}
        active={label === rentType}
      />
    );
  }

  return (
    <section aria-labelledby="district-heading" className="flex flex-col gap-4">
      <div>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          區域統計・臺北市{village ? ` ${village.district}` : ""}
        </p>
        <h2 id="district-heading" className="mt-1 text-lg font-semibold">
          {area.name}
        </h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          {village ? "本里" : "本區"}實價登錄租賃紀錄共 {formatNumber(area.total.n)} 筆（各類型合計）。以下是整個區域的統計，不是單一建物的資料。
        </p>
      </div>

      {activeType && renderCard(activeType)}

      <div className="text-xs text-zinc-600 dark:text-zinc-400">
        <p>
          資料期間：{STAT_PERIOD.from} ～ {STAT_PERIOD.to}（{STAT_PERIOD.months} 個月）
        </p>
        <p>來源：內政部實價登錄的成交租金，不含網路刊登（{GENERATED_ON} 整理）</p>
      </div>

      <details className="text-xs text-zinc-600 dark:text-zinc-400">
        <summary className="cursor-pointer font-medium text-zinc-900 dark:text-zinc-100">
          了解資料來源與統計方法
        </summary>
        <div className="mt-2 flex flex-col gap-2">
          <p>
            {source?.name}（{source?.rentType}，{source?.coverage}）。期間以租賃日期計，
            實際資料範圍 {LEASE_DATE_RANGE.first} ～ {LEASE_DATE_RANGE.last}。
          </p>
          <p>
            方法版本 {METHOD_VERSION}。每坪租金＝月租金 ÷（建物總面積 ÷ 3.3058），每筆先算再取中位數。
            月租金以「總額元」計，此定義尚未與官方欄位核對。
          </p>
          <ul className="list-disc pl-5">
            {SOURCE_NOTES.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
          <p>這是比較工具，不是法律判斷或公平租金的認定。</p>
        </div>
      </details>
    </section>
  );
}
