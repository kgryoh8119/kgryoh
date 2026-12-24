// 小屋の前庭・テント場・ヘリポート（yards.ts）：コース外・高山植物の扱いにせず、植物も生やさない
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, heightAt, insideHut, slopeAt, trailDistAt, type HutBox, type Terrain } from '../src/sim/terrain.ts';
import { mayTread, onYard } from '../src/sim/yards.ts';
import { isOff } from '../src/sim/offcourse.ts';
import { scrubAt, SCRUB_SP } from '../src/sim/scrub.ts';
import { treesNear } from '../src/sim/trees.ts';
import { newGame, step, NO_INPUT } from '../src/sim/game.ts';
import { tentSpots } from '../src/sim/tents.ts';
import { polyDist, yardPlanY } from '../src/sim/hutplace.ts';
import { fenceHit, goodHalf, yardFences } from '../src/sim/yardfence.ts';

const load = (r: string, season = 'summer'): Terrain => {
  const D = new URL(`../public/data/${r}/`, import.meta.url);
  return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), season as 'summer');
};
/** 入口のある棟の正面、10 m 先まで・左右 5 m の点（建物の中と急な所は除く） */
function front(t: Terrain, m: HutBox): [number, number][] {
  const e = t.huts.find((q) => q.placeId === m.placeId && q.block?.def.board) ?? m;
  const [fu, fv] = e.block?.front ?? [1, 0], c = Math.cos(e.rot), s = Math.sin(e.rot), out: [number, number][] = [];
  for (let k = 1; k <= 10; k++) for (let o = -5; o <= 5; o++) {
    const u = fu * (e.hw + k) + (fu ? 0 : o), v = fv * (e.hd + k) + (fv ? 0 : o), x = e.x + u * c + v * s, z = e.z - u * s + v * c;
    if (!t.huts.some((h) => insideHut(h, x, z, 0)) && slopeAt(t, x, z) < 0.35) out.push([x, z]);
  }
  return out;
}

const STOPS: Record<string, string[]> = { alps: ['燕山荘', '大天荘'], fuji: ['東洋館', '太子館'] };

describe('小屋の前庭', () => {
  for (const r of ['alps', 'fuji']) it(`${r}：どの小屋も、入口の前はコース外の扱いにならない`, () => {
    const t = load(r), s = newGame({ terrain: t, quiet: true, weather: 'clear', season: 'summer', seed: 3, stops: STOPS[r], startHour: 9 });
    let n = 0;
    for (const m of t.huts) {
      if (m.annex || (m.block && !m.block.def.main) || heightAt(t, m.x, m.z) < 2000) continue;
      const bad = front(t, m).filter(([x, z]) => isOff(s, x, z, trailDistAt(t, x, z)));
      expect(bad.length, m.name).toBe(0);
      n++;
    }
    expect(n).toBeGreaterThan(15);
  });

  it('テント場のテントの所とヘリポートも、コース外の扱いにならない', () => {
    const t = load('alps'), s = newGame({ terrain: t, quiet: true, weather: 'clear', season: 'summer', seed: 3, stops: STOPS.alps, startHour: 9 });
    for (const p of t.places) if (p.kind === 'tentsite') for (const q of tentSpots(t, p, 1)) if (slopeAt(t, q.x, q.z) < 0.35) expect(isOff(s, q.x, q.z, trailDistAt(t, q.x, q.z)), p.name).toBe(false);
    for (const h of t.helipads) expect(isOff(s, h.x, h.z, trailDistAt(t, h.x, h.z)), h.hut).toBe(false);
  });

  it('燕山荘の入口の前を歩き回っても「高山植物」の知らせは出ず、ハイマツも木も生えない', () => {
    const t = load('alps'), m = t.huts.find((h) => h.name === '燕山荘' && h.block?.def.main)!, pts = front(t, m);
    expect(pts.length).toBeGreaterThan(60);
    for (const [x, z] of pts) { expect(mayTread(t, x, z)).toBe(true); expect(treesNear(t, x, z, 1).length).toBe(0); }
    for (let gz = Math.floor((m.z - 40) / SCRUB_SP); gz <= (m.z + 40) / SCRUB_SP; gz++) for (let gx = Math.floor((m.x - 40) / SCRUB_SP); gx <= (m.x + 40) / SCRUB_SP; gx++) {
      const q = scrubAt(t, gx, gz);
      if (q) expect(onYard(t, q.x, q.z)).toBe(false);
    }
    const s = newGame({ terrain: t, quiet: true, weather: 'clear', season: 'summer', seed: 3, stops: ['燕山荘', '大天荘'], startHour: 9 });
    s.autoQuake = false; s.timeScale = 1; // 庭の中を、半径 4 m ほどの円で歩く
    const [cx, cz] = pts[Math.floor(pts.length / 2)];
    s.player.x = cx; s.player.z = cz; s.player.y = heightAt(t, cx, cz);
    for (let i = 0; i < 600; i++) { s.calm = 14; const a = i / 25; step(s, { ...NO_INPUT, mx: Math.sin(a), mz: Math.cos(a) }, 0.1); s.events.length = 0; }
    expect(s.stats.dist).toBeGreaterThan(20);
    expect(s.off.plants).toBe(0);
  });

  it('庭の外のハイマツは残り、踏めば今までどおり数える', () => {
    const t = load('alps'), m = t.huts.find((h) => h.name === '三俣山荘' && h.block?.def.main)!;
    let left = 0;
    for (let gz = Math.floor((m.z - 60) / SCRUB_SP); gz <= (m.z + 60) / SCRUB_SP; gz++) for (let gx = Math.floor((m.x - 60) / SCRUB_SP); gx <= (m.x + 60) / SCRUB_SP; gx++) if (scrubAt(t, gx, gz)?.kind === 'pine') left++;
    expect(left).toBeGreaterThan(20);
  });
});

