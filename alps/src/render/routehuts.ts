// 2 つのルート（槍沢・大倉尾根）と谷川岳の小屋の形。壁の板の向き、屋根のふちの色、窓枠、ベランダ、デッキなどを小屋ごとに作り分ける。
// 形と色は山行記録の写真と空中写真を見て決めた（写真は使わない。看板の字の形・ロゴも写さない）。細かい寸法は推定。
// 座標は「正面から見た図」：u は右、v は手前、原点は建物のまん中。最後に建物の向きへ回す
import * as THREE from 'three';
import { goodsGeometry } from './hutgoods.ts';
import { heightAt, trailDistAt, type HutBox, type Terrain } from '../sim/terrain.ts';
import { ANNEX_SCAFFOLD, DAITENSO_LEAN, DAKESAWA, SESSHO, ROUTE_HUTS, SCAFFOLD_GAP, SEATS, horiFence, SEAT_GAP, frontSide, routeBld, seatKey } from '../sim/routehuts.ts';
import { hash2 } from '../sim/trees.ts';
import { openAt, outAt, ownerOf } from '../sim/hutopen.ts';
import { fujiBlock } from './fujihuts.ts';
import { takaoBlock } from './takaohuts.ts';
import { Parts, stairPlan, type HutBuild } from './huts.ts';
import { C, P0 } from './hutcolor.ts';
import type { BlockInfo } from '../sim/hutplace.ts';
import { deckGeometry } from './hutblock.ts';
import { Faces, beam } from './yarisanso.ts';
import type { Buf } from './landmarks.ts';

type P3 = [number, number, number];
export interface Rect { u0: number; u1: number; v0: number; v1: number }
type Side = 'F' | 'B' | 'L' | 'R';
type Mat = 'board' | 'log' | 'vboard' | 'plain' | 'tin' | 'cobble';
interface Skin { mat: Mat; col: THREE.Color; /** 角の見切り */ corner?: THREE.Color; /** 目地の濃さ */ k?: number; /** 横板の幅（m） */ bh?: number }
interface RoofDef { col: THREE.Color; /** 破風と軒のふち */ edge: THREE.Color; pitch: number; /** 棟の向き */ along: 'u' | 'v'; ov?: number; /** 寄棟：棟の端（L・R。along が u のとき、まん中の棟だけ） */ hip?: 'L' | 'R'; /** 棟の位置（棟に直角の向き。なければまん中） */ at?: number; /** 片流れ：低い側 */ shed?: Side; th?: number; seam?: number }

const GLASS = C(46, 56, 66), WHITE = C(232, 230, 222), STONE = C(134, 130, 122), WOOD = C(132, 100, 70), GREYWOOD = C(140, 128, 112), DARK = C(62, 46, 36), SILVER = C(190, 194, 198), BLACK = C(34, 34, 36), SNOWC = C(232, 236, 244);
/** 画面で鮮やかになりすぎるぶんを引いた色 */
const T = (r: number, g: number, b: number) => P0([r, g, b]);
const mul = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
const N: Record<Side, [number, number]> = { F: [0, 1], B: [0, -1], L: [-1, 0], R: [1, 0] };

/** 正面から見た図の座標で、小屋の部品を組み立てる道具 */
export class Carpenter {
  P = new Parts();
  W = new Faces();
  winter: boolean;
  /** 開いている日か、前に机や日よけを出しているか（sim/hutopen.ts） */
  open: boolean;
  out: boolean;
  /** 建物の箱：正面の幅の半分、奥行きの半分 */
  hu: number;
  hv: number;
  F: number;
  hb: HutBox;
  t: Terrain;
  front: [number, number];
  private th: number;
  constructor(hb: HutBox, t: Terrain, front: [number, number]) {
    this.hb = hb; this.t = t; this.front = front;
    this.th = Math.atan2(front[0], front[1]);
    this.hu = front[0] ? hb.hd : hb.hw; this.hv = front[0] ? hb.hw : hb.hd;
    this.F = hb.floor;
    this.winter = t.season.id === 'winter';
    this.open = openAt(t, ownerOf(hb)); this.out = outAt(t, ownerOf(hb));
  }
  /** 図の座標 → 建物の座標 */
  loc(u: number, v: number): [number, number] { const [a, b] = this.front; return [u * b + v * a, -u * a + v * b]; }
  world(u: number, v: number): [number, number] {
    const [x, z] = this.loc(u, v), cs = Math.cos(this.hb.rot), sn = Math.sin(this.hb.rot);
    return [this.hb.x + x * cs + z * sn, this.hb.z - x * sn + z * cs];
  }
  g(u: number, v: number) { return heightAt(this.t, ...this.world(u, v)); }
  td(u: number, v: number) { return trailDistAt(this.t, ...this.world(u, v)); }
  gMin(r: Rect, m = 0.3) {
    let lo = Infinity;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 6; j++) lo = Math.min(lo, this.g(r.u0 - m + ((r.u1 - r.u0 + 2 * m) * i) / 8, r.v0 - m + ((r.v1 - r.v0 + 2 * m) * j) / 6));
    return lo;
  }
  box(w: number, h: number, d: number, u: number, y: number, v: number, c: THREE.Color, glow = 0, rotY = 0) { this.P.box(w, h, d, u, y, v, c, glow, rotY); }
  bar(a: P3, b: P3, w: number, h: number, c: THREE.Color) { beam(this.P, a, b, w, h, c); }
  tube(u: number, v: number, y0: number, y1: number, r: number, c: THREE.Color, n = 8) { this.P.add(new THREE.CylinderGeometry(r, r, y1 - y0, n).translate(u, (y0 + y1) / 2, v), c); }

  // ---- 壁
  /** 面の上の点：s は面に沿った図の座標（F・B は u、L・R は v）、o は面からの出 */
  on(r: Rect, f: Side, s: number, y: number, o = 0): P3 { return f === 'F' ? [s, y, r.v1 + o] : f === 'B' ? [s, y, r.v0 - o] : f === 'L' ? [r.u0 - o, y, s] : [r.u1 + o, y, s]; }
  private span(r: Rect, f: Side): [number, number] { return f === 'F' || f === 'B' ? [r.u0, r.u1] : [r.v0, r.v1]; }
  quad(r: Rect, f: Side, s0: number, s1: number, y0: number, y1: number, o: number, c: THREE.Color, glow = 0) {
    if (s1 - s0 < 0.005 || y1 - y0 < 0.005) return;
    this.W.poly([this.on(r, f, s0, y0, o), this.on(r, f, s1, y0, o), this.on(r, f, s1, y1, o), this.on(r, f, s0, y1, o)], [N[f][0], 0, N[f][1]], c, glow);
  }
  /** 板壁。top(s) は壁の上の高さ（妻の三角も続けて張る） */
  face(r: Rect, f: Side, y0: number, top: (s: number) => number, k: Skin, bend: number[] = []) {
    const [a, b] = this.span(r, f), n: P3 = [N[f][0], 0, N[f][1]], dk = mul(k.col, k.k ?? 0.86);
    const knots = [a, ...bend.filter((q) => q > a + 0.01 && q < b - 0.01), b];
    if (k.mat === 'board' || k.mat === 'log' || k.mat === 'cobble') {
      const bh = k.bh ?? (k.mat === 'log' ? 0.24 : k.mat === 'cobble' ? 0.36 : 0.2), hi = Math.max(...knots.map(top));
      // 高さ y で壁がある範囲（上がすぼまる形だけ）
      const at = (y: number): [number, number] | null => {
        let l = Infinity, h = -Infinity;
        for (let i = 1; i < knots.length; i++) {
          const p = knots[i - 1], q = knots[i], tp = top(p), tq = top(q);
          if (Math.max(tp, tq) < y - 1e-6) continue;
          const c = tp === tq ? 0 : (y - tp) / (tq - tp);
          l = Math.min(l, tp >= y - 1e-6 ? p : p + (q - p) * c); h = Math.max(h, tq >= y - 1e-6 ? q : p + (q - p) * c);
        }
        return h > l ? [l, h] : null;
      };
      const rows = Math.max(1, Math.ceil((hi - y0) / bh));
      for (let i = 0; i < rows; i++) {
        const ya = y0 + i * bh, yb = Math.min(hi, ya + bh), A = at(ya + 1e-4), B = at(yb - 1e-4) ?? A;
        if (!A || !B) continue;
        const put = (y1: number, y2: number, A1: [number, number], B1: [number, number], c: THREE.Color) => this.W.poly([this.on(r, f, A1[0], y1), this.on(r, f, A1[1], y1), this.on(r, f, B1[1], y2), this.on(r, f, B1[0], y2)], n, c);
        if (k.mat === 'cobble') {
          // 丸石：1 個ずつ明るさを変える
          const m = Math.max(1, Math.round((A[1] - A[0]) / 0.46)), o = (i & 1) * 0.5;
          for (let j = -1; j <= m; j++) {
            const p = Math.max(A[0], A[0] + ((A[1] - A[0]) * (j + o)) / m), q = Math.min(A[1], A[0] + ((A[1] - A[0]) * (j + 1 + o)) / m);
            if (q - p < 0.03) continue;
            const c = mul(k.col, 0.74 + 0.44 * hash2(j * 7 + i * 31, Math.round(r.u0 * 3 + r.v1 * 5) + f.charCodeAt(0), 41));
            this.quad(r, f, p, q, ya, yb, 0, mul(k.col, 0.5));
            this.quad(r, f, p + 0.035, q - 0.035, ya + 0.03, yb - 0.03, 0.02, c);
          }
          continue;
        }
        const s = 0.94 + 0.12 * hash2(i, Math.round(r.u0 * 7 + r.v1 * 3) + f.charCodeAt(0), 43), c = mul(k.col, s);
        if (k.mat === 'log') {
          // 丸太風：上が明るく、下が影
          const ym = ya + (yb - ya) * 0.35, mid: [number, number] = [A[0] + (B[0] - A[0]) * 0.35, A[1] + (B[1] - A[1]) * 0.35];
          put(ya, ym, A, mid, mul(c, 0.72)); put(ym, yb, mid, B, mul(c, 1.08));
        } else { const g = Math.min(0.03, (yb - ya) * 0.3), fr = g / (yb - ya), mid: [number, number] = [A[0] + (B[0] - A[0]) * fr, A[1] + (B[1] - A[1]) * fr]; put(ya, ya + g, A, mid, mul(c, 0.62 + 0.3 * (k.k ?? 0.86) * 0.5)); put(ya + g, yb, mid, B, c); }
      }
    } else {
      const step = k.mat === 'plain' ? 99 : k.mat === 'tin' ? 0.26 : 0.3;
      let cnt = 0;
      for (let i = 1; i < knots.length; i++) {
        const p = knots[i - 1], q = knots[i], m = Math.max(1, Math.round((q - p) / step));
        for (let j = 0; j < m; j++, cnt++) {
          const s0 = p + ((q - p) * j) / m, s1 = p + ((q - p) * (j + 1)) / m, e = 0.001;
          this.W.poly([this.on(r, f, s0, y0), this.on(r, f, s1, y0), this.on(r, f, s1, top(s1 - e)), this.on(r, f, s0, top(s0 + e))], n, k.mat === 'plain' ? k.col : mul(cnt % 2 ? dk : k.col, 0.95 + 0.1 * hash2(cnt, 3, 44)));
        }
      }
    }
  }
  /** 棟を 1 つ：四方の壁と屋根。y0 は床、eave は軒の高さ（床から） */
  mass(r: Rect, y0: number, eave: number, k: Skin, roof: RoofDef, skip: Side[] = []) {
    const E = y0 + eave, cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2, along = roof.along;
    let tops: Record<Side, (s: number) => number>, bend: Partial<Record<Side, number[]>> = {};
    const flat = () => E;
    if (roof.shed) {
      const s = roof.shed, len = s === 'F' || s === 'B' ? r.v1 - r.v0 : r.u1 - r.u0, H = E + len * roof.pitch;
      const lin = (p: number, lo: number, hi: number) => (lo < hi ? E + (p - lo) * roof.pitch : E + (lo - p) * roof.pitch);
      tops = { F: s === 'F' ? flat : s === 'B' ? () => H : s === 'L' ? (p) => lin(p, r.u0, r.u1) : (p) => lin(p, r.u1, r.u0), B: flat, L: flat, R: flat };
      tops.B = s === 'B' ? flat : s === 'F' ? () => H : tops.F;
      tops.L = s === 'L' ? flat : s === 'R' ? () => H : s === 'F' ? (p) => lin(p, r.v1, r.v0) : (p) => lin(p, r.v0, r.v1);
      tops.R = s === 'R' ? flat : s === 'L' ? () => H : tops.L;
    } else {
      // 切妻：棟が片寄っていてもよい（軒の高さは手前・右の側に合わせ、短い側は同じ傾きで軒が高くなる）
      const [a, b, m] = along === 'u' ? [r.v0, r.v1, roof.at ?? cv] : [r.u0, r.u1, roof.at ?? cu], R = E + Math.max(b - m, m - a) * roof.pitch, tent = (p: number) => R - Math.abs(p - m) * roof.pitch;
      if (along === 'u') { tops = { F: () => tent(b), B: () => tent(a), L: roof.hip === 'L' ? flat : tent, R: roof.hip === 'R' ? flat : tent }; bend = { L: [m], R: [m] }; } else { tops = { L: () => tent(a), R: () => tent(b), F: tent, B: tent }; bend = { F: [m], B: [m] }; }
    }
    for (const f of ['F', 'B', 'L', 'R'] as Side[]) if (!skip.includes(f)) this.face(r, f, y0, tops[f], k, bend[f]);
    if (k.corner) for (const [u, v] of [[r.u0, r.v0], [r.u0, r.v1], [r.u1, r.v0], [r.u1, r.v1]]) { const y1 = Math.min(tops.F(u), tops.L(v)); this.box(0.14, y1 - y0, 0.14, u, (y0 + y1) / 2, v, k.corner); }
    this.roof(r, E, roof);
    return tops;
  }
  /** 屋根の板：軒の 2 点 a・b と、棟の 2 点 c・d（a の上が d）。ふちに色の板を回す */
  slab(a: P3, b: P3, c: P3, d: P3, R: RoofDef, edges: [boolean, boolean, boolean, boolean] = [true, true, true, true]) {
    const col = this.winter ? SNOWC : R.col, th = R.th ?? 0.14, L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(L / (R.seam ?? 0.45)));
    const mix = (p: P3, q: P3, k: number): P3 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
    for (let i = 0; i < n; i++) {
      const k0 = i / n, k1 = (i + 1) / n, ks = Math.min(k1, k0 + 0.05 / Math.max(L / n, 0.1) / n);
      if (!this.winter) this.W.poly([mix(a, b, k0), mix(a, b, ks), mix(d, c, ks), mix(d, c, k0)], [0, 1, 0], mul(col, 0.76));
      this.W.poly([mix(a, b, this.winter ? k0 : ks), mix(a, b, k1), mix(d, c, k1), mix(d, c, this.winter ? k0 : ks)], [0, 1, 0], mul(col, 0.96 + 0.08 * hash2(i, Math.round(a[0] * 3), 23)));
    }
    const dn = (p: P3): P3 => [p[0], p[1] - th, p[2]], m: P3 = [(a[0] + b[0] + c[0] + d[0]) / 4, 0, (a[2] + b[2] + c[2] + d[2]) / 4];
    this.W.poly([dn(a), dn(b), dn(c), dn(d)], [0, -1, 0], mul(R.edge, 0.62));
    [[a, b], [b, c], [c, d], [d, a]].forEach(([p, q], i) => { if (edges[i]) this.W.poly([p, q, [q[0], q[1] - th - 0.08, q[2]], [p[0], p[1] - th - 0.08, p[2]]], [(p[0] + q[0]) / 2 - m[0], 0, (p[2] + q[2]) / 2 - m[2]], R.edge); });
  }
  roof(r: Rect, E: number, R: RoofDef) {
    const o = R.ov ?? 0.5, p = R.pitch, up = 0.12, th = R.th ?? 0.14;
    if (R.shed) {
      const s = R.shed, d = o * p, H = (s === 'F' || s === 'B' ? r.v1 - r.v0 : r.u1 - r.u0) * p, lo = E - d + up + th * 0.4, hi = E + H + d + up + th * 0.4;
      const u0 = r.u0 - o, u1 = r.u1 + o, v0 = r.v0 - o, v1 = r.v1 + o;
      if (s === 'F') this.slab([u0, lo, v1], [u1, lo, v1], [u1, hi, v0], [u0, hi, v0], R);
      else if (s === 'B') this.slab([u0, lo, v0], [u1, lo, v0], [u1, hi, v1], [u0, hi, v1], R);
      else if (s === 'L') this.slab([u0, lo, v0], [u0, lo, v1], [u1, hi, v1], [u1, hi, v0], R);
      else this.slab([u1, lo, v0], [u1, lo, v1], [u0, hi, v1], [u0, hi, v0], R);
      return;
    }
    const ridge = (m: number, a: number, b: number) => E + Math.max(b - m, m - a) * p + up + th * 0.4;
    const cap = this.winter ? SNOWC : mul(R.col, 0.8);
    if (R.along === 'u') {
      const m = R.at ?? (r.v0 + r.v1) / 2, Y = ridge(m, r.v0, r.v1), u0 = r.u0 - o, u1 = r.u1 + o, H = r.v1 + o - m, L = R.hip === 'L', Q = R.hip === 'R', a = L ? u0 + H : u0, b = Q ? u1 - H : u1;
      this.slab([u0, Y - (r.v1 + o - m) * p, r.v1 + o], [u1, Y - (r.v1 + o - m) * p, r.v1 + o], [b, Y, m], [a, Y, m], R, [true, !Q, false, !L]);
      this.slab([u0, Y - (m - r.v0 + o) * p, r.v0 - o], [u1, Y - (m - r.v0 + o) * p, r.v0 - o], [b, Y, m], [a, Y, m], R, [true, !Q, false, !L]);
      if (R.hip) { const e = L ? u0 : u1, k = L ? a : b; this.slab([e, Y - H * p, r.v1 + o], [e, Y - H * p, r.v0 - o], [k, Y, m], [k, Y, m], R, [true, false, false, false]); }
      this.box(b - a, 0.08, 0.26, (a + b) / 2, Y + 0.03, m, cap);
    } else {
      const m = R.at ?? (r.u0 + r.u1) / 2, Y = ridge(m, r.u0, r.u1), v0 = r.v0 - o, v1 = r.v1 + o;
      this.slab([r.u1 + o, Y - (r.u1 + o - m) * p, v0], [r.u1 + o, Y - (r.u1 + o - m) * p, v1], [m, Y, v1], [m, Y, v0], R, [true, true, false, true]);
      this.slab([r.u0 - o, Y - (m - r.u0 + o) * p, v0], [r.u0 - o, Y - (m - r.u0 + o) * p, v1], [m, Y, v1], [m, Y, v0], R, [true, true, false, true]);
      this.box(0.26, 0.08, v1 - v0, m, Y + 0.03, (v0 + v1) / 2, cap);
    }
  }

  // ---- 窓・戸
  /** 引き違いの窓。s・y はまん中 */
  win(r: Rect, f: Side, s: number, y: number, w: number, h: number, frame: THREE.Color, panes = 2, glow = 1) {
    const q = this.on(r, f, s, y, 0.6);
    if (this.g(q[0], q[2]) > y - h / 2) return;
    this.quad(r, f, s - w / 2 - 0.07, s + w / 2 + 0.07, y - h / 2 - 0.07, y + h / 2 + 0.07, 0.03, frame);
    const pw = w / panes;
    for (let i = 0; i < panes; i++) this.quad(r, f, s - w / 2 + i * pw + 0.03, s - w / 2 + (i + 1) * pw - 0.03, y - h / 2 + 0.02, y + h / 2 - 0.02, 0.045, GLASS, glow);
  }
  /** 等間隔の窓 */
  wins(r: Rect, f: Side, y: number, n: number, w: number, h: number, frame: THREE.Color, panes = 2, s0?: number, s1?: number) {
    const [a, b] = this.span(r, f), p = s0 ?? a, q = s1 ?? b;
    for (let i = 0; i < n; i++) this.win(r, f, p + ((q - p) * (i + 0.5)) / n, y, w, h, frame, panes);
  }
  door(r: Rect, f: Side, s: number, y0: number, w: number, h: number, frame: THREE.Color, leaf: THREE.Color, panes = 2, glass = 0.55) {
    this.quad(r, f, s - w / 2 - 0.1, s + w / 2 + 0.1, y0, y0 + h + 0.1, 0.03, frame);
    const pw = w / panes;
    for (let i = 0; i < panes; i++) {
      const p = s - w / 2 + i * pw + 0.03, q = p + pw - 0.06;
      this.quad(r, f, p, q, y0 + 0.02, y0 + h, 0.045, leaf);
      if (glass) this.quad(r, f, p + 0.08, q - 0.08, y0 + h * (1 - glass), y0 + h - 0.1, 0.06, GLASS, 1);
    }
  }

  // ---- 足もと
  /** 石積みの土台：地面まで */
  stone(r: Rect, top: number, m = 0.15, col = STONE) {
    const q: Rect = { u0: r.u0 - m, u1: r.u1 + m, v0: r.v0 - m, v1: r.v1 + m }, lo = this.gMin(q, 0.2) - 0.7;
    if (top - lo < 0.1) return;
    for (const f of ['F', 'B', 'L', 'R'] as Side[]) this.face(q, f, lo, () => top, { mat: 'cobble', col });
    this.W.poly([[q.u0, top, q.v0], [q.u1, top, q.v0], [q.u1, top, q.v1], [q.u0, top, q.v1]], [0, 1, 0], mul(col, 0.95));
  }
  /** 戸の前から地面までの石段 */
  steps(s: number, v1: number, y: number, col = STONE, wide = 1.6) {
    const half = v1;
    for (const st of stairPlan(1, half * 2, 0, 0, y, (a, b) => this.g(s + b, a), (a, b) => this.td(s + b, a))) this.box(st.sz * (wide / 1.4), st.top - st.bot, st.sx, s + st.z, (st.top + st.bot) / 2, st.x, mul(col, 0.92));
  }
  /** 板のデッキ：低い側は石積み（stone）か柱、ふちに手すり。gap は手すりを切る所 */
  deck(r: Rect, y: number, o: { stone?: boolean; rail?: Side[]; gap?: [Side, number, number][]; col?: THREE.Color; post?: THREE.Color; h?: number; across?: boolean } = {}) {
    const col = o.col ?? GREYWOOD, post = o.post ?? mul(WOOD, 0.8), n = Math.max(2, Math.round((o.across ? r.v1 - r.v0 : r.v1 - r.v0) / 0.2));
    for (let i = 0; i < n; i++) { const a = r.v0 + ((r.v1 - r.v0) * i) / n, b = r.v0 + ((r.v1 - r.v0) * (i + 1)) / n; this.box(r.u1 - r.u0, 0.07, b - a - 0.015, (r.u0 + r.u1) / 2, y - 0.035, (a + b) / 2, mul(this.winter ? SNOWC : col, 0.86 + 0.24 * hash2(i, Math.round(r.u0 * 5), 52))); }
    this.box(r.u1 - r.u0 + 0.06, 0.2, r.v1 - r.v0 + 0.06, (r.u0 + r.u1) / 2, y - 0.18, (r.v0 + r.v1) / 2, mul(post, 0.8));
    if (o.stone) this.stone(r, y - 0.28, 0.02);
    else for (const f of ['F', 'L', 'R'] as Side[]) { const [a, b] = this.span(r, f), k = Math.max(1, Math.round((b - a) / 1.8)); for (let i = 0; i <= k; i++) { const q = this.on(r, f, a + ((b - a) * i) / k, 0, -0.08), gy = this.g(q[0], q[2]); if (y - gy > 0.25) this.box(0.12, y - 0.2 - gy + 0.3, 0.12, q[0], (y - 0.2 + gy - 0.3) / 2, q[2], post); } }
    const H = o.h ?? 0.95;
    for (const f of o.rail ?? []) {
      const [a, b] = this.span(r, f), k = Math.max(1, Math.round((b - a) / 1.5)), open = (p: number, q: number) => (o.gap ?? []).some(([g, s0, s1]) => g === f && (p + q) / 2 > s0 && (p + q) / 2 < s1);
      for (let i = 0; i <= k; i++) { const s = a + ((b - a) * i) / k, p = this.on(r, f, s, y, -0.06); this.box(0.09, H, 0.09, p[0], y + H / 2, p[2], post); if (i === k) break; const s1 = a + ((b - a) * (i + 1)) / k; if (open(s, s1)) continue; for (const h of [H, H * 0.62, H * 0.3]) this.bar(this.on(r, f, s, y + h, -0.06), this.on(r, f, s1, y + h, -0.06), 0.05, h === H ? 0.09 : 0.07, post); }
    }
  }
  /** 机と両わきのベンチ。a は机の長い向き（図の u からの角度） */
  table(u: number, v: number, a: number, col: THREE.Color, len = 1.7, y?: number) {
    if (!this.out) return;
    const Y = y ?? this.g(u, v), c = Math.cos(a), s = Math.sin(a), at = (p: number, q: number): [number, number] => [u + p * c + q * s, v - p * s + q * c];
    const put = (w: number, h: number, d: number, p: number, dy: number, q: number, k = 1) => { const [x, z] = at(p, q); this.box(w, h, d, x, Y + dy, z, mul(col, k), 0, a); };
    put(len, 0.06, 0.74, 0, 0.71, 0, 1.04);
    for (const e of [-1, 1]) { put(0.09, 0.7, 0.6, e * (len / 2 - 0.25), 0.34, 0, 0.8); put(len, 0.05, 0.26, 0, 0.42, e * 0.66); for (const p of [-1, 1]) put(0.08, 0.42, 0.22, p * (len / 2 - 0.25), 0.2, e * 0.66, 0.8); }
  }
  bench(u: number, v: number, a: number, col: THREE.Color, len = 1.7, y?: number) {
    if (!this.open) return;
    const Y = y ?? this.g(u, v), c = Math.cos(a), s = Math.sin(a);
    this.box(len, 0.07, 0.34, u, Y + 0.42, v, this.winter ? SNOWC : col, 0, a);
    for (const e of [-1, 1]) this.box(0.1, 0.42, 0.28, u + e * (len / 2 - 0.22) * c, Y + 0.2, v - e * (len / 2 - 0.22) * s, mul(col, 0.78), 0, a);
  }
  /** 巻き枠の丸い机と、折りたたみのいす 3 つ */
  round(u: number, v: number, a: number, col: THREE.Color, len = 1.1, y?: number) {
    if (!this.out) return;
    const Y = y ?? this.g(u, v);
    const disc = (r: number, y0: number, h: number, c: THREE.Color) => this.P.add(new THREE.CylinderGeometry(r, r, h, 18).translate(u, Y + y0, v), c);
    disc(len / 2, 0.7, 0.06, mul(col, 1.06)); disc(len * 0.2, 0.37, 0.62, mul(col, 0.8)); disc(len * 0.42, 0.04, 0.06, mul(col, 0.9));
    for (let i = 0; i < 3; i++) {
      const b = a + (i * Math.PI * 2) / 3, c = Math.cos(b), s = Math.sin(b), d = len / 2 + 0.42, at = (p: number, q: number): [number, number] => [u + p * s + q * c, v + p * c - q * s];
      const put = (w: number, h: number, l: number, p: number, dy: number, q: number, k: number) => { const [x, z] = at(p, q); this.box(w, h, l, x, Y + dy, z, mul(col, k), 0, b); };
      put(0.42, 0.04, 0.4, d, 0.42, 0, 0.96); put(0.42, 0.34, 0.04, d + 0.2, 0.7, 0, 0.9);
      for (const p of [-0.18, 0.18]) for (const q of [-0.19, 0.19]) put(0.04, 0.42, 0.04, d + p, 0.21, q, 0.72);
    }
  }
  /** 小屋の前の机とベンチ（場所は sim/routehuts.ts の SEATS。通れない所と同じ表） */
  seats(col: THREE.Color, y?: number) {
    for (const q of SEATS[seatKey(this.hb)](this.hu, this.hv)) if (this.td(q.u, q.v) > SEAT_GAP) this[q.kind](q.u, q.v, q.a, col, q.len, q.y === undefined ? y : this.F + q.y);
  }
  /** ストーブの煙突（笠つき） */
  flue(u: number, v: number, y0: number, y1: number, col = SILVER, r = 0.1) { this.tube(u, v, y0, y1, r, col); this.P.add(new THREE.ConeGeometry(r * 2.2, r * 1.6, 8).translate(u, y1 + r * 1.6, v), mul(col, 0.92)); }
  /** 名前の板（字は別の面に描く） */
  sign(r: Rect, f: Side, s: number, y: number, w: number, h: number, wood = false): HutBuild['board'] {
    this.quad(r, f, s - w / 2 - 0.06, s + w / 2 + 0.06, y - h / 2 - 0.05, y + h / 2 + 0.05, 0.1, wood ? mul(WOOD, 0.6) : C(40, 30, 24));
    const p = this.on(r, f, s, y, 0.13), [x, z] = this.loc(p[0], p[2]);
    return { x, y, z, ry: this.th + Math.atan2(N[f][0], N[f][1]), w, h, wood };
  }
  done(board?: HutBuild['board']): HutBuild {
    this.W.flush(this.P);
    const geo = this.P.merge()!;
    geo.rotateY(this.th);
    return { geo, board };
  }
}

