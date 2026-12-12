/**
 * 臺灣 22 個直轄市、縣（市）。
 *
 * `name` 使用正式寫法（「臺」），見 CONTRIBUTING.md §4.2。
 * `slug` 用於網址，例如 taipei（用於 ?county= 參數）。
 * `aliases` 收錄正式名稱以外的常見稱呼；「台／臺」與省略「市／縣」的寫法
 * 由搜尋時的正規化處理，不需要列在這裡。
 */
export type County = {
  slug: string;
  name: string;
  aliases: readonly string[];
  /** 縣市大致中心點 [經度, 緯度]，用於地圖定位（非行政界線）。 */
  center: [number, number];
};

export const COUNTIES: readonly County[] = [
  // 直轄市
  { slug: "taipei", name: "臺北市", aliases: [], center: [121.5654, 25.033] },
  { slug: "new-taipei", name: "新北市", aliases: [], center: [121.4628, 25.012] },
  { slug: "taoyuan", name: "桃園市", aliases: [], center: [121.2978, 24.9936] },
  { slug: "taichung", name: "臺中市", aliases: [], center: [120.6736, 24.1477] },
  { slug: "tainan", name: "臺南市", aliases: [], center: [120.227, 23.0] },
  { slug: "kaohsiung", name: "高雄市", aliases: [], center: [120.3014, 22.6273] },
  // 市
  { slug: "keelung", name: "基隆市", aliases: [], center: [121.7419, 25.1276] },
  { slug: "hsinchu-city", name: "新竹市", aliases: [], center: [120.9675, 24.8138] },
  { slug: "chiayi-city", name: "嘉義市", aliases: [], center: [120.45, 23.48] },
  // 縣
  { slug: "hsinchu-county", name: "新竹縣", aliases: [], center: [121.01, 24.839] },
  { slug: "miaoli", name: "苗栗縣", aliases: [], center: [120.82, 24.56] },
  { slug: "changhua", name: "彰化縣", aliases: [], center: [120.54, 24.07] },
  { slug: "nantou", name: "南投縣", aliases: [], center: [120.97, 23.91] },
  { slug: "yunlin", name: "雲林縣", aliases: [], center: [120.42, 23.75] },
  { slug: "chiayi-county", name: "嘉義縣", aliases: [], center: [120.32, 23.46] },
  { slug: "pingtung", name: "屏東縣", aliases: [], center: [120.49, 22.55] },
  { slug: "yilan", name: "宜蘭縣", aliases: [], center: [121.75, 24.7] },
  { slug: "hualien", name: "花蓮縣", aliases: [], center: [121.6, 23.98] },
  { slug: "taitung", name: "臺東縣", aliases: [], center: [121.15, 22.75] },
  { slug: "penghu", name: "澎湖縣", aliases: [], center: [119.58, 23.57] },
  { slug: "kinmen", name: "金門縣", aliases: [], center: [118.38, 24.44] },
  { slug: "lienchiang", name: "連江縣", aliases: ["馬祖"], center: [119.95, 26.16] },
];

export function getCountyBySlug(slug: string): County | undefined {
  return COUNTIES.find((county) => county.slug === slug);
}
