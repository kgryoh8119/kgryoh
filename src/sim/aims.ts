// v107b：目標と達成の記録（街の記録）。
// - 目標：市役所の人（秘書・部長）が、いまの街の数字から目標を提案する。受ける・見送る・ほかを聞く。同時に 3 つまで。
//   進み具合は毎回、街の状態から計算する（保存するのは受けた月・はじめの値・目安の月・連続の月数だけ）。期限は目安で、過ぎても罰はない。
//   達成したら、小さなごほうび（6 か月だけ暮らしの満足が少し上がる・記念碑を 1 基置ける・市長の称号・担当者のひとこと）。
// - 街の記録（実績）：はじめての駅ビル・人口 1 万人・交通事故の死者 0 の 1 年・はじめてのお祭り……を、日付と街の名前つきで 1 回だけ残す。
//   記録のごほうびは称号とひとことだけで、街の数字は変えない（オートのバランスを変えないため）。
// - 読むだけの関数（aimsOf・proposals・goalProgress・yearSummary など）は状態を書き換えない。書き換えるのは aimAct と aimsMonthly だけ。
import type { GameState, Building } from './types';
import { HH_NAMES } from './types';
import { DEFS, P, TILE, SCALE, fam, isRes, lvOf } from './config';
import { distField } from './core';
import { calOf } from './dayevents';

// ---------------------------------------------------------------- 保存する形
export interface AimGoal { id: string; /** 受けた月 */ at: number; /** 受けたときの値 */ base: number; /** 目安の月（-1 はなし） */ due: number; /** 連続の月数（交通事故の死者 0 の目標） */ n?: number }
export interface AimDone { id: string; at: number; done: number; title: string }
export interface AimRec { id: string; /** 達成した月（ゲームの月） */ m: number; /** 街の名前（そのときの） */ city: string; t: string; /** この版より前に達成していて、あとから記録したもの */ old?: 1 }
export interface Aims {
  active: AimGoal[]; done: AimDone[];
  /** 見送った目標と、その月（6 か月は提案しない） */
  skip: Record<string, number>;
  /** 「ほかの目標は？」で進める番号 */
  pick: number;
  rec: AimRec[];
  /** 市長の称号（得た順） */
  titles: string[];
  /** 置ける記念碑の数（達成した目標の数） */
  mon: number;
  /** 「今年の街」のカードを見た年度（1 年目 = 1） */
  card: number;
}
export const MAX_ACTIVE = 3;
/** テスト・比べる用：true にすると毎月の処理（記録・達成）を止める */
export const AIMS = { off: false };
export const SKIP_MONTHS = 6;
const EMPTY: Readonly<Aims> = Object.freeze({ active: Object.freeze([]) as unknown as AimGoal[], done: Object.freeze([]) as unknown as AimDone[], skip: Object.freeze({}) as Record<string, number>, pick: 0, rec: Object.freeze([]) as unknown as AimRec[], titles: Object.freeze([]) as unknown as string[], mon: 0, card: 0 });
/** 読むだけ（無ければ空の値を返し、状態には何も足さない） */
export function aimsOf(s: GameState): Readonly<Aims> { return s.aims ?? EMPTY; }
/** 書き換える前に呼ぶ（無ければ作る。足りない項目を補う） */
function ensure(s: GameState): Aims { s.aims = normAims(s.aims); return s.aims; }
/** 保存データの aims を今の形に広げる（足りない項目は初期値。読込のとき） */
export function normAims(a: unknown): Aims {
  const o = (a && typeof a === 'object' ? a : {}) as Partial<Aims>;
  return {
    active: Array.isArray(o.active) ? o.active : [], done: Array.isArray(o.done) ? o.done : [],
    skip: o.skip && typeof o.skip === 'object' && !Array.isArray(o.skip) ? o.skip : {}, pick: Number.isInteger(o.pick) ? o.pick! : 0,
    rec: Array.isArray(o.rec) ? o.rec : [], titles: Array.isArray(o.titles) ? o.titles : [],
    mon: Number.isInteger(o.mon) ? o.mon! : 0, card: Number.isInteger(o.card) ? o.card! : 0,
  };
}
/** 保存データの検査（validate.ts から）。形が違えば理由 */
export function badAims(a: unknown): string | null {
  if (a === undefined) return null;
  const isInt = (v: unknown, lo = -1, hi = 1e6) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
  const str = (v: unknown, n = 200) => typeof v === 'string' && v.length <= n;
  if (!a || typeof a !== 'object' || Array.isArray(a)) return '目標と記録のデータが不正です';
  const o = a as Record<string, unknown>;
  if (o.active !== undefined && (!Array.isArray(o.active) || o.active.length > MAX_ACTIVE || !o.active.every((g: any) => g && str(g.id, 40) && isInt(g.at, 0) && Number.isFinite(g.base) && isInt(g.due) && (g.n === undefined || isInt(g.n, 0))))) return '目標のデータが不正です';
  if (o.done !== undefined && (!Array.isArray(o.done) || o.done.length > 500 || !o.done.every((g: any) => g && str(g.id, 40) && isInt(g.at, 0) && isInt(g.done, 0) && str(g.title, 80)))) return '達成した目標のデータが不正です';
  if (o.rec !== undefined && (!Array.isArray(o.rec) || o.rec.length > 500 || !o.rec.every((r: any) => r && str(r.id, 40) && isInt(r.m, 0) && str(r.city, 80) && str(r.t, 200)))) return '街の記録のデータが不正です';
  if (o.titles !== undefined && (!Array.isArray(o.titles) || o.titles.length > 200 || !o.titles.every(t => str(t, 60)))) return '市長の称号のデータが不正です';
  if (o.skip !== undefined && (!o.skip || typeof o.skip !== 'object' || Array.isArray(o.skip) || !Object.values(o.skip).every(v => isInt(v, 0)))) return '見送った目標のデータが不正です';
  for (const k of ['pick', 'mon', 'card'] as const) if (o[k] !== undefined && !isInt(o[k], 0)) return '目標と記録のデータが不正です';
  return null;
}

