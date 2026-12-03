// v107b：目標と達成の記録（目標は街の数字から提案・進み具合の計算・記録は 1 回だけ正しい日付で・保存と読込・取り消し・オートのバランスを変えない）
import { describe, it, expect } from 'vitest';
import { newGame, stepMonth, dispatch, checkPlace, eventDef, validateState, distField, fam, isRes, W, H, P, SCALE } from '../src/sim/index';
import { serialize, deserialize } from '../src/sim/save';
import { aimsOf, proposals, currentOffer, goalProgress, goalDef, aimsMonthly, schoolWalk, surplusStreak, yearOp, yearSummary, monumentsLeft, mayorTitle, recDef, REC_DEFS, GOAL_DEFS, AIMS, WALK15, MAX_ACTIVE, type AimGoal } from '../src/sim/aims';
import { Game } from '../src/game';
import type { GameState } from '../src/sim/types';
import '../src/sim/wire';

function town(months = 30, seed?: number): GameState {
  const s = newGame(seed === undefined ? {} : { seed }); s.tutorial.done = true;
  for (let m = 0; m < months; m++) { stepMonth(s); s.events.active = []; s.goalPick = false; s.pendingElection = null; }
  return s;
}
const S0 = town();
const copy = () => structuredClone(S0);
const ids = (s: GameState) => proposals(s).map(d => d.id);
const goal = (id: string, s: GameState, extra: Partial<AimGoal> = {}): AimGoal => ({ id, at: s.month, base: goalDef(id)!.base(s), due: -1, ...extra });
/** 月の終わりの処理だけを動かす（数字を決めて確かめるため） */
const endMonth = (s: GameState, dayIds: string[] = []) => { s.month++; aimsMonthly(s, dayIds); };

describe('v107b 目標の提案は街の数字から', () => {
  it('待機児童がいれば「待機児童 0 人」を、いなければ出さない。理由に今の人数が入る', () => {
    const s = copy(); s.stats.waitlist = 37;
    expect(ids(s)).toContain('wait0');
    expect(goalDef('wait0')!.reason(s)).toContain('37 人');
    s.stats.waitlist = 0; expect(ids(s)).not.toContain('wait0');
  });
  it('駅舎だけの駅があり人口 3,000 人以上なら「駅を駅ビルに」。駅ビルがあれば出さない', () => {
    const s = copy(); const st = s.buildings.filter(b => b.kind === 'station' && b.status === 'operating');
    expect(st.length).toBeGreaterThan(0);
    for (const b of st) b.lv = 1;
    s.stats.pop = 5000; expect(ids(s)).toContain('station');
    expect(goalDef('station')!.reason(s)).toContain(P.stationUpCost[1].toLocaleString('ja-JP'));
    s.stats.pop = 2000; expect(ids(s)).not.toContain('station');
    s.stats.pop = 5000; st[0].lv = 2; expect(ids(s)).not.toContain('station');
  });
  it('人口の目標は、次の節目だけ（6,000 人なら 1 万人）', () => {
    const s = copy(); s.stats.pop = 6000;
    expect(ids(s)).toContain('pop10000'); expect(ids(s)).not.toContain('pop30000'); expect(ids(s)).not.toContain('pop3000');
    s.stats.pop = 15000; expect(ids(s)).toContain('pop30000'); expect(ids(s)).not.toContain('pop10000');
  });
  it('市民マラソン：開ける人口で、まだ開いていなければ出す（市長の取り組みの記録 acts.marathon を見る）', () => {
    const s = copy(); s.stats.pop = 7000 * SCALE; delete s.acts.marathon;
    expect(ids(s)).toContain('marathon');
    s.acts.marathon = s.month - 3; expect(ids(s)).not.toContain('marathon');
    s.stats.pop = 3000 * SCALE; delete s.acts.marathon; expect(ids(s)).not.toContain('marathon');
  });
  it('黒字 3 年連続：1 年目が終わる前は出さない。満足 70%：70% 以上なら出さない', () => {
    const s = newGame(); expect(ids(s)).not.toContain('black3');
    const t = copy(); t.stats.sat = 0.62; expect(ids(t)).toContain('sat70'); t.stats.sat = 0.72; expect(ids(t)).not.toContain('sat70');
  });
  it('提案と進み具合を読むだけでは、状態は変わらない（aims が無ければ無いまま）', () => {
    const s = copy(); delete s.aims; const before = JSON.stringify(s);
    proposals(s); currentOffer(s); aimsOf(s); schoolWalk(s); yearSummary(s, 1); monumentsLeft(s); mayorTitle(s);
    for (const d of GOAL_DEFS) { try { d.when(s); d.reason(s); goalProgress(s, goal(d.id, s)); } catch { /* 条件に合わない目標の理由は使わない */ } }
    expect(s.aims).toBeUndefined(); expect(JSON.stringify(s)).toBe(before);
  });
  it('同じ状態なら同じ提案（決まった順）。「ほかの目標は？」で次へ、見送りは 6 か月出さない、同時に 3 つまで', () => {
    const s = copy(), a = ids(s), b = ids(structuredClone(s)); expect(a).toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(2);
    const first = currentOffer(s)!.id;
    expect(dispatch(s, { type: 'aim', op: 'next', id: first }).ok).toBe(true);
    expect(currentOffer(s)!.id).toBe(ids(s)[1 % ids(s).length]);
    expect(dispatch(s, { type: 'aim', op: 'skip', id: first }).ok).toBe(true);
    expect(ids(s)).not.toContain(first);
    const t = structuredClone(s); t.month += 6; expect(ids(t)).toContain(first);
    let n = 0; for (const id of ids(s)) { const r = dispatch(s, { type: 'aim', op: 'accept', id }); if (r.ok) n++; if (n >= MAX_ACTIVE) break; }
    expect(aimsOf(s).active.length).toBe(Math.min(MAX_ACTIVE, n));
    const more = proposals(s)[0]; if (more) expect(dispatch(s, { type: 'aim', op: 'accept', id: more.id }).ok).toBe(false);
    expect(currentOffer(s)).toBeNull();
    const drop = aimsOf(s).active[0].id;
    expect(dispatch(s, { type: 'aim', op: 'drop', id: drop }).ok).toBe(true);
    expect(aimsOf(s).active.length).toBe(MAX_ACTIVE - 1);
    expect(validateState(s)).toBeNull();
  });
});

