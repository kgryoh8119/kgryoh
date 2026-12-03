// v107a：市民マラソン（コースは街の道路の上でちょうど 42.195km・閉じている、参加者は人口に比例、完走の時間の分布、通行止めの開け閉め、保存）
import { describe, it, expect } from 'vitest';
import { newGame, stepMonth, W, H, TILE, validateState } from '../src/sim/index';
import { courseOf, centreline, segsLen, courseAt, entrants, raceField, runnerAt, closures, closedAt, residentAge, hubOptions, CATS, CAT_DIST, FULL_POP, MARA_POP, UTURN, CONE_R, CAT_TIME, type Seg } from '../src/sim/marathon';
import { dayEventsOf, calOf } from '../src/sim/dayevents';
import { people } from '../src/sim/people';
import { nameOf } from '../src/render/residents';
import { serialize, deserialize } from '../src/sim/save';
import type { GameState } from '../src/sim/types';
import '../src/sim/wire';

function town(months = 30, seed?: number): GameState {
  const s = newGame(seed === undefined ? {} : { seed }); s.tutorial.done = true;
  for (let m = 0; m < months; m++) { stepMonth(s); s.events.active = []; s.goalPick = false; s.pendingElection = null; }
  return s;
}
const S = town();
const C = courseOf(S);
const nb = (a: number, b: number) => Math.abs(a - b) === W || (Math.abs(a - b) === 1 && Math.floor(a / W) === Math.floor(b / W));
/** 区間を、決まった形のとおりに測り直す（線分は両端の距離、円弧は半径 × 角、コーンの折り返しは (π−2)×半径）。続いているかも見る */
function remeasure(segs: Seg[]): { len: number; gap: number } {
  let len = 0, gap = 0, px = NaN, pz = NaN;
  for (const s of segs) {
    let x0: number, z0: number, x1: number, z1: number;
    if (s.k === 0) { x0 = s.x0; z0 = s.z0; x1 = s.x1; z1 = s.z1; len += Math.hypot(x1 - x0, z1 - z0); }
    else if (s.k === 1) { x0 = s.cx + Math.cos(s.a0) * s.r; z0 = s.cz + Math.sin(s.a0) * s.r; x1 = s.cx + Math.cos(s.a0 + s.da) * s.r; z1 = s.cz + Math.sin(s.a0 + s.da) * s.r; len += s.r * Math.abs(s.da); expect(Math.abs(Math.abs(s.da) - Math.PI / 2) < 1e-9 || Math.abs(s.da) < Math.PI / 2).toBe(true); expect(s.r).toBe(15); }
    else { x0 = x1 = s.x; z0 = z1 = s.z; len += (Math.PI - 2) * CONE_R; }
    if (!isNaN(px)) gap = Math.max(gap, Math.hypot(x0 - px, z0 - pz));
    px = x1; pz = z1;
  }
  return { len, gap };
}

