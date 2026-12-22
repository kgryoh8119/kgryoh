import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame } from '../src/sim/game.ts';
import { isDay, loadMemories, memoryOf, recall, removeMemory, saveMemory } from '../src/ui/memories.ts';
import type { Plan } from '../src/ui/plan.ts';

const box = new Map<string, string>();
beforeEach(() => {
  box.clear();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); }, removeItem: (k: string) => { box.delete(k); } };
});
const plan = (o: Partial<Plan> = {}) => ({ season: 'summer', course: 'omote', from: 'a', via: 'b', to: 'c', party: 2, fitness: 'normal', stay: 'hut', nights: 2, startHour: 5, play: 'real', weather: 'clear', hazard: 1, packing: {}, pack: 40, huts: ['燕山荘', 'ヒュッテ西岳'], wx: 12, ...o }) as unknown as Plan;

describe('思い出の山行', () => {
  it('残して、同じ条件に戻せる。遊び方や持ち物は変えない', () => {
    expect(saveMemory(plan({ day: '1998-08-12' }), '1998-08-12', '  はじめての表銀座 ', '雷鳥を見た', 'm1')).toBe(true);
    const m = memoryOf('1998-08-12')!;
    expect(m.title).toBe('はじめての表銀座');
    const now = plan({ course: 'kiretto', season: 'autumn', fall: 2, huts: undefined, play: 'easy' as Plan['play'], pack: 50, dayPick: 'holiday' as Plan['dayPick'], wx: 5, turn: 14 });
    recall(now, m);
    expect(now).toMatchObject({ course: 'omote', season: 'summer', huts: ['燕山荘', 'ヒュッテ西岳'], day: '1998-08-12', play: 'easy', pack: 50 });
    expect([now.fall, now.dayPick, now.wx, now.turn]).toEqual([undefined, undefined, undefined, undefined]);
    now.huts![0] = 'x';
    expect(loadMemories()[0].plan.huts![0]).toBe('燕山荘');
    removeMemory('m1');
    expect(loadMemories()).toEqual([]);
  });
  it('おかしな日付と、壊れた記録は使わない', () => {
    expect(['2020-02-30', '1850-01-01', '', null, '2020-8-1'].map(isDay)).toEqual([false, false, false, false, false]);
    expect(isDay('2020-02-29')).toBe(true);
    box.set('alps-memories', '{"a":1}'); expect(loadMemories()).toEqual([]);
    box.set('alps-memories', '[{"id":"x","title":"t","day":"なし","plan":{"course":"omote"}},null]'); expect(loadMemories()).toEqual([]);
  });
});

describe('その日に合わせる', () => {
  let base: Terrain;
  beforeAll(() => { base = buildTerrain(decodeCore(JSON.parse(readFileSync('public/data/alps/core.json', 'utf8')), new Uint8Array(readFileSync('public/data/alps/core.bin.gz'))), 'summer'); });
  it('日付だけを渡すと、月日・曜日がその日になり、天気は選んだまま', () => {
    const g = () => newGame({ terrain: cloneTerrain(base), stops: ['上高地バスターミナル'], season: 'summer', weather: 'clear', seed: 4, date: '1998-08-12' });
    const s = g();
    expect([s.season.month, s.season.day, s.season.week]).toEqual([8, 12, { dow: 2 }]); // 水曜日（月曜が 0）
    expect(s.realDate).toBe('1998-08-12');
    expect(s.weather.real).toBeUndefined();
    expect(s.weather.kind).toBe('clear');
  });
});
