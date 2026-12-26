// 千畳敷のホテル・駅、稜線の山荘と、神社の形（棟と色の表は regions/kisokoma/huts.ts）。空中写真と記録の写真を見て作った（写真は使わない）。細かい寸法は推定。
// 座標は「正面から見た図」：u は右、v は手前（render/routehuts.ts の Carpenter）
import * as THREE from 'three';
import type { FujiLook } from '../sim/fujihuts.ts';
import { hash2 } from '../sim/trees.ts';
import { C, P0 } from './hutcolor.ts';
import type { Carpenter, Rect } from './routehuts.ts';
import { lump } from './stonework.ts';

type P3 = [number, number, number];
type Side = 'F' | 'B' | 'L' | 'R';
type Draw = (K: Carpenter, k: FujiLook) => ReturnType<Carpenter['sign']> | void;
const mul = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
const SNOW = C(232, 236, 244), CONC = C(168, 162, 152), GLASS = C(58, 72, 82), INSIDE = C(38, 33, 30), PLANK = C(150, 138, 122), POLE = C(42, 42, 44), STONE = C(158, 154, 146), WOOD = C(150, 116, 80), NET = C(70, 116, 82), IRON = C(120, 124, 128);
const boxOf = (K: Carpenter): Rect => ({ u0: -K.hu, u1: K.hu, v0: -K.hv, v1: K.hv });
/** 2 つの棟は 40° で折れる：継ぎ目は半分の角度 */
const MITRE = Math.tan((20 * Math.PI) / 180);

/** ホテル：「く」の字の片方。bend は継ぎ目のある端（1 右、-1 左）、terrace は前のテラスの奥行き */
const senjo: Draw = (K, k) => {
  const { hu, hv, F } = K, e = k.bend!, E = k.eave!, p = k.pitch!, T = k.terrace!, wall = P0(k.w), red = P0(k.r), fr = P0(k.t), o = 0.75, Y = F + E + hv * p + 0.18;
  /** 継ぎ目の線：手前ほど外へ出る */
  const seam = (v: number) => e * (hu + v * MITRE), far = -e * hu;
  const span = (v: number): [number, number] => (e > 0 ? [far, seam(v)] : [seam(v), far]);
  const ext = (v: number): Rect => { const [a, b] = span(v); return { u0: a, u1: b, v0: -hv, v1: hv }; };
  const f = ext(hv), b = ext(-hv), end: Side = e > 0 ? 'L' : 'R', r = boxOf(K);
  // 壁：表・裏・外の端の妻。裏の斜面へは、薄い色の基礎が下りる
  K.face(f, 'F', F - 0.4, () => F + E, { mat: 'plain', col: wall });
  K.face(b, 'B', F, () => F + E, { mat: 'plain', col: mul(wall, 0.96) });
  K.face(r, end, F - 0.4, (v) => Y - 0.1 - Math.abs(v) * p, { mat: 'plain', col: mul(wall, 0.98) }, [0]);
  const lo = Math.min(K.gMin(b, 0.4), F - 0.4) - 0.8;
  for (const [q, s] of [[b, 'B'], [r, end]] as const) { const [s0, s1] = s === 'B' ? [q.u0, q.u1] : [q.v0, q.v1]; K.quad(q, s, s0, s1, lo, F, 0.05, CONC); }
  // 屋根：赤い折板。外の端は壁から出し、継ぎ目はとなりの棟とぴったり合わせる
  const A = far - e * o, top = K.winter ? SNOW : red, yv = (v: number) => Y - Math.abs(v) * p;
  for (const s of [1, -1]) {
    const V = s * (hv + o), W = seam(0), Q = seam(V), n = Math.round(Math.abs(W - A) / 0.5);
    // 継ぎ目に近い三角の所は、短い板を並べる
    const strip = (u0: number, u1: number, a0: number, a1: number, i: number) => {
      const c = mul(top, K.winter ? 1 : 0.94 + 0.1 * hash2(i, s + 2, 51));
      K.W.poly([[u0, yv(V), V], [u1, yv(V), V], [u1, yv(a1), a1], [u0, yv(a0), a0]], [0, 1, 0], c);
      if (!K.winter) K.W.poly([[u0, yv(V) + 0.05, V], [u0 + e * 0.05, yv(V) + 0.05, V], [u0 + e * 0.05, yv(a0) + 0.05, a0], [u0, yv(a0) + 0.05, a0]], [0, 1, 0], mul(red, 0.7));
      K.W.poly([[u0, yv(V) - 0.16, V], [u1, yv(V) - 0.16, V], [u1, yv(a1) - 0.16, a1], [u0, yv(a0) - 0.16, a0]], [0, -1, 0], mul(fr, 0.8));
    };
    const m = Math.max(1, Math.round(Math.abs(Q - W) / 0.5));
    if (s > 0) {
      for (let i = 0; i < n; i++) strip(A + ((W - A) * i) / n, A + ((W - A) * (i + 1)) / n, 0, 0, i);
      for (let i = 0; i < m; i++) strip(W + ((Q - W) * i) / m, W + ((Q - W) * (i + 1)) / m, (V * i) / m, (V * (i + 1)) / m, i + 90);
    } else {
      // 裏は継ぎ目の側が短い：軒は Q まで、棟は W まで
      const n2 = Math.round(Math.abs(Q - A) / 0.5);
      for (let i = 0; i < n2; i++) strip(A + ((Q - A) * i) / n2, A + ((Q - A) * (i + 1)) / n2, 0, 0, i);
      for (let i = 0; i < m; i++) { const u0 = Q + ((W - Q) * i) / m, u1 = Q + ((W - Q) * (i + 1)) / m, a0 = V * (1 - i / m), a1 = V * (1 - (i + 1) / m); K.W.poly([[u0, yv(a0), a0], [u1, yv(a1), a1], [u1, yv(0), 0], [u0, yv(0), 0]], [0, 1, 0], mul(top, K.winter ? 1 : 0.96)); }
    }
    // 軒先と、妻のふち
    K.bar([A, yv(V) - 0.1, V], [Q, yv(V) - 0.1, V], 0.12, 0.26, mul(red, 0.72));
    K.bar([A, yv(V) - 0.08, V], [A, Y - 0.08, 0], 0.12, 0.28, mul(red, 0.72));
  }
  K.bar([A, Y + 0.04, 0], [seam(0), Y + 0.04, 0], 0.3, 0.1, K.winter ? SNOW : mul(red, 0.8));
  // 1 階の表：床から続く大きなガラスと、1.9 m ごとの柱
  const [u0, u1] = span(hv), a = u0 + 0.5, c = u1 - 0.5, n1 = Math.round((c - a) / 1.9), at = (i: number) => a + ((c - a) * i) / n1;
  K.quad(f, 'F', a, c, F + 0.35, F + 2.75, 0.03, fr);
  for (let i = 0; i < n1; i++) K.quad(f, 'F', at(i) + 0.06, at(i + 1) - 0.06, F + 0.42, F + 2.68, 0.06, GLASS, 1);
  // 2 階の窓と、階の間の帯
  K.quad(f, 'F', u0, u1, F + 3.02, F + 3.2, 0.05, mul(wall, 0.82));
  const n2 = Math.max(3, Math.round((c - a) / 2.9));
  K.wins(f, 'F', F + 4.55, n2, 1.9, 1.25, fr, 2, a, c);
  const [bu0, bu1] = span(-hv); K.wins(b, 'B', F + 4.55, 6, 1.7, 1.2, fr, 2, bu0 + 0.4, bu1 - 0.4); K.wins(b, 'B', F + 1.6, 6, 1.7, 1.2, fr, 2, bu0 + 0.4, bu1 - 0.4); K.wins(b, 'B', F - 1.05, 5, 1.2, 0.8, fr, 2, bu0 + 0.8, bu1 - 0.8);
  K.wins(r, end, F + 4.55, 3, 1.5, 1.2, fr); K.wins(r, end, F + 1.6, 3, 1.5, 1.2, fr);
  // 煙突
  for (const [u, v] of [[far + e * 5, -hv * 0.5], [far + e * 9.5, -hv * 0.35]]) K.box(0.42, 1.5, 0.42, u, yv(v) + 0.5, v, IRON);
  // 出入口：南西の棟のまん中。ガラスの引き戸と、赤い日よけ
  if (e < 0) {
    K.door(f, 'F', 1.6, F - 0.1, 3, 2.4, fr, GLASS, 2, 0.8);
    K.slab([2.9, F + 2.35, hv + 1.3], [7.9, F + 2.35, hv + 1.3], [7.9, F + 2.95, hv], [2.9, F + 2.95, hv], { col: C(176, 52, 44), edge: C(150, 44, 38), pitch: 0.4, along: 'u', th: 0.04, seam: 0.8 });
  }
  terrace(K, T, seam, far, e);
};

