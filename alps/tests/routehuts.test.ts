// 2 つのルート（上高地〜槍ヶ岳・大倉〜塔ノ岳）の小屋と道ばたの物：置いた場所、平らな広場、通れること、道標の字、堀山の家の注意書き
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { NO_INPUT, newGame, step } from '../src/sim/game.ts';
import { evidenceNear } from '../src/sim/evidence.ts';
import { guideposts } from '../src/sim/guideposts.ts';
import { HORIYAMA_NOTE } from '../src/sim/practice.ts';
import { NUMBERS, ROUTE_YARDS, besideXZ, bitSolid, type RouteBit } from '../src/sim/routebits.ts';
import { ROUTE_BLDS, ROUTE_HUTS, SEAT_GAP, SOLID_GAP, bldXZ, frontSide, routeSolids, seatKey } from '../src/sim/routehuts.ts';
import { buildTerrain, cloneTerrain, heightAt, insideHut, nearestTrail, placeByName, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { waySink } from '../src/sim/ways.ts';
import { checkSpots } from '../src/ui/check.ts';

const load = (id: string): Terrain => { const D = new URL(`../public/data/${id}/`, import.meta.url); return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); };
const T: Record<string, Terrain> = { alps: load('alps'), tanzawa: load('tanzawa'), tanigawa: load('tanigawa') };
const things = (r: string) => T[r].marks!.things as RouteBit[];
const kinds = (r: string) => { const n: Record<string, number> = {}; for (const q of things(r)) n[q.kind] = (n[q.kind] ?? 0) + 1; return n; };

