// 練習の山の目印：山頂の高さ合わせ、広場・ベンチ・木の段、ケーブルカー・リフト・ロープウェイ、薬王院、白馬の像、稜線の岩。
// 線路・索道・支柱・駅・お堂の位置は OpenStreetMap（© OpenStreetMap contributors）、建物の外形は地理院の地図（buildings.ts）。
// 高さ・本数・色など、資料で確かめられなかったものは「推定」と書く。形は render/landmarks.ts。ロゴや看板の文字は写さない
import { KAPPA_WILLOWS, kappaPaved, kappaXZ } from './kappabashi.ts';
import { myoXZ } from './myojin.ts';
import { yokClear, yokXZ } from './yokoo.ts';
import { shiClear, shiXZ } from './shinmura.ts';
import { spanClear } from './spans.ts';
import { tasClear } from './tashiro.ts';
import { OKU_YARD, TORII, okuSolids } from './okumiya.ts';
import { KAMI_BUSES, KAMI_CARS, KAMI_FENCES, KAMI_PLAZA, KAMI_TABLES, OWN_BOARD, kamiSolids, offAz } from './kamiterm.ts';
import type { CoreJson } from './data.ts';
import { ICHINOKURA_YARDS, yardLL } from './ichiyards.ts';
import { clamp, smoothstep } from './noise.ts';
import { TONO_AT, practiceOf } from './practice.ts';
import { layoutTono, tonoOpen, type Tono } from './tonodake.ts';
import type { RegionId } from './regions.ts';
import { RISERS, STEPS } from './alpsgear.ts';
import { ownerOf } from './hutopen.ts';
import { HUT_GOODS, goodParts } from './hutgoods.ts';
import { SEAT_GAP, SOLID_GAP, routeSolids, terracesOf } from './routehuts.ts';
import { summitSolids } from './summits.ts';
import { bitSolid, routeBits, type RouteBit } from './routebits.ts';
import { DAM, ICHI, ICHI_BLDS, ICHI_LOTS, ICHI_SPOTS, ichiXZ } from './ichi.ts';
import { addBuildings, bldsNear, seat, type BldKind } from './buildings.ts';
import { F, S, V, heightBase, insideHut, nearestTrail, trailDistAt, type HutBox, type Terrain } from './terrain.ts';

type LL = [number, number];
type XZ = { x: number; z: number };
/** slab：敷石、asphalt：舗装、gravel：砂利、brick：れんが色の敷石、field：畑 */
export type PlazaKind = /** 形のふぞろいな平石を敷いた所 */ 'stone' | 'slab' | 'asphalt' | 'gravel' | 'brick' | 'field';
/** 広場のふちまでの割合（0 まん中〜1 ふち）。rect は [半分の幅, 半分の長さ, 長い向き] の四角 */
export function plazaU(q: Marks['plazas'][number], x: number, z: number) {
  const dx = x - q.x, dz = z - q.z;
  if (!q.rect) return Math.hypot(dx, dz) / q.r;
  const [hw, hd, a] = q.rect, s = Math.sin(a), c = Math.cos(a);
  return Math.max(Math.abs(dx * c - dz * s) / hw, Math.abs(dx * s + dz * c) / hd);
}

/** 四角の広場の、ふちから中への距離（m。外は負） */
export function plazaD(q: Marks['plazas'][number], x: number, z: number) {
  const [hw, hd, a] = q.rect!, dx = x - q.x, dz = z - q.z, s = Math.sin(a), c = Math.cos(a);
  return Math.min(hw - Math.abs(dx * c - dz * s), hd - Math.abs(dx * s + dz * c));
}
/** 広場のふち（外 0 〜 中 1）。道の帯はここで地面の下へもぐる */
export const plazaIn = (t: Terrain, x: number, z: number) => (t.marks ? t.marks.plazas.reduce((m, q) => q.kind === 'field' ? m : Math.max(m, q.own || q.c ? smoothstep(q.own ? -0.4 : 0.8, q.own ? 0.8 : 2, plazaD(q, x, z)) : q.rect ? smoothstep(2.5, 4, plazaD(q, x, z)) : smoothstep(0.97, 0.83, plazaU(q, x, z))), 0) : 0);
/** 舗装の広場の中か（道の帯・道ばたの草を描かない） */
export const onPlaza = (t: Terrain, x: number, z: number) => !!t.marks && t.marks.plazas.some((q) => q.kind !== 'field' && (q.own || q.c ? plazaD(q, x, z) > (q.own ? 0.3 : 1.6) : plazaU(q, x, z) < 0.82));
/** 山頂の、一面に踏まれて土の出た所か（道と広場の区別がないので、登山道の帯・道ばたの草を描かない） */
export const onBare = (t: Terrain, x: number, z: number) => onPlaza(t, x, z) || (!!t.marks?.tono && tonoOpen(t.marks.tono, x, z)) || (!!t.marks && t.marks.worn.some((q) => q.k >= 0.5 && Math.hypot(q.x - x, q.z - z) < q.r * 0.7));

const towns = new WeakMap<Terrain, Uint8Array>();
/** 建物のまわり（駐車場・庭・路地）の濃さ 0〜255。地面の色に使う。北アルプスでは null */
export function townMap(t: Terrain): Uint8Array | null {
  if (!t.marks) return null;
  let m = towns.get(t);
  if (m) return m;
  towns.set(t, (m = new Uint8Array(t.nx * t.nz)));
  for (const hb of t.blds) {
    if (hb.label === 'statue') continue;
    const R = Math.max(hb.hd, hb.hw) + 24, n = Math.ceil(R / t.cell), cx = Math.round(hb.x / t.cell), cz = Math.round(hb.z / t.cell);
    for (let iz = Math.max(0, cz - n); iz <= Math.min(t.nz - 1, cz + n); iz++) for (let ix = Math.max(0, cx - n); ix <= Math.min(t.nx - 1, cx + n); ix++) {
      const k = 255 * smoothstep(R, R * 0.45, Math.hypot(ix * t.cell - hb.x, iz * t.cell - hb.z)), i = iz * t.nx + ix;
      if (k > m[i] && !(t.flags[i] & F.WATER)) m[i] = k;
    }
  }
  return m;
}

/** ケーブルで動く乗り物 */
export interface Rope {
  kind: 'chair' | 'gondola';
  /** 上り側・下り側の線の間隔（m） */
  gap: number;
  /** 支柱（両端は駅）。top は索の高さ（標高） */
  posts: (XZ & { top: number })[];
  /** 1 台ずつの間隔（m）と速さ（m/s） */
  every: number;
  speed: number;
  /** 2 台がつるべ式に入れ替わる、赤い鉄塔のロープウェイ */
  tram?: boolean;
}
export interface Rail {
  /** 10 m ごとの点（y はレールの高さ）。tunnel はトンネルの中 */
  pts: (XZ & { y: number; tunnel: boolean })[];
  length: number;
}
export interface Marks {
  rails: Rail[];
  ropes: Rope[];
  /** 舗装の広場 */
  /** c は敷石の色（sRGB。なければ種類の色） */
  plazas: (XZ & { r: number; kind: PlazaKind; rect?: [number, number, number]; c?: [number, number, number]; /** 舗装は kamiterm.ts が描く（ふちがくっきりしている） */ own?: boolean })[];
  /** 踏まれて土の出た草地（山頂の広場） */
  worn: (XZ & { r: number; k: number; red: boolean })[];
  /** 机とベンチ。yaw は長い向き */
  tables: (XZ & { yaw: number; /** 焦げ茶（上高地の広場） */ dark?: boolean })[];
  benches: (XZ & { yaw: number })[];
  /** 塔ノ岳の山頂の広場 */
  tono: Tono | null;
  fences: XZ[][];
  /** 丸太の土止め：等高線に沿って並ぶ点。(nx, nz) は山側の向き */
  dikes: (XZ & { nx: number; nz: number })[][];
  /** 板に名前を書いた標識。h は板のまん中の高さ（地面・床から）、post は柱つき（自立）、w・th は板の大きさ */
  boards: (XZ & { yaw: number; y: number | null; h: number; w: number; th: number; post: boolean; text: string; sub?: string })[];
  /** 大倉のターミナル：転回場の島、停まっているバス、停留所の柱、登山届のポスト */
  terminal: {
    island: XZ & { hw: number; hd: number; yaw: number }; bus: XZ & { yaw: number }; stop: XZ; box: XZ & { yaw: number };
    /** 植え込み（低い縁石の丸い花壇） */
    greens: (XZ & { r: number })[];
    /** 停まっている車（色の番号つき）と、駐車の白線 */
    cars: (XZ & { yaw: number; c: number })[]; stalls: (XZ & { yaw: number })[];
    gate: XZ & { yaw: number }; post: XZ & { yaw: number }; wash: XZ & { yaw: number };
  } | null;
  /** つり橋：両端の橋げた。tower は塔の高さ（橋げたより上） */
  bridge: { a: XZ & { y: number }; b: XZ & { y: number }; tower: number } | null;
  /** シカよけの柵 */
  deer: XZ[][];
  /** 風向計の柱、太陽光パネル */
  /** shrine：大木の根もとの小さな鳥居と祠（山の神）。tap：引き水の水場 */
  bits: (XZ & { kind: 'vane' | 'solar' | 'torii' | 'shrine' | 'tap'; yaw: number })[];
  /** 停まっている車（c は色の番号） */
  cars: (XZ & { yaw: number; c: number })[];
  buses: (XZ & { yaw: number })[];
  statue: (XZ & { yaw: number }) | null;
  /** 稜線の岩。s は大きさ（m） */
  crops: (XZ & { s: number; seed: number })[];
  /** 穂高神社奥宮の鳥居（yaw は通る向き） */
  okuTorii: (XZ & { yaw: number }) | null;
  /** 2 つのルートの道ばたの小物（routebits.ts） */
  things: RouteBit[];
  /** 木を生やさない所（線路と索道の下、見晴らし）。5 m 四方の番号 */
  noTree: Set<number>;
}

