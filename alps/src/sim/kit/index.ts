// 山の表（regions/<id>/）を、いまある部品の表の形にして渡すつなぎ：橋（spans.ts）・道の段（ways.ts）・鎖（ridgegear.ts）・池（ponds.ts）・岩（granite.ts）・
// ロープウェイと広場（landmarks.ts）・棟（hutplace.ts）・営業の期間（hutopen.ts）・確認モードの場所（ui/check.ts）。道の線の上へ置く物は place.ts、根拠は kitproof.ts。
// 山を足すときは、下の KITS に 1 行足す。部品の側に、山の名前で分ける行は足さない
import AKADAKE from '../../../regions/akadake/index.ts';
import KISOKOMA from '../../../regions/kisokoma/index.ts';
import TANZAWA from '../../../regions/tanzawa/index.ts';
import type { RockSet } from '../granite.ts';
import type { LandDef } from '../landmarks.ts';
import type { HutDates } from '../hutopen.ts';
import type { HutSite, SiteBlock } from '../hutsites.ts';
import type { PondDef } from '../ponds.ts';
import type { PracticeRegion } from '../practice.ts';
import type { RegionDef } from '../regions.ts';
import type { Gear } from '../ridgegear.ts';
import type { SpanDef } from '../spans.ts';
import type { WayDef } from '../ways.ts';
import type { Item, Kit, KitHut, View } from './format.ts';

export const KITS: readonly Kit[] = [KISOKOMA, TANZAWA, AKADAKE];
const byId = new Map<string, Kit>(KITS.map((k) => [k.region.id, k]));
export const kitOf = (region: string): Kit | undefined => byId.get(region);

type Of<K extends Item['kind']> = Extract<Item, { kind: K }>;
const of = <K extends Item['kind']>(region: string, kind: K) => (kitOf(region)?.items.filter((q) => q.kind === kind) ?? []) as Of<K>[];
/** 1 度だけ作って、覚えておく */
const once = <T>(f: (region: string) => T) => { const m = new Map<string, T>(); return (region: string): T => { if (!m.has(region)) m.set(region, f(region)); return m.get(region)!; }; };

export const kitSpans = once((r): SpanDef[] => of(r, 'bridge').map((q) => ({ name: '', ...q.part, ...q.place, w: q.size.W!, ...(Array.isArray(q.season) ? { lift: q.season } : {}) })));
export const kitWays = once((r): WayDef[] => of(r, 'way').map((q) => ({ name: q.name, ...q.part, ...q.place, ...(q.size.W ? { hw: q.size.W / 2 } : {}) })));
export const kitGear = once((r): Gear[] => of(r, 'chain').map((q) => ({ name: q.name, kind: 'chain', ...q.place, ...q.part })));
export const kitPonds = once((r): PondDef[] => of(r, 'pond').map((q) => ({ name: q.name, ...q.part, at: q.place.ring })));
export const kitRocks = once((r): RockSet[] => of(r, 'rock').map((q) => ({ ...q.part, at: q.place.at })));
export const kitLand = once((r): LandDef | undefined => {
  const ropes = of(r, 'ropeway').map((q) => ({ note: q.name, ...q.part, h: q.size.H!, posts: q.place.via })), plazas = of(r, 'plaza').map((q) => ({ ...q.part, at: q.place.at, r: q.size.L! })), styles = of(r, 'station').map((q) => ({ at: q.place.at, kind: 'station' as const, h: q.size.H! }));
  return ropes.length || plazas.length || styles.length ? { ropes, plazas, styles } : undefined;
});

const site = (h: KitHut): HutSite => {
  const q = h.blocks[0].look, c = h.paint ?? { wall: q.w, trim: q.t, roof: q.r };
  return {
    lat: h.at[0], lon: h.at[1], kind: 'board', ...c, style: 'takao',
    blocks: h.blocks.map(({ look, ...b }, i): SiteBlock => ({ part: i ? 'annex' : 'main', fl: look.two ? 2 : 1, h: look.eave ?? 2.7, main: i === 0 || undefined, ...b, fj: look })),
  };
};
/** 泊まれる小屋（名前は地点の名前）と、泊まれない建物（id） */
export const kitSites = once((r): { huts: Record<string, HutSite>; blds: Record<string, HutSite> } => {
  const H = kitOf(r)?.huts ?? [], pick = (kind: KitHut['kind']) => Object.fromEntries(H.filter((h) => h.kind === kind).map((h) => [kind === 'hut' ? h.name : h.id, site(h)]));
  return { huts: pick('hut'), blds: pick('bld') };
});
export const kitDates = (): Record<string, HutDates> => Object.fromEntries(KITS.flatMap((k) => k.huts.flatMap((h) => (typeof h.open === 'object' ? [[h.name, h.open]] : []))));
export const kitPractice = (): PracticeRegion[] => KITS.flatMap((k) => k.region.practice ?? []);
export const kitDefs = (): RegionDef[] => KITS.flatMap((k) => k.region.def ?? []);
/** 確認モードの見どころ：見出しごと */
export const kitViews = once((r): { group: string; place: string; views: [name: string, eye: View['from'], to: View['to']][] }[] => {
  const out: ReturnType<typeof kitViews> = [];
  for (const v of kitOf(r)?.views ?? []) { let g = out.find((q) => q.group === v.group && q.place === v.place); if (!g) out.push(g = { group: v.group, place: v.place, views: [] }); g.views.push([v.name, v.from, v.to]); }
  return out;
});
