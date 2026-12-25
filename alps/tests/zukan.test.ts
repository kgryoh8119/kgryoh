// 図鑑：種の表、個体の大きさ（本物の幅・まれさ）、観察の登録と最大記録、花の出し分け、古い保存データ、ライチョウの形と出方
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame } from '../src/sim/game.ts';
import { mulberry32 } from '../src/sim/rng.ts';
import {
  SPECIES, rollSize, raichoWeight, observe, emptyZukan, normalizeZukan, flowerPick, bloomingAt, monthOfDoy, speciesById, treeHeight, noteText,
  photoTargets, type ZukanSave,
} from '../src/sim/zukan.ts';
import { zukanOf, emptySave } from '../src/sim/chara.ts';
import { exportCode, readCode } from '../src/ui/backup.ts';
import { spawnAnimal, stepAnimals, raichoRate } from '../src/sim/party.ts';
import * as THREE from 'three';
import { heightAt } from '../src/sim/terrain.ts';
import { inScrub } from '../src/sim/scrub.ts';
import { createVisitors } from '../src/render/visitors.ts';
import { createRaicho, plumageAt } from '../src/render/raicho.ts';
import { dayOfYear, SEASONS } from '../src/sim/season.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let base: Terrain;
beforeAll(() => {
  const core = decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
  base = buildTerrain(core, 'summer');
});

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); }, removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(), key: () => null, length: 0,
};

describe('種の表', () => {
  it('id が重ならず、標高・月・大きさの幅が筋の通った値', () => {
    const ids = new Set<string>();
    for (const s of SPECIES) {
      expect(ids.has(s.id), s.id).toBe(false);
      ids.add(s.id);
      expect(s.alt[0], s.id).toBeLessThan(s.alt[1]);
      expect(s.months[0] >= 1 && s.months[1] <= 12 && s.months[0] <= s.months[1], s.id).toBe(true);
      if (s.size) {
        expect(s.size.min, s.id).toBeLessThan(s.size.max);
        expect(s.size.mean >= s.size.min && s.size.mean <= s.size.max, s.id).toBe(true);
      }
      expect(['verified', 'estimated']).toContain(s.region);
      expect(s.src.length, s.id).toBeGreaterThan(0);
    }
    expect(SPECIES.filter((s) => s.cat === 'bird').length).toBeGreaterThanOrEqual(5);
    expect(SPECIES.filter((s) => s.cat === 'flower').length).toBeGreaterThanOrEqual(8);
  });
  it('どの種も data/sources/zukan.md の台帳に載っている（ライチョウは verified の表つき）', () => {
    const md = readFileSync(new URL('../data/sources/zukan.md', import.meta.url), 'utf8');
    for (const s of SPECIES) expect(md.includes(`\`${s.id}\``) || s.id === 'raicho', s.id).toBe(true);
    expect(md).toContain('35.0〜37.8 cm');
    expect(md).toContain('425〜604 g');
  });
  it('花は種ごとに色・形・草丈が決まっている', () => {
    const fl = SPECIES.filter((s) => s.cat === 'flower');
    expect(new Set(fl.map((f) => f.flower!.color.join())).size).toBeGreaterThanOrEqual(8);
    expect(new Set(fl.map((f) => f.flower!.shape)).size).toBeGreaterThanOrEqual(4);
  });
});

describe('個体の大きさ', () => {
  it('ライチョウは全長 35.0〜37.8 cm の幅の中で、平均は 36.9 cm、ほとんどは ±0.7 cm', () => {
    const sp = speciesById('raicho')!.size!;
    const r = mulberry32(7);
    const xs = Array.from({ length: 30000 }, () => rollSize(sp, r));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(35.0);
    expect(Math.max(...xs)).toBeLessThanOrEqual(37.8);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(Math.abs(mean - 36.9)).toBeLessThan(0.08);
    expect(xs.filter((x) => Math.abs(x - 36.9) <= 0.7).length / xs.length).toBeGreaterThan(0.8);
  });
  it('大きい個体ほどまれ（上の端に近いほど少ない）', () => {
    const sp = speciesById('raicho')!.size!;
    const r = mulberry32(11);
    const xs = Array.from({ length: 40000 }, () => rollSize(sp, r));
    const n = (a: number, b: number) => xs.filter((x) => x >= a && x < b).length;
    expect(n(36.9, 37.2)).toBeGreaterThan(n(37.2, 37.5));
    expect(n(37.2, 37.5)).toBeGreaterThan(n(37.5, 37.8));
    expect(n(37.7, 37.81)).toBeLessThan(n(36.8, 37.0) / 4);
  });
  it('どの種も本物の幅の外には出ない。体重も 425〜604 g', () => {
    const r = mulberry32(3);
    for (const s of SPECIES) if (s.size) for (let i = 0; i < 400; i++) { const v = rollSize(s.size, r); expect(v, s.id).toBeGreaterThanOrEqual(s.size.min); expect(v, s.id).toBeLessThanOrEqual(s.size.max); }
    for (let i = 0; i < 400; i++) { const w = raichoWeight(35 + r() * 2.8, r); expect(w).toBeGreaterThanOrEqual(425); expect(w).toBeLessThanOrEqual(604); }
    expect(treeHeight(speciesById('haimatsu')!, 14)).toBe(3);
  });
});

