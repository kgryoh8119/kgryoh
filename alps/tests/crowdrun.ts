// 遭難の統計と比べるための「大勢の登山者」：慎重な人も、無理をする人も、装備の足りない人も歩かせる。
// 救助が要る事故（体力が 40 を切る・骨折・倒れる・重い低体温や高山病・道に戻れない）が起きたら、その原因を返す
import { FITNESS } from '../src/sim/body.ts';
import { newGame, step, NO_INPUT, type Action } from '../src/sim/game.ts';
import { COURSES, seasonPlan } from '../src/sim/mountains.ts';
import type { SeasonId } from '../src/sim/season.ts';
import { ENDED } from '../src/sim/state.ts';
import { cloneTerrain, gradAt, groundAt, type Terrain } from '../src/sim/terrain.ts';
import { hikerActions, startHike } from './hiker.ts';

export const CAUSES = { ok: '無事', fall: '転落・滑落・転倒', tired: '疲労・寒さ', lost: '道迷い', ill: '病気', rock: '落石', avalanche: '雪崩', other: 'そのほか' };
export type Cause = keyof typeof CAUSES;
export interface PersonLog { cause: Cause; course: string; season: SeasonId; kind: string; day: number; clock: number; hp: number; weather: string; note: string; slips: number; slides: number; at: string }

function rngOf(seed: number) { let a = seed * 0x9e3779b1 >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** 1 人が 1 回の山行を歩く。dt はゲーム内の秒 */
export function runPerson(base: Terrain, seed: number, o: { dt?: number } = {}): PersonLog {
  const r = rngOf(seed), pick = <T,>(a: [T, number][]) => { let u = r() * a.reduce((q, x) => q + x[1], 0); for (const [v, w] of a) { u -= w; if (u < 0) return v; } return a[0][0]; };
  // 長野県の遭難は夏がいちばん多く、秋・冬・残雪期が続く。冬に入る人は少ない
  const season = pick<SeasonId>([['summer', 0.6], ['autumn', 0.22], ['spring', 0.1], ['winter', 0.08]]);
  const course = pick(COURSES.filter((c) => season === 'summer' || season === 'autumn' ? true : c.stars <= 3).map((c) => [c, c.stars >= 5 ? 0.5 : 1] as [typeof c, number]));
  const kind = pick<'careful' | 'usual' | 'rash'>([['careful', 0.35], ['usual', 0.4], ['rash', 0.25]]);
  const model = startHike(base, course, { seed, season });
  const s = newGame({
    terrain: cloneTerrain(base), season, seed, stops: course.stops, startHour: seasonPlan(course, season).start + (kind === 'rash' ? 1.5 * r() : 0), course: course.id, targets: course.summits,
    packing: { ...model.gear.n }, pack: model.gear.pack.liters, money: 300000,
    fitness: pick(Object.keys(FITNESS).map((k) => [k, k === 'normal' ? 2 : 1] as [never, number])),
  });
  s.autoQuake = false; s.timeScale = 30;
  const n = s.gear.n as unknown as Record<string, number>;
  // 準備の足りない人：雨具・ヘッドランプ・防寒着のどれかを忘れ、水と行動食も少なめ
  if (kind === 'rash') { for (const k of ['rain', 'headlamp', 'down', 'helmet']) if (k in n && r() < 0.3) n[k] = 0; if ('snack' in n) n.snack = Math.ceil(n.snack / 2); n.water *= 0.6; }
  // 地図の用意：スマホの地図を入れていない・電池が切れる人と、紙の地図を持たない人がいる（割合は仮）
  const blind = kind === 'rash' ? 0.5 : kind === 'usual' ? 0.25 : 0.05;
  if (r() < blind) n.phone = 0;
  if (r() < blind) n.map = 0;
  const p = s.player, dt = (o.dt ?? 3) / 30;
  // 体力が減った原因ごとの合計。大きい物を、その事故の原因にする
  const dmg: Record<Cause, number> = { ok: 0, fall: 0, tired: 0, lost: 0, ill: 0, rock: 0, avalanche: 0, other: 0 };
  let last: Cause = 'fall', spent = 0, sick = 0, note = '', at = '';
  const end = (cause: Cause): PersonLog => ({ cause, course: course.id, season, kind, day: s.day + 1, clock: s.clock, hp: p.hp, weather: s.weather.kind, note, slips: s.stats.slips, slides: s.stats.slides, at });
  const worst = (): Cause => (Object.keys(dmg) as Cause[]).reduce((x, k) => (dmg[k] > dmg[x] ? k : x), last);
  const max = (seasonPlan(course, season).nights + 3) * 86400 / (dt * 30);
  for (let i = 0; i < max && !ENDED.includes(p.mode); i++) {
    // 無理をする人は、慎重に歩かず、疲れても休まず、急ぐ
    const a = hikerActions(s, course).filter((q) => kind !== 'rash' || (q !== 'careful' && !(q === 'rest' && p.mode === 'walk'))) as Action[];
    if (kind === 'rash' && p.mode === 'walk' && !s.atHut && p.pace !== 'fast' && p.breath < 40) a.push('pace');
    const hp = p.hp, slides = s.stats.slides, slips = s.stats.slips, hits = s.stats.rockHits, seen = s.log[s.log.length - 1], px = p.x, pz = p.z;
    step(s, { ...NO_INPUT, actions: a }, dt);
    s.events.length = 0;
    const lost = Math.max(0, hp - p.hp), text = s.log.slice(s.log.lastIndexOf(seen) + 1).map((l) => l.text).join('/');
    if (text) note = text.slice(-60);
    if (p.slide?.avalanche || /雪崩に/.test(text)) last = 'avalanche';
    else if (/落雷|クマ|ハチ/.test(text)) last = 'other';
    else if (s.stats.rockHits > hits) last = 'rock';
    else if (s.stats.slides > slides || s.stats.slips > slips || p.mode === 'slide') last = 'fall';
    else if (lost > 0 && lost < 0.5 && p.bleeding === 0) last = p.core < 34 || p.energy < 30 ? 'tired' : 'ill';
    if (s.stats.slides > slides) { const g = groundAt(s.terrain, px, pz); at += ` ${g.surf}${g.chain ? 'c' : ''}${g.onTrail ? '' : '外'}/${Math.round(Math.atan(Math.hypot(...gradAt(s.terrain, px, pz))) * 57.3)}°${s.lost.astray ? '迷' : ''}`; }
    if (lost > 0) dmg[last] += lost;
    const sec = dt * 30, out = p.mode === 'walk' && !s.atHut;
    // 疲れ切って動けない・体が冷え切った（1 時間）。高山病・熱中症・ひどい脱水
    spent = out && (p.fatigue >= 99 || p.energy < 10) ? spent + sec : Math.max(0, spent - sec);
    sick = p.ams > 45 || p.core > 39.8 || s.heat.stage >= 3 ? sick + sec : 0;
    if (p.core < 34.5 || spent > 3600) return end('tired');
    if (sick > 1800 || p.thirst / (p.kg ?? 65) * 100 > 7) return end('ill');
    // 分岐で入り込んだ道を 600 m 進んでも気づかない（どこにいるか分からない）
    if (s.lost.astray && !s.lost.astray.back && s.lost.astray.gone > 600) return end('lost');
    if (p.mode !== 'slide' && (p.fracture === 1 || p.hp < 40)) return end(worst());
  }
  return end(p.mode === 'goal' ? 'ok' : p.mode === 'walk' || p.mode === 'rest' ? 'tired' : worst());
}
