// 山の池とテント場：水面の高さと岸の形、道・テント・小屋・木が水にかからないこと、雪にうまる冬、夏の終わりに減る水、テント場の範囲
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { evidenceNear } from '../src/sim/evidence.ts';
import { TENT_SITES } from '../src/sim/hutsites.ts';
import { pondBlock, pondDist, pondNoPlant, pondShore } from '../src/sim/ponds.ts';
import { inTentSite, tentSpots } from '../src/sim/tents.ts';
import { spanLifted, spanLine, spanOn, spanXZ } from '../src/sim/spans.ts';
import { TREE_SP, treeAt } from '../src/sim/trees.ts';
import { onYard } from '../src/sim/yards.ts';
import { applySeason, buildTerrain, heightAt, insideHut, placeByName, slopeAt, standY, trailDistAt, waterNear, type Terrain } from '../src/sim/terrain.ts';
import { checkSpots } from '../src/ui/check.ts';

const D = new URL('../public/data/alps/', import.meta.url);
const load = (season: string): Terrain => buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), season as 'summer');
const t = load('summer'), P = t.ponds!.list, pond = (n: string) => P.find((p) => p.name === n)!;
/** 岸の内がわの点（d は岸からの距離。負の数） */
const inside = (n: string, lim: number, T = t) => {
  const p = T.ponds!.list.find((q) => q.name === n)!, out: [number, number][] = [];
  for (let z = p.z0; z < p.z1; z += 1) for (let x = p.x0; x < p.x1; x += 1) if (pondDist(p, x, z) < lim) out.push([x, z]);
  return out;
};

describe('山の池', () => {
  it('十の池が実物の場所と広さにある', () => {
    expect(P.map((p) => p.name)).toEqual(['鏡池', '鏡池の南の小池', 'ひょうたん池', 'ひょうたん池の東の池', '双六池', '鷲羽池', '妖精ノ池', '蝶ヶ池', '大滝山荘のわきの池', '大滝山の南峰の手前の池']);
    for (const [n, lo, hi] of [['鏡池', 550, 800], ['双六池', 1200, 1550], ['鷲羽池', 3900, 4700], ['妖精ノ池', 350, 500], ['蝶ヶ池', 45, 100]] as const) {
      const a = inside(n, 0).length;
      expect(a, n).toBeGreaterThan(lo); expect(a, n).toBeLessThan(hi);
      // 名前は池のまん中に出る
      const q = placeByName(t, n)!;
      expect(pondDist(pond(n), q.x, q.z), n).toBeLessThan(0);
    }
  });
  it('水面は平らで、底は水面より低く、岸は水面より高い', () => {
    for (const p of P) {
      for (const [x, z] of inside(p.name, -0.6)) { const h = heightAt(t, x, z); expect(h, p.name).toBeLessThan(p.level - 0.02); expect(h, p.name).toBeGreaterThan(p.level - p.depth - 0.4); }
      for (let a = 0; a < 48; a++) {
        const c = Math.cos(a * 0.1309), s = Math.sin(a * 0.1309);
        let r = 0;
        while (r < 90 && pondDist(p, p.x + c * r, p.z + s * r) < 1.6) r += 0.25;
        expect(heightAt(t, p.x + c * r, p.z + s * r), `${p.name} ${a}`).toBeGreaterThan(p.level - 0.02);
      }
    }
  });
  it('登山道は水の中を通らない', () => {
    const bad: string[] = [];
    // ひょうたん池と東の池のあいだだけは、板の橋の上
    for (const l of t.trails) for (const q of l.pts) for (const p of P) if (pondDist(p, q.x, q.z) < 0.5 && !spanOn(t.spans, q.x, q.z)) bad.push(`${p.name} ${l.id} ${q.s.toFixed(0)}`);
    expect(bad).toEqual([]);
  });
  it('ひょうたん池の板の橋：道は床の上を通り、水の上でも止められない。10 月の中ごろから 6 月までは外してある', () => {
    const b = t.spans.find((s) => s.name === 'ひょうたん池の板の橋')!;
    expect(b.off).toBe(false); expect(b.len).toBeGreaterThan(28); expect(b.len).toBeLessThan(32);
    let wet = 0;
    for (let u = 0.5; u < b.len; u += 0.5) {
      const [x, z] = spanXZ(b, u, 0);
      expect(trailDistAt(t, x, z), `${u}`).toBeLessThan(0.3);
      expect(spanLine(t.spans, x, z)).toBe(true);
      expect(standY(t, x, z) - 2276.7, `${u}`).toBeGreaterThan(0.3);
      if (P.some((p) => pondDist(p, x, z) < 0)) wet++;
    }
    expect(wet).toBeGreaterThan(8);
    expect([[6, 19], [6, 20], [10, 15], [10, 16]].map(([month, day]) => spanLifted({ month, day }, b.lift))).toEqual([true, false, false, true]);
    const w = load('winter'), c = w.spans.find((s) => s.name === b.name)!;
    expect(c.off).toBe(true);
    let last = standY(w, ...spanXZ(c, -4, 0));
    for (let u = -3.5; u <= c.len + 4; u += 0.5) { const y = standY(w, ...spanXZ(c, u, 0)); expect(Math.abs(y - last), `${u}`).toBeLessThan(0.6); last = y; }
  });
  it('木・草は水の中に生えず、テントと小屋も水にかからない', () => {
    for (const p of P) for (const [x, z] of inside(p.name, 0)) { expect(pondNoPlant(t.ponds, x, z)).toBe(true); expect(t.huts.some((h) => insideHut(h, x, z, 0.3)), p.name).toBe(false); }
    let trees = 0;
    const k = pond('鏡池');
    for (let j = Math.floor((k.z - 80) / TREE_SP); j <= (k.z + 80) / TREE_SP; j++) for (let i = Math.floor((k.x - 80) / TREE_SP); i <= (k.x + 80) / TREE_SP; i++) { const q = treeAt(t, i, j); if (q) { trees++; for (const p of P) expect(pondDist(p, q.x, q.z)).toBeGreaterThan(0.3); } }
    expect(trees).toBeGreaterThan(5);
    for (const q of t.places) if (q.kind === 'tentsite') for (const s of tentSpots(t, q, 1)) for (const p of P) expect(pondDist(p, s.x, s.z), q.name).toBeGreaterThan(1.5);
  });
  it('池の中へは歩いて入れず、岸に沿って進める', () => {
    for (const p of P) {
      let x = p.x, z = p.z;
      while (pondDist(p, x, z) < 1) x += 0.2;
      // 岸の外から池へまっすぐ
      let hit = false;
      for (let i = 0; i < 40 && !hit; i++) { const n = x - 0.2; if (pondBlock(t.ponds, x, z, n, z)) hit = true; else x = n; }
      expect(hit, p.name).toBe(true);
      expect(pondDist(p, x, z), p.name).toBeGreaterThan(-p.shelf * 0.6 - 0.3);
    }
  });
  it('冬は雪にうまって水が見えず、上を歩ける', () => {
    const w = load('winter');
    for (const p of w.ponds!.list) {
      expect(p.buried, p.name).toBe(true);
      expect(pondShore(w.ponds, p.x, p.z)?.water ?? 0, p.name).toBe(0);
      expect(pondBlock(w.ponds, p.x - 3, p.z, p.x, p.z)).toBeNull();
      expect(Math.abs(heightAt(w, p.x, p.z) - p.level), p.name).toBeLessThan(2.5);
    }
  });
  it('妖精ノ池と蝶ヶ池は、夏の終わりに水が減って岸の泥が出る。ほかの池は変わらない', () => {
    const a = load('summer');
    applySeason(a, 'summer', undefined, { month: 7, day: 10 } as never);
    const full = Object.fromEntries(a.ponds!.list.map((p) => [p.name, p.drop]));
    applySeason(a, 'summer', undefined, { month: 9, day: 5 } as never);
    for (const p of a.ponds!.list) {
      expect(full[p.name], p.name).toBeLessThan(0.02);
      if (!p.dry) { expect(p.drop, p.name).toBe(0); continue; }
      expect(p.drop, p.name).toBeGreaterThan(p.dry * 0.9);
      let wet = 0, all = 0;
      for (const [x, z] of inside(p.name, -0.2, a)) { all++; if (pondShore(a.ponds, x, z)!.water > 0.5) wet++; }
      expect(wet / all, p.name).toBeLessThan(p.name === '蝶ヶ池' ? 0.2 : 0.75);
    }
  });
  it('確認モードで池を見られ、確か・推定のメモが出る', () => {
    const S = checkSpots(t).filter((s) => s.group === '山の池');
    expect(S.length).toBe(8);
    for (const [n, sure] of [['鏡池', 'verified'], ['蝶ヶ池', 'estimated']] as const) expect(evidenceNear(t, pond(n).x, pond(n).z, 60, 12).find((e) => e.name === n)?.sure, n).toBe(sure);
  });
});

