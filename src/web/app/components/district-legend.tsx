import {
  formatNumber,
  NO_DATA_COLOR,
  RAMP,
  rentTypeLabel,
  type RentType,
} from "@/lib/district-map";

/** 地圖圖例：藍色深淺＝租金高低；灰色＝資料不足（不代表租金低）。 */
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
      className="flex flex-col gap-1.5 rounded-xl bg-white/95 px-3 py-2 text-xs text-zinc-900 shadow-md dark:bg-zinc-950/95 dark:text-zinc-100"
    >
      <h2 className="font-semibold">{rentTypeLabel(rentType)}每坪月租金中位數（元/坪）</h2>
      <div className="flex flex-col gap-1.5">
        {range && (
          <div className="flex items-center gap-2">
            <span>較低 {formatNumber(range.min)}</span>
            <span
              aria-hidden="true"
              className="h-3 w-24 rounded-sm"
              style={{ background: `linear-gradient(to right, ${RAMP.join(", ")})` }}
            />
            <span>{formatNumber(range.max)} 較高</span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-3 w-5 rounded-sm"
            style={{ background: NO_DATA_COLOR }}
          />
          <span>資料不足，不代表租金低</span>
        </div>
      </div>
    </section>
  );
}
