// ツキノワグマの体：胴・肩の盛り上がり・首・頭（大きな丸い耳・茶色の鼻先・胸の白い三日月）と、
// 関節で曲がる 4 本の脚（上の骨・下の骨・手のひら／足の裏と白い爪）。
// 歩く（左右の後ろ足→前足の順）・走る（跳ねるように）・立ち上がって吠える・座る・腹ばいで寝る・倒れる・
// 座って缶ビールを飲む・手を振る、を姿勢の数字の組み合わせで作り、なめらかに移り変わる。
// 主人公のクマ（people.ts）と、出会う野生のクマ（createAnimal）の両方で使う
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { patchMaterial } from './shared.ts';

const hashf = (a: number, b: number, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

/** 毛のある楕円体：表面を少し波立たせ（毛並みのむら）、色にもむらをつける */
function furBall(r: [number, number, number], c: [number, number, number], color: number, fuzz = 0.05, seg = 16, dark = 0.5) {
  const g = new THREE.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.7)));
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const base = new THREE.Color(color), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const h = hashf(x * 7.3 + c[0] * 3, y * 7.1 + c[1] * 3, z * 6.9 + c[2] * 3);
    const k = 1 + (h - 0.5) * fuzz * 2;
    pos.setXYZ(i, x * r[0] * k + c[0], y * r[1] * k + c[1], z * r[2] * k + c[2]);
    tmp.copy(base).multiplyScalar(1 - dark * 0.5 + h * dark);
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}
function solid(g: THREE.BufferGeometry, color: number) {
  const n = g.attributes.position.count, col = new Float32Array(n * 3), c = new THREE.Color(color);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}
const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)), false)!;

let furMat: THREE.Material | null = null, hardMat: THREE.Material | null = null;
function mats() {
  furMat ??= patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { key: 'bear-fur' });
  hardMat ??= patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1 }), { key: 'bear-hard' });
  return { fur: furMat, hard: hardMat };
}

const BLACK = 0x2a2624, MUZZLE = 0x7a5e48, MOON = 0xece6d6, CLAW = 0xd8d0c0;

/** 姿勢の数字（前足・後ろ足の付け根の角度、腰の高さと傾き、首、口、横倒し、右前足） */
interface Posture {
  hipY: number; pitch: number; front: number; hind: number; frontLow: number; hindLow: number;
  neck: number; jaw: number; roll: number; armR: number; elbowR: number;
}
const P = (o: Partial<Posture>): Posture => ({ hipY: 0.62, pitch: 0, front: 0, hind: 0, frontLow: 0, hindLow: 0, neck: 0.12, jaw: 0, roll: 0, armR: 0, elbowR: 0, ...o });
const POSTURES: Record<string, Posture> = {
  stand: P({}),
  rear: P({ pitch: -1.22, front: 0.75, frontLow: -0.7, hind: 1.22, hindLow: 0.1, neck: 0.95, jaw: 0.55 }),
  sit: P({ hipY: 0.3, pitch: -0.85, front: 0.82, hind: -0.6, hindLow: 0.2, neck: 0.6 }),
  lie: P({ hipY: 0.34, front: -1.3, frontLow: 0.25, hind: 1.25, hindLow: 0.15, neck: 0.35 }),
  down: P({ hipY: 0.38, front: -0.6, hind: 0.7, neck: 0.2, roll: 1.35 }),
  beer: P({ hipY: 0.3, pitch: -0.85, front: 0.82, hind: -0.6, hindLow: 0.2, neck: 0.55, armR: -1.55, elbowR: -1.35 }),
};

export type BearMode = 'stand' | 'walk' | 'rear' | 'sit' | 'lie' | 'down' | 'beer' | 'wave' | 'swipe';

export interface BearState {
  mode: BearMode;
  /** 進む速さ（m/s） */
  speed: number;
  /** 坂の傾き（tan、登りが正） */
  grade: number;
}

