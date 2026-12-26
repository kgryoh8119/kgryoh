// 帯（coverbands.ts）の中の、背の低い木のやぶと、草の丸い株。3.2 m 間隔の格子に 1 つずつ（密度と大きさは写真の見た目から決めた推定）
import { S, insideHut, trailDistAt, type Terrain } from './terrain.ts';
import { bandAt, inClump, tuftK } from './coverbands.ts';
import { landAt } from './land.ts';
import { hash2 } from './trees.ts';
import { gareAt } from './bare.ts';
import { onYard } from './yards.ts';
import { wetNoPlant } from './falls.ts';
import { siteRough } from './hutplace.ts';

export const THICKET_SP = 3.2;
export interface Thicket {
  x: number;
  z: number;
  /** 横・高さ・奥行き（m） */
  w: number;
  h: number;
  d: number;
  /** 草の株（木のやぶでない） */
  tuft: boolean;
  /** 15 m 格子の番号 */
  i: number;
}
/** 道の線から枝先までの、いちばん近い所（m）。踏み跡の幅の半分と、枝がせまる 0.6 m */
const REACH = 1.2;

export function thicketAt(t: Terrain, gx: number, gz: number): Thicket | null {
  const x = (gx + 0.15 + 0.7 * hash2(gx, gz, 91)) * THICKET_SP, z = (gz + 0.15 + 0.7 * hash2(gx, gz, 92)) * THICKET_SP;
  if (x < 4 || z < 4 || x > t.width - 4 || z > t.depth - 4) return null;
  const hit = bandAt(t, x, z);
  if (!hit || hit.over > 0) return null;
  if (hit.b.kind === 'shrub' && landAt(t, x, z) >= 0) return null; // 細かい区分のある所は land.ts の株
  const i = Math.round(z / t.cell) * t.nx + Math.round(x / t.cell), g = t.ground[i], y = t.h[i], r = hash2(gx, gz, 93), q = hash2(gx, gz, 98), { b } = hit;
  if (g === S.WATER || (g === S.ROCK && b.kind !== 'stony')) return null;
  const [lo, hi] = b.h ?? [1, 2.5];
  let p = 0, h = lo + (hi - lo) * q, w = 1.7 + 1.7 * hash2(gx, gz, 97), tuft = false;
  switch (b.kind) {
    case 'shrub': p = 0.78; h *= 0.8; break;
    case 'stony': p = 0.36; break;
    case 'clump': p = inClump(x, z, y) ? 0.9 : 0.02; h = 0.8 + 1.4 * q; break;
    case 'scree': p = 0.03; h = 0.7 + 0.8 * q; break;
    case 'riverbed': p = 0.03; h = 0.5 + 0.6 * q; w *= 0.6; break;
    case 'openwood': p = 0.12; h = 0.9 + 1.3 * q; break;
    case 'firebreak': p = 0.1; h = 0.5 + 0.7 * q; w *= 0.6; break;
    case 'tuft': p = 0.95 * tuftK(y); tuft = true; w = 0.5 + 1.5 * hash2(gx, gz, 97) ** 1.5; h = w * (0.36 + 0.16 * q); break;
    default: return null;
  }
  if (r > p || t.snow[i] > (h > 1.5 ? 0.55 : 0.2)) return null;
  // 道には、枝先だけがせまる
  const near = t.trailDist[i] < 16 ? trailDistAt(t, x, z) : 99;
  if (near < REACH + 0.4) return null;
  w = Math.min(w, (near - REACH) * 2);
  if (w < (tuft ? 0.3 : 0.7)) return null;
  h = Math.min(h, w * 1.1);
  if (t.huts.some((hb) => insideHut(hb, x, z, w / 2 + 1.5)) || onYard(t, x, z) || gareAt(t, x, z) > 0.3 || wetNoPlant(t, x, z, 1) || (t.sites && siteRough(t.sites, x, z) < 0.7)) return null;
  return { x, z, w, h, d: Math.min(w * (0.8 + 0.4 * hash2(gx, gz, 90)), (near - REACH) * 2), tuft, i };
}
