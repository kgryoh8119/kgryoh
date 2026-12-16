// ゲームの進行：入力を受けて 1 ステップ進める（描画・DOM には依存しない）
import { clamp } from './noise.ts';
import { mulberry32, range } from './rng.ts';
import {
  generateTerrain, heightAt, gradAt, surfaceAt, signalAt, trailDistAt, exposureAt, inField, SURFACES, S,
  type Terrain,
} from './terrain.ts';
import { makeLoadout, packKg, has, DEFAULT_LOADOUT, type ItemId } from './gear.ts';
import { makeWeather, stepWeather, airTemp, windAt, WEATHER, WEATHER_ORDER, type WeatherKind } from './weather.ts';
import { TUNE, walkSpeed, pandolf, windChill, thermalStep, hypothermiaLabel } from './body.ts';
import { slipRate, triggerSlip, forceFall, slideStep, endSlide, pressArrest } from './hazards.ts';
import { startQuake, quakeStep, rocksStep, shakeAmp, blockedByCollapse } from './rockfall.ts';
import { say } from './log.ts';
import { ENDED, type GameState, type Player } from './state.ts';

export type Action =
  | 'quake' | 'slip' | 'arrest' | 'aid' | 'bivouac' | 'rescue' | 'weather'
  | 'down' | 'rain' | 'careful' | 'autoquake' | `warp:${string}`;

export interface Input {
  /** 進みたい向き（ワールド座標の x・z）。長さ 0 なら止まる */
  mx: number;
  mz: number;
  hurry: boolean;
  actions: Action[];
}

export const NO_INPUT: Input = { mx: 0, mz: 0, hurry: false, actions: [] };

/** 1 実秒あたりのゲーム内の時間（秒） */
export const TIME_SCALE = 20;

export interface NewGameOptions {
  seed?: number;
  items?: Iterable<ItemId>;
  terrain?: Terrain;
  weather?: WeatherKind;
  start?: string;
}

export function newGame(o: NewGameOptions = {}): GameState {
  const terrain = o.terrain ?? generateTerrain({ seed: o.seed });
  const start = terrain.places.find((p) => p.id === (o.start ?? 'start'))!;
  const player: Player = {
    x: start.x, z: start.z, y: heightAt(terrain, start.x, start.z), heading: -Math.PI / 2,
    hp: 100, stamina: 100, core: 37, mental: 80,
    mode: 'walk', modeT: 0, careful: false, hurry: false, wearDown: false, wearRain: false,
    fracture: 0, bleeding: 0, lost: false, wet: 0, slide: null,
    speed: 0, grade: 0, metabolicW: 0, moving: false, blocked: null, hypo: null,
  };
  const s: GameState = {
    terrain,
    gear: makeLoadout(o.items ?? DEFAULT_LOADOUT),
    player,
    weather: makeWeather(o.weather ?? 'clear'),
    quake: null,
    rocks: [],
    collapses: [],
    detour: null,
    rescue: null,
    t: 0,
    clock: 6.0,
    rng: mulberry32((o.seed ?? 3180) * 7 + 1),
    events: [],
    log: [],
    nextRockId: 1,
    autoQuake: true,
    nextQuakeAt: 0,
    stats: { slips: 0, slides: 0, rockHits: 0, dist: 0, maxAlt: player.y, minHp: 100 },
    near: null,
    atHut: false,
    env: { airC: 10, feelC: 10, wind: 0, signal: 0, surfName: '', slopeDeg: 0, exposure: 0 },
  };
  s.nextQuakeAt = range(s.rng, 90, 180);
  say(s, `${start.name}から出発。目標は大キレットを越えて北穂高小屋`, 'info');
  return s;
}

