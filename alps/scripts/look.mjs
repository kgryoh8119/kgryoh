// 画面の見た目の点検（指示書 19-1）：確認モードの場所を順に開いて撮り、前に覚えた見た目と比べる。
//   npx vite build && node scripts/look.mjs            比べる（違えば、場所の名前と画像の置き場所を出して終了コード 1）
//   node scripts/look.mjs --update                     いまの見た目を覚え直す（わざと変えたとき。画像を目で見てから）
// 覚えるのは画像ではなく、32×18 に縮めた色だけ（tests/look/base.json）。同じ物なら差は 0.1 以下なので、小屋 1 軒が消えたくらいの違いから知らせる。
// 季節は、冬のあとに夏を開く順番も入れてある（冬の雪が残る不具合があったため）。
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { PNG } = require('pngjs');

const update = process.argv.includes('--update'), out = resolve('shots/look'), BASE = resolve('tests/look/base.json'), root = resolve(process.env.ROOT ?? 'dist');
/** [場所, 季節, 時刻, 見分けの名前]。同じ名前どうしは、同じ見た目でなければならない */
const LIST = [
  ['山頂/槍ヶ岳', 'summer', 9], ['山頂/燕岳', 'summer', 10, 'A'], ['山頂/燕岳', 'winter', 10], ['山頂/燕岳', 'summer', 10, 'A'], ['山頂/奥穂高岳', 'summer', 9],
  ['山小屋/槍ヶ岳山荘', 'summer', 9], ['山小屋/北穂高小屋', 'summer', 9], ['山小屋/涸沢小屋', 'summer', 9], ['山小屋/涸沢ヒュッテ', 'autumn', 10], ['山小屋/鏡平山荘', 'summer', 9],
  ['山小屋/徳澤園', 'summer', 10], ['山小屋/蝶ヶ岳ヒュッテ', 'summer', 9], ['山小屋/燕山荘', 'winter', 11], ['山小屋/燕山荘', 'spring', 11],
];
const W = 32, H = 18;
/** これより違えば「変わった」とみる：1 マスの色の差（0〜255）の平均と、大きく違うマスの割合 */
const MEAN = 2.5, PART = 0.03, BIG = 20;

const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const server = createServer((req, res) => {
  const p = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root) || !existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[extname(p)] ?? 'application/octet-stream' }); res.end(readFileSync(p));
});
await new Promise((ok) => server.listen(0, ok));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
await page.addInitScript(() => { localStorage.setItem('alps-fx', 'off'); localStorage.setItem('alps-tutorial', 'skipped'); });
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForFunction(() => window.__alps?.world, null, { timeout: 120000 });

const small = (buf) => {
  const g = PNG.sync.read(buf), o = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = [0, 0, 0]; let n = 0;
    for (let j = Math.floor((y * g.height) / H); j < ((y + 1) * g.height) / H; j++) for (let i = Math.floor((x * g.width) / W); i < ((x + 1) * g.width) / W; i++) { const k = (j * g.width + i) * 4; for (let c = 0; c < 3; c++) s[c] += g.data[k + c]; n++; }
    o.push(...s.map((v) => Math.round(v / n)));
  }
  return o;
};
const diff = (a, b) => {
  let sum = 0, big = 0;
  for (let i = 0; i < a.length; i += 3) { const d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3; sum += d; if (d > BIG) big++; }
  return { mean: sum / (a.length / 3), part: big / (a.length / 3) };
};
const base = existsSync(BASE) ? JSON.parse(readFileSync(BASE, 'utf8')) : {}, now = {}, same = {};
let bad = 0;
const judge = (what, a, b, file) => {
  if (!b) { console.log(`？ ${what}：前の見た目がない（--update で覚える）`); bad++; return; }
  const d = diff(a, b), ng = d.mean > MEAN || d.part > PART;
  console.log(`${ng ? '×' : '○'} ${what}  差 ${d.mean.toFixed(1)}・大きく違う所 ${(d.part * 100).toFixed(0)}%${ng ? `  → ${file}` : ''}`);
  if (ng) bad++;
};
for (const [i, [name, season, hour, tag]] of LIST.entries()) {
  const ok = await page.evaluate(([n, s, h]) => window.__alps.check(n, s, h), [name, season, hour]);
  if (!ok) { console.log(`× ${name}：場所が見つからない`); bad++; continue; }
  await page.addStyleTag({ content: 'body > *:not(canvas) { visibility: hidden !important } body > *:not(canvas) * { visibility: hidden !important }' });
  await page.waitForTimeout(6500);
  const file = join(out, `${String(i).padStart(2, '0')}.png`), buf = await page.screenshot({ path: file }), key = `${name}・${season}・${hour}時`;
  const v = small(buf);
  if (tag && same[tag]) judge(`${key}（別の季節のあと）`, v, same[tag], file);
  else if (!update) judge(key, v, base[key], file);
  if (tag) same[tag] ??= v;
  now[key] ??= v;
}
if (update) { writeFileSync(BASE, `{\n${Object.entries(now).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}\n`); console.log(`${Object.keys(now).length} か所の見た目を覚えた`); }
await browser.close(); server.close();
console.log(bad ? `見た目の違い ${bad} か所` : '見た目の違いなし');
process.exit(bad ? 1 : 0);
