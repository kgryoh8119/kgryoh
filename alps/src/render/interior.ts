// 山小屋の中の部屋（sim/interior.ts の 4 つの共用の内装）。外の景色とは別の小さな場面として、外を描いたあとに重ねて描く。
// 窓の所は穴なので、その向こうに、本物の地形がその小屋の位置・高さから見たとおりに見える。
// 内装は、日本の山小屋によくある造り（土間・板の間・薪ストーブ・座卓・木の棚）を組み合わせた架空のもの
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ROOMS, floorAt, type Furn, type Inside, type RoomDef, type RoomWin } from '../sim/interior.ts';
import { souvenirsAt } from '../sim/souvenir.ts';
import { souvenirCanvas } from './souvenirart.ts';
import { LAYER_NEAR, srgb } from './shared.ts';

type V = [number, number, number];
const rnd = (n: number) => { const s = Math.sin(n * 91.17 + 47.3) * 24634.63; return s - Math.floor(s); };

const PINE = srgb(196, 152, 100), PINE_L = srgb(214, 176, 126), CEDAR = srgb(148, 100, 62), DARK = srgb(84, 56, 38), BLACKWOOD = srgb(56, 40, 30);
const PLASTER = srgb(226, 216, 196), IRON = srgb(34, 34, 36), STEEL = srgb(150, 152, 154), STONE = srgb(122, 118, 112), WHITE = srgb(236, 234, 228);

/** 面を足していく入れ物（法線・木目の座標つき） */
class Mesher {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  private seed = 1;
  private ao: (x: number, y: number, z: number) => number;
  constructor(ao: (x: number, y: number, z: number) => number) { this.ao = ao; }
  vert(p: V, n: V, u: number, v: number, c: THREE.Color, k = 1) {
    const a = this.ao(p[0], p[1], p[2]) * k;
    this.pos.push(...p); this.nor.push(...n); this.uv.push(u, v); this.col.push(c.r * a, c.g * a, c.b * a);
    return this.pos.length / 3 - 1;
  }
  /** 中心 c・半分の大きさ h の箱。木目はいちばん長い辺の向き */
  box(c: V, h: V, col: THREE.Color, o: { ry?: number; tint?: number; uv?: number } = {}) {
    const sd = this.seed++, off = rnd(sd) * 9, offv = rnd(sd + 0.5) * 9, tint = 1 + (rnd(sd + 0.25) - 0.5) * (o.tint ?? 0.16), S = o.uv ?? 0.55;
    const long = h[0] >= h[1] && h[0] >= h[2] ? 0 : h[1] >= h[2] ? 1 : 2, cs = Math.cos(o.ry ?? 0), sn = Math.sin(o.ry ?? 0);
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const a = (ax + 1) % 3, b = (ax + 2) % 3, n: V = [0, 0, 0]; n[ax] = s;
      const id: number[] = [];
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const q: V = [0, 0, 0]; q[ax] = s * h[ax]; q[a] = i * h[a]; q[b] = j * h[b];
        const gu = long === ax ? q[a] : q[long], gv = long === a ? q[b] : long === b ? q[a] : q[b];
        const P: V = [c[0] + q[0] * cs + q[2] * sn, c[1] + q[1], c[2] - q[0] * sn + q[2] * cs];
        id.push(this.vert(P, [n[0] * cs + n[2] * sn, n[1], -n[0] * sn + n[2] * cs], gu * S + off, gv * S + offv, col, tint));
      }
      if (s > 0) this.idx.push(id[0], id[1], id[2], id[0], id[2], id[3]); else this.idx.push(id[0], id[2], id[1], id[0], id[3], id[2]);
    }
  }
  /** 平らな壁・天井（影の濃さがなめらかに変わるように、細かく分ける）。o + u*a + v*b */
  sheet(o: V, a: V, b: V, n: V, col: THREE.Color, cell = 0.45) {
    const la = Math.hypot(...a), lb = Math.hypot(...b), na = Math.max(1, Math.round(la / cell)), nb = Math.max(1, Math.round(lb / cell)), i0 = this.pos.length / 3;
    for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) {
      const u = i / na, v = j / nb;
      this.vert([o[0] + a[0] * u + b[0] * v, o[1] + a[1] * u + b[1] * v, o[2] + a[2] * u + b[2] * v], n, u * la * 0.5, v * lb * 0.5, col);
    }
    const cr: V = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], flip = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0;
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
      const p = i0 + j * (na + 1) + i, q = p + 1, r = p + na + 1, s = r + 1;
      if (flip) this.idx.push(p, r, q, q, r, s); else this.idx.push(p, q, r, q, s, r);
    }
  }
  geo(g: THREE.BufferGeometry, m: THREE.Matrix4, col: THREE.Color) {
    const q = g.index ? g.toNonIndexed() : g, P = q.attributes.position, N = q.attributes.normal, nm = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      this.idx.push(this.vert([v.x, v.y, v.z], [n.x, n.y, n.z], v.x * 0.5 + v.z * 0.5, v.y * 0.5, col));
    }
  }
  cyl(c: V, r: number, h: number, col: THREE.Color, o: { r2?: number; n?: number; rx?: number; rz?: number } = {}) {
    this.geo(new THREE.CylinderGeometry(o.r2 ?? r, r, h, o.n ?? 14), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.rx ?? 0, 0, o.rz ?? 0)).setPosition(...c), col);
  }
  round(c: V, h: V, col: THREE.Color, r = 0.05, ry = 0, rx = 0) {
    this.geo(new RoundedBoxGeometry(h[0] * 2, h[1] * 2, h[2] * 2, 2, Math.min(r, h[0], h[1], h[2])), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0)).setPosition(...c), col);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

