// 「眺める」モード（指示書 10-9）：自動で縦走を最後まで歩き、山頂・小屋・見晴らしのよい所で止まって、山の名前と解説を出す。
// けが・事故・疲れは起きない（sandbox）。経験値・お金・図鑑には関係しない
import { peakDef } from './mountains.ts';
import { altOf, exposureAt, groundAt, heightAt, type Place } from './terrain.ts';
import { ENDED, type GameState } from './state.ts';
import { plannedKind, WEATHER, type WeatherKind } from './weather.ts';

export interface WatchStop { kind: 'peak' | 'hut' | 'view' | 'spot'; name: string; alt: number; text: string; /** 止まっている長さ（実時間の秒） */ sec: number; t: number }
export interface Watch { stop: WatchStop | null; seen: string[]; /** 歩くのを止めている */ pause: boolean; /** 前に止まってから歩いた距離の起点（m） */ from: number; n: number }

const CALM = (k: WeatherKind): WeatherKind => (k === 'clear' ? 'clear' : 'cloudy');
/** 出発したばかりのゲームを「眺める」にする */
export function beginWatch(s: GameState) {
  s.watch = { stop: null, seen: [], pause: false, from: 0, n: 0 };
  s.sandbox = true; s.autoQuake = false; s.hazardLevel = 0; s.bugs = false; s.auto = true; s.hives = [];
  const w = s.weather;
  // 荒れた天気はくもりにする。晴れ間が続くように、くもりは 3 回に 1 回だけ残す
  w.plan = w.plan.map((k, i) => (CALM(k) === 'cloudy' && i % 3 ? 'clear' : CALM(k)));
  w.forecast = [...w.plan]; w.real = undefined; w.cold = null; w.hot = undefined; w.override = null;
  // 出発のときの雨や霧も残さない
  w.kind = plannedKind(w, s.hours);
  const { label: _l, icon: _i, ...now } = WEATHER[w.kind];
  w.now = { ...now };
}
/** 体はいつも元気なまま */
function keepWell(s: GameState) {
  for (const b of [s.player, ...s.party]) Object.assign(b, { hp: 100, fatigue: 0, breath: 0, wet: 0, ams: 0, core: Math.max(36.8, b.core) });
  s.player.mental = 100; s.player.bleeding = 0; s.toilet = 0; s.heat.rest = false; s.player.core = Math.min(37.4, s.player.core);
}

const near = (s: GameState, r: number, ok: (p: Place) => boolean) => {
  let best: Place | null = null, d = r;
  for (const p of s.terrain.places) { if (!ok(p)) continue; const q = Math.hypot(p.x - s.player.x, p.z - s.player.z); if (q < d) { d = q; best = p; } }
  return best;
};
const areaText = (n: string) => { const d = peakDef(n); return d ? `${d.rank ? `${d.rank}。` : ''}${d.note}` : ''; };
function hutText(p: Place): string {
  const h = p.hut;
  if (!h) return '';
  return [h.restOnly ? '休憩だけの小屋' : h.lodge ? '泊まれる山小屋' : '', h.tent ? 'テント場がある' : '', h.cafe ? `${h.cafe}もある` : ''].filter(Boolean).join('。');
}
/** 見晴らしのよい稜線か：尾根の上で、まわりが落ちている */
function open(s: GameState): boolean {
  const p = s.player;
  if (p.y < 2350 - s.terrain.region.vegShift || exposureAt(s.terrain, p.x, p.z) < 0.55) return false; // 林の中では見えない
  let low = 0;
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; if (heightAt(s.terrain, p.x + Math.cos(a) * 220, p.z + Math.sin(a) * 220) < p.y - 45) low++; }
  return low >= 4;
}
/** いま止まって眺める所があれば返す */
export function nextStop(s: GameState): WatchStop | null {
  const w = s.watch!, seen = (n: string) => w.seen.includes(n), start = s.route?.stops[0]?.name;
  const make = (kind: WatchStop['kind'], name: string, alt: number, text: string, sec: number): WatchStop => ({ kind, name, alt, text, sec, t: 0 });
  const pk = near(s, 120, (p) => p.kind === 'peak' && !seen(p.name) && s.stats.summits.includes(p.name));
  if (pk) return make('peak', pk.name, altOf(pk), areaText(pk.name), 24);
  const hut = near(s, 45, (p) => p.kind === 'hut' && !seen(p.name) && p.name !== start);
  if (hut) return make('hut', hut.name, altOf(hut), hutText(hut), 10);
  const spot = near(s, 25, (p) => (p.kind === 'landmark' || p.kind === 'pond' || p.kind === 'fall' || p.kind === 'bridge') && !seen(p.name));
  if (spot) return make('spot', spot.name, Math.round(s.player.y), '', 9);
  if (s.stats.dist - w.from > 1500 && s.sun.elev > 0 && !near(s, 300, (p) => (p.kind === 'peak' || p.kind === 'hut') && !seen(p.name)) && open(s)) return make('view', '稜線からの眺め', Math.round(s.player.y), '', 14);
  return null;
}
/** 1 フレームごと。止まって眺めているあいだは true（山の時間も止める）。pass は時間を進める（秒） */
export function watchTick(s: GameState, dt: number, say: (t: string) => void, pass: (sec: number) => void): boolean {
  const w = s.watch!, p = s.player;
  if (ENDED.includes(p.mode)) return false;
  keepWell(s);
  if (w.stop) {
    w.stop.t += dt;
    if (w.stop.t < w.stop.sec) { p.moving = false; p.speed = 0; return true; }
    const was = w.stop;
    w.stop = null; w.from = s.stats.dist;
    if (was.kind === 'hut' && s.clock >= 15) night(s, say, pass, `${was.name}で泊まった`);
  }
  if (w.pause) { p.moving = false; p.speed = 0; return true; }
  if (s.clock >= 19 || s.clock < 3.5) night(s, say, pass, '日が暮れたので、朝まで時間を進めた');
  const g = groundAt(s.terrain, p.x, p.z), c = p.mode !== 'walk' || g.ladder || g.nearLadder || g.chain ? null : nextStop(s);
  if (c) { w.stop = c; w.seen.push(c.name === '稜線からの眺め' ? `view${++w.n}` : c.name); p.moving = false; p.speed = 0; return true; }
  if (p.mode === 'rest') p.mode = 'walk';
  s.auto = true;
  return false;
}
/** 朝 5 時まで時間を進める */
function night(s: GameState, say: (t: string) => void, pass: (sec: number) => void, text: string) {
  const h = (29 - s.clock) % 24;
  pass(h * 3600);
  keepWell(s);
  s.npcs.length = 0; s.animals.length = 0;
  say(`${text}。朝 5 時に出発`);
}
export const watchNext = (s: GameState) => { if (s.watch?.stop) s.watch.stop.t = 1e9; };
