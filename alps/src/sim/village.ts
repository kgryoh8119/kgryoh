// 大倉の集落（丹沢）の家のまわり：庭、道ぞいの囲い（生垣・ブロック塀・玉石積み）、庭木、電柱と電線、小物、畑。
// 畑の区画は国土地理院の空中写真から読んだ形（読み取りの誤差は 3 m ほど）、電柱・囲い・木・小物の位置は推定。
// 家の位置と大きさは変えない。歩く線（道の幅 3 m と、その外 0.4 m）には何も置かない。当たりは付けない。形は render/village.ts
import { houseForm, houseFront } from './houseform.ts';
import { isTownHouse, OKURA } from './buildings.ts';
import { clamp, smoothstep } from './noise.ts';
import { fromLonLat, heightBase, S, type HutBox, type Terrain } from './terrain.ts';
import { hash2 } from './trees.ts';

type XZ = { x: number; z: number };
export type Crop = 'soil' | 'leaf' | 'negi' | 'bean' | 'imo' | 'straw' | 'grass';
export type FenceKind = 'hedge' | 'block' | 'stone';
export type GardenTree = 'ball' | 'kaki' | 'ume' | 'sakura' | 'momo';
/** 畑の区画（まん中 35.4048,139.1650 からの東・南の m）と、作物 */
const FIELDS: [Crop, number[]][] = [
  ['soil', [97,-161, 118,-165, 125,-152, 124,-115, 103,-115, 95,-138]],
  ['soil', [155,-97, 185,-117, 201,-92, 169,-74]],
  ['leaf', [192,-123, 217,-127, 254,-120, 220,-103, 204,-108]],
  ['imo', [242,-86, 272,-97, 280,-83, 242,-72]],
  ['grass', [221,-95, 247,-105, 249,-95, 229,-82]],
  ['negi', [182,-79, 221,-98, 238,-64, 197,-45]],
  ['leaf', [244,-67, 271,-74, 252,-59, 246,-48]],
  ['soil', [215,-37, 237,-48, 243,-45, 227,-33]],
  ['bean', [233,0, 252,-16, 264,11, 242,20]],
  ['leaf', [123,-46, 132,-47, 140,-26, 128,-25]],
  ['imo', [133,-67, 143,-64, 151,-39, 143,-35]],
  ['negi', [145,-66, 151,-61, 163,-27, 155,-26]],
  ['leaf', [75,-81, 98,-93, 103,-82, 79,-67]],
  ['soil', [79,-64, 105,-80, 113,-72, 117,-49, 97,-38]],
  ['soil', [94,-35, 118,-46, 123,-21, 86,-10]],
  ['soil', [68,-6, 94,-10, 94,27, 51,30]],
  ['leaf', [96,-8, 119,-9, 120,16, 110,25, 96,27]],
  ['soil', [121,-10, 165,-11, 166,3, 148,4, 137,15, 121,14]],
  ['negi', [38,46, 49,33, 98,31, 70,51, 54,63]],
  ['bean', [72,54, 94,41, 103,52, 83,68]],
  ['grass', [105,41, 138,39, 146,51, 146,61, 120,75]],
  ['leaf', [109,99, 155,73, 166,89, 177,103, 138,122, 119,122]],
  ['imo', [184,107, 207,98, 214,117, 199,124]],
  ['bean', [40,-187, 54,-192, 57,-183, 44,-177]],
  ['soil', [41,-156, 69,-174, 72,-146, 49,-131]],
  ['soil', [21,-102, 36,-116, 68,-133, 75,-113, 54,-106, 21,-89]],
  ['soil', [40,-74, 52,-104, 70,-80, 82,-46, 57,-36]],
  ['leaf', [26,-26, 41,-58, 52,-51, 35,-19]],
  ['grass', [54,-28, 80,-40, 37,19, 26,2]],
  ['soil', [-77,-112, -64,-133, -47,-146, -29,-127, -30,-81, -54,-61, -73,-86]],
  ['soil', [-25,-128, 4,-151, 24,-124, 11,-100, -9,-81, -27,-81]],
  ['leaf', [-94,-65, -86,-87, -75,-84, -87,-57]],
  ['negi', [-85,-55, -72,-81, -54,-58, -30,-77, -29,-57, -42,-22, -66,-38]],
  ['leaf', [-27,-47, -9,-69, -1,-66, -21,-41]],
  ['bean', [-40,-21, -27,-38, -17,-33, -31,-10]],
  ['straw', [-128,-168, -114,-171, -93,-159, -104,-148, -129,-159]],
  ['soil', [-132,-146, -117,-150, -79,-126, -90,-103, -126,-120]],
  ['soil', [-121,-111, -95,-99, -101,-75, -108,-73, -128,-85]],
  ['leaf', [-126,-49, -118,-60, -99,-49, -113,-32]],
  ['soil', [-114,-291, -81,-298, -53,-264, -51,-251, -78,-248, -85,-264, -107,-266]],
  ['imo', [-114,-181, -97,-192, -82,-175, -105,-170]],
  ['soil', [-52,38, -12,19, -33,68, -44,63]],
  ['imo', [-6,8, 9,-14, 33,8, 25,30]],
  ['soil', [18,-169, 35,-176, 40,-161, 23,-157]],
  ['soil', [18,-82, 23,-99, 47,-103, 38,-78]],
  ['bean', [15,59, 25,44, 47,73, 20,75]],
];
/** 電柱（道の片側、22〜38 m おき。家・木・ほかの道にかからない並びを選んだ） */
const POLES: [number, number][] = [
  [35.404564, 139.168609], [35.404381, 139.168372], [35.404197, 139.168135], [35.404051, 139.167859], [35.404022, 139.167528], [35.404263, 139.167371], [35.404311, 139.167047],
  [35.404212, 139.166736], [35.404072, 139.166447], [35.403927, 139.166157], [35.403849, 139.165840], [35.404068, 139.165640], [35.404290, 139.165439], [35.404495, 139.165227],
  [35.404653, 139.164970], [35.404831, 139.164709], [35.405004, 139.164463], [35.405158, 139.164196], [35.405315, 139.163938],
];
/** 西の畑の、携帯電話の基地局のような高い柱（位置は空中写真。高さは推定） */
const MAST: [number, number] = [35.404655, 139.165245];
/** 道の半分の幅（render/roadribbon.ts の帯と同じ） */
export const ROAD_HALF = 1.5;

