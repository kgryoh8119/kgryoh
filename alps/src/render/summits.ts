// 頂上の祠・石を積んだ台・方位盤・小さい木の標識・石の柱・三角点（どの山に何を置くかは sim/summits.ts）。
// 祠と台の寸法は、写真に写った人や石との比べから読んだ推定
import * as THREE from 'three';
import { heightAt, type Place, type Terrain } from '../sim/terrain.ts';
import { lump } from './stonework.ts';
import { hash2 } from '../sim/trees.ts';
import type { SummitSpots } from '../sim/summits.ts';
import { Buf, type V3 } from './landmarks.ts';

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const ROCK = [C(150, 145, 136), C(132, 128, 122), C(164, 158, 146), C(118, 114, 110)], CORE = C(84, 80, 76), GRANITE = C(202, 198, 188), CUT = C(120, 116, 108);
const GREY = [C(150, 145, 134), C(136, 131, 121), C(162, 156, 144)], DARK = C(96, 90, 82), BRASS = C(150, 134, 96), STEEL = C(164, 168, 170);
const lam = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });

/** 祠などの正面を v、右を u とする座標。o は足もとの中心 */
type At = (u: number, h: number, v: number) => V3;
const frame = (o: V3, yaw: number): At => { const c = Math.cos(yaw), s = Math.sin(yaw); return (u, h, v) => [o[0] + u * c + v * s, o[1] + h, o[2] - u * s + v * c]; };
const slab = (b: Buf, P: At, yaw: number, u: number, h: number, v: number, hu: number, hh: number, hv: number, col: THREE.Color, k = 1, turn = 0, tip = 0) => {
  const a = yaw + turn, c = Math.cos(a), s = Math.sin(a), ct = Math.cos(tip), st = Math.sin(tip);
  b.box(P(u, h, v), [hu * c * ct, hu * st, -hu * s * ct], [-hh * c * st, hh * ct, hh * s * st], [hv * s, 0, hv * c], col, k, true);
};

/** 石を積んだ台：下の半幅 U0×V0、上の半幅 U1×V1。段ごとに長さの違う平たい石を並べ、中は暗い芯 */
function stack(b: Buf, P: At, yaw: number, U0: number, V0: number, U1: number, V1: number, y0: number, y1: number, seed: number) {
  const f = (y: number, a: number, c: number) => a + ((c - a) * (y - y0)) / (y1 - y0);
  const q = (y: number, k: number): V3 => P([-1, 1, 1, -1][k % 4] * (f(y, U0, U1) - 0.13), y, [-1, -1, 1, 1][k % 4] * (f(y, V0, V1) - 0.13));
  for (let k = 0; k < 4; k++) b.quad(q(y0, k), q(y0, k + 1), q(y1 - 0.06, k + 1), q(y1 - 0.06, k), CORE, 0.8);
  b.quad(q(y1 - 0.06, 0), q(y1 - 0.06, 1), q(y1 - 0.06, 2), q(y1 - 0.06, 3), CORE, 0.9);
  let n = seed * 100;
  for (let y = y0; y < y1 - 0.02;) {
    const h = Math.min(y1 - y, 0.17 + 0.12 * hash2(n, 1, 77)), hu = f(y, U0, U1), hv = f(y, V0, V1);
    for (let k = 0; k < 4; k++) {
      const along = k % 2 ? hv : hu, out = k % 2 ? hu : hv, sg = k < 2 ? 1 : -1;
      for (let p = -along; p < along - 0.05;) {
        const l = Math.min(along - p, 0.2 + 0.5 * hash2(++n, 2, 77) ** 1.6), m = p + l / 2, j = (hash2(n, 3, 77) - 0.5) * 0.16, d = 0.17 + 0.07 * hash2(n, 4, 77), e = out - d + 0.05 + j, w = 0.82 + 0.5 * hash2(n, 8, 77);
        slab(b, P, yaw, k % 2 ? e * sg : m, y + h * (0.42 + 0.16 * hash2(n, 9, 77)), k % 2 ? m : e * sg, l / 2 + 0.01, (h / 2) * w, d, ROCK[n % 4], 0.86 + 0.26 * hash2(n, 5, 77), (k % 2 ? Math.PI / 2 : 0) + (hash2(n, 6, 77) - 0.5) * 0.42, (hash2(n, 7, 77) - 0.5) * 0.3);
        p += l;
      }
    }
    y += h;
  }
  // 上の面をならす平たい石
  for (let i = 0; i < 16; i++) slab(b, P, yaw, (hash2(seed, i, 78) * 2 - 1) * (U1 - 0.2), y1 - 0.03, (hash2(seed, i, 79) * 2 - 1) * (V1 - 0.2), 0.2 + 0.1 * hash2(i, seed, 80), 0.045, 0.17, ROCK[i % 4], 0.95 + 0.15 * hash2(i, seed, 81), hash2(i, seed, 82) * 3);
}

