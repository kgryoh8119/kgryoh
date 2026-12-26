// 季節で変わる天気・気温・小鳥の数字
import { describe, expect, it } from 'vitest';
import { makeWeather, stepWeather } from '../src/sim/weather.ts';
import { REGIONS } from '../src/sim/regions.ts';
import { baseTemp, dayOfYear, dayRange } from '../src/sim/season.ts';
import { birdRhythm } from '../src/sim/chorus.ts';

describe('季節の天気・気温・小鳥', () => {
  it('夏の雷の日は、北アルプス 20%・富士山 16%・ほか 10〜11% の記録に近い', () => {
    const want: Record<string, number> = { alps: 0.2, fuji: 0.16, tanigawa: 0.1, takao: 0.11, tanzawa: 0.11, /* 記録がないので、北アルプスと同じ（推定） */ kisokoma: 0.2, akadake: 0.2 };
    for (const g of REGIONS) {
      let days = 0, n = 0;
      for (let i = 0; i < 800; i++) { const p = makeWeather('summer', i, undefined, 0, g.climate).plan; for (let d = 0; d < 6; d++) { days++; if (p.slice(d * 8, d * 8 + 8).includes('thunder')) n++; } }
      expect(Math.abs(n / days - want[g.id]), g.id).toBeLessThan(0.03);
    }
  });
  it('夏の霧は朝より昼に多く、昼にわいたガスは稜線の下ではくもり', () => {
    const at = [0, 0]; let seen = 0;
    for (let i = 0; i < 800; i++) {
      const w = makeWeather('summer', i);
      w.plan.forEach((k, b) => { if (k === 'fog' && b % 8 === 2) at[0]++; if (k === 'fog' && b % 8 === 4) at[1]++; });
      const b = w.gas?.[0];
      if (b === undefined) continue;
      seen++;
      stepWeather(w, b * 3 + 1, 1200, true); expect(w.kind).toBe('cloudy');
      stepWeather(w, b * 3 + 1, 1200); expect(w.kind).toBe('fog');
    }
    expect(at[1]).toBeGreaterThan(at[0] * 2); expect(seen).toBeGreaterThan(50);
  });
  it('気温：夏の富士山頂は朝 5℃ 前後、上高地は昼 25℃ ほど。年のさかいで飛ばず、高い所ほど一日の差が小さい', () => {
    expect(baseTemp(dayOfYear(8, 5), 4, 3700)).toBeGreaterThan(4); expect(baseTemp(dayOfYear(8, 5), 4, 3700)).toBeLessThan(8);
    expect(Math.abs(baseTemp(dayOfYear(8, 5), 14, 1505) - 25)).toBeLessThan(1.5);
    expect(Math.abs(baseTemp(365, 12, 2000) - baseTemp(1, 12, 2000))).toBeLessThan(0.2);
    expect([500, 1600, 2500, 3000, 3776].map((y) => +dayRange(y).toFixed(1))).toEqual([4.5, 4.5, 3.2, 2.6, 2.6]);
  });
  it('小鳥は 4〜7 月の朝によく鳴き、冬の雪の森では短い声がときどき', () => {
    const q = (m: number, h: number, snow = 0, fog = 0) => birdRhythm(m, h, snow, fog);
    expect(q(5, 6).every).toBeLessThan(q(5, 12).every); expect(q(5, 12)).toEqual({ every: 1, chip: false });
    expect(q(8, 12).every).toBe(3); expect(q(12, 12, 0.6)).toEqual({ every: 16, chip: true });
    expect(q(6, 12, 0, 0.018).every).toBe(2);
  });
});
