// 一ノ沢登山口の見た目：石垣の上の木の平屋（登山相談所）、石積みのお手洗い、山の神（鳥居と祠と大木）、水場、砂防の堰堤、停まっている車。
// 形は登山の記録の写真を見て作った。寸法・色の細かい値は推定。看板の文字は写さない
import * as THREE from 'three';
import { DAM, type Ichi } from '../sim/ichi.ts';
import { heightBase, type HutBox, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import type { Buf, V3 } from './landmarks.ts';

type Surf = (x: number, z: number) => number;
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const BOARD = C(152, 108, 72), BOARD_D = C(120, 78, 50), DOOR = C(188, 104, 52), POST = C(92, 66, 48), DARK = C(56, 46, 40), LOG = C(74, 58, 46);
const SOIL = C(150, 134, 110), METAL = C(120, 116, 112), PANEL = C(176, 188, 194), SEAM = C(92, 92, 92), STONE = C(152, 146, 134), STONE_D = C(112, 108, 100), SNOW = C(232, 236, 244), GLASS = C(58, 70, 82), GLOW = C(238, 232, 214);
const GRAY_WOOD = C(172, 164, 148), BARK = C(134, 124, 108), MOSS = C(92, 104, 58), CONC = C(168, 166, 158), CONC_D = C(134, 132, 124), WATER = C(196, 212, 216), STEEL = C(150, 154, 158);

/** 建物の座標：u は横、v は長い向き（登る向き） */
const frame = (hb: HutBox) => { const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot); return (u: number, y: number, v: number): V3 => [hb.x + u * cs + v * sn, y, hb.z - u * sn + v * cs]; };
const wall = (b: Buf, P: ReturnType<typeof frame>, w: number, l: number, y0: number, y1: number, col: THREE.Color, k = 1) => {
  const q = [[-w, -l], [w, -l], [w, l], [-w, l]] as const;
  q.forEach(([u, v], i) => { const [p, r] = q[(i + 1) % 4]; b.quad(P(u, y0, v), P(u, y1, v), P(p, y1, r), P(p, y0, r), col, k * (i % 2 ? 0.94 : 1)); });
};
/** 石積み：大きさのまちまちな石を、面に沿って並べる。a・c は上の端。h は高さ、または地面の高さを返す関数 */
function stones(b: Buf, a: V3, c: V3, h: number | Surf, out: V3, seed: number) {
  if ((a[2] - c[2]) * out[0] + (c[0] - a[0]) * out[2] < 0) [a, c] = [c, a]; // 面の表が外を向く並び
  const L = Math.hypot(c[0] - a[0], c[2] - a[2]), ex = (c[0] - a[0]) / L, ez = (c[2] - a[2]) / L, cols = Math.max(2, Math.round(L / 0.62)), H = typeof h === 'number' ? h : 4, rows = Math.max(1, Math.round(H / 0.34)), rh = H / rows;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const r = hash2(seed + i, j, 5), s = hash2(seed + i, j, 6), o = (i + 0.5 + (j & 1 ? 0.3 : -0.1)) * (L / cols), y = a[1] - (j + 0.5) * rh;
    if (o > L || (typeof h !== 'number' && y + rh < h(a[0] + ex * o, a[2] + ez * o))) continue;
    const w = (L / cols) * (0.42 + 0.14 * r), d = 0.1 + 0.1 * s;
    b.box([a[0] + ex * o + out[0] * d * 0.5, y, a[2] + ez * o + out[2] * d * 0.5], [ex * w, 0, ez * w], [0, rh * (0.44 + 0.1 * s), 0], [out[0] * d, 0, out[2] * d], r < 0.5 ? STONE : STONE_D, 0.82 + 0.36 * s);
  }
}

