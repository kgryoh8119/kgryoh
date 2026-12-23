// 小屋の予約（19-2）、引き返す時刻と途中で下りられる道（19-3）
import { describe, it, expect, beforeAll } from 'vitest';
import { appendFileSync, readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { newGame, NO_INPUT, step, type Action, type NewGameOptions } from '../src/sim/game.ts';
import { READY } from '../src/sim/app.ts';
import { planRoute, type Route } from '../src/sim/route.ts';
import { SEASONS } from '../src/sim/season.ts';
import { closeBookings, escapes, GAP_H, hutsOnRoute, quickestDown, suggestHuts, suggestTurn, turnResult } from '../src/sim/safety.ts';
import { COURSES } from '../src/sim/mountains.ts';
import { emptyCareer, settleCareer, type TripSummary } from '../src/sim/career.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);
const NAKA = '中房温泉（燕岳登山口）';
const routeOf = (names: string[]): Route => planRoute(t, names.map((n) => placeByName(t, n)!))!;
const game = (o: Partial<NewGameOptions> = {}) => {
  const s = newGame({ terrain: t, season: 'summer', stops: [NAKA, '燕岳', NAKA], startHour: 6, weather: 'clear', hazard: 0, quiet: true, prep: { ...READY }, money: 60000, ...o });
  s.autoQuake = false;
  return s;
};
type S = ReturnType<typeof game>;
const act = (s: S, a: Action) => step(s, { ...NO_INPUT, actions: [a] }, 0.05);
const run = (s: S, sec: number) => { for (let i = 0; i < sec * 10; i++) step(s, NO_INPUT, 0.1); };
const later = (s: S, h: number) => { s.day = Math.floor(h / 24); s.clock = h % 24; s.hours = h; };
const goTo = (s: S, name: string) => { const p = placeByName(t, name)!; s.player.x = p.x; s.player.z = p.z; run(s, 1); };

describe('山小屋の予約', () => {
  it('ルートの上の小屋だけを、歩く順に勧める', () => {
    const r = routeOf([NAKA, '燕岳', NAKA]);
    expect(hutsOnRoute(t, r, SEASONS.summer).map((q) => q.place.name)).toContain('燕山荘');
    expect(suggestHuts(t, r, SEASONS.summer, 6, 1)).toEqual(['燕山荘']);
  });
  it('予約して泊まると、予約なしより眠りが深い', () => {
    const q = (book: (string | null)[]) => {
      const s = game({ book }); goTo(s, '燕山荘'); later(s, 15); act(s, 'stay:lodge');
      const e = s.events.find((x) => x.type === 'sleep');
      return { quality: e && e.type === 'sleep' ? e.report.quality : -1, s };
    };
    const a = q(['燕山荘']), b = q([null]);
    expect(a.s.app.book![0].state).toBe('stayed');
    expect(b.quality).toBeGreaterThan(0);
    expect(a.quality).toBeGreaterThan(b.quality + 0.1);
    expect(b.s.log.some((l) => /次からは予約/.test(l.text))).toBe(true);
  });
  it('夕方に着いていないと小屋から電話が来る。取り消せば手帳に残らない', () => {
    const s = game({ book: ['燕山荘'] });
    goTo(s, '燕山荘'); later(s, 17.6); run(s, 3); // 電波のある稜線
    expect(s.log.some((l) => /燕山荘から電話/.test(l.text))).toBe(true);
    act(s, 'cancelHut');
    expect(s.app.book![0].state).toBe('cancelled');
    closeBookings(s);
    expect(s.app.book![0].state).toBe('cancelled');
  });
  it('連絡しないまま朝になると、泊まらなかった記録が手帳に残る', () => {
    const s = game({ book: ['燕山荘'] });
    later(s, 29); run(s, 3);
    expect(s.app.book![0].state).toBe('noshow');
  });
});

describe('引き返す時刻', () => {
  it('日帰りの勧める時刻は、着く予定より後で、昼すぎまで', () => {
    const r = routeOf([NAKA, '燕岳', NAKA]), q = suggestTurn(t, r, SEASONS.summer, 5, ['燕岳'], null)!;
    expect(q.place).toBe('燕岳');
    expect(q.at).toBeGreaterThan(8); expect(q.at).toBeLessThanOrEqual(13);
  });
  it('1 時間前と時刻が来たときに知らせ、引き返すと「守った」、進むと「過ぎて進んだ」', () => {
    const s = game({ turn: { place: '燕岳', at: 11 } });
    later(s, 10.2); run(s, 2);
    expect(s.log.some((l) => /引き返す時刻まで/.test(l.text))).toBe(true);
    later(s, 11.01); run(s, 2);
    expect(turnResult(s)).toBe('kept');
    s.stats.summits.push('燕岳'); run(s, 2);
    expect(turnResult(s)).toBe('pushed');
  });
  it('間に合えば知らせは出ない', () => {
    const s = game({ turn: { place: '燕岳', at: 11 } });
    s.stats.summits.push('燕岳'); run(s, 2); later(s, 12); run(s, 2);
    expect(s.app.turn!.state).toBe('reached'); expect(turnResult(s)).toBeNull();
  });
  it('守って引き返すと手帳に残り、経験値が増える', () => {
    const trip = { courseId: 'enzan', outcome: 'retreat', summits: [], season: 'summer', play: 'real', nights: [], walkHours: 4, ct: 7, endClock: 14, days: 1, slips: 0, slides: 0, rockHits: 0, maxKg: 8, zoneT: 0, helmetBad: 0, zones: [], animals: [], repelled: [], disturbed: 0, greeted: 0, helped: 0, photos: 0, sunrise: false, charaId: 'x', hazard: 0, party: 1 } as unknown as TripSummary;
    const a = emptyCareer(), b = emptyCareer();
    const ra = settleCareer(a, { ...trip, turnKept: true, noshow: ['燕山荘'] }), rb = settleCareer(b, trip);
    expect(a.turnKept).toBe(1); expect(a.noshow).toEqual(['燕山荘']); expect(ra.xp).toBeGreaterThan(rb.xp);
  });
});

describe('途中で下りられる道', () => {
  it('どの小屋からも、いちばん早く下りられる登山口が出る', () => {
    const q = quickestDown(t, placeByName(t, '燕山荘')!.x, placeByName(t, '燕山荘')!.z)!;
    expect(q.place.name).toBe(NAKA);
    // 湯俣の小屋からは、地図の外の高瀬ダムへ下りる
    const yu = quickestDown(t, placeByName(t, '晴嵐荘')!.x, placeByName(t, '晴嵐荘')!.z)!;
    expect(yu.place.name).toContain('高瀬ダム');
    expect(yu.h).toBeGreaterThan(2);
    expect(yu.h).toBeLessThan(3.5);
    for (const p of t.places.filter((k) => k.kind === 'hut')) { const d = quickestDown(t, p.x, p.z); expect(d, p.name).toBeTruthy(); expect(d!.h, p.name).toBeLessThan(17); }
  });
  it('大キレットは、下りる道のない区間として出る', () => {
    const out: string[] = [];
    for (const c of COURSES) {
      const stops = c.stops.map((n) => placeByName(t, n));
      if (stops.some((p) => !p)) continue;
      const r = planRoute(t, stops as NonNullable<(typeof stops)[0]>[]);
      if (!r) continue;
      const e = escapes(t, r);
      out.push(`${c.id} exits=${e.exits.map((x) => `${x.place.name}${x.h.toFixed(1)}`).join(',')} gaps=${e.gaps.map((g) => `${g.name} ${g.h.toFixed(1)}`).join(' / ')} huts=${suggestHuts(t, r, SEASONS.summer, c.start, c.nights, c.plan)} (${c.plan})`);
      for (const g of e.gaps) expect(g.h).toBeGreaterThanOrEqual(GAP_H);
    }
    if (process.env.DUMP) appendFileSync(process.env.DUMP, `${out.join('\n')}\n`);
    expect(out.length).toBeGreaterThan(10);
    const k = COURSES.find((c) => c.id === 'kiretto') ?? COURSES.find((c) => /大キレット/.test(c.name))!;
    const e = escapes(t, routeOf(k.stops));
    expect(e.gaps.map((g) => g.name)).toEqual(['南岳小屋〜北穂高小屋']);
    // 登って同じ道を下りるコースには出ない
    expect(escapes(t, routeOf([NAKA, '燕岳', NAKA])).gaps).toEqual([]);
  });
});
