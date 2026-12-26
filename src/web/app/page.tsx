import Image from "next/image";
import { HomeSearch } from "./components/home-search";

/**
 * 首頁：背景插圖（天際線、台北 101、人物、雲）貼在底部，上方留白給標題與搜尋框。
 * 台灣輪廓是獨立的裝飾圖，固定在右上角，不隨背景裁切，因此在各種螢幕寬度都會顯示。
 */
export default function Home() {
  return (
    <main className="relative flex min-h-[calc(100svh-3.5rem)] flex-1 flex-col overflow-hidden">
      <Image
        src="/images/home-background.svg"
        alt=""
        width={1662}
        height={720}
        unoptimized
        priority
        className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-[min(62svh,43.3vw)] w-full object-cover object-bottom"
      />

      {/* 台灣輪廓：右上角；1024px 以下隱藏，避免與搜尋卡片重疊 */}
      <Image
        src="/images/taiwan-silhouette.svg"
        alt=""
        width={141}
        height={260}
        unoptimized
        className="pointer-events-none absolute top-[12%] right-[clamp(1rem,6vw,6rem)] z-0 hidden w-[clamp(48px,4.5vw,96px)] rotate-[8deg] opacity-[.16] lg:block"
      />

      <section className="relative z-10 mx-auto flex w-full max-w-2xl flex-col items-center gap-3 px-6 pt-6 text-center sm:pt-8">
        <p className="flex items-center gap-4 text-xs tracking-widest sm:text-sm sm:tracking-[0.3em] text-zinc-600 dark:text-zinc-400">
          <span aria-hidden="true" className="hidden h-px w-10 bg-zinc-400 sm:block" />
          租屋行情 × 市場資訊 × 資料透明
          <span aria-hidden="true" className="hidden h-px w-10 bg-zinc-400 sm:block" />
        </p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">台灣租屋透明地圖</h1>
        <p className="text-lg text-zinc-600 dark:text-zinc-400">
          找租屋行情、看市場資訊，讓每一次租屋決定都有更多依據。
        </p>
      </section>

      <section className="relative z-10 mx-auto mt-6 w-full max-w-2xl px-6">
        <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-950">
          <HomeSearch />
        </div>
      </section>
    </main>
  );
}
