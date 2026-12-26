// 森の木の位置と大きさ。描画（render/props.ts）と、ぶつかる判定（game.ts）で同じものを使う。
// 7 m 間隔の格子に 1 本ずつ、少しずらして置く。登山道には枝がかからないように離す
import { COVER, TREE_LIMIT, bandAt, fadeK, inClump, limitAt, lowWood, tallBand, type BandHit } from './coverbands.ts';
import { APRON, edgeCell, outDist, outsideForest } from './outside.ts';
import { smoothstep } from './noise.ts';
import { bldsNear } from './buildings.ts';
import { noTreeAt } from './landmarks.ts';
import { kamiNoTree } from './kamiterm.ts';
import { okuNoTree } from './okumiya.ts';
import { wetNoPlant } from './falls.ts';
import { siteRough } from './hutplace.ts';
import { onTentGround, onYard } from './yards.ts';
import { gareAt } from './bare.ts';
import { F, S, V, heightBase, insideHut, nearestTrail, trailDistAt, type Terrain } from './terrain.ts';

export const TREE_SP = 7;
/** 幅のある道（遊歩道・林道）のそばで、幹をさらに離す長さ（m） */
const WIDE = 0.9;

export const hash2 = (x: number, z: number, k = 0) => {
  let h = Math.imul(x * 73856093 ^ z * 19349663 ^ k * 83492791, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

/**
 * 木の種類。標高と場所で決める（出典は URGENT_FIXES.md の 7 回目）
 * - fir：シラビソ・オオシラビソ（亜高山帯の針葉樹林の主役。細い円錐）
 * - hemlock：コメツガ（岩の上・急な所に多い。枝が横に張り、てっぺんが丸い）
 * - larch：カラマツ（山地帯〜亜高山帯の下部。落葉する針葉樹。秋は金色、冬は裸）
 * - willow：ケショウヤナギ（梓川の河原の木。細長い樹形）
 * - beech：ブナ・ミズナラ・ハルニレなど山地帯の広葉樹
 * - birch：ダケカンバ（亜高山帯の白い幹の木）
 * - kashi：カシ（高尾山の南の斜面。冬も濃い緑の葉がある広葉樹）
 * - sugi：スギ・ヒノキの植林（高尾・丹沢の低い所。まっすぐな幹の下半分に枝がなく、上に細い枝ぶり）
 */
export type TreeKind = 'fir' | 'hemlock' | 'larch' | 'willow' | 'beech' | 'birch' | 'sugi' | 'kashi';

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
  kind: TreeKind;
  /** 枝の広がりの半径（m） */
  canopyR: number;
  /** 枝のいちばん下の高さ（m） */
  canopyY: number;
  /** ぶつかる半径（m）。幹か、低い木なら枝 */
  hitR: number;
}

/** 森の高さ（m）。北アルプスは、森の終わりの約 400 m 手前から低くなり、終わりの所で 6〜7 m（乗鞍岳の記録に合わせた推定。2,000 m で約 20 m） */
const tallAt = (alps: boolean, yv: number, limit = TREE_LIMIT) => (alps ? 20 - 13.5 * smoothstep(limit - 400, limit, yv) : 15 - 11 * smoothstep(2050, 2450, yv));

/** 帯（coverbands.ts）の中の木。null は木なし、undefined はふつうの森の木 */
function bandTree(t: Terrain, hit: BandHit | null, x: number, z: number, y: number, gx: number, gz: number): { h: number; kind: TreeKind } | null | undefined {
  if (!hit || hit.over > 0) return undefined;
  const { b } = hit, r = hash2(gx, gz, 45), q = hash2(gx, gz, 4), fuji = t.region.id === 'fuji', small: TreeKind = fuji && hash2(gx, gz, 46) < 0.45 ? 'larch' : 'birch';
  const [lo, hi] = b.h ?? [1.5, 3];
  switch (b.kind) {
    case 'riverbed': case 'grass': case 'firebreak': case 'tuft': return null;
    case 'scree': return r < 0.055 ? { h: 1.2 + 1.8 * q, kind: small } : null; // 30 m に 1 本ほど
    case 'shrub': return r < 0.025 && t.region.id !== 'kisokoma' ? // 千畳敷カールに高い木はない
      { h: Math.max(5, hi * 1.6) + 2 * q, kind: small } : { h: lo + (hi - lo) * q, kind: small }; // 高い木は 40〜60 m に 1 本
    case 'stony': return r < 0.5 ? { h: lo + (hi - lo) * q, kind: small } : null;
    case 'clump': return inClump(x, z, y) ? { h: (1.5 + 2.5 * q) * (1 - 0.35 * smoothstep(2250, 2625, y)), kind: small } : null;
    case 'openwood': return r < 0.3 ? { h: 5 + 4 * q, kind: 'beech' } : null;
    case 'birch': return { h: lo + (hi - lo) * q, kind: !t.region.alpine && hash2(gx, gz, 46) < 0.55 ? 'beech' : 'birch' };
    default: return undefined;
  }
}

/** 格子 (gx, gz) の木。なければ null */
export function treeAt(t: Terrain, gx: number, gz: number): Tree | null {
  const r1 = hash2(gx, gz, 1);
  if (r1 > 0.82) return null;
  const x = (gx + hash2(gx, gz, 2)) * TREE_SP, z = (gz + hash2(gx, gz, 3)) * TREE_SP;
  if (x < 0 || z < 0 || x > t.width || z > t.depth) return null;
  const ix = Math.min(t.nx - 1, Math.round(x / t.cell)), iz = Math.min(t.nz - 1, Math.round(z / t.cell));
  const i = iz * t.nx + ix;
  const band = bandAt(t, x, z), bk = band && band.over <= 0 ? band.b.kind : null, g = t.ground[i];
  if (g !== S.FOREST && !((bk === 'clump' || bk === 'scree' || bk === 'openwood') && g !== S.WATER && g !== S.ROCK)) return null;
  // 水の色がかかる所（川原・池のふち）には立てない。木の格子点そのものは森でも、となりの格子点が水面だと、地面は水色に塗られて木が水に立って見える
  if (waterShade(t, x, z) > 0.35) return null;
  const y = heightBase(t, x, z);
  const alps = !!t.region.alpine, yv = y + t.region.vegShift;
  const own = bandTree(t, band, x, z, y, gx, gz);
  if (own === null) return null;
  // 冬と春、背の低い木は雪の下
  if (own && own.h < 3 && t.snow[i] > 0.6) return null;
  // 森林限界に近いほど低い木。練習の山は、限界のすぐ下（300 m ほど）だけで低くなる（推定）
  const tall = tallAt(alps, yv, alps ? limitAt(t, x, z) : TREE_LIMIT);
  const kind = own?.kind ?? treeKind(t, x, z, y, t.veg[i] === V.BROAD && !(yv > 2300), gx, gz, i), broad = kind === 'birch' || kind === 'beech' || kind === 'willow' || kind === 'kashi';
  // 丹沢の尾根（1,000 m より上）の木は、風で低く 6〜12 m。山頂のふちは 2〜5 m の低木
  const planted = t.shrub?.[i] === 3;
  const h = own ? own.h : planted ? 9.5 + 2.5 * hash2(gx, gz, 4) : t.shrub?.[i] === 2 ? 1 + 2 * hash2(gx, gz, 4)
    : t.shrub?.[i] === 1 ? 2 + 3 * hash2(gx, gz, 4)
    : t.region.id === 'tanzawa' && y > 1000 ? 6 + 6 * hash2(gx, gz, 4)
    : kind === 'sugi' ? 1.45 * tall * (0.85 + 0.25 * hash2(gx, gz, 4)) // 植林は高さがそろう
    : (kind === 'willow' ? (alps ? 1 : 1.25) : kind === 'larch' ? 1.15 : alps && kind === 'birch' ? 0.7 : alps && kind === 'beech' ? 0.8 : 1) * tall * (0.65 + 0.6 * hash2(gx, gz, 4)) * (hash2(gx, gz, 9) < 0.12 ? 0.4 : 1) * fadeK(band);
  // 形（props.ts の木の形に合わせる）
  const C = CANOPY[kind];
  const canopyR = C[0] * h, canopyY = C[1] * h;
  // 小屋の建物に枝がかからないように（ワサビ平小屋・徳沢ロッヂが木に隠れていた）。小屋は道のそばにしかないので、道から遠い木は見ない
  if (t.trailDist[i] < 80 && t.huts.some((hb) => insideHut(hb, x, z, canopyR + 1.5))) return null;
  if (t.blds.length && bldsNear(t, x, z, canopyR + 1.5).some((hb) => insideHut(hb, x, z, canopyR + 1))) return null;
  // 富士山の五合目と社：店の前の広い通路に、木は立っていない
  if (t.region.id === 'fuji' && bldsNear(t, x, z, canopyR + 7).some((hb) => hb.own && insideHut(hb, x, z, canopyR + 5))) return null;
  if (wetNoPlant(t, x, z, 1.5) || noTreeAt(t, x, z) || gareAt(t, x, z) > 0.3 || (t.kappa && (okuNoTree(x, z) || kamiNoTree(x, z)))) return null;
  // テラス・ヘリポートのならした所にも立てない
  // （枝先も、広場や建物の上にかからないように、枝の届く四方まで見る）
  if (t.sites && [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => siteRough(t.sites!, x + a * canopyR, z + b * canopyR) < 1)) return null;
  // 森林限界の近くの小屋の庭・テント場にも立てない
  if (alps && (y > 2100 ? onYard(t, x, z) : onTentGround(t, x, z))) return null;
  // 登山道に枝がかからないように（人の背の高さより下に枝がある木は、とくに離す）
  if (t.trailDist[i] < 30) {
    // 枝が頭より上の木は、幹だけを離す（枝が道にかぶさる林の道）。北アルプスは、幹を道のふちから 1 m 以上あける
    const need = canopyY < 2.6 ? canopyR + 1.3 : alps ? 0.02 * h + 1.75 : (broad ? 0.05 : 0.03) * h + 1.2, td = trailDistAt(t, x, z);
    if (td < need || (alps && td < need + WIDE && nearestTrail(t, x, z).trail.kind !== 'path')) return null;
  }
  const trunkR = alps ? 0.022 * h : broad ? 0.05 * h : kind === 'sugi' ? 0.018 * h : 0.04 * h;
  const hitR = Math.max(trunkR, canopyY < 1.6 ? canopyR * 0.55 : 0) + 0.3;
  return { gx, gz, x, z, y, r1, h, broad, kind, canopyR, canopyY, hitR };
}

/** 道のわきに足す、細い幹と若い木の間隔（m）と、道からの範囲（m） */
export const YOUNG_SP = 3.5, YOUNG_R = 15;
export interface Young { x: number; z: number; h: number; kind: TreeKind; /** 幹の太さ（径 m） */ d: number; r: number; i: number }
/**
 * 道から 15 m までの森の、細い幹と若い木（径 8〜15 cm、高さ 3〜8 m）。北アルプスだけ。
 * 大きな木は 7 m おきに 1 本で、実物（40 m 四方に成木が約 100 本）よりまばらなので、足もとだけ間を埋める。ぶつかる判定はない
 */
export function youngAt(t: Terrain, gx: number, gz: number): Young | null {
  const r = hash2(gx, gz, 81);
  if (r > 0.8 || !t.region.alpine) return null;
  const x = (gx + hash2(gx, gz, 82)) * YOUNG_SP, z = (gz + hash2(gx, gz, 83)) * YOUNG_SP;
  if (x < 1 || z < 1 || x > t.width - 1 || z > t.depth - 1) return null;
  const i = Math.min(t.nz - 1, Math.round(z / t.cell)) * t.nx + Math.min(t.nx - 1, Math.round(x / t.cell)), code = t.shrub?.[i] ?? 0;
  if (t.ground[i] !== S.FOREST || t.trailDist[i] > YOUNG_R + 12 || (code && code !== COVER.LIMIT && code !== COVER.LARCH)) return null;
  const hit = nearestTrail(t, x, z), h = 3 + 5 * hash2(gx, gz, 84) ** 1.4, y = heightBase(t, x, z);
  if (hit.dist > YOUNG_R || (hit.trail.kind !== 'path' && hit.dist < 5)) return null;
  const band = bandAt(t, x, z);
  if (band && !tallBand(band.b.kind) && band.over < 12) return null;
  const broad = t.veg[i] === V.BROAD && y <= 2300, q = hash2(gx, gz, 85);
  const kind: TreeKind = broad ? (y > 1700 ? 'birch' : 'beech') : q < 0.12 && y > 1900 ? 'birch' : q < 0.4 ? 'hemlock' : 'fir', C = CANOPY[kind];
  // 枝先が道にかからない所だけ
  if (hit.dist < C[0] * h * 0.8 + 1.4 || waterShade(t, x, z) > 0.2) return null;
  if (t.huts.some((hb) => insideHut(hb, x, z, C[0] * h + 1.5)) || (t.sites && siteRough(t.sites, x, z) < 1) || onTentGround(t, x, z) || onYard(t, x, z)) return null;
  if (wetNoPlant(t, x, z, 1.5) || noTreeAt(t, x, z) || gareAt(t, x, z) > 0.1 || (t.kappa && (okuNoTree(x, z) || kamiNoTree(x, z)))) return null;
  return { x, z, h, kind, d: 0.08 + 0.07 * hash2(gx, gz, 86), r, i };
}

/** 地図の端の外の木（見えるだけで、近づけない）。outY は端の外の地面の高さ */
export function treeOutside(t: Terrain, gx: number, gz: number, outY: (x: number, z: number) => number): Tree | null {
  const r1 = hash2(gx, gz, 1);
  if (r1 > 0.82) return null;
  const x = (gx + hash2(gx, gz, 2)) * TREE_SP, z = (gz + hash2(gx, gz, 3)) * TREE_SP, d = outDist(t, x, z);
  if (d <= 0 || d > APRON) return null;
  const y = outY(x, z);
  if (y < 1 || !outsideForest(t, x, z, y, Math.hypot(outY(x + 10, z) - outY(x - 10, z), outY(x, z + 10) - outY(x, z - 10)) / 20)) return null;
  const i = edgeCell(t, x, z), yv = y + t.region.vegShift;
  const broad = t.ground[i] === S.FOREST ? t.veg[i] === V.BROAD && yv <= 2300 : yv < 1650 && hash2(gx, gz, 41) < 0.6;
  const kind = treeKind(t, x, z, y, broad, gx, gz, i), tall = tallAt(!!t.region.alpine, yv);
  const h = (kind === 'sugi' ? 1.45 : 1) * tall * (0.65 + 0.6 * hash2(gx, gz, 4)), C = CANOPY[kind];
  return { gx, gz, x, z, y, r1, h, broad, kind, canopyR: C[0] * h, canopyY: C[1] * h, hitR: 0.5 };
}

/**
 * 林の地面の種類（指示書「森と道のまわり」の5章。割合は推定）
 * - moss：亜高山の針葉樹林（苔の地面とササ）。plant：スギ・ヒノキの植林（下草が少なく、茶色い枯れ葉）
 * - deer：丹沢の 1,200 m より上のブナ林（ササが少なく、落ち葉と土）。leaf：ほかの落葉樹林。conifer：ほかの針葉樹林
 */
export type FloorKind = 'moss' | 'plant' | 'deer' | 'leaf' | 'conifer';
export function floorKind(t: Terrain, i: number): FloorKind {
  const y = t.h[i], id = t.region.id, alpine = !!t.region.alpine, broad = t.veg[i] === V.BROAD;
  if (t.shrub?.[i] === COVER.KASHI) return 'conifer';
  if (t.shrub?.[i] === 3 || t.shrub?.[i] === COVER.SUGI || (!broad && (id === 'takao' || (id === 'tanzawa' && y < 1000)))) return 'plant';
  if (id === 'tanzawa' && y > 1200) return 'deer';
  if (broad && !(alpine && y > 2300 && !lowWood(t, i))) return 'leaf';
  return alpine && y > 1950 ? 'moss' : 'conifer';
}

/** 枝の広がりの半径と、いちばん下の枝の高さ（木の高さに対する割合） */
const CANOPY: Record<TreeKind, [number, number]> = {
  fir: [0.17, 0.22], hemlock: [0.21, 0.24], larch: [0.17, 0.28], willow: [0.19, 0.38], beech: [0.36, 0.3], birch: [0.2, 0.45], sugi: [0.13, 0.42], kashi: [0.34, 0.3],
};

/**
 * 木の種類を決める。
 * - 広葉樹：亜高山帯（1,650〜1,800 m より上）はダケカンバ、山地帯で川のそば（1,700 m まで）はケショウヤナギ、ほかはブナ・ミズナラなど
 * - 針葉樹：1,900 m までの低い所にカラマツを 1/4 ほど混ぜる。コメツガは急な所・岩の多い所と、高い所で増える。残りはシラビソ・オオシラビソ
 */
export function treeKind(t: Terrain, x: number, z: number, y: number, broad: boolean, gx: number, gz: number, i: number): TreeKind {
  // 練習の山：広葉樹はブナ・ミズナラ・コナラなど（谷川岳の森林限界の近くだけダケカンバ）。高尾・丹沢の低い所の針葉樹はスギ・ヒノキの植林
  // （1,000 m ほどまで。境目は推定。モミが 1 割ほど混じる）、ほかはモミなど（fir）。ケショウヤナギ・カラマツは生えていない
  const code = t.shrub?.[i];
  if (code === 3 || code === COVER.SUGI) return 'sugi'; // 植林
  if (code === COVER.KASHI) return 'kashi';
  if (code === COVER.LARCH) return hash2(gx, gz, 34) < 0.9 ? 'larch' : 'fir';
  if (t.region && !t.region.alpine) {
    // 富士山の五合目のまわり：カラマツ・ダケカンバとシラビソなど
    if (t.region.id === 'fuji') return broad ? (y > 1750 + 150 * hash2(gx, gz, 32) ? 'birch' : 'beech') : hash2(gx, gz, 31) < 0.2 + 0.65 * smoothstep(2000, 2300, y) ? 'larch' : hash2(gx, gz, 31) > 0.85 ? 'hemlock' : 'fir';
    if (broad) return y + t.region.vegShift > 2150 + 100 * hash2(gx, gz, 32) ? 'birch' : 'beech';
    // 丹沢の尾根のツガ・マツ：枝が横に張る形（hemlock の形を借りる）
    if (t.region.id === 'tanzawa' && y > 1050 && hash2(gx, gz, 31) < 0.6) return 'hemlock';
    return t.region.id !== 'tanigawa' && y < 950 + 150 * hash2(gx, gz, 32) && hash2(gx, gz, 31) > 0.08 ? 'sugi' : 'fir';
  }
  const r = hash2(gx, gz, 31);
  if (broad) {
    if (y > 1650 + 150 * hash2(gx, gz, 32)) return 'birch';
    if (y < 1700 && r < 0.55 && nearWater(t, x, z, 2)) return 'willow';
    return 'beech';
  }
  // 亜高山帯の針葉樹林に、ダケカンバが 1〜2 割まじる
  if (y > 1850 && hash2(gx, gz, 33) < (t.region?.id === 'akadake' && y < 2300 ? 0.03 : 0.15)) return 'birch';
  const larch = 0.25 * (1 - smoothstep(1550, 1900, y));
  if (r < larch) return 'larch';
  const sl = slopeAt(t, i);
  const hem = 0.15 + 0.25 * smoothstep(1900, 2400, y) + 0.35 * smoothstep(0.45, 0.9, sl);
  return r < larch + hem * (1 - larch) ? 'hemlock' : 'fir';
}

/** 地面の傾き（高さの差 / 距離） */
function slopeAt(t: Terrain, i: number): number {
  const ix = i % t.nx, iz = (i - ix) / t.nx;
  if (ix < 1 || iz < 1 || ix >= t.nx - 1 || iz >= t.nz - 1) return 0;
  return Math.hypot(t.h[i + 1] - t.h[i - 1], t.h[i + t.nx] - t.h[i - t.nx]) / (2 * t.cell);
}

/** (x, z) のまわり k 格子（15 m 格子）に水面があるか */
export function nearWater(t: Terrain, x: number, z: number, k: number): boolean {
  const ix = Math.round(x / t.cell), iz = Math.round(z / t.cell);
  for (let dz = -k; dz <= k; dz++) for (let dx = -k; dx <= k; dx++) {
    const jx = ix + dx, jz = iz + dz;
    if (jx < 0 || jz < 0 || jx >= t.nx || jz >= t.nz) continue;
    if ((t.flags[jz * t.nx + jx] & F.WATER) !== 0) return true;
  }
  return false;
}

/** (x, z) の地面に水の色がかかる強さ（0〜1）。15 m 格子の水面の印を、画面の塗りと同じように 4 点でなめらかにつなぐ */
function waterShade(t: Terrain, x: number, z: number): number {
  const fx = Math.min(Math.max(x / t.cell, 0), t.nx - 1.001), fz = Math.min(Math.max(z / t.cell, 0), t.nz - 1.001);
  const ix = Math.floor(fx), iz = Math.floor(fz), ax = fx - ix, az = fz - iz, i = iz * t.nx + ix;
  // 八ヶ岳の沢は幅が数 m で、線で描く（細い沢の升は、もう水の地面ではない）
  const aka = t.region.id === 'akadake', w = (k: number) => ((t.flags[k] & F.WATER) !== 0 && !(aka && t.ground[k] !== S.WATER) ? 1 : 0);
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
