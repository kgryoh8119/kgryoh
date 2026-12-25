// 図鑑の「まれに出会う」鳥・けもの（sim の動物としては持たないもの）の姿。出会った瞬間に、カメラの前へ出す。
// 小鳥とホシガラスは近くへ降りて、ついばんで飛び去る。猛禽は前の空を舞う。オコジョは前を走り抜け、途中で立ち上がる。
// 体の比率・動きの速さ・出てくる距離は見た目で決めた推定。全長は図鑑（sim/zukan.ts）の大きさに合わせる
import { tr } from '../i18n/index.ts';
import * as THREE from 'three';
import type { Terrain } from '../sim/terrain.ts';
import { inScrub } from '../sim/scrub.ts';
import { treesNear, hash2 } from '../sim/trees.ts';
import { LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

type RGB = [number, number, number];
/** 断面：前後の位置 z（くちばし側が＋）、中心の高さ y、横の半径、縦の半径（全長 1 に対する比） */
type Sec = [number, number, number, number];
type Paint = (z: number, up: number, side: number, n: number) => RGB;

class Mesher {
  pos: number[] = []; col: number[] = []; idx: number[] = [];
  v(x: number, y: number, z: number, c: RGB) { const k = srgb(...c); this.pos.push(x, y, z); this.col.push(k.r, k.g, k.b); return this.pos.length / 3 - 1; }
  loft(secs: Sec[], paint: Paint, R = 14) {
    const base = this.pos.length / 3;
    secs.forEach(([z, y, rx, ry], i) => {
      for (let k = 0; k < R; k++) {
        const a = (k / R) * Math.PI * 2, up = Math.cos(a), sd = Math.sin(a);
        this.v(sd * rx, y + up * ry, z, paint(z, up, Math.abs(sd), hash2(i, k, 5)));
      }
    });
    for (let i = 0; i < secs.length - 1; i++) for (let k = 0; k < R; k++) {
      const a = base + i * R + k, b = base + i * R + (k + 1) % R;
      this.idx.push(a, a + R, b, b, a + R, b + R);
    }
  }
  poly(p: [number, number, number][], c: RGB[]) {
    const b = p.map((q, i) => this.v(...q, c[i % c.length]));
    for (let i = 1; i < b.length - 1; i++) this.idx.push(b[0], b[i], b[i + 1]);
  }
  ball(x: number, y: number, z: number, r: number, c: RGB) {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) { const a = [0, 1, 2].map((k) => this.v(p.getX(i + k) + x, p.getY(i + k) + y, p.getZ(i + k) + z, c)); this.idx.push(...a); }
    g.dispose();
  }
  stick(a: [number, number, number], b: [number, number, number], r: number, c: RGB) {
    const m = [0, 1, 2].map((k) => { const q = (k / 3) * 6.283, x = Math.cos(q) * r, z = Math.sin(q) * r; return [this.v(a[0] + x, a[1], a[2] + z, c), this.v(b[0] + x, b[1], b[2] + z, c)]; });
    for (let k = 0; k < 3; k++) { const n = (k + 1) % 3; this.idx.push(m[k][0], m[k][1], m[n][0], m[n][0], m[k][1], m[n][1]); }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}
/** 断面の間をなめらかに増やす */
function fine(s: Sec[], n: number): Sec[] {
  const c = [0, 1, 2, 3].map((k) => new THREE.CatmullRomCurve3(s.map((q, i) => new THREE.Vector3(i, q[k], 0))));
  return Array.from({ length: n }, (_, i) => c.map((q, k) => { const v = q.getPoint(i / (n - 1)).y; return k > 1 ? Math.max(0.0015, v) : v; }) as Sec);
}

interface Look { bill: number; billCol: RGB; paint: Paint; wing: RGB; bar?: RGB; tail: RGB; tip?: RGB; leg: RGB }
const DK: RGB = [38, 34, 32];
// 頭は z > 0.2、のど・胸は up < 0、わきは side が大きい所
const LOOK: Record<string, Look> = {
  hoshigarasu: {
    bill: 0.14, billCol: [30, 28, 28], wing: [34, 31, 34], tail: [32, 30, 32], tip: [232, 230, 224], leg: [30, 28, 28],
    paint: (z, up, _s, n) => (z > 0.24 && up > 0.45 ? [46, 34, 28] : z < -0.12 && up < -0.2 ? [226, 222, 214] : n < 0.27 && z < 0.27 ? [222, 214, 200] : [84, 62, 48]),
  },
  iwahibari: {
    bill: 0.075, billCol: [70, 60, 40], wing: [74, 58, 46], bar: [226, 218, 204], tail: [70, 58, 50], leg: [168, 104, 82],
    paint: (z, up, s, n) => (z > 0.17 ? [128, 128, 130] : up < 0.1 && s > 0.45 ? (n < 0.3 ? [196, 170, 150] : [146, 78, 48]) : up > 0.1 ? (n < 0.35 ? [66, 52, 42] : [126, 106, 86]) : [136, 132, 130]),
  },
  kayakuguri: {
    bill: 0.07, billCol: DK, wing: [92, 62, 44], tail: [84, 60, 46], leg: [150, 100, 82],
    paint: (z, up, _s, n) => (up > 0.25 ? (z > 0.18 ? [88, 70, 58] : n < 0.35 ? [62, 44, 34] : [116, 76, 52]) : [106, 102, 102]),
  },
  ruribitaki: {
    bill: 0.065, billCol: DK, wing: [62, 82, 120], tail: [48, 98, 176], leg: [44, 38, 36],
    paint: (z, up, s) => (up > 0.12 ? (z > 0.3 && up < 0.6 ? [226, 230, 232] : [52, 102, 178]) : s > 0.5 && z < 0.15 ? [232, 140, 48] : [238, 234, 224]),
  },
  meboso: {
    bill: 0.07, billCol: [110, 86, 60], wing: [92, 98, 62], bar: [206, 204, 158], tail: [94, 98, 66], leg: [150, 118, 88],
    paint: (z, up) => (z > 0.2 && up > 0.3 && up < 0.66 ? [226, 224, 178] : up > 0 ? [110, 118, 76] : [222, 220, 186]),
  },
  uso: {
    bill: 0.045, billCol: [26, 24, 26], wing: [32, 32, 40], bar: [192, 194, 200], tail: [28, 28, 36], leg: [92, 72, 66],
    paint: (z, up, s) => (z > 0.24 && up > 0.25 || z > 0.37 ? [26, 26, 32] : z > 0.15 && up < 0.3 ? [222, 96, 92] : z < -0.12 ? [236, 236, 236] : up > 0 ? [134, 138, 146] : s > 0.2 ? [172, 160, 162] : [184, 174, 174]),
  },
};

interface Part { root: THREE.Group; wings: THREE.Object3D[]; body: THREE.Object3D; mats: THREE.Material[]; geos: THREE.BufferGeometry[] }

function assemble(body: Mesher, wing: Mesher | null, wingAt: [number, number, number]): Part {
  const mat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { key: 'visitor', fresh: 'off' });
  const root = new THREE.Group(), b = new THREE.Group(), geos = [body.geo()], wings: THREE.Object3D[] = [];
  const add = (g: THREE.BufferGeometry, to: THREE.Object3D) => { const m = new THREE.Mesh(g, mat); m.layers.set(LAYER_NEAR); m.castShadow = true; m.frustumCulled = false; to.add(m); };
  add(geos[0], b);
  if (wing) {
    const g = wing.geo(); geos.push(g);
    for (const s of [1, -1]) { const w = new THREE.Group(); w.position.set(wingAt[0] * s, wingAt[1], wingAt[2]); w.scale.x = s; add(g, w); b.add(w); wings.push(w); }
  }
  root.add(b);
  return { root, wings, body: b, mats: [mat], geos };
}

