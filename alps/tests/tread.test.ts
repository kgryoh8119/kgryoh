// 登山道の足もとの平場（render/tread.ts）：横の傾き、継ぎ目、平らにしない所、雪、重さ
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, heightAt, type Terrain } from '../src/sim/terrain.ts';
import type { SeasonId } from '../src/sim/season.ts';
import { SUB, TREAD, cutTread, treadY, type TreadCut } from '../src/render/tread.ts';
import { addRoads, roadAt } from '../src/render/roadribbon.ts';

const load = (id: string, se: SeasonId = 'summer') => { const D = new URL(`../public/data/${id}/`, import.meta.url); return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), se); };
const alps = load('alps'), tanzawa = load('tanzawa');
const CELL = 3, V1 = SUB + 1;

/** 中心のまわりの 3 m 格子（ground.ts と同じ分け方）に平場を入れ、描く地面の高さを返す */
function around(t: Terrain, px: number, pz: number, n = 96) {
  const x0 = Math.round(px / CELL) * CELL - (n / 2) * CELL, z0 = Math.round(pz / CELL) * CELL - (n / 2) * CELL, N = n + 1;
  const hs = Float32Array.from({ length: N * N }, (_, k) => heightAt(t, x0 + (k % N) * CELL, z0 + Math.floor(k / N) * CELL));
  const cut = cutTread(t, x0, z0, CELL, n, hs, 120, 120);
  const at = (x: number, z: number) => { const fx = (x - x0) / CELL, fz = (z - z0) / CELL, i = Math.floor(fx), j = Math.floor(fz); return { i, j, u: fx - i, v: fz - j, id: cut ? cut.cell[j * n + i] : -1 }; };
  const base = (i: number, j: number, u: number, v: number) => {
    const k = j * N + i, a = hs[k], b = hs[k + 1], c = hs[k + N], d = hs[k + N + 1];
    if ((i + j) & 1) return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
    return v > u ? a + (d - c) * u + (c - a) * v : a + (b - a) * u + (d - b) * v;
  };
  const surf = (x: number, z: number) => { const q = at(x, z); return q.id < 0 ? base(q.i, q.j, q.u, q.v) : treadY(cut!, q.id, q.u, q.v); };
  const flat = (x: number, z: number) => { const q = at(x, z); return base(q.i, q.j, q.u, q.v); };
  return { x0, z0, n, hs, cut, surf, flat };
}
const deg = (v: number) => (Math.atan(Math.abs(v)) * 180) / Math.PI;
/** 登山道の点で、横に急な所（元の地面で 20° より急）を、最大 want か所。設備・水・広場のある点は除く */
function steep(t: Terrain, want: number, box?: [number, number, number, number]) {
  const out: { x: number; z: number; nx: number; nz: number }[] = [];
  for (const tr of t.trails) {
    if (tr.kind !== 'path' || tr.oneway) continue;
    for (let i = 5; i + 5 < tr.pts.length; i += 12) {
      const a = tr.pts[i], b = tr.pts[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l < 0.5 || a.x < 300 || a.z < 300 || a.x > t.width - 300 || a.z > t.depth - 300) continue;
      if (box && (a.x < box[0] || a.x > box[1] || a.z < box[2] || a.z > box[3])) continue;
      if (tr.pts.slice(i - 3, i + 4).some((p) => p.chain || p.feat)) continue;
      const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
      if (deg((heightAt(t, x + nx, z + nz) - heightAt(t, x - nx, z - nz)) / 2) > 20) out.push({ x, z, nx, nz });
    }
  }
  const st = Math.max(1, Math.floor(out.length / want));
  return out.filter((_, i) => i % st === 0).slice(0, want);
}