const cut = (x: number, z: number) => Math.floor(x / 5) + Math.floor(z / 5) * 16384;
/** 線路・索道の下などで、木を切り払ってある所か */
export const noTreeAt = (t: Terrain, x: number, z: number) => !!t.marks && t.marks.noTree.has(cut(x, z));

interface Def {
  rails?: { pts: LL[]; tunnels: [LL, LL][]; note: string }[];
  ropes?: { kind: Rope['kind']; gap: number; posts: LL[]; h: number; every: number; speed: number; tram?: boolean; note: string }[];
  plazas?: { at: LL; r: number; kind: PlazaKind; rect?: [number, number, number]; c?: [number, number, number] }[];
  /** 山頂の裸地の丸太の土止め：山頂からの低さ（m）ごとに、等高線に沿って */
  dikes?: { peak: string; drops: number[]; r: [number, number] }[];
  /** 山頂の草地の、土の出る割合（推定） */
  worn?: { peak: string; r: number; k: number; red?: boolean }[];
  /** 塔ノ岳の山頂の広場（tonodake.ts） */
  tono?: LL;
  deer?: LL[][];
  bits?: { kind: Marks['bits'][number]['kind']; peak: string; dx: number; dz: number }[];
  /** 道をまたぐ鳥居（位置と形は推定） */
  torii?: LL[];
  bridge?: { a: LL; b: LL; tower: number };
  /** 建物に付ける名札（書くのは用途だけ） */
  names?: { at: LL; text: string }[];
  terminal?: { island: LL; hw: number; hd: number; yaw: number; stop: LL; box: LL; greens: { at: LL; r: number }[]; rows: { a: LL; b: LL; yaw: number }[]; gate: LL; post: LL; wash: LL };
  /** 山頂・茶屋のまわりの机とベンチの数（推定） */
  seats?: { at: LL; r: number; tables: number; benches: number }[];
  fences?: LL[][];
  statue?: { peak: string };
  /** 建物の使い方を決める（いちばん近い外形）。sink は斜面に切りこむ深さの割合 */
  styles?: { at: LL; kind: BldKind; h: number; sink?: number; /** 屋根の色の番号（alpine） */ roof?: number; /** 壁の色（1 ベージュの壁に黒い柱、2 赤みの焦げ茶とベランダ。なければ焦げ茶） */ tone?: number; /** この広さ（m）の中の棟ぜんぶ（ホテルの棟をそろえる） */ all?: number }[];
  /** 登山口の小さな建物（地理院の外形にないもの）：登山口のそば、道から離れた平らな所に置く（位置と大きさは推定） */
  heads?: { near: string; what: string[]; at?: LL }[];
  /** 停まっているバス */
  buses?: { at: LL; yaw: number }[];
  /** 柱つきの案内板 */
  posts?: { at: LL; text: string; sub?: string }[];
  /** 大きな岩 */
  stones?: { at: LL; s: number }[];
  /** 木のない見晴らし（a から b への帯。r は半分の幅） */
  clear?: { a: LL; b: LL; r: number }[];
  /** 岩の多い稜線：線のまわり w m に、10 m あたり n 個 */
  rocky?: { pts: LL[]; w: number; n: number }[];
}

