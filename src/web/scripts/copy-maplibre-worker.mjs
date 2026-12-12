// 將 MapLibre 的 Web Worker 檔案複製到 public/，讓瀏覽器可以直接載入。
// Turbopack 無法自動打包 MapLibre 內部的 worker，因此改由 map-explorer 指向這個檔案。
// 由 postinstall 自動執行；產生的檔案已列入 .gitignore。
import { copyFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const src = path.join(root, "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs");
const dest = path.join(root, "public/maplibre-gl-worker.mjs");

await copyFile(src, dest);
console.log("Copied MapLibre worker to public/maplibre-gl-worker.mjs");
