// 小屋の前庭に置く物を描く（表は sim/hutgoods.ts）
import * as THREE from 'three';
import { heightAt, type HutBox, type Terrain } from '../sim/terrain.ts';
import { goodParts, goodShown, type GoodPart } from '../sim/hutgoods.ts';
import { hash2 } from '../sim/trees.ts';
import type { Parts } from './huts.ts';
import { C } from './hutcolor.ts';

const STONE = C(158, 153, 144), SNOW = C(226, 231, 240), LOG = C(142, 104, 68), TANKW = C(226, 228, 226), STEEL = C(168, 172, 176), PV = C(30, 42, 72), TIN = C(150, 58, 50), POST = C(96, 70, 50), BOARD = C(110, 76, 50);
const TOP = { orange: C(206, 134, 74), dark: C(112, 80, 58), grey: C(150, 146, 138), teal: C(112, 80, 58), pale: C(204, 170, 124), white: C(214, 214, 208), blue: C(204, 170, 124) }, TEAL = C(30, 128, 122);

/** 小屋の部品 P（小屋の座標）に、前庭の物を足す */
export function goodsGeometry(P: Parts, hb: HutBox, t: Terrain) {
  const winter = t.season.id === 'winter', c0 = Math.cos(hb.rot), s0 = Math.sin(hb.rot), tmp = new THREE.Color();
  for (const p of goodParts(t, hb.name)) if (goodShown(t, hb.name, p.g)) draw(p);

  function draw({ g, x, z, rot, hd, y, i }: GoodPart) {
    const dx = Math.sin(rot), dz = Math.cos(rot), rel = rot - hb.rot;
    /** a は長い辺にそって、b はその右。w は右の向き、l は長い辺の向き */
    const loc = (a: number, b: number): [number, number] => { const X = x + dx * a + dz * b - hb.x, Z = z + dz * a - dx * b - hb.z; return [X * c0 - Z * s0, X * s0 + Z * c0]; };
    const put = (w: number, h: number, l: number, b: number, cy: number, a: number, c: THREE.Color, turn = 0, tilt = 0) => { const [u, v] = loc(a, b); P.box(w, h, l, u, y + cy, v, c, 0, rel + turn, [1, 1, 1], tilt); };
    const r = (k: number, q = 0) => hash2(Math.round(x * 5) + k * 13, Math.round(z * 5) + q, 83), shade = (c: THREE.Color, k: number) => tmp.copy(c).multiplyScalar(k).clone();
    if (g.k === 'wall') {
      // 角ばった石を互いちがいに積む。天端は石ごとに少し高さが違う。足もとは低い側の地面まで
      const lo = Math.min(...[-1, 0, 1].flatMap((q) => [-1, 1].map((e) => { const X = x + dx * e * hd + dz * q * (g.W / 2 + 0.3), Z = z + dz * e * hd - dx * q * (g.W / 2 + 0.3); return heightAt(t, X, Z); }))) - y;
      const H = 0.34, rows = Math.ceil((g.h - lo + 0.2) / H);
      for (let k = 0; k < rows; k++) {
        const cy = g.h - (k + 0.5) * H, off = (k + i) % 2 ? 0.5 : 0.36, low = 1 + 0.06 * Math.min(4, k);
        for (const [a, l] of [[-hd + hd * off, hd * 2 * off], [hd - hd * (1 - off), hd * 2 * (1 - off)]] as const) {
          const q = r(k, Math.round(a * 10)), w = g.W * low * (0.86 + 0.2 * q);
          put(w, H * (k ? 1.02 : 0.8 + 0.5 * q), l * 1.03, (q - 0.5) * 0.08, cy + (k ? 0 : 0.06 * q), a, winter && !k ? SNOW : shade(STONE, 0.7 + 0.42 * r(k + 9, Math.round(a * 10))), (q - 0.5) * 0.12, 0);
        }
      }
    } else if (g.k === 'table') {
      const c = TOP[g.col ?? 'orange'];
      for (let k = 0; k < 4; k++) put(0.175, 0.045, g.L, (k - 1.5) * 0.185, 0.72, 0, shade(c, 0.88 + 0.2 * r(k)));
      for (const s of [-1, 1]) {
        put(0.28, 0.045, g.L, s * 0.62, 0.43, 0, shade(c, 0.86 + 0.2 * r(6 + s)));
        put(1.36, 0.07, 0.06, 0, 0.37, s * (g.L / 2 - 0.3), shade(c, 0.6));
        for (const e of [-1, 1]) put(0.08, 0.84, 0.06, e * 0.42, 0.37, s * (g.L / 2 - 0.3), shade(c, 0.6));
      }
    } else if (g.k === 'ring') {
      // 平たい石の机と、輪切りの丸太のいす、外まわりの低い石（道の側をあける）
      const [u, v] = loc(0, 0), disc = (R: number, h: number, U: number, Y: number, V: number, c: THREE.Color, n = 9) => { const q = new THREE.CylinderGeometry(R, R * 0.94, h, n); q.rotateY(r(1) * 3); q.translate(U, Y, V); P.add(q, c); };
      disc(0.34, 0.6, u, y + 0.28, v, shade(STONE, 0.72)); disc(0.74, 0.13, u, y + 0.62, v, winter ? SNOW : shade(STONE, 1.02), 8);
      for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283 + r(2), [U, V] = loc(Math.cos(a) * 1.12, Math.sin(a) * 1.12); disc(0.19, 0.42, U, y + 0.2, V, shade(LOG, 0.75 + 0.3 * r(k + 3)), 10); disc(0.17, 0.02, U, y + 0.42, V, winter ? SNOW : shade(C(196, 164, 118), 0.9 + 0.2 * r(k + 4)), 10); }
    } else if (g.k === 'tank') {
      const [u, v] = loc(0, 0), WHITE = g.col === 'teal' ? TEAL : g.col === 'blue' ? C(134, 176, 202) : TANKW;
      put(g.W, 0.24, g.L, 0, 0.02, 0, shade(STONE, 0.8));
      P.add(new THREE.CylinderGeometry(g.W * 0.47, g.W * 0.47, g.h - 0.3, 18).translate(u, y + 0.14 + (g.h - 0.3) / 2, v), WHITE);
      P.add(new THREE.CylinderGeometry(g.W * 0.22, g.W * 0.45, 0.16, 18).translate(u, y + g.h - 0.08, v), shade(WHITE, 0.94));
      for (const k of [0.5, 0.95]) P.add(new THREE.CylinderGeometry(g.W * 0.48, g.W * 0.48, 0.05, 18).translate(u, y + k, v), shade(WHITE, 0.82));
    } else if (g.k === 'beam') {
      // 角材 2 本の座と、角材の枕
      for (const b of [-1, 1]) put(0.17, 0.13, g.L, b * 0.1, g.h - 0.065, 0, shade(LOG, 1.1 + 0.3 * r(3 + b)));
      for (const s of [-1, 1]) put(0.36, g.h - 0.13, 0.17, 0, (g.h - 0.13) / 2, s * (g.L / 2 - 0.35), shade(LOG, 0.8));
    } else if (g.k === 'rim') {
      put(g.W, g.h, g.L, 0, g.h / 2 + 0.05, 0, shade(LOG, 1.05));
      const n = Math.round(g.L / 1.9); for (let k = 0; k <= n; k++) put(g.W * 1.05, 0.08, 0.2, 0, 0.05, (k / n - 0.5) * (g.L - 0.3), shade(LOG, 0.7));
    } else if (g.k === 'trough') {
      // 太い丸太を船の形にくり抜き、2 本の枕木に載せる。中は水。竹の樋から水が落ちる
      const R = g.W / 2, n = 8, cy = g.h - R * 0.55;
      for (let k = 0; k < n; k++) { const a = Math.PI + ((k + 0.5) / n) * Math.PI; put(0.09, R * 0.44, g.L, Math.cos(a) * R * 0.94, cy + R * 0.5 + Math.sin(a) * R * 0.94, 0, shade(LOG, 0.66 + 0.24 * r(k)), 0, a + Math.PI); }
      for (const s of [-1, 1]) { put(g.W * 0.86, R * 0.86, 0.12, 0, cy + R * 0.02, s * (g.L / 2 - 0.08), shade(C(182, 146, 100), 0.9)); put(g.W, 0.16, 0.18, 0, 0.06, s * (g.L / 2 - 0.45), shade(LOG, 0.6)); }
      put(g.W * 0.8, 0.02, g.L - 0.2, 0, cy + R * 0.3, 0, winter ? SNOW : C(74, 98, 102));
      if (!winter) {
        // 冷やしてある果物：赤いトマトと緑のきゅうり、黄色い柑橘（数と並びは架空）
        const FR = [C(196, 52, 40), C(70, 120, 58), C(226, 172, 60)];
        if (goodShown(t, hb.name, { ...g, k: 'table' })) for (let k = 0; k < 16; k++) { const [u, v] = loc((r(k, 5) - 0.5) * (g.L - 0.5), (r(k, 6) - 0.5) * g.W * 0.55), c = FR[k % 3]; P.add(new THREE.SphereGeometry(0.055, 6, 5).scale(1, 0.8, k % 3 === 1 ? 2 : 1).translate(u, y + cy + R * 0.33, v), c); }
        put(0.05, g.h + 0.35, 0.05, -R - 0.08, (g.h + 0.35) / 2, g.L / 2 - 0.3, POST); put(0.5, 0.05, 0.06, -0.12, g.h + 0.24, g.L / 2 - 0.3, C(170, 160, 96), 0, 0.12); put(0.02, 0.3, 0.02, 0.12, g.h + 0.06, g.L / 2 - 0.3, C(206, 222, 226));
      }
    } else if (g.k === 'island') {
      for (let k = 0; k < 11; k++) { const a = r(k, 7) * 6.283, d = Math.sqrt(r(k, 8)) * 0.42, [u, v] = loc(Math.cos(a) * d * g.L, Math.sin(a) * d * g.W), R = 0.2 + 0.2 * r(k, 9), q = new THREE.DodecahedronGeometry(R); q.scale(1.25, 0.8, 1); q.rotateY(a * 2); q.translate(u, y + R * 0.4, v); P.add(q, winter ? SNOW : shade(STONE, 0.78 + 0.3 * r(k, 10))); }
      if (!winter) for (let k = 0; k < 26; k++) { const a = r(k, 11) * 6.283, d = Math.sqrt(r(k, 12)) * 0.46; put(0.03, 0.22 + 0.16 * r(k, 13), 0.09, Math.sin(a) * d * g.W, 0.16, Math.cos(a) * d * g.L, shade(C(96, 122, 62), 0.8 + 0.4 * r(k, 14)), a, (r(k, 15) - 0.5) * 0.5); }
    } else if (g.k === 'board') {
      for (const s of [-1, 1]) put(0.12, g.h, 0.12, 0, g.h / 2 - 0.1, s * (g.L / 2), POST);
      put(0.07, 1, g.L - 0.1, 0, 1.25, 0, BOARD); put(0.34, 0.06, g.L + 0.36, 0, g.h - 0.06, 0, POST);
      put(0.02, 0.8, g.L - 0.34, 0.05, 1.25, 0, C(222, 218, 204)); put(0.025, 0.42, 0.7, 0.05, 1.36, -0.2, C(132, 164, 122)); put(0.027, 0.2, 0.44, 0.05, 1.42, -0.3, C(176, 164, 148));
    } else if (g.k === 'solar') {
      // 南へ少し傾けた板を、鋼の架台に。長い辺の両わきの低い方の地面から立てる
      const n = Math.round(g.L / 1.05), s = g.L / n, ang = 0.32;
      for (let k = 0; k < n; k++) {
        const a = (k + 0.5) * s - g.L / 2, yy = Math.max(y, heightAt(t, x + dx * a, z + dz * a)) - y;
        const [u, v] = loc(a, 0), q = new THREE.BoxGeometry(g.W, 0.05, s - 0.05), f = new THREE.BoxGeometry(g.W + 0.05, 0.03, s - 0.01);
        for (const [G, col, d] of [[q, winter ? SNOW : PV, 0.03], [f, STEEL, 0]] as const) { G.rotateZ(ang); G.rotateY(rel); G.translate(u, y + yy + g.h + d, v); P.add(G, col); }
        for (const b of [-1, 1]) { const top = yy + g.h + b * Math.sin(ang) * g.W * 0.4, gy = heightAt(t, x + dx * a + dz * b * g.W * 0.4, z + dz * a - dx * b * g.W * 0.4) - y - 0.2; put(0.09, Math.max(0.1, top - gy), 0.09, b * g.W * 0.4, (top + gy) / 2, a, STEEL); }
      }
    } else if (g.k === 'tap') {
      put(g.W, 0.55, g.L, 0, 0.24, 0, shade(STONE, 0.86)); put(g.W - 0.2, 0.05, g.L - 0.22, 0, 0.5, 0, C(92, 116, 126));
      for (const s of [-1, 1]) { put(0.05, 0.4, 0.05, -g.W / 2 + 0.08, 0.72, s * 0.35, STEEL); put(0.24, 0.04, 0.04, -g.W / 2 + 0.2, 0.9, s * 0.35, STEEL); }
    } else if (g.k === 'roof') {
      for (const a of [-1, 1]) for (const b of [-1, 1]) put(0.13, g.h + b * 0.18, 0.13, b * (g.W / 2 - 0.12), (g.h + b * 0.18) / 2, a * (g.L / 2 - 0.12), POST);
      const n = Math.round((g.L + 0.6) / 0.24);
      for (let k = 0; k < n; k++) { const [u, v] = loc((k + 0.5) * 0.24 - (g.L + 0.6) / 2, 0), q = new THREE.BoxGeometry(g.W + 0.6, 0.05, 0.25); q.rotateZ(0.13); q.rotateY(rel); q.translate(u, y + g.h + 0.04 + (k % 2) * 0.03, v); P.add(q, winter ? SNOW : shade(TIN, k % 2 ? 1.04 : 0.86)); }
      put(0.7, 0.06, g.L - 1, 0, 0.72, 0, TOP.dark); for (const s of [-1, 1]) { put(0.28, 0.05, g.L - 1, s * 0.66, 0.43, 0, TOP.dark); put(1.4, 0.4, 0.08, 0, 0.21, s * (g.L / 2 - 0.9), shade(TOP.dark, 0.8)); }
    } else {
      put(g.W, g.h, g.L, 0, -0.45 - g.h / 2, 0, C(222, 220, 212));
      for (let k = 1; k < 4; k++) put(g.W + 0.03, g.h, 0.05, 0, -0.45 - g.h / 2, (k / 4 - 0.5) * g.L, C(176, 174, 168));
    }
  }
}