export class BearRig {
  root = new THREE.Group();
  hip = new THREE.Group();
  head = new THREE.Group();
  /** 手に持つ缶（飲むときだけ見せる） */
  can: THREE.Mesh;
  private neck = new THREE.Group();
  private jaw = new THREE.Group();
  private legs: { root: THREE.Group; mid: THREE.Group; paw: THREE.Group; front: boolean; right: boolean; off: number; offRun: number }[] = [];
  private cur: Posture = { ...POSTURES.stand };
  private phase = Math.random();
  private packMeshes: THREE.Mesh[] = [];
  private lampMesh: THREE.Mesh | null = null;
  private lens = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  private coverMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x2a5fb0, roughness: 0.4 }), { key: 'bear-cover' }) as THREE.MeshStandardMaterial;
  private cover: THREE.Mesh | null = null;
  private t = 0;
  private nodT = 0;

  constructor(scale = 1) {
    const { fur, hard } = mats();
    const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m = fur) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };
    this.root.rotation.order = 'YXZ';
    this.root.scale.setScalar(scale);
    this.root.add(this.hip);
    this.hip.position.set(0, 0.62, -0.36);
    // 胴：おしり・おなか・肩の盛り上がり（ツキノワグマは肩が高い）。胸に白い三日月
    add(this.hip, merge([
      furBall([0.25, 0.27, 0.25], [0, 0.03, 0.0], BLACK, 0.06),
      furBall([0.27, 0.28, 0.4], [0, 0.03, 0.34], BLACK, 0.05),
      furBall([0.28, 0.33, 0.26], [0, 0.08, 0.66], BLACK, 0.06),
      furBall([0.06, 0.06, 0.06], [0, 0.12, -0.24], BLACK, 0.08, 8),
    ]));
    {
      const moon = new THREE.TorusGeometry(0.13, 0.03, 6, 16, Math.PI).rotateZ(Math.PI).rotateX(-0.35).scale(1, 0.75, 1).translate(0, -0.02, 0.86);
      add(this.hip, solid(moon, MOON));
    }
    // 首と頭
    this.neck.position.set(0, 0.12, 0.8);
    this.hip.add(this.neck);
    add(this.neck, furBall([0.17, 0.19, 0.17], [0, 0, 0.06], BLACK, 0.07));
    this.head.position.set(0, 0.03, 0.2);
    this.neck.add(this.head);
    add(this.head, merge([
      furBall([0.16, 0.145, 0.155], [0, 0, 0], BLACK, 0.06),
      furBall([0.065, 0.068, 0.032], [0.115, 0.125, -0.025], BLACK, 0.04, 10),
      furBall([0.065, 0.068, 0.032], [-0.115, 0.125, -0.025], BLACK, 0.04, 10),
      furBall([0.08, 0.072, 0.12], [0, -0.04, 0.14], MUZZLE, 0.02, 12, 0.3),
    ]));
    add(this.head, merge([
      solid(new THREE.SphereGeometry(1, 10, 7).scale(0.038, 0.026, 0.022).translate(0, -0.015, 0.255), 0x0a0909),
      solid(new THREE.SphereGeometry(0.017, 8, 6).translate(0.066, 0.035, 0.115), 0x0a0605),
      solid(new THREE.SphereGeometry(0.017, 8, 6).translate(-0.066, 0.035, 0.115), 0x0a0605),
    ]), hard);
    // 下あご（吠えるときに開く）と口の中
    this.jaw.position.set(0, -0.075, 0.06);
    this.head.add(this.jaw);
    add(this.jaw, furBall([0.065, 0.03, 0.11], [0, -0.012, 0.1], MUZZLE, 0.02, 10, 0.3));
    add(this.jaw, solid(new THREE.BoxGeometry(0.08, 0.01, 0.13).translate(0, 0.016, 0.1), 0x7a2a2a));
    add(this.jaw, merge([-1, 1].map((s) => solid(new THREE.ConeGeometry(0.008, 0.03, 5).translate(s * 0.035, 0.035, 0.18), 0xf0ead8))), hard);
    // 脚：前（肩から）と後ろ（腰から）。付け根・肘／膝・手のひら／足の裏
    const mk = (front: boolean, right: boolean) => {
      const s = right ? -1 : 1;
      const root = new THREE.Group(), mid = new THREE.Group(), paw = new THREE.Group();
      root.position.set(s * 0.155, -0.02, front ? 0.68 : 0.0);
      this.hip.add(root);
      if (front) {
        add(root, merge([furBall([0.1, 0.19, 0.12], [0, -0.1, 0], BLACK, 0.06, 12), furBall([0.085, 0.12, 0.095], [0, -0.26, 0.01], BLACK, 0.05, 10)]));
        mid.position.set(0, -0.3, 0.01);
        add(mid, furBall([0.07, 0.15, 0.08], [0, -0.13, 0], BLACK, 0.05, 10));
        paw.position.set(0, -0.27, 0);
      } else {
        add(root, furBall([0.12, 0.22, 0.17], [0, -0.1, 0.0], BLACK, 0.06, 12));
        mid.position.set(0, -0.27, -0.04);
        add(mid, furBall([0.07, 0.16, 0.08], [0, -0.13, -0.01], BLACK, 0.05, 10));
        paw.position.set(0, -0.29, -0.01);
      }
      root.add(mid);
      mid.add(paw);
      add(paw, furBall([0.075, 0.04, front ? 0.1 : 0.12], [0, -0.005, 0.045], BLACK, 0.04, 10));
      add(paw, merge([-2, -1, 0, 1, 2].map((k) => solid(new THREE.ConeGeometry(0.007, 0.045, 5).rotateX(Math.PI / 2 + 0.6).translate(k * 0.026, -0.02, front ? 0.15 : 0.165), CLAW))), hard);
      // 歩く順：左後ろ → 左前 → 右後ろ → 右前。走るときは前足 2 本・後ろ足 2 本がそろう
      const off = (front ? 0.25 : 0) + (right ? 0.5 : 0);
      const offRun = (front ? 0 : 0.5) + (right ? 0.08 : 0);
      this.legs.push({ root, mid, paw, front, right, off, offRun });
    };
    mk(true, false); mk(true, true); mk(false, false); mk(false, true);
    // 缶ビール（右前足）
    this.can = add(this.legs[1].paw, merge([
      solid(new THREE.CylinderGeometry(0.033, 0.033, 0.122, 14), 0xc8ccd0),
      solid(new THREE.CylinderGeometry(0.0335, 0.0335, 0.03, 14).translate(0, 0.01, 0), 0xc8a030),
    ]).rotateX(Math.PI / 2).translate(0, -0.01, 0.1), hard);
    this.can.visible = false;
  }

  /** 背中のザック（色・大きさ）。null で外す */
  setPack(color: number | null, liters = 30) {
    for (const m of this.packMeshes) { m.parent?.remove(m); m.geometry.dispose(); }
    this.packMeshes = [];
    this.cover = null;
    if (color === null || liters <= 0) return;
    const { hard } = mats();
    const fab = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), { key: 'bear-pack' });
    const h = 0.16 + Math.min(0.14, liters / 400), w = 0.3, d = 0.26 + Math.min(0.1, liters / 600);
    const body = solid(new RoundedBoxGeometry(w, h, d, 2, 0.05).translate(0, 0.34 + h / 2 - 0.02, 0.42), color);
    const strap = (z: number) => solid(new THREE.TorusGeometry(1, 0.012, 5, 24).rotateY(Math.PI / 2).scale(0.3, 0.33, 0.02 / 0.012 * 0.012).translate(0, 0.04, z), 0x222222);
    const m1 = new THREE.Mesh(merge([body, strap(0.3), strap(0.55)]), fab);
    const m2 = new THREE.Mesh(solid(new RoundedBoxGeometry(0.06, 0.03, 0.02, 1, 0.006).translate(0, -0.29, 0.42), 0x18191b), hard);
    this.cover = new THREE.Mesh(new RoundedBoxGeometry(w + 0.03, h + 0.02, d + 0.03, 2, 0.06).translate(0, 0.34 + h / 2 - 0.02, 0.42), this.coverMat);
    this.cover.visible = false;
    for (const m of [m1, m2, this.cover]) { m.castShadow = true; this.hip.add(m); this.packMeshes.push(m); }
    this.root.traverse((c) => c.layers.mask = this.root.layers.mask);
  }

  /** ヘッドランプ（頭の帯と光る玉） */
  setLamp(on: boolean) {
    if (!this.lampMesh) {
      const band = solid(new THREE.TorusGeometry(0.15, 0.012, 5, 20).rotateX(Math.PI / 2 - 0.25).translate(0, 0.07, 0.02), 0x2a2c30);
      const body = solid(new RoundedBoxGeometry(0.05, 0.034, 0.026, 2, 0.008).translate(0, 0.08, 0.165), 0x2a2c30);
      this.lampMesh = new THREE.Mesh(merge([band, body]), mats().hard);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.011, 12).translate(0, 0.08, 0.179), this.lens);
      this.lampMesh.add(lens);
      this.head.add(this.lampMesh);
      this.root.traverse((c) => c.layers.mask = this.root.layers.mask);
    }
    this.lampMesh.visible = on;
    this.lens.color.setHex(on ? 0xffffff : 0x2a2a2a);
  }

  setCover(c: number | undefined) {
    if (!this.cover) return;
    this.cover.visible = c !== undefined;
    if (c !== undefined) this.coverMat.color.setHex(c);
  }

  nod() { this.nodT = 0.8; }

  update(st: BearState, dt: number) {
    this.t += dt;
    const moving = st.speed > 0.08 && (st.mode === 'walk' || st.mode === 'stand');
    const run = moving && st.speed > 2.6;
    // 坂：体を坂に沿わせ、脚は重力の向き（まっすぐ下）に
    const slope = moving || st.mode === 'stand' || st.mode === 'walk' ? -Math.atan(Math.max(-1.2, Math.min(1.4, st.grade))) * 0.85 : 0;
    let tgt = POSTURES[st.mode === 'walk' ? 'stand' : st.mode === 'wave' || st.mode === 'swipe' ? 'rear' : st.mode] ?? POSTURES.stand;
    // 襲いかかる：立ち上がって、前足を左右かわるがわる振り下ろし、口を大きく開ける
    let swipeL = 0;
    if (st.mode === 'swipe') {
      const ph = this.t * 6.5;
      tgt = { ...tgt, pitch: -0.95, hipY: 0.66, jaw: 0.75, neck: 0.75, armR: -2.3 + 1.9 * Math.max(0, Math.sin(ph)), elbowR: -0.3 - 0.5 * Math.max(0, Math.sin(ph)) };
      swipeL = -2.3 + 1.9 * Math.max(0, Math.sin(ph + Math.PI));
    }
    if (st.mode === 'stand' || st.mode === 'walk') tgt = { ...tgt, pitch: slope, front: -slope, hind: -slope };
    if (st.mode === 'wave') tgt = { ...tgt, jaw: 0.1, armR: -2.4 + Math.sin(this.t * 7) * 0.35, elbowR: -0.4 };
    if (st.mode === 'rear') tgt = { ...tgt, jaw: 0.3 + 0.3 * Math.max(0, Math.sin(this.t * 3)) };
    if (st.mode === 'beer') {
      // ときどき缶を口へ運んで、上を向いて飲む
      const sip = Math.max(0, Math.sin(this.t * 0.8)) ** 2;
      tgt = { ...tgt, armR: -1.2 - 0.55 * sip, elbowR: -1.0 - 0.5 * sip, neck: 0.55 + 0.35 * sip, jaw: 0.15 * sip };
    }
    const k = Math.min(1, dt * 4);
    const c = this.cur;
    for (const key of Object.keys(c) as (keyof Posture)[]) c[key] += (tgt[key] - c[key]) * k;
    this.can.visible = st.mode === 'beer';
    // 足の運び：1 歩きで進む長さ（歩く 1 m・走る 1.8 m）
    const stride = run ? 1.8 : 1.0;
    if (moving) this.phase = (this.phase + (st.speed / stride) * dt) % 1;
    const sp = moving ? Math.min(1, st.speed / (run ? 3 : 1.1)) : 0;
    const A = (run ? 0.75 : 0.42) * sp, B = (run ? 1.1 : 0.85) * sp;
    const th0 = this.phase * Math.PI * 2;
    // 体の上下と揺れ
    const bob = moving ? (run ? Math.abs(Math.sin(th0)) * 0.06 : Math.cos(th0 * 2) * 0.015) : Math.sin(this.t * 1.6) * 0.004;
    this.hip.position.y = c.hipY + bob;
    this.hip.rotation.x = c.pitch + (run ? Math.sin(th0) * 0.08 : 0);
    this.root.rotation.z = c.roll + (moving && !run ? Math.sin(th0 * 2 + 1) * 0.025 : 0);
    // 首は歩くと上下にうなずく。止まっていると、ゆっくりあたりを見回す
    this.nodT = Math.max(0, this.nodT - dt);
    this.neck.rotation.x = c.neck + (moving ? Math.sin(th0 * 2) * 0.06 : 0) + Math.sin(this.nodT * Math.PI / 0.8) * 0.35;
    this.neck.rotation.y = moving || st.mode !== 'stand' ? 0 : Math.sin(this.t * 0.35) * 0.4;
    this.jaw.rotation.x = c.jaw;
    for (const L of this.legs) {
      const th = (this.phase + (run ? L.offRun : L.off)) * Math.PI * 2;
      const swing = A * Math.sin(th), lift = B * Math.max(0, -Math.cos(th));
      let up = (L.front ? c.front : c.hind) + swing;
      let low = (L.front ? c.frontLow : c.hindLow) + lift;
      if (L.front && L.right && (st.mode === 'beer' || st.mode === 'wave' || st.mode === 'swipe')) { up = c.front + c.armR; low = c.elbowR; }
      else if (L.front && st.mode === 'swipe') { up = c.front + swipeL; low = -0.3; }
      L.root.rotation.x = up;
      L.mid.rotation.x = low;
      // 足の裏は地面と平行に（持ち上げている間は少し丸める）
      L.paw.rotation.x = -(up + low + this.hip.rotation.x) + lift * 0.5;
    }
  }
}