describe('登山道の平場', () => {
  it.each([['北アルプス', alps, 40], ['丹沢', tanzawa, 25]] as const)('%s：横に急な斜面を横切る道でも、足もと（左右 0.3 m）はほぼ平ら', (_, t, n) => {
    const P = steep(t, n), before: number[] = [], after: number[] = [];
    expect(P.length).toBeGreaterThan(n / 2);
    for (const p of P) {
      const g = around(t, p.x, p.z, 16), tilt = (f: (x: number, z: number) => number) => deg((f(p.x + p.nx * 0.3, p.z + p.nz * 0.3) - f(p.x - p.nx * 0.3, p.z - p.nz * 0.3)) / 0.6);
      before.push(tilt(g.flat)); after.push(tilt(g.surf));
    }
    const mid = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
    expect(mid(before)).toBeGreaterThan(20); expect(mid(after)).toBeLessThan(6);
    expect(after.filter((v) => v > 20).length / after.length).toBeLessThan(0.15); // 岩稜・沢の渡りは控えめにしか平らにしない
  });

  it('山側は削り、谷側は盛る。平場の外 3 m では、もとの斜面のまま', () => {
    let cut = 0, fill = 0;
    for (const p of steep(alps, 20)) {
      const g = around(alps, p.x, p.z, 16), up = heightAt(alps, p.x + p.nx, p.z + p.nz) > heightAt(alps, p.x - p.nx, p.z - p.nz) ? 1 : -1;
      const d = (o: number) => { const x = p.x + p.nx * o * up, z = p.z + p.nz * o * up; return g.surf(x, z) - g.flat(x, z); };
      if (d(TREAD - 0.1) < -0.05) cut++;
      if (d(-TREAD) > 0.02) fill++;
    }
    expect(cut).toBeGreaterThan(15); expect(fill).toBeGreaterThan(8);
  });

  it('マスの継ぎ目に、すき間も段もない', () => {
    const p = steep(alps, 3)[1], g = around(alps, p.x, p.z), c = g.cut!;
    let worst = 0, n = 0;
    for (const key of c.cells) {
      const i = key % g.n, j = (key / g.n) | 0, x = g.x0 + i * CELL, z = g.z0 + j * CELL, e = 1e-4;
      for (let q = 0.05; q < 1; q += 0.1) for (const [a, b] of [[[x - e, z + q * CELL], [x + e, z + q * CELL]], [[x + CELL - e, z + q * CELL], [x + CELL + e, z + q * CELL]], [[x + q * CELL, z - e], [x + q * CELL, z + e]], [[x + q * CELL, z + CELL - e], [x + q * CELL, z + CELL + e]]]) { worst = Math.max(worst, Math.abs(g.surf(a[0], a[1]) - g.surf(b[0], b[1]))); n++; }
    }
    expect(n).toBeGreaterThan(1000); expect(worst).toBeLessThan(0.005);
    // 細かく分けないマスと接する辺の点は、辺の端に寄せてある（三角形の辺の途中に点を置かない）
    const has = (k: number) => c.cell[k] >= 0;
    for (const [m, key] of c.cells.entries()) if (!has(key - 1)) for (let b = 1; b < SUB; b++) { const v = c.v[m * V1 * V1 + b * V1]; expect(v === 0 || v === SUB).toBe(true); }
  });

  it('鎖場・ハシゴ・槍の穂先は平らにしない', () => {
    const d = (c: TreadCut, g: ReturnType<typeof around>, x: number, z: number) => { const i = Math.floor((x - g.x0) / CELL), j = Math.floor((z - g.z0) / CELL), id = c.cell[j * g.n + i]; return id < 0 ? 0 : Math.abs(g.surf(x, z) - g.flat(x, z)); };
    let n = 0;
    for (const tr of alps.trails) for (let i = 4; i + 5 < tr.pts.length && n < 25; i += 9) {
      if (!tr.pts.slice(i - 4, i + 5).every((p) => p.chain || p.feat === 'ladder')) continue;
      const p = tr.pts[i], g = around(alps, p.x, p.z, 16);
      n++; if (g.cut) expect(d(g.cut, g, p.x, p.z)).toBeLessThan(0.12); // となりの道の平場のふちが、わずかにかかるだけ
    }
    expect(n).toBeGreaterThan(5);
    const P = alps.patch!, g = around(alps, (P.x0 + P.x1) / 2, (P.z0 + P.z1) / 2);
    for (const key of g.cut?.cells ?? []) { const x = g.x0 + ((key % g.n) + 0.5) * CELL, z = g.z0 + (Math.floor(key / g.n) + 0.5) * CELL; expect(x > P.x0 && x < P.x1 && z > P.z0 && z < P.z1).toBe(false); }
  });

  it('雪が深い季節は、平場が雪に埋まって、ただの斜面になる', () => {
    const w = load('alps', 'winter'), P = steep(alps, 12).filter((p) => { const k = Math.round(p.z / w.cell) * w.nx + Math.round(p.x / w.cell); return w.snow[k] > 0.8; });
    expect(P.length).toBeGreaterThan(3);
    for (const p of P) { const g = around(w, p.x, p.z, 16); expect(Math.abs(g.surf(p.x + p.nx * 0.5, p.z + p.nz * 0.5) - g.flat(p.x + p.nx * 0.5, p.z + p.nz * 0.5))).toBeLessThan(0.1); }
  });

  it('地形のデータ（歩く速さ・滑落の判定に使う）は変えない', () => {
    const h = Float32Array.from(alps.h), p = steep(alps, 1)[0];
    around(alps, p.x, p.z); expect(alps.h.every((v, i) => v === h[i])).toBe(true);
  });
});

