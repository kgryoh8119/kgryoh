// 滝の描画：白い水の帯（流れる筋の模様）、しぶき、滝つぼ、両わきのぬれた岩。場所と幅は sim/falls.ts
import * as THREE from 'three';
import { fallsOf } from '../sim/falls.ts';
import { trailDistAt, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { baseTemp, dayOfYear } from '../sim/season.ts';
import { fallIce, flowNow } from '../sim/water.ts';
import { patchMaterial } from './shared.ts';
import type { GeoBuf } from './structs.ts';

type V3 = [number, number, number];
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const WET = C(78, 80, 78), ROCK = C(122, 116, 106), ROCK_LOW = C(96, 96, 84), MOSS = C(66, 84, 44), SNOW = C(232, 238, 246), ICE = C(206, 222, 232);
/** 大雨のあとの、水の茶色 0〜1 */
const uMud = { value: 0 };
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const FACES = [[0, 2, 6, 4], [1, 5, 7, 3], [0, 4, 5, 1], [2, 3, 7, 6], [0, 1, 3, 2], [4, 6, 7, 5]];

/** 角のくずれた岩の塊。a・u・s は長さ・高さ・幅の向き */
function crag(g: GeoBuf, o: V3, a: V3, u: V3, s: V3, h: V3, col: THREE.Color, seed: number) {
  const b = g.pos.length / 3;
  for (let i = 0; i < 8; i++) {
    const j = (k: number) => 0.72 + 0.42 * hash2(seed, i, k), sl = (i & 1 ? 1 : -1) * h[0] * j(1), sh = (i & 2 ? 1 : -1) * h[1] * j(2), sw = (i & 4 ? 1 : -1) * h[2] * j(3), k = (0.86 + 0.24 * hash2(seed, i, 4)) * (i & 2 ? 1 : 0.8);
    g.pos.push(o[0] + a[0] * sl + u[0] * sh + s[0] * sw, o[1] + a[1] * sl + u[1] * sh + s[1] * sw, o[2] + a[2] * sl + u[2] * sh + s[2] * sw);
    g.col.push(col.r * k, col.g * k, col.b * k);
  }
  for (const [p, q, r, t] of FACES) g.idx.push(b + p, b + r, b + q, b + p, b + t, b + r);
}

/** 岩の面：格子の点を、ブロックごとに違う出っぱり方で面から浮かせる（つながった崖の岩肌） */
function skin(g: GeoBuf, rows: number, cols: number, at: (r: number, c: number) => { p: V3; col: THREE.Color } | null, flip = false) {
  const id = new Int32Array(rows * cols).fill(-1);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const q = at(r, c); if (!q) continue; id[r * cols + c] = g.pos.length / 3; g.pos.push(...q.p); g.col.push(q.col.r, q.col.g, q.col.b); }
  for (let r = 1; r < rows; r++) for (let c = 1; c < cols; c++) {
    const a = id[(r - 1) * cols + c - 1], b = id[(r - 1) * cols + c], d = id[r * cols + c - 1], e = id[r * cols + c];
    if (a < 0 || b < 0 || d < 0 || e < 0) continue;
    const q = (r + c) % 2 ? [a, b, d, b, e, d] : [a, b, e, a, e, d];
    g.idx.push(...(flip ? q.reverse() : q));
  }
}
/** 出っぱり（0〜1）：段になった岩。u は横（m）、v は落ちる向き（m） */
function ledge(u: number, v: number, seed: number) {
  const row = Math.floor(v / 1.15 + 0.35 * Math.sin(u * 0.9 + seed)), w = 1.1 + 0.9 * hash2(row, seed, 95), cell = Math.floor(u / w + hash2(row, seed, 96) * 3);
  return 0.62 * hash2(row, cell, 97 + seed) + 0.38 * hash2(Math.floor(v / 2.9), Math.floor(u / 2.6), 98 + seed);
}