describe('v107a コース', () => {
  it('街の道路にコースが取れる（30 か月の住野市）。会場は市役所・駅・公園など', () => {
    expect(C.ok).toBe(true); expect(C.fullOk).toBe(true);
    expect(hubOptions(S).map(o => o.id)).toContain(C.hubB);
    expect(C.cats.map(x => x.cat)).toEqual(['full', 'half', '10k', 'family']);
    console.log('コース', JSON.stringify({ hub: C.hubName, loop: Math.round(C.loopLen), spur: Math.round(C.spurLen), wide: +C.wideFrac.toFixed(2), xings: C.xings, cats: C.cats.map(x => [x.cat, x.laps, x.via, +x.turnD.toFixed(1), x.outN]) }));
  });
  it('フルマラソンは 42.195km（1m 以内）。ハーフ 21.0975km・10km・ファミリー 3km も。測り直しても同じで、点を細かく取って足しても同じ', () => {
    for (const cc of C.cats) {
      expect(Math.abs(cc.len - CAT_DIST[cc.cat])).toBeLessThan(1e-6);
      const r = remeasure(cc.segs); expect(Math.abs(r.len - CAT_DIST[cc.cat])).toBeLessThan(1); expect(r.gap).toBeLessThan(1e-6);
      // 0.25m ごとの点の間の距離を足す（コーンを回る所は決めた長さを足す）
      let acc = 0, d = 0, prev = courseAt(cc, 0); const nU = cc.segs.filter(s => s.k === 2).length;
      while (d < cc.len) { d = Math.min(cc.len, d + 0.25); const p = courseAt(cc, d); acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]); prev = p; }
      expect(Math.abs(acc + nU * UTURN - CAT_DIST[cc.cat])).toBeLessThan(1);
    }
    expect(CAT_DIST.full).toBe(42195); expect(CAT_DIST.half).toBe(21097.5);
    // 中心線の決まり：まっすぐな区画 30m、曲がる区画 15π/2、端の区画は 15m
    expect(segsLen(centreline([0, 1, 2]))).toBeCloseTo(60, 9);
    expect(segsLen(centreline([0, 1, 1 + W]))).toBeCloseTo(15 + 15 * Math.PI / 2 + 15, 9);
    expect(segsLen(centreline([0, 1, 0]))).toBeCloseTo(15 + 15 + UTURN + 15 + 15, 9);
  });
  it('コースは道路だけを通り、つながって閉じている（会場から出て会場へ戻る。スタートとゴールは同じ所）', () => {
    expect(C.loop[0]).toBe(C.hub); expect(C.loop[C.loop.length - 1]).toBe(C.hub); expect(C.spur[0]).toBe(C.hub);
    for (const l of [C.loop, C.spur]) for (let i = 0; i < l.length; i++) { expect(S.road[l[i]]).toBeGreaterThan(0); if (i) expect(nb(l[i - 1], l[i])).toBe(true); }
    const ok = new Set([...C.loop, ...C.spur]);
    for (const cc of C.cats) {
      const a = courseAt(cc, 0), b = courseAt(cc, cc.len); expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(1e-6);
      expect(a[0]).toBeCloseTo((C.hub % W + 0.5) * TILE, 6); expect(a[1]).toBeCloseTo((Math.floor(C.hub / W) + 0.5) * TILE, 6);
      for (let d = 0; d <= cc.len; d += 5) { const p = courseAt(cc, d), t = Math.floor(p[1] / TILE) * W + Math.floor(p[0] / TILE); expect(S.road[t]).toBeGreaterThan(0); expect(ok.has(t)).toBe(true); }
    }
    for (const t of C.tiles) expect(S.road[t]).toBeGreaterThan(0);
  });
  it('広い道を選び、踏切を避ける（通る区画の半分以上が 2 車線以上、踏切 0）', () => {
    expect(C.wideFrac).toBeGreaterThan(0.5); expect(C.xings).toBe(0);
  });
  it('プレーヤーの設定：通過点・周回数・折り返しだけ。どれもちょうどの距離で、取れない設定は理由を返す', () => {
    const wps = C.wps.slice(0, 2), c2 = courseOf(S, { wps });
    expect(c2.ok).toBe(true); expect(c2.wps).toEqual(wps); for (const cc of c2.cats) expect(Math.abs(cc.len - CAT_DIST[cc.cat])).toBeLessThan(1e-6);
    const full = C.cats[0], n = full.laps, c3 = courseOf(S, { laps: Math.max(1, n - 1) });
    if (c3.fullOk) { expect(c3.cats[0].laps).toBe(Math.max(1, n - 1)); expect(Math.abs(c3.cats[0].len - 42195)).toBeLessThan(1e-6); } else expect(c3.fullReason).toMatch(/周/);
    const c4 = courseOf(S, { style: 'outback' }); expect(c4.style).toBe('outback'); expect(c4.loop.length).toBe(0);
    for (const cc of c4.cats) { expect(cc.laps).toBe(0); expect(Math.abs(cc.len - CAT_DIST[cc.cat])).toBeLessThan(1e-6); }
    const c5 = courseOf(S, { wps: [C.wps[0], C.wps[0] + 1].filter(t => S.road[t]) }); void c5; // 近すぎる通過点でも落ちない
  });
  it('道路がなければ大会を見送り、担当者に理由（コースが取れない）', () => {
    const r = deserialize(serialize(S)); expect(r.ok).toBe(true); if (!r.ok) return; const s2 = r.state;
    for (let t = 0; t < W * H; t++) s2.road[t] = 0; s2.roadVersion++;
    s2.history.push({ ...s2.history[s2.history.length - 1], pop: 9000 });
    const c = courseOf(s2); expect(c.ok).toBe(false); expect(c.reason.length).toBeGreaterThan(0);
    let seen = 0; for (let m = s2.month; m < s2.month + 12; m++) for (const e of dayEventsOf(s2, m)) if (e.id === 'marathon') { seen++; expect(e.good).toBe(false); expect(e.look).toBe('warn'); expect(e.note).toBe(c.reason); expect(Object.keys(e.mul).length).toBe(0); }
    expect(seen).toBe(1);
  });
});

