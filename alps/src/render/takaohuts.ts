// 高尾・陣馬の茶屋・お堂・山門・駅の形（棟と色の表は sim/takaohuts.ts）。山行記録の写真と空中写真を見て決めた（写真は使わない。看板の字の形・紋・彫刻は写さない）。
// 細かい寸法は推定。座標は「正面から見た図」：u は右、v は手前（render/routehuts.ts の Carpenter）
import * as THREE from 'three';
import type { HutBox, Terrain } from '../sim/terrain.ts';
import type { BlockInfo } from '../sim/hutplace.ts';
import type { FujiLook } from '../sim/fujihuts.ts';
import type { Rgb } from '../sim/hutsites.ts';
import { hash2 } from '../sim/trees.ts';
import { C, P0 } from './hutcolor.ts';
import type { HutBuild } from './huts.ts';
import { Carpenter, type Rect } from './routehuts.ts';
import { KISO_FORMS } from './kisohuts.ts';
import { AKA_FORMS } from './akahuts.ts';

type P3 = [number, number, number];
type Side = 'F' | 'B' | 'L' | 'R';
type Draw = (K: Carpenter, k: FujiLook) => HutBuild['board'] | void;
const mul = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
const c3 = (c: Rgb) => P0(c);
const SNOW = C(232, 236, 244), DARK = C(44, 38, 34), PLASTER = C(224, 220, 208), STONE = C(150, 146, 138), GOLD = C(196, 158, 74), WOOD = C(132, 100, 70), INSIDE = C(38, 33, 30), GLASS = C(46, 56, 66), VERM = C(176, 62, 42);
const boxOf = (K: Carpenter): Rect => ({ u0: -K.hu, u1: K.hu, v0: -K.hv, v1: K.hv });

/** 入母屋の反った屋根。y は軒の高さ、rise は軒から棟まで。棟は u の向き */
function irimoya(K: Carpenter, r: Rect, y: number, rise: number, col: THREE.Color, edge: THREE.Color, o: { ov?: number; tg?: number; gable?: THREE.Color; lift?: number; strip?: number } = {}) {
  const ov = o.ov ?? 1.3, cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2, U = (r.u1 - r.u0) / 2 + ov, V = (r.v1 - r.v0) / 2 + ov, tg = o.tg ?? 0.48, lift = o.lift ?? 0.32, N = 7, top = K.winter ? SNOW : col;
  const h = (t: number) => rise * (0.55 * t + 0.45 * t * t), ut = (t: number) => U - V * Math.min(t, tg) + (t > tg ? 0.35 : 0);
  // 四すみは少し反り上がる
  const at = (a: number, v: number, t: number, len: number, vert: boolean): P3 => { const e = Math.abs(a) / len, Y = y + h(t) + lift * e ** 5 * (1 - t) ** 3; return vert ? [cu + v, Y, cv + a] : [cu + a, Y, cv + v]; };
  const step = o.strip ?? 0.55, clamp = (a: number, m: number) => Math.max(-m, Math.min(m, a));
  for (const s of [1, -1]) {
    // 表と裏
    const n = Math.max(6, Math.round((2 * U) / step));
    for (let j = 0; j < N; j++) for (let i = 0; i < n; i++) {
      const t0 = j / N, t1 = (j + 1) / N, u0 = t0 >= tg ? ut(1) : ut(t0), u1 = t1 > tg ? (t0 >= tg ? ut(1) : U - V * tg) : ut(t1), a = -U + (2 * U * i) / n, b = -U + (2 * U * (i + 1)) / n;
      const q: P3[] = [at(clamp(a, u0), s * V * (1 - t0), t0, u0, false), at(clamp(b, u0), s * V * (1 - t0), t0, u0, false), at(clamp(b, u1), s * V * (1 - t1), t1, u1, false), at(clamp(a, u1), s * V * (1 - t1), t1, u1, false)];
      if (Math.abs(q[0][0] - q[1][0]) + Math.abs(q[2][0] - q[3][0]) < 0.01) continue;
      K.W.poly(q, [0, 1, s * 0.4], mul(top, (i & 1 ? 0.9 : 1.04) * (0.95 + 0.08 * hash2(i, j, 31))));
    }
    // 両わき（隅棟まで）
    const m = Math.max(4, Math.round((2 * V) / step)), K1 = Math.ceil(N * tg);
    for (let j = 0; j < K1; j++) for (let i = 0; i < m; i++) {
      const t0 = Math.min(tg, j / N), t1 = Math.min(tg, (j + 1) / N), v0 = V * (1 - t0), v1 = V * (1 - t1), a = -V + (2 * V * i) / m, b = -V + (2 * V * (i + 1)) / m;
      const q: P3[] = [at(clamp(a, v0), s * (U - V * t0), t0, v0, true), at(clamp(b, v0), s * (U - V * t0), t0, v0, true), at(clamp(b, v1), s * (U - V * t1), t1, v1, true), at(clamp(a, v1), s * (U - V * t1), t1, v1, true)];
      if (Math.abs(q[0][2] - q[1][2]) + Math.abs(q[2][2] - q[3][2]) < 0.01) continue;
      K.W.poly(q, [s * 0.4, 1, 0], mul(top, (i & 1 ? 0.88 : 1) * (0.95 + 0.08 * hash2(i, j, 32))));
    }
    // 妻の三角と破風
    const gu = s * (U - V * tg + 0.02), gv = V * (1 - tg), gy = y + h(tg);
    K.W.poly([[cu + gu, gy, cv - gv], [cu + gu, gy, cv + gv], [cu + gu, y + rise - 0.05, cv]], [s, 0, 0], o.gable ?? mul(edge, 1.3));
    for (const f of [-1, 1]) K.bar([cu + gu + s * 0.36, gy, cv + f * gv], [cu + gu + s * 0.36, y + rise, cv], 0.12, 0.3, edge);
    // 軒のふち
    const e = (a: number, vert: boolean, len: number): P3 => at(a, s * (vert ? U : V), 0, len, vert);
    for (const [vert, len] of [[false, U], [true, V]] as const) for (let i = 0; i < 8; i++) {
      const p = e(-len + (2 * len * i) / 8, vert, len), q = e(-len + (2 * len * (i + 1)) / 8, vert, len);
      K.W.poly([p, q, [q[0], q[1] - 0.24, q[2]], [p[0], p[1] - 0.24, p[2]]], vert ? [s, 0, 0] : [0, 0, s], edge);
    }
  }
  // 軒の裏：壁から軒先へ、少し上がる
  for (const [f, sg] of [['F', 1], ['B', -1], ['L', -1], ['R', 1]] as const) {
    const sU = U - ov, sV = V - ov, ya = y - 0.2, yb = y - 0.12;
    if (f === 'F' || f === 'B') K.W.poly([[cu - U, ya, cv + sg * V], [cu + U, ya, cv + sg * V], [cu + sU, yb, cv + sg * sV], [cu - sU, yb, cv + sg * sV]], [0, -1, 0], mul(edge, 0.7));
    else K.W.poly([[cu + sg * U, ya, cv - V], [cu + sg * U, ya, cv + V], [cu + sg * sU, yb, cv + sV], [cu + sg * sU, yb, cv - sV]], [0, -1, 0], mul(edge, 0.7));
  }
  // 棟と、両端の飾り瓦
  const L = 2 * (U - V * tg + 0.35);
  K.box(L, 0.36, 0.34, cu, y + rise + 0.1, cv, K.winter ? SNOW : mul(col, 0.74));
  for (const s of [-1, 1]) K.box(0.22, 0.62, 0.5, cu + s * (L / 2), y + rise + 0.2, cv, mul(col, 0.6));
}

/** 唐破風の向拝：まん中が丸く盛り上がった小さな屋根と、4 本の柱 */
function karahafu(K: Carpenter, v0: number, w: number, d: number, y: number, col: THREE.Color, edge: THREE.Color, post: THREE.Color) {
  const f = (x: number) => 1.15 * (0.5 + 0.5 * Math.cos(Math.PI * x)) + 0.16 * Math.abs(x) ** 6, n = 14, top = K.winter ? SNOW : col, V = v0 + d;
  for (let i = 0; i < n; i++) {
    const a = -1 + (2 * i) / n, b = -1 + (2 * (i + 1)) / n, ya = y + f(a), yb = y + f(b);
    K.W.poly([[a * w, ya, v0 - 0.6], [b * w, yb, v0 - 0.6], [b * w, yb, V + 0.7], [a * w, ya, V + 0.7]], [0, 1, 0], mul(top, i & 1 ? 0.92 : 1.02));
    K.W.poly([[a * w, ya, V + 0.7], [b * w, yb, V + 0.7], [b * w, yb - 0.34, V + 0.7], [a * w, ya - 0.34, V + 0.7]], [0, 0, 1], edge);
    K.W.poly([[a * w, ya - 0.3, v0], [b * w, yb - 0.3, v0], [b * w, yb - 0.3, V + 0.68], [a * w, ya - 0.3, V + 0.68]], [0, -1, 0], mul(edge, 0.7));
    K.W.poly([[a * w, y - 0.45, V + 0.2], [b * w, y - 0.45, V + 0.2], [b * w, yb - 0.3, V + 0.2], [a * w, ya - 0.3, V + 0.2]], [0, 0, 1], mul(edge, 1.25));
  }
  const g = (u: number) => Math.min(K.F, K.g(u, V)) - 0.3;
  for (const u of [-w * 0.8, -w * 0.32, w * 0.32, w * 0.8]) { K.box(0.32, y - 0.2 - g(u), 0.32, u, (y - 0.2 + g(u)) / 2, V, post); K.box(0.5, 0.24, 0.5, u, g(u) + 0.42, V, STONE); }
  K.box(w * 1.9, 0.34, 0.24, 0, y - 0.55, V, mul(post, 1.05));
  // しめ縄
  for (let i = 0; i < 8; i++) { const a = -1 + i / 4, b = a + 0.25, s = (x: number) => y - 1 - 0.28 * (1 - x * x); K.bar([a * w * 0.3, s(a), V + 0.2], [b * w * 0.3, s(b), V + 0.2], 0.2, 0.2, C(206, 188, 142)); }
}