/** 前のテラス：灰茶の板張り、低い石積みのふち、黒い杭の仕切りと緑の網、机と低い長いす */
function terrace(K: Carpenter, T: number, seam: (v: number) => number, far: number, e: number) {
  const { hv, F } = K, y = F - 0.06, out = far - e * (e > 0 ? 0 : 1.5), n = Math.round(T / 0.21), W = K.winter ? SNOW : PLANK, row = (v: number): [number, number] => (e > 0 ? [out, seam(v)] : [seam(v), out]);
  for (let i = 0; i < n; i++) {
    const v = hv + (T * (i + 0.5)) / n, [a, b] = row(v), w = b - a;
    // 板は 3.6 m ごとに継ぐ
    for (let j = 0, m = Math.ceil(w / 3.6); j < m; j++) { const p = a + (w * j) / m, q = a + (w * (j + 1)) / m; K.box(q - p - 0.012, 0.06, T / n - 0.012, (p + q) / 2, y - 0.03, v, mul(W, K.winter ? 1 : 0.86 + 0.24 * hash2(i, j, 52))); }
  }
  const V = hv + T, [a, b] = row(V);
  // ふちの石積み（地面が低い所だけ見える）
  for (let u = a, i = 0; u < b; i++) {
    const w = 0.5 + 0.35 * hash2(i, 3, 53), g = K.g(u + w / 2, V + 0.35), h = y + 0.02 - g + 0.5;
    if (h > 0.55) for (let j = 0, m = Math.ceil(h / 0.38); j < m; j++) K.box(w * 0.96, 0.37, 0.42, u + w / 2 + (j & 1) * 0.12, y - 0.1 - j * 0.37 - 0.19, V + 0.16, mul(STONE, 0.78 + 0.34 * hash2(i, j, 54)));
    u += w;
  }
  // 黒い杭と 2 本の横棒。登山道の出る所はあける
  const m = Math.round((b - a) / 2);
  for (let i = 0; i <= m; i++) {
    const u = a + ((b - a) * i) / m, q = Math.min(b, u + (b - a) / m), ok = (s: number) => K.td(s, V) > 1.7;
    if (!ok(u)) continue;
    K.tube(u, V - 0.12, y - 0.1, y + 0.98, 0.028, POLE, 6);
    if (i < m && ok(q) && ok((u + q) / 2)) for (const h of [0.52, 0.94]) K.bar([u, y + h, V - 0.12], [q, y + h, V - 0.12], 0.03, 0.03, POLE);
    // 花を守る緑の網
    if (i < m && ok(q) && ok((u + q) / 2)) K.W.poly([[u, y - 0.6, V + 0.5], [q, y - 0.6, V + 0.5], [q, y + 0.35, V + 0.5], [u, y + 0.35, V + 0.5]], [0, 0, 1], NET);
  }
  if (K.winter) return;
  // 木の机と、低い長いす
  const table = (u: number, v: number) => {
    if (K.td(u, v) < 1.9) return;
    K.box(1.7, 0.06, 0.75, u, y + 0.7, v, WOOD); for (const s of [-0.65, 0.65]) K.box(0.09, 0.68, 0.6, u + s, y + 0.35, v, mul(WOOD, 0.7));
    for (const s of [-0.66, 0.66]) { K.box(1.7, 0.05, 0.28, u, y + 0.42, v + s, mul(WOOD, 0.95)); for (const d of [-0.6, 0.6]) K.box(0.07, 0.4, 0.24, u + d, y + 0.21, v + s, mul(WOOD, 0.7)); }
  };
  const seat = (u: number, v: number, w: number) => { if (K.td(u, v) < 1.2 || K.td(u - w / 2, v) < 1.2 || K.td(u + w / 2, v) < 1.2) return; K.box(w, 0.08, 0.42, u, y + 0.38, v, mul(WOOD, 1.05)); for (const s of [-0.38, 0.38]) K.box(0.12, 0.34, 0.36, u + s * w, y + 0.18, v, mul(WOOD, 0.72)); };
  if (e < 0) { for (const [u, v] of [[-3.5, 2.1], [-3.5, 4.6], [0.2, 7.4], [4.2, 5], [4.2, 7.6], [8, 5]]) table(u, hv + v); for (const u of [-7.5, -3.9, 9]) seat(u, hv + 8.7, 3.2); }
  else for (let i = 0; i < 4; i++) seat(far + 3 + i * 5.2, hv + 0.62, 2.8);
}

