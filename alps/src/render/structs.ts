// 登山道の設備の形：ハシゴ・鎖・木の階段・木道・ロープの柵・橋・川の水面・ベンチ・ヘリポート
// trail.ts が足もとの道を作るときに、同じ点の並びからいっしょに作る（近いところだけ）
import { karasuDist } from '../sim/ichi.ts';
import { fallDist } from '../sim/falls.ts';
import { creekLine } from './creek.ts';
import { creekFlow, creekOpen, springFed } from '../sim/water.ts';
import * as THREE from 'three';
import { clamp } from '../sim/noise.ts';
import { F, type Terrain } from '../sim/terrain.ts';
import type { Bridge } from '../sim/features.ts';
import { taishoDist } from '../sim/taisho.ts';
import { okuNoCreek } from '../sim/okumiya.ts';
import { azusaAt } from '../sim/azusa.ts';
import { shiShore } from '../sim/shinmura.ts';
import { spanBuried, spanWater } from '../sim/spans.ts';
import { hash2 } from '../sim/trees.ts';

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const STEEL = C(168, 170, 172), STEEL_D = C(74, 76, 80), RUST = C(132, 96, 70);
/** 新しいアルミのハシゴ・錆びた鎖 */
const ALU = C(204, 208, 212), IRON = C(122, 72, 52), BROWN_IRON = C(84, 62, 52);
const LOG_GREY = C(150, 134, 112), LOG_CUT = C(186, 166, 132);
const WOOD = C(150, 118, 84), WOOD_OLD = C(138, 128, 112), WOOD_D = C(96, 74, 54);
const ROPE_Y = C(236, 196, 40), ROPE_K = C(30, 28, 26);
const CONCRETE = C(176, 174, 166), RAIL = C(196, 200, 204);