/** お堂の正面の段（前の地面から床まで） */
function dais(K: Carpenter, w: number, v1: number) {
  const g = K.g(0, v1 + 1.6), n = Math.max(1, Math.min(9, Math.round((K.F - g) / 0.19)));
  for (let i = 0; i < n; i++) K.box(w, 0.6, 0.36, 0, K.F - 0.3 - (i * (K.F - g)) / n - 0.02, v1 + 0.18 + i * 0.32, mul(STONE, 0.94 + 0.1 * hash2(i, 1, 33)));
}

const temple: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, post = mul(c3(k.t), 1), wall = c3(k.w), small = hu < 2, col = c3(k.r);
  K.stone(r, F, 0.35, STONE);
  // 縁の板と、赤い欄干
  if (!small) {
    K.box(2 * hu + 1.8, 0.12, 2 * hv + 1.8, 0, F + 0.42, 0, mul(post, 1.2)); K.box(2 * hu + 1.3, 0.5, 2 * hv + 1.3, 0, F + 0.15, 0, mul(DARK, 1.3));
    for (const [f, L, o] of [['F', hu, hv], ['L', hv, hu], ['R', hv, hu]] as const) for (const s of f === 'F' ? [-1, 1] : [0]) {
      const a = f === 'F' ? (s < 0 ? -L - 0.85 : Math.max(1.8, L * 0.42)) : -L - 0.85, b = f === 'F' ? (s < 0 ? -Math.max(1.8, L * 0.42) : L + 0.85) : L + 0.85, p = (q: number, y: number): P3 => (f === 'F' ? [q, y, o + 0.82] : [(f === 'L' ? -1 : 1) * (o + 0.82), y, q]);
      for (const h of [0.86, 1.16]) K.bar(p(a, F + h), p(b, F + h), 0.08, 0.08, k.ornate ? VERM : post);
      const m = Math.max(1, Math.round((b - a) / 1.6)); for (let i = 0; i <= m; i++) { const q = p(a + ((b - a) * i) / m, F + 0.82); K.box(0.11, 0.8, 0.11, ...q, k.ornate ? VERM : post); }
    }
  }
  const f0 = F + (small ? 0 : 0.48);
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(r, f, f0, () => F + E, { mat: 'board', col: wall, bh: 0.3 });
  // 柱・なげし・組物の帯
  for (const f of ['F', 'L', 'R'] as Side[]) {
    const L = f === 'F' ? hu : hv, n = Math.max(1, Math.round((2 * L) / 2.5) | 1);
    for (let i = 0; i <= n; i++) { const q = K.on(r, f, -L + (2 * L * i) / n, F + E / 2, 0.02); K.box(small ? 0.14 : 0.28, E, small ? 0.14 : 0.28, ...q, post); }
    K.quad(r, f, -L, L, F + E - 0.62, F + E - 0.12, 0.1, k.ornate ? C(62, 118, 108) : mul(post, 0.8));
    // 組物：四角い肘木を並べる。本社は、緑・金・朱・白の色を並べて彩色の感じを出す（模様は写さない）
    const m = Math.round((2 * L) / 0.72); if (!small) for (let i = 0; i < m; i++) { const s = -L + (2 * L * (i + 0.5)) / m; K.quad(r, f, s - 0.2, s + 0.2, F + E - 0.55, F + E - 0.2, 0.2, k.ornate ? [GOLD, C(196, 74, 52), PLASTER, C(74, 108, 150)][i % 4] : mul(post, 1.35)); }
    // しとみ戸・格子戸
    for (let i = 0; i < n; i++) {
      const a = -L + (2 * L * i) / n + 0.24, b = -L + (2 * L * (i + 1)) / n - 0.24, mid = i === (n - 1) / 2 && f === 'F', y0 = f0 + (small ? 0.3 : 0.1), y1 = F + E - 0.95;
      if (y1 - y0 < 0.4) continue;
      K.quad(r, f, a, b, y0, y1, 0.04, mid ? INSIDE : mul(wall, 0.62), mid ? 0.5 : 0.12);
      const g = Math.max(2, Math.round((b - a) / 0.42)); if (!mid) { for (let j = 1; j < g; j++) K.quad(r, f, a + ((b - a) * j) / g - 0.03, a + ((b - a) * j) / g + 0.03, y0, y1, 0.07, mul(post, 1.1)); for (const q of [0.33, 0.66]) K.quad(r, f, a, b, y0 + (y1 - y0) * q - 0.03, y0 + (y1 - y0) * q + 0.03, 0.08, mul(post, 1.1)); }
    }
  }
  irimoya(K, r, F + E, k.pitch!, col, k.ornate ? mul(VERM, 0.8) : mul(post, 0.9), { ov: small ? 0.5 : hu > 6 ? 1.9 : 1.4, gable: k.ornate ? VERM : mul(post, 1.5), lift: small ? 0.12 : 0.4 });
  if (k.porch) { const w = Math.min(4.4, hu * 0.62); karahafu(K, hv, w, 3.2, F + E - 0.35, col, k.ornate ? mul(VERM, 0.85) : mul(post, 0.9), post); dais(K, w * 1.5, hv + 0.9); } else if (!small) dais(K, Math.min(5, hu), hv + 0.9);
};

/** 山門：まん中を道が通り、両わきの間は板で囲う（中の像は暗がりに見える影だけ） */
const gate: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, post = c3(k.t), wall = c3(k.w), mid = Math.max(1.9, hu * 0.3), low = k.two ? 3.7 : E, g = Math.min(K.g(0, hv), K.g(0, -hv), K.g(-hu, 0), K.g(hu, 0)) - 0.3;
  for (const s of [-1, 1]) {
    const q: Rect = s < 0 ? { u0: -hu, u1: -mid, v0: -hv, v1: hv } : { u0: mid, u1: hu, v0: -hv, v1: hv };
    K.stone(q, F + 0.05, 0.3, STONE);
    for (const f of ['F', 'B', s < 0 ? 'R' : 'L', s < 0 ? 'L' : 'R'] as Side[]) K.face(q, f, F, () => F + low, { mat: 'board', col: wall, bh: 0.26 });
    for (const f of ['F', 'B'] as Side[]) { K.quad(q, f, q.u0 + 0.3, q.u1 - 0.3, F + 0.7, F + low - 0.8, 0.03, INSIDE, 0.25); for (let u = q.u0 + 0.45; u < q.u1 - 0.3; u += 0.26) K.quad(q, f, u - 0.03, u + 0.03, F + 0.7, F + low - 0.8, 0.07, mul(post, 1.15)); }
    K.box(q.u1 - q.u0 + 0.4, 0.3, 2 * hv + 0.4, (q.u0 + q.u1) / 2, F + low - 0.1, 0, mul(post, 1.1));
  }
  for (const u of [-hu, -mid, mid, hu]) for (const v of [-hv, 0, hv]) { K.tube(u, v, g, F + low, 0.22, post, 10); K.box(0.62, 0.2, 0.62, u, Math.max(F, K.g(u, v)) + 0.06, v, STONE); }
  // 通りの上の梁と、額（字は入れない）、しめ縄
  for (const v of [-hv, 0, hv]) K.box(2 * mid, 0.42, 0.26, 0, F + low - 0.36, v, mul(post, 1.12));
  K.box(2 * mid, 0.08, 2 * hv, 0, F + low - 0.1, 0, mul(post, 0.8));
  for (const s of [-1, 1]) { K.box(1.9, 0.86, 0.1, 0, F + low + (k.two ? 0.62 : -0.86), s * (hv + (k.two ? 0.5 : 0.22)), GOLD); K.box(1.7, 0.66, 0.12, 0, F + low + (k.two ? 0.62 : -0.86), s * (hv + (k.two ? 0.51 : 0.23)), C(40, 62, 56)); }
  // 大きな丸い提灯（字なし）
  K.P.add(new THREE.CylinderGeometry(0.42, 0.42, 1.1, 12).translate(0, F + low - 1.15, 0), C(196, 62, 46), 0.35);
  let y = F + low;
  if (k.two) {
    // 2 階：縁と欄干、板の壁
    K.box(2 * hu + 1.9, 0.16, 2 * hv + 1.9, 0, y + 0.16, 0, mul(post, 1.2)); K.box(2 * hu + 0.8, 0.5, 2 * hv + 0.8, 0, y - 0.06, 0, mul(post, 0.85));
    const R: Rect = { u0: -hu + 0.4, u1: hu - 0.4, v0: -hv + 0.4, v1: hv - 0.4 };
    for (const f of ['F', 'B', 'L', 'R'] as Side[]) { K.face(R, f, y + 0.2, () => F + E, { mat: 'board', col: wall, bh: 0.26 }); const L = f === 'F' || f === 'B' ? R.u1 : R.v1, n = Math.round(L / 1.2); for (let i = 0; i < n; i++) { const s = -L + (2 * L * (i + 0.5)) / n; K.quad(R, f, s - 0.7, s + 0.7, y + 0.9, F + E - 0.7, 0.04, mul(wall, 0.6)); for (const e of [-0.35, 0, 0.35]) K.quad(R, f, s + e - 0.03, s + e + 0.03, y + 0.9, F + E - 0.7, 0.07, mul(post, 1.3)); } }
    for (const [a, b] of [[[-hu - 0.85, hv + 0.85], [hu + 0.85, hv + 0.85]], [[hu + 0.85, hv + 0.85], [hu + 0.85, -hv - 0.85]], [[hu + 0.85, -hv - 0.85], [-hu - 0.85, -hv - 0.85]], [[-hu - 0.85, -hv - 0.85], [-hu - 0.85, hv + 0.85]]]) {
      for (const h of [0.66, 0.98]) K.bar([a[0], y + h, a[1]], [b[0], y + h, b[1]], 0.08, 0.08, mul(post, 1.3));
      const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.4); for (let i = 0; i < n; i++) K.box(0.1, 0.86, 0.1, a[0] + ((b[0] - a[0]) * i) / n, y + 0.6, a[1] + ((b[1] - a[1]) * i) / n, mul(post, 1.3));
    }
    y = F + E;
  }
  const m = Math.round((2 * hu) / 0.8); for (const f of ['F', 'B'] as Side[]) for (let i = 0; i < m; i++) { const s = -hu + (2 * hu * (i + 0.5)) / m; K.quad(r, f, s - 0.22, s + 0.22, y - 0.5, y - 0.12, 0.1, mul(post, 1.4)); }
  irimoya(K, r, y, k.pitch!, c3(k.r), mul(post, 0.85), { ov: 1.7, gable: mul(post, 1.4), lift: 0.4 });
};

