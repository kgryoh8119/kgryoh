// 気象庁「過去の気象データ」から、本物の天気の記録（public/data/wx/<山域>.bin.gz）を作る
//   node scripts/jma-wx.mjs <落としたファイルのフォルダ> [山域]
//   山域を書くと、その山域だけを作る。上空のファイルがなければ、同じ上空を使うほかの山域の記録（copy）から写す
// ・ふもと：https://www.data.jma.go.jp/risk/obsdl/ の CSV（時別値：気温・降水量・日照時間・風向風速・相対湿度）を *.csv で置く
// ・上空：https://www.data.jma.go.jp/stats/etrn/upper/ の「日ごとの値」700 hPa（輪島・館野）を u<地点>-<年>-<月>-<時>.html で置く
// 取りに行くのは手でも、間隔をあけた少ない回数の自動でもよいが、「自動化ツール等による過度のアクセスはお控えください」（気象庁）を守る
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const dir = process.argv[2], FROM = '2022-01-01', TO = '2026-11-30', H = 3600e3, T0 = Date.parse(`${FROM}T00:00:00Z`);
const DAYS = Math.round((Date.parse(`${TO}T00:00:00Z`) - T0) / (24 * H)) + 1, N = DAYS * 24 + 1;
const ITEM = { '気温(℃)': 't', '降水量(mm)': 'r', '日照時間(時間)': 'sun', '風速(m/s)': 'w', '相対湿度(％)': 'h' };

/** 観測所 → 列（t・r・sun・w・h）→ 時刻の順の値（なければ NaN） */
const st = {};
const files = readdirSync(dir), sjis = new TextDecoder('shift_jis');
for (const f of files.filter((q) => q.endsWith('.csv'))) {
  const L = sjis.decode(readFileSync(join(dir, f))).split(/\r?\n/).map((l) => l.split(',')), k = L.findIndex((l) => l[0] === '年月日時');
  // 風のある表だけ、「風向」の行が 1 行はさまる
  const kq = L[k + 1].includes('品質情報') ? k + 1 : k + 2, name = L[k - 1], item = L[k], sub = kq > k + 1 ? L[k + 1] : [], qual = L[kq], use = [];
  // 値の列は、見出しの下が空の列。そのうしろで、はじめに出る「品質情報」が、その値のもの
  item.forEach((q, i) => { if (ITEM[q] && !sub[i] && !qual[i]) use.push([i, qual.indexOf('品質情報', i), (st[name[i]] ??= {})[ITEM[q]] ??= new Float32Array(N).fill(NaN)]); });
  for (const l of L.slice(kq + 1)) {
    const m = /^(\d+)\/(\d+)\/(\d+) (\d+):/.exec(l[0] ?? '');
    if (!m) continue;
    const h = Math.round((Date.UTC(+m[1], m[2] - 1, +m[3], +m[4]) - T0) / H);
    if (h < 0 || h >= N) continue;
    // 品質 8：正常、5：準正常。ほか（資料不足・疑問・欠測）は使わない
    for (const [i, qi, a] of use) if (l[i] !== '' && +l[qi] >= 5) a[h] = +l[i];
  }
}
/** 上空 700 hPa：地点 → 時刻 → [気温, 湿度, 風速] */
const up = {};
for (const f of files) {
  const m = /^u(\d+)-(\d+)-(\d+)-(\d+)\.html$/.exec(f);
  if (!m) continue;
  for (const r of readFileSync(join(dir, f), 'utf8').match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []) {
    const c = [...r.matchAll(/<t[dh][^>]*>([\s\S]*?)(?=<t[dh]|<\/tr>)/g)].map((q) => q[1].replace(/<[^>]+>/g, '').trim());
    if (c.length !== 6 || !/^\d+$/.test(c[0])) continue;
    const v = [c[2], c[3], c[4]].map((q) => (/^-?\d+(\.\d+)?$/.test(q) ? +q : NaN));
    ((up[m[1]] ??= {})[m[4]] ??= {})[Math.round((Date.UTC(+m[2], m[3] - 1, +c[0], +m[4]) - T0) / H)] = v;
  }
}

