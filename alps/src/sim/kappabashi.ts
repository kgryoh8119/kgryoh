// 河童橋とそのまわり（上高地）：橋の寸法、両岸の橋台・石の階段、川の岸の線、河原、たもとのベンチとケショウヤナギ。
// 出典：長さ 36.6 m・幅 3.1 m・カラマツ製・1997 年架け替えの 5 代目（国土交通省 多言語解説文データベースほか）、主塔の太い所の直径 約 50 cm（写真つきの記事）。
// 橋の位置と向きは OpenStreetMap の橋の線。塔の高さ・床の反り・吊り材の間隔・階段の段数・岸の形・石積みは、写真から見た目で決めた推定
import { clamp, smoothstep } from './noise.ts';
import type { Bridge } from './features.ts';

/** 橋の座標：u は右岸（白い山側）→ 左岸（ホテル側）、v は上流 → 下流（m）。原点は橋の線と川の線が交わる所 */
export const KAPPA = {
  x: 6752.977, z: 19376.52, dx: 0.8548, dz: 0.519,
  /** 橋の両端の u（長さ 36.6 m） */
  u0: -15.8, u1: 20.8, w: 3.1,
  /** 真ん中の反り（m） */
  camber: 0.45,
  /** 塔：柱の中心の v、床から横木の中心までの高さ、柱の太さ（下・上の半径） */
  towerV: 2.12, towerH: 4.75, postR: [0.25, 0.2],
  /** 吊り材の間の数 */
  panels: 16,
  /** 踊り場の長さ・半分の幅、階段の踏み面 */
  land: 4.4, landV: 4.1, tread: 0.42,
  /** 横の坂（右岸は上流側、左岸は下流側）の長さと幅 */
  ramp: 7.5, rampW: 3,
} as const;

export interface KappaEnd {
  /** 橋の端の u、岸の向き（右岸 −1、左岸 +1） */
  u: number; s: -1 | 1;
  /** 踊り場の高さ、階段の下の地面の高さ、段の数 */
  y: number; foot: number; steps: number;
  /** 坂のある側（v の符号） */
  ramp: -1 | 1;
}
export interface Kappa { ends: [KappaEnd, KappaEnd]; }

export const kappaUV = (x: number, z: number): [number, number] => {
  const a = x - KAPPA.x, c = z - KAPPA.z;
  return [a * KAPPA.dx + c * KAPPA.dz, -a * KAPPA.dz + c * KAPPA.dx];
};
export const kappaXZ = (u: number, v: number): [number, number] => [KAPPA.x + KAPPA.dx * u - KAPPA.dz * v, KAPPA.z + KAPPA.dz * u + KAPPA.dx * v];
/** 橋のまわり 110 m 四方か（ほかの場所では何もしない） */
export const kappaNear = (x: number, z: number) => Math.abs(x - KAPPA.x) < 110 && Math.abs(z - KAPPA.z) < 110;

/** 控えのケーブルを地面に留める所（塔から岸へ何 m か）。左岸は階段の先がすぐ道なので近い */
export const KAPPA_ANCHOR = [8.6, 6.4] as const;
/** 立ち止まっている観光の人：橋の上（上流の穂高を見る人・下流の焼岳を見る人・写真を撮り合う人）とたもと。a は向き（橋の座標で u・v のどちらを向くか） */
export const KAPPA_PEOPLE: { u: number; v: number; to: [number, number] }[] = [
  { u: 1.5, v: -1.02, to: [0.2, -1] }, { u: 2.4, v: -1.05, to: [0, -1] }, { u: 9.6, v: -1.02, to: [-0.4, -1] }, { u: -6.2, v: 1.02, to: [-0.4, 1] }, { u: -5.3, v: 1.05, to: [0, 1] }, { u: 13.8, v: 1.02, to: [-0.6, 1] },
  { u: 23.4, v: -2.9, to: [-0.6, -1] }, { u: 23, v: 10.4, to: [-1, -0.5] }, { u: 25.6, v: 11.2, to: [-1, -0.6] }, { u: -18.6, v: 2.8, to: [0.6, -1] },
  { u: -9.6, v: 9, to: [1, 0.3] }, { u: -8.7, v: 9.8, to: [0.2, -1] }, { u: -10.4, v: 17, to: [1, -0.4] },
];
/** 半割りの丸太のベンチ（v の向きに長い。a は傾き）と、岸の大きなケショウヤナギ（h は高さ）。位置は推定 */
export const KAPPA_BENCHES = [{ u: 23.6, v: 14, a: 0.15 }, { u: 24, v: 18.4, a: 0.1 }, { u: 24.6, v: 23, a: 0.05 }, { u: 22.8, v: -9.5, a: -0.05 }];
export const KAPPA_WILLOWS = [{ u: -16.7, v: 10.5, h: 11 }, { u: -38.5, v: 31, h: 15 }, { u: -25.8, v: -15.5, h: 14 }, { u: -27.5, v: -27, h: 15 }, { u: -34, v: 4, h: 12 }, { u: 22.6, v: -29, h: 10 }, { u: 32, v: 12, h: 11 }];

