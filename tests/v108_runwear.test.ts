// v108：マラソンのランナーの装い（走る格好・仮装）・ペースランナー・車いすの部・追いかける住民の今日の予定
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { newGame, stepMonth, W, TILE } from '../src/sim/index';
import { courseOf, courseAt, raceField, closures, pacers, wheelers, evenAt, CATS, CAT_DIST, CAT_NAME, CAT_TIME, PACE_TARGETS } from '../src/sim/marathon';
import { popAtStart } from '../src/sim/dayevents';
import { kitOf, kitLook, finisherLook, eventTee, ranks, RB, RUN_TOP, RUN_SHORTS, RUN_SHOES, type Kit } from '../src/render/runwear';
import { runnerGeometry, personGeometry, ACC, People } from '../src/render/people';
import { lowRunnerGeo } from '../src/render/lodcrowd';
import { RACE_VIEW } from '../src/render/marathonfx';
import { followCard } from '../src/render/follow';
import type { GameState } from '../src/sim/types';
import '../src/sim/wire';

function town(months = 30): GameState {
  const s = newGame({}); s.tutorial.done = true;
  for (let m = 0; m < months; m++) { stepMonth(s); s.events.active = []; s.goalPick = false; s.pendingElection = null; }
  return s;
}
const S = town(), C = courseOf(S);
const big = () => raceField(S, C, 40000).f; // 人口 4 万人として数えた大会（フルあり）
const kitsOf = (f: ReturnType<typeof big>, s = S): Kit[] => { const tee = eventTee(s.seed, Math.floor(s.month / 12)); return Array.from({ length: f.n }, (_, k) => kitOf(f, k, s.seed, tee, CATS[f.cat[k]] === 'family' && f.person[k] >= 0 && k % 2 === 0)); };
const RBALL = Object.values(RB).reduce((a, b) => a | b, 0);

