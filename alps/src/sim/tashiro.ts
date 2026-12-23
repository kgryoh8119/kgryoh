// 穂高橋と田代橋（中州をはさんで並ぶ 2 本の橋）。
// 位置・長さ・幅は国土地理院の空中写真、岸と中州の高さは航空レーザ測量の標高（DEM5A）から読んだ。床の高さ・桁の厚み・欄干の寸法は写真からの推定
import { smoothstep } from './noise.ts';
import type { Bridge } from './features.ts';
import type { Shore } from './kappabashi.ts';

export interface TasSpan { name: string; x: number; z: number; dx: number; dz: number; len: number }
const span = (name: string, x: number, z: number, x1: number, z1: number): TasSpan => { const len = Math.hypot(x1 - x, z1 - z); return { name, x, z, dx: (x1 - x) / len, dz: (z1 - z) / len, len }; };
/** 床の高さ・床の幅・欄干の高さ・桁の厚み・柱の間隔（m） */
export const TAS = { x: 5582, z: 19896, y: 1498.35, w: 5.2, railH: 1.1, girder: 1.25, post: 1.85 };
/** 右岸（西）から中州、中州から左岸（東）へ */
export const TAS_SPANS = [span('穂高橋', 5557.3, 19887.9, 5573.9, 19896), span('田代橋', 5584.4, 19899.1, 5607.2, 19904.6)];

export const tasXZ = (s: TasSpan, u: number, v: number): [number, number] => [s.x + s.dx * u - s.dz * v, s.z + s.dz * u + s.dx * v];
export const tasUV = (s: TasSpan, x: number, z: number): [number, number] => { const a = x - s.x, b = z - s.z; return [a * s.dx + b * s.dz, -a * s.dz + b * s.dx]; };

// 5 m 間隔の地面の高さ（1490 m からの 10 cm 単位。-- は測れていない所＝水面）
const X0 = 5530, Z0 = 19850, NX = 23, ST = 5, WATER_Y = 1494.05;
const H = [
  '76 70 61 59 59 61 70 73 74 52 -- -- -- -- -- -- 55 55 -- 51 54 59 69',
  '83 79 70 69 63 52 70 75 73 -- -- -- -- -- -- -- -- -- 52 58 61 65 75',
  '84 81 75 74 68 57 65 69 67 -- -- -- -- -- -- -- 48 50 53 64 67 70 75',
  '84 83 79 78 73 65 59 61 61 -- -- -- -- -- -- -- 48 51 56 69 73 74 74',
  '83 82 82 81 80 78 49 45 -- -- 58 51 46 -- -- -- 53 60 67 74 72 70 70',
  '82 81 83 82 81 78 48 41 -- 72 68 60 46 -- -- -- 57 67 73 72 71 71 67',
  '81 80 81 82 82 79 -- -- -- 73 76 68 46 -- -- -- 62 71 74 72 70 70 68',
  '80 79 80 80 81 78 -- -- -- 76 81 73 47 -- -- -- 67 73 73 72 71 70 68',
  '79 76 76 75 70 62 -- -- 54 82 82 73 -- -- -- 44 75 78 75 72 72 72 69',
  '78 74 74 70 62 51 -- -- 60 81 81 71 -- -- -- 44 78 81 80 72 72 73 72',
  '77 75 71 61 55 -- -- -- 66 77 75 65 -- -- -- 47 81 81 80 77 76 75 74',
  '77 74 69 52 40 -- 40 50 65 69 61 52 -- -- -- 50 79 80 77 71 72 72 75',
  '76 75 61 -- -- -- 46 57 72 71 58 48 -- -- -- 58 78 77 75 73 74 75 76',
  '74 73 55 -- -- -- 50 60 74 66 54 44 -- -- -- 64 76 75 74 74 76 77 76',
  '69 67 -- -- -- -- 47 53 57 47 -- -- -- 44 54 69 76 77 77 75 75 75 73',
  '67 64 -- -- -- -- 45 48 47 43 -- -- -- 49 57 69 77 77 75 73 73 74 72',
  '66 60 -- -- -- -- 45 48 47 42 -- -- 44 58 67 72 70 69 69 70 73 75 73',
  '61 54 -- -- -- -- 47 47 46 41 -- -- 48 60 68 68 65 64 65 67 71 74 72',
  '51 -- -- -- -- 41 45 43 42 -- 40 42 58 62 63 62 64 67 70 72 71 71 69',
].map((r) => r.split(' ').map((v) => (v === '--' ? WATER_Y : 1490 + +v / 10)));
const X1 = X0 + (NX - 1) * ST, Z1 = Z0 + (H.length - 1) * ST;
export const tasNear = (x: number, z: number) => x > X0 && z > Z0 && x < X1 && z < Z1;

