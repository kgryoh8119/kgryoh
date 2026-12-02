// v106b：住民を追いかける（カードの中身は sim の住民どおり・ひとことは暮らしの値から）と、毎日の小さな出来事（暦は決まった答え・季節どおり・保存と難しさを変えない）
import { describe, it, expect } from 'vitest';
import { newGame, stepMonth, recompute, modAdd, modMul, eventDef, validateState, fam, W } from '../src/sim/index';
import { people, weekdayLegs, householdOf, personKey, findPerson, careWaiting } from '../src/sim/people';
import { dayEventsOf, dayEvents, calOf, DAYEV, upcoming, venueOf } from '../src/sim/dayevents';
import { followCard, scheduleOf, voicesOf, pickToday } from '../src/render/follow';
import { residentPlan, nameOf } from '../src/render/residents';
import { marathonRoute } from '../src/render/dayfx';
import { serialize, deserialize } from '../src/sim/save';
import type { GameState } from '../src/sim/types';
import '../src/sim/wire';

function town(months = 30, seed?: number): GameState {
  const s = newGame(seed === undefined ? {} : { seed }); s.tutorial.done = true;
  for (let m = 0; m < months; m++) { stepMonth(s); s.events.active = []; s.goalPick = false; s.pendingElection = null; }
  return s;
}
const S = town();
const place = (t: number) => `t${t}`;

