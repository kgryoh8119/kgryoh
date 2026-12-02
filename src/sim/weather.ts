// v106a：その日の天気（晴れ・くもり・雨・雪、台風・雷雨・霧）。地図の種（seed）・ゲームの月・その月の何日目かだけで決まる純粋な関数。
// 太平洋側（東京あたり）の平年の傾向に合わせる：梅雨（6・7 月）、台風の季節（8〜10 月）、乾いた晴れの多い冬、1・2 月にときどき雪。
// sim の月ごとの雨の多さ（climate.ratio。種と月で決まり、保存される）と、大雨・台風・大雪・干ばつのできごとで少し増減する。
// 天気は見た目だけに使う（sim の計算・難しさは変えない）。保存する物は増えない（種・月・climate から毎回同じ答えが作り直される）。

export type Sky = 'clear' | 'cloudy' | 'rain' | 'snow';
export interface DayWeather {
  sky: Sky;
  /** 台風（8〜10 月）・雷雨（7 月）の強い雨と風 */
  storm: boolean;
  /** 朝霧（秋〜冬の晴れ・くもりの日） */
  fog: boolean;
  /** 画面に出す名前 */
  name: string;
}
/** 暦の月（0＝1 月）の日数 */
export const DAYS_IN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** 雨か雪が降る日の数（日降水量 1mm 以上の日。東京の平年値 1991〜2020 年をまるめた目安） */
export const WET_DAYS = [5.3, 6.2, 10.2, 10.4, 10.9, 12.8, 12.0, 8.4, 11.7, 10.4, 7.8, 5.4];
/** そのうち雪の日（ときどき。積もるほどの雪は年に 1〜2 回の目安） */
export const SNOW_DAYS = [2.0, 2.2, 0.4, 0, 0, 0, 0, 0, 0, 0, 0, 0.4];
/** 雨の日のうち、台風（8〜10 月）・雷雨（7 月）の日の割合 */
export const STORM_P = [0, 0, 0, 0, 0, 0, 0.12, 0.3, 0.32, 0.2, 0, 0];
/** 降らない日のうち、くもりの割合（冬は晴れが多い） */
export const CLOUDY_P = [0.15, 0.18, 0.3, 0.3, 0.32, 0.5, 0.42, 0.28, 0.36, 0.3, 0.22, 0.15];
/** 大雨・台風のできごと（このあいだは雨） */
export const RAIN_EVENT_IDS = ['flood', 'typhoon', 'linearRain', 'megaRain', 'landslide'];

/** ゲームの月（0＝4 月）から暦の月（0＝1 月） */
export const calMonthOf = (m: number) => (m % 12 + 3) % 12;
/** 決まった値の 0〜1 の乱数（整数の混ぜ合わせ。どの環境でも同じ答え） */
export function wxHash(a: number, b: number, c: number, d: number): number {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35) ^ Math.imul((c | 0) + 0x27d4eb2f, 0x165667b1) ^ Math.imul((d | 0) + 0x5bd1e995, 0x2c1b3c6d);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
/** 天気を決めるのに使う sim の値（GameState の一部） */
export interface WxInput { seed: number; month: number; climate?: { ratio: number; snow: boolean }; events?: { active: { id: string }[] } }
/** その月の 1 日あたりの確率（雨か雪・雪・台風・くもり）。ratio：平年比の雨の多さ */
export function wxChance(cm: number, ratio = 1, bigSnow = false, drought = false): { wet: number; snow: number; storm: number; cloudy: number } {
  const dim = DAYS_IN[cm], k = Math.max(0.5, Math.min(1.7, 0.55 + 0.45 * ratio)) * (drought ? 0.35 : 1);
  const wet = Math.min(0.75, (WET_DAYS[cm] / dim) * k), snowShare = Math.min(0.9, (SNOW_DAYS[cm] / WET_DAYS[cm]) * (bigSnow ? 3 : 1));
  return { wet, snow: wet * snowShare, storm: STORM_P[cm], cloudy: CLOUDY_P[cm] };
}
/** その日の天気。month：ゲームの月（s.month）、day：その月の何日目か（0〜。月の日数で折り返す） */
export function dayWeather(s: WxInput, day: number): DayWeather {
  const cm = calMonthOf(s.month), dim = DAYS_IN[cm], d = ((Math.floor(day) % dim) + dim) % dim;
  const act = (s.events?.active ?? []).map(e => e.id), rainEv = act.some(id => RAIN_EVENT_IDS.includes(id));
  const c = wxChance(cm, s.climate?.ratio ?? 1, !!s.climate?.snow, act.includes('drought'));
  const r = wxHash(s.seed, s.month, d, 1), r2 = wxHash(s.seed, s.month, d, 2), r3 = wxHash(s.seed, s.month, d, 3);
  let sky: Sky = r < c.snow ? 'snow' : r < c.wet ? 'rain' : r2 < c.cloudy ? 'cloudy' : 'clear';
  let storm = sky === 'rain' && r3 < c.storm;
  if (rainEv) { sky = 'rain'; storm = act.includes('typhoon') || storm; }
  if (act.includes('snow')) { sky = 'snow'; storm = false; }
  const fog = (cm >= 9 || cm <= 2) && (sky === 'clear' || sky === 'cloudy') && r3 < 0.1;
  const name = storm ? (cm >= 7 ? '台風' : '雷雨') : fog ? '霧' : { clear: '晴れ', cloudy: 'くもり', rain: '雨', snow: '雪' }[sky];
  return { sky, storm, fog, name };
}
/** その月の天気の日数（晴れ・くもり・雨・雪・台風） */
export function monthWeather(s: WxInput): { clear: number; cloudy: number; rain: number; snow: number; storm: number; days: number } {
  const dim = DAYS_IN[calMonthOf(s.month)], o = { clear: 0, cloudy: 0, rain: 0, snow: 0, storm: 0, days: dim };
  for (let d = 0; d < dim; d++) { const w = dayWeather(s, d); o[w.sky]++; if (w.storm) o.storm++; }
  return o;
}
/** 雨の日に、歩く住民の一部がタクシー・車にする（見た目だけ。person と日で決まる）。働く人・家の大人は 2 割、高齢者は 3 割 */
export function rainTaxi(seed: number, person: number, role: number, day: number): boolean {
  if (role < 3) return false;
  return wxHash(seed, person, Math.floor(day), 7) < (role === 5 ? 0.3 : 0.2);
}
