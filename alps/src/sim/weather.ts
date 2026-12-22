// 天気：3 時間ごとの予定（予報のもと）と、移り変わり。気温・風
import { lerp, clamp } from './noise.ts';
import { mulberry32, type Rng } from './rng.ts';
import { baseTemp } from './season.ts';
import type { SeasonId } from './season.ts';

export type WeatherKind = 'clear' | 'cloudy' | 'fog' | 'rain' | 'storm' | 'thunder' | 'snow' | 'blizzard';

export interface WeatherParams {
  label: string;
  icon: string;
  /** 平地での風速（m/s）。尾根では exposure に応じて強まる */
  wind: number;
  /**
   * 風の下限（m/s）。森や谷の風の弱い所でもこれより弱くはならない。
   * 暴風雨・吹雪が登山口の森で 2〜4 m/s と出ていた（画面の確認、指示書 18-9）ので、天気ごとに幅を決める
   */
  windMin: number;
  /** 雨の強さ 0〜1 */
  rain: number;
  /** 雪の強さ 0〜1 */
  snowfall: number;
  /** 霧の濃さ（見通しの悪さ）。FogExp2 の密度 */
  fog: number;
  /** 空の雲の量 0〜1 */
  cloud: number;
  /** 気温の補正（°C） */
  temp: number;
  /** メンタルの増減（1 時間あたり） */
  /** 湿度（%）。本物の天気のときだけ */
  hum?: number;
  mental: number;
}

export const WEATHER: Record<WeatherKind, WeatherParams> = {
  clear: { label: '快晴', icon: '☀', wind: 3, windMin: 0.5, rain: 0, snowfall: 0, fog: 0.000012, cloud: 0.05, temp: 0.5, mental: 3 },
  cloudy: { label: 'くもり', icon: '☁', wind: 5, windMin: 1, rain: 0, snowfall: 0, fog: 0.00004, cloud: 0.75, temp: -1, mental: 0 },
  fog: { label: '濃霧（ガス）', icon: '🌫', wind: 6, windMin: 1.5, rain: 0.15, snowfall: 0, fog: 0.018, cloud: 1, temp: -2, mental: -2 },
  rain: { label: '雨', icon: '☂', wind: 8, windMin: 2.5, rain: 0.7, snowfall: 0, fog: 0.006, cloud: 1, temp: -3, mental: -4 },
  storm: { label: '暴風雨', icon: '🌀', wind: 16, windMin: 9, rain: 1, snowfall: 0, fog: 0.011, cloud: 1, temp: -5, mental: -10 },
  thunder: { label: '雷雨', icon: '⚡', wind: 10, windMin: 5, rain: 0.9, snowfall: 0, fog: 0.007, cloud: 1, temp: -4, mental: -12 },
  snow: { label: '雪', icon: '❄', wind: 8, windMin: 2.5, rain: 0, snowfall: 0.6, fog: 0.008, cloud: 1, temp: -3, mental: -3 },
  blizzard: { label: '吹雪', icon: '🌨', wind: 20, windMin: 11, rain: 0, snowfall: 1, fog: 0.02, cloud: 1, temp: -7, mental: -14 },
};

export const WEATHER_ORDER: WeatherKind[] = ['clear', 'cloudy', 'fog', 'rain', 'storm', 'thunder', 'snow', 'blizzard'];

/** 季節ごとの天気の出やすさ（重み） */
const CLIMATE: Record<SeasonId, Partial<Record<WeatherKind, number>>> = {
  spring: { clear: 5, cloudy: 3, fog: 2, rain: 1, snow: 1.2, blizzard: 0.3 },
  rainy: { clear: 1.2, cloudy: 3.2, fog: 3, rain: 4, thunder: 0.4, storm: 0.3 },
  summer: { clear: 5, cloudy: 3, fog: 2, rain: 1.2, thunder: 0.8, storm: 0.25 },
  autumn: { clear: 6, cloudy: 3, fog: 1.6, rain: 1, storm: 0.3, snow: 0.3 },
  winter: { clear: 3.5, cloudy: 2.5, snow: 2.5, blizzard: 1.2, fog: 0.8 },
};

