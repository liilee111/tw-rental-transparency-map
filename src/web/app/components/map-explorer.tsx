"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  findPropertyByAddress,
  getPropertiesInCounty,
  resolveCountyFromAddress,
  resolvePlaceFromAddress,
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
import { viewLimits } from "@/lib/map-limits";
import { PROPERTIES, type Property } from "@/lib/properties";
import {
  getDistrict,
  getDistrictsForCounty,
  getVillagesForCounty,
  type DistrictArea,
  type VillageArea,
} from "@/lib/areas";
import {
  boundariesBounds,
  buildDistrictFeatures,
  buildVillageFeatures,
  colorExpression,
  colorRange,
  districtBounds,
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
import { AddressSearchForm } from "./address-search-form";
import { RentCheck } from "./rent-check";

const NO_DISTRICTS: readonly DistrictArea[] = [];
const NO_VILLAGES: readonly VillageArea[] = [];

const DISTRICT_SOURCE = "districts";
const DISTRICT_LINE = "district-line";
const DISTRICT_SELECTED = "district-selected";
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
  DISTRICT_SELECTED,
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
/** 全台總覽四周的留白（像素）。 */
const OVERVIEW_PADDING = 24;
const CITY_BOUNDS = boundariesBounds();

/** 顯示全市。小螢幕要避開上方的搜尋列與下方的圖例，且不能縮到區域顏色淡出的等級。 */
function fitCity(map: maplibregl.Map) {
  if (!CITY_BOUNDS) return;
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const padding =
    w < 768 && h > 480 ? { top: 130, bottom: 100, left: 16, right: 16 } : Math.min(48, h / 10);
  const camera = map.cameraForBounds(CITY_BOUNDS, { padding });
  if (!camera) return;
  map.easeTo({
    ...camera,
    zoom: Math.max(camera.zoom ?? 0, DISTRICT_LABEL_MIN_ZOOM + 0.1),
    duration: 1000,
  });
}

/** 右側面板：關閉、縣市總覽（可直接比較租金），或某個行政區／里。 */
type Panel =
  | { kind: "closed" }
  | { kind: "county" }
  | {
      kind: "place";
      district: string;
      villageId: number | null;
      /** 鏡頭移到該處（搜尋或下拉選單）；地圖上點選的則只在看不到時才移動。 */
      zoom: boolean;
    };

/** 地圖畫面的狀態，由網址參數推導：`?county=` 或 `?q=`，兩者都沒有則為全台總覽。 */
type View = {
  mode: "overview" | "county" | "address";
  county: County | null;
  /** 地址模式下命中的建物。 */
  property: Property | null;
  /** 換了網址時面板的初始狀態。 */
  panel: Panel;
  /** 搜尋結果的說明。 */
  notice: string | null;
};

function buildView(countyParam: string | null, queryParam: string | null): View {
  const q = queryParam?.trim() ?? "";

  if (q !== "") {
    const property = findPropertyByAddress(q);
    const county = property
      ? getCountyBySlug(property.countySlug) ?? null
      : resolveCountyFromAddress(q);

    if (!county) {
      return {
        mode: "overview",
        county: null,
        property: null,
        panel: { kind: "closed" },
        notice: "無法辨識此地址所在的縣市，請輸入含縣市的地址，例如「臺北市中山區…」。",
      };
    }

    const base = { mode: "address" as const, county, property };
    if (property) {
      return { ...base, panel: { kind: "county" }, notice: "已找到此地址的資料。" };
    }
    const districts = getDistrictsForCounty(county.slug);
    if (districts.length === 0) {
      return { ...base, panel: { kind: "county" }, notice: null };
    }
    const place = resolvePlaceFromAddress(q, districts, getVillagesForCounty(county.slug));
    if (!place) {
      return {
        ...base,
        panel: { kind: "county" },
        notice: "無法從地址判斷行政區，請在下方選擇，或點選地圖。",
      };
    }
    return {
      ...base,
      panel: {
        kind: "place",
        district: place.district,
        villageId: place.village?.id ?? null,
        zoom: true,
      },
      notice: place.village
        ? null
        : `已依地址定位到${place.district}。選擇里或點選地圖，可以看更精確的範圍。`,
    };
  }

  const county = countyParam ? getCountyBySlug(countyParam) ?? null : null;
  if (county) {
    const hasData = getDistrictsForCounty(county.slug).length > 0;
    return {
      mode: "county",
      county,
      property: null,
      panel: { kind: hasData ? "closed" : "county" },
      notice: null,
    };
  }

  return {
    mode: "overview",
    county: null,
    property: null,
    panel: { kind: "closed" },
    notice: null,
  };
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

  // 面板狀態以網址為 key：換了搜尋條件就回到該網址的初始狀態
  const [panelState, setPanelState] = useState<{ key: string; panel: Panel } | null>(null);
  const panel = panelState?.key === viewKey ? panelState.panel : view.panel;
  const setPanel = (next: Panel) => {
    // 空字串＝明確取消，才不會退回網址命中的建物
    setSelection({ key: viewKey, id: "" });
    setPanelState({ key: viewKey, panel: next });
  };
  // 搜尋說明只在使用者還沒改選其他地點時顯示
  const notice = panelState?.key === viewKey ? null : view.notice;
  const panelOpen = panel.kind !== "closed" || selectedProperty !== null;
  const selectedDistrictName = panel.kind === "place" ? panel.district : null;
  const countySlug = view.county?.slug ?? null;
  const selectedDistrict =
    countySlug && selectedDistrictName
      ? getDistrict(countySlug, selectedDistrictName)
      : null;
  const countyDistricts = useMemo(
    () => (countySlug ? getDistrictsForCounty(countySlug) : NO_DISTRICTS),
    [countySlug],
  );

  const countyVillages = useMemo(
    () => (countySlug ? getVillagesForCounty(countySlug) : NO_VILLAGES),
    [countySlug],
  );
  const selectedVillage =
    panel.kind === "place"
      ? (countyVillages.find((v) => v.id === panel.villageId) ?? null)
      : null;

  // 地圖目前顯示的房屋類型（類型之間不合併計算）
  const [rentType, setRentType] = useState<RentType>("套房");
  const [rentInput, setRentInput] = useState("");
  const [pingInput, setPingInput] = useState("");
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
  // 樣式與圖層已載入的地圖。存地圖本身而不是布林值：地圖重建時（例如開發時的 Fast Refresh），
  // 舊的「已載入」狀態不會被誤用在還沒載入的新地圖上。
  const [loadedMap, setLoadedMap] = useState<maplibregl.Map | null>(null);

  function selectVillage(v: VillageArea, zoom: boolean) {
    setPanel({ kind: "place", district: v.district, villageId: v.id, zoom });
  }
  // 地圖事件處理器在建立地圖時就註冊，用 ref 取得最新的函式
  const selectVillageRef = useRef(selectVillage);
  useEffect(() => {
    selectVillageRef.current = selectVillage;
  });
  const villagesRef = useRef(countyVillages);
  useEffect(() => {
    villagesRef.current = countyVillages;
  }, [countyVillages]);

  // 面板開關會改變地圖大小。MapLibre 預設固定中心點，畫面會跳動；這裡改為固定左上角。
  const sizeRef = useRef<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const map = mapRef.current;
    const before = sizeRef.current;
    if (!map || !before) return;
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    if (w === before.w && h === before.h) return;
    map.resize();
    map.panBy([(w - before.w) / 2, (h - before.h) / 2], { duration: 0 });
  }, [panelOpen]);

  // 建立地圖（只做一次）
  useEffect(() => {
    if (!containerRef.current) return;

    maplibregl.setWorkerUrl(MAPLIBRE_WORKER_URL);
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: TILE_STYLE_URL,
      bounds: TAIWAN_BOUNDS,
      fitBoundsOptions: { padding: OVERVIEW_PADDING },
      renderWorldCopies: false,
    });
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "top-right",
    );
    mapRef.current = map;
    const handleSize = () => {
      const { clientWidth: w, clientHeight: h } = map.getContainer();
      sizeRef.current = { w, h };
      // 最多縮小到看見全台，不顯示其他國家與大陸
      const limits = viewLimits(TAIWAN_BOUNDS, w, h, OVERVIEW_PADDING);
      if (limits) {
        map.setMinZoom(limits.minZoom);
        map.setMaxBounds(limits.maxBounds);
      }
    };
    handleSize();
    map.on("resize", handleSize);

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
        id: DISTRICT_SELECTED,
        type: "line",
        source: DISTRICT_SOURCE,
        minzoom: AREA_MIN_ZOOM,
        filter: ["==", ["get", "name"], ""],
        paint: { "line-color": "#f59e0b", "line-width": 3.5 },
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

      setLoadedMap(map);
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 里與行政區圖層：資料、顏色、顯示與否
  useEffect(() => {
    const map = mapRef.current;
    if (!map || map !== loadedMap) return;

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
  }, [loadedMap, showChoropleth, countyDistricts, countyVillages, rentType, range]);

  // 選取的里外框，以及合併時用到的相鄰里（虛線）
  useEffect(() => {
    const map = mapRef.current;
    if (!map || map !== loadedMap) return;
    map.setFilter(DISTRICT_SELECTED, [
      "==",
      ["get", "name"],
      selectedVillage ? "" : (selectedDistrictName ?? ""),
    ]);
    map.setFilter(VILLAGE_SELECTED, ["==", ["get", "id"], selectedVillage?.id ?? -1]);
    map.setFilter(
      VILLAGE_POOL,
      pooledIds ? ["in", ["get", "id"], ["literal", pooledIds]] : ["==", ["get", "id"], -1],
    );
  }, [loadedMap, selectedVillage, selectedDistrictName, pooledIds]);

  // 依搜尋結果移動鏡頭
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (view.mode === "overview" || !view.county) {
      map.fitBounds(TAIWAN_BOUNDS, { padding: OVERVIEW_PADDING, duration: 800 });
      return;
    }

    if (view.property) {
      map.flyTo({
        center: view.property.position,
        zoom: PROPERTY_ZOOM,
        duration: 1000,
      });
    } else if (view.panel.kind === "place") {
      return; // 由下方的 effect 移到該行政區或里
    } else if (showChoropleth) {
      fitCity(map);
    } else {
      map.flyTo({
        center: view.county.center,
        zoom: view.mode === "address" ? FALLBACK_ZOOM : COUNTY_ZOOM,
        duration: 1000,
      });
    }
  }, [view, showChoropleth]);

  // 選了地點：搜尋或下拉選單時移過去；地圖上點選時，只有被面板擋到才移動
  const focusDistrict = selectedDistrictName;
  const focusVillage = selectedVillage?.id ?? null;
  const focusZoom = panel.kind === "place" && panel.zoom;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusDistrict) return;
    const bounds =
      focusVillage !== null ? villageBounds(focusVillage) : districtBounds(focusDistrict);
    if (!bounds) return;
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    if (focusZoom) {
      map.fitBounds(bounds, { padding: Math.min(80, w / 8, h / 8), maxZoom: 15, duration: 800 });
      return;
    }
    const center = new maplibregl.LngLatBounds(bounds).getCenter();
    const { x, y } = map.project(center);
    if (x < 40 || x > w - 40 || y < 40 || y > h - 40) map.easeTo({ center, duration: 500 });
  }, [viewKey, focusDistrict, focusVillage, focusZoom]);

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

  const floating =
    "pointer-events-auto rounded-xl bg-white text-zinc-900 shadow-md dark:bg-zinc-950 dark:text-zinc-100";

  return (
    <main className="flex h-[calc(100dvh-3.5rem)] flex-col overflow-hidden md:flex-row">
      <h1 className="sr-only">租金地圖</h1>
      <div className="relative min-h-0 min-w-0 flex-1">
        <div ref={containerRef} role="region" aria-label="租屋資訊地圖" className="h-full w-full" />

        {/* 浮在地圖上的控制項；空白處不擋住地圖操作 */}
        <div className="pointer-events-none absolute top-3 right-14 left-3 flex max-w-md flex-col items-start gap-2">
          <div className={`${floating} w-full p-1.5`}>
            <AddressSearchForm key={queryParam ?? ""} compact initialValue={queryParam ?? ""} />
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <select
              aria-label="縣市"
              className={`${floating} px-2 py-1.5`}
              value={countySlug ?? ""}
              onChange={(e) =>
                router.push(e.target.value ? `/map?county=${e.target.value}` : "/map")
              }
            >
              <option value="">全台灣</option>
              {COUNTIES.map((county) => (
                <option key={county.slug} value={county.slug}>
                  {county.name}
                </option>
              ))}
            </select>
            {showChoropleth && (
              <div role="radiogroup" aria-label="房屋類型" className={`${floating} flex gap-1 p-1`}>
                {RENT_TYPES.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    role="radio"
                    aria-checked={rentType === t.key}
                    onClick={() => setRentType(t.key)}
                    className={`rounded-lg px-2.5 py-1 whitespace-nowrap ${
                      rentType === t.key
                        ? "bg-zinc-900 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {notice && !panelOpen && (
            <p role="status" className={`${floating} px-3 py-2 text-sm`}>
              {notice}
            </p>
          )}
        </div>

        {showChoropleth && (
          <div
            className={`pointer-events-none absolute bottom-16 left-3 md:bottom-12 ${panelOpen ? "hidden md:block" : ""}`}
          >
            <DistrictLegend range={range} rentType={rentType} />
          </div>
        )}
        {showChoropleth && !panelOpen && (
          <button
            type="button"
            onClick={() => setPanel({ kind: "county" })}
            className="absolute right-3 bottom-16 md:bottom-12 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white shadow-md hover:bg-zinc-700"
          >
            比較租金
          </button>
        )}
      </div>

      {panelOpen && (
        <aside
          aria-labelledby="panel-heading"
          className="flex h-[55%] shrink-0 flex-col border-t border-zinc-200 bg-white text-zinc-900 md:h-full md:w-[380px] md:border-t-0 md:border-l dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
        >
          <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
            <div>
              {!selectedProperty && selectedDistrict && (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {view.county?.name}
                  {selectedVillage && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className="underline"
                        title={`查看整個${selectedDistrict.name}`}
                        onClick={() =>
                          setPanel({
                            kind: "place",
                            district: selectedDistrict.name,
                            villageId: null,
                            zoom: true,
                          })
                        }
                      >
                        {selectedDistrict.name}
                      </button>
                    </>
                  )}
                </p>
              )}
              <h2 id="panel-heading" className="text-xl font-semibold">
                {selectedProperty
                  ? "建物資訊"
                  : (selectedVillage?.name ?? selectedDistrict?.name ?? view.county?.name)}
              </h2>
            </div>
            <button
              type="button"
              aria-label="關閉面板"
              onClick={() => setPanel({ kind: "closed" })}
              className="-mr-2 rounded-md p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 stroke-current stroke-2">
                <path d="M5 5l14 14M19 5L5 19" />
              </svg>
            </button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 pb-6">
            {notice && (
              <p role="status" className="rounded-lg bg-zinc-100 px-3 py-2 text-sm dark:bg-zinc-900">
                {notice}
              </p>
            )}
            {selectedProperty && <PropertyPanel property={selectedProperty} />}
            {!selectedProperty && selectedDistrict && (
              <DistrictPanel
                area={selectedVillage ?? selectedDistrict}
                village={
                  selectedVillage
                    ? {
                        pooled: selectedVillage.pooled,
                        villageName: (id) => countyVillages.find((v) => v.id === id)?.name ?? "",
                      }
                    : undefined
                }
                social={selectedVillage ? undefined : selectedDistrict.socialHousing}
                rentType={rentType}
              />
            )}
            {!selectedProperty && showChoropleth && (
              <RentCheck
                districts={countyDistricts}
                villages={countyVillages}
                districtName={selectedDistrictName}
                villageId={selectedVillage?.id ?? null}
                rentType={rentType}
                rentInput={rentInput}
                pingInput={pingInput}
                onRentInput={setRentInput}
                onPingInput={setPingInput}
                onDistrictChange={(name) =>
                  setPanel({ kind: "place", district: name, villageId: null, zoom: true })
                }
                onVillageChange={(id) => {
                  const v = countyVillages.find((x) => x.id === id);
                  if (v) selectVillage(v, true);
                  else if (selectedDistrictName)
                    setPanel({
                      kind: "place",
                      district: selectedDistrictName,
                      villageId: null,
                      zoom: true,
                    });
                }}
              />
            )}
            {!selectedProperty && !showChoropleth && (
              <p className="text-sm">
                {view.county?.name}目前沒有租金資料。現階段只有
                <Link href="/map?county=taipei" className="font-medium underline">
                  臺北市
                </Link>
                有資料。
              </p>
            )}
            {panel.kind === "county" && !selectedProperty && showChoropleth && (
              <section aria-labelledby="district-list-heading">
                <h3 id="district-list-heading" className="text-sm font-medium">
                  各區{rentTypeLabel(rentType)}每坪月租金中位數（元/坪）
                </h3>
                <ul className="mt-2 grid grid-cols-2 gap-x-2 text-sm">
                  {countyDistricts.map((d) => {
                    const median = pingMedian(d.byType[rentType]);
                    return (
                      <li key={d.name}>
                        <button
                          type="button"
                          className="flex w-full justify-between rounded-md px-2 py-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          onClick={() =>
                            setPanel({ kind: "place", district: d.name, villageId: null, zoom: true })
                          }
                        >
                          <span>{d.name}</span>
                          <span className="text-zinc-600 dark:text-zinc-400">
                            {median !== null ? formatNumber(median) : "資料不足"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {showChoropleth && (
              <Link href="/methodology" className="text-sm font-medium underline">
                資料怎麼來、怎麼計算
              </Link>
            )}
          </div>
        </aside>
      )}
    </main>
  );
}
