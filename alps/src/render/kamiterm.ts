// 上高地バスターミナルとビジターセンターの形：黒っぽい切妻の屋根、三角のガラスの妻、丸石の柱、×の手すりのベランダ、
// 柱だけのバス乗り場、駐車場の白線、石積みの植え込み。寸法は sim/kamiterm.ts。写真は形の参考だけで、店の名前や看板の字は写さない
import * as THREE from 'three';
import { BUS_POSTS, KAMI_FONT, KAMI_OWN, KAMI_PAVE, KERB, ROW_AZ, STALLS, VC_BEDS, offAz } from '../sim/kamiterm.ts';
import { snowAt, type HutBox, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { C, SNOW, kit, type Kit, type Q } from './kit.ts';
import type { Buf } from './landmarks.ts';

const ROOF = C(62, 60, 62), ROOF_WC = C(172, 174, 174), ROOF_VC = C(106, 98, 92), FASCIA = C(48, 40, 36), REDWOOD = C(98, 60, 47), PLASTER = C(226, 220, 204), STONE = C(140, 134, 126), DECK = C(168, 158, 144);
const HONEY = C(178, 104, 52), HONEY_D = C(146, 84, 44), GREYP = C(146, 146, 144), GREYW = C(176, 172, 164), POSTW = C(70, 50, 38), TIMBER = C(66, 48, 38), BOARD = C(142, 96, 73), CREAM = C(222, 208, 178), BRICK = C(158, 104, 84);
const LIGHT = C(196, 206, 212), SKYL = C(112, 146, 172), LINE = C(214, 214, 208), POSTBOX = C(188, 36, 30), LEAF = C(70, 110, 50), PLATE = C(206, 208, 200), BENCH = C(150, 122, 88);

type Surf = (x: number, z: number) => number;
type K2 = Kit & { hi: boolean };

/** 妻の壁：v の面に、左右の軒と棟の高さを結ぶ */
const gable = (K: K2, v: number, u0: number, y0e: number, ru: number, ry: number, u1: number, y1e: number, y0: number, col: THREE.Color, k = 1) => {
  K.quad([u0, y0, v], [u0, y0e, v], [ru, ry, v], [ru, y0, v], col, k);
  K.quad([ru, y0, v], [ru, ry, v], [u1, y1e, v], [u1, y0, v], col, k);
};
/** 屋根の面から立ち上がる三角のガラスの妻。side は軒の向き（u の符号）、f は屋根の高さ */
function glassGable(K: K2, side: number, uf: number, v: number, hw: number, hy: number, f: (u: number) => number, back: number, col: THREE.Color, frame: THREE.Color, snow: boolean) {
  const y0 = f(uf) + 0.02, top = snow ? SNOW : col, A: Q = [side * uf, hy, v], B: Q = [side * back, hy, v];
  for (const s of [-1, 1]) {
    const e: Q = [side * (uf + 0.35), y0 - 0.06, v + s * (hw + 0.5)], a: Q = [side * (uf + 0.35), hy + 0.12, v];
    K.tri(a, B, e, top, 0.95 + 0.05 * s);
    if (K.hi) K.beam(a, e, 0.13, 0.05, frame);
  }
  K.b.tri(K.P(side * uf, y0, v - hw), K.P(side * uf, y0, v + hw), K.P(...A), C(60, 74, 86), 1.05);
  if (!K.hi) return;
  // 桟：たてに 2 m ほどごと、よこに 2 本
  const g = (w: number) => y0 + (hy - y0) * (1 - Math.abs(w) / hw), o = side * (uf + 0.05), n = Math.round(hw / 0.95);
  for (let i = -n + 1; i < n; i++) { const w = (i / n) * hw; K.beam([o, y0, v + w], [o, g(w), v + w], 0.045, 0.05, frame); }
  for (const q of [0.33, 0.66]) { const w = hw * (1 - q), y = y0 + (hy - y0) * q; K.beam([o, y, v - w], [o, y, v + w], 0.05, 0.05, frame); }
  K.beam([o, y0, v - hw], [o, y0, v + hw], 0.09, 0.08, frame);
}
/** 窓を等間隔に並べる */
const windows = (K: K2, w: ReturnType<Kit['on']>, s0: number, s1: number, n: number, y0: number, y1: number, fill: number, frame: THREE.Color, panes = 2) => {
  for (let i = 0; i < n; i++) { const c = s0 + ((s1 - s0) * (i + 0.5)) / n, h = ((s1 - s0) / n) * fill * 0.5; K.glass(w, c - h, c + h, y0, y1, panes, frame); }
};
/** 押し縁の板壁 */
const battens = (K: K2, w: ReturnType<Kit['on']>, y0: number, y1: number, step: number, col: THREE.Color) => { if (K.hi) for (let s = step / 2; s < w.l; s += step) K.beam(w.at(s, y0), w.at(s, y1), 0.018, 0.024, col, 0.84); };

/** インフォメーションセンター（u は南、v は東） */
function info(K: K2, W: number, L: number, F: number, y0: number, surf: Surf, snow: boolean) {
  const up = F + 3, E = F + 5.6, R = F + 10.2, f = (u: number) => R - ((R - E) / W) * Math.abs(u);
  K.roof({ ru: 0, ry: R, ul: -W - 1.2, yl: f(W + 1.2), ur: W + 2, yr: f(W + 2), v0: -L - 1.5, v1: L + 1.2, col: ROOF, under: FASCIA, seam: 0.6, snow, th: 0.22 });
  // 北と東の壁：丸石の腰と赤茶の板、2 列の窓
  for (const [a, c, d, e] of [[-W, L, -W, -L], [W, L, -W, L]] as const) {
    K.wall(a, c, d, e, y0, E, REDWOOD, 0.95); K.cobble(a, c, d, e, y0, F + 0.8, STONE, 0.44, 3);
    const w = K.on(a, c, d, e, 0.06), n = a === d ? 9 : 5;
    windows(K, w, 0.8, w.l - 0.8, n, F + 1.1, F + 2.4, 0.5, FASCIA); windows(K, w, 0.8, w.l - 0.8, n, up + 0.7, up + 2, 0.5, FASCIA);
    battens(K, w, F + 0.8, E, 0.6, REDWOOD);
  }
  gable(K, L, -W, E, 0, R, W, E, E - 0.05, REDWOOD, 0.95);
  // 西の妻：白い壁に黒っぽい木組み、茶色の窓、×の手すりの小さなベランダ、下は丸石の柱
  gable(K, -L, -W, E, 0, R, W, E, up, PLASTER);
  K.wall(-W, -L + 0.5, W, -L + 0.5, y0, up, PLASTER, 0.86);
  for (const [i, u] of [-9, -4.6, 0, 4.6, 9].entries()) { K.stonePost(u, -L - 0.1, 0.6, 0.6, y0, F + 2, STONE, i * 11 + 1); K.beam([u, F + 2, -L - 0.1], [u, up, -L - 0.1], 0.16, 0.16, REDWOOD); }
  // 南：丸石の柱が並ぶ吹きさらしの通路。奥にガラスの戸、上の階は西の 3 分の 1 が白壁、残りは赤茶の板と大きな窓
  K.wall(W - 3.4, -L, W - 3.4, L, y0, up, PLASTER, 0.8);
  K.quad([W - 3.4, up, -L], [W - 3.4, up, L], [W, up, L], [W, up, -L], FASCIA, 0.9);
  K.box(W - 1.6, (F + y0) / 2 - 0.02, 0, 1.75, (F - y0) / 2, L, GREYP, 0.95); K.box(0, (F + y0) / 2 - 0.1, -L + 0.1, W - 0.1, (F - y0) / 2, 0.6, GREYP, 0.95);
  const cut = -L + 13;
  K.wall(W, -L, W, cut, up, E, PLASTER); K.wall(W, cut, W, L, up, E, REDWOOD, 1.05);
  for (let i = 0; i < 12; i++) {
    const v = -L + 0.7 + ((2 * L - 1.4) * i) / 11;
    K.stonePost(W - 0.62, v, 0.6, 0.6, y0, F + 2, STONE, i * 13 + 5);
    K.beam([W - 0.62, F + 2, v], [W - 0.62, up, v], 0.16, 0.16, REDWOOD, 1.1);
    if (K.hi) for (const s of [-1, 1]) if (Math.abs(v + s) < L) K.beam([W - 0.62, F + 2.15, v], [W - 0.62, up - 0.08, v + s * 0.85], 0.08, 0.08, REDWOOD, 1.1);
  }
  K.beam([W + 0.02, up, -L], [W + 0.02, up, L], 0.17, 0.1, REDWOOD, 1.15);
  const s = K.on(W, -L, W, L, 0.05), door = K.on(W - 3.4, -L, W - 3.4, L, 0.05);
  windows(K, s, 13.4, 2 * L - 0.6, 9, up + 0.5, up + 2.05, 0.78, FASCIA, 3); windows(K, s, 0.6, 12.8, 5, up + 0.7, up + 1.95, 0.5, REDWOOD, 2);
  windows(K, door, 1, 2 * L - 1, 9, F + 0.1, F + 2.3, 0.82, FASCIA, 4);
  glassGable(K, 1, W + 0.5, -L + 9.6, 5.4, R - 0.45, f, 0.95, ROOF, FASCIA, snow);
  // 南の屋根の中ほどを横に通る明るい筋（空中写真）
  if (!snow) K.box(W * 0.45, f(W * 0.45) + 0.12, 3, 0.05, 0.09, L - 4, LIGHT);
  if (!K.hi) return;
  const g = (u: number) => f(u) - 0.16, o = -L - 0.06;
  for (const u of [-9.8, -7, -4, 4, 7, 9.8]) K.beam([u, up, o], [u, g(u), o], 0.1, 0.1, TIMBER);
  for (const u of [-1.9, 1.9]) K.beam([u, up, o], [u, g(u), o], 0.1, 0.1, TIMBER);
  for (const y of [up + 0.05, E, E + 2.1]) { const m = Math.min(W, ((R - y) / (R - E)) * W) - 0.1; K.beam([-m, y, o], [m, y, o], 0.12, 0.08, TIMBER); }
  for (const t of [-1, 1]) { K.beam([t * 7, up + 0.1, o], [t * 9.7, E - 0.1, o], 0.08, 0.07, TIMBER); K.beam([t * 1.9, E + 0.1, o], [t * 4, E + 2, o], 0.08, 0.07, TIMBER); }
  const w = K.on(-W, -L, W, -L, 0.08), low = K.on(-W, -L + 0.5, W, -L + 0.5, 0.06);
  windows(K, low, 1.2, 2 * W - 1.2, 4, F + 0.9, F + 2.3, 0.5, REDWOOD, 3);
  for (const [u, y, h] of [[-5.5, up + 0.8, 1.25], [5.5, up + 0.8, 1.25], [-3, E + 0.5, 1.1], [3, E + 0.5, 1.1]] as const) K.glass(w, W + u - 0.7, W + u + 0.7, y, y + h, 2, REDWOOD);
  K.glass(w, W - 1.3, W + 1.3, up + 0.1, up + 2.1, 4, REDWOOD); K.glass(w, W - 0.7, W + 0.7, E + 2.3, E + 3.2, 2, REDWOOD);
  K.box(0, up - 0.02, -L - 0.85, 2.4, 0.07, 0.85, REDWOOD, 1.1, true);
  K.xrail(-2.35, -L - 1.65, 2.35, -L - 1.65, up + 0.05, 1, 1.2, REDWOOD); for (const u of [-2.35, 2.35]) K.xrail(u, -L - 0.05, u, -L - 1.65, up + 0.05, 1, 1.6, REDWOOD);
  // 軒下の持ち送り、前の赤れんがの段、灰色の板のデッキ、低い丸石の塀
  for (let v = -L + 1; v < L; v += 2.6) K.beam([W, E - 0.7, v], [W + 1.5, f(W + 1.5) - 0.24, v], 0.07, 0.07, REDWOOD, 1.1);
  for (const [i, v] of [[0, W + 0.3], [1, W + 0.65]] as const) K.box(v, F - 0.12 - i * 0.16, -3, 0.32, 0.12, 5, BRICK, 1 - i * 0.05);
  for (let i = 0; i < 9; i++) { const u = W + 4.6 + i * 0.27, p = K.P(u, 0, 9); K.box(u, surf(p[0], p[2]) + 0.16, 9, 0.125, 0.04, 6.8, DECK, 0.92 + 0.16 * hash2(i, 3, 190), true); }
  { const p = K.P(W + 5.7, 0, 9); K.box(W + 5.7, surf(p[0], p[2]) + 0.03, 9, 1.1, 0.12, 6.6, FASCIA); }
  K.cobble(W + 0.9, 10.2, W + 0.9, L - 0.6, y0, F + 0.65, STONE, 0.4, 91); K.cobble(W + 0.5, L - 0.6, W + 0.5, 10.2, y0, F + 0.65, STONE, 0.4, 92); K.box(W + 0.7, F + 0.68, (9.6 + L) / 2, 0.26, 0.05, (L - 10.8) / 2, STONE, 1.1);
}

/** 観光センター（u は南、v は東。広場は北） */
function kanko(K: K2, W: number, L: number, F: number, y0: number, snow: boolean) {
  const up = F + 3.3, E = F + 5.9, R = F + 10.4, f = (u: number) => R - ((R - E) / W) * Math.abs(u), B = 2;
  K.roof({ ru: 0, ry: R, ul: -W - B - 0.6, yl: f(W + B + 0.6), ur: W + 1.3, yr: f(W + 1.3), v0: -L - B, v1: L + B, col: ROOF, under: HONEY_D, seam: 0.6, snow, th: 0.24 });
  K.wall(W, -L, W, L, y0, up, GREYW, 0.95); K.wall(W, -L, W, L, up, E, HONEY, 0.92);
  K.wall(-W, L, -W, -L, y0, up, GREYW, 0.8); K.wall(-W, L, -W, -L, up, E, HONEY);
  for (const s of [-1, 1]) { K.wall(s * W, s * L, -s * W, s * L, y0, up, GREYW, 0.9); gable(K, s * L, -W, E, 0, R, W, E, up, HONEY, 0.96); }
  // 1 階：広場に向いたガラスの店先
  const n = K.on(-W, L, -W, -L, 0.05), s = K.on(W, -L, W, L, 0.05);
  windows(K, n, 0.6, 2 * L - 0.6, 9, F + 0.05, F + 2.7, 0.88, FASCIA, 4);
  windows(K, n, 0.8, 2 * L - 0.8, 10, up + 0.35, up + 2.1, 0.62, HONEY_D, 2);
  windows(K, s, 1, 2 * L - 1, 9, F + 1, F + 2.3, 0.5, FASCIA); windows(K, s, 1, 2 * L - 1, 9, up + 0.8, up + 2, 0.5, HONEY_D);
  // 2 階をめぐるベランダ（北・東・西）と灰色の柱
  K.box(-W - B / 2, up - 0.1, 0, B / 2, 0.1, L + B * 0.85, HONEY_D, 1, true);
  for (const q of [-1, 1]) K.box(0, up - 0.1, q * (L + B * 0.42), W, 0.1, B * 0.42, HONEY_D, 1, true);
  for (let i = 0; i <= 8; i++) { const v = -L + (2 * L * i) / 8; K.beam([-W - B + 0.25, y0, v], [-W - B + 0.25, up - 0.2, v], 0.19, 0.19, GREYP); if (K.hi || i % 2 === 0) K.beam([-W - B + 0.2, up, v], [-W - B + 0.2, f(W + B - 0.2) - 0.24, v], 0.1, 0.1, HONEY); }
  const e = L + B * 0.8;
  K.xrail(-W - B + 0.12, -e, -W - B + 0.12, e, up, 1.05, K.hi ? 1.25 : 5, HONEY);
  for (const q of [-1, 1]) K.xrail(-W - B + 0.12, q * e, W, q * e, up, 1.05, K.hi ? 1.25 : 5, HONEY);
  for (const q of [-1, 1]) for (const u of [-5.4, 0, 5.4]) K.beam([u, y0, q * e], [u, up - 0.2, q * e], 0.17, 0.17, GREYP);
  glassGable(K, -1, W + B, 7, 6.6, R - 0.4, f, 0.85, ROOF, HONEY_D, snow);
  if (!snow) K.box(-W * 0.5, f(W * 0.5) + 0.12, -6.5, 0.05, 0.09, L - 7.5, LIGHT, 0.8);
  if (!K.hi) return;
  battens(K, n, up, E, 0.55, HONEY);
  for (const q of [-1, 1]) {
    const w = q > 0 ? K.on(W, L, -W, L, 0.06) : K.on(-W, -L, W, -L, 0.06);
    windows(K, w, 2, 2 * W - 2, 4, up + 0.4, up + 2.1, 0.5, HONEY_D); windows(K, w, 6, 2 * W - 6, 2, E + 0.6, E + 2, 0.6, HONEY_D); windows(K, w, 1.5, 2 * W - 1.5, 4, F + 0.8, F + 2.3, 0.6, FASCIA);
    for (const u of [-8, -4, 0, 4, 8]) K.beam([u, up, q * (L + 0.08)], [u, f(u) - 0.2, q * (L + 0.08)], 0.09, 0.09, HONEY_D);
    K.beam([-W, E, q * (L + 0.08)], [W, E, q * (L + 0.08)], 0.11, 0.09, HONEY_D);
  }
  for (let v = -L; v <= L; v += 2.25) K.beam([-W, E - 0.9, v], [-W - B + 0.1, f(W + B - 0.1) - 0.28, v], 0.07, 0.07, HONEY_D);
  // 西の端の外階段：北から南へ上がる
  const v = -L - B - 0.6, N = 16;
  for (let i = 0; i < N; i++) K.box(-6.4 + (8.8 * (i + 0.5)) / N, F + ((up - F) * (i + 1)) / N - 0.05, v, 0.3, 0.04, 0.6, GREYP, 1, true);
  for (const q of [-0.62, 0.62]) { K.beam([-6.4, F - 0.1, v + q], [2.4, up - 0.1, v + q], 0.13, 0.04, HONEY_D); K.beam([-6.4, F + 0.95, v + q], [2.4, up + 0.95, v + q], 0.04, 0.04, HONEY); for (let i = 0; i <= 6; i++) { const h = i / 6; K.beam([-6.4 + 8.8 * h, F + (up - F) * h - 0.1, v + q], [-6.4 + 8.8 * h, F + (up - F) * h + 0.95, v + q], 0.035, 0.035, HONEY); } }
  K.box(3.2, up - 0.05, v, 0.85, 0.05, 0.62, HONEY_D, 1, true); for (const u of [2.5, 3.9]) K.beam([u, y0, v - 0.5], [u, up, v - 0.5], 0.09, 0.09, HONEY_D);
}

/** バス乗り場：太い木の柱と丸石の台の、壁のない切妻の屋根（u は駐車場の側、v は南） */
function busroof(K: K2, W: number, L: number, F: number, surf: Surf, snow: boolean) {
  const E = F + 2.8, R = F + 5.7, f = (u: number) => R - ((R - E) / 5.2) * Math.abs(u) * 0.84;
  K.roof({ ru: 0, ry: R, ul: -W - 0.9, yl: f(W + 0.9), ur: W + 0.9, yr: f(W + 0.9), v0: -L - 0.6, v1: L + 0.6, col: ROOF, under: TIMBER, seam: 0.6, snow, th: 0.2 });
  if (!snow) for (const s of [-1, 1]) K.quad([s * 0.06, f(0.06) + 0.06, -L + 0.8], [s * 0.06, f(0.06) + 0.06, L - 0.8], [s * 1.05, f(1.05) + 0.06, L - 0.8], [s * 1.05, f(1.05) + 0.06, -L + 0.8], SKYL);
  for (const [i, [u, v]] of BUS_POSTS.entries()) {
    const p = K.P(u, 0, v), g = Math.min(F - 0.2, surf(p[0], p[2])) - 0.3, t = f(u) - 0.3;
    K.stonePost(u, v, 0.4, 0.4, g, F + 0.75, STONE, i * 7 + 200);
    K.log([u, F + 0.7, v], [u, t, v], 0.2, 0.18, TIMBER);
    const s = Math.sign(u);
    for (const d of [-1, 1]) K.beam([u, t - 1.05, v], [u, t - 0.05, v + d * 1.15], 0.09, 0.09, TIMBER);
    K.beam([u, t - 1.05, v], [u - s * 1.25, f(u - s * 1.25) - 0.42, v], 0.09, 0.09, TIMBER);
  }
  for (const s of [-1, 1]) K.beam([s * 5.2, f(5.2) - 0.3, -L - 0.3], [s * 5.2, f(5.2) - 0.3, L + 0.3], 0.17, 0.14, TIMBER);
  for (const v of [-11, -3.7, 3.7, 11]) { K.beam([-5.2, f(5.2) - 0.3, v], [5.2, f(5.2) - 0.3, v], 0.16, 0.12, TIMBER); K.beam([0, f(5.2) - 0.3, v], [0, R - 0.25, v], 0.13, 0.13, TIMBER); if (K.hi) for (const s of [-1, 1]) K.beam([0, f(5.2) + 0.1, v], [s * 2.3, f(2.3) - 0.3, v], 0.08, 0.08, TIMBER); }
  K.beam([0, R - 0.3, -L - 0.4], [0, R - 0.3, L + 0.4], 0.15, 0.12, TIMBER);
  if (!K.hi) return;
  for (let v = -L; v <= L; v += 1.25) for (const s of [-1, 1]) K.beam([0, R - 0.24, v], [s * (W + 0.7), f(W + 0.7) - 0.24, v], 0.05, 0.05, TIMBER, 1.15);
  // ベンチと、乗り場の番号の板（字は入れない）
  for (const u of [-1.6, 1.6]) for (const v of [-7.4, 0, 7.4]) { K.box(u, F + 0.42, v, 0.21, 0.035, 1.7, BENCH, 1, true); K.box(u - Math.sign(u) * 0.25, F + 0.72, v, 0.03, 0.13, 1.7, BENCH, 0.95, true); for (const d of [-1.3, 1.3]) K.box(u, F + 0.18, v + d, 0.18, 0.22, 0.05, TIMBER); }
  for (const v of [-7.4, 7.4]) { K.box(W - 0.2, F + 2.2, v, 0.04, 0.27, 0.42, PLATE, 1, true); for (const d of [-0.3, 0.3]) K.beam([W - 0.2, F + 2.4, v + d], [W - 0.2, f(W) - 0.2, v + d], 0.015, 0.015, TIMBER); }
}

/** お手洗い：丸石の腰と赤茶の板、明かり取りの高い窓。入口は u の側に 2 つ */
function toilet(K: K2, W: number, L: number, F: number, y0: number, h: number, roof: THREE.Color, snow: boolean) {
  const E = F + h, R = E + W * 0.42;
  K.roof({ ru: 0, ry: R, ul: -W - 0.9, yl: E - 0.36, ur: W + 1.2, yr: E - 0.48, v0: -L - 0.8, v1: L + 0.8, col: roof, under: FASCIA, seam: 0.5, snow });
  for (const s of [-1, 1]) {
    K.wall(s * W, -s * L, s * W, s * L, y0, E, BOARD); K.wall(s * W, s * L, -s * W, s * L, y0, E, BOARD, 0.94); gable(K, s * L, -W, E, 0, R - 0.05, W, E, E - 0.02, BOARD, 0.98);
    K.cobble(s * W, -s * L, s * W, s * L, y0, F + 0.7, STONE, 0.4, 8 + s); K.cobble(s * W, s * L, -s * W, s * L, y0, F + 0.7, STONE, 0.4, 11 + s);
  }
  const e = K.on(W, -L, W, L, 0.07), w = K.on(-W, L, -W, -L, 0.07);
  windows(K, w, 0.6, 2 * L - 0.6, Math.round(L / 1.1), E - 0.75, E - 0.2, 0.7, FASCIA);
  for (const c of [0.42, 1.58]) { const s0 = c * L - 0.75; K.quad(e.at(s0, F - 0.25, 0.07), e.at(s0, F + 2.15, 0.07), e.at(s0 + 1.5, F + 2.15, 0.07), e.at(s0 + 1.5, F - 0.25, 0.07), C(30, 28, 28)); if (K.hi) for (const d of [0, 1.5]) K.beam(e.at(s0 + d, F - 0.25, 0.04), e.at(s0 + d, F + 2.2, 0.04), 0.07, 0.09, TIMBER); }
  battens(K, e, F + 0.7, E, 0.5, BOARD); battens(K, w, F + 0.7, E, 0.5, BOARD);
}

/** 郵便局：焦げ茶の山小屋ふう。南の妻が正面（v が南） */
function post(K: K2, W: number, L: number, F: number, y0: number, snow: boolean) {
  const E = F + 3.2, R = F + 7.7, f = (u: number) => R - ((R - E) / W) * Math.abs(u);
  K.roof({ ru: 0, ry: R, ul: -W - 1, yl: f(W + 1), ur: W + 1, yr: f(W + 1), v0: -L - 0.9, v1: L + 1.7, col: ROOF, under: POSTW, seam: 0.55, snow, th: 0.2 });
  for (const s of [-1, 1]) { K.wall(s * W, -s * L, s * W, s * L, y0, E, POSTW, 1.1); gable(K, s * L, -W, E, 0, R, W, E, y0, POSTW, 1.15); }
  K.cobble(W, L, -W, L, y0, F + 0.8, STONE, 0.42, 31); K.cobble(W, -L, W, L, y0, F + 0.8, STONE, 0.42, 32); K.cobble(-W, L, -W, -L, y0, F + 0.8, STONE, 0.42, 33); K.cobble(-W, -L, W, -L, y0, F + 0.8, STONE, 0.42, 34);
  const s = K.on(W, L, -W, L, 0.07);
  K.glass(s, W - 1.1, W + 1.1, F + 0.02, F + 2.15, 4, HONEY_D); for (const c of [2.4, 2 * W - 2.4]) K.glass(s, c - 1, c + 1, F + 1.1, F + 2.3, 3, HONEY_D);
  K.glass(s, W - 1, W + 1, F + 3.1, F + 4.9, 3, HONEY_D); for (const c of [W - 3, W + 3]) K.glass(s, c - 0.55, c + 0.55, F + 3.5, F + 4.7, 2, HONEY_D);
  for (const [a, c, n] of [[K.on(W, -L, W, L, 0.07), 2 * L, 3], [K.on(-W, L, -W, -L, 0.07), 2 * L, 3]] as const) windows(K, a, 0.8, c - 0.8, n, F + 1.2, F + 2.4, 0.45, HONEY_D);
  if (!K.hi) return;
  battens(K, s, F + 0.8, E, 0.5, POSTW);
  K.box(0, F + 2.95, L + 0.65, 2.6, 0.06, 0.65, HONEY_D, 1, true); K.xrail(-2.55, L + 1.25, 2.55, L + 1.25, F + 3, 0.95, 1.3, HONEY_D); for (const u of [-2.55, 2.55]) { K.xrail(u, L, u, L + 1.25, F + 3, 0.95, 1.3, HONEY_D); K.beam([u, F + 1.9, L + 0.05], [u, F + 2.9, L + 1.1], 0.07, 0.07, POSTW, 1.2); }
  K.box(0, F - 0.1, L + 0.7, 1.7, 0.12, 0.7, STONE, 1.05);
  // 赤いポスト
  K.beam([3.5, y0, L + 1], [3.5, F + 0.75, L + 1], 0.06, 0.06, GREYP); K.box(3.5, F + 1.08, L + 1, 0.25, 0.36, 0.22, POSTBOX, 1, true); K.box(3.5, F + 1.28, L + 1.225, 0.17, 0.02, 0.006, C(30, 28, 28));
}

/** 丸太の柱・梁と筋かい、下は赤茶の横板、上は塗り壁：ビジターセンターの壁 1 面 */
function vcWall(K: K2, u0: number, v0: number, u1: number, v1: number, F: number, y0: number, E: number, bays: number, win: (i: number) => boolean, seed: number) {
  const w = K.on(u0, v0, u1, v1, 0), mid = F + 1.95, step = w.l / bays, o = K.on(u0, v0, u1, v1, 0.06), hi = E - F > 4;
  K.wall(u0, v0, u1, v1, y0, mid, BOARD, 1); K.wall(u0, v0, u1, v1, mid, E, CREAM, 1);
  K.cobble(u0, v0, u1, v1, y0, F + 0.95, STONE, 0.46, seed);
  for (let i = 0; i < bays; i++) if (win(i)) { K.glass(o, i * step + step * 0.16, (i + 1) * step - step * 0.16, F + 1.05, Math.min(E - 0.35, F + 2.5), 3, TIMBER); if (hi) K.glass(o, i * step + step * 0.24, (i + 1) * step - step * 0.24, F + 3.5, F + 4.6, 2, TIMBER); }
  if (!K.hi) return;
  for (let y = F + 1.05; y < mid; y += 0.2) K.beam(w.at(0, y), w.at(w.l, y), 0.012, 0.02, BOARD, 0.8); // 横板の重なり
  for (let i = 0; i <= bays; i++) K.log(w.at(i * step, y0), w.at(i * step, E), 0.17, 0.16, TIMBER, 7);
  for (const y of hi ? [F + 2.95, E - 0.1] : [E - 0.1]) K.log(w.at(0, y), w.at(w.l, y), 0.15, 0.15, TIMBER, 7);
  if (hi) for (let i = 0; i < bays; i++) if (!win(i)) { K.beam(o.at(i * step + 0.1, F + 3.05), o.at((i + 1) * step - 0.1, E - 0.2), 0.07, 0.05, TIMBER); }
}
/** 屋根の棟に沿った明かり取りの帯 */
const strip = (K: K2, ru: number, f: (u: number) => number, v0: number, v1: number, w = 1.75) => { for (const s of [-1, 1]) K.quad([ru + s * 0.04, f(ru) + 0.07, v0], [ru + s * 0.04, f(ru) + 0.07, v1], [ru + s * w, f(ru + s * w) + 0.07, v1], [ru + s * w, f(ru + s * w) + 0.07, v0], LIGHT); };

/** ビジターセンター：西の棟（u は南東、v は東北東）。屋根の軒は −9.7…9.7、棟は 2.3 */
function vcw(K: K2, L: number, F: number, y0: number, snow: boolean) {
  const g = F - 0.5, E = g + 5.2, R = g + 9.5, ru = 2.3, f = (u: number) => u < ru ? R - ((R - E) / 12) * (ru - u) : R - ((R - E) / 7.4) * (u - ru), a = -8.7, c = 8.7;
  K.roof({ ru, ry: R, ul: -9.9, yl: f(-9.9), ur: 9.8, yr: f(9.8), v0: -L - 1.5, v1: L + 0.6, col: ROOF_VC, under: TIMBER, seam: 0.55, snow, th: 0.24 });
  vcWall(K, a, L, a, -L, F, y0, f(a), 5, (i) => i !== 0, 41); vcWall(K, c, -L, c, L, F, y0, f(c), 6, (i) => i % 2 === 1, 42);
  vcWall(K, a, -L, c, -L, F, y0, F + 4.6, 5, (i) => i > 0 && i < 4, 43); vcWall(K, c, L, a, L, F, y0, F + 4.6, 5, () => false, 44);
  for (const s of [-1, 1]) gable(K, s * L, a, f(a), ru, R - 0.05, c, f(c), F + 4.5, CREAM);
  if (!snow) strip(K, ru, f, -8.3, 8.7);
  // 北西の屋根の小さな三角の窓
  const B = (u: number) => f(-u);
  glassGable(K, -1, 8.4, -1.5, 2.6, f(-8.4) + 2.4, B, -(ru - (R - (f(-8.4) + 2.4)) * (12 / (R - E))), ROOF_VC, TIMBER, snow);
  if (!K.hi) return;
  // 西の妻の木組み
  const o = -L - 0.1;
  for (const u of [-5.2, -1.7, ru, 5.6]) K.log([u, F + 4.55, o], [u, f(u) - 0.3, o], 0.14, 0.13, TIMBER, 7);
  K.log([a, F + 4.55, o], [c, F + 4.55, o], 0.17, 0.17, TIMBER, 7); for (const s of [-1, 1]) K.beam([ru, R - 1.2, o], [ru + s * 2.6, F + 4.7, o], 0.09, 0.07, TIMBER);
  const w = K.on(a, -L, c, -L, 0.08); for (const u of [0.3, 4]) K.glass(w, u - 0.8 - a, u + 0.8 - a, F + 5, F + 6.3, 2, TIMBER);
  // 妻の前の、丸太の手すりのテラス
  const T = -L - 2.5; K.box(-1, F - 0.16, -L - 1.25, 6.6, 0.09, 1.25, DECK, 1, true);
  for (let i = 0; i <= 6; i++) { const u = -7.5 + (13 * i) / 6; K.log([u, y0, T], [u, F + 0.95, T], 0.11, 0.11, TIMBER, 7); }
  for (const h of [0.45, 0.88]) { K.log([-7.6, F + h, T], [5.6, F + h, T], 0.075, 0.075, TIMBER, 6); for (const u of [-7.5, 5.5]) K.log([u, F + h, T], [u, F + h, -L], 0.075, 0.075, TIMBER, 6); }
}
/** 東の棟：北西の軒を深く出した縁側。屋根の軒は −15.3…12.6、棟は −1.1 */
function vce(K: K2, L: number, F: number, y0: number, surf: Surf, snow: boolean) {
  const g = F - 0.5, E = g + 3.35, R = g + 7.6, ru = -1.1, f = (u: number) => u < ru ? R - ((R - E) / 14.2) * (ru - u) : R - ((R - E) / 13.7) * (u - ru), a = -11.8, c = 11.8;
  K.roof({ ru, ry: R, ul: -15.4, yl: f(-15.4), ur: 12.8, yr: f(12.8), v0: -L - 0.6, v1: L + 0.8, col: ROOF_VC, under: TIMBER, seam: 0.55, snow, th: 0.24 });
  vcWall(K, a, L, a, -L, F, F - 0.2, f(a) - 0.2, 6, () => true, 51); vcWall(K, c, -L, c, L, F, y0, f(c), 6, (i) => i % 2 === 0, 52);
  const e = Math.min(f(a), f(c));
  vcWall(K, c, L, a, L, F, y0, e, 6, (i) => i % 2 === 0, 53); vcWall(K, a, -L, c, -L, F, y0, e, 6, () => false, 54);
  for (const s of [-1, 1]) gable(K, s * L, a, f(a), ru, R - 0.05, c, f(c), e - 0.05, CREAM);
  if (!snow) strip(K, ru, f, -7.8, 9.2);
  // 縁側：床と丸太の柱、長いベンチ、5 段の石段
  K.box(-13.3, F - 0.12, 0.6, 1.5, 0.1, L - 0.8, DECK, 1, true);
  for (let i = 0; i <= 5; i++) { const v = -L + 1.5 + ((2 * L - 1.8) * i) / 5, p = K.P(-14.6, 0, v); K.log([-14.6, surf(p[0], p[2]) - 0.3, v], [-14.6, f(-14.6) - 0.22, v], 0.17, 0.16, TIMBER); }
  K.log([-14.6, f(-14.6) - 0.3, -L], [-14.6, f(-14.6) - 0.3, L + 0.4], 0.16, 0.16, TIMBER);
  if (!K.hi) return;
  for (let v = -L + 0.4; v <= L; v += 1.3) K.beam([a, f(a) - 0.34, v], [-15.2, f(-15.2) - 0.3, v], 0.06, 0.06, TIMBER, 1.1);
  K.log([-12.35, F + 0.4, 1.6], [-12.35, F + 0.4, 8.6], 0.2, 0.2, BENCH, 8); for (const v of [2.4, 7.8]) K.log([-12.35, F - 0.05, v], [-12.35, F + 0.25, v], 0.16, 0.16, TIMBER, 7);
  const p = K.P(-16.4, 0, -3.4), gy = surf(p[0], p[2]), n = Math.max(3, Math.min(5, Math.round((F - gy) / 0.17)));
  for (let i = 0; i < n; i++) K.box(-15 - 0.34 * i, F - 0.06 - ((F - gy) * (i + 0.5)) / n, -3.4, 0.24, (F - gy) / n / 2 + 0.05, 2.1, STONE, 0.95 + 0.1 * hash2(i, 5, 191));
  // 入口（西の棟との内側の角）：ガラスの戸と、丸太の柱の小さな庇
  const d = K.on(a, -L, c, -L, 0.1); K.glass(d, 0.6, 3.6, F + 0.02, F + 2.25, 5, TIMBER);
}

/** 地図の外形を使う棟 */
export function buildKamiHouse(b: Buf, hb: HutBox, hi: boolean, snow: boolean, surf: Surf) {
  const K: K2 = Object.assign(kit(b, hb.x, hb.z, 180 - (hb.rot * 180) / Math.PI, hi), { hi }), W = hb.hw, L = hb.hd, F = hb.floor, y0 = hb.y - 0.6;
  if (hb.own === 'info') info(K, W, L, F, y0, surf, snow);
  else if (hb.own === 'kanko') kanko(K, W, L, F, y0, snow);
  else if (hb.own === 'busroof') busroof(K, W, L, F, surf, snow);
  else if (hb.own === 'termwc') toilet(K, W, L, F, y0, 2.9, ROOF_WC, snow);
  else if (hb.own === 'vcwc') toilet(K, W, L, F, y0, 2.7, ROOF_VC, snow);
  else if (hb.own === 'post') post(K, W, L, F, y0, snow);
  else if (hb.own === 'vcw') vcw(K, L, F, y0, snow);
  else if (hb.own === 'vce') vce(K, L, F, y0, surf, snow);
}

/** 駐車場の縁石、石積みの丸い植え込み、ビジターセンターの前の植え込み */
export function buildKamiGround(b: Buf, t: Terrain, surf: Surf, vis: (p: { x: number; z: number }, r?: number) => boolean) {
  const snow = snowAt(t, 6543, 19668) > 0.3;
  if (!snow) for (let k = 1; k < KERB.length; k++) {
    const p = KERB[k - 1], q = KERB[k], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.round(l / 3), K = kit(b, 0, 0, 0, true);
    for (let i = 0; i < n; i++) {
      const [c, d] = [i / n, (i + 1) / n].map((f) => { const x = p[0] + (q[0] - p[0]) * f, z = p[1] + (q[1] - p[1]) * f; return [x, surf(x, z) + 0.05, -z] as Q; });
      if (vis({ x: c[0], z: -c[2] }, 130)) K.beam(c, d, 0.09, 0.08, GREYW, 0.9);
    }
  }
  const ring = (x: number, z: number, a: number, c: number, az: number, h: number, seed: number, near: boolean) => {
    const K = kit(b, x, z, az, near), n = 14, y = surf(x, z), P = (i: number, k = 1): [number, number] => [Math.cos((i / n) * Math.PI * 2) * a * k, Math.sin((i / n) * Math.PI * 2) * c * k];
    for (let i = 0; i < n; i++) {
      const p = P(i), q = P(i + 1), r = P(i, 0.82), s = P(i + 1, 0.82);
      K.cobble(p[0], p[1], q[0], q[1], y - 0.3, y + h, STONE, 0.34, seed + i);
      K.quad([p[0], y + h, p[1]], [r[0], y + h, r[1]], [s[0], y + h, s[1]], [q[0], y + h, q[1]], snow ? SNOW : STONE, 1.08);
      K.tri([r[0], y + h - 0.03, r[1]], [0, y + h + 0.05, 0], [s[0], y + h - 0.03, s[1]], snow ? SNOW : LEAF, 0.8);
    }
    // 低い木：葉のかたまり
    for (let i = 0; i < Math.round(a * c * (near ? 1.6 : 0.6)) + 5; i++) {
      const f = hash2(i, seed, 192) * 6.28, k = 0.62 * Math.sqrt(hash2(i, seed, 193)), o = K.P(Math.cos(f) * a * k, y + h + 0.2, Math.sin(f) * c * k), s = 0.42 + 0.35 * hash2(i, seed, 194), i0 = b.pos.length / 3, col = snow ? SNOW : LEAF, m = 7;
      const top = b.v([o[0], o[1] + s * 1.1, o[2]], col, 1.15);
      for (const [e, w] of [[0.55, 0.9], [-0.35, 1]] as const) for (let j = 0; j < m; j++) { const g = (j / m) * 6.28 + e, r = s * w * (0.85 + 0.3 * hash2(j + i * 9, seed, 195)); b.v([o[0] + Math.cos(g) * r, o[1] + s * e, o[2] + Math.sin(g) * r], col, 0.75 + 0.3 * e + 0.15 * hash2(i, j, 196)); }
      for (let j = 0; j < m; j++) { const j1 = (j + 1) % m, A = i0 + 1, B = i0 + 1 + m; b.idx.push(top, A + j1, A + j, A + j, A + j1, B + j, A + j1, B + j1, B + j); }
    }
  };
  if (vis(KAMI_FONT, 160)) ring(KAMI_FONT.x, KAMI_FONT.z, KAMI_FONT.r, KAMI_FONT.r, ROW_AZ, 0.62, 300, true);
  for (const [i, q] of VC_BEDS.entries()) if (vis(q, 160)) ring(q.x, q.z, q.a, q.b, q.az, 0.32, 330 + i * 20, true);
}
/** 地面にぴったり重ねる面の頂点（landmarks.ts の舗装と同じ入れ物） */
export interface Overlay { pos: number[]; nor: number[]; col: number[]; idx: number[] }
const cutBy = (P: [number, number][], ax: 0 | 1, v: number, s: 1 | -1) => {
  const out: [number, number][] = [];
  for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length], dp = (p[ax] - v) * s, dq = (q[ax] - v) * s;
    if (dp >= 0) out.push(p);
    if (dp >= 0 !== dq >= 0) { const f = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); }
  }
  return out;
};
/** 升目を斜めの線で 2 つに分ける。d = 1 は (0,1)-(1,0)、-1 は (0,0)-(1,1) の線 */
const cutLine = (P: [number, number][], x0: number, z0: number, g: number, d: 1 | -1, s: 1 | -1) => {
  const f = (p: [number, number]) => s * (d > 0 ? (p[0] - x0) + (p[1] - z0) - g : (p[0] - x0) - (p[1] - z0)), out: [number, number][] = [];
  for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length], a = f(p), b = f(q);
    if (a >= 0) out.push(p);
    if (a > 1e-9 && b < -1e-9 || a < -1e-9 && b > 1e-9) { const k = a / (a - b); out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); }
  }
  return out;
};
/** 舗装の面を切り分けたもの。形は変わらないので 1 度だけ作り、高さだけを足もとの地面に合わせて入れ直す */
interface Piece { /** 頂点の番号 */ v: number[]; tri: number[]; x: number; z: number; h: number; c: THREE.Color; k: number[]; /** 近くで見せる、目地の内側の敷石（4 隅の番号と寄せる割合） */ inner?: { col: THREE.Color; k: number; g: number } }
let shapes: { X: number[]; Z: number[]; list: Piece[] } | null = null;
function pave() {
  const X: number[] = [], Z: number[] = [], list: Piece[] = [], seen = new Map<number, number>();
  const id = (x: number, z: number) => { const key = Math.round((x - 6400) * 50) * 40000 + Math.round((z - 19200) * 50); let i = seen.get(key); if (i === undefined) { i = X.length; X.push(x); Z.push(z); seen.set(key, i); } return i; };
  const put = (P: [number, number][], h: number, c: THREE.Color, k: (x: number, z: number) => number, inner?: Piece['inner']) => {
    const T = P.length === 3 ? [[0, 1, 2]] : P.length === 4 ? [[0, 1, 2], [0, 2, 3]] : THREE.ShapeUtils.triangulateShape(P.map((p) => new THREE.Vector2(p[0], p[1])), []), tri: number[] = [];
    for (const [i, j, l] of T) { const [p, q, r] = [P[i], P[j], P[l]], up = (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]) > 0; tri.push(i, up ? j : l, up ? l : j); }
    list.push({ v: P.map((p) => id(p[0], p[1])), tri, x: P.reduce((s, p) => s + p[0], 0) / P.length, z: P.reduce((s, p) => s + p[1], 0) / P.length, h, c, k: P.map((p) => k(p[0], p[1])), inner });
  };
  for (const [i, q] of KAMI_PAVE.entries()) {
    const col = C(...q.c);
    if (!q.j) {
      // 目地のない駐車場：足もとの地面と同じ 1.5 m の三角に合わせて切る（地面が透けて出ない）
      const g = 1.5, X = q.p.map((p) => p[0]), Z = q.p.map((p) => p[1]), mott = (x: number, z: number) => 0.96 + 0.05 * Math.sin(x * 0.31 + z * 0.17) + 0.04 * Math.sin(z * 0.53 - x * 0.23);
      for (let j = Math.floor(Math.min(...Z) / g); j * g < Math.max(...Z); j++) {
        const row = cutBy(cutBy(q.p, 1, j * g, 1), 1, (j + 1) * g, -1);
        if (row.length < 3) continue;
        for (let e = Math.floor(Math.min(...X) / g); e * g < Math.max(...X); e++) {
          const P = cutBy(cutBy(row, 0, e * g, 1), 0, (e + 1) * g, -1), odd = (Math.floor(e / 2) + Math.floor(j / 2)) & 1;
          if (P.length > 2) for (const s of [1, -1] as const) { const T = cutLine(P, e * g, j * g, g, odd ? 1 : -1, s); if (T.length > 2) put(T, 0.014, col, mott); }
        }
      }
    } else {
      const a = (q.az * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a), [ox, oz] = q.p[0], st = q.st, joint = C(...q.j);
      const L = q.p.map(([x, z]): [number, number] => [(x - ox) * cs + (z - oz) * sn, (x - ox) * sn - (z - oz) * cs]), W = ([u, v]: [number, number]): [number, number] => [ox + u * cs + v * sn, oz + u * sn - v * cs];
      const u0 = Math.min(...L.map((p) => p[0])), u1 = Math.max(...L.map((p) => p[0])), v0 = Math.min(...L.map((p) => p[1])), v1 = Math.max(...L.map((p) => p[1]));
      for (let r = 0, u = u0; u < u1; u += st, r++) {
        const row = cutBy(cutBy(L, 0, u, 1), 0, u + st, -1);
        if (row.length < 3) continue;
        // 1 列おきに半分ずらす
        for (let c = 0, v = v0 - (r & 1 ? st / 2 : 0); v < v1; v += st, c++) {
          const P = cutBy(cutBy(row, 1, v, 1), 1, v + st, -1);
          if (P.length < 3) continue;
          let ar = 0;
          for (let k = 0; k < P.length; k++) { const e = P[k], f = P[(k + 1) % P.length]; ar += e[0] * f[1] - f[0] * e[1]; }
          if (Math.abs(ar) < 0.02) continue;
          const t = 0.88 + 0.22 * hash2(r, c, 210 + i);
          if (Math.abs(ar) > st * st * 1.998) put([[u, v], [u + st, v], [u + st, v + st], [u, v + st]].map((p) => W(p as [number, number])), 0.026, joint, () => 1, { col, k: t, g: 0.03 / st });
          else put(P.map(W), 0.026, col, () => t * 0.98);
        }
      }
    }
    if (i) continue;
    // 駐車場の白線
    for (const [r, S] of STALLS.entries()) {
      const at = (x: number, y: number) => offAz(S.x, S.z, ROW_AZ, x, y), n = Math.round(S.len / 3.2), h = S.d / 2;
      const seg = (p: [number, number], e: [number, number]) => {
        const l = Math.hypot(e[0] - p[0], e[1] - p[1]), n1 = Math.ceil(l / 1.5), nx = (-(e[1] - p[1]) / l) * 0.075, nz = ((e[0] - p[0]) / l) * 0.075;
        for (let k = 0; k < n1; k++) { const [c, d] = [k / n1, (k + 1) / n1].map((f) => [p[0] + (e[0] - p[0]) * f, p[1] + (e[1] - p[1]) * f]); put([[c[0] + nx, c[1] + nz], [c[0] - nx, c[1] - nz], [d[0] - nx, d[1] - nz], [d[0] + nx, d[1] + nz]], 0.03, LINE, () => 1); }
      };
      for (let k = 0; k <= n; k++) { const v = -S.len / 2 + (S.len * k) / n; seg(at(-h, v), at(h, v)); }
      if (r !== 1) seg(at(h, -S.len / 2), at(h, S.len / 2)); else seg(at(-h, -S.len / 2), at(-h, S.len / 2));
    }
  }
  return { X, Z, list };
}
/** 舗装：敷石を 1 枚ずつ、形のふちで切って並べる。駐車場は白線も */
export function buildKamiPave(o: Overlay, surf: Surf, inNear: (x: number, z: number, m?: number) => boolean, D: (p: { x: number; z: number }) => number) {
  if (D({ x: 6510, z: 19670 }) > 420 && D({ x: 6877, z: 19288 }) > 340) return;
  const { X, Z, list } = (shapes ??= pave()), H = new Float32Array(X.length).fill(NaN);
  for (const q of list) {
    if (!inNear(q.x, q.z, 2)) continue;
    const b = o.pos.length / 3, n = q.v.length, near = q.inner && D(q) < 70, c = q.inner && !near ? q.inner.col : q.c, y: number[] = [];
    for (let i = 0; i < n; i++) {
      const v = q.v[i], m = q.inner && !near ? q.inner.k * 0.97 : q.k[i];
      if (Number.isNaN(H[v])) H[v] = surf(X[v], Z[v]);
      y.push(H[v]);
      o.pos.push(X[v], H[v] + q.h, Z[v]); o.nor.push(0, 1, 0); o.col.push(c.r * m, c.g * m, c.b * m, 1);
    }
    for (const i of q.tri) o.idx.push(b + i);
    if (!near) continue;
    // 目地の内側：4 隅を、向かいの隅のほうへ少し寄せる
    const { col, k, g } = q.inner!;
    for (let i = 0; i < 4; i++) { const v = q.v[i], w = q.v[(i + 2) % 4]; o.pos.push(X[v] + (X[w] - X[v]) * g, y[i] + (y[(i + 2) % 4] - y[i]) * g + q.h + 0.002, Z[v] + (Z[w] - Z[v]) * g); o.nor.push(0, 1, 0); o.col.push(col.r * k, col.g * k, col.b * k, 1); }
    for (const i of q.tri) o.idx.push(b + 4 + i);
  }
}
export const KAMI_NAMES = new Set(KAMI_OWN.map((q) => q.own));
