import {
  formatNumber,
  NO_DATA_COLOR,
  RAMP,
  rentTypeLabel,
  type RentType,
} from "@/lib/district-map";

/** 地圖圖例卡片：藍色深淺＝租金高低；灰色＝資料還不夠多（不代表租金低）。 */
export function DistrictLegend({
  range,
  rentType,
}: {
  range: { min: number; max: number } | null;
  rentType: RentType;
}) {
  return (
    <section
      aria-label="圖例"
      className="flex flex-col gap-3 rounded-2xl bg-[#A9D8F5]/25 p-4 text-[#202020]"
    >
      <div className="flex items-start gap-2">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="mt-0.5 h-5 w-5 shrink-0 fill-none stroke-current stroke-2"
          strokeLinecap="round"
        >
          <path d="M4 20V11M10 20V5M16 20v-7M22 20H2" />
        </svg>
        <h2 className="text-sm leading-snug font-semibold">
          {rentTypeLabel(rentType).replace("/", "／")}租金中位數（元／坪）
        </h2>
      </div>
      {range && (
        <div className="flex flex-col gap-1.5">
          <span
            aria-hidden="true"
            className="h-3 w-full rounded-full"
            style={{ background: `linear-gradient(to right, ${RAMP.join(", ")})` }}
          />
          <div className="flex justify-between text-xs font-medium">
            <span>較低　{formatNumber(range.min)}</span>
            <span>{formatNumber(range.max)}　較高</span>
          </div>
        </div>
      )}
      <div className="flex items-center gap-2 text-xs text-zinc-700">
        <span
          aria-hidden="true"
          className="h-3 w-5 shrink-0 rounded-sm"
          style={{ background: NO_DATA_COLOR }}
        />
        <span>灰色代表資料還不夠多，不代表租金比較低。</span>
      </div>
    </section>
  );
}
