// ヘリコプターの形：丸い胴と窓・エンジンの覆い・細い尾・尾翼・スキッド（そり）・4 枚の主回転翼と尾の回転翼・点滅灯。
//   救助：赤い胴に白い帯、右のドアの上にホイスト（巻き上げ機）の腕、機首の下に探照灯。
//   荷揚げ：白い胴に青い腹と帯、お腹にフック（長い吊り索で荷を吊る）。
// 吊っている物（網に入れた荷・ごみの袋）と、ヘリポートに置いた荷・段ボール箱もここで作る。
// 実在の会社や団体の名前・塗り分けは使わない（よくある形のヘリ）
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { patchMaterial } from './shared.ts';
import { HOIST_ARM, LINE, BAG_OFF, type Heli, type HeliPose } from '../sim/heli.ts';

type Paint = (x: number, y: number, z: number) => number;

function paint(g: THREE.BufferGeometry, f: Paint | number) {
  const pos = g.attributes.position, n = pos.count, col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    c.setHex(typeof f === 'number' ? f : f(pos.getX(i), pos.getY(i), pos.getZ(i)));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}
const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)), false)!;
const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);

/** 2 点を結ぶ管 */
function tube(a: [number, number, number], b: [number, number, number], r: number, rb = r, seg = 8) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const len = va.distanceTo(vb);
  const g = new THREE.CylinderGeometry(rb, r, len, seg, 1);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
  g.applyQuaternion(q);
  g.translate(...a);
  return g;
}

let hardMat: THREE.MeshStandardMaterial | null = null, glassMat: THREE.MeshStandardMaterial | null = null;
let bladeMat: THREE.MeshStandardMaterial | null = null, discMat: THREE.MeshBasicMaterial | null = null;
let lineMat: THREE.LineBasicMaterial | null = null;
function mats() {
  hardMat ??= patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.15 }), { key: 'heli-hard' });
  glassMat ??= patchMaterial(new THREE.MeshStandardMaterial({ color: 0x1b2633, roughness: 0.08, metalness: 0.6 }), { key: 'heli-glass' });
  bladeMat ??= patchMaterial(new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.6, transparent: true, opacity: 0.55, depthWrite: false }), { key: 'heli-blade' });
  discMat ??= patchMaterial(new THREE.MeshBasicMaterial({ color: 0x3a3d40, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }), { key: 'heli-disc' });
  lineMat ??= new THREE.LineBasicMaterial({ color: 0x2a2a2a });
  return { hard: hardMat, glass: glassMat, blade: bladeMat, disc: discMat, line: lineMat };
}

const RED = 0xc4201c, WHITE = 0xeeeeea, BLUE = 0x1d4a92, GRAY = 0x6b7076, DARK = 0x2a2d31, ORANGE = 0xe8781c;

