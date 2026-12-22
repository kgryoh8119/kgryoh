// 大きなできごと（滑落・転倒・地震・落石・落雷・動物の突進）が重ならないようにする。
// ひとつ起きたら、終わってから「静かな時間」（現実の秒）が過ぎるまで、次のできごとを起こさない。
// 早送りでも画面の上では間があくように、山の時間ではなく現実の秒で数える
import type { GameState } from './state.ts';

/** できごとのあと、次が起きるまでの間（現実の秒） */
export const CALM_S = 14;

/** いま別のできごとの最中か、そのあとの静かな時間か */
export function incidentBusy(s: GameState): boolean {
  const p = s.player;
  // 小屋の中は安全な所：事故・地震・落石などを起こさない
  return !!s.inside || s.calm > 0 || p.mode === 'slide' || p.mode === 'down' || !!s.quake || s.rocks.some((r) => !r.resting)
    || s.animals.some((a) => a.state === 'charge');
}

/** できごとが起きた（ここから静かな時間を数え直す） */
export function markIncident(s: GameState, sec = CALM_S) {
  s.calm = Math.max(s.calm, sec);
}

/** 静かな時間を減らす（dt は山の秒） */
export function stepCalm(s: GameState, dt: number) {
  if (s.calm <= 0) return;
  // できごとの最中は減らさない（終わってから数える）
  const p = s.player;
  if (p.mode === 'slide' || p.mode === 'down' || s.quake) return;
  s.calm = Math.max(0, s.calm - dt / Math.max(1, s.timeScale));
}
