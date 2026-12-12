import { Suspense } from "react";
import { MapExplorer } from "@/app/components/map-explorer";

export default function MapPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-6 py-10">
          <p className="text-sm text-zinc-500">正在載入地圖……</p>
        </main>
      }
    >
      <MapExplorer />
    </Suspense>
  );
}