export function fallMaterial() {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uMud = uMud;
    // vF：帯の横（-1〜1）、流れに沿った長さ（m）、白さ、速さ（m/秒。負ならしぶきで、長さの代わりに高さ 0〜1）
    sh.vertexShader = sh.vertexShader.replace('#include <common>', 'attribute vec4 aFall; varying vec4 vF;\n#include <common>').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = aFall;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', 'uniform float uTime, uMud; varying vec4 vF;\n#include <common>').replace('#include <color_fragment>', `#include <color_fragment>
{
  float x = abs(vF.x);
  if (vF.w < 0.0) {
    float n = vnoise(vec2(vF.x * 3.0 + vF.z * 7.0, vF.y * 2.5 - uTime * 1.4)) * 0.6 + vnoise(vec2(vF.x * 9.0, vF.y * 6.0 - uTime * 2.2)) * 0.4;
    diffuseColor.rgb = vec3(0.90, 0.95, 0.97);
    diffuseColor.a = 0.62 * (1.0 - vF.y) * smoothstep(1.0, 0.2, x) * smoothstep(0.2, 0.75, n + 0.25 * (1.0 - vF.y));
  } else {
    float s = 0.55 * vnoise(vec2(vF.x * 3.2, vF.y * 0.7 - uTime * vF.w * 0.7)) + 0.45 * vnoise(vec2(vF.x * 9.0 + 3.1, vF.y * 1.9 - uTime * vF.w * 1.9));
    float w = smoothstep(0.62, 0.18, s + 0.42 - vF.z);
    diffuseColor.rgb = mix(mix(vec3(0.15, 0.24, 0.24), vec3(0.21, 0.15, 0.08), uMud), mix(vec3(0.88, 0.94, 0.96), vec3(0.62, 0.52, 0.38), uMud), w);
    diffuseColor.a = smoothstep(1.0, 0.55 + 0.4 * s, x) * mix(0.72, 0.96, w);
  }
}`);
  };
  return patchMaterial(mat, { key: 'fall', fresh: 'off' });
}

/** 近くの滝の形を作る。岩は g へ、水は返す形へ */
export function buildFalls(g: GeoBuf, t: Terrain, px: number, pz: number, R: number, inNear: (x: number, z: number, m?: number) => boolean, surf: (x: number, z: number) => number): THREE.BufferGeometry {
  const pos: number[] = [], af: number[] = [], idx: number[] = [], doy = dayOfYear(t.season.month, t.season.day);
  // 冬：両わきから氷が付き、北アルプスの真冬は全部凍る。水の量で太さを変える
  let frozen = 1, ice = 0;
  const fat = Math.min(1.3, Math.max(0.6, Math.sqrt(flowNow(t.water))));
  uMud.value = 0.6 * t.water.rain;
  /** 氷の白さ 0〜1：水のふちから oo m、広がり reach m */
  const icy = (oo: number, reach: number, r: number) => (ice <= 0 ? 0 : Math.min(1, ice * 1.6) * Math.min(1, Math.max(0, (reach * ice * (0.6 + 0.8 * r) - oo) / 0.4)));
  const col = new THREE.Color(), dry = t.region.id === 'takao' ? ROCK_LOW : ROCK;
  /** 冬の北アルプス：棚になった所に雪が乗る */
  const snowy = (c: THREE.Color, k: number) => (frozen ? c : c.lerp(SNOW, Math.min(0.95, Math.max(0, k))));
  const put = (p: V3, x: number, y: number, w: number, s: number) => { pos.push(...p); af.push(x, y, w, s); };
  const strip = (rows: V3[][], v: number[], w: number[], s: number[]) => rows.forEach((r, i) => {
    const b = pos.length / 3, n = r.length;
    r.forEach((p, k) => put(p, (k / (n - 1)) * 2 - 1, v[i], w[i], s[i]));
    if (i) for (let k = 0; k + 1 < n; k++) idx.push(b - n + k, b - n + k + 1, b + k, b - n + k + 1, b + k + 1, b + k);
  });
  /** しぶき：足もとから立つ、向きの違う 3 枚 */
  const mist = (x: number, y: number, z: number, r: number, h: number, seed: number) => {
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI) / 3 + seed, c = Math.cos(a) * r, q = Math.sin(a) * r, b = pos.length / 3;
      for (const [u, v] of [[-1, 0], [1, 0], [-1.15, 1], [1.15, 1]]) put([x + c * u, y + h * v, z + q * u], Math.sign(u), v, k * 0.3, -1);
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  };
  fallsOf(t).forEach((f, fi) => {
    if (Math.hypot(f.pool.x - px, f.pool.z - pz) > R || !inNear(f.pool.x, f.pool.z, 4) || !f.pts.every((p) => inNear(p.x, p.z, 2))) return;
    const H = (k: number, j: number) => hash2(k * 7 + fi, j, 91), clear = (x: number, z: number, r: number) => trailDistAt(t, x, z) > r + 0.9;
    const py = surf(f.pool.x, f.pool.z) + 0.1;
    ice = fallIce(t.region.id, doy, baseTemp(doy, 14, py)); frozen = t.region.id === 'alps' && t.season.id === 'winter' && ice > 0.9 ? 0 : 1;
    const slim = frozen ? fat * (1 - 0.55 * ice) : 1;
    if (f.spout) {
      const [a, b] = f.pts, dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), d: V3 = [dx / L, 0, dz / L], s: V3 = [-d[2], 0, d[0]], n = 16;
      const at = (u: number, o: number, q: number): V3 => [a.x + dx * u + s[0] * o + d[0] * q, py + f.spout! * (1 - u * u), a.z + dz * u + s[2] * o + d[2] * q];
      const S = Array.from({ length: n + 1 }, (_, i) => i / n), W = (u: number) => ((f.w[0] + (f.w[1] - f.w[0]) * u) / 2) * slim, v = S.map((u) => u * u * f.spout!), w = S.map((u) => 0.75 + 0.3 * u), sp = S.map((u) => (1.5 + 5 * u) * frozen);
      strip(S.map((u) => [at(u, -W(u), 0), at(u, 0, 0.05), at(u, W(u), 0)]), v, w, sp);
      strip(S.map((u) => [at(u, 0, -W(u) * 0.8), at(u, 0, W(u) * 0.8)]), v, w, sp);
      mist(f.pool.x, py, f.pool.z, 0.7, 0.8, 0.3);
      // 崖：水の口のまわりがいちばん高く、わきは手前へまわり込んで低くなる
      const top = f.spout + 1.3, rows = Math.round(top / 0.5) + 3, cols = 21;
      skin(g, rows, cols, (r, c) => {
        const o = (c - (cols - 1) / 2) * 0.55, e = Math.abs(o), cap = r - (rows - 3), lim = top * (1 - 0.05 * Math.max(0, e - 1) ** 1.5), h = Math.min(lim, r * 0.5) - (cap > 0 ? 0.12 * cap : 0);
        // 水の口は少しへこませる
        const k = ledge(o, h, fi), notch = e < 0.5 && h > f.spout! - 0.3 ? 1 : 0, y = Math.min(h, notch ? f.spout! - 0.12 : h);
        const q = 0.6 - 0.2 * h + (e < 0.8 ? 0.2 : 0.8) * k - (e < 0.6 ? 0.25 : 0) + 0.24 * Math.max(0, e - 2.2) ** 1.5 - (cap > 0 ? cap * 1.1 : 0) + 0.2 * (H(r, c) - 0.5);
        const ox = o + 0.22 * (H(r, c + 30) - 0.5), x = a.x + d[0] * q + s[0] * ox, z = a.z + d[2] * q + s[2] * ox;
        if (!clear(x, z, 0.3)) return null;
        return { p: [x, py - 0.25 + y + 0.18 * (H(r, c + 60) - 0.5), z], col: new THREE.Color().copy(WET).lerp(dry, Math.min(0.8, Math.max(0, e - 0.7) / 3.5)).lerp(MOSS, e > 0.6 ? Math.max(0, H(r, c + 90) - 0.35) * 0.95 : 0).multiplyScalar(0.85 + 0.5 * k).lerp(ICE, icy(e - 0.5, 1.6, H(r, c + 95))) };
      }, true);
    } else {
      // 地面に沿って、0.6 m ごとに
      const P: { x: number; z: number; y: number; dx: number; dz: number; f: number }[] = [];
      let len = 0;
      const seg = f.pts.map((p, i) => (i ? (len += Math.hypot(p.x - f.pts[i - 1].x, p.z - f.pts[i - 1].z)) : 0));
      for (let i = 1; i < f.pts.length; i++) {
        const a = f.pts[i - 1], b = f.pts[i], l = seg[i] - seg[i - 1], m = Math.max(1, Math.round(l / 0.6));
        for (let k = i > 1 ? 1 : 0; k <= m; k++) { const u = k / m, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u; P.push({ x, z, y: surf(x, z), dx: (b.x - a.x) / l, dz: (b.z - a.z) / l, f: (seg[i - 1] + l * u) / len }); }
      }
      // 向きと高さをならす。水は上らない
      const q = P.map((p, i) => { let a = 0, b = 0, y = 0, c = 0; for (let k = -2; k <= 2; k++) { const o = P[i + k]; if (o) { a += o.dx; b += o.dz; y += o.y; c++; } } const l = Math.hypot(a, b) || 1; return { ...p, dx: a / l, dz: b / l, y: Math.max(p.y, y / c) }; });
      for (let i = 1; i < q.length; i++) q[i].y = Math.min(q[i].y, Math.max(q[i - 1].y + 0.02, P[i].y));
      const rows: V3[][] = [], v: number[] = [], wh: number[] = [], sp: number[] = [];
      const bed: { x: number; z: number; y: number; sx: number; sz: number; w: number; N: V3; run: number; k: number }[] = [];
      let run = 0;
      q.forEach((p, i) => {
        const a = q[Math.max(0, i - 2)], b = q[Math.min(q.length - 1, i + 2)], hl = Math.hypot(b.x - a.x, b.z - a.z) || 1, sl = Math.max(0, (a.y - b.y) / hl), nl = Math.hypot(1, sl);
        // 崖では、水は岩の面から少し離れて落ちる
        const off = 0.14 + 0.2 * Math.min(1, sl / 2.5), nx = (p.dx * sl) / nl, nz = (p.dz * sl) / nl, ny = 1 / nl;
        const w = ((f.w[0] + (f.w[1] - f.w[0]) * p.f) / 2) * (0.85 + 0.3 * hash2(Math.round(run / 1.7), fi, 93)) * slim, sx = -p.dz, sz = p.dx, white = Math.min(1, Math.max(0, (sl - 0.18) / 0.75));
        const cx = p.x + nx * off, cz = p.z + nz * off, cy = p.y + ny * off;
        rows.push([-1, -0.4, 0.4, 1].map((k): V3 => [cx + sx * w * k, Math.max(cy - (Math.abs(k) === 1 ? 0.06 : 0), Math.min(cy + 0.12, surf(cx + sx * w * k, cz + sz * w * k) + 0.05)), cz + sz * w * k]));
        v.push(run); wh.push(frozen ? 0.25 + 0.75 * white : 0.92); sp.push((0.8 + 3.8 * white) * frozen);
        if (i + 1 < q.length) run += Math.hypot(q[i + 1].x - p.x, q[i + 1].y - p.y, q[i + 1].z - p.z);
        const T: V3 = norm([p.dx, -sl, p.dz]), N: V3 = [nx, ny, nz];
        bed.push({ x: p.x, z: p.z, y: p.y, sx, sz, w, N, run, k: Math.min(1, Math.max(0, (sl - 0.35) / 0.7)) });
        // ゆるい所のふちの石
        if (sl < 0.7 && i % 2 === 0) for (const sd of [-1, 1]) {
          const h = (j: number) => H(i * 5, j + (sd > 0 ? 50 : 0)), o = w + 0.15 + 0.7 * h(2), x = p.x + sx * o * sd, z = p.z + sz * o * sd, r = 0.22 + 0.42 * h(4) * h(4);
          if (h(1) > 0.72 || !clear(x, z, r)) continue;
          snowy(col.copy(WET).lerp(dry, 0.2 + 0.6 * h(5)).multiplyScalar(0.8 + 0.3 * h(6)), 0.8);
          const a0 = h(7) * 6.3, A: V3 = [Math.cos(a0), 0, Math.sin(a0)];
          crag(g, [x, surf(x, z) + r * 0.12, z], A, [0, 1, 0], [-A[2], 0, A[0]], [r * (1 + 0.5 * h(8)), r * 0.62, r], col, i * 13 + sd + fi);
        }
        // 溝の中の岩：水がまわり込む
        if (f.steps && sl > 0.5 && i % 6 === 3) { const h = H(i, 31), o = (h - 0.5) * w * 1.6; col.copy(WET).lerp(dry, 0.45).multiplyScalar(0.85 + 0.25 * h); crag(g, [p.x + sx * o + nx * 0.2, p.y + ny * 0.2, p.z + sz * o + nz * 0.2], T, N, norm(cross(T, N)), [0.6 + 0.3 * h, 0.42, 0.5], col, i + 7); }
      });
      strip(rows, v, wh, sp);
      // 崖の岩肌：水の下のぬれた面から、両わきへ（急な所ほど広く、外へ行くほど地面の下へ消える）
      const side = 9, cols = side * 2 + 3, pitch = 0.72 * Math.min(1.6, Math.max(1, (q[0].y - py) / 18));
      skin(g, bed.length, cols, (r, c) => {
        const p = bed[r], m = c - side - 1, sd = Math.sign(m), j = Math.abs(m);
        // 急な所の手前で終わらせる
        let k = p.k; for (let q = 1; q <= 2; q++) k = Math.max(k, 0.75 * (bed[r + q]?.k ?? 0), 0.6 * (bed[r - q]?.k ?? 0));
        if (k < 0.05) return null;
        const o = sd * (j ? p.w * 0.9 + (j - 1) * pitch : 0) + (j > 1 ? 0.4 * pitch * (H(r, c) - 0.5) : 0), x = p.x + p.sx * o, z = p.z + p.sz * o, lim = (1.4 + 4.8 * k) * (pitch / 0.72), oo = Math.abs(o) - p.w;
        if (j > 1 && !clear(x, z, 0.4)) return null;
        const b = ledge(o, p.run, fi), iq = j ? icy(oo, 0.5 + 3 * k, H(r, c + 44)) : 0, up = (j < 2 ? 0.05 : 0.1 + (0.85 * b * k + 0.12 * H(r, c + 40)) * (pitch / 0.72)) + iq * (0.18 + 0.3 * H(Math.floor(r / 3), c + 46)), out = up - 1.1 * Math.max(0, oo - lim * 0.55) / (lim * 0.45), y = j < 2 ? Math.max(p.y - 0.05, surf(x, z)) : surf(x, z);
        // 溝の壁では、壁の面の向きへ浮かせる
        const M = j < 2 ? p.N : norm([(surf(x - 0.6, z) - surf(x + 0.6, z)) / 1.2, 1, (surf(x, z - 0.6) - surf(x, z + 0.6)) / 1.2]);
        return { p: [x + M[0] * out, y + M[1] * out, z + M[2] * out], col: snowy(new THREE.Color().copy(WET).lerp(dry, j < 2 ? 0 : Math.min(1, oo / 2.4) * (0.5 + 0.5 * H(r, c + 70))).lerp(MOSS, t.region.id !== 'alps' && j > 2 ? Math.max(0, H(r, c + 100) - 0.6) * 0.9 : 0).multiplyScalar(j < 2 ? 0.7 : 0.62 + 0.5 * b).lerp(ICE, 0.92 * iq), j < 2 ? 0 : (M[1] - 0.42) * 2.2 + 0.55 * b + 0.3 * H(r, c + 130) - 0.15) };
      });
      const drop = q[0].y - py;
      if (frozen) mist(f.pool.x - q[q.length - 1].dx * 0, py, f.pool.z, Math.min(2.6, 0.5 + drop * 0.05), Math.min(3.2, 0.6 + drop * 0.06), fi);
    }
    // 滝つぼ：ふちへ消える水と、ふちの石
    const b = pos.length / 3, m = 18;
    put([f.pool.x, py, f.pool.z], 0, 0, 0.95, 0.5 * frozen);
    for (let ring = 1; ring <= 2; ring++) for (let i = 0; i < m; i++) { const a = (i / m) * Math.PI * 2, r = f.pool.r * (ring === 1 ? 0.55 : 1) * (0.88 + 0.24 * hash2(fi, i, 94)); put([f.pool.x + Math.cos(a) * r, py, f.pool.z + Math.sin(a) * r], ring === 1 ? 0.4 : 1, r, ring === 1 ? 0.45 : 0.15, 0.4 * frozen); }
    for (let i = 0; i < m; i++) { const j = (i + 1) % m; idx.push(b, b + 1 + j, b + 1 + i, b + 1 + i, b + 1 + j, b + 1 + m + i, b + 1 + j, b + 1 + m + j, b + 1 + m + i); }
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.3 * H(i, 70), r = f.pool.r * (0.98 + 0.2 * H(i, 71)), x = f.pool.x + Math.cos(a) * r, z = f.pool.z + Math.sin(a) * r, k = Math.min(0.6, 0.16 + 0.1 * f.pool.r) * (0.7 + 0.7 * H(i, 72));
      if (!clear(x, z, k)) continue;
      snowy(col.copy(WET).lerp(dry, 0.35 + 0.5 * H(i, 73)).multiplyScalar(0.85 + 0.25 * H(i, 74)), 0.8);
      const y0 = a + H(i, 75), A: V3 = [Math.cos(y0), 0, Math.sin(y0)];
      crag(g, [x, Math.max(surf(x, z), py - 0.25) + k * 0.2, z], A, [0, 1, 0], [-A[2], 0, A[0]], [k * 1.3, k * 0.7, k], col, i + 300);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aFall', new THREE.Float32BufferAttribute(af, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
