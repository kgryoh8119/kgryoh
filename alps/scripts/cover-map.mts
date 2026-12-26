// 空中写真（国土地理院の地理院タイル）の色から、稜線とカールの地面を 6 m 間隔の 4 つの区分に読み分けて、src/sim/covergrid.ts に書く。
// 入るのは区分の番号だけで、写真は入れない（読んだタイルは一時フォルダにだけ置く）。
//   node --experimental-transform-types scripts/cover-map.mts kisokoma [確かめの画像.ppm]
// 区分：0 草、1 低い落葉樹、2 ハイマツ、3 石・砂れき。影で読めない所は、まわりの区分で埋める
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { px, tile } from './kit/gsi.mts';

/** 山域ごとの範囲（北・西・南・東）。UP は、あとから北へ足した行の数（前からある所の読みは変えない） */
const BOX: Record<string, [number, number, number, number]> = { kisokoma: [35.7930, 137.7990, 35.7730, 137.8195] }, UP: Record<string, number> = { kisokoma: 74 };
const [id = 'kisokoma', dbg] = process.argv.slice(2), Z = 17, STEP = 6, [N0, W, So, E] = BOX[id], up = UP[id] ?? 0;
const mpp = (156543.03392 * Math.cos((((N0 + So) / 2) * Math.PI) / 180)) / 2 ** Z;
const [X0, Y00] = px(Z, N0, W), Y0 = Y00 - Math.round((up * STEP) / mpp), [X1, Y1] = px(Z, So, E), iw = Math.ceil(X1 - X0), ih = Math.ceil(Y1 - Y0);
const N = (Math.atan(Math.sinh(Math.PI * (1 - (2 * Y0) / (2 ** Z * 256)))) * 180) / Math.PI, nx = Math.floor((iw * mpp) / STEP), nz = Math.floor((ih * mpp) / STEP);
const { chromium } = createRequire(import.meta.url)('playwright') as typeof import('playwright');
const list: [number, number, string][] = [];
for (let tx = Math.floor(X0 / 256); tx <= Math.floor(X1 / 256); tx++) for (let ty = Math.floor(Y0 / 256); ty <= Math.floor(Y1 / 256); ty++) { const b = await tile('seamlessphoto', Z, tx, ty, 'jpg'); if (b) list.push([tx * 256 - X0, ty * 256 - Y0, b.toString('base64')]); }
const br = await chromium.launch(), page = await br.newPage();
const b64 = await page.evaluate(async ([L, w, h]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  for (const [x, y, d] of L) { const m = new Image(); m.src = `data:image/jpeg;base64,${d}`; await m.decode(); g.drawImage(m, Math.round(x), Math.round(y)); }
  const d = g.getImageData(0, 0, w, h).data; let s = ''; for (let i = 0; i < d.length; i += 32768) s += String.fromCharCode(...d.subarray(i, i + 32768)); return btoa(s);
}, [list, iw, ih] as const);
await br.close();
const D = Buffer.from(b64, 'base64'), P = iw * ih, lum = new Float32Array(P);
for (let i = 0; i < P; i++) lum[i] = 0.3 * D[i * 4] + 0.59 * D[i * 4 + 1] + 0.11 * D[i * 4 + 2];
const blur = (a: Float32Array, r: number) => { const b = new Float32Array(P), c = new Float32Array(P), cl = (v: number, n: number) => Math.min(n - 1, Math.max(0, v)); for (let j = 0; j < ih; j++) { let v = 0; for (let i = -r; i <= r; i++) v += a[j * iw + cl(i, iw)]; for (let i = 0; i < iw; i++) { b[j * iw + i] = v / (2 * r + 1); v += a[j * iw + cl(i + r + 1, iw)] - a[j * iw + cl(i - r, iw)]; } } for (let i = 0; i < iw; i++) { let v = 0; for (let j = -r; j <= r; j++) v += b[cl(j, ih) * iw + i]; for (let j = 0; j < ih; j++) { c[j * iw + i] = v / (2 * r + 1); v += b[cl(j + r + 1, ih) * iw + i] - b[cl(j - r, ih) * iw + i]; } } return c; };
const near = blur(lum, 28), l3 = blur(lum, 1), sq = blur(lum.map((v, i) => (v - l3[i]) ** 2), 5);
const cells = new Uint8Array(nx * nz), sure = new Float32Array(nx * nz);
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
  const a = Math.round((i * STEP) / mpp), b = Math.round((j * STEP) / mpp), n = [0, 0, 0, 0, 0], R = 3;
  for (let q = -R; q <= R; q++) for (let p = -R; p <= R; p++) {
    const k = Math.min(ih - 1, Math.max(0, b + q)) * iw + Math.min(iw - 1, Math.max(0, a + p)), r = D[k * 4], g = D[k * 4 + 1], bl = D[k * 4 + 2], mx = Math.max(r, g, bl), sat = (mx - Math.min(r, g, bl)) / Math.max(1, mx), L = lum[k];
    const rel = L / Math.max(30, near[k]);
    if (L < 42) n[4]++;
    else if (g >= r * 0.985 && g > bl * (L < 90 ? 1.1 : 1.06)) n[2]++;
    else if (bl > r * 1.02 && L < 135) n[4]++;
    else if (sat < 0.24 && (L > 118 || (rel > 1.12 && L > 85))) n[3]++;
    else if (sat < 0.2) n[4]++;
    else { const rough = Math.sqrt(sq[k]) / Math.max(40, l3[k]), hot = (r - g) / Math.max(1, r); if (rough > 0.12 || (hot > 0.16 && sat > 0.52) || rel < 0.78) n[1]++; else n[0]++; }
  }
  const T = (2 * R + 1) ** 2, c = j * nx + i; let m = 0; for (let k = 1; k < 4; k++) if (n[k] > n[m]) m = k;
  cells[c] = m; sure[c] = n[4] / T > 0.6 ? 0 : n[m] / T;
}
// 影や新雪で読めない所は、まわりの読めた所の割合で決める（同じ区分が 15 m ほどのかたまりになるように、なめらかな乱数で選ぶ）
const h2 = (a: number, b: number) => { let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663); h = Math.imul(h ^ (h >>> 13), 0x85ebca6b); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const sm = (x: number, z: number) => { const a = Math.floor(x), b = Math.floor(z), u = x - a, v = z - b; return (h2(a, b) * (1 - u) + h2(a + 1, b) * u) * (1 - v) + (h2(a, b + 1) * (1 - u) + h2(a + 1, b + 1) * u) * v; };
const c0 = cells.slice(); let dark = 0;
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
  if (sure[j * nx + i] > 0) continue; dark++;
  const n = [0, 0, 0, 0]; let w = 0;
  for (let R = 4; R <= 40 && w < 30; R += 6) { n.fill(0); w = 0; for (let q = -R; q <= R; q++) for (let p = -R; p <= R; p++) { const a = i + p, b = j + q; if (a < 0 || b < 0 || a >= nx || b >= nz || !(sure[b * nx + a] > 0)) continue; n[c0[b * nx + a]]++; w++; } }
  let r = Math.min(0.999, Math.max(0, (sm(i / 2.6, (j - up) / 2.6) - 0.5) * 1.5 + 0.5)) * Math.max(1, w), k = 0; for (const v of [2, 1, 0, 3]) { k = v; if ((r -= n[v]) < 0) break; } cells[j * nx + i] = k;
}
console.log('影から補った割合', (dark / cells.length).toFixed(2));
const tot = [0, 0, 0, 0]; cells.forEach((v) => tot[v]++); console.log(nx, nz, tot.map((v) => (v / cells.length).toFixed(2)).join(' '));
const out = Buffer.alloc(Math.ceil(cells.length / 4)); cells.forEach((v, i) => { out[i >> 2] |= v << ((i & 3) * 2); });
writeFileSync(new URL('../src/sim/covergrid.ts', import.meta.url), `// scripts/cover-map.mts で作る。6 m 間隔の地面の区分（0 草、1 低い落葉樹、2 ハイマツ、3 石・砂れき）。国土地理院の空中写真の色から読んだもの（写真は入っていない）\nexport const COVER_GRID: Record<string, { lat: number; lon: number; step: number; nx: number; nz: number; b64: string }> = {\n  ${id}: { lat: ${N}, lon: ${W}, step: ${STEP}, nx: ${nx}, nz: ${nz}, b64: '${out.toString('base64')}' },\n};\n`);
if (dbg) { const C = [[214, 190, 120], [230, 130, 40], [30, 90, 40], [235, 235, 235]]; writeFileSync(dbg, Buffer.concat([Buffer.from(`P6 ${nx} ${nz} 255\n`), Buffer.from([...cells].flatMap((v) => C[v]))])); }
