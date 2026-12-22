import { expect, test } from 'vitest';
import { FC_HOURS, forecastOf, planForecast } from '../src/sim/forecast.ts';
import { makeWeather, type WeatherKind } from '../src/sim/weather.ts';
import { emptyCareer, waitOut, medalDef } from '../src/sim/career.ts';
import { FAR_PEAKS } from '../src/sim/farpeaks.ts';

const base = { season: 'summer' as const, startHour: 5, doy: 217, alt: 3180, days: 2 };

test('計画で見る予報は、出発してからの天気の予定と 7 割より多く当たる', () => {
  let hit = 0, n = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const w = makeWeather('summer', seed, undefined, 5);
    for (const d of planForecast({ ...base, seed })) for (const q of d.slots) { n++; if (w.plan[(d.day - 1) * 8 + q.h / 3] === q.kind) hit++; }
  }
  expect(hit / n).toBeGreaterThan(0.7);
  expect(hit / n).toBeLessThan(0.98);
});

test('荒れる・午前の雷は「荒れる」、午後の雷は「注意」、快晴は「おだやか」', () => {
  const w = makeWeather('summer', 1);
  const of = (f: (h: number) => WeatherKind) => forecastOf({ ...w, cold: null, forecast: w.forecast.map((_, i) => f((i % 8) * 3)) }, 217, 3180, 1, 5)[0];
  expect(of(() => 'clear').level).toBe(0);
  expect(of(() => 'storm').level).toBe(2);
  expect(of((h) => (h === 15 ? 'thunder' : 'clear')).level).toBe(1);
  expect(of((h) => (h === 9 ? 'thunder' : 'clear')).level).toBe(2);
  const d = of(() => 'clear');
  expect(d.slots.map((q) => q.h)).toEqual(FC_HOURS);
  for (const q of d.slots) { expect(q.temp).toBeGreaterThan(0); expect(q.temp).toBeLessThan(20); expect(q.feel).toBeLessThanOrEqual(q.temp); }
});

test('荒れる予報で見送ると、初めてなら「撤退の勇気」。2 回目からは回数だけ', () => {
  const cr = emptyCareer();
  expect(waitOut(cr)).toBe(true);
  expect(cr.xp).toBe(medalDef('retreat').xp);
  expect(waitOut(cr)).toBe(false);
  expect(cr.waited).toBe(2);
  expect(cr.xp).toBe(medalDef('retreat').xp);
});

test('遠くの山の名前は重ならない', () => { expect(new Set(FAR_PEAKS.map((p) => p[0])).size).toBe(FAR_PEAKS.length); });

test('冬型が来る日は、出発前の予報に「荒れる」と出る（予報が外れる分を除いて 9 割より多く）', () => {
  let n = 0, warned = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const w = makeWeather('winter', seed, undefined, 6);
    if (w.cold?.kind !== 'winter') continue;
    const day = Math.floor(w.cold.from / 24) + 1;
    if (day > 3) continue;
    n++;
    const days = planForecast({ season: 'winter', seed, startHour: 6, doy: 364, alt: 3000, days: 3 });
    if (days.some((d) => d.day >= day && d.day <= day + 1 && d.level === 2)) warned++;
  }
  expect(n).toBeGreaterThan(40);
  expect(warned / n).toBeGreaterThan(0.9);
});
