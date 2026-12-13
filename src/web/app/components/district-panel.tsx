import {
  LEASE_DATE_RANGE,
  METHOD_VERSION,
  MIN_SAMPLE,
  SOURCE_NOTES,
  SOURCES,
  STAT_PERIOD,
  type Stat,
} from "@/lib/areas";

const currency = new Intl.NumberFormat("zh-TW");

function money(v: number | null): string {
  return v === null ? "—" : `NT$ ${currency.format(v)}`;
}

/** 樣本數不足時不顯示數字，只顯示樣本數（methodology §5）。 */
function StatCell({ stat, value }: { stat: Stat; value: (s: Stat) => number | null }) {
  if (!stat.sufficient) {
    return <span className="text-zinc-500">樣本不足（n = {stat.n}）</span>;
  }
  return <span>{money(value(stat))}</span>;
}

/**
 * 行政區或路段的面板：依房屋類型分開顯示成交租金，每個數字都附樣本數與期間。
 * 路段面板會標示位置為路段中心點（約略），不是建物位置。
 */
export function DistrictPanel({
  area,
  road,
}: {
  area: { name: string; total: { n: number }; byType: Record<string, Stat> };
  road?: { district: string; precision: string };
}) {
  const types = Object.entries(area.byType);
  const source = SOURCES.find((s) => s.id === "moi-lvr-rental");

  return (
    <section aria-labelledby="district-heading" className="flex flex-col gap-4">
      <div>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          臺北市{road ? ` ${road.district}` : ""}
        </p>
        <h2 id="district-heading" className="mt-1 text-lg font-semibold">
          {area.name}
        </h2>
        {road && (
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            位置：{road.precision}。此路段的成交資料不代表特定建物。
          </p>
        )}
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          {road ? "本路段" : "本區"}成交租金共 {area.total.n} 筆（所有類型合計，不計中位數）。
        </p>
      </div>

      {types.map(([label, stat]) => (
        <div key={label} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <h3 className="text-sm font-semibold">
            {label}（n = {stat.n}）
          </h3>
          {stat.sufficient ? (
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-zinc-600 dark:text-zinc-400">月租金中位數</dt>
              <dd>
                <StatCell stat={stat} value={(s) => s.monthlyRentMedian} />
              </dd>
              <dt className="text-zinc-600 dark:text-zinc-400">中間 50%</dt>
              <dd>
                {money(stat.monthlyRentP25)} ～ {money(stat.monthlyRentP75)}
              </dd>
              {stat.pingRentMedian !== null ? (
                <>
                  <dt className="text-zinc-600 dark:text-zinc-400">每坪租金中位數</dt>
                  <dd>
                    {money(stat.pingRentMedian)} / 坪
                    <span className="block text-xs text-zinc-600 dark:text-zinc-400">
                      面積為單位面積（套房）
                    </span>
                  </dd>
                </>
              ) : (
                <>
                  <dt className="text-zinc-600 dark:text-zinc-400">每坪租金</dt>
                  <dd className="text-xs text-zinc-600 dark:text-zinc-400">
                    不顯示（此類型的面積範圍尚未確認，或樣本不足）
                  </dd>
                </>
              )}
              {stat.provisionalIndexMedian !== null && (
                <>
                  <dt className="text-zinc-600 dark:text-zinc-400">暫定指數中位數</dt>
                  <dd>
                    {stat.provisionalIndexMedian}（n = {stat.provisionalIndexN}）
                    <span className="block text-xs text-zinc-600 dark:text-zinc-400">
                      暫定三構面分數，額外費用缺漏，不可與完整分數比較
                    </span>
                  </dd>
                </>
              )}
            </dl>
          ) : (
            <p className="mt-2 text-sm">
              <StatCell stat={stat} value={(s) => s.monthlyRentMedian} />
              <span className="block text-xs text-zinc-600 dark:text-zinc-400">
                中位數需要至少 {MIN_SAMPLE} 筆成交資料
              </span>
            </p>
          )}
        </div>
      ))}

      <div className="text-xs text-zinc-600 dark:text-zinc-400">
        <p>
          資料期間：{STAT_PERIOD.from} ～ {STAT_PERIOD.to}（以租賃日期計；原始資料租賃日期範圍{" "}
          {LEASE_DATE_RANGE.first} ～ {LEASE_DATE_RANGE.last}）
        </p>
        <p>
          來源：{source?.name}（{source?.rentType}，{source?.coverage}）
        </p>
        <p>
          方法版本 {METHOD_VERSION}。月租金以「總額元」計，此定義尚未與官方欄位核對。
        </p>
        <ul className="mt-2 list-disc pl-5">
          {SOURCE_NOTES.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
        <p className="mt-2">
          這是比較工具，不是法律判斷或公平租金的認定。
        </p>
      </div>
    </section>
  );
}
