// 夜の街明かり：遠くの町の場所と、そこに置く明かりの点（描くのは render/citylights.ts）。
// 町の場所は地図の一般的な位置（緯度・経度、およその広がり）。点の数と明るさの分け方は、人口のおよその比から決めた推定。
// 山にさえぎられて見えない町も入れておき、見えるかどうかは地形にまかせる（表 7 の「見える街」は確かめ用）
import type { RingData } from './data.ts';
import type { RegionId } from './regions.ts';
import { clamp } from './noise.ts';
import { mulberry32 } from './rng.ts';

/** 緯度, 経度, 広がり（km）, 人口（千人、およそ） */
type Town = [number, number, number, number];
const T = {
  matsumoto: [
    /* 松本 */ [36.234, 137.967, 5, 240], /* 豊科 */ [36.302, 137.902, 3, 30], /* 穂高 */ [36.338, 137.883, 2.6, 34], /* 三郷・梓川 */ [36.25, 137.885, 3.2, 32], /* 堀金 */ [36.29, 137.868, 1.8, 9], /* 明科 */ [36.354, 137.931, 1.4, 8],
    /* 松川・池田 */ [36.42, 137.862, 2, 19], /* 大町 */ [36.503, 137.852, 2.4, 26], /* 塩尻 */ [36.115, 137.953, 3.4, 66], /* 諏訪・岡谷 */ [36.05, 138.09, 5, 150], /* 上田 */ [36.4, 138.25, 4.5, 150], /* 長野 */ [36.645, 138.19, 6, 360],
    /* 伊那 */ [35.85, 137.96, 4, 90],
  ],
  hida: [/* 高山 */ [36.146, 137.255, 3, 60], /* 国府・古川 */ [36.232, 137.186, 2.4, 22], /* 神岡 */ [36.328, 137.303, 1.2, 7], /* 富山 */ [36.69, 137.21, 7, 410]],
  kanagawa: [
    /* 秦野 */ [35.374, 139.22, 3.2, 160], /* 伊勢原 */ [35.397, 139.31, 2.4, 100], /* 厚木 */ [35.44, 139.36, 3.6, 224], /* 海老名・座間 */ [35.46, 139.4, 3.4, 270], /* 平塚 */ [35.335, 139.345, 3.6, 258], /* 茅ヶ崎 */ [35.336, 139.405, 2.8, 242],
    /* 藤沢 */ [35.35, 139.475, 4, 440], /* 大磯・二宮 */ [35.303, 139.275, 2, 58], /* 松田・開成 */ [35.34, 139.13, 2.2, 45], /* 小田原 */ [35.265, 139.158, 3.4, 188], /* 相模原 */ [35.565, 139.375, 5.5, 720], /* 横浜 */ [35.46, 139.6, 8, 2200], /* 横須賀 */ [35.27, 139.67, 4, 380],
  ],
  tokyo: [/* 八王子 */ [35.655, 139.335, 4.6, 560], /* 日野・立川 */ [35.69, 139.405, 4, 370], /* 多摩・町田 */ [35.6, 139.44, 5, 580], /* 府中・調布 */ [35.665, 139.505, 4.5, 500], /* 青梅・福生 */ [35.76, 139.31, 4, 200], /* 都心 */ [35.69, 139.72, 9, 6500], /* 川崎 */ [35.55, 139.67, 5, 1500], /* 所沢・入間 */ [35.81, 139.44, 5, 500], /* さいたま */ [35.88, 139.64, 7, 1300], /* 藤野・上野原 */ [35.622, 139.12, 1.6, 22]],
  gunma: [/* 水上 */ [36.775, 138.968, 1.4, 6], /* 月夜野 */ [36.69, 138.99, 1.8, 10], /* 沼田 */ [36.645, 139.045, 2.4, 44], /* 中之条 */ [36.585, 138.84, 1.8, 15], /* 渋川 */ [36.49, 139.0, 3, 73], /* 前橋・高崎 */ [36.36, 139.05, 8, 700], /* 伊勢崎・太田 */ [36.3, 139.28, 7, 430]],
  niigata: [/* 湯沢 */ [36.935, 138.81, 1.8, 8], /* 塩沢・六日町 */ [37.05, 138.87, 3, 54], /* 小千谷・長岡 */ [37.4, 138.83, 7, 290]],
  fuji: [/* 富士吉田 */ [35.484, 138.8, 2.8, 47], /* 河口湖 */ [35.503, 138.757, 1.8, 26], /* 山中湖 */ [35.418, 138.87, 1.8, 6], /* 御殿場 */ [35.305, 138.933, 3.2, 85], /* 小山 */ [35.355, 138.985, 1.6, 17], /* 裾野 */ [35.18, 138.908, 2.4, 50], /* 三島・沼津 */ [35.108, 138.885, 4.6, 290], /* 富士 */ [35.16, 138.68, 4.6, 245], /* 富士宮 */ [35.222, 138.62, 3.2, 126], /* 静岡・清水 */ [35.0, 138.43, 6, 680], /* 甲府 */ [35.655, 138.57, 6.5, 420], /* 都留・大月 */ [35.56, 138.9, 2.4, 52]],
  ina: [/* 駒ヶ根 */ [35.729, 137.934, 2.6, 31], /* 宮田 */ [35.769, 137.945, 1.4, 9], /* 伊那 */ [35.85, 137.96, 4, 65], /* 箕輪・南箕輪 */ [35.9, 137.985, 3, 40], /* 辰野 */ [35.982, 137.988, 2, 18], /* 飯島 */ [35.677, 137.92, 1.8, 9],
    /* 松川・高森 */ [35.585, 137.895, 2.6, 25], /* 飯田 */ [35.515, 137.822, 4, 94], /* 木曽福島 */ [35.845, 137.692, 1.2, 10], /* 上松 */ [35.785, 137.693, 0.9, 4]],
} satisfies Record<string, Town[]>;
export const TOWNS: Record<RegionId, Town[]> = {
  alps: [...T.matsumoto, ...T.hida], takao: [...T.tokyo, ...T.kanagawa], tanzawa: [...T.kanagawa, ...T.tokyo, ...T.fuji.slice(3, 8)],
  kisokoma: [...T.ina, ...T.matsumoto.slice(8, 10)], tanigawa: [...T.gunma, ...T.niigata], fuji: [...T.fuji, ...T.kanagawa, ...T.tokyo],
};
/** 湘南の海岸線（小田原から江の島まで）。海ぞいの道の明かりを並べる */
const SHORE: [number, number][] = [[35.246, 139.162], [35.27, 139.2], [35.294, 139.255], [35.306, 139.315], [35.313, 139.36], [35.317, 139.41], [35.311, 139.47], [35.303, 139.495]];