const DEFS: Partial<Record<RegionId, Def>> = {
  // 上高地（指示書 17-1）：建物の外形は地理院（kamiblds.ts）。どの棟が何かと 2 階建ての別は OpenStreetMap。
  // ホテルの階数・屋根の色（赤い三角屋根の 1 軒をのぞく）・広場の形・バスの数は推定。看板は一般名だけ
  // 新穂高温泉・中房温泉・一ノ沢・三股（18-9）：建物の外形は地理院（headblds.ts）。駐車場・ロープウェイの線・宿とお風呂の別は OpenStreetMap。
  // 高さ・屋根の色・駐車場の形・登山届ポストの位置は推定
  alps: {
    ropes: [
      { note: '新穂高ロープウェイの第 1 区間（OSM way 60671889）。箱の間隔・支柱の高さは推定', kind: 'gondola', gap: 7, h: 16, every: 600, speed: 5, posts: [[36.285849, 137.5753], [36.284962, 137.576844], [36.284413, 137.577801], [36.283612, 137.579195], [36.283179, 137.57995]] },
      { note: '同じく第 2 区間（OSM way 60671890）', kind: 'gondola', gap: 7, h: 30, every: 2700, speed: 7, posts: [[36.282313, 137.580751], [36.278986, 137.585908], [36.274871, 137.591837], [36.269927, 137.599], [36.268049, 137.601736]] },
    ],
    plazas: [{ at: [36.28638, 137.57559], r: 16, kind: 'asphalt' }, { at: [36.2827, 137.57486], r: 17, kind: 'asphalt' }, // 登山センターの前（南）と北の駐車場、西の通り（空中写真で見た舗装の範囲。四角でまとめた）
      { at: [36.283407, 137.574756], r: 19, rect: [15, 12, 0], kind: 'asphalt' }, { at: [36.283817, 137.574778], r: 16, rect: [12, 10, 0], kind: 'asphalt' }, { at: [36.283610, 137.574611], r: 14, rect: [5.5, 13, 0], kind: 'asphalt' },
      { at: [36.27888, 137.57274], r: 26, kind: 'asphalt' }, { at: [36.27774, 137.57244], r: 14, kind: 'asphalt' },
      { at: [36.39252, 137.74707], r: 17, kind: 'asphalt' }, { at: [36.30397, 137.76531], r: 24, kind: 'asphalt' }],
    styles: [
      { at: [36.24272, 137.62842], kind: 'alpine', h: 8.6, roof: 3, all: 45 },
      { at: [36.24882, 137.6384], kind: 'alpine', h: 6.4, roof: 5, tone: 1, all: 45 },
      { at: [36.2493, 137.63719], kind: 'alpine', h: 6.4, roof: 4, tone: 2, all: 32 },
      { at: [36.24876, 137.63685], kind: 'alpine', h: 5.8, roof: 2, all: 22 },
      { at: [36.24838, 137.63444], kind: 'alpine', h: 8.6, roof: 1, all: 30 },
      { at: [36.24831, 137.63577], kind: 'alpine', h: 5.8, roof: 0, all: 28 },
      { at: [36.2466, 137.62573], kind: 'alpine', h: 8.6, roof: 2, all: 32 },
      { at: [36.24617, 137.62489], kind: 'alpine', h: 5.8, roof: 0, all: 35 },
      { at: [36.24603, 137.63554], kind: 'alpine', h: 5.8, roof: 0 },
      { at: [36.24646, 137.6356], kind: 'alpine', h: 5.8, roof: 0 },
      { at: [36.24957, 137.6394], kind: 'alpine', h: 4.6, roof: 0, all: 14 },
      { at: [36.24613, 137.63593], kind: 'alpine', h: 3.2, roof: 1 },
      { at: [36.28583, 137.5752], kind: 'station', h: 9 }, { at: [36.28313, 137.58004], kind: 'station', h: 8 }, { at: [36.2824, 137.58057], kind: 'station', h: 9 }, { at: [36.26806, 137.60175], kind: 'station', h: 9 }, { at: [36.26787, 137.60172], kind: 'station', h: 9 },
      { at: [36.28512, 137.57494], kind: 'big', h: 14 }, { at: [36.28393, 137.57365], kind: 'big', h: 11 }, { at: [36.28451, 137.5752], kind: 'big', h: 11 }, { at: [36.28309, 137.5737], kind: 'big', h: 9 },
      { at: [36.39434, 137.74685], kind: 'alpine', h: 8.6, roof: 0, all: 60 },
    ],
    names: [
      { at: [36.24621, 137.63536], text: 'バスターミナル' }, { at: [36.24603, 137.63554], text: '観光センター' }, { at: [36.24646, 137.6356], text: 'インフォメーションセンター' },
      { at: [36.24613, 137.63593], text: '郵便局' }, { at: [36.24663, 137.63539], text: 'お手洗い' }, { at: [36.24957, 137.6394], text: 'ビジターセンター' },
      { at: [36.2501, 137.63934], text: 'お手洗い' }, { at: [36.25007, 137.66679], text: 'お手洗い' }, { at: [36.26468, 137.68882], text: 'お手洗い' },
      { at: [36.25012, 137.66732], text: '明神館' }, { at: [36.25276, 137.66443], text: '嘉門次小屋' }, { at: [36.25305, 137.66532], text: '山のひだや' }, { at: [36.24831, 137.63577], text: '西糸屋山荘' },
      { at: [36.28583, 137.5752], text: 'ロープウェイのりば' }, { at: [36.28361, 137.57489], text: '登山センター' }, { at: [36.28418, 137.57475], text: '日帰り温泉' }, { at: [36.28512, 137.57494], text: '宿' }, { at: [36.28393, 137.57365], text: '宿' }, { at: [36.27788, 137.57131], text: '宿' },
      { at: [36.26806, 137.60175], text: '西穂高口駅' }, { at: [36.39408, 137.74637], text: '宿' }, { at: [36.39287, 137.74695], text: '日帰り温泉' },
    ],
    posts: [{ at: [36.24703, 137.62666], text: 'ウェストン碑' }, { at: [36.24884, 137.63814], text: '河童橋', sub: '標高 1,505 m' }, { at: [36.2497, 137.6702], text: '明神', sub: '徳沢・横尾へ' }, { at: [36.25345, 137.66411], text: '明神池' },
      { at: [36.2834, 137.57482], text: '登山届ポスト', sub: '出発前に提出を' }, { at: [36.39262, 137.74722], text: '登山届ポスト', sub: '出発前に提出を' }, { at: [36.30378, 137.75836], text: '登山届ポスト', sub: '出発前に提出を' }],
    heads: [{ near: '三股登山口', what: ['登山相談所', 'お手洗い'] }, { near: '中房温泉', what: ['お手洗い'], at: [36.39283, 137.74706] }, { near: '雲ノ平キャンプ場', what: ['お手洗い'], at: [36.41705, 137.58592] }],
    stones: [{ at: [36.24712, 137.6266], s: 3.4 }],
  },
  takao: {
    rails: [{
      note: '高尾登山電鉄（清滝〜高尾山）。OSM way 1426472128・53560969・527494156・1426472157・527494155・1426472156・527494158・527494157',
      pts: [[35.631103, 139.266868], [35.631103, 139.266761], [35.631104, 139.265531], [35.631104, 139.264639], [35.631106, 139.261891], [35.631094, 139.26159], [35.631092, 139.261298], [35.631095, 139.260985], [35.631105, 139.260706], [35.631091, 139.256915], [35.631101, 139.256387], [35.6311, 139.256193]],
      tunnels: [[[35.631104, 139.265531], [35.631104, 139.264639]], [[35.631091, 139.256915], [35.631101, 139.256387]]],
    }],
    ropes: [{
      note: '高尾山エコーリフト（2 人乗り。OSM way 80912453・1426472150）。片道約 12 分から速さ 1.2 m/s。いすの間隔・支柱の高さは推定',
      kind: 'chair', gap: 2.6, h: 6, every: 12, speed: 1.2,
      posts: [[35.631562, 139.266794], [35.631883, 139.263632], [35.632081, 139.261685], [35.63221, 139.260415], [35.632344, 139.25908], [35.632485, 139.25769]],
    }],
    plazas: [
      { at: [35.6252, 139.24372], r: 21, kind: 'slab' }, // 高尾山の山頂の広場（大きさは推定）
      { at: [35.6312, 139.26727], r: 17, kind: 'slab' }, // 清滝駅の前の広場（大きさは推定）
      { at: [35.635495, 139.261645], r: 15, kind: 'gravel', rect: [12.6, 6.6, 0], c: [138, 114, 88] }, // 金比羅台の土の広場
    ],
    worn: [{ peak: '高尾山', r: 44, k: 0.85 }, { peak: '小仏城山', r: 40, k: 0.75 }, { peak: '景信山', r: 38, k: 0.7 }, { peak: '陣馬山', r: 80, k: 0.42 }],
    seats: [
      { at: [35.62523, 139.24369], r: 30, tables: 0, benches: 12 },
      { at: [35.624585, 139.243155], r: 14, tables: 0, benches: 5 }, // 大見晴園地
      { at: [35.62987, 139.22117], r: 30, tables: 20, benches: 4 },
      { at: [35.64598, 139.2159], r: 32, tables: 26, benches: 2 },
      { at: [35.65217, 139.16651], r: 34, tables: 6, benches: 6 },
    ],
    fences: [[[35.62452, 139.24302], [35.62449, 139.24315], [35.62452, 139.24328]]], // 大見晴園地の見晴らし（柵の形は推定）
    statue: { peak: '陣馬山' },
    styles: [
      { at: [35.62626, 139.24979], kind: 'temple', h: 7 }, // 飯縄権現堂（本社）
      { at: [35.62592, 139.25024], kind: 'temple', h: 9 }, // 本堂のあたりのいちばん大きな建物（名前は推定）
      { at: [35.62605, 139.25052], kind: 'temple', h: 5 }, // 大師堂
      { at: [35.62593, 139.25055], kind: 'temple', h: 4 }, // 納札堂
      { at: [35.62571, 139.25029], kind: 'gate', h: 6 }, // 仁王門
      { at: [35.626, 139.25084], kind: 'gate', h: 8 }, // 四天王門
      { at: [35.62631, 139.2493], kind: 'temple', h: 5 }, // 不動堂
      { at: [35.6311, 139.2668], kind: 'station', h: 6 }, // 清滝駅
      { at: [35.6312, 139.26698], kind: 'station', h: 6 },
      { at: [35.63155, 139.2668], kind: 'station', h: 5 }, // リフト山麓駅
      { at: [35.63108, 139.25615], kind: 'station', h: 6 }, // 高尾山駅
      { at: [35.63247, 139.25763], kind: 'station', h: 5 }, // リフト山上駅
      { at: [35.63226, 139.26997], kind: 'station', h: 7 }, // 高尾山口駅
      { at: [35.62502, 139.24321], kind: 'lodge', h: 4.5 }, // 高尾山ビジターセンター
    ],
  },
  tanzawa: {
    // シカよけの柵（どちらの山にもあるが、位置は推定）
    deer: [
      [[35.45437, 139.16372], [35.4542, 139.16384], [35.45398, 139.16387], [35.45378, 139.16381]],
      [[35.44492, 139.1429], [35.44494, 139.1435], [35.44495, 139.1441], [35.44492, 139.1445]],
    ],
    // 鍋割山荘のわきの風向計（山頂からの東西・南北 m。細かい位置と大きさは推定）。太陽光パネルは小屋の形（render/routehuts.ts）に入れた
    bits: [{ kind: 'vane', peak: '鍋割山', dx: 12, dz: 13 }],
    // 風の吊り橋：長さ 267 m。両端は OSM way 212260551。塔の高さは推定
    bridge: { a: [35.40484, 139.170248], b: [35.40616, 139.172675], tower: 22 },
    // 丸太の土止め。段の数・位置・長さは推定（裸地のゆるい斜面で、道・建物・段・柵にかからない所を地形から選ぶ）
    dikes: [{ peak: '鍋割山', drops: [0.6, 1.3], r: [6, 20] }],
    tono: TONO_AT,
    worn: [{ peak: '塔ノ岳', r: 44, k: 1.5, red: true }, { peak: '鍋割山', r: 27, k: 0.8 }, { peak: '丹沢山', r: 24, k: 0.6 }],
    seats: [
      { at: [35.44385, 139.14153], r: 26, tables: 4, benches: 6 },
      { at: [35.47436, 139.16269], r: 18, tables: 3, benches: 2 },
    ],
// 大倉：バスの転回場は、地図の輪になった道（半径 16 m ほど）。建物は地理院の外形、使い方は OpenStreetMap の停留所・トイレ・食堂の点から
    // 広場・駐車場・畑・植え込みの形は、国土地理院の空中写真を見て決めた（数 m の読み取りの誤差がある）
    plazas: [
      { at: [35.404644, 139.16893], r: 27, kind: 'asphalt' }, // 転回場
      { at: [35.4046, 139.16944], r: 28, kind: 'brick' }, { at: [35.40479, 139.16978], r: 22, kind: 'brick' }, // 敷石の広場
      { at: [35.4056, 139.16937], r: 60, kind: 'asphalt', rect: [27, 38, 0.72] }, { at: [35.40523, 139.16912], r: 40, kind: 'asphalt', rect: [16, 26, 0.72] }, // 駐車場
      { at: [35.40605, 139.1662], r: 32, kind: 'field', rect: [11, 28, 0.1] }, { at: [35.405649, 139.166908], r: 32, kind: 'field', rect: [16, 24, 2.1] },
      { at: [35.405452, 139.167311], r: 32, kind: 'field', rect: [20, 24, 2.0] }, { at: [35.405649, 139.1677], r: 32, kind: 'field', rect: [15, 22, 2.1] },
      { at: [35.405387, 139.166077], r: 32, kind: 'field', rect: [16, 26, 0.5] }, { at: [35.405387, 139.165514], r: 45, kind: 'field', rect: [26, 34, 0.5] },
      { at: [35.404556, 139.165782], r: 45, kind: 'field', rect: [26, 34, 0.9] }, { at: [35.403944, 139.16656], r: 42, kind: 'field', rect: [24, 32, 2.0] },
    ],
    terminal: {
      island: [35.404613, 139.16885], hw: 3.4, hd: 10, yaw: 0.35, stop: [35.40469, 139.16909], box: [35.4048, 139.16901],
      greens: [{ at: [35.404595, 139.169349], r: 8 }, { at: [35.404381, 139.169322], r: 7.5 }, { at: [35.404674, 139.169725], r: 7 }],
      // 駐車の列（約 150 台の駐車場のうち、手前の 4 列。台数と空きは推定）
      rows: [
        { a: [35.40582, 139.16924], b: [35.40546, 139.1697], yaw: 0.72 }, { a: [35.40569, 139.16912], b: [35.40537, 139.16954], yaw: 0.72 },
        { a: [35.40548, 139.169], b: [35.4052, 139.16934], yaw: 0.72 }, { a: [35.40533, 139.1689], b: [35.4051, 139.16918], yaw: 0.72 },
      ],
      gate: [35.40509, 139.16892], post: [35.40478, 139.16884], wash: [35.40481, 139.16897],
    },
    names: [
      { at: [35.40488, 139.16911], text: 'バス待合所' }, // 屋根だけの建物（無壁舎）
      { at: [35.40488, 139.16875], text: 'レストハウス' },
      { at: [35.40489, 139.16895], text: 'トイレ' }, // トイレの点にいちばん近い建物（推定）
      { at: [35.40492, 139.16943], text: 'ビジターセンター' }, // 公園の入口側の大きな建物（どちらの棟かは推定）
    ],
    styles: [
      { at: [35.40488, 139.16875], kind: 'rest', h: 4.6 },
      { at: [35.40489, 139.16895], kind: 'lodge', h: 3 },
      { at: [35.40492, 139.16943], kind: 'lodge', h: 5 }, { at: [35.40499, 139.16969], kind: 'lodge', h: 5 }, // つながった 1 つの建物
    ],
  },
  // 駒ヶ岳ロープウェイ：赤い鉄塔 6 基と両端の駅の位置は空中写真から。塔の高さは推定
  kisokoma: {
    ropes: [{
      note: '駒ヶ岳ロープウェイ（2 台がつるべ式に入れ替わる）。鉄塔の位置は空中写真、高さは推定', kind: 'gondola', gap: 7.5, h: 20, every: 2, speed: 5, tram: true,
      posts: [[35.777432, 137.813688], [35.776409, 137.815871], [35.776053, 137.81661], [35.773788, 137.821367], [35.773033, 137.822933], [35.770195, 137.828924], [35.768635, 137.832177], [35.76784, 137.833864]],
    }],
    // 剣ヶ池の東と北東の石畳
    plazas: [{ at: [35.778835, 137.815075], r: 11, kind: 'stone', rect: [8, 5.5, 2.4] }, { at: [35.778520, 137.815115], r: 9, kind: 'stone', rect: [6, 5.5, 2.9] },
      // しらび平駅の前の舗装（広さは空中写真から、±5 m）
      { at: [35.76802, 137.83405], r: 24, kind: 'asphalt', rect: [20, 12, 0.6] }],
    styles: [{ at: [35.76784, 137.833864], kind: 'station', h: 9 }],
  },
  tanigawa: {
    ropes: [
      {
        note: '谷川岳ロープウェイ（複式単線のフニテル、定員 22 人・14 台・約 7 分。支柱は OSM way 61414271 の点）。支柱の高さは推定',
        kind: 'gondola', gap: 7, h: 16, every: 332, speed: 5.5,
        posts: [[36.836358, 138.961899], [36.833911, 138.960198], [36.832267, 138.959152], [36.828966, 138.956937], [36.825819, 138.954863], [36.824686, 138.954154], [36.822993, 138.953015], [36.820708, 138.951455], [36.81869, 138.950113], [36.818196, 138.949749]],
      },
      {
        note: '天神峠ペアリフト（OSM way 61414272）。いすの間隔・支柱の高さは推定',
        kind: 'chair', gap: 3, h: 6, every: 12, speed: 1.5,
        posts: [[36.818111, 138.949105], [36.817894, 138.948838], [36.817697, 138.948596], [36.817457, 138.9483], [36.817307, 138.948115], [36.81708, 138.947836], [36.816902, 138.947616], [36.816682, 138.947346], [36.816406, 138.947006], [36.81627, 138.946838], [36.81607, 138.946592], [36.815894, 138.946375], [36.815654, 138.946079]],
      },
    ],
    worn: [{ peak: 'トマの耳', r: 16, k: 0.9 }, { peak: 'オキの耳', r: 14, k: 0.9 }],
    // 肩ノ小屋〜トマの耳〜オキの耳〜一ノ倉岳の側の稜線（岩の数と大きさは推定）
    rocky: [
      { pts: [[36.83304, 138.92985], [36.8344, 138.93021], [36.83711, 138.93018], [36.8392, 138.9294]], w: 26, n: 7 },
      { pts: [[36.83145, 138.94092], [36.8322, 138.9365], [36.83295, 138.931]], w: 16, n: 3 },
    ],
    // 一ノ倉沢出合の河原：沢が開けて、正面に岩壁が見える（木のない幅は推定）
    clear: [{ a: [36.8474, 138.94293], b: [36.84681, 138.94178], r: 14 }, { a: [36.84681, 138.94178], b: [36.8455, 138.9366], r: 16 }, { a: [36.84105, 138.9525], b: [36.84010, 138.95045], r: 8 }],
    plazas: [
      { at: [36.836025, 138.961303], r: 16, kind: 'asphalt', rect: [9, 15, 2.97] }, // 山岳資料館の下の、舗装の駐車場
      ...ICHINOKURA_YARDS.filter((q) => q.kind !== 'grass').map((q) => ({ at: yardLL(q), r: Math.max(q.hw, q.hd), kind: q.kind as PlazaKind, rect: [q.hw, q.hd, Math.PI - (q.az * Math.PI) / 180] as [number, number, number] })),
    ],
    styles: [
      { at: [36.81831, 138.95031], kind: 'station', h: 11 }, // 天神平駅
      { at: [36.83655, 138.96241], kind: 'station', h: 10 },
      { at: [36.83687, 138.96288], kind: 'big', h: 16 }, // 谷川岳ベースプラザと見られる大きな建物（推定）
      { at: [36.81564, 138.94608], kind: 'station', h: 5 }, // 天神峠駅
      { at: [36.81785, 138.94875], kind: 'station', h: 5 }, // リフトの下の駅
    ],
  },
  // 富士山。お社・測候所の位置は OpenStreetMap、広場の大きさ・鳥居の位置と形は推定
  fuji: {
    plazas: [
      { at: [35.39405, 138.7328], r: 30, kind: 'asphalt' },
      { at: [35.33665, 138.73395], r: 22, kind: 'asphalt' },
      { at: [35.36605, 138.77875], r: 22, kind: 'asphalt' },
      { at: [35.33555, 138.7950], r: 26, kind: 'asphalt' },
    ],
    // 奥宮・久須志神社・測候所は fujihuts.ts の棟の表
    styles: [{ at: [35.39503, 138.73367], kind: 'temple', h: 6 }], // 小御嶽神社の本殿
    torii: [[35.36612, 138.73352], [35.36722, 138.7361], [35.35915, 138.73125], [35.35665, 138.7313]],
    // 火口のへりの溶岩（数と大きさは推定）
    rocky: [
      { pts: [[35.36570, 138.73296], [35.36657, 138.72954], [35.3640, 138.7268], [35.3606, 138.7274]], w: 24, n: 4 },
      { pts: [[35.36570, 138.73296], [35.3630, 138.7338], [35.36006, 138.73155]], w: 22, n: 4 },
    ],
  },
};

