// ハイマツの株と、岩場の石の位置・大きさ。描画（render/props.ts・render/alpine.ts）と、ライチョウの居場所（party.ts）で同じものを使う。
// 4 m 間隔の格子に 1 つずつ、少しずらして置く（大きさ・割合は見た目で決めた推定）
import { S, trailDistAt, type Terrain } from './terrain.ts';
import { COVER } from './coverbands.ts';
import { hash2 } from './trees.ts';
import { siteRough } from './hutplace.ts';
import { onYard } from './yards.ts';
import { wetNoPlant } from './falls.ts';
import { bareAt, gareAt, stonyAt } from './bare.ts';
import { spanWater } from './spans.ts';
import { graniteAt, jonenBoulders } from './granite.ts';
import { inCanopy, LAND, landAt } from './land.ts';
import { SUGO, sugoKind } from './sugoroku.ts';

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
  /** 岩が積み重なる尾根（前常念岳）。まわりに小さめの岩も描く */
  heap?: boolean;
}
/** 株の形（倍率 1 のとき）の、横と奥行きの半分 */
export const PINE_RX = 0.78, PINE_RZ = 0.58;

/** 格子 (gx, gz) の株・石。なければ null */
export function scrubAt(t: Terrain, gx: number, gz: number): Scrub | null {
  const x = (gx + hash2(gx, gz, 12)) * SCRUB_SP, z = (gz + hash2(gx, gz, 13)) * SCRUB_SP;
  if (x < 0 || z < 0 || x > t.width || z > t.depth) return null;
  const i = Math.min(t.nz - 1, Math.round(z / t.cell)) * t.nx + Math.min(t.nx - 1, Math.round(x / t.cell));
  const r1 = hash2(gx, gz, 11), sk = sugoKind(t, x, z);
  // 双六岳の台地：小石とハイマツの境は、15 m 格子より細かく
  const g = sk === SUGO.NONE || t.ground[i] === S.WATER ? t.ground[i] : sk === SUGO.STONE ? S.SCREE : sk === SUGO.PINE ? S.HAIMATSU : S.MEADOW;
  // 広い川原：角の取れた石が一面に。大きい石は少ない。道と流れの上は空ける
  if (r1 < 0.8 && stonyAt(t, x, z)) {
    const s = 0.5 + 1.7 * hash2(gx, gz, 17) ** 2.4;
    if (trailDistAt(t, x, z) < 0.9 + 0.6 * s || t.huts.some((h) => Math.hypot(h.x - x, h.z - z) < h.hw + h.hd + 3) || spanWater(t.spans, x, z) !== null) return null;
    return { kind: 'rock', x, z, rot: r1 * 50, sx: s, sy: s, sz: s * (0.7 + 0.3 * hash2(gx, gz, 16)), i };
  }
  // 細かい区分のある所（木曽駒のカールと稜線）：岩壁から落ちた白い石が、草の中に点々と、石の区分では一面に
  const lk = r1 < 0.8 && g !== S.FOREST && g !== S.WATER ? landAt(t, x, z) : -1;
  const sand = lk >= 0 && graniteAt(t, x, z) > 0.4;
  if (sand || lk === LAND.GRASS || lk === LAND.STONE) {
    if (r1 >= (sand ? 0.4 : lk === LAND.STONE ? 0.8 : 0.24) || t.snow[i] > 0.6) return null;
    const s = 0.3 + (lk === LAND.STONE ? 1.3 : 1.7) * hash2(gx, gz, 17) ** 3.2;
    if (trailDistAt(t, x, z) < 1.2 + 0.6 * s || wetNoPlant(t, x, z, 1.8) || onYard(t, x, z) || (t.sites && siteRough(t.sites, x, z) < 0.6)) return null;
    return { kind: 'rock', x, z, rot: r1 * 50, sx: s, sy: s * 0.85, sz: s * (0.75 + 0.35 * hash2(gx, gz, 16)), i };
  }
  if (lk >= 0) return null; // 低木とハイマツは land.ts の株
  // 岩が積み重なる尾根では、道のすぐわきまで岩（道からの離れは、下で岩ごとに見る）
  if (t.trailDist[i] < 2.5 && !((g === S.SCREE || g === S.ROCK) && jonenBoulders(t, x, z))) return null;
  // 小屋の敷地（建物・テラス・ヘリポートのならした所）と裸地には、生やさない・置かない
  if (g !== S.HAIMATSU && g !== S.SCREE && g !== S.ROCK) return null;
  if (t.sites && siteRough(t.sites, x, z) < 0.6) return null;
  if (wetNoPlant(t, x, z, 1.8) || onYard(t, x, z) || gareAt(t, x, z) > 0.4 || (g === S.HAIMATSU && graniteAt(t, x, z) > 0.45)) return null;
  // 前常念岳の尾根：大きな岩が重なり、すき間にハイマツが生える
  const heap = (g === S.SCREE || g === S.ROCK) && jonenBoulders(t, x, z);
  if (g === S.HAIMATSU ? r1 < 0.72 : heap && r1 < 0.1) {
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
  if ((g === S.SCREE || g === S.ROCK) && r1 < (heap ? 0.95 : bed ? 0.85 : 0.3)) {
    const s = sk === SUGO.STONE ? 0.25 + 0.75 * hash2(gx, gz, 17) ** 3 : heap ? 0.8 + 2 * hash2(gx, gz, 17) ** 1.6 : 0.4 + (bed ? 1.8 : 1.4) * hash2(gx, gz, 17) ** 2;
    if ((bed || heap) && trailDistAt(t, x, z) < 1.1 + 0.6 * s) return null;
    return { kind: 'rock', x, z, rot: r1 * 50, sx: s, sy: s, sz: s, i, heap };
  }
  return null;
}

/** (x, z) が、ハイマツの株や石の中（ふちから m 以内を含む）か */
export function inScrub(t: Terrain, x: number, z: number, m = 0): boolean {
  const land = landAt(t, x, z) >= 0;
  if (land && inCanopy(t, x, z, m)) return true;
  const cx = Math.floor(x / SCRUB_SP), cz = Math.floor(z / SCRUB_SP);
  for (let gz = cz - 1; gz <= cz + 1; gz++) for (let gx = cx - 1; gx <= cx + 1; gx++) {
    const b = scrubAt(t, gx, gz);
    if (!b || (b.kind === 'pine' && land)) continue;
    const dx = x - b.x, dz = z - b.z;
    if (b.kind === 'rock') { if (Math.hypot(dx, dz) < 0.55 * b.sx + m) return true; continue; }
    const c = Math.cos(b.rot), s = Math.sin(b.rot);
    if (Math.hypot((dx * c - dz * s) / (PINE_RX * b.sx + m), (dx * s + dz * c) / (PINE_RZ * b.sz + m)) < 1) return true;
  }
  return false;
}