/** 千畳敷駅：短い辺を広場へ向けた箱と、高い四角い塔。奥はゴンドラの出入りする口 */
const romen: Draw = (K, k) => {
  const { hu, hv, F } = K, r = boxOf(K), E = k.eave!, wall = P0(k.w), grey = P0(k.r), fr = P0(k.t);
  for (const f of ['F', 'L', 'R', 'B'] as Side[]) K.face(r, f, F - 0.4, () => F + E, { mat: 'plain', col: wall });
  // 奥の斜面へ下りる、厚いコンクリートの足もと
  const lo = K.gMin(r, 0.5) - 1; for (const f of ['L', 'R', 'B'] as Side[]) { const [a, b] = f === 'B' ? [-hu, hu] : [-hv, hv]; K.quad(r, f, a, b, lo, F, 0.06, CONC); }
  // 平らに近い灰色の屋根と、まわりの低い壁
  const o = 0.35, top = K.winter ? SNOW : grey;
  K.box(2 * (hu + o), 0.34, 2 * (hv + o), 0, F + E + 0.14, 0, mul(fr, 1.1)); K.box(2 * (hu + o) - 0.5, 0.12, 2 * (hv + o) - 0.5, 0, F + E + 0.34, 0, top);
  // 塔：広場の側の端から 6 m ほど
  const t: Rect = { u0: -hu * 0.42, u1: hu * 0.58, v0: hv - 8.6, v1: hv - 2.6 }, H = 12.6, tu = (t.u0 + t.u1) / 2, tv = (t.v0 + t.v1) / 2;
  for (const f of ['F', 'L', 'R', 'B'] as Side[]) K.face(t, f, F + E, () => F + H, { mat: 'plain', col: mul(wall, 1.02) });
  K.box(t.u1 - t.u0 + 0.7, 0.4, t.v1 - t.v0 + 0.7, tu, F + H + 0.15, tv, K.winter ? SNOW : mul(grey, 0.62));
  for (const f of ['F', 'L', 'R'] as Side[]) K.wins(t, f, F + H - 1.9, 2, 1.3, 1, fr, 2);
  // 広場の側：ガラスの入口と庇、2 階の窓
  K.quad(r, 'F', -hu + 0.7, hu - 0.7, F, F + 2.75, 0.03, fr); const n = 7; for (let i = 0; i < n; i++) { const a = -hu + 0.76 + ((2 * hu - 1.52) * i) / n; K.quad(r, 'F', a + 0.05, a + (2 * hu - 1.52) / n - 0.05, F + 0.06, F + 2.68, 0.06, GLASS, 1); }
  K.box(2 * hu - 0.6, 0.2, 1.5, 0, F + 3, hv + 0.72, mul(fr, 1.1)); if (K.winter) K.box(2 * hu - 0.7, 0.16, 1.4, 0, F + 3.17, hv + 0.71, SNOW);
  K.wins(r, 'F', F + 5.4, 3, 1.9, 1.2, fr); for (const f of ['L', 'R'] as Side[]) { K.wins(r, f, F + 5, 5, 1.9, 1.2, fr); K.wins(r, f, F + 1.7, 5, 1.9, 1.2, fr); }
  // ゴンドラの口：柱で 2 つに分けた、床から屋根までの開口と、張り出した乗り場
  K.quad(r, 'B', -hu + 0.8, hu - 0.8, F + 0.2, F + E - 0.7, 0.08, INSIDE, 0.35);
  for (const u of [-hu + 0.8, 0, hu - 0.8]) K.box(0.5, E - 0.6, 0.5, u, F + E / 2 - 0.3, -hv - 0.12, CONC);
  for (const u of [-hu + 0.8, 0, hu - 0.8]) K.box(0.6, F - lo, 1.6, u, (F + lo) / 2, -hv - 0.7, mul(CONC, 0.92));
  K.box(2 * hu - 1, 0.3, 1.9, 0, F, -hv - 0.8, mul(CONC, 0.9));
  // 屋根の上の、灰色の機械の箱
  for (const [u, v, w] of [[-hu * 0.5, -hv * 0.4, 2], [hu * 0.45, -hv * 0.62, 1.5]]) K.box(w, 0.9, w, u, F + E + 0.85, v, IRON);
};