/** 登山相談所：石垣の上の、横長の木の平屋。道の側（＋u）に深い庇と柱、棟の上に一段高い明かり取り */
export function buildGuide(b: Buf, hb: HutBox, lod: 0 | 1, snow: boolean, surf: Surf) {
  const P = frame(hb), W = hb.hw, L = hb.hd, F = hb.floor, top = F + hb.height, R = snow ? SNOW : METAL, S = hb.x * 7 | 0;
  wall(b, P, W + 0.1, L + 0.1, hb.y - 1, F, STONE_D);
  wall(b, P, W, L, F, top, BOARD);
  // 屋根：道の側へ長く流れる緩い片勾配と、裏の短い面
  const ridgeU = -W * 0.35, ry = top + 0.95, ef = top - 0.3, eb = top + 0.1, uf = W + 1.35, ub = -W - 0.5, l = L + 0.6;
  b.quad(P(uf, ef, -l), P(uf, ef, l), P(ridgeU, ry, l), P(ridgeU, ry, -l), R); b.quad(P(ub, eb, l), P(ub, eb, -l), P(ridgeU, ry, -l), P(ridgeU, ry, l), R, 0.9);
  b.quad(P(uf, ef - 0.08, -l), P(ridgeU, ry - 0.08, -l), P(ridgeU, ry - 0.08, l), P(uf, ef - 0.08, l), BOARD_D, 0.7);
  for (const e of [-1, 1]) { b.tri(P(W, top, e * L), P(-W, top, e * L), P(ridgeU, ry - 0.1, e * L), BOARD_D); b.tri(P(-W, top, e * L), P(W, top, e * L), P(ridgeU, ry - 0.1, e * L), BOARD_D); }
  // 棟の明かり取り（透明な波板）：一段高い、道の側へ傾いた帯
  const c0 = ridgeU + 1.5, c1 = ridgeU - 0.25, l2 = L * 0.94;
  b.quad(P(c0, ry - 0.12, -l2), P(c0, ry - 0.12, l2), P(c1, ry + 0.5, l2), P(c1, ry + 0.5, -l2), snow ? SNOW : PANEL);
  b.quad(P(c1, ry + 0.5, -l2), P(c1, ry + 0.5, l2), P(c1, ry - 0.05, l2), P(c1, ry - 0.05, -l2), BOARD_D);
  for (const e of [-1, 1]) { b.tri(P(c0, ry - 0.12, e * l2), P(c1, ry + 0.5, e * l2), P(c1, ry - 0.2, e * l2), GLASS); b.tri(P(c1, ry + 0.5, e * l2), P(c0, ry - 0.12, e * l2), P(c1, ry - 0.2, e * l2), GLASS); }
  if (!lod) return;
  if (!snow) for (let v = -l2; v <= l2; v += 1.02) b.bar(P(c0, ry - 0.1, v), P(c1, ry + 0.52, v), 0.035, SEAM);
  if (!snow) for (let v = -l; v <= l + 0.01; v += 0.91) b.bar(P(uf, ef + 0.01, v), P(c0, ry - 0.36, v), 0.02, SEAM, 1.1);
  // 庇の柱、桁、下のベンチ（腰の高さの棚）
  const pu = W + 0.95, n = 5;
  for (let i = 0; i <= n; i++) { const v = -L + 0.2 + ((2 * L - 0.4) * i) / n; b.bar(P(pu, F - 0.2, v), P(pu, ef + 0.22, v), 0.07, POST); }
  b.bar(P(pu, ef + 0.2, -L), P(pu, ef + 0.2, L), 0.08, POST);
  b.box(P(W + 0.32, F + 0.55, -L * 0.1), [P(1, 0, 0)[0] - P(0, 0, 0)[0], 0, P(1, 0, 0)[2] - P(0, 0, 0)[2]].map((q) => q * 0.3) as V3, [0, 0.04, 0], [P(0, 0, 1)[0] - P(0, 0, 0)[0], 0, P(0, 0, 1)[2] - P(0, 0, 0)[2]].map((q) => q * L * 0.62) as V3, BOARD_D, 1, true);
  // 板壁の目地、窓、橙色の戸、白い張り紙の板
  const o = W + 0.03, face = (v0: number, v1: number, y0: number, y1: number, col: THREE.Color, g = 0, d = 0) => b.quad(P(o + d, F + y0, v0), P(o + d, F + y1, v0), P(o + d, F + y1, v1), P(o + d, F + y0, v1), col, 1, g);
  for (const y of [0.4, 0.78, 1.16, 1.54, 1.92]) face(-L, L, y, y + 0.03, BOARD_D);
  const down = -1; // v の − が下り側（林道から来て手前）
  face(down * (L - 0.3), down * (L - 1.5), 0.02, 2.05, DOOR, 0, 0.02);
  face(down * (L - 2.1), down * (L - 3.7), 1.1, 1.95, GLASS, 0.6, 0.02);
  face(L - 4.4, L - 2.6, 1, 1.95, GLASS, 0.6, 0.02); face(L - 1.9, L - 0.8, 0.02, 2.05, DARK, 0, 0.02);
  face(-0.8, 0.5, 0.95, 1.85, GLOW, 0, 0.02);
  // 道の側の石垣
  const e0 = W + 1.7, yt = F - 0.12, out = P(1, 0, 0), z = P(0, 0, 0), dir: V3 = [out[0] - z[0], 0, out[2] - z[2]], back: V3 = [z[0] - P(0, 0, 1)[0], 0, z[2] - P(0, 0, 1)[2]];
  b.quad(P(W, yt, -L - 0.5), P(W, yt, L + 0.5), P(e0, yt, L + 0.5), P(e0, yt, -L - 0.5), SOIL);
  b.quad(P(e0 - 0.08, yt - 3, L + 0.5), P(e0 - 0.08, yt - 3, -L - 0.5), P(e0 - 0.08, yt, -L - 0.5), P(e0 - 0.08, yt, L + 0.5), STONE_D, 0.6); b.quad(P(e0 - 0.08, yt, L + 0.5), P(e0 - 0.08, yt, -L - 0.5), P(e0 - 0.08, yt - 3, -L - 0.5), P(e0 - 0.08, yt - 3, L + 0.5), STONE_D, 0.6);
  b.quad(P(e0, yt - 3, -L - 0.45), P(W, yt - 3, -L - 0.45), P(W, yt, -L - 0.45), P(e0, yt, -L - 0.45), STONE_D, 0.6); b.quad(P(e0, yt, -L - 0.45), P(W, yt, -L - 0.45), P(W, yt - 3, -L - 0.45), P(e0, yt - 3, -L - 0.45), STONE_D, 0.6);
  stones(b, P(e0, yt, -L - 0.5), P(e0, yt, L + 0.5), surf, dir, S); stones(b, P(W, yt, -L - 0.5), P(e0, yt, -L - 0.5), surf, back, S + 40);
}

