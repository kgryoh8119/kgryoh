// 槍ヶ岳の穂先を、調べた寸法で細かく作る（地形・登り専用と下り専用の道・ハシゴ・鎖・足場・ペンキの印）
//
// 調べたこと（登山記録・山小屋の案内・動画・写真・国土地理院の 5 m 標高から）
// ・肩（槍ヶ岳山荘 3080 m）の裏から山頂（3180 m）まで高さ 100 m。山荘から山頂まで道のりで約 270 m
// ・登りと下りは別の専用ルート。どちらも山荘から見上げた同じ面にあり、中ほどでは 3〜4 m の間をおいて並ぶ。
//   登りは取り付きから左（小槍の側）へ回り込み、下りは右から長い斜めの道で取り付きに戻る
// ・ルートの順番と長さは、登山記録のページ（創楽「槍ヶ岳 槍の穂先ルート紹介 詳細版」）の本文と写真から：
//   登り：岩登り（鎖なし。白いペンキの ○ と ↑）→ 平らな所（A ポイント）で小槍の側へ回り込む → 岩に隠れた斜めの岩場
//     → 1 本目のハシゴ（24 段・約 7 m）→ 短い岩場 → ハシゴ小（5 段）→ 6 本の鉄杭 → 短い岩場 → 鎖場（ガリーを右上へ）
//     → 山頂直下の 2 段のハシゴ（下の段 17 段・約 5 m → 1〜2 人の狭い踊り場 → 少し横にずれた上の段 31 段・約 9 m）。
//     登りの鎖は、この鎖場の 1 か所だけ
//   下り：登りと並んだ 2 段のハシゴ → ガレ場（下り用の矢印のペンキ）→ 15 m の鎖（すぐ右に登りの 6 本の鉄杭）
//     → 5 段のハシゴ小を 2 台 → 岩溝の短い鎖 → 約 5 m のハシゴ → 岩壁の根もとの岩棚を、手の高さの長い鎖（資料では 50 m）で取り付きへ
// ・位置は、山荘の近くからルートの線を描き込んだ写真を、ゲームの地形に合わせたカメラ（空との境目と山頂のハシゴの端で合わせた）から
//   地形へ写し取って決めた（数 m の誤差はある）
// ・ハシゴは幅 45 cm、段は 30 cm ごと、傾きは 70〜80°。上・下・途中を太い金具で岩に留める
// ・鎖は錆びた赤茶色の太い輪。1.5〜2 m ごとの輪の付いたボルトで岩壁の手の高さに留め、少したるむ
// ・山頂は南北に細長い、大きな岩が積み重なった岩場（長さ 13 m・幅 4.4 m ほど、およそ 55 m²）。
//   山頂で撮った動画では、出口から祠まで 10 m あまりあり、10 人ほどが岩に腰かけたり立ったりして散らばっている
//   （人の背丈と比べて測った）。国土地理院の 5 m 標高でも、3176 m より高い所が長さ約 14 m・幅 4〜5 m ある。
//   ハシゴの出口は南の端の西寄り、祠はその対角の北の端の東寄りで、裏は切れ落ちた岩壁
//   （動画：出口から南南西に山荘と大喰岳への稜線、北の奥に祠）
// ・山頂直下の登りと下りのハシゴは並んでいるが、くっついてはいない。上の段の出口どうしは 2 m ほど、
//   下の段は下りの方が右へ斜めに開いて 3〜4 m 離れ、間は足がかりのない急な岩（登山記録の写真から）
// 15 m 格子の地形では岩の段もハシゴの壁も表せないので、穂先のまわり 150 m 四方だけ 0.75 m の格子で持つ。
// 歩く高さ（heightBase）と描く地面（ground.ts）はこの格子を使うので、足もととハシゴの位置がそろう
import type { Noise2 } from './noise.ts';
import { yariDem5, yariDem5Weight, type SpireInfo } from './spire.ts';