/** 神社：石の台にのった白木の社。急な金属の切妻、格子戸、両わきの斜めの支え棒 */
const yashiro: Draw = (K, k) => {
  const { hu, hv, F } = K, E = k.eave!, w = P0(k.w), t = P0(k.t), q: Rect = { u0: -hu + 0.3, u1: hu - 0.3, v0: -hv + 0.45, v1: hv - 0.75 }, f0 = F + 0.62, W = q.u1 - 0.32, y0 = f0 + 0.1, y1 = f0 + E - 0.18;
  // 白いコンクリートの台と、前の低い段
  K.box(2 * hu, 1, 2 * hv - 0.5, 0, F + 0.1, -0.15, C(196, 192, 182)); K.box(1.5, 0.6, 0.45, 0, F + 0.02, hv - 0.2, C(186, 182, 172));
  K.mass(q, f0, E, { mat: 'vboard', col: w, corner: mul(w, 1.12), k: 0.9 }, { col: P0(k.r), edge: t, pitch: k.pitch!, along: 'u', ov: 0.62, th: 0.12, seam: 0.4 });
  // 両端の反った棟
  { const Y = f0 + E + ((q.v1 - q.v0) / 2) * k.pitch! + 0.22, v = (q.v0 + q.v1) / 2, d = mul(P0(k.r), 0.8); K.box(q.u1 * 2 + 1.1, 0.16, 0.24, 0, Y + 0.02, v, K.winter ? SNOW : d); }
  // 表は 4 枚の白い格子戸
  K.quad(q, 'F', -W, W, y0, y1, 0.02, C(206, 202, 192));
  for (let i = 0; i <= 24; i++) { const u = -W + (2 * W * i) / 24, g = i % 6 ? 0.012 : 0.045; K.quad(q, 'F', u - g, u + g, y0, y1, 0.05, mul(w, i % 6 ? 0.74 : 0.95)); }
  for (let i = 0; i <= 9; i++) { const y = y0 + ((y1 - y0) * i) / 9, g = i % 9 ? 0.01 : 0.045; K.quad(q, 'F', -W, W, y - g, y + g, 0.055, mul(w, i % 9 ? 0.74 : 0.95)); }
  // 雪と風に耐える支え棒
  for (const s of [-1, 1]) for (const v of [q.v0 + 0.2, q.v1 - 0.1]) { const u = s * (hu + 0.6); K.bar([s * q.u1, f0 + E - 0.3, v], [u, K.g(u, v) - 0.1, v + 0.12], 0.08, 0.08, mul(w, 0.9)); }
};

const BLUE = C(84, 142, 186), BOARDG = C(142, 146, 146), TEAL = C(62, 122, 120), GREYF = C(176, 178, 176), COBBLE = C(150, 146, 138), GRAN = C(176, 172, 162), LICHEN = C(150, 151, 138);
/** 急な屋根の面（s 1 手前・-1 奥）の、棟からの割合 f の所の高さと奥行き */
const onRoof = (K: Carpenter, E: number, p: number, f: number, s: number): [number, number] => [K.F + E + K.hv * p * (1 - f), s * K.hv * f];
/** 屋根の小窓：前へ出た箱に、白い枠の窓と三角の青い頬 */
export function dormers(K: Carpenter, E: number, p: number, n: number, s: number, col: THREE.Color, w = 0.95) {
  const [y, v] = onRoof(K, E, p, 0.62, s);
  for (let i = 0; i < n; i++) {
    const u = -K.hu + (2 * K.hu * (i + 0.5)) / n, d = 0.95;
    K.box(w + 0.16, 0.95, d, u, y + 0.42, v - s * 0.1, col); K.box(w + 0.3, 0.07, d + 0.2, u, y + 0.93, v - s * 0.06, K.winter ? SNOW : mul(col, 0.86));
    K.box(w, 0.66, 0.04, u, y + 0.44, v + s * (d / 2 - 0.08), C(214, 214, 208)); for (const q of [-1, 1]) K.box(w / 2 - 0.08, 0.54, 0.03, u + (q * w) / 4, y + 0.44, v + s * (d / 2 - 0.05), GLASS, 1);
  }
}
/** 白木の横看板のかかった、張り出した入口。戸は灰色の二枚の引き戸 */
export function porch(K: Carpenter, u: number, w: number, h: number, wall: THREE.Color, roof: THREE.Color) {
  const { hv, F } = K, q: Rect = { u0: u - w / 2, u1: u + w / 2, v0: hv - 0.1, v1: hv + 1.1 };
  K.mass(q, F, h, { mat: 'tin', col: wall, corner: mul(wall, 0.9) }, { col: roof, edge: mul(roof, 0.8), pitch: 0.16, along: 'u', shed: 'F', ov: 0.2, th: 0.1 }, ['B']);
  K.door(q, 'F', u, F, w - 0.7, 2.05, GREYF, C(150, 152, 152), 2, 0.72);
  return K.sign(q, 'F', u, F + h - 0.18, w + 0.2, 0.52, true);
}

/** 角の取れた自然の石を 1 つ（render/stonework.ts の形） */
function boulder(K: Carpenter, u: number, y: number, v: number, hx: number, hy: number, hz: number, yaw: number, col: THREE.Color, seed: number, round = 0.6) {
  const pos: number[] = [], idx: number[] = [];
  lump({ pos, idx, v: (p) => pos.push(p[0], p[1], p[2]) }, [u, y, v], hx, hy, hz, yaw, col, seed, round);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); K.P.add(g, col);
}
/** 建物の前に散らばる石：道と戸口は空ける */
function scatter(K: Carpenter, n: number, U: [number, number], V: [number, number], lo: number, hi: number, seed: number, room: number) {
  for (let i = 0; i < n; i++) {
    const u = U[0] + (U[1] - U[0]) * hash2(i, seed, 78), v = V[0] + (V[1] - V[0]) * hash2(i, seed, 79), d = lo + (hi - lo) * hash2(i, seed, 80) ** 2;
    if (K.td(u, v) < room + d || (Math.abs(u - 1.6) < 2.2 && v < K.hv + 4)) continue;
    boulder(K, u, K.g(u, v) + d * 0.2, v, d, d * 0.55, d * 0.75, i, mul(GRAN, 0.78 + 0.3 * hash2(i, seed, 81)), seed * 50 + i, 0.3);
  }
}

