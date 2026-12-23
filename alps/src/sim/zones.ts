// ヘルメットの区間：必携（岩場の難所）と推奨（クサリ・ハシゴ・落石の多い道）。
// 2 つの地点のあいだの登山道を経路探索でなぞり、その点に印をつける
import { nearestTrail, trailDistAt, placeByName, type Terrain } from './terrain.ts';
import { planRoute } from './route.ts';
import { practiceOf } from './practice.ts';

export interface ZoneDef {
  name: string;
  /** 2 必携・1 推奨 */
  level: 1 | 2;
  from: string;
  to: string;
  via?: string[];
}

export const ZONES: ZoneDef[] = [
  { name: '槍の穂先', level: 2, from: '槍ヶ岳山荘', to: '槍ヶ岳' },
  { name: '大キレット', level: 2, from: '南岳小屋', to: '北穂高小屋', via: ['大切戸'] },
  { name: '北穂〜涸沢岳', level: 2, from: '北穂高小屋', to: '穂高岳山荘', via: ['涸沢岳'] },
  { name: '奥穂高岳の岩場', level: 2, from: '穂高岳山荘', to: '奥穂高岳' },
  { name: '吊尾根', level: 2, from: '奥穂高岳', to: '前穂高岳' },
  { name: 'ジャンダルム', level: 2, from: '西穂高岳', to: '奥穂高岳', via: ['ジャンダルム'] },
  { name: '西穂の岩稜', level: 2, from: '西穂独標', to: '西穂高岳' },
  { name: '西穂独標', level: 1, from: '西穂山荘', to: '西穂独標' },
  { name: '東鎌尾根', level: 1, from: 'ヒュッテ西岳', to: '槍ヶ岳山荘', via: ['ヒュッテ大槍'] },
  { name: '西鎌尾根', level: 1, from: '樅沢岳', to: '槍ヶ岳山荘' },
  { name: 'ザイテングラート', level: 1, from: '涸沢ヒュッテ', to: '穂高岳山荘' },
  { name: '北穂高岳 南稜', level: 1, from: '涸沢ヒュッテ', to: '北穂高小屋' },
  { name: '重太郎新道', level: 1, from: '前穂高岳', to: '岳沢小屋' },
  { name: '槍〜南岳の稜線', level: 1, from: '槍ヶ岳山荘', to: '南岳小屋' },
];

/** その山域の区間の表（練習の山は practice.ts） */
const zonesOf = (t: Terrain): ZoneDef[] => (t.region.id === 'alps' ? ZONES : practiceOf(t.region.id)?.zones ?? []);

const cache = new WeakMap<object, Int16Array>();

/** 経路網の点ごとの区間の番号（+1。0 なら区間の外） */
export function zoneMap(t: Terrain): Int16Array {
  let m = cache.get(t.graph);
  if (m) return m;
  m = new Int16Array(t.graph.n);
  // 必携の区間を先に印をつけ、推奨は空いているところだけ
  const order = zonesOf(t).map((z, i) => ({ z, i })).sort((a, b) => b.z.level - a.z.level);
  for (const { z, i } of order) {
    const names = [z.from, ...(z.via ?? []), z.to];
    const pl = names.map((n) => placeByName(t, n));
    if (pl.some((p) => !p)) continue;
    const ps = pl as NonNullable<(typeof pl)[number]>[];
    const r = planRoute(t, ps);
    if (!r) continue;
    // 逆向きにもたどる（槍の穂先の下り専用の道のように、帰りは別の道になる所がある）
    const back = planRoute(t, [...ps].reverse());
    // 小屋の前は区間に入れない（かぶる準備をする場所）。山頂の側は、穂先のように頂上の直下まで岩場なので外さない
    const a = r.pts[0], b = r.pts[r.pts.length - 1];
    const endHut = !!ps[ps.length - 1].hut;
    for (const q of [...r.pts, ...(back?.pts ?? [])]) {
      if (m[q.node]) continue;
      const da = Math.hypot(q.x - a.x, q.z - a.z), db = Math.hypot(q.x - b.x, q.z - b.z);
      if (da < 25 || (endHut && db < 12)) continue;
      m[q.node] = i + 1;
    }
  }
  cache.set(t.graph, m);
  return m;
}

/** 今いる場所の区間（登山道から 30 m 以上外れていれば、なし） */
export function zoneAt(t: Terrain, x: number, z: number): ZoneDef | null {
  // 遠いときは先に打ち切る（nearestTrail は道から離れるほど重く、コース外を歩くあいだ毎回 8 ms ほどかかっていた）
  if (trailDistAt(t, x, z) > 60) return null;
  const hit = nearestTrail(t, x, z);
  if (hit.dist > 30) return null;
  const k = hit.trail.node0 + hit.index;
  const v = zoneMap(t)[k];
  return v ? zonesOf(t)[v - 1] : null;
}

const levels = new WeakMap<object, Uint8Array>();
/** 経路網の点ごとの区間の段階（2 必携・1 推奨・0 なし）。地図の模様に使う */
export function zoneLevels(t: Terrain): Uint8Array {
  let v = levels.get(t.graph);
  if (!v) { const Z = zonesOf(t); levels.set(t.graph, v = Uint8Array.from(zoneMap(t), (k) => (k ? Z[k - 1].level : 0))); }
  return v;
}

/** 難所を越えた：両端の地点に立った */
export const zonePassed = (z: ZoneDef, touched: Set<string>) => touched.has(z.from) && touched.has(z.to);

/** ルートが通るヘルメットの区間のいちばん高い段階（2 必携・1 推奨・0 なし） */
export function routeHelmetLevel(t: Terrain, pts: { node: number }[]): 0 | 1 | 2 {
  const m = zoneMap(t), Z = zonesOf(t);
  let lv: 0 | 1 | 2 = 0;
  for (const q of pts) {
    const v = m[q.node];
    if (v && Z[v - 1].level > lv) lv = Z[v - 1].level;
    if (lv === 2) break;
  }
  return lv;
}
