// 2 つのルート（大倉尾根・槍沢）と谷川岳などの道ばたの小物を描く：番号標識・ベンチ・門柱・案内板・柵と蛇口・護岸・石積み・渡し板・ペンキの印。
// 形は記録と案内の写真を見て作った。字は一般的な書体で、電話番号・団体名・ロゴは入れない。寸法は推定
import * as THREE from 'three';
import { hash2 } from '../sim/trees.ts';
import type { BoardLook, RouteBit } from '../sim/routebits.ts';
import type { Buf } from './landmarks.ts';
import { buildTakaoBit } from './takaobits.ts';
import { buildKisoBit } from './kisobits.ts';
import { buildAkaBit } from './akabits.ts';
import { patchMaterial } from './shared.ts';

type V3 = [number, number, number];
type Surf = (x: number, z: number) => number;
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const WOOD = C(134, 110, 84), WOOD_D = C(98, 78, 58), LOG = C(142, 116, 88), CUT = C(188, 162, 126), STEEL = C(150, 154, 156), STEEL_D = C(104, 108, 110), GRANITE = C(172, 168, 160), CONC = C(166, 164, 158);
const PALE_ROCK = C(186, 180, 170), ROCK = C(146, 142, 134), ROCK2 = C(122, 116, 108), PAINT = C(238, 238, 232), WET = C(96, 128, 142);

/** 物の向きの座標：o 正面に向かって横（右が +）、h 高さ、d 正面へ */
function frame(q: RouteBit) {
  const sx = Math.cos(q.yaw), sz = -Math.sin(q.yaw), fx = Math.sin(q.yaw), fz = Math.cos(q.yaw);
  const X = (o: number, d: number): [number, number] => [q.x + sx * o + fx * d, q.z + sz * o + fz * d];
  return {
    X, side: (k: number): V3 => [sx * k, 0, sz * k], fwd: (k: number): V3 => [fx * k, 0, fz * k],
    P: (o: number, y: number, d: number): V3 => { const [x, z] = X(o, d); return [x, y, z]; },
  };
}
/** 字の板の、地・字・ふちの色 */
const BOARD: Record<BoardLook, { bg: string; ink: string; frame: THREE.Color }> = {
  green: { bg: '#23684a', ink: '#f2f2ea', frame: C(150, 126, 96) }, brown: { bg: '#3e2c1e', ink: '#f2ede2', frame: C(62, 44, 30) },
  wood: { bg: '#b8946a', ink: '#2a2018', frame: C(150, 120, 88) }, white: { bg: '#e6e4da', ink: '#26241f', frame: C(206, 204, 196) },
  warn: { bg: '#ecc62e', ink: '#1f1a14', frame: C(176, 180, 182) }, plate: { bg: '#3a2a1e', ink: '#f4efe4', frame: C(176, 180, 182) },
  yellow: { bg: '#e2bc3c', ink: '#26241f', frame: C(120, 100, 60) }, red: { bg: '#a23b2c', ink: '#f2cf3e', frame: C(150, 56, 44) },
  log: { bg: '#8a6a48', ink: '#f2ede2', frame: C(122, 96, 70) },
  net: { bg: '#201e1c', ink: '#f2efe6', frame: C(40, 38, 35) }, flower: { bg: '#8d8f8c', ink: '#1d1c1a', frame: C(140, 138, 130) },
  ao: { bg: '#24509a', ink: '#f4f6fa', frame: C(36, 80, 154) },
  akaji: { bg: '#eceae2', ink: '#b5261c', frame: C(206, 204, 196) },
  enji: { bg: '#6e2b2a', ink: '#f4ece0', frame: C(96, 42, 40) }, dark: { bg: '#3a2a20', ink: '#d8b45a', frame: C(70, 52, 40) }, rust: { bg: '#7a4a30', ink: '#f2ede2', frame: C(122, 74, 48) },
  gray: { bg: '#8d8f8c', ink: '#1d1c1a', frame: C(122, 58, 42) }, black: { bg: '#201e1c', ink: '#f2efe6', frame: C(40, 38, 35) },
};
/** 字を書いた平たい岩：手前と奥のふちの高さ、奥行きの半分（m） */
const LETTER = { lo: 0.16, hi: 0.52, d: 0.42 };
const up = (k: number): V3 => [0, k, 0];
/** 水平の向き a に直角の、長さ k の向き */
const fwdOf = (a: V3, k: number): V3 => [-a[2] * k, 0, a[0] * k];
const seedOf = (q: RouteBit) => Math.round(q.x * 7 + q.z * 13);

/** 石を 1 つ：角ばった六面体（面ごとに少しゆがませる） */
function stone(b: Buf, c: V3, hx: number, hy: number, hz: number, yaw: number, col: THREE.Color, seed: number) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), i = b.pos.length / 3;
  for (let n = 0; n < 8; n++) {
    const j = (k: number) => 0.78 + 0.32 * hash2(seed, n, k), x = (n & 1 ? 1 : -1) * hx * j(1), y = (n & 2 ? 1 : -1) * hy * j(2), z = (n & 4 ? 1 : -1) * hz * j(3);
    b.v([c[0] + x * cs + z * sn, c[1] + y, c[2] - x * sn + z * cs], col);
  }
  for (const [p, q, r, s] of [[1, 5, 7, 3], [4, 0, 2, 6], [2, 3, 7, 6], [0, 1, 3, 2], [5, 4, 6, 7], [0, 4, 5, 1]]) b.idx.push(i + p, i + r, i + q, i + p, i + s, i + r);
}
const shade = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);

