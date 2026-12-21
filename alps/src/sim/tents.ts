// テント場のテントの置き場所。描画（render/props.ts）とテスト（tests/placement.test.ts）で同じものを使う。
// テントはテント場の点のまわりの、道・小屋の建物・ヘリポート・水面を避けた、平らな所にだけ張る
import { heightBase, insideHut, waterNear, type Place, type Terrain } from './terrain.ts';
import { southAxis } from './features.ts';
import { hash2 } from './trees.ts';

/** ヘリポートの中心からこの距離の中にはテントを張らない（着陸の円と、ダウンウォッシュで物が飛ぶ範囲） */
export const HELI_TENT_CLEAR = 18;

/**
 * 小屋とは別の位置にあるテント場（小屋の点からずらすもの）。along は本館の中心から長い向きに沿って南へ何 m か、r は張る範囲の半径。
 * 槍ヶ岳山荘：テント場は「小屋南 50 m の隣接地」、39 張（槍ヶ岳山荘 公式）。本館の南の端から 50 m ほど（推定）。
 * 位置の根拠が増えたら、ここを緯度・経度と多角形の表に置き換える（指示書 18-9・18-10）
 */
export const TENT_SITES: Record<string, { along: number; r: number }> = {
  槍ヶ岳山荘: { along: 62, r: 22 },
};

/** 表にあるテント場の点を、小屋の建物が決まったあとで実物の側へ動かす（terrain.ts の buildTerrain から） */
export function placeTentSites(t: Terrain) {
  for (const p of t.places) {
    if (p.kind !== 'tentsite' || !p.tentOf) continue;
    const site = TENT_SITES[p.tentOf];
    const owner = t.places.find((q) => q.name === p.tentOf && q.kind === 'hut');
    const box = owner && t.huts.find((h) => h.placeId === owner.id && !h.annex);
    if (!site || !box) continue;
    const [dx, dz] = southAxis(box);
    p.x = box.x + dx * site.along;
    p.z = box.z + dz * site.along;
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
  const R = (p.tentOf && TENT_SITES[p.tentOf]?.r) || 34;
  const cell = (x: number, z: number) => Math.min(t.nz - 1, Math.max(0, Math.round(z / t.cell))) * t.nx + Math.min(t.nx - 1, Math.max(0, Math.round(x / t.cell)));
  const pads = t.helipads.filter((h) => Math.hypot(h.x - p.x, h.z - p.z) < R + HELI_TENT_CLEAR + 10);
  const huts = t.huts.filter((hb) => Math.hypot(hb.x - p.x, hb.z - p.z) < R + hb.hd + hb.hw + 12);
  for (let a = 0; a < n * 4 && out.length < n; a++) {
    const ang = hash2(a, p.id.length, 21) * Math.PI * 2, rr = 6 + (R - 6) * Math.sqrt(hash2(a, 3, 22));
    const x = p.x + Math.cos(ang) * rr, z = p.z + Math.sin(ang) * rr;
    const i = cell(x, z);
    if (t.trailDist[i] < 2) continue;
    if (waterNear(t, x, z)) continue;
    const sl = Math.abs(heightBase(t, x + 1, z) - heightBase(t, x - 1, z)) + Math.abs(heightBase(t, x, z + 1) - heightBase(t, x, z - 1));
    if (sl > 0.9) continue;
    if (huts.some((hb) => insideHut(hb, x, z, hb.annex ? 2.5 : 11))) continue;
    if (pads.some((h) => Math.hypot(h.x - x, h.z - z) < HELI_TENT_CLEAR)) continue;
    out.push({ x, z, ang, a });
  }
  return out;
}
