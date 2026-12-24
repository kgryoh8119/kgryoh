// 北アルプスの設備の実際の位置（指示書 16-1）。木道・階段は OpenStreetMap の道（© OpenStreetMap contributors、ODbL。2026-12-23 に確かめた）、
// ハシゴ・鎖は公開の山行記録の写真に付いた座標（ridgegear.ts の表）。写真と文は使わない
import { clamp } from './noise.ts';

type LL = [number, number];
/** 始点・終点と長さ（m） */
export const ALPS_SEGS: { kind: 'stairs' | 'board'; a: LL; b: LL; len: number; /** 道からのずれを許す幅（m。なければ 10） */ tol?: number; sure: 'verified' }[] = ([
  // 明神池・嘉門次小屋のまわり
  ['board', 36.25342, 137.66358, 36.25384, 137.66346, 52], ['board', 36.25363, 137.66363, 36.25344, 137.66384, 29], ['board', 36.25317, 137.66283, 36.25329, 137.66238, 43],
  // 梓川右岸の道（岳沢の湿原〜明神）
  ['board', 36.25531, 137.63867, 36.25386, 137.63754, 203], ['board', 36.25469, 137.63821, 36.25464, 137.63836, 14], ['board', 36.25599, 137.64393, 36.25584, 137.64389, 17],
  ['board', 36.25488, 137.64746, 36.25499, 137.64684, 57], ['board', 36.25458, 137.64961, 36.25468, 137.64859, 92], ['board', 36.25412, 137.65088, 36.25419, 137.65043, 45],
  ['board', 36.25255, 137.6551, 36.25265, 137.65473, 36], ['board', 36.25207, 137.65952, 36.25186, 137.65906, 59], ['board', 36.25232, 137.65993, 36.25234, 137.6601, 16],
  ['board', 36.25234, 137.6601, 36.25219, 137.66252, 233],
  // 田代橋の下流
  ['board', 36.24126, 137.62273, 36.24216, 137.62319, 108],
  // 小池新道（シシウドヶ原〜鏡平）
  ['board', 36.34325, 137.60043, 36.34339, 137.60055, 18], ['board', 36.34293, 137.60021, 36.34307, 137.6003, 19], ['board', 36.34696, 137.60378, 36.34708, 137.60376, 14], ['board', 36.34609, 137.60399, 36.34649, 137.60408, 52],
  // 燕山荘の直下
  ['stairs', 36.3999, 137.71546, 36.39986, 137.71519, 24, 1.5], ['stairs', 36.39986, 137.71519, 36.39971, 137.71522, 17, 1.5],
] as ['stairs' | 'board', number, number, number, number, number, number?][]).map(([kind, a0, a1, b0, b1, len, tol]) => ({ kind, a: [a0, a1], b: [b0, b1], len, tol, sure: 'verified' }));

/**
 * 公開の山行記録（YAMAP）の写真の説明と座標から分かった階段・木道。両端は写真の座標で、同じ道の上の a〜b の間に付ける（端は推定）。
 * 階段は急な所（傾き g より上）、木道・ロープの柵はゆるい所（g より下）だけ。verified は 2 件以上の記録の座標が同じ区間でそろう所。
 * 2026-12-23 に確かめた。記録の番号は data/sources/north-alps-spots.json。写真と文は使わない
 */
export const ALPS_RUNS: { name: string; kind: 'stairs' | 'board' | 'rope'; a: LL; b: LL; g: number; sure: 'verified' | 'estimated' }[] = [
  { name: '三股から蝶ヶ岳への階段（下）', kind: 'stairs', a: [36.30118, 137.75056], b: [36.30195, 137.74329], g: 0.35, sure: 'verified' },
  { name: '蝶沢の上の階段', kind: 'stairs', a: [36.29026, 137.73421], b: [36.28913, 137.72967], g: 0.4, sure: 'verified' },
  { name: '燕岳の山頂の下の階段', kind: 'stairs', a: [36.40605, 137.7128], b: [36.40633, 137.71274], g: 0.3, sure: 'verified' },
  { name: '雲ノ平の木道（テント場〜山荘の先）', kind: 'board', a: [36.4191, 137.58392], b: [36.41416, 137.58822], g: 0.16, sure: 'verified' },
  { name: '雲ノ平の木道（祖父岳の側）', kind: 'board', a: [36.41335, 137.58718], b: [36.41049, 137.58586], g: 0.16, sure: 'verified' },
  { name: '雲ノ平の木道（アラスカ庭園の先〜山荘の手前）', kind: 'board', a: [36.42096, 137.56355], b: [36.42119, 137.57489], g: 0.16, sure: 'verified' },
  { name: '東鎌尾根のハイマツ帯の木の階段', kind: 'stairs', a: [36.33729, 137.66553], b: [36.33742, 137.66599], g: 0.25, sure: 'verified' },
  { name: '大天荘の下の丸太の階段', kind: 'stairs', a: [36.36281, 137.69898], b: [36.36266, 137.69877], g: 0.2, sure: 'estimated' },
  { name: '燕岳から大天井岳への稜線のロープ', kind: 'rope', a: [36.37767, 137.70819], b: [36.37717, 137.70857], g: 0.3, sure: 'estimated' },
  { name: '東天井岳の広場のロープ', kind: 'rope', a: [36.3505, 137.7211], b: [36.35092, 137.72065], g: 0.3, sure: 'estimated' },
  { name: '双六池の木道', kind: 'board', a: [36.36659, 137.60109], b: [36.36758, 137.6013], g: 0.16, sure: 'verified' },
  { name: '西穂高口から西穂山荘への木道', kind: 'board', a: [36.26794, 137.61401], b: [36.26795, 137.61362], g: 0.3, sure: 'estimated' },
];

