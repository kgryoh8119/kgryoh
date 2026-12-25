// 一ノ倉沢への道（土合口駅〜マチガ沢〜一ノ倉沢出合）：駅・山岳資料館・登山指導センター・避難小屋、休憩ポイント、マチガ沢と出合の広場、標識・ベンチ・石垣。
// 棟の位置・大きさ・向きは国土地理院の空中写真（建物の外形の図は、ここでは 15〜40 m ずれていて、森の中に箱があるので使わない）、形と色、道ばたの物の並ぶ順は山行記録の写真と、その撮影場所（±10〜20 m）から。写真は使わない。
// 推定：軒と棟の高さ、窓の数、広場のふち、ベンチと柵の数と向き、石垣の始まりと終わり、標識の板の大きさ
import { at, lane, type LL, type P } from './fujiroad.ts';
import { bldsNear } from './buildings.ts';
import { insideHut, trailDistAt, type Terrain } from './terrain.ts';
import type { HutSite, SiteBlock } from './hutsites.ts';
import type { FujiLook } from './fujihuts.ts';
import type { RouteBit, RouteBitKind } from './routebits.ts';

type Rgb = [number, number, number];
const one = (lat: number, lon: number, L: number, W: number, az: number, front: number, y: number | undefined, fj: FujiLook): HutSite => ({
  lat, lon, kind: 'board', wall: fj.w, trim: fj.t, roof: fj.r, style: 'takao',
  blocks: [{ e: 0, s: 0, L, W, az, fl: 1, h: fj.eave ?? 3, front, main: true, part: 'main', y, fj } as SiteBlock],
});
const CREAM: Rgb = [226, 214, 182], SLATE: Rgb = [58, 58, 62], GREY: Rgb = [156, 160, 164], CONC: Rgb = [168, 164, 156];
/** 泊まれない建物 */
export const TANIGAWA_BLDS: Record<string, HutSite> = {
  // 土合口駅：灰色の波板の大きな屋根
  'tn:eki': one(36.836402, 138.961881, 53, 15, 27, 297, 745.6, { form: 'eki', m: 'tin', w: GREY, r: [148, 152, 156], t: [96, 100, 104], eave: 8.2, pitch: 0.3 }),
  // 谷川岳山岳資料館：妻を道へ向けた 2 階建て。上は白、下は茶色の横板
  'tn:shiryo': one(36.836262, 138.961473, 11, 10, 30, 120, undefined, { form: 'shiryo', m: 'board', w: [230, 228, 218], r: [92, 70, 60], t: [104, 72, 52], eave: 5.4, pitch: 0.55, two: true }),
  // 谷川岳登山指導センター：クリーム色の壁と黒いスレートの平屋
  'tn:center': one(36.836941, 138.961395, 21, 10, 7, 97, 761.3, { form: 'center', m: 'plain', w: CREAM, r: SLATE, t: [84, 72, 62], eave: 3, pitch: 0.42 }),
  // 一ノ倉沢の避難小屋とトイレ：草の生えた平らなコンクリートの屋根
  'tn:hinan': one(36.847055, 138.943181, 21, 8, 92, 2, 870.9, { form: 'bunker', m: 'plain', w: CONC, r: [112, 140, 78], t: [120, 116, 108], eave: 3, pitch: 0 }),
};

