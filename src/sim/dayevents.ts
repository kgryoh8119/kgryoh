// v106b：毎日の小さな出来事（季節の行事・地域の催し・電車の遅れ・台風の接近）。
// 日付と s.seed から決まる暦（同じ街・同じ月なら同じ答え）。保存するものはない（暦は毎回作り直す）。
// sim への効果は小さく、良いほうだけ（来訪者・店の売上・満足が少し上がる）。電車の遅れと台風の接近は知らせと画面だけで、sim の数は変えない（難しくしない）。
// 開催の条件は「月の初めの人口（s.history の最後）」と建物（学校・神社）で見るので、月の途中で保存して読み直しても同じ答えになる。
import type { GameState } from './types';
import { DEFS, fam } from './config';
import { courseOf, entrants, MARA_POP, FULL_POP, CAT_NAME } from './marathon';

export type DayEvId = 'hatsumode' | 'sotsugyo' | 'nyugaku' | 'hanabi' | 'natsu' | 'aki' | 'undokai' | 'marathon' | 'delay' | 'typhoon';
/** 画面での見せ方：crowd 人だかり、fire 花火、yatai 屋台の列、bon 盆踊りの輪、run ランナー、school 学校の式、field 運動会、platform ホームの混雑、warn 知らせだけ */
export type DayEvLook = 'fire' | 'bon' | 'shrine' | 'school' | 'field' | 'run' | 'platform' | 'warn' | 'matsuri';
export interface DayEv {
  id: DayEvId; name: string; icon: string;
  /** 暦の年（西暦）・月（1〜12）・日・曜日（0 日〜6 土） */
  y: number; cal: number; d: number; dow: number;
  /** 画面で見せる時刻（時。描画の時計）。h1 が 24 を超えるときは翌日の夜中まで */
  h0: number; h1: number;
  look: DayEvLook;
  /** 知らせる部署（staff.ts の DeptId） */
  dept: 'sec' | 'plan' | 'urban' | 'kids' | 'welfare' | 'life' | 'crisis' | 'water' | 'econ';
  /** sim への効果（その月だけ）。add は modAdd、mul は modMul に入る */
  add: Record<string, number>; mul: Record<string, number>;
  /** 市が協賛する行事（politics の FESTS）と同じ催しで、効果は FESTS の側で入る */
  sponsored?: boolean;
  /** 会場の候補（建物の種類）。無ければ画面の側で公園・市役所・駅前 */
  venue?: string;
  /** 良いこと（true）か、困りごと（false。遅れ・台風・見送り） */
  good: boolean;
  /** v107a：市民マラソンの種目・参加者のひとこと、または見送りの理由（コースが取れない） */
  note?: string;
  /** v107a：市民マラソンでフルマラソンを開くか */
  full?: boolean;
}
/** テスト・比べる用：true にすると暦の効果を止める（画面の暦は出る） */
export const DAYEV = { off: false };

const WD = ['日', '月', '火', '水', '木', '金', '土'];
export const dowName = (d: number) => WD[((d % 7) + 7) % 7];
/** 暦の上の日付の文字（例「7 月 25 日（土）」） */
export const dateText = (e: Pick<DayEv, 'cal' | 'd' | 'dow'>) => `${e.cal} 月 ${e.d} 日（${dowName(e.dow)}）`;
/** ゲームの月（0 が 1 年目の 4 月）→ 暦の年・月。1 年目を 2026 年度とする */
export function calOf(month: number): { y: number; cal: number } { const cal = ((month % 12) + 3) % 12 + 1; return { y: 2026 + Math.floor((month + 3) / 12), cal }; }
const dowOf = (y: number, cal: number, d: number) => new Date(Date.UTC(y, cal - 1, d)).getUTCDay();
/** その月の n 番目（1〜）の曜日 w の日。n = -1 は最後 */
function nth(y: number, cal: number, w: number, n: number): number {
  if (n > 0) { const f = dowOf(y, cal, 1); return 1 + ((w - f + 7) % 7) + (n - 1) * 7; }
  const last = new Date(Date.UTC(y, cal, 0)).getUTCDate(), l = dowOf(y, cal, last); return last - ((l - w + 7) % 7);
}
/** 土日なら次の月曜へ（式は平日） */
const weekday = (y: number, cal: number, d: number) => { const w = dowOf(y, cal, d); return w === 6 ? d + 2 : w === 0 ? d + 1 : d; };

