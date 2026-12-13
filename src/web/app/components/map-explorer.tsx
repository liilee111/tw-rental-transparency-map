"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  findPropertyByAddress,
  getPropertiesInCounty,
  resolveCountyFromAddress,
} from "@/lib/address-search";
import { COUNTIES, getCountyBySlug, type County } from "@/lib/counties";
import {
  COUNTY_ZOOM,
  MAPLIBRE_WORKER_URL,
  FALLBACK_ZOOM,
  PROPERTY_ZOOM,
  TAIWAN_BOUNDS,
  TILE_STYLE_URL,
} from "@/lib/map-config";
import { PROPERTIES, type Property } from "@/lib/properties";
import {
  getCountyAreaTotal,
  getDistrict,
  getDistrictsForCounty,
  getRoadsForDistrict,
  MIN_SAMPLE,
  type DistrictArea,
  type RoadArea,
} from "@/lib/areas";
import { PropertyPanel } from "./property-panel";
import { DistrictPanel } from "./district-panel";

const NO_DISTRICTS: readonly DistrictArea[] = [];
const NO_ROADS: readonly RoadArea[] = [];

/** 地圖畫面的狀態，由網址參數推導：`?county=` 或 `?q=`，兩者都沒有則為全台總覽。 */
type View = {
  mode: "overview" | "county" | "address";
  county: County | null;
  /** 地址模式下命中的建物。 */
  property: Property | null;
  /** 顯示在地圖上方的提示訊息。 */
  notice: string | null;
};

function buildView(countyParam: string | null, queryParam: string | null): View {
  const q = queryParam?.trim() ?? "";

  if (q !== "") {
    const property = findPropertyByAddress(q);
    const county = property
      ? getCountyBySlug(property.countySlug) ?? null
      : resolveCountyFromAddress(q);

    let notice: string;
    if (property) {
      notice = "已找到此地址的資料。";
    } else if (county) {
      notice = `查無此地址的資料，改顯示${county.name}的區域。`;
    } else {
      notice =
        "無法辨識此地址所在的縣市，請輸入含縣市的地址，或改用「選擇縣市」。";
    }

    return {
      mode: county ? "address" : "overview",
      county,
      property: property ?? null,
      notice,
    };
  }

  const county = countyParam ? getCountyBySlug(countyParam) ?? null : null;
  if (county) {
    return { mode: "county", county, property: null, notice: null };
  }

  return { mode: "overview", county: null, property: null, notice: null };
}

function formatRentLabel(rent: number): string {
  return `${(rent / 10000).toFixed(1)}萬`;
}

/** 只顯示圓點，不在地圖上顯示地址或統計文字；細節在側邊面板查看。 */
function createDotElement({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.setAttribute("aria-label", label);
  el.title = label;
  el.className = active
    ? "h-4 w-4 cursor-pointer rounded-full border-2 border-white bg-blue-600 shadow-lg"
    : "h-4 w-4 cursor-pointer rounded-full border-2 border-white bg-zinc-700 shadow-md hover:bg-zinc-500";
  el.addEventListener("click", onClick);
  return el;
}

function createMarkerElement({
  text,
  label,
  active,
  onClick,
}: {
  text: string;
  label: string;
  active: boolean;
  onClick: () => void;
}): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.textContent = text;
  el.setAttribute("aria-label", label);
  el.className = active
    ? "cursor-pointer rounded-full bg-zinc-900 px-3 py-1 text-sm font-semibold text-white shadow-lg ring-2 ring-white"
    : "cursor-pointer rounded-full bg-white px-3 py-1 text-sm font-medium text-zinc-900 shadow-md ring-1 ring-zinc-300 hover:bg-zinc-100";
  el.addEventListener("click", onClick);
  return el;
}

