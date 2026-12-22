// 星と星座のデータを作る：npm の d3-celestial（BSD-3-Clause）を展開したフォルダーから、必要な列だけを src/sim/stardata.ts にする。
//   node scripts/build-stars.mjs <d3-celestial の package フォルダー>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = join(process.argv[2], 'data');
const load = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8')).features;
const ra = (lon) => Math.round((((lon % 360) + 360) % 360) / 360 * 65536) & 0xffff;
const dec = (lat) => Math.max(-32767, Math.min(32767, Math.round((lat / 90) * 32767)));
const clamp8 = (v) => Math.max(0, Math.min(255, Math.round(v)));

// 6.5 等まで：赤経 u16・赤緯 i16・(等級+1.5)×30・(B−V+0.5)×80
const st = load('stars.8.json').filter((f) => f.properties.mag <= 6.5).sort((a, b) => a.properties.mag - b.properties.mag);
const b = Buffer.alloc(st.length * 6);
st.forEach((f, i) => {
  const [lon, lat] = f.geometry.coordinates, bv = Number.parseFloat(f.properties.bv);
  b.writeUInt16LE(ra(lon), i * 6); b.writeInt16LE(dec(lat), i * 6 + 2);
  b[i * 6 + 4] = clamp8((f.properties.mag + 1.5) * 30); b[i * 6 + 5] = clamp8(((Number.isFinite(bv) ? bv : 0.6) + 0.5) * 80);
});
const names = new Map(load('constellations.json').map((f) => [f.id, f]));
const cons = [];
for (const f of load('constellations.lines.json')) {
  const n = names.get(f.id);
  if (!n || cons.some((c) => c[0] === f.id)) continue;
  const segs = f.geometry.coordinates.map((l) => l.flatMap(([lon, lat]) => [Math.round(lon * 100) / 100, Math.round(lat * 100) / 100]));
  cons.push([f.id, n.properties.ja, ...n.geometry.coordinates.map((v) => Math.round(v * 100) / 100), segs]);
}
writeFileSync(new URL('../src/sim/stardata.ts', import.meta.url), `// scripts/build-stars.mjs で作ったデータ（手で直さない）。出どころとライセンスは data/sources/stars.md
/** 6.5 等までの ${st.length} 個（1 個 6 バイト：赤経 u16・赤緯 i16・等級 u8・色指数 u8） */
export const STAR_COUNT = ${st.length};
export const STARS_B64 = '${b.toString('base64')}';
/** 星座：略号・名前・中心の赤経（度）・赤緯（度）・線（赤経, 赤緯 の並び） */
export const CONSTELLATIONS: [string, string, number, number, number[][]][] = ${JSON.stringify(cons)};
`);
console.log(st.length, '個', cons.length, '星座', b.length, 'バイト');
