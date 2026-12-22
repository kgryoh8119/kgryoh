// 練習の山の目印：山頂の高さ合わせ、広場・ベンチ・木の段、ケーブルカー・リフト・ロープウェイ、薬王院、白馬の像、稜線の岩。
// 線路・索道・支柱・駅・お堂の位置は OpenStreetMap（© OpenStreetMap contributors）、建物の外形は地理院の地図（buildings.ts）。
// 高さ・本数・色など、資料で確かめられなかったものは「推定」と書く。形は render/landmarks.ts。ロゴや看板の文字は写さない
import type { CoreJson } from './data.ts';
import { clamp, smoothstep } from './noise.ts';
import { practiceOf } from './practice.ts';
import type { RegionId } from './regions.ts';
import { bldsNear, seat, type BldKind } from './buildings.ts';
import { F, S, V, altOf, heightBase, insideHut, nearestTrailInside, trailDistAt, type HutBox, type Terrain } from './terrain.ts';

type LL = [number, number];
type XZ = { x: number; z: number };
/** slab：敷石、asphalt：舗装、brick：れんが色の敷石、field：畑 */
export type PlazaKind = 'slab' | 'asphalt' | 'brick' | 'field';
/** 広場のふちまでの割合（0 まん中〜1 ふち）。rect は [半分の幅, 半分の長さ, 長い向き] の四角 */
export function plazaU(q: Marks['plazas'][number], x: number, z: number) {
  const dx = x - q.x, dz = z - q.z;
  if (!q.rect) return Math.hypot(dx, dz) / q.r;
  const [hw, hd, a] = q.rect, s = Math.sin(a), c = Math.cos(a);
  return Math.max(Math.abs(dx * c - dz * s) / hw, Math.abs(dx * s + dz * c) / hd);
}

/** 広場のふち（外 0 〜 中 1）。道の帯はここで地面の下へもぐる */
export const plazaIn = (t: Terrain, x: number, z: number) => (t.marks ? t.marks.plazas.reduce((m, q) => q.kind === 'field' ? m : Math.max(m, smoothstep(0.97, 0.83, plazaU(q, x, z))), 0) : 0);
/** 舗装の広場の中か（道の帯・道ばたの草を描かない） */
export const onPlaza = (t: Terrain, x: number, z: number) => !!t.marks && t.marks.plazas.some((q) => q.kind !== 'field' && plazaU(q, x, z) < 0.82);
/** 山頂の、一面に踏まれて土の出た所か（道と広場の区別がないので、登山道の帯・道ばたの草を描かない） */
export const onBare = (t: Terrain, x: number, z: number) => onPlaza(t, x, z) || (!!t.marks && t.marks.worn.some((q) => q.k >= 0.5 && Math.hypot(q.x - x, q.z - z) < q.r * 0.7));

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
  plazas: (XZ & { r: number; kind: PlazaKind; rect?: [number, number, number] })[];
  /** 踏まれて土の出た草地（山頂の広場） */
  worn: (XZ & { r: number; k: number; red: boolean })[];
  /** 机とベンチ。yaw は長い向き */
  tables: (XZ & { yaw: number })[];
  benches: (XZ & { yaw: number })[];
  /** 木の段（腰かけにもなる階段状の広場）。(x, z) は上の段のまん中、yaw は下る向き */
  tiers: (XZ & { yaw: number; w: number; n: number; d: number })[];
  fences: XZ[][];
  /** ロープの柵（杭と 1 本のロープ） */
  ropeFences: XZ[][];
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
  /** 石碑・石仏、風向計の柱、太陽光パネル */
  bits: (XZ & { kind: 'stele' | 'buddha' | 'vane' | 'solar'; yaw: number })[];
  statue: (XZ & { yaw: number }) | null;
  /** 稜線の岩。s は大きさ（m） */
  crops: (XZ & { s: number; seed: number })[];
  /** 木を生やさない所（線路と索道の下、見晴らし）。5 m 四方の番号 */
  noTree: Set<number>;
}

const cut = (x: number, z: number) => Math.floor(x / 5) + Math.floor(z / 5) * 16384;
/** 線路・索道の下などで、木を切り払ってある所か */
export const noTreeAt = (t: Terrain, x: number, z: number) => !!t.marks && t.marks.noTree.has(cut(x, z));

