import { describe, expect, it, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { berryAmt, chinguAfter, deerHour, inBloom, musasabiRate, wildAmt } from '../src/sim/bloom.ts';
import { setSky } from '../src/sim/cover.ts';
import { decodeCore } from '../src/sim/data.ts';
import { newGame, setHour } from '../src/sim/game.ts';
import { recommendPacking } from '../src/sim/gear.ts';
import { stepAnimals } from '../src/sim/party.ts';
import { dayOfYear as D } from '../src/sim/season.ts';
import { goneOn } from '../src/sim/snowdate.ts';
import { buildTerrain, fromLonLat, goneDay, heightAt, type Terrain } from '../src/sim/terrain.ts';
import { emptyZukan, FLOWERS, flowerAt, photograph, speciesById } from '../src/sim/zukan.ts';
import { shimoSpot, SHIMO_AT } from '../src/sim/frost.ts';
import { swarmsNear } from '../src/render/insects.ts';

const T = new Map<string, Terrain>();
const terr = (id: string): Terrain => {
  let t = T.get(id);
  if (!t) { const U = new URL(`../public/data/${id}/`, import.meta.url); T.set(id, t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', U), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', U)))), 'summer')); }
  return t;
};
beforeAll(() => { for (const r of ['alps', 'takao', 'tanzawa', 'tanigawa', 'fuji']) terr(r); }, 120000);
/** その場所のまわり 120 m で、その日に咲いている種 */
const around = (region: string, lat: number, lon: number, doy: number, R = 120) => {
  const t = terr(region), [x, z] = fromLonLat(t, lon, lat), out = new Set<string>();
  for (let j = -R; j <= R; j += 6) for (let i = -R; i <= R; i += 6) for (const r of [0.004, 0.02, 0.05, 0.1, 0.2, 0.35, 0.6]) { const f = flowerAt(t, x + i, z + j, heightAt(t, x + i, z + j), doy, r); if (f) out.add(f.id); }
  return out;
};

describe('花の時期と場所', () => {
  it('上高地：5/15 の明神にニリンソウ、7/15 には無い。6 月に田代湿原のレンゲツツジ、8 月にトリカブト', () => {
    expect(around('alps', 36.2527, 137.6680, D(5, 15)).has('nirinsou')).toBe(true);
    expect(around('alps', 36.2527, 137.6680, D(7, 15)).has('nirinsou')).toBe(false);
    expect(around('alps', 36.2380, 137.6190, D(6, 20)).has('rengetsutsuji')).toBe(true);
    expect(around('alps', 36.2527, 137.6680, D(6, 20)).has('rengetsutsuji')).toBe(false);
    expect(around('alps', 36.2527, 137.6680, D(8, 20)).has('yachitorikabuto')).toBe(true);
  });
  it('高尾・丹沢・谷川岳・富士山に、それぞれの花が咲く', () => {
    expect(around('takao', 35.6262, 139.2280, D(4, 10)).has('yamazakura')).toBe(true);
    expect(around('takao', 35.6262, 139.2280, D(4, 10)).has('sumire')).toBe(true);
    expect(around('takao', 35.6262, 139.2280, D(8, 10)).size).toBe(0);
    const tz = new Set<string>(); for (const p of terr('tanzawa').places.filter((q) => q.y > 1050 && q.y < 1500)) for (const f of around('tanzawa', terr('tanzawa').meta.latN - p.z / terr('tanzawa').meta.mLat, terr('tanzawa').meta.lonW + p.x / terr('tanzawa').meta.mLon, D(5, 15))) tz.add(f);
    expect(tz.has('mitsubatsutsuji') && tz.has('shiroyashio')).toBe(true);
    const at = (r: string, name: string, d: number) => { const t = terr(r), p = t.places.find((q) => q.name.includes(name))!; return around(r, t.meta.latN - p.z / t.meta.mLat, t.meta.lonW + p.x / t.meta.mLon, d); };
    expect(at('tanigawa', 'トマの耳', D(7, 5)).has('usuyukisou')).toBe(true);
    expect(at('fuji', '五合目', D(7, 20)).has('shakunage')).toBe(true);
  });
  it('どの場所の花も、その月の中に咲く日がおさまる', () => {
    for (const f of FLOWERS) if (f.bloom) { const [a, b] = f.bloom.days; expect(Math.abs(a[0] - f.months[0]), f.id).toBeLessThanOrEqual(1); expect(Math.abs(b[0] - f.months[1]), f.id).toBeLessThanOrEqual(1); expect(wildAmt(f.bloom, D(...a) - 1)).toBe(0); }
  });
  it('高山の花は、雪が消えて 10 日目から。遅くまで雪のあった草地では遅れて咲く', () => {
    const ch = speciesById('chinguruma')!;
    expect(inBloom(ch, D(7, 20), D(7, 25))).toBe(false);
    expect(inBloom(ch, D(7, 20), D(8, 5))).toBe(true);
    expect(inBloom(ch, D(7, 20), D(9, 5))).toBe(false);
    expect(goneOn('alps', 6, 2500)).toBeGreaterThan(goneOn('alps', 2, 2500));
    const t = terr('alps'), p = t.places.find((q) => q.name.includes('涸沢ヒュッテ'))!;
    expect(goneDay(t, p.x, p.z)).toBeGreaterThan(D(5, 20));
  });
  it('チングルマは、花のあと綿毛、9 月中旬から赤い葉。ナナカマドの実は 9 月中旬〜11 月', () => {
    const t = terr('alps'), ch = speciesById('chinguruma')!, g = D(5, 25);
    expect(chinguAfter(t, ch, 'meadow', 2500, g, D(8, 20), 0.1)).toBe('fluff');
    expect(chinguAfter(t, ch, 'meadow', 2500, g, D(9, 25), 0.1)).toBe('red');
    expect(chinguAfter(t, ch, 'meadow', 2500, g, D(6, 20), 0.1)).toBeNull();
    expect([D(8, 20), D(10, 5), D(12, 20)].map((d) => Math.round(berryAmt(d)))).toEqual([0, 1, 0]);
  });
});

