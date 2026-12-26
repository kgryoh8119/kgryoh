// 八ヶ岳の小屋の形（棟と色の表は regions/akadake/huts.ts）。空中写真と記録の写真を見て作った（写真は使わない。看板の字の形は写さない）。窓と戸の割り付け、軒の高さは推定
// 座標は「正面から見た図」：u は右、v は手前（render/routehuts.ts の Carpenter）
import * as THREE from 'three';
import type { FujiLook } from '../sim/fujihuts.ts';
import { C, P0 } from './hutcolor.ts';
import { dormers, porch } from './kisohuts.ts';
import type { Carpenter, Rect } from './routehuts.ts';

type Side = 'F' | 'B' | 'L' | 'R';
type Draw = (K: Carpenter, k: FujiLook) => ReturnType<Carpenter['sign']> | void;
const mul = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
const SNOW = C(232, 236, 244), COBBLE = C(146, 138, 130), PLANK = C(156, 128, 92), WOOD = C(140, 110, 76), PIPE = C(176, 181, 184);
const boxOf = (K: Carpenter): Rect => ({ u0: -K.hu, u1: K.hu, v0: -K.hv, v1: K.hv });
const SIDES: Side[] = ['F', 'B', 'L', 'R'];

/** 赤岳鉱泉：黄土色の縦板の壁、黒っぽい三角屋根に出窓が並ぶ 2 階建て。前は板のテラスと机。terrace のない棟は、壁と窓だけ */
const kosen: Draw = (K, k) => {
  const { hu, hv, F } = K, r = boxOf(K), E = k.eave!, p = k.pitch!, wall = P0(k.w), roof = P0(k.r), fr = P0(k.t), top = K.winter ? SNOW : roof;
  K.stone(r, F, 0.12, COBBLE);
  K.mass(r, F, E, { mat: 'vboard', col: wall, corner: mul(wall, 0.7), k: 0.88 }, { col: top, edge: mul(roof, 0.8), pitch: p, along: 'u', ov: 0.7, th: 0.14, seam: 0.45 });
  const n = Math.max(2, Math.round(hu / 1.35));
  for (const f of ['F', 'B'] as Side[]) { K.wins(r, f, F + 1.5, n, 1.35, 0.95, fr); if (E > 4) K.wins(r, f, F + 4.05, n, 1.2, 0.9, fr); }
  for (const f of ['L', 'R'] as Side[]) { K.wins(r, f, F + 1.5, 2, 1.3, 0.9, fr); K.wins(r, f, F + E + 0.4, 1, 1.3, 0.9, fr); }
  if (E > 4) for (const s of [1, -1]) dormers(K, E, p, Math.max(2, Math.round(hu / 2.4)), s, K.winter ? mul(wall, 1.05) : mul(wall, 0.95), 1.25);
  K.flue(hu * 0.4, -hv * 0.3, F + E + 1, F + E + hv * p + 1.3);
  if (!k.terrace) return;
  // 板のテラス：低い柵と、机・長いす
  K.deck({ u0: -hu * 0.86, u1: hu * 0.86, v0: hv + 0.05, v1: hv + k.terrace }, F - 0.05, { rail: ['L', 'R'], col: PLANK, post: WOOD });
  if (!K.winter) for (let i = 0; i < 5; i++) { const u = -hu * 0.7 + (hu * 1.4 * i) / 4; if (Math.abs(u) > 2) K.table(u, hv + k.terrace * 0.62, 0, WOOD, 1.7, F - 0.05); }
  return porch(K, 0, 3.4, 2.7, mul(wall, 0.92), K.winter ? SNOW : roof);
};

/** 行者小屋：赤い金属の屋根に出窓、黒い板の壁。前の石の庭に机 */
const gyoja: Draw = (K, k) => {
  const { hu, hv, F } = K, r = boxOf(K), E = k.eave!, p = k.pitch!, wall = P0(k.w), red = P0(k.r), fr = P0(k.t);
  K.stone(r, F, 0.12, COBBLE);
  K.mass(r, F, E, { mat: 'board', col: wall, corner: mul(wall, 0.8), k: 0.88 }, { col: K.winter ? SNOW : red, edge: mul(red, 0.75), pitch: p, along: 'u', ov: 0.65, th: 0.14, seam: 0.42 });
  const n = Math.max(2, Math.round(hu / 1.5));
  for (const f of ['F', 'B'] as Side[]) { K.wins(r, f, F + 1.45, n, 1.4, 0.95, fr); if (E > 4) K.wins(r, f, F + 3.95, n, 1.2, 0.85, fr); }
  for (const f of ['L', 'R'] as Side[]) { K.wins(r, f, F + 1.45, 2, 1.3, 0.9, fr); K.wins(r, f, F + E + 0.35, 1, 1.2, 0.8, fr); }
  dormers(K, E, p, Math.max(2, Math.round(hu / 2.2)), 1, K.winter ? mul(wall, 1.3) : mul(red, 0.86), 1.2);
  if (!k.porch) return;
  if (!K.winter) for (const [u, v] of [[-5.5, 3.2], [-1.9, 4.4], [3.4, 3.4], [6.6, 5]]) if (K.td(u, hv + v) > 1.3) K.table(u, hv + v, 0, WOOD, 1.7);
  return porch(K, -hu * 0.3, 3, 2.55, mul(wall, 1.1), K.winter ? SNOW : red);
};

