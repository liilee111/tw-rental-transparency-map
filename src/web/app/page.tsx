import Image from "next/image";
import { HomeSearch } from "./components/home-search";

/**
 * 首頁：背景插圖（天際線、台北 101、雲、小鳥）貼在底部，人物另外疊上去以便各自做小動畫。
 * 用內嵌 SVG 並以 xMidYMax slice 對齊，效果等同 object-cover object-bottom，人物位置與原本一致。
 * 台灣輪廓是獨立的裝飾圖，固定在右上角，不隨背景裁切。
 */
export default function Home() {
  return (
    <main className="relative flex min-h-[calc(100svh-3.5rem)] flex-1 flex-col overflow-x-hidden">
      <svg
        aria-hidden="true"
        viewBox="0 0 1662 720"
        preserveAspectRatio="xMidYMax slice"
        className="enter-scene pointer-events-none absolute inset-x-0 bottom-0 z-0 h-[min(62svh,43.3vw)] w-full"
      >
        <image href="/images/home-background.svg" x="0" y="0" width="1662" height="720" />

        {/* 翅膀（wings.svg）偶爾飛過天際線；位置在搜尋卡片下方，不會被遮住 */}
        <g className="wings-fly wings-fly-a">
          <image href="/images/wings.svg" x="0" y="200" width="64" height="64" />
        </g>
        <g className="wings-fly wings-fly-b">
          <image href="/images/wings.svg" x="0" y="250" width="48" height="48" />
        </g>

        {/* 女孩：位置與背景原本相同（x42 y382 寬208 高338） */}
        <g className="char-hit">
          <g className="char-bob">
            <image
              className="char-img"
              href="/images/home-girl.svg"
              x="42"
              y="382"
              width="208"
              height="338"
              preserveAspectRatio="xMidYMax meet"
            />
          </g>
        </g>

        {/* 男孩：位置與背景原本相同（x224 y405 寬194 高315）；左右翻轉，面向左邊（以他的中心線為軸） */}
        <g transform="translate(642 0) scale(-1 1)">
        <g className="char-hit">
          <g className="char-bob char-bob-b">
            <image
              className="char-img"
              href="/images/home-boy.svg"
              x="224"
              y="405"
              width="194"
              height="315"
              preserveAspectRatio="xMidYMax meet"
            />
          </g>
        </g>
        </g>
      </svg>

      {/* 葉子（黑白，由 herbs.svg 轉成的 SVG）：左上角，手機隱藏 */}
      <Image
        src="/images/herbs.svg"
        alt=""
        width={256}
        height={256}
        unoptimized
        className="plant-sway pointer-events-none absolute top-[14%] left-[4%] z-0 hidden w-[clamp(72px,7vw,112px)] md:block"
      />

      {/* 台灣輪廓：右上角；1024px 以下隱藏，避免與搜尋卡片重疊。台北的位置有一個脈動標記（呼應地圖上的點）。 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[14%] right-[clamp(1.5rem,7vw,7rem)] z-0 hidden w-[clamp(40px,3.6vw,76px)] rotate-[8deg] lg:block"
      >
        <Image
          src="/images/taiwan-silhouette.svg"
          alt=""
          width={141}
          height={260}
          unoptimized
          className="taiwan-flicker block h-auto w-full opacity-[.16]"
        />
      </div>

      <section className="relative z-10 mx-auto flex w-full max-w-2xl flex-col items-center gap-3 px-6 pt-6 text-center sm:pt-8">
        <p className="enter-fade flex items-center gap-4 text-xs tracking-widest sm:text-sm sm:tracking-[0.3em] text-zinc-600 dark:text-zinc-400">
          <span aria-hidden="true" className="hidden h-px w-10 bg-zinc-400 sm:block" />
          租屋行情 × 市場資訊 × 資料透明
          <span aria-hidden="true" className="hidden h-px w-10 bg-zinc-400 sm:block" />
        </p>
        <h1 className="enter-fade text-4xl font-bold tracking-tight sm:text-5xl">台灣租屋透明地圖</h1>
        <p className="enter-fade text-lg text-zinc-600 dark:text-zinc-400">
          找租屋行情、看市場資訊，讓每一次租屋決定都有更多依據。
        </p>
      </section>

      <section className="enter-up relative z-10 mx-auto mt-6 w-full max-w-2xl px-6">
        <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-950">
          <HomeSearch />
        </div>
      </section>
    </main>
  );
}
