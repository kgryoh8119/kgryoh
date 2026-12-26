// 練習の山の目印と町の描画（位置と大きさは sim/landmarks.ts・sim/buildings.ts）。
// - 近く：足もとの四角（768 m 四方）の中のものを 1 つの形にまとめる（描画 1 回と影 1 回）。窓などは 150 m 以内だけ
// - 遠く：512 m 四方ごとに、箱と屋根だけの軽い形
// - 広場・踏み跡は、足もとの地面の三角形にぴったり重ねた面
// - ケーブルカー・リフト・ロープウェイは動く（並べた物 1 組ずつ）
import * as THREE from 'three';
import { pondNoPlant } from '../sim/ponds.ts';
import { clamp, smoothstep } from '../sim/noise.ts';
import { KOMA_ROPE, cablePos, rideHours } from '../sim/rides.ts';
import { plazaD, ropeY, type Marks, type Rail, type Rope } from '../sim/landmarks.ts';
import { S, heightBase, type HutBox, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { openAt } from '../sim/hutopen.ts';
import { LAYER_FAR, LAYER_NEAR, patchMaterial } from './shared.ts';
import { createTono } from './tonodake.ts';
import { KAPPA } from '../sim/kappabashi.ts';
import { buildRiverStones } from './azusa.ts';
import { buildKappa } from './kappabashi.ts';
import { TAS } from '../sim/tashiro.ts';
import { buildTashiro } from './tashiro.ts';
import { MYO } from '../sim/myojin.ts';
import { buildMyojin } from './myojin.ts';
import { YOK } from '../sim/yokoo.ts';
import { buildYokoo } from './yokoo.ts';
import { SHI } from '../sim/shinmura.ts';
import { buildShinmura } from './shinmura.ts';
import { buildSpan } from './spans.ts';
import { buildDeadTree } from './taisho.ts';
import { OKU } from '../sim/okumiya.ts';
import { buildOkuHouse, buildOkumiya } from './okumiya.ts';
import { KAMI_NAMES, buildKamiGround, buildKamiHouse, buildKamiPave } from './kamiterm.ts';
import { deadTrees } from '../sim/taisho.ts';
import { DAM } from '../sim/ichi.ts';
import { buildHouse } from './houses.ts';
import { isTownHouse } from '../sim/buildings.ts';
import { buildRouteBld, isRouteBld } from './routehuts.ts';
import { RouteSigns, buildRouteBit } from './routebits.ts';
import type { RouteBit } from '../sim/routebits.ts';
import { bankAt, banks, driftAt, drifts, houseSink, smallShrine, snowSink } from '../sim/snowpath.ts';
import { shutBits } from '../sim/closure.ts';
import { buildFarm, createVillageView } from './village.ts';
import { farmOf } from '../sim/village.ts';
import { buildDam, buildGuide, buildShrine, buildTap, buildWc } from './ichi.ts';

export type V3 = [number, number, number];
type Surf = (x: number, z: number) => number;
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);

const DETAIL_R = 150;
const WALLS = [C(226, 220, 206), C(208, 200, 184), C(196, 190, 180), C(178, 160, 136), C(214, 206, 196), C(150, 128, 106), C(232, 230, 224), C(186, 176, 164)];
const ROOFS = [C(74, 78, 84), C(92, 74, 62), C(66, 72, 86), C(104, 60, 50), C(86, 88, 88), C(60, 62, 66), C(84, 92, 84), C(110, 100, 90)];
// 上高地：焦げ茶の板壁と、緑・茶・灰・赤の屋根（色は推定）
const ALPINE_W = [C(96, 70, 50), C(112, 84, 60), C(84, 64, 50)], ALPINE_R = [C(70, 88, 74), C(98, 70, 54), C(86, 88, 90), C(128, 56, 46), C(136, 140, 144), C(54, 52, 52)];
/** 河童橋の両岸の建物の壁（tone） */
const ALPINE_T = [ALPINE_W[0], C(184, 164, 138), C(88, 62, 50)];
const GLASS = C(58, 70, 82), CONC = C(170, 168, 160), CONC_D = C(132, 130, 124), STEEL = C(150, 154, 158), STEEL_D = C(84, 88, 92);
const WOOD = C(148, 118, 86), WOOD_D = C(100, 78, 58), WOOD_OLD = C(140, 130, 112), VERM = C(178, 62, 44), PLASTER = C(232, 226, 212), SNOW = C(232, 236, 244), GRASS = C(104, 122, 66), HEDGE = C(62, 92, 48), STONE = C(136, 134, 126), WHITE = C(240, 240, 236);

const TIMBER = C(48, 40, 36);
const CARS = [C(236, 236, 234), C(196, 200, 204), C(44, 46, 50), C(120, 126, 132), C(60, 84, 124), C(138, 48, 44)];

/** 面を足していく入れ物。陰は面ごと（flatShading）なので法線は持たない */
export class Buf {
  pos: number[] = [];
  col: number[] = [];
  glow: number[] = [];
  idx: number[] = [];
  /** 面の模様（skins.ts）の付く頂点と、その 4 つの値 */
  private skAt: number[] = [];
  private skV: number[] = [];
  private c = new THREE.Color();
  v(p: V3, c: THREE.Color, k = 1, g = 0) { this.pos.push(p[0], p[1], p[2]); this.col.push(c.r * k, c.g * k, c.b * k); this.glow.push(g); return this.pos.length / 3 - 1; }
  quad(a: V3, b: V3, c: V3, d: V3, col: THREE.Color, k = 1, g = 0) { const i = this.v(a, col, k, g); this.v(b, col, k, g); this.v(c, col, k, g); this.v(d, col, k, g); this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  /** 模様つきの面：a は（s0, t0）、c は（s1, t1）。s は横、t は縦の位置（m）、w は模様ごとの値 */
  sq(a: V3, b: V3, c: V3, d: V3, col: THREE.Color, ty: number, s0: number, t0: number, s1: number, t1: number, w = 0, k = 1, g = 0) {
    this.sp([a, b, c, d], [[s0, t0], [s0, t1], [s1, t1], [s1, t0]], col, ty, w, k, g);
  }
  /** 模様つきの凸多角形 */
  sp(P: V3[], st: [number, number][], col: THREE.Color, ty: number, w = 0, k = 1, g = 0) {
    const i = this.pos.length / 3;
    P.forEach((p, n) => { this.v(p, col, k, g); if (ty) { this.skAt.push(i + n); this.skV.push(ty, st[n][0], st[n][1], w); } });
    for (let n = 2; n < P.length; n++) this.idx.push(i, i + n - 1, i + n);
  }
  tri(a: V3, b: V3, c: V3, col: THREE.Color, k = 1) { const i = this.v(a, col, k); this.v(b, col, k); this.v(c, col, k); this.idx.push(i, i + 1, i + 2); }
  /** 中心 o、3 つの向き（半分の長さを掛けたもの）の箱 */
  box(o: V3, x: V3, y: V3, z: V3, col: THREE.Color, k = 1, bottom = false) {
    const i = this.pos.length / 3;
    for (let n = 0; n < 8; n++) {
      const a = n & 1 ? 1 : -1, b = n & 2 ? 1 : -1, c = n & 4 ? 1 : -1;
      this.v([o[0] + a * x[0] + b * y[0] + c * z[0], o[1] + a * x[1] + b * y[1] + c * z[1], o[2] + a * x[2] + b * y[2] + c * z[2]], col, k);
    }
    const F = [[1, 5, 7, 3], [4, 0, 2, 6], [2, 3, 7, 6], [0, 1, 3, 2], [5, 4, 6, 7]];
    if (bottom) F.push([0, 4, 5, 1]);
    for (const [p, q, r, s] of F) this.idx.push(i + p, i + r, i + q, i + p, i + s, i + r);
  }
  /** a から b への角棒（太さは半分の値） */
  bar(a: V3, b: V3, r: number, col: THREE.Color, k = 1) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length();
    if (l < 1e-3) return;
    d.divideScalar(l);
    const s = Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(-d.z, 0, d.x).normalize(), u = new THREE.Vector3().crossVectors(s, d);
    this.box([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [d.x * l / 2, d.y * l / 2, d.z * l / 2], [u.x * r, u.y * r, u.z * r], [s.x * r, s.y * r, s.z * r], col, k, true);
  }
  /** 点をつないだ、太さの変わる管 */
  tube(P: V3[], R: number[], n: number, col: THREE.Color) {
    const up = new THREE.Vector3(0, 0, 1), i0 = this.pos.length / 3;
    const D = P.map((_, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; return new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); });
    // 向きが南北（z）に近い所を含む管は、断面がねじれて細くくびれる。そのときは、前の断面の向きを引き継ぐ
    const carry = D.some((d) => Math.hypot(d.x, d.y) < 0.2), last = new THREE.Vector3(1, 0, 0);
    P.forEach((p, i) => {
      const d = D[i], s = new THREE.Vector3().crossVectors(d, up);
      if (carry && (i || s.length() < 0.2)) s.copy(last).addScaledVector(d, -d.dot(last));
      s.normalize(); last.copy(s);
      const u = new THREE.Vector3().crossVectors(s, d);
      for (let k = 0; k < n; k++) {
        const t = (k / n) * Math.PI * 2, x = Math.cos(t) * R[i], y = Math.sin(t) * R[i];
        this.v([p[0] + s.x * x + u.x * y, p[1] + s.y * x + u.y * y, p[2] + s.z * x + u.z * y], col);
      }
      if (i) for (let k = 0; k < n; k++) { const q = i0 + (i - 1) * n, k2 = (k + 1) % n; this.idx.push(q + k, q + k2, q + n + k, q + k2, q + n + k2, q + n + k); }
    });
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
    if (this.skAt.length) {
      const a = new Float32Array((this.pos.length / 3) * 4);
      this.skAt.forEach((v, i) => a.set([this.skV[i * 4], this.skV[i * 4 + 1], this.skV[i * 4 + 2], this.skV[i * 4 + 3]], v * 4));
      g.setAttribute('aSkin', new THREE.BufferAttribute(a, 4));
    }
    g.setIndex(this.idx);
    if (this.pos.length) g.computeBoundingSphere();
    return g;
  }
}

/** 建物のまわりの吹きだまり：地面から盛り上がる、なめらかな雪の面 */
function buildDrift(b: Buf, q: { x: number; z: number; r: number }, surf: Surf, high: (x: number, z: number) => number, t: Terrain, st = 1.4) {
  const n = Math.ceil(q.r / st), W = 2 * n + 1, id = new Int32Array(W * W).fill(-1), D = new Float32Array(W * W), col = C(232, 238, 247);
  const at = (i: number) => (i - n) * st;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) D[j * W + i] = Math.hypot(at(i), at(j)) < q.r - 1.5 ? high(q.x + at(i), q.z + at(j)) : 0;
  for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) {
    const K = [j * W + i, j * W + i + 1, (j + 1) * W + i, (j + 1) * W + i + 1];
    if (Math.max(...K.map((k) => D[k])) < 0.06) continue;
    const v = K.map((k) => { if (id[k] < 0) { const x = q.x + at(k % W), z = q.z + at(Math.floor(k / W)); id[k] = b.v([x, surf(x, z) + (D[k] > 0.05 ? D[k] + 0.02 : -0.12), z], col, 0.97 + 0.05 * t.noiseB(x / 2.7, z / 2.7)); } return id[k]; });
    b.idx.push(v[0], v[2], v[1], v[1], v[2], v[3]);
  }
}

