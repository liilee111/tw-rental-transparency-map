"use client";

import { useState } from "react";
import { AddressSearchForm } from "./address-search-form";
import { CountySearch } from "./county-search";

type SearchMode = "address" | "county";

const MODES: { value: SearchMode; label: string }[] = [
  { value: "county", label: "選擇縣市" },
  { value: "address", label: "地址搜尋" },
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

      {mode === "address" ? <AddressSearchForm /> : <CountySearch />}
    </div>
  );
}
