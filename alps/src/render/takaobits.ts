// 高尾・陣馬の道ばたの物を描く（場所は sim/takaoroad.ts）。形と色は記録の写真を見て作った（写真は使わない）。人の名前・紋・板の字の形は写さない。寸法は推定
import { rubbleFace } from './stonework.ts';
import * as THREE from 'three';
import { hash2 } from '../sim/trees.ts';
import type { RouteBit } from '../sim/routebits.ts';
import type { Buf } from './landmarks.ts';

type V3 = [number, number, number];
export interface BitTools {
  P(o: number, y: number, d: number): V3;
  /** 地面の高さ */
  g(o: number, d: number): number;
  side(k: number): V3;
  fwd(k: number): V3;
  stone(b: Buf, c: V3, hx: number, hy: number, hz: number, yaw: number, col: THREE.Color, seed: number): void;
  seed: number;
}
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const up = (k: number): V3 => [0, k, 0], shade = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
const VERM = C(186, 66, 44), VERM_D = C(150, 52, 36), COPPER = C(104, 146, 128), GRAN = C(164, 162, 156), GRAN_D = C(126, 124, 118), WOOD = C(140, 112, 82), OLD = C(118, 108, 96), DARK = C(58, 48, 42), PAPER = C(240, 232, 210), ROPE = C(206, 190, 146), BARK = C(112, 84, 66), BARK_D = C(88, 64, 50), MOSS = C(96, 108, 66), STEEL = C(196, 200, 202), BLACK = C(42, 42, 44);

