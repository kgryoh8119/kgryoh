// スズメバチの巣のそばのようす：倒木と、そのまわりを飛ぶハチ（位置・怒りぐあいは sim/hive.ts）。形・数・飛び方は見た目で決めた
import * as THREE from 'three';
import type { GameState } from '../sim/state.ts';
import { LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

const N = 16;
export function createHives() {
  const group = new THREE.Group();
  const vc = (key: string) => patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { key });
  const paint = (g: THREE.BufferGeometry, f: (x: number, y: number, z: number) => [number, number, number]) => {
    const p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const k = srgb(...f(p.getX(i), p.getY(i), p.getZ(i))); c.set([k.r, k.g, k.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  };
  // ハチ：黄と黒のしまの腹・頭・羽（長さ 4 cm。本物のオオスズメバチの働きバチとほぼ同じ大きさ）
  const beeGeo = paint(new THREE.SphereGeometry(0.02, 8, 7).scale(0.42, 0.42, 1), (_x, _y, z) => (z > 0.011 ? [226, 140, 30] : z > 0.001 ? [44, 30, 22] : Math.floor((z + 0.02) / 0.0045) % 2 ? [226, 168, 40] : [40, 28, 20]));
  const bees = new THREE.InstancedMesh(beeGeo, vc('bee'), N);
  const wings = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.052, 0.014).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xd8c8a0, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }), N);
  // 倒木（裂けた幹と、根もとの穴）
  const g = new THREE.CylinderGeometry(0.17, 0.25, 3.2, 20, 26).rotateZ(Math.PI / 2), pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) { const n = Math.sin(pos.getX(i) * 7 + pos.getY(i) * 19) * 0.022; pos.setY(i, pos.getY(i) * (1 + n * 3)); pos.setZ(i, pos.getZ(i) * (1 + n * 2)); }
  g.computeVertexNormals();
  const log = new THREE.Mesh(paint(g, (x, y, z) => { const n = Math.sin(Math.atan2(y, z) * 17 + Math.sin(x * 5) * 1.4) * 13 + Math.sin(x * 31 + y * 40) * 6, m = y > 0.06 && Math.sin(x * 4.1 + 1) + Math.sin(x * 9.7 + z * 14) > 0.35; return m ? [86 + n, 92 + n, 56 + n * 0.6] : [104 + n, 88 + n, 72 + n]; }), vc('hivelog'));
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.085, 14).scale(1.25, 1, 1), new THREE.MeshBasicMaterial({ color: 0x0c0806 }));
  for (const m of [bees, wings, log, hole]) { m.layers.set(LAYER_NEAR); m.frustumCulled = false; group.add(m); }
  log.castShadow = true; log.receiveShadow = true;
  group.visible = false;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), A = new THREE.Vector3(), I = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);
  let t = 0;
  const at = (s: GameState, h: GameState['hives'][0], y0: number, i: number, tt: number, out: THREE.Vector3) => {
    // 半分は巣のまわり、怒ると自分のまわりを飛ぶ
    const p = s.player, me = h.stage === 2 ? i % 4 !== 0 : h.stage === 1 && h.anger > 4 ? i % 3 === 0 : false;
    const w = (h.stage === 2 ? 3.4 : 1.7) * (0.8 + (i % 5) * 0.12), r = me ? 0.55 + (i % 4) * 0.22 : 0.3 + (i % 6) * 0.22;
    const a = tt * w + i * 2.4, b = tt * w * 1.31 + i * 1.7;
    return out.set((me ? p.x : h.x) + Math.cos(a) * r, (me ? p.y + 1.25 : y0 + 0.55) + Math.sin(b) * (me ? 0.45 : 0.35), (me ? p.z : h.z) + Math.sin(a * 0.93 + i) * r);
  };
  return {
    group,
    update(s: GameState, dt: number, surfaceY: (x: number, z: number) => number) {
      const h = s.bugs ? s.hives.find((q) => Math.hypot(q.x - s.player.x, q.z - s.player.z) < 45) : undefined;
      group.visible = !!h && !s.inside;
      if (!h || s.inside) return;
      t += Math.min(dt, 0.05);
      const y0 = surfaceY(h.x, h.z), yaw = Math.atan2(-(s.player.z - h.z), s.player.x - h.x);
      // 斜面に沿って横たわる（両端の地面の高さに合わせる）
      const ry = (h.x * 3.7) % Math.PI, ex = Math.cos(ry) * 1.4, ez = -Math.sin(ry) * 1.4, ya = surfaceY(h.x + ex, h.z + ez), yb = surfaceY(h.x - ex, h.z - ez);
      log.position.set(h.x, (ya + yb) / 2 + 0.15, h.z);
      log.rotation.set(0, ry, Math.atan2(ya - yb, 2.8));
      // 穴は幹の横、歩いてくる側
      const side = Math.sin(-yaw - 0) * Math.cos(ry) + Math.cos(yaw) * Math.sin(ry) > 0 ? 1 : -1;
      A.set(0.35, 0.03, 0.222 * side).applyAxisAngle(UP, ry);
      hole.position.set(h.x + A.x, log.position.y + 0.03 + 0.35 * Math.tan(log.rotation.z), h.z + A.z);
      hole.rotation.set(0, ry + (side > 0 ? 0 : Math.PI), 0);
      const awake = h.stage > 0 || (s.light > 0.2 && s.weather.now.rain < 0.5);
      bees.visible = wings.visible = awake;
      if (awake) for (let i = 0; i < N; i++) {
        at(s, h, y0, i, t, P); at(s, h, y0, i, t + 0.02, A);
        Q.setFromUnitVectors(FWD, A.sub(P).normalize());
        bees.setMatrixAt(i, M.compose(P, Q, I)); P.y += 0.008; wings.setMatrixAt(i, M.compose(P, Q, I));
      }
      bees.instanceMatrix.needsUpdate = wings.instanceMatrix.needsUpdate = true;
    },
  };
}
