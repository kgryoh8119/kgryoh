// 全部の山域に共通の検査。外れだけを 1 行ずつ出す。
//   npm run check:region               全部の山域
//   npm run check:region -- kisokoma   1 つだけ
//   npm run check:region -- kisokoma --fault   わざと 5 通り壊して、見つかるかを見る（ファイルは変えない）
import { pathToFileURL } from 'node:url';
import type { CoreData } from '../../src/sim/data.ts';
import { HUT_DATES } from '../../src/sim/hutopen.ts';
import type { Kit } from '../../src/sim/kit/format.ts';
import { faults } from './faults.mts';
import { kitOf } from '../../src/sim/kit/index.ts';
import { placeKit } from '../../src/sim/kit/place.ts';
import { PEAKS, coursesOf } from '../../src/sim/mountains.ts';
import { PRACTICE } from '../../src/sim/practice.ts';
import { REGIONS, type RegionId } from '../../src/sim/regions.ts';
import { planRoute } from '../../src/sim/route.ts';
import { buildTerrain, heightAt, hutGroundMax, hutWaterFrac, placeByName } from '../../src/sim/terrain.ts';
import { core as load, dataMB, xz } from './load.mts';

/** わざと壊す：データと、山の表の写しを書き替える */
export interface Hurt { core?: (c: CoreData) => void; kit?: (k: Kit) => void }
export interface Result { n: number; bad: string[] }

/** 壊したことで新しく出た外れのうち、その壊し方の物（もとからある外れは数えない） */
export function caught(id: RegionId, f: (typeof FAULTS)[number], base = checkRegion(id).bad): string[] { return checkRegion(id, f.hurt).bad.filter((b) => f.want.test(b) && !base.includes(b)); }

export function checkRegion(id: RegionId, hurt: Hurt = {}): Result {
  const bad: string[] = []; let n = 0;
  const ck = (what: string, name: string, ok: boolean, v = '') => { n++; if (!ok) bad.push(`${id}　${what}　${name}　${v}`.trimEnd()); };
  const c = load(id); hurt.core?.(c);
  const raw = c.h10.slice(), { nx, nz, cell } = c.json, t = buildTerrain(c, 'summer');
  // ---------------- 山頂：組み立てた地面と、公表の標高に合わせて持ち上げる前の粗い標高（まわり 45 m のいちばん高い所）
  for (const p of PRACTICE.find((r) => r.id === id)?.peaks ?? PEAKS) {
    const q = placeByName(t, p.name);
    ck('山頂がない', p.name, !!q); if (!q) continue;
    ck('山頂の標高', p.name, Math.abs(q.y - p.alt) <= 5, `${(q.y - p.alt).toFixed(1)} m`);
    const i = Math.round(q.x / cell), j = Math.round(q.z / cell); let m = -1;
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (i + a >= 0 && j + b >= 0 && i + a < nx && j + b < nz) m = Math.max(m, raw[(j + b) * nx + i + a] / 10);
    ck('もとの標高データ', p.name, m - p.alt <= 5 && m - p.alt >= -15, `${(m - p.alt).toFixed(1)} m`);
  }
  // ---------------- コース：地点・つながり・標準の時間・公表の長さ
  for (const k of coursesOf(id)) {
    const S = k.stops.map((s) => placeByName(t, s)), lost = k.stops.filter((_, i) => !S[i]);
    ck('地点がない', k.name, !lost.length, lost.join('・')); if (lost.length) continue;
    const stops = S as NonNullable<(typeof S)[number]>[], all = planRoute(t, stops);
    ck('道がつながらない', k.name, !!all); if (!all || !k.std) continue;
    const r = k.std.to ? planRoute(t, stops.slice(0, k.stops.indexOf(k.std.to) + 1))! : all, f = (r.hours * 60) / k.std.min;
    ck('時間が標準と合わない', k.name, f < 1.4 && (f > 0.7 || !!k.std.incl), `標準の ${f.toFixed(2)} 倍`);
    if (k.std.km) ck('道の長さが公表と合わない', k.name, Math.abs(r.length / 1000 / k.std.km - 1) < 0.1, `${(r.length / 1000).toFixed(2)} km／公表 ${k.std.km} km`);
  }
  // ---------------- 小屋の棟：水の上・地面に埋まる
  for (const hb of t.huts) {
    const name = `${hb.name}${hb.annex ? `#${hb.annex}` : ''}`, g = hutGroundMax(t, hb, -hb.hw, hb.hw, -hb.hd, hb.hd);
    ck('小屋が水の上', name, hutWaterFrac(t, hb, 0) === 0);
    ck('小屋が埋まる', name, g <= hb.floor + 0.3, `${(g - hb.floor).toFixed(2)} m`);
  }
  // ---------------- 山の表（regions/<id>/）
  const own = kitOf(id);
  if (!own) return { n, bad };
  const kit: Kit = hurt.kit ? structuredClone(own) : own; hurt.kit?.(kit);
  const F = faults(kit); n += kit.items.length + kit.huts.length + kit.views.length + 5; bad.push(...F.map((s) => `${id}　表　${s.slice(id.length + 1)}`));
  const R = PRACTICE.find((r) => r.id === id);
  for (const o of kit.region.official) { const p = R?.peaks.find((q) => q.name === o.name); ck('公表の標高が地点と違う', o.name, p?.alt === o.alt, `表 ${o.alt} m／地点 ${p?.alt ?? 'なし'} m`); }
  for (const h of kit.huts) {
    // 地点（地図の名前の位置）と、空中写真から測った棟：別々に調べた 2 つが離れすぎていないか
    const at = xz(t.meta, h.at), d = (p: { x: number; z: number }) => Math.min(...h.blocks.map((b) => { const a = (b.az * Math.PI) / 180, ex = p.x - at.x - b.e, ez = p.z - at.z - b.s, u = Math.abs(ex * Math.sin(a) - ez * Math.cos(a)) - b.L / 2, v = Math.abs(ex * Math.cos(a) + ez * Math.sin(a)) - b.W / 2; return Math.hypot(Math.max(u, 0), Math.max(v, 0)); }));
    const q = h.kind === 'hut' ? R?.huts.find((p) => p.name === h.name) : undefined;
    if (h.kind === 'hut') { ck('小屋の地点がない', h.name, !!q); if (q) { const m = d(xz(t.meta, [q.lat, q.lon])); ck('小屋が地点から離れている', h.name, m <= 10, `${m.toFixed(0)} m`); } ck('小屋の期間が届いていない', h.name, h.open === 'year' || !!HUT_DATES[h.name]); }
    // 表に書いた床の標高と、そこの地面
    for (const b of h.blocks) if (b.y !== undefined) { const g = heightAt(t, at.x + b.e, at.z + b.s); ck('床の標高が地面と合わない', h.name, Math.abs(b.y - g) <= 2.5, `床 ${b.y} m／地面 ${g.toFixed(1)} m`); }
  }
  // 表の物が、ひとつ残らずゲームに置かれたか
  const has = new Map(placeKit(t).map((q) => [q.item.id, q.bits.length]));
  for (const q of kit.items) {
    if (q.kind === 'bridge') ck('橋が置かれていない', q.name, t.spans.some((s) => s.a[0] === q.place.a[0] && s.a[1] === q.place.a[1]));
    else if (q.kind === 'way') ck('道の区間が置かれていない', q.name, t.ways.some((w) => w.a[0] === q.place.a[0] && w.a[1] === q.place.a[1]));
    else if (has.has(q.id)) ck('物が置かれていない', `${q.id} ${q.name}`, has.get(q.id)! > 0);
  }
  if (kit.region.scope === 'all') { const mb = dataMB(id); ck('容量が決めた線を超える', kit.region.name, mb <= kit.region.budgetMB, `${mb.toFixed(2)} MB／${kit.region.budgetMB} MB`); }
  return { n, bad };
}

