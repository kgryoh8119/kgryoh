// 実在の地形：国土地理院の標高（15 m 間隔）・登山道・岩場・植生・地点から、ゲームの地形を組み立てる。
// 座標は x が西→東、z が北→南（m）。高さは 15 m の格子を三次補間し、細かな凹凸（岩のでこぼこ）を重ねる
import { prepareHutSites, siteHeight, siteKey, siteRough, type BlockInfo, type HutGround, type SiteBox } from './hutplace.ts';
import { applyFeatures, type Bench, type Bridge, type Helipad, type TrailFeat } from './features.ts';
import { clamp, lerp, smoothstep, makeNoise2, type Noise2 } from './noise.ts';
import { fieldSnow, goneOn, peakSnow, snowOn, trailMelt } from './snowdate.ts';
import { mulberry32, range } from './rng.ts';
import type { CoreData, CoreJson, RawPlace, LineKind } from './data.ts';
import { dayOfYear, withDate, withFall, type Fall, type OnDate, type SeasonDef, type SeasonId } from './season.ts';
import { regionById, seasonOf, type RegionDef } from './regions.ts';
import { SUGO, sugoCell } from './sugoroku.ts';
import { graniteAt, granitePillars, graniteRidge, jonenBoulders, rockBlocks } from './granite.ts';
import { KAMI_BLDS } from './kamiblds.ts';
import { HEAD_BLDS } from './headblds.ts';
import { practiceOf } from './practice.ts';
import { peakDef } from './mountains.ts';
import { addPracticePlaces, practiceLinks } from './regionplaces.ts';
import { hutInfo, type HutInfo } from './huts.ts';
import { addBuildings, fujiBuildings, ownBuildings, bldsNear, pruneBuildings, realHut, routeBuildings } from './buildings.ts';
import { applyBands, lowWood } from './coverbands.ts';
import { addHeadHuts, addLandmarks, applyCover, fitPeaks, styleBuildings, type Marks } from './landmarks.ts';
import { levelPads, sculptSpires, type SpireInfo } from './spire.ts';
import { fineDelta, type FineDem } from './finedem.ts';
import { buildRidge } from './ridge.ts';
import { buildRouteGround, cutRisers, pinnedLine, routeLines } from './routeground.ts';
import { buildYari, patchHeight, patchWeight, topDist, type Patch, type Yari } from './yari.ts';
import { placeTentSites } from './tents.ts';
import { YOK, makeYokoo, warpPath, yokHeight, yokPath, yokShore, yokWalkY, type Yokoo } from './yokoo.ts';
import { tasHeight, tasPath, tasRoad, tasShore, tasWalkY } from './tashiro.ts';
import { azusaCell, azusaIn, azusaShore } from './azusa.ts';
import type { Way } from './ways.ts';
import { waterOf, type Water } from './water.ts';
import { makePonds, pondDist, pondHeight, pondSeason, pondShore, type PondSet } from './ponds.ts';
import { akaBanks, akaWood, kooriUp } from './akawood.ts';
import { dryBanks, fixStreamFlags, fixStreams, narrowStreams, softCuts } from './streamfix.ts';
import { makeSpans, spanHeight, spanLifted, spanPath, spanRivers, spanRough, spanWalkY, spanXZ, type Span } from './spans.ts';
import { SHI, makeShinmura, shiHeight, shiNear, shiShore, shiWalkY, shiWarp, type Shinmura } from './shinmura.ts';
import { KAMI_OWN, vcLevels, vcWalkY, type VcLevels } from './kamiterm.ts';
import { OKU, OKU_BLDS, okuDist, okuHeight, okuShore, okuWalkY } from './okumiya.ts';
import { MYO, makeMyojin, myoHeight, myoShore, myoWalkY, myoWarp, type Myojin } from './myojin.ts';
import { TAISHO, inMarsh, inTaishoFan, inTaishoWood, taishoEdge, taishoHeight, taishoShore } from './taisho.ts';
import { fujiPath } from './fujihuts.ts';
import { TAISHO_BLDS } from './taishoblds.ts';
import { PEAK_AT } from './summits.ts';
import { NOT_FALL, fallRivers } from './falls.ts';
import { RISERS, STEPS, stepHeight } from './alpsgear.ts';
import { ICHI_LOTS, ICHI_SPOTS, ichiHeight, ichiRills, makeIchi, type Ichi, KARASU, karasuDist } from './ichi.ts';
import { KAPPA, kappaHeight, kappaShore, kappaWalkY, kappaWarp, makeKappa, type Kappa } from './kappabashi.ts';

/** 地物の印（core.bin の flags） */
export const F = { ROCK: 1, CLIFF: 2, EARTH: 4, WATER: 8, SNOWFIELD: 16, GRAVEL: 32 } as const;
/** 植生（地図記号から） */
export const V = { NONE: 0, CONIFER: 1, BROAD: 2, HAIMATSU: 3, WASTE: 4, SASA: 5 } as const;

// 地表の種類（enum は使わず定数で持つ）
export const S = { FOREST: 0, MEADOW: 1, HAIMATSU: 2, SCREE: 3, ROCK: 4, SNOW: 5, TRAIL: 6, CHAIN: 7, ROAD: 8, WATER: 9 } as const;
export type SurfaceId = (typeof S)[keyof typeof S];

export interface SurfaceInfo {
  name: string;
  /** 歩く速さの倍率 */
  speed: number;
  /** Pandolf 式の地表係数（大きいほど疲れる） */
  eta: number;
  /** 足を滑らせる基礎の危険度（1 秒あたり、斜度 25° のとき） */
  slip: number;
  /** 滑落中の摩擦係数 */
  mu: number;
  /** 手で岩角をつかめるか（滑落停止の窓の倍率） */
  grab: number;
}

export const SURFACES: Record<SurfaceId, SurfaceInfo> = {
  [S.FOREST]: { name: '樹林帯', speed: 0.55, eta: 1.8, slip: 0.00004, mu: 0.75, grab: 1.0 },
  [S.MEADOW]: { name: '草地・砂礫', speed: 0.8, eta: 1.3, slip: 0.00008, mu: 0.6, grab: 0.7 },
  [S.HAIMATSU]: { name: 'ハイマツ帯', speed: 0.4, eta: 2.2, slip: 0.00006, mu: 0.9, grab: 1.2 },
  [S.SCREE]: { name: 'ガレ場', speed: 0.6, eta: 1.8, slip: 0.0004, mu: 0.5, grab: 0.8 },
  [S.ROCK]: { name: '岩場', speed: 0.5, eta: 1.9, slip: 0.0005, mu: 0.42, grab: 1.0 },
  [S.SNOW]: { name: '雪', speed: 0.75, eta: 1.6, slip: 0.0009, mu: 0.12, grab: 0.35 },
  [S.TRAIL]: { name: '登山道', speed: 1.0, eta: 1.45, slip: 0.00004, mu: 0.55, grab: 0.8 },
  [S.CHAIN]: { name: '鎖場・ハシゴ', speed: 0.7, eta: 1.9, slip: 0.0004, mu: 0.42, grab: 1.4 },
  [S.ROAD]: { name: '林道・遊歩道', speed: 1.08, eta: 1.0, slip: 0.00002, mu: 0.6, grab: 0.6 },
  [S.WATER]: { name: '沢・池', speed: 0.25, eta: 2.6, slip: 0.002, mu: 0.3, grab: 0.3 },
};

export interface TrailPt {
  x: number;
  z: number;
  y: number;
  /** 起点からの距離（m） */
  s: number;
  /** 進む向きの勾配（tan、登りが正） */
  grade: number;
  chain: boolean;
  /** 鎖のない岩場（槍の穂先の、ペンキの印をたどって手足で登る区間）。chain も立つ */
  rock?: boolean;
  /** 砂走り（富士山の、深い砂れきの下り） */
  sand?: boolean;
  /** ハシゴ・木の階段・木道・ロープの柵（features.ts） */
  feat?: TrailFeat;
}

export interface Trail {
  id: string;
  kind: Exclude<LineKind, 'river'>;
  name: string;
  pts: TrailPt[];
  /** 一方通行（点の番号が増える向きだけ。槍の穂先の登り専用・下り専用） */
  oneway?: boolean;
  length: number;
  /** 経路網での最初の点の番号 */
  node0: number;
}

export type PlaceKind =
  | 'hut' | 'shelter' | 'iwagoya' | 'peak' | 'col' | 'trailhead' | 'area' | 'pond' | 'fall' | 'bridge' | 'landmark' | 'rock' | 'ridge' | 'tentsite';

export interface Place {
  id: string;
  name: string;
  kind: PlaceKind;
  kana: string;
  x: number;
  z: number;
  y: number;
  /** 公表されている標高（m）。画面に出す高さ。ないときは地形の高さ（altOf） */
  alt?: number;
  /** 山小屋の設備 */
  hut?: HutInfo;
  /** テント場（小屋の名前） */
  tentOf?: string;
  /** 着いたと見る距離（m。書かなければ 32） */
  reach?: number;
  /** 下山口の説明（データの範囲の端に置いた登山口・ロープウェイの駅） */
  headNote?: string;
  /** 山頂：登山道でいちばん近い点（ここに立てば登頂） */
  top?: { x: number; z: number; y: number };
  /** 山頂が 2 つある山：どれに立っても登頂。はじめの点（top と同じ）に標識があり、目的地にしたときはそこへ行く */
  tops?: { x: number; z: number; y: number }[];
}

/** 落石から身を守れる大岩（岩陰） */
export interface Shelter {
  x: number;
  z: number;
  y: number;
  r: number;
  /** 燕岳の花こう岩の岩（形は render/tors.ts） */
  tor?: { h: number; seed: number; /** 決まった岩の群れの番号（granite.ts の ROCKS） */ set?: number };
}

/** 山小屋の建物（向きのある箱）。当たり判定と描画 */
export interface HutBox {
  placeId: string;
  name: string;
  x: number;
  z: number;
  /** 低い側の地面（四隅のいちばん低い所。石垣の下の端） */
  y: number;
  /** 高い側の地面（四隅のいちばん高い所） */
  yTop: number;
  /**
   * 床の高さ。建物は水平に保ち、床の中のいちばん高い地面より上に置く（斜面に埋まらない）。
   * 低い側は石垣で受ける。大きな小屋は本館の部分（hutParts の main）の床
   */
  floor: number;
  /** 大きな小屋の一段低い別棟の部分（hutParts の wing）の床 */
  floorB?: number;
  hw: number;
  hd: number;
  height: number;
  /** 向き（ラジアン。箱の長辺が sin/cos の向き） */
  rot: number;
  roof: number;
  /** 壁の色の番号（河童橋の両岸の建物） */
  tone?: number;
  /** 本館のほかの棟（1：別棟、2：小さな物置・トイレ）。看板・道標・デッキは付けない */
  annex?: 1 | 2;
  /** 冬はない物（上高地のバス。道路が閉まる 11 月なかば〜4 月なかばは来ない） */
  summer?: boolean;
  /** 小屋が前に出す物（机・長いす・のぼり）：その小屋の名前。閉まっている日と、机は雪の季節にない（hutopen.ts） */
  out?: { hut: string; snow: boolean };
  /** 専用の形で描く建物の名前（render/okumiya.ts・render/kamiterm.ts） */
  own?: string;
  /** 実物の外形から置いた棟（hutsites.ts の表）。形は render/hutblock.ts で描く */
  block?: BlockInfo;
  /** 小屋以外の建物（上高地バスターミナルのまわりの施設など）の種類。表示はしない（確かめる・テスト用） */
  label?: string;
}

export interface Crater {
  x: number;
  z: number;
  r: number;
  depth: number;
}

/** 経路網（登山道の点をつないだもの） */
export interface Graph {
  n: number;
  x: Float32Array;
  z: Float32Array;
  y: Float32Array;
  trail: Uint16Array;
  pt: Uint32Array;
  /** 分かれ道のつながり（点の番号 → つながる点） */
  links: Map<number, number[]>;
}

