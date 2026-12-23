// 惑星の位置。正しい値は、天文計算のプログラム ephem 4.2.1 で出した J2000 の赤経・赤緯と等級
import { describe, it, expect } from 'vitest';
import { duskElev, eveningStar, planetNear, planetsAt, type PlanetId } from '../src/sim/planets.ts';
import { applyM, eqToLocal, eqVec, localSidereal } from '../src/sim/stars.ts';
import { dayOfYear } from '../src/sim/season.ts';

const at = (id: PlanetId, y: number, m: number, d: number, h: number) => planetsAt(dayOfYear(m, d), h, y - 2026).find((p) => p.id === id)!;
const off = (a: number[], b: number[]) => (Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180) / Math.PI;

describe('惑星の位置', () => {
  it('2026 年の夏と冬の位置と明るさが、別の天文計算と合う', () => {
    for (const [id, m, d, h, ra, dec, mag] of REF) {
      const p = at(id, 2026, m, d, h);
      expect(off(p.eq, eqVec(ra, dec)), `${id} ${m}/${d}`).toBeLessThan(0.2);
      expect(Math.abs(p.mag - mag), `${id} の明るさ`).toBeLessThan(0.5);
    }
  });
  it('明るいほど早く見え始め、金星は 2 等の星より先に見える', () => {
    expect(duskElev(-4.2)).toBeGreaterThan(duskElev(-2));
    expect(duskElev(-2)).toBeGreaterThan(duskElev(1));
    expect(duskElev(-4.2)).toBeLessThan(0);
  });
  it('2026 年 8 月 5 日の夕方、一番星は西の空の金星。昼と真夜中には出さない', () => {
    const doy = dayOfYear(8, 5), p = eveningStar(doy, 19.3, 0, -4.5);
    expect(p?.name).toBe('金星');
    expect(p!.v[0]).toBeLessThan(0);
    expect(eveningStar(doy, 15, 0, 40)).toBeNull();
  });
  it('惑星を画面のまん中にとらえると見つかる。離れていると見つからない', () => {
    const doy = dayOfYear(8, 5), M = eqToLocal(localSidereal(doy, 19.3)), v = applyM(M, at('venus', 2026, 8, 5, 19.3).eq);
    expect(planetNear(doy, 19.3, 0, M, v)?.id).toBe('venus');
    expect(planetNear(doy, 19.3, 0, M, [v[0], v[1], -v[2]])).toBeNull();
  });
});
/** 惑星・月・日・時（日本時間）・赤経（時）・赤緯（度）・等級 */
const REF: [PlanetId, number, number, number, number, number, number][] = [
  ['venus', 8, 5, 20, 11.8832, 0.306, -4.18],
  ['mars', 8, 5, 20, 5.6872, 23.519, 1.29],
  ['jupiter', 8, 5, 20, 8.6745, 18.840, -1.64],
  ['saturn', 8, 5, 20, 0.9430, 3.287, 0.61],
  ['venus', 12, 30, 22, 15.3432, -14.919, -4.30],
  ['mars', 12, 30, 22, 10.8081, 11.064, -0.08],
  ['jupiter', 12, 30, 22, 9.9139, 13.671, -2.25],
  ['saturn', 12, 30, 22, 0.5484, 0.870, 0.84],
  ['venus', 5, 1, 4, 4.3819, 22.464, -3.84],
  ['mars', 5, 1, 4, 0.9963, 5.416, 1.22],
  ['jupiter', 5, 1, 4, 7.3409, 22.543, -1.88],
  ['saturn', 5, 1, 4, 0.5934, 1.475, 0.91],
];
