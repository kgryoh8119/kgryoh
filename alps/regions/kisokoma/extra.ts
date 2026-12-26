// 中央アルプスの、部品にない置き方：道のわきへばらまく大岩と、岩場のペンキの印
import type { Extra, XZ } from '../../src/sim/kit/place.ts';
import type { RouteBit } from '../../src/sim/routebits.ts';
import { heightBase, trailDistAt } from '../../src/sim/terrain.ts';
import { hash2 } from '../../src/sim/trees.ts';
import { CHOJOBUN, MAKIBUN } from './region.ts';

const rock = (p: XZ, yaw: number, len: number): RouteBit => ({ kind: 'boulder', x: p.x, z: p.z, yaw, len, look: 'white' });

/** 巻き道の両わきの大岩 */
export const kisoMakiRocks: Extra = (c) => {
  const m = c.line('maki'), out: RouteBit[] = [];
  for (let s = 16, i = 0; s < m.end - 14; s += 6.5, i++) for (const side of [-1, 1]) {
    const a = hash2(i, side + 3, 811), l = 1.3 + 1.9 * hash2(i, side + 3, 812), o = 1.1 + l * 0.62 + 2.4 * a;
    if (hash2(i, side + 3, 813) > 0.62) continue;
    const w = m.off(s + 3 * a, side * o);
    if (trailDistAt(c.t, w.x, w.z) > l * 0.5 + 0.9 && !m.inner(s + 3 * a, side)) out.push(rock(w, i * 1.7, l));
  }
  return out;
};
/** 稜線の道のわきの岩：天狗荘の先と、中岳の登り、木曽駒の登り。中岳のまわりは大きい */
export const kisoRidgeRocks: Extra = (c) => {
  const r = c.line('ridge'), k = r.s({ near: MAKIBUN }), q = r.s({ near: CHOJOBUN }), out: RouteBit[] = [];
  for (let s = 60, i = 0; s < r.end - 30; s += 13, i++) for (const side of [-1, 1]) {
    const l = 0.7 + 1.3 * hash2(i, side + 5, 821) ** 2 + (s > k + 60 && s < q - 40 ? 0.7 : 0), a = hash2(i, side + 5, 822), w = r.off(s + 8 * a, side * (1.9 + l * 0.6 + 5 * a));
    if (hash2(i, side + 5, 823) > 0.55 || trailDistAt(c.t, w.x, w.z) < l * 0.5 + 1.4 || !c.clear(w.x, w.z, l + 1)) continue;
    out.push(rock(w, i * 2.3, l));
  }
  // 中岳の山腹と、頂上山荘のテント場の南（中岳の北の斜面）：道から離れた所に、大岩の塊が続く
  for (const [la, lo, R0, R1, n] of [[35.786168, 137.807643, 24, 78, 34], [35.78715, 137.80735, 4, 36, 12]] as const) {
    const x0 = (lo - c.t.meta.lonW) * c.t.meta.mLon, z0 = (c.t.meta.latN - la) * c.t.meta.mLat;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + hash2(i, n, 826), d = R0 + (R1 - R0) * Math.sqrt((i + hash2(i, n, 827)) / n), x = x0 + Math.cos(a) * d, z = z0 + Math.sin(a) * d, l = 1.4 + 2.2 * hash2(i, n, 828) ** 1.5;
      if (trailDistAt(c.t, x, z) < l * 0.5 + 3 || !c.clear(x, z, l + 3)) continue;
      out.push(rock({ x, z }, a, l));
    }
  }
  return out;
};
/** 宝剣岳の白いペンキの丸と矢印：岩場の道のわきに、左右かわるがわる。先に置いた物と、道との段差の大きい所はよける */
export const hokenPaint: Extra = (c) => {
  const L = c.line('hoken'), out: RouteBit[] = [];
  for (let k = 44, i = 0; k < L.s({ near: [35.782180, 137.809050] }); k += 11, i++) {
    const side = i % 2 ? 1 : -1, p = L.off(k, side * 1.2), m = L.at(k), f = i % 3 === 2 ? 1 : -1;
    if (trailDistAt(c.t, p.x, p.z) < 0.85 || Math.abs(heightBase(c.t, p.x, p.z) - heightBase(c.t, m.x, m.z)) > 1.5) continue;
    if ([...c.done, ...out].some((q) => Math.hypot(q.x - p.x, q.z - p.z) < (q.kind === 'iwatunnel' ? 3 : 1.7))) continue;
    out.push({ kind: 'paint', x: p.x, z: p.z, yaw: Math.atan2(m.dx * f - m.dz * side * 0.5, m.dz * f + m.dx * side * 0.5), len: 0.5, text: i % 3 === 1 ? '↑' : '○' });
  }
  return out;
};
