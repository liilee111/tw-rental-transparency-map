"use client";

import Link from "next/link";
import { useState } from "react";
import { AddressSearchForm } from "./address-search-form";
import { CountySearch } from "./county-search";

type SearchMode = "address" | "county";

const MODES: { value: SearchMode; label: string }[] = [
  { value: "county", label: "選擇縣市" },
  { value: "address", label: "地址搜尋" },
];

/** 熱門地區：直接進入地圖（只有臺北市有資料）。 */
const POPULAR = [
  { label: "臺北市", href: "/map?county=taipei" },
  { label: "大安區", href: `/map?q=${encodeURIComponent("臺北市大安區")}` },
  { label: "信義區", href: `/map?q=${encodeURIComponent("臺北市信義區")}` },
  { label: "中山區", href: `/map?q=${encodeURIComponent("臺北市中山區")}` },
];

/** 首頁搜尋區：切換「地址搜尋」與「選擇縣市」兩種方式，兩者都會進入地圖頁。 */
export function HomeSearch() {
  const [mode, setMode] = useState<SearchMode>("address");

  return (
    <div className="flex w-full flex-col items-center gap-4">
      <div
        role="group"
        aria-label="搜尋方式"
        className="inline-flex rounded-xl border border-zinc-300 p-1 dark:border-zinc-700"
      >
        {MODES.map((option) => {
          const active = option.value === mode;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => setMode(option.value)}
              className={
                active
                  ? "rounded-lg bg-zinc-600 px-4 py-2 text-sm font-medium text-white"
                  : "rounded-lg px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              }
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {/* 切換時淡入（key 會讓內容重新掛載，觸發動畫；搜尋邏輯不變） */}
      <div key={mode} className="enter-fade w-full">
        {mode === "address" ? <AddressSearchForm /> : <CountySearch />}
      </div>

      {mode === "address" && (
        <nav aria-label="熱門地區" className="enter-fade flex flex-wrap items-center justify-center gap-2 text-sm">
          <span className="flex items-center gap-1 text-zinc-500">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
              <circle cx="12" cy="10" r="2.3" />
            </svg>
            熱門地區：
          </span>
          {POPULAR.map((p) => (
            <Link
              key={p.href}
              href={p.href}
              className="rounded-full border border-zinc-300 px-3 py-1 text-zinc-700 transition duration-200 hover:border-sky-400 hover:bg-[#A9D8F5]/30 hover:text-[#1F6FA8] motion-safe:hover:-translate-y-0.5"
            >
              {p.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
