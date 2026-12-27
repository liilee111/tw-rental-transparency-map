type Bounds = [[number, number], [number, number]];

/** MapLibre 在縮放等級 0 時，整個世界的寬度（像素）。 */
const WORLD_SIZE = 512;

const mercatorX = (lng: number) => (lng + 180) / 360;
const mercatorY = (lat: number) =>
  0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
const lngOf = (x: number) => x * 360 - 180;
const latOf = (y: number) => (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90;

/**
 * 依地圖大小計算縮放與拖曳的限制：最多縮小到剛好看到整個 `bounds`，且不能拖到該畫面以外。
 *
 * 不能直接把 `bounds` 當作 maxBounds：台灣是直長形，寬螢幕會因此無法縮小到看見全台。
 * 所以可拖曳的範圍是「全台剛好入鏡時的整個畫面」。
 */
export function viewLimits(
  [[west, south], [east, north]]: Bounds,
  width: number,
  height: number,
  padding: number,
): { minZoom: number; maxBounds: Bounds } | null {
  const w = width - padding * 2;
  const h = height - padding * 2;
  if (w <= 0 || h <= 0) return null;

  const [x0, x1] = [mercatorX(west), mercatorX(east)];
  const [y0, y1] = [mercatorY(north), mercatorY(south)];
  const scale = Math.min(w / (x1 - x0), h / (y1 - y0));

  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const [halfW, halfH] = [width / 2 / scale, height / 2 / scale];
  return {
    minZoom: Math.log2(scale / WORLD_SIZE),
    maxBounds: [
      [lngOf(cx - halfW), latOf(cy + halfH)],
      [lngOf(cx + halfW), latOf(cy - halfH)],
    ],
  };
}
