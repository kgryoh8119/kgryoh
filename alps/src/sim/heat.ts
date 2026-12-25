// 夏の低い山の暑さ（指示書 13-9）。暑さ指数（WBGT）を気温・湿度・日射・風から出し、汗で熱を逃がしにくくなる分だけ体温が上がる。
//  - 暑さ指数：小野・登内（2014）の推定式。日射は 1 kW/m²、風は m/s（式の係数は、手もとの知識で入れた。原典との照らし合わせはまだ）
//  - 段階：環境省の「運動に関する指針」（25 警戒・28 厳重警戒・31 危険）
//  - 湿度の目安・木かげの日射・汗の効き・体温ごとの動きにくさは、ゲームの値（推定）。手当ての細かい医学的なことは書かない
import { lowWood } from './coverbands.ts';
import { mulberry32 } from './rng.ts';
import { groundAt, S } from './terrain.ts';
import { clamp } from './noise.ts';
import { say } from './log.ts';
import { hatted } from './uv.ts';
import type { GameState } from './state.ts';

export function wbgt(t: number, rh: number, sr: number, ws: number): number {
  return 0.735 * t + 0.0374 * rh + 0.00292 * t * rh + 7.619 * sr - 4.557 * sr * sr - 0.0572 * ws - 4.064;
}
export const wbgtLabel = (v: number) => (v >= 31 ? '危険' : v >= 28 ? '厳重警戒' : v >= 25 ? '警戒' : v >= 21 ? '注意' : 'ほぼ安全');

const SKY: Record<string, number> = { clear: 0.92, cloudy: 0.5, fog: 0.3, rain: 0.15, storm: 0.1, thunder: 0.2, snow: 0.3, blizzard: 0.15 };
/** 地面に届く日射（kW/m²）。shade は木かげ・屋根の下 */
export const sunKw = (elev: number, sky: string, shade: boolean) => (elev <= 0 ? 0 : Math.sin((elev * Math.PI) / 180) * (SKY[sky] ?? 0.4) * (shade ? 0.2 : 1));

/** 夏の低い山の猛暑日：10 日に 4 日ほど、平年より 3〜6℃ 高い（割合と幅は推定） */
export function hotDay(region: string, month: number, seed: number): number {
  if ((region !== 'takao' && region !== 'tanzawa') || month < 7 || month > 8) return 0;
  const r = mulberry32(Math.abs(seed) * 53 + 19);
  return r() < 0.4 ? 3 + 3 * r() : 0;
}

/** 湿度の目安（%）：昼は低く、朝夕と雨・ガスで高い */
export function humidityOf(sky: string, clock: number): number {
  if (sky === 'rain' || sky === 'storm' || sky === 'thunder' || sky === 'fog') return 92;
  const noon = Math.max(0, Math.cos(((clock - 14) / 24) * Math.PI * 2));
  return (sky === 'clear' ? 82 : 86) - 22 * noon;
}

/** 汗で熱を逃がす力（0.2〜1）。暑さ指数が高いほど、水が足りないほど下がる。20 より涼しければ考えない（undefined） */
export function sweatPower(w: number, waterPct: number, cooled = false): number | undefined {
  if (w < 20) return undefined;
  const k = w < 24 ? 1 : w < 28 ? 1 - ((w - 24) / 4) * 0.15 : w < 31 ? 0.85 - ((w - 28) / 3) * 0.25 : 0.6 - ((w - 31) / 3) * 0.25;
  return clamp(clamp(k, 0.3, 1) * (1 - 0.13 * Math.max(0, waterPct - 1)) + (cooled ? 0.35 : 0), 0.2, 1.2);
}

/** 暑さの具合：0 平気、1 ぼんやり、2 ふらつく、3 動けない */
export const heatStage = (core: number) => (core >= 40 ? 3 : core >= 39.3 ? 2 : core >= 38.7 ? 1 : 0);
export const HEAT_NOTE = ['', '暑さでぼんやり', '熱中症', '熱中症（動けない）'];
export const heatSpeed = (core: number) => [1, 0.8, 0.5, 0.15][heatStage(core)];

export interface Heat { wbgt: number; stage: number; coolUntil: number; rest: boolean; warned: number }
export const newHeat = (): Heat => ({ wbgt: 0, stage: 0, coolUntil: -1, rest: false, warned: 0 });

