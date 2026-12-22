// 小槍（11-2）：登る条件、ガイドと登って踊って懸垂下降で戻る、外れるとロープで止まる、天気で中止
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step, NO_INPUT, type Action } from '../src/sim/game.ts';
import { koyariNeeds, koyariRail, KOYARI_FEE, KOYARI_HUT, railAt } from '../src/sim/koyari.ts';
import { forceWeather } from '../src/sim/weather.ts';
import { emptyCareer, settleCareer, type TripSummary } from '../src/sim/career.ts';
import type { GameState } from '../src/sim/state.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 90000);

function make(o: { season?: 'summer' | 'winter'; party?: number } = {}): GameState {
  const s = newGame({ terrain: cloneTerrain(t), stops: [KOYARI_HUT], startHour: 8, weather: 'clear', season: o.season ?? 'summer', seed: 11, hazard: 0, money: 50000, quiet: true, partySize: o.party ?? 1 });
  s.autoQuake = false; s.checkedIn = KOYARI_HUT; s.off.exp.rock = 4000; s.timeScale = 10;
  return s;
}
const act = (s: GameState, ...a: Action[]) => step(s, { ...NO_INPUT, actions: a }, 0.05);
/** 今の段階が変わるまで進める */
function run(s: GameState, sec = 400) { const st = s.koyari?.stage; for (let i = 0; i < sec * 20 && s.koyari?.stage === st; i++) { if (!s.auto && st !== 'top') act(s, 'auto'); step(s, NO_INPUT, 0.05); } }

describe('小槍', () => {
  it('道：ヘリポートの脇から取り付き、頂上へ。懸垂下降は 40 m を超える', () => {
    const r = koyariRail(t)!;
    expect(r.top[1]).toBeGreaterThan(3139);
    expect(r.top[1] - railAt(r.up, r.foot).y).toBeGreaterThan(27);
    expect(r.top[1] - r.up[0][1]).toBeGreaterThan(50);
    expect(r.downLen).toBeGreaterThan(38);
    expect(Math.hypot(r.down[r.down.length - 1][0] - railAt(r.up, r.foot).x, r.down[r.down.length - 1][2] - railAt(r.up, r.foot).z)).toBeLessThan(1);
  });
  it('条件：泊まっていない・冬・技術不足・お金不足では登れない', () => {
    const s = make();
    expect(koyariNeeds(s, false).filter((q) => !q.ok)).toEqual([]);
    s.checkedIn = null; s.off.exp.rock = 0; s.player.money = 100;
    expect(koyariNeeds(s, false).filter((q) => !q.ok).length).toBe(3);
    act(s, 'koyari:guide');
    expect(s.koyari).toBeNull();
    expect(koyariNeeds(make({ season: 'winter' }), false).some((q) => !q.ok && q.text.includes('雪'))).toBe(true);
    expect(koyariNeeds(make(), true).filter((q) => !q.ok).length).toBeGreaterThanOrEqual(3);
  });
  it('ガイドと登り、踊って、懸垂下降で戻る', () => {
    const s = make(), h0 = s.hours, m0 = s.player.money;
    act(s, 'koyari:guide');
    expect(s.koyari?.stage).toBe('go');
    expect(m0 - s.player.money).toBe(KOYARI_FEE);
    act(s, 'bivouac');
    expect(s.player.mode).toBe('walk');
    run(s); expect(s.koyari?.stage).toBe('up');
    run(s); expect(s.koyari?.stage).toBe('top');
    expect(s.stats.summits).not.toContain('槍ヶ岳');
    act(s, 'koyari:dance'); act(s, 'koyari:rappel');
    expect(s.koyari?.stage).toBe('down');
    run(s); expect(s.koyari?.stage).toBe('back');
    run(s); expect(s.koyari).toBeNull();
    expect(s.stats.koyari).toMatchObject({ top: true, down: true, dance: true });
    expect(s.hours - h0).toBeGreaterThan(1.2); expect(s.hours - h0).toBeLessThan(2.6);
    expect(s.player.lost).toBe(false); expect(s.player.hp).toBeGreaterThan(70);
  });
  it('横へ外れると落ち、ロープで止まる。速すぎる懸垂下降も止まる', () => {
    const s = make(); s.timeScale = 1;
    act(s, 'koyari:guide'); s.koyari!.stage = 'up'; s.koyari!.pend = 0;
    const r = koyariRail(t)!; s.koyari!.u = r.foot + 8;
    const q = railAt(r.up, s.koyari!.u), hp = s.player.hp;
    for (let i = 0; i < 400 && !s.koyari!.falls; i++) step(s, { ...NO_INPUT, mx: -q.dz, mz: q.dx }, 0.05);
    expect(s.koyari!.falls).toBe(1);
    expect(s.player.hp).toBeLessThan(hp); expect(s.player.hp).toBeGreaterThan(60);
    Object.assign(s.koyari!, { stage: 'down', u: 0, falls: 0, lat: 0 }); s.player.gasp = 0;
    for (let i = 0; i < 1200 && !s.koyari!.falls; i++) { const d = railAt(r.down, s.koyari!.u); step(s, { ...NO_INPUT, mx: d.dx, mz: d.dz }, 0.05); }
    expect(s.koyari!.falls).toBe(1);
  });
  it('雨が降ると、途中で中止して山荘へ戻る', () => {
    const s = make();
    act(s, 'koyari:guide');
    forceWeather(s.weather, 'rain', s.hours);
    for (let i = 0; i < 4000 && s.koyari?.stage === 'go'; i++) { if (!s.auto) act(s, 'auto'); step(s, NO_INPUT, 0.05); }
    expect(s.koyari?.stage === 'back' || s.koyari === null).toBe(true);
    expect(s.stats.koyari?.top).toBeFalsy();
  });
  it('勲章：岩登りと、小槍のアルペン踊り（ジャンダルム越えより少し下）', () => {
    const trip = { courseId: null, outcome: 'full', summits: ['槍ヶ岳'], season: 'summer', play: 'real', nights: [], walkHours: 5, ct: 5, endClock: 14, days: 2, slips: 0, slides: 0, rockHits: 0, maxKg: 8, zoneT: 0, helmetBad: 0, zones: [], animals: [], repelled: [], disturbed: 0, greeted: 0, photos: 0, sunrise: null, charaId: 'office', hazard: 1, party: 1, koyari: { down: true, dance: true } } as unknown as TripSummary;
    expect(settleCareer(emptyCareer(), trip).medals).toEqual(expect.arrayContaining(['rock', 'koyari']));
    expect(settleCareer(emptyCareer(), { ...trip, koyari: undefined }).medals).not.toContain('rock');
  });
});