/** 区間の設備：歩く・岩登り（鎖はなく、ペンキの印をたどって手足で登る）・鎖・ハシゴ・鉄の足場 */
export type YFeat = 'walk' | 'rock' | 'chain' | 'ladder' | 'pins';

/**
 * ルートの点（局所の座標）。u：取り付きから山頂を見て右（+）、r：山頂から取り付きの向きの水平距離、
 * y：高さ（NaN は地形のまま）。f は手前の点からこの点までの区間の設備
 */
interface YNode { u: number; r: number; y: number; f: YFeat }

const N = NaN;

/**
 * 山頂の岩場：南北に細長い（南の端は u +、北の端は u −）。中心線（u, r）と半分の幅。
 * 長さ約 13 m・幅 4.4 m で、およそ 55 m²（南の端のハシゴの出口はそのままに、北へ長く・東西に広く）
 */
const TOP: [number, number][] = [[2.4, 0.75], [-1.0, 0.35], [-6.0, -0.3]];
const TOP_W = 2.2;
/** 山頂直下のハシゴの下る向き（u, r）：岩場の南の端から南南西（約 208°）へ */
const LD: [number, number] = [0.68, 0.733];
/** 2 本のハシゴの出口のまん中：岩場の南の端の、ふちの 0.4 m ほど外 */
const LO: [number, number] = [TOP[0][0] + LD[0] * (TOP_W + 0.42), TOP[0][1] + LD[1] * (TOP_W + 0.42)];
/** 出口からの位置（a：下る向きへ、b：下から見上げて右へ）のルートの点 */
const at = (a: number, b: number, y: number, f: YFeat): YNode => ({ u: LO[0] + LD[0] * a + LD[1] * b, r: LO[1] + LD[1] * a - LD[0] * b, y, f });

// ルートの点の高さは、国土地理院の 5 m 間隔の標高（DEM5A）の地面に沿わせる（ずれは多くて ±2 m。ハシゴの所だけ、
// 5 m 間隔でならされた崖を戻すため、下の端をデータより低く・上の端を高くする）。
// 局所の座標の山頂は地理院地図の標高点。取り付き 3098 m（r 96）→ A ポイント 3111 m（r 79〜73）→ 1 本目のハシゴ 3124〜3131 m（r 54〜52）
// → 6 本の鉄杭 3137〜3141 m（r 46〜42）→ 鎖場 3151〜3160 m（r 30〜16）→ 2 段のハシゴ 3166〜3180 m

/** 取り付き（登りと下りの分かれ目。山荘からの道はここまで） */
const BASE: [number, number] = [1.5, 96];

