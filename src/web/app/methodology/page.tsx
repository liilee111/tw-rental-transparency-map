import type { Metadata } from "next";
import type { ReactNode } from "react";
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
} from "@/lib/areas";

export const metadata: Metadata = {
  title: "資料與方法｜台灣租屋透明地圖",
  description: "租金數字從哪裡來、怎麼計算、有哪些限制。",
};

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** 資料與方法（US-09）。數字與說明取自 pipeline 輸出，與地圖使用同一份設定。 */
export default function MethodologyPage() {
  return (
    <main className="flex-1 bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-10 leading-relaxed sm:px-6">
        <header className="flex flex-col gap-3">
          <h1 className="text-2xl font-semibold">資料與方法</h1>
          <p>這裡說明地圖上的租金數字從哪裡來、怎麼計算，以及有哪些限制。</p>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            方法版本 {METHOD_VERSION}，{GENERATED_ON} 整理
          </p>
        </header>

        <Section id="sources" title="資料來源">
          {SOURCES.map((s) => (
            <div key={s.id} className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
              <h3 className="font-medium">{s.name}</h3>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                {[
                  ["租金類型", s.rentType],
                  ["涵蓋範圍", s.coverage],
                  ["租金定義", s.rentDefinition],
                  ["授權", s.license],
                ]
                  .filter(([, value]) => value !== "—")
                  .map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="text-zinc-600 dark:text-zinc-400">{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
              </dl>
            </div>
          ))}
        </Section>

        <Section id="period" title="資料期間">
          <p>
            統計期間為 {STAT_PERIOD.from} ～ {STAT_PERIOD.to}（{STAT_PERIOD.months} 個月），以租賃日期計。
            期間內實際的租賃日期為 {LEASE_DATE_RANGE.first} ～ {LEASE_DATE_RANGE.last}。
          </p>
        </Section>

        <Section id="calculation" title="怎麼計算">
          <p className="rounded-lg bg-zinc-100 px-4 py-3 dark:bg-zinc-900">
            每坪月租金 ＝ 月租金 ÷（建物總面積平方公尺 ÷ 3.3058）
          </p>
          <ul className="flex list-disc flex-col gap-2 pl-5">
            {SOURCE_NOTES.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </Section>

        <Section id="scope" title="比較範圍怎麼決定">
          <p>
            至少要有 {MIN_SAMPLE} 筆紀錄（同一棟最多計 {BUILDING_CAP} 筆），且來自 {MIN_BUILDINGS}{" "}
            棟以上的建物，才會顯示中位數。依下列順序，使用第一個資料足夠的範圍：
          </p>
          <ol className="flex list-decimal flex-col gap-1 pl-5">
            <li>你選的里</li>
            <li>你選的里，加上所有相鄰的里（地圖上以虛線標示）</li>
            <li>整個行政區</li>
          </ol>
          <p>
            地圖顏色使用前兩種範圍的數字；兩種都不足時顯示灰色。灰色代表資料不足，不代表租金低。
          </p>
        </Section>

        <Section id="limits" title="使用限制">
          <ul className="flex list-disc flex-col gap-2 pl-5">
            <li>這是市場比較工具，不是法律判斷，也不是公平租金的認定。</li>
            <li>
              實價登錄不是全部的租屋市場。房東與房客直接簽約的案件通常不需申報，結果可能偏向特定類型的物件。
            </li>
            <li>如果你輸入的是刊登租金，可能與成交租金有差距。</li>
            <li>
              坪數以實價登錄的「建物總面積」計，整層出租可能含公設。如果你輸入的坪數不含公設，每坪租金會偏高。
            </li>
            <li>樓層、屋齡、設備、是否含管理費都會影響租金，統計中沒有調整。</li>
          </ul>
        </Section>
      </div>
    </main>
  );
}
