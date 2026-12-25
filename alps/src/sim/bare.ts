// 小屋のまわりの、人が踏んで草の生えない砂れきの地面（見た目だけ。歩きやすさは変えない）。
// 範囲は国土地理院の空中写真の白っぽい所から。ふちの形は推定（ノイズでくずす）
import { HELIPADS } from './hutsites.ts';
import type { Terrain } from './terrain.ts';
import { polyDist } from './hutplace.ts';


/** 中心・長さ・幅（m）・長い辺の方位（度） */
const YARDS: { lat: number; lon: number; L: number; W: number; az: number }[] = [
  // 燕山荘の西の前庭（花こう岩の白い砂れき）
  { lat: 36.39932, lon: 137.71498, L: 100, W: 40, az: 6 },
  // 横尾山荘の前の広場（西の道まで）
  { lat: 36.29343, lon: 137.69897, L: 34, W: 22, az: 29 },
  // 槍ヶ岳山荘の前の広場から、ヘリポートを通って穂先の取り付きの下まで
  { lat: 36.341449, lon: 137.646187, L: 44, W: 17, az: 50 },
  // 槍ヶ岳山荘の南の棟とテント場のあいだの平地
  { lat: 36.34025, lon: 137.645665, L: 16, W: 13, az: 0 },
  // 槍沢ロッヂの東の庭、ババ平の石の小屋のまわり、明神館の西の広場（どれも砂利）
  { lat: 36.318217, lon: 137.683854, L: 25, W: 11, az: 103.6 },
  { lat: 36.323209, lon: 137.675605, L: 30, W: 17, az: 143 },
  { lat: 36.250039, lon: 137.667136, L: 34, W: 15, az: 164 },
  // 槍沢の赤沢の押し出し（角ばった石のガレ場。道の上 200 m ほどを、沢の下る向きに横切る）
  { lat: 36.320738, lon: 137.679334, L: 190, W: 70, az: 330 },
  // 槍沢ロッヂの下の、石積みの広場
  { lat: 36.318222, lon: 137.683231, L: 11, W: 7, az: 306 },
  // 合戦小屋の前の広場と、トイレの北の平らな砂地、合戦沢ノ頭の広場、燕山荘のテント場の段
  { lat: 36.39366, lon: 137.72696, L: 13, W: 8, az: 128 },
  { lat: 36.39382, lon: 137.72689, L: 26, W: 11, az: 8 },
  { lat: 36.39537, lon: 137.72534, L: 34, W: 13, az: 108 },
  { lat: 36.40024, lon: 137.71547, L: 26, W: 14, az: 5 },
  // 雲ノ平のテント場（白っぽい砂利の平地）
  { lat: 36.41702, lon: 137.58638, L: 100, W: 44, az: 137 },
  // 大天荘の南東の広場、大天井ヒュッテの砂地、西岳の小屋の北、ヒュッテ大槍の入口の側、殺生小屋の庭
  { lat: 36.363655, lon: 137.70322, L: 40, W: 26, az: 38 },
  { lat: 36.36285, lon: 137.69562, L: 36, W: 22, az: 149 },
  { lat: 36.33578, lon: 137.68002, L: 30, W: 20, az: 1 },
  { lat: 36.338085, lon: 137.65524, L: 48, W: 13, az: 121 },
  { lat: 36.33863, lon: 137.65059, L: 44, W: 16, az: 125 },
  // 印のない砂利のヘリポート
  ...Object.values(HELIPADS).filter((p) => p.style === 'gravel').map((p) => ({ lat: p.lat, lon: p.lon, L: p.r * 3, W: p.r * 2.4, az: 0 })),
];

/**
 * 山側から崩れた、白っぽい石の斜面（木も草もない）。空中写真の白い所をなぞった輪郭：もとの点から東・南へ（m）。
 * 青ガレは、登山道が幅約 65 m の石の斜面を横切る（写真で道の線とも合う）。Sガレは、道の途中の小さな石の空き地
 */