interface Def {
  rails?: { pts: LL[]; tunnels: [LL, LL][]; note: string }[];
  ropes?: { kind: Rope['kind']; gap: number; posts: LL[]; h: number; every: number; speed: number; note: string }[];
  plazas?: { at: LL; r: number; kind: PlazaKind; rect?: [number, number, number] }[];
  /** 山頂の草地の、土の出る割合（推定） */
  /** 山頂の裸地の丸太の土止め：山頂からの低さ（m）ごとに、等高線に沿って */
  dikes?: { peak: string; drops: number[]; r: [number, number] }[];
  worn?: { peak: string; r: number; k: number; red?: boolean }[];
  /** 山頂の埋まった石の数、ふちのロープ柵の半径、大きな標識（どれも推定） */
  top?: { peak: string; stones: number; rope: [number, number]; sign: string }[];
  deer?: LL[][];
  bits?: { kind: Marks['bits'][number]['kind']; peak: string; dx: number; dz: number }[];
  bridge?: { a: LL; b: LL; tower: number };
  /** 建物に付ける名札（書くのは用途だけ） */
  names?: { at: LL; text: string }[];
  terminal?: { island: LL; hw: number; hd: number; yaw: number; stop: LL; box: LL; greens: { at: LL; r: number }[]; rows: { a: LL; b: LL; yaw: number }[]; gate: LL; post: LL; wash: LL };
  /** 山頂・茶屋のまわりの机とベンチの数（推定） */
  seats?: { at: LL; r: number; tables: number; benches: number }[];
  tiers?: { peak: string; w: number; n: number; d: number }[];
  fences?: LL[][];
  statue?: { peak: string };
  /** 建物の使い方を決める（いちばん近い外形） */
  styles?: { at: LL; kind: BldKind; h: number }[];
  /** 木のない見晴らし（a から b への帯。r は半分の幅） */
  clear?: { a: LL; b: LL; r: number }[];
  /** 岩の多い稜線：線のまわり w m に、10 m あたり n 個 */
  rocky?: { pts: LL[]; w: number; n: number }[];
}

