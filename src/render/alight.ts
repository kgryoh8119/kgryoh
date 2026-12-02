// v106a：駅で降りた人・駅へ入る人の道筋（純粋な関数。描画とテストで同じ答え）。
// v87 から、列車が着くと降りた人はホームから駅前広場の改札に近い 12 か所へまっすぐ歩いて消えていたので、広場の真ん中に人のかたまりができていた。
// いまは「ホーム → 改札 → 駅の入口の通路（v104a の frontage） → 歩道 → 歩道を行き先の方へ（バス停があればバス停へ）」と歩いて、まわりの道へ散っていく。
// 歩道の上の位置は、遠くの人・精細な人と同じ walkPos（v103・v104a で草地に出ないことを確かめた関数）で決める。
import { walkPos, type PathEnv, type PathOut } from './farpath';
import { frontDoor, sideBit } from './frontage';

/** 1 本の道筋：敷地の縁の入口（ex, ez）→ 歩道（path の最初の区画）→ path に沿って歩道を進む。sg：歩く側（walkPos の左右）。bus：バス停へ向かう道筋 */
export interface AlightRoute { ex: number; ez: number; path: number[]; sg: number; bus: boolean }
const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
function h1(a: number): number { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; }

/** 駅の敷地 site（区画の矩形）のまわりで、駅へ入る通路のある道路の区画から、歩道を通って離れていく道筋。stops：バス停の区画。
 *  道筋は、道路の区画を 4〜6 個たどる（行き止まり・高速道路の区画では止める）。バス停が 6 区画以内にあれば、そこまでの道筋も足す */
export function alightRoutes(e: PathEnv, road: ArrayLike<number>, H: number, site: { x: number; y: number; w: number; h: number }, front: Map<number, number>, stops: readonly number[] = []): AlightRoute[] {
  const W = e.W, T = e.TILE, out: AlightRoute[] = [], o: PathOut = { x: 0, z: 0, dx: 0, dz: 1 };
  const ok = (j: number, i: number) => { const x = j % W, y = (j / W) | 0, xi = i % W; return j >= 0 && y < H && Math.abs(x - xi) <= 1 && !!road[j] && road[j] !== 3; };
  const inSite = (x: number, y: number) => x >= site.x && x < site.x + site.w && y >= site.y && y < site.y + site.h;
  for (let y = site.y - 1; y <= site.y + site.h; y++) for (let x = site.x - 1; x <= site.x + site.w; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H || inSite(x, y)) continue; const i = y * W + x, fv = front.get(i); if (!fv || road[i] === 3) continue;
    for (const [dx, dy] of D4) { if (!inSite(x + dx, y + dy) || !frontDoor(fv, sideBit(dx, dy))) continue;
      const cx = (x + 0.5) * T, cz = (y + 0.5) * T, ex = cx + dx * T / 2, ez = cz + dy * T / 2;
      // 歩道に沿う 2 つの向き（入口の通路は直線の区画だけにある）
      const along = dx ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
      for (const [ax, ay] of along) { const p = [i]; let prev = -1, cur = i, nx = cur + ax + ay * W; if (!ok(nx, cur)) continue;
        for (let k = 0; k < 5; k++) { p.push(nx); prev = cur; cur = nx; const nb = D4.map(([a, b]) => cur + a + b * W).filter(j => j !== prev && ok(j, cur));
          if (!nb.length) break; const st = nb.find(j => j - cur === cur - prev); nx = st !== undefined && h1(cur * 31 + i) < 0.7 ? st : nb[Math.floor(h1(cur * 17 + i + k) * nb.length)]; }
        if (p.length < 3) continue;
        out.push({ ex, ez, path: p, sg: sideOf(o, e, p, dx, dy), bus: false }); }
      // バス停へ（6 区画以内でいちばん近い所。幅優先でたどった道路の区画）
      if (stops.length) { const back = new Map<number, number>([[i, -1]]), q = [i]; let goal = -1;
        for (let h = 0; h < q.length && goal < 0; h++) { const c = q[h]; if (stops.includes(c) && c !== i) { goal = c; break; } let d = 0; for (let j = c; back.get(j)! >= 0; j = back.get(j)!) d++; if (d >= 6) continue;
          for (const [a, b] of D4) { const j = c + a + b * W; if (ok(j, c) && !back.has(j)) { back.set(j, c); q.push(j); } } }
        if (goal >= 0) { const p: number[] = []; for (let j = goal; j >= 0; j = back.get(j)!) p.unshift(j); p.push(goal); // 最後は行き先の区画で止まる（cur = next）
          if (p.length >= 3) out.push({ ex, ez, path: p, sg: sideOf(o, e, p, dx, dy), bus: true }); } }
    }
  }
  return out;
}
/** 歩道の最初の位置が駅の側になる、歩く側（walkPos の sg） */
function sideOf(o: PathOut, e: PathEnv, p: number[], dx: number, dy: number): number {
  const T = e.TILE, cx = (p[0] % e.W + 0.5) * T, cz = (((p[0] / e.W) | 0) + 0.5) * T;
  walkPos(o, e, -1, p[0], p[1], p[2] ?? p[1], 0, 1); return (o.x - cx) * dx + (o.z - cz) * dy > 0 ? 1 : -1;
}
/** 入口（敷地の縁）から歩道の最初の位置までの長さ（m） */
function entryLen(o: PathOut, e: PathEnv, r: AlightRoute): number { const p = r.path; walkPos(o, e, -1, p[0], p[1], p[2] ?? p[1], 0, r.sg); return Math.hypot(o.x - r.ex, o.z - r.ez); }
/** 道筋の長さ（m）：入口 → 歩道 → 最後の区画の中ほど */
export function routeLen(e: PathEnv, r: AlightRoute): number { const o: PathOut = { x: 0, z: 0, dx: 0, dz: 1 }; return entryLen(o, e, r) + (r.path.length - 1) * e.TILE; }
/** 道筋の上の位置。d：入口（敷地の縁）からの距離（m）。はじめは入口の通路をまっすぐ歩道へ、その先は歩道を path に沿って（walkPos）。終わりを過ぎたら false */
export function routeAt(o: PathOut, e: PathEnv, r: AlightRoute, d: number): boolean {
  const T = e.TILE, p = r.path, l0 = entryLen(o, e, r), sx = o.x, sz = o.z;
  if (d < l0) { const f = Math.max(0, d) / Math.max(0.01, l0); o.dx = (sx - r.ex) / Math.max(0.01, l0); o.dz = (sz - r.ez) / Math.max(0.01, l0); o.x = r.ex + (sx - r.ex) * f; o.z = r.ez + (sz - r.ez) * f; return true; }
  const q = (d - l0) / T, k = Math.floor(q); if (k > p.length - 2) return false;
  walkPos(o, e, k ? p[k - 1] : -1, p[k], p[k + 1], p[k + 2] ?? p[k + 1], q - k, r.sg); return true;
}
