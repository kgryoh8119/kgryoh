import type { GameState, LogEntry } from './state.ts';

/** 気温の数字。-0.4℃ を「-0」にしない（toFixed(0) は「-0」と書く） */
export const degText = (c: number) => String(Math.round(c) || 0);

/** 記録に残し、必要なら画面中央にも大きく出す */
export function say(s: GameState, text: string, level: LogEntry['level'] = 'info', banner = 0) {
  const entry: LogEntry = { t: s.t, clock: s.clock, day: s.day, text, level };
  s.log.push(entry);
  if (s.log.length > 300) s.log.splice(0, s.log.length - 300);
  s.events.push({ type: 'log', entry });
  if (banner > 0) s.events.push({ type: 'banner', text, level, dur: banner });
  // 大きく出す知らせ（危険・注意・うれしい出来事）は、読んで動けるように、早送りを ×1 に留める（hold.ts）
  if (level === 'danger' || (banner >= 2 && level !== 'info')) holdFor(s, text.replace(/[\d.]+/g, '').slice(0, 14), level === 'danger' ? 5 + banner : 2.5 + banner, HOLD_ICON[level], '知らせ');
}
const HOLD_ICON = { danger: '⚠', warn: '❕', good: '✨', info: 'ℹ' };

/** 早送りを sec 秒（現実の秒）だけ ×1 に留める。同じ物は、1 分半たつまでくり返さない */
export function holdFor(s: GameState, id: string, sec: number, icon: string, text: string) {
  const H = s.hold;
  if (!H || (id in H.at && s.realT - H.at[id] < 90)) return;
  if (H.tail && H.tail.left >= sec) return;
  H.at[id] = s.realT;
  H.tail = { id, icon, text, left: sec };
}

export const clockText = (h: number) => {
  const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};
