// 新村橋（徳沢と横尾のあいだ・梓川）：架け替え前の吊り橋の寸法と、両岸のたもと、川の流れと岸の線、人の立つ所。
// 本物は 2022 年の秋に通行止めになり、2023 年に解体された。車も通れるアーチ橋に架け替えている途中で、完成は 2027 年度から 2028 年の予定（検索結果の要約）。
// 新しい橋の形と寸法が確かめられないので、ゲームでは架け替え前の吊り橋のまま渡れるようにしている。
// 位置・向き・長さ（塔から塔まで約 80 m）・柱の間隔（2 m）・川の形は、国土地理院の空中写真 3 年分（2014・2015・2019 年）を測った。
// 塔の高さ・柱の太さ・横梁・控えのケーブルの位置は、旅の記録の写真で部材どうしの比と橋の長さから測った。床の標高・踏み板の幅・部材の細かい寸法は推定
import { clamp, smoothstep } from './noise.ts';
import type { Bridge } from './features.ts';
import type { Shore } from './kappabashi.ts';
import { at } from './yokoo.ts';

/** 橋の座標：u は左岸（徳沢〜横尾の道の側）の塔 0 → 右岸の塔 80、v は下流 → 上流（m） */
export const SHI = {
  x: 11471.602, z: 16690.508, dx: -0.81223, dz: -0.58334,
  len: 80, w: 1.2, panels: 40,
  y0: 1575.1, y1: 1575.2, camber: 0.35,
  /** 塔：柱の中心の v、床から柱の頭まで、柱の半幅（根元・頭）、横梁の真ん中の高さ（上・中ほど） */
  legV: 1.36, towerH: 7.3, foot: 0.43, top: 0.26, beams: [6.9, 4.35],
  railV: 0.6, railH: 1.12,
  /** 塔の根元のコンクリートの台：後ろへの長さと半幅 */
  land: 1.2, landV: 1.95,
  /** 控えのケーブルを地面へ留める所 */
  anchor: 13.5, anchorV: 1.6,
} as const;
export interface Shinmura { y0: number; y1: number }

export const shiUV = (x: number, z: number): [number, number] => {
  const a = x - SHI.x, c = z - SHI.z;
  return [a * SHI.dx + c * SHI.dz, -a * SHI.dz + c * SHI.dx];
};
export const shiXZ = (u: number, v: number): [number, number] => [SHI.x + SHI.dx * u - SHI.dz * v, SHI.z + SHI.dz * u + SHI.dx * v];
const [CX, CZ] = shiXZ(38, 0), R = 125;
/** 橋のまわりか（ほかの場所では何もしない） */
export const shiNear = (x: number, z: number) => Math.abs(x - CX) < R && Math.abs(z - CZ) < R;

/** 橋の上で前穂高と川を見る人 */
export const SHI_PEOPLE: { u: number; v: number; to: [number, number] }[] = [{ u: 31, v: 0.3, to: [0.5, 1] }, { u: 53, v: -0.3, to: [0.3, -1] }, { u: -8, v: 2.6, to: [1, -0.5] }];

// ---------------------------------------------------------------- 岸の線（2019 年の空中写真から）

