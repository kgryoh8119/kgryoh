// 言葉の切り替え（16-6）。画面に出すときに、日本語の文を辞書（en.json・places.json）で英語に置きかえる。
// ゲームの中の処理（地点の名前で探すなど）は日本語のまま動くので、どの言葉でも結果は同じ。
// 辞書の {} は入れかわる所。英語では {0} {1} … で順番を入れかえられる
import EN from './en.json';
import PLACES from './places.json';
import { noKeys, noKeysEn } from './keys.ts';
import { saveUnits, toUS, units, type Units } from './units.ts';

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
const subs: (() => void)[] = [];
/** 言葉が変わったときに呼ぶ（文字を絵に描いて取っておく所の描き直し） */
export const onLang = (f: () => void) => { subs.push(f); };
/** 言葉を変える。画面の文字はその場で入れかわり、歩いている山行もそのまま続く */
export function setLang(l: Lang) {
  if (l === lang()) return;
  try { localStorage.setItem(KEY, l); } catch { /* 保存できなくても、この画面を閉じるまでは変わる */ }
  cur = l;
  if (l === 'en') turnOn(); else turnOff();
  for (const f of subs) f();
}

interface Pat { lits: string[]; en: string; n: number }
let exact: Map<string, string> | null = null;
let pats: Pat[] = [];
let words: [string, string][] = [];
const cache = new Map<string, string>(), memo = new Map<string, string>();

