// できごとのあいだの ×1（hold.ts）と、×1 の歩き
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step, NO_INPUT, type NewGameOptions } from '../src/sim/game.ts';
import { HOLD_MAX, STROLL_MAX, STROLL_V } from '../src/sim/hold.ts';
import { say } from '../src/sim/log.ts';
import { makeHeli, FLY_IN } from '../src/sim/heli.ts';
import type { GameState, Npc } from '../src/sim/state.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let base: Terrain;
beforeAll(() => { base = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); });
const game = (o: Partial<NewGameOptions> = {}): GameState => {
  const s = newGame({ terrain: cloneTerrain(base), quiet: true, weather: 'clear', season: 'summer', seed: 3, stops: ['槍沢ロッヂ', '槍ヶ岳山荘'], startHour: 9, ...o });
  s.autoQuake = false; s.timeScale = 120; s.hives = [];
  for (let i = 0; i < 5; i++) step(s, NO_INPUT, 0.05);
  s.npcs.length = 0; s.hold.tail = null; s.hold.at = {};
  return s;
};
/** 現実の sec 秒ぶん進めて、×1 に留まっていた秒数を返す */
const heldFor = (s: GameState, sec: number, dt = 0.05) => {
  let h = 0;
  for (let q = 0; q < sec; q += dt) { step(s, NO_INPUT, dt); if (s.held) h += dt; }
  return h;
};

describe('できごとのあいだは ×1', () => {
  it('困っている人のそばでは ×1 に留め、手を貸し終えたら元の早さに戻る', () => {
    const s = game(), p = s.player;
    const n = { id: 991, x: p.x + 5, z: p.z, y: p.y, trouble: 'sneaker', still: true, speech: null, speechT: 0 } as unknown as Npc;
    s.npcs.push(n);
    step(s, NO_INPUT, 0.05);
    expect(s.held?.text).toBe('困っている人');
    expect(s.rate).toBeLessThanOrEqual(STROLL_MAX);
    expect(s.timeScale).toBe(120);
    n.helped = true;
    step(s, NO_INPUT, 0.05); s.hold.tail = null; step(s, NO_INPUT, 0.05);
    expect(s.held).toBeNull();
    expect(s.rate).toBe(120);
  });

  it('放っておいても、決めた秒数で元の早さに戻る。ボタンを押せば、すぐ戻る', () => {
    const s = game(), p = s.player;
    const put = (id: number) => s.npcs.push({ id, x: p.x + 5, z: p.z, y: p.y, trouble: 'sneaker', still: true, speech: null, speechT: 0 } as unknown as Npc);
    put(992);
    const h = (() => { let q = 0; for (let i = 0; i < 1400; i++) { step(s, NO_INPUT, 0.05); if (s.held?.id === 'help992') q += 0.05; if (!s.npcs.length) break; } return q; })();
    expect(h).toBeGreaterThan(5);
    expect(h).toBeLessThan(HOLD_MAX.help + 1);
    s.npcs.length = 0; put(993); s.hold.tail = null;
    step(s, NO_INPUT, 0.05);
    expect(s.held?.id).toBe('help993');
    step(s, { ...NO_INPUT, actions: ['scale:skip'] }, 0.05);
    expect(s.held).toBeNull();
    expect(s.rate).toBe(120);
  });

  it('危険と注意の知らせ・ヘリ・動物・出血・「進むか戻るか」で留める。ただの情報では留めない', () => {
    const s = game(), p = s.player;
    say(s, '水を飲んだ', 'info', 2.5);
    expect(heldFor(s, 0.2)).toBe(0);
    say(s, '雷鳴が近い！ 稜線や山頂から離れ、くぼ地で姿勢を低く', 'danger', 3);
    expect(heldFor(s, 20)).toBeCloseTo(8, 0);
    // 同じ知らせがすぐくり返されても、もう留めない
    say(s, '雷鳴が近い！ 稜線や山頂から離れ、くぼ地で姿勢を低く', 'danger', 3);
    expect(heldFor(s, 0.5)).toBe(0);
    p.bleeding = 0.001;
    step(s, NO_INPUT, 0.05);
    expect(s.held?.id).toBe('bleed');
    p.bleeding = 0; step(s, NO_INPUT, 0.05); s.hold.tail = null;
    s.off.ask = { level: 1, x: p.x, z: p.z, view: null as never };
    step(s, NO_INPUT, 0.05);
    expect(s.held?.id).toBe('ask');
    s.off.ask = null; s.hold.tail = null;
    s.animals.push({ id: 77, kind: 'inoshishi', x: p.x + 30, z: p.z, y: p.y, vx: 0, vz: 0, heading: 0, state: 'approach', stateT: 0, t: 0, life: 999, seen: true } as never);
    step(s, NO_INPUT, 0.05);
    expect(s.held?.id).toBe('animal77');
    s.animals.length = 0; s.hold.tail = null;
    s.helis.push(makeHeli(s, { kind: 'supply', job: 'land', where: 'テスト', pad: null, x: p.x + 40, y: p.y, z: p.z, t: FLY_IN }));
    step(s, NO_INPUT, 0.05);
    expect(s.held?.icon).toBe('🚁');
  });

  it('×120 でも、できごとが起きた瞬間に ×1 へ落ちる（1 コマで何秒も過ぎない）', () => {
    const s = game();
    s.auto = true;
    const t0 = s.t;
    step(s, NO_INPUT, 0.1);
    expect(s.t - t0).toBeGreaterThan(5);
    s.rocks.push({ id: 1, x: s.player.x + 60, y: s.player.y + 20, z: s.player.z, vx: 0, vy: 0, vz: 0, r: 0.3, t: 0, resting: false } as never);
    const t1 = s.t;
    step(s, NO_INPUT, 0.1);
    expect(s.t - t1).toBeLessThan(0.2);
    expect(s.slowReason).toBe('落石');
  });
});

describe('×1 の歩き', () => {
  it('歩いているあいだだけ、画面の上で 1.9 m/s を目指して時間を早める（最大 2.5 倍）。立ち止まれば ×1', () => {
    const s = game();
    s.timeScale = 1;
    for (let i = 0; i < 40; i++) step(s, NO_INPUT, 0.05);
    expect(s.rate).toBeCloseTo(1, 1);
    s.auto = true;
    for (let i = 0; i < 100; i++) step(s, NO_INPUT, 0.05);
    const p = s.player;
    expect(p.moving).toBe(true);
    expect(s.rate).toBeGreaterThan(1.2);
    expect(s.rate).toBeLessThanOrEqual(STROLL_MAX + 1e-6);
    expect(p.speed * s.rate).toBeLessThan(STROLL_V * 1.3);
  });
});
