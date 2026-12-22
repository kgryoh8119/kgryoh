// 自分の山行記録（GPX）と、その写真の場所。端末の中（IndexedDB）だけに置き、外へは送らない
import { GPX_MAX, jst, parseGpx, regionOfGpx, type Gpx } from '../sim/gpx.ts';
import { readExif } from '../sim/exif.ts';
import type { RegionId } from '../sim/regions.ts';
import { loadAlbum, removePhoto, savePhoto, type Photo } from './album.ts';

/** 写真か名前つきの印の場所。photo はアルバムの写真の id */
export interface TrackSpot { lat: number; lon: number; name: string; photo?: string }
export interface Track { id: string; region: RegionId; gpx: Gpx; spots: TrackSpot[]; added: number }

const DB = 'alps-tracks', STORE = 'tracks', MAX = 20;
let cache: Track[] = [], db: IDBDatabase | null = null, ready: Promise<void> | null = null;
const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, ng) => { r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); });

export function initTracks(): Promise<void> {
  return ready ??= (async () => {
    try {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => { open.result.createObjectStore(STORE, { keyPath: 'id' }); };
      db = await req(open);
      cache = (await req(db.transaction(STORE).objectStore(STORE).getAll()) as Track[]).sort((a, b) => a.added - b.added);
    } catch { db = null; }
  })();
}
export const loadTracks = () => cache;
export const trackById = (id: string) => cache.find((t) => t.id === id) ?? null;

/** 覚える。端末に残せたら true（残せなくても、閉じるまでは使える） */
async function put(t: Track): Promise<boolean> {
  cache = [...cache.filter((q) => q.id !== t.id), t];
  if (!db) return false;
  try {
    const st = db.transaction(STORE, 'readwrite').objectStore(STORE);
    while (cache.length > MAX) st.delete(cache.shift()!.id);
    await req(st.put(t));
    return true;
  } catch { return false; }
}
/** 消す（記録と、いっしょに入れた写真） */
export function removeTrack(id: string) {
  for (const s of trackById(id)?.spots ?? []) if (s.photo) removePhoto(s.photo);
  cache = cache.filter((q) => q.id !== id);
  if (db) db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id);
}

export async function importGpx(f: File): Promise<{ ok: true; track: Track; kept: boolean } | { ok: false; why: string }> {
  if (f.size > GPX_MAX) return { ok: false, why: 'ファイルが大きすぎます（30 MB まで）' };
  const r = parseGpx(await f.text());
  if (!r.ok) return r;
  const at = regionOfGpx(r.gpx);
  if (!at) return { ok: false, why: 'ゲームにある山域（北アルプス南部・高尾・丹沢・谷川岳・富士山）の外の記録です' };
  const track: Track = { id: `g${Date.now()}`, region: at.id, gpx: r.gpx, spots: r.gpx.marks.map(({ lat, lon, name }) => ({ lat, lon, name })), added: Date.now() };
  return { ok: true, track, kept: await put(track) };
}

/** 時刻 t に歩いていた場所（記録の点の間は直線） */
function whereAt(g: Gpx, t: number): { lat: number; lon: number } | null {
  const P = g.pts;
  if (P[0][3] === null || t < P[0][3]! - 600e3 || t > P[P.length - 1][3]! + 600e3) return null;
  let i = P.findIndex((p) => p[3]! >= t);
  if (i < 0) i = P.length - 1;
  if (i === 0) return { lat: P[0][0], lon: P[0][1] };
  const a = P[i - 1], b = P[i], u = Math.min(1, (t - a[3]!) / (b[3]! - a[3]! || 1));
  return { lat: a[0] + (b[0] - a[0]) * u, lon: a[1] + (b[1] - a[1]) * u };
}

/** 写真を縮めて（撮影情報は残さず）アルバムに入れ、撮った場所に印を置く */
export async function addPhotos(t: Track, files: File[]): Promise<{ added: number; noPlace: number; failed: number }> {
  const out = { added: 0, noPlace: 0, failed: 0 }, spots = [...t.spots];
  for (const [i, f] of files.slice(0, 40).entries()) {
    try {
      const e = readExif(await f.slice(0, 256 * 1024).arrayBuffer());
      const at = e.lat !== null ? { lat: e.lat, lon: e.lon! } : e.t !== null ? whereAt(t.gpx, e.t) : null;
      if (!at) { out.noPlace++; continue; }
      const bmp = await createImageBitmap(f), k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close();
      const j = e.t !== null ? jst(e.t) : null, mi = j ? Math.floor(j.hour * 60 + 1e-6) : 0;
      const when = j ? `${j.y}年${j.m}月${j.d}日 ${Math.floor(mi / 60)}:${String(mi % 60).padStart(2, '0')}` : '日時なし';
      const id = `r${Date.now()}_${i}`;
      savePhoto({ id, src: c.toDataURL('image/jpeg', 0.8), caption: `自分の記録：${t.gpx.name}`, when, kind: 'photo' });
      spots.push({ ...at, name: j ? when.split(' ')[1] : '写真', photo: id });
      out.added++;
    } catch { out.failed++; }
  }
  await put(Object.assign(t, { spots }));
  return out;
}
export const spotPhoto = (s: TrackSpot): Photo | null => (s.photo ? loadAlbum().find((p) => p.id === s.photo) ?? null : null);

/** 書き出しに入れる形（写真は入れない） */
export const tracksText = () => JSON.stringify(cache.map((t) => ({ ...t, spots: t.spots.filter((s) => !s.photo) })));
export async function restoreTracks(text: string): Promise<number> {
  await initTracks();
  let n = 0;
  try {
    for (const t of JSON.parse(text) as Track[]) {
      if (typeof t?.id !== 'string' || !Array.isArray(t.gpx?.pts) || t.gpx.pts.length < 2 || !Array.isArray(t.spots) || trackById(t.id)) continue;
      const at = regionOfGpx(t.gpx);
      if (at) { await put({ ...t, region: at.id }); n++; }
    }
  } catch { /* 形が合わない */ }
  return n;
}
