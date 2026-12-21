import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { packHeights, unpackHeights, packLines, unpackLines } from '../src/sim/heightcode.ts';
import { decodeCore } from '../src/sim/data.ts';

describe('地形データの詰め方（heightcode.ts）', () => {
  it('標高は、崖・海（-1）・端の値でも元どおりに戻る', () => {
    const nx = 37, nz = 23, N = nx * nz;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const u = new Uint16Array(N), s = new Int16Array(N);
    for (let i = 0; i < N; i++) {
      u[i] = i % 97 === 0 ? 65535 : i % 89 === 0 ? 0 : Math.round(20000 + 8000 * Math.sin(i / 30) + rnd() * 300);
      s[i] = i % 13 === 0 ? -1 : i % 101 === 0 ? -32768 : i % 103 === 0 ? 32767 : Math.round(1500 + rnd() * 1500);
    }
    expect(Array.from(unpackHeights(packHeights(u, nx, nz), nx, nz, new Uint16Array(N)))).toEqual(Array.from(u));
    expect(Array.from(unpackHeights(packHeights(s, nx, nz), nx, nz, new Int16Array(N)))).toEqual(Array.from(s));
  });

  it('線は 0.1 m 単位の座標が同じ数に戻る（負の座標・大きな飛びも）', () => {
    const lines = {
      path: [[[0, 0], [0.1, -0.1], [18384.2, 20359.3]], [[-3807.9, 5.5], [-3807.8, 5.4]]] as [number, number][][],
      river: [] as [number, number][][],
    };
    expect(unpackLines(packLines(lines, ['path', 'river']), ['path', 'river'])).toEqual(lines);
  });

  it('いまの地形データは詰めた形で、読むと線も標高もそろっている', () => {
    const D = new URL('../public/data/alps/', import.meta.url);
    const json = JSON.parse(readFileSync(new URL('core.json', D), 'utf8'));
    expect(json.enc).toBe('pz1');
    expect(json.lineKinds).toEqual(['path', 'track', 'road', 'river']);
    const core = decodeCore(json, new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
    expect(core.h10.length).toBe(json.nx * json.nz);
    expect(core.json.lines.path.length).toBeGreaterThan(100);
    expect(core.json.lines.river.length).toBeGreaterThan(10);
  });
});
