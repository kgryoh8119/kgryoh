// 残雪の道：6 月〜7 月中旬の槍沢と涸沢の雪渓は、小屋の人が幅約 0.6 m に切った道が付き、赤い布の竹ざおが 20〜30 m おきに立つ。
// 合戦尾根は、4 月下旬〜5 月に赤い布の竹ざお。始まりと終わりの日、さおの高さは推定
import { clamp } from './noise.ts';
import { fromLonLat, trailDistAt, type Terrain } from './terrain.ts';
import { inTentSite } from './tents.ts';
import { dayOfYear } from './season.ts';
import { snowOn } from './snowdate.ts';

/** 範囲（緯度・経度の四角）と、赤い布の竹ざお・切った道のある日（1 年の何日目か） */
const AREAS = [
  /* 槍沢 */ { box: [36.324, 137.650, 36.343, 137.690], pole: [115, 200], cut: [152, 200] },
  /* 涸沢 */ { box: [36.291, 137.651, 36.306, 137.675], pole: [115, 200], cut: [152, 200] },
  /* 合戦尾根 */ { box: [36.387, 137.710, 36.405, 137.740], pole: [115, 151], cut: null },
] as const;
/** 竹ざおの間（m） */
export const POLE_GAP = 25;
/** 切った道の幅の半分（m） */
export const CUT_HALF = 0.3;

export interface SnowPath { cut: boolean; pole: boolean }
const NONE: SnowPath = { cut: false, pole: false };
const memo = new WeakMap<Terrain, { day: number; on: { x0: number; z0: number; x1: number; z1: number; v: SnowPath }[] }>();

/** (x, z) の登山道が雪の上のとき、切った道と竹ざおがあるか */
export function snowPathAt(t: Terrain, x: number, z: number): SnowPath {
  if (t.region.id !== 'alps') return NONE;
  const day = dayOfYear(t.season.month, t.season.day);
  let m = memo.get(t);
  if (!m || m.day !== day) {
    const within = (r: readonly number[] | null) => !!r && day >= r[0] && day <= r[1];
    m = { day, on: AREAS.filter((a) => within(a.pole)).map((a) => {
      const [px, pz] = fromLonLat(t, a.box[1], a.box[0]), [qx, qz] = fromLonLat(t, a.box[3], a.box[2]);
      return { x0: Math.min(px, qx), x1: Math.max(px, qx), z0: Math.min(pz, qz), z1: Math.max(pz, qz), v: { cut: within(a.cut), pole: true } };
    }) };
    memo.set(t, m);
  }
  if (!m.on.length) return NONE;
  const i = clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1);
  if (t.snow[i] <= 0.25) return NONE;
  for (const a of m.on) if (x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1) return a.v;
  return NONE;
}

/**
 * 埋まる深さの上限がわかっている所：千畳敷の広場は風で飛ばされ、3 月でも看板は下から 4 割ほどしか埋まらない（2016 年 3 月の記録）。
 * 神社も同じ広場なので、同じ深さとした（推定）
 */
