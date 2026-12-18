// 槍の穂先のまわりだけ、国土地理院の 5 m 間隔の標高（DEM5A：航空レーザ測量）を src/sim/yari-dem5.ts に書き出す
//   node scripts/yari-dem5.mjs
// 出典：国土地理院（標高タイル DEM5A・DEM10B、地理院地図Vector 提供実験の標高点）
// ・遊ぶ範囲の地形（15 m 間隔）は DEM10B から作るので、穂先は丸くならされる。穂先のまわり 200 m 四方だけ、
//   DEM5A をゲームの座標の 2.5 m 間隔に並べ直して持つ（穂先の太さ・尾根の向き・小槍のふくらみがわかる）
// ・DEM5A の欠けた所（岩壁でレーザが地面に届かない所など）は、DEM10B に、まわりの DEM5A との差をなめらかに足して埋める
// ・山頂の位置は、地理院地図の標高点（3180 m）の位置
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';

const CACHE = '.cache/gsi';
const OUT = 'src/sim/yari-dem5.ts';
mkdirSync(CACHE, { recursive: true });

// ゲームの座標（scripts/build-data.mjs と同じ）
const CORE = { lonW: 137.5625, latN: 36.4235, latS: 36.24 };
const LAT0 = (CORE.latN + 36.24) / 2;
const M_LAT = 110950;
const M_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const toLocal = (lon, lat) => [(lon - CORE.lonW) * M_LON, (CORE.latN - lat) * M_LAT];
const fromLocal = (x, z) => [CORE.lonW + x / M_LON, CORE.latN - z / M_LAT];

/** 書き出す範囲（ゲームの座標）：山頂から山荘の側（西南西）へ 20 m ずらした所のまわり ±100 m（穂先の細かい格子より 25 m ほど広く） */
const HALF = 100, STEP = 2.5, SHIFT = [-20, 8];
/** 槍ヶ岳の注記のおよその位置（この近くの 3180 m の標高点を山頂にする） */
const NEAR = { x: 7640, z: 9035 };

const merc = (lon, lat, z) => [((lon + 180) / 360) * 256 * 2 ** z, ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * 256 * 2 ** z];

