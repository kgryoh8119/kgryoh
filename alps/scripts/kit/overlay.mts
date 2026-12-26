// 空中写真に、ゲームの登山道と表の物を重ねた画像を 1 枚作る。写真が入るので、リポジトリの中には書けない（自分で見るだけ。配らない）。
//   npm run kit:overlay -- kisokoma /tmp/a.png 35.78138,137.80915 120      まん中と、横の幅（m）
//   npm run kit:overlay -- kisokoma /tmp/a.png hut.hoken 80                 表の物・小屋・見る場所の id
import { createRequire } from 'node:module';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kitOf } from '../../src/sim/kit/index.ts';
import { placeKit } from '../../src/sim/kit/place.ts';
import { terrain } from './load.mts';
import { px, tile } from './gsi.mts';

const [id, file, where, wide = '120'] = process.argv.slice(2), root = fileURLToPath(new URL('../../../', import.meta.url));
if (!id || !file || !where) { console.error('使い方：kit:overlay -- <山域> <画像の置き場所> <緯度,経度 または id> [幅 m]'); process.exit(2); }
const out = resolve(file), rel = relative(root, out);
if (!rel.startsWith('..')) { console.error('空中写真の入る画像は、リポジトリの外に書いてください'); process.exit(2); }
const t = terrain(id), k = kitOf(id), Z = 18;
const ll = (x: number, z: number): [number, number] => [t.meta.latN - z / t.meta.mLat, t.meta.lonW + x / t.meta.mLon];
const placed = placeKit(t);
const center = (): [number, number] => {
  if (/^[\d.]+,[\d.]+$/.test(where)) return where.split(',').map(Number) as [number, number];
  const h = k?.huts.find((q) => q.id === where); if (h) return h.at;
  const v = k?.views.find((q) => q.id === where); if (v) return [v.to[0], v.to[1]];
  const b = placed.find((q) => q.item.id === where)?.bits[0]; if (b) return ll(b.x, b.z);
  const p = k?.items.find((q) => q.id === where)?.place as { a?: [number, number]; at?: [number, number] } | undefined; if (p?.a ?? p?.at) return (p.a ?? p.at)!;
  console.error(`id「${where}」がない`); process.exit(2);
};
const c = center(), mpp = (156543.03392 * Math.cos((c[0] * Math.PI) / 180)) / 2 ** Z, w = +wide / mpp, S = 1200 / w, [cx, cy] = px(Z, ...c), x0 = cx - w / 2, y0 = cy - w / 2;
const P = (q: readonly [number, number, ...number[]]) => { const [X, Y] = px(Z, q[0], q[1]); return `${((X - x0) * S).toFixed(1)},${((Y - y0) * S).toFixed(1)}`; };
let im = '', sv = ''; let miss = 0;
for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + w) / 256); tx++) for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + w) / 256); ty++) { const b = await tile('seamlessphoto', Z, tx, ty, 'jpg'); if (b) im += `<image href="data:image/jpeg;base64,${b.toString('base64')}" x="${(tx * 256 - x0) * S}" y="${(ty * 256 - y0) * S}" width="${256 * S + 0.5}" height="${256 * S + 0.5}"/>`; else miss++; }
const line = (q: readonly (readonly [number, number, ...number[]])[], col: string, wd = 2) => { sv += `<polyline points="${q.map(P).join(' ')}" fill="none" stroke="${col}" stroke-width="${wd}"/>`; };
const dot = (q: readonly [number, number, ...number[]], name: string, col: string) => { const [x, y] = P(q).split(','); sv += `<circle cx="${x}" cy="${y}" r="4" fill="none" stroke="${col}" stroke-width="2"/><text x="${+x + 7}" y="${+y + 4}" fill="${col}" stroke="#000" stroke-width="3" paint-order="stroke" font-size="14">${name}</text>`; };
for (const r of t.trails) line(r.pts.map((p) => ll(p.x, p.z)), '#ff4040');
for (const h of k?.huts ?? []) { for (const b of h.blocks) { const a = (b.az * Math.PI) / 180, u = [Math.sin(a), -Math.cos(a)], v = [Math.cos(a), Math.sin(a)]; line([[1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]].map(([p, q]) => [h.at[0] - (b.s + (u[1] * p * b.L + v[1] * q * b.W) / 2) / t.meta.mLat, h.at[1] + (b.e + (u[0] * p * b.L + v[0] * q * b.W) / 2) / t.meta.mLon] as [number, number]), '#40e0ff'); } dot(h.at, h.name, '#40e0ff'); }
for (const q of k?.items ?? []) { const p = q.place as { a?: [number, number]; b?: [number, number]; ring?: [number, number][] }; if (p.a && p.b) { line([p.a, p.b], q.kind === 'chain' ? '#ffb020' : q.kind === 'bridge' ? '#60ff60' : '#ffffff', q.kind === 'way' ? 1 : 4); if (q.kind !== 'way') dot(p.a, q.id, '#ffe060'); } if (p.ring) line([...p.ring, p.ring[0]], '#60a0ff'); }

for (const { item, bits } of placed) bits.slice(0, 40).forEach((b, i) => dot(ll(b.x, b.z), i ? '' : item.id, '#ffe060'));
const { chromium } = createRequire(import.meta.url)('playwright') as typeof import('playwright');
const br = await chromium.launch(), page = await br.newPage({ viewport: { width: 1200, height: 1200 } });
await page.setContent(`<style>body{margin:0}</style><svg width="1200" height="1200" font-family="sans-serif">${im}${sv}<path d="M20 1180h${(10 / mpp) * S}" stroke="#fff" stroke-width="5"/><text x="20" y="1165" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">10 m</text></svg>`);
await page.screenshot({ path: out }); await br.close();
console.log(`${out}　${c.map((v) => v.toFixed(6)).join(',')}　幅 ${wide} m${miss ? `　写真のないタイル ${miss}` : ''}　（赤：登山道、水色：棟、だいだい：鎖、緑：橋、黄：物。自分で見るだけ）`);
