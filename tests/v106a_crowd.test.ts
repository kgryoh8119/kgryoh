// v106a：v104a・v103 の足元の確かめの続き。保育所の待機児童の親子の列と、駅で降りた人・駅へ入る人は、舗装（歩道・路側帯・入口の通路）の上に立つ。
// ・v95 からの待機児童の列は、門の外 2.4m（道路の区画の歩道の外＝草地）に並んでいた。
// ・v87 からの降りた人は、駅前広場の改札に近い 12 か所へまっすぐ歩いて消え、広場の真ん中にかたまりができていた。いまは入口の通路から歩道へ出て散っていく。
import { describe, it, expect } from 'vitest';
import { roadGeom, type PathOut } from '../src/render/farpath';
import { frontagePlan, surfaceAt } from '../src/render/frontage';
import { waitQueue } from '../src/render/occupancy';
import { alightRoutes, routeAt, routeLen } from '../src/render/alight';

const W = 24, H = 20, T = 30;
const id = (x: number, y: number) => y * W + x;
/** v104a のテストと同じ街：幹線（東西 y=8）、二車線（南北 x=12）、駅前の生活道路（y=3）、生活道路の格子。駅は (10〜12, 2)。
 *  保育所を 3 か所：直線の生活道路の北（6, 13）、直線の二車線の西（11, 11）、T 字の交差点の北（4, 2：入口の通路が無い） */
function town() {
  const road = new Uint8Array(W * H), set = (x: number, y: number, t: number) => { road[id(x, y)] = Math.max(road[id(x, y)], t); };
  for (let x = 1; x < W - 1; x++) set(x, 8, 2);
  for (let y = 1; y < H - 1; y++) set(12, y, 2);
  for (let x = 1; x < W - 1; x++) set(x, 3, 1);
  for (let x = 2; x < 22; x++) set(x, 14, 1);
  for (const x of [4, 8, 17, 20]) for (let y = 3; y < 18; y++) set(x, y, 1);
  road[id(11, 2)] = 0; road[id(10, 2)] = 0; road[id(12, 2)] = 0;
  const station = { x: 10, y: 2, w: 3, h: 1 }, cares = [{ x: 6, y: 13, w: 1, h: 1 }, { x: 11, y: 11, w: 1, h: 1 }, { x: 4, y: 2, w: 1, h: 1 }];
  road[id(11, 11)] = 0; // （11, 11）は空き地（二車線は x=12）
  const door = (j: number) => { const x = j % W, y = (j / W) | 0; if (x >= station.x && x < station.x + station.w && y === station.y) return 1; return cares.some(c => c.x === x && c.y === y) ? 4 : 0; };
  return { road, station, cares, front: frontagePlan(road, W, H, door), e: roadGeom(road, W, H, T, new Set()) };
}
const { road, station, cares, front, e } = town();
const surf = (x: number, z: number) => surfaceAt(e, road, H, x, z, front);

