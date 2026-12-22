// 本物の天気で歩く（指示書 10-1）：Open-Meteo の 1 時間ごとの値（過去の再解析、今日・これからの予報）を、ゲームの天気に直す。
// データは CC BY 4.0（出典の表示が要る）。無料の取り口は非商用だけ。
// 雷・ガスの見分け方と、数値からゲームの強さへの直し方は推定
import { baseTemp, dayOfYear } from './season.ts';
import { clamp } from './noise.ts';
import { WEATHER, type Weather, type WeatherKind } from './weather.ts';

export const WX_CREDIT = 'Weather data by Open-Meteo.com（CC BY 4.0）';
/** 取る日数（出発の日から）。4 泊 5 日と予備の 1 日 */
export const WX_DAYS = 6;
/** 過去の取り口は、おわりの数日がそろうのが遅い。それより新しい日は、予報の取り口から取る */
const LATE = 7, AHEAD = 14, DAY = 864e5;
const VARS = ['temperature_2m', 'relative_humidity_2m', 'rain', 'snowfall', 'weather_code', 'cloud_cover', 'cloud_cover_low', 'wind_speed_10m', 'wind_gusts_10m'] as const;

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);
/** 選べる日付の範囲（today は日本の日付 YYYY-MM-DD） */
export const wxRange = (today: string) => ({ min: '1940-01-01', max: iso(utc(today) + (AHEAD - WX_DAYS) * DAY) });

/** 天気を取りに行く住所。場所は小数 2 桁（約 1 km）に丸めた山頂で、自分の居場所は送らない */
export function wxUrl(date: string, today: string, at: { lat: number; lon: number; alt: number }): string {
  const a = utc(date), now = utc(today), old = a + (WX_DAYS - 1) * DAY <= now - LATE * DAY;
  // 予報の取り口は、過去 3 か月ほどまでしかさかのぼれない。その間の日は、そろっている所まで
  const recent = !old && a >= now - 80 * DAY;
  const q = new URLSearchParams({
    latitude: at.lat.toFixed(2), longitude: at.lon.toFixed(2), elevation: String(Math.round(at.alt)),
    start_date: date, end_date: iso(a + (WX_DAYS - 1) * DAY), hourly: VARS.join(','), wind_speed_unit: 'ms', timezone: 'Asia/Tokyo',
  });
  return `https://${recent ? 'api.open-meteo.com/v1/forecast' : 'archive-api.open-meteo.com/v1/archive'}?${q}`;
}

export interface WxHour { temp: number; hum: number; rain: number; snow: number; code: number; cloud: number; low: number; wind: number; gust: number }
export interface RealWx { /** 出発の日 YYYY-MM-DD */ date: string; /** 値の標高（m） */ alt: number; hours: WxHour[] }

type Raw = { elevation?: unknown; reason?: unknown; hourly_units?: Record<string, unknown>; hourly?: Record<string, unknown> };
const no = (why: string) => ({ ok: false as const, why });

/** 返ってきた文字（JSON）を読む。date と違う日のデータや、欠けの多いデータは使わない */
export function parseWx(text: string, date: string): { ok: true; wx: RealWx } | { ok: false; why: string } {
  if (text.length > 2e6) return no('データが大きすぎます');
  let j: Raw;
  try { j = JSON.parse(text.slice(Math.max(0, text.indexOf('{')), text.lastIndexOf('}') + 1)) as Raw; } catch { return no('天気のデータとして読めません。開いたページの文字を、始めから終わりまで全部コピーしてください'); }
  if (typeof j.reason === 'string') return no(`天気のサイトの返事：${j.reason.slice(0, 160)}`);
  const h = j.hourly, time = h?.time;
  if (!h || !Array.isArray(time) || typeof time[0] !== 'string') return no('1 時間ごとの天気が入っていません');
  const i0 = time.indexOf(`${date}T00:00`);
  if (i0 < 0) return no(`${date} の天気が入っていません（入っているのは ${String(time[0]).slice(0, 10)} から）`);
  const kmh = /km/.test(String(j.hourly_units?.wind_speed_10m ?? '')) ? 1 / 3.6 : 1;
  const col = (k: string) => (Array.isArray(h[k]) ? h[k] as unknown[] : []);
  const get = (k: string, i: number) => { const v = col(k)[i]; return typeof v === 'number' && Number.isFinite(v) ? v : null; };
  const hours: WxHour[] = [];
  for (let i = i0; i < Math.min(time.length, i0 + WX_DAYS * 24); i++) {
    const temp = get('temperature_2m', i), wind = get('wind_speed_10m', i), cloud = get('cloud_cover', i);
    // まだそろっていない日に来たら、そこまで
    if (temp === null || wind === null || cloud === null) break;
    hours.push({
      temp: clamp(temp, -60, 50), wind: clamp(wind * kmh, 0, 70), cloud: clamp(cloud, 0, 100), low: clamp(get('cloud_cover_low', i) ?? cloud, 0, 100),
      hum: clamp(get('relative_humidity_2m', i) ?? 70, 0, 100), rain: clamp(get('rain', i) ?? 0, 0, 200), snow: clamp(get('snowfall', i) ?? 0, 0, 50),
      gust: clamp((get('wind_gusts_10m', i) ?? wind * 1.5) * kmh, 0, 90), code: get('weather_code', i) ?? 0,
    });
  }
  if (hours.length < 24) return no('この日の天気は、まだそろっていません。別の日を選んでください');
  const alt = typeof j.elevation === 'number' && Number.isFinite(j.elevation) ? clamp(j.elevation, 0, 4000) : 2500;
  return { ok: true, wx: { date, alt, hours } };
}

