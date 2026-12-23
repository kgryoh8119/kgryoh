// 沿道の目じるし：新江ノ島水族館・片瀬江ノ島駅（竜宮城の形）・江の島シーキャンドル・会場のテントとキッチンカー・沿道の店の看板。
// 形と色は写真と地図からの推定（ロゴは描かず、店名だけ）。店の名前と場所は OpenStreetMap（© OpenStreetMap contributors）
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Course } from './course';
import type { Ground, MapData, DeferFn } from './world';
import shopsJson from '../data/shops.json';

const LAT0 = 35.31, LON0 = 139.37, KY = 111320, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
const ll = (lat: number, lon: number): [number, number] => [(lon - LON0) * KX, (lat - LAT0) * KY];
export const AQUARIUM = ll(35.3100791, 139.4794597);
const STATION = ll(35.30953, 139.48264); // 小田急 片瀬江ノ島駅（地理院地図の注記の位置）
const CANDLE = ll(35.29975, 139.48027); // 江の島シーキャンドル（展望灯台）

const lam = (c: number, o: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); return g; };

function textTexture(lines: string[], o: { w: number; h: number; bg: string; fg: string; font?: string }) {
  const cv = document.createElement('canvas'); cv.width = o.w; cv.height = o.h;
  const g = cv.getContext('2d')!;
  g.fillStyle = o.bg; g.fillRect(0, 0, o.w, o.h);
  g.fillStyle = o.fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  const fs = Math.floor(o.h / (lines.length + 0.4));
  lines.forEach((t, k) => {
    let f = fs; g.font = `bold ${f}px ${o.font ?? 'sans-serif'}`;
    while (g.measureText(t).width > o.w * 0.92 && f > 8) { f -= 2; g.font = `bold ${f}px ${o.font ?? 'sans-serif'}`; }
    g.fillText(t, o.w / 2, (k + 0.7) * o.h / (lines.length + 0.4));
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function panel(tex: THREE.Texture, w: number, h: number, double = true) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex, side: double ? THREE.DoubleSide : THREE.FrontSide }));
}

/** 地図上の点に一番近いコースの位置（距離・横） */
function nearest(c: Course, x: number, y: number) {
  const P = [0, 0, 0, 0];
  let best = { d: 0, side: 0, dist: Infinity };
  for (let d = 0; d < c.L; d += 5) {
    c.at(d, P); const dx = x - P[0], dy = y - P[1], q = dx * dx + dy * dy;
    if (q < best.dist) best = { d, side: -P[3] * dx + P[2] * dy, dist: q };
  }
  return best;
}

