// 登山道の設備の形：ハシゴ・鎖・木の階段・木道・ロープの柵・橋・川の水面・ベンチ・ヘリポート
// trail.ts が足もとの道を作るときに、同じ点の並びからいっしょに作る（近いところだけ）
import * as THREE from 'three';
import { clamp } from '../sim/noise.ts';
import { F, type Terrain } from '../sim/terrain.ts';
import type { Bridge } from '../sim/features.ts';
import { hash2 } from '../sim/trees.ts';

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const STEEL = C(168, 170, 172), STEEL_D = C(74, 76, 80), RUST = C(132, 96, 70);
/** 新しいアルミのハシゴ・錆びた鎖 */
const ALU = C(204, 208, 212), RUST_C = C(110, 82, 64);
const WOOD = C(150, 118, 84), WOOD_OLD = C(138, 128, 112), WOOD_D = C(96, 74, 54);
const ROPE_Y = C(236, 196, 40), ROPE_K = C(30, 28, 26);
const CONCRETE = C(176, 174, 166), RAIL = C(196, 200, 204);

type V3 = [number, number, number];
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
    for (const [p, q, r, t] of F6) this.idx.push(b + p, b + q, b + r, b + p, b + r, b + t);
  }
  /** a から b への角柱（太さ r） */
  bar(a: V3, b: V3, r: number, color: THREE.Color, up: V3 = [0, 1, 0], flat = 1) {
    const d = sub(b, a);
    const l = len3(d);
    if (l < 1e-4) return;
    this.box([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], d, up, l / 2, r * flat, r, color);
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

const P = (R: RunArrays, k: number, y: number, side = 0): V3 => [R.X[k] - R.DZ[k] * side, y, R.Z[k] + R.DX[k] * side];

/** ハシゴ（a〜b の点）：手すりを兼ねた 2 本の縦の棒と 30 cm ごとの横木、岩に留める金具。
 *  summit：槍の穂先のような頂上近く。1 なら登りと下りの 2 本を並べ、2 ならさらに上の出口に錆びた鉄の枠と鎖を付ける */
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
  one(p0, p1, true);
  if (!summit) return;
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
  if (summit < 2) return;
  // 上の出口：錆びた角パイプの門形の枠を 2 つ（1 m ほどの高さ）と、その間に垂れた鎖
  const h: V3 = norm([u[0], 0, u[2]]);
  const sh = cross([0, 1, 0], h);
  const W = HW + 0.2;
  let lastTops: V3[] | null = null;
  for (let k = 0; k < 2; k++) {
    const c = add(add(p1, h, 0.25 + k * 0.75), s, sd * 0.4);
    const tops: V3[] = [];
    for (const sx of [-1, 1]) {
      const fx = add(c, sh, sx * (W + 0.4));
      const gy = surf(fx[0], fx[2]);
      const base: V3 = [fx[0], Math.min(gy, p1[1]) - 0.1, fx[2]];
      const top: V3 = [fx[0], p1[1] + 1.05, fx[2]];
      g.box([(base[0] + top[0]) / 2, (base[1] + top[1]) / 2, (base[2] + top[2]) / 2], [0, 1, 0], h, (top[1] - base[1]) / 2, 0.03, 0.03, RUST, 0.95);
      tops.push(top);
    }
    g.box([(tops[0][0] + tops[1][0]) / 2, tops[0][1] + 0.03, (tops[0][2] + tops[1][2]) / 2], sh, [0, 1, 0], W + 0.43, 0.03, 0.03, RUST, 0.9);
    if (lastTops) for (const q of [0, 1]) chainLinks(g, add(lastTops[q], [0, -0.15, 0]), add(tops[q], [0, -0.15, 0]), 0.14);
    lastTops = tops;
  }
}