export interface Terrain {
  /** 山域（regions.ts） */
  region: RegionDef;
  meta: Omit<CoreJson, 'lines' | 'places' | 'blds'>;
  nx: number;
  nz: number;
  cell: number;
  width: number;
  depth: number;
  /** 高さ（m） */
  h: Float32Array;
  flags: Uint8Array;
  /** 地図のままの水面の印（梓川の谷で、小さな橋をかける沢の幅を測る）。北アルプスだけ */
  creeks: Uint8Array | null;
  veg: Uint8Array;
  /** 雪を除いた自然の地表 */
  ground: Uint8Array;
  /** 積雪の深さ（m）。季節で変わる */
  snow: Float32Array;
  /** 風の当たりやすさ 0〜255 */
  exposure: Uint8Array;
  /** 携帯電話の電波 0〜255 */
  signal: Uint8Array;
  /** 細かな凹凸の大きさ（cm） */
  rough: Uint8Array;
  /** 登山道からの距離（m、格子の値） */
  trailDist: Float32Array;
  trails: Trail[];
  trailIndex: Map<number, [number, number][]>;
  graph: Graph;
  rivers: [number, number][][];
  /** 登山道が川を渡る所の橋・飛び石 */
  bridges: Bridge[];
  /** いま細かく描いている鎖の支柱の頭（描画が入れる。エビの尻尾用） */
  chainPosts?: [number, number, number][];
  /** 道ばたのベンチ（合戦尾根） */
  benches: Bench[];
  /** 小屋のヘリポート */
  helipads: Helipad[];
  /** 彫り直した岩峰（槍ヶ岳の穂先） */
  spires: SpireInfo[];
  /** 槍ヶ岳の穂先の細かい格子（0.75 m）。この中の高さは 15 m 格子より優先する */
  patch: Patch | null;
  /** 槍ヶ岳の穂先のルート・山頂の形（yari.ts） */
  yari: Yari | null;
  /** 岩稜（大キレット〜西穂独標・前穂）の細かい地形 */
  ridge: FineDem | null;
  /** 調べたルートの道ぞいの、細かい標高との差（routeground.ts）。先のルートから順に足す */
  way: FineDem[];
  /** 小屋の敷地の細かい地形と整地 */
  sites: HutGround | null;
  /** 河童橋とそのまわり（北アルプスだけ） */
  kappa: Kappa | null;
  /** 上高地ビジターセンターの縁側・石段の高さ */
  vc: VcLevels | null;
  /** 明神橋とそのまわり（北アルプスだけ） */
  myojin: Myojin | null;
  /** 横尾大橋とそのまわり（北アルプスだけ） */
  yokoo: Yokoo | null;
  /** 新村橋（架け替え前の吊り橋）とそのまわり（北アルプスだけ） */
  shin: Shinmura | null;
  /** 一ノ沢登山口の広場・駐車場・堰堤（北アルプスだけ） */
  ichi: Ichi | null;
  /** 形を調べた短い橋（spans.ts） */
  spans: Span[];
  /** 岸の線を決めた山の池（ponds.ts。北アルプスだけ） */
  ponds: PondSet | null;
  /** 池の氷と沢の水の量（water.ts。日付と雨で変わる） */
  water: Water;
  /** 登山道の区間ごとの形：丸太の階段・木道・岩の急登など（ways.ts） */
  ways: Way[];
  places: Place[];
  shelters: Shelter[];
  shelterIndex: Map<number, number[]>;
  huts: HutBox[];
  /** 町・駅・茶屋などの建物（練習の山だけ。地理院の建物の外形。buildings.ts） */
  blds: HutBox[];
  bldIndex: Map<number, HutBox[]>;
  /** 植生の上書きの種類（低木・植林など。landmarks.ts の applyCover と coverbands.ts の COVER）。ないときは null */
  shrub: Uint8Array | null;
  /** 山ごとの目印：広場・ベンチ・ケーブルカー・像など（練習の山だけ。landmarks.ts） */
  marks: Marks | null;
  /** 登山口の小さな建物に付ける名札 */
  headNames?: { x: number; z: number; text: string }[];
  craters: Crater[];
  season: SeasonDef;
  noiseA: Noise2;
  noiseB: Noise2;
  /** 地形を変えた回数（描画の更新用） */
  rev: number;
  /** 雪・水・花を合わせた日（1 月 1 日から数えた日。冬をまたぐと 365 を超える） */
  doy?: number;
}

const BUCKET = 16;
const bucketKey = (bx: number, bz: number) => bx + bz * 8192;

// ---------------------------------------------------------------- 組み立て

export function buildTerrain(core: CoreData, seasonId: SeasonId = 'summer'): Terrain {
  const region = regionById(core.json.region), alps = region.id === 'alps';
  const J = { ...core.json, lines: routeLines(core.json.lines, region.id) };
  const { nx, nz, cell } = J;
  const N = nx * nz;
  const h = new Float32Array(N);
  for (let i = 0; i < N; i++) h[i] = core.h10[i] / 10;
  // 槍ヶ岳の穂先：格子でならされた頂上を、実際の急な岩の三角錐に
  // （槍ヶ岳・北アルプスの小屋の名前で働くので、ほかの山域では通さない）
  const spires = alps ? sculptSpires(h, nx, nz, cell, J.places, J.lines.path) : [];
  if (alps) levelPads(h, nx, nz, cell, J.places);
  const { lines: _l, places: _p, blds, ...meta } = J;
  if (!alps) fitPeaks(h, J);
  const t: Terrain = {
    region, meta, nx, nz, cell, width: (nx - 1) * cell, depth: (nz - 1) * cell,
    h, flags: core.flags, creeks: null, veg: core.veg,
    ground: new Uint8Array(N), snow: new Float32Array(N), exposure: new Uint8Array(N), signal: new Uint8Array(N), rough: new Uint8Array(N),
    trailDist: new Float32Array(N),
    trails: [], trailIndex: new Map(),
    graph: { n: 0, x: new Float32Array(0), z: new Float32Array(0), y: new Float32Array(0), trail: new Uint16Array(0), pt: new Uint32Array(0), links: new Map() },
    rivers: J.lines.river,
    water: waterOf(region.id, 200), bridges: [], benches: [], helipads: [], spires, patch: null, yari: null, ridge: null, way: [], sites: null, kappa: null, vc: null, myojin: null, yokoo: null, shin: null, ichi: null, spans: [], ponds: null, ways: [],
    places: [], shelters: [], shelterIndex: new Map(), huts: [], blds: [], bldIndex: new Map(), marks: null, shrub: null, craters: [],
    season: seasonOf(region, seasonId),
    noiseA: makeNoise2(31), noiseB: makeNoise2(77),
    rev: 0,
  };
  // 岩稜：細かい標高を入れ、地図の道を稜線・岩棚へ寄せる
  const rg = buildRidge(region.id, h, nx, nz, cell, (x, z) => heightBase(t, x, z), J.lines.path, J.places, pinnedLine);
  // 線を寄せたあとも、ハシゴの両端が道の点になるように入れ直す
  if (rg && alps) cutRisers(rg.paths);
  const PL = rg?.places ?? J.places, PATH = alps ? (rg?.paths ?? J.lines.path).map((l) => warpPath(yokPath(tasPath(l)), shiNear, shiWarp)) : region.id === 'fuji' ? J.lines.path.map((l) => fujiPath(l as [number, number][])) : rg?.paths ?? J.lines.path;
  t.ridge = rg?.ridge ?? null;
  // 2 つのルートの道ぞい：地面を 1 m 標高（3 m 間隔）に
  const refitWay = buildRouteGround(h, nx, nz, cell, (x, z) => heightBase(t, x, z), region.id, t.way);
  // 小屋の敷地：実物の棟の位置に床を決め、まわりを細かい標高と整地で合わせる。15 m 格子の点もその高さにする（遠景用）
  const sites = prepareHutSites(J, t.width, t.depth, PL, region.id === 'fuji' ? [...PATH, ...J.lines.track] : region.id === 'takao' ? [...PATH, ...J.lines.track, ...J.lines.road, ...practiceLinks(t)] : region.id === 'tanzawa' ? [...PATH, ...practiceLinks(t)] : region.id === 'tanigawa' ? [...PATH, ...J.lines.track, ...J.lines.road] : PATH, (x, z) => heightBase(t, x, z), region.id);
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) h[iz * nx + ix] = siteHeight(sites, ix * cell, iz * cell, h[iz * nx + ix]);
  refitWay();
  t.sites = sites;
  // 池・川のほとりの建物：外形にかかる升の頂点は水面から外す（建物は測量の位置。水面は 15 m 格子で、岸より広く出ている）
  t.creeks = alps ? t.flags : null;
  t.flags = t.flags.slice();
  // 梓川：地図の水面は、幅が数 m の沢まで 15 m の升いっぱいに塗ってしまう。上高地〜横尾は、測量と空中写真から読んだ水面と川原に付け直す（細い沢は線で描く）
  if (alps) for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    if (!azusaIn(ix * cell, iz * cell)) continue;
    const k = iz * nx + ix, c = azusaCell(ix * cell, iz * cell);
    t.flags[k] = (t.flags[k] & ~(F.WATER | F.GRAVEL)) | (c === 2 ? F.WATER : c ? F.GRAVEL : 0);
  }
  // 岳沢の登山口：沢は橋の下を流れる（空中写真では、道の始まりは林の中）。升の水が道の上まで広がるのを外す
  if (alps) for (const [x, z] of [[6825, 18630], [6840, 18630], [6825, 18645], [6840, 18645]]) t.flags[(z / cell) * nx + x / cell] &= ~F.WATER;
  if (alps) fixStreamFlags(t.flags, nx, cell);
  // 三股：烏川の升の水を消し、谷の底の近くだけ川原にする。水は線で描く
  if (alps) for (let iz = Math.ceil(13260 / cell); iz * cell < 13400; iz++) for (let ix = Math.ceil(17360 / cell); ix * cell < 17605; ix++) {
    const k = iz * nx + ix;
    if (t.flags[k] & F.WATER) t.flags[k] = (t.flags[k] & ~(F.WATER | F.GRAVEL)) | (karasuDist(ix * cell, iz * cell) < 9 ? F.GRAVEL : 0);
  }
  let J2 = J.lines;
  for (const b of [...sites.boxes.values()].flat()) {
    const cs = Math.cos(b.rot), sn = Math.sin(b.rot);
    for (let i = 0; i <= 16; i++) for (let j = 0; j <= 16; j++) {
      const u = (i / 8 - 1) * (b.hw + 1), v = (j / 8 - 1) * (b.hd + 1);
      const k = Math.floor(clamp((b.z - u * sn + v * cs) / cell, 0, nz - 1.001)) * nx + Math.floor(clamp((b.x + u * cs + v * sn) / cell, 0, nx - 1.001));
      for (const q of [k, k + 1, k + nx, k + nx + 1]) t.flags[q] &= ~F.WATER;
    }
  }
  // 河童橋のまわり：川の岸の線を写真に合わせて細くし、河原と土手の高さを付ける
  if (alps) {
    t.kappa = makeKappa((x, z) => heightBase(t, x, z));
    t.myojin = makeMyojin((x, z) => heightBase(t, x, z));
    t.yokoo = makeYokoo();
    t.shin = makeShinmura();
    const by = (x: number, z: number) => heightBase(t, x, z);
    t.rivers = [...t.rivers, KARASU, ...ichiRills(([lat, lon]) => { const [x, z] = fromLonLat(t, lon, lat); return { x, z }; }, by, t.rivers)];
    t.ichi = makeIchi(by);
    for (let iz = 0; iz < nz; iz++) {
      if (Math.abs(iz * cell - KAPPA.z) > 110 && Math.abs(iz * cell - MYO.z) > 120 && Math.abs(iz * cell - YOK.z) > 150 && Math.abs(iz * cell - SHI.z) > 150) continue;
      for (let ix = 0; ix < nx; ix++) {
        const k = iz * nx + ix, s = kappaShore(ix * cell, iz * cell) ?? myoShore(ix * cell, iz * cell) ?? yokShore(ix * cell, iz * cell) ?? shiShore(ix * cell, iz * cell);
        if (!s || s.k < 0.5) continue;
        t.flags[k] &= ~(F.WATER | F.GRAVEL);
        if (s.water > 0.5) t.flags[k] |= F.WATER; else if (s.gravel + s.bank > 0.5) t.flags[k] |= F.GRAVEL;
      }
    }
    const mv = (L: [number, number][][]) => L.map((l) => l.map(([x, z]) => myoWarp(...kappaWarp(x, z))));
    J2 = { ...J.lines, road: mv(J.lines.road).map(tasRoad), track: mv(J.lines.track) };
  }
  // 大正池・田代池：地図の岸の線で水面の印を付け直し、湖底の高さを 15 m 格子にも入れる（遠くから見たときに、地面が水面より上に出ないように）
  if (alps) for (let iz = Math.ceil(TAISHO.z0 / cell); iz * cell < TAISHO.z1; iz++) for (let ix = Math.ceil(TAISHO.x0 / cell); ix * cell < TAISHO.x1; ix++) {
    const k = iz * nx + ix, x = ix * cell, z = iz * cell, s = taishoShore(x, z);
    h[k] = taishoHeight(x, z, h[k]);
    if (taishoEdge(x, z) < 0.5) continue;
    t.flags[k] &= ~(F.WATER | F.GRAVEL);
    if (s && s.water > 0.5) t.flags[k] |= F.WATER; else if (s && s.gravel > 0.5) t.flags[k] |= F.GRAVEL;
  }
  // 明神池：同じように、岸の線で水面の印を付け直し、底の高さを入れる
  if (alps) for (let iz = Math.ceil(OKU.z0 / cell); iz * cell < OKU.z1; iz++) for (let ix = Math.ceil(OKU.x0 / cell); ix * cell < OKU.x1; ix++) {
    const k = iz * nx + ix, d = okuDist(ix * cell, iz * cell);
    h[k] = okuHeight(ix * cell, iz * cell, h[k]);
    t.flags[k] &= ~(F.WATER | F.GRAVEL);
    if (d < -7) t.flags[k] |= F.WATER; // 岸に近い升は水にしない（岸の道まで水の中の扱いになる）。細かい岸の線は okuDist で見る
  }
  // 山の池：地図の水の印（15 m の升）を消して、岸の線で付け直す
  t.ponds = makePonds(region.id, { ...meta, width: t.width, depth: t.depth });
  for (const p of t.ponds?.list ?? []) for (let iz = Math.ceil((p.z0 - cell) / cell); iz * cell < p.z1 + cell; iz++) for (let ix = Math.ceil((p.x0 - cell) / cell); ix * cell < p.x1 + cell; ix++) {
    const k = iz * nx + ix, x = ix * cell, z = iz * cell, d = Math.min(...t.ponds!.list.map((q) => pondDist(q, x, z)));
    h[k] = pondHeight(t.ponds, x, z, h[k]);
    t.flags[k] &= ~(F.WATER | F.GRAVEL);
    if (d < -5) t.flags[k] |= F.WATER;
  }
  for (const k of rg?.cliffs ?? []) t.flags[k] |= F.CLIFF;
  if (!alps) dryBanks(t.flags, h, nx, nz, cell, t.rivers, (x, z) => heightBase(t, x, z), () => false);
  if (region.id === 'takao' || region.id === 'akadake') softCuts(t.flags, t.veg);
  if (region.id === 'akadake') akaBanks(t);
  classifyGround(t);
  if (region.id === 'takao' || region.id === 'akadake') narrowStreams(t.ground, t.veg, nx, nz); // 地図の絵（mapimage・papermap・mapread）は、印（flags）の方で水にする
  if (!alps) applyCover(t);
  if (region.id === 'akadake') akaWood(t);
  applyBands(t);
  computeExposure(t);
  // 槍ヶ岳の穂先：細かい格子と、登り専用・下り専用のルート（地図の道は分岐までにする）
  const ya = !alps ? null : buildYari(spires, (x, z) => heightBase(t, x, z), PATH, t.noiseA, t.noiseB);
  if (ya) { t.patch = ya.patch; t.yari = ya.yari; }
  // 調べた短い橋：両岸のたもとと沢の底、道と沢の線
  t.spans = makeSpans(region.id, meta, (x, z) => heightBase(t, x, z));
  t.rivers = fallRivers(t, spanRivers(t.spans, alps ? fixStreams(t.rivers) : t.rivers, meta));
  if (alps) dryBanks(t.flags, t.h, nx, nz, cell, t.rivers, (x, z) => heightBase(t, x, z), azusaIn);
  const over = (L: [number, number][]) => spanPath(t.spans, L);
  const roadOver = J2.road.map((L) => spanPath(t.spans.filter((q) => q.style === 'conc'), L));
  buildTrails(t, ya ? { ...J2, path: ya.paths.map(over), road: roadOver } : alps ? { ...J2, path: PATH.map(over), road: roadOver } : { ...J.lines, path: [...PATH, ...practiceLinks(t)].map(over), road: J.lines.road.map(over), track: J.lines.track.map(over) });
  computeTrailDist(t);
  computeRough(t);
  if (alps) buildPlaces(t, PL);
  else { addPracticePlaces(t, J.places); nameTrails(t); }
  if (blds) { addBuildings(t, blds); styleBuildings(t); }
  placeHuts(t);
  // 上高地〜明神〜徳沢の建物（外観だけ。小屋と重なる棟は小屋の方を残す）
  // 新穂高温泉・中房温泉・一ノ沢・三股・西穂高口の建物も同じ
  if (alps) { addBuildings(t, KAMI_BLDS); addBuildings(t, TAISHO_BLDS); addBuildings(t, HEAD_BLDS); addHeadHuts(t); styleBuildings(t); ownBuildings(t, [...OKU_BLDS, ...KAMI_OWN]); t.vc = vcLevels(t.blds.find((q) => q.own === 'vcw')!.floor, (x, z) => heightAt(t, x, z)); }
  routeBuildings(t);
  if (region.id === 'fuji' || region.id === 'takao' || region.id === 'tanzawa' || region.id === 'tanigawa' || region.id === 'kisokoma' || region.id === 'akadake') fujiBuildings(t);
  if (blds || alps) pruneBuildings(t);
  // ハシゴ・クサリ・階段・木道・橋（道の通りやすさに効くので、経路網より先に）
  applyFeatures(t);
  // 大きな小屋のまわりの別棟（ヘリポートが決まってから、それを避けて）
  placeAnnexes(t);
  // 表にあるテント場（槍ヶ岳山荘）を、小屋の建物とヘリポートが決まってから実物の側へ
  placeTentSites(t);
  addLandmarks(t);
  buildGraph(t);
  computeSignal(t);
  placeShelters(t);
  applySeason(t, seasonId);
  return t;
}

