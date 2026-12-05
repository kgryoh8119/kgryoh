// 中継のヘリコプター。よくある小型の単発ヘリ（報道でよく使われる形）の寸法に合わせて作る。
// 特定の会社の色・ロゴ・登録記号は使わない。
//   胴：輪切りの形（幅・上・下）を前から後ろへ並べて、なめらかにつなぐ（ロフト）。窓・帯・扉のすき間は、表面の各点の色を計算して絵（テクスチャ）に描いて貼る。
//   主回転翼 3 枚（直径約 10.7m）・尾の回転翼 2 枚（左側）・水平尾翼と端板・上下の垂直尾翼・そり・機首の下の中継カメラ。
// +Z が機首、+X が機体の左。原点は地面（そりの下）。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export interface Heli { g: THREE.Group; spin: (dt: number) => void }

// 輪切り：[z, 幅, 上の高さ, 下の高さ]
const SECTIONS: [number, number, number, number][] = [
  [2.72, 0.06, 1.16, 1.0],
  [2.62, 0.62, 1.48, 0.62],
  [2.38, 1.08, 1.86, 0.44],
  [2.0, 1.36, 2.12, 0.36],
  [1.4, 1.5, 2.28, 0.33],
  [0.6, 1.54, 2.32, 0.33],
  [-0.2, 1.5, 2.34, 0.36],
  [-0.95, 1.36, 2.34, 0.5],
  [-1.6, 1.0, 2.3, 0.86],
  [-2.15, 0.56, 2.14, 1.36],
  [-2.7, 0.42, 2.04, 1.56],
  [-4.8, 0.3, 2.0, 1.68],
  [-7.0, 0.2, 1.98, 1.76],
  [-7.42, 0.14, 1.96, 1.8],
];

