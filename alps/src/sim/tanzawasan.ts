// 丹沢山と、塔ノ岳から丹沢山への稜線：みやま山荘とトイレ、頂上の石碑・石仏・机、道ばたの杭とロープ・鹿柵・ベンチ・標識。
// 棟の位置・大きさ・向きは国土地理院の建物の外形と空中写真、形と色、道の設備の並ぶ順は山行記録の写真と、その撮影場所（±10〜20 m）から。写真は使わない。
// 推定：軒と棟の高さ、窓の数、水場とボンベの細かい位置、頂上の物の ±3 m の位置、柵・杭・ベンチの始まりと終わりと、道のどちら側か
import { at, lane, type LL, type P } from './fujiroad.ts';
import { bldsNear } from './buildings.ts';
import { insideHut, trailDistAt, type Terrain } from './terrain.ts';
import type { HutSite } from './hutsites.ts';
import type { RouteBit, RouteBitKind } from './routebits.ts';

/** 泊まる小屋（名前は地点の名前） */
export const TANZAWA_SITES: Record<string, HutSite> = {
  みやま山荘: {
    lat: 35.474499, lon: 139.163106, kind: 'board', wall: [78, 56, 42], trim: [52, 40, 32], roof: [96, 122, 104], style: 'takao',
    blocks: [{ e: 0, s: 0, L: 13.8, W: 7.7, az: 48, fl: 2, h: 5, front: 318, main: true, board: true, part: 'main', fj: { form: 'miyama', m: 'board', w: [94, 68, 52], r: [96, 122, 104], t: [52, 40, 32], eave: 5, pitch: 0.42, two: true } }],
  },
};
/** 泊まれない建物 */
export const TANZAWA_BLDS: Record<string, HutSite> = {
  'tz:wc': { lat: 35.474394, lon: 139.162981, kind: 'board', wall: [52, 78, 62], trim: [40, 56, 46], roof: [46, 72, 58], style: 'takao', blocks: [{ e: 0, s: 0, L: 7, W: 3, az: 48, fl: 1, h: 2.6, front: 318, main: true, part: 'main', fj: { form: 'barrel', m: 'tin', w: [52, 78, 62], r: [46, 72, 58], t: [40, 56, 46], eave: 1.5, pitch: 0, wc: true } }] },
};

/** 塔ノ岳の北の下り口と、丹沢山の頂上のすぐ手前（1 本の道の線の両端） */
const TONO: LL = [35.4549, 139.16354], TAN: LL = [35.474, 139.163];
export function tanzawasanBits(t: Terrain): RouteBit[] {
  const out: RouteBit[] = [], L = lane(t, TONO, TAN, true);
  if (L.length < 2) return out;
  const xz = (q: LL) => ({ x: (q[1] - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - q[0]) * t.meta.mLat });
  const clear = (x: number, z: number, m: number) => !t.huts.some((h) => Math.hypot(h.x - x, h.z - z) < 60 && insideHut(h, x, z, m)) && !bldsNear(t, x, z, m + 2).some((h) => insideHut(h, x, z, m));
  const off = (p: P, o: number) => ({ x: p.x - p.dz * o, z: p.z + p.dx * o });
  const put = (kind: RouteBitKind, p: { x: number; z: number }, yaw: number, o: Partial<RouteBit> = {}) => { if (clear(p.x, p.z, 0.4)) out.push({ kind, x: p.x, z: p.z, yaw, len: 1, ...o }); };
  const near = (q: LL) => { const c = xz(q); return L.reduce((b, p) => (Math.hypot(p.x - c.x, p.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? p : b), L[0]).s; };
  /** 道のわきに、道を向けて（side 1 は丹沢山へ向かって右） */
  const beside = (kind: RouteBitKind, s: number, side: number, o: number, q: Partial<RouteBit> = {}) => { const p = at(L, s), c = off(p, side * o); if (trailDistAt(t, c.x, c.z) >= Math.min(o, 1.2)) put(kind, c, Math.atan2(p.dz * side, -p.dx * side), q); };
  const run = (kind: RouteBitKind, s0: number, s1: number, side: number, o: number, len: number, q: Partial<RouteBit> = {}, gap = 0.7) => {
    for (let s = s0; s + len <= s1; s += len) {
      const a = off(at(L, s), side * o), b = off(at(L, s + len), side * o), m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l < len * 0.4 || Math.min(trailDistAt(t, a.x, a.z), trailDistAt(t, b.x, b.z), trailDistAt(t, m.x, m.z)) < gap) continue;
      put(kind, m, Math.atan2((b.z - a.z) * side, -(b.x - a.x) * side), { len: l, ...q });
    }
  };
  // 日高：標柱
  const hd = near([35.4622, 139.16586]);
  beside('mark', hd, 1, 1.8, { text: '日高\n1461m' });
  // 竜ヶ馬場の手前の、ササ原のベンチ 3 台（間は推定）
  const rb = near([35.46752, 139.16521]);
  for (const s of [rb - 32, rb + 6, rb + 48]) beside('seat', s, 1, 2.3, { len: 1.8 });
  // 竜ヶ馬場：両わきの低い杭と白いロープ、東に黒い鹿柵と白い案内板
  for (const e of [1, -1]) run('rope', rb - 34, rb + 200, e, 1.15, 5, { look: 'wood' });
  run('kurosaku', rb + 30, rb + 170, 1, 7.5, 4, { look: 'net', h: 1.7 }, 5);
  beside('board', rb + 60, 1, 2.9, { text: '植生保護柵', look: 'white', len: 0.9, h: 0.6, up: 1.1 });
  // 頂上のまわり（頂上の点から東・南へ m）
  const c = xz([35.47431, 139.16275]), T = (dx: number, dz: number) => ({ x: c.x + dx, z: c.z + dz }), yaw = (az: number) => Math.atan2(Math.sin((az * Math.PI) / 180), -Math.cos((az * Math.PI) / 180));
  put('sekihi', T(-1.2, -6.8), yaw(150), { len: 0.95, h: 1.05, look: 'flower' });
  put('jizo', T(-3.4, -9.6), yaw(150), { len: 0.5, up: 1, h: 0.5 });
  for (const [x, z, a] of [[6.6, -3.6, 48], [9.2, 1.4, 48]] as const) {
    put('desk', T(x, z), yaw(a + 90), { len: 1.8 });
    for (const e of [-0.85, 0.85]) put('seat', T(x + Math.sin(((a + 90) * Math.PI) / 180) * e, z - Math.cos(((a + 90) * Math.PI) / 180) * e), yaw(a + 90), { len: 1.8 });
  }
  put('board', T(-6.4, 1.6), yaw(80), { text: '丹沢大山国定公園', look: 'wood', len: 1.6, h: 0.9, up: 1.35 });
  // 頂上のササのふちの、低い杭と白いロープ
  const R: [number, number][] = [[-9, 5.5], [-9.6, 0.5], [-8.6, -4.4], [-6.4, -9], [-3, -12]];
  for (let i = 1; i < R.length; i++) { const a = T(...R[i - 1]), b = T(...R[i]); if (trailDistAt(t, (a.x + b.x) / 2, (a.z + b.z) / 2) > 1.2) put('rope', { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, Math.atan2(-(b.z - a.z), b.x - a.x), { len: Math.hypot(b.x - a.x, b.z - a.z), look: 'wood' }); }
  return out;
}
