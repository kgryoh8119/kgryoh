// 塔ノ岳の山頂の広場。数字は OpenStreetMap の山頂の点から東（dx）・南（dz）への m。
// 広場の形・南の段・山荘・低い方位盤の位置は国土地理院の空中写真（2016 年）、起伏は DEM5A（hutdem.ts）から。
// 2026 年の秋に整備された物（西と東のまっすぐな段、敷石、大きな方位盤、石の塚、塗り直した山頂標）は、2026 年 9〜12 月の記録の写真から。位置は ±3 m の推定
// 空中写真で分からない物の位置と、高さ・太さは推定（data/sources/regions/tanzawa.json の tonodake_top）
import { insideHut, trailDistAt, type HutBox, type Terrain } from './terrain.ts';

type XZ = { x: number; z: number };
type Face = XZ & { yaw: number };

/** 広場のふち（空中写真の、木も草もない所） */
const RIM: [number, number][] = [[-14, -22], [-13, -15], [-11.5, -8], [-9.8, 0], [-8.6, 6], [-6.6, 13], [-4.5, 19], [-2, 25], [3.5, 25], [9, 19], [10.8, 10], [11.6, 0], [12.4, -12], [12.6, -24], [5, -26], [4, -36], [-11, -37]];
/** 南の段：等高線に沿う弧。中心と、段の内がわの半径（上の 6 段、少しあけて下の 3 段） */
const ARC = { dx: -1.5, dz: -9, d: 1.1, r: [12.4, 13.5, 14.6, 15.7, 16.8, 17.9, 23, 24.1, 25.2] };

/** 2026 年秋のまっすぐな段：角材と砂利。高い側のふちの東西（x0）から s の向き（西 -1、東 +1）へ下がる。d は 1 段の奥行き、n は段数、dz0〜dz1 は北と南の端 */
const LANES: { x0: number; s: 1 | -1; d: number; n: number; dz0: number; dz1: number }[] = [
  { x0: -11.2, s: -1, d: 1.1, n: 8, dz0: -31, dz1: -6 },
  { x0: 3, s: 1, d: 1, n: 5, dz0: -23.5, dz1: -6 },
];
/** 段の南北の 1 区切り（m） */
const LANE_K = 1.25;

export interface TonoLane { x0: number; s: 1 | -1; d: number; n: number; z0: number; z1: number; /** 南北の区切りの数 */ m: number }

export interface TonoRow {
  /** 段の内がわ・外がわの半径 */
  r0: number;
  r1: number;
  /** 弧の始まりの角（南から東へ）と、1 区切りの角、区切りの数 */
  a0: number;
  da: number;
  n: number;
}
export interface Tono extends XZ {
  rim: XZ[];
  /** 段の弧の中心 */
  arc: XZ;
  rows: TonoRow[];
  /** 段の西の端の石積み */
  wall: XZ[];
  /** 西と東のまっすぐな段 */
  lanes: TonoLane[];
  /** 段の途中に出ている自然の岩 */
  rock: XZ & { s: number };
  benches: Face[];
  /** 西のふちの丸太の杭（白い太いロープ） */
  fence: XZ[];
  /** 丸太 3 本の山頂標（東を向く。東から見ると後ろに富士山） */
  marker: Face;
  /** 低い円い方位盤 */
  disc: XZ;
  /** 大きな方位盤：円い石の台 2 段と、太い脚の円い卓 */
  table: XZ;
  /** 石を積んだ塚（東西・南北の半径と高さ）と、上の石碑 3 つ・石仏 2 体・小さな灯籠 2 つ */
  mound: XZ & { rx: number; rz: number; h: number };
  steles: XZ[];
  buddhas: XZ[];
  lamps: XZ[];
  trig: XZ;
  origin: XZ;
  thermo: XZ;
  /** 山荘の南の、太陽光パネルの台（南へ傾く枠。下にタンク）。通れない */
  solar: HutBox;
  hut: HutBox | null;
  /** 地面の石（白〜明るい灰色）。s は大きさの半分（m） */
  stones: (XZ & { s: number; seed: number })[];
}

