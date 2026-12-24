// 2 つのルート（大倉尾根・槍沢）の道ばたの小物を描く：番号標識・ベンチ・門柱・案内板・柵と蛇口・護岸・石積み・渡し板・ペンキの印。
// 形は記録と案内の写真を見て作った。字は一般的な書体で、電話番号・団体名・ロゴは入れない。寸法は推定
import * as THREE from 'three';
import { hash2 } from '../sim/trees.ts';
import type { RouteBit } from '../sim/routebits.ts';
import type { Buf } from './landmarks.ts';
import { patchMaterial } from './shared.ts';

type V3 = [number, number, number];
type Surf = (x: number, z: number) => number;
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const WOOD = C(134, 110, 84), WOOD_D = C(98, 78, 58), LOG = C(142, 116, 88), CUT = C(188, 162, 126), STEEL = C(150, 154, 156), STEEL_D = C(104, 108, 110), GRANITE = C(172, 168, 160), CONC = C(166, 164, 158);
const ROCK = C(146, 142, 134), ROCK2 = C(122, 116, 108), PAINT = C(238, 238, 232), WET = C(96, 128, 142);

/** 物の向きの座標：o 正面に向かって横（右が +）、h 高さ、d 正面へ */
function frame(q: RouteBit) {
  const sx = Math.cos(q.yaw), sz = -Math.sin(q.yaw), fx = Math.sin(q.yaw), fz = Math.cos(q.yaw);
  const X = (o: number, d: number): [number, number] => [q.x + sx * o + fx * d, q.z + sz * o + fz * d];
  return {
    X, side: (k: number): V3 => [sx * k, 0, sz * k], fwd: (k: number): V3 => [fx * k, 0, fz * k],
    P: (o: number, y: number, d: number): V3 => { const [x, z] = X(o, d); return [x, y, z]; },
  };
}
const up = (k: number): V3 => [0, k, 0];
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

