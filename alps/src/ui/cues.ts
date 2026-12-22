// 音で知らせる危険と、その字幕（指示書 15-4）。音を切っている人・聞こえにくい人にも、向きと距離を文字で出す
import type { GameState } from '../sim/state.ts';

/** カメラの向き（0 が南、π/2 が東）から見た方向の言葉 */
export function sideOf(dx: number, dz: number, yaw: number): string {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const f = dx * fx + dz * fz, r = -dx * fz + dz * fx, a = (Math.atan2(r, f) * 180) / Math.PI;
  return Math.abs(a) < 35 ? '前' : Math.abs(a) > 145 ? 'うしろ' : Math.abs(a) < 70 ? (a > 0 ? '右前' : '左前') : Math.abs(a) < 110 ? (a > 0 ? '右' : '左') : a > 0 ? '右うしろ' : '左うしろ';
}

/** 雷の距離の言葉 */
export const boltText = (d: number) => (d < 1000 ? '⚡ すぐ近くで雷鳴' : `⚡ 雷鳴（約 ${Math.round(d / 1000)} km）`);

let el: HTMLElement | null = null, timer = 0;
export function caption(text: string) {
  if (!el) {
    el = document.createElement('div');
    el.id = 'cue';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(timer);
  timer = window.setTimeout(() => el?.classList.remove('on'), 3200);
}

export function createCues(rustle: (x: number, y: number, z: number) => void) {
  let bearT = 0, beeT = 0;
  return {
    /** 毎フレーム。show は字幕を出すか */
    step(s: GameState, dt: number, yaw: number, show: boolean) {
      bearT -= dt; beeT -= dt;
      const hv = s.inside ? undefined : s.hives.find((h) => (h.stage === 1 || h.stage === 2) && Math.hypot(h.x - s.player.x, h.z - s.player.z) < 16);
      if (hv && beeT <= 0 && show) { beeT = 6; caption(hv.stage === 2 ? '🐝 ブーン！（まわりを飛んでいる）' : `🐝 ${hv.anger > 4.4 ? 'カチカチ…' : 'ブーン…'}（${sideOf(hv.x - s.player.x, hv.z - s.player.z, yaw)}の倒木）`); }
      if (bearT > 0 || s.inside) return;
      const p = s.player;
      // まだ気づいていないクマ：やぶを分ける音で先に分かる
      const b = s.animals.find((a) => a.kind === 'bear' && !a.seen && Math.hypot(a.x - p.x, a.z - p.z) < 110);
      if (!b) return;
      bearT = 5;
      rustle(b.x, b.y + 0.8, b.z);
      if (show) caption(`🐾 ガサガサ…（${sideOf(b.x - p.x, b.z - p.z, yaw)}のやぶ）`);
    },
  };
}
