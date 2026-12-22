// 山小屋の棟・テラス・ヘリポートの表（実物の位置に合わせる）。
// 位置・外形・向き：国土地理院の建物の外形（hutgsi.ts、data/sources/hut-buildings.json）と、シームレス空中写真で屋根を見て決めた。
// 空中写真は建物の外形・登山道のデータと 2〜10 m ずれる所があるので、外形データの側（登山道と同じ座標）に寄せてある。
// 階数・入口・壁と屋根の色・テラス：山行記録の写真を見て決めた。根拠と確かさは data/sources/huts.json。
// 階の高さ（2.7 m）、屋根の傾き、窓の並びは推定
import { HUT_GSI } from './hutgsi.ts';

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
}

export interface SiteDeck {
  e: number;
  s: number;
  L: number;
  W: number;
  az: number;
  kind: 'wood' | 'stone';
  /** 床の高さ：本館の入口の階から（m）。既定は -0.15 */
  dy?: number;
  /** 手すりを付けない */
  rail?: false;
  /** テーブルを並べない */
  bare?: boolean;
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
  /** 屋根の重石 */
  weights?: boolean;
  /** 貯水タンクを並べる（棟の番号） */
  tanks?: number;
  /** 屋根に太陽光パネルを載せる棟の番号 */
  solar?: number[];
}

const WHITE: Rgb = [232, 228, 218], DARK: Rgb = [58, 46, 40], ALU: Rgb = [198, 200, 202];

