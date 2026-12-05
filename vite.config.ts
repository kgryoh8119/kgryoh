import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';

// 単一の HTML（dist/index.html）と、実在都市の地図データ（dist/maps/*.json。public/maps から複製）を作る。
// 地図はゲーム開始時に選ぶ（src/maps/registry.ts）。
export default defineConfig({
  plugins: [viteSingleFile()],
  assetsInclude: ['**/*.glb'],
  build: { target: 'es2022', chunkSizeWarningLimit: 6000, outDir: 'dist' },
  // 湘南（マラソン再現）のテスト用：大会の設定
  resolve: { alias: { '@event': fileURLToPath(new URL('./shonan/events/shonan2025/event.ts', import.meta.url)) } },
  test: { include: ['tests/*.test.ts'], testTimeout: 30000 },
} as any);