export function MapExplorer() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const countyParam = searchParams.get("county");
  const queryParam = searchParams.get("q");
  const viewKey = searchParams.toString();

  const view = useMemo(
    () => buildView(countyParam, queryParam),
    [countyParam, queryParam],
  );

  // 使用者在地圖上點選的建物；以網址為 key，換了搜尋條件就自動失效。
  const [selection, setSelection] = useState<{
    key: string;
    id: string;
  } | null>(null);
  const selectedId =
    selection?.key === viewKey ? selection.id : (view.property?.id ?? null);
  const selectedProperty =
    PROPERTIES.find((p) => p.id === selectedId) ?? null;

  // 使用者在地圖上點選的行政區（只在縣市模式下有效），同樣以網址為 key。
  const [districtSelection, setDistrictSelection] = useState<{
    key: string;
    name: string;
  } | null>(null);
  const selectedDistrictName =
    districtSelection?.key === viewKey ? districtSelection.name : null;
  const countySlug = view.county?.slug ?? null;
  const selectedDistrict =
    countySlug && selectedDistrictName
      ? getDistrict(countySlug, selectedDistrictName)
      : null;
  const countyDistricts = useMemo(
    () => (countySlug ? getDistrictsForCounty(countySlug) : NO_DISTRICTS),
    [countySlug],
  );

  // 選了行政區後，才顯示該區的路段（約略位置）。
  const [roadSelection, setRoadSelection] = useState<{
    key: string;
    name: string;
  } | null>(null);
  const selectedRoadName =
    roadSelection?.key === viewKey ? roadSelection.name : null;
  const districtRoads = useMemo(
    () =>
      countySlug && selectedDistrictName
        ? getRoadsForDistrict(countySlug, selectedDistrictName)
        : NO_ROADS,
    [countySlug, selectedDistrictName],
  );
  const selectedRoad =
    districtRoads.find((r) => r.name === selectedRoadName) ?? null;
  const countyTotal = countySlug ? getCountyAreaTotal(countySlug) : null;

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  // 建立地圖（只做一次）
  useEffect(() => {
    if (!containerRef.current) return;

    maplibregl.setWorkerUrl(MAPLIBRE_WORKER_URL);
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: TILE_STYLE_URL,
      bounds: TAIWAN_BOUNDS,
      fitBoundsOptions: { padding: 24 },
    });
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "top-right",
    );
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 依搜尋結果移動鏡頭
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (view.mode === "overview" || !view.county) {
      map.fitBounds(TAIWAN_BOUNDS, { padding: 24, duration: 800 });
      return;
    }

    if (view.property) {
      map.flyTo({
        center: view.property.position,
        zoom: PROPERTY_ZOOM,
        duration: 1000,
      });
    } else {
      map.flyTo({
        center: view.county.center,
        zoom: view.mode === "address" ? FALLBACK_ZOOM : COUNTY_ZOOM,
        duration: 1000,
      });
    }
  }, [view]);

  // 繪製標記：全台總覽顯示縣市；縣市模式顯示建物
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];

    if (view.mode === "overview") {
      // 全台總覽只放小圓點，縣市名稱與完整列表放在右側面板，避免標籤互相重疊
      for (const county of COUNTIES) {
        const el = document.createElement("button");
        el.type = "button";
        el.title = county.name;
        el.setAttribute("aria-label", `查看${county.name}`);
        el.className =
          // 注意：不要在 hover 時使用 transform／scale，MapLibre 會直接在這個元素上設定定位用的 transform，
          // 否則會造成標記跳動。
          "h-4 w-4 cursor-pointer rounded-full border-2 border-white bg-zinc-800 shadow-md hover:bg-zinc-600";
        el.addEventListener("click", () =>
          router.push(`/map?county=${county.slug}`),
        );
        markersRef.current.push(
          new maplibregl.Marker({ element: el })
            .setLngLat(county.center)
            .addTo(map),
        );
      }
      return;
    }

    if (view.county) {
      // 縣市模式：目前只有行政區統計（政府成交租金）。樣本不足的行政區只顯示樣本數，不顯示中位數。
      for (const district of countyDistricts) {
        if (!district.position) continue;
        const el = createDotElement({
          label: `${district.name}：查看成交租金統計`,
          active: district.name === selectedDistrictName,
          onClick: () => setDistrictSelection({ key: viewKey, name: district.name }),
        });
        markersRef.current.push(
          new maplibregl.Marker({ element: el })
            .setLngLat(district.position)
            .addTo(map),
        );
      }

      // 選取行政區後：路段標記（路段中心點，約略位置，不是建物位置）
      for (const road of districtRoads) {
        const el = createDotElement({
          label: "查看此路段的成交租金統計（約略位置）",
          active: road.name === selectedRoadName,
          onClick: () => setRoadSelection({ key: viewKey, name: road.name }),
        });
        markersRef.current.push(
          new maplibregl.Marker({ element: el })
            .setLngLat(road.position)
            .addTo(map),
        );
      }

      for (const property of getPropertiesInCounty(view.county.slug)) {
        const el = createMarkerElement({
          text: formatRentLabel(property.listedRentPerMonth),
          label: `${property.address}，刊登租金 ${formatRentLabel(property.listedRentPerMonth)}`,
          active: property.id === selectedId,
          onClick: () => setSelection({ key: viewKey, id: property.id }),
        });
        markersRef.current.push(
          new maplibregl.Marker({ element: el })
            .setLngLat(property.position)
            .addTo(map),
        );
      }
    }
  }, [
    view,
    viewKey,
    selectedId,
    selectedDistrictName,
    selectedRoadName,
    countyDistricts,
    districtRoads,
    router,
  ]);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6 sm:px-6">
      <nav
        aria-label="breadcrumb"
        className="text-sm text-zinc-600 dark:text-zinc-400"
      >
        <Link href="/" className="hover:underline">
          首頁
        </Link>
        <span aria-hidden="true"> / </span>
        {view.county ? (
          <>
            <Link href="/map" className="hover:underline">
              地圖
            </Link>
            <span aria-hidden="true"> / </span>
            <span aria-current="page">{view.county.name}</span>
          </>
        ) : (
          <span aria-current="page">地圖</span>
        )}
      </nav>

      {view.notice && (
        <p
          role="status"
          className="rounded-lg border border-zinc-300 bg-zinc-50 px-4 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        >
          {view.notice}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div
          ref={containerRef}
          role="region"
          aria-label="租屋資訊地圖"
          className="h-[60vh] min-h-96 w-full overflow-hidden rounded-xl border border-zinc-300 dark:border-zinc-700"
        />

        <aside className="flex flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-5 dark:border-zinc-700 dark:bg-zinc-950">
          {selectedProperty ? (
            <PropertyPanel property={selectedProperty} />
          ) : selectedRoad && selectedDistrict ? (
            <DistrictPanel
              area={selectedRoad}
              road={{
                district: selectedDistrict.name,
                precision: selectedRoad.precision,
              }}
            />
          ) : selectedDistrict ? (
            <DistrictPanel area={selectedDistrict} />
          ) : view.county ? (
            <section aria-labelledby="county-heading" className="flex flex-col gap-3">
              <h2 id="county-heading" className="text-lg font-semibold">
                {view.county.name}
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                成交租金共 {countyTotal?.n ?? 0} 筆（所有類型合計，不計中位數）。
                點選地圖上的行政區，可查看依房屋類型分開的統計。中位數至少需要 {MIN_SAMPLE} 筆。
              </p>
              {countyDistricts.length > 0 && (
                <ul className="grid grid-cols-2 gap-2 text-sm">
                  {countyDistricts.map((d) => (
                    <li key={d.name}>
                      <button
                        type="button"
                        className="w-full rounded-md px-2 py-1 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        onClick={() => setDistrictSelection({ key: viewKey, name: d.name })}
                      >
                        {d.name}（{d.total.n} 筆）
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : (
            <section aria-labelledby="county-list-heading" className="flex flex-col gap-3">
              <h2 id="county-list-heading" className="text-lg font-semibold">
                選擇縣市
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                點選地圖上的圓點，或從下方列表選擇縣市。
              </p>
              <ul className="grid grid-cols-2 gap-2 text-sm">
                {COUNTIES.map((county) => (
                  <li key={county.slug}>
                    <Link
                      href={`/map?county=${county.slug}`}
                      className="block rounded-md px-2 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      {county.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {view.mode !== "overview" && (
            <Link href="/map" className="text-sm font-medium underline">
              返回全台地圖
            </Link>
          )}
        </aside>
      </div>
    </main>
  );
}