/** 両端の高さがちがう板：Y(f, k) は、左から f の所の下のふち（k < 0）と上のふち（k = 1） */
function plate(b: Buf, P: (o: number, y: number, d: number) => V3, L: number, Y: (f: number, k: number) => number, d0: number, d1: number, col: THREE.Color) {
  const p = (s: number, k: number, d: number) => P(s * L, Y((s + 1) / 2, k), d);
  b.quad(p(-1, -1, d1), p(1, -1, d1), p(1, 1, d1), p(-1, 1, d1), col); b.quad(p(1, -1, d0), p(-1, -1, d0), p(-1, 1, d0), p(1, 1, d0), col, 0.9); b.quad(p(-1, 1, d1), p(1, 1, d1), p(1, 1, d0), p(-1, 1, d0), col, 1.1);
  b.quad(p(-1, -1, d0), p(-1, -1, d1), p(-1, 1, d1), p(-1, 1, d0), col, 0.95); b.quad(p(1, -1, d1), p(1, -1, d0), p(1, 1, d0), p(1, 1, d1), col, 0.95);
}
export function buildRouteBit(b: Buf, q: RouteBit, surf: Surf, near: boolean, winter = false) {
  const { X, P, side, fwd } = frame(q), g = (o: number, d: number) => surf(...X(o, d)), y = g(0, 0), S = seedOf(q), L = q.len / 2;
  switch (q.kind) {
    case 'rope': {
      // 鉄の杭（頭に黄色い反射）と、少したるんだ綱か鎖。右の端の杭は次のスパンが描く（最後の 1 本が抜けても目立たない）
      const [col, k2] = q.look === 'black' ? [C(48, 46, 46), C(214, 212, 204)] : q.look === 'yellow' ? [C(222, 180, 46), C(44, 42, 40)] : q.look === 'log' ? [C(196, 176, 132), C(196, 176, 132)] : [C(218, 216, 208), C(218, 216, 208)], a = g(-L, 0), e = g(L, 0), n = near ? 6 : 2;
      if (q.look === 'wood') {
        // 高尾：低い木の杭と、生成りの綱
        for (const [o, h] of [[-L, a], [L, e]]) b.box(P(o, h + 0.2, 0), side(0.045), up(0.42), fwd(0.045), shade(WOOD, 0.92));
        for (let i = 0; i < n; i++) { const c = (f: number): V3 => P(-L + q.len * f, a + (e - a) * f + 0.52 - 0.12 * (1 - (2 * f - 1) ** 2), 0); b.bar(c(i / n), c((i + 1) / n), near ? 0.016 : 0.022, C(210, 202, 184)); }
        return;
      }
      for (const [o, h] of [[-L, a], [L, e]]) { b.box(P(o, h + 0.4, 0), side(0.018), up(0.62), fwd(0.018), C(84, 74, 68)); if (near) b.box(P(o, h + 0.93, 0), side(0.026), up(0.05), fwd(0.026), C(226, 184, 56)); }
      for (let i = 0; i < n; i++) { const c = (f: number): V3 => P(-L + q.len * f, a + (e - a) * f + 0.86 - 0.16 * (1 - (2 * f - 1) ** 2), 0); b.bar(c(i / n), c((i + 1) / n), near ? 0.016 : 0.022, i % 2 ? col : k2); }
      return;
    }
    case 'rail': {
      const a = g(-L, 0), e = g(L, 0), col = q.look === 'white' ? C(196, 200, 202) : q.look === 'black' ? C(48, 46, 46) : C(118, 96, 84);
      b.bar(P(-L, a - 0.3, 0), P(-L, a + 1, 0), 0.03, col); b.bar(P(L, e - 0.3, 0), P(L, e + 1, 0), 0.03, col);
      for (const h of [1, 0.55]) b.bar(P(-L, a + h, 0), P(L, e + h, 0), 0.024, col);
      return;
    }
    case 'ifence': {
      // 外（谷）へ傾いた鉄の柵：太い柱 2 本、横桟、裏の控え
      const H = q.h ?? 2.7, col = C(104, 78, 68), lean = -0.42, lo = Math.min(g(-L, 0), g(L, 0), g(0, -0.4));
      const T2 = (o: number, h: number): V3 => P(o, lo + h, lean * h);
      for (const o of [-L + 0.08, 0, L - 0.08]) { b.bar(T2(o, -0.5), T2(o, H), 0.05, col); if (near) b.bar(T2(o, H * 0.7), P(o, g(o, 0.2) - 0.2, 0.15), 0.03, shade(col, 0.85)); }
      for (let i = 0; i < 6; i++) b.bar(T2(-L, 0.3 + (i * (H - 0.35)) / 5), T2(L, 0.3 + (i * (H - 0.35)) / 5), 0.035, shade(col, 0.95 + 0.1 * (i % 2)));
      return;
    }
    case 'crib': {
      // 土留め：黒か赤茶の鉄の枠に石、灰色の石積み、丸太。山側（奥）は土に埋まる
      const H = q.h ?? 2, lk = q.look, col = lk === 'red' ? C(126, 80, 64) : lk === 'gray' ? C(116, 110, 106) : lk === 'wood' ? C(142, 118, 92) : C(70, 66, 66), lo = Math.min(g(-L, 0.3), g(L, 0.3), g(0, 0.4)) - 0.4, top = lk === 'gray' || lk === 'wood' ? Math.min(lo + 0.4 + H, Math.max(g(-L, -0.8), g(L, -0.8)) + 0.5) : lo + 9, h = (top - lo) / 2;
      if (top - lo < 0.5) return;
      if (lk === 'gray') { const n = Math.max(2, Math.ceil((top - lo) / 0.42)), m = near ? 6 : 3; for (let r = 0; r < n; r++) for (let i = 0; i < m; i++) stone(b, P(-L + (q.len * (i + 0.5 + (r & 1 ? 0.25 : -0.25))) / m, lo + ((top - lo) * (r + 0.5)) / n, (hash2(S, i, r) - 0.5) * 0.08), (q.len / m) * 0.55, ((top - lo) / n) * 0.56, 0.34, q.yaw, shade(col, 0.78 + 0.36 * hash2(S, i, r + 9)), S + i * 7 + r * 31); return; }
      if (lk === 'wood') { const n = Math.max(2, Math.round((top - lo) / 0.22)); for (let r = 0; r < n; r++) b.bar(P(-L - 0.1, lo + 0.11 + r * 0.22, -0.02 * r), P(L + 0.1, lo + 0.11 + r * 0.22, -0.02 * r), 0.11, shade(col, 0.86 + 0.24 * hash2(S, r, 3))); for (const o of [-L * 0.6, L * 0.6]) b.box(P(o, lo + h + 0.1, 0.16), side(0.04), up(h + 0.15), fwd(0.04), C(84, 74, 68)); return; }
      // 両端の高さは、となりの板とそろう
      const ra = Math.min(H, Math.max(0.5, g(-L, -0.9) - g(-L, 0.3) + 0.5)), rb = Math.min(H, Math.max(0.5, g(L, -0.9) - g(L, 0.3) + 0.5)), ya = g(-L, 0), yb = g(L, 0), Y = (f: number, k: number) => ya + (yb - ya) * f + (k < 0 ? -0.5 : (ra + (rb - ra) * f) * k);
      plate(b, P, L, Y, -0.5, 0.12, shade(col, 0.82));
      const m = near ? 4 : 2; for (let i = 0; i <= m; i++) b.bar(P(-L + (q.len * i) / m, Y(i / m, -1), 0.15), P(-L + (q.len * i) / m, Y(i / m, 1), 0.15), 0.05, col);
      for (let k = 0.12, n = near ? 6 : 3, i = 0; i <= n; i++) b.bar(P(-L, Y(0, k + ((1 - k) * i) / n), 0.14), P(L, Y(1, k + ((1 - k) * i) / n), 0.14), 0.055, shade(col, 1.08));
      return;
    }
    case 'steel': {
      // 黒い鋼の壁：谷側は垂直の板に横桟、山側に三角の控え
      const ya = g(-L, 0), yb = g(L, 0), H = (q.h ?? 3.6) * 0.85, col = C(88, 84, 86), Y = (f: number, k: number) => ya + (yb - ya) * f + (k < 0 ? -0.6 : H * k), n = near ? 7 : 3;
      plate(b, P, L, Y, -0.05, 0.05, col);
      for (let i = 0; i <= n; i++) b.bar(P(-L, Y(0, i / n), 0.09), P(L, Y(1, i / n), 0.09), 0.05, shade(col, 1.16));
      for (const f of [0.25, 0.75]) { const o = -L + q.len * f; b.bar(P(o, Y(f, -1), 0.1), P(o, Y(f, 1), 0.1), 0.065, shade(col, 1.1)); b.bar(P(o, Y(f, 0.9), -0.05), P(o, g(o, -2) - 0.2, -2), 0.05, shade(col, 0.9)); }
      return;
    }
    case 'steps': {
      // 道を横切る段：板と鉄筋の杭、角材、丸太、石
      if (winter) return;
      const run = q.h ?? 4, n = q.up ?? 3, lk = q.look, col = lk === 'wood' ? C(150, 128, 100) : lk === 'log' ? LOG : lk === 'gray' ? C(126, 118, 112) : C(98, 80, 68);
      for (let i = 0; i < n; i++) {
        const d = run / 2 - (run * (i + 0.5)) / n, w = L * (0.93 + 0.1 * hash2(S, i, 5)), a = g(-w, d), e = g(w, d), c = shade(col, 0.84 + 0.28 * hash2(S, i, 6)), hy = lk === 'gray' ? 0.13 : 0.11;
        if (lk === 'log') { b.bar(P(-w, a + 0.02, d), P(w, e + 0.02, d), 0.1, c); }
        else if (lk === 'gray') for (let k = 0; k < 3; k++) stone(b, P(-w + (2 * w * (k + 0.5)) / 3, a + ((e - a) * (k + 0.5)) / 3, d), w * 0.34, hy, 0.17, q.yaw, shade(col, 0.8 + 0.34 * hash2(S, i * 3 + k, 7)), S + i * 5 + k);
        else { const p0 = P(-w, a, d), p1 = P(w, e, d), x: V3 = [(p1[0] - p0[0]) / 2, (p1[1] - p0[1]) / 2, (p1[2] - p0[2]) / 2]; b.box([(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 + 0.01, (p0[2] + p1[2]) / 2], x, up(hy), fwd(lk === 'wood' ? 0.07 : 0.03), c); }
        if (near && lk !== 'gray') for (const o of [-w * 0.8, w * 0.8]) b.bar(P(o, g(o, d) - 0.2, d + 0.11), P(o, g(o, d) + 0.16, d + 0.11), 0.014, C(92, 70, 58));
      }
      return;
    }
    case 'pave': {
      // 敷石：不ぞろいの平たい石
      if (winter) return;
      const run = q.h ?? 3, m = near ? Math.round(q.len / 0.8) : 2, n = near ? 4 : 2;
      for (let i = 0; i < m; i++) for (let k = 0; k < n; k++) { const h = hash2(S, i, k), o = -L + (q.len * (i + 0.5)) / m, d = -run / 2 + (run * (k + 0.5 + (i & 1) * 0.3)) / n, a = (h - 0.5) * 0.5, y1 = g(o, d) + 0.055; b.box(P(o, y1, d), [side(1)[0] * (q.len / m) * 0.43 * Math.cos(a) + fwd(1)[0] * Math.sin(a) * 0.3, (g(o + 0.35, d) - g(o - 0.35, d)) * 0.5, side(1)[2] * (q.len / m) * 0.43 * Math.cos(a) + fwd(1)[2] * Math.sin(a) * 0.3], up(0.035), [fwd(1)[0] * (run / n) * 0.42, (g(o, d + 0.35) - g(o, d - 0.35)) * 0.5, fwd(1)[2] * (run / n) * 0.42], shade(C(136, 130, 122), 0.76 + 0.34 * h)); }
      return;
    }
    case 'torii': {
      // 道をまたぐ鳥居：柱 2 本（内へ少し傾く）、貫、笠木と島木。red は朱
      const col = q.look === 'red' ? C(176, 62, 42) : C(188, 176, 156), H = q.len * 0.92, R = q.len > 3.5 ? 0.17 : 0.13;
      for (const o of [-L, L]) { b.bar(P(o, g(o, 0) - 0.4, 0), P(o * 0.94, y + H, 0), R, col); b.box(P(o, g(o, 0) + 0.12, 0), side(R * 1.9), up(0.22), fwd(R * 1.9), q.look === 'red' ? C(52, 48, 48) : C(120, 114, 108)); }
      b.box(P(0, y + H * 0.78, 0), side(L * 1.16), up(0.09), fwd(0.05), col); b.box(P(0, y + H + 0.06, 0), side(L * 1.36), up(0.09), fwd(R * 0.95), shade(col, 0.95));
      for (const k of [-1, 1]) b.tri(P(k * L * 1.36, y + H + 0.15, 0.17), P(k * L * 1.42, y + H + 0.36, 0), P(k * L * 1.36, y + H + 0.15, -0.17), shade(col, 0.9));
      b.box(P(0, y + H + 0.21, 0), side(L * 1.44), up(0.07), fwd(R * 1.35), q.look === 'red' ? C(64, 54, 52) : shade(col, 0.88)); b.box(P(0, y + H * 0.89, 0), side(0.07), up(H * 0.09), fwd(0.05), col);
      return;
    }
    case 'koma': {
      // 溶岩を積んだ台の上の、白い石の狛犬（h は左右の別。中を向く）
      const W2 = q.look === 'gray' ? C(158, 156, 148) : C(214, 210, 202), k = q.h ?? 1, lo = Math.min(g(0, 0.4), g(0, -0.4), y);
      for (let i = 0; i < 6; i++) stone(b, P((i % 2 ? 0.17 : -0.17), lo + 0.14 + 0.28 * Math.floor(i / 2), 0), 0.24, 0.17, 0.42, q.yaw, shade(q.look === 'gray' ? C(150, 148, 142) : C(96, 80, 76), 0.8 + 0.4 * hash2(S, i, 8)), S + i);
      const y1 = lo + 0.9; b.box(P(0, y1 + 0.06, 0), side(0.24), up(0.06), fwd(0.4), W2, 0.95);
      stone(b, P(0, y1 + 0.32, -0.12), 0.17, 0.22, 0.25, q.yaw, W2, S + 11); stone(b, P(0, y1 + 0.5, 0.06), 0.16, 0.26, 0.15, q.yaw, W2, S + 12); stone(b, P(k * -0.05, y1 + 0.82, 0.12), 0.16, 0.16, 0.17, q.yaw - k * 0.5, W2, S + 13);
      for (const o of [-0.1, 0.1]) b.bar(P(o, y1 + 0.1, 0.2), P(o * 0.9, y1 + 0.5, 0.14), 0.05, W2); b.bar(P(0, y1 + 0.2, -0.32), P(0, y1 + 0.72, -0.36), 0.07, W2);
      return;
    }
    case 'lantern': {
      // green は青銅の灯籠
      const W2 = q.look === 'green' ? C(88, 112, 98) : C(212, 208, 200);
      b.box(P(0, y + 0.12, 0), side(0.34), up(0.2), fwd(0.34), W2, 0.9); b.bar(P(0, y + 0.3, 0), P(0, y + 1.25, 0), 0.13, W2); b.box(P(0, y + 1.32, 0), side(0.27), up(0.07), fwd(0.27), W2);
      b.box(P(0, y + 1.58, 0), side(0.17), up(0.19), fwd(0.17), W2, 0.86); b.box(P(0, y + 1.58, 0.172), side(0.09), up(0.11), fwd(0.006), C(74, 72, 68));
      for (const [o, d] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const r = 0.36, A = d ? P(-r, y + 1.76, d * r) : P(o * r, y + 1.76, -r), B = d ? P(r, y + 1.76, d * r) : P(o * r, y + 1.76, r), T3 = P(0, y + 2.04, 0); b.tri(A, B, T3, W2, 0.98); b.tri(B, A, T3, W2, 0.98); }
      b.bar(P(0, y + 2, 0), P(0, y + 2.2, 0), 0.06, W2);
      return;
    }
    case 'boulder': {
      if (q.look === 'green') { buildAkaBit(b, q, { P, g, side, fwd, stone, seed: S }, near); return; } // 苔の大岩
      if (q.look === 'white') return; // 割れた塊の重なりで描く（stones.ts）
      const r = L, c = y > 3000 ? C(108, 84, 78) : C(82, 76, 76), lo = Math.min(g(-r, 0), g(r, 0), g(0, r), g(0, -r));
      // 角ばった、頭の平たくない岩：すそ・肩・頂の輪をずらして張る
      const n = 7, R = (i: number, k: number): V3 => { const j = i % n, a = ((j + 0.5 * k + 0.7 * hash2(S, j, k + 10)) / n) * Math.PI * 2, m = r * [1, 0.94, 0.46][k] * (0.74 + 0.42 * hash2(S, j, k + 14)); return P(Math.cos(a) * m + r * 0.16 * k * (hash2(S, 5, 5) - 0.5), lo + r * [-0.25, 0.62, 1.22][k] * (k ? 0.8 + 0.4 * hash2(S, j, k + 18) : 1), Math.sin(a) * m * 0.82); }, tone = (i: number, k: number) => shade(c, 0.78 + 0.4 * hash2(S, i, k + 22));
      for (let i = 0; i < n; i++) { for (const k of [0, 1]) b.quad(R(i, k), R(i, k + 1), R(i + 1, k + 1), R(i + 1, k), tone(i, k)); if (i > 0 && i < n - 1) b.tri(R(0, 2), R(i + 1, 2), R(i, 2), tone(i, 3), 1.05); }
      return;
    }
    case 'board': {
      // 字の板：小さい物は柱 1 本、大きい物は 2 本
      const c = y + (q.up ?? 1.35), h = (q.h ?? 0.6) / 2, col = BOARD[q.look ?? 'brown'].frame;
      for (const o of q.hang ? [] : q.len < 1 || TWO(q) ? [0] : [-L + 0.12, L - 0.12]) b.box(P(o, (g(o, -0.05) - 0.3 + c + h + (q.len < 1 ? -0.02 : 0.12)) / 2, -0.06), side(0.045), up((c + h + (q.len < 1 ? -0.02 : 0.12) - g(o, -0.05) + 0.3) / 2), fwd(0.045), WOOD_D);
      b.box(P(0, c, 0), side(L), up(h), fwd(0.018), col, 1, true);
      return;
    }
    case 'stick': {
      // 白木の棒を、丸く積んだ石で囲んで立てる
      b.box(P(0, y + 0.55, -0.04), side(0.035), up(0.85), fwd(0.035), C(206, 190, 158));
      b.box(P(0, y + (q.up ?? 0.8), 0), side(L), up((q.h ?? 0.17) / 2), fwd(0.014), BOARD[q.look ?? 'wood'].frame, 1, true);
      for (let i = 0; i < 15; i++) { const t = i > 9, a = (i / (t ? 5 : 10)) * Math.PI * 2 + (t ? 0.4 : 0), r = (t ? 0.19 : 0.36) + 0.06 * hash2(S, i, 7), o = Math.cos(a) * r, d = Math.sin(a) * r - 0.04, k = 0.11 + 0.07 * hash2(S, i, 8); stone(b, P(o, g(o, d) + k * 0.4 + (t ? 0.17 : 0), d), k * 1.3, k * 0.9, k, a + hash2(S, i, 9), shade(hash2(S, i, 10) < 0.5 ? ROCK : ROCK2, 0.85 + 0.3 * hash2(S, i, 11)), S + i); }
      return;
    }
    case 'seat': {
      // 長い木のベンチ：厚い板と、3 組の脚
      b.box(P(0, y + 0.42, 0), side(L), up(0.035), fwd(0.17), C(200, 180, 146), 1, true);
      for (const o of [-L + 0.3, 0, L - 0.3]) for (const d of [-0.11, 0.11]) b.box(P(o, (y + 0.4 + g(o, d) - 0.1) / 2, d), side(0.04), up((y + 0.5 - g(o, d)) / 2), fwd(0.04), C(176, 152, 118));
      return;
    }
    case 'desk': {
      // 木の机：オレンジがかった板 4 枚の天板と、4 本の脚
      const O = C(190, 118, 66);
      for (let i = 0; i < 4; i++) b.box(P(0, y + 0.7, -0.315 + i * 0.21), side(L), up(0.025), fwd(0.1), shade(O, 0.9 + 0.12 * hash2(S, i, 5)), 1, true);
      for (const o of [-L + 0.16, L - 0.16]) { b.box(P(o, y + 0.62, 0), side(0.035), up(0.05), fwd(0.36), shade(O, 0.8)); for (const d of [-0.32, 0.32]) b.box(P(o, (y + 0.66 + g(o, d) - 0.1) / 2, d), side(0.04), up((y + 0.76 - g(o, d)) / 2), fwd(0.04), shade(O, 0.8)); }
      return;
    }
    case 'mark': {
      // 太い木の柱。頭は斜めに切ってある
      b.box(P(0, y + 0.95, 0), side(0.15), up(1.25), fwd(0.13), q.band ? C(74, 52, 38) : shade(WOOD, 0.95));
      b.box(P(0, y + 2.2, 0.01), side(0.18), up(0.03), fwd(0.17), q.band ? C(60, 42, 32) : WOOD_D);
      return;
    }
    case 'nobori': {
      // のぼり：細い竿と横の棒、足もとのコンクリートの重し
      b.box(P(0, y + 0.06, 0), side(0.2), up(0.09), fwd(0.2), CONC);
      b.bar(P(0, y, 0), P(0, y + 2.45, 0), 0.014, C(226, 228, 230)); b.bar(P(0, y + 2.4, 0), P(0.5, y + 2.4, 0), 0.009, C(226, 228, 230));
      return;
    }
    case 'postbox': {
      // 登山ポスト：2 本の脚、箱、小さな片流れの屋根、手前に書く台
      for (const o of [-0.22, 0.22]) b.box(P(o, (g(o, 0) - 0.2 + y + 1) / 2, -0.05), side(0.035), up((y + 1.2 - g(o, 0)) / 2), fwd(0.035), WOOD_D);
      b.box(P(0, y + 1.18, -0.04), side(0.3), up(0.2), fwd(0.16), WOOD, 1, true);
      b.box(P(0, y + 0.95, 0.14), side(0.3), up(0.015), fwd(0.16), shade(WOOD, 0.9));
      b.box(P(0, y + 1.42, 0), side(0.38), [0, 0.02, 0], [fwd(0.26)[0], -0.05, fwd(0.26)[2]], q.look === 'red' ? C(158, 52, 40) : WOOD_D);
      return;
    }
    case 'sankaku': {
      // 三角点：頭に十字のある石の角柱を、丸く並べた石で囲む。わきに白い標柱
      b.box(P(0, y + 0.02, 0), side(0.09), up(0.16), fwd(0.09), C(196, 192, 184));
      for (const [w, d] of [[0.06, 0.008], [0.008, 0.06]]) b.box(P(0, y + 0.182, 0), side(w), up(0.003), fwd(d), C(120, 116, 110));
      for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, r = 0.46 + 0.07 * hash2(S, i, 7), o = Math.cos(a) * r, d = Math.sin(a) * r, k = 0.1 + 0.06 * hash2(S, i, 8); stone(b, P(o, g(o, d) + k * 0.4, d), k * 1.25, k, k, a, shade(C(206, 200, 188), 0.85 + 0.2 * hash2(S, i, 9)), S + i); }
      b.box(P(0.62, g(0.62, -0.3) + 0.42, -0.3), side(0.04), up(0.55), fwd(0.04), C(232, 232, 228));
      return;
    }
    case 'cairn': {
      // ケルン：平たい石を積んだ、上のすぼまる塔。黒い鉄の柱と、向きのちがう矢羽 5 枚
      const H = q.h ?? 2.5, rows = near ? 13 : 5, lo = Math.min(g(-L, 0), g(L, 0), g(0, -L), g(0, L)) - 0.15, IRON = C(44, 40, 40);
      for (let r = 0; r < rows; r++) {
        const f = (r + 0.5) / rows, rad = L * (1 - 0.5 * f), n = near ? Math.max(6, Math.round(rad * 11)) : 6, hh = (y + H - lo) / rows / 2;
        for (let i = 0; i < n; i++) { const a = ((i + (r & 1) * 0.5) / n) * Math.PI * 2, w = (rad * Math.PI) / n; stone(b, P(Math.cos(a) * (rad - 0.16), lo + ((y + H - lo) * (r + 0.5)) / rows, Math.sin(a) * (rad - 0.16)), 0.2, hh * 1.12, w * 1.1, q.yaw - a, shade(hash2(S + r, i, 3) < 0.6 ? ROCK2 : ROCK, 0.72 + 0.36 * hash2(S + r, i, 4)), S + r * 31 + i); }
      }
      b.tube([P(0, lo, 0), P(0, y + H - 0.05, 0)], [L * 0.8, L * 0.42], 8, shade(ROCK2, 0.6));
      if (H < 2) return;
      b.tube([P(0, y + H - 0.1, 0), P(0, y + H + 2.5, 0)], [0.045, 0.04], 8, IRON);
      for (const [h, a, w] of [[2.05, 0.4, 0.8], [1.78, 2.2, 0.72], [1.5, 4.1, 0.76], [1.22, 5.4, 0.7], [0.95, 1.2, 0.62]]) { const c = Math.cos(a), s = Math.sin(a), ax = (k: number): V3 => { const p = P(c * k, 0, s * k); return [p[0] - q.x, 0, p[2] - q.z]; }; b.box(P(c * w * 0.45, y + H + h, s * w * 0.45), ax(w / 2), up(0.07), fwdOf(ax(1), 0.012), IRON); }
      return;
    }
    case 'pylon': {
      // 送電線の鉄塔：広がった 4 本の脚と筋かい、上に 3 段の腕。灰色の鉄（形は記録の写真、寸法は推定。電線は描かない）
      const H = q.h ?? 34, G = C(132, 136, 138), half = (h: number) => (h < H * 0.72 ? L * (1 - (0.8 * h) / (H * 0.72)) : L * 0.2), m = near ? 9 : 4, C4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]], at = (k: number, h: number): V3 => { const w = half(h); return P(C4[k % 4][0] * w, y + h, C4[k % 4][1] * w); };
      for (let k = 0; k < 4; k++) {
        const f = at(k, 0), gy = g(C4[k][0] * L, C4[k][1] * L);
        b.box([f[0], gy + 0.1, f[2]], side(0.4), up(0.4), fwd(0.4), CONC);
        b.bar([f[0], Math.min(gy, y) - 0.1, f[2]], at(k, H * 0.72), 0.09, G); b.bar(at(k, H * 0.72), at(k, H), 0.07, G);
        for (let i = 0; i < m; i++) { const h0 = 2.6 + ((H - 2.6) * i) / m, h1 = 2.6 + ((H - 2.6) * (i + 1)) / m; b.bar(at(k, h0), at(k + 1, h1), 0.035, G); b.bar(at(k + 1, h0), at(k, h1), 0.035, G); b.bar(at(k, h1), at(k + 1, h1), 0.035, G); }
      }
      for (const [h, w] of [[0.74, 5.2], [0.85, 5.8], [0.96, 5.2]]) for (const s of [-1, 1]) {
        const tip = P(s * w, y + H * h, 0);
        for (const d of [-1, 1]) { b.bar(P(s * L * 0.2, y + H * h, d * L * 0.2), tip, 0.05, G); b.bar(P(s * L * 0.2, y + H * h + 1.3, d * L * 0.2), tip, 0.04, G); }
        b.bar(tip, [tip[0], tip[1] - 1.5, tip[2]], 0.09, C(206, 208, 206));
      }
      return;
    }
    case 'drum': {
      // 円筒のトイレ：クリーム色の胴、濃い緑の丸い屋根、戸。鎖で地面に止める
      const H = q.h ?? 2.8, CR = C(222, 212, 184), GR = C(44, 78, 60), lo = Math.min(g(-L, 0), g(L, 0), g(0, -L), g(0, L)) - 0.2, n = near ? 20 : 10;
      b.tube([P(0, lo, 0), P(0, y + 0.12, 0)], [L * 1.12, L * 1.12], n, CONC);
      b.tube([P(0, y + 0.1, 0), P(0, y + H - 0.4, 0)], [L, L], n, CR);
      b.tube([P(0, y + H - 0.42, 0), P(0, y + H - 0.3, 0), P(0, y + H - 0.12, 0), P(0, y + H - 0.02, 0), P(0, y + H, 0)], [L * 1.05, L * 1.02, L * 0.72, L * 0.34, 0.02], n, GR);
      b.box(P(0, y + 1.1, L * 0.93), side(0.36), up(0.94), fwd(0.05), shade(CR, 0.86)); b.box(P(0.24, y + 1.1, L * 0.93 + 0.06), side(0.03), up(0.06), fwd(0.02), STEEL_D); b.box(P(0, y + 1.78, L * 0.93 + 0.055), side(0.16), up(0.07), fwd(0.004), shade(CR, 0.6));
      if (near) for (const k of [0.8, 2.36, 3.93, 5.5]) { const o = Math.cos(k), d = Math.sin(k); b.bar(P(o * L, y + H - 0.6, d * L), P(o * (L + 0.75), g(o * (L + 0.75), d * (L + 0.75)), d * (L + 0.75)), 0.012, STEEL_D); }
      return;
    }
    case 'natural': {
      // 三角の自然石。手前の平らな面に、黒い板
      const H = q.h ?? 1.1, K: [number, number][] = [[-L, -0.3], [L * 1.05, -0.3], [L * 0.62, H * 0.62], [L * 0.1, H], [-L * 0.45, H * 0.72]], F = K.map(([o, h]): V3 => P(o, y + h, 0.16 - 0.12 * (h / H))), B = K.map(([o, h]): V3 => P(o * 0.9, y + h * 0.94, -0.2 + 0.06 * (h / H))), GR = C(136, 134, 128);
      for (let i = 1; i + 1 < K.length; i++) { b.tri(F[0], F[i], F[i + 1], GR, 1.02); b.tri(B[0], B[i + 1], B[i], GR, 0.8); }
      for (let i = 0; i < K.length; i++) { const j = (i + 1) % K.length; b.quad(F[i], B[i], B[j], F[j], GR, 0.78 + 0.08 * (i % 3)); }
      for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, o = Math.cos(a) * L * 1.2, d = Math.sin(a) * 0.45, k = 0.12 + 0.08 * hash2(S, i, 8); stone(b, P(o, g(o, d) + k * 0.4, d), k * 1.2, k, k, a, shade(ROCK, 0.8 + 0.25 * hash2(S, i, 9)), S + i); }
      return;
    }
    case 'relief': {
      // 岩の面に埋めた銅の板：緑青のふいた枠と、横顔の浮き彫り（特定の人の姿は写さない。字は入れない）
      const H = q.h ?? 1.7, GR = C(158, 148, 130), K: [number, number][] = [[-L, -0.5], [L * 1.05, -0.5], [L * 0.95, H * 0.68], [L * 0.45, H], [-L * 0.5, H * 0.94], [-L * 0.96, H * 0.55]], F = K.map(([o, h]): V3 => P(o, y + h, 0.26 - 0.16 * (h / H))), B = K.map(([o, h]): V3 => P(o * 0.88, y + h * 0.9, -0.62));
      for (let i = 1; i + 1 < K.length; i++) { b.tri(F[0], F[i], F[i + 1], GR, 1); b.tri(B[0], B[i + 1], B[i], GR, 0.78); }
      for (let i = 0; i < K.length; i++) { const j = (i + 1) % K.length; b.quad(F[i], B[i], B[j], F[j], GR, 0.76 + 0.09 * (i % 3)); }
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, o = Math.cos(a) * L * 1.15, d = Math.sin(a) * 0.6 - 0.15, k = 0.16 + 0.12 * hash2(S, i, 8); stone(b, P(o, g(o, d) + k * 0.35, d), k * 1.3, k, k, a, shade(ROCK, 0.8 + 0.25 * hash2(S, i, 9)), S + i); }
      const cy = H * 0.56, W = (u: number, v: number, o: number): V3 => P(u, y + cy + v, 0.26 - 0.16 * ((cy + v) / H) + o), CU = C(134, 112, 78), GN = C(104, 134, 112);
      const plate = (w: number, h: number, o: number, c: THREE.Color) => { const q4 = [[-w, -h], [w, -h], [w, h], [-w, h]] as const; b.quad(W(...q4[0], o), W(...q4[1], o), W(...q4[2], o), W(...q4[3], o), c); for (let i = 0; i < 4; i++) { const m = q4[i], n = q4[(i + 1) % 4]; b.quad(W(...m, -0.03), W(...n, -0.03), W(...n, o), W(...m, o), c, 0.8); } };
      plate(0.3, 0.38, 0.025, GN); plate(0.26, 0.34, 0.032, CU);
      if (!near) return;
      // 浮き彫り：肩、首、顔、つばのある帽子を、ふくらんだ面で
      const dome = (u: number, v: number, a: number, h: number, up_: number, c: THREE.Color) => { const n = 12, e = (i: number, k: number, o: number) => W(u + Math.cos((i / n) * Math.PI * 2) * a * k, v + Math.sin((i / n) * Math.PI * 2) * h * k, 0.033 + o); for (let i = 0; i < n; i++) { b.quad(e(i, 1, 0), e(i + 1, 1, 0), e(i + 1, 0.6, up_ * 0.8), e(i, 0.6, up_ * 0.8), c, 0.9 + 0.12 * Math.sin((i / n) * Math.PI * 2)); b.tri(e(i, 0.6, up_ * 0.8), e(i + 1, 0.6, up_ * 0.8), e(0, 0, up_), c, 1.06); } };
      const T = shade(CU, 1.25);
      dome(0, -0.24, 0.2, 0.1, 0.04, T); dome(0, -0.12, 0.055, 0.08, 0.035, T); dome(0, 0.03, 0.1, 0.13, 0.06, T); dome(0.012, 0.01, 0.022, 0.045, 0.085, T); dome(0, 0.13, 0.16, 0.035, 0.065, shade(CU, 0.95)); dome(0, 0.185, 0.1, 0.07, 0.055, shade(CU, 1.02));
      return;
    }
    case 'logrow': {
      // 土留め：細い丸太を 2 段に寝かせ、低い側から杭で留める
      const n = Math.max(1, Math.round(q.len / 1.6)), at = (i: number, h: number, d: number): V3 => { const o = -L + (q.len * i) / n; return P(o, g(o, 0) + h, d + 0.09 * Math.sin(i * 2.1 + S)); };
      for (let i = 0; i < n; i++) for (const k of [0, 1]) b.tube([at(i, 0.06 + k * 0.17, -k * 0.05), at(i + 1, 0.06 + k * 0.17, -k * 0.05)], [0.095, 0.085], 7, shade(LOG, 0.62 + 0.22 * hash2(S, i, k)));
      for (let i = 0; i <= n; i++) { const p = at(i, 0, 0.12); b.bar([p[0], p[1] - 0.35, p[2]], [p[0], p[1] + 0.36, p[2]], 0.035, shade(WOOD_D, 0.9)); }
      return;
    }
    case 'cable': {
      // 荷揚げケーブル：2 本の線（ピースごとに少したるむ）。上の端は木の柱と横木の台
      const m = near ? 4 : 2;
      for (const d of [-0.7, 0.7]) for (let i = 0; i < m; i++) {
        const Y = (u: number) => q.y0! + (q.y1! - q.y0!) * u - 0.5 * 4 * u * (1 - u), a = i / m, c = (i + 1) / m;
        b.bar(P(-L + q.len * a, Y(a), d), P(-L + q.len * c, Y(c), d), near ? 0.012 : 0.022, STEEL_D);
      }
      if (q.text === 'end') {
        for (const d of [-1.3, 1.3]) for (const o of [-L, -L - 1.6]) b.bar(P(o, g(o, d) - 0.4, d), P(o + (o < -L ? 1.2 : 0), q.y0! + 0.25, d), 0.11, WOOD_D);
        for (const o of [-L, -L - 0.4]) b.bar(P(o, q.y0! + 0.1, -1.5), P(o, q.y0! + 0.1, 1.5), 0.1, WOOD_D);
        for (const d of [-0.7, 0.7]) b.tube([P(-L - 0.2, q.y0!, d - 0.04), P(-L - 0.2, q.y0!, d + 0.04)], [0.2, 0.2], 12, STEEL_D);
      }
      return;
    }
    case 'gate': {
      // 林道の門：灰色の鉄の柱 2 本と、黄色い帯の低い 2 枚の扉（閉まっている。人はわきを通る）
      const G = C(128, 132, 134), Y = C(226, 186, 44);
      for (const s of [-1, 1]) {
        b.bar(P(s * L, g(s * L, 0) - 0.4, 0), P(s * L, y + 1.25, 0), 0.085, G); b.tube([P(s * L, y + 1.25, 0), P(s * L, y + 1.29, 0)], [0.1, 0.06], 10, shade(G, 1.1));
        const a = s * (L - 0.1), c = s * 0.04;
        for (const h of [0.25, 0.62, 0.98]) b.bar(P(a, y + h, 0), P(c, y + h, 0), 0.026, G);
        for (let k = 0; k <= 5; k++) { const o = a + ((c - a) * k) / 5; b.bar(P(o, y + 0.25, 0), P(o, y + 0.98, 0), k % 5 ? 0.012 : 0.026, G); }
        // 反射する黄色い帯（表と裏）
        b.box(P((a + c) / 2, y + 0.8, 0), side(Math.abs(a - c) / 2 - 0.03), up(0.075), fwd(0.02), Y);
        for (let k = 0; k < 4; k++) b.box(P(a + ((c - a) * (k + 0.5)) / 4, y + 0.8, 0), side(0.07), up(0.077), fwd(0.022), C(52, 50, 46));
      }
      b.bar(P(-0.06, y + 0.62, 0.03), P(0.06, y + 0.62, 0.03), 0.02, STEEL_D);
      return;
    }
    case 'net': {
      // 獣よけの網：細い灰色の杭と、青緑の網（近くは網の目、遠くは横の線だけ）
      const N = C(62, 138, 122), at = (o: number, h: number): V3 => P(o, g(o, 0) + h, 0.02 * Math.sin(o * 5 + S));
      for (const o of [-L, 0]) b.bar(P(o, g(o, 0) - 0.25, 0), P(o, g(o, 0) + 1.72, 0), 0.024, C(120, 122, 118));
      const m = near ? 8 : 2;
      for (const h of near ? [0.05, 0.4, 0.75, 1.1, 1.45, 1.66] : [0.05, 0.85, 1.66]) for (let i = 0; i < m; i++) b.bar(at(-L + (q.len * i) / m, h), at(-L + (q.len * (i + 1)) / m, h), near ? 0.008 : 0.016, N);
      if (near) for (let i = 0; i < 26; i++) { const o = -L + (q.len * (i + 0.5)) / 26; b.bar(at(o, 0.04), at(o, 1.66), 0.0045, N); }
      return;
    }
    case 'trisign': {
      // 三角形の大きな木の看板：丸太 2 本を頭で組み、横木の上に板
      const H = 3.1, T = P(0, y + H, 0);
      for (const s of [-1, 1]) b.tube([P(s * L, g(s * L, 0) - 0.4, 0), P(-s * 0.16, y + H + 0.28, 0.02 * s)], [0.11, 0.085], 9, shade(WOOD_D, 0.95));
      const face = (d: number, k: number, c: THREE.Color) => { const lo = y + 0.95, w = L * (1 - 0.95 / H) - 0.1, hi = y + H - 0.22; return [P(-w * k, lo, d), P(w * k, lo, d), P(0, hi, d), c] as const; };
      const [A, B, D] = face(0.05, 1, WOOD), [E, F, J] = face(-0.05, 1, WOOD);
      b.tri(A, B, D, WOOD, 0.98); b.tri(F, E, J, WOOD, 0.75); b.quad(E, F, B, A, WOOD_D, 0.7); b.quad(B, F, J, D, WOOD_D, 0.8); b.quad(E, A, D, J, WOOD_D, 0.8);
      b.bar(P(-L * 0.74, y + 0.86, 0), P(L * 0.74, y + 0.86, 0), 0.085, WOOD_D); b.box([T[0], T[1] - 0.06, T[2]], side(0.12), up(0.05), fwd(0.1), WOOD_D);
      return;
    }
    case 'depot': {
      // 水の置き場：低いコンクリートの壁の前に、白い箱 6 つ。水の入ったペットボトルが立つ
      const top = y + 0.55, WHITE = C(226, 228, 226), BOTTLE = C(176, 204, 214);
      const lo = Math.min(g(-L, -0.35), g(L, -0.35), g(0, -0.35)) - 0.3;
      b.box(P(0, (top + lo) / 2, -0.35), side(L), up((top - lo) / 2), fwd(0.11), CONC, 0.95);
      for (let i = 0; i < 6; i++) {
        const o = -L + 0.45 + ((q.len - 0.9) * i) / 5 + (hash2(S, i, 3) - 0.5) * 0.1, d = 0.16 + (hash2(S, i, 4) - 0.5) * 0.1, f = Math.max(g(o - 0.25, d), g(o + 0.25, d)) + 0.01;
        // 箱：底と 4 面の壁（中が見える）
        b.box(P(o, f + 0.02, d), side(0.27), up(0.02), fwd(0.2), WHITE, 0.8);
        for (const s of [-1, 1]) { b.box(P(o + s * 0.26, f + 0.15, d), side(0.012), up(0.15), fwd(0.2), WHITE); b.box(P(o, f + 0.15, d + s * 0.19), side(0.27), up(0.15), fwd(0.012), WHITE, s > 0 ? 1 : 0.85); }
        for (let k = 0; k < (near ? 10 : 4); k++) {
          if (hash2(S, i * 11 + k, 5) < 0.18) continue;
          const u = o - 0.2 + 0.1 * (k % 5), v = d - 0.09 + 0.18 * Math.floor(k / 5), h = 0.27 + 0.05 * hash2(S, i * 11 + k, 6);
          b.tube([P(u, f + 0.04, v), P(u, f + 0.04 + h * 0.8, v), P(u, f + 0.04 + h, v)], [0.044, 0.044, 0.014], near ? 7 : 5, shade(BOTTLE, 0.86 + 0.2 * hash2(S, i * 11 + k, 7)));
          b.tube([P(u, f + 0.04 + h, v), P(u, f + 0.065 + h, v)], [0.016, 0.016], 5, C(236, 238, 240));
        }
      }
      return;
    }
    case 'falls': {
      // 小さな滝：ぬれた岩の壁の割れ目を、細い水が落ちる。足もとに浅い水たまり
      const H = q.h ?? 2.2, base = Math.min(g(0, 0.4), y);
      // 岩：まん中がいちばん高く、わきと奥は斜面へ低くなって地面に消える
      for (let r = 0; r < 5; r++) for (let i = 0; i < 7; i++) {
        const n = r * 7 + i, o = (-L + (q.len * (i + 0.5)) / 7) * (1 - 0.07 * r) + (r & 1 ? 0.16 : -0.16), a = Math.abs(o / L), h = base - 0.2 + ((H + 0.15) * (r + 0.5)) / 5;
        if (h > base + (H + 0.15) * (1 - 0.75 * a * a)) continue;
        for (let k = 0; k < 3; k++) {
          const d = -0.5 - 0.14 * r - 0.95 * k + 0.55 * a + (hash2(S, n, 3 + k) - 0.5) * 0.3;
          if (k && (h < g(o, d) - 0.3 || r < 2)) continue;
          stone(b, P(o + 0.2 * k * (hash2(S, n, 20 + k) - 0.5), h - 0.12 * k, d), 0.44 + 0.12 * hash2(S, n, 21), 0.3 + 0.1 * hash2(S, n, 22), 0.6, q.yaw + (hash2(S, n, 4) - 0.5) * 0.9, shade(Math.abs(o) < 0.55 && !k ? C(84, 86, 84) : ROCK2, 0.66 + 0.4 * hash2(S, n, 5 + k)), S + n + 40 * k);
        }
      }
      // 水：上から段ごとに少し前へ。下で広がる
      const W = C(214, 228, 232), n = 8, at = (k: number, s: number): V3 => { const f = k / n; return P(0.08 * Math.sin(k * 1.7) + s * (0.09 + 0.1 * f + 0.04 * hash2(S, k, 8)), base + H - 0.1 - (H - 0.12) * f, 0.02 + 0.3 * f ** 0.5 + (k % 3 === 0 ? 0.04 : 0)); };
      for (let k = 0; k < n; k++) b.quad(at(k + 1, -1), at(k + 1, 1), at(k, 1), at(k, -1), shade(W, 0.86 + 0.16 * hash2(S, k, 9)));
      const c = P(0, base + 0.05, 0.75), m = 12;
      for (let i = 0; i < m; i++) { const a = (i / m) * Math.PI * 2, e = ((i + 1) / m) * Math.PI * 2, r = (t: number, j: number): V3 => { const o = Math.cos(t) * (0.85 + 0.15 * hash2(S, j % m, 10)), d = 0.75 + Math.sin(t) * 0.5; return P(o, base + 0.05, d); }; b.tri(c, r(e, i + 1), r(a, i), C(74, 92, 90), 1); }
      for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, o = Math.cos(a) * 1.05, d = 0.75 + Math.sin(a) * 0.68, k = 0.13 + 0.1 * hash2(S, i, 11); stone(b, P(o, g(o, d) + k * 0.3, d), k * 1.3, k, k, a, shade(ROCK, 0.75 + 0.3 * hash2(S, i, 12)), S + 40 + i); }
      return;
    }
    case 'statue': {
      // 台の上の、上着と帽子の人の銅像（特定の人の姿は写さない）
      const BR = C(86, 84, 66), lo = Math.min(g(-0.5, -0.5), g(0.5, 0.5), g(-0.5, 0.5), g(0.5, -0.5));
      b.box(P(0, (lo - 0.2 + y + 0.25) / 2, 0), side(0.62), up((y + 0.45 - lo) / 2), fwd(0.62), CONC); b.box(P(0, y + 0.72, 0), side(0.42), up(0.5), fwd(0.42), GRANITE);
      const h = y + 1.22;
      b.box(P(0, h + 0.03, 0), side(0.28), up(0.04), fwd(0.24), BR);
      for (const s of [-1, 1]) { b.tube([P(s * 0.1, h + 0.06, 0.02), P(s * 0.1, h + 0.42, 0.01), P(s * 0.085, h + 0.78, 0)], [0.075, 0.07, 0.095], 8, BR); b.tube([P(s * 0.21, h + 1.28, 0), P(s * 0.29, h + 1.02, 0.03), P(s * 0.22, h + 0.8, 0.13)], [0.07, 0.055, 0.045], 7, shade(BR, 1.06)); }
      b.tube([P(0, h + 0.7, 0), P(0, h + 0.95, 0), P(0, h + 1.28, 0), P(0, h + 1.37, 0)], [0.17, 0.18, 0.21, 0.07], 10, shade(BR, 1.04));
      b.tube([P(0, h + 1.36, 0), P(0, h + 1.44, 0.01), P(0, h + 1.56, 0.01), P(0, h + 1.63, 0)], [0.06, 0.1, 0.105, 0.05], 10, shade(BR, 1.1)); b.tube([P(0, h + 1.555, 0.01), P(0, h + 1.575, 0.01)], [0.17, 0.165], 12, BR); b.tube([P(0, h + 1.57, 0.01), P(0, h + 1.68, 0)], [0.11, 0.09], 10, BR);
      return;
    }
    case 'treetag': {
      // 赤茶の幹のマツ。目の高さに黄色い札
      const B = C(126, 84, 62), lean = 0.35 * (hash2(S, 1, 2) - 0.5), at = (h: number): V3 => P(lean * (h / 6) ** 2 * 2, y + h, -0.17 + 0.1 * Math.sin(h * 0.5) - 0.1 * Math.sin(0.7));
      b.tube([at(-0.3), at(1.4), at(3.2), at(5), at(6.6)], [0.21, 0.165, 0.14, 0.11, 0.05], near ? 10 : 6, B);
      for (let i = 0; i < 9; i++) { const h = 3.9 + i * 0.32, a = i * 2.4 + S, p = at(Math.min(6.5, h)), r = 1.15 - 0.09 * i, e: V3 = [p[0] + Math.cos(a) * r, p[1] + 0.35, p[2] + Math.sin(a) * r]; b.bar(p, e, 0.035, B); stone(b, [e[0], e[1] + 0.12, e[2]], 0.62 - 0.02 * i, 0.2, 0.55, a, shade(C(58, 92, 48), 0.8 + 0.35 * hash2(S, i, 4)), S + i); }
      b.box(P(0, y + 1.5, 0.02), side(0.2), up(0.13), fwd(0.006), C(120, 100, 60));
      return;
    }
    case 'stake':
      if (q.look) { const c = q.look === 'yellow' ? C(222, 184, 52) : C(150, 126, 98); b.box(P(0, y + 0.45, 0), side(q.len / 2), up(0.75), fwd(q.len / 2), c); b.box(P(0, y + 1.08, 0), side(q.len / 2 + 0.004), up(0.06), fwd(q.len / 2 + 0.004), q.look === 'yellow' ? C(52, 48, 44) : C(206, 70, 48)); return; }
      b.box(P(0, y + 0.3, 0), side(0.035), up(0.42), fwd(0.035), C(178, 48, 36)); b.box(P(0, y + 0.725, 0), side(0.036), up(0.008), fwd(0.036), C(214, 120, 104));
      return;
    case 'disc': {
      // 細い丸太の杭と、輪切りの丸い木の札
      b.bar(P(0, y - 0.3, -0.05), P(0, y + 1.02, -0.05), 0.035, WOOD_D);
      const R = L, n = 14, H = y + 0.9, rim = (a: number, d: number): V3 => P(Math.cos(a) * R, H + Math.sin(a) * R, d);
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, c = ((k + 1) / n) * Math.PI * 2; b.tri(P(0, H, 0.012), rim(a, 0.012), rim(c, 0.012), CUT); b.tri(P(0, H, -0.015), rim(c, -0.015), rim(a, -0.015), CUT, 0.9); b.quad(rim(a, 0.012), rim(a, -0.015), rim(c, -0.015), rim(c, 0.012), WOOD_D); }
      return;
    }
    case 'letters': {
      // 手前へゆるく傾いた平たい岩。字は上の面（signOf）
      const lo = LETTER.lo, hi = LETTER.hi, D = LETTER.d, col = shade(ROCK, 0.8 + 0.12 * hash2(S, 1, 71)), base = Math.min(g(-L, D), g(L, D), g(-L, -D), g(L, -D), y) - 0.25, w = L + 0.12;
      const top: V3[] = [P(-w, y + lo, D), P(-w * 0.2, y + lo - 0.02, D * 1.18), P(w, y + lo, D), P(w * 1.05, y + hi, -D), P(-w * 0.94, y + hi, -D)], c = P(0, y + (lo + hi) / 2, 0);
      const foot: V3[] = [P(-w * 1.12, base, D * 1.25), P(-w * 0.2, base, D * 1.45), P(w * 1.1, base, D * 1.25), P(w * 1.15, base, -D * 1.2), P(-w * 1.05, base, -D * 1.2)];
      for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; b.tri(c, top[i], top[j], col, 1.04); b.quad(foot[i], foot[j], top[j], top[i], col, 0.78 + 0.08 * (i % 3)); }
      for (let i = 0; i < 9; i++) { const a = i * 0.72 + hash2(S, i, 72), o = Math.cos(a) * (w * 1.25), d = Math.sin(a) * D * 1.9, k = 0.12 + 0.16 * hash2(S, i, 73); stone(b, P(o, g(o, d) + k * 0.3, d), k * 1.2, k * 0.7, k, a * 3, shade(ROCK, 0.72 + 0.3 * hash2(S, i, 74)), S + i); }
      return;
    }
    case 'brace': {
      // ハシゴの根元：寝かせた丸太 2 本と杭、両わきの岩へ張ったワイヤー
      for (const [d, h] of [[0, 0.1], [0.26, 0.26]]) b.tube([P(-L, g(-L, d) * 0.3 + y * 0.7 + h, d), P(L, g(L, d) * 0.3 + y * 0.7 + h, d)], [0.1, 0.11], 8, shade(LOG, 0.92));
      for (const s of [-1, 1]) {
        b.bar(P(s * (L - 0.25), y - 0.35, 0.16), P(s * (L - 0.25), y + 0.62, 0.12), 0.04, WOOD_D);
        const o = s * (L + 0.5), f = P(o, g(o, -0.9) + 0.35, -0.9);
        b.bar(P(s * 0.24, y + 1.7, -0.45), f, 0.007, STEEL_D); b.bar(P(s * 0.24, y + 0.5, -0.12), P(s * L, g(s * L, 0.1) + 0.15, 0.1), 0.007, STEEL_D);
      }
      return;
    }
    case 'pegs': {
      // コの字の鉄：幅 30 cm、斜面に沿って左右へ少しずらす
      const n = q.h ?? 5, RU = q.look === 'yellow' ? C(196, 104, 48) : C(118, 72, 50); // 宝剣岳だけ、色あせた橙（2025 年 8 月の記録の写真）
      for (let i = 0; i < n; i++) {
        const d = L - (q.len * (i + 0.5)) / n, o = i % 2 ? 0.17 : -0.17, h = (e: number) => P(e, g(e, d) + 0.14, d + 0.1), k = (e: number) => P(e, g(e, d - 0.05) - 0.04, d - 0.06);
        const p = h(o - 0.15), r = h(o + 0.15); b.bar(p, r, 0.013, RU); b.bar(k(o - 0.15), p, 0.012, RU); b.bar(k(o + 0.15), r, 0.012, RU);
      }
      return;
    }
    case 'blades': {
      // 薄い板を、道の向きに立てて少しずつ重ねる。道のわき 0.75 m より内側には出さない
      for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
        const r = (n: number) => hash2(S + s * 31, i, n), o = s * (0.78 + 1.5 * r(1) ** 1.3), d = -L + q.len * ((i + r(2)) / 9), w = 0.35 + 0.6 * r(3), T = 0.035 + 0.05 * r(4), h = (0.3 + 0.75 * r(5)) * (Math.abs(o) < 1.1 ? 0.75 : 1), tilt = s * (0.04 + 0.2 * r(6)), sk = 0.35 * (r(7) - 0.5);
        const base = Math.min(g(o, d - w), g(o, d + w), g(o + s * 0.15, d)) - 0.3, top = g(o, d), c = shade(C(126, 127, 116), 0.72 + 0.45 * r(8));
        const V = (e: number, y1: number, f: number): V3 => P(o + e + tilt * (y1 - top), y1, d + f + sk * (y1 - top));
        const A = (e: number) => [V(e, base, -w), V(e, base, w), V(e, top + h * (0.35 + 0.5 * r(9)), w * 0.75), V(e, top + h, w * (0.5 * r(10) - 0.3)), V(e, top + h * (0.3 + 0.5 * r(11)), -w * 0.8)], F = A(T), B = A(-T);
        b.quad(F[0], F[1], F[2], F[3], c); b.quad(F[0], F[3], F[4], F[0], c); b.quad(B[3], B[2], B[1], B[0], c); b.quad(B[0], B[4], B[3], B[0], c);
        for (let k = 1; k < 5; k++) { const n = (k + 1) % 5; b.quad(F[k], B[k], B[n], F[n], shade(c, 1.12)); }
      }
      return;
    }
    case 'ring': {
      if (!near) return;
      const H = y + (q.up ?? 1.2), n = 20, at = (a: number, r: number): V3 => P(Math.cos(a) * r, H + Math.sin(a) * r, 0);
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, c = ((k + 1) / n) * Math.PI * 2, r = L * (0.72 + 0.05 * hash2(S, k, 3)); b.quad(at(a, r), at(a, L), at(c, L), at(c, r), PAINT); }
      return;
    }
    case 'num': // 木の柱
      b.bar(P(0, y - 0.3, -0.05), P(0, y + 1.42, -0.05), 0.04, WOOD_D);
      return;
    case 'low': {
      // 背のない低いベンチ：厚い板と、丸太を輪切りにした脚
      b.box(P(0, y + 0.37, 0), side(0.82), up(0.04), fwd(0.18), WOOD, 1, true);
      for (const o of [-0.56, 0.56]) b.tube([P(o, y + 0.34, 0), P(o, g(o, 0) - 0.15, 0)], [0.13, 0.13], 8, WOOD_D);
      return;
    }
    case 'log': {
      // 半割りの丸太：上が平らな面
      const n = 7, r = 0.21, top = y + 0.44;
      for (let k = 0; k < n; k++) {
        const a = Math.PI + (k / n) * Math.PI, c = Math.PI + ((k + 1) / n) * Math.PI;
        b.quad(P(-L, top + Math.sin(a) * r, Math.cos(a) * r), P(L, top + Math.sin(a) * r, Math.cos(a) * r), P(L, top + Math.sin(c) * r, Math.cos(c) * r), P(-L, top + Math.sin(c) * r, Math.cos(c) * r), LOG, 0.8 + 0.06 * k);
        for (const s of [-1, 1]) b.tri(P(s * L, top, 0), P(s * L, top + Math.sin(a) * r, Math.cos(a) * r), P(s * L, top + Math.sin(c) * r, Math.cos(c) * r), CUT, 0.92);
        for (const s of [-1, 1]) b.tri(P(s * L, top, 0), P(s * L, top + Math.sin(c) * r, Math.cos(c) * r), P(s * L, top + Math.sin(a) * r, Math.cos(a) * r), CUT, 0.92);
      }
      b.quad(P(-L, top, r), P(L, top, r), P(L, top, -r), P(-L, top, -r), CUT);
      for (const o of [-L + 0.35, L - 0.35]) b.box(P(o, (top - 0.14 + g(o, 0) - 0.2) / 2, 0), side(0.13), up((top - 0.14 - g(o, 0) + 0.2) / 2), fwd(0.24), WOOD_D);
      return;
    }
    case 'pillar': {
      // 石の門柱：台石の上に四角い柱、頭は低い四角すい
      if (q.look === 'white') { const H = q.h ?? 4, r = q.len / 2; b.box(P(0, y + H / 2 - 0.2, 0), side(r), up(H / 2 + 0.2), fwd(r), C(214, 212, 204)); b.box(P(0, y + 0.1, 0), side(r * 2), up(0.3), fwd(r * 2), C(120, 112, 106)); return; }
      const lo = Math.min(g(-0.3, -0.3), g(0.3, 0.3), g(-0.3, 0.3), g(0.3, -0.3)), H = 2.05, r = 0.2;
      b.box(P(0, (lo - 0.2 + y + 0.18) / 2, 0), side(0.32), up((y + 0.38 - lo) / 2), fwd(0.32), shade(GRANITE, 0.86));
      b.box(P(0, y + 0.18 + H / 2, 0), side(r), up(H / 2), fwd(r), GRANITE);
      const t = P(0, y + 0.18 + H + 0.14, 0), e = y + 0.18 + H, A = P(-r, e, r), B = P(r, e, r), D = P(r, e, -r), E = P(-r, e, -r);
      b.tri(A, B, t, GRANITE, 1.05); b.tri(B, D, t, GRANITE, 0.95); b.tri(D, E, t, GRANITE, 0.9); b.tri(E, A, t, GRANITE, 0.95);
      return;
    }
    case 'guide': {
      // 案内板：2 本の柱、板、小さな屋根
      for (const o of [-L + 0.05, L - 0.05]) b.bar(P(o, g(o, -0.05) - 0.3, -0.05), P(o, y + 2.12, -0.05), 0.055, WOOD_D);
      b.box(P(0, y + 1.42, -0.02), side(L - 0.08), up(0.6), fwd(0.03), WOOD, 1, true);
      for (const s of [-1, 1]) { const a = P(-L - 0.1, y + 2.28, -0.05), c = P(L + 0.1, y + 2.28, -0.05), d = P(L + 0.1, y + 2.08, -0.05 + s * 0.32), e = P(-L - 0.1, y + 2.08, -0.05 + s * 0.32); if (s > 0) { b.quad(e, d, c, a, WOOD_D); b.quad(a, c, d, e, WOOD_D, 0.7); } else { b.quad(d, e, a, c, WOOD_D); b.quad(c, a, e, d, WOOD_D, 0.7); } }
      return;
    }
    case 'fence': {
      // 金網の柵：鉄の柱と横の管、網は細い線
      const n = Math.max(1, Math.round(q.len / 2)), at = (k: number, h: number): V3 => { const o = -L + (q.len * k) / n; return P(o, g(o, 0) + h, 0); };
      for (let k = 0; k <= n; k++) {
        b.bar(at(k, -0.25), at(k, 1.55), 0.03, STEEL);
        if (!k) continue;
        for (const h of [0.08, 1.5]) b.bar(at(k - 1, h), at(k, h), 0.022, STEEL);
        if (near) for (let i = 0; i < 10; i++) for (const s of [0, 1]) {
          // ひし形の網：ななめの線を両向きに
          const u0 = i / 10, a = at(k - 1, 0), c = at(k, 0), w = (u: number, h: number): V3 => [a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u + h, a[2] + (c[2] - a[2]) * u], v0 = 0.08 + 1.42 * u0;
          if (s) { b.bar(w(0, v0), w(1 - u0, 1.5), 0.005, STEEL_D); b.bar(w(u0, 0.08), w(1, 1.5 - 1.42 * u0), 0.005, STEEL_D); } else { b.bar(w(0, v0), w(u0, 0.08), 0.005, STEEL_D); b.bar(w(u0, 1.5), w(1, v0), 0.005, STEEL_D); }
        }
      }
      return;
    }
    case 'dial': {
      // 方位盤：石を貼った丸い台に、明るい石のふちと、黒っぽい金属の丸い板
      const n = near ? 18 : 8, lo = Math.min(g(-0.5, 0), g(0.5, 0), g(0, -0.5), g(0, 0.5)) - 0.2, PALE_S = C(206, 200, 186);
      b.tube([P(0, lo, 0), P(0, y + 0.82, 0)], [0.5, 0.46], n, shade(ROCK, 0.72));
      if (near) for (let r = 0; r < 5; r++) for (let i = 0; i < 12; i++) { const a = ((i + (r & 1) * 0.5) / 12) * Math.PI * 2; stone(b, P(Math.cos(a) * 0.44, y + 0.06 + r * 0.17, Math.sin(a) * 0.44), 0.12, 0.085, 0.1, a, shade(ROCK, 0.85 + 0.3 * hash2(S, r * 20 + i, 5)), S + r * 20 + i); }
      b.tube([P(0, y + 0.8, 0), P(0, y + 0.96, 0), P(0, y + 0.965, 0)], [0.6, 0.6, 0.02], n, PALE_S);
      b.tube([P(0, y + 0.96, 0), P(0, y + 0.995, 0), P(0, y + 1, 0)], [0.46, 0.46, 0.02], n, C(70, 72, 74));
      if (near) for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); b.bar(P(c * 0.3, y + 1, s * 0.3), P(c * (i % 6 ? 0.38 : 0.43), y + 1, s * (i % 6 ? 0.38 : 0.43)), 0.004, C(176, 172, 158)); }
      return;
    }
    case 'spring': {
      // 力水：ぬれた岩のあいだから出た白い管と、小さな水たまり
      const D = C(86, 88, 82);
      for (const [o, h, d, r] of [[-0.42, 0.2, -0.2, 0.42], [0.36, 0.26, -0.28, 0.46], [0, 0.42, -0.45, 0.44], [-0.55, 0.05, 0.3, 0.24], [0.52, 0.04, 0.32, 0.26]]) stone(b, P(o, g(o, d) + h, d), r, r * 0.72, r * 0.8, o * 5, shade(D, 0.85 + 0.3 * hash2(S, Math.round(o * 10) + 9, 5)), S + Math.round(o * 10));
      const h = g(0, -0.1) + 0.55;
      b.bar(P(0.02, h + 0.06, -0.42), P(0, h, 0.06), 0.028, C(226, 228, 224));
      if (!winter) { b.bar(P(0, h - 0.01, 0.07), P(0, g(0, 0.14) + 0.04, 0.14), 0.012, C(206, 222, 226)); b.box(P(0, g(0, 0.2) + 0.02, 0.2), side(0.26), up(0.012), fwd(0.18), WET); }
      return;
    }
    case 'stump': {
      // 立ち枯れの根株：こけに覆われ、上が折れて、首をもたげた形に残る
      const M = C(74, 92, 50), B = C(104, 84, 62);
      b.tube([P(-0.1, y - 0.3, 0), P(-0.05, y + 0.5, 0), P(0.02, y + 1.3, 0), P(0.2, y + 1.9, 0.05), P(0.52, y + 2.15, 0.1), P(0.86, y + 2.08, 0.12)], [0.5, 0.36, 0.28, 0.23, 0.17, 0.07], near ? 9 : 6, B);
      b.tube([P(-0.16, y + 0.1, 0.03), P(-0.12, y + 0.6, 0.04), P(-0.02, y + 1.35, 0.03), P(0.14, y + 1.98, 0.05)], [0.42, 0.33, 0.24, 0.12], near ? 8 : 5, M);
      b.tube([P(0.1, y + 1.05, 0.15), P(0.5, y + 1.15, 0.35), P(0.62, y + 1, 0.42)], [0.12, 0.07, 0.03], 5, B);
      for (const [a, l] of [[0.4, 1], [1.7, 0.9], [2.9, 1.1], [4.1, 0.8], [5.3, 1]]) { const c = Math.cos(a), s = Math.sin(a); b.tube([P(c * 0.25, y + 0.3, s * 0.25), P(c * l * 0.7, g(c * l * 0.7, s * l * 0.7) + 0.08, s * l * 0.7), P(c * l, g(c * l, s * l) - 0.1, s * l)], [0.2, 0.12, 0.05], 5, M); }
      return;
    }
    case 'tap': {
      // 蛇口：コンクリートの柱と、足もとの受け
      b.box(P(0, y + 0.06, 0.14), side(0.36), up(0.1), fwd(0.3), CONC); b.box(P(0, y + 0.165, 0.16), side(0.28), up(0.006), fwd(0.2), WET);
      b.box(P(0, y + 0.42, -0.22), side(0.09), up(0.56), fwd(0.09), CONC, 1.05);
      b.bar(P(0, y + 0.8, -0.14), P(0, y + 0.8, 0.02), 0.018, STEEL); b.bar(P(0, y + 0.8, 0.02), P(0, y + 0.7, 0.03), 0.014, STEEL); b.bar(P(-0.045, y + 0.86, -0.05), P(0.045, y + 0.86, -0.05), 0.01, STEEL);
      return;
    }
    case 'gabion': {
      // ふとんかご：金網の箱に、角ばった石か丸い石を詰めて並べる。道の側は低く、沢の側は下まで。
      // さびた網（八丁坂）は、道と反対の山側へ地面が上がる所で、2〜3 段を後ろへずらして積む
      const rust = q.look === 'rust', rise = rust ? (g(-L * 0.6, -1.5) + g(L * 0.6, -1.5)) / 2 - g(0, 0.4) : 0, tiers = rise > 1.15 ? 3 : rise > 0.45 ? 2 : 1, wire = rust ? C(104, 66, 48) : shade(STEEL, 0.8), r1 = rust ? (near ? 0.006 : 0.012) : near ? 0.007 : 0.012;
      for (let n = 0; n < tiers; n++) {
        const back = -0.62 * n, top = (rust ? Math.max(g(-L, 0.4), g(L, 0.4)) + 0.42 : Math.max(g(-L, 0.9), g(L, 0.9)) + 0.18) + n * 0.44, lo = n ? top - 0.62 : Math.min(g(-L, -0.5), g(0, -0.5), g(L, -0.5), rust ? g(0, 0.5) : 1e9) - (rust ? 0.2 : 0.35), hd = 0.45, rows = Math.max(2, Math.ceil((top - lo) / 0.24)), rh = (top - lo) / rows;
        b.box(P(0, (top + lo) / 2 - 0.05, back), side(L - 0.06), up((top - lo) / 2 - 0.08), fwd(hd - 0.08), shade((rust ? PALE_ROCK : ROCK2), 0.55));
        const m = rust ? 5 : near ? 11 : 6, put = (o: number, h: number, d: number, k: number) => { const w = q.len / m, K = k + n * 333; stone(b, P(o + (hash2(S, K, 5) - 0.5) * 0.07, h, d + back), w * (0.4 + 0.12 * hash2(S, K, 6)), rh * (0.4 + 0.12 * hash2(S, K, 4)), 0.12, q.yaw + (hash2(S, K, 7) - 0.5) * 0.7, shade(hash2(S, K, 8) < 0.35 ? ROCK2 : rust ? PALE_ROCK : ROCK, 0.6 + 0.48 * hash2(S, K, 9)), S + K); };
        for (let r = 0; r < rows; r++) for (let i = 0; i < m; i++) {
          const o = -L + (q.len * (i + 0.5 + (r & 1 ? 0.22 : -0.22) * (i && i < m - 1 ? 1 : 0))) / m, h = lo + rh * (r + 0.5);
          if (!rust) put(o, h, -hd + 0.1, r * 40 + i);
          if (rust || r > rows - 3) put(o, h, hd - 0.1, r * 40 + i + 20);
          if (rust && i < 3) for (const e of [-1, 1]) stone(b, P(e * (L - 0.06), h, back - 0.3 + i * 0.3), 0.1, rh * 0.5, 0.17, q.yaw, shade(PALE_ROCK, 0.6 + 0.48 * hash2(S + n, r * 9 + i, 12 + e)), S + r * 50 + i + e * 7);
        }
        if (near) for (let i = 0; i < m; i++) for (const d of [-0.2, 0.02, 0.22]) put(-L + (q.len * (i + 0.5)) / m, top - rh * 0.4, d, 900 + i * 3 + Math.round(d * 10));
        // 金網のふちと、縦横の線（さびた網は、道の側の面と上の面）
        const Q = (o: number, h: number, d: number) => P(o, h, d + back);
        for (const d of [-hd - 0.02, hd + 0.02]) { b.bar(Q(-L, top, d), Q(L, top, d), r1 * 1.6, wire); for (const o of [-L, 0, L]) b.bar(Q(o, d < 0 && !rust ? lo : top - 0.6, d), Q(o, top, d), r1 * 1.6, wire); }
        for (const o of [-L, L]) b.bar(Q(o, top, -hd), Q(o, top, hd), r1 * 1.6, wire);
        if (rust) {
          const f = hd + 0.03, st = near ? 0.2 : 0.4;
          for (let h = lo + 0.2; h < top - 0.06; h += st) b.bar(Q(-L, h, f), Q(L, h, f), r1, wire);
          for (let o = -L + st; o < L - 0.05; o += st) { b.bar(Q(o, Math.max(lo + 0.1, top - 0.7), f), Q(o, top, f), r1, wire); if (near) b.bar(Q(o, top + 0.02, -hd), Q(o, top + 0.02, f), r1, wire); }
        } else if (near) { for (let h = lo + 0.3; h < top - 0.08; h += 0.24) b.bar(P(-L, h, -hd - 0.025), P(L, h, -hd - 0.025), r1, wire); for (let o = -L + 0.25; o < L; o += 0.25) b.bar(P(o, lo + 0.2, -hd - 0.025), P(o, top, -hd - 0.025), r1, wire); }
      }
      return;
    }
    case 'wall': {
      // 低い石積み：谷側は地面まで、広場の側は少し顔を出す
      const m = Math.round(q.len / 0.5);
      for (let i = 0; i < m; i++) {
        const o = -L + (q.len * (i + 0.5)) / m, top = g(o, 0.8) + 0.28 + 0.08 * hash2(S, i, 3), lo = Math.min(g(o, -0.5), g(o, 0)) - 0.25, rows = Math.max(1, Math.ceil((top - lo) / 0.32));
        for (let r = 0; r < rows; r++) stone(b, P(o + (r & 1 ? 0.12 : -0.08), lo + ((top - lo) * (r + 0.5)) / rows, (hash2(S, i, r + 20) - 0.5) * 0.1), 0.3, ((top - lo) / rows) * 0.56, 0.28, q.yaw + (hash2(S, i, r + 30) - 0.5) * 0.5, shade(hash2(S, i, r + 40) < 0.3 ? ROCK2 : ROCK, 0.76 + 0.4 * hash2(S, i, r + 50)), S + i * 9 + r);
      }
      return;
    }
    case 'plank': {
      // 渡し板：石のあいだに 2 枚（道に沿って長い）
      const a = g(0, L), c = g(0, -L), hi = Math.max(0, y - (a + c) / 2) + 0.03;
      for (const o of [-0.17, 0.17]) {
        const p = P(o, a + hi, L), r = P(o, c + hi, -L), d: V3 = [(p[0] - r[0]) / 2, (p[1] - r[1]) / 2, (p[2] - r[2]) / 2];
        b.box([(p[0] + r[0]) / 2, (p[1] + r[1]) / 2 - 0.03, (p[2] + r[2]) / 2], side(0.15), up(0.028), d, shade(WOOD, o < 0 ? 1.05 : 0.92), 1, true);
      }
      return;
    }
    case 'paint': {
      // 岩：正面が少し上を向いた平らな面。そこに白いペンキの ○ か ↑
      const h = 0.3 + 0.24 * hash2(S, 1, 61), w = 0.36 + 0.2 * hash2(S, 2, 61), dz = 0.3, tilt = 0.5, col = shade(ROCK, 0.8 + 0.3 * hash2(S, 3, 61)), y0 = Math.min(g(-w, 0), g(w, 0), g(0, dz), y) - 0.15, top = y + h;
      // 正面の面の上の点（u 横、v 上へ）
      const F = (u: number, v: number, o = 0): V3 => P(u, y0 + (top - y0) * v + o * tilt, dz * (1 - v * tilt * 1.5) + o);
      const kn: [number, number][] = [[-w * 1.1, 0], [w * 1.05, 0], [w * 0.95, 0.72], [w * 0.4, 1], [-w * 0.55, 0.96], [-w, 0.6]], back = kn.map(([u, v]): V3 => P(u * 0.86, y0 + (top - y0) * v * 0.9, -dz - 0.12));
      for (let i = 1; i + 1 < kn.length; i++) b.tri(F(...kn[0]), F(...kn[i]), F(...kn[i + 1]), col, 1.04);
      for (let i = 1; i < kn.length; i++) b.quad(F(...kn[i]), back[i], back[(i + 1) % kn.length], F(...kn[(i + 1) % kn.length]), col, 0.82 + 0.1 * (i % 3));
      for (let i = 1; i + 1 < kn.length; i++) b.tri(back[0], back[i + 1], back[i], col, 0.8);
      if (!near) return;
      const cy = 0.62, sv = 1 / (top - y0), G = (u: number, v: number) => F(u, cy + v * sv, 0.012), k = 0.13;
      if (q.text === '↑') {
        const poly = (p: [number, number][]) => { for (let i = 1; i + 1 < p.length; i++) b.tri(G(...p[0]), G(...p[i]), G(...p[i + 1]), PAINT); };
        poly([[-0.022, -k], [0.022, -k], [0.022, k * 0.9], [-0.022, k * 0.9]]);
        for (const s of [-1, 1]) { const p: [number, number][] = [[0, k * 1.1], [s * 0.085, k * 0.3], [s * 0.05, k * 0.2], [0, k * 0.7]]; poly(s > 0 ? p.reverse() : p); }
      } else for (let i = 0; i < 14; i++) {
        const a0 = (i / 14) * Math.PI * 2, a1 = ((i + 1) / 14) * Math.PI * 2, ri = k * 0.68, r = (a: number) => k * (1 + 0.08 * Math.sin(a * 3 + S));
        b.quad(G(Math.cos(a0) * ri, Math.sin(a0) * ri), G(Math.cos(a0) * r(a0), Math.sin(a0) * r(a0)), G(Math.cos(a1) * r(a1), Math.sin(a1) * r(a1)), G(Math.cos(a1) * ri, Math.sin(a1) * ri), PAINT);
      }
    }
    default: { const T = { P, g, side, fwd, stone, seed: S }; if (!buildKisoBit(b, q, T, near) && !buildAkaBit(b, q, T, near)) buildTakaoBit(b, q, T, near, winter); }
  }
}

