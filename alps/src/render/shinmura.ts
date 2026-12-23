// 新村橋（架け替え前の吊り橋）の形：コンクリートの塔 2 基、黒ずんだ主ケーブルと 2 m おきの吊り材、赤茶に塗った鉄の柱と 3 本のワイヤーの欄干、
// 横張りの古い床板と、その上に渡した 3 本の歩み板、さびた管をかぶせた控えのケーブル。
// 位置と寸法は sim/shinmura.ts。写真は形の参考だけに使い、塔の銘板と案内板は作らない
import * as THREE from 'three';
import { SHI, shiDeckY, shiShore, shiXZ, type Shinmura } from '../sim/shinmura.ts';
import type { Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { carpenter } from './kappabashi.ts';
import type { Buf, V3 } from './landmarks.ts';

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const CONC = C(150, 146, 134), CONC_D = C(112, 108, 98), STEEL = C(110, 70, 62), STEEL_D = C(82, 54, 48), RUST = C(112, 82, 64);
const PLANK = C(148, 140, 126), PLANK_D = C(112, 104, 92), WALK = C(170, 156, 134), CABLE = C(70, 72, 74), WIRE = C(142, 146, 146), CLAMP = C(156, 160, 162), SNOW = C(232, 238, 244);
const GRAVEL = [C(218, 216, 208), C(196, 194, 188), C(172, 172, 170)];

export function buildShinmura(b: Buf, K: Shinmura, t: Terrain, lod: 0 | 1, surf: (x: number, z: number) => number) {
  const winter = t.season.id === 'winter', hi = lod === 1, top = (c: THREE.Color) => (winter ? SNOW : c);
  const P = (u: number, y: number, v: number): V3 => { const [x, z] = shiXZ(u, v); return [x, y, z]; };
  const U = (k: number): V3 => [SHI.dx * k, 0, SHI.dz * k], W = (k: number): V3 => [-SHI.dz * k, 0, SHI.dx * k], Y = (k: number): V3 => [0, k, 0];
  const gy = (u: number, v: number) => { const [x, z] = shiXZ(u, v); return surf(x, z); };
  const { stone } = carpenter(b, hi);
  const L = SHI.len, n = SHI.panels, hw = SHI.w / 2, deck = shiDeckY, at = (i: number) => (L * i) / n;
  const beam = (a: number, c: number, y: number, v: number, h: number, r: number, col: THREE.Color, k = 1) => {
    const p = P(a, deck(a) + y, v), q = P(c, deck(c) + y, v);
    b.box([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], [(q[0] - p[0]) / 2, (q[1] - p[1]) / 2, (q[2] - p[2]) / 2], Y(h), W(r), col, k, true);
  };

  // ---- 床：横張りの板（少しすき間がある）と、その上の 3 本の歩み板。下に縦桁と、2 m おきの横桁
  const step = hi ? 1 : 4;
  for (let i = 0; i < n; i += step) {
    const a = at(i), c = at(Math.min(n, i + step));
    for (const s of [-1, 1]) beam(a, c, -0.21, s * 0.42, 0.09, 0.04, STEEL_D);
    if (!hi) b.quad(P(a, deck(a), -hw), P(a, deck(a), hw), P(c, deck(c), hw), P(c, deck(c), -hw), top(PLANK));
    else for (const v of [-0.36, 0.02, 0.36]) { const r = hash2(i, Math.round(v * 9) + 8, 151); beam(a + 0.01, c - 0.01, 0.018, v + 0.03 * (hash2(i >> 1, 3, 151) - 0.5), 0.018, 0.115, top(WALK), 0.86 + 0.24 * r); }
  }
  if (hi) {
    const m = Math.round(L / 0.22);
    for (let i = 0; i < m; i++) {
      const u = (L * (i + 0.5)) / m, r = hash2(i, 5, 152);
      b.box(P(u, deck(u) - 0.045, 0.05 * (hash2(i, 7, 152) - 0.5)), U(L / m / 2 - 0.016), Y(0.04), W(hw + 0.08), top(r > 0.75 ? PLANK_D : PLANK), 0.82 + 0.3 * hash2(i, 6, 152));
    }
    for (let i = 1; i < n; i++) b.box(P(at(i), deck(at(i)) - 0.32, 0), U(0.05), Y(0.05), W(0.98), STEEL, 0.9, true);
  }

  // ---- 欄干：赤茶の鉄の柱に、たるんだワイヤーを 3 本通す
  const wires = [1.05, 0.68, 0.3];
  for (const s of [-1, 1]) for (let i = 0; i <= n; i += hi ? 1 : 2) {
    const u = clampEnd(at(i)), v = s * SHI.railV;
    b.box(P(u, deck(u) + SHI.railH / 2 - 0.12, v), U(0.05), Y(SHI.railH / 2 + 0.12), W(0.05), STEEL, 0.92 + 0.16 * hash2(i, s + 2, 153));
    if (i + (hi ? 1 : 2) > n) continue;
    const c = clampEnd(at(i + (hi ? 1 : 2))), m = (u + c) / 2;
    for (const h of hi ? wires : [0.98, 0.45]) {
      const slack = 0.03 + 0.06 * hash2(i, Math.round(h * 10) + s, 154), a = P(u, deck(u) + h, v), d = P(c, deck(c) + h, v);
      if (hi) { const q = P(m, deck(m) + h - slack, v); b.bar(a, q, 0.009, WIRE, 0.8); b.bar(q, d, 0.009, WIRE, 0.8); } else b.bar(a, d, 0.014, WIRE, 0.7);
    }
  }
  function clampEnd(u: number) { return Math.min(L - 0.08, Math.max(0.08, u)); }

  // ---- 塔：頭ほど細いコンクリートの柱 2 本と、横梁 2 本。根元に台
  const H = SHI.towerH, ends = [{ u: -0.5, y: K.y0, s: -1 }, { u: L + 0.5, y: K.y1, s: 1 }];
  const legHalf = (h: number) => SHI.foot + ((SHI.top - SHI.foot) * h) / H, du = (h: number) => 0.4 - (0.13 * h) / H;
  for (const E of ends) {
    for (const s of [-1, 1]) {
      const ring = (h: number): V3[] => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, c]) => P(E.u + a * du(h), E.y + h, s * SHI.legV + c * legHalf(h)));
      const cuts = hi ? [-0.3, 1.8, 3.6, 5.4, H] : [-0.3, H];
      for (let j = 1; j < cuts.length; j++) { const p = ring(cuts[j - 1]), q = ring(cuts[j]); for (let i = 0; i < 4; i++) { const e = (i + 1) % 4; b.quad(p[i], q[i], q[e], p[e], CONC, (i & 1 ? 0.92 : 1) * (0.92 + 0.1 * hash2(j, i + (s > 0 ? 7 : 0), 155))); } }
      const q = ring(H); b.quad(q[0], q[1], q[2], q[3], top(CONC));
      // 型枠の継ぎ目の線
      if (hi) for (const h of [1.8, 3.6, 5.4]) b.box(P(E.u, E.y + h, s * SHI.legV), U(du(h) + 0.004), Y(0.012), W(legHalf(h) + 0.004), CONC_D);
      // ケーブルの受け台
      b.box(P(E.u, E.y + H + 0.06, s * SHI.legV), U(0.22), Y(0.06), W(0.12), STEEL_D); b.box(P(E.u, E.y + H + 0.16, s * SHI.legV), U(0.13), Y(0.08), W(0.07), CABLE);
    }
    for (const h of SHI.beams) b.box(P(E.u, E.y + h, 0), U(0.2), Y(0.2), W(SHI.legV - legHalf(h) + 0.05), CONC, 0.94, true);
    // 台：川の側は橋台の壁
    const back = E.u + E.s * (SHI.land - 0.5), front = E.u - E.s * 0.42, low = 3.2;
    b.box(P((back + front) / 2, E.y - low / 2, 0), U(Math.abs(back - front) / 2), Y(low / 2), W(SHI.landV), top(CONC_D), 1.06);
  }

  // ---- 主ケーブル（よった鋼）・吊り材・控え
  const mid = deck(L / 2) + 1.3, ua = ends[0].u, ub = ends[1].u, cable = (u: number) => {
    const f = (u - ua) / (ub - ua), q = 4 * f * (1 - f), a = K.y0 + H + 0.24, c = K.y1 + H + 0.24;
    return { y: a + (c - a) * f - ((a + c) / 2 - mid) * q, v: SHI.legV - 0.5 * q };
  };
  for (const s of [-1, 1]) {
    const m = hi ? 64 : 18, pts: V3[] = [];
    for (let i = 0; i <= m; i++) { const u = ua + ((ub - ua) * i) / m, q = cable(u); pts.push(P(u, q.y, s * q.v)); }
    if (hi) b.tube(pts, pts.map(() => 0.032), 6, CABLE); else for (let i = 0; i < m; i++) b.bar(pts[i], pts[i + 1], 0.04, CABLE);
    for (let i = 1; i < n; i += hi ? 1 : 3) {
      const u = at(i), q = cable(u), y = deck(u) - 0.28;
      b.bar(P(u, y, s * 0.94), P(u, q.y, s * q.v), hi ? 0.009 : 0.013, WIRE, 0.95);
      if (!hi) continue;
      b.box(P(u, q.y - 0.02, s * q.v), U(0.045), Y(0.1), W(0.04), CLAMP);
      // 下の端のねじの締め具と、さびた留め金
      const f = Math.min(0.45, 0.4 / Math.max(0.5, q.y - y)); b.bar(P(u, y, s * 0.94), P(u, y + (q.y - y) * f, s * (0.94 + (q.v - 0.94) * f)), 0.02, RUST);
      b.box(P(u, y - 0.03, s * 0.93), U(0.07), Y(0.05), W(0.07), STEEL);
    }
    for (const E of ends) {
      const uu = E.s < 0 ? -SHI.anchor : L + SHI.anchor, va = s * SHI.anchorV, g = gy(uu, va), a = P(E.u, E.y + H + 0.24, s * SHI.legV), c = P(uu, g + 0.2, va), w = (f: number): V3 => [c[0] + (a[0] - c[0]) * f, c[1] + (a[1] - c[1]) * f, c[2] + (a[2] - c[2]) * f];
      if (hi) b.tube([a, c], [0.032, 0.032], 6, WIRE); else b.bar(a, c, 0.04, WIRE);
      if (hi) { b.tube([w(-0.02), w(0.045)], [0.1, 0.1], 8, RUST); for (const f of [0.09, 0.14, 0.19]) b.box(w(f), U(0.05), Y(0.06), W(0.06), CLAMP, 0.7); }
      b.box(P(uu + E.s * 0.35, g - 0.2, va), U(0.45), Y(0.3), W(0.4), CONC_D);
    }
  }

  // ---- 川原の白い石と、水の中の石
  if (hi && !winter) {
    let id = 0;
    for (let v = -48; v <= 48; v += 1.05) for (let u = -16; u <= 76; u += 1.05) {
      id++;
      const r = hash2(id, 3, 156);
      if (r > 0.24) continue;
      const [x, z] = shiXZ(u + 0.9 * (hash2(id, 1, 156) - 0.5), v + 0.9 * (hash2(id, 2, 156) - 0.5)), s = shiShore(x, z);
      if (!s || s.k < 0.6) continue;
      const y = surf(x, z);
      if (s.gravel > 0.5) stone(x, y + 0.02, z, 0.08 + 0.32 * hash2(id, 6, 156) ** 2.4, id, GRAVEL[id % 3], 0.6);
      else if (s.water > 0.5 && r < 0.05) stone(x, y - 0.02, z, 0.16 + 0.28 * hash2(id, 7, 156), id, GRAVEL[1 + (id % 2)], 0.55);
    }
  }
}
