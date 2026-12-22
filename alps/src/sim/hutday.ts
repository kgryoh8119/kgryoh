// 山小屋の一日（指示書 10-6）：受付・夕食・消灯・朝食・ご来光の流れ。どの小屋でも同じ、ゲーム上の設定（実在の小屋の時刻や決まりではない）
import type { GameState } from './state.ts';

export const HUT_DAY = {
  /** 着きたい時刻（これより遅いと、小屋の人が心配する） */
  hope: 16,
  /** 夕食の始まりと、食べられる最後の時刻 */
  dinner: 17.5, last: 18.5,
  /** 消灯から、起き出す時刻まで */
  off: 20, up: 4,
  /** 朝食 */
  breakfast: 5.5,
} as const;

/** 消灯のあと（みんな眠っている）。売店・食堂・充電・風呂は使えない */
export const lightsOut = (clock: number) => clock >= HUT_DAY.off || clock < HUT_DAY.up;

/** 着いた時刻で、夕食がどうなるか */
export function dinnerAt(clock: number): 'ok' | 'late' | 'none' {
  if (lightsOut(clock)) return 'none';
  return clock > HUT_DAY.last ? 'late' : 'ok';
}

/** 朝の過ごし方：早立ち（朝食は弁当、4:30）か、ご来光と朝食（6:00） */
export function sunriseNote(s: GameState): string {
  const w = s.weather.now;
  return w.fog > 0.006 || w.rain > 0.1 || w.cloud > 0.75 ? 'ご来光は雲の中。食堂で温かい朝食を食べた' : '小屋の前でご来光を眺め、温かい朝食を食べた';
}