type V3 = [number, number, number];
const tone = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len3 = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** 箱と筒を 1 つの形にまとめて足していく */
export class GeoBuf {
  pos: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  /** 鎖の支柱の頭（エビの尻尾を付ける所） */
  posts: [number, number, number][] = [];
  private c = new THREE.Color();
  /** 中心 o、長さの向き ax、上の目安 up、半分の長さ hl・高さ hh・幅 hw の箱 */
  box(o: V3, ax: V3, up: V3, hl: number, hh: number, hw: number, color: THREE.Color, shade = 1) {
    const a = norm(ax);
    let s = cross(a, up);
    if (len3(s) < 1e-4) s = cross(a, [1, 0, 0]);
    s = norm(s);
    const u = norm(cross(s, a));
    const b = this.pos.length / 3;
    for (let i = 0; i < 8; i++) {
      const sl = i & 1 ? hl : -hl, sh = i & 2 ? hh : -hh, sw = i & 4 ? hw : -hw;
      this.pos.push(o[0] + a[0] * sl + u[0] * sh + s[0] * sw, o[1] + a[1] * sl + u[1] * sh + s[1] * sw, o[2] + a[2] * sl + u[2] * sh + s[2] * sw);
      // 下の面は少し暗く（影の代わり）
      const k = (sh > 0 ? 1 : 0.78) * shade;
      this.c.copy(color).multiplyScalar(k);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
    const F6 = [[0, 2, 6, 4], [1, 5, 7, 3], [0, 4, 5, 1], [2, 3, 7, 6], [0, 1, 3, 2], [4, 6, 7, 5]];
    for (const [p, q, r, t] of F6) this.idx.push(b + p, b + r, b + q, b + p, b + t, b + r); // 外向き（前は内向きで、上の面が透けて底が見えていた）
  }
  /** 4 点の面（表から見て反時計回り） */
  quad(a: V3, b: V3, c: V3, d: V3, color: THREE.Color, k = 1) {
    const i = this.pos.length / 3;
    for (const p of [a, b, c, d]) { this.pos.push(...p); this.col.push(color.r * k, color.g * k, color.b * k); }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** a から b への角柱（太さ r） */
  bar(a: V3, b: V3, r: number, color: THREE.Color, up: V3 = [0, 1, 0], flat = 1) {
    const d = sub(b, a);
    const l = len3(d);
    if (l < 1e-4) return;
    this.box([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], d, up, l / 2, r * flat, r, color);
  }
  /** a から b への丸太（太さ r、n 角）。切り口は cut の色 */
  log(a: V3, b: V3, r: number, color: THREE.Color, cut: THREE.Color, n = 7) {
    const d = norm(sub(b, a)), s = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), u = cross(d, s), i0 = this.pos.length / 3;
    const put = (p: V3, c: THREE.Color, k: number) => { this.pos.push(...p); this.col.push(c.r * k, c.g * k, c.b * k); };
    for (const e of [a, b]) for (let k = 0; k < n; k++) { const t = (k / n) * Math.PI * 2, x = Math.cos(t) * r, y = Math.sin(t) * r; put([e[0] + s[0] * x + u[0] * y, e[1] + s[1] * x + u[1] * y, e[2] + s[2] * x + u[2] * y], color, 0.86 - 0.18 * Math.sin(t)); }
    for (let k = 0; k < n; k++) { const q = (k + 1) % n; this.idx.push(i0 + k, i0 + q, i0 + n + q, i0 + k, i0 + n + q, i0 + n + k); }
    for (const [e, o] of [[a, 0], [b, 1]] as [V3, number][]) {
      const c0 = this.pos.length / 3;
      put(e, cut, 1);
      for (let k = 0; k < n; k++) { const j = (i0 + o * n + k) * 3; put([this.pos[j], this.pos[j + 1], this.pos[j + 2]], cut, 0.94); }
      for (let k = 0; k < n; k++) { const q = (k + 1) % n; if (o) this.idx.push(c0, c0 + 1 + k, c0 + 1 + q); else this.idx.push(c0, c0 + 1 + q, c0 + 1 + k); }
    }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

/** 道の点の並び（trail.ts の 0.2 m ごとの点） */
export interface RunArrays {
  X: Float64Array;
  Z: Float64Array;
  /** 地面の高さ */
  H: Float64Array;
  /** 歩く面の高さ */
  walk: Float64Array;
  DX: Float64Array;
  DZ: Float64Array;
  S: Float64Array;
}

export const P = (R: RunArrays, k: number, y: number, side = 0): V3 => [R.X[k] - R.DZ[k] * side, y, R.Z[k] + R.DX[k] * side];

/** ハシゴ（a〜b の点）：手すりを兼ねた 2 本の縦の棒と 30 cm ごとの横木、岩に留める金具。
 *  summit：槍の穂先のような頂上近く。1 なら登りと下りの 2 本を並べる */
export function buildLadder(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number, summit = 0) {
  const pa = P(R, a, R.walk[a]), pb = P(R, b, R.walk[b]);
  // 下の端から上の端へ
  const [p0, p1] = pa[1] <= pb[1] ? [pa, pb] : [pb, pa];
  const u = norm(sub(p1, p0));
  const s: V3 = norm([-(R.DZ[a] + R.DZ[b]), 0, R.DX[a] + R.DX[b]]);
  let n = cross(u, s);
  if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
  const L = len3(sub(p1, p0));
  const HW = 0.22;
  const col = summit ? ALU : STEEL;
  const one = (q0: V3, q1: V3, anchor: boolean) => {
    const uu = norm(sub(q1, q0)), LL = len3(sub(q1, q0));
    // 縦の棒：上の端は 0.9 m 伸ばして手がかりに
    for (const sd of [-1, 1]) {
      const r0 = add(add(q0, s, sd * HW), n, 0.03), r1 = add(add(add(q1, s, sd * HW), n, 0.03), uu, 0.9);
      g.bar(add(r0, uu, -0.1), r1, 0.025, col, n);
    }
    for (let d = 0.15; d < LL + 0.6; d += 0.3) {
      const c = add(q0, uu, d);
      g.bar(add(add(c, s, -HW), n, 0.03), add(add(c, s, HW), n, 0.03), 0.016, col, n);
    }
    if (!anchor) return;
    // 岩に留める金具（1.5 m ごと）
    for (let d = 0.6; d < LL; d += 1.5) {
      for (const sd of [-1, 1]) {
        const c = add(add(q0, uu, d), s, sd * HW);
        const gy = surf(c[0], c[2]);
        if (c[1] - gy < 0.08 || c[1] - gy > 2.5) continue;
        g.bar(c, [c[0] - n[0] * 0.05, gy - 0.05, c[2] - n[2] * 0.05], 0.015, RUST);
      }
    }
  };
  if (!summit) {
    // 途中の地面や石の段がふくらんでいる所では、埋まらない分だけ面の外側へ浮かせる（60 cm まで）
    const h = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) || 1;
    let up = 0;
    for (let k = a; k <= b; k++) {
      const f = Math.min(1, Math.max(0, ((R.X[k] - p0[0]) * (p1[0] - p0[0]) + (R.Z[k] - p0[2]) * (p1[2] - p0[2])) / (h * h)));
      for (const sd of [-HW, 0, HW]) up = Math.max(up, (Math.max(R.walk[k], surf(R.X[k] - R.DZ[k] * sd, R.Z[k] + R.DX[k] * sd)) + 0.3 - (p0[1] + (p1[1] - p0[1]) * f)) * n[1]);
    }
    up = Math.min(0.6, up);
    one(add(p0, n, up), add(p1, n, up), true);
    return;
  }
  one(p0, p1, true);
  // 並んだもう 1 本（下り用）：横に 0.8 m。地面に埋まらない側に、埋まらない高さで
  const side = (sd: number) => {
    let lift = 0, dev = 0;
    for (let f = 0; f <= 1.001; f += 0.125) {
      const c = add(add(p0, u, L * f), s, sd * 0.8);
      const gy = surf(c[0], c[2]);
      lift = Math.max(lift, gy + 0.06 - c[1]);
      dev += Math.abs(gy - c[1]);
    }
    return { lift, cost: dev + lift * 12 };
  };
  const A = side(1), B = side(-1);
  const sd = A.cost <= B.cost ? 1 : -1;
  const lift = Math.min(0.8, (sd === 1 ? A : B).lift);
  const up: V3 = [0, lift, 0];
  one(add(add(p0, s, sd * 0.8), up), add(add(p1, s, sd * 0.8), up), true);
}

/** 赤茶にさびた鉄のハシゴ（北穂高岳の南稜）：段は横棒を 3 本ずつ並べた踏み面、上の端は両わきの手すりが輪になって岩へ戻る */
export function buildRustLadder(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number) {
  const pa = P(R, a, R.walk[a]), pb = P(R, b, R.walk[b]), [p0, p1] = pa[1] <= pb[1] ? [pa, pb] : [pb, pa];
  const u = norm(sub(p1, p0)), L = len3(sub(p1, p0)), s: V3 = norm([-(R.DZ[a] + R.DZ[b]), 0, R.DX[a] + R.DX[b]]);
  let n = cross(u, s);
  if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
  // 登る向き（水平）
  const h: V3 = norm([p1[0] - p0[0], 0, p1[2] - p0[2]]), HW = 0.25, up = 0.16;
  const at = (d: number, sd: number, o = up): V3 => add(add(add(p0, u, d), s, sd * HW), n, o);
  for (const sd of [-1, 1]) {
    g.bar(at(-0.15, sd), at(L + 0.1, sd), 0.03, IRON, n);
    // 手すりの輪：上へ 0.95 m、奥へ曲がって、岩へ下りる
    const e = at(L + 0.1, sd), q: V3[] = [e, add(e, [0, 1, 0], 0.72), add(add(e, [0, 1, 0], 0.95), h, 0.16), add(add(e, [0, 1, 0], 0.98), h, 0.42), add(add(e, [0, 1, 0], 0.76), h, 0.6)];
    const f = add(e, h, 0.62); q.push([f[0], surf(f[0], f[2]) - 0.08, f[2]]);
    for (let i = 1; i < q.length; i++) g.bar(q[i - 1], q[i], 0.022, IRON, n);
    for (let d = 0.5; d < L; d += 1.4) { const c = at(d, sd), y = surf(c[0], c[2]); if (c[1] - y > 0.05 && c[1] - y < 1.6) g.bar(c, [c[0] - n[0] * 0.05, y - 0.05, c[2] - n[2] * 0.05], 0.016, IRON); }
  }
  // 踏み面：水平に、奥へ 3 本
  for (let d = 0.12; d < L + 0.05; d += 0.26) for (const o of [-0.05, 0.01, 0.07]) { const c = add(at(d, 0), h, o); g.bar(add(c, s, -HW), add(c, s, HW), 0.011, IRON, n); }
}

/** 焦げ茶の鉄のハシゴ：山形鋼の縦材 2 本に、幅 4 cm ほどの平たい段。斜面に寝かせてあり、上の輪はない */
export function buildFlatLadder(g: GeoBuf, R: RunArrays, a: number, b: number) {
  const pa = P(R, a, R.walk[a]), pb = P(R, b, R.walk[b]), [p0, p1] = pa[1] <= pb[1] ? [pa, pb] : [pb, pa];
  const u = norm(sub(p1, p0)), L = len3(sub(p1, p0)), s: V3 = norm([-(R.DZ[a] + R.DZ[b]), 0, R.DX[a] + R.DX[b]]);
  let n = cross(u, s);
  if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
  const HW = 0.24, at = (d: number, v: number, o: number): V3 => add(add(add(p0, u, d), s, v), n, o);
  for (const sd of [-1, 1]) {
    // 山形鋼：上を向く面と、外を向く面
    g.box(at(L / 2, sd * HW, 0.17), s, n, 0.06, 0.008, L + 0.5, BROWN_IRON);
    g.box(at(L / 2, sd * (HW + 0.028), 0.14), s, n, 0.008, 0.06, L + 0.5, BROWN_IRON, 0.85);
  }
  for (let d = 0.14; d < L + 0.15; d += 0.32) g.box(at(d, 0, 0.16), s, n, HW * 2, 0.01, 0.045, BROWN_IRON, 1.12);
}

/** 丸太のハシゴ：太さ約 10 cm の丸太 2 本に、短い丸太を約 30 cm おきに渡す。上の端は段の上へ 0.5 m 出る */
export function buildLogLadder(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number) {
  const pa = P(R, a, R.walk[a]), pb = P(R, b, R.walk[b]), [p0, p1] = pa[1] <= pb[1] ? [pa, pb] : [pb, pa];
  const u = norm(sub(p1, p0)), L = len3(sub(p1, p0)), s: V3 = norm([-(R.DZ[a] + R.DZ[b]), 0, R.DX[a] + R.DX[b]]);
  let n = cross(u, s);
  if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
  const HW = 0.29, k = Math.round(p0[0]), at = (d: number, v: number, o: number): V3 => add(add(add(p0, u, d), s, v), n, o);
  // 縦の丸太は下が太い。上の端を少し開く
  for (const sd of [-1, 1]) {
    const f = at(-0.2, sd * HW, 0.1), y = surf(f[0], f[2]) - 0.12;
    g.log([f[0], Math.min(f[1], y + 0.3), f[2]], at(L + 0.5, sd * (HW - 0.02), 0.1), 0.052, LOG_GREY, LOG_CUT, 7);
  }
  for (let d = 0.18, i = 0; d < L + 0.12; d += 0.3, i++) { const e = 0.03 * (hash2(k, i, 31) - 0.5); g.log(at(d + e, -HW - 0.09, 0.155), at(d - e, HW + 0.09, 0.155), 0.036, LOG_GREY, LOG_CUT, 6); }
}

/** 木の階段：踏み板・蹴込み板・脚、片側に手すり */
export function buildStairs(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number) {
  const HW = 0.48;
  let q0 = a;
  const tread = (k0: number, k1: number) => {
    const y = R.walk[k0];
    const pa = P(R, k0, y - 0.03), pb = P(R, k1, y - 0.03);
    const ax: V3 = [pb[0] - pa[0], 0, pb[2] - pa[2]];
    if (len3(ax) < 0.05) return;
    const shade = 0.9 + 0.2 * hash2(Math.round(R.X[k0] * 5), Math.round(R.Z[k0] * 5), 3);
    g.box([(pa[0] + pb[0]) / 2, y - 0.03, (pa[2] + pb[2]) / 2], ax, [0, 1, 0], len3(ax) / 2, 0.03, HW, WOOD, shade);
    // 脚（両側）
    for (const sd of [-1, 1]) {
      const c = P(R, k1, y - 0.05, sd * (HW - 0.05));
      const gy = surf(c[0], c[2]);
      if (c[1] - gy > 0.05) g.bar(c, [c[0], gy - 0.1, c[2]], 0.04, WOOD_D);
    }
  };
  for (let k = a + 1; k <= b; k++) {
    if (Math.abs(R.walk[k] - R.walk[k - 1]) > 0.04 || k === b) {
      tread(q0, k);
      if (k < b) {
        // 蹴込み板（段の縦の板）
        const lo = Math.min(R.walk[k], R.walk[k - 1]), hi = Math.max(R.walk[k], R.walk[k - 1]);
        const c = P(R, k, (lo + hi) / 2);
        g.box(c, [R.DX[k], 0, R.DZ[k]], [0, 1, 0], 0.02, (hi - lo) / 2, HW, WOOD_D);
      }
      q0 = k;
    }
  }
  // 手すり（右側、2 m ごとの柱と横木）
  let last: V3 | null = null;
  for (let k = a; k <= b; k += 10) {
    const kk = Math.min(b, k);
    const base = P(R, kk, R.walk[kk], HW + 0.08);
    const top: V3 = [base[0], base[1] + 0.85, base[2]];
    g.bar([base[0], surf(base[0], base[2]) - 0.1, base[2]], top, 0.045, WOOD_D);
    if (last) g.bar(last, top, 0.035, WOOD);
    last = top;
  }
}

/** 木道：2 枚の板を 2 m ごとに継ぎ、1 m ごとの横木と杭で支える */
/** 木道の板の外側の端まで（中心から、m）。幅 26 cm の板を 2 枚並べる */
export const BOARD_HALF = 0.275;
export function buildBoardwalk(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number) {
  for (let k = a; k < b; k += 10) {
    const k1 = Math.min(b, k + 10);
    for (const sd of [-0.14, 0.14]) {
      const pa = P(R, k, R.walk[k] - 0.025, sd), pb = P(R, k1, R.walk[k1] - 0.025, sd);
      const shade = 0.85 + 0.25 * hash2(Math.round(R.X[k] * 3), Math.round(R.Z[k] * 3) + (sd > 0 ? 7 : 0), 5);
      g.box([(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2], sub(pb, pa), [0, 1, 0], len3(sub(pb, pa)) / 2 - 0.01, 0.025, 0.133, WOOD_OLD, shade);
    }
    for (let q = k; q < k1; q += 5) {
      const c = P(R, q, R.walk[q] - 0.09);
      g.box(c, [-R.DZ[q], 0, R.DX[q]], [0, 1, 0], 0.4, 0.04, 0.05, WOOD_D);
      for (const sd of [-0.36, 0.36]) {
        const e = P(R, q, R.walk[q] - 0.12, sd);
        const gy = surf(e[0], e[2]);
        if (e[1] - gy > 0.03) g.bar(e, [e[0], gy - 0.1, e[2]], 0.04, WOOD_D);
      }
    }
  }
}

const IRON_R = C(112, 72, 52), WOOD_NEW = C(196, 162, 116), ROPE_N = C(196, 180, 146);

/** 箱型の木の階段：両側が厚い角材、踏み板のあいだは抜けている（手すりなし、新しい木の色） */
export function buildBoxStairs(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number, hw: number, rail = false) {
  /** 段をならした高さ（両側の角材の線） */
  const mean = (k: number) => { let s = 0, c = 0; for (let q = Math.max(a, k - 4); q <= Math.min(b, k + 4); q++) { s += R.walk[q]; c++; } return s / c; };
  for (let k = a; k < b; k += 8) {
    const k1 = Math.min(b, k + 8);
    for (const sd of [-hw, hw]) {
      const p = P(R, k, mean(k) - 0.06, sd), q = P(R, k1, mean(k1) - 0.06, sd), d = sub(q, p);
      if (len3(d) < 0.05) continue;
      g.box([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], d, [0, 1, 0], len3(d) / 2 + 0.03, 0.12, 0.06, WOOD_NEW, 0.82 + 0.14 * hash2(Math.round(R.X[k] * 5), Math.round(R.Z[k] * 5), sd > 0 ? 8 : 9));
      const gy = surf(p[0], p[2]);
      if (p[1] - 0.12 - gy > 0.05) g.bar([p[0], p[1], p[2]], [p[0], gy - 0.1, p[2]], 0.05, WOOD_NEW);
      if (rail) { // 角材の手すり：柱と、上と中の横木
        const o = sd * 1.12 / hw, u = P(R, k, mean(k), hw * o), v = P(R, k1, mean(k1), hw * o);
        g.bar([u[0], Math.min(u[1], surf(u[0], u[2])) - 0.2, u[2]], [u[0], u[1] + 0.95, u[2]], 0.045, WOOD_NEW);
        for (const h of [0.5, 0.95]) g.bar([u[0], u[1] + h, u[2]], [v[0], v[1] + h, v[2]], 0.035, WOOD_NEW);
        if (k1 === b) g.bar([v[0], Math.min(v[1], surf(v[0], v[2])) - 0.2, v[2]], [v[0], v[1] + 0.95, v[2]], 0.045, WOOD_NEW);
      }
    }
  }
  for (let q0 = a, k = a + 1; k <= b; k++) {
    if (Math.abs(R.walk[k] - R.walk[k - 1]) <= 0.04 && k !== b) continue;
    // 1 段：奥行き 24 cm の踏み板を、すき間をあけて並べる
    const pa = P(R, q0, R.walk[q0 + 1] - 0.03), pb = P(R, k, R.walk[q0 + 1] - 0.03), d = sub(pb, pa), L = len3(d), m = Math.max(1, Math.round(L / 0.3));
    if (L > 0.05) for (let i = 0; i < m; i++) {
      const f = (i + 0.5) / m, c = q0 + Math.round((k - q0) * f);
      g.box([pa[0] + d[0] * f, pa[1], pa[2] + d[2] * f], [-R.DZ[c], 0, R.DX[c]], [0, 1, 0], hw - 0.05, 0.03, Math.min(0.13, (L / m) * 0.42), WOOD_NEW, 0.86 + 0.24 * hash2(Math.round(R.X[c] * 7) + i, Math.round(R.Z[c] * 7), 11));
    }
    q0 = k;
  }
}

const LOG_G = C(150, 136, 116), LOG_NEW = C(186, 156, 112), PIPE = C(188, 192, 194), RAIL_PEEL = C(204, 194, 174), RAIL_OLD = C(126, 100, 72), WIRE = C(92, 88, 82);
/** 階段を、段ごとの区切り（踏み面の始めと終わりの点、上の段の側）に分ける */
export function eachTread(R: RunArrays, a: number, b: number, f: (k0: number, k1: number, y: number, i: number) => void) {
  for (let q0 = a, k = a + 1, i = 0; k <= b; k++) {
    if (Math.abs(R.walk[k] - R.walk[k - 1]) <= 0.04 && k !== b) continue;
    f(q0, k, R.walk[Math.min(b, q0 + 1)], i++);
    q0 = k;
  }
}
/** 段をならした高さ（両わきの桁の線） */
export const meanWalk = (R: RunArrays, a: number, b: number, k: number) => { let s = 0, c = 0; for (let q = Math.max(a, k - 4); q <= Math.min(b, k + 4); q++) { s += R.walk[q]; c++; } return s / c; };

/** 丸太に板をのせた階段：直径 25〜30 cm の横丸太の上に厚さ約 4 cm の板、両わきに丸太の桁。裏は抜けている。1〜2 段おきに、木の杭か銀色の鉄パイプ */
export function buildPlankStairs(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number, hw: number) {
  const up = R.walk[b] >= R.walk[a] ? 1 : -1, r = (k: number, n: number) => hash2(Math.round(R.X[k] * 7), Math.round(R.Z[k] * 7), n);
  for (let k = a; k < b; k += 10) {
    const k1 = Math.min(b, k + 10);
    for (const sd of [-hw + 0.08, hw - 0.08]) { const p = P(R, k, meanWalk(R, a, b, k) - 0.34, sd), q = P(R, k1, meanWalk(R, a, b, k1) - 0.34, sd); g.log(p, q, 0.1, tone(LOG_G, 0.72 + 0.16 * r(k, 21)), WOOD_D); }
  }
  eachTread(R, a, b, (k0, k1, y, i) => {
    // 踏み面の、下りの側のふちに合わせる。奥行きが深い段は、丸太と板を 2 本に
    const L = Math.abs(R.S[k1] - R.S[k0]), m = Math.max(1, Math.round(L / 0.42)), fresh = r(k0, 22) < 0.35 ? LOG_NEW : LOG_G;
    if (L < 0.05) return;
    for (let j = 0; j < m; j++) {
      const f = (j + 0.5) / m, c = k0 + Math.round((k1 - k0) * f), rad = 0.125 + 0.025 * r(c, 23), w = hw + 0.06 * r(c, 24), d = Math.min(0.19, (L / m) * 0.46);
      g.log(P(R, c, y - 0.04 - rad, -w), P(R, c, y - 0.04 - rad, w), rad, tone(fresh, 0.8 + 0.2 * r(c, 25)), WOOD_NEW);
      g.box(P(R, c, y - 0.02), [-R.DZ[c], 0, R.DX[c]], [0, 1, 0], hw - 0.02, 0.02, d, r(c, 26) < 0.4 ? WOOD_NEW : WOOD, 0.84 + 0.24 * r(c, 27));
    }
    if (i % 2 && r(k0, 28) < 0.5) return;
    // 下の側のふちで止める杭
    const e = up > 0 ? k0 : k1, metal = r(k0, 29) < 0.45;
    for (const sd of [-1, 1]) {
      const p = P(R, e, y + 0.09, sd * (hw + 0.1)), gy = Math.min(surf(p[0], p[2]), y - 0.2) - 0.15;
      g.log([p[0], gy, p[2]], p, metal ? 0.026 : 0.045, metal ? PIPE : tone(LOG_G, 0.8 + 0.2 * r(k0, 30 + sd)), metal ? STEEL_D : WOOD_NEW, 6);
    }
  });
}
/** 山頂の下の階段：皮をむいた白っぽい丸太 2 本を斜面に寝かせ、間に丸太の段を針金で留める。幅の広い所（hw > 0.8）は、丸太の縁のない角材の段 */
export function buildRailStairs(g: GeoBuf, R: RunArrays, a: number, b: number, hw: number, old = false) {
  const r = (k: number, n: number) => hash2(Math.round(R.X[k] * 7), Math.round(R.Z[k] * 7), n);
  const wide = hw > 0.8, PEEL = old ? RAIL_OLD : RAIL_PEEL;
  if (!wide) for (const sd of [-hw, hw]) for (let k = a; k < b; k += 12) {
    const k1 = Math.min(b, k + 12), p = P(R, k, meanWalk(R, a, b, k) - 0.01, sd), q = P(R, k1, meanWalk(R, a, b, k1) - 0.01, sd);
    g.log(p, q, 0.1, tone(PEEL, 0.86 + 0.16 * r(k, sd > 0 ? 31 : 32)), PEEL, 8);
  }
  eachTread(R, a, b, (k0, k1, y) => {
    const L = Math.abs(R.S[k1] - R.S[k0]);
    if (L < 0.05) return;
    const m = Math.max(1, Math.round(L / 0.34));
    for (let j = 0; j < m; j++) {
      const c = k0 + Math.round(((k1 - k0) * (j + 0.5)) / m);
      if (wide) { g.box(P(R, c, y - 0.08, 0.12 * (r(c, 35) - 0.5)), [-R.DZ[c], 0, R.DX[c]], [0, 1, 0], hw, 0.08, Math.min(0.13, (L / m) * 0.42), PEEL, 0.72 + 0.2 * r(c, 33)); continue; }
      // 茶色く枯れた階段（後沢乗越の先）は、角材の段
      if (old) { g.box(P(R, c, y - 0.05), [-R.DZ[c], 0, R.DX[c]], [0, 1, 0], hw - 0.02, 0.05, 0.075, PEEL, 0.8 + 0.3 * r(c, 34)); continue; }
      g.log(P(R, c, y - 0.075, -hw - 0.04), P(R, c, y - 0.075, hw + 0.04), 0.075, tone(PEEL, 0.78 + 0.22 * r(c, 34)), PEEL);
      // 針金の巻き
      for (const sd of [-hw, hw]) {
        const c1 = Math.min(b, c + 2), p = P(R, c, meanWalk(R, a, b, c) - 0.01, sd), q = P(R, c1, meanWalk(R, a, b, c1) - 0.01, sd), l = norm(sub(q, p));
        if (c1 > c) g.log(p, [p[0] + l[0] * 0.025, p[1] + l[1] * 0.025, p[2] + l[2] * 0.025], 0.108, WIRE, WIRE, 8);
      }
    }
  });
}

const SLAT_W = C(142, 124, 98);
/** すのこの階段：段ごとに、横板を 3〜5 cm のすき間をあけて並べ、下に細い角材の桁を 2 本。stony の所は、板の間に石がまじる */
export function buildSlatStairs(g: GeoBuf, R: RunArrays, a: number, b: number, hw: number, stony: (k: number) => boolean, pipe?: (x: number, z: number) => number) {
  // 鉄パイプの枠と手すり（八丁坂のいちばん上）：1.5 m ごとの柱を地面まで下ろし、上と中ほどに管を渡す
  if (pipe) for (const sd of [-hw - 0.06, hw + 0.06]) {
    let prev: V3 | null = null;
    for (let k = a, s = R.S[a] - 9; k <= b; k++) {
      if (Math.abs(R.S[k] - s) < 1.5 && k !== b) continue;
      s = R.S[k];
      const p = P(R, k, meanWalk(R, a, b, k), sd), top: V3 = [p[0], p[1] + 0.95, p[2]];
      g.bar([p[0], Math.min(pipe(p[0], p[2]), p[1]) - 0.25, p[2]], top, 0.024, PIPE);
      if (prev) for (const h of [0, 0.45, 1.06]) g.bar([prev[0], prev[1] - h, prev[2]], [top[0], top[1] - h, top[2]], h > 1 ? 0.03 : 0.022, PIPE);
      prev = top;
    }
  }
  const r = (k: number, n: number) => hash2(Math.round(R.X[k] * 7), Math.round(R.Z[k] * 7), n);
  eachTread(R, a, b, (k0, k1, y) => {
    const s0 = Math.min(R.S[k0], R.S[k1]), L = Math.abs(R.S[k1] - R.S[k0]), n = Math.max(1, Math.round(L / 0.19)), q = (k0 + k1) >> 1;
    if (L < 0.05) return;
    // 段の中では向きを変えない：板どうしが重ならないように
    const c = P(R, q, y), at = (d: number, o: number, h: number): V3 => [c[0] + R.DX[q] * d - R.DZ[q] * o, y + h, c[2] + R.DZ[q] * d + R.DX[q] * o], mid = R.S[q] - s0;
    for (const o of [-hw * 0.62, hw * 0.62]) g.bar(at(-mid, o, -0.09), at(L - mid, o, -0.09), 0.035, SLAT_W);
    for (let j = 0; j < n; j++) {
      const d = ((j + 0.5) * L) / n - mid, w = (L / n) * 0.41;
      // 上の半分は、4 枚に 1 枚ほどが石に置きかわる
      if (stony(q) && hash2(Math.round(R.X[q] * 7) + j, Math.round(R.Z[q] * 7), 61) < 0.3) {
        for (const o of [-hw * 0.6, 0, hw * 0.6]) { const e = r(q, 62 + j + Math.round(o * 9)); g.box(at(d, o + (e - 0.5) * 0.12, -0.05), [-R.DZ[q], (e - 0.5) * 0.1, R.DX[q]], [0, 1, 0], hw * (0.22 + 0.1 * e), 0.05, w * 1.05, C(146, 141, 132), 0.76 + 0.3 * e); }
        continue;
      }
      g.box(at(d, (r(q, 63 + j) - 0.5) * 0.05, -0.024), [-R.DZ[q], (r(q, 64 + j) - 0.5) * 0.012, R.DX[q]], [0, 1, 0], hw, 0.022, w, SLAT_W, 0.76 + 0.34 * r(q, 65 + j));
    }
  });
}

const TIMBER = C(138, 130, 116), TIMBER_N = C(204, 170, 112), STRAP = C(38, 36, 36);
/** 角材の枠の階段：両わきに約 9 cm 角の角材を斜面なりに寝かせ、間に同じ角材の段を渡す（中の石は trail.ts）。新しい物は黒い鉄の帯で留め、谷側に長い角材を縦の杭で止めた土留めがつく */
export function buildFrameStairs(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number, hw: number, fresh: boolean) {
  const r = (k: number, n: number) => hash2(Math.round(R.X[k] * 7), Math.round(R.Z[k] * 7), n), col = fresh ? TIMBER_N : TIMBER, h = 0.045;
  for (const sd of [-hw + h, hw - h]) for (let k = a; k < b; k += 10) {
    const k1 = Math.min(b, k + 10), p = P(R, k, meanWalk(R, a, b, k) + 0.02, sd), q = P(R, k1, meanWalk(R, a, b, k1) + 0.02, sd), d = sub(q, p);
    if (len3(d) > 0.05) g.box([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], d, [0, 1, 0], len3(d) / 2 + 0.02, h, h, col, 0.84 + 0.2 * r(k, sd > 0 ? 41 : 42));
  }
  for (let k = a + 1; k <= b; k++) {
    if (Math.abs(R.walk[k] - R.walk[k - 1]) <= 0.04) continue;
    const up = R.walk[k] > R.walk[k - 1], q = up ? k : k - 1, y = Math.max(R.walk[k], R.walk[k - 1]), across: V3 = [-R.DZ[q], 0, R.DX[q]];
    g.box(P(R, q, y - 0.03), across, [0, 1, 0], hw, h, h, col, 0.82 + 0.24 * r(k, 43));
    if (fresh) for (const sd of [-hw + h, hw - h]) g.box(P(R, q, y - 0.028, sd), across, [0, 1, 0], 0.012, h + 0.012, h + 0.012, STRAP);
  }
  if (!fresh) return;
  for (let k = a + 6; k + 15 < b; k += 24) {
    const m = k + 7, sd = surf(...at2(R, m, 1.5)) < surf(...at2(R, m, -1.5)) ? 1 : -1, o = sd * (hw + 0.4), e0 = P(R, k, 0, o), e1 = P(R, k + 15, 0, o), y0 = surf(e0[0], e0[2]), y1 = surf(e1[0], e1[2]);
    for (const j of [0, 1, 2]) { const p: V3 = [e0[0], y0 + 0.02 + j * 0.13, e0[2]], q: V3 = [e1[0], y1 + 0.02 + j * 0.13, e1[2]]; g.box([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], sub(q, p), [0, 1, 0], len3(sub(q, p)) / 2 + 0.15, 0.06, 0.06, TIMBER_N, 0.8 + 0.2 * r(k, 50 + j)); }
    for (const f of [0.08, 0.5, 0.92]) { const x = e0[0] + (e1[0] - e0[0]) * f - R.DZ[m] * sd * 0.1, z = e0[2] + (e1[2] - e0[2]) * f + R.DX[m] * sd * 0.1, y = y0 + (y1 - y0) * f; g.bar([x, Math.min(y, surf(x, z)) - 0.25, z], [x, y + 0.48, z], 0.04, TIMBER_N); }
  }
}
const KANAGU = C(168, 52, 42), SLEEPER = C(150, 138, 112), STAKE_W = C(120, 104, 82);
/** 枕木の階段：幅約 20 cm・厚さ約 8 cm の板を 2 枚ずつ横に並べて 1 段。手前を木の杭 2 本で留める。間は砂利（trail.ts の道の面） */
export function buildSleeperStairs(g: GeoBuf, R: RunArrays, a: number, b: number, hw: number, stack = false) {
  for (let k = a + 1; k <= b; k++) {
    if (Math.abs(R.walk[k] - R.walk[k - 1]) <= 0.04) continue;
    const r = (n: number) => hash2(Math.round(R.X[k] * 7), Math.round(R.Z[k] * 7), n), up = R.walk[k] > R.walk[k - 1] ? 1 : -1, q = up > 0 ? k : k - 1, y = Math.max(R.walk[k], R.walk[k - 1]);
    // 段の先（低い側の縁）から奥へ、板 2 枚
    const across: V3 = [-R.DZ[q], 0, R.DX[q]], p0 = P(R, q, 0), into = (d: number, o = 0): [number, number] => [p0[0] + R.DX[q] * up * d - R.DZ[q] * o, p0[2] + R.DZ[q] * up * d + R.DX[q] * o];
    // 太い角材を 2 段に重ね、両端を赤い金具で留める（中山乗越）
    if (stack) {
      const [x, z] = into(0.02), into3: V3 = [R.DX[q] * up, 0, R.DZ[q] * up];
      for (const j of [0, 1]) g.box([x + (r(50 + j) - 0.5) * 0.03, y - 0.075 - j * 0.15, z], across, [0, 1, 0], hw + 0.06 * (r(52 + j) - 0.5), 0.073, 0.08, SLEEPER, 0.8 + 0.3 * r(54 + j));
      for (const o of [-hw * 0.8, hw * 0.8]) { const [u, v] = into(-0.066, o); g.box([u, y - 0.14, v], across, [0, 1, 0], 0.03, 0.15, 0.008, KANAGU); g.box([u + into3[0] * 0.07, y + 0.002, v + into3[2] * 0.07], across, [0, 1, 0], 0.03, 0.006, 0.075, KANAGU); }
      continue;
    }
    for (const i of [0, 1]) { const [x, z] = into(-0.02 + i * 0.215, (r(50 + i) - 0.5) * 0.08); g.box([x, y - 0.032, z], across, [0, 1, 0], hw + 0.05 * (r(52 + i) - 0.5), 0.042, 0.098, SLEEPER, 0.82 + 0.3 * r(54 + i)); }
    for (const o of [-hw * 0.72, hw * 0.72]) { const [x, z] = into(-0.15, o + (r(56) - 0.5) * 0.1); g.bar([x, y - 0.5, z], [x, y + 0.03, z], 0.032, STAKE_W); }
  }
}
const LINE = C(214, 204, 176);
/** 溝の中や一枚岩の上に垂れる、生成りのロープ 1 本。上の端は鉄の杭。5 m ほどごとに岩に触れて、少したるむ */
export function buildHandLine(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number, off: number) {
  const at = (k: number, h: number): V3 => { const p = P(R, k, 0, off * (0.8 + 0.4 * hash2(k, a, 57))); return [p[0], Math.max(surf(p[0], p[2]), R.walk[k] - 0.1) + h, p[2]]; };
  const top = R.H[b] > R.H[a] ? b : a, t0 = at(top, 0);
  g.bar([t0[0], t0[1] - 0.2, t0[2]], [t0[0], t0[1] + 0.42, t0[2]], 0.022, STEEL_D);
  let prev = at(a, a === top ? 0.38 : 0.05);
  for (let k = a + 4; ; k += 4) {
    const kk = Math.min(b, k), touch = (kk - a) % 24 < 4, q = at(kk, kk === top ? 0.38 : touch ? 0.05 : 0.16 + 0.1 * hash2(kk, a, 58));
    g.bar(prev, q, 0.014, LINE); prev = q;
    if (kk === b) break;
  }
}
const YELLOW = C(226, 178, 34), DASH_ROCK = C(132, 126, 116);
/** 黄色いペンキの短い線のある岩：低い岩の、上を向いた平らな面に 1 本。yaw は道の向き */
export function buildPaintDash(g: GeoBuf, x: number, y: number, z: number, yaw: number, r: number) {
  const f: V3 = [Math.sin(yaw), 0, Math.cos(yaw)], s: V3 = [f[2], 0, -f[0]], h = 0.16 + 0.14 * r, w = 0.3 + 0.12 * r, d = 0.36;
  const V = (u: number, v: number, t: number): V3 => [x + s[0] * u + f[0] * v, y + t, z + s[2] * u + f[2] * v];
  // 上の面は少し手前へ傾ける
  const T: V3[] = [V(-w * 0.8, -d * 0.7, h * 0.72), V(w * 0.7, -d * 0.8, h * 0.8), V(w * 0.85, d * 0.6, h), V(-w * 0.65, d * 0.75, h * 1.05)], B: V3[] = [V(-w * 1.15, -d, -0.25), V(w * 1.1, -d * 1.1, -0.25), V(w * 1.2, d, -0.25), V(-w, d * 1.1, -0.25)];
  g.quad(T[3], T[2], T[1], T[0], DASH_ROCK, 1.05);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.quad(B[i], T[i], T[j], B[j], DASH_ROCK, 0.78 + 0.07 * i); }
  const m = (u: number, v: number): V3 => { const a = 0.5 + u, c = 0.5 + v, L = (p: V3, q: V3, k: number): V3 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k], o = L(L(T[0], T[1], a), L(T[3], T[2], a), c); return [o[0], o[1] + 0.008, o[2]]; };
  g.quad(m(-0.09, 0.36), m(0.07, 0.38), m(0.09, -0.34), m(-0.07, -0.32), YELLOW, 1);
}
const at2 = (R: RunArrays, k: number, side: number): [number, number] => [R.X[k] - R.DZ[k] * side, R.Z[k] + R.DX[k] * side];

/** 木道：縦板を n 枚並べ、すべり止めの細い横木を 40 cm おきに打つ。off は道のまん中からの横の位置、half は幅の半分 */
export function buildSlatWalk(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number, off: number, half: number, n: number) {
  const w = half / n;
  for (let k = a; k < b; k += 10) {
    const k1 = Math.min(b, k + 10);
    for (let i = 0; i < n; i++) {
      const o = off - half + w * (2 * i + 1), p = P(R, k, R.walk[k] - 0.025, o), q = P(R, k1, R.walk[k1] - 0.025, o), d = sub(q, p);
      g.box([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], d, [0, 1, 0], len3(d) / 2 - 0.01, 0.025, w - 0.008, WOOD_OLD, 0.86 + 0.26 * hash2(Math.round(R.X[k] * 3) + i * 3, Math.round((R.Z[k] + off) * 3), 5));
    }
    for (let q = k; q < k1; q += 2) {
      g.box(P(R, q, R.walk[q] + 0.012, off), [-R.DZ[q], 0, R.DX[q]], [0, 1, 0], half - 0.02, 0.014, 0.022, WOOD, 0.8 + 0.25 * hash2(q, Math.round(R.X[q] * 3), 6));
      if ((q - k) % 5) continue;
      g.box(P(R, q, R.walk[q] - 0.09, off), [-R.DZ[q], 0, R.DX[q]], [0, 1, 0], half + 0.06, 0.04, 0.05, WOOD_D);
      for (const sd of [-1, 1]) {
        const e = P(R, q, R.walk[q] - 0.12, off + sd * (half + 0.02)), gy = surf(e[0], e[2]);
        if (e[1] - gy > 0.03) g.bar(e, [e[0], gy - 0.1, e[2]], 0.04, WOOD_D);
      }
    }
  }
}

/** 低い杭（2 m おき、高さ 50 cm）と、あいだに渡したロープ。off は道のまん中からの横の位置。iron は、先を直径約 5 cm の輪に曲げた細い鉄の棒（木曽駒）で、ロープは輪を通る */
export function buildStakeRope(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number, off: number, color = ROPE_N, skip?: (x: number, z: number) => boolean, iron = false) {
  let last: V3 | null = null;
  for (let k = a; ; k += 10) {
    const kk = Math.min(b, k), p = P(R, kk, 0, off), y = surf(p[0], p[2]);
    if (skip?.(p[0], p[2])) { last = null; if (kk === b) break; continue; }
    if (iron) {
      // 少し傾いた、さびた鉄の棒。輪は道を横切る向きに開く
      const r = 0.026, lx = 0.05 * (hash2(kk, Math.round(p[0]), 41) - 0.5), lz = 0.05 * (hash2(kk, Math.round(p[2]), 42) - 0.5), ty = y + 0.5, tx = p[0] + lx, tz = p[2] + lz, nx = -R.DZ[kk], nz = R.DX[kk];
      g.bar([p[0], y - 0.12, p[2]], [tx, ty, tz], 0.009, IRON_R);
      const c = (i: number): V3 => { const w = (i / 7) * 6.2832 - 1.5708; return [tx + nx * r * Math.cos(w), ty + r + r * Math.sin(w), tz + nz * r * Math.cos(w)]; };
      for (let i = 0; i < 7; i++) g.bar(c(i), c(i + 1), 0.006, IRON_R);
      g.posts.push([tx, y + 0.53, tz]);
    } else g.bar([p[0], y - 0.12, p[2]], [p[0], y + 0.5, p[2]], 0.04, WOOD);
    const top: V3 = [p[0], y + (iron ? 0.51 : 0.43), p[2]];
    if (last) {
      let prev = last;
      for (let i = 1; i <= 4; i++) {
        const f = i / 4, q: V3 = [last[0] + (top[0] - last[0]) * f, last[1] + (top[1] - last[1]) * f - 0.32 * f * (1 - f), last[2] + (top[2] - last[2]) * f];
        g.bar(prev, q, 0.013, color);
        prev = q;
      }
    }
    last = top;
    if (kk === b) break;
  }
}

/** 道の山側の半分だけに、60 cm おきに渡した細い横木 */
export function buildHalfBars(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number, hw: number) {
  for (let k = a; k <= b; k += 3) {
    const l = P(R, k, 0, -2.5), r = P(R, k, 0, 2.5), sd = surf(l[0], l[2]) > surf(r[0], r[2]) ? -1 : 1;
    const p = P(R, k, R.walk[k] + 0.02, sd * 0.02), q = P(R, k, R.walk[k] + 0.02, sd * hw);
    g.bar(p, q, 0.035, WOOD_OLD);
    g.bar([p[0], p[1] + 0.05, p[2]], [p[0], p[1] - 0.2, p[2]], 0.022, WOOD_D);
  }
}

/** 黄色と黒のロープを a から b へ（少したるませる） */
function rope(g: GeoBuf, a: V3, b: V3, sag: number, striped = true) {
  const L = len3(sub(b, a));
  const n = Math.max(2, Math.ceil(L / 0.25));
  let prev = a;
  for (let i = 1; i <= n; i++) {
    const f = i / n;
    const p: V3 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - sag * 4 * f * (1 - f), a[2] + (b[2] - a[2]) * f];
    g.bar(prev, p, 0.012, striped && i % 2 ? ROPE_K : ROPE_Y);
    prev = p;
  }
}

