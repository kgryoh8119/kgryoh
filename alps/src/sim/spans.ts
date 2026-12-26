// 記録と写真で形を調べた、短い橋。上高地〜槍ヶ岳の一ノ俣橋・二ノ俣橋・槍見沢の橋と徳沢の 2 本、涸沢への本谷橋（つり橋）、大倉尾根のやせた鞍部の橋。
// どの地域でも同じ仕組みで、床・両岸のたもと・沢の底・手すり・道と沢の線を実物の位置に合わせる。
// 確か：一ノ俣橋・二ノ俣橋の両端と長さ（OpenStreetMap）、床の標高と沢のいちばん低い所（1 m 標高、±0.3〜0.4 m）、槍見沢の橋の位置（1 m 標高の沢の筋、±10 m）、
//   鞍部の橋の位置（5 m 標高でいちばん低い所、±8 m）、本谷橋の両端（空中写真に写った橋、±1.5 m）と両岸の標高（1 m 標高）、橋の作り（2024〜2026 年の記録の写真）。
// 推定：幅と手すりの高さ（写真で人と比べた）、沢の幅、二ノ俣橋の手前の盛り土、槍見沢の橋の長さ、徳沢の 2 本の形、本谷橋の幅・たわみ・柱の間、その上流の仮の板橋（2019 年の写真。いまもあるかは分からない）。
import type { Bridge } from './features.ts';
import { clamp, smoothstep } from './noise.ts';
import type { SeasonDef } from './season.ts';

type LL = readonly [number, number];
type UV = readonly [number, number];
/** ichi 角材の柱と丸太の手すりの木橋、nino 鉄の桁の木橋、logs 角材を並べただけの橋、plank 車も通る板の橋、ridge やせ尾根の板の橋　wire 細いつり橋　spare 沢の石に渡した仮の板 2 枚 */
// ford 橋はなく、流れの中の飛び石を渡る　yoko 縦の丸太に短い横木を並べて打った、手すりのない低い橋
// tsuri 赤さびた丸い鉄の門柱と鉄網の床の、人だけが渡るつり橋
// kago 石を詰めた金網のかごに、板 3 枚ずつの短い橋を渡す
// pier 岩の斜面を横切る桟橋。丸太を組んだ脚で谷側を支える
// hari 太い角材を 2 本ならべただけの、手すりのない橋（桃色のリボンの目印）
// hashi 岩壁のわきの、アルミのハシゴを寝かせて横板を並べた橋
// conc 林道の、低い白い縁の付いたコンクリートの長い橋（人の道でなく、車の道をつなぐ）
export type SpanStyle = 'ichi' | 'nino' | 'logs' | 'plank' | 'ridge' | 'wire' | 'spare' | 'ford' | 'yoko' | 'ike' | 'pier' | 'tsuri' | 'kago' | 'conc' | 'hari' | 'hashi';

interface SpanDef {
  name: string;
  style: SpanStyle;
  /** 登りの手前の端と、先の端 */
  a: LL;
  b: LL;
  /** 床の幅（m） */
  w: number;
  /** 両端の床を、もとの地面からどれだけ上げるか（m） */
  up: UV;
  /** 両端の床の標高（m）。1 m 標高で確かめた橋は、up のかわりにこれを使う */
  y?: UV;
  /** たもとへ出る道の下に盛る土と石：橋の座標の u・v、平らな半径、標高 */
  mound?: (readonly [number, number, number, number])[];
  /** 手すりの高さ（登りの左・右、m）。0 はなし */
  rail: UV;
  /** 沢の底：流れの真ん中の u、v が 1 増えるごとの u のずれ、流れの幅の半分、岸の肩までの幅、深さ、上下流への長さ */
  bed?: { u: number; k: number; half: number; bank: number; deep: number; reach: number };
  /** 水のない、床の下のへこみ：まん中の u、幅の半分、ふちまで、深さ、上下への長さ */
  dent?: { u: number; half: number; bank: number; deep: number; reach: number };
  /** やせ尾根：両側が落ちる深さと、落ち切る所までの幅 */
  thin?: { deep: number; half: number };
  /** 地図の道をつなぎ直す所：道の上の 2 点と、その間に入れる点（橋の座標） */
  from: UV;
  to: UV;
  pre?: UV[];
  post?: UV[];
  /** 地図にない沢の流れ（橋の座標） */
  rill?: UV[];
  /** 真ん中のたわみ（m） */
  sag?: number;
  /** 冬の前に外し、4 月下旬に架ける橋。時期の違う橋は [架ける月日, 外す月日] */
  lift?: boolean | [on: UV, off: UV];
  /** 地図の沢の線がずれている所：線のうち、始まりにいちばん近い所から先を、この線（緯度・経度）に置きかえる */
  flow?: LL[];
  /** 林道のわきの橋：歩く道は橋を通り、車の道は元の線のまま沢を渡る */
  aside?: boolean;
}
/** 冬の前に外す橋が、ない時期か（架けるのは 4 月下旬、外すのは 11 月上旬） */
export const spanLifted = (se: Pick<SeasonDef, 'month' | 'day'>, lift: SpanDef['lift'] = true) => {
  const [on, off] = Array.isArray(lift) ? lift : [[4, 25], [11, 5]], d = se.month * 100 + se.day;
  return d < on[0] * 100 + on[1] || d > off[0] * 100 + off[1];
};

