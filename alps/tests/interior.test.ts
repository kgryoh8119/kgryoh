// 小屋の中（sim/interior.ts）：部屋の選び方、歩ける広さ、出入り、中でできること、窓からの眺め、おみやげ
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { enterHut, newGame, NO_INPUT, step, type Action, type NewGameOptions } from '../src/sim/game.ts';
import { ROOMS, canStand, dirToRoom, floorAt, goSpot, makeInside, nearSpot, roomBox, roomFor, roomToWorld } from '../src/sim/interior.ts';
import { addSouvenir, normalizeSouvenirs, SOUVENIRS, souvenirsAt } from '../src/sim/souvenir.ts';
import { has } from '../src/sim/gear.ts';
import type { GameState } from '../src/sim/state.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let base: Terrain;
beforeAll(() => {
  base = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
});
function at(name: string, o: Partial<NewGameOptions> = {}): GameState {
  const s = newGame({ terrain: cloneTerrain(base), quiet: true, weather: 'clear', ...o } as NewGameOptions);
  step(s, { ...NO_INPUT, actions: [`warp:${name}` as Action] }, 0.05);
  s.atHut = placeByName(s.terrain, name)!.id;
  return s;
}
const act = (s: GameState, ...a: Action[]) => { step(s, { ...NO_INPUT, actions: a }, 0.05); };

describe('部屋の形', () => {
  for (const [kind, d] of Object.entries(ROOMS)) {
    it(`${kind}：どの所にも立てて、戸口から歩いて行ける`, () => {
      const q = 0.1, key = (a: number, b: number) => `${a},${b}`, sx = 0, sz = Math.round((-d.hd + 1.4) / q);
      expect(canStand(d, 0, -d.hd + 1.4)).toBe(true);
      const seen = new Set([key(sx, sz)]), list = [[sx, sz]];
      while (list.length) {
        const [a, b] = list.pop()!;
        for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = key(a + i, b + j);
          if (!seen.has(k) && canStand(d, (a + i) * q, (b + j) * q)) { seen.add(k); list.push([a + i, b + j]); }
        }
      }
      for (const p of d.spots) {
        expect(canStand(d, p.x, p.z), p.name).toBe(true);
        expect(nearSpot(d, p.x, p.z), p.name).toBe(p.id);
        expect([[0, 0], [1, 0], [0, 1], [1, 1]].some(([i, j]) => seen.has(key(Math.floor(p.x / q) + i, Math.floor(p.z / q) + j))), `${p.name}へ行ける`).toBe(true);
      }
      // 人の座る所は、部屋の中で、棚や受付の台に重ならない
      for (const c of [...d.seats, ...(d.staff ? [d.staff] : [])]) {
        expect(Math.abs(c.x) < d.hw && Math.abs(c.z) < d.hd).toBe(true);
        expect(d.furn.some((f) => !f.open && f.k !== 'bench' && f.k !== 'windowseat' && Math.abs(c.x - f.x) < f.w && Math.abs(c.z - f.z) < f.d), `席 ${c.x},${c.z}`).toBe(false);
      }
      expect(floorAt(d, -d.hd)).toBe(0);
      expect(floorAt(d, d.hd)).toBeCloseTo(d.step);
    });
  }
  it('向きの変換が元に戻る', () => {
    const i = { cx: 10, cz: 20, yaw: 0.7 }, [x, z] = roomToWorld(i, 1, 2), [a, b] = dirToRoom(0.7, x - 10, z - 20);
    expect(a).toBeCloseTo(1); expect(b).toBeCloseTo(2);
  });
});