/** 稜線では、まわりをならした風（10 m の高さの格子の値）より強く吹く。倍率は推定 */
const RIDGE = 1.25;
/** その 1 時間の天気の種類。雷の印がない過去の値では、夏の午後の強い雨を雷雨とみなす */
export function wxKind(q: WxHour, month: number, hour: number): WeatherKind {
  const w = q.wind * RIDGE;
  if (q.code >= 95) return 'thunder';
  if (q.snow >= 0.1 && q.snow * 0.7 >= q.rain) return w >= 14 ? 'blizzard' : 'snow';
  if (q.rain >= 4 && month >= 7 && month <= 9 && hour >= 12 && hour <= 18 && w < 14) return 'thunder';
  if (q.rain >= 0.3) return w >= 14 ? 'storm' : 'rain';
  if (q.code === 45 || q.code === 48 || (q.low >= 80 && q.hum >= 96)) return 'fog';
  return q.cloud >= 60 ? 'cloudy' : 'clear';
}

const SEVERE: WeatherKind[] = ['clear', 'cloudy', 'fog', 'snow', 'rain', 'thunder', 'blizzard', 'storm'];
export const wxDate = (date: string) => { const [y, m, d] = date.split('-').map(Number); return { y, m, d }; };
/** 月の満ち欠け（moon.ts の moonAt）に渡す年：その日の本当の月になる */
export const wxMoonYear = (date: string) => { const { m, d } = wxDate(date); return ((utc(date) - Date.UTC(2026, 0, 1)) / DAY - (dayOfYear(m, d) - 1)) / 365.2422; };

/** ゲームの天気に流し込む。データの終わりのあとは、もとの（作った）予定のまま */
export function pourWx(w: Weather, x: RealWx, startHour: number): void {
  const { m, d } = wxDate(x.date), doy = dayOfYear(m, d);
  w.real = x.hours.map((q, i) => {
    const h = i % 24, kind = wxKind(q, m, h), base = WEATHER[kind];
    return {
      kind, temp: q.temp - baseTemp(doy + Math.floor(i / 24), h, x.alt), wind: q.wind * RIDGE, windMin: q.wind * RIDGE * 0.35,
      rain: q.rain > 0.05 ? clamp((q.rain / 10) ** 0.6, 0.05, 1) : 0, snowfall: q.snow > 0.02 ? clamp((q.snow / 3) ** 0.6, 0.05, 1) : 0,
      hum: q.hum, cloud: kind === 'fog' ? 1 : q.cloud / 100, fog: base.fog, mental: base.mental,
    };
  });
  for (let b = 0; b * 3 + 2 < w.real.length && b < w.plan.length; b++) {
    const ks = w.real.slice(b * 3, b * 3 + 3).map((q) => q.kind);
    // 3 時間のうち 2 時間以上のもの。雷と大荒れは、1 時間でも出す
    const bad = ks.find((k) => k === 'thunder' || k === 'storm' || k === 'blizzard');
    w.plan[b] = w.forecast[b] = bad ?? ks.find((k, i) => ks.indexOf(k) !== i) ?? [...ks].sort((a, c) => SEVERE.indexOf(a) - SEVERE.indexOf(c))[1];
  }
  w.cold = null;
  const { kind, ...now } = w.real[clamp(Math.floor(startHour), 0, w.real.length - 1)];
  w.kind = kind; w.now = now;
}
