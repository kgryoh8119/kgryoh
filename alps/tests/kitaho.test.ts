// 北穂高岳（横尾〜本谷橋〜涸沢〜南稜〜北峰）：道の地面が 1 m 標高に合い、つり橋・石の道・階段・ハシゴ・板・標識が実物の場所にあること
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { gareAt } from '../src/sim/bare.ts';
import { evidenceNear, groundEvidence } from '../src/sim/evidence.ts';
import { guideposts } from '../src/sim/guideposts.ts';
import { besideXZ } from '../src/sim/routebits.ts';
import { spanXZ } from '../src/sim/spans.ts';
import { tentSpots } from '../src/sim/tents.ts';
import { TREE_SP, treeAt } from '../src/sim/trees.ts';
import { wayPoint } from '../src/sim/ways.ts';
import { buildTerrain, heightAt, heightBase, insideHut, nearestTrail, placeByName, standY, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { buildTrailDetail } from '../src/render/trail.ts';
import { checkSpots } from '../src/ui/check.ts';

const D = new URL('../public/data/alps/', import.meta.url);
const load = (season: string): Terrain => buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), season as 'summer');
const t = load('summer');
const xz = (lat: number, lon: number) => { const p = besideXZ(t.meta, [lat, lon, 0], 0); return [p.x, p.z] as const; };
const ways = (n: string) => t.ways.filter((w) => w.name === n);