describe('テント場の範囲', () => {
  const sites = t.places.filter((p) => p.kind === 'tentsite' && p.tentOf && TENT_SITES[p.tentOf]);
  it('輪郭のあるテント場は、輪郭の中だけに張る', () => {
    const area = sites.filter((p) => TENT_SITES[p.tentOf!].area);
    expect(area.length).toBeGreaterThanOrEqual(7);
    for (const p of area) for (const s of tentSpots(t, p, 1)) expect(inTentSite(t, p, s.x, s.z), p.name).toBe(true);
  });
  it('どのテント場にもテントが張れ、建物と小屋の入口の前、水面にはかからない', () => {
    for (const p of t.places) {
      if (p.kind !== 'tentsite') continue;
      const T = tentSpots(t, p, 1);
      expect(T.length, p.name).toBeGreaterThanOrEqual(5);
      for (const s of T) { expect(t.huts.some((h) => insideHut(h, s.x, s.z, 1.2)), p.name).toBe(false); expect(waterNear(t, s.x, s.z), p.name).toBe(false); }
    }
  });
  it('テント場のどこにいても、テント場に着いたと見る。コース外にも高山植物の上にも数えない', () => {
    for (const p of sites) for (const s of tentSpots(t, p, 1)) {
      if (Math.hypot(s.x - p.x, s.z - p.z) < 90) expect(Math.hypot(s.x - p.x, s.z - p.z), p.name).toBeLessThan(Math.max(p.reach ?? 32, 90));
      if (slopeAt(t, s.x, s.z) < 0.35) expect(onYard(t, s.x, s.z), p.name).toBe(true);
    }
  });
  it('双六のテント場は小屋の南から双六池まで細長くのびる', () => {
    const p = placeByName(t, '双六小屋テント場')!, T = tentSpots(t, p, 1), zs = T.map((s) => s.z);
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(45);
    expect(Math.min(...T.map((s) => pondDist(pond('双六池'), s.x, s.z)))).toBeGreaterThan(1.5);
  });
});
