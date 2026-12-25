import type { Property } from "@/lib/properties";

const currency = new Intl.NumberFormat("zh-TW");

/** 建物層級的面板（與區域統計分開）：顯示地址、類型、刊登租金與來源（US-04、US-06、US-07、US-08）。 */
export function PropertyPanel({ property }: { property: Property }) {
  return (
    <section aria-labelledby="property-heading" className="flex flex-col gap-4">
      <div>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">建物資訊</p>
        <h2 id="property-heading" className="mt-1 text-lg font-semibold">
          {property.address}
        </h2>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-zinc-600 dark:text-zinc-400">房屋類型</dt>
        <dd>{property.propertyType}</dd>

        <dt className="text-zinc-600 dark:text-zinc-400">刊登租金</dt>
        <dd>
          NT$ {currency.format(property.listedRentPerMonth)} / 月
          <span className="block text-xs text-zinc-600 dark:text-zinc-400">
            刊登租金，不等於實際成交租金
          </span>
        </dd>

        <dt className="text-zinc-600 dark:text-zinc-400">資料來源</dt>
        <dd>{property.source}</dd>

        <dt className="text-zinc-600 dark:text-zinc-400">資料更新</dt>
        <dd>{property.updatedAt}</dd>
      </dl>
    </section>
  );
}