export interface Weather {
  /** 猛暑日：平年の気温に足す分（℃）。夏の低い山域だけ（heat.ts の hotDay） */
  hot?: number;
  kind: WeatherKind;
  /** いま（移り変わりの途中も含む）の値 */
  now: Omit<WeatherParams, 'label' | 'icon'>;
  /** 3 時間ごとの予定（出発日 0 時から） */
  plan: WeatherKind[];
  /** 予報（ときどき外れる） */
  forecast: WeatherKind[];
  /** テストなどで決めた天気（plan より優先、時刻まで） */
  override: { kind: WeatherKind; until: number } | null;
  /** 寒冷前線が通ったあと・冬型で冷え込む間（時）と、下がる気温（°C） */
  cold: { from: number; until: number; dT: number; kind: 'front' | 'winter' } | null;
  /** 本物の天気（realwx.ts）：出発日 0 時から 1 時間ごとの値。temp は、その時刻のふつうの気温との差 */
  real?: (Weather['now'] & { kind: WeatherKind })[];
}
/** 本物の天気の、その時刻の値（なければ null） */
export const realAt = (w: Weather, hours: number) => (w.override && hours < w.override.until ? null : w.real?.[Math.floor(hours)] ?? null);

/**
 * 季節の天気の型（指示書 14-3）。通る割合・長さ・下がる気温は推定。
 * front：寒冷前線（雨と雷 → 冷え込み。秋の高い山では雪になる）、winter：冬型（北西の風と雪が続く）
 */
const PATTERN: Record<SeasonId, { p: number; dT: number }> = {
  spring: { p: 0.2, dT: -6 }, rainy: { p: 0.1, dT: -4 }, summer: { p: 0.12, dT: -6 }, autumn: { p: 0.3, dT: -8 }, winter: { p: 0.4, dT: -4 },
};
/** 夏の午後の雷：気象庁の雷の観測を新聞社が集計すると、年の 4 割あまりが 7・8 月の 14〜18 時台。3 時間ごとの割合は推定 */
const THUNDER_AT: Record<number, number> = { 12: 0.2, 15: 0.42, 18: 0.12 };
export function applyPattern(plan: WeatherKind[], season: SeasonId, seed: number, snowy: boolean): Weather['cold'] {
  const r = mulberry32(seed * 29 + 11), q = PATTERN[season];
  if (r() >= q.p || (season === 'winter' && !snowy)) return null;
  const a = 4 + Math.floor(r() * 16), set = (i: number, k: WeatherKind) => { if (i < plan.length) plan[i] = k; };
  if (season === 'winter') {
    const n = 6 + Math.floor(r() * 7);
    for (let i = 0; i < n; i++) set(a + i, i % 3 === 1 ? 'blizzard' : 'snow');
    return { from: a * 3, until: (a + n) * 3, dT: q.dT, kind: 'winter' };
  }
  set(a, 'thunder'); set(a + 1, 'rain');
  const wet = snowy && (season === 'autumn' || season === 'spring') ? 'snow' : 'cloudy';
  set(a + 2, wet); set(a + 3, wet); set(a + 4, 'cloudy');
  for (let i = 5; i < 9; i++) set(a + i, 'clear');
  return { from: a * 3 + 3, until: a * 3 + 33, dT: q.dT, kind: 'front' };
}

const pickW = (r: Rng, w: Partial<Record<WeatherKind, number>>): WeatherKind => {
  const ks = Object.keys(w) as WeatherKind[];
  let sum = 0;
  for (const k of ks) sum += w[k]!;
  let u = r() * sum;
  for (const k of ks) { u -= w[k]!; if (u <= 0) return k; }
  return ks[0];
};

