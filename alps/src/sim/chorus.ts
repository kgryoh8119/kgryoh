// まわりの小鳥の鳴き方：季節・時刻・雪・霧で、間と声が変わる
import { clamp } from './noise.ts';

/**
 * まわりの小鳥。every：いまの間（3〜12 秒）に掛ける倍率、chip：さえずらず、短い「チッ」だけ。
 * さえずるのは 4〜7 月。夏の終わりから減り、秋と冬は短い声だけになる。朝はよく鳴く（倍率は推定）
 */
export function birdRhythm(month: number, hour: number, snow: number, fog: number): { every: number; chip: boolean } {
  const cold = month >= 10 || month <= 3;
  let every = cold ? 8 : month >= 8 ? 3 : 1;
  if (snow > 0.3) every *= 2;
  if (fog > 0.01) every *= 2;
  if (hour >= 4 && hour < 8) every /= 1.5;
  return { every: clamp(every, 0.5, 40), chip: cold };
}
