// 本物の天気（10-1）。値は Open-Meteo の返事と同じ形に作ったもの（実際の記録ではない）
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, NO_INPUT, step } from '../src/sim/game.ts';
import { planForecast } from '../src/sim/forecast.ts';
import { moonAt } from '../src/sim/moon.ts';
import { dayOfYear } from '../src/sim/season.ts';
import { airTemp } from '../src/sim/weather.ts';
import { parseWx, wxKind, wxMoonYear, wxRange, wxUrl, type WxHour } from '../src/sim/realwx.ts';

/** 1 日目は晴れて午後に強い雨、2 日目は風雨、3 日目の昼からは欠け */
function reply(unit = 'm/s') {
  const time: string[] = [], c: Record<string, (number | null)[]> = {};
  const put = (k: string, v: number | null) => (c[k] ??= []).push(v);
  for (let i = 0; i < 72; i++) {
    const d = Math.floor(i / 24), h = i % 24, wet = d === 1, pour = d === 0 && (h === 14 || h === 15), gap = i >= 60;
    time.push(`2024-08-${String(10 + d)}T${String(h).padStart(2, '0')}:00`);
    put('temperature_2m', gap ? null : 12 + 3 * Math.cos(((h - 14) / 24) * 6.283)); put('relative_humidity_2m', wet ? 99 : 70);
    put('rain', gap ? null : wet ? 3 : pour ? 7 : 0); put('snowfall', 0); put('weather_code', wet ? 63 : 1);
    put('cloud_cover', gap ? null : wet ? 100 : 20); put('cloud_cover_low', wet ? 100 : 5);
    put('wind_speed_10m', gap ? null : (wet ? 16 : 4) * (unit === 'km/h' ? 3.6 : 1)); put('wind_gusts_10m', 8);
  }
  return JSON.stringify({ latitude: 36.4, longitude: 137.7, elevation: 2760, hourly_units: { wind_speed_10m: unit }, hourly: { time, ...c } });
}
const got = (text = reply()) => { const r = parseWx(text, '2024-08-10'); if (!r.ok) throw new Error(r.why); return r.wx; };

let t: Terrain;
const D = new URL('../public/data/alps/', import.meta.url);
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); });

describe('本物の天気', () => {
  it('古い日は過去の取り口、近い日は予報の取り口。位置は小数 2 桁に丸める', () => {
    const at = { lat: 36.407123, lon: 137.712987, alt: 2760.4 };
    const old = new URL(wxUrl('2024-08-10', '2026-12-22', at)), near = new URL(wxUrl('2026-12-20', '2026-12-22', at));
    expect(old.host).toBe('archive-api.open-meteo.com');
    expect(near.host).toBe('api.open-meteo.com');
    expect(old.searchParams.get('latitude')).toBe('36.41');
    expect(old.searchParams.get('longitude')).toBe('137.71');
    expect(old.searchParams.get('end_date')).toBe('2024-08-15');
    expect(wxRange('2026-12-22').max).toBe('2026-12-30');
  });
  it('欠けた所の手前まで読み、壊れた文字・違う日・時速の値にも困らない', () => {
    expect(got().hours).toHaveLength(60);
    expect(got(reply('km/h')).hours[3].wind).toBeCloseTo(4);
    expect(got(`ここから ${reply()} ここまで`).alt).toBe(2760);
    for (const bad of ['', '<html>', '{"hourly":{}}', '{"error":true,"reason":"out of range"}', '{"hourly":{"time":["2024-08-10T00:00"],"temperature_2m":["x"]}}']) expect(parseWx(bad, '2024-08-10').ok).toBe(false);
    expect(parseWx(reply(), '2024-08-09').ok).toBe(false);
  });
  it('天気の種類の見分け', () => {
    const q: WxHour = { temp: 10, hum: 60, rain: 0, snow: 0, code: 0, cloud: 10, low: 0, wind: 3, gust: 5 };
    expect(wxKind(q, 8, 9)).toBe('clear');
    expect(wxKind({ ...q, cloud: 90 }, 8, 9)).toBe('cloudy');
    expect(wxKind({ ...q, low: 95, hum: 99 }, 8, 9)).toBe('fog');
    expect(wxKind({ ...q, rain: 6 }, 8, 15)).toBe('thunder');
    expect(wxKind({ ...q, rain: 6 }, 8, 8)).toBe('rain');
    expect(wxKind({ ...q, rain: 2, wind: 20 }, 9, 8)).toBe('storm');
    expect(wxKind({ ...q, snow: 1 }, 1, 8)).toBe('snow');
    expect(wxKind({ ...q, snow: 1, wind: 18 }, 1, 8)).toBe('blizzard');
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
    const at = (h: number) => { s.day = Math.floor(h / 24); s.clock = h % 24; s.hours = h; for (let i = 0; i < 600; i++) step(s, NO_INPUT, 0.5 / 1); };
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
