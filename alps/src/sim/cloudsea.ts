// 雲海とブロッケン現象の条件（指示書 10-8）
// 雲海：前の日に雨やガスで空気が湿り、夜に晴れて冷え、風の弱い朝に谷へ雲がたまる。日が高くなると上がって消える。
// ブロッケン：低い太陽を背にして、足もとの谷側に霧があるとき、自分の影のまわりに虹色の輪が出る。
// 起きるしくみはよく知られたとおり。割合・雲の高さ・時刻の細かい値はゲームの値（推定）
import { holdFor } from './log.ts';
import { clamp, smoothstep } from './noise.ts';
import { dayOfYear, sunPosition, type SeasonId } from './season.ts';
import { heightAt } from './terrain.ts';
import { plannedKind, realAt, WEATHER, type Weather, type WeatherKind } from './weather.ts';
import type { GameState } from './state.ts';
import type { RegionId } from './regions.ts';

/** 雲の上の面の高さ（m）：低い朝と高い朝 */
const TOP: Record<RegionId, [number, number]> = { alps: [1750, 2450], fuji: [1200, 2500], tanigawa: [800, 1600], tanzawa: [450, 1100], takao: [220, 480], kisokoma: [1500, 2500] /* 推定 */, akadake: [1500, 2300] /* 推定 */ };
const SEASON: Record<SeasonId, number> = { spring: 0.05, rainy: 0.1, summer: 0.02, autumn: 0.16, winter: -0.12 };
const DAMP: Partial<Record<WeatherKind, number>> = { rain: 1, thunder: 1, storm: 1, fog: 0.8, snow: 0.6, blizzard: 0.5, cloudy: 0.25 };
const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

/** 出発から day 日目（0 が出発日）の朝に、雲海が出る見込み（0〜0.9）。kind は予報でも本物の予定でもよい */
export function seaChance(day: number, season: SeasonId, kind: (h: number) => WeatherKind, wind: (h: number) => number = (h) => WEATHER[kind(h)].wind): number {
  const dawn = day * 24 + 5, at = (h: number) => kind(Math.max(0, h));
  const k = at(dawn);
  if (k !== 'clear' && k !== 'cloudy') return 0;
  const v = Math.max(wind(Math.max(0, dawn)), wind(Math.max(0, dawn - 3)));
  if (v > 8) return 0;
  let clear = 0, damp = 0;
  for (const h of [-6, -3, 0]) clear += at(dawn + h) === 'clear' ? 1 / 3 : 0;
  for (let h = -33; h <= -6; h += 3) damp = Math.max(damp, (DAMP[at(dawn + h)] ?? 0) * (h >= -18 ? 1 : 0.7));
  return clamp((0.12 + 0.34 * clear + 0.36 * damp + SEASON[season]) * (1 - smoothstep(4.5, 8, v)), 0, 0.9);
}
/** 予報から見た、day 日目の朝の見込み */
export const seaForecast = (w: Weather, day: number, season: SeasonId) =>
  seaChance(day, season, (h) => w.real?.[Math.floor(h)]?.kind ?? w.forecast[clamp(Math.floor(h / 3), 0, w.forecast.length - 1)]);
export const seaWord = (p: number) => (p >= 0.6 ? '出やすい' : p >= 0.35 ? '出るかもしれない' : '出にくい');