// ---------------------------------------------------------------- 街の数字（読むだけ）
const opB = (s: GameState, f: (b: Building) => boolean) => s.buildings.filter(b => b.status === 'operating' && f(b));
const stations = (s: GameState) => s.buildings.filter(b => b.kind === 'station' && b.status === 'operating');
const isPark = (b: Building) => b.kind === 'park' || b.kind === 'parkM' || b.kind === 'parkL';
/** 交通事故（車・歩行者・自転車・踏切）の死者。v107b より前の月の記録には無い（undefined） */
export const trafficDeaths = (x: { tk?: number }) => x.tk;
/** 年度（1 年目 = 1）の収支の合計（万円）。12 か月そろわなければ null。s.history の項目の op は、その月の前の月の収支 */
export function yearOp(s: GameState, y: number): number | null {
  const h = s.history.filter(x => x.month > 12 * (y - 1) && x.month <= 12 * y);
  return h.length === 12 ? h.reduce((a, x) => a + x.op, 0) : null;
}
/** 終わった年度のうち、いちばん新しいものから数えた黒字の連続の年数 */
export function surplusStreak(s: GameState): number {
  let n = 0; for (let y = Math.floor(s.month / 12); y >= 1; y--) { const v = yearOp(s, y); if (v === null || v <= 0) break; n++; } return n;
}
/** 徒歩 15 分（80m/分 × 15 = 1,200m）を区画の数で */
export const WALK15 = Math.round(1200 / TILE);
/** 小学生のいる世帯のうち、道路を歩いて 15 分以内に小学校がある割合 */
export function schoolWalk(s: GameState): { kids: number; near: number; far: number; share: number; schools: number } {
  const sc = s.buildings.filter(b => fam(b.kind) === 'school' && b.status === 'operating' && b.connected && b.acc >= 0);
  const fields = sc.map(b => distField(s, b.acc));
  let kids = 0, near = 0;
  for (const r of s.buildings) {
    if (!isRes(r.kind) || r.status !== 'operating' || !r.hh) continue;
    let k = 0; for (let t = 0; t < r.hh.length; t++) k += r.hh[t] * (P.schoolKids[t] ?? 0);
    if (k <= 0) continue;
    kids += k;
    if (r.acc >= 0 && fields.some(f => f[r.acc] >= 0 && f[r.acc] <= WALK15)) near += k;
  }
  return { kids, near, far: Math.max(0, kids - near), share: kids > 0 ? near / kids : 1, schools: sc.length };
}
/** いちばん大きな公園（増築のレベル）。総合公園は 3 とみなす */
function parkTop(s: GameState): { lv: number; b: Building | null; n: number } {
  const ps = opB(s, isPark); let best: Building | null = null, lv = 0;
  for (const b of ps) { const v = b.kind === 'parkL' ? Math.max(3, lvOf(b)) : lvOf(b); if (v > lv) { lv = v; best = b; } }
  return { lv, b: best, n: ps.length };
}
const POP_STEPS = [3000, 10000, 30000, 50000, 100000];
const n0 = (v: number) => Math.round(v).toLocaleString('ja-JP');
const popYearAgo = (s: GameState) => { const h = s.history; return h.length >= 13 ? h[h.length - 13].pop : h[0]?.pop ?? s.stats.pop; };
const civicDone = (s: GameState, id: string, since = 0) => s.acts[id] !== undefined && s.acts[id] >= since;

