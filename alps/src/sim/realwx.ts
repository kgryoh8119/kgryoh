// 本物の天気で歩く（指示書 10-1）：気象庁の過去の観測の記録を、ゲームの天気に直す。通信はせず、同梱した記録（public/data/wx/）だけを使う。
// 今日の天気や、記録をもとにした予報は出さない（独自の予報を続けて出すには、気象業務法の許可が要る）。
// 観測そのものは、ふもとの観測所と、上空の気球の観測（700 hPa、高さ約 3,100 m）・富士山の頂上。
// コースのいちばん高い所の値は、この 2 つの間をならした推定。ガス・雷・雪の見分け方と、数値からゲームの強さへの直し方も推定
import { gunzipSync } from 'fflate';
import { baseTemp, dayOfYear } from './season.ts';
import { clamp, lerp, smoothstep } from './noise.ts';
import { WEATHER, type Weather, type WeatherKind } from './weather.ts';

export const WX_CREDIT = '気象庁「過去の気象データ」を加工して作成';
export const WX_URL = 'https://www.data.jma.go.jp/stats/etrn/index.php';
/** 使う日数（出発の日から）。4 泊 5 日と予備の 1 日 */
export const WX_DAYS = 6;
const DAY = 864e5;

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** 列：t0・r0・sun・w0・h0 はふもと（気温・前 1 時間の雨・前 1 時間の日照・風・湿度）、t1・h1・w1 は上空か山頂（気温・湿度・風） */
export type WxKey = 't0' | 'r0' | 'sun' | 'w0' | 'h0' | 't1' | 'h1' | 'w1';
/** step 時間ごとの値で、はじめの値は from の日の off 時 */
interface ColDef { key: WxKey; scale: number; step: number; off: number; n: number }
interface WxHead { v: 1; from: string; days: number; low: string; lowZ: number; high: string; highZ: number; cols: ColDef[] }
export interface WxTable { head: WxHead; cols: Partial<Record<WxKey, { def: ColDef; a: Int8Array }>> }
/** 記録のない所の印 */
export const WX_NONE = -128;

/** 1 行目が見出し（JSON）、そのあとに列の値（1 つ 1 バイト）が順に並ぶ。scripts/jma-wx.mjs が作る */
export function decodeWxTable(buf: Uint8Array): WxTable {
  const b = buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf) : buf, nl = b.indexOf(10);
  const head = JSON.parse(new TextDecoder().decode(b.subarray(0, nl))) as WxHead, cols: WxTable['cols'] = {};
  let at = nl + 1;
  for (const def of head.cols) { cols[def.key] = { def, a: new Int8Array(b.slice(at, at + def.n).buffer) }; at += def.n; }
  return { head, cols };
}
/** 出発の日に選べる範囲。終わりの日からも 1 泊 2 日は歩ける */
export const wxRange = (t: WxTable) => ({ min: t.head.from, max: iso(utc(t.head.from) + (t.head.days - 2) * DAY) });

/** 列 k の、記録の始まりから h 時間目の値。間は直線でつなぎ、gap 時間より長い抜けは null */
export function wxAt(t: WxTable, k: WxKey, h: number, gap = 6): number | null {
  const c = t.cols[k];
  if (!c) return null;
  const { step, off, n, scale } = c.def, q = (h - off) / step, reach = Math.max(1, Math.ceil(gap / step));
  let a = Math.floor(q), b = Math.ceil(q);
  for (let i = 0; i < reach && (a < 0 || a >= n || c.a[a] === WX_NONE); i++) a--;
  for (let i = 0; i < reach && (b < 0 || b >= n || c.a[b] === WX_NONE); i++) b++;
  const va = a >= 0 && a < n && c.a[a] !== WX_NONE ? c.a[a] * scale : null, vb = b >= 0 && b < n && c.a[b] !== WX_NONE ? c.a[b] * scale : null;
  if (va === null || vb === null) return va ?? vb;
  return a === b ? va : lerp(va, vb, (q - a) / (b - a));
}

