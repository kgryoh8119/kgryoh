import type { GameState, LogEntry } from './state.ts';

/** 記録に残し、必要なら画面中央にも大きく出す */
export function say(s: GameState, text: string, level: LogEntry['level'] = 'info', banner = 0) {
  const entry: LogEntry = { t: s.t, clock: s.clock, text, level };
  s.log.push(entry);
  if (s.log.length > 200) s.log.splice(0, s.log.length - 200);
  s.events.push({ type: 'log', entry });
  if (banner > 0) s.events.push({ type: 'banner', text, level, dur: banner });
}

export const clockText = (h: number) => {
  const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};