export function step(s: GameState, input: Input, dtIn: number) {
  const dt = Math.min(dtIn, 0.05);
  const p = s.player;
  if (ENDED.includes(p.mode)) {
    for (const a of input.actions) if (a === 'weather') cycleWeather(s);
    return;
  }
  s.t += dt;
  s.clock = (s.clock + (dt * TIME_SCALE) / 3600) % 24;
  stepWeather(s.weather, dt);

  for (const a of input.actions) doAction(s, a);
  // 自動の地震（テスト用タイマー）
  if (s.autoQuake && !s.quake && s.t >= s.nextQuakeAt) {
    startQuake(s);
    s.nextQuakeAt = s.t + range(s.rng, 240, 480);
  }

  const t = s.terrain;
  const surf = surfaceAt(t, p.x, p.z);
  const exposure = exposureAt(t, p.x, p.z);
  const [gx, gz] = gradAt(t, p.x, p.z);
  const slope = Math.hypot(gx, gz);
  const shake = shakeAmp(s.quake);
  const kg = packKg(s.gear);

  // 近くの小屋
  s.near = null;
  s.atHut = false;
  for (const pl of t.places) {
    const d = Math.hypot(pl.x - p.x, pl.z - p.z);
    if (d < 22) s.near = pl.name;
    if (pl.kind === 'hut' && d < 16) s.atHut = true;
  }

  // ---- 動き
  p.moving = false;
  p.blocked = null;
  if (p.mode === 'slide') {
    if (input.actions.includes('arrest')) pressArrest(s);
    if (slideStep(s, dt)) endSlide(s);
  } else if (p.mode === 'down' || p.mode === 'treat') {
    p.modeT -= dt;
    p.speed = 0;
    if (p.modeT <= 0) {
      if (p.mode === 'treat') finishAid(s);
      p.mode = 'walk';
    }
  } else if (p.mode === 'bivouac') {
    p.speed = 0;
    if (Math.hypot(input.mx, input.mz) > 0.1) {
      p.mode = 'walk';
      say(s, 'ビバークをやめて歩き出した', 'info');
    }
  } else if (p.mode === 'walk') {
    walk(s, input, dt, kg);
  }

  // ---- 足を滑らせる判定（歩行中・揺れの最中）
  if (p.mode === 'walk' || p.mode === 'bivouac') {
    const wind = windAt(s.weather, exposure, s.t) * (p.mode === 'bivouac' ? 0.15 : 1);
    const rate = slipRate({
      surf, slope, stamina: p.stamina, packKg: kg, wind, exposure,
      wet: s.weather.now.rain > 0.3, moving: p.moving, hurry: p.hurry, careful: p.careful || p.mode === 'bivouac',
      shake, fracture: p.fracture, mental: p.mental,
    });
    if (s.rng() < 1 - Math.exp(-rate * dt)) triggerSlip(s, shake > 0.1 ? '揺れで足をとられた' : p.stamina < 10 ? 'ばてて足がもつれた' : '足を滑らせた');
  }

  quakeStep(s, dt);
  rocksStep(s, dt);
  physiology(s, dt, surf, exposure, kg);
  checkPlace(s);
  if (s.rescue) stepRescue(s, dt);

  s.stats.maxAlt = Math.max(s.stats.maxAlt, p.y);
  s.stats.minHp = Math.min(s.stats.minHp, p.hp);
  s.env.signal = signalAt(t, p.x, p.z);
  s.env.surfName = SURFACES[surf].name;
  s.env.slopeDeg = Math.atan(slope) * 57.3;
  s.env.exposure = exposure;
  if (p.hp <= 0) {
    p.hp = 0;
    end(s, 'dead', '力尽きた……（遭難死）');
  }
}

