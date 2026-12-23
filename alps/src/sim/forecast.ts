// 山の天気予報（指示書 13-7）：出発前の計画の画面に、稜線の風・気温・体感・雷のおそれを 3 時間ごとに出す。
// もとは、出発してから使う天気の予定（weather.ts）と同じ。予報は 5 回に 1 回ほど外れる（割合は推定）
import { pourWx, type RealWx } from './realwx.ts';
import { airTemp, makeWeather, WEATHER, type Weather, type WeatherKind } from './weather.ts';
import { feelsLike } from './wind.ts';
import type { SeasonId } from './season.ts';

export interface FcSlot { h: number; kind: WeatherKind; temp: number; wind: number; feel: number }
export interface FcDay { day: number; slots: FcSlot[]; /** 0：よい、1：注意、2：やめる・のばす */ level: 0 | 1 | 2; why: string[] }

/** 稜線の風：その天気のふつうの風 × 尾根のあたり具合（windAt の exposure 0.85） */
const RIDGE = 0.3 + 1.25 * 0.85;
export const FC_HOURS = [6, 9, 12, 15, 18];

export function forecastOf(w: Weather, doy: number, alt: number, days: number, startHour: number): FcDay[] {
  const out: FcDay[] = [];
  for (let d = 0; d < days; d++) {
    const slots: FcSlot[] = FC_HOURS.map((h) => {
      const at = d * 24 + h, real = w.real?.[at], kind = w.forecast[Math.min(w.forecast.length - 1, Math.floor(at / 3))], q = real ?? WEATHER[kind];
      const cold = w.cold && at >= w.cold.from && at < w.cold.until ? w.cold.dT : 0;
      const temp = airTemp(doy + d, h, alt, { ...w, now: { ...w.now, temp: q.temp + cold } }), wind = q.wind * RIDGE;
      return { h, kind, temp, wind, feel: feelsLike(temp, wind) };
    });
    // 歩く時間だけで決める（初日は出発から）
    const walk = slots.filter((s) => d > 0 || s.h + 3 > startHour), why: string[] = [];
    let level: 0 | 1 | 2 = 0;
    const add = (l: 1 | 2, t: string) => { level = Math.max(level, l) as 0 | 1 | 2; why.push(t); };
    const top = Math.max(0, ...walk.map((s) => s.wind)), th = walk.find((s) => s.kind === 'thunder'), cold = Math.min(99, ...walk.map((s) => s.feel));
    if (walk.some((s) => s.kind === 'storm' || s.kind === 'blizzard')) add(2, `大荒れ（稜線の風 ${Math.round(top)} m/s。まっすぐ歩けない）`);
    else if (top >= 12) add(1, `稜線の風が強い（${Math.round(top)} m/s）`);
    if (th) add(th.h < 12 ? 2 : 1, th.h < 12 ? '午前中から雷のおそれ' : `${th.h} 時ごろから雷のおそれ（それまでに小屋か樹林帯へ）`);
    if (walk.filter((s) => s.kind === 'rain').length >= 2) add(1, '長い雨（ぬれると、夏でも体が冷える）');
    if (walk.some((s) => s.kind === 'fog')) add(1, 'ガスで見通しが悪い');
    if (walk.some((s) => s.kind === 'snow')) add(1, '雪（道が隠れ、すべりやすい）');
    if (cold <= -20) add(1, `体感 ${Math.round(cold)}℃（肌を出さない）`);
    out.push({ day: d + 1, slots, level, why });
  }
  return out;
}

export interface FcInput { season: SeasonId; seed: number; first?: WeatherKind; startHour: number; area?: Parameters<typeof makeWeather>[4]; doy: number; alt: number; days: number }
export function planForecast(o: FcInput & { real?: RealWx }): FcDay[] {
  const w = makeWeather(o.season, o.seed, o.first, o.startHour, o.area);
  if (o.real) pourWx(w, o.real, o.startHour);
  return forecastOf(w, o.doy, o.alt, o.days, o.startHour);
}
export const FC_ADVICE = ['おだやかな予報です。それでも、山の天気は急に変わります。', '注意のいる予報です。早く着いて、早く引き返せる計画に。', '荒れる予報です。日をのばす・行き先を変えるのも、りっぱな判断です。'];
/** 実際にあった日の天気（realwx.ts）に添える文。過去の記録なので、予報とは書かない */
export const REAL_ADVICE = ['おだやかな日でした。それでも、山の天気は急に変わります。', '注意のいる日でした。早く着いて、早く引き返せる計画に。', '荒れた日でした。別の日や、別の行き先を選ぶのも、りっぱな判断です。'];
