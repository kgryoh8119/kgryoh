# マラソン再現シミュレーション — 実装者向け恒常ルール

実在マラソンの3D再現。公開: https://kgryoh8119.github.io/marathon-sim/
手順の正: shonan/PUBLISH.md。

## 禁止
- イベント/スポンサーのロゴ、実在選手の名前・顔・ゼッケン番号を使わない(一般化した人物のみ)。
- 実物根拠(公式記録・写真・地図)なしに造形を推測で作らない。推定は推定と明記。
- 公開(push)はユーザーの明示指示後のみ。実装者は公開しない。イベント名を共有HTMLに直書きしない(meta.tsが単一の正)。

## コマンド
- EVENT=tokyo2026 npm run shonan:build / npm run shonan:build
- npx vitest run tests/shonan-race.test.ts tests/tokyo-realism.test.ts
- npm run shonan:pages / npm run shonan:check / npx tsc --noEmit -p.

## 完了条件の型
- typecheck・関連テスト・pagesビルド・check成功。スクショ撮影はVMで困難なため幾何/数値検証+その旨を明示。
- 報告: 条件ごとの判定/証拠/未確認(実機の見え方・音等)/残課題/コミットハッシュ。