describe('2 つのルートの小屋', () => {
  it('大倉尾根の 4 つの小屋は、地図の外形と同じ場所・大きさ・向きに建ち、床の高さが表のとおり', () => {
    for (const [n, h] of Object.entries(ROUTE_HUTS)) {
      const b = T[h.region].huts.find((q) => q.name === n && !q.annex)!;
      expect(b, n).toBeTruthy();
      expect(Math.hypot(b.x - h.x, b.z - h.z), n).toBeLessThan(0.3);
      expect([Math.abs(b.hw - h.hw) < 0.1, Math.abs(b.hd - h.hd) < 0.1, Math.abs(Math.sin(b.rot - h.rot)) < 0.01, Math.abs(b.floor - h.floor) < 0.05], n).toEqual([true, true, true, true]);
    }
  });
  it('小屋の前の広場は平ら（傾き 25 cm まで）で、床より低い', () => {
    for (const [n, h] of Object.entries(ROUTE_HUTS)) for (const q of h.yards) {
      const cs = Math.cos(h.rot), sn = Math.sin(h.rot), Y: number[] = [];
      for (const a of [-0.8, 0, 0.8]) for (const c of [-0.8, 0, 0.8]) { const u = q.u + a * q.hw, v = q.v + c * q.hd; Y.push(heightAt(T[h.region], h.x + u * cs + v * sn, h.z - u * sn + v * cs)); }
      expect(Math.max(...Y) - Math.min(...Y), n).toBeLessThan(0.25);
      expect(Math.max(...Y), n).toBeLessThan(h.floor + 0.05);
    }
  });
  it('専用の形の建物（ババ平・明神館・観音茶屋・丹沢ベース）が 1 つずつ建ち、登山道をふさがない', () => {
    for (const b of ROUTE_BLDS) {
      const t = T[b.region], q = t.blds.filter((o) => o.own === b.own), at = bldXZ(b, t.meta);
      expect(q.length, b.own).toBe(1);
      expect(Math.hypot(q[0].x - at.x, q[0].z - at.z), b.own).toBeLessThan(0.1);
      for (const tr of t.trails) for (const p of tr.pts) if (Math.abs(p.x - at.x) < 40 && Math.abs(p.z - at.z) < 40) expect(insideHut(q[0], p.x, p.z, 0.5), `${b.own} ${tr.id} ${p.s.toFixed(0)}`).toBe(false);
      const [fu, fv] = frontSide(q[0].rot, b.front);
      expect(Math.abs(fu) + Math.abs(fv), b.own).toBe(1);
    }
  });
  it('机・ベンチ・デッキの手すりは描いた所と同じ場所で通れず、登山道からは離れている', () => {
    const n: Record<string, number> = {};
    for (const t of [T.alps, T.tanzawa, T.tanigawa]) for (const hb of [...t.huts, ...t.blds.filter((b) => b.own)]) for (const q of routeSolids(hb)) {
      const k = seatKey(hb);
      n[k] = (n[k] ?? 0) + 1;
      expect(trailDistAt(t, q.x, q.z), k).toBeGreaterThan(q.kind ? SEAT_GAP : SOLID_GAP);
      expect(t.blds.some((b) => b.label === 'statue' && insideHut(b, q.x, q.z)), k).toBe(true);
      // 大天井ヒュッテの長いすだけは、柱で受けた玄関の中（描いた壁の外）
      expect(insideHut(hb, q.x, q.z), k).toBe(k === '大天井ヒュッテ:front' && q.kind === 'bench');
      for (const tr of t.trails) for (const p of tr.pts) if (Math.abs(p.x - q.x) < 12 && Math.abs(p.z - q.z) < 12) {
        const dx = p.x - q.x, dz = p.z - q.z, cs = Math.cos(q.yaw), sn = Math.sin(q.yaw);
        expect(Math.abs(dx * cs - dz * sn) > q.hw + 0.45 || Math.abs(dx * sn + dz * cs) > q.hd + 0.45, `${k} ${tr.id} ${p.s.toFixed(0)}`).toBe(true);
      }
    }
    expect(n).toEqual({ '合戦小屋:main': 4, nakabusa: 2, '槍沢ロッヂ:main': 5, '徳澤園:honkan': 2, myojinkan: 4, 見晴茶屋: 5, 駒止茶屋: 2, 堀山の家: 8, 花立山荘: 4, kannon: 2, kannonwc: 5, tanbase: 2, shinhotaka: 4, 谷川岳肩ノ小屋: 2, 鍋割山荘: 2, sonannex: 4,
      '殺生小屋:main': 22, 'ヒュッテ大槍:west': 2, 'ヒュッテ西岳:main': 4, '大天荘:main': 6, '大天井ヒュッテ:front': 5, '岳沢小屋:main': 13, '大滝山荘:main': 3 });
  });
  it('堀山の家に着くと、火災の前の姿だと知らせる。2 回目は出ない', () => {
    const s = newGame({ terrain: cloneTerrain(T.tanzawa), stops: ['見晴茶屋', '花立山荘'], season: 'summer', weather: 'clear', startHour: 9, seed: 3, hazard: 0 }), h = placeByName(T.tanzawa, '堀山の家')!;
    expect(h.hut?.arrive).toBe(HORIYAMA_NOTE);
    const run = () => { let n = 0; for (let i = 0; i < 40; i++) { s.events.length = 0; step(s, NO_INPUT, 0.05); n += s.events.filter((e) => e.type === 'log' && e.entry.text === HORIYAMA_NOTE).length; } return n; };
    expect(run()).toBe(0);
    Object.assign(s.player, { x: h.x, z: h.z });
    expect(run()).toBe(1);
    expect(run()).toBe(0);
  });
});

