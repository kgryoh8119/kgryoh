// 足音の録音（public/audio/steps.mp3）の並び。scripts/build-sounds.py が作る（手で直さない）
/** 1 歩ぶんの枠の長さ（秒） */
export const STEP_SLOT = 0.5;
/** 種類ごとの [最初の枠, 枠の数] */
export const STEP_SLOTS = {
  gravel: [0, 10],
  scree: [10, 5],
  sand: [15, 3],
  rock: [18, 3],
  snow: [21, 5],
  soil: [26, 5],
  wood: [31, 5],
} as const;
export type StepKind = keyof typeof STEP_SLOTS;