// ---------------------------------------------------------------- 建物

/** 0：遠く（箱と屋根）、1：近く（窓・柱・ひさし） */
export function building(b: Buf, hb: HutBox, lod: 0 | 1, snow: boolean, ground: Surf, t: Terrain) {
  if (isRouteBld(hb.own)) {
    // 雪に埋まっていく小さな社は、まるごと沈めて描く。人の使う建物は沈めない（まわりの雪を盛り上げる）
    const d = houseSink(t, hb), k = b.pos.length;
    buildRouteBld(b, hb, lod === 1, t, snow);
    if (d) for (let i = k + 1; i < b.pos.length; i += 3) b.pos[i] -= d;
    return;
  }
  if (hb.own) return (KAMI_NAMES.has(hb.own) ? buildKamiHouse : buildOkuHouse)(b, hb, lod === 1, snow, ground);
  if (hb.label === 'guide') return buildGuide(b, hb, lod, snow, ground);
  if (hb.label === 'wc') return buildWc(b, hb, lod, snow);
  const farm = farmOf(t, hb);
  if (farm) return buildFarm(b, hb, farm, lod, snow);
  if (isTownHouse(t, hb)) return buildHouse(b, hb, lod, snow, ground);
  const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot), W = hb.hw, L = hb.hd, F = hb.floor, kind = hb.label ?? 'house';
  const P = (u: number, y: number, v: number): V3 => [hb.x + u * cs + v * sn, y, hb.z - u * sn + v * cs];
  const seed = Math.round(hb.x * 10) ^ Math.round(hb.z * 10), r = (k: number) => hash2(seed, hb.roof, k);
  const alpine = kind === 'alpine', wood = alpine || kind === 'rest' || kind === 'lodge' || kind === 'shed', shrine = kind === 'temple' || kind === 'gate';
  const wall = hb.tone ? ALPINE_T[hb.tone] : alpine ? ALPINE_W[Math.floor(r(1) * ALPINE_W.length)] : shrine ? (kind === 'gate' ? VERM : PLASTER) : wood ? (r(1) < 0.7 ? WALLS[5] : WALLS[3]) : kind === 'station' || kind === 'big' ? WALLS[[1, 2, 6][Math.floor(r(1) * 3)]] : WALLS[Math.floor(r(1) * WALLS.length)];
  const roof = snow ? SNOW : alpine ? ALPINE_R[hb.roof % ALPINE_R.length] : shrine ? C(88, 96, 90) : ROOFS[Math.floor(r(2) * ROOFS.length)];
  const top = F + hb.height * (shrine ? 0.55 : 1), y0 = hb.y - 0.8;
  const side = (h0: number, h1: number, w: number, l: number, col: THREE.Color, k = 1) => {
    const q = [P(-w, 0, -l), P(w, 0, -l), P(w, 0, l), P(-w, 0, l)];
    for (let i = 0; i < 4; i++) { const a = q[i], c = q[(i + 1) % 4]; b.quad([a[0], h0, a[2]], [a[0], h1, a[2]], [c[0], h1, c[2]], [c[0], h0, c[2]], col, k); }
  };
  if (kind === 'open' || kind === 'gate') {
    // 柱と屋根だけ（門は両わきに壁）
    const nv = lod ? Math.max(1, Math.round(L / 2)) : 1, th = kind === 'gate' ? 0.22 : 0.1, col = kind === 'gate' ? VERM : lod && W * L < 30 ? WOOD_D : STEEL;
    for (let i = 0; i <= nv; i++) for (const s of [-1, 1]) {
      const v = -L * 0.92 + (2 * L * 0.92 * i) / nv;
      b.bar(P(s * W * 0.9, y0, v), P(s * W * 0.9, top, v), th, col);
    }
    if (kind === 'gate') for (const s of [-1, 1]) b.box(P(0, (F + top) / 2, s * L * 0.72), [W * 0.8 * cs, 0, -W * 0.8 * sn], [0, (top - F) / 2, 0], [L * 0.24 * sn, 0, L * 0.24 * cs], PLASTER, 0.9);
  } else {
    side(y0, F, W, L, kind === 'station' || kind === 'big' ? CONC_D : CONC, 0.8);
    side(F, top, W, L, wall);
    if (alpine) side(F, F + 0.9, W + 0.05, L + 0.05, STONE, 0.95); // 石張りの腰壁
    if (kind === 'rest') side(F, F + hb.height * 0.62, W + 0.06, L + 0.06, STONE, 0.95); // 石張り風の 1 階
  }
  // 屋根
  if (kind === 'big' || kind === 'station') {
    const k = snow ? SNOW : CONC;
    b.quad(P(-W, top, -L), P(-W, top, L), P(W, top, L), P(W, top, -L), k, 0.95);
    if (lod) for (const s of [-1, 1]) {
      b.bar(P(s * W, top + 0.15, -L), P(s * W, top + 0.15, L), 0.22, wall, 0.8);
      b.bar(P(-W, top + 0.15, s * L), P(W, top + 0.15, s * L), 0.22, wall, 0.8);
    }
  } else {
    const ov = shrine ? 1.5 : 0.55, hip = shrine || (kind === 'house' && r(3) < 0.35);
    const rise = shrine ? hb.height * 0.62 : kind === 'rest' ? W * 0.72 : W * (alpine ? Math.min(0.8, 6.5 / W) : kind === 'open' ? 0.35 : 0.42 + 0.12 * r(4)), eave = top - (shrine ? 0.1 : (rise * ov) / W);
    const w = W + ov, l = L + ov, rl = hip ? Math.max(0.2, L - W * 0.75) : l;
    const A = P(-w, eave, -l), B = P(w, eave, -l), D = P(w, eave, l), E = P(-w, eave, l), R0 = P(0, top + rise, -rl), R1 = P(0, top + rise, rl);
    if (shrine) {
      // 反りのある屋根：軒はゆるく、上は急に
      const m = 0.52, ym = eave + rise * 0.32, ml = l - (l - rl) * (1 - m), mw = w * m;
      const a = P(-mw, ym, -ml), c = P(mw, ym, -ml), d = P(mw, ym, ml), e = P(-mw, ym, ml);
      b.quad(A, E, e, a, roof); b.quad(D, B, c, d, roof, 0.92); b.quad(B, A, a, c, roof, 0.96); b.quad(E, D, d, e, roof, 0.96);
      b.quad(a, e, R1, R0, roof, 1.05); b.quad(d, c, R0, R1, roof, 0.96); b.tri(c, a, R0, roof); b.tri(e, d, R1, roof);
      if (lod) b.bar(P(0, top + rise, -rl), P(0, top + rise, rl), 0.2, roof, 0.7);
    } else {
      b.quad(A, E, R1, R0, roof); b.quad(D, B, R0, R1, roof, 0.92);
      if (hip) { b.tri(B, A, R0, roof, 0.96); b.tri(E, D, R1, roof, 0.96); }
      else if (kind !== 'open') for (const s of [-1, 1]) b.tri(P(-W, top, s * L), P(W, top, s * L), P(0, top + rise, s * L), wall, 0.97);
    }
  }
  if (!lod || kind === 'open' || kind === 'gate') return;
  // 河童橋の両岸の建物：黒い柱と梁（左岸）、2 階のベランダ（右岸）
  if (hb.tone && hb.height > 5) {
    const mid = F + hb.height / 2;
    for (const [half, len, ax] of [[W, L, 0], [L, W, 1]] as const) for (const s of [-1, 1]) {
      const at = (q: number, y: number, o: number): V3 => (ax ? P(q, y, s * (half + o)) : P(s * (half + o), y, q));
      if (hb.tone === 1) {
        const n = Math.max(1, Math.round((2 * len) / 5.4));
        for (let i = 0; i <= n; i++) { const q = -len + (2 * len * i) / n; b.bar(at(q, F, 0.02), at(q, top, 0.02), 0.11, TIMBER); }
        for (const y of [mid, top - 0.1]) b.bar(at(-len, y, 0.03), at(len, y, 0.03), 0.13, TIMBER);
        b.quad(at(-len, F + 0.9, 0.025), at(-len, F + 1.3, 0.025), at(len, F + 1.3, 0.025), at(len, F + 0.9, 0.025), TIMBER);
      } else if (!ax) {
        b.quad(at(-len, mid, 0), at(-len, mid, 1.3), at(len, mid, 1.3), at(len, mid, 0), TIMBER, 1.2);
        for (const h of [0.45, 1]) b.bar(at(-len, mid + h, 1.25), at(len, mid + h, 1.25), 0.05, TIMBER, 1.3);
        const n = Math.max(2, Math.round((2 * len) / 1.5));
        for (let i = 0; i <= n; i++) { const q = -len + (2 * len * i) / n; b.bar(at(q, i % 3 ? mid : F, 1.25), at(q, mid + 1, 1.25), i % 3 ? 0.035 : 0.08, TIMBER, 1.2); }
      }
    }
  }
  // 窓・扉（窓は半分ほどが夜に灯る）
  const nF = Math.max(1, Math.round(hb.height / 2.9));
  if (shrine) {
    // 朱の柱と、暗い格子戸
    for (const [half, len, ax] of [[W, L, 0], [L, W, 1]] as const) for (const s of [-1, 1]) {
      const n = Math.max(2, Math.round(len / 1.1));
      for (let i = 0; i <= n; i++) {
        const q = -len + (2 * len * i) / n;
        const at = (y: number): V3 => (ax ? P(q, y, s * (half + 0.05)) : P(s * (half + 0.05), y, q));
        b.bar(at(F), at(top), 0.12, VERM);
        if (i < n) {
          const o = half + 0.03, q0 = q + 0.2, q1 = q + (2 * len) / n - 0.2, g = (qq: number, y: number): V3 => (ax ? P(qq, y, s * o) : P(s * o, y, qq));
          b.quad(g(q0, F + 0.3), g(q0, top - 0.7), g(q1, top - 0.7), g(q1, F + 0.3), WOOD_D, 0.8, 0.4);
        }
      }
    }
    return;
  }
  for (const [half, len, ax] of [[W, L, 0], [L, W, 1]] as const) for (const s of [-1, 1]) {
    const step = kind === 'big' || kind === 'station' ? 3.4 : 2.7, n = Math.floor((2 * len - 0.8) / step);
    for (let f = 0; f < nF; f++) for (let i = 0; i < n; i++) {
      if (hash2(seed + i, f * 7 + ax * 3 + s, 9) < 0.18) continue;
      const q = (i - (n - 1) / 2) * step, yb = F + (hb.height / nF) * f, o = half + (kind === 'rest' ? 0.1 : 0.04);
      const door = f === 0 && ax === 0 && s > 0 && i === n >> 1, hw = door ? 0.5 : 0.65 + (step > 3 ? 0.6 : 0), y1 = yb + (door ? 0.02 : 0.85), y2 = Math.min(yb + 2.05, top - 0.2);
      const g = (qq: number, y: number): V3 => (ax ? P(qq, y, s * o) : P(s * o, y, qq));
      b.quad(g(q - hw, y1), g(q - hw, y2), g(q + hw, y2), g(q + hw, y1), door ? WOOD_D : GLASS, 1, door ? 0 : hash2(seed + i, f + s, 10) < 0.5 ? 0.8 : 0);
    }
  }
}