/** 登り専用 */
const UP: YNode[] = [
  { u: BASE[0], r: BASE[1], y: N, f: 'walk' },
  // 岩登り（鎖なし。白いペンキの ○ と ↑）：まっすぐ上がってから左（小槍の側）へ
  { u: -0.2, r: 93.6, y: 3100.4, f: 'rock' },
  { u: -2.2, r: 92.2, y: 3102.8, f: 'rock' },
  { u: -4.4, r: 90.6, y: 3105.4, f: 'rock' },
  { u: -5.0, r: 87.6, y: 3107.7, f: 'rock' },
  { u: -4.7, r: 84.0, y: 3109.6, f: 'rock' },
  // A ポイント：急な岩を登りきると平らになり、小槍の側へ回り込む
  { u: -4.2, r: 79.5, y: 3111.3, f: 'walk' },
  { u: -3.4, r: 73.0, y: 3111.7, f: 'walk' },
  // 山荘からは岩に隠れて見えない斜めの岩場（A ポイントまでより少しゆるい）を右上へ
  { u: -2.4, r: 66.0, y: 3113.4, f: 'rock' },
  { u: -1.2, r: 61.0, y: 3117.9, f: 'rock' },
  { u: 0.3, r: 57.5, y: 3121.8, f: 'rock' },
  { u: 1.4, r: 55.3, y: 3123.8, f: 'rock' },
  { u: 0.1, r: 54.3, y: 3123.8, f: 'rock' },
  // 1 本目のハシゴ：24 段・約 7 m（73°）
  { u: -0.15, r: 52.2, y: 3130.7, f: 'ladder' },
  // 短い岩場
  { u: 0.1, r: 50.5, y: 3131.3, f: 'rock' },
  { u: 0.5, r: 48.3, y: 3134.2, f: 'rock' },
  // ハシゴ小：5 段（右の奥に下り専用のハシゴ小が見える）
  { u: 0.6, r: 47.8, y: 3135.6, f: 'ladder' },
  { u: 0.6, r: 45.8, y: 3137.3, f: 'rock' },
  // 6 本の鉄杭の岩場（すぐ右に下りの鎖）
  { u: 0.3, r: 41.6, y: 3141.4, f: 'pins' },
  // 短い岩場
  { u: 0.4, r: 37.5, y: 3144.8, f: 'rock' },
  { u: 0.5, r: 33.2, y: 3148.7, f: 'rock' },
  { u: 0.6, r: 29.5, y: 3150.0, f: 'rock' },
  // 鎖場：ガリー（岩の溝。地面より少し掘り込む）を右上へ（登りの鎖はここだけ）。上に山頂直下の 2 段のハシゴが見える
  { u: 1.6, r: 24.5, y: 3152.8, f: 'chain' },
  { u: 2.9, r: 19.5, y: 3155.9, f: 'chain' },
  { u: 4.0, r: 15.5, y: 3159.1, f: 'chain' },
  // ハシゴの下まで岩場
  { u: 5.0, r: 11.5, y: 3163.0, f: 'rock' },
  { u: 5.5, r: 8.5, y: 3165.0, f: 'rock' },
  // 山頂の南の面：2 段のハシゴの下の踊り場（下りの踊り場とは 3〜4 m 離れる）
  at(3.9, -2.4, 3166, 'rock'),
  // 下の段：17 段・約 5 m（78°）
  at(2.9, -2.3, 3170.9, 'ladder'),
  // 岩棚（TERR）を 1.5 m ほど歩いて、少し横（下りの側）にずれた上の段へ
  at(2.25, -1.6, 3171, 'walk'),
  at(1.59, -1.0, 3171, 'walk'),
  // 上の段：31 段・約 9 m（80°）。上の端は山頂の岩場の南の端（下りの上の段とは 2 m 離れる）
  at(0, -1.0, 3180, 'ladder'),
  // 出口の手すり（縦材が曲がった物）の間をまっすぐ抜けてから山頂へ
  at(-1.25, -1.0, 3180, 'walk'),
  { u: 0, r: 0, y: 3180, f: 'walk' },
];

