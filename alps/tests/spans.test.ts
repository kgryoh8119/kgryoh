// 短い橋（一ノ俣橋・二ノ俣橋・槍見沢の橋・徳沢の 2 本・大倉尾根のやせた鞍部の橋・本谷橋）：寸法、道とのつながり、歩いて渡れること、沢
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { NO_INPUT, newGame, step } from '../src/sim/game.ts';
import { spanBlock, spanDeckY, spanHeight, spanNoPlant, spanUV, spanWalkY, spanWater, spanXZ } from '../src/sim/spans.ts';
import { buildTerrain, cloneTerrain, heightAt, nearestTrail, standY, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { checkSpots } from '../src/ui/check.ts';

const load = (id: string): Terrain => { const D = new URL(`../public/data/${id}/`, import.meta.url); return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); };
const all = (['alps', 'tanzawa'] as const).flatMap((r) => { const t = load(r); return t.spans.filter((s) => s.style !== 'spare').map((s) => ({ t, s, n: s.name || `徳沢 ${s.len.toFixed(0)} m` })); }); // 本谷橋のわきの仮の板橋（spare）は、道にかからない飾り

/** 床のある橋。勘七ノ沢の飛び石（ford）は、まわりの浅い流れも歩ける */
const decks = all.filter(({ s }) => s.style !== 'ford');

