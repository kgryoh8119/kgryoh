// 練習の山のコースタイムを、公表されている標準の時間にそろえる。
// 区間の時間が分かっている所はその値、残りは合計が合うように、道の長さと傾きから計算した時間の割合で分ける
import { coursesOf, type Course } from './mountains.ts';
import type { Route } from './route.ts';
import type { RegionId } from './regions.ts';

export function standardRoute(r: Route, c: Course | undefined): Route {
  const std = c?.std;
  if (!c || !std || r.stops.length !== c.stops.length || r.stops.some((q, i) => q.name !== c.stops[i])) return r;
  const calc = r.stopH.map((h, i) => (i ? h - r.stopH[i - 1] : 0));
  const leg = calc.map((h, i) => (i && std.legs?.[i - 1] ? std.legs[i - 1] / 60 : h));
  const n = std.legs?.length ?? 0;
  if (!std.to) {
    const rest = std.min / 60 - leg.slice(0, n + 1).reduce((a, b) => a + b, 0), sum = calc.slice(n + 1).reduce((a, b) => a + b, 0);
    for (let i = n + 1; i < leg.length; i++) leg[i] = (calc[i] / sum) * rest;
  }
  let h = 0;
  const stopH = leg.map((x) => (h += x));
  return { ...r, stopH, hours: h };
}

/** 地点の並びが練習の山のコースと同じなら、そのコースの標準の時間にする */
export const standardFor = (r: Route, region: RegionId): Route =>
  region === 'alps' ? r : standardRoute(r, coursesOf(region).find((c) => c.stops.length === r.stops.length && c.stops.every((n, i) => n === r.stops[i].name)));