export interface Lot { id: number; home: HutBox; blds: HutBox[]; r: number; fence: FenceKind | null; h: number; seed: number; /** 庭の土の色（0 土〜1 砂利） */ gravel: number; /** 門：塀の切れ目のまん中と、玄関の側への向き */ gate: (XZ & { dx: number; dz: number }) | null }
export interface FenceRun { lot: number; kind: FenceKind; h: number; pts: XZ[] }
export interface Tree { x: number; z: number; kind: GardenTree; h: number; r: number; seed: number }
export interface Pole { x: number; z: number; y: number; /** 線の向き（単位） */ dx: number; dz: number; lamp: boolean; trans: boolean }
export type PropKind = 'truck' | 'kei' | 'hut' | 'wood' | 'bags' | 'dry' | 'mirror' | 'stakes' | 'sheet';
export interface Prop { kind: PropKind; x: number; z: number; yaw: number; seed: number }
export interface Field { crop: Crop; pts: XZ[]; x0: number; z0: number; x1: number; z1: number; /** うねの向き（単位） */ ux: number; uz: number; id: number }
export interface Village {
  /** 1.5 m 格子。road：道のふちから外への距離、bld：建物の壁からの距離、own：庭の持ち主（-1 なし）、yard：庭の濃さ 0〜1 */
  x0: number; z0: number; nx: number; nz: number; road: Float32Array; bld: Float32Array; own: Int16Array; yard: Float32Array;
  /** 畑の番号（-1 なし）と、ふちから中への距離 */
  field: Int16Array; inside: Float32Array;
  /** 村の家でない建物（ターミナル・公園）までの距離 */
  pub: Float32Array;
  /** 畑の境の茶の列と、道ぞいの低い土留め（top は上のふちの標高） */
  tea: XZ[][]; walls: (XZ & { y: number; nx: number; nz: number })[][];
  lots: Lot[]; fences: FenceRun[]; trees: Tree[]; poles: Pole[]; drops: { pole: number; x: number; y: number; z: number }[]; props: Prop[]; fields: Field[]; mast: XZ & { h: number };
}
export const V_STEP = 1.5;
/** 建物の壁からの距離（中は負） */
export function boxDist(h: HutBox, x: number, z: number) {
  const c = Math.cos(h.rot), s = Math.sin(h.rot), a = x - h.x, b = z - h.z, u = Math.abs(a * c - b * s) - h.hw, v = Math.abs(a * s + b * c) - h.hd;
  return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0);
}
/** 多角形のふちから中への距離（外は負） */
export function polyIn(P: XZ[], x: number, z: number) {
  let d = 1e9, inn = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j], ex = b.x - a.x, ez = b.z - a.z, u = clamp(((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1), 0, 1);
    d = Math.min(d, Math.hypot(x - a.x - ex * u, z - a.z - ez * u));
    if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inn = !inn;
  }
  return inn ? d : -d;
}

/** 花の割合 0〜1（通し日。標高 290 m の大倉での見ごろは、秦野のふもとの花の時期からの推定） */
export function bloomOf(kind: GardenTree, doy: number): number {
  const w = kind === 'ume' ? [32, 45, 62, 72] : kind === 'sakura' ? [86, 91, 99, 105] : kind === 'momo' ? [80, 87, 103, 110] : null;
  return w ? smoothstep(w[0], w[1], doy) * smoothstep(w[3], w[2], doy) : 0;
}
/** 柿の実の残り 0〜1 */
export const kakiFruit = (doy: number) => smoothstep(270, 290, doy) * smoothstep(365, 335, doy);

