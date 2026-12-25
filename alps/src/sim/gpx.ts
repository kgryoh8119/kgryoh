// 自分の山行記録（GPX）を読む。山行記録アプリが書き出す形（trk・rte・wpt）だけを、小さな読み取りで拾う。
// 位置の記録は個人の情報なので、ここから外へは何も送らない（読むのも、置くのも、端末の中だけ）
import type { RegionId } from './regions.ts';
import { REGIONS } from './regions.ts';

/** 記録の 1 点：緯度・経度・標高（なければ null）・時刻（世界時のミリ秒。なければ null） */
export type GpxPt = [lat: number, lon: number, ele: number | null, t: number | null];
export interface GpxMark { lat: number; lon: number; name: string; t: number | null }
export interface Gpx { name: string; pts: GpxPt[]; marks: GpxMark[] }

/** 大きすぎるファイルは読まない（バイト） */
export const GPX_MAX = 30e6;
/** 残す点の上限。これより多い記録は、間を抜く */
const KEEP = 6000;

const unesc = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, '')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => cp(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => cp(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
const cp = (n: number) => (n > 31 && n <= 0x10ffff ? String.fromCodePoint(n) : '');
const tag = (body: string, name: string) => body.match(new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${name}>`))?.[1];

const R = 6371000, rad = Math.PI / 180;
export const meters = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.hypot((a.lat - b.lat) * rad * R, (a.lon - b.lon) * rad * R * Math.cos(((a.lat + b.lat) / 2) * rad));

export function parseGpx(text: string): { ok: true; gpx: Gpx } | { ok: false; why: string } {
  if (!/<(?:\w+:)?gpx[\s>]/.test(text.slice(0, 4000))) return { ok: false, why: 'GPX ファイルではありません（山行記録アプリの「GPX で書き出す」で作ったファイルを選んでください）' };
  const read = (kind: string) => {
    const out: { lat: number; lon: number; ele: number | null; t: number | null; name: string }[] = [];
    const re = new RegExp(`<(?:\\w+:)?${kind}\\s([^>]*?)(/>|>([\\s\\S]*?)</(?:\\w+:)?${kind}>)`, 'g');
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const at = (k: string) => { const q = m![1].match(new RegExp(`(?:^|\\s)${k}\\s*=\\s*["']([^"']+)["']`)); return q ? Number(q[1]) : NaN; };
      const lat = at('lat'), lon = at('lon'), body = m[3] ?? '';
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) continue;
      const e = tag(body, 'ele'), ele = e === undefined || !e.trim() ? NaN : Number(e), t = Date.parse((tag(body, 'time') ?? '').trim());
      out.push({ lat, lon, ele: Number.isFinite(ele) ? ele : null, t: Number.isFinite(t) ? t : null, name: unesc(tag(body, 'name') ?? '') });
    }
    return out;
  };
  let raw = read('trkpt');
  if (raw.length < 2) raw = read('rtept');
  if (raw.length < 2) return { ok: false, why: '道の記録（点の並び）が入っていません' };
  // 時刻が半分より多くそろっているときだけ、時刻のある記録とみなす。時刻のない点・戻る点は落とす
  const timed = raw.filter((p) => p.t !== null).length > raw.length / 2;
  const pts: GpxPt[] = [];
  let lastT = -Infinity;
  for (const p of raw) {
    if (timed) { if (p.t === null || p.t < lastT) continue; lastT = p.t; }
    const q = pts[pts.length - 1];
    if (q) {
      const d = meters(p, { lat: q[0], lon: q[1] });
      // 電波の乱れ：時速 60 km より速く飛ぶ点は使わない
      if (timed && d > 60 && d / Math.max(1, (p.t! - q[3]!) / 1000) > 16.7) continue;
      if (d < 3 && (!timed || p.t! - q[3]! < 60000)) continue;
    }
    pts.push([p.lat, p.lon, p.ele, timed ? p.t : null]);
  }
  if (pts.length < 2) return { ok: false, why: '道の記録が短すぎます' };
  const step = Math.ceil(pts.length / KEEP);
  const thin = step > 1 ? pts.filter((_, i) => i % step === 0 || i === pts.length - 1) : pts;
  const head = text.slice(0, 200000);
  const name = unesc(tag((head.match(/<(?:\w+:)?trk[\s>][\s\S]*/) ?? [''])[0], 'name') ?? tag(head, 'name') ?? '').slice(0, 60);
  return { ok: true, gpx: { name: name || '山行の記録', pts: thin, marks: read('wpt').filter((w) => w.name).slice(0, 200).map((w) => ({ lat: w.lat, lon: w.lon, name: w.name.slice(0, 40), t: w.t })) } };
}

/** 記録がいちばん多く入る山域。半分も入らなければ null */
export function regionOfGpx(g: Gpx): { id: RegionId; share: number } | null {
  let best: { id: RegionId; share: number } | null = null;
  for (const r of REGIONS) {
    const n = g.pts.filter(([lat, lon]) => lat < r.latN && lat > r.latS && lon > r.lonW && lon < r.lonE).length / g.pts.length;
    if (n > (best?.share ?? 0.5)) best = { id: r.id, share: n };
  }
  return best;
}

/** 日本の時刻での、その日の 0 時（世界時のミリ秒）と時（0〜24） */
export function jst(t: number) {
  const day0 = Math.floor((t + 9 * 3600e3) / 86400e3) * 86400e3 - 9 * 3600e3;
  const d = new Date(day0 + 9 * 3600e3);
  return { day0, hour: (t - day0) / 3600e3, y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}

/** 日付に近い、ゲームの季節。高尾は 12/7 まで、丹沢は 11/30 まで秋（紅葉の見頃が遅く、人の多さと服も秋のまま） */
export const seasonOfDate = (m: number, d: number, region?: RegionId): 'rainy' | 'summer' | 'autumn' | 'winter' | 'spring' => {
  const k = m * 100 + d, cold = region === 'takao' ? 1208 : region === 'tanzawa' ? 1201 : 1120;
  return k >= cold || k < 410 ? 'winter' : k < 610 ? 'spring' : k < 720 ? 'rainy' : k < 915 ? 'summer' : 'autumn';
};
