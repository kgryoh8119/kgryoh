// 雪庇・雪渓の割れ目・スノーブリッジ・雪の上の足跡を描く。場所と大きさは sim/snowpack.ts が決める
import * as THREE from 'three';
import { snowAt, type Terrain } from '../sim/terrain.ts';
import { corniceW, crackDims, crackHidden, MIN_W, packOf, type Cornice } from '../sim/snowpack.ts';
import { hash2 } from '../sim/trees.ts';
import type { GameState } from '../sim/state.ts';
import { LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

type Y = (x: number, z: number) => number;
type InNear = (x: number, z: number, m?: number) => boolean;
const SNOW = srgb(238, 242, 249), SHADE = srgb(186, 202, 224), UNDER = srgb(112, 136, 170), ICE = srgb(120, 158, 182), DEEP = srgb(14, 26, 38), HOLLOW = srgb(150, 178, 204);
const MAXP = 2600, REACH = 90;

export function createSnowFx() {
  const group = new THREE.Group();
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }), { key: 'snowfx' });
  const flat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { key: 'snowgap' });
  const mk = (m: THREE.Material) => { const q = new THREE.Mesh(new THREE.BufferGeometry(), m); q.layers.set(LAYER_NEAR); q.frustumCulled = false; q.receiveShadow = true; group.add(q); return q; };
  const lip = mk(mat), gap = mk(flat);
  lip.castShadow = true;
  // 足跡：靴の形のへこみ（底は影の色、縁は明るい）
  const shoe = new THREE.CircleGeometry(1, 10); shoe.rotateX(-Math.PI / 2); shoe.scale(0.062, 1, 0.15);
  const steps = new THREE.InstancedMesh(shoe, patchMaterial(new THREE.MeshStandardMaterial({ color: srgb(128, 146, 176), roughness: 1, transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), { key: 'snowstep' }), MAXP);
  steps.layers.set(LAYER_NEAR); steps.frustumCulled = false; steps.count = 0; steps.renderOrder = 1;
  group.add(steps);

  let sig = '', sx = 1e9, sz = 1e9, printN = -1;

  function geo(P: number[], C: number[], I: number[], n = 3) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, n));
    g.setIndex(I);
    g.computeVertexNormals();
    return g;
  }

  /** 雪庇：断面（背・縁・先・下側のえぐれ）を、となりの雪庇までつなぐ */
  function buildLips(s: GameState, surf: Y, inNear: InNear) {
    const t = s.terrain, P: number[] = [], C: number[] = [], I: number[] = [];
    const list = packOf(t).cornices.map((c, i) => ({ c, i })).filter((q) => !s.snow.gone.has(q.i) && inNear(q.c.x, q.c.z, 14)).map((q) => ({ i: q.i, c: { ...q.c, w: corniceW(q.c, s.snow) } })).filter((q) => q.c.w >= MIN_W);
    const ring = (x: number, z: number, dx: number, dz: number, w: number) => {
      const v = P.length / 3, top = surf(x, z) + 0.2 + 0.1 * w;
      const at = (k: number, y: number, col: THREE.Color) => { P.push(x + dx * k, y, z + dz * k); C.push(col.r, col.g, col.b); };
      // 風上はなだらかに地面へ溶け、先は薄い刃のように張り出して、下はえぐれている
      const g0 = (k: number) => surf(x - dx * k, z - dz * k);
      at(-6, g0(6) - 0.12, SNOW);
      at(-3, Math.max(g0(3) + 0.06, g0(3) * 0.75 + top * 0.25 - 0.12), SNOW);
      at(0, top, SNOW);
      at(w * 0.6, top + 0.02 * w, SNOW);
      at(w, top - 0.07 * w, SNOW);
      at(w * 0.97, top - 0.13 * w - 0.06, SHADE);
      at(w * 0.66, top - 0.24 * w - 0.12, UNDER);
      at(w * 0.34, top - 0.5 * w - 0.2, UNDER);
      const yb = Math.min(top - 0.85 * w - 0.4, surf(x + dx * w * 0.35, z + dz * w * 0.35) + 0.1);
      at(w * 0.3, yb, SHADE);
      at(w * 0.55, Math.min(yb, surf(x + dx * w * 0.55, z + dz * w * 0.55)) - 0.3, SNOW);
      return v;
    };
    const join = (a: number, b: number) => { for (let k = 0; k < 9; k++) I.push(a + k, a + k + 1, b + k, b + k, a + k + 1, b + k + 1); };
    const run = (a: Cornice, b: Cornice | null, side: number) => {
      const n = b ? 6 : 4;
      let prev = -1;
      for (let k = 0; k <= n; k++) {
        const u = k / n;
        let x: number, z: number, dx: number, dz: number, w: number;
        if (b) {
          x = a.x + (b.x - a.x) * u; z = a.z + (b.z - a.z) * u; dx = a.dx + (b.dx - a.dx) * u; dz = a.dz + (b.dz - a.dz) * u;
          const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
          w = (a.w + (b.w - a.w) * u) * (k % n ? 0.62 + 0.7 * hash2(Math.round(x * 2), Math.round(z * 2), 5) : 1);
        } else {
          dx = a.dx; dz = a.dz; x = a.x - dz * side * u * a.half; z = a.z + dx * side * u * a.half;
          w = a.w * Math.sqrt(Math.max(0.01, 1 - u * u));
        }
        const v = ring(x, z, dx, dz, w);
        if (prev >= 0) join(prev, v);
        prev = v;
      }
    };
    for (const { c, i } of list) for (const side of [1, -1]) {
      // その向きで、いちばん近い次の雪庇（稜線がななめでもつながるように、横のずれは少し許す）
      let best: Cornice | null = null, bj = -1, bd = 26;
      for (const q of list) {
        if (q.i === i) continue;
        const rx = q.c.x - c.x, rz = q.c.z - c.z, d = Math.hypot(rx, rz);
        if (d >= bd || (-rx * c.dz + rz * c.dx) * side < d * 0.45 || q.c.dx * c.dx + q.c.dz * c.dz < 0.5) continue;
        best = q.c; bj = q.i; bd = d;
      }
      if (!best) run(c, null, side); else if (bj > i || side > 0) run(c, best, side);
    }
    return geo(P, C, I);
  }

  /** 割れ目：地面に沿う細い帯（縁は青い氷、まん中は暗い）。ブリッジは、沢の両端に口を開けた穴 */
  function buildGaps(s: GameState, surf: Y, inNear: InNear) {
    const P: number[] = [], C: number[] = [], I: number[] = [];
    if (crackHidden(s)) return geo(P, C, I, 4);
    const t = s.terrain;
    const strip = (x: number, z: number, ax: number, az: number, half: number, w: number, seed: number, bend = 1) => {
      const n = 18, prof: [number, number, THREE.Color, number][] = [[-1.6, 0.02, SHADE, 0], [-1, 0.05, SHADE, 0.7], [-0.82, 0.05, ICE, 1], [-0.45, 0.035, DEEP, 1], [0.45, 0.035, DEEP, 1], [0.82, 0.05, ICE, 1], [1, 0.05, SHADE, 0.7], [1.6, 0.02, SHADE, 0]];
      let prev = -1;
      for (let k = 0; k <= n; k++) {
        const u = (k / n) * 2 - 1, ww = (w / 2) * Math.sqrt(Math.max(0.004, 1 - u * u)) * (0.8 + 0.4 * hash2(k, seed, 41)), off = bend * Math.sin(u * 2.6 + seed) * w * 0.55 + (hash2(k, seed, 42) - 0.5) * Math.min(w, 1.2) * 0.22;
        const cx = x + ax * half * u - az * off, cz = z + az * half * u + ax * off, v = P.length / 3;
        for (const [q, up, col, al] of prof) { const px = cx - az * q * ww, pz = cz + ax * q * ww; P.push(px, surf(px, pz) + up, pz); C.push(col.r, col.g, col.b, al); }
        if (prev >= 0) for (let j = 0; j < 7; j++) I.push(prev + j, prev + j + 1, v + j, v + j, prev + j + 1, v + j + 1);
        prev = v;
      }
    };
    const sag = (x: number, z: number, ax: number, az: number, half: number, w: number) => {
      let prev = -1;
      for (let k = 0; k <= 8; k++) {
        const u = (k / 8) * 2 - 1, v = P.length / 3;
        for (const q of [-0.9, 0, 0.9]) { const px = x + ax * half * u - az * q * w * 0.7, pz = z + az * half * u + ax * q * w * 0.7, al = q ? 0 : 0.55 * Math.sqrt(1 - u * u); P.push(px, surf(px, pz) + 0.03, pz); C.push(HOLLOW.r, HOLLOW.g, HOLLOW.b, al); }
        if (prev >= 0) for (let j = 0; j < 2; j++) I.push(prev + j, prev + j + 1, v + j, v + j, prev + j + 1, v + j + 1);
        prev = v;
      }
    };
    const pk = packOf(t);
    pk.cracks.forEach((c0, i) => {
      if (!inNear(c0.x, c0.z, 14)) return;
      const c = { ...c0, ...crackDims(pk, c0, s.snow) };
      if (c.kind !== 'bridge') { strip(c.x, c.z, c.ax, c.az, c.half, c.w, i); return; }
      if (s.snow.goneCrack.has(i)) { strip(c.x, c.z, c.ax, c.az, c.half + 1, c.w * 1.3, i); return; }
      // 橋の部分は、少しくぼんで青く透ける
      sag(c.x, c.z, c.ax, c.az, c.half, c.w);
      for (const e of [-1, 1]) strip(c.x + c.ax * (c.half + 1.6) * e, c.z + c.az * (c.half + 1.6) * e, c.ax, c.az, 1.5, c.w, i + e, 0);
    });
    return geo(P, C, I, 4);
  }

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), N = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), O = new THREE.Vector3(1, 1, 1), H = new THREE.Quaternion();
  function buildSteps(s: GameState, px: number, pz: number, surf: Y, inNear: InNear) {
    const t: Terrain = s.terrain;
    let n = 0;
    const put = (x: number, z: number, a: number, left: boolean, size = 1) => {
      if (n >= MAXP || Math.abs(x - px) > REACH || Math.abs(z - pz) > REACH || !inNear(x, z, 4) || snowAt(t, x, z) < 0.2) return;
      const o = left ? 0.11 : -0.11; x += Math.cos(a) * o; z -= Math.sin(a) * o;
      const y = surf(x, z), e = 0.25;
      N.set(surf(x - e, z) - surf(x + e, z), 2 * e, surf(x, z - e) - surf(x, z + e)).normalize();
      Q.setFromUnitVectors(UP, N).multiply(H.setFromAxisAngle(UP, a));
      steps.setMatrixAt(n++, M.compose(V.set(x, y + 0.025, z), Q, O.set(size, 1, size)));
    };
    const pr = s.snow.prints;
    for (let i = pr.length - 3; i >= 0; i -= 3) put(pr[i], pr[i + 1], pr[i + 2], (i / 3) % 2 === 0, 1.08);
    // 人の踏み跡：登山道と、間違った尾根へそれる跡。消えかけるほど、まばらになる
    if (s.season.id === 'winter' || s.season.id === 'spring') {
      const walkers = (pts: [number, number][], dens: number, seed: number) => {
        let k = 0, carry = 0;
        for (let i = 1; i < pts.length; i++) {
          const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az);
          if (Math.min(Math.abs(ax - px), Math.abs(bx - px)) > REACH + L || Math.min(Math.abs(az - pz), Math.abs(bz - pz)) > REACH + L) { k += Math.round(L / 0.33); continue; }
          const a = Math.atan2(bx - ax, bz - az);
          for (; carry < L; carry += 0.33) {
            k++;
            const r = hash2(k, seed, 51), q = hash2(k, seed, 52);
            if (hash2(Math.floor(k / 14), seed, 53) > dens + 0.25 || r > dens) continue;
            const o = (q - 0.5) * 0.7;
            put(ax + ((bx - ax) * carry) / L + Math.cos(a) * o, az + ((bz - az) * carry) / L - Math.sin(a) * o, (r * 97) % 1 < 0.5 ? a : a + Math.PI, k % 2 === 0);
          }
          carry -= L;
        }
      };
      const tr = s.snow.trace;
      if (tr > 0.05) {
        t.trails.forEach((r, i) => { if (r.pts.some((p) => Math.abs(p.x - px) < REACH + 20 && Math.abs(p.z - pz) < REACH + 20)) walkers(r.pts.map((p) => [p.x, p.z]), tr, i); });
        packOf(t).strays.forEach((q, i) => walkers(q.pts, tr * 0.8, 9000 + i));
      }
    }
    steps.count = n;
    steps.instanceMatrix.needsUpdate = true;
  }

  /** redo：足もとの細かい地形を作り直した */
  function update(s: GameState, px: number, pz: number, surf: Y, inNear: InNear, redo: boolean) {
    const id = s.season.id;
    group.visible = id !== 'autumn';
    if (!group.visible) return;
    const q = s.snow, now = `${id}${s.terrain.region.id}${q.gone.size}/${q.goneCrack.size}/${crackHidden(s)}/${Math.round(q.grow * 8)}/${q.drift.map((d) => Math.round(d * 8)).join('')}/${Math.round(q.open * 25)}`;
    if (redo || now !== sig) {
      sig = now;
      lip.geometry.dispose(); lip.geometry = buildLips(s, surf, inNear);
      gap.geometry.dispose(); gap.geometry = buildGaps(s, surf, inNear);
    }
    const pn = q.prints.length ? Math.round(q.prints[q.prints.length - 3] * 10) + q.prints.length + Math.round(q.trace * 12) * 1e6 : Math.round(q.trace * 12) * 1e6;
    if (redo || pn !== printN || Math.hypot(px - sx, pz - sz) > 20) { printN = pn; sx = px; sz = pz; buildSteps(s, px, pz, surf, inNear); }
  }
  return { group, update };
}
