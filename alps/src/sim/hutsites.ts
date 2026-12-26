// 山小屋の棟・テラス・ヘリポートの表（実物の位置に合わせる）。
// 位置・外形・向き：国土地理院の建物の外形（hutgsi.ts、data/sources/hut-buildings.json）と、シームレス空中写真で屋根を見て決めた。
// 空中写真は建物の外形・登山道のデータと 2〜10 m ずれる所があるので、外形データの側（登山道と同じ座標）に寄せてある。
// 階数・入口・壁と屋根の色・テラス：山行記録の写真を見て決めた。根拠と確かさは data/sources/huts.json。
// 階の高さ（2.7 m）、屋根の傾き、窓の並びは推定
import { HUT_GSI } from './hutgsi.ts';
import type { FujiLook } from './fujihuts.ts';

export type Rgb = [number, number, number];

export interface SiteBlock {
  /** 表の基準点から東へ・南へ（m） */
  e: number;
  s: number;
  /** 長さ・幅（m）と、長い辺の方位（北から時計回り、度） */
  L: number;
  W: number;
  az: number;
  /** 入口の階から上の階数 */
  fl: number;
  main?: boolean;
  /** 棟の向き。L：長い辺に沿う（既定）、W：短い辺に沿う */
  ridge?: 'L' | 'W';
  /** 片流れ（低い軒の側の方位）・平らな屋根 */
  shed?: number;
  flat?: boolean;
  /** 屋根の傾き（tan） */
  pitch?: number;
  /** 正面（扉と看板）の方位。なければ登山道と地面から決める */
  front?: number;
  /** 斜面の低い側に、入口の階より下の階をいくつまで足すか */
  below?: number;
  /** 入口の階の床の標高（m）。山側を大きく切って建てた棟だけ。なければ床の中のいちばん高い地面から決める */
  y?: number;
  /** 下の階のために山側を掘り込める深さ（m） */
  dig?: number;
  wall?: Rgb;
  roof?: Rgb;
  /** 小さな物置・トイレ */
  small?: boolean;
  /** 名前の看板を付ける棟（なければ本館） */
  board?: boolean;
  /** L 字の棟の、建物のない角（棟のまん中から、幅の向き u0, u1・長さの向き v0, v1、m）。中へ歩いて入れる */
  nook?: [number, number, number, number][];
  /** 棟の役（style: 'route' の描き分け。render/routehuts.ts） */
  part?: string;
  // ---- ここから下は、棟ごとに作り分ける小屋（HutSite.style）だけ。描き方は render/yarisanso.ts
  /** 壁の材：panel 平らなパネル・board 横板・vboard 縦板・tin トタン・block コンクリートブロック */
  mat?: 'panel' | 'board' | 'vboard' | 'tin' | 'block';
  /** 寄棟：斜めに落とす端（L+ は az の向きの端、L- は反対の端）。both で長さと幅が近ければ方形 */
  hip?: 'L+' | 'L-' | 'both';
  /** false は扉なし（渡り・裾屋根など）。glass は暗いガラスの引き戸 */
  door?: false | 'glass';
  /** 窓：band 上の階に間をつめて並べる・high 軒下の小さな窓・none なし・数 正面だけに並べる。なければ 2.6 m ごと */
  win?: 'band' | 'high' | 'none' | number;
  /** 石垣を見せず、壁を地面まで下ろす */
  skirt?: boolean;
  /** 壁の高さ（m）。なければ階の数から */
  h?: number;
  /** 平らな屋根が、白っぽい波板のような板 */
  sheet?: boolean;
  /** az の向きの端の、床の下が開いた物置になっている長さ（m） */
  open?: number;
  /** 軒先の白っぽい雨どい */
  gutter?: boolean;
  /** 建物に付く小さな造り：porch 玄関・bay 張り出し部屋と階段室・lean 風よけの差し掛け・tanks 貯水タンクの列 */
  bit?: 'porch' | 'bay' | 'lean' | 'tanks';
  /** 富士山の小屋の材と形（style: 'fuji'。sim/fujihuts.ts） */
  fj?: FujiLook;
  /** 本館の床との差（m。富士山の小屋） */
  dy?: number;
}

export interface SiteDeck {
  e: number;
  s: number;
  L: number;
  W: number;
  az: number;
  /** wood 板張り・stone 石畳・yard 砂利とコンクリートの広場・gravel 砂利のまま（テーブルだけ）・stilt 地面をならさず、柱で支える板のデッキ */
  kind: 'wood' | 'stone' | 'yard' | 'gravel' | 'stilt';
  /** 整地する範囲を、ふちから内へどれだけ縮めるか（m）。すぐ外が急な斜面の所 */
  inset?: number;
  /** 床の高さ：本館の入口の階から（m）。既定は -0.15 */
  dy?: number;
  /** 手すりを付けない */
  rail?: false;
  /** テーブルを並べない */
  bare?: boolean;
  /** ふちの下を、石垣でなく板で隠す（地面に近い低いデッキ） */
  skirt?: boolean;
}

/** 庭のふちの 1 辺：wall 石垣（外が低い）・rope 石垣の上に杭と綱・bank 外が高く、石垣で受ける・open 出入り口・step 石段の両わき・hid 建物の下 */
export type YardEdge = 'wall' | 'rope' | 'bank' | 'open' | 'step' | 'hid';
/** 庭に置く物。向き az は長い辺の方位。table 長いす付きのテーブル・bench 背もたれのない長いす・back 背もたれつき・sign 名前の案内板（az から右 90° が読む面）・dial 方位盤 */
export interface YardGood { k: 'table' | 'bench' | 'back' | 'sign' | 'dial'; e: number; s: number; az: number; L?: number }
/** 石垣で囲んだ庭（長方形でない前庭）。座標は小屋の基準点から東・南へ（m） */
export interface SiteYard {
  /** 庭の面の標高（m） */
  y: number;
  /** ふち（右回り）。3 つ目は、その点から次の点までの辺の種類 */
  poly: [number, number, YardEdge][];
  /** 庭へ上がる石段：上の端と下の端のまん中、幅（m） */
  steps?: { top: [number, number]; foot: [number, number]; w: number };
  goods: YardGood[];
}

export interface HutSite {
  /** 基準点 */
  lat: number;
  lon: number;
  /** 壁の種類：log 丸太・board 横板張り・metal 金属や塗り壁 */
  kind: 'log' | 'board' | 'metal';
  wall: Rgb;
  trim: Rgb;
  roof: Rgb;
  blocks: SiteBlock[];
  decks?: SiteDeck[];
  yard?: SiteYard;
  /** 屋根の重石 */
  weights?: boolean;
  /** 貯水タンクを並べる（棟の番号） */
  tanks?: number;
  /** 屋根に太陽光パネルを載せる棟の番号 */
  solar?: number[];
  /** 棟ごとに材と屋根の形を作り分ける小屋（sanso は render/yarisanso.ts、route は render/routehuts.ts、fuji は render/fujihuts.ts、takao は render/takaohuts.ts） */
  style?: 'sanso' | 'route' | 'fuji' | 'takao';
}

const WHITE: Rgb = [232, 228, 218], DARK: Rgb = [58, 46, 40], ALU: Rgb = [198, 200, 202];

