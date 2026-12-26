// 稜線とカールの地面の細かい区分（草・低い落葉樹・ハイマツ・石）と、低木・ハイマツの株。区分は空中写真の色から 6 m 間隔で読んだもの（covergrid.ts）。
// 見た目だけに使う：道の外の難しさ・歩く速さ・花の場所を決める 15 m のます目（terrain.ground）は変えない。区分のある山域だけで働く
import { COVER } from './coverbands.ts';
import { COVER_GRID } from './covergrid.ts';
import { wetNoPlant } from './falls.ts';
import { fineWeight } from './finedem.ts';
import { graniteAt } from './granite.ts';
import { siteRough } from './hutplace.ts';
import { smoothstep } from './noise.ts';
import { heightBase, insideHut, S, trailDistAt, type Terrain } from './terrain.ts';
import { hash2 } from './trees.ts';
import { onYard } from './yards.ts';

export const LAND = { GRASS: 0, SHRUB: 1, PINE: 2, STONE: 3 } as const;
interface Grid { x0: number; z0: number; step: number; nx: number; nz: number; v: Uint8Array }
const grids = new WeakMap<Terrain['meta'], Grid | null>();
function gridOf(t: Terrain): Grid | null {
  let g = grids.get(t.meta);
  if (g === undefined) {
    const q = COVER_GRID[t.region.id];
    if (!q) g = null;
    else {
      const s = atob(q.b64), v = new Uint8Array(q.nx * q.nz);
      for (let i = 0; i < v.length; i++) v[i] = (s.charCodeAt(i >> 2) >> ((i & 3) * 2)) & 3;
      g = { x0: (q.lon - t.meta.lonW) * t.meta.mLon, z0: (t.meta.latN - q.lat) * t.meta.mLat, step: q.step, nx: q.nx, nz: q.nz, v };
    }
    grids.set(t.meta, g);
  }
  return g;
}
/** 道の両わきのガレ（ways.ts の talus）：3 m の格子に、ガレの濃さ（0〜127）と、岩壁が迫る所（+128） */
interface Band { x0: number; z0: number; nx: number; nz: number; v: Uint8Array }
const BS = 3, bands = new WeakMap<Terrain['trails'], Band | null>();
function bandOf(t: Terrain): Band | null {
  let b = bands.get(t.trails);
  if (b !== undefined) return b;
  if (!t.ways.length) return null; // 地形を作る途中
  const P: [x: number, z: number, w: number, crag: boolean][] = [];
  for (const w of t.ways) if (w.talus) for (const p of t.trails.find((q) => q.id === w.trail)?.pts ?? []) if (p.s >= w.s0 && p.s <= w.s1) { const f = (p.s - w.s0) / (w.s1 - w.s0 || 1); P.push([p.x, p.z, w.talus, (w.up ? f : 1 - f) > (w.crag ?? 2)]); }
  if (!P.length) b = null;
  else {
    const M = 24, x0 = Math.min(...P.map((p) => p[0])) - M, z0 = Math.min(...P.map((p) => p[1])) - M, nx = Math.ceil((Math.max(...P.map((p) => p[0])) + M - x0) / BS) + 1, nz = Math.ceil((Math.max(...P.map((p) => p[1])) + M - z0) / BS) + 1, v = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * BS, z = z0 + j * BS;
      let d = 1e9, W = 1, crag = false;
      for (const [a, c, w, k] of P) { const e = Math.hypot(a - x, c - z); if (e < d) { d = e; W = w; crag = k; } }
      // 幅はそろえない（空中写真の白い帯も、広い所とせまい所がある）
      const w = W * (1 + 0.32 * t.noiseA(x / 14 + 3, z / 14));
      v[j * nx + i] = Math.round(127 * smoothstep(w + 2.5, w - 1.5, d)) + (crag && d < 20 ? 128 : 0);
    }
    b = { x0, z0, nx, nz, v };
  }
  bands.set(t.trails, b);
  return b;
}
const bandCell = (b: Band, x: number, z: number) => { const i = Math.round((x - b.x0) / BS), j = Math.round((z - b.z0) / BS); return i < 0 || j < 0 || i >= b.nx || j >= b.nz ? 0 : b.v[j * b.nx + i]; };
/** 道の両わきの角石のガレの濃さ（0〜1） */
export const talusAt = (t: Terrain, x: number, z: number): number => { const b = bandOf(t); return b ? (bandCell(b, x, z) & 127) / 127 : 0; };
/** 道の両わきに岩壁が迫る所か */
export const cragAt = (t: Terrain, x: number, z: number): boolean => { const b = bandOf(t); return !!b && bandCell(b, x, z) > 127; };

