// 雪庇・割れ目・スノーブリッジ・踏み跡：できる場所と、天気・時刻・技術で危なさが変わること
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { applySeason, buildTerrain, cloneTerrain, heightAt, snowAt, trailDistAt, F, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step, NO_INPUT, type NewGameOptions } from '../src/sim/game.ts';
import { forceWeather } from '../src/sim/weather.ts';
import { breakPerM, breakCornice, corniceAt, corniceWeak, bridgeThin, corniceW, crackAt, crackBlock, crackDims, MIN_W, seasonOpen, edgeSeen, newSnowState, packOf, snowMoved, stepSnow, traceAt, wadeMul, type Cornice } from '../src/sim/snowpack.ts';
import { offLanding } from '../src/sim/offcourse.ts';
import type { GameState } from '../src/sim/state.ts';

const D = new URL('../public/data/alps/', import.meta.url);
const T: Record<string, Terrain> = {};
beforeAll(() => {
  const core = decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
  const base = buildTerrain(core, 'summer');
  for (const id of ['summer', 'spring', 'winter', 'autumn'] as const) { T[id] = cloneTerrain(base); applySeason(T[id], id); }
});
const game = (o: Partial<NewGameOptions> = {}) => {
  const s = newGame({ terrain: cloneTerrain(T[o.season ?? 'spring']), season: 'spring', quiet: true, weather: 'clear', stops: ['双六小屋', '樅沢岳'], ...o });
  s.autoQuake = false; s.timeScale = 1; s.hazardLevel = 1;
  return s;
};
const put = (s: GameState, x: number, z: number) => { const p = s.player; p.x = x; p.z = z; p.y = heightAt(s.terrain, x, z); p.mode = 'walk'; p.slide = null; s.auto = false; };
const big = (t: Terrain) => { const l = packOf(t).cornices.map((c, i) => ({ c, i })).filter((q) => q.c.known && q.c.w > 3); return l[Math.floor(l.length / 2)]; };

describe('雪庇のできる場所', () => {
  it('夏と秋にはなく、冬と残雪期に、張り出しは風下（東〜南東）へ', () => {
    expect(packOf(T.summer).cornices.length + packOf(T.autumn).cornices.length).toBe(0);
    for (const id of ['winter', 'spring']) {
      const L = packOf(T[id]).cornices.filter((c) => c.w > 0);
      expect(L.length).toBeGreaterThan(500);
      expect(L.filter((c) => c.dx + c.dz > 0).length / L.length).toBeGreaterThan(0.97);
      for (const c of L) expect(c.w).toBeLessThanOrEqual(5.5);
    }
  });
  it('山行のあいだの風で育つ側が変わる：南風で雪が付けば北側に、北西の風なら南東側に。暖かいと縮む', () => {
    const s = game({ season: 'winter' }), L = packOf(s.terrain).cornices, north = L.filter((c) => c.w === 0 && c.dz < -0.6), lee = L.filter((c) => c.w > 0 && c.dx > 0.6 && c.dz > 0.6);
    expect(north.length).toBeGreaterThan(100); expect(lee.length).toBeGreaterThan(100);
    const sum = (a: Cornice[]) => a.reduce((n, c) => n + corniceW(c, s.snow), 0) / a.length;
    const at = (c: Cornice) => corniceAt(s.terrain, c.x + c.dx * 0.6, c.z + c.dz * 0.6, s.snow)?.c;
    const pick = [...north].sort((a, b) => b.cap - a.cap)[0], n0 = sum(north), l0 = sum(lee);
    expect(at(pick)).not.toBe(pick);
    forceWeather(s.weather, 'blizzard', s.hours); s.env.airC = -12; s.off.newSnow = 30;
    s.wind.dir = Math.PI; // 南風（北へ吹く）
    for (let k = 0; k < 600; k++) stepSnow(s, 60);
    expect(sum(north)).toBeGreaterThan(n0 + 0.4);
    expect(sum(lee)).toBeCloseTo(l0, 5);
    expect(at(pick)).toBe(pick);
    s.wind.dir = 0.78; // 北西の風
    const n1 = sum(north);
    for (let k = 0; k < 600; k++) stepSnow(s, 60);
    expect(sum(lee)).toBeGreaterThan(l0 + 0.4);
    expect(sum(north)).toBeCloseTo(n1, 5);
    for (const c of L) expect(corniceW(c, s.snow)).toBeLessThanOrEqual(c.cap * 1.8 + 1e-9);
    const l1 = sum(lee); forceWeather(s.weather, 'clear', s.hours); s.env.airC = 6; s.off.newSnow = 0;
    for (let k = 0; k < 600; k++) stepSnow(s, 60);
    expect(sum(lee)).toBeLessThan(l1);
    expect(MIN_W).toBeLessThan(0.8);
  });
  it('注意の出ている尾根では、ほかより大きい', () => {
    const L = packOf(T.winter).cornices, avg = (k: boolean) => { const a = L.filter((c) => c.known === k && c.w > 0); return a.reduce((n, c) => n + c.w, 0) / a.length; };
    expect(avg(true)).toBeGreaterThan(avg(false) * 1.25);
  });
  it('登山道の真上には張り出さない（道をたどれば踏み抜かない）', () => {
    for (const c of packOf(T.winter).cornices) for (const k of [0.4, c.cap * 0.5, c.cap]) expect(trailDistAt(T.winter, c.x + c.dx * k, c.z + c.dz * k)).toBeGreaterThan(1.2);
  });
});