/** ロープの柵（両側、4 m ごとの杭） */
export function buildRopeFence(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number, /** 小屋の床の上など、杭を立てない所 */ skip?: (x: number, z: number) => boolean) {
  for (const sd of [-0.85, 0.85]) {
    let last: V3 | null = null;
    for (let k = a; k <= b; k += 20) {
      const kk = Math.min(b, k);
      const base = P(R, kk, 0, sd);
      if (skip?.(base[0], base[2])) { last = null; continue; }
      base[1] = surf(base[0], base[2]);
      const top: V3 = [base[0], base[1] + 0.75, base[2]];
      g.bar([base[0], base[1] - 0.1, base[2]], top, 0.035, WOOD);
      if (last) rope(g, last, [top[0], top[1] - 0.05, top[2]], 0.12);
      last = [top[0], top[1] - 0.05, top[2]];
    }
  }
}

/** 宝剣岳の鎖：くすんだ銀（2025 年 8 月の記録の写真） */
const PIN = C(176, 180, 182), /** 茶色くさびた鎖（赤岳の文三郎尾根側） */ PIN_RUST = C(124, 84, 58);

/** 岩に打った環に留めた鎖（宝剣岳）：岩の面から少し上を、環から環へたるんで伝う。k は太さの倍率、hang は間が長く宙にたるむ */
function pinChain(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number, px: number, pz: number, sd: number, up: number, k: number, hang: boolean, col = PIN) {
  const step = hang ? 30 : 13;
  let last: V3 | null = null;
  for (let q = a; ; q += step) {
    const kk = b - q < step * 0.5 ? b : q, p0 = P(R, kk, 0, sd), y = Math.max(surf(p0[0], p0[2]), R.walk[kk] - 0.1), top: V3 = [p0[0], y + up, p0[2]];
    // 環と、岩に打ち込んだ短い棒
    g.bar([top[0], y - 0.05, top[2]], top, 0.012 * k, RUST); g.box(top, [1, 0, 0], [0, 1, 0], 0.03 * k, 0.03 * k, 0.03 * k, RUST); g.posts.push(top);
    if (last) {
      const near = Math.hypot(top[0] - px, top[2] - pz) < 70, L = len3(sub(top, last)), n = Math.max(2, Math.round(L / (near ? 0.075 * k : 0.5))), sag = hang ? 0.3 : 0.16;
      let prev = last;
      for (let i = 1; i <= n; i++) {
        const f = i / n, x = last[0] + (top[0] - last[0]) * f, z = last[2] + (top[2] - last[2]) * f, p: V3 = [x, Math.max(last[1] + (top[1] - last[1]) * f - sag * 4 * f * (1 - f), surf(x, z) + 0.12), z];
        if (near) { const d = sub(p, prev), u: V3 = i % 2 ? [0, 1, 0] : cross(norm(d), [0, 1, 0]); g.box([(p[0] + prev[0]) / 2, (p[1] + prev[1]) / 2, (p[2] + prev[2]) / 2], d, u, len3(d) * 0.62, 0.02 * k, 0.0085 * k, col); } else g.bar(prev, p, 0.013 * k, col);
        prev = p;
      }
    }
    last = top;
    if (kk === b) break;
  }
}