function smallBird(id: string): Part {
  const L = LOOK[id] ?? LOOK.kayakuguri, m = new Mesher();
  // 尾の付け根 → 胴 → のど → 頭（全長 1。胴は立ち気味）
  m.loft(fine([[-0.2, 0.245, 0.02, 0.02], [-0.12, 0.26, 0.075, 0.075], [0, 0.29, 0.125, 0.125], [0.12, 0.335, 0.135, 0.135], [0.2, 0.39, 0.108, 0.108], [0.27, 0.445, 0.096, 0.094], [0.34, 0.462, 0.08, 0.077], [0.39, 0.455, 0.045, 0.042], [0.41, 0.45, 0.012, 0.012]], id === 'hoshigarasu' ? 44 : 24), L.paint, id === 'hoshigarasu' ? 30 : 18);
  m.loft([[0.39, 0.45, 0.022, 0.022], [0.39 + L.bill * 0.6, 0.443, 0.012, 0.012], [0.39 + L.bill, 0.436, 0.002, 0.002]], () => L.billCol, 6);
  for (const s of [1, -1]) {
    m.ball(0.072 * s, 0.475, 0.325, 0.0155, [14, 12, 12]); m.ball(0.083 * s, 0.482, 0.331, 0.005, [235, 235, 235]);
    m.stick([0.045 * s, 0.21, 0.04], [0.05 * s, 0.005, 0.045], 0.0075, L.leg);
    for (const q of [-0.4, 0, 0.4, Math.PI]) m.stick([0.05 * s, 0.012, 0.045], [0.05 * s + Math.sin(q) * 0.05, 0.004, 0.045 + Math.cos(q) * 0.065], 0.006, L.leg);
  }
  const tip = L.tip ?? L.tail;
  m.poly([[-0.022, 0.25, -0.14], [0.022, 0.25, -0.14], [0.05, 0.195, -0.44], [-0.05, 0.195, -0.44]], [L.tail]);
  m.poly([[-0.05, 0.195, -0.44], [0.05, 0.195, -0.44], [0.048, 0.183, -0.5], [-0.048, 0.183, -0.5]], [tip]);
  const w = new Mesher(), c = L.wing, e = L.bar ?? c;
  // 翼：付け根から先へ（x が外）。畳むときは後ろへ回す
  w.poly([[0, 0, 0.09], [0.2, 0.015, 0.12], [0.24, 0, -0.06], [0, 0, -0.1]], [c]);
  w.poly([[0.2, 0.015, 0.12], [0.4, 0, 0.05], [0.5, -0.01, -0.07], [0.4, -0.005, -0.1], [0.24, 0, -0.06]], [c]);
  w.poly([[0, 0.006, 0.0], [0.24, 0.018, 0.045], [0.24, 0.014, 0.022], [0, 0.004, -0.022]], [e]);
  return assemble(m, w, [0.1, 0.375, 0.1]);
}