/** 傾斜（tan）。格子の中心差分 */
function cellSlope(t: Terrain, ix: number, iz: number): [number, number] {
  const { nx, nz, h, cell } = t;
  const x0 = Math.max(0, ix - 1), x1 = Math.min(nx - 1, ix + 1), z0 = Math.max(0, iz - 1), z1 = Math.min(nz - 1, iz + 1);
  return [(h[iz * nx + x1] - h[iz * nx + x0]) / ((x1 - x0) * cell), (h[z1 * nx + ix] - h[z0 * nx + ix]) / ((z1 - z0) * cell)];
}

function inPoly(P: { x: number; z: number }[], x: number, z: number) {
  let on = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i].z > z !== P[j].z > z && x < ((P[j].x - P[i].x) * (z - P[i].z)) / (P[j].z - P[i].z) + P[i].x) on = !on;
  return on;
}

function classifyGround(t: Terrain) {
  const { nx, nz, h, flags, veg, ground } = t;
  // 森林限界の低い山では、北アルプスの標高に直して見る。その上はハイマツ帯か、ササの草原
  const shift = t.region.vegShift, HIGH: SurfaceId = t.region.above === 'sasa' ? S.MEADOW : S.HAIMATSU;
  const town = t.region.townY ?? -Infinity, lava = t.region.above === 'lava';
  const ash = practiceOf(t.region.id)?.ash?.map(([lat, lon]) => ({ x: (lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - lat) * t.meta.mLat }));
  const low = (ix: number, iz: number) => !!t.kappa && azusaIn(ix * t.cell, iz * t.cell);
  // ハシゴの立つ壁の升
  const wall = t.kappa ? new Set<number>() : null;
  const stamp = (x: number, z: number, r: number) => { for (let iz = Math.max(0, Math.floor((z - r) / t.cell)); iz <= Math.min(nz - 1, Math.ceil((z + r) / t.cell)); iz++) for (let ix = Math.max(0, Math.floor((x - r) / t.cell)); ix <= Math.min(nx - 1, Math.ceil((x + r) / t.cell)); ix++) if (Math.hypot(ix * t.cell - x, iz * t.cell - z) < r) wall!.add(iz * nx + ix); };
  if (wall) { for (const q of RISERS) stamp(q.P[1][0], q.P[1][1], 11); for (const q of STEPS) stamp(q.x, q.z, 6); }
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const i = iz * nx + ix;
    const [gx, gz] = cellSlope(t, ix, iz);
    const sl = Math.hypot(gx, gz), y = h[i] + shift, f = flags[i], v = veg[i];
    let g: SurfaceId;
    if (f & F.WATER) g = S.WATER;
    // 梓川の岸の低い崖（高さ 2〜3 m の段差・護岸）は、升いっぱいの岩や砂れきにはせず、まわりの林か草にする
    else if ((f & (F.ROCK | F.CLIFF) && !(sl < 0.6 && low(ix, iz))) || sl > 1.25) g = S.ROCK;
    else if (f & F.GRAVEL || (f & F.EARTH && !low(ix, iz))) g = S.SCREE;
    // 植生記号は近くの記号を広げたものなので、森林限界（2450 m 前後）より上はハイマツ帯にする
    else if (h[i] < town && sl < 0.12) g = S.MEADOW;
    else if (v === V.CONIFER || v === V.BROAD) g = y > 2420 + ((ix * 7 + iz * 13) % 9) * 10 ? (sl > 0.8 ? S.SCREE : HIGH) : S.FOREST;
    else if (v === V.HAIMATSU) g = sl > 0.95 ? S.SCREE : S.HAIMATSU;
    else if (v === V.WASTE) g = sl > 0.6 || y > 2850 ? S.SCREE : S.MEADOW;
    else if (v === V.SASA) g = S.MEADOW;
    else g = y < 2350 ? S.FOREST : y < 2750 ? HIGH : S.SCREE;
    // 富士山：五合目より上は、草がまばらな砂れき、さらに上は溶岩と砂れきだけ
    if (lava && (g === S.HAIMATSU || (y > 2380 && (g === S.FOREST || g === S.MEADOW)))) g = y > 2560 + ((ix * 7 + iz * 13) % 9) * 12 || sl > 0.75 ? S.SCREE : S.MEADOW;
    // 噴火の砂れきの斜面。ふちは草や低い木と入りまじる
    if (ash && g !== S.ROCK && g !== S.WATER && inPoly(ash, ix * t.cell + 40 * t.noiseA(ix / 9, iz / 9), iz * t.cell + 40 * t.noiseB(ix / 9, iz / 9))) g = S.SCREE;
    // 田代湿原：林の中の草地
    if (t.kappa && g === S.FOREST && inMarsh(ix * t.cell, iz * t.cell)) g = (ix * 7 + iz * 13) % 17 === 0 ? S.FOREST : S.MEADOW; // ところどころに木立が残る
    // 大正池の西の岸：地図の記号は荒れ地だが、写真では林。上堀沢の土砂の押し出しだけが白い
    else if (t.kappa && (g === S.MEADOW || g === S.FOREST) && inTaishoWood(ix * t.cell, iz * t.cell)) g = inTaishoFan(ix * t.cell, iz * t.cell) ? S.SCREE : S.FOREST;
    // ハシゴの立つ壁は岩
    if (wall?.has(i)) g = S.ROCK;
    // 燕岳の稜線：空中写真で白い所は砂れき、ほかはハイマツと低い木（地図の記号では、西の斜面まで岩と荒れ地になっている）
    if (t.kappa && (g === S.SCREE || g === S.ROCK || g === S.HAIMATSU) && graniteRidge(t, ix * t.cell, iz * t.cell)) {
      if (graniteAt(t, ix * t.cell, iz * t.cell) > 0.5) { if (g === S.HAIMATSU) g = S.SCREE; } else if (sl < 1.25) g = S.HAIMATSU;
    }
    // 双六岳〜三俣蓮華岳の稜線：空中写真で、小石・ハイマツ・草に分けた
    if (t.kappa && g !== S.WATER) { const q = sugoCell(t, ix * t.cell, iz * t.cell); if (q !== SUGO.NONE) g = q === SUGO.STONE ? S.SCREE : q === SUGO.PINE ? S.HAIMATSU : S.MEADOW; }
    if (t.kappa && (g === S.HAIMATSU || g === S.MEADOW) && jonenBoulders(t, ix * t.cell, iz * t.cell)) g = S.SCREE;
    ground[i] = g;
  }
}

/** 地形の凸凹の大きさ（周りより高い尾根ほど風が強い） */
function computeExposure(t: Terrain) {
  const { nx, nz, h, ground, exposure } = t, alps = !!t.region.alpine;
  const shift = t.region.vegShift;
  const W = nx + 1;
  const sat = new Float64Array(W * (nz + 1));
  for (let iz = 0; iz < nz; iz++) {
    let row = 0;
    for (let ix = 0; ix < nx; ix++) {
      row += h[iz * nx + ix];
      sat[(iz + 1) * W + ix + 1] = sat[iz * W + ix + 1] + row;
    }
  }
  const mean = (ix: number, iz: number, r: number) => {
    const x0 = Math.max(0, ix - r), x1 = Math.min(nx - 1, ix + r), z0 = Math.max(0, iz - r), z1 = Math.min(nz - 1, iz + r);
    const s = sat[(z1 + 1) * W + x1 + 1] - sat[z0 * W + x1 + 1] - sat[(z1 + 1) * W + x0] + sat[z0 * W + x0];
    return s / ((x1 - x0 + 1) * (z1 - z0 + 1));
  };
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const i = iz * nx + ix;
    const big = h[i] - mean(ix, iz, 20), small = h[i] - mean(ix, iz, 4);
    let e = 0.42 + big / 160 + small / 45 + smoothstep(2300, 3050, h[i] + shift) * 0.18;
    if (ground[i] === S.FOREST) e *= lowWood(t, i) && alps ? 0.7 : 0.45; // 背の低い木は、風をあまりさえぎらない
    exposure[i] = Math.round(clamp(e, 0, 1) * 255);
  }
}

