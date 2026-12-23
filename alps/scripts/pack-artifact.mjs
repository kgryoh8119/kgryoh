// claude.ai のアーティファクトとして公開するための形にまとめる（npm run build のあとに）
//   node scripts/pack-artifact.mjs [出力フォルダ]
// アーティファクトでは .gz・.glb を配れないので、地形データと人物モデルを base64 の .txt にする。
// ゲームは元のファイルが見つからないとき、同じ名前に .txt を付けたものを読む（src/sim/data.ts の fetchBytes）。
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';

const src = resolve('dist');
const out = resolve(process.argv[2] ?? 'dist-artifact');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
copyFileSync(join(src, 'index.html'), join(out, 'index.html'));
// 一覧やリンクの見本の絵（db を使うページは自動で撮られないので、タイトル画面を撮っておいたもの）
try { copyFileSync(join(src, 'thumb.jpg'), join(out, 'thumb.jpg')); } catch { /* なくてもよい */ }
const SERVED = /\.(json|html|txt)$/;
/** フォルダの中を（下のフォルダも）たどって写す */
function pack(dir) {
  mkdirSync(join(out, dir), { recursive: true });
  for (const f of readdirSync(join(src, dir))) {
    const rel = join(dir, f);
    const from = join(src, rel);
    if (statSync(from).isDirectory()) { pack(rel); continue; }
    if (SERVED.test(f)) copyFileSync(from, join(out, rel));
    else writeFileSync(join(out, `${rel}.txt`), readFileSync(from).toString('base64'));
    console.log(`${rel}${SERVED.test(f) ? '' : '.txt'}`);
  }
}
for (const dir of ['data', 'models', 'audio']) pack(dir);
