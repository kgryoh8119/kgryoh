// 虫・カエル・夜の鳥・シカの声：月・標高・時刻・天気で、いま聞こえる声を選ぶ（同時に 2 種類まで）。
// 時期は、セミ 4 種が長野県の観察の記録（指示書の表 6）、ほかは一般の目安で推定。標高のずれと大きさも推定。鳴らし方は ui/sound.ts（合成）
import { clamp, smoothstep } from './noise.ts';
import { dayOfYear } from './season.ts';
import type { RegionId } from './regions.ts';
import type { GameState } from './state.ts';
import { pondsNear } from './ponds.ts';
import { BROOK_RANGE, brooksNear, fade } from './acoustics.ts';
import { groundAt, S, type Terrain } from './terrain.ts';

export type VoiceId = 'ezoharu' | 'higurashi' | 'ezozemi' | 'abura' | 'tsukutsuku' | 'korogi' | 'kajika' | 'kaeru' | 'yotaka' | 'fukuro' | 'shika';
type Where = 'wood' | 'any' | 'stream' | 'pond';
export interface VoiceDef {
  id: VoiceId; name: string; icon: string;
  /** いつどこで聞こえるか（確認モードの説明） */
  when: string;
  /** 標高（m） */
  alt: [number, number];
  /** 始まりと終わり（月, 日）。年をまたいでもよい */
  from: [number, number]; to: [number, number];
  /** 鳴く時刻（夜をまたぐときは終わりが 24 より大きい） */
  hours: [number, number][];
  where: Where;
  /** 山域（なければ全部） */
  only?: RegionId[];
  /** 虫：雨・風・寒さで黙る */
  bug?: boolean;
  /** 晴れた日だけ */
  sunny?: boolean;
  /** 雨の日は昼も鳴く */
  wet?: boolean;
}

export const VOICES: VoiceDef[] = [
  { id: 'ezoharu', name: 'エゾハルゼミの声', when: '5月下旬〜7月上旬の晴れた昼、標高 600〜1500 m の森', icon: '🎵', alt: [600, 1500], from: [5, 22], to: [7, 10], hours: [[5, 16]], where: 'wood', only: ['alps', 'tanigawa', 'tanzawa'], bug: true, sunny: true },
  { id: 'higurashi', name: 'ヒグラシの声', when: '7月上旬〜8月下旬の夜明けと夕方、高尾と丹沢の標高 800 m までの森', icon: '🎵', alt: [150, 800], from: [7, 3], to: [8, 28], hours: [[4.5, 5.5], [17, 19]], where: 'wood', only: ['takao', 'tanzawa'], bug: true },
  { id: 'ezozemi', name: 'エゾゼミの声', when: '7月下旬〜9月上旬の晴れた昼、標高 500〜1100 m の森', icon: '🎵', alt: [500, 1100], from: [7, 25], to: [9, 5], hours: [[9, 16]], where: 'wood', bug: true, sunny: true },
  { id: 'abura', name: 'アブラゼミとミンミンゼミの声', when: '7月下旬〜9月下旬の昼、標高 600 m まで', icon: '🎵', alt: [0, 600], from: [7, 19], to: [9, 26], hours: [[8, 18]], where: 'any', bug: true },
  { id: 'tsukutsuku', name: 'ツクツクボウシの声', when: '8月中旬〜9月下旬の午後、標高 600 m までの森', icon: '🎵', alt: [0, 600], from: [8, 15], to: [9, 28], hours: [[12, 18]], where: 'wood', bug: true },
  { id: 'korogi', name: '秋の虫の声', when: '8月下旬〜10月の夜、標高 1000 m まで', icon: '🎵', alt: [0, 1000], from: [8, 25], to: [10, 31], hours: [[18, 29]], where: 'any', bug: true },
  { id: 'kajika', name: 'カジカガエルの声', when: '5〜7月の夜、高尾と丹沢の沢のそば', icon: '🐸', alt: [0, 900], from: [5, 1], to: [7, 31], hours: [[17, 22]], where: 'stream', only: ['takao', 'tanzawa'] },
  { id: 'kaeru', name: 'カエルの声', when: '5〜6月の夜と雨の日、池のそば', icon: '🐸', alt: [0, 1700], from: [5, 1], to: [6, 30], hours: [[18.5, 28]], where: 'pond', wet: true },
  { id: 'yotaka', name: 'ヨタカの声', when: '5〜8月の宵と夜明け前、標高 300〜1500 m', icon: '🎵', alt: [300, 1500], from: [5, 1], to: [8, 31], hours: [[19, 22], [27, 28]], where: 'any' },
  { id: 'fukuro', name: 'フクロウの声', when: '11〜5月の夜、標高 1500 m までの森', icon: '🦉', alt: [0, 1500], from: [11, 1], to: [5, 31], hours: [[18, 29]], where: 'wood' },
  { id: 'shika', name: 'シカの長い声', when: '9月下旬〜11月の夕方から朝、丹沢', icon: '🦌', alt: [200, 1600], from: [9, 20], to: [11, 30], hours: [[16, 31]], where: 'any', only: ['tanzawa'] },
];
export const voiceDef = (id: VoiceId) => VOICES.find((v) => v.id === id)!;