// ---------------------------------------------------------------- 線路と索道

function railPiece(b: Buf, r: Rail, i: number, t: Terrain, lod: 0 | 1) {
  const p = r.pts[i - 1], q = r.pts[i];
  if (p.tunnel && q.tunnel) return;
  const l = Math.hypot(q.x - p.x, q.z - p.z) || 1, nx = -(q.z - p.z) / l, nz = (q.x - p.x) / l;
  const at = (a: typeof p, o: number, y: number): V3 => [a.x + nx * o, y, a.z + nz * o];
  const gy = (a: typeof p, o: number) => Math.min(heightBase(t, a.x + nx * o, a.z + nz * o), a.y) - 0.6;
  // 道床（コンクリート）と、低い側の擁壁
  b.quad(at(p, -1.6, p.y), at(p, 1.6, p.y), at(q, 1.6, q.y), at(q, -1.6, q.y), CONC, 0.9);
  for (const s of [-1.6, 1.6]) b.quad(at(p, s, gy(p, s)), at(p, s, p.y), at(q, s, q.y), at(q, s, gy(q, s)), CONC_D, 0.85);
  for (const s of [-0.55, 0.55]) b.bar(at(p, s, p.y + 0.14), at(q, s, q.y + 0.14), lod ? 0.045 : 0.09, STEEL_D); // 軌間 1,067 mm
  if (lod) for (let k = 0; k < 12; k++) { const u = (k + 0.5) / 12, c: V3 = [p.x + (q.x - p.x) * u, p.y + (q.y - p.y) * u + 0.05, p.z + (q.z - p.z) * u]; b.box(c, [nx * 1.05, 0, nz * 1.05], [0, 0.05, 0], [nz * 0.1, 0, -nx * 0.1], WOOD_D, 0.9); }
  // トンネルの口
  if (p.tunnel !== q.tunnel) {
    const m = p.tunnel ? p : q;
    for (const s of [-1, 1]) b.box(at(m, s * 2.7, m.y + 1.6), [nx * 0.6, 0, nz * 0.6], [0, 2.4, 0], [nz * 0.5, 0, -nx * 0.5], CONC_D);
    b.box(at(m, 0, m.y + 4.4), [nx * 3.3, 0, nz * 3.3], [0, 0.6, 0], [nz * 0.5, 0, -nx * 0.5], CONC_D);
    b.quad(at(m, -2.1, m.y), at(m, -2.1, m.y + 3.8), at(m, 2.1, m.y + 3.8), at(m, 2.1, m.y), C(16, 16, 18));
  }
}

function ropePost(b: Buf, r: Rope, i: number, t: Terrain) {
  const p = r.posts[i], a = r.posts[Math.max(0, i - 1)], c = r.posts[Math.min(r.posts.length - 1, i + 1)];
  if (i === 0 || i === r.posts.length - 1) return; // 駅の建物の中
  const l = Math.hypot(c.x - a.x, c.z - a.z) || 1, dx = (c.x - a.x) / l, dz = (c.z - a.z) / l, nx = -dz, nz = dx, y0 = heightBase(t, p.x, p.z) - 0.8, g = r.gap / 2;
  if (r.kind === 'chair') {
    b.bar([p.x, y0, p.z], [p.x, p.top + 0.3, p.z], 0.2, STEEL);
    b.bar([p.x - nx * (g + 0.4), p.top + 0.2, p.z - nz * (g + 0.4)], [p.x + nx * (g + 0.4), p.top + 0.2, p.z + nz * (g + 0.4)], 0.12, STEEL);
  } else if (r.tram) {
    // 赤い鉄骨の塔：4 本の脚と、横と斜めの材
    const RED = C(178, 48, 40), foot = (k: number, s: number, d: number): V3 => { const w = 3.4 - 1.9 * k; return [p.x + nx * s * w + dx * d * w, y0 + (p.top - y0) * k, p.z + nz * s * w + dz * d * w]; }, n = Math.max(3, Math.round((p.top - y0) / 6));
    for (const s of [-1, 1]) for (const d of [-1, 1]) b.bar(foot(0, s, d), foot(1, s, d), 0.17, RED, 0.9);
    for (let i = 0; i < n; i++) for (const [q, e] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) { const u = i / n, v = (i + 1) / n; b.bar(foot(v, q[0], q[1]), foot(v, e[0], e[1]), 0.08, RED, 0.85); b.bar(foot(u, q[0], q[1]), foot(v, e[0], e[1]), 0.06, RED, 0.8); }
    b.bar([p.x - nx * (g + 1.4), p.top + 0.3, p.z - nz * (g + 1.4)], [p.x + nx * (g + 1.4), p.top + 0.3, p.z + nz * (g + 1.4)], 0.32, RED, 0.9);
  } else {
    // フニテルの支柱：太い鋼管の 2 本足と、上の腕木
    for (const s of [-1, 1]) b.bar([p.x + nx * s * 5.5, y0, p.z + nz * s * 5.5], [p.x + nx * s * 2.2, p.top, p.z + nz * s * 2.2], 0.5, WHITE, 0.85);
    b.bar([p.x - nx * (g + 2.4), p.top + 0.4, p.z - nz * (g + 2.4)], [p.x + nx * (g + 2.4), p.top + 0.4, p.z + nz * (g + 2.4)], 0.4, WHITE, 0.85);
    b.bar([p.x - nx * 3.8, (y0 + p.top) / 2, p.z - nz * 3.8], [p.x + nx * 3.8, (y0 + p.top) / 2, p.z + nz * 3.8], 0.25, WHITE, 0.8);
  }
  for (const s of [-1, 1]) b.bar([p.x + nx * s * g - dx * 1.3, p.top + 0.05, p.z + nz * s * g - dz * 1.3], [p.x + nx * s * g + dx * 1.3, p.top + 0.05, p.z + nz * s * g + dz * 1.3], 0.12, STEEL_D);
}

/** 索：支柱のあいだを 6 つに分けて張る */
function cable(b: Buf, r: Rope, i: number, k: number, lod: 0 | 1) {
  const p = r.posts[i - 1], q = r.posts[i], l = Math.hypot(q.x - p.x, q.z - p.z) || 1, nx = -(q.z - p.z) / l, nz = (q.x - p.x) / l;
  const at = (u: number, o: number): V3 => [p.x + (q.x - p.x) * u + nx * o, ropeY(p, q, u), p.z + (q.z - p.z) * u + nz * o];
  const offs = r.tram ? [-r.gap / 2 - 0.4, -r.gap / 2 + 0.4, r.gap / 2 - 0.4, r.gap / 2 + 0.4] : r.kind === 'gondola' ? [-r.gap / 2 - 1.6, -r.gap / 2 + 1.6, r.gap / 2 - 1.6, r.gap / 2 + 1.6] : [-r.gap / 2, r.gap / 2];
  for (const o of offs) b.bar(at(k / 6, o), at((k + 1) / 6, o), lod ? 0.03 : 0.07, STEEL_D, 0.8);
}

// ---------------------------------------------------------------- 広場の物

const TABLE_D = C(98, 70, 50);
function bench(b: Buf, x: number, y: number, z: number, yaw: number, col = WOOD) {
  const a: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)], f: V3 = [Math.sin(yaw), 0, Math.cos(yaw)];
  b.box([x, y + 0.43, z], [a[0] * 0.9, 0, a[2] * 0.9], [0, 0.03, 0], [f[0] * 0.19, 0, f[2] * 0.19], col, 1, true);
  for (const s of [-0.7, 0.7]) b.box([x + a[0] * s, y + 0.18, z + a[2] * s], [a[0] * 0.05, 0, a[2] * 0.05], [0, 0.24, 0], [f[0] * 0.16, 0, f[2] * 0.16], WOOD_D);
}

function table(b: Buf, x: number, y: number, z: number, yaw: number, col = WOOD) {
  const a: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)], f: V3 = [Math.sin(yaw), 0, Math.cos(yaw)];
  b.box([x, y + 0.7, z], [a[0] * 0.95, 0, a[2] * 0.95], [0, 0.03, 0], [f[0] * 0.38, 0, f[2] * 0.38], col, 1, true);
  for (const s of [-0.7, 0.7]) b.box([x + a[0] * s, y + 0.3, z + a[2] * s], [a[0] * 0.05, 0, a[2] * 0.05], [0, 0.38, 0], [f[0] * 0.3, 0, f[2] * 0.3], WOOD_D);
  for (const s of [-0.72, 0.72]) bench(b, x + f[0] * s, y, z + f[2] * s, yaw, col);
}

/** 白い馬の像：台の上で前足を上げ、首を空へ伸ばして鳴く姿。全体の高さ約 5 m・台の形は推定 */
function statue(b: Buf, x: number, y: number, z: number, yaw: number) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), y0 = y + 1.1;
  const P = (f: number, h: number, s: number): V3 => [x + f * sn + s * cs, y0 + h, z + f * cs - s * sn];
  b.box([x, y + 0.2, z], [1.1 * cs, 0, -1.1 * sn], [0, 0.9, 0], [1.7 * sn, 0, 1.7 * cs], CONC, 1);
  // 胴（しりから胸へ起き上がる）→ 首 → 頭（空を向く）
  b.tube([P(-0.95, 1.15, 0), P(-0.7, 1.3, 0), P(-0.2, 1.55, 0), P(0.3, 1.95, 0), P(0.6, 2.35, 0), P(0.72, 2.8, 0), P(0.78, 3.2, 0), P(0.92, 3.5, 0), P(1.12, 3.78, 0), P(1.22, 3.9, 0)], [0.16, 0.42, 0.44, 0.46, 0.36, 0.25, 0.2, 0.2, 0.12, 0.05], 8, WHITE);
  b.tube([P(0.35, 2.7, 0), P(0.42, 3.05, 0), P(0.55, 3.45, 0), P(0.66, 3.66, 0)], [0.04, 0.12, 0.1, 0.03], 5, WHITE); // たてがみ
  b.tube([P(-1.0, 1.25, 0), P(-1.35, 1.2, 0), P(-1.5, 0.8, 0), P(-1.45, 0.35, 0)], [0.07, 0.12, 0.12, 0.03], 5, WHITE); // 尾
  for (const s of [-0.24, 0.24]) {
    b.tube([P(-0.7, 1.15, s), P(-0.5, 0.7, s), P(-0.78, 0.35, s), P(-0.7, 0, s)], [0.24, 0.15, 0.09, 0.11], 6, WHITE);
    b.tube([P(0.42, 1.85, s), P(0.92, 1.72, s), P(1.05, 1.3, s), P(0.88, 1.12, s)], [0.17, 0.11, 0.07, 0.08], 6, WHITE);
    b.tube([P(0.78, 3.55, s * 0.4), P(0.74, 3.78, s * 0.45)], [0.06, 0.01], 4, WHITE); // 耳
  }
}