function raptor(id: string): Part {
  const eagle = id === 'inuwashi', m = new Mesher();
  const base: RGB = eagle ? [62, 46, 36] : [104, 86, 70], pale: RGB = eagle ? [74, 56, 42] : [214, 202, 182], nape: RGB = eagle ? [164, 122, 66] : [70, 56, 48];
  m.loft(fine([[-0.24, 0, 0.03, 0.02], [-0.1, -0.005, 0.08, 0.06], [0.08, -0.01, 0.1, 0.085], [0.24, 0, 0.07, 0.06], [0.34, 0.015, 0.05, 0.045], [0.42, 0.01, 0.035, 0.032], [0.47, -0.01, 0.01, 0.014]], 16), (z, up, _s, n) => (z > 0.41 ? [58, 56, 54] : z > 0.22 && up > 0 ? nape : up < 0 ? (n < 0.25 ? base : pale) : base), 12);
  // 尾（扇）
  const tl: RGB = eagle ? [84, 70, 58] : [176, 162, 142];
  for (let k = 0; k < 7; k++) { const a = (k - 3) * 0.13, b = a - 0.075, c = a + 0.075, q = (r: number, x: number): [number, number, number] => [Math.sin(x) * r, 0.002 * k, -0.16 - Math.cos(x) * r]; m.poly([[0, 0, -0.16], q(0.28, b), q(0.34, a), q(0.28, c)], [tl, tl, base, tl]); }
  const w = new Mesher(), span = eagle ? 1.13 : 1.0; // 翼開長：イヌワシは全長の約 2.4 倍、クマタカは約 2.1 倍（推定）
  const X = (v: number) => v * span;
  w.poly([[0, 0, 0.17], [X(0.32), 0.03, 0.23], [X(0.36), 0.02, -0.12], [0, 0, -0.13]], [base, base, pale, pale]);
  w.poly([[X(0.32), 0.03, 0.23], [X(0.66), 0.05, 0.19], [X(0.68), 0.04, -0.12], [X(0.36), 0.02, -0.12]], [base, base, pale, pale]);
  // 初列風切：指のように分かれる 7 枚
  for (let k = 0; k < 7; k++) {
    const a = 0.1 + k * 0.235, r = [0.36, 0.42, 0.44, 0.42, 0.37, 0.31, 0.27][k], ox = X(0.66), oz = 0.16 - k * 0.042;
    const d = [Math.cos(a), Math.sin(a)], s = [Math.sin(a), Math.cos(a)];
    const P = (t: number, h: number): [number, number, number] => [ox + d[0] * r * t + s[0] * h, 0.05 + 0.05 * t * t, oz - d[1] * r * t + s[1] * h];
    w.poly([P(0, 0.035), P(0.7, 0.026), P(1, 0.004), P(0.7, -0.026), P(0, -0.035)], [pale, base, [40, 32, 28], base, pale]);
  }
  return assemble(m, w, [0.07, 0.02, 0.02]);
}