/** 胴体（機首が +z、スキッドの下が y = 0） */
function bodyGeo(kind: 'supply' | 'rescue') {
  // 胴の断面の半径（z に沿って）：機首から尾の付け根まで
  const prof: [number, number][] = [[0.04, 2.75], [0.42, 2.6], [0.7, 2.25], [0.86, 1.6], [0.9, 0.8], [0.9, -0.2], [0.82, -0.9], [0.6, -1.5], [0.38, -2.0], [0.3, -2.2]];
  const lathe = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), 18);
  // 回転軸（y）を前後（z）に向け、少し平たく・お腹を平らに
  lathe.rotateX(Math.PI / 2);
  const pos = lathe.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let y = pos.getY(i);
    const z = -pos.getZ(i);
    if (y < -0.45) y = -0.45 + (y + 0.45) * 0.35;
    pos.setXYZ(i, pos.getX(i) * 0.98, y * 1.02 + 1.4, z);
  }
  lathe.computeVertexNormals();
  const parts: THREE.BufferGeometry[] = [lathe];
  // エンジンの覆い
  parts.push(at(new RoundedBoxGeometry(0.95, 0.55, 2.3, 3, 0.2), 0, 2.32, -0.35));
  // 回転翼の軸
  parts.push(tube([0, 2.5, 0.15], [0, 3.02, 0.15], 0.1));
  // 尾（細くなっていく）
  parts.push(tube([0, 1.62, -1.9], [0, 1.98, -6.7], 0.34, 0.16, 10));
  // 水平尾翼・垂直尾翼
  parts.push(at(new THREE.BoxGeometry(2.1, 0.06, 0.48), 0, 1.92, -5.7));
  for (const s of [-1, 1]) parts.push(at(new THREE.BoxGeometry(0.05, 0.42, 0.42), s * 1.05, 1.98, -5.72));
  const fin = new THREE.BoxGeometry(0.08, 1.35, 0.85);
  fin.rotateX(-0.38);
  parts.push(at(fin, 0, 2.55, -6.75));
  const fin2 = new THREE.BoxGeometry(0.07, 0.5, 0.5);
  fin2.rotateX(0.3);
  parts.push(at(fin2, 0, 1.55, -6.6));
  // 尾の回転翼の軸受け
  parts.push(tube([0, 2.62, -6.95], [0.22, 2.62, -6.95], 0.09));
  // スキッド（そり）と脚
  for (const s of [-1, 1]) {
    parts.push(tube([s * 1.08, 0.06, -1.3], [s * 1.08, 0.06, 1.7], 0.05));
    parts.push(tube([s * 1.08, 0.06, 1.7], [s * 1.08, 0.32, 2.05], 0.05));
    parts.push(tube([s * 1.08, 0.06, 1.05], [s * 0.62, 0.95, 1.0], 0.045));
    parts.push(tube([s * 1.08, 0.06, -0.75], [s * 0.62, 0.95, -0.8], 0.045));
  }
  // アンテナ・ステップ
  parts.push(at(new THREE.BoxGeometry(0.04, 0.35, 0.18), 0, 0.85, -1.4));
  for (const s of [-1, 1]) parts.push(at(new THREE.BoxGeometry(0.3, 0.04, 0.5), s * 1.0, 0.55, 0.9));
  if (kind === 'rescue') {
    // ホイストの腕（右のドアの上）と巻き上げ機、探照灯
    parts.push(at(new RoundedBoxGeometry(0.5, 0.32, 0.6, 2, 0.08), 0.92, HOIST_ARM + 0.1, 1.0));
    parts.push(tube([0.9, HOIST_ARM + 0.05, 1.0], [1.5, HOIST_ARM + 0.05, 1.0], 0.07));
    parts.push(at(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 10).rotateZ(Math.PI / 2), 1.5, HOIST_ARM - 0.02, 1.0));
    parts.push(at(new THREE.CylinderGeometry(0.16, 0.12, 0.22, 10), 0, 0.72, 2.0));
  } else {
    // お腹のフック
    parts.push(at(new THREE.BoxGeometry(0.25, 0.3, 0.25), 0, 0.62, 0.15));
  }
  const red = kind === 'rescue';
  const g = merge(parts.map((p) => paint(p, (x, y, z) => {
    // スキッド・脚・軸・アンテナは灰色
    if (y < 0.98 && (Math.abs(x) > 0.92 || (Math.abs(x) > 0.55 && y < 0.95 && y > 0.1 && Math.abs(z - 0.1) > 0.7))) return GRAY;
    if (y > 2.45 && Math.abs(x) < 0.15 && Math.abs(z - 0.15) < 0.15) return DARK;
    if (red) {
      // 赤い胴に白い帯（胴の横と尾）、尾の先は白
      if (z < -6.2) return WHITE;
      if (y > 1.05 && y < 1.32 && z > -6.2) return WHITE;
      if (y < 0.9) return WHITE;
      return RED;
    }
    // 白い胴に青いお腹と帯、尾翼にオレンジ
    if (z < -6.2 && y > 2.1) return ORANGE;
    if (y < 1.0) return BLUE;
    if (y > 1.18 && y < 1.34) return BLUE;
    return WHITE;
  })));
  g.computeVertexNormals();
  return g;
}

/** 窓（機首の大きなガラスと横の窓） */
function glassGeo() {
  const nose = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
  nose.rotateX(Math.PI / 2 - 0.35);
  nose.scale(0.74, 0.62, 0.95);
  nose.translate(0, 1.62, 1.72);
  const parts: THREE.BufferGeometry[] = [nose];
  for (const s of [-1, 1]) {
    parts.push(at(new THREE.BoxGeometry(0.03, 0.5, 0.75), s * 0.88, 1.7, 1.0));
    parts.push(at(new THREE.BoxGeometry(0.03, 0.45, 0.6), s * 0.88, 1.68, 0.05));
  }
  const g = merge(parts);
  g.deleteAttribute('uv');
  return g;
}