describe('v107a 参加者', () => {
  it('人口に比例して増える。市内は人口の 0.3〜1%、ほとんどが市外。フルは人口 8,000 人から', () => {
    const rows = [5000, 8000, 20000, 40000, 80000].map(p => ({ p, e: entrants(S, C, p) }));
    console.log('参加者', JSON.stringify(rows.map(({ p, e }) => ({ p, local: e.local, outside: e.outside, total: e.total, cap: e.cap, spect: e.spect, cats: e.cats.map(x => `${x.cat}:${x.total}`).join(' ') }))));
    for (let i = 1; i < rows.length; i++) expect(rows[i].e.total).toBeGreaterThan(rows[i - 1].e.total);
    const a = rows.find(r => r.p === 20000)!.e, b = rows.find(r => r.p === 40000)!.e; if (!b.capped) expect(b.total / a.total).toBeGreaterThan(1.85), expect(b.total / a.total).toBeLessThan(2.15);
    for (const { p, e } of rows) { expect(e.outside).toBeGreaterThan(e.local); if (e.local < people(S).n) { expect(e.local / p).toBeGreaterThanOrEqual(0.003); expect(e.local / p).toBeLessThanOrEqual(0.01); } expect(e.total).toBeLessThanOrEqual(e.cap); expect(e.cats.some(x => x.cat === 'full')).toBe(p >= FULL_POP); }
    expect(MARA_POP).toBe(5000); expect(FULL_POP).toBeLessThanOrEqual(10000);
  });
  it('地元のランナーは実際の住民（18〜70 歳。ファミリーは小学生と同じ世帯の大人）', () => {
    const { f } = raceField(S, C, 40000), p = people(S); let n = 0;
    for (let k = 0; k < f.n; k++) { const i = f.person[k]; if (i < 0) continue; n++; expect(i).toBeLessThan(p.n); const age = residentAge(S, i); expect(age).toBe(nameOf(S, i).age);
      if (CATS[f.cat[k]] === 'family' && p.role[i] === 1) { expect(age).toBeGreaterThanOrEqual(6); expect(age).toBeLessThanOrEqual(11); } else { expect(age).toBeGreaterThanOrEqual(18); expect(age).toBeLessThanOrEqual(70); } }
    expect(n).toBe(entrants(S, C, 40000).local);
    expect(new Set(Array.from(f.person).filter(i => i >= 0)).size).toBe(n); // 同じ人は 1 回だけ
  });
});

