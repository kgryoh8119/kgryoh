// 混雑（指示書 10-7）：曜日・連休・天気で人の多さが変わり、槍の穂先ではハシゴ待ちの列ができ、槍ヶ岳山荘のテント場は満杯になる。
// 資料：テント場は槍ヶ岳山荘が 39 張・受付順で、埋まったら殺生小屋のテント場（80 張）へ下りる。混んだ日の穂先は、往復 1 時間のところ 2 時間以上かかった記録がある。
// 曜日ごとの人数の割合、待ち時間の時刻ごとの形、テント場が埋まる時刻は推定（ゲームの値）
import { clamp } from './noise.ts';
import { say } from './log.ts';
import { dayOfYear, type SeasonDef } from './season.ts';
import { nearestTrail, placeByName, type Terrain } from './terrain.ts';
import { shortestNodes } from './route.ts';
import { hokenQueue } from './hoken.ts';
import type { GameState, Npc } from './state.ts';

/** 計画で選ぶ、出発する日 */
export type DayPick = 'week' | 'end' | 'holiday';
/** 出発日の曜日（0 が月曜）。long：月曜まで休みの 3 連休。fixed：計画で選んだ（暦の祝日を見ない） */
export interface Week { dow: number; long?: boolean; fixed?: boolean }
export const DOW = ['月', '火', '水', '木', '金', '土', '日'];
export const PICKS: { id: DayPick; label: string; note: string }[] = [
  { id: 'week', label: '平日', note: '火曜日に出発。小屋も穂先もすいている' },
  { id: 'end', label: '週末', note: '土曜日に出発。土曜の夜の小屋とテント場が混む' },
  { id: 'holiday', label: '3 連休', note: '土曜日に出発。穂先のハシゴに長い列。朝早くが勝負' },
];
/** 中央アルプスは、ハシゴではなくロープウェイの列 */
const PICKS_KOMA: typeof PICKS = [
  { id: 'week', label: '平日', note: '火曜日に出発。ロープウェイも小屋もすいている' },
  { id: 'end', label: '週末', note: '土曜日に出発。ロープウェイの列と、土曜の夜の小屋が混む' },
  { id: 'holiday', label: '3 連休', note: '土曜日に出発。朝のロープウェイに長い列。始発に並ぶか、前の日から泊まる' },
];
export const picksOf = (region: string) => (region === 'kisokoma' ? PICKS_KOMA : PICKS);
export const weekOf = (pick: DayPick | undefined): Week | undefined => (pick === 'week' ? { dow: 1, fixed: true } : pick === 'end' ? { dow: 5, fixed: true } : pick === 'holiday' ? { dow: 5, long: true, fixed: true } : undefined);
/** 本当の日付の曜日 */
export const weekOfDate = (date: string): Week => ({ dow: (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7 });

export type DayKind = 'week' | 'end' | 'holiday';
/** day は出発日からの日数。曜日が決まっていなければ、日付から決めた仮の曜日 */
export function dayOf(se: SeasonDef, day: number): { dow: number; off: boolean; kind: DayKind } {
  const w = se.week, dow = ((w ? w.dow : se.day) + day) % 7;
  const doy = dayOfYear(se.month, se.day) + day;
  // ゴールデンウィーク（5/3〜5/5）と、山の日からお盆（8/11〜8/16）
  const cal = !w?.fixed && ((doy >= 123 && doy <= 125) || (doy >= 223 && doy <= 228)), long = !!w?.long && day <= 2;
  const off = dow >= 5 || cal || long;
  return { dow, off, kind: cal || long ? 'holiday' : off ? 'end' : 'week' };
}
export const DAY_LABEL: Record<DayKind, string> = { week: '平日', end: '週末', holiday: '連休' };

const WET: Record<string, number> = { rain: 0.6, storm: 0.15, thunder: 0.3, snow: 0.6, blizzard: 0.1, fog: 0.85 };
/** 山にいる人の多さの倍率（ふつうの日を 1 とする） */
export function dayMul(s: GameState): number {
  return { week: 0.7, end: 1.15, holiday: 1.5 }[dayOf(s.season, s.day).kind] * (WET[s.weather.kind] ?? 1);
}
/** 夜の小屋とテント場の混み方。次の日が休みの夜が混む */
export function nightMul(se: SeasonDef, day: number): number {
  const a = dayOf(se, day), b = dayOf(se, day + 1);
  return !b.off || !a.off ? (a.off || b.off ? 0.9 : 0.8) : a.kind === 'holiday' ? 1.35 : 1.15;
}

// ---------------------------------------------------------------- テント場

export const YARI_TENT = '槍ヶ岳山荘', TENT_CAP = 39;
/** 槍ヶ岳山荘のテント場が埋まる時刻。埋まらない日は null */
export function tentFullAt(se: SeasonDef, day: number): number | null {
  if (se.crowd < 0.7) return null;
  const m = nightMul(se, day);
  return m > 1.3 ? 12 : m > 1.1 ? 14 : null;
}
export const tentFull = (s: GameState, hut: string | undefined) => {
  if (hut !== YARI_TENT) return false;
  const at = tentFullAt(s.season, s.day);
  return at !== null && s.clock >= at && s.clock < 24;
};

// ---------------------------------------------------------------- 穂先のハシゴ待ち

/** 時刻ごとの混み方 0〜1：ご来光に少し、朝食のあとから昼すぎが山 */
const SHAPE: [number, number][] = [[3.5, 0], [4.2, 0.3], [5.3, 0.3], [6, 0.12], [7, 0.3], [8.5, 0.9], [10, 1], [13, 1], [15, 0.6], [16.5, 0.2], [18, 0]];
export function queueShape(h: number): number {
  for (let i = 1; i < SHAPE.length; i++) if (h < SHAPE[i][0]) { const [a, p] = SHAPE[i - 1], [b, q] = SHAPE[i]; return h < a ? 0 : p + ((q - p) * (h - a)) / (b - a); }
  return 0;
}
/** 穂先の登りと下りで、ふだんより長くかかる時間（分） */
export function queueMin(se: SeasonDef, day: number, h: number, sky: string): { up: number; down: number } {
  if (se.icy) return { up: 0, down: 0 };
  const k = clamp(se.crowd, 0, 1) * { week: 0.06, end: 0.45, holiday: 1 }[dayOf(se, day).kind] * queueShape(h) * (sky === 'clear' || sky === 'cloudy' ? 1 : sky === 'fog' ? 0.7 : 0.1);
  return { up: 45 * k, down: 25 * k };
}

/** 宝剣岳の鎖の順番待ち（分）：混む日で 5〜20 分（推定） */
export const chainMin = (se: SeasonDef, day: number, h: number, sky: string) => (queueMin(se, day, h, sky).up / 45) * 20;

export interface Queue {
  /** 待っている所：0 取り付き・1 最後のハシゴの下・2 下りのハシゴの上（宝剣岳は、0 南の下りの鎖・1 山頂の北の鎖・2 北のよじ登る鎖） */
  at: number; left: number; total: number; people: number;
  /** 列の人（先頭から）と、次に数える番号 */
  ids: number[];
}
interface Line { pts: { x: number; z: number; y: number }[]; cum: Float32Array; len: number; /** 位置をさがす範囲（下りの道は、登りの線では見ない） */ to: number; spots: { s: number; share: number; max: number; gap: number }[] }
const cache = new WeakMap<object, Line[] | null>();
const measure = (pts: Line['pts']) => { const cum = new Float32Array(pts.length); for (let k = 1; k < pts.length; k++) cum[k] = cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z); return cum; };
/** 登り（山荘→取り付き→頂上→下りの道）と、下りの線 */
function lines(t: Terrain): Line[] | null {
  const old = cache.get(t.trails);
  if (old !== undefined) return old;
  if (t.region.id === 'kisokoma') {
    const K = hokenQueue(t), out = K && K.map((q) => { const cum = measure(q.pts); return { pts: q.pts, cum, len: cum[cum.length - 1], to: Infinity, spots: q.spots }; });
    cache.set(t.trails, out);
    return out;
  }
  if (!t.yari) return null;
  const up = t.trails.find((r) => r.id === 'yup'), dn = t.trails.find((r) => r.id === 'ydown'), hut = placeByName(t, YARI_TENT);
  let out: Line[] | null = null;
  if (up && dn && hut) {
    const g = t.graph, a = up.pts[0];
    let end = -1, bd = 9;
    for (let k = 0; k < g.x.length; k++) { const d = Math.hypot(g.x[k] - a.x, g.z[k] - a.z); if (d < bd && !t.trails[g.trail[k]].oneway) { bd = d; end = k; } }
    const hit = nearestTrail(t, hut.x, hut.z), near = hit.trail.pts[hit.index];
    let st = -1, sd = 1e9;
    for (let k = 0; k < g.x.length; k++) { const d = Math.hypot(g.x[k] - near.x, g.z[k] - near.z); if (d < sd) { sd = d; st = k; } }
    const way = end >= 0 && st >= 0 ? shortestNodes(t, st, end) ?? [] : [];
    const lead = way.map((k) => { const p = t.trails[g.trail[k]].pts[g.pt[k]]; return { x: p.x, z: p.z, y: p.y }; });
    const pts = [...lead, ...up.pts, ...dn.pts].map((p) => ({ x: p.x, z: p.z, y: p.y })), cum = measure(pts), s0 = cum[lead.length];
    const last = up.pts.filter((p) => p.feat === 'ladder').at(-1)!.s, prev = up.pts.filter((p) => p.feat === 'ladder' && p.s < last - 1.5).map((p) => p.s).filter((q) => q > last - 8);
    const dp = dn.pts.map((p) => ({ x: p.x, z: p.z, y: p.y })), dc = measure(dp), fd = dn.pts.find((p) => p.feat === 'ladder')!.s;
    out = [
      { pts, cum, len: cum[cum.length - 1], to: cum[lead.length + up.pts.length - 1], spots: [{ s: s0 - 0.5, share: 0.65, max: Math.min(12, Math.floor((s0 - 4) / 1.3)), gap: 1.3 }, { s: s0 + Math.min(last, ...prev) - 0.6, share: 0.35, max: 3, gap: 1.4 }] },
      { pts: dp, cum: dc, len: dc[dc.length - 1], to: Infinity, spots: [{ s: Math.max(1.2, fd - 0.8), share: 1, max: 3, gap: 1.1 }] },
    ];
  }
  cache.set(t.trails, out);
  return out;
}
/** 線の上でいちばん近い点の、位置と離れ */
function along(l: Line, x: number, z: number): { s: number; d: number } {
  let s = 0, d = Infinity;
  for (let k = 1; k < l.pts.length && l.cum[k - 1] < l.to; k++) {
    const a = l.pts[k - 1], b = l.pts[k], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-6;
    const u = clamp(((x - a.x) * dx + (z - a.z) * dz) / L2, 0, 1), q = Math.hypot(a.x + dx * u - x, a.z + dz * u - z);
    if (q < d - 1e-6) { d = q; s = l.cum[k - 1] + (l.cum[k] - l.cum[k - 1]) * u; }
  }
  return { s, d };
}
const lineOf = (at: number) => (at < 2 ? 0 : 1), spotOf = (at: number) => (at < 2 ? at : 0);