/** 網に入れた荷（荷揚げ：米・飲み物・ガス） */
function cargoGeo() {
  const parts: THREE.BufferGeometry[] = [];
  const net = new THREE.SphereGeometry(0.85, 12, 9);
  net.scale(1, 0.72, 1);
  net.translate(0, 0.65, 0);
  parts.push(paint(net, (x, y, z) => ((Math.floor((x + 2) * 4) + Math.floor((z + 2) * 4) + Math.floor(y * 4)) % 2 ? 0x3e5a2c : 0x5d7c3c)));
  // 吊り具の 4 本の索
  for (const [x, z] of [[0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]]) parts.push(paint(tube([x, 0.9, z], [0, 1.25, 0], 0.02), 0x8a8a7a));
  return merge(parts);
}
/** ごみ・空き缶の袋（帰りに吊って下ろす） */
function bagsGeo() {
  const parts: THREE.BufferGeometry[] = [];
  const pts: [number, number, number, number][] = [[0, 0.35, 0, 0.42], [0.55, 0.32, 0.2, 0.36], [-0.5, 0.3, 0.25, 0.34], [0.1, 0.3, -0.5, 0.35], [0.1, 0.8, 0.05, 0.33]];
  pts.forEach(([x, y, z, r], i) => {
    const b = new THREE.SphereGeometry(r, 9, 7);
    b.scale(1, 1.05, 0.95);
    parts.push(paint(at(b, x, y, z), i % 2 ? 0xdfe6ec : 0x6e9ccf));
  });
  for (const [x, z] of [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) parts.push(paint(tube([x, 0.5, z], [0, 1.25, 0], 0.02), 0x8a8a7a));
  return merge(parts);
}
/** 段ボール箱（着陸して下ろした荷） */
function boxesGeo() {
  const parts: THREE.BufferGeometry[] = [];
  const b: [number, number, number, number, number, number][] = [[0, 0.2, 0, 0.6, 0.4, 0.45], [0.65, 0.2, 0.05, 0.55, 0.4, 0.45], [0.3, 0.6, 0, 0.6, 0.4, 0.45], [-0.6, 0.15, 0.3, 0.5, 0.3, 0.4], [-0.05, 0.25, 0.75, 0.7, 0.5, 0.5]];
  b.forEach(([x, y, z, w, h, d], i) => parts.push(paint(at(new THREE.BoxGeometry(w, h, d), x, y, z), i === 4 ? 0xd4b020 : 0xb88a55)));
  return merge(parts);
}

export interface HeliView {
  root: THREE.Group;
  /** ヘリポートの上に置く物（ワールドの位置） */
  ground: THREE.Group;
  update(pose: HeliPose, h: Heli, groundY: number, dt: number, time: number): void;
  /** 吊り具（ホイスト・吊り索）の先のワールド位置 */
  hook(out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}

export function createHeli(kind: 'supply' | 'rescue'): HeliView {
  const m = mats();
  const root = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo(kind), m.hard);
  body.castShadow = true;
  const glass = new THREE.Mesh(glassGeo(), m.glass);
  root.add(body, glass);
  // 主回転翼（4 枚）と、速く回っているときの円盤
  const rotor = new THREE.Group();
  rotor.position.set(0, 3.08, 0.15);
  const bl: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) {
    const b = new THREE.BoxGeometry(0.3, 0.04, 5.4);
    b.translate(0, 0, 2.95);
    b.rotateY((k * Math.PI) / 2);
    bl.push(b);
  }
  const blades = new THREE.Mesh(merge(bl), m.blade);
  const hub = new THREE.Mesh(paint(new THREE.CylinderGeometry(0.3, 0.26, 0.22, 12), DARK), m.hard);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(5.6, 40).rotateX(-Math.PI / 2), m.disc);
  rotor.add(blades, hub, disc);
  // 尾の回転翼（2 枚、横向きの軸で回る）
  const tail = new THREE.Group();
  tail.position.set(0.26, 2.62, -6.95);
  const tb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.4, 0.14), m.blade);
  tail.add(tb);
  root.add(rotor, tail);
  // 点滅灯（尾の上の赤・お腹の赤・尾の先の白）
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
  const strobeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), beaconMat);
  b1.position.set(0, 3.2, -6.95);
  const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), beaconMat);
  b2.position.set(0, 0.85, 0.3);
  const st = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), strobeMat);
  st.position.set(0, 2.0, -7.0);
  root.add(b1, b2, st);
  // 吊り索・ワイヤー
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const line = new THREE.Line(lineGeo, m.line);
  line.frustumCulled = false;
  const cargo = new THREE.Mesh(cargoGeo(), m.hard);
  const bags = new THREE.Mesh(bagsGeo(), m.hard);
  cargo.castShadow = bags.castShadow = true;
  const hookObj = new THREE.Group();
  hookObj.add(cargo, bags);
  // ヘリポートに置く物
  const ground = new THREE.Group();
  const padCargo = new THREE.Mesh(cargoGeo(), m.hard);
  const padBags = new THREE.Mesh(bagsGeo(), m.hard);
  const boxes = new THREE.Mesh(boxesGeo(), m.hard);
  ground.add(padCargo, padBags, boxes);
  const world = new THREE.Group();
  world.add(line, hookObj);
  const holder = new THREE.Group();
  holder.add(root, world, ground);

  const hookLocal = kind === 'rescue' ? new THREE.Vector3(1.5, HOIST_ARM - 0.1, 1.0) : new THREE.Vector3(0, 0.5, 0.15);
  const hookPos = new THREE.Vector3(), top = new THREE.Vector3();
  let spin = 0, tailSpin = 0, lineLen = 0;

  return {
    root: holder,
    ground,
    update(pose, h, groundY, dt, time) {
      root.position.set(pose.x, pose.y, pose.z);
      root.rotation.set(0, 0, 0);
      root.rotation.order = 'YXZ';
      root.rotation.set(pose.pitch, pose.yaw, -pose.roll);
      // 回転翼：本当は 1 秒に 6〜7 回まわるが、画面では縞にならない速さで回して、円盤を重ねる
      spin += dt * 9.5;
      tailSpin += dt * 31;
      rotor.rotation.y = spin;
      tail.rotation.x = tailSpin;
      disc.visible = true;
      // 点滅
      const ph = time % 1.2;
      beaconMat.color.setHex(ph < 0.15 ? 0xff3a20 : 0x401008);
      st.visible = (time + 0.4) % 1.5 < 0.06;
      // 吊り索の先（索は真下に垂れる。速く飛ぶと少し後ろへ流れる）
      root.updateMatrixWorld(true);
      top.copy(hookLocal).applyMatrix4(root.matrixWorld);
      lineLen += (pose.line - lineLen) * Math.min(1, dt * 6);
      if (Math.abs(pose.line - lineLen) > 8) lineLen = pose.line;
      const sw = pose.phase === 'work' ? 0 : Math.min(0.35, pose.pitch * 1.4);
      hookPos.set(top.x - Math.sin(pose.yaw) * lineLen * sw, top.y - lineLen * Math.cos(sw), top.z - Math.cos(pose.yaw) * lineLen * sw);
      const lp = lineGeo.attributes.position as THREE.BufferAttribute;
      lp.setXYZ(0, top.x, top.y, top.z);
      lp.setXYZ(1, hookPos.x, hookPos.y, hookPos.z);
      lp.needsUpdate = true;
      line.visible = lineLen > 0.3;
      // 吊っている物：荷・ごみの袋は索の先の下に
      hookObj.position.set(hookPos.x, hookPos.y - 1.25, hookPos.z);
      hookObj.rotation.y = pose.yaw + Math.sin(time * 0.7) * 0.15;
      cargo.visible = pose.load === 'cargo';
      bags.visible = pose.load === 'bags';
      // ヘリポートに置いた物
      padCargo.visible = pose.padCargo;
      padCargo.position.set(h.x, groundY, h.z);
      padBags.visible = pose.padBags;
      padBags.position.set(h.x + (h.job === 'sling' ? BAG_OFF[0] : 5.5), groundY, h.z + (h.job === 'sling' ? BAG_OFF[1] : 1.5));
      boxes.visible = pose.boxes;
      boxes.position.set(h.x + Math.cos(pose.yaw) * 3.0, groundY, h.z - Math.sin(pose.yaw) * 3.0);
      boxes.rotation.y = pose.yaw;
    },
    hook(out) { return out.copy(hookPos); },
    dispose() {
      body.geometry.dispose(); glass.geometry.dispose(); blades.geometry.dispose(); hub.geometry.dispose(); disc.geometry.dispose(); tb.geometry.dispose();
      for (const o of [b1, b2, st]) o.geometry.dispose();
      beaconMat.dispose(); strobeMat.dispose();
      lineGeo.dispose();
      for (const o of [cargo, bags, padCargo, padBags, boxes]) o.geometry.dispose();
    },
  };
}

export { LINE };
