// 虫：稜線のアキアカネ（8 月下旬〜9 月）と、お花畑のチョウ（7〜8 月）。1 か所に 3〜6 匹。昼の、雨でなく風の弱いときだけ。
// 時期は指示書のとおり。集まる場所・数・飛び方・大きさは推定
import * as THREE from 'three';
import { flowerAt, gameDoy } from '../sim/zukan.ts';
import { dayOfYear } from '../sim/season.ts';
import type { GameState } from '../sim/state.ts';
import { heightAt, S, snowAt, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { airTemp } from '../sim/weather.ts';
import { LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

type Y = (x: number, z: number) => number;
export interface Swarm { kind: 'tonbo' | 'cho'; x: number; z: number; n: number; seed: number }
const CELL = 26, MAX = 18;

/** この日・時刻・天気に飛ぶか */
export function insectsOut(s: GameState, doy: number, air: number): { tonbo: boolean; cho: boolean } {
  const w = s.weather.now, ok = s.light > 0.75 && s.clock > 7.5 && s.clock < 16.5 && w.rain < 0.1 && w.fog < 0.012;
  return { tonbo: ok && w.wind < 9 && air > 6 && doy >= dayOfYear(8, 20) && doy <= dayOfYear(9, 30), cho: ok && w.wind < 6 && air > 9 && doy >= dayOfYear(7, 1) && doy <= dayOfYear(8, 31) };
}
/** まわり 36 m の、虫のいる場所 */
export function swarmsNear(t: Terrain, px: number, pz: number, doy: number, out: { tonbo: boolean; cho: boolean }): Swarm[] {
  const L: Swarm[] = [];
  if (!out.tonbo && !out.cho) return L;
  const a = Math.round(px / CELL), b = Math.round(pz / CELL);
  for (let j = b - 1; j <= b + 1; j++) for (let i = a - 1; i <= a + 1; i++) {
    const x = (i + 0.7 * (hash2(i, j, 601) - 0.5)) * CELL, z = (j + 0.7 * (hash2(i, j, 602) - 0.5)) * CELL;
    if (Math.hypot(x - px, z - pz) > 36 || x < 60 || z < 60 || x > t.width - 60 || z > t.depth - 60) continue;
    const y = heightAt(t, x, z), g = t.ground[Math.round(z / t.cell) * t.nx + Math.round(x / t.cell)], yv = y + t.region.vegShift, n = 3 + Math.floor(hash2(i, j, 603) * 4), r = hash2(i, j, 604);
    if (g === S.FOREST || g === S.WATER || snowAt(t, x, z) > 0.1) continue;
    // 稜線：40 m 横より高い所
    const ridge = [[40, 0], [-40, 0], [0, 40], [0, -40]].filter(([u, v]) => heightAt(t, x + u, z + v) < y - 2).length >= 2;
    if (out.tonbo && yv > 2250 && ridge && r < 0.55) L.push({ kind: 'tonbo', x, z, n, seed: i * 31 + j });
    else if (out.cho && yv > 1900 && r > 0.35 && [0, 1, 2, 3, 4, 5].some((k) => flowerAt(t, x + 3 * Math.cos(k), z + 3 * Math.sin(k), y, doy, 0.12 * k))) L.push({ kind: 'cho', x, z, n, seed: i * 31 + j });
  }
  return L;
}

const geo = (T: [number[], number[], number[], [number, number, number]][]) => {
  const p: number[] = [], c: number[] = [];
  for (const [a, b, d, k] of T) { p.push(...a, ...b, ...d); const q = srgb(...k); for (let i = 0; i < 3; i++) c.push(q.r, q.g, q.b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals();
  return g;
};
const bar = (z0: number, z1: number, r: number, k: [number, number, number]) => [0, 1, 2].flatMap((i) => { const a = i * 2.094, b = a + 2.094, A = [Math.cos(a) * r, Math.sin(a) * r], B = [Math.cos(b) * r, Math.sin(b) * r]; return [[[...A, z0], [...B, z0], [...A, z1], k], [[...B, z0], [...B, z1], [...A, z1], k]] as [number[], number[], number[], [number, number, number]][]; });

export function createInsects() {
  const group = new THREE.Group();
  const mat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { key: 'insect', fresh: 'off' });
  const glass = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.45, depthWrite: false }), { key: 'insect-w', fresh: 'off' });
  // アキアカネ（全長 4 cm、羽を広げて 6 cm）：夏の終わりは橙、秋に赤くなる
  const body = geo([...bar(-0.026, 0.002, 0.0016, [206, 78, 34]), ...bar(0.002, 0.013, 0.0034, [150, 92, 50]), ...bar(0.013, 0.018, 0.0032, [120, 50, 34])]);
  const W: [number, number, number] = [222, 226, 226];
  const wing = geo([1, -1].flatMap((s) => [[[0, 0.003, 0.009], [s * 0.03, 0.003, 0.014], [s * 0.029, 0.003, 0.008], W], [[0, 0.003, 0.004], [s * 0.028, 0.003, 0.003], [s * 0.022, 0.003, -0.005], W]] as [number[], number[], number[], [number, number, number]][]));
  // チョウ（羽を広げて 5 cm。クジャクチョウ・ベニヒカゲのような、茶に橙の斑）
  const BR: [number, number, number] = [88, 52, 34], OR: [number, number, number] = [214, 112, 44];
  const half = geo([[[0, 0, 0.008], [0.026, 0, 0.02], [0.024, 0, 0.002], BR], [[0, 0, 0.006], [0.024, 0, 0.002], [0.004, 0, -0.004], OR], [[0, 0, 0.002], [0.02, 0, 0], [0.013, 0, -0.018], BR], [[0.002, 0, -0.001], [0.013, 0, -0.018], [0.002, 0, -0.012], OR]]);
  const torso = geo(bar(-0.012, 0.011, 0.0018, [44, 34, 28]));
  const mk = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const q = new THREE.InstancedMesh(g, m, n); q.layers.set(LAYER_NEAR); q.frustumCulled = false; q.count = 0; group.add(q); return q; };
  const mBody = mk(body, mat, MAX), mWing = mk(wing, glass, MAX), mHalf = mk(half, mat, MAX * 2), mTorso = mk(torso, mat, MAX);
  let list: Swarm[] = [], T = 0, wait = 0, sig = '';
  const M = new THREE.Matrix4(), N = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), K = new THREE.Vector3(), R = new THREE.Matrix4();
  /** なめらかに動く道：2〜3 秒ごとに止まる所を変える */
  const at = (sw: Swarm, k: number, time: number, step: number, r: number, surf: Y, y0: number, y1: number, o: THREE.Vector3) => {
    const u = time / step + hash2(k, sw.seed, 611), i = Math.floor(u), f = Math.min(1, (u - i) * (sw.kind === 'tonbo' ? 2.2 : 1.05)), e = f * f * (3 - 2 * f);
    const q = (n: number, m: number) => hash2(n, sw.seed * 7 + k, m), c = (m: number) => q(i, m) + (q(i + 1, m) - q(i, m)) * e;
    const x = sw.x + (c(612) - 0.5) * 2 * r, z = sw.z + (c(613) - 0.5) * 2 * r;
    return o.set(x, surf(x, z) + y0 + (y1 - y0) * c(614), z);
  };
  return {
    group,
    update(s: GameState, dt: number, o: { px: number; pz: number; surf: Y; low: boolean; room: boolean }) {
      T += Math.min(dt, 0.1);
      if ((wait -= dt) < 0 || sig !== `${Math.round(o.px / 6)},${Math.round(o.pz / 6)},${s.terrain.rev},${o.low}`) {
        wait = 2; sig = `${Math.round(o.px / 6)},${Math.round(o.pz / 6)},${s.terrain.rev},${o.low}`;
        const doy = gameDoy(s);
        list = o.low || o.room ? [] : swarmsNear(s.terrain, o.px, o.pz, doy, insectsOut(s, doy, airTemp(doy, s.clock, heightAt(s.terrain, o.px, o.pz), s.weather))).sort((a, b) => Math.hypot(a.x - o.px, a.z - o.pz) - Math.hypot(b.x - o.px, b.z - o.pz)).slice(0, 3);
      }
      let d = 0, c = 0;
      if (!o.room) for (const sw of list) for (let k = 0; k < sw.n; k++) {
        if (sw.kind === 'tonbo' && d < MAX) {
          at(sw, k, T, 2.6, 8, o.surf, 0.8, 3.2, P); at(sw, k, T + 0.12, 2.6, 8, o.surf, 0.8, 3.2, K);
          const mv = Math.hypot(K.x - P.x, K.z - P.z), yaw = mv > 0.01 ? Math.atan2(K.x - P.x, K.z - P.z) : hash2(Math.floor(T / 2.6 + hash2(k, sw.seed, 611)), k, 615) * 6;
          E.set(0, yaw, 0.12 * Math.sin(T * 9 + k)); M.compose(P, Q.setFromEuler(E), K.setScalar(1.15));
          mBody.setMatrixAt(d, M); mWing.setMatrixAt(d++, M);
        } else if (sw.kind === 'cho' && c < MAX) {
          at(sw, k, T, 1.7, 4.5, o.surf, 0.15, 0.9, P); at(sw, k, T + 0.1, 1.7, 4.5, o.surf, 0.15, 0.9, K);
          const yaw = Math.atan2(K.x - P.x, K.z - P.z), fl = Math.sin(T * 26 + k * 2), a = 0.35 + 0.95 * fl;
          P.y += 0.035 * Math.sin(T * 13 + k); E.set(0, yaw, 0); M.compose(P, Q.setFromEuler(E), K.setScalar(1.1));
          mTorso.setMatrixAt(c, M);
          mHalf.setMatrixAt(c * 2, N.multiplyMatrices(M, R.makeRotationZ(a))); mHalf.setMatrixAt(c * 2 + 1, N.multiplyMatrices(M, R.makeScale(-1, 1, 1)).multiply(R.makeRotationZ(a)));
          c++;
        }
      }
      mBody.count = mWing.count = d; mTorso.count = c; mHalf.count = c * 2;
      for (const m of [mBody, mWing, mTorso, mHalf]) { m.visible = m.count > 0; if (m.count) m.instanceMatrix.needsUpdate = true; }
    },
    count: () => mBody.count + mTorso.count,
  };
}
