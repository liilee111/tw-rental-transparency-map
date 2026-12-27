"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** 地址搜尋。`compact` 用於地圖上的浮動搜尋列。 */
export function AddressSearchForm({
  compact = false,
  initialValue = "",
  ink = false,
}: {
  compact?: boolean;
  initialValue?: string;
  /** 側邊欄樣式：黑色搜尋鈕、藍色焦點框。 */
  ink?: boolean;
}) {
  const router = useRouter();
  // 首頁的搜尋框才有動態效果；地圖上的搜尋列與側邊欄維持原樣
  const home = !compact && !ink;
  const [address, setAddress] = useState(initialValue);
  const [showHint, setShowHint] = useState(false);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmed = address.trim();
    if (trimmed === "") {
      setShowHint(true);
      return;
    }

    router.push(`/map?q=${encodeURIComponent(trimmed)}`);
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-3">
      <div
        className={
          compact
            ? "flex w-full items-center gap-2"
            : ink
              ? "flex w-full items-center gap-2"
              : "flex w-full flex-col items-center gap-3 sm:flex-row"
        }
      >
        <input
          type="text"
          aria-label="輸入地址"
          // 自動填入類的擴充功能會在 React 載入前替輸入框加屬性（例如 data-sharkid），造成 hydration 警告
          suppressHydrationWarning
          value={address}
          onChange={(event) => {
            setAddress(event.target.value);
            setShowHint(false);
          }}
          placeholder="例如：臺北市大安區○○路1號"
          className={`${compact ? "px-3 py-2 text-base" : "px-5 py-3 text-lg"} w-full min-w-0 rounded-xl border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-white ${
            ink ? "focus:border-sky-500 focus:ring-2 focus:ring-sky-300" : "focus:border-zinc-600 focus:ring-2 focus:ring-zinc-600"
          } ${home ? "transition-[box-shadow,border-color] duration-300 ease-out" : ""}`}
        />

        <button
          type="submit"
          aria-label="搜尋"
          title="搜尋"
          className={`group flex shrink-0 items-center justify-center rounded-xl px-4 py-2 text-white transition ${
            ink ? "bg-[#202020] hover:bg-black" : "bg-zinc-600 hover:bg-zinc-700"
          } ${home ? "duration-200 motion-safe:hover:scale-105 motion-safe:active:scale-95" : ""}`}
        >
          {/* 放大鏡圖示，取自 public/images/magnifying-glass.svg（路徑相同，改為 currentColor 以便跟隨文字顏色） */}
          <svg
            aria-hidden="true"
            viewBox="0 0 256 256"
            className={`${compact ? "h-5 w-5" : "h-6 w-6"}${home ? " search-glass" : ""}`}
            fill="currentColor"
          >
            <path d="M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z" />
          </svg>
        </button>
      </div>

      {showHint && (
        <p role="alert" className="text-center text-sm text-zinc-600 dark:text-zinc-400">
          請輸入地址
        </p>
      )}
    </form>
  );
}
