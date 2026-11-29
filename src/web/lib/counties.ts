/**
 * 臺灣 22 個直轄市、縣（市）。
 *
 * `name` 使用正式寫法（「臺」），見 CONTRIBUTING.md §4.2。
 * `slug` 用於網址，例如 /county/taipei。
 * `aliases` 收錄正式名稱以外的常見稱呼；「台／臺」與省略「市／縣」的寫法
 * 由搜尋時的正規化處理，不需要列在這裡。
 */
export type County = {
  slug: string;
  name: string;
  aliases: readonly string[];
};

export const COUNTIES: readonly County[] = [
  // 直轄市
  { slug: "taipei", name: "臺北市", aliases: [] },
  { slug: "new-taipei", name: "新北市", aliases: [] },
  { slug: "taoyuan", name: "桃園市", aliases: [] },
  { slug: "taichung", name: "臺中市", aliases: [] },
  { slug: "tainan", name: "臺南市", aliases: [] },
  { slug: "kaohsiung", name: "高雄市", aliases: [] },
  // 市
  { slug: "keelung", name: "基隆市", aliases: [] },
  { slug: "hsinchu-city", name: "新竹市", aliases: [] },
  { slug: "chiayi-city", name: "嘉義市", aliases: [] },
  // 縣
  { slug: "hsinchu-county", name: "新竹縣", aliases: [] },
  { slug: "miaoli", name: "苗栗縣", aliases: [] },
  { slug: "changhua", name: "彰化縣", aliases: [] },
  { slug: "nantou", name: "南投縣", aliases: [] },
  { slug: "yunlin", name: "雲林縣", aliases: [] },
  { slug: "chiayi-county", name: "嘉義縣", aliases: [] },
  { slug: "pingtung", name: "屏東縣", aliases: [] },
  { slug: "yilan", name: "宜蘭縣", aliases: [] },
  { slug: "hualien", name: "花蓮縣", aliases: [] },
  { slug: "taitung", name: "臺東縣", aliases: [] },
  { slug: "penghu", name: "澎湖縣", aliases: [] },
  { slug: "kinmen", name: "金門縣", aliases: [] },
  { slug: "lienchiang", name: "連江縣", aliases: ["馬祖"] },
];

export function getCountyBySlug(slug: string): County | undefined {
  return COUNTIES.find((county) => county.slug === slug);
}
