// 穂高神社奥宮（明神池のほとり）の形：灰色に焼けた木の鳥居、柱だけの拝所と白い幕、奥の本殿、狛犬、社務所と休憩所、
// 池へ突き出す桟橋と先の小さな屋根、赤い御船 2 艘、二之池の岩の小島・流木・立ち枯れの木。
// 位置と寸法は sim/okumiya.ts。写真は形の参考だけに使い、文字・神紋は入れない
import * as THREE from 'three';
import { BOATS, HAISHO, HONDEN, ISLETS, LOGS, OKU, OKU_DEAD, PIER, TORII, okuDist, okuHeight, okuNear, okuNoPlant, pierUV } from '../sim/okumiya.ts';
import { fallAt } from '../sim/season.ts';
import { snowAt, type HutBox, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { carpenter } from './kappabashi.ts';
import { C, SNOW, kit, type Q } from './kit.ts';
import type { Buf, V3 } from './landmarks.ts';
import { buildDeadTree } from './taisho.ts';

const GREY = C(138, 130, 118), GREY_D = C(112, 106, 98), GOLD = C(148, 124, 72), POST = C(74, 62, 52), H_ROOF = C(96, 84, 72), WHITE = C(222, 220, 212), GRANITE = C(178, 176, 168), ROPE = C(196, 182, 146);
const HON = C(82, 60, 44), HON_R = C(78, 74, 66), ROCK = C(140, 134, 126), ROCK_D = C(104, 98, 92), RED = C(176, 40, 32), RIM = C(30, 28, 26), BOARD = C(150, 146, 138), BOARD_N = C(166, 154, 134), TIP = C(52, 52, 50);
const S_ROOF = C(122, 54, 46), S_WALL = C(98, 76, 60), AWN = C(196, 178, 144), PICKET = C(112, 100, 86), TREE = C(56, 84, 54), TRUNK = C(92, 78, 66), MOSS = C(84, 110, 54), LOGC = C(150, 144, 132), OCHRE = C(150, 104, 62);

type Surf = (x: number, z: number) => number;

/** 小さな針葉樹（岩の小島の上）：重なった円すい */
function conifer(b: Buf, x: number, y: number, z: number, h: number, seed: number, snow: boolean, hi: boolean, low = 0.16) {
  const r = h * (low > 0.3 ? 0.11 : 0.2), n = hi ? 7 : 5, m = hi ? 5 : 2, k = 0.8 + 0.4 * hash2(seed, 1, 141);
  b.tube([[x, y - 0.3, z], [x, y + h * 0.96, z]], [h * 0.028 + 0.03, 0.015], 5, TRUNK);
  for (let i = 0; i < m; i++) {
    const f = i / m, y0 = y + h * (low + (0.84 - low) * f), y1 = y0 + (h * 1.1 * (1 - low)) / m + h * 0.08, rr = r * (1.05 - 0.85 * f), a = hash2(seed, i + 3, 141) * 6.28, i0 = b.pos.length / 3;
    for (let j = 0; j < n; j++) { const q = a + (j / n) * Math.PI * 2, w = rr * (0.8 + 0.35 * hash2(seed + i, j, 142)); b.v([x + Math.cos(q) * w, y0 - 0.06 * h * hash2(seed + j, i, 143), z + Math.sin(q) * w], snow && j % 2 ? SNOW : TREE, k * 0.82); }
    const t = b.v([x, Math.min(y + h, y1), z], TREE, k * 1.2);
    for (let j = 0; j < n; j++) b.idx.push(i0 + j, t, i0 + ((j + 1) % n));
  }
}

/** 地図の外形を使う棟（社務所・休憩所・本殿） */
export function buildOkuHouse(b: Buf, hb: HutBox, hi: boolean, snow: boolean, surf: Surf) {
  const az = 180 - (hb.rot * 180) / Math.PI, K = kit(b, hb.x, hb.z, az, hi), W = hb.hw, L = hb.hd, F = hb.floor, y0 = hb.y - 0.6;
  if (hb.own === 'honden') return honden(b, hi, snow, surf);
  if (hb.own === 'kyukei') {
    // 休憩所：柱と屋根、腰までの板壁（道の反対側だけ）、ベンチ
    const top = F + hb.height, n = hi ? 4 : 2;
    for (const s of [-1, 1]) for (let i = 0; i <= n; i++) K.beam([s * (W - 0.2), y0, -L + 0.2 + ((2 * L - 0.4) * i) / n], [s * (W - 0.2), top, -L + 0.2 + ((2 * L - 0.4) * i) / n], 0.1, 0.1, POST);
    for (const s of [-1, 1]) K.beam([s * (W - 0.2), top, -L], [s * (W - 0.2), top, L], 0.12, 0.09, POST);
    K.roof({ ru: 0, ry: top + 1.5, ul: -W - 0.7, yl: top - 0.3, ur: W + 0.7, yr: top - 0.3, v0: -L - 0.6, v1: L + 0.6, col: S_ROOF, under: POST, seam: 0.5, snow });
    K.wall(W - 0.22, -L + 0.2, W - 0.22, L - 0.2, F - 0.1, F + 1, S_WALL, 1.05);
    if (!hi) return;
    for (const v of [-L + 0.4, L - 0.4]) { K.beam([-W, top, v], [W, top, v], 0.1, 0.08, POST); K.beam([0, top, v], [0, top + 1.4, v], 0.08, 0.08, POST); }
    for (const v of [-3.1, 0, 3.1]) for (const u of [-1.1, 1.1]) {
      K.box(u, F + 0.24, v, 0.2, 0.04, 1.1, GREY); for (const e of [-0.85, 0.85]) K.box(u, F + 0.02, v + e, 0.16, 0.2, 0.05, GREY_D);
    }
    for (const v of [-3.1, 0, 3.1]) { K.box(0, F + 0.52, v, 0.42, 0.035, 1.1, GREY, 1.06, true); for (const e of [-0.8, 0.8]) K.box(0, F + 0.16, v + e, 0.3, 0.34, 0.05, GREY_D); }
    return;
  }
  // 社務所：急な赤茶の金属屋根、焦げ茶の板壁、境内の側（u が負）の窓口と長い日よけ
  const top = F + hb.height, ry = top + 3.1;
  for (const s of [-1, 1]) K.wall(s * W, -L, s * W, L, y0, top, S_WALL, 1);
  for (const s of [-1, 1]) { K.wall(-W, s * L, W, s * L, y0, top, S_WALL, 0.92); K.tri([-W, top, s * L], [W, top, s * L], [0, ry - 0.1, s * L], S_WALL, 1.02); }
  K.roof({ ru: 0, ry, ul: -W - 0.8, yl: top - 0.65, ur: W + 0.8, yr: top - 0.65, v0: -L - 0.7, v1: L + 0.7, col: S_ROOF, under: S_WALL, seam: 0.45, snow });
  if (!hi) return;
  // 押し縁の板壁
  for (const s of [-1, 1]) for (let v = -L; v <= L; v += 0.45) K.beam([s * (W + 0.02), F, v], [s * (W + 0.02), top, v], 0.02, 0.025, S_WALL, 0.8);
  for (const s of [-1, 1]) for (let u = -W; u <= W; u += 0.45) K.beam([u, F, s * (L + 0.02)], [u, top + 2.7 * (1 - Math.abs(u) / W), s * (L + 0.02)], 0.02, 0.025, S_WALL, 0.8);
  const w = K.on(-W, L, -W, -L, 0.05);
  for (let i = 0; i < 4; i++) K.glass(w, 1.2 + i * 2.3, 3.1 + i * 2.3, F + 0.95, F + 2.1, 2, GREY_D, 0.8);
  K.box(-W - 0.25, F + 0.88, 0, 0.28, 0.035, L - 1, GREY, 1, true); // 窓口の台
  K.quad([-W, F + 2.5, -L + 0.4], [-W, F + 2.5, L - 0.4], [-W - 1.9, F + 2, L - 0.4], [-W - 1.9, F + 2, -L + 0.4], AWN);
  K.quad([-W - 1.9, F + 1.78, -L + 0.4], [-W - 1.9, F + 2, -L + 0.4], [-W - 1.9, F + 2, L - 0.4], [-W - 1.9, F + 1.78, L - 0.4], AWN, 0.9);
  for (const v of [-L + 0.5, 0, L - 0.5]) K.beam([-W - 1.85, y0, v], [-W - 1.85, F + 2, v], 0.035, 0.035, GREY_D);
  // 入口の戸
  K.wall(-0.6, L + 0.04, 0.6, L + 0.04, F, F + 2, GREY_D, 0.8);
}

/** 本殿：丸石の 2 段の台の上の、小さな流造の社 */
function honden(b: Buf, hi: boolean, snow: boolean, surf: Surf) {
  const K = kit(b, HONDEN.x, HONDEN.z, HONDEN.az, hi), g = surf(HONDEN.x, HONDEN.z);
  const base = (hu: number, hv: number, y0: number, y1: number, seed: number) => {
    K.cobble(-hu, -hv, hu, -hv, y0, y1, ROCK, 0.34, seed); K.cobble(hu, hv, -hu, hv, y0, y1, ROCK, 0.34, seed + 3); K.cobble(-hu, hv, -hu, -hv, y0, y1, ROCK, 0.34, seed + 5); K.cobble(hu, -hv, hu, hv, y0, y1, ROCK, 0.34, seed + 7);
    K.quad([-hu, y1, -hv], [-hu, y1, hv], [hu, y1, hv], [hu, y1, -hv], snow ? SNOW : ROCK, 0.98);
  };
  base(1.55, 1.6, g - 0.4, g + 0.5, 1); base(1.2, 1.2, g + 0.5, g + 1, 21);
  for (let i = 0; i < 5; i++) K.box(0, g + 0.1 + i * 0.2 - 0.2, 2.4 - i * 0.24, 0.6, 0.3, 0.14, i & 1 ? ROCK : ROCK_D, 1.05); // 石段
  const y = g + 1;
  K.box(0, y + 0.12, -0.05, 0.95, 0.06, 0.85, HON);
  for (const s of [-1, 1]) for (const v of [-0.65, 0.35]) K.log([s * 0.7, y, v], [s * 0.7, y + 1.22, v], 0.065, 0.065, HON);
  for (const s of [-1, 1]) K.wall(s * 0.7, -0.65, s * 0.7, 0.35, y + 0.18, y + 1.22, HON, 0.9);
  K.wall(-0.7, 0.33, 0.7, 0.33, y + 0.18, y + 1.22, HON, 0.75); K.wall(-0.7, -0.65, 0.7, -0.65, y + 0.18, y + 1.22, HON, 0.85);
  for (const s of [-1, 1]) K.tri([s * 0.7, y + 1.22, -0.65], [s * 0.7, y + 1.22, 0.35], [s * 0.7, y + 1.85, -0.15], HON, 0.95);
  // 流造：前の軒を長く延ばす
  K.curved([[1.15, y + 1.12], [0.75, y + 1.24], [0.35, y + 1.46], [0, y + 1.76], [-0.18, y + 1.96], [-0.4, y + 1.74], [-0.95, y + 1.38]], 1.12, 0.1, 0.09, HON_R, HON, snow);
  if (!hi) return;
  K.beam([-1.1, y + 2.0, -0.18], [1.1, y + 2.0, -0.18], 0.07, 0.09, HON_R, 0.8);
  // 千木と鰹木
  for (const s of [-1, 1]) for (const d of [-1, 1]) K.beam([s * 0.98, y + 1.8, -0.18 - d * 0.12], [s * 0.98, y + 2.42, -0.18 + d * 0.3], 0.03, 0.035, HON, 1.1);
  for (const u of [-0.5, 0, 0.5]) K.log([u, y + 2.12, -0.42], [u, y + 2.12, 0.06], 0.05, 0.05, HON, 7);
  for (const s of [-1, 1]) K.log([s * 0.62, y, 0.95], [s * 0.62, y + 1.08, 0.95], 0.045, 0.045, HON);
  K.beam([-0.8, y + 1.06, 0.95], [0.8, y + 1.06, 0.95], 0.05, 0.045, HON);
  K.quad([-0.6, y + 0.75, 0.97], [-0.6, y + 1.02, 0.97], [0.6, y + 1.02, 0.97], [0.6, y + 0.75, 0.97], WHITE);
}

/** 鳥居：太い丸柱 2 本、貫、反った笠木と島木、額束。塗装のない灰色の木 */
function torii(b: Buf, q: { x: number; z: number; yaw: number }, hi: boolean, snow: boolean, surf: Surf) {
  const K = kit(b, q.x, q.z, 180 - (q.yaw * 180) / Math.PI, hi), h = TORII.half, y = Math.min(surf(...at(q, h)), surf(...at(q, -h)));
  for (const s of [-1, 1]) {
    K.log([s * h, y - 0.4, 0], [s * (h - 0.16), y + 4.12, 0], 0.25, 0.2, GREY, hi ? 14 : 7);
    if (hi) K.log([s * h, y - 0.3, 0], [s * h, y + 0.12, 0], 0.34, 0.32, ROCK, 12);
  }
  K.beam([-3.05, y + 3.42, 0], [3.05, y + 3.42, 0], 0.17, 0.075, GREY, 0.95); // 貫
  K.beam([0, y + 3.58, 0], [0, y + 4.1, 0], 0.13, 0.09, GREY, 0.92); // 額束
  const n = hi ? 12 : 4, up = (f: number) => 0.3 * Math.abs(f) ** 2.6;
  for (let i = 0; i < n; i++) {
    const f0 = -1 + (2 * i) / n, f1 = -1 + (2 * (i + 1)) / n;
    K.beam([3.4 * f0, y + 4.28 + up(f0), 0], [3.4 * f1, y + 4.28 + up(f1), 0], 0.15, 0.13, GREY); // 島木
    K.beam([3.75 * f0, y + 4.54 + up(f0), 0], [3.75 * f1, y + 4.54 + up(f1), 0], 0.12, 0.2, snow ? SNOW : GREY_D); // 笠木
  }
  // 古びた金色の丸い金具
  if (hi) for (const u of [-1.86, 0, 1.86]) for (const s of [-1, 1]) K.log([u, y + 4.28, s * 0.12], [u, y + 4.28, s * 0.16], 0.1, 0.09, GOLD, 10);
}
const at = (q: { x: number; z: number; yaw: number }, u: number): [number, number] => [q.x - Math.cos(q.yaw) * u, q.z + Math.sin(q.yaw) * u];

/** 狛犬：自然石の上の白い台と、座った獅子 */
function komainu(b: Buf, K: ReturnType<typeof kit>, u: number, v: number, g: number, s: number, hi: boolean) {
  const { stone } = carpenter(b, hi);
  for (let i = 0; i < (hi ? 6 : 2); i++) { const p = K.P(u + 0.6 * (hash2(i, 1, s + 150) - 0.5) * 1.8, g + 0.12, v + 1.2 * (hash2(i, 2, s + 150) - 0.5)); stone(p[0], p[1], p[2], 0.5 + 0.2 * hash2(i, 3, s + 150), i + s * 9, i & 1 ? ROCK : ROCK_D, 0.62); }
  K.box(u, g + 0.68, v, 0.46, 0.3, 0.6, GRANITE, 1.08);
  const y = g + 0.98;
  if (!hi) { K.box(u, y + 0.4, v, 0.2, 0.4, 0.3, WHITE, 0.9); return; }
  K.box(u, y + 0.04, v, 0.36, 0.05, 0.5, GRANITE);
  const T = (pts: Q[], r: number[], n = 8) => b.tube(pts.map((q) => K.P(...q)), r, n, WHITE);
  // 胴（しりから胸へ）・たてがみ・頭・前足・後ろ足・尾。頭は参道の内側へ少し向ける
  T([[u, y + 0.14, v - 0.34], [u, y + 0.3, v - 0.22], [u, y + 0.46, v + 0.02], [u, y + 0.62, v + 0.16], [u, y + 0.74, v + 0.2]], [0.08, 0.2, 0.2, 0.19, 0.12]);
  T([[u - s * 0.02, y + 0.62, v + 0.06], [u - s * 0.02, y + 0.78, v + 0.14], [u - s * 0.03, y + 0.92, v + 0.18], [u - s * 0.03, y + 1.02, v + 0.16]], [0.16, 0.235, 0.21, 0.07], 9);
  T([[u - s * 0.03, y + 0.82, v + 0.2], [u - s * 0.08, y + 0.8, v + 0.36], [u - s * 0.1, y + 0.79, v + 0.45]], [0.15, 0.13, 0.08], 7);
  for (const e of [-0.1, 0.1]) {
    T([[u + e, y + 0.58, v + 0.22], [u + e, y + 0.3, v + 0.3], [u + e, y + 0.1, v + 0.3], [u + e, y + 0.08, v + 0.4]], [0.09, 0.07, 0.075, 0.05], 6);
    T([[u + e * 1.7, y + 0.34, v - 0.14], [u + e * 2, y + 0.16, v + 0.02], [u + e * 2, y + 0.1, v + 0.14]], [0.13, 0.12, 0.05], 6);
    T([[u - s * 0.03 + e * 1.5, y + 0.96, v + 0.14], [u - s * 0.03 + e * 1.9, y + 1.0, v + 0.1]], [0.05, 0.012], 4);
  }
  T([[u, y + 0.22, v - 0.36], [u, y + 0.46, v - 0.42], [u, y + 0.66, v - 0.34], [u, y + 0.78, v - 0.38]], [0.05, 0.1, 0.09, 0.02], 6);
}

/** 拝所：4 本の柱と反った屋根、白い無地の幕、鈴の緒、賽銭箱、赤いおみくじの箱。両わきは低い板の柵 */
function haisho(b: Buf, hi: boolean, snow: boolean, surf: Surf) {
  const K = kit(b, HAISHO.x, HAISHO.z, HAISHO.az, hi), g = surf(HAISHO.x, HAISHO.z), { stone } = carpenter(b, hi), eave = 2.5, ridge = 3.9;
  for (const s of [-1, 1]) for (const v of [-1, 1]) {
    K.box(s * 1.7, g + 0.12, v, 0.2, 0.16, 0.2, GRANITE, 0.9);
    K.beam([s * 1.7, g + 0.2, v], [s * 1.7, g + eave + 0.2, v], 0.11, 0.11, POST);
  }
  for (const v of [-1, 1]) { K.beam([-2.35, g + eave + 0.12, v], [2.35, g + eave + 0.12, v], 0.12, 0.09, POST); if (hi) K.beam([-1.9, g + 2.12, v], [1.9, g + 2.12, v], 0.075, 0.06, POST, 1.1); }
  for (const s of [-1, 1]) { K.beam([s * 1.7, g + eave + 0.14, -1.1], [s * 1.7, g + eave + 0.14, 1.1], 0.1, 0.08, POST); K.tri([s * 1.7, g + eave + 0.2, -1], [s * 1.7, g + eave + 0.2, 1], [s * 1.7, g + ridge - 0.25, 0], POST, 1.1); }
  const pr: [number, number][] = [[1.6, eave], [1.2, eave + 0.24], [0.75, eave + 0.62], [0.3, eave + 1.12], [0, ridge - 0.02], [-0.3, eave + 1.12], [-0.75, eave + 0.62], [-1.2, eave + 0.24], [-1.6, eave]];
  K.curved(pr.map(([v, y]) => [v, g + y]), 2.75, 0.16, 0.12, H_ROOF, POST, snow);
  K.beam([-2.6, g + ridge + 0.06, 0], [2.6, g + ridge + 0.06, 0], 0.15, 0.13, snow ? SNOW : TIP, 1.2); // 棟の箱
  if (!hi) return;
  for (const s of [-1, 1]) K.box(s * 2.66, g + ridge + 0.1, 0, 0.05, 0.24, 0.2, TIP, 1.15);
  // 屋根の葺き板の段と、先を白く塗った垂木
  for (let i = 0; i < 17; i++) { const u = -2.5 + (5 * i) / 16; for (const v of [-1, 1]) { K.beam([u, g + eave + 0.12, v * 1.05], [u, g + eave - 0.09, v * 1.56], 0.035, 0.03, POST); K.box(u, g + eave - 0.095, v * 1.575, 0.032, 0.036, 0.012, WHITE); } }
  // 敷石
  for (let i = 0; i < 26; i++) { const p = K.P(-2.1 + 4.2 * hash2(i, 1, 160), g + 0.0, -1.2 + 3.1 * hash2(i, 2, 160)); stone(p[0], p[1], p[2], 0.34 + 0.16 * hash2(i, 3, 160), i + 60, i % 3 ? ROCK : GRANITE, 0.16); }
  // 幕：上は横木に留め、すそを少しひるがえす
  for (let i = 0; i < 10; i++) { const u0 = -1.58 + i * 0.316, u1 = u0 + 0.316, w = (k: number) => 0.05 * Math.sin(k * 5.2); K.quad([u0, g + 1.62 + 0.03 * Math.cos(i * 2), 1.06 + w(u0)], [u0, g + 2.08, 1.07], [u1, g + 2.08, 1.07], [u1, g + 1.62 + 0.03 * Math.cos(i * 2 + 2), 1.06 + w(u1)], WHITE, i & 1 ? 0.93 : 1.02); }
  // 鈴と、太い綱
  const c = K.P(0, g + 1.98, 0.7); b.tube([[c[0], c[1] + 0.13, c[2]], [c[0], c[1] + 0.06, c[2]], [c[0], c[1] - 0.06, c[2]], [c[0], c[1] - 0.12, c[2]]], [0.05, 0.13, 0.13, 0.04], 10, GOLD);
  K.log([0, g + 1.9, 0.7], [0.02, g + 0.95, 0.74], 0.04, 0.045, ROPE, 7); K.log([0.02, g + 0.95, 0.74], [0.02, g + 0.68, 0.74], 0.07, 0.1, ROPE, 7);
  // 賽銭箱（上は細い桟）と台、赤いおみくじの箱
  K.box(0, g + 0.42, -0.3, 0.55, 0.26, 0.3, GREY_D, 1.05, true);
  for (let i = 0; i < 9; i++) K.box(-0.48 + i * 0.12, g + 0.7, -0.3, 0.025, 0.02, 0.3, GREY);
  for (const u of [-1.05, 1.02]) { K.box(u, g + 0.3, -0.4, 0.34, 0.03, 0.26, GREY); for (const e of [-0.28, 0.28]) K.box(u + e, g + 0.14, -0.4, 0.03, 0.16, 0.2, GREY_D); }
  K.box(-1.05, g + 0.58, -0.4, 0.22, 0.25, 0.2, RED); K.quad([-1.31, g + 0.8, -0.18], [-1.05, g + 1.02, -0.18], [-1.05, g + 1.02, -0.62], [-1.31, g + 0.8, -0.62], RED, 0.9); K.quad([-0.79, g + 0.8, -0.18], [-1.05, g + 1.02, -0.18], [-1.05, g + 1.02, -0.62], [-0.79, g + 0.8, -0.62], RED, 0.8);
  K.box(1.02, g + 0.5, -0.4, 0.26, 0.17, 0.04, C(186, 120, 130));
  // 板の柵
  for (const s of [-1, 1]) {
    const gy = (u: number) => { const p = K.P(u, 0, 0.6); return surf(p[0], p[2]); };
    for (let i = 0; i <= 3; i++) { const u = s * (2.05 + i * 1.7); K.beam([u, gy(u) - 0.3, 0.6], [u, gy(u) + 1.3, 0.6], 0.06, 0.06, PICKET); }
    for (const h of [0.35, 1]) K.beam([s * 2.05, gy(s * 2.05) + h, 0.6], [s * 7.15, gy(s * 7.15) + h, 0.6], 0.045, 0.03, PICKET, 0.9);
    for (let i = 0; i < 24; i++) { const u = s * (2.2 + i * 0.21), y = gy(u); K.box(u, y + 0.62, 0.65, 0.055, 0.56, 0.014, PICKET, 0.9 + 0.3 * hash2(i, s + 3, 161)); }
  }
}

/** 桟橋・先の小さな屋根と賽銭箱・御船 */
function pier(b: Buf, hi: boolean, snow: boolean) {
  const K = kit(b, PIER.x, PIER.z, PIER.az, hi), y = PIER.y, L = PIER.len, w = PIER.w / 2, bed = (u: number, v: number) => { const p = K.P(v, 0, u); return okuHeight(p[0], p[2], OKU.level); };
  // 縦に張った長い板
  const n = hi ? 9 : 1;
  for (let i = 0; i < n; i++) {
    const a = -w + (2 * w * i) / n, c = -w + (2 * w * (i + 1)) / n, cut = 4.2 + 3 * hash2(i, 2, 162);
    for (const [v0, v1] of hi ? [[-0.5, cut], [cut + 0.012, L]] : [[-0.5, L]]) K.box((a + c) / 2, y - 0.03, (v0 + v1) / 2, (c - a) / 2 - (hi ? 0.008 : 0), 0.03, (v1 - v0) / 2, snow ? SNOW : hash2(i, Math.round(v0), 163) > 0.85 ? BOARD_N : BOARD, 0.88 + 0.22 * hash2(i, Math.round(v0 * 3), 164));
  }
  for (const s of [-1, 1]) K.beam([s * (w - 0.12), y - 0.15, -0.5], [s * (w - 0.12), y - 0.15, L], 0.09, 0.05, GREY_D, 0.8);
  for (let v = 1.6; v <= L; v += 2.95) { for (const s of [-1, 1]) K.log([s * (w - 0.2), bed(v, s * w) - 0.3, v], [s * (w - 0.2), y - 0.07, v], 0.07, 0.07, GREY_D, 6); if (hi) K.beam([-w, y - 0.2, v], [w, y - 0.2, v], 0.07, 0.05, GREY_D, 0.85); }
  // 先の屋根：細い柱 2 本と、反った黒い小屋根
  const t = L - 0.62;
  for (const s of [-1, 1]) K.beam([s * 0.52, y, t], [s * 0.52, y + 2.08, t], 0.05, 0.05, GREY, 1.05);
  K.curved([[t + 0.42, y + 1.98], [t + 0.18, y + 2.1], [t, y + 2.26], [t - 0.18, y + 2.1], [t - 0.42, y + 1.98]], 0.86, 0.07, 0.05, TIP, POST, snow);
  K.beam([-0.62, y + 1.94, t], [0.62, y + 1.94, t], 0.05, 0.04, GREY, 0.9);
  K.box(0, y + 0.34, t, 0.46, 0.2, 0.2, GREY_D, 1, true); // 賽銭箱
  if (hi) {
    K.beam([-0.8, y + 2.3, t], [0.8, y + 2.3, t], 0.045, 0.06, TIP, 1.1);
    for (const s of [-1, 1]) K.box(s * 0.44, y + 0.3, t, 0.05, 0.3, 0.16, GREY); // 台の足
    K.box(0, y + 0.62, t, 0.56, 0.03, 0.24, GREY, 1.05, true);
    for (let i = 0; i < 7; i++) K.box(-0.3 + i * 0.1, y + 0.56, t, 0.02, 0.02, 0.2, POST);
    K.beam([-0.5, y + 1.7, t], [0.5, y + 1.7, t], 0.03, 0.03, GREY);
    K.log([0, y + 1.9, t - 0.06], [0, y + 0.85, t - 0.08], 0.022, 0.03, WHITE, 6);
  }
  if (snow) return; // 冬は船を引き上げる（推定）
  for (const [j, q] of BOATS.at.entries()) boat(b, K, q.u, q.v, q.a, hi, j);
}

/** 御船：平らな舳先と艫の木の舟。中は赤、ふちは黒、床は明るい板（頭の飾りは付けない。例祭の日だけのもの） */
function boat(b: Buf, P0: ReturnType<typeof kit>, u: number, v: number, a: number, hi: boolean, seed: number) {
  const o = P0.P(v, 0, u), K = kit(b, o[0], o[2], PIER.az + (a * 180) / Math.PI, hi), hl = BOATS.len / 2, hw = BOATS.w / 2, y = OKU.level;
  // 断面：[前後の位置, 上の半幅, 底の半幅, ふちの高さ, 底の高さ]
  const S: [number, number, number, number, number][] = [[-1, 0.7, 0.52, 0.56, 0.02], [-0.55, 0.96, 0.72, 0.46, -0.1], [0, 1, 0.76, 0.43, -0.12], [0.5, 0.92, 0.66, 0.47, -0.1], [0.82, 0.72, 0.46, 0.56, -0.02], [1, 0.5, 0.3, 0.66, 0.12]];
  const p = (i: number, s: number, f: number, inset = 0): Q => { const [l, t, e, h, d] = S[i]; return [s * (hw * (e + (t - e) * f) - inset), y + d + (h - d) * f, l * hl]; };
  for (let i = 1; i < S.length; i++) for (const s of [-1, 1]) {
    K.quad(p(i - 1, s, 0), p(i - 1, s, 0.42), p(i, s, 0.42), p(i, s, 0), RIM, 1.3);
    K.quad(p(i - 1, s, 0.42), p(i - 1, s, 0.82), p(i, s, 0.82), p(i, s, 0.42), RED, 0.8);
    K.quad(p(i - 1, s, 0.82), p(i - 1, s, 1), p(i, s, 1), p(i, s, 0.82), RIM);
    K.quad(p(i - 1, s, 0.1, 0.05), p(i - 1, s, 1, 0.05), p(i, s, 1, 0.05), p(i, s, 0.1, 0.05), RED);
    if (hi) { K.beam(p(i - 1, s, 1, 0.02), p(i, s, 1, 0.02), 0.03, 0.045, RIM); K.beam(p(i - 1, s, 0.6, -0.012), p(i, s, 0.6, -0.012), 0.05, 0.012, OCHRE); }
  }
  for (const [i, s] of [[0, -1], [S.length - 1, 1]] as const) { K.quad(p(i, -1, 0), p(i, -1, 1), p(i, 1, 1), p(i, 1, 0), RIM, 1.2); K.beam(p(i, -1, 1), p(i, 1, 1), 0.035, 0.05, RIM); K.box(0, y + S[i][3] - 0.02, (S[i][0] - s * 0.05) * hl, hw * S[i][1] * 0.9, 0.025, 0.2, RIM, 1.2, true); }
  // 床板と、渡し木
  const m = hi ? 7 : 1;
  for (let i = 0; i < m; i++) { const u0 = -0.6 + (1.2 * i) / m, u1 = -0.6 + (1.2 * (i + 1)) / m - (hi ? 0.02 : 0), e = y + 0.06; K.quad([u0 * 0.78, e, -hl * 0.92], [u0, e, hl * 0.1], [u1, e, hl * 0.1], [u1 * 0.78, e, -hl * 0.92], BOARD_N, 0.94 + 0.16 * hash2(i, seed, 165)); K.quad([u0, e, hl * 0.1], [u0 * 0.45, e + 0.04, hl * 0.86], [u1 * 0.45, e + 0.04, hl * 0.86], [u1, e, hl * 0.1], BOARD_N, 0.94 + 0.16 * hash2(i, seed, 165)); }
  for (const l of [-0.42, 0.3]) K.beam([-hw * 0.92, y + 0.36, l * hl], [hw * 0.92, y + 0.36, l * hl], 0.035, 0.09, RED, 1.08);
}

export function buildOkumiya(b: Buf, t: Terrain, lod: 0 | 1, surf: Surf, px: number = OKU.x, pz: number = OKU.z) {
  const hi = lod === 1, snow = snowAt(t, 9130, 18885) > 0.3, { stone } = carpenter(b, hi), near = (x: number, z: number, r: number) => hi && Math.hypot(x - px, z - pz) < r;
  const M = t.marks;
  if (M?.okuTorii) torii(b, M.okuTorii, near(M.okuTorii.x, M.okuTorii.z, 120), snow, surf);
  const det = near(HAISHO.x, HAISHO.z, 90), K = kit(b, HAISHO.x, HAISHO.z, HAISHO.az, det);
  haisho(b, det, snow, surf);
  for (const s of [-1, 1]) { const p = K.P(s * 3.9, 0, 3.4); komainu(b, K, s * 3.9, 3.4, surf(p[0], p[2]), s, det); }
  pier(b, near(PIER.x, PIER.z, 110), snow);
  // 拝所の後ろの大木 2 本
  for (const [u, v, h, i] of [[-0.6, -7.2, 23, 1], [2.9, -5.6, 21, 2]] as const) { const p = K.P(u, 0, v); conifer(b, p[0], surf(p[0], p[2]), p[2], h, i * 77, snow, hi, 0.48); }

  // ---- 岩の小島：岩・コケ・低い木
  for (const [i, [x, z, r, n]] of ISLETS.entries()) {
    const d = near(x, z, 110), m = d ? Math.round(4 + r * 4) : 3, y = OKU.level;
    for (let k = 0; k < m; k++) {
      const a = (k / m) * 6.28 + hash2(i, k, 166), q = r * (0.55 + 0.5 * hash2(i, k, 167)), s = Math.min(0.75, 0.24 + r * 0.16 + 0.2 * hash2(i, k, 168));
      stone(x + Math.cos(a) * q, y + 0.02 + 0.1 * hash2(i, k, 169), z + Math.sin(a) * q, s, i * 40 + k, k % 3 ? ROCK : ROCK_D, 0.6);
    }
    if (n) {
      const i0 = b.pos.length / 3, c = b.v([x, y + 0.34 + r * 0.1, z], snow ? SNOW : MOSS, 1.1), e = d ? 9 : 5;
      for (let k = 0; k < e; k++) { const a = (k / e) * 6.28; b.v([x + Math.cos(a) * r * 0.86, y - 0.02, z + Math.sin(a) * r * 0.86], snow ? SNOW : MOSS, 0.8 + 0.3 * hash2(i, k, 170)); }
      for (let k = 0; k < e; k++) b.idx.push(c, i0 + 1 + ((k + 1) % e), i0 + 1 + k);
    }
    for (let k = 0; k < n; k++) { const a = hash2(i, k, 171) * 6.28 + k * 2.1, q = n > 1 ? r * 0.45 : r * 0.12; conifer(b, x + Math.cos(a) * q, y + 0.25, z + Math.sin(a) * q, 1.9 + 2.6 * hash2(i, k, 172) + r * 0.35, i * 9 + k, snow, d); }
    // 岸辺の低い草むら
    if (d && n && !snow) for (let k = 0; k < 5 + r * 3; k++) { const a = hash2(i, k, 173) * 6.28, q = r * 0.8 * hash2(i, k, 174); tuft(b, x + Math.cos(a) * q, y + 0.28, z + Math.sin(a) * q, 0.35 + 0.3 * hash2(i, k, 175), i * 50 + k, t); }
  }
  // ---- 流木と立ち枯れの木
  for (const [i, [x0, z0, x1, z1, r]] of LOGS.entries()) {
    const y = OKU.level + 0.05 + r, d = near(x0, z0, 100), P: V3[] = [0, 0.35, 0.7, 1].map((f) => [x0 + (x1 - x0) * f + 0.35 * Math.sin(f * 3 + i), y + 0.14 * Math.sin(f * 4 + i) + 0.1 * (i % 3), z0 + (z1 - z0) * f + 0.3 * Math.cos(f * 3 + i)]);
    b.tube(P, [r, r * 0.92, r * 0.75, r * 0.45], d ? 8 : 4, LOGC);
    if (d) for (let k = 0; k < 5; k++) { const f = 0.15 + 0.7 * hash2(i, k, 176), a = hash2(i, k, 177) * 6.28, l = 0.5 + 1.1 * hash2(i, k, 178), p: V3 = [x0 + (x1 - x0) * f, y, z0 + (z1 - z0) * f]; b.bar(p, [p[0] + Math.cos(a) * l * 0.8, y + l * 0.6, p[2] + Math.sin(a) * l * 0.8], 0.03, LOGC, 0.9); }
  }
  for (const [i, [x, z, h]] of OKU_DEAD.entries()) buildDeadTree(b, { x, z, h, r: 0.1 + 0.05 * hash2(i, 1, 179), lean: 0.03 + 0.1 * hash2(i, 2, 179), yaw: hash2(i, 3, 179) * 6.28, seed: i + 400 }, near(x, z, 120), { level: OKU.level, bed: okuHeight(x, z, OKU.level) });
  // 名札の柱（文字は入れない）：二之池のほとり
  for (const [x, z] of [[9066.4, 18864.6]] as const) { const y = surf(x, z); b.tube([[x, y - 0.3, z], [x, y + 2.3, z]], [0.13, 0.12], hi ? 8 : 5, GREY_D); }
  // ---- 岸の草と小石
  if (!hi || snow) return;
  const R = 44, Q = 0.95;
  for (let j = Math.floor((pz - R) / Q); j <= (pz + R) / Q; j++) for (let i = Math.floor((px - R) / Q); i <= (px + R) / Q; i++) {
    const x = (i + hash2(i, j, 180)) * Q, z = (j + hash2(i, j, 181)) * Q;
    if (!okuNear(x, z) || Math.hypot(x - px, z - pz) > R) continue;
    const d = okuDist(x, z), r = hash2(i, j, 182);
    if (d < -0.5 || d > 1.5 || okuNoPlant(x, z) && d > 0) continue;
    const [pu, pv] = pierUV(x, z);
    if (pu > -2 && pu < 11 && pv > -2 && pv < 6) continue; // 桟橋と御船のまわり
    if (r < 0.45) tuft(b, x, surf(x, z) - 0.03, z, 0.35 + 0.45 * hash2(i, j, 183), i * 31 + j, t);
    else if (r < 0.66) stone(x, surf(x, z), z, 0.1 + 0.26 * hash2(i, j, 184) ** 2, i * 17 + j, r < 0.55 ? ROCK : GRANITE, 0.6);
  }
}

const SEDGE = C(112, 134, 62), SEDGE_F = C(176, 146, 82);
/** スゲの株：細い葉を 6 枚 */
function tuft(b: Buf, x: number, y: number, z: number, h: number, seed: number, t: Terrain) {
  const turn = fallAt(t.season, y).turn, col = new THREE.Color().copy(SEDGE).lerp(SEDGE_F, turn);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * 6.28 + hash2(seed, k, 185), l = h * (0.7 + 0.5 * hash2(seed, k, 186)), dx = Math.cos(a), dz = Math.sin(a), w = 0.035;
    b.tri([x - dz * w, y, z + dx * w], [x + dz * w, y, z - dx * w], [x + dx * l * 0.55, y + l, z + dz * l * 0.55], col, 0.75 + 0.5 * hash2(seed, k, 187));
  }
}
