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

/** 広場のふち（外 0 〜 中 1）。道の帯はここで地面の下へもぐる */
export const plazaIn = (t: Terrain, x: number, z: number) => (t.marks ? t.marks.plazas.reduce((m, q) => Math.max(m, smoothstep(q.r * 0.97, q.r * 0.83, Math.hypot(q.x - x, q.z - z))), 0) : 0);
/** 舗装の広場の中か（道の帯・道ばたの草を描かない） */
export const onPlaza = (t: Terrain, x: number, z: number) => !!t.marks && t.marks.plazas.some((q) => Math.hypot(q.x - x, q.z - z) < q.r * 0.82);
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
  plazas: (XZ & { r: number; kind: 'slab' | 'asphalt' })[];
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
  /** 板に名前を書いた標識。h は板のまん中の高さ（地面・床から）、post は柱つき（自立）、w・th は板の大きさ */
  boards: (XZ & { yaw: number; y: number | null; h: number; w: number; th: number; post: boolean; text: string; sub?: string })[];
  /** 大倉のターミナル：転回場の島、停まっているバス、停留所の柱、登山届のポスト */
  terminal: { island: XZ & { r: number }; bus: XZ & { yaw: number }; stop: XZ; box: XZ & { yaw: number } } | null;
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
  plazas?: { at: LL; r: number; kind: 'slab' | 'asphalt' }[];
  /** 山頂の草地の、土の出る割合（推定） */
  worn?: { peak: string; r: number; k: number; red?: boolean }[];
  /** 地図の荒地の記号を広げすぎた所を林に戻す：at から r m。open m の内側だけ草地のまま。pine は針葉樹（マツなど）の割合（推定） */
  woods?: { at: LL; r: number; open: number; pine: number }[];
  /** 山頂の裸地：at から r m を草地・土にする */
  bare?: { at: LL; r: number }[];
  /** 山頂の埋まった石の数、ふちのロープ柵の半径、大きな標識（どれも推定） */
  top?: { peak: string; stones: number; rope: number; sign: string }[];
  /** 建物に付ける名札（書くのは用途だけ） */
  names?: { at: LL; text: string }[];
  terminal?: { island: LL; r: number; stop: LL; box: LL };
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
    // 鍋割山：開けているのは山頂の広場だけで、手前の尾根は広葉樹とマツの林（地図の荒地の記号は 900 m 先まで広がっていた）
    woods: [{ at: [35.44385, 139.14153], r: 900, open: 42, pine: 0.22 }],
    bare: [{ at: [35.45407, 139.16332], r: 34 }],
    top: [{ peak: '塔ノ岳', stones: 150, rope: 27, sign: '塔ノ岳' }],
    worn: [{ peak: '塔ノ岳', r: 44, k: 1.5, red: true }, { peak: '鍋割山', r: 38, k: 0.5 }, { peak: '丹沢山', r: 24, k: 0.6 }],
    seats: [
      { at: [35.45407, 139.16332], r: 26, tables: 3, benches: 6 },
      { at: [35.44385, 139.14153], r: 26, tables: 4, benches: 6 },
      { at: [35.47436, 139.16269], r: 18, tables: 3, benches: 2 },
      { at: [35.44571, 139.16246], r: 22, tables: 3, benches: 4 },
    ],
    // 塔ノ岳の山頂の、階段状の木のベンチ。段の数・幅は推定。向きは、道にかからず緩く下る側を地形から選ぶ
    tiers: [{ peak: '塔ノ岳', w: 13, n: 6, d: 1.3 }],
