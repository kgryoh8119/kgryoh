// v106a：天気（種・月・日で決まる）・月ごとの雨の日の割合（太平洋側の傾向）・季節の色・保存して読み直しても同じ
import { describe, it, expect } from 'vitest';
import { newGame, stepMonth } from '../src/sim/index';
import { serialize, deserialize } from '../src/sim/save';
import { dayWeather, monthWeather, wxChance, rainTaxi, DAYS_IN, calMonthOf, type WxInput } from '../src/sim/weather';
import { seasonOf, pickPhase } from '../src/render/season';
import type { GameState } from '../src/sim/types';
import '../src/sim/wire';

/** 暦の月 cm（0＝1 月）になるゲームの月（0＝4 月）。y 年目 */
const gm = (cm: number, y = 0) => ((cm + 9) % 12) + 12 * y;
/** たくさんの種で、暦の月ごとの天気の日数の割合（平年なみの雨：ratio 1） */
function stats(seeds = 300) {
  const out = Array.from({ length: 12 }, () => ({ wet: 0, rain: 0, snow: 0, storm: 0, clear: 0, cloudy: 0, days: 0 }));
  for (let sd = 1; sd <= seeds; sd++) for (let cm = 0; cm < 12; cm++) {
    const w = monthWeather({ seed: sd * 7919, month: gm(cm, sd % 5), climate: { ratio: 1, snow: false } }), o = out[cm];
    o.rain += w.rain; o.snow += w.snow; o.wet += w.rain + w.snow; o.storm += w.storm; o.clear += w.clear; o.cloudy += w.cloudy; o.days += w.days;
  }
  return out.map(o => ({ wet: o.wet / o.days, rain: o.rain / o.days, snow: o.snow / o.days, storm: o.storm / o.days, clear: o.clear / o.days, cloudy: o.cloudy / o.days }));
}
const ST = stats();

describe('v106a 天気は種・月・日で決まる', () => {
  it('同じ種・月・日なら同じ天気、日・種が変わると変わる', () => {
    const a: WxInput = { seed: 1234, month: 14, climate: { ratio: 1.1, snow: false }, events: { active: [] } };
    for (let d = 0; d < 31; d++) expect(dayWeather(a, d)).toEqual(dayWeather({ ...a, climate: { ...a.climate! } }, d));
    const days = new Set<string>(), seeds = new Set<string>();
    for (let d = 0; d < 30; d++) days.add(dayWeather({ seed: 1234, month: gm(5) }, d).sky);
    for (let sd = 0; sd < 40; sd++) seeds.add(JSON.stringify(Array.from({ length: 10 }, (_, d) => dayWeather({ seed: sd, month: gm(5) }, d).sky)));
    expect(days.size).toBeGreaterThan(1); expect(seeds.size).toBeGreaterThan(30);
  });
  it('日はその月の日数で折り返す（31 日目は 1 日目と同じ）', () => {
    for (let cm = 0; cm < 12; cm++) { const s = { seed: 99, month: gm(cm) }; expect(dayWeather(s, DAYS_IN[cm] + 3)).toEqual(dayWeather(s, 3)); expect(dayWeather(s, -1)).toEqual(dayWeather(s, DAYS_IN[cm] - 1)); }
  });
  it('大雨・台風のできごとの間は雨（台風は嵐）、大雪のできごとは雪、干ばつは雨が少ない', () => {
    const base = { seed: 5, month: gm(8) };
    for (let d = 0; d < 30; d++) { expect(dayWeather({ ...base, events: { active: [{ id: 'typhoon' }] } }, d)).toMatchObject({ sky: 'rain', storm: true, name: '台風' });
      expect(dayWeather({ ...base, events: { active: [{ id: 'flood' }] } }, d).sky).toBe('rain'); expect(dayWeather({ seed: 5, month: gm(1), events: { active: [{ id: 'snow' }] } }, d).sky).toBe('snow'); }
    expect(wxChance(5, 1, false, true).wet).toBeLessThan(wxChance(5, 1).wet * 0.5);
  });
});

