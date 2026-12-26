// 花の形（種ごとに、花びらの数・形・色・草丈を変える）。軽くするため、形ごとに InstancedMesh 1 つにまとめる（props.ts）。
// 種の表（色・草丈・大きさ・咲く月・標高・場所）は sim/zukan.ts の SPECIES。
import * as THREE from 'three';
import { FLOWER_SHAPES } from '../sim/zukan.ts';

type Shape = (typeof FLOWER_SHAPES)[number];

/** 花びら 1 枚（中心から外へのひし形。上向きに少し反る） */
function petals(n: number, pos: number[], col: number[], cx = 0, cy = 0, cz = 0, r = 1, tilt = 0.25) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    const px = -dz * 0.42 * r, pz = dx * 0.42 * r;
    const mx = cx + dx * 0.55 * r, mz = cz + dz * 0.55 * r, my = cy + tilt * 0.55 * r;
    const tx = cx + dx * r, tz = cz + dz * r, ty = cy + tilt * r;
    pos.push(cx, cy, cz, mx + px, my, mz + pz, tx, ty, tz, cx, cy, cz, tx, ty, tz, mx - px, my, mz - pz);
    for (let i = 0; i < 6; i++) col.push(1, 1, 1);
  }
  // 花の中心（やや黄みの小さな三角）
  const c = 0.16 * r;
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2, b = ((k + 1) / 3) * Math.PI * 2;
    pos.push(cx, cy + 0.08 * r, cz, cx + Math.cos(a) * c, cy + 0.05 * r, cz + Math.sin(a) * c, cx + Math.cos(b) * c, cy + 0.05 * r, cz + Math.sin(b) * c);
    for (let i = 0; i < 3; i++) col.push(0.95, 0.85, 0.45);
  }
}

