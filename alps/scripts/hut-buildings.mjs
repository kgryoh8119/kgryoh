// 山小屋のまわりの建物の外形を、国土地理院のベクトルタイルから取る
//   node scripts/hut-buildings.mjs [キャッシュの置き場所]
// 出典：国土地理院（地理院地図Vector 提供実験のベクトルタイル experimental_bvmap z16 の building 層）
// 出力：data/sources/hut-buildings.json（小屋ごとに、棟の中心の緯度経度・外接長方形の長さと幅・向き・面積・外形の点）
// ゲームは src/sim/hutsites.ts の表だけを読む（この出力を見て、人が棟ごとの階数・入口・高さを足したもの）
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { area, minRect, toBlocks } from './blocks.mjs';

const CACHE = process.argv[2] ?? '.cache/gsi';
const Z = 16, R = 110;
mkdirSync(CACHE, { recursive: true });
const J = JSON.parse(readFileSync('public/data/alps/core.json', 'utf8'));
const huts = J.places.filter((p) => (p.kind === 'hut' || p.kind === 'shelter') && !/岩小屋/.test(p.name));
const toLL = (x, z) => [J.latN - z / J.mLat, J.lonW + x / J.mLon];
const N = 2 ** Z;
const tx = (lon) => ((lon + 180) / 360) * N;
const ty = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N;

async function tile(x, y) {
  const f = `${CACHE}/experimental_bvmap_${Z}_${x}_${y}.pbf`;
  if (!existsSync(f)) {
    const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/experimental_bvmap/${Z}/${x}/${y}.pbf`);
    if (!r.ok && r.status !== 404) throw new Error(`${r.status} ${x}/${y}`);
    writeFileSync(f, r.ok ? Buffer.from(await r.arrayBuffer()) : '');
  }
  return readFileSync(f);
}
const out = {};
for (const h of huts) {
  const [la0, lo0] = toLL(h.x - R, h.z - R), [la1, lo1] = toLL(h.x + R, h.z + R);
  const got = [];
  for (let x = Math.floor(tx(lo0)); x <= Math.floor(tx(lo1)); x++) for (let y = Math.floor(ty(la0)); y <= Math.floor(ty(la1)); y++) {
    const buf = await tile(x, y);
    if (!buf.length) continue;
    const layer = new VectorTile(new Pbf(buf)).layers.building;
    if (!layer) continue;
    for (let k = 0; k < layer.length; k++) {
      const f = layer.feature(k);
      const E = layer.extent;
      for (const ring of f.loadGeometry()) {
        let P = ring.map((p) => {
          const lon = ((x + p.x / E) / N) * 360 - 180;
          const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + p.y / E)) / N))) * 180) / Math.PI;
          return [(lon - J.lonW) * J.mLon, (J.latN - lat) * J.mLat];
        });
        if (Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 0.05) P = P.slice(0, -1);
        const edge = ring.some((p) => p.x < 0 || p.y < 0 || p.x > E || p.y > E);
        const r = minRect(P);
        if (!r || Math.hypot(r.cx - h.x, r.cz - h.z) > R) continue;
        // となりの小屋（横尾山荘と横尾の避難小屋など）と取り合うときは、注記の近い方のもの
        if (huts.some((q) => q !== h && Math.hypot(r.cx - q.x, r.cz - q.z) < Math.hypot(r.cx - h.x, r.cz - h.z))) continue;
        const o = got.find((g) => Math.hypot(g.r.cx - r.cx, g.r.cz - r.cz) < 3);
        // タイルの境にかかる棟は両方のタイルに入る。大きい方を残す
        if (o) { if (area(P) > area(o.P)) Object.assign(o, { P, r, edge, code: f.properties.ftCode }); continue; }
        got.push({ P, r, edge, code: f.properties.ftCode });
      }
    }
  }
  got.sort((a, b) => area(b.P) - area(a.P));
  // 避難小屋は同じ名前が 3 つある：ゲームの地名（terrain.ts の buildPlaces）と同じ番号（#1、#2）を付ける
  let name = h.name, n = 1;
  while (out[name]) name = `${h.name}#${n++}`;
  const ll = toLL(h.x, h.z);
  out[name] = {
    label: ll.map((v) => +v.toFixed(6)),
    blocks: toBlocks(got.filter((g) => area(g.P) >= 12).map((g) => g.P)).map((b) => { const c = toLL(b.x, b.z); return { lat: +c[0].toFixed(6), lon: +c[1].toFixed(6), L: b.L, W: b.W, az: +b.az.toFixed(1) }; }),
    buildings: got.map(({ P, r, edge, code }) => {
      const c = toLL(r.cx, r.cz);
      // 長い辺の方位（北から時計回り、0〜180°）。x は東、z は南
      const az = ((Math.atan2(r.ux, -r.uz) * 180) / Math.PI + 360) % 180;
      return { lat: +c[0].toFixed(6), lon: +c[1].toFixed(6), L: +r.L.toFixed(1), W: +r.W.toFixed(1), az: +az.toFixed(1), area: +area(P).toFixed(0), code, tileEdge: edge || undefined,
        outline: P.map((p) => toLL(...p).map((v) => +v.toFixed(6))) };
    }),
  };
  console.log(name, h.x, h.z);
  console.log('   棟', out[name].blocks.map((b) => `${b.L}x${b.W}@${b.az}`).join(' '));
  for (const b of out[name].buildings) if (process.env.V) console.log('   ', b.lat, b.lon, `${b.L}x${b.W}`, `az${b.az}`, `${b.area}m2`, b.code, b.tileEdge ? 'edge' : '', b.outline.length);
}
writeFileSync('data/sources/hut-buildings.json', JSON.stringify({
  source: '国土地理院 地理院地図Vector（仮称）提供実験 experimental_bvmap z16 building 層',
  url: 'https://cyberjapandata.gsi.go.jp/xyz/experimental_bvmap/16/{x}/{y}.pbf',
  fetched: new Date().toISOString().slice(0, 10),
  note: 'L・W は外形を囲む最小の長方形（m）。az は長い辺の方位（北から時計回り）。code 3101 普通建物・3102 堅ろう建物・3103 高層建物・3111 普通無壁舎・3112 堅ろう無壁舎。階数・高さは入っていない',
  huts: out,
}, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1,$2]') + '\n');

const row = (b) => `[${b.lat}, ${b.lon}, ${b.L}, ${b.W}, ${b.az}]`;
writeFileSync('src/sim/hutgsi.ts', `// 自動生成（scripts/hut-buildings.mjs）。手で直さない
// 山小屋の棟の並び。出典：国土地理院（地理院地図Vector 提供実験のベクトルタイル z16 の建物の外形）を長方形に分けたもの
// 主な小屋の細かい形（階数・入口・テラス）は hutsites.ts の表で上書きする

/** [緯度, 経度, 長さ（m）, 幅（m）, 長い辺の方位（北から時計回り、度）]。広い棟から順 */
export const HUT_GSI: Record<string, [number, number, number, number, number][]> = {
${Object.entries(out).filter(([, h]) => h.blocks.length).map(([n, h]) => `  '${n}': [${h.blocks.map(row).join(', ')}],`).join('\n')}
};
`);
