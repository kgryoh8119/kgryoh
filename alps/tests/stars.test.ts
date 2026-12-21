// 星の位置（日付・時刻・北アルプスの緯度経度から）
import { describe, it, expect } from 'vitest';
import { BRIGHT_STARS, eqVec, eqToLocal, applyM, altitudeDeg, localSidereal, makeStars } from '../src/sim/stars.ts';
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
  it('6.5 等までの星は全天で約 9,000 個', () => {
    const st = makeStars();
    expect(st.length).toBeGreaterThan(8500);
    expect(st.length).toBeLessThan(9500);
    expect(st.filter((q) => q.mag < 1.5).length).toBeGreaterThanOrEqual(15);
  });
});