describe('v106b 住民を追いかける', () => {
  it('カードの名前・世帯・仕事や学校・予定は sim の住民どおり', () => {
    const p = people(S), { legs } = weekdayLegs(S), list = pickToday(S, 3);
    expect(list.length).toBeGreaterThanOrEqual(4);
    for (const { i } of list) {
      const c = followCard(S, i, 8, false, 3, place)!;
      expect(c.name).toBe(nameOf(S, i).name); expect(c.age).toBe(nameOf(S, i).age);
      // 世帯は同じ建物・同じ類型
      const hh = householdOf(S, i); expect(hh).toContain(i);
      for (const f of c.family) { expect(p.home[f.i]).toBe(p.home[i]); expect(p.hhType[f.i]).toBe(p.hhType[i]); expect(f.name.split(' ')[0]).toBe(c.name.split(' ')[0]); }
      expect(c.family.length).toBe(hh.length - 1);
      // 仕事・学校の行き先
      if (p.dest[i] === -2) expect(c.job).toMatch(/市外/);
      // 予定：その人の区間（本人が先を歩く区間・いっしょに移動する区間）が、出発の時刻のまま全部入る
      const mine = legs.filter(l => l.p === i || l.with.includes(i));
      for (const l of mine) expect(c.steps.some(x => x.kind === 'move' && Math.abs(x.t0 - l.dep) < 1e-9 && x.from === l.from && x.to === l.to)).toBe(true);
      // 予定は時刻の順で、すきまなく 0 時から 24 時まで
      expect(c.steps[0].t0).toBe(0); expect(c.steps[c.steps.length - 1].t1).toBe(24);
      for (let k = 1; k < c.steps.length; k++) expect(c.steps[k].t0).toBeGreaterThanOrEqual(c.steps[k - 1].t0 - 1e-9);
    }
  });
  it('画面に見える人は実在の住民で、カードの「いま」もその人の移動と同じ（朝 8 時・平日、夕方・休日）', () => {
    for (const [hour, hol] of [[8, false], [8.4, false], [18, false], [11, true]] as [number, boolean][]) {
      const plan = residentPlan(S, hour, hol, 64, 64, 999, 99999, 3), p = people(S);
      expect(plan.trips.length).toBeGreaterThan(20);
      let checked = 0;
      for (const t of plan.trips.slice(0, 400)) {
        expect(t.person).toBeGreaterThanOrEqual(0); expect(t.person).toBeLessThan(p.n);
        const c = followCard(S, t.person, hour, hol, 3, place)!;
        expect(c.now.moving).toBe(true);
        expect(c.now.from).toBe(t.from); expect(c.now.to).toBe(t.to);
        checked++;
      }
      expect(checked).toBeGreaterThan(20);
      // 逆に、カードが「移動中」と言う人は、画面の住民の移動の一覧にいる
      const moving = new Set(plan.trips.flatMap(t => [t.person, ...(t.with ?? [])])); // いっしょに移動する子・班の子は先を歩く人の移動に入る
      for (let i = 0; i < p.n; i += 7) { const c = followCard(S, i, hour, hol, 3, place)!; if (c.now.moving) expect(moving.has(i)).toBe(true); }
    }
  });
  it('建物の中・市外にいるときは「家にいる」「会社にいる」などで、カメラはその建物（区画）を映す', () => {
    const p = people(S); let home = 0, work = 0, out = 0;
    for (let i = 0; i < p.n; i += 3) {
      const c = followCard(S, i, 13, false, 3, place)!; if (c.now.moving) continue;
      if (c.now.at === -1) { home++; expect(c.now.text).toBe('家にいる'); const hb = S.buildings.find(b => b.id === p.home[i])!; expect(Math.abs(c.now.tile % W - hb.x) + Math.abs(Math.floor(c.now.tile / W) - hb.y)).toBeLessThan(8); }
      else if (c.now.at === -2) { out++; expect(c.now.text).toMatch(/市外/); }
      else if (p.role[i] === 3 && c.now.at === p.dest[i]) { work++; expect(c.now.text).toMatch(/会社にいる|にいる|買い物中/); }
    }
    expect(home).toBeGreaterThan(0); expect(work + out).toBeGreaterThan(0);
  });
  it('月が変わっても、呼び名から同じ人（同じ名前）を探し直せる', () => {
    const s = town(24), p0 = people(s), picks = pickToday(s, 1).map(o => ({ k: personKey(s, o.i)!, name: nameOf(s, o.i).name }));
    void p0; stepMonth(s); s.events.active = [];
    let found = 0; for (const o of picks) { const j = findPerson(s, o.k); if (j >= 0) { found++; expect(nameOf(s, j).name).toBe(o.name); } }
    expect(found).toBeGreaterThan(0);
  });
  it('ひとことは暮らしの値から：保育所の空き待ちの子がいる世帯の大人は、そのことを話す（いなければ話さない）', () => {
    const s = town(30); for (const b of s.buildings) if (['care', 'privCare'].includes(fam(b.kind) as string)) b.status = 'suspended';
    s.bVersion++; recompute(s);
    const p = people(s); let yes = 0, no = 0;
    for (let i = 0; i < p.n; i++) {
      if (p.role[i] !== 3 && p.role[i] !== 4) continue;
      const waiting = householdOf(s, i).some(k => careWaiting(s, k)), v = voicesOf(s, i, false, 3, []);
      if (waiting) { yes++; expect(v[0]?.src).toBe('care'); expect(v[0].text).toMatch(/保育所に空きがなくて/); }
      else if (no++ < 400) expect(v.some(x => x.src === 'care')).toBe(false);
    }
    expect(yes).toBeGreaterThan(0);
  });
  it('ひとことは暮らしの値から：公園が近い・遠い、出来事の日', () => {
    const p = people(S), parks = S.buildings.filter(b => b.status === 'operating' && fam(b.kind) === 'park');
    for (let i = 0; i < p.n; i += 11) {
      const v = voicesOf(S, i, false, 3, []); const hb = S.buildings.find(b => b.id === p.home[i])!;
      if (v.some(x => x.src === 'park')) { const d = Math.min(...parks.map(b => Math.abs(b.x - hb.x) + Math.abs(b.y - hb.y))); expect(d * 0.0375).toBeLessThan(0.6 + 0.3); }
      for (const x of v) { expect(x.text).not.toMatch(/国籍|外国人|日本人/); }
    }
    const evs = dayEventsOf(S, 3); // 7 月（花火大会）
    expect(evs.some(e => e.id === 'hanabi')).toBe(true);
    let ev = 0; for (let i = 0; i < p.n; i += 13) if (voicesOf(S, i, false, 3, evs).some(x => x.src === 'event')) ev++;
    expect(ev).toBeGreaterThan(0);
  });
  it('予定は描画の速さによらない（同じ日・同じ時刻なら同じ答え）', () => {
    const i = pickToday(S, 2)[0].i;
    expect(JSON.stringify(scheduleOf(S, i, false, 2))).toBe(JSON.stringify(scheduleOf(S, i, false, 2)));
    expect(followCard(S, i, 9.25, false, 2, place)!.now).toEqual(followCard(S, i, 9.25, false, 2, place)!.now);
  });
});

