// 予習のまとめ（指示書 10-5）：計画したコースの、区間の時間・危ない所・水と小屋・途中で下りられる道を、1 枚にまとめる中身。
// 描くのは ui/plansheet.ts。小屋は、その日に閉まっているかだけを書く。料金・予約の空きは書かない（各小屋の公式で確かめてもらう）
import { courseH } from './app.ts';
import type { Route } from './route.ts';
import { escapes } from './safety.ts';
import { hutStaffed } from './huts.ts';
import type { SeasonDef } from './season.ts';
import type { Place, Terrain } from './terrain.ts';

/** 休憩を入れた倍率（引き返す時刻の計算 safety.ts と同じ） */
export const WITH_REST = 1.3;
const short = (n: string) => n.replace(/（.*/, '');

export interface SheetLeg { from: string; to: string; km: number; up: number; down: number; /** コースタイム（時間） */ h: number; /** 着く見込み（初日 0 時から、休憩こみ） */ eta: number; /** ここで泊まる */ night: boolean }
export type HazardKind = 'ladder' | 'chain' | 'rock';
export interface SheetHazard { kinds: HazardKind[]; /** 区間の長さ（m、道のり） */ len: number; alt: number; /** ルートの始まりからの距離（m） */ s: number; s1: number; near: string }
export interface SheetWater { name: string; s: number; h: number; water: 'free' | 'buy' | null; stay: boolean; tent: boolean; /** 出発の日に閉まっている */ shut?: boolean }
export interface PlanSheet { legs: SheetLeg[]; hazards: SheetHazard[]; /** 高低図の赤い所（まとめる前の区間） */ bands: SheetHazard[]; water: SheetWater[]; exits: { name: string; h: number }[]; gaps: { name: string; h: number }[]; /** 休憩こみで着く見込み */ goal: number }

/** その点の道が、手を使う所か */
function kindAt(t: Terrain, node: number): HazardKind | null {
  const p = t.trails[t.graph.trail[node]]?.pts[t.graph.pt[node]];
  return !p ? null : p.feat === 'ladder' ? 'ladder' : p.rock ? 'rock' : p.chain ? 'chain' : null;
}

/** ハシゴ・鎖・岩場の区間。間が gap（m）より短いものは 1 つにまとめる。往復の帰りの同じ所は数えない */
function hazardsAt(t: Terrain, r: Route, gap: number): SheetHazard[] {
  const out: SheetHazard[] = [], seen = new Set<number>(), P = r.pts;
  const marks = t.places.filter((p) => ['peak', 'hut', 'col', 'trailhead'].includes(p.kind));
  let cur: SheetHazard | null = null;
  P.forEach((q, i) => {
    const k = kindAt(t, q.node);
    if (!k || seen.has(q.node)) return;
    seen.add(q.node);
    const len = i ? q.s - P[i - 1].s : 0;
    if (cur && q.s - cur.s1 < gap) { cur.len += Math.min(len, q.s - cur.s1); cur.s1 = q.s; cur.alt = Math.max(cur.alt, q.y); if (!cur.kinds.includes(k)) cur.kinds.push(k); return; }
    const near = marks.reduce((m, p) => (Math.hypot(p.x - q.x, p.z - q.z) < Math.hypot(m.x - q.x, m.z - q.z) ? p : m), marks[0]);
    cur = { kinds: [k], len, alt: q.y, s: q.s, s1: q.s, near: near ? short(near.name) : '' };
    out.push(cur);
  });
  return out.filter((q) => q.len >= 3 || q.kinds.includes('ladder'));
}

/** 行が多くなりすぎる長い縦走では、まとめる間隔を広げる */
function hazardsOf(t: Terrain, r: Route, max = 9): SheetHazard[] {
  for (let gap = 120; ; gap *= 1.6) { const q = hazardsAt(t, r, gap); if (q.length <= max || gap > 3000) return q.slice(0, max); }
}

