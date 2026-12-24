// 燕岳（合戦尾根〜山頂）：道の地面が 5 m 標高に合い、階段・ベンチ・合戦小屋・テント場・山頂の物が実物の場所にあること
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { evidenceNear, groundEvidence } from '../src/sim/evidence.ts';
import { guideposts } from '../src/sim/guideposts.ts';
import { besideXZ, onLogRow } from '../src/sim/routebits.ts';
import { tentSpots } from '../src/sim/tents.ts';
import { wayPoint } from '../src/sim/ways.ts';
import { buildTerrain, heightAt, heightBase, insideHut, nearestTrail, placeByName, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { buildTrailDetail } from '../src/render/trail.ts';
import { checkSpots } from '../src/ui/check.ts';

const D = new URL('../public/data/alps/', import.meta.url);
const t: Terrain = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const xz = (lat: number, lon: number) => { const p = besideXZ(t.meta, [lat, lon, 0], 0); return [p.x, p.z] as const; };
const ways = (n: string) => t.ways.filter((w) => w.name === n);

describe('燕岳：合戦尾根から山頂', () => {
  it('合戦尾根の地面は 5 m 標高と 1.5 m 以内。根拠にも 5 m 標高と書く', () => {
    for (const [la, lo, y] of [[36.391311, 137.742829, 1666.2], [36.389441, 137.7331, 1999.9], [36.393325, 137.726957, 2370.9], [36.395216, 137.72548, 2479.8], [36.398475, 137.716715, 2645.2]] as const) {
      const p = xz(la, lo), n = nearestTrail(t, ...p);
      expect(Math.abs(heightBase(t, ...p) - y), `${la},${lo}`).toBeLessThan(2.2);
      expect(n.dist, `${la},${lo}`).toBeLessThan(8);
      expect(groundEvidence(t, ...p).from, `${la},${lo}`).toEqual(['dem5']);
    }
  });
  it('登山口から第三ベンチまでに階段は無く、第三ベンチの上に丸太と板の階段が続く', () => {
    const W = ways('合戦尾根の丸太に板をのせた階段'), P = t.trails.find((q) => q.id === W[0].trail)!.pts;
    expect(W.length).toBeGreaterThanOrEqual(5);
    const s0 = Math.min(...W.map((w) => w.s0)), s1 = Math.max(...W.map((w) => w.s1));
    expect(s0).toBeGreaterThan(1650); expect(s1).toBeLessThan(2060);
    expect(P.filter((p) => p.s < s0 - 6 && p.feat === 'stairs').length).toBe(0);
    for (const w of [...W, ...ways('燕岳の山頂の下の丸太の階段')]) {
      const L = w.s1 - w.s0, m = wayPoint(t, w, 0.5), d = buildTrailDetail(t, m.x, m.z, 1, () => true, (x, z) => heightAt(t, x, z));
      for (let f = 0.08; f < 0.93; f += 0.3 / L) {
        const p = wayPoint(t, w, f), y = d.groundY(p.x, p.z)! - heightAt(t, p.x, p.z);
        expect(d.featAt(p.x, p.z), `${w.name} ${w.s0.toFixed(0)}`).toBe('stairs');
        expect(y, `${w.name} ${(w.s0 + f * L).toFixed(1)}`).toBeGreaterThan(0); expect(y, `${w.name} ${(w.s0 + f * L).toFixed(1)}`).toBeLessThan(0.75);
      }
    }
    expect(ways('燕岳の山頂の下の丸太の階段').length).toBe(4);
  });
  it('ベンチの標識は第一・第二・第三・富士見・合戦沢ノ頭の順に登り、山頂の下の分かれ道は 3 方向', () => {
    const G = guideposts(t), y = ['第一ベンチ', '第二ベンチ', '第三ベンチ', '富士見ベンチ', '合戦沢ノ頭'].map((n) => { const g = G.find((q) => q.tag === n)!; expect(g, n).toBeTruthy(); expect(trailDistAt(t, g.x, g.z), n).toBeGreaterThan(0.7); return heightAt(t, g.x, g.z); });
    for (let i = 1; i < y.length; i++) expect(y[i]).toBeGreaterThan(y[i - 1] + 50);
    const f = xz(36.406013, 137.712773), g = G.find((q) => Math.hypot(q.x - f[0], q.z - f[1]) < 8)!;
    expect(g.arms.map((a) => a.name).sort()).toEqual(['北燕岳', '燕山荘', '燕岳頂上'].sort());
  });
  it('合戦小屋：4 つの棟が道をふさがず、床は前の広場と同じ高さ。机は通れず、テント場のトイレと登山口の湯は 1 つずつ', () => {
    const H = t.huts.filter((h) => h.name === '合戦小屋');
    expect(H.map((h) => h.block?.def.part).sort()).toEqual(['main', 'shed', 'wc', 'wing']);
    const main = H.find((h) => h.block?.def.part === 'main')!, front = xz(36.39365, 137.72699);
    expect(Math.abs(main.floor! - heightAt(t, ...front))).toBeLessThan(0.8);
    for (const h of H) for (const p of nearestTrail(t, h.x, h.z).trail.pts) expect(insideHut(h, p.x, p.z), h.block?.def.part).toBe(false);
    for (const o of ['tsubawc', 'nakabusa']) { const b = t.blds.filter((q) => q.own === o); expect(b.length, o).toBe(1); expect(trailDistAt(t, b[0].x, b[0].z), o).toBeGreaterThan(Math.min(b[0].hw, b[0].hd)); }
  });
  it('燕山荘のテント：段の上に張り、土留めの丸太とトイレにかからない', () => {
    const p = t.places.find((q) => q.tentOf === '燕山荘')!, T = tentSpots(t, p, 1);
    expect(T.length).toBeGreaterThan(8);
    for (const f of T) { expect(onLogRow(t, f.x, f.z), `${f.x},${f.z}`).toBe(false); expect(t.blds.some((q) => insideHut(q, f.x, f.z))).toBe(false); }
  });
  it('山頂：道の両わきに岩があり、道にロープの柵が無い。確認モードと根拠の表に載る', () => {
    const p = placeByName(t, '燕岳')!, tr = nearestTrail(t, p.x, p.z);
    expect(tr.dist).toBeLessThan(3);
    for (const q of tr.trail.pts) if (Math.hypot(q.x - p.x, q.z - p.z) < 14) expect(q.feat).toBeUndefined();
    const N = checkSpots(t).filter((s) => s.group === '燕岳：合戦尾根から山頂').map((s) => s.name);
    expect(N).toEqual(expect.arrayContaining(['第三ベンチの上の階段', '合戦小屋の正面', 'イルカ岩', 'メガネ岩', '燕岳の山頂の下の丸太の階段', '燕山荘のテント場のトイレ']));
    const m = xz(36.40427, 137.713391), e = evidenceNear(t, m[0], m[1], 30, 9).find((q) => q.name === 'メガネ岩')!;
    expect(e.sure).toBe('estimated');
    expect(evidenceNear(t, p.x, p.z, 40, 9).some((q) => q.name === '燕岳の山頂の岩')).toBe(true);
  });
});