/** 新江ノ島水族館：浜沿いに長い白い建物、道側はガラス。西の端に半円のイルカショースタジアム */
function aquarium(): THREE.Group {
  const g = new THREE.Group();
  const white = lam(0xf1f3f4), glass = lam(0x5fa9cf, { emissive: 0x0b2333 }), roof = lam(0xd9dee2), blue = lam(0x2f6fb2);
  g.add(new THREE.Mesh(mergeGeometries([box(96, 12, 30, 8, 0, -4), box(40, 17, 22, 28, 0, -6)]), white));
  // 道側のガラスの帯と、波の形の屋根
  g.add(new THREE.Mesh(box(80, 6.5, 0.4, 8, 3.2, 11.2), glass));
  const wave = new THREE.Shape(); wave.moveTo(-48, 0);
  for (let x = -48; x <= 48; x += 2) wave.lineTo(x, 1.6 + Math.sin(x / 7) * 1.2);
  wave.lineTo(48, 0); wave.lineTo(-48, 0);
  const wg = new THREE.ExtrudeGeometry(wave, { depth: 31, bevelEnabled: false }); wg.translate(8, 12, -19.5);
  g.add(new THREE.Mesh(wg, roof));
  // 入口のひさし（青）
  g.add(new THREE.Mesh(box(18, 0.6, 6, -14, 4.6, 14), blue));
  for (const x of [-22, -6]) g.add(new THREE.Mesh(box(0.5, 4.6, 0.5, x, 0, 16.5), white));
  // イルカショースタジアム（西）：半円の観客席と白い屋根
  const seats = new THREE.CylinderGeometry(24, 18, 9, 28, 1, true, Math.PI / 2, Math.PI); seats.translate(-58, 4.5, -8);
  g.add(new THREE.Mesh(seats, lam(0xe7ecef, { side: THREE.DoubleSide })));
  const pool = new THREE.CircleGeometry(16, 24, -Math.PI / 2, Math.PI); pool.rotateX(-Math.PI / 2); pool.translate(-58, 0.6, -8);
  g.add(new THREE.Mesh(pool, lam(0x3aa6d8)));
  const canopy = new THREE.CylinderGeometry(25, 25, 0.5, 28, 1, false, Math.PI / 2, Math.PI); canopy.translate(-58, 11, -8);
  g.add(new THREE.Mesh(canopy, white));
  // 名前
  const sign = panel(textTexture(['新江ノ島水族館'], { w: 1024, h: 160, bg: '#f1f3f4', fg: '#1d5aa8' }), 26, 4, false);
  sign.position.set(8, 13.5, 11.25); g.add(sign);
  const sign2 = panel(textTexture(['ENOSHIMA AQUARIUM'], { w: 1024, h: 110, bg: '#f1f3f4', fg: '#3a86c8' }), 20, 2.1, false);
  sign2.position.set(8, 10.4, 11.45); g.add(sign2);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** 片瀬江ノ島駅：竜宮城の形（白い壁・朱の柱・緑の屋根・金の飾り） */
function station(): THREE.Group {
  const g = new THREE.Group();
  const white = lam(0xf6f2ea), red = lam(0xc8322b), green = lam(0x2f8a6a), gold = lam(0xd9a92c), dark = lam(0x2a2a2a);
  g.add(new THREE.Mesh(box(30, 6, 12), white));
  g.add(new THREE.Mesh(box(10, 9, 13, 0, 0, 0.5), white));
  // 中央の門（朱）
  g.add(new THREE.Mesh(box(4.2, 3.4, 0.4, 0, 0, 7.1), dark));
  const arch = new THREE.TorusGeometry(2.1, 0.35, 6, 16, Math.PI); arch.translate(0, 3.4, 7.2);
  g.add(new THREE.Mesh(arch, red));
  for (let k = -6; k <= 6; k++) if (Math.abs(k) > 1) g.add(new THREE.Mesh(box(0.45, 5.4, 0.45, k * 2.3, 0, 6.3), red));
  g.add(new THREE.Mesh(box(30.5, 0.5, 1.2, 0, 5.4, 6.3), red));
  // 屋根（緑の寄棟を二段）
  const roof = (w: number, d: number, h: number, y: number) => { const c = new THREE.ConeGeometry(1, 1, 4, 1); c.rotateY(Math.PI / 4); c.scale(w * 0.72, h, d * 0.72); c.translate(0, y + h / 2, 0); return c; };
  g.add(new THREE.Mesh(mergeGeometries([roof(33, 15, 2.6, 6), roof(13, 15, 3.2, 9)]), green));
  for (const x of [-15.5, 15.5]) { const s = new THREE.ConeGeometry(0.5, 1.6, 6); s.translate(x, 7.4, 0); g.add(new THREE.Mesh(s, gold)); }
  const top = new THREE.SphereGeometry(0.6, 10, 8); top.translate(0, 12.6, 0); g.add(new THREE.Mesh(top, gold));
  const sign = panel(textTexture(['片瀬江ノ島駅'], { w: 512, h: 96, bg: '#c8322b', fg: '#fff6d8', font: 'serif' }), 6, 1.1, false);
  sign.position.set(0, 7.5, 7.05); g.add(sign);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}

/** 江の島シーキャンドル：細い塔の上に丸いガラスの展望台（全高約 60m） */
function candle(): THREE.Group {
  const g = new THREE.Group();
  const white = lam(0xf3f3f1), glass = lam(0x9cc8de, { emissive: 0x16303c });
  const shaft = new THREE.CylinderGeometry(1.6, 3.2, 40, 12); shaft.translate(0, 20, 0);
  g.add(new THREE.Mesh(shaft, white));
  for (let k = 0; k < 6; k++) { // らせんの外階段
    const h = new THREE.TorusGeometry(3.4 - k * 0.25, 0.18, 4, 18); h.rotateX(Math.PI / 2); h.translate(0, 4 + k * 6.5, 0);
    g.add(new THREE.Mesh(h, lam(0xbfc5c9)));
  }
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(7, 6, 6, 20).translate(0, 43, 0), glass));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(7.4, 7.4, 1, 20).translate(0, 46.5, 0), white));
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, 6, 12).translate(0, 50, 0), glass));
  g.add(new THREE.Mesh(new THREE.ConeGeometry(2.8, 5, 12).translate(0, 55.5, 0), white));
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}

