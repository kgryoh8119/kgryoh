// 山小屋の予約（指示書 19-2）、引き返す時刻と途中で下りられる道（19-3）。
// 1 日に歩く時間の見方・小屋から連絡が来る時刻・勧める時刻の余裕は、ゲームの値（推定）。
// 実際の予約先・空きは扱わない（各小屋の公式で確かめて予約する）
import { courseH, lagText, phoneOn, signalOf } from './app.ts';
import { hutStaffed } from './huts.ts';
import { closedWhy } from './hutopen.ts';
import { edgeCost, neighbors, outsideCost, Heap, type Route } from './route.ts';
import type { RegionId } from './regions.ts';
import { sunTimes, type SeasonDef } from './season.ts';
import type { GameState } from './state.ts';
import { fromLonLat, nearestTrail, type Place, type Terrain } from './terrain.ts';

/** 休憩を入れた、コースタイムの倍率 */
const REST = 1.3;

export interface Booking {
  /** 小屋の地点の名前。null は、その夜は小屋に泊まらない */
  hut: string;
  /** 何日目の夜か（初日が 0） */
  night: number;
  state: 'held' | 'stayed' | 'cancelled' | 'noshow';
  /** 夕方の連絡が来た */
  called: boolean;
}

export interface TurnPlan {
  /** ここまでに着く */
  place: string;
  /** この時刻（s.hours と同じ、初日の 0 時からの時間） */
  at: number;
  /** wait：まだ・reached：間に合った・due：時刻が来た・pushed：時刻のあとに着いた */
  state: 'wait' | 'reached' | 'due' | 'pushed';
  /** 知らせた（1 時間前） */
  near: boolean;
}

/** ルートの上にある、泊まれる設備の小屋（閉まっている日も）と、そこまでのコースタイム */
export function lodgesOnRoute(t: Terrain, r: Route): { place: Place; h: number }[] {
  const out: { place: Place; h: number }[] = [];
  for (const p of t.places) {
    if (p.kind !== 'hut' || !p.hut?.lodge) continue;
    let bi = -1, bd = 150;
    // 往復の道では、行きに通る方を先に見つける
    r.pts.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd - 1) { bd = d; bi = i; } });
    if (bi >= 0) out.push({ place: p, h: courseH(r, bi) });
  }
  return out.sort((a, b) => a.h - b.h);
}

type OnRoute = { place: Place; h: number };
const openIn = (t: Terrain, season: SeasonDef, night: number) => (q: OnRoute) => hutStaffed(t.region.id, season, q.place.hut, night);
/** そのうち、night 泊目（初日が 0）に営業している小屋 */
export const hutsOnRoute = (t: Terrain, r: Route, season: SeasonDef, night = 0): OnRoute[] => lodgesOnRoute(t, r).filter(openIn(t, season, night));
/** 泊まるつもりの夜に、ずっと閉まっている小屋と、そのわけ（「7月10日から」など） */
export function shutOnRoute(t: Terrain, r: Route, season: SeasonDef, nights: number): { name: string; why: string }[] {
  return lodgesOnRoute(t, r).filter((q) => Array.from({ length: Math.max(1, nights) }, (_, n) => n).every((n) => !openIn(t, season, n)(q)))
    .map((q) => ({ name: q.place.name, why: closedWhy(t.region.id, season, q.place.hut!, 0) }));
}

/** 閉まっている小屋をとばして歩く区間が、コースタイムでこれより長いときは、手前のテント場に泊まる（推定） */
export const LONG_H = 9;
/** 開いている小屋だけに泊まって歩くとき、いちばん長い 1 日のコースタイム（いちばん楽な分け方で）。泊まれる小屋が足りなければ Infinity */
export function longestDay(r: Route, open: (q: Route['stops'][number], night: number) => boolean, nights: number): number {
  const mid = r.stops.flatMap((q, i) => (i && i < r.stops.length - 1 && q.hut?.lodge && q.kind !== 'tentsite' ? [{ q, h: r.stopH[i] }] : [])), at = [0, ...mid.map((m) => m.h), r.stopH[r.stopH.length - 1]], n = at.length;
  let best = at.map((_, i) => (i ? Infinity : 0));
  // d 日目の終わりに居られるのは、下山口か、その夜に開いている小屋
  for (let d = 0; d <= nights; d++) best = at.map((h, i) => (i < n - 1 && !(i && open(mid[i - 1].q, d)) ? Infinity : Math.min(...at.slice(0, i + 1).map((g, j) => Math.max(best[j], h - g)))));
  return best[n - 1];
}

