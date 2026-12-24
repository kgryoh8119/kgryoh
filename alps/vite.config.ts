import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 1 枚の HTML（dist/index.html）にまとめる。サーバーなしでダブルクリックでも遊べる。
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  // 古い iPhone（iOS 15.4〜16.3）の Safari は、クラスの static { } を読めない（three.js が使っている）。safari15 に合わせて書きかえる
  build: { target: 'safari15', outDir: 'dist', chunkSizeWarningLimit: 2000 },
  test: { include: ['tests/*.test.ts'], testTimeout: 30000 },
} as any);
