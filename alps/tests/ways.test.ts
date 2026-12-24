// 登山道の区間ごとの形（丸太の階段・木道・岩の急登など）：場所、歩き方の扱い、段の高さ、板の上を歩けること
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { FORMS, TWIN_OFF, wayAt, wayPoint, type Way } from '../src/sim/ways.ts';
import { buildTerrain, heightAt, placeByName, nearestTrail, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { buildTrailDetail } from '../src/render/trail.ts';

const load = (id: string): Terrain => { const D = new URL(`../public/data/${id}/`, import.meta.url); return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); };
const t = load('tanzawa');
const len = (n: string) => t.ways.filter((w) => w.name === n).reduce((s, w) => s + w.s1 - w.s0, 0);
const get = (n: string): Way => t.ways.find((w) => w.name === n)!;
const detailAt = (w: Way, f: number) => { const p = wayPoint(t, w, f); return buildTrailDetail(t, p.x, p.z, 1, () => true, (x, z) => heightAt(t, x, z)); };

describe('大倉尾根の階段と木道', () => {
  it('区間の長さが、調べた道のりの表と合う', () => {
    // 駒止茶屋の手前・花立・花立ノ頭・鞍部の下りは、標高・空中写真・撮影時刻で測り直した値
    const T: [string, number][] = [['見晴茶屋の先の最初の階段', 170], ['モミジ坂の木道', 120], ['駒止茶屋の手前の急な階段', 149], ['堀山の家への登り返し', 140], ['堀山の家の上の岩の急登', 190], ['天神尾根分岐の下の階段', 207],
      ['天神尾根分岐の上の階段', 50], ['茅場平の木道', 180], ['針葉樹のわきの階段', 120], ['花立の階段', 170], ['花立ノ頭の木道', 25], ['やせた鞍部へ下る急な木の階段', 33], ['笹原の階段', 85], ['山頂直下の階段', 170]];
    for (const [n, m] of T) expect(Math.abs(len(n) - m), `${n} ${len(n).toFixed(0)}`).toBeLessThan(m * 0.15 + 8);
  });
  it('区間の中は切れ目なく、階段・木道として扱う。前の間違った木道（堀山の家の上）は残っていない', () => {
    for (const w of t.ways) {
      if (w.form === 'path') continue;
      const P = t.trails.find((q) => q.id === w.trail)!.pts.filter((p) => p.s >= w.s0 && p.s <= w.s1);
      for (const p of P) { const q = wayAt(t.ways.filter((v) => v.trail === w.trail), p.s)!; expect(p.feat, `${w.name} ${p.s.toFixed(0)}`).toBe(FORMS[q.form].feat); }
    }
    const h = placeByName(t, '堀山の家')!, hit = nearestTrail(t, h.x, h.z);
    expect(hit.trail.pts.filter((p) => p.feat === 'board' && Math.abs(p.s - hit.pt.s) < 190).length).toBe(0);
  });
  it('丸太の階段：幅 2 m の踏み面が平らで、段は 40 cm より低く、地面に埋まらない', () => {
    for (const n of ['花立の階段', '駒止茶屋の手前の急な階段', '天神尾根分岐の下の階段', '花立山荘の上の階段']) {
      const w = get(n), d = detailAt(w, 0.5), L = w.s1 - w.s0;
      expect(d.logs.length / 10, n).toBeGreaterThan(L / 3);
      let prev = NaN, up = 0;
      for (let f = 0.05; f < 0.95; f += 0.2 / L) {
        const p = wayPoint(t, w, f), y = d.groundY(p.x, p.z)!, g = heightAt(t, p.x, p.z);
        expect(d.featAt(p.x, p.z), n).toBe('stairs');
        expect(y - g, `${n} ${f}`).toBeGreaterThan(-0.02);
        expect(y - g, `${n} ${f}`).toBeLessThan(0.5);
        for (const o of [-0.7, 0.7]) expect(Math.abs(d.groundY(p.x - p.dz * o, p.z + p.dx * o)! - y), `${n} ${f} ${o}`).toBeLessThan(0.45);
        if (prev === prev) { expect(Math.abs(y - prev), `${n} ${f}`).toBeLessThan(0.4); if (Math.abs(y - prev) > 0.05) up++; }
        prev = y;
      }
      expect(up, n).toBeGreaterThan(L / 4);
    }
  });
  it('箱型の木の階段：踏み板が土に埋もれず、浮きすぎない', () => {
    for (const n of ['山頂直下の階段', '針葉樹のわきの階段', 'やせた鞍部へ下る急な木の階段', '天神尾根分岐の上の階段']) for (const w of t.ways.filter((q) => q.name === n)) {
      const L = w.s1 - w.s0;
      for (const c of [0.2, 0.5, 0.8]) {
        const d = detailAt(w, c);
        for (let f = Math.max(0.06, c - 8 / L); f < Math.min(0.94, c + 8 / L); f += 0.3 / L) {
          const p = wayPoint(t, w, f);
          for (const o of [-0.3, 0, 0.3]) {
            const x = p.x - p.dz * o, z = p.z + p.dx * o, y = d.groundY(x, z)! - heightAt(t, x, z);
            expect(y, `${n} ${(f * L).toFixed(1)} m ${o}`).toBeGreaterThan(0.02);
            expect(y, `${n} ${(f * L).toFixed(1)} m ${o}`).toBeLessThan(0.6);
          }
        }
      }
    }
  });
  it('花立ノ頭の木道は 2 本並び、どちらの上も歩ける。あいだは地面', () => {
    const w = get('花立ノ頭の木道'), d = detailAt(w, 0.5);
    for (const f of [0.2, 0.4, 0.6, 0.8]) {
      const p = wayPoint(t, w, f), at = (o: number) => { const x = p.x - p.dz * o, z = p.z + p.dx * o; return d.groundY(x, z)! - heightAt(t, x, z); };
      expect(at(0), `${f} まん中`).toBeGreaterThan(0.1);
      expect(at(TWIN_OFF), `${f} 2 本目`).toBeGreaterThan(0.08);
      expect(at(TWIN_OFF / 2), `${f} あいだ`).toBeLessThan(0.08);
    }
  });
  it('花立の階段から上は開けていて、階段の上に木は立っていない', () => {
    for (const n of ['花立の階段', '茅場平の木道']) for (const f of [0.2, 0.5, 0.8]) {
      const p = wayPoint(t, get(n), f);
      expect(trailDistAt(t, p.x, p.z)).toBeLessThan(0.1);
      const i = Math.round(p.z / t.cell) * t.nx + Math.round(p.x / t.cell);
      expect(t.trailDist[i]).toBeLessThan(t.cell);
    }
  });
});