/** 張り出しのまん中を 6 m 歩いて踏み抜いた回数（200 回） */
function breaks(set: (s: GameState) => void) {
  let n = 0;
  const s = game();
  set(s);
  const { c, i } = big(s.terrain);
  for (let k = 0; k < 200; k++) {
    s.snow.gone.clear();
    for (let m = 0; m < 12; m++) {
      put(s, c.x + c.dx * c.w * 0.45 - c.dz * (m - 6) * 0.5, c.z + c.dz * c.w * 0.45 + c.dx * (m - 6) * 0.5);
      snowMoved(s, 0.5, 10, false);
      if (s.snow.gone.has(i) || s.snow.gone.size) { n++; break; }
    }
  }
  return n;
}
describe('踏み抜き', () => {
  it('寒い朝より、暖かい春の午後と雪がゆるんだ日のほうが、ずっと多い', () => {
    const cold = breaks((s) => { s.light = 0.2; s.weather.now.temp = -12; });
    const warm = breaks((s) => { s.light = 1; s.weather.now.temp = 6; s.off.thaw = 50; });
    expect(cold).toBeGreaterThan(5);
    expect(warm).toBeGreaterThan(cold * 1.4);
  });
  it('荷物が重く、先へ出るほど折れやすい', () => {
    expect(breakPerM(2, 3, 100, 1)).toBeGreaterThan(breakPerM(2, 3, 70, 1));
    expect(breakPerM(2.8, 3, 80, 1)).toBeGreaterThan(breakPerM(0.5, 3, 80, 1));
    expect(corniceWeak(0.2, 60, 0)).toBeGreaterThan(corniceWeak(0.95, 0, 0) * 3);
  });
  it('晴れなら縁が見えて知らせが出る。霧では見えず、雪上の技術が高い人だけ気づく', () => {
    const s = game(), { c } = big(s.terrain);
    put(s, c.x - c.dx * 1.5, c.z - c.dz * 1.5);
    expect(edgeSeen(s)).toBe(true);
    snowMoved(s, 0.5, 10, false);
    expect(s.log.some((l) => l.text.includes('雪庇が張り出しています'))).toBe(true);
    const f = game();
    forceWeather(f.weather, 'fog', f.hours);
    expect(edgeSeen(f)).toBe(false);
    put(f, c.x - c.dx * 1.5, c.z - c.dz * 1.5);
    snowMoved(f, 0.5, 10, false);
    expect(f.log.some((l) => l.text.includes('雪庇が張り出しています'))).toBe(false);
    f.player.fit = { ...f.player.fit, climbLevel: 16, exp: { walk: 0, rock: 0, navi: 0, balance: 0, snow: 60000 } } as typeof f.player.fit;
    expect(edgeSeen(f)).toBe(true);
  });
  it('踏み抜くと風下の斜面へ滑り落ち、その雪庇はなくなる', () => {
    const s = game(), { c, i } = big(s.terrain);
    put(s, c.x + c.dx, c.z + c.dz);
    breakCornice(s, i, c as Cornice, c.w);
    expect(s.player.mode).toBe('slide');
    expect((s.player.x - c.x) * c.dx + (s.player.z - c.z) * c.dz).toBeGreaterThan(c.w);
    expect(s.snow.gone.has(i)).toBe(true);
    for (let k = 0; k < 4000 && s.player.mode === 'slide'; k++) step(s, { ...NO_INPUT }, 0.05);
    expect(s.player.mode).not.toBe('slide');
    expect(Number.isFinite(s.player.y)).toBe(true);
  });
});

