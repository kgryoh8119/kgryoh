// 八ヶ岳の、部品にない置き方：日付で姿の変わる人工の氷の壁と、森の大岩
import type { Extra } from '../../src/sim/kit/place.ts';
import { llXZ } from '../../src/sim/kit/place.ts';
import type { RouteBit } from '../../src/sim/routebits.ts';
import { trailDistAt } from '../../src/sim/terrain.ts';
import { hash2 } from '../../src/sim/trees.ts';

/** 氷の壁のまん中：小屋の北西の、丸い平地（空中写真） */
const KOORI: [number, number] = [35.98709, 138.35998];
/** 姿と有り無しは、その日の日付で決める（sim/akawood.ts の kooriUp） */
export const akaKoori: Extra = (c, q) => [{ kind: 'koori', ...llXZ(c.t, KOORI), yaw: (150 * Math.PI) / 180, len: q.size.L!, h: q.size.H! }];

/** 道の両わきの、苔むした大岩（北沢と南沢の森）。道・橋・建物はよける。1 つずつの場所と大きさは推定 */
const along = (line: string, from: number, to: number, step: number, size: [number, number], seed: number): Extra => (c) => {
  const L = c.line(line), out: RouteBit[] = [];
  for (let s = Math.max(4, from), i = 0; s < Math.min(to, L.end - 4); s += step, i++) for (const side of [-1, 1]) {
    const a = hash2(i, side + 3, seed), l = size[0] + (size[1] - size[0]) * hash2(i, side + 3, seed + 1) ** 1.8, w = L.off(s + step * 0.8 * a, side * (1.7 + l * 0.6 + 7 * hash2(i, side + 3, seed + 2) ** 1.5));
    if (hash2(i, side + 3, seed + 3) > 0.7 || trailDistAt(c.t, w.x, w.z) < l * 0.5 + 1.2 || !c.clear(w.x, w.z, l + 1)) continue;
    out.push({ kind: 'boulder', x: w.x, z: w.z, yaw: i * 2.1 + side, len: l, look: 'green' });
  }
  return out;
};
export const akaRocksKita = along('kita', 380, 1880, 9, [1, 3.6], 911);
export const akaRocksMinami = along('minami', 0, 1660, 9, [1, 4.2], 921);