/** 写真で形を確かめた小屋 */
const DETAILED: Record<string, HutSite> = {
  // 稜線に沿って南北 85 m。えんじの金属の壁と屋根。入口は東（登山道の側）。北の別棟は冬期小屋（公式「山荘正面の北側の建物」）
  槍ヶ岳山荘: {
    lat: 36.3408, lon: 137.64565, kind: 'metal', wall: [150, 74, 68], trim: ALU, roof: [150, 48, 50], solar: [1],
    blocks: [
      { e: 11, s: -20.5, L: 17, W: 10, az: 17, fl: 2, main: true, front: 107, pitch: 0.3 },
      { e: 5.5, s: -1, L: 25, W: 12.5, az: 18, fl: 2, front: 108, pitch: 0.28, below: 1 },
      { e: 14.5, s: -35.5, L: 13, W: 10.5, az: 17, fl: 1, front: 107, pitch: 0.28 },
      { e: -2.5, s: -31, L: 27, W: 9.5, az: 14, fl: 2, pitch: 0.3, below: 1 },
      { e: -5, s: -12.5, L: 9.5, W: 6, az: 98, fl: 1, pitch: 0.25 },
      { e: -4.5, s: 0, L: 14, W: 6.5, az: 170, fl: 1, pitch: 0.25, below: 1 },
      { e: 12, s: -51.5, L: 16, W: 7, az: 91, fl: 2, pitch: 0.3 },
      { e: 4, s: 21.5, L: 12, W: 5.5, az: 3, fl: 1, pitch: 0.3 },
      { e: 24, s: -46.5, L: 12, W: 5, az: 35, fl: 1, small: true },
      { e: -3, s: 41.5, L: 5.5, W: 4.5, az: 8, fl: 1, small: true },
      { e: -8.5, s: 63, L: 5, W: 4.6, az: 12, fl: 1, small: true, y: 3073.8 },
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
    decks: [{ e: 11.5, s: -6.5, L: 15, W: 5, az: 145, kind: 'wood' }],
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
      { e: 9, s: 6, L: 30, W: 9, az: 0, kind: 'stone' },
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
    ],
    decks: [{ e: 10.5, s: 5.5, L: 32, W: 5, az: 51, kind: 'wood', dy: -2.85 }],
  },
  // モレーンの上。赤みのある茶の板張りに赤い屋根、低い石積み。北のテラスは広い。北西の離れは山岳相談所などの石積みの棟
  涸沢ヒュッテ: {
    lat: 36.2939, lon: 137.663, kind: 'board', wall: [160, 88, 58], trim: WHITE, roof: [150, 62, 60],
    blocks: [
      { e: 21, s: 17.5, L: 20, W: 12, az: 142, fl: 1, main: true, front: 322, pitch: 0.35, below: 1 },
      { e: -2, s: 24.5, L: 27, W: 9.5, az: 158, fl: 2, pitch: 0.35, below: 1 },
      { e: 36.5, s: 2.5, L: 22, W: 9, az: 145, fl: 1, pitch: 0.3, below: 1 },
      { e: 11, s: 32, L: 11, W: 6, az: 50, fl: 1, pitch: 0.3 },
      { e: 34.5, s: 26.5, L: 21, W: 6, az: 38, fl: 1, pitch: 0.3, below: 1 },
      { e: -36, s: -27, L: 16, W: 9.5, az: 143, fl: 1, flat: true, wall: [112, 104, 96], roof: [122, 120, 116] },
    ],
    decks: [{ e: 21.5, s: 0, L: 25, W: 11, az: 55, kind: 'wood' }],
  },
  // 稜線の少し東寄り。濃い茶の丸太に、妻は白い壁と黒い梁、赤い屋根。北の妻に小さな切妻の玄関。南に別館と棟が続く
  燕山荘: {
    lat: 36.39923, lon: 137.71525, kind: 'log', wall: [104, 74, 56], trim: WHITE, roof: [168, 78, 66],
    blocks: [
      { e: 3, s: -32.5, L: 26, W: 14, az: 11, fl: 2, main: true, front: 11, pitch: 0.75, below: 1 },
      { e: -2.5, s: -17.5, L: 23, W: 7, az: 102, fl: 2, pitch: 0.5 },
      { e: 2.5, s: 7.5, L: 22, W: 8, az: 167, fl: 2, pitch: 0.5, below: 1 },
      { e: 7.5, s: 24.5, L: 26, W: 8, az: 77, fl: 2, pitch: 0.45, below: 1 },
      { e: -14, s: 41.5, L: 16, W: 6, az: 92, fl: 1, pitch: 0.5 },
      { e: 32, s: 27.5, L: 11, W: 6.8, az: 4, fl: 1, flat: true, wall: [128, 122, 114], roof: [150, 146, 136] },
      { e: 5.5, s: 36, L: 10, W: 5, az: 80, fl: 1, pitch: 0.4 },
      { e: 5.9, s: -47.1, L: 8, W: 3.6, az: 101, fl: 1, ridge: 'W', pitch: 0.55, front: 11, board: true },
    ],
    // 西の前庭のうち、空中写真で色の違うならした所（まわりの白い砂れきは bare.ts）。石敷きとテーブルは推定
    decks: [
      { e: -16.5, s: -31.5, L: 12, W: 11, az: 11, kind: 'stone', rail: false },
    ],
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
  },
  // 樹林の上の端。明るい茶の丸太の 3 階建ての大きな棟と、丸太の柱の並ぶ玄関棟。東に石と板の広場
  西穂山荘: {
    lat: 36.26555, lon: 137.61765, kind: 'log', wall: [156, 106, 64], trim: [120, 78, 50], roof: [176, 92, 88],
    blocks: [
      { e: -4.8, s: 3, L: 23, W: 18.5, az: 46, fl: 3, main: true, front: 136, pitch: 0.42 },
      { e: 0.5, s: 19.5, L: 14.5, W: 10, az: 135, fl: 2, pitch: 0.35, front: 45, below: 1 },
      { e: 18.2, s: -29.5, L: 8, W: 5.8, az: 145, fl: 1, pitch: 0.4 },
      { e: -14, s: 16.3, L: 5.5, W: 4, az: 135, fl: 1, small: true },
    ],
  },
  // 地理院の建物の外形は建て替え前のもので、空中写真の棟と形も位置も違う。棟と広場は空中写真（この場所では登山道のデータと合う）から。
  // 灰色の金属の屋根の大きな 2 棟、西に石敷きの広場。階数と壁の色は推定
  横尾山荘: {
    lat: 36.29336, lon: 137.69929, kind: 'board', wall: [120, 88, 62], trim: DARK, roof: [104, 102, 108],
    blocks: [
      { e: -9, s: 1.5, L: 25, W: 12.5, az: 119, fl: 2, main: true, front: 299, pitch: 0.35 },
      { e: 5.8, s: -23.1, L: 34, W: 12.5, az: 119, fl: 2, pitch: 0.35 },
      { e: -9.5, s: -19.4, L: 11, W: 8.6, az: 119, fl: 2, pitch: 0.35 },
      { e: -4, s: 24, L: 13, W: 10, az: 119, fl: 1, pitch: 0.35, roof: [168, 166, 164] },
      { e: 9.5, s: -6, L: 8, W: 6.5, az: 119, fl: 1, pitch: 0.3, roof: [70, 98, 92] },
      { e: -25, s: 17, L: 8, W: 7, az: 119, fl: 1, small: true, pitch: 0.35, roof: [112, 104, 112] },
      { e: -32.4, s: 25.8, L: 5, W: 4.6, az: 119, fl: 1, small: true, pitch: 0.35, roof: [88, 82, 92] },
    ],
    decks: [{ e: -27, s: -7, L: 16, W: 10, az: 29, kind: 'stone', rail: false }],
  },
  // 地理院の建物の外形がないので、空中写真の屋根から（雪の時期の写真。赤い屋根の端が見える）。階数・壁の色・入口は推定
  黒部五郎小舎: {
    lat: 36.38965, lon: 137.5657, kind: 'board', wall: [116, 78, 54], trim: DARK, roof: [178, 72, 68],
    blocks: [
      { e: -0.2, s: 6.7, L: 14.2, W: 9.5, az: 142, fl: 2, main: true, front: 232, pitch: 0.35 },
      { e: 1.8, s: -4.8, L: 15, W: 8, az: 142, fl: 2, pitch: 0.35 },
      { e: 8.8, s: 3.4, L: 5, W: 3.6, az: 142, fl: 1, small: true },
      { e: -9.8, s: -16, L: 8, W: 5.5, az: 142, fl: 1, small: true },
    ],
  },
};