/** お手洗い：石積みの腰壁と、黒っぽい丸太の壁、急な切妻の屋根 */
export function buildWc(b: Buf, hb: HutBox, lod: 0 | 1, snow: boolean) {
  const P = frame(hb), W = hb.hw, L = hb.hd, F = hb.floor, top = F + hb.height, R = snow ? SNOW : DARK, S = hb.z * 3 | 0;
  wall(b, P, W + 0.12, L + 0.12, hb.y - 1.2, F + 1.05, STONE_D);
  wall(b, P, W, L, F + 1.05, top, LOG);
  const ry = top + W * 0.82, w = W + 0.8, e = top - 0.62, l = L + 0.9;
  b.quad(P(-w, e, -l), P(-w, e, l), P(0, ry, l), P(0, ry, -l), R); b.quad(P(w, e, l), P(w, e, -l), P(0, ry, -l), P(0, ry, l), R, 0.92);
  b.quad(P(-w, e - 0.1, l), P(-w, e - 0.1, -l), P(0, ry - 0.1, -l), P(0, ry - 0.1, l), LOG, 0.8); b.quad(P(w, e - 0.1, -l), P(w, e - 0.1, l), P(0, ry - 0.1, l), P(0, ry - 0.1, -l), LOG, 0.8);
  for (const s of [-1, 1]) { b.tri(P(-W, top, s * L), P(W, top, s * L), P(0, ry - 0.12, s * L), LOG, 1.1); b.tri(P(W, top, s * L), P(-W, top, s * L), P(0, ry - 0.12, s * L), LOG, 1.1); }
  if (!lod) return;
  for (let y = F + 1.2; y < top; y += 0.26) for (const s of [-1, 1]) { b.bar(P(s * (W + 0.02), y, -L - 0.15), P(s * (W + 0.02), y, L + 0.15), 0.09, LOG, 1.15); b.bar(P(-W - 0.15, y + 0.13, s * (L + 0.02)), P(W + 0.15, y + 0.13, s * (L + 0.02)), 0.09, LOG, 1.15); }
  const d = (a: V3, c: V3): V3 => [a[0] - c[0], 0, a[2] - c[2]], o = P(0, 0, 0), ux = d(P(1, 0, 0), o), vx = d(P(0, 0, 1), o), neg = (q: V3): V3 => [-q[0], 0, -q[2]];
  const st = F + 1, sh = Math.min(3, st - hb.y + 0.2);
  stones(b, P(-W - 0.1, st, -L), P(-W - 0.1, st, L), sh, neg(ux), S); stones(b, P(W + 0.1, st, -L), P(W + 0.1, st, L), sh, ux, S + 9);
  stones(b, P(-W, st, -L - 0.1), P(W, st, -L - 0.1), sh, neg(vx), S + 5);
  // 道の側（−u）に入口 2 つ、棟の下に横長の窓
  const u = -W - 0.24;
  for (const [v, col] of [[-1.5, C(70, 84, 110)], [1.5, C(130, 70, 66)]] as const) { b.quad(P(u, F, v - 0.5), P(u, F + 2, v - 0.5), P(u, F + 2, v + 0.5), P(u, F, v + 0.5), DARK, 0.7); b.box(P(u - 0.03, F + 2.18, v), ux.map((q) => q * 0.03) as V3, [0, 0.12, 0], vx.map((q) => q * 0.3) as V3, col, 1, true); }
  b.quad(P(-0.9, top - 0.05, -L - 0.13), P(-0.9, top + 0.55, -L - 0.13), P(0.9, top + 0.55, -L - 0.13), P(0.9, top - 0.05, -L - 0.13), GLASS, 1, 0.6); b.quad(P(0.9, top - 0.05, -L - 0.13), P(0.9, top + 0.55, -L - 0.13), P(-0.9, top + 0.55, -L - 0.13), P(-0.9, top - 0.05, -L - 0.13), GLASS, 1, 0.6);
}