/** 会場（大磯プリンスホテルの駐車場）の白いテントとキッチンカー */
function venue(): THREE.Group {
  const g = new THREE.Group();
  const white = lam(0xf7f7f5), pole = lam(0x9a9a9a);
  const tent = mergeGeometries([
    box(5.4, 0.25, 5.4, 0, 2.5, 0),
    ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => box(0.08, 2.5, 0.08, a * 2.6, 0, b * 2.6)),
  ]);
  const roofG = new THREE.ConeGeometry(3.9, 1.2, 4); roofG.rotateY(Math.PI / 4); roofG.translate(0, 3.35, 0);
  for (let k = 0; k < 10; k++) {
    const x = (k % 5) * 6.2, z = Math.floor(k / 5) * 14;
    const m = new THREE.Mesh(tent, pole); m.position.set(x, 0, z); g.add(m);
    const r = new THREE.Mesh(roofG, white); r.position.set(x, 0, z); r.castShadow = true; g.add(r);
  }
  // キッチンカー
  const colors = [0xffc93a, 0x2f7de1, 0xe23b3b, 0x6fbf4a, 0xf2f2f2, 0xff8a3a];
  colors.forEach((c, k) => {
    const t = new THREE.Group();
    t.add(new THREE.Mesh(box(2.0, 2.4, 4.6, 0, 0.5, 0), lam(c)));
    t.add(new THREE.Mesh(box(1.9, 1.3, 1.3, 0, 0.5, 2.9), lam(c)));
    t.add(new THREE.Mesh(box(0.05, 1.0, 2.6, 1.02, 1.6, -0.3), lam(0x222831)));
    t.add(new THREE.Mesh(box(0.9, 0.08, 2.8, 1.45, 2.7, -0.3), lam(0xf7f7f5)));
    for (const [a, b] of [[-1, -1.4], [1, -1.4], [-1, 2.6], [1, 2.6]]) { const w = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 10); w.rotateZ(Math.PI / 2); w.translate(a * 0.95, 0.4, b); t.add(new THREE.Mesh(w, lam(0x1a1a1a))); }
    t.position.set(34 + k * 4.2, 0, 4); t.rotation.y = Math.PI / 2 + Math.PI / 2; t.traverse((o) => { o.castShadow = true; });
    g.add(t);
  });
  return g;
}

// 沿道の看板：店名（OSM）と、店の種類だけの看板（名前のわからない店）。1 枚の絵にまとめて 1 回で描く
const CAT_STYLE: Record<string, [string, string]> = {
  conv: ['#ffffff', '#2a7a3a'], super: ['#f7f2e0', '#b8322d'], food: ['#b8322d', '#ffffff'], cafe: ['#4b3326', '#f6ead6'],
  fuel: ['#f2f2f2', '#d4371c'], hotel: ['#1f3550', '#f2e6c4'], car: ['#2a62c9', '#ffffff'], surf: ['#14a0b8', '#ffffff'], shop: ['#f4f4f2', '#1f2d4f'],
};
const GENERIC: [string, string][] = [
  ['らーめん', 'food'], ['そば・うどん', 'food'], ['しらす丼', 'food'], ['海鮮料理', 'food'], ['焼肉', 'food'], ['寿司', 'food'], ['カフェ', 'cafe'],
  ['ベーカリー', 'cafe'], ['サーフショップ', 'surf'], ['ガソリンスタンド', 'fuel'], ['中古車', 'car'], ['不動産', 'shop'], ['歯科', 'shop'],
  ['クリーニング', 'shop'], ['釣具', 'surf'], ['ドラッグストア', 'super'], ['コンビニ', 'conv'], ['ファミレス', 'food'], ['居酒屋', 'food'], ['美容室', 'shop'],
];
interface Deps { scene: THREE.Scene; G: Ground; map: MapData; course: Course; nearSigns: THREE.Object3D[]; defer?: DeferFn }

