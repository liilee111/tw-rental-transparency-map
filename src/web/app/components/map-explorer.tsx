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
  getVillagesForCounty,
  MIN_SAMPLE,
  SOCIAL_HOUSING_N,
  type DistrictArea,
  type VillageArea,
} from "@/lib/areas";
import {
  boundariesBounds,
  buildDistrictFeatures,
  buildVillageFeatures,
  colorExpression,
  colorRange,
  formatNumber,
  formatPing,
  formatWan,
  pingMedian,
  RENT_TYPES,
  rentTypeLabel,
  villageBounds,
  type RentType,
} from "@/lib/district-map";
import { PropertyPanel } from "./property-panel";
import { DistrictPanel } from "./district-panel";
import { DistrictLegend } from "./district-legend";
import { RentCheck } from "./rent-check";

const NO_DISTRICTS: readonly DistrictArea[] = [];
const NO_VILLAGES: readonly VillageArea[] = [];

const DISTRICT_SOURCE = "districts";
const DISTRICT_LINE = "district-line";
const DISTRICT_LABEL = "district-label";
const VILLAGE_SOURCE = "villages";
const VILLAGE_FILL = "village-fill";
const VILLAGE_LINE = "village-line";
const VILLAGE_POOL = "village-pool";
const VILLAGE_SELECTED = "village-selected";
const VILLAGE_LABEL = "village-label";
const AREA_LAYERS = [
  VILLAGE_FILL,
  VILLAGE_LINE,
  DISTRICT_LINE,
  VILLAGE_POOL,
  VILLAGE_SELECTED,
  VILLAGE_LABEL,
  DISTRICT_LABEL,
];
/** 這個縮放等級以上才顯示里名，以下顯示行政區名。 */
const VILLAGE_LABEL_ZOOM = 13;
/** 縮小到這個等級以下就隱藏行政區名與里界，避免文字和線條擠成一團。手機的全市畫面約為 9.7～10。 */
const DISTRICT_LABEL_MIN_ZOOM = 9.5;
/** 從上面的等級開始淡出，到這個等級以下整個區域圖層（顏色、界線、滑過與點擊）都不顯示。 */
const AREA_MIN_ZOOM = 9;
/** 隨縮放淡出的不透明度。 */
const fadeIn = (opacity: number): maplibregl.ExpressionSpecification => [
  "interpolate",
  ["linear"],
  ["zoom"],
  AREA_MIN_ZOOM,
  0,
  DISTRICT_LABEL_MIN_ZOOM,
  opacity,
];
const CITY_BOUNDS = boundariesBounds();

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