// ---------------------------------------------------------------- 字の入る板（近くだけ作る）

/** 上に小さい白い字、下に大きい黄色の字の板（band が色でなく字） */
const TWO = (q: RouteBit) => q.kind === 'board' && !!q.band && q.band[0] !== '#';
const FONT = '"Hiragino Sans", "Noto Sans JP", sans-serif', BRUSH = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", "Noto Serif CJK JP", serif';
function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, key: string) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  draw(g);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return patchMaterial(new THREE.MeshLambertMaterial({ map }), { key });
}
type Sign = THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
/** 正面の板。y は柱の足もとの地面からの高さ、d は柱のまん中から前へ */
function signOf(q: RouteBit): { mesh: Sign; y: number; d: number } | null {
  if (q.kind === 'num') {
    // 黄色い六角の板、赤いふち
    const R = 0.21, geo = new THREE.CircleGeometry(R, 6), mat = canvas(192, 192, (g) => {
      const hex = (r: number, c: string) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(96 + Math.cos((i * Math.PI) / 3) * r, 96 + Math.sin((i * Math.PI) / 3) * r); g.fill(); };
      g.fillStyle = '#c8281e'; g.fillRect(0, 0, 192, 192); hex(82, '#f6d21c');
      g.fillStyle = '#16120c'; g.font = `bold 27px ${FONT}`; g.fillText('大倉尾根', 96, 66);
      g.font = `bold 50px ${FONT}`; g.fillText(`No.${q.text}`, 96, 114);
    }, 'rb-num');
    mat.side = THREE.DoubleSide;
    return { mesh: new THREE.Mesh(geo, mat), y: 1.24, d: 0.005 };
  }
  if (TWO(q)) {
    const h = q.h ?? 0.5, H = Math.round((768 * h) / q.len);
    return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(q.len, h), canvas(768, H, (g) => {
      g.fillStyle = '#45342c'; g.fillRect(0, 0, 768, H);
      for (let i = 0; i < 30; i++) { g.fillStyle = i % 3 ? 'rgba(20,14,12,0.3)' : 'rgba(150,132,118,0.28)'; g.fillRect(((i * 271) % 700) - 100, ((i * 17) % 30) / 30 * H, 200 + ((i * 97) % 380), 1 + (i % 2)); }
      g.fillStyle = '#e8e4da'; g.font = `bold ${H * 0.26}px ${BRUSH}`; g.fillText(q.band!, 270, H * 0.22);
      g.fillStyle = '#e0a838'; g.font = `bold ${H * 0.52}px ${BRUSH}`; g.fillText([...(q.text ?? '')].join(' '), 440, H * 0.68);
    }, 'rb-two')), y: q.up ?? 1.35, d: 0.02 };
  }
  if (q.kind === 'board' || q.kind === 'stick') {
    const H = q.h ?? 0.6, w = 512, h = Math.round((512 * H) / q.len), L = (q.text ?? '').split('\n'), S = BOARD[q.look ?? 'brown'];
    return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(q.len - 0.03, H - 0.03), canvas(w, h, (g) => {
      g.fillStyle = S.bg; g.fillRect(0, 0, w, h);
      // 注意の札は、1 行目が赤い帯に白い字
      if (q.look === 'warn') { g.fillStyle = '#c62f22'; g.fillRect(0, 0, w, h / L.length); }
      g.fillStyle = S.ink;
      const s = Math.min((h / L.length) * 0.72, ...L.map((l) => (w * 0.92) / [...l].reduce((a, c) => a + (c < '\u3000' ? 0.58 : 1), 0)));
      if (q.band && !TWO(q)) { g.fillStyle = q.band; g.fillRect(0, h * 0.955, w, h * 0.045); g.fillStyle = S.ink; }
      g.font = `bold ${s}px ${FONT}`; L.forEach((l, i) => { if (q.look === 'warn') g.fillStyle = i ? S.ink : '#fbf6ea'; g.fillText(l, w / 2, h * ((i + 0.5) / L.length)); });
    }, 'rb-board')), y: q.up ?? 1.35, d: 0.021 };
  }
  if (q.kind === 'disc') return { mesh: new THREE.Mesh(new THREE.CircleGeometry(q.len / 2 - 0.02, 14), canvas(96, 96, (g) => { g.fillStyle = '#c3a57c'; g.fillRect(0, 0, 96, 96); g.fillStyle = '#231a12'; g.font = `bold 58px ${FONT}`; g.fillText(q.text ?? '', 48, 51); }, 'rb-disc')), y: 0.9, d: 0.018 };
  if (q.kind === 'letters') {
    // 岩の上の面に、はけで書いたような白い字（まわりは透けて、下の岩が見える）
    const D = LETTER.d, len = Math.hypot(2 * D, LETTER.hi - LETTER.lo), t = [...(q.text ?? '')], mat = canvas(640, 200, (g) => {
      const s = Math.min(150, 600 / t.length); g.font = `bold ${s}px ${FONT}`; g.fillStyle = '#eeeee6';
      t.forEach((c, i) => { g.save(); g.translate(320 + (i - (t.length - 1) / 2) * s, 100 + ((i * 7) % 3 - 1) * 5); g.rotate((((i * 5) % 4) - 1.5) * 0.03); g.fillText(c, 0, 0); g.restore(); });
    }, 'rb-letters');
    mat.transparent = true; mat.alphaTest = 0.35; mat.polygonOffset = true; mat.polygonOffsetFactor = -2;
    return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(q.len, Math.min(len, q.len * 0.31)).rotateX(-Math.atan2(2 * D, LETTER.hi - LETTER.lo)), mat), y: (LETTER.lo + LETTER.hi) / 2 + 0.012, d: 0.006 };
  }
  if (q.kind === 'senjo') {
    // 古い木の板に、黒い筆の字。木目は細い横の筋
    const wood = q.look === 'wood', w = q.len + (wood ? -0.06 : 0.56), h = wood ? 0.6 : 0.52, H = Math.round((1024 * h) / w);
    return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(w, h), canvas(1024, H, (g) => {
      g.fillStyle = '#a39c8e'; g.fillRect(0, 0, 1024, H);
      for (let i = 0; i < 46; i++) { const y = ((i * 37) % 46) / 46 * H, x = (i * 271) % 900; g.fillStyle = i % 3 ? 'rgba(92,84,72,0.22)' : 'rgba(214,208,194,0.3)'; g.fillRect(x - 200, y, 260 + ((i * 97) % 420), 1 + (i % 3)); }
      const t = [...(q.text ?? '')], s = Math.min(H * 0.74, 900 / t.length); g.fillStyle = '#191714'; g.font = `bold ${s}px ${BRUSH}`;
      t.forEach((c, i) => g.fillText(c, 512 + (i - (t.length - 1) / 2) * s * (wood ? 1.55 : 1.02), H * 0.54));
    }, 'rb-senjo')), y: wood ? 1.02 : 1.42, d: wood ? 0.164 : 0.124 };
  }
  if (q.kind === 'iyasaka') { const r = q.len / 2 + 0.006, n = [...(q.text ?? '')], H = q.h ?? 1.9; return { mesh: new THREE.Mesh(new THREE.CylinderGeometry(r, r, H * 0.62, 10, 1, true, -0.7, 1.4), canvas(200, 400, (g) => { g.fillStyle = '#264a94'; g.fillRect(0, 0, 200, 400); g.fillStyle = '#e8c566'; g.font = `bold 128px ${FONT}`; n.forEach((c, i) => g.fillText(c, 100, 110 + i * 180)); }, 'rb-iyasaka')), y: H * 0.5, d: 0 }; }
  if (q.kind === 'hyochu') {
    const t = [...(q.text ?? '')];
    if (q.look === 'white') { const h = (q.h ?? 3.3) - 0.5; return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(0.36, h), canvas(96, 720, (g) => { g.fillStyle = '#e2e0d8'; g.fillRect(0, 0, 96, 720); g.fillStyle = '#1b1916'; const s = Math.min(82, 700 / t.length); g.font = `bold ${s}px ${BRUSH}`; t.forEach((c, i) => g.fillText(c, 48, 360 + (i - (t.length - 1) / 2) * s * 1.04)); }, 'rb-hyochu')), y: 0.4 + h / 2, d: 0.079 }; }
    return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(0.24, 1.8), canvas(72, 540, (g) => { g.fillStyle = q.look === 'gray' ? '#8f887c' : '#cdbf9f'; g.fillRect(0, 0, 72, 540); g.fillStyle = '#1f1b16'; const s = Math.min(64, 520 / t.length); g.font = `bold ${s * 0.92}px ${q.look === 'gray' ? BRUSH : FONT}`; t.forEach((c, i) => g.fillText(c, 36, 270 + (i - (t.length - 1) / 2) * s)); }, 'rb-hyochu')), y: (q.h ?? 2.3) - 1, d: 0.134 };
  }
  if (q.kind === 'trisign') {
    // 三角の板に収まるように、上は小さく 2 行
    const mat = canvas(512, 224, (g) => { g.fillStyle = '#866e54'; g.fillRect(0, 0, 512, 224); g.fillStyle = '#f2ede0'; g.font = `bold 62px ${FONT}`; g.fillText('丹沢大山', 256, 62); g.font = `bold 86px ${FONT}`; g.fillText('国定公園', 256, 160); }, 'rb-tri');
    return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.43), mat), y: 1.24, d: 0.056 };
  }
  if (q.kind === 'treetag') return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.24), canvas(256, 160, (g) => { g.fillStyle = '#f0cf34'; g.fillRect(0, 0, 256, 160); g.fillStyle = '#1f1a14'; g.font = `bold 62px ${FONT}`; const t = q.text ?? ''; g.fillText(t.slice(0, 3), 128, 46); g.fillText(t.slice(3), 128, 116); }, 'rb-tag')), y: 1.5, d: 0.028 };
  if (q.kind === 'natural') return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.17), canvas(384, 105, (g) => { g.fillStyle = '#23211f'; g.fillRect(0, 0, 384, 105); g.fillStyle = '#f0eee6'; g.font = `bold 74px ${FONT}`; g.fillText(q.text ?? '', 192, 56); }, 'rb-natural')), y: (q.h ?? 1.1) * 0.42, d: 0.135 };
  if (q.kind === 'nobori') {
    const mat = canvas(96, 352, (g) => { g.fillStyle = '#1f56a8'; g.fillRect(0, 0, 96, 352); g.fillStyle = '#fbfbf6'; g.font = `bold 82px ${FONT}`; [...(q.text ?? '')].forEach((c, i, a) => g.fillText(c, 48, (352 * (i + 0.5)) / a.length)); }, 'rb-nobori');
    mat.side = THREE.DoubleSide;
    return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(0.46, 1.7).translate(0.25, 0, 0), mat), y: 1.54, d: 0 };
  }
  if (q.kind === 'mark') {
    const [a, c] = (q.text ?? '').split('\n');
    return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(0.24, 1.5), canvas(96, 600, (g) => {
      g.fillStyle = q.band ? '#4a3426' : '#c9a678'; g.fillRect(0, 0, 96, 600); if (q.band) { g.fillStyle = q.band; g.fillRect(0, 12, 96, 30); } g.fillStyle = q.band ? '#f2ede2' : '#231a12'; g.font = `bold 76px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif`;
      const t0 = q.band ? 92 : 44; [...a].forEach((q, i, A) => g.fillText(q, 48, t0 + (i * (544 - t0)) / A.length)); g.font = `bold 32px ${FONT}`; g.fillText(c ?? '', 48, 566);
    }, 'rb-mark')), y: 1.3, d: 0.134 };
  }
  if (q.kind === 'postbox') return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.12), canvas(256, 62, (g) => { g.fillStyle = '#f0ece0'; g.fillRect(0, 0, 256, 62); g.fillStyle = '#2a2018'; g.font = `bold 44px ${FONT}`; g.fillText(q.text ?? '', 128, 33); }, 'rb-post')), y: 1.27, d: 0.124 };
  if (q.kind === 'pillar' && q.text) {
    const t = [...q.text];
    return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(0.3, 1.75), canvas(96, 560, (g) => {
      g.fillStyle = '#aca8a0'; g.fillRect(0, 0, 96, 560);
      g.fillStyle = '#2a2724'; const s = Math.min(70, 540 / t.length); g.font = `bold ${s * 0.92}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif`;
      t.forEach((c, i) => g.fillText(c, 48, 280 + (i - (t.length - 1) / 2) * s));
    }, 'rb-pillar')), y: 1.22, d: 0.206 };
  }
  if (q.kind === 'guide') {
    const L = q.len;
    return { mesh: new THREE.Mesh(new THREE.PlaneGeometry(L - 0.24, 1.1), canvas(512, 320, (g) => {
      // 絵地図：尾根の道と、上の山頂（実物の図は写さない）
      g.fillStyle = '#e9e4d2'; g.fillRect(0, 0, 512, 320); g.fillStyle = '#b9cf9c'; g.beginPath(); g.moveTo(20, 300); g.lineTo(150, 150); g.lineTo(256, 78); g.lineTo(380, 160); g.lineTo(492, 300); g.fill();
      g.strokeStyle = '#c8462c'; g.lineWidth = 6; g.beginPath(); g.moveTo(250, 296); g.quadraticCurveTo(210, 230, 262, 190); g.quadraticCurveTo(300, 150, 256, 92); g.stroke();
      g.fillStyle = '#2c2a26'; g.font = `bold 34px ${FONT}`; g.fillText(q.text ?? '', 256, 34);
      g.font = `bold 22px ${FONT}`; const [hi, lo] = (q.band ?? '塔ノ岳|大倉').split('|'); g.fillText(hi, 330, 92); g.fillText(lo, 306, 292);
      for (const [x, y] of [[256, 92], [250, 296]]) { g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
    }, 'rb-guide')), y: 1.42, d: 0.014 };
  }
  return null;
}