export function buildTakaoBit(b: Buf, q: RouteBit, T: BitTools, near: boolean, winter: boolean): void {
  const { P, g, side, fwd, seed: S, stone } = T, y = g(0, 0), L = q.len / 2, H = q.h ?? 1;
  /** 四角すいの小屋根 */
  const cap = (h: number, r: number, rise: number, col: THREE.Color, o = 0, d = 0) => {
    const t = P(o, h + rise, d), k = ([[-r, r], [r, r], [r, -r], [-r, -r]] as const).map(([u, v]) => P(o + u, h, d + v));
    for (let i = 0; i < 4; i++) b.tri(k[i], k[(i + 1) % 4], t, col, 0.92 + 0.05 * i);
    b.box(P(o, h - 0.02, d), side(r), up(0.025), fwd(r), shade(col, 0.8), 1, true);
  };
  /** 横に渡したしめ縄と、白い紙垂 */
  const shime = (w: number, h: number, d: number) => {
    const n = near ? 8 : 3, c = (f: number): V3 => P(-w + 2 * w * f, h - 0.16 * (1 - (2 * f - 1) ** 2), d);
    for (let i = 0; i < n; i++) b.bar(c(i / n), c((i + 1) / n), 0.055, ROPE);
    if (near) for (const f of [0.2, 0.4, 0.6, 0.8]) { const p = c(f); b.box([p[0], p[1] - 0.2, p[2]], side(0.05), up(0.14), fwd(0.006), PAPER, 1, true); }
  };
  switch (q.kind) {
    case 'toro': {
      // 朱の細い柱に、白い格子の火袋と青緑の小さい屋根。日が沈むと灯る
      b.box(P(0, y + 0.06, 0), side(0.15), up(0.14), fwd(0.15), GRAN);
      b.box(P(0, y + 0.75, 0), side(0.05), up(0.65), fwd(0.05), VERM); b.box(P(0, y + 1.4, 0), side(0.15), up(0.03), fwd(0.15), VERM_D, 1, true);
      const h0 = y + 1.43, h1 = y + 1.76, r = 0.12;
      for (const [a, c] of [[[-r, r], [r, r]], [[r, r], [r, -r]], [[r, -r], [-r, -r]], [[-r, -r], [-r, r]]]) b.quad(P(a[0], h0, a[1]), P(c[0], h0, c[1]), P(c[0], h1, c[1]), P(a[0], h1, a[1]), PAPER, 1, 1);
      if (near) for (const o of [-r, r]) for (const d of [-r, r]) b.box(P(o, (h0 + h1) / 2, d), side(0.016), up(0.17), fwd(0.016), VERM);
      cap(h1 + 0.02, 0.25, 0.16, COPPER); b.box(P(0, h1 + 0.2, 0), side(0.02), up(0.05), fwd(0.02), VERM);
      return;
    }
    case 'jomon': {
      // 浄心門：灰茶の木の柱 4 本と、濃い灰の切妻の屋根。額（字なし）としめ縄。左の柱に青緑、右に白の縦の板
      const wd = C(134, 120, 104), lo = Math.min(g(-2.7, 0), g(2.7, 0)), R = C(84, 92, 92), E = lo + H, w = 2.7;
      for (const o of [-w, w]) for (const d of [-0.9, 0.9]) { b.box(P(o, lo + H / 2 - 0.2, d), side(0.17), up(H / 2 + 0.2), fwd(0.17), wd); b.box(P(o, g(o, d) + 0.08, d), side(0.28), up(0.16), fwd(0.28), GRAN); }
      for (const d of [-0.9, 0.9]) { b.box(P(0, E - 0.75, d), side(w + 0.5), up(0.14), fwd(0.1), wd, 1, true); b.box(P(0, E - 0.1, d), side(w + 0.7), up(0.14), fwd(0.12), wd, 1, true); }
      for (const o of [-w, w]) b.box(P(o, E - 0.4, 0), side(0.09), up(0.1), fwd(1.2), wd, 1, true);
      // 屋根：妻は左右。軒の反りは直線 2 段で
      const W = w + 1.35, ys = [0, 0.42, 1.25], ds = [2.15, 1.25, 0];
      for (const s of [-1, 1]) {
        for (let i = 0; i < 2; i++) { const n = near ? 14 : 3; for (let k = 0; k < n; k++) { const a = -W + (2 * W * k) / n, c = -W + (2 * W * (k + 1)) / n, p: V3[] = [P(a, E + ys[i], s * ds[i]), P(c, E + ys[i], s * ds[i]), P(c, E + ys[i + 1], s * ds[i + 1]), P(a, E + ys[i + 1], s * ds[i + 1])]; if (s < 0) p.reverse(); b.quad(p[0], p[1], p[2], p[3], winter ? C(232, 236, 242) : R, k & 1 ? 0.92 : 1.04); } }
        const u: V3[] = [P(-W, E - 0.1, s * 2.1), P(-W, E + 1.05, 0), P(W, E + 1.05, 0), P(W, E - 0.1, s * 2.1)]; if (s < 0) u.reverse(); b.quad(u[0], u[1], u[2], u[3], shade(wd, 0.6));
        b.box(P(0, E - 0.04, s * 2.12), side(W), up(0.07), fwd(0.03), shade(R, 0.8), 1, true);
        for (const e of [-1, 1]) { const p: V3[] = [P(e * (W - 0.4), E, s * 1.3), P(e * (W - 0.4), E + 1.1, 0), P(e * (W - 0.4), E, 0)]; b.tri(p[0], p[1], p[2], wd, 0.9); b.tri(p[2], p[1], p[0], wd, 0.9); }
      }
      b.box(P(0, E + 1.32, 0), side(W + 0.05), up(0.12), fwd(0.16), shade(R, 0.8), 1, true);
      b.box(P(0, E - 0.42, 1.05), side(0.85), up(0.3), fwd(0.05), DARK, 1, true); b.box(P(0, E - 0.42, 1.1), side(0.72), up(0.21), fwd(0.02), C(198, 170, 112));
      shime(w - 0.2, E - 1.05, 0.95);
      b.box(P(-w, lo + 1.9, 1.09), side(0.15), up(0.85), fwd(0.02), COPPER); b.box(P(w, lo + 1.9, 1.09), side(0.13), up(0.75), fwd(0.02), C(232, 230, 222));
      return;
    }
    case 'hashira': return; // 門の柱の当たりだけ
    case 'fuda': {
      // 低い石積みの上に、縦の木札をすき間なく並べた板塀と笠木（字は入れない）
      const n = near ? Math.round(q.len / 0.24) : 5, hw = L / n, a = g(-L, 0), e = g(L, 0), f = (o: number) => a + ((e - a) * (o + L)) / q.len, m = near ? 7 : 3;
      for (let i = 0; i < m; i++) { const o = -L + (q.len * (i + 0.5)) / m; stone(b, P(o, f(o) + 0.16, 0.05), (L / m) * 1.06, 0.3, 0.24, q.yaw, shade(GRAN_D, 0.8 + 0.3 * hash2(S, i, 1)), S + i); }
      for (let i = 0; i < n; i++) { const o = -L + hw * (2 * i + 1); b.box(P(o, f(o) + 0.42 + (H - 0.55) / 2, 0), side(hw * 0.94), up((H - 0.55) / 2), fwd(0.02), shade(C(190, 166, 130), 0.72 + 0.4 * hash2(S, i, 2)), 1); if (near) b.box(P(o, f(o) + 0.42 + (H - 0.55) * 0.52, 0.022), side(hw * 0.1), up((H - 0.55) * 0.34), fwd(0.002), C(70, 60, 52)); }
      for (const o of [-L, 0]) b.box(P(o, f(o) + H / 2, -0.06), side(0.05), up(H / 2 + 0.1), fwd(0.05), DARK);
      const T2 = (o: number, d: number, h: number) => P(o, f(o) + H + h, d), R = C(96, 82, 70);
      b.quad(T2(-L, 0.24, -0.08), T2(L, 0.24, -0.08), T2(L, 0, 0.08), T2(-L, 0, 0.08), R); b.quad(T2(-L, 0, 0.08), T2(L, 0, 0.08), T2(L, -0.24, -0.08), T2(-L, -0.24, -0.08), R, 0.9); b.quad(T2(L, 0.24, -0.09), T2(-L, 0.24, -0.09), T2(-L, -0.24, -0.09), T2(L, -0.24, -0.09), R, 0.5);
      return;
    }
    case 'jizo': {
      // 石像の列：石の台に、丸い頭と、手を合わせた体。red は赤い帽子とよだれかけ
      const rows = q.up ?? 1, n = Math.max(1, Math.round(q.len / 0.72)), one = n === 1;
      for (let r = 0; r < rows; r++) {
        const y1 = y + 0.25 + r * 0.42, d = -r * 0.62; b.box(P(0, (y1 + y - 0.5) / 2, d), side(L), up((y1 - y + 0.5) / 2), fwd(0.32), shade(GRAN_D, 0.92 + 0.06 * r));
        for (let i = 0; i < n; i++) {
          const o = one ? 0 : -L + (q.len * (i + 0.5)) / n, k = H * (0.9 + 0.18 * hash2(S, i, r)), c = shade(C(148, 148, 138), 0.86 + 0.24 * hash2(S, i, r + 5));
          b.box(P(o, y1 + 0.05 * k, d), side(0.2 * k), up(0.06 * k), fwd(0.18 * k), shade(c, 0.85));
          b.tube([P(o, y1 + 0.1 * k, d), P(o, y1 + 0.4 * k, d), P(o, y1 + 0.66 * k, d), P(o, y1 + 0.72 * k, d)], [0.19 * k, 0.17 * k, 0.12 * k, 0.05 * k], near ? 8 : 5, c);
          b.tube([P(o, y1 + 0.7 * k, d), P(o, y1 + 0.76 * k, d), P(o, y1 + 0.86 * k, d), P(o, y1 + 0.95 * k, d), P(o, y1 + k, d)], [0.05 * k, 0.1 * k, 0.12 * k, 0.09 * k, 0.01], near ? 8 : 5, c);
          if (near) b.box(P(o, y1 + 0.47 * k, d + 0.16 * k), side(0.045 * k), up(0.07 * k), fwd(0.03 * k), shade(c, 1.1));
          if (q.look === 'red') { b.tube([P(o, y1 + 0.87 * k, d), P(o, y1 + 0.97 * k, d), P(o, y1 + 1.05 * k, d)], [0.135 * k, 0.12 * k, 0.02], near ? 8 : 5, C(190, 48, 44)); b.box(P(o, y1 + 0.6 * k, d + 0.15 * k), side(0.1 * k), up(0.08 * k), fwd(0.02), C(190, 48, 44)); }
        }
      }
      return;
    }
    case 'tako': {
      // 赤い石のたこ：石の台、丸い頭、短い足 8 本
      const R = C(168, 84, 70), y1 = y + 0.42; b.box(P(0, y + 0.12, 0), side(0.5), up(0.32), fwd(0.45), GRAN);
      b.tube([P(0, y1, 0), P(0, y1 + 0.2, 0), P(0, y1 + 0.5, -0.02), P(0, y1 + 0.78, -0.05), P(0, y1 + 0.94, -0.06), P(0, y1 + 1, -0.06)], [0.24, 0.27, 0.31, 0.29, 0.17, 0.02], 12, R);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283 + 0.2, c = Math.cos(a), s = Math.sin(a); b.tube([P(c * 0.15, y1 + 0.18, s * 0.15), P(c * 0.34, y1 + 0.1, s * 0.34), P(c * 0.42, y1 + 0.03, s * 0.42), P(c * 0.38, y1 + 0.12, s * 0.42)], [0.1, 0.085, 0.06, 0.02], 6, shade(R, 0.95)); }
      for (const o of [-0.12, 0.12]) { b.box(P(o, y1 + 0.52, 0.29), side(0.05), up(0.05), fwd(0.02), C(228, 220, 210)); b.box(P(o, y1 + 0.52, 0.315), side(0.02), up(0.025), fwd(0.01), DARK); } b.bar(P(0, y1 + 0.38, 0.28), P(0, y1 + 0.38, 0.39), 0.05, R);
      return;
    }
    case 'tenchu': {
      // 四角い石の柱の上に、羽を広げた小さい天狗
      b.box(P(0, y + 0.1, 0), side(0.4), up(0.24), fwd(0.4), GRAN_D); b.box(P(0, y + 1.25, 0), side(0.22), up(1), fwd(0.22), GRAN); b.box(P(0, y + 2.28, 0), side(0.28), up(0.05), fwd(0.28), GRAN);
      figure(P, side, up, fwd, b, y + 2.33, 0.95, C(96, 104, 96), near); return;
    }
    case 'tengu': {
      if (q.look === 'black') { b.box(P(0, y + 0.3, 0), side(0.45), up(0.5), fwd(0.45), GRAN); figure(P, side, up, fwd, b, y + 0.8, H - 0.8, C(84, 98, 88), near); return; }
      // 丸太を彫った天狗の顔：黒い頭襟、赤みのある高い鼻、太いまゆ、あごひげ
      const W = C(168, 122, 78), n = near ? 12 : 7;
      b.tube([P(0, y - 0.2, 0), P(0, y + H * 0.42, 0), P(0, y + H * 0.6, 0.02), P(0, y + H * 0.86, 0), P(0, y + H * 0.95, 0), P(0, y + H, 0)], [0.3, 0.3, 0.34, 0.33, 0.28, 0.02], n, W);
      const f = y + H * 0.72; b.tube([P(0, f, 0.28), P(0, f - 0.03, 0.5), P(0, f - 0.02, 0.72)], [0.075, 0.06, 0.035], 7, C(182, 96, 64));
      for (const o of [-1, 1]) { b.bar(P(o * 0.05, f + 0.12, 0.33), P(o * 0.24, f + 0.2, 0.24), 0.035, DARK); b.box(P(o * 0.13, f + 0.05, 0.315), side(0.05), up(0.022), fwd(0.02), C(236, 226, 200)); b.bar(P(o * 0.03, f - 0.16, 0.34), P(o * 0.16, f - 0.2, 0.3), 0.022, DARK); }
      b.tube([P(0, f - 0.22, 0.24), P(0, f - 0.45, 0.28), P(0, f - 0.75, 0.24)], [0.18, 0.13, 0.02], 7, shade(W, 0.72)); b.tube([P(0, y + H * 0.93, 0.16), P(0, y + H * 1.04, 0.18)], [0.1, 0.07], 6, BLACK);
      return;
    }
    case 'osugi': {
      // 杉の大木：すっと立つ幹（縦に裂けた皮は色の縞）、高い所から始まる枝。red は太い根がたこの足のように曲がる。white はしめ縄
      const R = L, n = near ? 14 : 8, h = Math.min(H, 36), lo = Math.min(g(R, 0), g(-R, 0), g(0, R), g(0, -R)) - 0.4;
      const ring = (f: number, r: number, k: number): V3 => { const a = (k / n) * 6.2832, e = 1 + 0.07 * Math.sin(k * 2.7 + S); return P(Math.cos(a) * r * e, lo + (h + y - lo) * f, Math.sin(a) * r * e); }, F = [0, 0.03, 0.09, 0.3, 0.6, 0.95], Rr = [1.45, 1.15, 0.98, 0.8, 0.5, 0.08];
      for (let i = 0; i + 1 < F.length; i++) for (let k = 0; k < n; k++) b.quad(ring(F[i], R * Rr[i], k + 1), ring(F[i], R * Rr[i], k), ring(F[i + 1], R * Rr[i + 1], k), ring(F[i + 1], R * Rr[i + 1], k + 1), hash2(k, S, 4) < 0.5 ? BARK : BARK_D, 0.85 + 0.28 * hash2(k, S, 5));
      if (q.look === 'red') for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.28 + 0.3, r1 = R * (1.6 + 0.6 * hash2(S, k, 6)), c = Math.cos(a), s = Math.sin(a), c2 = Math.cos(a + 0.45), s2 = Math.sin(a + 0.45); b.tube([P(c * R * 0.8, y + 1.3, s * R * 0.8), P(c * R * 1.25, y + 0.55, s * R * 1.25), P(c * r1, g(c * r1, s * r1) + 0.12, s * r1), P(c2 * r1 * 1.25, g(c2 * r1 * 1.25, s2 * r1 * 1.25) - 0.08, s2 * r1 * 1.25)], [0.34, 0.26, 0.17, 0.06], 7, k % 3 ? BARK : MOSS); }
      if (q.look) { const m = near ? 14 : 8, r = R * 1.08; for (let k = 0; k < m; k++) { const a = (k / m) * 6.283, c = ((k + 1) / m) * 6.283; b.bar(P(Math.cos(a) * r, y + 1.95, Math.sin(a) * r), P(Math.cos(c) * r, y + 1.95, Math.sin(c) * r), 0.09, ROPE); if (near && k % 3 === 0) b.box(P(Math.cos(a) * (r + 0.1), y + 1.65, Math.sin(a) * (r + 0.1)), side(0.07), up(0.2), fwd(0.05), PAPER, 1, true); } }
      // 枝葉：杉のとがった形を、段に重ねた円すいで
      const LV = [C(52, 78, 48), C(44, 68, 42), C(62, 88, 52)], tiers = near ? 9 : 6, m = near ? 10 : 7;
      for (let i = 0; i < tiers; i++) {
        const f = 0.42 + (0.56 * i) / tiers, y0 = y + h * f, r = (2.9 + R) * (1 - (i / tiers) * 0.82) * (0.88 + 0.24 * hash2(S, i, 7)), top = P((hash2(S, i, 8) - 0.5) * 0.6, y0 + h * 0.13 + 1, (hash2(S, i, 9) - 0.5) * 0.6);
        for (let k = 0; k < m; k++) { const a = (k / m) * 6.283 + i, c = ((k + 1) / m) * 6.283 + i, e = (j: number) => r * (0.78 + 0.4 * hash2(S + i, j % m, 10)), p = P(Math.cos(a) * e(k), y0 - 0.7 * hash2(S + i, k % m, 11), Math.sin(a) * e(k)), u = P(Math.cos(c) * e(k + 1), y0 - 0.7 * hash2(S + i, (k + 1) % m, 11), Math.sin(c) * e(k + 1)), col = LV[(k + i) % 3]; b.tri(u, p, top, col, 0.9 + 0.2 * hash2(S + i, k, 12)); b.tri(p, u, P(0, y0 + 0.9, 0), col, 0.6); }
      }
      return;
    }
    case 'tanuki': {
      // 信楽焼ふうのたぬき：黒と白。gray は素焼き
      const G2 = q.look === 'gray', D = G2 ? C(140, 122, 106) : C(52, 48, 46), W = G2 ? C(176, 160, 140) : C(224, 218, 204), h = H, n = near ? 10 : 6;
      b.tube([P(0, y - 0.03, 0), P(0, y + 0.12 * h, 0), P(0, y + 0.34 * h, 0.02 * h), P(0, y + 0.54 * h, 0), P(0, y + 0.62 * h, 0)], [0.2 * h, 0.27 * h, 0.27 * h, 0.17 * h, 0.1 * h], n, D);
      b.tube([P(0, y + 0.1 * h, 0.12 * h), P(0, y + 0.3 * h, 0.14 * h), P(0, y + 0.48 * h, 0.08 * h)], [0.12 * h, 0.17 * h, 0.05 * h], n, W);
      b.tube([P(0, y + 0.58 * h, 0), P(0, y + 0.68 * h, 0.01 * h), P(0, y + 0.8 * h, 0), P(0, y + 0.88 * h, 0)], [0.1 * h, 0.19 * h, 0.17 * h, 0.02], n, D); b.box(P(0, y + 0.69 * h, 0.18 * h), side(0.07 * h), up(0.05 * h), fwd(0.05 * h), W); b.box(P(0, y + 0.72 * h, 0.235 * h), side(0.02 * h), up(0.015 * h), fwd(0.01 * h), BLACK);
      for (const o of [-1, 1]) { b.box(P(o * 0.075 * h, y + 0.77 * h, 0.155 * h), side(0.025 * h), up(0.025 * h), fwd(0.012 * h), W); b.tube([P(o * 0.13 * h, y + 0.82 * h, 0), P(o * 0.16 * h, y + 0.93 * h, 0)], [0.05 * h, 0.01], 5, D); b.bar(P(o * 0.2 * h, y + 0.5 * h, 0.03 * h), P(o * 0.27 * h, y + 0.26 * h, 0.12 * h), 0.045 * h, D); b.box(P(o * 0.13 * h, y + 0.04 * h, 0.2 * h), side(0.07 * h), up(0.04 * h), fwd(0.1 * h), D); }
      b.tube([P(0, y + 0.86 * h, 0), P(0, y + 0.88 * h, 0), P(0, y + h, 0)], [0.27 * h, 0.25 * h, 0.02], n, C(178, 148, 96)); // 笠
      return;
    }
    case 'kitsune': {
      const W = C(228, 226, 218), lo = y; b.box(P(0, lo + 0.25, 0), side(0.22), up(0.35), fwd(0.3), GRAN);
      b.tube([P(0, lo + 0.6, -0.1), P(0, lo + 0.8, -0.04), P(0, lo + 1, 0.08), P(0, lo + 1.12, 0.1)], [0.14, 0.13, 0.08, 0.06], 7, W); b.tube([P(0, lo + 1.1, 0.06), P(0, lo + 1.18, 0.12), P(0, lo + 1.14, 0.28)], [0.05, 0.085, 0.015], 6, W);
      for (const o of [-0.05, 0.05]) { b.tube([P(o, lo + 1.2, 0.08), P(o * 1.3, lo + 1.34, 0.07)], [0.03, 0.004], 4, W); b.bar(P(o, lo + 0.95, 0.12), P(o, lo + 0.6, 0.16), 0.03, W); } b.tube([P(0, lo + 0.64, -0.2), P(0, lo + 0.85, -0.32), P(0, lo + 1.15, -0.24)], [0.05, 0.08, 0.01], 6, W);
      return;
    }
    case 'sekihi': {
      if (q.look === 'flower') { // 丹沢山：花びらの形をした、平たい自然石の碑
        const c = C(140, 138, 130), r = (a: number) => L * (0.84 + 0.15 * Math.abs(Math.cos(a * 2.5 + 0.4))), m = y + H * 0.52, n = 30;
        b.box(P(0, y + 0.02, 0), side(L * 0.75), up(0.14), fwd(0.24), GRAN_D);
        for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, e = ((i + 1) / n) * Math.PI * 2, X = (k: number, d: number): V3 => P(Math.cos(k) * r(k), m + Math.sin(k) * r(k) * 1.02, d), Y = (k: number, d: number): V3 => P(Math.cos(k) * r(k) * 0.9, m + Math.sin(k) * r(k) * 0.92, d);
          b.tri(P(0, m, 0.12), Y(a, 0.11), Y(e, 0.11), c, 1.05); b.tri(P(0, m, -0.12), Y(e, -0.11), Y(a, -0.11), c, 0.8);
          b.quad(Y(a, 0.11), X(a, 0.05), X(e, 0.05), Y(e, 0.11), c, 0.96); b.quad(X(a, 0.05), X(a, -0.05), X(e, -0.05), X(e, 0.05), c, 0.86); b.quad(X(a, -0.05), Y(a, -0.11), Y(e, -0.11), X(e, -0.05), c, 0.8); }
        return;
      }
      // 石碑：台石と、頭の丸い板石（gray は角柱。chain はまわりの鎖の柵）
      const c = shade(q.look === 'gray' ? C(150, 150, 146) : C(112, 114, 112), 0.9 + 0.2 * hash2(S, 1, 3)); b.box(P(0, y + 0.08, 0), side(L + 0.18), up(0.24), fwd(0.36), GRAN_D);
      if (q.look === 'gray') { b.box(P(0, y + 0.45, 0), side(L + 0.02), up(0.16), fwd(L), GRAN); b.box(P(0, y + H / 2 + 0.35, 0), side(L * 0.75), up(H / 2 - 0.25), fwd(L * 0.7), c); cap(y + H + 0.1, L * 0.78, 0.12, c); if (near) b.box(P(0, y + H / 2 + 0.4, L * 0.71), side(L * 0.2), up(H * 0.34), fwd(0.004), shade(c, 0.72)); }
      else { b.box(P(0, y + 0.3 + (H - 0.5) / 2, 0), side(L), up((H - 0.5) / 2), fwd(0.1), c); const n = 8; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI, e = ((i + 1) / n) * Math.PI, m = y + H - 0.2, r = 0.26; for (const s of [1, -1]) { const p = [P(0, m, s * 0.1), P(Math.cos(a) * L, m + Math.sin(a) * r, s * 0.1), P(Math.cos(e) * L, m + Math.sin(e) * r, s * 0.1)]; if (s > 0) b.tri(p[0], p[1], p[2], c); else b.tri(p[2], p[1], p[0], c, 0.9); } b.quad(P(Math.cos(a) * L, m + Math.sin(a) * r, 0.1), P(Math.cos(a) * L, m + Math.sin(a) * r, -0.1), P(Math.cos(e) * L, m + Math.sin(e) * r, -0.1), P(Math.cos(e) * L, m + Math.sin(e) * r, 0.1), c, 1.08); } if (near) b.box(P(0, y + H * 0.55, 0.102), side(L * 0.5), up(H * 0.3), fwd(0.003), shade(c, 0.76)); }
      if (q.band === 'chain') { const k = [[-1.5, 1.5], [1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]]; k.forEach(([o, d], i) => { const [o2, d2] = k[(i + 1) % 4], h0 = g(o, d), h1 = g(o2, d2); b.box(P(o, h0 + 0.35, d), side(0.09), up(0.45), fwd(0.09), GRAN); const m = near ? 6 : 2, f = (e: number): V3 => P(o + (o2 - o) * e, h0 + (h1 - h0) * e + 0.66 - 0.16 * (1 - (2 * e - 1) ** 2), d + (d2 - d) * e); for (let j = 0; j < m; j++) b.bar(f(j / m), f((j + 1) / m), 0.02, C(92, 84, 78)); }); }
      return;
    }
    case 'sharin': {
      // 石の柱の上の、回せる黒い石の玉
      b.box(P(0, y + 0.08, 0), side(0.26), up(0.2), fwd(0.26), GRAN_D); b.box(P(0, y + 0.72, 0), side(0.15), up(0.5), fwd(0.15), GRAN);
      b.tube([P(0, y + 1.18, 0), P(0, y + 1.24, 0), P(0, y + 1.3, 0)], [0.12, 0.2, 0.22], 10, GRAN); b.tube([P(0, y + 1.28, 0), P(0, y + 1.34, 0), P(0, y + 1.46, 0), P(0, y + 1.58, 0), P(0, y + 1.64, 0)], [0.03, 0.13, 0.18, 0.13, 0.01], 12, C(48, 48, 50));
      return;
    }
    case 'ishimon': {
      const G2 = C(150, 146, 138); for (const o of [-L * 0.9, L * 0.9]) b.box(P(o, y + H / 2 - 0.2, 0), side(0.22), up(H / 2 + 0.2), fwd(0.22), G2); b.box(P(0, y + H + 0.1, 0), side(L * 1.25), up(0.18), fwd(0.28), G2, 1, true); b.box(P(0, y + H + 0.34, 0), side(L * 1.32), up(0.08), fwd(0.36), shade(G2, 0.92), 1, true); b.box(P(0, y + H - 0.32, 0), side(L * 0.9), up(0.1), fwd(0.12), G2, 1, true);
      return;
    }
    case 'tamagaki': {
      // 石の玉垣：角の柱を並べ、横の石 2 本
      const a = g(-L, 0), e = g(L, 0), f = (o: number) => a + ((e - a) * (o + L)) / q.len, n = near ? Math.max(4, Math.round(q.len / 0.32)) : 3;
      for (let i = 0; i < n; i++) { const o = -L + (q.len * (i + 0.5)) / n, big = i === 0; b.box(P(o, f(o) + H * (big ? 0.55 : 0.45), 0), side(big ? 0.11 : 0.07), up(H * (big ? 0.62 : 0.52)), fwd(big ? 0.11 : 0.07), shade(GRAN, 0.85 + 0.24 * hash2(S, i, 4))); }
      for (const h of [H * 0.35, H * 0.82]) b.bar(P(-L, a + h, 0), P(L, e + h, 0), 0.05, shade(GRAN, 0.95)); b.bar(P(-L, a - 0.02, 0), P(L, e - 0.02, 0), 0.15, GRAN_D);
      return;
    }
    case 'ishigaki': {
      if (q.look === 'white') { const f = (o: number) => Math.min(g(o, 0), g(o, 0.25)) - 0.12; rubbleFace(b, P, L, f, (o) => f(o) + H + 0.1, { yaw: q.yaw, seed: S, size: 0.3, tones: PALE_WALL, near, round: 0.25 }); return; }
      const a = g(-L, 0), e = g(L, 0), rows = Math.max(1, Math.round(H / 0.36)), m = near ? 7 : 3;
      for (let r = 0; r < rows; r++) for (let i = 0; i < m; i++) { const o = -L + (q.len * (i + 0.5 + (r & 1 ? 0.24 : -0.24))) / m; stone(b, P(o, a + ((e - a) * (o + L)) / q.len + (H * (r + 0.4)) / rows, -0.05 * r), (L / m) * 1.12, (H / rows) * 0.58, 0.26, q.yaw, shade(hash2(S, i, r + 20) < 0.3 ? MOSS : GRAN_D, 0.8 + 0.34 * hash2(S, i, r)), S + i * 7 + r * 31); }
      return;
    }
    case 'dai': {
      const n = near ? 22 : 10, lo = Math.min(g(-L, 0), g(L, 0), g(0, L), g(0, -L)) - 0.3, top = y + H; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; stone(b, P(Math.cos(a) * (L - 0.2), (lo + top) / 2, Math.sin(a) * (L - 0.2)), 0.24, (top - lo) / 2 + 0.03, (L * 3.3) / n, q.yaw - a, shade(GRAN, 0.8 + 0.3 * hash2(S, i, 3)), S + i); }
      b.tube([P(0, top - 0.06, 0), P(0, top - 0.05, 0)], [L - 0.15, 0.02], n, winter ? C(232, 236, 242) : C(170, 158, 136));
      return;
    }
    case 'koro': b.box(P(0, y + 0.1, 0), side(0.55), up(0.2), fwd(0.55), GRAN); b.tube([P(0, y + 0.3, 0), P(0, y + 0.5, 0), P(0, y + 0.85, 0), P(0, y + 1.02, 0), P(0, y + 1.08, 0)], [0.24, 0.42, 0.46, 0.38, 0.46], near ? 14 : 8, C(72, 84, 76)); for (const o of [-0.5, 0.5]) b.bar(P(o * 0.9, y + 0.95, 0), P(o * 1.05, y + 1.3, 0), 0.04, C(72, 84, 76)); return;
    case 'iwaya': {
      // 岩屋：丸石を積んだ台の上の岩に、暗い洞が 2 つ。中に石仏と赤い布
      const lo = Math.min(g(-L, 0.8), g(L, 0.8), g(0, 1)) - 0.4, y1 = Math.max(y, lo + 1) + 0.35, R = C(122, 116, 104);
      for (let r = 0, n = Math.max(2, Math.ceil((y1 - lo) / 0.36)); r < n; r++) for (let i = 0; i < 11; i++) stone(b, P(-L + (q.len * (i + 0.5 + (r & 1 ? 0.25 : -0.25))) / 11, lo + ((y1 - lo) * (r + 0.5)) / n, 1.05 - r * 0.04), 0.36, 0.2, 0.32, q.yaw, shade(hash2(S, i, r) < 0.35 ? MOSS : GRAN_D, 0.75 + 0.4 * hash2(S, i, r + 8)), S + i * 5 + r * 17);
      for (const o of [-L * 0.95, 0, L * 0.95]) stone(b, P(o, y1 + H * 0.42, -0.5), 0.95, H * 0.6, 1.3, q.yaw, shade(R, 0.8 + 0.3 * hash2(S, Math.round(o), 2)), S + Math.round(o * 3)); stone(b, P(0, y1 + H * 0.92, -0.6), L * 1.15, H * 0.36, 1.5, q.yaw, shade(R, 0.95), S + 71); stone(b, P(L * 0.3, y1 + H * 1.18, -1.2), L * 0.8, H * 0.3, 1.2, q.yaw, shade(MOSS, 0.9), S + 72);
      for (const o of [-L * 0.47, L * 0.47]) { b.quad(P(o - 1, y1 - 0.05, 0.1), P(o + 1, y1 - 0.05, 0.1), P(o + 0.85, y1 + H * 0.62, 0.1), P(o - 0.85, y1 + H * 0.62, 0.1), C(24, 22, 20)); for (const e of [-0.4, 0.15, 0.5]) { b.tube([P(o + e, y1, 0.35), P(o + e, y1 + 0.42, 0.35), P(o + e, y1 + 0.5, 0.35), P(o + e, y1 + 0.66, 0.35)], [0.12, 0.09, 0.09, 0.02], 7, C(142, 140, 132)); b.box(P(o + e, y1 + 0.36, 0.45), side(0.08), up(0.08), fwd(0.015), C(184, 50, 44)); } }
      return;
    }
    case 'kuruma': {
      // 白い横棒の車止め（道のわきへ開いてある）
      const W = q.look === 'black' ? C(40, 40, 42) : C(226, 226, 220); for (const o of [-L, L]) b.bar(P(o, g(o, 0) - 0.2, 0), P(o, g(o, 0) + 0.95, 0), 0.05, W); for (const h of [0.45, 0.85]) b.bar(P(-L, g(-L, 0) + h, 0), P(L, g(L, 0) + h, 0), 0.04, W); for (const o of [-L / 2, L / 2]) b.box(P(o, y + 0.86, 0.045), side(0.14), up(0.05), fwd(0.004), C(198, 56, 44));
      return;
    }
    case 'guard': {
      // 白いガードレール。green は橋の上で、緑の金網を足す
      const W = C(222, 224, 220), a = g(-L, 0), e = g(L, 0), f = (o: number) => a + ((e - a) * (o + L)) / q.len;
      for (const o of [-L, 0]) b.bar(P(o, f(o) - 0.4, -0.08), P(o, f(o) + 0.78, -0.08), 0.055, shade(W, 0.88)); for (const [h, d] of [[0.72, 0], [0.6, 0.035], [0.48, 0]]) b.bar(P(-L, a + h, d), P(L, e + h, d), 0.05, W);
      if (q.look === 'green') { const G2 = C(66, 118, 88); for (const o of [-L, 0]) b.bar(P(o, f(o), -0.16), P(o, f(o) + 1.5, -0.16), 0.03, G2); b.bar(P(-L, a + 1.5, -0.16), P(L, e + 1.5, -0.16), 0.025, G2); if (near) for (let i = 0; i < 18; i++) { const o = -L + (q.len * i) / 18, u = Math.min(L, o + 1.1); b.bar(P(o, f(o) + 0.3, -0.16), P(u, f(u) + 0.3 + (u - o) * 1.09, -0.16), 0.006, G2); b.bar(P(o, f(o) + 1.5, -0.16), P(u, f(u) + 1.5 - (u - o) * 1.09, -0.16), 0.006, G2); } }
      return;
    }
    case 'lamp': {
      // 青緑の街灯：細い柱と、つり下げた丸い笠。夜に灯る
      const G2 = C(70, 128, 126); b.tube([P(0, y - 0.2, 0), P(0, y + 0.4, 0), P(0, y + 0.45, 0), P(0, y + 3.3, 0)], [0.09, 0.09, 0.05, 0.04], 8, G2); b.bar(P(0, y + 3.25, 0), P(0, y + 3.4, 0.55), 0.03, G2); b.tube([P(0, y + 3.38, 0.55), P(0, y + 3.3, 0.55), P(0, y + 3.16, 0.55)], [0.05, 0.12, 0.24], 10, G2);
      const r = 0.13, h0 = y + 3, h1 = y + 3.17; for (const [a, c] of [[[-r, r], [r, r]], [[r, r], [r, -r]], [[r, -r], [-r, -r]], [[-r, -r], [-r, r]]]) b.quad(P(a[0], h0, 0.55 + a[1]), P(c[0], h0, 0.55 + c[1]), P(c[0], h1, 0.55 + c[1]), P(a[0], h1, 0.55 + a[1]), PAPER, 1, 1); b.quad(P(-r, h0, 0.55 - r), P(r, h0, 0.55 - r), P(r, h0, 0.55 + r), P(-r, h0, 0.55 + r), PAPER, 1, 1);
      return;
    }
    case 'benchi': {
      const B2 = q.look === 'wood' ? C(150, 116, 82) : C(120, 176, 196); for (let i = 0; i < 4; i++) b.box(P(0, y + 0.42, -0.18 + i * 0.12), side(L), up(0.018), fwd(0.05), B2, 1, true); for (let i = 0; i < 3; i++) b.box(P(0, y + 0.56 + i * 0.13, -0.26 - i * 0.025), side(L), up(0.05), fwd(0.015), B2, 1, true); for (const o of [-L + 0.25, L - 0.25]) { b.bar(P(o, g(o, 0.15) - 0.1, 0.15), P(o, y + 0.42, 0.12), 0.03, STEEL); b.bar(P(o, g(o, -0.22) - 0.1, -0.22), P(o, y + 0.9, -0.34), 0.03, STEEL); }
      return;
    }
    case 'kirikabu': { const c = q.look === 'gray' ? GRAN_D : BARK; b.tube([P(0, y - 0.15, 0), P(0, y + 0.4, 0)], [L * 1.08, L], near ? 11 : 7, c); b.tube([P(0, y + 0.4, 0), P(0, y + 0.41, 0)], [L * 0.99, 0.01], near ? 11 : 7, q.look === 'gray' ? GRAN : C(196, 168, 128)); return; }
    case 'kurosaku': {
      if (q.look === 'net') { // 丹沢の鹿柵：黒い網と、鉄の支柱
        const a = g(-L, 0), e = g(L, 0), f = (o: number) => a + ((e - a) * (o + L)) / q.len;
        b.bar(P(-L, a - 0.3, 0), P(-L, a + H + 0.1, 0), 0.028, DARK); for (const h of [0.06, 0.5, 1]) b.bar(P(-L, a + H * h, 0), P(L, e + H * h, 0), 0.012, BLACK);
        const n = near ? 14 : 5; for (let i = 0; i <= n; i++) { const o = -L + (q.len * i) / n; b.bar(P(o, f(o), 0), P(o, f(o) + H, 0), near ? 0.006 : 0.01, BLACK); } if (near) for (let i = 1; i < 9; i++) b.bar(P(-L, a + (H * i) / 9, 0), P(L, e + (H * i) / 9, 0), 0.005, BLACK);
        return;
      }
      const n = near ? Math.round(q.len / 0.16) : 6; for (let i = 0; i < n; i++) { const o = -L + (q.len * (i + 0.5)) / n; b.box(P(o, g(o, 0) + H / 2 - 0.1, 0), side((L / n) * 0.96), up(H / 2 + 0.1), fwd(0.02), BLACK, 0.85 + 0.3 * hash2(S, i, 3)); } b.bar(P(-L, g(-L, 0) + H, 0), P(L, g(L, 0) + H, 0), 0.05, DARK);
      return;
    }
    case 'tobi': {
      // 道いっぱいの浅い流れと、とびとびの平たい石、ところどころ丸太。流れは凍っても、石は出ている
      const W = H / 2 + 0.25, N = 3, WET = winter ? C(176, 190, 196) : C(92, 108, 104), hh = (o: number, d: number) => Math.min(g(o, d), g(0, d) + 0.05) + 0.02;
      for (let i = 0; i < 5; i++) for (let k = 0; k < N; k++) { const o0 = -L + (q.len * i) / 5, o1 = -L + (q.len * (i + 1)) / 5, ww = (o: number) => W * (0.82 + 0.2 * Math.sin((q.x + o) * 1.3)), d = (o: number, j: number) => -ww(o) + (2 * ww(o) * j) / N; b.quad(P(o0, hh(o0, d(o0, k + 1)), d(o0, k + 1)), P(o1, hh(o1, d(o1, k + 1)), d(o1, k + 1)), P(o1, hh(o1, d(o1, k)), d(o1, k)), P(o0, hh(o0, d(o0, k)), d(o0, k)), WET, 0.86 + 0.34 * hash2(S + i, k, 5)); }
      for (let i = 0; i < 4; i++) { const o = -L + (q.len * (i + 0.5)) / 4 + 0.1 * (hash2(S, i, 6) - 0.5), d = (i & 1 ? 0.28 : -0.24) + 0.12 * (hash2(S, i, 7) - 0.5), r = 0.22 + 0.1 * hash2(S, i, 8); stone(b, P(o, g(o, d) + 0.03, d), r, 0.09, r * 0.85, q.yaw + hash2(S, i, 9) * 3, shade(C(158, 154, 144), 0.85 + 0.25 * hash2(S, i, 10)), S + i); }
      for (let i = 0; i < 9; i++) { const o = -L + q.len * hash2(S, i, 11), d = (hash2(S, i, 12) < 0.5 ? -1 : 1) * W * (0.5 + 0.7 * hash2(S, i, 13)), r = 0.1 + 0.18 * hash2(S, i, 14); stone(b, P(o, g(o, d) + r * 0.25, d), r, r * 0.55, r * 0.8, i, shade(hash2(S, i, 15) < 0.35 ? MOSS : C(120, 118, 110), 0.8 + 0.3 * hash2(S, i, 16)), S + i + 40); }
      if (hash2(S, 1, 17) < 0.4) { const o = (hash2(S, 2, 17) - 0.5) * L; b.bar(P(o - 0.2, g(o - 0.2, -W) + 0.06, -W), P(o + 0.2, g(o + 0.2, W) + 0.06, W), 0.085, C(104, 86, 66)); }
      return;
    }
    case 'yuka': {
      // 木のデッキ：板を並べた床（地面に沿う）と、手前の段のふち
      const n = near ? Math.round(q.len / 0.28) : 8, D = H / 2, c0 = C(158, 128, 96);
      for (let i = 0; i < n; i++) { const o0 = -L + (q.len * i) / n + 0.006, o1 = -L + (q.len * (i + 1)) / n - 0.006, c = winter ? C(230, 234, 240) : shade(c0, 0.82 + 0.3 * hash2(S, i, 4)), m = 2; for (let k = 0; k < m; k++) { const d0 = -D + (2 * D * k) / m, d1 = -D + (2 * D * (k + 1)) / m, Y = (o: number, d: number) => g(o, d) + 0.055; b.quad(P(o0, Y(o0, d1), d1), P(o1, Y(o1, d1), d1), P(o1, Y(o1, d0), d0), P(o0, Y(o0, d0), d0), c); } }
      for (const d of [-D, D]) for (let i = 0; i < 4; i++) { const a = -L + (q.len * i) / 4, e = -L + (q.len * (i + 1)) / 4; b.bar(P(a, g(a, d) + 0.03, d), P(e, g(e, d) + 0.03, d), 0.07, shade(c0, 0.7)); }
      return;
    }
    case 'mokusaku': {
      // log 低い丸太の柵（杭と横木 2 段）　green 竹垣
      if (q.look === 'log') {
        const c = C(128, 102, 78), n = Math.max(1, Math.round(q.len / 1.6)), at = (i: number, h: number): V3 => { const o = -L + (q.len * i) / n; return P(o, g(o, 0) + h, 0); };
        for (let i = 0; i <= n; i++) { b.bar(at(i, -0.3), at(i, 0.82), 0.065, shade(c, 0.9)); if (i) for (const h of [0.36, 0.7]) b.bar(at(i - 1, h), at(i, h), 0.045, c); }
        return;
      }
      if (q.look === 'green') {
        const c = C(158, 146, 98), n = near ? Math.round(q.len / 0.09) : 4, y2 = (o: number, h: number) => g(o, 0) + h;
        for (const o of [-L, L]) b.bar(P(o, y2(o, -0.3), 0), P(o, y2(o, 1.5), 0), 0.05, C(104, 80, 58));
        if (near) for (let i = 1; i < n; i++) { const o = -L + (q.len * i) / n; b.bar(P(o, y2(o, 0.05), 0), P(o, y2(o, 1.36 + 0.05 * hash2(S, i, 7)), 0), 0.036, shade(c, 0.86 + 0.26 * hash2(S, i, 8))); }
        else b.quad(P(-L, y2(-L, 0.05), 0), P(L, y2(L, 0.05), 0), P(L, y2(L, 1.38), 0), P(-L, y2(-L, 1.38), 0), c), b.quad(P(L, y2(L, 0.05), 0), P(-L, y2(-L, 0.05), 0), P(-L, y2(-L, 1.38), 0), P(L, y2(L, 1.38), 0), c);
        for (const h of [0.35, 0.8, 1.22]) b.bar(P(-L, y2(-L, h), 0.05), P(L, y2(L, h), 0.05), 0.03, shade(c, 0.78));
        return;
      }
      const c = C(142, 108, 78), a = g(-L, 0), e = g(L, 0), f = (o: number) => a + ((e - a) * (o + L)) / q.len, n = near ? Math.round(q.len / 0.17) : 5;
      for (const o of [-L, L]) b.box(P(o, f(o) + 0.45, 0), side(0.06), up(0.7), fwd(0.06), c); b.bar(P(-L, a + 1.1, 0), P(L, e + 1.1, 0), 0.055, shade(c, 1.08)); b.bar(P(-L, a + 0.2, 0), P(L, e + 0.2, 0), 0.035, c); for (let i = 1; i < n; i++) { const o = -L + (q.len * i) / n; b.box(P(o, f(o) + 0.64, 0), side(0.022), up(0.43), fwd(0.022), c, 0.94); }
      return;
    }
    case 'rokkaku': {
      const c = C(166, 134, 100), k = Array.from({ length: 6 }, (_, i): [number, number] => [Math.cos((i / 6) * 6.283) * L, Math.sin((i / 6) * 6.283) * L]); k.forEach(([o, d], i) => { const [o2, d2] = k[(i + 1) % 6]; b.tri(P(o2, y + 0.42, d2), P(o, y + 0.42, d), P(0, y + 0.42, 0), winter ? C(230, 234, 240) : c, i & 1 ? 0.9 : 1.02); b.quad(P(o2, y - 0.1, d2), P(o, y - 0.1, d), P(o, y + 0.42, d), P(o2, y + 0.42, d2), shade(c, 0.75)); });
      return;
    }
    case 'table': {
      for (let i = 0; i < 3; i++) b.box(P(0, y + 0.7, -0.24 + i * 0.24), side(0.9), up(0.035), fwd(0.11), OLD, 0.9 + 0.1 * i, true); for (const o of [-0.6, 0.6]) b.box(P(o, y + 0.3, 0), side(0.05), up(0.4), fwd(0.26), DARK); for (const s of [-1, 1]) { b.box(P(0, y + 0.41, s * 0.7), side(0.9), up(0.035), fwd(0.13), OLD, 1, true); for (const o of [-0.6, 0.6]) b.box(P(o, y + 0.17, s * 0.7), side(0.05), up(0.24), fwd(0.1), DARK); }
      return;
    }
  }
}
/** 立った天狗の像：高い鼻、背の羽、つえ */
const PALE_WALL = [C(178, 173, 162), C(160, 156, 147), C(140, 137, 130), C(188, 182, 170)];
function figure(P: BitTools['P'], side: BitTools['side'], up: (k: number) => V3, fwd: BitTools['fwd'], b: Buf, y: number, h: number, c: THREE.Color, near: boolean) {
  const n = near ? 9 : 6;
  b.tube([P(0, y, 0), P(0, y + 0.35 * h, 0), P(0, y + 0.55 * h, 0), P(0, y + 0.74 * h, 0), P(0, y + 0.79 * h, 0)], [0.17 * h, 0.13 * h, 0.13 * h, 0.15 * h, 0.05 * h], n, c); b.tube([P(0, y + 0.78 * h, 0), P(0, y + 0.86 * h, 0.01 * h), P(0, y + 0.96 * h, 0), P(0, y + h, 0)], [0.05 * h, 0.085 * h, 0.075 * h, 0.01], n, c);
  b.bar(P(0, y + 0.87 * h, 0.07 * h), P(0, y + 0.88 * h, 0.2 * h), 0.018 * h, c);
  for (const s of [-1, 1]) { b.bar(P(s * 0.13 * h, y + 0.7 * h, 0), P(s * 0.2 * h, y + 0.48 * h, 0.1 * h), 0.035 * h, c); for (let i = 0; i < 3; i++) b.box(P(s * (0.2 + 0.09 * i) * h, y + (0.72 - 0.05 * i) * h, -0.1 * h), side(0.06 * h), up((0.2 - 0.03 * i) * h), fwd(0.012 * h), c, 0.85 + 0.08 * i); }
  b.bar(P(0.22 * h, y, 0.12 * h), P(0.22 * h, y + 0.95 * h, 0.12 * h), 0.014 * h, c, 0.8);
}
