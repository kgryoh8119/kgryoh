// 体の計算：歩く速さ（Tobler の式）、エネルギー消費（Pandolf の式）、体温（熱の出入り）
// 数値はゲームとして遊べるよう、時間の流れを縮めてある（TUNE を参照）
import { clamp } from './noise.ts';

export const TUNE = {
  /** 世界を縮めたぶん、歩く速さを何倍にするか */
  moveScale: 4.5,
  /** 体重（kg） */
  bodyKg: 65,
  /** 楽に続けられる代謝（W）。これを超えるとスタミナが減る */
  sustainW: 450,
  /** スタミナ 1 あたりの仕事（J）。小さいほど早くばてる */
  staminaJ: 900,
  /** 体温の変化を何倍速にするか（実際の体はもっとゆっくり冷える） */
  thermalSpeed: 22,
  /** 急ぐ（Shift）／慎重（C）の速さ */
  hurry: 1.55,
  careful: 0.6,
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
 * 歩く速さ（実際の m/s。ゲーム内ではさらに moveScale 倍）。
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
  /** 代謝（W） */
  metabolicW: number;
  /** 体感温度（°C） */
  feelC: number;
  /** 服の断熱（clo） */
  clo: number;
  dt: number;
}

/** 体温の 1 ステップ。震えで熱を作り、暑いときは汗で逃がす */
export function thermalStep(o: ThermalInput): number {
  const { core, metabolicW, feelC, clo, dt } = o;
  const shiver = clamp((36.8 - core) / 1.6, 0, 1) * 190;
  const produce = 0.8 * metabolicW + shiver;
  const area = 1.8;
  const loss = (area * (33 - feelC)) / (0.155 * clo + 0.08);
  let net = produce - loss;
  // 暑いときは汗をかいて熱を逃がす（体温は 38℃ 台でほぼ止まる）
  if (net > 0 && core > 37.1) net *= clamp(1 - (core - 37.1) * 1.1, 0.05, 1);
  const cap = TUNE.bodyKg * 3500;
  return core + (net / cap) * dt * TUNE.thermalSpeed;
}

export const hypothermiaLabel = (core: number): string | null =>
  core < 32 ? '低体温症（重度）' : core < 34 ? '低体温症（中等度）' : core < 35.5 ? '低体温（軽度）' : null;