function walk(s: GameState, input: Input, dt: number, kg: number) {
  const p = s.player, t = s.terrain;
  const len = Math.hypot(input.mx, input.mz);
  p.hurry = input.hurry && p.stamina > 8 && p.fracture === 0 && !p.careful;
  if (len < 0.1) {
    p.speed = 0;
    p.grade = 0;
    return;
  }
  const dx = input.mx / len, dz = input.mz / len;
  const look = 1.5;
  const h0 = heightAt(t, p.x, p.z), h1 = heightAt(t, p.x + dx * look, p.z + dz * look);
  const g = (h1 - h0) / look;
  p.grade = g;
  p.heading = Math.atan2(dx, dz);
  const surf = surfaceAt(t, p.x, p.z);
  // 登山道（鎖場・ハシゴを含む）の上なら、手も使えばかなり急でも登り下りできる
  const ahead = surfaceAt(t, p.x + dx * look, p.z + dz * look);
  const onTrail = (q: number) => q === S.CHAIN || q === S.TRAIL;
  const lim = surf === S.CHAIN || ahead === S.CHAIN ? 3 : onTrail(surf) && onTrail(ahead) ? 1.7 : 1;
  if (g > TUNE.maxUp * lim) { p.blocked = '急すぎて登れない'; p.speed = 0; return; }
  if (g < -TUNE.maxDown * lim) { p.blocked = '崖だ。ここからは下れない'; p.speed = 0; return; }
  const info = SURFACES[surf];
  const load = 1 / (1 + Math.max(0, kg - 6) * 0.018);
  const inj = p.fracture === 1 ? 0.35 : p.fracture === 2 ? 0.6 : 1;
  const tired = p.stamina < 15 ? 0.45 + 0.55 * (p.stamina / 15) : 1;
  const cold = p.core < 34 ? 0.55 : p.core < 35.5 ? 0.8 : 1;
  const style = p.careful ? TUNE.careful : p.hurry ? TUNE.hurry : 1;
  const vReal = walkSpeed(g) * info.speed * load * inj * tired * cold * style;
  const v = vReal * TUNE.moveScale;
  let nx = p.x + dx * v * dt, nz = p.z + dz * v * dt;
  nx = clamp(nx, 3, t.width - 3);
  nz = clamp(nz, 3, t.depth - 3);
  if (blockedByCollapse(s, nx, nz)) { p.blocked = '崩落していて進めない'; p.speed = 0; return; }
  // 大岩・小屋をよける
  for (const b of t.shelters) {
    const ddx = nx - b.x, ddz = nz - b.z, d = Math.hypot(ddx, ddz), m = b.r + 0.4;
    if (d < m && d > 1e-4) { nx = b.x + (ddx / d) * m; nz = b.z + (ddz / d) * m; }
  }
  for (const hb of t.huts) {
    if (Math.abs(nx - hb.x) < hb.hw + 0.4 && Math.abs(nz - hb.z) < hb.hd + 0.4) { nx = p.x; nz = p.z; p.blocked = '山小屋の壁'; }
  }
  const moved = Math.hypot(nx - p.x, nz - p.z);
  s.stats.dist += moved;
  p.x = nx; p.z = nz;
  p.y = heightAt(t, nx, nz);
  p.speed = moved / dt;
  p.moving = moved > 1e-3;
  p.metabolicW = pandolf(TUNE.bodyKg, kg, vReal, g * 100, info.eta);
}

function physiology(s: GameState, dt: number, surf: number, exposure: number, kg: number) {
  const p = s.player;
  const resting = !p.moving;
  if (resting) p.metabolicW = pandolf(TUNE.bodyKg, kg, 0, 0, 1);
  if (p.mode === 'slide') p.metabolicW = 600;

  // ---- 環境
  const air = airTemp(s.clock, p.y, s.weather);
  let wind = windAt(s.weather, exposure, s.t);
  let rain = s.weather.now.rain;
  let clo = 0.6 + (p.wearDown ? 1.1 : 0) + (p.wearRain ? 0.25 : 0);
  if (p.wearRain) wind *= 0.6;
  if (p.mode === 'bivouac') {
    const tent = has(s.gear, 'tent');
    wind *= tent ? 0.05 : 0.15;
    rain = 0;
    clo += tent ? 2.2 : 0.6;
  }
  let feel = windChill(air, wind);
  if (s.atHut) { feel = 18; rain = 0; wind = 0; }
  p.wet = clamp(p.wet + rain * (p.wearRain ? 0.01 : 0.12) * dt - (s.atHut ? 0.05 : 0.004) * dt, 0, 1);
  const cloEff = clo * (1 - 0.6 * p.wet);
  p.core = thermalStep({ core: p.core, metabolicW: p.metabolicW, feelC: feel, clo: cloEff, dt });
  p.core = clamp(p.core, 25, 40.5);
  s.env.airC = air;
  s.env.feelC = feel;
  s.env.wind = wind;

  // ---- スタミナ
  const over = p.metabolicW - TUNE.sustainW;
  let dS = -over / TUNE.staminaJ;
  if (dS > 0) {
    dS *= resting ? 2.5 : 1;
    if (p.mode === 'bivouac' || s.atHut) dS *= 1.8;
    if (p.core < 35.5) dS *= 0.6;
    if (p.mental < 25) dS *= 0.7;
  } else {
    if (p.core > 38.8) dS *= 1.3;
    // 重い荷物はじわじわ効く
    dS *= 1 + Math.max(0, kg - 8) * 0.04;
  }
  if (p.fracture === 1 && p.moving) dS -= 0.4;
  p.stamina = clamp(p.stamina + dS * dt, 0, 100);

  // ---- 体力
  if (p.bleeding > 0) {
    p.hp -= p.bleeding * dt;
    // かすり傷の出血はしばらくすると止まる
    if (p.bleeding < 0.1) p.bleeding = Math.max(0, p.bleeding - 0.0006 * dt);
  }
  if (p.core < 32) p.hp -= 0.9 * dt;
  else if (p.core < 34) p.hp -= 0.25 * dt;
  if (p.bleeding <= 0 && p.core > 36 && resting && p.stamina > 50) p.hp += (s.atHut ? 0.4 : 0.04) * dt;
  p.hp = Math.min(100, p.hp);

  // ---- メンタル
  let dM = s.weather.now.mental;
  if (p.lost) dM -= 0.25;
  if (p.bleeding > 0) dM -= 0.2;
  if (p.fracture === 1) dM -= 0.15;
  if (p.core < 35.5) dM -= 0.2;
  if (p.hp < 30) dM -= 0.2;
  if (s.atHut) dM += 1.2;
  if (p.mode === 'bivouac') dM += 0.15;
  p.mental = clamp(p.mental + dM * dt, 0, 100);
  void surf;

  // ---- 体の状態の知らせ（変わったときだけ）
  const hypo = hypothermiaLabel(p.core);
  if (hypo && hypo !== p.hypo) say(s, `${hypo}：体が冷えている。防寒着（G）・レインウェア（R）・ビバーク（B）`, 'warn', 2.5);
  p.hypo = hypo;
}

