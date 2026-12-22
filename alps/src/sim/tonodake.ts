// 塔ノ岳の山頂の広場。数字は OpenStreetMap の山頂の点から東（dx）・南（dz）への m。
// 広場の形・段の並び・山荘・方位盤などの位置は国土地理院の空中写真（2016 年）、起伏は DEM5A（hutdem.ts）から。
// 空中写真で分からない物の位置と、高さ・太さは推定（data/sources/regions/tanzawa.json の tonodake_top）
import { insideHut, trailDistAt, type HutBox, type Terrain } from './terrain.ts';

type XZ = { x: number; z: number };
type Face = XZ & { yaw: number };

/** 広場のふち（空中写真の、木も草もない所） */
const RIM: [number, number][] = [[-14, -22], [-13, -15], [-11.5, -8], [-9.8, 0], [-8.6, 6], [-6.6, 13], [-4.5, 19], [-2, 25], [3.5, 25], [9, 19], [10.8, 10], [11.6, 0], [12.4, -12], [12.6, -24], [5, -26], [4, -36], [-11, -37]];
/** 南の段：等高線に沿う弧。中心と、段の内がわの半径（上の 6 段、少しあけて下の 3 段） */
const ARC = { dx: -1.5, dz: -9, d: 1.1, r: [12.4, 13.5, 14.6, 15.7, 16.8, 17.9, 23, 24.1, 25.2] };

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
  /** 段の途中に出ている自然の岩 */
  rock: XZ & { s: number };
  benches: Face[];
  /** 西のふちの丸太の杭（白い太いロープ） */
  fence: XZ[];
  /** 丸太 3 本の山頂標（南を向く） */
  marker: Face;
  /** 円いコンクリートの方位盤、石碑、石仏、三角点、距離標源、温度計の柱 */
  disc: XZ;
  stele: XZ;
  buddhas: XZ[];
  trig: XZ;
  origin: XZ;
  thermo: XZ;
  /** 金属の屋根の低い別棟（山荘の南）と、公衆トイレ（西の棟。使い方は推定） */
  sheds: HutBox[];
  hut: HutBox | null;
  /** 地面の石（白〜明るい灰色）。s は大きさの半分（m） */
  stones: (XZ & { s: number; seed: number })[];
}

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
  for (let dz = -15; dz <= 20; dz += 2.5) {
    const p = sideOf(dz, -1.7);
    if (trailDistAt(t, p.x, p.z) > 1.1) fence.push(p);
  }
  const marker = { ...P(0.4, -7.3), yaw: 0 }, rock = { ...P(-0.7, 13.4), s: 1.05 };
  const rot = ((180 - 20) * Math.PI) / 180;
  const sheds = [solid({ ...P(7.6, -28.7), yaw: rot }, 2.1, 4.1)];
  // 西の棟は地理院の外形があるので、それを使う（描くのは render/tonodake.ts）
  const w = t.blds.find((b) => b.label !== 'statue' && Math.hypot(b.x - o.x + 4.5, b.z - o.z + 47) < 5);
  if (w) { w.label = 'statue'; sheds.push(w); }
  solid(marker, 0.72, 0.3);
  solid({ ...rock, yaw: 0.4 }, 0.6, 0.5);
  const tono: Tono = {
    ...o, rim, arc, rows, wall, rock, benches, fence, marker, sheds,
    disc: P(-4.8, -1.7), stele: P(-7.2, -10.4), buddhas: [P(2.6, -14.6), P(3.5, -14.5)], trig: P(1, -18.6), origin: P(2.3, -18.9), thermo: P(3.4, -9.6),
    hut: t.huts.find((h) => h.name === '尊仏山荘') ?? null, stones: [],
  };
  const inRows = (x: number, z: number, m: number) => { const q = rowAt(tono, x, z, m); return q !== null; };
  for (let i = 0; i < 5200 && tono.stones.length < 1500; i++) {
    const x = o.x - 16 + 32 * hash(i, 1, 81), z = o.z - 40 + 68 * hash(i, 2, 81), s = 0.07 + 0.18 * hash(i, 3, 81) ** 2.5, e = rimDist(rim, x, z);
    if (e < -3 || (e < 0 && hash(i, 4, 81) < 0.5) || inRows(x, z, 0.1) || (s > 0.1 && trailDistAt(t, x, z) < 0.9)) continue;
    if (t.huts.some((h) => insideHut(h, x, z, 0.3)) || sheds.some((h) => insideHut(h, x, z, 0.2))) continue;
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

/** 広場の地面（木を生やさない所） */
export const tonoOpen = (q: Tono, x: number, z: number) => rimDist(q.rim, x, z) > -2.5;