describe('動物と虫の時刻', () => {
  const game = (region: string, date: string, hour: number) => {
    const se = date.slice(5, 7) === '01' ? 'winter' as const : 'summer' as const, r = recommendPacking(se, 'day', 0);
    const s = newGame({ terrain: terr(region), season: se, date, play: 'nofatigue', fitness: 'normal', packing: r.packing, pack: r.pack, partySize: 1, stops: [region === 'takao' ? '高尾山' : '塔ノ岳'], startHour: hour, weather: 'clear', hazard: 0, quiet: true });
    setHour(s, hour); return s;
  };
  it('シカは朝夕に多く昼は少ない。ムササビは薬王院で、日が沈んで 30 分後から', () => {
    expect([6, 12, 17, 22].map(deerHour)).toEqual([2, 0.5, 2, 1]);
    const t = terr('takao'), [x, z] = fromLonLat(t, 139.2502, 35.6262);
    expect(musasabiRate(t, x, z, 17, 16.6)).toBe(0); expect(musasabiRate(t, x, z, 17.3, 16.6)).toBeGreaterThan(0); expect(musasabiRate(t, x + 600, z, 17.3, 16.6)).toBe(0);
  });
  it('冬の丹沢にもイノシシは出るが、クマは出ない', () => {
    const s = game('tanzawa', '2026-01-10', 10), kinds = new Set<string>(); s.hazardLevel = 1;
    for (let i = 0; i < 4000 && !kinds.has('inoshishi'); i++) { s.animals.length = 0; stepAnimals(s, 60); for (const a of s.animals) kinds.add(a.kind); }
    expect(kinds.has('inoshishi')).toBe(true); expect(kinds.has('bear')).toBe(false);
  });
  it('虫：稜線のアキアカネは 1 か所 3〜6 匹。森の中にはいない', () => {
    const t = terr('alps'), p = t.places.find((q) => q.name === '燕山荘')!, k = t.places.find((q) => q.name === '横尾山荘')!, on = { tonbo: true, cho: false };
    let n = 0;
    for (let i = -6; i <= 6; i++) for (const w of swarmsNear(t, p.x, p.z + i * 40, D(9, 5), on)) { n++; expect(w.n).toBeGreaterThanOrEqual(3); expect(w.n).toBeLessThanOrEqual(6); }
    expect(n).toBeGreaterThan(0);
    expect(swarmsNear(t, k.x, k.z, D(9, 5), on).length).toBe(0);
  });
  it('シモバシラの氷の花は、冷えこんだ朝に近くで写真を撮ると図鑑に載る', () => {
    const s = game('takao', '2026-01-10', 7.2), q = shimoSpot(s.terrain, ...SHIMO_AT[1])!, z = emptyZukan();
    const cam = { x: q.x, y: heightAt(s.terrain, q.x, q.z) + 1.5, z: q.z, dx: 0, dy: -0.3, dz: 1, fovY: 50 } as Parameters<typeof photograph>[2];
    s.player.x = q.x; s.player.z = q.z; s.player.y = cam.y; setSky(s, 'frost', 500);
    expect(photograph(s, z, cam, 'p').some((n) => n.id === 'shimoice')).toBe(true);
    const n = game('takao', '2026-07-10', 7.2); expect(photograph(n, z, cam, 'p').some((o) => o.id === 'shimoice')).toBe(false);
  });
});