/**
 * 東鎌尾根の三連ハシゴ（槍ヶ岳へ向かうと、岩の頭から鞍部へ下る）。位置は 5 件の記録の写真の座標が 15 m 以内でそろう。
 * 15 m 間隔の地形では岩の壁がならされてゆるい坂になるので、ハシゴ 3 本（合わせて約 16 m）の高さの壁に戻す。
 * 壁の高さは地形の鞍部と岩の頭の差、傾きは推定
 */
export const TRIPLE = { x: 9175.8, z: 9567.4, dx: 0.607, dz: 0.795, half: 6.2 } as const;
/** 道に沿った距離（鞍部の側が負）と、足す高さ */
const LIFT: [number, number][] = [[-14, 0], [-10.5, -0.2], [-6.2, -1.6], [-2.1, 0.9], [2.1, 3], [6.2, 5.4], [10.9, 3], [15.7, 1], [21, 0]];
export function tripleHeight(x: number, z: number, y: number): number {
  const ox = x - TRIPLE.x, oz = z - TRIPLE.z;
  if (Math.abs(ox) > 28 || Math.abs(oz) > 28) return y;
  const s = ox * TRIPLE.dx + oz * TRIPLE.dz, r = Math.abs(ox * TRIPLE.dz - oz * TRIPLE.dx);
  if (s <= LIFT[0][0] || s >= LIFT[LIFT.length - 1][0] || r > 17) return y;
  let i = 1;
  while (LIFT[i][0] < s) i++;
  const [s0, d0] = LIFT[i - 1], [s1, d1] = LIFT[i], k = clamp((17 - r) / 13, 0, 1);
  return y + (d0 + ((d1 - d0) * (s - s0)) / (s1 - s0)) * k * k * (3 - 2 * k);
}

/**
 * 1 本のハシゴを立てかける小さな岩の段（x, z：ハシゴのまん中、dx, dz：上る向き、up：下と上へずらす高さ）。
 * 15 m 間隔の地形ではゆるい坂になってハシゴが寝てしまうので、前後 9 m（half の長いものは 11 m）の中で坂を段に寄せる。前後の高さは変わらない。段の高さは推定
 */
export const STEPS: readonly { x: number; z: number; dx: number; dz: number; up: number; half?: number }[] = [
  { x: 15977.4, z: 11568.1, dx: -0.923, dz: -0.384, up: 1.5 }, // 前常念岳の手前
  { x: 14215.9, z: 13263.2, dx: -0.168, dz: 0.986, up: 1.5 }, // 蝶槍の北
  { x: 11630.2, z: 7301.8, dx: -0.019, dz: -1, up: 1 }, // 大天荘と大天井ヒュッテのあいだ
  { x: 10290.5, z: 9592.6, dx: 0.879, dz: 0.476, up: 1.6, half: 4.6 }, // 西岳の下（約 10 m、傾き 70 度くらいという記録）
  { x: 8984.9, z: 9490.2, dx: -0.951, dz: 0.309, up: 1.8 }, // 三連ハシゴの先（約 5 m）
];
export function stepHeight(x: number, z: number, y: number): number {
  for (const q of STEPS) {
    const ox = x - q.x, oz = z - q.z;
    if (Math.abs(ox) > 13 || Math.abs(oz) > 13) continue;
    const s = ox * q.dx + oz * q.dz, a = Math.abs(s), r = Math.abs(ox * q.dz - oz * q.dx);
    const h = q.half ?? 2.4, end = h + 6.6;
    if (a >= end || r >= 7) continue;
    const k = clamp((7 - r) / 5, 0, 1);
    return y + Math.sign(s) * q.up * (a < h ? a / h : (end - a) / 6.6) * k * k * (3 - 2 * k);
  }
  return y;
}