/** ふつうの棟：板か塗り壁、切妻か寄棟、窓と戸。店・お手洗い・シャッターなど */
const house: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, wall = c3(k.w), fr = c3(k.t), p = k.pitch ?? 0.34, two = !!k.two, shut = !!k.shut || !K.open;
  K.stone(r, F, 0.1, STONE);
  if (k.hip) { for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(r, f, F, () => F + E, { mat: k.m, col: wall, k: 0.85 }); hip(K, r, F + E, p, c3(k.r), fr, k.glass ? 1.2 : 0.7); }
  else K.mass(r, F, E, { mat: k.m, col: wall, corner: k.m === 'plain' ? undefined : fr, k: 0.84 }, { col: c3(k.r), edge: fr, pitch: p, along: 'u', ov: two ? 0.8 : 0.6, th: 0.14 });
  // 白い壁に、黒い柱と梁
  if (k.timber) for (const f of ['F', 'B', 'L', 'R'] as Side[]) {
    const L = f === 'F' || f === 'B' ? hu : hv, n = Math.max(2, Math.round(L / 1.1));
    for (let i = 0; i <= n; i++) { const s = -L + (2 * L * i) / n; K.quad(r, f, s - 0.07, s + 0.07, F, F + E, 0.03, fr); }
    for (const y of two ? [0.05, 0.42, 0.52, 0.92] : [0.05, 0.9]) K.quad(r, f, -L, L, F + E * y - 0.08, F + E * y + 0.08, 0.035, fr);
    // 1 階の下半分は黒茶の板
    if (k.stair) K.quad(r, f, -L, L, F, F + E * 0.46, 0.02, mul(fr, 1.35));
  }
  const y1 = F + 1.45;
  if (k.wc) {
    // お手洗い：入口 2 つと、高い所の横長の窓。目隠しの格子
    for (const s of [-1, 1]) { K.quad(r, 'F', s * hu * 0.5 - 0.6, s * hu * 0.5 + 0.6, F, F + 2.05, 0.04, INSIDE, 0.4); K.quad(r, 'F', s * hu * 0.5 - 0.72, s * hu * 0.5 + 0.72, F + 2.05, F + 2.2, 0.05, fr); K.box(1.7, 1.9, 0.08, s * hu * 0.5, F + 0.98, hv + 1.1, mul(wall, 0.9)); }
    K.wins(r, 'B', F + 1.95, Math.max(2, Math.round(hu)), 0.9, 0.4, fr); K.wins(r, 'L', F + 1.95, 1, 1.1, 0.4, fr); K.wins(r, 'R', F + 1.95, 1, 1.1, 0.4, fr);
    if (k.fence) for (let u = -hu - 0.6; u < hu + 0.6; u += 0.24) { const g = K.g(u, hv + 1.9); if (K.td(u, hv + 1.9) > 1.2) K.box(0.09, 1.7, 0.05, u, g + 0.8, hv + 1.9, C(206, 176, 98)); }
  } else if (k.shutter) {
    for (const s of [-0.55, 0.05, 0.62]) { const w = hu * 0.52, a = s * hu - w / 2, b = s * hu + w / 2; for (let y = 0; y < 8; y++) K.quad(r, 'F', a, b, F + 0.1 + y * 0.26, F + 0.34 + y * 0.26, 0.04, mul(C(58, 104, 168), y & 1 ? 0.92 : 1.05)); }
  } else if (k.shop && !shut) {
    // 1 階の店先：開いた間口、台、品物の色の並び、布の庇
    const n = Math.max(2, Math.round(hu / 1.7));
    for (let i = 0; i < n; i++) {
      const a = -hu + (2 * hu * i) / n + 0.25, b = -hu + (2 * hu * (i + 1)) / n - 0.25;
      K.quad(r, 'F', a, b, F + 0.1, F + 2.25, 0.04, INSIDE, 0.75);
      K.box(b - a, 0.78, 0.6, (a + b) / 2, F + 0.39, hv + 0.35, mul(WOOD, 0.9)); goods(K, a, b, F + 0.8, hv + 0.35, i);
    }
    canopy(K, -hu, hu, hv, F + 2.55, 1.5, [C(196, 188, 170), C(150, 60, 48), C(92, 112, 84)][Math.round(hu) % 3]);
  } else if (k.glass) {
    for (const f of ['F', 'L', 'R'] as Side[]) K.wins(r, f, F + 1.55, Math.round((f === 'F' ? hu : hv) / 1.1), 1.75, 2.3, fr, 2);
    K.wins(r, 'B', F + 1.7, 5, 1.6, 1, fr);
  } else {
    K.door(r, 'F', -hu * 0.35, F, 1.6, 2, fr, shut ? mul(fr, 1.4) : C(150, 140, 122), 2, shut ? 0 : 0.6);
    if (shut) { for (const s of [0.1, 0.62]) K.quad(r, 'F', s * hu - 0.6, s * hu + 0.6, F + 1, F + 1.9, 0.04, mul(wall, 0.7)); }
    else { K.wins(r, 'F', y1, 2, 1.5, 0.95, fr, 2, 0, hu); K.wins(r, 'B', y1, Math.max(1, Math.round(hu / 2.4)), 1.5, 0.95, fr); }
    K.wins(r, 'L', y1, 1, 1.2, 0.8, fr); K.wins(r, 'R', y1, 1, 1.2, 0.8, fr);
  }
  if (two) for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.wins(r, f, F + E * 0.72, Math.max(2, Math.round((f === 'F' || f === 'B' ? hu : hv) / 1.7)), 1.5, 0.95, fr, 2);
  if (k.frame) { // 屋根のない、庇の骨組みだけ
    const V = hv + k.frame; for (const u of [-hu, 0, hu]) { const g = K.g(u, V); if (K.td(u, V) > 0.9) K.box(0.1, F + 2.2 - g, 0.1, u, (F + 2.2 + g) / 2, V, mul(WOOD, 0.8)); K.bar([u, F + 2.35, hv], [u, F + 2.15, V], 0.08, 0.08, mul(WOOD, 0.8)); }
    for (const q of [0.3, 1]) K.bar([-hu - 0.2, F + 2.35 - 0.2 * q, hv + k.frame * q], [hu + 0.2, F + 2.35 - 0.2 * q, hv + k.frame * q], 0.07, 0.07, mul(WOOD, 0.8));
  }
  if (k.stair) { // 2 階へ上がる外の階段（正面）
    const n = 14; for (let i = 0; i < n; i++) K.box(0.3, 0.05, 1.5, -hu * 0.1 + i * 0.29, F + 0.1 + (i * E * 0.5) / n, hv + 1, C(120, 118, 114));
    const top = F + E * 0.5; K.box(2.4, 0.1, 1.6, -hu * 0.1 + n * 0.29 + 1.05, top, hv + 1, C(120, 118, 114)); for (const v of [hv + 0.28, hv + 1.75]) { K.bar([-hu * 0.1, F + 1.1, v], [-hu * 0.1 + n * 0.29, top + 1, v], 0.06, 0.06, DARK); K.bar([-hu * 0.1, F + 0.05, v], [-hu * 0.1 + n * 0.29, top - 0.1, v], 0.08, 0.2, DARK); }
    for (const u of [n * 0.29 + 0.1, n * 0.29 + 2.1]) K.box(0.12, top - F + 0.4, 0.12, -hu * 0.1 + u, (top + F) / 2 - 0.2, hv + 1.7, DARK);
  }
  if (k.solar) K.bar([-hu * 0.5, F + E + hv * p * 0.62 + 0.3, hv * 0.42], [hu * 0.5, F + E + hv * p * 0.62 + 0.3, hv * 0.42], 1.6, 0.06, C(40, 52, 82));
};