function checkPlace(s: GameState) {
  const p = s.player, t = s.terrain;
  if (p.mode === 'slide') return;
  const td = trailDistAt(t, p.x, p.z);
  if (!p.lost && td > 40) {
    p.lost = true;
    say(s, '道迷い：登山道から大きく外れた（遭難モード）', 'danger', 3);
  } else if (p.lost && td < 6) {
    p.lost = false;
    say(s, '登山道に戻った', 'good', 2);
  }
  const goal = t.places.find((q) => q.id === 'kitaho')!;
  if (Math.hypot(goal.x - p.x, goal.z - p.z) < 16) end(s, 'goal', '北穂高小屋に到着！ 大キレット縦走 成功');
  const exit = t.places.find((q) => q.id === 'exit')!;
  if (Math.hypot(exit.x - p.x, exit.z - p.z) < 20) end(s, 'escaped', '槍沢を下りきった。エスケープ成功（下山）');
}

function stepRescue(s: GameState, dt: number) {
  const r = s.rescue!;
  const k = s.weather.kind;
  const rate = k === 'clear' ? 1 : k === 'fog' ? 0.35 : 0;
  if (rate === 0 && !r.waitingMsg) {
    r.waitingMsg = true;
    say(s, '悪天候でヘリが飛べない。天気の回復まで耐えろ', 'warn', 2.5);
  }
  if (rate > 0) r.waitingMsg = false;
  r.eta -= dt * rate;
  if (r.eta <= 0) end(s, 'rescued', '救助ヘリに吊り上げられた。生還！');
}

function end(s: GameState, mode: GameState['player']['mode'], text: string) {
  const p = s.player;
  if (ENDED.includes(p.mode)) return;
  p.mode = mode;
  p.slide = null;
  say(s, text, mode === 'dead' ? 'danger' : 'good', 6);
  s.events.push({ type: 'end', mode });
}

export function cycleWeather(s: GameState) {
  const i = WEATHER_ORDER.indexOf(s.weather.kind);
  s.weather.kind = WEATHER_ORDER[(i + 1) % WEATHER_ORDER.length];
  say(s, `天気：${WEATHER[s.weather.kind].label}`, s.weather.kind === 'storm' ? 'warn' : 'info', 1.5);
}