/** 木の小さい祠（平入りの切妻）。w 間口・d 奥行き・h 屋根の棟までの高さ */
export function hokora(b: Buf, P: At, yaw: number, y: number, w: number, d: number, h: number) {
  const W = w / 2, D = d / 2, f = y + h * 0.16, e = y + h * 0.66, r = y + h;
  // 土台の 2 本の太い木と床
  for (const s of [-1, 1]) slab(b, P, yaw, s * W * 0.72, y + h * 0.05, 0, 0.045, h * 0.05, D + 0.06, DARK, 0.9);
  slab(b, P, yaw, 0, f - h * 0.03, 0.02, W + 0.05, h * 0.03, D + 0.06, GREY[1]);
  // 四隅の柱と、横と奥の縦板。正面は両開きの戸
  for (const su of [-1, 1]) for (const sv of [-1, 1]) slab(b, P, yaw, su * W * 0.9, (f + e) / 2, sv * D * 0.86, 0.028, (e - f) / 2, 0.028, DARK, 1.05);
  const N = 5;
  for (let i = 0; i < N; i++) {
    const p = ((i + 0.5) / N) * 2 - 1, k = 0.88 + 0.2 * hash2(i, 3, 83);
    slab(b, P, yaw, p * W * 0.86, (f + e) / 2, -D * 0.86, (W * 0.84) / N, (e - f) / 2, 0.01, GREY[i % 3], k);
    for (const s of [-1, 1]) slab(b, P, yaw, s * W * 0.9, (f + e) / 2, p * D * 0.8, 0.01, (e - f) / 2, (D * 0.78) / N, GREY[(i + 1) % 3], k * 0.95);
  }
  for (const s of [-1, 1]) {
    slab(b, P, yaw, s * W * 0.42, (f + e) / 2 - 0.01, D * 0.8, W * 0.39, (e - f) / 2 - 0.02, 0.012, GREY[0], 0.82);
    for (const q of [0.25, 0.75]) slab(b, P, yaw, s * W * 0.42, f + (e - f) * q, D * 0.8 + 0.014, W * 0.39, 0.012, 0.006, DARK, 0.95);
  }
  slab(b, P, yaw, 0, e, D * 0.86, W + 0.02, 0.026, 0.03, DARK); slab(b, P, yaw, 0, e, -D * 0.86, W + 0.02, 0.026, 0.03, DARK);
  // 妻の三角と、板を重ねた屋根、棟の太い木
  const L = W + 0.13, V = D + 0.15, drop = (V * (r - e)) / (D * 1.05);
  for (const s of [-1, 1]) {
    b.tri(P(s * W * 0.9, e, -D * 0.9), P(s * W * 0.9, e, D * 0.9), P(s * W * 0.9, r - 0.03, 0), GREY[1], 0.85);
    const n = 4;
    for (let i = 0; i < n; i++) {
      const v0 = (V * i) / n, v1 = (V * (i + 1)) / n + 0.03, a = r - (drop * v0) / V + 0.01, c = r - (drop * v1) / V, g = GREY[(i + (s > 0 ? 0 : 1)) % 3], k = 1.02 + 0.12 * hash2(i, s, 84);
      const q = [P(-L, a, s * v0), P(L, a, s * v0), P(L, c, s * v1), P(-L, c, s * v1)] as const;
      b.quad(...q, g, k);
      b.quad(P(-L, c, s * v1), P(L, c, s * v1), P(L, c - 0.028, s * v1), P(-L, c - 0.028, s * v1), g, 0.75);
      for (const u of [-L, L]) b.quad(P(u, a, s * v0), P(u, c, s * v1), P(u, c - 0.045, s * v1), P(u, a - 0.045, s * v0), DARK, 0.95);
    }
  }
  slab(b, P, yaw, 0, r + 0.02, 0, L + 0.03, 0.032, 0.04, DARK, 1.1);
}

