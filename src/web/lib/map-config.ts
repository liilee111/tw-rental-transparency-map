/**
 * 地圖相關設定集中在這裡，方便之後更換圖磚來源（見 README／architecture §4）。
 *
 * 目前使用 OpenFreeMap（OpenStreetMap 向量圖磚，免金鑰）。
 * 若改用其他服務（MapTiler、Protomaps 等），只需修改 TILE_STYLE_URL。
 */
export const TILE_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

/**
 * MapLibre Web Worker 的位置。由 scripts/copy-maplibre-worker.mjs 複製到 public/，
 * 因為 Turbopack 無法自動打包 MapLibre 內部的 worker（會導致圖磚無法載入）。
 */
export const MAPLIBRE_WORKER_URL = "/maplibre-gl-worker.mjs";

/** 台灣本島＋離島的大致範圍 [西南, 東北]，用於全台總覽。 */
export const TAIWAN_BOUNDS: [[number, number], [number, number]] = [
  [118.0, 21.8],
  [122.1, 26.5],
];

/** 縣市模式的縮放等級。 */
export const COUNTY_ZOOM = 11;

/** 地址命中建物時的縮放等級。 */
export const PROPERTY_ZOOM = 17;

/** 地址查無資料、退回縣市區域時的縮放等級。 */
export const FALLBACK_ZOOM = 12;