/** 岸の肩（白い川原のふち）：[v, u]。左岸と右岸 */
const BANK_E = [[-100, -34], [-80, -33], [-70, -25], [-60, -18], [-45, -13], [-38, -12], [-30, -8], [-25, -4], [-18, 2.5], [-10, 5.5], [0, 7], [10, 7.5], [20, 7.5], [30, 6], [40, 1.5], [46, -3], [55, -10], [62, -15], [70, -17], [80, -20], [90, -11], [100, -6]] as const;
const BANK_W = [[-100, 56], [-90, 56], [-80, 58], [-70, 53], [-60, 50.5], [-50, 52], [-42, 57], [-35, 62], [-20, 66], [-10, 68], [0, 70.5], [10, 73], [20, 72], [40, 70], [60, 70], [80, 69], [100, 72]] as const;
/** 流れの真ん中と半分の幅：[v, u, 半幅]。左岸寄りの本流と、右岸寄りの細い流れ */
const FLOW = [[-100, 20, 9], [-80, 22.5, 9.5], [-60, 24, 10.5], [-45, 24.5, 9.5], [-30, 22, 7.8], [-15, 19, 6.5], [0, 16, 6], [10, 14.5, 5.5], [20, 13.5, 5], [30, 10.5, 4.3], [40, 5.5, 4], [48, -0.5, 4], [56, -6.5, 4], [63, -10.5, 4], [70, -12, 4], [80, -6.5, 5], [90, 0.5, 4.7], [100, 6, 4.5]] as const;
const SIDE = [[0, 65, -1.5], [8, 64, 0.6], [20, 61.5, 1.3], [30, 59, 1.8], [40, 55, 2], [50, 52, 1.5], [70, 42, 1.3], [90, 32, 0.5], [100, 28, -1.5]] as const;
const col = (T: readonly (readonly [number, number, number])[], k: 1 | 2) => T.map((q) => [q[0], q[k]] as const);
const [FU, FH, SU, SH] = [col(FLOW, 1), col(FLOW, 2), col(SIDE, 1), col(SIDE, 2)];
/** 水ぎわからの距離（水の中は負）：本流と、細い流れ */
const toMain = (u: number, v: number) => Math.abs(u - at(FU, v)) - at(FH, v);
const toSide = (u: number, v: number) => Math.abs(u - at(SU, v)) - at(SH, v);
/** 岸の肩からの距離（川の側が負） */
const toBank = (u: number, v: number) => Math.max(u - at(BANK_W, v), at(BANK_E, v) - u);
/** 端で、もとの地図の形へつなぐ */
const along = (v: number) => 1 - smoothstep(62, 90, Math.abs(v));
/** 水面の高さ（川の傾きは約 1/70。細い流れは 55 cm 高い） */
export const shiWaterY = (v: number) => 1570.6 + 0.014 * v;

/** 岸の様子。橋のまわりの外は null */
export function shiShore(x: number, z: number): Shore | null {
  if (!shiNear(x, z)) return null;
  const [u, v] = shiUV(x, z), t0 = toBank(u, v), k = along(v) * (u < 30 ? 1 - smoothstep(30, 42, t0) : 1 - smoothstep(9, 22, t0));
  if (k <= 0) return null;
  const d = Math.min(toMain(u, v), toSide(u, v)) + 0.5 * Math.sin(v * 0.41 + u * 0.23) + 0.4 * Math.sin(v * 0.97 - u * 0.33), t = t0 + 0.5 * Math.sin(v * 0.55);
  const top = smoothstep(-1.6, -0.4, t), water = (1 - smoothstep(-0.5, 0.5, d)) * (1 - top);
  return { k, water, bank: 0, gravel: Math.max(0, 1 - top - water), d, lawn: 0.15 };
}

// ---------------------------------------------------------------- たもとの盛り土と川

/** 踏み固められた道の盛り土。ないところは -Infinity */
function hill(u: number, v: number): number {
  const out = (w: number) => 0.6 * Math.max(0, Math.abs(v) - w);
  if (u < 12) return SHI.y0 - 0.06 + 0.055 * Math.max(0, -u - 3) - out(1.9) - Math.max(0, u - 0.3) * 3 - Math.max(0, -u - 14) * 0.5;
  if (u > SHI.len - 10) return SHI.y1 - 0.06 + 0.09 * Math.max(0, u - SHI.len - 3) - out(1.9) - Math.max(0, SHI.len - 0.3 - u) * 3 - Math.max(0, u - SHI.len - 14) * 0.5;
  return -Infinity;
}
/** 川底・川原と、両岸の盛り土の高さ（y はもとの高さ） */
export function shiHeight(x: number, z: number, y: number): number {
  if (!shiNear(x, z)) return y;
  const [u, v] = shiUV(x, z), k = along(v);
  if (k <= 0) return y;
  let g = y;
  if (u > -30 && u < 110 && Math.abs(v) < 16) {
    g = Math.max(y, hill(u, v));
    // 台と橋の床より上には、土を出さない（描く地面の升は 3 m）
    if (Math.abs(v) < 3.2 && u > -2.6 && u < SHI.len + 2.6) g = Math.min(g, (u < 40 ? SHI.y0 : SHI.y1) - 0.06);
  }
  const t = toBank(u, v);
  if (t >= 0) return g;
  const d = toMain(u, v), e = toSide(u, v), w = shiWaterY(v), low = Math.min(y - 0.05, w + (d > 0 ? 0.05 + 0.1 * d : -0.02), w + 0.55 + (e > 0 ? 0.03 + 0.12 * e : -0.02)), y2 = low + (g - low) * smoothstep(-4.5, 0, t);
  return g + (y2 - g) * k;
}