type Draw = (K: Carpenter) => HutBuild['board'] | undefined;
const DRAW: Record<string, Draw> = {
  // 花立山荘：白い横板の壁、青い屋根（2025 年 7 月の記録と空中写真）、朱色の屋根のふち、黒い窓。正面（南）は広い切妻の平屋、右奥に 2 階。銀の煙突、前は砂利の広場、手前に丸太の段
  花立山荘(K) {
    const { F, hu, hv } = K, VER = T(222, 92, 58), wall: Skin = { mat: 'board', col: C(226, 226, 220), corner: C(214, 214, 208), k: 0.92 }, roofC = C(74, 122, 180);
    const front: Rect = { u0: -hu, u1: hu, v0: -0.6, v1: hv }, back: Rect = { u0: 0.2, u1: hu, v0: -hv, v1: -0.6 }, low: Rect = { u0: -hu, u1: 0.2, v0: -hv, v1: -0.6 };
    K.stone({ u0: -hu, u1: hu, v0: -hv, v1: hv }, F);
    const R: RoofDef = { col: roofC, edge: VER, pitch: 0.27, along: 'v', ov: 0.55, th: 0.16 };
    K.mass(back, F, 5.3, wall, { ...R, along: 'u', pitch: 0.3 });
    K.mass(low, F, 2.5, wall, { ...R, shed: 'L', pitch: 0.12, ov: 0.3 }, ['F', 'R']);
    K.mass(front, F, 2.55, wall, R);
    // 正面：黒い窓と、まん中の引き戸
    K.door(front, 'F', 0.4, F, 1.8, 2.05, BLACK, C(66, 60, 56), 2, 0.6);
    K.win(front, 'F', -3.6, F + 1.45, 2.6, 1.15, BLACK, 3); K.win(front, 'F', 3.5, F + 1.45, 2.2, 1.15, BLACK, 3);
    K.win(front, 'F', 0.2, F + 3.05, 1.5, 0.5, BLACK, 2);
    for (const f of ['L', 'R'] as Side[]) K.wins(front, f, F + 1.5, 2, 1.5, 1, BLACK);
    K.wins(back, 'R', F + 4.2, 2, 1.5, 1, BLACK); K.wins(back, 'R', F + 1.5, 2, 1.4, 0.9, BLACK); K.wins(back, 'F', F + 4.55, 2, 1.3, 0.7, BLACK); K.wins(back, 'B', F + 4.2, 2, 1.3, 0.9, BLACK);
    K.steps(0.4, hv, F, STONE, 2.2);
    K.flue(-2.6, 2.4, F + 2.6, F + 5.4, SILVER, 0.12);
    // 広場のベンチ 4 台
    K.seats(C(150, 118, 86));
    // 広場の手前の丸太の段（杭で留める）
    for (const [i, v] of [15.1, 15.9, 16.7].entries()) {
      const u0 = -0.6 - i * 0.2, u1 = 3.4 - i * 0.2, y = (u: number) => K.g(u, v - 0.1) + 0.05;
      K.bar([u0, y(u0), v], [u1, y(u1), v], 0.17, 0.17, mul(WOOD, 0.9));
      for (const u of [u0 + 0.3, (u0 + u1) / 2, u1 - 0.3]) K.box(0.08, 0.6, 0.08, u, y(u) - 0.1, v + 0.13, mul(WOOD, 0.7));
    }
    return K.sign(front, 'F', 0.4, F + 2.45, 2.6, 0.42);
  },
  // 尊仏山荘：明るい橙茶の幅の広い横板の 2 階建て。南の妻が正面で、煙突（同じ横板。render/tonodake.ts で描く）の真下が入口。東の軒を斜めの丸太が支える
  尊仏山荘(K) {
    const { F, hu, hv } = K, FR = C(70, 52, 42), body: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, OR = T(168, 104, 66);
    K.stone(body, F);
    K.mass(body, F, 5.15, { mat: 'board', col: OR, corner: mul(OR, 0.82), k: 0.88, bh: 0.3 }, { col: T(164, 88, 74), edge: C(74, 56, 48), pitch: 0.33, along: 'v', ov: 0.75, th: 0.18 });
    // 1 階：左に広い窓、煙突の下に奥へ引いた入口、右に小窓。2 階：左に横長の窓、右に床までの窓と小窓 2 つ
    K.win(body, 'F', -2.95, F + 1.3, 2.3, 1.3, FR, 3); K.door(body, 'F', -0.95, F, 1.05, 2.05, FR, C(34, 26, 22), 1, 0); K.win(body, 'F', 2.7, F + 1.5, 1.2, 0.8, FR, 2);
    K.win(body, 'F', -2.95, F + 4.05, 2.3, 1.25, FR, 3); K.win(body, 'F', 0.75, F + 3.85, 1.6, 2.1, FR, 2); K.win(body, 'F', 2.2, F + 4.75, 0.7, 0.4, FR, 1); K.win(body, 'F', 2.2, F + 3.55, 0.7, 0.4, FR, 1);
    K.slab([-1.65, F + 2.3, hv + 1.25], [1.5, F + 2.3, hv + 1.25], [1.5, F + 2.62, hv], [-1.65, F + 2.62, hv], { col: C(66, 58, 54), edge: C(50, 42, 38), pitch: 0.26, along: 'u', th: 0.1 });
    for (const f of ['L', 'R'] as Side[]) for (const y of [1.45, 4]) K.wins(body, f, F + y, f === 'L' && y < 2 ? 2 : 5, 1.3, 1, FR, 2, f === 'L' && y < 2 ? -hv : undefined, f === 'L' && y < 2 ? -0.6 : undefined);
    for (const y of [1.45, 4]) K.wins(body, 'B', F + y, 2, 1.3, 1, FR);
    K.steps(-0.95, hv, F, STONE, 1.6);
    for (const v of [5.6, 2.2, -2.4]) { const y = K.g(hu + 2.7, v); K.bar([hu + 0.5, F + 4.95, v], [hu + 2.7, y - 0.1, v], 0.13, 0.13, C(92, 72, 58)); }
    return undefined;
  },
  // 見晴茶屋：焦げ茶の丸太風の横板の 2 階建て、黒っぽい片流れに近い屋根。南東に木のデッキと手すり、足もとは石積み
  見晴茶屋(K) {
    const { F, hu, hv } = K, FR = C(54, 40, 32), body: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, wall: Skin = { mat: 'log', col: T(112, 86, 66), corner: T(78, 60, 48) };
    K.stone(body, F);
    K.mass(body, F, 4.75, wall, { col: C(74, 78, 80), edge: C(48, 42, 40), pitch: 0.26, along: 'u', at: -hv + 1.3, ov: 0.6 });
    // 1 階：デッキへ出る掃き出しの引き戸と窓。2 階：横に長い窓
    K.door(body, 'F', 0.6, F, 2.6, 2.05, FR, C(88, 66, 50), 4, 0.72); K.win(body, 'F', -3.6, F + 1.4, 2.4, 1.2, FR, 3); K.win(body, 'F', 4.4, F + 1.45, 1.7, 1, FR);
    K.wins(body, 'F', F + 4.0, 4, 2, 1.1, FR, 2); K.wins(body, 'L', F + 4.0, 2, 1.4, 0.9, FR); K.wins(body, 'R', F + 4.0, 2, 1.4, 0.9, FR); K.wins(body, 'R', F + 1.45, 1, 1.4, 0.9, FR); K.wins(body, 'B', F + 4.0, 3, 1.3, 0.9, FR);
    // 1 階と 2 階のさかいの、細い庇
    K.slab([-hu, F + 2.62, hv + 0.95], [hu, F + 2.62, hv + 0.95], [hu, F + 2.95, hv], [-hu, F + 2.95, hv], { col: C(80, 82, 84), edge: FR, pitch: 0.3, along: 'u', th: 0.07 });
    const q = ROUTE_HUTS['見晴茶屋'].yards[0], dk: Rect = { u0: q.v - q.hd - 2.4, u1: q.v + q.hd + 2.4, v0: hv, v1: hv + 3 };
    K.deck(dk, F - 0.1, { stone: true, rail: ['F', 'L', 'R'], gap: [['R', hv + 1.6, 99]], col: C(140, 116, 92), post: C(104, 78, 58) });
    // デッキの右の端から地面へ下りる段
    for (let i = 0; i < 4; i++) { const u = dk.u1 + 0.2 + i * 0.36, y = F - 0.1 - (i + 1) * 0.19, gy = K.g(u, dk.v1 - 0.7); if (y > gy + 0.02) K.box(0.38, y - gy + 0.3, 1.2, u, (y + gy - 0.3) / 2, dk.v1 - 0.75, mul(STONE, 0.9)); }
    K.seats(C(146, 112, 80));
    K.flue(3.6, -1.2, F + 5, F + 7.1, C(70, 70, 74));
    return K.sign(body, 'F', 0.6, F + 2.42, 2.4, 0.4, true);
  },
  // 駒止茶屋（2019 年 3 月の写真）：右が 2 階建て、左が平屋の物置。明るい緑の縦の波板トタン、左が高く右へゆるく下がる片流れの屋根
  駒止茶屋(K) {
    const { F, hu, hv } = K, FR = C(66, 48, 38), GREEN = C(136, 186, 136), IRON = C(82, 62, 50), split = -hu + 3.6;
    const body: Rect = { u0: split, u1: hu, v0: -hv, v1: hv }, store: Rect = { u0: -hu, u1: split, v0: -hv, v1: hv }, wall: Skin = { mat: 'tin', col: GREEN, corner: C(118, 162, 118), k: 0.9 };
    const R: RoofDef = { col: C(72, 72, 74), edge: C(62, 46, 38), pitch: 0.13, along: 'u', ov: 0.45, th: 0.12, shed: 'R' };
    K.stone({ u0: -hu, u1: hu, v0: -hv, v1: hv }, F);
    K.mass(store, F, 2.45, wall, { ...R, shed: 'L', pitch: 0.12, ov: 0.3 }, ['R']);
    K.mass(body, F, 4.8, wall, R);
    // 1 階：引き違いの窓 2 つ（こげ茶の枠）と、右の端の茶色のガラス戸。2 階：引き違いの窓 2 つ（銀の枠）
    K.win(body, 'F', -0.1, F + 1.45, 1.55, 1.05, FR); K.win(body, 'F', 2, F + 1.45, 1.55, 1.05, FR);
    K.door(body, 'F', hu - 0.95, F, 1.35, 2.05, FR, C(112, 80, 56), 2, 0.7);
    K.win(body, 'F', -0.1, F + 3.65, 1.6, 1, SILVER); K.win(body, 'F', 3, F + 3.65, 1.6, 1, SILVER);
    // 左側の窓の上の、細長い茶色のひさし（1 階と 2 階）
    for (const y of [F + 2.3, F + 4.45]) K.slab([-1.15, y - 0.12, hv + 0.42], [1, y - 0.12, hv + 0.42], [1, y, hv], [-1.15, y, hv], { col: C(104, 74, 54), edge: C(84, 60, 44), pitch: 0.3, along: 'u', th: 0.04 });
    // 左の物置：こげ茶の鉄の引き戸 2 枚と、角の灰色の木の柱
    K.door(store, 'F', (store.u0 + store.u1) / 2 + 0.05, F, 2.7, 2.05, mul(IRON, 0.75), IRON, 2, 0);
    K.box(0.2, 2.75, 0.2, -hu - 0.02, F + 1.25, hv + 0.08, C(142, 136, 126));
    K.wins(body, 'R', F + 1.45, 2, 1.3, 0.9, FR); K.wins(body, 'R', F + 3.65, 2, 1.3, 0.9, SILVER); K.wins(body, 'B', F + 3.65, 2, 1.3, 0.9, SILVER); K.wins(body, 'B', F + 1.45, 2, 1.2, 0.8, FR);
    // 塗りがはげて、下の灰色が見える所
    const gaps: [Side, number, number, number, number][] = [['F', 0.9, 1.1, 0.2, 2.1], ['F', 2.9, 3.05, 0.1, 1.6], ['F', 0.95, 2.1, 2.55, 2.85], ['F', 1.3, 1.5, 2.9, 3.7], ['F', 4.2, 4.5, 2.45, 3.1], ['F', -0.8, -0.5, 0.05, 0.6], ['R', -2.9, -2.6, 0.1, 1.5], ['R', 0.1, 0.5, 2.3, 3.1], ['R', 2.6, 3.1, 0.1, 0.8]];
    for (const [f, a, b, y0, y1] of gaps) for (let i = 0, n = Math.max(1, Math.round((b - a) / 0.13)); i < n; i++) { const h = hash2(i, Math.round(a * 10), 77), p = a + ((b - a) * i) / n; K.quad(body, f, p, p + (b - a) / n, F + y0 + h * 0.25, F + y1 - hash2(i, Math.round(b * 10), 78) * 0.35, 0.012, mul(C(152, 154, 150), 0.92 + 0.12 * h)); }
    K.steps(hu - 0.95, hv, F, STONE, 1.6);
    // 前の平らな所のベンチと机（位置は推定）
    K.seats(C(136, 108, 80));
    K.flue(3.4, -1.6, F + 4.9, F + 6.3, C(96, 96, 98));
    return K.sign(body, 'F', 1.45, F + 4.86, 2.2, 0.36, true);
  },
  // 堀山の家（2026 年 1 月の火災の前の姿。2019 年 3 月の写真）：短い辺（南西）が正面の、奥に長い板張りの 2 階建て。前に机つきベンチ 6 組
  // 鍋割山荘：赤さび色の縦の波板の壁、赤い切妻屋根に小さな屋根裏窓 2 つ。まん中に、丸太の柱で支えた緑の小さなひさしの入口。左に太陽光パネル、右に長いす
  // （2026 年 12 月と 10 月の記録の写真。屋根裏窓の数と位置は、空中写真の屋根の明るい線から推定。縦の木札の字は sim/routebits.ts）
  鍋割山荘(K) {
    const { F, hu, hv } = K, TIN: Skin = { mat: 'tin', col: T(120, 62, 44), corner: T(78, 44, 34), k: 0.8 }, FR = C(66, 48, 40), RED = T(168, 66, 54), R: RoofDef = { col: RED, edge: T(104, 46, 40), pitch: 0.48, along: 'u', ov: 0.5, th: 0.12, seam: 0.42 };
    const body: Rect = { u0: -hu + 2.1, u1: hu - 1.35, v0: -1.6, v1: hv }, wing: Rect = { u0: -hu, u1: -1.4, v0: -hv, v1: 1.5 }, E = 2.45, wall = { ...wing, v1: body.v0 };
    for (const r of [body, wall]) K.stone(r, F, 0.12, C(150, 146, 138));
    // 北東へ出た棟：母屋の裏の屋根に、直角にささる
    for (const f of ['B', 'L', 'R'] as Side[]) K.face(f === 'L' ? wing : wall, f, F, f === 'B' ? (s) => F + E + ((wing.u1 - wing.u0) / 2 - Math.abs(s - (wing.u0 + wing.u1) / 2)) * R.pitch : () => F + E, TIN, f === 'B' ? [(wing.u0 + wing.u1) / 2] : []);
    K.roof(wing, F + E, { ...R, along: 'v', ov: 0.42 });
    K.face({ ...wing, v0: body.v0 }, 'F', F, () => F + E, TIN);
    K.mass(body, F, E, TIN, R);
    // 小さな屋根裏窓：三角の小屋根が正面を向く
    for (const u of [-1.7, 3.1]) {
      const d: Rect = { u0: u - 0.8, u1: u + 0.8, v0: 2.7, v1: 4.75 };
      K.mass(d, F + E + 0.55, 0.72, TIN, { ...R, along: 'v', pitch: 0.62, ov: 0.2, th: 0.08 }, ['B']);
      K.quad(d, 'F', u - 0.48, u + 0.48, F + E + 1.0, F + E + 1.52, 0.03, FR); for (const e of [-1, 1]) K.quad(d, 'F', u + (e < 0 ? -0.43 : 0.02), u + (e < 0 ? -0.02 : 0.43), F + E + 1.05, F + E + 1.47, 0.045, GLASS, 1);
    }
    // 入口：木の引き戸と、緑のひさし。太い丸太の柱 2 本に、丸太の横木
    const s = 0.7, GREEN = C(66, 116, 82), post = C(150, 118, 84);
    K.door(body, 'F', s, F, 1.7, 1.95, FR, C(126, 92, 62), 2, 0.6);
    const o = hv + 1.35, ty = F + 2.28;
    for (const e of [-1, 1]) K.tube(s + e * 1.15, o, K.g(s + e * 1.15, o) - 0.2, ty - 0.1, 0.1, mul(post, e > 0 ? 1 : 0.92), 10);
    K.P.add(new THREE.CylinderGeometry(0.085, 0.085, 3, 9).rotateZ(Math.PI / 2).translate(s, ty - 0.05, o), mul(post, 0.95));
    K.slab([s - 1.55, ty - 0.02, o + 0.35], [s + 1.55, ty - 0.02, o + 0.35], [s + 1.55, ty + 0.36, hv - 0.3], [s - 1.55, ty + 0.36, hv - 0.3], { col: GREEN, edge: mul(GREEN, 0.7), pitch: 0.3, along: 'u', th: 0.06, seam: 0.2 });
    K.box(0.34, 1.5, 0.05, s + 1.45, F + 1.22, hv + 0.05, mul(WOOD, 0.75));
    K.steps(s, hv, F, STONE, 1.8);
    // 窓
    K.win(body, 'F', -2.4, F + 1.4, 1.7, 0.95, FR, 2); K.win(body, 'F', -4.7, F + 1.45, 1.2, 0.8, FR, 2); K.win(body, 'F', 4.6, F + 1.45, 2, 0.95, FR, 2);
    K.wins(body, 'R', F + 1.45, 2, 1.4, 0.85, FR); K.wins(body, 'B', F + 1.45, 2, 1.3, 0.8, FR, 2, wing.u1, body.u1); K.wins(wall, 'B', F + 1.45, 2, 1.2, 0.8, FR); K.win(wall, 'R', (wall.v0 + wall.v1) / 2, F + 1.45, 1.2, 0.8, FR);
    // 左の太陽光パネル：低い台に傾けて 3 枚
    const b0 = Math.min(K.g(-8, hv - 0.4), K.g(-4.6, hv - 0.4)), pv = (v: number) => b0 + 0.75 + (hv - 0.2 - v) * 0.55;
    if (!K.winter) for (let i = 0; i < 3; i++) {
      const u0 = -hu + 0.1 + i * 0.68, u1 = u0 + 0.64;
      K.W.poly([[u0, pv(hv - 0.2), hv - 0.2], [u1, pv(hv - 0.2), hv - 0.2], [u1, pv(hv - 1.5), hv - 1.5], [u0, pv(hv - 1.5), hv - 1.5]], [0, 1, 0], C(38, 54, 92));
      for (const k of [1, 2]) { const v = hv - 0.2 - 1.3 * (k / 3); K.W.poly([[u0, pv(v) + 0.008, v], [u1, pv(v) + 0.008, v], [u1, pv(v - 0.02) + 0.008, v - 0.02], [u0, pv(v - 0.02) + 0.008, v - 0.02]], [0, 1, 0], C(120, 132, 156)); }
      for (const v of [hv - 0.3, hv - 1.4]) K.box(0.05, pv(v) - b0 + 0.3, 0.05, u0 + 0.05, (pv(v) + b0 - 0.3) / 2 - 0.02, v, SILVER);
    }
    K.seats(C(158, 128, 92));
    K.flue(-3.6, 0.2, F + E + 0.6, F + E + 2.7, C(150, 148, 144));
    return undefined;
  },
  // 谷川岳の肩の小屋（南東の棟）：黒い縦板の 2 階建て、暗い赤の切妻屋根。南の屋根に太陽光パネル、南の壁に大きな窓 3 つ、白っぽい石の土台。
  // 北東の妻に茶色の戸と、縦の木札（字は sim/routebits.ts）。右は、波板でふさいだ北西の棟とのすき間に、黄色いタンクとはしご（2025 年 10 月と 2022 年の記録の写真、空中写真）
  谷川岳肩ノ小屋(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, INKB = C(44, 40, 38), FR = C(30, 28, 28), RED = T(126, 52, 46), R: RoofDef = { col: RED, edge: C(48, 34, 32), pitch: 0.52, along: 'v', ov: 0.45, th: 0.13 };
    K.stone(r, F, 0.18, C(182, 178, 168));
    K.mass(r, F, 4.3, { mat: 'vboard', col: INKB, corner: FR, k: 0.8 }, R);
    // 正面：戸と、両わきの小さな袖壁にのった波板の庇
    K.door(r, 'F', -0.55, F, 0.85, 1.95, FR, T(120, 82, 58), 1, 0.36);
    K.win(r, 'F', 0.95, F + 1.35, 0.7, 1.1, FR, 1); K.win(r, 'F', 0, F + 3.6, 1.2, 0.7, FR, 2);
    for (const u of [-1.35, 1.6]) K.box(0.1, 2.2, 1.05, u, F + 1.1, hv + 0.52, INKB);
    K.slab([-1.6, F + 2.12, hv + 1.35], [1.85, F + 2.12, hv + 1.35], [1.85, F + 2.55, hv], [-1.6, F + 2.55, hv], { col: C(120, 104, 98), edge: FR, pitch: 0.3, along: 'u', th: 0.05, seam: 0.16 });
    // 左のはしごは壁づけ
    const ladder = (u: number, v: number, y0: number, y1: number, du: number, dv: number) => { for (const e of [-1, 1]) K.bar([u + du * e, y0, v + dv * e], [u + du * e, y1, v + dv * e], 0.05, 0.05, SILVER); for (let y = y0 + 0.3; y < y1; y += 0.32) K.bar([u - du, y, v - dv], [u + du, y, v + dv], 0.035, 0.035, SILVER); };
    ladder(-2.35, hv + 0.14, F - 0.1, F + 4.5, 0.2, 0);
    // 南：大きな窓 3 つ、2 階に小さな窓。北と裏
    K.wins(r, 'L', F + 1.5, 3, 2, 1.35, FR, 2); K.wins(r, 'L', F + 3.55, 3, 1.3, 0.75, FR, 2);
    K.wins(r, 'R', F + 3.55, 2, 1, 0.7, FR, 2); K.wins(r, 'B', F + 3.5, 1, 1.2, 0.8, FR, 2); K.win(r, 'B', 0, F + 1.4, 1.2, 0.8, FR, 2);
    // 南の屋根の太陽光パネル：2 段 5 列
    if (!K.winter) for (const [a, b] of [[0.45, 1.75], [1.85, 3.15]]) for (let i = 0; i < 5; i++) {
      const v0 = -4.05 + i * 1.64, v1 = v0 + 1.56, top = F + 4.3 + hu * R.pitch + 0.26, y = (u: number) => top - u * R.pitch;
      K.W.poly([[-b, y(b), v0], [-b, y(b), v1], [-a, y(a), v1], [-a, y(a), v0]], [0, 1, 0], C(38, 58, 104));
      for (const k of [1, 2]) { const u = a + ((b - a) * k) / 3; K.W.poly([[-u - 0.012, y(u) + 0.012, v0], [-u - 0.012, y(u) + 0.012, v1], [-u + 0.012, y(u) + 0.012, v1], [-u + 0.012, y(u) + 0.012, v0]], [0, 1, 0], C(120, 132, 156)); }
    }
    // 2 棟のあいだ：赤茶と桃色の波板、黄色いタンク、はしご
    const gap: Rect = { u0: hu, u1: hu + 1.6, v0: 2.1, v1: 2.2 }, lo = K.gMin({ u0: hu, u1: hu + 1.6, v0: 1.8, v1: 2.6 }) - 0.2;
    K.face(gap, 'F', lo, () => F + 1.5, { mat: 'tin', col: T(196, 140, 142), k: 0.92 }); K.face({ ...gap, v1: 2.21 }, 'F', F + 1.5, () => F + 2.3, { mat: 'tin', col: T(116, 78, 62) });
    const tk = K.g(hu + 0.9, 3.1); K.box(1.1, 0.5, 1.0, hu + 0.9, tk + 0.2, 3.1, C(128, 122, 114));
    K.tube(hu + 0.9, 3.1, tk + 0.45, tk + 1.75, 0.48, T(228, 182, 44), 16); K.P.add(new THREE.SphereGeometry(0.48, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1).translate(hu + 0.9, tk + 1.75, 3.1), T(232, 190, 60));
    ladder(hu + 0.12, 3.6, tk, F + 4.2, 0, 0.2);
    K.flue(hu - 0.7, -2.6, F + 4.6, F + 7.2, C(120, 116, 112));
    return undefined;
  },
  // 熊穴沢避難小屋：茶色の石の土台、赤い横板の壁、低い片流れの屋根。正面（登山道の側）は戸 1 枚
  熊穴沢避難小屋(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, RED = T(170, 62, 48), FR = T(92, 40, 34);
    K.stone(r, F, 0.2, T(134, 112, 92));
    K.mass(r, F, 1.95, { mat: 'board', col: RED, corner: FR, k: 0.82 }, { col: T(150, 60, 50), edge: FR, pitch: 0.12, along: 'u', shed: 'B', ov: 0.3, th: 0.12 });
    K.door(r, 'F', hu - 1.1, F, 0.9, 1.85, FR, mul(RED, 0.8), 1, 0.25);
    K.wins(r, 'L', F + 1.35, 1, 0.8, 0.5, FR, 2); K.wins(r, 'R', F + 1.35, 1, 0.8, 0.5, FR, 2);
    K.steps(hu - 1.1, hv, F, STONE, 1.2);
    return undefined;
  },
  堀山の家(K) {
    const { F, hu, hv } = K, FR = C(64, 50, 40), LOW: Skin = { mat: 'vboard', col: T(104, 86, 72), corner: T(74, 60, 50), k: 0.84 }, RED = T(134, 66, 66), R: RoofDef = { col: T(158, 100, 86), edge: C(78, 56, 46), pitch: 0.3, along: 'v', ov: 0.6 };
    const body: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, up: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv - 1.1 };
    K.stone(body, F);
    for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(body, f, F, () => F + 2.6, LOW);
    for (const u of [-hu, hu]) for (const v of [-hv, hv]) K.box(0.16, 2.6, 0.16, u, F + 1.3, v, FR);
    // 2 階：少し奥まった、灰茶の横板の壁。ゆるい切妻の妻が正面
    K.mass(up, F + 2.6, 2.3, { mat: 'board', col: T(140, 124, 106), corner: T(92, 76, 62) }, R);
    K.wins(up, 'F', F + 4.05, 2, 1.45, 0.95, FR); K.wins(up, 'L', F + 4.0, 4, 1.3, 0.85, FR); K.wins(up, 'R', F + 4.0, 4, 1.3, 0.85, FR); K.wins(up, 'B', F + 4.0, 2, 1.2, 0.8, FR);
    // 正面いっぱいの、赤茶の波板の下屋
    const e = hv + 0.95, y = (v: number) => F + 3.1 - ((v - up.v1) / (e - up.v1)) * 0.78;
    K.slab([-hu - 0.3, y(e), e], [hu + 0.3, y(e), e], [hu + 0.3, y(up.v1), up.v1], [-hu - 0.3, y(up.v1), up.v1], { ...R, col: RED, edge: C(84, 48, 44), th: 0.07, seam: 0.3 });
    for (const u of [-hu + 0.1, -0.95, 0.7, hu - 0.1]) K.bar([u, F + 1.98, hv], [u, y(e - 0.2) - 0.12, e - 0.2], 0.09, 0.1, FR); // 腕木
    // 入口の上の、木の小さな手すり
    for (const [a, b] of [[0.7, hu - 0.1]]) { for (let i = 0; i <= 5; i++) { const u = a + ((b - a) * i) / 5; K.box(0.07, 0.72, 0.07, u, y(hv - 0.35) + 0.38, hv - 0.35, T(118, 92, 72)); } for (const h of [0.4, 0.74]) K.box(b - a, 0.08, 0.06, (a + b) / 2, y(hv - 0.35) + h, hv - 0.35, T(118, 92, 72)); }
    // 正面：右の端に格子の引き戸、左に窓。壁に大きな時計
    K.door(body, 'F', 1.7, F, 1.7, 2.02, FR, C(104, 82, 62), 2, 0.66);
    for (let i = 0; i < 8; i++) K.quad(body, 'F', 0.98 + i * 0.205, 1.01 + i * 0.205, F + 0.7, F + 1.92, 0.075, FR);
    for (const h of [0.72, 1.12, 1.52]) K.quad(body, 'F', 0.92, 2.5, F + h, F + h + 0.03, 0.075, FR);
    K.win(body, 'F', -1.75, F + 1.4, 1.5, 1, FR, 2);
    K.wins(body, 'L', F + 1.45, 3, 1.2, 0.8, FR); K.wins(body, 'R', F + 1.45, 4, 1.3, 0.9, FR); K.wins(body, 'B', F + 1.45, 1, 1.2, 0.8, FR);
    clock(K, 0.02, F + 1.62, hv, 0.36);
    K.seats(C(150, 122, 92));
    // 左の手前に切った丸太、谷側（右）の壁に薪の棚
    const lay = (u: number, v: number, y0: number, r: number, len: number, along: boolean, c: number) => { const g = new THREE.CylinderGeometry(r, r, len, 7); if (along) g.rotateX(Math.PI / 2); else g.rotateZ(Math.PI / 2); K.P.add(g.translate(u, y0 + r, v), mul(T(150, 122, 94), c)); };
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6 - j; i++) { const u = -hu - 0.2 + (i + j / 2) * 0.23, v = hv + 0.42; if (u < -1.2) lay(u, v, Math.max(K.g(u, v), F - 0.4) + j * 0.2, 0.11, 0.5, true, 0.82 + 0.3 * hash2(i, j, 91)); }
    for (let a = 0; a < 3; a++) {
      const v0 = 3.4 - a * 2.6, u = hu + 0.42, g = K.gMin({ u0: hu, u1: hu + 0.7, v0: v0 - 1.1, v1: v0 + 1.1 }, 0);
      for (const v of [v0 - 1.1, v0 + 1.1]) K.box(0.62, 1.7, 0.08, u, g + 0.75, v, FR);
      K.box(0.8, 0.05, 2.4, u, g + 1.62, v0, mul(RED, 0.9));
      for (let j = 0; j < 6; j++) for (let i = 0; i < 10; i++) lay(u, v0 - 0.95 + i * 0.21, g + 0.1 + j * 0.21, 0.1, 0.5, false, 0.74 + 0.4 * hash2(i + a * 11, j, 92));
    }
    // 谷側の低い柵
    const w = horiFence(hu); for (let i = 0; i < 9; i++) { const v = w[1] + ((w[3] - w[1]) * i) / 8, g = K.g(w[0], v); K.box(0.1, 0.95, 0.1, w[0], g + 0.35, v, mul(GREYWOOD, 0.85)); if (i < 8) { const v1 = w[1] + ((w[3] - w[1]) * (i + 1)) / 8, g1 = K.g(w[0], v1); for (const h of [0.42, 0.72]) K.bar([w[0], g + h, v], [w[0], g1 + h, v1], 0.07, 0.07, GREYWOOD); } }
    K.flue(-1.7, -2, F + 5, F + 6.8, C(110, 100, 92));
    return K.sign({ ...body, v1: e - 0.1 }, 'F', 1.7, F + 2.12, 1.5, 0.3, true);
  },
};

/** 壁の大きな時計（10 時 8 分） */
function clock(K: Carpenter, u: number, y: number, v: number, r: number) {
  const disc = (q: number, o: number, c: THREE.Color) => K.P.add(new THREE.CylinderGeometry(q, q, 0.04, 24).rotateX(Math.PI / 2).translate(u, y, v + o), c);
  disc(r + 0.06, 0.05, DARK); disc(r, 0.075, WHITE);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; K.box(i % 3 ? 0.02 : 0.04, i % 3 ? 0.05 : 0.08, 0.012, u + Math.sin(a) * r * 0.84, y + Math.cos(a) * r * 0.84, v + 0.1, BLACK); }
  for (const [a, l, w] of [[(10.13 / 12) * Math.PI * 2, r * 0.5, 0.04], [(8 / 60) * Math.PI * 2, r * 0.74, 0.028]]) K.bar([u, y, v + 0.11], [u + Math.sin(a) * l, y + Math.cos(a) * l, v + 0.11], w, w, BLACK);
}

export const isRouteHut = (hb: HutBox) => !hb.annex && !hb.block && !!DRAW[hb.name];
export function routeHut(hb: HutBox, t: Terrain): HutBuild {
  const K = new Carpenter(hb, t, ROUTE_HUTS[hb.name].front);
  return K.done(DRAW[hb.name](K));
}

// ---------------------------------------------------------------- 槍沢ルートの小屋（棟ごと。sim/hutsites.ts の style: 'route'）

const RUST = T(158, 98, 74), INK = T(78, 64, 55), PALE = C(226, 224, 216), GREYROOF = C(96, 96, 100), WITHER = T(150, 142, 130), LOG = T(150, 118, 88);
const BRN = T(120, 84, 60);
/** 窓を等間隔に並べた、ふつうの棟 */
function plainBlock(K: Carpenter, info: BlockInfo, wall: Skin, roofC: THREE.Color, frame: THREE.Color, edge = mul(roofC, 0.7)) {
  const { F, hu, hv } = K, { def, front } = info, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, fl = def.fl, eave = def.small ? 2.3 : fl * 2.7 + 0.2;
  // 棟は長い辺に沿う
  const along = (front[0] ? K.hb.hd : K.hb.hw) >= (front[0] ? K.hb.hw : K.hb.hd) ? 'u' as const : 'v' as const;
  K.stone(r, F);
  K.mass(r, F, eave, wall, { col: roofC, edge, pitch: def.pitch ?? 0.4, along, ov: def.small ? 0.35 : 0.6 });
  if (def.small) { K.door(r, 'F', 0, F, 0.9, 1.95, frame, mul(wall.col, 0.8), 1, 0.35); return r; }
  for (let i = 0; i < fl; i++) for (const f of ['F', 'B', 'L', 'R'] as Side[]) { const len = f === 'F' || f === 'B' ? 2 * hu : 2 * hv, n = Math.max(1, Math.floor((len - 1) / 2.7)); K.wins(r, f, F + 1.5 + i * 2.7, n, 1.4, 1.05, frame); }
  return r;
}

/** 黒部五郎小舎の、赤い三角の屋根が地面まで届く棟。H は棟の高さ、high は戸が 2 階の高さにある冬期小屋 */
function aFrame(K: Carpenter, info: BlockInfo, H: number, high: boolean) {
  const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, RD = P0(info.site.roof), W = C(214, 208, 196), k = H / hu, top = (s: number) => F + H - Math.abs(s) * k;
  K.stone(r, F + (high ? 0.5 : 0.05), high ? 0.5 : 0.15);
  for (const f of ['F', 'B'] as Side[]) K.face(r, f, F, top, { mat: 'tin', col: mul(RD, 1.04), k: 0.88 }, [0]);
  const o = 0.55, v0 = -hv - o, v1 = hv + o, e = hu + 0.3;
  for (const s of [-1, 1]) K.slab([s * e, F - 0.3 * k + 0.12, v0], [s * e, F - 0.3 * k + 0.12, v1], [0, F + H + 0.16, v1], [0, F + H + 0.16, v0], { col: RD, edge: mul(RD, 0.72), pitch: k, along: 'v', th: 0.12, seam: 0.42 }, [true, true, false, true]);
  if (!high) {
    K.door(r, 'F', 0.5, F, 1.05, 2.05, mul(RD, 0.66), T(126, 60, 52), 1, 0.3); K.win(r, 'F', -0.95, F + 1.5, 1, 0.85, W, 2);
    K.win(r, 'F', 0, F + 3.5, 1.5, 0.85, W, 2);
    K.box(2.6, 0.14, 1.3, 0.3, F - 0.08, hv + 0.75, mul(STONE, 0.95));
    return;
  }
  // 冬期小屋：2 階の戸と鉄のはしご、屋根の面の雨戸
  const D = 2.5, u = 0.2, z = hv + 0.62, g = K.g(u, z + 0.5), IR = C(120, 104, 98);
  K.door(r, 'F', u, F + D, 0.95, 1.75, mul(RD, 0.66), mul(RD, 0.9), 1, 0);
  for (const s of [-0.24, 0.24]) K.bar([u + s, g - 0.1, z + 0.5], [u + s, F + D + 0.9, hv + 0.2], 0.06, 0.06, IR);
  const n = Math.round((F + D - g) / 0.3); for (let i = 1; i <= n; i++) { const q = i / (n + 3); K.box(0.48, 0.04, 0.04, u, g - 0.1 + (F + D + 1 - g) * q, z + 0.5 - (z + 0.3 - hv) * q, IR); }
  for (const s of [-1, 1]) for (const v of [-1.7, 1.5]) { const y = F + 3.4, x = s * ((H - 3.4) / k + 0.05); K.box(0.5, 1, 1.1, x, y, v, mul(RD, 0.86)); K.quad({ u0: x - 0.25, u1: x + 0.25, v0: v - 0.55, v1: v + 0.55 }, s < 0 ? 'L' : 'R', v - 0.42, v + 0.42, y - 0.38, y + 0.38, 0.02, mul(RD, 0.62)); }
  K.win(r, 'B', 0, F + 3.4, 1.2, 0.8, W, 2);
}

/** 双六小屋の北の小屋 2 つ：売店は広い窓と棚、トイレは戸が並ぶ */
function sugoHut(K: Carpenter, info: BlockInfo, shop: boolean) {
  const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, RED = P0(info.site.wall), c = P0(info.def.roof ?? info.site.roof), FR = T(96, 52, 42);
  K.stone(r, F);
  K.mass(r, F, 2.35, { mat: 'log', col: RED, corner: mul(RED, 0.72), bh: 0.2 }, { col: c, edge: mul(c, 0.62), pitch: 0.16, along: 'u', shed: 'F', ov: 0.45, seam: 0.3 });
  if (shop) { K.win(r, 'F', -0.8, F + 1.45, 3.4, 1, C(214, 208, 196), 4); K.box(3.6, 0.07, 0.45, -0.8, F + 0.88, hv + 0.24, WOOD); K.door(r, 'F', hu - 1, F, 0.95, 1.95, FR, T(120, 62, 44), 1, 0.35); }
  else { K.door(r, 'F', -1.7, F, 0.95, 1.95, FR, T(120, 62, 44), 1, 0.3); K.door(r, 'F', 1.7, F, 0.95, 1.95, FR, T(120, 62, 44), 1, 0.3); K.win(r, 'F', 0, F + 1.75, 1.2, 0.45, FR, 2); }
  K.wins(r, 'B', F + 1.7, 3, 0.8, 0.45, FR); K.win(r, 'R', 0, F + 1.6, 1.2, 0.6, FR);
  return undefined;
}

/** 岳沢小屋の上の段の棟：谷側（F）の床の下は石積み。ws は広い窓の場所、s は小さい窓の場所 */
function dakesawaUpper(K: Carpenter, info: BlockInfo, ws: number[], s: number) {
  const { F, hu, hv } = K, c = T(178, 112, 88), R = P0(info.def.roof ?? info.site.roof), FR = C(226, 222, 212), r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, RAIL = C(120, 118, 114);
  K.stone(r, F);
  K.mass(r, F, 2.45, { mat: 'board', col: c, corner: mul(c, 0.74), bh: 0.2 }, { col: R, edge: mul(P0(info.site.roof), 0.8), pitch: 0.12, along: 'u', shed: 'B', ov: 0.4, th: 0.16 });
  for (const u of ws) K.win(r, 'F', u, F + 1.45, 1.7, 1.15, FR, 2);
  K.win(r, 'F', s, F + 1.7, 0.6, 0.6, FR, 1);
  K.wins(r, 'L', F + 1.5, 1, 1.2, 0.9, FR); K.wins(r, 'R', F + 1.5, 1, 1.2, 0.9, FR); K.wins(r, 'B', F + 1.6, 3, 1.2, 0.7, FR);
  // となりの棟とのあいだの通路（板の床と細い手すり）
  const e = s > 0 ? 1 : -1, q = e * (hu + 0.55);
  K.box(1.1, 0.1, 2 * hv, q, F - 0.06, 0, WITHER); K.door(r, e > 0 ? 'R' : 'L', hv - 1, F, 0.9, 1.95, FR, mul(c, 0.8), 1, 0.3);
  for (const h of [0.5, 0.95]) K.bar([q - 0.55, F + h, hv], [q + 0.55, F + h, hv], 0.05, 0.05, RAIL);
}

const oyariRoof = (info: BlockInfo): RoofDef => ({ col: P0(info.site.roof), edge: PALE, pitch: info.def.pitch ?? 0.34, along: 'u', ov: 0.5, th: 0.12 });
/** ヒュッテ大槍の、つながった切妻の 1 つ（窓は棟ごとに足す） */
function oyariBlock(K: Carpenter, info: BlockInfo): Rect {
  const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, c = P0(info.site.wall);
  K.stone(r, F);
  K.mass(r, F, 2.35, { mat: 'vboard', col: c, corner: mul(c, 0.62), k: 0.84 }, oyariRoof(info));
  return r;
}
/** 2 点を結ぶ丸太 */
function tubeBetween(a: P3, b: P3, r: number): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), L = d.length();
  return new THREE.CylinderGeometry(r * 0.9, r, L, 9).translate(0, L / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...a);
}

