// クマに会ったとき（指示書 14-6）：ゆっくり下がる・隠れる・押し返す・防御姿勢。追い払う道具は party.ts。
// 対処の順番と言葉は林野庁「クマに注意」から。効き方の数字はゲームの値
import { clamp } from './noise.ts';
import { chance, range } from './rng.ts';
import { say } from './log.ts';
import { groundAt, S } from './terrain.ts';
import { has } from './gear.ts';
import type { Animal, GameState } from './state.ts';

export type BearAct = 'back' | 'hide' | 'fight' | 'guard';
export type Move = 'push' | 'dodge' | 'cover';

/** もみ合いの合図と、正しい動き */
export const CUES: { text: string; ok: Move }[] = [
  { text: '立ち上がってのしかかってくる', ok: 'push' },
  { text: '前足を振り上げた', ok: 'dodge' },
  { text: '口を開けて顔をねらってくる', ok: 'cover' },
];
export const MOVES: { id: Move; name: string; icon: string }[] = [
  { id: 'push', name: '押し返す', icon: '🦯' },
  { id: 'dodge', name: 'かわす', icon: '↔️' },
  { id: 'cover', name: '顔を守る', icon: '🛡️' },
];

export interface BearState {
  act: BearAct | null;
  /** いまの行動を始めてからの秒 */
  t: number;
  /** もみ合い：何回目か、合図、残り秒、うまくいった回数 */
  round: number; cue: number; left: number; wins: number;
  /** 会ったあと、実際の対処のカードを出すまで。0：会っていない、1：会った、2：出した */
  card: 0 | 1 | 2;
  /** クマが遠くなってからの秒 */
  away: number;
}
export const newBear = (): BearState => ({ act: null, t: 0, round: 0, cue: 0, left: 0, wins: 0, card: 0, away: 0 });

export const bearNear = (s: GameState, r = 60): Animal | null => {
  const p = s.player;
  let best: Animal | null = null, bd = r;
  for (const a of s.animals) {
    if (a.kind !== 'bear' || !a.seen || a.state === 'flee') continue;
    const d = Math.hypot(a.x - p.x, a.z - p.z);
    if (d < bd) { bd = d; best = a; }
  }
  return best;
};

