// 上高地バスターミナルとビジターセンター：建物の位置と大きさ、駐車場の区画、広場、停まっているバス、看板と人の立つ所。
// 出典：駐車場の区画線・屋根の形・明るい敷石の広場は国土地理院の空中写真、建物の位置は国土地理院の地図の外形。
// インフォメーションセンター・観光センター・バス乗り場の形は旅の記録の写真で見比べた（写真は形の参考だけ）。
// 推定：高さ全般、色、階の割り方、郵便局とお手洗いの細かい形、ビジターセンターの外観（空中写真の屋根から起こした。壁の写真は見つかっていない）
import type { OwnBld } from './buildings.ts';
import type { PlazaKind } from './landmarks.ts';

const rad = Math.PI / 180;
/** 方位 az の線の上に v、右へ u ずらした点 */
export const offAz = (x: number, z: number, az: number, u: number, v: number): [number, number] => { const a = az * rad; return [x + Math.cos(a) * u + Math.sin(a) * v, z + Math.sin(a) * u - Math.cos(a) * v]; };

// ビジターセンターの屋根の座標：along は棟の向き（方位 62°）、perp は南東。西の棟の明かり取りのまん中が原点
const vc = (along: number, perp: number) => offAz(6891.1, 19303.9, 62, perp, along);
const W = vc(-3.4, -2.3), EA = vc(19.25, -5.2);
/** 専用の形で描く建物。from は、置きかえる地図の外形のまん中 */
export const KAMI_OWN: OwnBld[] = [
  // 屋根は空中写真で、地図の外形より東へ 6 m ほど長い
  { own: 'info', x: 6558.9, z: 19641.4, L: 40, W: 20, az: 76, h: 5.6, from: [6556, 19642.1] },
  { own: 'kanko', x: 6550, z: 19690.4, L: 36, W: 21, az: 77, h: 5.9 },
  { own: 'busroof', x: 6530.5, z: 19668.8, L: 25, W: 14, az: 167, h: 2.8, open: true },
  { own: 'termwc', x: 6534.8, z: 19624.2, L: 11.5, W: 14, az: 75, h: 2.9 },
  { own: 'post', x: 6585.5, z: 19679.3, L: 13, W: 15, az: 166, h: 3.2 },
  { own: 'vcw', x: W[0], z: W[1], L: 21.2, W: 17.4, az: 62, h: 5.2, from: [6895.9, 19297.7] },
  { own: 'vce', x: EA[0], z: EA[1], L: 21.2, W: 23.6, az: 62, h: 3.4, from: [6897.3, 19281.8] },
  { own: 'vcwc', x: 6890.8, z: 19239, L: 10, W: 9, az: 35, h: 2.7 },
];
/** 看板：建物の中の位置 [右, 前]・床からの高さ・向き（方位） */
export const OWN_BOARD: Record<string, { at: [number, number]; h: number; face: number }> = {
  info: { at: [10.32, -1.2], h: 2.72, face: 166 }, kanko: { at: [-12.72, -5], h: 3.86, face: 347 }, busroof: { at: [7.95, 0], h: 2.36, face: 257 },
  termwc: { at: [7.24, 0], h: 1.85, face: 165 }, post: { at: [0, 6.72], h: 2.6, face: 166 }, vcw: { at: [-8.92, 5.4], h: 3.1, face: 332 }, vcwc: { at: [4.72, 0], h: 1.75, face: 125 },
};

