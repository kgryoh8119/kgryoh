// 小屋・登山口・ヘリポート・テント場の置き方の点検（指示書 18-9・18-10・19-1）。
// 画面の確認で見つかった「水面の上に建つ」「斜面に傾いて埋まる」「ヘリポートの円にテント」「登山口が実物から何 km もずれる」を、
// 地形を組み立てたあとの数字で確かめる。直したものが元に戻らないようにするためのテスト
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, heightAt, hutGroundMax, hutParts, hutWaterFrac, insideHut, placeByName, trailDistAt, waterNear, type Terrain } from '../src/sim/terrain.ts';
import { tentSpots } from '../src/sim/tents.ts';
import { COURSES, regionOfCourse } from '../src/sim/mountains.ts';
import { hutInfo } from '../src/sim/huts.ts';
import { HELIPADS } from '../src/sim/hutsites.ts';
import { HUT_GSI } from '../src/sim/hutgsi.ts';
import { HUT_TRAIL_GAP, WALL_MAX } from '../src/sim/hutplace.ts';
import { deckEdges, fenceHit, fenceSlide, stiltDecks, yardFences } from '../src/sim/yardfence.ts';
import { TREE_SP, treeAt, treesNear } from '../src/sim/trees.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => {
  const core = decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
  t = buildTerrain(core, 'summer');
});

const xz = (lat: number, lon: number) => [(lon - t.meta.lonW) * t.meta.mLon, (t.meta.latN - lat) * t.meta.mLat] as const;
const label = (hb: { name: string; annex?: number }) => hb.name + (hb.annex ? `（別棟 ${hb.annex}）` : '');

/**
 * 実物の登山口。三股・新穂高はヤマケイオンラインの登山口情報、ほかは OpenStreetMap（登山口・バス停・駅の点）と、
 * 地理院の登山道の線で確かめた位置。ゲームの点がここから 100 m 以内にあること
 */
const HEADS: { name: string; lat: number; lon: number }[] = [
  { name: '三股登山口', lat: 36.30359, lon: 137.75846 },
  { name: '新穂高温泉', lat: 36.28477, lon: 137.57465 },
  { name: '上高地バスターミナル', lat: 36.24621, lon: 137.63528 },
  { name: '中房温泉（燕岳登山口）', lat: 36.39277, lon: 137.74714 },
  { name: '一ノ沢登山口', lat: 36.33266, lon: 137.77666 },
  { name: '大正池バス停', lat: 36.22839, lon: 137.61969 },
  { name: '西穂高口駅（新穂高ロープウェイ）', lat: 36.26805, lon: 137.60174 },
];