/** 宝剣山荘 */
const hoken: Draw = (K, k) => {
  const { hu, hv, F } = K, r = boxOf(K), E = k.eave!, p = k.pitch!, blue = K.winter ? SNOW : P0(k.r), wall = P0(k.w);
  K.stone(r, F, 0.12, COBBLE);
  K.mass(r, F, E, { mat: 'vboard', col: BOARDG, corner: TEAL, k: 0.88 }, { col: blue, edge: BLUE, pitch: p, along: 'u', ov: 0.55, th: 0.12, seam: 0.42 });
  // 1 階は、少し張り出したクリーム色の波板。上に細い青の水切り
  const low: Rect = { u0: -hu - 0.06, u1: hu + 0.06, v0: -hv - 0.06, v1: hv + 0.22 };
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(low, f, F, () => F + 2.75, { mat: 'tin', col: wall });
  K.W.poly([[low.u0, F + 2.75, hv], [low.u1, F + 2.75, hv], [low.u1, F + 2.75, low.v1], [low.u0, F + 2.75, low.v1]], [0, 1, 0], BLUE);
  K.quad(low, 'F', low.u0, low.u1, F + 2.66, F + 2.78, 0.05, BLUE); K.quad(low, 'B', low.u0, low.u1, F + 2.66, F + 2.78, 0.05, BLUE);
  K.wins(low, 'F', F + 1.55, 6, 1.5, 0.95, TEAL, 2); K.wins(low, 'B', F + 1.6, 6, 1.3, 0.8, TEAL, 2); K.wins(low, 'L', F + 1.55, 2, 1.4, 0.9, TEAL); K.wins(low, 'R', F + 1.55, 2, 1.4, 0.9, TEAL);
  for (const f of ['F', 'B'] as Side[]) K.wins(r, f, F + 3.32, 7, 0.9, 0.72, TEAL, 1);
  for (const f of ['L', 'R'] as Side[]) { K.wins(r, f, F + 3.55, 3, 1.1, 0.8, TEAL); K.wins(r, f, F + E + 1.7, 1, 1.3, 0.8, TEAL); }
  for (const s of [1, -1]) dormers(K, E, p, 8, s, K.winter ? mul(BLUE, 1.1) : mul(P0(k.r), 0.9));
  K.flue(hu * 0.55, -hv * 0.35, F + E + 2, F + E + 4.2);
  const b = porch(K, 1.6, 3.4, 2.95, wall, K.winter ? SNOW : BLUE);
  // 前は石だらけで、丸太のいすと机
  scatter(K, 46, [-hu - 1, hu + 1], [hv + 1, hv + 6.5], 0.1, 0.42, 5, 1.5);
  if (!K.winter) {
    K.table(-3.6, hv + 3.2, 0, WOOD, 1.7); K.table(6.6, hv + 3.4, 0, WOOD, 1.7);
    for (const [u, v] of [[-5.4, 2.2], [-5.6, 3.9], [-1.7, 4.3], [4.6, 2.3], [8.5, 2.6], [8.3, 4.4]]) { const g = K.g(u, hv + v); if (K.td(u, hv + v) > 1.2) { K.tube(u, hv + v, g - 0.1, g + 0.42, 0.2, WOOD, 9); K.tube(u, hv + v, g + 0.42, g + 0.44, 0.17, mul(WOOD, 1.25), 9); } }
  }
  return b;
};

/** 天狗荘：えんじの急な大屋根が、裏（西）へ長く下る。棟は正面（東）に寄り、正面は 3 段の窓の並ぶ高い壁。前に低い下屋と、斜めの支え */
const tengu: Draw = (K, k) => {
  const { hu, hv, F } = K, V = hv - 2.1, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: V }, E = 2.9, p = 0.56, wall = P0(k.w), fr = P0(k.t), red = P0(k.r), at = V - 1.4, R = E + (hv + at) * p, top = R - 1.4 * p;
  K.stone(boxOf(K), F, 0.12, COBBLE);
  K.mass(r, F, E, { mat: 'vboard', col: wall, k: 0.93 }, { col: red, edge: mul(red, 0.8), pitch: p, along: 'u', at, ov: 0.5, th: 0.14, seam: 0.42 });
  for (const f of ['L', 'R'] as Side[]) { K.wins(r, f, F + 1.5, 3, 1.5, 0.95, fr, 2, -hv + 0.6, V - 0.5); K.wins(r, f, F + 4.2, 2, 1.4, 0.95, fr, 2, -1.6, V - 0.5); K.wins(r, f, F + 6.4, 1, 1.4, 0.85, fr, 2, 1.4, V - 0.4); }
  K.wins(r, 'F', F + 6.3, 6, 1.5, 0.95, fr); K.wins(r, 'F', F + 4.1, 7, 1.5, 0.95, fr); K.wins(r, 'B', F + 1.6, 7, 1.4, 0.8, fr);
  // 下屋：東側の全長に、灰青の低い屋根
  const low: Rect = { u0: -hu + 0.1, u1: hu - 0.1, v0: V, v1: hv }, slate = C(112, 128, 142);
  K.mass(low, F, 2.3, { mat: 'vboard', col: mul(wall, 0.94), k: 0.93 }, { col: slate, edge: mul(slate, 0.8), pitch: 0.24, along: 'u', shed: 'F', ov: 0.3, th: 0.1, seam: 0.42 }, ['B']);
  K.wins(low, 'F', F + 1.4, 4, 1.4, 0.85, fr, 2, hu * -0.16, hu - 0.4); K.wins(low, 'F', F + 1.4, 1, 1.4, 0.85, fr, 2, -hu + 0.5, -hu * 0.54);
  // 斜めの支え：高い壁を、下屋の外の地面へ下ろした太い材で押さえる
  for (const u of [-hu + 0.35, -hu * 0.55, -hu * 0.06, hu * 0.4, hu - 0.35]) { const v = hv + 0.75, g = K.g(u, v); if (K.td(u, v) > 1) { K.bar([u, F + Math.min(6.2, top - 0.8), V + 0.05], [u, g - 0.15, v], 0.2, 0.22, mul(wall, 0.72)); K.box(0.5, 0.3, 0.5, u, g + 0.02, v, CONC); } }
  return porch(K, -hu * 0.34, 3, 2.6, wall, red);
};

