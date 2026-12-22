// 上高地〜明神〜徳沢（指示書 17-1）・大正池と、新穂高温泉・中房温泉・一ノ沢・三股・西穂高口（18-9）の建物の外形を、国土地理院のベクトルタイルから取る
//   node scripts/kamikochi-buildings.mjs [キャッシュの置き場所]
// 出典：国土地理院（地理院地図Vector 提供実験のベクトルタイル experimental_bvmap z16 の building 層）
// 出力：src/sim/kamiblds.ts・src/sim/taishoblds.ts・src/sim/headblds.ts（棟の中心・長さ・幅・向き。階数と使い方は landmarks.ts の表で足す）
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { area, minRect, toBlocks } from './blocks.mjs';

const CACHE = process.argv[2] ?? '.cache/gsi', Z = 16, N = 2 ** Z;
mkdirSync(CACHE, { recursive: true });
const J = JSON.parse(readFileSync('public/data/alps/core.json', 'utf8'));
const tx = (lon) => ((lon + 180) / 360) * N, ty = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N;
/** 範囲（南・西・北・東）の建物の外形 */
async function outlines([S, W, NN, E]) {
const got = [];
for (let x = Math.floor(tx(W)); x <= Math.floor(tx(E)); x++) for (let y = Math.floor(ty(NN)); y <= Math.floor(ty(S)); y++) {
  const f = `${CACHE}/experimental_bvmap_${Z}_${x}_${y}.pbf`;
  if (!existsSync(f)) {
    const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/experimental_bvmap/${Z}/${x}/${y}.pbf`);
    if (!r.ok && r.status !== 404) throw new Error(`${r.status} ${x}/${y}`);
    writeFileSync(f, r.ok ? Buffer.from(await r.arrayBuffer()) : '');
  }
  const buf = readFileSync(f), layer = buf.length ? new VectorTile(new Pbf(buf)).layers.building : null;
  for (let k = 0; layer && k < layer.length; k++) {
    const q = layer.feature(k), X = layer.extent;
    if (q.type !== 3) continue;
    for (const ring of q.loadGeometry()) {
      let P = ring.map((p) => {
        const lon = ((x + p.x / X) / N) * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + p.y / X)) / N))) * 180) / Math.PI;
        return [(lon - J.lonW) * J.mLon, (J.latN - lat) * J.mLat];
      });
      if (Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 0.05) P = P.slice(0, -1);
      const r = minRect(P);
      if (!r || area(P) < 12) continue;
      // タイルの境にかかる棟は両方のタイルに入る。大きい方を残す
      const o = got.find((g) => Math.hypot(g.r.cx - r.cx, g.r.cz - r.cz) < 3), v = { P, r, open: q.properties.ftCode === 3111 || q.properties.ftCode === 3112 };
      if (o) { if (area(P) > area(o.P)) Object.assign(o, v); } else got.push(v);
    }
  }
}
return got;
}
function toRows(got) {
const rows = [];
for (const open of [false, true]) for (const b of toBlocks(got.filter((g) => g.open === open).map((g) => g.P))) rows.push([Math.round(b.x * 10), Math.round(b.z * 10), Math.round(b.L * 10), Math.round(b.W * 10), (Math.round(180 - b.az) % 180) + (open ? 180 : 0)]);
return rows;
}
function save(file, name, what, rows) {
  writeFileSync(file, `// 自動生成（scripts/kamikochi-buildings.mjs）。手で直さない
// ${what}の建物。出典：国土地理院（地理院地図Vector 提供実験のベクトルタイル z16 の建物の外形）を長方形に分けたもの
/** x・z・長さ・幅（どれも 0.1 m 単位）・向き（度。壁のない屋根は 180 を足す）を 1 棟 5 つずつ */
export const ${name}: number[] = [
${rows.map((r) => `  ${r.join(', ')},`).join('\n')}
];
`);
  console.log(what, '棟', rows.length);
  if (process.env.V) for (const r of rows) console.log((J.latN - r[1] / 10 / J.mLat).toFixed(5), (J.lonW + r[0] / 10 / J.mLon).toFixed(5), `${r[2] / 10}x${r[3] / 10}`, r[4]);
}
const kami = toRows(await outlines([36.2405, 137.605, 36.2675, 137.695]));
save('src/sim/kamiblds.ts', 'KAMI_BLDS', '上高地〜明神〜徳沢', kami);
// 範囲を南へ広げた分：大正池・帝国ホテルのまわり（タイルごとに取るので、上の表にある棟は除く）
save('src/sim/taishoblds.ts', 'TAISHO_BLDS', '大正池のまわり', toRows(await outlines([36.2165, 137.605, 36.2405, 137.64])).filter((r) => !kami.some((q) => q[0] === r[0] && q[1] === r[1])));
// 登山口：地点の緯度・経度のまわり（南北・東西の広さ m）
const HEADS = [[36.2830, 137.5765, 650, 600], [36.3937, 137.7469, 350, 350], [36.3347, 137.7661, 250, 250], [36.3036, 137.7585, 300, 300], [36.268, 137.6017, 150, 150]];
const all = [];
for (const [la, lo, a, b] of HEADS) for (const r of toRows(await outlines([la - a / J.mLat, lo - b / J.mLon, la + a / J.mLat, lo + b / J.mLon]))) {
  // タイルごとに取るので、範囲の外の棟は除く
  const la1 = J.latN - r[1] / 10 / J.mLat, lo1 = J.lonW + r[0] / 10 / J.mLon;
  if (Math.abs(la1 - la) * J.mLat < a && Math.abs(lo1 - lo) * J.mLon < b && !all.some((q) => q[0] === r[0] && q[1] === r[1])) all.push(r);
}
save('src/sim/headblds.ts', 'HEAD_BLDS', '新穂高温泉・中房温泉・一ノ沢・三股・西穂高口', all);