const BLOCK: Record<string, (K: Carpenter, info: BlockInfo) => HutBuild['board'] | undefined> = {
  // 槍沢ロッヂの本館：赤茶の横板の 2 階建て、黒に近い灰の切妻屋根。2 階に、斜めの木で支えた張り出し窓。
  // 庭の側（東）の端は 1 階が引っこんだ玄関で、柱は丸石の台に立つ
  '槍沢ロッヂ:main'(K) {
    const { F, hu, hv } = K, FR = T(74, 56, 46), wall: Skin = { mat: 'board', col: RUST, corner: FR }, IN = 2.6;
    // 正面（東の妻）から見て、左が谷側（南）
    const all: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, low: Rect = { ...all, v1: hv - IN }, side: Rect = { u0: 1.9, u1: hu, v0: hv - IN, v1: hv };
    K.stone(all, F);
    for (const [r, skip] of [[low, []], [side, ['B']]] as [Rect, Side[]][]) for (const f of ['F', 'B', 'L', 'R'] as Side[]) if (!skip.includes(f)) K.face(r, f, F, () => F + 2.75, wall);
    K.mass(all, F + 2.75, 2.75, wall, { col: GREYROOF, edge: T(60, 50, 44), pitch: 0.42, along: 'v', ov: 0.8, th: 0.18 });
    // 2 階の床の裏と、胴の太い横木
    K.W.poly([[-hu, F + 2.74, hv - IN], [1.9, F + 2.74, hv - IN], [1.9, F + 2.74, hv], [-hu, F + 2.74, hv]], [0, -1, 0], mul(RUST, 0.5));
    for (const u of [-hu + 0.12, -4.1, -1.6, 0.5]) { K.stone({ u0: u - 0.32, u1: u + 0.32, v0: hv - 0.62, v1: hv }, F + 0.5, 0.02); K.box(0.26, 2.25, 0.26, u, F + 1.62, hv - 0.3, FR); K.bar([u + 0.1, F + 2.1, hv - 0.3], [u + 0.75, F + 2.7, hv - 0.3], 0.12, 0.12, FR); }
    K.box(2 * hu, 0.26, 0.2, 0, F + 2.68, hv - 0.04, FR);
    K.door(low, 'F', -1.2, F, 2.4, 2.05, FR, T(112, 84, 64), 4, 0.6); K.win(low, 'F', -4.7, F + 1.45, 1.6, 1, FR); K.win(side, 'F', 4.2, F + 1.45, 2, 1.05, FR);
    // 張り出し窓：東の妻に 2 つ、谷側（南）に 5 つ
    const bay = (f: Side, s: number, w: number) => {
      const o = 0.55, y0 = F + 3.35, y1 = F + 4.95, d = f === 'F' ? 1 : 0, at = (a: number, y: number, e: number): P3 => (d ? [a, y, hv + e] : [f === 'L' ? -hu - e : hu + e, y, a]);
      const r: Rect = d ? { u0: s - w / 2, u1: s + w / 2, v0: hv, v1: hv + o } : f === 'L' ? { u0: -hu - o, u1: -hu, v0: s - w / 2, v1: s + w / 2 } : { u0: hu, u1: hu + o, v0: s - w / 2, v1: s + w / 2 };
      K.box(r.u1 - r.u0, y1 - y0, r.v1 - r.v0, (r.u0 + r.u1) / 2, (y0 + y1) / 2, (r.v0 + r.v1) / 2, mul(RUST, 0.92));
      K.win(r, f, s, y0 + 0.9, w - 0.35, 0.95, FR, 3);
      const cap = { col: GREYROOF, edge: FR, pitch: 0.4, along: 'u' as const, th: 0.06 }, e = w / 2 + 0.12;
      K.slab(at(s - e, y1 + 0.02, o + 0.2), at(s + e, y1 + 0.02, o + 0.2), at(s + e, y1 + 0.32, 0), at(s - e, y1 + 0.32, 0), cap);
      for (const q of [-1, 1]) K.bar(at(s + q * (w / 2 - 0.15), y0 - 0.75, 0.04), at(s + q * (w / 2 - 0.15), y0 + 0.02, o - 0.04), 0.12, 0.12, FR);
    };
    bay('F', -3.1, 2.5); bay('F', 3.1, 2.5);
    for (let i = 0; i < 5; i++) bay('L', -hv + 3 + i * 5.2, 2.3);
    K.win(all, 'F', 0, F + 6.6, 1.5, 0.8, FR);
    K.wins(low, 'L', F + 1.5, 7, 1.5, 1.05, FR); K.wins(all, 'R', F + 4.3, 6, 1.4, 0.95, FR); K.wins(all, 'B', F + 4.3, 3, 1.5, 1, FR); K.wins(all, 'B', F + 1.5, 3, 1.5, 1, FR);
    K.steps(-1.2, hv - 0.3, F, STONE, 3);
    K.flue(2.4, -4, F + 6.5, F + 9.4);
    // 庭：焦げ茶の机 5 台と、石で囲った水場。庭の右（山側）に細長い棟、左に売店
    const y = K.g(0, hv + 11);
    K.seats(T(96, 72, 56), y);
    const w: Rect = { u0: -0.3, u1: 1.1, v0: hv + 5.2, v1: hv + 6 };
    K.stone(w, y + 0.62, 0.05); K.box(1.1, 0.05, 0.52, 0.4, y + 0.645, hv + 5.6, C(96, 128, 142)); K.tube(1.25, hv + 5.6, y, y + 1.15, 0.035, SILVER); K.bar([1.25, y + 1.12, hv + 5.6], [0.7, y + 1.05, hv + 5.6], 0.05, 0.05, SILVER);
    return K.sign(all, 'F', 0, F + 2.68 + 0.02, 2.6, 0.36, true);
  },
  // 庭の売店：片流れ屋根、庭へ開いた売り台
  '槍沢ロッヂ:shop'(K) {
    const { F, hu, hv } = K, FR = T(74, 56, 46), r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv };
    K.stone(r, F);
    K.mass(r, F, 2.2, { mat: 'board', col: RUST, corner: FR }, { col: GREYROOF, edge: FR, pitch: 0.24, along: 'u', shed: 'B', ov: 0.55 });
    K.quad(r, 'F', -2, 1.2, F + 0.95, F + 2.1, 0.03, BLACK); K.box(3.4, 0.08, 0.5, -0.4, F + 0.95, hv + 0.22, LOG); K.door(r, 'F', 2.1, F, 0.85, 1.95, FR, T(112, 84, 64), 1, 0.4);
    K.wins(r, 'L', F + 1.4, 1, 1.4, 0.8, FR); K.wins(r, 'R', F + 1.4, 1, 1.4, 0.8, FR);
    return undefined;
  },
  // 庭の山側の細長い棟
  '槍沢ロッヂ:long'(K) {
    const { F, hu, hv } = K, FR = T(74, 56, 46), r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv };
    K.stone(r, F);
    K.mass(r, F, 2.2, { mat: 'board', col: mul(RUST, 0.92), corner: FR }, { col: GREYROOF, edge: FR, pitch: 0.2, along: 'u', shed: 'F', ov: 0.5 });
    for (const u of [-5.6, 0, 5.6]) K.door(r, 'F', u, F, 0.9, 1.9, FR, T(112, 84, 64), 1, 0.35);
    for (const u of [-2.8, 2.8]) K.win(r, 'F', u, F + 1.4, 1.8, 0.8, FR);
    return undefined;
  },
  '槍沢ロッヂ:store'(K, i) { plainBlock(K, i, { mat: 'board', col: mul(RUST, 0.9), corner: T(74, 56, 46) }, GREYROOF, T(74, 56, 46)); return undefined; },
  // 徳澤園の本館：広い切妻の正面（西）、白い窓枠、2 階のベランダ、1 階の右に白い日よけ
  '徳澤園:honkan'(K, info) {
    const { F, hu, hv } = K, all: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, wall: Skin = { mat: 'board', col: INK, corner: PALE, k: 0.9 }, roofC = K.winter ? SNOWC : P0(info.def.roof!);
    K.stone(all, F);
    K.mass(all, F, 5.4, wall, { col: roofC, edge: mul(INK, 0.8), pitch: 0.42, along: 'v', ov: 1.1, th: 0.2 });
    // 妻：白い縦の木と横の木
    K.box(2 * hu, 0.16, 0.1, 0, F + 5.45, hv + 0.05, PALE);
    for (const u of [-3, 0, 3]) K.box(0.12, (hu - Math.abs(u)) * 0.42 - 0.3, 0.09, u, F + 5.5 + ((hu - Math.abs(u)) * 0.42 - 0.3) / 2, hv + 0.05, PALE);
    K.win(all, 'F', 0, F + 6.5, 2.2, 0.9, PALE, 3);
    // 2 階：ベランダと、白い枠の掃き出し窓
    for (const u of [-4.7, -1.6, 1.6, 4.7]) K.door(all, 'F', u, F + 2.78, 1.8, 1.95, PALE, PALE, 2, 0.9);
    const vr: Rect = { u0: -hu + 0.1, u1: hu - 0.1, v0: hv, v1: hv + 1.35 };
    K.box(vr.u1 - vr.u0, 0.16, 1.35, 0, F + 2.68, hv + 0.68, mul(INK, 1.15));
    for (let u = vr.u0; u <= vr.u1 + 0.01; u += (vr.u1 - vr.u0) / 7) { K.box(0.11, 0.95, 0.11, u, F + 3.2, vr.v1 - 0.06, PALE); }
    for (const y of [3.66, 3.36, 3.06]) K.box(vr.u1 - vr.u0, y > 3.6 ? 0.1 : 0.12, 0.05, 0, F + y, vr.v1 - 0.06, y > 3.6 ? PALE : mul(INK, 1.3));
    for (const u of [vr.u0, vr.u1]) for (const y of [3.66, 3.36, 3.06]) K.box(0.05, 0.1, 1.3, u, F + y, hv + 0.68, PALE);
    for (const u of [vr.u0 + 0.1, -2.2, 2.2, vr.u1 - 0.1]) K.box(0.18, 2.6, 0.18, u, F + 1.3, vr.v1 - 0.12, mul(INK, 1.2));
    // 1 階：玄関と、大きな窓。右の窓の前に白い日よけ
    K.door(all, 'F', -0.2, F, 2.4, 2.1, PALE, INK, 4, 0.75); K.win(all, 'F', -4.4, F + 1.4, 3, 1.3, PALE, 3); K.win(all, 'F', 4.2, F + 1.4, 3.4, 1.3, PALE, 4);
    if (K.out) {
      const a0 = 2.3, a1 = 6.2;
      K.slab([a0, F + 2.05, hv + 3.3], [a1, F + 2.05, hv + 3.3], [a1, F + 2.55, hv + 1.3], [a0, F + 2.55, hv + 1.3], { col: C(236, 234, 226), edge: C(228, 226, 218), pitch: 0.25, along: 'u', th: 0.03, seam: 0.65 });
      for (const u of [a0 + 0.08, a1 - 0.08]) K.tube(u, hv + 3.2, F - 0.1, F + 2.05, 0.035, PALE, 6);
    }
    for (const f of ['L', 'R', 'B'] as Side[]) for (const y of [1.5, 4.2]) K.wins(all, f, F + y, 4, 1.4, 1.1, PALE);
    K.seats(T(150, 116, 84));
    K.flue(3.4, -2.5, F + 6.4, F + 9.2);
    return K.sign(all, 'F', -0.2, F + 2.42, 2.4, 0.36, true);
  },
  徳澤園(K, i) { plainBlock(K, i, { mat: 'board', col: mul(INK, 1.12), corner: PALE, k: 0.9 }, T(178, 98, 76), PALE, T(120, 74, 58)); return undefined; },
  // 横尾山荘：明るい赤茶の板壁、灰色の金属の屋根。広場の側の妻に、縦と斜めの木
  横尾山荘(K, info) {
    const { F, hu, hv } = K, { def } = info, FR = T(86, 62, 48), wall: Skin = { mat: def.small ? 'vboard' : 'board', col: T(184, 118, 84), corner: FR }, roofC = P0(def.roof ?? info.site.roof);
    const r = plainBlock(K, info, wall, roofC, C(214, 206, 192), mul(roofC, 0.75));
    if (!def.main) return undefined;
    const p = def.pitch ?? 0.35, E = F + 5.6, at = (u: number) => (hu - Math.abs(u)) * p - 0.2;
    K.box(2 * hu, 0.22, 0.12, 0, E, hv + 0.06, FR);
    K.box(2 * hu, 0.2, 0.12, 0, F + 2.85, hv + 0.06, FR);
    for (const u of [-4, -2, 0, 2, 4]) K.box(0.15, at(u), 0.11, u, E + at(u) / 2, hv + 0.06, FR);
    for (const s of [-1, 1]) for (const [a, b] of [[4, 2], [2, 0]]) K.bar([s * a, E + 0.1, hv + 0.07], [s * b, E + Math.min(at(a), at(b)) * 0.96, hv + 0.07], 0.13, 0.1, FR);
    for (const u of [-hu + 0.1, -2.6, 2.6, hu - 0.1]) K.box(0.18, 5.6, 0.12, u, F + 2.8, hv + 0.07, FR);
    // 玄関：柱で受ける切妻の庇と、ガラスの引き戸
    K.door(r, 'F', 0, F, 2.8, 2.1, FR, T(120, 88, 66), 4, 0.7);
    const o = 1.9, y = F + 2.35;
    for (const s of [-1, 1]) { K.slab([s * 2.2, y, hv + o], [s * 2.2, y, hv], [0, y + 0.75, hv], [0, y + 0.75, hv + o], { col: roofC, edge: FR, pitch: 0.34, along: 'v', th: 0.1 }); const g = K.g(s * 1.9, hv + o - 0.25); K.box(0.2, y - g + 0.2, 0.2, s * 1.9, (y + g - 0.2) / 2, hv + o - 0.25, FR); }
    K.box(4.2, 0.18, 0.14, 0, y - 0.04, hv + o - 0.25, FR);
    K.steps(0, hv, F, STONE, 3);
    // 広場の丸太のベンチ
    if (K.out) for (const [u, v, a] of [[-4.4, hv + 5, 0.1], [4.2, hv + 5.6, -0.12], [-1, hv + 8.8, 0.04], [3.8, hv + 9.6, 0.3]]) logBench(K, u, v, a);
    return K.sign(r, 'F', 0, F + 3.6, 3, 0.5, true);
  },
  // 横尾のトイレ：明るい茶の板、大きな三角の妻、丸石の腰壁、石段
  '横尾山荘:wc'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, FR = T(120, 90, 66), LT = T(196, 158, 116), roofC = P0(info.def.roof!);
    K.stone(r, F);
    K.mass(r, F, 2.4, { mat: 'board', col: LT, corner: FR }, { col: roofC, edge: FR, pitch: 0.62, along: 'v', ov: 0.75, th: 0.16 });
    for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.stone({ ...r, ...(f === 'F' ? { v0: hv - 0.02 } : f === 'B' ? { v1: -hv + 0.02 } : f === 'L' ? { u1: -hu + 0.02 } : { u0: hu - 0.02 }) }, F + 0.85, 0.1);
    for (const u of [-1.9, 1.9]) K.door(r, 'F', u, F, 1.1, 2.05, FR, mul(LT, 0.72), 1, 0.3);
    K.win(r, 'F', 0, F + 1.6, 1.2, 0.6, FR); K.win(r, 'F', 0, F + 3.2, 1.6, 0.7, FR);
    for (const u of [-1.5, 0, 1.5]) K.box(0.13, (hu - Math.abs(u)) * 0.62 - 0.15, 0.1, u, F + 2.45 + ((hu - Math.abs(u)) * 0.62 - 0.15) / 2, hv + 0.05, FR);
    K.box(2 * hu, 0.18, 0.12, 0, F + 2.45, hv + 0.06, FR);
    for (const f of ['L', 'R'] as Side[]) K.wins(r, f, F + 1.75, 3, 1, 0.5, FR);
    K.steps(-1.9, hv, F, STONE, 1.9); K.steps(1.9, hv, F, STONE, 1.9);
    return undefined;
  },
  // 合戦小屋：緑の長い屋根の平屋。正面（北東）の左半分は壁がなく、黒い丸太の柱の奥に机が並ぶ。右は黒い縦の丸太の壁。
  // 左の妻は黒い横板で、高い所に白い格子の窓が 2 つ（2026 年 5 月の記録の写真）
  '合戦小屋:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, E = 2.5, BLK = C(42, 40, 40), wall: Skin = { mat: 'board', col: C(50, 48, 48), corner: BLK, k: 0.8 }, IN = 3.4, S = 0.3, ORANGE = T(176, 118, 72);
    K.stone(r, F);
    K.mass(r, F, E, wall, { col: P0(info.def.roof ?? info.site.roof), edge: WHITE, pitch: 0.42, along: 'u', ov: 0.85, th: 0.12, seam: 0.32 }, ['F']);
    // 開いた所：床、奥と右の内壁、天井、梁、柱
    const room: Rect = { u0: -hu + 0.02, u1: S, v0: hv - IN, v1: hv - 0.02 }, dark = C(58, 50, 44);
    K.W.poly([[room.u0, F + 0.02, room.v0], [room.u1, F + 0.02, room.v0], [room.u1, F + 0.02, room.v1], [room.u0, F + 0.02, room.v1]], [0, 1, 0], C(112, 104, 94));
    K.W.poly([[room.u0, F + E - 0.02, room.v0], [room.u1, F + E - 0.02, room.v0], [room.u1, F + E - 0.02, room.v1], [room.u0, F + E - 0.02, room.v1]], [0, -1, 0], mul(dark, 0.7));
    K.face({ ...room, v1: room.v0 }, 'F', F, () => F + E, { mat: 'board', col: dark });
    K.face({ ...room, u1: room.u0 }, 'R', F, () => F + E, { mat: 'board', col: mul(dark, 0.9) }); K.face({ ...room, u0: S }, 'L', F, () => F + E, { mat: 'board', col: dark });
    // 奥の売り場の窓口と、白い品書き
    K.quad({ ...room, v1: room.v0 }, 'F', -3.4, -0.5, F + 0.95, F + 1.95, 0.03, C(120, 96, 70), 0.6); K.box(3.2, 0.07, 0.4, -1.95, F + 0.93, room.v0 + 0.2, ORANGE);
    for (let i = 0; i < 5; i++) K.quad({ ...room, v1: room.v0 }, 'F', -3.3 + i * 0.58, -2.85 + i * 0.58, F + 2.05, F + 2.35, 0.05, WHITE);
    for (const [u, a] of [[-3.9, 0.02], [-1.5, -0.03]]) K.table(u, hv - 1.4, a, ORANGE, 1.7, F);
    for (const u of [-hu + 0.12, -2.5, S - 0.02]) K.tube(u, hv - 0.12, F - 0.25, F + E, 0.13, BLK, 9);
    K.bar([-hu, F + E - 0.12, hv - 0.1], [S + 0.1, F + E - 0.12, hv - 0.1], 0.2, 0.22, ORANGE);
    // 右：縦の丸太の壁
    K.quad(r, 'F', S, hu, F, F + E, -0.06, mul(BLK, 0.7));
    for (let u = S + 0.12, i = 0; u < hu; u += 0.225, i++) K.tube(u, hv - 0.05, F - 0.1, F + E, 0.115, mul(BLK, 0.92 + 0.35 * hash2(i, 5, 47)), 7);
    // 白いお知らせの板、右の端の灰色のドラム缶、名前の板の下の輪切りの丸太
    const f: Rect = { ...r, v1: hv + 0.08 };
    K.quad(f, 'F', 2, 3.3, F + 1.25, F + 2.05, 0.03, C(120, 96, 72)); K.quad(f, 'F', 2.05, 3.25, F + 1.3, F + 2, 0.045, C(232, 230, 220));
    for (let i = 0; i < 3; i++) K.quad(f, 'F', 2.14 + i * 0.37, 2.44 + i * 0.37, F + 1.42, F + 1.9, 0.05, [C(210, 220, 226), C(236, 226, 196), C(222, 208, 206)][i]);
    K.tube(hu - 0.1, hv + 0.45, Math.min(F, K.g(hu - 0.1, hv + 0.45)) - 0.05, F + 0.8, 0.29, C(120, 124, 126), 14); K.tube(hu - 0.1, hv + 0.45, F + 0.8, F + 0.82, 0.3, C(98, 102, 104), 14);
    K.P.add(new THREE.CylinderGeometry(0.27, 0.27, 0.07, 18).rotateX(Math.PI / 2).translate(1.05, F + 1.2, hv + 0.12), T(74, 56, 44)); K.P.add(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 18).rotateX(Math.PI / 2).translate(1.05, F + 1.2, hv + 0.165), T(112, 86, 64));
    // 左の妻：高い所の白い格子の窓。ほかの壁の窓
    for (const s of [-1.1, 1.1]) { K.win(r, 'L', s, F + 2.55, 0.95, 0.75, WHITE, 2); K.quad(r, 'L', s - 0.47, s + 0.47, F + 2.53, F + 2.57, 0.055, WHITE); }
    K.wins(r, 'B', F + 1.5, 3, 1.3, 0.9, WHITE); K.win(r, 'R', -1.6, F + 1.5, 1.1, 0.85, WHITE);
    K.flue(2.9, -1.4, F + 3.2, F + 5, C(120, 120, 122));
    K.seats(T(74, 128, 96));
    return K.sign(f, 'F', 1.05, F + 1.86, 1.5, 0.42, true);
  },
  '合戦小屋:wing'(K, info) { plainBlock(K, info, { mat: 'board', col: C(50, 48, 48), corner: C(42, 40, 40), k: 0.8 }, P0(info.site.roof), WHITE, WHITE); return undefined; },
  // 合戦小屋のトイレ：白い壁に、青緑の平たい屋根。戸が並ぶ
  '合戦小屋:wc'(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, W = C(222, 222, 214), FR = C(120, 118, 112);
    K.stone(r, F);
    K.mass(r, F, 2.3, { mat: 'plain', col: W, corner: C(202, 202, 194) }, { col: C(70, 124, 116), edge: C(52, 96, 90), pitch: 0.05, along: 'u', ov: 0.45, th: 0.1, shed: 'B', seam: 0.6 });
    for (const [i, u] of [-5.2, -3.6, -2, 1.4, 3, 4.6].entries()) K.door(r, 'F', u, F, 0.8, 1.9, FR, i < 3 ? C(150, 122, 92) : C(140, 114, 86), 1, 0);
    K.wins(r, 'B', F + 1.85, 5, 0.8, 0.35, FR); K.win(r, 'F', -0.3, F + 1.75, 0.9, 0.4, FR); K.wins(r, 'L', F + 1.8, 1, 0.8, 0.4, FR);
    // 戸の前のコンクリートの通路と、端の段
    const CON = C(176, 174, 168), dk: Rect = { u0: -hu, u1: hu, v0: hv, v1: hv + 1.3 }, lo = K.gMin(dk, 0.2) - 0.6;
    for (const f of ['F', 'L', 'R'] as Side[]) K.quad(dk, f, f === 'F' ? dk.u0 : dk.v0, f === 'F' ? dk.u1 : dk.v1, lo, F - 0.05, 0, CON);
    K.W.poly([[dk.u0, F - 0.05, dk.v0], [dk.u1, F - 0.05, dk.v0], [dk.u1, F - 0.05, dk.v1], [dk.u0, F - 0.05, dk.v1]], [0, 1, 0], mul(CON, 1.04));
    K.steps(-0.3, hv + 1.3, F - 0.05, CON, 1.6);
    for (const u of [-4.4, 3.8]) K.tube(u, -hv - 0.12, F, F + 3.2, 0.06, C(150, 150, 148));
    return undefined;
  },
  // 合戦小屋の東の小さな棟：橙色の屋根の物置
  '合戦小屋:shed'(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, FR = C(60, 52, 46);
    K.stone(r, F);
    K.mass(r, F, 2.2, { mat: 'board', col: T(112, 88, 70), corner: FR }, { col: T(206, 122, 70), edge: T(160, 92, 56), pitch: 0.3, along: 'u', ov: 0.4 });
    K.door(r, 'F', -1, F, 1.6, 1.9, FR, T(96, 76, 60), 2, 0); K.wins(r, 'B', F + 1.5, 1, 1, 0.6, FR);
    return undefined;
  },
  // ---- 表銀座と東鎌尾根の 5 軒
  // 殺生小屋：からし色の横板、白い窓枠、赤い縦筋の屋根。谷側は、庭が下がる東の半分だけ 2 階建て。
  // 壁を、斜めに立てかけた太い丸太が並んで支える。玄関は片流れ屋根の張り出し。庭のふちは石積みの塀で、内側に木のすのこ
  '殺生小屋:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, MUS = P0(info.site.wall), FR = PALE, wall: Skin = { mat: 'board', col: MUS, corner: mul(MUS, 0.8), bh: 0.22 }, R: RoofDef = { col: P0(info.site.roof), edge: T(96, 56, 48), pitch: 0.4, along: 'u', ov: 0.6 };
    const E = 2.35, LOW = F - 2.7, U = -3, POLE = T(196, 152, 76);
    K.stone(r, F);
    K.mass(r, F, E, wall, R);
    // 下の階：東の半分の三方
    const low: Rect = { u0: U, u1: hu + 0.24, v0: -hv - 0.24, v1: hv + 0.24 };
    for (const f of ['F', 'B', 'R'] as Side[]) K.face(low, f, LOW - 0.1, () => F + 0.04, wall);
    K.box(2 * hu + 0.3, 0.2, 0.1, 0, F - 0.02, hv + 0.2, mul(MUS, 0.72));
    for (const u of [-16.4, -11.6, -8.7, -5.6, 1, 4.5, 8.9, 13.9, 17.4]) K.win(r, 'F', u, F + 1.35, 1.9, 0.95, FR, 4);
    for (const u of [4.5, 8.9]) K.win(low, 'F', u, F - 1.35, 2.1, 0.9, FR, 4);
    for (const u of [-14, -8, -2]) K.win(r, 'B', u, F + 1.5, 1.4, 0.8, FR);
    K.wins(r, 'R', F + 1.4, 3, 1.5, 0.95, FR); K.wins(r, 'L', F + 1.4, 2, 1.5, 0.95, FR); K.win(r, 'R', 0, F + 3, 1.2, 0.7, FR);
    // 斜めの丸太：足は庭、頭は上の階の窓の高さ
    for (const [i, u] of SESSHO.props.entries()) {
      let o = 2.3; while (o > 1.1 && K.td(u, hv + o) < 0.75) o -= 0.2;
      const y = K.g(u, hv + o), top = Math.min(F + 1.75, y + 4.4);
      K.P.add(tubeBetween([u, y - 0.15, hv + o], [u, top, hv + 0.12], 0.13), mul(POLE, 0.9 + 0.2 * hash2(i, 7, 61)));
      K.box(0.5, 0.22, 0.5, u, y + 0.02, hv + o, mul(STONE, 0.95));
      if (u > U) K.bar([u, y + 1, hv + o * 0.72], [u, y + 1.25, hv + 0.15], 0.1, 0.1, mul(POLE, 0.8));
    }
    // 玄関の張り出し 2 つ
    let board: HutBuild['board'];
    for (const [i, [a, b, d]] of SESSHO.porch.entries()) {
      const q: Rect = { u0: a, u1: b, v0: hv + 0.1, v1: hv + d }, y = LOW, m = (a + b) / 2;
      K.stone(q, y, 0.1);
      K.mass(q, y, 2.35, wall, { ...R, edge: PALE, shed: 'F', pitch: 0.2, ov: 0.35, th: 0.1 }, ['B']);
      K.door(q, 'F', m - 0.25, y, i ? 1 : 1.9, 2.02, PALE, C(58, 52, 46), i ? 1 : 2, 0.86);
      K.steps(m - 0.25, q.v1, y, STONE, i ? 1.3 : 2.2);
      if (!i) board = K.sign(q, 'F', b - 0.5, y + 1.35, 0.62, 0.22, true);
    }
    // 石積みの塀（高さ約 2 m）と、荷物を置く木のすのこ
    for (const [a, b, v] of SESSHO.wall) {
      const q: Rect = { u0: a, u1: b, v0: hv + v - 0.35, v1: hv + v + 0.35 }, m = (a + b) / 2;
      K.stone(q, K.g(m, q.v0 - 0.5) + 1.75 + 0.15 * hash2(Math.round(a), 3, 62), 0);
      if (a < 1 || a >= 9) continue;
      const y = K.g(m, q.v0 - 0.7) + 0.1;
      for (let u = a + 0.1; u < b; u += 0.24) K.box(0.15, 0.05, 0.95, u, y + 0.04, q.v0 - 0.7, mul(K.winter ? SNOWC : GREYWOOD, 0.86 + 0.24 * hash2(Math.round(u * 10), 5, 63)));
      for (const s of [-0.35, 0.35]) K.box(b - a - 0.1, 0.09, 0.08, m, y - 0.02, q.v0 - 0.7 + s, mul(GREYWOOD, 0.7));
    }
    K.seats(T(178, 74, 58));
    K.flue(-10.2, -2, F + 3, F + 5.3); K.flue(6.5, -2.4, F + 3, F + 5.2);
    return board;
  },
  殺生小屋(K, i) { const m = P0(i.site.wall); plainBlock(K, i, { mat: 'board', col: m, corner: mul(m, 0.8), bh: 0.22 }, P0(i.site.roof), PALE, T(96, 56, 48)); return undefined; },

  // ヒュッテ大槍：暗い赤茶の縦板、赤い屋根、妻のふちは白。棟ごとに前後と高さが少しずつずれて続く
  'ヒュッテ大槍:main'(K, info) {
    const { F, hu, hv } = K, RED = P0(info.site.wall), DK = mul(RED, 0.62), wall: Skin = { mat: 'vboard', col: RED, corner: DK, k: 0.84 }, all: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, IN = 2.3, S = -hu + 2.3;
    const R = oyariRoof(info), E = 2.35, low: Rect = { u0: -hu, u1: S, v0: -hv, v1: hv - IN }, side: Rect = { ...all, u0: S };
    K.stone(all, F);
    K.mass(all, F, E, wall, R, ['F', 'L']);
    // 左（南東）の端は引っこんだ玄関。軒の上がりは屋根の傾きのまま
    const tent = (v: number) => F + E + (hv - Math.abs(v)) * R.pitch;
    K.face(side, 'F', F, () => F + E, wall); K.face({ ...side, v0: hv - IN }, 'L', F, tent, wall); K.face(low, 'F', F, () => F + E + IN * R.pitch, wall); K.face(low, 'L', F, tent, wall, [0]);
    K.box(0.2, E + 0.1, 0.2, -hu + 0.12, F + E / 2, hv - 0.12, DK); K.box(S + hu, 0.2, 0.16, (S - hu) / 2, F + E - 0.06, hv - 0.1, DK);
    K.door(low, 'F', -hu + 1.15, F, 1.7, 2, DK, T(92, 62, 50), 2, 0.6);
    for (const u of [-0.7, 1.9]) { K.win(side, 'F', u, F + 1.4, 2, 1.1, DK, 2); K.quad(side, 'F', u - 1.1, u + 1.1, F + 0.74, F + 0.84, 0.07, PALE); }
    K.wins(all, 'B', F + 1.45, 3, 1.7, 0.95, PALE);
    K.steps(-hu + 1.15, hv, F, STONE, 2.2);
    K.flue(1.6, -1.8, F + 3, F + 5.2);
    return K.sign(side, 'F', S + 0.75, F + 1.75, 1.1, 0.42, true);
  },
  'ヒュッテ大槍:tail'(K, info) {
    const r = oyariBlock(K, info), { F, hu } = K;
    // 端の先の作業台と水タンク（写真。数と大きさは推定）
    const d: Rect = { u0: -hu - 6.4, u1: -hu - 0.3, v0: -2.2, v1: 1.6 };
    K.deck(d, F - 0.1, { rail: ['L', 'B'], col: WITHER });
    for (const [i, u] of [-1.4, -3.1, -4.8].entries()) { K.tube(-hu + u, -1, F - 0.08, F + 2.1, 0.76, mul(SILVER, 0.94 + 0.04 * i), 16); K.P.add(new THREE.ConeGeometry(0.8, 0.2, 16).translate(-hu + u, F + 2.2, -1), mul(SILVER, 0.86)); }
    for (const u of [-1.2, -2.6]) K.tube(-hu + u, 0.75, F - 0.08, F + 0.95, 0.5, C(66, 104, 150), 14);
    K.door(r, 'F', 0, F, 0.95, 1.95, PALE, mul(P0(info.site.wall), 0.8), 1, 0.3);
    return undefined;
  },
  ヒュッテ大槍(K, info) {
    const r = oyariBlock(K, info), { F, hu } = K, p = info.def.part;
    if (p === 'east') { for (const u of [-1.8, 2.1]) { K.win(r, 'F', u, F + 1.4, 2.6, 1.15, PALE, u > 0 ? 4 : 2); } K.wins(r, 'B', F + 1.45, 3, 1.7, 0.95, PALE); }
    else if (p === 'west') { K.win(r, 'F', -3.6, F + 1.35, 1.2, 1.25, PALE); K.door(r, 'F', 3.4, F, 0.95, 1.95, PALE, mul(P0(info.site.wall), 0.8), 1, 0.5); K.wins(r, 'B', F + 1.45, 4, 1.7, 0.95, PALE); K.quad(r, 'F', -hu, hu, F, F + 0.7, 0.04, T(92, 100, 112)); K.seats(T(66, 58, 54)); }
    else { K.win(r, 'F', 0.4, F + 1.9, 0.7, 0.6, PALE, 1); K.win(r, 'B', 0, F + 1.45, 1.6, 0.95, PALE); K.wins(r, 'R', F + 1.5, 2, 1.4, 0.9, PALE); }
    return undefined;
  },

  // ヒュッテ西岳：からし色の横板の平屋。正面は北の妻で、まん中に黒い板戸と格子の窓。棟は東へ寄り、東の低い屋根の北の端が、柱で受ける玄関のひさし。
  // 屋根の角を、斜めの赤い棒で地面に留める。西に水タンク、北に石積み
  'ヒュッテ西岳:main'(K, info) {
    const { F, hu, hv } = K, MUS = P0(info.site.wall), DK = T(66, 50, 42), RED = T(158, 52, 56), wall: Skin = { mat: 'board', col: MUS, corner: mul(MUS, 0.7), bh: 0.22 }, R: RoofDef = { col: P0(info.site.roof), edge: RED, pitch: 0.5, along: 'v', ov: 0.5 };
    const N0: Rect = { u0: -2.5, u1: hu, v0: -4.8, v1: hv }, S0: Rect = { u0: -hu + 0.2, u1: 2.9, v0: -hv, v1: -4.8 }, lean: Rect = { u0: -hu + 0.2, u1: -2.5, v0: -4.8, v1: 3.4 }, porch: Rect = { ...lean, v0: 3.4, v1: 5.6 }, W0: Rect = { u0: 2.9, u1: hu, v0: -7.8, v1: -4.8 };
    for (const q of [N0, S0, { ...lean, v1: porch.v1 }, W0]) K.stone(q, F, 0.12);
    K.mass(N0, F, 2.15, wall, { ...R, at: 0.7 });
    K.mass(S0, F, 2.2, wall, { ...R, shed: 'L', pitch: 0.17 }, ['F']);
    K.mass(W0, F, 2.1, { ...wall, mat: 'vboard' }, { ...R, col: T(196, 98, 70), shed: 'R', pitch: 0.2, ov: 0.25 }, ['F', 'L']);
    // 東の低い屋根：玄関のひさしまで 1 枚で続く
    for (const [f, q] of [['L', lean], ['F', lean]] as [Side, Rect][]) K.face(q, f, F, f === 'L' ? () => F + 2.15 : (u) => F + 2.15 + (u - lean.u0) * 0.2, wall);
    K.roof({ ...lean, v1: porch.v1 }, F + 2.15, { ...R, shed: 'L', pitch: 0.2, ov: 0.4 });
    for (const u of [porch.u0 + 0.12, (porch.u0 + porch.u1) / 2]) K.box(0.16, 2.2, 0.16, u, F + 1.1, porch.v1 - 0.12, MUS);
    K.box(porch.u1 - porch.u0, 0.18, 0.14, (porch.u0 + porch.u1) / 2, F + 2.12, porch.v1 - 0.12, mul(MUS, 0.85));
    K.door(lean, 'F', lean.u0 + 1.05, F, 1.6, 2, DK, DK, 2, 0.86);
    K.steps((porch.u0 + porch.u1) / 2, porch.v1, F, STONE, 2.4);
    // 案内の地図の板（玄関の右の壁。絵は架空の色面だけ）
    K.quad({ ...N0, u0: -2.5 }, 'L', 3.7, 5.1, F + 0.9, F + 1.85, 0.05, C(52, 54, 56)); K.quad({ ...N0, u0: -2.5 }, 'L', 4.1, 5, F + 0.98, F + 1.7, 0.06, C(112, 150, 104));
    // 北の妻
    K.quad(N0, 'F', 0.5, 2.3, F + 0.05, F + 2.7, 0.03, DK); K.quad(N0, 'F', 0.6, 2.2, F + 0.1, F + 1.45, 0.045, C(48, 44, 42)); K.win(N0, 'F', 1.4, F + 2.05, 1.5, 1, C(200, 196, 184), 4);
    K.wins(N0, 'R', F + 1.35, 4, 1.5, 0.85, DK); K.wins(lean, 'L', F + 1.35, 2, 1.5, 0.9, DK); K.wins(S0, 'L', F + 1.35, 2, 1.4, 0.9, DK); K.wins(S0, 'B', F + 1.4, 3, 1.4, 0.95, DK);
    // 屋根を留める赤い棒
    for (const [u, v, a, b] of [[hu + 0.45, hv + 0.35, hu + 1.3, hv + 0.6], [hu + 0.45, 3, hu + 1.4, 3], [hu + 0.45, -2.2, hu + 1.4, -2.2], [-2.95, hv + 0.4, -3.3, hv + 0.9], [-hu - 0.15, 1.5, -hu - 0.9, 1.5], [-hu - 0.15, -5, -hu - 0.9, -5], [-hu - 0.15, -hv, -hu - 0.9, -hv - 0.2]]) K.bar([u, F + 2.25, v], [a, K.g(a, b) - 0.1, b], 0.07, 0.07, RED);
    // 北の砂地を受ける石積み、西の水タンクの列
    for (let u = -2.4; u < 6.3; u += 2.2) { const q: Rect = { u0: u, u1: u + 2.2, v0: 12.2, v1: 13 }; K.stone(q, Math.max(F + 0.95, K.g(u + 1.1, 13.6) + 0.25) + 0.12 * hash2(Math.round(u * 3), 4, 64), 0); }
    for (const v of [-3, -0.6]) { const y = K.g(8.3, v); K.box(1.7, 1.7, 2, 8.3, y + 0.95, v, C(226, 228, 226)); K.box(1.76, 0.1, 2.06, 8.3, y + 1.82, v, C(204, 208, 206)); for (const s of [-0.5, 0.5]) K.box(1.74, 1.7, 0.05, 8.3, y + 0.95, v + s, C(196, 200, 200)); }
    K.seats(T(186, 74, 62));
    K.flue(0.9, -3.6, F + 4.2, F + 5.6);
    return K.sign(lean, 'F', lean.u0 + 2.35, F + 1.75, 0.8, 0.3, true);
  },
  // 南の別棟：灰色の壁に赤い屋根。西の角に黒い箱形の物置
  'ヒュッテ西岳:annex'(K, info) {
    const r = plainBlock(K, info, { mat: 'plain', col: C(184, 188, 190), corner: C(160, 164, 166) }, P0(info.site.roof), T(66, 50, 42), T(158, 52, 56)), { F, hu, hv } = K;
    const q: Rect = { u0: hu - 3, u1: hu - 0.4, v0: hv + 0.05, v1: hv + 1.9 };
    K.stone(q, F - 0.05, 0); K.mass(q, F - 0.05, 2, { mat: 'vboard', col: T(58, 46, 42) }, { col: T(120, 92, 80), edge: T(58, 46, 42), pitch: 0.1, along: 'u', shed: 'F', ov: 0.15, th: 0.08 });
    K.door(r, 'F', -1.6, F, 0.95, 1.95, T(66, 50, 42), T(96, 76, 62), 1, 0.3); K.steps(-1.6, hv, F, STONE);
    return undefined;
  },
  'ヒュッテ西岳:wc'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, DK = T(86, 58, 46);
    K.stone(r, F);
    K.mass(r, F, 2.15, { mat: 'board', col: DK, corner: mul(DK, 0.75) }, { col: P0(info.site.roof), edge: T(158, 52, 56), pitch: 0.45, along: 'u', ov: 0.4 });
    for (const u of [-3, -1.5, 1.4, 2.9]) K.door(r, 'F', u, F, 0.8, 1.9, mul(DK, 0.7), mul(DK, 1.25), 1, 0);
    for (const u of [-2.2, 2.2]) K.win(r, 'B', u, F + 1.7, 0.9, 0.4, PALE);
    K.steps(-2.2, hv, F, STONE, 2.4); K.steps(2.1, hv, F, STONE, 2.4);
    return undefined;
  },

  // 大天荘の本館：黒に近い焦げ茶の横板の 2 階建て。広場に向くのは妻で、2 階に窓 2 つと太陽光パネル、1 階に小さな張り出し。
  // 左（南西）に片流れの低い張り出しと、柱で受けるひさし。その奥の赤い戸が入口
  '大天荘:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = P0(info.site.wall), wall: Skin = { mat: 'board', col: BR, corner: mul(BR, 0.75), bh: 0.2 }, R: RoofDef = { col: P0(info.site.roof), edge: PALE, pitch: 0.34, along: 'v', ov: 0.55, th: 0.12 };
    const L = DAITENSO_LEAN, lean: Rect = { u0: -hu - L.w, u1: -hu, v0: L.v0, v1: L.v1 }, RD = T(142, 58, 56);
    K.stone(r, F); K.stone(lean, F);
    K.mass(r, F, 5.2, wall, R);
    K.mass(lean, F, 2.35, wall, { ...R, shed: 'L', pitch: 0.24, ov: 0.35 }, ['R']);
    for (const u of [-0.6, 2.9]) { K.win(r, 'F', u, F + 4.15, 1.4, 1.15, PALE); K.win(r, 'F', u + 0.5, F + 1.5, u > 0 ? 1.7 : 1.9, 1.1, PALE); }
    const bay: Rect = { u0: -3.4, u1: -1.6, v0: hv, v1: hv + 0.9 };
    K.stone(bay, F - 0.05, 0.05); K.mass(bay, F, 2.55, wall, { ...R, shed: 'F', pitch: 0.14, ov: 0.2, th: 0.08 }, ['B']); K.win(bay, 'F', -2.5, F + 1.65, 1, 0.8, PALE);
    K.quad(r, 'F', -0.1, 1.5, F + 5.35, F + 6.1, 0.09, C(28, 38, 62)); for (let i = 1; i < 4; i++) K.quad(r, 'F', -0.1 + i * 0.4 - 0.01, -0.1 + i * 0.4 + 0.01, F + 5.35, F + 6.1, 0.1, SILVER);
    for (const f of ['L', 'R'] as Side[]) K.wins(r, f, F + 4.2, 3, 1.9, 1.05, PALE); K.wins(r, 'R', F + 1.45, 4, 1.6, 0.9, PALE); K.wins(r, 'B', F + 4.2, 2, 1.5, 1, PALE);
    // 入口のひさしと、奥の赤い戸
    const p: Rect = { u0: lean.u0 - 3, u1: lean.u0, v0: 1.2, v1: L.v1 - 0.4 }, back: Rect = { ...p, v0: -1.2, v1: 1.2 };
    K.roof({ ...p, v0: -1.2 }, F + 2.3, { col: T(76, 62, 58), edge: T(58, 46, 42), pitch: 0.06, along: 'v', shed: 'L', ov: 0.2, th: 0.1 });
    for (const u of [p.u0 + 0.1, (p.u0 + p.u1) / 2]) { const y = K.g(u, p.v1 - 0.1); K.box(0.16, F + 2.35 - y + 0.2, 0.16, u, (F + 2.35 + y - 0.2) / 2, p.v1 - 0.1, BR); }
    K.stone({ ...p, v0: -1.2 }, F - 0.04, 0.05); for (const f of ['F', 'B', 'L'] as Side[]) K.face(back, f, F - 0.1, () => F + 2.32, { mat: 'vboard', col: RD });
    K.door(back, 'F', (p.u0 + p.u1) / 2, F, 1.7, 2, mul(RD, 0.7), RD, 2, 0.5);
    K.steps((p.u0 + p.u1) / 2, p.v1, F, STONE, 2.6);
    // 裏の丸い水タンク（白と青）
    for (const [u, v, rad, c] of [[-2.4, -hv - 4.4, 1.75, C(226, 230, 232)], [-3.2, -hv - 1.4, 1.2, C(120, 164, 200)]] as [number, number, number, THREE.Color][]) if (K.td(u, v) > rad + 0.8) { const y = K.g(u, v); K.tube(u, v, y - 0.4, y + 1.6, rad, c, 18); K.P.add(new THREE.SphereGeometry(rad, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.3, 1).translate(u, y + 1.6, v), mul(c, 0.96)); }
    K.seats(T(120, 118, 122));
    return K.sign(lean, 'F', -hu - 1.35, F + 1.45, 1.35, 0.46, true);
  },
  // 大天荘の南の棟：急な赤い屋根が地面の近くまで下りる。まわりは石積み
  '大天荘:south'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = P0(info.site.wall), wall: Skin = { mat: 'board', col: BR, corner: mul(BR, 0.75), bh: 0.2 };
    K.stone(r, F);
    K.mass(r, F, 1.45, wall, { col: P0(info.site.roof), edge: T(150, 62, 58), pitch: 0.5, along: 'v', ov: 0.5 });
    K.win(r, 'F', 3.6, F + 1.35, 1.7, 0.95, PALE, 4); K.win(r, 'F', -3.4, F + 1.35, 1.7, 0.95, PALE, 4); K.win(r, 'F', 0, F + 3.3, 1, 0.9, PALE);
    // 屋根裏の窓の前の小さなベランダ
    K.box(3, 0.1, 1, 0, F + 2.5, hv + 0.5, mul(BR, 1.1)); for (const u of [-1.45, -0.7, 0, 0.7, 1.45]) K.box(0.07, 0.8, 0.07, u, F + 2.9, hv + 0.95, BR); K.box(3, 0.08, 0.08, 0, F + 3.28, hv + 0.95, BR); for (const s of [-1.3, 1.3]) K.bar([s, F + 1.7, hv + 0.05], [s, F + 2.45, hv + 0.85], 0.1, 0.1, BR);
    K.win(r, 'B', 0, F + 3, 1, 0.8, PALE);
    for (const q of [{ u0: -hu - 1.5, u1: -hu - 0.75, v0: -hv - 1, v1: hv }, { u0: -hu - 1.5, u1: hu, v0: -hv - 1.6, v1: -hv - 0.9 }]) K.stone(q, F + 1, 0);
    return undefined;
  },
  大天荘(K, i) { const m = P0(i.site.wall); plainBlock(K, i, { mat: 'board', col: m, corner: mul(m, 0.75) }, P0(i.site.roof), PALE, PALE); return undefined; },

  // 大天井ヒュッテの本館：黒い横板。軒の下に高い窓が並ぶ。東の妻の窓は明るい板でふさいである
  '大天井ヒュッテ:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BK = P0(info.site.wall), R: RoofDef = { col: P0(info.site.roof), edge: T(150, 52, 48), pitch: 0.36, along: 'u', ov: 0.5 };
    K.stone(r, F);
    K.mass(r, F, 4, { mat: 'board', col: BK, corner: mul(BK, 0.7), bh: 0.2 }, R);
    K.wins(r, 'F', F + 3.55, 6, 1.5, 0.55, C(96, 88, 80)); K.wins(r, 'B', F + 2.9, 4, 1.4, 0.9, C(96, 88, 80)); K.wins(r, 'L', F + 2.9, 2, 1.4, 0.9, C(96, 88, 80));
    const TAN = T(214, 178, 136);
    for (const v of [-2.2, 1.6]) for (const y of [1.35, 3.1]) K.quad(r, 'R', v - 0.85, v + 0.85, F + y - 0.45, F + y + 0.45, 0.05, TAN);
    // 裏の斜面の、丸太の土留め
    for (let i = 0; i < 4; i++) { const v = -hv - 1.5 - i * 0.9, y = K.g(4, v) + 0.1; K.P.add(new THREE.CylinderGeometry(0.11, 0.11, 6.4, 7).rotateZ(Math.PI / 2).translate(4.6, y, v), mul(LOG, 0.8)); for (const u of [1.8, 4.6, 7.4]) K.tube(u, v + 0.16, y - 0.5, y + 0.2, 0.06, mul(LOG, 0.7), 6); }
    K.flue(-5.6, -1.6, F + 4.6, F + 6.6);
    return undefined;
  },
  // 前の低い張り出し：窓 4 枚。東の角は、明るい木を張った玄関（柱 1 本でひさしを受ける）
  '大天井ヒュッテ:front'(K, info) {
    const { F, hu, hv } = K, BK = P0(info.site.wall), OAK = T(214, 156, 72), wall: Skin = { mat: 'board', col: BK, corner: mul(BK, 0.7), bh: 0.2 }, U = hu - 2.5, V = 0.3, P = 0.17, R: RoofDef = { col: P0(info.site.roof), edge: T(164, 58, 54), pitch: P, along: 'u', shed: 'F', ov: 0.4, th: 0.16 };
    const all: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, a: Rect = { ...all, u1: U }, b: Rect = { ...all, u0: U, v1: V }, top = (v: number) => F + 2.35 + (hv - v) * P;
    K.stone(all, F);
    K.face(a, 'F', F, () => top(hv), wall); K.face(all, 'L', F, top, wall); K.face(b, 'R', F, top, wall);
    const inside: Skin = { mat: 'board', col: OAK, k: 0.94, bh: 0.16 };
    K.face({ ...a, v0: V }, 'R', F, top, inside); K.face(b, 'F', F, () => top(V), inside);
    K.W.poly([[U, top(hv) - 0.05, hv], [hu, top(hv) - 0.05, hv], [hu, top(V) - 0.05, V], [U, top(V) - 0.05, V]], [0, -1, 0], mul(OAK, 0.9));
    K.roof(all, F + 2.35, R);
    K.box(0.22, 2.4, 0.22, hu - 0.14, F + 1.2, hv - 0.14, OAK);
    // 玄関の戸（張り出しの部屋の東の面）
    const m = (V + hv) / 2 + 0.1; K.door({ ...a, v0: V }, 'R', m, F, 1.7, 2, mul(OAK, 0.8), OAK, 2, 0.8); for (const y of [0.75, 1.25]) K.quad({ ...a, v0: V }, 'R', m - 0.8, m + 0.8, F + y, F + y + 0.06, 0.075, OAK);
    for (let i = 0; i < 4; i++) K.win(a, 'F', -hu + 1 + i * 1.75, F + 1.4, 1.45, 1.1, C(120, 116, 110), 2);
    K.win(b, 'R', -1.2, F + 1.5, 0.9, 0.8, PALE);
    K.steps(hu - 1.2, hv, F, STONE, 2);
    K.seats(T(132, 112, 96));
    return K.sign(b, 'F', hu - 1.2, F + 1.62, 1, 0.42, true);
  },
  大天井ヒュッテ(K, i) { const m = P0(i.site.wall); plainBlock(K, i, { mat: 'board', col: m, corner: mul(m, 0.7) }, P0(i.site.roof), C(96, 88, 80), T(150, 52, 48)); return undefined; },
  // 岳沢小屋の受付の棟：赤茶の横板の平屋。屋根はほぼ平らで、赤いふちの中に白い板。正面に、柱 4 本と透明の波板のひさし、右の柱に縦の名札
  '岳沢小屋:main'(K, info) {
    const { F, hu, hv } = K, BR = P0(info.site.wall), RED = P0(info.site.roof), FR = C(58, 42, 34), WD = T(150, 82, 56), wall: Skin = { mat: 'board', col: BR, corner: mul(BR, 0.76), bh: 0.18 }, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, P = 0.08, E = 2.5;
    K.stone(r, F);
    K.mass(r, F, E, wall, { col: RED, edge: mul(RED, 0.82), pitch: P, along: 'v', shed: 'L', ov: 0.35, th: 0.16 });
    // 屋根の白い所
    if (!K.winter) { const y = (u: number) => F + E + 0.23 + (u + hu) * P; K.W.poly([[-hu + 0.7, y(-hu + 0.7), hv - 1.2], [hu - 0.4, y(hu - 0.4), hv - 1.2], [hu - 0.4, y(hu - 0.4), -hv + 0.3], [-hu + 0.7, y(-hu + 0.7), -hv + 0.3]], [0, 1, 0], C(224, 222, 214)); }
    K.door(r, 'F', -1.75, F, 2, 2.02, FR, C(44, 36, 32), 2, 0.86); K.door(r, 'F', 0.85, F, 0.95, 2, FR, C(52, 38, 32), 1, 0);
    K.quad(r, 'F', -0.45, 0.15, F + 1.1, F + 1.85, 0.05, C(226, 220, 204)); K.quad(r, 'F', -3.4, -2.95, F + 1.2, F + 1.6, 0.05, C(230, 228, 220));
    K.win(r, 'F', 2.7, F + 1.5, 0.75, 0.6, FR); K.win(r, 'F', 3, F + 2.58, 0.8, 0.5, FR);
    for (const v of [-2.6, 0, 2.6]) K.win(r, 'L', v, F + 1.5, 1.5, 0.95, FR);
    K.wins(r, 'B', F + 1.6, 1, 1.2, 0.8, FR);
    // ひさし：柱 4 本、垂木、透明の波板
    const v1 = hv + 1.5, y0 = F + 2.24, y1 = F + 2.4, a = -hu + 0.15, b = 1.75;
    for (const u of [a, -1.1, b]) { K.box(0.13, y0 - F + 0.2, 0.13, u, (y0 + F) / 2 - 0.1, v1, WD); K.box(0.24, 0.2, 0.24, u, F - 0.12, v1, C(196, 194, 188)); }
    K.box(0.13, y0 - F, 0.13, b, (y0 + F) / 2, hv + 0.1, WD);
    K.bar([a - 0.2, y0, v1], [b + 0.5, y0, v1], 0.14, 0.16, WD);
    for (let u = a; u <= b + 0.36; u += 0.52) K.bar([u, y0 + 0.1, v1 + 0.3], [u, y1 + 0.06, hv], 0.06, 0.1, mul(WD, 0.94));
    K.slab([a - 0.25, y0 + 0.2, v1 + 0.35], [b + 0.6, y0 + 0.2, v1 + 0.35], [b + 0.6, y1 + 0.16, hv], [a - 0.25, y1 + 0.16, hv], { col: C(206, 212, 212), edge: C(176, 182, 182), pitch: 0.1, along: 'u', th: 0.03, seam: 0.16 }, [true, false, false, false]);
    // 戸の前の板の段と、壁ぎわの長いす
    K.box(3.1, 0.12, 0.8, -1.7, F - 0.05, hv + 0.42, WD);
    if (K.open) { K.box(1.5, 0.06, 0.32, -0.15, F + 0.42, hv + 0.34, WD); for (const u of [-0.7, 0.4]) K.box(0.08, 0.42, 0.26, u, F + 0.2, hv + 0.34, mul(WD, 0.8)); }
    // 石畳の山側の石垣と、その足もとの長い角材
    const [wu, wa, wb, wh] = DAKESAWA.wall, S = F - 0.2;
    K.stone({ u0: wu - 0.35, u1: wu + 0.35, v0: wa, v1: wb }, S + wh, 0);
    K.bar([wu - 0.62, S + 0.4, wa + 0.4], [wu - 0.62, S + 0.4, wb - 0.2], 0.3, 0.16, WD); for (const v of [wa + 0.7, (wa + wb) / 2, wb - 0.5]) K.box(0.34, 0.36, 0.3, wu - 0.62, S + 0.16, v, STONE);
    // 上の棟へ上がる木の階段と手すり
    const [sv, s0, s1, sh] = DAKESAWA.stair, sy = S + wh - 0.3, n = 11;
    for (let i = 0; i < n; i++) K.box((s1 - s0) / n + 0.06, 0.06, 0.95, s0 + ((s1 - s0) * (i + 0.5)) / n, sy + (sh * (i + 1)) / n, sv, mul(WD, 0.9));
    for (const v of [sv - 0.5, sv + 0.5]) { K.bar([s0, sy - 0.05, v], [s1, sy + sh - 0.05, v], 0.07, 0.24, mul(WD, 0.78)); K.bar([s0, sy + 0.95, v], [s1, sy + sh + 0.95, v], 0.06, 0.06, FR); for (const k of [0, 0.5, 1]) K.box(0.06, 0.95, 0.06, s0 + (s1 - s0) * k, sy + sh * k + 0.48, v, FR); }
    K.seats(T(176, 104, 62));
    return K.sign({ ...r, v1: v1 - 0.02 }, 'F', b, F + 1.5, 0.3, 1.25, true);
  },
  '岳沢小屋:west'(K, info) {
    const { F, hu, hv } = K, BR = P0(info.site.wall), RED = P0(info.site.roof), FR = C(58, 42, 34), r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv };
    K.stone(r, F);
    K.mass(r, F, 2.5, { mat: 'board', col: BR, corner: mul(BR, 0.76), bh: 0.18 }, { col: RED, edge: mul(RED, 0.82), pitch: 0.08, along: 'u', shed: 'F', ov: 0.35, th: 0.16 });
    K.wins(r, 'F', F + 1.5, 2, 1.5, 0.95, FR); K.wins(r, 'L', F + 1.5, 2, 1.2, 0.9, FR);
    K.flue(-1.4, -1.8, F + 2.6, F + 4.6);
    return undefined;
  },
  // 石垣の上の 2 棟：明るい赤茶の横板、暗い赤の片流れの屋根。谷側に、広い引き違いの窓が並ぶ
  '岳沢小屋:up'(K, info) { dakesawaUpper(K, info, [-4.4, -2.2, 0.2, 2.6], 4.7); return undefined; },
  '岳沢小屋:east'(K, info) { dakesawaUpper(K, info, [-4.3, -0.6, 3.2], -5); return undefined; },
  岳沢小屋(K, i) { const m = P0(i.site.wall); plainBlock(K, i, { mat: 'board', col: i.def.part === 'store' ? C(214, 212, 204) : m, corner: mul(m, 0.76), bh: 0.18 }, P0(i.def.roof ?? i.site.roof), C(58, 42, 34)); return undefined; },
  // 蝶ヶ岳ヒュッテの西の棟：赤茶の横板の 2 階建て。北の妻に、濃い緑の手すり（たすき掛け）のベランダと、大きな窓
  '蝶ヶ岳ヒュッテ:west'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = P0(info.site.wall), FR = T(150, 124, 92), GR = C(38, 58, 52);
    K.stone(r, F);
    K.mass(r, F, 4.9, { mat: 'board', col: BR, corner: mul(BR, 0.72), bh: 0.2 }, { col: P0(info.site.roof), edge: T(150, 52, 54), pitch: 0.34, along: 'v', ov: 0.45, th: 0.16 });
    K.win(r, 'F', 0, F + 5.75, 1.7, 0.75, FR, 2); K.win(r, 'F', -3.9, F + 4.1, 1.3, 1.05, FR, 2); K.win(r, 'F', 3.9, F + 4.1, 1.3, 1.05, FR, 2);
    K.door(r, 'F', 0, F + 2.85, 1.8, 1.95, FR, FR, 2, 0.92);
    K.win(r, 'F', -3, F + 1.5, 2.6, 1.1, FR, 3); K.win(r, 'F', 2, F + 1.5, 2.2, 1.1, FR, 2);
    // ベランダ
    const D: Rect = { u0: -3.4, u1: 4.9, v0: hv, v1: hv + 1.5 }, y = F + 2.8, n = 5;
    K.box(D.u1 - D.u0, 0.14, 1.5, (D.u0 + D.u1) / 2, y - 0.07, hv + 0.75, mul(GR, 1.3));
    for (let i = 0; i <= n; i++) {
      const u = D.u0 + ((D.u1 - D.u0) * i) / n, v = D.v1 - 0.06, g = K.g(u, v);
      K.box(0.12, y + 0.95 - g + 0.2, 0.12, u, (y + 0.95 + g - 0.2) / 2, v, GR);
      if (i < n) { const w = u + (D.u1 - D.u0) / n; K.bar([u, y + 0.1, v], [w, y + 0.85, v], 0.06, 0.07, GR); K.bar([u, y + 0.85, v], [w, y + 0.1, v], 0.06, 0.07, GR); }
      K.bar([u, y - 0.75, hv + 0.05], [u, y - 0.12, v - 0.1], 0.08, 0.1, GR);
    }
    for (const h of [0.08, 0.92]) { K.bar([D.u0, y + h, D.v1 - 0.06], [D.u1, y + h, D.v1 - 0.06], 0.08, 0.1, GR); for (const u of [D.u0, D.u1]) K.bar([u, y + h, hv], [u, y + h, D.v1 - 0.06], 0.08, 0.1, GR); }
    K.wins(r, 'R', F + 1.6, 3, 1.4, 0.95, FR); K.wins(r, 'R', F + 4.1, 3, 1.4, 0.95, FR); K.win(r, 'B', -2.6, F + 5.3, 0.9, 0.7, FR); K.win(r, 'B', 2.6, F + 5.3, 0.9, 0.7, FR);
    K.flue(-hu + 0.4, hv + 0.35, F, F + 6.4, SILVER, 0.13);
    return undefined;
  },
  // 西の棟の南の低い差し掛け：灰色の片流れの屋根に、太陽光の板が 4 枚ずつ 3 列
  '蝶ヶ岳ヒュッテ:lean'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = P0(info.site.wall), P = 0.2, E = 2.1;
    K.stone(r, F);
    K.mass(r, F, E, { mat: 'board', col: BR, corner: mul(BR, 0.72), bh: 0.2 }, { col: P0(info.def.roof!), edge: C(84, 84, 90), pitch: P, along: 'u', shed: 'F', ov: 0.3 }, ['B']);
    K.wins(r, 'F', F + 1.35, 3, 1.3, 0.8, T(150, 124, 92));
    if (!K.winter) for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) { const u = -hu + 1.4 + i * 3.1 + (j % 2) * 1.35, v = hv - 1.3 - Math.floor(j / 2) * 1.9, y = F + E + 0.28 + (hv - v) * P; K.P.add(new THREE.BoxGeometry(1.28, 0.05, 1.8).rotateX(Math.atan(P)).translate(u, y, v), C(48, 58, 84)); }
    return undefined;
  },
  // まん中の 2 階建て：棟は東西。東の妻に、赤い切妻の玄関。北は 1 階の屋根が前へ出て、戸の横に縦の名札
  '蝶ヶ岳ヒュッテ:mid'(K, info) {
    const { F, hu, hv } = K, all: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, N0 = hu - 3.4, r: Rect = { ...all, u1: N0 }, low: Rect = { ...all, u0: N0 }, BR = P0(info.site.wall), RD = P0(info.site.roof), FR = T(150, 124, 92);
    const wall: Skin = { mat: 'board', col: BR, corner: mul(BR, 0.72), bh: 0.2 }, R: RoofDef = { col: RD, edge: mul(RD, 0.86), pitch: 0.3, along: 'v', ov: 0.4, th: 0.14 };
    K.stone(all, F);
    // 棟は北寄り（南の屋根が長い）
    K.mass(r, F, 4.3, { ...wall, mat: 'vboard', k: 0.84 }, { ...R, at: N0 - 4 });
    K.mass(low, F, 2.5, wall, { ...R, along: 'v', shed: 'R', pitch: 0.22, ov: 0.35 }, ['L']);
    K.win(r, 'F', -1.4, F + 3.6, 2.6, 0.75, T(120, 74, 54), 4); K.win(r, 'F', 2, F + 5, 0.8, 0.6, T(120, 74, 54), 1);
    K.wins(r, 'L', F + 3.5, 2, 1.4, 0.9, FR); K.wins(r, 'L', F + 1.4, 2, 1.3, 0.9, FR); K.win(r, 'R', 0, F + 3.75, 2.2, 0.6, FR, 3);
    K.door(low, 'R', 0.2, F, 1.9, 2, FR, T(96, 60, 48), 2, 0.7); K.quad(low, 'R', 1.5, 1.8, F + 0.8, F + 2.1, 0.08, T(176, 146, 104)); K.win(low, 'R', -1.9, F + 1.5, 1, 0.8, FR);
    K.flue(-1, -1.6, F + 5, F + 6.7);
    // 玄関
    const p = -1.9, w = 1.15, o = 1.7, y = F + 2.1;
    for (const s of [-1, 1]) {
      K.slab([p + s * (w + 0.35), y - 0.1, hv + o + 0.25], [p + s * (w + 0.35), y - 0.1, hv], [p, y + 0.95, hv], [p, y + 0.95, hv + o + 0.25], { col: RD, edge: RD, pitch: 0.7, along: 'v', th: 0.12 });
      K.box(0.2, 2.2, 0.2, p + s * w, F + 1.05, hv + o, T(170, 44, 44)); K.quad({ u0: p - w, u1: p + w, v0: hv, v1: hv + o }, s < 0 ? 'L' : 'R', hv, hv + o, F, y + 0.1, 0, mul(BR, 0.94));
    }
    const q: Rect = { u0: p - w, u1: p + w, v0: hv, v1: hv + o };
    K.box(2 * w, 0.14, o, p, F - 0.05, hv + o / 2, STONE); K.face(q, 'F', y - 0.02, (s) => y + 0.85 - Math.abs(s - p) * 0.72, wall, [p]);
    K.door({ ...q, v1: hv + 0.25 }, 'F', p, F + 0.02, 1.7, 1.98, mul(BR, 0.7), C(70, 74, 78), 2, 0.7);
    K.steps(p, hv + o, F, STONE, 2);
    return K.sign({ ...q, v1: hv + o + 0.02 }, 'F', p, y + 0.24, 1.35, 0.3);
  },
  // 北東の低い平屋：棟が北寄りの、ゆるい切妻。北の壁に窓が並ぶ
  '蝶ヶ岳ヒュッテ:ne'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = P0(info.site.wall), RD = P0(info.site.roof), FR = C(206, 200, 186);
    K.stone(r, F);
    K.mass(r, F, 2.3, { mat: 'board', col: BR, corner: mul(BR, 0.72), bh: 0.2 }, { col: RD, edge: mul(RD, 0.8), pitch: 0.2, along: 'u', at: hv - 4, ov: 0.45, th: 0.14 });
    K.wins(r, 'F', F + 1.85, 4, 1.9, 0.8, FR, 3); K.wins(r, 'B', F + 1.45, 3, 1.5, 0.85, FR); K.wins(r, 'R', F + 1.5, 2, 1.3, 0.9, FR);
    return undefined;
  },
  // 太陽光の板をのせた棟：白い壁、暗い赤の切妻
  '蝶ヶ岳ヒュッテ:solar'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, W = C(226, 222, 210), P = 0.22, E = 2.3, RD = P0(info.def.roof!);
    K.stone(r, F);
    K.mass(r, F, E, { mat: 'vboard', col: W, corner: C(196, 192, 180), k: 0.94 }, { col: RD, edge: mul(RD, 0.8), pitch: P, along: 'u', ov: 0.4 });
    K.win(r, 'F', -1.6, F + 1.5, 1.9, 0.85, C(90, 92, 96), 2); K.win(r, 'F', 2.6, F + 1.5, 1.9, 0.85, C(90, 92, 96), 2); K.door(r, 'L', 0.6, F, 0.9, 1.95, C(120, 122, 124), C(170, 168, 160), 1, 0.3); K.wins(r, 'B', F + 1.5, 2, 1.4, 0.8, C(90, 92, 96));
    if (!K.winter) for (const u of [-3.4, -0.5, 1.1, 3.6]) for (const k of [0, 1]) { const v = hv - 0.9 - k * 1.75; K.P.add(new THREE.BoxGeometry(u === -3.4 || u === 3.6 ? 2 : 1.45, 0.05, 1.65).rotateX(Math.atan(P)).translate(u, F + E + 0.3 + (hv - v) * P, v), C(34, 40, 62)); }
    return undefined;
  },
  // 東の端の低い物置：赤い波板の屋根。北の、離れた細長い棟は白い壁のトイレ（用途は推定）
  '蝶ヶ岳ヒュッテ:low'(K, info) { const BR = P0(info.site.wall); plainBlock(K, { ...info, def: { ...info.def, small: true } }, { mat: 'board', col: BR, corner: mul(BR, 0.72) }, P0(info.def.roof!), T(150, 124, 92), C(206, 150, 156)); return undefined; },
  '蝶ヶ岳ヒュッテ:wc'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, W = C(224, 222, 214), RD = P0(info.site.roof);
    K.stone(r, F);
    K.mass(r, F, 2.25, { mat: 'vboard', col: W, corner: C(190, 188, 180), k: 0.94 }, { col: RD, edge: mul(RD, 0.8), pitch: 0.42, along: 'u', ov: 0.35 });
    for (let i = 0; i < 6; i++) K.door(r, 'F', -hu + 1.2 + i * ((2 * hu - 2.4) / 5), F, 0.8, 1.9, C(150, 150, 146), T(156, 122, 88), 1, 0);
    for (let i = 0; i < 6; i++) K.win(r, 'B', -hu + 1.2 + i * ((2 * hu - 2.4) / 5), F + 1.8, 0.6, 0.35, C(150, 150, 146), 1);
    return undefined;
  },
  '蝶ヶ岳ヒュッテ:hut'(K) { const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, W = C(222, 222, 218); K.stone(r, F); K.mass(r, F, 1.9, { mat: 'plain', col: W, corner: C(180, 182, 184) }, { col: C(196, 200, 206), edge: C(170, 174, 180), pitch: 0.12, along: 'u', shed: 'F', ov: 0.15, th: 0.08 }); K.door(r, 'F', 0.5, F, 0.75, 1.65, C(150, 152, 156), C(200, 200, 196), 1, 0); K.tube(-hu + 0.2, 0, F + 2, F + 4.6, 0.03, SILVER, 6); return undefined; },

  // 常念小屋の本館：濃い赤茶の横板。奥に 2 階建ての長い棟（軒の下に横長の窓）、手前に屋根の低い張り出し。
  // 張り出しのまん中が、黒い縦板の引っこんだ玄関。左の端は、透明の波板の差し掛け
  '常念小屋:main'(K, info) {
    const { F, hu, hv } = K, all: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, V = 1.5, BR = P0(info.site.wall), RD = P0(info.site.roof), FR = C(196, 192, 178), BK = C(44, 40, 38), WD = T(176, 116, 70);
    const wall: Skin = { mat: 'board', col: BR, corner: mul(BR, 0.72), bh: 0.2 }, R: RoofDef = { col: RD, edge: mul(RD, 0.62), pitch: 0.32, along: 'u', ov: 0.5, th: 0.18 };
    const body: Rect = { ...all, v1: V }, wing: Rect = { u0: -6.6, u1: 10, v0: V, v1: hv }, D0 = -2.4, D1 = 2.4, back = hv - 1.3;
    K.stone(all, F);
    K.mass(body, F, 4.5, wall, R);
    for (let u = -hu + 1.9; u < hu - 1; u += 2.9) K.win(body, 'F', u, F + 3.95, 1.65, 0.6, FR, 2);
    K.wins(body, 'B', F + 3.8, 8, 1.7, 0.9, FR); K.wins(body, 'B', F + 1.5, 8, 1.7, 1.05, FR); for (const f of ['L', 'R'] as Side[]) { K.wins(body, f, F + 1.5, 2, 1.5, 1, FR); K.wins(body, f, F + 4, 2, 1.5, 0.8, FR); }
    for (const [a, b] of [[-hu, wing.u0], [wing.u1, hu]]) K.wins(body, 'F', F + 1.5, Math.max(1, Math.round((b - a) / 3)), 1.6, 0.95, FR, 2, a, b);
    // 張り出し：左右の部屋と、まん中の玄関
    const lean: RoofDef = { ...R, shed: 'F', pitch: 0.2, ov: 0.55 }, E = 2.45, top = (v: number) => F + E + (hv - v) * 0.2;
    for (const q of [{ ...wing, u1: D0 }, { ...wing, u0: D1 }]) { K.face(q, 'F', F, () => top(hv), wall); for (const f of ['L', 'R'] as Side[]) K.face(q, f, F, top, (f === 'R') === (q.u1 === D0) ? { mat: 'vboard', col: BK } : wall); }
    K.face({ ...wing, u0: D0, u1: D1, v1: back }, 'F', F, () => top(back), { mat: 'vboard', col: BK, k: 0.8 });
    K.roof(wing, F + E, lean);
    K.W.poly([[D0, top(hv) - 0.02, hv], [D1, top(hv) - 0.02, hv], [D1, top(back) - 0.02, back], [D0, top(back) - 0.02, back]], [0, -1, 0], mul(WD, 0.7));
    K.box(D1 - D0 + 0.3, 0.26, 0.18, 0, F + E - 0.06, hv - 0.05, mul(WD, 0.62));
    const eR: Rect = { ...wing, v1: back };
    K.door(eR, 'F', 0, F, 2, 2, WD, WD, 2, 0.5); K.quad(eR, 'F', -1.05, 1.05, F + 2.08, F + 2.4, 0.06, mul(WD, 1.05)); K.quad(eR, 'F', -1.95, -1.45, F + 0.55, F + 2.05, 0.07, T(204, 158, 92)); K.quad(eR, 'F', 1.35, 1.6, F + 0.9, F + 1.9, 0.07, T(150, 104, 64));
    K.win(wing, 'F', -4.4, F + 1.35, 1.7, 0.75, FR, 2); K.win(wing, 'F', 3.6, F + 1.4, 1.5, 0.9, FR, 2); K.wins(wing, 'F', F + 1.4, 2, 1.6, 0.9, FR, 2, 4.8, 10);
    // 透明の波板の差し掛け
    const g0 = -12.2, g1 = -6.7, gv = hv - 1.6;
    K.slab([g0, F + 2.2, gv], [g1, F + 2.2, gv], [g1, F + 2.95, V], [g0, F + 2.95, V], { col: C(196, 206, 206), edge: T(150, 116, 88), pitch: 0.2, along: 'u', th: 0.04, seam: 0.2 }, [true, false, false, true]);
    for (const u of [g0 + 0.1, (g0 + g1) / 2, g1 - 0.1]) { const y = K.g(u, gv - 0.1); K.box(0.12, F + 2.2 - y + 0.2, 0.12, u, (F + 2.2 + y - 0.2) / 2, gv - 0.1, mul(BR, 0.8)); }
    K.flue(6, -1, F + 5.6, F + 7.2);
    return undefined;
  },
  '常念小屋:aisle'(K, info) { const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = P0(info.site.wall), RD = P0(info.site.roof); K.stone(r, F); K.mass(r, F, 2, { mat: 'board', col: BR, corner: mul(BR, 0.72) }, { col: RD, edge: mul(RD, 0.62), pitch: 0.2, along: 'u', shed: 'F', ov: 0.3 }); K.wins(r, 'F', F + 1.2, 4, 1.2, 0.7, C(196, 192, 178)); return undefined; },
  // 南の、一段高い所の小さな 2 階建て：灰茶の壁と赤い屋根、入口の低いひさし
  '常念小屋:south'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, W = P0(info.def.wall!), RD = P0(info.site.roof), FR = C(196, 192, 178);
    K.stone(r, F);
    K.mass(r, F, 4, { mat: 'board', col: W, corner: mul(W, 0.72), bh: 0.24 }, { col: RD, edge: mul(RD, 0.62), pitch: 0.34, along: 'v', ov: 0.45 });
    K.slab([-hu, F + 2.1, hv + 1.2], [hu, F + 2.1, hv + 1.2], [hu, F + 2.55, hv], [-hu, F + 2.55, hv], { col: RD, edge: mul(RD, 0.62), pitch: 0.3, along: 'u', th: 0.1 });
    for (const s of [-1, 1]) { const u = s * (hu - 0.1), y = K.g(u, hv + 1.1); K.box(0.12, F + 2.1 - y + 0.1, 0.12, u, (F + 2.1 + y - 0.1) / 2, hv + 1.1, mul(BRN, 0.9)); }
    K.door(r, 'F', -0.8, F, 0.9, 1.95, FR, BRN, 1, 0.3); K.win(r, 'F', 0.9, F + 3.3, 1.3, 0.6, FR, 2);
    for (const y of [1.6, 3.2]) { K.wins(r, 'R', F + y, 3, 1, 0.5, FR); K.wins(r, 'L', F + y, 2, 1, 0.5, FR); }
    return undefined;
  },
  常念小屋(K, i) { const m = P0(i.site.wall); plainBlock(K, i, { mat: 'board', col: m, corner: mul(m, 0.72) }, P0(i.site.roof), C(196, 192, 178), mul(P0(i.site.roof), 0.62)); return undefined; },

  // ---- 双六・鏡平・三俣・ワサビ平・西穂（形と色は記録の写真、棟の位置は空中写真。窓の数と細かな寸法は推定）
  // 双六小屋の本館：朱色の丸太風の横板、東の端が寄棟。2 階は灰色の板と引き違いの窓が帯に並ぶ。北がわの西寄りに、小さな切妻の玄関
  '双六小屋:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, RED = P0(info.site.wall), RD = P0(info.site.roof), FR = T(96, 52, 42), GY = C(120, 116, 112);
    const wall: Skin = { mat: 'log', col: RED, corner: mul(RED, 0.72), bh: 0.2 }, R: RoofDef = { col: RD, edge: mul(RD, 0.6), pitch: 0.36, along: 'u', ov: 0.7, th: 0.16, hip: 'L' };
    K.stone(r, F);
    K.mass(r, F, 4.9, wall, R);
    const band = (f: Side, a: number, b: number) => {
      K.quad(r, f, a, b, F + 3.15, F + 4.55, 0.02, GY);
      const n = Math.max(1, Math.round((b - a) / 2.9)), w = (b - a) / n;
      for (let i = 0; i < n; i++) { K.win(r, f, a + (i + 0.5) * w, F + 3.85, 1.5, 1.1, FR, 2); K.quad(r, f, a + i * w - 0.07, a + i * w + 0.07, F + 3.1, F + 4.6, 0.04, RED); }
      K.quad(r, f, a, b, F + 3.02, F + 3.15, 0.05, mul(RED, 0.8)); K.quad(r, f, a, b, F + 4.55, F + 4.68, 0.05, mul(RED, 0.8));
    };
    band('F', -hu + 0.5, hu - 8.4); band('B', -hu + 0.5, hu - 0.5); band('L', -hv + 0.6, hv - 0.6);
    K.wins(r, 'B', F + 1.45, 8, 1.6, 1, FR); K.wins(r, 'L', F + 1.5, 3, 1.9, 0.95, FR); K.wins(r, 'F', F + 1.45, 4, 1.7, 1, FR, 2, -hu + 0.8, -0.6);
    // 玄関：3 m 出た切妻。左の壁にだいだい色の板、右の柱に縦の木の名札。左に緑の日よけの売店の窓
    const p = 4, w = 2.55, o = 1.3, y = F + 2.35, q: Rect = { u0: p - w, u1: p + w, v0: hv, v1: hv + o };
    K.box(2 * w + 0.6, 0.16, o + 2.4, p, F - 0.08, hv + (o + 2.4) / 2, STONE);
    for (const s of [-1, 1]) K.slab([p + s * (w + 0.75), y - 0.1, hv + o + 0.55], [p + s * (w + 0.75), y - 0.1, hv], [p, y + 0.85, hv], [p, y + 0.85, hv + o + 0.55], { col: RD, edge: mul(RED, 0.86), pitch: 0.3, along: 'v', th: 0.16 });
    K.face(q, 'F', y - 0.02, (s) => y + 0.78 - Math.abs(s - p) * 0.29, { mat: 'vboard', col: mul(RED, 0.94), k: 0.76 }, [p]);
    for (const [a, b] of [[p - w, p - 0.85], [p + 0.85, p + w]]) K.face({ ...q, u0: a, u1: b }, 'F', F, () => y, wall);
    for (const f of ['L', 'R'] as Side[]) K.face(q, f, F, () => y + 0.02, wall);
    for (const u of [p - w, p - 0.92, p + 0.92, p + w]) K.box(0.2, y - F, 0.2, u, (y + F) / 2, hv + o, mul(RED, 0.88));
    K.box(2 * w + 0.3, 0.2, 0.22, p, y, hv + o, mul(RED, 0.88));
    K.door({ ...q, v1: hv + 0.04 }, 'F', p, F, 1.6, 2.1, FR, T(96, 64, 44), 2, 0.8);
    K.quad(q, 'F', p - 2.3, p - 1.15, F + 0.05, F + 2.05, 0.05, T(226, 158, 40)); K.quad(q, 'F', p + 1.42, p + 1.78, F + 0.5, F + 2.15, 0.08, C(112, 104, 98));
    K.win(r, 'F', p - 4, F + 1.4, 1.7, 1, FR, 3); K.quad(r, 'F', p - 5, p - 3, F + 1.98, F + 2.16, 0.12, T(38, 128, 78));
    K.box(1.7, 0.08, 0.5, p - 4, F + 0.82, hv + 0.35, C(170, 160, 146)); for (const s of [-0.7, 0.7]) K.box(0.08, 0.8, 0.4, p - 4 + s, F + 0.42, hv + 0.35, C(120, 112, 104));
    K.flue(-6, -2, F + 6, F + 7.6);
    return K.sign(q, 'F', p, y + 0.36, 1.7, 0.3, true);
  },
  // 北へ折れた棟：本館の屋根とつながる。東の壁の 1・2 階に広い窓
  '双六小屋:arm'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, RED = P0(info.site.wall), RD = P0(info.site.roof), FR = T(96, 52, 42);
    K.stone(r, F);
    K.mass({ ...r, u0: -hu - 2.4 }, F, 4.9, { mat: 'log', col: RED, corner: mul(RED, 0.72), bh: 0.2 }, { col: RD, edge: mul(RD, 0.6), pitch: 0.36, along: 'u', ov: 0.7, th: 0.16, hip: 'R' }, ['L']);
    K.quad(r, 'F', -hu + 0.1, hu - 0.4, F + 3.15, F + 4.55, 0.02, C(120, 116, 112)); K.wins(r, 'F', F + 3.85, 2, 1.8, 1.1, FR, 2); K.win(r, 'F', -1.6, F + 1.45, 2, 1, FR, 3); K.wins(r, 'R', F + 3.85, 2, 1.7, 1, FR);
    return undefined;
  },
  // 売店とトイレ：片流れの波板の屋根の、朱色の小屋 2 つ（どちらがどちらかは推定）
  '双六小屋:shop'(K, info) { return sugoHut(K, info, true); },
  '双六小屋:wc'(K, info) { return sugoHut(K, info, false); },
  '双六小屋:west'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, RED = P0(info.site.wall), RD = P0(info.site.roof);
    K.stone(r, F); K.mass(r, F, 2.7, { mat: 'log', col: RED, corner: mul(RED, 0.72), bh: 0.2 }, { col: RD, edge: mul(RD, 0.6), pitch: 0.24, along: 'u', ov: 0.4 });
    K.wins(r, 'F', F + 1.7, 8, 1.3, 0.7, T(96, 52, 42)); K.wins(r, 'R', F + 1.5, 1, 1.4, 0.9, T(96, 52, 42));
    return undefined;
  },
  双六小屋(K, info) { const m = P0(info.site.wall), c = P0(info.def.roof ?? info.site.roof), r = plainBlock(K, info, { mat: 'log', col: m, corner: mul(m, 0.72), bh: 0.2 }, c, T(96, 52, 42), mul(c, 0.6)); K.door(r, 'F', K.hu - 2.2, K.F, 0.95, 1.95, T(96, 52, 42), T(120, 62, 44), 1, 0.3); return undefined; },

  // 鏡平山荘の本館（東から見た図。u は北）：棟は西寄りで、東の長い片側がゆるく下がる。南と北の妻に、屋根の傾きの下の横長の窓の列。
  // 南の妻の東寄りに、丸太の柱の差し掛けの玄関。東の軒を斜めの丸太が支える
  '鏡平山荘:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = P0(info.site.wall), RD = P0(info.site.roof), FR = T(74, 44, 34), LOG = T(168, 104, 70), M = -hv + 3, P = 0.26;
    K.stone(r, F);
    K.mass(r, F, 4.3, { mat: 'board', col: BR, corner: mul(BR, 0.7), bh: 0.24 }, { col: RD, edge: mul(RD, 0.62), pitch: P, along: 'u', at: M, ov: 0.55, th: 0.18 });
    for (const f of ['L', 'R'] as Side[]) {
      for (let i = 0; i < 5; i++) K.win(r, f, M + 0.6 + i * 1.62, F + 4.55 - i * 0.1, 1.45, 0.85, FR, 2);
      K.win(r, f, M - 1.2, F + 4.6, 1.1, 0.6, FR, 2);
    }
    K.wins(r, 'R', F + 1.4, 4, 1.7, 1, FR, 3); K.wins(r, 'F', F + 3.6, 6, 1.7, 0.8, FR, 2); K.wins(r, 'B', F + 3.7, 5, 1.5, 0.8, FR); K.wins(r, 'F', F + 1.45, 3, 1.7, 1, FR, 2, -hu + 0.5, 0.4);
    // 斜めの丸太
    for (let i = 0; i < 4; i++) { const u = -hu + 1 + i * 2.9, v = hv + 1.9, g = K.g(u, v); K.bar([u, F + 4.05, hv + 0.02], [u, g - 0.2, v], 0.26, 0.26, LOG); }
    // 玄関
    const a = hv - 5.2, b = hv - 0.2, o = 1.5, u1 = -hu - o, y = F + 2.35;
    K.slab([u1 - 0.3, y, a], [u1 - 0.3, y, b], [-hu, y + 0.55, b], [-hu, y + 0.55, a], { col: RD, edge: mul(RD, 0.62), pitch: 0.3, along: 'v', th: 0.14 });
    for (const v of [a + 0.15, (a + b) / 2, b - 0.15]) { const g = Math.min(F, K.g(u1, v)); K.box(0.2, y - g + 0.1, 0.2, u1, (y + g) / 2, v, LOG); }
    K.bar([u1, y - 0.12, a], [u1, y - 0.12, b], 0.18, 0.2, LOG); K.box(o, 0.14, b - a, -hu - o / 2, F - 0.07, (a + b) / 2, STONE);
    K.door(r, 'L', (a + b) / 2 + 0.3, F, 1.8, 2, FR, T(110, 66, 46), 2, 0.75); K.quad(r, 'L', a + 0.3, a + 1.2, F + 0.9, F + 1.9, 0.06, T(226, 222, 206));
    // 白い自動販売機（会社の印は付けない）
    K.box(0.75, 1.8, 1.05, -hu - 0.42, F + 0.9, b + 0.5, C(232, 232, 230)); K.box(0.02, 0.85, 0.85, -hu - 0.81, F + 1.25, b + 0.5, C(176, 196, 206), 0.6);
    K.flue(2, M - 0.4, F + 5.6, F + 7);
    return K.sign(r, 'L', (a + b) / 2 + 0.3, F + 3.15, 2.2, 0.36, true);
  },
  '鏡平山荘:lean'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = P0(info.site.wall), RD = P0(info.site.roof), FR = T(74, 44, 34), LOG = T(168, 104, 70);
    K.stone(r, F);
    K.mass(r, F, 2.3, { mat: 'board', col: BR, corner: mul(BR, 0.7), bh: 0.24 }, { col: RD, edge: mul(RD, 0.62), pitch: 0.24, along: 'u', shed: 'F', ov: 0.5 }, ['B']);
    K.wins(r, 'F', F + 1.5, 3, 2.1, 1, FR, 3); K.win(r, 'R', 0, F + 1.4, 1.3, 0.9, FR); K.win(r, 'L', 0, F + 1.4, 1.3, 0.8, FR);
    for (let i = 0; i < 4; i++) { const u = -hu + 0.4 + i * ((2 * hu - 0.8) / 3), v = hv + 1.3, g = K.g(u, v); K.bar([u, F + 2.25, hv + 0.02], [u, g - 0.2, v], 0.24, 0.24, LOG); }
    return undefined;
  },
  '鏡平山荘:link'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = P0(info.site.wall), RD = P0(info.site.roof), FR = T(74, 44, 34);
    K.stone(r, F); K.mass(r, F, 4.1, { mat: 'board', col: BR, corner: mul(BR, 0.7), bh: 0.24 }, { col: RD, edge: mul(RD, 0.62), pitch: 0.26, along: 'u', at: -hv + 1.8, ov: 0.35, th: 0.16 });
    K.win(r, 'F', 0, F + 3.1, 2.6, 0.9, FR, 3); K.win(r, 'F', 0.2, F + 1.4, 1.5, 0.8, FR); K.wins(r, 'B', F + 3.2, 2, 1.4, 0.8, FR);
    return undefined;
  },
  // 南の棟：赤い屋根、東の壁の 1・2 階に大きな窓が並ぶ。柱の間ごとに濃い見切り
  '鏡平山荘:south'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = mul(P0(info.site.wall), 0.82), RD = P0(info.site.roof), FR = T(74, 44, 34);
    K.stone(r, F); K.mass(r, F, 4.6, { mat: 'board', col: BR, corner: mul(BR, 0.7), bh: 0.24 }, { col: RD, edge: mul(RD, 0.62), pitch: 0.3, along: 'u', ov: 0.5, th: 0.16 });
    for (const y of [1.45, 3.55]) { K.wins(r, 'F', F + y, 7, 2.3, 1.15, FR, 3); K.wins(r, 'B', F + y, 5, 1.7, 0.9, FR); K.wins(r, 'L', F + y, 2, 1.8, 1, FR); }
    for (let i = 0; i <= 7; i++) K.quad(r, 'F', -hu + (2 * hu * i) / 7 - 0.09, -hu + (2 * hu * i) / 7 + 0.09, F, F + 4.6, 0.05, mul(BR, 0.62));
    return undefined;
  },
  鏡平山荘(K, info) { const m = P0(info.site.wall), c = P0(info.site.roof); plainBlock(K, info, { mat: 'board', col: m, corner: mul(m, 0.7) }, c, T(74, 44, 34), mul(c, 0.62)); return undefined; },

  // 三俣山荘の受付の棟：クリーム色の縦板、赤い立平の急な片屋根に、横長の小窓が 3 つ。右寄りに黒い柱の玄関
  '三俣山荘:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, CR = P0(info.site.wall), RD = P0(info.site.roof), FR = T(70, 58, 50), BK = C(40, 36, 34), P = 0.78, E = 2.35;
    K.stone(r, F);
    K.mass(r, F, E, { mat: 'vboard', col: CR, corner: mul(CR, 0.86), k: 0.93 }, { col: RD, edge: mul(RD, 0.72), pitch: P, along: 'u', shed: 'F', ov: 0.35, th: 0.14, seam: 0.5 });
    K.quad(r, 'F', -hu, hu, F + E - 0.35, F + E, 0.03, C(226, 220, 204));
    const top = (v: number) => F + E + 0.18 + (hv - v) * P;
    for (const [u, v] of [[-1.9, 0.75], [1.2, -0.7], [4.4, 0.6]]) {
      const w = 0.95, y = top(v + 0.5), h = 0.42, d = (h + 0.1) / P;
      K.box(2 * w, h, d, u, y + h / 2 - 0.02, v + 0.5 - d / 2, mul(RD, 0.8)); K.quad({ u0: u - w, u1: u + w, v0: v, v1: v + 0.5 }, 'F', u - w + 0.08, u + w - 0.08, y + 0.06, y + h - 0.06, 0.02, C(196, 198, 200)); K.quad({ u0: u - w, u1: u + w, v0: v, v1: v + 0.5 }, 'F', u - w + 0.13, u + w - 0.13, y + 0.1, y + h - 0.1, 0.03, GLASS, 1);
      K.slab([u - w - 0.12, y + h, v + 0.68], [u + w + 0.12, y + h, v + 0.68], [u + w + 0.12, y + h + 0.3, v + 0.5 - d - 0.35], [u - w - 0.12, y + h + 0.3, v + 0.5 - d - 0.35], { col: RD, edge: mul(RD, 0.72), pitch: 0.2, along: 'u', th: 0.05 });
    }
    K.win(r, 'F', -5.6, F + 1.3, 1.9, 1, FR, 2); K.win(r, 'F', -3.1, F + 1.3, 2, 1, FR, 3); K.win(r, 'F', -1.2, F + 1.4, 0.8, 0.9, C(222, 220, 212), 1); K.win(r, 'F', 3.6, F + 1.4, 1.1, 0.8, C(222, 220, 212), 2); K.win(r, 'R', 0, F + 1.5, 1.2, 0.9, FR); K.wins(r, 'F', F + 1.4, 1, 1.4, 0.8, FR, 2, 4.8, hu);
    // 玄関
    const a = -0.4, b = 2.7, o = 1.35, y = F + 2.15;
    K.slab([a - 0.2, y, hv + o + 0.2], [b + 0.2, y, hv + o + 0.2], [b + 0.2, y + 0.22, hv], [a - 0.2, y + 0.22, hv], { col: RD, edge: BK, pitch: 0.15, along: 'u', th: 0.12 });
    for (const u of [a, b]) { const g = K.g(u, hv + o); K.box(0.15, y - g + 0.1, 0.15, u, (y + g - 0.1) / 2, hv + o, BK); }
    K.box(b - a, 0.08, o + 0.3, (a + b) / 2, F - 0.02, hv + o / 2, T(84, 146, 106));
    K.door(r, 'F', 0.95, F, 2, 1.95, BK, C(58, 48, 42), 2, 0.45);
    return K.sign({ ...r, v1: hv + o + 0.04 }, 'F', 1.6, y - 0.02, 1.9, 0.42, true);
  },
  // 西の 2 階建て：2 階は食堂。赤い鉄のベランダを斜めの赤い柱が支え、右へ下りる階段。左の手前に白い百葉箱
  '三俣山荘:west'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, CR = P0(info.site.wall), RD = P0(info.site.roof), FR = T(70, 58, 50), IR = T(166, 48, 44);
    K.stone(r, F);
    K.mass(r, F, 4.7, { mat: 'vboard', col: CR, corner: mul(CR, 0.86), k: 0.93 }, { col: RD, edge: C(66, 52, 50), pitch: 0.16, along: 'u', ov: 0.55, th: 0.24 });
    for (let u = -hu + 1.1; u < 1.2; u += 1.75) K.win(r, 'F', u, F + 3.75, 1.5, 1.15, FR, 2);
    K.win(r, 'F', hu - 1.7, F + 3.75, 1.6, 1.15, FR, 2); K.door(r, 'F', 2.2, F + 2.75, 0.95, 1.85, FR, C(70, 60, 54), 1, 0.4);
    K.wins(r, 'F', F + 1.35, 3, 1.8, 1, FR, 2, -hu, 2.6); K.win(r, 'F', hu - 1.4, F + 1.35, 1.7, 1, FR, 3); for (const y of [1.4, 3.75]) { K.wins(r, 'L', F + y, 2, 1.7, 1.1, FR); K.wins(r, 'B', F + y, 4, 1.5, 0.9, FR); }
    const y = F + 2.72, b0 = -hu - 0.9, b1 = 3.1, V = hv + 1.25, n = 7;
    K.box(b1 - b0, 0.1, 1.25, (b0 + b1) / 2, y - 0.05, hv + 0.63, C(150, 126, 108)); K.bar([b0, y - 0.14, V], [b1, y - 0.14, V], 0.1, 0.16, IR);
    for (let i = 0; i <= n; i++) { const u = b0 + ((b1 - b0) * i) / n; K.box(0.05, 1, 0.05, u, y + 0.5, V - 0.03, IR); }
    for (const h of [0.35, 0.68, 1]) { K.bar([b0, y + h, V - 0.03], [b1, y + h, V - 0.03], 0.045, 0.045, IR); K.bar([b0, y + h, hv], [b0, y + h, V - 0.03], 0.045, 0.045, IR); }
    for (const u of [b0 + 0.3, -hu + 3.6, 0.4]) { const v = V + 1.1, g = K.g(u - 0.7, v); K.bar([u - 0.7, g - 0.2, v], [u, F + 4.75, hv + 0.35], 0.11, 0.11, IR); }
    for (const u of [b0 + 0.1, b1 - 0.1]) { const g = K.g(u, V); K.box(0.1, y - g + 0.1, 0.1, u, (y + g - 0.1) / 2, V - 0.05, IR); }
    const e = b1 + 3.6, g = K.g(e, V - 0.5), m = 13;
    for (let i = 1; i < m; i++) { const k = i / m; K.box(0.26, 0.04, 0.8, b1 + (e - b1) * k, y + (g - y) * k, V - 0.45, IR); }
    for (const v of [V - 0.03, V - 0.88]) { K.bar([b1, y - 0.1, v], [e, g - 0.1, v], 0.07, 0.2, IR); K.bar([b1, y + 0.95, v], [e, g + 0.95, v], 0.05, 0.05, IR); for (const k of [0.33, 0.66, 1]) { const q = y + (g - y) * k; K.box(0.05, 0.95, 0.05, b1 + (e - b1) * k, q + 0.45, v, IR); } }
    // 百葉箱
    const hx = -hu - 2.4, hz = hv + 2.6, hg = K.g(hx, hz), W = C(230, 230, 226);
    for (const s of [-1, 1]) for (const q of [-1, 1]) K.box(0.07, 1.1, 0.07, hx + s * 0.32, hg + 0.5, hz + q * 0.26, W);
    K.box(0.86, 0.66, 0.7, hx, hg + 1.35, hz, W); for (let i = 0; i < 5; i++) K.quad({ u0: hx - 0.43, u1: hx + 0.43, v0: hz - 0.35, v1: hz + 0.35 }, 'F', hx - 0.38, hx + 0.38, hg + 1.09 + i * 0.12, hg + 1.12 + i * 0.12, 0.01, C(168, 168, 164)); K.box(1.06, 0.06, 0.9, hx, hg + 1.72, hz, W);
    return undefined;
  },
  三俣山荘(K, info) {
    const { F, hu, hv } = K, CR = P0(info.site.wall), c = P0(info.def.roof ?? info.site.roof), r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, tin = info.def.part === 'tin';
    if (info.def.part === 'cabin') { plainBlock(K, info, { mat: 'vboard', col: CR, corner: mul(CR, 0.86), k: 0.93 }, c, T(70, 58, 50), mul(c, 0.62)); return undefined; }
    K.stone(r, F); K.mass(r, F, 2.3, tin ? { mat: 'tin', col: C(166, 168, 176) } : { mat: 'vboard', col: CR, corner: mul(CR, 0.86), k: 0.93 }, { col: c, edge: mul(c, 0.7), pitch: tin ? 0.06 : 0.3, along: 'u', shed: 'F', ov: 0.3 });
    if (tin) K.door(r, 'F', 0, F, 1.6, 1.9, C(120, 122, 126), C(150, 152, 158), 2, 0); else { K.wins(r, 'F', F + 1.4, 3, 1.4, 0.8, T(70, 58, 50)); K.door(r, 'F', hu - 1.2, F, 0.9, 1.95, T(70, 58, 50), mul(CR, 0.7), 1, 0.3); }
    return undefined;
  },

  // ワサビ平小屋：北西の妻が正面。2 階に暗い窓 3 つの帯と白い枠、1 階のまん中に白いふちの切妻の玄関、左右に丸太風の腰壁と窓。左に細い柱の日よけの棚
  'ワサビ平小屋:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, OR = P0(info.site.wall), RD = P0(info.site.roof), W = C(228, 224, 212), DK = T(92, 62, 46), P = 0.4;
    K.stone(r, F);
    K.mass(r, F, 5, { mat: 'board', col: OR, corner: W, bh: 0.2 }, { col: RD, edge: C(84, 72, 72), pitch: P, along: 'v', ov: 0.85, th: 0.2 });
    // 2 階の窓の帯
    const a = -hu + 0.7, b = hu - 0.7, w = (b - a) / 3;
    K.quad(r, 'F', a - 0.12, b + 0.12, F + 3.05, F + 4.62, 0.03, W);
    for (let i = 0; i < 3; i++) K.win(r, 'F', a + w * (i + 0.5), F + 3.84, w - 0.22, 1.3, W, 2);
    K.quad(r, 'F', -0.45, 0.45, F + 5.4, F + 5.75, 0.03, mul(OR, 0.7));
    for (const f of ['L', 'R'] as Side[]) { K.wins(r, f, F + 3.9, 4, 1.7, 1.05, W); K.wins(r, f, F + 1.5, 4, 1.7, 1.05, W); } K.wins(r, 'B', F + 3.9, 3, 1.6, 1, W);
    // 1 階：腰は丸太風の横板、暗い窓
    for (const [p, q] of [[-hu + 0.15, -2.4], [2.4, hu - 0.15]]) { K.face({ ...r, v1: hv + 0.04 }, 'F', F, () => F + 0.95, { mat: 'log', col: mul(OR, 0.8), bh: 0.18 }); K.win(r, 'F', (p + q) / 2, F + 1.65, q - p - 0.5, 1.1, DK, 3); }
    // 玄関
    const o = 2.5, y = F + 2.35, pw = 2.35;
    for (const s of [-1, 1]) {
      K.slab([s * (pw + 0.7), y - 0.12, hv + o + 0.35], [s * (pw + 0.7), y - 0.12, hv], [0, y + 0.92, hv], [0, y + 0.92, hv + o + 0.35], { col: mul(RD, 0.92), edge: W, pitch: 0.34, along: 'v', th: 0.2 });
      for (const q of [0.2, 1]) K.box(0.24, y - F + 0.1, 0.24, s * pw, (y + F) / 2, hv + o * q - 0.1, DK);
      K.bar([s * pw, y - 0.7, hv + o - 0.1], [s * (pw - 0.75), y + 0.05, hv + o - 0.1], 0.14, 0.14, DK); K.bar([s * pw, y, hv], [s * pw, y, hv + o], 0.18, 0.2, DK);
    }
    K.bar([-pw, y + 0.02, hv + o - 0.1], [pw, y + 0.02, hv + o - 0.1], 0.2, 0.24, DK); K.face({ u0: -pw, u1: pw, v0: hv, v1: hv + o - 0.12 }, 'F', y, (s) => y + 0.82 - Math.abs(s) * 0.33, { mat: 'board', col: mul(OR, 0.86) }, [0]);
    K.door(r, 'F', 0, F, 2.2, 2.05, DK, T(70, 48, 38), 2, 0.75); K.quad(r, 'F', -2, -1.35, F + 0.9, F + 1.9, 0.06, T(210, 200, 176));
    // 左の、細い柱と棚の日よけ
    const g0 = -hu - 4.6, g1 = -hu - 0.3, gv = hv + 1.4, y2 = F + 2.3, TR = T(170, 86, 54);
    for (const u of [g0, (g0 + g1) / 2, g1]) for (const v of [gv, gv - 3]) { const g = K.g(u, v); K.box(0.09, y2 - g + 0.1, 0.09, u, (y2 + g - 0.1) / 2, v, TR); }
    for (const v of [gv, gv - 1.5, gv - 3]) K.bar([g0 - 0.3, y2 + 0.05, v], [g1 + 0.2, y2 + 0.05, v], 0.08, 0.1, TR); for (let i = 0; i <= 9; i++) K.box(0.06, 0.06, 3.5, g0 - 0.2 + (i * (g1 - g0 + 0.3)) / 9, y2 + 0.13, gv - 1.5, TR);
    return K.sign({ ...r, v1: hv + o - 0.05 }, 'F', 0, y + 0.38, 2.3, 0.36, true);
  },
  'ワサビ平小屋:link'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, OR = P0(info.site.wall), c = P0(info.def.roof!);
    K.stone(r, F); K.mass(r, F, 2.6, { mat: 'board', col: OR, corner: mul(OR, 0.72) }, { col: c, edge: mul(c, 0.8), pitch: 0.06, along: 'u', shed: 'F', ov: 0.35 }); K.wins(r, 'F', F + 1.5, 4, 1.4, 0.9, C(228, 224, 212)); K.wins(r, 'B', F + 1.5, 3, 1.4, 0.9, C(228, 224, 212));
    return undefined;
  },
  ワサビ平小屋(K, info) { const m = mul(P0(info.site.wall), 0.92), c = P0(info.site.roof); plainBlock(K, info, { mat: 'board', col: m, corner: mul(m, 0.72) }, c, C(228, 224, 212), C(84, 72, 72)); return undefined; },

  // 西穂山荘の本館：南東の広い妻が正面。1 階は丸太風、上は縦板。正面の前いっぱいに、丸太の柱と石の台で支えた低い赤い差し掛け。裏（北西）の妻の 2 階にベランダ
  '西穂山荘:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv - 2.6 }, m = P0(info.site.wall), RD = P0(info.site.roof), FR = T(90, 60, 44), LOG = T(176, 116, 70), P = 0.36, E = 5.4, V = r.v1;
    K.stone({ ...r, v1: hv }, F);
    K.mass(r, F, E, { mat: 'vboard', col: m, corner: mul(m, 0.76), k: 0.9 }, { col: RD, edge: T(124, 66, 48), pitch: P, along: 'v', ov: 0.95, th: 0.24 });
    for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face({ u0: r.u0 - 0.05, u1: r.u1 + 0.05, v0: r.v0 - 0.05, v1: r.v1 + 0.05 }, f, F, () => F + 2.85, { mat: 'log', col: mul(m, 0.96), bh: 0.24 });
    for (const [u, w] of [[-8.4, 1.6], [-4.4, 1.5], [-0.8, 1.5], [3.4, 1.9], [7.6, 1.9]]) K.win(r, 'F', u, F + 4.15, w, 1.3, FR, 2);
    for (const u of [-3.2, -0.6, 2.6]) K.win(r, 'F', u, F + 6.7, 1.2, 1.15, FR, 1);
    for (const u of [-6.6, -2.2, 2.2, 6.6]) { K.win(r, 'B', u, F + 4.15, 1.8, 1.4, FR, 2); K.win(r, 'B', u, F + 1.5, 1.7, 1, FR, 2); } for (const u of [-2.2, 2.2]) K.win(r, 'B', u, F + 6.7, 1.3, 1.1, FR, 2);
    for (const f of ['L', 'R'] as Side[]) for (const y of [1.5, 4.15]) K.wins(r, f, F + y, 5, 1.6, 1.1, FR);
    // 裏のベランダ
    K.box(12, 0.14, 1.3, 0, F + 3.05, r.v0 - 0.65, mul(m, 0.7)); for (const h of [0.45, 0.95]) K.bar([-6, F + 3.12 + h, r.v0 - 1.25], [6, F + 3.12 + h, r.v0 - 1.25], 0.12, 0.12, LOG); for (let i = 0; i <= 8; i++) { const u = -6 + 1.5 * i; K.box(0.12, 1, 0.12, u, F + 3.6, r.v0 - 1.25, LOG); if (i % 2 === 0) K.bar([u, F + 2, r.v0], [u, F + 2.98, r.v0 - 1.2], 0.14, 0.14, LOG); }
    // 差し掛け：左の端は売店の棟につながる
    const a = -7.2, b = hu + 0.3, y = F + 2.55, n = 6;
    K.slab([a, y, hv + 0.35], [b, y, hv + 0.35], [b, y + 0.95, V], [a, y + 0.95, V], { col: RD, edge: T(150, 92, 58), pitch: 0.3, along: 'u', th: 0.2 }, [true, true, false, true]);
    K.bar([a, y - 0.14, hv - 0.15], [b, y - 0.14, hv - 0.15], 0.26, 0.26, LOG);
    for (let i = 0; i < n; i++) { const u = a + 0.5 + ((b - a - 0.9) * i) / (n - 1), g = Math.min(F, K.g(u, hv - 0.15)), s = 0.85 + 0.25 * hash2(i, 7, 51); K.tube(u, hv - 0.15, F + 0.5, y - 0.1, 0.15, LOG, 9); K.P.add(new THREE.CylinderGeometry(0.34 * s, 0.46 * s, F + 0.95 - g + 0.3, 7).rotateY(i).translate(u, (F + 0.95 + g - 0.3) / 2, hv - 0.15), mul(C(196, 190, 176), 0.9 + 0.14 * s)); }
    K.box(b - a, 0.12, 2.6, (a + b) / 2, F - 0.05, hv - 1.3, GREYWOOD);
    K.door(r, 'F', -4.6, F, 2, 2.05, FR, T(110, 74, 50), 2, 0.7); K.wins(r, 'F', F + 1.45, 4, 2, 1.1, FR, 3, -2.6, hu - 0.4);
    // 灰色の高い柱（アンテナ）
    const pu = -hu + 3.6, pv = hv + 0.9, pg = K.g(pu, pv); K.tube(pu, pv, pg - 0.3, F + 13.5, 0.075, C(140, 144, 148), 8);
    K.flue(4, -3, F + 7.4, F + 9.8, SILVER, 0.14);
    return K.sign({ ...r, v1: hv + 0.32 }, 'F', -4.6, y + 0.02, 2, 0.34, true);
  },
  // 売店と食堂の 2 階建て：軒の深い赤い屋根、2 階に暗い窓の列、1 階は板とガラスの囲い
  '西穂山荘:annex'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, m = mul(P0(info.site.wall), 0.72), RD = P0(info.site.roof), FR = T(90, 60, 44), LOG = T(150, 100, 62);
    K.stone(r, F); K.mass(r, F, 4.8, { mat: 'log', col: m, corner: mul(m, 0.8), bh: 0.22 }, { col: RD, edge: T(124, 66, 48), pitch: 0.36, along: 'u', ov: 0.75, th: 0.2 });
    K.wins(r, 'F', F + 3.75, 5, 1.5, 0.95, FR); for (const f of ['L', 'R'] as Side[]) for (const y of [1.5, 3.8]) K.wins(r, f, F + y, 3, 1.4, 1, FR); for (const y of [1.5, 3.8]) K.wins(r, 'B', F + y, 4, 1.5, 1, FR);
    const o = 1.9, y = F + 2.45;
    K.slab([-hu - 0.3, y, hv + o + 0.3], [hu + 0.3, y, hv + o + 0.3], [hu + 0.3, y + 0.55, hv], [-hu - 0.3, y + 0.55, hv], { col: mul(RD, 0.94), edge: T(124, 66, 48), pitch: 0.25, along: 'u', th: 0.16 }, [true, true, false, true]);
    for (let i = 0; i <= 5; i++) { const u = -hu + 0.1 + ((2 * hu - 0.2) * i) / 5, g = Math.min(F, K.g(u, hv + o)); K.box(0.2, y - g + 0.1, 0.2, u, (y + g - 0.1) / 2, hv + o, LOG); }
    K.door(r, 'F', -1.2, F, 1.9, 2.05, FR, T(96, 66, 46), 2, 0.8); K.win(r, 'F', 2.8, F + 1.4, 2.8, 1.1, FR, 3); K.win(r, 'F', -4.4, F + 1.45, 2, 1.1, FR, 2); K.box(2.8, 0.1, 0.5, 2.8, F + 0.82, hv + 0.3, LOG);
    return undefined;
  },
  西穂山荘(K, info) { const m = P0(info.site.wall), c = P0(info.site.roof); plainBlock(K, info, { mat: 'log', col: m, corner: mul(m, 0.76), bh: 0.22 }, c, T(90, 60, 44), T(124, 66, 48)); return undefined; },

  // 大滝山荘：枯れた茶の横板の 2 階建て。前に屋根の低い張り出しがあり、まん中に開いた赤い戸。わきに雨水のタンクと太陽光の板
  '大滝山荘:main'(K, info) {
    const { F, hu, hv } = K, all: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, V = hv - 2.2, m = P0(info.site.wall), RD = P0(info.site.roof), FR = T(150, 134, 112), RED = T(186, 48, 44);
    const wall: Skin = { mat: 'board', col: m, corner: mul(m, 0.6), bh: 0.18 }, R: RoofDef = { col: RD, edge: mul(RD, 0.6), pitch: 0.42, along: 'u', ov: 0.4, th: 0.14 }, body: Rect = { u0: -hu + 0.9, u1: hu, v0: -hv, v1: V };
    K.stone(all, F);
    K.mass(body, F, 4.2, wall, R);
    K.mass({ ...all, v0: V }, F, 2.25, wall, { ...R, shed: 'F', pitch: 0.34, ov: 0.4 }, ['B']);
    K.win(body, 'F', -2.2, F + 3.65, 1.5, 0.7, FR, 2); K.win(body, 'F', 2.4, F + 3.65, 1.8, 0.75, FR, 2); K.quad(body, 'F', -1.2, 1.2, F + 3.05, F + 4.15, 0.04, T(168, 138, 92));
    K.win(all, 'F', -3.1, F + 1.45, 1.6, 0.8, FR, 2); K.win(all, 'F', 2.6, F + 1.35, 2.2, 0.9, FR, 2);
    K.door(all, 'F', -0.1, F, 1.7, 2.05, mul(m, 0.6), C(34, 28, 26), 2, 0);
    for (const s of [-1, 1]) K.box(0.05, 2, 0.95, -0.1 + s * 1.25 - (s < 0 ? 0.1 : -0.1), F + 1.02, hv + 0.35, RED, 0, s * 0.95);
    for (const f of ['L', 'R', 'B'] as Side[]) { K.wins(body, f, F + 1.5, 2, 1.3, 0.9, FR); K.wins(body, f, F + 3.6, 2, 1.2, 0.7, FR); }
    if (K.out) {
      const drum = (u: number, v: number, r: number, l: number, c: THREE.Color, a: number, lift = 0) => K.P.add(new THREE.CylinderGeometry(r, r, l, 14).rotateZ(Math.PI / 2).rotateY(a).translate(u, K.g(u, v) + r + lift, v), c);
      if (K.td(-2.9, hv + 1.7) > 1.2) drum(-2.9, hv + 1.9, 0.3, 0.85, T(196, 40, 34), 0.15);
      if (K.td(2.3, hv + 1.1) > 1.2) { K.box(1.2, 0.95, 0.7, 2.3, K.g(2.3, hv + 1.1) + 0.5, hv + 1.1, T(230, 158, 30)); drum(4.3, hv + 0.8, 0.45, 1.3, C(40, 42, 46), 0, 0.2); }
      // 太陽光の板：左の端の架台
      const u = -hu - 0.9, v = hv + 0.7, y = K.g(u, v);
      K.P.add(new THREE.BoxGeometry(1.9, 0.05, 1.3).rotateX(0.95).rotateY(0.25).translate(u, y + 1.25, v), C(60, 76, 108)); for (const s of [-0.8, 0.8]) K.box(0.05, 1.7, 0.05, u + s, y + 0.85, v - 0.5, SILVER);
    }
    K.seats(T(112, 82, 66));
    return undefined;
  },
  // 北のわきの小さな物置：平らな屋根の上に、黄と黒の丸いタンク
  '大滝山荘:shed'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, m = P0(info.site.wall);
    K.stone(r, F); K.mass(r, F, 1.8, { mat: 'vboard', col: mul(m, 1.1), corner: mul(m, 0.6) }, { col: C(150, 148, 142), edge: C(120, 116, 108), pitch: 0.06, along: 'u', shed: 'F', ov: 0.25, th: 0.08 });
    K.door(r, 'F', 0.6, F, 0.8, 1.65, mul(m, 0.6), mul(m, 0.8), 1, 0);
    for (const [u, c] of [[-0.75, T(226, 150, 40)], [0.75, C(40, 42, 46)]] as [number, THREE.Color][]) K.P.add(new THREE.CylinderGeometry(0.4, 0.4, 1.15, 14).rotateZ(Math.PI / 2).translate(u, F + 2.35, 0), c);
    return undefined;
  },

  // 前常念岳の避難小屋（石室）：石積みの箱に、赤い波板の切妻をのせた形。妻に小さな戸と、丸い窓。まわりは角ばった大岩
  '前常念岳避難小屋:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, RD = P0(info.site.wall), RF = P0(info.site.roof), GR = C(150, 150, 142);
    K.stone(r, F + 0.75, 0.35, GR);
    K.mass(r, F + 0.7, 0.35, { mat: 'tin', col: RD, k: 0.9 }, { col: RF, edge: mul(RD, 0.9), pitch: 0.62, along: 'v', ov: 0.35, th: 0.05, seam: 0.13 });
    K.door(r, 'F', 0.35, F + 0.72, 0.62, 0.95, mul(RD, 0.8), C(30, 28, 30), 1, 0);
    K.P.add(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 16).rotateX(Math.PI / 2).translate(-0.55, F + 1.35, hv + 0.02), mul(RD, 0.7)); K.P.add(new THREE.CylinderGeometry(0.155, 0.155, 0.07, 16).rotateX(Math.PI / 2).translate(-0.55, F + 1.35, hv + 0.03), GLASS);
    // 棟の端の押さえの石
    K.box(0.34, 0.14, 0.3, 0.02, F + 2.32, hv + 0.1, GR, 0, 0.4);
    // まわりの大岩：屋根のすそと、前の石積みの足もと。入口の前は空ける
    const rock = (u: number, v: number, s: number, i: number) => {
      if (K.td(u, v) < s + 0.7) return;
      const h = (k: number) => hash2(i * 17 + k, 5, 67), c = mul(i % 3 ? GR : C(166, 166, 154), 0.82 + 0.34 * h(1));
      // 角の取れない、割れた花こう岩：箱の 8 つの角を不ぞろいにずらす
      const G = new THREE.BoxGeometry(1, 1, 1), P = G.attributes.position;
      for (let k = 0; k < P.count; k++) { const q = (P.getX(k) > 0 ? 1 : 0) + (P.getY(k) > 0 ? 2 : 0) + (P.getZ(k) > 0 ? 4 : 0), j = (n: number) => 1 - 0.55 * hash2(i * 31 + q, n, 71); P.setXYZ(k, P.getX(k) * j(1), P.getY(k) * j(2), P.getZ(k) * j(3)); }
      G.scale(s * (1.25 + 0.8 * h(2)), s * (0.75 + 0.6 * h(3)), s * (1 + 0.7 * h(4))).rotateX((h(5) - 0.5) * 1.1).rotateZ((h(6) - 0.5) * 1.1).rotateY(h(7) * 3).translate(u, K.g(u, v) + s * 0.16, v); G.computeVertexNormals();
      K.P.add(G, K.winter && h(8) > 0.4 ? SNOWC : c);
    };
    let i = 0;
    for (const e of [-1, 1]) for (let v = -hv - 0.6; v < hv + 0.4; v += 0.8) for (const o of [0.75, 1.6, 2.6]) rock(e * (hu + o) + (hash2(i, 3, 61) - 0.5) * 0.4, v + (hash2(i, 9, 61) - 0.5) * 0.5, 0.7 + 0.5 * hash2(i, 1, 61), i++);
    for (let u = -hu - 1.5; u < hu + 1.6; u += 0.8) for (const o of [0.8, 1.7]) rock(u, -hv - o, 0.8 + 0.5 * hash2(i, 1, 61), i++);
    for (const [u, v, s] of [[-2.3, hv + 1.3, 1.1], [-1.5, hv + 2.8, 1.3], [-3.2, hv + 2.7, 1.2], [2.2, hv + 1.2, 0.8], [2.6, hv + 2.5, 0.9], [-2.8, hv + 4.3, 1.3], [1.3, hv + 3.6, 1]]) rock(u, v, s, i++);
    return undefined;
  },
  // ---- 決まったコースから外れた小屋
  // 黒部五郎小舎の本棟：赤紫に近い焦げ茶の横板。道の側の広い妻に、1・2 階とも横に長い窓の帯。浅い赤い屋根と、銀の煙突
  '黒部五郎小舎:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, m = P0(info.site.wall), RD = P0(info.site.roof), FR = T(150, 140, 122), P = 0.36;
    K.stone(r, F);
    K.mass(r, F, 4.5, { mat: 'board', col: m, corner: mul(m, 0.7), bh: 0.2 }, { col: RD, edge: mul(RD, 0.62), pitch: P, along: 'v', ov: 0.6, th: 0.18 });
    for (const y of [1.45, 3.65]) { K.quad(r, 'F', -hu + 0.5, hu - 0.5, F + y - 0.62, F + y + 0.62, 0.02, mul(m, 0.62)); for (const u of [-4.2, -1.4, 1.4, 4.2]) K.win(r, 'F', u, F + y, 2.3, 0.95, FR, 3); }
    for (const y of [1.45, 3.65]) { K.wins(r, 'L', F + y, 4, 1.7, 0.95, FR, 2); K.wins(r, 'B', F + y, 3, 1.6, 0.9, FR, 2); K.wins(r, 'R', F + y, 2, 1.6, 0.9, FR, 2, 0, hv); }
    // 雪の重みを受ける、斜めの丸太のつっかえ
    for (const v of [-4.6, -1.5, 1.6, 4.7]) { const g = K.g(-hu - 1.7, v); K.bar([-hu - 1.7, g - 0.2, v], [-hu, F + 3.9, v], 0.16, 0.16, T(136, 112, 92)); }
    for (const [u, v] of [[-2.4, -3.2], [2.2, 1.6]]) { const y = F + 4.5 + (hu - Math.abs(u)) * P; K.flue(u, v, y - 0.2, y + 1.7, SILVER, 0.13); }
    return undefined;
  },
  '黒部五郎小舎:back'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, m = P0(info.site.wall), RD = P0(info.site.roof), FR = T(150, 140, 122);
    K.stone(r, F);
    K.mass(r, F, 4.1, { mat: 'board', col: mul(m, 0.96), corner: mul(m, 0.7), bh: 0.2 }, { col: mul(RD, 0.96), edge: mul(RD, 0.62), pitch: 0.3, along: 'u', ov: 0.55, th: 0.18 });
    for (const f of ['F', 'B'] as Side[]) for (const y of [1.4, 3.4]) K.wins(r, f, F + y, 5, 1.6, 0.85, FR, 2);
    for (const f of ['L', 'R'] as Side[]) for (const y of [1.4, 3.4]) K.wins(r, f, F + y, 2, 1.5, 0.85, FR, 2);
    for (const u of [-4.5, 4.2]) K.flue(u, -1, F + 4.6, F + 6.7, SILVER, 0.13);
    return undefined;
  },
  // 道の正面の、三角の屋根が地面まで届く棟：玄関
  '黒部五郎小舎:aframe'(K, info) { aFrame(K, info, 6.7, false); return undefined; },
  // 裏の冬期小屋：同じ三角の棟。戸は 2 階の高さで、鉄のはしごで上がる。まわりは石積み
  '黒部五郎小舎:winter'(K, info) { aFrame(K, info, 7.1, true); return undefined; },
  黒部五郎小舎(K, info) { const m = P0(info.site.wall), c = P0(info.site.roof); plainBlock(K, info, { mat: 'board', col: m, corner: mul(m, 0.7) }, c, T(150, 140, 122), mul(c, 0.62)); return undefined; },

  // 雲ノ平山荘：腰折れの屋根。東の妻の 1・2 階の前に、太い柱 5 本のベランダ。1 階は横に続く格子の窓、下は枯れた縦板
  '雲ノ平山荘:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, m = P0(info.site.wall), RD = P0(info.site.roof), FR = T(176, 138, 92), PO = T(104, 90, 80), DKB = T(74, 66, 62);
    // 屋根の断面：棟 → 上のゆるい面 → 急な面 → 1 階の上の下屋
    const E = 3.05, a = 3, b = 2.25, yS = E + 0.95, yB = yS + 1.95, yR = yB + 0.95, up: Rect = { u0: -a, u1: a, v0: -hv, v1: hv };
    K.stone(r, F);
    for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(r, f, F, () => F + E, { mat: 'vboard', col: m, k: 0.88 });
    const prof = (s: number) => { const q = Math.abs(s); return F + (q <= b ? yR - (q * (yR - yB)) / b : yB - ((q - b) * (yB - yS)) / (a - b)); };
    for (const f of ['F', 'B'] as Side[]) K.face(up, f, F + E - 0.1, prof, { mat: 'vboard', col: mul(m, 1.02), k: 0.86 }, [-b, 0, b]);
    const R: RoofDef = { col: RD, edge: T(108, 58, 46), pitch: 0.4, along: 'v', th: 0.14, seam: 0.5 }, o = 0.55, v0 = -hv - o, v1 = hv + o;
    for (const s of [-1, 1]) {
      K.slab([s * (b + 0.12), F + yB - 0.02, v0], [s * (b + 0.12), F + yB - 0.02, v1], [0, F + yR + 0.12, v1], [0, F + yR + 0.12, v0], R, [true, true, false, true]);
      K.slab([s * (a + 0.25), F + yS + 0.02, v0], [s * (a + 0.25), F + yS + 0.02, v1], [s * b, F + yB + 0.05, v1], [s * b, F + yB + 0.05, v0], { ...R, col: mul(RD, 0.9) }, [true, true, false, true]);
      K.slab([s * (hu + 0.55), F + E - 0.12, v0], [s * (hu + 0.55), F + E - 0.12, v1], [s * (a + 0.02), F + yS + 0.02, v1], [s * (a + 0.02), F + yS + 0.02, v0], { ...R, col: mul(RD, 1.12) }, [true, true, false, true]);
      // 急な面の、白い枠の窓 5 つ
      const k = (yB - yS) / (a - b);
      for (let i = 0; i < 5; i++) {
        const v = -hv + 2.6 + i * 3.7, y0 = F + yS + 0.55, y1 = y0 + 1, U = (y: number) => s * (a + 0.27 - (y - F - yS) / k);
        K.W.poly([[U(y0), y0, v - 0.55], [U(y0), y0, v + 0.55], [U(y1), y1, v + 0.55], [U(y1), y1, v - 0.55]], [s, 0.2, 0], C(222, 218, 208));
        K.W.poly([[U(y0 + 0.1) + s * 0.03, y0 + 0.1, v - 0.44], [U(y0 + 0.1) + s * 0.03, y0 + 0.1, v + 0.44], [U(y1 - 0.1) + s * 0.03, y1 - 0.1, v + 0.44], [U(y1 - 0.1) + s * 0.03, y1 - 0.1, v - 0.44]], [s, 0.2, 0], GLASS, 1);
      }
      K.wins(r, s < 0 ? 'L' : 'R', F + 1.6, 6, 1.5, 0.95, FR, 2);
    }
    if (!K.winter) K.P.add(new THREE.ConeGeometry(0.16, 0.6, 6).translate(0, F + yR + 0.45, v1 - 0.2), T(120, 50, 44));
    // 1 階の正面：格子の窓 3 組、両わきに黒い雨戸。2 階は妻の窓と戸
    for (const u of [-1.9, 0, 1.9]) K.win(r, 'F', u, F + 1.75, 1.6, 1, FR, 4);
    for (const u of [-3.9, 3.9]) K.quad(r, 'F', u - 0.62, u + 0.62, F + 1.2, F + 2.3, 0.05, DKB);
    K.win(up, 'F', 0, F + yB + 0.12, 1.6, 0.55, FR, 3); K.door(up, 'F', 0.9, F + E, 0.9, 1.75, FR, DKB, 1, 0.5); K.win(up, 'F', -0.9, F + E + 1.05, 1.3, 0.9, FR, 2);
    for (const u of [-2.4, 2.4]) { K.win(r, 'B', u, F + 1.6, 1.4, 0.95, FR, 2); } K.win(up, 'B', 0, F + yS + 0.5, 1.4, 0.9, FR, 2); K.door(r, 'B', 0, F, 0.95, 2, FR, DKB, 1, 0.3);
    // 玄関は南の面の、ベランダに近い所
    K.door(r, 'L', hv - 1.6, F, 1.1, 2.05, FR, T(96, 74, 58), 1, 0.45);
    // ベランダ
    const D = 2.9, W = hu + 0.1, y2 = F + E + 0.05, vo = hv + D;
    for (const [y, d] of [[y2, D], [F - 0.02, D]] as const) { for (let i = 0; i < 14; i++) K.box(2 * W, 0.08, d / 14 - 0.02, 0, y - 0.04, hv + ((i + 0.5) * d) / 14, mul(K.winter ? SNOWC : PO, 0.95 + 0.14 * hash2(i, 5, 57))); K.box(2 * W, 0.24, 0.12, 0, y - 0.18, vo - 0.06, PO); }
    for (const u of [-W, -W / 2, 0, W / 2, W]) { const g = K.g(u, vo); K.box(0.22, y2 + 1.05 - g + 0.3, 0.22, u, (y2 + 1.05 + g - 0.3) / 2, vo - 0.1, PO); }
    const fence = (y: number, h: number, gap: number) => {
      for (const q of [h, 0.12]) { K.bar([-W, y + q, vo - 0.1], [W, y + q, vo - 0.1], 0.1, 0.12, PO); for (const s of [-1, 1]) K.bar([s * W, y + q, hv], [s * W, y + q, vo - 0.1], 0.1, 0.12, PO); }
      for (let u = -W + gap; u < W - 0.05; u += gap) K.box(0.07, h - 0.1, 0.05, u, y + h / 2 + 0.05, vo - 0.1, PO);
      for (const s of [-1, 1]) for (let v = hv + 0.2; v < vo - 0.15; v += gap) K.box(0.05, h - 0.1, 0.07, s * W, y + h / 2 + 0.05, v, PO);
    };
    fence(y2, 1.05, 0.34);
    for (const q of [0.35, 0.95]) K.bar([-W, F + q, vo - 0.1], [W, F + q, vo - 0.1], 0.1, 0.14, PO);
    K.bar([W, F + 0.95, hv], [W, F + 0.95, vo - 0.1], 0.1, 0.14, PO);
    // 左（南）の階段
    const g = K.g(-W - 1.9, vo - 0.8), n = Math.max(2, Math.round((F - g) / 0.19));
    for (let i = 0; i < n; i++) K.box(1.9 / n + 0.06, 0.07, 1.2, -W - (1.9 * (i + 0.5)) / n, F - ((F - g) * (i + 0.5)) / n - 0.03, vo - 0.75, PO);
    for (const v of [vo - 0.14, vo - 1.36]) { K.bar([-W, F - 0.1, v], [-W - 1.9, g - 0.05, v], 0.08, 0.24, PO); K.bar([-W, F + 0.95, v], [-W - 1.9, g + 0.95, v], 0.09, 0.11, PO); K.box(0.12, 1, 0.12, -W - 1.9, g + 0.45, v, PO); }
    K.flue(1.4, -2.5, F + yR - 0.5, F + yR + 1.2, SILVER, 0.14);
    return K.sign({ ...r, v1: vo - 0.12 }, 'F', -W + 1.75, F + 0.65, 2.2, 0.5, true);
  },

  // 水晶小屋：2 階の壁の下に、黒い波板の低い差し掛け。古い木の戸、右に明るい木の枠の窓。左の端は枯れた縦板
  '水晶小屋:main'(K, info) {
    const { F, hu, hv } = K, all: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, V = hv - 1.9, up: Rect = { ...all, v1: V }, BK = P0(info.site.wall), RD = P0(info.site.roof), OLD = T(108, 100, 90), FR = C(46, 44, 46), WD = T(178, 104, 62), P = 0.27;
    K.stone(all, F);
    K.mass(up, F, 4.55, { mat: 'tin', col: mul(BK, 1.12), corner: mul(BK, 0.7), k: 0.95 }, { col: RD, edge: C(58, 52, 54), pitch: P, along: 'u', ov: 0.45, th: 0.16 });
    for (const f of ['L', 'R'] as Side[]) K.face({ ...up, u0: up.u0 - 0.03, u1: up.u1 + 0.03 }, f, F, (s) => F + 4.55 + (hv - 0.95 - Math.abs(s - (V - hv) / 2)) * P, { mat: 'vboard', col: OLD, k: 0.78 }, [(V - hv) / 2]);
    for (let i = 0; i < 6; i++) K.win(up, 'F', -hu + 1.5 + i * 2.55, F + 3.75, 1.35, 0.85, FR, 1);
    // 差し掛け
    const lo: Rect = { u0: -hu + 1.4, u1: hu, v0: V, v1: hv };
    K.mass(lo, F, 2.2, { mat: 'tin', col: BK, corner: mul(BK, 0.8), k: 0.86 }, { col: mul(RD, 0.8), edge: C(52, 46, 46), pitch: 0.3, along: 'u', shed: 'F', ov: 0.35, th: 0.12 }, ['B']);
    K.win(lo, 'F', -4.7, F + 1.4, 0.9, 0.75, T(206, 178, 146), 1); K.win(lo, 'F', -3.4, F + 1.4, 0.55, 0.75, T(206, 178, 146), 1);
    K.door(lo, 'F', -1.4, F, 0.95, 1.95, WD, WD, 1, 0.25);
    K.win(lo, 'F', 2.2, F + 1.35, 2, 0.95, T(132, 116, 100), 3); K.win(lo, 'F', 5.4, F + 1.35, 2, 0.95, T(132, 116, 100), 3);
    for (const f of ['L', 'R'] as Side[]) K.win(up, f, -1.8, F + 1.5, 1.5, 0.9, FR, 1); K.wins(up, 'B', F + 1.5, 4, 1.3, 0.8, FR); K.wins(up, 'B', F + 3.8, 4, 1.2, 0.7, FR);
    // 屋根の太陽光の板（裏の面）
    if (!K.winter) { const c = (V - hv) / 2, H = hv - 0.95, y = (v: number) => F + 4.55 + (H - Math.abs(v - c)) * P + 0.32; for (let i = 0; i < 6; i++) { const u = -hu + 1.6 + i * 1.75, a = c + 0.5, b = c + 2.2; K.W.poly([[u, y(b), b], [u + 1.62, y(b), b], [u + 1.62, y(a), a], [u, y(a), a]], [0, 1, 0.2], C(44, 56, 86)); } }
    // 戸の左に下げた鐘、足もとの板
    K.box(0.05, 0.05, 0.5, -hu + 1.55, F + 2.05, hv + 0.25, FR); K.P.add(new THREE.CylinderGeometry(0.08, 0.15, 0.24, 10).translate(-hu + 1.55, F + 1.85, hv + 0.42), T(96, 78, 56));
    if (K.out) for (let i = 0; i < 9; i++) K.box(2.6, 0.06, 0.12, 0.4, K.g(0.4, hv + 0.4 + i * 0.15) + 0.06, hv + 0.35 + i * 0.15, mul(T(140, 112, 84), 0.86 + 0.24 * hash2(i, 2, 58)));
    // 左の端のガスのボンベ
    if (K.open) for (const [u, v] of [[-hu + 0.35, hv - 1.4], [-hu + 0.8, hv - 1.35], [-hu + 0.4, hv - 0.9], [-hu + 0.9, hv - 0.8], [-hu + 0.45, hv - 0.35], [-hu + 0.95, hv - 0.25]]) { const y = Math.max(K.g(u, v), F - 0.15); K.tube(u, v, y, y + 1.05, 0.18, C(206, 210, 210), 10); K.tube(u, v, y + 1.05, y + 1.25, 0.1, C(190, 194, 196), 8); }
    return K.sign(lo, 'F', -0.25, F + 1.2, 0.34, 1.35, true);
  },
  '水晶小屋:wood'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, OLD = T(140, 128, 112), RD = P0(info.site.roof);
    K.stone(r, F); K.mass(r, F, 4.95, { mat: 'vboard', col: OLD, corner: mul(OLD, 0.7), k: 0.78 }, { col: RD, edge: C(66, 56, 56), pitch: 0.2, along: 'u', ov: 0.4, th: 0.14 });
    for (const f of ['F', 'B'] as Side[]) K.wins(r, f, F + 4.1, 2, 1.1, 0.8, C(96, 90, 84), 2); K.win(r, 'R', 0, F + 4.1, 1.2, 0.8, C(96, 90, 84), 2); K.win(r, 'F', 0.6, F + 1.5, 1.2, 0.8, C(96, 90, 84), 2);
    return undefined;
  },
  水晶小屋(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, W = C(222, 222, 216);
    K.stone(r, F); K.mass(r, F, 2.05, { mat: 'tin', col: W, corner: mul(W, 0.8), k: 0.92 }, { col: C(214, 216, 214), edge: C(170, 170, 166), pitch: 0.12, along: 'u', shed: 'B', ov: 0.25, th: 0.08 });
    for (const u of [-hu + 1, 0, hu - 1]) K.door(r, 'F', u, F, 0.8, 1.8, C(150, 150, 146), C(196, 196, 190), 1, 0);
    return undefined;
  },

  // 槍平小屋：妻の壁は、上が橙がかった茶、下が色の濃い縦の波板。まん中に黒い両開きの戸、左右に横長の窓
  '槍平小屋:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, m = P0(info.site.wall), RD = P0(info.site.roof), BK = C(48, 42, 40), P = 0.27, E = 3.05;
    K.stone(r, F);
    K.mass(r, F, E, { mat: 'tin', col: m, corner: mul(m, 0.62), k: 0.9 }, { col: RD, edge: C(62, 46, 44), pitch: P, along: 'v', ov: 0.7, th: 0.2 });
    for (const f of ['F', 'L', 'R', 'B'] as Side[]) K.face({ u0: r.u0 - 0.03, u1: r.u1 + 0.03, v0: r.v0 - 0.03, v1: r.v1 + 0.03 }, f, F, () => F + 1.15, { mat: 'tin', col: mul(m, 0.66), k: 0.88 });
    K.win(r, 'F', -3.5, F + 1.95, 2.9, 0.85, BK, 3); K.win(r, 'F', 3.4, F + 1.9, 2.4, 0.9, BK, 2);
    K.door(r, 'F', 0, F, 1.75, 2.15, BK, T(74, 52, 42), 2, 0.62);
    for (const u of [-0.9, 0.9]) K.win(r, 'F', u, F + 3.75, 0.9, 0.35, BK, 2);
    for (const f of ['L', 'R'] as Side[]) K.wins(r, f, F + 1.95, 6, 2, 0.85, BK, 2); K.wins(r, 'B', F + 1.95, 3, 1.7, 0.85, BK, 2);
    // 背もたれのある長いす（戸の左右）
    if (K.open) for (const [u, len] of [[-4.1, 2.6], [-1.95, 1.3], [3, 3]] as const) { const y = F - 0.1, c = T(150, 108, 72), v = hv + 0.45; for (const q of [-0.12, 0.06]) K.box(len, 0.05, 0.15, u, y + 0.42, v + q, K.winter ? SNOWC : c); for (const h of [0.62, 0.82]) K.box(len, 0.12, 0.04, u, y + h, v - 0.24, c); for (const e of [-1, 1]) { K.box(0.07, 0.88, 0.07, u + e * (len / 2 - 0.12), y + 0.44, v - 0.24, mul(c, 0.8)); K.box(0.07, 0.4, 0.07, u + e * (len / 2 - 0.12), y + 0.2, v + 0.1, mul(c, 0.8)); } }
    K.flue(-1.8, -4, F + E + 0.8, F + E + 2.8, SILVER, 0.14);
    return K.sign(r, 'F', 0, F + 2.75, 1.7, 0.5, true);
  },
  '槍平小屋:side'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, m = T(150, 136, 136), RD = P0(info.site.roof), BK = C(48, 42, 40);
    K.stone(r, F); K.mass(r, F, 4.2, { mat: 'tin', col: m, corner: mul(m, 0.7), k: 0.88 }, { col: mul(RD, 0.94), edge: C(62, 46, 44), pitch: 0.24, along: 'v', ov: 0.5, th: 0.18 });
    for (const y of [1.5, 3.4]) { K.win(r, 'F', 0, F + y, 2, 0.9, BK, 2); for (const f of ['L', 'R'] as Side[]) K.win(r, f, hv - 1.6, F + y, 1.6, 0.9, BK, 2); }
    return undefined;
  },
  // 冬期小屋：灰がかった茶の波板。石の土台の上の 2 階に赤い戸、赤い木の外階段
  '槍平小屋:winter'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, m = T(122, 102, 98), RD = P0(info.site.roof), RED = T(156, 46, 42), P = 0.36, E = 4.3, D = 2.35, u = 0.95;
    K.stone(r, F + 0.45, 0.2);
    K.mass(r, F + 0.4, E, { mat: 'tin', col: m, corner: mul(m, 0.72), k: 0.9 }, { col: mul(RD, 0.94), edge: C(58, 46, 46), pitch: P, along: 'v', ov: 0.55, th: 0.18 });
    K.door(r, 'F', u, F + D, 1.05, 1.75, RED, mul(RED, 0.9), 1, 0); K.quad(r, 'F', -1, 1.6, F + D + 1.95, F + D + 2.55, 0.05, RED);
    for (const f of ['L', 'R'] as Side[]) K.wins(r, f, F + 3.4, 3, 1.1, 0.7, C(70, 64, 64), 2);
    const e = u + 3.4, g = K.g(e, hv + 0.6), n = 11, v = hv + 0.6;
    K.box(1.3, 0.08, 1.1, u - 0.05, F + D - 0.04, hv + 0.55, RED);
    for (let i = 1; i < n; i++) { const k = i / n; K.box(0.26, 0.05, 0.9, u + 0.6 + (e - u - 0.6) * k, F + D + (g - F - D) * k, v, mul(RED, 0.92)); }
    for (const q of [v - 0.48, v + 0.48]) { K.bar([u + 0.6, F + D - 0.08, q], [e, g - 0.08, q], 0.07, 0.24, RED); K.bar([u + 0.6, F + D + 0.95, q], [e, g + 0.95, q], 0.07, 0.09, RED); for (const k of [0, 0.5, 1]) K.box(0.08, 1, 0.08, u + 0.6 + (e - u - 0.6) * k, F + D + (g - F - D) * k + 0.45, q, RED); }
    for (const q of [u - 0.6, u + 0.55]) { const y = K.g(q, hv + 1); K.box(0.1, F + D - y + 0.9, 0.1, q, (F + D + 0.9 + y) / 2, hv + 1.05, RED); }
    return undefined;
  },
  槍平小屋(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, m = T(158, 104, 66), RD = P0(info.site.roof), wc = info.def.part === 'wc';
    K.stone(r, F); K.mass(r, F, 2.2, { mat: 'board', col: m, corner: mul(m, 0.7) }, { col: RD, edge: C(62, 46, 44), pitch: 0.26, along: 'u', ov: 0.35, th: 0.1 });
    for (const u of wc ? [-hu + 1.1, hu - 1.1] : [0]) K.door(r, 'F', u, F, 0.85, 1.85, mul(m, 0.6), mul(m, 0.86), 1, 0.2);
    if (wc) K.win(r, 'F', 0, F + 1.7, 1.2, 0.4, mul(m, 0.6), 2);
    return undefined;
  },

  // 晴嵐荘：1 階は黒い横板、2 階は白い壁、赤い鼻隠し。右寄りに、赤い切妻の玄関。北に低い棟
  '晴嵐荘:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, W = P0(info.site.wall), RD = P0(info.site.roof), BK = C(48, 44, 44), FR = C(96, 78, 66), WD = T(172, 108, 62);
    K.stone(r, F);
    K.mass(r, F, 5.1, { mat: 'plain', col: W, corner: BK }, { col: RD, edge: mul(RD, 0.78), pitch: 0.32, along: 'u', ov: 0.75, th: 0.24 });
    for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face({ u0: r.u0 - 0.04, u1: r.u1 + 0.04, v0: r.v0 - 0.04, v1: r.v1 + 0.04 }, f, F, () => F + 2.6, { mat: 'board', col: BK, bh: 0.2, k: 0.9 });
    for (const f of ['F', 'B'] as Side[]) { K.wins(r, f, F + 3.95, 6, 1.7, 1.15, FR, 2); K.wins(r, f, F + 1.45, f === 'F' ? 3 : 5, 1.7, 1, FR, 2, undefined, f === 'F' ? 0.8 : undefined); }
    for (const f of ['L', 'R'] as Side[]) K.wins(r, f, F + 3.95, 3, 1.5, 1.1, FR, 2);
    K.win(r, 'F', hu - 1.8, F + 1.45, 1.8, 1, FR, 2);
    // 玄関
    const c = 3.1, w = 1.75, o = 2, y = F + 2.35;
    for (const s of [-1, 1]) { K.slab([c + s * (w + 0.45), y - 0.1, hv + o + 0.3], [c + s * (w + 0.45), y - 0.1, hv], [c, y + 1, hv], [c, y + 1, hv + o + 0.3], { col: RD, edge: mul(RD, 0.78), pitch: 0.5, along: 'v', th: 0.16 }, [true, false, false, true]); }
    const q: Rect = { u0: c - w, u1: c + w, v0: hv, v1: hv + o };
    K.face(q, 'F', F, (s) => y + 0.9 - Math.abs(s - c) * 0.5, { mat: 'board', col: WD, bh: 0.18 }, [c]); for (const f of ['L', 'R'] as Side[]) K.face(q, f, F, () => y, { mat: 'board', col: WD, bh: 0.18 });
    K.stone(q, F); K.door(q, 'F', c, F, 1.8, 2, T(120, 72, 44), T(150, 92, 56), 2, 0.72);
    K.flue(-4, -2, F + 6, F + 8, SILVER, 0.14);
    return K.sign(q, 'F', c, y + 0.28, 1.8, 0.34, true);
  },
  晴嵐荘(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, RD = P0(info.site.roof), BK = C(52, 48, 46), FR = C(96, 78, 66);
    K.stone(r, F); K.mass(r, F, info.def.part === 'south' ? 2.9 : 2.5, { mat: 'board', col: BK, bh: 0.2, corner: mul(BK, 0.8) }, { col: RD, edge: mul(RD, 0.78), pitch: 0.28, along: 'u', ov: 0.6, th: 0.2 });
    K.wins(r, 'F', F + 1.5, info.def.part === 'south' ? 3 : 2, 1.7, 1, FR, 2); K.wins(r, 'B', F + 1.5, 2, 1.5, 0.9, FR, 2); K.win(r, info.def.part === 'south' ? 'L' : 'R', 0, F + 1.5, 1.5, 0.9, FR, 2);
    return undefined;
  },

  // 焼岳小屋：焦げ茶の板の妻。上に黒い小屋組み、その下に低い板屋根の縁側。左に白い枠の大きな窓、右に戸、足もとは石積み
  '焼岳小屋:main'(K, info) {
    const { F, hu, hv } = K, o = 1.9, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv - o }, m = P0(info.site.wall), GR = P0(info.site.roof), P = 0.72, E = 1.75, OLD = T(112, 94, 80), V = r.v1, BEAM = T(62, 48, 40);
    K.stone({ ...r, v1: hv }, F);
    K.mass(r, F, E, { mat: 'board', col: m, corner: mul(m, 0.7), bh: 0.2 }, { col: GR, edge: mul(GR, 0.6), pitch: P, along: 'v', ov: 0.55, th: 0.12, seam: 0.42 });
    // 屋根は縁側の上まで張り出す
    const Y = F + E + hu * P + 0.17;
    for (const s of [-1, 1]) K.slab([s * (hu + 0.55), Y - (hu + 0.55) * P, V + 0.5], [s * (hu + 0.55), Y - (hu + 0.55) * P, hv + 0.35], [0, Y, hv + 0.35], [0, Y, V + 0.5], { col: GR, edge: mul(GR, 0.6), pitch: P, along: 'v', th: 0.12, seam: 0.42 }, [true, true, false, false]);
    // 小屋組み
    const at = (u: number) => Y - 0.35 - Math.abs(u) * P, z = hv + 0.1;
    K.bar([-hu + 0.3, at(hu - 0.3), z], [0, at(0), z], 0.16, 0.2, BEAM); K.bar([hu - 0.3, at(hu - 0.3), z], [0, at(0), z], 0.16, 0.2, BEAM); K.bar([-3.6, F + 3.1, z], [3.6, F + 3.1, z], 0.18, 0.22, BEAM); K.box(0.18, at(0) - F - 3.1, 0.18, 0, (at(0) + F + 3.1) / 2, z, BEAM);
    for (const s of [-1, 1]) K.bar([s * 0.1, F + 3.2, z], [s * 1.9, at(1.9), z], 0.12, 0.14, BEAM);
    // 縁側と、低い板屋根
    K.slab([-hu + 0.4, F + 2.15, hv + 0.5], [hu - 0.4, F + 2.15, hv + 0.5], [hu - 0.4, F + 2.75, V], [-hu + 0.4, F + 2.75, V], { col: T(96, 108, 98), edge: OLD, pitch: 0.25, along: 'u', th: 0.08 });
    for (const u of [-hu + 0.6, -2, 1.1, hu - 0.6]) K.box(0.17, 2.25, 0.17, u, F + 1.05, hv + 0.1, OLD);
    for (let i = 0; i < 10; i++) K.box(hu + 1.6, 0.06, 0.18, 1, F + 0.02, V + 0.1 + i * 0.2, mul(OLD, 0.92 + 0.2 * hash2(i, 4, 59)));
    K.win(r, 'F', -4, F + 1.35, 1.35, 1.4, T(214, 206, 180), 2); K.door(r, 'F', 0.4, F, 1.5, 1.95, BEAM, C(34, 28, 26), 2, 0); K.win(r, 'F', -1.8, F + 1.5, 1.2, 0.9, BEAM, 2);
    if (K.out) { K.box(1.7, 0.85, 0.5, -1.7, F + 0.45, V + 0.4, mul(OLD, 0.9)); for (let i = 0; i < 7; i++) K.box(0.18, 0.16, 0.26, -2.35 + i * 0.22, F + 0.96, V + 0.4, [T(196, 150, 60), T(70, 110, 160), T(190, 80, 60), C(220, 216, 204)][i % 4]); K.box(1.1, 0.4, 0.75, -3.9, F + 0.75, hv + 0.75, OLD); for (const [p, q] of [[-0.45, -0.3], [0.45, -0.3], [-0.45, 0.3], [0.45, 0.3]]) { const y = K.g(-3.9 + p, hv + 0.75 + q); K.box(0.09, F + 0.6 - y, 0.09, -3.9 + p, (F + 0.6 + y) / 2, hv + 0.75 + q, OLD); } }
    K.wins(r, 'B', F + 1.4, 3, 1.3, 0.9, T(140, 126, 104)); for (const f of ['L', 'R'] as Side[]) K.wins(r, f, F + 1.1, 2, 0.9, 0.55, T(140, 126, 104));
    // 北の軒の下の、黄色と橙の水のタンク
    if (K.open) for (const [v, y, c] of [[-1.9, 0, 0], [-0.7, 0, 1], [0.6, 0, 0], [-1.3, 0.75, 1], [-0.1, 0.75, 0]] as const) { const u = hu + 1.05, g = K.g(u, v); K.P.add(new THREE.CylinderGeometry(0.4, 0.4, 1.1, 12).rotateX(Math.PI / 2).translate(u, g + 0.42 + y, v), c ? T(226, 136, 40) : T(228, 184, 44)); }
    return K.sign(r, 'F', 2.7, F + 1.25, 0.7, 1.5, true);
  },
  焼岳小屋(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, wc = info.def.part === 'wc', m = wc ? T(120, 96, 76) : P0(info.site.wall), c = wc ? C(96, 158, 190) : C(176, 196, 188);
    K.stone(r, F); K.mass(r, F, wc ? 2.2 : 1.9, { mat: 'vboard', col: m, corner: mul(m, 0.7), k: 0.85 }, { col: c, edge: mul(c, 0.7), pitch: 0.18, along: 'u', shed: 'F', ov: 0.3, th: 0.08 }); K.door(r, 'F', 0, F, 0.8, 1.75, mul(m, 0.7), mul(m, 0.88), 1, 0);
    return undefined;
  },

  // 徳本峠小屋の新しい棟：黒い横板、赤いふちの赤い屋根。妻の上に小さな窓 2 つ。南に、軒の低い赤い片流れの張り出し
  '徳本峠小屋:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu + 1.9, u1: hu, v0: -hv, v1: hv }, low: Rect = { u0: -hu, u1: r.u0, v0: -hv + 0.6, v1: hv - 0.6 }, m = P0(info.site.wall), RD = P0(info.site.roof), ED = T(150, 44, 40), FR = T(134, 60, 48);
    K.stone({ ...r, u0: -hu }, F);
    const wall: Skin = { mat: 'board', col: m, corner: mul(m, 0.8), bh: 0.2, k: 0.94 };
    K.mass(r, F, 4.3, wall, { col: RD, edge: ED, pitch: 0.4, along: 'v', ov: 0.6, th: 0.18 });
    K.mass(low, F, 2.35, wall, { col: RD, edge: ED, pitch: 0.36, along: 'v', shed: 'L', ov: 0.5, th: 0.16 }, ['R']);
    const c = (r.u0 + r.u1) / 2;
    for (const u of [c - 0.65, c + 0.65]) K.win(r, 'F', u, F + 4.75, 0.7, 0.45, FR, 1); K.win(low, 'F', -hu + 0.95, F + 1.5, 1, 0.75, FR, 1);
    for (const f of ['R', 'B'] as Side[]) for (const y of [1.5, 3.55]) K.wins(r, f, F + y, 3, 1.3, 0.85, FR, 2); K.wins(low, 'L', F + 1.45, 3, 1.3, 0.75, FR, 2);
    K.door(r, 'F', hu - 1.1, F, 1, 2, FR, T(110, 82, 62), 1, 0.3); K.slab([hu - 2, F + 2.25, hv + 0.9], [hu - 0.1, F + 2.25, hv + 0.9], [hu - 0.1, F + 2.5, hv], [hu - 2, F + 2.5, hv], { col: RD, edge: ED, pitch: 0.28, along: 'u', th: 0.06 });
    if (info.lower[0]) { const y = info.lower[0].y; for (const f of ['L', 'B'] as Side[]) K.wins(r, f, y + 1.5, 2, 1.3, 0.8, FR, 2); }
    K.flue(c - 1, -2, F + 5, F + 7, SILVER, 0.12);
    return undefined;
  },
  // 古い小屋：枯れた灰色の板。石を載せた板屋根、左に張り出した受付の小窓、斜めの丸太のつっかえ棒、両わきに立てかけた板
  '徳本峠小屋:old'(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv - 1.1 }, G0 = T(138, 126, 114), RO = T(158, 150, 140), POST = T(168, 152, 134), P = 0.42, E = 2.05, V = r.v1;
    K.stone({ ...r, v1: hv }, F, 0.1);
    K.mass(r, F, E, { mat: 'vboard', col: G0, corner: mul(G0, 0.76), k: 0.8 }, { col: RO, edge: mul(G0, 0.8), pitch: P, along: 'v', ov: 0.75, th: 0.12, seam: 0.3 });
    // 妻の前へ出た軒の下の小屋組み
    const Y = F + E + hu * P + 0.17; for (const s of [-1, 1]) { K.slab([s * (hu + 0.75), Y - (hu + 0.75) * P, V + 0.7], [s * (hu + 0.75), Y - (hu + 0.75) * P, hv + 0.45], [0, Y, hv + 0.45], [0, Y, V + 0.7], { col: RO, edge: mul(G0, 0.8), pitch: P, along: 'v', th: 0.12, seam: 0.3 }, [true, true, false, false]); K.bar([s * hu, F + E + 0.02, hv + 0.2], [0, F + E + hu * P - 0.05, hv + 0.2], 0.12, 0.16, mul(G0, 0.86)); }
    K.bar([-hu, F + E - 0.02, hv + 0.2], [hu, F + E - 0.02, hv + 0.2], 0.16, 0.18, G0);
    // 受付の張り出し
    const b: Rect = { u0: -hu + 0.35, u1: -hu + 2.75, v0: V, v1: hv + 0.05 };
    for (const f of ['F', 'L', 'R'] as Side[]) K.face(b, f, F, () => F + 1.95, { mat: 'vboard', col: T(112, 88, 70), k: 0.82 });
    K.win(b, 'F', (b.u0 + b.u1) / 2, F + 1.35, 2, 1, T(168, 150, 126), 4); K.quad(b, 'F', b.u0 + 1, b.u0 + 1.5, F + 0.55, F + 0.8, 0.06, C(226, 222, 210));
    K.slab([b.u0 - 0.35, F + 1.98, hv + 0.6], [b.u1 + 0.35, F + 1.98, hv + 0.6], [b.u1 + 0.35, F + 2.3, V], [b.u0 - 0.35, F + 2.3, V], { col: RO, edge: mul(G0, 0.8), pitch: 0.28, along: 'u', th: 0.1, seam: 0.3 });
    for (let i = 0; i < 5; i++) K.P.add(new THREE.DodecahedronGeometry(0.15 + 0.06 * hash2(i, 1, 60)).translate(b.u0 + 0.2 + i * 0.5, F + 2.27, hv + 0.15), mul(STONE, 0.9 + 0.2 * hash2(i, 2, 60)));
    for (let i = 0; i < 14; i++) { const s = i & 1 ? 1 : -1, u = s * (0.5 + 2.2 * hash2(i, 3, 60)), v = -hv + 0.4 + (2 * hv - 0.6) * hash2(i, 4, 60); K.P.add(new THREE.DodecahedronGeometry(0.13 + 0.08 * hash2(i, 5, 60)).translate(u, Y - Math.abs(u) * P + 0.08, v), mul(STONE, 0.8 + 0.3 * hash2(i, 6, 60))); }
    K.door(r, 'F', hu - 1.2, F, 1.4, 1.85, mul(G0, 0.7), mul(G0, 0.84), 2, 0);
    // 丸太のつっかえ棒
    for (const [u, w] of [[-hu + 0.1, -0.7], [0.45, 0.35], [hu - 0.1, 1.2]]) { const v = hv + 2, g = K.g(u + w, v); K.bar([u + w, g - 0.25, v], [u, F + E, hv + 0.15], 0.15, 0.15, POST); }
    // 両わきの板
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const v0 = -hv + 0.3 + i * 1.6, v1 = v0 + 1.55, u = s * (hu + 1.35), g = Math.min(K.g(u, v0), K.g(u, v1)); K.W.poly([[u, g - 0.1, v0], [u, g - 0.1, v1], [s * (hu + 0.12), F + E - 0.1, v1], [s * (hu + 0.12), F + E - 0.1, v0]], [s, 0.5, 0], mul(T(166, 158, 146), 0.9 + 0.16 * hash2(i, s + 3, 61))); K.W.poly([[u, g - 0.1, v0], [u, g - 0.1, v1], [s * (hu + 0.12), F + E - 0.1, v1], [s * (hu + 0.12), F + E - 0.1, v0]], [-s, -0.5, 0], mul(G0, 0.7)); }
    return undefined;
  },
  徳本峠小屋(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, W = C(208, 206, 198), B = C(150, 178, 214);
    K.stone(r, F); K.mass(r, F, 2.1, { mat: 'vboard', col: W, corner: mul(W, 0.8), k: 0.9 }, { col: B, edge: mul(B, 0.8), pitch: 0.22, along: 'u', ov: 0.35, th: 0.1 }); for (const u of [-hu + 1, hu - 1]) K.door(r, 'F', u, F, 0.8, 1.8, C(120, 112, 100), C(168, 158, 142), 1, 0.2);
    return undefined;
  },

  // 穂高平小屋：幅の広い妻。棟は右に寄る。上は白い板、下は黒い波板と丸石積み。左の低い軒の下は、柱の並ぶ吹きさらしの縁
  '穂高平小屋:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, W = P0(info.site.wall), RD = P0(info.site.roof), BK = C(70, 66, 64), RED = T(142, 54, 46), WD = T(120, 98, 78), at = 5.6, H = 7.6, eL = 2.1, eR = 0.9;
    const top = (s: number) => F + (s <= at ? eL + ((H - eL) * (s + hu)) / (at + hu) : H - ((H - eR) * (s - at)) / (hu - at));
    K.stone(r, F);
    for (const f of ['F', 'B'] as Side[]) K.face(r, f, F, top, { mat: 'vboard', col: W, k: 0.93 }, [at]);
    K.face(r, 'L', F, () => F + eL, { mat: 'tin', col: BK, k: 0.86 }); K.face(r, 'R', F, () => F + eR, { mat: 'tin', col: BK, k: 0.86 });
    // 屋根：長い左と、急で短い右
    const R: RoofDef = { col: RD, edge: T(70, 54, 50), pitch: 0.4, along: 'v', th: 0.2, seam: 0.5 }, v0 = -hv - 0.6, v1 = hv + 0.8, kL = (H - eL) / (at + hu), kR = (H - eR) / (hu - at);
    K.slab([-hu - 0.9, F + eL + 0.18 - 0.9 * kL, v0], [-hu - 0.9, F + eL + 0.18 - 0.9 * kL, v1], [at, F + H + 0.18, v1], [at, F + H + 0.18, v0], R, [true, true, false, true]);
    K.slab([hu + 0.3, F + eR + 0.18 - 0.3 * kR, v0], [hu + 0.3, F + eR + 0.18 - 0.3 * kR, v1], [at, F + H + 0.18, v1], [at, F + H + 0.18, v0], R, [true, true, false, true]);
    // 正面の下：黒い波板、右の端は丸石積み
    const f1 = { ...r, v1: hv + 0.04 }, cut = 2.55;
    K.face({ ...f1, u0: -hu + 0.02, u1: hu - 0.02 }, 'F', F, (s) => Math.min(F + cut, top(s) - 0.05), { mat: 'tin', col: BK, k: 0.84 }, [hu - (cut - eR) / kR - 0.02]);
    K.face({ ...f1, u0: at - 1.2, u1: hu - 0.05, v1: hv + 0.12 }, 'F', F, (s) => Math.min(F + 1.6, top(s) - 0.1), { mat: 'cobble', col: C(128, 122, 114) }, [hu - (1.6 - eR) / kR - 0.05]);
    // 2 階：白い壁に、暗い枠と赤い戸の窓、低い手すり
    for (const u of [-0.6, 3.1]) K.quad(r, 'F', u - 1.05, u + 1.05, F + 2.75, F + 2.85, 0.05, WD);
    K.win(r, 'F', -0.6, F + 3.6, 1.7, 1.15, RED, 2); K.door(r, 'F', 4.6, F + 2.95, 1.7, 1.75, RED, T(120, 60, 50), 2, 0.6); K.quad(r, 'F', -3.6, -2.9, F + 3.2, F + 3.6, 0.04, GLASS);
    K.bar([-4.6, F + 2.8, hv + 0.06], [hu - 1.6, F + 2.8, hv + 0.06], 0.08, 0.16, WD); K.bar([1.6, F + 4.95, hv + 0.06], [at + 1.4, F + 4.95, hv + 0.06], 0.06, 0.14, WD);
    K.box(4.2, 0.1, 0.8, 4.7, F + 2.86, hv + 0.42, WD); for (let i = 0; i <= 10; i++) K.box(0.05, 0.6, 0.05, 2.7 + i * 0.4, F + 3.2, hv + 0.78, WD); K.bar([2.6, F + 3.5, hv + 0.78], [6.8, F + 3.5, hv + 0.78], 0.07, 0.08, WD);
    // 1 階の縁：低い片流れの屋根、曲がった丸太の柱、机
    const a = -hu + 0.2, b = 3.4, d = 2.6;
    K.slab([a - 0.3, F + 2.1, hv + d + 0.4], [b + 0.2, F + 2.1, hv + d + 0.4], [b + 0.2, F + 2.6, hv], [a - 0.3, F + 2.6, hv], { col: T(150, 142, 132), edge: WD, pitch: 0.2, along: 'u', th: 0.08, seam: 0.4 });
    for (let i = 0; i < 6; i++) { const u = a + 0.2 + ((b - a - 0.4) * i) / 5, g = K.g(u, hv + d); K.tube(u + 0.06 * (i % 2 ? 1 : -1), hv + d, g - 0.2, F + 2.1, 0.1 + 0.03 * (i % 3), T(118, 104, 90), 8); }
    for (let i = 0; i < 12; i++) K.box(b - a, 0.07, d / 12 - 0.02, (a + b) / 2, F + 0.02, hv + ((i + 0.5) * d) / 12, mul(WD, 0.9 + 0.2 * hash2(i, 6, 62)));
    K.bar([a, F - 0.12, hv + d - 0.05], [b, F - 0.12, hv + d - 0.05], 0.12, 0.24, mul(WD, 0.8));
    K.win(f1, 'F', -6.4, F + 1.35, 2.6, 1.1, WD, 3); K.win(f1, 'F', -2.6, F + 1.35, 2.6, 1.1, WD, 3); K.door(f1, 'F', 1.6, F, 1.7, 2, WD, C(58, 50, 46), 2, 0.55);
    for (const y of [1.5, 3.9]) K.wins(r, 'B', F + y, 3, 1.5, 0.9, WD, 2, -3, at); K.wins(r, 'L', F + 1.3, 2, 1.5, 0.8, WD, 2);
    if (K.out) for (const u of [-6.6, -3.4, -0.4]) { K.box(1.8, 0.06, 0.7, u, F + 0.76, hv + 1.35, T(166, 104, 62)); for (const e of [-0.7, 0.7]) K.box(0.08, 0.7, 0.5, u + e, F + 0.4, hv + 1.35, WD); for (const q of [-0.62, 0.62]) K.box(1.7, 0.05, 0.26, u, F + 0.46, hv + 1.35 + q, T(150, 96, 60)); }
    return undefined;
  },
  穂高平小屋(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, m = T(150, 116, 84), RD = P0(info.site.roof);
    K.stone(r, F); K.mass(r, F, 2.4, { mat: 'board', col: m, corner: mul(m, 0.7) }, { col: RD, edge: mul(RD, 0.6), pitch: 0.4, along: 'u', ov: 0.5, th: 0.14 }); for (const u of [-1.3, 1.3]) K.door(r, 'F', u, F, 0.9, 1.95, mul(m, 0.6), mul(m, 0.84), 1, 0.25); K.win(r, 'F', 0, F + 1.8, 0.9, 0.4, mul(m, 0.6), 2);
    return undefined;
  },

  // 滝谷避難小屋：コンクリートブロックの目地、ほとんど平らな屋根、正面の壁から立つ四角い煙突。前は苔のついた石積みの台
  '滝谷避難小屋:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, G0 = P0(info.site.wall), RF = P0(info.site.roof), ED = T(84, 62, 50), H = 2.45, MOSS = C(108, 116, 84);
    const blocks = (q: Rect, f: Side, y0: number, y1: number) => {
      const [a, b] = f === 'F' || f === 'B' ? [q.u0, q.u1] : [q.v0, q.v1], n = Math.ceil((y1 - y0) / 0.2);
      K.quad(q, f, a, b, y0, y1, 0, mul(G0, 0.72));
      for (let i = 0; i < n; i++) for (let s = a - (i & 1 ? 0.2 : 0); s < b; s += 0.4) { const p = Math.max(a, s) + 0.012, e = Math.min(b, s + 0.4) - 0.012; if (e - p > 0.04) K.quad(q, f, p, e, y0 + i * 0.2 + 0.012, Math.min(y1, y0 + (i + 1) * 0.2) - 0.006, 0.012, mul(G0, (0.86 + 0.2 * hash2(Math.round(s * 5), i, 63)) * (i < 3 ? 0.88 : 1))); }
    };
    K.stone(r, F, 0.3, mul(MOSS, 1.05));
    for (const f of ['F', 'B', 'L', 'R'] as Side[]) blocks(r, f, F, F + H);
    K.roof(r, F + H, { col: RF, edge: ED, pitch: 0.1, along: 'u', ov: 0.4, th: 0.14 });
    for (const f of ['L', 'R'] as Side[]) K.face(r, f, F + H, (s) => F + H + (hv - Math.abs(s)) * 0.1 + 0.05, { mat: 'plain', col: mul(G0, 0.9) }, [0]);
    const c: Rect = { u0: 0.55, u1: 1.45, v0: hv - 0.02, v1: hv + 0.62 };
    for (const f of ['F', 'L', 'R', 'B'] as Side[]) blocks(c, f, f === 'B' ? F + H : F - 0.4, F + H + 1.5); K.box(1.02, 0.1, 0.78, 1, F + H + 1.54, hv + 0.3, mul(G0, 0.7));
    K.win(r, 'F', -1.7, F + 1.65, 1.1, 0.75, C(206, 206, 200), 2); K.win(r, 'F', 2.5, F + 1.5, 0.8, 0.5, C(120, 100, 84), 1); K.win(r, 'B', 0.8, F + 1.65, 1, 0.7, C(206, 206, 200), 2);
    K.door(r, 'L', 0.4, F, 0.9, 1.85, ED, T(116, 92, 74), 1, 0);
    // 台：苔のついた石
    for (let i = 0; i < 46; i++) { const h = (k: number) => hash2(i, k, 64), side = i % 4, u = side === 3 ? -hu - 0.8 - 1.2 * h(1) : -hu - 1 + (2 * hu + 2.4) * h(1), v = side === 3 ? -hv + 2 * hv * h(2) : hv + 0.75 + 1.7 * h(2), s = 0.28 + 0.3 * h(3); if (K.td(u, v) < 1.4) continue; K.P.add(new THREE.DodecahedronGeometry(s).scale(1.2, 0.75, 1).rotateY(h(4) * 3).translate(u, K.g(u, v) + s * 0.2, v), K.winter ? SNOWC : mul(h(5) > 0.45 ? MOSS : C(150, 146, 136), 0.8 + 0.35 * h(6))); }
    return undefined;
  },

  // 徳沢ロッヂ：黒に近い横板の大きな妻。棟は右に寄る。2 階の幅いっぱいにベランダ、軒を受ける細い柱。1 階の前は石敷き、苔ののった石垣に石段 2 つ
  '徳沢ロッヂ:main'(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, m = P0(info.site.wall), RF = P0(info.site.roof), FR = T(76, 54, 44), RAIL = T(64, 50, 46), MOSS = C(120, 142, 62), RCK = C(104, 100, 92), at = 3.6, P = 0.27, E = 4.1;
    K.stone(r, F);
    K.mass(r, F, E, { mat: 'board', col: m, corner: mul(m, 0.8), bh: 0.2, k: 0.94 }, { col: RF, edge: T(74, 60, 56), pitch: P, along: 'v', ov: 1.5, th: 0.26, at });
    // 2 階：間を空けた掃き出しの窓。1 階：入口 2 つと、続いた窓
    for (const u of [-11.2, -7, -2.6, 3.2, 6.4, 11]) K.win(r, 'F', u, F + 3.95, u === 6.4 ? 1.9 : 2, 1.75, FR, 3); for (const u of [-9.2, -4.8, 0.5, 1.6, 9]) K.win(r, 'F', u, F + 4.35, 0.8, 0.5, FR, 1);
    K.door(r, 'F', -3.2, F, 3.4, 2.05, FR, T(66, 46, 38), 4, 0.6); K.door(r, 'F', 9.4, F, 1.7, 2.05, FR, T(66, 46, 38), 2, 0.7); K.win(r, 'F', 4, F + 1.45, 2.8, 1.15, FR, 2); K.win(r, 'F', 1, F + 1.45, 1.6, 1.15, FR, 2); K.win(r, 'F', -7.4, F + 1.45, 2.4, 1.15, FR, 2); K.win(r, 'F', -11.4, F + 1.45, 2.4, 1.15, FR, 2); K.win(r, 'F', 12.4, F + 1.45, 1.6, 1.1, FR, 2);
    // ベランダ
    const o = 1.45, y = F + 2.8;
    K.box(2 * hu, 0.16, o, 0, y - 0.08, hv + o / 2, RAIL); K.box(2 * hu, 0.42, 0.1, 0, y + 0.02, hv + o, mul(m, 1.06));
    for (const h of [0.55, 0.95]) K.bar([-hu, y + h, hv + o - 0.04], [hu, y + h, hv + o - 0.04], 0.08, 0.14, RAIL);
    for (let u = -hu; u <= hu + 0.01; u += hu / 9) K.box(0.09, 0.95, 0.09, u, y + 0.48, hv + o - 0.04, RAIL);
    for (const u of [-hu + 0.2, -9.2, -2.9, at, 9.6, hu - 0.2]) { const t1 = F + E + 0.1 + (Math.max(hu - at, at + hu) - Math.abs(u - at)) * P; K.box(0.16, t1 - y, 0.16, u, (t1 + y) / 2, hv + o - 0.12, RAIL); }
    for (const f of ['L', 'R'] as Side[]) for (const q of [1.5, 3.95]) K.wins(r, f, F + q, 4, 1.8, 1.05, FR, 2); for (const q of [1.5, 3.95]) K.wins(r, 'B', F + q, 7, 1.7, 1.05, FR, 2);
    // 苔ののった低い石垣と、袖壁つきの石段 2 つ
    const top = F - 0.12, w = hv + 4.35;
    const wall = (a: number, b: number) => { if (b - a < 0.3) return; const q: Rect = { u0: a, u1: b, v0: w - 0.45, v1: w }; K.stone(q, top + 0.42, 0.02, RCK); if (!K.winter) for (let u = a; u < b - 0.05; u += 0.4) K.box(Math.min(0.42, b - u), 0.1 + 0.05 * hash2(Math.round(u * 5), 1, 65), 0.56, u + 0.2, top + 0.45, w - 0.22, mul(MOSS, 0.85 + 0.3 * hash2(Math.round(u * 5), 2, 65))); };
    const st: [number, number][] = [[-3.4, 1.75], [9.4, 1.05]]; let p = -hu + 1;
    for (const [c, h] of st) {
      wall(p, c - h - 0.5); p = c + h + 0.5;
      const L = 1.3, g = K.g(c, w + L + 1.3), n = Math.max(3, Math.round((top - g) / 0.2)), run = 1.3;
      K.box(2 * h, 0.7, L + 0.5, c, top - 0.33, w + (L - 0.5) / 2, C(150, 146, 136));
      for (let i = 0; i < n; i++) { const a = top - ((top - g) * (i + 0.5)) / n; K.box(2 * h, a - g + 0.5, run / n + 0.02, c, (a + g - 0.5) / 2, w + L + (run * (i + 0.5)) / n, mul(C(150, 146, 136), 0.9 + 0.16 * hash2(i, c, 66))); }
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const R = run + L + 0.3, v = w - 0.45 + (R * (i + 0.5)) / 6, y0 = K.g(c + s * (h + 0.26), v), yt = top + 0.45 - ((top - g) * Math.max(0, i - 1.6)) / 5; const q: Rect = { u0: c + s * (h + 0.26) - 0.24, u1: c + s * (h + 0.26) + 0.24, v0: v - R / 12, v1: v + R / 12 }; for (const f of ['F', 'L', 'R'] as Side[]) K.face(q, f, y0 - 0.3, () => yt, { mat: 'cobble', col: RCK, bh: 0.28 }); K.box(0.54, 0.12, R / 6 + 0.02, (q.u0 + q.u1) / 2, yt + 0.03, v, K.winter ? SNOWC : mul(MOSS, 0.86 + 0.24 * hash2(i, s + 2, 67))); }
    }
    wall(p, hu - 1);
    K.flue(-6, -3, F + 5.5, F + 8.2, SILVER, 0.16);
    return K.sign(r, 'F', -0.6, F + 5.55, 4.4, 0.7);
  },
  徳沢ロッヂ(K, info) { const m = P0(info.site.wall), c = P0(info.site.roof); plainBlock(K, info, { mat: 'board', col: mul(m, 1.1), corner: mul(m, 0.8) }, c, T(76, 54, 44), T(74, 60, 56)); return undefined; },

  // 横尾避難小屋：灰色に枯れた縦板。妻の三角は横板、腰は斜めの板、軒のふちはクリーム色。太い丸太の柱と横木、入口は正面の右寄りで、上に灰緑の板、左に茶色の説明の札
  横尾避難小屋(K, info) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, POST = T(128, 116, 102), y0 = F + 0.4, E = 2.65, P = 0.46, CR = T(206, 192, 158), Y = y0 + E;
    K.stone(r, y0, 0.12);
    K.mass(r, y0, E, { mat: 'vboard', col: WITHER, k: 0.82 }, { col: P0(info.def.roof ?? info.site.roof), edge: CR, pitch: P, along: 'v', ov: 0.85, th: 0.16 });
    // 妻の三角：横板
    for (const f of ['F', 'B'] as Side[]) K.face({ ...r, u0: -hu + 0.05, u1: hu - 0.05, v0: r.v0 - 0.04, v1: r.v1 + 0.04 }, f, Y, (s) => Y + (hu - Math.abs(s)) * P, { mat: 'board', col: mul(WITHER, 1.06), bh: 0.2 }, [0]);
    // 腰：斜めの板
    const waist = (f: Side, a: number, b: number) => {
      if (b - a < 0.4) return;
      const q = { u0: r.u0 - 0.03, u1: r.u1 + 0.03, v0: r.v0 - 0.03, v1: r.v1 + 0.03 }, h = 0.95, n = Math.round((b - a + h) / 0.2);
      K.quad(q, f, a, b, y0 + 0.05, y0 + h, 0.005, mul(WITHER, 0.62));
      for (let i = 0; i < n; i++) { const s = a - h + 0.2 * i, lo = Math.max(0, (a - s) ), hi = Math.min(h, b - s); if (hi - lo < 0.05) continue; const p = (d: number, y: number): P3 => K.on(q, f, Math.min(b, Math.max(a, s + d)), y0 + y, 0.012); K.W.poly([p(lo, lo), p(lo + 0.17, lo), p(hi + 0.17, hi), p(hi, hi)], [N[f][0], 0, N[f][1]], mul(WITHER, 0.88 + 0.2 * hash2(i, f.charCodeAt(0), 68))); }
      K.quad(q, f, a, b, y0 + h, y0 + h + 0.1, 0.03, POST);
    };
    const c = hu * 0.38;
    waist('F', -hu, c - 0.85); waist('F', c + 0.85, hu); for (const f of ['B', 'L', 'R'] as Side[]) waist(f, f === 'B' ? -hu : -hv, f === 'B' ? hu : hv);
    for (const u of [-hu, -hu / 3, c - 0.9, c + 0.9, hu]) K.tube(u, hv, F + 0.1, Y, 0.17, POST, 9);
    for (let i = 0; i <= 4; i++) { const u = -hu + (2 * hu * i) / 4, v = -hv + (2 * hv * i) / 4; K.tube(u, -hv, F + 0.1, Y, 0.15, POST, 9); for (const e of [-hu, hu]) K.tube(e, v, F + 0.1, Y, 0.15, POST, 9); }
    for (const v of [-hv, hv]) K.bar([-hu - 0.45, Y, v], [hu + 0.45, Y, v], 0.26, 0.26, POST); for (const u of [-hu, hu]) K.bar([u, Y, -hv - 0.45], [u, Y, hv + 0.45], 0.22, 0.22, POST);
    K.box(0.24, hu * P, 0.24, 0, Y + (hu * P) / 2, hv + 0.02, POST);
    K.door(r, 'F', c, y0, 1.5, 1.95, POST, mul(WITHER, 0.74), 2, 0.25);
    K.quad(r, 'F', c - 0.75, c + 0.75, y0 + 2.12, y0 + 2.42, 0.19, C(128, 142, 126)); K.quad(r, 'F', -hu / 3 + 0.45, -hu / 3 + 1.35, y0 + 1.2, y0 + 1.85, 0.05, T(112, 72, 46));
    K.win(r, 'F', -hu * 0.68, y0 + 1.6, 1.3, 0.75, POST);
    for (const f of ['B', 'L', 'R'] as Side[]) for (const s of [-0.55, 0.55]) K.win(r, f, s * (f === 'B' ? hu : hv), y0 + 1.6, 1.3, 0.75, POST);
    K.steps(c, hv + 0.12, y0, STONE, 2);
    return undefined;
  },
};