export interface CityLight { x: number; y: number; z: number; /** 明るさ 0〜1 */ k: number; /** 橙色か（そうでなければ白） */ warm: boolean; /** 夜中に消える順（0.6 より大きい点は 23〜4 時に消える） */ off: number }
export const LIGHTS = 400;

/** いくつかの標高の輪から、いちばん細かい物で高さを読む（m） */
export function ringHeight(rings: RingData[], x: number, z: number): number {
  for (const r of rings) {
    const u = (x - r.x0) / r.cell, v = (z - r.z0) / r.cell;
    if (u < 0 || v < 0 || u >= r.n - 1 || v >= r.n - 1) continue;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = (m: number, n: number) => Math.max(0, r.h[(j + n) * r.n + i + m]);
    return (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b;
  }
  return 0;
}

/** その山域から見る街明かり。m は座標の決まり、W・D は山域の広さ（m） */
export function cityLights(id: RegionId, m: { latN: number; lonW: number; mLat: number; mLon: number }, W: number, D: number, rings: RingData[]): CityLight[] {
  const rng = mulberry32(4801 + id.length * 7 + id.charCodeAt(1)), at = (lat: number, lon: number): [number, number] => [(lon - m.lonW) * m.mLon, (m.latN - lat) * m.mLat], out: CityLight[] = [];
  // 低くて平らな所だけ：500 m 四方の高低が 45 m より小さい
  const flat = (x: number, z: number) => { let a = Infinity, b = -Infinity; for (const [i, j] of [[-250, -250], [250, -250], [-250, 250], [250, 250], [0, 0]]) { const h = ringHeight(rings, x + i, z + j); a = Math.min(a, h); b = Math.max(b, h); } return b - a < 45 && a > 0.5 && b < 1150; };
  const put = (x: number, z: number, k: number) => {
    // 山域の中には置かない（建物の明かりは別に描く）
    if (x > -500 && x < W + 500 && z > -500 && z < D + 500) return false;
    if (!flat(x, z)) return false;
    out.push({ x, y: ringHeight(rings, x, z), z, k, warm: rng() < 0.5, off: rng() });
    return true;
  };
  const shore = id === 'tanzawa' || id === 'fuji' ? 36 : 0;
  // 近い町・大きい町ほど多く
  const towns = TOWNS[id].map(([lat, lon, r, pop]) => { const [x, z] = at(lat, lon), d = Math.hypot(x - W / 2, z - D / 2) / 1000; return { x, z, r: r * 1000, w: pop ** 0.48 / (1 + (d / 22) ** 1.7), d }; });
  const sum = towns.reduce((a, t) => a + t.w, 0);
  for (const t of towns) {
    const n = Math.round(((LIGHTS - shore) * t.w) / sum);
    for (let i = 0, tries = 0; i < n && tries < n * 30; tries++) {
      const a = rng() * Math.PI * 2, q = t.r * Math.abs((rng() + rng() + rng()) / 1.5 - 1) * 1.2 * (rng() < 0.22 ? 2 : 1); // 町はずれの集落にも少し
      // まん中ほど明るい
      if (put(t.x + Math.sin(a) * q, t.z + Math.cos(a) * q, clamp(0.95 - (q / t.r) * 0.55, 0.25, 1) * (0.55 + 0.45 * rng()))) i++;
    }
  }
  for (let i = 0; i < shore; i++) {
    const u = ((i + rng() * 0.6) / shore) * (SHORE.length - 1.001), k = Math.floor(u), f = u - k, [x, z] = at(SHORE[k][0] + (SHORE[k + 1][0] - SHORE[k][0]) * f, SHORE[k][1] + (SHORE[k + 1][1] - SHORE[k][1]) * f);
    out.push({ x, y: Math.max(3, ringHeight(rings, x, z)), z, k: 0.45 + 0.3 * rng(), warm: rng() < 0.6, off: rng() });
  }
  return out.slice(0, LIGHTS);
}

/** 街明かりのつき方 0〜1：太陽が −4° より低くなるとつき始め、−7° で全部つく */
export const lightsOn = (sunElev: number) => clamp((-4 - sunElev) / 3, 0, 1);
/** 残っている割合：23 時から 4 時は 6 割（前後 30 分で変わる） */
export function lightsShare(clock: number): number {
  const h = clock < 12 ? clock + 24 : clock;
  return 1 - 0.4 * clamp(Math.min((h - 22.75) / 0.5, (28.25 - h) / 0.5), 0, 1);
}