function doAction(s: GameState, a: Action) {
  const p = s.player;
  if (a === 'quake') { if (s.quake) say(s, 'まだ揺れている', 'info'); else startQuake(s); return; }
  if (a === 'weather') { cycleWeather(s); return; }
  if (a === 'autoquake') {
    s.autoQuake = !s.autoQuake;
    if (s.autoQuake) s.nextQuakeAt = s.t + range(s.rng, 60, 180);
    say(s, `地震の自動発生（テスト）：${s.autoQuake ? 'オン' : 'オフ'}`, 'info');
    return;
  }
  if (a.startsWith('warp:')) { warp(s, a.slice(5)); return; }
  if (a === 'arrest') return; // 滑落中の処理で扱う
  if (p.mode === 'slide') return;
  if (a === 'slip') {
    if (p.mode !== 'walk' && p.mode !== 'bivouac') return;
    forceFall(s, '（テスト）足を踏み外した');
    return;
  }
  if (a === 'careful') { p.careful = !p.careful; say(s, p.careful ? '慎重に歩く（しゃがむ）' : 'ふつうに歩く', 'info'); return; }
  if (a === 'down') {
    if (!has(s.gear, 'down')) { say(s, '防寒着を持っていない', 'warn'); return; }
    p.wearDown = !p.wearDown;
    say(s, p.wearDown ? '防寒着を着た' : '防寒着を脱いだ', 'info');
    return;
  }
  if (a === 'rain') {
    if (!has(s.gear, 'rain')) { say(s, 'レインウェアを持っていない', 'warn'); return; }
    p.wearRain = !p.wearRain;
    say(s, p.wearRain ? 'レインウェアを着た' : 'レインウェアを脱いだ', 'info');
    return;
  }
  if (a === 'aid') {
    if (s.gear.firstAidLeft <= 0) { say(s, has(s.gear, 'firstaid') ? '救急用品を使い切った' : 'ファーストエイドキットを持っていない', 'warn'); return; }
    if (p.bleeding <= 0 && p.fracture !== 1 && p.hp > 90) { say(s, '手当てが必要なけがはない', 'info'); return; }
    if (p.mode !== 'walk' && p.mode !== 'bivouac') return;
    p.mode = 'treat';
    p.modeT = 3;
    say(s, '応急処置をしている…', 'info');
    return;
  }
  if (a === 'bivouac') {
    if (p.mode === 'bivouac') { p.mode = 'walk'; say(s, 'ツェルトをたたんだ', 'info'); return; }
    if (!has(s.gear, 'tsuelt') && !has(s.gear, 'tent')) { say(s, 'ツェルトもテントも持っていない', 'warn'); return; }
    if (p.mode !== 'walk') return;
    p.mode = 'bivouac';
    say(s, has(s.gear, 'tent') ? 'テントを張ってビバーク（動くとやめる）' : 'ツェルトをかぶってビバーク（動くとやめる）', 'info', 1.5);
    return;
  }
  if (a === 'rescue') {
    if (s.rescue) { say(s, `救助を待っている（あと約 ${Math.ceil(s.rescue.eta)} 秒・晴れているとき）`, 'info'); return; }
    if (!has(s.gear, 'phone')) { say(s, 'スマートフォンを持っていない', 'warn'); return; }
    const sig = signalAt(s.terrain, p.x, p.z);
    if (sig < 0.4) { say(s, `圏外（電波 ${Math.round(sig * 100)}%）。見晴らしのよい尾根へ登れば入るかも`, 'warn', 2); return; }
    s.rescue = { eta: 75, waitingMsg: false };
    say(s, '110 番（山岳救助）につながった。ヘリが向かう。その場で待て', 'good', 3);
  }
}

function finishAid(s: GameState) {
  const p = s.player;
  s.gear.firstAidLeft--;
  const done: string[] = [];
  if (p.bleeding > 0) { p.bleeding = 0; done.push('止血'); }
  if (p.fracture === 1) { p.fracture = 2; done.push('骨折を固定'); }
  p.hp = Math.min(100, p.hp + 6);
  p.mental = Math.min(100, p.mental + 8);
  say(s, `応急処置：${done.length ? done.join('・') : '傷の手当て'}（残り ${s.gear.firstAidLeft} 回）`, 'good', 1.8);
}

/** テスト用：地点へ移動する */
export function warp(s: GameState, id: string) {
  const t = s.terrain;
  const pl = t.places.find((q) => q.id === id);
  if (!pl) return;
  const p = s.player;
  // 小屋の中ではなく、すぐそばの登山道の上へ
  let best = { x: pl.x, z: pl.z, d: Infinity };
  for (const tr of t.trails) for (const q of tr.pts) {
    const d = Math.hypot(q.x - pl.x, q.z - pl.z);
    const inHut = t.huts.some((h) => Math.abs(q.x - h.x) < h.hw + 1 && Math.abs(q.z - h.z) < h.hd + 1);
    if (!inHut && d < best.d && d > (pl.kind === 'hut' ? 3 : -1)) best = { x: q.x, z: q.z, d };
  }
  p.x = best.x; p.z = best.z; p.y = heightAt(t, p.x, p.z);
  p.mode = 'walk'; p.slide = null; p.lost = false;
  say(s, `（テスト）${pl.name}へ移動`, 'info');
}

export const isEnded = (s: GameState) => ENDED.includes(s.player.mode);
export { inField, S };
