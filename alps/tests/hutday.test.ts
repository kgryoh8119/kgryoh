import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step, NO_INPUT, type Action } from '../src/sim/game.ts';
import { dinnerAt, lightsOut } from '../src/sim/hutday.ts';
import { COURSES } from '../src/sim/mountains.ts';

let base: Terrain;
beforeAll(() => { base = buildTerrain(decodeCore(JSON.parse(readFileSync('public/data/alps/core.json', 'utf8')), new Uint8Array(readFileSync('public/data/alps/core.bin.gz'))), 'summer'); });

function at(hour: number) {
  const c = COURSES.find((q) => q.id === 'omote')!;
  const s = newGame({ terrain: cloneTerrain(base), stops: c.stops, course: c.id, season: 'summer', weather: 'clear', startHour: hour, seed: 5, hazard: 0, money: 100000 });
  const h = s.terrain.places.find((p) => p.name === '燕山荘')!;
  s.player.x = h.x; s.player.z = h.z;
  step(s, NO_INPUT, 0.05);
  const act = (a: Action) => { s.events.length = 0; step(s, { ...NO_INPUT, actions: [a] }, 0.05); return s.events.find((e) => e.type === 'sleep') as { report: { notes: string[]; quality: number } } | undefined; };
  return { s, act };
}

describe('山小屋の一日', () => {
  it('夕食は 18:30 まで、消灯は 20 時から 4 時まで', () => {
    expect([15, 18.4, 19, 20.5, 2].map(dinnerAt)).toEqual(['ok', 'ok', 'late', 'none', 'none']);
    expect([19.9, 20, 3.9, 4].map(lightsOut)).toEqual([false, true, true, false]);
  });
  it('遅く着くほど夕食が減り、消灯のあとは眠りも浅い', () => {
    const [a, b, c] = [18.4, 18.6, 21].map((h) => { const g = at(h); g.s.player.energy = 600; const r = g.act('stay:lodge')!.report; return { n: r.notes.join(), q: r.quality, gut: g.s.player.gut + g.s.player.energy, clock: g.s.clock }; });
    expect(a.n).not.toMatch(/おにぎり|消灯/);
    expect(b.n).toContain('おにぎり');
    expect(c.n).toContain('消灯のあと');
    expect(a.q).toBeGreaterThan(c.q);
    expect(a.gut).toBeGreaterThan(b.gut + 200);
    expect(a.clock).toBeCloseTo(4.5, 1);
  });
  it('ご来光と朝食を選ぶと 6 時に出る', () => {
    const { s, act } = at(15);
    expect(act('stay:slow')!.report.notes.join()).toContain('朝食を食べた');
    expect(s.clock).toBeCloseTo(6, 1);
  });
  it('消灯のあとは売店が閉まるが、水はくめる', () => {
    const { s, act } = at(21), snack = s.gear.n.snack;
    act('buy:snack');
    expect(s.gear.n.snack).toBe(snack);
    s.gear.n.water = 0.2;
    act('buy:water');
    expect(s.gear.n.water).toBeGreaterThan(0.5);
  });
});