/** 大きな方位盤の台：半径と、台の上の高さ（地面から） */
export const TABLE_TIER = [{ r: 2, h: 0.32 }, { r: 1.35, h: 0.56 }];
/** 塚の高さ（地面から）。上の平らな所は半径の半分ほど */
export const moundY = (q: Tono, x: number, z: number) => q.mound.h * Math.min(1, Math.max(0, 2.2 * (1 - Math.hypot((x - q.mound.x) / q.mound.rx, (z - q.mound.z) / q.mound.rz))));

/** 多角形の中なら正、外なら負の、ふちまでの距離 */
export function rimDist(rim: XZ[], x: number, z: number): number {
  let d = Infinity, inside = false;
  for (let i = 0, j = rim.length - 1; i < rim.length; j = i++) {
    const a = rim[j], b = rim[i], ex = b.x - a.x, ez = b.z - a.z;
    const k = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez)));
    d = Math.min(d, Math.hypot(a.x + ex * k - x, a.z + ez * k - z));
    if (a.z > z !== b.z > z && x < a.x + (ex * (z - a.z)) / ez) inside = !inside;
  }
  return inside ? d : -d;
}

export function layoutTono(t: Terrain, o: XZ, solid: (p: Face, hw: number, hd: number) => HutBox, hash: (a: number, b: number, k: number) => number): Tono {
  const P = (dx: number, dz: number): XZ => ({ x: o.x + dx, z: o.z + dz });
  const rim = RIM.map(([a, b]) => P(a, b)), arc = P(ARC.dx, ARC.dz);
  /** 広場の西のふちを通る道の、その南北の位置での東西 */
  const west = (dz: number) => {
    let x = o.x - 11, d = Infinity;
    for (let u = -18; u <= -4; u += 0.1) { const q = trailDistAt(t, o.x + u, o.z + dz); if (q < d) { d = q; x = o.x + u; } }
    return x;
  };
  const rows: TonoRow[] = [];
  for (const r0 of ARC.r) {
    const r1 = r0 + ARC.d, da = 1.2 / r1;
    // 道から 2 m、広場の東のふちから 0.8 m あける。いちばん長く続く所だけ使う
    const ok = (a: number) => [r0, r1].every((r) => {
      const x = arc.x + Math.sin(a) * r, z = arc.z + Math.cos(a) * r;
      return trailDistAt(t, x, z) > 2.4 && rimDist(rim, x, z) > 0.8;
    });
    let best = { a0: 0, n: 0 };
    // 南側だけ（南から西へ 57 度、東へ 69 度まで）
    const k0 = Math.ceil(-1 / da), k1 = Math.floor(1.2 / da);
    for (let k = k0; k <= k1; k++) {
      let n = 0;
      while (k + n <= k1 && ok((k + n) * da)) n++;
      if (n - 1 > best.n) best = { a0: k * da, n: n - 1 };
    }
    if (best.n > 2) rows.push({ r0, r1, da, ...best });
  }
  const wall = rows.slice(0, 6).flatMap((q) => [q.r0, q.r1].map((r) => ({ x: arc.x + Math.sin(q.a0) * r - 0.3, z: arc.z + Math.cos(q.a0) * r }))).filter((p) => trailDistAt(t, p.x, p.z) > 1.5);
  const sideOf = (dz: number, off: number) => ({ x: west(dz) + off, z: o.z + dz });
  // ベンチは道の内がわ（道ごしに富士山を見る）、柵は道の外がわ
  const benches = [-8.6, -5, -1.4, 2.2].map((dz) => ({ ...sideOf(dz, 1.75), yaw: -1.83 }));
  const fence: XZ[] = [];
  for (let dz = -4; dz <= 21; dz += 2.5) {
    const p = sideOf(dz, -1.7);
    if (trailDistAt(t, p.x, p.z) > 1.1) fence.push(p);
  }
  const marker = { ...P(0.4, -7.3), yaw: ((180 - 95) * Math.PI) / 180 }, rock = { ...P(-0.7, 13.4), s: 1.05 };
  const rot = ((180 - 20) * Math.PI) / 180;
  const solar = solid({ ...P(7.6, -28.7), yaw: rot }, 2.1, 4.1);
  const mound = { ...P(-3, -11), rx: 1.7, rz: 2.3, h: 1 }, table = P(-3.3, -20.6);
  solid({ ...mound, yaw: 0 }, 1.35, 1.95);
  solid({ ...table, yaw: 0 }, 0.7, 0.7);
  const lanes = LANES.map((l) => ({ x0: o.x + l.x0, s: l.s, d: l.d, n: l.n, z0: o.z + l.dz0, z1: o.z + l.dz1, m: Math.round((l.dz1 - l.dz0) / LANE_K) }));
  const on = (dz: number) => ({ x: mound.x + 0.25, z: mound.z + dz });
  solid(marker, 0.72, 0.3);
  solid({ ...rock, yaw: 0.4 }, 0.6, 0.5);
  const tono: Tono = {
    ...o, rim, arc, rows, wall, lanes, rock, benches, fence, marker, solar,
    disc: P(-4.8, -1.7), table, mound, steles: [on(0), on(1.2), on(-1.2)], buddhas: [on(0.55), on(-0.55)], lamps: [on(0.86), on(-0.86)], trig: P(1, -18.6), origin: P(2.1, -18.9), thermo: P(2.2, -9.6),
    hut: t.huts.find((h) => h.name === '尊仏山荘') ?? null, stones: [],
  };
  const inRows = (x: number, z: number, m: number) => rowAt(tono, x, z, m) !== null || laneAt(tono, x, z, m) !== null || Math.hypot(x - table.x, z - table.z) < TABLE_TIER[0].r + m || moundY(tono, x, z) > 0;
  for (let i = 0; i < 5200 && tono.stones.length < 1500; i++) {
    const x = o.x - 16 + 32 * hash(i, 1, 81), z = o.z - 40 + 68 * hash(i, 2, 81), s = 0.07 + 0.18 * hash(i, 3, 81) ** 2.5, e = rimDist(rim, x, z);
    if (e < -3 || (e < 0 && hash(i, 4, 81) < 0.5) || inRows(x, z, 0.1) || (s > 0.1 && trailDistAt(t, x, z) < 0.9)) continue;
    if (t.huts.some((h) => insideHut(h, x, z, 0.3)) || insideHut(solar, x, z, 0.2) || t.blds.some((h) => h.own && insideHut(h, x, z, 0.3))) continue;
    // 敷石の所は、小さな石だけ
    if (s > 0.09 && paveAt(tono, x, z) > 0.4) continue;
    tono.stones.push({ x, z, s, seed: i + 9000 });
  }
  return tono;
}

