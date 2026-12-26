// 本物の天気（10-1）。気象庁の記録を同梱したもの（public/data/wx/）と、その読み方
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, NO_INPUT, step } from '../src/sim/game.ts';
import { planForecast } from '../src/sim/forecast.ts';
import { moonAt } from '../src/sim/moon.ts';
import { dayOfYear } from '../src/sim/season.ts';
import { airTemp, stepWeather } from '../src/sim/weather.ts';
import { decodeWxTable, WX_NONE, wxKind, wxMoonYear, wxOn, wxRange, type WxHour, type WxKey, type WxTable } from '../src/sim/realwx.ts';

/** 作った表：1 日目は晴れて午後に強い雨、2 日目は風雨、3 日目の昼からは欠け（実際の記録ではない） */
function made(): WxTable {
  const N = 5 * 24 + 1, cols: WxTable['cols'] = {};
  const put = (key: WxKey, scale: number, step: number, off: number, n: number, v: (h: number) => number | null) => {
    cols[key] = { def: { key, scale, step, off, n }, a: Int8Array.from({ length: n }, (_, i) => { const q = v(off + i * step); return q === null ? WX_NONE : Math.round(q / scale); }) };
  };
  const gap = (h: number) => h >= 60, wet = (h: number) => h > 24 && h <= 48;
  put('t0', 0.5, 1, 0, N, (h) => (gap(h) ? null : 25 + 6 * Math.cos((((h % 24) - 14) / 24) * 6.283)));
  put('r0', 0.5, 1, 0, N, (h) => (gap(h) ? null : wet(h) ? 3 : h === 15 || h === 16 ? 7 : 0));
  put('sun', 0.1, 1, 0, N, (h) => (gap(h) ? null : wet(h) ? 0 : 0.9));
  put('w0', 0.5, 1, 0, N, (h) => (gap(h) ? null : 2)); put('h0', 1, 1, 0, N, (h) => (gap(h) ? null : 70));
  put('t1', 0.5, 12, 9, 10, () => 10); put('h1', 1, 12, 9, 10, (h) => (wet(h) ? 99 : 40)); put('w1', 1, 12, 9, 10, (h) => (wet(h) ? 32 : 6));
  return { head: { v: 1, from: '2024-08-10', days: 5, low: 'ふもと', lowZ: 600, high: '上空', highZ: 3100, cols: [] }, cols };
}
const got = (date = '2024-08-10') => { const r = wxOn(made(), date, 2760); if (!r.ok) throw new Error(r.why); return r.wx; };

let t: Terrain;
const D = new URL('../public/data/alps/', import.meta.url);
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); });