function build(shape: Shape): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [];
  if (shape === 'star5') petals(5, pos, col);
  else if (shape === 'star6') petals(6, pos, col);
  else if (shape === 'cluster') {
    // 小さな花が 3 つ寄り集まる
    petals(5, pos, col, 0, 0, 0, 0.62);
    petals(5, pos, col, 0.8, -0.15, 0.2, 0.55);
    petals(5, pos, col, -0.35, -0.3, -0.7, 0.55);
  } else if (shape === 'stalk') {
    // 細い穂：茎と、下から上へ細くなる小さな花の列（y 0〜1、横の 1 は穂の太さ）
    const tri = (a: number[], b: number[], c: number[], k: number[]) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) col.push(...k); };
    for (let k = 0; k < 3; k++) { const a0 = k * 2.094, a1 = a0 + 2.094, r = 0.1; tri([Math.cos(a0) * r, 0, Math.sin(a0) * r], [0, 0.6, 0], [Math.cos(a1) * r, 0, Math.sin(a1) * r], [0.36, 0.44, 0.26]); }
    for (let k = 0; k < 7; k++) { const y = 0.48 + k * 0.075, r = 0.9 * (1 - k * 0.1); for (let j = 0; j < 4; j++) { const a = k * 0.8 + j * 1.571, d = 0.85 + 0.15 * (j % 2); tri([Math.cos(a - 0.6) * r, y, Math.sin(a - 0.6) * r], [0, y + 0.11, 0], [Math.cos(a + 0.6) * r, y, Math.sin(a + 0.6) * r], [d, d, d]); } }
  } else if (shape === 'bush' || shape === 'stem') {
    // 花の木（高さ 1・半径 0.5）：stem は根もとから分かれる幹と枝、bush は枝先に集まる花（小さな面の集まり。明るさは上と外ほど明るい）
    const tri = (p: number[][], c: number[]) => { for (const q of p) { pos.push(...q); col.push(...c); } };
    const rnd = (i: number) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
    const tops: number[][] = [];
    for (let k = 0; k < 13; k++) { const a = k * 2.4, r = k < 2 ? 0.08 * k : 0.13 + 0.25 * rnd(k); tops.push([Math.cos(a) * r, 0.56 + 0.3 * rnd(k + 20) * (1 - r * 1.3), Math.sin(a) * r]); }
    if (shape === 'stem') {
      const limb = (a: number[], b: number[], ra: number, rb: number, k: number) => { for (let q = 0; q < 4; q++) { const u = q * 1.571, v = u + 1.571, A = (w: number) => [a[0] + Math.cos(w) * ra, a[1], a[2] + Math.sin(w) * ra], B = (w: number) => [b[0] + Math.cos(w) * rb, b[1], b[2] + Math.sin(w) * rb], d = k * (0.8 + 0.2 * (q % 2)), c = [d, d, d]; tri([A(u), B(u), A(v)], c); tri([A(v), B(u), B(v)], c); } };
      const forks = [0, 1, 2, 3].map((k) => { const a = k * 1.7 + 0.4; return [Math.cos(a) * 0.09, 0.32 + 0.08 * rnd(k + 60), Math.sin(a) * 0.09]; });
      forks.forEach((f, k) => limb([f[0] * 0.15, 0, f[2] * 0.15], f, 0.017, 0.012, k % 2 ? 0.9 : 1));
      tops.forEach((t, k) => limb(forks[k % 4], [t[0] * 1.05, t[1] + 0.03, t[2] * 1.05], 0.01, 0.003, 0.9));
    } else for (const [i, t] of tops.entries()) for (let k = 0; k < 46; k++) {
      // 枝先のまわりに、向きのちがう小さな花の面
      const n = i * 60 + k, a = rnd(n) * 6.283, e = Math.asin(2 * rnd(n + 700) - 1), R = 0.135 * Math.cbrt(0.25 + 0.75 * rnd(n + 1400));
      const c = [t[0] + Math.cos(a) * Math.cos(e) * R * 1.15, t[1] + Math.sin(e) * R * 0.75, t[2] + Math.sin(a) * Math.cos(e) * R * 1.15], s = 0.018 + 0.013 * rnd(n + 2100), y = rnd(n + 2800) * 6.283, l = (rnd(n + 3500) - 0.5) * 1.8;
      const u = [Math.cos(y) * s, 0, Math.sin(y) * s], v = [-Math.sin(y) * Math.sin(l) * s, Math.cos(l) * s, Math.cos(y) * Math.sin(l) * s];
      const d = Math.min(1, 0.62 + 0.3 * (0.5 + 0.5 * Math.sin(e)) + 0.12 * rnd(n + 4200)), q = [d, d, d], P = (g: number, h: number) => [c[0] + u[0] * g + v[0] * h, c[1] + u[1] * g + v[1] * h, c[2] + u[2] * g + v[2] * h];
      // 五角に近い花の形
      tri([P(-1, 0.1), P(0, 1), P(1, 0.1)], q); tri([P(-1, 0.1), P(1, 0.1), P(0, -0.9)], [d * 0.93, d * 0.93, d * 0.93]);
    }
  } else if (shape === 'fluff') {
    // チングルマの綿毛：細い毛が放射状に広がる
    for (let k = 0; k < 14; k++) { const a = k * 2.4, e = 0.1 + 0.95 * (k / 14), c = Math.cos(a) * Math.cos(e), s = Math.sin(a) * Math.cos(e), y = Math.sin(e), w = 0.11; pos.push(0, 0, 0, c - s * w, y, s + c * w, c + s * w, y, s - c * w); for (let i = 0; i < 3; i++) { const v = i ? 1 : 0.62; col.push(v, v, v); } }
  } else if (shape === 'leaf') {
    // 葉の株：根もとから広がる葉（高さと半径 1）
    for (let k = 0; k < 7; k++) { const a = k * 2.4, r = 0.75 + 0.25 * ((k * 5) % 7) / 7, c = Math.cos(a), s = Math.sin(a), y = 0.45 + 0.4 * (k % 3) / 2, w = 0.34, d = k % 2 ? 0.8 : 1; pos.push(0, 0, 0, c * r * 0.6 - s * w, y, s * r * 0.6 + c * w, c * r, y * 0.8, s * r, 0, 0, 0, c * r, y * 0.8, s * r, c * r * 0.6 + s * w, y, s * r * 0.6 - c * w); for (let i = 0; i < 6; i++) col.push(d, d, d); }
  } else if (shape === 'bell') {
    // うつむく釣り鐘：上がすぼまり、下が開く 6 角の筒
    const n = 6;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
      const t = 0.35, b = 1;
      const A = [Math.cos(a0) * t, 1.3, Math.sin(a0) * t], B = [Math.cos(a1) * t, 1.3, Math.sin(a1) * t];
      const C = [Math.cos(a0) * b, 0, Math.sin(a0) * b], D = [Math.cos(a1) * b, 0, Math.sin(a1) * b];
      pos.push(...A, ...C, ...B, ...B, ...C, ...D);
      for (let i = 0; i < 6; i++) col.push(i < 3 ? 1 : 0.85, i < 3 ? 1 : 0.85, i < 3 ? 1 : 0.85);
    }
  } else {
    // コバイケイソウ：茎のまわりの大きな葉と、下で枝分かれする白い穂（y 0〜1、横の 1 は穂の太さ）
    const tri = (p: number[][], c: number[]) => { for (const q of p) { pos.push(...q); col.push(...c); } };
    const GREEN = [0.3, 0.46, 0.2], DARK = [0.23, 0.37, 0.16];
    for (let k = 0; k < 7; k++) {
      const a = k * 2.4, y = 0.04 + k * 0.055, r = 3.6 - k * 0.28, c = Math.cos(a), s = Math.sin(a), m = r * 0.5, w = 1.05 - k * 0.06;
      const L = [c * m - s * w, y + 0.13, s * m + c * w], R = [c * m + s * w, y + 0.13, s * m - c * w], T = [c * r, y + 0.1, s * r], O = [0, y, 0];
      tri([O, L, T], GREEN); tri([O, T, R], DARK);
    }
    const cone = (x: number, y: number, z: number, r: number, tx: number, ty: number, tz: number, n: number) => {
      for (let k = 0; k < n; k++) {
        const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2, d = 0.82 + 0.18 * (k % 2);
        tri([[x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], [tx, ty, tz], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r]], [d, d, d]);
      }
    };
    for (let k = 0; k < 3; k++) { // 茎
      const a0 = (k / 3) * Math.PI * 2, a1 = ((k + 1) / 3) * Math.PI * 2, r = 0.2, p = [Math.cos(a0) * r, 0, Math.sin(a0) * r], q = [Math.cos(a1) * r, 0, Math.sin(a1) * r];
      tri([p, [p[0], 0.6, p[2]], q], GREEN); tri([q, [p[0], 0.6, p[2]], [q[0], 0.6, q[2]]], GREEN);
    }
    cone(0, 0.58, 0, 0.62, 0, 1, 0, 6);
    for (let k = 0; k < 6; k++) { const a = k * 2.4 + 0.5, y = 0.55 + k * 0.035, c = Math.cos(a), s = Math.sin(a); cone(c * 0.35, y, s * 0.35, 0.36, c * (1.75 - k * 0.14), y + 0.13, s * (1.75 - k * 0.14), 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  // 花の塊と葉の株は、面ごとではなく、全体の丸みで明るさを決める
  if (shape === 'bush' || shape === 'leaf' || shape === 'stalk') { const n = g.attributes.normal, v = new THREE.Vector3(); for (let i = 0; i < n.count; i++) { v.set(pos[i * 3], shape === 'bush' ? (pos[i * 3 + 1] - 0.45) * 1.3 + 0.12 : shape === 'stalk' ? 0.9 : 1.2, pos[i * 3 + 2]).normalize(); n.setXYZ(i, v.x, v.y, v.z); } }
  return g;
}

/** 1 度に描く数の上限（FLOWER_SHAPES の順）。ニリンソウの群れ（star5）と葉の株は多い */
export const FLOWER_CAP = FLOWER_SHAPES.map((s) => (s === 'star5' || s === 'leaf' ? 7000 : s === 'bush' || s === 'stem' ? 160 : 2500));
/** 花の形（FLOWER_SHAPES の順） */
export const flowerGeos = (): THREE.BufferGeometry[] => FLOWER_SHAPES.map(build);

/** 低い木の枝先（はじめの 15 は上、あとの 8 は横に低く出る枝） */
const TIPS: number[][] = Array.from({ length: 23 }, (_, k) => { const s = Math.sin(k * 127.1 + 4.3) * 43758.5453, h = s - Math.floor(s), a = k * 2.4; if (k < 15) { const r = 0.4 * Math.sqrt((k + 0.4) / 15); return [Math.cos(a) * r, 0.5 - 0.75 * r * r - 0.1 * h, Math.sin(a) * r]; } return [Math.cos(k * 0.785) * 0.32, 0.19 + 0.1 * h, Math.sin(k * 0.785) * 0.32]; });
/** 近くで見る低い落葉樹（ナナカマドなど）：葉の面の集まりと、中の暗い塊（半径 0.5、高さ 0〜0.62）。bare は枝だけ、far は遠くの株用（枝の面を減らし、そのぶん太くする） */
export function thicketGeo(bare = false, far = false): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], nor: number[] = [], h = (a: number) => { const s = Math.sin(a * 127.1 + 4.3) * 43758.5453; return s - Math.floor(s); };
  const put = (p: number[][], d: number, n?: number[]) => { const q = n ?? new THREE.Vector3().crossVectors(new THREE.Vector3(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]), new THREE.Vector3(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2])).normalize().toArray(); for (const v of p) { pos.push(...v); col.push(d, d, d); nor.push(...q); } };
  const tips = bare ? TIPS.slice(0, 15) : TIPS;
  for (const [k, t] of tips.entries()) {
    const b = [t[0] * 0.25, 0, t[2] * 0.25], w = bare ? 0.009 : 0.006;
    for (let q = 0; q < (far ? 2 : 3); q++) { const u = q * 2.094, v = u + 2.094; put([[b[0] + Math.cos(u) * w, 0, b[2] + Math.sin(u) * w], [t[0], t[1], t[2]], [b[0] + Math.cos(v) * w, 0, b[2] + Math.sin(v) * w]], bare ? 0.9 : 0.34); }
    if (bare && far) for (let q = 0; q < 3; q++) { const u = h(k * 9 + q) * 6.28, m = 0.45 + 0.5 * h(k * 9 + q + 50), p = [b[0] + (t[0] - b[0]) * m, t[1] * m, b[2] + (t[2] - b[2]) * m]; put([[p[0] - 0.007, p[1], p[2]], [p[0] + Math.cos(u) * 0.09, p[1] + 0.1, p[2] + Math.sin(u) * 0.09], [p[0] + 0.007, p[1] + 0.006, p[2]]], 0.85); }
    else if (bare) for (let q = 0; q < 5; q++) { const u = h(k * 9 + q) * 6.28, m = 0.45 + 0.5 * h(k * 9 + q + 50), p = [b[0] + (t[0] - b[0]) * m, t[1] * m, b[2] + (t[2] - b[2]) * m], e = [p[0] + Math.cos(u) * 0.09, p[1] + 0.1, p[2] + Math.sin(u) * 0.09]; put([[p[0] - 0.004, p[1], p[2]], e, [p[0] + 0.004, p[1] + 0.004, p[2]]], 0.85); put([[p[0] + 0.004, p[1], p[2]], e, [p[0] - 0.004, p[1] + 0.004, p[2]]], 0.75); }
  }
  if (!bare) {
    const core = new THREE.IcosahedronGeometry(1, 1).toNonIndexed(), c = core.attributes.position;
    for (let i = 0; i < c.count; i += 3) put([0, 1, 2].map((e) => [c.getX(i + e) * 0.3, 0.17 + c.getY(i + e) * 0.17, c.getZ(i + e) * 0.3]), 0.2);
    core.dispose();
    for (const [k, t] of tips.entries()) for (let j = 0; j < 20; j++) {
      const n = k * 20 + j, a = h(n) * 6.283, e = Math.asin(2 * h(n + 400) - 1), R = 0.15 * Math.cbrt(0.3 + 0.7 * h(n + 800)), s = 0.013 + 0.011 * h(n + 1200), y = h(n + 1600) * 6.283, l = 0.3 + 1.1 * h(n + 2000);
      const o = [t[0] + Math.cos(a) * Math.cos(e) * R, Math.max(0.02, t[1] + Math.sin(e) * R * 0.8), t[2] + Math.sin(a) * Math.cos(e) * R], u = [Math.cos(y) * s, 0, Math.sin(y) * s], v = [-Math.sin(y) * Math.cos(l) * s * 1.7, Math.sin(l) * s * 1.2, Math.cos(y) * Math.cos(l) * s * 1.7];
      const N = new THREE.Vector3(o[0], (o[1] - 0.1) * 1.4 + 0.1, o[2]).normalize().toArray(), d = 0.6 + 0.45 * Math.min(1, o[1] / 0.55) * (0.7 + 0.3 * h(n + 2400)), P = (g: number, m: number) => [o[0] + u[0] * g + v[0] * m, o[1] + v[1] * m, o[2] + u[2] * g + v[2] * m];
      put([P(0, -1), P(1, 0), P(0, 1)], d, N); put([P(0, -1), P(0, 1), P(-1, 0)], d * 0.92, N);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** ハイマツの枝先：丸い株（半径 0.5、高さ 1）の面から、上と少し外へ立つ、とがった束。根もとは暗く、先は明るい */
export function pineGeo(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], nor: number[] = [], h = (a: number) => { const s = Math.sin(a * 91.3 + 2.1) * 43758.5453; return s - Math.floor(s); }, n = 84;
  for (let k = 0; k < n; k++) {
    const a = k * 2.39996, r = 0.47 * Math.sqrt((k + 0.5) / n), up = Math.sqrt(Math.max(0, 1 - (r / 0.5) ** 2)), x = Math.cos(a) * r, z = Math.sin(a) * r, y = Math.max(0.03, up - 0.1), L = 0.15 + 0.15 * h(k), lean = 0.09 * r / 0.47 + 0.03, w = 0.017 + 0.009 * h(k + 60);
    const tip = [x + Math.cos(a) * lean + 0.05 * (h(k + 7) - 0.5), y + L, z + Math.sin(a) * lean + 0.05 * (h(k + 9) - 0.5)], ring = (i: number, m: number, s: number) => { const e = (i / 3) * 6.2832 + h(k + 20) * 3; return [x + (tip[0] - x) * m + Math.cos(e) * w * s, y + L * m, z + (tip[2] - z) * m + Math.sin(e) * w * s]; };
    for (let i = 0; i < 3; i++) {
      // 中ほどがいちばん太い、筆のような形
      for (const [p, d] of [[[ring(i, 0, 0.5), ring(i, 0.45, 1), ring(i + 1, 0.45, 1)], [0.42, 0.86, 0.86]], [[ring(i, 0.45, 1), tip, ring(i + 1, 0.45, 1)], [0.86, 1.4, 0.86]]] as [number[][], number[]][]) p.forEach((v, q) => {
        const e = ((i + 0.5) / 3) * 6.2832 + h(k + 20) * 3, N = [Math.cos(e) * 0.6, 0.8, Math.sin(e) * 0.6]; pos.push(...v); nor.push(...N); col.push(d[q], d[q], d[q] * 0.96);
      });
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** ナナカマドの実の房：低い木（thicketGeo）の外側の上半分に、小さな粒の集まり。粒は実物より少し大きめ */
export function berryGeo(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], h = (a: number, b: number) => { const s = Math.sin(a * 91.7 + b * 37.3) * 43758.5453; return s - Math.floor(s); };
  const F = [[0, 2, 1], [2, 3, 1], [3, 4, 1], [4, 0, 1], [2, 0, 5], [3, 2, 5], [4, 3, 5], [0, 4, 5]];
  for (let k = 0; k < 12; k++) {
    const [cx, cy, cz] = TIPS[k + 3];
    for (let j = 0; j < 9; j++) {
      const x = cx + (h(k, j + 10) - 0.5) * 0.07, y = cy - 0.035 * h(k, j + 30) + 0.01, z = cz + (h(k, j + 50) - 0.5) * 0.07, r = 0.007, d = 0.75 + 0.25 * h(j, k);
      const T = [[r, 0, 0], [0, r * 1.7, 0], [0, 0, r], [-r, 0, 0], [0, 0, -r], [0, -r * 1.7, 0]];
      for (const f of F) for (const v of f) { pos.push(x + T[v][0], y + T[v][1], z + T[v][2]); col.push(d, d, d); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  return g;
}
