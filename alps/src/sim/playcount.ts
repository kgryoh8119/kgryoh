// 遊ばれ方の計測（改善指示書 19-7）：撤退した所・救助された所・途中でやめた所の 1 件を、山行の状態から作り、場所ごとに数える
//   残すのは、ゲームの中の場所・山域とコース・季節・年と月・版だけ。名前・主人公・時刻・端末のこと・道のりは入れない
import type { GameState } from './state.ts';
import type { Terrain } from './terrain.ts';

export type PlayKind = 'retreat' | 'rescued' | 'quit';
export interface PlayRec {
  k: PlayKind;
  /** 山域と、コースの番号（自分で決めた道は custom） */
  region: string; course: string;
  /** ゲームの中の場所：100 m の升目に丸めた x・z と、10 m に丸めた標高 */
  x: number; z: number; h: number;
  /** いちばん近い地名と、そこまでの距離（100 m に丸める） */
  place: string; d: number;
  season: string;
  /** 数えた年と月（日と時刻は残さない） */
  ym: string;
  /** ゲームの版 */
  v: string;
}

const r100 = (n: number) => Math.round(n / 100) * 100;
export function placeNear(t: Terrain, x: number, z: number): { name: string; d: number } | null {
  let best: { name: string; d: number } | null = null;
  for (const q of t.places) { const d = Math.hypot(q.x - x, q.z - z); if (!best || d < best.d) best = { name: q.name, d }; }
  return best;
}
/** 撤退した所：届かなかった山頂に、いちばん近づいた所。山頂が分からなければ、いちばん高い所 */
export function turnedAt(s: GameState): [x: number, z: number, y: number] {
  const p = s.player, miss = s.targets.find((n) => !s.stats.summits.includes(n)), top = miss && s.terrain.places.find((q) => q.name === miss);
  let best: [number, number, number] = [p.x, p.z, p.y], w = Infinity;
  for (const [x, z, y] of [...s.trip.pts, [p.x, p.z, p.y]]) { const k = top ? Math.hypot(x - top.x, z - top.z) : -y; if (k < w) { w = k; best = [x, z, y]; } }
  return best;
}
export function playRec(s: GameState, k: PlayKind, course: string, ym: string, v: string): PlayRec {
  const [x, z, y] = k === 'retreat' ? turnedAt(s) : [s.player.x, s.player.z, s.player.y], n = placeNear(s.terrain, x, z);
  return { k, region: s.terrain.region.id, course, x: r100(x), z: r100(z), h: Math.round(y / 10) * 10, place: n?.name ?? '', d: r100(n?.d ?? 0), season: s.season.id, ym, v };
}
/** 山行の終わり方から、数える種類を決める。完登・目標のない山歩きは数えない（null） */
export function endKind(s: GameState): PlayKind | null {
  const m = s.player.mode;
  if (m === 'rescued' || m === 'dead') return 'rescued';
  return m === 'goal' && s.targets.some((n) => !s.stats.summits.includes(n)) ? 'retreat' : null;
}

export interface Tally { k: PlayKind; region: string; place: string; n: number; h: number }
/** 種類・山域・地名ごとの回数。多い順 */
export function tally(recs: readonly PlayRec[]): Tally[] {
  const m = new Map<string, Tally>();
  for (const r of recs) {
    const id = `${r.k}/${r.region}/${r.place}`, q = m.get(id);
    if (q) q.n++; else m.set(id, { k: r.k, region: r.region, place: r.place, n: 1, h: r.h });
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}
