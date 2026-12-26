// 地面の見た目：新しく積もった雪（標高 200 m きざみ、日なたと日陰で別）・枝の雪・雨にぬれた度合い。
// 見た目だけに使う。歩く速さと滑りやすさは、これまでどおり weather・offcourse の値で決まる。
// 解ける速さは推定：高尾で日当たりのよい所は 2 日、北向きと日陰は約 1 週間で消えるように決めた（指示書の 3 通目）
import { clamp, smoothstep } from './noise.ts';
import { baseMean, dayOfYear } from './season.ts';
import type { GameState } from './state.ts';
import { newFrost, setFrost, stepFrost, type Frost } from './frost.ts';
import { rainStep } from './water.ts';
import { airTemp, forceWeather } from './weather.ts';

export const BAND = 200, BANDS = 20;
export interface Cover {
  /** 日陰・日なたの新しい雪（cm）。k 番目は標高 k × 200 m */
  cold: number[]; sun: number[];
  /** 木の枝の雪 0〜1（標高の境は cold と同じ） */
  tree: number;
  /** 地面のぬれ 0〜1 */
  wet: number;
  acc: number;
  /** 霜・霧氷・霜柱（frost.ts） */
  frost: Frost;
  /** 確認モードの「霜の朝」：シモバシラの氷の花を必ず出す */
  shimo?: boolean;
}

/** 真冬は、前からの雪が屋根や岩の上にある（平均気温が −6℃ より低い所で 12 cm。推定） */
export function newCover(month: number, day: number, region = ''): Cover {
  const d = dayOfYear(month, day), deep = month === 12 || month <= 3;
  const cold = Array.from({ length: BANDS }, (_, k) => (deep ? 12 * smoothstep(-1, -6, baseMean(d, k * BAND)) : 0));
  // 中央アルプス：10 月中旬の初雪のあと、稜線はうっすら白い（深さは推定）
  if (region === 'kisokoma' && d >= dayOfYear(10, 14) && d < dayOfYear(12, 1)) for (let k = 0; k < BANDS; k++) cold[k] = Math.max(cold[k], 2 * smoothstep(2600, 2900, k * BAND));
  return { cold, sun: cold.map((v) => v * 0.45), tree: deep ? 0.35 : 0, wet: 0, acc: 0, frost: newFrost() };
}

/** 積もる深さの上限（cm）。高尾は 5〜10 cm */
const capOf = (s: GameState) => (s.terrain.region.id === 'takao' ? 10 : 60);
const doyOf = (s: GameState) => dayOfYear(s.season.month, s.season.day) + s.day;
/** 日ざしの強さ 0〜1（太陽の高さと雲） */
const sunny = (s: GameState) => smoothstep(2, 30, s.sun.elev) * (1 - 0.95 * smoothstep(0.2, 0.8, s.weather.now.cloud));

/** 新雪が積もり、解ける。気温は標高ごとに見る（1℃ より寒い所は雪、暖かい所は雨） */
export function stepCover(s: GameState, dt: number) {
  const c = s.cover;
  c.acc += dt;
  if (c.acc < 60) return;
  stepFrost(s, c.acc / 3600, sunny(s));
  const h = c.acc / 3600, w = s.weather.now, fall = Math.min(1, w.rain + w.snowfall), lit = sunny(s), doy = doyOf(s), cap = capOf(s);
  c.acc = 0;
  let melt = 0;
  for (let k = 0; k < BANDS; k++) {
    const air = airTemp(doy, s.clock, k * BAND, s.weather);
    const add = fall > 0.05 && air < 1 ? fall * 4 * h : 0, rain = fall > 0.05 && air >= 1 ? fall * 1.6 : 0;
    // 日陰：暖かさだけ。日なた：日ざしでも（氷点下でも少しずつ）
    const a = (Math.max(0, air) * 0.018 + rain) * h, b = (lit * Math.max(0.4, air + 6) * 0.075 + Math.max(0, air) * 0.03 + rain) * h;
    if (c.sun[k] > 0.2 && b > 0) melt = Math.max(melt, lit * smoothstep(-6, 2, air));
    c.cold[k] = clamp(c.cold[k] + add - a, 0, cap);
    c.sun[k] = clamp(c.sun[k] + add - b, 0, cap);
  }
  const air = airTemp(doy, s.clock, s.player.y, s.weather);
  // 枝の雪：降っているあいだに付き、日が当たると約 1.5 時間、暖かければ 3 時間、風で少しずつ落ちる
  c.tree = clamp(fall > 0.05 && air < 1 ? c.tree + fall * h * 1.2 : c.tree - h * (lit / 1.5 + (air > 1 ? 1 / 3 : 0) + w.wind / 200), 0, 1);
  // ぬれ：20 分ほどでぬれ、晴れて約 3 時間、くもりや夜は約 8 時間で乾く。ガスの中では乾かない
  const wetIn = Math.max(w.rain > 0.2 || (w.snowfall > 0.05 && air >= 1) ? 3.2 * clamp(fall / 0.6, 0.4, 1.4) : 0, 0);
  if (wetIn) c.wet = Math.min(1, c.wet + wetIn * h);
  else c.wet = Math.max(0, c.wet - h * (w.fog > 0.01 ? 0 : 1 / 8 + (1 / 3 - 1 / 8) * lit));
  // 雪が解ける日なたは、しめっている
  if (melt > 0.3) c.wet = Math.max(c.wet, Math.min(0.45, melt * 0.6));
}