/** その 1 時間の値。いちばん高い所（alt）での推定 */
export interface WxHour { temp: number; hum: number; /** 雨（mm） */ rain: number; /** 雪（とかした水の mm） */ snow: number; /** 雲の量（%） */ cloud: number; /** ガスの中 */ gas: boolean; /** 稜線の風（m/s） */ wind: number }
export interface RealWx { /** 気象庁の記録から作ったものの印 */ src: 'jma'; /** 出発の日 YYYY-MM-DD */ date: string; /** 値の標高（m） */ alt: number; hours: WxHour[] }

/** 日の出ていない時刻の日照の代わり：前の夕方と次の朝の 2 時間ずつの日照をつなぐ。clock は時（0〜23）、dusk は日照を使う終わりの時 */
function nightSun(t: WxTable, h: number, clock: number, dusk: number): number | null {
  const two = (a: number) => { const p = wxAt(t, 'sun', a, 2), q = wxAt(t, 'sun', a + 1, 2); return p === null || q === null ? p ?? q : (p + q) / 2; };
  const since = (clock - dusk + 24) % 24, eve = two(h - since), morn = two(h - since + (31 - dusk) + 1);
  return eve === null || morn === null ? eve ?? morn : lerp(eve, morn, since / (31 - dusk));
}

const no = (why: string) => ({ ok: false as const, why });
/** date の日から、標高 alt の天気を作る */
export function wxOn(t: WxTable, date: string, alt: number): { ok: true; wx: RealWx } | { ok: false; why: string } {
  const r = wxRange(t);
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !(date >= r.min && date <= r.max)) return no(`${r.min.replace(/-/g, '/')} から ${r.max.replace(/-/g, '/')} までの日を選んでください`);
  const h0 = Math.round((utc(date) - utc(t.head.from)) / 3600e3), { m, d } = wxDate(date), hours: WxHour[] = [];
  const { lowZ, highZ } = t.head, f = clamp((alt - lowZ) / (highZ - lowZ), 0, 1);
  for (let i = 0; i < WX_DAYS * 24 && h0 + i < t.head.days * 24; i++) {
    const h = h0 + i, clock = i % 24, t0 = wxAt(t, 't0', h), t1 = wxAt(t, 't1', h, 48), rain = wxAt(t, 'r0', h + 1, 3);
    if (t0 === null || rain === null) break;
    // 上空の記録がない間は、ふもとから 1,000 m で 6 ℃ 下げる
    const temp = t1 === null ? t0 - (alt - lowZ) * 0.006 : lerp(t0, t1, f) - Math.max(0, alt - highZ) * 0.006;
    const w0 = wxAt(t, 'w0', h) ?? 2, w1 = wxAt(t, 'w1', h, 48), wind = w1 === null ? w0 * 2 : lerp(w0, w1, f);
    const h1 = wxAt(t, 'h1', h, 48), low = wxAt(t, 'h0', h, 12), hum = (h1 !== null && low !== null ? lerp(low, h1, f) : h1 ?? low) ?? 70;
    // 昼の雲は日照から、夜は前後の日照から（なければ湿度から）。上空が湿っていれば、稜線では雲が増える
    const month = m + Math.floor((d + Math.floor(i / 24)) / 32), dusk = month >= 4 && month <= 9 ? 17 : 15;
    const day = clock >= 7 && clock <= dusk, sun = day ? wxAt(t, 'sun', h + 1, 2) : null, lit = day ? sun : nightSun(t, h, clock, dusk);
    const wet = rain >= 0.3, damp = h1 === null ? 0 : smoothstep(65, 97, h1) * f;
    const cloud = wet ? 100 : 100 * Math.max(lit === null ? smoothstep(70, 100, hum) * 0.8 : 1 - clamp(lit, 0, 1), damp);
    // 毎時の値がある富士山頂は、湿度 93% 以上をガスの中とみなす。
    // 1 日 1〜2 回の上空の値は、間をならすぶん山が低くなるので 85% から。夏の昼からは、ふもとで日が陰る湿った日に、わいた雲が稜線にかかる
    const hourly = t.cols.h1?.def.step === 1;
    const gas = !wet && f > 0.5 && h1 !== null && (h1 >= (hourly ? 93 : 85) || (!hourly && h1 >= 60 && sun !== null && sun < 0.5 && clock >= 11 && month >= 6 && month <= 9));
    const cold = temp <= 1;
    hours.push({ temp: +temp.toFixed(1), hum: Math.round(clamp(wet || gas ? Math.max(hum, 92) : hum, 0, 100)), rain: cold ? 0 : rain, snow: cold ? rain : 0, cloud: Math.round(cloud), gas, wind: +wind.toFixed(1) });
  }
  if (hours.length < 24) return no('この日は、観測の記録が欠けています。別の日を選んでください');
  return { ok: true, wx: { src: 'jma', date, alt, hours } };
}