/** つり橋（橋げた・主塔・主ケーブル・ハンガー）。8 m ごとの区切り k だけを描く。塔の高さ・ケーブルのたるみは推定 */
function span(b: Buf, q: NonNullable<Marks['bridge']>, k: number, n: number, t: Terrain, lod: 0 | 1) {
  const L = Math.hypot(q.b.x - q.a.x, q.b.z - q.a.z), dx = (q.b.x - q.a.x) / L, dz = (q.b.z - q.a.z) / L, w = 1.6, T = 0.14;
  const at = (u: number, o: number, y: number): V3 => [q.a.x + dx * L * u - dz * o, y, q.a.z + dz * L * u + dx * o];
  const deck = (u: number) => q.a.y + (q.b.y - q.a.y) * u + 2.2 * 4 * u * (1 - u);
  const cab = (u: number) => { const top = q.tower; if (u < T) return deck(u) + 1 + (top - 1) * (u / T); if (u > 1 - T) return deck(u) + 1 + (top - 1) * ((1 - u) / T); const v = (u - T) / (1 - 2 * T); return deck(u) + 1.6 + (top - 1.6) * (2 * v - 1) ** 2; };
  const u0 = k / n, u1 = (k + 1) / n;
  b.quad(at(u0, -w, deck(u0)), at(u0, w, deck(u0)), at(u1, w, deck(u1)), at(u1, -w, deck(u1)), CONC);
  b.quad(at(u0, -w, deck(u0) - 0.7), at(u1, -w, deck(u1) - 0.7), at(u1, w, deck(u1) - 0.7), at(u0, w, deck(u0) - 0.7), STEEL_D);
  for (const s of [-w, w]) {
    b.quad(at(u0, s, deck(u0) - 0.7), at(u0, s, deck(u0)), at(u1, s, deck(u1)), at(u1, s, deck(u1) - 0.7), STEEL);
    b.bar(at(u0, s, cab(u0)), at(u1, s, cab(u1)), lod ? 0.07 : 0.14, WHITE, 0.95);
    b.bar(at(u0, s, deck(u0) + 1.1), at(u1, s, deck(u1) + 1.1), 0.04, STEEL);
    if (cab(u0) > deck(u0) + 1.2) b.bar(at(u0, s, deck(u0)), at(u0, s, cab(u0)), lod ? 0.025 : 0.05, WHITE, 0.9);
    if (lod) for (const v of [0.25, 0.5, 0.75]) { const u = u0 + (u1 - u0) * v; b.bar(at(u, s, deck(u)), at(u, s, deck(u) + 1.1), 0.02, STEEL); }
  }
  for (const u of [T, 1 - T]) if (u >= u0 && u < u1) {
    const top = deck(u) + q.tower + 0.8, p = at(u, 0, 0), y0 = heightBase(t, p[0], p[2]) - 1;
    for (const s of [-1, 1]) b.bar(at(u, s * (w + 1.4), y0), at(u, s * (w + 0.2), top), 0.55, WHITE, 0.92);
    for (const h of [top - 1.2, deck(u) - 1.4]) b.bar(at(u, -w - 0.8, h), at(u, w + 0.8, h), 0.4, WHITE, 0.88);
  }
}

/** 石碑・石仏・風向計・太陽光パネル（大きさは推定） */
function bit(b: Buf, q: Marks['bits'][number], y: number) {
  const { x, z } = q;
  if (q.kind === 'torii') {
    // 白木の鳥居：2 本の柱と貫・笠木。道をまたぐ
    const sx = Math.cos(q.yaw), sz = -Math.sin(q.yaw), P = (o: number, h: number): V3 => [x + sx * o, y + h, z + sz * o];
    for (const o of [-1.5, 1.5]) b.bar(P(o, -0.4), P(o * 0.94, 3), 0.11, WOOD_OLD);
    b.bar(P(-1.75, 2.35), P(1.75, 2.35), 0.08, WOOD_OLD); b.bar(P(-2.1, 3.05), P(2.1, 3.05), 0.13, WOOD_OLD, 0.9); b.bar(P(0, 2.35), P(0, 3), 0.07, WOOD_OLD);
    return;
  }
  if (q.kind === 'vane') { b.bar([x, y - 0.2, z], [x, y + 5, z], 0.045, STEEL); b.bar([x - 0.5, y + 4.9, z], [x + 0.5, y + 4.9, z], 0.025, STEEL_D); b.box([x + 0.45, y + 4.95, z], [0.16, 0, 0], [0, 0.14, 0], [0, 0, 0.01], STEEL_D, 1, true); }
  else for (const o of [-1.1, 1.1]) { b.box([x + o, y + 1, z], [1, 0, 0], [0, 0.03, 0.02], [0, -0.35, 0.7], C(34, 46, 78), 1, true); for (const u of [-0.8, 0.8]) b.bar([x + o + u, y - 0.2, z - 0.4], [x + o + u, y + 1.15, z - 0.4], 0.04, STEEL); }
}

/** 停まっているバス */
function busAt(b: Buf, bus: { x: number; z: number; yaw: number }, surf: Surf) {
  // バス：長さ 10.5 m の路線バスの大きさ（ありふれた寸法の推定）。+u が乗り口のある左側、+v が前
  const s: V3 = [Math.cos(bus.yaw), 0, -Math.sin(bus.yaw)], f: V3 = [Math.sin(bus.yaw), 0, Math.cos(bus.yaw)], y = surf(bus.x, bus.z), DARK = C(34, 34, 36), GREEN = C(96, 128, 120), LAMP = C(236, 236, 226), TAIL = C(168, 40, 34);
  const P = (u: number, h: number, v: number): V3 => [bus.x + s[0] * u + f[0] * v, y + h, bus.z + s[2] * u + f[2] * v];
  const box = (u: number, h: number, v: number, hu: number, hh: number, hv: number, c: THREE.Color, k = 1, under = false) => b.box(P(u, h, v), [s[0] * hu, 0, s[2] * hu], [0, hh, 0], [f[0] * hv, 0, f[2] * hv], c, k, under);
  box(0, 0.72, 0, 1.21, 0.36, 5.2, GREEN, 1, true); box(0, 2.04, 0, 1.2, 0.96, 5.19, WHITE, 0.95); box(0, 3.03, 0, 1.08, 0.06, 5, WHITE, 0.9); box(0, 3.16, -1.4, 0.72, 0.1, 1.3, STEEL);
  const side = (u: number, v0: number, v1: number, h0: number, h1: number, c: THREE.Color, k = 1) => b.quad(P(u, h0, v0), P(u, h1, v0), P(u, h1, v1), P(u, h0, v1), c, k);
  for (const e of [-1, 1]) {
    // 窓の帯と細い柱
    side(e * 1.207, -4.95, 4.2, 1.5, 2.55, GLASS);
    for (let i = 0; i <= 6; i++) side(e * 1.212, -5 + i * 1.5, -4.9 + i * 1.5, 1.5, 2.55, WHITE, 0.9);
    side(e * 1.214, -5.2, 5.2, 1.16, 1.24, GREEN);
    // 車輪：黒い輪、銀色の円い板、上の泥よけ
    for (const v of [-2.75, 2.95]) for (const [r, h, o, c, n] of [[0.6, 0.5, 1.213, DARK, 7], [0.48, 0.48, 1.235, C(44, 44, 46), 14], [0.25, 0.48, 1.24, STEEL, 12]] as const) for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * (n === 7 ? 1 : 2), a1 = ((i + 1) / n) * Math.PI * (n === 7 ? 1 : 2);
      b.tri(P(e * o, h, v), P(e * o, h + Math.sin(a0) * r, v + Math.cos(a0) * r), P(e * o, h + Math.sin(a1) * r, v + Math.cos(a1) * r), c);
    }
    for (const v of [-2.75, 2.95]) box(e * 1.08, 0.3, v, 0.14, 0.3, 0.3, DARK);
    b.bar(P(e * 1.1, 2.7, 5.15), P(e * 1.32, 2.6, 5.5), 0.025, DARK); box(e * 1.32, 2.35, 5.5, 0.09, 0.2, 0.04, DARK);
    for (const [v, c, h] of [[5.215, LAMP, 0.8], [-5.215, TAIL, 1.15]] as const) b.quad(P(e * 1.08, h - 0.13, v), P(e * 1.08, h + 0.13, v), P(e * 0.74, h + 0.13, v), P(e * 0.74, h - 0.13, v), c);
  }
  // 前と中ほどの乗り口
  for (const [v0, v1] of [[4.1, 5], [-0.9, 0.3]] as const) { side(1.217, v0, v1, 0.45, 2.6, DARK); side(1.221, v0 + 0.07, (v0 + v1) / 2 - 0.02, 0.6, 2.5, GLASS); side(1.221, (v0 + v1) / 2 + 0.02, v1 - 0.07, 0.6, 2.5, GLASS); }
  const end = (v: number, w: number, h0: number, h1: number, c: THREE.Color) => b.quad(P(-w, h0, v), P(-w, h1, v), P(w, h1, v), P(w, h0, v), c);
  end(5.205, 1.12, 1.12, 2.55, GLASS); end(5.207, 0.72, 2.62, 2.88, DARK); end(-5.205, 0.9, 1.6, 2.55, GLASS); end(-5.207, 0.45, 2.62, 2.84, DARK);
  for (const v of [-5.24, 5.24]) box(0, 0.45, v, 1.18, 0.1, 0.05, DARK);
}

/** 停まっている車 */
function carAt(b: Buf, l: { x: number; z: number; yaw: number; c: number }, surf: Surf) {
  const sx = Math.cos(l.yaw), sz = -Math.sin(l.yaw), fx = Math.sin(l.yaw), fz = Math.cos(l.yaw), y0 = surf(l.x, l.z), col = CARS[l.c % CARS.length];
  b.box([l.x, y0 + 0.62, l.z], [sx * 0.84, 0, sz * 0.84], [0, 0.34, 0], [fx * 2.1, 0, fz * 2.1], col, 1, true);
  b.box([l.x - fx * 0.2, y0 + 1.2, l.z - fz * 0.2], [sx * 0.72, 0, sz * 0.72], [0, 0.26, 0], [fx * 1.15, 0, fz * 1.15], GLASS);
  b.box([l.x - fx * 0.2, y0 + 1.48, l.z - fz * 0.2], [sx * 0.7, 0, sz * 0.7], [0, 0.03, 0], [fx * 1.05, 0, fz * 1.05], col);
  for (const u of [-0.8, 0.8]) for (const v of [-1.35, 1.35]) b.box([l.x + sx * u + fx * v, y0 + 0.31, l.z + sz * u + fz * v], [sx * 0.08, 0, sz * 0.08], [0, 0.31, 0], [fx * 0.31, 0, fz * 0.31], C(34, 34, 36));
}

