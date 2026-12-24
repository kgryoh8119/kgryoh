// 道から見える滝（白い水、ぬれた岩、滝つぼ）。まわりの地面は国土地理院の 1 m 標高（routedem.ts の「滝のまわり」。有明山の不動滝だけ 5 m 標高）。
// 確か：白出大滝と早戸大滝の崖の位置と高さ（1 m 標高に段が出る。早戸大滝の落差 50 m は案内のとおり、2 段に分かれる）、不動滝の段（5 m 標高）、水が一筋に細く落ちること（記録の写真）。
// 推定：水の幅、岩の並び、蛇滝と琵琶滝の落差（標高の段から 4〜5 m）、琵琶滝の場所（道場の庭の南の奥。±5 m）、滝つぼの広さ
import { pondNoPlant } from './ponds.ts';
import type { Terrain } from './terrain.ts';

/** 地図の字の位置からの東・北（m） */
type EN = [number, number];
interface Def {
  name: string;
  at: [lat: number, lon: number];
  /** 水の筋。上から下へ */
  line: EN[];
  /** 水の幅（m）：上と下 */
  w: [number, number];
  /** 滝つぼ：まん中と半径（m） */
  pool: [e: number, n: number, r: number];
  /** 崖の口から弧を描いて落ちる水：落差（m）。line は口の真下から滝つぼまでの 2 点 */
  spout?: number;
  /** 溝の中を、岩のあいだを縫って何段も落ちる（岩で所々かくれる） */
  steps?: boolean;
}
const DEFS: Record<string, Def[]> = {
  alps: [
    { name: '白出大滝', at: [36.292813, 137.631140], steps: true, line: [[22, 5], [16, 2], [10, 2], [7, -1], [1, -4], [-5, -6], [-11, -7], [-17, -8], [-23, -10], [-29, -8], [-35, -10], [-41, -10]], w: [1.3, 2.4], pool: [-42, -10, 2.6] },
    { name: '不動滝', at: [36.403673, 137.772567], line: [[-3, -9], [-3, 3], [-7, 9], [-15, 15], [-21, 16], [-27, 18], [-33, 21], [-39, 22], [-45, 26]], w: [0.9, 1.8], pool: [-42.5, 24, 2.8] },
  ],
  tanzawa: [
    { name: '大滝', at: [35.488092, 139.160691], line: [[17, 4], [11, 5], [5, -1], [-1, 1], [-3, 4], [-6, 7], [-9, 8], [-12, 7], [-15, 8], [-17, 11], [-22, 16], [-28, 19], [-34, 24], [-40, 28]], w: [1.8, 3.6], pool: [-17.5, 11.5, 4.2] },
  ],
  takao: [
    { name: '琵琶滝', at: [35.628877, 139.259222], spout: 4.6, line: [[-3, -6.2], [-3, -5]], w: [0.2, 0.42], pool: [-3, -4.9, 1] },
    { name: '蛇滝', at: [35.631798, 139.254203], line: [[-24, -7], [-19, -4.8], [-15.6, -3], [-14.6, -2.6], [-13.6, -2.2], [-12, -1.6], [-9, 1], [-4, 3], [0, 4], [2, 10], [5, 13], [8, 19]], w: [0.45, 0.9], pool: [-12.4, -1.6, 1.4] },
  ],
};

export interface Fall {
  name: string;
  /** 水の筋 */
  pts: { x: number; z: number }[];
  w: [number, number];
  pool: { x: number; z: number; r: number };
  spout?: number;
  steps?: boolean;
}
const memo = new WeakMap<Terrain['meta'], Fall[]>();
export function fallsOf(t: Terrain): Fall[] {
  let L = memo.get(t.meta);
  if (!L) memo.set(t.meta, L = (DEFS[t.region.id] ?? []).map((d) => {
    const ox = (d.at[1] - t.meta.lonW) * t.meta.mLon, oz = (t.meta.latN - d.at[0]) * t.meta.mLat, p = ([e, n]: EN) => ({ x: ox + e, z: oz - n });
    return { name: d.name, pts: d.line.map(p), w: d.w, pool: { ...p([d.pool[0], d.pool[1]]), r: d.pool[2] }, spout: d.spout, steps: d.steps };
  }));
  return L;
}
/** 水の筋までの距離（m）。遠ければ Infinity */
export function fallDist(t: Terrain, x: number, z: number): number {
  let best = Infinity;
  for (const f of fallsOf(t)) {
    if (Math.abs(f.pool.x - x) > 90 || Math.abs(f.pool.z - z) > 90) continue;
    best = Math.min(best, Math.hypot(f.pool.x - x, f.pool.z - z) - f.pool.r);
    for (let i = 1; i < f.pts.length; i++) {
      const a = f.pts[i - 1], b = f.pts[i], dx = b.x - a.x, dz = b.z - a.z, u = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(a.x + dx * u - x, a.z + dz * u - z) - f.w[1] / 2);
    }
  }
  return best;
}
/** 草・木を置かない所（m は水からの余白） */
export const fallNoPlant = (t: Terrain, x: number, z: number, m = 0.4) => !!DEFS[t.region.id] && fallDist(t, x, z) < m;

/** 池と滝：草・木・岩・株を置かない所 */
export const wetNoPlant = (t: Terrain, x: number, z: number, m = 0.4) => pondNoPlant(t.ponds, x, z, m) || fallNoPlant(t, x, z, m + 1.2);

/** 沢の線を、滝の水の筋（1 m 標高の溝）に通す。地図の線は、崖の所を 10〜20 m ずれてまっすぐ通る */
export function fallRivers(t: Terrain, rivers: [number, number][][]): [number, number][][] {
  const F = fallsOf(t).filter((f) => !f.spout);
  if (!F.length) return rivers;
  /** 線の上で、点にいちばん近い区間の番号と距離 */
  const near = (L: [number, number][], x: number, z: number) => { let b = -1, bd = 25; for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], dx = L[i][0] - ax, dz = L[i][1] - az, u = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(ax + dx * u - x, az + dz * u - z); if (d < bd) { bd = d; b = i; } } return b; };
  return rivers.map((L) => {
    for (const f of F) {
      const e = f.pts[f.pts.length - 1], a = near(L, f.pts[0].x, f.pts[0].z), b = near(L, e.x, e.z);
      if (a < 0 || b < 0) continue;
      const pts = f.pts.map((p): [number, number] => [p.x, p.z]);
      L = a <= b ? [...L.slice(0, a), ...pts, ...L.slice(b)] : [...L.slice(0, b), ...pts.reverse(), ...L.slice(a)];
    }
    return L;
  });
}

/** 地図の字は「滝」と同じ種類でも、滝ではない所：沢の出合と、尾根の地名 */
export const NOT_FALL = new Set(['三股', '二俣', '千天出合', '牛首']);