describe('山荘の前の庭', () => {
  const sum = load('alps'), y = sum.sites!.yards[0];
  const S0 = (e: number, s: number) => y.at(e, s);

  it('燕山荘の庭：平らで、玄関の前から本館の東わきまで続き、植物の扱いにならない', () => {
    // 玄関の前、東の帯（本館の東の壁ぞい）、西のふち
    for (const [e, s] of [[-1, -48], [5, -50], [10.9, -42], [11.8, -36], [12.7, -30], [-9, -49]] as const) {
      const [x, z] = S0(e, s);
      expect(yardPlanY(sum.sites, x, z), `${e},${s}`).toBeCloseTo(y.y + 0.05, 2);
      expect(Math.abs(heightAt(sum, x, z) - y.y), `${e},${s}`).toBeLessThan(0.35);
      expect(mayTread(sum, x, z)).toBe(true);
      expect(treesNear(sum, x, z, 1).length).toBe(0);
    }
  });

  it('燕山荘の登山道：石段を上がって庭を通り、柵・石垣・置いた物に当たらない', () => {
    let on = 0;
    for (const tr of sum.trails) for (let i = 1; i < tr.pts.length; i++) {
      const a = tr.pts[i - 1], b = tr.pts[i];
      if (Math.hypot(a.x - S0(0, -50)[0], a.z - S0(0, -50)[1]) > 45) continue;
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.3);
      for (let k = 0; k < n; k++) {
        const p = (q: number): [number, number] => [a.x + ((b.x - a.x) * q) / n, a.z + ((b.z - a.z) * q) / n];
        expect(fenceHit(sum, ...p(k), ...p(k + 1)), `${tr.name} ${p(k)}`).toBeNull();
        if (yardPlanY(sum.sites, ...p(k)) !== null) on++;
      }
    }
    expect(on).toBeGreaterThan(50);
  });

  it('燕山荘のテーブルと長いす：庭の上にあり、建物に重ならず、道から離れ、冬は置かない', () => {
    const goods = y.def.goods, tables = goods.filter((g) => g.k === 'table');
    expect(tables.length).toBeGreaterThanOrEqual(12);
    for (const g of goods) {
      const [x, z] = y.at(g.e, g.s), a = (g.az * Math.PI) / 180, [h, w] = goodHalf(g);
      for (const u of [-1, 0, 1]) for (const v of [-1, 1]) {
        const px = x + Math.sin(a) * h * u + Math.cos(a) * w * v, pz = z - Math.cos(a) * h * u + Math.sin(a) * w * v, l = `${g.k} ${g.e},${g.s}`;
        expect(polyDist(y.poly, px, pz), l).toBeLessThan(0.1);
        expect(sum.huts.some((o) => insideHut(o, px, pz, 0)), l).toBe(false);
        expect(trailDistAt(sum, px, pz), l).toBeGreaterThan(0.7);
      }
    }
    const win = load('alps', 'winter');
    expect(yardFences(win).length).toBeLessThan(yardFences(sum).length - goods.length * 3);
  });

  it('燕山荘の庭を 10 m 以上歩いても「高山植物」の知らせは出ない', () => {
    const s = newGame({ terrain: sum, quiet: true, weather: 'clear', season: 'summer', seed: 3, stops: STOPS.alps, startHour: 9 });
    s.autoQuake = false; s.timeScale = 1;
    [s.player.x, s.player.z] = S0(-6, -48.5); s.player.y = heightAt(sum, s.player.x, s.player.z);
    for (let i = 0; i < 260; i++) { s.calm = 14; step(s, { ...NO_INPUT, mx: 1, mz: 0 }, 0.1); s.events.length = 0; }
    expect(s.stats.dist).toBeGreaterThan(10);
    expect(s.off.plants).toBe(0);
  });

  it('槍ヶ岳山荘の広場：北の端の先は、机にも柵にも当たらずに外から入れる', () => {
    const f = yardFences(sum);
    for (const tr of sum.trails) for (let i = 1; i < tr.pts.length; i++) {
      const a = tr.pts[i - 1], b = tr.pts[i];
      if (Math.hypot(a.x - f[0][2], a.z - f[0][3]) > 25) continue;
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.3);
      for (let k = 0; k < n; k++) {
        const p = (q: number): [number, number] => [a.x + ((b.x - a.x) * q) / n, a.z + ((b.z - a.z) * q) / n];
        expect(fenceHit(sum, ...p(k), ...p(k + 1)), `${tr.name}`).toBeNull();
      }
    }
  });
});
