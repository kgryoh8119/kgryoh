// 空の細かい現象：虹・富士山の笠雲・川霧・ダイヤモンド富士・季節のかすみ（季節と時間帯の 9 通目）
// 確か：虹は太陽と反対側の半径 42° の弧（太陽が 42° より低いとき）、ダイヤモンド富士は高尾山の山頂で冬至の前後（12/20〜24）の 16:15 ごろ、
//       笠雲は湿った風が吹きつけて天気が下り坂のときに出やすいこと、上高地の朝は大正池と梓川に霧が立つこと
// 推定：出る割合・濃さ・川の水温・霧の高さ・かすみの季節の倍率
import { holdFor } from './log.ts';
import { clamp, smoothstep } from './noise.ts';
import { baseTemp, dayOfYear, sunPosition } from './season.ts';
import { shadeOf, sunlitAt } from './shade.ts';
import type { GameState } from './state.ts';
import { azusaAt } from './azusa.ts';
import { inTaisho, taishoDist, taishoNear } from './taisho.ts';
import { sunrise } from './cloudsea.ts';
import { monthly } from './water.ts';
import { plannedKind, realAt, WEATHER, type Weather, type WeatherKind } from './weather.ts';

type W = Pick<Weather, 'now'>;
const rnd = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
const doyNow = (s: Pick<GameState, 'season' | 'day'>) => dayOfYear(s.season.month, s.season.day) + s.day;

// ---------------------------------------------------------------- かすみ
const HAZE = [0.6, 0.6, 1.3, 1.3, 1.3, 1, 1.4, 1.4, 1, 1, 1, 0.6];
/** 遠くの山のかすみ方の倍率。冬は澄み、春（黄砂・花粉）と夏（湿気）はかすむ。霧や雨の濃さには掛けない */
export const hazeSeason = (doy: number, fog = 0) => 1 + (monthly(HAZE, doy) - 1) * (1 - smoothstep(0.00006, 0.0006, fog));

// ---------------------------------------------------------------- 虹
/** 虹の濃さ 0〜1：雨が弱まって雲が切れ、日が差しているとき */
export function rainbow(w: W, sunElev: number): number {
  const n = w.now;
  return smoothstep(0.015, 0.1, n.rain) * (1 - smoothstep(0.35, 0.6, n.rain)) * (1 - smoothstep(0.45, 0.85, n.cloud)) * (1 - smoothstep(0.0012, 0.004, n.fog))
    * smoothstep(-0.5, 2, sunElev) * (1 - smoothstep(39, 42, sunElev));
}

// ---------------------------------------------------------------- 富士山の笠雲
const WET: Partial<Record<WeatherKind, number>> = { storm: 0.9, blizzard: 0.8, rain: 0.5, snow: 0.4 };
/** 笠雲の濃さ 0〜1：いまは晴れかくもりで、2〜24 時間あとに、風をともなう雨や雪が来るとき */
export function capCloud(s: Pick<GameState, 'weather' | 'hours' | 'skySeed'>): number {
  const w = s.weather, k = plannedKind(w, s.hours);
  if (k !== 'clear' && k !== 'cloudy') return 0;
  for (let h = 1; h <= 24; h++) {
    const at = s.hours + h, q = plannedKind(w, at), p = WET[q];
    if (p === undefined) continue;
    const wind = realAt(w, at)?.wind ?? WEATHER[q].wind;
    if (wind < 6 || rnd(s.skySeed + 3.7, Math.floor(at / 24)) > p + 0.03 * (wind - 8)) return 0;
    return smoothstep(24, 19, h) * (1 - smoothstep(0.78, 0.97, w.now.cloud)) * (1 - smoothstep(0.0006, 0.004, w.now.fog));
  }
  return 0;
}