/** 駒ヶ岳頂上山荘：平屋に近い低い棟。奥の切妻と手前の片流れ。長い面は青みがかった灰色の波板 2 段、妻だけクリーム色 */
const chojo: Draw = (K, k) => {
  const { hu, hv, F } = K, E = k.eave!, p = k.pitch!, wall = P0(k.w), fr = P0(k.t), sky = P0(k.r), m = 0.7, skin = { mat: 'tin' as const, col: wall, corner: fr }, H = E + 1.15, band = C(136, 152, 164);
  K.stone(boxOf(K), F, 0.14, COBBLE);
  const back: Rect = { u0: -hu, u1: hu, v0: -hv, v1: m }, front: Rect = { u0: -hu, u1: hu, v0: m, v1: hv };
  K.mass(back, F, H, skin, { col: mul(sky, 0.86), edge: fr, pitch: p, along: 'u', ov: 0.4, th: 0.12, seam: 0.42 }, ['F', 'B']);
  K.mass(front, F, E, { ...skin, col: mul(wall, 0.98) }, { col: mul(sky, 1.1), edge: fr, pitch: 0.24, along: 'u', shed: 'F', ov: 0.42, th: 0.12, seam: 0.42 }, ['B', 'F']);
  // 長い面：上下 2 段に張った波板と、継ぎ目の細い板
  for (const [q, f, h] of [[front, 'F', E], [back, 'B', H], [back, 'F', H]] as const) {
    const o: Rect = { ...q, v0: q.v0 - 0.02, v1: q.v1 + 0.02 }; K.face(o, f, F, () => F + h * 0.5, { mat: 'tin', col: mul(band, 0.94) }); K.face(o, f, F + h * 0.5, () => F + h, { mat: 'tin', col: mul(band, 1.06) });
    K.quad(o, f, -hu, hu, F + h * 0.5 - 0.05, F + h * 0.5 + 0.05, 0.04, mul(band, 0.72));
  }
  K.wins(front, 'F', F + 1.5, 7, 1.5, 0.95, GREYF); K.wins(back, 'B', F + 1.6, 7, 1.3, 0.8, GREYF);
  for (const f of ['L', 'R'] as Side[]) { K.wins(back, f, F + 1.5, 1, 1.4, 0.9, GREYF); K.wins(front, f, F + 1.5, 1, 1.2, 0.8, GREYF); }
  // 北東のわきの、赤と青の丸いタンク
  if (!K.winter) for (const [u, v, c] of [[hu + 6.4, 0.6, C(178, 52, 46)], [hu + 8.6, 1.8, C(52, 128, 172)], [hu + 8.4, -0.4, C(52, 128, 172)]] as const) if (K.td(u, v) > 2) { const g = K.g(u, v); K.tube(u, v, g - 0.2, g + 1.35, 0.85, c, 14); K.tube(u, v, g + 1.35, g + 1.5, 0.3, mul(c, 0.8), 10); }
  return porch(K, -hu * 0.42, 2.6, 2.45, band, fr);
};

/** 頂上木曽小屋：低い板の小屋。赤い屋根に、重しの石を列にして並べる */
const kisogoya: Draw = (K, k) => {
  const { hu, hv, F } = K, r = boxOf(K), E = k.eave!, p = k.pitch!, wall = P0(k.w), fr = P0(k.t), red = P0(k.r);
  K.stone(r, F, 0.14, COBBLE);
  K.mass(r, F, E, { mat: 'board', col: wall, corner: fr, k: 0.86 }, { col: red, edge: mul(red, 0.7), pitch: p, along: 'u', ov: 0.5, th: 0.12, seam: 0.5 });
  if (!K.winter) for (const s of [1, -1]) for (const f of [0.32, 0.66, 0.96]) { const [y, v] = onRoof(K, E, p, f, s), n = Math.round(hu * 2.4); for (let i = 0; i < n; i++) if (hash2(i, f * 100 + s, 61) > 0.16) { const w = 0.24 + 0.2 * hash2(i, f * 90, 62); K.box(w, 0.2, w * 0.8, -hu + (2 * hu * (i + 0.5)) / n, y + 0.26, v, mul(GRAN, 0.85 + 0.35 * hash2(i, s, 63)), 0, hash2(i, 2, 64) * 3); } }
  K.wins(r, 'F', F + 1.35, 4, 1.4, 0.85, fr); K.wins(r, 'B', F + 1.5, 3, 1.1, 0.6, fr); K.wins(r, 'L', F + 1.35, 1, 1.2, 0.8, fr); K.wins(r, 'R', F + 1.35, 1, 1.2, 0.8, fr);
  // 風をよける石積みを、谷側の角に
  if (k.door === null) return;
  K.flue(-hu * 0.6, -hv * 0.3, F + E + 0.6, F + E + 2.6);
  return porch(K, hu * 0.2, 2.3, 2.3, wall, red);
};

/** 小さな社：台、板の壁、格子戸、急な切妻。棟に千木と 6 本の鰹木。無人なので、夜も中は光らせない */
function hokora(K: Carpenter, k: FujiLook, u: number, v: number, f: number, hw: number, hd: number, /** 千木と鰹木のない、こけら葺き */ bare = false) {
  const w = P0(k.w), t = P0(k.t), q: Rect = { u0: u - hw, u1: u + hw, v0: v - hd, v1: v + hd }, E = k.eave!, p = k.pitch!, y = f + 0.22;
  K.box(2 * hw + 0.5, 0.22, 2 * hd + 0.6, u, f + 0.11, v, mul(w, 0.8));
  K.mass(q, y, E, { mat: 'vboard', col: w, corner: mul(w, 1.12) }, { col: P0(k.r), edge: t, pitch: p, along: 'u', ov: 0.34, th: 0.09, seam: 0.3 });
  K.quad(q, 'F', u - hw * 0.62, u + hw * 0.62, y + 0.08, y + E - 0.2, 0.03, INSIDE);
  for (let i = 0; i <= 6; i++) { const a = u - hw * 0.62 + (hw * 1.24 * i) / 6; K.quad(q, 'F', a - 0.018, a + 0.018, y + 0.08, y + E - 0.2, 0.05, mul(w, 1.1)); }
  const Y = y + E + hd * p + 0.22;
  if (bare) {
    // 薄い板を重ねた屋根：段の影と、棟をおさえる板
    for (const d of [-1, 1]) for (let i = 1; i < 5; i++) { const v1 = v + d * (hd + 0.34) * (i / 5), y1 = y + E + hd * p + 0.1 - (hd + 0.34) * (i / 5) * p; K.box(2 * hw + 0.66, 0.035, 0.05, u, y1 + 0.02, v1, mul(P0(k.r), 0.74 + 0.1 * (i & 1))); }
    K.box(2 * hw + 0.74, 0.07, 0.26, u, Y - 0.08, v, mul(t, 1.05));
    return;
  }
  for (let i = 0; i < 6; i++) K.box(0.1, 0.1, 0.42, u - hw * 0.8 + (hw * 1.6 * i) / 5, Y + 0.02, v, mul(t, 1.15));
  for (const s of [-1, 1]) for (const d of [-1, 1]) K.bar([u + s * (hw + 0.28), Y - 0.1, v + d * 0.14], [u + s * (hw + 0.28), Y + 0.42, v - d * 0.2], 0.06, 0.09, mul(t, 1.15));
}