/** 寄棟の屋根 */
function hip(K: Carpenter, r: Rect, y: number, p: number, col: THREE.Color, edge: THREE.Color, ov: number) {
  const u0 = r.u0 - ov, u1 = r.u1 + ov, v0 = r.v0 - ov, v1 = r.v1 + ov, W = Math.min(u1 - u0, v1 - v0) / 2, Y = y + W * p, cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, long = u1 - u0 >= v1 - v0, top = K.winter ? SNOW : col;
  const A: P3 = long ? [u0 + W, Y, cv] : [cu, Y, v0 + W], B: P3 = long ? [u1 - W, Y, cv] : [cu, Y, v1 - W], e = y - ov * p * 0.2;
  const c = [[u0, e, v0], [u1, e, v0], [u1, e, v1], [u0, e, v1]] as P3[], tops: [P3, P3][] = long ? [[B, A], [B, B], [A, B], [A, A]] : [[A, A], [B, A], [B, B], [A, B]];
  c.forEach((a, i) => {
    const b = c[(i + 1) % 4], [t1, t0] = tops[i], n = Math.max(3, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.6)), mix = (p1: P3, q: P3, k: number): P3 => [p1[0] + (q[0] - p1[0]) * k, p1[1] + (q[1] - p1[1]) * k, p1[2] + (q[2] - p1[2]) * k];
    for (let j = 0; j < n; j++) K.W.poly([mix(a, b, j / n), mix(a, b, (j + 1) / n), mix(t0, t1, (j + 1) / n), mix(t0, t1, j / n)], [0, 1, 0], mul(top, j & 1 ? 0.92 : 1.02));
    K.W.poly([a, b, [b[0], b[1] - 0.2, b[2]], [a[0], a[1] - 0.2, a[2]]], [(a[0] + b[0]) / 2 - cu, 0, (a[2] + b[2]) / 2 - cv], edge);
  });
  K.W.poly(c.map((q) => [q[0], q[1] - 0.2, q[2]] as P3), [0, -1, 0], mul(edge, 0.7));
  if (Math.hypot(B[0] - A[0], B[2] - A[2]) > 0.2) K.bar([A[0], Y + 0.05, A[2]], [B[0], Y + 0.05, B[2]], 0.24, 0.12, mul(top, 0.8));
}
/** 台の上の品物：小さな箱の色の並び（文字・絵はなし） */
function goods(K: Carpenter, a: number, b: number, y: number, v: number, seed: number) {
  const P = [C(196, 84, 62), C(222, 202, 150), C(92, 122, 92), C(206, 160, 74), C(232, 228, 214), C(110, 84, 66)], n = Math.min(16, Math.floor((b - a) / 0.24));
  for (let i = 0; i < n; i++) for (const q of [-0.14, 0.14]) { const h = 0.06 + 0.12 * hash2(i, seed + (q > 0 ? 7 : 0), 34); K.box(0.19, h, 0.22, a + 0.14 + ((b - a - 0.28) * i) / Math.max(1, n - 1), y + h / 2, v + q, P[Math.floor(hash2(i >> 1, seed + (q > 0 ? 3 : 1), 35) * 6)]); }
}
/** 布か板の庇 */
function canopy(K: Carpenter, a: number, b: number, v: number, y: number, d: number, col: THREE.Color) {
  const n = Math.max(1, Math.round((b - a) / 0.9)), top = K.winter ? SNOW : col;
  for (let i = 0; i < n; i++) { const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n; K.W.poly([[p, y, v], [q, y, v], [q, y - 0.42, v + d], [p, y - 0.42, v + d]], [0, 1, 0], mul(top, i & 1 ? 0.92 : 1)); K.W.poly([[p, y - 0.02, v], [q, y - 0.02, v], [q, y - 0.44, v + d], [p, y - 0.44, v + d]], [0, -1, 0], mul(col, 0.6)); K.W.poly([[p, y - 0.42, v + d], [q, y - 0.42, v + d], [q, y - 0.6, v + d], [p, y - 0.6, v + d]], [0, 0, 1], mul(col, 0.85)); }
}

/** 茶屋：前が開いた店先、柱、深い庇、奥の壁、台と長いす、のぼり（字なし） */
const chaya: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, wall = c3(k.w), fr = c3(k.t), roof = c3(k.r), flat = !k.pitch, post = k.log ? C(58, 48, 42) : fr, back: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv * 0.28 }, open = K.open;
  K.stone(r, F, 0.1, STONE);
  // 奥の部屋の壁。店先の間（ま）は開けておく
  for (const f of ['B', 'L', 'R', 'F'] as Side[]) K.face(back, f, F, () => F + E, { mat: k.m, col: wall, k: 0.85 });
  const n = Math.max(2, Math.round((2 * hu) / (k.bay ?? 2.2)));
  for (let i = 0; i <= n; i++) { const u = -hu + (2 * hu * i) / n; for (const v of [hv, hv * 0.28]) if (k.log) K.tube(u, v, F - 0.4, F + E, 0.11, post, 7); else K.box(0.14, E + 0.4, 0.14, u, F + E / 2 - 0.2, v, post); }
  K.box(2 * hu, 0.2, 0.16, 0, F + E - 0.2, hv, post);
  if (open) {
    for (let i = 0; i < n; i++) {
      const a = -hu + (2 * hu * i) / n + 0.2, b = -hu + (2 * hu * (i + 1)) / n - 0.2;
      if (i % 3 !== 2) { K.quad(back, 'F', a, b, F + 0.95, F + 2.1, 0.04, INSIDE, 0.8); K.box(b - a, 0.9, 0.5, (a + b) / 2, F + 0.46, hv * 0.28 + 0.4, mul(WOOD, 0.85)); goods(K, a, b, F + 0.92, hv * 0.28 + 0.4, i); }
      else K.door(back, 'F', (a + b) / 2, F, Math.min(1.7, b - a), 2, fr, C(170, 158, 134), 2, 0.6);
      // 店先の長いす
      if (i % 2 === 0 && K.out) { K.box(b - a - 0.2, 0.06, 0.36, (a + b) / 2, F + 0.42, hv - 0.4, C(168, 60, 48)); for (const e of [-1, 1]) K.box(0.08, 0.4, 0.3, (a + b) / 2 + e * ((b - a) / 2 - 0.35), F + 0.2, hv - 0.4, WOOD); }
    }
    // 夜：店先の明かり（数と明るさは推定）
    for (let i = 0; i < n; i += 2) K.box(0.16, 0.18, 0.16, -hu + (2 * hu * (i + 0.5)) / n, F + E - 0.5, hv - 0.3, C(236, 226, 200), 0.9);
  } else for (let i = 0; i < n; i++) K.quad(back, 'F', -hu + (2 * hu * i) / n + 0.2, -hu + (2 * hu * (i + 1)) / n - 0.2, F + 0.1, F + 2.1, 0.04, mul(wall, 0.72));
  K.wins(back, 'B', F + 1.5, Math.max(2, Math.round(hu / 2)), 1.3, 0.8, fr); K.wins(back, 'L', F + 1.5, 1, 1.1, 0.8, fr); K.wins(back, 'R', F + 1.5, 1, 1.1, 0.8, fr);
  if (flat) {
    // 平らな屋根と、前の幕板
    K.box(2 * hu + 1.2, 0.18, 2 * hv + 1.8, 0, F + E + 0.1, 0.3, K.winter ? SNOW : roof); K.box(2 * hu + 1.24, 0.62, 0.1, 0, F + E + 0.02, hv + 1.2, k.w[0] < 100 ? c3(k.t) : mul(wall, 1.05)); for (const s of [-1, 1]) K.box(0.1, 0.62, 2 * hv + 1.8, s * (hu + 0.6), F + E + 0.02, 0.3, k.w[0] < 100 ? c3(k.t) : mul(wall, 1.05));
    if (k.w[0] < 100) for (let u = -hu; u < hu; u += 0.2) K.box(0.05, 1.9, 0.05, u, F + 1.2, -hv - 0.05, mul(wall, 0.8));
  } else K.roof(r, F + E, { col: roof, edge: k.log ? mul(roof, 0.75) : fr, pitch: k.pitch!, along: 'u', ov: 0.9, th: 0.1, seam: k.log ? 0.3 : 0.5 });
  if (!flat) for (const s of [-1, 1]) K.W.poly([[s * hu, F + E, -hv], [s * hu, F + E, hv], [s * hu, F + E + hv * k.pitch!, 0]], [s, 0, 0], mul(wall, 0.9));
  // 斜面へ張り出すデッキと、白い手すり
  if (k.balcony) {
    const V = hv + 0.9, d = k.balcony, y = F - 0.05; K.box(2 * hu, 0.12, d, 0, y, V + d / 2 - 0.4, mul(WOOD, 0.95));
    for (let i = 0; i <= 6; i++) { const u = -hu + 0.1 + ((2 * hu - 0.2) * i) / 6, g = K.g(u, V + d - 0.6); K.box(0.14, y - g + 0.5, 0.14, u, (y + g) / 2 - 0.2, V + d - 0.6, C(120, 122, 124)); K.box(0.07, 1, 0.07, u, y + 0.5, V + d - 0.45, PLASTER); }
    for (const h of [0.35, 0.7, 1.02]) K.bar([-hu, y + h, V + d - 0.45], [hu, y + h, V + d - 0.45], 0.05, 0.05, PLASTER);
  }
  if (k.big) { const g = K.g(hu + 0.6, hv + 0.8); K.box(0.95, 3.1, 0.12, hu + 0.55, g + 1.85, hv + 0.8, C(236, 234, 226)); for (const s of [-1, 1]) K.box(0.1, 3.6, 0.1, hu + 0.55 + s * 0.52, g + 1.7, hv + 0.8, C(150, 152, 154)); }
  // のぼり：白い竿と布（字なし。お店が開いている日だけ）
  if (open) for (let i = 0; i < (k.nobori ?? 0); i++) {
    const u = ((i + 0.5) / k.nobori! - 0.5) * 2 * hu, v = hv + 1.7, g = K.g(u, v); if (K.td(u, v) < 1.3) continue;
    const col = [C(186, 58, 46), C(226, 220, 204), C(72, 112, 86), C(210, 164, 66)][(i + Math.round(hu)) % 4]; K.tube(u, v, g - 0.1, g + 2.4, 0.02, C(214, 214, 210), 5); K.box(0.46, 1.6, 0.015, u + 0.25, g + 1.52, v, col); K.box(0.48, 0.02, 0.02, u + 0.25, g + 2.34, v, C(214, 214, 210));
  }
  if (K.hb.placeId) return K.sign(r, 'F', 0, F + E + (flat ? 0.05 : -0.42), 2.6, 0.44, true);
};

