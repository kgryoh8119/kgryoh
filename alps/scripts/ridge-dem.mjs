// 岩稜（大キレット・北穂・涸沢岳・奥穂・ジャンダルム・前穂・西穂・独標）の細かい地形を、
// 国土地理院の DEM1A（航空レーザ測量・1 m 格子）から作る。DEM1A が欠ける点は DEM5A で補う
//   node scripts/ridge-dem.mjs [キャッシュの置き場所] [kisokoma]
// kisokoma は宝剣岳（中央アルプス）。1 m 標高のない南の端（北緯 35.7800 より南）は DEM5A
// 出力：src/sim/ridgedem.ts（稜線の道の両側 72 m、3 m 間隔。足もとの地面を描く網目と同じ点）
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'fflate';
import { PNG } from 'pngjs';

const CACHE = process.argv[2] ?? '.cache/gsi';
mkdirSync(CACHE, { recursive: true });
const KISO = process.argv[3] === 'kisokoma', REGION = KISO ? 'kisokoma' : 'alps', OUT = KISO ? 'src/sim/ridgedem-kisokoma.ts' : 'src/sim/ridgedem.ts';
const J = JSON.parse(readFileSync(`public/data/${REGION}/core.json`, 'utf8'));
const D = JSON.parse(readFileSync('data/sources/north-alps-spots.json', 'utf8'));
const STEP = 3, R = KISO ? 96 : 72;
const X = (lon) => (lon - J.lonW) * J.mLon, Z = (lat) => (J.latN - lat) * J.mLat;
const lines = KISO ? [JSON.parse(readFileSync('data/sources/kisokoma-lines.json', 'utf8')).path[41].map(([la, lo]) => [X(lo), Z(la)])]
  : ['daikiretto', 'okuho_saiho', 'kitaho_hotaka', 'tsurione'].map((id) => D.routes.find((r) => r.id === id).polyline.map(([la, lo]) => [X(lo), Z(la)]));

