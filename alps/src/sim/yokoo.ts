// 横尾大橋とそのまわり（横尾・梓川）：橋の寸法、山荘側の石段と踊り場、対岸の坂、石の籠の護岸、川の流れと岸の線、人の立つ所。
// 出典：1999 年 8 月に架かった、耐候性鋼の人道吊り橋（検索結果の要約と、本人からもらった仕様書）。
// 位置・向き・長さ（塔から塔まで約 72 m）・吊り材の間隔（1.5 m）・石段の広がり・川の形は、国土地理院の空中写真 3 年分（2014・2015・2019 年）を測った。
// 塔の高さ・柱の開き・段の数（上 14・下 9）・蹴上げは、旅の記録の写真から視点を割り出して測った。仕様書の推定（長さ 40〜50 m、塔 4.5〜5.5 m）より大きい。
// 床の標高は、まわりの標高（DEM5A）に段の高さを足したもの。対岸の坂の形・籠の段の寸法・部材の太さは推定
import { clamp, smoothstep } from './noise.ts';
import type { Bridge } from './features.ts';
import type { Shore } from './kappabashi.ts';

/** 橋の座標：u は山荘側（左岸）の塔 0 → 対岸（右岸）の塔 72、v は下流 → 上流（m） */
export const YOK = {
  x: 12205.035, z: 14427.428, dx: -0.84503, dz: -0.53472,
  len: 72, w: 1.8, panels: 48,
  /** 床の高さ（山荘側・対岸）と、真ん中の反り */
  y0: 1622, y1: 1621.4, camber: 0.5,
  /** 塔：柱の中心の v（根元・頭）、床から横梁の上までの高さ */
  footV: 1.6, topV: 1.15, towerH: 8.4,
  railV: 1, railH: 1.12,
  /** 踊り場：山荘側は塔から後ろへ 1.8 m・半幅 2.9 m、対岸は u 77 まで・半幅 2.5 m */
  land: 1.8, landV: 2.9, far: 77, farV: 2.5,
  /** 石段：蹴上げ・踏み面と、上の段・下の段の数 */
  rise: 0.18, tread: 0.42, up: 14, down: 9,
  /** 控えのケーブルを地面へ留める所 */
  anchor: 16.5, anchorV: 1.15,
} as const;
/** 上の段の下の、中の踊り場の高さと、広場の高さ */
export const YOK_MID = YOK.y0 - YOK.rise * YOK.up, YOK_FOOT = YOK_MID - YOK.rise * YOK.down;
/** 上の段の下の端（u） */
export const YOK_LOW = -YOK.land - YOK.tread * (YOK.up - 1);
/** 中の踊り場から左右に分かれて広場へ下りる段：上の辺の真ん中・下りる向き・半幅（上・下） */
export const YOK_FLIGHTS = [
  { c: [-8.75, 4.25], d: [-0.9, 0.436], hw: [2.1, 2.45] },
  { c: [-9.45, -4.1], d: [-0.9363, -0.3511], hw: [2.15, 2.5] },
] as const;
/** 中の踊り場の形 [u, v] */
export const YOK_LANDING: readonly (readonly [number, number])[] = [[YOK_LOW, 4.95], [-7.84, 6.14], [-9.66, 2.36], [-10.4, 2.1], [-10.4, -1.9], [-10.2, -2.09], [-8.7, -6.11], [YOK_LOW, -4.95]];
/** 川の側の石の籠：段の数と高さ、いちばん下の段の先の u、1 段ごとに引っこむ長さ */
export const YOK_GABION = { n: 5, h: 0.8, foot: 1616.45, u: 4.4, back: 0.7, v: 11.4 } as const;
/** 広場の丸太のベンチ */
export const YOK_LOG = { u: -18.6, v0: -4.2, v1: 2.4 } as const;

export interface Yokoo { y0: number; y1: number }

