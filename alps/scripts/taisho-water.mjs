// 大正池・田代池と、そのあいだの梓川の水面の形を、国土地理院のベクトルタイルから取る
//   node scripts/taisho-water.mjs [キャッシュの置き場所]
// 出典：国土地理院（地理院地図Vector 提供実験のベクトルタイル experimental_bvmap z16 の waterarea 層）
// 出力：src/sim/taishogsi.ts（水面のふちの線。タイルで切れた面をつないでから、ふちだけを取り出し、点を減らしたもの）
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';

const CACHE = process.argv[2] ?? '.cache/gsi';
mkdirSync(CACHE, { recursive: true });
const J = JSON.parse(readFileSync('public/data/alps/core.json', 'utf8'));
/** 範囲（ゲームの座標、m） */
const BOX = [4600, 20600, 5900, 21900];
const Z = 16, N = 2 ** Z, STEP = 1;
const tx = (lon) => ((lon + 180) / 360) * N;
const ty = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N;
const lonOf = (x) => J.lonW + x / J.mLon, latOf = (z) => J.latN - z / J.mLat;

/** 道の足もと（中心から PATH m）は水にしない。地図では、岸の自然研究路が入り江の面に重なっている所がある */
const PATH = 4, dry = [];
// 1 m の升に塗って、面をつなぐ
const nx = (BOX[2] - BOX[0]) / STEP + 1, nz = (BOX[3] - BOX[1]) / STEP + 1;
const m = new Uint8Array(nx * nz);
for (let x = Math.floor(tx(lonOf(BOX[0]))); x <= Math.floor(tx(lonOf(BOX[2]))); x++) for (let y = Math.floor(ty(latOf(BOX[1]))); y <= Math.floor(ty(latOf(BOX[3]))); y++) {
  const f = `${CACHE}/experimental_bvmap_${Z}_${x}_${y}.pbf`;
  if (!existsSync(f)) {
    const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/experimental_bvmap/${Z}/${x}/${y}.pbf`);
    if (!r.ok && r.status !== 404) throw new Error(`${r.status} ${x}/${y}`);
    writeFileSync(f, r.ok ? Buffer.from(await r.arrayBuffer()) : '');
  }
  const buf = readFileSync(f);
  const layers = buf.length ? new VectorTile(new Pbf(buf)).layers : {}, layer = layers.waterarea, road = layers.road;
  if (road) for (let k = 0; k < road.length; k++) {
    const f = road.feature(k);
    if (f.properties.ftCode % 10 > 2) continue; // 橋・トンネル
    for (const L of f.loadGeometry()) dry.push(L.map((p) => {
      const lon = ((x + p.x / road.extent) / N) * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + p.y / road.extent)) / N))) * 180) / Math.PI;
      return [((lon - J.lonW) * J.mLon - BOX[0]) / STEP, ((J.latN - lat) * J.mLat - BOX[1]) / STEP];
    }));
  }
  if (!layer) continue;
  for (let k = 0; k < layer.length; k++) {
    const rings = layer.feature(k).loadGeometry().map((r) => r.map((p) => {
      const lon = ((x + p.x / layer.extent) / N) * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + p.y / layer.extent)) / N))) * 180) / Math.PI;
      return [((lon - J.lonW) * J.mLon - BOX[0]) / STEP, ((J.latN - lat) * J.mLat - BOX[1]) / STEP];
    }));
    // 横の線ごとに、偶奇で中を塗る（中の島は抜ける）
    for (let iz = 0; iz < nz; iz++) {
      const cut = [];
      for (const R of rings) for (let i = 0, j = R.length - 1; i < R.length; j = i++) {
        const [ax, az] = R[j], [bx, bz] = R[i];
        if (az > iz !== bz > iz) cut.push(ax + ((bx - ax) * (iz - az)) / (bz - az));
      }
      cut.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cut.length; i += 2) for (let ix = Math.max(0, Math.ceil(cut[i] - 0.3)); ix <= Math.min(nx - 1, Math.floor(cut[i + 1] + 0.3)); ix++) m[iz * nx + ix] = 1;
    }
  }
}
for (const L of dry) for (let i = 1; i < L.length; i++) {
  const [ax, az] = L[i - 1], [bx, bz] = L[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
  for (let k = 0; k <= n; k++) {
    const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
    for (let iz = Math.max(0, Math.ceil(z - PATH)); iz <= Math.min(nz - 1, z + PATH); iz++) for (let ix = Math.max(0, Math.ceil(x - PATH)); ix <= Math.min(nx - 1, x + PATH); ix++) if (Math.hypot(ix - x, iz - z) <= PATH) m[iz * nx + ix] = 0;
  }
}
// ふち：升のあいだの辺をつないで輪にする
const at = (x, z) => (x < 0 || z < 0 || x >= nx || z >= nz ? 0 : m[z * nx + x]);
const next = new Map();
const add = (ax, az, bx, bz) => { const k = az * (nx + 1) + ax; (next.get(k) ?? next.set(k, []).get(k)).push(bz * (nx + 1) + bx); };
for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) if (at(x, z)) {
  if (!at(x, z - 1)) add(x, z, x + 1, z);
  if (!at(x + 1, z)) add(x + 1, z, x + 1, z + 1);
  if (!at(x, z + 1)) add(x + 1, z + 1, x, z + 1);
  if (!at(x - 1, z)) add(x, z + 1, x, z);
}
const rings = [];
for (const [k0, L] of next) while (L.length) {
  const r = [k0]; let k = L.pop();
  while (k !== k0) { r.push(k); k = next.get(k).pop(); }
  rings.push(r.map((q) => [(q % (nx + 1)) - 0.5, Math.floor(q / (nx + 1)) - 0.5]));
}
const area = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
/** Douglas–Peucker */
function thin(p, tol) {
  if (p.length < 3) return p;
  const [ax, az] = p[0], [bx, bz] = p[p.length - 1], L = Math.hypot(bx - ax, bz - az) || 1e-9;
  let best = 0, bi = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d = L < 1e-6 ? Math.hypot(p[i][0] - ax, p[i][1] - az) : Math.abs((p[i][0] - ax) * (bz - az) - (p[i][1] - az) * (bx - ax)) / L;
    if (d > best) { best = d; bi = i; }
  }
  return best <= tol ? [p[0], p[p.length - 1]] : [...thin(p.slice(0, bi + 1), tol).slice(0, -1), ...thin(p.slice(bi), tol)];
}
const out = rings.filter((r) => area(r) >= 60).sort((a, b) => area(b) - area(a)).map((r) => {
  const h = r.length >> 1;
  return [...thin(r.slice(0, h + 1), 1.1).slice(0, -1), ...thin([...r.slice(h), r[0]], 1.1).slice(0, -1)].map(([x, z]) => [Math.round(x * STEP + BOX[0]), Math.round(z * STEP + BOX[1])]);
});
writeFileSync('src/sim/taishogsi.ts', `// 自動生成（scripts/taisho-water.mjs）。手で直さない
// 大正池・田代池と、そのあいだの梓川の水面のふち。出典：国土地理院（地理院地図Vector 提供実験のベクトルタイル z16 の水域）
/** 輪ごとに x, z, x, z, …（ゲームの座標、m）。中の島は内側の輪（偶奇で中を決める） */
export const TAISHO_WATER: number[][] = [
${out.map((r) => `  [${r.flat().join(', ')}],`).join('\n')}
];
`);
console.log('輪', out.length, '点', out.reduce((s, r) => s + r.length, 0), out.slice(0, 40).map((r) => { const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]); return `${Math.round(area(r))}m2@${Math.min(...xs)}-${Math.max(...xs)},${Math.min(...zs)}-${Math.max(...zs)}`; }).join(' '));