/** 鎖の輪を a〜b に垂らして並べる（垂れ sag m） */
function chainLinks(g: GeoBuf, a: V3, b: V3, sag: number) {
  const n = Math.max(2, Math.round(len3(sub(b, a)) / 0.07));
  let prev = a;
  for (let i = 1; i <= n; i++) {
    const f = i / n;
    const p: V3 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - sag * 4 * f * (1 - f), a[2] + (b[2] - a[2]) * f];
    const d = sub(p, prev);
    const up: V3 = i % 2 ? [0, 1, 0] : cross(norm(d), [0, 1, 0]);
    g.box([(p[0] + prev[0]) / 2, (p[1] + prev[1]) / 2, (p[2] + prev[2]) / 2], d, up, len3(d) * 0.62, 0.018, 0.007, RUST_C);
    prev = p;
  }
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
export function buildBoardwalk(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number) {
  for (let k = a; k < b; k += 10) {
    const k1 = Math.min(b, k + 10);
    for (const sd of [-0.15, 0.15]) {
      const pa = P(R, k, R.walk[k] - 0.025, sd), pb = P(R, k1, R.walk[k1] - 0.025, sd);
      const shade = 0.85 + 0.25 * hash2(Math.round(R.X[k] * 3), Math.round(R.Z[k] * 3) + (sd > 0 ? 7 : 0), 5);
      g.box([(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2], sub(pb, pa), [0, 1, 0], len3(sub(pb, pa)) / 2 - 0.01, 0.025, 0.12, WOOD_OLD, shade);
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
export function buildRopeFence(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number) {
  for (const sd of [-0.85, 0.85]) {
    let last: V3 | null = null;
    for (let k = a; k <= b; k += 20) {
      const kk = Math.min(b, k);
      const base = P(R, kk, 0, sd);
      base[1] = surf(base[0], base[2]);
      const top: V3 = [base[0], base[1] + 0.75, base[2]];
      g.bar([base[0], base[1] - 0.1, base[2]], top, 0.035, WOOD);
      if (last) rope(g, last, [top[0], top[1] - 0.05, top[2]], 0.12);
      last = [top[0], top[1] - 0.05, top[2]];
    }
  }
}

/**
 * 鎖：岩側に 3 m ごとの鉄の支柱、その頭をつなぐ鎖（近くは輪を交互に向けて 1 つずつ、遠くは細い線）
 * 岩側＝道の左右で地面が高いほう
 */
export function buildChain(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number, px: number, pz: number) {
  let hi = 0;
  for (let k = a; k <= b; k += 4) {
    const l = P(R, k, 0, -0.9), r = P(R, k, 0, 0.9);
    hi += surf(r[0], r[2]) - surf(l[0], l[2]);
  }
  const sd = hi >= 0 ? 0.6 : -0.6;
  let last: V3 | null = null;
  for (let k = a; k <= b + 14; k += 15) {
    const kk = Math.min(b, k);
    const base = P(R, kk, 0, sd);
    base[1] = Math.max(surf(base[0], base[2]), R.walk[kk] - 0.2);
    const top: V3 = [base[0], base[1] + 0.8, base[2]];
    g.bar([base[0], base[1] - 0.05, base[2]], top, 0.02, STEEL_D);
    g.box(top, [1, 0, 0], [0, 1, 0], 0.035, 0.035, 0.035, RUST);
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

const WATER = C(88, 140, 138), WATER_DEEP = C(64, 110, 120), RAPID = C(206, 220, 222);

/** プレイヤーの近くの川を水面の帯にする。冬は雪に埋もれた沢を描かない */
export function buildRivers(t: Terrain, px: number, pz: number, R: number, inNear: (x: number, z: number, m?: number) => boolean, surf: (x: number, z: number) => number) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const wet = (x: number, z: number) => (t.flags[clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1)] & F.WATER) !== 0;
  const snowAt = (x: number, z: number) => t.snow[clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1)];
  const c = new THREE.Color();
  for (const line of t.rivers) {
    let strip: { x: number; z: number; w: number; y: number; dx: number; dz: number; g: number }[] = [];
    const flush = () => {
      if (strip.length >= 2) {
        const b = pos.length / 3;
        for (let i = 0; i < strip.length; i++) {
          const p = strip[i];
          const rapid = clamp((p.g - 0.12) / 0.25, 0, 1) * 0.6;
          for (const sd of [-1, 0, 1]) {
            const w = p.w / 2 * sd;
            pos.push(p.x - p.dz * w, p.y + (sd === 0 ? -0.04 : 0), p.z + p.dx * w);
            c.copy(sd === 0 ? WATER_DEEP : WATER).lerp(RAPID, rapid * (0.45 + 0.4 * hash2(Math.round(p.x), Math.round(p.z) + sd, 9)));
            col.push(c.r, c.g, c.b);
          }
          if (i > 0) {
            const k0 = b + (i - 1) * 3, k1 = b + i * 3;
            idx.push(k0, k1, k0 + 1, k0 + 1, k1, k1 + 1, k0 + 1, k1 + 1, k0 + 2, k0 + 2, k1 + 1, k1 + 2);
          }
        }
      }
      strip = [];
    };
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i], [bx, bz] = line[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.1) continue;
      const dx = (bx - ax) / L, dz = (bz - az) / L;
      const n = Math.max(1, Math.ceil(L / 4));
      for (let k = 0; k < n; k++) {
        const x = ax + (bx - ax) * (k / n), z = az + (bz - az) * (k / n);
        if (Math.hypot(x - px, z - pz) > R || !inNear(x, z, 4)) { flush(); continue; }
        // 川幅：水面の印が続く長さ。なければ沢（1.2〜2 m）
        let w = 0;
        for (let o = -15; o <= 15; o += 1.5) if (wet(x - dz * o, z + dx * o)) w += 1.5;
        if (w < 3 && snowAt(x, z) > 0.3) { flush(); continue; }
        w = w >= 3 ? Math.min(w, 30) : 1.2 + 0.8 * hash2(Math.round(x / 50), Math.round(z / 50), 2);
        const y = surf(x, z) + 0.1;
        const prev = strip[strip.length - 1];
        const g = prev ? Math.abs(y - prev.y) / Math.max(1, Math.hypot(x - prev.x, z - prev.z)) : 0;
        strip.push({ x, z, w, y, dx, dz, g });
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

export function buildBench(g: GeoBuf, x: number, y: number, z: number, yaw: number) {
  const ax: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const fw: V3 = [Math.sin(yaw), 0, Math.cos(yaw)];
  // 座面（板 2 枚）と脚
  for (const o of [-0.1, 0.1]) g.box([x + fw[0] * o, y + 0.43, z + fw[2] * o], ax, [0, 1, 0], 0.9, 0.025, 0.09, WOOD_OLD);
  for (const o of [-0.75, 0.75]) g.box([x + ax[0] * o, y + 0.2, z + ax[2] * o], fw, [0, 1, 0], 0.18, 0.22, 0.04, WOOD_D);
}

const PAD = C(150, 148, 142), PAD_W = C(236, 236, 232), PAD_Y = C(232, 200, 60), STONE = C(128, 122, 114);

/** 急な斜面のヘリポート：鉄骨の脚と梁の上に、四角い鉄の床 */
function helipadDeck(g: GeoBuf, x: number, z: number, surf: (x: number, z: number) => number) {
  const H = 7.2;
  let y = -Infinity;
  for (const [ox, oz] of [[0, 0], [H, H], [-H, H], [H, -H], [-H, -H], [H, 0], [-H, 0], [0, H], [0, -H]]) y = Math.max(y, surf(x + ox, z + oz));
  y += 0.6;
  // 床（鉄の格子）と縁
  g.box([x, y - 0.12, z], [1, 0, 0], [0, 1, 0], H, 0.12, H, PAD, 0.9);
  for (const s of [-1, 1]) {
    g.box([x + s * H, y - 0.25, z], [0, 0, 1], [0, 1, 0], H, 0.2, 0.1, STEEL_D);
    g.box([x, y - 0.25, z + s * H], [1, 0, 0], [0, 1, 0], H, 0.2, 0.1, STEEL_D);
  }
  // 脚：3.6 m ごと。地面まで伸ばし、筋かいを入れる
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const px = x + i * 3.6, pz = z + j * 3.6, gy = surf(px, pz) - 0.3;
    if (y - gy < 0.4) continue;
    g.bar([px, gy, pz], [px, y - 0.3, pz], 0.09, STEEL_D);
    if (i < 2 && y - gy > 1.5) g.bar([px, gy + 0.3, pz], [px + 3.6, y - 0.4, pz], 0.035, STEEL);
    if (j < 2 && y - gy > 1.5) g.bar([px, gy + 0.3, pz], [px, y - 0.4, pz + 3.6], 0.035, STEEL);
  }
  for (let i = -2; i <= 2; i++) {
    g.box([x + i * 3.6, y - 0.38, z], [0, 0, 1], [0, 1, 0], H, 0.12, 0.08, STEEL_D);
    g.box([x, y - 0.38, z + i * 3.6], [1, 0, 0], [0, 1, 0], H, 0.12, 0.08, STEEL_D);
  }
  // 白い円の代わりに四角の縁取りと H
  for (const s of [-1, 1]) {
    g.box([x + s * (H - 0.5), y + 0.01, z], [0, 0, 1], [0, 1, 0], H - 0.5, 0.02, 0.15, PAD_W);
    g.box([x, y + 0.01, z + s * (H - 0.5)], [1, 0, 0], [0, 1, 0], H - 0.5, 0.02, 0.15, PAD_W);
  }
  g.box([x - 1.2, y + 0.02, z], [0, 0, 1], [0, 1, 0], 1.8, 0.02, 0.25, PAD_W);
  g.box([x + 1.2, y + 0.02, z], [0, 0, 1], [0, 1, 0], 1.8, 0.02, 0.25, PAD_W);
  g.box([x, y + 0.02, z], [1, 0, 0], [0, 1, 0], 1.2, 0.02, 0.22, PAD_W);
  const wx = x + H + 1.2, wz = z + 2, wy = surf(wx, wz);
  g.bar([wx, wy - 0.2, wz], [wx, wy + 4, wz], 0.04, STEEL);
  g.bar([wx, wy + 3.9, wz], [wx + 1.2, wy + 3.7, wz + 0.3], 0.12, PAD_Y, [0, 1, 0], 0.8);
  return y;
}

/** ヘリポート：砂利をならした丸い場所に白い円と H（急な斜面では鉄骨の台） */
export function buildHelipad(g: GeoBuf, x: number, z: number, surf: (x: number, z: number) => number, deck = false) {
  if (deck) return helipadDeck(g, x, z, surf);
  const y0 = surf(x, z);
  let y = y0;
  for (let a = 0; a < 6; a++) y = Math.max(y, surf(x + Math.cos(a) * 6, z + Math.sin(a) * 6));
  y += 0.05;
  // 平らな台（周りの地面より少し高い）
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const p: V3 = [x + Math.cos(a) * 4.2, y - 0.25, z + Math.sin(a) * 4.2];
    g.box(p, [-Math.sin(a), 0, Math.cos(a)], [0, 1, 0], 1.9, 0.3, 4.2, PAD);
    const p2: V3 = [x + Math.cos(a) * 7, y - 0.25, z + Math.sin(a) * 7];
    g.box(p2, [-Math.sin(a), 0, Math.cos(a)], [0, 1, 0], 1.5, 0.3, 1.1, PAD);
    // 石積みの土台（斜面でも台が浮かないように）
    const w: V3 = [x + Math.cos(a) * 7.6, 0, z + Math.sin(a) * 7.6];
    const gy = Math.min(surf(w[0], w[2]), surf(x + Math.cos(a) * 6.5, z + Math.sin(a) * 6.5));
    if (y - gy > 0.15) { w[1] = (y + gy) / 2 - 0.3; g.box(w, [-Math.sin(a), 0, Math.cos(a)], [0, 1, 0], 1.6, (y - gy) / 2 + 0.3, 0.5, STONE, 0.85 + 0.2 * hash2(i, 3, 4)); }
    const r: V3 = [x + Math.cos(a) * 6.3, y + 0.03, z + Math.sin(a) * 6.3];
    g.box(r, [-Math.sin(a), 0, Math.cos(a)], [0, 1, 0], 1.25, 0.02, 0.18, PAD_W);
  }
  // H
  g.box([x - 1.2, y + 0.04, z], [0, 0, 1], [0, 1, 0], 1.8, 0.02, 0.25, PAD_W);
  g.box([x + 1.2, y + 0.04, z], [0, 0, 1], [0, 1, 0], 1.8, 0.02, 0.25, PAD_W);
  g.box([x, y + 0.04, z], [1, 0, 0], [0, 1, 0], 1.2, 0.02, 0.22, PAD_W);
  // 風向きの吹き流しの柱
  const wx = x + 8.5, wz = z + 2;
  const wy = surf(wx, wz);
  g.bar([wx, wy - 0.2, wz], [wx, wy + 4, wz], 0.04, STEEL);
  g.bar([wx, wy + 3.9, wz], [wx + 1.2, wy + 3.7, wz + 0.3], 0.12, PAD_Y, [0, 1, 0], 0.8);
  return y;
}