describe('v108 ランナーの装い', () => {
  it('全員が走る格好（シングレット・T シャツ・ランニングパンツ・ランニングシューズ・ゼッケン）。私服の持ち物は無い', () => {
    const f = big(), K = kitsOf(f); expect(f.n).toBeGreaterThan(2000);
    let tights = 0, sleeves = 0, head = 0, event = 0, elite = 0;
    for (let k = 0; k < f.n; k++) {
      const x = K[k], L = kitLook(x);
      expect(['singlet', 'tee', 'event']).toContain(x.top);
      expect(L.t).toBe('jogger'); expect(L.kit).toBeDefined(); expect(L.amp).toBeGreaterThan(1.2);
      expect(L.bits & ~RBALL).toBe(0); // ランナーの形のビットだけ（歩く人の持ち物は形ごと無い）
      if (!x.costume) {
        expect(RUN_SHOES).toContain(x.shoe);
        if (x.elite) { expect(x.top).toBe('singlet'); expect(L.bits & RB.elite).toBeTruthy(); elite++; }
        else { expect(x.top === 'event' || RUN_TOP.includes(x.shirt)).toBe(true); expect(RUN_SHORTS).toContain(x.shorts); }
        if (x.tights) tights++; if (x.sleeves) sleeves++; if (x.head !== 'none') head++; if (x.top === 'event') event++;
      }
      expect(x.farTop).toBeGreaterThan(0); expect(x.farLow).toBeGreaterThanOrEqual(0);
    }
    const n = f.n; console.log('装い', JSON.stringify({ n, tights: +(tights / n).toFixed(2), sleeves: +(sleeves / n).toFixed(2), head: +(head / n).toFixed(2), event: +(event / n).toFixed(2), elite }));
    expect(tights / n).toBeGreaterThan(0.3); expect(event / n).toBeGreaterThan(0.08); expect(head / n).toBeGreaterThan(0.3); expect(elite).toBeGreaterThan(0);
    // 招待選手は先頭（いちばん速い人たち）
    const r = ranks(f); for (let k = 0; k < f.n; k++) if (K[k].elite) expect(r[k]).toBeLessThan(0.01);
  });
  it('ランナーの形：胸にゼッケン（白い四角）・白い靴下・色の差し替え先つきの靴。歩く人の持ち物の形は無い', () => {
    const g = runnerGeometry(), bit = g.getAttribute('aBit'), col = g.getAttribute('color'), pos = g.getAttribute('position');
    const bits = new Set<number>(); for (let i = 0; i < bit.count; i++) bits.add(bit.getX(i));
    for (const b of bits) expect(b === 0 || (b & RBALL) === b).toBe(true);
    expect(bits.has(ACC.backpack | ACC.umbrella)).toBe(false);
    let bib = 0, shoe = 0; for (let i = 0; i < col.count; i++) { const rs = Math.round(col.getY(i) * 20); if (bit.getX(i) === 0 && rs === 5 && pos.getY(i) > 1.0 && pos.getY(i) < 1.3 && pos.getZ(i) > 0.1) bib++; if (rs === 1) shoe++; }
    expect(bib).toBeGreaterThan(0); expect(shoe).toBeGreaterThan(0);
    // 精細なランナーはこの形で描く（aKit で上腕・靴・脚・差し色）
    const pp = new People(4, new THREE.Scene(), true); expect(pp.mesh.geometry.getAttribute('aKit')).toBeDefined(); expect(new People(4, new THREE.Scene()).mesh.geometry.getAttribute('aKit')).toBeUndefined();
    // 歩く人の形には、応援の小旗とボードを足した
    const wb = personGeometry().getAttribute('aBit'); const ws = new Set<number>(); for (let i = 0; i < wb.count; i++) ws.add(wb.getX(i)); expect(ws.has(ACC.flag)).toBe(true); expect(ws.has(ACC.sign)).toBe(true);
    // 遠くの簡略なランナー：26 三角形（前の遠くの人と同じ）、上・下・頭の 3 つに分ける
    const lg = lowRunnerGeo(); expect(lg.getAttribute('position').count / 3).toBe(26); expect(new Set(Array.from(lg.getAttribute('aReg').array)).size).toBe(3);
  });
  it('完走のあとはメダルとアルミシートかタオル', () => {
    const f = big(), K = kitsOf(f); let foil = 0;
    for (let k = 0; k < 200; k++) { const L = finisherLook(kitLook(K[k]), k); expect(L.bits & RB.medal).toBeTruthy(); expect(!!(L.bits & RB.foil) !== !!(L.bits & RB.towel)).toBe(true); if (L.bits & RB.foil) foil++; }
    expect(foil).toBeGreaterThan(80); expect(foil).toBeLessThan(170);
  });
  it('仮装ランナーは全体の 2〜5%、後ろの半分に多い。同じ大会なら同じ（決まった答え）', () => {
    const f = big(), K = kitsOf(f), r = ranks(f);
    const n = K.filter(x => x.costume).length, front = K.filter((x, k) => x.costume && r[k] < 0.5).length, back = n - front;
    const kinds = new Set(K.filter(x => x.costume).map(x => x.costume));
    console.log('仮装', JSON.stringify({ n, share: +(n / f.n).toFixed(4), front, back, kinds: [...kinds] }));
    expect(n / f.n).toBeGreaterThanOrEqual(0.02); expect(n / f.n).toBeLessThanOrEqual(0.05);
    expect(back).toBeGreaterThan(front * 2); expect(kinds.size).toBeGreaterThanOrEqual(8);
    expect(JSON.stringify(kitsOf(f))).toBe(JSON.stringify(K));
    // ほかの人口の大会でも 2〜5%
    for (const pop of [12000, 25000, 80000]) { const g = raceField(S, C, pop).f, Kg = kitsOf(g), m = Kg.filter(x => x.costume).length; expect(m / g.n).toBeGreaterThanOrEqual(0.02); expect(m / g.n).toBeLessThanOrEqual(0.05); }
    // 招待選手は仮装しない
    for (const x of K) if (x.elite) expect(x.costume).toBeNull();
  });
});

