// 山行記録（指示書 13-10）：歩いた道・時刻と、地点ごとの着いた時刻を残し、GPX と 1 枚のまとめ（ui/tripcard.ts）のもとにする
import type { GameState } from './state.ts';
import type { Route } from './route.ts';
import { dateText } from './season.ts';
import { wxDate } from './realwx.ts';

/** 記録の点：x・z・標高・時刻（初日 0 時からの時間） */
export type TripPt = [x: number, z: number, y: number, h: number];
export interface Trip {
  pts: TripPt[];
  /** 点の間隔（m）。長い山行では、間を抜いて広げる */
  gap: number;
  /** 出発のときの道（途中で目的地を変えても、比べるもとは変えない） */
  plan: Route | null;
  /** plan の地点ごとの、着いた時刻と、それまでに歩いた時間（秒） */
  at: ({ h: number; walk: number } | null)[];
}
export const newTrip = (plan: Route | null, h: number): Trip => ({ pts: [], gap: 15, plan, at: plan ? plan.stops.map((_, i) => (i ? null : { h, walk: 0 })) : [] });

const MAX = 2400, NEAR = 45;
export function stepTrip(s: GameState) {
  const t = s.trip, p = s.player, L = t.pts[t.pts.length - 1];
  if (!L || Math.hypot(p.x - L[0], p.z - L[1]) >= t.gap || s.hours - L[3] >= 0.5) {
    t.pts.push([p.x, p.z, p.y, s.hours]);
    if (t.pts.length > MAX) { t.pts = t.pts.filter((_, i) => i % 2 === 0); t.gap *= 2; }
  }
  // 次の地点に着いたか（順に。1 つ飛ばして先に着いたら、飛ばした所は空のまま）
  if (!t.plan) return;
  let k = 0;
  t.at.forEach((q, i) => { if (q) k = i; });
  for (let i = k + 1; i < t.plan.stops.length; i++) {
    const q = t.plan.pts[t.plan.stopIdx[i]];
    // 往復のコースの帰りの地点に、行きで着いたことにしない
    if (Math.hypot(p.x - q.x, p.z - q.z) < NEAR && (i === k + 1 || s.route === t.plan && s.routeIdx >= t.plan.stopIdx[i] - 3)) { t.at[i] = { h: s.hours, walk: s.stats.walkT }; return; }
  }
}

export interface Leg { from: string; to: string; arrive: number; /** かかった時間・歩いた時間・標準のコースタイム（時間） */ all: number; walk: number; std: number; /** 歩いた時間 ÷ コースタイム */ ratio: number }
const short = (n: string) => n.replace(/（.*/, '');
export function legsOf(t: Trip): Leg[] {
  const out: Leg[] = [];
  let a = 0;
  for (let i = 1; i < t.at.length; i++) {
    const q = t.at[i], b = t.at[a];
    if (!q || !b) continue;
    const H = t.plan!.dryH ?? t.plan!.stopH, std = H[i] - H[a], walk = (q.walk - b.walk) / 3600;
    out.push({ from: short(t.plan!.stops[a].name), to: short(t.plan!.stops[i].name), arrive: q.h, all: q.h - b.h, walk, std, ratio: std > 0.02 ? walk / std : 0 });
    a = i;
  }
  return out;
}

/** 出発の日（世界時のミリ秒、日本時間の 0 時）。本物の天気の日付がなければ、2026 年の季節の日付 */
export function tripDay0(s: GameState): number {
  const r = s.realDate && wxDate(s.realDate);
  return Date.UTC(r ? r.y : 2026, s.season.month - 1, s.season.day) - 9 * 36e5;
}
export const tripName = (s: GameState) => {
  const tops = s.stats.summits.map(short), foot = s.trip.plan?.stops[0].name;
  return `${s.realDate ? `${wxDate(s.realDate).y}年` : ''}${dateText(s.season, 0)} ${tops.length ? tops.slice(0, 3).join('・') : foot ? short(foot) : '山歩き'}`;
};

const esc = (x: string) => x.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);
/** GPX で書き出す。本当の山行と取り違えないように、ゲームの記録だと書いておく */
export function tripGpx(s: GameState): string {
  const m = s.terrain.meta, t0 = tripDay0(s);
  const ll = (x: number, z: number) => `lat="${(m.latN - z / m.mLat).toFixed(6)}" lon="${(m.lonW + x / m.mLon).toFixed(6)}"`;
  const time = (h: number) => `<time>${new Date(t0 + h * 36e5).toISOString().slice(0, 19)}Z</time>`;
  const wpt = s.trip.plan ? s.trip.at.flatMap((q, i) => { const c = s.trip.plan!.pts[s.trip.plan!.stopIdx[i]]; return q ? [`<wpt ${ll(c.x, c.z)}>${time(q.h)}<name>${esc(short(s.trip.plan!.stops[i].name))}</name></wpt>`] : []; }) : [];
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="alps-game" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${esc(tripName(s))}（ゲームの記録）</name><desc>登山ゲームの中で歩いた記録です。実際の山行ではありません。</desc></metadata>
${wpt.join('\n')}
<trk><name>${esc(tripName(s))}（ゲームの記録）</name><trkseg>
${s.trip.pts.map(([x, z, y, h]) => `<trkpt ${ll(x, z)}><ele>${y.toFixed(1)}</ele>${time(h)}</trkpt>`).join('\n')}
</trkseg></trk>
</gpx>
`;
}