const BURY: { region: string; at: [number, number]; r: number; max: number; drift?: number; lo?: number }[] = [
  { region: 'kisokoma', at: [35.77765, 137.81325], r: 62, max: 1 },
  // 稜線：風で飛ばされた雪が、建物のまわりに吹きだまる。3 月は宝剣山荘と天狗荘の大部分が雪の中、木曽駒ヶ岳の山頂の神社は鳥居の上だけが出る（記録の写真）。深さは建物の高さからの推定
  { region: 'kisokoma', at: [35.78315, 137.80895], r: 30, max: 0, drift: 3.9, lo: 0.86 }, { region: 'kisokoma', at: [35.78383, 137.80867], r: 28, max: 0, drift: 3.9, lo: 0.86 },
  { region: 'kisokoma', at: [35.78785, 137.80657], r: 28, max: 0, drift: 2 }, { region: 'kisokoma', at: [35.78960, 137.80286], r: 28, max: 0, drift: 2.4 },
  { region: 'kisokoma', at: [35.78962, 137.80442], r: 13, max: 1.5, drift: 0.8 }, { region: 'kisokoma', at: [35.78950, 137.80466], r: 11, max: 1, drift: 0.7 },
];
const capAt = (t: Terrain, x: number, z: number) => BURY.find((q) => { if (q.region !== t.region.id) return false; const [a, b] = fromLonLat(t, q.at[1], q.at[0]); return Math.hypot(a - x, b - z) < q.r; });
/** 千畳敷の積雪（m）に合わせた、その日の埋まり方。春は、小屋が開く前に掘り出される */
const lying = (t: Terrain) => (t.season.id === 'winter' ? 1 : t.season.id === 'spring' ? 0.3 : 0) && snowOn(t.region.id, t.doy ?? dayOfYear(t.season.month, t.season.day))(3.9, 2612) * (t.season.id === 'spring' ? 0.3 : 1);
/** 建物が雪に埋まる深さ（m）。わかっている所だけ */
export function bury(t: Terrain, x: number, z: number): number {
  const q = capAt(t, x, z);
  if (!q || t.season.id !== 'winter' && t.season.id !== 'spring') return 0;
  // 12 月末は 3 割、3 月は 4 割
  const d = snowOn(t.region.id, t.doy ?? dayOfYear(t.season.month, t.season.day))(3.9, 2612);
  return clamp(d, 0, q.max * (0.72 + 0.28 * smooth(1.6, 2.8, d)));
}
/** 建物のまわりに吹きだまる雪のある所（中心と半径） */
export const drifts = (t: Terrain) => (lying(t) > 0.2 ? BURY.filter((q) => q.drift && q.region === t.region.id).map((q) => { const [x, z] = fromLonLat(t, q.at[1], q.at[0]); return { x, z, r: q.r }; }) : []);
/** 吹きだまりの、地面からの高さ（m）。西の風なので、風上の西は低く、風下の東へ長くのびる。道とテント場は、踏まれて残らない */
export function driftAt(t: Terrain, x: number, z: number): number {
  const q = capAt(t, x, z), d = q?.drift ? Math.min(lying(t), q.drift) : 0;
  if (d < 0.05) return 0;
  let k = 0;
  const lo = q?.lo ?? 0.62;
  for (const h of [...t.huts, ...t.blds]) {
    if (h.hw * h.hd < 8 || Math.abs(h.x - x) > 34 || Math.abs(h.z - z) > 34) continue;
    const c = Math.cos(h.rot), n = Math.sin(h.rot), dx = x - h.x, dz = z - h.z, u = Math.max(0, Math.abs(dx * c - dz * n) - h.hw), v = Math.max(0, Math.abs(dx * n + dz * c) - h.hd), r = Math.hypot(u, v);
    // 風下（東）は 13 m、風上（西）は 5 m で消える。屋根の雪が落ちる軒下がいちばん高い
    const lee = smooth(-6, 6, dx), reach = 5 + 8 * lee;
    k = Math.max(k, (lo + (1 - lo) * lee) * (1 - smooth(0.6, reach, r)));
  }
  if (!k) return 0;
  k *= smooth(1.4, lo > 0.7 ? 3.2 : 4.6, trailDistAt(t, x, z)) * (0.86 + 0.2 * t.noiseA(x / 6, z / 6));
  if (k > 0.02 && t.places.some((p) => p.kind === 'tentsite' && Math.abs(p.x - x) < 40 && Math.abs(p.z - z) < 40 && inTentSite(t, p, x, z, 3))) return 0;
  return Math.max(0, d * k);
}
const smooth = (a: number, b: number, x: number) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
/** 道ばたの物（ベンチ・道標・柵）が、積もった雪に埋まる深さ（m）。小屋のまわりは雪かきされているので浅い */
export function snowSink(t: Terrain, x: number, z: number): number {
  const cap = capAt(t, x, z);
  if (cap?.max) return bury(t, x, z);
  if (cap) return driftAt(t, x, z);
  const fx = clamp(x / t.cell, 0, t.nx - 1.001), fz = clamp(z / t.cell, 0, t.nz - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * t.nx + i, s = t.snow;
  const d = (s[k] * (1 - u) + s[k + 1] * u) * (1 - v) + (s[k + t.nx] * (1 - u) + s[k + t.nx + 1] * u) * v - 0.12;
  if (d <= 0.05) return 0;
  return t.huts.some((h) => Math.hypot(h.x - x, h.z - z) < 24) ? Math.min(d, 0.2) : d;
}