const DEFS: Partial<Record<RegionId, Def>> = {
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
    ],
    worn: [{ peak: '高尾山', r: 44, k: 0.85 }, { peak: '小仏城山', r: 40, k: 0.75 }, { peak: '景信山', r: 38, k: 0.7 }, { peak: '陣馬山', r: 80, k: 0.42 }],
    seats: [
      { at: [35.62523, 139.24369], r: 30, tables: 0, benches: 12 },
      { at: [35.624585, 139.243155], r: 14, tables: 0, benches: 5 }, // 大見晴園地
      { at: [35.62987, 139.22117], r: 28, tables: 14, benches: 4 },
      { at: [35.64598, 139.2159], r: 26, tables: 12, benches: 2 },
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
    // 石碑・石仏、鍋割山荘の風向計と太陽光パネル（山頂からの東西・南北 m。細かい位置と大きさは推定）
    bits: [
      { kind: 'stele', peak: '塔ノ岳', dx: -4, dz: -9 }, { kind: 'buddha', peak: '塔ノ岳', dx: -1.6, dz: -9.5 }, { kind: 'buddha', peak: '塔ノ岳', dx: -0.4, dz: -9.6 },
      { kind: 'vane', peak: '鍋割山', dx: 3, dz: 6 }, { kind: 'solar', peak: '鍋割山', dx: 16, dz: 12 },
    ],
    // 風の吊り橋：長さ 267 m。両端は OSM way 212260551。塔の高さは推定
    bridge: { a: [35.40484, 139.170248], b: [35.40616, 139.172675], tower: 22 },
    // 丸太の土止め。段の数・位置・長さは推定（裸地のゆるい斜面で、道・建物・段・柵にかからない所を地形から選ぶ）
    dikes: [{ peak: '塔ノ岳', drops: [0.7, 1.5, 2.4], r: [6, 25] }, { peak: '鍋割山', drops: [0.6, 1.3], r: [6, 20] }],
    top: [{ peak: '塔ノ岳', stones: 150, rope: [19, 27], sign: '塔ノ岳' }],
    worn: [{ peak: '塔ノ岳', r: 44, k: 1.5, red: true }, { peak: '鍋割山', r: 27, k: 0.8 }, { peak: '丹沢山', r: 24, k: 0.6 }],
    seats: [
      { at: [35.45407, 139.16332], r: 26, tables: 3, benches: 6 },
      { at: [35.44385, 139.14153], r: 26, tables: 4, benches: 6 },
      { at: [35.47436, 139.16269], r: 18, tables: 3, benches: 2 },
      { at: [35.44571, 139.16246], r: 22, tables: 3, benches: 4 },
    ],
    // 塔ノ岳の山頂の、階段状の木のベンチ。段の数・幅は推定。向きは、道にかからず緩く下る側を地形から選ぶ
    tiers: [{ peak: '塔ノ岳', w: 13, n: 6, d: 1.3 }],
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
    clear: [{ a: [36.84748, 138.94279], b: [36.8472, 138.9393], r: 26 }],
    styles: [
      { at: [36.81831, 138.95031], kind: 'station', h: 11 }, // 天神平駅
      { at: [36.83649, 138.9615], kind: 'station', h: 9 }, // 土合口駅（どの建物かは推定）
      { at: [36.83655, 138.96241], kind: 'station', h: 10 },
      { at: [36.83687, 138.96288], kind: 'big', h: 16 }, // 谷川岳ベースプラザと見られる大きな建物（推定）
      { at: [36.81564, 138.94608], kind: 'station', h: 5 }, // 天神峠駅
      { at: [36.81785, 138.94875], kind: 'station', h: 5 }, // リフトの下の駅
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
  const t = { h, nx: J.nx, nz: J.nz, cell: J.cell, patch: null } as unknown as Terrain;
  for (const p of practiceOf(J.region as RegionId)?.peaks ?? []) {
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
    let best: HutBox | null = null, bd = 14;
    for (const hb of bldsNear(t, p.x, p.z, 14)) {
      const d = Math.hypot(hb.x - p.x, hb.z - p.z);
      if (d < bd) { bd = d; best = hb; }
    }
    if (best) { best.label = q.kind; best.height = q.h; }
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
      } else if (q.kind === 'shrub') { t.veg[i] = V.BROAD; t.ground[i] = S.FOREST; t.shrub[i] = 1; }
      else { t.ground[i] = S.MEADOW; t.shrub[i] = 0; }
    }
  }
}

