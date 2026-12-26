// 道具の下請け：国土地理院の標高と空中写真のタイル。読んだタイルは一時フォルダにだけ置く（リポジトリには入れない）
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { PNG } = createRequire(import.meta.url)('pngjs') as { PNG: { sync: { read(b: Buffer): { width: number; data: Uint8Array } } } };

const DIR = join(tmpdir(), 'alps-kit-tiles'); mkdirSync(DIR, { recursive: true });
export async function tile(kind: string, z: number, x: number, y: number, ext: 'png' | 'jpg'): Promise<Buffer | null> {
  const f = join(DIR, `${kind}_${z}_${x}_${y}.${ext}`);
  if (!existsSync(f)) {
    const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/${kind}/${z}/${x}/${y}.${ext}`);
    if (!r.ok && r.status !== 404) throw new Error(`タイルが読めない：${kind} ${z}/${x}/${y}（${r.status}）`);
    writeFileSync(f, r.ok ? Buffer.from(await r.arrayBuffer()) : Buffer.alloc(0));
  }
  const b = readFileSync(f); return b.length ? b : null;
}
/** 緯度・経度 → ズーム z の画素 */
export const px = (z: number, lat: number, lon: number): [number, number] => { const n = 2 ** z * 256; return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n]; };
const img = new Map<string, { data: Uint8Array } | null>();
const KINDS = [['dem1a_png', 17, '1 m'], ['dem5a_png', 15, '5 m'], ['dem5b_png', 15, '5 m（写真）'], ['dem_png', 14, '10 m']] as const;
/** いちばん細かい標高：1 m → 5 m → 10 m の順にさがし、まわり 4 点でならす */
export async function dem(lat: number, lon: number): Promise<{ y: number; kind: string } | null> {
  for (const [k, z, kind] of KINDS) {
    const [X, Y] = px(z, lat, lon).map((v) => v - 0.5), x0 = Math.floor(X), y0 = Math.floor(Y), v: number[] = [];
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const tx = Math.floor((x0 + a) / 256), ty = Math.floor((y0 + b) / 256), key = `${k}/${tx}/${ty}`;
      if (!img.has(key)) { const t = await tile(k, z, tx, ty, 'png'); img.set(key, t && PNG.sync.read(t)); }
      const g = img.get(key); if (!g) break;
      const i = (((y0 + b) % 256) * 256 + ((x0 + a) % 256)) * 4, q = g.data[i] * 65536 + g.data[i + 1] * 256 + g.data[i + 2];
      if (q === 8388608) break;
      v.push((q > 8388608 ? q - 16777216 : q) / 100);
    }
    if (v.length === 4) { const fx = X - x0, fy = Y - y0; return { y: (v[0] * (1 - fx) + v[1] * fx) * (1 - fy) + (v[2] * (1 - fx) + v[3] * fx) * fy, kind }; }
  }
  return null;
}