const GARE: { lat: number; lon: number; poly: [number, number][] }[] = [
  { lat: 36.3034, lon: 137.6713, poly: [[-50, -30], [4, -30], [30, -23], [62, -13], [78, -2], [60, 12], [36, 28], [6, 36], [-36, 33], [-58, 4]] },
  { lat: 36.298305, lon: 137.670645, poly: [[-4.5, -5], [2.5, -6], [5.5, 0], [3, 5.5], [-3, 5], [-6, 0]] },
  // 岳沢小屋の両側の涸れ沢（天狗沢と扇沢の押し出し）
  { lat: 36.275947, lon: 137.647469, poly: [[118, -212], [89, -162], [52, -98], [27, -69], [7, -45], [-10, -4], [-31, 47], [-48, 105], [-79, 161], [-119, 201], [-184, 229], [-176, 247], [-109, 217], [-61, 175], [-26, 115], [-7, 55], [10, 4], [27, -35], [43, -55], [72, -84], [109, -150], [138, -200]] },
  { lat: 36.276344, lon: 137.646154, poly: [[-28, -123], [-21, -72], [-13, 2], [-7, 60], [2, 102], [20, 102], [29, 56], [13, -2], [7, -76], [-6, -127]] },
  // 蝶ヶ岳ヒュッテのまわり：灰白色の砂れきの広い尾根、小屋の南東のテント場の帯、頂上の砂れき
  { lat: 36.288881, lon: 137.72536, poly: [[-130, -132], [-62, -132], [-55, -105], [-52, -85], [-40, -62], [-22, -45], [-4, -38], [10, -32], [20, -22], [24, -10], [24, 4], [16, 14], [2, 14], [-10, 18], [-14, 30], [-6, 60], [4, 90], [12, 115], [18, 132], [-18, 132], [-28, 105], [-36, 75], [-55, 45], [-58, 25], [-75, 14], [-95, 12], [-103, -4], [-97, -28], [-110, -55], [-130, -65]] },
  { lat: 36.288881, lon: 137.72536, poly: [[8, 84], [6, 62], [12, 42], [10, 18], [24, 13], [34, 30], [42, 55], [60, 75], [40, 82], [30, 95], [18, 95]] },
  { lat: 36.288881, lon: 137.72536, poly: [[26, 122], [52, 118], [60, 146], [46, 162], [28, 150]] },
  // 常念乗越：黄白色の砂れきの広場。北西へ入りこんだテント場、横通岳の側の砂れきまで
  { lat: 36.33333, lon: 137.7269, poly: [[0, -132], [30, -126], [50, -118], [62, -100], [64, -82], [20, -79], [9, -73], [12, -61], [34, -62], [50, -66], [64, -60], [66, -40], [60, -22], [44, -13], [30, -6], [20, 1], [24, 11], [34, 26], [44, 36], [46, 50], [44, 80], [58, 88], [62, 70], [60, 38], [80, 32], [88, 20], [98, 0], [106, -20], [114, -42], [100, -50], [84, -64], [78, -90], [82, -120], [70, -132]] },
  // 前常念岳の石室の前の、小さな砂地
  { lat: 36.32298, lon: 137.738256, poly: [[-1.5, 3.4], [2, 3], [5, 7], [4, 12], [-1, 12], [-3, 7]] },
];
const gareCache = new WeakMap<object, { x: number; z: number; r: number; poly: [number, number][] }[]>();

