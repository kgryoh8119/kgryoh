import { describe, expect, it } from 'vitest';
import results from '../shonan/data/results2025.json';
import { buildRace, runnerAt, Ev, Kind, finishClock, LIMIT, GUN, START_CLOSE, clockAtD, sweepTimeAt, type Results } from '../shonan/src/race';

const course = { L: 42195, turns: [18850, 39950], L10: 10000, turns10: [4900] };
const race = buildRace(results as unknown as Results, course);
const full = race.runners.filter((r) => r.ev === Ev.Full);

describe('湘南国際マラソン 2025 の再現モデル', () => {
  it('人数は公式の出走数・完走数と同じ', () => {
    expect(full.length).toBe(17343);
    expect(race.stats.finish).toBe(16142);
    expect(race.stats.dnf).toBe(1201);
    expect(race.runners.filter((r) => r.ev === Ev.Ten).length).toBe(4433);
  });

  it('完走者のネットタイムは記録どおりで、15:30 までにゴールし、スタート閉鎖（9:30）前にスタートしている', () => {
    const fin = full.filter((r) => r.stopD === Infinity);
    const nets = fin.map((r) => Math.round(r.net)).sort((a, b) => a - b);
    const rec = (results as any).net.slice().sort((a: number, b: number) => a - b);
    expect(nets).toEqual(rec);
    for (const r of fin) {
      expect(r.cross).toBeGreaterThanOrEqual(GUN);
      expect(r.cross).toBeLessThanOrEqual(START_CLOSE);
      expect(finishClock(r)).toBeLessThanOrEqual(LIMIT);
      expect(runnerAt(race, r, finishClock(r) + 1).state).toBe(2);
    }
  });

  it('完走者はどの関門も閉鎖前に通り、収容バスに抜かれない', () => {
    for (const r of full.filter((x) => x.stopD === Infinity)) {
      const p = race.profiles[r.prof];
      for (const g of race.gates) expect(clockAtD(r, p, g.d)).toBeLessThanOrEqual(g.close + 1e-6);
      for (let d = 1000; d < race.L; d += 1000) expect(clockAtD(r, p, d)).toBeLessThanOrEqual(sweepTimeAt(race.sweep, d) + 60);
    }
  });

  it('途中棄権の人は止まった所から先へ進まない', () => {
    for (const r of full.filter((x) => x.stopD !== Infinity)) {
      expect(runnerAt(race, r, LIMIT + 3600).state).toBe(3);
      expect(runnerAt(race, r, r.stopT - 1).d).toBeLessThanOrEqual(r.stopD + 1e-6);
    }
  });

  it('列の並び順とスタートラインを越える順が同じ（列の後ろからラインへ飛ぶ人がいない）', () => {
    for (const ev of [Ev.Full, Ev.Ten]) {
      const rs = race.runners.filter((r) => r.ev === ev).sort((a, b) => a.seedRank - b.seedRank);
      for (let i = 1; i < rs.length; i++) expect(rs[i].cross).toBeGreaterThanOrEqual(rs[i - 1].cross);
    }
  });
  it('時刻とともに距離は減らない', () => {
    for (const r of full.slice(0, 400)) {
      let last = -1;
      for (let t = GUN; t < LIMIT; t += 120) { const s = runnerAt(race, r, t); expect(s.d).toBeGreaterThanOrEqual(last - 1e-6); last = s.d; }
    }
  });

  it('給水・給食・トイレ・歩きの予定があり、止まっている間は進まず、ネットタイムは変わらない', () => {
    const fin = full.filter((r) => r.stopD === Infinity);
    const withEv = fin.filter((r) => r.evD.length > 0);
    expect(withEv.length).toBeGreaterThan(fin.length * 0.8);
    const kinds = new Set(withEv.flatMap((r) => r.evKind));
    for (const k of [Kind.Water, Kind.Food, Kind.Toilet, Kind.Walk]) expect(kinds.has(k)).toBe(true);
    for (const r of withEv.slice(0, 3000)) {
      expect(r.netRun).toBeLessThan(r.net);
      expect(runnerAt(race, r, r.cross + r.net - 0.5).state).toBe(1);
      expect(runnerAt(race, r, r.cross + r.net + 0.5).state).toBe(2);
      for (let i = 0; i < r.evD.length; i++) {
        if (r.evRate[i] !== 0) continue;
        const t0 = r.cross + r.evR[i] + 0.2, t1 = r.cross + r.evR[i] + r.evDur[i] - 0.2;
        const a = runnerAt(race, r, t0).d, b = runnerAt(race, r, t1).d;
        expect(Math.abs(a - b)).toBeLessThan(0.01);
        expect(runnerAt(race, r, t0).kind).toBe(r.evKind[i]);
      }
    }
  });
});
