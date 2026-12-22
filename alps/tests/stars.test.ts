// 星の位置（日付・時刻・北アルプスの緯度経度から）
import { describe, it, expect } from 'vitest';
import { BRIGHT_STARS, constellationAt, constellations, seenFrom, eqVec, eqToLocal, applyM, altitudeDeg, localSidereal, makeStars } from '../src/sim/stars.ts';
import { dayOfYear } from '../src/sim/season.ts';

const alt = (name: string, month: number, day: number, hour: number) => {
  const s = BRIGHT_STARS.find((q) => q[0] === name)!;
  return altitudeDeg(applyM(eqToLocal(localSidereal(dayOfYear(month, day), hour)), eqVec(s[1], s[2])));
};
const dir = (name: string, month: number, day: number, hour: number) => {
  const s = BRIGHT_STARS.find((q) => q[0] === name)!;
  return applyM(eqToLocal(localSidereal(dayOfYear(month, day), hour)), eqVec(s[1], s[2]));
};

describe('星の位置', () => {
  it('北極星はいつも北の空、高さは緯度（約 36°）', () => {
    for (const h of [0, 6, 12, 21]) {
      expect(alt('北極星', 8, 5, h)).toBeGreaterThan(35);
      expect(alt('北極星', 8, 5, h)).toBeLessThan(37.5);
      expect(dir('北極星', 8, 5, h)[2]).toBeLessThan(0); // z が負＝北
    }
  });
  it('8 月上旬の 21 時半ごろ、ベガは天頂近く（南中）', () => {
    expect(alt('ベガ', 8, 5, 21.5)).toBeGreaterThan(80);
  });
  it('8 月上旬の真夜中、シリウスは地平線の下', () => {
    expect(alt('シリウス', 8, 5, 0)).toBeLessThan(0);
  });
  it('12 月末の 22 時、オリオン座のベテルギウスは南東〜南の空に高く', () => {
    const v = dir('ベテルギウス', 12, 30, 22);
    expect(alt('ベテルギウス', 12, 30, 22)).toBeGreaterThan(30);
    expect(v[2]).toBeGreaterThan(0); // 南側
  });
  it('8 月上旬の 21 時、アンタレスは南の低い空', () => {
    const a = alt('アンタレス', 8, 5, 21);
    expect(a).toBeGreaterThan(10);
    expect(a).toBeLessThan(32);
    expect(dir('アンタレス', 8, 5, 21)[2]).toBeGreaterThan(0);
  });
  it('東から昇って西へ沈む：8 月上旬の 20 時、アークトゥルスは西、フォーマルハウトはまだ東', () => {
    expect(dir('アークトゥルス', 8, 5, 20)[0]).toBeLessThan(0);
    expect(dir('フォーマルハウト', 8, 5, 20)[0]).toBeGreaterThan(0);
  });
  it('カタログの明るい星が、一般に知られた位置と明るさに合う', () => {
    const st = makeStars();
    for (const [name, ra, dec, mag] of BRIGHT_STARS) {
      const v = eqVec(ra, dec);
      // 変光星・連星（ベテルギウス・アルゴル・カストル・ミザールなど）は等級の幅を広く取る
      const near = st.filter((q) => q.mag < mag + 1.3 && q.v[0] * v[0] + q.v[1] * v[1] + q.v[2] * v[2] > Math.cos((0.15 * Math.PI) / 180));
      expect(near.length, name).toBeGreaterThan(0);
    }
  });
  it('88 星座があり、8 月の夜に南を見上げるとさそり座、12 月の夜はオリオン座が見つかる', () => {
    expect(constellations().length).toBe(88);
    const find = (id: string, m: number, d: number, h: number) => {
      const M = eqToLocal(localSidereal(dayOfYear(m, d), h)), c = constellations().find((q) => q.id === id)!;
      return constellationAt(M, applyM(M, c.v))?.name;
    };
    expect(find('Sco', 8, 5, 20)).toBe('さそり座');
    expect(find('Ori', 12, 30, 22)).toBe('オリオン座');
    expect(find('Ori', 8, 5, 21)).toBeUndefined();
    expect(constellations().filter((c) => seenFrom(c)).length).toBeGreaterThan(50);
    expect(seenFrom(constellations().find((c) => c.id === 'Oct')!)).toBe(false);
  });
  it('6.5 等までの星は全天で約 9,000 個', () => {
    const st = makeStars();
    expect(st.length).toBeGreaterThan(8500);
    expect(st.length).toBeLessThan(9500);
    expect(st.filter((q) => q.mag < 1.5).length).toBeGreaterThanOrEqual(15);
  });
});