const hash = (a: number, b: number, k: number) => {
  let h = Math.imul(a * 73856093 ^ b * 19349663 ^ k * 83492791, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

/** 山頂を探す範囲（m）と、高さを公表値へ寄せる範囲（m） */
const PEAK_R = 40, FIT_R = 110;

/**
 * 山頂の高さを公表値に合わせる：15 m の格子では細い頂がならされて数 m 低いので、山頂から 110 m の内側だけ、
 * 山頂で差のぶん、外へ向かってなめらかに 0 になる量を足す
 */
export function fitPeaks(h: Float32Array, J: Pick<CoreJson, 'region' | 'nx' | 'nz' | 'cell' | 'lonW' | 'latN' | 'mLon' | 'mLat'>) {
  const t = { h, nx: J.nx, nz: J.nz, cell: J.cell, patch: null, way: [] } as unknown as Terrain;
  for (const p of practiceOf(J.region as RegionId)?.peaks ?? []) {
    if (p.fine) continue;
    const x0 = (p.lon - J.lonW) * J.mLon, z0 = (J.latN - p.lat) * J.mLat;
    for (let pass = 0; pass < 2; pass++) {
      let x = x0, z = z0, best = -Infinity;
      for (let dz = -PEAK_R; dz <= PEAK_R; dz += 5) for (let dx = -PEAK_R; dx <= PEAK_R; dx += 5) {
        if (dx * dx + dz * dz > PEAK_R * PEAK_R) continue;
        const y = heightBase(t, x0 + dx, z0 + dz);
        if (y > best) { best = y; x = x0 + dx; z = z0 + dz; }
      }
      const up = p.alt - best, n = Math.ceil(FIT_R / J.cell);
      const cx = Math.round(x / J.cell), cz = Math.round(z / J.cell);
      for (let iz = cz - n; iz <= cz + n; iz++) for (let ix = cx - n; ix <= cx + n; ix++) {
        if (ix < 0 || iz < 0 || ix >= J.nx || iz >= J.nz) continue;
        h[iz * J.nx + ix] += up * smoothstep(FIT_R, 25, Math.hypot(ix * J.cell - x, iz * J.cell - z));
      }
    }
  }
}

/** 駅・お堂・門など、使い方の分かっている建物の種類を決める（buildings.ts の pruneBuildings より先に） */
export function styleBuildings(t: Terrain) {
  const def = DEFS[t.region.id];
  if (!def) return;
  const xz = toXZ(t);
  for (const q of def.styles ?? []) {
    const p = xz(q.at);
    if (q.all) {
      for (const hb of bldsNear(t, p.x, p.z, q.all)) if (hb.label === 'alpine' && Math.hypot(hb.x - p.x, hb.z - p.z) < q.all) { hb.roof = q.roof ?? hb.roof; hb.tone = q.tone; if (hb.hw * hb.hd * 4 > 90) hb.height = q.h; }
      continue;
    }
    let best: HutBox | null = null, bd = 14;
    for (const hb of bldsNear(t, p.x, p.z, 14)) {
      const d = Math.hypot(hb.x - p.x, hb.z - p.z);
      if (d < bd) { bd = d; best = hb; }
    }
    if (best) { best.label = q.kind; best.height = q.h; best.roof = q.roof ?? best.roof; if (q.sink) best.floor -= (best.yTop - best.y) * q.sink; }
  }
}

/** 登山口の小さな建物を置く */
export function addHeadHuts(t: Terrain) {
  const xz = toXZ(t);
  if (t.ichi) for (const q of ICHI_BLDS) {
    // 一ノ沢：写真で確かめた 2 棟
    t.blds.push(seat(t, { placeId: '', name: '', x: q.at.x, z: q.at.z, y: 0, yTop: 0, floor: 0, hw: q.W / 2, hd: q.L / 2, height: q.h, rot: q.rot, roof: 0, annex: 2, label: q.kind }));
    (t.headNames ??= []).push({ ...q.at, text: q.text });
  }
  if (t.ichi) addBuildings(t, []); // 升の表を作り直す
  for (const q of DEFS[t.region.id]?.heads ?? []) {
    const c = q.at ? xz(q.at) : t.places.find((p) => p.name === q.near);
    if (!c) continue;
    for (const what of q.what) {
      const L = what === 'お手洗い' ? 6 : 7.5, W = 4.2;
      let best: { x: number; z: number; a: number } | null = null, bs = Infinity;
      for (let r = 0; r <= 45; r += 3) for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
        if (x < 12 || z < 12 || x > t.width - 12 || z > t.depth - 12) continue;
        const hit = nearestTrail(t, x, z);
        if (hit.dist < 6.5 || hit.dist > 30 || bldsNear(t, x, z, 5).length || t.ground[Math.round(z / t.cell) * t.nx + Math.round(x / t.cell)] === S.WATER) continue;
        const sl = Math.hypot(heightBase(t, x + 5, z) - heightBase(t, x - 5, z), heightBase(t, x, z + 5) - heightBase(t, x, z - 5)) / 10, s = sl * 60 + r;
        if (s < bs) { bs = s; best = { x, z, a: Math.atan2(hit.pt.x - x, hit.pt.z - z) }; }
      }
      if (!best) continue;
      const deg = ((((best.a * 180) / Math.PI + 90) % 180) + 180) % 180;
      addBuildings(t, [best.x * 10, best.z * 10, L * 10, W * 10, deg]);
      (t.headNames ??= []).push({ x: best.x, z: best.z, text: what });
    }
  }
}

const toXZ = (t: Terrain) => ([lat, lon]: LL): XZ => ({ x: (lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - lat) * t.meta.mLat });

/** 植生の上書き（practice.ts の cover。地面の種類を決めたあと、道の通りやすさなどを数える前に）。元の配列は残し、写しを変える */
export function applyCover(t: Terrain) {
  const P = practiceOf(t.region.id), xz = toXZ(t), { cell, nx, nz } = t;
  if (!P?.cover) return;
  t.veg = t.veg.slice();
  t.shrub = new Uint8Array(nx * nz);
  for (const q of P.cover) {
    const c = xz(q.at);
    for (let iz = Math.max(0, Math.ceil((c.z - q.rz) / cell)); iz <= Math.min(nz - 1, (c.z + q.rz) / cell); iz++) for (let ix = Math.max(0, Math.ceil((c.x - q.rx) / cell)); ix <= Math.min(nx - 1, (c.x + q.rx) / cell); ix++) {
      const i = iz * nx + ix;
      if (Math.hypot((ix * cell - c.x) / q.rx, (iz * cell - c.z) / q.rz) > 1 || t.ground[i] === S.WATER) continue;
      if (q.kind === 'forest') {
        // 荒地の記号の所だけ。崖・ザレの印のある所はそのまま。マツは 40 m ほどのかたまりで混じる
        if (t.veg[i] !== V.WASTE || t.flags[i] & (F.ROCK | F.CLIFF | F.GRAVEL | F.EARTH)) continue;
        t.veg[i] = hash(Math.floor(ix / 3), Math.floor(iz / 3), 41) * 0.7 + hash(ix, iz, 42) * 0.3 < (q.pine ?? 0) ? V.CONIFER : V.BROAD;
        t.ground[i] = S.FOREST;
      } else if (q.kind === 'plant') {
        if (t.ground[i] !== S.FOREST && t.ground[i] !== S.MEADOW) continue;
        t.veg[i] = V.CONIFER; t.ground[i] = S.FOREST; t.shrub[i] = 3;
      } else if (q.kind === 'shrub') { t.veg[i] = V.BROAD; t.ground[i] = S.FOREST; t.shrub[i] = q.low ? 2 : 1; }
      else { t.ground[i] = S.MEADOW; t.shrub[i] = 0; }
    }
  }
}

export function addLandmarks(t: Terrain) {
  const def = DEFS[t.region.id];
  if (!def) return;
  const xz = toXZ(t);
  const M: Marks = { rails: [], ropes: [], plazas: [], worn: [], tables: [], benches: [], tono: null, fences: [], dikes: [], boards: [], terminal: null, bridge: null, deer: [], bits: [], cars: [], buses: [], statue: null, crops: [], okuTorii: null, things: [], noTree: new Set() };
  t.marks = M;
  const peak = (n: string) => t.places.find((p) => p.name === n && p.kind === 'peak');
  const inBox = (x: number, z: number, m: number) => t.huts.some((hb) => insideHut(hb, x, z, m)) || bldsNear(t, x, z, m).some((hb) => insideHut(hb, x, z, m));
  const slopeAt = (x: number, z: number) => Math.hypot(heightBase(t, x + 4, z) - heightBase(t, x - 4, z), heightBase(t, x, z + 4) - heightBase(t, x, z - 4)) / 8;

  for (const q of def.rails ?? []) M.rails.push(rail(t, q.pts.map(xz), q.tunnels.map(([a, b]) => [xz(a), xz(b)])));
  for (const q of def.ropes ?? []) M.ropes.push(rope(t, q, q.posts.map(xz)));
  for (const q of def.plazas ?? []) M.plazas.push({ ...xz(q.at), r: q.r, kind: q.kind, rect: q.rect, c: q.c });
  // 小屋の前の広場
  for (const h of terracesOf(t.region.id)) for (const q of h.yards) if (q.kind === 'gravel') {
    const cs = Math.cos(h.rot), sn = Math.sin(h.rot);
    M.plazas.push({ x: h.x + q.u * cs + q.v * sn, z: h.z - q.u * sn + q.v * cs, r: Math.hypot(q.hw, q.hd) + 1, kind: 'gravel', rect: [q.hw + 0.6, q.hd + 0.6, h.rot], c: q.c });
  }
  // 2 つのルートの道ばたの小物
  M.things = routeBits(t);
  for (const q of M.things) { const s = bitSolid(q), b = s && solid(t, q, ...s); if (b && q.hut) b.out = { hut: q.hut, snow: true }; }
  // 同じルートの小屋の前の机・ベンチ・デッキの手すり
  for (const hb of [...t.huts, ...t.blds.filter((b) => b.own)]) for (const q of routeSolids(hb)) if (trailDistAt(t, q.x, q.z) > (q.kind ? SEAT_GAP : SOLID_GAP)) { const b = solid(t, q, q.hw, q.hd); if (q.kind) b.out = { hut: ownerOf(hb), snow: q.kind === 'bench' }; }
  // 穂高の小屋の前庭の机・石積み・風よけ（hutgoods.ts）
  for (const hut of Object.keys(HUT_GOODS)) for (const q of goodParts(t, hut)) if (q.g.k !== 'panel') { const b = solid(t, { x: q.x, z: q.z, yaw: q.rot }, q.hw, q.hd); if (q.g.k === 'table' || q.g.k === 'ring') b.out = { hut, snow: false }; }
  // 頂上の祠の台・方位盤・石の柱
  for (const p of t.places) if (p.kind === 'peak') for (const q of summitSolids(t, p)) solid(t, q, q.hw, q.hd);
  for (const q of def.worn ?? []) { const p = peak(q.peak); if (p) M.worn.push({ x: p.x, z: p.z, r: q.r, k: q.k, red: !!q.red }); }
  for (const q of def.fences ?? []) M.fences.push(q.map(xz));

  if (def.statue) {
    // 陣馬山の白馬の像：山頂のまん中（細かい位置は、道から 4 m 離した推定）。町のある東を向ける（推定）
    const p = peak(def.statue.peak)!;
    let bx = p.x, bz = p.z, bs = -Infinity;
    for (let k = 0; k < 16; k++) for (const r of [0, 3, 5, 7]) {
      const x = p.x + Math.sin((k * Math.PI) / 8) * r, z = p.z + Math.cos((k * Math.PI) / 8) * r;
      const s = Math.min(4, trailDistAt(t, x, z)) - r * 0.1 - (inBox(x, z, 4) ? 9 : 0);
      if (s > bs) { bs = s; bx = x; bz = z; }
    }
    M.statue = { x: bx, z: bz, yaw: Math.PI / 2 };
    solid(t, M.statue, 1.1, 1.7);
  }
  // 机とベンチ：平らな所に、たがいに 3 m、道から 2 m 離して
  for (const q of def.seats ?? []) {
    const c = xz(q.at);
    let left = q.tables, lb = q.benches;
    for (let i = 0; i < 400 && left + lb > 0; i++) {
      const a = hash(i, Math.round(c.x), 1) * Math.PI * 2, r = 4 + (q.r - 4) * Math.sqrt(hash(i, Math.round(c.x), 2));
      const x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
      const td = trailDistAt(t, x, z);
      if (td < 2.2 || slopeAt(x, z) > 0.28 || inBox(x, z, 1.8)) continue;
      if ([...M.tables, ...M.benches].some((b) => Math.hypot(b.x - x, b.z - z) < 3.4)) continue;
      if (M.statue && Math.hypot(M.statue.x - x, M.statue.z - z) < 6) continue;
      if (left > 0) { M.tables.push({ x, z, yaw: hash(i, 7, 3) * Math.PI }); left--; }
      else { M.benches.push({ x, z, yaw: a }); lb--; } // 外（景色）を向く
    }
  }
  if (def.tono) M.tono = layoutTono(t, xz(def.tono), (p, hw, hd) => solid(t, p, hw, hd), hash);
  for (const q of def.dikes ?? []) {
    const p = peak(q.peak);
    if (!p) continue;
    const top = heightBase(t, p.x, p.z);
    for (const [n, drop] of q.drops.entries()) {
      let run: Marks['dikes'][number] = [];
      const flush = () => { if (run.length >= 3) M.dikes.push(run); run = []; };
      let last: XZ | null = null;
      for (let k = 0; k <= 720; k++) {
        const a = (k / 720) * Math.PI * 2, sx = Math.sin(a), sz = Math.cos(a);
        let r = q.r[0];
        while (r < q.r[1] && heightBase(t, p.x + sx * r, p.z + sz * r) > top - drop) r += 0.25;
        const x = p.x + sx * r, z = p.z + sz * r;
        const gx = (heightBase(t, x + 1.5, z) - heightBase(t, x - 1.5, z)) / 3, gz = (heightBase(t, x, z + 1.5) - heightBase(t, x, z - 1.5)) / 3, g = Math.hypot(gx, gz);
        const ok = r > q.r[0] && r < q.r[1] && g > 0.09 && g < 0.55 && trailDistAt(t, x, z) > 2.4 && !inBox(x, z, 2)
          && ![...M.tables, ...M.benches].some((b) => Math.hypot(b.x - x, b.z - z) < 1.8) && !M.boards.some((b) => b.post && Math.hypot(b.x - x, b.z - z) < 2.2)
          && !M.bits.some((b) => Math.hypot(b.x - x, b.z - z) < 1.5);
        if (!ok || (last && Math.hypot(last.x - x, last.z - z) > 3)) { flush(); last = null; if (!ok) continue; }
        // 丸太 1 本は 1.9 m。5 本ごとに 1 本分あける（水を逃がし、人が通る）
        if (last && Math.hypot(last.x - x, last.z - z) < 1.9) continue;
        if (run.length === 6 + ((n + M.dikes.length) & 1)) { flush(); last = { x, z }; continue; }
        run.push({ x, z, nx: gx / g, nz: gz / g }); last = { x, z };
      }
      flush();
    }
    // 土止めに重なる石は置かない
    M.crops = M.crops.filter((c) => !M.dikes.some((f) => f.some((d) => Math.hypot(d.x - c.x, d.z - c.z) < 1.3 + c.s)));
  }
  if (def.terminal) {
    const q = def.terminal, island = { ...xz(q.island), hw: q.hw, hd: q.hd, yaw: q.yaw }, stop = xz(q.stop), box = xz(q.box);
    const face = (p: XZ) => ({ ...p, yaw: Math.atan2(island.x - p.x, island.z - p.z) });
    // バスは停留所の前、島とのあいだに、島と平行に停める（位置・大きさは推定）
    const a = Math.atan2(stop.x - island.x, stop.z - island.z), cars: NonNullable<Marks['terminal']>['cars'] = [], stalls: (XZ & { yaw: number })[] = [];
    for (const [i, r] of q.rows.entries()) {
      const p = xz(r.a), e = xz(r.b), n = Math.floor(Math.hypot(e.x - p.x, e.z - p.z) / 2.5);
      for (let k = 0; k <= n; k++) {
        const x = p.x + ((e.x - p.x) * k) / n, z = p.z + ((e.z - p.z) * k) / n;
        if (inBox(x, z, 2.6) || trailDistAt(t, x, z) < 3.2) continue;
        stalls.push({ x, z, yaw: r.yaw });
        if (hash(k, i, 61) < 0.55) cars.push({ x, z, yaw: r.yaw, c: Math.floor(hash(k, i, 62) * 6) });
      }
    }
    M.terminal = {
      island, stop, box: face(box), bus: { x: island.x + Math.sin(a) * 9.5, z: island.z + Math.cos(a) * 9.5, yaw: q.yaw },
      greens: q.greens.map((g) => ({ ...xz(g.at), r: g.r })), cars, stalls, gate: { ...xz(q.gate), yaw: 0.72 }, post: face(xz(q.post)), wash: face(xz(q.wash)),
    };
    // バスと車にはぶつかる
    solid(t, M.terminal.bus, 1.25, 5.2);
    // 島の植え込みも（だ円の内側に収まる箱。縁石の上は歩ける）
    solid(t, island, island.hw * 0.62, island.hd * 0.68);
    for (const c of cars) solid(t, c, 0.85, 2.1);
    M.boards.push({ x: box.x, z: box.z, yaw: M.terminal.box.yaw, y: null, h: 1.75, w: 0.9, th: 0.24, post: false, text: '登山届' });
  }
  for (const q of def.deer ?? []) M.deer.push(q.map(xz));
  for (const q of def.bits ?? []) { const p = peak(q.peak); if (p) M.bits.push({ x: p.x + q.dx, z: p.z + q.dz, kind: q.kind, yaw: 0 }); }
  if (def.bridge) {
    const a = xz(def.bridge.a), b = xz(def.bridge.b);
    M.bridge = { a: { ...a, y: heightBase(t, a.x, a.z) + 0.25 }, b: { ...b, y: heightBase(t, b.x, b.z) + 0.25 }, tower: def.bridge.tower };
  }
  for (const q of def.torii ?? []) {
    const p = xz(q), hit = nearestTrail(t, p.x, p.z);
    if (hit.dist > 40) continue;
    const P = hit.trail.pts, a = P[Math.max(0, hit.index - 1)], b = P[Math.min(P.length - 1, hit.index + 1)];
    M.bits.push({ x: hit.pt.x, z: hit.pt.z, kind: 'torii', yaw: Math.atan2(b.x - a.x, b.z - a.z) });
  }
  for (const q of def.buses ?? []) { const b = { ...xz(q.at), yaw: q.yaw }; M.buses.push(b); solid(t, b, 1.25, 5.2); }
  if (t.ichi) {
    ichiMarks(t, M);
    // 1 本のハシゴの岩の段：両わきと上のふちの岩（形と数は推定）
    STEPS.forEach((q, j) => {
      for (let i = 0; i < 22; i++) {
        const h = q.half ?? 2.4, k = 0.45 + 0.75 * hash(i, j, 93), s = -h - 0.2 + (2 * h + 0.8) * hash(i, j, 91), r = (0.7 + k + 3.8 * hash(i, j, 92) ** 1.2) * (i & 1 ? 1 : -1); // ハシゴにかからないよう、大きい岩ほど離す
        M.crops.push({ x: q.x + q.dx * s - q.dz * r, z: q.z + q.dz * s + q.dx * r, s: k, seed: 1000 + j * 40 + i });
      }
    });
    // 東鎌尾根・西岳・切通岩のハシゴの壁：両わきの角ばった岩（形と数は推定）
    RISERS.forEach((q, j) => {
      const [, a, b] = q.P, l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, big = l > 5;
      for (let i = 0; i < (big ? 84 : 20); i++) {
        const k = big ? 0.5 + 1.1 * hash(i, 7, 83) : 0.4 + 0.75 * hash(i, j, 193), s = -1.2 + (l + 2.6) * hash(i, j, 191), r = (0.75 + k + (big ? 8 : 3.4) * hash(i, j, 192) ** 1.3) * (i & 1 ? 1 : -1);
        M.crops.push({ x: a[0] + dx * s - dz * r, z: a[1] + dz * s + dx * r, s: k, seed: 1200 + j * 90 + i });
      }
      // 切通岩：切れ込みの両がわの、角ばった大岩（形と寸法は推定）
      if (q.name === '切通岩のハシゴ') for (const [s, r, k] of [[2.6, 3.9, 2.3], [5.4, 4.2, 2.6], [0.4, 4.4, 1.8], [3.4, -3.4, 2], [6.2, -3.6, 2.3], [8.6, 3.6, 1.7], [-6, -4.6, 3], [-9.4, -4.4, 2.4], [-13, -4.2, 2.1], [-4, 3.2, 1.4], [-10, 3, 1.3], [-16, 3.4, 1.7]] as const) M.crops.push({ x: a[0] + dx * s - dz * r, z: a[1] + dz * s + dx * r, s: k, seed: 2600 + Math.round(s * 10) });
      // 三連ハシゴの上の岩の塔
      if (big) for (const [s, r, k] of [[l + 3.8, -3.4, 2.6], [l + 4.9, -4.6, 2], [l + 2.7, -4.8, 1.8]] as const) M.crops.push({ x: a[0] + dx * s - dz * r, z: a[1] + dz * s + dx * r, s: k, seed: 960 + Math.round(k * 10) });
    });
  }
  for (const q of def.stones ?? []) { const p = xz(q.at); M.crops.push({ ...p, s: q.s, seed: Math.round(p.x) }); }
  for (const q of def.posts ?? []) {
    // 近い道のわき 2 m に、道へ向けて立てる
    const p = xz(q.at), hit = nearestTrail(t, p.x, p.z), d = Math.hypot(p.x - hit.pt.x, p.z - hit.pt.z) || 1, k = d < 2 ? 2 / d : 1;
    const x = hit.pt.x + (p.x - hit.pt.x) * k, z = hit.pt.z + (p.z - hit.pt.z) * k;
    M.boards.push({ x, z, yaw: Math.atan2(hit.pt.x - x, hit.pt.z - z), y: null, h: 1.7, w: Math.min(2.6, 0.24 * q.text.length + 0.5), th: 0.42, post: true, text: q.text, sub: q.sub });
  }
  for (const q of [...(def.names ?? []).map((n) => ({ ...xz(n.at), text: n.text })), ...(t.headNames ?? [])]) {
    // 広場に向いた壁の上のほうに付ける
    const p = q, pl: XZ = M.plazas.length ? M.plazas.reduce((a, b) => (Math.hypot(a.x - p.x, a.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z) ? a : b)) : p;
    // 広場が遠い所では、道に向いた壁に付ける
    const look = Math.hypot(pl.x - p.x, pl.z - p.z) < 70 && pl !== p ? pl : nearestTrail(t, p.x, p.z).pt;
    const hb = bldsNear(t, p.x, p.z, 12).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    if (!hb) continue;
    const ob = hb.own ? OWN_BOARD[hb.own] : undefined;
    if (ob) {
      const [x, z] = offAz(hb.x, hb.z, 180 - (hb.rot * 180) / Math.PI, ...ob.at);
      M.boards.push({ x, z, yaw: ((180 - ob.face) * Math.PI) / 180, y: hb.floor, h: ob.h, w: Math.min(4.4, 0.36 * q.text.length + 0.4), th: 0.46, post: false, text: q.text });
      continue;
    }
    let by = hb.rot, bh = hb.hd, bd = -Infinity;
    for (let k = 0; k < 4; k++) {
      const y = hb.rot + (k * Math.PI) / 2, d = Math.sin(y) * (look.x - hb.x) + Math.cos(y) * (look.z - hb.z);
      if (d > bd) { bd = d; by = y; bh = k % 2 ? hb.hw : hb.hd; }
    }
    // 一ノ沢の 2 棟：庇の先に下げる
    if (hb.label === 'guide' || hb.label === 'wc') {
      const o = bh + (hb.label === 'guide' ? 1.08 : 0.86);
      M.boards.push({ x: hb.x + Math.sin(by) * o, z: hb.z + Math.cos(by) * o, yaw: by, y: hb.floor, h: hb.label === 'guide' ? 1.98 : 1.6, w: 0.36 * q.text.length + 0.3, th: 0.38, post: false, text: q.text });
      continue;
    }
    const out = bh + (hb.label === 'open' ? 0.62 : 0.12);
    M.boards.push({ x: hb.x + Math.sin(by) * out, z: hb.z + Math.cos(by) * out, yaw: by, y: hb.floor, h: hb.label === 'open' ? 2.35 : 2.6, w: Math.min(3.4, 0.5 * q.text.length + 0.4), th: 0.5, post: false, text: q.text });
  }
  for (const q of def.rocky ?? []) rockyRidge(t, q.pts.map(xz), q.w, q.n, M);
  const clear = (x: number, z: number, r: number) => { for (let dz = -r; dz <= r; dz += 4) for (let dx = -r; dx <= r; dx += 4) if (dx * dx + dz * dz <= r * r) M.noTree.add(cut(x + dx, z + dz)); };
  for (const r of M.rails) for (const p of r.pts) if (!p.tunnel) clear(p.x, p.z, 8);
  for (const r of M.ropes) for (let i = 1; i < r.posts.length; i++) {
    const a = r.posts[i - 1], b = r.posts[i], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 5);
    for (let k = 0; k <= n; k++) clear(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, r.kind === 'gondola' ? 10 : 6);
  }
  // 常念小屋の東（玄関から広場まで）は、低いハイマツだけ（空中写真と記録の写真）
  const jo = t.region.id === 'alps' ? t.huts.find((h) => h.name === '常念小屋' && h.block?.def.main) : undefined;
  if (jo) for (const [e, s, r] of [[14, -30, 12], [16, -10, 14], [14, 8, 14], [22, 22, 14], [36, 0, 12]]) clear(jo.x + e, jo.z + s, r);
  if (t.ichi) {
    // 堰堤と、水通しの上下の河原、道の側の草地
    for (let u = -6; u <= DAM.len + 4; u += 3) clear(DAM.a.x + DAM.ex * u, DAM.a.z + DAM.ez * u, 6);
    for (let d = -34; d <= 30; d += 4) clear(DAM.a.x + DAM.ex * DAM.u + DAM.dx * d, DAM.a.z + DAM.ez * DAM.u + DAM.dz * d, 7);
    clear(19300, 10207, 11);
    for (const b of ICHI_BLDS) clear(b.at.x, b.at.z, 8);
  }
  if (t.kappa) {
    for (let v = -34; v <= 36; v += 2.5) for (let u = -30; u <= 34; u += 2.5) { const [x, z] = kappaXZ(u, v); if (kappaPaved(x, z) > 0.1) clear(x, z, 4); }
    for (const w of KAPPA_WILLOWS) { const [x, z] = kappaXZ(w.u, w.v); clear(x, z, 7); }
  }
  // 明神橋：両岸のたもとと、控えのケーブルの下
  if (t.myojin) {
    for (const s of [-1, 1]) for (let u = 26; u <= 41; u += 2.5) for (let v = -6; v <= 6; v += 3) { const [x, z] = myoXZ(s * u, v); clear(x, z, 3); }
    for (let v = -24; v <= 24; v += 3) { const [x, z] = myoXZ(32, v); clear(x, z, 5); }
  }
  // 穂高神社奥宮：参道をまたぐ鳥居、砂利の境内、拝所・狛犬・柵
  if (t.kappa) {
    const hit = nearestTrail(t, TORII.x, TORII.z), P = hit.trail.pts, a = P[Math.max(0, hit.index - 2)], b = P[Math.min(P.length - 1, hit.index + 2)];
    // 拝所の側（北）を向く
    const f = b.z < a.z ? 1 : -1, yaw = Math.atan2((b.x - a.x) * f, (b.z - a.z) * f);
    M.okuTorii = { x: TORII.x, z: TORII.z, yaw };
    for (const s of [-1, 1]) solid(t, { x: TORII.x + Math.cos(yaw) * s * TORII.half, z: TORII.z - Math.sin(yaw) * s * TORII.half, yaw }, 0.25, 0.25);
    clear(TORII.x, TORII.z, 6);
    for (const q of OKU_YARD) M.plazas.push({ x: q.x, z: q.z, r: Math.hypot(q.hw, q.hd) + 1, kind: 'gravel', rect: [q.hw + 0.7, q.hd + 0.7, ((180 - q.az) * Math.PI) / 180] });
    for (const [x, z, az, hw, hd] of okuSolids()) solid(t, { x, z, yaw: ((180 - az) * Math.PI) / 180 }, hw, hd);
  }
  // 上高地バスターミナルとビジターセンター：舗装、バスと車、テーブル、柵
  if (t.kappa) {
    const yaw = (az: number) => ((180 - az) * Math.PI) / 180;
    for (const q of KAMI_PLAZA) M.plazas.push({ x: q.x, z: q.z, r: Math.hypot(q.hw, q.hd) + 1, kind: q.kind, rect: q.own ? [q.hw, q.hd, yaw(q.az)] : [q.hw + 0.7, q.hd + 0.7, yaw(q.az)], c: q.c, own: q.own });
    for (const q of KAMI_BUSES) { const b = { x: q.x, z: q.z, yaw: yaw(q.az) }; M.buses.push(b); solid(t, b, 1.25, 5.2).summer = true; }
    for (const q of KAMI_CARS) { const c = { x: q.x, z: q.z, yaw: yaw(q.az), c: q.c }; M.cars.push(c); solid(t, c, 0.9, 2.15).summer = true; }
    for (const q of KAMI_TABLES) M.tables.push({ x: q.x, z: q.z, yaw: yaw(q.az) + Math.PI / 2, dark: true });
    for (const f of KAMI_FENCES) M.fences.push(f.map(([x, z]) => ({ x, z })));
    for (const [x, z, az, hw, hd] of kamiSolids()) solid(t, { x, z, yaw: yaw(az) }, hw, hd);
  }
  // 横尾大橋：石段と広場、橋の下の草地、川原
  if (t.yokoo) for (const [u, v, r] of yokClear()) { const [x, z] = yokXZ(u, v); clear(x, z, r); }
  if (t.kappa) for (const [x, z, r] of tasClear()) clear(x, z, r);
  // 新村橋：川原と流れ、たもとの道
  if (t.shin) for (const [u, v, r] of shiClear()) { const [x, z] = shiXZ(u, v); clear(x, z, r); }
  for (const q of M.things) clear(q.x, q.z, q.kind === 'guide' || q.kind === 'wall' || q.kind === 'gabion' ? 3 : 1);
  // 短い橋：床とたもと、沢の底
  for (const [x, z, r] of spanClear(t.spans)) clear(x, z, r);
  for (const q of M.plazas) for (let dz = -q.r; dz <= q.r; dz += 4) for (let dx = -q.r; dx <= q.r; dx += 4) if (plazaU(q, q.x + dx, q.z + dz) < 1) M.noTree.add(cut(q.x + dx, q.z + dz));
  if (M.tono) for (let dz = -45; dz <= 32; dz += 2.5) for (let dx = -20; dx <= 20; dx += 2.5) if (tonoOpen(M.tono, M.tono.x + dx, M.tono.z + dz)) M.noTree.add(cut(M.tono.x + dx, M.tono.z + dz));
  for (const g of M.terminal?.greens ?? []) clear(g.x, g.z, 6);
  for (const q of def.clear ?? []) {
    const a = xz(q.a), b = xz(q.b), n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 8) || 1;
    for (let k = 0; k <= n; k++) clear(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, q.r);
  }
}