function fuselage(body: THREE.Color, stripe: THREE.Color): { geo: THREE.BufferGeometry; map: THREE.Texture } {
  const pts = SECTIONS.map((s) => new THREE.Vector3(s[0], s[1], 0));
  const hts = SECTIONS.map((s) => new THREE.Vector3(s[2], s[3], 0));
  const c1 = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5), c2 = new THREE.CatmullRomCurve3(hts, false, 'catmullrom', 0.5);
  const RINGS = 110, SEG = 64, N = 2.6; // N：角の丸さ（2 で楕円、大きいほど四角）
  const ring = (t: number) => { const a = c1.getPoint(t), b = c2.getPoint(t); return { z: a.x, w: Math.max(0.02, a.y), top: b.x, bot: b.y }; };
  const section = (r: ReturnType<typeof ring>, ang: number) => {
    const c = Math.cos(ang), s = Math.sin(ang), h = r.top - r.bot;
    return [(r.w / 2) * Math.sign(c) * Math.abs(c) ** (2 / N), (r.top + r.bot) / 2 + (h / 2) * Math.sign(s) * Math.abs(s) ** (2 / N)];
  };
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS, r = ring(t);
    for (let j = 0; j <= SEG; j++) { const [x, y] = section(r, -Math.PI / 2 + (j / SEG) * Math.PI * 2); pos.push(x, y, r.z); uv.push(t, j / SEG); }
  }
  const R = SEG + 1;
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEG; j++) {
    const a = i * R + j, b = a + 1, c = a + R, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  // 前と後ろのふた
  for (const [rg, flip] of [[0, false], [RINGS, true]] as const) {
    const ci = pos.length / 3; let sx = 0, sy = 0, sz = 0;
    for (let j = 0; j < SEG; j++) { sx += pos[(rg * R + j) * 3]; sy += pos[(rg * R + j) * 3 + 1]; sz += pos[(rg * R + j) * 3 + 2]; }
    pos.push(sx / SEG, sy / SEG, sz / SEG); uv.push(rg / RINGS, 0.5);
    for (let j = 0; j < SEG; j++) { const a = rg * R + j, b = a + 1; if (flip) idx.push(ci, b, a); else idx.push(ci, a, b); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();

  // 塗り分け：胴の表面の各点（前後 z・高さの割合 u・横の割合 s）で色を決め、絵に描く（ふちがなめらかになるよう 2×2 で平均）
  const glass = new THREE.Color(0x141c26), belly = new THREE.Color(0xb4b8be), seam = body.clone().multiplyScalar(0.78);
  const pick = (z: number, x: number, u: number, w: number): THREE.Color => {
    const s = Math.abs(x) / (w / 2); // 0 中央 〜 1 横
    if (z > 1.78 && z < 2.66 && u > 0.26) return Math.abs(x) < 0.03 && u > 0.5 ? body : glass;     // 前の窓（真ん中に柱）
    if (z > 0.94 && z <= 1.7 && u > 0.5 && u < 0.91 && s > 0.55) return glass;                     // 前の扉の窓
    if (z > -0.48 && z < 0.78 && u > 0.52 && u < 0.88 && s > 0.6) return glass;                    // 後ろの扉の窓
    if (z > 0.94 && z < 1.78 && u > 0.93 && s < 0.45) return glass;                                 // 天井の窓
    if (s > 0.6 && u > 0.2 && u < 0.93 && (Math.abs(z - 0.86) < 0.012 || Math.abs(z + 0.56) < 0.012 || Math.abs(z - 1.76) < 0.012)) return seam; // 扉のすき間
    if (z > -6.6 && z <= 1.78 && u > 0.27 && u < 0.36) return stripe;                               // 帯
    if (u < 0.13 && z > -1.8) return belly;
    return body;
  };
  const TW = 1024, TH = 256, cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
  const cx = cv.getContext('2d')!, img = cx.createImageData(TW, TH);
  const SS = 2, rings = Array.from({ length: TW * SS }, (_, i) => ring((i + 0.5) / (TW * SS)));
  for (let i = 0; i < TW; i++) for (let j = 0; j < TH; j++) {
    let r = 0, g = 0, b = 0;
    for (let a = 0; a < SS; a++) for (let c = 0; c < SS; c++) {
      const rg = rings[i * SS + a], ang = -Math.PI / 2 + ((j * SS + c + 0.5) / (TH * SS)) * Math.PI * 2;
      const [x, y] = section(rg, ang), k = pick(rg.z, x, (y - rg.bot) / (rg.top - rg.bot), rg.w);
      r += k.r; g += k.g; b += k.b;
    }
    const o = ((TH - 1 - j) * TW + i) * 4, n = SS * SS;
    // 色は線形の値なので、絵（sRGB）に直して書く
    const c = new THREE.Color(r / n, g / n, b / n).convertLinearToSRGB();
    img.data[o] = c.r * 255; img.data[o + 1] = c.g * 255; img.data[o + 2] = c.b * 255; img.data[o + 3] = 255;
  }
  cx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return { geo, map };
}

/** (z, y) の多角形を厚み t の板にする（尾翼） */
function fin(pts: [number, number][], t: number): THREE.BufferGeometry {
  const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: true, bevelThickness: t * 0.3, bevelSize: t * 0.3, bevelSegments: 1 });
  g.rotateY(-Math.PI / 2); g.translate(t / 2, 0, 0);
  return g;
}

