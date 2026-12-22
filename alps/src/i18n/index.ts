// 言葉の切り替え（16-6）。画面に出すときに、日本語の文を辞書（en.json・places.json）で英語に置きかえる。
// ゲームの中の処理（地点の名前で探すなど）は日本語のまま動くので、どの言葉でも結果は同じ。
// 辞書の {} は入れかわる所。英語では {0} {1} … で順番を入れかえられる
import EN from './en.json';
import PLACES from './places.json';

export type Lang = 'ja' | 'en';
const KEY = 'alps.lang';
export const JA = /[\u3041-\u30ff\u3400-\u9fff\uff01-\uff5e]/;

let cur: Lang | null = null;
export function lang(): Lang {
  if (cur) return cur;
  let v: string | null = null;
  try { v = new URLSearchParams(location.search).get('lang') ?? localStorage.getItem(KEY); } catch { /* 保存を使えない所では日本語 */ }
  return (cur = v === 'en' ? 'en' : 'ja');
}
/** 言葉を変える（画面を読み直す） */
export function setLang(l: Lang) {
  try { localStorage.setItem(KEY, l); } catch { /* 保存できなくても、読み直しまでは変わる */ }
  cur = l;
}

interface Pat { lits: string[]; en: string; n: number }
let exact: Map<string, string> | null = null;
let pats: Pat[] = [];
let words: [string, string][] = [];
const cache = new Map<string, string>();

function load() {
  if (exact) return;
  exact = new Map(Object.entries(PLACES as Record<string, string>));
  const list: Pat[] = [];
  for (const [k, v] of Object.entries(EN as Record<string, string>)) {
    if (!k.includes('{}')) { exact.set(k, v); continue; }
    const lits = k.split('{}');
    list.push({ lits, en: v, n: lits.join('').length });
  }
  // 決まった文字の多いものから当てる
  pats = list.sort((a, b) => b.n - a.n);
  // 知らない文の中でも置きかえてよい言葉：地名と、ひらがなの入らない名詞だけ
  words = [...exact].filter(([k]) => k.length > 1 && k.length <= 16 && (k in PLACES || /^[\u30a1-\u30ff\u3400-\u9fff]+$/.test(k))).sort((a, b) => b[0].length - a[0].length);
}

/** 型に当てはめて、入れかわる所の文字を取り出す。当たらなければ null */
function fit(p: Pat, s: string): string[] | null {
  const L = p.lits, last = L.length - 1;
  if (!s.startsWith(L[0]) || !s.endsWith(L[last]) || s.length < p.n) return null;
  const out: string[] = [];
  let i = L[0].length;
  for (let k = 1; k <= last; k++) {
    const j = k === last ? s.length - L[last].length : L[k] === '' ? i : s.indexOf(L[k], i);
    if (j < i) return null;
    out.push(s.slice(i, j));
    i = j + L[k].length;
  }
  return out;
}
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** 英語の側の {0}・{0:month}（月の名前）・{0:s}（2 以上で s） */
function fill(en: string, a: string[], deep: number): string {
  return en.replace(/\{(\d)(?::(\w+))?\}/g, (_, i, f) => {
    const v = a[+i] ?? '';
    if (f === 'month') return MON[parseInt(v, 10) - 1] ?? v;
    if (f === 's') return parseFloat(v.replace(/,/g, '')) === 1 ? '' : 's';
    return conv(v.trim(), deep + 1);
  });
}
const SEP: Record<string, string> = { '・': ' · ', '、': ', ', '。': '. ', '：': ': ', '（': ' (', '）': ')', '「': '“', '」': '”', '／': ' / ', '→': ' → ', '\n': '\n', '！': '! ', '？': '? ', '〜': '–', '｜': ' | ', '　': ' ' };
const tidy = (s: string) => s.replace(/ {2,}/g, ' ').replace(/ ([,.!?)”:])/g, '$1').replace(/([(“]) /g, '$1').trim();

function conv(s: string, deep = 0): string {
  if (!s || !JA.test(s) && !/[・→〜。、]/.test(s)) return s;
  const hit = exact!.get(s);
  if (hit !== undefined) return hit;
  if (deep > 6) return s;
  let some: string | null = null;
  for (const p of pats) {
    if (p.n > s.length) continue;
    const a = fit(p, s);
    if (!a) continue;
    const t = fill(p.en, a, deep);
    if (!JA.test(t)) return tidy(t);
    // 中に訳せない言葉が残ったら、ほかの型も試す
    some ??= tidy(t);
    if (p.n < 3) break;
  }
  // 区切りで分けて、部分ごとに
  const parts = s.split(/([・、。：（）「」／→\n！？〜｜　])/);
  if (parts.filter((x) => x).length > 1) {
    const t = tidy(parts.map((x) => SEP[x] ?? conv(x.trim(), deep + 1)).join(''));
    if (!JA.test(t)) return t;
    if (!some || residue(t) < residue(some)) some = t;
  }
  // 残りは、知っている言葉だけ置きかえる
  let t = some ?? s;
  for (const [k, v] of words) if (t.includes(k)) t = t.split(k).join(` ${v} `);
  return tidy(t);
}
const residue = (s: string) => (s.match(/[\u3041-\u30ff\u3400-\u9fff]/g) ?? []).length;

/** 日本語の文を英語にする（言葉の設定によらない。テストと、文字の絵で使う） */
export function toEn(s: string): string {
  load();
  const had = cache.get(s);
  if (had !== undefined) return had;
  const [, a, m, b] = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!;
  const r = a + conv(m.replace(/[ \t\n]*\n[ \t\n]*/g, ' ')) + b;
  if (cache.size > 6000) cache.clear();
  cache.set(s, r);
  return r;
}
/** 今の言葉で出す文（キャンバスに書く文字など） */
export const tr = (s: string): string => (lang() === 'en' && JA.test(s) ? toEn(s) : s);

const ATTRS = ['title', 'aria-label', 'placeholder', 'alt'];
function apply(n: Node) {
  if (n.nodeType === 3) {
    const v = n.nodeValue!;
    if (JA.test(v)) { const t = toEn(v); if (t !== v) n.nodeValue = t; }
    return;
  }
  if (n.nodeType !== 1) return;
  const e = n as Element;
  if (e.tagName === 'SCRIPT' || e.tagName === 'STYLE' || e.tagName === 'TEXTAREA' || (e as HTMLElement).dataset?.ja !== undefined) return;
  for (const a of ATTRS) { const v = e.getAttribute(a); if (v && JA.test(v)) e.setAttribute(a, toEn(v)); }
  for (let c = e.firstChild; c; c = c.nextSibling) apply(c);
}
/** 画面の文字を訳し続ける（英語のときだけ） */
export function installLang(root: HTMLElement = document.body) {
  document.documentElement.lang = lang();
  if (lang() !== 'en') return;
  document.body.classList.add('en');
  document.title = toEn(document.title);
  apply(root);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(apply);
      else if (m.type === 'characterData') { if (!(m.target.parentElement?.closest('[data-ja]'))) apply(m.target); }
      else apply(m.target);
    }
  }).observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