/** 方位盤：石を丸く積んだ台の上に、金属の円い盤。rings は、盤をまたぐ金属の輪の数 */
function dial(b: Buf, P: At, yaw: number, y0: number, H: number, R: number, rings: number, seed: number, /** 角の取れた自然石で積む */ natural = false) {
  let n = seed * 50;
  b.tube([P(0, y0 - 0.3, 0), P(0, H - 0.05, 0)], [R - 0.12, R - 0.16], 12, CORE);
  if (natural) for (let y = y0 - 0.25; y < H - 0.05;) {
    const h = Math.min(H - y, 0.13 + 0.13 * hash2(++n, 1, 85)), r = R * (1.12 - (0.2 * (y - y0)) / Math.max(0.3, H - y0));
    for (let a = 0; a < 6.1;) { const w = (0.15 + 0.3 * hash2(++n, 2, 85)) / r, m = a + w / 2, q = r - 0.06 + 0.05 * hash2(n, 5, 85); lump(b, P(Math.sin(m) * q, y + h / 2, Math.cos(m) * q), (w * r) * 0.54, h * 0.57, 0.12, yaw + m, new THREE.Color().copy(ROCK[n % 4]).multiplyScalar(0.82 + 0.3 * hash2(n, 3, 85)), n, 0.5); a += w * 0.96; }
    y += h * 0.95;
  }
  else for (let y = y0 - 0.3; y < H - 0.04;) {
    const h = Math.min(H - y, 0.15 + 0.09 * hash2(++n, 1, 85)), r = R * (1 - (0.14 * (y - y0)) / Math.max(0.3, H - y0));
    for (let a = 0; a < 6.1;) {
      const w = Math.min(6.2832 - a, (0.18 + 0.32 * hash2(++n, 2, 85) ** 1.5) / r), m = a + w / 2, d = 0.1, z = 0.82 + 0.45 * hash2(n, 4, 85);
      slab(b, P, yaw, Math.sin(m) * (r - d + 0.05 * hash2(n, 5, 85)), Math.min(y + h * (0.42 + 0.16 * hash2(n, 6, 85)), H - (h / 2) * z), Math.cos(m) * (r - d + 0.05 * hash2(n, 5, 85)), (w * r) / 2 + 0.01, (h / 2) * z, d, ROCK[n % 4], 0.86 + 0.26 * hash2(n, 3, 85), m + (hash2(n, 7, 85) - 0.5) * 0.4, (hash2(n, 8, 85) - 0.5) * 0.24);
      a += w;
    }
    y += h;
  }
  const ring = (y: number, r: number, col: THREE.Color, k: number) => { for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.2832, c = ((i + 1) / 20) * 6.2832; b.tri(P(0, y, 0), P(Math.sin(a) * r, y, Math.cos(a) * r), P(Math.sin(c) * r, y, Math.cos(c) * r), col, k); } };
  ring(H, R * 0.86, ROCK[2], 1.05);
  b.tube([P(0, H - 0.01, 0), P(0, H + 0.045, 0)], [R * 0.66, R * 0.66], 20, STEEL); ring(H + 0.046, R * 0.66, BRASS, 1.1); ring(H + 0.05, R * 0.2, STEEL, 0.9);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832; b.bar(P(Math.sin(a) * R * 0.24, H + 0.05, Math.cos(a) * R * 0.24), P(Math.sin(a) * R * 0.62, H + 0.05, Math.cos(a) * R * 0.62), 0.004, CUT); }
  // 盤をまたぐ輪（半円の細い金属の帯）を、十字に
  for (let k = 0; k < rings; k++) {
    const pt = (i: number): V3 => { const a = (i / 14) * Math.PI, q = Math.cos(a) * R * 0.7, h = H + 0.03 + Math.sin(a) * R * 0.7; return k ? P(q, h, 0) : P(0, h, q); };
    for (let i = 0; i < 14; i++) b.bar(pt(i), pt(i + 1), 0.011, STEEL, 0.95);
  }
}

