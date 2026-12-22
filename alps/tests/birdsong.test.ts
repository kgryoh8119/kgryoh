// 鳴き声で鳥を見つける（指示書 13-8）
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame } from '../src/sim/game.ts';
import { choicesFor, pickSinger, singers, SONGS, songHour, songLength } from '../src/sim/birdsong.ts';
import { emptyZukan, normalizeZukan, observe, speciesById, SPECIES } from '../src/sim/zukan.ts';
import { mulberry32 } from '../src/sim/rng.ts';

let t: Terrain;
const D = new URL('../public/data/alps/', import.meta.url);
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); });

describe('鳥の声', () => {
  it('声のある種はすべて図鑑にいて、鳴く月と標高は図鑑の範囲におさまり、節は種ごとに違う', () => {
    for (const [id, q] of Object.entries(SONGS)) {
      const sp = speciesById(id)!;
      expect(sp?.cat, id).toBe('bird');
      expect(q.months[0] >= sp.months[0] && q.months[1] <= sp.months[1], id).toBe(true);
      expect(q.alt[0] >= sp.alt[0] - 100 && q.alt[1] <= sp.alt[1] + 100, id).toBe(true);
      expect(songLength(id)).toBeLessThan(5);
      for (const n of q.notes) { expect(n.f).toBeGreaterThan(400); expect(n.f).toBeLessThan(9000); expect(n.g).toBeLessThan(0.15); }
    }
    expect(new Set(Object.values(SONGS).map((q) => JSON.stringify(q.notes))).size).toBe(Object.keys(SONGS).length);
    for (const sp of SPECIES.filter((q) => q.voice)) expect(SONGS[sp.id], sp.id).toBeTruthy();
  });
  it('季節・標高・時刻で鳴く種が変わる。冬と夜は鳴かない', () => {
    expect(singers(6, 1600)).toEqual(expect.arrayContaining(['komadori', 'uguisu', 'ooruri', 'kakkou']));
    expect(singers(6, 2600)).not.toContain('komadori');
    expect(singers(6, 600)).not.toContain('meboso');
    expect(singers(1, 1500)).toEqual([]);
    expect(songHour(6)).toBeGreaterThan(songHour(14)); expect(songHour(23)).toBe(0);
  });
  it('答えは 4 つで、正しい鳥が 1 つ入り、同じころ鳴く鳥がまぎれる', () => {
    for (let i = 0; i < 40; i++) {
      const c = choicesFor('komadori', 6, 1600, mulberry32(i));
      expect(c.length).toBe(4); expect(new Set(c).size).toBe(4); expect(c).toContain('komadori');
      expect(c.every((q) => singers(6, 1600).includes(q))).toBe(true);
    }
  });
  it('朝の森では鳴き、雨・真夜中では鳴かない。当てると「声」で図鑑に載り、保存しても残る', () => {
    const s = newGame({ terrain: t, season: 'summer', stops: ['中房温泉（燕岳登山口）', '合戦小屋'], startHour: 6, weather: 'clear', quiet: true });
    const r = mulberry32(5), got = Array.from({ length: 60 }, () => pickSinger(s, r, () => false));
    const q = got.find(Boolean)!;
    expect(got.filter(Boolean).length).toBeGreaterThan(40);
    const d = Math.hypot(q.x - s.player.x, q.z - s.player.z);
    expect(d).toBeGreaterThan(10); expect(d).toBeLessThan(40);
    s.weather.now.rain = 1;
    expect(pickSinger(s, r, () => false)).toBeNull();
    s.weather.now.rain = 0; s.clock = 0; s.light = 0;
    expect(pickSinger(s, r, () => false)).toBeNull();
    const z = emptyZukan();
    expect(observe(z, q.id, { when: '8月5日', where: '登山道', season: 'summer', how: 'listen' }).first).toBe(true);
    expect(normalizeZukan(JSON.parse(JSON.stringify(z))).e[q.id].first.how).toBe('listen');
  });
});
