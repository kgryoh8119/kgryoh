// 乗り物の動く時刻（ケーブルカー・リフト・ロープウェイ）。
// 確か：高尾のケーブルカーの始発 8:00・15 分おき・片道約 6 分・夏の終わり 21:15、谷川岳ロープウェイの時刻、新穂高ロープウェイの基本の時刻。
// 推定：高尾のケーブルカーの季節ごとの終わり、高尾のリフト、夏のビアガーデンの期間、西穂高口側の区間も同じ時刻とすること。
// 年や天気・点検で変わるので、画面では「最終の時刻はその日の案内で」と書く
import type { RegionId } from './regions.ts';
import { clamp } from './noise.ts';

export type Ride = 'cable' | 'chair' | 'gondola';
/** 動く時刻 [始まり, 終わり]（時）。off は土日・祝日 */
export function rideHours(region: RegionId, ride: Ride, month: number, day: number, off: boolean): [number, number] {
  const md = month * 100 + day;
  if (region === 'takao') {
    // 冬至の前後は、ダイヤモンド富士を見る人のために夕方おそくまで動く（18 時は推定）
    if (ride === 'cable') return [8, md >= 1220 && md <= 1224 ? 18 : md >= 615 && md <= 1015 ? 21.25 : month === 11 && off ? 18.5 : month === 12 || month <= 2 ? 17.25 : 17.75];
    return [9, month === 12 || month <= 4 ? 16 : 16.5];
  }
  if (region === 'tanigawa') {
    const [a, b] = month === 12 || month <= 3 ? [8.5, 16.5] : [off ? 7 : 8, 17];
    return ride === 'chair' ? [a, b - 0.5] : [a, b];
  }
  return [8.5, 16]; // 新穂高ロープウェイ
}

/** ケーブルカー：15 分おきに発車、片道 6 分。2 両がつるべ式に入れ替わる */
export const CABLE = { every: 15, ride: 6 };
/** 1 両目のいる所 0（ふもと）〜1（山の上）。時刻の外ではどちらかの駅に止まっている */
export function cablePos(clock: number, [a, b]: [number, number]): number {
  // 終わりの時刻に出る便まで
  const m = clamp((clock - a) * 60, 0, (b - a) * 60 + CABLE.ride), n = Math.floor(m / CABLE.every), f = clamp((m - n * CABLE.every) / CABLE.ride, 0, 1);
  // 出るときと着くときはゆっくり
  const u = f * f * (3 - 2 * f) * 0.35 + f * 0.65;
  return n % 2 ? 1 - u : u;
}
