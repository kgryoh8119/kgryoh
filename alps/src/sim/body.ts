// 体の計算：歩く速さ（Tobler の式）、エネルギー消費（Pandolf の式）、体温（熱の出入り）
import { clamp } from './noise.ts';

export const TUNE = {
  /** 体重（kg） */
  bodyKg: 65,
  /** 体温の変化を何倍速にするか（1 で実際の速さ） */
  thermalSpeed: 1,
  /** これより急な登りは進めない（tan）。約 52° */
  maxUp: 1.3,
  /** これより急な下りは自分からは降りない（tan）。約 56° */
  maxDown: 1.5,
} as const;

/** Tobler のハイキング関数（km/h）。勾配 g = dh/dl（登りが正） */
export function tobler(g: number): number {
  return 6 * Math.exp(-3.5 * Math.abs(g + 0.05));
}

/**
 * 歩く速さ（m/s）。
 * 急斜面では Tobler の式は遅すぎるので、手も使ってよじ登る速さ（垂直 0.3 m/s）を下限にする
 */
export function walkSpeed(g: number): number {
  const v = tobler(g) / 3.6;
  const a = Math.abs(g);
  const k = clamp((a - 0.4) / 0.4, 0, 1);
  const climb = a > 0.4 ? (0.3 / a) * k * k * (3 - 2 * k) : 0;
  return Math.max(v, climb);
}

/**
 * Pandolf の式（W）：荷物を背負って歩くときの代謝。
 * W=体重, L=荷重, V=速さ(m/s), G=勾配(%), eta=地表係数。下りは少しだけ楽になり、急な下りはブレーキで疲れる
 */
export function pandolf(W: number, L: number, V: number, Gpct: number, eta: number): number {
  const base = 1.5 * W + 2.0 * (W + L) * (L / W) ** 2;
  let move = eta * (W + L) * (1.5 * V * V + 0.35 * V * Math.max(0, Gpct));
  if (Gpct < 0) {
    // 下り：緩いうちは楽、急になると膝でブレーキをかけて疲れる
    const down = -Gpct;
    move -= eta * (W + L) * 0.35 * V * Math.min(down, 8) * 0.5;
    if (down > 15) move += eta * (W + L) * 0.12 * V * (down - 15);
  }
  return Math.max(base, base + move);
}

/** 風速冷却（体感温度、°C）。v は m/s */
export function windChill(T: number, v: number): number {
  const kmh = v * 3.6;
  if (T > 10 || kmh < 4.8) return T - Math.min(4, v * 0.25);
  const p = Math.pow(kmh, 0.16);
  return 13.12 + 0.6215 * T - 11.37 * p + 0.3965 * T * p;
}

export interface ThermalInput {
  /** 体の中心の温度（°C） */
  core: number;
  /** 体重（kg）。軽い体ほど早く冷える */
  kg?: number;
  /** 代謝（W） */
  metabolicW: number;
  /** 体感温度（°C） */
  feelC: number;
  /** 服の断熱（clo） */
  clo: number;
  /** 蒸し暑いときの、汗で熱を逃がす力（heat.ts）。なければ涼しい所の計算 */
  sweat?: number;
  dt: number;
}

/** 体温の 1 ステップ。震えで熱を作り、暑いときは汗で逃がす */
export function thermalStep(o: ThermalInput): number {
  const { core, metabolicW, feelC, clo, dt } = o;
  const kg = o.kg ?? TUNE.bodyKg;
  const shiver = clamp((36.8 - core) / 1.6, 0, 1) * 190 * Math.sqrt(kg / 65);
  const produce = 0.8 * metabolicW + shiver;
  // 体の表面積（体重の 2/3 乗にだいたい比例）
  const area = 1.8 * Math.pow(kg / 65, 0.67);
  const loss = (area * (33 - feelC)) / (0.155 * clo + 0.08);
  let net = produce - loss;
  // 蒸し暑いときは、汗で逃がせる熱に限りがある（登り続けると熱がたまる。休めば下がる）
  if (o.sweat !== undefined) { if (core > 37) net -= 500 * o.sweat * (area / 1.8) * clamp((core - 37) / 1.2, 0, 1); }
  // 暑いときは汗をかいて熱を逃がす（体温は 38℃ 台でほぼ止まる）
  else if (net > 0 && core > 37.1) net *= clamp(1 - (core - 37.1) * 1.1, 0.05, 1);
  const cap = (o.kg ?? TUNE.bodyKg) * 3500;
  return core + (net / cap) * dt * TUNE.thermalSpeed;
}

export const hypothermiaLabel = (core: number): string | null =>
  core < 32 ? '低体温症（重度）' : core < 34 ? '低体温症（中等度）' : core < 35.5 ? '低体温（軽度）' : null;

// ---------------------------------------------------------------- 体力の設計（息切れ・疲労・エネルギー・水分・高山病）

export type FitnessId = 'beginner' | 'normal' | 'strong';