export function buildRouteBit(b: Buf, q: RouteBit, surf: Surf, near: boolean) {
  const { X, P, side, fwd } = frame(q), g = (o: number, d: number) => surf(...X(o, d)), y = g(0, 0), S = seedOf(q), L = q.len / 2;
  switch (q.kind) {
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
    case 'tap': {
      // 蛇口：コンクリートの柱と、足もとの受け
      b.box(P(0, y + 0.06, 0.14), side(0.36), up(0.1), fwd(0.3), CONC); b.box(P(0, y + 0.165, 0.16), side(0.28), up(0.006), fwd(0.2), WET);
      b.box(P(0, y + 0.42, -0.22), side(0.09), up(0.56), fwd(0.09), CONC, 1.05);
      b.bar(P(0, y + 0.8, -0.14), P(0, y + 0.8, 0.02), 0.018, STEEL); b.bar(P(0, y + 0.8, 0.02), P(0, y + 0.7, 0.03), 0.014, STEEL); b.bar(P(-0.045, y + 0.86, -0.05), P(0.045, y + 0.86, -0.05), 0.01, STEEL);
      return;
    }
    case 'gabion': {
      // ふとんかご：金網の箱に、丸みのある石を詰めて並べる。道の側は低く、沢の側は下まで
      const top = Math.max(g(-L, 0.9), g(L, 0.9)) + 0.18, lo = Math.min(g(-L, -0.5), g(0, -0.5), g(L, -0.5)) - 0.35, hd = 0.45, rows = Math.max(2, Math.ceil((top - lo) / 0.24)), rh = (top - lo) / rows;
      b.box(P(0, (top + lo) / 2 - 0.05, 0), side(L - 0.06), up((top - lo) / 2 - 0.08), fwd(hd - 0.08), shade(ROCK2, 0.55));
      const m = near ? 11 : 6, put = (o: number, h: number, d: number, k: number) => { const w = q.len / m; stone(b, P(o + (hash2(S, k, 5) - 0.5) * 0.07, h, d), w * (0.4 + 0.12 * hash2(S, k, 6)), rh * (0.4 + 0.12 * hash2(S, k, 4)), 0.12, q.yaw + (hash2(S, k, 7) - 0.5) * 0.7, shade(hash2(S, k, 8) < 0.35 ? ROCK2 : ROCK, 0.6 + 0.48 * hash2(S, k, 9)), S + k); };
      for (let r = 0; r < rows; r++) for (let i = 0; i < m; i++) {
        const o = -L + (q.len * (i + 0.5 + (r & 1 ? 0.22 : -0.22) * (i && i < m - 1 ? 1 : 0))) / m, h = lo + rh * (r + 0.5);
        put(o, h, -hd + 0.1, r * 40 + i);
        if (r > rows - 3) put(o, h, hd - 0.1, r * 40 + i + 20);
      }
      if (near) for (let i = 0; i < m; i++) for (const d of [-0.2, 0.02, 0.22]) put(-L + (q.len * (i + 0.5)) / m, top - rh * 0.4, d, 900 + i * 3 + Math.round(d * 10));
      // 金網のふちと、縦横の線
      const wire = shade(STEEL, 0.8), r1 = near ? 0.007 : 0.012;
      for (const d of [-hd - 0.02, hd + 0.02]) { b.bar(P(-L, top, d), P(L, top, d), r1 * 1.6, wire); for (const o of [-L, 0, L]) b.bar(P(o, d < 0 ? lo : top - 0.6, d), P(o, top, d), r1 * 1.6, wire); }
      for (const o of [-L, L]) b.bar(P(o, top, -hd), P(o, top, hd), r1 * 1.6, wire);
      if (near) { for (let h = lo + 0.3; h < top - 0.08; h += 0.24) b.bar(P(-L, h, -hd - 0.025), P(L, h, -hd - 0.025), r1, wire); for (let o = -L + 0.25; o < L; o += 0.25) b.bar(P(o, lo + 0.2, -hd - 0.025), P(o, top, -hd - 0.025), r1, wire); }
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
  }
}

// ---------------------------------------------------------------- 字の入る板（近くだけ作る）

const FONT = '"Hiragino Sans", "Noto Sans JP", sans-serif';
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
      g.font = `bold 22px ${FONT}`; g.fillText('塔ノ岳', 330, 92); g.fillText('大倉', 306, 292);
      for (const [x, y] of [[256, 92], [250, 296]]) { g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
    }, 'rb-guide')), y: 1.42, d: 0.014 };
  }
  return null;
}

/** 近くの字の板を、作ったり片付けたりする */
export class RouteSigns {
  private live = new Map<RouteBit, Sign>();
  private group: THREE.Group;
  constructor(group: THREE.Group) { this.group = group; }
  private drop(q: RouteBit) { const m = this.live.get(q)!; this.group.remove(m); m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); this.live.delete(q); }
  clear() { for (const q of [...this.live.keys()]) this.drop(q); }
  update(things: RouteBit[], vis: (p: { x: number; z: number }, r?: number) => boolean, surf: Surf, layer: number) {
    for (const q of things) {
      if (q.kind !== 'num' && q.kind !== 'guide' && !(q.kind === 'pillar' && q.text)) continue;
      if (!vis(q, 90)) { if (this.live.has(q)) this.drop(q); continue; }
      let m = this.live.get(q);
      const s = m ? null : signOf(q);
      if (s) { m = s.mesh; m.userData.o = [s.y, s.d]; m.rotation.y = q.yaw; m.layers.set(layer); m.receiveShadow = true; this.live.set(q, m); this.group.add(m); }
      const [y, d] = m!.userData.o as [number, number];
      m!.position.set(q.x + Math.sin(q.yaw) * d, surf(q.x, q.z) + y, q.z + Math.cos(q.yaw) * d);
    }
  }
}