type RGB = [number, number, number];
/** 畑の土（関東ローム。乾くと明るい茶） */
export const FIELD_SOIL: RGB = [126, 100, 76];
/** 作物の、その日の姿。cover は葉のおおう割合、h は高さ（m）、kind は立体の形、stake は支柱の残り */
export interface CropLook { kind: 'none' | 'leaf' | 'nano' | 'negi' | 'bean' | 'low' | 'dead'; cover: number; h: number; rgb: RGB; /** うねの高さ（m） */ ridge: number; stake: number; soil: RGB }
/** 畑 1 枚の、その日の作物（時期は神奈川の露地の作りかたからの推定） */
export function cropLook(crop: Crop, id: number, doy: number): CropLook {
  const up = (a: number, b: number) => smoothstep(a, b, doy), o = (kind: CropLook['kind'], cover: number, h: number, rgb: RGB, ridge = 0.15, stake = 0, soil = FIELD_SOIL): CropLook => ({ kind: cover > 0.03 ? kind : 'none', cover, h, rgb, ridge, stake, soil });
  switch (crop) {
    case 'leaf': // 秋まきの葉物。冬に少しずつ穫り、春は残りに菜の花が咲く。夏は芋づる
      if (doy >= 244) return o('leaf', 0.25 + 0.6 * up(244, 310), 0.1 + 0.2 * up(250, 320), [92, 126, 62]);
      if (doy < 74) return o('leaf', 0.82 - 0.32 * up(5, 70), 0.29, [84, 114, 62]);
      if (doy < 116) return o('nano', 0.5 + 0.2 * up(74, 88), 0.35 + 0.55 * up(74, 92), [190, 182, 62]);
      if (doy < 140) return o('none', 0, 0, [0, 0, 0], 0.08);
      return o('low', 0.3 + 0.6 * up(140, 190), 0.16 + 0.12 * up(140, 200), [62, 98, 44]);
    case 'negi': return doy > 90 && doy < 180 ? o('negi', 0.45, 0.22 + 0.15 * up(100, 180), [92, 134, 88]) : o('negi', 0.8, 0.58, [86, 124, 92], 0.24);
    case 'bean': // 支柱につるをはわせる。秋は枯れたまま残り、冬は支柱だけ
      if (doy < 121) return o('none', 0, 0, [0, 0, 0], 0.1, 0.35);
      if (doy < 288) return o('bean', 0.3 + 0.6 * up(125, 175), 0.3 + 1.5 * up(125, 185), [70, 112, 48], 0.12, 1);
      if (doy < 345) return o('dead', 0.45, 1.5, [140, 112, 66], 0.12, 1);
      return o('none', 0, 0, [0, 0, 0], 0.1, 0.35);
    case 'imo':
      if (doy < 125) return o('none', 0, 0, [0, 0, 0], 0.12);
      if (doy < 300) return o('low', 0.25 + 0.65 * up(130, 195), 0.2 + 0.6 * up(130, 215), [66, 108, 50], 0.18);
      return doy < 345 ? o('dead', 0.4, 0.22, [136, 110, 68], 0.18) : o('none', 0, 0, [0, 0, 0], 0.12);
    case 'straw': { const st: RGB = [178, 158, 112]; return doy > 135 && doy < 260 ? o('low', 0.25 + 0.5 * up(135, 190), 0.25, [78, 116, 52], 0.06, 0, st) : o('none', 0, 0, [0, 0, 0], 0.06, 0, st); }
    case 'soil': // 何もない土。半分ほどは、夏だけ落花生
      if (id % 2 && doy > 145 && doy < 285) return o('low', 0.2 + 0.6 * up(150, 205), 0.16 + 0.14 * up(150, 210), [88, 124, 54], 0.1);
      return o(doy > 140 && doy < 300 ? 'low' : 'none', doy > 140 && doy < 300 ? 0.12 : 0, 0.1, [96, 122, 60], 0.08);
    default: return o('none', 0, 0, [0, 0, 0], 0);
  }
}
/** 畑を遠くから見た、ならした色（sRGB） */
export function fieldTone(f: Field, doy: number): RGB | null {
  if (f.crop === 'grass') return null;
  const c = cropLook(f.crop, f.id, doy), k = 0.85 * c.cover;
  return [0, 1, 2].map((i) => c.soil[i] * (1 - k) + c.rgb[i] * k) as RGB;
}
/** 庭の、遠くからの色 */
export const YARD_TONE: RGB = [138, 124, 98];
export function cellOf(v: Village, x: number, z: number): number {
  const i = Math.round((x - v.x0) / V_STEP), j = Math.round((z - v.z0) / V_STEP);
  return i < 0 || j < 0 || i >= v.nx || j >= v.nz ? -1 : j * v.nx + i;
}
/** 集落の地面か：0〜1。バスターミナルや公園の建物のまわり（舗装のまま）は 0 */
export function villageK(t: Terrain, x: number, z: number): number {
  const v = villageOf(t);
  if (!v) return 0;
  const k = cellOf(v, x, z);
  if (k < 0) return 0;
  const d = Math.max(Math.abs(x - v.x0 - (v.nx * V_STEP) / 2), Math.abs(z - v.z0 - (v.nz * V_STEP) / 2));
  return smoothstep(560, 530, d) * smoothstep(14, 30, v.pub[k]);
}