const A: LL = [36.83623, 138.96208], B: LL = [36.84746, 138.94274];
export function ichinokuraBits(t: Terrain): RouteBit[] {
  const out: RouteBit[] = [], L = lane(t, A, B, true);
  if (L.length < 2) return out;
  const xz = (q: LL) => ({ x: (q[1] - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - q[0]) * t.meta.mLat });
  const near = (q: LL) => { const c = xz(q); return L.reduce((b, p) => (Math.hypot(p.x - c.x, p.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? p : b), L[0]).s; };
  const clear = (x: number, z: number, m: number) => !bldsNear(t, x, z, m + 2).some((h) => insideHut(h, x, z, m));
  const off = (p: P, o: number) => ({ x: p.x - p.dz * o, z: p.z + p.dx * o });
  const put = (kind: RouteBitKind, p: { x: number; z: number }, yaw: number, o: Partial<RouteBit> = {}) => { if (clear(p.x, p.z, 0.3)) out.push({ kind, x: p.x, z: p.z, yaw, len: 1, ...o }); };
  /** 道のわきに、道を向けて（side 1 は一ノ倉沢へ向かって右） */
  const beside = (kind: RouteBitKind, s: number, side: number, o: number, q: Partial<RouteBit> = {}, turn = 0) => { const p = at(L, s), c = off(p, side * o); put(kind, c, Math.atan2(p.dz * side, -p.dx * side) + turn, q); };
  const run = (kind: RouteBitKind, s0: number, s1: number, side: number, o: number, len: number, q: Partial<RouteBit> = {}, gap = 2) => {
    for (let s = s0; s + len <= s1; s += len) {
      const a = off(at(L, s), side * o), b = off(at(L, s + len), side * o), m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l < len * 0.4 || Math.min(trailDistAt(t, a.x, a.z), trailDistAt(t, b.x, b.z), trailDistAt(t, m.x, m.z)) < gap) continue;
      put(kind, m, Math.atan2((b.z - a.z) * side, -(b.x - a.x) * side), { len: l, ...q });
    }
  };
  // ---- 登山指導センターの前：赤い屋根の登山ポストと湧き水。先に、開いたままの黒い鉄の車止め
  const cs = near([36.836941, 138.961395]);
  beside('postbox', cs - 12.6, -1, 3.2, { look: 'red' });
  beside('spring', cs + 13.5, -1, 3.6);
  beside('kuruma', cs + 23, -1, 3.2, { len: 3.4, look: 'black' }, 1.35);
  beside('board', cs + 24, 1, 3, { text: '一般車両通行止\nこの先 一ノ倉沢', look: 'white', len: 1.1, h: 0.7, up: 1.4 });
  // ---- 休憩ポイント：背もたれのベンチと札。1 つ目には屋根つきの大きな案内図
  for (const [q, side, n] of [[[36.84181, 138.95608], -1, 1], [[36.84399, 138.95225], 1, 2], [[36.84676, 138.94891], 1, 3]] as const) {
    const s = near(q as LL);
    beside('benchi', s, side, 5.6, { len: 1.8, look: 'wood' });
    beside('board', s + 3.2, side, 4.4, { text: `休憩ポイント${n}`, look: 'brown', len: 0.9, h: 0.32, up: 1.15 });
    if (n === 1) beside('guide', s - 3.6, side, 5.6, { len: 3.4, text: '一ノ倉沢 案内図', band: '一ノ倉沢|土合口' });
  }
  // ---- 石垣：山側にとぎれとぎれに 5 か所
  const w0 = near([36.84399, 138.95225]);
  for (const [a, b] of [[60, 96], [138, 162], [214, 262], [318, 346], [402, 446]]) run('ishigaki', w0 + a, w0 + b, -1, 2.9, 4, { h: 1.15 });
  // ---- マチガ沢の手前の広場：長いベンチ、黒い案内板、広場のふちの白い杭とロープ
  const m = near([36.84122, 138.95335]);
  for (let i = 0; i < 4; i++) for (const o of [5.4, 9.6]) beside('seat', m - 13.5 + i * 8.4, 1, o, { len: 3 });
  beside('board', m + 18, 1, 5, { text: 'マチガ沢\n谷川岳東面の沢', look: 'black', len: 1.7, h: 1.05, up: 1.45 });
  run('rope', m - 20, m + 22, 1, 12.4, 4, { look: 'white' });
  // 巌剛新道の登山口：左に黒い木の標識
  const g = near([36.84082, 138.95280]);
  beside('board', g, -1, 3, { text: '巌剛新道登山口\n谷川岳山頂', look: 'black', len: 1.35, h: 0.6, up: 1.6 });
  beside('board', near([36.84076, 138.95272]) + 6, 1, 3, { text: 'マチガ沢出合\n標高 835m', look: 'brown', len: 1.1, h: 0.5, up: 1.5 });
  // マチガ沢：舗装が河原を横切る（橋はない）。上に高さ約 5 m の大岩
  const c = near([36.84076, 138.95221]);
  beside('boulder', c + 3, -1, 12, { len: 8.4 });
  for (const [s, side, o, l] of [[-7, 1, 4.4, 1.7], [-3, 1, 6.6, 2.4], [3, 1, 4.8, 1.4], [6, -1, 5, 1.9], [-8, -1, 5.4, 1.5], [1, 1, 9.5, 2.8], [8, 1, 7.6, 2]] as const) beside('boulder', c + s, side, o, { len: l });
  // ---- 一ノ倉沢出合：右の草地に長いベンチを 2 列、正面に木の柵と通行止めの標識、案内板
  const e = near([36.84719, 138.94317]);
  for (let i = 0; i < 4; i++) for (const o of [5.2, 8.6]) beside('seat', e - 12 + i * 7.6, 1, o, { len: 2.6 });
  beside('board', e + 21, 1, 4.6, { text: '一ノ倉沢\n標高 870m', look: 'brown', len: 1.5, h: 0.8, up: 1.4 });
  beside('board', e + 26, -1, 3.2, { text: '一ノ倉沢の岩場\n落石・雪崩に注意\n一般の人は立ち入らない', look: 'yellow', len: 1.4, h: 1, up: 1.4 });
  beside('board', e - 14, -1, 3.4, { text: '電気バスのりば', look: 'white', len: 0.62, h: 0.42, up: 1.9 });
  run('mokusaku', e + 24, e + 40, -1, 4.2, 2.6);
  // 沢の渡り：丸石を積んだ低い壁
  const k = near([36.84715, 138.94233]);
  for (const side of [1, -1]) run('ishigaki', k - 9, k + 9, side, 2.8, 3, { h: 0.5 }, 1.8);
  for (const [s, side, o, l] of [[-6, -1, 6.5, 2.2], [0, -1, 8, 3], [5, -1, 6, 1.7], [-3, 1, 6, 1.8], [3, 1, 8, 2.4], [9, -1, 10, 2.6], [-9, -1, 11, 2.1]] as const) beside('boulder', k + s, side, o, { len: l });
  return out;
}