type P2 = [number, number];
const rect = (x: number, z: number, hw: number, hd: number, az: number): P2[] => [offAz(x, z, az, -hw, -hd), offAz(x, z, az, hw, -hd), offAz(x, z, az, hw, hd), offAz(x, z, az, -hw, hd)];
/** 舗装の 1 枚：形・目地の向き・敷石の大きさ（m。0 は目地なし）・色 */
export interface Pave { p: P2[]; az: number; st: number; c: [number, number, number]; j?: [number, number, number] }
const slab = (p: P2[], az: number): Pave => ({ p, az, st: 0.9, c: [138, 136, 131], j: [108, 105, 100] }), pale = (p: P2[], az: number): Pave => ({ p, az, st: 0.9, c: [162, 157, 146], j: [130, 126, 117] });
const brick = (p: P2[], az: number): Pave => ({ p, az, st: 0.6, c: [158, 104, 84], j: [126, 92, 78] });
const INFO = (u: number, v: number) => offAz(6558.9, 19641.4, 76, u, v);
/** 舗装（下から順に重ねる）。駐車場・テラス・れんがの形は空中写真から */
export const KAMI_PAVE: Pave[] = [
  { p: [[6431.5, 19647], [6520.5, 19634.4], [6523.5, 19655], [6528, 19683.5], [6531.5, 19706.5], [6525.7, 19711], [6449.5, 19722.1]], az: 77, st: 0, c: [104, 104, 104] },
  slab(rect(6530.5, 19668.8, 7.9, 15.4, 167), 77),
  slab(rect(6553.3, 19668.2, 12.8, 15.3, 77), 77),
  slab(rect(...INFO(12.5, 0), 2.6, 20.6, 76), 76),
  slab(rect(6537, 19654, 4.8, 7.6, 76), 76),
  brick(rect(6530.6, 19647.2, 5, 8.8, 76), 76),
  brick(rect(...INFO(13.2, -11.8), 3.3, 9, 76), 76),
  slab(rect(...offAz(6585.5, 19679.3, 166, 0, 9), 4.4, 2.6, 166), 76),
  slab(rect(...offAz(6534.8, 19624.2, 75, 8.8, 0), 1.9, 6.4, 75), 75),
  // ビジターセンター：明るい敷石のテラス（植え込みを回りこむ細い腕がある）、南西の広がり、玄関の前のれんが
  pale([[6862.6, 19291.2], [6871.6, 19285.5], [6878.6, 19280.8], [6880.9, 19277.1], [6881.7, 19274.6], [6883, 19275], [6882.2, 19279], [6883.9, 19282.1], [6887, 19282.6], [6889.2, 19280.4], [6890, 19277.4], [6891.4, 19277.8], [6890.8, 19281], [6888.6, 19284], [6889.6, 19293.6], [6875.1, 19300], [6871.6, 19292.9], [6867.6, 19291.7]], 62),
  pale([[6848, 19310.2], [6853.9, 19305.8], [6859.5, 19314], [6858.2, 19315.5], [6848.9, 19315.2]], 45),
  brick(rect(...vc(5.4, -13.2), 2.6, 3.4, 62), 62),
];
/** 駐車場のふちの縁石 */
export const KERB: P2[] = [[6449.5, 19722.1], [6431.5, 19647], [6520.5, 19634.4]];
/** 草・道の帯・木を置かない四角。field でない広場として登録する。own は kamiterm.ts が描くもの */
export const KAMI_PLAZA: { x: number; z: number; hw: number; hd: number; az: number; kind: PlazaKind; own: boolean; c?: [number, number, number] }[] = [
  { x: 6478, z: 19663, hw: 23.5, hd: 44, az: 81.5, kind: 'asphalt', own: true }, { x: 6486.5, z: 19692, hw: 23.5, hd: 38.5, az: 79.5, kind: 'asphalt', own: true }, { x: 6500, z: 19672, hw: 24.5, hd: 36, az: 176.5, kind: 'asphalt', own: true },
  { x: 6530.5, z: 19668.8, hw: 7.9, hd: 15.4, az: 167, kind: 'slab', own: true }, { x: 6553.3, z: 19668.2, hw: 12.8, hd: 15.3, az: 77, kind: 'slab', own: true },
  { x: 6530.6, z: 19647.2, hw: 5, hd: 8.8, az: 76, kind: 'brick', own: true }, { x: INFO(13, 0)[0], z: INFO(13, 0)[1], hw: 3, hd: 20.6, az: 76, kind: 'slab', own: true },
  { x: 6869.7, z: 19274.6, hw: 12, hd: 14.5, az: 62, kind: 'gravel', own: false, c: [116, 114, 109] },
  { x: 6877.5, z: 19288.2, hw: 5.6, hd: 12.5, az: 57, kind: 'slab', own: true }, { x: 6853.6, z: 19311, hw: 4, hd: 4.4, az: 45, kind: 'slab', own: true },
];
const inRect = (q: { x: number; z: number; az: number }, hw: number, hd: number, x: number, z: number) => { const a = q.az * rad, dx = x - q.x, dz = z - q.z; return Math.abs(dx * Math.cos(a) + dz * Math.sin(a)) < hw && Math.abs(dx * Math.sin(a) - dz * Math.cos(a)) < hd; };
/** 下草・倒木を置かない所（舗装の上と、建物の中・軒下） */
export const kamiNoPlant = (x: number, z: number) => x > 6400 && x < 6960 && z > 19200 && z < 19760 && (KAMI_PLAZA.some((q) => inRect(q, q.hw + 0.4, q.hd + 0.4, x, z)) || KAMI_OWN.some((q) => inRect(q, q.W / 2 + 1.4, q.L / 2 + 1.4, x, z)));
/** 木を置かない所（建物のまわり 4〜6.5 m。枝が屋根に刺さらない） */
export const kamiNoTree = (x: number, z: number) => x > 6400 && x < 6960 && z > 19200 && z < 19760 && (KAMI_PLAZA.some((q) => inRect(q, q.hw + 1, q.hd + 1, x, z)) || KAMI_OWN.some((q) => { const m = q.own === 'vcw' || q.own === 'vce' ? 6.5 : 4.2; return inRect(q, q.W / 2 + m, q.L / 2 + m, x, z); }));
/** 駐車場の白線：列のまん中・列の長さ・区画の奥行き（列の向き 77°、区画は 3.2 m おき） */
export const STALLS = [{ x: 6460.5, z: 19660.7, len: 38, d: 11.5 }, { x: 6478.7, z: 19668.8, len: 70, d: 12 }, { x: 6485.3, z: 19693.3, len: 68, d: 10.6 }] as const;
export const ROW_AZ = 77;
const stall = (r: number, n: number, off = 0): [number, number] => offAz(STALLS[r].x, STALLS[r].z, ROW_AZ, off, -STALLS[r].len / 2 + (n + 0.5) * 3.2);
/** 停まっているバス：区画の向き（347°）に頭をそろえる。1 台は乗り場の前 */
export const KAMI_BUSES: { x: number; z: number; az: number }[] = [
  ...([[0, 8], [0, 9], [0, 10], [1, 3], [1, 17]] as const).map(([r, n]) => { const [x, z] = stall(r, n); return { x, z, az: 347 }; }),
  { x: 6519.2, z: 19664, az: 172 }, { x: 6497.5, z: 19642.4, az: 82 },
];
/** 停まっている車（南の列の東の端）：[x, z, 向き, 色の番号] */
export const KAMI_CARS: { x: number; z: number; az: number; c: number }[] = ([[17, 1], [18, 4], [19, 0], [1, 2]] as const).map(([n, c]) => { const [x, z] = stall(2, n, n > 9 ? -2 : 2); return { x, z, az: 347, c }; });

