import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { planRoute } from '../src/sim/route.ts';
import { snowRatio, snowRoute } from '../src/sim/stdtime.ts';
import { buildTerrain, cloneTerrain, applySeason, placeByName, snowGuess } from '../src/sim/terrain.ts';
import { COURSES } from '../src/sim/mountains.ts';
import { seasonOf } from '../src/sim/regions.ts';
import { newGame } from '../src/sim/game.ts';
import { legsOf } from '../src/sim/trip.ts';

const D = new URL('../public/data/alps/', import.meta.url);
const t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const se = (id: 'spring' | 'summer' | 'autumn' | 'winter') => seasonOf(t.region, id);
const routes = COURSES.map((c) => ({ id: c.id, r: planRoute(t, c.stops.map((n) => placeByName(t, n)!))! }));

describe('雪で延びる区間の時間', () => {
  it('冬はどのコースも 1.3〜2.1 倍、残雪期はそれより小さい。夏・秋は変わらない', () => {
    for (const { id, r } of routes) {
      const w = snowRoute(t, r, se('winter')), s = snowRoute(t, r, se('spring'));
      expect(snowRatio(w), id).toBeGreaterThan(1.3);
      expect(snowRatio(w), id).toBeLessThan(2.1);
      expect(snowRatio(s), id).toBeGreaterThanOrEqual(1);
      expect(snowRatio(s), id).toBeLessThan(1.5);
      expect(w.stopH[w.stopH.length - 1]).toBeCloseTo(w.hours, 6);
      for (let i = 1; i < w.stopH.length; i++) expect(w.stopH[i] - w.stopH[i - 1]).toBeGreaterThanOrEqual(r.stopH[i] - r.stopH[i - 1] - 1e-9);
      expect(snowRoute(t, r, se('summer'))).toBe(r);
      expect(snowRoute(t, r, se('autumn'))).toBe(r);
      expect(snowRoute(t, w, se('winter')), '2 度かけない').toBe(w);
    }
  });
  it('計画の見込みの雪は、歩く画面の雪と同じ深さ', () => {
    const w = cloneTerrain(t);
    applySeason(w, 'winter');
    let n = 0;
    for (const p of routes[3].r.pts) {
      const ix = Math.round(p.x / t.cell), iz = Math.round(p.z / t.cell);
      if (ix < 2 || iz < 2 || ix > t.nx - 3 || iz > t.nz - 3) continue;
      expect(snowGuess(t, se('winter'), p.x, p.z)).toBeCloseTo(w.snow[iz * t.nx + ix], 5);
      n++;
    }
    expect(n).toBeGreaterThan(100);
  });
  it('冬に歩き始めると予定は雪の時間、下山後の「コースタイムの何倍」は雪のない時間と比べる', () => {
    const s = newGame({ terrain: cloneTerrain(t), quiet: true, weather: 'clear', season: 'winter', stops: COURSES[0].stops, startHour: 7 });
    const r = s.route!;
    expect(r.dryH).toBeTruthy();
    s.trip.plan = r; s.trip.at = r.stops.map((_, i) => ({ h: 7 + r.stopH[i], walk: r.stopH[i] * 3600 }));
    for (const [i, l] of legsOf(s.trip).entries()) { expect(l.std).toBeCloseTo(r.dryH![i + 1] - r.dryH![i], 6); expect(l.ratio).toBeGreaterThan(1.2); }
  });
});
