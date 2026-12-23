// 穂高神社奥宮と明神池（上高地・明神）：池の岸の線・水面・底の深さ、岩の小島、桟橋、境内の砂利、建物と鳥居の位置と寸法。
// 出典：池の岸・小島・浅い砂地・桟橋・御船の位置は国土地理院の空中写真、建物の位置と大きさは国土地理院の地図の外形、
// 地面と水面の高さは国土地理院の標高タイル（DEM5A。水面は 1,524.1 m）から読み取った。建物の形は旅の記録の写真で見比べた（写真は形の参考だけ）。
// 推定：高さ全般（鳥居・拝所・本殿・屋根）、拝所の細かい位置（±4 m ほど）、色、水の深さ、桟橋の先の屋根の寸法
import { clamp, smoothstep } from './noise.ts';
import { shoreField, type ShoreField } from './sdf.ts';
import type { Shore } from './kappabashi.ts';
import type { OwnBld } from './buildings.ts';

const LEVEL = 1524.1;
/** 形を使う範囲（ゲームの座標、m）と、池の真ん中 */
export const OKU = { x0: 8964, z0: 18712, x1: 9224, z1: 18912, x: 9095, z: 18815, level: LEVEL } as const;

/** 池の岸の線：[x, z] */
const POND: [number, number][] = [[9113, 18864.6], [9122.6, 18863.2], [9124.4, 18857], [9127, 18851.6], [9144, 18849], [9158, 18843], [9164, 18833], [9160, 18819], [9170, 18814], [9182, 18812], [9186, 18805], [9182, 18792], [9174, 18782], [9162, 18779], [9152, 18786], [9141, 18786], [9140, 18780], [9146, 18772], [9161, 18761], [9182, 18752], [9199, 18742], [9200, 18735], [9182, 18740], [9161, 18747], [9149, 18760], [9138, 18770], [9126, 18770], [9121, 18762], [9127, 18754], [9137, 18746], [9132, 18734], [9119, 18733], [9106, 18736], [9102, 18746], [9087, 18754], [9084, 18765], [9068, 18767], [9051, 18771], [9040, 18767], [9024, 18777], [9022, 18787], [9032, 18793], [9027, 18808], [9017, 18810], [9016, 18821], [9007, 18826], [8996, 18816], [8991, 18810], [8989, 18827], [8986, 18840], [8993, 18852], [8979, 18860], [8982, 18878], [9000, 18885], [9020, 18878], [9045, 18876], [9049, 18865], [9062, 18864], [9070, 18850], [9051, 18827], [9054, 18818], [9060, 18819], [9077, 18844], [9079, 18849], [9094, 18847], [9104, 18857]];
/** 二之池と一之池の岩の小島：[x, z, 半径, 木の数] */
export const ISLETS: [number, number, number, number][] = [
  [9039.4, 18836.1, 1.7, 1], [9038.7, 18843.6, 1.4, 0], [9049.4, 18839.4, 2.1, 1], [9056.7, 18840.9, 1.7, 1], [9057.8, 18849.4, 2.2, 1], [9051.7, 18858.2, 1.8, 1],
  [9037, 18855.9, 2.3, 1], [9031.2, 18853.1, 1, 0], [9026.7, 18859.1, 1.9, 1], [9023.9, 18865.8, 2.7, 2], [9030.9, 18865.9, 1.7, 1], [9011.1, 18847.2, 1.4, 1],
  [8995, 18869.6, 4.2, 3], [9003.4, 18869.2, 2.6, 1], [9050, 18810.6, 0.9, 0], [9141, 18812.2, 1.3, 0], [9166, 18813.6, 0.9, 0],
];
/** 砂のたまった浅い所（空中写真で明るく見える所）：桟橋の前から東の入り江まで */
const SHOAL: [number, number][] = [[9082, 18856], [9089, 18825], [9098, 18812], [9112, 18805], [9126, 18793], [9136, 18785], [9146, 18776], [9200, 18770], [9200, 18872], [9100, 18872]];
/** 木の生えていない草の州（空中写真から）：池の北東の 2 本 */
const BAR: [number, number][] = [[9118, 18762], [9128, 18750], [9146, 18740], [9205, 18722], [9214, 18770], [9196, 18796], [9184, 18786], [9150, 18790], [9136, 18784], [9140, 18772], [9124, 18774]];
/** 二之池のふちに積もった流木：両端の [x, z] と太さ */
export const LOGS: [number, number, number, number, number][] = [
  [9078.6, 18848.6, 9068.2, 18859.8, 0.24], [9077.4, 18850.6, 9064.6, 18865.4, 0.2], [9080.2, 18851.2, 9070.8, 18843.4, 0.17], [9075.6, 18849.4, 9073, 18862, 0.13],
  [9071, 18845.8, 9063.8, 18834.6, 0.15], [9063.2, 18866.6, 9060.6, 18856, 0.12], [9067.6, 18841.2, 9058.8, 18830.8, 0.11],
];
/** 池の中の立ち枯れの木：[x, z, 水面からの高さ] */
export const OKU_DEAD: [number, number, number][] = [[9044.2, 18846.6, 6.4], [9018.6, 18856.4, 5.2], [9033.8, 18862.4, 4.2], [9006.4, 18838.2, 5.8], [9059.4, 18854.6, 3.6], [9024.4, 18842.6, 3.1]];