/** 積もった所の下の端の標高と、白さ 0〜1（3 cm で 1） */
export function coverLine(v: number[]): { y: number; amt: number } {
  let top = BANDS - 1;
  while (top > 0 && v[top] < 0.8) top--;
  if (v[top] < 0.8) return { y: 1e5, amt: 0 };
  let k = top;
  while (k > 0 && v[k - 1] >= 0.8) k--;
  const y = k === 0 ? -1000 : (k - (v[k] - 0.8) / Math.max(1e-6, v[k] - v[k - 1])) * BAND;
  return { y, amt: clamp(Math.max(...v) / 3, 0, 1) };
}

/** 新しい雪の深さ（cm、日陰）を、その標高で */
export const freshAt = (c: Cover, y: number) => { const f = clamp(y / BAND, 0, BANDS - 1.001), k = Math.floor(f); return c.cold[k] + (c.cold[k + 1] - c.cold[k]) * (f - k); };

/** 確認モードの空もよう */
export type Sky = 'clear' | 'rain' | 'after' | 'snow' | 'frost' | 'bow' | 'cap';
export const SKIES: [Sky, string][] = [['clear', '晴れ'], ['rain', '雨'], ['after', '雨上がり'], ['snow', '雪の朝'], ['frost', '霜の朝（冷えこんだ朝）'], ['bow', '虹（雨の上がりぎわ）'], ['cap', '下り坂の前（富士山の笠雲）']];

/** 確認モード：空もようを決め、地面をその状態にする。雪の朝は、夜に 10 cm 降った次の朝（朝 5 時に 1℃ より寒い標高から上）。その場所に積もらなければ false */
export function setSky(s: GameState, sky: Sky, y: number): boolean {
  const c = (s.cover = newCover(s.season.month, s.season.day, s.terrain.region.id)), doy = doyOf(s);
  forceWeather(s.weather, sky === 'rain' ? 'rain' : 'clear', s.hours);
  // 雨は、ひと晩降りつづいた大雨にする（沢の水が増えて濁る）。雨上がりは次の日
  s.off.rainMm = sky === 'rain' ? 50 : sky === 'after' ? 35 : 0;
  const q = rainStep(s.off.rainMm);
  if (s.terrain.water.rain !== q) { s.terrain.water.rain = q; s.terrain.rev++; }
  if (sky === 'rain') c.wet = 1;
  if (sky === 'after') c.wet = 0.85;
  c.shimo = sky === 'frost';
  setFrost(s, sky === 'frost', y);
  // 虹：雨が弱まり、雲が切れたところ
  if (sky === 'bow') { Object.assign(s.weather.now, { rain: 0.16, cloud: 0.3 }); c.wet = 1; }
  // 笠雲：いまは晴れ。3 時間あとから風と雨
  if (sky === 'cap') { const b = Math.floor(s.hours / 3); s.weather.plan = s.weather.plan.map((k, i) => (i > b ? 'storm' : k)); }
  if (sky !== 'snow') return true;
  // 寒気が入った朝：いつもの晴れた朝より 4℃ 低い
  for (let k = 0; k < BANDS; k++) {
    const air = airTemp(doy, 5, k * BAND, s.weather) - 4, d = 10 * smoothstep(1.5, -0.5, air);
    c.cold[k] = Math.max(c.cold[k], d);
    c.sun[k] = Math.max(c.sun[k], d * (1 - smoothstep(9, 13, s.clock) * smoothstep(-4, 3, air + 4)));
  }
  c.tree = 1 - smoothstep(8, 10, s.clock);
  return freshAt(c, y) > 0.8;
}