// ---------------------------------------------------------------- 目標の定義
export type Dept = 'sec' | 'plan' | 'urban' | 'kids' | 'welfare' | 'life' | 'crisis' | 'water' | 'econ';
export interface Progress { p: number; text: string; done: boolean }
export interface GoalDef {
  id: string; title: string; icon: string; dept: Dept;
  /** 提案してよいか（いまの街に合うか） */
  when: (s: GameState) => boolean;
  /** 提案の順（大きいほど先） */
  score: (s: GameState) => number;
  /** 提案の理由（いまの数字から） */
  reason: (s: GameState) => string;
  /** 受けたときに残す値 */
  base: (s: GameState) => number;
  /** 目安の月数（-1 はなし） */
  months: (s: GameState) => number;
  progress: (s: GameState, g: AimGoal) => Progress;
  /** 達成の称号 */
  reward: string;
  /** 条件の説明（記録の文書・画面の「条件」） */
  cond: string;
}
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const popGoal = (k: number): GoalDef => ({
  id: `pop${k}`, title: `人口 ${k >= 10000 ? `${k / 10000} 万` : n0(k)} 人`, icon: '👪', dept: 'plan',
  when: s => { const p = s.stats.pop, next = POP_STEPS.find(v => v > p); return next === k && p >= k * 0.45; },
  score: s => 30 + 40 * (s.stats.pop / k),
  reason: s => { const p = s.stats.pop, g = p - popYearAgo(s), yrs = g > 0 ? Math.ceil((k - p) / g) : 0; return `いまの人口は ${n0(p)} 人で、この 1 年で ${g >= 0 ? '+' : '−'}${n0(Math.abs(g))} 人でした。${g > 0 && yrs <= 15 ? `このままなら、およそ ${yrs} 年で届きます。` : g > 0 ? 'いまの伸びでは時間がかかります。住宅地と働く場所を増やしましょう。' : '住宅地と働く場所を増やせば、また伸びます。'}`; },
  base: s => Math.round(s.stats.pop),
  months: s => { const p = s.stats.pop, g = p - popYearAgo(s); return g > 0 ? Math.max(24, Math.min(120, Math.ceil((k - p) / g * 12 * 1.5 / 12) * 12)) : 60; },
  progress: s => ({ p: clamp(s.stats.pop / k), text: `${n0(s.stats.pop)} / ${n0(k)} 人`, done: s.stats.pop >= k }),
  reward: `${k >= 10000 ? `${k / 10000} 万人` : `${n0(k)} 人`}の街の市長`, cond: `人口が ${n0(k)} 人以上になる`,
});
export const GOAL_DEFS: GoalDef[] = [
  {
    id: 'station', title: '駅を駅ビルにしよう', icon: '🏢', dept: 'urban',
    when: s => { const st = stations(s); return st.length > 0 && st.every(b => lvOf(b) < 2) && s.stats.pop >= 3000; },
    score: s => 40 + Math.min(30, s.stats.pop / 1000),
    reason: s => { const st = stations(s), up = st.find(b => b.upAt !== undefined); return up ? `${up.name ?? '駅'}の駅ビル化の工事が進んでいます（あと ${up.upAt! - s.month} か月）。完成を目標にしましょう。` : `市内の駅は ${st.length} か所で、どれも駅舎だけです。人口が ${n0(s.stats.pop)} 人になり、駅ビルにすると店と事務所の職が増え、来訪者も増えます。市の負担は ${n0(P.stationUpCost[1])} 万円、工事は ${P.stationUpMonths[1]} か月です。`; },
    base: () => 0, months: () => 36,
    progress: s => {
      const st = stations(s); if (st.some(b => lvOf(b) >= 2)) return { p: 1, text: '駅ビルになりました', done: true };
      const up = st.filter(b => b.upAt !== undefined).sort((a, b) => a.upAt! - b.upAt!)[0];
      if (up) { const left = up.upAt! - s.month; return { p: clamp(0.15 + 0.85 * (1 - left / P.stationUpMonths[1])), text: `工事中（あと ${left} か月）`, done: false }; }
      return { p: 0, text: '駅を押して「駅ビル化」を始めます', done: false };
    },
    reward: '駅前を育てた市長', cond: '市内の駅の 1 つが駅ビル（駅のレベル 2）になる',
  },
  {
    id: 'wait0', title: '待機児童 0 人', icon: '👶', dept: 'kids',
    when: s => s.stats.waitlist >= 1 && s.stats.pop >= 500,
    score: s => 50 + Math.min(40, s.stats.waitlist / 3),
    reason: s => `いま保育所に入れない子が ${n0(s.stats.waitlist)} 人います。保育の定員は ${n0(s.stats.careCap)} 人、利用の希望は ${n0(s.stats.careDemand)} 人です。保育所を増やすか、保育士の採用を厚くしましょう。`,
    base: s => Math.round(s.stats.waitlist), months: () => 24,
    progress: (s, g) => { const w = s.stats.waitlist; return { p: w < 0.5 ? 1 : clamp(1 - w / Math.max(1, g.base)), text: `待機児童 ${n0(w)} 人（はじめ ${n0(g.base)} 人）`, done: w < 0.5 }; },
    reward: '子育てを支えた市長', cond: '月末の待機児童が 0 人になる',
  },
  {
    id: 'safeyear', title: '交通事故の死者 0 の 1 年', icon: '🚸', dept: 'life',
    when: s => s.stats.pop >= 1000 && (s.incid ?? []).length >= 3,
    score: s => { const y = (s.incid ?? []).filter(x => x.m >= s.month - 12); return 25 + 10 * y.reduce((a, x) => a + (x.tk ?? 0), 0); },
    reason: s => { const y = (s.incid ?? []).filter(x => x.m >= s.month - 12), n = y.reduce((a, x) => a + x.car + x.ped + x.bike + x.crossing, 0), k = y.reduce((a, x) => a + (x.tk ?? 0), 0); return `この ${y.length} か月の交通事故は ${n} 件${k ? `で、${k} 人が亡くなりました` : 'で、亡くなった方はいません'}。歩道とガードレール・信号機・ゾーン 30 で、命を守る 1 年にしましょう。`; },
    base: () => 0, months: () => 24,
    progress: (s, g) => { const n = g.n ?? 0; return { p: clamp(n / 12), text: `死者 0 が ${n} か月続いています（12 か月で達成）`, done: n >= 12 }; },
    reward: '交通安全の市長', cond: '受けた月から数えて、交通事故（車・歩行者・自転車・踏切）で亡くなる人が 0 の月が 12 か月続く（亡くなる人が出たら数え直し）',
  },
  ...POP_STEPS.map(popGoal),
  {
    id: 'black3', title: '黒字 3 年連続', icon: '💴', dept: 'plan',
    when: s => s.month >= 12 && surplusStreak(s) < 3,
    score: s => 30 + 10 * surplusStreak(s),
    reason: s => { const y = Math.floor(s.month / 12), v = yearOp(s, y), n = surplusStreak(s); return `${y} 年目の収支の合計は ${v === null ? '集計中' : `${v >= 0 ? '+' : '−'}${n0(Math.abs(v))} 万円`}で、黒字の年度は ${n} 年続いています。大きな工事は開業後の人件費も見込んで、3 年続けて黒字にしましょう。`; },
    base: s => surplusStreak(s), months: s => 36 + (12 - s.month % 12),
    progress: s => { const n = surplusStreak(s); return { p: clamp(n / 3), text: `黒字の年度が ${n} 年連続`, done: n >= 3 }; },
    reward: 'やりくり上手の市長', cond: '終わった年度（4 月〜3 月）の収支の合計が 3 年続けて黒字（年度末に数える）',
  },
  {
    id: 'school15', title: '全小学校を徒歩 15 分圏に', icon: '🎒', dept: 'kids',
    when: s => { const w = schoolWalk(s); return w.schools > 0 && w.kids >= 20 && w.far >= 1; },
    score: s => 35 + 40 * (1 - schoolWalk(s).share),
    reason: s => { const w = schoolWalk(s); return `小学生 ${n0(w.kids)} 人のうち、家から歩いて 15 分（約 1.2km）で小学校に行けるのは ${Math.round(w.share * 100)}% です。届かない子が ${n0(w.far)} 人います。その地区に小学校を建てるか、道路をつないで近道をつくりましょう。`; },
    base: s => schoolWalk(s).share, months: () => 36,
    progress: s => { const w = schoolWalk(s); return { p: w.far < 0.5 ? 1 : clamp(w.share), text: `徒歩 15 分圏 ${Math.round(w.share * 100)}%（届かない ${n0(w.far)} 人）`, done: w.far < 0.5 && w.schools > 0 }; },
    reward: '通学路を守った市長', cond: `小学生のいる家が、すべて道路を歩いて 15 分（${WALK15} 区画・約 1.2km）以内に小学校がある`,
  },
  {
    id: 'park', title: '公園を大きな公園に', icon: '🌳', dept: 'urban',
    when: s => { const t = parkTop(s); return t.n > 0 && t.lv < 3; },
    score: () => 30,
    reason: s => { const t = parkTop(s); return `市の公園は ${t.n} か所で、いちばん大きいのは「${t.b ? DEFS[t.b.kind].name : '公園'}」（レベル ${t.lv}）です。増築してレベル 3 の大型公園にするか、総合公園をつくると、利用圏が広がり、休日の人出も増えます。`; },
    base: s => parkTop(s).lv, months: () => 24,
    progress: s => { const t = parkTop(s); return { p: clamp((t.lv - 1) / 2), text: `いちばん大きな公園 レベル ${t.lv} / 3`, done: t.lv >= 3 }; },
    reward: '緑の市長', cond: '公園（街区公園・近隣公園）をレベル 3（大型公園）まで増築するか、総合公園が開園する',
  },
  {
    id: 'marathon', title: '市民マラソンを開催', icon: '🏃', dept: 'econ',
    when: s => s.stats.pop >= 6000 * SCALE && s.acts.marathon === undefined,
    score: s => 30 + Math.min(20, s.stats.pop / 2000),
    reason: s => `人口が ${n0(s.stats.pop)} 人になり、フルマラソンを開ける街になりました。「市長の取り組み」の市民マラソン（開催費 1,500 万円）で、市外から 1 万人のランナーと応援が来ます。`,
    base: () => 0, months: () => 24,
    progress: (s, g) => { const ok = civicDone(s, 'marathon', g.at); return { p: ok ? 1 : 0, text: ok ? '開催しました' : '「市長の取り組み」→ 市民マラソンの開催', done: ok }; },
    reward: '走る街の市長', cond: '「市長の取り組み」の市民マラソン（フルマラソン）を開く',
  },
  {
    id: 'festival', title: '市民まつりを開こう', icon: '🏮', dept: 'life',
    when: s => s.stats.pop >= 300 && s.acts.festival === undefined,
    score: () => 28,
    reason: s => `地域の夏祭りや秋祭りはありますが、市が開く市民まつりはまだです（人口 ${n0(s.stats.pop)} 人）。開催費 600 万円で、6 か月、暮らしの満足と支持率が上がります。`,
    base: () => 0, months: () => 12,
    progress: (s, g) => { const ok = civicDone(s, 'festival', g.at); return { p: ok ? 1 : 0, text: ok ? '開きました' : '「市長の取り組み」→ 市民まつりの開催', done: ok }; },
    reward: '祭りの市長', cond: '「市長の取り組み」の市民まつりを開く',
  },
  {
    id: 'sat70', title: '暮らしの満足 70%', icon: '😊', dept: 'sec',
    when: s => s.stats.sat >= 0.45 && s.stats.sat < 0.7 && s.stats.pop >= 500,
    score: s => 30 + 60 * (0.7 - s.stats.sat),
    reason: s => { const t = s.stats.satType, lo = t.reduce((m, v, i) => (s.stats.hhByType[i] > 1 && v < t[m] ? i : m), 0); return `いまの暮らしの満足は ${Math.round(s.stats.sat * 100)}% です。いちばん低いのは${HH_NAMES[lo]}の世帯で ${Math.round(t[lo] * 100)}%。声のタブで困りごとを見て、ひとつずつ片づけましょう。`; },
    base: s => s.stats.sat, months: () => 24,
    progress: (s, g) => ({ p: s.stats.sat >= 0.7 ? 1 : clamp((s.stats.sat - g.base) / Math.max(0.01, 0.7 - g.base)), text: `${Math.round(s.stats.sat * 100)}% / 70%`, done: s.stats.sat >= 0.7 }),
    reward: '住みよさの市長', cond: '月末の暮らしの満足が 70% 以上になる',
  },
  {
    id: 'fame30', title: '知名度 30', icon: '📣', dept: 'econ',
    when: s => (s.fame ?? 0) >= 8 && (s.fame ?? 0) < 30,
    score: () => 22,
    reason: s => `いまの知名度は ${Math.round(s.fame ?? 0)} です。名所・観光の施設や行事で、街の名前を広めましょう。知名度が上がると、来訪者と転入が増えます。`,
    base: s => s.fame ?? 0, months: () => 36,
    progress: (s, g) => ({ p: clamp(((s.fame ?? 0) - g.base) / Math.max(1, 30 - g.base)), text: `知名度 ${Math.round(s.fame ?? 0)} / 30`, done: (s.fame ?? 0) >= 30 }),
    reward: '街を知らせた市長', cond: '知名度が 30 以上になる',
  },
];
export const goalDef = (id: string) => GOAL_DEFS.find(d => d.id === id);