/** 一ノ沢：広場と駐車場の舗装・車・標識・山の神・水場・堰堤 */
function ichiMarks(t: Terrain, M: Marks) {
  const rot = Math.atan2(ICHI.fx, ICHI.fz);
  const mid = ichiXZ(-11.5, -0.6);
  M.plazas.push({ ...mid, r: 18, kind: 'asphalt', rect: [5.2, 16.5, rot] });
  for (const q of ICHI_LOTS) {
    M.plazas.push({ ...q.at, r: q.hd + 2, kind: 'gravel', rect: [q.hw + 0.6, q.hd, q.a] });
    // 長い側に頭から並べる（2.7 m おき）
    const sn = Math.sin(q.a), cs = Math.cos(q.a), n = Math.floor((q.hd * 2 - 6) / 2.7), o = q.side * (q.hw - 2.6);
    for (let k = 0; k <= n; k++) {
      const v = -q.hd + 3 + k * 2.7, x = q.at.x + sn * v + cs * o, z = q.at.z + cs * v - sn * o, i = Math.round(q.at.x);
      if (hash(k, i, 61) > 0.7 || trailDistAt(t, x, z) < 4.4) continue;
      const c = { x, z, yaw: q.a + Math.PI / 2 + (hash(k, i, 63) - 0.5) * 0.08, c: Math.floor(hash(k, i, 62) * 6) };
      M.cars.push(c);
      solid(t, c, 0.85, 2.1);
    }
  }
  // 標識：道の右わき（登る向き）2 m に、道へ向けて立てる
  const post = (x: number, z: number, side: 1 | -1, text: string, sub: string) => {
    const hit = nearestTrail(t, x, z), P = hit.trail.pts, a = P[Math.max(0, hit.index - 1)], b = P[Math.min(P.length - 1, hit.index + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const nx = (-(b.z - a.z) / l) * side, nz = ((b.x - a.x) / l) * side;
    M.boards.push({ x: hit.pt.x + nx * 2, z: hit.pt.z + nz * 2, yaw: Math.atan2(-nx, -nz), y: null, h: 1.35, w: Math.min(2.4, Math.max(0.24 * text.length + 0.6, sub.length * 0.088 + 0.1)), th: 0.46, post: true, text, sub });
    return { hit, nx, nz };
  };
  const xz = toXZ(t);
  for (const q of ICHI_SPOTS) {
    const p = xz(q.at);
    if (q.name === '山の神') {
      const { hit, nx, nz } = post(p.x, p.z, 1, q.name, '登山口から 0.5 km');
      const P = hit.trail.pts, a = P[Math.max(0, hit.index - 1)], b = P[Math.min(P.length - 1, hit.index + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, k = 3.4;
      M.bits.push({ x: hit.pt.x + nx * k + ((b.x - a.x) / l) * 2.6, z: hit.pt.z + nz * k + ((b.z - a.z) / l) * 2.6, kind: 'shrine', yaw: Math.atan2(-nx, -nz) });
      // 大木の幹にはぶつかる（位置は render/ichi.ts と同じ）
      const s = M.bits[M.bits.length - 1], c = Math.cos(s.yaw), n = Math.sin(s.yaw);
      solid(t, { x: s.x + c * 1.9 - n * 1.1, z: s.z - n * 1.9 - c * 1.1, yaw: 0 }, 0.6, 0.6);
    } else post(p.x, p.z, -1, q.name, `標高 ${q.alt!.toLocaleString('ja-JP')} m・常念小屋へ ${q.d} km`);
  }
  // 堰堤の両袖は通れない
  for (const [u0, u1] of [[0, DAM.u - DAM.notch], [DAM.u + DAM.notch, DAM.len + 3]]) {
    const u = (u0 + u1) / 2;
    solid(t, { x: DAM.a.x + DAM.ex * u + DAM.dx * 0.5, z: DAM.a.z + DAM.ez * u + DAM.dz * 0.5, yaw: Math.atan2(DAM.ex, DAM.ez) }, 1.2, (u1 - u0) / 2);
  }
  const foot = ichiXZ(3, 0);
  post(foot.x, foot.z, 1, '常念岳 登山口', '常念小屋へ 5.7 km');
  const tap = ichiXZ(0.5, 4.6), box = ichiXZ(-2, 5.2);
  M.bits.push({ ...tap, kind: 'tap', yaw: Math.atan2(-ICHI.rx, -ICHI.rz) });
  M.boards.push({ ...box, yaw: Math.atan2(-ICHI.rx, -ICHI.rz), y: null, h: 1.7, w: 1.94, th: 0.42, post: true, text: '登山届ポスト', sub: '出発前に提出を' });
}

/** ぶつかる四角（像・バス・車）。建物としては描かない */
function solid(t: Terrain, p: XZ & { yaw: number }, hw: number, hd: number) {
  const hb = seat(t, { placeId: '', name: '', x: p.x, z: p.z, y: 0, yTop: 0, floor: 0, hw, hd, height: 1, rot: p.yaw, roof: 0, annex: 2, label: 'statue' });
  t.blds.push(hb);
  const k = Math.floor(p.x / 64) + Math.floor(p.z / 64) * 8192;
  t.bldIndex.set(k, [...(t.bldIndex.get(k) ?? []), hb]);
  return hb;
}

/** 線路：10 m ごとの点。地面をならした高さ（切り通しと盛り土） */
function rail(t: Terrain, line: XZ[], tunnels: [XZ, XZ][]): Rail {
  const pts: Rail['pts'] = [];
  let length = 0;
  const x0 = tunnels.map(([a, b]) => [Math.min(a.x, b.x), Math.max(a.x, b.x)]);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(L / 10));
    length += L;
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const x = a.x + ((b.x - a.x) * k) / n, z = a.z + ((b.z - a.z) * k) / n;
      pts.push({ x, z, y: heightBase(t, x, z), tunnel: x0.some(([p, q]) => x > p + 1 && x < q - 1) });
    }
  }
  // 斜面を横切る所では、山側の地面が路盤にかぶさらないよう、両ふちの高いほうに合わせる
  const raw = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = (-(b.z - a.z) / l) * 1.7, nz = ((b.x - a.x) / l) * 1.7;
    return Math.max(p.y, heightBase(t, p.x + nx, p.z + nz), heightBase(t, p.x - nx, p.z - nz));
  });
  pts.forEach((p, i) => {
    let s = 0, w = 0;
    for (let k = -4; k <= 4; k++) { const j = clamp(i + k, 0, raw.length - 1), q = 5 - Math.abs(k); s += raw[j] * q; w += q; }
    p.y = s / w + 0.3;
  });
  // いちばん急な所は 31°18′（608‰。公表値）。地面がそれより急な所は、切り通しと盛り土にする
  const up = pts.map((p) => p.y), dn = pts.map((p) => p.y);
  const step = (i: number) => 0.608 * Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  for (let i = 1; i < pts.length; i++) up[i] = Math.min(up[i], up[i - 1] + step(i));
  for (let i = pts.length - 1; i > 0; i--) dn[i - 1] = Math.max(dn[i - 1], dn[i] - step(i));
  pts.forEach((p, i) => { p.y = (up[i] + dn[i]) / 2; });
  return { pts, length };
}