/** 半割りの丸太のベンチ */
function logBench(K: Carpenter, u: number, v: number, a: number, len = 2.2, y = K.g(u, v)) {
  const c = Math.cos(a), s = Math.sin(a);
  K.P.add(new THREE.CylinderGeometry(0.21, 0.21, len, 9, 1, false).rotateZ(Math.PI / 2).rotateY(a).translate(u, y + 0.34, v), LOG);
  for (const e of [-1, 1]) K.P.add(new THREE.CylinderGeometry(0.13, 0.13, 0.5, 8).rotateX(Math.PI / 2).rotateY(a).translate(u + e * len * 0.33 * c, y + 0.1, v - e * len * 0.33 * s), mul(LOG, 0.75));
}

export function routeBlock(hb: HutBox, info: BlockInfo, t: Terrain): HutBuild {
  const K = new Carpenter(hb, t, info.front), draw = BLOCK[`${hb.name}:${info.def.part ?? ''}`] ?? BLOCK[hb.name];
  const board = draw(K, info), out = K.done(board);
  if (info.decks.length) {
    const D = new Parts();
    for (const d of info.decks) deckGeometry(D, hb, d, t);
    if (D.list.length) { D.list.push(out.geo); out.geo = D.merge()!; }
  }
  if (info.def.main) {
    const D = new Parts();
    goodsGeometry(D, hb, t);
    if (D.list.length) { D.list.push(out.geo); out.geo = D.merge()!; }
  }
  return out;
}