/** 1 ステップ。汗の効きを返す（体温の計算に渡す） */
export function stepHeat(s: GameState, dt: number, o: { air: number; wind: number; indoor: boolean }): number | undefined {
  const p = s.player, q = s.heat;
  const shade = o.indoor || (groundAt(s.terrain, p.x, p.z).surf === S.FOREST && tallAt(s, 0, 0)) || nearTrees(s);
  const sr = o.indoor ? 0 : sunKw(s.sun.elev, s.weather.kind, shade) * (hatted(s) ? 0.85 : 1);
  q.wbgt = wbgt(o.air, s.weather.now.hum ?? humidityOf(s.weather.kind, s.clock), sr, o.wind);
  const st = heatStage(p.core);
  // 境目で行ったり来たりしても、知らせは具合が悪くなったときだけ
  if (st > q.stage) {
    q.stage = st;
    if (st === 1) say(s, '暑さで頭がぼんやりする。日かげで休んで、水を飲もう。水で首すじを冷やすのもいい（持ち物の「体を冷やす」）', 'warn', 2);
    else if (st === 2) say(s, '熱中症：ふらふらする。すぐに日かげで休んで体を冷やす。このまま歩くと危ない', 'danger', 2.5);
    else say(s, '熱中症：もう動けない。体を冷やしながら助けを呼ぼう', 'danger', 3);
  } else if (p.core < 38.2 && q.stage) { q.stage = 0; say(s, '体の熱が引いて、頭がはっきりしてきた', 'good', 2); }
  // 「厳重警戒」に入ったら 1 回、「危険」でもう 1 回
  const lv = q.wbgt >= 31 ? 2 : q.wbgt >= 28 ? 1 : 0;
  if (lv > q.warned && p.mode === 'walk' && !o.indoor) {
    q.warned = lv;
    say(s, lv === 2 ? `とても蒸し暑い（暑さ指数 ${q.wbgt.toFixed(0)}・危険）。登り続けず、涼しくなるまで日かげで待とう` : `蒸し暑い（暑さ指数 ${q.wbgt.toFixed(0)}・厳重警戒）。10〜20 分おきに休んで、水と塩分をとろう`, 'warn', 2);
  }
  // 自動歩行は、熱がたまったら休み、引いたら歩き出す
  if (!q.rest && s.auto && p.core > 38.45) { q.rest = true; say(s, '暑さで熱がたまってきた。日かげで休む', 'info'); }
  else if (q.rest && (p.core < 37.8 || !s.auto)) q.rest = false;
  if (st === 3) p.hp -= (p.moving ? 0.012 : 0.003) * dt;
  return s.play === 'real' ? sweatPower(q.wbgt, p.thirst / ((p.kg ?? 65) / 100), s.hours < q.coolUntil) : undefined;
}

/** 頭の上をおおう林か（背の低い木の帯は、日が当たる） */
function tallAt(s: GameState, dx: number, dz: number): boolean {
  const t = s.terrain, p = s.player, i = clamp(Math.round((p.z + dz) / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round((p.x + dx) / t.cell), 0, t.nx - 1);
  return t.ground[i] === S.FOREST && !lowWood(t, i);
}
/** 道の上でも、まわり 16 m に林があれば木かげ */
const nearTrees = (s: GameState) => [[16, 0], [-16, 0], [0, 16], [0, -16]].filter(([a, b]) => tallAt(s, a, b)).length >= 2;

/** 首すじ・腕を水でぬらして冷やす（20 分ほど、熱が逃げやすくなる） */
export function coolDown(s: GameState) {
  const n = s.gear.n;
  if (n.water < 0.2) { say(s, '体を冷やす水がない', 'warn'); return; }
  if (s.heat.wbgt < 21 && s.player.core < 38) { say(s, '涼しいので、水で冷やさなくてよさそう', 'info'); return; }
  n.water = Math.round((n.water - 0.2) * 100) / 100;
  s.heat.coolUntil = s.hours + 1 / 3;
  s.player.mental = Math.min(100, s.player.mental + 1);
  say(s, `首すじと腕を水でぬらした。風が当たると涼しい（水 残り ${n.water.toFixed(1)} L）`, 'good');
}