/** 橋の座標：u は登りの手前の端 0 → 先の端、v は登りの右が正（m） */
export interface Span extends SpanDef { x: number; z: number; dx: number; dz: number; len: number; y0: number; y1: number; reach: number; /** いまは外してある。沢は雪でうまり、その上を渡る */ off?: boolean; /** 外してあるが、沢に雪がない：河原へ下りて、石づたいに渡る */ dry?: boolean; /** 沢の底の高さ */ low: number; /** 橋へ寄せる前の、車の道の線 */ lane?: UV[] }

const DEFS: Record<string, SpanDef[]> = {
  // 千畳敷カールの、白い石の沢を渡る 2 つの短い板の橋。位置は空中写真、形は推定
  kisokoma: [
    { name: '', style: 'plank', a: [35.779416, 137.812722], b: [35.779468, 137.812698], w: 1.5, up: [0.1, 0.1], rail: [0, 0], bed: { u: 3, k: 0.3, half: 1.1, bank: 2.6, deep: 0.7, reach: 12 }, from: [-3, 0], to: [9, 0] },
    { name: '', style: 'plank', a: [35.779537, 137.813514], b: [35.779591, 137.813482], w: 1.5, up: [0.1, 0.1], rail: [0, 0], bed: { u: 3.3, k: -0.3, half: 1.1, bank: 2.6, deep: 0.7, reach: 12 }, from: [-3, 0], to: [9.6, 0] },
  ],
  alps: [
    { name: '', style: 'plank', a: [36.2626525, 137.6872302], b: [36.2627522, 137.6873254], w: 2.8, up: [0.12, 0.3], rail: [0, 0], bed: { u: 8, k: 0, half: 2.6, bank: 5.6, deep: 0.7, reach: 12 }, from: [-3, 0.2], to: [16, 0] },
    { name: '', style: 'plank', a: [36.2658695, 137.6902551], b: [36.2659344, 137.6902161], w: 2.8, up: [0.32, 0.4], rail: [0, 0], bed: { u: 4, k: 0, half: 1.5, bank: 3.1, deep: 0.7, reach: 10 }, from: [-3, 0], to: [11, 0] },
    { name: '槍見沢の橋', style: 'logs', a: [36.3101192, 137.7007436], b: [36.310148, 137.7007859], w: 0.92, up: [0, 0], y: [1678.3, 1677.45], rail: [0, 0], bed: { u: 2.5, k: 0.22, half: 0.8, bank: 2, deep: 0.75, reach: 11 }, mound: [[5.9, -1.3, 0.5, 1677.1], [5.1, -4.4, 0.6, 1675.7]], from: [-6.5, -1], to: [5.1, -8.1], pre: [[-3, -0.4]], post: [[5.9, -1.3], [5.1, -4.4]], rill: [[17, 20], [11.6, 14.8], [6.4, 8.5], [3.2, 3.2], [2.5, 0], [0.9, -6.6], [-3.1, -11.2], [-12.8, -24.6]] },
    { name: '一ノ俣橋', style: 'ichi', a: [36.3144251, 137.6986769], b: [36.3146039, 137.6985264], w: 2, up: [0, 0], y: [1706.3, 1706.3], rail: [0.68, 0.68], bed: { u: 17.6, k: 0.06, half: 3, bank: 5.4, deep: 0.35, reach: 19 }, from: [-6.5, -4.1], to: [31, -0.8], pre: [[-3, -1.6], [-1, -0.2]], post: [[26, 0]] },
    { name: '二ノ俣橋', style: 'nino', a: [36.3160398, 137.6953741], b: [36.3161187, 137.6951826], w: 1, up: [0, 0], y: [1708, 1708.1], rail: [1.02, 1.02], bed: { u: 5.2, k: 0.4, half: 2.8, bank: 5.4, deep: 0.55, reach: 20 }, mound: [[-0.6, 0, 1.1, 1707.9], [-1.4, -0.9, 1.1, 1707.95], [-3.3, -2.6, 1.1, 1708], [-5.2, -5, 1.1, 1708.05]], from: [-13.7, -19.1], to: [27.3, -13], pre: [[-10.7, -13.9], [-8, -9.7], [-6, -6.2], [-3.3, -2.6], [-1.2, -0.7]], post: [[20.8, -0.4], [22.8, -3], [25, -7.6]] },
    // 本谷橋：空中写真に写った橋の両端。1 m 標高で左岸 1786.8 m、右岸は岩の上の 1787.5 m。沢の水は 1782.3 m
    { name: '本谷橋', style: 'wire', a: [36.307416, 137.6779582], b: [36.3072412, 137.6778813], w: 0.9, up: [0, 0], y: [1786.9, 1787.4], sag: 0.6, lift: [[6, 1], [11, 5]], rail: [1.1, 1.1], bed: { u: 9.4, k: 0.25, half: 2.8, bank: 4.6, deep: 0.4, reach: 22 }, from: [-2.7, 0.2], to: [23.7, 5.7], post: [[22.3, 1.6]] },
    // すぐ上流の、仮の板の橋 2 本
    { name: '', style: 'spare', a: [36.3073411, 137.6778129], b: [36.3072986, 137.6777943], w: 0.5, up: [0.16, 0.16], lift: [[6, 1], [11, 5]], rail: [0, 0], from: [0, 0], to: [0, 0] },
    { name: '', style: 'spare', a: [36.3073589, 137.6777841], b: [36.3073165, 137.6777655], w: 0.5, up: [0.16, 0.16], lift: [[6, 1], [11, 5]], rail: [0, 0], from: [0, 0], to: [0, 0] },
    // 鏡平のひょうたん池と東の池のあいだ：厚い板 2 枚を並べた長い板の橋。両わきに白っぽい丸太の杭と緑のロープ。両端は空中写真、10 月の中ごろに外す（架ける日は推定）
    // 大槍から槍の肩への道の桟橋（あることと形は道案内の写真から、寸法と位置は推定）。床の下は、岩の斜面のへこみ
    // 三股：本沢を渡る鉄のつり橋（場所は記録の写真の座標、両岸の標高は 5 m 標高の 1412.4 m と 1413 m）。一ノ沢：烏帽子沢と笠原沢の丸太の橋、胸突八丁の上の桟橋 2 つ
    { name: '三股のつり橋', style: 'tsuri', a: [36.3028466, 137.7526551], b: [36.3026041, 137.7525726], w: 1.2, up: [0, 0], y: [1413.5, 1413.9], sag: -0.35, rail: [1.15, 1.15], bed: { u: 13.6, k: -0.1, half: 4.2, bank: 8.5, deep: 1, reach: 26 }, from: [-7.4, -0.9], to: [32.5, -0.4], rill: [[9, 60], [12.4, 30], [13.2, 12], [13.6, 0], [14.4, -12], [16, -30], [19, -60]] },
    { name: '烏帽子沢の丸太の橋', style: 'logs', a: [36.3353819, 137.7499578], b: [36.3353950, 137.7498964], w: 0.9, up: [0.16, 0.16], rail: [0, 0], bed: { u: 2.8, k: 0.1, half: 0.9, bank: 2.1, deep: 0.65, reach: 11 }, from: [-2, 0], to: [8.6, 0.2], rill: [[4.2, 26], [3.4, 13], [2.8, 0], [2, -11], [1, -22]] },
    { name: '笠原沢の丸太の橋', style: 'logs', a: [36.3353927, 137.7426662], b: [36.3354108, 137.7426082], w: 0.9, up: [0.16, 0.16], rail: [0, 0], bed: { u: 2.7, k: 0.2, half: 0.9, bank: 2.1, deep: 0.65, reach: 11 }, from: [-5.1, -1.0], to: [9.9, 0.1], rill: [[9, 30], [5.4, 13], [2.7, 0], [0.4, -11], [-3, -24]] },
    { name: '胸突八丁の上の桟橋（手前）', style: 'pier', a: [36.3348429, 137.7342563], b: [36.3348664, 137.7341615], w: 0.9, up: [0.14, 0.14], rail: [0, 0.9], dent: { u: 4.4, half: 2, bank: 3.6, deep: 0.8, reach: 9 }, from: [-2, 0], to: [12.8, 0.1] },
    { name: '胸突八丁の上の桟橋（先）', style: 'pier', a: [36.3347303, 137.7337411], b: [36.3347416, 137.7336385], w: 0.9, up: [0.14, 0.14], rail: [0, 0.9], dent: { u: 4.6, half: 2, bank: 3.6, deep: 0.8, reach: 9 }, from: [-3.7, -0.1], to: [15.3, 0.0] },
    // 秩父沢：白い大石の谷の、いまの流れだけを渡る短い板の橋 2 つ（2024 年 8 月の記録の写真の座標）。両岸の高さは地面から。幅と段差は推定
    { name: '秩父沢の板の橋', style: 'kago', a: [36.3300628, 137.5934819], b: [36.3301092, 137.5935241], w: 0.72, up: [0.4, 0.4], rail: [0, 0], bed: { u: 1.7, k: 0, half: 0.9, bank: 2.4, deep: 0.8, reach: 14 }, from: [-5, 0], to: [12, 0] },
    // 滝谷の渡り：大石の川原の、いまの流れだけを渡る太い角材の橋（形は 2023〜2024 年の記録の写真 2 件、場所は写真の座標と空中写真の流れの筋、±10 m。長さと幅は写真で人と比べた推定）
    { name: '滝谷の渡りの橋', style: 'hari', a: [36.3120354, 137.6316965], b: [36.3120849, 137.6317277], w: 0.56, up: [0.3, 0.34], rail: [0, 0], bed: { u: 3, k: 0, half: 1.5, bank: 2.9, deep: 0.75, reach: 20 }, from: [-27.7, -22.5], to: [35.2, 1.6], pre: [[-21, -20], [-9, -7], [-2.5, -0.8]], post: [[9, 0.4]] },
    { name: '左俣林道のコンクリートの橋', style: 'conc', a: [36.3204388, 137.5973297], b: [36.3209760, 137.5976575], w: 4.6, up: [0, 0], y: [1478.9, 1476.6], rail: [0.4, 0.4], from: [-3, 0], to: [68, 0] },
    { name: '槍の肩の手前の桟橋', style: 'pier', a: [36.3411201, 137.6471887], b: [36.3411174, 137.647244], w: 0.6, up: [0.12, 0.12], rail: [0, 0], dent: { u: 2.5, half: 1.1, bank: 2.4, deep: 0.8, reach: 9 }, from: [-3, 0], to: [8, 0] },
    { name: '焼岳の上高地側の、かれ沢の板の橋', style: 'yoko', a: [36.235654, 137.609647], b: [36.235612, 137.609536], w: 0.95, up: [0.16, 0.16], rail: [0, 0], dent: { u: 5, half: 2.2, bank: 4.2, deep: 0.35, reach: 9 }, from: [-3, 0], to: [14, 0] },
    { name: '焼岳の岩壁のわきのハシゴの橋', style: 'hashi', a: [36.235413, 137.59844], b: [36.235373, 137.598423], w: 0.56, up: [0.2, 0.12], rail: [0, 0], dent: { u: 2.4, half: 1.1, bank: 2.1, deep: 1.1, reach: 7 }, from: [-0.45, -3.24], to: [6.47, 1.72], pre: [[-0.8, -1.3]], post: [[5.3, 0.4]] },
    { name: 'ひょうたん池の板の橋', style: 'ike', a: [36.346047, 137.603986], b: [36.346307, 137.604083], w: 0.62, up: [0, 0], y: [2277.08, 2277.1], lift: [[6, 20], [10, 15]], rail: [0, 0], from: [-5, 0], to: [35.5, 0] },
  ],
  // 高尾・陣馬：新ハイキングコースの、くぼみを渡る板橋 2 つと、下の 2 つの木の橋（場所は記録の写真の座標。長さと幅は写真からの目測で、推定）
  takao: [
    { name: '新ハイキングコースの板橋（下）', style: 'yoko', a: [35.6587441, 139.1777106], b: [35.6587130, 139.1776662], w: 1.3, up: [0.14, 0.14], rail: [0, 0], dent: { u: 2.6, half: 1.2, bank: 2.5, deep: 0.6, reach: 8 }, from: [-3, 0], to: [8.3, 0] },
    { name: '新ハイキングコースの板橋（上）', style: 'yoko', a: [35.6583369, 139.1767304], b: [35.6583134, 139.1766707], w: 1.2, up: [0.14, 0.14], rail: [0, 0], dent: { u: 3, half: 1.4, bank: 2.9, deep: 0.6, reach: 8 }, from: [-3, 0], to: [9, 0] },
    // 稲荷山コースの入口と 6号路の大山橋：橋だけを写した大きい写真が見つからないので、沢の幅に合わせた木の橋にした（場所は地図の道と沢の交わる所。形・幅・手すりは推定）
    { name: '稲荷山コースの入口の橋', style: 'ichi', a: [35.6309882, 139.2669922], b: [35.6309396, 139.2669886], w: 1.7, up: [0.2, 0.14], rail: [0.95, 0.95], bed: { u: 2.7, k: 0.25, half: 0.8, bank: 2.1, deep: 0.6, reach: 7 }, from: [-3, 0], to: [8.4, 0] },
    { name: '大山橋', style: 'ichi', a: [35.6227718, 139.2510535], b: [35.6227283, 139.2509900], w: 1.4, up: [0.16, 0.2], rail: [0.95, 0.95], bed: { u: 4, k: -1.2, half: 0.9, bank: 2.2, deep: 0.7, reach: 6 }, from: [-3, 0], to: [12.1, 2] },
  ],
  tanzawa: [
    // 勘七ノ沢：橋は流されて、いまは飛び石だけ（2026 年 12 月の記録 2 件）。沢の底は 1 m 標高で 524.0 m
    { name: '勘七ノ沢の渡り', style: 'ford', a: [35.4273745, 139.1554888], b: [35.4273942, 139.1553984], w: 0.7, up: [0, 0], y: [524.3, 524.2], rail: [0, 0], bed: { u: 4.2, k: 0, half: 3.6, bank: 5.6, deep: 0.12, reach: 15 }, from: [-5, 0], to: [13, 0] },
    // 本沢：車は浅い流れを渡り、歩く人はわきの細い橋を渡る。沢の筋は 5 m 標高の谷底に合わせた（地図の線は 10〜15 m 東へずれている）
    { name: '本沢の細い橋', style: 'yoko', a: [35.431386, 139.1512498], b: [35.4314311, 139.1512465], w: 0.7, up: [0.12, 0.12], rail: [0, 0], aside: true, bed: { u: 2.5, k: -0.55, half: 1.3, bank: 2.6, deep: 0.6, reach: 12 }, from: [-5.8, -2.75], to: [8.4, -6.8], post: [[6.4, -1.4]],
      flow: [[35.431702, 139.151485], [35.431629, 139.151441], [35.431566, 139.151375], [35.431485, 139.151319], [35.431431, 139.151275], [35.431391, 139.15122], [35.431359, 139.151165], [35.431314, 139.151121], [35.431269, 139.151121], [35.431224, 139.151154], [35.431179, 139.151154]] },
    // ミズヒ沢：横木を並べた低い橋。林道の終点のすぐ先
    { name: 'ミズヒ沢の橋', style: 'yoko', a: [35.4318547, 139.148829], b: [35.431814, 139.148785], w: 0.8, up: [0.14, 0.14], rail: [0, 0], bed: { u: 3, k: 0.6, half: 1.3, bank: 2.6, deep: 0.6, reach: 12 }, from: [-5, 0], to: [11, 0] },
    { name: 'やせた鞍部の橋', style: 'ridge', a: [35.449446, 139.161311], b: [35.449584, 139.161216], w: 0.8, up: [0.2, 0.15], rail: [0.85, 1.05], thin: { deep: 1.8, half: 4.6 }, from: [-6, 0], to: [23, 0] },
  ],
};

