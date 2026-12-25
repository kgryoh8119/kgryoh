// 岩稜（大キレット・北穂・涸沢岳・奥穂・ジャンダルム・西穂・独標・前穂）の細かい地形：
// 頂が公表の標高、道の外の岩壁は進めない、縦走路はつながって通れる、鎖・ハシゴが資料どおりの順、ほかの山域に影響しない
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { newGame, step, NO_INPUT } from '../src/sim/game.ts';
import { cliffAt, isOff } from '../src/sim/offcourse.ts';
import { fineWeight } from '../src/sim/finedem.ts';
import { SUMMITS } from '../src/sim/ridge.ts';
import { gearEnds, RIDGE_GEAR } from '../src/sim/ridgegear.ts';
import { buildTerrain, cloneTerrain, gradAt, heightAt, heightBase, nearestTrail, placeByName, trailDistAt, type Terrain } from '../src/sim/terrain.ts';

const load = (id: string): Terrain => {
  const D = new URL(`../public/data/${id}/`, import.meta.url);
  return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
};
const LEDGER = JSON.parse(readFileSync(new URL('../data/sources/north-alps-spots.json', import.meta.url), 'utf8'));
let t: Terrain;
beforeAll(() => { t = load('alps'); }, 60_000);
const xz = (lat: number, lon: number) => [(lon - t.meta.lonW) * t.meta.mLon, (t.meta.latN - lat) * t.meta.mLat] as const;

describe('岩稜の頂', () => {
  for (const [name, y] of Object.entries(SUMMITS)) {
    it(`${name}：公表の ${y} m と 1.5 m 以内で、まわり 10 m でいちばん高い`, () => {
      const p = placeByName(t, name)!;
      expect(Math.abs(heightBase(t, p.x, p.z) - y)).toBeLessThan(1.5);
      for (let a = 0; a < 16; a++) expect(heightBase(t, p.x + Math.cos(a * 0.393) * 10, p.z + Math.sin(a * 0.393) * 10)).toBeLessThan(y + 0.5);
      expect(fineWeight(t.ridge!, p.x, p.z)).toBeGreaterThan(0.95);
    });
  }
  it('北穂・西穂・間ノ岳・独標は、縦走路が頂を通る', () => {
    for (const n of ['北穂高岳', '西穂高岳', '間ノ岳', '西穂独標']) { const p = placeByName(t, n)!; expect(trailDistAt(t, p.x, p.z), n).toBeLessThan(4); }
  });
});

