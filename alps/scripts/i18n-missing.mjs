// まだ英語になっていない文の一覧を出す。使い方: npx tsx scripts/i18n-missing.mjs [ファイル名の一部…]
import { extract, JA } from './i18n-extract.mjs';
import { toEn } from '../src/i18n/index.ts';
import { noKeys } from '../src/i18n/keys.ts';

/** 訳さない文：地形の絵の計算式、街の看板・板に書く字（日本の山の景色なので日本語のまま）、開発の人への知らせ */
export const SKIP_FILE = /^render\/(?!labels|huts|lamps)|^sim\/(hutgsi|stardata)\.ts$/;
export const SKIP = (p) => /^🌐 |^言葉 \/ /.test(p) || /vec3|gl_|#include|OSM way|smoothstep/.test(p) || /^[ぁ-ん]+$/.test(p) && p.length > 3 && /やま$|だけ$|さん$|みみ$/.test(p);
export function missing(want = []) {
  const seen = new Set(), out = [];
  for (const [f, l] of extract((r) => !SKIP_FILE.test(r) && (!want.length || want.some((w) => r.includes(w))))) for (const p of l) {
    if (seen.has(p) || SKIP(p)) continue;
    seen.add(p);
    // スマホでは「（K キー）」などを外して出すので、外した形も確かめる
    for (const q of new Set([p, noKeys(p)])) if (JA.test(toEn(q.replaceAll('{}', '7')))) out.push([f, q]);
  }
  return out;
}
if (process.argv[1]?.endsWith('i18n-missing.mjs')) for (const [f, p] of missing(process.argv.slice(2))) console.log(`${f}\t${p}`);