// ---------------------------------------------------------------- 岸の線

/** v ごとの、右岸の土手の肩・右岸の水ぎわ・左岸の水ぎわ・左岸の土手の肩（u） */
const V = [-70, -55, -42, -28, -14, 0, 14, 28, 42, 56, 70];
const BR = [-44, -36, -28, -18.5, -15.6, -15, -14.6, -14.5, -16, -18.5, -21];
const WR = [-36, -29, -19, -11, -6.5, -4.5, -3, -4, -7.5, -12, -15];
const WL = [9, 7, 3.5, 3, 10, 17, 17.8, 19, 17.8, 14.5, 11];
const BL = [25, 24, 23, 21, 20.2, 20.6, 20.4, 22.2, 21, 17.8, 14.5];
/** 水面の高さ：DEM5A で測れている水ぎわの川原（橋の下で 1,502.0 m、下流の端で 1,501.5 m）より 20 cm ほど低く、上流へ 120 m で 1 m 上がる（推定） */
const WY = [1502.4, 1502.25, 1502.1, 1501.98, 1501.86, 1501.75, 1501.64, 1501.53, 1501.42, 1501.3, 1501.2];
function lerpV(T: number[], v: number): number {
  const q = clamp((v + 70) / 14, 0, 9.999), i = Math.floor(q), f = q - i;
  const p = (k: number) => T[clamp(k, 0, T.length - 1)];
  const a = p(i - 1), b = p(i), c = p(i + 1), d = p(i + 2);
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}
/** 上流・下流の端で、もとの地図の形へつなぐ */
const along = (v: number) => 1 - smoothstep(46, 64, Math.abs(v));

export interface Shore { /** この形を使う強さ */ k: number; /** 水・川原・土手（石積みの斜面）の割合。残りは岸の上 */ water: number; gravel: number; bank: number; /** 水ぎわからの距離（水の中は負） */ d: number; /** 岸の上を草地の色にする割合（標準は 0.8。林の中では小さく） */ lawn?: number }
/** 岸の様子。橋のまわりの外は null */
export function kappaShore(x: number, z: number): Shore | null {
  if (!kappaNear(x, z)) return null;
  const [u, v] = kappaUV(x, z), k = along(v) * (1 - smoothstep(34, 48, Math.abs(u - 3)));
  if (k <= 0) return null;
  const j = 0.7 * Math.sin(v * 0.43) + 0.5 * Math.sin(v * 0.91 + u * 0.3);
  const d = Math.max(lerpV(WR, v) + j - u, u - lerpV(WL, v) - j * 0.6), t = Math.max(lerpV(BR, v) - u, u - lerpV(BL, v));
  const top = smoothstep(-0.4, 0.4, t), bank = smoothstep(-3.2, -2.2, t) * (1 - top), water = (1 - smoothstep(-0.5, 0.5, d)) * (1 - top) * (1 - bank);
  return { k, water, bank, gravel: Math.max(0, 1 - top - bank - water), d };
}

