// テント場のテントの置き場所。描画（render/props.ts）とテスト（tests/placement.test.ts）で同じものを使う。
// テントはテント場の点のまわりの、道・小屋の建物・ヘリポート・水面を避けた、平らな所にだけ張る
import { heightBase, hutLocal, insideHut, waterNear, type HutBox, type Place, type Terrain } from './terrain.ts';
import { HELIPADS, TENT_SITES } from './hutsites.ts';
import { polyDist, siteDeckY } from './hutplace.ts';
import { hash2 } from './trees.ts';
import { bldsNear } from './buildings.ts';
import { onLogRow } from './routebits.ts';

type Ring = [number, number][];
const rings = new WeakMap<Terrain['meta'], Map<string, Ring[]>>();
/** テント場の輪郭（ゲームの座標）。輪郭のないテント場は空 */
export function tentAreas(t: Terrain, of: string | undefined): Ring[] {
  const def = of ? TENT_SITES[of]?.area : undefined;
  if (!def) return [];
  let m = rings.get(t.meta);
  if (!m) rings.set(t.meta, (m = new Map()));
  let r = m.get(of!);
  if (!r) m.set(of!, (r = def.map((L) => L.map(([la, lo]): [number, number] => [(lo - t.meta.lonW) * t.meta.mLon, (t.meta.latN - la) * t.meta.mLat]))));
  return r;
}
/** 点がテント場の中か（m は外側の余白） */
export function inTentSite(t: Terrain, p: Place, x: number, z: number, m = 0): boolean {
  const own = p.tentOf ? TENT_SITES[p.tentOf] : undefined;
  if (!own) return false;
  const A = tentAreas(t, p.tentOf);
  return A.length ? A.some((L) => polyDist(L, x, z) < m) : Math.hypot(x - p.x, z - p.z) < own.r + m;
}

/** 表にあるテント場（hutsites.ts の TENT_SITES）の点を、実物の位置へ動かす（terrain.ts の buildTerrain から） */
export function placeTentSites(t: Terrain) {
  for (const p of t.places) {
    const site = p.kind === 'tentsite' && p.tentOf ? TENT_SITES[p.tentOf] : undefined;
    if (!site) continue;
    p.x = (site.lon - t.meta.lonW) * t.meta.mLon;
    p.z = (t.meta.latN - site.lat) * t.meta.mLat;
    p.y = heightBase(t, p.x, p.z);
    // 細長いテント場は、端にいても「そば」と見る
    p.reach = Math.max(32, ...tentAreas(t, p.tentOf).flat().map(([x, z]) => Math.hypot(x - p.x, z - p.z) + 6));
  }
}

export interface TentSpot {
  x: number;
  z: number;
  /** 向き（ラジアン） */
  ang: number;
  /** 何番目の候補か（色や風よけの石の乱数に使う） */
  a: number;
}

/** その時刻に張ってあるテントの割合：昼は連泊の分だけ 15%、14 時から増えて 17 時に全部、朝 4 時半から減って 8 時に 15%（割合は推定） */
export function tentShare(clock: number): number {
  const low = 0.15, h = ((clock % 24) + 24) % 24;
  return h < 4.5 || h >= 17 ? 1 : h < 8 ? 1 - (1 - low) * ((h - 4.5) / 3.5) : h < 14 ? low : low + (1 - low) * ((h - 14) / 3);
}
/** 張る・たたむ順 0〜1（置き場所ごとに決まる）。割合より小さい所にテントがある */
export const tentTurn = (p: Place, a: number) => hash2(a, p.id.length, 31);

/** 入口の前の庭（正面の壁から 13 m） */
function inFront(hb: HutBox, x: number, z: number): boolean {
  const [u, v] = hutLocal(hb, x, z), [fu, fv] = hb.block?.front ?? [1, 0];
  return fu ? u * fu > 0 && u * fu < hb.hw + 13 && Math.abs(v) < hb.hd + 1 : v * fv > 0 && v * fv < hb.hd + 13 && Math.abs(u) < hb.hw + 1;
}

