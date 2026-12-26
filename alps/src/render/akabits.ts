// 八ヶ岳の道ばたの物と短い橋を描く（場所は regions/akadake/items.ts）。形と色は記録の写真を見て作った（写真は使わない）。字の形・紋・ロゴは写さない。寸法は推定
import * as THREE from 'three';
import type { RouteBit } from '../sim/routebits.ts';
import type { Span } from '../sim/spans.ts';
import { hash2 } from '../sim/trees.ts';
import type { Buf } from './landmarks.ts';
import type { BitTools } from './takaobits.ts';

type V3 = [number, number, number];
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const up = (k: number): V3 => [0, k, 0], shade = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
/** 朱の板・風雨にさらされた丸太・灰色の安山岩・青い円柱・金色 */
const SHU = C(168, 52, 40), SHU_D = C(118, 38, 32), LOG = C(158, 142, 120), LOG_D = C(118, 102, 84), ISHI = C(150, 148, 144), AO = C(38, 74, 148), KIN = C(212, 172, 66);

export function buildAkaBit(b: Buf, q: RouteBit, T: BitTools, near: boolean): boolean {
  const { P, g, side, fwd, stone, seed: S } = T, y = g(0, 0), H = q.h ?? 1, W = q.len / 2;
  switch (q.kind) {
    case 'onbashira': {
      // 御柱：皮をむいた丸太を 1 本立てる。頭は四角すいに削り、根もとは石で押さえる
      b.tube([P(0, y - 0.35, 0), P(0.01, y + H * 0.5, 0), P(0, y + H - 0.22, 0), P(0, y + H, 0)], [W * 1.05, W * 0.98, W * 0.92, 0.015], near ? 10 : 5, LOG);
      for (let i = 0; i < 6; i++) { const a = i * 1.05, r = 0.14 + 0.08 * hash2(S, i, 5); stone(b, P(Math.cos(a) * 0.27, g(Math.cos(a) * 0.27, Math.sin(a) * 0.27) + r * 0.3, Math.sin(a) * 0.27), r, r * 0.7, r, a, shade(ISHI, 0.75 + 0.3 * hash2(S, i, 6)), S + i); }
      return true;
    }
    case 'iyasaka': {
      // 青い太い円柱。頭に金色の丸い蓋
      const n = near ? 16 : 7;
      b.tube([P(0, y - 0.3, 0), P(0, y + H * 0.88, 0)], [W, W], n, AO);
      b.tube([P(0, y + H * 0.88, 0), P(0, y + H * 0.93, 0), P(0, y + H * 0.98, 0), P(0, y + H, 0)], [W * 1.05, W * 1.02, W * 0.6, 0.01], n, KIN);
      for (let i = 0; i < 9; i++) { const a = i * 0.7, r = 0.15 + 0.1 * hash2(S, i, 5), d = W + 0.12; stone(b, P(Math.cos(a) * d, g(Math.cos(a) * d, Math.sin(a) * d) + r * 0.35, Math.sin(a) * d), r, r * 0.7, r, a, shade(ISHI, 0.75 + 0.3 * hash2(S, i, 6)), S + i); }
      return true;
    }
    case 'akahokora': case 'ishihokora': {
      // 祠：台石の上に箱、前へ張り出した切妻の屋根。赤い板の物と、灰色の石の物
      const red = q.kind === 'akahokora', wall = red ? SHU : ISHI, roof = red ? SHU_D : shade(ISHI, 0.8), D = W * 0.85, f = y + H * 0.2, e = y + H * 0.68, r = y + H;
      b.box(P(0, y + H * 0.04, 0), side(W * 1.15), up(H * 0.16 + 0.12), fwd(D * 1.15), shade(ISHI, 0.72));
      b.box(P(0, (f + e) / 2, 0), side(W * 0.78), up((e - f) / 2), fwd(D * 0.74), wall);
      b.box(P(0, (f + e) / 2, D * 0.75), side(W * 0.46), up((e - f) * 0.36), fwd(0.012), red ? C(74, 34, 30) : shade(ISHI, 0.5));
      if (near) { b.box(P(0, (f + e) / 2, D * 0.77), side(0.012), up((e - f) * 0.36), fwd(0.012), wall, 1.1); for (const s of [-1, 1]) b.box(P(s * W * 0.72, (f + e) / 2, D * 0.86), side(0.03), up((e - f) / 2), fwd(0.03), wall, 0.9); }
      const t = red ? 0.035 : 0.07, X = W * 1.12, Z = D * 1.12;
      for (const s of [-1, 1]) {
        b.quad(P(-X, r, 0), P(-X, e, s * Z), P(X, e, s * Z), P(X, r, 0), roof, s > 0 ? 1.05 : 0.95); b.quad(P(X, r, 0), P(X, e, s * Z), P(-X, e, s * Z), P(-X, r, 0), roof, s > 0 ? 1.05 : 0.95);
        b.box(P(0, e, s * Z), side(X), up(t), fwd(t), roof, 0.9);
        b.tri(P(s * W * 0.78, e, -Z), P(s * W * 0.78, e, Z), P(s * W * 0.78, r, 0), wall, 0.9); b.tri(P(s * W * 0.78, e, Z), P(s * W * 0.78, e, -Z), P(s * W * 0.78, r, 0), wall, 0.9);
      }
      b.box(P(0, r, 0), side(X + 0.03), up(t), fwd(t * 1.4), roof, 1.1);
      return true;
    }
    case 'koori': koori(b, q, T, near); return true;
    case 'boulder': {
      // 苔むした丸い大岩：角の取れた灰色の岩。上を向いた面ほど厚い苔が覆い、すその面は岩の肌が出る
      const lo = Math.min(g(-W, 0), g(W, 0), g(0, W), g(0, -W), y), h = W * (0.58 + 0.34 * hash2(S, 1, 12)), d = W * (0.7 + 0.25 * hash2(S, 2, 12));
      const N = near ? 22 : 11, M = near ? 11 : 6, V = (i: number, j: number): V3 => {
        const a = ((i % N) / N) * Math.PI * 2, f = (j / M) * Math.PI * 0.62, e = 0.72, sx = Math.cos(a), sz = Math.sin(a), k = Math.sin(f) ** e;
        const w = 1 + 0.13 * Math.sin(a * 2 + S % 7 + f) + 0.09 * Math.sin(a * 3 - f * 4 + S % 11) + 0.06 * Math.sin(a * 7 + f * 9 + S % 5);
        return P(Math.sign(sx) * Math.abs(sx) ** e * W * k * w, lo + h * (0.42 + 0.72 * Math.cos(f) * w) - 0.1, Math.sign(sz) * Math.abs(sz) ** e * d * k * w);
      };
      const rock = shade(C(118, 117, 112), 0.82 + 0.3 * hash2(S, 4, 12)), moss = shade(C(78, 102, 44), 0.8 + 0.35 * hash2(S, 5, 12)), edge = 0.52 + 0.22 * hash2(S, 6, 12);
      for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
        const m = j / M + 0.24 * (hash2(i, j, S % 97) - 0.5) + 0.1 * Math.sin(i * 1.3 + (S % 9)), col = rock.clone().lerp(moss, m < edge ? 1 : m < edge + 0.12 ? 0.55 : 0.08), k = 0.9 + 0.2 * hash2(i, j, 41);
        if (j) b.quad(V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j + 1), col, k); else b.tri(V(i, 0), V(i + 1, 1), V(i, 1), col, k);
      }
      return true;
    }
    default: return false;
  }
}

