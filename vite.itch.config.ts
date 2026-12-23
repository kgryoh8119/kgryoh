import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';
import { eventHtml } from './shonan/tools/event-html';
import { META as META_SHONAN } from './shonan/events/shonan2025/meta';
import { META as META_TOKYO } from './shonan/events/tokyo2026/meta';

// itch.io 配布用ビルド（1ファイル版）。GitHub Pages 版と違い、大会名を前面に出さない。
// 東京マラソン財団のプロパティ規定（名称をタイトルに使うアプリ・サイトはライセンス契約が必要）
// への配慮として、表示名をぼかし、非公式であることを明示する。出典の事実記載も
// 「大会公式サイト」程度に留める（~/workspace/pm/marathon-itch-proposal-2026-12-23.md）。
//   EVENT=tokyo2026 npx vite build --config vite.itch.config.ts → dist-itch-tokyo2026/
//   npx vite build --config vite.itch.config.ts                  → dist-itch-shonan2025/
const EVENT = process.env.EVENT ?? 'shonan2025';
const BASE = EVENT === 'tokyo2026' ? META_TOKYO : META_SHONAN;
if (BASE.id !== EVENT) throw new Error(`EVENT=${EVENT} に対応する meta.ts がありません`);

const BLUR: Record<string, { title: string; sub: string }> = {
  tokyo2026: {
    title: '首都マラソン 2026',
    sub: '2026年3月1日（日）都庁〜東京駅前　首都の42.195kmを、公式の時間帯別完走者数と上位500人の記録から再現（約3.7万人）・非公式',
  },
  shonan2025: {
    title: '湘南の海岸マラソン 2025',
    sub: '2025年12月7日（日）大磯〜江の島〜二宮　公式記録16,142人分から再現・非公式',
  },
};
const META = { ...BASE, ...BLUR[EVENT] };

// バンドル内の大会名（meta.ts の title、event.ts の出典など）をぼかした表示に置換する。
// コメント中の大会名は minify で消えるが、念のため文字列として残る分を全部置換する。
const REPLACEMENTS: [string, string][] = [
  ['2026年3月1日（日）都庁〜東京駅前　公式の時間帯別完走者数と上位 500 人の記録から再現（約 3.7 万人）',
   '2026年3月1日（日）都庁〜東京駅前　首都の42.195kmを、公式の時間帯別完走者数と上位500人の記録から再現（約3.7万人）・非公式'],
  ['2025年12月7日（日）大磯〜江の島〜二宮　公式記録 16,142 人分から再現',
   '2025年12月7日（日）大磯〜江の島〜二宮　公式記録16,142人分から再現・非公式'],
  ['東京マラソン財団「東京マラソン 2026」公式サイト', '大会公式サイト'],
  ['東京マラソン 2026', '首都マラソン 2026'],
  ['東京マラソン', '首都マラソン'],
  ['第20回湘南国際マラソン公式サイト（shonan-kokusai.jp：', '大会公式サイト（'],
  ['第20回 湘南国際マラソン', '湘南の海岸マラソン 2025'],
  ['湘南国際マラソン', '湘南の海岸マラソン'],
  // ゲーム内3Dの描画テキスト（canvasテクスチャ。shonan/src/gates.ts / main.ts のkm看板ヘッダ）。
  // スタート柱（TOKYO/MARATHON/2026の3行）・フィニッシュ梁・スターター台・湘南ゲート/スタート台・標語。
  // 柱の 'TOKYO' 単独は gates.ts の1箇所だけ（2026-12-23 grep確認）。梁・台は幅の都合で年を落とす
  // （年は梁の右端と柱に別途描かれている）。
  // フィニッシュ梁（左寄せ・中央にFINISH・右端に2026）は幅の都合で CAPITAL のみ
  ["fillText('TOKYO MARATHON 2026', 300", "fillText('CAPITAL', 300"],
  ['TOKYO MARATHON 2026', 'CAPITAL MARATHON'],
  ['Tokyo Marathon 2026', 'Capital Marathon 2026'],
  ["fillText('TOKYO'", "fillText('CAPITAL'"],
  ['SHONAN INTERNATIONAL MARATHON', 'SHONAN COAST MARATHON'],
  ['Shonan International Marathon', 'Shonan Coast Marathon'],
  ['Take Action, Be Better', 'Run Along the Coast'],
  ['20th  2025', '2025'],
  // 説明文中の公式応援会場名と、記録JSONの出典URL（画面表示はされないが配布物に残さない）
  ['（TOKYO CHEER 2026）', ''],
  ['https://www.shonan-kokusai.jp', '大会公式サイト'],
];
const blurNames: Plugin = {
  name: 'itch-blur-event-names',
  enforce: 'pre',
  transform(code, id) {
    if (!/\.(ts|js|json)(\?|$)/.test(id)) return;
    let out = code;
    for (const [from, to] of REPLACEMENTS) out = out.replaceAll(from, to);
    return out === code ? undefined : out;
  },
};

export default defineConfig({
  root: 'shonan',
  define: { __EVENT_ID__: JSON.stringify(EVENT) },
  plugins: [blurNames, eventHtml(META), viteSingleFile()],
  assetsInclude: ['**/*.glb'],
  resolve: {
    alias: {
      '@event': fileURLToPath(new URL(`./shonan/events/${EVENT}/event.ts`, import.meta.url)),
      '@ortho': fileURLToPath(new URL(EVENT === 'shonan2025' ? './shonan/data/ortho' : `./shonan/data/${EVENT}/ortho`, import.meta.url)),
    },
  },
  build: { target: 'es2022', outDir: `../dist-itch-${EVENT}`, emptyOutDir: true, chunkSizeWarningLimit: 8000 },
});