export function addLandmarks(t: Terrain) {
  const def = DEFS[t.region.id];
  if (!def) return;
  const xz = toXZ(t);
  const M: Marks = { rails: [], ropes: [], plazas: [], worn: [], tables: [], benches: [], tiers: [], fences: [], ropeFences: [], dikes: [], boards: [], terminal: null, bridge: null, deer: [], bits: [], statue: null, crops: [], noTree: new Set() };
  t.marks = M;
  const peak = (n: string) => t.places.find((p) => p.name === n && p.kind === 'peak');
  const inBox = (x: number, z: number, m: number) => t.huts.some((hb) => insideHut(hb, x, z, m)) || bldsNear(t, x, z, m).some((hb) => insideHut(hb, x, z, m));
  const slopeAt = (x: number, z: number) => Math.hypot(heightBase(t, x + 4, z) - heightBase(t, x - 4, z), heightBase(t, x, z + 4) - heightBase(t, x, z - 4)) / 8;

  for (const q of def.rails ?? []) M.rails.push(rail(t, q.pts.map(xz), q.tunnels.map(([a, b]) => [xz(a), xz(b)])));
  for (const q of def.ropes ?? []) M.ropes.push(rope(t, q, q.posts.map(xz)));
  for (const q of def.plazas ?? []) M.plazas.push({ ...xz(q.at), r: q.r, kind: q.kind, rect: q.rect });
  for (const q of def.worn ?? []) { const p = peak(q.peak); if (p) M.worn.push({ x: p.x, z: p.z, r: q.r, k: q.k, red: !!q.red }); }
  for (const q of def.fences ?? []) M.fences.push(q.map(xz));

  // 木の段：山頂から 6〜16 m の所で、道と建物にかからず、いちばん素直に下る向き
  for (const q of def.tiers ?? []) {
    const p = peak(q.peak);
    if (!p) continue;
    let best: Marks['tiers'][number] | null = null, bs = -Infinity;
    for (let k = 0; k < 24; k++) for (const r of [5, 8, 11, 14]) for (let j = 0; j < 12; j++) {
      const a = (k * Math.PI) / 12, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r, yaw = (j * Math.PI) / 6;
      const dx = Math.sin(yaw), dz = Math.cos(yaw), L = q.n * q.d;
      let gap = Infinity;
      for (let u = 0; u <= 4; u++) for (let v = -2; v <= 2; v++) {
        const px = x + (dx * L * u) / 4 + (dz * q.w * v) / 4, pz = z + (dz * L * u) / 4 - (dx * q.w * v) / 4;
        gap = Math.min(gap, trailDistAt(t, px, pz) - 1.5, inBox(px, pz, 2) ? -1 : 9);
      }
      if (gap < 0) continue;
      const g = (heightBase(t, x, z) - heightBase(t, x + dx * L, z + dz * L)) / L;
      const side = Math.abs(heightBase(t, x + dz * q.w / 2, z - dx * q.w / 2) - heightBase(t, x - dz * q.w / 2, z + dx * q.w / 2)) / q.w;
      const s = -Math.abs(g - 0.22) * 6 - side * 6 - r * 0.03;
      if (s > bs) { bs = s; best = { x, z, yaw, w: q.w, n: q.n, d: q.d }; }
    }
    if (best) M.tiers.push(best);
  }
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
      if (M.tiers.some((b) => Math.hypot(b.x + Math.sin(b.yaw) * 4 - x, b.z + Math.cos(b.yaw) * 4 - z) < 9.5)) continue;
      if (left > 0) { M.tables.push({ x, z, yaw: hash(i, 7, 3) * Math.PI }); left--; }
      else { M.benches.push({ x, z, yaw: a }); lb--; } // 外（景色）を向く
    }
  }
  for (const q of def.top ?? []) {
    const p = peak(q.peak);
    if (!p) continue;
    for (let i = 0, n = 0; i < 900 && n < q.stones; i++) {
      const a = hash(i, 3, 51) * Math.PI * 2, rr = 40 * Math.sqrt(hash(i, 4, 51)), x = p.x + Math.sin(a) * rr, z = p.z + Math.cos(a) * rr, s = 0.16 + 0.55 * hash(i, 5, 51) ** 2.5;
      if (trailDistAt(t, x, z) < 1 + s || inBox(x, z, 0.5) || M.tiers.some((b) => Math.hypot(b.x + Math.sin(b.yaw) * 4 - x, b.z + Math.cos(b.yaw) * 4 - z) < 8.5) || [...M.tables, ...M.benches].some((b) => Math.hypot(b.x - x, b.z - z) < 1.6)) continue;
      M.crops.push({ x, z, s, seed: i + 7000 }); n++;
    }
    // ふちのロープ柵：道と建物の所はあける
    let run: XZ[] = [];
    const flush = () => { if (run.length > 2) M.ropeFences.push(run); run = []; };
    const N = Math.round((2 * Math.PI * ((q.rope[0] + q.rope[1]) / 2)) / 2.5);
    for (let k = 0; k <= N; k++) {
      const a = (k / N) * Math.PI * 2, rr = 1.2 * Math.sin(a * 5), x = p.x + Math.sin(a) * (q.rope[0] + rr), z = p.z + 4 + Math.cos(a) * (q.rope[1] + rr);
      if (trailDistAt(t, x, z) < 3 || inBox(x, z, 2)) flush(); else run.push({ x, z });
    }
    flush();
    // 大きな標識：道の、山頂にいちばん近い所から 4〜7 m、道と段から離す。南（写真を撮る側）を向ける
    const o = nearestTrailInside(t, p.x, p.z, 40) ?? p;
    let best: XZ | null = null, bs = -Infinity;
    for (let k = 0; k < 24; k++) for (const rr of [4, 5.5, 7]) {
      const a = (k / 24) * Math.PI * 2, x = o.x + Math.sin(a) * rr, z = o.z + Math.cos(a) * rr;
      if (inBox(x, z, 2) || M.tiers.some((b) => Math.hypot(b.x + Math.sin(b.yaw) * 4 - x, b.z + Math.cos(b.yaw) * 4 - z) < 9) || [...M.tables, ...M.benches].some((b) => Math.hypot(b.x - x, b.z - z) < 2.5)) continue;
      const s = Math.min(3, trailDistAt(t, x, z)) - rr * 0.1 - Math.hypot(x - p.x, z - p.z) * 0.05;
      if (s > bs) { bs = s; best = { x, z }; }
    }
    if (best) M.boards.push({ ...best, yaw: 0, y: null, h: 3.1, w: 2.3, th: 0.7, post: true, text: q.sign, sub: `${altOf(p)} m` });
  }
  for (const q of def.dikes ?? []) {
    const p = peak(q.peak);
    if (!p) continue;
    const top = heightBase(t, p.x, p.z), tierAt = (x: number, z: number) => M.tiers.some((b) => { const dx = Math.sin(b.yaw), dz = Math.cos(b.yaw), a = (x - b.x) * dx + (z - b.z) * dz, s = (x - b.x) * dz - (z - b.z) * dx; return a > -2 && a < b.n * b.d + 1.5 && Math.abs(s) < b.w / 2 + 1; });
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
        const ok = r > q.r[0] && r < q.r[1] && g > 0.09 && g < 0.55 && trailDistAt(t, x, z) > 2.4 && !inBox(x, z, 2) && !tierAt(x, z)
          && ![...M.tables, ...M.benches].some((b) => Math.hypot(b.x - x, b.z - z) < 1.8) && !M.boards.some((b) => b.post && Math.hypot(b.x - x, b.z - z) < 2.2)
          && !M.bits.some((b) => Math.hypot(b.x - x, b.z - z) < 1.5) && !M.ropeFences.some((f) => f.some((c) => Math.hypot(c.x - x, c.z - z) < 1.4));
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
  for (const q of def.names ?? []) {
    // 広場に向いた壁の上のほうに付ける
    const p = xz(q.at), pl = M.plazas.length ? M.plazas.reduce((a, b) => (Math.hypot(a.x - p.x, a.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z) ? a : b)) : p;
    const hb = bldsNear(t, p.x, p.z, 12).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    if (!hb) continue;
    let by = hb.rot, bh = hb.hd, bd = -Infinity;
    for (let k = 0; k < 4; k++) {
      const y = hb.rot + (k * Math.PI) / 2, d = Math.sin(y) * (pl.x - hb.x) + Math.cos(y) * (pl.z - hb.z);
      if (d > bd) { bd = d; by = y; bh = k % 2 ? hb.hw : hb.hd; }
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
  for (const q of M.plazas) for (let dz = -q.r; dz <= q.r; dz += 4) for (let dx = -q.r; dx <= q.r; dx += 4) if (plazaU(q, q.x + dx, q.z + dz) < 1) M.noTree.add(cut(q.x + dx, q.z + dz));
  for (const g of M.terminal?.greens ?? []) clear(g.x, g.z, 6);
  for (const q of def.clear ?? []) {
    const a = xz(q.a), b = xz(q.b), n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 8) || 1;
    for (let k = 0; k <= n; k++) clear(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, q.r);
  }
}

/** ぶつかる四角（像・バス・車）。建物としては描かない */
function solid(t: Terrain, p: XZ & { yaw: number }, hw: number, hd: number) {
  const hb = seat(t, { placeId: '', name: '', x: p.x, z: p.z, y: 0, yTop: 0, floor: 0, hw, hd, height: 1, rot: p.yaw, roof: 0, annex: 2, label: 'statue' });
  t.blds.push(hb);
  const k = Math.floor(p.x / 64) + Math.floor(p.z / 64) * 8192;
  t.bldIndex.set(k, [...(t.bldIndex.get(k) ?? []), hb]);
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
function rope(t: Terrain, q: { kind: Rope['kind']; gap: number; h: number; every: number; speed: number }, line: XZ[]): Rope {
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
  return { kind: q.kind, gap: q.gap, posts, every: q.every, speed: q.speed };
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
