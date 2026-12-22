// 山のトイレ（19-5）と、画質の自動調整（19-6）
import { describe, it, expect } from 'vitest';
import { nextToilet, stepToilet, useKit } from '../src/sim/toilet.ts';
import { createTuner, skipFrame } from '../src/ui/power.ts';
import type { GameState } from '../src/sim/state.ts';

const make = (kit = 1) => ({
  toilet: 0.1, sandbox: false, routeIdx: 0, inside: null, env: { airC: 12 }, gear: { n: { toiletkit: kit } }, player: { mental: 50, fit: {} },
  route: { pts: [0, 500, 3000, 5000].map((s) => ({ x: s, z: 0, y: 0, s })), stops: [{ kind: 'trailhead', name: '登山口' }, { kind: 'peak', name: '山' }, { kind: 'hut', name: '小屋' }], stopIdx: [0, 1, 3] },
}) as unknown as GameState;

describe('山のトイレ', () => {
  it('起きて 6 時間ほどで行きたくなり、がまんすると気分が下がる。1 回ずつだけ知らせる', () => {
    const s = make(), said: string[] = [], say = (_: GameState, t: string) => { said.push(t); };
    s.routeIdx = 1;
    let d = 0;
    for (let i = 0; i < 7 * 60; i++) d = stepToilet(s, 60, false, say);
    expect(d).toBeLessThan(0);
    expect(said.length).toBe(2);
    expect(said[0]).toContain('小屋');
    expect(nextToilet(s)).toEqual({ name: '小屋', m: 4500 });
  });
  it('携帯トイレを使うと戻り、数が減る。なければ使えない', () => {
    const s = make(1);
    s.toilet = 1.2;
    useKit(s, () => {});
    expect([s.toilet, s.gear.n.toiletkit]).toEqual([0, 0]);
    s.toilet = 1.2;
    useKit(s, () => {});
    expect(s.toilet).toBe(1.2);
  });
});

describe('画質の自動調整', () => {
  it('低いコマ数が続いたら 1 段下げ、軽い画質より下げない', () => {
    const t = createTuner(8);
    let q: 'low' | 'mid' | 'high' = 'high', n = 0;
    for (let i = 0; i < 60; i++) { const v = t.tick(12, q, false); if (v) { q = v; n++; } }
    expect([q, n]).toEqual(['low', 2]);
  });
  it('軽くなって 1 分たったら 1 段戻す。戻してまた重くなったら、しばらく戻さない', () => {
    const t = createTuner(8), log: string[] = [];
    let q: 'low' | 'mid' | 'high' = 'high';
    const run = (n: number, fps: (q: string) => number) => { for (let i = 0; i < n; i++) { const v = t.tick(fps(q), q, false); if (v) { q = v; log.push(`${i}:${v}`); } } };
    run(20, () => 12);
    expect(q).toBe('mid');
    run(100, () => 58);
    expect(q).toBe('high');
    expect(log.length).toBe(2);
    // 「きれい」だけ重い端末では、行ったり来たりしない
    log.length = 0;
    run(900, (k) => (k === 'high' ? 15 : 58));
    expect(log.length, log.join()).toBeLessThanOrEqual(4);
    expect(q).toBe('mid');
  });
  it('はじめから軽い画質を選んでいれば、上げない', () => {
    const t = createTuner(8);
    for (let i = 0; i < 300; i++) expect(t.tick(60, 'low', false)).toBeNull();
  });
  it('一瞬だけ重いときと、ふつうの速さでは下げない', () => {
    const t = createTuner(8);
    for (let i = 0; i < 60; i++) expect(t.tick(i % 4 ? 55 : 12, 'high', false)).toBeNull();
    for (let i = 0; i < 60; i++) expect(t.tick(30, 'mid', true)).toBeNull();
  });
  it('省電力は 60 コマの画面で 1 つおきに描く', () => {
    let last = 0, n = 0;
    for (let i = 1; i <= 60; i++) { const now = i * 1000 / 60; if (!skipFrame(true, now - last)) { n++; last = now; } }
    expect(n).toBe(30);
  });
});
