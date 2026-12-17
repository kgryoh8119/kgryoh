// 標高の格子を小さく詰める（データ作りの scripts/build-data.mjs と、読み込みの data.ts で同じものを使う）
// 各マスを「左 + 上 - 左上」で予測し、その差だけを持つ。差は小さな数なので、符号を下の桁へ寄せ（ジグザグ）、
// 下位バイトを全部・上位バイトを全部の順に並べると、gzip がよく縮める（標高 3.0 MB → 1.3 MB ほど）。
// 計算は 16 ビットで回り込ませるので、どんな値でも元どおりに戻る。

/** 予測した値（まだ決まっていないマスは使わない） */
function predict(h: ArrayLike<number>, i: number, x: number, z: number, nx: number): number {
  if (x === 0) return z === 0 ? 0 : h[i - nx];
  if (z === 0) return h[i - 1];
  return h[i - 1] + h[i - nx] - h[i - nx - 1];
}

/** 標高（Uint16 か Int16）を、下位バイト nx*nz 個・上位バイト nx*nz 個に詰める */
export function packHeights(h: Uint16Array | Int16Array, nx: number, nz: number): Uint8Array {
  const N = nx * nz;
  const out = new Uint8Array(N * 2);
  for (let z = 0; z < nz; z++) {
    for (let x = 0; x < nx; x++) {
      const i = z * nx + x;
      const d = ((h[i] - predict(h, i, x, z, nx)) << 16) >> 16;
      const v = ((d << 1) ^ (d >> 15)) & 0xffff;
      out[i] = v & 255;
      out[N + i] = v >> 8;
    }
  }
  return out;
}

/** packHeights の逆。out（Uint16Array か Int16Array）に書き戻す */
export function unpackHeights<T extends Uint16Array | Int16Array>(bytes: Uint8Array, nx: number, nz: number, out: T): T {
  const N = nx * nz;
  for (let z = 0; z < nz; z++) {
    for (let x = 0; x < nx; x++) {
      const i = z * nx + x;
      const v = bytes[i] | (bytes[N + i] << 8);
      out[i] = predict(out, i, x, z, nx) + ((v >>> 1) ^ -(v & 1));
    }
  }
  return out;
}

// ---------------------------------------------------------------- 線（登山道・林道・車道・川）
// 座標は 0.1 m 単位の整数にして、ひとつ前の点との差を、符号を下の桁へ寄せた可変長の数（1〜5 バイト）で並べる。
// 文字（JSON）で 458 KB あったものが 80 KB ほどになる。0.1 m 単位の値は元の JSON の数と同じ値に戻る。

export type Lines = Record<string, [number, number][][]>;

/** 線を詰める。kinds の順に「線の数・各線の点の数・点の差」を並べる */
export function packLines(lines: Lines, kinds: string[]): Uint8Array {
  const out: number[] = [];
  const put = (v: number) => { while (v > 127) { out.push((v & 127) | 128); v >>>= 7; } out.push(v); };
  const zz = (v: number) => ((v << 1) ^ (v >> 31)) >>> 0;
  for (const k of kinds) {
    const arr = lines[k] ?? [];
    put(arr.length);
    for (const line of arr) {
      put(line.length);
      let px = 0, pz = 0;
      for (const [x, z] of line) {
        const X = Math.round(x * 10), Z = Math.round(z * 10);
        put(zz(X - px)); put(zz(Z - pz));
        px = X; pz = Z;
      }
    }
  }
  return Uint8Array.from(out);
}

/** packLines の逆 */
export function unpackLines(b: Uint8Array, kinds: string[]): Lines {
  let i = 0;
  const get = () => { let v = 0, s = 0, c: number; do { c = b[i++]; v += (c & 127) * 2 ** s; s += 7; } while (c & 128); return v; };
  const unz = (v: number) => (v % 2 ? -(v + 1) / 2 : v / 2);
  const lines: Lines = {};
  for (const k of kinds) {
    const n = get();
    const arr: [number, number][][] = [];
    for (let li = 0; li < n; li++) {
      const m = get();
      const line: [number, number][] = [];
      let X = 0, Z = 0;
      for (let pi = 0; pi < m; pi++) {
        X += unz(get()); Z += unz(get());
        line.push([X / 10, Z / 10]);
      }
      arr.push(line);
    }
    lines[k] = arr;
  }
  return lines;
}
