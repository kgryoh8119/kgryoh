// 山の陰：谷に日が当たる時刻と、ご来光
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore, decodeRing } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, heightAt, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { buildShadeGrid, sunlitAt, sweepShade, SHADE_LIFT, type ShadeGrid } from '../src/sim/shade.ts';
import { dayOfYear, sunPosition, sunTimes } from '../src/sim/season.ts';
import { newGame, step, NO_INPUT } from '../src/sim/game.ts';
import type { RegionId } from '../src/sim/regions.ts';

const world = (id: RegionId) => {
  const D = new URL(`../public/data/${id}/`, import.meta.url), f = (n: string) => new Uint8Array(readFileSync(new URL(n, D)));
  const t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), f('core.bin.gz')), 'summer');
  return { t, g: buildShadeGrid(t, { near: decodeRing(f('near.bin.gz')), mid: decodeRing(f('mid.bin.gz')), far: decodeRing(f('far.bin.gz')) }) };
};
/** いちばん長く日が当たる間の、始めと終わり */
const window_ = (t: Terrain, g: ShadeGrid, x: number, z: number, m: number, d: number) => {
  const y = heightAt(t, x, z); let best = [0, 0], a = 0, on = false;
  for (let h = 4; h < 19.5; h += 1 / 30) {
    const s = sunPosition(dayOfYear(m, d), h, t.region.sun), lit = sunlitAt(g, x, z, y, s.elev, s.azim) > 0.5;
    if (lit && !on) a = h;
    if (lit && h - a > best[1] - best[0]) best = [a, h];
    on = lit;
  }
  return best;
};
const hm = (s: string) => { const [h, m] = s.split(':').map(Number); return h + m / 60; };

describe('山の陰', () => {
  let W: ReturnType<typeof world>;
  beforeAll(() => { W = world('alps'); });
  it('日が当たる時刻が、標高のデータから計算した表と 20 分以内で合う', () => {
    const { t, g } = W;
    const T: Record<string, [number, number, string, string][]> = {
      横尾山荘: [[5, 4, '7:23', '16:30'], [8, 5, '7:28', '16:40'], [10, 3, '8:13', '15:40']],
      槍沢ロッヂ: [[5, 4, '6:06', '15:41'], [8, 5, '6:14', '16:01'], [10, 3, '6:38', '13:47'], [12, 30, '8:04', '11:55']],
      涸沢ヒュッテ: [[5, 4, '5:43', '16:22'], [8, 5, '5:51', '16:34']],
      槍ヶ岳山荘: [[5, 4, '4:55', '18:41'], [10, 3, '5:39', '17:35'], [12, 30, '6:58', '16:47']],
      燕山荘: [[5, 4, '4:52', '18:34'], [8, 5, '4:57', '18:47'], [10, 3, '5:40', '17:31'], [12, 30, '6:58', '16:43']],
      新穂高温泉: [[5, 4, '7:45', '15:44'], [10, 3, '8:17', '15:05']],
    };
    for (const [n, rows] of Object.entries(T)) {
      const p = t.places.find((q) => q.name.startsWith(n))!;
      for (const [m, d, a, b] of rows) {
        const [r, s] = window_(t, g, p.x, p.z, m, d);
        expect(Math.abs(r - hm(a)), `${n} ${m}/${d} 朝 ${r.toFixed(2)}`).toBeLessThan(1 / 3);
        expect(Math.abs(s - hm(b)), `${n} ${m}/${d} 夕 ${s.toFixed(2)}`).toBeLessThan(1 / 3);
      }
    }
  });
  it('格子の全部の計算（描画）と 1 点の計算（遊び）が合い、昼の稜線は陰にならない', () => {
    const { t, g } = W, out = new Float32Array(g.w * g.h);
    let same = 0, n = 0;
    for (const [m, d, h] of [[10, 3, 7], [8, 5, 6], [12, 30, 15]] as const) {
      const s = sunPosition(dayOfYear(m, d), h, t.region.sun);
      sweepShade(g, s.elev, s.azim, out);
      for (let i = 0; i < 400; i++) {
        const x = 2000 + (i * 397) % 14000, z = 2000 + (i * 911) % 16000, y = heightAt(t, x, z);
        const q = out[Math.round((z - g.z0) / g.cell) * g.w + Math.round((x - g.x0) / g.cell)];
        n++; if (y + SHADE_LIFT > q === sunlitAt(g, x, z, y, s.elev, s.azim) > 0.5) same++;
      }
    }
    expect(same / n).toBeGreaterThan(0.93);
    const noon = sunPosition(dayOfYear(8, 5), 12, t.region.sun);
    for (const q of t.places) if (q.kind === 'peak' || q.kind === 'hut') expect(sunlitAt(g, q.x, q.z, q.y, noon.elev, noon.azim), q.name).toBe(1);
  });
  it('高い所ほど日の出が早い：3,000 m で 7〜9 分', () => {
    const a = sunTimes(dayOfYear(8, 5)), b = sunTimes(dayOfYear(8, 5), 3000);
    expect((a.rise - b.rise) * 60).toBeGreaterThan(6); expect((a.rise - b.rise) * 60).toBeLessThan(10);
    expect(b.set).toBeGreaterThan(a.set);
  });
  it('ご来光は山頂のほか、東が開けた小屋の前でも起こり、谷と夕方には起こらない', () => {
    const go = (name: string, hour: number, mins: number) => {
      const s = newGame({ terrain: cloneTerrain(W.t), quiet: true, weather: 'clear', season: 'summer', stops: ['中房温泉（燕岳登山口）', '燕岳', '中房温泉（燕岳登山口）'], startHour: hour, targets: ['燕岳'], money: 300000 });
      const p = placeByName(s.terrain, name)!, at = (p as { top?: { x: number; z: number } }).top ?? p;
      s.autoQuake = false;
      s.player.x = at.x; s.player.z = at.z; s.player.y = heightAt(s.terrain, at.x, at.z);
      for (let i = 0; i < mins * 60 && !s.stats.sunrise; i++) step(s, NO_INPUT, 1);
      return s.stats.sunrise;
    };
    expect(go('燕岳', 4.5, 45)).toBe('燕岳');
    expect(go('燕山荘', 4.5, 45)).toMatch(/燕山荘/);
    expect(go('横尾山荘', 4.5, 60)).toBeNull();
    expect(go('燕岳', 18, 60)).toBeNull();
  });
});
