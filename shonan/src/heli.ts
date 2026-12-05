// 中継のヘリコプター（よくある小型の報道ヘリの形。特定の会社の色やロゴは使わない）。
// 長さ約 11m・回転翼の直径約 10.7m。+Z が機首。
import * as THREE from 'three';

export interface Heli { g: THREE.Group; spin: (dt: number) => void }

export function makeHeli(body: number, stripe: number): Heli {
  const g = new THREE.Group();
  const lam = (color: number, o: Partial<THREE.MeshLambertMaterialParameters> = {}) => new THREE.MeshLambertMaterial({ color, ...o });
  const mBody = lam(body), mStripe = lam(stripe), mDark = lam(0x22262c), mGlass = lam(0x2a3e52, { emissive: 0x0a1420 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = g) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o;
  };
  // 胴（卵形）と窓
  const cab = add(new THREE.SphereGeometry(1, 20, 14), mBody, 0, 1.6, 0.6); cab.scale.set(1.15, 1.2, 2.3);
  // 窓：胴と同じ卵形の、前と上の部分だけを少し大きく重ねる
  const win = add(new THREE.SphereGeometry(1, 20, 14, Math.PI / 2 - 1.0, 2.0, 0.3, 1.35), mGlass, 0, 1.6, 0.6);
  win.scale.set(1.15 * 1.015, 1.2 * 1.015, 2.3 * 1.015);
  const band = add(new THREE.CylinderGeometry(1.17, 1.17, 0.35, 20, 1, true), mStripe, 0, 1.25, 0.4); band.scale.set(1, 1, 1.9);
  // エンジンの覆いと回転翼の軸
  add(new THREE.BoxGeometry(1.1, 0.6, 2.2), mBody, 0, 2.8, -0.4);
  add(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 8), mDark, 0, 3.3, 0.1);
  // 尾（細くなる筒）・垂直尾翼・水平尾翼
  const boom = add(new THREE.CylinderGeometry(0.18, 0.45, 5.4, 10), mBody, 0, 2.05, -4.3); boom.rotation.x = Math.PI / 2 + 0.06;
  add(new THREE.BoxGeometry(0.1, 1.5, 0.8), mStripe, 0, 2.7, -6.9).rotation.x = -0.35;
  add(new THREE.BoxGeometry(1.8, 0.07, 0.5), mBody, 0, 2.05, -6.2);
  // そり（スキッド）
  for (const x of [-0.95, 0.95]) {
    add(new THREE.BoxGeometry(0.08, 0.08, 3.6), mDark, x, 0.05, 0.6);
    for (const z of [-0.3, 1.5]) add(new THREE.BoxGeometry(0.06, 0.75, 0.06), mDark, x * 0.85, 0.42, z).rotation.z = x > 0 ? 0.25 : -0.25;
  }
  // 機首の下のカメラ（丸い台）
  add(new THREE.SphereGeometry(0.32, 12, 10), mDark, 0, 0.55, 2.35);
  // 主回転翼：羽根 3 枚と、回っているときのうっすらした円
  const rotor = new THREE.Group(); rotor.position.set(0, 3.6, 0.1); g.add(rotor);
  for (let i = 0; i < 3; i++) { const b = add(new THREE.BoxGeometry(0.28, 0.04, 5.3), mDark, 0, 0, 0, rotor); b.geometry.translate(0, 0, 2.65); b.rotation.y = i * Math.PI * 2 / 3; }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(5.35, 40), new THREE.MeshBasicMaterial({ color: 0x30343a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
  disc.rotation.x = -Math.PI / 2; disc.position.set(0, 3.6, 0.1); g.add(disc);
  // 尾の回転翼
  const tail = new THREE.Group(); tail.position.set(0.18, 2.75, -6.95); g.add(tail);
  for (let i = 0; i < 2; i++) add(new THREE.BoxGeometry(0.03, 1.3, 0.14), mDark, 0, 0, 0, tail).rotation.x = i * Math.PI / 2;
  // 赤い点滅灯
  const beacon = add(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 }), 0, 3.15, -1.2);
  let t = 0;
  return {
    g,
    spin(dt: number) {
      t += dt;
      // 本物は毎秒 6 回ほど回る。画面ではコマと揃って止まって見えないよう少しずらす
      rotor.rotation.y -= dt * 23.3; tail.rotation.x += dt * 61;
      beacon.visible = (t % 1.2) < 0.15;
    },
  };
}