/** 下り専用 */
const DOWN: YNode[] = [
  { u: 0, r: 0, y: 3180, f: 'walk' },
  // 出口の手すりの間へまっすぐ入る
  at(-1.25, 1.0, 3180, 'walk'),
  at(0, 1.0, 3180, 'walk'),
  // 上の段（登りの上の段と 2 m 離れて並ぶ。垂直に近い）
  at(1.59, 1.0, 3171, 'ladder'),
  at(2.25, 1.7, 3171, 'walk'),
  at(2.9, 2.5, 3170.9, 'walk'),
  // 下の段：登りから離れる向きへ斜めに開く
  at(4.0, 2.8, 3166, 'ladder'),
  // ガレ場：下り用の矢印のペンキをたどって、登りの鎖場の右を左下へ
  { u: 8.6, r: 8.0, y: 3164.0, f: 'rock' },
  { u: 8.0, r: 12.5, y: 3159.7, f: 'rock' },
  { u: 6.9, r: 17.5, y: 3155.4, f: 'rock' },
  { u: 5.6, r: 22.5, y: 3153.2, f: 'rock' },
  { u: 4.3, r: 27.0, y: 3150.4, f: 'rock' },
  // 15 m の鎖：大きな岩の急な斜面（すぐ右に登りの 6 本の鉄杭）
  { u: 3.5, r: 30.0, y: 3148.0, f: 'chain' },
  { u: 3.3, r: 33.0, y: 3145.4, f: 'chain' },
  { u: 3.7, r: 35.0, y: 3143.3, f: 'chain' },
  { u: 3.3, r: 37.5, y: 3141.6, f: 'chain' },
  { u: 3.5, r: 39.5, y: 3140.2, f: 'chain' },
  // 5 段のハシゴ小を 2 台（岩の溝に段違い。登りのハシゴ小の右）
  { u: 3.6, r: 40.1, y: 3138.8, f: 'ladder' },
  { u: 3.9, r: 42.6, y: 3137.9, f: 'rock' },
  { u: 4.0, r: 44.5, y: 3136.8, f: 'rock' },
  { u: 4.1, r: 45.0, y: 3135.4, f: 'ladder' },
  // 右へ下ってから左へ折り返す岩場
  { u: 5.7, r: 47.3, y: 3132.3, f: 'rock' },
  { u: 7.6, r: 47.9, y: 3130.3, f: 'rock' },
  { u: 9.4, r: 48.2, y: 3128.8, f: 'rock' },
  { u: 9.2, r: 49.4, y: 3127.3, f: 'rock' },
  { u: 6.3, r: 51.3, y: 3126.0, f: 'rock' },
  // 岩溝の短い鎖
  { u: 6.0, r: 52.1, y: 3125.0, f: 'chain' },
  { u: 5.7, r: 54.0, y: 3122.9, f: 'chain' },
  // 約 5 m のハシゴ（16 段・70°）
  { u: 5.8, r: 55.7, y: 3118.3, f: 'ladder' },
  // 岩壁の根もとの岩棚を横切り、手の高さの長い鎖（資料では 50 m）で取り付きへ。岩壁は下って右の側。
  // 岩棚は地面より 1 m あまり掘り込んで、山側に岩壁を立てる
  { u: 5.9, r: 60.1, y: 3117.6, f: 'chain' },
  { u: 4.1, r: 60.1, y: 3117.4, f: 'chain' },
  { u: 3.2, r: 60.6, y: 3116.9, f: 'chain' },
  { u: 2.1, r: 62.0, y: 3115.5, f: 'chain' },
  { u: 2.0, r: 68.0, y: 3111.0, f: 'chain' },
  { u: 1.6, r: 75.0, y: 3107.8, f: 'chain' },
  { u: 1.2, r: 82.0, y: 3104.9, f: 'chain' },
  { u: 1.4, r: 88.0, y: 3101.3, f: 'chain' },
  { u: 1.5, r: 92.5, y: 3099.3, f: 'chain' },
  // 鎖は穂先の基部（取り付き）まで。ハシゴの下からここまで約 48 m
  { u: BASE[0], r: BASE[1], y: N, f: 'chain' },
];

/**
 * 上の段と下の段のハシゴの間の岩棚（ふみならされた明るい岩の段）。上の段の岩壁の根もとに沿って横に長い。
 * 登山中の写真で、ハシゴの下に人が腰を下ろせる段と、下りのハシゴへ続く幅 1 m あまりの踏み跡が写っている（寸法は人の大きさからの推定）。
 * at() と同じ座標で、a0：岩壁の根もと、b0〜b1：横の端、y：高さ。外のふちは terrOut(b)
 */
const TERR = { a0: 1.5, b0: -3.1, b1: 3.3, y: 3171 };
/** 岩棚の外のふち（a）：2 本の下の段のハシゴの所で張り出し、間は少しくぼむ */
const terrOut = (b: number) => 2.75 + 0.35 * Math.min(1, Math.abs(b - 0.1) / 2) ** 2;
/** 岩棚のふちからの距離（中は負）。u, r は局所の座標 */
function terrDist(u: number, r: number): number {
  const du = u - LO[0], dr = r - LO[1];
  const a = du * LD[0] + dr * LD[1], b = du * LD[1] - dr * LD[0];
  return Math.max(TERR.a0 - a, a - terrOut(b), TERR.b0 - b, b - TERR.b1);
}

