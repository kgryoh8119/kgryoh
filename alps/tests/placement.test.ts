// 小屋・登山口・ヘリポート・テント場の置き方の点検（指示書 18-9・18-10・19-1）。
// 画面の確認で見つかった「水面の上に建つ」「斜面に傾いて埋まる」「ヘリポートの円にテント」「登山口が実物から何 km もずれる」を、
// 地形を組み立てたあとの数字で確かめる。直したものが元に戻らないようにするためのテスト
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, hutGroundMax, hutParts, hutWaterFrac, insideHut, placeByName, waterNear, type Terrain } from '../src/sim/terrain.ts';
import { tentSpots, HELI_TENT_CLEAR } from '../src/sim/tents.ts';
import { southAxis } from '../src/sim/features.ts';
import { treesNear } from '../src/sim/trees.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => {
  const core = decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
  t = buildTerrain(core, 'summer');
});

const xz = (lat: number, lon: number) => [(lon - t.meta.lonW) * t.meta.mLon, (t.meta.latN - lat) * t.meta.mLat] as const;
const label = (hb: { name: string; annex?: number }) => hb.name + (hb.annex ? `（別棟 ${hb.annex}）` : '');

/** 実物の登山口（ヤマケイオンラインの登山口情報）。ゲームの点がここから 200 m 以内にあること */
const HEADS: { name: string; lat: number; lon: number }[] = [
  { name: '三股登山口', lat: 36.30359, lon: 137.75846 },
  { name: '新穂高温泉', lat: 36.28477, lon: 137.57465 },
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

  it('小屋の建物に木がかかっていない（ワサビ平小屋・徳沢ロッヂが木に隠れていた）', () => {
    const bad: string[] = [];
    for (const hb of t.huts) {
      for (const tr of treesNear(t, hb.x, hb.z, hb.hd + hb.hw)) if (insideHut(hb, tr.x, tr.z, 0.5)) { bad.push(label(hb)); break; }
    }
    expect(bad).toEqual([]);
  });
});

describe('ヘリポートとテント場', () => {
  it('槍ヶ岳山荘：ヘリポートは本館の南の端より南で、テント場より北（表の位置。推定）', () => {
    const hb = t.huts.find((h) => h.name === '槍ヶ岳山荘' && !h.annex)!;
    const hp = t.helipads.find((h) => h.hut === '槍ヶ岳山荘')!;
    const site = t.places.find((p) => p.kind === 'tentsite' && p.tentOf === '槍ヶ岳山荘')!;
    expect(hp.src).toBe('table');
    const [dx, dz] = southAxis(hb);
    const along = (x: number, z: number) => (x - hb.x) * dx + (z - hb.z) * dz;
    expect(along(hp.x, hp.z)).toBeGreaterThan(hb.hd);
    expect(along(site.x, site.z)).toBeGreaterThan(along(hp.x, hp.z) + HELI_TENT_CLEAR);
    // テント場は小屋の南 50 m の隣接地（公式）。本館の中心から 80 m より遠くにしない
    expect(Math.hypot(site.x - hb.x, site.z - hb.z)).toBeLessThan(80);
  });

  it('テントはヘリポートの円とそのまわり、小屋の建物の中、水面の上に張らない', () => {
    const bad: string[] = [];
    let n = 0;
    for (const p of t.places) {
      if (p.kind !== 'tentsite') continue;
      for (const s of tentSpots(t, p, 1)) {
        n++;
        const hp = t.helipads.find((h) => Math.hypot(h.x - s.x, h.z - s.z) < HELI_TENT_CLEAR);
        if (hp) bad.push(`${p.name}：${hp.hut}のヘリポートから ${Math.hypot(hp.x - s.x, hp.z - s.z).toFixed(0)} m`);
        const hb = t.huts.find((h) => insideHut(h, s.x, s.z, 0.5));
        if (hb) bad.push(`${p.name}：${label(hb)}の建物の中`);
        if (waterNear(t, s.x, s.z)) bad.push(`${p.name}：水面の上`);
      }
    }
    expect(n).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });

  it('槍ヶ岳山荘のテント場にテントが張られる', () => {
    const site = t.places.find((p) => p.kind === 'tentsite' && p.tentOf === '槍ヶ岳山荘')!;
    expect(tentSpots(t, site, 1).length).toBeGreaterThanOrEqual(10);
  });
});

describe('登山口', () => {
  for (const h of HEADS) {
    it(`${h.name}：実物の登山口から 200 m 以内`, () => {
      const p = placeByName(t, h.name)!;
      const [x, z] = xz(h.lat, h.lon);
      expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(200);
    });
  }
  it('三股登山口は駐車場の高さ（実物は約 1,330 m）', () => {
    const p = placeByName(t, '三股登山口')!;
    expect(p.y).toBeLessThan(1450);
    expect(p.y).toBeGreaterThan(1250);
  });
});

describe('まだ直していないこと（Claude Code の開発セッションへ）', () => {
  it.todo('小屋の外形・向き・棟の数を国土地理院の建物の形（build-data.mjs の building 層）から決める');
  it.todo('床の標高が公表値と ±15 m 以内（殺生ヒュッテ・南岳小屋・蝶ヶ岳ヒュッテ・ヒュッテ西岳・晴嵐荘が 17〜85 m 違う）');
  it.todo('ヘリポートを全部 HELI_FIXED の表にし、表にない小屋は描かない（今は槍ヶ岳山荘だけが表で、ほかは平らな所の自動探索）');
  it.todo('穂高岳山荘（北側の一段高い所）・南岳小屋（小屋の前）・涸沢・北穂高岳南稜のテント場を実物の範囲（多角形）に');
  it.todo('一ノ沢登山口は地図の範囲の外（東へ約 1.5 km）。範囲を広げるか、端に置く理由を画面で示す');
});