/** 川底・川原・土手の高さ（y はもとの高さ） */
export function kappaHeight(x: number, z: number, y: number): number {
  if (!kappaNear(x, z)) return y;
  const [u, v] = kappaUV(x, z), k = along(v);
  if (k <= 0) return y;
  const t = Math.max(lerpV(BR, v) - u, u - lerpV(BL, v));
  if (t >= 0) return y;
  const w = lerpV(WY, v), d = Math.max(lerpV(WR, v) - u, u - lerpV(WL, v));
  const low = Math.min(y - 0.1, w + (d > 0 ? 0.04 + 0.045 * d : 0)), y2 = low + (y - low) * smoothstep(-2.8, 0, t);
  return y + (y2 - y) * k;
}

// ---------------------------------------------------------------- 道

/** 橋の両端の先で、地図の道を階段の下へ寄せる（地図の道は橋の端ですぐ曲がり、橋台を突き抜けるので） */
export function kappaWarp(x: number, z: number): [number, number] {
  if (!kappaNear(x, z)) return [x, z];
  const [u, v] = kappaUV(x, z), f = 1 - smoothstep(6, 27, Math.abs(v));
  if (f <= 0) return [x, z];
  const A = [-40, -24.6, -12.4, -11.1, 0, 10.6, 19.1, 20.3, 24.2, 28, 40], B = [-40, -26.6, -24, -15.8, 0, 10.6, 20.8, 27, 27.8, 28.6, 40];
  if (u <= A[0] || u >= A[A.length - 1]) return [x, z];
  let i = 0;
  while (A[i + 1] < u) i++;
  const m = B[i] + ((B[i + 1] - B[i]) * (u - A[i])) / (A[i + 1] - A[i]);
  return kappaXZ(u + (m - u) * f, v);
}

// ---------------------------------------------------------------- 橋台と、歩く高さ

export function makeKappa(height: (x: number, z: number) => number): Kappa {
  const end = (u: number, s: -1 | 1, y: number, ramp: -1 | 1): KappaEnd => {
    let steps = 6, foot = y - 1;
    for (let i = 0; i < 4; i++) { const [x, z] = kappaXZ(u + s * (KAPPA.land + steps * KAPPA.tread + 0.4), 0); foot = height(x, z); steps = clamp(Math.round((y - foot) / 0.175), 2, 9); }
    return { u, s, y, foot, steps, ramp };
  };
  // たもとの地面は両岸とも 1,504.1 m（DEM5A）。階段 8 段ぶん上が床（橋の標高は約 1,505 m と案内されている）
  const K: Kappa = {
    ends: [end(KAPPA.u0, -1, 1505.55, -1), end(KAPPA.u1, 1, 1505.5, 1)],
  };
  return K;
}
/** 橋の床の高さ（u は橋の座標） */
export function kappaDeckY(K: Kappa, u: number): number {
  const f = clamp((u - KAPPA.u0) / (KAPPA.u1 - KAPPA.u0), 0, 1);
  return K.ends[0].y + (K.ends[1].y - K.ends[0].y) * f + KAPPA.camber * 4 * f * (1 - f);
}
/** 階段の k 段目（0 は踊り場）の半分の幅：下ほど広がる */
export const stairV = (k: number) => 3.3 + 0.14 * k;
/** 橋・踊り場・階段・坂の上なら、歩く面の高さ */
export function kappaWalkY(K: Kappa, x: number, z: number): number | null {
  if (!kappaNear(x, z)) return null;
  const [u, v] = kappaUV(x, z), av = Math.abs(v);
  if (u < KAPPA.u0 - 9 || u > KAPPA.u1 + 9 || av > KAPPA.landV + KAPPA.ramp) return null;
  if (u >= KAPPA.u0 && u <= KAPPA.u1) return av <= KAPPA.w / 2 ? kappaDeckY(K, u) : null;
  const E = K.ends[u < KAPPA.u0 ? 0 : 1], o = (u - E.u) * E.s;
  if (o <= KAPPA.land) {
    if (av <= KAPPA.landV) return E.y;
    const r = av - KAPPA.landV;
    if (Math.sign(v) === E.ramp && o >= KAPPA.land - KAPPA.rampW && r <= KAPPA.ramp) return E.y + (E.foot - E.y) * (r / KAPPA.ramp);
    return null;
  }
  const k = Math.ceil((o - KAPPA.land) / KAPPA.tread);
  return k < E.steps && av <= stairV(k) ? E.y - ((E.y - E.foot) * k) / E.steps : null;
}

