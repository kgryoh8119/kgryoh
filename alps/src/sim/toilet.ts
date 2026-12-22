// 山のトイレ（指示書 19-5）：小屋と登山口で借りる。トイレのない所が長く続くと、気分が下がる。携帯トイレがあれば途中でも済ませられる。
// 行きたくなるまでの時間（起きて 6 時間、寒いと 1.3 倍早い）・気分の下がり方・協力金の額は、どれもゲーム上の目安
import type { GameState } from './state.ts';

/** 協力金の目安（円）。実際の額は小屋ごとに違う */
export const TOILET_YEN = 200;
export const TOILET_NOTE = `協力金（ゲーム上の目安 ${TOILET_YEN} 円）`;
const FULL_H = 6;

type Say = (s: GameState, text: string, kind?: 'info' | 'good' | 'warn' | 'danger', dur?: number) => void;

/** この先のルートで、次に借りられる小屋か登山口まで（なければ null） */
export function nextToilet(s: GameState): { name: string; m: number } | null {
  const r = s.route;
  if (!r) return null;
  for (let k = 0; k < r.stops.length; k++) {
    if (r.stopIdx[k] < s.routeIdx) continue;
    const q = r.stops[k];
    if (q.kind !== 'hut' && q.kind !== 'trailhead') continue;
    return { name: q.name, m: Math.max(0, r.pts[r.stopIdx[k]].s - r.pts[s.routeIdx].s) };
  }
  return null;
}

/** 1 コマ進める。戻り値はメンタルの増減（1 時間あたり） */
export function stepToilet(s: GameState, dt: number, inHut: boolean, say: Say): number {
  if (s.sandbox || s.player.fit.skills?.some((k) => k === 'bear' || k === 'gorilla')) return 0;
  const before = s.toilet;
  s.toilet = Math.min(1.6, before + (dt / 3600 / FULL_H) * (s.env.airC < 5 ? 1.3 : 1));
  if (before < 0.75 && s.toilet >= 0.75) {
    const q = nextToilet(s);
    say(s, `トイレに行きたくなってきた。${q ? `次に借りられるのは${q.name}（あと ${(q.m / 1000).toFixed(1)} km）。` : ''}${s.gear.n.toiletkit > 0 ? '携帯トイレも使える（持ち物）' : ''}`, 'info');
  }
  if (before < 1 && s.toilet >= 1) say(s, `トイレをがまんしていて、落ち着かない${s.gear.n.toiletkit > 0 ? '。持ち物から携帯トイレを使おう' : '。次は携帯トイレを持ってこよう'}`, 'warn', 2);
  return s.toilet >= 1 && !inHut ? -3 : 0;
}

/** 携帯トイレを使う（使ったあとは袋に入れて持ち帰る） */
export function useKit(s: GameState, say: Say) {
  const g = s.gear;
  if (g.n.toiletkit <= 0) { say(s, '携帯トイレを持っていない', 'warn'); return; }
  if (s.inside) { say(s, '小屋ではトイレを借りよう', 'info'); return; }
  if (s.toilet < 0.3) { say(s, 'いまは行きたくない', 'info'); return; }
  g.n.toiletkit--;
  s.toilet = 0;
  s.player.mental = Math.min(100, s.player.mental + 2);
  say(s, '人のいない物かげで携帯トイレを使った。袋に入れて持ち帰り、下山口の回収箱か家で捨てる', 'good');
}
