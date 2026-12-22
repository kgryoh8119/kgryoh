// 確認モードのメモ（fieldnotes.ts、指示書 10-3）と、近くの根拠（evidence.ts、指示書 7・9）
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { evidenceNear, groundEvidence, SOURCES } from '../src/sim/evidence.ts';
import { bearing, dirName, exportNotes, loadNotes, saveNotes, type FieldNote } from '../src/sim/fieldnotes.ts';

const load = (r: string) => { const D = new URL(`../public/data/${r}/`, import.meta.url); return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); };
let t: Terrain;
beforeAll(() => { t = load('alps'); }, 90000);
const note = (o: Partial<FieldNote> = {}): FieldNote => ({
  id: 1, region: 'alps', regionName: '北アルプス', spot: '遠くから全体', near: '槍ヶ岳', nearM: 40, lat: 36.342, lon: 137.6476, alt: 3140.4, focus: { x: 7500, y: 3140.44, z: 9080 },
  yaw: Math.PI / 2, pitch: 0.5, dist: 60, season: 'summer', hour: 9, kind: '形が違う', text: '岩の色がもっと赤い', at: '2026-12-22', ...o,
});

describe('メモ', () => {
  it('残して読み直せる。こわれた記録や保存できない端末でも止まらない', () => {
    const m = new Map<string, string>(), st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
    expect(loadNotes(st)).toEqual([]);
    expect(saveNotes([note(), note({ id: 2 })], st)).toBe(true); expect(loadNotes(st)).toHaveLength(2);
    m.set('alps-field-notes', '{こわれた'); expect(loadNotes(st)).toEqual([]);
    expect(saveNotes([note()], { getItem: () => null, setItem: () => { throw new Error('full'); } })).toBe(false);
  });
  it('向き：東を見ると 90°、北を見ると 0°', () => { expect([bearing(Math.PI / 2), bearing(Math.PI), bearing(0)]).toEqual([90, 0, 180]); expect(dirName(350)).toBe('北'); expect(dirName(225)).toBe('南西'); });
  it('書き出しに、場所・地図のリンク・向き・ひとことと、同じ見え方に戻す値が入る', () => {
    const s = exportNotes([note(), note({ text: '', near: '槍ヶ岳山荘', nearM: 5 })]);
    expect(s).toContain('2 件'); expect(s).toContain('岩の色がもっと赤い'); expect(s).toContain('https://maps.gsi.go.jp/#18/36.342000/137.647600/'); expect(s).toContain('東（90°）'); expect(s).toContain('槍ヶ岳から約 40 m'); expect(s).toContain('ひとことなし');
    const c = JSON.parse(s.match(/カメラ：(\{.*\})/)![1]); expect(c.focus).toEqual([7500, 3140.4, 9080]); expect(c.region).toBe('alps');
  });
});
describe('近くの根拠', () => {
  it('山荘では建物とヘリポート、穂先ではルートと地形、大キレットでは鎖とハシゴが出る', () => {
    const at = (n: string) => { const p = placeByName(t, n)!; return evidenceNear(t, p.x, p.z).map((e) => e.name); };
    expect(at('槍ヶ岳山荘')).toContain('建物'); expect(at('槍ヶ岳山荘')).toContain('ヘリポート');
    expect(at('槍ヶ岳')).toContain('山頂の岩場と祠');
    const p = placeByName(t, '槍ヶ岳')!; expect(groundEvidence(t, p.x, p.z).text).toContain('0.75 m');
    const [x, z] = [(137.6496 - t.meta.lonW) * t.meta.mLon, (t.meta.latN - 36.31455) * t.meta.mLat];
    const e = evidenceNear(t, x, z); expect(e[0].name).toContain('獅子鼻'); expect(e[0].d).toBeLessThan(5); expect(groundEvidence(t, x, z).text).toContain('3 m');
  });
  it('どの山域の小屋にも根拠があり、出どころが書いてある', () => {
    for (const r of ['takao', 'tanzawa', 'tanigawa', 'fuji']) {
      const q = load(r);
      for (const p of q.places.filter((k) => k.kind === 'hut')) { const e = evidenceNear(q, p.x, p.z); expect(e.length, p.name).toBeGreaterThan(0); for (const k of e) expect(k.from.every((s) => SOURCES[s])).toBe(true); }
    }
  }, 60000);
});