describe('雪渓の割れ目と雪の橋', () => {
  it('雪渓の印のある所と、深い残雪の下の沢だけ。登山道にはかからず、冬にはない', () => {
    expect(packOf(T.winter).cracks.length).toBe(0);
    for (const id of ['spring', 'summer']) for (const c of packOf(T[id]).cracks) {
      expect(trailDistAt(T[id], c.x, c.z)).toBeGreaterThan(3);
      if (c.kind === 'bridge') expect(snowAt(T[id], c.x, c.z)).toBeGreaterThan(0.5);
    }
    const w = (id: string) => { const a = packOf(T[id]).cracks.filter((c) => c.kind !== 'bridge'); return a.reduce((n, c) => n + crackDims(packOf(T[id]), c).w, 0) / a.length; };
    expect(w('summer')).toBeGreaterThan(w('spring') * 1.5);
    expect(F.SNOWFIELD).toBe(16);
  });
  it('割れ目は、雪がとけるにつれて少しずつ広がる。寒いあいだは広がらず、縮むこともない', () => {
    const O = [[5, 4], [5, 20], [6, 25], [7, 20], [8, 5]].map(([m, d]) => seasonOpen(m, d));
    for (let i = 1; i < O.length; i++) { expect(O[i]).toBeGreaterThan(O[i - 1]); expect(O[i] - O[i - 1]).toBeLessThan(0.35); }
    const s = game({ season: 'summer', stops: ['涸沢小屋', '北穂高小屋'] }), P = packOf(s.terrain), c = P.cracks.find((q) => q.kind === 'crack')!, w = () => crackDims(P, c, s.snow).w;
    const a = w(); s.env.airC = -3; for (let k = 0; k < 600; k++) stepSnow(s, 60);
    expect(w()).toBe(a);
    s.env.airC = 9; let last = a; for (let h = 0; h < 10; h++) { for (let k = 0; k < 60; k++) stepSnow(s, 60); expect(w()).toBeGreaterThan(last); last = w(); }
    expect(last).toBeGreaterThan(a * 1.03); expect(last).toBeLessThan(a * 1.2);
  });
  it('雪の橋は、季節が進むほど・暖かい午後ほど薄い', () => {
    expect(bridgeThin(1, 0)).toBeGreaterThan(bridgeThin(0.45, 0) * 2);
    expect(bridgeThin(0.45, 60)).toBeGreaterThan(bridgeThin(0.45, 0) * 1.5);
    const P = packOf(T.spring), c = P.cracks.find((q) => q.kind === 'bridge')!;
    expect(crackDims(P, c, { ...newSnowState('spring', false), open: 0.3 }).half).toBeLessThan(crackDims(P, c).half);
  });
  it('見えている割れ目には歩いて入らない。新雪で隠れると落ちる', () => {
    const s = game({ season: 'summer', stops: ['涸沢小屋', '北穂高小屋'] });
    const c = packOf(s.terrain).cracks.find((q) => q.kind === 'crack' && q.w > 0.8)!;
    put(s, c.x - c.az * 4, c.z + c.ax * 4);
    expect(crackAt(s.terrain, c.x, c.z)).not.toBeNull();
    expect(crackBlock(s, c.x, c.z)).toContain('割れ目');
    s.off.newSnow = 20;
    expect(crackBlock(s, c.x, c.z)).toBeNull();
    const hp = s.player.hp;
    put(s, c.x, c.z);
    for (let k = 0; k < 60 && !s.snow.goneCrack.size; k++) snowMoved(s, 0.5, 10, false);
    expect(s.player.mode).toBe('down');
    expect(s.player.hp).toBeLessThan(hp);
  });
  it('雪の橋が崩れると、沢へ落ちてずぶぬれになる', () => {
    const s = game();
    const c = packOf(s.terrain).cracks.find((q) => q.kind === 'bridge')!;
    put(s, c.x, c.z);
    for (let k = 0; k < 400 && !s.snow.goneCrack.size; k++) snowMoved(s, 0.5, 10, false);
    expect(s.player.wet).toBe(1);
  });
});