// ---------------------------------------------------------------- 川霧（上高地）
/** 梓川と大正池の水温（℃）。雪解けと湧き水で一年中冷たい。月ごとの値は推定 */
const WATER_T = [5, 5, 5, 5, 5.5, 6, 7, 8, 8, 7.8, 6.5, 5];
/** 川霧が立つ水面か：0 なし・1 川・2 大正池 */
export const mistWater = (x: number, z: number): 0 | 1 | 2 => (taishoNear(x, z) && taishoDist(x, z) < -3 ? (inTaisho(z) ? 2 : 1) : azusaAt(x, z) === 2 ? 1 : 0);
/** 夜明け前に、その場所で霧が立つ強さ 0〜1（日が当たる前の値）。4〜11 月、晴れて風が弱く、空気と水の温度の差が 5℃ より大きい朝 */
export function mistBorn(doy: number, y: number, w: W): number {
  const d = ((doy - 1) % 365 + 365) % 365 + 1;
  if (d < dayOfYear(4, 1) || d > dayOfYear(11, 30)) return 0;
  const n = w.now, air = baseTemp(doy, 4.5, y) + n.temp, water = monthly(WATER_T, d);
  // 夏は、暖かくしめった空気が冷たい水で冷える。秋は、晴れた夜に谷底へたまった冷たい空気（さらに 5.5℃ 低い。推定）に、水の湯気が立つ
  const gap = Math.max(air - water, water - (air - 5.5 * smoothstep(dayOfYear(9, 20), dayOfYear(10, 5), d) - 3 * (1 - smoothstep(dayOfYear(5, 15), dayOfYear(6, 1), d))));
  return smoothstep(4.8, 7, gap) * (1 - smoothstep(0.3, 0.7, n.cloud)) * (1 - smoothstep(3.2, 5, n.wind)) * (1 - smoothstep(0.02, 0.1, n.rain + n.snowfall));
}
/** いまの川霧 0〜1。夜ふけから濃くなり、日が当たって 30 分で消える。(x, z) は見ている所 */
export function riverMist(s: Pick<GameState, 'terrain' | 'weather' | 'season' | 'day' | 'clock' | 'skySeed' | 'sandbox'>, x: number, z: number, y: number): number {
  if (s.terrain.region.id !== 'alps' || y > 1640 || s.clock > 11 || s.clock < 1) return 0;
  const doy = doyNow(s), born = mistBorn(doy, y, s.weather);
  // 条件がそろった朝でも、3 日に 1 日は出ない（推定）。確認モードではいつも出す
  if (born <= 0 || (!s.sandbox && rnd(s.skySeed + 6.1, s.day + 2) < 0.33)) return 0;
  const rise = sunrise(doy);
  let left = 1;
  if (s.clock > rise) {
    // 30 分前から今までに、日が当たっていた割合
    const g = shadeOf(s.terrain); let lit = 0;
    for (const b of [0.45, 0.3, 0.15, 0]) { const q = sunPosition(doy, s.clock - b, s.terrain.region.sun); lit += q.elev < 0 ? 0 : sunlitAt(g, x, z, y + 2, q.elev, q.azim); }
    left = 1 - lit / 4;
  }
  return born * smoothstep(rise - 4, rise - 1, s.clock) * left * (1 - smoothstep(9, 10.5, s.clock));
}

// ---------------------------------------------------------------- ダイヤモンド富士（高尾山）
/** ダイヤモンド富士の見られる日か（高尾山の山頂で、12/20〜24） */
export const diamondDay = (region: string, doy: number) => { const d = ((doy - 1) % 365 + 365) % 365 + 1; return region === 'takao' && d >= dayOfYear(12, 20) && d <= dayOfYear(12, 24); };
/** その日の夕方に、山頂へ人が集まる時刻か */
export const diamondCrowd = (s: Pick<GameState, 'terrain' | 'season' | 'day' | 'clock'>) => s.clock >= 14 && s.clock < 17 && diamondDay(s.terrain.region.id, doyNow(s));

/** 見えたことを知らせる（1 回の山行で 1 度ずつ）。数秒ごとに呼ぶ */
export function stepSkyExtras(s: GameState, say: (text: string) => void) {
  const st = (s.stats.shows ??= {}), p = s.player;
  if (s.inside || clamp(s.light, 0, 1) < 0.08) return;
  const up = (id: 'bow' | 'cap' | 'mist' | 'diamond', icon: string, name: string, m: number, text: string) => { st[id] = true; holdFor(s, id, 12, icon, name); p.mental = Math.min(100, p.mental + m); say(text); };
  if (!st.bow && s.sun.elev < 40 && rainbow(s.weather, s.sun.elev) > 0.35) up('bow', '🌈', '虹', 8, '雨が弱まって、日が差してきた。太陽と反対の空に、虹が出ている！');
  if (!st.mist && s.light > 0.12 && Math.hypot(p.x - 6300, p.z - 20000) < 9000 && nearWater(p.x, p.z) && riverMist(s, p.x, p.z, p.y) > 0.5) up('mist', '🌫', '川霧', 6, '水の上に、薄い霧が流れている。川霧だ。日が当たると、30 分ほどで消える');
  const R = s.terrain.region.id;
  if (!st.cap && (R === 'fuji' ? p.y < 3000 : R === 'takao' && atTop(s)) && capCloud(s) > 0.5) up('cap', '☁', '笠雲', 3, '富士山が笠雲をかぶっている。上空に湿った強い風。天気が下り坂になるしるしだ');
  if (!st.diamond && atTop(s) && s.weather.now.cloud < 0.5 && s.weather.now.fog < 0.001 && diamondDay(R, doyNow(s)) && s.sun.elev < 3.3 && s.sun.elev > 2) up('diamond', '💎', 'ダイヤモンド富士', 15, '富士山の頂上に、夕日が沈んでいく。ダイヤモンド富士だ！ 冬至の前後の数日だけ、高尾山から見られる');
}
const nearWater = (x: number, z: number) => { for (const [a, b] of [[0, 0], [25, 0], [-25, 0], [0, 25], [0, -25], [50, 0], [-50, 0], [0, 50], [0, -50]]) if (mistWater(x + a, z + b)) return true; return false; };
const atTop = (s: GameState) => { const q = s.terrain.region.id === 'takao' && s.terrain.places.find((v) => v.name === '高尾山'); return !!q && Math.hypot(q.x - s.player.x, q.z - s.player.z) < 60; };