describe('v107b 進み具合', () => {
  it('待機児童：はじめ 60 人・いま 15 人で 75%、0 人で達成', () => {
    const s = copy(), g = goal('wait0', s, { base: 60 });
    s.stats.waitlist = 15; expect(goalProgress(s, g).p).toBeCloseTo(0.75, 9); expect(goalProgress(s, g).done).toBe(false);
    s.stats.waitlist = 0.2; expect(goalProgress(s, g)).toMatchObject({ p: 1, done: true });
  });
  it('人口：5,000 / 10,000 で 50%', () => {
    const s = copy(); s.stats.pop = 5000; expect(goalProgress(s, goal('pop10000', s)).p).toBeCloseTo(0.5, 9);
    s.stats.pop = 10000; expect(goalProgress(s, goal('pop10000', s)).done).toBe(true);
  });
  it('駅ビル：工事の残りの月で進み、駅ビルになれば達成', () => {
    const s = copy(), st = s.buildings.filter(b => b.kind === 'station'); for (const b of st) { b.lv = 1; delete b.upAt; }
    const g = goal('station', s);
    expect(goalProgress(s, g).p).toBe(0);
    st[0].upAt = s.month + P.stationUpMonths[1] / 2; expect(goalProgress(s, g).p).toBeCloseTo(0.15 + 0.85 * 0.5, 9); expect(goalProgress(s, g).text).toContain(`あと ${P.stationUpMonths[1] / 2} か月`);
    delete st[0].upAt; st[0].lv = 2; expect(goalProgress(s, g).done).toBe(true);
  });
  it('黒字 3 年連続：終わった年度の収支の合計（s.history）で数える', () => {
    const s = copy(); s.month = 36;
    s.history = Array.from({ length: 36 }, (_, k) => ({ month: k + 1, pop: 6000, cash: 0, sat: 0.6, wait: 0, op: k < 12 ? -10 : 5, maxVc: 0.5 }));
    expect(yearOp(s, 1)).toBe(-120); expect(yearOp(s, 2)).toBe(60); expect(surplusStreak(s)).toBe(2);
    expect(goalProgress(s, goal('black3', s)).p).toBeCloseTo(2 / 3, 9);
    s.history[3].op = 200; expect(surplusStreak(s)).toBe(3); expect(goalProgress(s, goal('black3', s)).done).toBe(true);
  });
  it('徒歩 15 分圏：道路の距離（1,200m = 40 区画）で、別に数えた値と同じ', () => {
    const s = copy(), w = schoolWalk(s);
    expect(WALK15).toBe(40);
    const sc = s.buildings.filter(b => fam(b.kind) === 'school' && b.status === 'operating' && b.connected && b.acc >= 0);
    // 道路だけをたどる幅優先（学校の入口の区画から）
    const d = new Int32Array(W * H).fill(-1), q: number[] = [];
    for (const b of sc) if (s.road[b.acc] && d[b.acc] < 0) { d[b.acc] = 0; q.push(b.acc); }
    for (let h = 0; h < q.length; h++) { const i = q[h], x = i % W, y = (i / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const j = ny * W + nx; if (s.road[j] && d[j] < 0) { d[j] = d[i] + 1; q.push(j); } } }
    let kids = 0, near = 0;
    for (const r of s.buildings) { if (!isRes(r.kind) || r.status !== 'operating' || !r.hh) continue; let k = 0; r.hh.forEach((v, t) => { k += v * (P.schoolKids[t] ?? 0); }); if (k <= 0) continue; kids += k; if (r.acc >= 0 && d[r.acc] >= 0 && d[r.acc] <= 40) near += k; }
    expect(w.kids).toBeCloseTo(kids, 6);
    // distField は道路網の上の距離（交差のしかたで 1 区画ほど違うことがある）。数えた値の差は小さい
    expect(Math.abs(w.near - near) / Math.max(1, kids)).toBeLessThan(0.05);
    void distField;
  });
  it('交通事故の死者 0 の 1 年：死者 0 の月で 1 ずつ進み、死者が出たら 0 から', () => {
    const s = copy(); delete s.aims; s.stats.pop = Math.max(2000, s.stats.pop);
    const base = { car: 1, ped: 0, bike: 0, rail: 0, crossing: 0, fire: 0, crime: 0, killed: 0, hurt: 1, seen: 0, top: -1 };
    endMonth(s); // aims を作る
    expect(dispatch(s, { type: 'aim', op: 'accept', id: 'safeyear' }).ok).toBe(true);
    for (let k = 0; k < 5; k++) { s.incid = [...(s.incid ?? []).slice(-20), { ...base, m: s.month, tk: 0 }]; endMonth(s); }
    expect(aimsOf(s).active.find(g => g.id === 'safeyear')!.n).toBe(5);
    s.incid = [...(s.incid ?? []).slice(-20), { ...base, m: s.month, killed: 1, tk: 1 }]; endMonth(s);
    expect(aimsOf(s).active.find(g => g.id === 'safeyear')!.n).toBe(0);
    for (let k = 0; k < 12; k++) { s.incid = [...(s.incid ?? []).slice(-20), { ...base, m: s.month, tk: 0 }]; endMonth(s); }
    expect(aimsOf(s).active.some(g => g.id === 'safeyear')).toBe(false);
    expect(aimsOf(s).done.some(g => g.id === 'safeyear')).toBe(true);
  });
  it('達成すると：称号・記念碑 1 基・6 か月だけ満足が少し上がる（罰はない）', () => {
    const s = copy(); delete s.aims; s.stats.waitlist = 20; endMonth(s);
    expect(checkPlace(s, 'kinenhi', 0, 0).reasons.join()).toContain('記念碑');
    expect(dispatch(s, { type: 'aim', op: 'accept', id: 'wait0' }).ok).toBe(true);
    const mods = s.modifiers.length;
    s.stats.waitlist = 0; endMonth(s);
    const A = aimsOf(s);
    expect(A.done.map(d => d.id)).toEqual(['wait0']); expect(A.mon).toBe(1); expect(monumentsLeft(s)).toBe(1);
    expect(A.titles).toContain(goalDef('wait0')!.reward); expect(mayorTitle(s)).toBeTruthy();
    const m = s.modifiers.slice(mods); expect(m.length).toBe(1); expect(m[0]).toMatchObject({ key: 'sat:all', op: 'add', until: s.month + 6, cost: 0 });
    expect(m[0].v).toBeGreaterThan(0); expect(m[0].v).toBeLessThanOrEqual(0.005);
    expect(s.notes.some(n => n.startsWith('🎯') && n.includes('待機児童 0 人'))).toBe(true);
    expect(checkPlace(s, 'kinenhi', 0, 0).reasons.join()).not.toContain('目標を 1 つ達成するごと');
    // 期限（目安）を過ぎても、目標はそのまま・街の数字は変えない
    const t = copy(); delete t.aims; t.stats.waitlist = 20; endMonth(t); dispatch(t, { type: 'aim', op: 'accept', id: 'wait0' });
    const cash = t.cash, mods2 = t.modifiers.length; t.month = aimsOf(t).active[0].due + 5; aimsMonthly(t);
    expect(aimsOf(t).active.length).toBe(1); expect(t.cash).toBe(cash); expect(t.modifiers.length).toBe(mods2);
  });
});