describe('v106a 保育所の待機児童の列は、入口の通路と歩道の上', () => {
  // 敷地の座標 → 世界の座標（scene.place と同じ：模型の手前 +z が道路の側。rot は道路の向きで 0・π/2・π・−π/2）
  const cases = [{ c: cares[0], rot: 0 }, { c: cares[1], rot: Math.PI / 2 }, { c: cares[2], rot: 0 }];
  for (const { c, rot } of cases) it(`(${c.x}, ${c.y}) の保育所：1〜40 人の列が草地・車道に立たない`, () => {
    const P = { x: (c.x + 0.5) * T, z: (c.y + 0.5) * T }, cs = Math.cos(rot), sn = Math.sin(rot), W2 = (lx: number, lz: number) => [P.x + lx * cs + lz * sn, P.z - lx * sn + lz * cs];
    const paved = (lx: number, lz: number) => { const [x, z] = W2(lx, lz), k = surf(x, z); return k === 2 || k === 3; };
    let onRoad = 0;
    for (let n = 1; n <= 40; n++) { const q = waitQueue(n, 15, paved); expect(q.filter(p => !p.kid).length).toBe(n); expect(q.filter(p => p.kid).length).toBe(Math.ceil(n / 2));
      for (const p of q) { const [x, z] = W2(p.lx, p.lz), k = surf(x, z); if (p.lz > 15) { onRoad++; expect(k === 2 || k === 3).toBe(true); } else expect(k).toBe(4); } } // 道路の区画では舗装の上、それ以外は敷地の中（門の内側）
    expect(onRoad).toBeGreaterThan(300); // 40 人までのほとんどは道路の側（入口の通路・歩道）に並ぶ
  });
  it('入口の通路がある所は、通路を道路へ向かって並び、歩道に出たら歩道に沿って並ぶ（同じ人が重ならない）', () => {
    const c = cares[0], P = { x: (c.x + 0.5) * T, z: (c.y + 0.5) * T }, paved = (lx: number, lz: number) => { const k = surf(P.x + lx, P.z + lz); return k === 2 || k === 3; };
    const q = waitQueue(20, 15, paved), kinds = q.map(p => surf(P.x + p.lx, P.z + p.lz));
    expect(kinds.filter(k => k === 3).length).toBeGreaterThan(4); expect(kinds.filter(k => k === 2).length).toBeGreaterThan(4);
    for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) expect(Math.hypot(q[i].lx - q[j].lx, q[i].lz - q[j].lz)).toBeGreaterThan(0.5);
  });
  it('舗装がわからない（実在の地図など）ときは、敷地の中の門の内側', () => { for (const p of waitQueue(10, 15, null)) expect(p.lz).toBeLessThan(15); });
});

describe('v106a 駅で降りた人は、入口の通路から歩道へ出て散っていく', () => {
  const rts = alightRoutes(e, road, H, station, front, [id(4, 5), id(17, 3)]), o: PathOut = { x: 0, z: 0, dx: 0, dz: 1 };
  it('駅前の入口の通路から、左右の歩道へ（いくつもの向き）・バス停へ', () => {
    expect(rts.filter(r => !r.bus).length).toBeGreaterThanOrEqual(4);
    const ends = new Set(rts.filter(r => !r.bus).map(r => r.path[r.path.length - 1])); expect(ends.size).toBeGreaterThanOrEqual(3);
    const bus = rts.filter(r => r.bus); expect(bus.length).toBeGreaterThan(0); for (const r of bus) expect([id(4, 5), id(17, 3)]).toContain(r.path[r.path.length - 1]);
    for (const r of rts) { const k = surf(r.ex, r.ez + 0.01); expect(k).toBe(3); } // 入口は敷地の縁の、入口の通路の上
  });
  it('道筋の上のどこでも、草地に立たない（車道は交差点で渡るときだけ）', () => {
    let n = 0, grass = 0, road1 = 0;
    for (const r of rts) { const L = routeLen(e, r);
      for (let d = 0.05; d < L; d += 0.25) { if (!routeAt(o, e, r, d)) break; n++;
        for (const dl of [-0.3, 0, 0.3]) { const k = surf(o.x + o.dz * dl, o.z - o.dx * dl); if (k === 0) grass++;
          if (k === 1) { const ti = Math.floor(o.z / T) * W + Math.floor(o.x / T), nc = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => road[ti + dx + dy * W]).length; if (nc < 3) road1++; } } } }
    expect(n).toBeGreaterThan(3000); expect(grass).toBe(0); expect(road1).toBe(0);
  });
  it('入口から歩道へ出てからは駅から遠ざかる（広場の真ん中にとどまらない）', () => {
    const cx = (station.x + 1.5) * T, cz = (station.y + 0.5) * T;
    for (const r of rts.filter(q => !q.bus)) { const L = routeLen(e, r); routeAt(o, e, r, L - 1); expect(Math.hypot(o.x - cx, o.z - cz)).toBeGreaterThan(70); }
  });
});