export const spanUV = (s: Span, x: number, z: number): [number, number] => {
  const a = x - s.x, c = z - s.z;
  return [a * s.dx + c * s.dz, -a * s.dz + c * s.dx];
};
export const spanXZ = (s: Span, u: number, v: number): [number, number] => [s.x + s.dx * u - s.dz * v, s.z + s.dz * u + s.dx * v];
/** 橋の床の高さ */
export const spanDeckY = (s: Span, u: number) => { const f = clamp(u / s.len, 0, 1); return s.y0 + (s.y1 - s.y0) * f - 4 * (s.sag ?? 0) * f * (1 - f); };
const near = (s: Span, x: number, z: number) => Math.abs(x - s.x) < s.reach && Math.abs(z - s.z) < s.reach;

type Meta = { lonW: number; latN: number; mLon: number; mLat: number };
const llXZ = ([lat, lon]: LL, m: Meta): [number, number] => [(lon - m.lonW) * m.mLon, (m.latN - lat) * m.mLat];
/** 地域の橋。base は橋を入れる前の地面の高さ */
export function makeSpans(region: string, meta: Meta, base: (x: number, z: number) => number): Span[] {
  return (DEFS[region] ?? []).map((d) => {
    const [x, z] = llXZ(d.a, meta), [x1, z1] = llXZ(d.b, meta), len = Math.hypot(x1 - x, z1 - z);
    return { ...d, x, z, len, dx: (x1 - x) / len, dz: (z1 - z) / len, y0: d.y?.[0] ?? base(x, z) + d.up[0], y1: d.y?.[1] ?? base(x1, z1) + d.up[1], reach: len + 26, low: d.bed ? base(x + ((x1 - x) * d.bed.u) / len, z + ((z1 - z) * d.bed.u) / len) - d.bed.deep : 0 };
  });
}

