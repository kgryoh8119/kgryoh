// 登山者の簡単な模型（赤いジャケット・ザック・ヘルメット・ピッケル）と、ビバーク用のツェルト
import * as THREE from 'three';
import type { GameState } from '../sim/state.ts';
import { has, packLiters } from '../sim/gear.ts';
import { gradAt } from '../sim/terrain.ts';

export interface Hiker {
  root: THREE.Group;
  sync(s: GameState, dt: number): void;
  setGear(s: GameState): void;
}

export function createHiker(): Hiker {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const mat = (c: number, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const jacket = mat(0xc8322b, 0.7);
  const pants = mat(0x2d3440);
  const skin = mat(0xe2b48c);
  const packMat = mat(0x2f5f8a);

  const legGeo = new THREE.BoxGeometry(0.16, 0.8, 0.18);
  legGeo.translate(0, -0.4, 0);
  const legL = new THREE.Mesh(legGeo, pants), legR = new THREE.Mesh(legGeo, pants);
  legL.position.set(-0.11, 0.85, 0);
  legR.position.set(0.11, 0.85, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.62, 0.28), jacket);
  torso.position.y = 1.16;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), skin);
  head.position.y = 1.6;
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xf2c200, 0.5));
  helmet.position.y = 1.62;
  const armGeo = new THREE.BoxGeometry(0.12, 0.6, 0.14);
  armGeo.translate(0, -0.3, 0);
  const armL = new THREE.Mesh(armGeo, jacket), armR = new THREE.Mesh(armGeo, jacket);
  armL.position.set(-0.29, 1.44, 0);
  armR.position.set(0.29, 1.44, 0);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.6, 0.25), packMat);
  pack.position.set(0, 1.2, -0.26);
  const axe = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.65, 6), mat(0x333333, 0.4));
  const adze = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.03), mat(0x999999, 0.3));
  adze.position.y = 0.32;
  axe.add(shaft, adze);
  axe.position.set(0.12, 1.25, -0.4);
  axe.rotation.z = 0.3;
  body.add(legL, legR, torso, head, helmet, armL, armR, pack, axe);
  body.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });

  // ビバーク用のツェルト（オレンジの三角屋根）
  const tsuelt = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 2.1, 3, 1, false), mat(0xf07a1a, 0.9));
  tsuelt.rotation.z = Math.PI / 2;
  tsuelt.rotation.y = Math.PI / 2;
  tsuelt.position.y = 0.45;
  tsuelt.scale.set(1, 1, 0.8);
  tsuelt.castShadow = true;
  tsuelt.visible = false;
  root.add(tsuelt);

  let phase = 0;
  let tilt = 0;

  return {
    root,
    setGear(s) {
      helmet.visible = has(s.gear, 'helmet');
      axe.visible = has(s.gear, 'axe');
      const L = packLiters(s.gear);
      const k = 0.6 + Math.min(1.2, L / 30);
      pack.scale.set(1, k, 0.8 + L / 60);
      pack.position.y = 1.15 + 0.15 * (k - 1);
      tsuelt.material = mat(has(s.gear, 'tent') ? 0x3a8f3a : 0xf07a1a, 0.9);
    },
    sync(s, dt) {
      const p = s.player;
      root.position.set(p.x, p.y, p.z);
      root.rotation.y = p.heading;
      const sliding = p.mode === 'slide';
      const lying = sliding || p.mode === 'down' || p.mode === 'dead';
      const biv = p.mode === 'bivouac';
      tsuelt.visible = biv;
      body.visible = !biv;
      // 歩く足どり
      if (p.moving) phase += Math.min(12, p.speed * 2.2) * dt;
      const swing = p.moving ? Math.sin(phase) * Math.min(0.7, 0.25 + p.speed * 0.08) : 0;
      legL.rotation.x = swing;
      legR.rotation.x = -swing;
      armL.rotation.x = -swing * 0.8;
      armR.rotation.x = swing * 0.8;
      if (sliding) {
        armL.rotation.x = armR.rotation.x = -2.6;
      }
      // しゃがむ・倒れる
      const crouch = p.careful && !lying ? 0.7 : p.mode === 'treat' ? 0.6 : 1;
      body.scale.y += (crouch - body.scale.y) * Math.min(1, dt * 8);
      let want = lying ? -1.35 : 0;
      if (sliding) {
        // 斜面の向きに合わせて寝る
        const [gx, gz] = gradAt(s.terrain, p.x, p.z);
        want = -1.3 + Math.min(0.5, Math.hypot(gx, gz) * 0.2);
      }
      tilt += (want - tilt) * Math.min(1, dt * 6);
      body.rotation.x = tilt;
      body.position.y = lying ? 0.25 : 0;
    },
  };
}