describe('v106b 毎日の小さな出来事', () => {
  it('暦は日付と seed で決まる（同じ街なら同じ答え）', () => {
    const a = town(30, 7), b = town(30, 7);
    for (let m = 0; m < 48; m++) expect(JSON.stringify(dayEventsOf(a, m))).toBe(JSON.stringify(dayEventsOf(b, m)));
    // seed が違えば、台風・遅れ・秋祭りの月などが変わる
    const c = town(30, 99); let diff = 0; for (let m = 0; m < 48; m++) if (JSON.stringify(dayEventsOf(a, m).map(e => [e.id, e.d])) !== JSON.stringify(dayEventsOf(c, m).map(e => [e.id, e.d]))) diff++;
    expect(diff).toBeGreaterThan(0);
  });
  it('季節どおり：初詣は 1 月、卒業式 3 月、入学式 4 月、花火 7〜8 月、盆踊り 8 月、運動会 9〜10 月、マラソン 11・2 月、台風 8〜9 月', () => {
    const want: Record<string, number[]> = { hatsumode: [1], sotsugyo: [3], nyugaku: [4], hanabi: [7, 8], natsu: [8], aki: [9, 10], undokai: [9, 10], marathon: [11, 2], typhoon: [8, 9] };
    const seen = new Set<string>();
    for (let m = 0; m < 120; m++) for (const e of dayEventsOf(S, m)) {
      seen.add(e.id); expect(calOf(m).cal).toBe(e.cal);
      if (want[e.id]) expect(want[e.id]).toContain(e.cal);
      const dt = new Date(Date.UTC(e.y, e.cal - 1, e.d)); expect(dt.getUTCMonth()).toBe(e.cal - 1); expect(dt.getUTCDay()).toBe(e.dow);
      if (e.id === 'nyugaku' || e.id === 'sotsugyo' || e.id === 'delay') expect([1, 2, 3, 4, 5]).toContain(e.dow); // 式と遅れは平日
      if (e.id === 'hanabi' || e.id === 'natsu' || e.id === 'undokai') expect(e.dow).toBe(6); // 土曜
      if (e.id === 'marathon') expect(e.dow).toBe(0); // 日曜
      if (e.id === 'hatsumode') expect(e.d).toBe(1);
      expect(e.h1).toBeGreaterThan(e.h0);
    }
    for (const k of ['hatsumode', 'sotsugyo', 'nyugaku', 'hanabi', 'natsu', 'aki', 'undokai', 'marathon', 'delay', 'typhoon']) expect(seen.has(k)).toBe(true);
    // 毎年 1 回ずつ（10 年で 10 回）
    for (const k of ['nyugaku', 'natsu', 'undokai', 'hatsumode']) { let n = 0; for (let m = 0; m < 120; m++) n += dayEventsOf(S, m).filter(e => e.id === k).length; expect(n).toBe(10); }
  });
  it('効果は小さく良いほうだけ（遅れ・台風は数字を変えない）', () => {
    for (let m = 0; m < 120; m++) for (const e of dayEventsOf(S, m)) {
      for (const v of Object.values(e.add)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(0.003); }
      for (const v of Object.values(e.mul)) { expect(v).toBeGreaterThanOrEqual(1); expect(v).toBeLessThanOrEqual(1.03); }
      if (!e.good) { expect(Object.keys(e.add).length + Object.keys(e.mul).length).toBe(0); }
    }
  });
  it('出来事の月だけ modAdd・modMul に入り、DAYEV.off で止まる', () => {
    const s = town(30); while (!dayEvents(s).some(e => e.mul.visitors)) { stepMonth(s); s.events.active = []; s.goalPick = false; s.pendingElection = null; }
    const v1 = modMul(s, 'visitors'), a1 = modAdd(s, 'sat:all'); DAYEV.off = true; const v0 = modMul(s, 'visitors'), a0 = modAdd(s, 'sat:all'); DAYEV.off = false;
    const ev = dayEvents(s); let k = 1, add = 0; for (const e of ev) { k *= e.mul.visitors ?? 1; add += e.add['sat:all'] ?? 0; }
    expect(v1 / v0).toBeCloseTo(k, 9); expect(a1 - a0).toBeCloseTo(add, 9);
  });
  it('保存して読み直しても、暦も効果もその後の進み方も同じ（版 3・新しい保存の項目はない）', () => {
    const s = town(33); // 1 月（初詣）のあたり
    const t = serialize(s), r = deserialize(t); expect(r.ok).toBe(true); if (!r.ok) return; const s2 = r.state;
    expect(JSON.parse(t).version).toBe(3); expect('dayEv' in s).toBe(false);
    expect(JSON.stringify(dayEvents(s2))).toBe(JSON.stringify(dayEvents(s)));
    expect(modMul(s2, 'visitors')).toBe(modMul(s, 'visitors')); expect(modAdd(s2, 'sat:all')).toBe(modAdd(s, 'sat:all'));
    // 読み直したあとも、毎月の暦と効果は同じ。人口・資金は、出来事がなくても保存の前後で小数点の下がわずかにずれる（前からある）ので、0.1% の幅で比べる
    for (let m = 0; m < 4; m++) { for (const x of [s, s2]) { stepMonth(x); x.events.active = []; x.goalPick = false; x.pendingElection = null; } expect(JSON.stringify(dayEvents(s2))).toBe(JSON.stringify(dayEvents(s))); expect(modMul(s2, 'shopRev')).toBe(modMul(s, 'shopRev')); }
    expect(Math.abs(s2.stats.pop - s.stats.pop)).toBeLessThan(s.stats.pop * 0.001); expect(Math.abs(s2.cash - s.cash)).toBeLessThan(Math.abs(s.cash) * 0.001 + 1);
    expect(deserialize(serialize(s2)).ok).toBe(true); expect(validateState(s2)).toBeNull();
  });
  it('難しくしない（同じ街を、手を打たずに 24 か月）：出来事ありは、なしより満足・人口・資金が下がらない', () => {
    const base = town(24), t = serialize(base);
    const run = (off: boolean) => { DAYEV.off = off; try { const r = deserialize(t); if (!r.ok) throw new Error(r.error); const s = r.state; for (let m = 0; m < 24; m++) { stepMonth(s); s.events.active = []; s.goalPick = false; s.pendingElection = null; } return { pop: s.stats.pop, sat: s.stats.sat, cash: s.cash }; } finally { DAYEV.off = false; } };
    const on = run(false), off = run(true); console.log('手を打たない 24 か月 出来事あり/なし', JSON.stringify({ on, off }));
    expect(on.sat).toBeGreaterThanOrEqual(off.sat - 0.001);
    expect(on.pop).toBeGreaterThanOrEqual(off.pop * 0.998);
    expect(on.cash).toBeGreaterThanOrEqual(off.cash - Math.abs(off.cash) * 0.002 - 50);
  }, 300000);
  it('難しくしない（オートで 4 年。手の打ち方が分かれない seed 8）：出来事ありは、なしより悪くならない', async () => {
    const { autoResolve, autoEvent, autoTurn } = await import('../src/autoplay');
    const run = (off: boolean) => { DAYEV.off = off; try { const s = newGame({ seed: 8 }); autoResolve(s); for (let m = 0; m < 48; m++) { stepMonth(s); autoResolve(s); autoEvent(s, eventDef); autoTurn(s); } expect(validateState(s)).toBeNull(); return { pop: s.stats.pop, sat: s.stats.sat, net: s.cash - (s.stats.debt ?? 0), over: !!s.over }; } finally { DAYEV.off = false; } };
    const on = run(false), off = run(true); console.log('オート 4 年 出来事あり/なし', JSON.stringify({ on, off }));
    expect(on.over).toBe(false);
    expect(on.pop).toBeGreaterThanOrEqual(off.pop * 0.99); expect(on.sat).toBeGreaterThanOrEqual(off.sat - 0.005); expect(on.net).toBeGreaterThanOrEqual(off.net - Math.abs(off.net) * 0.02);
  }, 300000);
  it('会場：初詣・秋祭りは神社か寺、マラソンの道は道路だけで 5 区画以上', () => {
    const s = town(30);
    for (let m = 0; m < 24; m++) for (const e of dayEventsOf(s, m)) { const v = venueOf(s, e); if (e.look === 'shrine' && v) expect(['shrine', 'temple', 'grandShrine']).toContain(v.kind); }
    const r = marathonRoute(s); expect(r.length).toBeGreaterThan(5); for (const t of r) expect(s.road[t]).toBeGreaterThan(0);
    expect(new Set(r).size).toBe(r.length);
    expect(upcoming(s, 12).length).toBeGreaterThan(5);
  });
});