/** 切石を積んだ壁の 1 面：段の高さも石の幅もそろえず、1 つずつ少し出入りさせる。目地の奥は暗い */
function cutWall(K: Carpenter, r: Rect, f: Side, a: number, b: number, lo: number, hi: number, seed: number) {
  const out = f === 'F' || f === 'R' ? 1 : -1, at = f === 'F' ? r.v1 : f === 'B' ? r.v0 : f === 'R' ? r.u1 : r.u0, along = f === 'F' || f === 'B';
  for (let y = lo, j = 0; y < hi - 0.02; j++) {
    const left = hi - y, h = left < 0.5 ? left : Math.min(left - 0.16, 0.26 + 0.24 * hash2(seed, j, 781));
    for (let s = a, i = 0; s < b - 0.02; i++) {
      const w = Math.min(b - s, (b - s) < 0.62 ? 9 : 0.34 + 0.56 * hash2(seed + j * 13, i, 782)), jut = 0.05 * hash2(seed + j, i, 783), c = mul(hash2(seed + j, i, 784) > 0.62 ? LICHEN : GRAN, 0.6 + 0.34 * hash2(seed + j, i, 785)), d = 0.24, o = at + out * (jut - d / 2 + 0.05), m = s + w / 2;
      K.box(along ? w - 0.035 : d, h - 0.035, along ? d : w - 0.035, along ? m : o, y + h / 2, along ? o : m, c);
      s += w;
    }
    y += h;
  }
}

/** 山頂の神社：大きさの違う切石を積んだ台と石の玉垣、まん中の 6 段の石段、奥の段に小さな社。両わきに、角ばった自然石を積んだ山 */
const okusha: Draw = (K, k) => {
  const { hu, hv, F } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv - 0.9 }, H = F + 1.25, st = 0.95, col = GRAN;
  const lo = K.gMin(r, 0.2) - 0.6;
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(r, f, lo, () => H, { mat: 'plain', col: mul(col, 0.3) });
  cutWall(K, r, 'F', r.u0, -st, F - 0.4, H, 1); cutWall(K, r, 'F', st, r.u1, F - 0.4, H, 2); cutWall(K, r, 'L', r.v0, r.v1, F - 0.7, H, 3); cutWall(K, r, 'R', r.v0, r.v1, F - 0.7, H, 4); cutWall(K, r, 'B', r.u0, r.u1, F - 0.7, H, 5);
  K.W.poly([[r.u0, H, r.v0], [r.u1, H, r.v0], [r.u1, H, r.v1], [r.u0, H, r.v1]], [0, 1, 0], K.winter ? SNOW : mul(col, 0.8));
  // 石段 6 段と、両わきの石の手すり。その手前は、自然の石を置いた段
  for (let i = 0; i < 6; i++) K.box(2 * st - 0.3, 0.26, 0.34, 0, F + 0.08 + i * 0.21, r.v1 + 1.02 - i * 0.2, mul(LICHEN, 0.86 + 0.05 * i + 0.06 * hash2(i, 3, 786)));
  for (const s of [-1, 1]) { K.bar([s * st, F + 0.3, r.v1 + 1.1], [s * st, H + 0.16, r.v1 - 0.05], 0.24, 0.3, mul(LICHEN, 0.84)); }
  for (let i = 0; i < 7; i++) { const v = r.v1 + 1.45 + Math.floor(i / 2) * 0.42, u = (i & 1 ? 0.42 : -0.42) + 0.2 * (hash2(i, 1, 787) - 0.5); boulder(K, u, K.g(u, v) + 0.03, v, 0.44, 0.1, 0.24, 0.3 * (hash2(i, 2, 787) - 0.5), mul(col, 0.84 + 0.2 * hash2(i, 3, 787)), i + 40, 0.3); }
  // 玉垣：地衣の付いた灰色の石の角柱を、すき間より太く並べる。頭は少し細い。細い棒が 1 本通る
  const fence = (a: [number, number], b: [number, number], y: number, h: number) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 0.42));
    for (let i = 0; i <= n; i++) {
      const u = a[0] + ((b[0] - a[0]) * i) / n, v = a[1] + ((b[1] - a[1]) * i) / n, q = hash2(i, Math.round(a[0] * 30 + v * 7 + y * 11), 75), g = h * (0.94 + 0.12 * q), c = mul(q > 0.55 ? LICHEN : C(150, 150, 144), 0.8 + 0.26 * hash2(i, Math.round(u * 13 + v * 5), 788)), t = 0.06 * (hash2(i, Math.round(v * 9 + u), 789) - 0.5);
      K.box(0.25, g, 0.25, u, y + g / 2, v, c, 0, t); K.box(0.2, 0.05, 0.2, u, y + g + 0.02, v, mul(c, 1.08), 0, t);
    }
    K.bar([a[0], y + h * 0.66, a[1]], [b[0], y + h * 0.66, b[1]], 0.035, 0.035, C(96, 98, 98));
  };
  const m = 0.18, U = hu - m, V0 = r.v0 + m, V1 = r.v1 - m;
  fence([-U, V1], [-st - 0.12, V1], H, 0.82); fence([st + 0.12, V1], [U, V1], H, 0.82); fence([-U, V0], [-U, V1], H, 0.82); fence([U, V0], [U, V1], H, 0.82); fence([-U, V0], [U, V0], H, 0.82);
  // 上の段と社
  const q: Rect = { u0: -1.55, u1: 1.55, v0: r.v0 + 0.5, v1: r.v0 + 3.1 }, Y = H + 0.62;
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(q, f, H, () => Y, { mat: 'plain', col: mul(col, 0.3) });
  cutWall(K, q, 'F', q.u0, q.u1, H, Y, 6); cutWall(K, q, 'L', q.v0, q.v1, H, Y, 7); cutWall(K, q, 'R', q.v0, q.v1, H, Y, 8); cutWall(K, q, 'B', q.u0, q.u1, H, Y, 9);
  K.W.poly([[q.u0, Y, q.v0], [q.u1, Y, q.v0], [q.u1, Y, q.v1], [q.u0, Y, q.v1]], [0, 1, 0], mul(col, 0.84));
  for (let i = 0; i < 3; i++) K.box(1.1, 0.2, 0.3, 0, H + 0.1 + i * 0.2, q.v1 + 0.62 - i * 0.22, mul(LICHEN, 0.96));
  fence([-1.45, q.v1 - 0.1], [-0.68, q.v1 - 0.1], Y, 1); fence([0.68, q.v1 - 0.1], [1.45, q.v1 - 0.1], Y, 1); fence([-1.45, q.v0 + 0.1], [-1.45, q.v1 - 0.1], Y, 0.9); fence([1.45, q.v0 + 0.1], [1.45, q.v1 - 0.1], Y, 0.9);
  hokora(K, k, 0, q.v0 + 1.2, Y, 0.72, 0.6);
  // 台の前の両わきの、積み石の山：外と台の側が高く、石段の側へ低くなる
  for (let i = 0; i < 128; i++) {
    const s = i & 1 ? 1 : -1, a = hash2(i, 1, 76), b = hash2(i, 2, 76), u = s * (1.42 + a * (hu - 1.5)), v = r.v1 + 0.45 + b * 1.55, g = K.g(u, v), d = 0.13 + 0.2 * hash2(i, 3, 76) ** 1.4, top = 0.95 * Math.min(1, 0.35 + a * 1.6) * (1 - 0.55 * b);
    if (K.td(u, v) > 1.2) boulder(K, u, g + 0.06 + top * hash2(i, 4, 76), v, d * 1.35, d * 0.8, d, hash2(i, 5, 76) * 6.3, mul(hash2(i, 6, 76) > 0.8 ? LICHEN : GRAN, 0.72 + 0.34 * hash2(i, 7, 76)), i, 0.22);
  }
};