/** 西の沢ぞいの、壁のない細長い棟：空中写真で白く光る棟は半透明のビニールハウス、ほかは壁の低い畜舎か農業倉庫（読み取り）。cross は筋が短い辺に沿う */
const VINYL: [number, number, number, boolean?][] = [[35.40487, 139.16140, 1], [35.40473, 139.16151, 2], [35.40423, 139.16235, 2], [35.40379, 139.16284, 5, true]];
export function farmOf(t: Terrain, h: HutBox): { kind: 'vinyl' | 'barn'; n: number; cross: boolean } | null {
  if (t.region.id !== 'tanzawa' || h.label !== 'open' || h.own) return null;
  const [ax, az] = fromLonLat(t, 139.1605, 35.4058), [bx, bz] = fromLonLat(t, 139.1642, 35.4030);
  if (h.x < ax || h.x > bx || h.z < az || h.z > bz) return null;
  for (const [la, lo, n, cross] of VINYL) { const [x, z] = fromLonLat(t, lo, la); if (Math.hypot(h.x - x, h.z - z) < 4) return { kind: 'vinyl', n, cross: !!cross }; }
  return { kind: 'barn', n: 1, cross: false };
}

const cache = new WeakMap<Terrain, { trails: unknown; v: Village | null }>();
/** 集落の配置（丹沢だけ。はじめに呼んだときに作る） */
export function villageOf(t: Terrain): Village | null {
  const c = cache.get(t);
  if (c && c.trails === t.trails) return c.v;
  const v = t.region.id === 'tanzawa' ? build(t) : null;
  cache.set(t, { trails: t.trails, v });
  return v;
}
/** 庭か畑の上か（野の草や落ち葉を置かない） */
export function onVillage(t: Terrain, x: number, z: number): boolean {
  if (t.region.id !== 'tanzawa') return false;
  const v = villageOf(t)!, k = cellOf(v, x, z);
  return k >= 0 && (v.yard[k] > 0.4 || (v.field[k] >= 0 && v.inside[k] > 0.3));
}
/** 家のそばと道ばたか（森の木を立てない。庭木は trees で別に置く） */
export function nearLot(t: Terrain, x: number, z: number): boolean {
  if (t.region.id !== 'tanzawa') return false;
  const v = villageOf(t)!, k = cellOf(v, x, z);
  return k >= 0 && (v.yard[k] > 0.1 || v.inside[k] > -2 || (v.bld[k] < 11 && v.road[k] < 7));
}