describe('踏み跡', () => {
  it('吹雪で消え、晴れた昼に人が歩いて戻る。週末は濃い', () => {
    expect(newSnowState('winter', true).trace).toBeGreaterThan(newSnowState('winter', false).trace);
    const s = game({ season: 'winter' }), a = s.snow.trace;
    forceWeather(s.weather, 'blizzard', s.hours);
    for (let k = 0; k < 360; k++) stepSnow(s, 60);
    expect(s.snow.trace).toBeLessThan(a * 0.2);
    const low = s.snow.trace;
    forceWeather(s.weather, 'clear', s.hours);
    s.clock = 9; s.off.newSnow = 0;
    for (let k = 0; k < 360; k++) stepSnow(s, 60);
    expect(s.snow.trace).toBeGreaterThan(low + 0.1);
  });
  it('踏み跡の上は速い。外れるとラッセルで遅く、ワカンと交代する仲間で楽になる', () => {
    expect(wadeMul(1.2, 0.9, false, 0)).toBeGreaterThan(wadeMul(1.2, 0, false, 0) * 2);
    expect(wadeMul(1.2, 0, true, 0)).toBeGreaterThan(wadeMul(1.2, 0, false, 0));
    expect(wadeMul(1.2, 0, false, 3)).toBeGreaterThan(wadeMul(1.2, 0, false, 0));
    expect(wadeMul(0.2, 0, false, 0)).toBe(1);
  });
  it('間違った尾根へ続く踏み跡をたどると、知らせが出る', () => {
    const s = game({ season: 'winter' }), st = packOf(s.terrain).strays;
    expect(st.length).toBeGreaterThan(0);
    const P = st[0].pts;
    expect(traceAt(s, P[P.length - 1][0], P[P.length - 1][1], false)).toBeGreaterThan(0.3);
    for (let r = 0; r < 4; r++) for (const [x, z] of P.slice(5)) { put(s, x, z); snowMoved(s, 3, 10, true); }
    expect(s.log.some((l) => l.text.includes('違う尾根'))).toBe(true);
  });
});

it('雪崩に埋まっても、ビーコン・ゾンデ・スコップと仲間がそろえば、けがが軽い', () => {
  const run = (kit: boolean) => {
    let lost = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = game({ season: 'winter', seed, partySize: 2, packing: kit ? { beacon: 1, probe: 1, shovel: 1, helmet: 1 } : { helmet: 1 }, pack: 60 });
      const hp = s.player.hp;
      offLanding(s, { off: true, avalanche: 'surface', maxSpeed: 5, impacts: 0 });
      lost += hp - s.player.hp;
    }
    return lost;
  };
  expect(run(true)).toBeLessThan(run(false) * 0.7);
}, 60000);

it('雪庇の上かどうかは、縁からの距離でわかる', () => {
  const t = T.winter, { c } = big(t);
  expect(corniceAt(t, c.x + c.dx * 1, c.z + c.dz * 1)!.over).toBeGreaterThan(0);
  expect(corniceAt(t, c.x - c.dx * 30, c.z - c.dz * 30)?.c).not.toBe(c);
});