// ---------------------------------------------------------------- 絵

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgbTex = true) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  if (srgbTex) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** 木目（横が木の長さ方向）。色は頂点の色で決める */
function grainTex() {
  const t = canvasTex(512, 512, (c) => {
    c.fillStyle = '#e6e6e6'; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 420; i++) {
      const y = rnd(i) * 512, a = 0.04 + 0.16 * rnd(i + 0.3) ** 2, amp = 2 + 9 * rnd(i + 0.6), ph = rnd(i + 0.8) * 6;
      c.strokeStyle = rnd(i + 0.1) < 0.72 ? `rgba(70,45,25,${a})` : `rgba(255,255,255,${a})`;
      c.lineWidth = 0.6 + 2.2 * rnd(i + 0.9) ** 3;
      c.beginPath();
      for (let x = 0; x <= 512; x += 16) c.lineTo(x, y + amp * Math.sin((x / 512) * Math.PI * 2 + ph) + 1.5 * Math.sin(x * 0.05 + i));
      c.stroke();
    }
    for (let k = 0; k < 5; k++) {
      const x = rnd(k + 500) * 512, y = rnd(k + 600) * 512, r = 5 + 7 * rnd(k + 700);
      for (let q = 5; q > 0; q--) { c.strokeStyle = `rgba(60,34,16,${0.12 + 0.07 * (5 - q)})`; c.lineWidth = 1.6; c.beginPath(); c.ellipse(x, y, r * q * 0.6, r * q * 0.26, 0, 0, 7); c.stroke(); }
      c.fillStyle = 'rgba(52,28,14,.55)'; c.beginPath(); c.ellipse(x, y, r * 0.7, r * 0.42, 0, 0, 7); c.fill();
    }
  });
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
  return t;
}
function speckleTex() {
  const t = canvasTex(256, 256, (c) => {
    c.fillStyle = '#dcdcdc'; c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { const v = Math.floor(120 + 135 * rnd(i + 0.2)); c.fillStyle = `rgba(${v},${v},${v},${0.12 + 0.2 * rnd(i + 0.7)})`; const r = 0.6 + 3.5 * rnd(i + 0.4) ** 3; c.beginPath(); c.arc(rnd(i) * 256, rnd(i + 0.9) * 256, r, 0, 7); c.fill(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const FONT = '"Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif';
function signTex(text: string) {
  return canvasTex(256, 96, (c) => {
    c.fillStyle = '#caa471'; c.fillRect(0, 0, 256, 96);
    for (let i = 0; i < 26; i++) { c.strokeStyle = `rgba(90,55,25,${0.08 + 0.12 * rnd(i)})`; c.beginPath(); c.moveTo(0, i * 4); c.lineTo(256, i * 4 + 5 * (rnd(i + 3) - 0.5)); c.stroke(); }
    c.fillStyle = '#2a1c12'; c.font = `700 ${text.length > 3 ? 38 : 58}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 128, 51);
  });
}
/** 掲示板：どの山小屋にもある一般的な注意だけ（小屋ごとの決まりは書かない） */
function noticeTex() {
  return canvasTex(1024, 640, (c) => {
    c.fillStyle = '#9a7a52'; c.fillRect(0, 0, 1024, 640);
    for (let i = 0; i < 5000; i++) { c.fillStyle = `rgba(${rnd(i) < 0.5 ? '60,40,20' : '220,190,150'},.18)`; c.fillRect(rnd(i + 1) * 1024, rnd(i + 2) * 640, 2, 2); }
    const paper = (x: number, y: number, w: number, h: number, rot: number, bg: string, f: () => void) => {
      c.save(); c.translate(x + w / 2, y + h / 2); c.rotate(rot); c.translate(-w / 2, -h / 2);
      c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(5, 6, w, h); c.fillStyle = bg; c.fillRect(0, 0, w, h); f();
      c.fillStyle = '#b8352b'; c.beginPath(); c.arc(w / 2, 13, 7, 0, 7); c.fill(); c.restore();
    };
    const lines = (t: string[], x: number, y: number, size: number, lh: number, col = '#26221d') => { c.fillStyle = col; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; t.forEach((q, i) => { c.font = `${i ? 500 : 800} ${i ? size : size * 1.3}px ${FONT}`; c.fillText(q, x, y + i * lh); }); };
    paper(40, 40, 430, 270, -0.02, '#f6f1e2', () => lines(['山の一日', '早く出て、早く着く。', '午後は雷に気をつける。', '暗くなる前に小屋へ。', '水と行動食を確かめる。'], 34, 74, 29, 45));
    paper(520, 50, 460, 250, 0.015, '#e8f0ea', () => lines(['お知らせ', '最新の営業情報は', '各小屋の公式サイトで', '確認してください。'], 36, 78, 34, 52));
    paper(60, 350, 380, 250, 0.02, '#f8f8f4', () => {
      c.save(); c.beginPath(); c.rect(20, 34, 340, 196); c.clip(); c.fillStyle = '#e4ecd6'; c.fillRect(20, 34, 340, 196);
      c.strokeStyle = '#a4733f'; c.lineWidth = 1.6;
      for (let k = 1; k < 13; k++) { c.beginPath(); for (let i = 0; i <= 70; i++) { const a = (i / 70) * Math.PI * 2, r = k * 15 * (1 + 0.2 * Math.sin(a * 3 + 1) + 0.12 * Math.sin(a * 5)); c.lineTo(190 + Math.cos(a) * r * 1.3, 125 + Math.sin(a) * r); } c.stroke(); }
      c.strokeStyle = '#c33126'; c.lineWidth = 3; c.setLineDash([9, 6]); c.beginPath(); c.moveTo(20, 215); c.bezierCurveTo(110, 150, 120, 180, 190, 125); c.bezierCurveTo(240, 90, 280, 120, 360, 60); c.stroke(); c.restore();
    });
    paper(500, 340, 470, 260, -0.012, '#fbf6d8', () => lines(['登山届を出しましょう', '行き先・日程・人数を書いて', 'ポストへ入れてください。', '下山したら家族に連絡を。'], 30, 76, 30, 48));
  });
}
function blobTex() {
  return canvasTex(128, 128, (c) => {
    const d = c.createImageData(128, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const e = Math.max(0, Math.min(1, Math.min(x, y, 127 - x, 127 - y) / 26));
      d.data[(y * 128 + x) * 4 + 3] = 255 * e * e * (3 - 2 * e);
    }
    c.putImageData(d, 0, 0);
  });
}

// ---------------------------------------------------------------- 部屋

export interface Interior {
  scene: THREE.Scene;
  /** 部屋を作る・片付ける（同じ部屋なら何もしない） */
  show(i: Inside | null): void;
  update(dt: number, o: { day: number; sun: THREE.Vector3; sunI: number; stove: boolean; exposure: number; shadows: boolean }): void;
  /** カメラから窓が見えるか（見えないときは外を描かなくてよい） */
  seesOutside(cam: THREE.PerspectiveCamera): boolean;
  /** from から (x, y, z) への線が、窓を通るか（山の名前の札を、窓の外だけに出すため） */
  through(from: THREE.Vector3, x: number, y: number, z: number): boolean;
  /** 人の足もと（ワールドの高さ） */
  floorY(x: number, z: number): number;
}

export function createInterior(): Interior {
  const scene = new THREE.Scene(), root = new THREE.Group(), body = new THREE.Group();
  scene.add(root); root.add(body);
  let mats: ReturnType<typeof makeMats> | null = null;
  function makeMats() {
    const grain = grainTex();
    return {
      wood: new THREE.MeshStandardMaterial({ map: grain, vertexColors: true, roughness: 0.58, metalness: 0 }),
      paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }),
      stone: new THREE.MeshStandardMaterial({ map: speckleTex(), vertexColors: true, roughness: 0.95, metalness: 0 }),
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.25 }),
      bulb: new THREE.MeshBasicMaterial({ color: 0xffe2ad }),
      fire: new THREE.MeshBasicMaterial({ color: 0xff8a30 }),
      frost: new THREE.MeshBasicMaterial({ color: 0xdfe8ee }),
      glass: new THREE.MeshBasicMaterial({ color: 0xbcd0da, transparent: true, opacity: 0.07, depthWrite: false }),
      blob: new THREE.MeshBasicMaterial({ map: blobTex(), color: 0, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      beam: new THREE.MeshBasicMaterial({ color: 0xffe6bd, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    };
  }
  // 明かり
  const hemi = new THREE.HemisphereLight(0xdfe9f2, 0x8a6a48, 1);
  const top = new THREE.DirectionalLight(0xfff0d8, 1);
  top.castShadow = true;
  top.shadow.mapSize.set(1024, 1024);
  top.shadow.bias = -0.0006; top.shadow.normalBias = 0.03; top.shadow.radius = 5;
  const lamps = [0, 1].map(() => new THREE.PointLight(0xffc987, 0, 11, 1.7)), stoveL = new THREE.PointLight(0xff8a3a, 0, 6, 1.8), winL = [0, 1].map(() => new THREE.PointLight(0xcfe0f0, 0, 10, 1.6));
  root.add(hemi, top, top.target, ...lamps, stoveL, ...winL);
  for (const l of [hemi, top, ...lamps, stoveL, ...winL]) l.layers.enableAll();

  let key = '', cur: Inside | null = null, def: RoomDef | null = null, time = 0;
  let owned: { dispose(): void }[] = [];
  let beams: { mesh: THREE.Mesh; w: RoomWin }[] = [];
  let flame: THREE.Mesh | null = null;
  const inv = new THREE.Matrix4(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();

  const winPoint = (d: RoomDef, w: RoomWin, a: number, y: number, out = 0): V =>
    w.side === 'back' ? [a, y, d.hd + out] : w.side === 'left' ? [d.hw + out, y, a] : [-d.hw - out, y, a];

  function build(i: Inside) {
    const d = ROOMS[i.room], M = mats ??= makeMats(), H = d.h, bare = d.kind === 'shelter';
    // 隅・床ぎわ・天井ぎわの暗がり（置いた物の影とは別の、部屋の陰）
    const ao = (x: number, y: number, z: number) => {
      const e = (q: number, r: number) => 1 - 0.32 * Math.exp(-Math.max(0, q) / r);
      return e(y, 0.28) * e(H - y, 0.4) * e(d.hw - Math.abs(x), 0.35) * e(d.hd - Math.abs(z), 0.35) * 1.18;
    };
    const wood = new Mesher(ao), paint = new Mesher(ao), stone = new Mesher(ao), metal = new Mesher(ao);
    const pic = (tex: THREE.Texture, c: V, w: number, h: number, ry: number, o: { rx?: number; alpha?: boolean; own?: boolean } = {}) => {
      const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, transparent: !!o.alpha, alphaTest: o.alpha ? 0.4 : 0, side: THREE.DoubleSide });
      const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
      q.position.set(...c); q.rotation.set(o.rx ?? 0, ry, 0, 'YXZ');
      q.receiveShadow = true;
      body.add(q);
      owned.push(q.geometry, m, tex);
      return q;
    };
    const S = d.step, F = (z: number) => floorAt(d, z);

    // ---- 床：土間と板の間（1 枚ずつの板）
    stone.sheet([-d.hw, 0, -d.hd], [2 * d.hw, 0, 0], [0, 0, d.doma + d.hd], [0, 1, 0], bare ? srgb(116, 108, 98) : srgb(132, 128, 122));
    const pw = bare ? 0.2 : 0.135;
    for (let z = d.doma + pw / 2, k = 0; z < d.hd; z += pw, k++) {
      let x = -d.hw - rnd(k + 3) * 2;
      while (x < d.hw) {
        const len = bare ? 6 : 1.8 + 1.6 * rnd(k * 7 + x), x0 = Math.max(-d.hw, x), x1 = Math.min(d.hw, x + len);
        if (x1 > x0 + 0.02) wood.box([(x0 + x1) / 2, S - 0.02, z], [(x1 - x0) / 2, 0.02, pw / 2], bare ? srgb(158, 134, 104) : PINE, { tint: 0.2 });
        x += len;
      }
    }
    stone.sheet([-d.hw, S - 0.012, d.doma], [2 * d.hw, 0, 0], [0, 0, d.hd - d.doma], [0, 1, 0], srgb(92, 64, 40), 3);
    // 上がりかまち
    wood.box([0, S / 2 - 0.01, d.doma - 0.03], [d.hw, S / 2 + 0.012, 0.05], CEDAR);
    if (S > 0.3) wood.box([0, S * 0.24, d.doma - 0.27], [0.55, S * 0.24, 0.17], PINE);

    // ---- 壁
    const sides: { name: 'back' | 'left' | 'right' | 'front'; len: number; at: (a: number, y: number, o?: number) => V; n: V; dir: V }[] = [
      { name: 'back', len: d.hw, at: (a, y, o = 0) => [a, y, d.hd - o], n: [0, 0, -1], dir: [1, 0, 0] },
      { name: 'front', len: d.hw, at: (a, y, o = 0) => [a, y, -d.hd + o], n: [0, 0, 1], dir: [1, 0, 0] },
      { name: 'left', len: d.hd, at: (a, y, o = 0) => [d.hw - o, y, a], n: [-1, 0, 0], dir: [0, 0, 1] },
      { name: 'right', len: d.hd, at: (a, y, o = 0) => [-d.hw + o, y, a], n: [1, 0, 0], dir: [0, 0, 1] },
    ];
    const DW = bare ? 0.45 : 0.92, DH = bare ? 1.85 : 2.05;
    const span = (sd: typeof sides[0], a: number, y: number, ha: number, hy: number, o: number, th: number): [V, V] => {
      const c = sd.at(a, y, o), al = sd.dir[0] ? 0 : 2, h: V = [th, hy, th]; h[al] = ha; return [c, h];
    };
    for (const sd of sides) {
      const holes: { a0: number; a1: number; y0: number; y1: number }[] = d.wins.filter((w) => w.side === sd.name).map((w) => ({ a0: w.a - w.w, a1: w.a + w.w, y0: w.y0, y1: w.y1 }));
      if (sd.name === 'front') holes.push({ a0: -DW, a1: DW, y0: 0, y1: DH });
      // しっくいの壁（無人の小屋は板の壁）
      const cuts = [-sd.len, sd.len, ...holes.flatMap((h) => [h.a0, h.a1])].sort((a, b) => a - b);
      for (let k = 0; k + 1 < cuts.length; k++) {
        const a0 = cuts[k], a1 = cuts[k + 1];
        if (a1 - a0 < 1e-4) continue;
        const h = holes.find((q) => (a0 + a1) / 2 > q.a0 && (a0 + a1) / 2 < q.a1);
        for (const [y0, y1] of h ? [[0, h.y0], [h.y1, H]] : [[0, H]]) {
          if (y1 - y0 < 0.01) continue;
          if (!bare) paint.sheet(sd.at(a0, y0), [sd.dir[0] * (a1 - a0), 0, sd.dir[2] * (a1 - a0)], [0, y1 - y0, 0], sd.n, PLASTER);
          // 腰板（たて張り）。無人の小屋は天井まで板
          const top = bare ? y1 : Math.min(y1, 0.92);
          if (top > y0 + 0.02) {
            const n = Math.max(1, Math.round((a1 - a0) / 0.15)), w = (a1 - a0) / n;
            for (let q = 0; q < n; q++) { const [c, hh] = span(sd, a0 + (q + 0.5) * w, (y0 + top) / 2, w / 2, (top - y0) / 2, 0.012, 0.012); wood.box(c, hh, bare ? srgb(150, 122, 90) : CEDAR, { tint: 0.22 }); }
          }
        }
      }
      if (!bare) {
        // 腰板の見切り・まわり縁
        for (let k = 0; k + 1 < cuts.length; k++) {
          const a0 = cuts[k], a1 = cuts[k + 1], h = holes.find((q) => (a0 + a1) / 2 > q.a0 && (a0 + a1) / 2 < q.a1);
          if (a1 - a0 > 0.02 && !(h && h.y0 < 0.94)) { const [c, hh] = span(sd, (a0 + a1) / 2, 0.94, (a1 - a0) / 2, 0.022, 0.025, 0.025); wood.box(c, hh, DARK); }
        }
        const [c, hh] = span(sd, 0, H - 0.07, sd.len, 0.07, 0.03, 0.03); wood.box(c, hh, DARK);
      }
      // 柱
      const n = Math.max(1, Math.round((2 * sd.len) / 1.9));
      for (let q = 0; q <= n; q++) {
        const a = -sd.len + (2 * sd.len * q) / n;
        if (holes.some((h) => a > h.a0 - 0.1 && a < h.a1 + 0.1)) continue;
        const aa = Math.max(-sd.len + 0.06, Math.min(sd.len - 0.06, a)), [c, hh] = span(sd, aa, H / 2, 0.06, H / 2, 0.05, 0.05); wood.box(c, hh, bare ? CEDAR : DARK);
      }
    }
    // ---- 窓：枠・桟・ガラス
    for (const w of d.wins) {
      const sd = sides.find((q) => q.name === w.side)!, ym = (w.y0 + w.y1) / 2, hy = (w.y1 - w.y0) / 2;
      const put = (a: number, y: number, ha: number, hhy: number, o: number, th: number, col = DARK) => { const [c, h] = span(sd, a, y, ha, hhy, o, th); wood.box(c, h, col); };
      put(w.a, w.y0 - 0.02, w.w + 0.09, 0.03, 0.02, 0.11); // 窓台
      put(w.a, w.y1 + 0.035, w.w + 0.07, 0.035, -0.02, 0.06);
      for (const q of [-1, 1]) put(w.a + q * (w.w + 0.03), ym, 0.035, hy + 0.05, -0.02, 0.06);
      const n = Math.max(2, Math.round(w.w / 0.62));
      for (let q = 1; q < n; q++) put(w.a - w.w + (2 * w.w * q) / n, ym, 0.02, hy, -0.03, 0.018, CEDAR);
      put(w.a, w.y1 - (w.y1 - w.y0) * 0.24, w.w, 0.013, -0.03, 0.014, CEDAR);
      const g = new THREE.Mesh(new THREE.PlaneGeometry(2 * w.w, 2 * hy), M.glass);
      g.position.set(...winPoint(d, w, w.a, ym, 0.03)); g.rotation.y = w.side === 'back' ? Math.PI : w.side === 'left' ? -Math.PI / 2 : Math.PI / 2;
      body.add(g); owned.push(g.geometry);
      // 床に落ちる日ざし
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * 8), 3));
      const bm = new THREE.Mesh(bg, M.beam); bm.frustumCulled = false; bm.visible = false;
      body.add(bm); owned.push(bg); beams.push({ mesh: bm, w });
    }
    // ---- 戸口
    {
      const z = -d.hd;
      for (const s of [-1, 1]) wood.box([s * (DW + 0.05), DH / 2, z + 0.05], [0.055, DH / 2 + 0.05, 0.08], DARK);
      wood.box([0, DH + 0.05, z + 0.05], [DW + 0.1, 0.055, 0.08], DARK);
      if (bare) {
        for (let k = 0; k < 6; k++) wood.box([-DW + (k + 0.5) * DW / 3, DH / 2, z + 0.01], [DW / 6 - 0.003, DH / 2, 0.02], srgb(132, 104, 76), { tint: 0.25 });
        for (const y of [0.4, 1.45]) wood.box([0, y, z + 0.045], [DW, 0.05, 0.015], CEDAR);
        metal.box([DW - 0.1, 0.98, z + 0.06], [0.03, 0.07, 0.02], IRON);
      } else for (const s of [-1, 1]) {
        // 引き戸 2 枚：下は板、上はすりガラス
        const x = s * DW / 2, zz = z + (s < 0 ? 0.0 : 0.045);
        for (const q of [-1, 1]) wood.box([x + q * (DW / 2 - 0.045), DH / 2, zz], [0.045, DH / 2, 0.018], CEDAR);
        for (const y of [0.06, 0.78, 1.4, DH - 0.05]) wood.box([x, y, zz], [DW / 2, y === 0.06 ? 0.06 : 0.035, 0.017], CEDAR);
        wood.box([x, 0.4, zz - 0.004], [DW / 2 - 0.05, 0.36, 0.008], PINE);
        wood.box([x, (0.78 + DH) / 2, zz], [0.014, (DH - 0.78) / 2, 0.012], CEDAR);
        const g = new THREE.Mesh(new THREE.PlaneGeometry(DW - 0.1, DH - 0.85), M.frost); g.position.set(x, (0.8 + DH) / 2, zz - 0.006); body.add(g); owned.push(g.geometry);
        metal.box([x - s * (DW / 2 - 0.05), 1.0, zz + 0.02], [0.014, 0.08, 0.008], IRON);
      }
    }
    // ---- 天井：板と梁
    for (let x = -d.hw - 0.05; x < d.hw + 0.12; x += 0.24) wood.box([x, H + 0.01, 0], [0.12, 0.012, d.hd], bare ? srgb(140, 112, 82) : PINE_L, { tint: 0.12 });
    const nb = Math.max(2, Math.round((2 * d.hd) / 1.9));
    for (let k = 0; k <= nb; k++) wood.box([0, H - 0.1, -d.hd + 0.08 + ((2 * d.hd - 0.16) * k) / nb], [d.hw, 0.1, 0.075], bare ? CEDAR : BLACKWOOD);
    if (!bare) for (const x of [-d.hw * 0.36, d.hw * 0.36]) wood.box([x, H - 0.27, 0], [0.09, 0.1, d.hd], BLACKWOOD);

    // ---- つり下げの明かり
    const lampAt: V[] = bare ? [] : d.kind === 'lodge' ? [[-3.2, 2.2, 0.9], [3.6, 2.2, 1.2]] : [[-d.hw * 0.35, H - 0.55, 0.3], [d.hw * 0.5, H - 0.55, d.hd * 0.4]];
    lampAt.forEach((p, k) => {
      metal.cyl([p[0], (p[1] + H) / 2, p[2]], 0.008, H - p[1], IRON, { n: 5 });
      metal.cyl([p[0], p[1] + 0.06, p[2]], 0.21, 0.15, srgb(66, 82, 70), { r2: 0.05, n: 20 });
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), M.bulb); b.position.set(p[0], p[1] - 0.02, p[2]); body.add(b); owned.push(b.geometry);
      lamps[k].position.set(p[0], p[1] - 0.12, p[2]);
    });

    // ---- 家具
    for (const [k, f] of d.furn.entries()) furniture(f, k);
    function sign(text: string, c: V, ry: number, w = 0.62) {
      const al = Math.abs(Math.sin(ry)) > 0.5;
      wood.box([c[0] - Math.sin(ry) * 0.02, c[1], c[2] - Math.cos(ry) * 0.02], al ? [0.014, w * 0.19, w / 2 + 0.01] : [w / 2 + 0.01, w * 0.19, 0.014], CEDAR);
      pic(signTex(text), c, w, w * 0.375, ry);
    }
    function furniture(f: Furn, k: number) {
      const y = F(f.z), { x, z, w, d: dd, h } = f;
      if (!f.open) {
        const b = new THREE.Mesh(new THREE.PlaneGeometry(2 * w + 0.36, 2 * dd + 0.36), M.blob); b.rotation.x = -Math.PI / 2; b.position.set(x, y + 0.004, z); b.renderOrder = 1;
        body.add(b); owned.push(b.geometry);
      }
      const toIn = x < 0 ? Math.PI / 2 : -Math.PI / 2;
      switch (f.k) {
        case 'counter': {
          const n = Math.round((2 * dd) / 0.16);
          for (let q = 0; q < n; q++) wood.box([x + w - 0.03, y + h / 2 - 0.03, z - dd + ((q + 0.5) * 2 * dd) / n], [0.018, h / 2 - 0.03, dd / n - 0.003], CEDAR, { tint: 0.2 });
          for (const s of [-1, 1]) wood.box([x, y + h / 2 - 0.03, z + s * (dd - 0.02)], [w - 0.02, h / 2 - 0.03, 0.02], CEDAR);
          wood.box([x + 0.02, y + h - 0.025, z], [w + 0.05, 0.03, dd + 0.05], PINE_L);
          // 帳面・えんぴつ・呼び鈴・花びん
          paint.box([x + 0.08, y + h + 0.015, z - dd * 0.35], [0.12, 0.01, 0.17], WHITE, { ry: 0.12 });
          paint.box([x + 0.08, y + h + 0.027, z - dd * 0.35], [0.002, 0.003, 0.165], srgb(120, 120, 116), { ry: 0.12 });
          wood.box([x + 0.2, y + h + 0.012, z - dd * 0.1], [0.006, 0.005, 0.075], srgb(210, 150, 50), { ry: 0.5 });
          metal.cyl([x + 0.12, y + h + 0.03, z + dd * 0.28], 0.045, 0.045, srgb(196, 160, 84), { r2: 0.015 });
          paint.cyl([x - 0.06, y + h + 0.07, z + dd * 0.72], 0.04, 0.14, srgb(88, 110, 126), { r2: 0.025 });
          for (let q = 0; q < 5; q++) { const a = q * 1.3; paint.cyl([x - 0.06 + Math.cos(a) * 0.05, y + h + 0.24, z + dd * 0.72 + Math.sin(a) * 0.05], 0.004, 0.2, srgb(90, 120, 70), { n: 4, rx: Math.sin(a) * 0.3, rz: -Math.cos(a) * 0.3 }); paint.round([x - 0.06 + Math.cos(a) * 0.085, y + h + 0.345, z + dd * 0.72 + Math.sin(a) * 0.085], [0.022, 0.022, 0.022], [srgb(236, 236, 226), srgb(226, 170, 60), srgb(170, 120, 190)][q % 3], 0.02); }
          sign('受付', [x + 0.01, H - 0.5, z], Math.PI / 2, 0.8);
          metal.cyl([x - 0.01, H - 0.24, z - 0.3], 0.005, 0.3, IRON, { n: 4 }); metal.cyl([x - 0.01, H - 0.24, z + 0.3], 0.005, 0.3, IRON, { n: 4 });
          break;
        }
        case 'backshelf': case 'shelf': {
          const s = x < 0 ? 1 : -1, n = 4, shop = f.k === 'shelf';
          for (const q of [-1, 0, 1]) wood.box([x, y + h / 2, z + q * (dd - 0.02)], [w, h / 2, 0.02], CEDAR);
          wood.box([x - s * (w - 0.01), y + h / 2, z], [0.008, h / 2, dd], PINE);
          for (let r = 0; r <= n; r++) wood.box([x, y + 0.08 + ((h - 0.1) * r) / n, z], [w, 0.014, dd], PINE_L);
          for (let r = 0; r < n; r++) {
            const y0 = y + 0.094 + ((h - 0.1) * r) / n;
            for (let a = -dd + 0.1, q = 0; a < dd - 0.08; q++) {
              const rr = rnd(k * 31 + r * 17 + q);
              if (Math.abs(a) < 0.07) { a += 0.1; continue; }
              if (shop) {
                if (r === 3) { // カップ麺（ふつうの白い容器に、色の帯だけ）
                  for (const o of [0.08, -0.06]) { paint.cyl([x + s * o, y0 + 0.05, z + a], 0.036, 0.1, WHITE, { r2: 0.047 }); paint.cyl([x + s * o, y0 + 0.055, z + a], 0.0405, 0.035, [srgb(190, 70, 50), srgb(70, 120, 90), srgb(210, 160, 60)][Math.floor(a * 3 + 30) % 3], { r2: 0.0445 }); }
                  a += 0.105;
                } else if (r === 2) { // 水・飲み物
                  const c = [srgb(150, 190, 214), srgb(150, 190, 214), srgb(206, 146, 60)][Math.floor(a * 2.2 + 30) % 3];
                  for (const o of [0.08, -0.05]) { metal.cyl([x + s * o, y0 + 0.09, z + a], 0.032, 0.18, c); paint.cyl([x + s * o, y0 + 0.205, z + a], 0.014, 0.05, WHITE, { n: 8 }); }
                  a += 0.085;
                } else if (r === 1) { // 行動食の箱（ようかん・栄養バー）
                  const c = [srgb(120, 44, 48), srgb(196, 150, 60), srgb(60, 92, 74), srgb(222, 214, 196)][Math.floor(rr * 4)], hh = 0.045 + 0.05 * rnd(q + r);
                  paint.box([x + s * 0.03, y0 + hh, z + a + 0.06], [w * 0.7, hh, 0.055], c, { tint: 0.1 }); paint.box([x + s * (0.03 + w * 0.7), y0 + hh, z + a + 0.06], [0.002, hh * 0.4, 0.045], WHITE); a += 0.125;
                } else { paint.round([x + s * 0.02, y0 + 0.12, z + a + 0.13], [w * 0.72, 0.12, 0.12], srgb(168, 138, 96), 0.012); a += 0.29; }
              } else if (rr < 0.4) { const hh = 0.1 + 0.06 * rr; paint.box([x + s * 0.03, y0 + hh, z + a], [w * 0.55, hh, 0.016], [srgb(70, 90, 120), srgb(140, 60, 50), srgb(200, 190, 160), srgb(60, 80, 60)][q % 4], { tint: 0.2 }); a += 0.038; }
              else if (rr < 0.7) { paint.cyl([x + s * 0.03, y0 + 0.045, z + a + 0.04], 0.036, 0.09, [WHITE, srgb(90, 110, 130), srgb(170, 120, 80)][q % 3]); a += 0.1; }
              else { wood.box([x, y0 + 0.08, z + a + 0.1], [w * 0.7, 0.08, 0.095], PINE, { tint: 0.2 }); a += 0.23; }
            }
          }
          if (shop) {
            sign('売店', [x + s * (w + 0.03), Math.min(H - 0.35, y + h + 0.2), z], toIn, 0.72);
            if (!d.furn.some((o) => o.k === 'island')) goods(x + s * (w + 0.02), y, z, dd, s);
          }
          break;
        }
        case 'island': {
          wood.box([x, y + h - 0.03, z], [w, 0.025, dd], PINE_L);
          for (const a of [-1, 1]) for (const b of [-1, 1]) wood.box([x + a * (w - 0.05), y + h / 2, z + b * (dd - 0.05)], [0.03, h / 2, 0.03], CEDAR);
          wood.box([x, y + 0.24, z], [w - 0.04, 0.014, dd - 0.04], PINE);
          for (let q = 0; q < 3; q++) paint.round([x, y + 0.38, z - dd * 0.6 + q * dd * 0.6], [w * 0.6, 0.12, 0.2], [srgb(150, 120, 84), srgb(120, 128, 120), srgb(168, 140, 100)][q], 0.02);
          goods(x, y + h, z, dd, 0);
          break;
        }
        case 'stove': {
          stone.box([x, y + 0.02, z], [w, 0.025, dd], srgb(96, 90, 86));
          const bw = w * 0.5, bd = dd * 0.46;
          metal.round([x, y + 0.45, z], [bw, 0.26, bd], IRON, 0.03);
          for (const a of [-1, 1]) for (const b of [-1, 1]) metal.box([x + a * (bw - 0.05), y + 0.12, z + b * (bd - 0.05)], [0.02, 0.1, 0.02], IRON);
          metal.box([x, y + 0.72, z], [bw + 0.03, 0.015, bd + 0.03], IRON);
          // 焚き口の窓（戸口の側）
          metal.box([x, y + 0.45, z - bd - 0.012], [bw * 0.74, 0.17, 0.012], srgb(24, 24, 25));
          flame = new THREE.Mesh(new THREE.PlaneGeometry(bw * 1.2, 0.24), M.fire); flame.position.set(x, y + 0.45, z - bd - 0.027); flame.rotation.y = Math.PI; body.add(flame); owned.push(flame.geometry);
          for (let q = -2; q <= 2; q++) metal.box([x + q * bw * 0.24, y + 0.45, z - bd - 0.034], [0.005, 0.13, 0.004], IRON);
          metal.cyl([x, (y + 0.72 + H) / 2, z + bd * 0.45], 0.06, H - y - 0.72, srgb(44, 44, 46));
          for (const yy of [0.35, 0.8]) metal.cyl([x, y + 0.72 + (H - y - 0.72) * yy, z + bd * 0.45], 0.066, 0.03, STEEL);
          // やかん
          metal.cyl([x - bw * 0.35, y + 0.81, z - 0.04], 0.1, 0.14, srgb(176, 170, 156), { r2: 0.07 }); metal.cyl([x - bw * 0.35, y + 0.89, z - 0.04], 0.03, 0.03, IRON); metal.cyl([x - bw * 0.35 + 0.12, y + 0.84, z - 0.04], 0.012, 0.11, srgb(176, 170, 156), { rz: -0.8, n: 6 });
          // 囲いの柵
          for (const a of [-1, 1]) for (const b of [-1, 1]) metal.cyl([x + a * (w - 0.02), y + 0.32, z + b * (dd - 0.02)], 0.012, 0.6, STEEL, { n: 6 });
          for (const yy of [0.34, 0.61]) { for (const b of [-1, 1]) metal.box([x, y + yy, z + b * (dd - 0.02)], [w, 0.008, 0.008], STEEL); for (const a of [-1, 1]) metal.box([x + a * (w - 0.02), y + yy, z], [0.008, 0.008, dd], STEEL); }
          stoveL.position.set(x, y + 0.5, z - bd - 0.35);
          break;
        }
        case 'lowtable': {
          wood.box([x, y + h - 0.02, z], [w, 0.024, dd], srgb(160, 108, 64), { tint: 0.05 });
          for (const a of [-1, 1]) { wood.box([x + a * (w - 0.12), y + h / 2 - 0.02, z], [0.035, h / 2 - 0.02, dd * 0.75], CEDAR); }
          for (let q = 0; q < 4; q++) { const cx = x - w * 0.65 + q * w * 0.43, cz = z + (q % 2 ? 1 : -1) * dd * 0.45; paint.cyl([cx, y + h + 0.04, cz], 0.026, 0.075, [srgb(92, 112, 104), srgb(178, 150, 116)][q % 2], { r2: 0.036 }); }
          metal.cyl([x + w * 0.1, y + h + 0.08, z], 0.075, 0.16, srgb(150, 60, 44), { r2: 0.055 }); metal.cyl([x + w * 0.1, y + h + 0.17, z], 0.03, 0.03, IRON);
          // 座布団
          const n = w > 1 ? 3 : 2;
          for (const s of [-1, 1]) for (let q = 0; q < n; q++) paint.round([x + (q - (n - 1) / 2) * (w * 1.9 / n), y + 0.032, z + s * (dd + 0.36)], [0.25, 0.032, 0.25], [srgb(92, 42, 46), srgb(46, 62, 88), srgb(98, 84, 48)][(q + (s > 0 ? 1 : 0)) % 3], 0.03, (rnd(q + s) - 0.5) * 0.2);
          break;
        }
        case 'bench': case 'windowseat': {
          const alongX = w >= dd;
          const n = 3, t = alongX ? dd : w;
          for (let q = 0; q < n; q++) { const o = -t + ((q + 0.5) * 2 * t) / n; wood.box(alongX ? [x, y + h - 0.02, z + o] : [x + o, y + h - 0.02, z], alongX ? [w, 0.02, t / n - 0.004] : [t / n - 0.004, 0.02, dd], PINE_L); }
          for (const s of [-0.8, 0.8]) wood.box(alongX ? [x + s * w, y + h / 2 - 0.02, z] : [x, y + h / 2 - 0.02, z + s * dd], alongX ? [0.03, h / 2 - 0.02, t * 0.85] : [t * 0.85, h / 2 - 0.02, 0.03], CEDAR);
          if (f.k === 'windowseat') for (let q = -1; q <= 1; q++) paint.round([x + q * w * 0.55, y + h + 0.02, z], [0.24, 0.022, dd * 0.9], [srgb(92, 42, 46), srgb(66, 82, 70), srgb(46, 62, 88)][q + 1], 0.02);
          break;
        }
        case 'shoes': {
          const nx = Math.round(w / 0.17), ny = 4;
          for (let q = 0; q <= nx; q++) wood.box([x - w + (2 * w * q) / nx, y + h / 2, z], [0.012, h / 2, dd], CEDAR);
          for (let q = 0; q <= ny; q++) wood.box([x, y + 0.02 + ((h - 0.03) * q) / ny, z], [w, 0.012, dd], PINE);
          for (let r = 0; r < ny; r++) for (let q = 0; q < nx; q++) if (rnd(r * 13 + q + k) < 0.45) for (const s of [-1, 1]) {
            const cx = x - w + (2 * w * (q + 0.5)) / nx + s * 0.055, y0 = y + 0.034 + ((h - 0.03) * r) / ny, c = [srgb(110, 78, 48), srgb(70, 74, 78), srgb(120, 50, 40), srgb(62, 78, 56)][Math.floor(rnd(r * 5 + q * 3) * 4)];
            paint.round([cx, y0 + 0.035, z + 0.02], [0.042, 0.035, 0.13], c, 0.02); paint.round([cx, y0 + 0.09, z - 0.05], [0.04, 0.06, 0.055], c, 0.02); paint.box([cx, y0 + 0.006, z + 0.02], [0.044, 0.008, 0.134], srgb(28, 26, 24));
          }
          break;
        }
        case 'packs': {
          for (const s of [-1, 1]) wood.box([x + s * (w - 0.03), y + h / 2, z], [0.03, h / 2, dd * 0.8], CEDAR);
          for (const yy of [0.12, h * 0.56]) for (let q = 0; q < 4; q++) wood.box([x, y + yy, z - dd * 0.7 + q * dd * 0.45], [w, 0.014, dd * 0.18], PINE);
          const cs = [srgb(44, 92, 70), srgb(178, 66, 44), srgb(48, 74, 122), srgb(196, 150, 48), srgb(84, 84, 92)], n = Math.max(2, Math.floor(w / 0.24));
          for (const [r, yy] of [0.134, h * 0.56 + 0.014].entries()) for (let q = 0; q < n; q++) if (rnd(q + r * 9 + k) < 0.72) {
            const cx = x - w + 0.24 + (q * (2 * w - 0.48)) / Math.max(1, n - 1), c = cs[(q * 2 + r) % 5], hh = r ? 0.27 : 0.29;
            paint.round([cx, y + yy + hh, z], [0.155, hh, 0.13], c, 0.09, (rnd(q) - 0.5) * 0.3); paint.round([cx, y + yy + 2 * hh + 0.02, z], [0.135, 0.05, 0.12], c, 0.045);
            paint.round([cx, y + yy + hh * 0.8, z + 0.14], [0.1, hh * 0.5, 0.04], c.clone().multiplyScalar(0.8), 0.03);
          }
          sign('ザック置き場', [x, Math.min(H - 0.3, y + h + 0.16), -d.hd + 0.07], 0, 0.86);
          break;
        }
        case 'post': {
          wood.box([x, y + 0.42, z], [0.05, 0.42, 0.05], CEDAR);
          wood.box([x, y + 0.98, z], [w * 0.75, 0.17, dd * 0.75], PINE); wood.box([x, y + 1.17, z + 0.02], [w * 0.85, 0.018, dd], DARK);
          paint.box([x, y + 1.06, z + dd * 0.76], [w * 0.45, 0.012, 0.004], srgb(18, 16, 14));
          pic(signTex('登山届'), [x, y + 0.92, z + dd * 0.77], w * 1.1, w * 0.41, 0);
          // 用紙の束とえんぴつ
          paint.box([x + w + 0.1, y + 0.86, z - 0.02], [0.105, 0.012, 0.15], WHITE); wood.box([x + w + 0.1, y + 0.83, z - 0.02], [0.14, 0.014, 0.18], PINE_L); wood.box([x + w + 0.1, y + 0.41, z - 0.06], [0.03, 0.41, 0.03], CEDAR);
          break;
        }
        case 'board': {
          wood.box([x, y + 1.62, z], [w, w * 0.64, 0.025], DARK);
          pic(noticeTex(), [x, y + 1.62, z + 0.031], w * 1.92, w * 1.2, 0);
          break;
        }
        case 'noren': {
          // 廊下の入口：奥は暗く、のれんが下がる
          const s = x > 0 ? -1 : 1;
          paint.box([x, y + h / 2, z], [0.012, h / 2, dd], srgb(58, 46, 36));
          for (const q of [-1, 1]) wood.box([x + s * 0.03, y + h / 2, z + q * (dd + 0.04)], [0.05, h / 2 + 0.04, 0.045], DARK);
          wood.box([x + s * 0.03, y + h + 0.02, z], [0.05, 0.05, dd + 0.08], DARK);
          metal.box([x + s * 0.08, y + h - 0.09, z], [0.009, 0.009, dd + 0.02], srgb(120, 90, 50));
          for (const q of [-1, 1]) { paint.box([x + s * 0.08, y + h - 0.45, z + q * dd * 0.505], [0.005, 0.35, dd * 0.48], srgb(62, 92, 140), { ry: q * 0.05 }); paint.box([x + s * 0.09, y + h - 0.72, z + q * dd * 0.505], [0.004, 0.014, dd * 0.47], srgb(214, 214, 204), { ry: q * 0.05 }); }
          break;
        }
        case 'wood': {
          for (const s of [-1, 1]) wood.box([x + s * w * 0.95, y + h / 2, z], [0.015, h / 2, dd], CEDAR);
          for (let r = 0; r < 4; r++) for (let q = 0; q < 3; q++) wood.cyl([x - w * 0.6 + q * w * 0.6 + (r % 2) * 0.03, y + 0.07 + r * h * 0.24, z], 0.052 + 0.014 * rnd(r * 3 + q), dd * 1.8, [srgb(150, 116, 80), srgb(120, 92, 66), srgb(176, 142, 104)][(r + q) % 3], { rx: Math.PI / 2, n: 8 });
          break;
        }
        case 'broom': {
          wood.cyl([x, 0.75, z], 0.012, 1.2, PINE_L, { n: 6, rx: -0.12 }); wood.cyl([x, 0.13, z + 0.075], 0.09, 0.26, srgb(150, 126, 74), { r2: 0.025, n: 10 });
          break;
        }
      }
    }
    /** おみやげ：この小屋に置いてある品（手ぬぐい・バッジ・T シャツ）を並べる。side 0 は平台、±1 は棚の横の壁 */
    function goods(x: number, y: number, z: number, dd: number, side: number) {
      const list = souvenirsAt(i.name), tex = (id: string, w: number, h: number) => { const t = new THREE.CanvasTexture(souvenirCanvas(id, w, h)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
      const ten = list.filter((q) => q.kind === 'tenugui'), bad = list.filter((q) => q.kind === 'badge'), tee = list.filter((q) => q.kind === 'tshirt');
      if (side === 0) {
        ten.forEach((q, k) => { for (let n = 0; n < 2; n++) pic(tex(q.id, 128, 256), [x - 0.05 + n * 0.02, y + 0.012 + n * 0.012, z - dd + 0.24 + k * 0.42 + n * 0.02], 0.34, 0.62, 0, { rx: -Math.PI / 2 }); });
        // バッジの台（斜めの板）
        wood.box([x + 0.02, y + 0.09, z + dd * 0.45], [0.3, 0.09, 0.02], CEDAR);
        bad.forEach((q, k) => pic(tex(q.id, 96, 96), [x - 0.18 + k * 0.2, y + 0.1, z + dd * 0.45 - 0.023], 0.15, 0.15, Math.PI, { alpha: true }));
        // T シャツ：横棒にかける
        for (const s of [-1, 1]) wood.box([x + s * 0.36, y + 0.42, z + dd * 0.8], [0.018, 0.42, 0.018], CEDAR);
        wood.box([x, y + 0.84, z + dd * 0.8], [0.38, 0.014, 0.014], CEDAR);
        tee.forEach((q) => pic(tex(q.id, 256, 256), [x, y + 0.5, z + dd * 0.8 - 0.02], 0.62, 0.62, Math.PI, { alpha: true }));
      } else {
        // 棚の奥の側の壁に、横木へ掛ける
        const zz = z + dd + 0.32, xw = side > 0 ? -d.hw + 0.07 : d.hw - 0.07, ry = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        if (zz + 0.2 < d.hd) { wood.box([xw, 1.86, zz - 0.05], [0.014, 0.014, 0.3], CEDAR); ten.forEach((q, k) => pic(tex(q.id, 128, 256), [xw + side * 0.02, 1.52, zz - 0.22 + k * 0.3], 0.27, 0.66, ry)); }
        bad.forEach((q, k) => pic(tex(q.id, 96, 96), [x + side * 0.012, y + 0.62, z - dd * 0.62 + k * 0.19], 0.13, 0.13, ry, { alpha: true }));
        tee.forEach((q) => pic(tex(q.id, 256, 256), [x + side * 0.015, y + 1.02, z + dd * 0.5], 0.5, 0.5, ry, { alpha: true }));
      }
    }
    // 壁の額（オリジナルの山の絵）
    if (!bare) {
      const px = d.kind === 'lodge' ? 2.85 : d.kind === 'hut' ? 2.0 : d.hw * 0.72;
      wood.box([px, 1.75, -d.hd + 0.03], [0.5, 0.36, 0.02], BLACKWOOD);
      const t = new THREE.CanvasTexture(souvenirCanvas('tenugui-clouds', 512, 340)); t.colorSpace = THREE.SRGBColorSpace;
      pic(t, [px, 1.75, -d.hd + 0.055], 0.88, 0.6, 0);
    }

    for (const [m, mat, cast] of [[wood, M.wood, true], [paint, M.paint, true], [stone, M.stone, false], [metal, M.metal, true]] as const) {
      const q = new THREE.Mesh(m.build(), mat); q.castShadow = cast; q.receiveShadow = true; q.frustumCulled = false; body.add(q); owned.push(q.geometry);
    }
    body.traverse((o) => o.layers.set(LAYER_NEAR));
    // 上からの光（影をつくる）。天井板に邪魔されないように、天井のすぐ下から
    top.position.set(-d.hw * 0.25, H - 0.32, -d.hd * 0.2); top.target.position.set(d.hw * 0.12, 0, d.hd * 0.16);
    const c = top.shadow.camera, R = Math.hypot(d.hw, d.hd); c.left = -R; c.right = R; c.top = R; c.bottom = -R; c.near = -R; c.far = H + R; c.updateProjectionMatrix();
    const big = d.wins.slice().sort((a, b) => b.w - a.w);
    winL.forEach((l, k) => { const w = big[k]; l.userData.on = !!w; if (w) { const p = winPoint(d, w, w.a, (w.y0 + w.y1) / 2, -0.7); l.position.set(...p); l.userData.k = w.w; } });
  }
  function clear() {
    for (const o of owned) o.dispose();
    owned = []; beams = []; flame = null;
    body.clear();
  }
  const clipPoly = (P: [number, number][], ax: 0 | 1, lim: number, s: number) => {
    const out: [number, number][] = [];
    P.forEach((p, i) => {
      const q = P[(i + 1) % P.length], a = (lim - p[ax]) * s, b = (lim - q[ax]) * s;
      if (a >= 0) out.push(p);
      if (a * b < 0) { const u = a / (a - b); out.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]); }
    });
    return out;
  };

  return {
    scene,
    show(i) {
      const k = i ? `${i.placeId}/${i.room}` : '';
      cur = i;
      if (k === key) return;
      key = k; clear(); def = null;
      if (!i) return;
      def = ROOMS[i.room];
      build(i);
      root.position.set(i.cx, i.y, i.cz); root.rotation.y = i.yaw;
      root.updateMatrixWorld(true);
      inv.copy(root.matrixWorld).invert();
    },
    update(dt, o) {
      if (!def || !mats) return;
      time += dt;
      // 外の露出（夜は明るめ）に引っぱられないように、明かりの強さを割り戻す
      const e = 1.12 / o.exposure, bare = def.kind === 'shelter', lamp = bare ? 0 : 1 - 0.55 * o.day;
      hemi.intensity = (0.22 + 1.35 * o.day + (bare ? 0 : 0.4)) * e * (bare ? 1.15 : 1);
      top.intensity = ((bare ? 0.05 : 0.95) + 0.75 * o.day) * e;
      top.castShadow = o.shadows;
      top.color.setHex(o.day > 0.5 ? 0xfff0dc : 0xffd6a0);
      for (const l of lamps) l.intensity = lamp * 14 * e;
      mats.bulb.color.setRGB(1.5 * e, 1.22 * e, 0.8 * e);
      const fl = o.stove ? 0.8 + 0.12 * Math.sin(time * 9.1) + 0.1 * Math.sin(time * 14.7 + 1) + 0.06 * Math.sin(time * 23) : 0;
      stoveL.intensity = fl * 3.4 * e;
      if (flame) { flame.visible = o.stove; mats.fire.color.setRGB(2.2 * fl * e, 0.8 * fl * e, 0.18 * fl * e); }
      for (const l of winL) l.intensity = l.userData.on ? 9 * l.userData.k * o.day * e : 0;
      mats.frost.color.setRGB(0.02 + 0.78 * o.day, 0.025 + 0.82 * o.day, 0.04 + 0.86 * o.day);
      // 窓からの日ざしが床に落ちる形
      const sd = v1.copy(o.sun).transformDirection(inv);
      mats.beam.opacity = Math.min(0.34, o.sunI * 0.4);
      for (const b of beams) {
        const inward = b.w.side === 'back' ? sd.z : b.w.side === 'left' ? sd.x : -sd.x;
        b.mesh.visible = false;
        if (o.sunI < 0.05 || sd.y < 0.05 || inward < 0.05) continue;
        const fy = def.step + 0.004;
        let P = ([[-1, 0], [1, 0], [1, 1], [-1, 1]] as const).map(([a, y]): [number, number] => {
          const [x, yy, z] = winPoint(def!, b.w, b.w.a + a * b.w.w, y ? b.w.y1 : b.w.y0), u = (yy - fy) / sd.y;
          return [x - sd.x * u, z - sd.z * u];
        });
        P = clipPoly(P, 0, def.hw, 1); P = clipPoly(P, 0, -def.hw, -1); P = clipPoly(P, 1, def.hd, 1); P = clipPoly(P, 1, def.doma, -1);
        if (P.length < 3) continue;
        const at = b.mesh.geometry.attributes.position as THREE.BufferAttribute, n = Math.min(8, P.length), idx: number[] = [];
        for (let k = 0; k < n; k++) at.setXYZ(k, P[k][0], fy, P[k][1]);
        for (let k = 1; k + 1 < n; k++) idx.push(0, k, k + 1);
        at.needsUpdate = true; b.mesh.geometry.setIndex(idx); b.mesh.visible = true;
      }
    },
    seesOutside(cam) {
      if (!def || !cur) return true;
      const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      return def.wins.some((w) => {
        const b = new THREE.Box3();
        for (const a of [-1, 1]) for (const y of [w.y0, w.y1]) b.expandByPoint(v2.set(...winPoint(def!, w, w.a + a * w.w, y)).applyMatrix4(root.matrixWorld));
        return fr.intersectsBox(b.expandByScalar(0.05));
      });
    },
    through(from, x, y, z) {
      if (!def) return true;
      const a = v1.copy(from).applyMatrix4(inv), b = v2.set(x, y, z).applyMatrix4(inv);
      return def.wins.some((w) => {
        const ax = w.side === 'back' ? 'z' : 'x', lim = w.side === 'back' ? def!.hd : w.side === 'left' ? def!.hw : -def!.hw;
        const u = (lim - a[ax]) / (b[ax] - a[ax]);
        if (!(u > 0 && u < 1)) return false;
        const py = a.y + (b.y - a.y) * u, pa = w.side === 'back' ? a.x + (b.x - a.x) * u : a.z + (b.z - a.z) * u;
        return Math.abs(pa - w.a) < w.w && py > w.y0 && py < w.y1;
      });
    },
    floorY(x, z) {
      if (!def || !cur) return 0;
      return cur.y + floorAt(def, v1.set(x, cur.y, z).applyMatrix4(inv).z);
    },
  };
}
