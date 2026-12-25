// 池と沢の、季節で変わる水（sim/water.ts）：水の量・大雨のあと・池の氷・滝の氷・雪の穴
import { describe, expect, it } from 'vitest';
import { azusaShore } from '../src/sim/azusa.ts';
import { dayOfYear } from '../src/sim/season.ts';
import { creekFlow, creekOpen, fallIce, flowNow, flowOf, iceOf, rainStep, springFed, waterOf } from '../src/sim/water.ts';

const at = (m: number, d = 15) => dayOfYear(m, d);
describe('季節で変わる水', () => {
  it('沢の水は、雪解けと梅雨に多く、真冬は少ない。日ごとに急に変わらない', () => {
    expect(flowOf('alps', at(6))).toBeCloseTo(1.8, 1);
    expect(flowOf('alps', at(2))).toBeCloseTo(0.4, 1);
    expect(flowOf('takao', at(9))).toBeCloseTo(1.3, 1);
    for (const r of ['alps', 'tanigawa', 'takao', 'tanzawa', 'fuji']) for (let d = 1; d <= 400; d++) {
      expect(flowOf(r, d)).toBeGreaterThan(0.35);
      expect(Math.abs(flowOf(r, d + 1) - flowOf(r, d))).toBeLessThan(0.05);
    }
  });
  it('大雨のあとは 1.8 倍で、2 日ほどで戻る。小雨では変わらない', () => {
    const w = waterOf('alps', at(8), rainStep(55));
    expect(flowNow(w) / w.base).toBeCloseTo(1.8, 2);
    expect(rainStep(4)).toBe(0);
    expect(rainStep(55 * Math.exp(-2))).toBe(0);
  });
  it('池の氷：12 月 15 日から張り、1 月 5 日に全面、3 月 20 日から割れて 4 月 5 日に消える', () => {
    expect(iceOf(at(12, 14)).ice).toBe(0);
    expect(iceOf(at(12, 25)).ice).toBeGreaterThan(0.3);
    expect(iceOf(at(1, 5)).ice).toBe(1);
    expect(iceOf(365 + 5).ice).toBe(1);
    expect(iceOf(at(3, 28))).toMatchObject({ melt: true });
    expect(iceOf(at(4, 5)).ice).toBe(0);
    expect(iceOf(at(8)).ice).toBe(0);
  });
  it('滝の氷は 1〜2 月の寒い所だけ。低い山の滝は半分まで', () => {
    expect(fallIce('alps', at(1, 25), -5)).toBe(1);
    expect(fallIce('alps', at(5), -5)).toBe(0);
    expect(fallIce('takao', at(1, 25), 8)).toBe(0);
    expect(fallIce('tanzawa', at(1, 25), -9)).toBeLessThanOrEqual(0.5);
  });
  it('雪の下の沢：0.8 m より深いと見えず、浅ければ見え、間は所々に穴があく。湧き水の沢は減らない', () => {
    expect(creekOpen(0.9, 1)).toBe(false);
    expect(creekOpen(0.2, 0)).toBe(true);
    expect([0.1, 0.9].map((k) => creekOpen(0.55, k))).toEqual([false, true]);
    expect(springFed('alps', 6900, 19300)).toBe(true);
    expect(creekFlow('alps', waterOf('alps', at(2)), 6900, 19300)).toBe(1);
    expect(creekFlow('alps', waterOf('alps', at(2)), 8000, 12000)).toBeLessThan(0.5);
  });
  it('梓川の水面は、水の多さで広くも細くもなり、川原と岸の合計は変わらない', () => {
    let low = 0, mid = 0, high = 0;
    for (let x = 7000; x < 9500; x += 5) for (let z = 18900; z < 19700; z += 5) {
      const a = azusaShore(x, z, 1, -0.18), b = azusaShore(x, z), c = azusaShore(x, z, 1, 0.2);
      if (!a || !b || !c) continue;
      low += a.water; mid += b.water; high += c.water;
      expect(a.water + a.gravel).toBeCloseTo(b.water + b.gravel, 6);
    }
    expect(low).toBeLessThan(mid * 0.95);
    expect(low).toBeGreaterThan(mid * 0.5);
    expect(high).toBeGreaterThan(mid);
  });
});