function buildTrails(t: Terrain, lines: CoreJson['lines']) {
  const kinds: Exclude<LineKind, 'river'>[] = ['path', 'track', 'road'];
  const E = 4, inX = (x: number) => clamp(x, E, t.width - E), inZ = (z: number) => clamp(z, E, t.depth - E);
  let node = 0;
  for (const kind of kinds) {
    lines[kind].forEach((line, li) => {
      // 範囲の外の部分は切り捨てる（前は端に沿わせていて、端の崖を上り下りする、ない道ができていた）
      const runs: TrailPt[][] = [[]];
      const put = (x: number, z: number, s: number) => {
        if (x < -E || z < -E || x > t.width + E || z > t.depth + E) { if (runs[runs.length - 1].length) runs.push([]); return; }
        runs[runs.length - 1].push({ x: inX(x), z: inZ(z), y: 0, s, grade: 0, chain: false });
      };
      let s = 0;
      for (let i = 0; i < line.length; i++) {
        const [x, z] = line[i];
        if (i > 0) {
          const [px, pz] = line[i - 1];
          const L = Math.hypot(x - px, z - pz);
          const n = Math.max(1, Math.ceil(L / 5));
          for (let k = 1; k <= n; k++) {
            const qx = px + ((x - px) * k) / n, qz = pz + ((z - pz) * k) / n;
            s += L / n;
            put(qx, qz, s);
          }
        } else put(x, z, 0);
      }
      for (const [n, pts] of runs.filter((q) => q.length >= 2).entries()) {
        const s0 = pts[0].s;
        for (const q of pts) q.s -= s0;
        t.trails.push({ id: `${kind[0]}${li}${n ? `-${n}` : ''}`, kind, name: '', pts, length: pts[pts.length - 1].s, node0: node });
        node += pts.length;
      }
    });
  }
  // 槍の穂先のルート：ハシゴは上と下の端だけ、ほかは 2 m ごと
  const authored: Trail[] = [];
  for (const R of t.yari?.routes ?? []) {
    const pts: TrailPt[] = [];
    let s = 0;
    const F = R.pts.map((q) => q.f);
    const at = (i: number) => {
      const fa = i > 0 ? F[i] : undefined, fl = i + 1 < F.length ? F[i + 1] : undefined;
      const hard = [fa, fl].filter((f) => f && f !== 'walk');
      return { chain: hard.length > 0, rock: hard.length > 0 && hard.every((f) => f === 'rock'), feat: fa === 'ladder' || fl === 'ladder' ? 'ladder' as const : undefined };
    };
    R.pts.forEach((q, i) => {
      if (i === 0) { pts.push({ x: q.x, z: q.z, y: 0, s: 0, grade: 0, ...at(0) }); return; }
      const a = R.pts[i - 1];
      const L = Math.hypot(q.x - a.x, q.z - a.z);
      const m = q.f === 'ladder' ? 1 : Math.max(1, Math.ceil(L / 2));
      for (let k = 1; k <= m; k++) {
        s += L / m;
        const end = k === m;
        pts.push({
          x: a.x + ((q.x - a.x) * k) / m, z: a.z + ((q.z - a.z) * k) / m, y: 0, s, grade: 0,
          ...(end ? at(i) : { chain: q.f !== 'walk', rock: q.f === 'rock', feat: undefined }),
        });
      }
    });
    const tr: Trail = { id: `y${R.id}`, kind: 'path', name: R.name, pts, length: s, node0: node, oneway: true };
    node += pts.length;
    t.trails.push(tr);
    authored.push(tr);
  }
  // 高さ・勾配・鎖場（凹凸は道の上では小さいので、ここでは三次補間の高さを使う）
  for (const tr of t.trails) {
    const p = tr.pts;
    for (const q of p) q.y = heightBase(t, q.x, q.z);
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
      p[i].grade = (b.y - a.y) / Math.max(1, b.s - a.s);
    }
    if (tr.kind === 'path') {
      const steep = p.map((q) => {
        const ix = clamp(Math.round(q.x / t.cell), 0, t.nx - 1), iz = clamp(Math.round(q.z / t.cell), 0, t.nz - 1);
        const rocky = (t.flags[iz * t.nx + ix] & (F.ROCK | F.CLIFF)) !== 0 || q.y > 2800;
        return q.y > 2300 && Math.abs(q.grade) > (rocky ? 0.8 : 1.15);
      });
      for (let i = 0; i < p.length; i++) {
        let on = false;
        for (let k = -2; k <= 2; k++) if (steep[i + k]) on = true;
        if (!authored.includes(tr)) p[i].chain = on;
      }
    }
  }
  indexTrails(t);
}

export function indexTrails(t: Terrain) {
  t.trailIndex.clear();
  t.trails.forEach((tr, ti) => tr.pts.forEach((p, pi) => {
    const k = bucketKey(Math.floor(p.x / BUCKET), Math.floor(p.z / BUCKET));
    let a = t.trailIndex.get(k);
    if (!a) t.trailIndex.set(k, (a = []));
    a.push([ti, pi]);
  }));
}

/** 格子の各点から登山道までの距離（面取り距離変換） */
function computeTrailDist(t: Terrain) {
  const { nx, nz, cell, trailDist: d } = t;
  d.fill(1e6);
  for (const tr of t.trails) for (const p of tr.pts) {
    const cx = Math.round(p.x / cell), cz = Math.round(p.z / cell);
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const ix = cx + dx, iz = cz + dz;
      if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
      const i = iz * nx + ix;
      d[i] = Math.min(d[i], Math.hypot(ix * cell - p.x, iz * cell - p.z));
    }
  }
  const c1 = cell, c2 = cell * Math.SQRT2;
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const i = iz * nx + ix;
    let v = d[i];
    if (ix > 0) v = Math.min(v, d[i - 1] + c1);
    if (iz > 0) {
      v = Math.min(v, d[i - nx] + c1);
      if (ix > 0) v = Math.min(v, d[i - nx - 1] + c2);
      if (ix < nx - 1) v = Math.min(v, d[i - nx + 1] + c2);
    }
    d[i] = v;
  }
  for (let iz = nz - 1; iz >= 0; iz--) for (let ix = nx - 1; ix >= 0; ix--) {
    const i = iz * nx + ix;
    let v = d[i];
    if (ix < nx - 1) v = Math.min(v, d[i + 1] + c1);
    if (iz < nz - 1) {
      v = Math.min(v, d[i + nx] + c1);
      if (ix < nx - 1) v = Math.min(v, d[i + nx + 1] + c2);
      if (ix > 0) v = Math.min(v, d[i + nx - 1] + c2);
    }
    d[i] = v;
  }
}

function computeRough(t: Terrain) {
  const AMP: Record<number, number> = {
    [S.ROCK]: 110, [S.SCREE]: 55, [S.HAIMATSU]: 35, [S.FOREST]: 30, [S.MEADOW]: 18, [S.WATER]: 4,
  };
  for (let i = 0; i < t.ground.length; i++) {
    const near = smoothstep(5, 22, t.trailDist[i]);
    t.rough[i] = Math.round((AMP[t.ground[i]] ?? 20) * (0.12 + 0.88 * near));
  }
}

const KINDS: Record<string, PlaceKind> = {
  hut: 'hut', shelter: 'shelter', peak: 'peak', col: 'col', onsen: 'trailhead', area: 'area', pond: 'pond', fall: 'fall',
  bridge: 'bridge', landmark: 'landmark', rock: 'rock', ridge: 'ridge',
};

/**
 * 下山口。
 * 西穂高口駅は新穂高ロープウェイの山頂駅（ここからロープウェイで下る）
 * 座標は、範囲の北西の角を東経 137.5935°・北緯 36.4235° としたときのもの（範囲を広げても ORIGIN からずらして使う）
 * lat・lon があるものは、実物の登山口の位置（ヤマケイオンラインの登山口情報）。範囲の中なら、そこにいちばん近い登山道の上に置く
 * （範囲を西へ広げる前の名残りで、三股は約 3.1 km 南の大滝山の東の斜面、新穂高は約 1.8 km 南西の温泉街に置かれていた）。
 * 地図にすでに同じ名前の登山口（温泉）があれば、そちらを使う。
 */
const ORIGIN = { lonW: 137.5935, latN: 36.4235 };
const EDGE_HEADS: { name: string; x: number; z: number; note: string; noteIn?: string; lat?: number; lon?: number }[] = [
  { name: '一ノ沢登山口', x: 16425, z: 10079, lat: 36.33268, lon: 137.77666, note: '常念岳の東の登山口。登山相談所とお手洗いがある。登山者の駐車場は、林道を約 1.1 km 下った所' },
  {
    name: '三股登山口', x: 15590, z: 16290, lat: 36.30359, lon: 137.75846,
    note: '蝶ヶ岳・常念岳の東の登山口（三股の駐車場）',
  },
  {
    name: '新穂高温泉', x: 60, z: 12680, lat: 36.28477, lon: 137.57465,
    note: '岐阜県側の登山口。バスターミナルと新穂高ロープウェイの駅が近い', noteIn: '岐阜県側の登山口。バスターミナルと新穂高ロープウェイの駅が近い',
  },
  { name: '大正池バス停', x: 2330, z: 21770, lat: 36.22795, lon: 137.61935, note: '上高地へ入るバスの途中の停留所。池の岸へ下りると、自然研究路が田代池・河童橋へ続く' },
  // 地図の注記「中房温泉」は宿の字の所。燕岳への登山道は、宿の約 220 m 南の道ばたから始まる（OpenStreetMap の登山口・地理院の登山道の線の端）
  { name: '中房温泉（燕岳登山口）', x: 0, z: 0, lat: 36.39277, lon: 137.74714, note: '燕岳の登山口。合戦尾根の道がここから始まる。中房温泉の宿は、道を少し上った所' },
  // 駅の建物を出た所（登山道の線の西の端。OpenStreetMap の駅の位置から 20 m）
  { name: '西穂高口駅（新穂高ロープウェイ）', x: 1047, z: 17257, lat: 36.26818, lon: 137.6019, note: '標高 2,156 m のロープウェイの駅。ここからゴンドラで新穂高温泉へ下る。最終の時刻は、その日の案内で確かめる' },
];

/** 実物の登山口の点（緯度・経度）にいちばん近い登山道の点。歩く道（path）を先に探す。範囲の外なら null */
export function headAtLatLon(t: Terrain, lat: number, lon: number): { x: number; z: number; y: number } | null {
  const x = (lon - t.meta.lonW) * t.meta.mLon, z = (t.meta.latN - lat) * t.meta.mLat;
  if (!inField(t, x, z, 30)) return null;
  for (const [kinds, r] of [[['path'], 80], [['path', 'track', 'road'], 300]] as const) {
    let best: TrailPt | null = null, bd = r as number;
    for (const tr of t.trails) {
      if (!(kinds as readonly string[]).includes(tr.kind) || tr.oneway) continue;
      for (const q of tr.pts) {
        const d = Math.hypot(q.x - x, q.z - z);
        if (d < bd) { bd = d; best = q; }
      }
    }
    if (best) return { x: best.x, z: best.z, y: best.y };
  }
  return null;
}

/**
 * 地図の注記にない山頂（座標は EDGE_HEADS と同じく ORIGIN から）。
 * 西穂丸山は西穂山荘から独標へ向かう尾根の最初の高まり（2,452 m）。地形の高さの山から位置を決めた
 */
const EXTRA_PEAKS: { name: string; kana: string; x: number; z: number }[] = [
  { name: '西穂丸山', kana: 'にしほまるやま', x: 2465, z: 17276 },
];

/** テント場の場所（小屋から離れているもの。名前は地図の地名） */
const TENT_AREAS: Record<string, string> = { 槍沢ロッヂ: 'ババ平', 横尾山荘: '横尾', 徳澤園: '徳沢' };

const OFFICIAL_NAME: Record<string, string> = { 槍沢ロッジ: '槍沢ロッヂ', 徳沢園: '徳澤園', 殺生ヒュッテ: '殺生小屋', ザイテングラード: 'ザイテングラート' };

/** 北穂高岳の北峰（経度・緯度。1 m 標高で 3,103.5 m） */
export const KITAHO_NORTH = [137.652624, 36.303519] as const;