describe('観察の登録と最大記録', () => {
  const c = { when: '8月5日', where: '燕山荘', season: 'summer' as const, how: 'watch' as const };
  it('初めて見た日・場所・回数と、最大記録（更新は 2 回目から）', () => {
    const z = emptyZukan();
    const a = observe(z, 'raicho', { ...c, size: 36.5 });
    expect(a.first).toBe(true);
    expect(a.record).toBe(false);
    const b = observe(z, 'raicho', { ...c, where: '大天井岳', size: 37.6 });
    expect(b.first).toBe(false);
    expect(b.record).toBe(true);
    expect(noteText({ id: 'raicho', seen: b, sp: speciesById('raicho')!, how: 'photo', size: 37.6 })).toBe('ライチョウ：全長 37.6 cm・最大記録を更新');
    const d = observe(z, 'raicho', { ...c, size: 36.0 });
    expect(d.record).toBe(false);
    expect(z.e.raicho.n).toBe(3);
    expect(z.e.raicho.max).toBe(37.6);
    expect(z.e.raicho.first.where).toBe('燕山荘');
    expect(z.e.raicho.maxWhere).toBe('大天井岳');
  });
  it('写真は最大の個体のものを残す', () => {
    const z = emptyZukan();
    observe(z, 'raicho', { ...c, how: 'photo', size: 36.9, photoId: 'p1' });
    observe(z, 'raicho', { ...c, how: 'photo', size: 37.4, photoId: 'p2' });
    observe(z, 'raicho', { ...c, how: 'photo', size: 36.2, photoId: 'p3' });
    expect(z.e.raicho.photoId).toBe('p2');
  });
  it('古い保存データ（図鑑なし）・壊れた図鑑でも読める', () => {
    const sv = emptySave();
    expect(sv.zukan).toBeUndefined();
    expect(zukanOf(sv).e).toEqual({});
    expect(normalizeZukan('xx').e).toEqual({});
    expect(normalizeZukan({ e: { a: { n: 'x' }, raicho: { n: 2, first: { when: 'a', where: 'b', season: 'summer', how: 'watch' } } } }).e.raicho.n).toBe(2);
    expect(Object.keys(normalizeZukan({ e: { a: { n: 'x' } } }).e)).toEqual([]);
  });
  it('書き出し・読み込み（backup.ts）で図鑑が残る', () => {
    mem.clear();
    const sv = emptySave();
    const z: ZukanSave = zukanOf(sv);
    observe(z, 'komakusa', { ...c, size: 7 });
    mem.set('alps-save-v1', JSON.stringify(sv));
    const r = readCode(exportCode());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.save.zukan?.e.komakusa.max).toBe(7);
  });
});

