// 一ノ沢登山口（ヒエ平）：本当の位置・建物・駐車場・堰堤・道の地点・橋
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { DAM, ICHI, ICHI_LOTS, ICHI_SPOTS, damUT, ichiXZ } from '../src/sim/ichi.ts';
import { buildTerrain, fromLonLat, heightBase, insideHut, nearestTrail, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { treeAt, TREE_SP } from '../src/sim/trees.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);
const near = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);

describe('登山口', () => {
  it('資料の座標から 25 m 以内にあり、地図の端から 400 m 以上内側にある', () => {
    const p = placeByName(t, '一ノ沢登山口')!, [x, z] = fromLonLat(t, 137.77668, 36.33273);
    expect(near(p, { x, z })).toBeLessThan(25);
    expect(t.width - p.x).toBeGreaterThan(400);
  });
  it('広場は、長い向きに一定の傾きで、横には平ら', () => {
    const h = (s: number, r: number) => { const p = ichiXZ(s, r); return heightBase(t, p.x, p.z); };
    const g = (h(0, 0) - h(-20, 0)) / 20;
    expect(Math.abs(g)).toBeLessThan(0.14);
    for (let s = -21; s <= 1; s += 2) for (const r of [-3, -2, 0, 2, 3]) expect(Math.abs(h(s, r) - (h(-10, 0) + g * (s + 10))), `${s},${r}`).toBeLessThan(0.15);
  });
  it('登山相談所は右手の山側、お手洗いは左手の沢側。どちらも道をふさがない', () => {
    for (const [k, side] of [['guide', 1], ['wc', -1]] as const) {
      const l = t.blds.filter((q) => q.label === k);
      expect(l.length, k).toBe(1);
      const b = l[0];
      expect(Math.sign((b.x - ICHI.x) * ICHI.rx + (b.z - ICHI.z) * ICHI.rz)).toBe(side);
      for (const tr of t.trails) for (const p of tr.pts) if (near(b, p) < 30) expect(insideHut(b, p.x, p.z, 0.9)).toBe(false);
    }
    const names = t.marks!.boards.filter((b) => near(b, ICHI) < 40).map((b) => b.text);
    for (const n of ['登山相談所', 'お手洗い', '登山届ポスト', '常念岳 登山口']) expect(names.filter((q) => q === n).length, n).toBe(1);
  });
  it('車道と登山道は、登山口でつながっている', () => {
    const at = (k: string) => Math.min(...t.trails.filter((q) => q.kind === k).flatMap((q) => q.pts.map((p) => near(p, ICHI))));
    expect(at('road')).toBeLessThan(3);
    expect(at('path')).toBeLessThan(3);
  });
});

describe('駐車場', () => {
  it('第 1 は林道を 0.9〜1.4 km 下った所、第 2 はその先', () => {
    for (const q of ICHI_LOTS) expect(Math.min(...[-1, 0, 1].map((k) => nearestTrail(t, q.at.x + Math.sin(q.a) * q.hd * k, q.at.z + Math.cos(q.a) * q.hd * k).dist)), q.name).toBeLessThan(12);
    expect(near(ICHI_LOTS[0].at, ICHI)).toBeGreaterThan(800);
    expect(near(ICHI_LOTS[0].at, ICHI)).toBeLessThan(1400);
    expect(near(ICHI_LOTS[1].at, ICHI)).toBeGreaterThan(near(ICHI_LOTS[0].at, ICHI));
  });
  it('車は平らな所に並び、道の上に停まっていない', () => {
    expect(t.marks!.cars.length).toBeGreaterThan(15);
    for (const c of t.marks!.cars) {
      expect(nearestTrail(t, c.x, c.z).dist).toBeGreaterThan(3.9);
      const h = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([a, b]) => heightBase(t, c.x + a, c.z + b));
      expect(Math.max(...h) - Math.min(...h), `${c.x},${c.z}`).toBeLessThan(0.7);
    }
  });
});

describe('堰堤', () => {
  it('上流の河原は水通しの高さ近くまで埋まり、下流は 2.5 m 以上低い', () => {
    const at = (d: number) => heightBase(t, DAM.a.x + DAM.ex * DAM.u + DAM.dx * d, DAM.a.z + DAM.ez * DAM.u + DAM.dz * d), I = t.ichi!.dam;
    for (const d of [-20, -12, -4]) expect(at(d)).toBeGreaterThan(I.notch - 0.6);
    for (const d of [4, 10, 18]) expect(at(d)).toBeLessThan(I.notch - 2.5);
  });
  it('川は水通しを通る', () => {
    let hit = 0;
    for (const L of t.rivers) for (let i = 1; i < L.length; i++) {
      const [u0, d0] = damUT(L[i - 1][0], L[i - 1][1]), [u1, d1] = damUT(L[i][0], L[i][1]);
      if (d0 * d1 > 0 || Math.min(u0, u1) < 0 || Math.max(u0, u1) > DAM.len) continue;
      const u = u0 + ((u1 - u0) * -d0) / (d1 - d0 || 1);
      expect(Math.abs(u - DAM.u)).toBeLessThan(DAM.notch);
      hit++;
    }
    expect(hit).toBeGreaterThan(0);
  });
});

describe('一ノ沢の道', () => {
  it('地点は登る順に並び、標識の標高との差は 70 m まで', () => {
    let y = heightBase(t, ICHI.x, ICHI.z);
    for (const q of ICHI_SPOTS) {
      const p = placeByName(t, q.name)!;
      expect(p.y, q.name).toBeGreaterThan(y);
      y = p.y;
      if (q.alt) expect(Math.abs(p.y - q.alt), q.name).toBeLessThan(70);
      expect(t.marks!.boards.some((b) => b.text === q.name && near(b, p) < 6), q.name).toBe(true);
    }
  });
  it('山の神の鳥居と祠は道の外にあり、ベンチが 4 か所ある', () => {
    const s = t.marks!.bits.filter((b) => b.kind === 'shrine');
    expect(s.length).toBe(1);
    expect(nearestTrail(t, s[0].x, s[0].z).dist).toBeGreaterThan(2);
    expect(nearestTrail(t, s[0].x, s[0].z).dist).toBeLessThan(6);
    for (const n of ['大滝', '第1ベンチ', '第2ベンチ', '第3ベンチ']) expect(t.benches.some((b) => b.name === n), n).toBe(true);
  });
  it('小さな沢と笠原沢を丸太の橋で渡る', () => {
    expect(t.bridges.filter((b) => b.kind === 'log' && b.x > 16000 && b.x < 19205 && b.z > 9600 && b.z < 10100).length).toBeGreaterThanOrEqual(3);
  });
  it('道の上に木の幹がない（登山口から 600 m）', () => {
    for (const tr of t.trails) if (tr.kind === 'path') for (const p of tr.pts) {
      if (near(p, ICHI) > 600) continue;
      const i = Math.floor(p.x / TREE_SP), j = Math.floor(p.z / TREE_SP);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = treeAt(t, i + a, j + b); if (q) expect(near(q, p)).toBeGreaterThan(0.6); }
    }
  });
});
