#!/usr/bin/env node
// 大会の取り違えチェック（再発防止）。
// 東京ビルドに湘南の名前・地名・時刻などが、湘南ビルドに東京のものが混ざっていないか、
// 成果物の HTML/JS 全体を走査する。公開前に必ず両大会分を走らせること（shonan/PUBLISH.md）。
//
// 使い方:
//   EVENT=tokyo2026 npm run shonan:build && npm run shonan:build
//   node shonan/tools/check-event-mixup.mjs dist-tokyo2026 dist-shonan
// 分割ビルドでも同じ:
//   node shonan/tools/check-event-mixup.mjs dist-pages-tokyo2026 dist-pages-shonan2025
// 引数の順序は問わない（中身の大会名から判定する）。1 つだけでもよい。
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

// 相手大会のものとして出てはいけない文字列
const FORBIDDEN = {
  tokyo2026: ['湘南', 'Shonan', 'SHONAN', '大磯', '江の島', '二宮', '西湘', '虹ケ浜', 'Take Action', '16,142 人', '第20回', 'プリンスホテル'],
  shonan2025: ['東京マラソン', 'Tokyo Marathon', '都庁', '浅草', '銀座', '門前仲町', '雷門', 'スカイツリー', '10.7km', 'TOKYO CHEER', 'アートタワー'],
};
// 正当な言及として許すもの。追加するときは理由を必ず書くこと。
const ALLOW = [
  // 例: { event: 'tokyo2026', pattern: '湘南', reason: '○○のため正当' },
];
const OWN_TITLE = { tokyo2026: '東京マラソン 2026', shonan2025: '第20回 湘南国際マラソン' };

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (['.html', '.js'].includes(extname(p))) yield p;
  }
}

let failed = false;
const dirs = process.argv.slice(2);
if (!dirs.length) { console.error('使い方: node shonan/tools/check-event-mixup.mjs <dist-dir> [...]'); process.exit(2); }

for (const dir of dirs) {
  const texts = [...files(dir)].map((p) => [p, readFileSync(p, 'utf8')]);
  const all = texts.map(([, t]) => t).join('\n');
  const event = all.includes(OWN_TITLE.tokyo2026) && !all.includes(OWN_TITLE.shonan2025) ? 'tokyo2026'
    : all.includes(OWN_TITLE.shonan2025) && !all.includes(OWN_TITLE.tokyo2026) ? 'shonan2025' : null;
  if (!event) {
    console.error(`✗ ${dir}: 大会を特定できません（両方の大会名があるか、どちらも無い）`);
    failed = true;
    continue;
  }
  // 静的 HTML の見出しが自大会であること・置換し残しが無いこと
  const html = texts.find(([p]) => p.endsWith('index.html'))?.[1] ?? '';
  if (!html.includes(`<title>${OWN_TITLE[event]} 再現シミュレーション</title>`)) {
    console.error(`✗ ${dir}: index.html の <title> が ${OWN_TITLE[event]} になっていません`);
    failed = true;
  }
  if (all.includes('__EVENT_')) {
    console.error(`✗ ${dir}: __EVENT_ の置換し残しがあります`);
    failed = true;
  }
  let hits = 0;
  for (const pattern of FORBIDDEN[event]) {
    if (ALLOW.some((a) => a.event === event && a.pattern === pattern)) continue;
    for (const [p, t] of texts) {
      let i = t.indexOf(pattern);
      while (i >= 0) {
        hits++;
        if (hits <= 20) console.error(`✗ ${dir} (${event}): 「${pattern}」が ${p} にあります …${t.slice(Math.max(0, i - 40), i + pattern.length + 40).replace(/\s+/g, ' ')}…`);
        i = t.indexOf(pattern, i + pattern.length);
      }
    }
  }
  if (hits) failed = true;
  else console.log(`✓ ${dir} (${event}): 相手大会の文字列なし`);
}
process.exit(failed ? 1 : 0);