describe('v107a レース', () => {
  const { f } = raceField(S, C, 40000);
  const times = (ci: number) => Array.from(f.T.filter((_, k) => f.cat[k] === ci)).sort((a, b) => a - b);
  it('完走の時間の分布：フルの先頭は 2 時間 10 分ほど、サブスリーは数 %、中央値 4 時間半〜5 時間、制限 7 時間を超える人は数 %', () => {
    const T = times(0), q = (x: number) => T[Math.floor(x * (T.length - 1))] / 3600, frac = (fn: (t: number) => boolean) => T.filter(fn).length / T.length;
    console.log('フルの時間', JSON.stringify({ n: T.length, best: q(0).toFixed(2), p01: q(0.01).toFixed(2), med: q(0.5).toFixed(2), p95: q(0.95).toFixed(2), sub3: frac(t => t < 10800).toFixed(3), over: frac(t => t > 25200).toFixed(3) }));
    expect(q(0)).toBeGreaterThan(2.1); expect(q(0)).toBeLessThan(2.35);
    expect(q(0.5)).toBeGreaterThan(4.5); expect(q(0.5)).toBeLessThan(5.0);
    expect(frac(t => t < 10800)).toBeGreaterThan(0.01); expect(frac(t => t < 10800)).toBeLessThan(0.08);
    expect(frac(t => t > CAT_TIME.full.cut)).toBeGreaterThan(0.01); expect(frac(t => t > CAT_TIME.full.cut)).toBeLessThan(0.09);
    const H2 = times(1), K10 = times(2), FM = times(3), med = (a: number[]) => a[Math.floor(a.length / 2)] / 60;
    expect(med(H2)).toBeGreaterThan(120); expect(med(H2)).toBeLessThan(150);
    expect(med(K10)).toBeGreaterThan(52); expect(med(K10)).toBeLessThan(72);
    expect(med(FM)).toBeGreaterThan(15); expect(med(FM)).toBeLessThan(35);
  });
  it('ウェーブで順にスタートし、列が縦に伸びる（先頭・厚い中ほど・後ろ）。制限内の人は収容車に抜かれない', () => {
    for (let k = 1; k < f.n; k++) if (f.cat[k] === f.cat[k - 1] && f.wave[k] > f.wave[k - 1]) expect(f.start[k]).toBeGreaterThan(f.gun[f.cat[k]]);
    const ds: number[] = []; for (let k = 0; k < f.n; k++) if (f.cat[k] === 0) { const r = runnerAt(f, k, 11); if (r.st === 1) ds.push(r.d); }
    ds.sort((a, b) => a - b); const spread = ds[ds.length - 1] - ds[0], mid = ds.filter(d => Math.abs(d - ds[Math.floor(ds.length / 2)]) < spread * 0.15).length;
    expect(spread).toBeGreaterThan(15000); expect(mid / ds.length).toBeGreaterThan(0.3); // 中ほどが厚い
    let bad = 0; for (let k = 0; k < f.n; k++) { if (f.T[k] > CAT_TIME[CATS[f.cat[k]]].cut) continue; for (let h = 8.5; h < f.end; h += 0.25) if (runnerAt(f, k, h).st === 3) bad++; }
    expect(bad).toBe(0);
    let fin = 0, sw = 0; for (let k = 0; k < f.n; k++) { const r = runnerAt(f, k, f.end); if (r.st === 2) fin++; else if (r.st === 3) sw++; else throw new Error('終わっても走っている'); }
    expect(fin + sw).toBe(f.n); expect(sw / f.n).toBeLessThan(0.08);
  });
  it('通行止め：始まる前は無い、走っている所を閉め、収容車が通ったところから順に開け、終わったら全部開ける', () => {
    const cl = closures(C, f);
    expect(closedAt(cl, 7.5).size).toBe(0);
    const start = closedAt(cl, 8.3); expect(start.has(C.hub)).toBe(true);
    const mid = closedAt(cl, 11); expect(mid.size).toBeGreaterThan(20);
    for (const t of closedAt(cl, 10)) expect(C.tiles.includes(t)).toBe(true);
    expect(closedAt(cl, f.end + 0.01).size).toBe(0);
    // 順に開く：開ける時刻が区画ごとに違い、閉めた区画が減っていく時間がある
    const opens = new Set(Array.from(cl.open).map(v => Math.round(v * 60))); expect(opens.size).toBeGreaterThan(5);
    let prev = Infinity, dec = 0; for (let h = 13; h <= f.end; h += 0.25) { const n = closedAt(cl, h).size; if (n < prev) dec++; prev = n; } expect(dec).toBeGreaterThan(2);
    // 区画が閉まっている間に、その区画をランナーが通る（閉める前・開けた後には通らない）
    for (let i = 0; i < cl.tiles.length; i++) expect(cl.open[i]).toBeGreaterThan(cl.close[i]);
  });
  it('同じ街なら同じレース（決まった答え）', () => {
    const r = deserialize(serialize(S)); if (!r.ok) throw new Error(r.error); const g = raceField(r.state, courseOf(r.state), 40000).f;
    expect(g.n).toBe(f.n); expect(Array.from(g.T.slice(0, 50))).toEqual(Array.from(f.T.slice(0, 50))); expect(Array.from(g.person)).toEqual(Array.from(f.person));
  });
});