/** 写真で形を確かめた小屋 */
const DETAILED: Record<string, HutSite> = {
  // 稜線に沿って南北 85 m。増築を重ねて、棟ごとに壁の材と色がちがう：本館だけサーモン色に塗ったパネル、ほかはオレンジ寄りの茶の板壁、
  // 南の端はこげ茶のトタン。屋根はどれも明るい赤の金属（別館がいちばん濃い）。入口は東（登山道の側）。いちばん北の高い棟（別館）は冬期小屋。
  // 色は 2023〜2026 年の写真を砂利の灰色にそろえて読んだ値。床と軒の高さ・小さな棟の用途・西の面は推定（根拠は data/sources/huts.json）
  槍ヶ岳山荘: {
    lat: 36.3408, lon: 137.64565, kind: 'metal', wall: [200, 104, 86], trim: ALU, roof: [206, 80, 72], solar: [1, 3], style: 'sanso',
    blocks: [
      { e: 9.5, s: -20, L: 17, W: 10, az: 20, fl: 2, main: true, front: 110, pitch: 0.3, y: 3080.5, mat: 'panel', win: 'band', door: false, gutter: true }, // 本館
      { e: 4, s: -2, L: 21, W: 12, az: 20, fl: 2, front: 110, pitch: 0.28, y: 3079.3, mat: 'board', hip: 'L-', skirt: true, door: false, gutter: true, wall: [170, 106, 76] }, // 南館
      { e: 14, s: -35, L: 14, W: 10.8, az: 19, fl: 1, front: 109, pitch: 0.28, y: 3082.2, mat: 'board', hip: 'L+', skirt: true, door: false, wall: [170, 106, 76], roof: [200, 102, 84] }, // 北館
      { e: -2, s: -30.5, L: 26, W: 9.6, az: 15, fl: 2, pitch: 0.3, below: 1, mat: 'board', hip: 'L+', wall: [170, 106, 76], roof: [204, 92, 76] }, // 西館
      { e: -5, s: -12.5, L: 9.5, W: 6, az: 98, fl: 1, pitch: 0.25, mat: 'board', wall: [170, 106, 76] }, // トイレ棟
      { e: -6.5, s: 1.5, L: 9, W: 6, az: 20, fl: 1, pitch: 0.2, below: 1, shed: 290, mat: 'vboard', wall: [160, 98, 80] }, // 南館の西の低い棟
      { e: 12.3, s: -51.5, L: 16.5, W: 7, az: 91, fl: 2, pitch: 0.3, y: 3086.3, mat: 'vboard', win: 'high', wall: [172, 96, 66], roof: [194, 62, 52] }, // 別館（冬期小屋）
      { e: 3.9, s: 20.5, L: 9, W: 5.8, az: 2, fl: 1, pitch: 0.3, mat: 'vboard', hip: 'both', skirt: true, wall: [160, 98, 80] }, // 南の端の棟
      { e: 24, s: -46.2, L: 12.5, W: 4.6, az: 32, fl: 1, small: true, front: 122, mat: 'board', win: 2, open: 3.2, wall: [164, 92, 64] }, // 北館の北東の細長い棟。北東の端の下は開いた物置
      { e: -3, s: 41.5, L: 5.5, W: 4.5, az: 8, fl: 1, small: true, y: 3069.6, mat: 'board', hip: 'both', win: 'none', wall: [185, 112, 82] }, // 外トイレ
      { e: -8.5, s: 63, L: 5, W: 4.6, az: 12, fl: 1, small: true, y: 3073.1, mat: 'board', win: 1, wall: [185, 112, 82] },
      { e: 23.7, s: -37.2, L: 9, W: 4, az: 37, fl: 1, small: true, front: 127, mat: 'board', hip: 'both', win: 3, wall: [164, 97, 70] }, // 診療所。実物は 3 m 東（道に近すぎるので寄せてある）
      { e: -7.1, s: -42.5, L: 9.6, W: 4.5, az: 96, fl: 1, pitch: 0.25, mat: 'board', wall: [170, 106, 76] }, // 西館の北西の張り出し
      { e: 17, s: -45, L: 6, W: 2.7, az: 0, fl: 1, small: true, h: 3.6, y: 3084.9, mat: 'board', win: 'none', door: false, wall: [206, 158, 104] }, // 北館と別館の渡り（階段室）
      { e: 21.6, s: -53, L: 2.6, W: 2.6, az: 1, fl: 1, small: true, y: 3086.2, mat: 'vboard', win: 'none', wall: [172, 96, 66], roof: [194, 62, 52] }, // 別館の下屋
      { e: 0.1, s: 9.1, L: 12, W: 4.5, az: 110, fl: 1, small: true, shed: 200, pitch: 0.25, skirt: true, mat: 'tin', win: 'none', door: false, wall: [130, 78, 62] }, // 南館の南の裾屋根
      { e: 7.1, s: 12.6, L: 6.5, W: 2.6, az: 0, fl: 1, small: true, shed: 90, skirt: true, mat: 'tin', win: 'none', door: false, wall: [130, 78, 62] }, // 南館と南の端の棟の渡り
      { e: 15.3, s: 21.9, L: 4.3, W: 4.3, az: 0, fl: 1, small: true, y: 3073.5, flat: true, mat: 'block', win: 'none', wall: [128, 128, 125] }, // 道の東の石の小屋
      { e: 4.2, s: 26.9, L: 4, W: 5, az: 0, fl: 1, small: true, y: 3073.9, mat: 'tin', win: 'none', wall: [130, 52, 50] }, // 赤いトタンの物置
      { e: 5.4, s: -33, L: 16, W: 2.8, az: 17, fl: 1, small: true, flat: true, y: 3082.2, mat: 'block', win: 'none', door: false, wall: [150, 146, 140], roof: [186, 184, 180] }, // 北館と西館のあいだの中庭の、灰色の平らな屋根（通路と見た。推定）
      { e: 12.9, s: -5.3, L: 2.4, W: 2.6, az: 110, fl: 1, small: true, front: 20, pitch: 0.42, y: 3078.05, mat: 'board', win: 'none', door: 'glass', skirt: true, wall: [150, 88, 64] }, // 南館の東の壁に付く、切妻の小屋（本館との間）
      { e: -7.85, s: -38.2, L: 5.5, W: 4.3, az: 96, fl: 1, small: true, flat: true, sheet: true, y: 3082.2, h: 3.1, skirt: true, mat: 'board', win: 'none', door: false, wall: [170, 106, 76], roof: [202, 214, 220] }, // 西館の張り出しの南の、青白い平らな屋根（壁と用途は推定）
      { e: 8.6, s: -46.7, L: 6, W: 2.5, az: 91, fl: 1, small: true, flat: true, sheet: true, y: 3085.6, h: 2.1, mat: 'block', win: 'none', door: false, wall: [176, 170, 156], roof: [220, 212, 190] }, // 別館の南の、白っぽい平らな屋根（真上の写真だけ。高さと用途は推定）
      { e: 13.2, s: -46.7, L: 2.8, W: 2.6, az: 91, fl: 1, small: true, flat: true, sheet: true, y: 3085.6, h: 2.4, mat: 'panel', win: 'none', door: false, wall: [214, 212, 204], roof: [236, 236, 230] }, // その東の、いちばん白い所
      // 本館の正面に付く造り（床は本館と同じ高さ）と、南館の前の貯水タンク
      { e: 15.3, s: -18.9, L: 3, W: 1.7, az: 20, fl: 1, small: true, front: 110, y: 3080.45, bit: 'porch', board: true },
      { e: 14.45, s: -13.75, L: 3.8, W: 3.6, az: 20, fl: 1, small: true, front: 110, y: 3080.5, bit: 'bay' },
      { e: 18.8, s: -25.7, L: 8.4, W: 3.4, az: 20, fl: 1, small: true, front: 110, y: 3080.3, bit: 'lean' },
      { e: 11, s: 2.9, L: 10.6, W: 1.7, az: 21, fl: 1, small: true, front: 111, bit: 'tanks' },
    ],
    decks: [
      { e: 19.6, s: -19.7, L: 18, W: 7.8, az: 22, kind: 'yard', dy: -0.35, inset: 1.7, rail: false, bare: true },
      { e: 18.1, s: 2.8, L: 10.5, W: 3, az: 16, kind: 'gravel', dy: -3.6, inset: 0.8, rail: false },
      // 南の端の棟の西と南を囲む、柱で支えた板のデッキ（筋かいの手すり）。山行記録の写真のメモと真上の写真から。広さと高さは推定
      { e: 0.1, s: 24.6, L: 8.7, W: 1.6, az: 2, kind: 'stilt', dy: -8.2 },
      { e: 1.2, s: 26.95, L: 4, W: 1, az: 0, kind: 'stilt', dy: -8.2 },
      { e: 2.4, s: 29.9, L: 1.9, W: 6, az: 0, kind: 'stilt', dy: -8.2 },
    ],
  },
  // 山頂の北の、崖の上の狭い棚。茶色の横板張りの 2 階建てで、入口は北東（テラスの側）。北の棟は高い石垣の上
  北穂高小屋: {
    lat: 36.30375, lon: 137.65275, kind: 'board', wall: [112, 74, 54], trim: [104, 66, 48], roof: [158, 62, 56], weights: true, tanks: 1,
    blocks: [
      { e: 3.5, s: -5.5, L: 14, W: 7.5, az: 145, fl: 2, main: true, shed: 55, pitch: 0.22, front: 55, below: 1 },
      { e: -3, s: -16.2, L: 12.4, W: 6.5, az: 145, fl: 2, shed: 55, pitch: 0.22, below: 1 },
      { e: 9.5, s: 13.5, L: 9, W: 6, az: 173, fl: 1, pitch: 0.3 },
      { e: 2.5, s: 19, L: 8.5, W: 5.5, az: 32, fl: 1, small: true, pitch: 0.3, y: 3095.2 },
    ],
    decks: [{ e: 11.5, s: -6.5, L: 15, W: 5, az: 145, kind: 'gravel', bare: true }],
  },
  // 白出のコルに南北 47 m。赤茶の丸太風の壁に赤い屋根の 2 階建て。東の正面に石畳の広場とテラス。北東の石垣の上は冬期小屋
  穂高岳山荘: {
    lat: 36.29368, lon: 137.64762, kind: 'log', wall: [124, 66, 50], trim: [74, 62, 58], roof: [168, 48, 44], solar: [1],
    blocks: [
      { e: -2.3, s: 1, L: 32, W: 11.5, az: 0, fl: 2, main: true, front: 90, pitch: 0.32, below: 1 },
      { e: -0.3, s: 24.5, L: 15, W: 13.5, az: 0, fl: 2, front: 90, pitch: 0.32, below: 1 },
      { e: -13.3, s: -11.5, L: 11.5, W: 4.4, az: 179, fl: 1, pitch: 0.25 },
      { e: 7.6, s: -16, L: 10.5, W: 7, az: 149, fl: 1, pitch: 0.4, wall: [120, 72, 58] },
      { e: -10.5, s: 27, L: 10, W: 4, az: 1, fl: 1, pitch: 0.25 },
    ],
    decks: [
      { e: 9.3, s: 2.5, L: 32, W: 11.6, az: 0, kind: 'stone', rail: false, bare: true }, // 石畳は約 32×12 m（空中写真）。東のふちの石積みと丸い席は hutgoods.ts
      { e: 11.5, s: 25, L: 8, W: 6, az: 0, kind: 'wood' },
    ],
  },
  // 北穂の南斜面を切った段に建つ。明るい茶の横板張りに赤い屋根、谷へ妻を向けた 3 階建て。谷側に長いテラス。
  // テラスの面は約 2,343 m（DEM5A）。1 階はテラスの高さで山側は掘り込み、2 階が山側の地面に近い。床の標高 2,346 m は 1 階＋2.7 m
  涸沢小屋: {
    lat: 36.29555, lon: 137.66058, kind: 'board', wall: [168, 108, 68], trim: [120, 60, 50], roof: [160, 66, 68],
    blocks: [
      { e: -5.8, s: 2.8, L: 16, W: 14.5, az: 117, fl: 2, main: true, front: 117, pitch: 0.6, below: 1, y: 2346, dig: 3 },
      { e: 3.5, s: -8.5, L: 12, W: 8.5, az: 117, fl: 1, pitch: 0.45, below: 1, y: 2346, dig: 3 },
      { e: -19.5, s: 11, L: 8, W: 5.5, az: 50, fl: 1, pitch: 0.35, below: 1, y: 2350 },
      { e: 12.3, s: -11.7, L: 7, W: 2.6, az: 107, fl: 1, small: true, front: 197, pitch: 0.3, y: 2343.25, wall: [214, 208, 196], roof: [58, 148, 206] }, // 東の端の、青い屋根の売店
    ],
    // テラスは東の端で幅 10 m ほどに広がる（空中写真）。机の並びは hutgoods.ts
    decks: [{ e: 10.7, s: 4.6, L: 36.5, W: 5.8, az: 50, kind: 'wood', dy: -2.85, bare: true }, { e: 17.2, s: -5.6, L: 13.5, W: 3.8, az: 50, kind: 'wood', dy: -2.85, bare: true }],
  },
  // モレーンの上。赤みのある茶の板張りに赤い屋根、低い石積み。北のテラスは広い。北西の離れは山岳相談所などの石積みの棟
  涸沢ヒュッテ: {
    lat: 36.2939, lon: 137.663, kind: 'board', wall: [160, 88, 58], trim: WHITE, roof: [150, 62, 60],
    blocks: [
      { e: 21, s: 17.5, L: 20, W: 12, az: 142, fl: 1, main: true, front: 322, pitch: 0.35, below: 1 },
      { e: -2, s: 24.5, L: 27, W: 9.5, az: 158, fl: 2, pitch: 0.35, below: 1 },
      { e: 36.5, s: 2.5, L: 22, W: 9, az: 145, fl: 1, pitch: 0.3, below: 1, y: 2304.2 },
      { e: 29.2, s: 14.3, L: 9.6, W: 3.6, az: 142, fl: 1, small: true, front: 52, shed: 232, pitch: 0.16, wall: [176, 104, 70], roof: [176, 74, 72] }, // 本館とテラスのあいだの細長い売店
      { e: 11, s: 32, L: 11, W: 6, az: 50, fl: 1, pitch: 0.3 },
      { e: 34.5, s: 26.5, L: 21, W: 6, az: 38, fl: 1, pitch: 0.3, below: 1 },
      { e: -32.9, s: -29.2, L: 13, W: 8.8, az: 143, fl: 1, flat: true, wall: [112, 104, 96], roof: [84, 84, 94] },
    ],
    // 一段高い板の台（北東の棟の前）、広いテラス、売店の前。机の並びは hutgoods.ts
    decks: [
      { e: 29.6, s: 2.9, L: 22, W: 2.8, az: 145, kind: 'wood', dy: 0.22, inset: 0.6, rail: false, bare: true },
      { e: 21.5, s: 0, L: 25, W: 11, az: 55, kind: 'wood', bare: true },
      { e: 31.7, s: 8.8, L: 15, W: 6.2, az: 145, kind: 'wood', rail: false, bare: true },
    ],
  },
  // 稜線の少し東寄り。濃い茶の丸太に、妻は白い壁と黒い梁、赤い屋根。北の妻の西寄りに小さな切妻の玄関。南に別館と棟が続く。
  // 本館と玄関は地図の外形から。床は、玄関と庭が 1 階、西の砂れきの地面が 2 階に当たる高さ（庭の標高は、東の壁ぞいの DEM5A 2701.8〜2703.1 m から）
  燕山荘: {
    lat: 36.39923, lon: 137.71525, kind: 'log', wall: [104, 74, 56], trim: WHITE, roof: [168, 78, 66],
    blocks: [
      { e: 2, s: -31.6, L: 21.9, W: 15.2, az: 10.7, fl: 2, main: true, front: 11, pitch: 0.75, below: 1, y: 2705.7 },
      { e: -2.5, s: -17.5, L: 23, W: 7, az: 102, fl: 2, pitch: 0.5, below: 1, y: 2706.8 }, // 床の高さは推定（東の端の石垣が、庭の面から 4 m になる高さ）
      { e: 2.5, s: 7.5, L: 22, W: 8, az: 167, fl: 2, pitch: 0.5, below: 1 },
      { e: 7.5, s: 24.5, L: 26, W: 8, az: 77, fl: 2, pitch: 0.45, below: 1 },
      { e: -14, s: 41.5, L: 16, W: 6, az: 92, fl: 1, pitch: 0.5 },
      { e: 32, s: 27.5, L: 11, W: 6.8, az: 4, fl: 1, flat: true, wall: [128, 122, 114], roof: [150, 146, 136] },
      { e: 5.5, s: 36, L: 10, W: 5, az: 80, fl: 1, pitch: 0.4 },
      { e: 1.1, s: -44.1, L: 8.6, W: 3.2, az: 100.7, fl: 1, ridge: 'W', pitch: 0.5, front: 11, board: true, y: 2703 },
    ],
    // 西の前庭のうち、空中写真で色の違うならした所（まわりの白い砂れきは bare.ts）。砂れきのままなのは推定
    // 本館の西わきの一段高い所は、玄関の右の石垣が受ける土の台（高さは推定）
    decks: [
      { e: -16.5, s: -31.5, L: 12, W: 11, az: 11, kind: 'gravel', rail: false, bare: true, dy: 0.1 },
      { e: -7.6, s: -38.6, L: 11.5, W: 6, az: 11, kind: 'gravel', rail: false, bare: true, dy: -0.9, inset: 2.4 },
    ],
    // 玄関の前から東の壁ぞいへ続く、石垣で囲んだ白い砂れきの庭。ふち・石段・テーブルの位置は空中写真（およそ 0.5 m）、
    // 大きさと形は記録の写真から。案内板・方位盤・玄関の右の長いす・杭と綱の位置は推定
    yard: {
      y: 2702.8,
      poly: [
        [-8.4, -59, 'wall'], [-3.5, -59.5, 'step'], [-3.5, -53.4, 'open'], [-1.1, -53.4, 'step'], [-1.1, -59.9, 'wall'],
        [4.5, -59.8, 'wall'], [6.2, -58.5, 'wall'], [7.9, -56.8, 'wall'], [8.9, -55, 'wall'], [9.6, -52.4, 'wall'],
        [10.6, -49.6, 'rope'], [12, -44.8, 'rope'], [13.1, -39.5, 'rope'], [14.4, -33.5, 'rope'], [14.9, -26, 'rope'], [15.1, -18.6, 'rope'], [14.9, -12.2, 'bank'],
        [8, -12.2, 'hid'], [6.2, -20, 'hid'], [9.6, -39, 'hid'], [4, -42.5, 'hid'], [-2.5, -44.4, 'bank'],
        [-4.6, -46.1, 'bank'], [-6.3, -46.3, 'bank'], [-8.5, -45.6, 'bank'], [-10.3, -44.6, 'open'],
        [-13.4, -44.4, 'wall'], [-13.2, -48.3, 'wall'], [-12.1, -50.8, 'wall'], [-11.3, -52.7, 'wall'], [-10.4, -54.7, 'wall'], [-8.9, -57.2, 'wall'],
      ],
      steps: { top: [-2.3, -53.4], foot: [-2.3, -62.2], w: 2.4 },
      goods: [
        // 北東のふち
        { k: 'table', e: 8.3, s: -51.1, az: 65 }, { k: 'table', e: 7.5, s: -53.5, az: 62 }, { k: 'table', e: 6.1, s: -55.7, az: 50 }, { k: 'table', e: 4.7, s: -57.7, az: 40 },
        // 東の壁ぞい（壁と平行に 5 台）
        { k: 'table', e: 12.5, s: -33, az: 100.7 }, { k: 'table', e: 12, s: -30.4, az: 100.7 }, { k: 'table', e: 11.6, s: -27.8, az: 100.7 }, { k: 'table', e: 10.7, s: -24.6, az: 100.7 }, { k: 'table', e: 10.3, s: -22, az: 100.7 },
        // 西のふち
        { k: 'bench', e: -7.8, s: -56.8, az: 35 }, { k: 'table', e: -9.3, s: -54, az: 112 }, { k: 'table', e: -10.2, s: -51.9, az: 112 }, { k: 'table', e: -11, s: -49.8, az: 112 }, { k: 'bench', e: -12.4, s: -47, az: 3 },
        // 玄関の右：石垣ぞいの長い板と、背もたれつき
        { k: 'bench', e: -7.6, s: -46.9, az: 72, L: 4 }, { k: 'back', e: -4.1, s: -47.1, az: 100, L: 1.5 },
        { k: 'sign', e: -5.7, s: -58, az: 96 }, { k: 'dial', e: 0.5, s: -58.8, az: 0 }, { k: 'bench', e: 2.5, s: -58.7, az: 90, L: 1.8 },
      ],
    },
  },
  // 南岳の南の砂礫の台地。濃い茶の横板張りの 2 階建てに平屋の玄関棟。北東に細長い別棟
  南岳小屋: {
    lat: 36.31685, lon: 137.65052, kind: 'board', wall: [84, 54, 46], trim: DARK, roof: [160, 70, 68], solar: [0],
    blocks: [
      { e: -7.5, s: 9.3, L: 14.5, W: 9.5, az: 113, fl: 2, main: true, front: 113, pitch: 0.35 },
      { e: -4.2, s: 0.9, L: 8.5, W: 7, az: 113, fl: 1, pitch: 0.3, front: 113 },
      { e: 11.8, s: -16.5, L: 15.5, W: 6.6, az: 15, fl: 1, pitch: 0.35, wall: [132, 58, 52] },
      { e: 9.4, s: -3.6, L: 6.6, W: 3.3, az: 108, fl: 1, small: true },
      { e: 12.5, s: -32.3, L: 5, W: 2.6, az: 112, fl: 1, small: true },
    ],
    // 玄関の前の、一段高い石敷き（広さは空中写真、高さは推定）
    decks: [{ e: 8.6, s: 11.5, L: 11, W: 5.2, az: 22, kind: 'stone', dy: 1.85, inset: 1.2, rail: false, bare: true }],
  },
  // 樹林の上の端。明るい茶の 3 階建ての大きな切妻（上は縦板、下は丸太風の横板）と、丸太の柱と石の台で支えた低い赤い差し掛け。
  // 南東に 2 階建ての売店の棟、東に細い板のデッキ。棟の位置と大きさは空中写真、形は写真。階の高さ・南西の低い棟の用途は推定
  西穂山荘: {
    lat: 36.26555, lon: 137.61765, kind: 'log', wall: [150, 98, 58], trim: [120, 78, 50], roof: [176, 74, 68], style: 'route',
    blocks: [
      { e: 0.5, s: 0.4, L: 22.6, W: 19.8, az: 46, ridge: 'W', fl: 3, main: true, front: 136, y: 2367.3, pitch: 0.36, part: 'main' },
      { e: 3, s: 19, L: 12.6, W: 10, az: 135, fl: 2, pitch: 0.36, front: 45, y: 2367.3, below: 1, part: 'annex' },
      { e: -10, s: 15.2, L: 8.6, W: 4.6, az: 135, fl: 1, small: true, front: 225, part: 'low' },
      { e: 18.2, s: -29.5, L: 8, W: 5.8, az: 145, fl: 1, pitch: 0.4 },
    ],
    decks: [{ e: 16.6, s: 11.6, L: 13.4, W: 13, az: 46, kind: 'wood', dy: -0.12, inset: 1.4, rail: false, bare: true }],
  },
  // 双六岳と樅沢岳のあいだの鞍部。朱色の丸太風の横板と赤い金属の屋根。寄棟の本館の北がわに玄関、西で北へ折れて、その先に売店とトイレの小屋 2 つ。
  // 棟の並びは空中写真、形と色は写真から。西の細長い棟と南の 2 棟の用途・高さは推定
  双六小屋: {
    lat: 36.36935, lon: 137.6017, kind: 'log', wall: [178, 66, 44], trim: DARK, roof: [172, 60, 62], style: 'route',
    blocks: [
      { e: -4, s: -15.3, L: 29.4, W: 10.2, az: 106, fl: 2, main: true, front: 16, y: 2547.6, pitch: 0.36, part: 'main' },
      { e: -11.9, s: -26.5, L: 6.6, W: 7.6, az: 16, fl: 2, front: 106, y: 2547.6, pitch: 0.36, part: 'arm' },
      { e: -8.3, s: -34.4, L: 7, W: 4.8, az: 16, fl: 1, small: true, front: 106, y: 2547.4, part: 'shop' },
      { e: -2.6, s: -31.9, L: 7.4, W: 5, az: 16, fl: 1, small: true, front: 106, y: 2547.4, part: 'wc', roof: [204, 130, 138] },
      { e: -18.4, s: -27.5, L: 29, W: 5, az: 19, fl: 1, front: 289, y: 2547.8, part: 'west' },
      { e: -9.3, s: -3.2, L: 26, W: 5.9, az: 107, fl: 1, front: 17, y: 2547.5, part: 'south' },
      { e: -0.2, s: 7.6, L: 19, W: 9.4, az: 107, fl: 1, front: 17, y: 2547.2, part: 'clinic', roof: [186, 82, 86] },
      { e: 48.5, s: 28.2, L: 11, W: 8.8, az: 107, fl: 1, front: 287, pitch: 0.36, part: 'toilet' },
    ],
  },
  // 池のあいだの棚。赤茶の横板と赤い屋根。棟が西に寄り、東の長い片側だけがゆるく下がる本館と、低い張り出し、南に 2 階建ての棟、東に机の並ぶ板のデッキ。
  // 棟と前庭は空中写真、形は写真から。北西の小さな棟の用途と階の高さは推定
  鏡平山荘: {
    lat: 36.34575, lon: 137.60385, kind: 'board', wall: [150, 82, 58], trim: DARK, roof: [172, 66, 76], style: 'route',
    blocks: [
      { e: -0.5, s: -8.6, L: 20.4, W: 11, az: 176, fl: 2, main: true, front: 86, y: 2281.3, pitch: 0.26, part: 'main' },
      { e: 6.5, s: -14.4, L: 9, W: 2.6, az: 176, fl: 1, front: 86, y: 2281.2, part: 'lean' },
      { e: -1.9, s: 4.9, L: 6, W: 6, az: 176, fl: 2, front: 86, y: 2281.4, pitch: 0.26, part: 'link' },
      { e: 0.3, s: 17.6, L: 19.2, W: 8, az: 176, fl: 2, front: 86, y: 2281.7, pitch: 0.3, part: 'south' },
      { e: -7.9, s: -22.8, L: 5.6, W: 4.6, az: 176, fl: 1, small: true, front: 86, y: 2281, part: 'shed' },
      { e: -8.4, s: -14.8, L: 4.6, W: 3, az: 176, fl: 1, small: true, front: 266, y: 2281, part: 'shed' },
    ],
    decks: [
      { e: 17.8, s: 3.4, L: 12, W: 7.4, az: 176, kind: 'wood', dy: -1.3, inset: 0.8, rail: false, bare: true },
      // 鏡池の西のほとりの、板のデッキ（形は空中写真。床は水面の約 0.5 m 上）
      { e: -44.9, s: 56.8, L: 11.6, W: 6.4, az: 168, kind: 'wood', dy: 0.15, rail: false, bare: true, skirt: true },
    ],
  },
  // 鷲羽岳の下のハイマツの中。クリーム色の縦板、赤い急な屋根に小窓 3 つの受付の棟、西に赤い鉄の階段とベランダのある 2 階建ての食堂、裏に 2 階建ての棟。
  // 棟は空中写真、形は写真から。裏の低い棟の用途と階の高さは推定
  三俣山荘: {
    lat: 36.3952, lon: 137.5969, kind: 'board', wall: [214, 200, 160], trim: DARK, roof: [186, 54, 50], style: 'route',
    blocks: [
      { e: 3.2, s: -2, L: 15, W: 4.8, az: 71, fl: 1, main: true, front: 161, y: 2546.1, part: 'main' },
      { e: -10.4, s: 3.2, L: 12.6, W: 6.6, az: 71, fl: 2, front: 161, y: 2546.2, pitch: 0.16, part: 'west' },
      { e: 1.9, s: -12.7, L: 13, W: 9.2, az: 157, fl: 2, front: 67, y: 2545.8, pitch: 0.3, part: 'cabin', roof: [184, 132, 112] },
      { e: -8.2, s: -5.9, L: 12, W: 3, az: 65, fl: 1, front: 335, y: 2545.8, part: 'north', roof: [196, 112, 92] },
      { e: -7.4, s: -11.2, L: 7, W: 4, az: 65, fl: 1, small: true, front: 335, y: 2545.6, part: 'tin', roof: [150, 152, 162] },
    ],
  },
  // 左俣林道ぞいの樹林の中。橙がかった茶の横板の 2 階建て。北西の妻が正面で、白いふちの切妻の玄関と、2 階の広い窓。
  // 北東に細長い 2 階建ての棟、奥でつながる。前は石畳で、くり抜いた丸太の水槽。棟は空中写真、形は写真から。階の高さは推定
  ワサビ平小屋: {
    lat: 36.31055, lon: 137.5956, kind: 'board', wall: [168, 100, 62], trim: WHITE, roof: [188, 96, 84], style: 'route',
    blocks: [
      { e: 0.9, s: -2.1, L: 14.3, W: 10.4, az: 117, fl: 2, main: true, front: 297, y: 1403.45, pitch: 0.4, part: 'main' },
      { e: 7.2, s: -14.6, L: 24, W: 4.4, az: 119, fl: 2, front: 209, y: 1403.6, part: 'annex' },
      { e: 10.6, s: -0.6, L: 11.6, W: 3.6, az: 27, fl: 1, front: 117, y: 1403.4, part: 'link', roof: [206, 200, 188] },
      { e: 8.2, s: 11.6, L: 4.6, W: 4, az: 117, fl: 1, small: true, front: 297, y: 1403.1, part: 'shed' },
    ],
    decks: [{ e: -8.4, s: -6.8, L: 14.4, W: 5.4, az: 27, kind: 'stone', dy: -0.2, rail: false, bare: true }],
  },
  // 地理院の建物の外形は建て替え前のもので、空中写真の棟と形も位置も違う。棟と広場は空中写真（この場所では登山道のデータと合う）から。
  // 灰色の金属の屋根の大きな 2 棟、西に石敷きの広場。階数と壁の色は推定
  横尾山荘: {
    lat: 36.29336, lon: 137.69929, kind: 'board', wall: [168, 100, 70], trim: DARK, roof: [104, 102, 108], style: 'route',
    blocks: [
      { e: -9, s: 1.5, L: 25, W: 12.5, az: 119, fl: 2, main: true, front: 299, pitch: 0.35 },
      { e: 5.8, s: -23.1, L: 34, W: 12.5, az: 119, fl: 2, pitch: 0.35 },
      { e: -9.5, s: -19.4, L: 11, W: 8.6, az: 119, fl: 2, pitch: 0.35 },
      { e: -4, s: 24, L: 13, W: 10, az: 119, fl: 1, pitch: 0.35, roof: [168, 166, 164] },
      { e: 9.5, s: -6, L: 8, W: 6.5, az: 119, fl: 1, pitch: 0.3, roof: [70, 98, 92] },
      { e: -25, s: 17, L: 8, W: 7, az: 119, fl: 1, small: true, front: 299, pitch: 0.5, roof: [112, 104, 112], part: 'wc' },
      { e: -32.4, s: 25.8, L: 5, W: 4.6, az: 119, fl: 1, small: true, pitch: 0.35, roof: [88, 82, 92] },
    ],
    decks: [{ e: -27, s: -7, L: 16, W: 10, az: 29, kind: 'stone', rail: false }],
  },
  // 棟の並びは空中写真から：濃い灰色の切妻の本館、東に片流れ屋根の売店と砂利の庭、その山側の細長い棟、西の小さな棟。
  // 壁・張り出し窓・玄関の柱・机は写真から。床の高さと奥行き、庭の広さは推定
  槍沢ロッヂ: {
    lat: 36.318267, lon: 137.683625, kind: 'board', wall: [142, 84, 62], trim: DARK, roof: [70, 68, 72], style: 'route',
    blocks: [
      { e: -2.08, s: -2.05, L: 27, W: 13, az: 103.6, fl: 2, main: true, front: 103.6, y: 1824.85, pitch: 0.42, part: 'main' },
      { e: 15.6, s: 6.45, L: 6, W: 5, az: 103.6, fl: 1, small: true, front: 13.6, y: 1824.5, part: 'shop' },
      { e: 22.8, s: -0.4, L: 16, W: 3.6, az: 103.6, fl: 1, small: true, front: 193.6, y: 1824.5, part: 'long' },
      { e: -27, s: -2.3, L: 9, W: 6, az: 103.6, fl: 1, front: 193.6, pitch: 0.4, part: 'store' },
    ],
    decks: [{ e: 21.5, s: 6.3, L: 18, W: 6.4, az: 103.6, kind: 'gravel', dy: -0.4, rail: false, bare: true }],
  },
  // 棟の並びは空中写真から：緑の切妻の本館、その北西に棟の向きの違う細長い棟、北に青緑の平たい屋根のトイレ、東に橙色の屋根の小さな棟。
  // 正面（北東）の左半分は壁がなく、右は黒い縦の丸太の壁（2026 年 5 月の記録の写真）。階の高さ・奥行き・トイレの戸の並びは推定
  合戦小屋: {
    lat: 36.393574, lon: 137.726924, kind: 'board', wall: [44, 42, 42], trim: WHITE, roof: [40, 112, 84], style: 'route',
    blocks: [
      { e: -0.2, s: -1.2, L: 10.4, W: 8.2, az: 128, fl: 1, main: true, front: 38, y: 2379.6, pitch: 0.42, part: 'main' },
      { e: -6.5, s: -2.7, L: 11.6, W: 4, az: 29, fl: 1, front: 29, pitch: 0.36, part: 'wing' },
      { e: -3.6, s: -22.6, L: 13, W: 3.2, az: 108, fl: 1, small: true, front: 198, y: 2381.9, part: 'wc' },
      { e: 19.4, s: -2.4, L: 6.4, W: 3.4, az: 163, fl: 1, small: true, front: 253, part: 'shed' },
    ],
    decks: [
      { e: 3.7, s: -6.2, L: 9.6, W: 4, az: 128, kind: 'gravel', dy: -0.12, rail: false, bare: true },
    ],
  },
  // ここから 5 軒は表銀座と東鎌尾根。棟の並びと大きさは空中写真の屋根（±1.5 m）、床の高さは DEM5A のならした地面から。
  // 壁・窓・入口は記録の写真から。階の高さ・奥行きの細かな所・窓の数は推定
  // 殺生小屋：約 39×11 m の長い棟。北西の端は庭と同じ高さの平屋、南東は地面が 2.7 m 下がって 2 階建てになる。
  // 谷側（南西）の壁を、斜めに立てかけた太い丸太が並んで支える。赤い縦筋の屋根、からし色の横板、玄関の張り出しが 2 つ
  殺生小屋: {
    lat: 36.338693, lon: 137.650646, kind: 'board', wall: [168, 124, 56], trim: WHITE, roof: [176, 66, 58], style: 'route',
    blocks: [
      { e: 0, s: -0.9, L: 38.6, W: 11.1, az: 125, fl: 1, main: true, front: 215, below: 1, y: 2864.5, pitch: 0.4, part: 'main' },
      { e: 13.8, s: 0.7, L: 12.6, W: 5.4, az: 125, fl: 1, front: 305, y: 2862, pitch: 0.36, part: 'wing' },
      { e: 19.1, s: -1.3, L: 8.3, W: 4.8, az: 125, fl: 1, small: true, front: 35, y: 2862, pitch: 0.4 },
      { e: -14.8, s: 4.7, L: 9.5, W: 4.3, az: 125, fl: 1, small: true, front: 35, y: 2863.9, pitch: 0.4 },
      { e: -24.3, s: -1, L: 4.6, W: 4.3, az: 125, fl: 1, small: true, front: 35, y: 2863.7, pitch: 0.45 },
    ],
  },
  // ヒュッテ大槍：稜線の南のならした所に、段違いの平屋の切妻が一列に続く。全体で約 43×10 m。入口は稜線の側（北東）で、
  // 前へ出たまん中の棟の左の端が引っこんでいる。空中写真は地図の登山道と東へ 9 m・南へ 17 m ずれるので、DEM5A のならした所に合わせて戻した
  ヒュッテ大槍: {
    lat: 36.338024, lon: 137.655139, kind: 'board', wall: [104, 56, 48], trim: WHITE, roof: [186, 70, 66], style: 'route',
    blocks: [
      { e: 7.6, s: 2.9, L: 10, W: 12.4, az: 121.5, ridge: 'L', fl: 1, main: true, front: 31.5, y: 2875.1, pitch: 0.34, part: 'main' },
      { e: -3.2, s: -1.9, L: 13.5, W: 9, az: 121.5, fl: 1, front: 31.5, y: 2875.1, pitch: 0.34, part: 'west' },
      { e: 15.9, s: 9.4, L: 11, W: 10.4, az: 121.5, ridge: 'L', fl: 1, front: 31.5, y: 2875.1, pitch: 0.34, part: 'east' },
      { e: -11.3, s: -6.9, L: 5.5, W: 9, az: 121.5, ridge: 'L', fl: 1, front: 31.5, y: 2875.6, pitch: 0.34, part: 'nw' },
      { e: 21.4, s: 13.5, L: 3, W: 8, az: 121.5, ridge: 'L', fl: 1, front: 31.5, y: 2875, pitch: 0.34, part: 'tail' },
    ],
  },
  // ヒュッテ西岳：約 22×11 m の平屋。北の妻が正面に見え、東の屋根が低く長く下りて、その北の端が玄関のひさしになる。からし色の横板
  ヒュッテ西岳: {
    lat: 36.335661, lon: 137.680006, kind: 'board', wall: [178, 126, 56], trim: DARK, roof: [180, 64, 70], style: 'route',
    blocks: [
      { e: 0.3, s: 0.4, L: 21.6, W: 11.2, az: 1, fl: 1, main: true, front: 1, y: 2680.4, pitch: 0.5, part: 'main', nook: [[-5.6, -2.5, 5.6, 10.8], [2.9, 5.6, -10.8, -7.8]] },
      { e: -0.4, s: 19, L: 8.3, W: 5.8, az: 1, fl: 1, front: 271, y: 2680.2, pitch: 0.42, part: 'annex' },
      { e: 11.4, s: -16.3, L: 9, W: 3.2, az: 35, fl: 1, small: true, front: 305, pitch: 0.45, part: 'wc' },
    ],
  },
  // 大天荘：北に、黒に近い焦げ茶の 2 階建て。南に、屋根が地面の近くまで下りる低い棟。入口は 2 棟のあいだ（南東の広場から入る）。
  // 地図の道と空中写真のずれのぶん、棟の並びごと南西へ 3.7 m 寄せた
  大天荘: {
    lat: 36.363764, lon: 137.703103, kind: 'board', wall: [62, 50, 46], trim: WHITE, roof: [182, 78, 72], style: 'route',
    blocks: [
      { e: -3.2, s: -6, L: 12, W: 10, az: 128, fl: 2, main: true, front: 128, y: 2875.4, pitch: 0.34, part: 'main' },
      { e: -17.2, s: 5.2, L: 13.5, W: 13, az: 128, fl: 1, front: 128, y: 2874.7, pitch: 0.5, part: 'south' },
      { e: -11.6, s: 15.4, L: 6.5, W: 5, az: 128, fl: 1, small: true, front: 128, y: 2874.6, pitch: 0.42 },
      { e: -1, s: 28.5, L: 7.7, W: 5.3, az: 129, fl: 1, small: true, front: 39, y: 2873.8, pitch: 0.42 },
    ],
  },
  // 大天井ヒュッテ：鞍部のならした砂地に、黒い板壁の棟。手前（南西）に低い張り出しがあり、その東の角が明るい木の玄関
  大天井ヒュッテ: {
    lat: 36.362905, lon: 137.695641, kind: 'board', wall: [54, 52, 52], trim: DARK, roof: [190, 66, 58], style: 'route',
    blocks: [
      { e: 0, s: -1, L: 17, W: 9, az: 149, fl: 1, main: true, front: 239, y: 2644.6, pitch: 0.36, part: 'main' },
      { e: -4.5, s: 5.5, L: 9.8, W: 5.4, az: 149, fl: 1, front: 239, y: 2644.6, part: 'front' },
      { e: -13.1, s: -6.7, L: 11.4, W: 3.5, az: 86, fl: 1, small: true, front: 176, y: 2644.9, pitch: 0.4 },
      { e: 2.2, s: -14.2, L: 11.2, W: 3.9, az: 156, fl: 1, small: true, front: 246, pitch: 0.4 },
    ],
  },
  // 岳沢小屋：小さい平屋が段になって並ぶ。手前（谷側）の低い棟に受付、石垣の上に赤茶の長い棟が 2 つ。受付の前は石畳、谷側は木のデッキ。
  // 棟の位置と大きさは空中写真の屋根、敷地の高さは 1 m と 5 m の標高、正面の作りは記録の写真。奥の棟の用途と、窓の数・軒の高さは推定
  岳沢小屋: {
    lat: 36.2766, lon: 137.6472, kind: 'board', wall: [150, 86, 58], trim: DARK, roof: [172, 60, 58], style: 'route',
    blocks: [
      { e: 3, s: 2.3, L: 9, W: 7.5, az: 118, fl: 1, main: true, front: 118, y: 2166.4, part: 'main' },
      { e: -4.4, s: -1.2, L: 6.6, W: 7, az: 118, fl: 1, front: 208, y: 2166.4, part: 'west' },
      { e: -7.8, s: 5.7, L: 6, W: 5.5, az: 118, fl: 1, small: true, front: 118, y: 2164.8, pitch: 0.16 },
      { e: 5.5, s: -5.8, L: 12, W: 6.7, az: 118, fl: 1, front: 208, y: 2169.6, part: 'up' },
      { e: 18, s: -0.8, L: 12.7, W: 5.5, az: 117, fl: 1, front: 207, y: 2169.6, part: 'east', roof: [160, 100, 104] },
      { e: 14.4, s: -9.7, L: 6.8, W: 3.2, az: 117, fl: 1, small: true, front: 207, y: 2172.6, part: 'store', roof: [226, 224, 218] },
    ],
    decks: [
      { e: 11.3, s: 5.9, L: 9, W: 6.6, az: 118, kind: 'stone', dy: -0.2, rail: false, bare: true },
      { e: 7.2, s: 10.7, L: 11.5, W: 6, az: 118, kind: 'wood', dy: 0.15, inset: 2, bare: true },
      { e: 24, s: 14.5, L: 9, W: 7, az: 117, kind: 'stone', dy: 0.5, rail: false, bare: true },
    ],
  },
  // 蝶ヶ岳ヒュッテ：くぼ地をならした棚に、赤い屋根の棟がくっついて並ぶ。西に妻を北へ向けた大きな棟（2 階にベランダ）、まん中に棟の向きの違う 2 階建て、
  // 東に低い平屋と、太陽光の板をのせた白い壁の棟。棟の位置と大きさは空中写真、床の高さは 1 m と 5 m の標高、壁・窓・入口は記録の写真。階の高さと窓の数は推定
  蝶ヶ岳ヒュッテ: {
    lat: 36.288881, lon: 137.72536, kind: 'board', wall: [112, 58, 50], trim: DARK, roof: [186, 48, 66], style: 'route',
    blocks: [
      { e: -7.6, s: 1.6, L: 15.5, W: 6.4, az: 156, fl: 2, main: true, front: 66, y: 2652.95, pitch: 0.3, part: 'mid' },
      { e: -19.9, s: -3, L: 15.2, W: 12.5, az: 156, fl: 2, front: 336, y: 2653.05, pitch: 0.34, part: 'west' },
      { e: -15.5, s: 6.8, L: 6, W: 12.2, az: 156, fl: 1, front: 156, y: 2652.95, part: 'lean', roof: [104, 104, 110] },
      { e: 0, s: -5.2, L: 12.4, W: 12, az: 57, fl: 1, front: 327, y: 2652.75, pitch: 0.2, part: 'ne' },
      { e: 11.4, s: 6, L: 10, W: 8.6, az: 64, fl: 1, front: 154, y: 2652.45, pitch: 0.22, part: 'solar', roof: [150, 44, 58] },
      { e: 19.5, s: 1.5, L: 8, W: 5.4, az: 156, fl: 1, small: true, front: 66, y: 2652.05, pitch: 0.24, part: 'low', roof: [160, 52, 72] },
      { e: 15.7, s: -34, L: 12.6, W: 3, az: 151, fl: 1, small: true, front: 241, y: 2652.2, pitch: 0.4, part: 'wc' },
      { e: -27, s: 9, L: 3, W: 2.2, az: 66, fl: 1, small: true, front: 156, pitch: 0.2, part: 'hut' },
    ],
  },
  // 常念小屋：赤い屋根の長い 2 階建て（棟は北北東〜南南西）。東に、屋根の低い張り出しがつき、そのまん中が黒い板の玄関。
  // 乗越の砂れきの広場から、石垣のあいだの石畳を下りて入る。棟の位置は空中写真、床は 1 m 標高のならした地面、正面の作りは記録の写真。西の壁と北の棟の窓は推定
  常念小屋: {
    lat: 36.33333, lon: 137.7269, kind: 'board', wall: [116, 54, 46], trim: DARK, roof: [196, 78, 78], style: 'route',
    blocks: [
      { e: -6.9, s: 1.9, L: 31.5, W: 13, az: 13, fl: 2, main: true, front: 103, y: 2446.85, pitch: 0.32, part: 'main' },
      { e: -14.9, s: -5, L: 14, W: 2.5, az: 13, fl: 1, front: 283, y: 2446.6, part: 'aisle' },
      { e: -1.3, s: -20.9, L: 14, W: 10.4, az: 17, fl: 2, front: 107, y: 2446.75, pitch: 0.34, part: 'north' },
      { e: 5.2, s: -32.4, L: 7.4, W: 4.5, az: 17, fl: 1, small: true, front: 287, y: 2447.2, pitch: 0.36 },
      { e: -2.5, s: -38.8, L: 5, W: 5, az: 17, fl: 1, small: true, front: 107, y: 2446.8, pitch: 0.36 },
      { e: -6.5, s: 23.8, L: 7.7, W: 5.1, az: 102, fl: 2, front: 102, y: 2449, pitch: 0.34, part: 'south', wall: [128, 108, 100] },
    ],
    decks: [{ e: -17.2, s: 16.8, L: 6.4, W: 4.6, az: 13, kind: 'wood', dy: -0.05, bare: true }],
  },
  // 大滝山荘：林の中の 1 棟。東（登山道と空き地の側）に、低い屋根の張り出しと赤い戸。棟の位置は空中写真、正面の作りは記録の写真。裏と横の窓は推定
  大滝山荘: {
    lat: 36.273708, lon: 137.742425, kind: 'board', wall: [122, 102, 82], trim: DARK, roof: [126, 78, 72], style: 'route',
    blocks: [
      { e: -0.3, s: 0.2, L: 11.8, W: 8.4, az: 17, fl: 2, main: true, front: 107, y: 2605.65, pitch: 0.42, part: 'main' },
      { e: 1.9, s: -7.8, L: 3.6, W: 3.6, az: 17, fl: 1, small: true, front: 107, y: 2605.55, part: 'shed' },
    ],
  },
  // 前常念岳の避難小屋（石室）：大岩の積み重なりに半分埋まった、赤い波板の切妻。見えるのは屋根と、丸い窓のある赤い妻だけで、下は石積み。
  // 位置は空中写真の赤い屋根、形は記録の写真。大きさ（約 5×3.5 m）と、中の広さは推定
  前常念岳避難小屋: {
    lat: 36.32298, lon: 137.738256, kind: 'metal', wall: [186, 44, 50], trim: DARK, roof: [198, 58, 70], style: 'route',
    blocks: [{ e: 0, s: 0, L: 4.8, W: 3.6, az: 155, fl: 1, main: true, front: 155, y: 2653.5, pitch: 0.62, part: 'main' }],
  },
  // ---- 決まったコースから外れた小屋。棟の並びは空中写真、形と色は記録の写真から
  // 黒部五郎小舎：赤紫に近い焦げ茶の横板の 2 階建てに、赤い三角の屋根が地面まで届く棟が 2 つ（道の正面と、裏の冬期小屋）。
  // 空中写真は雪の時期。冬期小屋の向き、棟の高さは推定
  黒部五郎小舎: {
    lat: 36.38965, lon: 137.5657, kind: 'board', wall: [112, 58, 52], trim: DARK, roof: [166, 62, 60], style: 'route',
    blocks: [
      { e: 0.2, s: 5.9, L: 14.2, W: 12, az: 142, fl: 2, main: true, front: 142, y: 2345.5, pitch: 0.36, part: 'main' },
      { e: 3.1, s: -6, L: 15.4, W: 7.2, az: 142, fl: 2, front: 52, y: 2345.5, pitch: 0.3, part: 'back' },
      { e: 8.9, s: 3.3, L: 6, W: 6.4, az: 142, fl: 1, front: 142, y: 2345.5, part: 'aframe' },
      { e: -1.5, s: -17, L: 5, W: 4, az: 142, fl: 1, small: true, front: 232, part: 'low' },
      { e: -8.8, s: -18.4, L: 8, W: 7.2, az: 126, fl: 2, front: 126, part: 'winter' },
    ],
  },
  // 雲ノ平山荘：東西に長い 1 棟。腰折れの赤茶の屋根、東の妻に、太い柱で支えた幅いっぱいのベランダ。前は石敷き
  雲ノ平山荘: {
    lat: 36.420666, lon: 137.576547, kind: 'board', wall: [128, 112, 98], trim: DARK, roof: [136, 74, 60], style: 'route',
    blocks: [{ e: -1.5, s: 0.1, L: 21, W: 9.5, az: 86, fl: 2, main: true, front: 86, y: 2550.9, part: 'main' }],
    decks: [{ e: 18.4, s: -1.3, L: 10, W: 8.5, az: 176, kind: 'stone', dy: -0.75, inset: 1.6, rail: false, bare: true }],
  },
  // 水晶小屋：北東が正面。黒い波板の低い差し掛けの上に、2 階の窓が並ぶ。北西の端に、枯れた板壁の 2 階の棟。北東に白い小屋（トイレ、推定）
  水晶小屋: {
    lat: 36.419634, lon: 137.60845, kind: 'metal', wall: [74, 68, 68], trim: DARK, roof: [152, 72, 62], style: 'route',
    blocks: [
      { e: 0, s: 0, L: 15.6, W: 8, az: 133, fl: 2, main: true, front: 43, y: 2898.6, part: 'main' },
      { e: -5.2, s: -8.9, L: 5.2, W: 3.6, az: 43, fl: 2, front: 133, y: 2898.6, part: 'wood' },
      { e: 8.4, s: -7.6, L: 6.6, W: 2.3, az: 133, fl: 1, small: true, front: 223, part: 'wc' },
    ],
    decks: [{ e: 4.3, s: -4.6, L: 13, W: 4.6, az: 133, kind: 'gravel', dy: -0.12, inset: 0.6, rail: false, bare: true }],
  },
  // 槍平小屋：東北東の妻が正面。橙がかった茶の波板の壁、まん中に黒い戸。前に幅いっぱいの低い縁台と、背もたれのある長いす。
  // 北に、外階段で 2 階から入る冬期小屋。トイレの棟の用途は推定
  槍平小屋: {
    lat: 36.323202, lon: 137.629914, kind: 'metal', wall: [156, 96, 56], trim: DARK, roof: [172, 76, 74], style: 'route',
    blocks: [
      { e: 0, s: 0, L: 22.4, W: 11, az: 67, fl: 1, main: true, front: 67, y: 1984.7, part: 'main' },
      { e: 0.1, s: 6.1, L: 6.6, W: 5.2, az: 157, fl: 2, front: 157, y: 1984.7, part: 'side' },
      { e: -2.2, s: -34.2, L: 11, W: 6.6, az: 177, fl: 2, front: 177, part: 'winter' },
      { e: 18, s: 11, L: 6.8, W: 3, az: 153, fl: 1, small: true, front: 243, part: 'wc' },
      { e: 16.5, s: -14.5, L: 3.4, W: 2.2, az: 50, fl: 1, small: true, part: 'shed' },
    ],
    decks: [{ e: 11.6, s: -4.9, L: 11.4, W: 2.3, az: 157, kind: 'wood', dy: -0.1, inset: 0.3, rail: false, bare: true, skirt: true }],
  },
  // 晴嵐荘：高瀬川の広い白い河原に向く 2 階建て。下は黒い板、上は白い壁。屋根は 2025 年の写真で赤（空中写真は薄い青緑灰）
  晴嵐荘: {
    lat: 36.397338, lon: 137.680367, kind: 'board', wall: [226, 222, 212], trim: DARK, roof: [164, 62, 54], style: 'route',
    blocks: [
      { e: 0, s: 0, L: 18.4, W: 10.3, az: 15, fl: 2, main: true, front: 105, y: 1417.6, part: 'main' },
      { e: -3.8, s: 15.4, L: 10.4, W: 9.3, az: 15, fl: 1, front: 105, y: 1417.6, part: 'south' },
      { e: 0.4, s: -12.2, L: 5.4, W: 6.2, az: 15, fl: 1, front: 105, y: 1417.6, part: 'north' },
    ],
  },
  // 焼岳小屋：道（西）に妻を向けた、急な緑の屋根の小さな小屋。前に低い板屋根の縁側と売り場、足もとは石積み。南に物置と、青い屋根の小屋（トイレ、推定）
  焼岳小屋: {
    lat: 36.236895, lon: 137.594081, kind: 'board', wall: [74, 56, 46], trim: DARK, roof: [30, 118, 92], style: 'route',
    blocks: [
      { e: 0, s: 0, L: 12.1, W: 7.7, az: 6, ridge: 'W', fl: 1, main: true, front: 276, y: 2078.4, part: 'main' },
      { e: -1.6, s: 8.4, L: 3, W: 2.8, az: 6, fl: 1, small: true, front: 276, y: 2078.4, part: 'shed' },
      { e: -5.7, s: 15.1, L: 3, W: 3, az: 6, fl: 1, small: true, front: 276, part: 'wc' },
    ],
  },
  // 徳本峠小屋：石を載せた板屋根の古い小屋（北東の空き地に向く。つっかえ棒の丸太）と、その後ろの、黒い横板と赤い屋根の新しい棟。
  // 新しい棟の位置と大きさは空中写真。古い小屋の大きさと、2 棟のつなぎ目は推定
  徳本峠小屋: {
    lat: 36.228276, lon: 137.678387, kind: 'board', wall: [62, 54, 52], trim: DARK, roof: [168, 70, 58], style: 'route',
    blocks: [
      { e: 0, s: 0, L: 10.4, W: 8.8, az: 67, fl: 2, main: true, front: 67, y: 2140.9, below: 1, part: 'main' },
      { e: 7.1, s: -4.8, L: 6.2, W: 5.2, az: 67, fl: 1, front: 67, y: 2141.2, part: 'old' },
      { e: 17, s: -17.7, L: 5, W: 3.6, az: 60, fl: 1, small: true, front: 150, part: 'wc' },
    ],
  },
  // 穂高平小屋：西の草の広場に、幅の広い妻を向ける。棟は右（南）に寄り、右の屋根は地面の近くまで下りる
  穂高平小屋: {
    lat: 36.291188, lon: 137.593004, kind: 'board', wall: [222, 218, 208], trim: DARK, roof: [150, 84, 76], style: 'route',
    blocks: [
      { e: 0, s: 0, L: 19.4, W: 8.4, az: 23, ridge: 'W', fl: 2, main: true, front: 293, y: 1345.2, part: 'main' },
      { e: -37.3, s: -10.9, L: 5, W: 5, az: 127, fl: 1, small: true, part: 'wc' },
    ],
  },
  // 滝谷避難小屋：灰白のコンクリートブロックの平屋。ほとんど平らな屋根と、壁から立つ四角い太い煙突。まわりは苔のついた石積みの台
  滝谷避難小屋: {
    lat: 36.311759, lon: 137.631361, kind: 'metal', wall: [186, 184, 174], trim: DARK, roof: [112, 88, 76], style: 'route',
    blocks: [{ e: 0, s: 0, L: 7, W: 5, az: 64, fl: 1, main: true, front: 334, y: 1757.5, part: 'main' }],
  },
  // 徳沢ロッヂ：西北西に、幅いっぱいの大きな切妻。黒に近い焦げ茶の横板、2 階のベランダ、苔のついた丸石の石垣と石段 2 つ
  徳沢ロッヂ: {
    lat: 36.263709, lon: 137.689819, kind: 'board', wall: [78, 68, 62], trim: DARK, roof: [92, 86, 94], style: 'route',
    blocks: [
      { e: 0, s: 0, L: 30, W: 14, az: 24.7, ridge: 'W', fl: 2, main: true, front: 294.7, y: 1563.3, part: 'main' },
      { e: 9.9, s: 5.7, L: 12, W: 6, az: 24.7, fl: 1, front: 114.7, y: 1562.5, part: 'back' },
      { e: 21, s: -6.9, L: 8, W: 6, az: 112.7, fl: 1, part: 'back' },
      { e: 5.4, s: 24.2, L: 6, W: 4, az: 24.5, fl: 1, small: true, part: 'back' },
    ],
    decks: [{ e: -7.6, s: -3.5, L: 28, W: 2.8, az: 24.7, kind: 'stone', dy: -0.15, inset: 0.8, rail: false, bare: true }],
  },
};