/** いま提案できる目標（提案の順）。受けたもの・達成したもの・見送って 6 か月たたないものは除く */
export function proposals(s: GameState): GoalDef[] {
  const a = aimsOf(s);
  if (s.over) return [];
  const act = new Set(a.active.map(g => g.id)), done = new Set(a.done.map(g => g.id));
  const out: { d: GoalDef; v: number }[] = [];
  for (const d of GOAL_DEFS) {
    if (act.has(d.id) || done.has(d.id)) continue;
    const sk = a.skip[d.id]; if (sk !== undefined && s.month - sk < SKIP_MONTHS) continue;
    let ok = false; try { ok = d.when(s) && !d.progress(s, { id: d.id, at: s.month, base: d.base(s), due: -1, n: 0 }).done; } catch { ok = false; }
    if (ok) out.push({ d, v: d.score(s) });
  }
  return out.sort((x, y) => y.v - x.v || (x.d.id < y.d.id ? -1 : 1)).map(o => o.d);
}
/** いま画面に出す提案（「ほかの目標は？」で次へ）。3 つ受けていれば出さない */
export function currentOffer(s: GameState): GoalDef | null {
  const a = aimsOf(s); if (a.active.length >= MAX_ACTIVE) return null;
  const l = proposals(s); return l.length ? l[a.pick % l.length] : null;
}
/** 受けた目標の進み具合（読むだけ） */
export function goalProgress(s: GameState, g: AimGoal): Progress {
  const d = goalDef(g.id); if (!d) return { p: 0, text: '', done: false };
  try { return d.progress(s, g); } catch { return { p: 0, text: '', done: false }; }
}

