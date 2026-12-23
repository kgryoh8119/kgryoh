// 崖の印と難所のしま模様を、地図に描く（指示書 19-4）。色ではなく形で分かるように、濃い線に白いふちを付ける
import { cliffMarks } from '../sim/cliffmarks.ts';
import type { Terrain } from '../sim/terrain.ts';
import { zoneLevels } from '../sim/zones.ts';

/** くしの間隔（画面の上の px。広い範囲の地図ではまばらに）と、これより広い範囲の地図には出さない縮尺（m/px） */
const gapOf = (mpp: number) => (mpp < 7 ? 12 : 15);
export const CLIFF_MPP = 14;

interface View { x0: number; z0: number; x1: number; z1: number; X: (x: number) => number; Z: (z: number) => number; /** 1 px の m */ mpp: number; /** 線の太さと大きさの倍率 */ u: number }

/** 崖：横線から下り側へ歯が 3 本 */
export function drawCliffs(g: CanvasRenderingContext2D, t: Terrain, v: View, ink = '#1a1210', halo = 'rgba(255,255,255,.6)') {
  if (v.mpp / v.u > CLIFF_MPP) return;
  const gap = gapOf(v.mpp / v.u) * v.u, L = 5.4 * v.u, T = 4.8 * v.u;
  g.save();
  g.setLineDash([]); g.lineCap = 'butt'; g.lineJoin = 'miter';
  g.beginPath();
  for (const m of cliffMarks(t, v.x0, v.z0, v.x1, v.z1, gap * v.mpp)) {
    const a = v.X(m.x), b = v.Z(m.z), sx = -m.dz * L, sz = m.dx * L, hx = m.dx * T, hz = m.dz * T, ox = a - hx / 2, oz = b - hz / 2;
    g.moveTo(ox - sx, oz - sz); g.lineTo(ox + sx, oz + sz);
    for (const k of [-0.72, 0, 0.72]) { g.moveTo(ox + sx * k, oz + sz * k); g.lineTo(ox + sx * k + hx, oz + sz * k + hz); }
  }
  g.strokeStyle = halo; g.lineWidth = 2.8 * v.u; g.stroke();
  g.strokeStyle = ink; g.lineWidth = 1.3 * v.u; g.stroke();
  g.restore();
}

/** ヘルメット必携の難所：道に濃いしま模様を重ねる */
export function drawZones(g: CanvasRenderingContext2D, t: Terrain, v: View, ink = '#1a1210') {
  if (v.mpp / v.u > CLIFF_MPP) return;
  const lv = zoneLevels(t);
  g.save();
  g.lineCap = 'butt'; g.lineJoin = 'round'; g.strokeStyle = ink; g.lineWidth = 4.5 * v.u; g.setLineDash([2.2 * v.u, 3.6 * v.u]);
  g.beginPath();
  for (const tr of t.trails) {
    let on = false;
    tr.pts.forEach((p, i) => {
      const inn = lv[tr.node0 + i] === 2 && p.x > v.x0 && p.x < v.x1 && p.z > v.z0 && p.z < v.z1;
      if (inn) { if (on) g.lineTo(v.X(p.x), v.Z(p.z)); else g.moveTo(v.X(p.x), v.Z(p.z)); }
      on = inn;
    });
  }
  g.stroke();
  g.restore();
}