/** 山頂の高さ */
const SUMMIT_Y = 3180;
/** 細かい格子の範囲（1 辺 m）・間隔・端でもとの地形に戻す幅 */
const SIZE = 150, CELL = 0.75, EDGE = 14;

export interface Patch {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  cell: number;
  /** 1 辺の点の数 */
  n: number;
  h: Float32Array;
  /** 端でもとの地形へ戻す幅（m） */
  edge: number;
}

export interface YPt {
  x: number;
  z: number;
  y: number;
  /** 手前の点からこの点までの区間の設備 */
  f: YFeat;
}

export interface YRoute {
  id: 'up' | 'down';
  name: string;
  pts: YPt[];
}

export interface Yari {
  /** 山頂の中心 */
  x: number;
  z: number;
  y: number;
  /** 取り付き（肩）の向き f と、そこから山頂を見て右の向き */
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  routes: YRoute[];
  /** 山頂の岩場の中心線（x, z）と半分の幅 */
  top: [number, number][];
  topW: number;
  /** 山頂直下の 2 本のハシゴの出口のまん中（局所の座標 u, r）と、ハシゴの下る向き（du, dr） */
  exit: { u: number; r: number; du: number; dr: number };
  /** 祠（北の端の東寄り。ハシゴの出口の対角）。yaw は正面の向き（ハシゴの出口の方） */
  shrine: { x: number; z: number; yaw: number };
}

const sm = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 点から線分までの距離と、線分上の位置（0〜1） */
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): [number, number] {
  const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez;
  const u = l2 > 1e-9 ? Math.min(1, Math.max(0, ((px - ax) * ex + (pz - az) * ez) / l2)) : 0;
  return [Math.hypot(ax + ex * u - px, az + ez * u - pz), u];
}

/** 細かい格子の高さ（範囲の外なら null） */
export function patchHeight(P: Patch, x: number, z: number): number | null {
  const fx = (x - P.x0) / P.cell, fz = (z - P.z0) / P.cell;
  if (!(fx >= 0 && fz >= 0 && fx < P.n - 1 && fz < P.n - 1)) return null;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * P.n + i, h = P.h;
  return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + P.n] * (1 - u) + h[k + P.n + 1] * u) * v;
}

/** 細かい格子がどれだけ効いているか（範囲の中ほど 1、端で 0） */
export function patchWeight(P: Patch, x: number, z: number): number {
  const d = Math.min(x - P.x0, P.x1 - x, z - P.z0, P.z1 - z);
  return d <= 0 ? 0 : d >= P.edge ? 1 : sm(0, P.edge, d);
}

/** 山頂の岩場のふちからの距離（中は負） */
export function topDist(Y: Yari, x: number, z: number): number {
  let d = Infinity;
  for (let i = 0; i + 1 < Y.top.length; i++) d = Math.min(d, segDist(x, z, Y.top[i][0], Y.top[i][1], Y.top[i + 1][0], Y.top[i + 1][1])[0]);
  return d - Y.topW;
}

/** ハシゴの間の岩棚のふちからの距離（中は負） */
export function ledgeDist(Y: Yari, x: number, z: number): number {
  const dx = x - Y.x, dz = z - Y.z;
  return terrDist(dx * Y.rx + dz * Y.rz, dx * Y.fx + dz * Y.fz);
}

/**
 * 穂先を作る。base はもとの地形の高さ（15 m 格子の三次補間）、paths は地図の登山道。
 * 細かい格子・ルート・山頂の形と、穂先への地図の道を「分岐まで」に切った登山道の線を返す
 */