export function makeHeli(bodyHex: number, stripeHex: number): Heli {
  const g = new THREE.Group();
  const body = new THREE.Color(bodyHex), stripe = new THREE.Color(stripeHex);

  const mBody = new THREE.MeshPhongMaterial({ color: bodyHex, shininess: 70, specular: 0x555555 });
  const mStripe = new THREE.MeshPhongMaterial({ color: stripeHex, shininess: 70, specular: 0x444444 });
  const mDark = new THREE.MeshPhongMaterial({ color: 0x2a2d33, shininess: 30 });
  const mMetal = new THREE.MeshPhongMaterial({ color: 0x8a9098, shininess: 80, specular: 0x888888 });
  const mLens = new THREE.MeshPhongMaterial({ color: 0x0a0d14, shininess: 120, specular: 0xaaaaaa });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = g) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o;
  };
  const fu = fuselage(body, stripe);
  add(fu.geo, new THREE.MeshPhongMaterial({ map: fu.map, shininess: 70, specular: 0x555555 }));

  // エンジンの覆い・空気の取り入れ口・排気口・回転翼の軸の覆い
  add(new RoundedBoxGeometry(1.0, 0.55, 2.3, 3, 0.22), mBody, 0, 2.38, -0.6);
  for (const x of [-0.5, 0.5]) add(new THREE.BoxGeometry(0.03, 0.22, 0.5), mDark, x, 2.42, 0.05);
  const ex = add(new THREE.CylinderGeometry(0.15, 0.17, 0.45, 14), mDark, 0, 2.42, -1.85); ex.rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.16, 0.3, 0.38, 16), mBody, 0, 2.82, 0.05);
  add(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 10), mMetal, 0, 3.1, 0.05);

  // 尾：水平尾翼と端板、上下の垂直尾翼、尾のそり
  add(new RoundedBoxGeometry(2.3, 0.07, 0.5, 2, 0.03), mBody, 0, 1.9, -5.9);
  for (const x of [-1.15, 1.15]) add(fin([[-5.7, 1.72], [-5.85, 2.18], [-6.15, 2.18], [-6.15, 1.72]], 0.04), mStripe, x, 0, 0);
  add(fin([[-6.85, 1.92], [-7.2, 2.95], [-7.5, 2.98], [-7.46, 1.9]], 0.07), mStripe);
  add(fin([[-6.9, 1.8], [-7.42, 1.78], [-7.5, 1.3], [-7.25, 1.28]], 0.06), mBody);
  add(new THREE.BoxGeometry(0.03, 0.03, 0.5), mMetal, 0, 1.25, -7.25);

  // そり（前が反り上がった管）と、胴へつなぐ曲がった横の管
  const tube = (p: [number, number, number][], r: number) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q))), 40, r, 8), mMetal);
  for (const x of [-1.12, 1.12]) tube([[x, 0.05, -1.4], [x, 0.05, 0.4], [x, 0.05, 1.45], [x, 0.11, 1.82], [x, 0.32, 1.98]], 0.045);
  for (const z of [1.05, -0.75]) tube([[-1.12, 0.05, z], [-1.0, 0.3, z], [-0.7, 0.44, z], [0, 0.46, z], [0.7, 0.44, z], [1.0, 0.3, z], [1.12, 0.05, z]], 0.04);

  // 機首の下の中継カメラ（丸い台に、前を向いたレンズ）
  add(new THREE.BoxGeometry(0.1, 0.28, 0.1), mDark, 0, 0.42, 2.42);
  add(new THREE.SphereGeometry(0.24, 18, 14), mDark, 0, 0.24, 2.48);
  const lens = add(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 16), mLens, 0, 0.22, 2.71); lens.rotation.x = Math.PI / 2;

  // 主回転翼：羽根 3 枚（少し上へしなる）と、回っているときのうっすらした円
  const rotor = new THREE.Group(); rotor.position.set(0, 3.2, 0.05); g.add(rotor);
  add(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 16), mMetal, 0, 0, 0, rotor);
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Group(); arm.rotation.y = i * Math.PI * 2 / 3; rotor.add(arm);
    const bg = new THREE.BoxGeometry(0.34, 0.045, 5.05); bg.translate(0, 0, 0.3 + 2.525);
    const b = add(bg, mDark, 0, 0, 0, arm); b.rotation.x = -0.04;
    add(new THREE.BoxGeometry(0.34, 0.046, 0.25), mStripe, 0, 0, 0, b).position.z = 5.2; // 羽根の先の色
  }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(5.35, 48), new THREE.MeshBasicMaterial({ color: 0x2a2e34, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }));
  disc.rotation.x = -Math.PI / 2; disc.position.set(0, 3.24, 0.05); g.add(disc);

  // 尾の回転翼（左側、直径約 1.9m）
  const tail = new THREE.Group(); tail.position.set(0.16, 2.12, -7.3); g.add(tail);
  add(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 10), mMetal, 0, 0, 0, tail).rotation.z = Math.PI / 2;
  for (let i = 0; i < 2; i++) add(new THREE.BoxGeometry(0.03, 1.9, 0.13), mDark, 0.06, 0, 0, tail).rotation.x = i * Math.PI;
  const tdisc = new THREE.Mesh(new THREE.CircleGeometry(0.95, 24), disc.material); tdisc.rotation.y = Math.PI / 2; tdisc.position.set(0.22, 2.12, -7.3); g.add(tdisc);

  // 灯：上の赤い点滅灯、左（赤）右（緑）の航空灯、尾の白
  const beacon = add(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 }), 0, 2.68, -1.45);
  add(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff3030 }), 1.17, 1.95, -5.75);
  add(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: 0x30ff60 }), -1.17, 1.95, -5.75);
  add(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, 1.95, -7.48);
  // アンテナ
  add(new THREE.BoxGeometry(0.02, 0.35, 0.12), mDark, 0, 0.18, -0.6).rotation.x = 0.3;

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

