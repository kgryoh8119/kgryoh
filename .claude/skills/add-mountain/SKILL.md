---
name: add-mountain
description: 登山ゲーム（alps/）に山を 1 つ足す、または山の道・橋・鎖・小屋を実物に合わせて直すときの手順。測る→書く→組み立てる→検査→見比べ→直す。
---
# 山を足す手順

コマンドは全部 `alps/` で打つ。写真は見るだけ（ゲームにもリポジトリにも入れない）。実物に合わせるのが先で、部品に合わせて実物を曲げない。

## 1. 測る
1. 地形：`regions.ts` の id を決め、`node scripts/build-data.mjs <id>`。道ぞいは `scripts/route-dem.mts` の一覧に道を足して `npx tsx scripts/route-dem.mts`、岩の稜線は `node scripts/ridge-dem.mjs`。
2. 標高：`npm run kit:heights -- <id>`（表の物ぜんぶ）、`npm run kit:heights -- <id> 緯度,経度 …`、頂さがしは `--peak`。
3. 空中写真に重ねる：`npm run kit:overlay -- <id> /tmp/a.png <緯度,経度 か 物の id> <幅 m>`。画像はリポジトリの外だけ。
4. 数える：鎖・橋・道の区間・小屋の数を、記録の写真と地図から数えて region の `counts` に書く。

## 2. 書く（書式は `src/sim/kit/format.ts`、見本は `regions/kisokoma/`）
- `regions/<id>/region.ts`：公表の標高、数えた数、道の線（`lines`）、地点・小屋の設備・コース（`practice`）、天気など（`def`）。
- `items.ts`：1 行に 1 つ。種類・場所・大きさ・季節・確かさ（形と場所）・誤差・出どころ・根拠の文を必ず書く。
  - 場所は、点（`at`）か、道の線のどこ（`line`・`s`・`side`・`o`）か、続けて並べる（`runs`）か、何 m ごと（`every`）か。
  - 根拠の文は「…は記録の写真から。…は推定」と分ける。「推定」の入る文が、README の推定の列になる。
  - 同じ根拠の物は `note: { with: '<id>' }`。
- `huts.ts`：棟ごとの場所・大きさ・向き・正面・床の標高と、開いている期間。
- `views.ts`：見る場所と、見比べる所。季節と時刻も変えて見る（夏の昼だけにしない）。
- `index.ts` に 4 つを並べ、`src/sim/kit/index.ts` の `KITS` に 1 行足す。
- 部品にない置き方だけ `extra.ts`（`place: { at, code }`）。新しい形は `src/render/` に描く。部品の側に山の名前で分ける行を足さない。

## 3. 組み立てる
1. `npx tsc --noEmit`（書きもらしはここで止まる）
2. `npx vite build`
3. `npm run kit:readme`（README に `<!-- kit:<id> -->` と `<!-- /kit:<id> -->` を先に置く）
4. `npx tsx scripts/i18n-missing.mjs </dev/null`（足りない英語だけが出る → `src/i18n/en.json`・`places.json`）

## 4. 検査
1. `npm run check:region -- <id>`（外れだけが 1 行ずつ出る。id なしで全部の山域）
2. `npm run check:region -- <id> --fault`（わざと 5 通り壊して、5 つとも見つかるか）
3. `npx vitest run tests/regionkit.test.ts`、そのあと `npm run test:quick` と `npm run test:courses`

## 5. 見比べ
1. `npm run kit:shots -- <id> shots/<id>.png`（views を 1 枚に）
2. `npm run kit:shots -- <id> shots/<id>-w.png --when winter@8,autumn@16,summer@19`
3. 記録の写真を見ながら、形・色・場所・まわりの環境・季節と光を 1 つずつ見る。
4. ほかの山を変えていないか：`node scripts/look.mjs`、同じ山の前との差は `kit:shots … --base <前の dist>`。

## 6. 直す
- 違いは表（`regions/<id>/`）を直す。直したわけは `fix` に短く書く。
- 3 へ戻る。検査と見比べの両方で直す所がなくなったら、コミットする。
- 報告：済んだ物、推定のまま残った所（README の推定の列）、増えた容量、本人に決めてほしいこと。
