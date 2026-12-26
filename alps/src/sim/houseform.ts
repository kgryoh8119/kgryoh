// ふもとの民家の形の決め方：正面の向きと、母屋・平屋・総 2 階・納屋の割り当て。描くのは render/houses.ts、庭と塀は village.ts
import type { HutBox } from './terrain.ts';
import { hash2 } from './trees.ts';

export type Form = 'two' | 'flat' | 'new' | 'barn';

/** 家の正面：4 つの面のうち、いちばん南を向く面（同じくらいなら長い面） */
export function houseFront(hb: HutBox) {
  const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot);
  let best = { nx: 0, nz: 1, half: hb.hw, deep: hb.hd }, bs = -9;
  for (const [nx, nz, half, deep] of [[cs, -sn, hb.hd, hb.hw], [-cs, sn, hb.hd, hb.hw], [sn, cs, hb.hw, hb.hd], [-sn, -cs, hb.hw, hb.hd]]) {
    const s = nz + (half > deep ? 0.3 : 0);
    if (s > bs) { bs = s; best = { nx, nz, half, deep }; }
  }
  return best;
}

/** 家の形：割合は 2 階建ての母屋 5・平屋 3・総 2 階 2。小さい物は納屋を混ぜ、大きい物は 2〜3 棟に分ける */
export function houseForm(hb: HutBox): { form: Form; split: number } {
  const seed = Math.round(hb.x * 10) ^ Math.round(hb.z * 10), r = (k: number) => hash2(seed, 17, k), area = hb.hw * hb.hd * 4;
  if (hb.label === 'shed') return { form: 'barn', split: 0 };
  if (area < 48) return { form: r(1) < 0.55 ? 'barn' : 'flat', split: 0 };
  const form: Form = r(1) < 0.5 ? 'two' : r(1) < 0.8 ? 'flat' : 'new';
  return { form: area > 150 && form === 'new' ? 'two' : form, split: area > 270 ? 2 : area > 150 ? 1 : 0 };
}
