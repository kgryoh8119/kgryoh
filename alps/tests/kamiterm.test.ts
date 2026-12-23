// 上高地バスターミナルとビジターセンター：建物の形の置きかえ、道をふさがないこと、広場と乗り場を歩けること、バスと区画
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { bldsNear } from '../src/sim/buildings.ts';
import { buildTerrain, cloneTerrain, heightAt, insideHut, standY, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { NO_INPUT, newGame, step } from '../src/sim/game.ts';
import { stepNpcs } from '../src/sim/party.ts';
import { treesNear } from '../src/sim/trees.ts';
import { KAMI_BUSES, KAMI_OWN, KAMI_PAVE, KAMI_TABLES, OWN_BOARD, ROW_AZ, STALLS, TERM_PEOPLE, VC, VC_PEOPLE, kamiNoPlant, kamiSolids, vcUV, vcXZ } from '../src/sim/kamiterm.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain, w: Terrain;
beforeAll(() => {
  const core = decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
  t = buildTerrain(core, 'summer'); w = buildTerrain(core, 'winter');
}, 120_000);
/** 点を順に、まっすぐ歩く */
function walk(P: [number, number][], sec = 60) {
  const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 9, seed: 4 }), p = s.player;
  Object.assign(p, { x: P[0][0], z: P[0][1], y: heightAt(s.terrain, ...P[0]), onTrail: true });
  for (const b of P.slice(1)) for (let n = 0; n < sec * 20; n++) {
    const dx = b[0] - p.x, dz = b[1] - p.z, d = Math.hypot(dx, dz);
    if (d < 0.5) break;
    s.npcs.length = 0;
    step(s, { ...NO_INPUT, mx: dx / d, mz: dz / d }, 0.05);
  }
  const e = P[P.length - 1];
  return { gap: Math.hypot(p.x - e[0], p.z - e[1]), hp: p.hp, y: p.y, at: [p.x, p.z] as [number, number] };
}

describe('建物', () => {
  it('8 棟が 1 つずつ専用の形になり、地図の外形の箱が残らない', () => {
    for (const q of KAMI_OWN) {
      const own = t.blds.filter((h) => h.own === q.own);
      expect(own.length, q.own).toBe(1);
      // 同じ所に、置きかえ前の箱が残っていない（すぐわきの小さな物置は別）
      for (const h of t.blds) if (!h.own && h.label !== 'statue') expect(insideHut(own[0], h.x, h.z), `${q.own} ${h.x},${h.z}`).toBe(false);
    }
  });
  it('道は、壁のある建物・柱・植え込み・停まっているバスを通らない', () => {
    for (const h of t.blds) if (KAMI_OWN.some((q) => q.own === h.own) && h.label !== 'open') for (const tr of t.trails) for (const p of tr.pts) expect(insideHut(h, p.x, p.z, 0.4), `${h.own} ${tr.name} ${p.x},${p.z}`).toBe(false);
    for (const [x, z, , hw, hd] of kamiSolids()) expect(trailDistAt(t, x, z), `${x},${z}`).toBeGreaterThan(Math.min(hw, hd) + 0.6);
    for (const q of KAMI_BUSES) expect(trailDistAt(t, q.x, q.z), `${q.x},${q.z}`).toBeGreaterThan(2);
  });
  it('看板が建物の壁に付いている', () => {
    for (const [text, own] of [['インフォメーションセンター', 'info'], ['観光センター', 'kanko'], ['郵便局', 'post'], ['ビジターセンター', 'vcw'], ['バスターミナル', 'busroof']]) {
      const h = t.blds.find((q) => q.own === own)!, b = t.marks!.boards.find((q) => q.text === text && Math.hypot(q.x - h.x, q.z - h.z) < 25);
      expect(b, text).toBeTruthy(); expect(OWN_BOARD[own]).toBeTruthy();
      if (own !== 'busroof') { expect(insideHut(h, b!.x, b!.z), text).toBe(false); expect(insideHut(h, b!.x, b!.z, 2.6), text).toBe(true); }
    }
  });
});