const flat = (P: readonly (readonly [number, number])[]) => P.flatMap((p) => [p[0], p[1]]);
const disc = (x: number, z: number, r: number) => Array.from({ length: 12 }, (_, i) => [x + Math.cos((i * Math.PI) / 6) * r * (0.88 + 0.2 * Math.sin(i * 2.4 + x)), z + Math.sin((i * Math.PI) / 6) * r]).flat();
let sdf: ShoreField | null = null, shoal: ShoreField | null = null, bar: ShoreField | null = null;
const FAR = 16;

/** 池と神社のまわりか（ほかの場所では何もしない） */
export const okuNear = (x: number, z: number) => x > OKU.x0 && x < OKU.x1 && z > OKU.z0 && z < OKU.z1;
/** 岸の線からの距離（m。水の中は負、16 m で頭打ち） */
export function okuDist(x: number, z: number): number {
  if (!okuNear(x, z)) return FAR;
  sdf ??= shoreField([flat(POND), ...ISLETS.map(([a, c, r]) => disc(a, c, r))], OKU.x0, OKU.z0, OKU.x1, OKU.z1, 1, FAR, false);
  return sdf.at(x, z);
}
/** 水の深さ（d は岸からの距離。負の数）。浅い砂地は 0.45 m まで、流れの筋と奥は 1.7 m まで（推定） */
function depthAt(x: number, z: number, d: number): number {
  shoal ??= shoreField([flat(SHOAL)], OKU.x0, OKU.z0, OKU.x1, OKU.z1, 2, 12, false);
  const o = Math.max(0, -d), k = smoothstep(-4, 4, shoal.at(x, z)), two = x < 9068 && z > 18824;
  const max = 0.45 + (two ? 0.6 : 1.25) * k;
  return max * (1 - Math.exp((-0.08 - 0.34 * o * (0.5 + 0.5 * k)) / max));
}
/** 草の州か */
export const okuBar = (x: number, z: number) => okuNear(x, z) && x > 9112 && z < 18802 && (bar ??= shoreField([flat(BAR)], OKU.x0, OKU.z0, OKU.x1, OKU.z1, 2, 12, false)).at(x, z) < 0;

/** 岸の様子。範囲の外と、岸から離れた所は null */
export function okuShore(x: number, z: number): (Shore & { bed: number }) | null {
  if (!okuNear(x, z)) return null;
  const d = okuDist(x, z);
  if (d >= 7) return null;
  const wob = 0.3 * Math.sin(x * 0.7 + z * 0.4) + 0.25 * Math.sin(z * 0.93 - x * 0.31), water = 1 - smoothstep(-0.35, 0.35, d);
  const beach = okuBar(x, z) ? 0.6 * (1 - smoothstep(1, 2.4, d + wob)) : 0.2 * (1 - smoothstep(0.4, 1.2, d + wob));
  return { k: 1 - smoothstep(4, 7, d), water, bank: 0, gravel: beach * (1 - water), d, bed: depthAt(x, z, d), lawn: 0.4 };
}

/** 池の底と岸の高さ（y はもとの高さ） */
export function okuHeight(x: number, z: number, y: number): number {
  if (!okuNear(x, z)) return y;
  const d = okuDist(x, z);
  if (d < 0) return LEVEL - depthAt(x, z, d);
  // 岸は水より少し高くし、低い土地（西と北東の岸）へはゆるく下げる
  const land = Math.max(y, LEVEL + 0.26 - 0.7 * smoothstep(6, 15.5, d));
  return LEVEL - 0.06 + (land - LEVEL + 0.06) * smoothstep(-0.25, 1.5, d);
}