function stoat(white: boolean): Part {
  const m = new Mesher(), top: RGB = white ? [240, 238, 232] : [134, 88, 52], low: RGB = [244, 238, 222];
  // 体長（頭と胴）を 1 とする
  const P: Paint = (z, up) => (up > -0.15 && !(z > 0.36 && up < 0.05) ? top : low);
  m.loft(fine([[-0.42, 0.21, 0.03, 0.03], [-0.34, 0.225, 0.095, 0.1], [-0.16, 0.255, 0.105, 0.11], [0.05, 0.25, 0.092, 0.095], [0.2, 0.265, 0.09, 0.095], [0.3, 0.31, 0.075, 0.078], [0.38, 0.35, 0.082, 0.078], [0.46, 0.34, 0.058, 0.052], [0.52, 0.328, 0.018, 0.018]], 22), P, 14);
  m.loft(fine([[-0.4, 0.215, 0.035, 0.035], [-0.55, 0.2, 0.034, 0.034], [-0.7, 0.21, 0.036, 0.036], [-0.8, 0.225, 0.034, 0.034], [-0.88, 0.235, 0.006, 0.006]], 10), (z) => (z < -0.66 ? [24, 20, 20] : top), 8);
  for (const s of [1, -1]) {
    m.ball(0.052 * s, 0.375, 0.44, 0.014, [12, 10, 10]); m.ball(0.056 * s, 0.415, 0.35, 0.03, top);
    for (const z of [0.18, -0.28]) { m.stick([0.055 * s, 0.22, z], [0.06 * s, 0.01, z + 0.02], 0.026, z > 0 ? low : top); m.ball(0.06 * s, 0.022, z + 0.045, 0.028, low); }
  }
  m.ball(0, 0.332, 0.522, 0.012, [40, 24, 24]);
  return assemble(m, null, [0, 0, 0]);
}

/** ムササビの滑空：足の間に張った四角い膜と、長く太い尾。目は明かりで光る（全長 1 は頭と胴の長さ） */
function musasabi(): Part {
  const m = new Mesher(), top: RGB = [122, 92, 70], low: RGB = [226, 214, 196], face: RGB = [238, 230, 214];
  const P: Paint = (_z, up) => (up > -0.2 ? top : low);
  m.loft(fine([[-0.5, 0, 0.05, 0.04], [-0.3, 0, 0.14, 0.07], [0, 0, 0.16, 0.085], [0.25, 0.01, 0.12, 0.08], [0.38, 0.02, 0.1, 0.085], [0.5, 0.01, 0.03, 0.03]], 14), P);
  m.loft(fine([[-0.45, 0, 0.05, 0.045], [-0.7, 0.01, 0.085, 0.07], [-1.1, 0.02, 0.09, 0.075], [-1.45, 0.02, 0.02, 0.02]], 10), () => [104, 78, 60], 10);
  for (const s of [1, -1]) {
    // 膜（上が茶、下が白っぽい）
    const pts: [number, number, number][] = [[0.1 * s, 0.02, 0.28], [0.52 * s, 0.05, 0.3], [0.5 * s, 0.08, 0], [0.44 * s, 0.04, -0.42], [0.08 * s, 0, -0.42]], dn = pts.map(([x, y, z]) => [x, y - 0.012, z] as [number, number, number]);
    m.poly(s > 0 ? pts : [...pts].reverse(), [top]); m.poly(s > 0 ? [...dn].reverse() : dn, [low]);
    m.poly(s > 0 ? [...pts].reverse() : pts, [top]); m.poly(s > 0 ? dn : [...dn].reverse(), [low]);
    m.ball(0.06 * s, 0.05, 0.44, 0.025, [255, 170, 90]); m.ball(0.085 * s, 0.09, 0.36, 0.03, top); m.ball(0.08 * s, 0, 0.42, 0.035, face);
  }
  const part = assemble(m, null, [0, 0, 0]);
  // 夜空を背にした影だけでは見えないので、明かりをわずかに受けた色にする
  for (const q of part.mats) if (q instanceof THREE.MeshLambertMaterial) q.emissive.setRGB(0.055, 0.045, 0.036);
  return part;
}