/**
 * 鎖：岩側に 3 m ごとの鉄の支柱、その頭をつなぐ鎖（近くは輪を交互に向けて 1 つずつ、遠くは細い線）
 * 岩側＝道の左右で地面が高いほう
 */
export function buildChain(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number, px: number, pz: number, look?: { pin?: boolean; twin?: boolean; hang?: boolean; rust?: boolean; both?: boolean }) {
  let hi = 0;
  for (let k = a; k <= b; k += 4) {
    const l = P(R, k, 0, -0.9), r = P(R, k, 0, 0.9);
    hi += surf(r[0], r[2]) - surf(l[0], l[2]);
  }
  const sd = hi >= 0 ? 0.6 : -0.6;
  if (look?.pin) { for (let i = 0; i < (look.twin ? 2 : 1); i++) pinChain(g, R, a, b, surf, px, pz, sd * (1.2 + 0.12 * i), 0.6 + 0.26 * i, look.twin ? 1.5 : 1.25, !!look.hang, look.rust ? PIN_RUST : PIN); return; }
  if (look?.both) for (const e of [-1, 1]) postChain(g, R, a, b, surf, px, pz, e * 1.05); else postChain(g, R, a, b, surf, px, pz, sd);
}
/** 3 m ごとの鉄の支柱と、その頭をつなぐ鎖（sd は道のまん中からの横のずれ） */
function postChain(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number, px: number, pz: number, sd: number) {
  let last: V3 | null = null;
  for (let k = a; k <= b + 14; k += 15) {
    const kk = Math.min(b, k);
    const base = P(R, kk, 0, sd);
    base[1] = Math.max(surf(base[0], base[2]), R.walk[kk] - 0.2);
    const top: V3 = [base[0], base[1] + 0.8, base[2]];
    g.bar([base[0], base[1] - 0.05, base[2]], top, 0.02, STEEL_D);
    g.box(top, [1, 0, 0], [0, 1, 0], 0.035, 0.035, 0.035, RUST);
    g.posts.push(top);
    if (last) {
      const near = Math.hypot(top[0] - px, top[2] - pz) < 70;
      const L = len3(sub(top, last));
      const n = near ? Math.max(2, Math.round(L / 0.07)) : Math.max(2, Math.round(L / 0.5));
      let prev = last;
      for (let i = 1; i <= n; i++) {
        const f = i / n;
        const p: V3 = [last[0] + (top[0] - last[0]) * f, last[1] + (top[1] - last[1]) * f - 0.18 * 4 * f * (1 - f), last[2] + (top[2] - last[2]) * f];
        if (near) {
          // 輪：交互に 90 度ずつ回す
          const d = sub(p, prev);
          const up: V3 = i % 2 ? [0, 1, 0] : cross(norm(d), [0, 1, 0]);
          g.box([(p[0] + prev[0]) / 2, (p[1] + prev[1]) / 2, (p[2] + prev[2]) / 2], d, up, len3(d) * 0.62, 0.018, 0.007, STEEL_D);
        } else g.bar(prev, p, 0.012, STEEL_D);
        prev = p;
      }
    }
    last = top;
    if (kk === b) break;
  }
}

