# スムシティ

日本の街の首長として都市を経営する 3D シミュレーション。TypeScript + Three.js + Vite（Node.js 22）。

## コマンド

- `npm run dev`：開発サーバー
- `npm run typecheck`：型検査
- `npm test`：vitest
- `npm run build`：型検査 → `dist/` に配布物を作る（時間がかかる）
- `npm run verify`：ブラウザでの実操作検証（Playwright と Chromium が要る）

## 進め方

- 変更を終える前に `npm run typecheck` と `npm test` を通す
- 版ごとの変更は `docs/v<版>-<内容>-変更記録.md` に残す

## 学んだこと

<!-- ここから下は自己改善ハーネス（harness/reflect.mjs と /reflect）の提案で育てる -->