describe('花の出し分け', () => {
  it('咲く月・標高・場所に合う種だけ。季節を外れたら咲かない', () => {
    expect(flowerPick('meadow', 2500, 5, 0.3)).toBeNull();
    expect(flowerPick('meadow', 2500, 12, 0.3)).toBeNull();
    expect(flowerPick('meadow', 2500, 8, 0.3)).not.toBeNull();
    // コマクサは砂れきだけ
    for (const hab of ['meadow', 'wet', 'rock', 'haimatsu'] as const) expect(bloomingAt(hab, 2700, 8).some((f) => f.id === 'komakusa'), hab).toBe(false);
    expect(bloomingAt('gravel', 2700, 8).some((f) => f.id === 'komakusa')).toBe(true);
    // コバイケイソウは湿地
    expect(bloomingAt('wet', 2000, 7).some((f) => f.id === 'kobaikeiso')).toBe(true);
    expect(bloomingAt('rock', 2000, 7).some((f) => f.id === 'kobaikeiso')).toBe(false);
    // クロユリは 6〜7 月：8 月には咲かない
    expect(bloomingAt('meadow', 2300, 8).some((f) => f.id === 'kuroyuri')).toBe(false);
    expect(bloomingAt('meadow', 2300, 6).some((f) => f.id === 'kuroyuri')).toBe(true);
    // 標高が外れる
    expect(bloomingAt('meadow', 1200, 7).length).toBe(0);
  });
  it('季節の出発日の月（8 月上旬は夏、10 月・12 月は咲かない）', () => {
    const m = (id: 'spring' | 'summer' | 'autumn' | 'winter') => monthOfDoy(dayOfYear(SEASONS[id].month, SEASONS[id].day));
    expect([m('spring'), m('summer'), m('autumn'), m('winter')]).toEqual([5, 8, 10, 12]);
    expect(bloomingAt('meadow', 2500, m('summer')).length).toBeGreaterThanOrEqual(3);
    expect(bloomingAt('meadow', 2500, m('autumn')).length).toBe(0);
  });
});

describe('ライチョウ', () => {
  it('羽は日付で変わる：冬は白、7〜8 月は夏羽、10 月は秋羽へ', () => {
    for (const d of [20, 100, 217, 276, 330, 360]) { const p = plumageAt(d); expect(p.summer + p.autumn + p.winter).toBeCloseTo(1, 6); }
    expect(plumageAt(20).winter).toBe(1);
    expect(plumageAt(217).summer).toBe(1);
    expect(plumageAt(276).autumn).toBeGreaterThan(0.5);
    expect(plumageAt(124).winter).toBeGreaterThan(0.9);
  });
  it('形は 600〜1,500 枚の三角形のなめらかな一つながりの体で、全長は実寸（約 37 cm）', () => {
    const v = createRaicho('m');
    const n = v.tris();
    expect(n).toBeGreaterThan(600);
    expect(n).toBeLessThanOrEqual(1500);
    v.update({ id: 1, x: 0, y: 0, z: 0, heading: 0, vx: 0, vz: 0, mode: 'walk', size: 36.9, sex: 'm' }, 1 / 30, 0, 200);
    let min = 1e9, max = -1e9, top = 0;
    v.root.updateMatrixWorld(true);
    v.root.traverse((o) => {
      const g = (o as unknown as { geometry?: { getAttribute(n: string): { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number } | undefined } }).geometry;
      const p = g?.getAttribute('position');
      if (!p) return;
      const m = (o as unknown as { matrixWorld: { elements: number[] } }).matrixWorld.elements;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const wz = m[2] * x + m[6] * y + m[10] * z + m[14], wy = m[1] * x + m[5] * y + m[9] * z + m[13];
        if (wz < min) min = wz;
        if (wz > max) max = wz;
        if (wy > top) top = wy;
      }
    });
    expect((max - min) * 100).toBeGreaterThan(33);
    expect((max - min) * 100).toBeLessThan(40);
    expect(top).toBeLessThan(0.3);
  });
  it('出方：標高 2,200 m 以上。曇り・霧で多く、晴れはハイマツ・岩のそば、荒天は少ない。冬は低めまで', () => {
    const s = newGame({ terrain: cloneTerrain(base), quiet: true, weather: 'clear' });
    const S = { HAIMATSU: 2, MEADOW: 1, ROCK: 4, FOREST: 0 };
    expect(raichoRate(s, S.HAIMATSU, 2100)).toBe(0);
    expect(raichoRate(s, S.FOREST, 2500)).toBe(0);
    s.weather.kind = 'clear';
    const clearMeadow = raichoRate(s, S.MEADOW, 2500), clearPine = raichoRate(s, S.HAIMATSU, 2500);
    s.weather.kind = 'fog';
    const fog = raichoRate(s, S.MEADOW, 2500);
    s.weather.kind = 'thunder';
    const storm = raichoRate(s, S.MEADOW, 2500);
    expect(clearPine).toBeGreaterThan(clearMeadow);
    expect(fog).toBeGreaterThan(clearPine);
    expect(storm).toBeLessThan(clearMeadow);
    s.season = SEASONS.winter;
    s.weather.kind = 'cloudy';
    expect(raichoRate(s, S.HAIMATSU, 2000)).toBeGreaterThan(0);
  });
  it('生まれる個体は本物の幅の大きさと体重・オスメス。7〜8 月はメスがヒナを連れる', () => {
    const s = newGame({ terrain: cloneTerrain(base), quiet: true, weather: 'clear' });
    let broods = 0;
    for (let i = 0; i < 80; i++) {
      s.animals.length = 0;
      spawnAnimal(s, 'raicho');
      for (const a of s.animals) {
        expect(a.size!).toBeGreaterThanOrEqual(35);
        expect(a.size!).toBeLessThanOrEqual(37.8);
        expect(a.weight!).toBeGreaterThanOrEqual(425);
        expect(['m', 'f']).toContain(a.sex);
        if (a.brood) { broods++; expect(a.sex).toBe('f'); expect(a.brood).toBeGreaterThanOrEqual(2); expect(a.brood).toBeLessThanOrEqual(4); }
      }
    }
    expect(broods).toBeGreaterThan(20);
  });
  it('写真：画面のまん中・30 m より近い動物だけ', () => {
    const s = newGame({ terrain: cloneTerrain(base), quiet: true, weather: 'clear' });
    spawnAnimal(s, 'raicho');
    const a = s.animals[0];
    a.x = 100; a.z = 100; a.y = 2500;
    const cam = (dx: number, dz: number, ox = 0) => ({ x: 100 + ox, y: 2501, z: 100 - 10, dx, dy: 0, dz, fovY: 55, aspect: 1.5 });
    expect(photoTargets(s, cam(0, 1)).length).toBeGreaterThan(0);
    expect(photoTargets(s, cam(1, 0)).length).toBe(0);
    expect(photoTargets(s, { ...cam(0, 1), z: 100 - 40 }).length).toBe(0);
  });
});

