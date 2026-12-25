// 水と行動食の「足りる？」の目安。
// コースタイムと季節から、補給できない区間（小屋で水を買えない区間）の長さを見て決める。
// 割合は、自動の登山者で全コースを歩かせて測った消費（夏で 1 時間に 0.25〜0.3 L・
// 行動食は体の蓄えが尽きる 2〜3 時間目から 1 時間に 0.3 個ほど）に余裕を足したもの
import { gasPlan } from './camp.ts';
import type { Route } from './route.ts';
import type { SeasonDef } from './season.ts';
import { hutStaffed } from './huts.ts';
import { mustCamp } from './safety.ts';
import type { RegionId } from './regions.ts';
import { recommendPacking, type Packing, type StayStyle } from './gear.ts';

/** コースタイム 1 時間あたりの水（L）。余裕こみ */
const WATER_PER_H: Record<SeasonDef['id'], number> = { rainy: 0.3, summer: 0.35, spring: 0.3, autumn: 0.3, winter: 0.25 };
/** いつも残しておく予備（L） */
const WATER_RESERVE = 0.3;
/** 1 日のうち、体の蓄えでまかなえる歩き（時間） */
const BODY_H = 2.5;
/** 蓄えが尽きてからの行動食（個／時間） */
const SNACK_PER_H = 0.35;

export interface SupplyNeed {
  /** 持っていく水の目安（L、0.5 刻み） */
  waterL: number;
  /** 行動食の目安（個） */
  snack: number;
  /** 水を足せない、いちばん長い区間（コースタイム、時間）と、その両端 */
  legH: number;
  legFrom: string;
  legTo: string;
  /** 途中で水を足せる小屋 */
  refill: string[];
  /** 冬にバーナーがあって、雪を溶かして水を作れる */
  melt: boolean;
  /** 小屋泊の計画で、途中の小屋のうちこの時期に休んでいるもの */
  closed?: string[];
}

const up05 = (v: number) => Math.ceil(v * 2 - 1e-6) / 2;

/** 計画のルートと季節・泊数から、水と行動食の目安を出す */
export function supplyNeed(r: Route, season: SeasonDef, nights: number, stove = false, region: RegionId = 'alps'): SupplyNeed {
  const refill: string[] = [];
  const melt = season.id === 'winter' && stove;
  let legH = 0, legFrom = r.stops[0]?.name ?? '', legTo = r.stops[r.stops.length - 1]?.name ?? '';
  let from = 0;
  for (let i = 1; i < r.stops.length; i++) {
    const q = r.stops[i];
    const last = i === r.stops.length - 1;
    const can = !last && !!q.hut && q.hut.water !== null && hutStaffed(region, season, q.hut);
    if (can || last) {
      const h = r.stopH[i] - r.stopH[from];
      if (h > legH) { legH = h; legFrom = r.stops[from].name; legTo = q.name; }
      if (can && !refill.includes(q.name)) refill.push(q.name);
      from = i;
    }
  }
  // 冬にバーナーがあれば、どこでも雪から水を作れる（ただし時間とガスがかかるので 3 時間分は持つ）
  const h = melt ? Math.min(legH, 3) : legH;
  const waterL = Math.min(4, Math.max(1, up05(WATER_PER_H[season.id] * h + WATER_RESERVE)));
  // 行動食：1 日ごとに、体の蓄えでまかなえない分。予備に 2 個
  const days = nights + 1;
  const perDay = r.hours / days;
  const snack = Math.min(20, Math.max(2, Math.ceil(Math.max(0, perDay - BODY_H) * SNACK_PER_H) * days + 2));
  return { waterL, snack, legH, legFrom, legTo, refill, melt };
}

/** おまかせの持ち物：季節と泊まり方のおすすめに、コースに合わせた水と行動食の量 */
export function recommendForRoute(r: Route | null, season: SeasonDef, stay: StayStyle, nights: number, region: RegionId = 'alps'): { packing: Packing; pack: number; need: SupplyNeed | null } {
  const rec = recommendPacking(season.id, stay, nights);
  if (!r) return { ...rec, need: null };
  // 小屋泊のつもりでも、途中の小屋が閉まっていて（冬山や、夏の前後）、開いている小屋だけでは 1 日が長すぎるなら、食事も布団もない夜がある。
  // 冬期小屋があれば寝袋、なければテントも持ち、食事はバーナーで自炊する（雪の季節は雪を溶かして水も作る）
  const closed = stay === 'hut' && nights > 0 && mustCamp(r, region, season, nights)
    ? r.stops.slice(1, -1).filter((q) => q.hut?.lodge && q.kind !== 'tentsite' && Array.from({ length: nights }, (_, n) => n).some((n) => !hutStaffed(region, season, q.hut, n)))
    : [];
  if (closed.length) {
    const pk = rec.packing;
    pk[season.id === 'winter' ? 'sleepingWinter' : 'sleeping'] = 1;
    pk.stove = 1;
    Object.assign(pk, gasPlan(season.id, nights, true));
    pk.meal = Math.max(pk.meal ?? 0, nights * 2 + 1);
    pk.battery = 1;
    if (closed.some((q) => !q.hut!.winterRoom)) pk[season.id === 'winter' ? 'tentWinter' : 'tent'] = 1;
    rec.pack = 60;
  }
  // 丹沢の森は、春から秋にヤマビルがいる
  if (region === 'tanzawa' && season.month >= 4 && season.month <= 11) rec.packing.leechspray = 1;
  const need = supplyNeed(r, season, nights, !!rec.packing.stove, region);
  if (closed.length) need.closed = closed.map((q) => q.name);
  rec.packing.water = need.waterL;
  rec.packing.snack = need.snack;
  return { ...rec, need };
}