function buildPlaces(t: Terrain, raw: RawPlace[]) {
  const used = new Map<string, number>();
  // 範囲を広げたときの、もとの座標からのずれ
  const ox = (ORIGIN.lonW - t.meta.lonW) * t.meta.mLon, oz = (t.meta.latN - ORIGIN.latN) * t.meta.mLat;
  for (const r0 of raw) {
    // 上高地の出発点：注記の場所は建物の裏の行き止まりなので、広場の側の分かれ道（約 24 m 西）にする
    const r = r0.kind === 'landmark' && r0.name === 'インフォメーションセンター' ? { ...r0, x: r0.x - 23, z: r0.z - 7.5 } : r0;
    let kind = r.kind === 'fall' && NOT_FALL.has(r.name) ? 'landmark' : KINDS[r.kind];
    if (!kind) continue;
    let name = r.name;
    // 小屋の名前は小屋の公式の書き方にそろえる（地図の注記は「ロッジ」「沢」）
    name = OFFICIAL_NAME[name] ?? name;
    // 地図の注記の「穂高岳」は山々の総称（北穂と涸沢岳のあいだに置かれている）。一つの山頂としては扱わない
    if (kind === 'peak' && name === '穂高岳') kind = 'area';
    if (kind === 'hut' && /岩小屋/.test(name)) kind = 'iwagoya';
    // 黒部五郎小舎は地図の注記では「建物（目印）」の扱い。営業小屋として建物を置き、泊まれるようにする
    if (kind === 'landmark' && name === '黒部五郎小舎') kind = 'hut';
    if (kind === 'landmark' && name === 'インフォメーションセンター') { kind = 'trailhead'; name = '上高地バスターミナル'; }
    if (kind === 'trailhead' && name === '中房温泉') name = '中房温泉（燕岳登山口）';
    if (kind === 'shelter' && name === '避難小屋') name = r.x > 14000 ? '前常念岳避難小屋' : r.x > 8000 ? '横尾避難小屋' : '穂高平小屋';
    const n = used.get(name) ?? 0;
    used.set(name, n + 1);
    // 同じ名前の山（地図の注記の重なり）は一つにする
    if (n > 0 && (kind === 'peak' || kind === 'area')) {
      const prev = t.places.find((p) => p.name === name);
      if (prev && Math.hypot(prev.x - r.x, prev.z - r.z) < 400) continue;
    }
    const id = n > 0 ? `${name}#${n}` : name;
    const place: Place = { id, name, kind, kana: r.kana, x: r.x, z: r.z, y: heightBase(t, r.x, r.z) };
    // 彫り直した岩峰：地名の位置を、彫った頂上（登山道の登り着く所）にそろえる
    const sp = kind === 'peak' ? t.spires.find((q) => q.name === name) : undefined;
    if (sp && n === 0) { place.x = sp.x; place.z = sp.z; place.y = heightBase(t, sp.x, sp.z); }
    if (kind === 'peak' && PEAK_AT[name]) { const [la, lo] = PEAK_AT[name]; place.x = (lo - t.meta.lonW) * t.meta.mLon; place.z = (t.meta.latN - la) * t.meta.mLat; place.y = heightBase(t, place.x, place.z); }
    if (kind === 'hut') place.hut = hutInfo(name);
    // 画面に出す高さは公表の標高（地形データの頂は 2〜3 m 低いことがある）
    if (kind === 'peak') place.alt = peakDef(name)?.alt;
    t.places.push(place);
  }
  // 岸の線を決めた池：地名も池のまん中へ
  for (const p of t.ponds?.list ?? []) if (p.place) {
    const q = t.places.find((k) => k.kind === 'pond' && k.name === p.place && Math.hypot(k.x - p.x, k.z - p.z) < 200);
    if (q) { q.x = p.x; q.z = p.z; q.y = p.level; } else t.places.push({ id: p.place, name: p.place, kind: 'pond', kana: p.kana ?? '', x: p.x, z: p.z, y: p.level });
  }
  for (const e of EXTRA_PEAKS) {
    if (t.places.some((q) => q.name === e.name)) continue;
    const x = e.x + ox, z = e.z + oz;
    if (x < 0 || z < 0 || x > t.width || z > t.depth) continue;
    t.places.push({ id: e.name, name: e.name, kind: 'peak', kana: e.kana, x, z, y: heightBase(t, x, z) });
  }
  // 山頂に立てる場所（登山道の上）
  for (const p of t.places) {
    if (p.kind !== 'peak') continue;
    const hit = nearestTrail(t, p.x, p.z);
    if (hit.dist < 80) p.top = { x: hit.pt.x, z: hit.pt.z, y: hit.pt.y };
    // 焼岳：地図の山頂（南峰）へは道がない。登山道の通じる北峰を山頂とする
    if (p.name === '焼岳') for (const tr of t.trails) for (const q of tr.pts) if (Math.hypot(q.x - p.x, q.z - p.z) < 350 && (!p.top || q.y > p.top.y)) p.top = { x: q.x, z: q.z, y: q.y };
    // 槍ヶ岳は穂先の岩場の上（地図の山頂の点は少し東にずれていて、いちばん近い道は穂先の途中になる）
    if (t.yari && p.name === '槍ヶ岳') p.top = { x: t.yari.x, z: t.yari.z, y: t.yari.y };
    // 北穂高岳：いちばん高い点（3,106 m）は南峰、山頂の標識は小屋のすぐ上の北峰にある
    if (p.name === '北穂高岳' && p.top) {
      const [lon, lat] = KITAHO_NORTH, n = nearestTrail(t, (lon - t.meta.lonW) * t.meta.mLon, (t.meta.latN - lat) * t.meta.mLat);
      if (n.dist < 12) { p.tops = [{ x: n.pt.x, z: n.pt.z, y: n.pt.y }, p.top]; p.top = p.tops[0]; }
    }
  }
  // 下山口：データの範囲の外へ続く登山道の口と、ロープウェイの駅
  for (const h of EDGE_HEADS) {
    const have = t.places.find((q) => q.name === h.name && q.kind === 'trailhead');
    const real = h.lat !== undefined && h.lon !== undefined ? headAtLatLon(t, h.lat, h.lon) : null;
    if (real) {
      if (have) { have.x = real.x; have.z = real.z; have.y = real.y; have.headNote = h.noteIn ?? h.note; }
      else t.places.push({ id: h.name, name: h.name, kind: 'trailhead', kana: '', x: real.x, z: real.z, y: real.y, headNote: h.note });
      continue;
    }
    if (have) {
      // 地図の注記の位置から、範囲の中でいちばん近い登山道の上へ
      const at = nearestTrailInside(t, have.x, have.z, 600);
      if (at) { have.x = at.x; have.z = at.z; have.y = at.y; }
      have.headNote = h.noteIn ?? h.note;
      continue;
    }
    const at = nearestTrail(t, h.x + ox, h.z + oz).pt;
    t.places.push({ id: h.name, name: h.name, kind: 'trailhead', kana: '', x: at.x, z: at.z, y: at.y, headNote: h.note });
  }
  // 一ノ沢の地点（標識のある所）と、林道の駐車場
  if (t.ichi) {
    const add = (name: string, x: number, z: number) => { const at = nearestTrail(t, x, z).pt; t.places.push({ id: `一ノ沢:${name}`, name, kind: 'landmark', kana: '', x: at.x, z: at.z, y: at.y }); };
    for (const q of ICHI_SPOTS) { const [x, z] = fromLonLat(t, q.at[1], q.at[0]); add(q.name, x, z); }
    for (const q of ICHI_LOTS) add(q.name, q.at.x, q.at.z);
  }
  // テント場（小屋とは別の場所にあるもの）
  for (const p of t.places.slice()) {
    if (!p.hut?.tent) continue;
    if (p.hut.tent.where && t.places.some((q) => q.name === p.hut!.tent!.where)) continue;
    const areaName = TENT_AREAS[p.name];
    const area = areaName ? t.places.find((q) => q.name === areaName && q.kind === 'area') : null;
    const at = area ? nearestTrail(t, area.x, area.z).pt : null;
    t.places.push({
      id: `${p.name}:テント場`, name: p.hut.tent.where ?? `${p.name}テント場`, kind: 'tentsite', kana: '',
      x: at ? at.x : p.x, z: at ? at.z : p.z, y: at ? at.y : p.y, tentOf: p.name,
    });
  }
  nameTrails(t);
}

function nameTrails(t: Terrain) {
  for (const tr of t.trails) if (!tr.oneway) tr.name = trailName(t, tr);
}

const NAMED: PlaceKind[] = ['hut', 'peak', 'col', 'trailhead', 'area', 'bridge', 'shelter', 'tentsite'];

function nearPlaceName(t: Terrain, x: number, z: number, r: number): string | null {
  let best: { n: string; d: number } | null = null;
  for (const p of t.places) {
    if (!NAMED.includes(p.kind) || p.kind === 'tentsite') continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < r && (!best || d < best.d)) best = { n: p.name.replace(/（.*）/, ''), d };
  }
  return best?.n ?? null;
}

function trailName(t: Terrain, tr: Trail): string {
  const a = tr.pts[0], b = tr.pts[tr.pts.length - 1];
  const na = nearPlaceName(t, a.x, a.z, 450), nb = nearPlaceName(t, b.x, b.z, 450);
  const kind = tr.kind === 'path' ? '登山道' : tr.kind === 'track' ? '林道' : '道';
  if (na && nb && na !== nb) return `${na}〜${nb}の${kind}`;
  const m = tr.pts[Math.floor(tr.pts.length / 2)];
  const nm = na ?? nb ?? nearPlaceName(t, m.x, m.z, 1500);
  return nm ? `${nm}付近の${kind}` : kind;
}

function buildGraph(t: Terrain) {
  const n = t.trails.reduce((s, tr) => s + tr.pts.length, 0);
  const g: Graph = {
    n, x: new Float32Array(n), z: new Float32Array(n), y: new Float32Array(n), trail: new Uint16Array(n), pt: new Uint32Array(n), links: new Map(),
  };
  t.trails.forEach((tr, ti) => tr.pts.forEach((p, pi) => {
    const k = tr.node0 + pi;
    g.x[k] = p.x; g.z[k] = p.z; g.y[k] = p.y; g.trail[k] = ti; g.pt[k] = pi;
  }));
  const link = (a: number, b: number) => {
    if (a === b) return;
    let la = g.links.get(a);
    if (!la) g.links.set(a, (la = []));
    if (!la.includes(b)) la.push(b);
    let lb = g.links.get(b);
    if (!lb) g.links.set(b, (lb = []));
    if (!lb.includes(a)) lb.push(a);
  };
  // 一方通行の道（槍の穂先の登り専用・下り専用）は、途中でほかの道と行き来できないように両端だけでつなぐ
  // （頂上直下では登りと下りのハシゴが数 m しか離れていない）
  const isEnd = (ti: number, pi: number) => !t.trails[ti].oneway || pi === 0 || pi === t.trails[ti].pts.length - 1;
  // 端の点は、近くの別の道（または同じ道の離れた所）の最も近い点へつなぐ
  t.trails.forEach((tr, ti) => {
    for (const pi of [0, tr.pts.length - 1]) {
      const p = tr.pts[pi];
      let best: { k: number; d: number } | null = null;
      forTrailPtsNear(t, p.x, p.z, 1, (tj, pj, q) => {
        if (tj === ti && Math.abs(q.s - p.s) < 30) return;
        if (!isEnd(tj, pj)) return;
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d < 12 && (!best || d < best.d)) best = { k: t.trails[tj].node0 + pj, d };
      });
      if (best) link(tr.node0 + pi, (best as { k: number }).k);
    }
  });
  // 途中で交わる道（端点どうしではない十字路）
  for (const [, arr] of t.trailIndex) {
    if (arr.length < 2) continue;
    for (let a = 0; a < arr.length; a++) for (let b = a + 1; b < arr.length; b++) {
      const [ta, pa] = arr[a], [tb, pb] = arr[b];
      if (ta === tb || !isEnd(ta, pa) || !isEnd(tb, pb)) continue;
      const p = t.trails[ta].pts[pa], q = t.trails[tb].pts[pb];
      if (Math.hypot(p.x - q.x, p.z - q.z) < 3) link(t.trails[ta].node0 + pa, t.trails[tb].node0 + pb);
    }
  }
  t.graph = g;
}

/** 電波：高い尾根・町の側（北アルプスは安曇野＝東）を向いた斜面・電波のある小屋と登山口のまわり */
function computeSignal(t: Terrain) {
  const { nx, nz, h, cell, exposure, signal } = t;
  const [y0, y1] = t.region.signalY, [sx, sz] = t.region.signalDir, near = new Float64Array(nx * nz);
  const spots = t.places.filter((p) => p.hut?.signal || p.kind === 'trailhead').map((p) => ({ x: p.x, z: p.z, r: p.kind === 'trailhead' ? t.region.signalHead ?? 700 : 160 }));
  for (const p of spots) for (let iz = Math.max(0, Math.floor((p.z - p.r) / cell)); iz <= Math.min(nz - 1, Math.ceil((p.z + p.r) / cell)); iz++) for (let ix = Math.max(0, Math.floor((p.x - p.r) / cell)); ix <= Math.min(nx - 1, Math.ceil((p.x + p.r) / cell)); ix++) {
    const d = Math.hypot(p.x - ix * cell, p.z - iz * cell), i = iz * nx + ix;
    if (d < p.r) near[i] = Math.max(near[i], 1 - (d / p.r) ** 2 * 0.5);
  }
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const i = iz * nx + ix;
    const [gx, gz] = cellSlope(t, ix, iz);
    const g = Math.hypot(gx, gz) || 1;
    const e = exposure[i] / 255;
    let s = smoothstep(y0, y1, h[i]) * (0.45 + 0.55 * e);
    s = Math.max(s, clamp((-gx * sx - gz * sz) / g, 0, 1) * smoothstep(y0 - 350, y1 - 250, h[i]) * 0.55 * (0.5 + e));
    s = Math.max(s, near[i]);
    signal[i] = Math.round(clamp(s, 0, 1) * 255);
  }
}

/** 点を囲む 15 m 格子の 4 つの頂点のどれかが水面（画面で水の色がかかる所） */
export function waterNear(t: Terrain, x: number, z: number): boolean {
  const fx = clamp(x / t.cell, 0, t.nx - 1.001), fz = clamp(z / t.cell, 0, t.nz - 1.001);
  const i = Math.floor(fz) * t.nx + Math.floor(fx);
  return ((t.flags[i] | t.flags[i + 1] | t.flags[i + t.nx] | t.flags[i + t.nx + 1]) & F.WATER) !== 0;
}

/**
 * 小屋の床の中に水面（池・川）がかかる割合（0〜1）。m m の余白を含めて 9×9 点で見る。
 * 地面の色は 15 m 格子の頂点の色をなめらかにつなぐので、点を囲む 4 つの頂点のどれかが水面なら、画面では水の色がかかって見える
 */
export function hutWaterFrac(t: Terrain, hb: Pick<HutBox, 'x' | 'z' | 'hw' | 'hd' | 'rot'>, m = 1): number {
  const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot);
  let w = 0, n = 0;
  for (let a = 0; a <= 8; a++) for (let b = 0; b <= 8; b++) {
    const lx = (a / 4 - 1) * (hb.hw + m), lz = (b / 4 - 1) * (hb.hd + m);
    const x = hb.x + lx * cs + lz * sn, z = hb.z - lx * sn + lz * cs;
    n++;
    if (waterNear(t, x, z)) w++;
  }
  return w / n;
}

