// 山の表（regions/<id>/items.ts・huts.ts）から、根拠の行を作る：ゲームの中の台帳（evidence.ts）と、README の「確か・推定」の表（scripts/kit/readme.mts）の、もと
import type { SourceId, Sure } from '../evidence.ts';
import { rockMid, rocksOf } from '../granite.ts';
import { gearEnds } from '../ridgegear.ts';
import { spanXZ } from '../spans.ts';
import { placeByName, type Terrain } from '../terrain.ts';
import { wayPoint } from '../ways.ts';
import { kitGear, kitOf, kitSites, kitSpans, kitWays } from './index.ts';
import { llXZ, placeKit } from './place.ts';
import type { Item, Kit, KitHut } from './format.ts';

export interface ProofRow { x: number; z: number; name: string; sure: Sure; text: string; from: SourceId[] }
type Pt = { x: number; z: number };

/** 台帳の「確かめた」は、形も場所も確かめた物だけ */
export const sureOf = (q: Item | KitHut): Sure => (q.sure.shape === 'verified' && q.sure.place === 'verified' ? 'verified' : 'estimated');

/** 物の場所（根拠を出す所）。続けて並ぶ物は 150 m ごと */
function spots(t: Terrain, q: Item, bits: Map<string, Pt[]>): Pt[] {
  const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
  switch (q.kind) {
    case 'bridge': { const m = mid(llXZ(t, q.place.a), llXZ(t, q.place.b)), s = near(t.spans.map((p) => { const [x, z] = spanXZ(p, p.len / 2, 0); return { x, z }; }), m); return s ? [s] : []; }
    case 'way': return t.ways.filter((w) => w.a === q.place.a).map((w) => wayPoint(t, w, 0.5));
    case 'chain': { const g = kitGear(t.region.id).find((p) => p.a === q.place.a); if (!g) return []; const [a, b] = gearEnds(t, g); return [mid(a, b)]; }
    case 'rock': { const r = rocksOf(t).find((p) => p.at === q.place.at); if (!r) return []; const [x, z] = rockMid(t, r); return [{ x, z }]; }
    case 'pond': return (t.ponds?.list ?? []).filter((p) => p.name === q.name);
    case 'ropeway': return q.place.via.slice(1, -1).map((p) => llXZ(t, p));
    case 'plaza': case 'station': return [llXZ(t, q.place.at)];
    default: { const out: Pt[] = []; for (const b of bits.get(q.id) ?? []) if (!out.some((p) => Math.hypot(p.x - b.x, p.z - b.z) < 150)) out.push(b); return out; }
  }
}
const near = (L: Pt[], c: Pt): Pt | undefined => L.reduce<Pt | undefined>((b, p) => (!b || Math.hypot(p.x - c.x, p.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? p : b), undefined);

/** この山域の表から作った、根拠の行 */
export function kitProof(t: Terrain): ProofRow[] {
  const k = kitOf(t.region.id), out: ProofRow[] = [];
  if (!k) return out;
  const bits = new Map(placeKit(t).map((q) => [q.item.id, q.bits]));
  const put = (p: Pt, q: Item | KitHut) => { if (typeof q.note === 'string') out.push({ x: p.x, z: p.z, name: q.name, sure: sureOf(q), text: q.note, from: q.src }); };
  for (const q of k.items) for (const p of spots(t, q, bits)) put(p, q);
  for (const h of k.huts) { const p = h.kind === 'hut' ? placeByName(t, h.name) : t.blds.find((b) => b.own === h.id); if (p) put(p, h); }
  return out;
}
/** 表から根拠を出す物（部品ごとの台帳では、とばす） */
export function kitOwn(t: Terrain): { span: Set<object>; way: Set<string>; bit: Set<object>; hut: Set<string> } {
  return { span: new Set(kitSpans(t.region.id).map((s) => s.a)), way: new Set(kitWays(t.region.id).map((w) => w.name)), bit: new Set(placeKit(t).flatMap((q) => q.bits)), hut: new Set(Object.keys(kitSites(t.region.id).huts)) };
}

/** README の表の行。根拠の文を「。」で分け、「推定」の入る文を推定の列へ。err は場所の誤差（m）の小さい所と大きい所 */
export interface TableRow { name: string; sure: string; guess: string; err: [number, number]; src: SourceId[] }
export function proofTable(k: Kit): TableRow[] {
  const rows = new Map<string, TableRow>(), all = [...k.huts, ...k.items];
  for (const q of all) {
    const own = typeof q.note === 'string' ? q : all.find((o) => o.id === (q.note as { with: string }).with)!, note = own.note as string, key = `${own.name}|${note}`, none = own.sure.shape === 'estimated' && own.sure.place === 'estimated' && !/から/.test(note), S = note.split('。').filter(Boolean), guess = (s: string) => none || s.includes('推定'), r = rows.get(key);
    if (r) { r.err = [Math.min(r.err[0], q.errM), Math.max(r.err[1], q.errM)]; continue; }
    rows.set(key, { name: own.name, sure: S.filter((s) => !guess(s)).join('。'), guess: S.filter(guess).join('。'), err: [q.errM, q.errM], src: own.src });
  }
  return [...rows.values()];
}
