import { AddressSearchForm } from "./address-search-form";
import { DistrictLegend } from "./district-legend";
import { COUNTIES } from "@/lib/counties";
import { RENT_TYPES, type RentType } from "@/lib/district-map";

type Props = {
  /** 縣市名稱；null 表示全台灣。 */
  countyName: string | null;
  countySlug: string | null;
  onCountyChange: (slug: string) => void;
  /** 目前縣市有租金資料（顯示行政區、類型、圖例）。 */
  hasData: boolean;
  districts: readonly { name: string }[];
  selectedDistrict: string | null;
  onDistrictChange: (name: string) => void;
  rentType: RentType;
  onRentTypeChange: (type: RentType) => void;
  range: { min: number; max: number } | null;
  queryParam: string | null;
  notice: string | null;
  /** 地圖面板開啟時，手機版隱藏底部側邊欄。 */
  panelOpen: boolean;
};

/**
 * 地圖左側的探索側邊欄（桌面）／底部面板（手機）。
 * 只負責呈現；狀態與行為都由地圖元件傳入，不在這裡另外保存資料。
 */
export function MapSidebar({
  countyName,
  countySlug,
  onCountyChange,
  hasData,
  districts,
  selectedDistrict,
  onDistrictChange,
  rentType,
  onRentTypeChange,
  range,
  queryParam,
  notice,
  panelOpen,
}: Props) {
  return (
    <aside
      aria-label="探索租金"
      className={`${
        panelOpen ? "hidden md:flex" : "flex"
      } pointer-events-auto absolute inset-x-3 bottom-3 max-h-[42dvh] flex-col gap-4 overscroll-contain overflow-y-auto rounded-3xl bg-white p-5 text-[#202020] shadow-xl md:inset-x-auto md:top-4 md:bottom-4 md:left-4 md:max-h-none md:w-[408px]`}
    >
      {/* A. 標題 */}
      <header>
        <div>
          <h2 className="text-2xl leading-tight font-bold">
            探索{countyName ?? "全台灣"}租金行情
          </h2>
          <p className="mt-1.5 text-sm text-zinc-600">查看各區租金中位數，掌握租屋市場趨勢。</p>
        </div>
      </header>

      {/* B. 地址搜尋 */}
      <AddressSearchForm key={queryParam ?? ""} initialValue={queryParam ?? ""} ink />

      {notice && (
        <p role="status" className="rounded-xl bg-[#F7DFA0]/50 px-3 py-2 text-sm">
          {notice}
        </p>
      )}

      {/* 縣市與行政區 */}
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          縣市
          <select suppressHydrationWarning
            value={countySlug ?? ""}
            onChange={(e) => onCountyChange(e.target.value)}
            className="rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-base font-normal focus:border-sky-500 focus:ring-2 focus:ring-sky-300 focus:outline-none"
          >
            <option value="">全台灣</option>
            {COUNTIES.map((county) => (
              <option key={county.slug} value={county.slug}>
                {county.name}
              </option>
            ))}
          </select>
        </label>

        {hasData && (
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            行政區
            <select suppressHydrationWarning
              value={selectedDistrict ?? ""}
              onChange={(e) => {
                if (e.target.value) onDistrictChange(e.target.value);
              }}
              className="rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-base font-normal focus:border-sky-500 focus:ring-2 focus:ring-sky-300 focus:outline-none"
            >
              <option value="">請選擇</option>
              {districts.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* D. 物件類型 */}
      {hasData && (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">物件類型</span>
          <div role="radiogroup" aria-label="物件類型" className="flex gap-2 overflow-x-auto pb-1">
            {RENT_TYPES.map((t) => {
              const active = rentType === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onRentTypeChange(t.key)}
                  className={`shrink-0 rounded-full border px-4 py-1.5 text-sm whitespace-nowrap transition ${
                    active
                      ? "border-[#202020] bg-[#202020] font-medium text-white"
                      : "border-zinc-300 bg-white text-zinc-800 hover:border-zinc-500"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* E. 圖例 */}
      {hasData ? (
        <DistrictLegend range={range} rentType={rentType} />
      ) : (
        <p className="rounded-2xl bg-zinc-100 p-4 text-sm text-zinc-700">
          {countyName ?? "這裡"}目前還沒有租金資料。現階段只有臺北市有資料。
        </p>
      )}

      {/* F. 租金小知識 */}
      <section aria-labelledby="rent-tip-heading" className="rounded-2xl bg-[#F7DFA0] p-4">
        <h3 id="rent-tip-heading" className="text-sm font-semibold">
          租金小知識
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed">
          租金中位數可以幫助你掌握區域行情，但實際租金仍會受到地段、房屋狀況及設備等因素影響。
        </p>
      </section>

    </aside>
  );
}