/** 赤岳天望荘：黒茶の 2 階建て。青い枠の窓が 2 段に並び、屋根はゆるい。風に耐える太い控えの柱と、前に風車の柱（羽根は作らない） */
const tenbo: Draw = (K, k) => {
  const { hu, hv, F } = K, r = boxOf(K), E = k.eave!, p = k.pitch!, wall = P0(k.w), roof = P0(k.r), blue = P0(k.t);
  K.stone(r, F, 0.2, COBBLE);
  K.mass(r, F, E, { mat: 'vboard', col: wall, corner: mul(wall, 0.75), k: 0.9 }, { col: K.winter ? SNOW : roof, edge: mul(roof, 0.75), pitch: p, along: 'u', ov: 0.35, th: 0.14, seam: 0.45 });
  const n = Math.max(3, Math.round(hu / 1.25));
  for (const f of ['F', 'B'] as Side[]) { K.wins(r, f, F + 1.5, n, 1.25, 0.95, blue); if (E > 4) K.wins(r, f, F + 4, n, 1.25, 0.95, blue); }
  for (const f of ['L', 'R'] as Side[]) { K.wins(r, f, F + 1.5, 2, 1.2, 0.9, blue); if (E > 4) K.wins(r, f, F + 4, 2, 1.2, 0.9, blue); }
  // 1 階と 2 階の間の、細い板の帯
  for (const f of SIDES) { const [a, b] = f === 'F' || f === 'B' ? [-hu, hu] : [-hv, hv]; if (E > 4) K.quad(r, f, a, b, F + 2.65, F + 2.8, 0.035, mul(wall, 0.7)); }
  K.flue(-hu * 0.5, 0, F + E + 0.4, F + E + hv * p + 1.1);
  if (!k.porch) return;
  return porch(K, hu * 0.35, 3, 2.55, mul(wall, 1.05), K.winter ? SNOW : roof);
};

/** 赤岳頂上山荘：えんじ色の壁と赤い屋根。谷側は、石を積んだ高い土台。屋根の両端を太い針金で押さえる */
const itadaki: Draw = (K, k) => {
  const { hu, hv, F } = K, r = boxOf(K), E = k.eave!, p = k.pitch!, wall = P0(k.w), red = P0(k.r), fr = P0(k.t);
  K.stone(r, F, 0.35, COBBLE);
  K.mass(r, F, E, { mat: 'tin', col: wall, corner: mul(wall, 0.8), k: 0.92 }, { col: K.winter ? SNOW : red, edge: mul(red, 0.75), pitch: p, along: 'u', ov: 0.3, th: 0.13, seam: 0.42 });
  const n = Math.max(3, Math.round(hu / 1.35));
  for (const f of ['F', 'B'] as Side[]) K.wins(r, f, F + 1.5, n, 1.2, 0.85, fr);
  for (const f of ['L', 'R'] as Side[]) { K.wins(r, f, F + 1.5, 2, 1.1, 0.8, fr); K.wins(r, f, F + E + 0.3, 1, 1.1, 0.7, fr); }
  for (const s of [-1, 1]) for (const u of [-hu * 0.6, 0, hu * 0.6]) { const v = s * (hv + 1.1), g = K.g(u, v); if (K.td(u, v) > 1.1 && F - g < 1.5) K.bar([u, F + E + 0.02, s * (hv + 0.3)], [u, g, v], 0.025, 0.025, PIPE); }
  if (!k.porch) return;
  return porch(K, 0, 2.8, 2.5, mul(wall, 0.95), K.winter ? SNOW : red);
};

export const AKA_FORMS = { kosen, gyoja, tenbo, itadaki };
