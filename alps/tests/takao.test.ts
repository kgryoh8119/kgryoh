// 高尾・陣馬：参道の石段・灯籠・手すり・お堂が、道をふさがず、決まった場所にあること
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { bitSolid } from '../src/sim/routebits.ts';
import { summitSpots } from '../src/sim/summits.ts';
import { spanXZ } from '../src/sim/spans.ts';
import { KINPIRA, TAKAO_BLDS } from '../src/sim/takaohuts.ts';
import { buildTerrain, heightAt, placeByName, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { placeWays } from '../src/sim/ways.ts';

const D = new URL('../public/data/takao/', import.meta.url);
const t: Terrain = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');

describe('高尾・陣馬', () => {
  it('表に書いた建物は、小さい社まで全部ある', () => {
    const own = new Set(t.blds.map((b) => b.own));
    expect(Object.keys(TAKAO_BLDS).filter((k) => !own.has(k))).toEqual([]);
  });
  it('大山橋と稲荷山コースの入口の橋は、沢の上にかかり、金比羅台は 372 m ほどの平らな広場', () => {
    for (const [n, y] of [['大山橋', 387.7], ['稲荷山コースの入口の橋', 200.5]] as const) {
      const s = t.spans.find((q) => q.name === n)!;
      expect(Math.abs((s.y0 + s.y1) / 2 - y), n).toBeLessThan(0.8);
      expect(Math.min(s.y0, s.y1) - heightAt(t, ...spanXZ(s, s.bed!.u, 0)), n).toBeGreaterThan(0.6);
      for (let u = 0; u <= s.len; u += 0.5) expect(trailDistAt(t, ...spanXZ(s, u, 0)), `${n} ${u}`).toBeLessThan(0.3);
    }
    const x = (KINPIRA[1] - t.meta.lonW) * t.meta.mLon, z = (t.meta.latN - KINPIRA[0]) * t.meta.mLat;
    for (const dx of [-10, -4, 4]) for (const dz of [-5, 0]) expect(Math.abs(heightAt(t, x + dx, z + dz) - 371.7), `${dx},${dz}`).toBeLessThan(0.5);
  });
  it('道ばたの物の当たりは、道の線から 0.6 m より内に入らない', () => {
    const bad: string[] = [];
    for (const q of t.marks!.things) {
      const s = bitSolid(q);
      if (!s) continue;
      const c = Math.cos(q.yaw), n = Math.sin(q.yaw);
      let m = 9;
      for (let u = -1; u <= 1; u += 0.25) for (const v of [-1, 0, 1]) m = Math.min(m, trailDistAt(t, q.x + c * u * s[0] + n * v * s[1], q.z - n * u * s[0] + c * v * s[1]));
      if (m < 0.6) bad.push(`${q.kind} ${q.x.toFixed(0)},${q.z.toFixed(0)} ${m.toFixed(2)}`);
    }
    expect(t.marks!.things.length).toBeGreaterThan(200);
    expect(bad).toEqual([]);
  });
  it('男坂・仁王門・本社・奥之院の石段と、6号路の長い階段がある', () => {
    const W = placeWays(t).map((w) => w.name);
    for (const n of ['男坂の石段', '仁王門への石段', '本社への石段', '奥之院への石段', '6号路の最後の長い木の階段']) expect(W, n).toContain(n);
  });
  it('頂上は太い角柱、陣馬山は自然石の碑', () => {
    for (const n of ['高尾山', '小仏城山', '景信山']) expect(summitSpots(t, placeByName(t, n)!).form, n).toBe('square');
    expect(summitSpots(t, placeByName(t, '陣馬山')!).form).toBe('rock');
  });
});
