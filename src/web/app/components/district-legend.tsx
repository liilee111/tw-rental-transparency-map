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
    <section aria-label="圖例" className="flex flex-col gap-2 px-1 text-xs">
      <h2 className="font-semibold">{rentTypeLabel(rentType)}每坪月租金中位數（元/坪）</h2>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        {range && (
          <div className="flex items-center gap-2">
            <span>較低 {formatNumber(range.min)}</span>
            <span
              aria-hidden="true"
              className="h-3 w-32 rounded-sm"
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
      <p className="text-zinc-600 dark:text-zinc-400">
        紀錄較少的里會與相鄰里合併計算，點選可查看筆數與範圍。
      </p>
    </section>
  );
}
