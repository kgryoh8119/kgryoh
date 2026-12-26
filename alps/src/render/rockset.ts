// 決まった岩（燕岳のイルカ岩・メガネ岩、谷川岳の天狗の留まり場など。sim/granite.ts の rocksOf）の形：
// 先の細い柱と、横から見た輪郭の板をなめらかにつなぎ、穴をあけた立体の表面を、升目から取り出す（surface nets）。
// 遠くは粗い升、近く（260 m 以内）は細かい升。細かいほうは、1 コマに 1 群れずつ作る
import * as THREE from 'three';
import { rocksOf, finsOf, rockMid, rockXZ, type Fin, type RockSet, type Slab } from '../sim/granite.ts';
import { clamp, smoothstep } from '../sim/noise.ts';
import { heightBase, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { LAYER_FAR, LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 3 次元のなめらかなむら（-1〜1） */
function noise3(x: number, y: number, z: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k;
  const f = (q: number) => q * q * (3 - 2 * q), fu = f(u), fv = f(v), fw = f(w), h = (a: number, b: number, c: number) => hash2(i + a + (k + c) * 57, j + b, seed);
  return 2 * lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), fu), lerp(h(0, 1, 0), h(1, 1, 0), fu), fv), lerp(lerp(h(0, 0, 1), h(1, 0, 1), fu), lerp(h(0, 1, 1), h(1, 1, 1), fu), fv), fw) - 1;
}
/** 角をならした最小・最大 */
const smin = (a: number, b: number, k: number) => { const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

/** 多角形までの距離（内側が負） */
function polyDist(P: [number, number][], x: number, y: number): number {
  let d = Infinity, inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, ay] = P[j], [bx, by] = P[i], ex = bx - ax, ey = by - ay, u = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1);
    d = Math.min(d, Math.hypot(ax + ex * u - x, ay + ey * u - y));
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * ex) inside = !inside;
  }
  return inside ? -d : d;
}

interface Prim { x: number; z: number; y: number; R: number; top: number; f: (x: number, y: number, z: number) => number; cut?: (x: number, y: number, z: number, d: number) => number }
function finPrim(t: Terrain, set: RockSet, q: Fin): Prim {
  const [e, s, a, b, az, h, de = 0, ds = 0, k = 0.38] = q, [x0, z0] = rockXZ(t, set, e, s), w = (az * Math.PI) / 180, sn = Math.sin(w), cs = Math.cos(w), y0 = heightBase(t, x0, z0), m = Math.min(a, b);
  return {
    x: x0, z: z0, y: y0, R: Math.max(a, b) + Math.hypot(de, ds) + 0.6, top: y0 + h, f(x, y, z) {
      const v = y - y0, r = clamp(v / h, -0.6, 1), dx = x - x0 - de * r, dz = z - z0 - ds * r, u = (dx * sn - dz * cs) / a, p = (dx * cs + dz * sn) / b;
      // 丸い岩（k が大きい）はなめらかに、とがった岩は角張った断面で、上ほど急に細く
      const sq = k > 0.5 ? 2 : 3, rho = (Math.abs(u) ** sq + Math.abs(p) ** sq) ** (1 / sq), rad = r < 0 ? 1 - r * 0.25 : 1 - (1 - k) * r ** (k > 0.5 ? 1.6 : 1.05);
      return smax((rho - rad) * m, v - h * (1 - 0.2 * rho), 0.32 * m * Math.min(1, k + 0.2));
    },
  };
}
function slabPrim(t: Terrain, set: RockSet, q: Slab): Prim {
  const [x0, z0] = rockXZ(t, set, q.e, q.s), w = (q.az * Math.PI) / 180, sn = Math.sin(w), cs = Math.cos(w), H = Math.max(...q.line.map((p) => p[1])), U = q.line.map((p) => Math.abs(p[0]));
  const y0 = heightBase(t, x0, z0);
  return {
    x: x0, z: z0, y: y0, R: Math.max(...U) + 0.8, top: y0 + H, f(x, y, z) {
      const dx = x - x0, dz = z - z0, u = dx * sn - dz * cs, p = dx * cs + dz * sn, v = y - y0;
      return smax(polyDist(q.line, u, v), Math.abs(p) - lerp(q.foot, q.top, clamp(v / H, 0, 1) ** 0.8), 0.28);
    },
    // 穴は、ひだを付けたあとであける（ひだでふさがらないように）。ふちは少しゆがませる
    cut: q.holes && ((x, y, z, d) => {
      const u = (x - x0) * sn - (z - z0) * cs, v = y - y0, w1 = 1 + 0.35 * Math.abs((x - x0) * cs + (z - z0) * sn);
      for (const [hu, hv, hw, hh] of q.holes!) d = smax(d, (1 - Math.hypot((u - hu + 0.1 * Math.sin(v * 2.1)) / (hw * w1), (v - hv) / (hh * w1))) * hw, 0.1);
      return d;
    }),
  };
}

