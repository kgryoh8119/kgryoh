// 足もとの四角の中の車道・林道の帯。
// 曲がりをなめらかにし、幅を 6 つに割って地面に沿わせ、ふちは路肩の土の色で地面の下へ沈める（端が四角く切れて浮かないように）。
// 道の終わりは細く丸める。幅は今までと同じ 3 m ほど（実際の幅は推定）。
// 区間の表（ways.ts）で形を決めた所：track は落ち葉のまじる砂利の林道、path は細い土の道
import * as THREE from 'three';
import { clamp } from '../sim/noise.ts';
import { onPlaza, plazaIn } from '../sim/landmarks.ts';
import { laneBack, laneWet, spanWalkY } from '../sim/spans.ts';
import type { Terrain, Trail, TrailPt } from '../sim/terrain.ts';
import { wayAt } from '../sim/ways.ts';

export interface RibbonOut { pos: number[]; nor: number[]; cols: number[]; idx: number[] }

const HALF = 1.5, STEP = 1.5;
/** 横の位置（m）と、地面からの高さ（m） */
const CROSS: [number, number][] = [[-HALF - 0.55, -0.14], [-HALF, 0.05], [-0.75, 0.07], [0, 0.08], [0.75, 0.07], [HALF, 0.05], [HALF + 0.55, -0.14]];
const N = CROSS.length;
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const ASPHALT = C(122, 121, 117), SHOULDER = C(120, 108, 84), GRAVEL = C(150, 138, 116), SNOW = C(220, 222, 228), DIRT = C(112, 90, 64), LEAF = C(146, 100, 58);

/** 車道の折れ線の角を丸めた曲線（点は必ず通る）。P[i]〜P[i+1] の、割合 u（0〜1）の位置と向き */
export function roadAt(P: readonly Pick<TrailPt, 'x' | 'z'>[], i: number, u: number): { x: number; z: number; dx: number; dz: number } {
  const p1 = P[i], p2 = P[i + 1], p0 = P[Math.max(0, i - 1)], p3 = P[Math.min(P.length - 1, i + 2)];
  const L = Math.hypot(p2.x - p1.x, p2.z - p1.z);
  const tan = (a: typeof p1, b: typeof p1) => { const l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [((b.x - a.x) / l) * L, ((b.z - a.z) / l) * L]; };
  const [ax, az] = tan(p0, p2), [bx, bz] = tan(p1, p3), u2 = u * u, u3 = u2 * u;
  const h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = 3 * u2 - 2 * u3, h3 = u3 - u2;
  const d0 = 6 * u2 - 6 * u, d1 = 3 * u2 - 4 * u + 1, d3 = 3 * u2 - 2 * u;
  const dx = d0 * p1.x + d1 * ax - d0 * p2.x + d3 * bx, dz = d0 * p1.z + d1 * az - d0 * p2.z + d3 * bz, l = Math.hypot(dx, dz) || 1;
  return { x: h0 * p1.x + h1 * ax + h2 * p2.x + h3 * bx, z: h0 * p1.z + h1 * az + h2 * p2.z + h3 * bz, dx: dx / l, dz: dz / l };
}

export function addRoads(
  t: Terrain, out: RibbonOut, inNear: (x: number, z: number, m?: number) => boolean,
  surf: (x: number, z: number) => number, skip: (x: number, z: number) => boolean,
) {
  const roads = t.trails.filter((tr) => tr.kind !== 'path');
  // ほかの車道とつながっている端は丸めない（登山道につながる端は細くする）
  const joined = (tr: Trail, x: number, z: number) => roads.some((q) => q !== tr && q.pts.some((p) => Math.abs(p.x - x) < 3 && Math.abs(p.z - z) < 3));
  for (const tr of roads) {
    const ways = t.ways.filter((w) => w.trail === tr.id);
    const P = laneBack(t.spans, tr.pts), hard = tr.kind === 'road' && !tr.name.includes('明神'); // 上高地の明神のまわりの道は土と砂利
    let prev = -1, end0: boolean | null = null, end1: boolean | null = null;
    for (let i = 0; i + 1 < P.length; i++) {
      const p1 = P[i], p2 = P[i + 1];
      if (!inNear(p1.x, p1.z, 3) || !inNear(p2.x, p2.z, 3)) { prev = -1; continue; }
      if (p1.feat === 'board' && p2.feat === 'board') { prev = -1; continue; } // 木道は trail.ts
      const L = Math.hypot(p2.x - p1.x, p2.z - p1.z), n = Math.max(1, Math.ceil(L / STEP));
      for (let k = prev < 0 ? 0 : 1; k <= n; k++) {
        const u = k / n, { x, z, dx, dz } = roadAt(P, i, u);
        // 行き止まりの端：3 m で細く
        let w = 1;
        if (i === 0 && u * L < 3) { end0 ??= !joined(tr, P[0].x, P[0].z); if (end0) w = Math.sqrt(clamp((u * L) / 3, 0.01, 1)); }
        if (i === P.length - 2 && (1 - u) * L < 3) { end1 ??= !joined(tr, p2.x, p2.z); if (end1) w = Math.min(w, Math.sqrt(clamp(((1 - u) * L) / 3, 0.01, 1))); }
        if (skip(x, z) || onPlaza(t, x, z) || laneWet(t.spans, x, z) || spanWalkY(t.spans, x, z) !== null) { prev = -1; continue; }
        const way = ways.length ? wayAt(ways, p1.s + (p2.s - p1.s) * u) : undefined, dirt = way?.form === 'path', leaf = way?.form === 'track', paved = hard && !way;
        if (dirt) w *= (way.hw ?? 0.5) / HALF;
        const base = out.pos.length / 3;
        const ci = clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1), snow = t.snow[ci] > 0.25;
        const sink = plazaIn(t, x, z) * 0.2;
        for (let q = 0; q < N; q++) {
          const edge = q === 0 || q === N - 1, o = dirt && edge ? CROSS[q === 0 ? 1 : N - 2][0] * w + (q ? 0.4 : -0.4) : CROSS[q][0] * w, vx = x - dz * o, vz = z + dx * o;
          const m = 0.94 + 0.1 * t.noiseB(vx / 2.7, vz / 2.7) + (paved ? 0 : 0.06 * t.noiseA(vx / 1.3, vz / 1.3));
          // 林道は、まん中とふちが土と草、わだちが砂利
          const c = snow ? SNOW : edge ? SHOULDER : dirt ? DIRT : paved ? ASPHALT : GRAVEL, k = m * (!paved && !dirt && q === 3 ? 0.86 : 1);
          // 落ち葉：まん中とふちに多い
          const f = leaf && !snow ? clamp(t.noiseB(vx / 1.9 + 7, vz / 1.9) * 1.6 - (q === 3 || edge || q === 1 || q === N - 2 ? 0.45 : 0.85), 0, 0.6) : 0;
          out.pos.push(vx, surf(vx, vz) + CROSS[q][1] - sink, vz); out.nor.push(0, 1, 0); out.cols.push((c.r + (LEAF.r - c.r) * f) * k, (c.g + (LEAF.g - c.g) * f) * k, (c.b + (LEAF.b - c.b) * f) * k);
          if (prev >= 0 && q) out.idx.push(prev + q - 1, prev + q, base + q - 1, prev + q, base + q, base + q - 1);
        }
        prev = base;
      }
    }
  }
}