describe('小屋の置き方', () => {
  it('どの小屋も、池や川の水面の上に建っていない', () => {
    // 画面で水の色がかかる所（15 m 格子の頂点が水面）も含めて見る
    const bad = t.huts.filter((hb) => hutWaterFrac(t, hb, 0) > 0).map((hb) => `${label(hb)} ${Math.round(hutWaterFrac(t, hb, 0) * 100)}%`);
    expect(bad).toEqual([]);
  });

  it('どの小屋も、床が斜面に 0.3 m 以上埋まっていない（建物は水平で、低い側は石垣で受ける）', () => {
    const bad: string[] = [];
    for (const hb of t.huts) {
      const parts = hutParts(hb);
      const main = hutGroundMax(t, hb, -hb.hw, hb.hw, parts.main[0], parts.main[1]);
      if (main > hb.floor + 0.3) bad.push(`${label(hb)} 本館 ${(main - hb.floor).toFixed(1)} m`);
      if (parts.wing && !hb.annex && hb.floorB !== undefined) {
        const wing = hutGroundMax(t, hb, -hb.hw * 0.86, hb.hw * 0.86, parts.wing[0], parts.wing[1]);
        if (wing > hb.floorB + 0.3) bad.push(`${label(hb)} 別棟の部分 ${(wing - hb.floorB).toFixed(1)} m`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('実物の外形から置いた棟：下の階も地面に埋まらず、いちばん下の床と地面のあいだは石垣の届く高さ', () => {
    const bad: string[] = [];
    let n = 0;
    for (const hb of t.huts) {
      if (!hb.block) continue;
      n++;
      const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot), { lower } = hb.block;
      for (let i = 0; i <= 12; i++) for (let j = 0; j <= 20; j++) {
        const u = (i / 6 - 1) * hb.hw, v = (j / 10 - 1) * hb.hd, y = heightAt(t, hb.x + u * cs + v * sn, hb.z - u * sn + v * cs);
        const l = lower.filter((q) => u >= q.u0 && u <= q.u1 && v >= q.v0 && v <= q.v1).at(-1);
        const floor = l?.y ?? hb.floor;
        if (y > floor + 0.3) bad.push(`${label(hb)} 埋まり ${(y - floor).toFixed(1)} m`);
        if ((lower.at(-1)?.y ?? hb.floor) - y > WALL_MAX + 0.6) bad.push(`${label(hb)} 石垣 ${(floor - y).toFixed(1)} m`);
      }
    }
    expect(n).toBeGreaterThan(100);
    expect([...new Set(bad)]).toEqual([]);
  });

  it('描いた形：どの棟も、壁と土台の下に地面とのすき間がない', async () => {
    const { blockGeometry } = await import('../src/render/hutblock.ts');
    const bad: string[] = [];
    for (const hb of t.huts) {
      if (!hb.block) continue;
      const { geo } = blockGeometry(hb, hb.block, t), P = geo.getAttribute('position');
      const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot);
      // 外形の角と辺の中ほどで、近くの頂点のいちばん低い高さが地面より下にある
      const lowest = (u0: number, v0: number) => { let y = Infinity; for (let k = 0; k < P.count; k++) if (Math.abs(P.getX(k) - u0) < 0.9 && Math.abs(P.getZ(k) - v0) < 0.9) y = Math.min(y, P.getY(k)); return y; };
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const u = a * hb.hw, v = b * hb.hd, g = heightAt(t, hb.x + u * cs + v * sn, hb.z - u * sn + v * cs);
        // L 字の棟の、建物のない角は見ない
        if (!insideHut(hb, hb.x + (u * cs + v * sn) * 0.98, hb.z + (-u * sn + v * cs) * 0.98)) continue;
        if (lowest(u, v) > g - 0.05) bad.push(`${label(hb)} ${(lowest(u, v) - g).toFixed(1)} m`);
      }
      geo.dispose();
    }
    expect(bad).toEqual([]);
  });

  it('棟は登山道をふさがない（壁と道のあいだが空いている）', () => {
    const bad: string[] = [];
    for (const hb of t.huts) {
      if (!hb.block) continue;
      for (const tr of t.trails) for (const p of tr.pts) if (insideHut(hb, p.x, p.z, HUT_TRAIL_GAP - 0.6)) { bad.push(`${label(hb)} ${tr.id}`); break; }
    }
    expect(bad).toEqual([]);
  });

  it('北穂高小屋と涸沢小屋は、低い側へ階が下がる段状の建物', () => {
    for (const name of ['北穂高小屋', '涸沢小屋']) {
      const hs = t.huts.filter((h) => h.name === name && h.block), floors = hs.flatMap((h) => [h.floor, ...h.block!.lower.map((l) => l.y)]);
      expect(hs.some((h) => h.block!.lower.length > 0), name).toBe(true);
      expect(Math.max(...floors) - Math.min(...floors), name).toBeGreaterThan(5);
    }
  });

  it('本館は国土地理院の建物の外形から 12 m 以内にある', () => {
    const bad: string[] = [];
    let n = 0;
    for (const [name, blocks] of Object.entries(HUT_GSI)) {
      const mains = t.huts.filter((h) => h.name === name && !h.annex && h.block);
      if (!mains.length) continue;
      n++;
      const d = Math.min(...mains.flatMap((hb) => blocks.map(([la, lo]) => { const [x, z] = xz(la, lo); return Math.hypot(x - hb.x, z - hb.z); })));
      if (d > 12) bad.push(`${name} ${d.toFixed(0)} m`);
    }
    expect(n).toBeGreaterThan(20);
    expect(bad).toEqual([]);
  });

  it('小屋の建物に木がかかっていない（ワサビ平小屋・徳沢ロッヂが木に隠れていた）', () => {
    const bad: string[] = [];
    for (const hb of t.huts) {
      for (const tr of treesNear(t, hb.x, hb.z, hb.hd + hb.hw)) if (insideHut(hb, tr.x, tr.z, 0.5)) { bad.push(label(hb)); break; }
    }
    expect(bad).toEqual([]);
  });
});

describe('ヘリポートとテント場', () => {
  it('ヘリポートは根拠のある表の小屋だけ。印が確かめられない所は砂利の整地面にする', () => {
    expect(t.helipads.map((h) => h.hut).sort()).toEqual(Object.keys(HELIPADS).filter((n) => n !== '赤岳鉱泉').sort());
    for (const h of t.helipads) {
      const [x, z] = xz(HELIPADS[h.hut].lat, HELIPADS[h.hut].lon);
      expect(Math.hypot(h.x - x, h.z - z)).toBeLessThan(0.1);
    }
    expect(t.helipads.find((h) => h.hut === '槍ヶ岳山荘')).toMatchObject({ style: 'lines', sure: 'verified' });
  });

  it('ヘリポートは平らで、小屋の建物にかからない', () => {
    for (const h of t.helipads) {
      for (let a = 0; a < 12; a++) {
        const x = h.x + Math.cos(a * 0.5236) * h.r, z = h.z + Math.sin(a * 0.5236) * h.r;
        expect(Math.abs(heightAt(t, x, z) - h.y), h.hut).toBeLessThan(0.3);
        expect(t.huts.filter((hb) => insideHut(hb, x, z, 0)).map(label), h.hut).toEqual([]);
      }
    }
  });

  it('槍ヶ岳山荘：ヘリポートは山荘の前の広場と、穂先の取り付きのあいだ（空中写真の白い印と写真）', () => {
    const huts = t.huts.filter((h) => h.name === '槍ヶ岳山荘');
    const hb = huts.find((h) => !h.annex)!;
    const hp = t.helipads.find((h) => h.hut === '槍ヶ岳山荘')!;
    const site = t.places.find((p) => p.kind === 'tentsite' && p.tentOf === '槍ヶ岳山荘')!;
    const peak = t.places.find((p) => p.name === '槍ヶ岳')!;
    // どの棟よりも穂先に近く、本館と同じくらいの高さ
    const D = (q: { x: number; z: number }) => Math.hypot(q.x - peak.x, q.z - peak.z);
    for (const h of huts) expect(D(hp)).toBeLessThan(D(h) - 10);
    expect(Math.abs(hp.y - heightAt(t, hb.x, hb.z))).toBeLessThan(6);
    // テント場は反対の南側
    expect(site.z).toBeGreaterThan(Math.max(...huts.filter((h) => h.annex === 1 && h.hd * h.hw > 60).map((h) => h.z)));
    expect(Math.hypot(site.x - hp.x, site.z - hp.z)).toBeGreaterThan(100);
    expect(Math.hypot(site.x - hb.x, site.z - hb.z)).toBeLessThan(130);
  });

  it('テントはヘリポートの円とそのまわり、小屋の建物の中、水面の上に張らない', () => {
    const bad: string[] = [];
    let n = 0;
    for (const p of t.places) {
      if (p.kind !== 'tentsite') continue;
      for (const s of tentSpots(t, p, 1)) {
        n++;
        // 西穂山荘だけは、ヘリポートの砂地がそのままテント場（朝までに撤収する）
        const hp = t.helipads.find((h) => !HELIPADS[h.hut].shared && Math.hypot(h.x - s.x, h.z - s.z) < h.clear);
        if (hp) bad.push(`${p.name}：${hp.hut}のヘリポートから ${Math.hypot(hp.x - s.x, hp.z - s.z).toFixed(0)} m`);
        const hb = t.huts.find((h) => insideHut(h, s.x, s.z, 0.5));
        if (hb) bad.push(`${p.name}：${label(hb)}の建物の中`);
        if (waterNear(t, s.x, s.z)) bad.push(`${p.name}：水面の上`);
      }
    }
    expect(n).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });

  it('槍ヶ岳山荘：表の棟がどれも表の位置に立ち、本館が最初にある', () => {
    const hs = t.huts.filter((h) => h.name === '槍ヶ岳山荘' && h.block), defs = hs[0].block!.site.blocks;
    expect(hs.map((h) => h.block!.def)).toEqual(defs);
    expect(defs.filter((d) => !d.bit).length).toBe(24);
    // 棟どうしの位置の差が、表の差と同じ（道や水をよけて動かされていない）
    const [m] = hs;
    for (const h of hs) expect(Math.hypot(h.x - m.x - (h.block!.def.e - defs[0].e), h.z - m.z - (h.block!.def.s - defs[0].s))).toBeLessThan(0.3);
  });

  it('槍ヶ岳山荘の広場の柵：登山道をふさがず、すり抜けられない', () => {
    const f = yardFences(t);
    const [ax, az, bx, bz] = f[0], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
    // 柵の内側の長い机と長いす：石の道の入り口から南の端まで、一列に 13 m 以上（写真で 10 m 以上は確か、両端は推定）
    expect(l).toBeGreaterThan(13);
    const [bx0, bz0, bx1, bz1] = f[1];
    for (let q = 0; q <= 1; q += 0.05) expect(trailDistAt(t, bx0 + (bx1 - bx0) * q, bz0 + (bz1 - bz0) * q)).toBeGreaterThan(0.4);
    // 机の側から来ても通り抜けられず、斜めに当たれば沿って進める
    const ix = (bx0 + bx1) / 2, iz = (bz0 + bz1) / 2;
    expect(fenceHit(t, ix + uz, iz - ux, ix - uz, iz + ux) ?? fenceHit(t, ix - uz, iz + ux, ix + uz, iz - ux)).not.toBeNull();
    const g = fenceSlide(t, ix - uz * 0.35, iz + ux * 0.35, ix - uz * 0.2 + ux * 0.1, iz + ux * 0.2 + uz * 0.1) ?? fenceSlide(t, ix + uz * 0.35, iz - ux * 0.35, ix + uz * 0.2 + ux * 0.1, iz - ux * 0.2 + uz * 0.1);
    expect(g).not.toBeNull();
    for (let q = 0; q <= l; q += 0.5) expect(trailDistAt(t, ax + ux * q, az + uz * q)).toBeGreaterThan(1.2);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    expect(fenceHit(t, mx - uz, mz + ux, mx + uz, mz - ux)).not.toBeNull();
    expect(fenceHit(t, mx + uz, mz - ux, mx - uz, mz + ux)).not.toBeNull();
    expect(fenceHit(t, mx - uz, mz + ux, mx - uz + ux, mz + ux + uz)).toBeNull();
  });

  it('槍ヶ岳山荘の南の端のデッキ：登山道から離れ、手すりをすり抜けられず、床は地面より上', () => {
    const e = deckEdges(t);
    expect(e.length).toBeGreaterThan(10);
    for (const [ax, az, bx, bz] of e) {
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l / 2, nz = (bx - ax) / l / 2;
      expect(trailDistAt(t, mx, mz)).toBeGreaterThan(1.3);
      expect(fenceHit(t, mx - nx, mz - nz, mx + nx, mz + nz)).not.toBeNull();
    }
    for (const d of stiltDecks(t)) expect(d.y).toBeGreaterThan(heightAt(t, d.x, d.z));
  });

  it('槍ヶ岳山荘のテント場にテントが張られる', () => {
    const site = t.places.find((p) => p.kind === 'tentsite' && p.tentOf === '槍ヶ岳山荘')!;
    expect(tentSpots(t, site, 1).length).toBeGreaterThanOrEqual(10);
  });
});

describe('登山口', () => {
  for (const h of HEADS) {
    it(`${h.name}：実物の登山口から 100 m 以内`, () => {
      const p = placeByName(t, h.name)!;
      const [x, z] = xz(h.lat, h.lon);
      expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(100);
    });
  }
  it('コースの出発点と終点は、どれも上の登山口か、練習の山の登山口', () => {
    const names = new Set(HEADS.map((h) => h.name));
    const bad = COURSES.filter((c) => regionOfCourse(c.id) === 'alps').flatMap((c) => [c.stops[0], c.stops[c.stops.length - 1]]).filter((n) => placeByName(t, n)?.kind === 'trailhead' && !names.has(n));
    expect([...new Set(bad)]).toEqual([]);
  });
  it('三股登山口は駐車場の高さ（実物は約 1,330 m）', () => {
    const p = placeByName(t, '三股登山口')!;
    expect(p.y).toBeLessThan(1450);
    expect(p.y).toBeGreaterThan(1250);
  });
});

/** 小屋の公式の書き方（指示書 16-4・18-7：小屋の公式サイトと長野県の山小屋の一覧で、本人の側が確かめた表から） */
const NAMES = ['殺生小屋', '槍沢ロッヂ', '徳澤園', '徳沢ロッヂ', '北穂高小屋', '槍ヶ岳山荘', '涸沢小屋', '涸沢ヒュッテ', '蝶ヶ岳ヒュッテ', 'ヒュッテ西岳', 'ヒュッテ大槍', '南岳小屋', '岳沢小屋', '晴嵐荘', '水晶小屋', '穂高岳山荘',
  '西穂山荘', '三俣山荘', '大天井ヒュッテ', '大天荘', '常念小屋', '横尾山荘', '燕山荘', '雲ノ平山荘', '大滝山荘'];
describe('小屋の名前', () => {
  it('公式の書き方のとおりで、地図の注記の書き方（ロッジ・徳沢園など）が残っていない', () => {
    const have = new Set(t.huts.map((h) => h.name));
    expect(NAMES.filter((n) => !have.has(n))).toEqual([]);
    expect(t.places.filter((p) => /ロッジ|徳沢園|殺生ヒュッテ|穂高小屋$/.test(p.name) && p.name !== '北穂高小屋').map((p) => p.name)).toEqual([]);
  });
  it('同じ名前の小屋が 2 つない・涸沢ヒュッテの定員は公式の 140 人', () => {
    const main = t.huts.filter((h) => !h.annex).map((h) => h.name);
    expect(main.filter((n, i) => main.indexOf(n) !== i)).toEqual([]);
    expect(hutInfo('涸沢ヒュッテ')?.cap).toBe(140);
  });
});

describe('小屋の床の標高', () => {
  // 台帳（OSM の位置での標高）と、公表の標高（huts.json の published）
  const LED = JSON.parse(readFileSync(new URL('../data/sources/north-alps-spots.json', import.meta.url), 'utf8')).huts as { name: string; ele: number }[];
  const PUB = JSON.parse(readFileSync(new URL('../data/sources/huts.json', import.meta.url), 'utf8')).published.m as Record<string, number>;
  const floor = (n: string) => t.huts.find((h) => h.name === n && !h.annex)?.floor;
  it('台帳の標高と ±15 m 以内', () => {
    let n = 0;
    for (const h of LED) { const f = floor(h.name); if (f === undefined) continue; n++; expect(Math.abs(f - h.ele), `${h.name} ${f.toFixed(0)} / ${h.ele}`).toBeLessThan(15); }
    expect(n).toBeGreaterThan(20);
  });
  it('公表の標高と ±15 m 以内', () => {
    for (const [name, y] of Object.entries(PUB)) expect(Math.abs(floor(name)! - y), `${name} ${floor(name)?.toFixed(0)} / ${y}`).toBeLessThan(15.5);
  });
  it('西穂山荘の本館は 3 階建て、黒部五郎小舎と横尾山荘は空中写真の棟', () => {
    expect(t.huts.find((h) => h.name === '西穂山荘' && !h.annex)!.block!.def.fl).toBe(3);
    for (const n of ['黒部五郎小舎', '横尾山荘']) expect(t.huts.filter((h) => h.name === n && h.block).length, n).toBeGreaterThanOrEqual(4);
  });
  it('避難小屋の名前：左俣谷の下は穂高平小屋、横尾山荘のそばは横尾避難小屋', () => {
    for (const [n, lat, lon] of [['穂高平小屋', 36.29115, 137.593002], ['横尾避難小屋', 36.292956, 137.698819]] as const) {
      const p = placeByName(t, n)!, [x, z] = xz(lat, lon);
      expect(Math.hypot(p.x - x, p.z - z), n).toBeLessThan(40);
    }
  });
  it('北穂高岳南稜のテント場は、小屋ではなく南稜の上（小屋から 150 m 以上、標高 3,000〜3,090 m）で、テントが張れる', () => {
    const p = t.places.find((q) => q.kind === 'tentsite' && q.tentOf === '北穂高小屋')!, h = placeByName(t, '北穂高小屋')!;
    expect(Math.hypot(p.x - h.x, p.z - h.z)).toBeGreaterThan(150);
    expect(p.y).toBeGreaterThan(3000);
    expect(p.y).toBeLessThan(3090);
    expect(tentSpots(t, p, 1).length).toBeGreaterThanOrEqual(6);
  });
  it('雲ノ平のテント場は、山荘から離れた歩道の先にある（トイレの小屋つき）', () => {
    const p = placeByName(t, '雲ノ平キャンプ場')!, h = placeByName(t, '雲ノ平山荘')!, d = Math.hypot(p.x - h.x, p.z - h.z);
    expect(p.kind).toBe('tentsite');
    expect(d).toBeGreaterThan(800);
    expect(d).toBeLessThan(1200);
    expect(tentSpots(t, p, 1).length).toBeGreaterThanOrEqual(8);
    expect(t.marks!.boards.some((b) => b.text === 'お手洗い' && Math.hypot(b.x - p.x, b.z - p.z) < 60)).toBe(true);
  });
  it('横尾山荘の建物と広場の上に、木の枝がかからない', () => {
    const hb = t.huts.filter((h) => h.name === '横尾山荘');
    const m = hb.find((h) => !h.annex)!;
    let n = 0;
    for (let gz = Math.floor((m.z - 70) / TREE_SP); gz <= (m.z + 70) / TREE_SP; gz++) for (let gx = Math.floor((m.x - 70) / TREE_SP); gx <= (m.x + 70) / TREE_SP; gx++) {
      const tr = treeAt(t, gx, gz);
      if (!tr) continue;
      n++;
      for (const h of hb) expect(insideHut(h, tr.x, tr.z, tr.canopyR), `${tr.x},${tr.z}`).toBe(false);
      for (const d of m.block!.decks) {
        const dx = tr.x - d.x, dz = tr.z - d.z, u = Math.abs(dx * Math.cos(d.rot) - dz * Math.sin(d.rot)) - d.hw, v = Math.abs(dx * Math.sin(d.rot) + dz * Math.cos(d.rot)) - d.hd;
        expect(Math.hypot(Math.max(0, u), Math.max(0, v))).toBeGreaterThan(tr.canopyR * 0.9);
      }
    }
    expect(n).toBeGreaterThan(10);
  });
});

describe('まだ直していないこと（Claude Code の開発セッションへ）', () => {
  it.todo('穂高岳山荘（北側の段）・涸沢のテント場を実物の範囲（多角形）に');
});
