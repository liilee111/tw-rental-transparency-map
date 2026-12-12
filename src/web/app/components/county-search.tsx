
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
      <select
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
        className="shrink-0 rounded-xl bg-zinc-500 px-4 py-2 text-lg font-medium text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:text-zinc-500 dark:disabled:bg-zinc-700 dark:disabled:text-zinc-400">
        查看
      </button>
    </form>
  );
}
