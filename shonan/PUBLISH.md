# 公開と動画（YouTube）

## 1. ページを公開する

### 現在の公開形（GitHub Pages・分割ビルド）

公開先は `kgryoh8119/marathon-sim`（トップ＝大会選択、`tokyo2026/`、`shonan2025/`）。
1 ファイル版は 8〜10MB あり公開用コネクタの上限（約 4MB/回）に当たるため、データを分けた分割ビルドを使う。
設定はリポジトリ直下の `vite.pages.config.ts` に固定してある（公開のたびに作り直さない）。

```bash
npm run shonan:pages   # dist-pages-tokyo2026/ と dist-pages-shonan2025/ を作る
npm run shonan:check   # 大会の取り違えチェック（必須。下記）
```

公開前チェック（全部通ること）:

1. `npm run typecheck` と `npx vitest run tests/shonan-race.test.ts tests/tokyo-realism.test.ts`
2. `npm run shonan:check`：東京の成果物に湘南の名前・地名が、湘南の成果物に東京のものが
   混ざっていないか走査する。**2026-12-12 に「東京を選んだのに読み込み中に湘南と出る」事故があった。**
   原因は共有 `shonan/index.html` に湘南の大会名が直書きされていたことと、
   一般車のジオメトリ結合失敗で初回描画が例外になり、画面が真っ黒のまま止まっていたこと。
   対策として、大会名は `shonan/events/<id>/meta.ts` を単一の情報源としてビルド時に HTML へ入れ、
   大会分岐はビルド時定数（`__EVENT_ID__`）にして相手大会のコードを成果物から消し、このチェックで裏付ける。
3. 両大会を実際に開き、読み込み画面の大会名、時計が進むこと、コンソールエラーが無いことを確認する。
   （ヘッドレスでも可。時計が止まっていたら描画例外を疑う）
4. 反映は変わったファイルだけ（`index.html` と新しいハッシュの `assets/index-*.js`、必要なら `sw.js`）。
   航空写真（`data-ortho-*`）は初回描画後に遅延読み込みするので、初回転送量には入らない。
   `sw.js`（Service Worker）がハッシュ付き部品を端末に残すので、2 回目以降は速い。
   HTML はネットワーク優先なので、公開し直した版が古いまま出ることはない。

### 1 ファイル版

`npm run shonan:build` で、`dist-shonan/index.html` の **1 ファイル**ができる（約 9MB。地図・記録・動きのデータもすべて中に入っている）。
サーバの設定は要らず、置くだけで動く。東京は `EVENT=tokyo2026 npm run shonan:build` → `dist-tokyo2026/index.html`。

### GitHub Pages（無料）
1. GitHub に公開用のリポジトリ（例 `shonan-marathon-sim`）を作る。
2. `dist-shonan/index.html` を、そのリポジトリの一番上に `index.html` として置いて push。
3. リポジトリの Settings → Pages → Branch を `main` / `/(root)` にして Save。
4. 数分で `https://<ユーザー名>.github.io/shonan-marathon-sim/` で見られる。

### Cloudflare Pages（無料・速い）
1. Cloudflare のダッシュボード → Workers & Pages → Create → Pages → **Upload assets**。
2. `dist-shonan` フォルダをそのままドラッグ＆ドロップ → Deploy。
3. `https://<名前>.pages.dev/` で見られる。後で独自ドメインにもできる。

### 置く前に確かめること
- 画質はスマホで自動的に「軽い」になる（右の欄の一番下で変えられる）。小さい画面では右上の ☰ でメニューを出す。
- 最初に開いたとき「非公式の再現・推定を含む」の注意書きが出る（一度閉じるとそのブラウザでは出ない）。
- 「データと推定について」に出典が並ぶ。消さないこと（国土地理院・OpenStreetMap は出典を書くのが利用の条件）。

## 2. 動画を作る

### かんたん：ブラウザで録画
「🎬 ハイライト」（約 2 分半の台本どおりのカメラ）や「📺 中継モード」を出し、「● 録画」。音を入れるなら先に「🔇 音を出す」。
WebM で保存される（実時間で録るので、機械が遅いとカクつく）。

### きれいに：1 コマずつ書き出す（4K・60fps）
```bash
npm run shonan:build
npx playwright install chromium        # 初回だけ
node shonan/tools/export_video.cjs --out highlight_4k.mp4 --headed
```
- ページの時計を 1/60 秒ずつ進めて 1 コマずつ撮るので、遅い機械でも滑らかになる（その分、時間はかかる。GPU のある PC で 4K なら 1 コマ 0.1〜0.5 秒ほど）。
- 音はあとでまとめて作り（同じ音の仕組みを、画面のコマの時刻に合わせて）、映像に重ねる。
- 例：`--w 1920 --h 1080 --fps 30`（フル HD）、`--hash "tv=1&t=9:30" --dur 120`（中継モードを 2 分）、`--no-caption`（テロップなし）。
- `ffmpeg` が要る。

### YouTube に上げるとき
- **タイトル例**：「【3D再現】第20回 湘南国際マラソン 1万6千人の42.195km（非公式シミュレーション）」
- **説明欄**に入れること：
  - 非公式であること、主催者と関係ないこと、公式記録と地図からの推定を多く含むこと。
  - 出典：公式記録（大会の記録サイト）、地図・標高：国土地理院（地理院タイル）、店の名前：© OpenStreetMap contributors、走る動き：CMU Graphics Lab Motion Capture Database。
- 大会のロゴ・スポンサーのロゴは入れていない。サムネイルにも使わない。
- 音楽を足すときは、YouTube オーディオライブラリなど使ってよい音源から。
- 自分の追体験の動画は、自分の記録だけを使う（他の人の記録を名前と結びつけない）。