describe('v107b 街の記録は 1 回だけ、正しい日付で', () => {
  it('はじめの月の終わりに「市政のはじまり」（0 か月目の日付）。人口 1 万人は越えた月に 1 回だけ', () => {
    const s = newGame(); stepMonth(s);
    expect(aimsOf(s).rec[0]).toMatchObject({ id: 'start', m: 0, city: s.cityName });
    const t = copy(); delete t.aims; endMonth(t); const n0 = aimsOf(t).rec.length;
    expect(aimsOf(t).rec.some(r => r.id === 'pop10000')).toBe(false);
    t.stats.pop = 10200; const at = t.month + 1; endMonth(t);
    const r = aimsOf(t).rec.filter(x => x.id === 'pop10000'); expect(r.length).toBe(1); expect(r[0].m).toBe(at); expect(r[0].t).toContain(t.cityName); expect(r[0].old).toBeUndefined();
    endMonth(t); endMonth(t); expect(aimsOf(t).rec.filter(x => x.id === 'pop10000').length).toBe(1);
    expect(aimsOf(t).rec.length).toBeGreaterThan(n0);
    expect(aimsOf(t).titles).toContain(recDef('pop10000')!.title);
  });
  it('暦の夏祭り・花火大会は、その月の日付。市民まつりは開いた月', () => {
    const s = copy(); delete s.aims; delete s.acts.festival; if (s.celeb?.kind === 'festival') delete s.celeb; endMonth(s);
    const was = new Set(aimsOf(s).rec.map(r => r.id)); expect(was.has('hanabi')).toBe(false);
    const m = s.month; endMonth(s, ['hanabi']);
    expect(aimsOf(s).rec.find(r => r.id === 'hanabi')!.m).toBe(m);
    const t = copy(); delete t.aims; delete t.acts.festival; if (t.celeb?.kind === 'festival') delete t.celeb; endMonth(t);
    expect(aimsOf(t).rec.some(r => r.id === 'festival')).toBe(false);
    t.cash = Math.max(t.cash, 5000); const at = t.month;
    expect(dispatch(t, { type: 'civic', id: 'festival' }).ok).toBe(true);
    endMonth(t);
    expect(aimsOf(t).rec.find(r => r.id === 'festival')).toMatchObject({ m: at });
  });
  it('交通事故の死者 0 の 1 年：年度の 12 か月が死者 0 のときだけ、年度末に 1 回', () => {
    const mk = (tk: number[]) => { const s = copy(); delete s.aims; s.stats.pop = 5000; s.month = 23; aimsMonthly(s); s.incid = tk.map((v, k) => ({ m: 12 + k, car: 2, ped: 0, bike: 0, rail: 0, crossing: 0, fire: 0, crime: 0, killed: v, hurt: 2, seen: 0, top: -1, tk: v })); s.aims!.rec = s.aims!.rec.filter(r => r.id !== 'safeyear'); s.month = 24; aimsMonthly(s); return s; };
    const ok = mk(Array(12).fill(0)), r = aimsOf(ok).rec.find(x => x.id === 'safeyear');
    expect(r).toBeDefined(); expect(r!.m).toBe(24); expect(r!.t).toContain('2027 年度');
    expect(aimsOf(mk([0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0])).rec.some(x => x.id === 'safeyear')).toBe(false);
    // 古い月（死者の内訳が無い月）は数えない
    const old = mk(Array(12).fill(0)); void old;
    const s = copy(); delete s.aims; s.stats.pop = 5000; s.month = 23; aimsMonthly(s); s.incid = Array.from({ length: 12 }, (_, k) => ({ m: 12 + k, car: 2, ped: 0, bike: 0, rail: 0, crossing: 0, fire: 0, crime: 0, killed: 0, hurt: 2, seen: 0, top: -1 })); s.month = 24; aimsMonthly(s);
    expect(aimsOf(s).rec.some(x => x.id === 'safeyear')).toBe(false);
  });
  it('この版より前の保存データ：分かる日付（人口の記録）で、あとから記録した印つき', () => {
    const s = copy(); delete s.aims; s.month = 50; s.stats.pop = 12000;
    s.history = Array.from({ length: 50 }, (_, k) => ({ month: k + 1, pop: 6000 + k * 130, cash: 0, sat: 0.6, wait: 0, op: 1, maxVc: 0.5 }));
    const first = s.history.find(h => h.pop >= 10000)!.month;
    aimsMonthly(s);
    const r = aimsOf(s).rec.find(x => x.id === 'pop10000')!; expect(r.m).toBe(first); expect(r.old).toBe(1);
    expect(aimsOf(s).rec.find(x => x.id === 'start')).toMatchObject({ m: 0 }); expect(aimsOf(s).rec.find(x => x.id === 'start')!.old).toBeUndefined();
  });
  it('ふつうに進めた街でも、記録は 1 種類 1 回・日付は進めた月の範囲', () => {
    const s = town(40); const r = aimsOf(s).rec;
    expect(new Set(r.map(x => x.id)).size).toBe(r.length);
    for (const x of r) { expect(x.m).toBeGreaterThanOrEqual(0); expect(x.m).toBeLessThanOrEqual(s.month); expect(REC_DEFS.some(d => d.id === x.id)).toBe(true); }
    expect(validateState(s)).toBeNull();
    const y = yearSummary(s, 2)!; expect(y.pop0).toBe(s.history.find(h => h.month === 12)!.pop); expect(y.pop1).toBe(s.history.find(h => h.month === 24)!.pop);
  });
});