export function buildLandmarks({ scene, G, map, course, defer: deferIn }: Deps) {
  const defer: DeferFn = deferIn ?? ((_at, fn) => fn());
  const P = [0, 0, 0, 0];
  const put = (o: THREE.Object3D, x: number, y: number, faceX: number, faceY: number, h?: number) => {
    o.position.set(x, h ?? G.terrain(x, y), -y);
    o.rotation.y = Math.atan2(faceX, -faceY); // local +z → 地図の向き (faceX, faceY)
    scene.add(o);
  };
  // 段階構築：目じるしごとに後回しにする（位置の近さで先に作られる）
  defer(AQUARIUM, () => { // 水族館：道（コース）の方を向ける
    const n = nearest(course, AQUARIUM[0], AQUARIUM[1]); course.at(n.d, P);
    const s = n.side > 0 ? -1 : 1; // 道の方へ
    put(aquarium(), AQUARIUM[0], AQUARIUM[1], -P[3] * s, P[2] * s, Math.max(0.3, G.terrain(AQUARIUM[0], AQUARIUM[1])));
  });
  defer(STATION, () => { // 駅：境川の方（北）を向く
    put(station(), STATION[0], STATION[1], 0, 1, Math.max(0.3, G.terrain(STATION[0], STATION[1])));
  });
  defer(CANDLE, () => put(candle(), CANDLE[0], CANDLE[1], 0, 1, G.terrain(CANDLE[0], CANDLE[1]) - 0.5));
  { // 会場（テント・キッチンカー）：フィニッシュの通路の先、左（海側）の駐車場の端
    course.at(course.L, P);
    const fx = P[2], fy = P[3], lx = -fy, ly = fx;
    const x = P[0] + fx * 80 + lx * 29, y = P[1] + fy * 80 + ly * 29;
    defer([x, y], () => put(venue(), x, y, -lx, -ly, G.stand(x, y)));
  }

  // ---- 看板（生成と配置をまとめて後回し） ----
  defer(null, () => {
  const shops = shopsJson as [string, string, number, number][];
  const items: { text: string; cat: string; d: number; side: number }[] = shops.map(([text, cat, d, side]) => ({ text, cat, d, side }));
  // 名前のない店：コースから 22〜45m に建物がある所へ、ときどき種類だけの看板
  const cell = 20, grid = new Map<string, number>();
  for (const [ring] of map.buildings) {
    let sx = 0, sy = 0; const n = ring.length / 2;
    for (let i = 0; i < ring.length; i += 2) { sx += ring[i]; sy += ring[i + 1]; }
    const x = sx / n * map.unit, y = sy / n * map.unit;
    grid.set(`${Math.floor(x / cell)},${Math.floor(y / cell)}`, 1);
  }
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const named = (d: number, side: number) => items.some((it) => Math.abs(it.d - d) < 40 && it.side * side > 0);
  for (let d = 60; d < course.L - 60; d += 28) {
    course.at(d, P);
    for (const sg of [1, -1]) {
      const side = sg * (24 + rnd() * 14);
      const x = P[0] - P[3] * side, y = P[1] + P[2] * side;
      if (!grid.has(`${Math.floor(x / cell)},${Math.floor(y / cell)}`) || rnd() > 0.42 || named(d, side)) continue;
      // 往路と復路で同じ道：先に置いた看板の近く（20m 以内）には置かない
      if (items.some((it) => { course.at(it.d, P); const ix = P[0] - P[3] * it.side, iy = P[1] + P[2] * it.side; return (ix - x) ** 2 + (iy - y) ** 2 < 400; })) { course.at(d, P); continue; }
      course.at(d, P);
      const [text, cat] = GENERIC[Math.floor(rnd() * GENERIC.length)];
      items.push({ text, cat, d, side });
    }
  }
  // 絵（512×128 のます）
  const keys = [...new Set(items.map((it) => `${it.cat}|${it.text}`))];
  const COLS = 4, CW = 512, CH = 128, rows = Math.ceil(keys.length / COLS);
  const cv = document.createElement('canvas'); cv.width = COLS * CW; cv.height = Math.max(1, rows) * CH;
  const g = cv.getContext('2d')!;
  keys.forEach((k, i) => {
    const [cat, text] = k.split('|'); const [bg, fg] = CAT_STYLE[cat] ?? CAT_STYLE.shop;
    const x0 = (i % COLS) * CW, y0 = Math.floor(i / COLS) * CH;
    g.fillStyle = bg; g.fillRect(x0, y0, CW, CH);
    g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(x0 + 6, y0 + 6, CW - 12, CH - 12);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let f = 72; g.font = `bold ${f}px sans-serif`;
    while (g.measureText(text).width > CW - 40 && f > 20) { f -= 4; g.font = `bold ${f}px sans-serif`; }
    g.fillText(text, x0 + CW / 2, y0 + CH / 2 + 4);
  });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const boards: THREE.BufferGeometry[] = [], poles: THREE.BufferGeometry[] = [];
  const BW = 3.6, BH = 0.9;
  for (const it of items) {
    course.at(it.d, P);
    const side = Math.sign(it.side) * Math.min(Math.abs(it.side), Math.max(17, Math.abs(it.side) - 10));
    const x = P[0] - P[3] * side, y = P[1] + P[2] * side;
    const base = G.stand(x, y), top = base + 4.2 + (it.d % 3) * 0.5;
    const i = keys.indexOf(`${it.cat}|${it.text}`);
    const u0 = (i % COLS) / COLS, u1 = u0 + 1 / COLS, v1 = 1 - Math.floor(i / COLS) / rows, v0 = v1 - 1 / rows;
    // 道の方を向く板（表と裏）
    const s = it.side > 0 ? 1 : -1;
    const nx = P[3] * s, nz = P[2] * s; // world での道の方（-左×s）：地図 (P3 s, -P2 s) → world (P3 s, P2 s)
    const ang = Math.atan2(nx, nz);
    for (const back of [0, 1]) {
      const pg = new THREE.PlaneGeometry(BW, BH);
      const uv = pg.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) ? u1 : u0, uv.getY(k) ? v1 : v0);
      if (back) pg.rotateY(Math.PI);
      pg.translate(0, 0, back ? -0.06 : 0.06);
      pg.rotateY(ang); pg.translate(x, top, -y);
      boards.push(pg);
    }
    const pl = new THREE.BoxGeometry(BW + 0.2, BH + 0.2, 0.1); pl.rotateY(ang); pl.translate(x, top, -y); poles.push(pl);
    const p1 = new THREE.CylinderGeometry(0.09, 0.09, top - base, 6); p1.translate(x, (top + base) / 2 - BH / 2, -y); poles.push(p1);
  }
  if (boards.length) {
    scene.add(new THREE.Mesh(mergeGeometries(boards), new THREE.MeshLambertMaterial({ map: tex })));
    const pm = new THREE.Mesh(mergeGeometries(poles), lam(0x8d9196)); pm.castShadow = true; scene.add(pm);
  }
  console.log('[landmarks] signs', items.length);
  });
}

/** 水族館・駅の場所の地図の建物（形だけの箱）は、作った建物と重なるので除く */
export function dropOverlaps(map: MapData) {
  const u = map.unit;
  map.buildings = map.buildings.filter(([ring]) => {
    let sx = 0, sy = 0; const n = ring.length / 2;
    for (let i = 0; i < ring.length; i += 2) { sx += ring[i]; sy += ring[i + 1]; }
    const x = sx / n * u, y = sy / n * u; // 重心
    const a = Math.hypot(x - AQUARIUM[0], y - AQUARIUM[1]) < 75 && y < AQUARIUM[1] + 35;
    const b = Math.hypot(x - STATION[0], y - STATION[1]) < 40;
    const c = Math.hypot(x - CANDLE[0], y - CANDLE[1]) < 10;
    return !(a || b || c);
  });
}