describe('ライチョウの居場所と、まれに出会う鳥・けものの姿', () => {
  /** 燕山荘の近くのハイマツ帯にいる */
  const newRaichoState = () => {
    const s = newGame({ terrain: cloneTerrain(base), quiet: true, weather: 'clear' });
    const h = s.terrain.places.find((q) => q.name === '燕山荘')!;
    s.player.x = h.x + 40; s.player.z = h.z + 60; s.player.y = heightAt(s.terrain, s.player.x, s.player.z);
    return s;
  };

  it('ライチョウはハイマツの株・石の中には出ず、歩いても入らない', () => {
    const s = newRaichoState();
    let n = 0;
    for (let k = 0; k < 12; k++) {
      s.animals.length = 0;
      spawnAnimal(s, 'raicho');
      for (const a of s.animals) { expect(inScrub(s.terrain, a.x, a.z)).toBe(false); n++; }
      // 人は遠くへ。30 秒歩かせる
      const p = { ...s.player };
      s.player.x += 60;
      for (let i = 0; i < 300; i++) { stepAnimals(s, 0.1); for (const a of s.animals) if (!a.air) expect(inScrub(s.terrain, a.x, a.z, -0.05)).toBe(false); }
      Object.assign(s.player, p);
    }
    expect(n).toBeGreaterThan(0);
  });

  it('姿の無いまま図鑑に載る種はない（まれに出会う種は、すべてカメラの前に姿が出て、しばらくして去る）', () => {
    const s = newRaichoState(), v = createVisitors(), g = (x: number, z: number) => heightAt(s.terrain, x, z);
    const cam = new THREE.PerspectiveCamera(55, 1.5, 0.1, 1000);
    cam.position.set(s.player.x, g(s.player.x, s.player.z) + 2.5, s.player.z);
    cam.lookAt(s.player.x + 8, g(s.player.x + 8, s.player.z), s.player.z);
    cam.updateMatrixWorld();
    const list = SPECIES.filter((q) => q.ambient);
    expect(list.length).toBe(10);
    for (const sp of list) {
      v.show({ id: sp.id, name: sp.name, size: sp.size!.mean, winter: false }, s.terrain, cam, g);
      for (let i = 0; i < 30; i++) v.update(0.1, 0, 0);
      const c = v.current()!;
      expect(c.id).toBe(sp.id);
      const q = new THREE.Vector3(c.x, c.y, c.z);
      expect(q.distanceTo(cam.position)).toBeLessThan(48);
      // 姿の位置は、写真にも写る
      const d = q.clone().sub(cam.position).normalize();
      const got = photoTargets(s, { x: cam.position.x, y: cam.position.y, z: cam.position.z, dx: d.x, dy: d.y, dz: d.z, fovY: 55, aspect: 1.5 }, c);
      expect(got.some((o) => o.sp.id === sp.id)).toBe(true);
      for (let i = 0; i < 150; i++) v.update(0.1, 0, 0);
      expect(v.current()).toBeNull();
    }
  });
});
