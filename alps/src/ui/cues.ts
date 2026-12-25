// 音で知らせる危険と、その字幕（指示書 15-4）。音を切っている人・聞こえにくい人にも、向きと距離を文字で出す
import type { GameState } from '../sim/state.ts';
import { voiceDef, voiceEnv, voicesAt, type VoiceId } from '../sim/voices.ts';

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
  let bearT = 0, beeT = 0, voiceT = 6;
  // 虫・カエル・鳥・シカの声：聞こえ始めたときに 1 回だけ。同じ声は、いったん 2 分とぎれたらまた出す
  const last = new Map<VoiceId, number>();
  let clock = 0;
  return {
    /** 毎フレーム。show は字幕を出すか */
    step(s: GameState, dt: number, yaw: number, show: boolean) {
      bearT -= dt; beeT -= dt; voiceT -= dt; clock += dt;
      if (voiceT <= 0 && !s.inside && s.timeScale <= 10) {
        voiceT = 4;
        let said = false;
        for (const { id, k } of voicesAt(voiceEnv(s))) {
          if (k < 0.3) continue;
          const old = last.get(id) ?? -Infinity;
          // 危険の字幕が出ている間は待つ
          if (clock - old > 120) { if (said || !show || el?.classList.contains('on')) continue; const v = voiceDef(id); caption(`${v.icon} ${v.name}`); said = true; }
          last.set(id, clock);
        }
      }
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