// ---------------------------------------------------------------- 地面

/** 流れの真ん中からの距離 */
const toFlow = (s: Span, u: number, v: number) => Math.abs(u - s.bed!.u - s.bed!.k * v);
const along = (reach: number, v: number) => 1 - smoothstep(reach * 0.45, reach, Math.abs(v));

/** 沢の底・やせ尾根の両側・両岸のたもとの高さ（y はもとの高さ） */
export function spanHeight(S: Span[], x: number, z: number, y: number): number {
  for (const s of S) {
    if (!near(s, x, z)) continue;
    const [u, v] = spanUV(s, x, z), a = Math.abs(v);
    let g = y;
    if (s.off) {
      // 橋のない時期：沢は雪でうまり、両岸の高さで渡れる
      if (s.style === 'spare') continue;
      if (s.dry) {
        // 雪もない時期：両岸から河原へ、ななめに踏まれた道で下りる
        g -= s.bed!.deep * along(s.bed!.reach, v) * (1 - smoothstep(s.bed!.half, s.bed!.bank, toFlow(s, u, v)));
        const k = smoothstep(-2, 0, u) * (1 - smoothstep(s.len, s.len + 2, u)) * (1 - smoothstep(0.8, 3.4, a));
        y = g + (Math.max(s.low, s.y0 - 0.1 - 0.62 * Math.max(0, u), s.y1 - 0.1 - 0.62 * Math.max(0, s.len - u)) - g) * k;
        continue;
      }
      const k = smoothstep(-3, 0.5, u) * (1 - smoothstep(s.len - 0.5, s.len + 3, u)) * (s.style === 'ike' ? 1 - smoothstep(0.8, 2.4, a) : 1 - smoothstep(4, 17, a)), f = s.y0 + (s.y1 - s.y0) * clamp(u / s.len, 0, 1) - 0.12;
      y = Math.max(y, y + (f - y) * k);
      continue;
    }
    if (s.bed) g -= s.bed.deep * along(s.bed.reach, v) * (1 - smoothstep(s.bed.half, s.bed.bank, toFlow(s, u, v)));
    if (s.dent) g -= s.dent.deep * along(s.dent.reach, v) * (1 - smoothstep(s.dent.half, s.dent.bank, Math.abs(u - s.dent.u)));
    if (s.thin) {
      const k = smoothstep(-5, 2, u) * (1 - smoothstep(s.len - 2, s.len + 5, u));
      g -= k * (0.75 + s.thin.deep * smoothstep(0.5, s.thin.half, a) * (1 - smoothstep(s.thin.half + 2, s.thin.half + 11, a)));
    }
    for (const [mu, mv, r, my] of s.mound ?? []) { const k = 1 - smoothstep(r, r + 2.8, Math.hypot(u - mu, v - mv)); if (k > 0 && my > g) g += (my - g) * k; }
    // たもと：床の高さに合わせてならす
    const first = u < s.len / 2, out = first ? -u : u - s.len, end = first ? s.y0 : s.y1, half = s.w / 2 + 0.5;
    const k = (1 - smoothstep(1, 6.5, out)) * smoothstep(-1.6, -0.2, out) * (1 - smoothstep(half, half + 3, a));
    if (k > 0) g += (end - 0.1 - g) * k;
    // 床の上には土を出さない（描く地面の升は 3 m）
    if (out < 0 && a < half + 1.6) g = Math.min(g, spanDeckY(s, u) - 0.1 - (s.style === 'ike' ? 0.1 : 0.4) * clamp(-out, 0, 1.6));
    y = g;
  }
  return y;
}
/** 橋のまわりでは、細かなでこぼこをおさえる（1 でもとのまま） */
export function spanRough(S: Span[], x: number, z: number): number {
  let k = 1;
  for (const s of S) if (near(s, x, z)) { const [u, v] = spanUV(s, x, z); k = Math.min(k, 0.12 + 0.88 * smoothstep(2, 7, Math.max(-u, u - s.len, Math.abs(v) - s.w / 2))); }
  return k;
}

