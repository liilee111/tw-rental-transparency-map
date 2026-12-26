"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  // 目前只有臺北市有資料，直接進入臺北市
  { href: "/map?county=taipei", path: "/map", label: "租金地圖" },
  { href: "/methodology", path: "/methodology", label: "資料與方法" },
];

/** 全站選單列。高度（h-14）與地圖頁的滿版高度計算一致，修改時要一起改。 */
export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-zinc-200 bg-white px-4 text-zinc-900 sm:px-6 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
      <Link href="/" className="font-semibold whitespace-nowrap">
        台灣租屋透明地圖
      </Link>
      <nav aria-label="主選單" className="flex gap-1 text-sm">
        {LINKS.map((link) => {
          const active = pathname === link.path;
          return (
            <Link
              key={link.path}
              href={link.href}
              aria-current={active ? "page" : undefined}
              className={`rounded-md px-2 py-1.5 whitespace-nowrap sm:px-3 ${
                active
                  ? "bg-zinc-900 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