describe('北穂高岳：横尾から南稜・北峰', () => {
  it('道の地面は 1 m 標高と 1.5 m 以内', () => {
    for (const [la, lo, y] of [[36.303905, 137.671288, 1991], [36.297992, 137.670313, 2080], [36.301165, 137.653713, 2998]] as const) {
      const p = xz(la, lo), n = nearestTrail(t, ...p);
      expect(Math.abs(heightBase(t, n.pt.x, n.pt.z) - y), `${la},${lo}`).toBeLessThan(1.6);
      expect(n.dist, `${la},${lo}`).toBeLessThan(6);
      expect(groundEvidence(t, ...p).from, `${la},${lo}`).toEqual(['dem1']);
    }
  });
  it('本谷橋：夏と秋は道の上に架かり、春と冬は外してある（そのあいだも沢を渡れる）', () => {
    const b = t.spans.find((s) => s.name === '本谷橋')!;
    expect([b.style, !!b.off]).toEqual(['wire', false]);
    expect(b.y0).toBeGreaterThan(1784); expect(b.y0).toBeLessThan(1791);
    for (let u = 0.5; u < b.len; u += 2) expect(trailDistAt(t, ...spanXZ(b, u, 0))).toBeLessThan(0.3);
    const w = load('winter'), c = w.spans.find((s) => s.name === '本谷橋')!;
    expect(c.off).toBe(true);
    // 沢は雪でうまり、大きな段差なしに歩ける
    let last = standY(w, ...spanXZ(c, -4, 0));
    for (let u = -3.5; u <= c.len + 4; u += 0.5) { const y = standY(w, ...spanXZ(c, u, 0)); expect(Math.abs(y - last), `${u}`).toBeLessThan(0.75); last = y; }
    expect(load('autumn').spans.find((s) => s.name === '本谷橋')!.off).toBe(false);
  });
  it('青ガレは道が白い石の斜面を横切り、そこには木が生えない', () => {
    const [w] = ways('青ガレ');
    expect(w.s1 - w.s0).toBeGreaterThan(55); expect(w.s1 - w.s0).toBeLessThan(80);
    for (const f of [0.15, 0.5, 0.85]) { const p = wayPoint(t, w, f); expect(gareAt(t, p.x, p.z), `${f}`).toBeGreaterThan(0.5); }
    const m = wayPoint(t, w, 0.5);
    let near = 0, on = 0;
    for (let gz = Math.floor((m.z - 60) / TREE_SP); gz <= (m.z + 60) / TREE_SP; gz++) for (let gx = Math.floor((m.x - 60) / TREE_SP); gx <= (m.x + 60) / TREE_SP; gx++) {
      const q = treeAt(t, gx, gz);
      if (q) { near++; if (gareAt(t, q.x, q.z) > 0.3) on++; }
    }
    expect(near).toBeGreaterThan(5); expect(on).toBe(0);
  });
  it('本谷橋から涸沢までに丸太の段は無く、石の道と石段でつながる', () => {
    const P = t.trails.find((q) => q.id === ways('青ガレ')[0].trail)!.pts, W = t.ways.filter((w) => w.trail === ways('青ガレ')[0].trail);
    const a = ways('本谷橋の先の大きな石の急登')[0].s0, b = Math.max(...W.filter((w) => w.name === '涸沢への石畳と石段').map((w) => w.s1));
    for (const p of P) if (p.s > a + 1 && p.s < b - 1) expect(W.some((w) => p.s >= w.s0 - 0.5 && p.s <= w.s1 + 0.5), `${p.s.toFixed(0)}`).toBe(true);
    expect(W.filter((w) => w.s0 >= a && w.s1 <= b + 1).every((w) => ['pave', 'scree', 'steps'].includes(w.form))).toBe(true);
  });
  it('南稜：角材の階段の踏み面は地面より上にあり、鎖場ではない。短いハシゴの先に長いハシゴ', () => {
    for (const n of ['南稜の角材の階段', '南稜の新しい角材の階段']) for (const w of ways(n)) {
      const L = w.s1 - w.s0, m = wayPoint(t, w, 0.5), d = buildTrailDetail(t, m.x, m.z, 1, () => true, (x, z) => heightAt(t, x, z));
      expect(L, n).toBeGreaterThan(30);
      for (let f = 0.1; f < 0.9; f += 0.6 / L) {
        const p = wayPoint(t, w, f), y = d.groundY(p.x, p.z)! - heightAt(t, p.x, p.z);
        expect(d.featAt(p.x, p.z), n).toBe('stairs');
        expect(y, `${n} ${f.toFixed(2)}`).toBeGreaterThan(-0.02); expect(y, `${n} ${f.toFixed(2)}`).toBeLessThan(0.8);
      }
      for (const p of t.trails.find((q) => q.id === w.trail)!.pts) if (p.s >= w.s0 && p.s <= w.s1) expect(p.chain, n).toBeFalsy();
    }
    const E = evidenceNear(t, ...xz(36.29932, 137.655822), 40, 12).map((e) => e.name);
    expect(E).toEqual(expect.arrayContaining(['南稜の短いハシゴ', '南稜の長いハシゴ']));
  });
  it('テントは南稜の上に 15 張り以上。段々の砂地に、道をふさがずに張る', () => {
    const p = t.places.find((q) => q.kind === 'tentsite' && q.tentOf === '北穂高小屋')!, T = tentSpots(t, p, 1);
    expect(T.length).toBeGreaterThanOrEqual(15);
    for (const f of T) expect(trailDistAt(t, f.x, f.z)).toBeGreaterThan(1.2);
  });
  it('北峰：分かれ道の青い標識から、南峰の東を回って山頂の標識へ道が続き、小屋へ下りる', () => {
    const G = guideposts(t), f = xz(36.30226, 137.652215), g = G.find((q) => Math.hypot(q.x - f[0], q.z - f[1]) < 8)!;
    expect(g.arms.map((a) => a.name).sort()).toEqual(['北穂高岳', '奥穂高岳', '涸沢'].sort());
    const p = placeByName(t, '北穂高岳')!.tops![0], h = placeByName(t, '北穂高小屋')!;
    expect(trailDistAt(t, p.x, p.z)).toBeLessThan(4);
    const n = xz(36.303519, 137.652624);
    expect(Math.hypot(p.x - n[0], p.z - n[1])).toBeLessThan(5);
    expect(Math.hypot(p.x - h.x, p.z - h.z)).toBeLessThan(70);
    const w = ways('北穂高小屋から北峰への石段');
    expect(w.length).toBeGreaterThan(0);
    for (const q of w) for (const k of [0.1, 0.5, 0.9]) { const m = wayPoint(t, q, k); expect(t.huts.some((b) => insideHut(b, m.x, m.z))).toBe(false); }
  });
  it('地名の板は横尾から涸沢の順に並ぶ。確認モードと根拠の表に載る', () => {
    const B = t.marks!.things.filter((q) => q.text), at = (n: string) => { const q = B.find((b) => b.text === n)!; expect(q, n).toBeTruthy(); return nearestTrail(t, q.x, q.z).pt; };
    const y = ['製材所跡', '2のガリー', '3のガリー', '屏風沢', '青ガレ', 'ヒシ岩', 'Sガレ'].map((n) => at(n).y);
    for (let i = 1; i < y.length; i++) expect(y[i], `${i}`).toBeGreaterThan(y[i - 1] - 3);
    const N = checkSpots(t).filter((s) => s.group === '北穂高岳：横尾から南稜・北峰').map((s) => s.name);
    expect(N.length).toBe(22);
    const m = wayPoint(t, ways('青ガレ')[0], 0.5), e = evidenceNear(t, m.x, m.z, 60, 9).find((q) => q.name === '青ガレ')!;
    expect(e.sure).toBe('verified');
  });
});
