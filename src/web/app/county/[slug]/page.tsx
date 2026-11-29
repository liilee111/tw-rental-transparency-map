import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { COUNTIES, getCountyBySlug } from "@/lib/counties";

type CountyPageProps = {
  params: Promise<{ slug: string }>;
};

export function generateStaticParams() {
  return COUNTIES.map((county) => ({ slug: county.slug }));
}

export default function CountyPage({ params }: CountyPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-10">
          <p className="text-sm text-zinc-500">正在載入縣市資訊……</p>
        </main>
      }
    >
      <CountyContent params={params} />
    </Suspense>
  );
}

async function CountyContent({ params }: CountyPageProps) {
  const { slug } = await params;
  const county = getCountyBySlug(slug);

  if (!county) {
    notFound();
  }

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-10">
      <nav
        aria-label="breadcrumb"
        className="text-sm text-zinc-600 dark:text-zinc-400"
      >
        <Link href="/" className="hover:underline">
          首頁
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{county.name}</span>
      </nav>
      <header className="rounded-xl border-2 border-zinc-600 bg-zinc-50 px-6 py-5 dark:bg-zinc-950">
        <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          目前選擇的縣市
        </p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">
          {county.name}
        </h1>
      </header>

      <section
        aria-labelledby="rental-info-heading"
        className="flex flex-col gap-3"
      >
        <h2 id="rental-info-heading" className="text-xl font-semibold">
          租屋資訊
        </h2>
        <div
          role="status"
          className="rounded-lg border border-zinc-300 bg-zinc-50 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900"
        >
          <p className="font-medium">尚無資料</p>
        </div>
      </section>
    </main>
  );
}