/**
 * 外形だけを地理院のデータから取った小屋の色（空中写真の屋根の色）。壁の色と階数は推定
 */
const PLAIN: Record<string, { roof: Rgb; wall?: Rgb; fl?: number }> = {
  雲ノ平山荘: { roof: [112, 62, 48], wall: [92, 72, 58], fl: 2 },
  水晶小屋: { roof: [132, 70, 58] }, 三俣山荘: { roof: [168, 84, 62], fl: 2 }, 双六小屋: { roof: [172, 60, 62], fl: 2 },
  鏡平山荘: { roof: [172, 66, 76], fl: 2 }, ワサビ平小屋: { roof: [180, 78, 72], fl: 2 }, 槍平小屋: { roof: [172, 76, 74], fl: 2 },
  殺生ヒュッテ: { roof: [172, 62, 52], fl: 2 }, ヒュッテ大槍: { roof: [180, 88, 84], fl: 2 }, 岳沢小屋: { roof: [172, 60, 58] },
  晴嵐荘: { roof: [104, 124, 134] }, ヒュッテ西岳: { roof: [186, 88, 90], fl: 2 }, 湯俣山荘: { roof: [150, 74, 66] },
  大天井ヒュッテ: { roof: [186, 84, 58] }, 槍沢ロッヂ: { roof: [64, 62, 68], fl: 2 },
  徳澤園: { roof: [150, 86, 74], fl: 2 }, 徳沢ロッヂ: { roof: [92, 88, 98], fl: 2 }, 大天荘: { roof: [178, 92, 66], fl: 2 },
  合戦小屋: { roof: [48, 104, 90], wall: [64, 50, 42] }, 常念小屋: { roof: [184, 92, 64], fl: 2 }, 蝶ヶ岳ヒュッテ: { roof: [188, 96, 70], fl: 2 },
  大滝山荘: { roof: [112, 90, 78] },
  焼岳小屋: { roof: [86, 142, 124], wall: [104, 78, 56] }, 徳本峠小屋: { roof: [170, 104, 78], wall: [98, 72, 52], fl: 2 }, 岩魚留小屋: { roof: [96, 88, 80], wall: [92, 72, 54] },
};
const WALLS: Rgb[] = [[112, 80, 54], [118, 62, 48], [92, 70, 54], [138, 104, 74]];
/** 地理院の注記の名前 → 小屋の名前 */
const GSI_NAME: Record<string, string> = { 槍沢ロッヂ: '槍沢ロッジ', 徳澤園: '徳沢園' };