/**
 * 小屋の箱の中の長方形（小屋の座標。u は幅、v は長さの向き）の、いちばん高い地面（描画と同じ細かい凹凸つき）。
 * 床が地面に埋まっていないかを見るのに使う
 */
export function hutGroundMax(t: Terrain, hb: Pick<HutBox, 'x' | 'z' | 'rot'>, u0: number, u1: number, v0: number, v1: number): number {
  const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot);
  const nu = Math.max(2, Math.ceil((u1 - u0) / 1.5)), nv = Math.max(2, Math.ceil((v1 - v0) / 1.5));
  let hi = -Infinity;
  for (let a = 0; a <= nu; a++) for (let b = 0; b <= nv; b++) {
    const lx = u0 + ((u1 - u0) * a) / nu, lz = v0 + ((v1 - v0) * b) / nv;
    hi = Math.max(hi, heightAt(t, hb.x + lx * cs + lz * sn, hb.z - lx * sn + lz * cs));
  }
  return hi;
}

/**
 * 大きな小屋（長さ 15 m 以上）は、本館（main）と一段低い別棟の部分（wing）に分けて描く（render/huts.ts）。
 * 長さの向きの範囲 [v0, v1] を返す
 */
export function hutParts(hb: Pick<HutBox, 'hw' | 'hd' | 'block'>): { main: [number, number]; wing: [number, number] | null } {
  const L = hb.hd * 2;
  if (L < 15 || hb.block) return { main: [-hb.hd, hb.hd], wing: null };
  const Lm = L * 0.64;
  return { main: [-hb.hd, -hb.hd + Lm], wing: [-hb.hd + Lm + 0.4, hb.hd] };
}

/** 床の高さを決める（見た目の石垣の持ち上げ ＋ 床の中のいちばん高い地面より上） */
export function setHutFloor(t: Terrain, hb: HutBox, stone: boolean) {
  const slope = Math.max(0, hb.yTop - hb.y);
  const lift = hb.annex === 2 ? Math.min(0.8, slope * 0.4) + 0.15 : (stone ? Math.min(2.6, slope * 0.5) : Math.min(1.4, slope * 0.3)) + 0.25;
  const parts = hutParts(hb);
  const top = hutGroundMax(t, hb, -hb.hw, hb.hw, parts.main[0], parts.main[1]);
  hb.floor = Math.max(hb.y + lift, top + 0.15);
  if (parts.wing && !hb.annex) {
    const topB = hutGroundMax(t, hb, -hb.hw * 0.86, hb.hw * 0.86, parts.wing[0], parts.wing[1]);
    hb.floorB = Math.max(hb.y + 0.3, hb.floor - 0.9 - slope * 0.2, topB + 0.15);
  }
}

/** 石垣を高く積む小屋（render/huts.ts の stone と同じ） */
const STONE_HUTS = new Set(['槍ヶ岳山荘', '穂高岳山荘', '北穂高小屋', '南岳小屋']);

/** 実物の外形の棟を置く（本館が最初）。低い側・高い側の地面は整地のあとの高さ */
function placeRealHut(t: Terrain, p: Place, boxes: SiteBox[]) {
  for (const b of boxes.slice().sort((a, c) => Number(!!c.info.def.main) - Number(!!a.info.def.main))) {
    const cs = Math.cos(b.rot), sn = Math.sin(b.rot);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 16; j++) {
      const u = (i / 5 - 1) * b.hw, v = (j / 8 - 1) * b.hd, y = heightAt(t, b.x + u * cs + v * sn, b.z - u * sn + v * cs);
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    const { def } = b.info;
    t.huts.push({
      placeId: p.id, name: p.name, x: b.x, z: b.z, y: lo, yTop: hi, floor: b.floor, hw: b.hw, hd: b.hd,
      height: def.small ? 2.5 : def.fl * 2.7 + 0.3, rot: b.rot, roof: 0, annex: def.main ? undefined : def.small ? 2 : 1, block: b.info,
    });
  }
}

/**
 * 小屋を道の脇に建てる。建物は水平で、床は床の中のいちばん高い地面に合わせ、低い側を石垣で受ける。
 * 池や川の水面にかかる所には建てない（大滝山荘・鏡平山荘・徳澤園・蝶ヶ岳ヒュッテが水の上に建っていた）
 */
function placeHuts(t: Terrain) {
  for (const p of t.places) {
    if (p.kind !== 'hut' && p.kind !== 'shelter') continue;
    // 練習の山：地理院の建物の外形があれば、その位置・大きさ・向きで建てる
    // 富士山は、測った棟の表（fujihuts.ts）を先に見る
    const real = t.sites?.boxes.get(siteKey(p)) ?? t.sites?.boxes.get(p.name);
    const gsi = !real && t.blds.length ? realHut(t, p) : null;
    if (gsi) { t.huts.push(gsi); continue; }
    if (real) { placeRealHut(t, p, real); continue; }
    const cap = p.hut?.cap ?? 30;
    const [L, W, H] = p.kind === 'shelter' ? [7, 5, 4] : cap >= 400 ? [34, 13, 8] : cap >= 150 ? [24, 11, 7] : cap >= 60 ? [16, 9, 6] : [11, 7, 5];
    const hit0 = nearestTrail(t, p.x, p.z);
    const tr = hit0.trail;
    let best: HutBox | null = null, bestScore = Infinity, fallback: HutBox | null = null;
    // 地名の点にいちばん近い道の点から探し、水面にかかって置けないときは道に沿って前後へずらす
    for (const shift of [0, 2, -2, 4, -4, 6, -6, 9, -9, 12, -12, 16, -16]) {
      const i = hit0.index + shift;
      if (i < 0 || i >= tr.pts.length) continue;
      const pt = tr.pts[i];
      const along = Math.abs(pt.s - hit0.pt.s);
      const a = tr.pts[Math.max(0, i - 2)], b = tr.pts[Math.min(tr.pts.length - 1, i + 2)];
      const dx = b.x - a.x, dz = b.z - a.z, dl = Math.hypot(dx, dz) || 1;
      const ux = dx / dl, uz = dz / dl;
      const rot = Math.atan2(ux, uz);
      // 建物の床全体が、どの登山道にもかからない所（分岐の近くでは別の道が角を通ることがある）
      const clear = (cx: number, cz: number) => {
        for (const su of [-1, -0.5, 0, 0.5, 1]) for (const sv of [-1, 0, 1]) {
          const x = cx + sv * (W / 2 + 0.6) * uz + su * (L / 2 + 0.6) * ux, z = cz - sv * (W / 2 + 0.6) * ux + su * (L / 2 + 0.6) * uz;
          if (trailDistAt(t, x, z) < 2.2) return false;
        }
        return true;
      };
      for (const extra of [0, 3, 7, 12, 18, 26]) {
        const off = W / 2 + 3.5 + extra;
        for (const side of [1, -1]) {
          const cx = pt.x - uz * off * side, cz = pt.z + ux * off * side;
          const ys = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => heightBase(t, cx + (sx * W / 2) * uz + (sz * L / 2) * ux, cz - (sx * W / 2) * ux + (sz * L / 2) * uz)));
          const y0 = Math.min(...ys), y1 = Math.max(...ys);
          const box: HutBox = { placeId: p.id, name: p.name, x: cx, z: cz, y: y0, yTop: y1, floor: y0, hw: W / 2, hd: L / 2, height: H, rot, roof: (p.name.charCodeAt(0) * 7) % 4 };
          if (hutWaterFrac(t, box) > 0) continue;
          if (!fallback && extra === 0 && trailDistAt(t, cx, cz) >= W / 2) fallback = box;
          if (!clear(cx, cz)) continue;
          const score = y1 - y0 + extra * 0.4 + along * 0.3;
          if (score < bestScore) { bestScore = score; best = box; }
        }
        if (best) break;
      }
      if (best) break;
    }
    const hb = best ?? fallback;
    if (!hb) continue;
    setHutFloor(t, hb, STONE_HUTS.has(hb.name) || hb.yTop - hb.y > 2);
    t.huts.push(hb);
  }
}

/**
 * 大きな小屋（槍ヶ岳山荘・燕山荘・涸沢ヒュッテ）は、本館のまわりに別棟と小さな物置が並ぶ。
 * 本館と同じ向きで、道・ヘリポート・ほかの棟にかからず、あまり傾いていない所に置く
 */
function placeAnnexes(t: Terrain) {
  for (const m of t.huts.filter((h) => !h.annex && !h.block && h.hd >= 17)) {
    const sn = Math.sin(m.rot), cs = Math.cos(m.rot);
    const world = (u: number, v: number) => ({ x: m.x + u * cs + v * sn, z: m.z - u * sn + v * cs });
    const hit = nearestTrail(t, m.x, m.z);
    const f = hutLocal(m, hit.pt.x, hit.pt.z)[0] >= 0 ? 1 : -1;
    const mine: HutBox[] = [m];
    // [u, v, 半幅, 半長, 高さ, 種類]（u は正面（道の側）が +f）
    const cands: [number, number, number, number, number, 1 | 2][] = [
      [-f * (m.hw + 5.5), -m.hd * 0.45, 4, 6.5, 7, 1],
      [-f * (m.hw + 5.5), m.hd * 0.45, 4, 6.5, 5.5, 1],
      [-f * 1, -(m.hd + 7), 5, 5.5, 6, 1],
      [-f * 1, m.hd + 7, 5, 5.5, 6, 1],
      [-f * 2, -(m.hd + 19), 4, 4.5, 5, 1],
      [-f * 2, m.hd + 19, 4, 4.5, 5, 1],
      [-f * (m.hw + 6), -(m.hd + 8), 4, 5, 5.5, 1],
      [-f * (m.hw + 6), m.hd + 8, 4, 5, 5.5, 1],
      [f * (m.hw + 6), -(m.hd + 3), 1.7, 2.3, 3.2, 2],
      [-f * (m.hw + 13), 0, 1.7, 2.3, 3.2, 2],
      [f * (m.hw + 6), m.hd + 3, 1.7, 2.3, 3.2, 2],
    ];
    for (const [u0, v0, hw, hd, H, kind] of cands) {
      let done = false;
      for (const dv of [0, 3, -3, 6, -6]) {
        for (const du of [0, -f * 2.5, f * 2.5]) {
          const u = u0 + du, v = v0 + dv;
          const c = world(u, v);
          // 道にかからない
          let ok = true;
          for (const su of [-1, 0, 1]) for (const sv of [-1, -0.5, 0, 0.5, 1]) {
            const p = world(u + su * (hw + 0.6), v + sv * (hd + 0.6));
            if (trailDistAt(t, p.x, p.z) < 2.2) ok = false;
          }
          if (!ok) continue;
          // ほかの棟（同じ向き）と重ならない
          if (mine.some((o) => {
            const [ou, ov] = hutLocal(m, o.x, o.z);
            return Math.abs(ou - u) < o.hw + hw + 1.2 && Math.abs(ov - v) < o.hd + hd + 1.2;
          })) continue;
          if (t.huts.some((o) => o.placeId !== m.placeId && Math.hypot(o.x - c.x, o.z - c.z) < o.hd + hd + 4)) continue;
          if (t.helipads.some((hp) => Math.hypot(hp.x - c.x, hp.z - c.z) < 10 + Math.hypot(hw, hd) * 0.8)) continue;
          const ys = [-1, 1].flatMap((a) => [-1, 1].map((b) => { const p = world(u + a * hw, v + b * hd); return heightBase(t, p.x, p.z); }));
          const y0 = Math.min(...ys), y1 = Math.max(...ys);
          if (y1 - y0 > (kind === 2 ? 2.2 : 6)) continue;
          const box: HutBox = { placeId: m.placeId, name: m.name, x: c.x, z: c.z, y: y0, yTop: y1, floor: y0, hw, hd, height: H, rot: m.rot, roof: m.roof, annex: kind };
          if (hutWaterFrac(t, box) > 0) continue;
          setHutFloor(t, box, STONE_HUTS.has(m.name) || y1 - y0 > 2);
          mine.push(box);
          t.huts.push(box);
          done = true;
          break;
        }
        if (done) break;
      }
    }
  }
}

/** 岩場・ガレ場の登山道に沿って大岩（岩陰）を置く */
function placeShelters(t: Terrain) {
  const rng = mulberry32(4242);
  for (const tr of t.trails) {
    if (tr.kind !== 'path') continue;
    let next = range(rng, 20, 60);
    for (const p of tr.pts) {
      if (p.s < next) continue;
      next = p.s + range(rng, 40, 95);
      const g = surfaceAtGround(t, p.x, p.z);
      if (!(g === S.ROCK || g === S.SCREE || p.y > 2500)) continue;
      const [gx, gz] = gradAt(t, p.x, p.z);
      const gl = Math.hypot(gx, gz);
      if (gl < 0.25) continue;
      const ux = gx / gl, uz = gz / gl;
      const r = range(rng, 1.2, 2.2);
      const x = p.x + ux * (r + 1.6), z = p.z + uz * (r + 1.6);
      if (t.huts.some((hb) => Math.hypot(hb.x - x, hb.z - z) < hb.hd + 8)) continue;
      // つづら折りでは、横にずらした先が別の折り返しの道の上になることがある
      if (trailDistAt(t, x, z) < r + 1.2) continue;
      if (graniteAt(t, x, z) > 0.3) continue;
      addShelter(t, { x, z, y: heightBase(t, x, z) + r * 0.55, r });
    }
  }
  // 横尾岩小屋跡：登りで道の右の、割れ目のある大岩（高さ約 4 m。写真から。細かい位置と形は推定）
  if (t.region.id === 'alps') {
    const [ix, iz] = [(137.691484 - t.meta.lonW) * t.meta.mLon, (t.meta.latN - 36.301542) * t.meta.mLat];
    for (const [e, s, r] of [[6.2, -0.6, 2.3], [8.6, 2.6, 1.7]] as const) addShelter(t, { x: ix + e, z: iz + s, y: heightBase(t, ix + e, iz + s) + r * 0.55, r });
  }
  for (const q of [...granitePillars(t), ...rockBlocks(t)]) addShelter(t, { x: q.x, z: q.z, y: heightBase(t, q.x, q.z) + q.r * 0.6, r: q.r, tor: { h: q.h, seed: q.seed, set: (q as { set?: number }).set } });
}