describe('v107a 保存', () => {
  it('コースの設定は保存して読み直しても同じ（版 3。設定の無い古いデータはそのまま自動のコース）', () => {
    const s = town(30), c = courseOf(s); s.marathon = { hub: c.hubB, wps: c.wps.slice(0, 3), laps: c.cats[0].laps, turn: c.spur[Math.floor(c.spur.length / 2)] };
    const c1 = courseOf(s), t = serialize(s); expect(JSON.parse(t).version).toBe(3);
    const r = deserialize(t); expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.state.marathon).toEqual(s.marathon); const c2 = courseOf(r.state);
    expect(c2.tiles).toEqual(c1.tiles); expect(c2.cats.map(x => x.len)).toEqual(c1.cats.map(x => x.len)); expect(c2.cats.map(x => x.turnD)).toEqual(c1.cats.map(x => x.turnD));
    expect(validateState(r.state)).toBeNull();
    // 設定の無いデータ
    const s0 = town(2), r0 = deserialize(serialize(s0)); expect(r0.ok).toBe(true); if (r0.ok) expect('marathon' in r0.state).toBe(false);
    // おかしな値は捨てる
    const bad = JSON.parse(t); bad.state.marathon = { hub: 'x', wps: [-1, 1e9, 3.5, c.wps[0]], laps: 99, style: 'zig', turn: -5 };
    const rb = deserialize(JSON.stringify(bad)); expect(rb.ok).toBe(true); if (rb.ok) expect(rb.state.marathon).toEqual({ wps: [c.wps[0]] });
  });
  it('出来事の暦：人口 8,000 人からフル、5,000 人からハーフ・10km・ファミリー。効果は小さく良いほうだけ', () => {
    const s = town(30); let held = 0;
    for (let m = s.month; m < s.month + 13; m++) for (const e of dayEventsOf(s, m)) if (e.id === 'marathon') { held++; expect([11, 2]).toContain(calOf(m).cal); expect(e.good).toBe(true); expect(e.full).toBe(false); expect(e.note).toMatch(/ハーフ/); for (const v of Object.values(e.mul)) { expect(v).toBeGreaterThanOrEqual(1); expect(v).toBeLessThanOrEqual(1.03); } }
    expect(held).toBe(1);
    s.history.push({ ...s.history[s.history.length - 1], pop: 12000 });
    let full = 0; for (let m = s.month + 1; m < s.month + 13; m++) for (const e of dayEventsOf(s, m)) if (e.id === 'marathon') { if (e.full) full++; expect(e.note).toMatch(/フルマラソン/); expect(e.h1).toBeGreaterThan(e.h0); }
    expect(full).toBe(1);
  });
});
