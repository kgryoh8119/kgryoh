// 沢の流れの線。地図の川の線は谷底から数 m ずれて斜面の途中に乗っていることがあり、そのまま帯を張ると水が地面に隠れる。
// 細い沢だけ、近くのいちばん低い所（谷底）へ寄せる。寄せるのは描く形だけで、橋と渡る所の判定（features.ts）は元の線を使う
import { fallDist } from '../sim/falls.ts';
import { heightAt, trailDistAt, type Terrain } from '../sim/terrain.ts';

/** 点の間隔（m）、寄せる幅（m） */
const STEP = 2, REACH = 8;
export interface CreekPt { x: number; z: number; dx: number; dz: number }

const cache = new WeakMap<Terrain, Map<number, CreekPt[]>>();

/** t.rivers[n] を 2 m ごとの点にして返す。narrow(x, z, dx, dz) が真の所だけ谷底へ寄せる */
export function creekLine(t: Terrain, n: number, narrow: (x: number, z: number, dx: number, dz: number) => boolean): CreekPt[] {
  let m = cache.get(t);
  if (!m) cache.set(t, (m = new Map()));
  const hit = m.get(n);
  if (hit) return hit;
  const line = t.rivers[n], P: (CreekPt & { off: number })[] = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1], L = Math.hypot(bx - ax, bz - az);
    if (L < 0.1) continue;
    const k1 = Math.max(1, Math.ceil(L / STEP));
    for (let k = 0; k < k1; k++) P.push({ x: ax + ((bx - ax) * k) / k1, z: az + ((bz - az) * k) / k1, dx: (bx - ax) / L, dz: (bz - az) / L, off: 0 });
  }
  // 谷底をたどる：低さ・線からのずれ・となりの点とのずれの差・登山道に重ならないこと、の合計がいちばん小さい並びを選ぶ
  const N = REACH * 2 + 1, back: Int8Array[] = [];
  let cost = new Float64Array(N);
  for (let i = 0; i < P.length; i++) {
    const p = P[i], next = new Float64Array(N), bk = new Int8Array(N);
    // 橋の前後は元の線のまま（橋の下を流れるように）。滝も（線を滝に通してある）
    const fix = !narrow(p.x, p.z, p.dx, p.dz) || fallDist(t, p.x, p.z) < 0.5 || t.bridges.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 9);
    const h0 = heightAt(t, p.x, p.z);
    for (let a = 0; a < N; a++) {
      const o = a - REACH, x = p.x - p.dz * o, z = p.z + p.dx * o;
      let own = Math.abs(o) * 0.03;
      if (fix) own += Math.abs(o) * 50;
      else own += heightAt(t, x, z) - h0 + (trailDistAt(t, x, z) < 2 ? 2.5 : 0);
      let bv = Infinity;
      for (let q = Math.max(0, a - 2); q <= Math.min(N - 1, a + 2); q++) {
        const v = cost[q] + Math.abs(q - a) * 0.35;
        if (v < bv) { bv = v; bk[a] = q; }
      }
      next[a] = bv + own;
    }
    back.push(bk);
    cost = next;
  }
  let a = 0;
  for (let q = 1; q < N; q++) if (cost[q] < cost[a]) a = q;
  for (let i = P.length - 1; i >= 0; i--) { P[i].off = a - REACH; a = back[i][a]; }
  // ならしてから、向きを付け直す
  const Q = P.map((p, i) => {
    let s = 0, c = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(P.length - 1, i + 2); k++) { s += P[k].off; c++; }
    const o = P[i].off === 0 && (!narrow(p.x, p.z, p.dx, p.dz) || fallDist(t, p.x, p.z) < 0.5) ? 0 : s / c;
    return { x: p.x - p.dz * o, z: p.z + p.dx * o, dx: p.dx, dz: p.dz };
  });
  // 元の線の曲がり角では、寄せる向きが急に変わって点が前後することがある。位置もならす（元の線のままの所は動かさない）
  for (let k = 0; k < 3; k++) {
    const B = Q.map((q) => ({ x: q.x, z: q.z }));
    for (let i = 1; i + 1 < Q.length; i++) if (P[i].off) { Q[i].x = (B[i - 1].x + B[i].x * 2 + B[i + 1].x) / 4; Q[i].z = (B[i - 1].z + B[i].z * 2 + B[i + 1].z) / 4; }
  }
  for (let i = 0; i < Q.length; i++) {
    const p = Q[Math.max(0, i - 1)], q = Q[Math.min(Q.length - 1, i + 1)], l = Math.hypot(q.x - p.x, q.z - p.z);
    if (l > 0.5) { Q[i].dx = (q.x - p.x) / l; Q[i].dz = (q.z - p.z) / l; }
  }
  m.set(n, Q);
  return Q;
}

/** 覚えた線を捨てる（テスト用） */
export const forgetCreeks = (t: Terrain) => { cache.delete(t); };