export interface VoiceEnv {
  region: RegionId; doy: number; clock: number; y: number;
  rain: number; wind: number; air: number; cloud: number;
  /** 森・沢・池のそばの度合い 0〜1 */
  wood: number; stream: number; pond: number;
}

const D = dayOfYear;
/** 期間の中の強さ：はじめと終わりの 6 日は少しずつ */
function season(v: VoiceDef, doy: number): number {
  const a = D(...v.from), b = D(...v.to), d = ((doy - 1) % 365 + 365) % 365 + 1, len = (b - a + 365) % 365, q = (d - a + 365) % 365;
  return q > len ? 0 : clamp(Math.min(q + 1.5, len - q + 1.5) / 6, 0.2, 1);
}
/** 時刻の強さ：はじめと終わりの 20 分は少しずつ */
const hour = (v: VoiceDef, h: number) => Math.max(...v.hours.map(([a, b]) => Math.max(...[h, h + 24].map((q) => (q < a || q > b ? 0 : clamp(Math.min(q - a, b - q) / 0.33, 0.15, 1))))));

/** その声の強さ 0〜1 */
export function voiceLevel(v: VoiceDef, e: VoiceEnv): number {
  if (v.only && !v.only.includes(e.region)) return 0;
  if (v.bug && (e.rain > 0.05 || e.wind > 8 || e.air < 12)) return 0;
  if (v.sunny && e.cloud > 0.6) return 0;
  // 富士山の五合目より上は、虫もカエルもいない
  const alt = Math.min(smoothstep(v.alt[0] - 80, v.alt[0] + 40, e.y), 1 - smoothstep(v.alt[1] - 60, v.alt[1] + 80, e.y));
  const place = v.where === 'wood' ? e.wood : v.where === 'stream' ? e.stream : v.where === 'pond' ? e.pond : 1;
  const h = Math.max(hour(v, e.clock), v.wet && e.rain > 0.2 ? 0.7 : 0);
  return alt * place * h * season(v, e.doy);
}
/** いま聞こえる声（強い順に 2 種類まで） */
export const voicesAt = (e: VoiceEnv): { id: VoiceId; k: number }[] => VOICES.map((v) => ({ id: v.id, k: voiceLevel(v, e) })).filter((q) => q.k > 0.08).sort((a, b) => b.k - a.k).slice(0, 2);

/** 池のそば 0〜1（池の一覧と、名前に「池」のつく場所） */
export function pondNear(t: Terrain, x: number, z: number): number {
  let d = Infinity;
  for (const p of pondsNear(t.ponds, x, z)) d = Math.min(d, Math.hypot(clamp(x, p.x0, p.x1) - x, clamp(z, p.z0, p.z1) - z));
  for (const p of t.places) if (/池$/.test(p.name)) d = Math.min(d, Math.hypot(p.x - x, p.z - z) - 40);
  return 1 - smoothstep(40, 160, d);
}
/** まわりの森の割合 0〜1（12 m と 30 m 先を 6 方向ずつ） */
export function woodNear(t: Terrain, x: number, z: number): number {
  let n = 0;
  for (let k = 0; k < 12; k++) { const a = (k / 6) * Math.PI * 2, r = k < 6 ? 12 : 30; if (groundAt(t, x + Math.sin(a) * r, z + Math.cos(a) * r).surf === S.FOREST) n++; }
  return clamp(n / 5, 0, 1);
}
/** 沢の近さ 0〜1 */
export const streamNear = (t: Terrain, x: number, z: number) => Math.max(0, ...brooksNear(t, x, z, 1).map((q) => fade(Math.hypot(q.x - x, q.z - z), 45, BROOK_RANGE)));
/** 自分のいる所の様子 */
export function voiceEnv(s: GameState): VoiceEnv {
  const p = s.player, w = s.weather.now;
  return { region: s.terrain.region.id, doy: D(s.season.month, s.season.day) + s.day, clock: s.clock, y: p.y, rain: w.rain, wind: s.env.windOut, air: s.env.airC, cloud: w.cloud, wood: woodNear(s.terrain, p.x, p.z), stream: streamNear(s.terrain, p.x, p.z), pond: pondNear(s.terrain, p.x, p.z) };
}