describe('車道・林道', () => {
  it('路面に、山側の土手が食い込まない（登山道が並んで走る所も）', () => {
    const o = tanzawa.places.find((p) => p.name === '大倉')!;
    const near = tanzawa.trails.filter((r) => r.kind !== 'path').flatMap((r) => r.pts.slice(1, -1).map((p, i) => ({ r, i: i + 1, p }))).filter((q) => Math.hypot(q.p.x - o.x, q.p.z - o.z) < 1500);
    let n = 0, bad = 0;
    for (let k = 0; k < near.length; k += Math.ceil(near.length / 12)) {
      const { p } = near[k], g = around(tanzawa, p.x, p.z, 64), out = { pos: [] as number[], nor: [] as number[], cols: [] as number[], idx: [] as number[] };
      addRoads(tanzawa, out, (x, z, m = 0) => Math.max(Math.abs(x - p.x), Math.abs(z - p.z)) < 60 - m, g.surf, () => false);
      for (let q = 0; q < out.idx.length; q += 3) {
        const v = [0, 1, 2].map((e) => out.idx[q + e]);
        if (v.some((e) => e % 7 === 0 || e % 7 === 6)) continue; // 路肩は地面の下へ沈める
        const f = (e: number) => (out.pos[v[0] * 3 + e] + out.pos[v[1] * 3 + e] + out.pos[v[2] * 3 + e]) / 3;
        n++; if (g.surf(f(0), f(2)) > f(1) + 0.02) bad++;
      }
    }
    expect(n).toBeGreaterThan(3000); expect(bad / n).toBeLessThan(0.003);
  });

  it('曲線は、折れ線の点を必ず通る', () => {
    const P = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 14, z: 8 }, { x: 30, z: 9 }];
    for (let i = 0; i < 3; i++) { const a = roadAt(P, i, 0), b = roadAt(P, i, 1); expect(Math.hypot(a.x - P[i].x, a.z - P[i].z)).toBeLessThan(1e-9); expect(Math.hypot(b.x - P[i + 1].x, b.z - P[i + 1].z)).toBeLessThan(1e-9); expect(Math.hypot(a.dx, a.dz)).toBeCloseTo(1); }
  });
});

it('重さ：道の多い大倉でも、足した三角形は 13 万まで', () => {
  const o = tanzawa.places.find((p) => p.name === '大倉')!, n = 256, x0 = Math.round(o.x / CELL) * CELL - (n / 2) * CELL, z0 = Math.round(o.z / CELL) * CELL - (n / 2) * CELL, N = n + 1;
  const hs = Float32Array.from({ length: N * N }, (_, k) => heightAt(tanzawa, x0 + (k % N) * CELL, z0 + Math.floor(k / N) * CELL));
  const c = cutTread(tanzawa, x0, z0, CELL, n, hs, 226, 130)!;
  expect(c.cells.length * SUB * SUB * 2).toBeLessThan(130_000); expect(c.cells.length).toBeGreaterThan(100);
});
