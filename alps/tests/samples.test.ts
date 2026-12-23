// 録音素材（15-2）：継ぎ目・足音の切り分け・地面との割り当て・出どころの一覧
import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { CALLS, CALL_SLOT, onsets, pickStep, seamless } from '../src/ui/samples.ts';
import { STEP_SLOTS, STEP_SLOT, type StepKind } from '../src/ui/stepslots.ts';
import { onWood, stepSound } from '../src/sim/bodysound.ts';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, groundAt, S, type Terrain } from '../src/sim/terrain.ts';
import { newGame } from '../src/sim/game.ts';

const root = new URL('../', import.meta.url);
describe('くり返しと切り分け', () => {
  it('終わりから始まりへ、値が飛ばずにつながる', () => {
    const n = 32000, x = Float32Array.from({ length: n }, (_, i) => Math.sin(i * 0.0173) * 0.5), y = seamless(x, 1000, 4000);
    expect(y.length).toBe(n - 2000 - 4000);
    let step = 0;
    for (let i = 1; i < y.length; i++) step = Math.max(step, Math.abs(y[i] - y[i - 1]));
    expect(Math.abs(y[0] - y[y.length - 1])).toBeLessThan(step * 1.5);
  });
  it('音の始まりを、枠ごとに見つける', () => {
    const r = 8000, x = new Float32Array(r * 1.5);
    [0.05, 0.62, 1.03].forEach((at) => { for (let i = 0; i < 400; i++) x[Math.round(at * r) + i] = i % 2 ? 0.5 : -0.5; });
    const o = onsets(x, r, 0.5);
    expect(o.length).toBe(3);
    [0.05, 0.62, 1.03].forEach((at, i) => expect(Math.abs(o[i] - at)).toBeLessThan(0.006));
  });
  it('同じ録音を続けて鳴らさず、どの枠も出る', () => {
    for (const k of Object.keys(STEP_SLOTS) as StepKind[]) {
      const [a, n] = STEP_SLOTS[k], seen = new Set<number>();
      let last = -1;
      for (let i = 0; i < 400; i++) {
        const q = pickStep(k, last, ((i * 7919) % 1000) / 1000);
        expect(q).toBeGreaterThanOrEqual(a); expect(q).toBeLessThan(a + n); expect(q).not.toBe(last);
        seen.add(q); last = q;
      }
      expect(seen.size, k).toBe(n);
    }
  });
});

describe('地面と足音', () => {
  let t: Terrain;
  beforeAll(() => { const D = new URL('public/data/alps/', root); t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);
  it('雪・木・岩・ガレ・砂・道で変わり、沢の中は合成の音のまま', () => {
    const k = (surf: number, o: { snow?: number; y?: number; wood?: boolean; sandy?: boolean } = {}) => stepSound(surf, o.snow ?? 0, o.y ?? 1800, !!o.wood, !!o.sandy)?.kind;
    expect(k(S.TRAIL)).toBe('soil');
    expect(k(S.TRAIL, { y: 2900 })).toBe('gravel');
    expect(k(S.SCREE)).toBe('scree');
    expect(k(S.SCREE, { sandy: true })).toBe('sand');
    expect(k(S.ROCK)).toBe('rock');
    expect(k(S.TRAIL, { wood: true })).toBe('wood');
    expect(k(S.TRAIL, { wood: true, snow: 0.6 })).toBe('snow');
    expect(k(S.WATER)).toBeUndefined();
    for (const q of Object.values(S)) { const r = stepSound(q, 0, 2000, false, false); if (r) expect(STEP_SLOTS[r.kind]).toBeDefined(); }
  });
  it('河童橋と木道の上は木の足音、橋を離れると違う', () => {
    const s = newGame({ terrain: t, weather: 'clear', startHour: 9, seed: 2, season: 'summer' }), b = t.bridges.find((q) => q.name === '河童橋')!;
    s.player.x = b.x; s.player.z = b.z;
    expect(onWood(s)).toBe(true);
    s.player.x = b.x + b.dx * (b.len / 2 + 5); s.player.z = b.z + b.dz * (b.len / 2 + 5);
    expect(onWood(s)).toBe(false);
    const p = t.trails.flatMap((q) => q.pts).find((q) => q.feat === 'board')!;
    expect(groundAt(t, p.x, p.z).board).toBe(true);
  });
});

describe('出どころ', () => {
  it('音のファイルは 6 つだけで軽く、一覧とクレジットに作者がそろっている', () => {
    const dir = new URL('public/audio/', root), files = readdirSync(dir).sort();
    expect(files).toEqual(['rain.mp3', 'steps.mp3', 'stream.mp3', 'thunder.mp3', 'uguisu.mp3', 'wind.mp3']);
    expect(files.reduce((a, f) => a + statSync(new URL(f, dir)).size, 0)).toBeLessThan(700_000);
    // 足音のファイルの長さが、並びの表と合う（64 kbps）
    const slots = Object.values(STEP_SLOTS).reduce((a, [, n]) => a + n, 0);
    expect(statSync(new URL('steps.mp3', dir)).size / 8000).toBeCloseTo(slots * STEP_SLOT, 0);
    const list = new URL('data/sources/sounds.md', root);
    expect(existsSync(list)).toBe(true);
    const md = readFileSync(list, 'utf8'), rows = md.split('\n').filter((l) => /^\|.*freesound\.org/.test(l));
    expect(rows.length).toBe(12);
    // ウグイスのファイルの長さが、回数と合う（64 kbps）
    expect(statSync(new URL('uguisu.mp3', dir)).size / 8000).toBeCloseTo(CALLS * CALL_SLOT, 0);
    const html = readFileSync(new URL('index.html', root), 'utf8'), guide = readFileSync(new URL('src/ui/guide.ts', root), 'utf8');
    for (const r of rows) {
      const [, , , who, lic] = r.split('|').map((q) => q.trim());
      expect(lic).toMatch(/^CC0|^CC BY \d/);
      expect(html).toContain(who); expect(guide).toContain(who);
    }
  });
});