describe('v106a 月ごとの雨の日（太平洋側の傾向）', () => {
  it('梅雨（6・7 月）は雨が多く、冬（12・1・2 月）は乾いて晴れが多い', () => {
    for (const cm of [5, 6]) expect(ST[cm].wet).toBeGreaterThan(0.36);
    for (const cm of [11, 0, 1]) { expect(ST[cm].wet).toBeLessThan(0.24); expect(ST[cm].clear).toBeGreaterThan(0.58); }
    expect(ST[5].wet).toBeGreaterThan(ST[0].wet * 2);
    const year = ST.reduce((a, o, cm) => a + o.wet * DAYS_IN[cm], 0); expect(year).toBeGreaterThan(100); expect(year).toBeLessThan(125); // 東京の平年は 1mm 以上の日が年 約 110 日
  });
  it('雪は 12〜3 月だけ、1・2 月にときどき（月に 1〜3 日）', () => {
    for (let cm = 3; cm <= 10; cm++) expect(ST[cm].snow).toBe(0);
    for (const cm of [0, 1]) { expect(ST[cm].snow * DAYS_IN[cm]).toBeGreaterThan(1); expect(ST[cm].snow * DAYS_IN[cm]).toBeLessThan(3.2); }
    expect(ST[2].snow).toBeLessThan(ST[1].snow / 3);
  });
  it('台風は 8〜10 月（7 月は雷雨が少し）、ほかの月は無い', () => {
    for (const cm of [0, 1, 2, 3, 4, 5, 10, 11]) expect(ST[cm].storm).toBe(0);
    for (const cm of [7, 8, 9]) expect(ST[cm].storm).toBeGreaterThan(0.02);
    expect(ST[8].storm).toBeGreaterThan(ST[6].storm);
    expect(dayWeather({ seed: 1, month: gm(6), events: { active: [{ id: 'linearRain' }] } }, 0).name).not.toBe('台風');
  });
  it('雨の多い月（sim の climate.ratio）は雨の日が増え、少ない月は減る', () => {
    const n = (ratio: number) => { let w = 0; for (let sd = 0; sd < 200; sd++) { const m = monthWeather({ seed: sd, month: gm(4), climate: { ratio, snow: false } }); w += m.rain + m.snow; } return w; };
    expect(n(2)).toBeGreaterThan(n(1) * 1.3); expect(n(0.4)).toBeLessThan(n(1) * 0.85);
  });
  it('sim の街で 3 年分：月ごとの雨の日の割合は 6・7 月が 12・1 月より多い（climate は種と月で決まる）', () => {
    const s = newGame(); s.tutorial.done = true; const wet = new Array(12).fill(0), days = new Array(12).fill(0);
    for (let m = 0; m < 36; m++) { stepMonth(s); s.events.active = []; s.goalPick = false; s.pendingElection = null; const w = monthWeather(s), cm = calMonthOf(s.month); wet[cm] += w.rain + w.snow; days[cm] += w.days; }
    const f = wet.map((v, k) => v / days[k]); expect((f[5] + f[6]) / 2).toBeGreaterThan((f[11] + f[0]) / 2);
  });
  it('雨の日のタクシー：働く人・家の大人は約 2 割、高齢者は約 3 割、子どもは使わない（人と日で決まる）', () => {
    let a = 0, e = 0; for (let p = 0; p < 4000; p++) { if (rainTaxi(7, p, 3, 2)) a++; if (rainTaxi(7, p, 5, 2)) e++; expect(rainTaxi(7, p, 1, 2)).toBe(false); expect(rainTaxi(7, p, 4, 9)).toBe(rainTaxi(7, p, 4, 9)); }
    expect(a / 4000).toBeGreaterThan(0.17); expect(a / 4000).toBeLessThan(0.23); expect(e / 4000).toBeGreaterThan(0.27); expect(e / 4000).toBeLessThan(0.33);
  });
});

