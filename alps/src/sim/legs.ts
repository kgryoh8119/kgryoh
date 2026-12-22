// 長い下りの膝・翌日の筋肉痛・靴擦れ（指示書 10-11）。
// 効き方の向き（下りで膝に負担・ストックで軽くなる・重い荷物で増える・下りの多い日の次の日に筋肉痛・ぬれた靴や慣れない靴で靴擦れ）は一般に言われること。
// 進む速さと効きの大きさは、すべてゲームの値（推定）
import { clamp } from './noise.ts';
import { has } from './gear.ts';
import type { say as SayFn } from './log.ts';
import type { GameState } from './state.ts';

export interface Legs {
  /** 膝の痛み 0〜100。下りで増え、休むと引く */
  knee: number;
  /** その日の下りでかかった負担（寝ると筋肉痛になる） */
  load: number;
  /** 筋肉痛 0〜1 */
  sore: number;
  /** 靴のこすれ 0〜100。40 で「熱い」、70 で水ぶくれ */
  rub: number;
  /** 水ぶくれ：0 なし・1 そのまま・2 テープで保護 */
  blister: 0 | 1 | 2;
  /** 知らせた段階 */
  told: { knee: number; rub: number };
}
export const newLegs = (): Legs => ({ knee: 0, load: 0, sore: 0, rub: 0, blister: 0, told: { knee: 0, rub: 0 } });

export const KNEE_ACHE = 45, KNEE_PAIN = 70, HOT = 40, BLISTER = 70;
/** 靴が足になじむまでに歩く距離（m） */
export const BROKEN_IN = 30_000;

/** 靴を履かない・足が丈夫なキャラ */
const tough = (s: GameState) => !!s.player.fit.skills?.some((k) => k === 'gorilla' || k === 'bear');
/** 歩き慣れているほど、膝も筋肉も持つ（0〜1） */
const trained = (s: GameState) => 1 - Math.exp(-(s.player.fit.exp?.walk ?? 0) / 120_000);

/** 下り 1 m あたりの膝の負担。g は勾配（下りが負）、kg は荷物 */
export function kneeRate(g: number, kg: number, poles: boolean, soft = false): number {
  if (g > -0.08) return 0;
  return 0.047 * (0.7 + 0.03 * kg) * clamp(0.7 + -g, 0.75, 1.5) * (poles ? 0.75 : 1) * (soft ? 0.5 : 1);
}
/** 1 km 歩いたときの、靴のこすれの進み */
export function rubRate(o: { wet: number; fresh: boolean; down: boolean; kg: number }): number {
  return 1.1 * (o.fresh ? 2.2 : 1) * (1 + 1.6 * o.wet) * (o.down ? 1.4 : 1) * (0.85 + 0.015 * o.kg);
}

type Say = typeof SayFn;

/** 歩いた 1 コマ。d は進んだ距離（m）、g は進む向きの勾配 */
export function legsMoved(s: GameState, d: number, g: number, kg: number, say: Say, soft = false) {
  if (s.play !== 'real' || s.sandbox || tough(s) || d <= 0) return;
  const L = s.legs, p = s.player, drop = Math.max(0, -g) * d, k = 1 - 0.35 * trained(s);
  const r = drop * kneeRate(g, kg, has(s.gear, 'poles'), soft) * k * (p.careful ? 0.85 : p.pace === 'fast' ? 1.25 : 1) * (p.kg / 65);
  L.knee = Math.min(100, L.knee + r); L.load += r;
  if (L.blister !== 2) L.rub = Math.min(100, L.rub + (d / 1000) * rubRate({ wet: Math.max(p.wet, s.env.snow > 0.2 ? 0.3 : 0), fresh: (p.fit.exp?.walk ?? 0) + s.stats.dist < BROKEN_IN, down: g < -0.12, kg }));
  const a = L.knee >= KNEE_PAIN ? 2 : L.knee >= KNEE_ACHE ? 1 : 0;
  if (a > L.told.knee) {
    L.told.knee = a;
    say(s, a === 1 ? `下りが続いて、膝が笑ってきた。小またで、ゆっくり下ろう${has(s.gear, 'poles') ? '' : '（ストックがあると楽になる）'}` : '膝が痛い。座って休むと、少し引く', a === 1 ? 'info' : 'warn', 2);
  }
  const b = L.rub >= BLISTER ? 2 : L.rub >= HOT ? 1 : 0;
  if (b > L.told.rub) {
    L.told.rub = b;
    if (b === 2 && !L.blister) L.blister = 1;
    say(s, b === 1 ? 'かかとがこすれて熱い。水ぶくれになる前に、「足の手当て」でテープを貼ろう' : '靴擦れで水ぶくれができた。「足の手当て」で保護しよう', b === 1 ? 'info' : 'warn', 2.5);
  }
}
/** 止まっている・休んでいるあいだに、膝の痛みが引く */
export function legsRest(s: GameState, dt: number, resting: boolean) {
  const L = s.legs;
  if (L.knee > 0) L.knee = Math.max(0, L.knee - (resting ? 14 : s.player.moving ? 1 : 5) * (dt / 3600));
  if (L.knee < KNEE_ACHE - 12) L.told.knee = 0; else if (L.knee < KNEE_PAIN - 12) L.told.knee = Math.min(L.told.knee, 1);
}

