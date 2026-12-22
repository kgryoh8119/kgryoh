// 小槍（sim/koyari.ts）の見た目：残置の支点（ハーケンと捨て縄）と、結んでいるロープ
import * as THREE from 'three';
import { koyariRail, railAt, type Rail } from '../sim/koyari.ts';
import type { GameState } from '../sim/state.ts';
import type { Terrain } from '../sim/terrain.ts';

const N = 22;
export function createKoyari(t: Terrain): { root: THREE.Group; update(s: GameState | null, me: THREE.Vector3 | null, leader: THREE.Vector3 | null): void } {
  const root = new THREE.Group(), r = koyariRail(t);
  if (!r) return { root, update() { /* 槍ヶ岳のない地図 */ } };
  const iron = new THREE.MeshStandardMaterial({ color: 0x6d5a4a, roughness: 0.7, metalness: 0.5 }), cord = new THREE.MeshStandardMaterial({ color: 0xb8623a, roughness: 1 });
  const ring = new THREE.TorusGeometry(0.035, 0.008, 6, 12), pin = new THREE.BoxGeometry(0.02, 0.02, 0.12), loop = new THREE.TorusGeometry(0.13, 0.007, 5, 18);
  // 支点：取り付き・下の段・頂上（頂上は懸垂下降の支点）。岩の側に打つ
  for (const u of [r.foot + 0.6, r.ledge + 0.9, r.upLen - 1.2]) {
    const q = railAt(r.up, u), g = new THREE.Group();
    for (const d of [-0.22, 0.18]) {
      const p = new THREE.Mesh(pin, iron), o = new THREE.Mesh(ring, iron);
      p.position.set(d, 0, 0); o.position.set(d, -0.03, -0.07); g.add(p, o);
    }
    const c = new THREE.Mesh(loop, cord); c.scale.set(1.5, 1.1, 1); c.position.set(-0.02, -0.14, -0.08); g.add(c);
    g.position.set(q.x - q.dz * 0.45, q.y + 0.55, q.z + q.dx * 0.45); g.rotation.y = Math.atan2(q.dx, q.dz);
    root.add(g);
  }
  // ロープ：動くので、点だけ書きかえる細い筒（断面は 4 角）
  const pos = new Float32Array((N + 1) * 4 * 3), idx: number[] = [];
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + ((k + 1) % 4); idx.push(a, a + 4, b, b, a + 4, b + 4); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
  const rope = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x2f7fd0, roughness: 0.8, side: THREE.DoubleSide }));
  rope.frustumCulled = false; rope.visible = false;
  root.add(rope);
  const line = (pts: THREE.Vector3[]) => {
    const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), v = new THREE.Vector3(), R = 0.011;
    for (let i = 0; i <= N; i++) {
      c.getPoint(i / N, v);
      for (let k = 0; k < 4; k++) { const o = (i * 4 + k) * 3; pos[o] = v.x + (k === 0 ? R : k === 2 ? -R : 0); pos[o + 1] = v.y + (k % 2 ? 0 : R * 0.3); pos[o + 2] = v.z + (k === 1 ? R : k === 3 ? -R : 0); }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  };
  return {
    root,
    update(s, me, leader) {
      const k = s?.koyari;
      rope.visible = !!k && !!me && (k.stage === 'up' || k.stage === 'down' || k.stage === 'top');
      if (!rope.visible) return;
      const waist = me!.clone().setY(me!.y + 0.98);
      if (k!.stage === 'down') line(rappelLine(r, k!.u, waist));
      else if (leader) {
        const a = leader.clone().setY(leader.y + 0.95), mid = a.clone().add(waist).multiplyScalar(0.5);
        // 上の人との間の岩に埋まらないように、途中の点は壁の線より少し外を通す
        if (k!.stage === 'up') { const e = k!.u < r.ledge - 0.5 ? r.ledge : r.upLen, q = railAt(r.up, (k!.u + e) / 2); mid.set(q.x - q.dx * 0.35, Math.max(mid.y, q.y + 0.5), q.z - q.dz * 0.35); } else mid.y -= 0.35;
        line([waist, mid, a]);
      }
    },
  };
}
/** 懸垂下降のロープ：頂上の支点から、体の下降器を通って、壁に沿って下へ垂れる */
function rappelLine(r: Rail, u: number, waist: THREE.Vector3): THREE.Vector3[] {
  const on = (v: number, h: number) => { const q = railAt(r.down, v); return new THREE.Vector3(q.x + q.dx * 0.12, q.y + h, q.z + q.dz * 0.12); };
  const top = on(0.2, 0.25), out = [top];
  if (u > 3) out.push(on(u * 0.5, 0.45));
  out.push(waist);
  const left = r.downLen - u;
  if (left > 1.5) out.push(on(u + left * 0.35, 0.2), on(u + left * 0.7, 0.12), on(r.downLen, 0.06));
  return out.length > 2 ? out : [...out, on(r.downLen, 0.06)];
}
