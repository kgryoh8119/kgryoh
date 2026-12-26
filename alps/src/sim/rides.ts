// 乗り物の動く時刻（ケーブルカー・リフト・ロープウェイ）。
// 確か：高尾のケーブルカーの始発 8:00・15 分おき・片道約 6 分・夏の終わり 21:15、谷川岳ロープウェイの時刻、新穂高ロープウェイの基本の時刻。
// 駒ヶ岳ロープウェイ：冬の時刻・混む日の始発と最終・点検の日は 2026 年度の案内から（確か）。ふだんの日の 8:00〜17:00、待ち時間は推定
// 推定：高尾のケーブルカーの季節ごとの終わり、高尾のリフト、夏のビアガーデンの期間、西穂高口側の区間も同じ時刻とすること。
// 年や天気・点検で変わるので、画面では「最終の時刻はその日の案内で」と書く
import type { RegionId } from './regions.ts';
import { clamp } from './noise.ts';
import type { DayKind } from './crowd.ts';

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
  // 駒ヶ岳ロープウェイ：しらび平の始発から、千畳敷の最終まで
  if (region === 'kisokoma') return isWinterRope(md) ? [9 + 5 / 60, 15 + 55 / 60] : [off && month >= 7 && month <= 10 ? 6 : 8, 17];
  return [8.5, 16]; // 新穂高ロープウェイ
}

/** 駒ヶ岳ロープウェイの冬の時刻表の間（12/7〜4/6） */
const isWinterRope = (md: number) => md >= 1207 || md <= 406;
/** 駒ヶ岳ロープウェイ：しらび平 1,662 m → 千畳敷 2,612 m。片道約 7 分、冬は 60 分おき・ほかは 30 分おき */
export const KOMA_ROPE = { ride: 7 / 60, every: (month: number, day: number) => (isWinterRope(month * 100 + day) ? 60 : 30), up: [1662, 2612] };
/** 点検で動かない日（2026 年度の年間カレンダー。年ごとに変わる） */
const ROPE_REST: [number, number][] = [[407, 409], [615, 619], [1201, 1206], [127, 204]];
export const ropeResting = (month: number, day: number): boolean => ROPE_REST.some(([a, b]) => month * 100 + day >= a && month * 100 + day <= b);
/** 乗るまでの待ち時間（時間）。crowd は季節の混み具合。朝の遅い時刻ほど列が長く、混む日の昼前で 2 時間ほど（推定） */
export function ropeWait(crowd: number, kind: DayKind, hour: number): number {
  const h = hour < 7 ? 0.35 : hour < 8 ? 0.6 : hour < 11.5 ? 1 : hour < 13 ? 0.6 : 0.2;
  return Math.round(2 * clamp(crowd, 0, 1) * { week: 0.08, end: 0.5, holiday: 1 }[kind] * h * 12) / 12;
}

/** ケーブルカー：15 分おきに発車、片道 6 分。2 両がつるべ式に入れ替わる */
export const CABLE = { every: 15, ride: 6 };
/** 1 両目のいる所 0（ふもと）〜1（山の上）。時刻の外ではどちらかの駅に止まっている */
export function cablePos(clock: number, [a, b]: [number, number], C: { every: number; ride: number } = CABLE): number {
  // 終わりの時刻に出る便まで
  const m = clamp((clock - a) * 60, 0, (b - a) * 60 + C.ride), n = Math.floor(m / C.every), f = clamp((m - n * C.every) / C.ride, 0, 1);
  // 出るときと着くときはゆっくり
  const u = f * f * (3 - 2 * f) * 0.35 + f * 0.65;
  return n % 2 ? 1 - u : u;
}