/** 木のテーブル：空中写真の黒い点のとおり、まん中に植え込みを置いて 3 列 5 台ずつ（およそ 4 m おき） */
export const KAMI_TABLES: { x: number; z: number; az: number }[] = [-4.2, 0, 4.2].flatMap((u) => [-8.4, -4.2, 0, 4.2, 8.4].filter((v) => u || v).map((v) => { const [x, z] = offAz(6547, 19669, 77, u, v); return { x, z, az: 77 }; }));
/** 広場のまん中の、石を積んだ丸い植え込み */
export const KAMI_FONT = { x: 6547, z: 19669, r: 1.5 };
/** 駐車場のふちの低い木の柵 */
export const KAMI_FENCES: [number, number][][] = [[[6523.2, 19638.5], [6523.9, 19652.5]], [[6526.2, 19684.6], [6527, 19704.5]]];
/** バス乗り場の柱（建物の中の位置） */
export const BUS_POSTS: [number, number][] = [-5.2, 5.2].flatMap((u) => [-11, -3.7, 3.7, 11].map((v) => [u, v] as [number, number]));
/** ビジターセンターの前の丸い植え込み：まん中と半径 2 つ、向き */
export const VC_BEDS: { x: number; z: number; a: number; b: number; az: number }[] = [{ x: 6874.2, z: 19289.2, a: 3.1, b: 3.1, az: 0 }, { x: 6886, z: 19277.2, a: 3, b: 4.6, az: 335 }];

/** ぶつかる物：[x, z, 向き（方位）, 半分の幅, 半分の長さ] */
export function kamiSolids(): [number, number, number, number, number][] {
  const B = KAMI_OWN.find((q) => q.own === 'busroof')!, k = KAMI_OWN.find((q) => q.own === 'kanko')!;
  return [
    ...BUS_POSTS.map(([u, v]) => [...offAz(B.x, B.z, B.az, u, v), B.az, 0.4, 0.4] as [number, number, number, number, number]),
    [...offAz(k.x, k.z, k.az, -2, -20.6), k.az + 90, 0.65, 4.4],
    [KAMI_FONT.x, KAMI_FONT.z, 77, 1.15, 1.15],
    ...VC_BEDS.map((q) => [q.x, q.z, q.az, q.a * 0.75, q.b * 0.75] as [number, number, number, number, number]),
  ];
}
const who = (p: [number, number], to: [number, number]) => ({ x: p[0], z: p[1], to });
/** 広場・乗り場・ビジターセンターの前の人：立つ所と見る所 */
export const TERM_PEOPLE = [
  who(offAz(6530.5, 19668.8, 167, 2.4, -6.5), [6515, 19662]), who(offAz(6530.5, 19668.8, 167, 3.4, -1), [6515, 19668]), who(offAz(6530.5, 19668.8, 167, 1.2, 5.6), [6515, 19676]),
  who([6545, 19660.6], [6540, 19600]), who([6547, 19660], [6545, 19660.6]), who([6561, 19673.6], [6556, 19690]), who([6539.5, 19677.6], [6545, 19690]), who([6560, 19656.4], [6558, 19642]),
];
export const VC_PEOPLE = [who([6881.4, 19287.4], [6890, 19300]), who([6868.4, 19276.8], [6800, 19200]), who([6870, 19275.6], [6800, 19200]), who([6884.6, 19291.6], [6893, 19294])];