// ---------------------------------------------------------------- 沢と道の線

/** 沢の底とくずれた斜面の、草の生えない石と砂の濃さ（0〜1） */
export function spanStony(S: Span[], x: number, z: number): number {
  let k = 0;
  for (const s of S) if (near(s, x, z)) {
    const [u, v] = spanUV(s, x, z), a = Math.abs(v);
    if (s.bed) k = Math.max(k, along(s.bed.reach + 3, v) * (1 - smoothstep(s.bed.half + 0.8, s.bed.bank + 0.6, toFlow(s, u, v))));
    if (s.thin) k = Math.max(k, smoothstep(-3, 1, u) * (1 - smoothstep(s.len - 1, s.len + 3, u)) * (1 - smoothstep(s.thin.half, s.thin.half + 4, a)));
  }
  return k;
}
/** 草・ササ・倒木を置かない所：沢の底と、橋の床・たもと */
export const spanNoPlant = (S: Span[], x: number, z: number) => S.some((s) => {
  if (!near(s, x, z)) return false;
  const [u, v] = spanUV(s, x, z);
  return (Math.abs(v) < s.w / 2 + 0.6 && u > -1.6 && u < s.len + 1.6) || spanStony([s], x, z) > 0.4;
});

/** 橋の下を流れる沢の幅（m）。ほかの場所は null */
export function spanWater(S: Span[], x: number, z: number): number | null {
  for (const s of S) if (s.bed && (!s.off || s.dry) && near(s, x, z)) {
    const [u, v] = spanUV(s, x, z), k = along(s.bed.reach, v);
    if (k > 0 && toFlow(s, u, v) < s.bed.bank) return 1.5 + (s.bed.half * 1.7 - 1.5) * k;
  }
  return null;
}
/** 橋を外す時期に、雪でうまって水の見えない所 */
export const spanBuried = (S: Span[], x: number, z: number) => S.some((s) => { if (!s.off || s.dry || !s.bed || !near(s, x, z)) return false; const [u, v] = spanUV(s, x, z); return u > -4 && u < s.len + 4 && Math.abs(v) < 17; });
/** 地図の沢の線を、橋の真ん中の下を通るように寄せる。地図にない沢は足す */
export function spanRivers(S: Span[], R: [number, number][][], meta: Meta): [number, number][][] {
  let out = R;
  for (const s of S) if (s.flow) {
    const F = s.flow.map((p) => llXZ(p, meta)), d = (L: [number, number][]) => Math.min(...L.map(([x, z]) => Math.hypot(x - F[0][0], z - F[0][1]))), best = out.reduce((a, b) => (d(b) < d(a) ? b : a));
    if (d(best) > 40) continue;
    const i = best.findIndex(([x, z]) => Math.hypot(x - F[0][0], z - F[0][1]) === d(best));
    out = out.map((L) => (L === best ? [...L.slice(0, i), ...F] : L));
  }
  for (const s of S) {
    const b = s.bed;
    if (!b) continue;
    if (s.rill) { out = [...out, s.rill.map(([u, v]) => spanXZ(s, u, v))]; continue; }
    out = out.map((L) => {
      if (!L.some(([x, z]) => near(s, x, z))) return L;
      const Q: [number, number][] = [];
      L.forEach(([x, z], i) => {
        const [px, pz] = i ? L[i - 1] : [x, z], n = i ? Math.max(1, Math.ceil(Math.hypot(x - px, z - pz) / 4)) : 1;
        for (let k = i ? 1 : n; k <= n; k++) {
          const X = px + ((x - px) * k) / n, Z = pz + ((z - pz) * k) / n;
          if (k < n && !near(s, X, Z)) continue;
          const [u, v] = spanUV(s, X, Z), c = b.u + b.k * v, f = Math.abs(u - c) < 16 ? 1 - smoothstep(b.reach * 0.3, b.reach + 3, Math.abs(v)) : 0;
          Q.push(f > 0 ? spanXZ(s, u + (c - u) * f, v) : [X, Z]);
        }
      });
      // 地図の線が道の所で切れている沢は、渡りの先まで延ばす（水の帯が飛び石のまわりで途切れないように）
      if (s.style === 'ford') for (const e of [0, 1]) { const q = Q[e ? Q.length - 1 : 0], [u, v] = q ? spanUV(s, q[0], q[1]) : [99, 99]; if (v > 0 && v < 5 && Math.abs(u - b.u) < 5) { const p = spanXZ(s, b.u, -3.2); if (e) Q.push(p); else Q.unshift(p); } }
      return Q;
    });
  }
  return out;
}
/** 地図の道を、橋の上を通るようにつなぎ直す */
export function spanPath(S: Span[], L: [number, number][]): [number, number][] {
  for (const s of S) {
    if (s.style === 'spare' || !L.some(([x, z]) => near(s, x, z))) continue;
    // 道の上で、点にいちばん近い所（線分の番号と割合）
    const hit = (p: UV) => {
      const [x, z] = spanXZ(s, p[0], p[1]);
      let best = { d: Infinity, i: 0, u: 0 };
      for (let i = 0; i + 1 < L.length; i++) {
        const [ax, az] = L[i], dx = L[i + 1][0] - ax, dz = L[i + 1][1] - az, u = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = Math.hypot(ax + dx * u - x, az + dz * u - z);
        if (d < best.d) best = { d, i, u };
      }
      return best;
    };
    const a = hit(s.from), b = hit(s.to);
    if (a.d > 6 || b.d > 6) continue;
    const at = (h: typeof a): [number, number] => [L[h.i][0] + (L[h.i + 1][0] - L[h.i][0]) * h.u, L[h.i][1] + (L[h.i + 1][1] - L[h.i][1]) * h.u];
    const mid: [number, number][] = [...(s.pre ?? []), [0, 0] as const, [s.len, 0] as const, ...(s.post ?? [])].map(([u, v]) => spanXZ(s, u, v));
    const fwd = a.i + a.u < b.i + b.u, [p, q] = fwd ? [a, b] : [b, a];
    if (s.aside) s.lane = [at(p), ...L.slice(p.i + 1, q.i + 1), at(q)];
    L = [...L.slice(0, p.i + 1), at(p), ...(fwd ? mid : mid.reverse()), at(q), ...L.slice(q.i + 1)];
  }
  return L;
}