/** (x, z) がどの段の上か。u は内がわから外がわへ 0〜1、k は弧に沿った区切り（小数） */
export function rowAt(q: Tono, x: number, z: number, m = 0): { i: number; u: number; k: number } | null {
  const dx = x - q.arc.x, dz = z - q.arc.z, r = Math.hypot(dx, dz), a = Math.atan2(dx, dz);
  for (let i = 0; i < q.rows.length; i++) {
    const w = q.rows[i];
    if (r < w.r0 - m || r > w.r1 + m) continue;
    const k = (a - w.a0) / w.da;
    if (k >= 0 && k <= w.n) return { i, u: (r - w.r0) / (w.r1 - w.r0), k };
  }
  return null;
}

/** (x, z) がどのまっすぐな段の上か。l は段の組、i は高い側からの段、u は段の中の位置 0〜1、k は南北の区切り（小数） */
export function laneAt(q: Tono, x: number, z: number, m = 0): { l: number; i: number; u: number; k: number } | null {
  for (let l = 0; l < q.lanes.length; l++) {
    const w = q.lanes[l], a = ((x - w.x0) * w.s) / w.d;
    if (a < -m || a > w.n + m || z < w.z0 - m || z > w.z1 + m) continue;
    const i = Math.min(w.n - 1, Math.max(0, Math.floor(a)));
    return { l, i, u: a - i, k: Math.min(w.m, Math.max(0, ((z - w.z0) / (w.z1 - w.z0)) * w.m)) };
  }
  return null;
}
/** 平たい石を敷いた所（広場のまん中から北）の濃さ 0〜1 */
export const paveAt = (q: Tono, x: number, z: number) => Math.min(1, Math.max(0, (q.z - 8.5 - z) / 2.5)) * Math.min(1, Math.max(0, (rimDist(q.rim, x, z) + 0.6) / 1.4));

/** 広場の地面（木を生やさない所） */
export const tonoOpen = (q: Tono, x: number, z: number) => rimDist(q.rim, x, z) > -2.5 || laneAt(q, x, z, 1) !== null;