describe('v108 ペースランナーと車いすの部', () => {
  it('ペースランナーは目標の時間（3:30・4:00・4:30・5:00）ちょうどの一定の速さで走る', () => {
    const f = big(), P = pacers(f), D = CAT_DIST.full;
    expect(new Set(P.map(p => p.target / 3600))).toEqual(new Set(PACE_TARGETS));
    for (const p of P) {
      expect(evenAt(p.start, p.target, p.queue, p.start - 0.01).st).toBe(0);
      const fin = p.start + p.target / 3600; expect(evenAt(p.start, p.target, p.queue, fin + 1e-6).st).toBe(2);
      expect(Math.abs(evenAt(p.start, p.target, p.queue, fin - 1e-7).d - D)).toBeLessThan(1);
      for (const h of [0.5, 1, 2, 3]) { if (h * 3600 >= p.target) continue; const d = evenAt(p.start, p.target, p.queue, p.start + h).d; expect(Math.abs(d - D / p.target * h * 3600)).toBeLessThan(0.01); }
      // 同じ目標の人たちと同じウェーブで出る
      const near: number[] = []; for (let k = 0; k < f.n; k++) if (f.cat[k] === 0 && Math.abs(f.T[k] - p.target) <= p.target * 0.04) near.push(k);
      const ws = new Set(near.map(k => f.start[k])); expect(Math.min(...ws)).toBeLessThanOrEqual(p.start); expect(Math.max(...ws)).toBeGreaterThanOrEqual(p.start);
      expect(p.start + p.target / 3600).toBeLessThan(f.sweep[0] + CAT_TIME.full.cut / 3600); // 制限の時間より前にゴール
    }
  });
  it('車いすの部は号砲の数分前に出て、通行止めの道の上だけを走る', () => {
    const f = big(), Wh = wheelers(f, S.seed), cl = closures(C, f), cc = C.cats.find(x => x.cat === 'full')!, D = CAT_DIST.full;
    expect(Wh.length).toBeGreaterThanOrEqual(2);
    const idx = new Map<number, number>(); cl.tiles.forEach((t, i) => idx.set(t, i));
    for (const w of Wh) { expect(f.gun[0] - w.start).toBeCloseTo(5 / 60, 5);
      for (let d = 0; d <= D; d += 250) {
        const h = w.start + d / D * w.T / 3600, p = courseAt(cc, d), t = Math.floor(p[1] / TILE) * W + Math.floor(p[0] / TILE), i = idx.get(t)!;
        expect(i).toBeDefined(); expect(h).toBeGreaterThanOrEqual(cl.close[i]); expect(h).toBeLessThan(cl.open[i]); } }
  });
});

describe('v108 追いかける住民の今日の予定', () => {
  it('マラソンを走る住民のカードの予定に、家を出る・スタート・ゴールの見込み・帰宅が入る', () => {
    const { f } = raceField(S, C, popAtStart(S)); let k = -1; for (let q = 0; q < f.n; q++) if (f.person[q] >= 0) { k = q; break; }
    expect(k).toBeGreaterThanOrEqual(0); const i = f.person[k], cat = CATS[f.cat[k]];
    RACE_VIEW.on = true; RACE_VIEW.s = S; RACE_VIEW.hour = 10;
    try {
      const c = followCard(S, i, 10, true, 3, t => `t${t}`)!, txt = c.steps.map(x => x.text);
      console.log('予定', JSON.stringify(c.steps.map(x => `${x.t0.toFixed(2)} ${x.text}`)));
      const run = c.steps.find(x => x.why === 'マラソン')!; expect(run).toBeDefined(); expect(run.text).toContain(CAT_NAME[cat]);
      expect(run.t0).toBeCloseTo(f.start[k], 6); if (f.T[k] <= CAT_TIME[cat].cut) expect(run.t1).toBeCloseTo(f.start[k] + f.T[k] / 3600, 6);
      expect(txt.some(t => t.includes('会場') && t.includes('へ'))).toBe(true); expect(txt.some(t => t.includes('スタートを待つ'))).toBe(true); expect(txt.some(t => t.includes('ゴールの見込み') || t.includes('制限時間'))).toBe(true); expect(txt.some(t => t.startsWith('帰宅'))).toBe(true);
      const ri = c.steps.indexOf(run), home = c.steps.findIndex(x => x.text.startsWith('帰宅')); expect(home).toBeGreaterThan(ri);
      for (let q = 1; q < c.steps.length; q++) { expect(c.steps[q].t0).toBeCloseTo(c.steps[q - 1].t1, 6); expect(c.steps[q].t1).toBeGreaterThanOrEqual(c.steps[q].t0); }
      expect(txt.some(t => t.includes('公園'))).toBe(false); // 公園への外出は無い（マラソンの日）
      expect(c.now.text).toContain('市民マラソン');
    } finally { RACE_VIEW.on = false; RACE_VIEW.s = null; }
    // 大会を見せていないときは、ふだんの予定
    const c2 = followCard(S, i, 10, true, 3, t => `t${t}`)!; expect(c2.steps.some(x => x.why === 'マラソン')).toBe(false);
  });
});
