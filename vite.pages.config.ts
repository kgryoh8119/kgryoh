import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { eventHtml } from './shonan/tools/event-html';
import { META as META_SHONAN } from './shonan/events/shonan2025/meta';
import { META as META_TOKYO } from './shonan/events/tokyo2026/meta';

// GitHub Pages 公開用の分割ビルド。1 ファイル版（vite.shonan.config.ts）は 8〜10MB あり、
// 公開用コネクタの上限（約 4MB/回）に当たるため、データを種類ごとに分けて出す。
//   EVENT=tokyo2026 npx vite build --config vite.pages.config.ts → dist-pages-tokyo2026/
//   npx vite build --config vite.pages.config.ts                  → dist-pages-shonan2025/
// 公開手順と公開前チェックは shonan/PUBLISH.md を参照。
const EVENT = process.env.EVENT ?? 'shonan2025';
const META = EVENT === 'tokyo2026' ? META_TOKYO : META_SHONAN;
if (META.id !== EVENT) throw new Error(`EVENT=${EVENT} に対応する meta.ts がありません`);

// map.json（4〜6MB）を 3 つに割る：建物以外／建物の前半／建物の後半。
// 仮想モジュール id は .json で終わらせない（vite の json プラグインに取られるため .js にする）。
const mapSplit = {
  name: 'map-split', enforce: 'pre' as const,
  resolveId(id: string, importer?: string) {
    if (id.endsWith('/map.json') && importer) return '\0mapsplit:' + path.resolve(path.dirname(importer), id) + '.js';
    if (id.startsWith('\0mappart-')) return id;
  },
  load(id: string) {
    if (id.startsWith('\0mapsplit:')) {
      const p = id.slice(10, -3);
      return `import A from '\0mappart-a:${p}.js';\nimport B from '\0mappart-b:${p}.js';\nimport C from '\0mappart-c:${p}.js';\nexport default { ...A, buildings: [...B, ...C] };`;
    }
    if (id.startsWith('\0mappart-')) {
      const kind = id[9], p = id.slice(11, -3);
      const d = JSON.parse(fs.readFileSync(p, 'utf8'));
      const b = d.buildings ?? [];
      if (kind === 'a') { const { buildings, ...rest } = d; return `export default ${JSON.stringify({ ...rest, buildings: [] })};`; }
      const half = Math.ceil(b.length / 2);
      return `export default ${JSON.stringify(kind === 'b' ? b.slice(0, half) : b.slice(half))};`;
    }
  },
};

export default defineConfig({
  root: 'shonan',
  base: './',
  define: { __EVENT_ID__: JSON.stringify(EVENT) },
  plugins: [eventHtml(META), mapSplit],
  resolve: { alias: {
    '@event': fileURLToPath(new URL(`./shonan/events/${EVENT}/event.ts`, import.meta.url)),
    '@ortho': fileURLToPath(new URL(EVENT === 'shonan2025' ? './shonan/data/ortho' : `./shonan/data/${EVENT}/ortho`, import.meta.url)),
  } },
  assetsInclude: ['**/*.glb'],
  build: { target: 'es2022', outDir: `../dist-pages-${EVENT}`, emptyOutDir: true, assetsInlineLimit: 100000000, chunkSizeWarningLimit: 9000,
    rollupOptions: { output: { advancedChunks: { groups: [
      { name: 'data-map-a', test: /mappart-a/ },
      { name: 'data-map-b', test: /mappart-b/ },
      { name: 'data-map-c', test: /mappart-c/ },
      { name: 'data-ortho', test: /\/ortho\// },
      { name: 'data-results', test: /results_/ },
      { name: 'vendor', test: /node_modules\/three/ },
    ] } } } },
});