// ---------------------------------------------------------------- 橋

/** 描くときに決めた橋の床（足の高さにも使う） */
export interface Deck {
  br: Bridge;
  /** 端 A（-len/2）の座標 */
  ax: number;
  az: number;
  ya: number;
  yb: number;
  sag: number;
  bump: number;
}

export function deckY(d: Deck, f: number) {
  const w = 4 * f * (1 - f);
  return d.ya + (d.yb - d.ya) * f - d.sag * w + d.bump * w;
}

/** (x, z) が橋の上なら床の高さ、外なら null */
export function deckAt(decks: Deck[], x: number, z: number, margin = 0.15): number | null {
  for (const d of decks) {
    const { br } = d;
    const f = ((x - d.ax) * br.dx + (z - d.az) * br.dz) / br.len;
    if (f < 0 || f > 1) continue;
    const side = Math.abs(-(x - d.ax) * br.dz + (z - d.az) * br.dx);
    if (side > br.w / 2 + margin) continue;
    return deckY(d, f);
  }
  return null;
}

export function makeDeck(br: Bridge, surf: (x: number, z: number) => number): Deck {
  const ax = br.x - br.dx * br.len / 2, az = br.z - br.dz * br.len / 2;
  const bx = br.x + br.dx * br.len / 2, bz = br.z + br.dz * br.len / 2;
  if (br.camber !== undefined) return { br, ax, az, ya: br.y0, yb: br.y1, sag: 0, bump: br.camber }; // 河童橋・明神橋：高さは決まっている
  const lift = br.kind === 'stones' ? 0.12 : 0.06;
  const ya = surf(ax, az) + lift, yb = surf(bx, bz) + lift;
  const sag = br.kind === 'suspension' ? br.len * 0.02 : 0;
  // 真ん中が川岸の地面に埋まらないように持ち上げる
  let bump = 0;
  const d0: Deck = { br, ax, az, ya, yb, sag, bump: 0 };
  for (let f = 0.15; f <= 0.851; f += 0.1) {
    const gy = surf(ax + br.dx * br.len * f, az + br.dz * br.len * f) + (br.kind === 'stones' ? 0.1 : 0.35);
    const w = 4 * f * (1 - f);
    bump = Math.max(bump, (gy - deckY(d0, f)) / w);
  }
  return { ...d0, bump: clamp(bump, 0, 4) };
}

