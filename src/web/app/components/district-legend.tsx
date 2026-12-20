import { MIN_SAMPLE } from "@/lib/areas";
import { formatNumber, NO_DATA_COLOR, RAMP } from "@/lib/district-map";

/** 地圖圖例：色階代表各里的每坪月租金中位數；淡色為合併相鄰里，灰色為樣本不足。 */
export function DistrictLegend({ range }: { range: { min: number; max: number } | null }) {
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-white/90 px-3 py-2 text-xs text-zinc-800 shadow-md">
      <p className="font-semibold">每坪月租金中位數（市場成交，元/坪）</p>
      {range && (
        <div className="mt-1">
          <div
            className="h-2 w-44 rounded"
            style={{ background: `linear-gradient(to right, ${RAMP.join(", ")})` }}
          />
          <div className="mt-0.5 flex w-44 justify-between">
            <span>≤ {formatNumber(range.min)}</span>
            <span>≥ {formatNumber(range.max)}</span>
          </div>
        </div>
      )}
      <p className="mt-1 flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: RAMP[3] }} />
        實色：本里樣本足夠
      </p>
      <p className="mt-1 flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-sm opacity-45" style={{ background: RAMP[3] }} />
        淡色：本里不足，合併相鄰里
      </p>
      <p className="mt-1 flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: NO_DATA_COLOR }} />
        灰色：仍少於 {MIN_SAMPLE} 筆，比較時用行政區
      </p>
      <p className="mt-1 text-zinc-600">點擊任一處查看該里的統計</p>
    </div>
  );
}