describe('駐車場と広場', () => {
  it('バスは区画の向きにそろい、たがいに重ならない。冬はいない', () => {
    const n = STALLS.reduce((a, s) => a + Math.round(s.len / 3.2), 0);
    expect(n).toBeGreaterThan(50);
    expect(KAMI_BUSES.filter((q) => q.az === ROW_AZ + 270).length).toBeGreaterThanOrEqual(4);
    for (const [i, a] of KAMI_BUSES.entries()) {
      expect(bldsNear(t, a.x, a.z, 1).some((h) => h.summer && insideHut(h, a.x, a.z)), `${a.x}`).toBe(true);
      expect(bldsNear(w, a.x, a.z, 1).some((h) => h.summer), `${a.x}`).toBe(false);
      for (const b of KAMI_BUSES.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(3);
    }
  });
  it('駐車場からバス乗り場の下と広場を通って、インフォメーションセンターの前と観光センターの前へ歩ける', () => {
    expect(walk([[6510, 19652], [6527, 19662.5], [6536, 19661.5], [6545, 19660.6], [6560, 19656.6]]).gap).toBeLessThan(0.8);
    expect(walk([[6510, 19690], [6527, 19676.5], [6540.2, 19677.6], [6551, 19676.4]]).gap).toBeLessThan(0.8);
  });
  it('ビジターセンター：テラスから石段を上がって縁側を通り、突き当たりの玄関の戸の前まで歩ける', () => {
    const q = walk([[6861, 19294], vcXZ(-3, -16), vcXZ(-3, -10.2), vcXZ(8, -10.4)]);
    expect(q.gap).toBeLessThan(0.8); expect(q.hp).toBeGreaterThan(99); expect(q.y).toBeCloseTo(t.vc!.f, 1);
  });
  it('ビジターセンター：赤れんがの坂からも玄関へ上がれる。途中に段差がない', () => {
    const q = walk([vcXZ(6, -21), vcXZ(6, -13), vcXZ(8, -10.4)]);
    expect(q.gap).toBeLessThan(0.8); expect(q.y).toBeCloseTo(t.vc!.f, 1); expect(q.hp).toBeGreaterThan(99);
    let y = standY(t, ...vcXZ(6, -20.5));
    for (let p = -20.4; p < -9; p += 0.1) { const n = standY(t, ...vcXZ(6, p)); expect(Math.abs(n - y), `${p}`).toBeLessThan(0.06); y = n; }
  });
  it('ビジターセンター：石段は 4 段で、柱 2 間分より長い。塀・手すりのテラス・壁は通り抜けられない', () => {
    const ys = new Set<string>(); for (let p = -13.62; p < -12.2; p += 0.05) ys.add(standY(t, ...vcXZ(-4, p)).toFixed(3));
    expect(ys.size).toBe(VC.steps.n); expect(VC.steps.a[1] - VC.steps.a[0]).toBeGreaterThan(8.6);
    // 塀をまたげない
    expect(vcUV(...walk([vcXZ(1, -16.5), vcXZ(6.5, -16.5)], 6).at)[0]).toBeLessThan(VC.fence.a);
    // 手すりのテラスへは外から上がれない。縁側から建物の中へも入れない
    expect(vcUV(...walk([vcXZ(20, -24), vcXZ(20, -18)], 8).at)[1]).toBeLessThan(VC.terrace.p[0]);
    expect(vcUV(...walk([vcXZ(-6, -10.6), vcXZ(-6, -5)], 6).at)[1]).toBeLessThan(VC.low.p[0]);
  });
  it('ビジターセンター：北東の棟が高く、南西の棟が低い', () => {
    const [lo, hi] = ['vcw', 'vce'].map((o) => t.blds.find((h) => h.own === o)!);
    expect(hi.height).toBeGreaterThan(lo.height + 1); expect(vcUV(hi.x, hi.z)[0]).toBeGreaterThan(vcUV(lo.x, lo.z)[0] + 15);
  });
  it('舗装の上と軒下に、木も下草も生えない', () => {
    for (const [x, z] of [[6480, 19670], [6530, 19668], [6552, 19668], [6558, 19642], [6877, 19288], [6890, 19300]]) expect(kamiNoPlant(x, z), `${x},${z}`).toBe(true);
    expect(kamiNoPlant(6600, 19640)).toBe(false);
    for (const [x, z, r] of [[6500, 19680, 70], [6552, 19665, 40], [6888, 19290, 45]] as const) for (const tr of treesNear(t, x, z, r)) expect(kamiNoPlant(tr.x, tr.z), `${tr.x},${tr.z}`).toBe(false);
    for (const q of KAMI_PAVE) expect(q.p.length).toBeGreaterThanOrEqual(4);
  });
  it('人は、壁・テーブル・植え込みと重ならずに立つ', () => {
    for (const p of [...TERM_PEOPLE, ...VC_PEOPLE]) {
      for (const h of bldsNear(t, p.x, p.z, 2)) if (h.label !== 'open') expect(insideHut(h, p.x, p.z, 0.2), `${p.x},${p.z} ${h.own ?? h.label}`).toBe(false);
      for (const q of KAMI_TABLES) expect(Math.hypot(p.x - q.x, p.z - q.z), `${p.x},${p.z}`).toBeGreaterThan(1.3);
    }
    const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 10, seed: 4 });
    s.player.x = 6545; s.player.z = 19662; stepNpcs(s, 0.5);
    expect(s.npcs.filter((n) => n.still && Math.hypot(n.x - 6543, n.z - 19668) < 45).length).toBeGreaterThan(1);
  });
});
