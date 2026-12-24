// テント場のテントの置き場所。描画（render/props.ts）とテスト（tests/placement.test.ts）で同じものを使う。
// テントはテント場の点のまわりの、道・小屋の建物・ヘリポート・水面を避けた、平らな所にだけ張る
import { heightBase, insideHut, waterNear, type Place, type Terrain } from './terrain.ts';
import { TENT_SITES } from './hutsites.ts';
import { siteDeckY } from './hutplace.ts';
import { hash2 } from './trees.ts';
import { bldsNear } from './buildings.ts';
import { onLogRow } from './routebits.ts';

/** 表にあるテント場（hutsites.ts の TENT_SITES）の点を、実物の位置へ動かす（terrain.ts の buildTerrain から） */
export function placeTentSites(t: Terrain) {
  for (const p of t.places) {
    const site = p.kind === 'tentsite' && p.tentOf ? TENT_SITES[p.tentOf] : undefined;
    if (!site) continue;
    p.x = (site.lon - t.meta.lonW) * t.meta.mLon;
    p.z = (t.meta.latN - site.lat) * t.meta.mLat;
    p.y = heightBase(t, p.x, p.z);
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

/** テント場 p に張るテントの位置（混み具合 crowd は季節の値。0〜1） */
export function tentSpots(t: Terrain, p: Place, crowd: number): TentSpot[] {
  const out: TentSpot[] = [];
  if (p.kind !== 'tentsite') return out;
  const n = Math.round((/槍|涸沢|穂高|燕/.test(p.name) ? 40 : 18) * 0.6 * crowd);
  const own = p.tentOf ? TENT_SITES[p.tentOf] : undefined, R0 = own?.r || 34;
  // 決めた区画が r の外まで並ぶテント場では、そこまで見る
  const R = Math.max(R0, ...(own?.spots ?? []).map(([e, s]) => Math.hypot(e, s) + 4));
  const cell = (x: number, z: number) => Math.min(t.nz - 1, Math.max(0, Math.round(z / t.cell))) * t.nx + Math.min(t.nx - 1, Math.max(0, Math.round(x / t.cell)));
  const pads = t.helipads.filter((h) => Math.hypot(h.x - p.x, h.z - p.z) < R + h.clear + 10);
  const huts = t.huts.filter((hb) => Math.hypot(hb.x - p.x, hb.z - p.z) < R + hb.hd + hb.hw + 12);
  // 登山道の点（5 m おき）。格子の距離は粗いので、近くの道は点から測る
  const path = t.trails.flatMap((tr) => tr.pts.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < R + 8));
  for (let a = 0; a < n * 4 && out.length < n; a++) {
    const ang = hash2(a, p.id.length, 21) * Math.PI * 2, rr = 6 + (R0 - 6) * Math.sqrt(hash2(a, 3, 22));
    const first = p.tentOf ? TENT_SITES[p.tentOf]?.spots?.[a] : undefined;
    const x = p.x + (first ? first[0] : Math.cos(ang) * rr), z = p.z + (first ? first[1] : Math.sin(ang) * rr);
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