/**
 * 外形だけを地理院のデータから取った小屋の色（空中写真の屋根の色）。壁の色と階数は推定
 */
const PLAIN: Record<string, { roof: Rgb; wall?: Rgb; fl?: number }> = {
  湯俣山荘: { roof: [150, 74, 66] },
  徳澤園: { roof: [150, 86, 74], fl: 2 },
  岩魚留小屋: { roof: [96, 88, 80], wall: [92, 72, 54] },
};
const WALLS: Rgb[] = [[112, 80, 54], [118, 62, 48], [92, 70, 54], [138, 104, 74]];
/** 地理院の注記の名前 → 小屋の名前 */
const GSI_NAME: Record<string, string> = { 穂高平小屋: '避難小屋', 槍沢ロッヂ: '槍沢ロッジ', 徳澤園: '徳沢園', 殺生小屋: '殺生ヒュッテ', 横尾避難小屋: '避難小屋#1', 前常念岳避難小屋: '避難小屋#2' };

/** 外形は地理院のデータのまま、棟ごとの形と色だけを作り分ける小屋（番号は外形の順） */
const OWN_LOOK: Record<string, { site: Partial<HutSite>; parts: Record<number, Partial<SiteBlock>> }> = {
  // 本館（西の広い切妻の棟）：黒に近い焦げ茶の板壁、白い窓枠、2 階のベランダ、前に白い日よけとデッキ。ほかの棟は赤い屋根
  徳澤園: { site: { style: 'route', decks: [{ e: -21.6, s: -1.9, L: 13, W: 4.4, az: 159.3, kind: 'wood', dy: -0.12, rail: false, bare: true }] }, parts: { 0: { part: 'long' }, 1: { part: 'honkan', front: 249.3, pitch: 0.42, roof: [122, 62, 50] } } },
  // 灰色に枯れた縦板と丸太の柱、石積みの土台
  横尾避難小屋: { site: { style: 'route' }, parts: {} },
};