/** 壁のない屋根：柱 4〜8 本。中に机と長いす */
const openRoof: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, post = c3(k.t), roof = c3(k.r), nu = Math.max(1, Math.round(hu / 1.6)), w = k.steel ? 0.12 : 0.17;
  for (let i = 0; i <= nu; i++) for (const s of [-1, 1]) { const u = -hu + 0.25 + ((2 * hu - 0.5) * i) / nu, v = s * (hv - 0.25), g = K.g(u, v) - 0.3; if (K.td(u, v) < 0.7) continue; if (k.log) K.tube(u, v, g, F + E, 0.09, post, 7); else K.box(w, F + E - g, w, u, (F + E + g) / 2, v, post); }
  for (const s of [-1, 1]) K.box(2 * hu, 0.16, 0.14, 0, F + E - 0.06, s * (hv - 0.25), post);
  for (let i = 0; i <= nu; i++) K.box(0.12, 0.14, 2 * hv, -hu + 0.25 + ((2 * hu - 0.5) * i) / nu, F + E - 0.04, 0, post);
  if (k.hip) hip(K, r, F + E, k.pitch!, roof, mul(post, 0.9), 0.6); else K.roof(r, F + E, { col: roof, edge: k.steel ? mul(roof, 0.8) : post, pitch: k.pitch!, along: 'u', ov: 0.45, th: 0.08, seam: 0.32, ...(k.shed ? { shed: k.shed } : {}) });
  const m = Math.max(1, Math.floor(hu / 2)), log = !!k.steel || !!k.log;
  for (let i = 0; i < m; i++) { const u = (i - (m - 1) / 2) * ((2 * hu) / m), g = K.g(u, 0); if (K.td(u, 0) < 1.6) continue; K.box(1.8, 0.09, 0.8, u, g + 0.7, 0, log ? mul(WOOD, 1.1) : mul(WOOD, 0.95)); K.box(1.3, 0.64, 0.12, u, g + 0.34, 0, mul(WOOD, 0.7)); for (const s of [-1, 1]) { K.box(1.8, 0.07, 0.3, u, g + 0.42, s * 0.78, WOOD); K.box(1.4, 0.4, 0.1, u, g + 0.2, s * 0.78, mul(WOOD, 0.7)); } }
};

/** 白い仏舎利塔：四角い建物の上の、先のとがった白い塔。正面は先のとがった入口 */
const stupa: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, W = C(230, 228, 220), G = (y0: number, y1: number, a: number, b: number, n = 16) => K.P.add(new THREE.CylinderGeometry(b, a, y1 - y0, n).translate(0, F + (y0 + y1) / 2, 0), W);
  K.stone(r, F, 0.3, STONE);
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(r, f, F, () => F + E, { mat: 'plain', col: W });
  K.box(2 * hu + 0.5, 0.26, 2 * hv + 0.5, 0, F + E, 0, mul(W, 0.95)); K.box(2 * hu - 0.8, 0.5, 2 * hv - 0.8, 0, F + E + 0.36, 0, W);
  // 正面の、先のとがったアーチ
  for (let i = 0; i < 9; i++) { const w = 1.5 * Math.sqrt(1 - (i / 9) ** 1.8); K.box(2 * w + 0.36, 0.42, 0.5, 0, F + 1.9 + i * 0.42, hv + 0.1, W); }
  K.quad(r, 'F', -0.95, 0.95, F, F + 2.7, 0.42, INSIDE, 0.3); for (const s of [-1, 1]) K.box(0.4, 3.3, 0.6, s * 1.55, F + 1.65, hv + 0.15, W);
  G(E + 0.6, E + 1.2, 2.5, 2.5); K.P.add(new THREE.SphereGeometry(2.25, 16, 8, 0, 6.2832, 0, Math.PI / 2).translate(0, F + E + 1.2, 0), W); G(E + 3.2, E + 3.8, 0.9, 0.7); for (let i = 0; i < 6; i++) G(E + 3.8 + i * 0.5, E + 4.3 + i * 0.5, 0.62 - i * 0.09, 0.5 - i * 0.09, 10); G(E + 6.8, E + 8.2, 0.08, 0.02, 6);
  if (k.eave) K.box(1.9, 0.4, 0.8, 0, F - 0.05, hv + 0.6, STONE);
};

/** 展望の食堂：丸い白い屋根と、まわりのテラス */
const dome: Draw = (K, k) => {
  const { F } = K, R = 8.6, E = k.eave!, W = c3(k.w), n = 28, P = (a: number, q: number, y: number): P3 => [Math.sin(a) * q, F + y, Math.cos(a) * q], col = K.winter ? SNOW : c3(k.r), lo = K.gMin({ u0: -R, u1: R, v0: -R, v1: R }) - F - 0.4;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832, m = (a + b) / 2, N3: P3 = [Math.sin(m), 0, Math.cos(m)];
    K.W.poly([P(a, 6.6, 0), P(b, 6.6, 0), P(b, 6.6, E), P(a, 6.6, E)], N3, W); K.W.poly([P(a + 0.03, 6.64, 0.8), P(b - 0.03, 6.64, 0.8), P(b - 0.03, 6.64, E - 0.8), P(a + 0.03, 6.64, E - 0.8)], N3, GLASS, 1);
    K.W.poly([P(a, R + 0.2, E), P(b, R + 0.2, E), P(b, 2.2, E + 1.3), P(a, 2.2, E + 1.3)], [0, 1, 0], mul(col, i & 1 ? 0.94 : 1.02)); K.W.poly([P(a, 2.2, E + 1.3), P(b, 2.2, E + 1.3), P(m, 0, E + 1.75)], [0, 1, 0], col);
    K.W.poly([P(a, R + 0.2, E - 0.4), P(b, R + 0.2, E - 0.4), P(b, R + 0.2, E), P(a, R + 0.2, E)], N3, mul(W, 0.95)); K.W.poly([P(a, R, E - 0.38), P(b, R, E - 0.38), P(b, 6.6, E - 0.1), P(a, 6.6, E - 0.1)], [0, -1, 0], mul(W, 0.7));
    // テラスの床・下の壁・手すり
    K.W.poly([P(a, R + 0.4, -0.02), P(b, R + 0.4, -0.02), P(b, 6.5, -0.02), P(a, 6.5, -0.02)], [0, 1, 0], K.winter ? SNOW : C(150, 128, 104)); K.W.poly([P(a, R + 0.4, lo), P(b, R + 0.4, lo), P(b, R + 0.4, 0), P(a, R + 0.4, 0)], N3, C(176, 170, 160));
    for (const h of [1, 0.55]) K.bar(P(a, R + 0.3, h), P(b, R + 0.3, h), 0.05, 0.05, DARK); K.bar(P(a, R + 0.3, 0), P(a, R + 0.3, 1), 0.06, 0.06, DARK);
  }
};