/** もう 1 つの神社：人の背より高い、丸みのある自然石を積んだ囲い。手前があき、中に横長の、こけら葺きの社 */
const inasha: Draw = (K, k) => {
  const { hu, hv, F } = K, R = Math.min(hu, hv) - 0.62, A0 = 0.52, A1 = 2 * Math.PI - 0.52, T = 2.15;
  /** 積んだ高さ：あいた口へ向けて低くなり、上は不ぞろい */
  const topAt = (a: number) => T * (0.7 + 0.3 * Math.min(1, Math.min(a - A0, A1 - a) / 0.55)) + 0.16 * Math.sin(a * 5 + 1) + 0.09 * Math.sin(a * 11);
  for (let i = 0; i < 30; i++) { const a = A0 + 0.17 + ((A1 - A0 - 0.34) * (i + 0.5)) / 30, u = Math.sin(a) * R, v = Math.cos(a) * R, g = Math.min(K.g(u, v), F) - 0.2, h = F + topAt(a) - 0.2 - g; K.box(0.62, h, 0.5, u, g + h / 2, v, mul(GRAN, 0.26), 0, a); }
  // 内と外の 2 つの面。石は 0.15〜0.6 m、下ほど大きい
  for (const [side, off] of [[1, 0.36], [-1, 0.3]] as const) for (let y = -0.25, j = 0; y < T + 0.2; j++) {
    const rh = 0.17 + 0.2 * hash2(j, side + 2, 791) * (1.25 - y / T / 2), q = R + side * (off + 0.05 - 0.07 * (y / T));
    for (let a = A0 + 0.06 * hash2(j, side, 792), i = 0; a < A1; i++) {
      const h = (n: number) => hash2(j * 41 + side + 1, i, 793 + n), w = Math.min(0.62, rh * (0.85 + 1.2 * h(0))), c = a + w / 2 / q, u = Math.sin(c) * q, v = Math.cos(c) * q, base = side > 0 ? Math.min(K.g(u, v), F) : F;
      a += (w * 0.95) / q;
      if (base + 0 > F + topAt(c) || F + y > F + topAt(c) - 0.02) continue;
      const Y = side > 0 && y < 0.5 ? base + ((F + 0.5 - base) * (y + 0.25)) / 0.75 : F + y;
      if (side < 0 && y < -0.1) continue;
      boulder(K, u, Y + rh / 2, v, w * 0.54, rh * 0.58, 0.17 + 0.07 * h(1), c + (h(2) - 0.5) * 0.3, mul(h(3) > 0.74 ? LICHEN : GRAN, 0.66 + 0.42 * h(4)), j * 97 + i * 3 + side, 0.62);
    }
    y += rh * 0.95;
  }
  // あいた口の両わきの、積んだ端
  for (const s of [-1, 1]) for (let y = -0.1, i = 0; y < T * 0.68; i++) { const h = 0.2 + 0.14 * hash2(i, s + 3, 795), a = (s > 0 ? A0 : A1) + s * 0.04, q = R + 0.16 * (i & 1 ? 1 : -1); boulder(K, Math.sin(a) * q, F + y + h / 2, Math.cos(a) * q, 0.26, h * 0.58, 0.3, a + 0.4 * (hash2(i, s + 3, 796) - 0.5), mul(GRAN, 0.7 + 0.34 * hash2(i, s + 3, 797)), i + 900 + s * 50, 0.55); y += h * 0.95; }
  // 上にのせた石
  for (let i = 0; i < 46; i++) { const a = A0 + ((A1 - A0) * (i + hash2(i, 1, 794))) / 46, q = R + 0.5 * (hash2(i, 2, 794) - 0.5), d = 0.12 + 0.14 * hash2(i, 3, 794); boulder(K, Math.sin(a) * q, F + topAt(a) - 0.04, Math.cos(a) * q, d * 1.3, d * 0.75, d, i * 1.7, mul(GRAN, 0.8 + 0.3 * hash2(i, 4, 794)), i + 700, 0.6); }
  K.box(2.5, 0.3, 1.9, 0, F + 0.06, -0.85, mul(GRAN, 0.9));
  hokora(K, k, 0, -0.95, F + 0.2, 0.9, 0.5, true);
  for (const s of [-1, 1]) K.box(0.22, 0.5, 0.22, s * 0.95, F + 0.24, 0.5, mul(GRAN, 0.86));
};

export const KISO_FORMS = { senjo, romen, yashiro, hoken, tengu, chojo, kisogoya, okusha, inasha };