/** 宝剣岳の岩場（鎖場の道の両わき 12 m ほど）の濃さ（0〜1）。平らな砂れきの分岐では 0 */
export function hokenRockAt(t: Terrain, x: number, z: number): number {
  if (t.region.id !== 'kisokoma' || !t.ridge) return 0;
  const f = fineWeight(t.ridge, x, z);
  if (f < 0.2) return 0;
  const m = t.marks?.things.find((q) => q.kind === 'himon');
  return smoothstep(0.2, 0.6, f) * smoothstep(15, 9, trailDistAt(t, x, z)) * (m ? smoothstep(9, 17, Math.hypot(x - m.x, z - m.z)) : 1);
}

/** 区分の入っている四角（m）。ない山域は null */
export function landBox(t: Terrain): { x0: number; z0: number; x1: number; z1: number } | null {
  const g = gridOf(t);
  return g && { x0: g.x0, z0: g.z0, x1: g.x0 + (g.nx - 1) * g.step, z1: g.z0 + (g.nz - 1) * g.step };
}
/** その場所の区分（0〜3）。範囲の外は -1。ます目の角が見えないように、境をゆらす */
export function landAt(t: Terrain, x: number, z: number): number {
  const g = gridOf(t);
  if (!g) return -1;
  const wx = x + 3.4 * t.noiseA(x / 9, z / 9) + 1.5 * t.noiseB(x / 2.7, z / 2.7), wz = z + 3.4 * t.noiseB(x / 9 + 17, z / 9) + 1.5 * t.noiseA(x / 2.7, z / 2.7 + 9);
  const i = Math.round((wx - g.x0) / g.step), j = Math.round((wz - g.z0) / g.step);
  if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return -1;
  if (talusAt(t, wx, wz) > 0.5) return LAND.STONE;
  let c = g.v[j * g.nx + i];
  const y = t.h[Math.round(z / t.cell) * t.nx + Math.round(x / t.cell)];
  // 秋の写真では、葉の落ちた低木と枯れ草が同じ色に見える。下ほど低木を混ぜる（夏の写真の見た目からの推定）
  if (c === LAND.GRASS && y < 2790) { const n = 0.5 + 0.5 * t.noiseA(x / 13 + 31, z / 13); if (n < 0.62 - 0.36 * smoothstep(2600, 2760, y)) c = LAND.SHRUB; }
  // 低木のあいだに、ハイマツの島が点々とある
  if (c === LAND.SHRUB && y < 2770 && t.noiseA(x / 12 + 70, z / 12 + 11) > 0.42) c = LAND.PINE;
  // 稜線の上には、背の低い落葉樹の茂みはない：ハイマツと、草まじりの砂れき
  if (c === LAND.SHRUB && y > 2770) { const n = 0.5 + 0.5 * t.noiseB(x / 11, z / 11 + 5); if (n < smoothstep(2770, 2830, y) * 1.2) c = n < 0.42 ? LAND.PINE : n < 0.62 ? LAND.GRASS : LAND.STONE; }
  // 稜線のまわりは、ハイマツの島と石が入り混じる（空中写真）。島の大きさは 2〜20 m とばらつく
  if (y > 2740 && c !== LAND.SHRUB) {
    const n = 0.72 * t.noiseB(x / 5.5 + 40, z / 5.5) + 0.32 * t.noiseA(x / 2.3, z / 2.3 + 40) + 0.72 * t.noiseA(x / 16 + 40, z / 16);
    if (c === LAND.PINE) { if (n < -0.62) c = LAND.STONE; } else if (n > 0.16) c = LAND.PINE; else if (c === LAND.GRASS && n < -0.2) c = LAND.STONE;
  }
  return c;
}
/** 沢すじ（まわり 30 m よりくぼんだ所）と、岩壁の下や途中の棚（急な斜面）の強さ（0〜1）。秋の赤（ナナカマド）と黄（ダケカンバ）がかたまる所。強さは推定 */
export function rillAt(t: Terrain, x: number, z: number): number {
  const fx = Math.max(2, Math.min(t.nx - 4, x / t.cell)), fz = Math.max(2, Math.min(t.nz - 4, z / t.cell)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, h = t.h, X = t.nx;
  const one = (k: number) => {
    const dip = (h[k - 2] + h[k + 2] + h[k - 2 * X] + h[k + 2 * X]) / 4 - h[k], sl = Math.hypot(h[k + 1] - h[k - 1], h[k + X] - h[k - X]) / (2 * t.cell);
    return Math.max(smoothstep(1.2, 4.5, dip), 0.85 * smoothstep(0.72, 0.95, sl));
  };
  const k = j * X + i, a = (one(k) * (1 - u) + one(k + 1) * u) * (1 - v) + (one(k + X) * (1 - u) + one(k + X + 1) * u) * v;
  // 一面ではなく、8〜20 m のかたまりで
  return a * smoothstep(0.3, 0.62, 0.5 + 0.36 * t.noiseA(x / 17 + 9, z / 17) + 0.24 * t.noiseB(x / 7, z / 7 + 21));
}
/** 石の多さ（0〜1）：石の区分と、稜線の砂れき（granite.ts）では一面、草地では少し。区分のない山域は 0 */
export function gritAt(t: Terrain, x: number, z: number): number {
  const c = landAt(t, x, z);
  if (c < 0) return 0;
  return Math.max(c === LAND.STONE ? 1 : c === LAND.GRASS ? 0.16 : 0, 0.7 * graniteAt(t, x, z));
}

/** これより下は、森と 15 m のます目の植生のまま（m） */
export const LAND_LOW = 2380;

/** 株の格子（m） */
export const CLUMP_SP = 1.9;
export interface Clump {
  x: number; z: number;
  /** 株の半径と、地面からの高さ（m） */
  r: number; h: number;
  /** ハイマツか（でなければ低い落葉樹） */
  pine: boolean;
  /** 雪の上に、枝の先だけが出ている */
  twig?: boolean;
}
const clumps = new WeakMap<Terrain, { key: string; m: Map<number, (Clump | null)[]> }>(), CB = 16;
/** 株。(gx, gz) は CLUMP_SP の格子。冬に雪にうまる株は返さない */
/** 冬の中央アルプスで、ハイマツが雪の下になっている割合（12 月末 0.8、3 月 1）。ほかの季節と山域は 0 */
export const whiteOf = (t: Terrain): number => { const m = t.season.month; return t.region.id !== 'kisokoma' || t.season.id !== 'winter' ? 0 : 0.8 + 0.2 * smoothstep(0, 50, m > 6 ? 0 : (m - 1) * 30 + t.season.day); };
/** 中央アルプスの冬の稜線：風で飛ばされたあとに残る、薄い雪。石の頭が点々と出る（見た目だけ。歩きやすさの雪の深さは変えない） */
export const dustOf = (t: Terrain, i: number): number => (!whiteOf(t) || t.h[i] < 2500 || t.ground[i] === S.WATER ? 0 : 0.44 + (t.ground[i] === S.HAIMATSU ? 0.18 : 0) + 0.14 * t.noiseA((i % t.nx) * 0.31, Math.floor(i / t.nx) * 0.31));
export function clumpAt(t: Terrain, gx: number, gz: number): Clump | null {
  let c = clumps.get(t);
  const key = `${t.season.id}:${t.season.month}:${t.season.day}:${t.rev}`;
  if (!c || c.key !== key) clumps.set(t, (c = { key, m: new Map() }));
  const bx = Math.floor(gx / CB), bz = Math.floor(gz / CB), k = bz * 8192 + bx;
  let b = c.m.get(k);
  if (!b) { if (c.m.size > 900) c.m.clear(); c.m.set(k, (b = new Array<Clump | null>(CB * CB))); for (let j = 0, n = 0; j < CB; j++) for (let i = 0; i < CB; i++) b[n++] = make(t, bx * CB + i, bz * CB + j); }
  return b[(gz - bz * CB) * CB + gx - bx * CB];
}
function make(t: Terrain, gx: number, gz: number): Clump | null {
  const x = (gx + 0.12 + 0.76 * hash2(gx, gz, 611)) * CLUMP_SP, z = (gz + 0.12 + 0.76 * hash2(gx, gz, 612)) * CLUMP_SP, k = landAt(t, x, z);
  if (k !== LAND.SHRUB && k !== LAND.PINE) return null;
  const i = Math.round(z / t.cell) * t.nx + Math.round(x / t.cell), y = t.h[i];
  if (t.ground[i] === S.WATER || y < LAND_LOW || (t.snow[i] > 0.6 && !(whiteOf(t) && k === LAND.SHRUB)) || (t.ground[i] === S.FOREST && t.shrub?.[i] !== COVER.LOW)) return null;
  const pine = k === LAND.PINE, wh = whiteOf(t), n = 0.5 + 0.5 * t.noiseB(x / 15 + 3, z / 15), q = hash2(gx, gz, 613);
  let r = (pine ? 1.05 : 0.95) + 0.75 * hash2(gx, gz, 614), h = pine ? (0.45 + 0.65 * n + 0.35 * q) * (1 - 0.4 * smoothstep(2740, 2880, y)) : (0.65 + 0.75 * n + 0.5 * q) * (1 - 0.35 * smoothstep(2650, 2780, y));
  // 道のわきは空ける（歩く所と、道ばたの花）。空ける幅はそろえない
  if (t.trailDist[i] < 20) { const room = trailDistAt(t, x, z) - (2.1 + 1.6 * (0.5 + 0.5 * t.noiseA(x / 7, z / 7 + 3))); if (room < 0.25) return null; r = Math.min(r, 0.45 + room); h = Math.min(h, 0.45 + 0.45 * room); }
  const sx = heightBase(t, x + 1.5, z) - heightBase(t, x - 1.5, z), sz = heightBase(t, x, z + 1.5) - heightBase(t, x, z - 1.5);
  if (Math.hypot(sx, sz) / 3 > 1.15) return null;
  if (t.huts.some((b) => Math.abs(b.x - x) < 40 && Math.abs(b.z - z) < 40 && insideHut(b, x, z, r + 1.6)) || (t.sites && siteRough(t.sites, x, z) < 0.7) || onYard(t, x, z) || graniteAt(t, x, z) > 0.4 || wetNoPlant(t, x, z, 1.2)) return null;
  for (const p of t.marks?.things ?? []) if (Math.abs(p.x - x) < 3.4 && Math.abs(p.z - z) < 3.4) return null;
  if (wh) {
    // 冬：ハイマツは 8 割、3 月は全部が雪の下。低木は、枝の先だけがカールの下半分に出て、3 月は減る（割合は記録の写真の見た目からの推定）
    const up = hash2(gx, gz, 615);
    if (pine) { if (up < wh) return null; h *= 0.62; r *= 0.8; }
    else { if (up > 0.5 * (1 - smoothstep(2640, 2720, y)) * (1 - (wh - 0.8) * 3.9) || t.snow[i] > 3.2) return null; return { x, z, r: r * 0.6, h: 0.3 + 0.4 * q, pine, twig: true }; }
  }
  return { x, z, r, h, pine };
}
/** (x, z) の株の高さ（m。株のない所は 0）。株は重なり合い、すき間は低い枝でつながる。最も高い株を best に返す */
export function canopyAt(t: Terrain, x: number, z: number, best?: { c: Clump | null }): number {
  const cx = Math.floor(x / CLUMP_SP), cz = Math.floor(z / CLUMP_SP);
  let y = 0, b: Clump | null = null;
  for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) {
    const c = clumpAt(t, i, j);
    if (c?.twig) continue;
    if (!c) continue;
    const u = ((x - c.x) ** 2 + (z - c.z) ** 2) / (c.r * c.r);
    if (u >= 1) continue;
    const v = c.h * Math.sqrt(1 - u);
    if (v > y) { y = v; b = c; }
  }
  if (best) best.c = b;
  return y;
}
/** (x, z) が株の中（ふちから m 以内を含む）か */
export function inCanopy(t: Terrain, x: number, z: number, m = 0): boolean {
  const cx = Math.floor(x / CLUMP_SP), cz = Math.floor(z / CLUMP_SP);
  for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) { const c = clumpAt(t, i, j); if (c && Math.hypot(x - c.x, z - c.z) < c.r * 0.92 + m) return true; }
  return false;
}