/** 大倉のターミナル：転回場の島と白線、停まっているバス、停留所の柱、登山届のポスト。会社の色や印は写さない */
function terminal(b: Buf, q: NonNullable<Marks['terminal']>, surf: Surf) {
  const { island: c, bus, stop, box } = q, n = 20;
  // 植え込み：縁石と、低い刈り込み
  const bed = (cx: number, cz: number, hw: number, hd: number, yaw: number) => {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const ring = (o: number, k: number, h: number): V3 => { const a = (k / n) * Math.PI * 2, u = Math.sin(a) * (hw - o), v = Math.cos(a) * (hd - o), x = cx + u * cs + v * sn, z = cz - u * sn + v * cs; return [x, surf(x, z) + h, z]; };
    const m = surf(cx, cz);
    for (let k = 0; k < n; k++) {
      b.quad(ring(0, k, -0.1), ring(0, k, 0.16), ring(0, k + 1, 0.16), ring(0, k + 1, -0.1), CONC);
      b.quad(ring(0, k, 0.16), ring(0.25, k, 0.16), ring(0.25, k + 1, 0.16), ring(0, k + 1, 0.16), CONC);
      b.quad(ring(0.25, k, 0.15), ring(0.9, k, 0.2), ring(0.9, k + 1, 0.2), ring(0.25, k + 1, 0.15), GRASS);
      const w = 0.85 + 0.25 * hash2(k, Math.round(cx), 71);
      b.quad(ring(0.9, k, 0.15), ring(1.15, k, 0.75), ring(1.15, k + 1, 0.75), ring(0.9, k + 1, 0.15), HEDGE, w);
      b.tri(ring(1.15, k, 0.75), ring(1.15, k + 1, 0.75), [cx, m + 0.95, cz], HEDGE, w * 1.12);
    }
  };
  bed(c.x, c.z, c.hw, c.hd, c.yaw);
  for (const g of q.greens) bed(g.x, g.z, g.r, g.r * 0.8, 0.4);
  // 駐車場：白線と車
  for (const l of q.stalls) {
    const sx = Math.cos(l.yaw), sz = -Math.sin(l.yaw), fx = Math.sin(l.yaw), fz = Math.cos(l.yaw), o = 1.25;
    const at = (u: number, v: number): V3 => { const x = l.x + sx * u + fx * v, z = l.z + sz * u + fz * v; return [x, surf(x, z) + 0.05, z]; };
    b.quad(at(o - 0.06, -2.4), at(o - 0.06, 2.4), at(o + 0.06, 2.4), at(o + 0.06, -2.4), WHITE);
  }
  for (const l of q.cars) carAt(b, l, surf);
  // 駐車場の入口のゲート、赤いポスト、靴洗い場
  {
    const g = q.gate, gy = surf(g.x, g.z), sx = Math.cos(g.yaw), sz = -Math.sin(g.yaw);
    b.box([g.x, gy + 0.55, g.z], [0.22, 0, 0], [0, 0.6, 0], [0, 0, 0.22], C(214, 176, 60));
    b.bar([g.x, gy + 0.95, g.z], [g.x + sx * 3.2, gy + 1, g.z + sz * 3.2], 0.05, WHITE);
    const m = q.post, my = surf(m.x, m.z);
    b.box([m.x, my + 0.35, m.z], [0.09, 0, 0], [0, 0.4, 0], [0, 0, 0.09], C(150, 40, 34));
    b.box([m.x, my + 1.05, m.z], [Math.cos(m.yaw) * 0.24, 0, -Math.sin(m.yaw) * 0.24], [0, 0.34, 0], [Math.sin(m.yaw) * 0.2, 0, Math.cos(m.yaw) * 0.2], C(190, 44, 36), 1, true);
    const w = q.wash, wy = surf(w.x, w.z), wx = Math.cos(w.yaw), wz = -Math.sin(w.yaw);
    b.box([w.x, wy + 0.2, w.z], [wx * 1.3, 0, wz * 1.3], [0, 0.25, 0], [Math.sin(w.yaw) * 0.35, 0, Math.cos(w.yaw) * 0.35], CONC);
    b.bar([w.x - wx * 1.2, wy + 0.95, w.z - wz * 1.2], [w.x + wx * 1.2, wy + 0.95, w.z + wz * 1.2], 0.03, STEEL);
    for (const u of [-1.2, -0.4, 0.4, 1.2]) b.bar([w.x + wx * u, wy + 0.4, w.z + wz * u], [w.x + wx * u, wy + 0.95, w.z + wz * u], 0.025, STEEL);
  }
  busAt(b, bus, surf);
  // 停留所の柱と時刻表の板
  const sy = surf(stop.x, stop.z);
  b.bar([stop.x, sy - 0.1, stop.z], [stop.x, sy + 2.4, stop.z], 0.035, STEEL);
  b.box([stop.x, sy + 2.25, stop.z], [0.24, 0, 0], [0, 0.24, 0], [0, 0, 0.02], WHITE, 1, true);
  b.box([stop.x, sy + 1.35, stop.z], [0.2, 0, 0], [0, 0.32, 0], [0, 0, 0.02], WHITE, 0.92, true);
  // 登山届のポスト：台の上の木の箱と、小さな屋根
  const X: V3 = [Math.cos(box.yaw), 0, -Math.sin(box.yaw)], Z: V3 = [Math.sin(box.yaw), 0, Math.cos(box.yaw)], by = surf(box.x, box.z), bx = box.x - Z[0] * 0.25, bz = box.z - Z[2] * 0.25;
  for (const u of [-0.4, 0.4]) b.bar([bx + X[0] * u, by - 0.2, bz + X[2] * u], [bx + X[0] * u, by + 2, bz + X[2] * u], 0.045, WOOD_D);
  b.box([bx, by + 1.05, bz], [X[0] * 0.36, 0, X[2] * 0.36], [0, 0.22, 0], [Z[0] * 0.2, 0, Z[2] * 0.2], WOOD, 1, true);
  b.box([bx, by + 0.78, bz], [X[0] * 0.5, 0, X[2] * 0.5], [0, 0.025, 0], [Z[0] * 0.3, 0, Z[2] * 0.3], WOOD_OLD, 1, true);
  b.box([bx, by + 2.05, bz], [X[0] * 0.65, 0, X[2] * 0.65], [0, 0.04, 0], [Z[0] * 0.42, 0, Z[2] * 0.42], C(74, 78, 84), 1, true);
}