// ---------------------------------------------------------------- 名前の点のない建物（sim/routehuts.ts の ROUTE_BLDS）

/** 遠くの形に使う、壁と屋根の色 */
const spanOf = (r: Rect, f: Side): [number, number] => (f === 'F' || f === 'B' ? [r.u0, r.u1] : [r.v0, r.v1]);
const FAR_LOOK: Record<string, { wall: THREE.Color; roof: THREE.Color; pitch: number }> = {
  babahut: { wall: C(140, 134, 124), roof: C(104, 102, 104), pitch: 0.4 }, babawc: { wall: T(128, 92, 66), roof: T(176, 74, 58), pitch: 0.45 },
  myojinkan: { wall: C(224, 220, 208), roof: C(150, 150, 148), pitch: 0.36 }, myojinkan2: { wall: C(224, 220, 208), roof: T(136, 112, 106), pitch: 0.36 }, myojinkan3: { wall: C(224, 220, 208), roof: T(136, 118, 112), pitch: 0.36 },
  kannon: { wall: C(150, 152, 150), roof: T(168, 92, 74), pitch: 0.3 }, kannonwc: { wall: T(132, 96, 70), roof: T(96, 82, 74), pitch: 0.35 }, tanbase: { wall: T(140, 106, 78), roof: C(92, 92, 92), pitch: 0.4 },
  tenjin: { wall: T(206, 194, 168), roof: T(98, 76, 66), pitch: 0.28 }, katahut2: { wall: C(46, 42, 40), roof: T(134, 52, 46), pitch: 0.4 },
  sonannex: { wall: T(214, 200, 170), roof: T(84, 128, 98), pitch: 0.3 }, sonwc: { wall: T(128, 80, 60), roof: C(110, 108, 106), pitch: 0.1 },
  tsubawc: { wall: T(88, 72, 62), roof: C(84, 84, 86), pitch: 0.36 }, nakabusa: { wall: T(172, 112, 72), roof: C(82, 80, 80), pitch: 0.36 },
  shinhotaka: { wall: T(104, 78, 62), roof: T(86, 76, 72), pitch: 0.4 },
};
const DUTCH = T(82, 62, 50), PLASTERW = C(226, 222, 210);

