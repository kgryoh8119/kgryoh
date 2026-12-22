// 地形データ（scripts/build-data.mjs が国土地理院のタイルから作った public/data/）の型と読み込み
// 出典：国土地理院（標高タイル・地理院地図Vector 提供実験）を加工
import { unpackHeights, unpackLines } from './heightcode.ts';
import { gunzipSync } from 'fflate';

export type LineKind = 'path' | 'track' | 'road' | 'river';

export interface RawPlace {
  kind: string;
  name: string;
  kana: string;
  x: number;
  z: number;
  y: number;
  /** 名前の位置から登山道へ寄せた距離（m） */
  snap?: number;
}

export interface CoreJson {
  /** 山域（regions.ts の id）。ないときは北アルプス */
  region?: string;
  source: string;
  lonW: number;
  lonE: number;
  latN: number;
  latS: number;
  lat0: number;
  mLat: number;
  mLon: number;
  nx: number;
  nz: number;
  cell: number;
  width: number;
  depth: number;
  flagBits: Record<string, number>;
  vegCodes: Record<string, number>;
  lines: Record<LineKind, [number, number][][]>;
  places: RawPlace[];
  /** 建物の外形（練習の山だけ）。5 つずつ：x, z, 長辺, 短辺（0.1 m 単位）, 長辺の向き（度。180 以上は壁のない建物で、180 を引く） */
  blds?: number[];
  /** 標高の詰め方（'pz1'：heightcode.ts）。ないときは古い形 */
  enc?: 'pz1';
  /** あれば、線（lines）は JSON ではなく core.bin の植生のあとに、この種類の順で詰めてある（heightcode.ts） */
  lineKinds?: LineKind[];
}

export interface CoreData {
  json: CoreJson;
  /** 高さ（0.1 m 単位） */
  h10: Uint16Array;
  flags: Uint8Array;
  veg: Uint8Array;
}

/** 遠景の高さ（m、海・データなしは -1） */
export interface RingData {
  n: number;
  cell: number;
  x0: number;
  z0: number;
  h: Int16Array;
}

/** gzip なら展開する（配信側が Content-Encoding で展開済みのこともある） */
export function maybeGunzip(buf: Uint8Array): Uint8Array {
  return buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf) : buf;
}

/** Uint16 などを正しい境界で読むため、必要ならコピーする */
function aligned(buf: Uint8Array, offset: number, bytes: number): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset + offset, buf.byteOffset + offset + bytes) as ArrayBuffer;
}

export function decodeCore(json: CoreJson, binIn: Uint8Array): CoreData {
  const bin = maybeGunzip(binIn);
  const N = json.nx * json.nz;
  if (json.lineKinds && !json.lines) json.lines = unpackLines(bin.subarray(N * 4), json.lineKinds) as CoreJson['lines'];
  return {
    json,
    // enc: 'pz1' は標高を差で詰めた形（heightcode.ts）。ないときは Uint16 をそのまま並べた古い形
    h10: json.enc === 'pz1' ? unpackHeights(bin.subarray(0, N * 2), json.nx, json.nz, new Uint16Array(N)) : new Uint16Array(aligned(bin, 0, N * 2)),
    flags: new Uint8Array(aligned(bin, N * 2, N)),
    veg: new Uint8Array(aligned(bin, N * 3, N)),
  };
}

export function decodeRing(binIn: Uint8Array): RingData {
  const bin = maybeGunzip(binIn);
  const head = JSON.parse(new TextDecoder().decode(bin.subarray(0, 120)).trim());
  const N = head.n * head.n;
  const h = head.enc === 'pz1' ? unpackHeights(bin.subarray(120, 120 + N * 2), head.n, head.n, new Int16Array(N)) : new Int16Array(aligned(bin, 120, N * 2));
  return { n: head.n, cell: head.cell, x0: head.x0, z0: head.z0, h };
}

export interface AllData {
  core: CoreData;
  near: RingData;
  mid: RingData;
  far: RingData;
}

/** base64 の文字列をバイト列へ */
function fromBase64(text: string): Uint8Array {
  const s = text.replace(/\s+/g, '');
  const f = (Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array }).fromBase64;
  if (f) return f(s);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * ファイルをバイト列で読む。置き場所によってはバイナリを配れないので、
 * 見つからなければ同じ名前に .txt を付けた base64 版を読む（scripts/pack-artifact.mjs が作る）
 */
export async function fetchBytes(url: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (r.ok) return new Uint8Array(await r.arrayBuffer());
  const t = await fetch(url + '.txt');
  if (!t.ok) throw new Error(`${url}: ${r.status}`);
  return fromBase64(await t.text());
}

/** ブラウザで読む（base は data/<山域>/ の場所） */
export async function fetchData(base: string, onProgress?: (msg: string) => void): Promise<AllData> {
  const get = async (name: string) => {
    onProgress?.(`${name} を読み込み中…`);
    return fetchBytes(base + name);
  };
  const [json, bin, near, mid, far] = await Promise.all([
    get('core.json').then((b) => JSON.parse(new TextDecoder().decode(b)) as CoreJson),
    get('core.bin.gz'),
    get('near.bin.gz'),
    get('mid.bin.gz'),
    get('far.bin.gz'),
  ]);
  onProgress?.('地形を組み立て中…');
  return { core: decodeCore(json, bin), near: decodeRing(near), mid: decodeRing(mid), far: decodeRing(far) };
}
