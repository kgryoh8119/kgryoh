// 画面に出る日本語の文を集める（英語の辞書 src/i18n/en*.ts の漏れを見つける）。
// 使い方: node scripts/i18n-extract.mjs [ファイル名の一部…]  → 文の一覧（{} は入れかわる所）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAst } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const JA = /[\u3041-\u30ff\u3400-\u9fff\uff01-\uff5e]/;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.ts') ? [path.join(d, e.name)] : []));
const unent = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const squash = (s) => unent(s).replace(/\s+/g, ' ').trim();

/** HTML の混ざった文を、画面の文字の切れ目（タグ）で分ける。title などの文字も取り出す */
export function pieces(raw) {
  const out = [];
  if (!/<\/?[a-zA-Z!]|\/>/.test(raw) && !/^[^<]*>/.test(raw)) return [squash(raw)];
  const attrs = /\b(?:title|aria-label|placeholder|alt)="([^"]*)"/g;
  for (let m; (m = attrs.exec(raw)); ) out.push(squash(m[1]));
  out.push(...raw.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '').split(/<[a-zA-Z/!][^>]*>|^[^<>]*">|<[a-zA-Z/][^>]*$/).map(squash));
  return out;
}
/** 山の表（regions/）のうち、画面に出ない所：公表の標高の出どころ、数えた数、見比べる所 */
const QUIET = new Set(['official', 'counts', 'look']);
/** ファイルごとの文 */
export function extract(filter = () => true) {
  const by = new Map();
  for (const f of [...walk(path.join(ROOT, 'src')), ...walk(path.join(ROOT, 'regions'))]) {
    const rel = path.relative(path.join(ROOT, 'src'), f).replace(/^\.\.\//, '');
    if (rel.startsWith('i18n') || !filter(rel)) continue;
    const set = new Set(), kit = rel.startsWith('regions/');
    const visit = (x) => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(visit); return; }
      if (x.type === 'ImportDeclaration' || x.type === 'TSLiteralType') return;
      if (kit && (x.type === 'Property' && (QUIET.has(x.key.name) && x.value.type !== 'Literal' || x.key.name === 'incl') || x.type === 'VariableDeclarator' && QUIET.has(x.id.name))) return;
      // 根拠をほかの物にまかせた物（note: { with }）の名前は、画面に出ない
      if (kit && x.type === 'ObjectExpression' && x.properties.some((q) => q.key?.name === 'note' && q.value.type === 'ObjectExpression')) { x.properties.filter((q) => q.key?.name !== 'name').forEach(visit); return; }
      let t = null;
      if (x.type === 'Literal' && typeof x.value === 'string') t = x.value;
      if (x.type === 'TemplateLiteral') t = x.quasis.map((q) => q.value.cooked).join('{}');
      if (t && JA.test(t)) for (const p of pieces(t)) if (JA.test(p)) set.add(p);
      for (const k in x) if (k !== 'type' && k !== 'start' && k !== 'end') visit(x[k]);
    };
    visit(parseAst(fs.readFileSync(f, 'utf8'), { lang: 'ts' }).body);
    if (set.size) by.set(rel, [...set]);
  }
  if (filter('index.html')) by.set('index.html', [...new Set(pieces(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '')).filter((p) => JA.test(p)))]);
  return by;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const want = process.argv.slice(2);
  for (const [f, l] of extract((r) => !want.length || want.some((w) => r.includes(w)))) { console.log(`## ${f} ${l.length}`); for (const p of l) console.log(p); }
}
