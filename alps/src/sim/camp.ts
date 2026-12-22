// テント・バーナー・ガス（指示書 14-5）。描画には依存しない。
// 重さと量の出どころは data/sources/tent.md。燃費・風への強さ・壊れやすさはゲームの値（推定）
import { clamp } from './noise.ts';
import type { ItemId, Loadout, Packing } from './gear.ts';

export interface TentDef { id: ItemId; name: string; people: number; /** 耐えられる風（m/s） */ wind: number; /** 雨への強さ 0〜1 */ rain: number; free: boolean; /** 中の暖かさ（℃） */ warm: number; note: string }
export const TENTS: TentDef[] = [
  { id: 'tentWinter', name: '冬用テント（外張り付き）', people: 2, wind: 24, rain: 0.6, free: true, warm: 5, note: '外張りで寒さと風に強い' },
  { id: 'tent', name: '自立式テント', people: 2, wind: 18, rain: 0.9, free: true, warm: 3, note: 'ポールだけで立つ。岩や雪の上でも張りやすい' },
  { id: 'tentLight', name: '非自立式テント', people: 1, wind: 13, rain: 0.75, free: false, warm: 2, note: '軽いが、張り綱を留めないと立たない' },
];
/** 持っているテントのうち、いちばん風に強いもの */
export const tentOf = (l: Pick<Loadout, 'n'>): TentDef | null => TENTS.find((t) => l.n[t.id] > 0) ?? null;
export const packsTent = (p: Packing) => TENTS.some((t) => (p[t.id] ?? 0) > 0);

/** ガス缶の中身（g）。寒冷地用は別に数える */
export const CANS: { id: ItemId; g: number; cold: boolean }[] = [{ id: 'gasS', g: 110, cold: false }, { id: 'gasL', g: 230, cold: false }, { id: 'gasCold', g: 230, cold: true }];
export function gasOf(n: Partial<Record<ItemId, number>>): { left: number; cold: number } {
  let left = 0, cold = 0;
  for (const c of CANS) { const g = (n[c.id] ?? 0) * c.g; left += g; if (c.cold) cold += g; }
  return { left, cold };
}

/** 湯を沸かす・雪を溶かすのに使うガス（g、10℃・無風のとき。推定） */
export const BOIL_G = 9, MELT_G = 26;
/** 気温・風・風よけ・缶の種類による使う量の倍率。10℃ を下回るとふつうのガスは火が弱くなる */
export function burnMul(air: number, wind: number, screen: boolean, cold: boolean): number {
  const t = cold ? 1 + 0.015 * Math.max(0, -air) : 1 + 0.045 * Math.max(0, 10 - air);
  return Math.min(t, 2.2) * (1 + Math.min(wind, 12) * (screen ? 0.02 : 0.09));
}
/** ガスを使う。足りなければ使わずに false */
export function burn(l: Loadout, grams: number, air: number, wind: number): boolean {
  const useCold = l.gasCold > 0 && air < 10, need = grams * burnMul(air, wind, l.n.windscreen > 0, useCold);
  if (l.gasLeft < need) return false;
  l.gasLeft -= need;
  l.gasCold = clamp(l.gasCold - (useCold ? need : Math.max(0, need - (l.gasLeft + need - l.gasCold))), 0, l.gasLeft);
  return true;
}
/** 雪を溶かして水筒を満たす。ガスのある分だけ。溶かした量（L）を返す */
export function meltSnow(l: Loadout, air: number, wind: number): number {
  let got = 0;
  while (l.n.water < l.bottleL - 0.05) {
    const q = Math.min(0.5, l.bottleL - l.n.water);
    if (!burn(l, MELT_G * q, air, wind)) break;
    l.n.water += q; got += q;
  }
  return got;
}
/** 泊数と季節から、ガス缶の数のおすすめ */
export function gasPlan(season: string, nights: number, tent: boolean): Packing {
  if (season === 'winter') return { gasCold: Math.min(3, Math.max(1, Math.ceil((nights * 130) / 230))), windscreen: 1 };
  const g = 60 + nights * (season === 'spring' ? 70 : 28);
  return season === 'spring' ? { gasCold: Math.min(3, Math.ceil(g / 230)), ...(tent ? { windscreen: 1 } : {}) } : g <= 110 ? { gasS: 1 } : { gasL: 1 };
}

/** 張るのにかかる時間（分）。雪の上では踏み固め、スコップがあれば早い。非自立式は張り綱に時間がかかる */
export const pitchMin = (t: TentDef, snowy: boolean, shovel: boolean) => 15 + (t.free ? 0 : 10) + (snowy ? (shovel ? 20 : 35) : 5);
/** 雪の上で、スコップで風よけのブロックを積むと、風が弱まる */
export const blockWall = (snowy: boolean, shovel: boolean) => (snowy && shovel ? 0.6 : 1);
/** 一晩でポールが折れる割合（風のいちばん強いとき） */
export const poleBreak = (t: TentDef, wind: number) => clamp((wind - t.wind) / 14, 0, 0.8);
/** テントの中の火の危なさ（メーカーの取扱説明書で禁じられている使い方） */
export const FIRE_NOTE = 'テントやツェルトの中で火を使うと、火事や一酸化炭素中毒のおそれがあります。外で使いましょう';