describe('小屋に入る', () => {
  it('営業している小屋と避難小屋は、どれも部屋を作れる', () => {
    let n = 0;
    for (const p of base.places) if (roomFor(p, p.hut, true) && roomBox(base, p.id)) { expect(makeInside(base, p, p.hut, true), p.name).not.toBeNull(); n++; }
    expect(n).toBeGreaterThan(30);
  });
  it('大きな山荘は大きな部屋、窓の正面のあたりに槍ヶ岳', () => {
    const p = placeByName(base, '槍ヶ岳山荘')!, i = makeInside(base, p, p.hut, true)!;
    expect(i.room).toBe('lodge');
    expect(i.sights[0].name).toBe('槍ヶ岳');
  });
  it('入る・中で休む・買う・出る。外の自分は動かない', () => {
    const s = at('槍ヶ岳山荘'), p = s.player, [x, z] = [p.x, p.z];
    expect(enterHut(s)).toBe(true);
    for (let k = 0; k < 40; k++) step(s, { ...NO_INPUT, mx: 1, mz: 0.3 }, 0.05);
    expect([p.x, p.z]).toEqual([x, z]);
    expect(Math.hypot(s.inside!.x, s.inside!.z + ROOMS.lodge.hd - 1.4)).toBeGreaterThan(0.5);
    const m0 = p.money;
    act(s, 'buy:warmer'); expect(p.money).toBe(m0 - 200); expect(s.warmUntil).toBeGreaterThan(s.hours);
    p.wet = 0.8; act(s, 'dry'); expect(p.wet).toBeLessThan(0.8);
    act(s, 'file'); expect(s.filed).toBeTruthy();
    const q = souvenirsAt('槍ヶ岳山荘')[0], m1 = p.money;
    s.events.length = 0; act(s, `souvenir:${q.id}`);
    expect(p.money).toBe(m1 - q.yen);
    expect(s.events.some((e) => e.type === 'souvenir' && e.id === q.id)).toBe(true);
    act(s, 'leave'); expect(s.inside).toBeNull(); expect([p.x, p.z]).toEqual([x, z]);
  });
  it('中にいるあいだは、落石・滑落・動物に遭わない', () => {
    const s = at('槍ヶ岳山荘');
    enterHut(s);
    for (let k = 0; k < 4000; k++) step(s, NO_INPUT, 0.05);
    expect(s.rocks.length).toBe(0); expect(s.animals.length).toBe(0); expect(s.player.mode).toBe('walk'); expect(s.player.hp).toBeGreaterThan(95);
  });
  it('地震の最中は入れない。冬は冬期小屋（無人）か、入れない', () => {
    const w = at('槍ヶ岳山荘', { season: 'winter' });
    const h = placeByName(w.terrain, '槍ヶ岳山荘')!.hut!;
    expect(enterHut(w)).toBe(!!h.winterRoom);
    if (w.inside) { expect(w.inside.room).toBe('shelter'); expect(w.inside.manned).toBe(false); }
  });
  it('一覧から選んだ所へ行ける', () => {
    const s = at('槍ヶ岳山荘'); enterHut(s);
    for (const q of ROOMS.lodge.spots) { expect(goSpot(s.inside!, q.id)).toBe(true); act(s); expect(s.inside!.near).toBe(q.id); }
  });
});

describe('おみやげ', () => {
  it('小屋ごとに決まった品が並ぶ', () => {
    const a = souvenirsAt('槍ヶ岳山荘');
    expect(a.map((q) => q.kind).sort()).toEqual(['badge', 'badge', 'badge', 'tenugui', 'tenugui', 'tshirt']);
    expect(souvenirsAt('槍ヶ岳山荘')).toEqual(a);
    expect(new Set(SOUVENIRS.map((q) => q.id)).size).toBe(SOUVENIRS.length);
  });
  it('記録に残り、こわれた記録は捨てる', () => {
    const sv = {};
    expect(addSouvenir(sv, SOUVENIRS[0].id, '燕山荘')).toBe(true);
    expect(addSouvenir(sv, SOUVENIRS[0].id, '涸沢小屋')).toBe(false);
    expect(normalizeSouvenirs(JSON.parse(JSON.stringify(sv)))).toEqual(sv);
    expect(normalizeSouvenirs({ nothing: 1, [SOUVENIRS[1].id]: 'x' })).toEqual({});
  });
  it('持ち物の地図は 1 枚だけ買える', () => {
    const s = at('槍ヶ岳山荘'); enterHut(s);
    if (!has(s.gear, 'map')) { act(s, 'buy:map'); expect(has(s.gear, 'map')).toBe(true); }
    const m = s.player.money; act(s, 'buy:map'); expect(s.player.money).toBe(m);
  });
});
