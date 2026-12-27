"use client";

import { useId, useMemo } from "react";
import type { DistrictArea, VillageArea } from "@/lib/areas";
import { MIN_SAMPLE } from "@/lib/areas";
import {
  formatNumber,
  formatPing,
  rentTypeLabel,
  villageDisplay,
  type RentType,
} from "@/lib/district-map";
import { BAND_TEXT, barPosition, chooseArea, compareRent } from "@/lib/rent-check";

function parseNumber(s: string): number | null {
  const cleaned = s.replace(/[,，\s]/g, "");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function signedPct(p: number): string {
  if (p === 0) return "與中位數約略相同";
  return p > 0 ? `高 ${p}%` : `低 ${-p}%`;
}

/**
 * 租金比較：輸入月租金與坪數，以每坪租金和同類型的市場成交每坪租金比較。
 * 比較範圍：本里 → 本里＋相鄰里 → 行政區（取第一個樣本足夠的，並說明用了哪一個）。
 * 行政區、里與地圖同步；房屋類型只在地圖上方切換。
 */
export function RentCheck({
  districts,
  villages,
  districtName,
  villageId,
  rentType,
  rentInput,
  pingInput,
  onRentInput,
  onPingInput,
  onDistrictChange,
  onVillageChange,
}: {
  districts: readonly DistrictArea[];
  villages: readonly VillageArea[];
  districtName: string | null;
  villageId: number | null;
  rentType: RentType;
  /** 輸入值由上層保管，關閉面板或換地點時不會消失。 */
  rentInput: string;
  pingInput: string;
  onRentInput: (value: string) => void;
  onPingInput: (value: string) => void;
  onDistrictChange: (name: string) => void;
  onVillageChange: (id: number | null) => void;
}) {
  const ids = useId();

  const district = districts.find((d) => d.name === districtName) ?? null;
  const districtVillages = useMemo(
    () =>
      villages
        .filter((v) => v.district === districtName)
        .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant")),
    [villages, districtName],
  );
  const village = villages.find((v) => v.id === villageId) ?? null;

  const rent = parseNumber(rentInput);
  const ping = parseNumber(pingInput);
  const area = chooseArea(village, district, rentType);
  const fellBackToDistrict = village !== null && area?.scope === "district";
  const result = area && rent !== null && ping !== null ? compareRent(rent, ping, area.stat) : null;
  const typeLabel = rentTypeLabel(rentType);
  const areaLabel = !area
    ? ""
    : area.scope === "village"
      ? `${district?.name ?? ""} ${area.name}`
      : area.scope === "pooled"
        ? `${district?.name ?? ""} ${area.name}＋相鄰 ${area.neighboursUsed} 里`
        : `整個${area.name}`;

  const inputClass =
    "w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900";

  return (
    <section
      aria-labelledby={`${ids}-heading`}
      className="flex flex-col gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div>
        <h2 id={`${ids}-heading`} className="text-base font-semibold">
          看看你的租金是否合理
        </h2>
        <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
          輸入月租金和坪數，看看和附近同類型住宅的行情差多少
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs">
          *行政區
          <select suppressHydrationWarning
            className={inputClass}
            value={districtName ?? ""}
            onChange={(e) => onDistrictChange(e.target.value)}
          >
            <option value="" disabled>
              點地圖或選擇
            </option>
            {districts.map((d) => (
              <option key={d.name} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          里
          <select suppressHydrationWarning
            className={inputClass}
            value={village && village.district === districtName ? village.id : ""}
            disabled={!district}
            onChange={(e) => onVillageChange(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">{district ? `整個${district.name}（或選擇里）` : "請先選擇行政區"}</option>
            {districtVillages.map((v) => {
              const shown = villageDisplay(v, rentType);
              return (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {shown ? "" : "（樣本不足，用行政區）"}
                </option>
              );
            })}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          *每月租金（元）
          <input suppressHydrationWarning
            className={inputClass}
            inputMode="numeric"
            placeholder="例如 18000"
            value={rentInput}
            onChange={(e) => onRentInput(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          *租屋坪數
          <input suppressHydrationWarning
            className={inputClass}
            inputMode="decimal"
            placeholder="例如 8"
            value={pingInput}
            onChange={(e) => onPingInput(e.target.value)}
          />
        </label>
      </div>

      <div role="status" aria-live="polite" className="text-sm">
        {!district ? (
          <p className="text-zinc-600 dark:text-zinc-400">請先選擇地圖位置或行政區。</p>
        ) : rent === null || ping === null ? (
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            *必填欄位
          </p>
        ) : !result || !result.ok ? (
          <p className="text-zinc-600 dark:text-zinc-400">
            {result && !result.ok && result.reason === "invalid"
              ? "請輸入大於 0 的月租金與坪數。"
              : `${district.name}的${typeLabel}市場成交資料不足（需要至少 ${MIN_SAMPLE} 筆），無法比較。`}
          </p>
        ) : (
          <div className="flex flex-col gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-700">
            <div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">每坪月租金</p>
              <p className="text-2xl font-semibold">{formatPing(result.pingRent)}</p>
            </div>

            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-zinc-600 dark:text-zinc-400">市場中位數</dt>
              <dd>{formatPing(result.median)}</dd>
              <dt className="text-zinc-600 dark:text-zinc-400">相較中位數</dt>
              <dd className="font-semibold">{signedPct(result.diffFromMedianPct)}</dd>
            </dl>

            <RangeBar
              value={result.pingRent}
              p25={result.p25}
              median={result.median}
              p75={result.p75}
            />
            <p className="text-xs">{BAND_TEXT[result.band]}。</p>

            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-zinc-200 pt-3 text-xs dark:border-zinc-700">
              <dt className="text-zinc-600 dark:text-zinc-400">比較樣本</dt>
              <dd>
                {formatNumber(result.n)} 筆租賃紀錄，來自 {formatNumber(result.buildings)} 棟建物
              </dd>
              <dt className="text-zinc-600 dark:text-zinc-400">房屋類型</dt>
              <dd>只含{typeLabel}</dd>
              <dt className="text-zinc-600 dark:text-zinc-400">比較範圍</dt>
              <dd>
                {areaLabel}
                {fellBackToDistrict && (
                  <span className="block text-amber-700 dark:text-amber-400">
                    {village?.name}與相鄰里的{typeLabel}樣本都不足，改用整個{district.name}。
                  </span>
                )}
              </dd>
            </dl>

            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              這是市場比較，不代表租金是否公平，也不代表較便宜就較划算。
            </p>

          </div>
        )}
      </div>
    </section>
  );
}

/** P25～P75 的範圍條，標示中位數與使用者的每坪租金。 */
function RangeBar({
  value,
  p25,
  median,
  p75,
}: {
  value: number;
  p25: number;
  median: number;
  p75: number;
}) {
  const pos = (v: number) => `${barPosition(v, p25, p75) * 100}%`;
  return (
    <div className="pt-5" aria-hidden="true">
      <div className="relative h-2 rounded bg-zinc-200 dark:bg-zinc-700">
        <div
          className="absolute h-2 rounded bg-blue-300 dark:bg-blue-800"
          style={{ left: pos(p25), width: `calc(${pos(p75)} - ${pos(p25)})` }}
        />
        <div
          className="absolute -top-1 h-4 w-0.5 bg-blue-900 dark:bg-blue-200"
          style={{ left: pos(median) }}
        />
        <div
          className="absolute h-5 w-5 -translate-x-1/2 rounded-full border-2 border-white bg-amber-500 shadow"
          style={{ left: pos(value), top: "-6px" }}
        />
        <span
          className="absolute -top-5 text-[10px] font-semibold whitespace-nowrap"
          // 依位置平移，標籤在兩端時不會超出範圍條
          style={{ left: pos(value), transform: `translateX(-${pos(value)})` }}
        >
          你的每坪租金
        </span>
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2 w-3 rounded-sm bg-blue-300 dark:bg-blue-800" />
          中間 50%：{formatNumber(p25)}～{formatNumber(p75)} 元/坪
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-3 w-0.5 bg-blue-900 dark:bg-blue-200" />
          中位數 {formatNumber(median)}
        </span>
      </p>
    </div>
  );
}