export function buildYari(spires: SpireInfo[], base: (x: number, z: number) => number, paths: [number, number][][], noiseA: Noise2, noiseB: Noise2):
  { patch: Patch; yari: Yari; paths: [number, number][][] } | null {
  const sp = spires.find((s) => s.name === '槍ヶ岳');
  if (!sp) return null;
  const sx = sp.x, sz = sp.z;
  // 山頂に着く地図の道（肩から一直線に登る）。山頂から外へ向けて並べる。
  // 地図の道の終わりは、山頂（地理院地図の標高点）から 10 m ほどずれているので、20 m 以内でいちばん近いもの
  let li = -1, line: [number, number][] = [], ld = 20;
  paths.forEach((L, i) => {
    if (L.length < 2) return;
    const a = Math.hypot(L[0][0] - sx, L[0][1] - sz), b = Math.hypot(L[L.length - 1][0] - sx, L[L.length - 1][1] - sz);
    if (a < ld) { ld = a; li = i; line = L.slice(); }
    if (b < ld) { ld = b; li = i; line = L.slice().reverse(); }
  });
  if (li < 0) return null;
  let far = line[line.length - 1];
  for (const q of line) if (Math.hypot(q[0] - sx, q[1] - sz) >= 120) { far = q; break; }
  const fl = Math.hypot(far[0] - sx, far[1] - sz) || 1;
  const fx = (far[0] - sx) / fl, fz = (far[1] - sz) / fl;
  // 取り付きから山頂を見て右
  const rx = fz, rz = -fx;
  const W = (u: number, r: number): [number, number] => [sx + fx * r + rx * u, sz + fz * r + rz * u];
  const local = (x: number, z: number): [number, number] => {
    const dx = x - sx, dz = z - sz;
    return [dx * rx + dz * rz, dx * fx + dz * fz];
  };

  // ---- 分岐（取り付き）までの地図の道
  const split = W(BASE[0], BASE[1]);
  const trunk: [number, number][] = [];
  for (const q of line) {
    const [, r] = local(q[0], q[1]);
    if (r > BASE[1] + 3) trunk.push(q);
  }
  trunk.reverse();
  trunk.push(split);
  const outPaths = paths.filter((_, i) => i !== li);
  if (trunk.length >= 2) outPaths.push(trunk);

  // ---- ルート（世界の座標。高さは決めてある所だけ）
  const mk = (id: 'up' | 'down', name: string, nodes: YNode[]): YRoute => ({
    id, name,
    pts: nodes.map((n) => {
      const [x, z] = W(n.u, n.r);
      return { x, z, y: Number.isNaN(n.y) ? base(x, z) : n.y, f: n.f };
    }),
  });
  const routes = [mk('up', '槍の穂先（登り専用）', UP), mk('down', '槍の穂先（下り専用）', DOWN)];
  const top = TOP.map(([u, r]) => W(u, r));
  const tdist = (x: number, z: number) => {
    let d = Infinity;
    for (let i = 0; i + 1 < top.length; i++) d = Math.min(d, segDist(x, z, top[i][0], top[i][1], top[i + 1][0], top[i + 1][1])[0]);
    return d - TOP_W;
  };

  // ---- 細かい格子
  const cx = sx + fx * 20, cz = sz + fz * 20;
  const x0 = Math.floor((cx - SIZE / 2) / 3) * 3, z0 = Math.floor((cz - SIZE / 2) / 3) * 3;
  const n = Math.round(SIZE / CELL) + 1;
  const P: Patch = { x0, z0, x1: x0 + SIZE, z1: z0 + SIZE, cell: CELL, n, h: new Float32Array(n * n), edge: EDGE };
  const B = new Float32Array(n * n);
  const H = P.h;
  // 1. 地形は国土地理院の 5 m 間隔の標高（DEM5A）をそのまま使う（穂先の太さ・南北に長い頂・北の尾根・小槍のふくらみ）。
  //    5 m 間隔では山頂がならされて 3177.6 m になるので、山頂の岩場（3180 m）とふちの岩壁だけを上に足す（データより低くはしない）。
  //    小槍（西の岩峰）も、ならされたふくらみの上に細い頂を立てる
  const cap = (d: number) => (d <= 0 ? SUMMIT_Y : d < 1.5 ? SUMMIT_Y - 6 * (d / 1.5) ** 0.85 : SUMMIT_Y - 6 - 2.4 * (d - 1.5));
  const subY = (x: number, z: number) => {
    let y = -Infinity;
    for (const s of sp.subs) {
      const d = Math.hypot(x - s.x, z - s.z);
      y = Math.max(y, d < s.r0 ? s.y - 0.8 * (d / s.r0) ** 2 : s.y - 0.8 - s.slope * (d - s.r0));
    }
    return y;
  };
  const ground = (x: number, z: number, b: number) => {
    const y5 = yariDem5(x, z);
    return y5 === null ? b : b + (y5 - b) * yariDem5Weight(x, z);
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * CELL, z = z0 + j * CELL, k = j * n + i;
    const b = base(x, z);
    B[k] = b;
    const d0 = tdist(x, z);
    // 岩壁は平らな柱にせず、縦に走る岩のひだ（出っ張り・溝）をつける
    const d = d0 + (0.6 * noiseA(x / 2.1, z / 2.1) + 0.3 * noiseB(x / 0.8 + 7, z / 0.8)) * sm(0.3, 2.2, d0);
    H[k] = Math.max(ground(x, z, b), cap(d), subY(x, z));
  }
  // 2. 岩の段（層の縁）と割れた岩のでこぼこ。層は山荘から見て右上がりに少し傾く
  const tmp = Float32Array.from(H);
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const k = j * n + i, y = tmp[k];
    const x = x0 + i * CELL, z = z0 + j * CELL;
    const [u, r] = local(x, z);
    const m = sm(3098, 3112, y) * (1 - sm(80, 98, Math.hypot(u, r))) * (tdist(x, z) > 0.8 ? 1 : 0);
    if (m <= 0) continue;
    const gx = (tmp[k + 1] - tmp[k - 1]) / (2 * CELL), gz = (tmp[k + n] - tmp[k - n]) / (2 * CELL);
    const sl = Math.hypot(gx, gz);
    const kk = Math.min(1, Math.max(0, (sl - 0.55) / 0.6)) * m;
    if (kk <= 0) continue;
    const q = y + 0.22 * u + 2.0 * noiseA(x / 19, z / 19);
    const hs = 3.6 + 1.4 * (0.5 + 0.5 * noiseB(x / 31, z / 31));
    const fr = q / hs - Math.floor(q / hs);
    const cut = hs * (fr - fr * fr * fr);
    const rough = (Math.abs(noiseA(x / 3.1 + 40, z / 3.1)) - 0.35) * 0.9 + noiseB(x / 1.3, z / 1.3) * 0.18;
    H[k] = y - cut * 0.75 * kk + rough * kk;
  }
  // 3. ルートの岩棚：道の上は道の高さ、道のわきは急な岩（72°）で地形へつなぐ。近い区間ほど強く効かせる
  type Seg = { ax: number; az: number; ay: number; bx: number; bz: number; by: number; w: number; lad: boolean };
  const segs: Seg[] = [];
  for (const R of routes) for (let i = 0; i + 1 < R.pts.length; i++) {
    const a = R.pts[i], b = R.pts[i + 1];
    const w = b.f === 'ladder' ? 0.6 : b.f === 'walk' && Math.min(a.y, b.y) < 3108 ? 1.2 : 0.85;
    segs.push({ ax: a.x, az: a.z, ay: a.y, bx: b.x, bz: b.z, by: b.y, w, lad: b.f === 'ladder' });
  }
  const K = 3, REACH = 14;
  const near: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * CELL, z = z0 + j * CELL, k = j * n + i;
    const T = H[k];
    let sw = 0, sy = 0;
    near.length = 0;
    for (const s of segs) {
      if (x < Math.min(s.ax, s.bx) - REACH || x > Math.max(s.ax, s.bx) + REACH || z < Math.min(s.az, s.bz) - REACH || z > Math.max(s.az, s.bz) + REACH) continue;
      const [d, f] = segDist(x, z, s.ax, s.az, s.bx, s.bz);
      if (d > s.w + REACH) continue;
      // ハシゴの下の岩は、ハシゴより少し奥（岩から 10 cm ほど浮かせて留める）
      const Y = s.ay + (s.by - s.ay) * f - (s.lad ? 0.5 * Math.sin(Math.PI * f) : 0);
      const e = Math.max(0, d - s.w) * K;
      const c = Math.min(Y + e, Math.max(Y - e, T));
      const w = 1 / (d + 0.05) ** 4;
      sw += w; sy += w * c;
    }
    if (sw > 0) H[k] = sy / sw;
  }
  // 3b. 上の段と下の段のハシゴの間の岩棚：平らにして、外のふちから切れ落とす（岩壁の側はハシゴの壁のまま）
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * CELL, z = z0 + j * CELL, k = j * n + i;
    const [u, r] = local(x, z);
    const d = terrDist(u, r);
    if (d > 2) continue;
    const a = (u - LO[0]) * LD[0] + (r - LO[1]) * LD[1];
    const flat = TERR.y - 0.04 + 0.05 * noiseB(x / 0.9, z / 0.9);
    if (d <= 0.3) H[k] += (flat - H[k]) * (1 - sm(0, 0.3, d));
    else if (a > TERR.a0) H[k] = Math.min(H[k], TERR.y - 3 * (d - 0.3));
  }
  // 4. 山頂の岩場：ほぼ平ら（小さなでこぼこ）。ふちから外は切れ落ちる
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * CELL, z = z0 + j * CELL, k = j * n + i;
    const d = tdist(x, z);
    if (d > 0.6) continue;
    // 大きな岩が積み重なった頂：平らな岩の板のあいだに、ゆるい高まりとくぼみ（±20 cm ほど）
    const flat = SUMMIT_Y - 0.06 + 0.1 * noiseB(x / 1.1, z / 1.1) + 0.09 * noiseA(x / 2.4 + 5, z / 2.4);
    const w = 1 - sm(-0.25, 0.6, d);
    H[k] = H[k] + (Math.max(flat, Math.min(H[k], SUMMIT_Y + 0.2)) - H[k]) * w;
  }
  // 5. 範囲の端でもとの地形に戻す
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    const w = patchWeight(P, x0 + i * CELL, z0 + j * CELL);
    H[k] = B[k] + (H[k] - B[k]) * w;
  }
  // ルートの高さ：決めていない所（裾のガレ）は、でき上がった地形から
  routes.forEach((R, ri) => R.pts.forEach((q, i) => {
    if (Number.isNaN((ri ? DOWN : UP)[i].y)) q.y = patchHeight(P, q.x, q.z) ?? q.y;
  }));

  // 祠：岩場の北の端の東寄り（ハシゴの出口の対角）。正面は南の端（ハシゴを登ってきた人の方）を向く
  const [ex, ez] = W(-6.6, -1.5), [mx, mz] = W(LO[0] - 0.6, LO[1] - 0.6);
  const yari: Yari = {
    x: sx, z: sz, y: SUMMIT_Y, fx, fz, rx, rz, routes, top, topW: TOP_W,
    exit: { u: LO[0], r: LO[1], du: LD[0], dr: LD[1] },
    shrine: { x: ex, z: ez, yaw: Math.atan2(mx - ex, mz - ez) },
  };
  return { patch: P, yari, paths: outPaths };
}

/** ルートの区間ごとの印：1 本目のハシゴの段の数など（説明・描画用） */
export function ladderRungs(a: YPt, b: YPt): number {
  return Math.max(2, Math.round(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.3));
}