/** 開いている小屋だけでは 1 日が長すぎて、テント場に泊まる夜がいるか */
export function mustCamp(r: Route, region: RegionId, season: SeasonDef, nights: number): boolean {
  return longestDay(r, (q, n) => hutStaffed(region, season, q.hut, n), nights) > Math.max(LONG_H, longestDay(r, () => true, nights) + 0.5);
}

/**
 * 泊まる小屋の案：15 時ごろまでに着ける、いちばん先の小屋。なければ次の小屋。
 * 開いている小屋が遠すぎる夜は null（閉まっている小屋のテント場に泊まる）
 */
export function suggestHuts(t: Terrain, r: Route, season: SeasonDef, startHour: number, nights: number, plan = ''): (string | null)[] {
  const all = lodgesOnRoute(t, r), huts = all.filter((q) => Array.from({ length: nights }, (_, n) => n).some((n) => openIn(t, season, n)(q))), out: (string | null)[] = [];
  if (!huts.length) return out;
  const long = mustCamp(r, t.region.id, season, nights);
  // コースのおすすめの行程に小屋の名前があれば、それに従う
  const named = huts.filter((q) => plan.includes(q.place.name)).sort((a, b) => plan.indexOf(a.place.name) - plan.indexOf(b.place.name));
  if (nights && named.length >= nights && named.slice(0, nights).every((q, n) => openIn(t, season, n)(q))) return named.slice(0, nights).map((q) => q.place.name);
  let c = 0, clock = startHour;
  for (let n = 0; n < nights; n++) {
    const next = (q: OnRoute) => q.h > c + 0.6 && q.h < r.hours - 0.3, ahead = all.filter((q) => next(q) && openIn(t, season, n)(q));
    // 残りの夜で均等に歩けるように、泊数の多い計画では手前の小屋に泊まる
    const room = Math.min((15 - clock) / REST, n === 0 && nights === 1 ? Infinity : ((r.hours - c) / (nights - n + 1)) * 1.25);
    const best = (L: OnRoute[]) => [...L].reverse().find((q) => q.h - c <= room) ?? L[0], pick = best(ahead);
    // 開いている小屋まで遠すぎるなら、閉まっている小屋のテント場まで
    const camp = !pick || (long && pick.h - c > LONG_H) ? best(all.filter((q) => next(q) && q.place.hut!.tent)) : undefined;
    if (camp && (!pick || camp.h < pick.h)) { out.push(null); c = camp.h; } else if (pick) { out.push(pick.place.name); c = pick.h; } else break;
    clock = 5.5;
  }
  return out;
}

/** 勧める引き返す時刻：日帰りは最初の山頂、泊まりは最初の夜の小屋 */
export function suggestTurn(t: Terrain, r: Route, season: SeasonDef, startHour: number, targets: string[], firstHut: string | null): { place: string; at: number } | null {
  const name = firstHut ?? r.stops.slice(1, -1).find((p) => targets.includes(p.name))?.name ?? r.stops[1]?.name;
  const place = t.places.find((p) => p.name === name);
  if (!place || r.stops.length < 3) return null;
  const h = placeH(r, place), set = sunTimes(Math.round((Date.UTC(2026, season.month - 1, season.day) - Date.UTC(2026, 0, 0)) / 864e5)).set;
  // 日帰り：そこから下りきるのが日没の 1 時間前まで。昼すぎの雷雨を避けて、遅くとも 13 時。泊まり：15 時
  const back = Math.min(r.hours - h, h) * REST;
  const at = Math.min(firstHut ? 15 : 13, set - 1 - (firstHut ? 0 : back));
  // 予定どおりでも間に合わない計画なら、着く予定の 30 分あと
  const eta = startHour + h * REST * 0.95;
  return { place: place.name, at: Math.max(Math.floor(at * 2) / 2, Math.ceil((eta + 0.25) * 2) / 2) };
}

