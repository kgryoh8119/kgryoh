// 歩いている途中の記録を端末に置く（指示書 19-6）。山行が終わる・自分でやめると消える
import type { Packed } from '../sim/resume.ts';
import type { Plan } from './plan.ts';

const KEY = 'alps-walk';
/** これより古い記録は使わない（時間） */
const KEEP_H = 72;
/** 自動で続けたあと、この時間のうちにまた落ちたら、自動ではくり返さない */
const AGAIN = 90_000;

export interface WalkSave {
  plan: Plan; chara: string; packed: Packed;
  /** 書いた時刻 */
  at: number;
  /** タイトルに出す文（場所と山の時刻） */
  label: { near: string; day: number; clock: number };
  /** 読み直したら、聞かずに続ける */
  auto?: boolean;
  /** 前に自動で続けた時刻 */
  tried?: number;
}

export function readWalk(now = Date.now()): WalkSave | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as WalkSave | null;
    if (!v?.packed || !v.plan || !v.label || !(now - v.at < KEEP_H * 3600e3)) return null;
    return v;
  } catch { return null; }
}
export function writeWalk(w: WalkSave): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(w)); return true; } catch { return false; }
}
export function dropWalk() { try { localStorage.removeItem(KEY); } catch { /* 使えない */ } }

/** 描画が戻らないとき：読み直して自動で続けてよければ、その印を付けて true */
export function armWalk(now = Date.now()): boolean {
  const w = readWalk(now);
  if (!w || (w.tried !== undefined && now - w.tried < AGAIN)) return false;
  return writeWalk({ ...w, auto: true });
}
/** 起動したとき：自動で続ける記録なら返す（印は外し、続けた時刻を残す） */
export function takeAuto(now = Date.now()): WalkSave | null {
  const w = readWalk(now);
  if (!w?.auto) return null;
  const next = { ...w, auto: false, tried: now };
  return writeWalk(next) ? next : null;
}