/** 清滝駅：大きな三角の切妻を正面に見せる。上はガラスと縦の格子 */
const agable: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, p = k.pitch!, fr = c3(k.t), wall = c3(k.w), H = E + hu * p;
  K.stone(r, F, 0.1, STONE);
  K.mass(r, F, E, { mat: 'plain', col: wall }, { col: c3(k.r), edge: fr, pitch: p, along: 'v', ov: 1.3, th: 0.2, seam: 0.5 });
  const t = (s: number) => F + H - Math.abs(s) * p;
  for (let u = -hu + 1.4; u < hu - 1.4; u += 0.9) { const a = u, b = u + 0.78, y1 = Math.min(t(a), t(b)) - 0.9; if (y1 > F + 4) K.quad(r, 'F', a, b, F + 4, y1, 0.05, GLASS, 0.8); K.quad(r, 'F', u - 0.07, u + 0.03, F + 3.6, Math.min(t(u - 0.07), t(u + 0.03)) - 0.4, 0.12, fr); }
  // 改札の広い入口
  for (const s of [-1, 0, 1]) K.quad(r, 'F', s * hu * 0.56 - 2, s * hu * 0.56 + 2, F, F + 2.7, 0.06, INSIDE, 0.8);
  K.box(2 * hu, 0.4, 1.8, 0, F + 3.1, hv + 0.9, fr); for (const u of [-hu + 0.3, -hu * 0.28, hu * 0.28, hu - 0.3]) K.box(0.26, 3.1, 0.26, u, F + 1.5, hv + 1.6, fr);
  for (const f of ['L', 'R'] as Side[]) K.wins(r, f, F + 1.9, 6, 1.7, 1.2, fr);
};

/** 高尾山口駅の正面：高さのちがう大きな三角を重ねた、杉の細い板が並ぶ屋根と、黒い柱 */
const kuma: Draw = (K, k) => {
  const { hu, hv, F } = K, E = k.eave!, slat = c3(k.t), top = K.winter ? SNOW : c3(k.r), BLACK = C(38, 38, 40);
  // 折れ屋根：左の低い山と、右の高い山
  const X = [-hu, -hu * 0.42, hu * 0.02, hu * 0.46, hu], Y = [E - 0.8, E + 1.9, E + 0.4, E + 3.4, E - 0.4], V0 = -hv, V1 = hv + 1.4;
  for (let i = 0; i < 4; i++) {
    const a = X[i], b = X[i + 1], ya = F + Y[i], yb = F + Y[i + 1];
    K.W.poly([[a, ya + 0.3, V0], [b, yb + 0.3, V0], [b, yb + 0.3, V1], [a, ya + 0.3, V1]], [0, 1, 0], top); K.W.poly([[a, ya, V0], [b, yb, V0], [b, yb, V1], [a, ya, V1]], [0, -1, 0], mul(slat, 0.55));
    K.W.poly([[a, ya, V1], [b, yb, V1], [b, yb + 0.3, V1], [a, ya + 0.3, V1]], [0, 0, 1], mul(slat, 0.8));
    // 軒裏に、縦に薄い板を並べる
    const n = Math.round((b - a) / 0.34); for (let j = 0; j < n; j++) { const f = (j + 0.5) / n, u = a + (b - a) * f, y = ya + (yb - ya) * f; K.box(0.05, 0.42, V1 - V0 + 0.3, u, y - 0.18, (V0 + V1) / 2, mul(slat, 0.88 + 0.2 * hash2(i, j, 36))); }
  }
  for (const [u, i] of [[-hu * 0.72, 0.5], [hu * 0.02, 1], [hu * 0.76, 0.5]] as const) for (const v of [hv - 0.6, -hv * 0.2]) if (K.td(u, v) > 0.8) K.box(0.34, E + i, 0.34, u, F + (E + i) / 2 - 0.3, v, BLACK);
  // 奥の改札の壁：ガラスと明かり
  const r: Rect = { u0: -hu + 0.4, u1: hu - 0.4, v0: -hv, v1: -hv + 1.6 }; K.face(r, 'F', F, () => F + E - 1, { mat: 'plain', col: C(206, 196, 178) }); K.face(r, 'B', F, () => F + E - 1, { mat: 'plain', col: C(196, 188, 172) }); K.wins(r, 'F', F + 1.6, 7, 2, 2.2, BLACK, 2);
};

/** 白い枠の四角いテラス：柱と梁だけ */
const pergola: Draw = (K, k) => {
  const { hu, hv, F } = K, W = C(222, 222, 216), E = k.eave!, n = 4;
  for (const v of [-hv, hv]) for (let i = 0; i <= n; i++) { const u = -hu + (2 * hu * i) / n; K.box(0.18, E + 0.6, 0.18, u, F + E / 2 - 0.3, v, W); }
  for (const u of [-hu, hu]) for (let i = 1; i < n; i++) { const v = -hv + (2 * hv * i) / n; K.box(0.18, E + 0.6, 0.18, u, F + E / 2 - 0.3, v, W); }
  for (const v of [-hv, hv]) K.box(2 * hu + 0.3, 0.3, 0.2, 0, F + E, v, W); for (const u of [-hu, hu]) K.box(0.2, 0.3, 2 * hv + 0.3, u, F + E, 0, W);
  K.box(2 * hu, 0.08, 2 * hv, 0, F + 0.02, 0, K.winter ? SNOW : C(98, 88, 80));
};

/** 電波塔の建物：白い平屋根の箱と、2 棟目のわきの細い鉄塔（高さ 30 m は推定） */
const boxy: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, W = c3(k.w);
  K.stone(r, F, 0.05, STONE);
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(r, f, F, () => F + E, { mat: 'plain', col: W });
  K.W.poly([[-hu, F + E - 0.3, -hv], [hu, F + E - 0.3, -hv], [hu, F + E - 0.3, hv], [-hu, F + E - 0.3, hv]], [0, 1, 0], K.winter ? SNOW : c3(k.r)); for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.quad(r, f, f === 'F' || f === 'B' ? -hu : -hv, f === 'F' || f === 'B' ? hu : hv, F + E - 0.5, F + E - 0.28, 0.05, mul(W, 0.85));
  K.door(r, 'F', -hu * 0.5, F, 1.2, 2.1, C(150, 152, 154), C(166, 170, 172), 1, 0); K.wins(r, 'F', F + E * 0.6, 2, 1.1, 0.7, C(150, 152, 154), 2, 0, hu); K.wins(r, 'R', F + E * 0.6, 2, 1.1, 0.7, C(150, 152, 154));
  if (E > 5) {
    const H = 30, b = 1.7, u0 = hu - 2.4, v0 = -hv + 2.4, RED = C(186, 66, 50), LEG = [[-1, -1], [1, -1], [1, 1], [-1, 1]], at = (i: number, y: number): P3 => { const w = b * (1 - (0.72 * y) / H); return [u0 + LEG[i % 4][0] * w, F + y, v0 + LEG[i % 4][1] * w]; };
    for (let j = 0; j < 10; j++) for (let i = 0; i < 4; i++) { const y0 = (j * H) / 10, y1 = ((j + 1) * H) / 10, c = j % 2 ? C(226, 226, 222) : RED; K.bar(at(i, y0), at(i, y1), 0.13, 0.13, c); K.bar(at(i, y0), at(i + 1, y1), 0.06, 0.06, c); K.bar(at(i, y1), at(i + 1, y1), 0.06, 0.06, c); }
    for (const [y, a] of [[21, 0.4], [24, 2.2], [26.5, 4], [18, 5.2]]) K.P.add(new THREE.CylinderGeometry(1, 1, 0.5, 14).rotateX(Math.PI / 2).rotateY(a).translate(u0 + Math.sin(a) * 1.5, F + y, v0 + Math.cos(a) * 1.5), C(228, 228, 224));
  }
};

/** 宝形の屋根の小さなお堂（頂に金の玉） */
const hogyo: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, post = c3(k.t), wall = c3(k.w);
  K.stone(r, F, 0.4, STONE);
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) { K.face(r, f, F, () => F + E, { mat: 'board', col: wall, bh: 0.24 }); for (const s of [-1, 0, 1]) { const q = K.on(r, f, s * (hu - 0.05), F + E / 2); if (s) K.box(0.2, E, 0.2, ...q, post); } K.quad(r, f, -hu, hu, F + E - 0.4, F + E - 0.12, 0.08, mul(post, 1.2)); }
  K.quad(r, 'F', -0.9, 0.9, F + 0.15, F + 2.1, 0.05, INSIDE, 0.6); for (let u = -0.75; u < 0.9; u += 0.25) K.quad(r, 'F', u - 0.03, u + 0.03, F + 0.15, F + 2.1, 0.08, post);
  hip(K, r, F + E, 0.62, c3(k.r), mul(post, 0.9), 1); K.P.add(new THREE.SphereGeometry(0.24, 10, 8).translate(0, F + E + (hv + 1) * 0.62 + 0.3, 0), GOLD); dais(K, 1.8, hv);
};