// ---------------------------------------------------------------- 操作（dispatch から）
export type AimOp = { type: 'aim'; op: 'accept' | 'skip' | 'next' | 'drop'; id: string } | { type: 'aimCard'; y: number };
export function aimAct(s: GameState, a: AimOp): { ok: boolean; msg: string } {
  if (a.type === 'aimCard') { const A = ensure(s); A.card = Math.max(A.card, a.y); return { ok: true, msg: '' }; }
  const d = goalDef(a.id); if (!d) return { ok: false, msg: 'その目標はありません' };
  const A0 = aimsOf(s);
  if (a.op === 'accept') {
    if (A0.active.length >= MAX_ACTIVE) return { ok: false, msg: `目標は同時に ${MAX_ACTIVE} つまでです` };
    if (!proposals(s).some(x => x.id === d.id)) return { ok: false, msg: 'いまは、この目標は選べません' };
    const A = ensure(s), m = d.months(s);
    A.active.push({ id: d.id, at: s.month, base: d.base(s), due: m > 0 ? s.month + m : -1, ...(d.id === 'safeyear' ? { n: 0 } : {}) });
    A.pick = 0;
    return { ok: true, msg: `目標「${d.title}」を受けました` };
  }
  if (a.op === 'skip') { const A = ensure(s); A.skip[d.id] = s.month; return { ok: true, msg: `目標「${d.title}」は今回は見送りました` }; }
  if (a.op === 'next') { const A = ensure(s); A.pick++; return { ok: true, msg: 'ほかの目標を聞きます' }; }
  if (!A0.active.some(g => g.id === d.id)) return { ok: false, msg: 'その目標は受けていません' };
  const A = ensure(s); A.active = A.active.filter(g => g.id !== d.id); A.skip[d.id] = s.month;
  return { ok: true, msg: `目標「${d.title}」を取り下げました（罰はありません）` };
}

