// 風（指示書 14-1）：向きと、数秒だけ強く吹く突風。描画には依存しない。
// 吹き方・あおられやすさ・前へ進めなくなる強さは、どれもゲームの値（推定）
import { clamp, smoothstep } from './noise.ts';
import { exposureAt, groundAt, S } from './terrain.ts';
import { windAt } from './weather.ts';
import { incidentBusy, markIncident } from './incident.ts';
import { isOff, offFall, techOf } from './offcourse.ts';
import { fromLonLat, trailDistAt } from './terrain.ts';
import { triggerSlip } from './hazards.ts';
import { mulberry32, type Rng } from './rng.ts';
import { say } from './log.ts';
import type { GameState } from './state.ts';

/** 突風：来る前の間（音と草の揺れで気づける）と、吹いている間（秒） */
export const GUST = { warn: 2.4, blow: 3.2 };
export interface Gust { t: number; add: number; dir: number; hit: boolean }
export interface WindState {
  rng: Rng;
  /** 風の吹いていく向き（sin が東、cos が南） */
  dir: number;
  gust: Gust | null;
  /** 次の突風まで（現実の秒。早送りでも間があくように） */
  nextAt: number;
  /** かがんで耐えている残り（秒） */
  brace: number;
  /** この山行であおられて転んだ回数・耐えた回数 */
  blown: number;
  held: number;
}
export const newWind = (seed: number, season: string): WindState => ({ rng: mulberry32(seed * 17 + 3), dir: season === 'winter' ? 0.78 : 1.57, gust: null, nextAt: 20, brace: 0, blown: 0, held: 0 });

/** 天気ごとの、風の吹いていく向き。冬型と雪は北西の風、低気圧の雨は南寄りの風、ふだんは西風 */
export const windToward = (kind: string, season: string) => (kind === 'snow' || kind === 'blizzard' || season === 'winter' ? 0.78 : kind === 'rain' || kind === 'storm' || kind === 'thunder' ? 2.7 : 1.57);

/** 体感温度（℃）：国立登山研修所の研修テキストの数字（10℃・10 m/s で 0℃、0℃・10 m/s で −15℃）に合う、サイプルとパッセルの式 */
export function feelsLike(T: number, v: number): number {
  if (v < 1.8 || T > 25) return T;
  const w = Math.min(v, 22);
  return Math.min(T, 33 - ((10 * Math.sqrt(w) + 10.45 - w) * (33 - T)) / 22.2);
}

/** 突風の強さの形：来る前は静まり、数秒で強まって引く */
export const gustShape = (t: number) => (t < GUST.warn ? 0 : Math.sin(Math.PI * clamp((t - GUST.warn) / GUST.blow, 0, 1)) ** 0.7);

/** 千畳敷カール：西からの風は稜線がさえぎり、底はほぼ無風になる（稜線の風の 3 割。割合は推定） */
const CIRQUE = { lat: [35.7763, 35.7832], lon: [137.8092, 137.8178], y: [2700, 2850] };
export function shelter(s: GameState): number {
  const t = s.terrain, p = s.player;
  if (t.region.id !== 'kisokoma') return 1;
  const [x0, z1] = fromLonLat(t, CIRQUE.lon[0], CIRQUE.lat[0]), [x1, z0] = fromLonLat(t, CIRQUE.lon[1], CIRQUE.lat[1]);
  if (p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1) return 1;
  // 風の来る向きが西（木曽の側）のときだけ
  const west = smoothstep(0.1, 0.6, Math.sin(s.wind.dir));
  return 1 - 0.7 * west * (1 - smoothstep(CIRQUE.y[0], CIRQUE.y[1], p.y));
}
/** 中央アルプスの冬の稜線：晴れた日でも、木曽の側から強い風が吹く（足す 5 m/s は推定） */
export function ridgeWind(s: GameState, exposure: number): number {
  return s.terrain.region.id === 'kisokoma' && s.season.id === 'winter' ? 5 * smoothstep(0.75, 0.95, exposure) * smoothstep(2780, 2860, s.player.y) : 0;
}
/** いまの風（突風こみ、m/s） */
export function windNow(s: GameState, exposure: number): number {
  const g = s.wind.gust;
  return windAt(s.weather, exposure, s.t) * shelter(s) + ridgeWind(s, exposure) + (g ? g.add * gustShape(g.t) * smoothstep(0.15, 0.6, exposure) : 0);
}
/** 突風が見えている（早送りを止め、「かがむ」を出す） */
export const gustOn = (s: GameState) => !!s.wind.gust && s.player.mode === 'walk' && s.wind.gust.add > 6;

