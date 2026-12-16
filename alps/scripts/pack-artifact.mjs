// claude.ai のアーティファクトとして公開するための形にまとめる（npm run build のあとに）
//   node scripts/pack-artifact.mjs [出力フォルダ]
// アーティファクトでは .gz・.glb を配れないので、地形データと人物モデルを base64 の .txt にする。
// ゲームは元のファイルが見つからないとき、同じ名前に .txt を付けたものを読む（src/sim/data.ts の fetchBytes）。
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';

const src = resolve('dist');
const out = resolve(process.argv[2] ?? 'dist-artifact');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'data'), { recursive: true });
mkdirSync(join(out, 'models'), { recursive: true });
copyFileSync(join(src, 'index.html'), join(out, 'index.html'));
const SERVED = /\.(json|html|txt)$/;
for (const dir of ['data', 'models']) {
  for (const f of readdirSync(join(src, dir))) {
    const from = join(src, dir, f);
    if (SERVED.test(f)) copyFileSync(from, join(out, dir, f));
    else writeFileSync(join(out, dir, `${f}.txt`), readFileSync(from).toString('base64'));
    console.log(`${dir}/${f}${SERVED.test(f) ? '' : '.txt'}`);
  }
}
