// すれ違う登山者の顔ぶれと、困っている人への手助け（sim/folk.ts）
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, NO_INPUT, step, type Action, type NewGameOptions } from '../src/sim/game.ts';
import { KINDS, TROUBLES, crowdsOf, helpTarget, pickKind, pickTrouble, type NpcKind } from '../src/sim/folk.ts';
import { spawnNpc, stepNpcs } from '../src/sim/party.ts';
import { emptyCareer, settleCareer, type TripSummary } from '../src/sim/career.ts';
import type { RegionId } from '../src/sim/regions.ts';
import type { GameState } from '../src/sim/state.ts';

const load = (id: RegionId) => {
  const D = new URL(`../public/data/${id}/`, import.meta.url);
  return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
};
let alps: Terrain, takao: Terrain;
beforeAll(() => { alps = load('alps'); takao = load('takao'); });
const game = (t: Terrain, o: Partial<NewGameOptions> = {}) => newGame({ terrain: cloneTerrain(t), ...(t.region.id === 'takao' ? { stops: ['高尾山'] } : {}), weather: 'clear', startHour: 9, ...o } as NewGameOptions);
const count = (s: GameState, n = 3000) => { const c: Partial<Record<NpcKind, number>> = {}; for (let i = 0; i < n; i++) { const k = pickKind(s); c[k] = (c[k] ?? 0) + 1; } return c; };

describe('顔ぶれ', () => {
  it('夏の北アルプスでは、いろいろな人に会う。冬は経験者だけ', () => {
    const c = count(game(alps));
    for (const k of ['hiker', 'solo', 'tour', 'student', 'family', 'photo', 'porter', 'rescue', 'abroad', 'guide', 'runner'] as NpcKind[]) expect(c[k] ?? 0, k).toBeGreaterThan(10);
    const w = count(game(alps, { season: 'winter' }));
    for (const k of Object.keys(w) as NpcKind[]) expect(KINDS[k].winter, k).toBe(true);
  });
  it('高尾山は家族連れと観光の人が多い', () => {
    const s = game(takao), c = crowdsOf(takao)[0];
    s.player.x = c.x; s.player.z = c.z;
    const n = count(s);
    expect((n.family ?? 0) + (n.tourist ?? 0)).toBeGreaterThan(1200);
  });
  it('高尾山の山頂と駅に人だかりができ、離れると消える', () => {
    const s = game(takao);
    for (const c of crowdsOf(takao)) {
      s.npcs.length = 0;
      s.player.x = c.x; s.player.z = c.z;
      stepNpcs(s, 0.5);
      const st = s.npcs.filter((n) => n.still);
      expect(st.length, c.name).toBeGreaterThan(3);
      expect(st.every((n) => Math.hypot(n.x - c.x, n.z - c.z) < c.r + 2), c.name).toBe(true);
      s.player.x += 900;
      stepNpcs(s, 0.5);
      expect(s.npcs.filter((n) => n.still && Math.hypot(n.x - c.x, n.z - c.z) < c.r + 2).length).toBe(0);
    }
  });
});

describe('困っている人', () => {
  it('どの困りごとにも、できることと、分かることがある', () => {
    for (const d of TROUBLES) { expect(d.options.length).toBeGreaterThan(0); expect(d.options.some((q) => q.good), d.id).toBe(true); for (const q of d.options) expect(q.learn.length).toBeGreaterThan(15); }
    // 国の名前や人の属性では描かない
    expect(JSON.stringify(TROUBLES)).not.toMatch(/外国|海外|中国|韓国|欧米|女性|男性|老人|若者/);
  });
  it('続けては出ない・同じ困りごとは 1 回の山行で 1 度だけ・冬山には出ない', () => {
    const s = game(alps);
    s.troubleAt = s.hours;
    for (let i = 0; i < 300; i++) expect(pickTrouble(s, 'hiker')).toBeUndefined();
    s.troubleAt = undefined; s.stats.helpSeen = ['sneaker'];
    for (let i = 0; i < 600; i++) expect(pickTrouble(s, 'hiker')).not.toBe('sneaker');
    const w = game(alps, { season: 'winter' });
    for (let i = 0; i < 300; i++) expect(pickTrouble(w, 'hiker')).toBeUndefined();
  });
  it('水を分けると、自分の水が減って、相手は歩きだす。2 度は数えない', () => {
    const s = game(alps);
    s.npcs.length = 0; spawnNpc(s, { ahead: 5, kind: 'hiker', trouble: 'nowater' });
    const n = s.npcs[0];
    expect(n).toBeDefined();
    n.x = s.player.x + 2; n.z = s.player.z;
    expect(helpTarget(s)).toBe(n);
    s.gear.n.water = 2;
    step(s, { ...NO_INPUT, actions: ['help:water' as Action] }, 0.01);
    expect(s.gear.n.water).toBeCloseTo(1.5, 1); expect(s.stats.helped).toBe(1); expect(n.wait).toBeLessThan(10); expect(helpTarget(s)).toBeNull();
    step(s, { ...NO_INPUT, actions: ['help:water' as Action] }, 0.01);
    expect(s.stats.helped).toBe(1);
  });
  it('道を外れている人は道の横にいて、声をかけると道へ戻る', () => {
    const s = game(alps);
    s.npcs.length = 0; spawnNpc(s, { ahead: 8, kind: 'hiker', trouble: 'offtrail' });
    const n = s.npcs[0];
    for (let i = 0; i < 10; i++) stepNpcs(s, 0.5);
    expect(n.aside).toBeGreaterThan(2);
    n.helped = true; n.wait = 0;
    for (let i = 0; i < 20; i++) stepNpcs(s, 0.5);
    expect(Math.abs(n.aside)).toBeLessThan(1.7);
  });
  it('自分の分が足りないときは分けられない', () => {
    const s = game(alps);
    s.npcs.length = 0; spawnNpc(s, { ahead: 5, kind: 'hiker', trouble: 'nowater' });
    s.npcs[0].x = s.player.x; s.npcs[0].z = s.player.z + 1; s.gear.n.water = 0.4;
    step(s, { ...NO_INPUT, actions: ['help:water' as Action] }, 0.01);
    expect(s.stats.helped ?? 0).toBe(0); expect(s.gear.n.water).toBeCloseTo(0.4, 1);
  });
  it('手を貸すと勲章、5 回で山岳救助隊とのコネ', () => {
    const cr = emptyCareer();
    const t = { courseId: null, outcome: 'full', summits: ['燕岳'], season: 'summer', play: 'real', nights: [], walkHours: 5, ct: 5, endClock: 14, days: 1, slips: 0, slides: 0, rockHits: 0, maxKg: 8, zoneT: 0, helmetBad: 0, zones: [], animals: [], repelled: [], disturbed: 0, greeted: 0, photos: 0, sunrise: null, charaId: 'salaryman', hazard: 1, party: 1, helped: 5 } as unknown as TripSummary;
    const r = settleCareer(cr, t);
    expect(r.medals).toContain('helper'); expect(r.conns).toContain('rescue');
  });
});
