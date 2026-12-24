// ご来光：朝、外にいて、太陽が見え始めた瞬間（山の陰がとれた瞬間）。山頂のほか、東が開けた小屋の前と稜線でも
import { litAt, SUN_OFF } from './shade.ts';
import { exposureAt } from './terrain.ts';
import type { GameState } from './state.ts';

export type DawnAt = 'top' | 'hut' | 'ridge';
/** これより高くなってから日が当たる所（谷など）は、ご来光にしない（度） */
const LOW = 3;

/** ご来光を見た所（なければ null）。peak は立っている山頂 */
export function dawnAt(s: GameState, peak: string | null): { name: string; at: DawnAt } | null {
  const st = s as GameState & { dawnLit?: number }, e = s.sun.elev, was = st.dawnLit;
  if (s.stats.sunrise || s.inside || s.clock > 9 || s.clock < 3 || e < SUN_OFF - 0.6 || e > LOW + 1) { st.dawnLit = undefined; return null; }
  const p = s.player, lit = litAt(s.terrain, p, s.sun);
  st.dawnLit = lit;
  // 見え始めた瞬間。山頂には、少し遅れて着いても間に合う
  if (lit < 0.5 || e > LOW || s.weather.now.cloud > 0.8 || s.weather.now.fog > 0.006) return null;
  const now = was !== undefined && was < 0.5;
  if (peak) return now || e < 1.2 ? { name: peak, at: 'top' } : null;
  if (!now) return null;
  const hut = s.terrain.places.find((q) => (q.kind === 'hut' || q.kind === 'tentsite') && Math.hypot(q.x - p.x, q.z - p.z) < 60);
  if (hut) return { name: hut.name, at: 'hut' };
  return p.y > s.terrain.region.ridgeY && exposureAt(s.terrain, p.x, p.z) > 0.55 ? { name: '稜線', at: 'ridge' } : null;
}