type S = Pick<GameState, 'skySeed' | 'weather' | 'season' | 'terrain' | 'hours' | 'clock'>;
/** その日の雲海の上の面の高さ。出ない日は null */
export function seaTop(s: Pick<S, 'skySeed' | 'weather' | 'season' | 'terrain'>, day: number): number | null {
  const w = s.weather, p = seaChance(day, s.season.id, (h) => plannedKind(w, h), (h) => realAt(w, h)?.wind ?? WEATHER[plannedKind(w, h)].wind);
  if (hash(s.skySeed + 0.5, day + 1) >= p) return null;
  const [lo, hi] = TOP[s.terrain.region.id];
  return lo + hash(s.skySeed + 9.5, day + 3) * (hi - lo);
}
/** いまの雲海：上の面の高さと濃さ（0〜1）。夜ふけにたまり、日の出から 3 時間ほどで切れはじめ、上がりながら消える */
export function cloudSea(s: S): { y: number; a: number } | null {
  const eve = s.clock >= 20, day = Math.floor(s.hours / 24) + (eve ? 1 : 0);
  if (!eve && s.clock > 12) return null;
  const top = seaTop(s, day);
  if (top === null) return null;
  const rise = sunrise(doyIn(s, day)), h = eve ? s.clock - 24 : s.clock;
  const a = smoothstep(-4, 0, h) * (1 - smoothstep(rise + 2.5, rise + 5.5, h)) * (1 - smoothstep(0.0003, 0.003, s.weather.now.fog)) * (1 - smoothstep(7, 11, s.weather.now.wind));
  return a > 0.01 ? { y: top + 220 * smoothstep(rise + 1.5, rise + 5.5, h), a } : null;
}
const doyIn = (s: S, day: number) => dayOfYear(s.season.month, s.season.day) + day;
/** 日の出の時刻（太陽の高さが 0 を超える時刻） */
export function sunrise(doy: number): number {
  let lo = 3, hi = 9;
  for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (sunPosition(doy, m).elev > 0) hi = m; else lo = m; }
  return hi;
}

/** ブロッケン現象：出ていないと null。a は濃さ、x・y・z は影のほうを向く長さ 1 の向き */
export function brocken(s: GameState): { a: number; x: number; y: number; z: number } | null {
  const e = s.sun.elev, w = s.weather, p = s.player;
  if (e < 3 || e > 38 || s.inside || (w.kind !== 'clear' && w.kind !== 'cloudy') || w.now.fog > 0.002 || w.now.wind > 10) return null;
  // 足もとの霧：雲海がすぐ下まで来ているか、前後 2 時間にガスや雨がある（切れ目に日が差す）
  const sea = cloudSea(s), below = sea ? p.y - sea.y : 1e9;
  const near = below > 30 ? (1 - smoothstep(250, 700, below)) * (sea?.a ?? 0) : 0;
  const gas = [-2, 2].some((h) => { const k = plannedKind(w, Math.max(0, s.hours + h)); return k === 'fog' || k === 'rain'; }) ? 0.9 : 0;
  // 霧は湧いては切れる（6 分ほどの周期）
  const puff = smoothstep(-0.1, 0.5, Math.sin(s.t / 57 + s.skySeed) + 0.4 * Math.sin(s.t / 23));
  const a = Math.max(near, gas) * puff * (1 - 0.5 * smoothstep(0.4, 0.9, w.now.cloud)) * smoothstep(3, 6, e) * (1 - smoothstep(30, 38, e));
  if (a < 0.08) return null;
  // 太陽と反対へ下がる線が、地面にさえぎられない（谷側が落ちている。平らな所のまん中では、足もとの地面に隠れて見えない）
  const el = (e * Math.PI) / 180, az = (s.sun.azim * Math.PI) / 180;
  const x = -Math.sin(az) * Math.cos(el), z = Math.cos(az) * Math.cos(el), y = -Math.sin(el);
  for (const d of [6, 12, 25, 45, 60]) if (heightAt(s.terrain, p.x + x * d, p.z + z * d) > p.y + 1.6 + y * d - d * 0.03) return null;
  return { a, x, y, z };
}

/** 見えたことを知らせる（1 回の山行で 1 度ずつ）。数秒ごとに呼ぶ */
export function stepSkyShow(s: GameState, say: (text: string) => void) {
  const st = s.stats;
  if (!st.sea && s.light > 0.12) {
    const c = cloudSea(s);
    if (c && c.a > 0.5 && s.player.y > c.y + 150 && !s.inside) { st.sea = true; holdFor(s, 'sea', 15, '☁', '雲海'); s.player.mental = Math.min(100, s.player.mental + 8); say('谷が雲で埋まっている。雲海だ！ 日が高くなると消えていく'); }
  }
  if (!st.brocken) {
    const b = brocken(s);
    if (b && b.a > 0.35) { st.brocken = true; holdFor(s, 'brocken', 15, '🌈', 'ブロッケン現象'); s.player.mental = Math.min(100, s.player.mental + 12); say('太陽と反対の谷側の霧に、自分の影と虹の輪が見える。ブロッケン現象だ！'); }
  }
}