/** 索道：支柱の高さは、あいだの地面と木の上（4 m）を索が通るまで上げる */
function rope(t: Terrain, q: { kind: Rope['kind']; gap: number; h: number; every: number; speed: number; tram?: boolean }, line: XZ[]): Rope {
  // リフトの支柱は OSM に一部しかないので、60 m ほどごとに足す（足した分の位置は推定）
  if (q.kind === 'chair') line = line.flatMap((p, i) => {
    if (!i) return [p];
    const a = line[i - 1], m = Math.round(Math.hypot(p.x - a.x, p.z - a.z) / 60) || 1;
    return Array.from({ length: m }, (_, k) => ({ x: a.x + ((p.x - a.x) * (k + 1)) / m, z: a.z + ((p.z - a.z) * (k + 1)) / m }));
  });
  const posts = line.map((p, i) => ({ ...p, top: heightBase(t, p.x, p.z) + (i === 0 || i === line.length - 1 ? (q.kind === 'gondola' ? 7 : 4) : q.h) }));
  const need = q.kind === 'gondola' ? 9 : 4;
  for (let it = 0; it < 6; it++) for (let i = 1; i < posts.length; i++) {
    const a = posts[i - 1], b = posts[i];
    let up = 0;
    for (let k = 1; k < 12; k++) {
      const u = k / 12;
      up = Math.max(up, need - (ropeY(a, b, u) - heightBase(t, a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u)));
    }
    if (up <= 0) continue;
    if (i > 1) a.top += Math.min(up, 4);
    if (i < posts.length - 1) b.top += Math.min(up, 4);
  }
  return { kind: q.kind, gap: q.gap, posts, every: q.every, speed: q.speed, tram: q.tram };
}