/** 小屋の表を引く（地図の注記の名前でも、小屋の公式の名前でも） */
export function hutSite(name: string): HutSite | null {
  /** 公式の名前 */
  const key = Object.keys(GSI_NAME).find((k) => GSI_NAME[k] === name) ?? name;
  if (DETAILED[key]) return DETAILED[key];
  const g = HUT_GSI[GSI_NAME[name] ?? name] ?? HUT_GSI[key];
  if (!g) return null;
  const pl = PLAIN[key];
  const shelter = /避難小屋/.test(name);
  const [lat, lon] = g[0];
  const kLon = 111320 * Math.cos((lat * Math.PI) / 180);
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const own = OWN_LOOK[key];
  return {
    ...own?.site,
    lat, lon, kind: shelter ? 'metal' : 'board', wall: pl?.wall ?? WALLS[h % 4], trim: h % 2 ? WHITE : DARK, roof: pl?.roof ?? [120, 70, 62],
    blocks: g.slice(0, 8).map(([la, lo, L, W, az], i) => ({
      e: (lo - lon) * kLon, s: (lat - la) * 110950, L, W, az,
      fl: L * W >= 90 ? pl?.fl ?? 1 : 1, main: i === 0, small: i > 0 && L * W < 45, below: own ? 0 : i === 0 || L * W > 60 ? 1 : 0, pitch: 0.4, ...own?.parts[i],
    })),
  };
}