/** 名前を書いた木の板の絵 */
function boardMat(text: string, sub: string | undefined, ratio: number) {
  const c = document.createElement('canvas');
  c.height = 128; c.width = Math.round(128 * ratio);
  const g = c.getContext('2d')!;
  g.fillStyle = '#8a6a48'; g.fillRect(0, 0, c.width, c.height);
  g.globalAlpha = 0.14;
  for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#4a341f' : '#c9a77c'; g.fillRect(0, i * 9 + (i % 3), c.width, 3); }
  g.globalAlpha = 1; g.fillStyle = '#1d140c'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const size = Math.min(sub ? 70 : 84, (c.width * 0.88) / [...text].length);
  g.font = `bold ${size}px "Hiragino Sans", "Noto Sans JP", sans-serif`;
  g.fillText(text, c.width / 2, sub ? 48 : 66);
  if (sub) {
    // 板の幅に入る大きさに縮める
    const f = (px: number) => { g.font = `bold ${px}px "Hiragino Sans", "Noto Sans JP", sans-serif`; };
    f(32);
    f(Math.min(32, (32 * c.width * 0.9) / g.measureText(sub).width));
    g.fillText(sub, c.width / 2, 103);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return patchMaterial(new THREE.MeshLambertMaterial({ map }), { key: 'lm-board' });
}

const CROP = C(116, 114, 104), CROP_D = C(142, 132, 116), PALE = C(218, 213, 202), PALE_D = C(168, 164, 154), LAVA = C(74, 64, 61), LAVA_D = C(104, 68, 56);
export const ICO = (() => { const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position, v: V3[] = [], idx: number[] = []; for (let i = 0; i < p.count; i++) { const q: V3 = [p.getX(i), p.getY(i), p.getZ(i)]; let k = v.findIndex((w) => Math.hypot(w[0] - q[0], w[1] - q[1], w[2] - q[2]) < 1e-3); if (k < 0) { k = v.length; v.push(q); } idx.push(k); } return { v, idx }; })();
/** 稜線の岩：角ばった塊。半分ほど地面に埋める */
function crop(b: Buf, x: number, y: number, z: number, s: number, seed: number, white = false, lava = false) {
  const i0 = b.pos.length / 3, a = hash2(seed, 1, 5) * 6.28, cs = Math.cos(a), sn = Math.sin(a), tall = 0.6 + 0.5 * hash2(seed, 2, 5), tint = hash2(seed, 3, 5);
  const col = new THREE.Color().copy(lava ? LAVA : white ? PALE : CROP).lerp(lava ? LAVA_D : white ? PALE_D : CROP_D, tint).multiplyScalar(0.85 + 0.3 * hash2(seed, 4, 5));
  ICO.v.forEach((v, i) => {
    const k = 0.72 + 0.5 * hash2(seed, i, 6), vx = v[0] * k * s * 0.8, vz = v[2] * k * s * 0.55, vy = v[1] * k * s * tall * 0.75;
    b.v([x + vx * cs + vz * sn, y + vy + s * 0.12, z - vx * sn + vz * cs], col, 0.8 + 0.25 * v[1]);
  });
  for (const i of ICO.idx) b.idx.push(i0 + i);
}

// ---------------------------------------------------------------- まとめ

export interface Landmarks {
  group: THREE.Group;
  /** 稜線の岩：近くの網目の中の三角形の始まり（1 つ ICO.idx の長さ） */
  crops: { mesh: THREE.Mesh; list: { x: number; z: number; s: number; from: number }[]; len: number };
  /** 冬の稜線で霧氷の付く物（鳥居・社・標柱など）：crops と同じ網目の中の、三角形の始まりと終わり */
  frosty: { x: number; z: number; from: number; to: number }[];
  setTerrain(t: Terrain): void;
  rebuild(t: Terrain, px: number, pz: number, inNear: (x: number, z: number, m?: number) => boolean, surf: Surf): void;
  /** 乗り物を動かす。clock は時刻（時）、on は日付（off は休みの日） */
  update(dt: number, clock: number, inNear: (x: number, z: number, m?: number) => boolean, px: number, pz: number, on: { month: number; day: number; off: boolean }): void;
  setNight(k: number): void;
  /** 木の段の上なら、その高さ */
  groundY(x: number, z: number): number | null;
}

export function createLandmarks(): Landmarks {
  const group = new THREE.Group();
  const glow = { value: 0 };
  const lam = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const matN = patchMaterial(lam(), { key: 'lm-near', glow, skin: true }), matF = patchMaterial(lam(), { key: 'lm-far', glow, curv: true });
  const near = new THREE.Mesh(new THREE.BufferGeometry(), matN);
  const crops: Landmarks['crops']['list'] = [], frosty: Landmarks['frosty'] = [];
  near.layers.set(LAYER_NEAR); near.castShadow = near.receiveShadow = true; near.frustumCulled = false;
  const overMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), { key: 'lm-over', fresh: 0.95, wet: 0.7 });
  const over = new THREE.Mesh(new THREE.BufferGeometry(), overMat);
  over.layers.set(LAYER_NEAR); over.receiveShadow = true; over.frustumCulled = false; over.renderOrder = -1;
  // 吹きだまり：角の見えない、なめらかな面
  const heap = new THREE.Mesh(new THREE.BufferGeometry(), patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'lm-heap' }));
  heap.layers.set(LAYER_NEAR); heap.receiveShadow = true; heap.frustumCulled = false;
  group.add(near, over, heap);
  near.visible = over.visible = heap.visible = false;
  let far: THREE.Mesh[] = [];
  let M: Marks | null = null, T: Terrain | null = null;
  let movers: { near: THREE.InstancedMesh; far: THREE.InstancedMesh; rope?: Rope; rail?: Rail; n: number; s: number; cum: number[]; len: number }[] = [];
  let boards: { q: Marks['boards'][number]; mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial> }[] = [];
  const tono = createTono();
  const village = createVillageView();
  group.add(tono.group, village.group);
  const signs = new RouteSigns(group);

  /** 土止めの上の平らな土（足の高さ用） */
  let dikes: { x: number; z: number; ux: number; uz: number; L: number; nx: number; nz: number; ya: number; yb: number; r: number }[] = [];

  /** 乗り物の形（原点は索・レールの上。z が進む向き） */
  function moverGeo(kind: 'chair' | 'gondola' | 'car' | 'tram') {
    const b = new Buf(), X = (k: number): V3 => [k, 0, 0], Y = (k: number): V3 => [0, k, 0], Zz = (k: number): V3 => [0, 0, k];
    if (kind === 'chair') {
      b.bar([0, 0, 0], [0, -2.1, 0], 0.035, STEEL);
      b.box([0, -2.15, 0.1], X(0.55), Y(0.03), Zz(0.22), C(196, 150, 60), 1, true);
      b.box([0, -1.85, -0.14], X(0.55), Y(0.24), Zz(0.03), C(196, 150, 60), 0.9, true);
    } else if (kind === 'tram') {
      // 60 人乗りほどの大きな箱：上が白、下が緑。長い腕で索にぶら下がる
      const G = C(58, 128, 92);
      b.box([0, 0.12, 0], X(0.18), Y(0.16), Zz(1.7), STEEL_D); b.bar([0, 0, 0], [0, -2.3, 0], 0.13, STEEL_D);
      b.box([0, -3.75, 0], X(1.45), Y(1.3), Zz(2.15), C(232, 234, 232), 1, true); b.box([0, -4.6, 0], X(1.47), Y(0.46), Zz(2.17), G);
      for (const s of [-1, 1]) {
        for (const c of [-1.05, 1.05]) b.quad([s * 1.465, -4.05, c - 0.92], [s * 1.465, -2.85, c - 0.92], [s * 1.465, -2.85, c + 0.92], [s * 1.465, -4.05, c + 0.92], GLASS);
        b.quad([-1.25, -4.05, s * 2.165], [-1.25, -2.85, s * 2.165], [1.25, -2.85, s * 2.165], [1.25, -4.05, s * 2.165], GLASS);
      }
    } else if (kind === 'gondola') {
      for (const s of [-1.6, 1.6]) b.bar([s, 0, 0], [s * 0.4, -1.3, 0], 0.08, STEEL_D);
      b.box([0, -2.6, 0], X(1.35), Y(1.25), Zz(1.6), C(214, 220, 222), 1, true);
      for (const s of [-1, 1]) {
        b.quad([s * 1.37, -2.7, -1.4], [s * 1.37, -1.6, -1.4], [s * 1.37, -1.6, 1.4], [s * 1.37, -2.7, 1.4], GLASS);
        b.quad([-1.15, -2.7, s * 1.62], [-1.15, -1.6, s * 1.62], [1.15, -1.6, s * 1.62], [1.15, -2.7, s * 1.62], GLASS);
      }
    } else {
      // ケーブルカー：床が階段状の、斜めの車体（長さ 12 m は推定。色は実物の塗り分けを写さない）
      b.box([0, 1.75, 0], X(1.25), Y(1.3), Zz(6), C(222, 206, 160), 1, true);
      b.box([0, 0.62, 0], X(1.27), Y(0.3), Zz(6.02), C(120, 84, 60));
      for (const s of [-1, 1]) for (let i = -4; i <= 4; i++) b.quad([s * 1.27, 1.6, i * 1.28 - 0.5], [s * 1.27, 2.6, i * 1.28 - 0.5], [s * 1.27, 2.6, i * 1.28 + 0.5], [s * 1.27, 1.6, i * 1.28 + 0.5], GLASS, 1, 0.8);
      for (const s of [-1, 1]) b.quad([-1, 1.6, s * 6.02], [-1, 2.7, s * 6.02], [1, 2.7, s * 6.02], [1, 1.6, s * 6.02], GLASS, 1, 0.8);
    }
    return b.geometry();
  }

  function setTerrain(t: Terrain) {
    for (const m of far) { group.remove(m); m.geometry.dispose(); }
    for (const m of movers) { group.remove(m.near, m.far); m.near.geometry.dispose(); m.near.dispose(); m.far.dispose(); }
    for (const q of boards) { group.remove(q.mesh); q.mesh.geometry.dispose(); q.mesh.material.map?.dispose(); q.mesh.material.dispose(); }
    far = []; movers = []; dikes = []; boards = []; signs.clear();
    M = t.marks; T = t;
    tono.setTerrain(t); village.setTerrain(t);
    near.visible = over.visible = heap.visible = false;
    if (!M) return;
    // 遠くの形：512 m 四方ごと
    const tiles = new Map<number, Buf>(), G = 512;
    const at = (x: number, z: number) => { const k = Math.floor(x / G) + Math.floor(z / G) * 1024; let b = tiles.get(k); if (!b) tiles.set(k, (b = new Buf())); return b; };
    for (const hb of t.blds) if (hb.label !== 'shed' && hb.label !== 'statue') building(at(hb.x, hb.z), hb, 0, snowAt(t, hb.x, hb.z), (x, z) => heightBase(t, x, z), t);
    for (const r of M.rails) for (let i = 1; i < r.pts.length; i++) railPiece(at(r.pts[i].x, r.pts[i].z), r, i, t, 0);
    for (const r of M.ropes) r.posts.forEach((p, i) => { ropePost(at(p.x, p.z), r, i, t); if (i) for (let k = 0; k < 6; k++) cable(at(p.x, p.z), r, i, k, 0); });
    if (t.kappa) buildKappa(at(KAPPA.x, KAPPA.z), t.kappa, t, 0, (x, z) => heightBase(t, x, z));
    if (t.myojin) buildMyojin(at(MYO.x, MYO.z), t.myojin, t, 0, (x, z) => heightBase(t, x, z));
    if (t.yokoo) buildYokoo(at(YOK.x, YOK.z), t.yokoo, t, 0, (x, z) => heightBase(t, x, z));
    if (t.shin) buildShinmura(at(SHI.x, SHI.z), t.shin, t, 0, (x, z) => heightBase(t, x, z));
    if (t.kappa) buildTashiro(at(TAS.x, TAS.z), t, 0, (x, z) => heightBase(t, x, z));
    for (const q of t.spans) buildSpan(at(q.x, q.z), q, t, 0, (x, z) => heightBase(t, x, z));
    if (t.kappa) buildOkumiya(at(OKU.x, OKU.z), t, 0, (x, z) => heightBase(t, x, z));
    if (t.kappa) for (const q of deadTrees()) buildDeadTree(at(q.x, q.z), q, false);
    if (M.bridge) for (let k = 0; k < 34; k++) span(at(M.bridge.a.x, M.bridge.a.z), M.bridge, k, 34, t, 0);
    if (M.statue) statue(at(M.statue.x, M.statue.z), M.statue.x, heightBase(t, M.statue.x, M.statue.z), M.statue.z, M.statue.yaw);
    for (const c of M.crops) if (c.s > 1.5) crop(at(c.x, c.z), c.x, heightBase(t, c.x, c.z), c.z, c.s, c.seed, false, t.region.above === 'lava');
    if (M.tono) tono.buildings(at(M.tono.x, M.tono.z), M.tono, snowAt(t, M.tono.x, M.tono.z));
    village.far(t, at);
    for (const b of tiles.values()) { const m = new THREE.Mesh(b.geometry(), matF); m.layers.set(LAYER_FAR); far.push(m); group.add(m); }
    boards = M.boards.map((q) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(q.w, q.th), boardMat(q.text, q.sub, q.w / q.th));
      mesh.layers.set(LAYER_NEAR); mesh.rotation.y = q.yaw; mesh.visible = false; group.add(mesh);
      return { q, mesh };
    });
    // 乗り物
    const add = (kind: 'chair' | 'gondola' | 'car' | 'tram', P: { x: number; z: number }[], n: number, o: { rope?: Rope; rail?: Rail }) => {
      const cum = [0];
      for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
      const geo = moverGeo(kind), mk = (l: number, m: THREE.Material) => { const q = new THREE.InstancedMesh(geo, m, n); q.count = 0; q.layers.set(l); q.frustumCulled = false; q.visible = false; group.add(q); return q; };
      movers.push({ near: mk(LAYER_NEAR, matN), far: mk(LAYER_FAR, matF), ...o, n, s: 0, cum, len: cum[cum.length - 1] });
    };
    for (const r of M.ropes) {
      const L = r.posts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - r.posts[i - 1].x, p.z - r.posts[i - 1].z) : 0), 0);
      add(r.tram ? 'tram' : r.kind, r.posts, r.tram ? 2 : Math.max(2, Math.round((2 * L) / r.every)), { rope: r });
    }
    for (const r of M.rails) add('car', r.pts, 2, { rail: r });
  }

  const snowAt = (t: Terrain, x: number, z: number) => t.snow[clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1)] > 0.2;

  function rebuild(t: Terrain, px: number, pz: number, inNear: (x: number, z: number, m?: number) => boolean, surf: Surf) {
    if (!M || t !== T) return;
    const b = new Buf(), D = (p: { x: number; z: number }) => Math.hypot(p.x - px, p.z - pz);
    frosty.length = 0;
    const frost = (q: { x: number; z: number }, f: () => void) => { const from = b.idx.length; f(); if (icy && D(q) < 60 && b.idx.length > from) frosty.push({ x: q.x, z: q.z, from, to: b.idx.length }); }, icy = t.region.id === 'kisokoma' && t.season.id === 'winter';
    // 千畳敷の駅と小屋は、人が戸を開けて使い、暖かいので、霧氷を付けない
    const warm = banks(t);
    for (const hb of t.blds) if (hb.label !== 'statue' && inNear(hb.x, hb.z, -6)) { const f = () => building(b, hb, D(hb) < DETAIL_R + hb.hd ? 1 : 0, snowAt(t, hb.x, hb.z), surf, t); if (!smallShrine(hb) && warm.some((q) => Math.hypot(q.x - hb.x, q.z - hb.z) < q.r)) f(); else frost(hb, f); }
    for (const r of M.rails) for (let i = 1; i < r.pts.length; i++) if (inNear(r.pts[i].x, r.pts[i].z, -6)) railPiece(b, r, i, t, D(r.pts[i]) < DETAIL_R ? 1 : 0);
    for (const r of M.ropes) r.posts.forEach((p, i) => {
      if (inNear(p.x, p.z, -4)) ropePost(b, r, i, t);
      if (i) for (let k = 0; k < 6; k++) { const a = r.posts[i - 1], u = (k + 0.5) / 6; if (inNear(a.x + (p.x - a.x) * u, a.z + (p.z - a.z) * u, -30)) cable(b, r, i, k, 1); }
    });
    const vis = (p: { x: number; z: number }, r = 220) => D(p) < r && inNear(p.x, p.z, 3);
    for (const q of M.tables) if (vis(q)) table(b, q.x, surf(q.x, q.z), q.z, q.yaw, q.dark ? TABLE_D : WOOD);
    for (const q of M.benches) if (vis(q)) bench(b, q.x, surf(q.x, q.z), q.z, q.yaw);
    crops.length = 0;
    for (const q of M.crops) if (vis(q, q.s > 1.5 ? 500 : 220)) crops.push({ x: q.x, z: q.z, s: q.s, from: b.idx.length }), crop(b, q.x, surf(q.x, q.z), q.z, q.s, q.seed, false, t.region.above === 'lava');
    const shut = !!t.kappa && t.season.id === 'winter'; // 上高地は冬、バスが来ない
    if (!shut) for (const q of M.buses) if (inNear(q.x, q.z, 3)) busAt(b, q, surf);
    if (M.statue && inNear(M.statue.x, M.statue.z, 3)) statue(b, M.statue.x, surf(M.statue.x, M.statue.z), M.statue.z, M.statue.yaw);
    for (const f of M.fences) for (let i = 1; i < f.length; i++) {
      const p = f[i - 1], q = f[i], n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 1.8);
      if (!vis(p)) continue;
      const at = (k: number, h: number): V3 => { const x = p.x + ((q.x - p.x) * k) / n, z = p.z + ((q.z - p.z) * k) / n; return [x, surf(x, z) + h, z]; };
      for (let k = 0; k <= n; k++) { b.bar(at(k, -0.2), at(k, 1.1), 0.06, WOOD_D); if (k) for (const h of [0.55, 1.05]) b.bar(at(k - 1, h), at(k, h), 0.045, WOOD_OLD); }
    }
    // 丸太の土止め：杭で留めた 2 段の丸太と、その山側にたまった平らな土
    dikes = [];
    for (const f of M.dikes) for (let i = 1; i < f.length; i++) {
      const p = f[i - 1], q = f[i];
      if (!vis(p, 160)) continue;
      const yp = surf(p.x, p.z), yq = surf(q.x, q.z), lx = q.x - p.x, lz = q.z - p.z, L = Math.hypot(lx, lz), ux = lx / L * 0.06, uz = lz / L * 0.06, w = 0.86 + 0.24 * hash2(Math.round(p.x * 3), Math.round(p.z * 3), 23);
      for (const h of [0.06, 0.22]) b.bar([p.x - ux, yp + h, p.z - uz], [q.x + ux, yq + h, q.z + uz], 0.085, WOOD, w * 0.86);
      for (const u of [0.18, 0.82]) { const x = p.x + lx * u - p.nx * 0.13, z = p.z + lz * u - p.nz * 0.13, y = yp + (yq - yp) * u; b.bar([x, y - 0.3, z], [x, y + 0.38, z], 0.045, WOOD_D); }
      // 土：丸太の上の高さで山側へのばし、地面に届く所まで
      const reach = (c: typeof p, y: number) => { let r = 0.2; while (r < 2.6 && surf(c.x + c.nx * r, c.z + c.nz * r) < y) r += 0.1; return r; };
      const ya = yp + 0.27, yb = yq + 0.27, ra = reach(p, ya), rb = reach(q, yb), snowy = snowAt(t, p.x, p.z);
      const soil = snowy ? C(232, 236, 242) : M.worn.some((c) => c.red && Math.hypot(c.x - p.x, c.z - p.z) < c.r) ? C(118, 91, 70) : C(132, 109, 82);
      b.quad([p.x, ya, p.z], [q.x, yb, q.z], [q.x + q.nx * rb, Math.min(yb, surf(q.x + q.nx * rb, q.z + q.nz * rb)) + 0.01, q.z + q.nz * rb], [p.x + p.nx * ra, Math.min(ya, surf(p.x + p.nx * ra, p.z + p.nz * ra)) + 0.01, p.z + p.nz * ra], soil, w);
      dikes.push({ x: p.x, z: p.z, ux: lx / L, uz: lz / L, L, nx: p.nx, nz: p.nz, ya, yb, r: Math.min(ra, rb) });
    }
    for (const f of M.deer) for (let i = 1; i < f.length; i++) {
      // シカよけの柵：高さ 1.8 m の支柱を 3 m ごと、網は横の線で
      const p = f[i - 1], q = f[i], n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 3);
      if (!vis(p, 260)) continue;
      const at = (k: number, h: number): V3 => { const x = p.x + ((q.x - p.x) * k) / n, z = p.z + ((q.z - p.z) * k) / n; return [x, surf(x, z) + h, z]; };
      for (let k = 0; k <= n; k++) { b.bar(at(k, -0.2), at(k, 1.85), 0.03, STEEL_D); if (k) for (let h = 0.15; h < 1.85; h += 0.28) b.bar(at(k - 1, h), at(k, h), 0.008, STEEL_D); }
    }
    buildRiverStones(b, t, px, pz, inNear, surf);
    if (t.kappa && inNear(KAPPA.x, KAPPA.z, 30)) buildKappa(b, t.kappa, t, D(KAPPA) < 260 ? 1 : 0, surf);
    if (t.myojin && inNear(MYO.x, MYO.z, 40)) buildMyojin(b, t.myojin, t, D(MYO) < 260 ? 1 : 0, surf);
    if (t.yokoo && inNear(YOK.x, YOK.z, 60)) buildYokoo(b, t.yokoo, t, D(YOK) < 260 ? 1 : 0, surf);
    if (t.shin && inNear(SHI.x, SHI.z, 60)) buildShinmura(b, t.shin, t, D(SHI) < 260 ? 1 : 0, surf);
    if (t.kappa && inNear(TAS.x, TAS.z, 40)) buildTashiro(b, t, D(TAS) < 260 ? 1 : 0, surf);
    for (const q of t.spans) if (inNear(q.x, q.z, 20)) buildSpan(b, q, t, D(q) < 200 ? 1 : 0, surf);
    if (t.kappa) buildKamiGround(b, t, surf, vis);
    if (t.kappa && inNear(OKU.x, OKU.z, 40)) buildOkumiya(b, t, D(OKU) < 260 ? 1 : 0, surf, px, pz);
    if (t.kappa) for (const q of deadTrees()) if (inNear(q.x, q.z)) buildDeadTree(b, q, D(q) < 200);
    for (const q of M.bits) if (vis(q)) {
      if (q.kind === 'shrine') buildShrine(b, q.x, q.z, q.yaw, surf, snowAt(t, q.x, q.z) ? null : t.season.id === 'autumn' ? C(196, 160, 62) : t.season.id === 'winter' ? null : C(104, 142, 56));
      else if (q.kind === 'tap') buildTap(b, q.x, q.z, q.yaw, surf);
      else bit(b, q, surf(q.x, q.z));
    }
    /** 雪に埋まる深さ。壁に掛けた板・索道・鉄塔は、雪で動かさない */
    const sinkOf = (q: RouteBit) => (q.hang || q.kind === 'cable' || q.kind === 'pylon' || shutBits(t).includes(q) ? 0 : snowSink(t, q.x, q.z));
    const shuts = shutBits(t), things = M.things.filter((q) => !q.hut || openAt(t, q.hut)).concat(shuts);
    for (const q of things) if (vis(q, q.kind === 'cable' ? 420 : q.kind === 'gabion' || q.kind === 'wall' || q.kind === 'logrow' ? 260 : 160)) { const d = sinkOf(q); const f = () => buildRouteBit(b, q, d ? (x, z) => surf(x, z) - d : surf, D(q) < 45, t.season.id === 'winter'); if (q.hang) f(); else frost(q, f); }
    signs.update(things, vis, (x, z, q) => surf(x, z) - sinkOf(q), LAYER_NEAR);
    if (!shut) for (const q of M.cars) if (vis(q, 300)) carAt(b, q, surf);
    if (t.ichi && inNear(DAM.a.x, DAM.a.z, 40)) buildDam(b, t, t.ichi, D(DAM.a) < 260 ? 1 : 0);
    if (M.bridge) { const n = 34, q = M.bridge; for (let k = 0; k < n; k++) { const u = (k + 0.5) / n; if (inNear(q.a.x + (q.b.x - q.a.x) * u, q.a.z + (q.b.z - q.a.z) * u, -6)) span(b, q, k, n, t, 1); } }
    if (M.terminal && vis(M.terminal.island, 300)) terminal(b, M.terminal, surf);
    for (const q of boards) {
      const p = q.q, y = (p.y ?? surf(p.x, p.z)) + p.h, sx = Math.cos(p.yaw), sz = -Math.sin(p.yaw), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      q.mesh.visible = vis(p, 160);
      if (!q.mesh.visible) continue;
      q.mesh.position.set(p.x + fx * 0.05, y, p.z + fz * 0.05);
      b.box([p.x, y, p.z], [sx * (p.w / 2 + 0.03), 0, sz * (p.w / 2 + 0.03)], [0, p.th / 2 + 0.03, 0], [fx * 0.04, 0, fz * 0.04], WOOD_D, 1, true);
      if (p.post) for (const s of [-1, 1]) { const o = s * (p.w / 2 - 0.2), px2 = p.x + sx * o - fx * 0.09, pz2 = p.z + sz * o - fz * 0.09; b.bar([px2, surf(px2, pz2) - 0.3, pz2], [px2, y + p.th / 2 + 0.2, pz2], 0.085, WOOD_OLD); }
    }
    if (M.tono) {
      const snowy = snowAt(t, M.tono.x, M.tono.z);
      if (inNear(M.tono.x, M.tono.z, -6)) tono.buildings(b, M.tono, snowy);
      tono.rebuild(b, surf, vis, snowy, (x, y, z, s, seed, white) => crop(b, x, y, z, s, seed, white));
    }
    village.near(b, t, px, pz, inNear, surf);
    const pile = new Buf();
    for (const q of drifts(t)) if (inNear(q.x, q.z, 20)) buildDrift(pile, q, surf, (x, z) => driftAt(t, x, z), t);
    for (const q of banks(t)) if (inNear(q.x, q.z, 20)) buildDrift(pile, q, surf, (x, z) => bankAt(t, q.h, x, z), t, 1);
    heap.geometry.dispose(); heap.geometry = pile.geometry(); heap.visible = pile.idx.length > 0;
    if (heap.visible) heap.geometry.computeVertexNormals();
    near.geometry.dispose(); near.geometry = b.geometry(); near.visible = b.idx.length > 0;
    overlay(t, inNear, surf, D);
  }

  /** 広場の舗装と、山頂の踏み跡（土）。足もとの 3 m 格子の三角形を半分に割った面で、地面にぴったり重ねる */
  function overlay(t: Terrain, inNear: (x: number, z: number, m?: number) => boolean, surf: Surf, D: (p: { x: number; z: number }) => number) {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
    const st = 1.5, dirt = C(150, 126, 96), dirt2 = C(122, 100, 74), red = C(136, 106, 82), red2 = C(112, 86, 68), slab = C(186, 180, 168), joint = C(128, 122, 112), asph = C(116, 116, 114), grav = C(158, 152, 140), brick = C(158, 140, 128);
    const tmp = new THREE.Color();
    const patch = (cx: number, cz: number, r: number, f: (x: number, z: number, d: number, i: number, j: number) => number) => {
      const i0 = Math.floor((cx - r) / st), i1 = Math.ceil((cx + r) / st), j0 = Math.floor((cz - r) / st), j1 = Math.ceil((cz + r) / st), W = i1 - i0 + 1, base = pos.length / 3, al: number[] = [];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = i * st, z = j * st, a = clamp(f(x, z, Math.hypot(x - cx, z - cz), i, j), 0, 1), e = 1.5;
        const gx = (surf(x + e, z) - surf(x - e, z)) / (2 * e), gz = (surf(x, z + e) - surf(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz);
        pos.push(x, surf(x, z) + 0.012, z); nor.push(-gx / l, 1 / l, -gz / l); col.push(tmp.r, tmp.g, tmp.b, a); al.push(a);
      }
      for (let j = 0; j < j1 - j0; j++) for (let i = 0; i < W - 1; i++) {
        const k = j * W + i;
        if (al[k] + al[k + 1] + al[k + W] + al[k + W + 1] < 0.02) continue;
        const a = base + k, c = a + W, odd = (Math.floor((i + i0) / 2) + Math.floor((j + j0) / 2)) & 1;
        if (odd) idx.push(a, c, a + 1, a + 1, c, c + 1); else idx.push(a, c, c + 1, a, c + 1, a + 1);
      }
    };
    const cellOf = (x: number, z: number) => clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1);
    for (const q of M!.worn) {
      if (D(q) > 330 + q.r || !inNear(q.x, q.z, q.r + 4)) continue;
      patch(q.x, q.z, q.r, (x, z, d) => {
        const c = cellOf(x, z);
        if (t.snow[c] > 0.15 || (t.ground[c] !== S.MEADOW && t.ground[c] !== S.ROCK && t.ground[c] !== S.HAIMATSU)) { tmp.copy(dirt); return 0; }
        const n = 0.5 + 0.5 * t.noiseA(x / 9, z / 9), m = 0.5 + 0.5 * t.noiseB(x / 3.1, z / 3.1);
        tmp.copy(q.red ? red : dirt).lerp(q.red ? red2 : dirt2, m).multiplyScalar(0.9 + 0.2 * n);
        // 山頂のまん中ほど踏まれている
        const w = q.k * (1.25 - 0.9 * smoothstep(0.1, 1, d / q.r)) + (n - 0.5) * 0.9 + (m - 0.5) * 0.5;
        return smoothstep(0.35, 0.75, w) * 0.92 * smoothstep(1, 0.86, d / q.r);
      });
    }
    for (const q of M!.plazas) {
      if (q.own || D(q) > 340 + q.r || !inNear(q.x, q.z, q.r + 4)) continue;
      const edge = (x: number, z: number, d: number) => {
        if (q.rect) return smoothstep(0, 1.5, plazaD(q, x, z));
        const a = Math.atan2(x - q.x, z - q.z);
        return smoothstep(0, -1.6, d - q.r * (0.86 + 0.1 * Math.sin(a * 3 + q.x) + 0.04 * Math.sin(a * 7)));
      };
      if (q.kind === 'field') {
        // 畑：うねの向きに、土と作物の筋
        const a = q.rect?.[2] ?? 0, cs = Math.cos(a), sn = Math.sin(a), crop = hash2(Math.round(q.x), Math.round(q.z), 72);
        patch(q.x, q.z, q.r, (x, z, d) => { const u = (x - q.x) * cs - (z - q.z) * sn, g = Math.floor(u / 6 + 50) % 3 === 0 && crop > 0.4; tmp.copy(g ? GRASS : dirt2).multiplyScalar(0.92 + 0.16 * (Math.floor(u / 1.5 + 200) & 1)); return edge(x, z, d) * 0.92; });
        continue;
      }
      const tint = q.c ? C(...q.c) : null;
      patch(q.x, q.z, q.r, (x, z, d) => { if (t.snow[cellOf(x, z)] > 0.15 || pondNoPlant(t.ponds, x, z, 0.8)) return 0; tmp.copy(tint && q.kind === 'gravel' ? tint : q.kind === 'asphalt' ? asph : q.kind === 'gravel' || q.kind === 'stone' ? grav : joint).multiplyScalar(0.95 + 0.1 * t.noiseA(x / 5, z / 5) + (q.kind === 'gravel' ? 0.14 * t.noiseB(x / 1.7, z / 1.7) : 0)); return edge(x, z, d); });
      if (q.kind === 'asphalt' || q.kind === 'gravel' || t.snow[cellOf(q.x, q.z)] > 0.15) continue;
      const sc = tint ?? (q.kind === 'brick' ? brick : slab);
      if (q.kind === 'stone') {
        // 大きさと形のふぞろいな平石：0.95 m の升の角をずらし、目地を砂で埋める
        const w = 0.95, n = Math.ceil(q.r / w), i0 = Math.round(q.x / w), j0 = Math.round(q.z / w), K = (i: number, j: number): [number, number] => [(i + 0.52 * (hash2(i, j, 34) - 0.5)) * w, (j + 0.52 * (hash2(i, j, 35) - 0.5)) * w];
        for (let j = j0 - n; j <= j0 + n; j++) for (let i = i0 - n; i <= i0 + n; i++) {
          const c = [K(i, j), K(i + 1, j), K(i, j + 1), K(i + 1, j + 1)], mx = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, mz = (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4, e = edge(mx, mz, Math.hypot(mx - q.x, mz - q.z));
          if (e < 0.45 || hash2(i, j, 36) > 0.5 + e * 0.45 || pondNoPlant(t.ponds, mx, mz, 0.6)) continue;
          const b0 = pos.length / 3, k = 0.82 + 0.3 * hash2(i, j, 33);
          for (const [u, v] of c) { const x = mx + (u - mx) * 0.9, z = mz + (v - mz) * 0.9; pos.push(x, surf(x, z) + 0.03, z); nor.push(0, 1, 0); col.push(sc.r * k, sc.g * k, sc.b * k * 0.98, 1); }
          idx.push(b0, b0 + 2, b0 + 3, b0, b0 + 3, b0 + 1);
        }
        continue;
      }
      // 敷石：1.5 m 角、目地 5 cm。1 枚ごとに明るさを変える
      const n = Math.ceil(q.r / st), i0 = Math.round(q.x / st), j0 = Math.round(q.z / st);
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
        const x = (i0 + i) * st, z = (j0 + j) * st;
        const al = [[0, 0], [st, 0], [0, st], [st, st]].map(([u, v]) => edge(x + u, z + v, Math.hypot(x + u - q.x, z + v - q.z)));
        if (Math.max(...al) < 0.03) continue;
        const b0 = pos.length / 3, k = 0.88 + 0.2 * hash2(i0 + i, j0 + j, 33);
        for (const [n4, [u, v]] of [[0.025, 0.025], [st - 0.025, 0.025], [0.025, st - 0.025], [st - 0.025, st - 0.025]].entries()) { pos.push(x + u, surf(x + u, z + v) + 0.016, z + v); nor.push(0, 1, 0); col.push(sc.r * k, sc.g * k, sc.b * k, al[n4]); }
        const odd = (Math.floor((i0 + i) / 2) + Math.floor((j0 + j) / 2)) & 1;
        if (odd) idx.push(b0, b0 + 2, b0 + 1, b0 + 1, b0 + 2, b0 + 3); else idx.push(b0, b0 + 2, b0 + 3, b0, b0 + 3, b0 + 1);
      }
    }
    if (t.kappa && !snowAt(t, 6543, 19668)) buildKamiPave({ pos, nor, col, idx }, surf, inNear, D);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    over.geometry.dispose(); over.geometry = g; over.visible = idx.length > 0;
  }

  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), eu = new THREE.Euler(0, 0, 0, 'YXZ'), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  let lastClock = -1, still = 9;
  /** on は日付（動く時刻は sim/rides.ts） */
  function update(dt: number, clock: number, inNear: (x: number, z: number, m?: number) => boolean, px: number, pz: number, on: { month: number; day: number; off: boolean }) {
    if (!M || !T) return;
    village.update(px, pz);
    // 確認モードなど時計の止まった所では、ケーブルカーを待ち時間なしで行き来させて見せる
    still = clock === lastClock ? still + dt : 0; lastClock = clock;
    for (const v of movers) {
      const car = !!v.rail, len = v.len, H = rideHours(T.region.id, car ? 'cable' : v.rope!.kind, on.month, on.day, on.off), run = clock >= H[0] && clock < H[1];
      if (run) v.s = (v.s + Math.min(dt, 0.1) * (car ? 2.8 : v.rope!.speed)) % (v.rope?.tram ? 4.32e5 : len * (car ? 2.4 : 2)); // ケーブルカーは片道 6 分ほど
      let a = 0, c = 0;
      for (let i = 0; i < v.n; i++) {
        let s: number, back: boolean;
        if (v.rope?.tram) {
          // 2 台がいつも反対の端にいる。1 台目はふもとの駅から（線は上の駅から始まる）
          const f = still < 2 || !run ? cablePos(clock, H, { every: KOMA_ROPE.every(on.month, on.day), ride: KOMA_ROPE.ride * 60 }) : cablePos(v.s / v.rope.speed / 3600, [0, 24], { every: 9, ride: 7 });
          s = clamp((i ? f : 1 - f) * len, 3, len - 3); back = !!i;
        } else if (car) {
          // 2 両がつるべ式に入れ替わる。両端で少し止まる
          const w = v.s % (len * 2.4), f = still < 2 || !run ? cablePos(clock, H) * len : w < len ? w : w < len * 1.2 ? len : w < len * 2.2 ? len * 2.2 - w : 0;
          s = clamp(i ? len - f : f, 7, len - 7); back = false;
        } else { const w = (v.s + (i * 2 * len) / v.n) % (2 * len); back = w > len; s = back ? 2 * len - w : w; }
        let k = 1;
        while (k < v.cum.length - 1 && v.cum[k] < s) k++;
        const u = clamp((s - v.cum[k - 1]) / (v.cum[k] - v.cum[k - 1] || 1), 0, 1);
        const P = car ? v.rail!.pts : v.rope!.posts, p = P[k - 1], q = P[k];
        const x = p.x + (q.x - p.x) * u, z = p.z + (q.z - p.z) * u;
        // 夜のあいだ、ロープウェイの箱は駅の中にしまう（リフトのいすは線に下がったまま）
        if (Math.hypot(x - px, z - pz) > 2600 || (!run && !car && v.rope!.kind === 'gondola' && !v.rope!.tram)) continue;
        const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
        let y: number, pitch = 0, off = 0;
        if (car) { const A = v.rail!.pts[k - 1], B = v.rail!.pts[k]; if (A.tunnel && B.tunnel) continue; y = A.y + (B.y - A.y) * u + 0.14; pitch = -Math.atan2(B.y - A.y, l); }
        else { y = ropeY(v.rope!.posts[k - 1], v.rope!.posts[k], u); off = (back ? -1 : 1) * v.rope!.gap / 2; }
        eu.set(pitch, Math.atan2(q.x - p.x, q.z - p.z) + (back ? Math.PI : 0), 0);
        const nx = -(q.z - p.z) / l, nz = (q.x - p.x) / l;
        m4.compose(v3.set(x + nx * off, y, z + nz * off), q4.setFromEuler(eu), one);
        if (inNear(x, z, 2)) v.near.setMatrixAt(a++, m4); else v.far.setMatrixAt(c++, m4);
      }
      v.near.count = a; v.far.count = c; v.near.visible = a > 0; v.far.visible = c > 0;
      v.near.instanceMatrix.needsUpdate = true; v.far.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    group,
    crops: { mesh: near, list: crops, len: ICO.idx.length }, frosty, setTerrain, rebuild, update,
    setNight(k) { glow.value = k; village.setNight(k); },
    groundY(x, z) {
      const ty = tono.groundY(x, z);
      if (ty !== null) return ty;
      for (const q of dikes) {
        const dx = x - q.x, dz = z - q.z, a = dx * q.ux + dz * q.uz, s = dx * q.nx + dz * q.nz;
        if (a >= 0 && a <= q.L && s >= -0.09 && s < q.r) return q.ya + (q.yb - q.ya) * (a / q.L);
      }
      return null;
    },
  };
}