/** 白っぽい石の斜面の効き方（0〜1）。小屋の庭とちがい、足場は悪いまま */
export function gareAt(t: Terrain, x: number, z: number): number {
  if (t.region.id !== 'alps') return 0;
  let list = gareCache.get(t.meta);
  if (!list) gareCache.set(t.meta, (list = GARE.map((g) => ({ x: (g.lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - g.lat) * t.meta.mLat, r: Math.max(...g.poly.map(([a, b]) => Math.hypot(a, b))) + 6, poly: g.poly }))));
  let best = 0;
  for (const g of list) {
    const dx = x - g.x, dz = z - g.z;
    if (Math.abs(dx) > g.r || Math.abs(dz) > g.r) continue;
    // ふちは、木の根もとへ不ぞろいに入りこむ
    const d = polyDist(g.poly, dx, dz) + (g.r > 20 ? 2.6 : 0.8) * t.noiseA(x / 6, z / 6);
    best = Math.max(best, Math.min(1, Math.max(0, 0.5 - d / 1.8)));
  }
  return best;
}

/** 谷川岳の肩の広場：ササのない、砂利の平地（空中写真の輪郭。±3〜5 m）。緯度・経度 */
const KATA: [number, number][] = [[36.833375, 138.930448], [36.833198, 138.930725], [36.832909, 138.930864], [36.832798, 138.931141], [36.832798, 138.930475], [36.833050, 138.930300]];
/** 広場から小屋の前まで、天神尾根の道ぞいに続く砂利の帯（幅の半分と、道の点） */
const KATA_BAND = { hw: 4.2, pts: [[36.832520, 138.930270], [36.832773, 138.930201], [36.832817, 138.930081], [36.832852, 138.929849], [36.832979, 138.929889], [36.833060, 138.929913]] as [number, number][] };
const kataCache = new WeakMap<object, { poly: [number, number][]; band: [number, number][]; x: number; z: number }>();
function kataAt(t: Terrain, x: number, z: number): number {
  let q = kataCache.get(t.meta);
  if (!q) {
    const ll = ([lat, lon]: [number, number]): [number, number] => [(lon - t.meta.lonW) * t.meta.mLon, (t.meta.latN - lat) * t.meta.mLat], [cx, cz] = ll([36.833, 138.9304]);
    kataCache.set(t.meta, (q = { poly: KATA.map(ll), band: KATA_BAND.pts.map(ll), x: cx, z: cz }));
  }
  if (Math.abs(x - q.x) > 90 || Math.abs(z - q.z) > 80) return 0;
  let d = polyDist(q.poly, x, z);
  for (let i = 1; i < q.band.length; i++) {
    const [ax, az] = q.band[i - 1], [bx, bz] = q.band[i], L = (bx - ax) ** 2 + (bz - az) ** 2, k = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L));
    d = Math.min(d, Math.hypot(x - ax - (bx - ax) * k, z - az - (bz - az) * k) - KATA_BAND.hw);
  }
  d += 1.6 * t.noiseA(x / 7, z / 7) + 0.7 * t.noiseB(x / 2.6, z / 2.6);
  return Math.min(1, Math.max(0, 0.5 - d / 1.6));
}

const cache = new WeakMap<object, { x: number; z: number; c: number; s: number; L: number; W: number }[]>();

/** 砂れきの効き方（0〜1） */
export function bareAt(t: Terrain, x: number, z: number): number {
  if (t.region.id === 'tanigawa') return kataAt(t, x, z);
  if (t.region.id !== 'alps') return 0;
  let list = cache.get(t.meta);
  if (!list) {
    list = YARDS.map((y) => ({ x: (y.lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - y.lat) * t.meta.mLat, c: Math.sin((y.az * Math.PI) / 180), s: -Math.cos((y.az * Math.PI) / 180), L: y.L / 2, W: y.W / 2 }));
    cache.set(t.meta, list);
  }
  let best = 0;
  for (const y of list) {
    const dx = x - y.x, dz = z - y.z;
    if (Math.abs(dx) > 120 || Math.abs(dz) > 120) continue;
    const d = Math.hypot((dx * y.c + dz * y.s) / y.L, (dx * y.s - dz * y.c) / y.W) + 0.28 * t.noiseA(x / 7, z / 7) + 0.12 * t.noiseB(x / 2.6, z / 2.6);
    best = Math.max(best, Math.min(1, Math.max(0, (1.05 - d) / 0.35)));
  }
  return best;
}