describe('2 つのルートの道ばたの物', () => {
  // 丹沢山の稜線（z < 4080）と一ノ倉沢への道は、tanzawasan.test.ts・ichinokura.test.ts で数える
  const old = (r: string) => { const o: Record<string, number> = {}; for (const q of things(r)) if (r === 'tanzawa' ? q.z >= 4080 : q.kind === 'pylon' || !(q.x > 5050 && q.z < 5760)) o[q.kind] = (o[q.kind] ?? 0) + 1; return o; };
  it('種類と数：番号標識は 0〜45 番の 46 本、ほかは写真で見た数', () => {
    expect(old('tanzawa')).toEqual({ num: 46, low: 7, pillar: 2, guide: 1, fence: 1, tap: 1, gate: 1, net: 26, logrow: 27, trisign: 1, statue: 1, depot: 1, falls: 1, stake: 1, treetag: 1, board: 7 });
    const { paint, cable, ...rest } = kinds('alps');
    // mark から logrow までは合戦尾根と燕岳（板は 4 枚、丸太は 8 本）。残りの板 10 枚と stick・seat・desk は、横尾〜涸沢〜北穂高岳。
    // relief・log 2 本・板 2 枚・logrow 12 本は、表銀座と東鎌尾根。disc（番号札）から後ろと板 5 枚・stick 1 本は、岳沢と穂高の稜線。spring から後ろと log 4 本・wall 3 つ・mark・postbox・板 4 枚・stick 1 本・seat 1 台は、常念山脈。low・guide と letters 2 つ・log 4 本・wall 1 つ・spring 1 つ・stick 2 本・板 5 枚は、双六と西穂
    expect(rest).toEqual({ gabion: 10, relief: 1, log: 12, wall: 5, low: 2, guide: 1, plank: 1, mark: 2, postbox: 2, board: 31, nobori: 1, sankaku: 1, logrow: 20, stick: 6, seat: 3, desk: 1, disc: 10, letters: 5, blades: 8, brace: 1, pegs: 3, ring: 1, spring: 2, stump: 1, dial: 1, cairn: 5 });
    expect(old('tanigawa')).toEqual({ cairn: 1, drum: 3, stick: 4, natural: 1, pylon: 1, board: 7 });
    expect(cable).toBe(32);
    expect(paint).toBeGreaterThan(40);
    expect(things('tanzawa').filter((q) => q.kind === 'num').map((q) => Number(q.text))).toEqual(NUMBERS.map((n) => n[0]));
  });
  it('道から見える近さにあり、道の真ん中・建物・橋の中には立っていない。電話番号と団体名は書かない', () => {
    for (const r of ['alps', 'tanzawa', 'tanigawa']) for (const q of things(r)) {
      // 頭の上のケーブルと、テント場の土留めは道から離れている
      if (q.kind === 'cable' || q.kind === 'logrow') continue;
      const t = T[r], d = trailDistAt(t, q.x, q.z), n = `${q.kind} ${q.text ?? ''} ${q.x.toFixed(0)},${q.z.toFixed(0)} ${d.toFixed(2)}`;
      // 谷川岳の肩の広場のケルン、小屋の壁の板とトイレ、丹沢山の鹿柵と頂上の広場の物は、道から離れている
      expect(d, n).toBeLessThan(r === 'tanigawa' ? 25 : r === 'tanzawa' && q.z < 4080 ? 14 : 7);
      // チムニーに打った足場の金具と、馬の背の薄い岩は、手足をかけて登る物なので、道の上にある
      if (q.kind === 'pegs' || q.kind === 'blades') { expect(d, n).toBeLessThan(0.5); expect(bitSolid(q), n).toBeNull(); continue; }
      if (q.kind !== 'plank') expect(d, n).toBeGreaterThan(0.8);
      expect([...t.huts, ...t.blds.filter((b) => b.label !== 'statue')].some((h) => insideHut(h, q.x, q.z)), n).toBe(false);
      // 標高（1462M・2350米・3000m）は数字でよい
      expect((q.text ?? '').replace(/\d+(M|m|米)/g, ''), n).not.toMatch(/\d{3}|電話|警察|消防|TEL/i);
      // 通れない物の角も、道の幅（左右 0.6 m）に出ない
      const k = bitSolid(q);
      if (k) for (const a of [-1, 0, 1]) for (const c of [-1, 1]) {
        const cs = Math.cos(q.yaw), sn = Math.sin(q.yaw), x = q.x + a * k[0] * cs + c * k[1] * sn, z = q.z - a * k[0] * sn + c * k[1] * cs;
        expect(trailDistAt(t, x, z), n).toBeGreaterThan(0.6);
      }
    }
  });
  it('ベンチの広場は平らで、道とつながる', () => {
    // 燕山荘のテント場だけは、北へゆるく下る
    for (const y of ROUTE_YARDS.filter((q) => !q.g)) {
      const t = T[y.region], Y = [-0.7, 0, 0.7].flatMap((a) => [-0.7, 0, 0.7].map((c) => { const p = besideXZ(t.meta, y.at, y.off + a * y.hw, y.on + c * y.hd); return heightAt(t, p.x, p.z); }));
      const p = besideXZ(t.meta, y.at, 0), road = heightAt(t, p.x, p.z);
      expect(Math.max(...Y) - Math.min(...Y), y.region).toBeLessThan(0.3);
      expect(Math.abs(Y[4] - road), y.region).toBeLessThan(0.8);
    }
  });
  it('大倉尾根の道標は、現地の写真と同じ行き先と距離', () => {
    const G = guideposts(T.tanzawa), arms = (lat: number, lon: number) => { const p = besideXZ(T.tanzawa.meta, [lat, lon, 0], 0), g = G.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 30); return g.flatMap((q) => q.arms.map((a) => `${a.name} ${a.km.toFixed(1)}`)); };
    expect(arms(35.418070, 139.162257)).toContain('塔ノ岳 4.7');
    expect(arms(35.423386, 139.165253)).toEqual(expect.arrayContaining(['塔ノ岳 4.0', '大倉バス停 3.0']));
    expect(arms(35.449831, 139.160924)).toEqual(expect.arrayContaining(['塔ノ岳 0.6', '鍋割山 2.2']));
  });
  it('槍沢の道標には、黄色い帯の印と場所の名前の板が付く', () => {
    const G = guideposts(T.alps).filter((g) => g.yari);
    expect(G.map((g) => g.tag).filter(Boolean)).toEqual(expect.arrayContaining(['槍見河原', '一ノ俣', '二ノ俣', '大曲り', '槍沢ロッヂ']));
    for (const g of G) expect(trailDistAt(T.alps, g.x, g.z), g.tag).toBeGreaterThan(0.7);
  });
  it('えぐれた土の道は、両わきより 40 cm より深くへこむ（形だけ。判定の地形は変えない）', () => {
    const w = T.tanzawa.ways.find((q) => q.name === 'えぐれた土の道')!;
    expect(waySink(w, (w.s0 + w.s1) / 2)).toBeGreaterThan(0.4);
    expect([waySink(w, w.s0), waySink(w, w.s1)]).toEqual([0, 0]);
  });
  it('護岸は川の側（登りの左）に、道に沿って並ぶ', () => {
    for (const q of things('alps').filter((b) => b.kind === 'gabion')) { const h = nearestTrail(T.alps, q.x, q.z); expect(Math.hypot(h.pt.x - q.x, h.pt.z - q.z)).toBeLessThan(3.5); }
  });
  it('確認モードの一覧から見られ、根拠の表に載る', () => {
    const N = { alps: checkSpots(T.alps).map((s) => s.name), tanzawa: checkSpots(T.tanzawa).map((s) => s.name) };
    for (const n of ['槍沢ロッヂ：庭から', 'ババ平：石の小屋', '明神館', '徳澤園：本館', '横尾避難小屋', '石を詰めた護岸', '一ノ俣の手前の石段', '赤沢の押し出しのガレ場', '大曲りの道標']) expect(N.alps, n).toContain(n);
    for (const n of ['花立山荘：正面', '見晴茶屋：デッキの側', '駒止茶屋：正面', '堀山の家：正面', '観音茶屋', '丹沢ベースの小屋', '番号標識（37 番）', '登山口の門柱と案内板', 'えぐれた土の道']) expect(N.tanzawa, n).toContain(n);
    const h = placeByName(T.tanzawa, '堀山の家')!;
    expect(evidenceNear(T.tanzawa, h.x, h.z).some((e) => /火災で焼失/.test(e.text))).toBe(true);
  });
});
