// エビの尻尾（指示書 14-2）：岩・道標・鎖の支柱・小屋の風上の側に、風上へ伸びる氷を付ける。
// 伸び具合は sim/spell.ts、形と並べ方はここで決める（大きさは推定：長さ 5〜45 cm）
import * as THREE from 'three';
import { exposureAt } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { rimeAt } from '../sim/spell.ts';
import { windToward } from '../sim/wind.ts';
import type { GameState } from '../sim/state.ts';
import type { Landmarks } from './landmarks.ts';
import { LAYER_NEAR, patchMaterial } from './shared.ts';

const CAP = 14000, REACH = 46;

/** 1 本の氷：根もとが細く、風上へ向かって羽のように広がる。+z が風上。長さ 1。lay はうろこの数（遠くの物は 2） */
function feather(seed: number, lay = 4): THREE.BufferGeometry {
  const P: number[] = [], C: number[] = [], I: number[] = [];
  for (let q = 0; q < lay; q++) {
    const k = lay === 4 ? q : 1 + q * 2;
    // 重なったうろこ：先へ行くほど大きい
    const z0 = k * 0.19, z1 = z0 + 0.43, w = 0.09 + 0.075 * k + 0.02 * hash2(k, seed, 3), h = 0.05 + 0.03 * k, up = 0.03 * k;
    const b = P.length / 3, c = 0.8 + 0.06 * k;
    const v = (x: number, y: number, z: number, s = 1) => { P.push(x, y, z); C.push(0.9 * c * s, 0.95 * c * s, Math.min(1, 1.02 * c * s)); };
    v(0, up - h * 0.4, z0, 0.8); v(-w, up, z1 - 0.12); v(-w * 0.55, up + h * 0.5, z1); v(0, up + h * 0.2, z1 - 0.07); v(w * 0.6, up + h * 0.4, z1 + 0.03); v(w, up, z1 - 0.1); v(0, up + h, z1 - 0.2); v(0, up - h, z1 - 0.12, 0.72);
    for (const [a, q, r] of [[0, 6, 1], [1, 6, 2], [2, 6, 3], [3, 6, 4], [4, 6, 5], [5, 6, 0], [0, 1, 7], [1, 2, 7], [2, 3, 7], [3, 4, 7], [4, 5, 7], [5, 0, 7]]) I.push(b + a, b + q, b + r);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setIndex(I);
  const f = g.toNonIndexed();
  f.computeVertexNormals();
  return f;
}

export function createRime() {
  const mat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x223040, emissiveIntensity: 0.5 }), { key: 'rime', fresh: 'off' });
  const group = new THREE.Group();
  const kinds = [feather(1), feather(2), feather(1, 2)].map((g, i) => { const m = new THREE.InstancedMesh(g, mat, i < 2 ? CAP / 2 : CAP); m.count = 0; m.frustumCulled = false; m.layers.set(LAYER_NEAR); m.receiveShadow = true; group.add(m); return m; });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), Pp = new THREE.Vector3(), Sc = new THREE.Vector3(), I = new THREE.Matrix4(), N = new THREE.Vector3(), B = new THREE.Box3(), A = new THREE.Vector3(), D = new THREE.Vector3(), F = new THREE.Vector3();
  let sig = '', cx = 1e9, cz = 1e9, n = 0;

  const E1 = new THREE.Vector3(), E2 = new THREE.Vector3(), E3 = new THREE.Vector3();

  return {
    group,
    /** sources：岩を並べた群れ。signs：道標の群れ */
    update(s: GameState, px: number, pz: number, rocks: THREE.Object3D[], signs: THREE.Object3D, crops: Landmarks['crops'], trail: THREE.Mesh, redo: boolean, frosty: Landmarks['frosty'] = []) {
      const amt = rimeAt(s, s.player.y, 1), key = `${s.season.id}|${Math.round(amt * 8)}|${signs.children.length}`;
      if (!redo && key === sig && Math.hypot(px - cx, pz - cz) < 14) return;
      sig = key; cx = px; cz = pz; n = 0;
      for (const m of kinds) m.count = 0;
      if (amt < 0.06) return;
      const t = s.terrain, lite = t.region.id === 'kisokoma'; // 遠くの氷を簡単な形にするのは、社の氷が加わる中央アルプスだけ
      // 冬の決まった向きの風（北西から）の風上
      const to = windToward('snow', 'winter'), ux = -Math.sin(to), uz = -Math.cos(to), yaw = Math.atan2(ux, uz);
      const put = (x: number, y: number, z: number, len: number) => {
        const m = kinds[lite && (x - px) ** 2 + (z - pz) ** 2 > 100 ? 2 : n & 1];
        if (m.count >= m.instanceMatrix.count) return;
        const a = hash2(Math.round(x * 40), Math.round(z * 40), Math.round(y * 40) & 63), b = hash2(Math.round(z * 40), Math.round(x * 40), 7 + (Math.round(y * 30) & 63));
        E.set((a - 0.5) * 0.5 - 0.06, yaw + (b - 0.5) * 0.5, (a - 0.5) * 1.6, 'YXZ');
        const L = len * (0.55 + 0.75 * b);
        m.setMatrixAt(m.count++, M.compose(Pp.set(x, y, z), Q.setFromEuler(E), Sc.set(L * 1.25, L * 1.1, L)));
        n++;
      };
      // 道標：柱と板の風上の側
      for (const g of signs.children) {
        if (Math.hypot(g.position.x - px, g.position.z - pz) > REACH) continue;
        const k = rimeAt(s, g.position.y, exposureAt(t, g.position.x, g.position.z));
        if (k < 0.06) continue;
        g.updateMatrixWorld(true);
        g.traverse((o) => {
          const q = o as THREE.Mesh;
          if (!q.isMesh || !(q.geometry instanceof THREE.BoxGeometry)) return;
          if (!q.geometry.boundingBox) q.geometry.computeBoundingBox();
          B.copy(q.geometry.boundingBox!);
          const dx = B.max.x - B.min.x, dy = B.max.y - B.min.y, dz = B.max.z - B.min.z, cnt = Math.min(90, Math.ceil(Math.max(dx, dy, dz) / 0.05) * (dy > 0.15 && dx > 0.3 ? 3 : 1));
          for (let i = 0; i < cnt; i++) {
            const u = hash2(i, Math.round(g.position.x), 11), v = hash2(i, Math.round(g.position.z), 12), w = hash2(i, cnt, 13);
            N.set(B.min.x + dx * u, B.min.y + dy * v, B.min.z + dz * w).applyMatrix4(q.matrixWorld);
            // 箱の中心から風上の側へ寄せる
            const half = Math.max(0.03, Math.min(dx, dz) / 2);
            put(N.x + ux * half * 0.7, N.y, N.z + uz * half * 0.7, 0.3 * k);
          }
        });
      }
      // 鎖の支柱
      for (const p of t.chainPosts ?? []) {
        if (Math.hypot(p[0] - px, p[2] - pz) > REACH) continue;
        const k = rimeAt(s, p[1], exposureAt(t, p[0], p[2]));
        for (let i = 0; i < 12; i++) put(p[0] + ux * 0.015, p[1] - 0.72 + 0.06 * i, p[2] + uz * 0.015, 0.24 * k);
      }
      // 小屋：風上を向いた壁の角と軒
      for (const h of t.huts) {
        if (Math.hypot(h.x - px, h.z - pz) > REACH + 20) continue;
        const k = rimeAt(s, h.y, Math.max(0.35, exposureAt(t, h.x, h.z))), cs = Math.cos(h.rot), sn = Math.sin(h.rot);
        if (k < 0.06) continue;
        for (const [nx, nz, half, span] of [[cs, -sn, h.hw, h.hd], [-cs, sn, h.hw, h.hd], [sn, cs, h.hd, h.hw], [-sn, -cs, h.hd, h.hw]]) {
          const face = nx * ux + nz * uz;
          if (face < 0.35) continue;
          const num = Math.min(260, Math.round(span * 2 * 9));
          for (let i = 0; i < num; i++) {
            const a = (hash2(i, Math.round(h.x), 21) * 2 - 1) * span, b = hash2(i, Math.round(h.z), 22);
            // 端と軒に多い
            const edge = i % 3 === 0, al = edge ? Math.sign(a) * span * (0.96 + 0.04 * b) : a, y = h.floor + h.height * (i % 3 === 1 ? 0.93 + 0.07 * b : 0.15 + 0.85 * b);
            put(h.x + nx * half - nz * al, y, h.z + nz * half + nx * al, 0.34 * k * face);
          }
        }
      }
      // 岩：面 A-D-F の本当の向きが風上なら、その中の 1 点に付ける
      const onFace = (i: number, j: number, k: number, ground = false) => {
        N.copy(D).sub(A).cross(Pp.copy(F).sub(A)).normalize();
        if (ground && N.y < 0) N.negate();
        const face = N.x * ux + N.z * uz;
        if (face < 0.02) return;
        let u = hash2(j, i, 32), v = hash2(j, i, 33);
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        Pp.copy(A).addScaledVector(D.sub(A), u).addScaledVector(F.sub(A), v);
        put(Pp.x, Pp.y, Pp.z, (0.22 + 0.42 * face) * k);
      };
      // 登山道の岩場の面（雪の色の面は除く）
      const tp = trail.geometry.getAttribute('position'), tc = trail.geometry.getAttribute('color'), ti = trail.geometry.index;
      if (tp && tc) for (let f = 0, m = ti ? ti.count : tp.count; f + 2 < m; f += 3) {
        const a = ti ? ti.getX(f) : f, dx = tp.getX(a) - px, dz = tp.getZ(a) - pz;
        if (dx * dx + dz * dz > 330 || Math.min(tc.getX(a), tc.getY(a), tc.getZ(a)) > 0.5) continue;
        A.fromBufferAttribute(tp, a); D.fromBufferAttribute(tp, ti ? ti.getX(f + 1) : f + 1); F.fromBufferAttribute(tp, ti ? ti.getX(f + 2) : f + 2);
        N.copy(D).sub(A).cross(Pp.copy(F).sub(A));
        const area = N.length() / 2;
        if (area < 1e-5 || Math.abs(N.y) / (area * 2) > 0.9) continue;
        const k = rimeAt(s, A.y, 1), want = Math.min(24, area * (dx * dx + dz * dz < 100 ? 130 : 60)), num = Math.floor(want) + (hash2(f, 5, 41) < want % 1 ? 1 : 0);
        for (let j = 0; j < num; j++) { onFace(f, j, k * 0.9, true); A.fromBufferAttribute(tp, a); D.fromBufferAttribute(tp, ti ? ti.getX(f + 1) : f + 1); F.fromBufferAttribute(tp, ti ? ti.getX(f + 2) : f + 2); }
      }
      // 鳥居・社・標柱・玉垣（中央アルプスの稜線）：風上を向いた面に、広さに合わせて
      const mp = crops.mesh.geometry.getAttribute('position'), mi = crops.mesh.geometry.index;
      // 数は 1,700 本まで（近い物から）。1 本を大きくして、見える白さは保つ
      const lim = Math.min(CAP * 0.7, n + 1700), n0 = n;
      if (mp && mi) for (const o of [...frosty].sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz))) {
        const d = Math.hypot(o.x - px, o.z - pz);
        if (d > REACH || n >= lim) continue;
        const k = rimeAt(s, s.player.y, exposureAt(t, o.x, o.z)), den = d < 18 ? 55 : 14;
        if (k < 0.06) continue;
        for (let f = o.from; f + 2 < o.to && n < lim; f += 3) {
          E1.fromBufferAttribute(mp, mi.getX(f)); E2.fromBufferAttribute(mp, mi.getX(f + 1)); E3.fromBufferAttribute(mp, mi.getX(f + 2));
          N.copy(E2).sub(E1).cross(Pp.copy(E3).sub(E1));
          const ar = N.length() / 2, face = (N.x * ux + N.z * uz) / Math.max(1e-9, ar * 2);
          if (ar < 1e-5 || face < 0.25) continue;
          const want = Math.min(180, ar * den), num = Math.floor(want) + (hash2(f, 5, 43) < want % 1 ? 1 : 0);
          for (let j = 0; j < num; j++) { A.copy(E1); D.copy(E2); F.copy(E3); onFace(f, j, k * (d < 18 ? 1.05 : 1.4)); }
        }
      }
      const lim0 = n > n0 ? Math.max(n + 800, 3200) : 0;
      // 稜線の岩・道のまわりの石・岩壁の岩：近い物から
      const cp = crops.mesh.geometry.getAttribute('position'), ci = crops.mesh.geometry.index;
      const todo: { d: number; q: THREE.InstancedMesh | null; i: number }[] = [];
      if (cp && ci) crops.list.forEach((c, i) => { const d = Math.hypot(c.x - px, c.z - pz); if (d < 34) todo.push({ d, q: null, i }); });
      for (const root of rocks) root.traverse((o) => {
        const q = o as THREE.InstancedMesh;
        if (!q.isInstancedMesh || !q.visible) return;
        const e = q.instanceMatrix.array;
        for (let i = 0; i < q.count; i++) { const d = Math.hypot(e[i * 16 + 12] - px, e[i * 16 + 14] - pz); if (d < 34) todo.push({ d, q, i }); }
      });
      todo.sort((p, q) => p.d - q.d);
      for (const { d, q, i } of todo) {
        if (n >= CAP) break;
        // 社や鳥居のある所では、遠い岩の氷を減らして、全部の数を増やさない
        if (lim0 && n > lim0) break;
        if (!q) {
          const c = crops.list[i], k = rimeAt(s, s.player.y, exposureAt(t, c.x, c.z)), tries = Math.min(d < 16 ? 160 : 40, (d < 16 ? 60 : 16) * c.s);
          for (let j = 0; j < tries; j++) {
            const f = c.from + 3 * Math.floor(hash2(i, j, 31) * (crops.len / 3));
            A.fromBufferAttribute(cp, ci!.getX(f)); D.fromBufferAttribute(cp, ci!.getX(f + 1)); F.fromBufferAttribute(cp, ci!.getX(f + 2));
            onFace(i, j, k);
          }
          continue;
        }
        q.getMatrixAt(i, I);
        const k = rimeAt(s, I.elements[13], exposureAt(t, I.elements[12], I.elements[14]));
        if (k < 0.08) continue;
        const pos = q.geometry.getAttribute('position'), ix = q.geometry.index;
        const size = Math.cbrt(Math.abs(I.determinant())), tries = Math.round(Math.min(d < 14 ? 220 : 50, (d < 14 ? 60 : 16) * size * size));
        for (let j = 0; j < tries; j++) {
          const f = 3 * Math.floor(hash2(i, j, 31) * ((ix ? ix.count : pos.count) / 3)), vi = (e: number) => (ix ? ix.getX(f + e) : f + e);
          A.fromBufferAttribute(pos, vi(0)).applyMatrix4(I); D.fromBufferAttribute(pos, vi(1)).applyMatrix4(I); F.fromBufferAttribute(pos, vi(2)).applyMatrix4(I);
          onFace(i, j, k);
        }
      }
      for (const m of kinds) m.instanceMatrix.needsUpdate = true;
    },
  };
}
