// 富士山だけの仕組み：砂走り・ご来光前の渋滞（指示書 11-4）。速さや時刻の割合はゲーム上の推定
import { clamp } from './noise.ts';
import { say } from './log.ts';
import { fujiOpen } from './fujirules.ts';
import type { Ground } from './terrain.ts';
import type { GameState } from './state.ts';

type FujiState = GameState & { jamSaid?: number; sandSaid?: number };

/** 吉田・須走ルートの、ご来光を待つ人で混む所（本八合目〜久須志神社） */
export function sunriseJam(s: GameState): boolean {
  const t = s.terrain, p = s.player;
  if (t.region.id !== 'fuji' || s.clock < 2 || s.clock > 5.2 || p.y < 3360 || p.y > 3712) return false;
  if (!fujiOpen('yoshida', s.season.month, s.season.day)) return false;
  const lat = t.meta.latN - p.z / t.meta.mLat, lon = t.meta.lonW + p.x / t.meta.mLon;
  return lat > 35.3655 && lon > 138.732 && lon < 138.7395;
}

/** 富士山での歩く速さの倍率と上限。g は進む向きの勾配 */
export function fujiPace(s: GameState, here: Ground, g: number, dt: number, hurry: boolean): { mul: number; cap: number } {
  const p = s.player, w = s as FujiState;
  let mul = 1, cap = Infinity;
  if (here.sand && here.snow < 0.12) {
    if (g < -0.12) {
      // かかとから沈みこんで、滑るように下る
      mul = hurry ? 2 : 1.6;
      p.shoeSand = clamp((p.shoeSand ?? 0) + dt / (hurry ? 14 : 22), 0, 100);
      if (w.sandSaid === undefined) { w.sandSaid = s.t; say(s, '砂走りに入った。かかとから大きく踏み出すと速い。急ぐと転びやすく、靴に砂が入る', 'info', 2); }
    } else if (g > 0.08) mul = 0.6; // 登ると 1 歩ごとにずり下がる
  }
  const sand = p.shoeSand ?? 0;
  if (sand > 50) {
    mul *= 1 - 0.3 * clamp((sand - 50) / 50, 0, 1);
    if (s.t - (w.sandSaid ?? 0) > 1500) { w.sandSaid = s.t; say(s, '靴の中が砂だらけで歩きにくい。休憩して砂を出そう', 'warn', 2); }
  }
  if (g > 0.03 && here.onTrail && sunriseJam(s)) {
    cap = 0.24;
    if (s.t - (w.jamSaid ?? -1e9) > 2400) { w.jamSaid = s.t; say(s, 'ご来光を待つ人の行列で、少しずつしか進めない。追い越さずに列に並ぼう', 'info', 2.5); }
  }
  return { mul, cap };
}

/** 砂走りで足をとられやすくなる倍率 */
export const sandSlip = (here: Ground, hurry: boolean) => (here.sand && here.snow < 0.12 ? (hurry ? 5 : 2.5) : 1);

/** 休憩で靴の砂を出す */
export function emptyShoes(s: GameState) {
  if ((s.player.shoeSand ?? 0) < 5) return;
  s.player.shoeSand = 0;
  say(s, '靴を脱いで、中の砂を出した', 'info');
}