// ---------------------------------------------------------------- 歩く高さと、ぶつかり

/** 橋の上なら、床の高さ */
export function spanWalkY(S: Span[], x: number, z: number): number | null {
  for (const s of S) if (!s.off && near(s, x, z)) {
    const [u, v] = spanUV(s, x, z);
    if (u >= 0 && u <= s.len && Math.abs(v) <= s.w / 2 + 0.12) return spanDeckY(s, u);
  }
  return null;
}
/** 手すりと床の端から外へは出ない。橋の下へ横から入ろうとしたら止める */
export function spanBlock(S: Span[], x0: number, z0: number, x1: number, z1: number, auto = false): { x: number; z: number; why?: string } | null {
  for (const s of S) {
    if (s.off || (s.style === 'ford' && !auto) || (s.style === 'conc' && auto) || !near(s, x1, z1)) continue; // 飛び石のまわりの浅い流れは、自由に歩ける
    const [u0, v0] = spanUV(s, x0, z0), [u, v] = spanUV(s, x1, z1), R = Math.max(0.25, s.w / 2 - 0.22), sg = Math.sign(v) || 1;
    if (u < 0 || u > s.len) continue;
    const to = (p: number, q: number, why?: string) => { const [x, z] = spanXZ(s, p, q); return { x, z, why }; };
    // 早送りの 1 歩（数 m）で端から入ってくるときは、少しくらい横にずれていても床の上へ。自動で歩いているときは、橋のすぐ横を沢底へ下りて行かないように、いつも
    // 端に沿うときも、足の速さのまま進む（横へ押し戻された分だけ遅くすると、手すりに触れた 1 コマで速さが 0.2 m/s 飛び、ガクッとして見える）。
    // 早送りの大きな 1 歩と、橋を横切る向きのときは、そのまま
    const L = Math.hypot(u - u0, v - v0), dv = sg * R - v0;
    const along = L < 0.3 && Math.abs(u - u0) > L * 0.6 && Math.abs(dv) < L ? u0 + Math.sign(u - u0) * Math.sqrt(L * L - dv * dv) : u;
    if ((auto || u0 < 0 || u0 > s.len) && Math.abs(v) > R && Math.abs(v) < s.w / 2 + 0.6) return to(along, sg * R);
    if (Math.abs(v0) <= s.w / 2 && Math.abs(v) > R) return to(along, sg * R); // 端に沿って歩く
    if (Math.abs(v0) > s.w / 2 && Math.abs(v) <= s.w / 2) {
      // たもとの脇からは、床へ寄せる。真ん中あたりの横からは入れない（自動で歩いているときは、橋の下で止まり続けないように上げる）
      if (auto || Math.min(u0, s.len - u0) < 0.7) return to(u, sg * R);
      return to(u0, v0, '橋の下はくぐれない。たもとから橋の上へ');
    }
  }
  return null;
}
/** 橋の床の上か、外してある橋の渡り場か（池の中でも、ここは通れる） */
export const spanLine = (S: Span[], x: number, z: number) => S.some((s) => { if (!near(s, x, z)) return false; const [u, v] = spanUV(s, x, z); return u > -1 && u < s.len + 1 && Math.abs(v) <= s.w / 2 + (s.off ? 0.8 : 0.2); });
/** 木の板の上か（足音） */
export const spanOn = (S: Span[], x: number, z: number) => S.some((s) => s.style !== 'ford' && s.style !== 'conc' && spanWalkY([s], x, z) !== null);
/** 車の道の、橋へ寄せる前の線に戻す（帯を描くとき） */
export function laneBack<T extends { x: number; z: number }>(S: Span[], P: T[]): T[] {
  for (const s of S) if (s.lane) {
    const near1 = ([x, z]: UV) => P.reduce((b, p, i) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(P[b].x - x, P[b].z - z) ? i : b), 0), n = s.lane.length, i = near1(s.lane[0]), j = near1(s.lane[n - 1]);
    if (Math.hypot(P[i].x - s.lane[0][0], P[i].z - s.lane[0][1]) > 1 || Math.hypot(P[j].x - s.lane[n - 1][0], P[j].z - s.lane[n - 1][1]) > 1) continue;
    const L = s.lane.map(([x, z]) => ({ ...P[i], x, z }));
    P = i < j ? [...P.slice(0, i), ...L, ...P.slice(j + 1)] : [...P.slice(0, j), ...L.reverse(), ...P.slice(i + 1)];
  }
  return P;
}
/** 車の道が、沢の流れを渡る所か（帯を描かず、水を見せる） */
export const laneWet = (S: Span[], x: number, z: number) => S.some((s) => { if (!s.bed || !near(s, x, z)) return false; const [u, v] = spanUV(s, x, z); return along(s.bed.reach, v) > 0 && toFlow(s, u, v) < s.bed.half + 0.15; });

