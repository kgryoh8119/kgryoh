// 千畳敷のホテル・駅と、神社の形（棟と色の表は sim/kisohuts.ts）。空中写真と記録の写真を見て作った（写真は使わない）。細かい寸法は推定。
// 座標は「正面から見た図」：u は右、v は手前（render/routehuts.ts の Carpenter）
import * as THREE from 'three';
import type { FujiLook } from '../sim/fujihuts.ts';
import { hash2 } from '../sim/trees.ts';
import { C, P0 } from './hutcolor.ts';
import type { Carpenter, Rect } from './routehuts.ts';

type P3 = [number, number, number];
type Side = 'F' | 'B' | 'L' | 'R';
type Draw = (K: Carpenter, k: FujiLook) => void;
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
    if (i < m && ok(q) && ok((u + q) / 2) && e > 0) K.W.poly([[u, y - 0.6, V + 0.5], [q, y - 0.6, V + 0.5], [q, y + 0.35, V + 0.5], [u, y + 0.35, V + 0.5]], [0, 0, 1], NET);
  }
  if (K.winter) return;
  // 木の机と、低い長いす
  const table = (u: number, v: number) => {
    if (K.td(u, v) < 1.9) return;
    K.box(1.7, 0.06, 0.75, u, y + 0.7, v, WOOD); for (const s of [-0.65, 0.65]) K.box(0.09, 0.68, 0.6, u + s, y + 0.35, v, mul(WOOD, 0.7));
    for (const s of [-0.66, 0.66]) { K.box(1.7, 0.05, 0.28, u, y + 0.42, v + s, mul(WOOD, 0.95)); for (const d of [-0.6, 0.6]) K.box(0.07, 0.4, 0.24, u + d, y + 0.21, v + s, mul(WOOD, 0.7)); }
  };
  const seat = (u: number, v: number, w: number) => { if (K.td(u, v) < 1.2 || K.td(u - w / 2, v) < 1.2 || K.td(u + w / 2, v) < 1.2) return; K.box(w, 0.08, 0.42, u, y + 0.38, v, mul(WOOD, 1.05)); for (const s of [-0.38, 0.38]) K.box(0.12, 0.34, 0.36, u + s * w, y + 0.18, v, mul(WOOD, 0.72)); };
  if (e < 0) { for (const [u, v] of [[-3.5, 2.1], [-3.5, 4.6], [0.2, 7.4], [4.2, 5], [4.2, 7.6], [8, 5]]) table(u, hv + v); for (const u of [-6, 9]) seat(u, hv + 8.8, 2.6); }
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
  K.box(2 * hu - 0.6, 0.2, 1.5, 0, F + 3, hv + 0.72, mul(fr, 1.1));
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
  const { hu, hv, F } = K, E = k.eave!, w = P0(k.w), t = P0(k.t), q: Rect = { u0: -hu + 0.35, u1: hu - 0.35, v0: -hv + 0.35, v1: hv - 0.5 }, f0 = F + 0.35;
  K.stone(boxOf(K), F + 0.12, 0.1, STONE);
  K.mass(q, f0, E, { mat: 'vboard', col: w, corner: mul(w, 1.12), k: 0.9 }, { col: P0(k.r), edge: t, pitch: k.pitch!, along: 'v', ov: 0.5, th: 0.1, seam: 0.4 });
  K.box(q.u1 - q.u0 + 0.5, 0.12, 0.7, 0, f0 + 0.02, q.v1 + 0.3, mul(w, 1.05)); K.box(1.4, 0.2, 0.34, 0, F + 0.2, q.v1 + 0.8, mul(w, 0.9));
  K.quad(q, 'F', -0.72, 0.72, f0 + 0.12, f0 + 1.75, 0.03, INSIDE, 0.12);
  for (let i = 0; i <= 8; i++) K.quad(q, 'F', -0.72 + i * 0.18 - 0.022, -0.72 + i * 0.18 + 0.022, f0 + 0.12, f0 + 1.75, 0.06, mul(w, 1.1));
  for (const h of [0.12, 0.65, 1.2, 1.7]) K.quad(q, 'F', -0.74, 0.74, f0 + h, f0 + h + 0.06, 0.07, mul(w, 1.1));
  // 雪と風に耐える支え棒
  for (const s of [-1, 1]) for (const v of [q.v0 + 0.2, q.v1 - 0.2]) { const u = s * (hu + 0.75); K.bar([s * q.u1, f0 + E - 0.35, v], [u, K.g(u, v) - 0.1, v], 0.1, 0.1, mul(w, 0.9)); }
  // しめ縄
  const h = (x: number): P3 => [x, f0 + 1.98 - 0.12 * (1 - (x / 0.8) ** 2), q.v1 + 0.12]; for (let i = 0; i < 6; i++) K.bar(h(-0.8 + i * 0.267), h(-0.8 + (i + 1) * 0.267), 0.08, 0.08, C(206, 188, 142));
};

export const KISO_FORMS = { senjo, romen, yashiro };
