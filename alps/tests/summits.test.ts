// 頂上の標識と三角点（sim/summits.ts）
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { REGIONS } from '../src/sim/regions.ts';
import { buildTerrain, heightAt, nearestTrail, trailDistAt } from '../src/sim/terrain.ts';
import { PEAK_AT, SANKAKUTEN, onSummitThing, stoneSpot, summitSolids, summitSpots } from '../src/sim/summits.ts';

const T = Object.fromEntries(REGIONS.filter((r) => existsSync(`public/data/${r.id}/core.json`)).map((r) => [r.id, buildTerrain(decodeCore(JSON.parse(readFileSync(`public/data/${r.id}/core.json`, 'utf8')), new Uint8Array(readFileSync(`public/data/${r.id}/core.bin.gz`))), 'summer')]));
const all = Object.values(T).flatMap((t) => t.places.filter((p) => p.kind === 'peak').map((p) => ({ t, p })));

describe('頂上の標識', () => {
  it('三角点の表の山は、どれもその山域にある', () => {
    for (const [id, R] of Object.entries(SANKAKUTEN)) for (const n of Object.keys(R)) expect(T[id].places.some((p) => p.kind === 'peak' && p.name === n), `${id} ${n}`).toBe(true);
  });
  it('標高点しかない山には三角点の石を置かない', () => {
    for (const n of ['槍ヶ岳', '奥穂高岳', '常念岳', '大喰岳', '中岳']) expect(stoneSpot(T.alps, T.alps.places.find((p) => p.name === n && p.kind === 'peak')!), n).toBeNull();
  });
  it('標識・祠・方位盤・三角点は、道をふさがない', () => {
    const bad: string[] = [];
    for (const { t, p } of all) {
      const q = summitSpots(t, p);
      if (q.form === 'post' && p.top && trailDistAt(t, q.x, q.z) < 0.35) bad.push(`${p.name} 頂上標 ${trailDistAt(t, q.x, q.z).toFixed(2)}`);
      if (q.stone && trailDistAt(t, q.stone.x, q.stone.z) < 0.8) bad.push(`${p.name} 三角点`);
      for (const s of summitSolids(t, p)) if (nearestTrail(t, s.x, s.z).dist < Math.max(s.hw, s.hd) + 0.7) bad.push(`${p.name} 当たり ${nearestTrail(t, s.x, s.z).dist.toFixed(1)}`);
    }
    expect(bad).toEqual([]);
  });
  it('地図の注記がずれていた山は、三角点の所を頂上にする', () => {
    const t = T.alps;
    for (const n of Object.keys(PEAK_AT)) {
      if (['横通岳', '赤岩岳', '西岳', 'ワリモ岳'].includes(n)) continue; // 次のテストで見る
      if (['蝶ヶ岳', '蝶槍', '常念岳'].includes(n)) continue; // 三角点の石を置かない山。5 m 標高でいちばん高い所（tests/jonen.test.ts）
      const p = t.places.find((q) => q.name === n && q.kind === 'peak')!, s = stoneSpot(t, p)!;
      expect(Math.hypot(p.x - s.x, p.z - s.z), n).toBeLessThan(3);
      expect(Math.hypot(p.top!.x - p.x, p.top!.z - p.z), n).toBeLessThan(20);
      // 公表の標高との差は、10 m 標高の誤差の範囲
      if (p.alt) expect(Math.abs(heightAt(t, p.x, p.z) - p.alt), n).toBeLessThan(8);
    }
  });
  it('低く出ていた 5 つの山頂は、公表の標高と 3 m 以内。登山道の着く所は、登山道が通る山だけ山頂のそば', () => {
    const t = T.alps, at = (n: string) => t.places.find((q) => q.name === n && q.kind === 'peak')!;
    for (const [n, y, trail] of [['横通岳', 2767, 162], ['赤岩岳', 2769, 60], ['西岳', 2758, 20], ['ワリモ岳', 2888, 20], ['有明山', 2268, 20]] as const) {
      const p = at(n);
      expect(Math.abs(heightAt(t, p.x, p.z) - y), n).toBeLessThan(3);
      // 横通岳と赤岩岳は、登山道が山頂を巻く
      if (p.top) expect(Math.hypot(p.top.x - p.x, p.top.z - p.z), n).toBeLessThan(trail); else expect(n).toBe('横通岳');
    }
    for (const n of ['横通岳', '赤岩岳']) { const s = stoneSpot(t, at(n))!; expect(Math.hypot(at(n).x - s.x, at(n).z - s.z), n).toBeLessThan(3); }
  });
  it('祠の台には体が当たり、まわりに岩を重ねない', () => {
    const t = T.alps, p = t.places.find((q) => q.name === '奥穂高岳' && q.kind === 'peak')!, [s] = summitSolids(t, p);
    expect(t.blds.some((b) => Math.hypot(b.x - s.x, b.z - s.z) < 0.1)).toBe(true);
    expect(onSummitThing(t, s.x, s.z)).toBe(true);
    expect(onSummitThing(t, s.x + 9, s.z)).toBe(false);
  });
});
