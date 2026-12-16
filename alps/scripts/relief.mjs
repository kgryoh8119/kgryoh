// 地形を生成して、陰影図（地表の色分け・登山道）と傾斜図を PNG に書き出す。地形の調整用
// 使い方: node scripts/relief.mjs [出力先フォルダ] [種]
import { writeFileSync, mkdirSync } from 'node:fs';
import { generateTerrain, SURFACES } from '../src/sim/terrain.ts';
import { reliefImage, drawOverlay } from '../src/sim/mapimage.ts';
import { encodePng } from './png.mjs';

const out = process.argv[2] ?? 'shots';
const seed = process.argv[3] ? Number(process.argv[3]) : undefined;
mkdirSync(out, { recursive: true });
const t0 = performance.now();
const t = generateTerrain({ seed });
const ms = performance.now() - t0;

let lo = Infinity, hi = -Infinity;
for (const v of t.h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
console.log(`生成 ${ms.toFixed(0)}ms  格子 ${t.nx}×${t.nz}  標高 ${lo.toFixed(0)}〜${hi.toFixed(0)}m  穂先 ${t.spire.top.toFixed(0)}m`);
for (const p of t.places) console.log(`  ${p.name.padEnd(18, '　')} (${p.x.toFixed(0)}, ${p.z.toFixed(0)}) ${p.y.toFixed(0)}m`);
for (const tr of t.trails) {
  const maxG = Math.max(...tr.pts.map((p) => Math.abs(p.grade)));
  const chain = tr.pts.filter((p) => p.chain).length * 2;
  console.log(`  道 ${tr.name}: ${tr.length.toFixed(0)}m  最大勾配 ${(Math.atan(maxG) * 57.3).toFixed(0)}°  鎖場 約${chain}m`);
}
const hist = {};
for (const s of t.surf) hist[SURFACES[s].name] = (hist[SURFACES[s].name] ?? 0) + 1;
console.log('  地表', Object.entries(hist).map(([k, v]) => `${k} ${(100 * v / t.surf.length).toFixed(1)}%`).join(' / '));
console.log(`  岩陰 ${t.shelters.length} 個`);

const a = reliefImage(t, 'surface');
drawOverlay(a, t);
writeFileSync(`${out}/relief.png`, encodePng(a.w, a.h, a.data));
const b = reliefImage(t, 'slope');
drawOverlay(b, t);
writeFileSync(`${out}/slope.png`, encodePng(b.w, b.h, b.data));
console.log(`→ ${out}/relief.png, ${out}/slope.png`);