describe('v106a 季節の色（render/season.ts）', () => {
  const hex = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  it('桜：3 月の終わりに咲き始め・4 月に満開、夏は緑、11 月は紅葉、冬は枯れ枝', () => {
    const top = (cm: number) => { const w = seasonOf(cm).cherry; return w.indexOf(Math.max(...w)); };
    expect(top(3)).toBe(0); expect(top(6)).toBe(1); expect(top(10)).toBe(2); expect(top(0)).toBe(3); expect(top(1)).toBe(3);
    expect(seasonOf(2).cherry[0]).toBeGreaterThan(0.2); expect(seasonOf(2).cherry[0]).toBeLessThan(0.8); // 3 月は一部の木だけ
    for (let cm = 0; cm < 12; cm++) { const s = seasonOf(cm); expect(s.cherry.reduce((a, b) => a + b, 0)).toBeCloseTo(1); expect(s.maple.reduce((a, b) => a + b, 0)).toBeCloseTo(1); }
    expect(seasonOf(10).maple[2]).toBeGreaterThan(0.8); expect(seasonOf(7).maple[1]).toBe(1);
  });
  it('木ごとの選び方（pickPhase）：重みの割合どおり', () => {
    const w = seasonOf(2).cherry, n = [0, 0, 0, 0]; for (let k = 0; k < 10000; k++) n[pickPhase(w, (k + 0.5) / 10000)]++;
    for (let i = 0; i < 4; i++) expect(n[i] / 10000).toBeCloseTo(w[i], 2);
  });
  it('田んぼ：夏は緑、9 月は黄金色、冬は土色', () => {
    for (const cm of [5, 6, 7]) { const [r, g, b] = hex(seasonOf(cm).paddy[0]); expect(g).toBeGreaterThan(r); expect(g).toBeGreaterThan(b); }
    { const [r, g, b] = hex(seasonOf(8).paddy[0]); expect(r).toBeGreaterThan(g); expect(g).toBeGreaterThan(b * 2); expect(r).toBeGreaterThan(180); }
    for (const cm of [11, 0, 1]) { const [r, g, b] = hex(seasonOf(cm).paddy[0]); expect(r).toBeGreaterThan(g); expect(g).toBeGreaterThan(b); expect(r).toBeLessThan(170); }
  });
  it('ふつうの木：秋に紅葉・冬に葉を落とす。芝は秋に黄ばむ。太陽は夏に高く日が長い', () => {
    expect(seasonOf(10).autumn).toBe(1); expect(seasonOf(0).winter).toBe(1); expect(seasonOf(6).autumn + seasonOf(6).winter + seasonOf(6).sakura).toBe(0);
    expect(seasonOf(10).grassAutumn).toBeGreaterThan(seasonOf(6).grassAutumn);
    expect(seasonOf(5).sunK).toBeGreaterThan(1); expect(seasonOf(11).sunK).toBeLessThan(0.6); expect(seasonOf(5).halfDay * 2).toBeGreaterThan(14); expect(seasonOf(11).halfDay * 2).toBeLessThan(10);
  });
});

describe('v106a 保存して読み直しても天気は同じ', () => {
  it('同じ月の毎日の天気・その先の月の climate と天気が、読み直した街と同じ', () => {
    const s = newGame(); s.tutorial.done = true;
    const run = (g: GameState, n: number) => { for (let m = 0; m < n; m++) { stepMonth(g); g.events.active = []; g.goalPick = false; g.pendingElection = null; } };
    run(s, 14);
    const r = deserialize(serialize(s)); expect(r.ok).toBe(true); if (!r.ok) return; const t = r.state;
    const days = (g: GameState) => Array.from({ length: 31 }, (_, d) => dayWeather(g, d));
    expect(days(t)).toEqual(days(s));
    run(s, 8); run(t, 8);
    expect(t.climate).toEqual(s.climate); expect(t.month).toBe(s.month); expect(days(t)).toEqual(days(s)); expect(t.stats.pop).toBe(s.stats.pop);
  });
});