/** 欄干・踊り場の縁・塔の柱にぶつかったときの行き先。why があれば止まる理由 */
export function kappaBlock(K: Kappa, x0: number, z0: number, x1: number, z1: number): { x: number; z: number; why?: string } | null {
  if (!kappaNear(x1, z1)) return null;
  const [u0, v0] = kappaUV(x0, z0), [u, v] = kappaUV(x1, z1);
  const to = (a: number, b: number, why?: string) => { const [x, z] = kappaXZ(a, b); return { x, z, why }; };
  for (const w of KAPPA_WILLOWS) { const a = u - w.u, b = v - w.v, d = Math.hypot(a, b); if (d < 0.75 && d > 1e-4) return to(w.u + (a / d) * 0.75, w.v + (b / d) * 0.75); }
  if (u < KAPPA.u0 - 9 || u > KAPPA.u1 + 9 || Math.abs(v) > KAPPA.landV + 1.5) return null;
  const on = u >= KAPPA.u0 && u <= KAPPA.u1, in0 = Math.abs(v0) < RAIL_V, in1 = Math.abs(v) < RAIL_V;
  if (on) {
    if (in0 && !in1) return to(u, Math.sign(v) * (RAIL_V - 0.01)); // 欄干に沿って歩く
    if (!in0 && in1) return to(u0, v0, '橋の下は、頭がつかえて通れない');
    return null;
  }
  const E = K.ends[u < KAPPA.u0 ? 0 : 1], o = (u - E.u) * E.s, o0 = (u0 - E.u) * E.s;
  // 塔の柱
  for (const s of [-1, 1]) {
    const a = o - 0.35, b = v - s * KAPPA.towerV, d = Math.hypot(a, b), m = 0.62;
    if (d < m && d > 1e-4) return to(E.u + E.s * (0.35 + (a / d) * m), s * KAPPA.towerV + (b / d) * m);
  }
  if (o > KAPPA.land || o0 > KAPPA.land) return null;
  // 踊り場の縁：坂の口のほかは、石積みの段差
  const e0 = Math.abs(v0) < EDGE_V, e1 = Math.abs(v) < EDGE_V, gate = Math.sign(v) === E.ramp && o > KAPPA.land - KAPPA.rampW + 0.3;
  if (e0 !== e1 && !gate) return e0 ? to(u, Math.sign(v) * (EDGE_V - 0.01)) : to(u0, v0, '石積みの段差。階段か坂から上がろう');
  return null;
}
const RAIL_V = KAPPA.w / 2 - 0.32, EDGE_V = KAPPA.landV - 0.25;

/** 橋の一覧（t.bridges）の河童橋を、実際の位置と寸法にする */
export function kappaBridge(K: Kappa, b: Bridge) {
  const [x, z] = kappaXZ((KAPPA.u0 + KAPPA.u1) / 2, 0);
  Object.assign(b, { x, z, dx: KAPPA.dx, dz: KAPPA.dz, len: KAPPA.u1 - KAPPA.u0, w: KAPPA.w, y0: K.ends[0].y, y1: K.ends[1].y, y: Math.max(K.ends[0].y, K.ends[1].y), camber: KAPPA.camber });
}
/** たもとの石畳・舗装の広場（木や草を生やさない）：左岸の川ぞいと、右岸の階段の下 */
export function kappaPaved(x: number, z: number): number {
  if (!kappaNear(x, z)) return 0;
  const [u, v] = kappaUV(x, z);
  const box = (a: number, b: number, c: number, d: number) => Math.min(smoothstep(a - 0.6, a + 0.6, u), 1 - smoothstep(b - 0.6, b + 0.6, u), smoothstep(c - 1.5, c + 1.5, v), 1 - smoothstep(d - 1.5, d + 1.5, v));
  return Math.max(box(21.8, 30.5, -17, 27), box(-27.5, -18, -9, 19));
}