/** 地点までのコースタイム（ルートの上でいちばん近い所） */
export function placeH(r: Route, p: Place): number {
  const at = p.top ?? p;
  let bi = 0, bd = Infinity;
  r.pts.forEach((q, i) => { const d = Math.hypot(q.x - at.x, q.z - at.z); if (d < bd - 1) { bd = d; bi = i; } });
  return courseH(r, bi);
}

// ---------------------------------------------------------------- 途中で下りられる道

/**
 * 地図の範囲の外の下山口。範囲の端で道が切れる所と、そこから先の時間（休憩を除く、推定：直線 5.9 km の平らな道を約 7 km とみて）。
 * ゲームではそこまで歩けないので、場所の一覧には入れず、下りられる道の案内だけに使う
 */
const OUT_HEADS = [{ region: 'alps', name: '高瀬ダム（地図の外）', at: [36.42141, 137.68333], h: 1.8 }] as const;

const trees = new WeakMap<object, Down>();
interface Down { sec: Float64Array; next: Int32Array; head: Int32Array; heads: Place[] }
/** すべての道の点から、登山口までの時間と、次に進む点 */
function downTree(t: Terrain): Down {
  const had = trees.get(t.graph);
  if (had) return had;
  const g = t.graph, sec = new Float64Array(g.n).fill(Infinity), next = new Int32Array(g.n).fill(-1), head = new Int32Array(g.n).fill(-1);
  const heads = t.places.filter((p) => p.kind === 'trailhead'), heap = new Heap(), nb: number[] = [];
  heads.forEach((p, i) => {
    const hit = nearestTrail(t, p.x, p.z), k = hit.trail.node0 + hit.index;
    sec[k] = 0; head[k] = i; heap.push(k, 0);
  });
  for (const o of OUT_HEADS) {
    if (o.region !== t.region.id) continue;
    const [x, z] = fromLonLat(t, o.at[1], o.at[0]), hit = nearestTrail(t, x, z), k = hit.trail.node0 + hit.index;
    if (hit.dist > 40 || !(sec[k] > o.h * 3600)) continue;
    heads.push({ id: o.name, name: o.name, kind: 'trailhead', kana: '', x: hit.pt.x, z: hit.pt.z, y: hit.pt.y });
    sec[k] = o.h * 3600; head[k] = heads.length - 1; heap.push(k, sec[k]);
  }
  const done = new Uint8Array(g.n);
  while (heap.size) {
    const k = heap.pop();
    if (done[k]) continue;
    done[k] = 1;
    for (const j of neighbors(t, k, nb)) {
      if (done[j]) continue;
      const d = sec[k] + edgeCost(t, j, k) + outsideCost(t, j);
      if (d < sec[j]) { sec[j] = d; next[j] = k; head[j] = head[k]; heap.push(j, d); }
    }
  }
  const out = { sec, next, head, heads };
  trees.set(t.graph, out);
  return out;
}

/** いまいる所から、いちばん早く下りられる登山口と時間（休憩を除くコースタイム） */
export function quickestDown(t: Terrain, x: number, z: number): { place: Place; h: number; path: { x: number; z: number }[] } | null {
  const d = downTree(t);
  const hit = nearestTrail(t, x, z);
  let k = hit.trail.node0 + hit.index;
  if (!Number.isFinite(d.sec[k])) return null;
  const place = d.heads[d.head[k]], h = d.sec[k] / 3600, path: { x: number; z: number }[] = [];
  for (let i = 0; k >= 0 && i < 20000; i++, k = d.next[k]) path.push({ x: t.graph.x[k], z: t.graph.z[k] });
  return { place, h, path };
}

export interface Escapes {
  /** ルートから分かれて下りられる所：ルートの点の番号・時間・登山口・道の線 */
  exits: { idx: number; h: number; place: Place; path: { x: number; z: number }[] }[];
  /** 途中で下りる道がない区間：ルートの点の番号とコースタイム */
  gaps: { from: number; to: number; h: number; name: string }[];
}
const cache = new WeakMap<Route, Escapes>();
/** この長さ（コースタイム、時間）より長く、下りる道がない区間を知らせる */
export const GAP_H = 2;

