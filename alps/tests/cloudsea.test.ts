// 雲海とブロッケン現象の条件（cloudsea.ts、指示書 10-8）
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { newGame } from '../src/sim/game.ts';
import { brocken, cloudSea, seaChance, seaForecast, seaTop, stepSkyShow, sunrise } from '../src/sim/cloudsea.ts';
import { WEATHER, type WeatherKind } from '../src/sim/weather.ts';
import { sunPosition } from '../src/sim/season.ts';
import { emptyCareer, settleCareer } from '../src/sim/career.ts';

let t: Terrain;
beforeAll(() => { const D = new URL('../public/data/alps/', import.meta.url); t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 90000);
const plan = (f: (h: number) => WeatherKind) => f;
const game = (seed = 1) => newGame({ terrain: t, seed, season: 'autumn', startHour: 6 });
/** 時刻と天気を決めて、槍ヶ岳の山頂に立たせる */
function at(g: ReturnType<typeof game>, hours: number, kinds: (h: number) => WeatherKind, place = '槍ヶ岳') {
  g.weather.plan = Array.from({ length: 40 }, (_, i) => kinds(i * 3)); g.weather.real = undefined; g.weather.override = null;
  g.hours = hours; g.clock = hours % 24; g.day = Math.floor(hours / 24);
  g.weather.kind = kinds(hours); const { label: _l, icon: _i, ...now } = WEATHER[g.weather.kind]; g.weather.now = { ...now };
  g.sun = sunPosition(281 + g.day, g.clock); g.light = g.sun.elev > 0 ? 1 : 0;
  const p = placeByName(t, place)!; g.player.x = p.x; g.player.z = p.z; g.player.y = p.y;
  return g;
}
const afterRain = plan((h) => (h < 18 ? 'rain' : 'clear')), dry = plan(() => 'clear');

describe('雲海', () => {
  it('雨のあとに晴れた朝がいちばん出やすく、くもり続き・風の強い朝・雨の朝は出にくい', () => {
    const a = seaChance(1, 'autumn', afterRain), b = seaChance(1, 'autumn', dry), c = seaChance(1, 'autumn', () => 'cloudy');
    expect(a).toBeGreaterThan(0.6); expect(b).toBeLessThan(a); expect(c).toBeLessThan(b);
    expect(seaChance(1, 'autumn', afterRain, () => 12)).toBe(0); expect(seaChance(1, 'autumn', () => 'rain')).toBe(0);
    expect(seaChance(1, 'winter', afterRain)).toBeLessThan(a);
  });
  it('出る朝の割合は見込みどおり。高さは 1,750〜2,450 m', () => {
    let n = 0; const p = seaChance(1, 'autumn', afterRain);
    for (let i = 1; i <= 200; i++) { const g = at(game(3180), 29, afterRain); g.skySeed = i * 37; const y = seaTop(g, 1); if (y !== null) { n++; expect(y).toBeGreaterThanOrEqual(1750); expect(y).toBeLessThanOrEqual(2450); } }
    expect(Math.abs(n / 200 - p)).toBeLessThan(0.1);
  }, 60000);
  it('夜明けに濃く、昼までに上がって消える。ガスの中では見えない', () => {
    const g = at(game(), 29, afterRain); for (g.skySeed = 1; seaTop(g, 1) === null; g.skySeed++);
    const r = sunrise(282); expect(r).toBeGreaterThan(5); expect(r).toBeLessThan(6.5);
    const d = cloudSea(at(g, 24 + r, afterRain))!, m = cloudSea(at(g, 24 + r + 4, afterRain))!;
    expect(d.a).toBeGreaterThan(0.9); expect(m.a).toBeLessThan(d.a); expect(m.y).toBeGreaterThan(d.y);
    expect(cloudSea(at(g, 36.1, afterRain))).toBeNull(); expect(cloudSea(at(g, 39, afterRain))).toBeNull();
    const f = at(g, 24 + r, afterRain); f.weather.now.fog = 0.018; expect(cloudSea(f)).toBeNull();
    const said: string[] = [], q = at(g, 24 + r + 0.5, afterRain); stepSkyShow(q, (x) => said.push(x)); stepSkyShow(q, (x) => said.push(x));
    expect(said.filter((x) => x.includes('雲海'))).toHaveLength(1);
  });
  it('予報からの見込みは、予報の並びで決まる', () => {
    const g = at(game(), 12, afterRain); g.weather.forecast = Array.from({ length: 40 }, (_, i) => afterRain(i * 3));
    const a = seaForecast(g.weather, 1, 'autumn'); g.weather.forecast = g.weather.forecast.map(() => 'storm'); expect(a).toBeGreaterThan(0.6); expect(seaForecast(g.weather, 1, 'autumn')).toBe(0);
  });
});
describe('ブロッケン現象', () => {
  const gas = plan((h) => (h < 30 ? 'fog' : 'clear'));
  const best = (g: ReturnType<typeof game>) => { let m: ReturnType<typeof brocken> = null; for (let i = 0; i < 400; i += 5) { g.t = i; const b = brocken(g); if (b && b.a > (m?.a ?? 0)) m = b; } return m; };
  it('ガスの切れ目に低い太陽を背にして出る。向きは太陽の正反対', () => {
    const g = at(game(), 30.6, gas), b = best(g)!; expect(b).not.toBeNull(); expect(b.a).toBeGreaterThan(0.35);
    const el = g.sun.elev * Math.PI / 180, az = g.sun.azim * Math.PI / 180;
    expect(b.x * Math.sin(az) * Math.cos(el) + b.y * Math.sin(el) - b.z * Math.cos(az) * Math.cos(el)).toBeCloseTo(-1, 5);
    // 湧いたり切れたりする
    let off = 0; for (let i = 0; i < 400; i += 5) { g.t = i; if (!brocken(g)) off++; } expect(off).toBeGreaterThan(5);
  });
  it('太陽の高い昼・夜・からりと晴れた日・谷底では出ない', () => {
    expect(best(at(game(), 36, plan((h) => (h < 35 ? 'fog' : 'clear'))))).toBeNull(); expect(best(at(game(), 28, plan((h) => (h < 27 ? 'fog' : 'clear'))))).toBeNull();
    const d = at(game(), 31, dry); for (d.skySeed = 1; seaTop(d, 1) !== null; d.skySeed++); expect(best(d)).toBeNull();
    expect(best(at(game(), 31, gas, '上高地'))).toBeNull();
  });
  it('写真に撮って下山すると、勲章がもらえる', () => {
    const base = { courseId: null, outcome: 'full', summits: [], season: 'autumn', play: 'real', nights: [], walkHours: 1, ct: null, endClock: 16, days: 1, slips: 0, slides: 0, rockHits: 0, maxKg: 8, zoneT: 0, helmetBad: 0, zones: [], animals: [], repelled: [], disturbed: 0, greeted: 0, photos: 1, sunrise: null, charaId: 'x', hazard: 1, party: 1 } as unknown as Parameters<typeof settleCareer>[1];
    const m = settleCareer(emptyCareer(), { ...base, shots: { sea: true, brocken: true } }).medals; expect(m).toEqual(expect.arrayContaining(['unkai', 'brocken']));
    expect(settleCareer(emptyCareer(), { ...base, shots: { sea: true }, outcome: 'dead' }).medals).not.toContain('unkai');
  });
});
