// 中央アルプスの道ばたの物を描く（場所は regions/kisokoma/items.ts）。形と色は記録の写真を見て作った（写真は使わない）。板の字の形・紋は写さない。寸法は推定
import * as THREE from 'three';
import type { RouteBit } from '../sim/routebits.ts';
import { hash2 } from '../sim/trees.ts';
import type { Buf } from './landmarks.ts';
import { hokora } from './summits.ts';
import type { BitTools } from './takaobits.ts';

type V3 = [number, number, number];
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const up = (k: number): V3 => [0, k, 0], shade = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
/** 風雨で灰色になった木・皮をむいた丸太・白木・白っぽい花こう岩 */
const OLD = C(146, 138, 126), LOG = C(184, 176, 160), DEAD = C(178, 172, 160), PALE = C(206, 192, 164), GRAN = C(192, 186, 176);

export function buildKisoBit(b: Buf, q: RouteBit, T: BitTools, near: boolean): boolean {
  const { P, g, side, fwd, stone, seed: S } = T, y = g(0, 0), L = q.len / 2;
  switch (q.kind) {
    case 'senjo': {
      // 看板：左が高い柱、右は積んだ角材にのった低い柱。間に太い横板、足もとに横丸太と石
      const a = -L, c = L, ga = g(a, 0), gc = g(c, 0), n = near ? 8 : 5;
      if (q.look === 'wood') {
        // 枝の残る、白く枯れた太い丸太 2 本。右が低い。間に古い木の板
        for (const [o, gy, h, r] of [[a, ga, 2.15, 0.15], [c, gc, 1.62, 0.17]] as const) {
          const B = (k: number, dx = 0): V3 => P(o + 0.03 * Math.sin(k * 5 + o) + dx, gy + k * h, 0.02 * Math.cos(k * 4 + o));
          b.tube([P(o, gy - 0.3, 0), B(0.3), B(0.7), B(1)], [r * 1.12, r, r * 0.95, r * 0.8], n, DEAD); b.tube([B(0.995), B(1.02)], [r * 0.78, 0.02], n, shade(DEAD, 1.12));
          for (const [k, s, l] of [[0.52, 1, 0.24], [0.74, -1, 0.17], [0.87, 1, 0.13]] as const) b.tube([B(k), P(o + s * Math.sign(o) * (r + l * 0.6), gy + k * h + l * 0.35, 0.05 * s), P(o + s * Math.sign(o) * (r + l), gy + k * h + l * 0.8, 0.07 * s)], [0.045, 0.032, 0.012], near ? 5 : 3, shade(DEAD, 0.9));
          for (let i = 0; i < 5; i++) { const w = i * 1.3 + o, u = o + 0.3 * Math.cos(w), d = 0.3 * Math.sin(w), m = 0.13 + 0.07 * hash2(S, i, 5); stone(b, P(u, g(u, d) + m * 0.4, d), m, m * 0.7, m, w, shade(GRAN, 0.8 + 0.25 * hash2(S, i, 6)), S + i); }
        }
        b.box(P(0, y + 1.02, 0.13), side(L - 0.02), up(0.31), fwd(0.03), shade(OLD, 0.95), 1, true);
        return true;
      }
      b.box(P(a, ga + 1.05, 0), side(0.17), up(1.4), fwd(0.11), DEAD); b.box(P(c, gc + 1.15, 0), side(0.16), up(1.0), fwd(0.11), shade(DEAD, 0.95));
      // 縦の割れ目と、枝のあと
      if (near) for (const [o, gy, h] of [[a, ga, 2.35], [c, gc, 2.05]] as const) { for (let i = 0; i < 4; i++) b.box(P(o - 0.12 + 0.08 * i, gy + h * (0.35 + 0.4 * hash2(S, i, 8)), 0.108), side(0.006), up(0.18 + 0.3 * hash2(S, i, 9)), fwd(0.004), shade(OLD, 0.55)); for (let i = 0; i < 2; i++) b.box(P(o + 0.1 * (i ? 1 : -0.7), gy + h * (0.3 + 0.42 * i), 0.108), side(0.026), up(0.034), fwd(0.006), shade(OLD, 0.5)); }
      for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.box(P(c + (i & 1 ? s * 0.32 : 0.03 * s), gc + 0.05 + i * 0.105, i & 1 ? 0 : s * 0.27), i & 1 ? side(0.075) : side(0.47 + 0.05 * hash2(S, i, 11)), up(0.05), i & 1 ? fwd(0.4) : fwd(0.075), shade(OLD, 0.74 + 0.3 * hash2(S, i * 2 + s, 12)));
      b.box(P(0, y + 1.42, 0.05), side(L + 0.3), up(0.27), fwd(0.07), shade(DEAD, 0.92), 1, true);
      for (const [d, w] of [[0.42, 1.15], [-0.36, 0.9]] as const) b.tube([P(-L * w, g(-L * w, d) + 0.09, d), P(L * w, g(L * w, d) + 0.09, d)], [0.11, 0.1], n, shade(DEAD, 0.86));
      // 前の石の段：平たい白い石を、2 段にばらばらに置く
      for (let i = 0; i < (near ? 26 : 12); i++) { const o = -L * 1.15 + (L * 2.4 * ((i * 7) % 26)) / 26, d = 0.62 + 0.8 * hash2(S, i, 13), w = 0.16 + 0.17 * hash2(S, i, 14); stone(b, P(o, g(o, d) + 0.05 + (d < 0.95 ? 0.1 : 0), d), w * 1.35, 0.09, w * 0.8, 0.3 * (hash2(S, i, 15) - 0.5), shade(GRAN, 0.86 + 0.24 * hash2(S, i, 16)), S + 40 + i); }
      for (let i = 0; i < 9; i++) { const o = -L * 1.1 + (i * L * 2.2) / 8 + 0.2 * hash2(S, i, 3), d = 0.08 + 0.34 * (hash2(S, i, 4) - 0.5), r = 0.12 + 0.12 * hash2(S, i, 5); stone(b, P(o, g(o, d) + r * 0.4, d), r, r * 0.7, r, i, shade(GRAN, 0.8 + 0.3 * hash2(S, i, 6)), S + i); }
      return true;
    }
    case 'hyochu':
      if (q.look === 'white') {
        // 鳥居より高い、白く塗った平たい柱。頭は斜めに切ってある
        const h = q.h ?? 3.3, W = C(226, 224, 216);
        b.box(P(0, y + h / 2 - 0.2, 0), side(0.19), up(h / 2 + 0.2), fwd(0.075), W);
        const k = ([[-0.19, 0.075], [0.19, 0.075], [0.19, -0.075], [-0.19, -0.075]] as const).map(([u, v]) => P(u, y + h, v)), r1 = P(-0.19, y + h + 0.05, 0), r2 = P(0.19, y + h + 0.13, 0);
        b.tri(k[0], k[1], r2, W, 1); b.tri(k[0], r2, r1, W, 1); b.tri(k[2], k[3], r1, W, 0.9); b.tri(k[2], r1, r2, W, 0.9); b.tri(k[1], k[2], r2, W, 0.95); b.tri(k[3], k[0], r1, W, 0.95);
        for (let i = 0; i < 6; i++) { const a = i * 1.05, o = Math.cos(a) * 0.36, d = Math.sin(a) * 0.3; stone(b, P(o, g(o, d) + 0.05, d), 0.15, 0.12, 0.13, a, shade(GRAN, 0.85 + 0.2 * hash2(S, i, 6)), S + i); }
        return true;
      }
      // 白木の四角い標柱。頭は四角すい
      b.box(P(0, y + (q.h ?? 2.3) / 2 - 0.15, 0), side(0.13), up((q.h ?? 2.3) / 2 + 0.15), fwd(0.13), q.look === 'gray' ? OLD : PALE);
      { const h = y + (q.h ?? 2.3), t = P(0, h + (q.look === 'gray' ? 0.2 : 0.14), 0), k = ([[-0.13, 0.13], [0.13, 0.13], [0.13, -0.13], [-0.13, -0.13]] as const).map(([u, v]) => P(u, h, v)); for (let i = 0; i < 4; i++) b.tri(k[i], k[(i + 1) % 4], t, q.look === 'gray' ? OLD : PALE, 0.9 + 0.04 * i); }
      for (let i = 0; i < 6; i++) { const a = i * 1.05, o = Math.cos(a) * 0.3, d = Math.sin(a) * 0.3; stone(b, P(o, g(o, d) + 0.05, d), 0.13, 0.11, 0.12, a, shade(GRAN, 0.85 + 0.2 * hash2(S, i, 6)), S + i); }
      return true;
    case 'marutorii': {
      // 皮をむいた丸太の鳥居：笠木も 1 本の丸太で、貫は細い
      const H = q.h ?? 2.5, n = near ? 9 : 6;
      for (const o of [-L, L]) { b.tube([P(o, g(o, 0) - 0.3, 0), P(o * 0.96, y + H, 0)], [0.13, 0.11], n, LOG); stone(b, P(o, g(o, 0) + 0.04, 0), 0.26, 0.14, 0.26, o, GRAN, S + o); }
      b.tube([P(-L * 1.42, y + H + 0.1, 0), P(0, y + H + 0.06, 0), P(L * 1.42, y + H + 0.1, 0)], [0.12, 0.115, 0.12], n, shade(LOG, 1.05));
      b.tube([P(-L * 1.16, y + H - 0.48, 0), P(L * 1.16, y + H - 0.48, 0)], [0.06, 0.06], n, shade(LOG, 0.94));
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
    case 'himon': {
      // 石を積んで固めた台の前の面に、黒い板がはまる（字は入れない）。板の所の石は抜き、うすい縁石で囲む
      const H = q.h ?? 1.3, n = near ? 5 : 3, lo = Math.min(g(-L, 0), g(L, 0), y) - 0.2, w0 = L * 0.62, y0 = lo + H * 0.42, y1 = lo + H * 1.0;
      for (let r = 0; r < n; r++) for (let i = 0; i < 4; i++) for (const d of [0.34, -0.3]) {
        const w = L * (1 - 0.12 * r / n) / 4, o = -L + w + (i * 2 * L * (1 - 0.06 * r)) / 4 + 0.05 * hash2(S, i, r), h = (H + 0.2) / n, c = lo + h * (r + 0.5);
        if (d > 0 && c + h * 0.4 > y0 && Math.abs(o) < w0) continue;
        stone(b, P(o, c, d * (1 - 0.1 * r / n)), w * 1.25, h * 0.62, 0.34, q.yaw + 0.2 * (hash2(S, i, r + 20) - 0.5), shade(GRAN, 0.66 + 0.3 * hash2(S, i, r + 40)), S + i + r * 9);
      }
      const f = (o: number, k: number, e: number): V3 => P(o, y0 + (y1 - y0) * k, 0.84 - 0.1 * k + e), m = w0 + 0.08, ring: [number, number][] = [[-m, -0.12], [m, -0.12], [m, 1.1], [-m, 1.1]];
      b.quad(f(-m, -0.12, 0), f(m, -0.12, 0), f(m, 1.1, 0), f(-m, 1.1, 0), shade(GRAN, 0.95));
      // 縁石の厚み（後ろの石まで）
      ring.forEach(([o, k], i) => { const [p, l] = ring[(i + 1) % 4], a = f(o, k, 0), c = f(p, l, 0), z = P(p, y0 + (y1 - y0) * l, 0), e = P(o, y0 + (y1 - y0) * k, 0); b.quad(c, a, e, z, shade(GRAN, 0.78)); });
      b.quad(f(-w0, 0, 0.02), f(w0, 0, 0.02), f(w0, 1, 0.02), f(-w0, 1, 0.02), C(56, 56, 60));
      return true;
    }
    case 'hokora': {
      // 岩の間の、灰色の木の小さな祠。手前に石
      const w = q.len, h = q.h ?? 0.95;
      hokora(b, P, q.yaw, y + 0.12, w, w * 0.8, h);
      for (let i = 0; i < 9; i++) { const a = i * 0.7, o = Math.cos(a) * w * 0.95, d = Math.sin(a) * w * 0.85, r = 0.16 + 0.1 * hash2(S, i, 5); stone(b, P(o, g(o, d) + 0.04, d), r, r * 0.7, r, a, shade(GRAN, 0.7 + 0.3 * hash2(S, i, 6)), S + i); }
      return true;
    }
    case 'wareme': case 'iwatunnel': return true; // 岩は hokenrock.ts で描く
    case 'nawa': {
      // 岩から岩へ張った緑のロープと、黄色いロープ
      const H = q.h ?? 0.8, n = near ? 10 : 4;
      for (const [j, col] of [[0, C(46, 142, 112)], [1, C(226, 190, 48)]] as const) {
        const c = (f: number): V3 => { const o = -L + q.len * f, z = j * 0.05; return P(o, Math.max(g(-L, 0) * (1 - f) + g(L, 0) * f + H - 0.09 * j - (0.16 + 0.05 * j) * 4 * f * (1 - f), g(o, z) + 0.05), z); };
        for (let i = 0; i < n; i++) b.bar(c(i / n), c((i + 1) / n), near ? 0.013 : 0.02, col);
      }
      // 岩場の中は岩に巻きつけ、入口は細い丸太の杭に結ぶ
      if (q.look === 'log') for (const o of [-L, 0, L]) b.bar(P(o, g(o, 0) - 0.3, 0), P(o, g(o, 0) + H + 0.12, 0), 0.045, C(122, 104, 82));
      else for (const o of [-L, L]) stone(b, P(o, g(o, 0) + H * 0.36, -0.12), 0.42, H * 0.62, 0.4, q.yaw + o, shade(GRAN, 0.74), S + o * 3);
      return true;
    }
    default: return false;
  }
}