const formatRentLabel = formatWan;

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

  // 選取的行政區（只在縣市模式下有效），以網址為 key。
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

  // 選取的里。`zoom` 為 true 表示從下拉選單選的，鏡頭要移過去（地圖上點的則不移動）。
  const [villageSelection, setVillageSelection] = useState<{
    key: string;
    id: number;
    zoom: boolean;
  } | null>(null);
  const countyVillages = useMemo(
    () => (countySlug ? getVillagesForCounty(countySlug) : NO_VILLAGES),
    [countySlug],
  );
  const selectedVillage =
    villageSelection?.key === viewKey
      ? (countyVillages.find((v) => v.id === villageSelection.id) ?? null)
      : null;
  const countyTotal = countySlug ? getCountyAreaTotal(countySlug) : null;

  // 地圖目前顯示的房屋類型（類型之間不合併計算）
  const [rentType, setRentType] = useState<RentType>("套房");
  const range = useMemo(
    () => colorRange(countyDistricts, countyVillages, rentType),
    [countyDistricts, countyVillages, rentType],
  );
  const showChoropleth = countyDistricts.length > 0;

  // 選取的里若用了相鄰里合併，地圖上標出合併的範圍
  const pooledIds = selectedVillage?.byType[rentType]?.sufficient
    ? null
    : (selectedVillage?.pooled[rentType]?.villages ?? null);

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [mapReady, setMapReady] = useState(false);

  // 地圖事件處理器在建立地圖時就註冊，用 ref 取得最新的 viewKey
  const viewKeyRef = useRef(viewKey);
  useEffect(() => {
    viewKeyRef.current = viewKey;
  }, [viewKey]);

  function selectVillage(v: VillageArea, zoom: boolean) {
    setDistrictSelection({ key: viewKeyRef.current, name: v.district });
    setVillageSelection({ key: viewKeyRef.current, id: v.id, zoom });
    setSelection(null);
  }
  const selectVillageRef = useRef(selectVillage);
  useEffect(() => {
    selectVillageRef.current = selectVillage;
  });
  const villagesRef = useRef(countyVillages);
  useEffect(() => {
    villagesRef.current = countyVillages;
  }, [countyVillages]);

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

    map.on("load", () => {
      const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
      map.addSource(VILLAGE_SOURCE, { type: "geojson", data: empty });
      map.addSource(DISTRICT_SOURCE, { type: "geojson", data: empty });

      // 里：顏色只代表價格，樣本不足為灰色。是否合併相鄰里在滑過與面板中說明
      map.addLayer({
        id: VILLAGE_FILL,
        type: "fill",
        source: VILLAGE_SOURCE,
        minzoom: AREA_MIN_ZOOM,
        paint: {
          "fill-color": "#d4d4d8",
          "fill-opacity": fadeIn(0.8),
        },
      });
      map.addLayer({
        id: VILLAGE_LINE,
        type: "line",
        source: VILLAGE_SOURCE,
        minzoom: DISTRICT_LABEL_MIN_ZOOM,
        paint: {
          "line-color": "#ffffff",
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.3, 14, 1.2],
        },
      });
      map.addLayer({
        id: DISTRICT_LINE,
        type: "line",
        source: DISTRICT_SOURCE,
        minzoom: AREA_MIN_ZOOM,
        paint: {
          "line-color": "#3f3f46",
          "line-width": ["interpolate", ["linear"], ["zoom"], AREA_MIN_ZOOM, 0.8, 10, 1.6],
          "line-opacity": fadeIn(1),
        },
      });
      map.addLayer({
        id: VILLAGE_POOL,
        type: "line",
        source: VILLAGE_SOURCE,
        minzoom: AREA_MIN_ZOOM,
        filter: ["==", ["get", "id"], -1],
        paint: { "line-color": "#f59e0b", "line-width": 1.5, "line-dasharray": [2, 1.5] },
      });
      map.addLayer({
        id: VILLAGE_SELECTED,
        type: "line",
        source: VILLAGE_SOURCE,
        minzoom: AREA_MIN_ZOOM,
        filter: ["==", ["get", "id"], -1],
        paint: { "line-color": "#f59e0b", "line-width": 3.5 },
      });
      const labelPaint = {
        "text-color": "#18181b",
        "text-halo-color": "#ffffff",
        "text-halo-width": 1.5,
      };
      map.addLayer({
        id: VILLAGE_LABEL,
        type: "symbol",
        source: VILLAGE_SOURCE,
        minzoom: VILLAGE_LABEL_ZOOM,
        layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 11 },
        paint: labelPaint,
      });
      map.addLayer({
        id: DISTRICT_LABEL,
        type: "symbol",
        source: DISTRICT_SOURCE,
        minzoom: DISTRICT_LABEL_MIN_ZOOM,
        maxzoom: VILLAGE_LABEL_ZOOM,
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Bold"],
          "text-size": ["interpolate", ["linear"], ["zoom"], DISTRICT_LABEL_MIN_ZOOM, 10, 10.4, 12],
          // 只有 12 個行政區，全部顯示，避免小區（大同、萬華）的標籤被碰撞規則隱藏
          "text-allow-overlap": true,
        },
        paint: labelPaint,
      });

      // 滑過里：顯示名稱、每坪中位數與紀錄筆數
      const popup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 10,
      });
      map.on("mousemove", VILLAGE_FILL, (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties as {
          name: string;
          district: string;
          median?: number;
          pooled: number;
          n: number;
        };
        const el = document.createElement("div");
        el.className = "text-xs text-zinc-900";
        const title = document.createElement("strong");
        title.textContent = `${p.district} ${p.name}`;
        const body = document.createElement("div");
        body.textContent =
          p.median === undefined ? "資料不足，不顯示租金" : `中位數 ${formatPing(p.median)}`;
        const records = document.createElement("div");
        records.textContent =
          p.median === undefined
            ? "點選可改看行政區行情"
            : `${p.n} 筆租賃紀錄${p.pooled ? "（含相鄰里）" : ""}`;
        el.append(title, body, records);
        popup.setLngLat(e.lngLat).setDOMContent(el).addTo(map);
      });
      map.on("mouseleave", VILLAGE_FILL, () => popup.remove());

      // 點擊任一處：選取該處的里（同時選取所屬行政區）
      map.on("click", VILLAGE_FILL, (e) => {
        if (e.originalEvent.target !== map.getCanvas()) return;
        const id = e.features?.[0]?.properties?.id;
        const v = villagesRef.current.find((x) => x.id === id);
        if (v) selectVillageRef.current(v, false);
      });
      map.on("mouseenter", VILLAGE_FILL, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", VILLAGE_FILL, () => {
        map.getCanvas().style.cursor = "";
      });

      setMapReady(true);
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 里與行政區圖層：資料、顏色、顯示與否
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
    (map.getSource(VILLAGE_SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(
      showChoropleth
        ? (buildVillageFeatures(countyVillages, rentType) as GeoJSON.FeatureCollection)
        : empty,
    );
    (map.getSource(DISTRICT_SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(
      showChoropleth
        ? (buildDistrictFeatures(countyDistricts) as GeoJSON.FeatureCollection)
        : empty,
    );
    map.setPaintProperty(
      VILLAGE_FILL,
      "fill-color",
      colorExpression(range) as maplibregl.ExpressionSpecification,
    );
    for (const id of AREA_LAYERS) {
      map.setLayoutProperty(id, "visibility", showChoropleth ? "visible" : "none");
    }
  }, [mapReady, showChoropleth, countyDistricts, countyVillages, rentType, range]);

  // 選取的里外框，以及合併時用到的相鄰里（虛線）
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.setFilter(VILLAGE_SELECTED, ["==", ["get", "id"], selectedVillage?.id ?? -1]);
    map.setFilter(
      VILLAGE_POOL,
      pooledIds ? ["in", ["get", "id"], ["literal", pooledIds]] : ["==", ["get", "id"], -1],
    );
  }, [mapReady, selectedVillage, pooledIds]);

  // 從下拉選單選里時，鏡頭移到該里
  const zoomToVillage = villageSelection?.zoom ? villageSelection.id : null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || zoomToVillage === null) return;
    const b = villageBounds(zoomToVillage);
    if (b) map.fitBounds(b, { padding: 80, maxZoom: 15, duration: 800 });
  }, [mapReady, zoomToVillage]);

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
    } else if (view.mode === "county" && CITY_BOUNDS && showChoropleth) {
      map.fitBounds(CITY_BOUNDS, { padding: 24, duration: 1000 });
    } else {
      map.flyTo({
        center: view.county.center,
        zoom: view.mode === "address" ? FALLBACK_ZOOM : COUNTY_ZOOM,
        duration: 1000,
      });
    }
  }, [view, showChoropleth]);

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
      // 縣市模式：里與行政區是地圖圖層（見上方 effect），這裡只放建物標記。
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
  }, [view, viewKey, selectedId, router]);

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
        <div className="flex flex-col gap-2">
          {showChoropleth && (
            <div
              role="radiogroup"
              aria-label="房屋類型"
              className="flex flex-wrap items-center gap-2 text-sm"
            >
              <span className="text-zinc-600 dark:text-zinc-400">房屋類型：</span>
              {RENT_TYPES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="radio"
                  aria-checked={rentType === t.key}
                  onClick={() => setRentType(t.key)}
                  className={
                    rentType === t.key
                      ? "rounded-full bg-zinc-900 px-3 py-1 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "rounded-full border border-zinc-300 px-3 py-1 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                  }
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
          <div
            ref={containerRef}
            role="region"
            aria-label="租屋資訊地圖"
            className="h-[60vh] min-h-96 w-full overflow-hidden rounded-xl border border-zinc-300 dark:border-zinc-700"
          />
          {showChoropleth && <DistrictLegend range={range} rentType={rentType} />}
        </div>

        <aside className="flex flex-col gap-4 rounded-xl border border-zinc-300 bg-white p-5 dark:border-zinc-700 dark:bg-zinc-950">
          {showChoropleth && !selectedProperty && (
            <RentCheck
              districts={countyDistricts}
              villages={countyVillages}
              districtName={selectedDistrictName}
              villageId={selectedVillage?.id ?? null}
              rentType={rentType}
              onDistrictChange={(name) => {
                setDistrictSelection({ key: viewKey, name });
                setVillageSelection(null);
              }}
              onVillageChange={(id) => {
                const v = countyVillages.find((x) => x.id === id);
                if (v) selectVillage(v, true);
                else setVillageSelection(null);
              }}
            />
          )}
          {selectedProperty ? (
            <PropertyPanel property={selectedProperty} />
          ) : selectedVillage && selectedDistrict ? (
            <DistrictPanel
              area={selectedVillage}
              village={{
                district: selectedDistrict.name,
                pooled: selectedVillage.pooled,
                villageName: (id) => countyVillages.find((v) => v.id === id)?.name ?? "",
              }}
              rentType={rentType}
            />
          ) : selectedDistrict ? (
            <DistrictPanel area={selectedDistrict} social={selectedDistrict.socialHousing} rentType={rentType} />
          ) : view.county ? (
            <section aria-labelledby="county-heading" className="flex flex-col gap-3">
              <h2 id="county-heading" className="text-lg font-semibold">
                {view.county.name}
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                市場成交共 {formatNumber(countyTotal?.n ?? 0)} 筆（各類型分開計算；
                另有社會住宅包租代管 {formatNumber(SOCIAL_HOUSING_N)} 筆不列入行情）。
                點擊地圖任一處可查看該里的統計。中位數至少需要 {MIN_SAMPLE} 筆。
              </p>
              {countyDistricts.length > 0 && (
                <p className="-mb-1 text-xs text-zinc-600 dark:text-zinc-400">
                  各區「{rentTypeLabel(rentType)}」每坪月租金中位數（元/坪）與紀錄筆數
                </p>
              )}
              {countyDistricts.length > 0 && (
                <ul className="grid grid-cols-2 gap-2 text-sm">
                  {countyDistricts.map((d) => (
                    <li key={d.name}>
                      <button
                        type="button"
                        className="w-full rounded-md px-2 py-1 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        onClick={() => {
                          setDistrictSelection({ key: viewKey, name: d.name });
                          setVillageSelection(null);
                        }}
                      >
                        <span className="font-medium">{d.name}</span>{" "}
                        <span className="text-zinc-600 dark:text-zinc-400">
                          {(() => {
                            const v = pingMedian(d.byType[rentType]);
                            return v !== null ? formatNumber(v) : "樣本不足";
                          })()}
                          <span className="block text-xs">
                            {formatNumber(d.byType[rentType]?.pingRentN ?? 0)} 筆
                          </span>
                        </span>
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

          {selectedVillage && selectedDistrict && (
            <button
              type="button"
              className="text-left text-sm font-medium underline"
              onClick={() => setVillageSelection(null)}
            >
              查看整個{selectedDistrict.name}
            </button>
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
