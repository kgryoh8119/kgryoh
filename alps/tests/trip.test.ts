// 山行記録（13-10）：歩いた道の記録・区間の時刻・GPX の書き出しと読み直し
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, NO_INPUT, step } from '../src/sim/game.ts';
import { legsOf, tripGpx } from '../src/sim/trip.ts';
import { parseGpx } from '../src/sim/gpx.ts';

let t: Terrain;
const D = new URL('../public/data/alps/', import.meta.url);
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); });

describe('山行記録', () => {
  it('自動で歩いた道と区間の時刻が残り、GPX に書いて読み直せる', () => {
    const s = newGame({ terrain: t, season: 'summer', stops: ['燕山荘', '燕岳', '燕山荘'], startHour: 8, weather: 'clear', quiet: true });
    step(s, { ...NO_INPUT, actions: ['auto'] }, 0.1);
    for (let i = 0; i < 60000 && !s.trip.at.every(Boolean); i++) { step(s, NO_INPUT, 0.1); if (!s.auto && i % 100 === 0) step(s, { ...NO_INPUT, actions: ['auto'] }, 0.1); }
    const legs = legsOf(s.trip);
    expect(legs.map((q) => `${q.from}→${q.to}`)).toEqual(['燕山荘→燕岳', '燕岳→燕山荘']);
    expect(legs[1].arrive).toBeGreaterThan(legs[0].arrive);
    for (const q of legs) { expect(q.ratio).toBeGreaterThan(0.4); expect(q.ratio).toBeLessThan(1.8); }
    // 点の間は 15 m ほど
    const p = s.trip.pts;
    expect(p.length).toBeGreaterThan(50);
    for (let i = 1; i < p.length; i++) expect(Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])).toBeLessThan(30);
    const text = tripGpx(s), r = parseGpx(text);
    expect(text).toContain('実際の山行ではありません');
    if (!r.ok) throw new Error(r.why);
    expect(r.gpx.pts.length).toBeGreaterThan(p.length * 0.9);
    expect(r.gpx.pts[0][0]).toBeCloseTo(t.meta.latN - p[0][1] / t.meta.mLat, 4);
    // 出発は日本時間の 8 時
    expect(new Date(r.gpx.pts[0][3]!).toISOString()).toMatch(/^2026-08-04T23:0/);
    expect(r.gpx.marks.map((m) => m.name)).toEqual(['燕山荘', '燕岳', '燕山荘']);
  });
  it('長い山行でも、点の数はふえすぎない', () => {
    const s = newGame({ terrain: t, season: 'summer', stops: ['燕山荘'], startHour: 8, weather: 'clear', quiet: true });
    s.trip.pts = Array.from({ length: 2400 }, (_, i) => [i * 15, 0, 2000, 8 + i / 300]);
    s.trip.pts[2399][0] = -1e5;
    step(s, NO_INPUT, 0.1);
    expect(s.trip.pts.length).toBeLessThan(1300);
    expect(s.trip.gap).toBe(30);
  });
});