/** 白い壁に、焦げ茶の柱と横木 */
function timbered(K: Carpenter, r: Rect, eave: number, gap: number, skip: Side[] = []) {
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) {
    if (skip.includes(f)) continue;
    const [a, b] = f === 'F' || f === 'B' ? [r.u0, r.u1] : [r.v0, r.v1], n = Math.max(1, Math.round((b - a) / gap));
    for (let i = 0; i <= n; i++) K.quad(r, f, Math.max(a, a + ((b - a) * i) / n - 0.09), Math.min(b, a + ((b - a) * i) / n + 0.09), K.F, K.F + eave, 0.035, DUTCH);
    for (const y of [0.05, eave / 2, eave - 0.1]) K.quad(r, f, a, b, K.F + y - 0.09, K.F + y + 0.09, 0.04, DUTCH);
  }
}

/** 工事の足場：銀色のパイプの縦横と、板の通路を 3 段。あとで外せるように建物とは分けて組む（sim/routehuts.ts の ANNEX_SCAFFOLD） */
function scaffold(K: Carpenter, r: Rect, top: number) {
  const g = SCAFFOLD_GAP, D = 0.62, q: Rect = { u0: r.u0 - g, u1: r.u1 + g, v0: r.v0 - g, v1: r.v1 + g }, TUBE = C(186, 190, 194), PLANK = C(150, 154, 156);
  const c: [number, number][] = [[q.u0, q.v1], [q.u1, q.v1], [q.u1, q.v0], [q.u0, q.v0]], lifts = [1.75, 3.5, 5.25].map((y) => K.F + y);
  c.forEach((a, i) => {
    const b = c[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / 1.8), du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L, at = (s: number): [number, number] => [a[0] + du * s, a[1] + dv * s];
    for (let k = 0; k < n; k++) {
      const p = at((L * k) / n), e = at((L * (k + 1)) / n), y0 = K.g(...p) - 0.1;
      K.tube(p[0], p[1], y0, top, 0.028, TUBE, 5);
      for (const y of lifts) for (const h of [0, 0.95]) if (y + h < top) K.bar([p[0], y + h, p[1]], [e[0], y + h, e[1]], 0.045, 0.045, TUBE);
      // 通路の板は、柱と壁のあいだ
      for (const y of lifts) { const m = at((L * (k + 0.5)) / n), w = D * 0.36; K.box(Math.abs(du) > 0.5 ? L / n - 0.04 : w, 0.04, Math.abs(du) > 0.5 ? w : L / n - 0.04, m[0] + dv * -0.22, y + 0.03, m[1] + du * -0.22, PLANK); }
      if (k % 3 === 1) K.bar([p[0], y0 + 0.2, p[1]], [e[0], lifts[0], e[1]], 0.035, 0.035, TUBE);
    }
  });
}