/** 細かい高さと岸の線を使う割合（ふちで 0） */
export const tasEdge = (x: number, z: number) => (tasNear(x, z) ? edge(x, z) : 0);
const edge = (x: number, z: number) => smoothstep(0, 14, Math.min(x - X0, z - Z0, X1 - x, Z1 - z));
function grid(x: number, z: number): number {
  const a = (x - X0) / ST, b = (z - Z0) / ST, i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j;
  return (H[j][i] * (1 - f) + H[j][i + 1] * f) * (1 - g) + (H[j + 1][i] * (1 - f) + H[j + 1][i + 1] * f) * g;
}
/** 岸の様子：高さで決める（水面から 30 cm までが水、1.5 m までが川原） */
export function tasShore(x: number, z: number): Shore | null {
  if (!tasNear(x, z)) return null;
  const d = grid(x, z) - WATER_Y + 0.12 * Math.sin(x * 0.61 + z * 0.27) + 0.1 * Math.sin(z * 0.83 - x * 0.35), water = 1 - smoothstep(0.2, 0.42, d);
  return { k: edge(x, z) * (1 - smoothstep(1.6, 2.6, d) * 0.6), water, gravel: (1 - water) * (1 - smoothstep(1.1, 1.8, d)), bank: 0, d: (d - 0.3) * 13, lawn: 0.35 };
}
/** 川底・川原・中州と、橋のたもとの高さ（y はもとの高さ） */
export function tasHeight(x: number, z: number, y: number): number {
  if (!tasNear(x, z)) return y;
  let h = y + (grid(x, z) - y) * edge(x, z);
  // どちらかの橋の下なら、もう 1 本の橋のたもとの盛り土は伸ばさない
  const under = TAS_SPANS.find((s) => { const [u, v] = tasUV(s, x, z); return u > 0 && u < s.len && Math.abs(v) < 14; });
  for (const s of TAS_SPANS) {
    const [u, v] = tasUV(s, x, z), e = Math.max(-u, u - s.len), w = Math.abs(v);
    if (e > 24 || w > 14 || (under && under !== s)) continue;
    // 道のたもと：床の高さから、ゆるく地面へ下りる。橋の下へは急に落とす
    h = Math.max(h, TAS.y - 0.06 - 0.055 * Math.max(0, e - 2) - 0.6 * Math.max(0, w - 3.1) - (e < -0.3 ? 2.5 * (-0.3 - e) : 0));
    if (w < 3.6 && e < 1.5) h = Math.min(h, TAS.y - 0.06);
  }
  return h;
}
/** 橋の床の上なら、その高さ */
export function tasWalkY(x: number, z: number): number | null {
  if (!tasNear(x, z)) return null;
  for (const s of TAS_SPANS) { const [u, v] = tasUV(s, x, z); if (u >= -0.4 && u <= s.len + 0.4 && Math.abs(v) <= TAS.w / 2 + 0.1) return TAS.y; }
  return null;
}
/** 欄干にぶつかったときの行き先。why があれば止まる理由 */
export function tasBlock(x0: number, z0: number, x1: number, z1: number): { x: number; z: number; why?: string } | null {
  if (!tasNear(x1, z1)) return null;
  const R = TAS.w / 2 - 0.4;
  for (const s of TAS_SPANS) {
    const [u0, v0] = tasUV(s, x0, z0), [u, v] = tasUV(s, x1, z1);
    if (u < 0 || u > s.len || Math.abs(v) > R + 1.5) continue;
    if (Math.abs(v0) < R && Math.abs(v) >= R) { const [x, z] = tasXZ(s, u, Math.sign(v) * (R - 0.01)); return { x, z }; }
    if (Math.abs(v0) >= R && Math.abs(v) < R && u0 > 0.3 && u0 < s.len - 0.3) return { x: x0, z: z0, why: '橋の下はくぐれない。たもとから橋の上へ' };
  }
  return null;
}

const near = (p: [number, number], x: number, z: number) => Math.hypot(p[0] - x, p[1] - z) < 2;
/** 地図の車道（橋の線から 3〜6 m 北にずれている）を、橋の真ん中に通す */
export function tasRoad(line: [number, number][]): [number, number][] {
  const [a, b] = TAS_SPANS, on = (s: TasSpan, u: number) => tasXZ(s, u, 0);
  return line.flatMap((p) => (near(p, 5585.5, 19895.3) ? [on(a, -1.5), on(a, a.len + 1.5), on(b, -1.5), on(b, b.len + 1.5)] : [p]));
}
/** 左岸の川べりの道：地図の線は水面にかかっているので、岸の上へ 5〜8 m 寄せる */
const BANK: [number, number, number, number][] = [[5595.1, 19929.9, 5601, 19933], [5577.8, 19945.7, 5585, 19951], [5546.5, 19965.9, 5552, 19973.5], [5536.4, 19974.5, 5542.5, 19981], [5529.7, 19986, 5537, 19990.5], [5529.2, 20001.4, 5533.5, 20003]];
export const tasPath = (line: [number, number][]): [number, number][] => line.map((p) => { const q = BANK.find((b) => near(p, b[0], b[1])); return q ? [q[2], q[3]] : p; });

export const tasBridges = (): Bridge[] => TAS_SPANS.map((s) => { const [x, z] = tasXZ(s, s.len / 2, 0); return { name: s.name, kind: 'road', x, z, y: TAS.y, y0: TAS.y, y1: TAS.y, dx: s.dx, dz: s.dz, len: s.len, w: TAS.w, camber: 0 }; });
/** 木を生やさない所 [x, z, 半径] */
export function tasClear(): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const s of TAS_SPANS) for (let u = -9; u <= s.len + 9; u += 2.5) for (const v of [-2.6, 0, 2.6]) out.push([...tasXZ(s, u, v), 2.4]);
  return out;
}