/** 先に書いた観測所を使い、記録のない時刻だけ次の観測所で埋める */
const of = (key, ...names) => { const a = new Float32Array(N).fill(NaN); for (const n of names) st[n]?.[key]?.forEach((v, i) => { if (Number.isNaN(a[i])) a[i] = v; }); return a; };
/** 上空のファイルがないときに写す山域 */
let copy;
const sky = (j, step, off, ...ids) => {
  if (copy && !ids.some((q) => up[q])) return from(copy, ['t1', 'h1', 'w1'][j]);
  const n = Math.ceil((DAYS * 24 - off) / step), a = new Float32Array(n).fill(NaN);
  for (const id of ids) for (const at of Object.values(up[id] ?? {})) for (const [h, v] of Object.entries(at)) { const i = (h - off) / step; if (Number.isInteger(i) && i < n && Number.isNaN(a[i])) a[i] = v[j]; }
  return a;
};
const WAJIMA = '47600', TATENO = '47646', WZ = 3120;
const REGIONS = {
  // 上高地は雨だけの観測所。冬などで欠けたら、西のふもとの栃尾
  alps: { low: '松本・上高地・栃尾', lowZ: 610, high: '輪島の上空', highZ: WZ, t0: of('t', '松本'), r0: of('r', '上高地', '栃尾', '松本'), sun: of('sun', '松本'), w0: of('w', '松本'), h0: of('h', '松本'), sky: [12, 9, WAJIMA, TATENO] },
  // 中央アルプス：東のふもとの伊那。雨は 1,664 m の宮田高原（雨だけの観測所）、湿度は飯田
  kisokoma: { low: '伊那・宮田高原・飯田', lowZ: 633, high: '輪島の上空', highZ: WZ, t0: of('t', '伊那', '飯田'), r0: of('r', '宮田高原', '伊那'), sun: of('sun', '伊那', '飯田'), w0: of('w', '伊那', '飯田'), h0: of('h', '飯田'), sky: [12, 9, WAJIMA, TATENO] },
  // 八ヶ岳：西のふもとの原村（1,019 m）。湿度は諏訪、欠けた時刻も諏訪。上空は、丹沢の記録に入れた館野と同じ
  akadake: { low: '原村・諏訪', lowZ: 1019, high: '館野の上空', highZ: WZ, t0: of('t', '原村', '諏訪'), r0: of('r', '原村', '諏訪'), sun: of('sun', '原村', '諏訪'), w0: of('w', '原村', '諏訪'), h0: of('h', '諏訪'), sky: [24, 9, TATENO], copy: 'tanzawa' },
  tanigawa: { low: 'みなかみ', lowZ: 524, high: '輪島の上空', highZ: WZ, t0: of('t', 'みなかみ'), r0: of('r', 'みなかみ'), sun: of('sun', 'みなかみ'), w0: of('w', 'みなかみ'), h0: of('h', 'みなかみ'), sky: [12, 9, WAJIMA, TATENO] },
  takao: { low: '八王子', lowZ: 123, high: '館野の上空', highZ: WZ, t0: of('t', '八王子'), r0: of('r', '八王子'), sun: of('sun', '八王子'), w0: of('w', '八王子'), h0: of('h', '八王子'), sky: [24, 9, TATENO] },
  tanzawa: { low: '海老名・丹沢湖', lowZ: 17, high: '館野の上空', highZ: WZ, t0: of('t', '海老名'), r0: of('r', '丹沢湖', '海老名'), sun: of('sun', '海老名'), w0: of('w', '海老名'), h0: of('h', '海老名'), sky: [24, 9, TATENO] },
  // 富士山は、山頂の観測所の気温と湿度（風の観測は 2004 年まで）
  fuji: { low: '河口湖・御殿場', lowZ: 860, high: '富士山頂・館野の上空', highZ: 3775, t0: of('t', '河口湖'), r0: of('r', '御殿場', '河口湖'), sun: of('sun', '河口湖'), w0: of('w', '河口湖'), h0: of('h', '河口湖'), t1: of('t', '富士山'), h1: of('h', '富士山'), sky: [24, 9, TATENO] },
};
const SCALE = { t0: 0.5, r0: 0.5, sun: 0.1, w0: 0.5, h0: 1, t1: 0.5, h1: 1, w1: 1 };
const out = 'public/data/wx';
mkdirSync(out, { recursive: true });
/** ほかの山域のファイルから、列の値を読む */
const from = (id, key) => { const b = gunzipSync(readFileSync(join(out, `${id}.bin.gz`))), n = b.indexOf(10), head = JSON.parse(b.subarray(0, n)); let o = n + 1; for (const c of head.cols) { if (c.key === key) return Float32Array.from(new Int8Array(b.buffer, b.byteOffset + o, c.n), (v) => (v === -128 ? NaN : v * c.scale)); o += c.n; } };
for (const [id, r] of Object.entries(REGIONS)) {
  if (process.argv[3] && process.argv[3] !== id) continue;
  copy = r.copy;
  const [step, off, ...ids] = r.sky, cols = [], parts = [];
  const put = (key, a, s, o) => {
    const q = Int8Array.from(a, (v) => (Number.isNaN(v) ? -128 : Math.max(-127, Math.min(127, Math.round(v / SCALE[key])))));
    cols.push({ key, scale: SCALE[key], step: s, off: o, n: q.length }); parts.push(Buffer.from(q.buffer));
    const none = q.reduce((n, v) => n + (v === -128), 0);
    console.log(`  ${key.padEnd(3)} ${String(q.length).padStart(6)} 個  欠け ${(none / q.length * 100).toFixed(1)}%`);
  };
  console.log(id);
  for (const k of ['t0', 'r0', 'sun', 'w0', 'h0']) put(k, r[k], 1, 0);
  if (r.t1) { put('t1', r.t1, 1, 0); put('h1', r.h1, 1, 0); } else { put('t1', sky(0, step, off, ...ids), step, off); put('h1', sky(1, step, off, ...ids), step, off); }
  put('w1', sky(2, step, off, ...ids), step, off);
  const head = { v: 1, from: FROM, days: DAYS, low: r.low, lowZ: r.lowZ, high: r.high, highZ: r.highZ, cols };
  const z = gzipSync(Buffer.concat([Buffer.from(JSON.stringify(head) + '\n'), ...parts]), { level: 9 });
  writeFileSync(join(out, `${id}.bin.gz`), z);
  console.log(`  → ${(z.length / 1024).toFixed(0)} KB`);
}