export function escapes(t: Terrain, r: Route): Escapes {
  const had = cache.get(r);
  if (had) return had;
  const g = t.graph, on = new Set(r.pts.map((p) => p.node)), d = downTree(t), nb: number[] = [];
  const exits: Escapes['exits'] = [];
  let last = -1e9;
  r.pts.forEach((p, idx) => {
    if (p.s - last < 120) return;
    let best: Escapes['exits'][0] | null = null;
    for (const j of neighbors(t, p.node, nb).slice()) {
      const h = d.sec[j] / 3600;
      // いまの所からいちばん早い下り方と、あまり変わらない時間で下りられる枝道だけ
      if (on.has(j) || h > (d.sec[p.node] / 3600) * 1.3 + 0.5 || (best && best.h <= h)) continue;
      const path = [{ x: p.x, z: p.z }];
      let off = 0, back = false;
      for (let k = j, q = p.node, i = 0; k >= 0 && i < 20000; i++, q = k, k = d.next[k]) {
        // すぐにルートへ戻る巻き道は、下りる道ではない
        if (on.has(k)) { back = off < 1500; break; }
        off += Math.hypot(g.x[k] - g.x[q], g.z[k] - g.z[q]);
        path.push({ x: g.x[k], z: g.z[k] });
      }
      if (!back) best = { idx, h, place: d.heads[d.head[j]], path };
    }
    if (best) { exits.push(best); last = p.s; }
  });
  // 下りる道のない区間：分かれ道のあいだで、手前では「戻る」、先では「進む」ほうが早く下りられる所。
  // 登山口から登っていくだけの道は、どこでも来た道を戻れば下りられるので数えない
  const marks = [0, ...exits.map((e) => e.idx), r.pts.length - 1], gaps: Escapes['gaps'] = [];
  const seen = new Map<number, number>();
  for (const p of r.pts) seen.set(p.node, (seen.get(p.node) ?? 0) + 1);
  const near = (q: number) => t.places.filter((p) => ['peak', 'hut', 'col', 'trailhead'].includes(p.kind)).reduce((m, p) => (Math.hypot(p.x - r.pts[q].x, p.z - r.pts[q].z) < Math.hypot(m.x - r.pts[q].x, m.z - r.pts[q].z) ? p : m)).name;
  // 小屋（逃げ込める所）のある点
  const huts = t.places.filter((p) => p.kind === 'hut'), hutAt = r.pts.map((q) => huts.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 90));
  for (let i = 1; i < marks.length; i++) {
    let a = marks[i - 1], b = marks[i];
    let twice = 0, split = -1;
    for (let k = a; k <= b; k++) {
      if ((seen.get(r.pts[k].node) ?? 0) > 1) twice++;
      if (split < 0 && k > a && k < b && d.next[r.pts[k].node] === r.pts[k + 1].node && d.next[r.pts[k - 1].node] !== r.pts[k].node) split = k;
    }
    // 往復の道は、来た道をそのまま下りられる
    if (split < 0 || twice / (b - a + 1) > 0.5) continue;
    // 小屋から小屋までにしぼる
    for (let k = split; k > a; k--) if (hutAt[k]) { a = k; break; }
    for (let k = split; k < b; k++) if (hutAt[k]) { b = k; break; }
    const h = courseH(r, b) - courseH(r, a);
    // ほとんど下るだけ（登るだけ）の区間は、それ自体が下りる道
    let ud = 0;
    for (let k = a + 1; k <= b; k++) ud += Math.abs(r.pts[k].y - r.pts[k - 1].y);
    if (h < GAP_H || Math.abs(r.pts[b].y - r.pts[a].y) > ud * 0.7) continue;
    gaps.push({ from: a, to: b, h, name: `${near(a)}〜${near(b)}` });
  }
  const out = { exits, gaps };
  cache.set(r, out);
  return out;
}

// ---------------------------------------------------------------- 歩いているあいだ

type Say = (s: GameState, text: string, level: 'info' | 'good' | 'warn' | 'danger', hold?: number) => void;

/** きょうの夜の予約 */
export const tonight = (s: GameState) => s.app.book?.find((b) => b.night === (s.clock < 4 ? s.day - 1 : s.day) && b.state === 'held') ?? null;

