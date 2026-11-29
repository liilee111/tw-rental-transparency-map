import { CountySearch } from "./components/county-search";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-16">
      <header className="flex flex-col gap-3">
        <h1 className="text-center text-3xl font-semibold tracking-tight">
          台灣租屋透明地圖
        </h1>

        <p className="text-center text-zinc-600 dark:text-zinc-400">
          找租屋行情、看市場資訊，讓每一次租屋決定都有更多依據。
        </p>
      </header>

      <CountySearch />
    </main>
  );
}
