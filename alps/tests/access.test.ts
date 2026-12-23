import { expect, test } from 'vitest';
import { homeFrom, spaAt, wayFor, waysTo } from '../src/sim/access.ts';
import { COURSES } from '../src/sim/mountains.ts';
import { SEASON_ORDER } from '../src/sim/season.ts';

const K = '上高地バスターミナル';
test('上高地：車はなく、5 時の開門より前に歩き出すには前泊がいる。冬は歩いて入る', () => {
  expect(waysTo(K, 'summer').some((w) => w.id === 'car')).toBe(false);
  expect(wayFor(K, 'summer', 4).id).toBe('stay');
  expect(wayFor(K, 'summer', 4, 'bus').id).toBe('stay');
  expect(wayFor(K, 'summer', 6).id).toBe('bus');
  expect(wayFor(K, 'summer', 6, 'night').id).toBe('night');
  expect(waysTo(K, 'winter').map((w) => w.id)).toEqual(['walk']);
});
test('どのコース・季節でも、決まった出発時刻に使える乗り物がある', () => {
  for (const c of COURSES) for (const s of SEASON_ORDER) expect(wayFor(c.stops[0], s, c.start), c.id).toBeTruthy();
});
test('帰り：最終バス・タクシー・もう 1 泊。上高地のほかは何も起こらない', () => {
  expect(homeFrom(K, 'summer', 14)!.yen).toBe(0);
  expect(homeFrom(K, 'summer', 19.5)!.text).toContain('タクシー');
  expect(homeFrom(K, 'autumn', 19.5)!.text).toContain('もう 1 泊');
  expect(homeFrom(K, 'winter', 14)!.text).toContain('歩いて');
  expect(homeFrom('中房温泉（燕岳登山口）', 'summer', 22)).toBeNull();
  // 中房温泉への県道も冬は通行止め（宮城ゲートから 12.2 km）
  const N = '中房温泉（燕岳登山口）';
  expect(waysTo(N, 'winter').map((w) => w.id)).toEqual(['walk']);
  expect(waysTo(N, 'winter')[0].note).toContain('宮城ゲート');
  expect(waysTo(N, 'spring').some((w) => w.id === 'car')).toBe(true);
  expect(homeFrom(N, 'winter', 14)!.text).toContain('歩いて');
  // 一ノ沢・三股への林道も冬は通行止め。新穂高は冬も車とバスで入れる
  for (const [head, gate] of [['一ノ沢登山口', '入口のゲート'], ['三股登山口', '須砂渡']]) {
    expect(waysTo(head, 'winter').map((w) => w.id)).toEqual(['walk']);
    expect(waysTo(head, 'winter')[0].note).toContain(gate);
    expect(homeFrom(head, 'winter', 14)!.text).toContain(gate);
    for (const s of ['spring', 'summer', 'autumn'] as const) { expect(waysTo(head, s).some((w) => w.id === 'car')).toBe(true); expect(homeFrom(head, s, 14)).toBeNull(); }
  }
  expect(waysTo('新穂高温泉', 'winter').map((w) => w.id)).toEqual(['car', 'bus']);
  expect(waysTo('新穂高温泉', 'winter')[0].note).not.toBe(waysTo('新穂高温泉', 'summer')[0].note);
  expect(spaAt('中房温泉（燕岳登山口）', 'alps').name).toContain('中房');
});
