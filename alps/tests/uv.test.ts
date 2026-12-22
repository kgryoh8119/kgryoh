// 紫外線・日焼け（16-3）と、小屋の中のジョッキ（14-7）
import { describe, it, expect } from 'vitest';
import { burnRate, uvIndex, uvLabel } from '../src/sim/uv.ts';

describe('UV インデックス', () => {
  it('真夏の昼、平地で 8〜12（強い〜極端に強い）', () => { const v = uvIndex(76, 0, 'clear', 0); expect(v).toBeGreaterThan(8); expect(v).toBeLessThan(12.5); });
  it('標高 1,000 m ごとに 10〜12% 増える', () => { const k = uvIndex(60, 2000, 'clear', 0) / uvIndex(60, 1000, 'clear', 0); expect(k).toBeGreaterThanOrEqual(1.1); expect(k).toBeLessThanOrEqual(1.12); });
  it('夜は 0。雲で減り、雪で増える', () => {
    expect(uvIndex(-5, 3000, 'clear', 0)).toBe(0);
    expect(uvIndex(50, 3000, 'rain', 0)).toBeLessThan(uvIndex(50, 3000, 'cloudy', 0));
    expect(uvIndex(50, 3000, 'clear', 1)).toBeGreaterThan(uvIndex(50, 3000, 'clear', 0));
  });
  it('朝夕は弱い', () => expect(uvLabel(uvIndex(12, 2500, 'clear', 0))).toBe('弱い'));
});
describe('日焼け', () => {
  const o = { hat: false, cover: false, indoor: false };
  it('帽子で減り、小屋の中と夜はおさまる', () => {
    expect(burnRate(10, { ...o, hat: true })).toBeLessThan(burnRate(10, o) / 2);
    expect(burnRate(10, { ...o, indoor: true })).toBeLessThan(0);
    expect(burnRate(0, o)).toBeLessThan(0);
  });
  it('帽子があれば、真夏の稜線を 6 時間歩いてもひりひりしない', () => expect(burnRate(11, { ...o, hat: true }) * 5).toBeLessThan(45));
});
