// 水と行動食の「足りる？」の目安
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { COURSES, courseById, seasonPlan } from '../src/sim/mountains.ts';
import { planRoute, type Route } from '../src/sim/route.ts';
import { SEASONS } from '../src/sim/season.ts';
import { supplyNeed, recommendForRoute } from '../src/sim/supply.ts';
import { recommendPacking } from '../src/sim/gear.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => {
  const core = decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
  t = buildTerrain(core, 'summer');
});
const routeOf = (id: string): Route => planRoute(t, courseById(id)!.stops.map((n) => placeByName(t, n)!))!;

describe('水と行動食の目安', () => {
  it('各地点までのコースタイムが、出発 0 から全体の時間まで増えていく', () => {
    const r = routeOf('enzan');
    expect(r.stopH[0]).toBe(0);
    for (let i = 1; i < r.stopH.length; i++) expect(r.stopH[i]).toBeGreaterThanOrEqual(r.stopH[i - 1]);
    expect(r.stopH[r.stopH.length - 1]).toBeCloseTo(r.hours, 5);
  });

  it('燕岳（夏）：水を足せない最長は登山口 → 合戦小屋（1 m 標高で約 3.4 時間）。目安は 1.5 L・行動食 4 個', () => {
    const n = supplyNeed(routeOf('enzan'), SEASONS.summer, courseById('enzan')!.nights);
    expect(n.legFrom).toContain('中房温泉');
    expect(n.legTo).toBe('合戦小屋');
    expect(n.refill).toEqual(expect.arrayContaining(['合戦小屋', '燕山荘']));
    expect(n.legH).toBeGreaterThan(3.3);
    expect(n.legH).toBeLessThan(3.6);
    expect(n.waterL).toBe(1.5);
    expect(n.snack).toBe(4);
  });

  it('短いコースは少なめ、補給のない長い区間は多め（上限 4 L）', () => {
    const short = supplyNeed(routeOf('maruyama'), SEASONS.summer, 0);
    expect(short.waterL).toBe(1);
    const jd = supplyNeed(routeOf('jandarm'), SEASONS.summer, 1);
    expect(jd.legH).toBeGreaterThan(5);
    expect(jd.waterL).toBeGreaterThanOrEqual(2.5);
    for (const c of COURSES) {
      const r = routeOf(c.id);
      for (const se of Object.values(SEASONS)) {
        const n = supplyNeed(r, se, c.nights);
        expect(n.waterL).toBeGreaterThanOrEqual(1);
        expect(n.waterL).toBeLessThanOrEqual(4);
        expect(n.waterL * 2).toBe(Math.round(n.waterL * 2));
        expect(n.snack).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('小屋が閉まっている時期は、水を足せない区間が長くなる（営業期間 hutopen.ts）', () => {
    const su = supplyNeed(routeOf('nishikama'), SEASONS.summer, 2);
    const wi = supplyNeed(routeOf('nishikama'), SEASONS.winter, 2);
    expect(wi.legH).toBeGreaterThan(su.legH);
    // 残雪のころは双六小屋も閉まっている。秋（紅葉のころ）は開いていて、夏と同じ
    expect(supplyNeed(routeOf('nishikama'), SEASONS.spring, 2).legH).toBeGreaterThan(su.legH);
    expect(supplyNeed(routeOf('nishikama'), SEASONS.autumn, 2).legH).toBe(su.legH);
  });

  it('冬はバーナーで雪を溶かせるので、長い区間でも持つのは 3 時間分まで', () => {
    const n = supplyNeed(routeOf('karasawa'), SEASONS.winter, 2, true);
    expect(n.melt).toBe(true);
    expect(n.waterL).toBeLessThanOrEqual(1.5);
    const dry = supplyNeed(routeOf('karasawa'), SEASONS.winter, 2, false);
    expect(dry.waterL).toBeGreaterThan(n.waterL);
  });

  it('おまかせは、季節のおすすめに目安の水と行動食を入れる。道がなければ元のおすすめ', () => {
    const r = recommendForRoute(routeOf('enzan'), SEASONS.summer, 'day', 0);
    expect(r.packing.water).toBe(r.need!.waterL);
    expect(r.packing.snack).toBe(r.need!.snack);
    expect(r.packing.rain).toBe(1);
    const none = recommendForRoute(null, SEASONS.summer, 'day', 0);
    expect(none.packing).toEqual(recommendPacking('summer', 'day', 0).packing);
  });
});

describe('冬の行程と持ち物', () => {
  it('すべてのコースに冬の行程があり、明るくなってから出て、泊数は夏以上', () => {
    for (const c of COURSES) {
      const w = seasonPlan(c, 'winter');
      expect(c.winter, c.id).toBeTruthy();
      expect(w.start, c.id).toBeGreaterThanOrEqual(7);
      expect(w.nights, c.id).toBeGreaterThanOrEqual(c.nights);
      expect(w.turnBack, c.id).toBeLessThan(15);
      expect(seasonPlan(c, 'summer').nights).toBe(c.nights);
    }
  });

  it('冬の槍沢：小屋が休みなので、おまかせに冬用の寝袋・テント・自炊の食事が入る', () => {
    const w = seasonPlan(courseById('yarisawa')!, 'winter');
    const r = recommendForRoute(routeOf('yarisawa'), SEASONS.winter, 'hut', w.nights);
    expect(r.need?.closed?.length).toBeGreaterThan(0);
    expect(r.packing.sleepingWinter).toBe(1);
    expect(r.packing.tentWinter).toBe(1);
    expect(r.packing.gasCold).toBeGreaterThanOrEqual(1);
    expect(r.packing.stove).toBe(1);
    expect(r.packing.meal).toBeGreaterThanOrEqual(w.nights * 2 + 1);
  });

  it('夏の小屋泊は、小屋が開いているので寝袋もテントも足さない', () => {
    const r = recommendForRoute(routeOf('yarisawa'), SEASONS.summer, 'hut', 2);
    expect(r.need?.closed).toBeUndefined();
    expect(r.packing.tent ?? 0).toBe(0);
    expect(r.packing.sleeping ?? 0).toBe(0);
  });
});
