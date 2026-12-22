// 上高地の建物（17-1）：地理院の外形で建ち、道をふさがず、案内の板が付く
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, insideHut, type Terrain } from '../src/sim/terrain.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);

describe('上高地の建物', () => {
  it('河童橋のまわりと、バスターミナルのまわりに建物がある', () => {
    const near = (n: string, r: number) => { const p = t.places.find((q) => q.name === n)!; return t.blds.filter((b) => Math.hypot(b.x - p.x, b.z - p.z) < r).length; };
    expect(near('上高地バスターミナル', 80)).toBeGreaterThan(5);
    expect(near('河童橋', 100)).toBeGreaterThan(8);
  });
  it('登山道・遊歩道のまん中は、壁のある建物の外にある', () => {
    const wall = t.blds.filter((b) => b.label !== 'open' && b.label !== 'gate');
    const x0 = Math.min(...wall.map((b) => b.x)) - 60, x1 = Math.max(...wall.map((b) => b.x)) + 60, z0 = Math.min(...wall.map((b) => b.z)) - 60;
    for (const tr of t.trails) for (const p of tr.pts) if (p.x > x0 && p.x < x1 && p.z > z0) for (const b of wall) if (Math.abs(b.x - p.x) < 60 && Math.abs(b.z - p.z) < 60) expect(insideHut(b, p.x, p.z), `${b.label} ${b.x},${b.z}`).toBe(false);
  });
  it('ほかの登山口にも建物・駐車場・登山届ポストがある（18-9）', () => {
    for (const [n, r, k] of [['新穂高温泉', 200, 12], ['中房温泉（燕岳登山口）', 260, 10], ['一ノ沢登山口', 60, 2], ['三股登山口', 60, 2]] as const) {
      const p = t.places.find((q) => q.name === n)!;
      expect(t.blds.filter((b) => Math.hypot(b.x - p.x, b.z - p.z) < r).length, n).toBeGreaterThanOrEqual(k);
      expect(t.marks!.boards.some((b) => b.text === '登山届ポスト' && Math.hypot(b.x - p.x, b.z - p.z) < r), `${n}のポスト`).toBe(true);
    }
    expect(t.marks!.ropes.length).toBe(2);
  });
  it('案内の板が付く', () => {
    const names = t.marks!.boards.map((b) => b.text);
    for (const n of ['バスターミナル', 'インフォメーションセンター', 'ビジターセンター', '河童橋', '明神']) expect(names).toContain(n);
  });
  it('建物は小屋と重ならない', () => {
    for (const h of t.huts) for (const b of t.blds) if (b.label !== 'statue') expect(insideHut(h, b.x, b.z), `${h.name}`).toBe(false);
  });
});
