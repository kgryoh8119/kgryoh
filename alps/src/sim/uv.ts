// 紫外線・日焼け（16-3）。UV インデックスは、太陽の高さ・標高・雲・雪の照り返しから出す。
//  - 太陽の高さ：晴れた空の近似式 12.5 × (sin h)^2.42（オゾン 300 DU。Madronich 2007 の経験式）
//  - 標高：1,000 m ごとに 11% 増し（環境省の資料の 10〜12% のまん中）
//  - 雪：新雪は最大 80% 反射する（気象庁）。体に届く分は、その半分ほど増えるとみなす（ゲームの値）
// 日焼けの進み方（日焼け 0〜100）と気分への効きは、ゲームの値として決めた
import type { GameState } from './state.ts';

const CLOUD: Record<string, number> = { clear: 1, cloudy: 0.7, fog: 0.5, rain: 0.25, storm: 0.15, thunder: 0.2, snow: 0.35, blizzard: 0.2 };

/** UV インデックス。elev は太陽の高さ（度）、snow は足もとの雪 0〜1 */
export function uvIndex(elev: number, alt: number, sky: string, snow: number): number {
  if (elev <= 0) return 0;
  return 12.5 * Math.pow(Math.sin((elev * Math.PI) / 180), 2.42) * Math.pow(1.11, alt / 1000) * (CLOUD[sky] ?? 0.4) * (1 + 0.4 * snow);
}
export const uvLabel = (v: number) => (v >= 11 ? '極端に強い' : v >= 8 ? '非常に強い' : v >= 6 ? '強い' : v >= 3 ? '中程度' : '弱い');

/** 1 時間あたりの日焼けの進み（0 より小さければ、おさまっていく） */
export function burnRate(uv: number, o: { hat: boolean; cover: boolean; indoor: boolean }): number {
  if (o.indoor || uv < 1) return -4;
  return uv * 1.8 * (o.hat ? 0.4 : 1) * (o.cover ? 0.7 : 1);
}
/** いまの頭のおおい（帽子かヘルメット） */
export const hatted = (s: GameState) => s.player.helmetOn || s.look.hat !== 'none';
