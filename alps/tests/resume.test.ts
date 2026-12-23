// 歩いている途中の状態を書き残して、同じ所から続ける（指示書 19-6）
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, digCrater, heightAt, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step } from '../src/sim/game.ts';
import { canPack, pack, unpack, RESUME_V, type Packed } from '../src/sim/resume.ts';
import type { GameState } from '../src/sim/state.ts';
import { courseById } from '../src/sim/mountains.ts';
import { armWalk, dropWalk, readWalk, takeAuto, writeWalk, type WalkSave } from '../src/ui/walksave.ts';

let t: Terrain;
beforeAll(() => {
  const D = new URL('../public/data/alps/', import.meta.url);
  t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
});
const NONE = { mx: 0, mz: 0, run: false, actions: [] } as unknown as Parameters<typeof step>[1];
const make = (season: 'summer' | 'winter', id = 'enzan') => newGame({ terrain: cloneTerrain(t), season, stops: courseById(id)!.stops, course: id, targets: courseById(id)!.summits, seed: 5, partySize: 3, startHour: 7 } as Parameters<typeof newGame>[0]);
const walk = (s: GameState, n: number) => { s.auto = true; s.timeScale = 30; for (let i = 0; i < n; i++) { step(s, NONE, 0.05); s.events.length = 0; } };
/** 端末に置くのと同じく、文字にして戻す */
const text = (p: Packed) => JSON.parse(JSON.stringify(p)) as Packed;

describe('書き残して続ける', () => {
  for (const season of ['summer', 'winter'] as const) it(`${season}：場所・時刻・体・持ち物・記録が同じで、そのまま歩ける`, () => {
    const s = make(season), first = s.route;
    walk(s, season === 'winter' ? 250 : 3000);
    for (let i = 0; i < 40 && !canPack(s); i++) walk(s, 10);
    expect(canPack(s), `${s.player.mode} ${s.log.slice(-3).map((l) => l.text).join("／")}`).toBe(true);
    const d = text(pack(s, first)), q = make(season);
    unpack(q, d);
    expect(q.stats.dist).toBeGreaterThan(30);
    for (const k of ['player', 'gear', 'party', 'weather', 'stats', 'log', 'app', 'trip', 'visited', 'touched', 'snow', 'legs', 'hours', 'clock', 'day', 't', 'routeIdx', 'moonYear', 'soak'] as const) expect(q[k], k).toEqual(s[k]);
    // もう一度書いても同じ中身（書き落としがない）
    expect(text(pack(q, q.route))).toEqual(d);
    expect(typeof q.rng()).toBe('number'); expect(typeof q.off.rng()).toBe('number'); expect(typeof q.wind.rng()).toBe('number');
    const a = q.stats.dist;
    walk(q, 1500);
    expect(q.stats.dist).toBeGreaterThan(a);
    expect(Number.isFinite(q.player.y)).toBe(true);
  }, 80_000);

  it('途中で変えた道と、崩落のくぼみも戻る。地点は地形の物とつながる', () => {
    const s = make('summer'), first = s.route!;
    walk(s, 200);
    s.route = { ...first, pts: first.pts.slice(0, 50), stops: first.stops.slice(0, 2), stopIdx: [0, 49], stopH: first.stopH.slice(0, 2) };
    const { x, z } = s.player;
    digCrater(s.terrain, x + 20, z, 9, 5);
    s.collapses.push({ x: x + 20, z, r: 9, trailId: '' });
    const q = make('summer');
    unpack(q, text(pack(s, first)));
    expect(q.route!.pts).toHaveLength(50);
    expect(q.route!.stops[1]).toBe(q.terrain.places.find((p) => p.id === first.stops[1].id));
    expect(q.trip.plan!.pts.length).toBe(first.pts.length);
    expect(heightAt(q.terrain, x + 20, z)).toBeCloseTo(heightAt(s.terrain, x + 20, z), 6);
    expect(q.collapses).toHaveLength(1);
  }, 80_000);

  it('滑落・救助・終わったあとは書かない。合わない記録は受け付けない', () => {
    const s = make('summer');
    expect(canPack(s)).toBe(true);
    s.rescue = { eta: 100, waitingMsg: false }; expect(canPack(s)).toBe(false); s.rescue = null;
    s.player.mode = 'goal'; expect(canPack(s)).toBe(false);
    s.player.mode = 'walk';
    const d = pack(s, s.route);
    expect(() => unpack(make('summer'), { ...d, v: RESUME_V + 1 })).toThrow();
  }, 80_000);
});

describe('端末の記録', () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  });
  const w = (at: number) => ({ plan: {}, chara: 'salaryman', packed: { v: 1 }, at, label: { near: '燕岳', day: 0, clock: 9 } }) as unknown as WalkSave;
  it('描画が落ちて読み直すと、聞かずに 1 回だけ続ける。すぐまた落ちたら、くり返さない', () => {
    writeWalk(w(1000));
    expect(takeAuto(2000)).toBeNull();
    expect(armWalk(2000)).toBe(true);
    expect(takeAuto(5000)?.tried).toBe(5000);
    expect(takeAuto(6000)).toBeNull();
    expect(armWalk(30_000)).toBe(false);
    expect(armWalk(200_000)).toBe(true);
  });
  it('古い記録と、こわれた記録は使わない。消せる', () => {
    writeWalk(w(1000));
    expect(readWalk(1000 + 73 * 3600e3)).toBeNull();
    expect(readWalk(2000)).not.toBeNull();
    dropWalk(); expect(readWalk(2000)).toBeNull();
    mem.set('alps-walk', '{'); expect(readWalk(2000)).toBeNull();
  });
});
