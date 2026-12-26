// 練習の山の地点を地形に置く：practice.ts の表（緯度・経度）と、地図の注記の地名をまとめる
import type { RawPlace } from './data.ts';
import { NOT_FALL } from './falls.ts';
import { practiceOf } from './practice.ts';
import { S, headAtLatLon, heightBase, inField, nearestTrail, type Place, type PlaceKind, type Terrain } from './terrain.ts';

/** 地図の注記の種類のうち、そのまま地点にするもの（小屋・登山口は表にあるものだけ） */
const RAW: Record<string, PlaceKind> = {
  peak: 'peak', col: 'col', area: 'area', pond: 'pond', fall: 'fall', bridge: 'bridge', rock: 'rock', ridge: 'ridge', landmark: 'landmark', hut: 'landmark', shelter: 'landmark',
};
/** 地図の注記のうち、山の地点として出さないもの（トンネル・工場など） */
const SKIP = /トンネル|工場|病院|公民館|センター|団地|霊堂|高架橋|大橋|[一二三四五六七八九]合(.勺)?$/;

/** 地理院の地図では切れている道を足す（practice.ts の links） */
export const practiceLinks = (t: Terrain): [number, number][][] =>
  (practiceOf(t.region.id)?.links ?? []).map((l) => l.pts.map(([lat, lon]) => [(lon - t.meta.lonW) * t.meta.mLon, (t.meta.latN - lat) * t.meta.mLat]));

/** 山頂の広場：森を草地にする */
function clear(t: Terrain, x: number, z: number, r: number) {
  const c = t.cell;
  for (let iz = Math.ceil((z - r) / c); iz <= (z + r) / c; iz++) for (let ix = Math.ceil((x - r) / c); ix <= (x + r) / c; ix++) {
    if (ix < 0 || iz < 0 || ix >= t.nx || iz >= t.nz || Math.hypot(ix * c - x, iz * c - z) > r) continue;
    const i = iz * t.nx + ix;
    if (t.ground[i] === S.FOREST) t.ground[i] = S.MEADOW;
  }
}

export function addPracticePlaces(t: Terrain, raw: RawPlace[]) {
  const def = practiceOf(t.region.id);
  const xz = (q: { lat: number; lon: number }): [number, number] => [(q.lon - t.meta.lonW) * t.meta.mLon, (t.meta.latN - q.lat) * t.meta.mLat];
  const add = (name: string, kind: PlaceKind, x: number, z: number, kana = ''): Place => {
    const n = t.places.filter((p) => p.name === name).length;
    const p: Place = { id: n ? `${name}#${n}` : name, name, kind, kana, x, z, y: heightBase(t, x, z) };
    t.places.push(p);
    return p;
  };
  const onTrail = (x: number, z: number, r: number): [number, number] => {
    const hit = nearestTrail(t, x, z);
    return hit.dist < r ? [hit.pt.x, hit.pt.z] : [x, z];
  };
  if (def) {
    for (const q of def.peaks) {
      // 地図で読んだ点から、すぐまわり（40 m）のいちばん高い所へ
      const [x0, z0] = xz(q);
      let x = x0, z = z0, best = heightBase(t, x0, z0);
      if (!q.fine) for (let dz = -40; dz <= 40; dz += 5) for (let dx = -40; dx <= 40; dx += 5) {
        if (dx * dx + dz * dz > 1600) continue;
        const y = heightBase(t, x0 + dx, z0 + dz);
        if (y > best) { best = y; x = x0 + dx; z = z0 + dz; }
      }
      add(q.name, 'peak', x, z, q.kana).alt = q.alt;
      if (q.open) clear(t, x, z, q.open);
    }
    for (const q of def.huts) {
      const p = add(q.name, q.kind ?? 'hut', ...onTrail(...xz(q), 60));
      if (p.kind === 'hut') p.hut = q;
    }
    for (const q of def.heads) {
      const at = headAtLatLon(t, q.lat, q.lon);
      const [x, z] = at ? [at.x, at.z] : xz(q);
      add(q.name, 'trailhead', x, z).headNote = q.note;
    }
    for (const q of def.points) add(q.name, q.kind, ...onTrail(...xz(q), 60));
    for (const q of def.huts) {
      if (!q.tent) continue;
      const h = t.places.find((p) => p.name === q.name)!;
      add(q.tent.where ?? `${q.name}テント場`, 'tentsite', h.x, h.z).tentOf = q.name;
    }
  }
  // 地図の注記：表にある地点（同じ名前・別名、同じ山の頂）は重ねない
  const mine = new Set([...(def?.peaks ?? []), ...(def?.huts ?? []), ...(def?.points ?? []), ...(def?.heads ?? [])].flatMap((q) => [q.name, 'map' in q && q.map ? q.map : q.name]));
  const own = t.places.slice();
  for (const r of raw) {
    const kind = /(峠|乗越)$/.test(r.name) ? 'col' : (r.kind === 'fall' && NOT_FALL.has(r.name) ? 'landmark' : RAW[r.kind]);
    if (!kind || mine.has(r.name) || SKIP.test(r.name)) continue;
    if (!inField(t, r.x, r.z)) continue;
    if (own.some((p) => p.kind === kind && Math.hypot(p.x - r.x, p.z - r.z) < (kind === 'peak' ? 150 : 40))) continue;
    if (t.places.some((p) => p.name === r.name && p.kind === kind && Math.hypot(p.x - r.x, p.z - r.z) < 400)) continue;
    add(r.name, kind, r.x, r.z, r.kana);
  }
  // 山頂に立てる場所（登山道の上）
  for (const p of t.places) {
    if (p.kind !== 'peak') continue;
    const hit = nearestTrail(t, p.x, p.z);
    if (hit.dist < 80) p.top = { x: hit.pt.x, z: hit.pt.z, y: hit.pt.y };
  }
}
