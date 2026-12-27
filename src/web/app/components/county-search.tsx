
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { COUNTIES } from "@/lib/counties";

export function CountySearch() {
  const router = useRouter();
  const [selectedSlug, setSelectedSlug] = useState("");

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedSlug) return;

    router.push(`/map?county=${selectedSlug}`);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex w-full flex-col items-center justify-center gap-3 sm:flex-row"
    >
      <select suppressHydrationWarning
        aria-label="選擇縣市"
        value={selectedSlug}
        onChange={(event) => setSelectedSlug(event.target.value)}
        className="w-full sm:w-64 min-w-0 rounded-xl border border-zinc-300 bg-white px-5 py-3 pr-10 text-lg text-zinc-900 focus:border-zinc-600 focus:outline-none focus:ring-2 focus:ring-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
        required
      >
        <option value="" disabled>
          請選擇縣市
        </option>

        {COUNTIES.map((county) => (
          <option key={county.slug} value={county.slug}>
            {county.name}
          </option>
        ))}
      </select>

      <button
        type="submit"
        disabled={!selectedSlug}
        aria-label="查看"
        title="查看"
        className="flex shrink-0 items-center justify-center rounded-xl bg-zinc-600 px-4 py-2 text-white transition duration-200 hover:bg-zinc-700 motion-safe:hover:scale-105 motion-safe:active:scale-95 disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-500 dark:disabled:bg-zinc-700 dark:disabled:text-zinc-400">
        {/* 與地址搜尋相同的放大鏡圖示 */}
        <svg aria-hidden="true" viewBox="0 0 256 256" className="h-6 w-6" fill="currentColor">
          <path d="M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z" />
        </svg>
      </button>
    </form>
  );
}
