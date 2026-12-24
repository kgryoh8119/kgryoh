// 山頂標柱（木の柱に山の名前と標高を縦書き）と、小さな石積み（ケルン）・三角点・祠。近くの山頂にだけ置く
// 小屋の前の道標（焦げ茶の板に白い字で「〇〇方面」）も、近くの小屋にだけ置く
import * as THREE from 'three';
import { guideposts } from '../sim/guideposts.ts';
import { heightAt, trailDistAt, nearestTrail, type Terrain, type Place, type HutBox } from '../sim/terrain.ts';
import { peakDef } from '../sim/mountains.ts';
import { LAYER_NEAR } from './shared.ts';

function plateTexture(name: string, alt: number): THREE.CanvasTexture {
  const W = 128, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  // 木目の板
  // 風雨にさらされた白っぽい木
  g.fillStyle = '#ddd3c0';
  g.fillRect(0, 0, W, H);
  g.globalAlpha = 0.12;
  for (let i = 0; i < 26; i++) {
    g.fillStyle = i % 2 ? '#8a6a40' : '#c8a878';
    g.fillRect(0, (i * 37) % H, W, 2 + (i % 3));
  }
  g.globalAlpha = 1;
  // 縦書きの山の名前
  const chars = [...name];
  const size = Math.min(64, Math.floor((H - 150) / chars.length));
  g.fillStyle = '#1a1410';
  g.font = `bold ${size}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  chars.forEach((ch, i) => g.fillText(ch, W / 2, 30 + size / 2 + i * size * 1.02));
  // 標高
  g.font = 'bold 26px system-ui, sans-serif';
  g.save();
  g.translate(W / 2, H - 62);
  g.fillText(`${alt.toLocaleString()}`, 0, 0);
  g.font = '20px system-ui, sans-serif';
  g.fillText('m', 0, 28);
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const postGeo = new THREE.BoxGeometry(0.16, 1.7, 0.16).translate(0, 0.85, 0);
const capGeo = new THREE.ConeGeometry(0.13, 0.14, 4).rotateY(Math.PI / 4).translate(0, 1.77, 0);
const postMat = new THREE.MeshLambertMaterial({ color: 0x8a7a64 });
const stoneMat = new THREE.MeshLambertMaterial({ color: 0x8a8680, flatShading: true }), redStone = new THREE.MeshLambertMaterial({ color: 0x9a7058, flatShading: true });
const benchMark = new THREE.MeshLambertMaterial({ color: 0xd6d2c8 });
const shrineMat = new THREE.MeshLambertMaterial({ color: 0x5a4030 });
const roofMat = new THREE.MeshLambertMaterial({ color: 0x6a6e72 });
const boardMat = new THREE.MeshLambertMaterial({ color: 0x3a2a1e });
/** 頂上に祠がある山（槍ヶ岳は別に作る） */
const SHRINE = new Set(['奥穂高岳']);

/**
 * 槍ヶ岳の頂上の祠の場所：登山道が登り着いた点から、登ってきた向きにまっすぐ 2.4 m 先
 * （頂上の岩を並べるときも、ここは空ける）
 */
export function shrineSpot(t: Terrain, pl: Place): { x: number; z: number; yaw: number } | null {
  if (pl.name !== '槍ヶ岳') return null;
  // 穂先を作り直した地形では、山頂の岩場の北の端
  if (t.yari) return { ...t.yari.shrine };
  const top = pl.top ?? pl;
  const hit = nearestTrail(t, top.x, top.z);
  const P = hit.trail.pts;
  const a = P[Math.max(0, hit.index - 2)], b = P[Math.min(P.length - 1, hit.index + 2)];
  const low = a.y < b.y ? a : b;
  let dx = top.x - low.x, dz = top.z - low.z;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l; dz /= l;
  // 祠の正面は登ってくる人のほう
  return { x: top.x + dx * 2.4, z: top.z + dz * 2.4, yaw: Math.atan2(-dx, -dz) };
}

/** 風雨で白っぽくなった木 */
const oldWood = new THREE.MeshLambertMaterial({ color: 0xa8a294 });
const oldWoodD = new THREE.MeshLambertMaterial({ color: 0x6e685e });
const shrineDark = new THREE.MeshLambertMaterial({ color: 0x2c2620 });

/** 風雨で銀灰色になった木目（節・割れ・釘）。x 方向に木目が走る */
function weatheredTex(seed: number, base: [number, number, number], contrast: number): THREE.CanvasTexture {
  const W = 256, H = 64;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const im = g.createImageData(W, H);
  const kx = [0.23, 0.71].map((v) => (((v + seed * 0.37) % 1) * W)), ky = [0.35, 0.7].map((v) => (((v + seed * 0.21) % 1) * H));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // 木目は節をよけて曲がる
    let yy = y + 2.2 * Math.sin(x / 41 + seed) + 1.2 * Math.sin(x / 17 + seed * 3);
    let knot = 0;
    for (let k = 0; k < 2; k++) {
      const dx = (x - kx[k]) / 15, dy = (y - ky[k]) / 5, e = Math.exp(-(dx * dx + dy * dy));
      yy += 5 * e * Math.sign(y - ky[k] || 1);
      knot = Math.max(knot, Math.exp(-(dx * dx * 9 + dy * dy * 4)));
    }
    const fine = Math.sin(yy * 1.9 + seed) * 0.5 + Math.sin(yy * 0.83 + seed * 2) * 0.6 + Math.sin(yy * 4.1) * 0.25;
    const crack = Math.sin(yy * 0.47 + seed * 5) > 0.985 ? 1 : 0;
    const v = 1 + contrast * (0.16 * fine - 0.5 * crack - 0.45 * knot) + 0.05 * Math.sin(x * 12.9 + y * 78.2 + seed);
    const o = (y * W + x) * 4;
    for (let q = 0; q < 3; q++) im.data[o + q] = Math.max(0, Math.min(255, base[q] * v));
    im.data[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const tx = new THREE.CanvasTexture(c);
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 4;
  return tx;
}

/**
 * 槍ヶ岳の頂上：岩を積んだ上の小さな木の祠。
 * 登山中の写真（正面・斜め）から：高さは土台の岩を除いて 1 m ほど。平入りの切妻（棟は正面と平行）で、屋根は棟と平行な白っぽい厚板、
 * 棟は上の開いた太い木、妻に破風板。まわりは濃い色の柱と縦板で、正面と奥は板の片側があいて向こうの空が見える。
 * 床は厚い板で、断面が台形の 2 本の太い木に載る。正面の下に、赤い「奉納」・白い筆文字の「槍ヶ岳」・小さな「3180m」の板をひもで留める
 */
function makeYariSummit(pl: Place, t: Terrain): THREE.Group {
  const g = new THREE.Group();
  const sp = shrineSpot(t, pl)!;
  g.position.set(sp.x, heightAt(t, sp.x, sp.z), sp.z);
  g.rotation.y = sp.yaw;
  const lam = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map });
  // 日と風にさらされた屋根は銀灰色、陰になる柱と壁は焦げ茶
  const pale = [1, 2, 3].map((k) => lam(weatheredTex(k, [158, 154, 145], 1.7)));
  const mid = [4, 5].map((k) => lam(weatheredTex(k, [132, 122, 110], 1.1)));
  const dark = [6, 7].map((k) => lam(weatheredTex(k, [98, 90, 82], 1.2)));
  const beam = lam(weatheredTex(8, [122, 114, 104], 1.8));
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, rx = 0, ry = 0, rz = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.rotation.set(rx, ry, rz);
    g.add(b);
    return b;
  };
  /** 縦に木目が走る板 */
  const vbox = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, ry = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(h, w, d), m);
    b.position.set(x, y, z);
    b.rotation.set(0, ry, Math.PI / 2, 'YXZ');
    g.add(b);
    return b;
  };
  /** (z, y) の断面を x の向きに伸ばした木 */
  const prism = (pts: [number, number][], len: number, x: number, m: THREE.Material) => {
    const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
    const e = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
    e.rotateY(Math.PI / 2);
    // 面ごとに木目の座標を付け直す（長い向きに木目）
    const q = e.attributes.position, uv = e.attributes.uv;
    for (let i = 0; i < q.count; i++) uv.setXY(i, q.getX(i) / 0.9, (q.getY(i) + q.getZ(i)) / 0.16);
    const b = new THREE.Mesh(e, m);
    b.position.x = x - len / 2;
    g.add(b);
    return b;
  };
  // ---- 土台：岩の積み重なり（平たく割れた角ばった岩）。上に向かって小さく
  const rocks = [0x77766f, 0x8d8f86, 0x7c7573, 0x99998d].map((c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
  const RB = 0.3;
  const rock = (x: number, y: number, z: number, w: number, h: number, d: number, k: number) => {
    const G = new THREE.BoxGeometry(1, 1, 1, 2, 1, 2).toNonIndexed();
    const q = G.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const a = q.getX(i), b = q.getY(i), c = q.getZ(i);
      const j = (n: number) => { const v = Math.sin(a * 91.7 + b * 47.3 + c * 133.1 + k * 17.9 + n * 71.1) * 4373.7; return (v - Math.floor(v) - 0.5) * 0.36; };
      q.setXYZ(i, a + j(1), b + j(2) * 0.8, c + j(3));
    }
    G.computeVertexNormals();
    const m = new THREE.Mesh(G, rocks[k % rocks.length]);
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    m.rotation.set(Math.sin(k * 3.1) * 0.16, k * 1.3, Math.sin(k * 5.3) * 0.16);
    g.add(m);
  };
  for (let k = 0; k < 13; k++) {
    const a = k * 0.483 + 0.2, rr = 0.56 + 0.16 * Math.sin(k * 7.7);
    rock(Math.cos(a) * rr * 1.15, 0.04, Math.sin(a) * rr, 0.42 + 0.14 * Math.sin(k * 2.3), 0.26 + 0.1 * Math.sin(k * 4.1), 0.36 + 0.1 * Math.cos(k * 3.7), k);
  }
  for (let k = 0; k < 6; k++) rock((k % 3 - 1) * 0.32, 0.13, (k < 3 ? -1 : 1) * 0.17, 0.42, 0.3, 0.4, k + 20);
  // ---- 台の 2 本の太い木（前後に渡し、正面に台形の断面が見える）
  for (const s of [-1, 1]) {
    const S = new THREE.Shape([[-0.15, 0.1], [0.15, 0.1], [0.12, 0.03], [0.05, -0.02], [-0.05, -0.02], [-0.12, 0.03]].map(([x, y]) => new THREE.Vector2(x, y)));
    const lg = new THREE.Mesh(new THREE.ExtrudeGeometry(S, { depth: 0.74, bevelEnabled: false }), beam);
    lg.position.set(s * 0.27, RB, -0.35);
    g.add(lg);
  }
  const y0 = RB + 0.1;
  // 床の厚板（2 枚）
  box(0.76, 0.05, 0.3, 0, y0 + 0.025, 0.16, mid[0]);
  box(0.75, 0.05, 0.3, 0.005, y0 + 0.022, -0.15, mid[1]);
  // ---- 柱・縦板の壁
  const bw = 0.6, bd = 0.44, f = y0 + 0.05, bodyH = 0.5, top = f + bodyH;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) vbox(0.06, bodyH, 0.06, sx * bw / 2, f + bodyH / 2, sz * bd / 2, dark[0]);
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
    vbox(bd / 3 - 0.012, bodyH - 0.02, 0.022, sx * (bw / 2 - 0.004), f + bodyH / 2, (k - 1) * (bd / 3 - 0.01), k % 2 ? dark[1] : dark[0], Math.PI / 2);
  }
  // 横木（足もと・腰・頭）
  for (const sz of [-1, 1]) {
    box(bw + 0.02, 0.06, 0.045, 0, f + 0.03, sz * bd / 2, dark[1]);
    box(bw + 0.12, 0.055, 0.06, 0, top - 0.02, sz * bd / 2, dark[0]);
  }
  for (const sx of [-1, 1]) {
    box(0.04, 0.05, bd + 0.02, sx * (bw / 2 + 0.018), f + 0.13, 0, dark[1]);
    box(0.06, 0.055, bd + 0.14, sx * bw / 2, top + 0.005, 0, dark[0]);
  }
  // 中の板：正面から見て左の柱のわきから半分あまり。右はあいていて向こうが見える
  for (let k = 0; k < 2; k++) vbox(0.155, bodyH - 0.06, 0.025, -bw / 2 + 0.11 + k * 0.16, f + bodyH / 2, -0.04 + k * 0.006, dark[k]);
  // 奥の腰板
  box(bw - 0.05, 0.13, 0.025, 0, f + 0.1, -bd / 2 + 0.01, dark[1]);
  // ---- 屋根：棟と平行な厚板を、下から重ねて葺く。軒に向かって少し反る
  const L = 0.98, ridgeY = top + 0.235, eaveZ = 0.42;
  const prof = (u: number): [number, number] => [eaveZ * u, ridgeY - 0.27 * u + 0.05 * u * u];
  const NP = 5;
  for (const s of [-1, 1]) for (let k = 0; k < NP; k++) {
    const [z0, ya] = prof(k / NP), [z1, yb] = prof((k + 1) / NP + 0.03);
    const a = Math.atan2(ya - yb, z1 - z0);
    const b = box(L + 0.012 * Math.sin(k * 5 + s), 0.028, Math.hypot(z1 - z0, ya - yb) + 0.012, 0.006 * Math.sin(k * 3 + s), (ya + yb) / 2 + 0.012, s * (z0 + z1) / 2, pale[(k + (s > 0 ? 0 : 1)) % 3], s * (a + 0.05));
    // 釘
    if (s > 0) for (let n = -2; n <= 2; n++) {
      const nail = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.004, 0.009), shrineDark);
      nail.position.set(n * 0.215, 0.0155, 0.012);
      b.add(nail);
    }
  }
  // 棟の太い木（上が開いた形。両端は少し長い）
  prism([[-0.045, ridgeY + 0.0], [0.045, ridgeY + 0.0], [0.075, ridgeY + 0.095], [-0.075, ridgeY + 0.095]], L + 0.08, 0, beam);
  // 妻：三角の板と、二重の破風板
  for (const sx of [-1, 1]) {
    const S = new THREE.Shape([[-bd / 2 - 0.03, top], [bd / 2 + 0.03, top], [0, ridgeY - 0.015]].map(([x, y]) => new THREE.Vector2(x, y)));
    const tri = new THREE.ExtrudeGeometry(S, { depth: 0.02, bevelEnabled: false });
    tri.rotateY(Math.PI / 2);
    const m = new THREE.Mesh(tri, dark[1]);
    m.position.x = sx * (bw / 2) - 0.01;
    g.add(m);
    for (const s of [-1, 1]) for (const [dx, h, dn] of [[0.012, 0.075, 0.03], [-0.03, 0.06, 0.045]]) {
      for (let k = 0; k < 3; k++) {
        const [z0, ya] = prof(k / 3), [z1, yb] = prof((k + 1) / 3);
        box(0.026, h, Math.hypot(z1 - z0, ya - yb) + 0.012, sx * (L / 2 + dx), (ya + yb) / 2 - dn, s * (z0 + z1) / 2, k % 2 ? mid[0] : mid[1], s * Math.atan2(ya - yb, z1 - z0));
      }
    }
  }
  // ---- 正面の下の板。左右のふちをひもで柱に留める
  {
    const c = document.createElement('canvas');
    c.width = 640; c.height = 272;
    const q = c.getContext('2d')!;
    q.drawImage(weatheredTex(11, [146, 134, 122], 0.8).image as HTMLCanvasElement, 0, 0, 640, 272);
    q.textAlign = 'center';
    q.textBaseline = 'middle';
    const serif = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif';
    q.fillStyle = '#b3261c';
    q.font = `bold 46px ${serif}`;
    q.fillText('奉', 210, 40);
    q.fillText('納', 400, 40);
    // 筆の字：少しずつ傾け、太らせる
    q.fillStyle = q.strokeStyle = '#f3efe6';
    q.lineWidth = 5;
    q.lineJoin = 'round';
    for (const [ch, x, y, sz, r] of [['槍', 180, 166, 168, -0.04], ['ヶ', 318, 194, 92, 0.05], ['岳', 452, 160, 172, 0.03]] as const) {
      q.save();
      q.translate(x, y);
      q.rotate(r);
      q.font = `bold ${sz}px ${serif}`;
      q.fillText(ch, 0, 0);
      q.strokeText(ch, 0, 0);
      q.restore();
    }
    q.font = 'bold 34px system-ui, sans-serif';
    q.fillText('3180m', 566, 66);
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = 8;
    const face = lam(tx), w = 0.68, h = 0.27, zf = bd / 2 + 0.115, yb = f + 0.085;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), [mid[0], mid[0], mid[0], mid[0], face, mid[0]]);
    b.position.set(0, yb, zf);
    b.rotation.x = -0.05;
    g.add(b);
    const rope = new THREE.MeshLambertMaterial({ color: 0xb9b2a4 });
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.006, 5, 10), rope);
      loop.position.set(s * (w / 2 - 0.004), yb + 0.095 - k * 0.063, zf);
      loop.rotation.set(0.3, 0, s * 0.5);
      g.add(loop);
    }
  }
  // 三角点（白っぽい石の角柱）
  const bm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.18).translate(0, 0.08, 0), benchMark);
  bm.position.set(-0.9, heightAt(t, sp.x - 0.9, sp.z) - g.position.y, 0.9);
  g.add(bm);
  g.traverse((c) => { c.layers.set(LAYER_NEAR); (c as THREE.Mesh).castShadow = true; });
  return g;
}

/** 燕岳の山頂：柱の標識はなく、「燕岳頂上」と彫った一辺約 30 cm の低い石と、三角点だけ */
function makeTsubakuroSummit(pl: Place, t: Terrain): THREE.Group {
  const g = new THREE.Group(), top = pl.top ?? pl, x = top.x + 0.9, z = top.z + 0.5, y = heightAt(t, x, z);
  g.position.set(x, y, z);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const q = c.getContext('2d')!;
  q.fillStyle = '#b9b5ab'; q.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 420; i++) { q.fillStyle = ['#8d8a83', '#d6d2c8', '#a39f96'][i % 3]; q.fillRect((i * 37) % 128, (i * 71 + (i >> 4) * 13) % 128, 2, 2); }
  q.fillStyle = '#2c2925'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = 'bold 50px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif';
  q.fillText('燕岳', 64, 38); q.fillText('頂上', 64, 92);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const face = new THREE.MeshLambertMaterial({ map });
  // 上の面が少し手前へ傾いた、低い石。字は上の面と正面
  const s = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.24, 0.3).translate(0, 0.06, 0), [benchMark, benchMark, face, benchMark, face, benchMark]);
  s.rotation.x = 0.1;
  const bm = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.22, 0.17).translate(0, 0.05, 0), benchMark);
  bm.position.set(-0.7, heightAt(t, x - 0.7, z - 0.2) - y, -0.2);
  g.add(s, bm);
  g.traverse((o) => { o.layers.set(LAYER_NEAR); (o as THREE.Mesh).castShadow = true; });
  return g;
}

/** 北穂高岳の北峰（標識のある山頂）：焦げ茶の鉄の丸い柱に、縦に「三一〇六m」の字と、矢羽の板「北穂高岳」。足もとは平たい角ばった石（2025 年 9 月と 2021 年 8 月の写真から。寸法は推定） */
const ironPost = new THREE.MeshLambertMaterial({ color: 0x46352c }), rustPost = new THREE.MeshLambertMaterial({ color: 0x7a3f2a }), steelPost = new THREE.MeshLambertMaterial({ color: 0xb4b8ba }), inkMat = new THREE.MeshLambertMaterial({ color: 0x26221f }), greyPost = new THREE.MeshLambertMaterial({ color: 0x6b6058 }), yellowTop = new THREE.MeshLambertMaterial({ color: 0xc9a02e });
function makeKitahoSummit(pl: Place, t: Terrain): THREE.Group {
  const g = new THREE.Group(), top = pl.top ?? pl, x = top.x + 1.2, z = top.z - 0.7, y = heightAt(t, x, z);
  g.position.set(x, y, z);
  // 字は、小屋から石段を上がってきた人と、南峰の側から来た人の両方が読める
  const yaw = Math.atan2(top.x - x, top.z - z);
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.5, 10).translate(0, 0.85, 0), ironPost), new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.03, 10).translate(0, 2.11, 0), ironPost));
  const c = document.createElement('canvas');
  c.width = 64; c.height = 384;
  const q = c.getContext('2d')!;
  q.fillStyle = '#46352c'; q.fillRect(0, 0, 64, 384);
  q.fillStyle = '#f0ebdf'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = 'bold 50px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif';
  [...'三一〇六m'].forEach((h, i) => q.fillText(h, 32, 48 + i * 70));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const face = new THREE.MeshLambertMaterial({ map }), name = new THREE.MeshLambertMaterial({ map: armTexture('北穂高岳') });
  for (const r of [0, Math.PI]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.72), face);
    m.position.set(Math.sin(yaw + r) * 0.058, 1.1, Math.cos(yaw + r) * 0.058); m.rotation.y = yaw + r;
    // 矢羽の板：左の端が柱の外へ出て、右の端がとがる
    const s = new THREE.Shape([[-0.2, -0.11], [0.72, -0.11], [0.86, 0], [0.72, 0.11], [-0.2, 0.11]].map(([a, b]) => new THREE.Vector2(a, b)));
    const u = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.16), name), k = r ? -1 : 1;
    u.position.set(Math.cos(yaw) * 0.28 + Math.sin(yaw) * 0.085 * k, 1.78, -Math.sin(yaw) * 0.28 + Math.cos(yaw) * 0.085 * k); u.rotation.y = yaw + r;
    g.add(m, u);
    if (!r) { const b = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }).translate(0, 0, -0.015), boardMat); b.position.set(0, 1.78, 0); b.scale.z = 5; b.rotation.y = yaw; g.add(b); }
  }
  // 柱の根もとを押さえる石と、まわりの平たい石
  for (let i = 0; i < 22; i++) {
    const near = i < 8, a = i * 2.4, rr = near ? 0.2 + (i % 3) * 0.09 : 0.9 + ((i * 7) % 11) * 0.28, px = Math.cos(a) * rr, pz = Math.sin(a) * rr;
    if (Math.hypot(x + px - top.x, z + pz - top.z) < 0.75) continue;
    const w = near ? 0.24 + (i % 3) * 0.05 : 0.5 + ((i * 5) % 7) * 0.09, h = near ? 0.15 : 0.12 + (i % 4) * 0.03;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0).scale(w, h, w * (0.7 + (i % 5) * 0.1)), stoneMat);
    st.position.set(px, heightAt(t, x + px, z + pz) - y + h * 0.3 + (near && i > 4 ? 0.12 : 0), pz); st.rotation.set(0.08 * ((i % 5) - 2), i * 1.3, 0.07 * ((i % 7) - 3));
    g.add(st);
  }
  g.traverse((o) => { o.layers.set(LAYER_NEAR); (o as THREE.Mesh).castShadow = true; });
  return g;
}

/**
 * 谷川岳の 2 つの山頂の柱（2025 年 10 月と 2026 年 5 月の記録の写真）：灰色に枯れた角材に、白い字を縦に。頭は黄色い。
 * トマの耳は重なった灰色の岩の上、オキの耳は赤茶の土と石の上で、わきに大きな岩のかたまり。字は一般的な書体。寸法と、山頂の点からのずれは推定
 */
const TANIGAWA_POST: Record<string, { h: number; text: string; alt: string; dx: number; dz: number }> = {
  トマの耳: { h: 1.3, text: '谷川岳トマの耳', alt: '1963m', dx: 1.5, dz: 0.6 }, オキの耳: { h: 1.6, text: '谷川岳オキの耳', alt: '1977m', dx: -3.4, dz: 1.2 },
};
function makeTanigawaSummit(pl: Place, t: Terrain): THREE.Group {
  const q = TANIGAWA_POST[pl.name], g = new THREE.Group(), top = pl.top ?? pl, x = top.x + q.dx, z = top.z + q.dz, y = heightAt(t, x, z), toma = pl.name === 'トマの耳', W = 0.2, lift = toma ? 0.18 : 0.04;
  g.position.set(x, y, z);
  const yaw = Math.atan2(top.x - x, top.z - z), hw = W / 2;
  const post = new THREE.Mesh(new THREE.BoxGeometry(W, q.h + 0.4, W).translate(0, (q.h - 0.4) / 2 + lift, 0), greyPost), cap = new THREE.Mesh(new THREE.BoxGeometry(W * 1.01, 0.02, W * 1.01).translate(0, q.h + lift + 0.008, 0), yellowTop);
  post.rotation.y = cap.rotation.y = yaw; g.add(post, cap);
  const c = document.createElement('canvas'); c.width = 96; c.height = 640;
  const k = c.getContext('2d')!; k.fillStyle = '#6b6058'; k.fillRect(0, 0, 96, 640);
  for (let i = 0; i < 26; i++) { k.fillStyle = i % 2 ? 'rgba(40,32,28,0.22)' : 'rgba(170,160,150,0.16)'; k.fillRect((i * 37) % 96, 0, 1 + (i % 3), 640); }
  k.fillStyle = '#ecebe4'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.font = 'bold 68px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif';
  [...q.text].forEach((s, i) => k.fillText(s, 48, 50 + i * 76)); k.font = 'bold 34px "Hiragino Sans", "Noto Sans JP", sans-serif'; k.fillText(q.alt, 48, 600);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const face = new THREE.MeshLambertMaterial({ map });
  for (const r of [0, Math.PI]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.94, q.h * 0.94), face); m.position.set(Math.sin(yaw + r) * (hw + 0.004), q.h * 0.5 + lift, Math.cos(yaw + r) * (hw + 0.004)); m.rotation.y = yaw + r; g.add(m); }
  // 石：柱の根もとの積み石と、まわりの岩。人の立つ山頂の点は空ける
  const rock = (px: number, pz: number, w: number, h: number, up: number, i: number, mat = stoneMat) => {
    if (Math.hypot(x + px - top.x, z + pz - top.z) < 0.8 + w * 0.6 || (i > 8 && trailDistAt(t, x + px, z + pz) < 0.55 + w * 0.5)) return;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0).scale(w, h, w * (0.7 + (i % 5) * 0.1)), mat);
    st.position.set(px, heightAt(t, x + px, z + pz) - y + h * 0.14 + up, pz); st.rotation.set(0.12 * ((i % 5) - 2), i * 1.3, 0.1 * ((i % 7) - 3)); g.add(st);
  };
  for (let i = 0; i < 9; i++) { const a = i * 2.4, rr = 0.24 + (i % 3) * 0.1; rock(Math.cos(a) * rr, Math.sin(a) * rr, 0.26 + (i % 3) * 0.06, 0.18, i > 5 ? 0.12 : 0, i, toma ? stoneMat : redStone); }
  for (let i = 9; i < (toma ? 40 : 26); i++) { const a = i * 2.4, rr = 0.9 + ((i * 7) % 13) * 0.26; rock(Math.cos(a) * rr, Math.sin(a) * rr, 0.5 + ((i * 5) % 7) * (toma ? 0.13 : 0.08), 0.24 + (i % 4) * (toma ? 0.1 : 0.05), 0, i, toma || i % 3 ? stoneMat : redStone); }
  // オキの耳のわきの、大きな岩のかたまり
  if (!toma) for (const [e, s, w, h, i] of [[-1.6, 1, 1.5, 0.9, 41], [-2.4, -0.4, 1.3, 1.1, 42], [-1.9, -1.5, 1, 0.7, 43], [-2.2, 0.5, 1, 1.5, 44]]) rock(e, s, w, h, 0, i);
  // トマの耳の東のへり：低い黒い鉄の柱とロープ
  if (toma) {
    const F: [number, number, number][] = [[3.4, -4], [4, -2], [4.1, 0.2], [3.8, 2.4], [3.1, 4.4]].map(([e, s]) => [e, heightAt(t, x + e, z + s) - y, s]);
    F.forEach((p, i) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 6).translate(p[0], p[1] + 0.4, p[2]), inkMat); g.add(m);
      const n = F[i + 1];
      if (n) { const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(p[0], p[1] + 0.8, p[2]), new THREE.Vector3((p[0] + n[0]) / 2, (p[1] + n[1]) / 2 + 0.45, (p[2] + n[2]) / 2), new THREE.Vector3(n[0], n[1] + 0.8, n[2])); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 8, 0.014, 5), inkMat)); }
    });
  }
  g.traverse((o) => { o.layers.set(LAYER_NEAR); (o as THREE.Mesh).castShadow = true; });
  return g;
}

/**
 * 鍋割山の柱（2026 年 12 月と 10 月の記録の写真）：灰色の角材に、白い字で「鍋割山」と「標高一二七二、五米」。まわりは白っぽい丸太と石で土を止めた段。
 * 字は一般的な書体。寸法と、段の数・向きは推定（低い南の側に置く）
 */
function makeNabewariSummit(pl: Place, t: Terrain): THREE.Group {
  const g = new THREE.Group(), top = pl.top ?? pl, x = top.x + 1.4, z = top.z + 0.9, y = heightAt(t, x, z), W = 0.18, H = 1.75;
  g.position.set(x, y, z);
  const yaw = Math.atan2(top.x - x, top.z - z), post = new THREE.Mesh(new THREE.BoxGeometry(W, H + 0.4, W).translate(0, (H - 0.4) / 2, 0), greyPost);
  post.rotation.y = yaw; g.add(post);
  const face = (text: string, size: number, step: number) => {
    const c = document.createElement('canvas'); c.width = 80; c.height = 800;
    const k = c.getContext('2d')!; k.fillStyle = '#7d7871'; k.fillRect(0, 0, 80, 800);
    for (let i = 0; i < 24; i++) { k.fillStyle = i % 2 ? 'rgba(50,46,42,0.2)' : 'rgba(190,186,178,0.16)'; k.fillRect((i * 31) % 80, 0, 1 + (i % 3), 800); }
    k.fillStyle = '#f3f1ea'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.font = `bold ${size}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif`;
    [...text].forEach((s, i) => k.fillText(s, s === '、' ? 58 : 40, 60 + i * step - (s === '、' ? step * 0.3 : 0)));
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    return new THREE.MeshLambertMaterial({ map });
  };
  const name = face('鍋割山', 66, 100), alt = face('標高一二七二、五米', 56, 78);
  for (let i = 0; i < 4; i++) { const r = yaw + (i * Math.PI) / 2, m = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.95, H * 0.97), i % 2 ? alt : name); m.position.set(Math.sin(r) * (W / 2 + 0.004), H * 0.5, Math.cos(r) * (W / 2 + 0.004)); m.rotation.y = r; g.add(m); }
  // 土止め：低い側へ 2 段。白っぽい丸太を杭で留め、すそに石
  let ax = 0, az = 1, lo = Infinity;
  for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8, h = heightAt(t, x + Math.sin(a) * 4, z + Math.cos(a) * 4); if (h < lo) { lo = h; ax = Math.sin(a); az = Math.cos(a); } }
  const pale = new THREE.MeshLambertMaterial({ color: 0xb9b0a0 }), at = (o: number, f: number): [number, number] => [ax * f + az * o, az * f - ax * o], hy = (o: number, f: number) => { const [p, q] = at(o, f); return heightAt(t, x + p, z + q) - y; };
  for (const [j, f] of [1.15, 2.3].entries()) for (let i = 0; i < 3; i++) {
    const o = (i - 1) * 1.75 + j * 0.3, [p, q] = at(o, f - Math.abs(i - 1) * 0.22);
    if (trailDistAt(t, x + p, z + q) < 1 || Math.hypot(x + p - top.x, z + q - top.z) < 1) continue;
    const a = hy(o - 0.85, f), b = hy(o + 0.85, f), log = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 1.75, 8).rotateZ(Math.PI / 2), pale);
    log.position.set(p, (a + b) / 2 + 0.06, q); log.rotation.order = 'YXZ'; log.rotation.set(0, Math.atan2(ax, az) + (i - 1) * 0.12, Math.atan2(b - a, 1.7)); g.add(log);
    for (const e of [-0.6, 0.6]) { const [r, s] = at(o + e, f + 0.12), m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6), pale); m.position.set(r, hy(o + e, f + 0.12) + 0.02, s); g.add(m); }
    for (let k = 0; k < 4; k++) { const e = -0.7 + k * 0.45, [r, s] = at(o + e, f + 0.32 + 0.12 * (k % 2)), w = 0.22 + 0.08 * ((i + k + j) % 3), st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0).scale(w, w * 0.62, w * 0.85), stoneMat); st.position.set(r, hy(o + e, f + 0.32) + 0.02, s); st.rotation.set(0.2 * (k - 1), k * 1.7 + i, 0.15 * (i - 1)); g.add(st); }
  }
  g.traverse((o) => { o.layers.set(LAYER_NEAR); (o as THREE.Mesh).castShadow = true; });
  return g;
}

function makeSign(pl: Place, t: Terrain): THREE.Group {
  if (pl.name === '鍋割山') return makeNabewariSummit(pl, t);
  if (pl.name === '槍ヶ岳') return makeYariSummit(pl, t);
  if (pl.name === '燕岳') return makeTsubakuroSummit(pl, t);
  if (pl.name === '北穂高岳') return makeKitahoSummit(pl, t);
  if (TANIGAWA_POST[pl.name]) return makeTanigawaSummit(pl, t);
  // 塔ノ岳は丸太の山頂標などを render/tonodake.ts で描く
  if (pl.name === '塔ノ岳') return new THREE.Group();
  const g = new THREE.Group();
  const top = pl.top ?? pl;
  // 道の真ん中をふさがないよう、山頂の点から少しずらす
  const ox = 1.4, oz = 0.9;
  const x = top.x + ox, z = top.z + oz;
  g.position.set(x, heightAt(t, x, z), z);
  const post = new THREE.Mesh(postGeo, postMat);
  const cap = new THREE.Mesh(capGeo, postMat);
  const alt = peakDef(pl.name)?.alt ?? Math.round(pl.y);
  const mat = new THREE.MeshLambertMaterial({ map: plateTexture(pl.name, alt) });
  // 四面のうち 2 面に名前
  for (const r of [0, Math.PI]) {
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.56 * 1.0), mat);
    plate.position.set(Math.sin(r) * 0.081, 1.25, Math.cos(r) * 0.081);
    plate.rotation.y = r;
    plate.scale.y = 1.6;
    g.add(plate);
  }
  g.add(post, cap);
  // 石積み
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, rr = 0.35 + (i % 3) * 0.12;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12 + (i % 4) * 0.04, 0), stoneMat);
    st.position.set(Math.cos(a) * rr, 0.06 + (i > 5 ? 0.16 : 0), Math.sin(a) * rr);
    st.rotation.set(i, i * 2, i * 3);
    g.add(st);
  }
  // 三角点（白っぽい石の角柱。頭に十字）
  {
    const bm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.18).translate(0, 0.08, 0), benchMark);
    bm.position.set(-1.1, heightAt(t, x - 1.1, z + 0.6) - g.position.y, 0.6);
    g.add(bm);
  }
  // 祠（石を積んだ台の上）
  if (SHRINE.has(pl.name)) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.8, 3, 2, 3).translate(0, 0.35, 0), stoneMat);
    base.position.set(0.2, 0, -1.6);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.38).translate(0, 0.91, 0), shrineMat);
    body.position.copy(base.position);
    g.add(base, body);
    for (const sgn of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.56), roofMat);
      r.position.set(base.position.x + sgn * 0.14, 1.2, base.position.z);
      r.rotation.z = -sgn * 0.6;
      g.add(r);
    }
  }
  g.rotation.y = Math.atan2(top.x - x, top.z - z);
  g.traverse((c) => { c.layers.set(LAYER_NEAR); (c as THREE.Mesh).castShadow = true; });
  return g;
}

/** 道標の板の字（焦げ茶に白） */
function armTexture(text: string, yari = false, bg = '#3e2c1e'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 384; c.height = 72;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#f2ede2';
  const size = Math.min(44, Math.floor(360 / Math.max(1, [...text].length)));
  g.font = `bold ${size}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif`;
  g.textBaseline = 'middle';
  g.fillText(text, 14, yari ? 30 : c.height / 2 + 2);
  // 槍沢の道標：字の下に黄色の帯
  if (yari) { g.fillStyle = '#e8b722'; g.fillRect(0, 58, c.width, 14); }
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 4;
  return tx;
}

const shortName = (n: string) => n.replace(/（.*?）/g, '');

/** 小屋の前の道標：近くを通る登山道をそれぞれ両方へたどり、最初に出会う山頂・小屋・登山口の名前と道のりを書く
 *  （すぐ近くの山頂は「〇〇頂上 0.2km」） */
function makeGuidepost(hb: HutBox, t: Terrain): THREE.Group | null {
  const hit = nearestTrail(t, hb.x, hb.z);
  const p0 = hit.pt;
  const cands = t.places.filter((p) => (p.kind === 'peak' || p.kind === 'hut' || p.kind === 'trailhead' || p.kind === 'col') && p.name !== hb.name);
  const arms: { name: string; km: number; dx: number; dz: number }[] = [];
  for (const T of t.trails) {
    const pts = T.pts;
    let bi = -1, bd = 30;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.hypot(pts[i].x - p0.x, pts[i].z - p0.z);
      if (d < bd) { bd = d; bi = i; }
    }
    if (bi < 0) continue;
    for (const dir of [-1, 1]) {
      let found: Place | null = null;
      let acc = bd;
      for (let i = bi + dir; i >= 0 && i < pts.length && acc < 12000; i += dir) {
        acc += Math.hypot(pts[i].x - pts[i - dir].x, pts[i].z - pts[i - dir].z);
        if (acc < 80) continue;
        const q = pts[i];
        const pl = cands.find((p) => Math.hypot((p.top ?? p).x - q.x, (p.top ?? p).z - q.z) < 45);
        if (pl) { found = pl; break; }
      }
      if (!found) continue;
      const a = pts[bi], b = pts[Math.max(0, Math.min(pts.length - 1, bi + dir * 4))];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const name = shortName(found.name) + (found.kind === 'peak' && acc < 1500 ? '頂上' : '');
      const old = arms.findIndex((q) => q.name === name);
      if (old >= 0) { if (arms[old].km <= acc / 1000) continue; arms.splice(old, 1); }
      arms.push({ name, km: acc / 1000, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l });
    }
  }
  arms.sort((p, q) => p.km - q.km);
  arms.length = Math.min(arms.length, 4);
  if (!arms.length) return null;
  // 道のはし（小屋の側）に立てる
  let nx = hb.x - p0.x, nz = hb.z - p0.z;
  const nl = Math.hypot(nx, nz) || 1;
  nx /= nl; nz /= nl;
  return armPost(t, p0.x + nx * 1.3, p0.z + nz * 1.3, arms);
}

/** 柱の黄色い地名札（縦書き）。柱の 2 つの面（道の前後から見える向き）に付ける */
function tagPlates(text: string, yaw: number, paper = '#ecbd2a', ink = '#221a10'): THREE.Mesh[] {
  const c = document.createElement('canvas'), t = [...text], H = 0.13 * t.length + 0.06;
  c.width = 64; c.height = Math.round((64 * H) / 0.12);
  const g = c.getContext('2d')!;
  g.fillStyle = paper; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 50px "Hiragino Sans", "Noto Sans JP", sans-serif';
  t.forEach((q, i) => g.fillText(q, 32, c.height * ((i + 0.5) / t.length) * 0.94 + c.height * 0.03));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return [0, 1, 2, 3].map((k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.12, H), new THREE.MeshLambertMaterial({ map })), a = yaw + (k * Math.PI) / 2;
    m.position.set(Math.sin(a) * 0.068, 0.6 + H / 2, Math.cos(a) * 0.068); m.rotation.y = a;
    return m;
  });
}

/** 矢羽の上の、山の名前の板（焦げ茶に白い字。1 行目は大きく、2 行目はローマ字）。道の前後から読める */
function namePlate(text: string, yaw: number): THREE.Object3D[] {
  const c = document.createElement('canvas'), [a, b] = text.split('\n');
  c.width = 384; c.height = 176;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3a2a1e'; g.fillRect(0, 0, 384, 176); g.fillStyle = '#f4efe4'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 62px "Hiragino Sans", "Noto Sans JP", sans-serif'; g.fillText(a, 192, 66, 360);
  g.font = 'bold 34px "Hiragino Sans", "Noto Sans JP", sans-serif'; g.fillText(b ?? '', 192, 134);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.35, 0.03), inkMat), out: THREE.Object3D[] = [board];
  board.position.set(0, 2.12, 0); board.rotation.y = yaw;
  for (const r of [0, Math.PI]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.33), new THREE.MeshLambertMaterial({ map })), q = yaw + r; m.position.set(Math.sin(q) * 0.055, 2.12, Math.cos(q) * 0.055); m.rotation.y = q; out.push(m); }
  return out;
}

/** 柱と、行き先の板 */
function armPost(t: Terrain, x: number, z: number, arms: { name: string; km: number; dx: number; dz: number }[], o: { yari?: boolean; blue?: boolean; ink?: 'black' | 'iron' | 'steel'; tag?: string; pref?: string; plate?: string } = {}): THREE.Group {
  const g = new THREE.Group(), wood = o.ink ? inkMat : boardMat;
  g.position.set(x, heightAt(t, x, z), z);
  g.userData.post = true;
  const post = o.ink === 'iron' || o.ink === 'steel' ? new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.5, 12).translate(0, 1.05, 0), o.ink === 'steel' ? steelPost : rustPost) : new THREE.Mesh(new THREE.BoxGeometry(0.13, o.yari ? 2.45 : 2.1, 0.13).translate(0, o.yari ? 1.225 : 1.05, 0), wood);
  g.add(post);
  if (o.tag) g.add(...tagPlates(o.tag, Math.atan2(-arms[0].dz, arms[0].dx)));
  if (o.pref) g.add(...tagPlates(o.pref, Math.atan2(-arms[0].dz, arms[0].dx), '#8a6a4a', '#f4efe4'));
  if (o.plate) g.add(...namePlate(o.plate, Math.atan2(-arms[0].dz, arms[0].dx)));
  if (o.yari) post.rotation.y = Math.atan2(-arms[0].dz, arms[0].dx);
  arms.forEach((a, k) => {
    const arm = new THREE.Group();
    arm.position.y = (o.yari ? 2.2 : 1.75) - k * (o.yari ? 0.27 : 0.3);
    // 板の向き：x を行き先へ
    arm.rotation.y = Math.atan2(-a.dz, a.dx);
    const tex = armTexture(a.km ? `${a.name} ${a.km.toFixed(1)}km` : a.name, o.yari, o.blue ? '#1f4f94' : o.ink === 'steel' ? '#3a2a1e' : o.ink ? '#26221f' : undefined);
    const mat = new THREE.MeshLambertMaterial({ map: tex });
    const L = 1.15, H = 0.2;
    const board = new THREE.Mesh(new THREE.BoxGeometry(L, H, 0.035).translate(L / 2 + 0.05, 0, 0), wood);
    arm.add(board);
    for (const side of [1, -1]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(L - 0.04, H - 0.03), mat);
      pl.position.set(L / 2 + 0.05, 0, side * 0.019);
      // 裏の面は向きを変える（どちらから見ても字が読める）
      if (side < 0) pl.rotation.y = Math.PI;
      arm.add(pl);
    }
    g.add(arm);
  });
  g.traverse((c) => { c.layers.set(LAYER_NEAR); (c as THREE.Mesh).castShadow = true; });
  return g;
}

export interface Signs {
  group: THREE.Group;
  update(t: Terrain, x: number, z: number, inNear: (x: number, z: number, m?: number) => boolean, surf: (x: number, z: number) => number): void;
  clear(): void;
}

export function createSigns(): Signs {
  const group = new THREE.Group();
  const live = new Map<string, THREE.Group>();
  let lastT: Terrain | null = null;
  function drop(k: string) {
    const g = live.get(k)!;
    group.remove(g);
    g.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh && m.geometry !== postGeo && m.geometry !== capGeo) m.geometry.dispose();
      const mm = m.material as THREE.MeshLambertMaterial | undefined;
      const mats = Array.isArray(m.material) ? m.material as THREE.MeshLambertMaterial[] : mm ? [mm] : [];
      for (const q of mats) if (![postMat, stoneMat, benchMark, shrineMat, roofMat, boardMat, oldWood, oldWoodD, shrineDark].includes(q)) { q.map?.dispose(); q.dispose(); }
    });
    live.delete(k);
  }
  return {
    group,
    update(t, x, z, inNear, surf) {
      if (t !== lastT) { for (const k of [...live.keys()]) drop(k); lastT = t; }
      for (const pl of t.places) {
        if (pl.kind !== 'peak') continue;
        const top = pl.top ?? pl;
        const d = Math.hypot(top.x - x, top.z - z);
        if (d < 400 && !live.has(pl.id)) { const g = makeSign(pl, t); live.set(pl.id, g); group.add(g); }
        else if (d > 650 && live.has(pl.id)) drop(pl.id);
      }
      for (const hb of t.huts) {
        // 合戦小屋は、緑の案内の板（sim/routebits.ts）が道標のかわり
        if (hb.annex || hb.name === '合戦小屋') continue;
        const k = `hut:${hb.placeId}`;
        const d = Math.hypot(hb.x - x, hb.z - z);
        if (d < 350 && !live.has(k)) { const g = makeGuidepost(hb, t) ?? new THREE.Group(); live.set(k, g); group.add(g); }
        else if (d > 550 && live.has(k)) drop(k);
      }
      for (const q of guideposts(t)) {
        const d = Math.hypot(q.x - x, q.z - z);
        if (d < 180 && !live.has(q.id)) { const g = armPost(t, q.x, q.z, q.arms, q); live.set(q.id, g); group.add(g); }
        else if (d > 260 && live.has(q.id)) drop(q.id);
      }
      // 道ばたの道標は、描いている地面に立てる（車道のわきは、山側を削ってある）
      for (const g of live.values()) if (g.userData.post && inNear(g.position.x, g.position.z)) g.position.y = surf(g.position.x, g.position.z);
    },
    clear() { for (const k of [...live.keys()]) drop(k); },
  };
}
