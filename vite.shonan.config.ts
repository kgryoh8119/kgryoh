import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';

// 大会を選ぶ：EVENT=shonan2025 npm run shonan:build（shonan/events/<id>/event.ts）
const EVENT = process.env.EVENT ?? 'shonan2025';

// 湘南国際マラソン 2025 再現シミュレーション（shonan/）。ゲーム本体とは別の単体ページ。
// npm run shonan:dev / npm run shonan:build → dist-shonan/index.html（データ込みの 1 ファイル）
export default defineConfig({
  root: 'shonan',
  plugins: [viteSingleFile()],
  assetsInclude: ['**/*.glb'], // 中継のヘリのモデル（shonan/assets/heli/）
  resolve: {
    alias: {
      '@event': fileURLToPath(new URL(`./shonan/events/${EVENT}/event.ts`, import.meta.url)),
      // 沿道の航空写真（大会ごと。湘南 2025 は shonan/data/ortho、ほかは shonan/data/<id>/ortho）
      '@ortho': fileURLToPath(new URL(EVENT === 'shonan2025' ? './shonan/data/ortho' : `./shonan/data/${EVENT}/ortho`, import.meta.url)),
    },
  },
  build: { target: 'es2022', outDir: EVENT === 'shonan2025' ? '../dist-shonan' : `../dist-${EVENT}`, emptyOutDir: true, chunkSizeWarningLimit: 8000 },
});
