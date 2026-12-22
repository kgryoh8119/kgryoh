// 季節の天気の型（14-3）の残り：台風・大雨のあと、沢の増水、寒冷前線と初雪の知らせ。
// と、エビの尻尾（14-2）：冷たい霧と強い風で、岩・道標・鎖に付く氷。割合と倍率はどれも推定
import { clamp, smoothstep } from './noise.ts';
import { mulberry32 } from './rng.ts';
import { say } from './log.ts';
import { airTemp } from './weather.ts';
import type { SeasonId } from './season.ts';
import type { GameState } from './state.ts';

// ---------------------------------------------------------------- 台風・大雨のあと（出発前に決まる、ゲームの中のできごと）

export interface TripEvent {
  what: 'typhoon' | 'heavyrain';
  /** このあいだ通れないコース（mountains.ts の id） */
  closed: string | null;
}
/** 台風・大雨のあとになる割合。台風の接近は 8〜9 月に多く、10 月にもある */
const AFTER: Partial<Record<SeasonId, { p: number; what: TripEvent['what'] }>> = { rainy: { p: 0.25, what: 'heavyrain' }, summer: { p: 0.1, what: 'typhoon' }, autumn: { p: 0.25, what: 'typhoon' } };

/** n：これまでの山行の回数（同じ計画のあいだは変わらず、1 回登ると変わる）。最初の 3 回は起こさない */
export function tripEvent(n: number, season: SeasonId, region: string, courses: string[]): TripEvent | null {
  const q = AFTER[season];
  if (!q || n < 3) return null;
  let h = n * 131 + 7;
  for (const c of season + region) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const r = mulberry32(h);
  if (r() >= q.p) return null;
  // 選べるコースが少ないときは、閉じない
  return { what: q.what, closed: courses.length > 3 ? courses[Math.floor(r() * courses.length)] : null };
}

/** 沢の水の多さ 0〜1（雨が降りつづくほど多い。雪解けと梅雨は、もとから多い） */
export const highWater = (s: GameState) => clamp(s.off.rainMm / 50 + (s.season.id === 'rainy' ? 0.2 : s.season.id === 'spring' ? 0.15 : 0), 0, 1);

/** いま、増水した沢を渡っているか：歩く速さと滑りやすさの倍率 */
export function fordNow(s: GameState): { pace: number; slip: number } | null {
  const w = highWater(s);
  if (w < 0.35 || s.season.id === 'winter') return null;
  const p = s.player;
  for (const b of s.terrain.bridges) {
    if (b.kind !== 'stones' && b.kind !== 'log') continue;
    if (Math.hypot(b.x - p.x, b.z - p.z) > b.len / 2 + 1.5) continue;
    const k = b.kind === 'stones' ? w : w * 0.5;
    if (!s.spell.ford) { s.spell.ford = true; say(s, b.kind === 'stones' ? '沢の水が増えて、飛び石がぬれている。足の置き場を確かめて、ゆっくり渡ろう' : '沢の水が増えて、丸太橋がぬれている。滑りやすいので、ゆっくり渡ろう', 'warn', 2.5); }
    return { pace: 1 - 0.55 * k, slip: 1 + 5 * k };
  }
  s.spell.ford = false;
  return null;
}

// ---------------------------------------------------------------- エビの尻尾

/** 1 時間あたりの伸び。過冷却の霧が、−10〜−15℃ くらいの強い風で運ばれて凍りつく */
export function rimeGrow(airC: number, fog: number, wind: number): number {
  if (airC > 0) return -0.12 * (1 + airC);
  const cold = smoothstep(-3, -10, airC) * (1 - 0.6 * smoothstep(-15, -25, airC));
  return 0.22 * cold * smoothstep(0.004, 0.012, fog) * smoothstep(5, 15, wind) - 0.004;
}
/** その場所の付き方 0〜1：風の当たる高い所ほど多い。樹林帯にはほとんど付かない */
export const rimeAt = (s: GameState, y: number, exposure: number) => s.spell.rime * smoothstep(1900, 2450, y + s.terrain.region.vegShift * 0.6) * smoothstep(0.15, 0.55, exposure);

export const newSpell = (season: SeasonId) => ({ rime: season === 'winter' ? 0.65 : season === 'spring' ? 0.12 : 0, ford: false, told: 0, iced: false });

export function stepSpell(s: GameState, dt: number, doy: number, exposure: number) {
  const q = s.spell, w = s.weather, air = airTemp(doy, s.clock, 2600, w);
  // 伸びるのは風の当たる稜線（w.now.wind は平地の値なので 1.5 倍で見る）
  q.rime = clamp(q.rime + rimeGrow(air, w.now.fog, w.now.wind * 1.5) * (dt / 3600), 0, 1);
  const c = w.cold;
  if (c && !(q.told & 1) && s.hours >= c.from && s.hours < c.until) {
    q.told |= 1;
    say(s, c.kind === 'winter' ? '冬型の気圧配置になった。稜線は吹雪が続き、よく冷える。北西の風が強い' : `寒冷前線が通りすぎた。北寄りの風に変わり、気温が ${-c.dT}℃ ほど下がる。ぬれた服のままだと、夏でも低体温症になる`, 'warn', 3.5);
  }
  if (s.season.id === 'autumn' && !(q.told & 2) && w.now.snowfall > 0.2) { q.told |= 2; say(s, '雪になった。この秋の初雪だ。岩と木の道が凍って滑りやすい', 'warn', 3); }
  if (!q.iced && s.player.mode === 'walk' && rimeAt(s, s.player.y, exposure) > 0.35) { q.iced = true; say(s, '岩や道標に、エビの尻尾（風上へ伸びた氷）が付いている。鎖やハシゴも凍って、つかみにくい', 'info', 3); }
}