describe('岩稜の道と岩壁', () => {
  it('縦走路は途切れず、道の上の勾配は手足で登れるまで（70° 以下）', () => {
    for (const id of ['daikiretto', 'kitaho_hotaka', 'okuho_saiho', 'tsurione']) {
      for (const [la, lo] of LEDGER.routes.find((r: { id: string }) => r.id === id).polyline) {
        const [x, z] = xz(la, lo);
        // 地図の線から、寄せた幅（頂へ 32 m まで）の中に道がある
        expect(nearestTrail(t, x, z).dist, `${id} ${la},${lo}`).toBeLessThan(34);
      }
    }
    for (const tr of t.trails) for (const p of tr.pts) if (!tr.oneway && fineWeight(t.ridge!, p.x, p.z) > 0.5) expect(Math.abs(p.grade), `${p.x.toFixed()},${p.z.toFixed()}`).toBeLessThan(2.75);
  });
  it('道の両わきは切り立っている（大キレットと馬の背で、道から 25 m 以内に 45° を超える斜面が両側か片側にある）', () => {
    for (const [la, lo] of [[36.30693, 137.65044], [36.3083, 137.64918], [36.28891, 137.64727]]) {
      const [x, z] = xz(la, lo);
      let m = 0;
      for (let a = 0; a < 24; a++) for (const r of [10, 17, 25]) m = Math.max(m, Math.hypot(...(gradAt(t, x + Math.cos(a * 0.262) * r, z + Math.sin(a * 0.262) * r) as [number, number])));
      expect(m, `${la},${lo}`).toBeGreaterThan(1);
    }
  });
  it('道の外の岩壁へは、歩いて入れない（どちらの向きへ踏み出しても）', () => {
    // 岩稜の道から 8〜30 m に、進めない崖のマスがある所を拾う
    const from: { x: number; z: number; a: number }[] = [];
    for (const tr of t.trails) for (let i = 0; i < tr.pts.length; i += 7) {
      const p = tr.pts[i];
      if (tr.oneway || fineWeight(t.ridge!, p.x, p.z) < 0.9) continue;
      for (let a = 0; a < 6.28; a += 0.785) if (cliffAt(t, p.x + Math.cos(a) * 18, p.z + Math.sin(a) * 18) && trailDistAt(t, p.x + Math.cos(a) * 18, p.z + Math.sin(a) * 18) > 6) { from.push({ x: p.x, z: p.z, a }); break; }
    }
    expect(from.length).toBeGreaterThan(20);
    for (const f of from.filter((_, i) => i % Math.ceil(from.length / 12) === 0)) {
      const s = newGame({ terrain: cloneTerrain(t), stops: ['北穂高小屋'], weather: 'clear', hazard: 0, seed: 3, quiet: true });
      const p = s.player;
      p.x = f.x; p.z = f.z; p.y = heightAt(s.terrain, f.x, f.z); s.auto = false;
      for (let k = 0; k < 400; k++) {
        step(s, { ...NO_INPUT, mx: Math.cos(f.a), mz: Math.sin(f.a) }, 0.1);
        if (p.mode === 'slide' || s.off.fell) break;
        if (isOff(s, p.x, p.z, trailDistAt(s.terrain, p.x, p.z))) expect(cliffAt(s.terrain, p.x, p.z), `${f.x.toFixed()},${f.z.toFixed()}`).toBe(false);
      }
    }
  });
  it('山頂・小屋・道の上は、岩稜の崖のマスに閉じこめられない', () => {
    for (const n of ['北穂高小屋', '穂高岳山荘', '南岳小屋']) { const p = placeByName(t, n)!; expect(cliffAt(t, p.x, p.z), n).toBe(false); }
  });
});

describe('鎖とハシゴ', () => {
  const at = (n: string) => { const g = RIDGE_GEAR.find((q) => q.name.startsWith(n))!, [a] = gearEnds(t, g); return nearestTrail(t, a.x, a.z); };
  it('表のハシゴ・鎖が、どれも道に付いている', () => {
    for (const g of RIDGE_GEAR) {
      const [{ x, z }] = gearEnds(t, g);
      const P = t.trails.filter((tr) => !tr.oneway).flatMap((tr) => tr.pts).filter((p) => Math.hypot(p.x - x, p.z - z) < 35);
      expect(P.some((p) => (g.kind === 'ladder' ? p.feat === 'ladder' : p.chain && !p.rock)), g.name).toBe(true);
    }
  });
  it('飛騨泣きは A 沢のコルより北穂高岳の側で、コルから登る', () => {
    const col = LEDGER.spots.find((s: { id: string }) => s.id === 'dk_acol'), [, cz] = xz(col.start.lat, col.start.lon);
    const h = at('飛騨泣き');
    expect(h.pt.z).toBeGreaterThan(cz - 5);
    const g = RIDGE_GEAR.find((q) => q.name === '飛騨泣き')!, [bx, bz] = xz(...g.b!);
    expect(heightBase(t, bx, bz)).toBeGreaterThan(h.pt.y + 40);
  });
  it('馬の背に鎖はない（鎖のない岩場）', () => {
    const [x, z] = xz(36.28891, 137.64727), h = nearestTrail(t, x, z);
    expect(!h.pt.chain || !!h.pt.rock).toBe(true);
  });
});

it('ほかの山域には岩稜の地形が混ざらない', () => { expect(load('tanigawa').ridge).toBeNull(); }, 60_000);
