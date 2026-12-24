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

const load = (r: string): Terrain => {
  const D = new URL(`../public/data/${r}/`, import.meta.url);
  return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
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