// ---- 外のモデル（glTF / .glb）を使う ------------------------------------------------------------
// shonan/assets/heli/ に model.glb と heli.json を置くとビルドに入る。画面に .glb を落としても試せる（その場だけ）。
export interface HeliModelOpt {
  /** 機首を +Z に向けるための回転（度）。モデルが -Z 向きなら 180、+X 向きなら -90 など */
  rotateY?: number;
  /** 全長（m）に大きさを合わせる。既定 11（小型の報道ヘリ） */
  length?: number;
  /** 主回転翼・尾の回転翼の部品の名前（省略すると名前から推測：main rotor / blade / tail rotor など） */
  mainRotor?: string; tailRotor?: string;
  /** 回す軸（部品の座標で "x" | "y" | "z"）。既定は主回転翼 y・尾 x */
  mainAxis?: 'x' | 'y' | 'z'; tailAxis?: 'x' | 'y' | 'z';
  /** 出典（「データと推定について」に出る。CC-BY などで表記が要るときは必ず書く） */
  credit?: string;
}

/** 読み込んだモデルを、機首 +Z・地面 0・全長 length に合わせて包む。回転翼の部品が見つかれば回す */
export function heliFromModel(src: THREE.Object3D, opt: HeliModelOpt = {}): Heli {
  const model = src.clone(true);
  const inner = new THREE.Group(); inner.add(model);
  inner.rotation.y = THREE.MathUtils.degToRad(opt.rotateY ?? 0);
  inner.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3());
  const k = (opt.length ?? 11) / Math.max(size.z, 1e-6);
  inner.scale.setScalar(k); inner.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(inner);
  const c = box.getCenter(new THREE.Vector3());
  inner.position.set(-c.x, -box.min.y, -c.z);
  const g = new THREE.Group(); g.add(inner);
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.castShadow = true; m.receiveShadow = false; }
  });
  const find = (name: string | undefined, re: RegExp, not?: RegExp) => {
    let hit: THREE.Object3D | undefined;
    model.traverse((o) => { if (hit) return; if (name ? o.name === name : re.test(o.name) && !(not && not.test(o.name))) hit = o; });
    return hit;
  };
  const main = find(opt.mainRotor, /main.?rotor|rotor.?main|^rotor$|mainblade|propeller.?main|blades?$/i, /tail/i);
  const tail = find(opt.tailRotor, /tail.?rotor|rotor.?tail|tailblade|tail.?prop/i);
  const ma = opt.mainAxis ?? 'y', ta = opt.tailAxis ?? 'x';
  // カメラ（機首の下）の位置：箱の前・下のあたり
  box = new THREE.Box3().setFromObject(g);
  g.userData.cam = new THREE.Vector3(0, box.min.y + (box.max.y - box.min.y) * 0.12, box.max.z + 0.1);
  return {
    g,
    spin(dt: number) {
      if (main) main.rotation[ma] -= dt * 23.3;
      if (tail) tail.rotation[ta] += dt * 61;
    },
  };
}
