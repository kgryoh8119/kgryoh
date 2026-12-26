// 見る場所（regions/<id>/views.ts）の画面を撮って、1 枚に並べる。先に npx vite build。
//   npm run kit:shots -- kisokoma shots/a.png                    views の全部（when の季節と時刻）
//   npm run kit:shots -- kisokoma shots/a.png hotel,top --when winter@8,autumn@16
//   npm run kit:shots -- kisokoma shots/a.png --base <前の dist>  前と今を左右に並べ、色の差も出す（look.mjs と同じ線：平均 2.5・大きく違うマス 3%）
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { kitOf } from '../../src/sim/kit/index.ts';
import { REGIONS } from '../../src/sim/regions.ts';
import { heightAt } from '../../src/sim/terrain.ts';
import { terrain, xz } from './load.mts';
const req = createRequire(import.meta.url), { chromium } = req('playwright') as typeof import('playwright'), { PNG } = req('pngjs') as { PNG: { sync: { read(b: Buffer): { width: number; height: number; data: Uint8Array } } } };

const A = process.argv.slice(2), opt = (n: string) => { const i = A.indexOf(n); return i < 0 ? undefined : A.splice(i, 2)[1]; };
const when = opt('--when'), baseDir = opt('--base'), root = opt('--root') ?? 'dist', [id, file, ids] = A;
const k = kitOf(id ?? '');
if (!k || !file) { console.error('使い方：kit:shots -- <山域> <画像> [id,id…] [--when 季節@時,…] [--base 前の dist]'); process.exit(2); }
const W = 640, H = 360, t = terrain(id);
const V = k.views.filter((v) => !ids || ids.split(',').includes(v.id)).flatMap((v) => (when ? when.split(',').map((w) => ({ season: w.split('@')[0], hour: +w.split('@')[1] })) : v.when).map((w) => ({ v, ...w }))).sort((a, b) => `${a.season}${a.hour}${a.v.place}`.localeCompare(`${b.season}${b.hour}${b.v.place}`));
const pt = (q: readonly [number, number, number]) => { const p = xz(t.meta, q); return { ...p, y: heightAt(t, p.x, p.z) + q[2] }; };
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
async function shoot(dir: string): Promise<Buffer[]> {
  const R = resolve(dir); if (!existsSync(join(R, 'index.html'))) throw new Error(`${R} に組み立てた物がない（npx vite build）`);
  const server = createServer((q, res) => { const p = join(R, decodeURIComponent(new URL(q.url!, 'http://x').pathname).replace(/\/$/, '/index.html')); if (!p.startsWith(R) || !existsSync(p)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': TYPES[extname(p)] ?? 'application/octet-stream' }); res.end(readFileSync(p)); });
  await new Promise<void>((ok) => { server.listen(0, () => ok()); });
  const page = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage(), out: Buffer[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => { localStorage.setItem('alps-fx', 'off'); localStorage.setItem('alps-tutorial', 'skipped'); });
  await page.goto(`http://localhost:${(server.address() as { port: number }).port}/`);
  await page.waitForFunction('window.__alps?.world', null, { timeout: 120000 });
  if (id !== REGIONS[0].id) { await page.evaluate(`window.__alps.region(${JSON.stringify(id)})`); await page.waitForTimeout(4000); }
  let last = '';
  for (const { v, season, hour } of V) {
    const key = `${v.place}${season}${hour}`;
    if (key !== last) { if (!(await page.evaluate(`window.__alps.check(${JSON.stringify(v.place)}, '${season}', ${hour})`))) throw new Error(`${v.id}：近くの地点「${v.place}」が確認モードにない`); await page.addStyleTag({ content: 'body > *:not(canvas), body > *:not(canvas) * { visibility: hidden !important }' }); await page.waitForTimeout(6000); last = key; }
    // 遠くを見る所は、見る先を目の前 45 m に置く（まん中が山の中に入らないように）
    const a = pt(v.from), b = pt(v.to), D = Math.hypot(b.x - a.x, b.z - a.z, b.y - a.y), f = Math.min(1, 45 / D), dx = (b.x - a.x) * f, dz = (b.z - a.z) * f, dy = (b.y - a.y) * f, q = Math.hypot(dx, dz);
    await page.evaluate(`{ const c = window.__alps.view.cam; c.focus.x = ${a.x + dx}; c.focus.z = ${a.z + dz}; c.focus.y = ${a.y + dy}; c.yaw = ${Math.atan2(dx, dz)}; c.pitch = ${Math.atan2(-dy, q)}; c.dist = ${Math.hypot(q, dy)}; }`);
    await page.waitForTimeout(2600); out.push(await page.screenshot());
  }
  await page.context().close(); server.close(); return out;
}
const small = (buf: Buffer) => { const g = PNG.sync.read(buf), o: number[] = []; for (let y = 0; y < 18; y++) for (let x = 0; x < 32; x++) { const s = [0, 0, 0]; let n = 0; for (let j = y * 20; j < y * 20 + 20; j++) for (let i = x * 20; i < x * 20 + 20; i++) { const p = (j * g.width + i) * 4; for (let c = 0; c < 3; c++) s[c] += g.data[p + c]; n++; } o.push(...s.map((q) => q / n)); } return o; };
const now = await shoot(root), old = baseDir ? await shoot(baseDir) : null; let bad = 0;
const SE: Record<string, string> = { spring: '春', rainy: '梅雨', summer: '夏', autumn: '秋', winter: '冬' };
const cells = V.map(({ v, season, hour }, i) => {
  let d = '';
  if (old) { const a = small(old[i]), b = small(now[i]); let sum = 0, big = 0; for (let j = 0; j < a.length; j += 3) { const e = (Math.abs(a[j] - b[j]) + Math.abs(a[j + 1] - b[j + 1]) + Math.abs(a[j + 2] - b[j + 2])) / 3; sum += e; if (e > 20) big++; } const m = sum / 576, p = (big / 576) * 100, ng = m > 2.5 || p > 3; if (ng) bad++; d = `　差 ${m.toFixed(2)}・大きく違う所 ${p.toFixed(1)}%`; console.log(`${ng ? '×' : '○'} ${v.id} ${SE[season]}${hour}時${d}`); }
  const im = (b: Buffer) => `<img src="data:image/png;base64,${b.toString('base64')}">`;
  return `<div>${old ? im(old[i]) : ''}${im(now[i])}<p>${v.id}　${v.name}　${SE[season]}${hour}時${d}</p></div>`;
});
const cols = old ? 2 : Math.min(3, V.length), page = await (await browser.newContext({ viewport: { width: cols * (old ? 804 : 520) + 8, height: 100 } })).newPage(), out = resolve(file);
await page.setContent(`<style>body{margin:4px;display:grid;grid-template-columns:repeat(${cols},max-content);gap:4px;font:13px sans-serif;background:#fff}img{width:${old ? 400 : 516}px;display:inline-block}p{margin:0 0 4px}</style>${cells.join('')}`);
mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, await page.screenshot({ fullPage: true })); await browser.close();
console.log(`${out}　${V.length} か所${old ? `、見た目の違い ${bad}` : ''}、エラー ${errors.length}${errors.length ? `：${errors[0]}` : ''}`);
process.exit(bad || errors.length ? 1 : 0);
