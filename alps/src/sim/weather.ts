// 天気と気温・風
import { lerp, clamp } from './noise.ts';

export type WeatherKind = 'clear' | 'fog' | 'storm';

export interface WeatherParams {
  label: string;
  /** 平地での風速（m/s）。尾根では exposure に応じて強まる */
  wind: number;
  /** 雨の強さ 0〜1 */
  rain: number;
  /** 霧の濃さ（Three.js の FogExp2 の密度） */
  fog: number;
  /** 気温の補正（°C） */
  temp: number;
  /** メンタルの増減（1 秒あたり） */
  mental: number;
}

export const WEATHER: Record<WeatherKind, WeatherParams> = {
  clear: { label: '晴れ', wind: 3, rain: 0, fog: 0.00035, temp: 0, mental: 0.12 },
  fog: { label: '濃霧（ガス）', wind: 6, rain: 0.15, fog: 0.022, temp: -2, mental: -0.06 },
  storm: { label: '暴風雨', wind: 15, rain: 1, fog: 0.011, temp: -5, mental: -0.25 },
};

export const WEATHER_ORDER: WeatherKind[] = ['clear', 'fog', 'storm'];

export interface Weather {
  kind: WeatherKind;
  /** いま（移り変わりの途中も含む）の値 */
  now: Omit<WeatherParams, 'label'>;
}

export function makeWeather(kind: WeatherKind = 'clear'): Weather {
  const { label: _l, ...now } = WEATHER[kind];
  return { kind, now: { ...now } };
}

/** 目標の天気へ 6 秒ほどかけて移る */
export function stepWeather(w: Weather, dt: number) {
  const target = WEATHER[w.kind];
  const k = clamp(dt / 6, 0, 1);
  w.now.wind = lerp(w.now.wind, target.wind, k);
  w.now.rain = lerp(w.now.rain, target.rain, k);
  w.now.fog = Math.exp(lerp(Math.log(w.now.fog), Math.log(target.fog), k));
  w.now.temp = lerp(w.now.temp, target.temp, k);
  w.now.mental = lerp(w.now.mental, target.mental, k);
}

/** 気温（°C）：標高 2000m・その時刻の気温から、100m ごとに 0.65℃ 下がる */
export function airTemp(hour: number, elev: number, w: Weather): number {
  const at2000 = 15 + 5 * Math.cos((2 * Math.PI * (hour - 14)) / 24);
  return at2000 - (6.5 * (elev - 2000)) / 1000 + w.now.temp;
}

/** 風速（m/s）：尾根で強く、時々突風が吹く */
export function windAt(w: Weather, exposure: number, t: number): number {
  const gust = 1 + 0.35 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1.3) + 0.15 * Math.sin(t * 2.3);
  return Math.max(0, w.now.wind * (0.35 + 1.1 * exposure) * gust);
}
