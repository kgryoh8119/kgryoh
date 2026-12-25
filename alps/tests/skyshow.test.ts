// 空の細かい現象の条件（虹・笠雲・川霧・かすみ・ダイヤモンド富士）
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { capCloud, diamondDay, hazeSeason, mistBorn, mistWater, rainbow, riverMist } from '../src/sim/skyshow.ts';
import { dayOfYear, SEASONS, sunPosition, withDate } from '../src/sim/season.ts';
import { sunSeen } from '../src/sim/shade.ts';
import { rideHours } from '../src/sim/rides.ts';
import { WEATHER, type Weather, type WeatherKind } from '../src/sim/weather.ts';

const core = (id: string) => decodeCore(JSON.parse(readFileSync(`public/data/${id}/core.json`, 'utf8')), new Uint8Array(readFileSync(`public/data/${id}/core.bin.gz`)));
const wx = (plan: WeatherKind[]): Weather => ({ kind: plan[0], now: { ...WEATHER[plan[0]] }, plan, forecast: plan, override: null, cold: null });
const D = (m: number, d: number) => dayOfYear(m, d);

describe('虹', () => {
  const now = (o: object) => ({ now: { ...WEATHER.clear, ...o } });
  it('雨が弱まって雲が切れ、太陽が 42° より低いときだけ出る', () => {
    expect(rainbow(now({ rain: 0.16, cloud: 0.3 }), 20)).toBeGreaterThan(0.8);
    expect(rainbow(now({ rain: 0.16, cloud: 0.3 }), 43)).toBe(0);
    expect(rainbow(now({ rain: 0.16, cloud: 0.3 }), -2)).toBe(0);
    expect(rainbow(now({}), 20)).toBe(0);
    expect(rainbow({ now: WEATHER.rain }, 20)).toBe(0);
    expect(rainbow(now({ rain: 0.16, cloud: 0.95 }), 20)).toBe(0);
  });
});
describe('かすみ', () => {
  it('冬は澄み、春と夏はかすむ。雨や霧には掛けない', () => {
    expect(hazeSeason(D(1, 15))).toBeCloseTo(0.6, 1);
    expect(hazeSeason(D(4, 15))).toBeCloseTo(1.3, 1);
    expect(hazeSeason(D(8, 1))).toBeCloseTo(1.4, 1);
    expect(hazeSeason(D(10, 15))).toBeCloseTo(1, 1);
    expect(hazeSeason(D(1, 15), WEATHER.rain.fog)).toBe(1);
  });
});
describe('笠雲', () => {
  it('風と雨の前の日の、晴れかくもりの空に出る', () => {
    const at = (plan: WeatherKind[]) => { let n = 0; for (let k = 0; k < 200; k++) n += capCloud({ weather: wx(plan), hours: 1, skySeed: k * 1.7 }) > 0.5 ? 1 : 0; return n / 200; };
    const fine: WeatherKind[] = Array(16).fill('clear'), next = fine.map((k, i) => (i >= 4 ? 'storm' : k)) as WeatherKind[], rain = fine.map((k, i) => (i >= 4 ? 'rain' : k)) as WeatherKind[];
    expect(at(fine)).toBe(0);
    expect(at(next)).toBeGreaterThan(0.95);
    expect(at(rain)).toBeGreaterThan(0.35); expect(at(rain)).toBeLessThan(0.65);
    expect(at(next.map(() => 'storm'))).toBe(0);
  });
});
describe('川霧', () => {
  let t: Terrain;
  beforeAll(() => { t = buildTerrain(core('alps'), 'summer'); }, 100000);
  it('4〜11 月の、晴れて風の弱い朝だけ', () => {
    const c = { now: WEATHER.clear };
    expect(mistBorn(D(8, 5), 1490, c)).toBeGreaterThan(0.9);
    expect(mistBorn(D(10, 25), 1490, c)).toBeGreaterThan(0.8);
    expect(mistBorn(D(1, 20), 1490, c)).toBe(0);
    expect(mistBorn(D(5, 20), 1490, c)).toBe(0);
    expect(mistBorn(D(8, 5), 1490, { now: WEATHER.rain })).toBe(0);
    expect(mistBorn(D(8, 5), 1490, { now: { ...WEATHER.clear, wind: 6 } })).toBe(0);
  });
  it('大正池と梓川の上に立ち、日が当たって 30 分で消える', () => {
    expect(mistWater(5020, 21700)).toBe(2);
    const v = placeByName(t, '槍ヶ岳')!; expect(mistWater(v.x, v.z)).toBe(0);
    const at = (clock: number) => riverMist({ terrain: t, weather: wx(['clear']), season: withDate(SEASONS.summer, { month: 8, day: 5 }), day: 0, clock, skySeed: 1, sandbox: true } as never, 5020, 21700, 1489);
    expect(at(4.5)).toBeGreaterThan(0.9);
    expect(at(10.6)).toBe(0);
    // 消え始めてから消えきるまで、45 分以内
    let a = 0, b = 0;
    for (let h = 4.5; h < 10; h += 0.05) { const q = at(h); if (!a && q < 0.9) a = h; if (!b && q < 0.05) b = h; }
    expect(a).toBeGreaterThan(5); expect(b - a).toBeLessThan(0.75);
  });
});
describe('ダイヤモンド富士', () => {
  it('高尾山から見て、冬至のころの 16:15 ごろに富士山の頂上へ沈む', () => {
    // 高尾山の山頂から見た富士山の頂上：方位 237.9°、高さ 3.07°（地球の丸みと屈折を入れた値）
    for (const d of [20, 22, 24]) {
      const q = sunPosition(D(12, d), 16.22, { lat: 35.625, lon: 139.244 });
      expect(Math.abs(q.azim - 237.9)).toBeLessThan(1);
      expect(Math.abs(sunSeen(q.elev) - 3.07)).toBeLessThan(0.7);
      expect(diamondDay('takao', D(12, d))).toBe(true);
    }
    expect(diamondDay('takao', D(12, 26))).toBe(false);
    expect(diamondDay('tanzawa', D(12, 22))).toBe(false);
    expect(rideHours('takao', 'cable', 12, 22, false)).toEqual([8, 18]);
    expect(rideHours('takao', 'cable', 12, 26, false)).toEqual([8, 17.25]);
  });
});
