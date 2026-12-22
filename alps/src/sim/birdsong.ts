// 鳴き声で鳥を見つける（指示書 13-8）。森を歩いていると鳥がさえずり、声を聞いて当てると図鑑に載る。
//  - 聞きなし（声を言葉におきかえたもの）の出どころは data/sources/zukan.md。節回し（音の高さ・長さ）は、聞きなしに寄せて作った合成音（推定）
//  - 鳴く月・標高・時刻ごとの鳴きやすさ・出会う間隔は、図鑑の一般値とゲームの値（推定）
import type { GameState } from './state.ts';
import { habitatAt, monthOfDoy, gameDoy, speciesById, type Species } from './zukan.ts';
import { heightAt } from './terrain.ts';

/** 1 つの音：f から to へ、at 秒目から d 秒。n はノイズ（濁った声） */
export interface Note { f: number; to: number; at: number; d: number; g: number; n?: boolean }
const N = (f: number, to: number, at: number, d: number, g = 0.05, n = false): Note => ({ f, to, at, d, g, ...(n ? { n } : {}) });
const seq = (k: number, step: number, at: number, f: (i: number) => [number, number], d: number, g = 0.04): Note[] => Array.from({ length: k }, (_, i) => N(...f(i), at + i * step, d, g));

export interface Song { kiki: string; months: [number, number]; alt: [number, number]; notes: Note[] }
export const SONGS: Record<string, Song> = {
  uguisu: { kiki: 'ホー、ホケキョ', months: [3, 8], alt: [0, 2500], notes: [N(1500, 1560, 0, 1.0, 0.06), N(2300, 3500, 1.12, 0.1, 0.06), N(3600, 2600, 1.27, 0.12, 0.06), N(2500, 1900, 1.44, 0.2, 0.05)] },
  komadori: { kiki: 'ヒン、カラカラカラ', months: [5, 8], alt: [1200, 2500], notes: [N(3300, 3200, 0, 0.16, 0.06), ...seq(13, 0.058, 0.26, (i) => (i % 2 ? [2700, 2900] : [4300, 3900]), 0.045, 0.05)] },
  ooruri: { kiki: 'ピィーポーリィー、ジジ', months: [4, 8], alt: [200, 1700], notes: [N(4200, 3900, 0, 0.32), N(3000, 2900, 0.38, 0.28), N(3500, 3700, 0.72, 0.38), N(5200, 5200, 1.22, 0.07, 0.05, true), N(5200, 5200, 1.34, 0.08, 0.05, true)] },
  kibitaki: { kiki: 'ピッコロロ、ピッコロロ', months: [4, 7], alt: [200, 1800], notes: [0, 0.75, 1.5].flatMap((a) => [N(3800, 4000, a, 0.08), N(2700, 2500, a + 0.14, 0.09), ...seq(3, 0.09, a + 0.27, () => [3100, 2700], 0.06, 0.045)]) },
  misosazai: { kiki: 'ピピスクスケス…チルチルチル…ピリリリ', months: [3, 8], alt: [500, 2500], notes: [...seq(8, 0.11, 0, (i) => [4200 + 900 * Math.sin(i * 2.3), 4900 + 700 * Math.cos(i * 1.9)], 0.07), ...seq(12, 0.062, 1.0, (i) => (i % 2 ? [5400, 5000] : [4300, 4600]), 0.045), ...seq(8, 0.12, 1.85, (i) => [3900 + 800 * Math.sin(i * 1.7), 4600], 0.08), ...seq(18, 0.045, 2.9, () => [5800, 5200], 0.035)] },
  kakkou: { kiki: 'カッコウ、カッコウ', months: [5, 7], alt: [300, 2000], notes: [0, 1.25, 2.5].flatMap((a) => [N(720, 700, a, 0.2, 0.1), N(570, 555, a + 0.38, 0.36, 0.1)]) },
  hototogisu: { kiki: 'テッペンカケタカ（特許許可局）', months: [5, 7], alt: [200, 1900], notes: [N(1900, 2000, 0, 0.09, 0.07), N(2300, 2400, 0.17, 0.09, 0.07), N(2700, 2800, 0.33, 0.13, 0.08), N(2200, 2100, 0.55, 0.09, 0.07), N(2000, 1900, 0.7, 0.09, 0.07), N(1750, 1650, 0.86, 0.14, 0.06)] },
  ruribitaki: { kiki: 'キッキョキョキョ、キョロリ', months: [5, 8], alt: [1500, 2800], notes: [[3300, 3600], [3000, 2800], [3300, 3000], [3100, 2800], [3400, 3000], [2900, 2300]].map(([f, to], i) => N(f, to, i * 0.15 + (i > 3 ? 0.06 : 0), 0.11)) },
  meboso: { kiki: 'ジュリジュリ（銭取り、銭取り）', months: [6, 8], alt: [1500, 2700], notes: [0, 0.42, 0.84, 1.26].flatMap((a) => [N(3600, 4300, a, 0.09), N(4600, 3700, a + 0.12, 0.09), N(3500, 4200, a + 0.24, 0.1)]) },
  uso: { kiki: 'フィー、フィー', months: [5, 9], alt: [1500, 2700], notes: [N(2150, 1950, 0, 0.4), N(2150, 1950, 0.85, 0.4)] },
  hoshigarasu: { kiki: 'ガー、ガー', months: [4, 11], alt: [1700, 3000], notes: [0, 0.42, 0.84].map((a) => N(1700, 1500, a, 0.24, 0.12, true)) },
};
export const songLength = (id: string) => Math.max(...SONGS[id].notes.map((n) => n.at + n.d));