/** 名前の札（数秒だけ。小さくて見落としやすいので） */
function nameTag(name: string): THREE.Sprite | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  if (!g) return null;
  name = tr(name);
  cv.width = 256; cv.height = 64;
  g.font = '700 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(8,14,22,0.85)'; g.lineJoin = 'round';
  g.strokeText(name, 128, 32, 244); g.fillStyle = '#ffe9b8'; g.fillText(name, 128, 32, 244);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, toneMapped: false }));
  s.scale.set(0.2, 0.05, 1); s.layers.set(LAYER_NEAR); s.renderOrder = 20;
  return s;
}

export interface VisitorInfo { id: string; size?: number; x: number; y: number; z: number }
export interface Visitors {
  group: THREE.Group;
  /** 出会い：カメラの前に出す。size は全長（cm） */
  show(o: { id: string; name: string; size?: number; winter: boolean }, t: Terrain, cam: THREE.Camera, ground: (x: number, z: number) => number): void;
  update(dt: number, px: number, pz: number): void;
  /** いま姿が見えているもの（写真に写ったかどうかを調べる） */
  current(): VisitorInfo | null;
}

const ease = (k: number) => { const u = Math.min(1, Math.max(0, k)); return u * u * (3 - 2 * u); };

/** 畳んだ翼：後ろへ回し、体の横に立てて、尾の側を少し下げる */
const FOLD = [1, -1].map((s) => {
  const e = (x: number, y: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, 0));
  return e(-0.3, 0).multiply(e(0, s * 1.68)).multiply(e(1.15, 0));
});

