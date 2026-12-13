"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AddressSearchForm() {
  const router = useRouter();
  const [address, setAddress] = useState("");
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
      <div className="flex w-full flex-col items-center gap-3 sm:flex-row">
        <input
          type="text"
          aria-label="輸入地址"
          value={address}
          onChange={(event) => {
            setAddress(event.target.value);
            setShowHint(false);
          }}
          placeholder="例如：臺北市大安區○○路1號"
          className="w-full min-w-0 rounded-xl border border-zinc-300 bg-white px-5 py-3 text-lg text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-600 focus:outline-none focus:ring-2 focus:ring-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
        />

        <button
          type="submit"
          className="shrink-0 rounded-xl bg-zinc-500 px-4 py-2 text-lg font-medium text-white transition hover:bg-zinc-700">
          搜尋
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