export function buildBridge(g: GeoBuf, d: Deck, surf: (x: number, z: number) => number, stones: number[]) {
  const { br } = d;
  const u: V3 = [br.dx, 0, br.dz], s: V3 = [-br.dz, 0, br.dx];
  const at = (f: number, side: number, dy = 0): V3 => [d.ax + br.dx * br.len * f + s[0] * side, deckY(d, f) + dy, d.az + br.dz * br.len * f + s[2] * side];
  const hw = br.w / 2;
  if (br.kind === 'stones') {
    // 飛び石：平たい岩を 4〜5 個
    const n = 5;
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n;
      const c = at(f, (hash2(Math.round(br.x), i, 3) - 0.5) * 0.3);
      const sz = 0.42 + 0.12 * hash2(Math.round(br.z), i, 4);
      const k = 0.8 + 0.3 * hash2(Math.round(br.x), i, 5);
      const gy = surf(c[0], c[2]);
      const th = Math.max(0.25, c[1] - gy + 0.15);
      stones.push(c[0], c[1] - th / 2, c[2], hash2(i, 1, 6) * 6, sz, th, sz * 0.85, 0.5 * k, 0.49 * k, 0.47 * k);
    }
    return;
  }
  if (br.kind === 'log') {
    // 丸太 3 本と片側の手すり
    for (const o of [-0.27, 0, 0.27]) {
      const a = at(0, o * (br.w / 0.9), -0.11), b = at(1, o * (br.w / 0.9), -0.11);
      g.bar([a[0] - u[0] * 0.4, a[1], a[2] - u[2] * 0.4], [b[0] + u[0] * 0.4, b[1], b[2] + u[2] * 0.4], 0.11, WOOD_D, [0, 1, 0]);
    }
    const posts: V3[] = [];
    for (const f of [0.05, 0.5, 0.95]) {
      const p = at(f, hw + 0.12, -0.15);
      const top: V3 = [p[0], p[1] + 1.0, p[2]];
      g.bar(p, top, 0.04, WOOD_D);
      posts.push(top);
    }
    for (let i = 1; i < posts.length; i++) g.bar(posts[i - 1], posts[i], 0.035, WOOD);
    return;
  }
  if (br.kind === 'board') {
    // 水の上の木道：横に並べた板、縁の角材、2 m ごとの杭
    const n = Math.round(br.len / 0.24);
    for (let i = 0; i < n; i++) g.box(at((i + 0.5) / n, 0, -0.03), s, [0, 1, 0], hw, 0.03, br.len / n * 0.45, WOOD_OLD, 0.82 + 0.3 * hash2(Math.round(br.x * 3) + i, Math.round(br.z), 8));
    for (const sd of [-1, 1]) {
      g.bar(at(0, sd * (hw - 0.12), -0.14), at(1, sd * (hw - 0.12), -0.14), 0.07, WOOD_D);
      g.bar(at(0, sd * (hw - 0.05), 0.06), at(1, sd * (hw - 0.05), 0.06), 0.05, WOOD_OLD);
      const m = Math.max(1, Math.round(br.len / 2));
      for (let i = 0; i <= m; i++) { const p = at(i / m, sd * (hw - 0.12), -0.12); g.bar([p[0], surf(p[0], p[2]) - 0.3, p[2]], p, 0.07, WOOD_D); }
    }
    return;
  }
  if (br.kind === 'road') {
    // コンクリートの床と縁石、灰色の欄干
    const a = at(0, 0, -0.25), b = at(1, 0, -0.25);
    const n = Math.max(1, Math.round(br.len / 4));
    for (let i = 0; i < n; i++) {
      const pa = at(i / n, 0, -0.25), pb = at((i + 1) / n, 0, -0.25);
      g.box([(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2], sub(pb, pa), [0, 1, 0], len3(sub(pb, pa)) / 2 + 0.02, 0.25, hw, CONCRETE);
    }
    void a; void b;
    for (const sd of [-1, 1]) {
      let last: V3 | null = null;
      const m = Math.max(2, Math.round(br.len / 2));
      for (let i = 0; i <= m; i++) {
        const p = at(i / m, sd * (hw - 0.1), 0);
        const top: V3 = [p[0], p[1] + 0.95, p[2]];
        g.bar(p, top, 0.04, RAIL);
        if (last) { g.bar(last, top, 0.035, RAIL); g.bar([last[0], last[1] - 0.45, last[2]], [top[0], top[1] - 0.45, top[2]], 0.025, RAIL); }
        last = top;
      }
    }
    // 橋脚（長い橋だけ、真ん中）
    if (br.len > 18) {
      const c = at(0.5, 0, -0.5);
      g.box([c[0], (c[1] + surf(c[0], c[2]) - 1) / 2, c[2]], [0, 1, 0], [1, 0, 0], (c[1] - surf(c[0], c[2]) + 1) / 2, 0.8, hw * 0.8, CONCRETE, 0.9);
    }
    return;
  }
  // 吊り橋：両端の塔、主ロープ、吊り材、板の床
  const n = Math.max(2, Math.round(br.len / 0.25));
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n;
    const c = at(f, 0, -0.025);
    const shade = 0.85 + 0.25 * hash2(Math.round(br.x), i, 8);
    g.box(c, s, [0, 1, 0], hw, 0.025, br.len / n * 0.42, WOOD, shade);
  }
  for (const sd of [-1, 1]) {
    // 床を支える縦の梁
    const m = Math.max(2, Math.round(br.len / 2));
    for (let i = 0; i < m; i++) g.bar(at(i / m, sd * (hw - 0.1), -0.1), at((i + 1) / m, sd * (hw - 0.1), -0.1), 0.05, STEEL_D);
    // 塔
    const T = 2.4;
    const ta = at(0, sd * (hw + 0.15), 0), tb = at(1, sd * (hw + 0.15), 0);
    for (const t of [ta, tb]) g.bar([t[0], surf(t[0], t[2]) - 0.3, t[2]], [t[0], t[1] + T, t[2]], 0.09, STEEL_D);
    // 主ロープ（塔の上から、真ん中は床の 1.0 m 上まで下がる）と吊り材
    let prev: V3 = [ta[0], ta[1] + T - 0.1, ta[2]];
    const k = Math.max(4, Math.round(br.len / 1));
    for (let i = 1; i <= k; i++) {
      const f = i / k;
      const base = at(f, sd * (hw + 0.05), 0);
      const h = 1.0 + (T - 1.1) * (2 * f - 1) ** 2;
      const p: V3 = [base[0], base[1] + h, base[2]];
      g.bar(prev, p, 0.022, STEEL_D);
      if (i < k) g.bar(base, p, 0.01, STEEL);
      prev = p;
    }
  }
  // 塔の上の横木
  for (const f of [0, 1]) g.bar(at(f, -(hw + 0.15), 2.4), at(f, hw + 0.15, 2.4), 0.06, STEEL_D);
}

