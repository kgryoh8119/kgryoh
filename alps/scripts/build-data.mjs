// 国土地理院のタイルから、ゲームで使う地形データを作る
//   node scripts/build-data.mjs <山域> [--rings]   山域は src/sim/regions.ts の id（alps・takao・tanzawa・tanigawa・fuji）
//   タイルの置き場所は環境変数 GSI_CACHE で変えられる（標準は .cache/gsi）
// 出典：国土地理院（標高タイル DEM10B、地理院地図Vector 提供実験のベクトルタイル）
// 出力（public/data/<山域>/）
//   core.bin   遊ぶ範囲の高さ（15 m 間隔、Uint16 の 0.1 m 単位。src/sim/heightcode.ts で差に詰める）、地物の印（Uint8）、植生（Uint8）
//   core.json  範囲・地点（小屋・山・登山口…）と、練習の山だけ建物の外形（blds）。登山道・林道・車道・川の線は core.bin の最後に詰めて入れる
//   near.bin   遊ぶ範囲のすぐ外 ±13 km の高さ（100 m 間隔、Int16 の m。海は -1。同じく差に詰める）
//   mid.bin    周り ±45 km の高さ（250 m 間隔、同上）
//   far.bin    周り ±170 km の高さ（1 km 間隔、同上）
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
// 標高の詰め方はゲームの読み込みと同じものを使う（Node 22.18 以降は .ts をそのまま読める）
import { packHeights, packLines } from '../src/sim/heightcode.ts';
import { PNG } from 'pngjs';
import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';

import { REGIONS } from '../src/sim/regions.ts';
import { practiceOf } from '../src/sim/practice.ts';

const CACHE = process.env.GSI_CACHE ?? '.cache/gsi';
const id = process.argv.slice(2).find((a) => !a.startsWith('--'));
const CORE = REGIONS.find((r) => r.id === id);
if (!CORE) { console.error(`山域を指定する：${REGIONS.map((r) => r.id).join(' ')}`); process.exit(1); }
const OUT = `public/data/${CORE.id}`;
mkdirSync(CACHE, { recursive: true });
mkdirSync(OUT, { recursive: true });

// 遊ぶ範囲は regions.ts の表
const LAT0 = CORE.lat0 ?? (CORE.latN + CORE.latS) / 2;
const M_LAT = 110950; // 1 度あたりの m（北緯 36° 付近）
const M_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const toLocal = (lon, lat) => [(lon - CORE.lonW) * M_LON, (CORE.latN - lat) * M_LAT];
const fromLocal = (x, z) => [CORE.lonW + x / M_LON, CORE.latN - z / M_LAT];

// ---------------------------------------------------------------- タイル

const tileX = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const tileY = (lat, z) => Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);
const merc = (lon, lat, z) => [((lon + 180) / 360) * 256 * 2 ** z, ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * 256 * 2 ** z];