export interface Fitness {
  label: string;
  /** 最大の代謝（W、海抜 0 m）。VO2max に相当 */
  maxW: number;
  /** 疲労 1 あたりの仕事（kJ）。大きいほど疲れにくい */
  fatigueKJ: number;
  hrRest: number;
  hrMax: number;
  // ---- 主人公の種類（chara.ts）で変わるところ。なければ 1（ふつう）
  /** 体重（kg） */
  bodyKg?: number;
  /** 歩く速さ（足の運び）の倍率 */
  speedMul?: number;
  /** 荷物の重さの感じ方（小さいほど楽） */
  loadMul?: number;
  /** 背負える重さの上限（kg） */
  maxPackKg?: number;
  /** 冷えやすさ */
  coldMul?: number;
  /** 滑りやすさ */
  slipMul?: number;
  /** 気持ちの落ち込みやすさ */
  mentalMul?: number;
  /** 高山病のなりやすさ */
  altMul?: number;
  /** 休んだときの回復の速さ */
  restMul?: number;
  /** ごはんから得る元気 */
  foodMul?: number;
  /** 小屋の料金 */
  priceMul?: number;
  /** 持ち物の重さ（良い道具で軽い） */
  gearKgMul?: number;
  /** 荷物とは別に背負う重さ（赤ちゃんなど） */
  extraKg?: number;
  /** ダウンの暖かさ */
  downMul?: number;
  /** スマートフォンの電池の減り方 */
  phoneMul?: number;
  /** ストックで下りが楽になる割合 */
  poleDown?: number;
  /** ザックの重さを減らす（kg） */
  packMinus?: number;
  // ---- 特殊スキル・コネ（career.ts）で変わるところ
  /** 小屋の宿泊料金・小屋で買う物の値段 */
  hutMul?: number;
  buyMul?: number;
  /** 救助が来るまでの時間 */
  rescueMul?: number;
  /** 岩場・暗いところでの滑りやすさ */
  rockSlipMul?: number;
  nightSlipMul?: number;
  /** ヘッドランプの電池のもち */
  lampMul?: number;
  /** 動物に襲われやすさ・撃退の決まりやすさ */
  animalMul?: number;
  repelBonus?: number;
  /** 写真の経験値・カメラを軽く・あいさつの元気 */
  photoMul?: number;
  camKgMinus?: number;
  greetMul?: number;
  skills?: string[];
  conns?: string[];
  /** 登山家レベルと、これまでに歩いた経験（m）。コース外の技術値のもと（offcourse.ts） */
  climbLevel?: number;
  exp?: Partial<Record<'walk' | 'rock' | 'snow' | 'navi' | 'balance', number>>;
}

export const FITNESS: Record<FitnessId, Fitness> = {
  beginner: { label: '体力に自信なし', maxW: 780, fatigueKJ: 150, hrRest: 72, hrMax: 185 },
  normal: { label: 'ふつう', maxW: 950, fatigueKJ: 190, hrRest: 64, hrMax: 182 },
  strong: { label: '健脚', maxW: 1180, fatigueKJ: 240, hrRest: 55, hrMax: 180 },
};

export type Pace = 'slow' | 'normal' | 'fast';
/** 歩き方ごとに、最大の何割の力で歩くか */
export const PACE: Record<Pace, { label: string; target: number }> = {
  slow: { label: 'ゆっくり', target: 0.45 },
  normal: { label: 'ふつう', target: 0.55 },
  fast: { label: '急ぐ', target: 0.78 },
};

/** 安静時の代謝（W） */
export const BASAL_W = 95;
/** 体の水分不足が体重の 1% になる量（L） */
export const WATER_1PCT = TUNE.bodyKg / 100;

/** 標高による最大酸素摂取量の低下（1200 m から 1000 m ごとに約 7.5%） */
export const altitudeFactor = (y: number) => 1 - 0.075 * Math.max(0, (y - 1200) / 1000);

export interface CapacityInput {
  fit: Fitness;
  /** 体重（kg） */
  kg?: number;
  y: number;
  fatigue: number;
  energy: number;
  waterDeficit: number;
  core: number;
  ams: number;
}

/** いま出せる最大の代謝（W） */
export function capacityW(o: CapacityInput): number {
  let c = o.fit.maxW * altitudeFactor(o.y);
  c *= 1 - 0.38 * clamp(o.fatigue / 100, 0, 1);
  if (o.energy < 400) c *= 0.6 + 0.4 * (o.energy / 400); // シャリバテ
  const pct = o.waterDeficit / ((o.kg ?? TUNE.bodyKg) / 100);
  if (pct > 2) c *= Math.max(0.55, 1 - 0.06 * (pct - 2)); // 脱水
  if (o.core < 35.5) c *= 0.8;
  if (o.ams > 60) c *= 0.85;
  return c;
}

/** 糖（グリコーゲン）の消費（kcal/秒）：強度が高いほど糖を多く使う */
export function carbKcalPerSec(metW: number, intensity: number): number {
  const f = clamp(0.3 + 0.62 * intensity, 0.3, 0.95);
  return (Math.max(0, metW - BASAL_W) * f + BASAL_W * 0.35) / 4184;
}

/** 汗と呼吸で失う水（L/秒）。暑い・きつい・標高が高いほど多い */
export function sweatLPerSec(metW: number, feelC: number, y: number, clo: number): number {
  const heat = clamp((feelC + 6 + clo * 4) / 26, 0.25, 1.8);
  const sweat = 0.1 + 0.0011 * Math.max(0, metW - 120) * heat;
  const breath = 0.03 + 0.03 * Math.max(0, (y - 1500) / 1500);
  return (sweat + breath) / 3600;
}