// ---------------------------------------------------------------- 川の水面

const MUD = C(126, 106, 78), WATER = C(82, 104, 92), WATER_DEEP = C(48, 74, 74), RAPID = C(196, 210, 208);

/** プレイヤーの近くの川を水面の帯にする。冬は雪に埋もれた沢を描かない */
export function buildRivers(t: Terrain, px: number, pz: number, R: number, inNear: (x: number, z: number, m?: number) => boolean, surf: (x: number, z: number) => number, bank?: (x: number, z: number, size: number, r: number) => void) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const wet = (x: number, z: number) => (t.flags[clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1)] & F.WATER) !== 0;
  const snowAt = (x: number, z: number) => t.snow[clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1)];
  const c = new THREE.Color();
  /** 地図の水面の印が続く長さ（m） */
  const wetW = (x: number, z: number, dx: number, dz: number) => { let w = 0; for (let o = -15; o <= 15; o += 1.5) if (wet(x - dz * o, z + dx * o)) w += 1.5; return w; };
  /** 地面が水色に塗られている広い川か。低い山の谷川は、まわりも水面でなければ塗られない（ground.ts の cellColor） */
  const painted = (x: number, z: number, dx: number, dz: number) => {
    if (wetW(x, z, dx, dz) < 3) return false;
    if (t.region.alpine) return true;
    let k = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ((i || j) && wet(x + i * t.cell, z + j * t.cell)) k++;
    return k >= 5;
  };
  for (const [n, line] of t.rivers.entries()) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of line) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    if (px < x0 - R || px > x1 + R || pz < z0 - R || pz > z1 + R) continue;
    let strip: { x: number; z: number; w: number; y: number; yl: number; yr: number; dx: number; dz: number; g: number; q: number }[] = [];
    const flush = () => {
      if (strip.length >= 2) {
        const b = pos.length / 3;
        for (let i = 0; i < strip.length; i++) {
          const p = strip[i];
          const rapid = clamp((p.g - 0.12) / 0.25, 0, 1) * 0.6 * clamp(p.q, 0.45, 1.5), mud = springFed(t.region.id, p.x, p.z) ? 0 : 0.7 * t.water.rain;
          for (const sd of [-1, 0, 1]) {
            const w = p.w / 2 * sd;
            pos.push(p.x - p.dz * w, sd < 0 ? p.yl : sd ? p.yr : p.y, p.z + p.dx * w);
            c.copy(sd === 0 ? WATER_DEEP : WATER).lerp(MUD, mud).lerp(RAPID, rapid * (0.45 + 0.4 * hash2(Math.round(p.x), Math.round(p.z) + sd, 9)));
            col.push(c.r, c.g, c.b);
          }
          if (i > 0) {
            const k0 = b + (i - 1) * 3, k1 = b + i * 3;
            // 上を向く順（逆にすると裏面になり、上から見えない）
            idx.push(k0, k0 + 1, k1, k0 + 1, k1 + 1, k1, k0 + 1, k0 + 2, k1 + 1, k0 + 2, k1 + 2, k1 + 1);
          }
        }
      }
      strip = [];
    };
    {
      const line2 = creekLine(t, n, (x, z, dx, dz) => !painted(x, z, dx, dz));
      for (const { x, z, dx, dz } of line2) {
        if (Math.hypot(x - px, z - pz) > R || !inNear(x, z, 4)) { flush(); continue; }
        // 帯にするのは細い沢（1.2〜2 m）だけ。広い川は地面の水色の塗りに任せる（重ねると、明るい筋が水面に浮いて見える）
        const sw = spanWater(t.spans, x, z);
        const sp = springFed(t.region.id, x, z), sn = sp ? 0 : snowAt(x, z), kn = sn > 0.3 ? clamp(0.5 + 0.75 * t.noiseA(x / 9 + 3.1, z / 9), 0, 1) : 1, open = creekOpen(sn, kn);
        if (fallDist(t, x, z) < 0.3 || (sw === null && painted(x, z, dx, dz)) || !open || (t.spans.length && spanBuried(t.spans, x, z)) || (t.kappa && (taishoDist(x, z) < 3 || okuNoCreek(x, z))) || (t.shin && ((shiShore(x, z)?.k ?? 0) > 0.3 || azusaAt(x, z)))) { // 大正池のまわりの水面は lake.ts、梓川は測量と空中写真から読んだ形（azusa.ts）
          flush(); continue; }
        // 水の多い季節は広く、少ない季節は細い。雪の穴では、穴の形に細くなる
        const q = creekFlow(t.region.id, t.water, x, z), fat = clamp(Math.sqrt(q), 0.6, 1.4) * (sn > 0.3 ? clamp(0.35 + 4 * (kn - (sn - 0.3) / 0.5), 0.35, 1) : 1);
        const w = sw === null ? (1.2 + 0.8 * hash2(Math.round(x / 50), Math.round(z / 50), 2)) * fat * (t.ichi && karasuDist(x, z) < 6 ? 2.2 : 1) : sw * Math.min(1.1, fat);
        const hc = surf(x, z), hl = surf(x + dz * w / 2, z - dx * w / 2), hr = surf(x - dz * w / 2, z + dx * w / 2);
        // まん中を必ず地面の上に出す。高い側は岸に潜らせ、低い側は地面に沿わせる（全体を低い側に合わせると、急な斜面で水が隠れる）
        const y = hc + 0.07, yl = Math.min(hc + 0.08, hl + 0.07), yr = Math.min(hc + 0.08, hr + 0.07);
        // 沢の岸と流れの中の石
        if (bank) for (const sd of [-1, 1]) {
          const q = Math.round(x * 2) * 7 + sd, r = (k: number) => hash2(q, Math.round(z * 2), k);
          if (r(41) > 0.75) continue;
          const o = sd * (w / 2 + (r(42) - 0.35) * 0.7), f = (r(43) - 0.5) * 2, size = 0.12 + 0.34 * r(44) ** 2;
          bank(x - dz * o + dx * f, z + dx * o + dz * f, size, r(45));
        }
        let prev = strip[strip.length - 1];
        // 川の線が急に折れ返す所や、水面の高さが跳ぶ所では帯を切る。
        // （幅の広い川だけ。細い沢は急でもそのまま流す）つないだままだと、幅 30 m の帯が裏返ったり立ち上がったりして、黒い三角の破片が宙に浮く
        if (prev && sw === null && w >= 6 && (prev.dx * dx + prev.dz * dz < 0.5 || Math.abs(y - prev.y) / Math.max(1, Math.hypot(x - prev.x, z - prev.z)) > 0.6)) { flush(); prev = undefined as never; }
        const g = prev ? Math.abs(y - prev.y) / Math.max(1, Math.hypot(x - prev.x, z - prev.z)) : 0;
        strip.push({ x, z, w, y, yl, yr, dx, dz, g, q });
      }
    }
    flush();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- ベンチ・ヘリポート