const OWN: Record<string, (K: Carpenter) => void> = {
  // 尊仏山荘の別館：灰色のコンクリートの土台に、ベージュの横板の 2 階建て、緑の折れ板の金属屋根。1 階に大きな窓 3 つ、2 階に 1 つ
  sonannex(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BE = T(214, 200, 170), ALU = C(120, 120, 118), GRN = T(84, 128, 98), q: Rect = { u0: r.u0 - 0.06, u1: r.u1 + 0.06, v0: r.v0 - 0.06, v1: r.v1 + 0.06 }, lo = K.gMin(q, 0.2) - 0.6;
    for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(q, f, lo, () => F, { mat: 'plain', col: C(170, 170, 164) });
    K.W.poly([[q.u0, F, q.v0], [q.u1, F, q.v0], [q.u1, F, q.v1], [q.u0, F, q.v1]], [0, 1, 0], C(170, 170, 164));
    K.mass(r, F, 5.1, { mat: 'board', col: BE, corner: mul(BE, 0.86), k: 0.92, bh: 0.24 }, { col: GRN, edge: mul(GRN, 0.7), pitch: 0.3, along: 'v', ov: 0.55, th: 0.14, seam: 0.3 });
    for (const u of [-2.45, 0, 2.45]) K.win(r, 'F', u, F + 1.45, 1.75, 1.6, ALU, 2);
    K.win(r, 'F', 0, F + 4, 1.9, 1.2, ALU, 2);
    for (const f of ['L', 'R'] as Side[]) { K.wins(r, f, F + 1.5, 3, 1.3, 1, ALU); K.wins(r, f, F + 4, 3, 1.3, 0.9, ALU); }
    K.win(r, 'B', 0, F + 4, 1.6, 0.9, ALU);
    if (ANNEX_SCAFFOLD) scaffold(K, r, F + 6.3);
  },
  // 尊仏山荘のトイレ：山荘の西の壁につながる茶色の平屋。西の半分の屋根に、窓の並ぶ灰色の金属の箱がのる
  sonwc(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = T(154, 98, 72), FR = T(74, 54, 44), GR = C(132, 130, 126), W = C(226, 226, 220);
    K.stone(r, F, 0.08);
    K.mass(r, F, 2.45, { mat: 'board', col: BR, corner: FR, k: 0.84, bh: 0.24 }, { col: C(104, 102, 100), edge: FR, pitch: 0.05, along: 'u', shed: 'B', ov: 0.18, th: 0.12, seam: 0.4 });
    const up: Rect = { u0: -hu + 0.12, u1: 0.55, v0: -hv + 0.3, v1: hv - 0.7 };
    K.mass(up, F + 2.5, 1.15, { mat: 'tin', col: GR, corner: mul(GR, 0.8), k: 0.92 }, { col: C(96, 94, 92), edge: mul(GR, 0.6), pitch: 0.05, along: 'u', shed: 'B', ov: 0.15, th: 0.08 });
    K.wins(up, 'F', F + 3.15, 2, 0.95, 0.55, W, 1);
    // 山荘に近い側の入口（暗いくぼみ）と、白い案内の板 2 枚
    K.door(r, 'F', 1.05, F, 1.05, 2, FR, C(34, 28, 24), 1, 0);
    for (const [u, w, h] of [[-1.15, 1.1, 0.72], [-0.02, 0.74, 0.86]]) { K.quad(r, 'F', u - w / 2 - 0.03, u + w / 2 + 0.03, F + 1.05, F + 1.11 + h, 0.03, FR); K.quad(r, 'F', u - w / 2, u + w / 2, F + 1.08, F + 1.08 + h, 0.045, W); }
    K.steps(1.05, hv, F, STONE, 1.2);
  },
  // ババ平の石の小屋：丸石をモルタルで積んだ平屋。まわりに低い石垣、わきにホースを引いた水場
  babahut(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, FR = T(110, 82, 62), W = C(150, 144, 134);
    K.stone(r, F, 0.1, W);
    K.mass(r, F, 2.35, { mat: 'cobble', col: W }, { col: C(104, 102, 104), edge: FR, pitch: 0.4, along: 'u', ov: 0.55 });
    K.door(r, 'F', -0.9, F, 1.2, 1.95, FR, mul(FR, 1.15), 2, 0.35); K.win(r, 'F', 2, F + 1.4, 1.5, 0.9, FR); K.win(r, 'F', -3, F + 1.4, 1, 0.8, FR);
    for (const f of ['L', 'R', 'B'] as Side[]) K.wins(r, f, F + 1.45, f === 'B' ? 2 : 1, 1, 0.75, FR);
    K.steps(-0.9, hv, F, STONE, 1.5);
    K.flue(2.6, -1, F + 2.8, F + 4.1, C(110, 108, 106));
    for (const [u0, u1, v0, v1] of [[-hu - 6.5, -hu - 1.4, 1.2, 1.65], [hu + 1.4, hu + 7, -1.6, -1.15], [-hu - 5.6, -hu - 1.2, -4.6, -4.15]]) wallRun(K, u0, u1, (v0 + v1) / 2, 0.55);
    // 水場：板の台の流しと、青いホース。小屋の人が引くので、閉まっている間はない
    if (!K.out) return;
    const u = hu + 2.4, v = hv + 0.4, y = K.g(u, v), HOSE = T(70, 116, 160);
    for (const a of [-0.5, 0.5]) for (const b of [-0.24, 0.24]) K.box(0.08, 0.7, 0.08, u + a, y + 0.3, v + b, WOOD);
    K.box(1.3, 0.16, 0.62, u, y + 0.7, v, SILVER); K.box(1.14, 0.02, 0.48, u, y + 0.785, v, C(96, 128, 142));
    K.tube(u, v - 0.4, y - 0.1, y + 1.2, 0.03, WOOD); K.bar([u, y + 1.18, v - 0.4], [u, y + 1.1, v - 0.05], 0.045, 0.045, HOSE);
    for (let i = 0; i < 8; i++) { const a = v - 0.4 - i * 1.1, b = a - 1.1; K.bar([u + Math.sin(i) * 0.15, i ? K.g(u, a) + 0.04 : y + 1.18, a], [u + Math.sin(i + 1) * 0.15, K.g(u, b) + 0.04, b], 0.045, 0.045, HOSE); }
  },
  babawc(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = T(128, 92, 66), FR = T(92, 68, 52);
    K.stone(r, F);
    K.mass(r, F, 2.25, { mat: 'vboard', col: BR, corner: FR }, { col: T(176, 74, 58), edge: T(140, 62, 50), pitch: 0.45, along: 'u', ov: 0.5 });
    for (const u of [-2, 0, 2]) { K.door(r, 'F', u, F, 0.8, 1.85, FR, mul(BR, 0.8), 1, 0); K.steps(u, hv, F, STONE, 1.1); }
    K.wins(r, 'B', F + 1.8, 3, 0.7, 0.35, FR); K.wins(r, 'L', F + 1.8, 1, 0.8, 0.35, FR);
    for (const u of [-hu + 0.5, hu - 0.5]) K.tube(u, -hv - 0.12, F, F + 3.5, 0.06, C(120, 118, 114));
  },
  // 明神館：白い壁に焦げ茶の柱、2 階に白い横板の手すりの長いベランダ、1 階はガラス戸の売店
  myojinkan(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, E = 5.5, B = 1.5;
    K.stone(r, F);
    K.mass(r, F, E, { mat: 'plain', col: PLASTERW }, { col: C(150, 150, 148), edge: DUTCH, pitch: 0.36, along: 'u', ov: 1.1, th: 0.18 });
    timbered(K, r, E, 2);
    const n = 14, w = (2 * hu) / n;
    for (let i = 0; i < n; i++) {
      const u = -hu + (i + 0.5) * w;
      // 1 階は端の 1 間ずつを窓に、ほかはガラスの引き戸
      if (i > 0 && i < n - 1) K.door(r, 'F', u, F, w - 0.24, 2.15, DUTCH, T(120, 92, 70), 2, 0.86); else K.win(r, 'F', u, F + 1.45, w - 0.5, 1.2, DUTCH);
      K.door(r, 'F', u, F + 2.85, w - 0.3, 1.95, DUTCH, PLASTERW, 2, 0.8);
    }
    // ベランダ
    K.box(2 * hu, 0.16, B, 0, F + 2.72, hv + B / 2, mul(DUTCH, 1.2));
    for (let i = 0; i <= n / 2; i++) { const u = -hu + 0.1 + ((2 * hu - 0.2) * i) / (n / 2), g = K.g(u, hv + B - 0.1); K.box(0.16, F + 5.4 - g, 0.16, u, (F + 5.4 + g) / 2, hv + B - 0.1, DUTCH); }
    for (const y of [2.98, 3.2, 3.42, 3.64]) { K.box(2 * hu, 0.17, 0.05, 0, F + y, hv + B - 0.02, C(236, 234, 226)); for (const u of [-hu, hu]) K.box(0.05, 0.17, B - 0.1, u, F + y, hv + B / 2, C(236, 234, 226)); }
    K.box(2 * hu + 0.1, 0.08, 0.14, 0, F + 3.78, hv + B - 0.03, DUTCH);
    for (const f of ['L', 'R'] as Side[]) for (const y of [1.5, 4.3]) K.wins(r, f, F + y, 4, 1.4, 1.1, DUTCH);
    K.win(r, 'L', 0, F + 6.5, 1.8, 0.8, DUTCH); K.win(r, 'R', 0, F + 6.5, 1.8, 0.8, DUTCH);
    K.steps(-w, hv + 0.2, F, STONE, 4); K.steps(4 * w, hv + 0.2, F, STONE, 3);
    K.seats(T(150, 118, 88));
    K.flue(5, -2, F + 6.6, F + 9);
  },
  myojinkan2(K) { wing(K, T(136, 112, 106)); },
  myojinkan3(K) { wing(K, T(136, 118, 112)); },
  // 観音茶屋：トタンと灰色の壁の小さな小屋。奥に石段と、観音の石像の祠
  kannon(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, GR = C(150, 152, 150), FR = T(104, 84, 68), S = STONE;
    K.stone(r, F);
    K.mass(r, F, 2.2, { mat: 'tin', col: GR, corner: FR, k: 0.84 }, { col: T(168, 92, 74), edge: FR, pitch: 0.3, along: 'u', ov: 0.6 });
    // 正面：右半分は板の壁と戸、左は開け放しの売り台
    K.quad(r, 'F', 0.2, hu - 0.05, F, F + 2.15, 0.02, T(140, 112, 86)); K.door(r, 'F', 1.6, F, 1.5, 1.9, FR, T(122, 96, 74), 2, 0.5);
    K.quad(r, 'F', -2.7, -0.2, F + 0.85, F + 2, 0.03, BLACK); K.box(2.8, 0.07, 0.5, -1.45, F + 0.85, hv + 0.2, WOOD);
    K.wins(r, 'L', F + 1.4, 1, 1.4, 0.8, FR); K.wins(r, 'R', F + 1.4, 1, 1.4, 0.8, FR);
    K.steps(1.6, hv, F, S, 1.6);
    K.seats(WOOD);
    // 石段（小屋の右わきから奥へ）と祠
    const u = hu + 2.6, n = 9;
    for (let i = 0; i < n; i++) { const v = hv + 0.6 - i * 0.5; if (K.td(u, v) < 1.5) continue; K.box(1.3, 0.44, 0.52, u, K.g(u, v) + 0.06 - 0.22, v, mul(S, 0.88 + 0.2 * hash2(i, 9, 63))); }
    const v0 = hv + 0.6 - n * 0.5 - 0.9, y = K.g(u, v0) + 0.1;
    K.box(1.9, 0.6, 1.6, u, y - 0.12, v0, mul(S, 0.9)); K.box(1.2, 0.35, 1, u, y + 0.35, v0, S);
    for (const a of [-0.5, 0.5]) for (const b of [-0.38, 0.38]) K.box(0.09, 1.25, 0.09, u + a, y + 1.12, v0 + b, FR);
    K.box(1.1, 1.2, 0.05, u, y + 1.12, v0 - 0.4, T(128, 104, 82));
    K.roof({ u0: u - 0.6, u1: u + 0.6, v0: v0 - 0.5, v1: v0 + 0.5 }, y + 1.72, { col: C(96, 92, 90), edge: FR, pitch: 0.6, along: 'v', ov: 0.22, th: 0.06 });
    // 石像：台座、立ち姿、光背
    K.box(0.42, 0.14, 0.36, u, y + 0.6, v0, mul(S, 1.1)); K.P.add(new THREE.CylinderGeometry(0.1, 0.16, 0.58, 9).translate(u, y + 0.95, v0), mul(S, 1.16)); K.P.add(new THREE.SphereGeometry(0.095, 9, 7).translate(u, y + 1.32, v0), mul(S, 1.2));
    K.P.add(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 14).rotateX(Math.PI / 2).translate(u, y + 1.28, v0 - 0.12), S);
  },
  // 右：茶色の板張りのトイレと、赤茶の広いデッキ
  kannonwc(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = T(132, 96, 70), FR = T(92, 68, 52), RED = T(164, 102, 78);
    // 正面（西）から見て左が北：デッキは北へのび、トイレの前にもまわる
    const dk: Rect = { u0: -hu - 5.4, u1: hu + 0.6, v0: hv, v1: hv + 2.2 }, wide: Rect = { u0: -hu - 5.4, u1: -hu, v0: -hv + 0.2, v1: hv };
    K.deck(wide, F - 0.1, { rail: ['L', 'B'], col: RED, post: FR }); K.deck(dk, F - 0.1, { rail: ['L', 'R'], col: RED, post: FR });
    K.mass(r, F, 2.25, { mat: 'vboard', col: BR, corner: FR }, { col: T(96, 82, 74), edge: FR, pitch: 0.35, along: 'u', ov: 0.5 });
    for (const [u, v] of [[-hu, -hv], [hu, -hv], [0, -hv], [-hu, hv], [hu, hv]]) { const g = K.g(u, v) - 0.4; K.box(0.2, Math.max(0.1, F - g), 0.2, u, (F + g) / 2, v, FR); }
    K.box(2 * hu, 0.25, 2 * hv, 0, F - 0.13, 0, mul(FR, 0.9));
    for (const u of [-1.4, 1.4]) K.door(r, 'F', u, F, 0.95, 1.9, FR, mul(BR, 0.8), 1, 0);
    K.wins(r, 'B', F + 1.75, 2, 0.8, 0.35, FR); K.wins(r, 'L', F + 1.75, 1, 0.8, 0.35, FR);
    K.seats(RED);
  },
  // 燕山荘のテント場のトイレ：焦げ茶の縦の金属の板、低い切妻。妻の面に、左が戸、右が窓。右はコンクリートの土台が見え、左に深緑の丸いタンク
  tsubawc(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = T(88, 72, 62), FR = C(46, 42, 40), CON = C(172, 170, 164);
    const lo = K.gMin(r, 0.2) - 0.6;
    for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.quad({ u0: -hu - 0.06, u1: hu + 0.06, v0: -hv - 0.06, v1: hv + 0.06 }, f, f === 'F' || f === 'B' ? -hu - 0.06 : -hv - 0.06, f === 'F' || f === 'B' ? hu + 0.06 : hv + 0.06, lo, F + 0.02, 0, CON);
    K.mass(r, F, 2.35, { mat: 'tin', col: BR, corner: mul(BR, 0.8), k: 0.88 }, { col: C(112, 114, 118), edge: mul(BR, 0.8), pitch: 0.3, along: 'v', ov: 0.4, th: 0.12 });
    K.door(r, 'F', -0.75, F, 0.95, 1.95, FR, T(112, 92, 78), 1, 0.35); K.win(r, 'F', 0.95, F + 1.6, 0.9, 0.7, C(206, 206, 202), 2);
    K.wins(r, 'R', F + 1.8, 3, 0.7, 0.4, C(206, 206, 202)); K.wins(r, 'L', F + 1.8, 2, 0.7, 0.4, C(206, 206, 202));
    // 戸の前の、丸太で留めた段
    K.steps(-0.75, hv, F, mul(LOG, 0.9), 1.8);
    for (const s of [-1.7, 0.2]) for (const v of [0.5, 1.4]) K.box(0.08, 0.7, 0.08, s, K.g(s, hv + v) + 0.15, hv + v, mul(WOOD, 0.75));
    const u = -hu - 1, v = hv - 1.1, y = K.g(u, v);
    K.tube(u, v, y - 0.3, y + 1.5, 0.62, C(44, 78, 62), 16); K.P.add(new THREE.ConeGeometry(0.62, 0.22, 16).translate(u, y + 1.61, v), C(52, 90, 72)); K.tube(u, v, y + 1.68, y + 1.78, 0.16, C(40, 70, 56), 10);
    K.tube(hu - 0.4, -hv - 0.12, F, F + 3.3, 0.06, C(120, 118, 114));
  },
  // 新穂高の登山センター：低い軒の大きな切妻。焦げ茶の横板の壁、上の三角は薄茶の壁に焦げ茶の柱と大きな窓。左の角は石張りの柱で受けた吹き放し
  shinhotaka(K) {
    const { F, hu, hv } = K, BR = T(98, 70, 54), FR = T(58, 44, 36), TAN = T(176, 150, 118), roofC = T(86, 76, 72), CON = C(196, 194, 188), LEDGE = C(150, 134, 116), E = 2.9, p = 0.4, d = 2.5;
    const r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv - d }, out: Rect = { ...r, v1: hv };
    K.stone({ u0: -hu - 0.3, u1: hu + 0.3, v0: -hv, v1: hv + 0.7 }, F - 0.02, 0.05, CON);
    for (const f of ['B', 'L', 'R'] as Side[]) K.face(r, f, F, f === 'B' ? (s) => F + E + (hu - Math.abs(s)) * p : () => F + E, { mat: 'board', col: BR, corner: FR }, f === 'B' ? [0] : []);
    K.face(r, 'F', F, () => F + E, { mat: 'board', col: BR, corner: FR }); K.face(r, 'F', F + E, (s) => F + E + (hu - Math.abs(s)) * p, { mat: 'plain', col: TAN }, [0]);
    K.roof(out, F + E, { col: roofC, edge: FR, pitch: p, along: 'v', ov: 1, th: 0.2, seam: 0.5 });
    // 三角の壁の柱と横木、まん中の大きな 5 連の窓
    K.quad(r, 'F', -hu, hu, F + E - 0.1, F + E + 0.16, 0.05, FR);
    for (const s of [-9, -6.4, -3.9, 3.9, 6.4, 9]) K.quad(r, 'F', s - 0.1, s + 0.1, F + E, F + E + (hu - Math.abs(s)) * p - 0.1, 0.05, FR);
    for (const s of [-1, 1]) K.bar([s * hu, F + E + 0.12, hv - d + 0.08], [0, F + E + hu * p + 0.05, hv - d + 0.08], 0.12, 0.2, FR);
    for (let i = 0; i < 5; i++) K.win(r, 'F', -2.8 + i * 1.4, F + E + 1.5, 1.2, 1.9, FR, 1, 0);
    // 1 階：右に窓の列、まん中に入口、左の角は窓口
    K.wins(r, 'F', F + 1.6, 6, 1.35, 1.25, FR, 2, 1.6, hu - 0.8); K.door(r, 'F', -0.6, F, 2.2, 2.1, FR, T(140, 104, 78), 2, 0.6); K.win(r, 'F', -6.5, F + 1.55, 2.6, 1.1, FR, 3); K.quad(r, 'F', -8.1, -4.9, F + 0.8, F + 0.94, 0.3, TAN);
    // 軒先を受ける柱：石張りの太い根元の上に、焦げ茶の角材。柱のあいだに木の手すり
    const posts = [-hu + 0.3, -8.4, -4.4, 0.9, hu - 0.3], v = hv - 0.25;
    for (const u of posts) { const y = F + E + (hu - Math.abs(u)) * p; K.box(0.62, 1.15, 0.62, u, F + 0.57, v, LEDGE); K.box(0.7, 0.08, 0.7, u, F + 1.18, v, mul(LEDGE, 0.8)); for (let i = 0; i < 6; i++) K.box(0.28, 0.24, 0.66, u + (i % 2 ? 0.17 : -0.16), F + 0.2 + (i >> 1) * 0.36, v, mul(LEDGE, 0.82 + 0.07 * i)); K.box(0.24, Math.min(E, y - F) - 1.2, 0.24, u, F + 1.2 + (Math.min(E, y - F) - 1.2) / 2, v, FR); }
    K.bar([-hu + 0.1, F + E + 0.02, v], [hu - 0.1, F + E + 0.02, v], 0.22, 0.26, FR);
    for (const [a, b] of [[-hu + 0.6, -8.7], [-8.1, -4.7]] as const) { for (const y of [0.5, 1]) K.bar([a, F + y, v], [b, F + y, v], 0.09, 0.09, T(150, 122, 96)); for (let u = a + 0.35; u < b; u += 0.42) K.box(0.1, 0.6, 0.05, u, F + 0.74, v, T(162, 134, 106)); }
    // 持ち送り（軒の下の腕木）
    for (const s of [-9.6, -6.4, -3.2, 0, 3.2, 6.4, 9.6]) { const y = F + E + (hu - Math.abs(s)) * p - 0.22; K.bar([s, y, hv - d], [s, y, hv + 0.85], 0.16, 0.2, FR); }
    for (const f of ['L', 'R'] as Side[]) K.wins(r, f, F + 1.7, 4, 0.7, 1.2, FR); K.wins(r, 'B', F + 1.6, 6, 1.3, 0.9, FR);
    K.seats(GREYWOOD);
  },
  // 中房温泉の登山口の日帰り湯：橙がかった茶の板壁、暗い屋根。丸い大石の石垣の上に建ち、まん中に石段
  nakabusa(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, OR = T(172, 112, 72), FR = T(98, 66, 48), roofC = C(82, 80, 80), ROCKW = C(160, 154, 144);
    K.stone({ u0: -hu - 1, u1: hu + 1, v0: -hv, v1: hv + 1.7 }, F - 0.06, 0.1, ROCKW);
    K.mass(r, F, 2.9, { mat: 'board', col: OR, corner: FR }, { col: roofC, edge: FR, pitch: 0.36, along: 'v', ov: 0.9, th: 0.16 });
    // 玄関：柱で受ける切妻の庇と引き戸、両わきに窓
    K.door(r, 'F', 0, F, 2, 2.05, FR, T(140, 98, 66), 2, 0.6);
    for (const s of [-1, 1]) { K.slab([s * 1.9, F + 2.4, hv + 1.6], [s * 1.9, F + 2.4, hv], [0, F + 3.1, hv], [0, F + 3.1, hv + 1.6], { col: roofC, edge: FR, pitch: 0.37, along: 'v', th: 0.09 }); K.box(0.18, 2.4, 0.18, s * 1.55, F + 1.2, hv + 1.35, FR); K.win(r, 'F', s * 3.4, F + 1.5, 1.8, 1.1, FR); }
    K.win(r, 'F', 0, F + 3.7, 1.8, 0.6, FR);
    for (const f of ['L', 'R'] as Side[]) K.wins(r, f, F + 1.55, 4, 1.4, 1, FR); K.wins(r, 'B', F + 1.6, 3, 1.3, 0.8, FR);
    K.steps(0, hv + 1.7, F - 0.06, ROCKW, 2.4);
    K.seats(WOOD);
  },
  // 谷川岳の肩の小屋（北西の棟）：黒い横板の平屋に、赤い四角すいの屋根
  katahut2(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, INKB = C(46, 42, 40), FR = C(30, 28, 28), RED = T(134, 52, 46), E = F + 2.7, o = 0.5, p = 0.42, top = E + Math.max(hu, hv) * p + 0.2;
    K.stone(r, F, 0.18, C(170, 164, 154));
    for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.face(r, f, F, () => E, { mat: 'board', col: INKB, k: 0.8 });
    for (const u of [-hu, hu]) for (const v of [-hv, hv]) K.box(0.14, 2.7, 0.14, u, F + 1.35, v, FR);
    const y = E - o * p + 0.16, q: P3[] = [[-hu - o, y, hv + o], [hu + o, y, hv + o], [hu + o, y, -hv - o], [-hu - o, y, -hv - o]], tip: P3 = [0, top, 0];
    for (let i = 0; i < 4; i++) { K.slab(q[i], q[(i + 1) % 4], tip, tip, { col: RED, edge: C(50, 34, 32), pitch: p, along: 'u', th: 0.12, seam: 0.5 }, [true, false, false, false]); const a = q[i]; K.bar([a[0], a[1] + 0.03, a[2]], [0, top + 0.03, 0], 0.16, 0.06, mul(RED, 0.8)); }
    for (const f of ['F', 'B', 'L', 'R'] as Side[]) K.wins(r, f, F + 1.5, 3, 1.3, 0.85, FR, 2);
    K.flue(hu - 1.6, -1, E + 0.4, top + 0.7, C(120, 116, 112), 0.08);
  },
  // 天神平駅：薄いベージュの横板の壁、焦げ茶の屋根。西の棟は棟が南北、東の棟は東西。西の棟の南の妻に入口、上に茶色の札、壁の中ほどに銀色のはしご
  tenjin(K) {
    const { F, hu, hv } = K, BEI = T(206, 194, 168), FR = T(96, 78, 62), CONC = C(160, 158, 152), R: RoofDef = { col: T(98, 76, 66), edge: FR, pitch: 0.3, along: 'v', ov: 0.9, th: 0.2, seam: 0.9 }, um = -hu + 14.5;
    const west: Rect = { u0: -hu, u1: um, v0: -hv, v1: hv }, east: Rect = { u0: um, u1: hu - 1, v0: -hv, v1: hv - 9 }, wall: Skin = { mat: 'board', col: BEI, corner: FR, k: 0.92 };
    for (const r of [west, east]) for (const f of ['F', 'B', 'L', 'R'] as Side[]) { const [a, b] = spanOf(r, f), lo = K.gMin(r, 0.2) - 0.8; K.quad(r, f, a, b, lo, F + 0.05, 0.04, CONC); }
    K.mass(west, F, 6.2, wall, R); K.mass(east, F, 5.6, wall, { ...R, along: 'u' }, ['L']);
    const s = (west.u0 + west.u1) / 2;
    // 入口：ガラスの引き戸 4 枚と、短い庇。その上に札
    K.door(west, 'F', s, F, 4.4, 2.3, FR, C(120, 116, 108), 4, 0.8);
    K.slab([s - 3.4, F + 2.75, hv + 2.2], [s + 3.4, F + 2.75, hv + 2.2], [s + 3.4, F + 3.1, hv], [s - 3.4, F + 3.1, hv], { ...R, th: 0.12 });
    for (const e of [-3.1, 3.1]) K.box(0.16, 2.8, 0.16, s + e, F + 1.4, hv + 1.9, FR);
    K.wins(west, 'F', F + 4.9, 3, 1.8, 1.1, FR); K.wins(west, 'L', F + 1.7, 6, 1.8, 1.2, FR); K.wins(west, 'L', F + 4.7, 6, 1.8, 1.1, FR); K.wins(west, 'B', F + 4.6, 3, 2.4, 1.6, FR);
    K.wins(east, 'F', F + 1.8, 6, 2.6, 1.5, FR, 3); K.wins(east, 'F', F + 4.4, 6, 1.8, 1, FR); K.wins(east, 'R', F + 1.8, 3, 1.8, 1.2, FR); K.wins(east, 'B', F + 2, 7, 2.2, 1.4, FR);
    // 壁の中ほどの銀色のはしご
    const u = s + 4.6; for (const e of [-0.22, 0.22]) K.box(0.06, 4.6, 0.06, u + e, F + 4.9, hv + 0.16, SILVER);
    for (let y = F + 2.8; y < F + 7.2; y += 0.34) K.box(0.44, 0.04, 0.05, u, y, hv + 0.16, SILVER);
    K.steps(s, hv + 2.2, F, CONC, 5);
  },
  // 丹沢ベース：板張りの小さな小屋と、前のベンチ
  tanbase(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, BR = T(140, 106, 78), FR = T(92, 70, 54);
    K.stone(r, F);
    K.mass(r, F, 2.4, { mat: 'board', col: BR, corner: FR }, { col: C(92, 92, 92), edge: FR, pitch: 0.4, along: 'u', ov: 0.65 });
    K.door(r, 'F', 0.9, F, 1.7, 2, FR, mul(BR, 0.85), 2, 0.55); K.win(r, 'F', -1.5, F + 1.45, 1.6, 0.95, FR);
    K.wins(r, 'L', F + 1.45, 1, 1.4, 0.9, FR); K.wins(r, 'R', F + 1.45, 1, 1.4, 0.9, FR);
    K.steps(0.9, hv, F, STONE, 1.8);
    K.seats(WOOD);
  },
};

