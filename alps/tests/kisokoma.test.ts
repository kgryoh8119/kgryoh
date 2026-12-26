// 中央アルプス（木曽駒ヶ岳・宝剣岳）：山頂の高さ、道の線、地点が実物に合うこと。値は国土地理院の標高・空中写真から（data/sources/kisokoma-lines.json）
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { groundEvidence } from '../src/sim/evidence.ts';
import { REGIONS } from '../src/sim/regions.ts';
import { buildTerrain, heightAt, heightBase, nearestTrail, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { planRoute } from '../src/sim/route.ts';
import { courseStops } from '../src/sim/mountains.ts';
import { KISOKOMA } from '../src/sim/kisokoma.ts';

const D = new URL('../public/data/kisokoma/', import.meta.url);
const t: Terrain = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const xz = (lat: number, lon: number) => [(lon - t.meta.lonW) * t.meta.mLon, (t.meta.latN - lat) * t.meta.mLat] as const;

describe('中央アルプス：地形と道', () => {
  it('山頂の高さは地図の標高と 5 m 以内', () => {
    for (const [n, y] of [['木曽駒ヶ岳', 2956], ['宝剣岳', 2931], ['中岳（中央アルプス）', 2925], ['伊那前岳', 2884], ['和合山', 2911]] as const) {
      const p = placeByName(t, n)!;
      expect(Math.abs(p.y - y), `${n} ${p.y.toFixed(1)}`).toBeLessThan(5);
    }
  });
  it('本線（神社の前〜木曽駒ヶ岳）の道の上の高さが、国の標高と 1.5 m 以内', () => {
    for (const [la, lo, y] of [[35.780682, 137.812556, 2656.6], [35.783168, 137.810244, 2859.2], [35.782971, 137.808884, 2868], [35.784445, 137.807869, 2879.4], [35.787499, 137.806369, 2867.1]] as const) {
      const [x, z] = xz(la, lo);
      expect(nearestTrail(t, x, z).dist, `${la}`).toBeLessThan(2.5);
      expect(Math.abs(heightAt(t, x, z) - y), `${la}`).toBeLessThan(1.5);
    }
  });
  it('宝剣岳は 1 m の標高の岩稜（格子でならされない）。東のカール側は 40 m で 25 m より深く落ちる', () => {
    const p = placeByName(t, '宝剣岳')!;
    expect(t.ridge).not.toBeNull();
    expect(p.y - heightBase(t, p.x + 40, p.z)).toBeGreaterThan(25);
    expect(groundEvidence(t, p.x, p.z).text).toContain('標高');
  });
  it('木曽駒ヶ岳の往復は 3.6〜3.9 km。道は切れていない', () => {
    const c = KISOKOMA.courses.find((q) => q.id === 'kisokoma')!, r = planRoute(t, courseStops(t, c))!;
    expect(r.length / 1000).toBeGreaterThan(3.6); expect(r.length / 1000).toBeLessThan(3.9);
  });
  it('高い山の見た目と決まりは北アルプスと同じ組（alpine）。ほかの山域には付かない', () => {
    expect(REGIONS.filter((r) => r.alpine).map((r) => r.id)).toEqual(['alps', 'kisokoma']);
  });
});