function build(t: Terrain): Village {
  const [ox, oz] = fromLonLat(t, OKURA[1], OKURA[0]), R = 560, ll = (a: [number, number]) => { const [x, z] = fromLonLat(t, a[1], a[0]); return { x, z }; };
  const x0 = Math.floor((ox - R) / V_STEP) * V_STEP, z0 = Math.floor((oz - R) / V_STEP) * V_STEP, nx = Math.ceil((2 * R) / V_STEP) + 1, nz = nx, n = nx * nz;
  const road = new Float32Array(n).fill(99), bld = new Float32Array(n).fill(99), own = new Int16Array(n).fill(-1), yard = new Float32Array(n), field = new Int16Array(n).fill(-1), inside = new Float32Array(n).fill(-99);
  const v: Village = { x0, z0, nx, nz, road, bld, own, yard, field, inside, pub: new Float32Array(n).fill(99), tea: [], walls: [], lots: [], fences: [], trees: [], poles: [], drops: [], props: [], fields: [], mast: { ...ll(MAST), h: 25 } };
  const stamp = (ax: number, az: number, bx: number, bz: number, f: (k: number, x: number, z: number) => void) => {
    const i0 = Math.max(0, Math.floor((ax - x0) / V_STEP)), i1 = Math.min(nx - 1, Math.ceil((bx - x0) / V_STEP)), j0 = Math.max(0, Math.floor((az - z0) / V_STEP)), j1 = Math.min(nz - 1, Math.ceil((bz - z0) / V_STEP));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * nx + i, x0 + i * V_STEP, z0 + j * V_STEP);
  };
  // 道
  const roads = t.trails.filter((q) => q.pts.some((p) => Math.abs(p.x - ox) < R && Math.abs(p.z - oz) < R)), M = 14;
  const segs: { a: XZ; b: XZ; h: number }[] = [];
  for (const q of roads) for (let i = 1; i < q.pts.length; i++) {
    const a = q.pts[i - 1], b = q.pts[i], h = q.kind === 'path' ? 0.6 : ROAD_HALF, ex = b.x - a.x, ez = b.z - a.z, L = ex * ex + ez * ez || 1;
    if (Math.abs(a.x - ox) > R + 60 || Math.abs(a.z - oz) > R + 60) continue;
    segs.push({ a, b, h });
    stamp(Math.min(a.x, b.x) - M, Math.min(a.z, b.z) - M, Math.max(a.x, b.x) + M, Math.max(a.z, b.z) + M, (k, x, z) => { const u = clamp(((x - a.x) * ex + (z - a.z) * ez) / L, 0, 1); road[k] = Math.min(road[k], Math.hypot(x - a.x - ex * u, z - a.z - ez * u) - h); });
  }
  /** 道のふちからの距離（細かい値） */
  const roadD = (x: number, z: number) => { let d = 99; for (const { a, b, h } of segs) { if (Math.min(a.x, b.x) - 16 > x || Math.max(a.x, b.x) + 16 < x || Math.min(a.z, b.z) - 16 > z || Math.max(a.z, b.z) + 16 < z) continue; const ex = b.x - a.x, ez = b.z - a.z, u = clamp(((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1), 0, 1); d = Math.min(d, Math.hypot(x - a.x - ex * u, z - a.z - ez * u) - h); } return d; };
  // 畑
  FIELDS.forEach(([crop, P], id) => {
    const pts: XZ[] = []; for (let i = 0; i < P.length; i += 2) pts.push({ x: ox + P[i], z: oz + P[i + 1] });
    let L = 0, ux = 1, uz = 0;
    pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], l = Math.hypot(b.x - a.x, b.z - a.z); if (l > L) { L = l; ux = (b.x - a.x) / l; uz = (b.z - a.z) / l; } });
    const f: Field = { crop, pts, ux, uz, id, x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), z0: Math.min(...pts.map((p) => p.z)), z1: Math.max(...pts.map((p) => p.z)) };
    v.fields.push(f);
    stamp(f.x0 - 3, f.z0 - 3, f.x1 + 3, f.z1 + 3, (k, x, z) => { const d = polyIn(pts, x, z); if (d > inside[k]) { inside[k] = d; field[k] = d > -2 ? id : -1; } });
  });
  for (let k = 0; k < field.length; k++) if (field[k] >= 0 && road[k] < 0.4) { field[k] = -1; inside[k] = -9; } // 読み取りの誤差で道に重なる所は、道を残す
  // 家ごとの敷地：母屋と、そばの納屋
  const all = t.blds.filter((h) => h.label !== 'statue' && Math.abs(h.x - ox) < R + 50 && Math.abs(h.z - oz) < R + 50), town = all.filter((h) => isTownHouse(t, h) && Math.abs(h.x - ox) < R - 20 && Math.abs(h.z - oz) < R - 20), main = town.filter((h) => houseForm(h).form !== 'barn');
  for (const h of all) { const m = Math.hypot(h.hw, h.hd) + 14; stamp(h.x - m, h.z - m, h.x + m, h.z + m, (k, x, z) => { bld[k] = Math.min(bld[k], boxDist(h, x, z)); }); }
  for (const h of all) if (!town.includes(h) && h.label !== 'open' && h.x > ox + 250) { const m = Math.hypot(h.hw, h.hd) + 32; stamp(h.x - m, h.z - m, h.x + m, h.z + m, (k, x, z) => { v.pub[k] = Math.min(v.pub[k], boxDist(h, x, z)); }); }
  const bldD = (x: number, z: number) => { let d = 99; for (const h of all) if (Math.abs(h.x - x) < 45 && Math.abs(h.z - z) < 45) d = Math.min(d, boxDist(h, x, z)); return d; };
  const gap = (a: HutBox, b: HutBox) => Math.hypot(a.x - b.x, a.z - b.z) - Math.min(a.hw, a.hd) - Math.min(b.hw, b.hd);
  for (const h of main) {
    const seed = Math.round(h.x * 10) ^ Math.round(h.z * 10), r = (k: number) => hash2(seed, 71, k), q = r(1);
    const fence: FenceKind | null = q < 0.4 ? 'hedge' : q < 0.7 ? 'block' : q < 0.9 ? 'stone' : null;
    v.lots.push({ id: v.lots.length, home: h, blds: [h], r: 4.5 + 5 * r(2), fence, h: fence === 'stone' ? 0.6 + 0.5 * r(3) : 1.2 + 0.4 * r(3), seed, gravel: r(4) < 0.45 ? 0.35 + 0.5 * r(5) : 0.15 * r(5), gate: null });
  }
  for (const h of town) if (!main.includes(h)) { let b: Lot | null = null, bd = 18; for (const l of v.lots) { const d = gap(l.home, h); if (d < bd) { bd = d; b = l; } } b?.blds.push(h); }
  const near = new Float32Array(n).fill(99);
  for (const l of v.lots) for (const h of l.blds) {
    const m = Math.hypot(h.hw, h.hd) + 11, rr = h === l.home ? l.r : l.r * 0.6;
    stamp(h.x - m, h.z - m, h.x + m, h.z + m, (k, x, z) => { const d = boxDist(h, x, z); if (d < near[k] && d < rr) { near[k] = d; own[k] = l.id; yard[k] = smoothstep(rr, rr - 1.6, d); } });
  }
  // 家の屋根の下も自分の庭。道と畑の上は庭にしない
  for (let k = 0; k < n; k++) if (own[k] >= 0) { yard[k] *= smoothstep(0, 0.9, road[k]); if (inside[k] > -0.6 && bld[k] > 1.8) yard[k] *= smoothstep(0.4, -0.6, inside[k]); if (yard[k] < 0.05) own[k] = -1; }
  const at = (x: number, z: number) => cellOf(v, x, z), ownAt = (x: number, z: number) => { const k = at(x, z); return k < 0 ? -1 : own[k]; };
  // 電柱：線は、柱から柱へ
  const P = POLES.map(ll);
  P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z); v.poles.push({ ...p, y: heightBase(t, p.x, p.z), dx: (b.x - a.x) / l, dz: (b.z - a.z) / l, lamp: i % 4 === 1 || i === P.length - 1, trans: i % 5 === 2 }); });
  const poleD = (x: number, z: number) => Math.min(...v.poles.map((p) => Math.hypot(p.x - x, p.z - z)));
  // 囲い：道のふちに沿って、庭の側だけ。道の曲がり角・建物・電柱はよける
  const runs = new Map<number, XZ[][]>();
  for (const q of roads) for (const sd of [-1, 1]) {
    let cur: XZ[] = [], who = -1;
    const half = q.kind === 'path' ? 0.6 : ROAD_HALF, flush = () => { if (cur.length > 4 && who >= 0) (runs.get(who) ?? runs.set(who, []).get(who)!).push(cur); cur = []; who = -1; };
    for (let i = 1; i < q.pts.length; i++) {
      const a = q.pts[i - 1], b = q.pts[i], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
      if (Math.abs(a.x - ox) > R || Math.abs(a.z - oz) > R) { flush(); continue; }
      for (let s = 0; s < l; s += 0.5) {
        const o = half + 0.95, x = a.x + dx * s - dz * o * sd, z = a.z + dz * s + dx * o * sd, w = ownAt(x - dz * 1.4 * sd, z + dx * 1.4 * sd), k = at(x, z), L = w < 0 ? null : v.lots[w];
        if (!L?.fence || k < 0 || roadD(x, z) < 0.75 || bldD(x, z) < 1.1 || poleD(x, z) < 0.75) { flush(); continue; }
        if (w !== who) { flush(); who = w; }
        const e = cur[cur.length - 1];
        if (e && Math.hypot(e.x - x, e.z - z) > 1.6) { flush(); who = w; }
        if (!e || Math.hypot(e.x - x, e.z - z) > 0.25) cur.push({ x, z });
      }
    }
    flush();
  }
  const len = (p: XZ[]) => p.reduce((s, a, i) => (i ? s + Math.hypot(a.x - p[i - 1].x, a.z - p[i - 1].z) : 0), 0);
  for (const [id, L] of runs) {
    const l = v.lots[id], f = houseFront(l.home), dx = l.home.x + f.nx * (f.deep + 1.5), dz = l.home.z + f.nz * (f.deep + 1.5);
    // 門：玄関にいちばん近い所を 2.2〜3.2 m あける
    let best = 1e9, bi = 0, bj = 0;
    L.forEach((p, i) => p.forEach((c, j) => { const e = Math.min(j, p.length - 1 - j) < 3 ? 1.5 : 0, d = Math.hypot(c.x - dx, c.z - dz) + e; if (d < best) { best = d; bi = i; bj = j; } }));
    const g = L[bi][bj], w = 1.1 + 0.5 * hash2(l.seed, 71, 8), gl = Math.hypot(l.home.x - g.x, l.home.z - g.z) || 1;
    l.gate = { x: g.x, z: g.z, dx: (dx - g.x) / (Math.hypot(dx - g.x, dz - g.z) || 1), dz: (dz - g.z) / (Math.hypot(dx - g.x, dz - g.z) || 1) };
    if (gl < 1) l.gate = null;
    for (const p of L) {
      let cur: XZ[] = [];
      const flush = () => { if (len(cur) > 1.2) v.fences.push({ lot: id, kind: l.fence!, h: l.h, pts: cur }); cur = []; };
      for (const c of p) if (Math.hypot(c.x - g.x, c.z - g.z) < w) flush(); else cur.push(c);
      flush();
    }
  }
  // 庭木：1 軒に 1〜3 本。家・道・電線・門の通り道をよける
  const wires = v.poles.slice(1).map((b, i) => ({ a: v.poles[i], b })), segD = (x: number, z: number, a: XZ, b: XZ) => { const ex = b.x - a.x, ez = b.z - a.z, u = clamp(((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1), 0, 1); return Math.hypot(x - a.x - ex * u, z - a.z - ez * u); };
  const fenceD = (x: number, z: number, id: number) => { let d = 99; for (const f of v.fences) if (f.lot === id) for (const p of f.pts) d = Math.min(d, Math.hypot(p.x - x, p.z - z)); return d; };
  const gateD = (l: Lot, x: number, z: number) => (l.gate ? segD(x, z, l.gate, { x: l.gate.x + l.gate.dx * 7, z: l.gate.z + l.gate.dz * 7 }) : 99);
  const KIND: GardenTree[] = ['ball', 'ball', 'ball', 'ball', 'kaki', 'kaki', 'ume', 'sakura', 'momo'];
  for (const l of v.lots) {
    const want = 1 + Math.floor(hash2(l.seed, 71, 10) * 2.99); let got = 0;
    for (let c = 0; c < 46 && got < want; c++) {
      const r = (k: number) => hash2(l.seed, 200 + c, k), kind = KIND[Math.floor(hash2(l.seed, 90 + got, 3) * KIND.length)], a = r(1) * 6.283, d = Math.max(l.home.hw, l.home.hd) + 1 + r(2) * l.r * 1.1, x = l.home.x + Math.sin(a) * d, z = l.home.z + Math.cos(a) * d;
      const h = kind === 'ball' ? 1.6 + 1.4 * r(3) : kind === 'kaki' ? 3.6 + 1.6 * r(3) : kind === 'ume' ? 2.8 + 1.2 * r(3) : kind === 'sakura' ? 4.8 + 1.6 * r(3) : 3 + 1.2 * r(3), rad = h * (kind === 'ball' ? 0.42 : kind === 'momo' ? 0.34 : 0.4);
      if (ownAt(x, z) !== l.id || bldD(x, z) < rad + 0.35 || roadD(x, z) < rad * 0.8 + 0.5 || fenceD(x, z, l.id) < 0.75 || gateD(l, x, z) < 1.9 || poleD(x, z) < rad + 0.5) continue;
      if (wires.some((w) => segD(x, z, w.a, w.b) < rad + 1.1 && heightBase(t, x, z) + h > Math.min(w.a.y, w.b.y) + 5)) continue;
      if (v.trees.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + rad + 0.2)) continue;
      v.trees.push({ x, z, kind, h, r: rad, seed: l.seed + got }); got++;
    }
  }
  // 引きこみ線：いちばん近い電柱から、家の壁の角へ。ほかの家と木をよける
  for (const l of v.lots) {
    const h = l.home, y = heightBase(t, h.x, h.z) + (houseForm(h).form === 'flat' ? 3 : houseForm(h).form === 'two' ? 5.4 : 5.7), cs = Math.cos(h.rot), sn = Math.sin(h.rot);
    let best: { pole: number; x: number; y: number; z: number } | null = null, bd = 27;
    v.poles.forEach((p, i) => {
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const u = a * (h.hw + 0.05), w = b * (h.hd + 0.05), x = h.x + u * cs + w * sn, z = h.z - u * sn + w * cs, d = Math.hypot(p.x - x, p.z - z);
        if (d >= bd) continue;
        let ok = true;
        for (let k = 1; k < 24 && ok; k++) {
          const f = k / 24, qx = p.x + (x - p.x) * f, qz = p.z + (z - p.z) * f, qy = p.y + 6.6 + (y - p.y - 6.6) * f - 0.8 * f * (1 - f);
          if (v.trees.some((q) => Math.hypot(q.x - qx, q.z - qz) < q.r + 0.3 && qy < heightBase(t, q.x, q.z) + q.h + 0.4)) ok = false;
          for (const o of all) if (Math.abs(o.x - qx) < 25 && Math.abs(o.z - qz) < 25 && boxDist(o, qx, qz) < (o === h ? (f > 0.93 ? -9 : 0.1) : 1.1)) ok = false;
        }
        if (ok) { bd = d; best = { pole: i, x, y, z }; }
      }
    });
    if (best) v.drops.push(best);
  }
  // 小物
  const free = (l: Lot | null, x: number, z: number, r: number, wall = r) => (!l || ownAt(x, z) === l.id) && bldD(x, z) > wall && roadD(x, z) > r + 0.4 && poleD(x, z) > r + 0.3 && !v.trees.some((q) => Math.hypot(q.x - x, q.z - z) < q.r * (q.kind === 'ball' ? 1 : 0.35) + r) && !v.props.some((q) => Math.hypot(q.x - x, q.z - z) < r + 1.6);
  let cars = 0;
  for (const l of v.lots) {
    const r = (k: number) => hash2(l.seed, 72, k), f = houseFront(l.home), ex = f.nz, ez = -f.nx, put = (kind: PropKind, x: number, z: number, yaw: number, rad: number, wall = rad) => { if (!free(l, x, z, rad, wall) || (kind !== 'truck' && kind !== 'kei' && gateD(l, x, z) < 1.6) || fenceD(x, z, l.id) < rad + 0.3) return false; v.props.push({ kind, x, z, yaw, seed: l.seed + v.props.length }); return true; };
    if (r(1) < 0.42 && cars < 16) for (let c = 0; c < 26; c++) { const a = hash2(l.seed, 300 + c, 1) * 6.283, d = Math.max(l.home.hw, l.home.hd) + 1.5 + 5 * hash2(l.seed, 300 + c, 2), x = l.home.x + Math.sin(a) * d, z = l.home.z + Math.cos(a) * d; if (put(r(2) < 0.55 ? 'truck' : 'kei', x, z, l.home.rot + (r(3) < 0.5 ? 0 : Math.PI / 2), 1.9, 1.7)) { cars++; break; } }
    if (r(4) < 0.5) { const o = (r(5) - 0.5) * f.half; put('dry', l.home.x + f.nx * (f.deep + 2.4) + ex * o, l.home.z + f.nz * (f.deep + 2.4) + ez * o, Math.atan2(ex, ez), 1.1, 1.4); }
    if (r(6) < 0.3) for (let c = 0; c < 20; c++) { const a = hash2(l.seed, 330 + c, 1) * 6.283, d = Math.max(l.home.hw, l.home.hd) + 1.5 + 5 * hash2(l.seed, 330 + c, 2); if (put('hut', l.home.x + Math.sin(a) * d, l.home.z + Math.cos(a) * d, l.home.rot, 1.3, 1.5)) break; }
    // 薪は北の壁ぎわに積む
    if (r(7) < 0.4) { const o = (r(8) - 0.5) * f.half * 1.2; put('wood', l.home.x - f.nx * (f.deep + 0.75) + ex * o, l.home.z - f.nz * (f.deep + 0.75) + ez * o, Math.atan2(ex, ez), 0.55, 0.4); }
    if (r(9) < 0.4) for (const h of l.blds.slice(1, 2)) { const q = houseFront(h); put('bags', h.x + q.nx * (q.deep + 0.7), h.z + q.nz * (q.deep + 0.7), Math.atan2(q.nz, -q.nx), 0.55, 0.4); }
  }
  // カーブミラー：車道の三つ角の、見通しの悪い側
  const J: XZ[] = [];
  for (const q of roads) for (const p of [q.pts[0], q.pts[q.pts.length - 1]]) if (q.kind === 'road' && !J.some((j) => Math.hypot(j.x - p.x, j.z - p.z) < 45) && v.poles.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 40) && roads.filter((o) => o.kind === 'road' && o.pts.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 1)).length > 1) J.push(p);
  J.forEach((p, i) => { for (let k = 0; k < 24; k++) { const a = (k / 24) * 6.283 + i, x = p.x + Math.sin(a) * 2.7, z = p.z + Math.cos(a) * 2.7; if (roadD(x, z) > 0.42 && bldD(x, z) > 0.5 && poleD(x, z) > 1.2 && !v.fences.some((f) => f.pts.some((c) => Math.hypot(c.x - x, c.z - z) < 0.45))) { v.props.push({ kind: 'mirror', x, z, yaw: Math.atan2(p.x - x, p.z - z), seed: i }); break; } } });
  // 茶の列：畑のふちの一部。道・家・小物をよける
  for (const f of v.fields) for (let i = 0; i < f.pts.length; i++) {
    if (hash2(f.id, i, 75) > 0.13) continue;
    const a = f.pts[i], b = f.pts[(i + 1) % f.pts.length], l = Math.hypot(b.x - a.x, b.z - a.z), run: XZ[] = [];
    for (let d = 2; d < Math.min(l - 2, 24); d += 0.9) { const x = a.x + ((b.x - a.x) * d) / l, z = a.z + ((b.z - a.z) * d) / l; if (roadD(x, z) > 1.2 && bldD(x, z) > 1.5 && poleD(x, z) > 1 && !v.trees.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + 0.4)) run.push({ x, z }); else if (run.length) break; }
    if (run.length > 5) v.tea.push(run);
  }
  // 低い土留め：道のわきが 0.45 m より高くなる所に、高さ 0.3〜0.6 m のコンクリート
  for (const q of roads) if (q.kind !== 'path') for (const sd of [-1, 1]) {
    let cur: Village['walls'][number] = [];
    const flush = () => { if (cur.length > 5) v.walls.push(cur); cur = []; };
    for (let i = 1; i < q.pts.length; i++) {
      const a = q.pts[i - 1], b = q.pts[i], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
      if (Math.abs(a.x - ox) > R || Math.abs(a.z - oz) > R) { flush(); continue; }
      for (let s = 0; s < l; s += 0.75) {
        const P2 = (o: number) => ({ x: a.x + dx * s - dz * o * sd, z: a.z + dz * s + dx * o * sd }), p = P2(ROAD_HALF + 0.75), g = P2(ROAD_HALF + 0.3), h = P2(ROAD_HALF + 2.6), y0 = heightBase(t, g.x, g.z), up = heightBase(t, h.x, h.z) - y0, k = at(p.x, p.z);
        if (k < 0 || up < 0.45 || up > 2.4 || roadD(p.x, p.z) < 0.6 || bldD(p.x, p.z) < 0.9 || poleD(p.x, p.z) < 0.45 || t.ground[Math.round(p.z / t.cell) * t.nx + Math.round(p.x / t.cell)] === S.FOREST || v.fences.some((f) => f.pts.some((c) => Math.abs(c.x - p.x) < 1 && Math.abs(c.z - p.z) < 1))) { flush(); continue; }
        cur.push({ ...p, y: y0 + clamp(up * 0.75, 0.3, 0.6), nx: -dz * sd, nz: dx * sd });
      }
    }
    flush();
  }
  // 畑のすみ：支柱の束、青いシート、肥料の袋
  for (const f of v.fields) if (f.crop !== 'grass') {
    const q = hash2(f.id, 5, 73), kind: PropKind | null = q < 0.3 ? 'stakes' : q < 0.5 ? 'sheet' : q < 0.7 ? 'bags' : null, c = f.pts[Math.floor(hash2(f.id, 6, 73) * f.pts.length)], mx = (f.x0 + f.x1) / 2, mz = (f.z0 + f.z1) / 2, l = Math.hypot(mx - c.x, mz - c.z), x = c.x + ((mx - c.x) / l) * 2.2, z = c.z + ((mz - c.z) / l) * 2.2;
    if (kind && free(null, x, z, 0.9)) v.props.push({ kind, x, z, yaw: Math.atan2(f.ux, f.uz), seed: f.id });
  }
  return v;
}