/** 鳴きやすさ（0〜1）：夜明けからの数時間がいちばん盛ん。昼すぎは少ない */
export function songHour(clock: number): number {
  return clock < 4 || clock > 18.5 ? 0 : clock < 5 ? 0.7 : clock < 9 ? 1 : clock < 12 ? 0.6 : clock < 16 ? 0.35 : 0.5;
}
/** この月・標高（植生の帯のずれを足したもの）で鳴く種 */
export const singers = (month: number, alt: number) => Object.entries(SONGS).filter(([, q]) => month >= q.months[0] && month <= q.months[1] && alt >= q.alt[0] && alt <= q.alt[1]).map(([id]) => id);

export interface Singer { id: string; sp: Species; x: number; y: number; z: number; choices: string[] }
/** いまの場所で鳴く鳥を 1 羽選ぶ。鳴かない所・時刻・天気なら null。skip は、まだ選ばない種 */
export function pickSinger(s: GameState, rng: () => number, known: (id: string) => boolean): Singer | null {
  const p = s.player, t = s.terrain;
  if (s.inside || s.sandbox || p.mode !== 'walk' && p.mode !== 'rest' || s.light < 0.15 || s.weather.now.rain > 0.3 || s.weather.now.wind > 14 || t.region.above === 'lava' && p.y > 2200) return null;
  if (rng() > songHour(s.clock)) return null;
  const alt = p.y + t.region.vegShift, month = monthOfDoy(gameDoy(s));
  const hab = habitatAt(t, p.x, p.z);
  if (hab === 'snow') return null;
  const list = singers(month, alt);
  if (!list.length) return null;
  // まだ図鑑にない鳥のほうが、2 倍えらばれやすい
  const bag = list.flatMap((id) => (known(id) ? [id] : [id, id])), id = bag[Math.floor(rng() * bag.length)];
  // 林のある方に置く（なければ、その場の近く）
  let x = p.x, z = p.z;
  for (let k = 0; k < 8; k++) {
    const a = rng() * Math.PI * 2, d = 12 + rng() * 25;
    x = p.x + Math.sin(a) * d; z = p.z + Math.cos(a) * d;
    if (habitatAt(t, x, z) === 'forest') break;
    if (k === 7 && p.y > 2550) return null;
  }
  return { id, sp: speciesById(id)!, x, y: heightAt(t, x, z) + 5, z, choices: choicesFor(id, month, alt, rng) };
}
/** 答えの 4 つ：正しい鳥と、できれば同じころ・同じ標高で鳴く鳥 */
export function choicesFor(id: string, month: number, alt: number, rng: () => number): string[] {
  const near = singers(month, alt).filter((q) => q !== id), far = Object.keys(SONGS).filter((q) => q !== id && !near.includes(q));
  const mix = (a: string[]) => a.map((q) => [rng(), q] as const).sort((x, y) => x[0] - y[0]).map((q) => q[1]);
  return mix([id, ...[...mix(near), ...mix(far)].slice(0, 3)]);
}
