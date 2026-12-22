// 山行記録（GPX）の読み取り・道への当てはめ・あの日の自分
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { jst, parseGpx, regionOfGpx, seasonOfDate, type GpxPt } from '../src/sim/gpx.ts';
import { fitTrack, ghostH, ghostLead, ghostPose, ghostS, type TrackFit } from '../src/sim/ghost.ts';
import { planRoute } from '../src/sim/route.ts';
import { buildTerrain, cloneTerrain, lonLat, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { courseById } from '../src/sim/mountains.ts';
import { mulberry32 } from '../src/sim/rng.ts';
import { newGame } from '../src/sim/game.ts';
import { readExif } from '../src/sim/exif.ts';

const D = new URL('../public/data/alps/', import.meta.url);
const loadWorld = (): Terrain => buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');

/** コースの道に、電波の揺れ（±noise m）と時刻をつけた記録を作る */
function fake(t: Terrain, id: string, noise: number, mul = 1) {
  const r = planRoute(t, courseById(id)!.stops.map((n) => placeByName(t, n)!))!;
  const rnd = mulberry32(7), t0 = Date.parse('2025-08-10T21:10:00Z'); // 日本では 8 月 11 日 6:10
  let e = 0, f = 0;
  const pts = r.pts.map((p) => {
    e = e * 0.8 + (rnd() - 0.5) * noise; f = f * 0.8 + (rnd() - 0.5) * noise;
    const [lon, lat] = lonLat(t, p.x + e, p.z + f);
    return `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${p.y.toFixed(1)}</ele><time>${new Date(t0 + (p.s / r.length) * r.hours * mul * 3600e3).toISOString()}</time></trkpt>`;
  });
  return { r, xml: `<?xml version="1.0"?><gpx version="1.1"><wpt lat="36.34" lon="137.65"><name>花 &amp; 岩</name></wpt><trk><name><![CDATA[夏の<b>山行</b>]]></name><trkseg>${pts.join('\n')}</trkseg></trk></gpx>` };
}

describe('GPX の読み取り', () => {
  it('GPX でない物・点のない物は、理由を返す', () => {
    expect(parseGpx('<html></html>').ok).toBe(false);
    expect(parseGpx('<gpx version="1.1"></gpx>').ok).toBe(false);
  });
  it('緯度と経度の順・時刻なし・名前空間つきでも読める。飛んだ点と戻る時刻は捨てる', () => {
    const a = parseGpx(`<gpx:gpx xmlns:gpx="x"><gpx:rte><gpx:rtept lon='137.6' lat='36.3'/><gpx:rtept lon='137.601' lat='36.3'></gpx:rtept></gpx:rte></gpx:gpx>`);
    expect(a.ok && a.gpx.pts.length === 2 && a.gpx.pts[0][3] === null).toBe(true);
    const p = (lat: number, s: number) => `<trkpt lat="${lat}" lon="137.6"><time>2025-08-11T00:00:${String(s).padStart(2, '0')}Z</time></trkpt>`;
    const b = parseGpx(`<gpx><trk><trkseg>${p(36.3, 0)}${p(36.3001, 10)}${p(36.5, 20)}${p(36.3003, 5)}${p(36.3002, 30)}</trkseg></trk></gpx>`);
    expect(b.ok && b.gpx.pts.map((q: GpxPt) => q[0])).toEqual([36.3, 36.3001, 36.3002]);
  });
  it('日本の日付と季節', () => {
    const j = jst(Date.parse('2025-08-10T21:10:00Z'));
    expect([j.y, j.m, j.d, j.hour]).toEqual([2025, 8, 11, 6 + 1 / 6]);
    expect([seasonOfDate(8, 11), seasonOfDate(10, 8), seasonOfDate(1, 2), seasonOfDate(5, 4)]).toEqual(['summer', 'autumn', 'winter', 'spring']);
  });
});

describe('道への当てはめ', () => {
  const t = loadWorld();
  const fit = (id: string, noise: number, mul = 1) => { const f = fake(t, id, noise, mul), g = parseGpx(f.xml); if (!g.ok) throw new Error(g.why); return { ...f, g: g.gpx, f: fitTrack(t, g.gpx) as TrackFit }; };
  for (const id of ['enzan', 'yarisawa', 'omote', 'okuho', 'kiretto', 'panorama', 'washiba']) {
    it(`${id}：揺れのある記録から、同じ道・同じ山頂がもどる`, () => {
      const q = fit(id, 14);
      expect(regionOfGpx(q.g)?.id).toBe('alps');
      expect(q.g.name).toBe('夏の山行');
      expect(q.g.marks[0].name).toBe('花 & 岩');
      expect(q.f.route, (q.f as unknown as { why: string }).why).toBeTruthy();
      expect(Math.abs(q.f.route.length - q.r.length) / q.r.length).toBeLessThan(0.05);
      for (const s of courseById(id)!.summits) expect(q.f.peaks).toContain(s);
      expect(q.f.route.stops[0].name).toBe(q.r.stops[0].name);
      expect(q.f.route.stops.at(-1)!.name).toBe(q.r.stops.at(-1)!.name);
      expect(q.f.onTrail).toBeGreaterThan(0.95);
      expect(q.f.ghost.date).toBe('2025年8月11日');
      // どの時刻も、元の記録の場所から 150 m 以内
      const K = q.f.ghost.key;
      for (let i = 1; i < K.length; i++) { expect(K[i][0]).toBeGreaterThan(K[i - 1][0]); expect(K[i][1]).toBeGreaterThanOrEqual(K[i - 1][1]); }
      let worst = 0;
      for (const p of q.r.pts.filter((_, i) => i % 20 === 0)) { const w = ghostPose(q.f.ghost, 6 + 1 / 6 + (p.s / q.r.length) * q.r.hours); worst = Math.max(worst, Math.hypot(w.x - p.x, w.z - p.z)); }
      expect(worst).toBeLessThan(150);
    });
  }
  it('時刻のない記録は、コースタイムで歩く', () => {
    const q = fake(t, 'enzan', 5), g = parseGpx(q.xml.replace(/<time>.*?<\/time>/g, ''));
    const f = fitTrack(t, (g as Extract<typeof g, { ok: true }>).gpx) as TrackFit;
    expect(f.ghost.noTime).toBe(true);
    expect(f.startHour).toBe(6);
    expect(ghostS(f.ghost, 6 + f.route.hours + 1)).toBeCloseTo(f.route.length, 0);
  });
  it('道の途中からの記録は、登山口までつなぐ。道から離れた記録は断る', () => {
    const q = fit('enzan', 5), n = q.g.pts.length;
    const f = fitTrack(t, { ...q.g, pts: q.g.pts.slice(Math.floor(n * 0.25), Math.floor(n * 0.45)) }) as TrackFit;
    expect(f.joined).toEqual({ start: true, end: true });
    expect(f.route.stops[0].kind).toBe('trailhead');
    expect(f.route.stops.at(-1)!.kind).toBe('trailhead');
    expect('why' in fitTrack(t, { name: '', marks: [], pts: [[35, 139, null, null], [35.1, 139, null, null]] })).toBe(true);
  });
  it('ゲームに入れると、その道で始まり、あの日との差が分かる', () => {
    const q = fit('enzan', 8);
    const s = newGame({ terrain: cloneTerrain(t), stops: q.f.route.stops.map((p) => p.name), track: q.f, startHour: q.f.startHour, quiet: true });
    expect(s.route).toBe(q.f.route);
    expect(Math.abs(ghostLead(s)!)).toBeLessThan(10);
    s.hours += 1;
    expect(ghostLead(s)!).toBeLessThan(-50);
    expect(ghostH(q.f.ghost, 0)).toBeLessThan(ghostH(q.f.ghost, 2000));
  });
});

describe('写真の撮影情報', () => {
  /** 時刻と場所だけを持つ、小さな JPEG の頭を作る */
  const jpeg = (le: boolean) => {
    const b = new DataView(new ArrayBuffer(400)), T = 12, u16 = (o: number, x: number) => b.setUint16(T + o, x, le), u32 = (o: number, x: number) => b.setUint32(T + o, x, le);
    b.setUint16(0, 0xffd8); b.setUint16(2, 0xffe1); b.setUint16(4, 390); b.setUint32(6, 0x45786966);
    b.setUint16(T, le ? 0x4949 : 0x4d4d); u16(2, 42); u32(4, 8);
    const ent = (o: number, tag: number, type: number, n: number, v: number) => { u16(o, tag); u16(o + 2, type); u32(o + 4, n); u32(o + 8, v); };
    const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) b.setUint8(T + o + i, s.charCodeAt(i)); };
    u16(8, 2); ent(10, 0x8769, 4, 1, 40); ent(22, 0x8825, 4, 1, 60);
    u16(40, 1); ent(42, 0x9003, 2, 20, 120); str(120, '2025:08:11 10:30:05');
    u16(60, 4); ent(62, 1, 2, 2, 0); str(70, 'N'); ent(74, 2, 5, 3, 150); ent(86, 3, 2, 2, 0); str(94, 'E'); ent(98, 4, 5, 3, 180);
    [[36, 1], [20, 1], [3000, 100]].forEach(([p, q], i) => { u32(150 + i * 8, p); u32(154 + i * 8, q); });
    [[137, 1], [39, 1], [0, 1]].forEach(([p, q], i) => { u32(180 + i * 8, p); u32(184 + i * 8, q); });
    return b.buffer;
  };
  it('時刻は日本時間として、場所は度に直して読む', () => {
    for (const le of [true, false]) {
      const e = readExif(jpeg(le));
      expect(e.t).toBe(Date.parse('2025-08-11T01:30:05Z'));
      expect(e.lat).toBeCloseTo(36 + 20 / 60 + 30 / 3600, 6);
      expect(e.lon).toBeCloseTo(137.65, 6);
    }
  });
  it('写真でない物・こわれた物でも落ちない', () => {
    expect(readExif(new ArrayBuffer(0)).t).toBeNull();
    expect(readExif(jpeg(true).slice(0, 60)).lat).toBeNull();
  });
});