/** 赤岳鉱泉の人工の氷の壁：鉄の管の足場に水をまいて育てる。up 0 足場だけ・1 薄い氷・2 高さ約 15 m の青白い氷の塔 */
const ICE = C(196, 222, 236), ICE_B = C(128, 184, 214), ICE_W = C(236, 243, 247), TUBE = C(150, 154, 156);
function koori(b: Buf, q: RouteBit, T: BitTools, near: boolean) {
  const { P, g, seed: S } = T, W = q.len / 2, D = 2.6, H = q.h ?? 15, y = g(0, 0), full = q.up === 2, X = W - 2;
  // 足場：横 2.2 m・高さ 1.9 m ごとの管と、筋かい
  const nx = Math.round((2 * X) / 2.2), ny = Math.floor(H / 1.9), xs = (i: number) => -X + (2 * X * i) / nx, hy = (j: number) => y + j * 1.9;
  for (const d of [-D * 0.6, D * 0.6]) {
    for (let i = 0; i <= nx; i++) b.bar(P(xs(i), Math.min(g(xs(i), d), y) - 0.2, d), P(xs(i), y + H + 0.7 * hash2(i, S, 3), d), 0.03, TUBE);
    for (let j = 1; j <= ny; j++) b.bar(P(-X - 0.25, hy(j), d), P(X + 0.25, hy(j), d), 0.028, TUBE);
    for (let i = 0; i < nx; i += 2) for (let j = i % 4 ? 1 : 0; j < ny; j += 2) b.bar(P(xs(i), hy(j) + 0.1, d), P(xs(i + 1), hy(j + 1) + 0.1, d), 0.024, TUBE, 0.9);
  }
  for (let i = 0; i <= nx; i++) for (let j = 1; j <= ny; j++) b.bar(P(xs(i), hy(j), -D * 0.6), P(xs(i), hy(j), D * 0.6), 0.024, TUBE, 0.95);
  if (!q.up) return;
  // 氷：縦のひだのある幕が、まわりを包む。下ほど張り出し、足もとは氷の山になる
  const N = near ? 112 : 64, M = near ? 30 : 18, top = (a: number) => H * (full ? 0.97 : 0.62) * (0.82 + 0.18 * hash2(Math.floor((a / Math.PI) * 9), S, 21));
  const flute = (i: number, f: number) => 0.34 * Math.abs(Math.sin(i * 0.9 * (112 / N) + 2.2 * hash2(Math.floor((i * 112) / N / 5), S, 22) + 0.7 * f)) + 0.3 * hash2(Math.floor((i * 112) / N / 3), Math.floor(f * 6), 23);
  const V = (i: number, j: number): V3 => {
    const k = ((i % N) + N) % N, a = (k / N) * Math.PI * 2, f = j / M, c = Math.cos(a), s = Math.sin(a), e = 0.5, sx = Math.sign(c) * Math.abs(c) ** e, sz = Math.sign(s) * Math.abs(s) ** e;
    const out = (full ? 0.75 : 0.2) + (full ? 2.1 : 0.8) * (1 - f) ** 3.2 + flute(k, f) * (full ? 1 : 0.35) - 0.7 * f ** 5, o = sx * (X + out), d = sz * (D * 0.6 + out), base = Math.min(g(o, d), y) - 0.3;
    return P(o, base + (y + top(a) - base) * f, d);
  };
  const tint = (i: number, j: number) => { const r = hash2(Math.floor(((i % N) * 112) / N / 4), Math.floor((j / M) * 5), 24), w = flute(i % N, j / M); return ICE_B.clone().lerp(ICE, 0.35 + 0.65 * r).lerp(ICE_W, Math.min(1, w * 1.1)); };
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    if (!full && hash2(Math.floor((i * 112) / N / 6), 5, S) < 0.3) continue; // 育つ途中は、まだ足場の見える所がある
    b.quad(V(i + 1, j), V(i, j), V(i, j + 1), V(i + 1, j + 1), tint(i, j), 0.94 + 0.1 * hash2(i, j, 25));
  }
  // 頭：ふちより少し低い、雪と氷の面
  if (full) { const c = P(0, y + H * 0.8, 0); for (let i = 0; i < N; i++) b.tri(V(i + 1, M), V(i, M), c, ICE_W, 0.96); }
  // つらら
  const n = near ? 90 : 0;
  for (let i = 0; i < n; i++) { const k = Math.floor(hash2(i, S, 31) * N), j = 5 + Math.floor(hash2(i, S, 32) * (M - 6)), p = V(k, j), L = 0.5 + 1.4 * hash2(i, S, 33), a = (k / N) * Math.PI * 2, o = P(Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14), z = P(0, 0, 0), t: V3 = [p[0] + o[0] - z[0], p[1], p[2] + o[2] - z[2]]; b.tube([t, [t[0], t[1] - L * 0.6, t[2]], [t[0], t[1] - L, t[2]]], [0.09, 0.055, 0.006], 5, ICE); }
}