/** ルートの上の小屋と水場 */
function waterOf(t: Terrain, r: Route, se: SeasonDef): SheetWater[] {
  const out: SheetWater[] = [];
  for (const p of t.places) {
    if (!p.hut || p.kind !== 'hut') continue;
    let bi = -1, bd = 150;
    r.pts.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd - 1) { bd = d; bi = i; } });
    if (bi < 0) continue;
    out.push({ name: short(p.name), s: r.pts[bi].s, h: courseH(r, bi), water: p.hut.water === null ? null : p.hut.water === 0 ? 'free' : 'buy', stay: !!p.hut.lodge && !p.hut.restOnly, tent: !!p.hut.tent, shut: !hutStaffed(t.region.id, se, p.hut) || undefined });
  }
  return out.sort((a, b) => a.s - b.s);
}

export function planSheet(t: Terrain, r: Route, o: { startHour: number; /** 予約した小屋（夜の順） */ huts: (string | null)[]; nights: number; season?: SeasonDef }): PlanSheet {
  // 区切る地点：コースの地点と、泊まる小屋
  type Stop = { p: Place; idx: number; night: boolean };
  const at: Stop[] = r.stops.map((p, i) => ({ p, idx: r.stopIdx[i], night: false }));
  let from = 0;
  for (const n of o.huts.slice(0, o.nights)) {
    if (!n) continue;
    const had = at.find((q) => q.idx > from && q.p.name === n);
    if (had) { had.night = true; from = had.idx; continue; }
    const p = t.places.find((q) => q.name === n);
    if (!p) continue;
    let bi = -1, bd = 200;
    r.pts.forEach((q, i) => { if (i <= from) return; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd - 1) { bd = d; bi = i; } });
    if (bi < 0) continue;
    // 小屋のすぐそばの地点と重なるときは、地点のほうを泊まる所にする
    const same = at.find((q) => q.idx > from && Math.abs(r.pts[q.idx].s - r.pts[bi].s) < 60 && q.p.kind !== 'peak');
    if (same) same.night = true; else at.push({ p, idx: bi, night: true });
    from = bi;
  }
  at.sort((a, b) => a.idx - b.idx);
  let clock = o.startHour;
  const legs: SheetLeg[] = [];
  for (let i = 1; i < at.length; i++) {
    const a = at[i - 1], b = at[i], h = courseH(r, b.idx) - courseH(r, a.idx);
    let up = 0, down = 0;
    for (let k = a.idx + 1; k <= b.idx; k++) { const d = r.pts[k].y - r.pts[k - 1].y; if (d > 0) up += d; else down -= d; }
    // 泊まった次の朝は 6 時に出る見込み
    if (a.night) clock = (Math.floor(clock / 24) + 1) * 24 + 6;
    clock += h * WITH_REST;
    legs.push({ from: short(a.p.name), to: short(b.p.name), km: (r.pts[b.idx].s - r.pts[a.idx].s) / 1000, up, down, h, eta: clock, night: b.night });
  }
  const ex = escapes(t, r), best = new Map<string, number>();
  for (const e of ex.exits) best.set(e.place.name, Math.min(best.get(e.place.name) ?? Infinity, e.h));
  const ends = [r.stops[0].name, r.stops[r.stops.length - 1].name];
  return {
    legs, hazards: hazardsOf(t, r), bands: hazardsAt(t, r, 60), water: waterOf(t, r, o.season ?? t.season), goal: clock,
    exits: [...best].filter(([n]) => !ends.includes(n)).map(([n, h]) => ({ name: short(n), h })),
    gaps: ex.gaps.map((g) => ({ name: g.name, h: g.h })),
  };
}
export const HAZARD_NAME: Record<HazardKind, string> = { ladder: 'ハシゴ', chain: '鎖場', rock: '岩登り' };
export const hazardText = (q: SheetHazard) => `${q.kinds.map((k) => HAZARD_NAME[k]).join('・')} 約 ${Math.max(5, Math.round(q.len / 5) * 5)} m`;
