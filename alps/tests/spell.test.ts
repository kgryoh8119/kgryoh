// 季節の天気の型（14-3）と、エビの尻尾（14-2）
import { describe, expect, it } from 'vitest';
import { makeWeather, plannedKind, stepWeather, type WeatherKind } from '../src/sim/weather.ts';
import { rimeGrow, tripEvent } from '../src/sim/spell.ts';
import type { SeasonId } from '../src/sim/season.ts';

const N = 400;
const share = (season: SeasonId, ok: (k: WeatherKind, hour: number) => boolean) => {
  let a = 0, n = 0;
  for (let i = 0; i < N; i++) makeWeather(season, i).plan.forEach((k, b) => { n++; if (ok(k, (b % 8) * 3)) a++; });
  return a / n;
};
const wet = (k: WeatherKind) => k === 'rain' || k === 'storm' || k === 'thunder';

describe('季節の天気の型', () => {
  it('梅雨は夏より雨が多く、夏の雷は 15〜18 時がいちばん多い', () => {
    expect(share('rainy', wet)).toBeGreaterThan(share('summer', wet) * 1.4);
    const at = (h: number) => share('summer', (k, x) => k === 'thunder' && x === h);
    for (const h of [0, 3, 6, 9, 12, 18, 21]) expect(at(15)).toBeGreaterThan(at(h));
  });
  it('寒冷前線のあとは冷え、秋の高い山では雪になる', () => {
    let fronts = 0;
    for (let i = 0; i < N; i++) {
      const w = makeWeather('autumn', i), c = w.cold;
      if (!c) continue;
      fronts++;
      expect(w.plan.slice(c.from / 3, c.from / 3 + 3)).toContain('snow');
      stepWeather(w, c.from + 1, 1200);
      const cold = w.now.temp, k = plannedKind(w, c.from + 1);
      const w2 = makeWeather('autumn', i); w2.cold = null; stepWeather(w2, c.from + 1, 1200);
      expect(w2.kind).toBe(k);
      expect(cold).toBeCloseTo(w2.now.temp + c.dT, 5);
    }
    expect(fronts / N).toBeGreaterThan(0.2);
    expect(fronts / N).toBeLessThan(0.4);
  });
  it('エビの尻尾は −10〜−15℃・霧・強い風で伸び、暖かいと落ちる', () => {
    const best = rimeGrow(-12, 0.02, 20);
    expect(best).toBeGreaterThan(0.1);
    expect(rimeGrow(-2, 0.02, 20)).toBeLessThan(best / 5);
    expect(rimeGrow(-12, 0.00001, 20)).toBeLessThan(0.01);
    expect(rimeGrow(-12, 0.02, 2)).toBeLessThan(0.01);
    expect(rimeGrow(3, 0.02, 20)).toBeLessThan(0);
  });
  it('台風・大雨のあとは、はじめの 3 回と冬には起こらず、同じ計画のあいだは変わらない', () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    let n = 0;
    for (let i = 0; i < 300; i++) {
      const e = tripEvent(i, 'autumn', 'alps', ids);
      expect(tripEvent(i, 'autumn', 'alps', ids)).toEqual(e);
      if (i < 3) expect(e).toBeNull();
      if (e) { n++; expect(ids).toContain(e.closed); }
      expect(tripEvent(i, 'winter', 'alps', ids)).toBeNull();
    }
    expect(n).toBeGreaterThan(40); expect(n).toBeLessThan(120);
  });
});