function addShelter(t: Terrain, s: Shelter) {
  const k = bucketKey(Math.floor(s.x / 64), Math.floor(s.z / 64));
  let arr = t.shelterIndex.get(k);
  if (!arr) t.shelterIndex.set(k, (arr = []));
  arr.push(t.shelters.length);
  t.shelters.push(s);
}

/** 地形ごとの、冬のいちばん深い雪（1 回だけ計算して覚えておく） */
const PEAKS = new WeakMap<Float32Array, { W: Float32Array; fast: Map<number, number> }>();
const peakOf = (t: Terrain) => { let q = PEAKS.get(t.h); if (!q) { const W = peakSnow(t); PEAKS.set(t.h, (q = { W, fast: trailMelt(t, W) })); } return q; };
/** その季節の、地点の雪の深さの見込み（m）。地形の今の雪は変えない（計画の画面で使う） */
export function snowGuess(t: Terrain, se: SeasonDef, x: number, z: number): number {
  const i = Math.max(1, Math.min(t.nz - 2, Math.round(z / t.cell))) * t.nx + Math.max(1, Math.min(t.nx - 2, Math.round(x / t.cell))), doy = dayOfYear(se.month, se.day), q = peakOf(t);
  return Math.max(snowOn(t.region.id, doy)(q.W[i], t.h[i], q.fast.get(i)), t.flags[i] & F.SNOWFIELD ? fieldSnow(t.region.id, doy) : 0);
}

/** 日付の積雪を計算する（式は snowdate.ts）。n は、出発日から数えた日 */
export function applySeason(t: Terrain, id: SeasonId, fall?: Fall, on?: OnDate) {
  t.season = withDate(withFall(seasonOf(t.region, id), fall, t.region.id), on);
  layDate(t, 0);
}
/** 山に入って n 日目の雪にする（解けた分・積もった分。日付が変わった夜に 1 回だけ） */
/** その場所の雪が消える日（マスごとに覚える） */
export function goneDay(t: Terrain, x: number, z: number): number {
  const q = peakOf(t) as { W: Float32Array; fast: Map<number, number>; gone?: Map<number, number> }, i = Math.max(0, Math.min(t.nz - 1, Math.round(z / t.cell))) * t.nx + Math.max(0, Math.min(t.nx - 1, Math.round(x / t.cell)));
  const m = (q.gone ??= new Map());
  let d = m.get(i);
  if (d === undefined) m.set(i, d = t.flags[i] & F.SNOWFIELD && t.region.id !== 'kisokoma' ? 275 : goneOn(t.region.id, q.W[i], t.h[i], q.fast.get(i) ?? 1));
  return d;
}
export function layDate(t: Terrain, n: number) {
  const se = t.season, id = se.id, doy = dayOfYear(se.month, se.day) + n, { nx, nz, h, flags, snow } = t;
  t.doy = doy;
  if (t.region.id === 'akadake') for (const b of t.blds) if (b.name === 'koori') b.hd = kooriUp(doy) < 0 ? 0.01 : 4; // 夏は氷の壁の足場がない
  const { W, fast } = peakOf(t), f = snowOn(t.region.id, doy), field = fieldSnow(t.region.id, doy);
  for (let i = 0; i < snow.length; i++) snow[i] = f(W[i], h[i]);
  for (const [i, k] of fast) snow[i] = f(W[i], h[i], k);
  if (field > 0) for (let i = 0; i < snow.length; i++) if (flags[i] & F.SNOWFIELD && snow[i] < field) snow[i] = field;
  t.water = waterOf(t.region.id, doy, n ? t.water.rain : 0);
  pondSeason(t.ponds, doy, id === 'winter', (x, z) => snowAt(t, x, z));
  // 冬の前に外すつり橋：ない時期は、沢をうめた雪（なだれの雪が 5 月下旬まで残る。推定）の上を渡る。雪がまだない 11 月などは、河原へ下りて渡る
  if (t.spans.some((s) => s.lift)) {
    t.spans = t.spans.map((s) => (s.lift ? { ...s, off: spanLifted(se, s.lift), dry: false } : s));
    for (const s of t.spans) if (s.off && s.bed) {
      const [x, z] = spanXZ(s, s.len / 2, 0), i = Math.round(x / t.cell), j = Math.round(z / t.cell);
      s.dry = snow[j * nx + i] < 0.15 && !(se.month >= 3 && se.month * 100 + se.day <= 525);
      if (s.dry) continue;
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const k = (j + b) * nx + i + a; snow[k] = Math.max(snow[k], 1.6 - 0.3 * Math.max(Math.abs(a), Math.abs(b))); }
    }
  }
  t.rev++;
}

// ---------------------------------------------------------------- 問い合わせ

const ci = (v: number, n: number) => (v < 0 ? 0 : v > n - 1 ? n - 1 : v);

const cr = (p0: number, p1: number, p2: number, p3: number, u: number) =>
  p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));

/** 格子の高さを三次補間（細かな凹凸なし） */
export function heightBase(t: Terrain, x: number, z: number): number {
  if (t.patch) {
    const y = patchHeight(t.patch, x, z);
    if (y !== null) return y;
  }
  const { nx, nz, cell, h } = t;
  const fx = clamp(x / cell, 0, nx - 1.0001), fz = clamp(z / cell, 0, nz - 1.0001);
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const u = fx - ix, v = fz - iz;
  const rows = [0, 0, 0, 0];
  for (let k = -1; k <= 2; k++) {
    const r = ci(iz + k, nz) * nx;
    rows[k + 1] = cr(h[r + ci(ix - 1, nx)], h[r + ix], h[r + ci(ix + 1, nx)], h[r + ci(ix + 2, nx)], u);
  }
  let y = cr(rows[0], rows[1], rows[2], rows[3], v);
  if (t.ridge) y += fineDelta(t.ridge, x, z);
  for (const w of t.way) y += fineDelta(w, x, z);
  if (t.sites) y = siteHeight(t.sites, x, z, y);
  if (t.myojin) y = okuHeight(x, z, taishoHeight(x, z, tasHeight(x, z, shiHeight(x, z, yokHeight(x, z, myoHeight(x, z, y))))));
  if (t.ponds) y = pondHeight(t.ponds, x, z, y);
  if (t.spans?.length) y = spanHeight(t.spans, x, z, y);
  if (t.ichi) y = stepHeight(x, z, ichiHeight(t.ichi, x, z, y));
  return t.kappa ? kappaHeight(x, z, y) : y;
}

/** 橋・桟橋の床や階段、ビジターセンターの縁側・石段・坂の上なら、その高さ */
export const bridgeWalkY = (t: Terrain, x: number, z: number) => (t.kappa && kappaWalkY(t.kappa, x, z)) ?? (t.myojin && myoWalkY(t.myojin, x, z)) ?? (t.yokoo && yokWalkY(x, z)) ?? (t.shin && (shiWalkY(x, z) ?? tasWalkY(x, z) ?? okuWalkY(x, z))) ?? (t.vc ? vcWalkY(t.vc, x, z) : null) ?? (t.spans.length ? spanWalkY(t.spans, x, z) : null);
/** 歩く急さを見るときの高さ：河童橋・明神橋の上は床の高さ（下の川原の高さで見ると、橋の両端が急な坂になる） */
export const walkBase = (t: Terrain, x: number, z: number) => bridgeWalkY(t, x, z) ?? heightBase(t, x, z);
/** 人が立つ高さ（河童橋の床・踊り場・階段の上も） */
export const standY = (t: Terrain, x: number, z: number) => bridgeWalkY(t, x, z) ?? heightAt(t, x, z);

const bilerpU8 = (arr: Uint8Array, t: Terrain, x: number, z: number) => {
  const { nx, nz, cell } = t;
  const fx = clamp(x / cell, 0, nx - 1.0001), fz = clamp(z / cell, 0, nz - 1.0001);
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const u = fx - ix, v = fz - iz;
  const i = iz * nx + ix;
  return lerp(lerp(arr[i], arr[i + 1], u), lerp(arr[i + nx], arr[i + nx + 1], u), v);
};

const bilerpF = (arr: Float32Array, t: Terrain, x: number, z: number) => {
  const { nx, nz, cell } = t;
  const fx = clamp(x / cell, 0, nx - 1.0001), fz = clamp(z / cell, 0, nz - 1.0001);
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const u = fx - ix, v = fz - iz;
  const i = iz * nx + ix;
  return lerp(lerp(arr[i], arr[i + 1], u), lerp(arr[i + nx], arr[i + nx + 1], u), v);
};

/** 細かな凹凸（m） */
export function detailAt(t: Terrain, x: number, z: number): number {
  let amp = bilerpU8(t.rough, t, x, z) / 100;
  if (t.kappa) { const s = kappaShore(x, z) ?? myoShore(x, z) ?? yokShore(x, z) ?? shiShore(x, z) ?? taishoShore(x, z) ?? tasShore(x, z) ?? okuShore(x, z) ?? azusaShore(x, z); if (s) amp *= 1 - s.k * 0.85; }
  // 穂先の細かい格子の中は、格子が岩のでこぼこを持つ
  if (t.patch) amp *= 1 - patchWeight(t.patch, x, z);
  if (t.ponds) { const s = pondShore(t.ponds, x, z); if (s) amp *= 1 - s.k * 0.85; }
  if (t.sites) amp *= siteRough(t.sites, x, z);
  if (t.spans.length) amp *= spanRough(t.spans, x, z);
  if (amp < 0.01) return 0;
  return amp * (0.62 * t.noiseA(x / 9.5, z / 9.5) + 0.38 * t.noiseB(x / 3.3, z / 3.3));
}

function craterAt(t: Terrain, x: number, z: number): number {
  let d = 0;
  for (const c of t.craters) {
    const dx = x - c.x, dz = z - c.z, r2 = c.r * c.r, q = dx * dx + dz * dz;
    if (q < r2) d -= c.depth * (1 - q / r2);
  }
  return d;
}

/** 足もとの高さ（描画の細かい地形と同じ） */
export function heightAt(t: Terrain, x: number, z: number): number {
  return heightBase(t, x, z) + detailAt(t, x, z) + (t.craters.length ? craterAt(t, x, z) : 0);
}

/** なめらかな勾配（dh/dx, dh/dz）。細かな凹凸は含めない（崩落のくぼみは含める） */
export function gradAt(t: Terrain, x: number, z: number): [number, number] {
  // 槍ヶ岳の山頂の岩場（幅 4.4 m）の上は細かく測る。±3 m で測ると両側の崖を拾い、平らな岩場が急斜面になってしまう
  const e = t.yari && Math.abs(x - t.yari.x) < 12 && Math.abs(z - t.yari.z) < 12 && topDist(t.yari, x, z) < -0.15 ? 0.6 : 3;
  const hb = (px: number, pz: number) => heightBase(t, px, pz) + (t.craters.length ? craterAt(t, px, pz) : 0);
  return [(hb(x + e, z) - hb(x - e, z)) / (2 * e), (hb(x, z + e) - hb(x, z - e)) / (2 * e)];
}
export const slopeAt = (t: Terrain, x: number, z: number) => Math.hypot(...gradAt(t, x, z));
export const signalAt = (t: Terrain, x: number, z: number) => bilerpU8(t.signal, t, x, z) / 255;
export const exposureAt = (t: Terrain, x: number, z: number) => bilerpU8(t.exposure, t, x, z) / 255;
export const snowAt = (t: Terrain, x: number, z: number) => bilerpF(t.snow, t, x, z);

/** 面の向き（細かな凹凸を含む。落石の跳ね返り用） */
export function normalAt(t: Terrain, x: number, z: number): [number, number, number] {
  const e = 0.6;
  const gx = (heightAt(t, x + e, z) - heightAt(t, x - e, z)) / (2 * e);
  const gz = (heightAt(t, x, z + e) - heightAt(t, x, z - e)) / (2 * e);
  const L = Math.hypot(gx, 1, gz);
  return [-gx / L, 1 / L, -gz / L];
}

function forTrailPtsNear(t: Terrain, x: number, z: number, rb: number, fn: (ti: number, pi: number, p: TrailPt) => void) {
  const bx = Math.floor(x / BUCKET), bz = Math.floor(z / BUCKET);
  for (let dz = -rb; dz <= rb; dz++) for (let dx = -rb; dx <= rb; dx++) {
    const a = t.trailIndex.get(bucketKey(bx + dx, bz + dz));
    if (a) for (const [ti, pi] of a) fn(ti, pi, t.trails[ti].pts[pi]);
  }
}