describe('v107b 保存・読込と取り消し', () => {
  it('目標と記録は保存して読み直しても同じ（版 3 のまま）', () => {
    const s = copy(); s.stats.waitlist = 10; endMonth(s);
    dispatch(s, { type: 'aim', op: 'accept', id: currentOffer(s)!.id }); dispatch(s, { type: 'aim', op: 'skip', id: currentOffer(s)!.id });
    const txt = serialize(s), r = deserialize(txt);
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(JSON.parse(txt).version).toBe(3);
    expect(r.state.aims).toEqual(s.aims); expect(serialize(r.state)).toBe(txt);
  });
  it('古い保存データ（aims なし）はそのまま読め、足りない項目は初期値で補う。壊れた aims は読まない', () => {
    const s = copy(); delete s.aims;
    const r = deserialize(serialize(s)); expect(r.ok).toBe(true); if (r.ok) { expect(r.state.aims).toBeUndefined(); expect(aimsOf(r.state).active).toEqual([]); }
    const t = copy(); (t as any).aims = { rec: [{ id: 'start', m: 0, city: 'X', t: 'はじまり' }] };
    const r2 = deserialize(serialize(t)); expect(r2.ok).toBe(true); if (r2.ok) expect(r2.state.aims).toEqual({ active: [], done: [], skip: {}, pick: 0, rec: [{ id: 'start', m: 0, city: 'X', t: 'はじまり' }], titles: [], mon: 0, card: 0 });
    const u = copy(); (u as any).aims = { active: [{ id: 5, at: 'x' }] };
    expect(deserialize(serialize(u)).ok).toBe(false);
  });
  it('取り消し：目標を受けたのを取り消すと、受ける前に戻る（同じ月）', () => {
    const g = new Game(copy()); g.state.stats.waitlist = 10;
    const before = JSON.stringify(g.state.aims ?? null), id = currentOffer(g.state)!.id;
    expect(g.act({ type: 'aim', op: 'accept', id }).ok).toBe(true);
    expect(aimsOf(g.state).active.map(x => x.id)).toContain(id);
    expect(g.canUndo).toBe(true); expect(g.undo().ok).toBe(true);
    expect(JSON.stringify(g.state.aims ?? null)).toBe(before);
  });
});