/** 天気の予定を作る（似た天気が続きやすい。夏は午後に雷雨が出やすい） */
export function makeWeather(season: SeasonId, seed: number, first?: WeatherKind, startHour = 0,
  area?: { weights: Record<SeasonId, Partial<Record<WeatherKind, number>>>; change: number }): Weather {
  // 山域ごとの出やすさ（regions.ts）。なければ北アルプス
  const W = area?.weights[season] ?? CLIMATE[season], change = area?.change ?? 0.35;
  const r = mulberry32(seed * 13 + 5);
  const plan: WeatherKind[] = [];
  let cur: WeatherKind = first ?? pickW(r, W);
  for (let b = 0; b < 8 * 6; b++) {
    const hour = (b % 8) * 3;
    if (b > 0 && r() < change) cur = pickW(r, W);
    let k = cur;
    if (season === 'summer' && THUNDER_AT[hour] && (k === 'cloudy' || k === 'clear') && r() < THUNDER_AT[hour]) k = 'thunder';
    if (season === 'winter' && k === 'rain') k = 'snow';
    plan.push(k);
  }
  const cold = applyPattern(plan, season, seed, !!W.snow);
  // 出発の時刻から 9 時間は、選んだ天気にする
  const b0 = clamp(Math.floor(startHour / 3), 0, plan.length - 3);
  if (first) { plan[b0] = plan[b0 + 1] = plan[b0 + 2] = first; }
  const forecast = plan.map((k) => (r() < 0.2 ? pickW(r, W) : k));
  // 出発のときの天気から始める（夜中の天気が残らないように）
  const { label: _l, icon: _i, ...now } = WEATHER[plan[b0]];
  return { kind: plan[b0], now: { ...now }, plan, forecast, override: null, cold };
}

/** 経過時間（時、出発日 0 時から）の予定の天気 */
export function plannedKind(w: Weather, hours: number): WeatherKind {
  if (w.override && hours < w.override.until) return w.override.kind;
  return w.real?.[Math.floor(hours)]?.kind ?? w.plan[clamp(Math.floor(hours / 3), 0, w.plan.length - 1)];
}

/** 目標の天気へ移る（ゲーム時間で約 20 分） */
export function stepWeather(w: Weather, hours: number, dt: number) {
  w.kind = plannedKind(w, hours);
  const target: Weather['now'] = realAt(w, hours) ?? WEATHER[w.kind];
  const k = clamp(dt / 1200, 0, 1);
  w.now.wind = lerp(w.now.wind, target.wind, k);
  w.now.windMin = lerp(w.now.windMin ?? target.windMin, target.windMin, k);
  w.now.rain = lerp(w.now.rain, target.rain, k);
  w.now.snowfall = lerp(w.now.snowfall, target.snowfall, k);
  w.now.cloud = lerp(w.now.cloud, target.cloud, k);
  w.now.fog = Math.exp(lerp(Math.log(w.now.fog), Math.log(target.fog), k));
  const c = w.cold, cooled = c && hours >= c.from && hours < c.until ? c.dT : 0;
  w.now.temp = lerp(w.now.temp, target.temp + cooled + (w.kind === 'clear' || w.kind === 'cloudy' ? w.hot ?? 0 : 0), k);
  w.now.mental = lerp(w.now.mental, target.mental, k);
  w.now.hum = target.hum;
}

/** すぐに天気を変える（テスト用） */
export function forceWeather(w: Weather, kind: WeatherKind, hours: number) {
  w.override = { kind, until: hours + 3 };
  w.kind = kind;
  const { label: _l, icon: _i, ...now } = WEATHER[kind];
  w.now = { ...now };
}

/** 気温（°C） */
export function airTemp(doy: number, hour: number, elev: number, w: Weather): number {
  return baseTemp(doy, hour, elev) + w.now.temp;
}

/** 風速（m/s）：尾根で強く、時々突風が吹く。t は秒 */
export function windAt(w: Weather, exposure: number, t: number): number {
  const gust = 1 + 0.35 * Math.sin(t * 0.09) * Math.sin(t * 0.037 + 1.3) + 0.15 * Math.sin(t * 0.23);
  // 風の弱い所でも、天気の下限（突風で少し揺れる）より弱くしない
  const floor = (w.now.windMin ?? 0) * (0.85 + 0.15 * gust);
  return Math.max(floor, w.now.wind * (0.3 + 1.25 * exposure) * gust);
}