/** 半径 r（m、最大 45）の中にある登山道の点（道の番号と点の番号） */
export function trailPtsNear(t: Terrain, x: number, z: number, r: number): [number, number][] {
  const out: [number, number][] = [];
  forTrailPtsNear(t, x, z, Math.ceil(r / BUCKET), (ti, pi, p) => { if (Math.hypot(p.x - x, p.z - z) < r) out.push([ti, pi]); });
  return out;
}

export interface TrailHit {
  trail: Trail;
  index: number;
  dist: number;
  pt: TrailPt;
  /** いちばん近い区間の始めの点の番号 */
  seg: number;
}

/** 穂先の道（登り専用・下り専用）の上とみなす高さの差（m）。ジグザグの道は上と下の段が近いので、高さもそろう段だけ。
 * 自動歩行は角を少し内側へ切るので、道の中心線から 2 m ほど外れて岩棚の上の方を歩くこともある */
export const WAY_DY = 2.6;

/** 近くの登山道（線分）までの正確な距離。16 m 以上離れていれば null。
 * level のときは、穂先の道は高さもそろう段だけを見る（足もとの判定用。道までの距離・道迷いは水平の距離のまま） */
function nearTrailExact(t: Terrain, x: number, z: number, level = false): TrailHit | null {
  let best: TrailHit | null = null;
  let y0 = NaN;
  forTrailPtsNear(t, x, z, 1, (ti, pi) => {
    const tr = t.trails[ti], p = tr.pts[pi], q = tr.pts[Math.min(tr.pts.length - 1, pi + 1)];
    const ex = q.x - p.x, ez = q.z - p.z, L2 = ex * ex + ez * ez;
    const u = L2 > 0 ? clamp(((x - p.x) * ex + (z - p.z) * ez) / L2, 0, 1) : 0;
    const d = Math.hypot(p.x + ex * u - x, p.z + ez * u - z);
    // 穂先の道は、真上・真下の岩壁から見ると近くても、高さが違えば道の上ではない
    if (level && tr.oneway && d < 16) {
      if (y0 !== y0) y0 = heightBase(t, x, z);
      const tol = WAY_DY + d * 0.3;
      // ハシゴは岩の段（崖）にかかるので、下の端から上の端までの高さのどこでも
      if (p.feat === 'ladder' && q.feat === 'ladder') {
        if (y0 < Math.min(p.y, q.y) - tol || y0 > Math.max(p.y, q.y) + tol) return;
      } else if (Math.abs(y0 - (p.y + (q.y - p.y) * u)) > tol) return;
    }
    if (!best || d < best.dist) best = { trail: tr, index: u > 0.5 ? Math.min(tr.pts.length - 1, pi + 1) : pi, dist: d, pt: u > 0.5 ? q : p, seg: pi };
  });
  const b = best as TrailHit | null;
  return b && b.dist < 16 ? b : null;
}

/** 登山道までの距離（m）。近くは線分までの正確な距離、遠くは格子の値 */
export function trailDistAt(t: Terrain, x: number, z: number): number {
  const hit = nearTrailExact(t, x, z);
  return hit ? hit.dist : Math.max(16, bilerpF(t.trailDist, t, x, z));
}

function surfaceAtGround(t: Terrain, x: number, z: number): SurfaceId {
  const ix = ci(Math.round(x / t.cell), t.nx), iz = ci(Math.round(z / t.cell), t.nz);
  return t.ground[iz * t.nx + ix] as SurfaceId;
}

export interface Ground {
  surf: SurfaceId;
  /** 道の上（雪に埋もれていても） */
  onTrail: boolean;
  chain: boolean;
  /** ハシゴの上（槍の穂先など） */
  ladder: boolean;
  /** ハシゴの上か、その両端（取り付き・踊り場） */
  nearLadder: boolean;
  /** 一方通行の道（槍の穂先の登り専用・下り専用）の上なら、進む向きと道の名前 */
  way: { dx: number; dz: number; name: string } | null;
  road: boolean;
  /** 積雪（m） */
  snow: number;
  /** 崩落したところ */
  crater: boolean;
  /** 砂走り */
  sand: boolean;
  /** 木道の上 */
  board: boolean;
}

/** 足もとの様子 */
export function groundAt(t: Terrain, x: number, z: number): Ground {
  const hit = nearTrailExact(t, x, z, true);
  // 槍の穂先の道（登り専用・下り専用）は、岩壁につけたペンキの印の幅だけ。ハシゴは幅 45 cm なので、
  // 中心から 0.75 m まで（2 本のハシゴの間の急な岩は、どちらの道でもない）
  const way = !!hit && !!hit.trail.oneway;
  const P0 = hit?.trail.pts;
  const onLadderSeg = !!hit && P0![hit.seg].feat === 'ladder' && P0![Math.min(P0!.length - 1, hit.seg + 1)].feat === 'ladder';
  const onTrail = !!hit && hit.dist < (way ? (onLadderSeg ? 0.75 : 1.3) : 2.5);
  const snow = snowAt(t, x, z);
  const crater = t.craters.some((c) => Math.hypot(x - c.x, z - c.z) < c.r);
  let surf: SurfaceId;
  if (crater) surf = S.SCREE;
  else if (snow > 0.12) surf = S.SNOW;
  else if (onTrail) surf = hit!.trail.kind === 'path' ? (hit!.pt.chain ? (hit!.pt.rock ? S.ROCK : S.CHAIN) : S.TRAIL) : S.ROAD;
  else surf = surfaceAtGround(t, x, z);
  const P = hit?.trail.pts;
  const ladder = !!hit && hit.dist < (way ? 0.75 : 1.5) && onLadderSeg;
  const nearLadder = !!hit && hit.dist < 1.5 && (P![hit.seg].feat === 'ladder' || P![Math.min(P!.length - 1, hit.seg + 1)].feat === 'ladder');
  let wayDir: Ground['way'] = null;
  if (hit && hit.trail.oneway && hit.dist < 1.2 && hit.seg >= 2 && hit.seg <= P!.length - 4) {
    const a = P![hit.seg], b = P![hit.seg + 1];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    if (l > 1e-6) wayDir = { dx: (b.x - a.x) / l, dz: (b.z - a.z) / l, name: hit.trail.name };
  }
  return { surf, onTrail, chain: onTrail && hit!.pt.chain, ladder, nearLadder, way: wayDir, road: onTrail && hit!.trail.kind !== 'path', snow, crater, sand: onTrail && !!hit!.pt.sand, board: onTrail && hit!.pt.feat === 'board' };
}

/** 槍の穂先の岩壁：穂先のまわりの急な岩（3112 m より上。山頂の岩場は除く）。道（ペンキの印）を外れては登り下りできない */
export function spireWallAt(t: Terrain, x: number, z: number): boolean {
  const Y = t.yari;
  if (!Y || Math.abs(x - Y.x) > 95 || Math.abs(z - Y.z) > 95) return false;
  if (heightBase(t, x, z) < Y.y - 68 || topDist(Y, x, z) < 0) return false;
  const e = 1.5;
  const gx = (heightBase(t, x + e, z) - heightBase(t, x - e, z)) / (2 * e);
  const gz = (heightBase(t, x, z + e) - heightBase(t, x, z - e)) / (2 * e);
  return Math.hypot(gx, gz) > 0.75;
}

/** 足もとの地表（道の上なら登山道・鎖場） */
export const surfaceAt = (t: Terrain, x: number, z: number): SurfaceId => groundAt(t, x, z).surf;

export const inField = (t: Terrain, x: number, z: number, m = 0) => x >= m && z >= m && x <= t.width - m && z <= t.depth - m;

export function nearestTrail(t: Terrain, x: number, z: number): TrailHit {
  const near = nearTrailExact(t, x, z);
  if (near) return near;
  for (let rb = 2; rb <= 24; rb += 2) {
    let best: TrailHit | null = null;
    forTrailPtsNear(t, x, z, rb, (ti, pi, p) => {
      const d = Math.hypot(p.x - x, p.z - z);
      if (!best || d < best.dist) best = { trail: t.trails[ti], index: pi, dist: d, pt: p, seg: pi };
    });
    if (best && (best as TrailHit).dist < (rb - 1) * BUCKET) return best;
  }
  let best: TrailHit | null = null;
  for (const tr of t.trails) for (let i = 0; i < tr.pts.length; i++) {
    const d = Math.hypot(tr.pts[i].x - x, tr.pts[i].z - z);
    if (!best || d < best.dist) best = { trail: tr, index: i, dist: d, pt: tr.pts[i], seg: i };
  }
  return best!;
}

/** 近くの大岩 */
export function sheltersNear(t: Terrain, x: number, z: number, r: number): Shelter[] {
  const out: Shelter[] = [];
  const b = Math.ceil(r / 64);
  const bx = Math.floor(x / 64), bz = Math.floor(z / 64);
  for (let dz = -b; dz <= b; dz++) for (let dx = -b; dx <= b; dx++) {
    for (const i of t.shelterIndex.get(bucketKey(bx + dx, bz + dz)) ?? []) {
      const s = t.shelters[i];
      if (Math.hypot(s.x - x, s.z - z) < r + s.r) out.push(s);
    }
  }
  return out;
}

/** 範囲の端から m 以上内側にある、いちばん近い登山道の点（r m 以内） */
export function nearestTrailInside(t: Terrain, x: number, z: number, r: number, m = 8, y?: number): { x: number; z: number; y: number } | null {
  let best: { x: number; z: number; y: number } | null = null, bd = r;
  for (const tr of t.trails) for (const q of tr.pts) {
    if (q.x < m || q.z < m || q.x > t.width - m || q.z > t.depth - m) continue;
    // 高さ y を渡したときは高さの差も数える（ハシゴの上と下の踊り場を取り違えない）
    const d = y === undefined ? Math.hypot(q.x - x, q.z - z) : Math.hypot(q.x - x, q.z - z, (q.y - y) * 1.5);
    if (d < bd) { bd = d; best = { x: q.x, z: q.z, y: q.y }; }
  }
  return best;
}

/** 画面に出す高さ（m）：公表値があればそれ、なければ地形の高さ */
export const altOf = (p: Place) => Math.round(p.alt ?? p.y);

/** 近くの小屋（練習の山では、町の建物も） */
export const hutsNear = (t: Terrain, x: number, z: number, r: number) => {
  const near = t.huts.filter((hb) => Math.hypot(hb.x - x, hb.z - z) < r + hb.hd + hb.hw);
  return t.blds.length ? near.concat(bldsNear(t, x, z, r).filter((hb) => hb.label !== 'open' && hb.label !== 'gate')) : near;
};

/** 点を小屋の箱の座標へ（u：幅の向き、v：長さの向き） */
export function hutLocal(hb: HutBox, x: number, z: number): [number, number] {
  const dx = x - hb.x, dz = z - hb.z;
  const s = Math.sin(hb.rot), c = Math.cos(hb.rot);
  return [dx * c - dz * s, dx * s + dz * c];
}

export const insideHut = (hb: HutBox, x: number, z: number, m = 0) => {
  const [u, v] = hutLocal(hb, x, z);
  if (Math.abs(u) >= hb.hw + m || Math.abs(v) >= hb.hd + m) return false;
  // L 字の棟の、建物のない角
  return !hb.block?.def.nook?.some(([a, b, c, d]) => (a <= -hb.hw + 0.1 || u > a + m) && (b >= hb.hw - 0.1 || u < b - m) && (c <= -hb.hd + 0.1 || v > c + m) && (d >= hb.hd - 0.1 || v < d - m));
};

/** 細い柱・丸い物（柱・杭・灯籠など）：当たりは丸で見る */
export const isPost = (hb: HutBox) => hb.label === 'statue' && hb.hw === hb.hd && hb.hw < 0.6;

/** 崩落：地形をえぐる（高さの格子は変えず、くぼみを足す） */
export function digCrater(t: Terrain, x: number, z: number, r: number, depth: number) {
  t.craters.push({ x, z, r, depth });
  t.rev++;
}

/** やり直し用の複製（崩落のくぼみを元に戻す） */
export function cloneTerrain(t: Terrain): Terrain {
  // 積雪は季節で書き換えるので、元の地形と分ける（同じ配列のままだと、確認モードで冬にしたあと夏に戻しても雪が残った）
  // 池は岸の形ごと共有しているので、雪の下か・水がどれだけ減ったかを、この地形の日付に合わせ直す（冬を見たあと夏に戻すと、池が消えたままだった）
  pondSeason(t.ponds, t.doy ?? dayOfYear(t.season.month, t.season.day), t.season.id === 'winter', (x, z) => snowAt(t, x, z));
  return { ...t, snow: t.snow.slice(), craters: [], rev: t.rev + 1 };
}

/** 経度・緯度 */
export const fromLonLat = (t: Terrain, lon: number, lat: number): [number, number] => [(lon - t.meta.lonW) * t.meta.mLon, (t.meta.latN - lat) * t.meta.mLat];
export function lonLat(t: Terrain, x: number, z: number): [number, number] {
  return [t.meta.lonW + x / t.meta.mLon, t.meta.latN - z / t.meta.mLat];
}

export const placeById = (t: Terrain, id: string) => t.places.find((p) => p.id === id);
export const placeByName = (t: Terrain, name: string) => t.places.find((p) => p.name === name || p.id === name);