const tiles = new Map();
let fetched = 0;
async function tile(k, z, tx, ty) {
  const key = `${k}_${z}_${tx}_${ty}`;
  if (tiles.has(key)) return tiles.get(key);
  const f = `${CACHE}/${key}.png`;
  if (!existsSync(f)) {
    const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/${k}/${z}/${tx}/${ty}.png`);
    if (!r.ok && r.status !== 404) throw new Error(`${r.status} ${key}`);
    writeFileSync(f, r.ok ? Buffer.from(await r.arrayBuffer()) : '');
    fetched++;
  }
  const b = readFileSync(f), v = b.length ? PNG.sync.read(b).data : null;
  tiles.set(key, v);
  return v;
}
async function px(k, z, i, j) {
  const d = await tile(k, z, i >> 8, j >> 8);
  if (!d) return NaN;
  const o = ((j & 255) * 256 + (i & 255)) * 4, x = d[o] * 65536 + d[o + 1] * 256 + d[o + 2];
  return x === 8388608 ? NaN : (x < 8388608 ? x : x - 16777216) * 0.01;
}
async function at(k, z, x, zz) {
  const N = 256 * 2 ** z, lon = J.lonW + x / J.mLon, lat = J.latN - zz / J.mLat;
  const fx = ((lon + 180) / 360) * N - 0.5, fy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N - 0.5;
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  return ((await px(k, z, i, j)) * (1 - u) + (await px(k, z, i + 1, j)) * u) * (1 - v) + ((await px(k, z, i, j + 1)) * (1 - u) + (await px(k, z, i + 1, j + 1)) * u) * v;
}

const all = lines.flat();
const x0 = Math.floor((Math.min(...all.map((p) => p[0])) - R) / STEP) * STEP, z0 = Math.floor((Math.min(...all.map((p) => p[1])) - R) / STEP) * STEP;
const nx = Math.ceil((Math.max(...all.map((p) => p[0])) + R - x0) / STEP) + 1, nz = Math.ceil((Math.max(...all.map((p) => p[1])) + R - z0) / STEP) + 1;
const mask = new Uint8Array(nx * nz);
for (const L of lines) for (let s = 1; s < L.length; s++) {
  const [ax, az] = L[s - 1], [bx, bz] = L[s], ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1;
  for (let j = Math.max(0, Math.floor((Math.min(az, bz) - R - z0) / STEP)); j <= Math.min(nz - 1, (Math.max(az, bz) + R - z0) / STEP); j++) {
    for (let i = Math.max(0, Math.floor((Math.min(ax, bx) - R - x0) / STEP)); i <= Math.min(nx - 1, (Math.max(ax, bx) + R - x0) / STEP); i++) {
      const px = x0 + i * STEP, pz = z0 + j * STEP, u = Math.min(1, Math.max(0, ((px - ax) * ex + (pz - az) * ez) / l2));
      if (Math.hypot(ax + ex * u - px, az + ez * u - pz) <= R) mask[j * nx + i] = 1;
    }
  }
}
// 詰め方：各行の「空き・続き」の長さ（可変長）、つづいて高さ（0.1 m 単位）の「左 + 上 - 左上」からの差を下位・上位バイトに分けて並べ、deflate
const runs = [], val = new Int32Array(nx * nz).fill(-1), diffs = [];
const put = (v) => { while (v > 127) { runs.push((v & 127) | 128); v >>>= 7; } runs.push(v); };
let count = 0, holes5 = 0, last = 0;
for (let j = 0; j < nz; j++) {
  let run = 0, on = 0;
  for (let i = 0; i <= nx; i++) {
    const m = i < nx ? mask[j * nx + i] : -1;
    if (m === on) { run++; continue; }
    put(run); run = 1; on = m;
    if (i === nx && m === -1) break;
  }
  runs.push(255, 0); // 行の終わりの印（長さは 127 までの桁に分かれるので 255,0 は出ない）
  for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (!mask[k]) continue;
    const x = x0 + i * STEP, z = z0 + j * STEP;
    let h = await at('dem1a_png', 17, x, z);
    if (Number.isNaN(h)) { h = await at('dem5a_png', 15, x, z); holes5++; }
    if (Number.isNaN(h)) throw new Error(`欠け ${x} ${z}`);
    const v = Math.round(h * 10), a = i ? val[k - 1] : -1, b = j ? val[k - nx] : -1, c = i && j ? val[k - nx - 1] : -1;
    const p = a >= 0 && b >= 0 && c >= 0 ? a + b - c : a >= 0 ? a : b >= 0 ? b : last;
    diffs.push(v - p);
    val[k] = last = v;
    count++;
  }
}
const n = diffs.length, body = new Uint8Array(runs.length + n * 2);
body.set(runs);
diffs.forEach((d, i) => { const v = ((d << 1) ^ (d >> 31)) & 0xffff; body[runs.length + i] = v & 255; body[runs.length + n + i] = v >> 8; });
const zip = deflateSync(body, { level: 9 });
console.log(`${nx}×${nz}、点 ${count}、DEM5A で補った点 ${holes5}、取得 ${fetched} 枚、${(zip.length / 1024).toFixed(0)} KB`);
const PK = { 北穂高岳: 3106, 涸沢岳: 3110, 奥穂高岳: 3190, ジャンダルム: 3163, 前穂高岳: 3090, 西穂高岳: 2909, 西穂独標: 2701, 間ノ岳: 2907, 天狗ノ頭: 2909, 南岳: 3033 };
for (const p of J.places.filter((p) => PK[p.name])) {
  let m = -1, mx = 0, mz = 0;
  for (let k = 0; k < val.length; k++) if (val[k] > m) { const x = x0 + (k % nx) * STEP, z = z0 + Math.floor(k / nx) * STEP; if (Math.hypot(x - p.x, z - p.z) < 25) { m = val[k]; mx = x; mz = z; } }
  console.log(p.name, '公表', PK[p.name], '3 m 格子の最高', m / 10, 'ずれ', Math.round(mx - p.x), Math.round(mz - p.z));
}
const b64 = Buffer.from(zip).toString('base64').match(/.{1,200}/g).map((s) => `'${s}'`).join(' +\n  ');
writeFileSync(OUT, `// 自動生成（scripts/ridge-dem.mjs）。手で直さない
// 岩稜の道の両側 ${R} m の標高（3 m 間隔、0.1 m 単位）。出典：国土地理院（標高タイル DEM1A）
export const RIDGE_DEM = { x0: ${x0}, z0: ${z0}, nx: ${nx}, nz: ${nz}, step: ${STEP}, count: ${count}, runs: ${runs.length}, b64:
  ${b64} };
`);