// ---------------------------------------------------------------- 橋
/** 橋を組む道具（spans.ts） */
export interface SpanTools {
  P(u: number, y: number, v: number): V3; U(k: number): V3; Y(k: number): V3; W(k: number): V3;
  beam(u0: number, u1: number, y: number, v: number, h: number, r: number, col: THREE.Color, k?: number): void;
  log(a: V3, b: V3, r0: number, r1: number, col: THREE.Color, end: THREE.Color): void;
  deck(u: number): number; gy(u: number, v: number): number; top(c: THREE.Color): THREE.Color; hi: boolean; seed: number;
  abut(half: number, back: number, col: THREE.Color, y: number): void;
}
/** 張り替えたばかりの白っぽい板・鉄の赤い塗り・亜鉛めっきの管と金網 */
const NEW = C(214, 196, 160), NEW_D = C(196, 174, 136), NEW_END = C(226, 210, 178), AKA = C(158, 48, 40), AKA_D = C(116, 38, 34), PIPE = C(176, 181, 184), MESH = C(146, 151, 154), CONC = C(150, 146, 136);

/** 八ヶ岳の橋：ita 丸太 2 本に新しい白木の厚い横板（手すりは片側だけの所がある）　akai 赤く塗った鉄の橋　kuda 足場の管の脚と金網の床の橋 */
export function buildAkaSpan(b: Buf, s: Span, T: SpanTools): boolean {
  const { P, U, Y, W, beam, log, deck, gy, top, hi, seed } = T, L = s.len, hw = s.w / 2;
  if (s.style === 'ita') {
    for (const v of [-hw * 0.6, hw * 0.6]) log(P(-0.4, deck(0) - 0.2, v), P(L + 0.4, deck(L) - 0.2, v), 0.125, 0.11, LOG_D, LOG);
    const m = Math.round(L / (hi ? 0.2 : 0.8));
    for (let i = 0; i < m; i++) { const u = (L * (i + 0.5)) / m, q = hash2(i, 5, seed); b.box(P(u, deck(u) - 0.035 + 0.006 * (q - 0.5), 0.03 * (hash2(i, 6, seed) - 0.5)), U(L / m / 2 - (hi ? 0.01 : 0)), Y(0.03), W(hw), top(q > 0.72 ? NEW_D : NEW), 0.9 + 0.18 * hash2(i, 7, seed), true); }
    for (const e of [0, 1]) { const u = e ? L + 0.18 : -0.18, w = hw + 0.2; log(P(u, deck(u) - 0.34, -w), P(u, deck(u) - 0.34, w), 0.13, 0.12, LOG_D, NEW_END); }
    // 手すり：鉄の管（片側だけの橋がある）
    for (const [i, e] of [[0, -1], [1, 1]] as const) if (s.rail[i]) { const h = s.rail[i], n = Math.max(2, Math.round(L / 1.6)); for (let k = 0; k <= n; k++) { const u = (L * k) / n; b.bar(P(u, deck(u) - 0.15, e * hw), P(u, deck(u) + h, e * hw), 0.022, PIPE); } for (const f of [1, 0.55]) beam(0, L, h * f, e * hw, 0.02, 0.02, PIPE); }
    return true;
  }
  if (s.style === 'akai') {
    // 赤い形鋼の桁と手すり、床は縞の入った鉄板（さびて茶色）
    for (const v of [-hw + 0.06, hw - 0.06]) beam(-0.2, L + 0.2, -0.16, v, 0.13, 0.05, AKA_D, 0.9);
    const m = Math.max(2, Math.round(L / 1.5)); for (let i = 0; i < m; i++) beam((L * i) / m + 0.01, (L * (i + 1)) / m - 0.01, -0.02, 0, 0.02, hw, top(C(122, 82, 66)), 0.92 + 0.14 * hash2(i, 4, seed));
    const n = Math.max(3, Math.round(L / 1.5));
    for (const [i, e] of [[0, -1], [1, 1]] as const) { const h = s.rail[i], v = e * (hw - 0.04); if (!h) continue; for (let k = 0; k <= n; k++) { const u = (L * k) / n; b.box(P(u, deck(u) + h / 2 - 0.08, v), U(0.022), Y(h / 2 + 0.08), W(0.022), AKA); } for (const f of [1, 0.52]) beam(-0.02, L + 0.02, h * f, v, 0.024, 0.024, AKA, 1.05); }
    T.abut(hw + 0.2, 0.7, CONC, -0.06);
    return true;
  }
  if (s.style === 'kuda') {
    // 足場の管の門形の脚、金網の床、銀の管の手すり
    const n = Math.max(3, Math.round(L / 1.6));
    for (const v of [-hw, hw]) beam(-0.2, L + 0.2, -0.09, v, 0.025, 0.025, PIPE, 0.95);
    if (hi) { for (let u = 0.03; u < L; u += 0.07) b.bar(P(u, deck(u) - 0.02, -hw), P(u, deck(u) - 0.02, hw), 0.009, top(MESH)); for (let v = -hw; v <= hw + 0.001; v += hw / 3) beam(0, L, -0.03, v, 0.018, 0.006, MESH); }
    else beam(0, L, -0.03, 0, 0.012, hw, top(MESH), 0.8);
    for (let k = 0; k <= n; k++) {
      const u = (L * k) / n;
      for (const [i, e] of [[0, -1], [1, 1]] as const) { const v = e * (hw + 0.03), lo = gy(u, v); b.bar(P(u, Math.min(lo, deck(u)) - 0.3, v), P(u, deck(u) + s.rail[i], v), 0.024, PIPE); }
      if (hi && k < n) { const w = (L * (k + 1)) / n; for (const e of [-1, 1]) { const v = e * (hw + 0.03), l = Math.max(gy(w, v) + 0.05, deck(w) - 1.6); if (deck(u) - l > 0.5) b.bar(P(u, deck(u) - 0.12, v), P(w, l, v), 0.02, PIPE, 0.9); } }
    }
    for (const [i, e] of [[0, -1], [1, 1]] as const) for (const f of [1, 0.55]) beam(-0.05, L + 0.05, s.rail[i] * f, e * (hw + 0.03), 0.022, 0.022, PIPE, 1.05);
    return true;
  }
  return false;
}
