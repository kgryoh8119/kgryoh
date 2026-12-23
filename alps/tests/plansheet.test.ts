// 予習のまとめ（10-5）：区間の合計・泊まる所・危ない所・水が、計画のルートと合うこと
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { COURSES } from '../src/sim/mountains.ts';
import { hazardText, planSheet } from '../src/sim/plansheet.ts';
import { planRoute } from '../src/sim/route.ts';
import { suggestHuts } from '../src/sim/safety.ts';
import { buildTerrain, placeByName } from '../src/sim/terrain.ts';

const D = new URL('../public/data/alps/', import.meta.url);
const t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const sheet = (id: string) => {
  const c = COURSES.find((q) => q.id === id)!, r = planRoute(t, c.stops.map((n) => placeByName(t, n)!))!, huts = suggestHuts(t, r, t.season, 6, c.nights, c.plan);
  return { c, r, huts, d: planSheet(t, r, { startHour: 6, huts, nights: c.nights }) };
};

describe('予習のまとめ', () => {
  it('どのコースも、区間の距離と時間の合計がルートと同じで、着く時刻は進む順', () => {
    for (const c of COURSES) {
      const { r, d, huts } = sheet(c.id), sum = (f: (q: (typeof d.legs)[0]) => number) => d.legs.reduce((a, q) => a + f(q), 0);
      expect(sum((q) => q.km), c.id).toBeCloseTo(r.length / 1000, 1);
      expect(sum((q) => q.h), c.id).toBeCloseTo(r.hours, 2);
      expect(sum((q) => q.up), c.id).toBeCloseTo(r.up, -1);
      d.legs.forEach((q, i) => i && expect(q.eta, c.id).toBeGreaterThan(d.legs[i - 1].eta));
      expect(d.legs.filter((q) => q.night).length, `${c.id} ${huts}`).toBe(huts.length);
      expect(d.hazards.length).toBeLessThanOrEqual(9);
    }
  });
  it('大キレットには長谷川ピークの前後の岩場と、下りる道のない区間が出る。燕岳は燕山荘の手前の短い鎖 1 か所だけ', () => {
    const k = sheet('kiretto').d;
    expect(k.hazards.some((q) => q.kinds.includes('ladder') && q.kinds.includes('chain') && q.len > 100)).toBe(true);
    expect(k.gaps.map((q) => q.name)).toContain('南岳小屋〜北穂高小屋');
    expect(hazardText(k.hazards[0])).toMatch(/約 \d+ m$/);
    // 燕山荘の手前の鎖（公開の記録 3 件：北アルプスの台帳の ez_chain）
    const ez = sheet('enzan').d.hazards;
    expect(ez.map((q) => q.kinds)).toEqual([['chain']]);
    expect(hazardText(ez[0])).toMatch(/約 [1-4]?\d m$/);
    expect(sheet('enzan').d.water.map((q) => q.name)).toEqual(['合戦小屋', '燕山荘']);
  });
});