// ---------------------------------------------------------------- 桟橋

const rad = Math.PI / 180;
/** 桟橋：u は岸の付け根 → 池の先、v は右（m）。床は水面から 0.42 m */
export const PIER = { x: 9117.3, z: 18864.1, az: 340, len: 10.6, w: 2.2, y: LEVEL + 0.42 } as const;
const PX = Math.sin(PIER.az * rad), PZ = -Math.cos(PIER.az * rad);
export const pierUV = (x: number, z: number): [number, number] => { const a = x - PIER.x, c = z - PIER.z; return [a * PX + c * PZ, -a * PZ + c * PX]; };
export const pierXZ = (u: number, v: number): [number, number] => [PIER.x + PX * u - PZ * v, PIER.z + PZ * u + PX * v];
/** 御船 2 艘：桟橋の座標での真ん中と向きのずれ（桟橋の右わきにつないである） */
export const BOATS = { len: 7.5, w: 1.6, at: [{ u: 5.3, v: 2.25, a: 0 }, { u: 3.9, v: 4.15, a: 0.06 }] } as const;
const onPier = (u: number, v: number) => u > -0.5 && u < PIER.len && Math.abs(v) < PIER.w / 2;
/** 桟橋の上なら、床の高さ */
export function okuWalkY(x: number, z: number): number | null {
  if (!okuNear(x, z)) return null;
  const [u, v] = pierUV(x, z);
  return onPier(u, v) ? PIER.y : null;
}
/** 桟橋の先（賽銭箱の手前）・両わき・池の岸で止まる */
export function okuBlock(x0: number, z0: number, x1: number, z1: number): { x: number; z: number; why?: string } | null {
  if (!okuNear(x1, z1)) return null;
  const [u0, v0] = pierUV(x0, z0), [u, v] = pierUV(x1, z1), side = PIER.w / 2 - 0.28, end = PIER.len - 1.75;
  if (onPier(u0, v0)) {
    // 床の上：へりに沿って歩き、先の賽銭箱の前で止まる
    if (okuDist(x1, z1) > 0.2 && u < 3) return null;
    const cu = Math.min(u, end), cv = clamp(v, -side, side);
    if (cu === u && cv === v) return null;
    const [x, z] = pierXZ(cu, cv);
    return { x, z, why: cu < u ? '桟橋の先。ここでお参りする' : undefined };
  }
  if (onPier(u, v)) return null;
  const d1 = okuDist(x1, z1);
  if (d1 > -0.3) return null;
  // すでに水の中なら、岸へ向かう動きは止めない
  if (d1 > okuDist(x0, z0)) return null;
  // 桟橋のたもとのすぐわきなら、桟橋の方へ寄せる
  if (u > u0 && u > -1 && u < 2 && Math.abs(v) < 2.4) { const [x, z] = pierXZ(u0, v0 - Math.sign(v0) * (Math.hypot(x1 - x0, z1 - z0) + 0.01)); return { x, z }; }
  // 水ぎわへ押し戻して、岸に沿って歩けるようにする
  const gx = okuDist(x1 + 0.6, z1) - okuDist(x1 - 0.6, z1), gz = okuDist(x1, z1 + 0.6) - okuDist(x1, z1 - 0.6), l = Math.hypot(gx, gz), why = '池の中には入れない。岸に沿って歩こう';
  if (l < 0.2) return { x: x0, z: z0, why };
  const x = x1 + (gx / l) * (-0.29 - d1), z = z1 + (gz / l) * (-0.29 - d1);
  return Math.hypot(x - x0, z - z0) > 0.35 * Math.hypot(x1 - x0, z1 - z0) ? { x, z } : { x: x0, z: z0, why };
}

// ---------------------------------------------------------------- 境内

