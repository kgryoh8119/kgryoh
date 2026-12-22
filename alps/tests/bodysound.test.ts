// 体・装備・小屋の音（15-3）：息・心臓・装備・小屋の気配が、状態に合わせて変わる
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame } from '../src/sim/game.ts';
import { bodySound, hutMood, stepExtras } from '../src/sim/bodysound.ts';

let t: Terrain;
beforeAll(() => { const D = new URL('../public/data/alps/', import.meta.url); t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);
const game = (season: 'summer' | 'winter' = 'summer') => newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 9, seed: 2, season });

describe('息と心臓', () => {
  it('息切れ・標高・荷物で荒くなり、休むと静かになる', () => {
    const s = game(), p = s.player;
    p.y = 1500; p.breath = 0; p.moving = false;
    expect(bodySound(s).breath).toBe(0);
    p.breath = 60; const low = bodySound(s);
    p.y = 3100; p.moving = true; const high = bodySound(s);
    expect(low.breath).toBeGreaterThan(0.2);
    expect(high.breath).toBeGreaterThan(low.breath);
    expect(high.breathEvery).toBeLessThan(low.breathEvery);
  });
  it('心臓は、危ないときだけ', () => {
    const s = game();
    expect(bodySound(s).heart).toBe(0);
    s.player.hp = 8; expect(bodySound(s).heart).toBeGreaterThan(0.5);
    s.player.hp = 100; s.player.mode = 'slide'; expect(bodySound(s).heart).toBe(1);
  });
});
describe('装備', () => {
  it('アイゼンは岩と雪で音が変わり、雪ではピッケルが鳴る', () => {
    const s = game('winter');
    s.gear.n.crampons = 1; s.gear.n.axe = 1;
    expect(stepExtras(s, 2, true, 0)).toContain('cramponRock');
    expect(stepExtras(s, 2, false, 0.9)).toEqual(expect.arrayContaining(['cramponSnow', 'axe']));
    expect(stepExtras(s, 2, false, 0.9)).not.toContain('pole');
  });
  it('雨具は着ているときだけ', () => {
    const s = game();
    s.player.wearRain = false; expect(stepExtras(s, 1, false, 0)).not.toContain('rainwear');
    s.player.wearRain = true; expect(stepExtras(s, 1, false, 0)).toContain('rainwear');
  });
});
it('小屋：夕食どきはにぎやかで、消灯のあとは静か。無人の小屋は音がない', () => {
  expect(hutMood(18, true)).toMatchObject({ chat: 1, dishes: 1, motor: 1, snore: 0 });
  expect(hutMood(22, true)).toEqual({ chat: 0, dishes: 0, motor: 0, snore: 1 });
  expect(hutMood(18, false)).toEqual({ chat: 0, dishes: 0, motor: 0, snore: 0 });
});