// ---------------------------------------------------------------- 街の記録（実績）
export interface RecCtx { /** 終わったばかりの月の暦の出来事（dayevents の id） */ dayIds: string[] }
export interface RecDef {
  id: string; icon: string; name: string; title?: string;
  /** 毎月の終わりに見る（true になった最初の月に 1 回だけ残す） */
  test: (s: GameState, c: RecCtx) => boolean;
  /** 記録の文（街の名前を入れる） */
  text: (s: GameState) => string;
  /** 達成した月が状態から分かれば返す（市長の取り組みを行った月・暦の出来事の月など。あとから記録するときにも使う） */
  since?: (s: GameState, c: RecCtx) => number | null;
  /** 秘書のひとこと */
  praise: string;
  cond: string;
}
const firstPop = (s: GameState, k: number) => { const h = s.history.find(x => x.pop >= k); return h ? h.month : null; };
const recPop = (k: number, icon: string): RecDef => ({
  id: `pop${k}`, icon, name: `人口 ${k >= 10000 ? `${k / 10000} 万` : n0(k)} 人`, title: k >= 10000 ? `${k / 10000} 万人都市の市長` : undefined,
  test: s => s.stats.pop >= k, text: s => `${s.cityName}の人口が、はじめて ${n0(k)} 人を超えた`, since: s => firstPop(s, k),
  praise: `ついに ${n0(k)} 人ですね。街を選んでくれた一人ひとりのおかげです。`, cond: `人口が ${n0(k)} 人以上になる`,
});
const yearEnd = (s: GameState) => s.month > 0 && s.month % 12 === 0;
export const REC_DEFS: RecDef[] = [
  { id: 'start', icon: '🏛', name: '市政のはじまり', test: () => true, text: s => `${s.cityName}の市政が始まった`, since: () => 0, praise: 'ここから、街の歩みを記録していきます。', cond: 'ゲームを始める（最初の月の終わりに、始めた月の日付で残す）' },
  recPop(10000, '👪'), recPop(30000, '👪'), recPop(50000, '🏙'), recPop(100000, '🏙'),
  { id: 'stbldg', icon: '🏢', name: 'はじめての駅ビル', title: '駅ビルの街の市長', test: s => stations(s).some(b => lvOf(b) >= 2), text: s => `${(stations(s).find(b => lvOf(b) >= 2)?.name) ?? '駅'}が駅ビルになった`, praise: '駅前が明るくなりました。夜に通ると、店の灯りがきれいですよ。', cond: '駅の 1 つが駅ビル（レベル 2）になる' },
  { id: 'terminal', icon: '🚉', name: '大型ターミナル駅', test: s => stations(s).some(b => lvOf(b) >= 3), text: s => `${(stations(s).find(b => lvOf(b) >= 3)?.name) ?? '駅'}が大型ターミナルになった`, praise: '広い地域から人が集まる駅になりました。', cond: '駅の 1 つが大型ターミナル（レベル 3）になる' },
  { id: 'shin', icon: '🚄', name: '新幹線の駅が開業', test: s => s.buildings.some(b => b.kind === 'station' && b.shin !== undefined && s.month >= b.shin), text: s => `${s.cityName}に新幹線の駅が開業した`, praise: '東京まで乗り換えなし。大きな一歩です。', cond: '新幹線の駅が開業する' },
  { id: 'nowait', icon: '👶', name: 'はじめての待機児童ゼロ', title: '子育ての街の市長', test: s => s.stats.pop >= 1000 && s.stats.careDemand >= 10 && s.stats.waitlist < 0.5, text: s => `${s.cityName}の保育所の待機児童が 0 人になった`, praise: '保育所に入れたと、窓口でお礼を言われました。', cond: '人口 1,000 人以上・保育の希望 10 人以上で、月末の待機児童が 0 人' },
  {
    id: 'safeyear', icon: '🚸', name: '交通事故の死者 0 の 1 年', title: '交通安全の市長',
    test: s => { if (!yearEnd(s) || s.stats.pop < 1000) return false; const l = (s.incid ?? []).filter(x => x.m >= s.month - 12 && x.m < s.month); return l.length === 12 && l.every(x => x.tk === 0); },
    text: s => `${calOf(s.month - 12).y} 年度、${s.cityName}で交通事故で亡くなった人が 1 人もいなかった`, praise: '1 年間、交通事故で亡くなった方がいませんでした。みんなで守った 1 年です。', cond: '年度（4 月〜3 月）の 12 か月、交通事故（車・歩行者・自転車・踏切）で亡くなった人が 0（人口 1,000 人以上。年度末に数える）',
  },
  { id: 'black', icon: '💴', name: 'はじめての黒字の年度', test: s => yearEnd(s) && (yearOp(s, s.month / 12) ?? 0) > 0, text: s => `${calOf(s.month - 12).y} 年度の収支が黒字になった（${n0(yearOp(s, s.month / 12) ?? 0)} 万円）`, praise: '黒字の年度です。財政課も喜んでいます。', cond: '年度の収支の合計が黒字（年度末に数える）' },
  { id: 'black3', icon: '💰', name: '黒字 3 年連続', title: 'やりくり上手の市長', test: s => yearEnd(s) && surplusStreak(s) >= 3, text: s => `${s.cityName}の収支が 3 年度続けて黒字になった`, praise: '3 年続けて黒字。将来の世代に借金を回さずにすみます。', cond: '年度の収支の合計が 3 年続けて黒字' },
  {
    id: 'festival', icon: '🏮', name: 'はじめてのお祭り',
    test: (s, c) => s.acts.festival !== undefined || (s.celeb?.kind === 'festival' && s.celeb.month >= s.month - 1) || c.dayIds.includes('natsu') || c.dayIds.includes('aki'),
    since: (s, c) => s.acts.festival ?? (s.celeb?.kind === 'festival' && s.celeb.month >= s.month - 1 ? s.celeb.month : c.dayIds.length ? s.month - 1 : null),
    text: (s) => `${s.cityName}ではじめてのお祭り（${s.acts.festival !== undefined ? '市民まつり' : s.celeb?.kind === 'festival' ? s.celeb.label : '地域の祭り'}）が開かれた`, praise: '浴衣の子どもたちが楽しそうでした。', cond: '市民まつり・季節の行事のお祭りを開くか、暦の夏祭り・秋祭りの月が終わる',
  },
  { id: 'hanabi', icon: '🎆', name: 'はじめての花火大会', test: (s, c) => c.dayIds.includes('hanabi'), text: s => `${s.cityName}の夜空に、はじめての花火大会の花火が上がった`, since: s => s.month - 1, praise: '市役所の屋上からも見えましたよ。', cond: '暦の花火大会の月が終わる（人口 2,000 人から）' },
  { id: 'runday', icon: '🏃', name: 'はじめての市民マラソン（暦）', test: (s, c) => c.dayIds.includes('marathon'), text: s => `${s.cityName}で、はじめて市民マラソンの日を迎えた`, since: s => s.month - 1, praise: '沿道の応援がすごかったです。', cond: '暦の市民マラソンの月が終わる（人口 5,000 人から）' },
  { id: 'fullmara', icon: '🏅', name: 'はじめてのフルマラソン', title: '走る街の市長', test: s => s.acts.marathon !== undefined, text: s => `${s.cityName}ではじめてのフルマラソンを開いた。市外から 1 万人のランナー`, since: s => s.acts.marathon ?? null, praise: '市外のランナーから「また走りたい」と声が届いています。', cond: '「市長の取り組み」の市民マラソン（フルマラソン）を開く' },
  { id: 'bigpark', icon: '🌳', name: 'はじめての大きな公園', test: s => parkTop(s).lv >= 3, text: s => `${s.cityName}に大きな公園（${parkTop(s).b ? DEFS[parkTop(s).b!.kind].name : '公園'}）ができた`, praise: '休日は芝生でお弁当を広げる家族でいっぱいです。', cond: '公園がレベル 3（大型公園）になるか、総合公園が開園する' },
  { id: 'sat75', icon: '😊', name: '暮らしの満足 75%', title: '住みよさ自慢の市長', test: s => s.stats.pop >= 1000 && s.stats.sat >= 0.75, text: s => `${s.cityName}の暮らしの満足が 75% に届いた`, praise: '「住みやすい」と言ってもらえる街になりました。', cond: '人口 1,000 人以上で、暮らしの満足が 75% 以上' },
  { id: 'reelect', icon: '🗳', name: 'はじめての再選', test: s => s.elections.some(e => e.win), text: s => `市長が ${s.cityName}の市長選挙で再選された`, since: s => s.elections.find(e => e.win)?.month ?? null, praise: '市民の信任をいただきました。2 期目もお支えします。', cond: '市長選挙で勝つ' },
  { id: 'champ', icon: '🏆', name: '優勝パレード', test: s => (s.teams ?? []).some(t => t.titles > 0), text: s => `${s.cityName}のプロチームが優勝し、パレードが開かれた`, praise: '街じゅうがチームの色に染まりました。', cond: '市のプロスポーツチームが優勝する' },
  { id: 'sister', icon: '🤝', name: 'はじめての姉妹都市', test: s => (s.sisters?.length ?? 0) > 0, text: s => `${s.cityName}が、はじめて海外の街と姉妹都市になった`, since: s => s.sisters?.[0]?.since ?? null, praise: '交流の第一歩です。', cond: '姉妹都市を 1 つ結ぶ' },
  { id: 'goal1', icon: '🎯', name: 'はじめての目標達成', test: s => aimsOf(s).done.length >= 1, text: s => `市役所と決めた目標「${goalDef(aimsOf(s).done[0]?.id ?? '')?.title ?? ''}」を達成した`, praise: '最初の目標を達成しましたね。次の目標も一緒に考えます。', cond: '受けた目標を 1 つ達成する' },
  { id: 'goal5', icon: '🎯', name: '目標を 5 つ達成', title: '有言実行の市長', test: s => aimsOf(s).done.length >= 5, text: () => '市役所と決めた目標を 5 つ達成した', praise: '言ったことをやりとげる市長だと、評判です。', cond: '受けた目標を 5 つ達成する' },
];
export const recDef = (id: string) => REC_DEFS.find(d => d.id === id);

