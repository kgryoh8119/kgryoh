// README の「確か・推定」の表を、山の表（regions/<id>/ の items と huts）から作る。
//   npm run kit:readme            README.md の <!-- kit:<id> --> 〜 <!-- /kit:<id> --> の間を書き直す
//   npm run kit:readme -- --check 書き直しがいるかだけを見る
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { KITS } from '../../src/sim/kit/index.ts';
import { proofTable } from '../../src/sim/kit/proof.ts';
import type { Kit } from '../../src/sim/kit/format.ts';
import { SOURCES } from '../../src/sim/evidence.ts';

const FILE = new URL('../../README.md', import.meta.url), cell = (s: string) => s.replace(/\|/g, '｜').replace(/\n/g, ' ') || '—';
const short = (s: string) => s.replace(/（.*/, '').replace('国土地理院の', '').trim();
export function table(k: Kit): string {
  const head = `（この表は \`regions/${k.region.id}/\` の items と huts から \`npm run kit:readme\` で作る。直すのは README ではなく、もとの表のほう）`;
  return [head, '', '| もの | 確かなこと | 推定 | 場所の誤差 | もと |', '|---|---|---|---|---|', ...proofTable(k).map((r) => `| ${cell(r.name)} | ${cell(r.sure)} | ${cell(r.guess)} | ±${r.err[0] === r.err[1] ? r.err[0] : r.err.join('〜')} m | ${r.src.map((s) => short(SOURCES[s].label)).join('・')} |`)].join('\n');
}
/** 書き直した README。印のない山は、名前を返す */
export function build(): { old: string; text: string; lost: string[] } {
  const old = readFileSync(FILE, 'utf8'), lost: string[] = []; let text = old;
  for (const k of KITS) { const a = `<!-- kit:${k.region.id} -->`, b = `<!-- /kit:${k.region.id} -->`, i = text.indexOf(a), j = text.indexOf(b); if (i < 0 || j < i) { lost.push(k.region.id); continue; } text = `${text.slice(0, i + a.length)}\n${table(k)}\n${text.slice(j)}`; }
  return { old, text, lost };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { old, text, lost } = build(), check = process.argv.includes('--check');
  for (const id of lost) console.log(`${id}：README に <!-- kit:${id} --> と <!-- /kit:${id} --> がない`);
  if (!check && text !== old) writeFileSync(FILE, text);
  console.log(text === old ? 'README の表は最新' : check ? 'README の表が古い（npm run kit:readme）' : 'README の表を書き直した');
  process.exitCode = lost.length || (check && text !== old) ? 1 : 0;
}