/** 山の神：白く枯れた木の鳥居と、大木の根もとの小さな祠。z は道の向き（yaw）の反対が奥 */
export function buildShrine(b: Buf, x: number, z: number, yaw: number, surf: Surf, leaf: THREE.Color | null) {
  const sx = Math.cos(yaw), sz = -Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw);
  const at = (o: number, d: number, h: number): V3 => { const X = x + sx * o + fx * d, Z = z + sz * o + fz * d; return [X, surf(X, Z) + h, Z]; };
  // 鳥居：柱は上へ狭まる。笠木と貫はわずかに傾く
  const y = Math.max(surf(x + sx * 0.8, z + sz * 0.8), surf(x - sx * 0.8, z - sz * 0.8)), T = (o: number, h: number): V3 => [x + sx * o, y + h, z + sz * o];
  for (const s of [-1, 1]) b.bar(T(s * 0.84, -0.7), T(s * 0.66, 2.02), 0.075, GRAY_WOOD);
  b.bar(T(-0.95, 1.66), T(0.95, 1.7), 0.06, GRAY_WOOD, 0.94); b.bar(T(-1.12, 2.05), T(1.12, 2.11), 0.085, GRAY_WOOD, 0.9); b.bar(T(0, 1.68), T(0, 2.07), 0.05, GRAY_WOOD);
  // 祠
  const h = at(0.35, -1.5, 0), H = (o: number, yy: number, d: number): V3 => [h[0] + sx * o + fx * d, h[1] + yy, h[2] + sz * o + fz * d];
  b.box(H(0, 0.1, 0), [sx * 0.4, 0, sz * 0.4], [0, 0.25, 0], [fx * 0.34, 0, fz * 0.34], STONE);
  b.box(H(0, 0.6, 0), [sx * 0.26, 0, sz * 0.26], [0, 0.26, 0], [fx * 0.22, 0, fz * 0.22], BOARD_D);
  for (const s of [-1, 1]) b.quad(H(s * 0.42, 0.8, 0.42), H(0, 1.12, 0.42), H(0, 1.12, -0.36), H(s * 0.42, 0.8, -0.36), POST), b.quad(H(s * 0.42, 0.8, -0.36), H(0, 1.12, -0.36), H(0, 1.12, 0.42), H(s * 0.42, 0.8, 0.42), POST);
  // 大木：こぶのある太い幹と、上で分かれる枝
  const c = at(1.9, -1.1, -0.6), B = (o: number, yy: number, d: number): V3 => [c[0] + sx * o + fx * d, c[1] + yy, c[2] + sz * o + fz * d];
  b.tube([B(0, 0, 0), B(0, 0.7, 0), B(0.06, 1.8, 0), B(0.02, 3.2, 0.05), B(-0.16, 4.6, 0), B(-0.3, 5.6, 0)], [1.05, 0.66, 0.52, 0.5, 0.58, 0.42], 9, BARK);
  for (let k = 0; k < 6; k++) { const a = k * 1.05, r = 0.5; b.tube([B(Math.cos(a) * r, 0.75, Math.sin(a) * r), B(Math.cos(a) * 1.35, 0.42, Math.sin(a) * 1.35)], [0.24, 0.07], 5, k % 2 ? MOSS : BARK); }
  const tips: V3[] = [];
  for (const [p, q, r] of [[[-0.3, 5.5, 0], [-2.6, 7.4, 0.8], [-4.8, 8.6, 1.6]], [[-0.3, 5.5, 0], [0.5, 8, -0.6], [1.2, 11, -1.2]], [[0, 4.4, 0], [1.8, 6.2, 1], [3.6, 7.8, 1.8]], [[-0.2, 5, 0], [-0.8, 7.2, -1.8], [-1.6, 9.4, -3.2]], [[-0.3, 5.5, 0], [-0.9, 8.6, 0.6], [-1.6, 11.6, 0.8]]] as [V3, V3, V3][]) {
    b.tube([B(...p), B(...q), B(...r)], [0.3, 0.19, 0.06], 6, BARK);
    tips.push(B(...q), B(...r), B((q[0] + r[0]) / 2, (q[1] + r[1]) / 2 + 0.4, (q[2] + r[2]) / 2));
  }
  if (!leaf) return;
  // 葉：枝先のまわりの、向きのまちまちな小さな面
  for (const [i, p] of tips.entries()) for (let k = 0; k < 26; k++) {
    const r = (n: number) => hash2(i * 31 + k, n, 17), a = r(1) * 6.283, u = r(2) * 2 - 1, R = 1.9 * Math.cbrt(r(3)), w = Math.sqrt(1 - u * u);
    const o: V3 = [p[0] + Math.cos(a) * w * R, p[1] + u * R * 0.62 + 0.2, p[2] + Math.sin(a) * w * R], q = 0.34 + 0.2 * r(4), e = r(5) * 6.283, A: V3 = [Math.cos(e) * q, (r(6) - 0.5) * q, Math.sin(e) * q], D: V3 = [-Math.sin(e) * q, (r(7) - 0.5) * q * 0.8, Math.cos(e) * q];
    const v = (s: number, t: number): V3 => [o[0] + A[0] * s + D[0] * t, o[1] + A[1] * s + D[1] * t, o[2] + A[2] * s + D[2] * t], m = 0.72 + 0.4 * r(8) + u * 0.12;
    b.quad(v(-1, 0), v(0, -1), v(1, 0), v(0, 1), leaf, m); b.quad(v(0, 1), v(1, 0), v(0, -1), v(-1, 0), leaf, m * 0.86);
  }
}