const LETTERED = new Set<RouteBit['kind']>(['disc', 'letters', 'num', 'guide', 'board', 'stick', 'mark', 'nobori', 'postbox', 'natural', 'trisign', 'treetag', 'senjo', 'hyochu', 'iyasaka']);
/** 近くの字の板を、作ったり片付けたりする */
export class RouteSigns {
  private live = new Map<RouteBit, Sign>();
  private group: THREE.Group;
  constructor(group: THREE.Group) { this.group = group; }
  private drop(q: RouteBit) { const m = this.live.get(q)!; this.group.remove(m); m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); this.live.delete(q); }
  clear() { for (const q of [...this.live.keys()]) this.drop(q); }
  update(things: RouteBit[], vis: (p: { x: number; z: number }, r?: number) => boolean, surf: (x: number, z: number, q: RouteBit) => number, layer: number) {
    for (const q of [...this.live.keys()]) if (!things.includes(q)) this.drop(q); // 小屋が閉まって片づけた、のぼり
    for (const q of things) {
      if (!LETTERED.has(q.kind) && !(q.kind === 'pillar' && q.text)) continue;
      if (!vis(q, 90)) { if (this.live.has(q)) this.drop(q); continue; }
      let m = this.live.get(q);
      const s = m ? null : signOf(q);
      if (s) { m = s.mesh; m.userData.o = [s.y, s.d]; m.rotation.y = q.yaw; m.layers.set(layer); m.receiveShadow = true; this.live.set(q, m); this.group.add(m); }
      const [y, d] = m!.userData.o as [number, number];
      m!.position.set(q.x + Math.sin(q.yaw) * d, surf(q.x, q.z, q) + y, q.z + Math.cos(q.yaw) * d);
    }
  }
}
