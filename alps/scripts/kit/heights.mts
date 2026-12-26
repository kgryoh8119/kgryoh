// 標高を読む：国土地理院の標高と、ゲームの地面（粗い 15 m 格子・仕上げ）を並べる。
//   npm run kit:heights -- kisokoma                          山頂・小屋・橋・鎖・看板など、表の物ぜんぶ
//   npm run kit:heights -- kisokoma 35.78138,137.80915 …     点を決めて
//   npm run kit:heights -- kisokoma --peak 35.78138,137.80915   まわり 60 m のいちばん高い所をさがす
import { heightAt, placeByName } from '../../src/sim/terrain.ts';
import { kitOf } from '../../src/sim/kit/index.ts';
import { PEAKS } from '../../src/sim/mountains.ts';
import { PRACTICE } from '../../src/sim/practice.ts';
import { core, terrain, xz } from './load.mts';
import { dem } from './gsi.mts';

const [id, ...rest] = process.argv.slice(2), peak = rest.includes('--peak'), pts = rest.filter((a) => !a.startsWith('-')).map((a) => a.split(',').map(Number) as [number, number]);
if (!id) { console.error('山域の id がない'); process.exit(2); }
const raw = core(id), t = terrain(id), k = kitOf(id), P = PRACTICE.find((r) => r.id === id);
const L: { name: string; at: readonly [number, number, ...number[]]; alt?: number }[] = pts.map((at) => ({ name: at.join(','), at }));
if (!L.length) {
  for (const p of P?.peaks ?? PEAKS) { const q = placeByName(t, p.name); if (q) L.push({ name: p.name, at: [t.meta.latN - q.z / t.meta.mLat, t.meta.lonW + q.x / t.meta.mLon], alt: p.alt }); }
  for (const h of k?.huts ?? []) L.push({ name: h.name, at: h.at, alt: h.blocks[0].y });
  for (const q of k?.items ?? []) { const p = q.place as { at?: [number, number]; a?: [number, number]; b?: [number, number] }; if (p.at) L.push({ name: `${q.id} ${q.name}`, at: p.at }); if (p.a) L.push({ name: `${q.id} ${q.name} a`, at: p.a }, { name: `${q.id} ${q.name} b`, at: p.b! }); }
}
const f = (v?: number) => (v === undefined ? '' : v.toFixed(1)).padStart(8);
console.log('  表の値  国の標高  粗い格子  ゲーム  ゲーム−国  国の種類  名前');
for (const q of L) {
  let at = q.at, best = await dem(at[0], at[1]);
  if (peak) for (let r = 3; r <= 60; r += 3) for (let a = 0; a < 360; a += 15) { const p = [q.at[0] + (r * Math.cos((a * Math.PI) / 180)) / 110950, q.at[1] + (r * Math.sin((a * Math.PI) / 180)) / 90000] as const, d = await dem(...p); if (d && (!best || d.y > best.y)) { best = d; at = p; } }
  const { x, z } = xz(t.meta, at), { nx, cell } = raw.json, i = Math.round(x / cell), j = Math.round(z / cell), inn = x > 0 && z > 0 && x < t.width && z < t.depth, y = inn ? heightAt(t, x, z) : undefined;
  console.log(`${f(q.alt)}${f(best?.y)}${f(inn ? raw.h10[j * nx + i] / 10 : undefined)}${f(y)}${f(y !== undefined && best ? y - best.y : undefined)}  ${best?.kind ?? 'なし'}  ${q.name}${peak ? `  最高点 ${at[0].toFixed(6)},${at[1].toFixed(6)}` : ''}`);
}