async function tile(kind, z, x, y, ext) {
  const f = `${CACHE}/${kind}_${z}_${x}_${y}.${ext}`;
  if (!existsSync(f)) {
    for (let t = 0; t < 5; t++) {
      const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/${kind}/${z}/${x}/${y}.${ext}`).catch(() => null);
      if (r && r.ok) { writeFileSync(f, Buffer.from(await r.arrayBuffer())); break; }
      if (r && r.status === 404) { writeFileSync(f, ''); break; }
      await new Promise((res) => setTimeout(res, 800 * (t + 1)));
    }
  }
  return existsSync(f) ? readFileSync(f) : Buffer.alloc(0);
}

/** 標高タイルの値（m）を経緯度で双一次補間。データのない画素が混じるときは NaN */
async function demSampler(kind, z) {
  const tiles = new Map();
  const need = async (tx, ty) => {
    const k = `${tx},${ty}`;
    if (!tiles.has(k)) {
      const buf = await tile(kind, z, tx, ty, 'png');
      tiles.set(k, buf.length ? PNG.sync.read(buf) : null);
    }
    return tiles.get(k);
  };
  const px = async (ix, iy) => {
    const png = await need(Math.floor(ix / 256), Math.floor(iy / 256));
    if (!png) return NaN;
    const o = (((iy % 256) + 256) % 256 * 256 + (((ix % 256) + 256) % 256)) * 4;
    const v = png.data[o] * 65536 + png.data[o + 1] * 256 + png.data[o + 2];
    return v === 8388608 ? NaN : v < 8388608 ? v * 0.01 : (v - 16777216) * 0.01;
  };
  return async (lon, lat) => {
    const [mx, my] = merc(lon, lat, z);
    const fx = mx - 0.5, fy = my - 0.5;
    const ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy;
    const a = await px(ix, iy), b = await px(ix + 1, iy), c = await px(ix, iy + 1), e = await px(ix + 1, iy + 1);
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + e * u * v;
  };
}

// ---- 山頂：地理院地図Vector の標高点（3180 m）
async function summitPoint() {
  const Z = 14;
  const [lon, lat] = fromLocal(NEAR.x, NEAR.z);
  const [mx, my] = merc(lon, lat, Z);
  const X = Math.floor(mx / 256), Y = Math.floor(my / 256);
  let best = null;
  for (let x = X - 1; x <= X + 1; x++) for (let y = Y - 1; y <= Y + 1; y++) {
    const buf = await tile('experimental_bvmap', Z, x, y, 'pbf');
    if (!buf.length) continue;
    const vt = new VectorTile(new Pbf(buf));
    for (const name of Object.keys(vt.layers)) {
      const L = vt.layers[name];
      for (let k = 0; k < L.length; k++) {
        const f = L.feature(k);
        if (f.type !== 1 || Math.round(Number(f.properties.alti)) !== 3180) continue;
        const p = f.loadGeometry()[0][0];
        const gx = (x + p.x / L.extent) / 2 ** Z, gy = (y + p.y / L.extent) / 2 ** Z;
        const plon = gx * 360 - 180, plat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * gy))) * 180) / Math.PI;
        const [px, pz] = toLocal(plon, plat);
        const d = Math.hypot(px - NEAR.x, pz - NEAR.z);
        if (d < 80 && (!best || d < best.d)) best = { x: px, z: pz, lon: plon, lat: plat, d, layer: name, ftCode: f.properties.ftCode };
      }
    }
  }
  if (!best) throw new Error('3180 m の標高点が見つからない');
  return best;
}

const top = await summitPoint();
console.log('山頂（標高点 3180 m）', top.x.toFixed(1), top.z.toFixed(1), `${top.lat.toFixed(6)}N ${top.lon.toFixed(6)}E`, top.layer, top.ftCode);

const dem5 = await demSampler('dem5a_png', 15);
const dem10 = await demSampler('dem_png', 14);
const x0 = Math.round(top.x + SHIFT[0] - HALF), z0 = Math.round(top.z + SHIFT[1] - HALF);
const n = Math.round((2 * HALF) / STEP) + 1;
const h5 = new Float64Array(n * n), h10 = new Float64Array(n * n);
let miss = 0;
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  const [lon, lat] = fromLocal(x0 + i * STEP, z0 + j * STEP);
  h5[j * n + i] = await dem5(lon, lat);
  h10[j * n + i] = await dem10(lon, lat);
  if (Number.isNaN(h5[j * n + i])) miss++;
}
// 欠けた所：DEM5A と DEM10B の差を、まわりからなめらかに（ラプラス方程式で）埋めて DEM10B に足す
const diff = new Float64Array(n * n), known = new Uint8Array(n * n);
let sum = 0, cnt = 0;
for (let k = 0; k < n * n; k++) if (!Number.isNaN(h5[k])) { diff[k] = h5[k] - h10[k]; known[k] = 1; sum += diff[k]; cnt++; }
for (let k = 0; k < n * n; k++) if (!known[k]) diff[k] = sum / cnt;
for (let it = 0; it < 4000; it++) {
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    if (known[k]) continue;
    let s = 0, c = 0;
    if (i > 0) { s += diff[k - 1]; c++; }
    if (i < n - 1) { s += diff[k + 1]; c++; }
    if (j > 0) { s += diff[k - n]; c++; }
    if (j < n - 1) { s += diff[k + n]; c++; }
    diff[k] = s / c;
  }
}
const out = new Int16Array(n * n);
let hmax = -1e9, at = [0, 0];
for (let k = 0; k < n * n; k++) {
  const h = known[k] ? h5[k] : h10[k] + diff[k];
  out[k] = Math.round((h - 3000) * 10);
  if (known[k] && h > hmax) { hmax = h; at = [x0 + (k % n) * STEP, z0 + Math.floor(k / n) * STEP]; }
}
console.log(`格子 ${n}×${n}（${STEP} m）、DEM5A の欠け ${miss} 点（${((miss / (n * n)) * 100).toFixed(1)}%）、DEM5A の最高 ${hmax.toFixed(1)} m（${at[0]}, ${at[1]}）`);
const b64 = Buffer.from(out.buffer).toString('base64');
const lines = b64.match(/.{1,120}/g).map((s) => `  '${s}'`).join(' +\n');
writeFileSync(OUT, `// 自動生成（scripts/yari-dem5.mjs）。手で直さない
// 槍の穂先のまわり ${2 * HALF} m 四方（山頂から西南西に寄せる）の標高。出典：国土地理院（標高タイル DEM5A、欠けた所は DEM10B で補う。地理院地図Vector の標高点）
// 値は 3000 m からの高さ（0.1 m 単位、Int16 のリトルエンディアンを base64 にしたもの）。格子の点は西→東、北→南の順

/** 山頂：地理院地図の標高点 3180 m（${top.lat.toFixed(6)}°N ${top.lon.toFixed(6)}°E）のゲームの座標 */
export const YARI_TOP = { x: ${top.x.toFixed(2)}, z: ${top.z.toFixed(2)}, y: 3180 };

/** 格子の北西の角（ゲームの座標）・間隔・1 辺の点の数・DEM5A の欠けを埋めた点の数 */
export const YARI_DEM5 = { x0: ${x0}, z0: ${z0}, step: ${STEP}, n: ${n}, filled: ${miss} };

export const YARI_DEM5_B64 =
${lines};
`);
console.log('書き出し', OUT, `${(b64.length / 1024).toFixed(1)} KB`);
