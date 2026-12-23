// 梓川（大正池の上〜横尾）の水面と白い川原の形を、国土地理院のデータから 5 m 間隔で読み、src/sim/azusa-bed.ts に書き出す
//   node scripts/azusa-bed.mjs [--png <見比べ用の画像>]
//   水面：航空レーザ測量の標高（DEM5A）で測れていない所。白い川原：空中写真（2019 年）の明るくて色の薄い所のうち、水面につながる所
// 出典：国土地理院（標高タイル DEM5A、年度別空中写真 2019 年）
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { REGIONS } from '../src/sim/regions.ts';

const CACHE = process.env.GSI_CACHE ?? '.cache/gsi', A = REGIONS.find((r) => r.id === 'alps'), LINE = A.fineLine.line;
mkdirSync(CACHE, { recursive: true });
const M_LAT = 110950, M_LON = 111320 * Math.cos((A.lat0 * Math.PI) / 180);
const STEP = 5, R = 450, X0 = 4800, Z0 = 13980, NX = 1580, NZ = 1384;
const dist = (x, z) => {
  let b = Infinity;
  for (let i = 1; i < LINE.length; i++) { const [ax, az] = LINE[i - 1], ex = LINE[i][0] - ax, ez = LINE[i][1] - az, f = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez))); b = Math.min(b, Math.hypot(ax + ex * f - x, az + ez * f - z)); }
  return b;
};
/** ゲームの座標 → タイルの画素 */
const px = (x, z, zoom) => { const lat = ((A.latN - z / M_LAT) * Math.PI) / 180, n = 256 * 2 ** zoom; return [((A.lonW + x / M_LON + 180) / 360) * n, ((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * n]; };

/** 川の近くで、川原のように明るく写っている屋根と舗装（x, z, 半径） */
const ROOFS = [[5585, 19680, 65], [6412, 19515, 45], [5912, 20055, 70], [6850, 19345, 38], [6705, 19310, 34]];

const inside = new Uint8Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (dist(X0 + i * STEP, Z0 + j * STEP) < R) inside[j * NX + i] = 1;

async function tiles(kind, zoom, pad) {
  const need = new Set(), out = new Map();
  for (let j = 0; j < NZ; j += 4) for (let i = 0; i < NX; i += 4) if (inside[j * NX + i]) for (const [a, b] of [[-pad, -pad], [pad, pad], [pad, -pad], [-pad, pad]]) { const [x, y] = px(X0 + i * STEP + a, Z0 + j * STEP + b, zoom); need.add(`${Math.floor(x / 256)}_${Math.floor(y / 256)}`); }
  const list = [...need]; let k = 0;
  await Promise.all([0, 1, 2, 3].map(async () => {
    while (k < list.length) {
      const id = list[k++], f = `${CACHE}/${kind}_${zoom}_${id}.png`;
      for (let t = 0; t < 5 && !existsSync(f); t++) {
        const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/${kind}/${zoom}/${id.replace('_', '/')}.png`).catch(() => null);
        if (r?.ok) writeFileSync(f, Buffer.from(await r.arrayBuffer())); else if (r?.status === 404) writeFileSync(f, ''); else await new Promise((ok) => setTimeout(ok, 800 * (t + 1)));
      }
      const buf = readFileSync(f); if (buf.length) out.set(id, PNG.sync.read(buf).data);
    }
  }));
  console.log(kind, list.length, '枚（写っている', out.size, '枚）');
  return (x, y) => { const d = out.get(`${Math.floor(x / 256)}_${Math.floor(y / 256)}`); if (!d) return null; const o = ((Math.floor(y) & 255) * 256 + (Math.floor(x) & 255)) * 4; return [d[o], d[o + 1], d[o + 2]]; };
}
const dem = await tiles('dem5a_png', 15, 40), pic = await tiles('nendophoto2019', 16, 40);

let wet = new Uint8Array(NX * NZ), lit = new Uint8Array(NX * NZ), leaf = new Uint8Array(NX * NZ);
const rough = new Float32Array(NX * NZ);
const rgb = new Uint8Array(NX * NZ * 3);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
  const k = j * NX + i;
  if (!inside[k]) continue;
  const x = X0 + i * STEP, z = Z0 + j * STEP, e = dem(...px(x, z, 15));
  if (e && e[0] === 128 && !e[1] && !e[2]) wet[k] = 1;
  const s = [0, 0, 0]; let n = 0;
  for (const a of [-1.7, 0, 1.7]) for (const b of [-1.7, 0, 1.7]) { const c = pic(...px(x + a, z + b, 16)); if (c) { n++; for (let q = 0; q < 3; q++) s[q] += c[q]; } }
  if (!n) continue;
  if (ROOFS.some(([a, b, q]) => Math.hypot(x - a, z - b) < q)) continue;
  const [r, g, b] = s.map((v) => v / n), hi = Math.max(r, g, b), lo = Math.min(r, g, b);
  rgb.set([r, g, b], k * 3);
  // きめの粗さ：まわり 8 m 四方の明るさのばらつき。林は粗く、水と川原はなめらか
  let m1 = 0, m2 = 0, c1 = 0;
  for (let a = -4; a <= 4; a += 2) for (let b = -4; b <= 4; b += 2) { const c = pic(...px(x + a, z + b, 16)); if (c) { const v = (c[0] + c[1] + c[2]) / 3; m1 += v; m2 += v * v; c1++; } }
  rough[k] = Math.sqrt(Math.max(0, m2 / c1 - (m1 / c1) ** 2));
  // 明るさは、林（110〜170）と川原（200〜240）の間の谷で分ける
  if ((r + g + b) / 3 > 186 && hi - lo < 0.2 * hi) lit[k] = 1; else if (rough[k] > 14) leaf[k] = 1;
}
/** 8 近傍でつながる固まりごとに、残すかを決める */
function parts(m, keep) {
  const seen = new Uint8Array(m.length), out = new Uint8Array(m.length);
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    const q = [s]; seen[s] = 1;
    for (let h = 0; h < q.length; h++) for (const d of [-NX - 1, -NX, -NX + 1, -1, 1, NX - 1, NX, NX + 1]) { const n = q[h] + d; if (n >= 0 && n < m.length && m[n] && !seen[n]) { seen[n] = 1; q.push(n); } }
    if (keep(q)) for (const k of q) out[k] = 1;
  }
  return out;
}
const grow = (m, on) => { const o = m.slice(); for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) { const k = j * NX + i; if (m[k] === on) continue; if (m[k - 1] === on || m[k + 1] === on || m[k - NX] === on || m[k + NX] === on) o[k] = on; } return o; };
wet = parts(wet, (q) => q.length >= 8);
let bed = wet.map((v, k) => v | lit[k]);
bed = grow(grow(grow(grow(bed, 1), 1), 0), 0);
for (let k = 0; k < bed.length; k++) bed[k] = (bed[k] | wet[k]) & inside[k];
bed = parts(bed, (q) => q.length > 160 && q.some((k) => wet[k]));
// 中州の林：明るくなく、きめの粗い所が 250 m² より広く固まっていたら、川原にしない
let wood = leaf.map((v, k) => { if (wet[k] || !inside[k]) return 0; let n = 0; for (const d of [-NX - 1, -NX, -NX + 1, -1, 0, 1, NX - 1, NX, NX + 1]) n += leaf[k + d]; return n >= 5 ? 1 : 0; });
wood = parts(wood, (q) => q.length >= 10);
for (let k = 0; k < bed.length; k++) if (wood[k]) bed[k] = 0;
bed = parts(bed, (q) => q.length > 40 && q.some((k) => wet[k]));
// 川原の中の小さな穴（影・水の色）は埋める。林の島は残す
const hole = parts(bed.map((v, k) => (v || !inside[k] ? 0 : 1)), (q) => q.length < 10);
for (let k = 0; k < bed.length; k++) if (hole[k]) bed[k] = 1;

let nw = 0, ng = 0;
const cls = bed.map((v, k) => { const c = wet[k] ? 2 : v ? 1 : 0; if (c === 2) nw++; else if (c) ng++; return c; });
// 詰め方：北西から東へ、列の並び順に「種類（0 岸・1 川原・2 水）と続く長さ」。長さ 27 までは 1 文字（種類 × 28 ＋ 長さ − 1）、それより長ければ 種類 × 28 ＋ 27 のあとに 84 進の 2 文字
const AL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#%&()*+,-./:;<=>?@[]^';
let s = '';
for (let k = 0; k < cls.length;) {
  let n = 1;
  while (k + n < cls.length && cls[k + n] === cls[k] && n < 7055) n++;
  s += n <= 27 ? AL[cls[k] * 28 + n - 1] : AL[cls[k] * 28 + 27] + AL[Math.floor(n / 84)] + AL[n % 84];
  k += n;
}
const rows = s.match(/.{1,180}/g).map((q) => `  '${q}'`).join(' +\n');
writeFileSync('src/sim/azusa-bed.ts', `// 自動生成（scripts/azusa-bed.mjs）。手で直さない
// 梓川（大正池の上〜横尾）の水面と白い川原の形。5 m 間隔。出典：国土地理院（標高タイル DEM5A の測れていない所＝水面、年度別空中写真 2019 年の明るい所＝川原）

/** 格子の北西の角（ゲームの座標）・間隔・点の数・谷の真ん中の線から調べた幅 */
export const AZUSA = { x0: ${X0}, z0: ${Z0}, step: ${STEP}, nx: ${NX}, nz: ${NZ}, r: ${R} };
export const AZUSA_AL = '${AL}';
export const AZUSA_RLE =
${rows};
`);
console.log('水面', nw * 25, 'm² 川原', ng * 25, 'm² 文字', s.length);
const at = process.argv.indexOf('--png');
if (at > 0) {
  const p = new PNG({ width: NX, height: NZ });
  for (let k = 0; k < cls.length; k++) { const c = cls[k], m = c ? 0.45 : 1, o = c === 2 ? [0, 60, 255] : [255, 60, 40]; for (let q = 0; q < 3; q++) p.data[k * 4 + q] = rgb[k * 3 + q] * m + o[q] * (1 - m); p.data[k * 4 + 3] = 255; }
  writeFileSync(process.argv[at + 1], PNG.sync.write(p));
}