// ---------------------------------------------------------------- ヘリポート

export interface PadSite {
  lat: number;
  lon: number;
  /** disc：コンクリートの円盤に H、painted：ならした地面に白い H、planks：木を並べた H、gravel：ならした砂利だけ（印は確かめられない）、lines：砂利の地面にじかに白線の H */
  style: 'disc' | 'painted' | 'planks' | 'gravel' | 'lines' | /** 砂礫に水色の丸と H */ 'blue';
  /** ならした所の半径（m） */
  r: number;
  sure: 'verified' | 'estimated';
  /** 夜はテントも張る所（「翌朝 6 時までに撤収」の記録がある）。clear の中にも張る */
  shared?: true;
  /** テントを張らない半径（m） */
  clear?: number;
}

/**
 * ヘリポート。根拠のある小屋だけ（表にない小屋には描かない）。座標は登山道・建物と同じ側に寄せたもの。
 * verified：空中写真に H の印が写っている。estimated：ほかの写真・記録と、空中写真のならした地面から決めた
 */
export const HELIPADS: Record<string, PadSite> = {
  // 八ヶ岳：中山乗越への道のわきの、川原の平地。空中写真に白い丸い印（幅 約4 m）。印の形は推定
  赤岳鉱泉: { lat: 35.985384, lon: 138.360899, style: 'lines', r: 4.4, sure: 'estimated', clear: 9 },
  // 山荘の前の広場の先、穂先の取り付きの下の砂利の平地。白い H は写真、位置は 2014・2015 年の空中写真の白い印（幅 3〜4 m）から
  槍ヶ岳山荘: { lat: 36.341435, lon: 137.646147, style: 'lines', r: 4.6, sure: 'verified' },
  // 小屋の北、涸沢岳の側の一段高い所。直径約 9 m の円盤と H。実物もテントのすぐそば（写真で 10 m ほど）
  穂高岳山荘: { lat: 36.294014, lon: 137.647637, style: 'disc', r: 4.6, sure: 'verified', clear: 9 },
  // 小屋の南西、モレーンの上
  涸沢ヒュッテ: { lat: 36.29335, lon: 137.662654, style: 'painted', r: 7, sure: 'verified' },
  // 小屋の東の前の砂礫の広場。空中写真に、水色の丸と H の印
  南岳小屋: { lat: 36.316724, lon: 137.65075, style: 'blue', r: 5.5, sure: 'verified' },
  // 小屋の南東の先（写真の注記）。空中写真はずれが大きいので、道と小屋のあいだのなだらかな所に置いた（±10 m の推定）。印は確かめられない
  ヒュッテ大槍: { lat: 36.338051, lon: 137.655485, style: 'gravel', r: 4, sure: 'estimated' },
  // 小屋の南東のならした所。記録に「ヘリポートは翌朝 6 時までに撤収」とあり、テントも張る
  西穂山荘: { lat: 36.265307, lon: 137.617945, style: 'gravel', r: 6, sure: 'estimated', clear: 9, shared: true },
};