/** 歩く速さの倍率。向かい風で遅く、追い風でもふらつく。0 なら進めない */
export function windPace(w: number, headwind: number): number {
  if (w > 33) return 0;
  return 1 - smoothstep(9, 30, w) * (0.2 + 0.55 * Math.max(0, headwind) + 0.1 * Math.max(0, -headwind));
}
/** 突風であおられて足をとられる割合。軽い人・大きな荷物・不慣れ・細い稜線ほど高い */
export const blownChance = (w: number, bodyKg: number, packL: number, balance: number, slope: number) =>
  clamp(smoothstep(15, 40, w) * 0.55 * (65 / bodyKg) ** 1.2 * (1 + 0.008 * Math.max(0, packL - 30)) * Math.exp((40 - balance) / 45) * (0.6 + 0.6 * Math.min(1, slope)), 0, 0.85);

export function brace(s: GameState) {
  if (s.player.mode !== 'walk') return;
  if (s.wind.brace <= 0) say(s, 'かがんで風に耐える', 'info');
  s.wind.brace = Math.max(s.wind.brace, GUST.warn + GUST.blow);
}

export function stepWind(s: GameState, dt: number) {
  const q = s.wind, p = s.player, want = windToward(s.weather.kind, s.season.id);
  q.dir += Math.atan2(Math.sin(want - q.dir), Math.cos(want - q.dir)) * clamp(dt / 1800, 0, 1);
  if (q.brace > 0) q.brace -= dt;
  const g = q.gust;
  if (g) {
    g.t += dt;
    const here = groundAt(s.terrain, p.x, p.z), ex = exposureAt(s.terrain, p.x, p.z);
    if (!g.hit && g.t > GUST.warn + GUST.blow * 0.45) { g.hit = true; if (p.mode === 'walk' && !s.inside) hit(s, ex, !!(here.ladder || here.chain)); }
    if (g.t > GUST.warn + GUST.blow) { q.gust = null; q.nextAt = s.realT + 45 + 60 * q.rng(); if (q.brace > 0) q.brace = 0; }
    return;
  }
  if (p.mode !== 'walk' || s.inside || s.sandbox || s.realT < q.nextAt || incidentBusy(s) || s.hazardLevel === 0) return;
  const ex = exposureAt(s.terrain, p.x, p.z), here = groundAt(s.terrain, p.x, p.z);
  if (ex < 0.42 || here.surf === S.FOREST) return;
  // 鞍部（コル）は風の通り道
  const col = s.terrain.places.some((c) => c.kind === 'col' && Math.abs(c.x - p.x) < 90 && Math.abs(c.z - p.z) < 90);
  const base = windAt(s.weather, ex, s.t) * shelter(s) * (col ? 1.2 : 1);
  if (base < 9 || q.rng() > 1 - Math.exp(-0.02 * smoothstep(8, 22, base) * dt)) return;
  startGust(s, base * (0.45 + 0.6 * q.rng()) * (col ? 1.2 : 1));
}

export function startGust(s: GameState, add: number) {
  const q = s.wind;
  q.gust = { t: 0, add, dir: q.dir + (q.rng() - 0.5) * 0.7, hit: false };
  s.events.push({ type: 'gust' });
  if (add <= 6) return;
  say(s, 'ゴーッという音が近づく。突風が来る！ かがんで耐えよう', 'warn', 1.8);
  // 自動で歩いているとき・慎重に歩いているときは、慣れているほど自分でかがむ
  if ((s.auto || s.player.careful) && q.rng() < 0.45 + techOf(s.player.fit, s.off.exp).balance / 200) brace(s);
}

function hit(s: GameState, ex: number, holding: boolean) {
  const q = s.wind, p = s.player, w = windNow(s, ex);
  if (q.gust!.add <= 6) return;
  const slope = s.env.slopeDeg ? Math.tan((s.env.slopeDeg * Math.PI) / 180) : 0;
  const c = blownChance(w, p.kg, s.gear.pack.liters, techOf(p.fit, s.off.exp).balance, slope) * (q.brace > 0 ? 0.06 : p.careful ? 0.55 : 1) * (holding ? 0.15 : 1) * Math.min(1, s.hazardLevel);
  if (q.rng() < c) {
    q.blown++;
    const why = `突風（${Math.round(w)} m/s）にあおられた`;
    if (isOff(s, p.x, p.z, trailDistAt(s.terrain, p.x, p.z))) offFall(s, why); else triggerSlip(s, why);
    markIncident(s);
    return;
  }
  q.held++;
  p.mental -= q.brace > 0 ? 1 : 4;
  say(s, q.brace > 0 ? `突風（${Math.round(w)} m/s）が過ぎるのを、かがんでやり過ごした` : holding ? `突風（${Math.round(w)} m/s）。つかまって耐えた` : `突風（${Math.round(w)} m/s）でよろけた。次はかがもう`, q.brace > 0 ? 'info' : 'warn', 1.5);
}

/** 突風で横へ押される速さ（m/s）。かがんでいれば動かない */
export function pushOf(s: GameState, exposure: number): [number, number] {
  const g = s.wind.gust;
  if (!g || s.wind.brace > 0) return [0, 0];
  const v = 0.055 * Math.max(0, windNow(s, exposure) - 14) * gustShape(g.t) * (65 / s.player.kg);
  return [Math.sin(g.dir) * v, Math.cos(g.dir) * v];
}
