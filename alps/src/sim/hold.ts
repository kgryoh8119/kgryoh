// できごとのあいだ、早送りを ×1 に留める。×120 のままだと、見る・選ぶ・逃げる前に過ぎてしまうため。
// 終わるか、選び終えるか、長くても決めた秒数（現実の秒）がたつと、選んであった早さに戻る。
// 早さのボタンを押すと、そのできごとの分だけ、その場で元の早さに戻せる（scale:skip）。
// 滑落・転倒・地震・突風・落石・クマは、game.ts の urgentReason で必ず ×1（ボタンでも戻せない）
import type { GameState } from './state.ts';
import { helpTarget } from './folk.ts';
import { FLY_IN, WORK } from './heli.ts';

export interface Held { id: string; icon: string; text: string }
export interface HoldState {
  /** 決めた秒数だけ留めるできごと（log.ts の holdFor） */
  tail: (Held & { left: number }) | null;
  /** できごとごとの、留めた秒数（現実の秒） */
  used: Record<string, number>;
  /** 同じ知らせで続けて留めないための、最後に留めた時刻（s.realT） */
  at: Record<string, number>;
}
export const newHold = (): HoldState => ({ tail: null, used: {}, at: {} });

/** 留める長さの上限（現実の秒）。Infinity は、終わるか選ぶまで */
export const HOLD_MAX = { help: 40, hive: 40, sting: 60, bleed: 30, heli: 25, myheli: 60 };
const near = (s: GameState, q: { x: number; z: number }) => Math.hypot(q.x - s.player.x, q.z - s.player.z);

function* going(s: GameState): Generator<Held & { max: number }> {
  if (s.rescue && !s.rescue.told) yield { id: 'call', icon: '📞', text: '救助の電話', max: 180 };
  for (const h of s.helis) if (h.forPlayer && h.t > FLY_IN - 15) yield { id: 'myheli', icon: '🚁', text: '救助ヘリ', max: HOLD_MAX.myheli };
  if (s.off.ask) yield { id: 'ask', icon: '⚠', text: '進むか、戻るか', max: Infinity };
  for (const a of s.animals) if (a.kind !== 'bear' && (a.state === 'approach' || a.state === 'charge') && near(s, a) < 60) yield { id: `animal${a.id}`, icon: a.kind === 'saru' ? '🐒' : '🐗', text: '動物が近づいてくる', max: Infinity };
  for (let i = 0; i < s.hives.length; i++) {
    const h = s.hives[i], d = near(s, h);
    if (h.stage === 2 && d < 25) yield { id: `sting${i}`, icon: '🐝', text: 'スズメバチ', max: HOLD_MAX.sting };
    else if (h.stage === 1 && d < 14) yield { id: `hive${i}`, icon: '🐝', text: 'スズメバチの巣', max: HOLD_MAX.hive };
  }
  const n = s.watch ? null : helpTarget(s, 12);
  if (n) yield { id: `help${n.id}`, icon: '🙋', text: '困っている人', max: HOLD_MAX.help };
  if (s.player.bleeding > 0) yield { id: 'bleed', icon: '🩹', text: '出血：手当てをしよう', max: HOLD_MAX.bleed };
  for (const h of s.helis) if (!h.forPlayer && h.t > FLY_IN - 12 && h.t < FLY_IN + WORK[h.job] && near(s, h) < 300) yield { id: `heli${h.where}`, icon: '🚁', text: 'ヘリ', max: HOLD_MAX.heli };
  if (s.hold.tail) yield { ...s.hold.tail, max: Infinity };
}

/** いま ×1 に留めるできごと（なければ null） */
export function heldNow(s: GameState): Held | null {
  if (s.inside || s.sandbox) return null;
  for (const q of going(s)) if ((s.hold.used[q.id] ?? 0) < q.max) return { id: q.id, icon: q.icon, text: q.text };
  return null;
}

/** 1 フレーム分（dtReal は現実の秒）進めて、いま留めるできごとを返す。busy：事故の最中（秒数を減らさない） */
export function stepHold(s: GameState, dtReal: number, busy: boolean): Held | null {
  const H = s.hold, p = s.player, q = H.tail;
  if (q && !busy && (q.left -= dtReal) <= 0) H.tail = null;
  // 小屋・目的地に着いたとき：休む・歩き出すなど、次を選んだら終わり
  if (H.tail?.id.startsWith('stop:') && H.tail.left < 19 && (p.mode === 'rest' || p.moving || s.auto)) H.tail = null;
  if (s.inside) H.tail = null;
  // また起きたら、また留める物
  if (p.bleeding <= 0) delete H.used.bleed;
  if (!s.off.ask) delete H.used.ask;
  if (!s.rescue) { delete H.used.call; delete H.used.myheli; }
  const h = busy ? null : heldNow(s);
  if (h && s.timeScale > 1) H.used[h.id] = (H.used[h.id] ?? 0) + dtReal;
  return h;
}

/** 早さのボタン：いまのできごとでは、もう留めない */
export function skipHold(s: GameState) {
  const h = s.held;
  if (!h) return;
  if (s.hold.tail?.id === h.id) s.hold.tail = null; else s.hold.used[h.id] = Infinity;
  s.held = heldNow(s);
}

/**
 * ×1 で歩くとき、画面の上で目指す速さ（m/s）と、早める倍率の上限。
 * いまは上限 1（早めない。実際の歩く速さのまま）。2.5 にすると、登りも止まって見えない速さになる
 */
export const STROLL_V = 1.9, STROLL_MAX = 1;
/**
 * ×1・×3 の歩き。山の歩く速さは、平らで 1.0〜1.4 m/s、登りで 0.15〜0.3 m/s。STROLL_MAX を 1 より大きくすると、
 * 歩いているあいだだけ、山の時間をその倍率まで早める（かかる時間・疲れ・水の減り方は、道のりあたりで変わらない）
 */
export function strollRate(s: GameState, dtReal: number): number {
  const p = s.player;
  const want = p.moving && p.mode === 'walk' && p.speed > 0.03 ? Math.min(STROLL_MAX, Math.max(1, STROLL_V / p.speed)) : 1;
  s.stroll += (want - s.stroll) * Math.min(1, dtReal * 4);
  return s.timeScale <= 1 || s.held ? s.stroll : s.timeScale <= 3 ? s.timeScale * (1 + (s.stroll - 1) * 0.4) : s.timeScale;
}
