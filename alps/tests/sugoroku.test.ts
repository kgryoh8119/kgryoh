// 双六と西穂：小屋 5 軒、左俣谷の川原と橋、鎖・札・ベンチが実物の並びで、道をふさがないこと
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gareAt } from '../src/sim/bare.ts';
import { decodeCore } from '../src/sim/data.ts';
import { evidenceNear, groundEvidence } from '../src/sim/evidence.ts';
import { guideposts } from '../src/sim/guideposts.ts';
import { goodParts, HUT_GOODS } from '../src/sim/hutgoods.ts';
import { onPlaza } from '../src/sim/landmarks.ts';
import { gearEnds, RIDGE_GEAR } from '../src/sim/ridgegear.ts';
import { besideXZ, bitSolid, routeBits } from '../src/sim/routebits.ts';
import { spanXZ } from '../src/sim/spans.ts';
import { buildTerrain, F, heightAt, nearestTrail, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { thicketAt, THICKET_SP } from '../src/sim/thicket.ts';
import { COURSES } from '../src/sim/mountains.ts';
import { SUGO, sugoKind, sugoStone } from '../src/sim/sugoroku.ts';
import { checkSpots } from '../src/ui/check.ts';

const D = new URL('../public/data/alps/', import.meta.url);
const t: Terrain = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const xz = (lat: number, lon: number) => { const p = besideXZ(t.meta, [lat, lon, 0], 0); return [p.x, p.z] as const; };
const HUTS = ['双六小屋', '鏡平山荘', '三俣山荘', 'ワサビ平小屋', '西穂山荘'];

describe('双六と西穂', () => {
  it('小屋 5 軒は、棟・机・石積みが道をふさがない', () => {
    for (const n of HUTS) {
      const p = placeByName(t, n)!; expect(evidenceNear(t, p.x, p.z).some((e) => e.name === '建物' && e.sure === 'verified'), n).toBe(true);
      expect(t.huts.some((h) => Math.hypot(h.x - p.x, h.z - p.z) < 60), n).toBe(true);
      if (HUT_GOODS[n]) for (const q of goodParts(t, n)) if (q.g.k !== 'roof' && q.g.k !== 'solar') expect(nearestTrail(t, q.x, q.z).dist, `${n} ${q.g.k} ${q.g.e},${q.g.s}`).toBeGreaterThan(Math.min(q.hw, q.hd) + 0.3);
    }
  });
  it('花見平・弓折乗越・三俣山荘の前は砂れき。川原と砂れきに、やぶは生えない', () => {
    for (const [la, lo] of [[36.35395, 137.599], [36.35117, 137.59728]] as const) expect(gareAt(t, ...xz(la, lo)), `${la}`).toBeGreaterThan(0.5);
    const [x0, z0] = xz(36.32148, 137.596555);
    for (let gx = Math.floor((x0 - 80) / THICKET_SP); gx < (x0 + 80) / THICKET_SP; gx++) for (let gz = Math.floor((z0 - 80) / THICKET_SP); gz < (z0 + 80) / THICKET_SP; gz++) {
      const q = thicketAt(t, gx, gz); if (q) expect(gareAt(t, q.x, q.z)).toBeLessThan(0.31);
    }
  });
  it('小池新道の登り口の先は水のない沢。ない川と橋を出さない', () => {
    const [x0, z0] = xz(36.32148, 137.596555);
    expect(t.bridges.filter((b) => Math.hypot(b.x - x0, b.z - z0) < 80)).toEqual([]);
    const c = t.cell; for (const tr of t.trails) for (const p of tr.pts) if (Math.hypot(p.x - x0, p.z - z0) < 90) expect(t.flags[Math.round(p.z / c) * t.nx + Math.round(p.x / c)] & F.WATER).toBe(0);
  });
  it('地図の水面の升は、川から高い岸の斜面や道にかからない', () => {
    const [x0, z0] = xz(36.3203, 137.5967); // 左俣林道の終点（前は、土手まで水の色だった）
    for (let a = -30; a <= 30; a += 15) for (let b = -30; b <= 30; b += 15) expect(t.flags[Math.round((z0 + b) / t.cell) * t.nx + Math.round((x0 + a) / t.cell)] & F.WATER).toBe(0);
  });
  it('左俣林道の橋は川原の上に長く架かり、車の道が床を通る', () => {
    const s = t.spans.find((q) => q.name === '左俣林道のコンクリートの橋')!, [x, z] = spanXZ(s, s.len / 2, 0);
    expect(s.len).toBeGreaterThan(60); expect(nearestTrail(t, x, z).dist).toBeLessThan(1);
    expect(s.y0 - heightAt(t, ...spanXZ(s, s.len / 2, 6))).toBeGreaterThan(4);
    expect(evidenceNear(t, x, z).some((e) => e.name === s.name && e.sure === 'verified')).toBe(true);
  });
  it('新穂高の登山センターの前は舗装の広場', () => {
    const [x, z] = xz(36.28361, 137.57489);
    expect(onPlaza(t, x - 12, z + 22)).toBe(true); expect(t.blds.some((b) => Math.hypot(b.x - (x - 6.4), b.z - (z + 2.7)) < 1.5)).toBe(true);
  });
  it('鎖は道の上。根拠は 1 本ごとに書く', () => {
    const G = RIDGE_GEAR.filter((g) => /^西鎌尾根の.*鎖|^硫黄ノ頭|^西穂の7峰/.test(g.name)); expect(G.length).toBe(7);
    for (const g of G) {
      const e = gearEnds(t, g); expect(e, g.name).toBeTruthy();
      const [la, lo] = g.a!, [x, z] = xz(la, lo); expect(nearestTrail(t, x, z).dist, g.name).toBeLessThan(3);
      expect(evidenceNear(t, x, z).some((q) => q.name === g.name), g.name).toBe(true);
    }
  });
  it('小池新道の登り口の道標は 1 本。道わきの物は、道に張り出して人を止めない', () => {
    const [x, z] = xz(36.320745, 137.596756); expect(guideposts(t).filter((q) => Math.hypot(q.x - x, q.z - z) < 18).length).toBe(1);
    for (const q of routeBits(t)) { if (q.x > 6100) continue; const s = bitSolid(q); if (s) expect(nearestTrail(t, q.x, q.z).dist, q.kind + q.text).toBeGreaterThan(Math.min(...s) + 0.25); }
  });
  it('道ぞいの地面は 5 m か 1 m の標高から', () => {
    for (const [la, lo] of [[36.330086, 137.593503], [36.347128, 137.631452], [36.275914, 137.626901]] as const) expect(['dem1', 'dem5'], `${la}`).toContain(groundEvidence(t, ...xz(la, lo)).from[0]);
  });
  it('確認モードから、新しい場所を見られる', () => {
    const N = checkSpots(t).map((s) => s.name);
    for (const n of ['新穂高の登山センター', '左俣林道のコンクリートの橋', '秩父沢の板の橋', 'シシウドヶ原', '弓折乗越の広場', '花見平の砂れき', 'くろゆりベンチ', '西鎌尾根の長い鎖', 'ピラミッドピーク（8峰）', '西穂の7峰の鎖（北）']) expect(N, n).toContain(n);
  });
});

describe('双六岳の「天空の滑走路」と、双六岳・三俣蓮華岳のコース', () => {
  const R = t.trails.find((r) => r.pts.some((p) => Math.hypot(p.x - xz(36.369789, 137.591527)[0], p.z - xz(36.369789, 137.591527)[1]) < 12))!;
  it('台地の道のまわりは小石で、ハイマツは生えない。西側の斜面にはハイマツが残る', () => {
    let n = 0, stone = 0;
    for (const p of R.pts) if (p.s > 700 && p.s < 1300) { n++; if (sugoStone(t, p.x, p.z) > 0.5) stone++; }
    expect(n).toBeGreaterThan(50); expect(stone / n).toBeGreaterThan(0.6);
    const m = [0, 0, 0, 0], [cx, cz] = xz(36.3712, 137.5885);
    for (let a = -400; a <= 700; a += 9) for (let b = -350; b <= 350; b += 9) m[sugoKind(t, cx + a, cz + b)]++;
    expect(m[SUGO.STONE]).toBeGreaterThan(500); expect(m[SUGO.PINE]).toBeGreaterThan(300); expect(m[SUGO.GRASS]).toBeGreaterThan(300);
  });
  it('台地の道は、槍ヶ岳の方へまっすぐのびる（向きの差 20° 以内）', () => {
    const at = (s: number) => R.pts.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a)), a = at(700), b = at(1280), y = placeByName(t, '槍ヶ岳')!;
    const d = Math.atan2(b.x - a.x, b.z - a.z) - Math.atan2(y.x - a.x, y.z - a.z);
    expect(Math.abs(d) * 57.3).toBeLessThan(20);
    expect(Math.max(...R.pts.filter((p) => p.s > 860 && p.s < 1340).map((p) => p.y)) - Math.min(...R.pts.filter((p) => p.s > 860 && p.s < 1340).map((p) => p.y))).toBeLessThan(25);
  });
  it('コースは 2 つの山頂を通り、確認モードと根拠がある', () => {
    const c = COURSES.find((q) => q.id === 'sugoroku')!;
    expect(c.summits).toEqual(['双六岳', '三俣蓮華岳']); for (const s of c.stops) expect(placeByName(t, s), s).toBeTruthy();
    const v = checkSpots(t).filter((s) => s.group === '双六岳の「天空の滑走路」'); expect(v.length).toBe(7); expect(v.find((s) => s.name === '夜明けの滑走路')!.hour).toBeLessThan(6);
    expect(evidenceNear(t, ...xz(36.36966, 137.5918)).some((e) => e.name === '双六岳の台地の小石')).toBe(true);
  });
});