// 大倉：バスの転回場は、地図の輪になった道（半径 16 m ほど）。建物は地理院の外形、使い方は OpenStreetMap の停留所・トイレ・食堂の点から
    plazas: [{ at: [35.40463, 139.16885], r: 25, kind: 'asphalt' }],
    terminal: { island: [35.40462, 139.16884], r: 6, stop: [35.40469, 139.16909], box: [35.4048, 139.16901] },
    names: [
      { at: [35.40488, 139.16911], text: 'バス待合所' }, // 屋根だけの建物（無壁舎）
      { at: [35.40488, 139.16875], text: 'レストハウス' },
      { at: [35.40489, 139.16895], text: 'トイレ' }, // トイレの点にいちばん近い建物（推定）
      { at: [35.40492, 139.16943], text: 'ビジターセンター' }, // 公園の入口側の大きな建物（どちらの棟かは推定）
    ],
    styles: [
      { at: [35.40488, 139.16875], kind: 'lodge', h: 4.2 },
      { at: [35.40489, 139.16895], kind: 'lodge', h: 3 },
      { at: [35.40492, 139.16943], kind: 'lodge', h: 5 },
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

/** 植生の直し（地面の種類を決める前に）。元の配列は残し、写しを変える */
export function fixVeg(t: Terrain) {
  const def = DEFS[t.region.id], xz = toXZ(t), { cell, nx, nz } = t;
  if (def?.woods) t.veg = t.veg.slice();
  for (const q of def?.woods ?? []) {
    const c = xz(q.at);
    for (let iz = Math.max(0, Math.floor((c.z - q.r) / cell)); iz <= Math.min(nz - 1, (c.z + q.r) / cell); iz++) for (let ix = Math.max(0, Math.floor((c.x - q.r) / cell)); ix <= Math.min(nx - 1, (c.x + q.r) / cell); ix++) {
      const d = Math.hypot(ix * cell - c.x, iz * cell - c.z), i = iz * nx + ix;
      if (d > q.r || d < q.open || t.veg[i] !== V.WASTE) continue;
      // マツは 40 m ほどのかたまりで混じる
      t.veg[i] = hash(Math.floor(ix / 3), Math.floor(iz / 3), 41) * 0.7 + hash(ix, iz, 42) * 0.3 < q.pine ? V.CONIFER : V.BROAD;
    }
  }
}
/** 山頂の裸地（地面の種類を決めたあとに） */
export function bareTops(t: Terrain) {
  const xz = toXZ(t), { cell, nx } = t;
  for (const q of DEFS[t.region.id]?.bare ?? []) {
    const c = xz(q.at), n = Math.ceil(q.r / cell), cx = Math.round(c.x / cell), cz = Math.round(c.z / cell);
    for (let iz = cz - n; iz <= cz + n; iz++) for (let ix = cx - n; ix <= cx + n; ix++) if (Math.hypot(ix * cell - c.x, iz * cell - c.z) < q.r) t.ground[iz * nx + ix] = S.MEADOW;
  }
}

export function addLandmarks(t: Terrain) {
  const def = DEFS[t.region.id];
  if (!def) return;
  const xz = toXZ(t);
  const M: Marks = { rails: [], ropes: [], plazas: [], worn: [], tables: [], benches: [], tiers: [], fences: [], ropeFences: [], boards: [], terminal: null, statue: null, crops: [], noTree: new Set() };
  t.marks = M;
  const peak = (n: string) => t.places.find((p) => p.name === n && p.kind === 'peak');
  const inBox = (x: number, z: number, m: number) => t.huts.some((hb) => insideHut(hb, x, z, m)) || bldsNear(t, x, z, m).some((hb) => insideHut(hb, x, z, m));
  const slopeAt = (x: number, z: number) => Math.hypot(heightBase(t, x + 4, z) - heightBase(t, x - 4, z), heightBase(t, x, z + 4) - heightBase(t, x, z - 4)) / 8;

  for (const q of def.rails ?? []) M.rails.push(rail(t, q.pts.map(xz), q.tunnels.map(([a, b]) => [xz(a), xz(b)])));
  for (const q of def.ropes ?? []) M.ropes.push(rope(t, q, q.posts.map(xz)));
  for (const q of def.plazas ?? []) M.plazas.push({ ...xz(q.at), r: q.r, kind: q.kind });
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
    t.blds.push(seat(t, { placeId: '', name: '', x: bx, z: bz, y: 0, yTop: 0, floor: 0, hw: 1.1, hd: 1.7, height: 1, rot: Math.PI / 2, roof: 0, annex: 2, label: 'statue' }));
    const k = Math.floor(bx / 64) + Math.floor(bz / 64) * 8192;
    t.bldIndex.set(k, [...(t.bldIndex.get(k) ?? []), t.blds[t.blds.length - 1]]);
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
    const N = Math.round((2 * Math.PI * q.rope) / 2.5);
    for (let k = 0; k <= N; k++) {
      const a = (k / N) * Math.PI * 2, rr = q.rope + 3 * Math.sin(a * 2 + 1) + 1.5 * Math.sin(a * 5), x = p.x + Math.sin(a) * rr, z = p.z + Math.cos(a) * rr;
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
    if (best) M.boards.push({ ...best, yaw: 0, y: null, h: 1.75, w: 2.3, th: 0.62, post: true, text: q.sign, sub: `${altOf(p)} m` });
  }
  if (def.terminal) {
    const q = def.terminal, island = { ...xz(q.island), r: q.r }, stop = xz(q.stop), box = xz(q.box);
    // バスは停留所の前、転回場の内側に、輪に沿って停める（位置・大きさは推定）
    const a = Math.atan2(stop.x - island.x, stop.z - island.z), rr = 11.5;
    M.terminal = { island, stop, box: { ...box, yaw: Math.atan2(island.x - box.x, island.z - box.z) }, bus: { x: island.x + Math.sin(a + 0.95) * rr, z: island.z + Math.cos(a + 0.95) * rr, yaw: a + 0.95 + Math.PI / 2 } };
    M.boards.push({ x: box.x, z: box.z, yaw: M.terminal.box.yaw, y: null, h: 1.75, w: 0.9, th: 0.24, post: false, text: '登山届' });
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
  for (const q of M.plazas) clear(q.x, q.z, q.r);
  for (const q of def.clear ?? []) {
    const a = xz(q.a), b = xz(q.b), n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 8) || 1;
    for (let k = 0; k <= n; k++) clear(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, q.r);
  }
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
  const raw = pts.map((p) => p.y);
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