// ---------------------------------------------------------------- 毎月（step.ts から。予測では呼ばない）
/** 目標・記録を作り始めるとき、すでに達成している記録の扱い：月が分かればその月で、分からなければ今の月で「この版より前」の印をつける */
export function aimsMonthly(s: GameState, dayIds: string[] = []): void {
  if (AIMS.off) return;
  const fresh = !s.aims, A = ensure(s), ctx: RecCtx = { dayIds };
  // 1. 受けた目標：交通事故の死者 0 の連続の月数を進め、達成を確かめる
  const last = (s.incid ?? []).find(x => x.m === s.month - 1);
  for (const g of A.active) if (g.id === 'safeyear' && last && g.at <= last.m) g.n = last.tk === undefined ? (g.n ?? 0) : last.tk > 0 ? 0 : (g.n ?? 0) + 1;
  const won: AimGoal[] = [];
  for (const g of A.active) if (goalProgress(s, g).done) won.push(g);
  for (const g of won) {
    const d = goalDef(g.id)!;
    A.active = A.active.filter(x => x !== g);
    A.done.push({ id: g.id, at: g.at, done: s.month, title: d.reward });
    if (A.done.length > 500) A.done.splice(0, A.done.length - 500);
    A.mon++;
    if (!A.titles.includes(d.reward)) A.titles.push(d.reward);
    s.modifiers.push({ key: 'sat:all', op: 'add', v: 0.003, until: s.month + 6, cost: 0, src: `目標「${d.title}」の達成` });
    s.notes.push(`🎯 目標「${d.title}」を達成しました！ 称号「${d.reward}」と記念碑 1 基。6 か月、暮らしの満足が少し上がります`);
  }
  // 2. 街の記録
  const have = new Set(A.rec.map(r => r.id));
  for (const d of REC_DEFS) {
    if (have.has(d.id)) continue;
    let ok = false; try { ok = d.test(s, ctx); } catch { ok = false; }
    if (!ok) continue;
    let m = s.month, old: 1 | undefined;
    if (fresh && s.month > 1 && d.id !== 'start') old = 1; // この版より前のデータ：あとから記録する
    let k: number | null | undefined = null; try { k = d.since?.(s, ctx); } catch { k = null; }
    if (k !== null && k !== undefined && Number.isFinite(k)) m = Math.min(s.month, Math.max(0, Math.round(k)));
    let t = ''; try { t = d.text(s); } catch { t = d.name; }
    A.rec.push({ id: d.id, m, city: (s.cityName ?? '').slice(0, 80), t: t.slice(0, 200), ...(old ? { old } : {}) });
    if (d.title && !A.titles.includes(d.title)) A.titles.push(d.title);
  }
  if (A.titles.length > 200) A.titles.splice(0, A.titles.length - 200);
}

