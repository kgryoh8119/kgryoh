// ハイマツの株と、岩場の石の位置・大きさ。描画（render/props.ts・render/alpine.ts）と、ライチョウの居場所（party.ts）で同じものを使う。
// 4 m 間隔の格子に 1 つずつ、少しずらして置く（大きさ・割合は見た目で決めた推定）
import { S, trailDistAt, type Terrain } from './terrain.ts';
import { COVER } from './coverbands.ts';
import { hash2 } from './trees.ts';
import { siteRough } from './hutplace.ts';
import { onYard } from './yards.ts';
import { wetNoPlant } from './falls.ts';
import { bareAt, gareAt } from './bare.ts';
import { graniteAt } from './granite.ts';

export const SCRUB_SP = 4;

export interface Scrub {
  kind: 'pine' | 'rock';
  x: number;
  z: number;
  /** 向き（y の回転、rad） */
  rot: number;
  /** 大きさ（株の形 1 に対する倍率。横・高さ・奥行き） */
  sx: number;
  sy: number;
  sz: number;
  /** 15 m 格子の番号 */
  i: number;
}
/** 株の形（倍率 1 のとき）の、横と奥行きの半分 */
export const PINE_RX = 0.78, PINE_RZ = 0.58;

/** 格子 (gx, gz) の株・石。なければ null */
export function scrubAt(t: Terrain, gx: number, gz: number): Scrub | null {
  const x = (gx + hash2(gx, gz, 12)) * SCRUB_SP, z = (gz + hash2(gx, gz, 13)) * SCRUB_SP;
  if (x < 0 || z < 0 || x > t.width || z > t.depth) return null;
  const i = Math.min(t.nz - 1, Math.round(z / t.cell)) * t.nx + Math.min(t.nx - 1, Math.round(x / t.cell));
  const g = t.ground[i], r1 = hash2(gx, gz, 11);
  if (t.trailDist[i] < 2.5) return null;
  // 小屋の敷地（建物・テラス・ヘリポートのならした所）と裸地には、生やさない・置かない
  if (g !== S.HAIMATSU && g !== S.SCREE && g !== S.ROCK) return null;
  if (t.sites && siteRough(t.sites, x, z) < 0.6) return null;
  if (wetNoPlant(t, x, z, 1.8) || onYard(t, x, z) || gareAt(t, x, z) > 0.4 || (g === S.HAIMATSU && graniteAt(t, x, z) > 0.45)) return null;
  if (g === S.HAIMATSU && r1 < 0.72) {
    if (t.snow[i] > 0.6) return null; // 冬は雪の下
    // 小屋の前の砂れきの庭は、ふちまで株が入りこまない
    if (bareAt(t, x, z) > 0.02) return null;
    let s = 1.3 + 1.9 * hash2(gx, gz, 15);
    // 登山道に枝がかぶさらないように、道のそばの株は小さくする（道は刈り払われている）
    if (t.trailDist[i] < 14) {
      const room = trailDistAt(t, x, z) - 0.9;
      if (room < 0.9 * PINE_RX) return null;
      s = Math.min(s, room / PINE_RX);
    }
    return { kind: 'pine', x, z, rot: r1 * 30, sx: s, sy: s * (0.45 + 0.4 * hash2(gx, gz, 16)), sz: s * (0.8 + 0.4 * hash2(gx, gz, 19)), i };
  }
  // 沢の石の帯（coverbands.ts）は、大小の石が重なる
  const bed = t.shrub?.[i] === COVER.BED;
  if ((g === S.SCREE || g === S.ROCK) && r1 < (bed ? 0.85 : 0.3)) {
    const s = 0.4 + (bed ? 1.8 : 1.4) * hash2(gx, gz, 17) ** 2;
    if (bed && trailDistAt(t, x, z) < 1.1 + 0.6 * s) return null;
    return { kind: 'rock', x, z, rot: r1 * 50, sx: s, sy: s, sz: s, i };
  }
  return null;
}

/** (x, z) が、ハイマツの株や石の中（ふちから m 以内を含む）か */
export function inScrub(t: Terrain, x: number, z: number, m = 0): boolean {
  const cx = Math.floor(x / SCRUB_SP), cz = Math.floor(z / SCRUB_SP);
  for (let gz = cz - 1; gz <= cz + 1; gz++) for (let gx = cx - 1; gx <= cx + 1; gx++) {
    const b = scrubAt(t, gx, gz);
    if (!b) continue;
    const dx = x - b.x, dz = z - b.z;
    if (b.kind === 'rock') { if (Math.hypot(dx, dz) < 0.55 * b.sx + m) return true; continue; }
    const c = Math.cos(b.rot), s = Math.sin(b.rot);
    if (Math.hypot((dx * c - dz * s) / (PINE_RX * b.sx + m), (dx * s + dz * c) / (PINE_RZ * b.sz + m)) < 1) return true;
  }
  return false;
}
