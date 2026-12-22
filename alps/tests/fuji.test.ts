// 富士山（指示書 11-4）：入山の決まり・高山病・砂走り・ご来光前の渋滞
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, groundAt, placeByName, S, type Terrain } from '../src/sim/terrain.ts';
import { FUJI, YOSHIDA, FUJINOMIYA, GOTEMBA } from '../src/sim/fuji.ts';
import { FUJI_RULE, OFF_LEVEL, fujiEntry, fujiOpen } from '../src/sim/fujirules.ts';
import { sunriseJam } from '../src/sim/fujiplay.ts';
import { freshBody, stepBody } from '../src/sim/physio.ts';
import { FITNESS } from '../src/sim/body.ts';
import { newGame, step, NO_INPUT } from '../src/sim/game.ts';
import { courseById, seasonPlan } from '../src/sim/mountains.ts';

const D = new URL('../public/data/fuji/', import.meta.url);
const load = (): Terrain => buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const t = load();
const yoshida = FUJI.courses.find((c) => c.id === 'fuji_yoshida')!;
const base = { stops: yoshida.stops, season: 'summer' as const, month: 8, day: 5, startHour: 9, hut: false, level: 1, money: 40000, people: 1, weekend: false };

describe('入山の決まり', () => {
  it('開山期間はルートごとに違う', () => {
    expect(fujiOpen('yoshida', 7, 1)).toBe(true);
    expect(fujiOpen('fujinomiya', 7, 5)).toBe(false);
    expect(fujiOpen('gotemba', 9, 10)).toBe(true);
    expect(fujiOpen('yoshida', 9, 11)).toBe(false);
  });
  it('14 時〜翌 3 時は、小屋に泊まる人だけが入れる', () => {
    expect(fujiEntry(base)!.block).toBeNull();
    expect(fujiEntry({ ...base, startHour: 14 })!.block).toContain('山小屋');
    expect(fujiEntry({ ...base, startHour: 22 })!.block).toContain('山小屋');
    expect(fujiEntry({ ...base, startHour: 3 })!.block).toBeNull();
    expect(fujiEntry({ ...base, startHour: 15, hut: true })!.block).toBeNull();
  });
  it('混む日の吉田は上限でゲートが閉まり、通行料が足りないと入れない', () => {
    expect(fujiEntry({ ...base, weekend: true, startHour: 12 })!.block).toContain('上限');
    expect(fujiEntry({ ...base, weekend: true, startHour: 12, stops: [FUJINOMIYA, '剣ヶ峰'] })!.block).toBeNull();
    expect(fujiEntry({ ...base, money: 3000 })!.block).toContain('通行料');
  });
  it('開山期の外は上級者だけ', () => {
    const w = { ...base, season: 'winter' as const, month: 12, day: 30 };
    expect(fujiEntry(w)!.block).toContain('上級者');
    expect(fujiEntry({ ...w, level: OFF_LEVEL })!.block).toBeNull();
    expect(seasonPlan(courseById('fuji_yoshida')!, 'autumn').nights).toBe(0);
  });
  it('出発のときに通行料を払う', () => {
    const s = newGame({ terrain: load(), stops: yoshida.stops, course: yoshida.id, money: 30000 });
    expect(s.player.money).toBe(30000 - FUJI_RULE.fee);
  });
});

describe('高山病', () => {
  /** restH 時間慣らしてから、5 時間で五合目から山頂へ */
  const climb = (restH: number) => {
    const b = freshBody(65);
    const go = (y: number, moving: boolean) => stepBody(b, { fit: FITNESS.normal, y, feelC: 12, clo: 1, moving, sleeping: false, play: 'real', dt: 60, thinAir: true });
    for (let i = 0; i < restH * 60; i++) go(2300, false);
    for (let i = 0; i < 300; i++) { b.thirst = 0.3; b.energy = 1500; go(2300 + (1476 * i) / 300, true); }
    return b.ams;
  };
  it('一気に登ると頭痛が出て、体を慣らすと軽くなる', () => {
    const fast = climb(0), slow = climb(1.5);
    expect(fast).toBeGreaterThan(35);
    expect(slow).toBeLessThan(fast * 0.65);
  });
});

describe('山の様子', () => {
  it('五合目より上にハイマツはなく、山頂のまわりは砂れきと岩', () => {
    expect([...t.ground].filter((g) => g === S.HAIMATSU).length).toBe(0);
    let green = 0;
    for (let i = 0; i < t.ground.length; i++) if (t.h[i] > 2800 && (t.ground[i] === S.FOREST || t.ground[i] === S.MEADOW)) green++;
    expect(green).toBe(0);
  });
  it('砂走りは下り道だけにある', () => {
    const at = (n: string) => { const p = placeByName(t, n)!; return groundAt(t, p.x, p.z); };
    expect(at('大砂走り').sand).toBe(true);
    expect(at('須走の砂走り').sand).toBe(true);
    for (const n of ['半蔵坊', '瀬戸館', '花小屋', '御来光山荘']) expect(at(n).sand, n).toBe(false);
  });
  it('砂走りは速く下れて、靴に砂がたまり、休むと出せる', () => {
    const run = (sand: boolean) => {
      const T = load();
      if (!sand) for (const tr of T.trails) for (const p of tr.pts) p.sand = false;
      const s = newGame({ terrain: T, stops: ['大砂走り', '大石茶屋', GOTEMBA], hazard: 0, quiet: true, startHour: 9, weather: 'clear' });
      s.auto = true;
      for (let i = 0; i < 1200; i++) step(s, NO_INPUT, 0.5);
      return s;
    };
    const a = run(true), b = run(false);
    expect(a.stats.dist).toBeGreaterThan(b.stats.dist * 1.2);
    expect(a.player.shoeSand!).toBeGreaterThan(10);
    step(a, { ...NO_INPUT, actions: ['rest'] }, 0.1);
    expect(a.player.shoeSand).toBe(0);
  });
  it('ご来光の前は、吉田・須走の山頂直下だけが混む', () => {
    const s = newGame({ terrain: load(), stops: yoshida.stops, quiet: true });
    const at = (n: string, h: number) => { const p = placeByName(s.terrain, n)!; s.player.x = p.x; s.player.z = p.z; s.player.y = p.y; s.clock = h; return sunriseJam(s); };
    expect(at('御来光館', 3.5)).toBe(true);
    expect(at('御来光館', 9)).toBe(false);
    expect(at('胸突山荘', 3.5)).toBe(false);
    expect(at('花小屋', 3.5)).toBe(false);
  });
  it('吉田の登山口は五合目', () => { expect(placeByName(t, YOSHIDA)!.kind).toBe('trailhead'); });
});
