// 中央アルプスの稜線の砂地：乗越浄土・山荘のまわり・木曽駒への広い登り・山頂。広がりは国土地理院の空中写真をなぞった（誤差 3〜5 m）。
// 黄土色の花こう岩の砂れきで、ハイマツも草もほとんど生えない。道のわきの幅は推定
import { trailDistAt, type Terrain } from './terrain.ts';
import { smoothstep } from './noise.ts';

/** 基準点（緯度・経度）と、そこからの [東, 南]（m）の輪 */
const AREAS: { at: [number, number]; ring: [number, number][] }[] = [
  // 頂上山荘の分かれから、木曽駒ヶ岳への広い砂の斜面
  { at: [35.788, 137.806], ring: [[-84, -106], [-65, -102], [-45, -86], [-38, -60], [-12, -45], [-5, -5], [15, 15], [20, 42], [40, 50], [44, 60], [22, 66], [0, 62], [-14, 47], [-23, 30], [-28, 10], [-32, -10], [-35, -30], [-52, -60], [-63, -80], [-83, -97]] },
  // 頂上山荘のまわりと、テント場
  { at: [35.788, 137.806], ring: [[40, 50], [34, 20], [22, -10], [16, -34], [45, -30], [60, -26], [75, -6], [122, 10], [124, 62], [96, 60], [78, 52], [58, 34], [44, 60]] },
  // 木曽駒ヶ岳の山頂
  { at: [35.78955, 137.80445], ring: [[-40, -14], [-34, -21], [-12, -24], [5, -21], [22, -21], [38, -17], [45, -6], [32, 5], [14, 9], [13, 22], [9, 38], [-3, 38], [-2, 20], [-7, 6], [-24, -4], [-37, -5]] },
  // 乗越浄土
  { at: [35.7835, 137.8091], ring: [[76, 60], [84, 34], [100, 31], [128, 34], [150, 40], [156, 62], [140, 84], [108, 88], [84, 84]] },
  // 宝剣山荘の前と南
  { at: [35.7835, 137.8091], ring: [[-26, 22], [-12, 24], [-3, 18], [6, 22], [10, 40], [34, 42], [52, 40], [54, 50], [32, 54], [6, 60], [-6, 72], [-20, 64], [-30, 52], [-32, 38]] },
  // 天狗荘のまわりと、2 つの山荘のあいだ
  { at: [35.7835, 137.8091], ring: [[-52, -22], [-46, -50], [-30, -52], [-22, -30], [-24, -6], [-20, 14], [-26, 22], [-34, 6], [-46, -8]] },
];
/** 砂の帯の道：点と、わきの幅（m）。まわりが広く踏まれている */
const WIDE = 2.6;

const cache = new WeakMap<Terrain['meta'], { x0: number; x1: number; z0: number; z1: number; p: [number, number][] }[]>();
function rings(t: Terrain) {
  let r = cache.get(t.meta);
  if (!r) cache.set(t.meta, r = AREAS.map(({ at, ring }) => {
    const x = (at[1] - t.meta.lonW) * t.meta.mLon, z = (t.meta.latN - at[0]) * t.meta.mLat, p = ring.map(([e, s]): [number, number] => [x + e, z + s]), xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
    return { x0: Math.min(...xs) - 3, x1: Math.max(...xs) + 3, z0: Math.min(...zs) - 3, z1: Math.max(...zs) + 3, p };
  }));
  return r;
}
/** 輪までの距離（中は負） */
function ringDist(p: [number, number][], x: number, z: number): number {
  let d = Infinity, inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, az] = p[j], [bx, bz] = p[i], dx = bx - ax, dz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(x - ax - dx * u, z - az - dz * u));
    if ((az > z) !== (bz > z) && x < ax + (dx * (z - az)) / (dz || 1e-9)) inside = !inside;
  }
  return inside ? -d : d;
}

/** 稜線の広い道が通る四角（中岳の両がわ） */
const RIDGE = { x0: 2280, x1: 2720, z0: 2470, z1: 3260 };
/** 砂の効き方（0〜1）。ふちは少しゆらす */
export function komaSand(t: Terrain, x: number, z: number): number {
  if (t.region.id !== 'kisokoma' || x < 2100 || x > 2900 || z < 2400 || z > 3300) return 0;
  const n = 1.6 * t.noiseB(x / 3.1, z / 3.1) + 0.9 * t.noiseA(x / 9, z / 9);
  let k = 0;
  for (const q of rings(t)) if (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1) k = Math.max(k, 1 - smoothstep(-1.4, 1, ringDist(q.p, x, z) + n));
  if (k < 1 && t.trails.length && x > RIDGE.x0 && x < RIDGE.x1 && z > RIDGE.z0 && z < RIDGE.z1) k = Math.max(k, 1 - smoothstep(WIDE - 0.9, WIDE + 1, trailDistAt(t, x, z) + n * 0.6));
  return k;
}
