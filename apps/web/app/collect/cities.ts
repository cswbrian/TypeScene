import { countryFromCityKey } from "../../lib/exif.ts";
import { matchCity, type City } from "./city-match.ts";

const zh: Record<string, string> = {
  HK: "香港", MO: "澳門",
  "TW:Bade": "八德", "TW:Changhua": "彰化", "TW:Chiayi": "嘉義", "TW:Douliou": "斗六",
  "TW:Hsinchu": "新竹", "TW:Hualien": "花蓮", "TW:Kaohsiung": "高雄", "TW:Keelung": "基隆",
  "TW:Magong": "馬公", "TW:Miaoli": "苗栗", "TW:Nantou": "南投", "TW:New Taipei": "新北",
  "TW:Pingtung": "屏東", "TW:Pingzhen": "平鎮", "TW:Puzi": "朴子", "TW:Taibao": "太保",
  "TW:Taichung": "臺中", "TW:Tainan": "臺南", "TW:Taipei": "臺北", "TW:Taitung": "臺東",
  "TW:Taoyuan": "桃園", "TW:Yangmei": "楊梅", "TW:Yilan": "宜蘭", "TW:Zhongli": "中壢", "TW:Zhubei": "竹北",
  "CN:Beijing": "北京", "CN:Shanghai": "上海", "CN:Guangzhou": "廣州", "CN:Shenzhen": "深圳",
  "CN:Chengdu": "成都", "CN:Chongqing": "重慶", "CN:Wuhan": "武漢", "CN:Nanjing": "南京",
  "CN:Hangzhou": "杭州", "CN:Xian": "西安", "CN:Tianjin": "天津", "CN:Xiamen": "廈門",
  "CN:Qingdao": "青島", "CN:Dalian": "大連", "CN:Harbin": "哈爾濱", "CN:Changsha": "長沙",
  "CN:Zhengzhou": "鄭州", "CN:Fuzhou": "福州", "CN:Kunming": "昆明", "CN:Nanning": "南寧",
  "CN:Haikou": "海口", "CN:Lhasa": "拉薩", "CN:Urumqi": "烏魯木齊",
  "CN:Suzhou:Jiangsu": "蘇州", "CN:Suzhou:Anhui": "宿州",
  "MY:George Town": "檳城", "MY:Kuala Lumpur": "吉隆坡", "MY:Ipoh": "怡保", "MY:Malacca": "馬六甲",
  "MY:Kuching": "古晉", "MY:Johor Bahru": "新山", "MY:Kota Kinabalu": "亞庇", "MY:Seremban": "芙蓉", "MY:Miri": "美里",
  "SG:Singapore": "新加坡", "TH:Bangkok": "曼谷",
  "VN:Ho Chi Minh City": "胡志明市", "VN:Hanoi": "河內",
  "ID:Jakarta": "雅加達", "ID:Medan": "棉蘭", "ID:Surabaya": "泗水",
  "PH:Manila": "馬尼拉", "MM:Yangon": "仰光", "KH:Phnom Penh": "金邊",
  "JP:Tokyo": "東京", "JP:Osaka": "大阪", "JP:Yokohama": "橫濱", "JP:Kobe": "神戶",
  "JP:Nagasaki": "長崎", "JP:Kyoto": "京都", "JP:Fukuoka": "福岡", "JP:Naha": "那霸",
  "KR:Seoul": "首爾", "KR:Busan": "釜山", "KR:Incheon": "仁川",
  "US:San Francisco": "三藩市", "US:New York": "紐約", "US:Los Angeles": "洛杉磯",
  "US:Seattle": "西雅圖", "US:Boston": "波士頓", "US:Chicago": "芝加哥",
  "CA:Vancouver": "溫哥華", "CA:Toronto": "多倫多",
  "GB:London": "倫敦", "GB:Manchester": "曼徹斯特", "GB:Liverpool": "利物浦",
  "AU:Sydney": "雪梨", "AU:Melbourne": "墨爾本", "FR:Paris": "巴黎",
};

const aliases: Record<string, string[]> = {
  "MY:George Town": ["Penang", "Pulau Pinang"],
  "VN:Ho Chi Minh City": ["Saigon"],
};

let cached: City[] | undefined;

export async function listCities() {
  if (cached) return cached;
  const { default: cities } = await import("city-timezones");
  const seen = new Map<string, number>();
  for (const place of cities.cityMapping) {
    const base = `${place.iso2}:${place.city}`;
    seen.set(base, (seen.get(base) ?? 0) + 1);
  }
  const usedKeys = new Set<string>();
  const rows: { key: string; name: string; en: string; iso2: string; aliases?: string[] }[] = [];
  for (const place of cities.cityMapping) {
    const base = place.iso2 === "HK" ? "HK" : place.iso2 === "MO" ? "MO" : `${place.iso2}:${place.city}`;
    const key = seen.get(`${place.iso2}:${place.city}`)! > 1 ? `${place.iso2}:${place.city}:${place.province}` : base;
    if (usedKeys.has(key)) continue;
    usedKeys.add(key);
    rows.push({
      key,
      name: zh[key] ?? zh[base] ?? place.city,
      en: place.city,
      iso2: place.iso2,
      aliases: aliases[key] ?? aliases[base],
    });
  }
  const names = new Map<string, number>();
  for (const row of rows) {
    names.set(row.name, (names.get(row.name) ?? 0) + 1);
  }
  cached = rows.map(({ iso2, ...row }) => ({
    ...row,
    label: names.get(row.name)! > 1 ? `${row.name} · ${countryFromCityKey(row.key) ?? iso2}` : row.name,
  }));
  return cached;
}

export async function listedCity(iso2: string, city: string, province = "") {
  const cities = await listCities();
  return cities.find(c => c.key === iso2)
    ?? matchCity(`${iso2}:${city}`, cities)
    ?? cities.find(c => c.key === `${iso2}:${city}:${province}`);
}

export { matchCity };