describe('本物の天気', () => {
  it('欠けた所の手前まで使い、範囲の外の日・欠けた日は断る', () => {
    expect(got().hours).toHaveLength(62);
    expect(wxRange(made())).toEqual({ min: '2024-08-10', max: '2024-08-13' });
    for (const bad of ['2024-08-09', '2024-08-14', '', 'きのう', '2024-08-12']) expect(wxOn(made(), bad, 2760).ok).toBe(false);
  });
  it('高い所ほど上空の値に近い（気温・風）', () => {
    const at = (alt: number) => { const r = wxOn(made(), '2024-08-10', alt); if (!r.ok) throw new Error(r.why); return r.wx.hours[14]; };
    expect(at(600).temp).toBeCloseTo(31, 0); expect(at(3100).temp).toBeCloseTo(10, 0);
    expect(at(1850).temp).toBeGreaterThan(at(2760).temp); expect(at(2760).wind).toBeGreaterThan(at(1000).wind);
  });
  it('天気の種類の見分け', () => {
    const q: WxHour = { temp: 10, hum: 60, rain: 0, snow: 0, cloud: 10, gas: false, wind: 4 };
    expect(wxKind(q, 8, 9)).toBe('clear');
    expect(wxKind({ ...q, cloud: 90 }, 8, 9)).toBe('cloudy');
    expect(wxKind({ ...q, gas: true }, 8, 9)).toBe('fog');
    expect(wxKind({ ...q, rain: 6 }, 8, 15)).toBe('thunder');
    expect(wxKind({ ...q, rain: 6 }, 8, 8)).toBe('rain');
    expect(wxKind({ ...q, rain: 2, wind: 25 }, 9, 8)).toBe('storm');
    expect(wxKind({ ...q, snow: 1 }, 1, 8)).toBe('snow');
    expect(wxKind({ ...q, snow: 1, wind: 25 }, 1, 8)).toBe('blizzard');
  });
  it('同梱した記録：7 つの山域がそろい、値がおかしくない', () => {
    for (const id of ['alps', 'takao', 'tanzawa', 'tanigawa', 'fuji', 'kisokoma', 'akadake']) {
      const w = decodeWxTable(new Uint8Array(readFileSync(new URL(`../public/data/wx/${id}.bin.gz`, import.meta.url)))), r = wxRange(w);
      expect(r).toEqual({ min: '2022-01-01', max: '2026-11-29' });
      let ok = 0, all = 0;
      for (let d = Date.parse(`${r.min}T00:00:00Z`); d <= Date.parse(`${r.max}T00:00:00Z`); d += 864e5) {
        const x = wxOn(w, new Date(d).toISOString().slice(0, 10), id === 'fuji' ? 3776 : id === 'alps' ? 3180 : id === 'kisokoma' ? 2956 : id === 'akadake' ? 2899 : 1000);
        all++; if (!x.ok) continue;
        ok++;
        for (const q of x.wx.hours) if (!(q.temp > -45 && q.temp < 42 && q.wind >= 0 && q.wind < 70 && q.rain >= 0 && q.rain < 64 && q.cloud >= 0 && q.cloud <= 100)) throw new Error(`${id} ${x.wx.date} ${JSON.stringify(q)}`);
      }
      expect(ok / all, id).toBeGreaterThan(0.95);
    }
  });
  it('知られている大雨の日は、記録でも大雨（2023 年 6 月 2 日の太平洋側、2024 年 8 月 29 日の関東西部）', () => {
    const day = (id: string, date: string, alt: number) => {
      const r = wxOn(decodeWxTable(new Uint8Array(readFileSync(new URL(`../public/data/wx/${id}.bin.gz`, import.meta.url)))), date, alt);
      if (!r.ok) throw new Error(r.why);
      return r.wx.hours.slice(0, 24).reduce((a, q) => a + q.rain + q.snow, 0);
    };
    expect(day('fuji', '2023-06-02', 3776)).toBeGreaterThan(300); expect(day('tanzawa', '2023-06-02', 1600)).toBeGreaterThan(200);
    expect(day('takao', '2024-08-29', 850)).toBeGreaterThan(150); expect(day('alps', '2022-08-06', 3180)).toBeLessThan(5);
  });
  it('その日の月になる（2024 年 8 月 20 日の満月、2023 年 1 月 22 日の新月）', () => {
    const lit = (d: string, m: number, dd: number) => moonAt(dayOfYear(m, dd), 3, undefined, wxMoonYear(d)).lit;
    expect(lit('2024-08-20', 8, 20)).toBeGreaterThan(0.98);
    expect(lit('2023-01-22', 1, 22)).toBeLessThan(0.02);
  });
  it('出発の日付・気温・雨がその日のとおりに変わり、計画の表とも合う', () => {
    const wx = got(), s = newGame({ terrain: t, season: 'summer', stops: ['中房温泉（燕岳登山口）', '燕岳', '中房温泉（燕岳登山口）'], startHour: 6, real: wx, quiet: true });
    expect([s.season.month, s.season.day]).toEqual([8, 10]);
    expect(s.season.label).toContain('8月10日');
    expect(s.weather.kind).toBe('clear');
    const at = (h: number) => { s.day = Math.floor(h / 24); s.clock = h % 24; s.hours = h; stepWeather(s.weather, h, 1200); for (let i = 0; i < 60; i++) step(s, NO_INPUT, 0.5); };
    at(14.2); expect(s.weather.kind).toBe('thunder');
    at(30); expect(s.weather.kind).toBe('storm'); expect(s.weather.now.rain).toBeGreaterThan(0.3);
    expect(airTemp(dayOfYear(8, 11), s.clock, 2760, s.weather)).toBeCloseTo(wx.hours[30].temp, 0);
    // 欠けた所から先は、作った予定が続く
    at(66); expect(Number.isFinite(s.weather.now.wind)).toBe(true);
    const fc = planForecast({ season: 'summer', seed: 1, startHour: 6, doy: dayOfYear(8, 10), alt: 2760, days: 2, real: wx });
    expect(fc[0].slots.map((q) => q.kind)).toContain('thunder');
    expect(fc[0].slots[0].temp).toBeCloseTo(wx.hours[6].temp, 1);
    expect(fc[1].level).toBe(2);
  });
});