/** 引き水の水場：木の水おけと、黒い管 */
export function buildTap(b: Buf, x: number, z: number, yaw: number, surf: Surf) {
  const sx = Math.cos(yaw), sz = -Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw), y = surf(x, z), P = (o: number, h: number, d: number): V3 => [x + sx * o + fx * d, y + h, z + sz * o + fz * d];
  b.box(P(0, 0.2, 0), [sx * 0.62, 0, sz * 0.62], [0, 0.32, 0], [fx * 0.3, 0, fz * 0.3], BOARD_D);
  b.quad(P(-0.54, 0.525, -0.23), P(-0.54, 0.525, 0.23), P(0.54, 0.525, 0.23), P(0.54, 0.525, -0.23), WATER);
  b.bar(P(0, -0.2, -0.42), P(0, 1.05, -0.42), 0.05, POST); b.bar(P(0, 0.95, -0.42), P(0, 0.9, -0.1), 0.022, STEEL); b.bar(P(0, 0.9, -0.1), P(0, 0.52, -0.08), 0.012, WATER);
}

/** 砂防の堰堤：両袖の高いコンクリートの壁。まん中の水通しから水が落ちる */
export function buildDam(b: Buf, t: Terrain, I: Ichi, lod: 0 | 1) {
  const D = I.dam, P = (u: number, y: number, d: number): V3 => [DAM.a.x + DAM.ex * u + DAM.dx * d, y, DAM.a.z + DAM.ez * u + DAM.dz * d];
  const L = DAM.len, c = DAM.u, n = DAM.notch, prof: [number, number][] = [[-3, D.wing + 0.5], [c - n - 1.6, D.wing], [c - n, D.notch], [c + n, D.notch], [c + n + 1.6, D.wing], [L + 3, D.wing + 0.5]];
  const foot = (u: number) => Math.min(D.bed - 1, heightBase(t, P(u, 0, 4)[0], P(u, 0, 4)[2]) - 1), up = -0.7, cr = 1.4;
  const face = (h: number) => cr + h * 0.2; // 下流の面は 1：0.2 の傾き
  for (let i = 1; i < prof.length; i++) {
    const [u0, h0] = prof[i - 1], [u1, h1] = prof[i], m = lod ? Math.max(1, Math.round((u1 - u0) / 5)) : 1;
    for (let k = 0; k < m; k++) {
      const a = u0 + ((u1 - u0) * k) / m, e = u0 + ((u1 - u0) * (k + 1)) / m, ya = h0 + ((h1 - h0) * k) / m, ye = h0 + ((h1 - h0) * (k + 1)) / m, fa = foot(a), fe = foot(e), sh = 0.94 + 0.1 * hash2(i, k, 3);
      b.quad(P(a, ya, up), P(e, ye, up), P(e, ye, cr), P(a, ya, cr), CONC, sh); b.quad(P(a, ya, cr), P(e, ye, cr), P(e, ye, up), P(a, ya, up), CONC, sh);
      const A = P(a, ya, cr), E = P(e, ye, cr), E2 = P(e, fe, face(ye - fe)), A2 = P(a, fa, face(ya - fa));
      b.quad(A, E, E2, A2, CONC_D, sh); b.quad(A2, E2, E, A, CONC_D, sh);
      const G = [P(a, ya, up), P(e, ye, up), P(e, ye - 4, up), P(a, ya - 4, up)] as const;
      b.quad(G[3], G[2], G[1], G[0], CONC_D, sh); b.quad(G[0], G[1], G[2], G[3], CONC_D, sh);
    }
  }
  // 落ちる水：川の線の近くの 3 筋
  for (const [o, w] of [[-1.6, 0.5], [0.3, 0.9], [2.4, 0.35]] as const) {
    const y0 = D.notch + 0.04, y1 = D.bed + 0.05, q = (u: number, y: number, d: number) => P(c + o + u, y, d);
    b.quad(q(-w, y0, up), q(w, y0, up), q(w, y0, cr + 0.05), q(-w, y0, cr + 0.05), WATER); b.quad(q(-w, y0, cr + 0.05), q(w, y0, cr + 0.05), q(w, y0, up), q(-w, y0, up), WATER);
    const a = q(-w, y0, cr + 0.06), e = q(w, y0, cr + 0.06), e2 = q(w * 1.2, y1, face(y0 - y1) + 0.35), a2 = q(-w * 1.2, y1, face(y0 - y1) + 0.35);
    b.quad(a, e, e2, a2, WATER, 1.05); b.quad(a2, e2, e, a, WATER, 1.05);
  }
}