/** まだ残っている、いちばん早い夜の予約 */
export const nextBooking = (s: GameState) => s.app.book?.find((b) => b.state === 'held') ?? null;
/** 下山した：残っている予約は、連絡しないまま泊まらなかったことになる */
export function closeBookings(s: GameState) { for (const b of s.app.book ?? []) if (b.state === 'held') b.state = 'noshow'; }

/** 小屋に連絡して、予約を取り消す */
export function cancelHut(s: GameState, say: Say) {
  const b = nextBooking(s);
  if (!b) { say(s, '残っている予約はない', 'info'); return; }
  if (!phoneOn(s) || signalOf(s) < 0.3) { say(s, '電波がなく、小屋に連絡できない', 'warn', 2); return; }
  b.state = 'cancelled';
  say(s, `${b.hut}に泊まれないと連絡した。「お知らせ、助かります。お気をつけて」`, 'good', 2);
}

/** 毎秒くらい（game.ts から） */
export function stepSafety(s: GameState, say: Say) {
  const a = s.app;
  // 予約した小屋に着けない：17 時半すぎに、小屋から電話が来る（電波があるとき）
  for (const b of a.book ?? []) {
    if (b.state !== 'held') continue;
    const h = s.hours - b.night * 24;
    if (h > 28) {
      b.state = 'noshow';
      say(s, `予約していた${b.hut}に、連絡しないまま泊まらなかった。小屋の人は、遭難を心配して待っていた`, 'warn', 3);
    } else if (h > 17.5 && !b.called && !s.inside && phoneOn(s) && signalOf(s) >= 0.3) {
      b.called = true;
      say(s, `📱 ${b.hut}から電話：「今日はお着きになれそうですか？」着けないときは、Mt.app から取り消しの連絡を`, 'warn', 4);
    }
  }
  const q = a.turn, r = s.route;
  const place = q && (q.state === 'wait' || q.state === 'due') ? s.terrain.places.find((k) => k.name === q.place) : null, at = place?.top ?? place;
  const there = !!q && !!at && (s.stats.summits.includes(q.place) || Math.hypot(at.x - s.player.x, at.z - s.player.z) < 60);
  if (q && q.state === 'due' && there) q.state = 'pushed';
  if (q && q.state === 'wait') {
    if (there) {
      q.state = 'reached';
      say(s, `引き返す時刻（${clockOf(q.at)}）の前に、${q.place}に着いた`, 'good');
    } else if (s.hours >= q.at) {
      q.state = 'due';
      say(s, `⏱ 引き返す時刻（${clockOf(q.at)}）。${q.place}にまだ着いていない。決めたとおり、引き返そう`, 'warn', 4);
    } else if (!q.near && q.at - s.hours < 1) {
      q.near = true;
      say(s, `⏱ 引き返す時刻まで ${lagText(q.at - s.hours)}。${q.place}に間に合わなければ、引き返そう`, 'warn', 2.5);
    }
  }
  // 下山口が近いのに、予約が残っている
  const bk = nextBooking(s);
  if (bk && r && !a.bookTold && s.routeIdx > 0 && r.hours - courseH(r, s.routeIdx) < 0.7) {
    a.bookTold = true;
    say(s, `まもなく下山口。${bk.hut}の予約が残っている。泊まらないなら、Mt.app から取り消しの連絡を`, 'warn', 3);
  }
  // 下りる道のない区間の入口
  if (r && !s.inside && s.player.mode === 'walk') {
    for (const g of escapes(s.terrain, r).gaps) {
      if (s.routeIdx < g.from - 4 || s.routeIdx > g.from + 12 || a.gaps.includes(g.from)) continue;
      a.gaps.push(g.from);
      say(s, `この先、${g.name}はコースタイムで約 ${lagText(Math.round(g.h * 2) / 2)}、途中で下りる道がない。天気・時刻・体力を確かめてから進もう`, 'warn', 4);
    }
  }
}

/** 山行の終わり：時刻を守って引き返したか */
export function turnResult(s: GameState): 'kept' | 'pushed' | null {
  const q = s.app.turn;
  return q?.state === 'due' ? 'kept' : q?.state === 'pushed' ? 'pushed' : null;
}

export const clockOf = (h: number) => `${Math.floor(h / 24) > 0 ? `${Math.floor(h / 24) + 1} 日目 ` : ''}${Math.floor(h % 24)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
