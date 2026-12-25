// 山小屋の敷地のまわりの細かい地形を、国土地理院の DEM5A（航空レーザ測量・5 m 格子）から作る。
// 槍ヶ岳山荘だけは DEM1A（1 m 格子）から（欠けは DEM5A）。燕山荘は DEM1A がなく、DEM5A も稜線の東側だけ、大天荘は北東の角に DEM5A がないので、
// 欠けた所は DEM10B に、近くの DEM5A との差を、離れるほど小さくして足す（補った所は推定）
//   node scripts/hut-dem5.mjs [キャッシュの置き場所]
// 出力：src/sim/hutdem.ts（小屋ごとに 3 m 間隔の高さ。0.1 m 単位の Int16 を base64 に）
// 15 m 格子（DEM10B）では、稜線の小屋の敷地（ならした平らな所）と、そのすぐ外の崖が消えてしまうため
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const CACHE = process.argv[2] ?? '.cache/gsi';
mkdirSync(CACHE, { recursive: true });
const STEP = 3, FINE = new Set(['槍ヶ岳山荘', '双六小屋', '鏡平山荘', 'ワサビ平小屋']), FILL = new Set(['燕山荘', '大天荘']);
const LAYER = { 5: ['dem5a_png', 15], 1: ['dem1a_png', 17], 10: ['dem_png', 14] };
const core = (r) => JSON.parse(readFileSync(`public/data/${r}/core.json`, 'utf8'));
const META = { alps: core('alps'), tanzawa: core('tanzawa') };
// [名前, 中心の緯度, 経度, 半分の幅（m）, 山域（なければ北アルプス）]。まだ入れていない所は 15 m 格子のまま
const SITES = [
  ['槍ヶ岳山荘', 36.3406, 137.6456, 105], ['北穂高小屋', 36.30372, 137.6528, 66], ['穂高岳山荘', 36.29375, 137.6476, 84],
  ['涸沢ヒュッテ', 36.29375, 137.6629, 84], ['涸沢小屋', 36.29555, 137.66058, 60], ['南岳小屋', 36.3169, 137.6505, 72],
  ['西穂山荘', 36.26545, 137.6177, 66], ['岳沢小屋', 36.27652, 137.64722, 60],
  ['燕山荘', 36.39935, 137.7153, 84],
  // 表銀座と東鎌尾根の 5 軒（2026 年 12 月に見ると、常念山脈の側にも DEM5A がある）
  ['殺生小屋', 36.33869, 137.65065, 72], ['ヒュッテ大槍', 36.33798, 137.65525, 78], ['ヒュッテ西岳', 36.33566, 137.68001, 60],
  ['大天荘', 36.36374, 137.70312, 69], ['大天井ヒュッテ', 36.36288, 137.69564, 57],
  // 常念山脈の 4 軒
  ['常念小屋', 36.33335, 137.72700, 66], ['蝶ヶ岳ヒュッテ', 36.28880, 137.72545, 75], ['大滝山荘', 36.27371, 137.74243, 45], ['前常念岳避難小屋', 36.32297, 137.73826, 36],
  // 双六と西穂の側の 4 軒（西穂山荘は前から）
  ['双六小屋', 36.36940, 137.60170, 66], ['鏡平山荘', 36.34572, 137.60388, 54], ['ワサビ平小屋', 36.31056, 137.59562, 48], ['三俣山荘', 36.39508, 137.59692, 66],
  // 塔ノ岳の山頂の広場
  ['塔ノ岳', 35.45403, 139.16335, 84, 'tanzawa'],
];
const tiles = new Map();
async function tile(L, tx, ty) {
  const [name, Z] = LAYER[L], k = `${name}_${Z}_${tx}_${ty}`;
  if (tiles.has(k)) return tiles.get(k);
  const f = `${CACHE}/${k}.png`;
  if (!existsSync(f)) {
    const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/${name}/${Z}/${tx}/${ty}.png`);
    if (!r.ok && r.status !== 404) throw new Error(`${r.status} ${k}`);
    writeFileSync(f, r.ok ? Buffer.from(await r.arrayBuffer()) : '');
  }
  const b = readFileSync(f);
  const v = b.length ? PNG.sync.read(b).data : null;
  tiles.set(k, v);
  return v;
}
async function px(L, i, j) {
  const d = await tile(L, i >> 8, j >> 8);
  if (!d) return NaN;
  const o = ((j & 255) * 256 + (i & 255)) * 4, x = d[o] * 65536 + d[o + 1] * 256 + d[o + 2];
  return x === 8388608 ? NaN : (x < 8388608 ? x : x - 16777216) * 0.01;
}
async function at(L, lat, lon) {
  const N = 256 * 2 ** LAYER[L][1];
  const fx = ((lon + 180) / 360) * N - 0.5, fy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N - 0.5;
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  return ((await px(L, i, j)) * (1 - u) + (await px(L, i + 1, j)) * u) * (1 - v) + ((await px(L, i, j + 1)) * (1 - u) + (await px(L, i + 1, j + 1)) * u) * v;
}
const out = [];
for (const [name, lat, lon, R, region = 'alps'] of SITES) {
  const J = META[region];
  const x0 = Math.round((lon - J.lonW) * J.mLon - R), z0 = Math.round((J.latN - lat) * J.mLat - R), n = Math.round((2 * R) / STEP) + 1;
  const a = new Int16Array(n * n);
  let holes = 0, five = 0;
  const gap = FILL.has(name) ? [] : null, seen = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const p = [J.latN - (z0 + j * STEP) / J.mLat, J.lonW + (x0 + i * STEP) / J.mLon];
    let h = FINE.has(name) ? await at(1, ...p) : NaN;
    if (Number.isNaN(h)) { h = await at(5, ...p); five++; }
    if (Number.isNaN(h)) holes++;
    if (gap) { const low = await at(10, ...p); if (Number.isNaN(h)) gap.push([i, j, low]); else seen.push([i, j, h - low]); }
    a[j * n + i] = Number.isNaN(h) ? -32768 : Math.round((h - 2500) * 10);
  }
  // 欠けを埋める：近い点ほど重く平均した差を、いちばん近い点からの距離で弱める（14 m で約 1/3）
  for (const [i, j, low] of gap ?? []) {
    let w = 0, q = 0, near = Infinity;
    for (const [a1, b1, d] of seen) { const r = Math.hypot(a1 - i, b1 - j) * STEP, k = 1 / r ** 4; w += k; q += k * d; near = Math.min(near, r); }
    a[j * n + i] = Math.round((low + (q / w) * Math.exp(-near / 14) - 2500) * 10);
  }
  console.log(name, `${n}×${n}`, 'DEM5A の点', five, '欠け', holes);
  const b64 = Buffer.from(a.buffer).toString('base64').match(/.{1,150}/g).map((s) => `'${s}'`).join(' +\n    ');
  out.push(`  { name: '${name}', region: '${region}', x0: ${x0}, z0: ${z0}, n: ${n}, b64:\n    ${b64} },`);
}
writeFileSync('src/sim/hutdem.ts', `// 自動生成（scripts/hut-dem5.mjs）。手で直さない
// 山小屋の敷地のまわりの標高。出典：国土地理院（標高タイル DEM5A。槍ヶ岳山荘は DEM1A、欠けは DEM5A。燕山荘の欠けは DEM10B に近くの差を足した推定）
// 値は 2500 m からの高さ（0.1 m 単位、Int16 のリトルエンディアンを base64 にしたもの。-32768 は欠け）。西→東、北→南の順

/** 格子の間隔（m） */
export const HUT_DEM_STEP = ${STEP};

export const HUT_DEM: { name: string; region: string; x0: number; z0: number; n: number; b64: string }[] = [
${out.join('\n')}
];
`);