/** 進もうとしたとき：列に並ぶ・列で止まる。止めるなら理由を返す。dx, dz は進む向き */
export function queueGate(s: GameState, dx: number, dz: number): string | null {
  const t = s.terrain, p = s.player, koma = t.region.id === 'kisokoma', c = koma ? placeByName(t, '宝剣岳') : t.yari;
  if (!c || s.sandbox || s.play !== 'real' || Math.hypot(p.x - c.x, p.z - c.z) > (koma ? 330 : 160)) return null;
  const L = lines(t);
  if (!L) return null;
  const done = (s.queueDone ??= {});
  for (let at = 0; at < 3; at++) {
    const l = L[lineOf(at)], sp = l.spots[spotOf(at)];
    const here = along(l, p.x, p.z), next = along(l, p.x + dx * 0.6, p.z + dz * 0.6);
    if (here.d > 1.6 || next.s <= here.s + 0.1) continue;
    let q = s.queue?.at === at ? s.queue : null;
    if (!q) {
      // 1 回並んだ所は、2 時間は並び直さない
      if (s.hours - (done[at] ?? -99) < 2 || here.s > sp.s + 0.3 || here.s < sp.s - (sp.max * sp.gap + 1.2)) continue;
      const m = queueMin(s.season, s.day, s.clock, s.weather.kind), min = (koma ? chainMin(s.season, s.day, s.clock, s.weather.kind) : at < 2 ? m.up : m.down) * sp.share;
      if (min < 2) { done[at] = s.hours; continue; }
      const people = Math.max(2, Math.round(min * 1.6)), n = Math.min(sp.max, people);
      q = s.queue = { at, left: min * 60, total: min * 60, people, ids: [] };
      for (let k = 0; k < n; k++) q.ids.push(join(s, l, sp.s - k * sp.gap, k));
      if (koma) { say(s, `鎖の順番待ち（約 ${people} 人・${Math.round(min)} 分くらい）。鎖は 1 本に 1 人ずつ。前の人が抜けるまで、離れて待つ`, 'info', 3); return `順番を待っています（あと約 ${Math.max(1, Math.ceil(q.left / 60))} 分）`; }
      say(s, `${at === 0 ? '穂先の取り付きに、ハシゴ待ちの列' : at === 1 ? '頂上へのハシゴの順番待ち' : '下りのハシゴの順番待ち'}（約 ${people} 人・${Math.round(min)} 分くらい）。${at === 0 ? '混むのは朝食のあとから昼すぎ。朝早くならすいている' : at === 1 ? '前の人がハシゴを抜けるまで、下で待つ' : '景色を見ながら、山頂で待つ'}`, 'info', 3);
    }
    if (q.left > 0 && here.s > sp.s - q.ids.length * sp.gap - 0.3) return `順番を待っています（あと約 ${Math.max(1, Math.ceil(q.left / 60))} 分）`;
  }
  return null;
}
/** 列に並ぶ人を 1 人つくる */
function join(s: GameState, l: Line, at: number, k: number): number {
  const id = s.nextId++;
  s.npcs.push({
    id, x: l.pts[0].x, z: l.pts[0].z, y: l.pts[0].y, heading: 0, path: l.pts, s: at, len: l.len, dir: 1, v: 0.55 + 0.1 * (k % 3), aside: 0,
    greeted: k > 0, wait: 1e9, look: (id * 137 + k * 41) % 1000, party: 1, kind: 'hiker', gid: id, nth: 0, speech: null, speechT: 0, queue: true, cum: l.cum,
  } as Npc & { cum: Float32Array });
  return id;
}

