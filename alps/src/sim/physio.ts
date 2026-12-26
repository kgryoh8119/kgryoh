// 体の 1 ステップ（プレイヤーと仲間で共通）：息切れ・心拍・疲労・エネルギー・水分・高山病・体温
import { clamp } from './noise.ts';
import {
  BASAL_W, capacityW, carbKcalPerSec, sweatLPerSec, thermalStep, type Fitness,
} from './body.ts';
import { HEAT_NOTE, heatStage } from './heat.ts';
import type { Body, PlayMode } from './state.ts';

export const ENERGY_MAX = 1800;

export function freshBody(kg = 65): Body {
  return {
    hp: 100, breath: 0, fatigue: 0, energy: 1500, gut: 300, thirst: 0, core: 37, mental: 80,
    hr: 70, ams: 0, metabolicW: BASAL_W, intensity: 0.1, kg,
  };
}

/** 体重の 1% の水（L） */
const w1 = (b: Body) => (b.kg ?? 65) / 100;

export interface BodyEnv {
  fit: Fitness;
  y: number;
  /** 体感温度（°C） */
  feelC: number;
  /** 服の断熱（clo、濡れを考えたもの） */
  clo: number;
  /** 蒸し暑いときの、汗の効き（heat.ts） */
  sweat?: number;
  moving: boolean;
  sleeping: boolean;
  play: PlayMode;
  dt: number;
  /** 高山病の強い山域（富士山）：五合目まで車で上がって一気に登るので、体の慣れがないと強く出る */
  thinAir?: boolean | 'quick';
}

export function capacityOf(b: Body, fit: Fitness, y: number): number {
  return capacityW({ fit, y, kg: b.kg, fatigue: b.fatigue, energy: b.energy, waterDeficit: b.thirst, core: b.core, ams: b.ams });
}

