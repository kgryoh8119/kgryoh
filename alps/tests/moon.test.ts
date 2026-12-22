// 月・空の暗さ・流星（15-6・15-7）と、音の字幕の向き（15-4）
import { describe, it, expect } from 'vitest';
import { glare, hutLit, limitMag, meteorRate, moonAt, moonlight, NIGHT, nightDamp } from '../src/sim/moon.ts';
import { sideOf } from '../src/ui/cues.ts';

const doy = (m: number, d: number) => Math.round((Date.UTC(2026, m - 1, d) - Date.UTC(2026, 0, 1)) / 864e5) + 1;
describe('月', () => {
  it('2026 年 8 月 13 日 2:37 の新月（皆既日食）と、8 月 28 日 13:18 の満月（部分月食）に合う', () => {
    expect(moonAt(doy(8, 13), 2.6).lit).toBeLessThan(0.003);
    expect(moonAt(doy(8, 28), 13.3).lit).toBeGreaterThan(0.997);
  });
  it('満月は日の入りのころ東から出て、真夜中に高い', () => {
    const a = moonAt(doy(8, 28), 18.5), b = moonAt(doy(8, 28), 24);
    expect(Math.abs(a.alt)).toBeLessThan(12);
    expect(a.v[0]).toBeGreaterThan(0.8);
    expect(b.alt).toBeGreaterThan(25);
    expect(moonlight(b)).toBeGreaterThan(0.6);
    expect(moonlight({ alt: -5, lit: 1 })).toBe(0);
  });
  it('年を変えると、同じ日でも満ち欠けが変わる', () => {
    const lits = Array.from({ length: 19 }, (_, y) => moonAt(217, 21, undefined, y).lit);
    expect(Math.max(...lits)).toBeGreaterThan(0.9);
    expect(Math.min(...lits)).toBeLessThan(0.1);
  });
});
describe('空の暗さと流星', () => {
  it('高尾 → 丹沢 → 谷川岳 → 北アルプスの順に暗く、月と明かりで星が減る', () => {
    const m = (['takao', 'tanzawa', 'tanigawa', 'alps'] as const).map((r) => limitMag(NIGHT[r].mag, 0, 1));
    for (let i = 1; i < m.length; i++) expect(m[i]).toBeGreaterThan(m[i - 1]);
    expect(m[3]).toBeGreaterThan(6);
    expect(limitMag(21.6, 1, 1)).toBeLessThan(m[3] - 1);
    expect(limitMag(21.6, 0, 0)).toBeLessThan(m[3] - 1);
  });
  it('8 月 13 日の未明は 1 時間に 30〜50 個、ふだんは 10 個に満たない', () => {
    const n = meteorRate(doy(8, 13), 3, 6.3);
    expect(n).toBeGreaterThan(30);
    expect(n).toBeLessThan(50);
    expect(meteorRate(doy(6, 1), 1, 6.3)).toBeLessThan(10);
    expect(meteorRate(doy(8, 13), 3, 4.5)).toBeLessThan(n / 3);
  });
});
describe('小屋の明かりと湿気', () => {
  it('消灯のあとは暗く、富士山は一晩中つく。離れるほど効かない', () => {
    expect(hutLit('alps', 19)).toBe(1);
    expect(hutLit('alps', 21)).toBeLessThan(0.2);
    expect(hutLit('alps', 2)).toBeLessThan(0.2);
    expect(hutLit('fuji', 1)).toBeGreaterThan(0.5);
    expect(glare({ lit: 1, d: 8 })).toBeCloseTo(1);
    expect(glare({ lit: 1, d: 40 })).toBeLessThan(0.5);
    expect(glare({ lit: 1, d: 90 })).toBe(0);
  });
  it('梅雨の雨上がりの低い山がいちばん湿り、冬の稜線がいちばん乾く', () => {
    expect(nightDamp('rainy', 1, 0.5, 600)).toBe(1);
    expect(nightDamp('summer', 0, 0.05, 2700)).toBeLessThan(nightDamp('summer', 0.8, 0.05, 2700));
    expect(nightDamp('winter', 0, 0.05, 2900)).toBeLessThan(0.1);
  });
});
describe('音の字幕', () => {
  it('カメラの向きから見た方向', () => {
    // yaw 0 は南を向く。東（+x）は左
    expect(sideOf(0, 10, 0)).toBe('前');
    expect(sideOf(10, 0, 0)).toBe('左');
    expect(sideOf(0, -10, 0)).toBe('うしろ');
    expect(sideOf(0, 10, Math.PI / 2)).toBe('右');
  });
});
