// 混雑：曜日・連休、穂先のハシゴ待ち、テント場の満杯（crowd.ts、指示書 10-7）
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { dayOf, nightMul, queueGate, queueMin, queueShape, stepQueue, tentFull, tentFullAt, weekOf, weekOfDate } from '../src/sim/crowd.ts';
import { newGame, NO_INPUT, step } from '../src/sim/game.ts';
import { makeLoadout } from '../src/sim/gear.ts';
import { SEASONS } from '../src/sim/season.ts';

let t: Terrain;
const D = new URL('../public/data/alps/', import.meta.url);
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 90000);
const summer = (p?: 'week' | 'end' | 'holiday') => ({ ...SEASONS.summer, week: weekOf(p) });

describe('曜日と連休', () => {
  it('平日・週末・3 連休を選べる。選ばなければ暦どおり（ゴールデンウィークとお盆は連休）', () => {
    expect([0, 1, 4, 5].map((d) => dayOf(summer('week'), d).kind)).toEqual(['week', 'week', 'end', 'end']);
    expect([0, 1, 2].map((d) => dayOf(summer('end'), d).off)).toEqual([true, true, false]);
    expect([0, 1, 2, 3].map((d) => dayOf(summer('holiday'), d).kind)).toEqual(['holiday', 'holiday', 'holiday', 'week']);
    expect(dayOf(SEASONS.spring, 0).kind).toBe('holiday');
    expect(dayOf({ ...summer(), day: 12 }, 0).kind).toBe('holiday');
  });
  it('本当の日付の曜日（2026 年 8 月 8 日は土曜日）', () => { expect(weekOfDate('2026-08-08').dow).toBe(5); expect(weekOfDate('2026-12-21').dow).toBe(0); });
  it('次の日も休みの夜がいちばん混む', () => { const h = summer('holiday'); expect(nightMul(h, 0)).toBeGreaterThan(nightMul(h, 2)); expect(nightMul(summer('week'), 0)).toBeLessThan(1); });
});

describe('テント場', () => {
  it('連休は昼、週末は 14 時に埋まり、平日と日曜の夜は埋まらない。ほかの小屋は埋まらない', () => {
    expect([tentFullAt(summer('holiday'), 0), tentFullAt(summer('end'), 0), tentFullAt(summer('end'), 1), tentFullAt(summer('week'), 0)]).toEqual([12, 14, null, null]);
    const s = newGame({ terrain: t, stops: ['槍ヶ岳山荘'], startHour: 13, dayPick: 'holiday', quiet: true });
    expect(tentFull(s, '槍ヶ岳山荘')).toBe(true); expect(tentFull(s, '殺生ヒュッテ')).toBe(false);
  });
  it('満杯のときは張れず、お金も時間もかからない', () => {
    const s = newGame({ terrain: t, stops: ['槍ヶ岳山荘'], startHour: 13, dayPick: 'holiday', quiet: true, weather: 'clear' });
    s.gear = makeLoadout({ tent: 1, sleeping: 1 }, 60); step(s, NO_INPUT, 0.05);
    const m = s.player.money;
    step(s, { ...NO_INPUT, actions: ['stay:tent'] }, 0.05);
    expect(s.player.money).toBe(m); expect(s.day).toBe(0);
    expect(s.log.some((l) => /満杯.*殺生ヒュッテ/.test(l.text))).toBe(true);
  });
});

describe('穂先のハシゴ待ち', () => {
  it('連休の昼は往復で 1 時間あまり余計にかかり、早朝・平日・雨の日は少ない', () => {
    const at = (p: 'week' | 'end' | 'holiday', h: number, sky = 'clear') => { const q = queueMin(summer(p), 0, h, sky); return q.up + q.down; };
    expect(at('holiday', 11)).toBeGreaterThan(60); expect(at('holiday', 6)).toBeLessThan(15); expect(at('week', 11)).toBeLessThan(8); expect(at('holiday', 11, 'rain')).toBeLessThan(10);
    expect(queueMin(SEASONS.winter, 0, 11, 'clear').up).toBe(0); expect(queueShape(2)).toBe(0); expect(queueShape(20)).toBe(0);
  });
  it('取り付きで列に並び、列が進んで順番が来る。離れると列はなくなる', () => {
    const s = newGame({ terrain: t, stops: ['槍ヶ岳山荘', '槍ヶ岳', '槍ヶ岳山荘'], startHour: 10, dayPick: 'holiday', weather: 'clear', seed: 5 });
    s.auto = true;
    for (let i = 0; i < 30 * 120 && !s.queue; i++) step(s, NO_INPUT, 1 / 30);
    expect(s.queue?.at).toBe(0);
    const line = () => s.npcs.filter((n) => n.queue);
    expect(line().length).toBeGreaterThan(6);
    // 列の人は、自分より先に間をあけて並ぶ
    const d = line().map((n) => Math.hypot(n.x - s.player.x, n.z - s.player.z));
    for (let k = 1; k < d.length; k++) expect(Math.abs(d[k - 1] - d[k])).toBeGreaterThan(0.6);
    const x0 = s.player.x, z0 = s.player.z, left = s.queue!.left, n0 = line().length;
    for (let i = 0; i < 30 * 12; i++) step(s, NO_INPUT, 1 / 30);
    expect(s.queue!.left).toBeLessThan(left - 300); expect(line().length).toBeLessThan(n0); expect(s.player.blocked ?? '順番').toMatch(/順番/);
    expect(Math.hypot(s.player.x - x0, s.player.z - z0)).toBeLessThan(8);
    // 小屋へ戻ると、列を離れたことになる
    const hut = placeByName(t, '槍ヶ岳山荘')!; s.player.x = hut.x; s.player.z = hut.z;
    stepQueue(s, 1); expect(s.queue).toBeNull(); expect(line().length).toBe(0);
    expect(queueGate(s, 1, 0)).toBeNull();
  });
});