/** みやま山荘：焦げ茶の横板の 2 階建て。緑の金属の切妻、正面の左寄りに切妻の玄関、右寄りに屋根つきの水場、板の通路 */
const miyama: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, wall = c3(k.w), fr = c3(k.t), roof = c3(k.r), LOGC = C(48, 40, 36), GREY = C(150, 152, 150), shut = !K.open;
  K.stone(r, F, 0.12, STONE);
  K.mass(r, F, E, { mat: 'board', col: wall, corner: fr, k: 0.84, bh: 0.19 }, { col: roof, edge: mul(roof, 0.7), pitch: k.pitch!, along: 'u', ov: 0.75, th: 0.13 });
  const SA = C(176, 178, 176);
  // 2 階：正面に大きな窓 4 つ、裏は小さめ
  K.wins(r, 'F', F + 3.72, 4, 1.75, 1.2, SA, 2, -hu + 0.6, hu - 0.6); K.wins(r, 'B', F + 3.75, 4, 1.3, 0.85, SA, 2);
  for (const f of ['L', 'R'] as Side[]) { K.wins(r, f, F + 3.72, 2, 1.3, 0.95, SA, 2); K.wins(r, f, F + 1.5, 2, 1.2, 0.85, SA, 2); }
  K.wins(r, 'B', F + 1.5, 3, 1.2, 0.8, SA, 2);
  // 1 階と 2 階のあいだの、細い金属の庇
  K.box(2 * hu + 0.2, 0.07, 0.75, 0, F + 2.62, hv + 0.36, mul(roof, 0.92));
  // 玄関（北東寄り）：小さな切妻の張り出し
  const pu = -hu * 0.52, pw = 1.25, pv = hv + 1.7, py = F + 2.35, rk = (u: number) => py + 0.75 * (1 - Math.abs(u) / (pw + 0.35));
  for (const s of [-1, 1]) { K.box(0.08, 2.35, 1.7, pu + s * pw, F + 1.17, hv + 0.85, mul(wall, 0.95)); K.W.poly([[pu, rk(0), hv], [pu, rk(0), pv + 0.4], [pu + s * (pw + 0.35), py, pv + 0.4], [pu + s * (pw + 0.35), py, hv]], [s * 0.4, 1, 0], K.winter ? SNOW : roof); K.bar([pu, rk(0) - 0.05, pv + 0.38], [pu + s * (pw + 0.35), py - 0.05, pv + 0.38], 0.07, 0.18, fr); }
  K.W.poly([[pu - pw, py, pv + 0.02], [pu + pw, py, pv + 0.02], [pu, rk(0) - 0.08, pv + 0.02]], [0, 0, 1], mul(wall, 1.05));
  K.box(2 * pw, 0.3, 0.08, pu, F + 2.2, pv, fr);
  for (const s of [-1, 1]) K.box(pw - 0.7, 2.05, 0.06, pu + s * (pw - (pw - 0.7) / 2), F + 1.02, pv, mul(wall, 0.95));
  K.box(1.4, 2.03, 0.04, pu, F + 1.02, pv - 0.05, shut ? mul(fr, 1.2) : C(132, 126, 112), shut ? 0 : 0.5); K.box(0.06, 2.03, 0.06, pu, F + 1.02, pv - 0.02, fr);
  K.wins(r, 'F', F + 1.5, 1, 1.6, 1, SA, 2, pu + pw + 0.4, 1.4);
  // 水場（南西寄り）：黒い柱と小さな屋根、流し、灰色のタンク 2 つ
  const wu = hu * 0.62, w0 = wu - 1.7, w1 = wu + 1.7, wv = hv + 2.1;
  for (const u of [w0, w1]) { const g = Math.min(F, K.g(u, wv)); K.box(0.12, F + 2.25 - g + 0.2, 0.12, u, (F + 2.25 + g - 0.2) / 2, wv, LOGC); }
  K.W.poly([[w0 - 0.25, F + 2.5, hv], [w1 + 0.25, F + 2.5, hv], [w1 + 0.25, F + 2.24, wv + 0.35], [w0 - 0.25, F + 2.24, wv + 0.35]], [0, 1, 0.1], K.winter ? SNOW : mul(roof, 0.95)); K.W.poly([[w0 - 0.25, F + 2.44, hv], [w1 + 0.25, F + 2.44, hv], [w1 + 0.25, F + 2.18, wv + 0.35], [w0 - 0.25, F + 2.18, wv + 0.35]], [0, -1, 0], LOGC); K.box(3.9, 0.12, 0.08, wu, F + 2.2, wv + 0.35, LOGC);
  K.box(1.5, 0.12, 0.5, wu - 0.6, F + 0.82, hv + 0.4, C(186, 190, 190)); for (const s of [-0.65, 0.65]) K.box(0.08, 0.8, 0.4, wu - 0.6 + s, F + 0.4, hv + 0.4, GREY); K.box(0.04, 0.35, 0.04, wu - 0.6, F + 1.02, hv + 0.2, GREY);
  for (const u of [0.55, 1.3]) { K.tube(wu + u, hv + 0.5, F, F + 1.15, 0.34, GREY, 12); K.tube(wu + u, hv + 0.5, F + 1.15, F + 1.24, 0.16, mul(GREY, 0.8), 8); }
  // すき間のある板の通路。斜面へ張り出す所は柱で受ける
  const D0 = hv + 0.05, D1 = hv + 2.35;
  for (let v = D0 + 0.12; v < D1; v += 0.21) if (!(v > pv)) K.box(2 * hu + 0.3, 0.05, 0.16, 0, F - 0.03, v, K.winter ? SNOW : C(142, 128, 108));
  for (let u = -hu; u <= hu + 0.01; u += (2 * hu) / 5) { K.box(0.12, 0.12, D1 - D0, u, F - 0.12, (D0 + D1) / 2, C(98, 86, 72)); const g = K.g(u, D1 - 0.2); if (g < F - 0.25) K.box(0.14, F - g + 0.2, 0.14, u, (F + g - 0.4) / 2, D1 - 0.2, C(98, 86, 72)); }
  // わき：ガスボンベと青いドラム缶
  for (let i = 0; i < 4; i++) { const v = -hv * 0.5 + i * 0.42, g = K.g(hu + 0.4, v); K.tube(hu + 0.4, v, g - 0.1, g + 1.25, 0.18, C(168, 172, 170), 10); K.tube(hu + 0.4, v, g + 1.25, g + 1.4, 0.09, C(140, 60, 50), 8); }
  for (let i = 0; i < 3; i++) { const u = -hu - 0.55, v = -hv * 0.3 + i * 0.68, g = K.g(u, v); K.tube(u, v, g - 0.1, g + 0.88, 0.3, C(46, 92, 156), 12); }
};

/** かまぼこ屋根の、濃い緑の波板の小屋（丹沢山のトイレ） */
const barrel: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, wall = c3(k.w), roof = c3(k.r), n = 10, R = 1.05, at = (i: number, o = 0): [number, number] => { const a = (Math.PI * i) / n; return [-Math.cos(a) * (hv + 0.06 + o), F + E + Math.sin(a) * (R + o)]; };
  K.stone(r, F, 0.1, STONE);
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(r, f, F, () => F + E, { mat: 'tin', col: wall, k: 0.84 });
  const m = Math.round((2 * hu) / 0.3);
  for (let i = 0; i < n; i++) { const [v0, y0] = at(i), [v1, y1] = at(i + 1), nn: P3 = [0, Math.sin((Math.PI * (i + 0.5)) / n), -Math.cos((Math.PI * (i + 0.5)) / n)];
    for (let j = 0; j < m; j++) { const a = -hu - 0.12 + ((2 * hu + 0.24) * j) / m, b = -hu - 0.12 + ((2 * hu + 0.24) * (j + 1)) / m; K.W.poly([[a, y0, v0], [b, y0, v0], [b, y1, v1], [a, y1, v1]], nn, K.winter && i > 1 && i < n - 2 ? SNOW : mul(roof, j & 1 ? 0.84 : 1.04)); }
    for (const s of [-1, 1]) K.W.poly([[s * hu, F + E, 0], [s * hu, y0, v0], [s * hu, y1, v1]], [s, 0, 0], mul(wall, 0.95));
  }
  // 戸 2 つと、低い窓
  for (const s of [-0.55, 0.12]) { K.quad(r, 'F', s * hu - 0.42, s * hu + 0.42, F + 0.02, F + E - 0.02, 0.03, mul(wall, 1.5)); K.quad(r, 'F', s * hu + 0.24, s * hu + 0.32, F + 0.8, F + 0.95, 0.06, STONE); }
  K.quad(r, 'F', hu * 0.55, hu * 0.85, F + 0.85, F + 1.3, 0.04, GLASS, 0.3); K.quad(r, 'B', -0.8, 0.8, F + 1, F + 1.35, 0.04, GLASS, 0.3);
};