async function fetchTiles(kind, z, lonW, latS, lonE, latN) {
  const ext = kind.includes('bvmap') ? 'pbf' : 'png';
  const jobs = [];
  for (let x = tileX(lonW, z); x <= tileX(lonE, z); x++) for (let y = tileY(latN, z); y <= tileY(latS, z); y++) jobs.push([x, y]);
  let i = 0;
  const worker = async () => {
    while (i < jobs.length) {
      const [x, y] = jobs[i++];
      const f = `${CACHE}/${kind}_${z}_${x}_${y}.${ext}`;
      if (existsSync(f)) continue;
      for (let t = 0; t < 5; t++) {
        const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/${kind}/${z}/${x}/${y}.${ext}`).catch(() => null);
        if (r && r.ok) { writeFileSync(f, Buffer.from(await r.arrayBuffer())); break; }
        if (r && r.status === 404) { writeFileSync(f, ''); break; } // 海など
        await new Promise((res) => setTimeout(res, 800 * (t + 1)));
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return { kind, z, x0: tileX(lonW, z), x1: tileX(lonE, z), y0: tileY(latN, z), y1: tileY(latS, z), ext };
}

/** DEM タイルをつなげた画像。値は m（データなし・海は NaN） */
function demMosaic(t) {
  const W = (t.x1 - t.x0 + 1) * 256, H = (t.y1 - t.y0 + 1) * 256;
  const d = new Float32Array(W * H).fill(NaN);
  for (let x = t.x0; x <= t.x1; x++) for (let y = t.y0; y <= t.y1; y++) {
    const buf = readFileSync(`${CACHE}/${t.kind}_${t.z}_${x}_${y}.png`);
    if (!buf.length) continue;
    const png = PNG.sync.read(buf);
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
      const o = (j * 256 + i) * 4;
      const v = png.data[o] * 65536 + png.data[o + 1] * 256 + png.data[o + 2];
      d[((y - t.y0) * 256 + j) * W + (x - t.x0) * 256 + i] = v === 8388608 ? NaN : v < 8388608 ? v * 0.01 : (v - 16777216) * 0.01;
    }
  }
  return {
    W, H,
    /** 経緯度で双一次補間 */
    at(lon, lat) {
      const [mx, my] = merc(lon, lat, t.z);
      const fx = mx - t.x0 * 256 - 0.5, fy = my - t.y0 * 256 - 0.5;
      const ix = Math.max(0, Math.min(W - 2, Math.floor(fx))), iy = Math.max(0, Math.min(H - 2, Math.floor(fy)));
      const u = Math.max(0, Math.min(1, fx - ix)), v = Math.max(0, Math.min(1, fy - iy));
      const a = d[iy * W + ix], b = d[iy * W + ix + 1], c = d[(iy + 1) * W + ix], e = d[(iy + 1) * W + ix + 1];
      const vals = [a, b, c, e];
      if (vals.some(Number.isNaN)) {
        const ok = vals.filter((q) => !Number.isNaN(q));
        return ok.length >= 2 ? ok.reduce((s, q) => s + q, 0) / ok.length : NaN;
      }
      return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + e * u * v;
    },
  };
}

// ---------------------------------------------------------------- 遊ぶ範囲の高さ

const RINGS_ONLY = process.argv.includes('--rings');
const pad = 0.01;
console.log(`${CORE.name}：${CORE.dem.kind} z${CORE.dem.z} …`);
const demT = await fetchTiles(CORE.dem.kind, CORE.dem.z, CORE.lonW - pad, CORE.latS - pad, CORE.lonE + pad, CORE.latN + pad);
const dem = demMosaic(demT);
const width = (CORE.lonE - CORE.lonW) * M_LON, depth = (CORE.latN - CORE.latS) * M_LAT;
const nx = Math.floor(width / CORE.cell) + 1, nz = Math.floor(depth / CORE.cell) + 1;
if (!RINGS_ONLY) {
const hdm = new Uint16Array(nx * nz);
// 谷の底がずれている所（大正池は dem_png が湖面より 8 m ほど高い。上高地〜横尾の谷は 2〜10 m 高い）は、航空レーザ測量の 5 m の標高（DEM5A）に差し替える
const fine = [], C5 = CORE.cell, L5 = CORE.fineLine;
/** 谷に沿う帯は、線分ごとの長円に分ける（dist は線分までの距離） */
const caps = !L5 ? [] : L5.line.slice(1).map(([bx, bz], i) => {
  const [ax, az] = L5.line[i], ex = bx - ax, ez = bz - az, lo = (a, b) => Math.floor((Math.min(a, b) - L5.r) / C5) * C5, hi = (a, b) => Math.ceil((Math.max(a, b) + L5.r) / C5) * C5;
  const dist = (x, z) => { const f = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez))); return Math.hypot(ax + ex * f - x, az + ez * f - z); };
  return { x0: lo(ax, bx), x1: hi(ax, bx), z0: lo(az, bz), z1: hi(az, bz), blend: L5.blend, dist, r: L5.r };
});
for (const q of [...caps, ...(CORE.fine ?? [])]) {
  const [w, n] = fromLocal(q.x0, q.z0), [e, s] = fromLocal(q.x1, q.z1);
  const d = demMosaic(await fetchTiles('dem5a_png', 15, w, s, e, n));
  const fx = Math.ceil((q.x1 - q.x0) / CORE.cell) + 1, fz = Math.ceil((q.z1 - q.z0) / CORE.cell) + 1;
  // 測れていない所（水面）は、まわりの低い値から広げて埋める
  let g = new Float32Array(fx * fz), holes = 0;
  for (let j = 0; j < fz; j++) for (let i = 0; i < fx; i++) {
    const x = q.x0 + i * CORE.cell, z = q.z0 + j * CORE.cell;
    if (!q.dist) { const v = d.at(...fromLocal(x, z)); g[j * fx + i] = Number.isNaN(v) && q.holes === 'base' ? dem.at(...fromLocal(x, z)) : v; continue; }
    let sum = 0, n = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const v = d.at(...fromLocal(x + a * 5, z + b * 5)); if (!Number.isNaN(v)) { sum += v; n++; } }
    g[j * fx + i] = n ? sum / n : NaN;
  }
  for (;;) {
    const o = g.slice(); let left = 0;
    for (let j = 0; j < fz; j++) for (let i = 0; i < fx; i++) if (Number.isNaN(g[j * fx + i])) {
      let lo = Infinity;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (i + a >= 0 && j + b >= 0 && i + a < fx && j + b < fz && !Number.isNaN(g[(j + b) * fx + i + a])) lo = Math.min(lo, g[(j + b) * fx + i + a]);
      if (lo < Infinity) { o[j * fx + i] = lo; holes++; } else left++;
    }
    g = o;
    if (!left) break;
  }
  console.log(`DEM5A ${fx}×${fz}（埋めた升 ${holes}）`);
  fine.push({ ...q, g, fx, fz });
}
/** 細かい標高の値と重み（ふちの blend m で、もとの標高へなめらかにつなぐ） */
const fineAt = (x, z, h) => {
  for (const q of fine) {
    let e = Math.min(x - q.x0, q.x1 - x, z - q.z0, q.z1 - z);
    if (e <= 0) continue;
    if (q.dist && (e = q.r - q.dist(x, z)) <= 0) continue;
    const w = Math.min(1, e / q.blend), k = w * w * (3 - 2 * w);
    h += (q.g[Math.round((z - q.z0) / CORE.cell) * q.fx + Math.round((x - q.x0) / CORE.cell)] - h) * k;
  }
  return h;
};
let hmin = 1e9, hmax = -1e9;
for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
  const [lon, lat] = fromLocal(ix * CORE.cell, iz * CORE.cell);
  let h = dem.at(lon, lat);
  if (Number.isNaN(h)) h = 1000;
  h = fineAt(ix * CORE.cell, iz * CORE.cell, h);
  hmin = Math.min(hmin, h); hmax = Math.max(hmax, h);
  hdm[iz * nx + ix] = Math.round(h * 10);
}
console.log(`core ${nx}×${nz}（${(width / 1000).toFixed(1)}×${(depth / 1000).toFixed(1)} km）標高 ${hmin.toFixed(0)}〜${hmax.toFixed(0)} m`);

// ---------------------------------------------------------------- ベクトル（登山道・岩・崖・川・注記）

console.log('ベクトル z14 …');
const bvT = await fetchTiles('experimental_bvmap', 14, CORE.lonW - pad, CORE.latS - pad, CORE.lonE + pad, CORE.latN + pad);
const FLAG = { rock: 1, cliff: 2, earthCliff: 4, water: 8, snowfield: 16, gravel: 32 };
const flags = new Uint8Array(nx * nz);
// 植生（地図記号の点から、いちばん近い記号の種類を広げる）
const VEG = { conifer: 1, broadleaf: 2, haimatsu: 3, waste: 4, sasa: 5 };
const VEG_CODE = { 6322: VEG.conifer, 6321: VEG.broadleaf, 6325: VEG.haimatsu, 6327: VEG.waste, 6326: VEG.sasa };
const vegPts = [];
/** 面（多角形）の中の格子点に印をつける */
const fillPoly = (pts, bit) => {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  for (let iz = Math.max(0, Math.floor(z0 / CORE.cell)); iz <= Math.min(nz - 1, Math.ceil(z1 / CORE.cell)); iz++) {
    for (let ix = Math.max(0, Math.floor(x0 / CORE.cell)); ix <= Math.min(nx - 1, Math.ceil(x1 / CORE.cell)); ix++) {
      const px = ix * CORE.cell, pz = iz * CORE.cell;
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, zi] = pts[i], [xj, zj] = pts[j];
        if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
      }
      if (inside) flags[iz * nx + ix] |= bit;
    }
  }
  for (const [x, z] of pts) mark(x, z, bit);
};
const mark = (x, z, bit) => {
  const ix = Math.round(x / CORE.cell), iz = Math.round(z / CORE.cell);
  if (ix >= 0 && iz >= 0 && ix < nx && iz < nz) flags[iz * nx + ix] |= bit;
};
const markLine = (pts, bit) => {
  for (let i = 1; i < pts.length; i++) {
    const [x0, z0] = pts[i - 1], [x1, z1] = pts[i];
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (CORE.cell * 0.5));
    for (let k = 0; k <= n; k++) mark(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n, bit);
  }
};
/** 線をタイルの内側だけに切る（となりのタイルとの重なりを除く） */
function clipLine(pts, ext) {
  const out = [];
  let cur = [];
  const inside = (p) => p[0] >= 0 && p[0] <= ext && p[1] >= 0 && p[1] <= ext;
  for (let i = 1; i < pts.length; i++) {
    let [a, b] = [pts[i - 1], pts[i]];
    // Liang–Barsky
    let t0 = 0, t1 = 1;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const p = [-dx, dx, -dy, dy], q = [a[0], ext - a[0], a[1], ext - a[1]];
    let ok = true;
    for (let k = 0; k < 4; k++) {
      if (p[k] === 0) { if (q[k] < 0) ok = false; }
      else {
        const r = q[k] / p[k];
        if (p[k] < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
      }
    }
    if (!ok || t0 > t1) { if (cur.length > 1) out.push(cur); cur = []; continue; }
    const s = [a[0] + dx * t0, a[1] + dy * t0], e = [a[0] + dx * t1, a[1] + dy * t1];
    if (!cur.length) cur.push(s);
    cur.push(e);
    if (t1 < 1 || !inside(b)) { if (cur.length > 1) out.push(cur); cur = []; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

/**
 * 建物の外形を、向きのあるいちばん小さい長方形にする：[x, z, 長辺, 短辺（0.1 m 単位）, 長辺の向き（度。x 東・z 南の面で sin/cos）]。
 * 中庭（逆回りの輪）と 9 m² より小さい物は除く。くぼみの多い形は、面積が合うように長方形を縮める
 */
function fitBox(pts) {
  let area = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) area += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  area /= 2;
  if (area < 9) return null;
  let best = null;
  for (let i = 1; i < pts.length; i++) {
    const ex = pts[i][0] - pts[i - 1][0], ez = pts[i][1] - pts[i - 1][1], l = Math.hypot(ex, ez);
    if (l < 0.5) continue;
    const ux = ex / l, uz = ez / l;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of pts) { const a = x * ux + z * uz, b = -x * uz + z * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const A = (a1 - a0) * (b1 - b0);
    if (best && A >= best.A) continue;
    const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;
    best = { A, x: ca * ux - cb * uz, z: ca * uz + cb * ux, L: a1 - a0, W: b1 - b0, ux, uz };
  }
  if (!best) return null;
  let { L, W, ux, uz } = best;
  if (W > L) { [L, W] = [W, L]; [ux, uz] = [-uz, ux]; }
  const k = area / best.A < 0.75 ? Math.sqrt(area / best.A) : 1;
  const deg = ((Math.round((Math.atan2(ux, uz) * 180) / Math.PI) % 180) + 180) % 180;
  return [Math.round(best.x * 10), Math.round(best.z * 10), Math.round(L * k * 10), Math.round(W * k * 10), deg];
}

const segs = { path: [], track: [], road: [], river: [] };
const labels = [];
for (let x = bvT.x0; x <= bvT.x1; x++) for (let y = bvT.y0; y <= bvT.y1; y++) {
  const buf = readFileSync(`${CACHE}/experimental_bvmap_14_${x}_${y}.pbf`);
  if (!buf.length) continue;
  const tile = new VectorTile(new Pbf(buf));
  const toLL = (p, ext) => {
    const mx = (x + p.x / ext) * 256, my = (y + p.y / ext) * 256;
    const n = 256 * 2 ** 14;
    const lon = (mx / n) * 360 - 180;
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * my) / n))) * 180) / Math.PI;
    return toLocal(lon, lat);
  };
  for (const [name, layer] of Object.entries(tile.layers)) {
    for (let k = 0; k < layer.length; k++) {
      const f = layer.feature(k);
      const code = f.properties.ftCode;
      if (name === 'road' || (name === 'river' && (code === 5301 || code === 5201 || code === 5202))) {
        const kind = name === 'river' ? 'river' : code >= 2721 ? 'path' : code >= 2711 ? 'track' : 'road';
        if (name === 'road' && code % 10 === 4) continue; // トンネルの中（27x4）は地面の上に道がない
        for (const ring of f.loadGeometry()) {
          for (const part of clipLine(ring.map((p) => [p.x, p.y]), layer.extent)) {
            segs[kind].push(part.map(([px, py]) => toLL({ x: px, y: py }, layer.extent)));
          }
        }
      } else if (name === 'landformp' && code === 7601) {
        for (const ring of f.loadGeometry()) for (const p of ring) { const [lx, lz] = toLL(p, layer.extent); mark(lx, lz, FLAG.rock); }
      } else if (name === 'landforml' && (code === 7509 || code === 7501 || code === 7502 || code === 7521)) {
        const bit = code === 7521 ? FLAG.earthCliff : code === 7509 ? FLAG.rock | FLAG.cliff : FLAG.cliff;
        for (const ring of f.loadGeometry()) for (const part of clipLine(ring.map((p) => [p.x, p.y]), layer.extent)) markLine(part.map(([px, py]) => toLL({ x: px, y: py }, layer.extent)), bit);
      } else if (name === 'waterarea' || (name === 'landforma' && (code === 7401 || code === 7402))) {
        // 7402 万年雪（雪渓）、7401 砂礫地（河原など）
        const bit = name === 'waterarea' ? FLAG.water : code === 7402 ? FLAG.snowfield : FLAG.gravel;
        for (const ring of f.loadGeometry()) fillPoly(ring.map((p) => toLL(p, layer.extent)), bit);
      } else if (name === 'symbol' && VEG_CODE[code]) {
        for (const ring of f.loadGeometry()) for (const p of ring) {
          if (p.x < 0 || p.y < 0 || p.x > layer.extent || p.y > layer.extent) continue;
          const [lx, lz] = toLL(p, layer.extent);
          vegPts.push([lx, lz, VEG_CODE[code]]);
        }
      } else if (name === 'label' && f.properties.knj) {
        const p = f.loadGeometry()[0][0];
        if (p.x < 0 || p.y < 0 || p.x > layer.extent || p.y > layer.extent) continue;
        const [lx, lz] = toLL(p, layer.extent);
        labels.push({ cat: f.properties.annoCtg, name: f.properties.knj.replace(/\s/g, ''), kana: f.properties.kana ?? '', x: lx, z: lz });
      }
    }
  }
}
for (const k of Object.keys(segs)) console.log(k, segs[k].length);

// 建物の外形（練習の山だけ。登山口の町・駅・茶屋の形に使う）。z14 には大きい建物しか入っていないので z15 から取る。
// ゲームで近づく所だけ：登山口（practice.ts の heads）から 900 m、または山の中（townY より上）の登山道から 90 m 以内
const buildings = [];
if (CORE.id !== 'alps') {
  const t15 = await fetchTiles('experimental_bvmap', 15, CORE.lonW, CORE.latS, CORE.lonE, CORE.latN);
  const heads = practiceOf(CORE.id).heads.map((h) => toLocal(h.lon, h.lat));
  const near = new Set();
  for (const l of segs.path) for (let i = 1; i < l.length; i++) {
    const [ax, az] = l[i - 1], [bx, bz] = l[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 15) || 1;
    for (let k = 0; k <= n; k++) near.add(`${Math.round((ax + ((bx - ax) * k) / n) / 30)},${Math.round((az + ((bz - az) * k) / n) / 30)}`);
  }
  const byPath = (x, z) => { for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (near.has(`${Math.round(x / 30) + i},${Math.round(z / 30) + j}`)) return true; return false; };
  for (let x = t15.x0; x <= t15.x1; x++) for (let y = t15.y0; y <= t15.y1; y++) {
    const buf = readFileSync(`${CACHE}/experimental_bvmap_15_${x}_${y}.pbf`);
    if (!buf.length) continue;
    const layer = new VectorTile(new Pbf(buf)).layers.building;
    for (let k = 0; layer && k < layer.length; k++) {
      const f = layer.feature(k);
      if (f.type !== 3) continue; // 同じ建物が線（type 2）でも入っている
      for (const ring of f.loadGeometry()) {
        // となりのタイルとの重なりは、まん中が入るタイルだけで数える
        const cx = ring.reduce((q, p) => q + p.x, 0) / ring.length, cy = ring.reduce((q, p) => q + p.y, 0) / ring.length;
        if (cx < 0 || cy < 0 || cx >= layer.extent || cy >= layer.extent) continue;
        const b = fitBox(ring.map((p) => {
          const n = 2 ** 15, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + p.y / layer.extent)) / n))) * 180) / Math.PI;
          return toLocal(((x + p.x / layer.extent) / n) * 360 - 180, lat);
        }));
        if (!b) continue;
        const bx = b[0] / 10, bz = b[1] / 10;
        if (bx < 10 || bz < 10 || bx > width - 10 || bz > depth - 10) continue;
        const elev = hdm[Math.round(bz / CORE.cell) * nx + Math.round(bx / CORE.cell)] / 10;
        if ((elev > (CORE.townY ?? 0) && byPath(bx, bz)) || heads.some((h) => Math.hypot(h[0] - bx, h[1] - bz) < 900)) {
          // 壁のない建物（無壁舎 3111：あずまや・ホームの屋根など）は向きに 180 を足して区別する
          if (f.properties.ftCode === 3111) b[4] += 180;
          buildings.push(b);
        }
      }
    }
  }
  console.log('建物', buildings.length);
}

/** 切れた線をつなぐ（端点が 1.5 m 以内なら同じ点） */
function joinLines(lines) {
  const key = (p) => `${Math.round(p[0] / 1.5)},${Math.round(p[1] / 1.5)}`;
  const nbr = (p) => {
    const out = [];
    const bx = Math.round(p[0] / 1.5), bz = Math.round(p[1] / 1.5);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) out.push(`${bx + dx},${bz + dz}`);
    return out;
  };
  const ends = new Map();
  const add = (i, end) => {
    const p = end === 0 ? lines[i][0] : lines[i][lines[i].length - 1];
    const k = key(p);
    if (!ends.has(k)) ends.set(k, []);
    ends.get(k).push([i, end]);
  };
  lines.forEach((_, i) => { add(i, 0); add(i, 1); });
  const deg = (p) => nbr(p).reduce((s, k) => s + (ends.get(k)?.filter(([j, e]) => !used[j] || true).length ?? 0), 0);
  const used = new Uint8Array(lines.length);
  const find = (p, self) => {
    for (const k of nbr(p)) for (const [j, e] of ends.get(k) ?? []) {
      if (used[j] || j === self) continue;
      const q = e === 0 ? lines[j][0] : lines[j][lines[j].length - 1];
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 1.5) return [j, e];
    }
    return null;
  };
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    let line = lines[i].slice();
    // 端の点が分かれ道（3 本以上）なら、そこではつながない
    const extend = (atEnd) => {
      for (;;) {
        const p = atEnd ? line[line.length - 1] : line[0];
        if (deg(p) > 2) return;
        const hit = find(p, -1);
        if (!hit) return;
        const [j, e] = hit;
        used[j] = 1;
        let other = lines[j].slice();
        if ((atEnd && e === 1) || (!atEnd && e === 0)) other.reverse();
        line = atEnd ? line.concat(other.slice(1)) : other.slice(0, -1).concat(line);
      }
    };
    extend(true);
    extend(false);
    out.push(line);
  }
  return out;
}

/** 間引き（Douglas–Peucker） */
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = -1, bd = tol;
    const [ax, az] = pts[a], [bx, bz] = pts[b];
    const L = Math.hypot(bx - ax, bz - az) || 1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (az - pts[i][1]) - (ax - pts[i][0]) * (bz - az)) / L;
      if (d > bd) { bd = d; best = i; }
    }
    if (best >= 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const inCore = (p) => p[0] >= -5 && p[1] >= -5 && p[0] <= width + 5 && p[1] <= depth + 5;
const round = (pts) => pts.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
const lines = {};
for (const kind of ['path', 'track', 'road', 'river']) {
  const j = joinLines(segs[kind]).map((l) => simplify(l, kind === 'river' ? 3 : 1)).filter((l) => l.some(inCore));
  lines[kind] = j.map(round).filter((l) => l.length >= 2);
  // 地図の線が実物とずれる道は、空中写真と細かい標高から読んだ線に置きかえる（番号が合っているかは、両端の近さで確かめる）
  const own = `data/sources/${CORE.id}-lines.json`;
  if (existsSync(own)) for (const [i, pts] of Object.entries(JSON.parse(readFileSync(own, 'utf8'))[kind] ?? {})) {
    const P = pts.map(([la, lo]) => toLocal(lo, la)), L = lines[kind][i], far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (!L || Math.min(Math.max(far(P[0], L[0]), far(P[P.length - 1], L[L.length - 1])), Math.max(far(P[0], L[L.length - 1]), far(P[P.length - 1], L[0]))) > 40) throw new Error(`${own} の ${kind} ${i} が地図の線と合わない`);
    lines[kind][i] = round(P);
  }
  const len = lines[kind].reduce((s, l) => s + l.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0), 0);
  console.log(`${kind}: ${lines[kind].length} 本・${(len / 1000).toFixed(1)} km`);
}

// ---------------------------------------------------------------- 植生の格子

const veg = new Uint8Array(nx * nz);
{
  const B = 200, buckets = new Map();
  for (const v of vegPts) {
    const k = `${Math.floor(v[0] / B)},${Math.floor(v[1] / B)}`;
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(v);
  }
  const R = 260;
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const x = ix * CORE.cell, z = iz * CORE.cell, bx = Math.floor(x / B), bz = Math.floor(z / B);
    let best = R * R, code = 0;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      for (const v of buckets.get(`${bx + dx},${bz + dz}`) ?? []) {
        const d = (v[0] - x) ** 2 + (v[1] - z) ** 2;
        if (d < best) { best = d; code = v[2]; }
      }
    }
    veg[iz * nx + ix] = code;
  }
  const cnt = {};
  for (const c of veg) cnt[c] = (cnt[c] ?? 0) + 1;
  console.log('植生の記号', vegPts.length, '格子', Object.entries(cnt).map(([k, v]) => `${k}:${((v / veg.length) * 100).toFixed(0)}%`).join(' '));
}

// ---------------------------------------------------------------- 地点

// 地図に名前が出ない主な山（緯度・経度は概略。近くの最高点へ寄せる）。練習の山のものは src/sim/practice.ts
const EXTRA = CORE.id !== 'alps' ? [] : [
  { name: '燕岳', cat: 312, lat: 36.4003, lon: 137.7125 },
  { name: '大天井岳', cat: 312, lat: 36.3597, lon: 137.6869 },
  { name: '常念岳', cat: 312, lat: 36.3253, lon: 137.7272 },
  { name: '蝶ヶ岳', cat: 312, lat: 36.2864, lon: 137.7433 },
  { name: '横通岳', cat: 312, lat: 36.3425, lon: 137.7060 },
];
for (const e of EXTRA) {
  if (labels.some((l) => l.name === e.name)) continue;
  const [x, z] = toLocal(e.lon, e.lat);
  labels.push({ cat: e.cat, name: e.name, kana: '', x, z, extra: true });
}
const H = (x, z) => {
  const ix = Math.max(0, Math.min(nx - 1, Math.round(x / CORE.cell))), iz = Math.max(0, Math.min(nz - 1, Math.round(z / CORE.cell)));
  return hdm[iz * nx + ix] / 10;
};
const snapPeak = (l, r) => {
  let best = { x: l.x, z: l.z, h: H(l.x, l.z) };
  for (let dz = -r; dz <= r; dz += CORE.cell) for (let dx = -r; dx <= r; dx += CORE.cell) {
    if (dx * dx + dz * dz > r * r) continue;
    const h = H(l.x + dx, l.z + dz);
    if (h > best.h) best = { x: l.x + dx, z: l.z + dz, h };
  }
  l.x = best.x; l.z = best.z;
};
const KIND = (l) => {
  const n = l.name;
  if (l.cat === 673 || l.cat === 681) {
    if (/避難小屋/.test(n)) return 'shelter';
    if (/小屋|山荘|ヒュッテ|ロッヂ|ロッジ|荘|園/.test(n)) return 'hut';
    return 'landmark';
  }
  if (l.cat === 311 || l.cat === 312) return /尾根|グラード|新道/.test(n) ? 'ridge' : 'peak';
  if (l.cat === 332 || l.cat === 832) return /乗越|坂|ダルミ/.test(n) ? 'col' : /温泉/.test(n) ? 'onsen' : 'rock';
  if (l.cat === 831) return 'onsen';
  if (l.cat === 220 || l.cat === 331) return 'area';
  if (l.cat === 321) return 'pond';
  if (l.cat === 822) return 'fall';
  if (l.cat === 413) return !/トンネル/.test(n) ? 'bridge' : n === '釜トンネル' ? 'landmark' : null;
  if (l.cat === 411) return 'trailname';
  if (l.cat === 322 || l.cat === 323) return 'stream';
  return null;
};
const seen = new Set();
const places = [];
for (const l of labels) {
  const kind = KIND(l);
  if (!kind) continue;
  if (!inCore([l.x, l.z])) continue;
  const key = `${kind}:${l.name}:${Math.round(l.x / 300)}:${Math.round(l.z / 300)}`;
  if (seen.has(key)) continue;
  seen.add(key);
  if (kind === 'peak') snapPeak(l, l.extra ? 350 : 120);
  // 小屋は名前の位置（記号の横）ではなく、近くの登山道の上へ寄せる（ゲームでは道の脇に建てる）
  let snap = null;
  if (kind === 'hut' || kind === 'shelter' || kind === 'landmark' || kind === 'onsen' || kind === 'col' || kind === 'bridge') {
    const lim = kind === 'col' || kind === 'bridge' ? 120 : 240;
    for (const kindL of ['path', 'track', 'road']) for (const line of lines[kindL]) for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i];
      const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1;
      const u = Math.max(0, Math.min(1, ((l.x - ax) * ex + (l.z - az) * ez) / L2));
      const px = ax + ex * u, pz = az + ez * u, d = Math.hypot(px - l.x, pz - l.z);
      if (d < lim && (!snap || d < snap.d)) snap = { x: px, z: pz, d };
    }
    if (snap) { l.lx = l.x; l.lz = l.z; l.x = snap.x; l.z = snap.z; }
  }
  places.push({
    kind, name: l.name, kana: l.kana, x: Math.round(l.x * 10) / 10, z: Math.round(l.z * 10) / 10, y: Math.round(H(l.x, l.z)),
    ...(snap ? { snap: Math.round(snap.d) } : {}),
  });
}
// 同じ名前の山が近くに二つ（810 と 312 の重複など）
for (const p of places) if (p.kind === 'hut' || p.kind === 'shelter') console.log(`  ${p.name} 道へ ${p.snap ?? '—'} m`);
console.log('地点', places.length, Object.entries(places.reduce((a, p) => ((a[p.kind] = (a[p.kind] ?? 0) + 1), a), {})).map((e) => e.join(':')).join(' '));

const LINE_KINDS = ['path', 'track', 'road', 'river'];
const core = {
  ...(CORE.id === 'alps' ? {} : { region: CORE.id }),
  source: '国土地理院（標高タイル DEM10B・地理院地図Vector 提供実験）を加工',
  lonW: CORE.lonW, lonE: CORE.lonE, latN: CORE.latN, latS: CORE.latS, lat0: LAT0, mLat: M_LAT, mLon: M_LON,
  nx, nz, cell: CORE.cell, width, depth, flagBits: FLAG, vegCodes: VEG,
  places, enc: 'pz1', lineKinds: LINE_KINDS,
  ...(buildings.length ? { blds: buildings.flat() } : {}),
};
writeFileSync(`${OUT}/core.json`, JSON.stringify(core));
// 線は文字より詰めた形のほうがずっと小さいので、core.bin の植生のあとに入れる
const bin = Buffer.concat([Buffer.from(packHeights(hdm, nx, nz)), Buffer.from(flags.buffer), Buffer.from(veg.buffer), Buffer.from(packLines(lines, LINE_KINDS))]);
writeFileSync(`${OUT}/core.bin.gz`, gzipSync(bin, { level: 9 }));
console.log('core.bin.gz', (readFileSync(`${OUT}/core.bin.gz`).length / 1e6).toFixed(2), 'MB / core.json', (readFileSync(`${OUT}/core.json`).length / 1e6).toFixed(2), 'MB');
} // RINGS_ONLY

// ---------------------------------------------------------------- 遠景

async function ring(file, z, radiusKm, cellM) {
  const cx = width / 2, cz = depth / 2;
  const [clon, clat] = fromLocal(cx, cz);
  const dLat = (radiusKm * 1000) / M_LAT, dLon = (radiusKm * 1000) / (111320 * Math.cos((clat * Math.PI) / 180));
  const t = await fetchTiles('dem_png', z, clon - dLon, clat - dLat, clon + dLon, clat + dLat);
  const m = demMosaic(t);
  const n = Math.floor((radiusKm * 2000) / cellM) + 1;
  const arr = new Int16Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = cx - radiusKm * 1000 + i * cellM, zz = cz - radiusKm * 1000 + j * cellM;
    const lat = clat - (zz - cz) / M_LAT;
    const lon = clon + (x - cx) / (111320 * Math.cos((lat * Math.PI) / 180));
    const h = m.at(lon, lat);
    arr[j * n + i] = Number.isNaN(h) || h < 0.5 ? -1 : Math.round(h);
  }
  const header = Buffer.from(JSON.stringify({ n, cell: cellM, x0: cx - radiusKm * 1000, z0: cz - radiusKm * 1000, enc: 'pz1' }).padEnd(120, ' '));
  writeFileSync(`${OUT}/${file}`, gzipSync(Buffer.concat([header, Buffer.from(packHeights(arr, n, n))]), { level: 9 }));
  console.log(file, `${n}×${n}`, (readFileSync(`${OUT}/${file}`).length / 1e6).toFixed(2), 'MB');
}
console.log('遠景 …');
await ring('near.bin.gz', 13, 13, 100);
await ring('mid.bin.gz', 11, 45, 250);
await ring('far.bin.gz', 8, 170, 1000);
console.log('完了');