describe('形を調べた短い橋', () => {
  it('長さと幅が資料どおり', () => {
    const L = Object.fromEntries(all.map(({ s, n }) => [n, [Math.round(s.len), s.w]]));
    expect(L).toEqual({ '徳沢 14 m': [14, 2.8], '徳沢 8 m': [8, 2.8], 槍見沢の橋: [5, 0.92], 本谷橋: [21, 0.9], 槍の肩の手前の桟橋: [5, 0.6], 一ノ俣橋: [24, 2], 二ノ俣橋: [19, 1], やせた鞍部の橋: [18, 0.8], 秩父沢の板の橋: [6, 0.72], 左俣林道のコンクリートの橋: [66, 4.6], ひょうたん池の板の橋: [30, 0.62], 三股のつり橋: [28, 1.2], 烏帽子沢の丸太の橋: [6, 0.9], 笠原沢の丸太の橋: [6, 0.9], '胸突八丁の上の桟橋（手前）': [9, 0.9], '胸突八丁の上の桟橋（先）': [9, 0.9], 勘七ノ沢の渡り: [8, 0.7], 本沢の細い橋: [5, 0.7], ミズヒ沢の橋: [6, 0.8], 滝谷の渡りの橋: [6, 0.56], '焼岳の上高地側の、かれ沢の板の橋': [11, 0.95], 焼岳の岩壁のわきのハシゴの橋: [5, 0.56] });
  });
  it('橋の一覧には、川の線から作った橋と重ならずに 1 本ずつ入る', () => {
    for (const { t, s, n } of all) {
      const [x, z] = spanXZ(s, s.len / 2, 0), q = t.bridges.filter((b) => Math.hypot(b.x - x, b.z - z) < s.len / 2 + 14);
      expect(q.map((b) => b.span), n).toEqual([s.style]);
    }
  });
  it('登山道が床の真ん中を通り、両端で地面と段差がない', () => {
    for (const { t, s, n } of all) {
      for (let u = 0; u <= s.len; u += 0.5) expect(trailDistAt(t, ...spanXZ(s, u, 0)), `${n} ${u}`).toBeLessThan(0.3);
      for (const [a, b] of [[0.05, -0.4], [s.len - 0.05, s.len + 0.4]]) expect(Math.abs(standY(t, ...spanXZ(s, a, 0)) - standY(t, ...spanXZ(s, b, 0))), `${n} ${a}`).toBeLessThan(0.3);
      // たもとから 8 m までの道も、よじ登る急さにはならない
      for (const [a, k] of [[0, -1], [s.len, 1]]) for (let d = 0; d < 7; d += 1) {
        const p = nearestTrail(t, ...spanXZ(s, a + k * d, 0)).pt, q = nearestTrail(t, ...spanXZ(s, a + k * (d + 1), 0)).pt, l = Math.hypot(p.x - q.x, p.z - q.z);
        // 焼岳のハシゴの橋の前後は、鉄のハシゴが続く急な斜面（1 m 標高で 13 m 下るのに 19 m）
        if (l > 0.3 && !(s.style === 'hashi' && q.feat === 'ladder')) expect(Math.abs(standY(t, p.x, p.z) - standY(t, q.x, q.z)) / l, `${n} ${a} ${d}`).toBeLessThan(s.style === 'hashi' ? 1.1 : 0.75);
      }
    }
  });
  it('床の上に土が出ず、真ん中の下は 70 cm より深く空いている', () => {
    for (const { t, s, n } of all) {
      for (let u = 0.2; u < s.len; u += 0.4) for (const v of [-s.w / 2, 0, s.w / 2]) expect(heightAt(t, ...spanXZ(s, u, v)), `${n} ${u}`).toBeLessThan(spanDeckY(s, u));
      // 低い橋：鏡平の池の板の橋は水面から 40 cm ほど
      if (s.style !== 'ike') expect(spanDeckY(s, s.len / 2) - heightAt(t, ...spanXZ(s, s.len / 2, 0)), n).toBeGreaterThan(0.7);
    }
  });
  it('床の端から落ちず、横からは橋の下へ入れない', () => {
    for (const { s, n } of decks) {
      const m = s.len / 2, on = spanXZ(s, m, 0), off = spanXZ(s, m, s.w / 2 + 0.3), q = spanBlock([s], ...on, ...off)!;
      expect(spanWalkY([s], q.x, q.z), n).not.toBeNull();
      const [u, v] = spanUV(s, q.x, q.z);
      expect([Math.abs(u - m) < 0.01, Math.abs(v) < s.w / 2], n).toEqual([true, true]); // 端に沿って進める
      const under = spanBlock([s], ...spanXZ(s, m, s.w / 2 + 0.3), ...spanXZ(s, m, s.w / 2 - 0.1))!;
      expect(under.why, n).toContain('橋の下');
      // 床の上をまっすぐ歩くのは止めない
      expect(spanBlock([s], ...spanXZ(s, 1, 0), ...spanXZ(s, 1.3, 0)), n).toBeNull();
    }
  });
  it('確認モードの橋の見どころは、名前どおりの橋の前に立つ', () => {
    let n = 0;
    const views = new Map(all.map(({ t }) => [t, checkSpots(t)]));
    for (const { t, s } of all) for (const v of views.get(t)!) if (s.name && (v.group === '槍沢・徳沢の橋' || v.group === '大倉尾根') && v.name.startsWith(s.name) && v.stand) {
      const [u, w] = spanUV(s, v.stand.x, v.stand.z);
      expect(Math.hypot(u + 4, w), v.name).toBeLessThan(0.1); n++;
    }
    expect(n).toBeGreaterThanOrEqual(11);
  }, 90000);
  it('飛び石の沢は、まわりの浅い流れへ下りても止められない', () => {
    const F = all.filter(({ s }) => s.style === 'ford');
    expect(F.map(({ n }) => n)).toEqual(['勘七ノ沢の渡り']);
    for (const { s } of F) for (const [v0, v1] of [[0, 1], [1, 0]]) expect(spanBlock([s], ...spanXZ(s, s.len / 2, v0), ...spanXZ(s, s.len / 2, v1))).toBeNull();
  });
  it('早送りの大きな 1 歩で端から少しずれて入っても床に乗り、自動歩行は橋の下で止まり続けない', () => {
    for (const { s, n } of decks) for (const sd of [-1, 1]) for (const [a, b] of [[-1.2, 1.3], [s.len + 1.2, s.len - 1.3]]) {
      for (const v of [s.w / 2 + 0.002, s.w / 2 + 0.4]) {
        const q = spanBlock([s], ...spanXZ(s, a, sd * 0.7), ...spanXZ(s, b, sd * v))!;
        expect(spanWalkY([s], q.x, q.z), `${n} ${v}`).not.toBeNull();
      }
      // 車の道の橋は、自動歩行（登山道）を床へ引き寄せない
      if (s.style === 'conc') { expect(spanBlock([s], ...spanXZ(s, 9, sd * (s.w / 2 + 0.01)), ...spanXZ(s, 9.3, sd * (s.w / 2 - 0.1)), true)).toBeNull(); continue; }
      const m = s.len / 2, q = spanBlock([s], ...spanXZ(s, m, sd * (s.w / 2 + 0.01)), ...spanXZ(s, m + 0.3, sd * (s.w / 2 - 0.1)), true)!;
      expect([spanWalkY([s], q.x, q.z) !== null, q.why], n).toEqual([true, undefined]);
    }
  });
  it('どちら向きにも、段差なく歩いて渡れる', () => {
    for (const { t, s, n } of all) for (const way of [0, 1]) {
      const g = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 9, seed: 4, stops: t.region.id === 'alps' ? undefined : ['塔ノ岳'] }), p = g.player, R = [-2.5, s.len / 2, s.len + 2.5].map((u) => spanXZ(s, u, 0));
      if (way) R.reverse();
      Object.assign(p, { x: R[0][0], z: R[0][1], y: standY(g.terrain, ...R[0]), onTrail: true });
      let k = 1, py = p.y, jump = 0, low = 9;
      for (let i = 0; i < 80 * 20 && k < 3; i++) {
        const dx = R[k][0] - p.x, dz = R[k][1] - p.z, d = Math.hypot(dx, dz);
        if (d < 0.5) { k++; continue; }
        g.npcs.length = 0;
        step(g, { ...NO_INPUT, mx: dx / d, mz: dz / d }, 0.05);
        jump = Math.max(jump, Math.abs(p.y - py)); py = p.y;
        const [u] = spanUV(s, p.x, p.z);
        if (u > 0.1 && u < s.len - 0.1) low = Math.min(low, p.y - spanDeckY(s, u));
      }
      expect(k, `${n} ${way}`).toBe(3);
      expect(jump, `${n} ${way}`).toBeLessThan(0.3);
      expect(low, `${n} ${way}`).toBeGreaterThan(-0.1);
      expect(p.hp, `${n} ${way}`).toBeGreaterThan(98);
    }
  }, 120_000);
  it('手すりに斜めに当たっても、滑り出さず、止まりもしない', () => {
    for (const { t, s, n } of all) for (const k of [30, 60]) {
      const g = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 9, seed: 3, stops: t.region.id === 'alps' ? undefined : ['塔ノ岳'] }), p = g.player;
      g.timeScale = 1; g.auto = false;
      [p.x, p.z] = spanXZ(s, 0.8, 0); p.y = standY(g.terrain, p.x, p.z); p.speed = 0;
      const a = (k * Math.PI) / 180, mx = s.dx * Math.cos(a) - s.dz * Math.sin(a), mz = s.dz * Math.cos(a) + s.dx * Math.sin(a);
      let far = 0;
      for (let i = 0; i < 360; i++) {
        const x = p.x, z = p.z;
        step(g, { ...NO_INPUT, mx, mz }, 1 / 60);
        const d = Math.hypot(p.x - x, p.z - z); far += d;
        expect(d, `${n} ${k}° ${i}`).toBeLessThan(0.06);
        if (spanUV(s, p.x, p.z)[0] > s.len - 0.5) break;
      }
      expect(far, `${n} ${k}°`).toBeGreaterThan(k === 30 ? Math.min(s.len - 1.4, s.style === 'hashi' ? 1.2 : 2) : 0.6);
    }
  });
  it('沢は橋の真ん中の下を流れ、床と流れには草を生やさない', () => {
    for (const { t, s, n } of all) {
      expect(spanNoPlant([s], ...spanXZ(s, s.len / 2, 0)), n).toBe(true);
      if (!s.bed) continue;
      const near = Math.min(...t.rivers.flat().map(([x, z]) => { const [u, v] = spanUV(s, x, z); return Math.abs(v) < 5 ? Math.abs(u - s.bed!.u - s.bed!.k * v) : 99; }));
      expect(near, n).toBeLessThan(0.6);
      expect(spanWater([s], ...spanXZ(s, s.bed.u, 0)), n).toBeGreaterThan(1.3);
      expect(s.bed.u, n).toBeGreaterThan(s.len * 0.25);
      expect(s.bed.u, n).toBeLessThan(s.len * 0.75);
    }
  });
  it('橋から離れた所の地面は変えない', () => {
    for (const { t, s, n } of all) for (let a = 0; a < 6.28; a += 0.4) { const x = s.x + Math.cos(a) * 60, z = s.z + Math.sin(a) * 60; expect(spanHeight([s], x, z, 100), n).toBe(100); void t; }
  });
});