// ---------------------------------------------------------------- テント場

/** 小屋とは別の位置にあるテント場。r は張る範囲の半径。空中写真のテントの並びから */
export const TENT_SITES: Record<string, { lat: number; lon: number; r: number; sure: 'verified' | 'estimated'; /** 先に張る所（東・南へ m）。段にならしてある所 */ spots?: [e: number, s: number][]; /** 張る範囲の輪郭（緯度・経度）。細長い所や、いくつかに分かれた所。ないときは r の円 */ area?: [number, number][][] }> = {
  // 八ヶ岳：鉱泉は小屋の北西の茶色い平地、行者小屋は南の木の間の 2 か所（輪郭は空中写真のテントと土の広がりから。±4 m）
  赤岳鉱泉: { lat: 35.98717, lon: 138.36018, r: 16, sure: 'verified', area: [[[35.98710, 138.36012], [35.98727, 138.36004], [35.98728, 138.36034], [35.98712, 138.36038]]] },
  行者小屋: { lat: 35.97841, lon: 138.36444, r: 20, sure: 'verified', area: [[[35.97850, 138.36428], [35.97850, 138.36442], [35.97831, 138.36444], [35.97830, 138.36431]], [[35.97849, 138.36455], [35.97848, 138.36465], [35.97835, 138.36466], [35.97834, 138.36454]]] },
  // 中央アルプス：頂上山荘の東の、石で囲った区画の並ぶ砂地（空中写真）。宝剣山荘のテント場は、地図サービスに載っている場所（山荘の北、天狗荘とのあいだ）。輪郭は砂地の広がりからの推定
  駒ヶ岳頂上山荘: { lat: 35.787700, lon: 137.807060, r: 30, sure: 'verified', area: [[[35.787849, 137.806800], [35.787849, 137.807343], [35.787491, 137.807288], [35.787535, 137.806874]]] },
  宝剣山荘: { lat: 35.783430, lon: 137.808980, r: 14, sure: 'estimated', area: [[[35.783330, 137.808890], [35.783560, 137.808830], [35.783580, 137.808990], [35.783340, 137.809130]]] },
  // 山荘から約 100 m 離れた北峰の頂（4〜5 張。記録の写真の座標 5 件）
  大滝山荘: { lat: 36.27445, lon: 137.74317, r: 6, sure: 'verified', spots: [[-3.4, -2.2], [0.4, -3.6], [3.6, -0.8], [0.2, 2.6]] },
  槍ヶ岳山荘: { lat: 36.33993, lon: 137.64569, r: 25, sure: 'verified' },
  南岳小屋: { lat: 36.31712, lon: 137.65021, r: 22, sure: 'verified' },
  // 庭の北東の下、合戦尾根の道の北がわ。空中写真に、段にならした砂れきの地面が写っている（段の土留めの丸太は routebits.ts）
  燕山荘: { lat: 36.40016, lon: 137.71544, r: 26, sure: 'estimated', spots: [[0.8, -14.2], [3.8, -14], [6.6, -13.2], [4.4, 1.8], [1, 2.6], [1.8, 5.8], [5, 5.2], [-0.6, 9.4], [2.8, 9.2], [6.6, 1.2], [1, -20.6], [4.6, -20.2]] },
  // 涸沢小屋と涸沢ヒュッテのあいだの岩の原（空中写真のテントの並び）
  涸沢小屋: { lat: 36.294576, lon: 137.6625, r: 45, sure: 'verified' },
  涸沢ヒュッテ: { lat: 36.294576, lon: 137.6625, r: 45, sure: 'verified' },
  // ヘリポートの北の、石を積んだ段
  穂高岳山荘: { lat: 36.29417, lon: 137.64757, r: 18, sure: 'estimated' },
  // 小屋から離れた南稜の上（公式：北穂高岳の山頂から涸沢側へ徒歩 10 分）。空中写真で、道ぞいの平らな所にテントらしい点が 2 つ見える
  // 道ぞいに、岩の間の平らな区画が約 20、段々に並ぶ（数は記録から。1 つずつの場所は 1 m 標高で平らな所を選んだ推定）
  北穂高小屋: { lat: 36.30193, lon: 137.65243, r: 24, sure: 'estimated', spots: [[-8.7, 5.5], [3, 22], [16.8, 40.2], [37.9, 50.1], [51.7, 52.7], [70.4, 71.1], [-1, 16.5], [27.3, 46.3], [12.7, 18.5], [83.2, 79.8], [-5.9, 8.9], [19.1, 44.8], [50.8, 48], [43.4, 43.6], [5.8, 25.4], [21.2, 30.7], [47.7, 42.3], [40, 41], [83.7, 58.4], [66.5, 68.4]] },
  // 山荘から南東へ約 1 km。地理院地図の行き止まりの歩道の先で、空中写真に砂利の平地・テント・小さな建物（トイレ）が写っている
  雲ノ平山荘: { lat: 36.41709, lon: 137.58631, r: 36, sure: 'verified' },
  // ここから下は、もとは小屋の点と同じ（前庭の上にテントが並んでいた）所。位置は国土地理院の空中写真から
  大天荘: { lat: 36.363618, lon: 137.703381, r: 24, sure: 'verified' },
  // 小屋の北の砂地
  ヒュッテ西岳: { lat: 36.335846, lon: 137.679977, r: 13, sure: 'verified' },
  // 小屋の西の平場（±15 m の推定）
  殺生小屋: { lat: 36.3388, lon: 137.6502, r: 16, sure: 'estimated' },
  // 涸れ沢のすぐ手前の、石をならした段（空中写真に砂利の平地とテントらしい点。1 m 標高でも平ら）。沢の西の岸にも小さな区画があるが、場所を確かめられず入れていない
  岳沢小屋: { lat: 36.276235, lon: 137.646640, r: 16, sure: 'verified', area: [[[36.276211, 137.646491], [36.276246, 137.64656], [36.276278, 137.646655], [36.276305, 137.646757], [36.276229, 137.646761], [36.27619, 137.646699], [36.276143, 137.646603], [36.276187, 137.646525]]] },
  // 小屋の南から双六池までの細長い砂地（約 3,900 ㎡）
  双六小屋: { lat: 36.36860, lon: 137.60134, r: 30, sure: 'verified', area: [[[36.36906, 137.60149], [36.36897, 137.60166], [36.36877, 137.60167], [36.36856, 137.60166], [36.36832, 137.60158], [36.36820, 137.60147], [36.36830, 137.60112], [36.36830, 137.60093], [36.36839, 137.60091], [36.36852, 137.60109], [36.36873, 137.60117], [36.36899, 137.60133]]] },
  // 南のハイマツの中の白い砂地。空中写真に 4 面見えるうちの、中心を読めた 2 面（広さは推定）
  三俣山荘: { lat: 36.394898, lon: 137.596981, r: 28, sure: 'verified', area: [[[36.394930, 137.596917], [36.395032, 137.596871], [36.394976, 137.596683], [36.394874, 137.596729]], [[36.394821, 137.597279], [36.394923, 137.597233], [36.394867, 137.597045], [36.394765, 137.597091]]] },
  // 南東の一段下の砂地（約 13×13 m）。すぐ北にヘリポート
  西穂山荘: { lat: 36.265277, lon: 137.617960, r: 10, sure: 'verified', area: [[[36.265276, 137.618062], [36.265360, 137.617962], [36.265278, 137.617858], [36.265194, 137.617958]]] },
  // 小屋の北西、河原の側
  槍平小屋: { lat: 36.323639, lon: 137.629504, r: 15, sure: 'verified' },
  // 小屋の北東の平場
  徳本峠小屋: { lat: 36.228403, lon: 137.678602, r: 11, sure: 'verified' },
  // 小屋の南へ歩いて 3 分ほどの砂地（1970 年代の空中写真に、草原の中の白い砂地が写っている。いまの写真は雪の時期で見えない）
  黒部五郎小舎: { lat: 36.388511, lon: 137.565680, r: 28, sure: 'estimated', area: [[[36.388674, 137.565512], [36.388719, 137.565669], [36.388710, 137.565869], [36.388583, 137.565858], [36.388538, 137.565691], [36.388592, 137.565557]], [[36.388412, 137.565579], [36.388448, 137.565758], [36.388331, 137.565791], [36.388205, 137.565769], [36.388241, 137.565602]]] },
  // 乗越の砂地の北西、横通岳の側へ入りこんだ所（空中写真に、すじ状にならした砂地とテントらしい点が 2 つ）
  常念小屋: { lat: 36.333958, lon: 137.727310, r: 24, sure: 'estimated', area: [[[36.333913, 137.727042], [36.333958, 137.727098], [36.334012, 137.727265], [36.334030, 137.727466], [36.334066, 137.727521], [36.333940, 137.727521], [36.333922, 137.727455], [36.333895, 137.727321], [36.333832, 137.727287], [36.333850, 137.727187]]] },
  // 山荘の南東の砂れき地（空中写真にテントが十数張）
  蝶ヶ岳ヒュッテ: { lat: 36.288213, lon: 137.725731, r: 24, sure: 'verified', area: [[[36.288367, 137.725731], [36.288222, 137.725954], [36.288078, 137.725809], [36.288069, 137.725619], [36.288132, 137.725497], [36.288258, 137.725653]]] },
  // 山荘の南西、横尾大橋の下流側の林の中の草地（空中写真にテントらしい点）
  横尾山荘: { lat: 36.293063, lon: 137.698559, r: 20, sure: 'verified', area: [[[36.293198, 137.698425], [36.293189, 137.698648], [36.293198, 137.698759], [36.293099, 137.698737], [36.292982, 137.698581], [36.292900, 137.698447], [36.292945, 137.698369], [36.293063, 137.698358]]] },
  // 小屋から少し南（新穂高の側）の、林の切れ間（空中写真に小さな開けた所。±20 m の推定）
  ワサビ平小屋: { lat: 36.310169, lon: 137.595456, r: 13, sure: 'estimated' },
};