/** テント場 p に張るテントの位置（混み具合 crowd は季節の値。0〜1） */
export function tentSpots(t: Terrain, p: Place, crowd: number): TentSpot[] {
  const out: TentSpot[] = [];
  if (p.kind !== 'tentsite') return out;
  const n = Math.round((/槍|涸沢|穂高|燕/.test(p.name) ? 40 : 18) * 0.6 * crowd);
  const own = p.tentOf ? TENT_SITES[p.tentOf] : undefined, R0 = own?.r || 34;
  // 輪郭のあるテント場は、輪郭を囲む四角の中から選ぶ
  const A = tentAreas(t, p.tentOf), ax = A.flat().map((q) => q[0]), az = A.flat().map((q) => q[1]), bx0 = Math.min(...ax), bz0 = Math.min(...az), bw = Math.max(...ax) - bx0, bd = Math.max(...az) - bz0;
  // 決めた区画が r の外まで並ぶテント場では、そこまで見る
  const R = Math.max(R0, ...ax.map((x, i) => Math.hypot(x - p.x, az[i] - p.z)), ...(own?.spots ?? []).map(([e, s]) => Math.hypot(e, s) + 4));
  const cell = (x: number, z: number) => Math.min(t.nz - 1, Math.max(0, Math.round(z / t.cell))) * t.nx + Math.min(t.nx - 1, Math.max(0, Math.round(x / t.cell)));
  const pads = t.helipads.filter((h) => !HELIPADS[h.hut]?.shared && Math.hypot(h.x - p.x, h.z - p.z) < R + h.clear + 10);
  const huts = t.huts.filter((hb) => Math.hypot(hb.x - p.x, hb.z - p.z) < R + hb.hd + hb.hw + 12);
  // 登山道の点（5 m おき）。格子の距離は粗いので、近くの道は点から測る
  const path = t.trails.flatMap((tr) => tr.pts.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < R + 8));
  // 小屋の前庭（表にない小屋では、テント場の点が小屋の点と同じ）
  const yard = own ? [] : huts.filter((hb) => !hb.annex || hb.block?.def?.main || hb.block?.def?.board);
  for (let a = 0; a < n * (A.length ? 9 : 4) && out.length < n; a++) {
    const ang = hash2(a, p.id.length, 21) * Math.PI * 2, rr = 6 + (R0 - 6) * Math.sqrt(hash2(a, 3, 22));
    const first = p.tentOf ? TENT_SITES[p.tentOf]?.spots?.[a] : undefined;
    const x = !first && A.length ? bx0 + bw * hash2(a, 7, 26) : p.x + (first ? first[0] : Math.cos(ang) * rr), z = !first && A.length ? bz0 + bd * hash2(a, 9, 27) : p.z + (first ? first[1] : Math.sin(ang) * rr);
    if (!first && A.length && !A.some((L) => polyDist(L, x, z) < -0.6)) continue;
    // テントどうしは、出入りできるだけ空ける
    if (A.length && out.some((q) => Math.hypot(q.x - x, q.z - z) < 3.6)) continue;
    if (yard.some((hb) => inFront(hb, x, z))) continue;
    const i = cell(x, z);
    if (t.trailDist[i] < 2 || path.some((q) => Math.hypot(q.x - x, q.z - z) < 3.6)) continue;
    if (waterNear(t, x, z) || onLogRow(t, x, z)) continue;
    const sl = Math.abs(heightBase(t, x + 1, z) - heightBase(t, x - 1, z)) + Math.abs(heightBase(t, x, z + 1) - heightBase(t, x, z - 1));
    // 位置を確かめたテント場は、斜面でも一張りずつ石を積んでならしてある
    if (sl > (p.tentOf && TENT_SITES[p.tentOf] ? 1.3 : 0.9)) continue;
    if (huts.some((hb) => insideHut(hb, x, z, hb.annex ? 2.5 : 11)) || bldsNear(t, x, z, 4).some((hb) => insideHut(hb, x, z, 2.5))) continue;
    if ([[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(([a, b]) => siteDeckY(t.sites, x + a, z + b) !== null)) continue;
    if (pads.some((h) => Math.hypot(h.x - x, h.z - z) < h.clear)) continue;
    out.push({ x, z, ang, a });
  }
  return out;
}
