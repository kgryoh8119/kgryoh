// クマに会ったとき（14-6）：下がる・隠れる・走って逃げる・もみ合い・防御姿勢
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, NO_INPUT, step, type Action } from '../src/sim/game.ts';
import { spawnAnimal } from '../src/sim/party.ts';
import { CUES, guardMul, temper } from '../src/sim/bear.ts';
import type { GameState } from '../src/sim/state.ts';

let T: Terrain;
beforeAll(() => {
  const D = new URL('../public/data/alps/', import.meta.url);
  T = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
});
const act = (s: GameState, a: string) => step(s, { ...NO_INPUT, actions: [a as Action] }, 0.05);
/** 前 12 m にクマを出す。もう気づいている */
function meet(seed: number, state: 'idle' | 'approach' | 'charge' = 'approach', dist = 12): GameState {
  const s = newGame({ terrain: cloneTerrain(T), weather: 'clear', startHour: 9, seed, hazard: 1 });
  s.autoQuake = false; s.timeScale = 1; s.npcs.length = 0; s.animals.length = 0; s.calm = 0;
  spawnAnimal(s, 'bear');
  const a = s.animals[0], p = s.player;
  Object.assign(a, { x: p.x + dist, z: p.z, seen: true, state, stateT: 0, cubs: undefined });
  return s;
}
const hurtRate = (go: (s: GameState) => void, n = 60) => {
  let h = 0;
  for (let i = 0; i < n; i++) {
    const s = meet(i + 1, 'approach', 20), hp = s.player.hp;
    go(s);
    for (let k = 0; k < 500 && s.animals.some((a) => a.kind === 'bear' && a.state !== 'flee'); k++) step(s, s.player.pace === 'fast' ? { ...NO_INPUT, mx: -1, mz: 0 } : NO_INPUT, 0.1);
    if (s.player.hp < hp - 5) h++;
  }
  return h / n;
};

describe('クマに会ったとき', () => {
  it('ゆっくり下がるのがいちばん安全で、走って逃げると襲われやすい', () => {
    expect(temper('back', false)).toBeLessThan(temper('hide', false));
    expect(temper(null, true)).toBeGreaterThan(temper(null, false));
    const back = hurtRate((s) => act(s, 'bear:back')), run = hurtRate((s) => { s.player.pace = 'fast'; });
    console.log('襲われた割合 下がる', back, '走る', run);
    expect(back).toBeLessThan(0.15);
    expect(run).toBeGreaterThan(back + 0.1);
  });
  it('下がるあいだは、クマの方を向いたまま離れる', () => {
    const s = meet(3), a = s.animals[0], p = s.player, d0 = Math.hypot(a.x - p.x, a.z - p.z), x0 = p.x;
    act(s, 'bear:back');
    for (let i = 0; i < 20; i++) { a.state = 'idle'; a.vx = a.vz = 0; step(s, NO_INPUT, 0.1); }
    expect(p.x).toBeLessThan(x0);
    expect(Math.hypot(a.x - p.x, a.z - p.z)).toBeGreaterThan(d0);
    expect(Math.abs(Math.sin(p.heading) - 1)).toBeLessThan(0.3);
  });
  it('防御姿勢なら、けがが軽くなり、勲章のもとになる', () => {
    expect(guardMul({ act: 'guard', t: 1 })).toBeLessThan(0.4);
    let seen = false;
    for (let i = 0; i < 40 && !seen; i++) {
      const s = meet(i + 50, 'charge', 10), hp = s.player.hp;
      act(s, 'bear:guard');
      for (let k = 0; k < 60; k++) step(s, NO_INPUT, 0.05);
      if (s.stats.guarded) { seen = true; expect(hp - s.player.hp).toBeLessThan(12); expect(hp - s.player.hp).toBeGreaterThan(3); }
    }
    expect(seen).toBe(true);
  });
  it('もみ合い：合図どおりに 2 回以上うまくいくとクマが逃げ、だめなら防御姿勢になる', () => {
    const play = (good: boolean, seed: number) => {
      const s = meet(seed, 'charge', 3), hp = s.player.hp;
      act(s, 'bear:fight');
      expect(s.bear.act).toBe('fight');
      for (let r = 0; r < 3; r++) act(s, `bear:move:${good ? CUES[s.bear.cue].ok : CUES[(s.bear.cue + 1) % 3].ok}`);
      return { s, lost: hp - s.player.hp };
    };
    const w = play(true, 5), l = play(false, 5);
    expect(w.s.stats.repelled).toContain('クマ');
    expect(w.s.animals[0].state).toBe('flee');
    expect(l.s.bear.act).toBe('guard');
    expect(l.s.stats.repelled).not.toContain('クマ');
    expect(l.lost).toBeGreaterThan(w.lost + 15);
  });
  it('クマが去ってから、実際の対処のカードを出す', () => {
    const s = meet(9);
    step(s, NO_INPUT, 0.05);
    expect(s.bear.card).toBe(1);
    s.animals.length = 0;
    for (let i = 0; i < 80; i++) step(s, NO_INPUT, 0.05);
    expect(s.bear.away).toBeGreaterThan(3);
    act(s, 'bear:close');
    expect(s.bear.card).toBe(2);
  });
});
