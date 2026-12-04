import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 湘南国際マラソン 2025 再現シミュレーション（shonan/）。ゲーム本体とは別の単体ページ。
// npm run shonan:dev / npm run shonan:build → dist-shonan/index.html（データ込みの 1 ファイル）
export default defineConfig({
  root: 'shonan',
  plugins: [viteSingleFile()],
  build: { target: 'es2022', outDir: '../dist-shonan', emptyOutDir: true, chunkSizeWarningLimit: 8000 },
});