// ---------------------------------------------------------------- 道・橋・歩く高さ

/** 地図の道（橋の線から 40〜80 cm 横にずれている）を、橋の真ん中へ寄せる */
export function shiWarp(x: number, z: number): [number, number] {
  if (!shiNear(x, z)) return [x, z];
  const [u, v] = shiUV(x, z), f = smoothstep(-16, -8, u) * (1 - smoothstep(90, 100, u)) * (1 - smoothstep(2, 4, Math.abs(v)));
  return f <= 0 ? [x, z] : shiXZ(u, v * (1 - f));
}
export const makeShinmura = (): Shinmura => ({ y0: SHI.y0, y1: SHI.y1 });
/** 橋の床の高さ */
export function shiDeckY(u: number): number {
  const f = clamp(u / SHI.len, 0, 1);
  return SHI.y0 + (SHI.y1 - SHI.y0) * f + SHI.camber * 4 * f * (1 - f);
}
/** 橋・塔の根元の台の上なら、歩く面の高さ */
export function shiWalkY(x: number, z: number): number | null {
  if (!shiNear(x, z)) return null;
  const [u, v] = shiUV(x, z), a = Math.abs(v);
  if (a > SHI.landV || u < -SHI.land || u > SHI.len + SHI.land) return null;
  if (u >= 0 && u <= SHI.len) return a <= SHI.w / 2 + 0.12 ? shiDeckY(u) : null;
  return u < 0 ? SHI.y0 : SHI.y1;
}

const RAIL = SHI.railV - 0.2;
/** 欄干・塔の柱にぶつかったときの行き先。why があれば止まる理由 */
export function shiBlock(x0: number, z0: number, x1: number, z1: number): { x: number; z: number; why?: string } | null {
  if (!shiNear(x1, z1)) return null;
  const [u0, v0] = shiUV(x0, z0), [u, v] = shiUV(x1, z1), a0 = Math.abs(v0), a = Math.abs(v), sg = Math.sign(v) || 1;
  if (u < -3 || u > SHI.len + 3 || a > 5) return null;
  const to = (p: number, q: number, why?: string) => { const [x, z] = shiXZ(p, q); return { x, z, why }; };
  if (u >= 0 && u <= SHI.len) {
    if (a0 < RAIL && a >= RAIL) return to(u, sg * (RAIL - 0.01)); // 欄干に沿って歩く
    if (a0 >= RAIL && a < RAIL && u0 > 0.3 && u0 < SHI.len - 0.3) return to(u0, v0, '橋の下はくぐれない。たもとから橋の上へ');
    // 台の上から、川の側へは出ない。橋の入り口へ寄せる
    if (a >= RAIL && (u0 < 0 || u0 > SHI.len) && a0 < SHI.landV) return to(u0, v0 * 0.9);
    return null;
  }
  // 塔の柱
  for (const e of [0, SHI.len]) for (const s of [-1, 1]) {
    const c = e + (e ? 0.5 : -0.5), p = u - c, q = v - s * SHI.legV, d = Math.hypot(p, q), m = 0.72;
    if (d < m && d > 1e-4) return to(c + (p / d) * m, s * SHI.legV + (q / d) * m);
  }
  return null;
}

/** 橋の一覧（t.bridges）の新村橋を、実際の位置と寸法にする */
export function shiBridge(b: Bridge) {
  const [x, z] = shiXZ(SHI.len / 2, 0);
  Object.assign(b, { x, z, dx: SHI.dx, dz: SHI.dz, len: SHI.len, w: SHI.w, y0: SHI.y0, y1: SHI.y1, y: SHI.y0, camber: SHI.camber });
}
/** 木を生やさない所 [u, v, 半径]：川原と流れ、橋とたもとの道 */
export function shiClear(): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let v = -66; v <= 66; v += 3) for (let u = at(BANK_E, v) + 1; u <= at(BANK_W, v) - 1; u += 3) out.push([u, v, 3]);
  for (let u = -18; u <= SHI.len + 18; u += 2) for (const v of [-1.4, 0, 1.4]) out.push([u, v, 2.2]);
  return out;
}