/** 明神館の奥の棟 */
function wing(K: Carpenter, roofC: THREE.Color) {
  const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, E = 5.1, n = Math.round((2 * hu) / 2.4);
  K.stone(r, F);
  K.mass(r, F, E, { mat: 'plain', col: PLASTERW }, { col: roofC, edge: DUTCH, pitch: 0.36, along: 'u', ov: 0.7 });
  timbered(K, r, E, 2.4);
  for (const f of ['F', 'B'] as Side[]) for (const y of [1.45, 3.95]) K.wins(r, f, F + y, n, 1.4, 1.05, DUTCH);
  for (const f of ['L', 'R'] as Side[]) for (const y of [1.45, 3.95]) K.wins(r, f, F + y, 2, 1.4, 1.05, DUTCH);
}
/** 石を 1〜2 段積んだ低い石垣（地面に沿う） */
function wallRun(K: Carpenter, u0: number, u1: number, v: number, h: number) {
  for (let u = u0, i = 0; u < u1; i++) {
    const w = 0.42 + 0.3 * hash2(i, Math.round(v * 7), 64);
    if (K.td(u, v) > 1.6) for (const k of [0, 1]) { const y = K.g(u + w / 2, v), q = hash2(i, k, 65); K.box(w * 0.96, h * 0.52, 0.5 - k * 0.08, u + w / 2 + (k ? 0.12 : 0), y - 0.05 + h * (0.25 + k * 0.48), v, mul(STONE, 0.78 + 0.4 * q), 0, (q - 0.5) * 0.2); }
    u += w;
  }
}

/** 地形の建物の入れ物（render/landmarks.ts）へ足す。遠くは箱と屋根だけ */
export function buildRouteBld(b: Buf, hb: HutBox, near: boolean, t: Terrain, snow: boolean) {
  if (hb.block) return fujiBuild(b, hb, near, t, snow);
  const def = routeBld(hb.own)!, K = new Carpenter(hb, t, frontSide(hb.rot, def.front));
  if (near) OWN[hb.own!](K);
  else {
    const q = FAR_LOOK[hb.own!], r: Rect = { u0: -K.hu, u1: K.hu, v0: -K.hv, v1: K.hv }, col = snow ? SNOWC : q.roof;
    K.mass(r, hb.y - 0.8, K.F + hb.height - hb.y + 0.8, { mat: 'plain', col: q.wall }, { col, edge: mul(q.roof, 0.8), pitch: q.pitch, along: 'u', ov: 0.6 });
  }
  put(b, hb, K.done().geo, t);
}
/** 富士山と高尾の、棟の表で決まる建物。遠くは箱と屋根だけ */
function fujiBuild(b: Buf, hb: HutBox, near: boolean, t: Terrain, snow: boolean) {
  const k = hb.block!.def.fj!;
  // 頂上の広場などに集まる高尾は、壁のない屋根と門も、遠くまで柱だけの形で見せる
  if (near || k.raw || k.thru) return put(b, hb, (hb.block!.site.style === 'takao' ? takaoBlock : fujiBlock)(hb, hb.block!, t).geo, t);
  if (k.form === 'temple') { const K = new Carpenter(hb, t, hb.block!.front), r: Rect = { u0: -K.hu, u1: K.hu, v0: -K.hv, v1: K.hv }; K.mass(r, hb.y - 0.8, K.F + k.eave! - hb.y + 0.8, { mat: 'plain', col: T(...k.w) }, { col: snow ? SNOWC : T(...k.r), edge: T(...k.t), pitch: k.pitch! / (K.hv + 1.6), along: 'u', ov: 1.6 }); return put(b, hb, K.done().geo, t); }
  const K = new Carpenter(hb, t, hb.block!.front), r: Rect = { u0: -K.hu, u1: K.hu, v0: -K.hv, v1: K.hv }, col = T(...k.r);
  K.mass(r, hb.y - 0.8, K.F + (k.eave ?? 2.4) - hb.y + 0.8, { mat: 'plain', col: T(...k.w) }, { col: snow ? SNOWC : col, edge: T(...k.t), pitch: k.pitch ?? 0.22, along: 'u', ov: 0.4 });
  put(b, hb, K.done().geo, t);
}
function put(b: Buf, hb: HutBox, geo: THREE.BufferGeometry, t: Terrain) {
  const lit = openAt(t, ownerOf(hb)), P = geo.attributes.position, c = geo.attributes.color, g = geo.attributes.aGlow, cs = Math.cos(hb.rot), sn = Math.sin(hb.rot), i0 = b.pos.length / 3;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), z = P.getZ(i);
    b.pos.push(hb.x + x * cs + z * sn, P.getY(i), hb.z - x * sn + z * cs); b.col.push(c.getX(i), c.getY(i), c.getZ(i)); b.glow.push(lit ? g.getX(i) : Math.min(0, g.getX(i))); b.idx.push(i0 + i);
  }
  geo.dispose();
}
export const isRouteBld = (own?: string) => !!own && (!!OWN[own] || own.startsWith('fj:') || own.startsWith('tk:') || own.startsWith('tz:') || own.startsWith('tn:') || own.startsWith('km:'));
