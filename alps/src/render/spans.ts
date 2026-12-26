// 短い橋の形（位置と寸法は sim/spans.ts）。写真は形の参考だけに使い、銘板や案内の字は作らない。
// ichi：横板の床、外へ張り出した控えのある太い角材の柱、低い丸太 1 本の手すり、両端はコンクリート
// nino：赤さびた鉄の桁、縦板の床、焦げ茶の角材の柱と横木、上に丸太
// logs：白木の角材 5 本を縦に並べただけ　plank：車も通る幅の板の橋　ridge：やせた鞍部の板の橋（右に青い鉄パイプ、左に杭とロープ）
// ford：橋のない沢の飛び石　yoko：縦の丸太に短い横木を並べた、手すりのない低い橋
// pier：岩の斜面の桟橋。縦の丸太 2 本に短い板を打ち、谷側を丸太の組み脚で支える
// kago：秩父沢。石を詰めた金網のかごに、赤茶の板 3 枚ずつ
// conc：左俣林道。灰色のコンクリートの床に、低い白い縁。橋脚 2 本
// ike：鏡平の池の橋。厚い板 2 枚を縦に並べ、両わきに丸太の杭と緑のロープ
// wire：本谷橋。角材 2 列の上に赤茶の横板、両わきに角材、細い銀色の鉄の柱と横のワイヤ 3 段、上に太いワイヤ。左岸に灰色の角柱 2 本　spare：板 2 枚の仮の橋（オレンジの細い杭とロープ）
import * as THREE from 'three';
import { spanDeckY, spanWater, spanXZ, type Span } from '../sim/spans.ts';
import type { Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { carpenter } from './kappabashi.ts';
import type { Buf, V3 } from './landmarks.ts';
import { buildAkaSpan } from './akabits.ts';

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const SNOW = C(232, 238, 244), CONC = C(150, 146, 136);
/** 灰茶に枯れた木 */
const GREY = C(142, 128, 110), GREY_D = C(108, 96, 82), GREY_END = C(164, 146, 118);
/** 焦げ茶の角材と、赤さびた鉄 */
const DARK = C(84, 62, 46), DARK_D = C(64, 48, 37), RUST = C(122, 66, 44), RUST_D = C(92, 50, 36);
const REDDISH = C(140, 88, 62), REDDISH_D = C(112, 68, 48), SILVER = C(176, 181, 184), CABLE = C(96, 100, 102), PILLAR = C(152, 154, 152), ORANGE = C(214, 106, 44);
const FRESH = C(206, 180, 140), FRESH_END = C(222, 200, 162);
const BLUE = C(58, 104, 168), NET = C(96, 128, 150), ROPE = C(196, 184, 150), BOARD = C(134, 118, 98);
const STONES = [C(206, 202, 192), C(178, 174, 166), C(150, 146, 138), C(170, 152, 134)];

export function buildSpan(b: Buf, s: Span, t: Terrain, lod: 0 | 1, surf: (x: number, z: number) => number) {
  const winter = t.season.id === 'winter', hi = lod === 1, top = (c: THREE.Color) => (winter ? SNOW : c);
  const P = (u: number, y: number, v: number): V3 => { const [x, z] = spanXZ(s, u, v); return [x, y, z]; };
  const slope = (s.y1 - s.y0) / s.len, U = (k: number): V3 => [s.dx * k, slope * k, s.dz * k], W = (k: number): V3 => [-s.dz * k, 0, s.dx * k], Y = (k: number): V3 => [0, k, 0];
  const gy = (u: number, v: number) => { const [x, z] = spanXZ(s, u, v); return surf(x, z); };
  if (s.off && s.style === 'spare') return;
  const { log, stone } = carpenter(b, hi), L = s.len, hw = s.w / 2, deck = (u: number) => spanDeckY(s, u), seed = Math.round(s.x);
  /** 床と同じ傾きの角材：u の範囲、床からの高さ、v、半分の高さと幅 */
  const beam = (u0: number, u1: number, y: number, v: number, h: number, r: number, col: THREE.Color, k = 1) => b.box(P((u0 + u1) / 2, (deck(0) + slope * (u0 + u1) / 2) + y, v), U((u1 - u0) / 2), Y(h), W(r), col, k, true);
  const post = (u: number, v: number, y0: number, y1: number, r: number, col: THREE.Color, k = 1) => b.box(P(u, (y0 + y1) / 2, v), [s.dx * r, 0, s.dz * r], Y((y1 - y0) / 2), W(r), col, k);
  /** 横に張った床板 */
  const cross = (pitch: number, th: number, over: number, col: THREE.Color, dark: THREE.Color) => {
    if (!hi) { b.quad(P(0, deck(0), -hw), P(0, deck(0), hw), P(L, deck(L), hw), P(L, deck(L), -hw), top(col)); return; }
    const m = Math.round(L / pitch);
    for (let i = 0; i < m; i++) { const u = (L * (i + 0.5)) / m; b.box(P(u, deck(u) - th, 0.04 * (hash2(i, 7, seed) - 0.5)), U(L / m / 2 - 0.012), Y(th), W(hw + over), top(hash2(i, 5, seed) > 0.72 ? dark : col), 0.84 + 0.28 * hash2(i, 6, seed)); }
  };
  /** 縦に張った床板 n 枚 */
  const lengthwise = (n: number, th: number, col: THREE.Color, dark: THREE.Color) => {
    if (!hi) { b.quad(P(0, deck(0), -hw), P(0, deck(0), hw), P(L, deck(L), hw), P(L, deck(L), -hw), top(col)); return; }
    const r = hw / n, piece = 3.2, m = Math.max(1, Math.round(L / piece));
    for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const q = hash2(i * 7 + j, 4, seed); beam((L * i) / m + 0.006, (L * (i + 1)) / m - 0.006, -th + 0.006 * (q - 0.5), -hw + r * (2 * j + 1), th, r - 0.009, top(q > 0.7 ? dark : col), 0.86 + 0.26 * hash2(i, j, seed + 1)); }
  };
  /** 橋台：両端の、地面から床の下まで */
  const abut = (half: number, back: number, col: THREE.Color, y: number) => {
    for (const e of [0, 1]) {
      const u = e ? L + back / 2 - 0.35 : -back / 2 + 0.35, yt = (e ? s.y1 : s.y0) + y, lo = Math.min(gy(u, -half), gy(u, half), gy(e ? L - 0.6 : 0.6, 0)) - 0.5;
      b.box(P(u, (yt + lo) / 2, 0), [s.dx * (back / 2 + 0.35), 0, s.dz * (back / 2 + 0.35)], Y(Math.max(0.1, (yt - lo) / 2)), W(half), top(col), 0.96);
    }
  };

  if (buildAkaSpan(b, s, { P, U, Y, W, beam, log, deck, gy, top, hi, seed, abut })) { /* akabits.ts */ } else if (s.style === 'wire') {
    // ---- 本谷橋：たわんだ床にそって、柱の間ごとに分けて作る。外してある時期は、左岸の角柱だけが残る
    const v0 = hw + 0.13, vp = hw + 0.2, h = s.rail[0], n = Math.round(L / 1.5), at = (i: number) => (L * i) / n;
    for (const e of [-1, 1]) { const g = gy(-0.3, e * vp); post(-0.3, e * vp, g - 0.4, s.y0 + 1.6, 0.13, PILLAR); if (winter) b.box(P(-0.3, s.y0 + 1.66, e * vp), [s.dx * 0.14, 0, s.dz * 0.14], Y(0.06), W(0.14), SNOW); }
    // 橋も雪もない時期：流れに平たい石を並べて渡る（石の数と並びは推定）
    const wy = s.bed ? gy(s.bed.u, 0) + 0.02 : 0;
    if (s.off && s.dry && s.bed) for (let i = 0, u = s.bed.u - s.bed.half * 0.95; u < s.bed.u + s.bed.half * 0.95; i++, u += 0.6) for (const e of i % 3 === 1 ? [-0.3, 0.32] : [i % 2 ? 0.16 : -0.14]) {
      const id = i * 5 + Math.round(e * 10), p = P(u, 0, e);
      stone(p[0], Math.max(surf(p[0], p[2]), wy) + 0.06, p[2], 0.34 + 0.12 * hash2(id, 31, seed), id, STONES[Math.floor(hash2(id, 32, seed) * 3.9)], 0.34);
    }
    if (s.off) return;
    /** 床にそった材：高さ y、横 v、半分の高さと幅 */
    const run = (y: number, v: number, hh: number, r: number, col: THREE.Color, k = 1) => { for (let i = 0; i < n; i++) { const a = P(at(i), deck(at(i)) + y, v), c = P(at(i + 1), deck(at(i + 1)) + y, v); b.box([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], [(c[0] - a[0]) / 2, (c[1] - a[1]) / 2, (c[2] - a[2]) / 2], Y(hh), W(r), col, k * (0.94 + 0.12 * hash2(i, Math.round(v * 10), seed)), true); } };
    for (const v of [-0.28, 0.28]) run(-0.13, v, 0.075, 0.06, REDDISH_D, 0.8);
    if (hi) {
      const m = Math.round(L / 0.2);
      for (let i = 0; i < m; i++) { const u = (L * (i + 0.5)) / m, d = (deck(u + 0.1) - deck(u - 0.1)) / 0.2, q = hash2(i, 5, seed); b.box(P(u, deck(u) - 0.025 + 0.006 * (q - 0.5), 0.03 * (hash2(i, 7, seed) - 0.5)), [s.dx * (L / m / 2 - 0.011), d * (L / m / 2 - 0.011), s.dz * (L / m / 2 - 0.011)], Y(0.025), W(hw), q > 0.74 ? REDDISH_D : REDDISH, 0.84 + 0.3 * hash2(i, 9, seed), true); }
    } else run(-0.02, 0, 0.02, hw, REDDISH);
    for (const e of [-1, 1]) {
      run(0.05, e * (hw - 0.07), 0.055, 0.055, REDDISH, 0.92);
      for (let i = 0; i <= n; i += hi ? 1 : 2) { const u = at(i), y = deck(u); b.bar(P(u, y - 0.2, e * v0), P(u, y + h, e * v0), hi ? 0.018 : 0.026, SILVER); }
      if (hi) for (let i = 0; i <= n; i += 1) b.box(P(at(i), deck(at(i)) - 0.22, 0), [s.dx * 0.03, 0, s.dz * 0.03], Y(0.03), W(v0 + 0.04), SILVER, 0.8); // 柱の足もとの横の鉄
      for (let i = 0; i < n; i++) for (const y of hi ? [0.28, 0.55, 0.82] : [0.55]) b.bar(P(at(i), deck(at(i)) + y, e * v0), P(at(i + 1), deck(at(i + 1)) + y, e * v0), hi ? 0.006 : 0.01, SILVER, 0.92);
      // 太いワイヤ：左岸の角柱の上から、柱の頭を通って右岸の岩へ
      let last = P(-0.3, s.y0 + 1.52, e * vp);
      for (let i = 0; i <= n; i++) { const q = P(at(i), deck(at(i)) + h + 0.02 + 0.3 * Math.max(0, 1 - (2.4 * i) / n) ** 2, e * v0); b.bar(last, q, hi ? 0.016 : 0.022, CABLE); last = q; }
      b.bar(last, P(L + 3, gy(L + 3, e * 1.5) - 0.1, e * 1.5), hi ? 0.016 : 0.022, CABLE);
      b.bar(P(-0.3, s.y0 + 1.52, e * vp), P(-3.6, gy(-3.6, e * 1.7) - 0.1, e * 1.7), hi ? 0.016 : 0.022, CABLE);
    }
  } else if (s.style === 'spare') {
    // ---- 仮の橋：厚い板 2 枚を沢の石に渡し、両岸に細いオレンジの杭、片側にロープ
    for (const e of [-1, 1]) beam(-0.25, L + 0.25, -0.03 + 0.012 * e, e * (hw / 2), 0.03, hw / 2 - 0.008, e > 0 ? BOARD : GREY, 0.96);
    let last: V3 | null = null;
    for (const u of [-0.1, L + 0.1]) {
      const v = hw + 0.16, g = gy(u, v), tip = P(u, Math.max(g, deck(u)) + 0.95, v);
      b.bar(P(u, g - 0.25, v), tip, 0.02, ORANGE);
      const knot: V3 = [tip[0], tip[1] - 0.08, tip[2]];
      if (last) { const m: V3 = [(last[0] + knot[0]) / 2, (last[1] + knot[1]) / 2 - 0.16, (last[2] + knot[2]) / 2]; b.bar(last, m, 0.009, ROPE); b.bar(m, knot, 0.009, ROPE); }
      last = knot;
    }
  } else if (s.style === 'ichi') {
    // ---- 一ノ俣橋：太い縦桁 3 本、横桁の先から柱への斜めの控え、低い丸太の手すり
    // 沢の短い橋（高尾。長さ 10 m まで）は、桁を床の幅に収め、たもとをコンクリートでなく丸太の土留めにする
    const small = L < 10, vb = Math.min(0.72, hw - 0.14);
    for (const v of [-vb, 0, vb]) beam(0.1, L - 0.1, small ? -0.3 : -0.42, v, small ? 0.13 : 0.24, 0.13, GREY_D, 0.82);
    cross(0.21, 0.035, 0.06, GREY, GREY_D);
    const n = Math.round(L / 2), h = s.rail[0];
    for (let i = 0; i <= n; i += hi ? 1 : 2) {
      const u = 0.3 + ((L - 0.6) * i) / n, y = deck(u);
      if (hi) b.box(P(u, y - 0.16, 0), U(0.09), Y(0.09), W(hw + 0.62), GREY_D, 0.92, true);
      for (const e of [-1, 1]) {
        const v = e * (hw - 0.02);
        post(u, v, y - 0.2, y + h - 0.05, 0.085, GREY, 0.88 + 0.2 * hash2(i, e + 2, seed));
        if (hi) b.bar(P(u, y - 0.1, e * (hw + 0.56)), P(u, y + h - 0.2, e * (hw + 0.07)), 0.05, GREY, 0.9);
      }
    }
    for (const e of [-1, 1]) {
      const m = hi ? 6 : 1; // 丸太は 4 m ほどずつ継ぐ
      for (let i = 0; i < m; i++) { const a = (L * i) / m + 0.05, c = (L * (i + 1)) / m + (i + 1 < m ? 0.02 : -0.05), v = e * (hw - 0.02); log(P(a, deck(a) + h + 0.02, v), P(c, deck(c) + h + 0.02, v), 0.085, 0.075, top(GREY), GREY_END); }
      if (hi) beam(0, L, 0.05, e * (hw - 0.12), 0.05, 0.06, GREY, 0.95); // 床の縁の角材
    }
    if (small) for (const e of [0, 1]) {
      const yt = e ? s.y1 : s.y0, w = hw + 0.45, lo = Math.min(gy(e ? L - 0.5 : 0.5, -w), gy(e ? L - 0.5 : 0.5, w)) - 0.3, k = Math.min(9, Math.max(2, Math.ceil((yt - lo) / 0.19)));
      for (let i = 0; i < k; i++) { const u = e ? L + 0.1 - 0.02 * i : -0.1 + 0.02 * i, y = yt - 0.14 - 0.19 * i, o = 0.12 * hash2(i, e, seed); log(P(u, y, -w - o), P(u, y, w + 0.12 - o), 0.1, 0.095, i ? GREY_D : top(GREY), GREY_END); }
      for (const v of [-w + 0.12, w - 0.12]) post(e ? L - 0.1 : 0.1, v, lo - 0.3, yt - 0.02, 0.06, GREY_D, 0.9);
    } else abut(hw + 0.35, 1.5, CONC, -0.04);
  } else if (s.style === 'nino') {
    // ---- 二ノ俣橋：H 形の鉄の桁 2 本、横桁、縦板。両側に角材の柱と横木、上は丸太
    for (const v of [-0.4, 0.4]) {
      beam(-0.2, L + 0.2, -0.33, v, 0.2, 0.018, RUST, 0.95);
      for (const y of [-0.13, -0.53]) beam(-0.2, L + 0.2, y, v, 0.015, 0.09, RUST_D);
    }
    lengthwise(5, 0.03, DARK, DARK_D);
    const n = Math.round(L / 1.75), h = s.rail[0], v0 = hw + 0.05;
    for (let i = 0; i <= n; i += hi ? 1 : 2) {
      const u = 0.15 + ((L - 0.3) * i) / n, y = deck(u);
      if (hi) b.box(P(u, y - 0.1, 0), U(0.06), Y(0.04), W(hw + 0.16), DARK_D, 1, true);
      for (const e of [-1, 1]) post(u, e * v0, y - 0.24, y + h - 0.04, 0.055, DARK, 0.88 + 0.22 * hash2(i, e + 2, seed));
    }
    for (const e of [-1, 1]) {
      beam(0, L, 0.5, e * (v0 - 0.065), 0.045, 0.02, DARK, 1.06);
      if (hi) beam(0, L, 0.12, e * (v0 - 0.065), 0.045, 0.02, DARK, 0.94);
      const m = hi ? 5 : 1;
      for (let i = 0; i < m; i++) { const a = (L * i) / m + (i ? 0.01 : -0.12), c = (L * (i + 1)) / m + (i + 1 < m ? 0 : 0.12); log(P(a, deck(a) + h + 0.02, e * v0), P(c, deck(c) + h + 0.02, e * v0), 0.068, 0.06, top(DARK), GREY_END); }
    }
    abut(hw + 0.4, 1.1, CONC, -0.55);
  } else if (s.style === 'logs') {
    // ---- 槍見沢の橋：新しい角材 5 本を縦に。両端は石に載せ、裏に横木を 2 本
    const r = hw / 5;
    for (let j = 0; j < 5; j++) {
      const v = -hw + r * (2 * j + 1), q = hash2(j, 3, seed), d = 0.18 * (q - 0.5), e = 0.18 * (hash2(j, 4, seed) - 0.5), y = 0.022 * (hash2(j, 5, seed) - 0.5);
      beam(d - 0.1, L + e + 0.1, -r + y, v, r, r - 0.008, top(FRESH), 0.9 + 0.18 * q);
      for (const [u, k] of [[d - 0.1, -1], [L + e + 0.1, 1]]) b.box(P(u + k * 0.004, deck(0) + slope * u - r + y, v), U(0.004), Y(r - 0.01), W(r - 0.018), FRESH_END);
    }
    for (const u of [0.5, L - 0.5]) b.box(P(u, deck(u) - 2 * r - 0.07, 0), U(0.08), Y(0.07), W(hw + 0.12), FRESH, 0.8, true);
    if (hi) for (const e of [0, 1]) for (let i = 0; i < 7; i++) { const u = (e ? L - 0.1 : 0.1) + (e ? 0.35 : -0.35) * hash2(i, e, 161) , v = -0.95 + 1.9 * (i / 6), [x, z] = spanXZ(s, u, v), g = 0.2 + 0.14 * hash2(i, e + 2, 161); stone(x, Math.min(deck(u) - 2 * r - g * 0.55, surf(x, z) + 0.05), z, g, 1610 + i + e * 9, STONES[i % 4], 0.75); }
  } else if (s.style === 'ford') {
    // ---- 勘七ノ沢：流れの中の、上の平たい石を伝って渡る
    const m = Math.round(L / 0.62);
    for (let i = 0; i <= m; i++) {
      const u = (L * i) / m, v = 0.16 * (i % 2 ? 1 : -1) + 0.14 * (hash2(i, 3, seed) - 0.5), r0 = 0.25 + 0.09 * hash2(i, 4, seed), y = deck(u) + 0.02, g = Math.min(gy(u, v), y - 0.12) - 0.15, n = hi ? 8 : 5, col = STONES[(i * 3) % 4], turn = hash2(i, 5, seed) * 6;
      const ring = (k: number, h: number) => Array.from({ length: n }, (_, j) => { const a = turn + (j / n) * Math.PI * 2, q = r0 * k * (0.86 + 0.28 * hash2(i * 9 + j, 6, seed)); return P(u + Math.cos(a) * q, h, v + Math.sin(a) * q); });
      const lo = ring(1.18, g), mid = ring(1.08, y - 0.06), up = ring(0.82, y), c = P(u, y + 0.01, v);
      for (let j = 0; j < n; j++) { const k = (j + 1) % n, sh = 0.72 + 0.16 * hash2(i * 7 + j, 8, seed); b.quad(lo[j], lo[k], mid[k], mid[j], col, sh * 0.8); b.quad(mid[j], mid[k], up[k], up[j], top(col), sh); b.tri(up[j], up[k], c, top(col), 0.92); }
    }
  } else if (s.style === 'yoko') {
    // ---- 本沢・ミズヒ沢：丸太 2 本を渡し、短い横木をすき間なく並べて打った低い橋。両端は岸の石に載せる
    const m = Math.round(L / 0.135);
    for (const v of [-hw * 0.55, hw * 0.55]) log(P(-0.35, deck(0) - 0.17, v), P(L + 0.35, deck(L) - 0.17, v), 0.1, 0.085, GREY_D, GREY_END);
    if (hi) for (let i = 0; i < m; i++) { const u = (L * (i + 0.5)) / m, q = hash2(i, 5, seed), e = 0.05 * (hash2(i, 6, seed) - 0.5), y = deck(u) - 0.045 + 0.012 * (q - 0.5); log(P(u, y, -hw + e), P(u + 0.02 * (q - 0.5), y, hw + e), 0.05 + 0.008 * q, 0.047, top(q > 0.7 ? GREY_D : GREY), GREY_END); }
    else cross(0.3, 0.05, 0, GREY, GREY_D);
    if (hi) for (const e of [0, 1]) for (let i = 0; i < 6; i++) { const u = (e ? L + 0.15 : -0.15) + 0.3 * (hash2(i, e, 171) - 0.5), v = -hw - 0.15 + (2 * hw + 0.3) * (i / 5), [x, z] = spanXZ(s, u, v), g = 0.16 + 0.12 * hash2(i, e + 2, 171); stone(x, Math.min(deck(u) - 0.25, gy(u, v) + 0.1), z, g, i + e * 9, STONES[(i + e) % 4], 0.7); }
  } else if (s.style === 'tsuri') {
    // ---- 三股のつり橋：両岸に赤さびた丸い鉄の門柱、たるんだ主索と細いつり材、鉄網の床、金網の手すりと鉄管の笠木。両端はこけたコンクリートの段
    const v0 = hw + 0.02, vp = hw + 0.18, h = s.rail[0], H = 4.4, n = Math.round(L / 1.5), at = (i: number) => (L * i) / n, IRON = C(118, 66, 54), GRID = C(98, 66, 58), WIRE = C(150, 154, 154), PIPE = C(168, 170, 168), MOSS = C(92, 96, 80);
    const run = (u0: number, u1: number, y0: number, y1: number, v: number, r: number, col: THREE.Color, k = 1) => b.bar(P(u0, deck(u0) + y0, v), P(u1, deck(u1) + y1, v), r, col, k);
    /** 主索の高さ（床から） */
    const cy = (u: number) => { const f = u / L; return h + 0.35 + (H - h - 0.55) * (2 * f - 1) ** 2; };
    // 床：細かな格子の鉄網。両わきに縦の形鋼
    if (hi) for (let i = 0; i < Math.round(L / 0.25); i++) { const m = Math.round(L / 0.25), u = (L * (i + 0.5)) / m, d = (deck(Math.min(L, u + 0.1)) - deck(Math.max(0, u - 0.1))) / 0.2; b.box(P(u, deck(u) - 0.03, 0), [s.dx * (L / m / 2 - 0.006), d * (L / m / 2 - 0.006), s.dz * (L / m / 2 - 0.006)], Y(0.022), W(hw), top(GRID), 0.86 + 0.24 * hash2(i, 5, seed), true); }
    else for (let i = 0; i < n; i += 2) { const u0 = at(i), u1 = at(Math.min(n, i + 2)); b.quad(P(u0, deck(u0), -hw), P(u0, deck(u0), hw), P(u1, deck(u1), hw), P(u1, deck(u1), -hw), top(GRID)); }
    for (const e of [-1, 1]) {
      const v = e * v0;
      for (let i = 0; i < n; i++) {
        const a = at(i), c = at(i + 1);
        run(a, c, -0.1, -0.1, v, 0.06, IRON, 0.86); run(a, c, h, h, v, hi ? 0.03 : 0.04, PIPE);
        b.bar(P(a, deck(a) + cy(a), v + e * 0.14), P(c, deck(c) + cy(c), v + e * 0.14), hi ? 0.018 : 0.026, CABLE);
        if (hi) {
          // 金網：ひし形の目
          const m = 5, w = (c - a) / m;
          for (let k = 0; k < m; k++) { const p = a + w * k, q = p + w; run(p, q, 0.02, h * 0.5, v, 0.006, WIRE); run(p, q, h * 0.5, h, v, 0.006, WIRE); run(p, q, h * 0.5, 0.02, v, 0.006, WIRE); run(p, q, h, h * 0.5, v, 0.006, WIRE); }
        }
      }
      for (let i = 0; i <= n; i++) { const u = at(i); b.bar(P(u, deck(u) - 0.12, v), P(u, deck(u) + h, v), hi ? 0.022 : 0.03, PIPE, 0.9); if (i && i < n && (hi || i % 2)) b.bar(P(u, deck(u) + h, v), P(u, deck(u) + cy(u), v + e * 0.14), hi ? 0.009 : 0.016, CABLE); }
      for (const q of [0, 1]) {
        // 門柱と、後ろへ引くワイヤ
        const u = q ? L + 0.35 : -0.35, y = q ? s.y1 : s.y0, o = q ? 1 : -1, g = gy(u + o * 5.5, e * 1.9);
        b.tube([P(u, y - 0.5, e * vp), P(u, y + H, e * (vp - 0.04))], [0.15, 0.13], hi ? 12 : 6, IRON); b.box(P(u, y + H + 0.02, e * (vp - 0.04)), [s.dx * 0.17, 0, s.dz * 0.17], Y(0.03), W(0.17), top(IRON), 0.8);
        b.bar(P(u, y + H - 0.1, e * vp), P(u + o * 5.5, g - 0.1, e * 1.9), hi ? 0.018 : 0.026, CABLE); b.bar(P(u, y + H - 0.1, e * vp), P(q ? L : 0, y + cy(0), v + e * 0.14), hi ? 0.018 : 0.026, CABLE);
        b.box(P(u + o * 5.5, g, e * 1.9), [s.dx * 0.35, 0, s.dz * 0.35], Y(0.35), W(0.35), top(MOSS), 0.9);
      }
    }
    if (hi) for (const u of [-0.35, L + 0.35]) b.bar(P(u, (u < 0 ? s.y0 : s.y1) + H - 0.5, -vp), P(u, (u < 0 ? s.y0 : s.y1) + H - 0.5, vp), 0.05, IRON);
    abut(hw + 0.75, 1.7, MOSS, -0.03);
    for (const e of [0, 1]) { const y = e ? s.y1 : s.y0, u = e ? L + 1.75 : -1.75, g = Math.min(gy(u, -1), gy(u, 1)) - 0.4; b.box(P(u, (y - 0.2 + g) / 2, 0), [s.dx * 0.35, 0, s.dz * 0.35], Y((y - 0.2 - g) / 2), W(hw + 0.9), top(MOSS), 0.9); }
  } else if (s.style === 'hari') {
    // ---- 滝谷の渡り：太い角材 2 本をならべ、両端の下に短い枕木。片側に桃色のリボンの目印
    const BR = C(122, 98, 84), BR_D = C(96, 76, 66), PINK = C(238, 74, 128), r = hw / 2;
    for (const e of [-1, 1]) { const q = 0.2 * hash2(e + 1, 3, seed); beam(-0.45 + q, L + 0.35 + q, -0.13 + 0.01 * e, e * r, 0.13, r - 0.012, top(BR), 0.95 + 0.05 * e); }
    for (const u of [-0.2, L + 0.15]) b.box(P(u, deck(u) - 0.33, 0), U(0.09), Y(0.07), W(hw + 0.3), BR_D, 0.9, true);
    if (hi) for (let i = 0; i < 6; i++) { const u = 0.35 + ((L - 0.7) * i) / 5, y = deck(u) - 0.06, h = 0.2 + 0.1 * hash2(i, 4, seed); b.box(P(u, y - h / 2, -hw - 0.012), U(0.035), Y(h / 2), W(0.006), PINK, 0.9 + 0.2 * hash2(i, 5, seed)); }
  } else if (s.style === 'hashi') {
    // ---- 焼岳の岩壁のわき：アルミのハシゴを寝かせ、上に細い横板をすき間をあけて並べる。壁の側に緑の綱
    const AL = C(176, 180, 182), WD = C(150, 128, 96), N = Math.max(6, Math.round(L / 0.36));
    for (const e of [-1, 1]) beam(-0.35, L + 0.35, -0.11, e * (hw - 0.07), 0.045, 0.02, AL, 1);
    for (let i = 0; i < N; i++) { const u = (L * (i + 0.5)) / N, q = hash2(i, 5, seed); b.box(P(u, deck(u) - 0.035, 0.02 * (q - 0.5)), U(0.105), Y(0.022), W(hw), top(WD), 0.86 + 0.22 * q); }
    if (hi) for (let i = 0; i < 6; i++) { const y = (k: number) => deck((L * k) / 6) + 0.95 - 0.32 * Math.sin((Math.PI * k) / 6), v = hw + 0.35; b.bar(P((L * i) / 6, y(i), v), P((L * (i + 1)) / 6, y(i + 1), v), 0.012, C(46, 142, 116)); }
  } else if (s.style === 'kago') {
    // ---- 秩父沢：石を詰めた金網のかごを台にして、赤茶の厚い板 3 枚ずつを 2 つ渡す
    const RED = C(134, 80, 58), RED_D = C(112, 66, 50), MESH = C(120, 124, 124), r = hw / 3, mid = L / 2;
    for (const [u0, u1, k] of [[-0.25, mid + 0.1, 0], [mid - 0.1, L + 0.25, 1]] as const) for (let j = 0; j < 3; j++) { const q = hash2(j, k + 4, seed); beam(u0 + 0.08 * q, u1 - 0.06 * q, (k ? 0 : 0.012) - 0.03, -hw + r * (2 * j + 1), 0.03, r - 0.012, top(q > 0.6 ? RED_D : RED), 0.86 + 0.26 * q); }
    [0, mid, L].forEach((u, i) => {
      const wd = hw + 0.28, l = i === 1 ? 0.42 : 0.5, yt = deck(u) - 0.07, lo = Math.min(gy(u, -wd), gy(u, wd), gy(u, 0)) - 0.25, hh = Math.max(0.12, (yt - lo) / 2), box = (k: number, col: THREE.Color, sh: number) => b.box(P(u, yt - hh, 0), [s.dx * l * k, 0, s.dz * l * k], Y(hh * (k === 1 ? 1 : 0.98)), W(wd * k), col, sh);
      box(hi ? 0.9 : 1, STONES[2], hi ? 0.5 : 0.9);
      if (!hi) return;
      const rows = Math.max(1, Math.round((hh * 2) / 0.26));
      for (let y = 0; y < rows; y++) for (const e of [-1, 1]) {
        for (let m = 0; m < 6; m++) { const [x, z] = spanXZ(s, u + e * (l - 0.1), -wd + (wd * (2 * m + 1)) / 6); stone(x, lo + ((y + 0.5) * hh * 2) / rows, z, 0.15 + 0.04 * hash2(m, y, 171 + i), 1710 + i * 97 + y * 13 + m + (e > 0 ? 50 : 0), STONES[(m + y + i) % 4], 0.86); }
        for (let m = 0; m < 3; m++) { const [x, z] = spanXZ(s, u - l + (l * (2 * m + 1)) / 3, e * (wd - 0.1)); stone(x, lo + ((y + 0.5) * hh * 2) / rows, z, 0.15 + 0.04 * hash2(m, y, 181 + i), 1810 + i * 97 + y * 13 + m + (e > 0 ? 50 : 0), STONES[(m + y) % 4], 0.86); }
      }
      // 金網のふち
      for (const y of [yt, lo + hh, lo + 0.2]) for (const e of [-1, 1]) { b.bar(P(u - l, y, e * wd), P(u + l, y, e * wd), 0.008, MESH); b.bar(P(u + e * l, y, -wd), P(u + e * l, y, wd), 0.008, MESH); }
      for (const e of [-1, 1]) for (const f of [-1, 0, 1]) b.bar(P(u + e * l, lo, f * wd), P(u + e * l, yt, f * wd), 0.008, MESH);
    });
  } else if (s.style === 'conc') {
    const N = Math.round(L / 4), PALE = C(206, 204, 196), D = C(118, 116, 110);
    for (let i = 0; i < N; i++) beam((L * i) / N, (L * (i + 1)) / N, -0.2, 0, 0.2, hw, top(CONC), 0.97 + 0.07 * hash2(i, 3, seed));
    for (const v of [-1.2, 1.2]) beam(0.2, L - 0.2, -0.75, v, 0.36, 0.24, D, 0.9);
    for (const e of [-1, 1]) for (let i = 0; i < N; i++) beam((L * i) / N + 0.02, (L * (i + 1)) / N - 0.02, 0.2, e * (hw - 0.14), 0.2, 0.14, top(PALE), 0.94 + 0.08 * hash2(i, 4 + e, seed));
    for (const k of [1 / 3, 2 / 3]) { const u = L * k, y = deck(u) - 1.1, lo = Math.min(gy(u, -1.4), gy(u, 1.4)) - 0.8; post(u, 0, lo, y, 0.1, D); b.box(P(u, (y + lo) / 2, 0), U(0.55), Y((y - lo) / 2), W(hw * 0.72), CONC, 0.9); }
    abut(hw + 0.2, 1.6, CONC, -0.04);
  } else if (s.style === 'pier') {
    // 片側に、木の杭と、たるんだロープ
    for (const e of [0, 1]) if (s.rail[e]) {
      const v = (e ? 1 : -1) * (hw + 0.08), n = Math.round(L / 2.2); let last: V3 | null = null;
      for (let i = 0; i <= n; i++) { const u = (L * i) / n, a = P(u, deck(u) + s.rail[e], v); log(P(u, deck(u) - 0.3, v), a, 0.045, 0.04, GREY, GREY_END); const k: V3 = [a[0], a[1] - 0.08, a[2]]; if (last) { const m: V3 = [(k[0] + last[0]) / 2, (k[1] + last[1]) / 2 - 0.12, (k[2] + last[2]) / 2]; b.bar(last, m, 0.011, ROPE); b.bar(m, k, 0.011, ROPE); } last = k; }
    }
    // ---- 岩の斜面の桟橋：縦の丸太 2 本に不ぞろいな板を横に打ち、谷側は斜めに組んだ丸太の脚、山側は岩に載せる
    for (const v of [-hw * 0.7, hw * 0.7]) log(P(-0.4, deck(0) - 0.12, v), P(L + 0.4, deck(L) - 0.12, v), 0.075, 0.065, GREY_D, GREY_END);
    const m = Math.round(L / 0.2);
    if (hi) for (let i = 0; i < m; i++) { const u = (L * (i + 0.5)) / m, q = hash2(i, 5, seed); b.box(P(u, deck(u) - 0.025, 0.05 * (hash2(i, 6, seed) - 0.5)), U(0.088), Y(0.022), W(hw + 0.05 * q), top(q > 0.7 ? GREY_D : GREY), 0.82 + 0.3 * hash2(i, 7, seed), true); }
    else cross(0.2, 0.04, 0, GREY, GREY_D);
    const down = gy(L / 2, 2) < gy(L / 2, -2) ? 1 : -1;
    for (let i = 0; i < 3; i++) {
      const u = L * (0.14 + 0.36 * i), y = deck(u) - 0.2, foot = (v: number, du: number): V3 => { const p = P(u + du, 0, v); p[1] = surf(p[0], p[2]) - 0.15; return p; };
      log(P(u, y, -hw - 0.12), P(u, y, hw + 0.12), 0.06, 0.055, GREY_D, GREY_END);
      log(foot(down * (hw + 0.35), -0.12), P(u, y + 0.02, down * hw * 0.8), 0.06, 0.05, GREY, GREY_END);
      log(foot(-down * hw * 0.5, 0.1), P(u, y + 0.02, -down * hw * 0.7), 0.055, 0.05, GREY, GREY_END);
      if (hi && i < 2) log(foot(down * (hw + 0.3), 0.1), P(u + L * 0.36, y, down * hw * 0.85), 0.04, 0.035, GREY, GREY_END);
    }
  } else if (s.style === 'ike') {
    // ---- 鏡平の池の橋：厚い板 2 枚を縦に並べて継ぎ、3 m ごとの横木に載せる。両わきに白っぽい丸太の杭、緑のロープ
    if (s.off) return;
    lengthwise(2, 0.045, GREY, GREY_D);
    const n = Math.round(L / 2.9), pale = C(196, 186, 166), green = C(52, 128, 84);
    const last: (V3 | null)[] = [null, null];
    for (let i = 0; i <= n; i++) {
      const u = Math.min(L - 0.12, Math.max(0.12, (L * i) / n)), y = deck(u);
      if (hi) log(P(u, y - 0.16, -hw - 0.22), P(u, y - 0.16, hw + 0.22), 0.07, 0.065, GREY_D, GREY_END);
      for (const e of [0, 1]) {
        const v = (e ? 1 : -1) * (hw + 0.17), lean = 0.05 * (hash2(i, e + 3, seed) - 0.5), top1 = P(u + lean, y + 0.62 + 0.08 * hash2(i, e, seed), v);
        log(P(u, Math.min(y - 0.3, gy(u, v) - 0.3), v), top1, 0.045, 0.04, pale, GREY_END);
        const knot: V3 = [top1[0], top1[1] - 0.07, top1[2]], q = last[e];
        if (q) { const m: V3 = [(q[0] + knot[0]) / 2, (q[1] + knot[1]) / 2 - 0.12, (q[2] + knot[2]) / 2]; b.bar(q, m, hi ? 0.009 : 0.014, green); b.bar(m, knot, hi ? 0.009 : 0.014, green); }
        last[e] = knot;
      }
    }
  } else if (s.style === 'plank') {
    // ---- 徳沢の 2 本：鉄の桁に厚い横板、両わきに低い角材の車止め
    for (const v of [-1.05, 0, 1.05]) beam(0, L, -0.3, v, 0.17, 0.08, RUST_D, 0.8);
    cross(0.24, 0.05, 0, GREY, GREY_D);
    for (const e of [-1, 1]) {
      const m = Math.max(2, Math.round(L / 2));
      beam(0.05, L - 0.05, 0.16, e * (hw - 0.1), 0.07, 0.07, top(GREY), 0.98);
      if (hi) for (let i = 0; i <= m; i++) { const u = 0.3 + ((L - 0.6) * i) / m; b.box(P(u, deck(u) + 0.045, e * (hw - 0.1)), U(0.12), Y(0.045), W(0.065), GREY_D); }
    }
    abut(hw + 0.15, 0.8, CONC, -0.04);
  } else {
    // ---- やせた鞍部の橋：単管の足場に縦板 3 枚と滑り止めの横木。右（登り）は青い鉄パイプ 2 段と網、左は細い杭とロープ
    for (const v of [-0.3, 0.3]) beam(-0.2, L + 0.2, -0.12, v, 0.04, 0.04, DARK_D);
    lengthwise(3, 0.025, BOARD, GREY_D);
    if (hi) for (let i = 0; i * 0.42 < L - 0.2; i++) { const u = 0.2 + i * 0.42; b.box(P(u, deck(u) + 0.015, 0), U(0.018), Y(0.015), W(hw - 0.05), top(GREY), 0.95); }
    const n = Math.round(L / 1.9), hR = s.rail[1], hL = s.rail[0], vR = hw + 0.06, vL = -hw - 0.05;
    let last: V3 | null = null;
    for (let i = 0; i <= n; i++) {
      const u = 0.1 + ((L - 0.2) * i) / n, y = deck(u);
      if (!hi && i % 2) continue;
      // 橋を支える脚：床の下から地面へ、ハの字に
      for (const v of [-0.34, 0.34]) if (hi) { const g = gy(u, v * 1.9); if (y - g > 0.25) b.bar(P(u, g - 0.3, v * 1.9), P(u, y - 0.08, v), 0.035, DARK_D); }
      b.bar(P(u, y - 0.45, vR), P(u, y + hR, vR), 0.026, BLUE);
      const tip = P(u + 0.06 * (hash2(i, 2, seed) - 0.5), y + hL + 0.08 * (hash2(i, 3, seed) - 0.5), vL - 0.03 * hash2(i, 4, seed));
      b.bar(P(u, y - 0.35, vL), tip, 0.024, GREY_D);
      const knot: V3 = [tip[0], tip[1] - 0.07, tip[2]];
      if (last) { const m: V3 = [(last[0] + knot[0]) / 2, (last[1] + knot[1]) / 2 - 0.09, (last[2] + knot[2]) / 2]; b.bar(last, m, 0.011, ROPE); b.bar(m, knot, 0.011, ROPE); }
      last = knot;
    }
    for (const h of [hR, hR * 0.52]) beam(-0.1, L + 0.1, h, vR, 0.024, 0.024, BLUE, 1.05);
    // 網：斜めの細いひも
    if (hi) for (let u = 0.1; u < L - 0.5; u += 0.24) for (const d of [-1, 1]) { const a = d > 0 ? u : u + 0.48, c = d > 0 ? u + 0.48 : u; b.bar(P(a, deck(a) + 0.04, vR - 0.03), P(c, deck(c) + hR - 0.05, vR - 0.03), 0.0045, NET); }
  }

  // ---- 沢の底の石
  if (hi && s.bed && !winter) {
    const B = s.bed;
    let id = 0;
    for (let v = -B.reach; v <= B.reach; v += 0.8) for (let o = -B.bank; o <= B.bank; o += 0.8) {
      id++;
      const r = hash2(id, 3, seed + 5);
      if (r > (s.style === 'plank' ? 0.2 : 0.42)) continue;
      const u = B.u + B.k * v + o + 0.7 * (hash2(id, 1, seed + 5) - 0.5), [x, z] = spanXZ(s, u, v + 0.7 * (hash2(id, 2, seed + 5) - 0.5));
      if (spanWater(t.spans, x, z) === null) continue;
      const g = surf(x, z), size = 0.1 + (s.style === 'plank' ? 0.2 : 0.5) * hash2(id, 6, seed + 5) ** 2.6;
      if (u > -0.5 && u < L + 0.5 && Math.abs(v) < hw + 0.6 && g + size > deck(u) - 0.6) continue;
      stone(x, g + 0.02, z, size, id, STONES[id % 4], 0.68);
    }
  }
}
