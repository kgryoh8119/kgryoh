// 練習の山のコースタイムを、公表されている標準の時間にそろえる。
// 区間の時間が分かっている所はその値、残りは合計が合うように、道の長さと傾きから計算した時間の割合で分ける
import { coursesOf, type Course } from './mountains.ts';
import type { Route } from './route.ts';
import type { RegionId } from './regions.ts';
import type { SeasonDef } from './season.ts';
import { snowGuess, type Terrain } from './terrain.ts';
import { edgeSeconds } from './route.ts';
import { wadeMul } from './snowpack.ts';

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
  // 途中の地点（山頂）までの時間と、そこから下り切るまでの時間が分かっているとき：それぞれの合計に合わせる
  const scale = (i0: number, i1: number, min: number) => {
    const sum = calc.slice(i0, i1 + 1).reduce((a, b) => a + b, 0);
    for (let i = i0; i <= i1; i++) leg[i] = (calc[i] / sum) * (min / 60);
  };
  if (std.to && !n) scale(1, c.stops.indexOf(std.to), std.min);
  if (std.to && std.down) scale(c.stops.lastIndexOf(std.to) + 1, leg.length - 1, std.down);
  let h = 0;
  const stopH = leg.map((x) => (h += x));
  return { ...r, stopH, hours: h };
}

/** 地点の並びが練習の山のコースと同じなら、そのコースの標準の時間にする */
export const standardFor = (r: Route, region: RegionId): Route =>
  region === 'alps' ? r : standardRoute(r, coursesOf(region).find((c) => c.stops.length === r.stops.length && c.stops.every((n, i) => n === r.stops[i].name)));

/**
 * 冬・残雪期：雪で延びる分を、区間ごとの時間に入れる。歩く画面の雪の速さと同じ式（game.ts）で、
 * 冬はふつうの踏み跡がある日（TRACE）、残雪期はアイゼンありの見込み。雪のない区間は夏のまま
 */
const TRACE = 0.6;
/** 残雪期の硬い雪の上（アイゼンあり）の速さ。慎重に歩く分も入れて、通しで歩かせた時間（夏の 1.3〜1.45 倍）に合わせた */
const HARD = 0.7;
export function snowRoute(t: Terrain, r: Route, se: SeasonDef): Route {
  if (r.dryH || (se.id !== 'winter' && se.id !== 'spring') || !Number.isFinite(se.snowline)) return r;
  const P = r.pts, stopH = [0];
  for (let n = 1; n < r.stops.length; n++) {
    let a = 0, b = 0;
    for (let i = r.stopIdx[n - 1] + 1; i <= r.stopIdx[n]; i++) {
      const sec = edgeSeconds(Math.max(0.5, P[i].s - P[i - 1].s), P[i].y - P[i - 1].y, false, false);
      const d = snowGuess(t, se, P[i].x, P[i].z);
      a += sec; b += d <= 0.12 ? sec : sec / (se.id === 'winter' ? 0.85 * wadeMul(d, TRACE, false, 0) : HARD);
    }
    stopH.push(stopH[n - 1] + (r.stopH[n] - r.stopH[n - 1]) * (a > 0 ? b / a : 1));
  }
  return { ...r, stopH, hours: stopH[stopH.length - 1], dryH: r.stopH };
}
/** 雪で何倍かかるか（雪のない時期は 1） */
export const snowRatio = (r: Route): number => (r.dryH ? r.hours / Math.max(0.01, r.dryH[r.dryH.length - 1]) : 1);