/** 橋の一覧（t.bridges）に入れる。川の線と道の交わりから作った橋は外す */
export function spanBridges(S: Span[], list: Bridge[]): Bridge[] {
  S = S.filter((s) => s.style !== 'spare');
  const mid = (s: Span) => spanXZ(s, s.len / 2, 0);
  return [...list.filter((b) => !S.some((s) => { const [x, z] = mid(s); return Math.hypot(b.x - x, b.z - z) < s.len / 2 + 14; })), ...S.map((s): Bridge => {
    const [x, z] = mid(s);
    return { name: s.name, kind: s.style === 'wire' ? 'suspension' : s.style === 'ford' ? 'stones' : s.style === 'conc' ? 'road' : 'log', span: s.style, camber: -(s.sag ?? 0), x, z, dx: s.dx, dz: s.dz, len: s.len, w: s.w, y0: s.y0, y1: s.y1, y: Math.max(s.y0, s.y1) };
  })];
}
/** 木を生やさない所 [x, z, 半径]：床とたもと、沢の底 */
export function spanClear(S: Span[]): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const s of S) {
    for (let u = -5; u <= s.len + 5; u += 1.5) out.push([...spanXZ(s, u, 0), s.w / 2 + 2]);
    if (s.bed) for (let v = -s.bed.reach; v <= s.bed.reach; v += 2) out.push([...spanXZ(s, s.bed.u + s.bed.k * v, v), s.bed.half + 1]);
    if (s.thin) for (let u = 0; u <= s.len; u += 3) for (let v = -s.thin.half - 4; v <= s.thin.half + 4; v += 3) out.push([...spanXZ(s, u, v), 2.5]);
  }
  return out;
}
