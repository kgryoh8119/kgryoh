// 森の木の位置と大きさ。描画（render/props.ts）と、ぶつかる判定（game.ts）で同じものを使う。
// 7 m 間隔の格子に 1 本ずつ、少しずらして置く。登山道には枝がかからないように離す
import { smoothstep } from './noise.ts';
import { F, S, V, heightBase, insideHut, trailDistAt, type Terrain } from './terrain.ts';

export const TREE_SP = 7;

export const hash2 = (x: number, z: number, k = 0) => {
  let h = Math.imul(x * 73856093 ^ z * 19349663 ^ k * 83492791, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

export interface Tree {
  gx: number;
  gz: number;
  x: number;
  z: number;
  /** 根もとの高さ（なめらかな地形） */
  y: number;
  /** 0〜1 の乱数（間引き・向き） */
  r1: number;
  /** 高さ（m） */
  h: number;
  broad: boolean;
  /** 枝の広がりの半径（m） */
  canopyR: number;
  /** 枝のいちばん下の高さ（m） */
  canopyY: number;
  /** ぶつかる半径（m）。幹か、低い木なら枝 */
  hitR: number;
}

/** 格子 (gx, gz) の木。なければ null */
export function treeAt(t: Terrain, gx: number, gz: number): Tree | null {
  const r1 = hash2(gx, gz, 1);
  if (r1 > 0.82) return null;
  const x = (gx + hash2(gx, gz, 2)) * TREE_SP, z = (gz + hash2(gx, gz, 3)) * TREE_SP;
  if (x < 0 || z < 0 || x > t.width || z > t.depth) return null;
  const ix = Math.min(t.nx - 1, Math.round(x / t.cell)), iz = Math.min(t.nz - 1, Math.round(z / t.cell));
  const i = iz * t.nx + ix;
  if (t.ground[i] !== S.FOREST || t.trailDist[i] < 4) return null;
  // 水の色がかかる所（川原・池のふち）には立てない。木の格子点そのものは森でも、となりの格子点が水面だと、地面は水色に塗られて木が水に立って見える
  if (waterShade(t, x, z) > 0.35) return null;
  const y = heightBase(t, x, z);
  const tall = 15 - 11 * smoothstep(1700, 2450, y);
  const h = tall * (0.65 + 0.6 * hash2(gx, gz, 4));
  const broad = t.veg[i] === V.BROAD && !(y > 2300);
  // 形（props.ts の木の形に合わせる）：針葉樹は円錐の重なり、広葉樹は丸い塊
  const birch = broad && y > 1750;
  const canopyR = birch ? 0.2 * h : broad ? 0.36 * h : 0.17 * h;
  const canopyY = birch ? 0.45 * h : broad ? 0.3 * h : 0.22 * h;
  // 小屋の建物に枝がかからないように（ワサビ平小屋・徳沢ロッヂが木に隠れていた）。小屋は道のそばにしかないので、道から遠い木は見ない
  if (t.trailDist[i] < 80 && t.huts.some((hb) => insideHut(hb, x, z, canopyR + 1.5))) return null;
  // 登山道に枝がかからないように（人の背の高さより下に枝がある木は、とくに離す）
  if (t.trailDist[i] < 30) {
    const need = (canopyY < 2.6 ? canopyR : canopyR * 0.6) + 1.3;
    if (trailDistAt(t, x, z) < need) return null;
  }
  const trunkR = broad ? 0.05 * h : 0.04 * h;
  const hitR = Math.max(trunkR, canopyY < 1.6 ? canopyR * 0.55 : 0) + 0.3;
  return { gx, gz, x, z, y, r1, h, broad, canopyR, canopyY, hitR };
}

/** (x, z) の地面に水の色がかかる強さ（0〜1）。15 m 格子の水面の印を、画面の塗りと同じように 4 点でなめらかにつなぐ */
function waterShade(t: Terrain, x: number, z: number): number {
  const fx = Math.min(Math.max(x / t.cell, 0), t.nx - 1.001), fz = Math.min(Math.max(z / t.cell, 0), t.nz - 1.001);
  const ix = Math.floor(fx), iz = Math.floor(fz), ax = fx - ix, az = fz - iz, i = iz * t.nx + ix;
  const w = (k: number) => ((t.flags[k] & F.WATER) !== 0 ? 1 : 0);
  return (w(i) * (1 - ax) + w(i + 1) * ax) * (1 - az) + (w(i + t.nx) * (1 - ax) + w(i + t.nx + 1) * ax) * az;
}

/** (x, z) のまわり r m の木 */
export function treesNear(t: Terrain, x: number, z: number, r: number): Tree[] {
  const out: Tree[] = [];
  for (let gz = Math.floor((z - r) / TREE_SP) - 1; gz <= Math.floor((z + r) / TREE_SP); gz++) {
    for (let gx = Math.floor((x - r) / TREE_SP) - 1; gx <= Math.floor((x + r) / TREE_SP); gx++) {
      const tr = treeAt(t, gx, gz);
      if (tr && Math.hypot(tr.x - x, tr.z - z) < r + tr.hitR) out.push(tr);
    }
  }
  return out;
}