function h(a: number, b: number, c: number): number {
  let x = (a ^ 0x2545f491) >>> 0;
  x = Math.imul(x ^ (b + 0x9e3779b9), 0x85ebca6b); x ^= x >>> 13;
  x = Math.imul(x ^ (c + 0x632be5ab), 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** 月の初めの人口（その月のあいだ変わらない。保存される s.history から） */
export function popAtStart(s: GameState): number { const l = s.history; return l && l.length ? l[l.length - 1].pop : 0; }
const opB = (s: GameState, f: (k: string) => boolean) => s.buildings.some(b => b.status === 'operating' && f(b.kind));
const hasSchool = (s: GameState) => opB(s, k => fam(k as never) === 'school');
const hasShrine = (s: GameState) => opB(s, k => k === 'shrine' || k === 'temple' || k === 'grandShrine');
const hasStation = (s: GameState) => opB(s, k => k === 'station');
const fests = (s: GameState): string[] => ((s.pol as { fests?: string[] } | undefined)?.fests ?? []);

/** 1 年分の電車の遅れの月（暦の月）。年と seed で 2 か月（梅雨・台風・冬の雪の時期に多め） */
function delayMonths(seed: number, y: number): number[] {
  const pool = [6, 7, 9, 10, 12, 1, 2, 5, 11], a = Math.floor(h(seed, y, 31) * pool.length), b0 = Math.floor(h(seed, y, 32) * (pool.length - 1));
  return [pool[a], pool[b0 >= a ? b0 + 1 : b0]];
}

/**
 * ゲームの月 month の出来事（暦の順）。条件（人口・学校・神社・駅）は今の街で見る。
 * - 1 月 初詣（三が日。神社・寺があれば境内に人だかり）
 * - 3 月 卒業式・4 月 入学式（小学校があれば。平日の朝）
 * - 7 月 花火大会（最後の土曜。人口 2,000 人から。市が協賛すれば 8 月の大会と同じ）
 * - 8 月 夏祭り・盆踊り（お盆のころの土曜）
 * - 9 月か 10 月 秋祭り（seed で決まる）
 * - 9 月末か 10 月 運動会（小学校があれば。土曜）
 * - 11 月か 2 月 市民マラソン（日曜。人口 5,000 人からハーフ・10km・ファミリー、8,000 人からフルも。v107a：コースは marathon.ts）
 * - 年に 2 回 電車の遅れ（駅があれば。平日の朝）・8〜9 月 台風の接近（年に約 6 割。知らせだけ）
 */
export function dayEventsOf(s: GameState, month: number): DayEv[] {
  const { y, cal } = calOf(month), seed = s.seed >>> 0, pop = month === s.month ? popAtStart(s) : Math.max(popAtStart(s), Math.round(s.stats?.pop ?? 0)), fy = 2026 + Math.floor(month / 12), out: DayEv[] = [];
  const ev = (o: Omit<DayEv, 'y' | 'cal' | 'dow' | 'good'> & { good?: boolean }) => out.push({ ...o, y, cal, dow: dowOf(y, cal, o.d), good: o.good ?? true });
  const fs = fests(s);
  if (cal === 1 && pop >= 100) ev({ id: 'hatsumode', name: '初詣', icon: '⛩', d: 1, h0: 0, h1: 17, look: 'shrine', dept: 'life', add: { 'sat:all': 0.001 }, mul: hasShrine(s) ? { visitors: 1.02 } : {}, venue: 'shrine' });
  if (cal === 3 && hasSchool(s)) ev({ id: 'sotsugyo', name: '卒業式', icon: '🌸', d: weekday(y, 3, 17 + Math.floor(h(seed, fy, 3) * 6)), h0: 9, h1: 12.5, look: 'school', dept: 'kids', add: { 'sat:3': 0.002 }, mul: {} });
  if (cal === 4 && hasSchool(s)) ev({ id: 'nyugaku', name: '入学式', icon: '🌸', d: weekday(y, 4, 6 + Math.floor(h(seed, fy, 4) * 3)), h0: 9, h1: 12.5, look: 'school', dept: 'kids', add: { 'sat:2': 0.002, 'sat:3': 0.002 }, mul: {} });
  const hanabiCal = fs.includes('hanabi') ? 8 : 7;
  if (cal === hanabiCal && pop >= 2000) { const sp = fs.includes('hanabi'); ev({ id: 'hanabi', name: '花火大会', icon: '🎆', d: cal === 7 ? nth(y, 7, 6, -1) : nth(y, 8, 6, 1), h0: 19, h1: 21.5, look: 'fire', dept: 'econ', add: {}, mul: sp ? {} : { visitors: 1.03, shopRev: 1.01 }, sponsored: sp }); }
  if (cal === 8 && pop >= 300) { const sp = fs.includes('natsu'), d0 = 12 + ((6 - dowOf(y, 8, 12) + 7) % 7); ev({ id: 'natsu', name: '夏祭り・盆踊り', icon: '🏮', d: d0, h0: 17, h1: 21.5, look: 'bon', dept: 'life', add: sp ? {} : { 'sat:all': 0.002 }, mul: sp ? {} : { shopRev: 1.01 }, sponsored: sp, venue: 'yagura' }); }
  const akiCal = h(seed, fy, 9) < 0.5 ? 9 : 10;
  if (cal === akiCal && pop >= 300) ev({ id: 'aki', name: '秋祭り', icon: '🏮', d: nth(y, cal, 6, akiCal === 9 ? 3 : 3), h0: 10, h1: 20, look: 'matsuri', dept: 'life', add: { 'sat:all': 0.002 }, mul: { visitors: 1.01 }, venue: 'shrine' });
  const undoSep = h(seed, fy, 10) < 0.35;
  if (((cal === 9 && undoSep) || (cal === 10 && !undoSep)) && hasSchool(s)) ev({ id: 'undokai', name: '運動会', icon: '🏃', d: cal === 9 ? nth(y, 9, 6, -1) : nth(y, 10, 6, 2), h0: 8.5, h1: 15, look: 'field', dept: 'kids', add: { 'sat:3': 0.002 }, mul: {} });
  const maraCal = h(seed, fy, 11) < 0.6 ? 11 : 2;
  if (cal === maraCal && pop >= MARA_POP) { // v107a：街の道路にコースを取る。取れなければ見送り（担当者が理由を話す）
    const c = courseOf(s), d = nth(y, cal, 0, maraCal === 11 ? 3 : 2);
    if (!c.ok) ev({ id: 'marathon', name: '市民マラソン（見送り）', icon: '🏃', d, h0: 8, h1: 13, look: 'warn', dept: 'econ', add: {}, mul: {}, good: false, note: c.reason });
    else { const full = pop >= FULL_POP && c.fullOk, e = entrants(s, c, pop, full);
      const note = `${e.cats.map(x => `${CAT_NAME[x.cat]} ${x.total.toLocaleString()} 人`).join('・')}（市内 ${e.local.toLocaleString()} 人・市外 ${e.outside.toLocaleString()} 人）。${full ? '' : pop < FULL_POP ? `フルマラソンは人口 ${FULL_POP.toLocaleString()} 人から。` : `フルマラソンは見送り（${c.fullReason}）。`}`;
      ev({ id: 'marathon', name: full ? '市民マラソン' : '市民ロードレース', icon: '🏃', d, h0: 8, h1: full ? 17 : 13.5, look: 'run', dept: 'econ', add: {}, mul: full ? { visitors: 1.03, shopRev: 1.015 } : { visitors: 1.02, shopRev: 1.01 }, note, full }); }
  }
  if (hasStation(s) && delayMonths(seed, fy).includes(cal)) ev({ id: 'delay', name: '電車の遅れ', icon: '🚃', d: weekday(y, cal, 3 + Math.floor(h(seed, month, 12) * 22)), h0: 7, h1: 9.5, look: 'platform', dept: 'urban', add: {}, mul: {}, good: false });
  if ((cal === 9 || cal === 8) && h(seed, fy, 13) < 0.6 && (h(seed, fy, 14) < 0.7 ? 9 : 8) === cal) ev({ id: 'typhoon', name: '台風の接近', icon: '🌀', d: 5 + Math.floor(h(seed, fy, 15) * 20), h0: 0, h1: 24, look: 'warn', dept: 'crisis', add: {}, mul: {}, good: false });
  return out.sort((a, b) => a.d - b.d);
}

/** いまの月の出来事（作り置き。月・建物・人口・協賛の行事が変わったら作り直す） */
const cache = new WeakMap<GameState, { m: number; bv: number; pop: number; fk: number; seed: number; rk: string; v: DayEv[] }>();
export function dayEvents(s: GameState): DayEv[] {
  const fs = fests(s), fk = (fs.includes('hanabi') ? 1 : 0) + (fs.includes('natsu') ? 2 : 0), pop = popAtStart(s), c = cache.get(s), rk = `${s.roadVersion}:${JSON.stringify(s.marathon ?? 0)}`; // v107a：道路・マラソンのコースの設定でも作り直す
  if (c && c.m === s.month && c.bv === s.bVersion && c.pop === pop && c.fk === fk && c.seed === s.seed && c.rk === rk) return c.v;
  const v = dayEventsOf(s, s.month); cache.set(s, { m: s.month, bv: s.bVersion, pop, fk, seed: s.seed, rk, v }); return v;
}
/** これから n か月の出来事（今月を含む）。知らせの「来月は…」に使う */
export function upcoming(s: GameState, n = 2): { month: number; ev: DayEv }[] {
  const out: { month: number; ev: DayEv }[] = [];
  for (let m = s.month; m < s.month + n; m++) for (const e of m === s.month ? dayEvents(s) : dayEventsOf(s, m)) out.push({ month: m, ev: e });
  return out;
}
/** core.ts の modAdd・modMul から：今月の出来事の効果 */
export function dayEvAdd(s: GameState, key: string): number { if (DAYEV.off || !s.buildings) return 0; let v = 0; for (const e of dayEvents(s)) v += e.add[key] ?? 0; return v; }
export function dayEvMul(s: GameState, key: string): number { if (DAYEV.off || !s.buildings) return 1; let v = 1; for (const e of dayEvents(s)) v *= e.mul[key] ?? 1; return v; }

/** 会場の建物：神社・寺（初詣・秋祭り）、盆踊りの広場、なければ大きい公園・市役所・駅 */
export function venueOf(s: GameState, e: DayEv): { id: number; x: number; y: number; w: number; h: number; kind: string } | null {
  const ok = s.buildings.filter(b => b.status === 'operating');
  const pick = (ks: string[]) => { for (const k of ks) { const l = ok.filter(b => b.kind === k); if (l.length) return l[Math.floor(h(s.seed, e.cal, l.length) * l.length) % l.length]; } return undefined; };
  let b = e.venue === 'shrine' ? pick(['grandShrine', 'shrine', 'temple']) : e.venue === 'yagura' ? pick(['yagura']) : undefined;
  if (!b && e.look !== 'shrine') b = pick(['parkL', 'parkM', 'park', 'cityHall', 'station', 'branchOffice']);
  if (!b) return null; const d = DEFS[b.kind];
  return { id: b.id, x: b.x, y: b.y, w: d.w, h: d.h, kind: b.kind };
}