export function buildBench(g: GeoBuf, x: number, y: number, z: number, yaw: number, low?: number, surf?: (x: number, z: number) => number) {
  const ax: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const fw: V3 = [Math.sin(yaw), 0, Math.cos(yaw)];
  if (low) {
    // 丸太の脚に、厚い板を渡した低い長いす。脚は、それぞれの地面から
    const G = (o: number) => surf?.(x + ax[0] * o, z + ax[2] * o) ?? y, e = low / 2 - 0.3, top = Math.max(y, G(-e), G(e)) + 0.36, tint = 0.85 + 0.2 * hash2(Math.round(x * 5), Math.round(z * 5), 3);
    for (const o of [-0.11, 0.11]) g.box([x + fw[0] * o, top - 0.035, z + fw[2] * o], ax, [0, 1, 0], low / 2, 0.035, 0.1, WOOD_OLD, tint);
    for (const o of [-e, e]) g.log([x + ax[0] * o, G(o) - 0.15, z + ax[2] * o], [x + ax[0] * o, top - 0.06, z + ax[2] * o], 0.14, WOOD_D, WOOD, 8);
    return;
  }
  // 座面（板 2 枚）と脚
  for (const o of [-0.1, 0.1]) g.box([x + fw[0] * o, y + 0.43, z + fw[2] * o], ax, [0, 1, 0], 0.9, 0.025, 0.09, WOOD_OLD);
  for (const o of [-0.75, 0.75]) g.box([x + ax[0] * o, y + 0.2, z + ax[2] * o], fw, [0, 1, 0], 0.18, 0.22, 0.04, WOOD_D);
}

const PAD = C(150, 148, 142), PAD_W = C(236, 236, 232), PAD_Y = C(232, 200, 60), STONE = C(128, 122, 114);
