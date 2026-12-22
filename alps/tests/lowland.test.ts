// 丹沢のヤマビル（16-4）と、自然の落石の季節差（14-4）
import { describe, it, expect } from 'vitest';
import { leechRate, removeLeech } from '../src/sim/leech.ts';
import { fallRate } from '../src/sim/rockfall.ts';
import { recommendForRoute } from '../src/sim/supply.ts';
import { SEASONS } from '../src/sim/season.ts';
import { ITEMS } from '../src/sim/gear.ts';
import type { GameState } from '../src/sim/state.ts';

const base = { region: 'tanzawa', month: 8, forest: true, y: 700, rain: 0, soak: 0, repellent: false };
describe('ヤマビル', () => {
  it('丹沢の森だけ。6〜9 月と雨のあとに多く、忌避剤で減る。冬と森の外には出ない', () => {
    const r = leechRate(base);
    expect(r).toBeGreaterThan(0);
    expect(leechRate({ ...base, soak: 0.8 })).toBeGreaterThan(r * 2);
    expect(leechRate({ ...base, month: 10 })).toBeLessThan(r);
    expect(leechRate({ ...base, repellent: true })).toBeLessThan(r * 0.3);
    for (const o of [{ region: 'alps' }, { month: 1 }, { forest: false }, { y: 1450 }]) expect(leechRate({ ...base, ...o })).toBe(0);
  });
  it('気づいてから取り除ける', () => {
    const s = { log: [], events: [], hours: 0, leech: { on: 1, t: 400, told: true, n: 1 }, gear: { n: { leechspray: 0 } }, player: { mental: 60 } } as unknown as GameState;
    removeLeech(s);
    expect(s.leech.on).toBe(0);
  });
  it('おまかせの持ち物は、丹沢の春〜秋だけ忌避剤を入れる', () => {
    expect(ITEMS.some((i) => i.id === 'leechspray')).toBe(true);
    const route = { stops: [], stopH: [], hours: 5 } as never;
    expect(recommendForRoute(route, SEASONS.summer, 'day', 0, 'tanzawa').packing.leechspray).toBe(1);
    expect(recommendForRoute(route, SEASONS.winter, 'day', 0, 'tanzawa').packing.leechspray).toBeUndefined();
    expect(recommendForRoute(route, SEASONS.summer, 'day', 0).packing.leechspray).toBeUndefined();
  });
});

describe('自然の落石', () => {
  it('岩場だけ。残雪期・0℃前後・雨のあとに増える', () => {
    const o = { level: 2, season: 'summer', airC: 12, soak: 0 }, r = fallRate(o);
    expect(fallRate({ ...o, level: 0 })).toBe(0);
    expect(fallRate({ ...o, season: 'spring' })).toBeGreaterThan(r * 2);
    expect(fallRate({ ...o, airC: 1 })).toBeGreaterThan(r);
    expect(fallRate({ ...o, soak: 1 })).toBeCloseTo(r * 3);
    expect(r).toBeLessThan(0.1);
  });
});
