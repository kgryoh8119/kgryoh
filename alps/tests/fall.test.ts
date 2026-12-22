// 秋の進み方（指示書 13-4）：日付と標高で、色づき・見頃・落葉が変わる
import { expect, test } from 'vitest';
import { FALLS, SEASONS, dateText, fallAt, withFall, type Fall } from '../src/sim/season.ts';
import { hutOpen, HUTS } from '../src/sim/huts.ts';
import { leafCrowd } from '../src/sim/folk.ts';

const se = (f: Fall) => withFall(SEASONS.autumn, f);

test('涸沢（2,300 m）は 9 月中旬に色づき始め、10 月上旬が見頃、中旬には散る。山肌を下りていく', () => {
  const at = (f: Fall, y: number) => fallAt(se(f), y);
  expect(at(0, 2300).turn).toBeGreaterThan(0);
  expect(at(0, 2300).turn).toBeLessThan(0.5);
  expect(at(1, 2300).turn).toBeGreaterThan(0.95);
  expect(at(1, 2300).drop).toBeLessThan(0.1);
  expect(at(2, 2300).drop).toBeGreaterThan(0.6);
  // 1,700 m の森は、10 月上旬はまだ途中で、中旬が見頃
  expect(at(1, 1700).turn).toBeLessThan(0.75);
  expect(at(2, 1700).turn).toBeGreaterThan(0.95);
  expect(at(2, 1700).drop).toBeLessThan(0.1);
  // 11 月 1 日の上高地（1,500 m）のカラマツは金色で、まだ落ちていない
  expect(fallAt(se(3), 1500, 12).turn).toBeGreaterThan(0.9);
  expect(fallAt(se(3), 1500, 12).drop).toBeLessThan(0.3);
  // 秋のほかは 0
  expect(fallAt(SEASONS.summer, 2300)).toEqual({ turn: 0, drop: 0 });
});

test('日付が変わると、閉まる小屋・雪・混み方も変わる', () => {
  expect(FALLS.map((_, i) => dateText(se(i as Fall), 0))).toEqual(['9月15日', '10月3日', '10月18日', '11月1日']);
  const open = (f: Fall) => HUTS.filter((h) => h.lodge && hutOpen(h, se(f).month, se(f).day)).length;
  expect(open(0)).toBeGreaterThanOrEqual(open(1));
  expect(open(1)).toBeGreaterThan(open(2));
  expect(open(2)).toBeGreaterThan(open(3));
  expect(se(3).icy).toBe(true);
  expect(Number.isFinite(se(1).snowline)).toBe(false);
  // 見頃の週末は涸沢が混む
  expect(leafCrowd(se(0), 0)).toBe(0);
  expect(Math.max(...[0, 1, 2, 3, 4, 5, 6].map((d) => leafCrowd(se(1), d)))).toBeGreaterThan(2);
});