/** 体を dt 秒進める。b.metabolicW は呼ぶ側で決めておく */
export function stepBody(b: Body, e: BodyEnv) {
  const { dt, fit } = e;
  const easy = e.play !== 'real';
  const cap = capacityOf(b, fit, e.y);
  b.intensity = b.metabolicW / cap;
  // 心拍（30 秒ほど遅れてついてくる）
  const hrTarget = fit.hrRest + (fit.hrMax - fit.hrRest) * clamp(b.intensity * 1.05, 0, 1.02) + (e.y > 2500 ? 6 : 0);
  b.hr += (hrTarget - b.hr) * clamp(dt / 30, 0, 1);

  if (easy) {
    b.breath = Math.max(0, b.breath - dt * 2);
    b.fatigue = Math.max(0, b.fatigue - dt * 0.01);
    b.energy = Math.max(b.energy, 1200);
    b.thirst = Math.min(b.thirst, 0.3);
  } else {
    // 息切れ：最大の 7 割を超えると酸素が足りなくなる
    const th = 0.7;
    if (b.intensity > th) b.breath += (b.intensity - th) * 2.2 * dt;
    else b.breath -= (th - b.intensity) * (e.moving ? 1.0 : 1.8) * dt;
    b.breath = clamp(b.breath, 0, 100);
    // 疲労：基礎代謝を超えた仕事の積み重ね。休むと少し、寝るとたくさん戻る
    const work = Math.max(0, b.metabolicW - BASAL_W * 1.2) * dt / 1000;
    // 1300 m 登るとふつうの人で 4 割ほど疲れる。座って休むと少し、眠るとたくさん戻る
    b.fatigue += (work / fit.fatigueKJ) * 2;
    if (!e.moving) b.fatigue -= (e.sleeping ? 9 : 4) * (fit.restMul ?? 1) * (dt / 3600);
    b.fatigue = clamp(b.fatigue, 0, 100);
    // エネルギー：胃から吸収（1 時間に約 330 kcal）、糖を使う
    const absorb = Math.min(b.gut, (330 / 3600) * dt);
    b.gut -= absorb;
    b.energy += absorb - carbKcalPerSec(b.metabolicW, b.intensity) * dt * (e.sleeping ? 0.6 : 1);
    b.energy = clamp(b.energy, 0, 1800);
    // 水分
    b.thirst += sweatLPerSec(b.metabolicW, e.feelC, e.y, e.clo) * dt * (e.sleeping ? 0.4 : 1);
  }
  // 高山病：2500 m より高いと少しずつ、脱水で悪化、下ると良くなる
  const pct = b.thirst / w1(b);
  if (e.thinAir === 'quick') {
    // 2,612 m まで乗り物で一気に上がる：着いてから 45 分ほどの間に急いで登ると頭が痛くなり、しばらく残る。
    // 20〜30 分ゆっくり歩けば軽い（会社の案内の「体を慣らしてから」に合わせた。強さは推定）
    if (e.y > 2500) b.acclim = (b.acclim ?? 0) + dt / 3600;
    const fresh = clamp(1 - (b.acclim ?? 0) / 0.75, 0, 1), rush = e.moving ? clamp((b.intensity - 0.62) / 0.25, 0, 1) : 0;
    const high = Math.max(0, (e.y - 2500) / 700) * (1 + Math.max(0, pct - 1) * 0.4);
    b.ams = clamp(b.ams + ((110 * fresh * rush + high) * (fit.altMul ?? 1) - (e.moving ? 1.5 : 5)) * (dt / 3600) * (easy ? 0.3 : 1), 0, 100);
  } else if (e.thinAir) {
    // 割合はゲーム上の推定：慣れないまま 5 時間ほどで山頂に立つと「軽い頭痛」、慣らすと半分ほど
    if (e.y > 2000) b.acclim = (b.acclim ?? 0) + (e.moving ? 0.15 : 1) * (dt / 3600);
    const load = Math.max(0, (e.y - 2500) / 700) * 18 * (1 + Math.max(0, pct - 1) * 0.4) * (fit.altMul ?? 1) / (1 + 0.8 * (b.acclim ?? 0));
    b.ams = clamp(b.ams + (load - (e.y < 2500 ? 12 : e.moving ? 2 : 4)) * (dt / 3600) * (easy ? 0.3 : 1), 0, 100);
  } else {
  const dA = e.y > 2500 ? ((e.y - 2500) / 700) * (1 + Math.max(0, pct - 1) * 0.4) * (e.sleeping ? 1.5 : 1) * (fit.altMul ?? 1) : -4;
  b.ams = clamp(b.ams + (dA - 0.9) * (dt / 3600) * (easy ? 0.3 : 1), 0, 100);
  }

  // 体温
  b.core = clamp(thermalStep({ core: b.core, kg: b.kg, metabolicW: b.metabolicW, feelC: e.feelC, clo: e.clo / (fit.coldMul ?? 1), sweat: e.sweat, dt }), 25, 41);

  // 体力：脱水・シャリバテ・低体温
  if (pct > 6) b.hp -= (pct - 6) * 0.002 * dt;
  if (b.energy < 30 && !e.sleeping) b.hp -= 0.002 * dt;
  if (b.core < 32) b.hp -= 0.02 * dt;
  else if (b.core < 34) b.hp -= 0.005 * dt;
}

/** 表示用の短い言葉 */
export function bodyNotes(b: Body): string[] {
  const out: string[] = [];
  if (b.breath > 75) out.push('息が上がっている');
  if (b.fatigue > 70) out.push('足が重い');
  if (b.energy < 400) out.push('シャリバテ');
  else if (b.energy < 700) out.push('おなかがすいた');
  const pct = b.thirst / w1(b);
  if (pct > 3) out.push('脱水');
  else if (pct > 1.5) out.push('のどが渇いた');
  if (b.ams > 60) out.push('高山病（頭痛・吐き気）');
  else if (b.ams > 35) out.push('頭が少し痛い');
  if (b.core < 35.5) out.push('低体温');
  else if (b.core >= 38.7) out.push(HEAT_NOTE[heatStage(b.core)]);
  return out;
}

export const thirstPct = (b: Body) => b.thirst / w1(b);