// ---------------------------------------------------------------- 「今年の街」（年度のまとめ。読むだけ）
export interface YearSummary {
  y: number; cal: number; from: number; to: number;
  pop0: number; pop1: number; sat0: number; sat1: number; op: number | null; cash: number;
  wait0: number; wait1: number; traffic: number; killed: number | null;
  recs: AimRec[]; goals: AimDone[];
}
/** 年度 y（1 年目 = 1）のまとめ。s.history（月の初めの値）と記録から */
export function yearSummary(s: GameState, y: number): YearSummary | null {
  const from = 12 * (y - 1), to = 12 * y, H = s.history;
  const a = H.filter(x => x.month >= from && x.month <= to); if (a.length < 2) return null;
  const first = a[0], lastH = a[a.length - 1];
  const inc = (s.incid ?? []).filter(x => x.m >= from && x.m < to), A = aimsOf(s);
  return {
    y, cal: calOf(from).y, from, to,
    pop0: first.pop, pop1: lastH.pop, sat0: first.sat, sat1: lastH.sat, op: yearOp(s, y), cash: lastH.cash,
    wait0: first.wait, wait1: lastH.wait,
    traffic: inc.reduce((t, x) => t + x.car + x.ped + x.bike + x.crossing, 0), killed: inc.length && inc.every(x => x.tk !== undefined) ? inc.reduce((t, x) => t + (x.tk ?? 0), 0) : null,
    recs: A.rec.filter(r => r.m >= from && r.m <= to && r.id !== 'start' && !r.old), goals: A.done.filter(g => g.done > from && g.done <= to),
  };
}
/** 置ける記念碑の残り（達成した目標の数 − 置いた数） */
export function monumentsLeft(s: GameState): number { return aimsOf(s).mon - s.buildings.filter(b => b.kind === 'kinenhi').length; }
/** いまの市長の称号（いちばん新しいもの） */
export function mayorTitle(s: GameState): string | null { const t = aimsOf(s).titles; return t.length ? t[t.length - 1] : null; }
