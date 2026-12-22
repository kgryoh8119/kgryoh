// 明神橋とそのまわり（明神・梓川）：橋の寸法、左岸の石段と坂、右岸の盛り土、川の流れと岸の線、人の立つ所。
// 出典：平成 15（2003）年架け替えの吊り橋・長さ 約 50 m（検索結果の要約で読んだ観光記事）。位置・向き・長さは、国土地理院の空中写真と OpenStreetMap の橋の線（54 m）を見比べた。
// 川の流れと岸の線は、空中写真から読み取った（川は年ごとに動くので、写真を撮ったときの形）。
// 塔の高さ・柱の開き・欄干の高さと幅・吊り材の間隔は、旅の記録の写真で、部材どうしの比から見積もった推定。床と川の高さも推定
import { clamp, smoothstep } from './noise.ts';
import type { Bridge } from './features.ts';
import type { Shore } from './kappabashi.ts';

/** 橋の座標：u は左岸（明神館側）→ 右岸（穂高神社奥宮側）、v は下流 → 上流（m）。原点は橋の真ん中 */
export const MYO = {
  x: 9311.285, z: 18985.44, dx: -0.372887, dz: -0.927877,
  u0: -26, u1: 26, w: 1.9,
  /** 真ん中の反り（m） */
  camber: 0.7,
  /** 塔：柱の中心の v（根元・頭）、床から頭までの高さ、2 本の横木の高さ、柱の太さ（下・上の半径） */
  footV: 1.5, topV: 1.03, towerH: 6.3, beams: [3.95, 5.65], postR: [0.24, 0.2],
  /** 欄干の柱の v、吊り材の間の数（2 m おき）、欄干の高さ */
  railV: 0.98, panels: 26, railH: 1.2,
  /** 左岸：塔の足もとの踊り場の長さ、石段の踏み面と v の範囲、坂の長さ */
  land: 1.6, landV: 1.95, tread: 0.45, stepV: [-0.6, 1.75], ramp: 6,
} as const;

export interface Myojin {
  /** 床の両端の高さ、左岸の石段の下の地面の高さ、段の数 */
  y0: number; y1: number; foot: number; steps: number;
}

export const myoUV = (x: number, z: number): [number, number] => {
  const a = x - MYO.x, c = z - MYO.z;
  return [a * MYO.dx + c * MYO.dz, -a * MYO.dz + c * MYO.dx];
};
export const myoXZ = (u: number, v: number): [number, number] => [MYO.x + MYO.dx * u - MYO.dz * v, MYO.z + MYO.dz * u + MYO.dx * v];
const R = 120;
/** 橋のまわりか（ほかの場所では何もしない） */
export const myoNear = (x: number, z: number) => Math.abs(x - MYO.x) < R && Math.abs(z - MYO.z) < R;

/** 橋の上で川と明神岳を見る人・写真を撮る人と、たもとの人 */
export const MYO_PEOPLE: { u: number; v: number; to: [number, number] }[] = [
  { u: -3.4, v: 0.5, to: [0.3, 1] }, { u: 8.6, v: -0.5, to: [0.2, -1] }, { u: -31.5, v: 5.2, to: [1, -0.5] }, { u: -30.7, v: 6, to: [0.6, -1] }, { u: 29.6, v: 4.4, to: [-1, 0.2] },
];

// ---------------------------------------------------------------- 岸の線