function load() {
  if (exact) return;
  exact = new Map(Object.entries(PLACES as Record<string, string>));
  const list: Pat[] = [];
  for (const [k, v] of Object.entries(EN as Record<string, string>)) {
    if (!k.includes('{}')) { exact.set(k, v); continue; }
    const lits = k.split('{}');
    list.push({ lits, en: v, n: lits.join('').length });
  }
  // スマホでは「（K キー）」などを外して出すので、外した形でも引けるように
  for (const [k, v] of [...exact]) { const a = noKeys(k); if (a !== k && a && !exact.has(a)) exact.set(a, noKeysEn(v)); }
  // 「夏山（8月上旬）」を「夏山」だけで出す所のために、かっこの前だけの形も覚えておく
  for (const [k, v] of [...exact]) {
    const a = /^([^（]+)（[^（）]*）$/.exec(k), b = /^([^(]+?) ?\([^()]*\)$/.exec(v);
    if (a && b && !exact.has(a[1])) exact.set(a[1], b[1]);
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

/** 型を当てる。きれいに訳せたものがあればそれを、なければ残りのいちばん少ないものを返す */
function byPattern(s: string, deep: number): string | null {
  let some: string | null = null;
  for (const p of pats) {
    if (p.n > s.length) continue;
    const a = fit(p, s);
    if (!a) continue;
    // 「{} 円」のような短い型は、ひとまとまりの言葉にだけ当てる（区切りをまたぐと語順がくずれる）
    if (p.n < 5 && a.some((v) => /[・、。：（）「」／→\n！？]/.test(v))) continue;
    const t = tidy(fill(p.en, a, deep));
    if (!JA.test(t)) return t;
    if (p.n > 3 && (!some || residue(t) < residue(some))) some = t;
  }
  return some;
}
/** つなぐ所に、英語で要る空白を入れる */
const join = (a: string, b: string) => (/[\w,.;:!?)”]$/.test(a) && /^[\w(“¥]/.test(b) ? `${a} ${b}` : a + b);
function conv(s: string, deep = 0): string {
  if (!s || !JA.test(s) && !/[・→〜。、]/.test(s)) return s;
  const hit = exact!.get(s) ?? memo.get(s);
  if (hit !== undefined) return hit;
  if (deep > 6) return s;
  const r = work(s, deep);
  if (memo.size > 8000) memo.clear();
  memo.set(s, r);
  return r;
}
function work(s: string, deep: number): string {
  // 頭の絵文字・記号は、そのまま残す
  const mark = /^([^\w\u3041-\u30ff\u3400-\u9fff\uff01-\uff5e「（・→〜]+)(\S[\s\S]*)$/.exec(s);
  let some = byPattern(s, deep);
  if (some && !JA.test(some)) return some;
  if (mark) { const t = `${mark[1]}${conv(mark[2], deep + 1)}`; if (!JA.test(t)) return t; }
  // 区切りで分けて、辞書にある所をなるべく長くまとめて取る
  const parts = s.split(/([・、。：（）「」／→\n！？〜｜　])/), n = parts.length;
  if (parts.filter((x) => x).length > 1) {
    let t = '';
    for (let i = 0; i < n;) {
      let got = 0;
      if (parts[i].trim()) for (let j = Math.min(n, i + 14); j > i + 1; j--) {
        if (i === 0 && j === n) continue;
        const q = parts.slice(i, j).join('').trim(), v = exact!.get(q) ?? (JA.test(q) ? byPattern(q, deep + 1) : null);
        if (v && !JA.test(v)) { t = join(t, v); got = j; break; }
      }
      if (got) { i = got; continue; }
      t = join(t, SEP[parts[i]] ?? conv(parts[i].trim(), deep + 1));
      i++;
    }
    t = tidy(t);
    if (!JA.test(t)) return t;
    if (!some || residue(t) < residue(some)) some = t;
  }
  // 空白で分けて（天気と気温のように、並べて書いた所）
  if (/\S \S/.test(s)) {
    const t = tidy(s.split(' ').map((x) => conv(x, deep + 1)).join(' '));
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
export const tr = (s: string): string => (lang() === 'en' ? show(s) : s);
/** 英語の画面に出す文：日本語なら訳し、単位の設定に合わせる */
const show = (s: string): string => { const t = JA.test(s) ? toEn(s) : s; return units() === 'us' ? toUS(t) : t; };
/** 高さの数字と単位を分けて出す所（画面の右上） */
export function height(m: number): [string, string] {
  const us = lang() === 'en' && units() === 'us';
  return [Math.round(us ? m * 3.28084 : m).toLocaleString(), us ? 'ft' : 'm'];
}
/** 単位を変える。英語で出しているときは、その場で書きかえる */
export function setUnits(u: Units) {
  if (u === units()) return;
  const en = lang() === 'en';
  if (en) turnOff();
  saveUnits(u);
  if (en) { turnOn(); for (const f of subs) f(); }
}

const ATTRS = ['title', 'aria-label', 'placeholder', 'alt'];
/** 訳す前の文字（日本語に戻すときに使う） */
let was = new WeakMap<Node, Record<string, [ja: string, en: string]>>();
function keep(n: Node, k: string, ja: string, en: string) {
  let r = was.get(n);
  if (!r) was.set(n, (r = {}));
  r[k] = [ja, en];
}
function apply(n: Node) {
  if (n.nodeType === 3) {
    const v = n.nodeValue!;
    if (JA.test(v) || units() === 'us') { const t = show(v); if (t !== v) { keep(n, '', v, t); n.nodeValue = t; } }
    return;
  }
  if (n.nodeType !== 1) return;
  const e = n as HTMLElement;
  if (e.tagName === 'SCRIPT' || e.tagName === 'STYLE' || e.tagName === 'TEXTAREA' || e.dataset?.ja !== undefined) return;
  for (const a of ATTRS) { const v = e.getAttribute(a); if (v && (JA.test(v) || units() === 'us')) { const t = show(v); if (t !== v) { keep(e, a, v, t); e.setAttribute(a, t); } } }
  for (let c = e.firstChild; c; c = c.nextSibling) apply(c);
}
function undo(n: Node) {
  const r = was.get(n);
  if (r) for (const [k, [ja, en]] of Object.entries(r)) {
    if (!k) { if (n.nodeValue === en) n.nodeValue = ja; } else if ((n as Element).getAttribute(k) === en) (n as Element).setAttribute(k, ja);
  }
  for (let c = n.firstChild; c; c = c.nextSibling) undo(c);
}
let eye: MutationObserver | null = null, title = '';
const head = (l: Lang) => { document.documentElement.lang = l; document.body.classList.toggle('en', l === 'en'); };
function turnOn() {
  head('en');
  title = document.title;
  document.title = toEn(title);
  apply(document.body);
  eye = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'childList') { if (!(m.target as Element).closest?.('[data-ja]')) m.addedNodes.forEach(apply); }
      else if (!(m.target.nodeType === 1 ? (m.target as Element) : m.target.parentElement)?.closest('[data-ja]')) apply(m.target);
    }
  });
  eye.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
function turnOff() {
  eye?.disconnect();
  eye = null;
  head('ja');
  document.title = title;
  undo(document.body);
  was = new WeakMap();
}
/** 保存した言葉で始める */
export function installLang() { if (lang() === 'en') turnOn(); else head('ja'); }
export const LANG_LABEL: [Lang, string][] = [['ja', '日本語'], ['en', 'English']];