/** 歩く速さ・滑りやすさへの効き */
export function legsSpeed(s: GameState, g: number): number {
  const L = s.legs;
  if (s.play !== 'real') return 1;
  const down = g < -0.08;
  return (down ? 1 - 0.28 * clamp((L.knee - KNEE_ACHE) / 55, 0, 1) : 1) * (1 - (down ? 0.15 : 0.07) * L.sore) * (L.blister === 1 ? 0.86 : L.blister === 2 ? 0.95 : 1);
}
/** 下りで踏ん張れない分を、疲れとして滑りやすさに足す（0〜1） */
export const legsTired = (s: GameState, down: boolean) => (s.play === 'real' && down ? 0.75 * clamp((s.legs.knee - 25) / 75, 0, 1) + 0.12 * s.legs.sore : 0);

/** 寝た朝：膝は引き、前の日の下りの分だけ筋肉痛になる。知らせの文を返す */
export function legsSlept(s: GameState, quality: number): string | null {
  const L = s.legs;
  if (s.play !== 'real') return null;
  L.sore = clamp(Math.max(L.sore * 0.45, (L.load - 28) / 75), 0, 1);
  if (L.sore < 0.08) L.sore = 0;
  L.load = 0;
  L.knee = Math.max(0, L.knee - 25 - 45 * quality);
  L.rub = L.blister ? Math.min(L.rub, BLISTER) : Math.max(0, L.rub - 25);
  L.told = { knee: 0, rub: L.blister ? 2 : L.rub >= HOT ? 1 : 0 };
  return L.sore > 0.55 ? '太ももがひどい筋肉痛。今日の下りはゆっくり' : L.sore > 0.2 ? '太ももが筋肉痛' : null;
}

/** 足の手当て。できないときは理由を返す */
export function careFoot(s: GameState): { ok: boolean; text: string } {
  const L = s.legs;
  if (L.rub < 20 && L.blister !== 1) return { ok: false, text: '足は大丈夫。靴ひもを締め直した' };
  if (!has(s.gear, 'firstaid')) { L.rub = Math.max(L.blister ? BLISTER : 15, L.rub - 20); if (!L.blister) L.told.rub = 0; return { ok: true, text: 'テープがないので、靴下のしわを伸ばして靴ひもを締め直した（少し楽になる）' }; }
  if (L.blister) { L.blister = 2; return { ok: true, text: '水ぶくれをつぶさずに、保護のテープを貼った' }; }
  L.rub = 5; L.told.rub = 0;
  return { ok: true, text: 'こすれる所にテープを貼って、靴ひもを締め直した。早めの手当てで、水ぶくれを防げた' };
}

export function legNotes(s: GameState): string[] {
  const L = s.legs, out: string[] = [];
  if (L.knee >= KNEE_PAIN) out.push('膝が痛い'); else if (L.knee >= KNEE_ACHE) out.push('膝が笑う');
  if (L.blister) out.push(L.blister === 1 ? '靴擦れ' : '靴擦れ（保護した）'); else if (L.rub >= HOT) out.push('かかとが熱い');
  if (L.sore > 0.2) out.push('筋肉痛');
  return out;
}
