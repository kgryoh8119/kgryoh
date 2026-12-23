// 穂高橋・田代橋の形：木肌の化粧板を張った桁、茶色の角柱（頭に金具）と丸太ふうの手すり、平らな舗装の床。
// 位置と寸法は sim/tashiro.ts。写真は形の参考だけに使い、橋の名前の板は作らない
import * as THREE from 'three';
import { TAS, TAS_SPANS, tasXZ } from '../sim/tashiro.ts';
import type { Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import type { Buf, V3 } from './landmarks.ts';

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const POST = C(112, 74, 58), RAIL = C(132, 96, 78), LOW = C(92, 62, 50), CAP = C(168, 168, 164), SIDE = C(128, 118, 106), EDGE = C(96, 92, 86), DECK = C(188, 180, 164), SNOW = C(232, 238, 244), CONC = C(150, 146, 138);

export function buildTashiro(b: Buf, t: Terrain, lod: 0 | 1, surf: (x: number, z: number) => number) {
  const winter = t.season.id === 'winter', hi = lod === 1, hw = TAS.w / 2, y = TAS.y;
  TAS_SPANS.forEach((s, k) => {
    const P = (u: number, h: number, v: number): V3 => { const [x, z] = tasXZ(s, u, v); return [x, h, z]; };
    const U = (d: number): V3 => [s.dx * d, 0, s.dz * d], W = (d: number): V3 => [-s.dz * d, 0, s.dx * d], Y = (d: number): V3 => [0, d, 0];
    const L = s.len, m = L / 2;
    // 床と桁。桁の側面は、縦の細い板を並べた木肌
    b.box(P(m, y - 0.1, 0), U(m + 0.4), Y(0.1), W(hw - 0.05), winter ? SNOW : DECK, 1);
    for (const v of [-1, 1]) {
      b.box(P(m, y - 0.02, v * (hw - 0.06)), U(m + 0.4), Y(0.13), W(0.2), winter ? SNOW : EDGE, 1);
      if (!hi) { b.box(P(m, y - 0.2 - TAS.girder / 2, v * (hw - 0.12)), U(m), Y(TAS.girder / 2), W(0.07), SIDE, 0.92); continue; }
      const n = Math.round(L / 0.3);
      for (let i = 0; i < n; i++) b.box(P((L * (i + 0.5)) / n, y - 0.2 - TAS.girder / 2, v * (hw - 0.12)), U(L / n / 2 - 0.008), Y(TAS.girder / 2), W(0.07), SIDE, 0.78 + 0.3 * hash2(i, k * 7 + v, 181));
      b.box(P(m, y - 0.2 - TAS.girder, v * (hw - 0.12)), U(m), Y(0.05), W(0.1), EDGE, 0.8);
    }
    // 両端の橋台
    for (const u of [-0.5, L + 0.5]) { const g = Math.min(surf(...tasXZ(s, u, 0)) - 2.6, y - 3.4); b.box(P(u, (y - 0.24 + g) / 2, 0), U(0.75), Y((y - 0.24 - g) / 2), W(hw + 0.15), CONC, 0.9); }
    // 欄干：角柱・頭の金具・丸太ふうの手すりと、下の 2 本の横木
    const n = Math.round(L / TAS.post);
    for (const v of [-1, 1]) {
      const at = v * (hw - 0.16);
      for (let i = 0; i <= n; i++) {
        const u = 0.12 + ((L - 0.24) * i) / n;
        b.box(P(u, y + TAS.railH / 2 + 0.05, at), U(0.085), Y(TAS.railH / 2 + 0.05), W(0.085), POST, 0.9 + 0.2 * hash2(i, k + v * 3, 182));
        if (hi) b.box(P(u, y + TAS.railH + 0.12, at), U(0.1), Y(0.025), W(0.1), winter ? SNOW : CAP, 1);
      }
      b.bar(P(0.1, y + TAS.railH - 0.08, at), P(L - 0.1, y + TAS.railH - 0.08, at), 0.075, winter ? SNOW : RAIL, 1);
      for (const h of [0.62, 0.28]) b.box(P(m, y + h, at), U(m - 0.1), Y(0.06), W(0.035), LOW, 1);
    }
  });
}