const at = (T: readonly (readonly [number, number])[], v: number) => {
  if (v <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (v <= T[i][0]) { const [a, p] = T[i - 1], [b, q] = T[i]; return p + ((q - p) * (v - a)) / (b - a); }
  return T[T.length - 1][1];
};
/** 右岸（石の籠を積んだ護岸）と左岸（林のふち）の肩の線：[v, u] */
const BANK_R = [[-110, 20], [-73, 24.4], [-52, 24], [-31, 24.5], [-13, 25.4], [0, 26.4], [15, 25.6], [31, 25.7], [50, 20], [68, 13.6], [85, -0.5], [104, -18]] as const;
const BANK_L = [[-111, -38], [-77, -24.4], [-58, -17], [-43, -14], [-26, -15], [-15, -20], [-5, -26.4], [11, -26], [23, -27], [38, -28], [47, -39], [64, -55], [84, -68], [110, -88]] as const;
export const myoBankR = (v: number) => at(BANK_R, v);
/** 流れ：[u, v, 半分の幅]。右岸に沿う流れと、左岸へ寄る流れ（あいだは白い川原） */
const FLOW = [
  [[-34, 110.9, 6], [-5.8, 85.9, 6], [13.4, 57.4, 6], [19, 33.7, 5.2], [19.6, 13, 4.8], [19.6, -7.6, 4.8], [18.2, -31, 6], [15.5, -52.5, 8], [13.3, -79.3, 9], [8.5, -112.3, 10]],
  [[-38.4, 96.2, 5], [-34.6, 77, 5], [-28.7, 56, 4.5], [-21, 36.8, 5], [-14.1, 17.8, 6.5], [-8.3, 2, 8], [5, -15.4, 7], [12, -33.5, 5], [14, -53.4, 5]],
] as const;
/** 水ぎわからの距離（水の中は負） */
function toWater(u: number, v: number): number {
  let best = Infinity;
  for (const L of FLOW) for (let i = 1; i < L.length; i++) {
    const [ax, ay, aw] = L[i - 1], [bx, by, bw] = L[i], ex = bx - ax, ey = by - ay, f = clamp(((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey), 0, 1);
    best = Math.min(best, Math.hypot(ax + ex * f - u, ay + ey * f - v) - (aw + (bw - aw) * f));
  }
  return best;
}
/** 岸の肩からの距離（川の側が負） */
const toBank = (u: number, v: number) => Math.max(u - at(BANK_R, v), at(BANK_L, v) - u);
/** 端で、もとの地図の形へつなぐ */
const along = (v: number) => 1 - smoothstep(62, 92, Math.abs(v));
/** 水面の高さ（川の傾きは約 1/90。高さは推定） */
export const myoWaterY = (v: number) => 1525.65 + 0.011 * v;

/** 岸の様子。橋のまわりの外は null */
export function myoShore(x: number, z: number): Shore | null {
  if (!myoNear(x, z)) return null;
  const [u, v] = myoUV(x, z), k = along(v) * (1 - smoothstep(44, 60, Math.abs(u)));
  if (k <= 0) return null;
  const d = toWater(u, v) + 0.7 * Math.sin(v * 0.41 + u * 0.2) + 0.5 * Math.sin(v * 0.93 - u * 0.31), t = toBank(u, v);
  const top = smoothstep(-0.4, 0.4, t), bank = smoothstep(-2.8, -1.8, t) * (1 - top), water = (1 - smoothstep(-0.5, 0.5, d)) * (1 - top) * (1 - bank);
  return { k, water, bank, gravel: Math.max(0, 1 - top - bank - water), d };
}

/** 川底・川原・護岸の高さと、右岸の橋のたもとの盛り土（y はもとの高さ） */
export function myoHeight(x: number, z: number, y: number): number {
  if (!myoNear(x, z)) return y;
  const [u, v] = myoUV(x, z), k = along(v);
  if (k <= 0) return y;
  // 盛り土：道から床の高さまで、ゆるく上がる
  const up = Math.max(0, Y1 - 0.06 - y) * (1 - smoothstep(4.5, 17, Math.abs(v))) * (1 - smoothstep(29.5, 45, u)) * smoothstep(20, 25, u);
  const g = y + up, t = toBank(u, v);
  if (t >= 0) return g;
  const d = toWater(u, v), low = Math.min(y - 0.1, myoWaterY(v) + (d > 0 ? 0.04 + 0.05 * d : 0)), y2 = low + (g - low) * smoothstep(-2.4, 0, t);
  return g + (y2 - g) * k;
}

// ---------------------------------------------------------------- 道

/** 地図の道（橋の線から 1 m ほど横にずれている）を、橋の真ん中へ寄せる */
export function myoWarp(x: number, z: number): [number, number] {
  if (!myoNear(x, z)) return [x, z];
  const [u, v] = myoUV(x, z);
  if (Math.abs(v) > 7) return [x, z];
  const f = (1 - smoothstep(33, 48, Math.abs(u))) * (1 - smoothstep(3, 7, Math.abs(v)));
  return f <= 0 ? [x, z] : myoXZ(u, v * (1 - f));
}

// ---------------------------------------------------------------- 橋と、歩く高さ

const Y0 = 1529.25, Y1 = 1528.6;
export function makeMyojin(height: (x: number, z: number) => number): Myojin {
  let steps = 6, foot = Y0 - 1;
  for (let i = 0; i < 4; i++) { const [x, z] = myoXZ(MYO.u0 - MYO.land - steps * MYO.tread - 0.4, 0.5); foot = height(x, z); steps = clamp(Math.round((Y0 - foot) / 0.165), 2, 9); }
  return { y0: Y0, y1: Y1, foot, steps };
}
/** 橋の床の高さ */
export function myoDeckY(K: Myojin, u: number): number {
  const f = clamp((u - MYO.u0) / (MYO.u1 - MYO.u0), 0, 1);
  return K.y0 + (K.y1 - K.y0) * f + MYO.camber * 4 * f * (1 - f);
}
/** 左岸の坂の両ふち（o は踊り場の先からの距離）：下ほど外へ広がる */
export const myoRampV = (o: number): [number, number] => { const f = clamp(o / MYO.ramp, 0, 1); return [-MYO.landV - 1.7 * f, -0.6 - 0.55 * f]; };
/** 橋・踊り場・石段・坂の上なら、歩く面の高さ */
export function myoWalkY(K: Myojin, x: number, z: number): number | null {
  if (!myoNear(x, z)) return null;
  const [u, v] = myoUV(x, z);
  if (Math.abs(v) > 4 || u > MYO.u1 + 1.6 || u < MYO.u0 - 9) return null;
  if (u >= MYO.u0 && u <= MYO.u1) return Math.abs(v) <= MYO.w / 2 + 0.1 ? myoDeckY(K, u) : null;
  if (u > MYO.u1) return Math.abs(v) <= MYO.landV ? K.y1 : null;
  const o = MYO.u0 - u - MYO.land;
  if (o <= 0) return Math.abs(v) <= MYO.landV ? K.y0 : null;
  const [a, b] = myoRampV(o);
  if (o <= MYO.ramp && v >= a && v < b) return K.y0 + (K.foot - K.y0) * (o / MYO.ramp);
  const k = Math.ceil(o / MYO.tread);
  return k < K.steps && v >= b && v <= MYO.stepV[1] ? K.y0 - ((K.y0 - K.foot) * k) / K.steps : null;
}

const RAIL = MYO.railV - 0.34, EDGE = MYO.landV - 0.25;
/** 欄干・踊り場の縁・塔の柱にぶつかったときの行き先。why があれば止まる理由 */
export function myoBlock(x0: number, z0: number, x1: number, z1: number): { x: number; z: number; why?: string } | null {
  if (!myoNear(x1, z1)) return null;
  const [u0, v0] = myoUV(x0, z0), [u, v] = myoUV(x1, z1);
  if (u < MYO.u0 - 4 || u > MYO.u1 + 4 || Math.abs(v) > 5) return null;
  const to = (a: number, b: number, why?: string) => { const [x, z] = myoXZ(a, b); return { x, z, why }; };
  const in0 = Math.abs(v0) < RAIL, in1 = Math.abs(v) < RAIL;
  if (u >= MYO.u0 && u <= MYO.u1) {
    if (in0 && !in1) return to(u, Math.sign(v) * (RAIL - 0.01)); // 欄干に沿って歩く
    if (!in0 && in1 && u0 > MYO.u0 && u0 < MYO.u1) return to(u0, v0, '橋の下は、頭がつかえて通れない');
    // 踊り場から、欄干の外へは出ない
    if (!in1 && (u0 < MYO.u0 || u0 > MYO.u1) && Math.abs(v0) < EDGE) return to(u0, v0 * 0.9);
    return null;
  }
  // 塔の柱
  for (const e of [MYO.u0, MYO.u1]) for (const s of [-1, 1]) {
    const c = e + Math.sign(e) * 0.3, a = u - c, b = v - s * MYO.footV, d = Math.hypot(a, b), m = 0.55;
    if (d < m && d > 1e-4) return to(c + (a / d) * m, s * MYO.footV + (b / d) * m);
  }
  // 左岸の踊り場の縁：石段と坂の口のほかは段差
  if (u < MYO.u0 && u > MYO.u0 - MYO.land && u0 > MYO.u0 - MYO.land && u0 < MYO.u0) {
    const e0 = Math.abs(v0) < EDGE, e1 = Math.abs(v) < EDGE;
    if (e0 !== e1) return e0 ? to(u, Math.sign(v) * (EDGE - 0.01)) : to(u0, v0, '石積みの段差。階段か坂から上がろう');
  }
  return null;
}

/** 橋の一覧（t.bridges）の明神橋を、実際の位置と寸法にする */
export function myoBridge(K: Myojin, b: Bridge) {
  Object.assign(b, { x: MYO.x, z: MYO.z, dx: MYO.dx, dz: MYO.dz, len: MYO.u1 - MYO.u0, w: MYO.w, y0: K.y0, y1: K.y1, y: Math.max(K.y0, K.y1), camber: MYO.camber });
}
/** たもとの踏み固められた広場（木や草を生やさない） */
export function myoPaved(x: number, z: number): number {
  if (!myoNear(x, z)) return 0;
  const [u, v] = myoUV(x, z);
  const box = (a: number, b: number, c: number, d: number) => Math.min(smoothstep(a - 0.6, a + 0.6, u), 1 - smoothstep(b - 0.6, b + 0.6, u), smoothstep(c - 1.5, c + 1.5, v), 1 - smoothstep(d - 1.5, d + 1.5, v));
  return Math.max(box(-36, -27.5, -4.2, 3.4), box(26.8, 37.5, -22, 22));
}
