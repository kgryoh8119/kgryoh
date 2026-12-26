// 中央アルプスの道ばたの物を描く（場所は sim/kisoroad.ts）。形と色は記録の写真を見て作った（写真は使わない）。板の字の形・紋は写さない。寸法は推定
import * as THREE from 'three';
import type { RouteBit } from '../sim/routebits.ts';
import { hash2 } from '../sim/trees.ts';
import type { Buf } from './landmarks.ts';
import type { BitTools } from './takaobits.ts';

type V3 = [number, number, number];
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const up = (k: number): V3 => [0, k, 0], shade = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
/** 風雨で灰色になった木・皮をむいた丸太・白木・白っぽい花こう岩 */
const OLD = C(146, 138, 126), LOG = C(156, 144, 126), PALE = C(206, 192, 164), GRAN = C(192, 186, 176);

export function buildKisoBit(b: Buf, q: RouteBit, T: BitTools, near: boolean): boolean {
  const { P, g, side, fwd, stone, seed: S } = T, y = g(0, 0), L = q.len / 2;
  switch (q.kind) {
    case 'senjo': {
      // 看板：左が高い柱、右は積んだ角材にのった低い柱。間に太い横板、足もとに横丸太と石
      const a = -L, c = L, ga = g(a, 0), gc = g(c, 0);
      b.box(P(a, ga + 1.05, 0), side(0.13), up(1.4), fwd(0.13), OLD); b.box(P(c, gc + 1.1, 0), side(0.12), up(0.98), fwd(0.12), shade(OLD, 0.94));
      for (let i = 0; i < 3; i++) b.box(P(c + (i & 1 ? 0.04 : -0.04), gc + 0.04 + i * 0.13, 0), i & 1 ? side(0.12) : side(0.36), up(0.06), i & 1 ? fwd(0.36) : fwd(0.12), shade(OLD, 0.78 + 0.1 * i));
      b.box(P(0, y + 1.42, 0.05), side(L + 0.18), up(0.27), fwd(0.05), shade(OLD, 0.9), 1, true);
      const n = near ? 6 : 3; for (const [d, w] of [[0.42, 1.15], [-0.36, 0.9]] as const) b.tube([P(-L * w, g(-L * w, d) + 0.09, d), P(L * w, g(L * w, d) + 0.09, d)], [0.11, 0.1], n + 2, LOG);
      for (let i = 0; i < 9; i++) { const o = -L * 1.1 + (i * L * 2.2) / 8 + 0.2 * hash2(S, i, 3), d = 0.08 + 0.34 * (hash2(S, i, 4) - 0.5), r = 0.12 + 0.12 * hash2(S, i, 5); stone(b, P(o, g(o, d) + r * 0.4, d), r, r * 0.7, r, i, shade(GRAN, 0.8 + 0.3 * hash2(S, i, 6)), S + i); }
      return true;
    }
    case 'hyochu':
      // 白木の四角い標柱。頭は四角すい
      b.box(P(0, y + (q.h ?? 2.3) / 2 - 0.15, 0), side(0.13), up((q.h ?? 2.3) / 2 + 0.15), fwd(0.13), q.look === 'gray' ? OLD : PALE);
      { const h = y + (q.h ?? 2.3), t = P(0, h + 0.14, 0), k = ([[-0.13, 0.13], [0.13, 0.13], [0.13, -0.13], [-0.13, -0.13]] as const).map(([u, v]) => P(u, h, v)); for (let i = 0; i < 4; i++) b.tri(k[i], k[(i + 1) % 4], t, q.look === 'gray' ? OLD : PALE, 0.9 + 0.04 * i); }
      for (let i = 0; i < 6; i++) { const a = i * 1.05, o = Math.cos(a) * 0.3, d = Math.sin(a) * 0.3; stone(b, P(o, g(o, d) + 0.05, d), 0.13, 0.11, 0.12, a, shade(GRAN, 0.85 + 0.2 * hash2(S, i, 6)), S + i); }
      return true;
    case 'marutorii': {
      // 皮をむいた丸太の鳥居：笠木も 1 本の丸太で、貫は細い
      const H = q.h ?? 2.5, n = near ? 9 : 6;
      for (const o of [-L, L]) { b.tube([P(o, g(o, 0) - 0.3, 0), P(o * 0.96, y + H, 0)], [0.13, 0.11], n, LOG); stone(b, P(o, g(o, 0) + 0.04, 0), 0.26, 0.14, 0.26, o, GRAN, S + o); }
      b.tube([P(-L * 1.42, y + H + 0.1, 0), P(0, y + H + 0.06, 0), P(L * 1.42, y + H + 0.1, 0)], [0.12, 0.115, 0.12], n, shade(LOG, 1.05));
      b.tube([P(-L * 1.16, y + H - 0.48, 0), P(L * 1.16, y + H - 0.48, 0)], [0.06, 0.06], n, shade(LOG, 0.94));
      // しめ縄
      const m = near ? 8 : 3, c = (f: number): V3 => P(-L * 0.9 + 1.8 * L * f, y + H - 0.66 - 0.14 * (1 - (2 * f - 1) ** 2), 0.02);
      for (let i = 0; i < m; i++) b.bar(c(i / m), c((i + 1) / m), 0.045, C(206, 190, 146));
      return true;
    }
    case 'sekihi': {
      // 自然の石を立てた碑：上がまるく、下ほど太い。足もとに石
      const H = q.h ?? 1, col = shade(GRAN, 0.7 + 0.12 * hash2(S, 1, 7)), lo = y - 0.2;
      for (let i = 0; i < 4; i++) { const w = L * (1 - 0.1 * i) * (i === 3 ? 0.78 : 1), h = (H + 0.2) / 4; b.box(P(0.02 * (i & 1), lo + h * (i + 0.5), 0), side(w), up(h / 2 + 0.01), fwd(0.13 - 0.015 * i), shade(col, 0.94 + 0.04 * i)); }
      for (let i = 0; i < 5; i++) { const o = -L * 1.5 + (i * L * 3) / 4, r = 0.13 + 0.1 * hash2(S, i, 5); stone(b, P(o, g(o, 0.24) + r * 0.4, 0.24), r, r * 0.7, r, i, shade(GRAN, 0.75 + 0.3 * hash2(S, i, 6)), S + i); }
      return true;
    }
    case 'hokoraato': {
      // 石を積んだ、低いコの字の囲い
      for (let i = 0; i < 26; i++) { const w = i % 3, a = hash2(S, i, 5), j = Math.floor(i / 9), o = w === 0 ? -L : w === 1 ? L : -L + 2 * L * a, d = w === 2 ? -0.5 : -0.5 + 0.9 * a, r = 0.17 + 0.09 * hash2(S, i, 6); stone(b, P(o, g(o, d) + r * 0.5 + j * 0.26, d), r * 1.25, r * 0.8, r, i * 1.3, shade(GRAN, 0.72 + 0.36 * hash2(S, i, 7)), S + i); }
      return true;
    }
    case 'ottosei': {
      // 頭をもたげた海の動物のように見える岩：太い胴が起き上がり、先がとがる
      const k = L * 0.9, n = near ? 9 : 6, lo = Math.min(g(-L, 0), y, g(L, 0)) - 0.35;
      b.tube([P(-k * 1.15, lo, 0.05), P(-k * 0.55, lo + k * 0.55, 0), P(0, lo + k * 0.95, -0.03), P(k * 0.4, lo + k * 1.55, 0), P(k * 0.62, lo + k * 2.05, 0.02), P(k * 1.05, lo + k * 2.12, 0.02)], [k * 0.5, k * 0.6, k * 0.6, k * 0.42, k * 0.31, k * 0.1], n, shade(GRAN, 0.86));
      stone(b, P(-k * 0.1, lo + k * 0.35, k * 0.5), k * 0.62, k * 0.4, k * 0.4, q.yaw + 0.3, shade(GRAN, 0.8), S + 3);
      stone(b, P(-k * 0.9, lo + k * 0.3, -k * 0.35), k * 0.6, k * 0.36, k * 0.46, q.yaw - 0.4, shade(GRAN, 0.92), S + 5);
      return true;
    }
    default: return false;
  }
}
