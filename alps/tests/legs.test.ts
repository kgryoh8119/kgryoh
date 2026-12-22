// 長い下りの膝・翌日の筋肉痛・靴擦れ（legs.ts、指示書 10-11）
import { describe, expect, it } from 'vitest';
import { careFoot, HOT, KNEE_ACHE, kneeRate, legNotes, legsMoved, legsRest, legsSlept, legsSpeed, legsTired, newLegs, rubRate } from '../src/sim/legs.ts';
import type { GameState } from '../src/sim/state.ts';

const game = (o: { poles?: boolean; kit?: boolean; walk?: number; skills?: string[] } = {}) => ({
  play: 'real', sandbox: false, legs: newLegs(), env: { snow: 0 }, stats: { dist: 0 },
  gear: { n: { poles: o.poles ? 1 : 0, firstaid: o.kit === false ? 0 : 1 } },
  player: { kg: 65, wet: 0, pace: 'normal', careful: false, moving: true, fit: { exp: { walk: o.walk ?? 0 }, skills: o.skills ?? [] } },
}) as unknown as GameState;
const log: string[] = [];
const say = ((_: GameState, t: string) => { log.push(t); }) as never;
/** 勾配 g で m（m）歩く */
const walk = (s: GameState, m: number, g: number, kg = 9) => { for (let d = 0; d < m; d += 5) { legsMoved(s, 5, g, kg, say); s.stats.dist += 5; } };

describe('膝', () => {
  it('下りだけで増え、ストックで軽く、重い荷物・急な下りで重くなる', () => {
    expect(kneeRate(0.3, 9, false)).toBe(0); expect(kneeRate(-0.03, 9, false)).toBe(0);
    expect(kneeRate(-0.3, 9, true)).toBeLessThan(kneeRate(-0.3, 9, false));
    expect(kneeRate(-0.3, 18, false)).toBeGreaterThan(kneeRate(-0.3, 9, false));
    expect(kneeRate(-0.6, 9, false)).toBeGreaterThan(kneeRate(-0.3, 9, false));
    expect(kneeRate(-0.3, 9, false, true)).toBeLessThan(kneeRate(-0.3, 9, false));
  });
  it('大倉尾根ほどの下り（標高差 1,200 m）：ストックがなければ膝が笑い、あれば間に合う。慣れた人は軽い', () => {
    const a = game(), b = game({ poles: true }), c = game({ walk: 400_000 });
    for (const s of [a, b, c]) walk(s, 6000, -0.2);
    expect(a.legs.knee).toBeGreaterThan(KNEE_ACHE - 3); expect(b.legs.knee).toBeLessThan(KNEE_ACHE); expect(c.legs.knee).toBeLessThan(a.legs.knee * 0.75);
  });
  it('痛むと下りだけ遅く、滑りやすくなり、休むと引く', () => {
    const s = game(); walk(s, 6000, -0.35);
    expect(legsSpeed(s, -0.3)).toBeLessThan(0.95); expect(legsSpeed(s, 0.2)).toBe(1);
    expect(legsTired(s, true)).toBeGreaterThan(0.2); expect(legsTired(s, false)).toBe(0);
    expect(legNotes(s).join()).toMatch(/膝/);
    const k = s.legs.knee; for (let i = 0; i < 60; i++) legsRest(s, 60, true);
    expect(s.legs.knee).toBeLessThan(k - 12);
  });
});
describe('筋肉痛と靴擦れ', () => {
  it('よく下った日の次の朝は筋肉痛。登っただけの日はならない。もう 1 晩で軽くなる', () => {
    const s = game(), u = game(); walk(s, 6000, -0.3); walk(u, 6000, 0.3);
    expect(legsSlept(s, 0.8)).toMatch(/筋肉痛/); expect(legsSlept(u, 0.8)).toBeNull();
    const q = s.legs.sore; expect(q).toBeGreaterThan(0.3); expect(legsSpeed(s, -0.2)).toBeLessThan(1);
    legsSlept(s, 0.8); expect(s.legs.sore).toBeLessThan(q * 0.5);
  });
  it('慣れない靴・ぬれた足でこすれ、熱いうちにテープを貼れば水ぶくれにならない', () => {
    expect(rubRate({ wet: 1, fresh: false, down: false, kg: 9 })).toBeGreaterThan(2 * rubRate({ wet: 0, fresh: false, down: false, kg: 9 }));
    expect(rubRate({ wet: 0, fresh: true, down: false, kg: 9 })).toBeGreaterThan(rubRate({ wet: 0, fresh: false, down: false, kg: 9 }));
    const s = game(); s.player.wet = 0.8;
    while (s.legs.rub < HOT) walk(s, 100, 0);
    expect(log.at(-1)).toMatch(/かかと/);
    expect(careFoot(s).ok).toBe(true); expect(s.legs.rub).toBeLessThan(10); expect(s.legs.blister).toBe(0);
    walk(s, 40_000, 0); expect(s.legs.blister).toBe(1);
    const v = legsSpeed(s, 0); careFoot(s); expect(s.legs.blister).toBe(2); expect(legsSpeed(s, 0)).toBeGreaterThan(v);
  });
  it('ゴリラとクマの足には起こらない。無疲労モードでも起こらない', () => {
    const g = game({ skills: ['gorilla'] }), n = game(); (n as { play: string }).play = 'nofatigue';
    for (const s of [g, n]) { walk(s, 8000, -0.4); expect(s.legs).toEqual(newLegs()); }
  });
});