/** わざと壊す 5 通り */
export const FAULTS: { name: string; want: RegExp; hurt: Hurt }[] = [
  { name: '標高を +20 m', want: /もとの標高データ/, hurt: { core: (c) => { for (let i = 0; i < c.h10.length; i++) c.h10[i] += 200; } } },
  { name: '小屋を 50 m ずらす', want: /小屋が地点から離れている/, hurt: { kit: (k) => { k.huts.find((h) => h.kind === 'hut')!.at[0] += 50 / 110950; } } },
  { name: '鎖を 1 本消す（鎖のない山は道の区間）', want: /記録では/, hurt: { kit: (k) => { const i = k.items.findIndex((q) => q.kind === 'chain'); k.items.splice(i < 0 ? k.items.findIndex((q) => q.kind === 'way') : i, 1); } } },
  { name: '道を 1 か所切る', want: /道がつながらない|道の長さ|時間が標準/, hurt: { core: (c) => cut(c) } },
  { name: '小屋の営業日を消す', want: /開いている期間がない/, hurt: { kit: (k) => { delete (k.huts.find((h) => h.kind === 'hut') as { open?: unknown }).open; } } },
];
/** はじめのコースの山頂のまわり 60〜160 m の道を消す */
function cut(c: CoreData) {
  const id = (c.json.region ?? 'alps') as RegionId, k = coursesOf(id).find((q) => q.summits.length)!, p = PRACTICE.find((r) => r.id === id)?.peaks.find((q) => q.name === k.summits[0]), o = p ? xz(c.json, [p.lat, p.lon]) : c.json.places.find((q) => q.name === k.summits[0])!;
  const L = c.json.lines as Record<string, [number, number][][]>;
  for (const kind of Object.keys(L)) if (/trail|path|road/i.test(kind)) L[kind] = L[kind].flatMap((l) => {
    const out: [number, number][][] = [[]];
    for (const q of l) { const d = Math.hypot(q[0] - o.x, q[1] - o.z); if (d > 60 && d < 160) { if (out[out.length - 1].length) out.push([]); } else out[out.length - 1].push(q); }
    return out.filter((s) => s.length > 1);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const A = process.argv.slice(2), ids = A.filter((a) => !a.startsWith('-')), all = REGIONS.map((r) => r.id);
  for (const id of ids) if (!all.includes(id as RegionId)) { console.error(`山域 ${id} がない（${all.join(' ')}）`); process.exit(2); }
  let n = 0, out = 0; const t0 = Date.now();
  for (const id of (ids.length ? ids : all) as RegionId[]) {
    if (A.includes('--fault')) { const base = checkRegion(id).bad; for (const f of FAULTS) { const hit = caught(id, f, base); n++; if (!hit.length) out++; console.log(`${hit.length ? '○ 見つかった' : '× 見つからない'}　${f.name}　${hit[0] ?? ''}`); } continue; }
    const r = checkRegion(id); n += r.n; out += r.bad.length; for (const b of r.bad) console.log(b);
  }
  console.log(`${n} 件、外れ ${out}、${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
  process.exitCode = out ? 1 : 0;
}