export function createVisitors(): Visitors {
  const group = new THREE.Group();
  let cur: { o: { id: string; size?: number }; p: Part; tag: THREE.Sprite | null; kind: 'bird' | 'raptor' | 'stoat' | 'glide'; t: number; end: number; leave: number; a: THREE.Vector3; r: THREE.Vector3; f: THREE.Vector3; g: (x: number, z: number) => number; len: number } | null = null;
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  const clear = () => {
    if (!cur) return;
    group.clear();
    for (const g of cur.p.geos) g.dispose();
    for (const m of cur.p.mats) m.dispose();
    if (cur.tag) { cur.tag.material.map?.dispose(); cur.tag.material.dispose(); }
    cur = null;
  };
  return {
    group,
    show(o, t, cam, ground) {
      clear();
      const kind = o.id === 'inuwashi' || o.id === 'kumataka' ? 'raptor' : o.id === 'ocojo' ? 'stoat' : o.id === 'musasabi' ? 'glide' : 'bird';
      const p = kind === 'raptor' ? raptor(o.id) : kind === 'stoat' ? stoat(o.winter) : kind === 'glide' ? musasabi() : smallBird(o.id);
      const len = (o.size ?? 15) / 100;
      const dir = cam.getWorldDirection(new THREE.Vector3()), c = cam.getWorldPosition(new THREE.Vector3());
      const pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
      const f = new THREE.Vector3(dir.x, 0, dir.z).normalize(), r = new THREE.Vector3(-f.z, 0, f.x), a = new THREE.Vector3();
      if (kind === 'glide') {
        // 画面の左上の梢から、右下の幹へ。カメラの 11 m 先
        a.copy(c).addScaledVector(f, 11); a.y = Math.max(c.y + 11 * Math.tan(THREE.MathUtils.clamp(pitch + 0.16, -0.2, 0.7)), ground(a.x, a.z) + 3.5);
      } else if (kind === 'raptor') {
        // 画面の上のほう（カメラが見下ろしているときは、向こうの谷や山を背にして飛ぶ）
        const D = 32, el = THREE.MathUtils.clamp(pitch + 0.2, -0.5, 0.9);
        a.copy(c).addScaledVector(f, D); a.y = c.y + D * Math.tan(el);
        a.y = Math.max(a.y, ground(a.x, a.z) + 5);
      } else {
        // カメラから 5〜9 m、画面の少し横。地面の陰・株の中・木の裏を避ける
        let best = -1e9;
        for (let k = 0; k < 40; k++) {
          const s = k % 2 ? 1 : -1, d = 5 + (k % 8) * 0.55, q = s * (0.17 + 0.045 * (k >> 3));
          const x = c.x + (f.x * Math.cos(q) + r.x * Math.sin(q)) * d, z = c.z + (f.z * Math.cos(q) + r.z * Math.sin(q)) * d, y = ground(x, z);
          let sc = -d * 0.3 - Math.abs(q);
          for (let j = 1; j < 8; j++) { const u = j / 8; if (ground(c.x + (x - c.x) * u, c.z + (z - c.z) * u) > c.y + (y + len * 0.4 - c.y) * u) sc -= 8; if (inScrub(t, c.x + (x - c.x) * u, c.z + (z - c.z) * u, 0) && c.y + (y - c.y) * u < y + 1.2) sc -= 4; }
          if (inScrub(t, x, z, 0.15)) sc -= 6;
          for (const tr of treesNear(t, x, z, 1.6)) if (tr) sc -= 5;
          if (Math.abs(Math.atan2(y - c.y, d) - pitch) > 0.4) sc -= 4;
          if (sc > best) { best = sc; a.set(x, y, z); }
        }
      }
      const tag = nameTag(o.name);
      p.root.scale.setScalar(len); group.add(p.root); if (tag) group.add(tag);
      cur = { o, p, tag, kind, t: 0, end: kind === 'raptor' ? 14 : kind === 'stoat' ? 6.4 : kind === 'glide' ? 5 : 13, leave: 10.4, a, r, f, g: ground, len };
      this.update(0, 1e9, 1e9);
    },
    update(dt, px, pz) {
      if (!cur) return;
      const c = cur, T = (c.t += dt), R = c.p.root;
      if (T > c.end) { clear(); return; }
      if (c.kind === 'glide') {
        // 滑空：秒速およそ 7 m、3 m 進んで 1 m 下がる。終わりに頭を上げて幹に止まる
        const u = Math.min(T, 4), up = ease((T - 3.4) / 0.6);
        v.copy(c.a).addScaledVector(c.r, -12 + u * 6.2).addScaledVector(c.f, u * 0.8); v.y += 4.2 - u * 2.1 + up * 0.9;
        w.copy(c.r).addScaledVector(c.f, 0.12);
        R.position.copy(v); R.rotation.order = 'YXZ'; R.rotation.y = Math.atan2(w.x, w.z); R.rotation.x = 0.3 - up * 1.5; R.rotation.z = 0.06 * Math.sin(T * 5);
      } else if (c.kind === 'raptor') {
        const eagle = c.o.id === 'inuwashi', h = 0.12 * Math.sin(T * 0.9);
        // イヌワシは輪を描いて舞う。クマタカは横切る
        if (eagle) { const q = T * 0.62 - 1.6; v.copy(c.a).addScaledVector(c.r, Math.sin(q) * 11).addScaledVector(c.f, 6 - Math.cos(q) * 7); w.copy(c.r).multiplyScalar(Math.cos(q)).addScaledVector(c.f, Math.sin(q) * 0.64); R.rotation.z = 0.35; }
        else { v.copy(c.a).addScaledVector(c.r, -17 + T * 2.6); w.copy(c.r).addScaledVector(c.f, 0.25); R.rotation.z = 0.12 * Math.sin(T * 0.7); }
        v.y += h * 4;
        R.position.copy(v); R.rotation.order = 'YXZ'; R.rotation.y = Math.atan2(w.x, w.z);
        const flap = eagle ? Math.max(0, Math.sin(T * 0.8 - 1)) ** 6 * 0.5 : Math.max(0, Math.sin(T * 1.1)) ** 3 * 0.6;
        c.p.wings.forEach((m, k) => { m.rotation.z = (k ? -1 : 1) * (0.1 + flap * Math.sin(T * 9)); });
      } else if (c.kind === 'stoat') {
        // 走る（1 秒に約 3 回はねる）→ 立ち止まって後ろ足で立つ → 走り去る
        const stop = ease((T - 1.9) / 0.3) * (1 - ease((T - 3.9) / 0.3)), x = T < 2 ? -3.4 * (1 - T / 2) : T < 4 ? 0 : (T - 4) * 2.4;
        v.copy(c.a).addScaledVector(c.r, x); v.y = c.g(v.x, v.z);
        const hop = (1 - stop) * Math.abs(Math.sin(T * 9.5));
        R.position.copy(v); R.position.y += hop * 0.35 * c.len;
        w.copy(v).addScaledVector(c.r, 0.3);
        R.rotation.order = 'YXZ'; R.rotation.y = Math.atan2(c.r.x, c.r.z) + stop * 0.9;
        R.rotation.x = -Math.atan2(c.g(w.x, w.z) - v.y, 0.3) * (1 - stop) + (1 - stop) * Math.cos(T * 19) * 0.22 - stop * 1.05;
        R.position.y += stop * 0.3 * c.len;
      } else {
        if (T > 2 && T < c.leave && Math.hypot(px - c.a.x, pz - c.a.z) < 1.8) { c.leave = T; c.end = T + 2.6; }
        const inn = ease(T / 1.7), out = Math.max(0, T - c.leave), fly = T < 1.7 || out > 0;
        // 数歩ずつ動いて、ついばむ
        const k = Math.floor(Math.max(0, T - 1.7) / 1.3), u = ease((Math.max(0, T - 1.7) / 1.3 - k) * 4);
        const sx = (i: number) => (i <= 0 ? 0 : (hash2(i, 3, 9) - 0.5) * 0.7), sz = (i: number) => (i <= 0 ? 0 : (hash2(i, 4, 9) - 0.5) * 0.5);
        const hx = sx(k) + (sx(k + 1) - sx(k)) * u, hz = sz(k) + (sz(k + 1) - sz(k)) * u;
        v.copy(c.a).addScaledVector(c.r, hx + (1 - inn) * 5 + out * out * 1.6 + out * 1.2).addScaledVector(c.f, hz + out * 2.5);
        v.y = c.g(v.x, v.z) + (1 - inn) * 2 + out * 1.5 + (fly ? 0 : Math.sin(Math.PI * u) * 0.12 * c.len);
        R.position.copy(v); R.rotation.order = 'YXZ';
        const dx = T < 1.7 ? -1 : out > 0 ? 1 : sx(k + 1) - sx(k), dz = fly ? 0.3 : sz(k + 1) - sz(k);
        w.copy(c.r).multiplyScalar(dx).addScaledVector(c.f, dz);
        R.rotation.y = Math.atan2(w.x, w.z);
        const peck = !fly && k % 2 === 1 ? Math.max(0, Math.sin((T - 1.7) * 7)) : 0;
        R.rotation.x = fly ? (out > 0 ? -0.35 : 0.1) : peck * 0.75;
        c.p.wings.forEach((m, j) => {
          const s = j ? -1 : 1;
          if (fly) m.rotation.set(0, 0, s * (0.15 + 0.95 * Math.sin(T * 38))); // はばたき（推定：1 秒に約 6 回に見える速さ）
          else m.quaternion.copy(FOLD[j]);
        });
      }
      if (c.tag) {
        c.tag.position.copy(R.position); c.tag.position.y += c.kind === 'raptor' ? 2 : 0.26 + c.len * 0.6;
        c.tag.material.opacity = ease(T / 0.5) * (1 - ease((T - 5) / 0.8));
        c.tag.visible = c.tag.material.opacity > 0.01;
      }
    },
    current: () => (cur ? { id: cur.o.id, size: cur.o.size, x: cur.p.root.position.x, y: cur.p.root.position.y, z: cur.p.root.position.z } : null),
  };
}