/** 尾根のよく風の当たる所では、ゲームの風（now.wind）の何倍で吹くか（weather.ts の windAt、exposure 0.85） */
const EXPOSED = 0.3 + 1.25 * 0.85;
/** 稜線でこれより強い風（m/s）と雨・雪なら、暴風雨・吹雪 */
const GALE = 19;
/** その 1 時間の天気の種類。雷の記録はないので、夏の午後の強い雨を雷雨とみなす */
export function wxKind(q: WxHour, month: number, hour: number): WeatherKind {
  if (q.snow >= 0.3) return q.wind >= GALE ? 'blizzard' : 'snow';
  if (q.rain >= 4 && month >= 7 && month <= 9 && hour >= 12 && hour <= 18 && q.wind < GALE) return 'thunder';
  if (q.rain >= 0.3) return q.wind >= GALE ? 'storm' : 'rain';
  if (q.gas) return 'fog';
  return q.cloud >= 60 ? 'cloudy' : 'clear';
}

const SEVERE: WeatherKind[] = ['clear', 'cloudy', 'fog', 'snow', 'rain', 'thunder', 'blizzard', 'storm'];
export const wxDate = (date: string) => { const [y, m, d] = date.split('-').map(Number); return { y, m, d }; };
/** 月の満ち欠け（moon.ts の moonAt）に渡す年：その日の本当の月になる */
export const wxMoonYear = (date: string) => { const { m, d } = wxDate(date); return ((utc(date) - Date.UTC(2026, 0, 1)) / DAY - (dayOfYear(m, d) - 1)) / 365.2422; };

/** ゲームの天気に流し込む。データの終わりのあとは、もとの（作った）予定のまま */
export function pourWx(w: Weather, x: RealWx, startHour: number): void {
  const { m, d } = wxDate(x.date), doy = dayOfYear(m, d);
  w.real = x.hours.map((q, i) => {
    const h = i % 24, kind = wxKind(q, m, h), base = WEATHER[kind], wind = q.wind / EXPOSED;
    return {
      kind, temp: q.temp - baseTemp(doy + Math.floor(i / 24), h, x.alt), wind, windMin: wind * 0.35,
      rain: q.rain >= 0.3 ? clamp((q.rain / 10) ** 0.6, 0.05, 1) : 0, snowfall: q.snow >= 0.3 ? clamp((q.snow / 3) ** 0.6, 0.05, 1) : 0,
      hum: q.hum, cloud: kind === 'fog' ? 1 : q.cloud / 100, fog: base.fog, mental: base.mental,
    };
  });
  for (let b = 0; b * 3 + 2 < w.real.length && b < w.plan.length; b++) {
    const ks = w.real.slice(b * 3, b * 3 + 3).map((q) => q.kind);
    // 3 時間のうち 2 時間以上のもの。雷と大荒れは、1 時間でも出す
    const bad = ks.find((k) => k === 'thunder' || k === 'storm' || k === 'blizzard');
    w.plan[b] = w.forecast[b] = bad ?? ks.find((k, i) => ks.indexOf(k) !== i) ?? [...ks].sort((a, c) => SEVERE.indexOf(a) - SEVERE.indexOf(c))[1];
  }
  w.cold = null;
  const { kind, ...now } = w.real[clamp(Math.floor(startHour), 0, w.real.length - 1)];
  w.kind = kind; w.now = now;
}
