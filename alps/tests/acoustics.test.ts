// 音の場所：沢は近いほど大きく、尾根の向こうはこもり、カールは響いて樹林は吸う
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, heightAt, type Terrain } from '../src/sim/terrain.ts';
import { BROOK_RANGE, brooksNear, fade, muffle, occlusion, soundDelay, spaceAt } from '../src/sim/acoustics.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain, w: Terrain;
beforeAll(() => {
  const core = () => decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
  t = buildTerrain(core(), 'summer'); w = buildTerrain(core(), 'winter');
}, 60_000);
const at = (name: string) => t.places.find((p) => p.name.startsWith(name))!;

describe('音の場所', () => {
  it('谷の小屋では沢が聞こえ、稜線の山頂では聞こえない', () => {
    const y = at('横尾山荘'), q = at('槍ヶ岳');
    expect(brooksNear(t, y.x, y.z).length).toBeGreaterThan(0);
    const top = brooksNear(t, q.x, q.z).map((b) => b.gain * fade(Math.hypot(b.x - q.x, b.z - q.z), 12, BROOK_RANGE));
    expect(Math.max(0, ...top)).toBeLessThan(0.03);
  });
  it('近いほど大きく、冬は雪の下で小さい', () => {
    expect(fade(5, 12, 240)).toBe(1);
    expect(fade(40, 12, 240)).toBeGreaterThan(fade(120, 12, 240));
    expect(fade(240, 12, 240)).toBe(0);
    const y = at('横尾山荘'), sum = (g: Terrain) => brooksNear(g, y.x, y.z).reduce((a, b) => a + b.gain, 0);
    expect(sum(w)).toBeLessThan(sum(t));
  });
  it('山の向こうの音はこもる。見通せる所はこもらない', () => {
    const p = at('槍ヶ岳');
    const y = (x: number, z: number) => heightAt(t, x, z) + 1.6;
    expect(occlusion(t, p.x - 250, y(p.x - 250, p.z), p.z, p.x + 250, y(p.x + 250, p.z), p.z)).toBeGreaterThan(0.9);
    expect(occlusion(t, p.x, y(p.x, p.z), p.z, p.x + 8, y(p.x + 8, p.z), p.z)).toBe(0);
    expect(muffle(1, 100)).toBeLessThan(muffle(0, 100) * 0.1);
  });
  it('涸沢のカールは、開けた山頂より響く', () => {
    const k = at('涸沢ヒュッテ'), b = at('蝶ヶ岳');
    expect(spaceAt(t, k.x, k.z).wall).toBeGreaterThan(0.4);
    expect(spaceAt(t, b.x, b.z).wall).toBeLessThan(0.15);
  });
  it('雷は 1 km で約 3 秒遅れる', () => expect(soundDelay(1000)).toBeCloseTo(2.94, 1));
});