/** 土合口駅：灰色の波板の大きな屋根。1 階はコンクリートで、上の横長の窓と、ゴンドラの出入りする大きな口 */
const eki: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, w = c3(k.w), fr = c3(k.t), CONC = C(186, 184, 176);
  K.stone(r, F, 0.1, STONE);
  K.mass(r, F, E, { mat: 'tin', col: w, k: 0.88 }, { col: c3(k.r), edge: fr, pitch: k.pitch!, along: 'u', ov: 1.1, th: 0.22, seam: 0.45 });
  const lo: Rect = { u0: r.u0 - 0.04, u1: r.u1 + 0.04, v0: r.v0 - 0.04, v1: r.v1 + 0.04 };
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(lo, f, F, () => F + 3.2, { mat: 'plain', col: CONC });
  for (const f of ['F', 'B'] as Side[]) K.wins(r, f, F + 5.6, 12, 2.6, 1.3, fr, 2);
  K.wins(lo, 'B', F + 1.7, 9, 1.8, 1, fr); K.wins(lo, 'F', F + 1.7, 4, 1.8, 1, fr, 2, 3.4, hu);
  // 入口：広いガラス戸と庇
  K.quad(lo, 'F', -hu * 0.42 - 3.4, -hu * 0.42 + 3.4, F, F + 2.7, 0.05, INSIDE, 0.8); for (let i = 0; i <= 6; i++) K.quad(lo, 'F', -hu * 0.42 - 3.4 + i * 1.13 - 0.04, -hu * 0.42 - 3.4 + i * 1.13 + 0.04, F, F + 2.7, 0.08, fr);
  K.box(8.6, 0.28, 2.6, -hu * 0.42, F + 3.05, hv + 1.3, fr); for (const s of [-1, 1]) K.box(0.22, 3, 0.22, -hu * 0.42 + s * 3.9, F + 1.45, hv + 2.3, fr);
  // 南西の端：ゴンドラの出入りする口
  const e: Side = K.world(hu, 0)[1] > K.world(-hu, 0)[1] ? 'R' : 'L';
  K.quad(r, e, -hv * 0.72, hv * 0.72, F + 3.4, F + 7.8, 0.06, INSIDE, 0.35); K.quad(r, e, -0.14, 0.14, F + 3.4, F + 7.8, 0.1, fr);
};

/** 谷川岳山岳資料館：道の側に妻を向けた 2 階建て。上は白い横板、下は茶色の横板とガラス戸 */
const shiryo: Draw = (K, k) => {
  const r = boxOf(K), { hu, F } = K, E = k.eave!, fr = c3(k.t), lo: Rect = { u0: r.u0 - 0.05, u1: r.u1 + 0.05, v0: r.v0 - 0.05, v1: r.v1 + 0.05 };
  K.stone(r, F, 0.1, STONE);
  K.mass(r, F, E, { mat: 'board', col: c3(k.w) }, { col: c3(k.r), edge: mul(fr, 0.8), pitch: k.pitch! * 0.8, along: 'v', ov: 0.9, th: 0.18, seam: 0.4 });
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(lo, f, F, () => F + 2.75, { mat: 'board', col: fr });
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.wins(r, f, F + 4.2, f === 'F' || f === 'B' ? 4 : 3, 1.5, 1.05, mul(fr, 0.7), 2);
  K.quad(lo, 'F', -1.7, 1.7, F, F + 2.2, 0.04, INSIDE, 0.7); for (const u of [-1.7, 0, 1.7]) K.quad(lo, 'F', u - 0.05, u + 0.05, F, F + 2.2, 0.07, C(200, 202, 204));
  for (const s of [-1, 1]) K.quad(lo, 'F', s * hu * 0.62 - 1.1, s * hu * 0.62 + 1.1, F + 0.85, F + 2, 0.04, GLASS, 0.7);
  K.wins(lo, 'L', F + 1.45, 2, 1.4, 0.9, mul(fr, 0.7)); K.wins(lo, 'R', F + 1.45, 2, 1.4, 0.9, mul(fr, 0.7));
  dais(K, 3.6, K.hv);
};

/** 谷川岳登山指導センター：クリーム色の平屋と、黒いスレートの切妻、入口の石段 */
const center: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, fr = c3(k.t);
  K.stone(r, F, 0.1, STONE);
  K.mass(r, F, E, { mat: 'plain', col: c3(k.w) }, { col: c3(k.r), edge: mul(fr, 0.8), pitch: k.pitch!, along: 'u', ov: 0.8, th: 0.14 });
  K.door(r, 'F', -hu * 0.2, F, 1.8, 2.1, fr, GLASS, 2, 0.6); K.wins(r, 'F', F + 1.5, 2, 1.8, 1.1, fr, 2, hu * 0.02, hu); K.wins(r, 'F', F + 1.5, 1, 1.6, 1.1, fr, 2, -hu, -hu * 0.42);
  for (const [f, n] of [['B', 3], ['L', 2], ['R', 2]] as const) K.wins(r, f, F + 1.5, n, 1.5, 1, fr);
  K.box(2.8, 0.14, 1.5, -hu * 0.2, F + 2.55, hv + 0.75, mul(fr, 0.8));
  const g = K.g(-hu * 0.2, hv + 1.7), n = Math.max(1, Math.min(6, Math.round((F - g) / 0.19))); for (let i = 0; i < n; i++) K.box(2.4, 0.7, 0.36, -hu * 0.2, F - 0.35 - (i * (F - g)) / n - 0.02, hv + 0.18 + i * 0.34, mul(STONE, 0.94 + 0.1 * hash2(i, 2, 33)));
};

/** 一ノ倉沢の避難小屋とトイレ：草の生えた平らなコンクリートの屋根、白いガラスブロック、丸い壁と石張り */
const bunker: Draw = (K, k) => {
  const r = boxOf(K), { hu, hv, F } = K, E = k.eave!, w = c3(k.w), top = K.winter ? SNOW : c3(k.r), BLOCK = C(222, 232, 230);
  K.stone(r, F, 0.2, STONE);
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(r, f, F, () => F + E, { mat: 'plain', col: w, k: 0.86 });
  // 屋根：厚いコンクリートのふちと、上の草
  const o = 0.55; K.box(2 * hu + 2 * o, 0.42, 2 * hv + 2 * o, 0, F + E + 0.12, 0, mul(w, 1.05)); K.box(2 * hu + 2 * o - 0.5, 0.2, 2 * hv + 2 * o - 0.5, 0, F + E + 0.36, 0, top);
  if (!K.winter) for (let i = 0; i < 70; i++) { const u = (hash2(i, 1, 91) - 0.5) * 2 * (hu + 0.2), v = (hash2(i, 2, 91) - 0.5) * 2 * (hv + 0.2), h = 0.18 + 0.3 * hash2(i, 3, 91); K.box(0.4, h, 0.34, u, F + E + 0.42 + h / 2, v, mul(top, 0.78 + 0.4 * hash2(i, 4, 91)), 0, i); }
  // 石張りの帯：下 1 m
  for (const f of ['F', 'L', 'R'] as Side[]) { const L = f === 'F' ? hu : hv, m = Math.round((2 * L) / 0.62); for (let j = 0; j < 2; j++) for (let i = 0; i < m; i++) { const a = -L + (2 * L * i) / m + 0.03, b = -L + (2 * L * (i + 1)) / m - 0.03; K.quad(r, f, a, b, F + j * 0.5 + 0.02, F + j * 0.5 + 0.47, 0.05, mul(STONE, 0.78 + 0.34 * hash2(i, j, 92))); } }
  // 白いガラスブロックの窓（近くで格子が見える）
  const block = (f: Side, a: number, b: number) => { const n = Math.round((b - a) / 0.4), m = 3; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) K.quad(r, f, a + ((b - a) * i) / n + 0.02, a + ((b - a) * (i + 1)) / n - 0.02, F + 1.2 + j * 0.42, F + 1.58 + j * 0.42, 0.06, mul(BLOCK, 0.94 + 0.1 * hash2(i, j, 93)), 0); };
  block('F', -hu + 0.6, -hu * 0.52); block('F', hu * 0.06, hu * 0.34); block('L', -hv * 0.6, hv * 0.6); block('R', -hv * 0.6, hv * 0.6); block('B', -hu * 0.6, -hu * 0.2); block('B', hu * 0.2, hu * 0.6);
  // 夜も明かりはつかない（無人）
  // 入口：避難小屋（左）と、トイレ 2 つ（右）
  for (const [u, d] of [[-hu * 0.3, 1], [hu * 0.5, 0.7], [hu * 0.82, 0.7]] as const) K.quad(r, 'F', u - d, u + d, F, F + 2.2, 0.07, INSIDE, 0);
  // トイレの前の、丸い目隠しの壁
  const R = 2.3, cu = hu * 0.66, n = 12; for (let i = 0; i < n; i++) { const a = 0.25 + ((Math.PI - 0.5) * (i + 0.5)) / n; K.box((R * (Math.PI - 0.5)) / n + 0.06, 2.3, 0.2, cu + Math.cos(a) * R * 1.15, F + 1.05, hv + 0.35 + Math.sin(a) * R, mul(w, 1.08), 0, Math.PI / 2 - a); }
};

const FORMS: Record<NonNullable<FujiLook['form']>, Draw> = { house, chaya, open: openRoof, temple, gate, stupa, dome, agable, kuma, pergola, box: boxy, hogyo, miyama, barrel, eki, shiryo, center, bunker, ...KISO_FORMS, ...AKA_FORMS };
export function takaoBlock(hb: HutBox, info: BlockInfo, t: Terrain): HutBuild {
  const K = new Carpenter(hb, t, info.front), k = info.def.fj!;
  return K.done(FORMS[k.form ?? 'house'](K, k) ?? undefined);
}
