// テント泊とバーナー：ガスの減り方、張る時間、強い風でのポール、テントの中の火
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step, NO_INPUT, type NewGameOptions } from '../src/sim/game.ts';
import { makeLoadout, packingLiters, recommendPacking, type Packing } from '../src/sim/gear.ts';
import { BOIL_G, TENTS, blockWall, burn, burnMul, gasPlan, meltSnow, pitchMin, poleBreak, tentOf } from '../src/sim/camp.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let base: Terrain;
beforeAll(() => {
  base = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
});
const tent = (id: string) => TENTS.find((t) => t.id === id)!;

describe('ガス', () => {
  it('寒いほど・風が強いほど多く使い、寒冷地用と風よけで減る', () => {
    expect(burnMul(10, 0, false, false)).toBe(1);
    expect(burnMul(-10, 0, false, false)).toBeGreaterThan(burnMul(-10, 0, false, true));
    expect(burnMul(10, 6, false, false)).toBeGreaterThan(burnMul(10, 6, true, false) * 1.2);
  });
  it('雪を溶かして水を作ると、お湯を沸かすよりずっと多く使う。足りなければ途中まで', () => {
    const l = makeLoadout({ water: 2, stove: 1, gasCold: 1 });
    l.n.water = 0;
    const g0 = l.gasLeft;
    expect(meltSnow(l, -5, 0)).toBeCloseTo(2);
    expect(g0 - l.gasLeft).toBeGreaterThan(BOIL_G * 3);
    const few = makeLoadout({ water: 3, stove: 1, gasS: 1 });
    few.n.water = 0; few.gasLeft = 30;
    const got = meltSnow(few, -10, 0);
    expect(got).toBeGreaterThan(0); expect(got).toBeLessThan(2);
    expect(few.gasLeft).toBeGreaterThanOrEqual(0);
  });
  it('缶の数だけ使え、寒い日は寒冷地用から減る。残りは負にならない', () => {
    const l = makeLoadout({ stove: 1, gasS: 1, gasCold: 1 });
    expect(l.gasLeft).toBe(340); expect(l.gasCold).toBe(230);
    burn(l, 10, -5, 0);
    expect(l.gasCold).toBeLessThan(230); expect(l.gasLeft - l.gasCold).toBeCloseTo(110);
    let n = 0; while (burn(l, 9, 0, 3) && n < 500) n++;
    expect(n).toBeGreaterThan(15); expect(l.gasLeft).toBeGreaterThanOrEqual(0); expect(l.gasCold).toBeLessThanOrEqual(l.gasLeft + 1e-9);
    expect(makeLoadout({ stove: 1 }).gasLeft).toBe(110);
  });
  it('おすすめ：冬は寒冷地用と冬用テント。60〜80 L のザックに入る', () => {
    expect(gasPlan('winter', 2, true).gasCold).toBeGreaterThanOrEqual(1);
    const w = recommendPacking('winter', 'tent', 3);
    expect(w.packing.tentWinter).toBe(1); expect(w.packing.tent ?? 0).toBe(0);
    for (const s of ['summer', 'spring', 'winter'] as const) for (const n of [1, 3, 6]) {
      const r = recommendPacking(s, 'tent', n);
      expect(packingLiters(r.packing), `${s} ${n}`).toBeLessThanOrEqual(r.pack);
    }
  });
});

describe('テント', () => {
  it('非自立式と雪の上は時間がかかり、スコップで早くなって風も弱まる', () => {
    expect(pitchMin(tent('tentLight'), false, false)).toBeGreaterThan(pitchMin(tent('tent'), false, false));
    expect(pitchMin(tent('tent'), true, false)).toBeGreaterThan(pitchMin(tent('tent'), true, true));
    expect(blockWall(true, true)).toBeLessThan(blockWall(true, false));
  });
  it('強い風ほどポールが折れやすく、冬用がいちばん強い', () => {
    expect(poleBreak(tent('tent'), 12)).toBe(0);
    expect(poleBreak(tent('tentLight'), 22)).toBeGreaterThan(poleBreak(tent('tent'), 22));
    expect(poleBreak(tent('tentWinter'), 22)).toBe(0);
    expect(tentOf({ n: makeLoadout({ tent: 1, tentWinter: 1 }).n })!.id).toBe('tentWinter');
  });

  const camp = (packing: Packing, o: Partial<NewGameOptions> = {}) => {
    const s = newGame({ terrain: cloneTerrain(base), quiet: true, stops: ['燕山荘', '燕岳'], hazard: 0, startHour: 16, weather: 'clear', packing, ...o });
    s.autoQuake = false; s.gear = makeLoadout(packing, 60);
    step(s, { ...NO_INPUT }, 0.05);
    return s;
  };
  it('張る・泊まる・片づけるで朝になり、ガスと食事が減る', () => {
    const s = camp({ water: 2, meal: 3, stove: 1, gasL: 1, tent: 1, sleeping: 1, down: 1 });
    step(s, { ...NO_INPUT, actions: ['stay:tent'] }, 0.05);
    const r = s.events.find((e) => e.type === 'sleep');
    expect(r).toBeTruthy();
    expect(s.stats.nights[0].style).toBe('tent');
    expect(s.gear.gasLeft).toBeLessThan(230); expect(s.gear.n.meal).toBe(1);
    expect(s.clock).toBeGreaterThan(4.6);
    expect(r!.type === 'sleep' && r!.report.notes.join()).toContain('火はテントの外');
  });
  it('ツェルトの中の火は、まず危険を知らせ、もう一度選んだときだけ使う', () => {
    const s = camp({ water: 2, meal: 3, stove: 1, gasL: 1, tsuelt: 1, down: 1 });
    s.player.mode = 'bivouac';
    step(s, { ...NO_INPUT, actions: ['cook'] }, 0.05);
    expect(s.gear.gasLeft).toBe(230); expect(s.gear.n.meal).toBe(3);
    s.player.mode = 'bivouac';
    step(s, { ...NO_INPUT, actions: ['cook'] }, 0.05);
    expect(s.gear.gasLeft).toBeLessThan(230);
  });
});