/** 小屋の表を引く（地図の注記の名前でも、小屋の公式の名前でも） */
export function hutSite(name: string): HutSite | null {
  if (DETAILED[name]) return DETAILED[name];
  const g = HUT_GSI[GSI_NAME[name] ?? name];
  if (!g) return null;
  const pl = PLAIN[Object.keys(GSI_NAME).find((k) => GSI_NAME[k] === name) ?? name];
  const shelter = /避難小屋/.test(name);
  const [lat, lon] = g[0];
  const kLon = 111320 * Math.cos((lat * Math.PI) / 180);
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return {
    lat, lon, kind: shelter ? 'metal' : 'board', wall: pl?.wall ?? WALLS[h % 4], trim: h % 2 ? WHITE : DARK, roof: pl?.roof ?? [120, 70, 62],
    blocks: g.slice(0, 8).map(([la, lo, L, W, az], i) => ({
      e: (lo - lon) * kLon, s: (lat - la) * 110950, L, W, az,
      fl: L * W >= 90 ? pl?.fl ?? 1 : 1, main: i === 0, small: i > 0 && L * W < 45, below: i === 0 || L * W > 60 ? 1 : 0, pitch: 0.4,
    })),
  };
}

// ---------------------------------------------------------------- ヘリポート

export interface PadSite {
  lat: number;
  lon: number;
  /** disc：コンクリートの円盤に H、painted：ならした地面に白い H、planks：木を並べた H、gravel：ならした砂利だけ（印は確かめられない）、lines：砂利の地面にじかに白線の H */
  style: 'disc' | 'painted' | 'planks' | 'gravel' | 'lines';
  /** ならした所の半径（m） */
  r: number;
  sure: 'verified' | 'estimated';
  /** テントを張らない半径（m） */
  clear?: number;
}

/**
 * ヘリポート。根拠のある小屋だけ（表にない小屋には描かない）。座標は登山道・建物と同じ側に寄せたもの。
 * verified：空中写真に H の印が写っている。estimated：ほかの写真・記録と、空中写真のならした地面から決めた
 */
export const HELIPADS: Record<string, PadSite> = {
  // 山荘の前の広場の先、穂先の取り付きの下の砂利の平地。白い H は写真、位置は 2014・2015 年の空中写真の白い印（幅 3〜4 m）から
  槍ヶ岳山荘: { lat: 36.341435, lon: 137.646147, style: 'lines', r: 4.6, sure: 'verified' },
  // 小屋の北、涸沢岳の側の一段高い所。直径約 9 m の円盤と H。実物もテントのすぐそば（写真で 10 m ほど）
  穂高岳山荘: { lat: 36.294014, lon: 137.647637, style: 'disc', r: 4.6, sure: 'verified', clear: 9 },
  // 小屋の南西、モレーンの上
  涸沢ヒュッテ: { lat: 36.29335, lon: 137.662654, style: 'painted', r: 7, sure: 'verified' },
  // 小屋の東の前の砂礫の広場に、木で組んだ H（写真）。位置は写真の向きからで ±5 m
  南岳小屋: { lat: 36.31676, lon: 137.6507, style: 'planks', r: 5.5, sure: 'estimated' },
  // 小屋の南東のならした所。記録に「ヘリポートは翌朝 6 時までに撤収」とあり、テントも張る
  西穂山荘: { lat: 36.265307, lon: 137.617945, style: 'gravel', r: 6, sure: 'estimated', clear: 9 },
};

// ---------------------------------------------------------------- テント場

/** 小屋とは別の位置にあるテント場。r は張る範囲の半径。空中写真のテントの並びから */
export const TENT_SITES: Record<string, { lat: number; lon: number; r: number; sure: 'verified' | 'estimated' }> = {
  槍ヶ岳山荘: { lat: 36.33993, lon: 137.64569, r: 25, sure: 'verified' },
  南岳小屋: { lat: 36.31712, lon: 137.65021, r: 22, sure: 'verified' },
  // 涸沢小屋と涸沢ヒュッテのあいだの岩の原（空中写真のテントの並び）
  涸沢小屋: { lat: 36.294576, lon: 137.6625, r: 45, sure: 'verified' },
  涸沢ヒュッテ: { lat: 36.294576, lon: 137.6625, r: 45, sure: 'verified' },
  // ヘリポートの北の、石を積んだ段
  穂高岳山荘: { lat: 36.29417, lon: 137.64757, r: 18, sure: 'estimated' },
  // 小屋から離れた南稜の上（公式：北穂高岳の山頂から涸沢側へ徒歩 10 分）。空中写真で、道ぞいの平らな所にテントらしい点が 2 つ見える
  北穂高小屋: { lat: 36.30193, lon: 137.65243, r: 24, sure: 'estimated' },
  // 山荘から南東へ約 1 km。地理院地図の行き止まりの歩道の先で、空中写真に砂利の平地・テント・小さな建物（トイレ）が写っている
  雲ノ平山荘: { lat: 36.41709, lon: 137.58631, r: 36, sure: 'verified' },
};