const PALE = srgb(188, 184, 173), GREY = srgb(150, 147, 139), LICHEN = srgb(82, 81, 78), SNOW = srgb(236, 240, 248), TONES = { dark: srgb(92, 90, 86), grey: srgb(142, 137, 127), red: srgb(134, 92, 70), pale: srgb(176, 172, 160) };
/** 1 つの群れの形。cell は升の大きさ（m） */
function build(t: Terrain, set: RockSet, seed: number, fine: boolean): THREE.BufferGeometry | null {
  const P = finsOf(t, set).map((f) => finPrim(t, set, f));
  if (set.slab) P.push(slabPrim(t, set, set.slab));
  if (!P.length) return null;
  const x0 = Math.min(...P.map((p) => p.x - p.R)), x1 = Math.max(...P.map((p) => p.x + p.R)), z0 = Math.min(...P.map((p) => p.z - p.R)), z1 = Math.max(...P.map((p) => p.z + p.R)), y0 = Math.min(...P.map((p) => p.y)) - 1.6, y1 = Math.max(...P.map((p) => p.top)) + 0.8;
  const cell = clamp(Math.cbrt(((x1 - x0) * (y1 - y0) * (z1 - z0)) / 110000), set.slab ? 0.19 : 0.25, 0.42) * (fine ? 1 : 2.6);
  const nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1;
  const dist = (x: number, y: number, z: number) => {
    let d = 9;
    for (const p of P) {
      const dx = x - p.x, dz = z - p.z;
      if (dx * dx + dz * dz > (p.R + 1) ** 2) continue;
      d = smin(d, p.f(x, y, z), 0.18);
    }
    if (d > 1.2) return d;
    // 縦のひだと、浅い割れ目、細かいざらつき
    d += 0.24 * noise3(x * 0.95, y * 0.18, z * 0.95, seed + 41);
    // ひだの谷（縦に長い筋）は鋭く切れ込む
    d += 0.3 * smoothstep(0.16, 0, Math.abs(noise3(x * 0.62, y * 0.12, z * 0.62, seed + 43))) - 0.05;
    d += 0.16 * smoothstep(0.08, 0, Math.abs(noise3(x * 0.3, y * 0.75, z * 0.3, seed + 45)));
    if (fine) d += 0.1 * noise3(x * 2.2, y * 1.3, z * 2.2, seed + 47) + 0.04 * noise3(x * 4.6, y * 3.6, z * 4.6, seed + 49);
    for (const p of P) if (p.cut) d = p.cut(x, y, z, d);
    return d;
  };
  const D = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) D[at(i, j, k)] = dist(x0 + i * cell, y0 + j * cell, z0 + k * cell);
  const pos: number[] = [], idx: number[] = [], cellV = new Int32Array(nx * ny * nz).fill(-1);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let n = 0, sx = 0, sy = 0, sz = 0;
    for (let a = 0; a < 3; a++) for (let q = 0; q < 4; q++) {
      const o = [0, 0, 0]; o[(a + 1) % 3] = q & 1; o[(a + 2) % 3] = q >> 1;
      const e = [...o]; e[a] = 1;
      const d0 = D[at(i + o[0], j + o[1], k + o[2])], d1 = D[at(i + e[0], j + e[1], k + e[2])];
      if (d0 < 0 === d1 < 0) continue;
      const u = d0 / (d0 - d1); n++;
      sx += o[0] + (a === 0 ? u : 0); sy += o[1] + (a === 1 ? u : 0); sz += o[2] + (a === 2 ? u : 0);
    }
    if (!n) continue;
    cellV[at(i, j, k)] = pos.length / 3;
    pos.push(x0 + (i + sx / n) * cell, y0 + (j + sy / n) * cell, z0 + (k + sz / n) * cell);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const d0 = D[at(i, j, k)] < 0;
    for (let a = 0; a < 3; a++) {
      const n = [i, j, k]; n[a]++;
      if (d0 === D[at(n[0], n[1], n[2])] < 0) continue;
      const p = (q: number, r: number) => { const o = [i, j, k]; o[(a + 1) % 3] -= q; o[(a + 2) % 3] -= r; return cellV[at(o[0], o[1], o[2])]; };
      const A = p(1, 1), B = p(0, 1), C = p(0, 0), E = p(1, 0);
      if (Math.min(A, B, C, E) < 0) continue;
      if (d0) idx.push(A, B, C, A, C, E); else idx.push(A, C, B, A, E, C);
    }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // 色：日の当たる面は明るい灰白、北側と垂れた面は黒っぽい地衣でまだら
  const nrm = g.attributes.normal, col = new Float32Array(pos.length), c = new THREE.Color(), winter = t.season.id === 'winter', tone = set.tone && TONES[set.tone];
  for (let i = 0; i < nrm.count; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], ny1 = nrm.getY(i), nz1 = nrm.getZ(i);
    const m = 0.5 + 0.5 * noise3(x * 0.8, y * 0.5, z * 0.8, seed + 51), s = 0.5 + 0.5 * noise3(x * 4.5, y * 4.5, z * 4.5, seed + 53);
    c.copy(PALE).lerp(GREY, clamp(0.25 + 0.6 * m - 0.25 * ny1, 0, 1));
    if (tone) c.lerp(tone, 0.7);
    c.lerp(LICHEN, clamp(smoothstep(0.4, 0.72, m * 0.5 + s * 0.4 - nz1 * 0.14 + 0.08 * (1 - ny1)) * 0.8, 0, 0.8)).multiplyScalar(0.84 + 0.3 * s);
    if (winter) c.lerp(SNOW, smoothstep(0.45, 0.8, ny1) * 0.85);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export function createRockSets() {
  const group = new THREE.Group(), mat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'tor', wet: 0.7 });
  type Item = { set: RockSet; k: number; x: number; z: number; far: THREE.Mesh | null; near: THREE.Mesh | null; tried: boolean };
  let items: Item[] = [], key = '';
  const clear = () => { for (const q of items) for (const m of [q.far, q.near]) if (m) { group.remove(m); m.geometry.dispose(); } items = []; };
  const mesh = (g: THREE.BufferGeometry | null, near: boolean) => {
    if (!g) return null;
    const m = new THREE.Mesh(g, mat);
    m.castShadow = near; m.receiveShadow = true; m.visible = false; m.layers.set(LAYER_FAR); m.layers.enable(LAYER_NEAR);
    group.add(m);
    return m;
  };
  return {
    group,
    update(t: Terrain, px: number, pz: number) {
      const sets = rocksOf(t).filter((q) => !q.joint && !q.stack), dist = Math.min(Infinity, ...sets.map((q) => { const [x, z] = rockMid(t, q); return Math.hypot(px - x, pz - z); }));
      const k = dist < 4000 ? `${t.region.id}:${t.season.id}` : '';
      if (k !== key) {
        clear(); key = k;
        if (k) items = sets.map((set, i) => { const [x, z] = rockMid(t, set); return { set, k: i, x, z, far: mesh(build(t, set, i * 7, false), false), near: null, tried: false }; });
      }
      // 近づいた群れを、1 コマに 1 つだけ細かくする
      let budget = 1;
      for (const q of items) {
        const close = Math.hypot(q.x - px, q.z - pz) < 260;
        if (close && !q.tried && budget > 0) { q.near = mesh(build(t, q.set, q.k * 7, true), true); q.tried = true; budget--; }
        if (q.near) q.near.visible = close;
        if (q.far) q.far.visible = !(close && q.near);
      }
    },
  };
}