/** 列を進める */
export function stepQueue(s: GameState, dt: number) {
  const q = s.queue;
  if (!q) return;
  const l = lines(s.terrain)?.[lineOf(q.at)], p = s.player;
  const sp = l?.spots[spotOf(q.at)];
  if (!l || !sp) { s.queue = null; return; }
  const free = (n: Npc) => { n.queue = false; n.wait = 0; };
  const here = along(l, p.x, p.z);
  // 列を離れた・滑り落ちた
  if (here.d > 6 || Math.abs(here.s - sp.s) > sp.max * sp.gap + 8) {
    for (const n of s.npcs) if (n.queue) free(n);
    s.queue = null;
    say(s, '列を離れた', 'info');
    return;
  }
  q.left -= dt;
  const n = q.left <= 0 ? 0 : Math.min(q.ids.length, Math.ceil((q.left / q.total) * Math.min(sp.max, q.people)));
  while (q.ids.length > n) { const m = s.npcs.find((o) => o.id === q.ids[0]); if (m) free(m); q.ids.shift(); }
  // 前が空いたら詰める
  q.ids.forEach((id, k) => { const m = s.npcs.find((o) => o.id === id); if (m) m.s = Math.min(sp.s - k * sp.gap, m.s + 0.5 * dt); });
  if (q.left <= 0) {
    (s.queueDone ??= {})[q.at] = s.hours;
    s.queue = null;
    s.stats.queued = (s.stats.queued ?? 0) + q.total;
    say(s, '順番が来た。前の人との間をあけて、ゆっくり進もう', 'good', 1.5);
  }
}
