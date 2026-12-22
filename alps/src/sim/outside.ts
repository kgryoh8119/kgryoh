// 地図の端の外（指示書 18-9）：歩けない範囲の外の 600 m を、100 m 間隔の本物の標高と、端の高さをなめらかにつないで埋める。
// 高さは国土地理院の標高（near.bin）。細かい起伏・木の 1 本ずつの位置と種類は推定（端の植生をそのまま続ける）
import { smoothstep } from './noise.ts';
import { heightBase, S, type Terrain } from './terrain.ts';
import type { RingData } from './data.ts';

/** 端の外に作る幅（m） */
export const APRON = 600;

/** 端の外へ、どれだけ離れているか（m。中なら 0） */
export const outDist = (t: Terrain, x: number, z: number) => Math.hypot(Math.max(0, -x, x - t.width), Math.max(0, -z, z - t.depth));

/** 粗い地形の高さ（描いている三角形と同じ補間） */
export function ringY(r: RingData, x: number, z: number): number {
  const fx = Math.min(Math.max((x - r.x0) / r.cell, 0), r.n - 1.001), fz = Math.min(Math.max((z - r.z0) / r.cell, 0), r.n - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * r.n + i;
  const h = (q: number) => (r.h[q] < 0 ? -2 : r.h[q]);
  const a = h(k), b = h(k + 1), c = h(k + r.n), d = h(k + r.n + 1);
  return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

/** 粗い地形の高さをなめらかな曲面で補間（折れ目を出さない） */
function ringSmooth(r: RingData, x: number, z: number): number {
  const fx = Math.min(Math.max((x - r.x0) / r.cell, 1), r.n - 2.001), fz = Math.min(Math.max((z - r.z0) / r.cell, 1), r.n - 2.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const cr = (a: number, b: number, c: number, d: number, k: number) => b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)));
  const row = (q: number) => { const o = q * r.n + i, h = r.h; return cr(h[o - 1], h[o], h[o + 1], h[o + 2], u); };
  return cr(row(j - 1), row(j), row(j + 1), row(j + 2), v);
}

/** 端の外の地面の高さ。端では中の地形と、600 m 先では粗い地形とぴったり合う */
export function outsideY(t: Terrain, r: RingData, x: number, z: number): number {
  const d = outDist(t, x, z);
  if (d <= 0) return heightBase(t, x, z);
  if (d >= APRON) return ringY(r, x, z);
  const bx = Math.min(Math.max(x, 0), t.width), bz = Math.min(Math.max(z, 0), t.depth);
  const step = heightBase(t, bx, bz) - ringSmooth(r, bx, bz), far = smoothstep(APRON * 0.6, APRON, d);
  const base = ringSmooth(r, x, z), bump = 2.2 * t.noiseA(x / 47, z / 47) + 0.7 * t.noiseB(x / 17, z / 17);
  return base + (ringY(r, x, z) - base) * far + step * (1 - smoothstep(0, 350, d)) + bump * smoothstep(0, 80, d) * (1 - far);
}

/** 端の外でいちばん近い、中の格子の番号 */
export function edgeCell(t: Terrain, x: number, z: number): number {
  return Math.min(t.nz - 1, Math.max(0, Math.round(z / t.cell))) * t.nx + Math.min(t.nx - 1, Math.max(0, Math.round(x / t.cell)));
}

/** 端の外が森か。道・川・広場は端から 150 m ほどまで続け、その先は森にする */
export function outsideForest(t: Terrain, x: number, z: number, y: number, slope: number): boolean {
  if (y + t.region.vegShift > 2380 || slope > 1.25) return false;
  const g = t.ground[edgeCell(t, x, z)];
  return g === S.FOREST || outDist(t, x, z) > 110 + 60 * t.noiseA(x / 60, z / 60);
}