/** 身を隠せる所か（森・ハイマツ・岩場） */
const coverHere = (s: GameState) => {
  const t = s.terrain, p = s.player;
  const at = (dx: number, dz: number) => t.ground[clamp(Math.round((p.z + dz) / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round((p.x + dx) / t.cell), 0, t.nx - 1)];
  const ok = (k: number) => k === S.FOREST || k === S.HAIMATSU || k === S.ROCK;
  return ok(groundAt(t, p.x, p.z).surf) || [[12, 0], [-12, 0], [0, 12], [0, -12]].some(([a, b]) => ok(at(a, b)));
};

/** 襲ってきやすさの倍率：下がる・隠れるで減り、走って逃げると増える */
export function temper(act: BearAct | null, running: boolean, cover = true): number {
  if (act === 'back') return 0.2;
  if (act === 'hide') return cover ? 0.55 : 1;
  if (act === 'guard') return 0.8;
  return running ? 3 : 1;
}
export const bearTemper = (s: GameState): number =>
  temper(s.bear.act, s.player.moving && s.player.pace === 'fast' && !s.player.careful, s.bear.act === 'hide' && coverHere(s));

/** 防御姿勢でけがが軽くなる倍率（早くとれているほど） */
export const guardMul = (b: Pick<BearState, 'act' | 't'>) => (b.act !== 'guard' ? 1 : b.t > 0.6 ? 0.3 : 0.6);

const stop = (b: BearState) => { b.act = null; b.t = 0; b.round = 0; };

function nextCue(s: GameState) {
  s.bear.cue = Math.floor(s.rng() * CUES.length);
  s.bear.left = 2.4;
}

/** ボタン */
export function bearAct(s: GameState, what: string) {
  const b = s.bear, p = s.player, a = bearNear(s, 90);
  if (what === 'close') { b.card = 2; return; }
  if (what.startsWith('move:')) {
    if (b.act === 'fight' && a) strike(s, a, what.slice(5) as Move);
    return;
  }
  if (b.act === what) { stop(b); return; }
  if (!a || (p.mode !== 'walk' && p.mode !== 'rest')) return;
  const d = Math.hypot(a.x - p.x, a.z - p.z);
  if (what === 'fight') {
    if (d > 6) { say(s, 'もみ合うのは、すぐそばまで来たときだけ。今は離れよう', 'warn'); return; }
    b.act = 'fight'; b.t = 0; b.round = 1; b.wins = 0;
    nextCue(s);
    return;
  }
  b.act = what as BearAct; b.t = 0; b.round = 0;
  s.auto = false;
  p.mode = 'walk';
  if (what === 'back') say(s, 'クマから目を離さず、ゆっくり下がる', 'info');
  if (what === 'hide') say(s, coverHere(s) ? '木や岩の陰に身をかがめた' : 'まわりに隠れられる物がない', coverHere(s) ? 'info' : 'warn');
  if (what === 'guard') say(s, 'うつ伏せになり、両腕で顔と頭を守った', 'info');
}

/** もみ合いの 1 回。合図に合った動きなら 1 つ勝ち */
function strike(s: GameState, a: Animal, m: Move | null) {
  const b = s.bear, p = s.player, win = m === CUES[b.cue].ok;
  if (win) b.wins++;
  // うまくいっても引っかかれることが多い
  const tool = has(s.gear, 'nata') || has(s.gear, 'poles') || has(s.gear, 'axe');
  if (!win || chance(s.rng, tool ? 0.3 : 0.45)) {
    const dmg = Math.round(win ? range(s.rng, 5, 9) : range(s.rng, 12, 18));
    p.hp -= dmg;
    p.bleeding = Math.max(p.bleeding, win ? 0.02 : 0.035);
    s.events.push({ type: 'hit', dmg, head: false });
  }
  if (b.round < 3) { b.round++; nextCue(s); return; }
  s.events.push({ type: 'animal', id: a.id, kind: 'bear', what: b.wins >= 2 ? 'repelled' : 'attack' });
  a.state = 'flee'; a.stateT = 0;
  if (b.wins >= 2) {
    if (!s.stats.repelled.includes('クマ')) s.stats.repelled.push('クマ');
    stop(b);
    say(s, 'クマは身をひるがえして逃げていった。傷の手当てをしよう', 'warn', 3);
  } else {
    const dmg = 10;
    p.hp -= dmg; p.mental -= 15;
    b.act = 'guard'; b.t = 0;
    say(s, '押し負けて倒れこみ、顔と頭を守った。クマは離れていった', 'danger', 3);
  }
}

/** 襲われたとき、防御姿勢で耐えたことを記録する */
export function guarded(s: GameState) { if (s.bear.act === 'guard') s.stats.guarded = true; }

export function stepBear(s: GameState, dt: number) {
  const b = s.bear, p = s.player;
  const near = s.animals.some((a) => a.kind === 'bear' && a.seen && Math.hypot(a.x - p.x, a.z - p.z) < 60);
  if (near) { if (!b.card) b.card = 1; b.away = 0; } else b.away += dt;
  if (!b.act) return;
  b.t += dt;
  const a = bearNear(s, 70);
  if (b.act === 'fight') {
    if (!a) { stop(b); return; }
    b.left -= dt;
    a.state = 'charge'; a.stateT = 0;
    if (b.left <= 0) strike(s, a, null);
    return;
  }
  if (a && (b.act === 'back' || b.act === 'hide') && a.state === 'approach' && b.t > 5 && chance(s.rng, dt * (b.act === 'back' ? 0.25 : 0.1))) {
    a.state = 'flee'; a.stateT = 0;
    say(s, b.act === 'back' ? 'クマは興味をなくして、やぶの中へ戻っていった' : 'クマは気づかずに通り過ぎていった', 'good', 2);
  }
  if (!a && (b.act !== 'guard' || b.t > 5)) {
    if (b.act === 'guard') say(s, 'クマはいなくなった。まわりを確かめて、ゆっくり起き上がった', 'info');
    stop(b);
  }
}

/** 行動中の歩き：下がるときは向きをクマに向けたまま。null なら手の操作のまま、[0, 0] なら動かない */
export function bearWalk(s: GameState): { mx: number; mz: number; face: number } | null {
  const b = s.bear;
  if (!b.act) return null;
  const a = bearNear(s, 90), p = s.player;
  if (!a) return b.act === 'guard' ? { mx: 0, mz: 0, face: p.heading } : null;
  const dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz) || 1, face = Math.atan2(dx, dz);
  return b.act === 'back' ? { mx: -dx / d, mz: -dz / d, face } : { mx: 0, mz: 0, face };
}