export const yokUV = (x: number, z: number): [number, number] => {
  const a = x - YOK.x, c = z - YOK.z;
  return [a * YOK.dx + c * YOK.dz, -a * YOK.dz + c * YOK.dx];
};
export const yokXZ = (u: number, v: number): [number, number] => [YOK.x + YOK.dx * u - YOK.dz * v, YOK.z + YOK.dz * u + YOK.dx * v];
const [CX, CZ] = yokXZ(32, 0), R = 128;
/** 橋のまわりか（ほかの場所では何もしない） */
export const yokNear = (x: number, z: number) => Math.abs(x - CX) < R && Math.abs(z - CZ) < R;

/** 橋の上で川と穂高の側を見る人、石段と広場の人 */
export const YOK_PEOPLE: { u: number; v: number; to: [number, number] }[] = [
  { u: 27.4, v: 0.52, to: [0.4, 1] }, { u: 46.6, v: -0.52, to: [0.2, -1] }, { u: -5.2, v: -2.4, to: [-1, 0.2] }, { u: -13.6, v: 9, to: [1, -0.7] }, { u: -14.4, v: 9.7, to: [0.6, -1] }, { u: -21, v: -1.6, to: [1, 0.3] },
];

// ---------------------------------------------------------------- 岸の線

export const at = (T: readonly (readonly [number, number])[], v: number) => {
  if (v <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (v <= T[i][0]) { const [a, p] = T[i - 1], [b, q] = T[i]; return p + ((q - p) * (v - a)) / (b - a); }
  return T[T.length - 1][1];
};
/** 岸の肩（白い川原のふち）：[v, u]。山荘側と対岸。2019 年の空中写真から */
const BANK_E = [[-100, 66], [-75, 60], [-58, 54.5], [-40, 50], [-30, 47], [-20, 44], [-10, 41], [0, 39.3], [20, 37.6], [40, 36], [58, 35.6], [80, 34], [100, 30]] as const;
const BANK_W = [[-100, 92], [-75, 85], [-58, 80], [-40, 75], [-20, 70], [-8, 69.4], [0, 69], [8, 68.4], [20, 65], [40, 61], [58, 58], [80, 56], [100, 54]] as const;
/** 流れの真ん中と半分の幅：[v, u, 半幅] */
const FLOW = [[-100, 78, 8.5], [-75, 73, 8.5], [-58, 67, 8.2], [-40, 62.6, 7.8], [-20, 55.6, 7.4], [0, 51.6, 7.3], [20, 50.4, 6.4], [40, 49.2, 5.3], [58, 48, 5], [80, 46, 5], [100, 42, 5]] as const;
const flow = (v: number, k: 1 | 2) => at(FLOW.map((q) => [q[0], q[k]] as const), v);
/** 水ぎわからの距離（水の中は負） */
const toWater = (u: number, v: number) => Math.abs(u - flow(v, 1)) - flow(v, 2);
/** 岸の肩からの距離（川の側が負） */
const toBank = (u: number, v: number) => Math.max(u - at(BANK_W, v), at(BANK_E, v) - u);
/** 端で、もとの地図の形へつなぐ */
const along = (v: number) => 1 - smoothstep(66, 94, Math.abs(v));
/** 水面の高さ（川の傾きは約 1/55。高さは、水面の測れない標高データの両岸からの推定） */
export const yokWaterY = (v: number) => 1614.95 + 0.018 * v;

/** 岸の様子。橋のまわりの外は null */
export function yokShore(x: number, z: number): Shore | null {
  if (!yokNear(x, z)) return null;
  const [u, v] = yokUV(x, z), k = along(v) * smoothstep(-46, -36, u) * (1 - smoothstep(88, 102, u));
  if (k <= 0) return null;
  const d = toWater(u, v) + 0.8 * Math.sin(v * 0.37 + u * 0.2) + 0.5 * Math.sin(v * 0.93 - u * 0.31), t = toBank(u, v) + 0.4 * Math.sin(v * 0.6);
  // 橋の下の刈られた草地は明るく、まわりは林の中の草の色
  const lawn = 0.3 + 0.35 * (1 - smoothstep(7, 13, Math.abs(v - 2))) * (1 - smoothstep(38, 44, u));
  const top = smoothstep(-2.7, -1.5, t), water = (1 - smoothstep(-0.5, 0.5, d)) * (1 - top);
  return { k, water, bank: 0, gravel: Math.max(0, 1 - top - water), d, lawn };
}

// ---------------------------------------------------------------- 石段と盛り土

/** 上の段の半幅（o は踊り場のふちからの距離）：下ほど広がる */
export const yokUpHW = (o: number) => 2.6 + 2.3 * clamp(o / (YOK.tread * (YOK.up - 1)), 0, 1);
const inPoly = (P: readonly (readonly [number, number])[], u: number, v: number) => {
  let on = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > v !== P[j][1] > v && u < ((P[j][0] - P[i][0]) * (v - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) on = !on;
  return on;
};
/** 下の段の中の位置：[下りた距離, 横, 半幅] */
export const yokFlight = (f: (typeof YOK_FLIGHTS)[number], u: number, v: number): [number, number, number] => {
  const a = u - f.c[0], b = v - f.c[1], o = a * f.d[0] + b * f.d[1];
  return [o, a * f.d[1] - b * f.d[0], f.hw[0] + (f.hw[1] - f.hw[0]) * clamp(o / (YOK.tread * (YOK.down - 1)), 0, 1)];
};
/** 山荘側の踊り場・石段の、踏む面の高さ */
function stairY(u: number, v: number): number | null {
  const o = -YOK.land - u;
  if (o <= 0) return u <= 0.45 && Math.abs(v) <= YOK.landV ? YOK.y0 : null;
  if (u >= YOK_LOW) return Math.abs(v) <= yokUpHW(o) ? YOK.y0 - YOK.rise * Math.ceil(o / YOK.tread) : null;
  if (inPoly(YOK_LANDING, u, v)) return YOK_MID;
  for (const f of YOK_FLIGHTS) { const [q, w, hw] = yokFlight(f, u, v); if (q > 0 && q <= YOK.tread * (YOK.down - 1) && Math.abs(w) <= hw) return YOK_MID - YOK.rise * Math.ceil(q / YOK.tread); }
  return null;
}
/** 対岸の坂の真ん中の線 [u, v]：踊り場から、地図の道の向きへ下りる */
const RAMP: readonly (readonly [number, number])[] = [[77, 0], [82, -1.4], [89.5, -7]];
const NEAR9 = [-1.7, -0.6, 0.6, 1.7].flatMap((a) => [-1.7, -0.6, 0.6, 1.7].map((b) => [a, b] as const));
/** 盛り土の上の面。ないところは -Infinity */
function hill(u: number, v: number): number {
  let y = -Infinity;
  const av = Math.abs(v);
  if (u < 14) {
    const river = (e: number) => Math.max(0, u - e) * 4;
    // 踊り場と上の段の下
    const cu = clamp(u, YOK_LOW, 0.4), o = Math.max(0, -YOK.land - cu), line = YOK.y0 - (o * YOK.rise) / YOK.tread - 0.32;
    y = line - 0.62 * Math.hypot(Math.max(0, cu - u), Math.max(0, av - yokUpHW(o) - 0.3)) - river(0.4);
    // 両わき：石の籠に支えられた土手（川に沿って、離れるほど低い）
    const wv = Math.max(av, 3);
    y = Math.max(y, 1620.4 - 0.84 * Math.max(0, wv - 7.3) - 0.55 * Math.max(0, -2.5 - u) - Math.max(0, u + 1.4) * 1.3);
    // 中の踊り場と、左右の段のあいだの草の山
    y = Math.max(y, YOK_MID - 0.12 - 0.5 * Math.hypot(Math.max(0, u - YOK_LOW, -8.4 - u), Math.max(0, av - 5.2)));
    const mu = clamp(u, -14.4, -9.8), mv = clamp(v, -1.7, 2.1);
    y = Math.max(y, YOK_MID - 0.1 - 0.2 * (-9.8 - mu) - 0.75 * Math.hypot(u - mu, v - mv));
    for (const f of YOK_FLIGHTS) { const [q, w, hw] = yokFlight(f, u, v), cq = clamp(q, 0, YOK.tread * YOK.down); y = Math.max(y, YOK_MID - (cq * YOK.rise) / YOK.tread - 0.3 - 0.6 * Math.hypot(q - cq, Math.max(0, Math.abs(w) - hw - 0.25))); }
    // 踏む面より上には出さない（描く地面の升は 3 m なので、まわりの段まで見て低くしておく）
    for (const q of NEAR9) { const s = stairY(u + q[0], v + q[1]); if (s !== null) y = Math.min(y, s - 0.3); }
  } else if (u > 60) {
    const cu = clamp(u, 71.3, YOK.far);
    y = YOK.y1 - 0.05 - 0.62 * Math.hypot(Math.max(0, u - cu), Math.max(0, av - YOK.farV - 0.2)) - Math.max(0, cu - u) * 4;
    let run = 0;
    for (let i = 1; i < RAMP.length; i++) {
      const [ax, ay] = RAMP[i - 1], ex = RAMP[i][0] - ax, ey = RAMP[i][1] - ay, l = Math.hypot(ex, ey), f = clamp(((u - ax) * ex + (v - ay) * ey) / (l * l), 0, 1);
      y = Math.max(y, YOK.y1 - 0.05 - 0.24 * (run + l * f) - 0.6 * Math.max(0, Math.hypot(ax + ex * f - u, ay + ey * f - v) - 1.7));
      run += l;
    }
  }
  return y;
}

/** 川底・川原と、両岸の盛り土の高さ（y はもとの高さ） */
export function yokHeight(x: number, z: number, y: number): number {
  if (!yokNear(x, z)) return y;
  const [u, v] = yokUV(x, z), k = along(v);
  if (k <= 0) return y;
  let g = y;
  const t = toBank(u, v);
  if (u > -24 && u < 100 && Math.abs(v) < 24) {
    // 標高データにぼんやり残る橋台の盛り上がりを、広場の高さまで下げてから、形のはっきりした盛り土を足す
    const m = smoothstep(-24, -18, u) * (1 - smoothstep(4, 12, u)) * (1 - smoothstep(12, 20, Math.abs(v)));
    g = Math.max(y + (Math.min(y, YOK_FOOT - 0.02 - 1.35 * smoothstep(0, 5, u)) - y) * m, hill(u, v));
  }
  if (t >= 0) return g;
  const d = toWater(u, v), low = Math.min(y - 0.15, yokWaterY(v) + (d > 0 ? 0.05 + 0.11 * d : -0.02)), y2 = low + (g - low) * smoothstep(-2.6, 0, t);
  return g + (y2 - g) * k;
}

// ---------------------------------------------------------------- 道

/** 道の真ん中の線 [u, v]：広場 → 上流側の段 → 橋 → 対岸の坂 */
const WAY = [[-26, 7], [-15, 6.4], [-12, 5.7], [-8.8, 4.2], [-7.3, 2.9], [-1.8, 0], [77, 0], [82, -1.4], [89.5, -7]] as const;
/** 地図の道（橋の線から 1 m ほど横にずれている）を、段と橋の真ん中へ寄せる */
export function yokWarp(x: number, z: number): [number, number] {
  if (!yokNear(x, z)) return [x, z];
  const [u, v] = yokUV(x, z), d = at(WAY, u) - v;
  const f = smoothstep(-24, -15, u) * (1 - smoothstep(79, 87, u)) * (1 - smoothstep(4, 7, Math.abs(d)));
  return f <= 0 ? [x, z] : yokXZ(u, v + d * f);
}
/** 橋を通る道の線を細かく分けて寄せる（地図の線は橋の両端にしか点がない） */
export const yokPath = (L: [number, number][]) => warpPath(L, yokNear, yokWarp);
/** 道の線の、near の所を 2.5 m おきに分けて、warp で寄せる */
export function warpPath(L: [number, number][], near: (x: number, z: number) => boolean, warp: (x: number, z: number) => [number, number]): [number, number][] {
  if (!L.some(([x, z]) => near(x, z))) return L;
  const out: [number, number][] = [];
  L.forEach(([x, z], i) => {
    if (i) {
      const [a, b] = L[i - 1], n = Math.ceil(Math.hypot(x - a, z - b) / 2.5), mid = Array.from({ length: Math.max(0, n - 1) }, (_, k): [number, number] => [a + ((x - a) * (k + 1)) / n, b + ((z - b) * (k + 1)) / n]);
      const to = mid.map(([p, q]) => warp(p, q));
      if (to.some(([p, q], k) => p !== mid[k][0] || q !== mid[k][1])) out.push(...to);
    }
    out.push(warp(x, z));
  });
  return out;
}

// ---------------------------------------------------------------- 橋と、歩く高さ

export const makeYokoo = (): Yokoo => ({ y0: YOK.y0, y1: YOK.y1 });
/** 橋の床の高さ */
export function yokDeckY(u: number): number {
  const f = clamp(u / YOK.len, 0, 1);
  return YOK.y0 + (YOK.y1 - YOK.y0) * f + YOK.camber * 4 * f * (1 - f);
}
/** 橋・踊り場・石段の上なら、歩く面の高さ */
export function yokWalkY(x: number, z: number): number | null {
  if (!yokNear(x, z)) return null;
  const [u, v] = yokUV(x, z), a = Math.abs(v);
  if (a > 9 || u < -16 || u > YOK.far) return null;
  if (u >= 0 && u <= YOK.len && a <= YOK.w / 2 + 0.1) return yokDeckY(u);
  if (u > YOK.len - 0.45) return a <= YOK.farV ? YOK.y1 : null;
  return u < 0.45 ? stairY(u, v) : null;
}

const RAIL = YOK.railV - 0.34;
/** 欄干・石段の柵・塔の柱・丸太のベンチにぶつかったときの行き先。why があれば止まる理由 */
export function yokBlock(x0: number, z0: number, x1: number, z1: number): { x: number; z: number; why?: string } | null {
  if (!yokNear(x1, z1)) return null;
  const [u0, v0] = yokUV(x0, z0), [u, v] = yokUV(x1, z1), a0 = Math.abs(v0), a = Math.abs(v), sg = Math.sign(v) || 1;
  if (u < -20 || u > YOK.far + 2 || a > 9) return null;
  const to = (p: number, q: number, why?: string) => { const [x, z] = yokXZ(p, q); return { x, z, why }; };
  if (Math.abs(u - YOK_LOG.u) < 0.55 && v > YOK_LOG.v0 - 0.3 && v < YOK_LOG.v1 + 0.3) return Math.abs(u0 - YOK_LOG.u) < 0.55 ? null : to(u0, v0, '丸太のベンチ');
  if (u >= 0 && u <= YOK.len) {
    const in0 = a0 < RAIL;
    if (in0 && a >= RAIL) return to(u, sg * (RAIL - 0.01)); // 欄干に沿って歩く
    if (!in0 && a < RAIL && u0 > 0.5 && u0 < YOK.len - 0.5) return to(u0, v0, '橋の下はくぐれない。石段から橋の上へ');
    // 踊り場から、川の側へは出ない
    if (a >= RAIL && (u0 < 0 || u0 > YOK.len) && a0 < YOK.landV) return to(u0, v0 * 0.97);
    return null;
  }
  // 塔の柱
  for (const e of [0, YOK.len]) for (const s of [-1, 1]) {
    const c = e + (e ? 0.3 : -0.3), p = u - c, q = v - s * YOK.footV, d = Math.hypot(p, q), m = 0.6;
    if (d < m && d > 1e-4) return to(c + (p / d) * m, s * YOK.footV + (q / d) * m);
  }
  // 石段・踊り場の両わきの柵
  const edge = (p: number) => (p < 0 ? (p < YOK_LOW ? Infinity : yokUpHW(-YOK.land - p) - 0.1) : YOK.farV);
  const e0 = edge(u0) - 0.25, e1 = edge(u) - 0.25;
  if (e1 === Infinity || e0 === Infinity) return null;
  if (a0 < e0 && a >= e1) return to(u, sg * (e1 - 0.01));
  if (a0 >= e0 && a < e1 && (u < 0 || u0 < YOK.far)) return to(u0, v0, '柵の外からは上がれない。石段から上がろう');
  return null;
}

/** 橋の一覧（t.bridges）の横尾大橋を、実際の位置と寸法にする */
export function yokBridge(b: Bridge) {
  const [x, z] = yokXZ(YOK.len / 2, 0);
  Object.assign(b, { x, z, dx: YOK.dx, dz: YOK.dz, len: YOK.len, w: YOK.w, y0: YOK.y0, y1: YOK.y1, y: YOK.y0, camber: YOK.camber });
}
/** 広場の砂利と、対岸の道の踏み固められた地面（木や草を生やさない） */
export function yokPaved(x: number, z: number): number {
  if (!yokNear(x, z)) return 0;
  const [u, v] = yokUV(x, z);
  const box = (a: number, b: number, c: number, d: number) => Math.min(smoothstep(a - 1, a + 1, u), 1 - smoothstep(b - 1, b + 1, u), smoothstep(c - 1.5, c + 1.5, v), 1 - smoothstep(d - 1.5, d + 1.5, v));
  const [q] = yokFlight(YOK_FLIGHTS[0], u, v), mound = u > -15.4 && v > -2.6 && v < 3 ? 1 : 0;
  // 広場：山荘の前から段の下まで。北（上流）へ細くのびる
  const yard = Math.max(box(-46, -12, -7.5, 7 + (q > 0 ? 1.5 : 0)), box(-46, -19.5, 6, 50), box(-34, -22, -17, -6)) * (1 - mound);
  let far = box(76.5, 78, -1.2, 1.2);
  for (let i = 1; i < RAMP.length; i++) { const [ax, ay] = RAMP[i - 1], ex = RAMP[i][0] - ax, ey = RAMP[i][1] - ay, f = clamp(((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey), 0, 1); far = Math.max(far, 1 - smoothstep(1.1, 1.9, Math.hypot(ax + ex * f - u, ay + ey * f - v))); }
  return Math.max(yard, far);
}
/** 土の道の筋を描かない所：広場の砂利・石段・対岸の坂 */
export const yokOpen = (x: number, z: number) => yokNear(x, z) && (yokPaved(x, z) > 0.45 || yokWalkY(x, z) !== null);
/** 木を生やさない所 [u, v, 半径] */
export function yokClear(): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let u = -26; u <= 0; u += 3) for (let v = -9; v <= 9; v += 3) out.push([u, v, 3]);
  // 橋の下の刈られた草地と、石の籠のまわり
  for (let u = 0; u <= 38; u += 3) for (let v = -6; v <= 9; v += 3) out.push([u, v, 3]);
  for (let v = -12; v <= 12; v += 3) out.push([2.5, v, 3]);
  for (let v = -66; v <= 66; v += 3) for (let u = at(BANK_E, v); u <= at(BANK_W, v) + 2; u += 3) out.push([u, v, 3]);
  for (let u = 69; u <= 90; u += 3) for (let v = -4; v <= 4; v += 2) out.push([u, v + (u > 77 ? at(WAY, u) : 0), 2.5]);
  return out;
}
