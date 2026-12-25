// 崖の印（指示書 19-4）：色を見分けなくても分かるように、進めない所を形で示す。
// 地形図の崖の記号と同じ、横線から下り側へ歯が出る「くし」の形。地図・紙の地図・足もとで同じ形を使う
import { mayTread } from './yards.ts';
import { heightAt, trailDistAt, type Terrain } from './terrain.ts';
import { cliffAt, EDGE_M } from './offcourse.ts';

/** くしの形 1 つ：まん中と、下る向き（長さ 1） */
export interface CliffMark { x: number; z: number; dx: number; dz: number }

/** 1 つの印にまとめるマスの数（一辺）。印の間隔 gap（m）に合わせる */
export const blockOf = (t: Terrain, gap: number) => Math.max(1, Math.round(gap / t.cell));

/**
 * 地図の範囲に入る崖の印。間隔 gap（m）ごとの四角に分け、進めないマス（offcourse.ts の判定と同じ）が
 * 入っていれば、そのまん中に 1 つ置く。四角は地面に固定なので、地図が動いても印は踊らない
 */
export function cliffMarks(t: Terrain, x0: number, z0: number, x1: number, z1: number, gap: number): CliffMark[] {
  const k = blockOf(t, gap), c = t.cell, out: CliffMark[] = [], { nx, nz, h } = t;
  // 近くの地図では 1 マスの崖も落とさない。広い地図では、四角を端から端まで横切る長さ（k マス）に足りない崖を省く
  const need = k < 4 ? 1 : k, near = (k * c * 0.6) ** 2, W = Math.ceil(nx / k) + 2, got = new Map<number, CliffMark>();
  for (let bj = Math.max(0, Math.floor(z0 / c / k)); bj * k < nz && bj * k * c <= z1; bj++)
    for (let bi = Math.max(0, Math.floor(x0 / c / k)); bi * k < nx && bi * k * c <= x1; bi++) {
      let n = 0, sx = 0, sz = 0, gx = 0, gz = 0;
      for (let j = bj * k; j < Math.min(nz, (bj + 1) * k); j++) for (let i = bi * k; i < Math.min(nx, (bi + 1) * k); i++) {
        if (!cliffAt(t, i * c, j * c)) continue;
        const a = Math.max(0, i - 1), b = Math.min(nx - 1, i + 1), d = Math.max(0, j - 1), e = Math.min(nz - 1, j + 1);
        n++; sx += i; sz += j;
        gx += h[j * nx + b] - h[j * nx + a]; gz += h[e * nx + i] - h[d * nx + i];
      }
      const L = Math.hypot(gx, gz);
      if (n < need || L < 1e-6) continue;
      const m = { x: (sx / n) * c, z: (sz / n) * c, dx: -gx / L, dz: -gz / L };
      // となりの四角の印と重なるときは、先に置いたほうだけにする
      if ([-1, -W - 1, -W, -W + 1].some((q) => { const o = got.get(bj * W + bi + q); return !!o && (o.x - m.x) ** 2 + (o.z - m.z) ** 2 < near; })) continue;
      got.set(bj * W + bi, m); out.push(m);
    }
  return out;
}

/** 足もとの崖のふち 1 切れ：まん中・ふちの向き（tx, tz）・崖の側の向き（dx, dz） */
export interface EdgePiece { x: number; z: number; tx: number; tz: number; dx: number; dz: number }

/** ふちを切る長さ（m） */
export const PIECE = 1.5;

/** (x, z) のまわり r m の、歩ける所と崖の境。コースの上（4 m 以内）は歩けるので出さない */
export function cliffEdge(t: Terrain, x: number, z: number, r: number): EdgePiece[] {
  const c = t.cell, out: EdgePiece[] = [], ci = Math.round(x / c), cj = Math.round(z / c), R = Math.ceil(r / c) + 1;
  const inn = (i: number, j: number) => i >= 0 && j >= 0 && i < t.nx && j < t.nz;
  const n = Math.round(c / PIECE);
  const side = (i: number, j: number, di: number, dj: number) => {
    if (!inn(i, j) || !inn(i + di, j + dj)) return;
    const a = cliffAt(t, i * c, j * c), b = cliffAt(t, (i + di) * c, (j + dj) * c);
    if (a === b) return;
    const s = b ? 1 : -1; // 崖の側
    for (let k = 0; k < n; k++) {
      const u = ((k + 0.5) / n - 0.5) * c, px = (i + di / 2) * c + dj * u, pz = (j + dj / 2) * c + di * u;
      if (Math.hypot(px - x, pz - z) > r || trailDistAt(t, px, pz) <= EDGE_M) continue;
      // 頂上の台のまわりなど、崖のマスでも歩ける所には出さない
      if (mayTread(t, px + di * s, pz + dj * s)) continue;
      out.push({ x: px, z: pz, tx: dj, tz: di, dx: di * s, dz: dj * s });
    }
  };
  for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) { side(i, j, 1, 0); side(i, j, 0, 1); }
  return out;
}

/** 印を置く高さ（地面から少し上） */
export const markY = (t: Terrain, x: number, z: number) => heightAt(t, x, z) + 0.06;