const SERIF = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif';
function textFace(w: number, h: number, bg: string, ink: string, draw: (q: CanvasRenderingContext2D) => void): THREE.MeshLambertMaterial {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const q = c.getContext('2d')!;
  q.fillStyle = bg; q.fillRect(0, 0, w, h);
  for (let i = 0; i < 700; i++) { q.fillStyle = i % 2 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.1)'; q.fillRect((i * 37) % w, (i * 71 + (i >> 4) * 13) % h, 3, 2); }
  q.fillStyle = ink; q.textAlign = 'center'; q.textBaseline = 'middle';
  draw(q);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map });
}

/** 祠・方位盤・小さい標識・石の柱。木の柱（post）の山では null */
export function makeSummitForm(pl: Place, t: Terrain, q: SummitSpots): THREE.Group | null {
  if (q.form === 'post') return null;
  if (q.form === 'none' && !q.dial) return new THREE.Group();
  const g = new THREE.Group(), b = new Buf(), y = heightAt(t, q.x, q.z), P = frame([0, 0, 0], q.yaw), hAt = (x: number, z: number) => heightAt(t, x, z) - y;
  g.position.set(q.x, y, q.z);
  const alt = pl.alt ?? Math.round(pl.y), corner = (hu: number, hv: number) => [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv], [0, hv]].map(([u, v]) => { const p = P(u, 0, v); return hAt(q.x + p[0], q.z + p[2]); });
  const sign = (m: THREE.Mesh, p: V3, r: number) => { m.position.set(...p); m.rotation.y = r; g.add(m); };
  if (q.form === 'tower') {
    const c = corner(1.6, 1.4), top = Math.max(0.9, Math.min(...c) + 2.3);
    stack(b, P, q.yaw, 1.6, 1.4, 0.95, 0.85, Math.min(...c) - 0.3, top, 3);
    hokora(b, P, q.yaw, top, 0.72, 0.6, 0.98);
  } else if (q.form === 'shrine') {
    const c = corner(0.6, 0.5), top = Math.max(0.32, Math.max(...c) + 0.12);
    stack(b, P, q.yaw, 0.62, 0.52, 0.5, 0.42, Math.min(...c) - 0.25, top, 5);
    hokora(b, P, q.yaw, top, 0.62, 0.5, 1);
  } else if (q.form === 'small') {
    // 細い柱に、山の名前と標高の小さい横板。足もとに石
    b.box([0, 0.38, 0], [0.04, 0, 0], [0, 0.62, 0], [0, 0, 0.04], GREY[1]);
    slab(b, P, q.yaw, 0, 0.82, 0.052, 0.235, 0.075, 0.012, GREY[0], 0.95);
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3, r = 0.17 + 0.05 * (i % 2); slab(b, P, q.yaw, Math.sin(a) * r, 0.03 + 0.03 * (i % 3), Math.cos(a) * r, 0.12, 0.07, 0.09, ROCK[i % 4], 1, i * 1.3, 0.2); }
    const m = textFace(384, 120, '#a89f8e', '#2a231c', (k) => { k.font = `bold 62px ${SERIF}`; k.fillText(pl.name, 140, 62); k.font = `bold 34px ${SERIF}`; k.fillText(`${alt}m`, 318, 66); });
    sign(new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.144), m), P(0, 0.82, 0.0655), q.yaw);
  } else if (q.form === 'box') {
    // 焦げ茶の箱：手前へ傾いた上の面に、白い字と黄色い帯（寸法は推定）
    const D = new THREE.Color(0x3b2a1f), hw = 0.27, d = 0.15, lo = 0.44, hi = 0.62, V = (u: number, v: number, w: number) => P(u, v, w);
    b.quad(V(-hw, -0.2, d), V(hw, -0.2, d), V(hw, lo, d), V(-hw, lo, d), D); b.quad(V(hw, -0.2, -d), V(-hw, -0.2, -d), V(-hw, hi, -d), V(hw, hi, -d), D);
    b.quad(V(hw, -0.2, d), V(hw, -0.2, -d), V(hw, hi, -d), V(hw, lo, d), D, 0.9); b.quad(V(-hw, -0.2, -d), V(-hw, -0.2, d), V(-hw, lo, d), V(-hw, hi, -d), D, 0.9);
    b.quad(V(-hw, lo, d), V(hw, lo, d), V(hw, hi, -d), V(-hw, hi, -d), D);
    for (let i = 0; i < 7; i++) { const a = i * 0.9 + 0.2, r = 0.36 + 0.06 * (i % 2); slab(b, P, q.yaw, Math.sin(a) * r, 0.05 + 0.03 * (i % 3), Math.cos(a) * r * 0.8, 0.16, 0.08, 0.11, ROCK[i % 4], 1, i * 1.3, 0.2); }
    const m = textFace(384, 246, '#3b2a1f', '#f4f0e6', (k) => { k.font = `bold 62px ${SERIF}`; k.fillText(pl.name, 192, 72); k.font = `bold 44px ${SERIF}`; k.fillText(`標高${alt.toLocaleString('en-US')}m`, 192, 146); k.fillStyle = '#e2b62a'; k.fillRect(0, 196, 384, 26); });
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.52, Math.hypot(2 * d, hi - lo) - 0.01), m); f.rotation.order = 'YXZ'; f.position.set(...P(0, (lo + hi) / 2 + 0.004, 0.003)); f.rotation.set(-Math.atan2(2 * d, hi - lo), q.yaw, 0); g.add(f);
  } else if (q.form === 'pillar') {
    // 花こう岩の角柱に、縦に彫った字。台石 2 段
    const c = corner(0.45, 0.45), f = Math.max(...c) + 0.05, W = 0.15, H = 1.95;
    slab(b, P, q.yaw, 0, (Math.min(...c) - 0.2 + f) / 2, 0, 0.42, (f - Math.min(...c) + 0.2) / 2, 0.42, ROCK[0]); slab(b, P, q.yaw, 0, f + 0.09, 0, 0.29, 0.09, 0.29, GRANITE, 0.9);
    slab(b, P, q.yaw, 0, f + 0.18 + H / 2, 0, W, H / 2, W, GRANITE);
    const tip = P(0, f + 0.18 + H + 0.1, 0), k4 = ([[-W, -W], [W, -W], [W, W], [-W, W]] as const).map(([u, v]) => P(u, f + 0.18 + H, v));
    for (let k = 0; k < 4; k++) b.tri(k4[k], k4[(k + 1) % 4], tip, GRANITE, 1.05);
    const tx = [...(q.text ?? pl.name)], m = textFace(128, 832, '#c6c2b8', '#3a3732', (k) => { k.font = `bold 62px ${SERIF}`; tx.forEach((h, i) => k.fillText(h, 64, 42 + (i * 748) / Math.max(1, tx.length - 1))); });
    for (const r of [0, Math.PI]) sign(new THREE.Mesh(new THREE.PlaneGeometry(W * 1.9, H * 0.96), m), [Math.sin(q.yaw + r) * (W + 0.004), f + 0.18 + H / 2, Math.cos(q.yaw + r) * (W + 0.004)], q.yaw + r);
  } else if (q.form === 'square') {
    // 太い角柱の 2 面に板。頭に帽子
    const [name, h2, plate, hs] = q.text!.split('|'), H = +hs, W = pl.name === '高尾山' ? 0.2 : 0.14, c = corner(W, W), body = new THREE.Color(pl.name === '高尾山' ? 0x8d867a : 0xb08c60), dark = new THREE.Color(0x2c2a28);
    b.box([0, (Math.min(...c) - 0.3 + H) / 2, 0], [Math.cos(q.yaw) * W, 0, -Math.sin(q.yaw) * W], [0, (H - Math.min(...c) + 0.3) / 2, 0], [Math.sin(q.yaw) * W, 0, Math.cos(q.yaw) * W], body);
    const k4 = ([[-W, -W], [W, -W], [W, W], [-W, W]] as const).map(([u, v]) => P(u * 1.14, H, v * 1.14)), tip = P(0, H + W * 0.55, 0); for (let k = 0; k < 4; k++) { b.tri(k4[k], k4[(k + 1) % 4], tip, pl.name === '高尾山' ? dark : body, 1.05); b.tri(k4[(k + 1) % 4], k4[k], tip, pl.name === '高尾山' ? dark : body, 0.9); }
    for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.3, r = W + 0.24 + 0.06 * (i % 2); slab(b, P, q.yaw, Math.sin(a) * r, 0.05, Math.cos(a) * r, 0.14, 0.09, 0.11, ROCK[i % 4], 1, i * 1.3, 0.2); }
    const ink = plate === '#e8e4d8' ? '#2a231c' : '#f2ede2', m = textFace(160, 768, plate, ink, (k) => { const f = name.length > 3 ? 104 : 122; k.font = `bold ${f}px ${SERIF}`; [...name].forEach((h, i) => k.fillText(h, 80, 76 + i * (f + 14))); k.font = `bold 40px ${SERIF}`; k.fillText(h2, 80, 720); });
    const ph = Math.min(1.7, H * 0.72); for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2].slice(0, 2)) sign(new THREE.Mesh(new THREE.PlaneGeometry(W * 1.62, ph), m), [Math.sin(q.yaw + r) * (W + 0.012), H - ph / 2 - 0.14, Math.cos(q.yaw + r) * (W + 0.012)], q.yaw + r);
  } else if (q.form === 'board') {
    // 枯れた丸い柱と、濃い灰色の横板。根もとに石
    const h = hAt(q.x, q.z), GR = new THREE.Color(0x9a948a), DK = new THREE.Color(0x3d4043); b.tube([P(0, h - 0.3, 0), P(0.01, h + 1.75, 0), P(0.01, h + 1.79, 0)], [0.085, 0.075, 0.01], 9, GR);
    for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.3, r = 0.2 + 0.09 * (i % 3); slab(b, P, q.yaw, Math.sin(a) * r, h + 0.04, Math.cos(a) * r, 0.13, 0.08, 0.1, ROCK[i % 4], 1, i * 1.3, 0.2); }
    slab(b, P, q.yaw, 0.1, h + 1.42, 0.1, 0.46, 0.13, 0.018, DK);
    sign(new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.25), textFace(560, 156, '#3d4043', '#eceae2', (k) => { k.font = `bold 84px ${SERIF}`; k.fillText(pl.name, 186, 80); k.font = `bold 60px ${SERIF}`; k.fillText(`${alt}m`, 446, 84); })), P(0.1, h + 1.42, 0.122), q.yaw);
  } else if (q.form === 'twin') {
    const GR = new THREE.Color(0x8f8a80), OW = new THREE.Color(0xa8987c), c = corner(0.7, 0.1), lo = Math.min(...c) - 0.3, hi = Math.max(...c), S = [Math.cos(q.yaw), -Math.sin(q.yaw)], [name, over, m2] = ['丹澤山', '日本百名山', '1567.1m'];
    for (const o of [-0.66, 0.66]) { b.tube([P(o, lo, 0), P(o, hi + 1.9, 0), P(o, hi + 1.93, 0)], [0.1, 0.09, 0.01], 10, GR); b.bar(P(o, hi + 1.35, -0.05), P(o * 1.02, lo + 0.2, -0.95), 0.045, GR, 0.9); }
    b.box(P(0, hi + 1.2, 0.03), [S[0] * 0.86, 0, S[1] * 0.86], [0, 0.27, 0], [Math.sin(q.yaw) * 0.035, 0, Math.cos(q.yaw) * 0.035], OW);
    // 細い板の屋根：前と後ろへ少し傾ける
    for (const s of [1, -1]) b.quad(P(-0.95, hi + 1.9 + 0.09, 0), P(-0.95, hi + 1.93, s * 0.2), P(0.95, hi + 1.93, s * 0.2), P(0.95, hi + 1.99, 0), GR, s > 0 ? 1.1 : 0.95), b.quad(P(0.95, hi + 1.99, 0), P(0.95, hi + 1.93, s * 0.2), P(-0.95, hi + 1.93, s * 0.2), P(-0.95, hi + 1.99, 0), GR, 0.7);
    const m = textFace(1024, 320, '#a8987c', '#2a231c', (k) => { k.font = `bold 54px ${SERIF}`; k.fillText(over, 512, 48); k.font = `bold 158px ${SERIF}`; [...name].forEach((h, i) => k.fillText(h, 250 + i * 262, 162)); k.font = `bold 54px ${SERIF}`; k.fillText(m2, 512, 280); });
    sign(new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.53), m), P(0, hi + 1.2, 0.069), q.yaw);
  } else if (q.form === 'rock') {
    // 台石の上に、赤茶の自然石の碑。わきに丸い木の柱と白い札
    const c = corner(0.75, 0.35), f = Math.max(...c), RED = new THREE.Color(0x8a5a48);
    for (let i = 0; i < 7; i++) slab(b, P, q.yaw, -0.72 + i * 0.24, f + 0.06, (i % 2) * 0.12 - 0.06, 0.2, 0.18, 0.3, ROCK[i % 4], 0.9, i * 0.7, 0.12);
    const E: [number, number][] = [[-0.62, 0], [-0.7, 0.55], [-0.5, 1.02], [-0.1, 1.24], [0.34, 1.12], [0.64, 0.72], [0.62, 0]], at2 = (i: number, d: number) => P(E[i][0], f + 0.16 + E[i][1], d * (1 - 0.35 * E[i][1])), mid = [P(0, f + 0.7, 0.2), P(0, f + 0.7, -0.2)];
    for (let i = 0; i < E.length; i++) { const j = (i + 1) % E.length; b.tri(at2(j, 0.17), at2(i, 0.17), mid[0], RED, 0.95 + 0.03 * i); b.tri(at2(i, -0.17), at2(j, -0.17), mid[1], RED, 0.85); b.quad(at2(i, 0.17), at2(j, 0.17), at2(j, -0.17), at2(i, -0.17), RED, 0.9 + 0.04 * i); }
    sign(new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.32), textFace(320, 128, '#8a5a48', '#f0e8da', (k) => { k.font = `bold 84px ${SERIF}`; k.fillText(pl.name, 160, 66); })), P(0, f + 0.72, 0.215), q.yaw);
    const o = P(1.15, 0, 0), h = hAt(q.x + o[0], q.z + o[2]); b.tube([P(1.15, h - 0.3, 0), P(1.15, h + 2.1, 0), P(1.15, h + 2.14, 0)], [0.11, 0.1, 0.01], 10, new THREE.Color(0x8c6f50));
    sign(new THREE.Mesh(new THREE.PlaneGeometry(0.17, 1.3), textFace(96, 736, '#e8e6dc', '#26231f', (k) => { k.font = `bold 72px ${SERIF}`; [...pl.name].forEach((h3, i) => k.fillText(h3, 48, 70 + i * 100)); k.font = `bold 34px ${SERIF}`; [...`${alt}m`].forEach((h3, i) => k.fillText(h3, 48, 430 + i * 44)); })), P(1.15, h + 1.35, 0.112), q.yaw);
  }
  if (q.dial) {
    const o: V3 = [q.dial.x - q.x, 0, q.dial.z - q.z], h = hAt(q.dial.x, q.dial.z), big = q.form === 'tower';
    dial(b, frame(o, q.yaw), q.yaw, h - 0.2, h + (big ? 1.25 : 0.86), big ? 0.62 : 0.52, big ? 0 : q.form === 'none' ? 0 : 2, big ? 7 : 9, q.form === 'none');
  }
  g.add(new THREE.Mesh(b.geometry(), lam()));
  return g;
}

/** 三角点：頭に十字を刻んだ白っぽい石の角柱。まわりに守りの小さい石 */
export function makeStone(t: Terrain, o: { x: number; z: number }): THREE.Mesh {
  const b = new Buf(), y = heightAt(t, o.x, o.z);
  b.box([0, 0.06, 0], [0.085, 0, 0], [0, 0.13, 0], [0, 0, 0.085], GRANITE);
  for (const [u, v] of [[0.055, 0.007], [0.007, 0.055]]) b.quad([-u, 0.192, -v], [-u, 0.192, v], [u, 0.192, v], [u, 0.192, -v], CUT, 0.7);
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.8 + 0.3 * hash2(Math.round(o.x), i, 86), x = Math.sin(a) * 0.27, z = Math.cos(a) * 0.27; b.box([x, heightAt(t, o.x + x, o.z + z) - y + 0.02, z], [0.1, 0.01, 0.03], [0, 0.06, 0.01], [-0.03, 0, 0.08], ROCK[i], 1); }
  const m = new THREE.Mesh(b.geometry(), lam());
  m.position.set(o.x, y, o.z);
  return m;
}