/** 支柱のあいだの索の高さ（u は 0〜1）。たるみは間隔の 1.5%（推定） */
export function ropeY(a: XZ & { top: number }, b: XZ & { top: number }, u: number) {
  return a.top + (b.top - a.top) * u - Math.hypot(b.x - a.x, b.z - a.z) * 0.015 * 4 * u * (1 - u);
}

/** 岩の多い稜線：道のまわりに岩を置き、切れ落ちた側（急な側）の草地を岩にする */
function rockyRidge(t: Terrain, line: XZ[], w: number, n: number, M: Marks) {
  const { nx, cell } = t;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = Math.hypot(b.x - a.x, b.z - a.z);
    const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L, m = Math.round((L / 10) * n);
    for (let k = 0; k < m; k++) {
      const s = ((k + hash(k, i, 11)) / m) * L, o = (hash(k, i, 12) - 0.5) * 2, off = Math.sign(o) * w * Math.abs(o) ** 1.4;
      const x = a.x + ux * s - uz * off, z = a.z + uz * s + ux * off;
      const size = 0.5 + 2.3 * hash(k, i, 13) ** 2.2;
      if (trailDistAt(t, x, z) < size * 0.75 + 0.9 || t.huts.some((hb) => insideHut(hb, x, z, 3))) continue;
      M.crops.push({ x, z, s: size, seed: Math.floor(hash(k, i, 14) * 1e6) });
    }
    for (let iz = Math.max(1, Math.floor((Math.min(a.z, b.z) - 70) / cell)); iz <= Math.min(t.nz - 2, (Math.max(a.z, b.z) + 70) / cell); iz++) for (let ix = Math.max(1, Math.floor((Math.min(a.x, b.x) - 70) / cell)); ix <= Math.min(nx - 2, (Math.max(a.x, b.x) + 70) / cell); ix++) {
      const x = ix * cell, z = iz * cell, c = iz * nx + ix;
      const u = clamp((x - a.x) * ux + (z - a.z) * uz, 0, L), d = Math.hypot(a.x + ux * u - x, a.z + uz * u - z);
      if (d > 70 || t.flags[c] & F.WATER || (t.ground[c] !== S.MEADOW && t.ground[c] !== S.HAIMATSU)) continue;
      // 傾きが 40°ほどより急な所と、稜線のすぐわきのまばらな所
      if (slopeOf(t, c) > 0.8 || (d < 24 && hash(ix, iz, 15) < 0.3 && t.trailDist[c] > 5)) t.ground[c] = S.ROCK;
    }
  }
}
const slopeOf = (t: Terrain, c: number) => Math.hypot(t.h[c + 1] - t.h[c - 1], t.h[c + t.nx] - t.h[c - t.nx]) / (2 * t.cell);
