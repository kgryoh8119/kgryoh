// 体・装備・小屋の音（指示書 15-3）：今の体と持ち物と時刻から、何の音をどれだけ鳴らすか。鳴らすのは ui/sound.ts。
// 強さと間隔は、聞いて分かるように決めたゲームの値（推定）
import { clamp } from './noise.ts';
import { carriedKg } from './game.ts';
import { has } from './gear.ts';
import type { GameState } from './state.ts';
import { kappaUV, KAPPA, kappaNear } from './kappabashi.ts';
import { MYO, myoUV } from './myojin.ts';

export interface BodySound {
  /** 息の荒さ（0 は聞こえない〜1）と、1 回の息の長さ（秒） */
  breath: number; breathEvery: number;
  /** 心臓の音（0〜1）と、1 拍の長さ（秒） */
  heart: number; heartEvery: number;
}
/** 息と心臓。息切れ・標高・荷物の重さで荒くなり、休むと落ち着く。心臓は、危ないときだけ */
export function bodySound(s: GameState): BodySound {
  const p = s.player;
  if (p.fit.skills?.some((k) => k === 'bear' || k === 'gorilla')) return { breath: 0, breathEvery: 3, heart: 0, heartEvery: 1 };
  const thin = clamp((p.y - 2000) / 1800, 0, 1) * 8, load = clamp((carriedKg(s) - 8) / 14, 0, 1) * (p.moving ? 8 : 0);
  const k = clamp((p.breath + thin + load - 32) / 58, 0, 1);
  const bear = s.animals.some((a) => a.kind === 'bear' && Math.hypot(a.x - p.x, a.z - p.z) < 28);
  const fear = Math.max(p.mode === 'slide' ? 1 : 0, bear ? 0.8 : 0, clamp((30 - p.hp) / 25, 0, 1), s.zone?.level === 2 ? clamp((35 - p.mental) / 30, 0, 0.8) : 0);
  return { breath: k, breathEvery: 3.4 - 2.2 * k, heart: fear, heartEvery: 60 / clamp(p.hr, 60, 190) };
}

export type StepExtra = 'creak' | 'pole' | 'cramponRock' | 'cramponSnow' | 'axe' | 'rainwear' | 'plank';
/** 1 歩ごとに足す音。n は何歩目か（左右・何歩かに 1 回を決める） */
export function stepExtras(s: GameState, n: number, rock: boolean, snow: number): StepExtra[] {
  const p = s.player, g = s.gear, out: StepExtra[] = [], white = snow > 0.3;
  if (carriedKg(s) >= 9 && n % 3 === 0) out.push('creak');
  if (has(g, 'crampons') && s.season.icy) { if (white) out.push('cramponSnow'); else if (rock) out.push('cramponRock'); }
  if (white && s.season.icy && has(g, 'axe')) { if (n % 2 === 0) out.push('axe'); } else if (has(g, 'poles') && s.zone?.level !== 2 && n % 2 === 0) out.push('pole');
  if (p.wearRain) out.push('rainwear');
  if (s.terrain.kappa && kappaNear(p.x, p.z)) { const [u, v] = kappaUV(p.x, p.z); if (u > KAPPA.u0 && u < KAPPA.u1 && Math.abs(v) < KAPPA.w / 2) out.push('plank'); }
  if (s.terrain.myojin) { const [u, v] = myoUV(p.x, p.z); if (Math.abs(u) < MYO.u1 && Math.abs(v) < MYO.w / 2) out.push('plank'); }
  return out;
}

/** 小屋の中の様子：食堂のざわめきと食器、発電機、消灯のあとのいびき（人のいる小屋だけ。強さ 0〜1） */
export function hutMood(clock: number, manned: boolean): { chat: number; dishes: number; motor: number; snore: number } {
  if (!manned) return { chat: 0, dishes: 0, motor: 0, snore: 0 };
  const h = ((clock % 24) + 24) % 24, supper = h >= 17 && h < 19, morning = h >= 5 && h < 6.5, lights = h >= 20.5 || h < 4;
  return {
    chat: lights ? 0 : supper ? 1 : morning ? 0.7 : h >= 19 ? 0.45 : 0.25,
    dishes: supper ? 1 : morning ? 0.8 : 0.1 * +!lights,
    motor: h >= 16.5 && h < 20.5 ? 1 : morning ? 0.6 : 0,
    snore: lights ? 1 : 0,
  };
}