describe('v107b オートは目標を使わず、バランスは変わらない', () => {
  it('オート 4 年（seed 8）：目標と記録の処理あり・なしで、人口・満足・資金がまったく同じ', async () => {
    const { autoResolve, autoEvent, autoTurn } = await import('../src/autoplay');
    const run = (off: boolean) => { AIMS.off = off; try { const s = newGame({ seed: 8 }); autoResolve(s); for (let m = 0; m < 48; m++) { stepMonth(s); autoResolve(s); autoEvent(s, eventDef); autoTurn(s); } expect(validateState(s)).toBeNull(); return { s, pop: s.stats.pop, sat: s.stats.sat, cash: s.cash, mods: s.modifiers.length }; } finally { AIMS.off = false; } };
    const on = run(false), off = run(true);
    expect(on.pop).toBe(off.pop); expect(on.sat).toBe(off.sat); expect(on.cash).toBe(off.cash); expect(on.mods).toBe(off.mods);
    expect(aimsOf(on.s).active.length).toBe(0); expect(aimsOf(on.s).rec.length).toBeGreaterThan(1);
    expect(on.s.buildings.some(b => b.kind === 'kinenhi')).toBe(false);
    // v106b の記録（オート 4 年・seed 8 で人口 10,219）と同じ
    expect(Math.round(on.pop)).toBe(10219);
  }, 300000);
});
