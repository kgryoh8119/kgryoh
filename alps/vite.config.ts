import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 1 枚の HTML（dist/index.html）にまとめる。サーバーなしでダブルクリックでも遊べる。
export default defineConfig({
  base: './',
  // ゲームの版：作った日（遊ばれ方の計測で、どの版のことかを見分ける）
  define: { __BUILT__: JSON.stringify(new Date().toISOString().slice(0, 10)) },
  plugins: [viteSingleFile()],
  build: { target: 'es2022', outDir: 'dist', chunkSizeWarningLimit: 2000 },
  test: { include: ['tests/*.test.ts'], testTimeout: 30000 },
} as any);