/** 拝所：向きは参道の方（144°）。屋根は間口 5.5 m・奥行 3.2 m */
export const HAISHO = { x: 9135.7, z: 18880.6, az: 144 } as const;
/** 本殿（拝所の後ろ） */
export const HONDEN = { x: 9132.8, z: 18876.6, az: 144 } as const;
/** 鳥居：OpenStreetMap の点（© OpenStreetMap contributors）。参道（地図の道）の線の上にある。柱の間は 4 m */
export const TORII = { x: 9173.7, z: 18964.7, half: 2.05 } as const;
/** 拝所から見た位置（u は右、v は参道の方へ）→ ゲームの座標 */
export const haiXZ = (u: number, v: number): [number, number] => {
  const a = HAISHO.az * rad;
  return [HAISHO.x + Math.cos(a) * u + Math.sin(a) * v, HAISHO.z + Math.sin(a) * u - Math.cos(a) * v];
};
/** 専用の形で描く建物（地図の外形を、写真で見た棟に合わせる） */
export const OKU_BLDS: OwnBld[] = [
  { own: 'shamusho', x: 9138.1, z: 18900.3, L: 11, W: 6, az: 143, h: 2.9 },
  { own: 'kyukei', x: 9151.6, z: 18896.5, L: 10, W: 5, az: 155, h: 2.7, open: true },
  { own: 'honden', x: HONDEN.x, z: HONDEN.z, L: 3, W: 3.2, az: 144, h: 3.2 },
];
/** 砂利の境内と、桟橋への枝道：まん中・半分の幅・半分の長さ・長い向き */
const at = (u: number, v: number) => { const [x, z] = haiXZ(u, v); return { x, z }; };
export const OKU_YARD: { x: number; z: number; hw: number; hd: number; az: number }[] = [
  { ...at(0.2, 8.6), hw: 5, hd: 8.4, az: 144 },
  { ...at(3, 19.5), hw: 4, hd: 9, az: 146 },
  { x: 9126.5, z: 18887.5, hw: 2.6, hd: 9, az: 306 },
  { x: 9118.4, z: 18871.5, hw: 1.9, hd: 8.6, az: 350 },
];
/** 砂利の中への距離（m。外は負） */
export function okuYard(x: number, z: number): number {
  if (!okuNear(x, z)) return -9;
  let m = -9;
  for (const q of OKU_YARD) {
    const s = Math.sin(q.az * rad), c = -Math.cos(q.az * rad), dx = x - q.x, dz = z - q.z;
    m = Math.max(m, Math.min(q.hd - Math.abs(dx * s + dz * c), q.hw - Math.abs(-dx * c + dz * s)));
  }
  return m;
}
/** 草や石を置かない所（水の中・桟橋・境内） */
export const okuNoPlant = (x: number, z: number) => okuNear(x, z) && (okuDist(x, z) < 0.15 || okuWalkY(x, z) !== null || okuYard(x, z) > 0.4);
/**
 * 沢の帯を描かない所：池のふちの線（地図の水の面の縁取り）は、沢の線としても入っている。
 * 池から流れ出る沢（南東の角から嘉門次小屋のわきへ）だけを残す
 */
export const okuNoCreek = (x: number, z: number) => okuNear(x, z) && (okuDist(x, z) < 1 || x < 9139 || z < 18842);
/** 木を生やさない所（池・草の州・境内のまわり） */
export const okuNoTree = (x: number, z: number) => okuNear(x, z) && (okuDist(x, z) < 1.2 || okuBar(x, z) || okuYard(x, z) > -1.5);

/** ぶつかる物：[x, z, 向き（度）, 半分の幅, 半分の長さ] */
export function okuSolids(): [number, number, number, number, number][] {
  const h = (u: number, v: number, hw: number, hd: number, a = 0): [number, number, number, number, number] => [...haiXZ(u, v), HAISHO.az + a, hw, hd];
  return [
    ...[-1, 1].flatMap((s) => [h(s * 1.7, 1, 0.12, 0.12), h(s * 1.7, -1, 0.12, 0.12), h(s * 4.6, 0.6, 2.6, 0.08), h(s * 3.9, 3.4, 0.75, 0.85)]),
    h(0, -0.4, 1.5, 0.45),
  ];
}
/** 桟橋・拝所・池のほとりの人：立つ所と見る所 */
export const OKU_PEOPLE: { x: number; z: number; to: [number, number] }[] = [
  { at: pierXZ(8, 0.35), to: pierXZ(14, 0) }, { at: pierXZ(6.6, -0.45), to: pierXZ(12, -14) }, { at: pierXZ(2.4, 0.5), to: pierXZ(8, 0) },
  { at: haiXZ(0.4, 2.5), to: haiXZ(0, -2) }, { at: haiXZ(-2.2, 6.4), to: haiXZ(0, 0) }, { at: haiXZ(5.8, 16.4), to: haiXZ(8, 24) }, { at: [9107.6, 18866.8] as [number, number], to: [9095, 18820] as [number, number] },
].map((q) => ({ x: q.at[0], z: q.at[1], to: q.to as [number, number] }));
