// 東京マラソン：沿道の作り込み。首都高の高架、街路樹（3 月 1 日なので葉の無いイチョウ・ケヤキ）、名所の建物
// （都庁・東京タワー・東京スカイツリー・雷門・増上寺 三解脱門・東京駅 丸の内駅舎・東京ドーム・日本橋の街灯・富岡八幡宮の鳥居）、
// 秋葉原の看板。形・色・大きさは公開されている寸法と写真の一般的な印象からの簡略な推定（ロゴ・社名は描かない）。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Course } from './course';
import type { Ground, MapData } from './world';

const LAT0 = 35.685, LON0 = 139.755, KY = 111320, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
const ll = (lat: number, lon: number): [number, number] => [(lon - LON0) * KX, (lat - LAT0) * KY];

interface Deps { scene: THREE.Scene; G: Ground; map: MapData & { street?: number[]; expressways?: [number[], number][] }; course: Course; nearSigns: THREE.Object3D[] }

/** 色つきの形をまとめて 1 つのメッシュに（描く回数を減らす） */
class Kit {
  private parts: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, color: number, m?: THREE.Matrix4) {
    g = g.index ? g.toNonIndexed() : g; if (g.getAttribute('uv')) g.deleteAttribute('uv');
    if (m) g.applyMatrix4(m);
    const c = new THREE.Color(color), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.parts.push(g);
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, m?: THREE.Matrix4) {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); this.add(g, color, m);
  }
  mesh(shadow = true) {
    if (!this.parts.length) return new THREE.Group();
    const me = new THREE.Mesh(mergeGeometries(this.parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
    me.castShadow = shadow; me.receiveShadow = true; return me;
  }
}
/** 2 点の間の細い棒（a → b、太さ t） */
function beam(kit: Kit, a: THREE.Vector3, b: THREE.Vector3, t: number, color: number) {
  const len = a.distanceTo(b); if (len < 1e-3) return;
  const g = new THREE.BoxGeometry(t, len, t); g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  kit.add(g, color, new THREE.Matrix4().compose(a, q, new THREE.Vector3(1, 1, 1)));
}

/** 地図の点（x, y）に、local +z を地図の向き (fx, fy) に向けて置く行列 */
function at(x: number, y: number, h: number, fx: number, fy: number) {
  const m = new THREE.Matrix4().makeRotationY(Math.atan2(fx, -fy)); m.setPosition(x, h, -y); return m;
}

/** 地図の建物（地理院の形）のうち、点を含むもの。重心・長い辺の向き・長さ・幅 */
function findBuilding(map: MapData, x: number, y: number) {
  const u = map.unit;
  for (let i = 0; i < map.buildings.length; i++) {
    const r = map.buildings[i][0]; let inside = false;
    for (let a = 0, b = r.length - 2; a < r.length; b = a, a += 2) {
      const ya = r[a + 1] * u, yb = r[b + 1] * u, xa = r[a] * u, xb = r[b] * u;
      if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) inside = !inside;
    }
    if (!inside) continue;
    // いちばん長い辺の向きを軸に、外接する長方形
    let best = 0, ax = 1, ay = 0;
    for (let a = 0; a < r.length; a += 2) {
      const b = (a + 2) % r.length, dx = (r[b] - r[a]) * u, dy = (r[b + 1] - r[a + 1]) * u, l = Math.hypot(dx, dy);
      if (l > best) { best = l; ax = dx / l; ay = dy / l; }
    }
    let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
    for (let a = 0; a < r.length; a += 2) { const px = r[a] * u, py = r[a + 1] * u, s = px * ax + py * ay, t = -px * ay + py * ax; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    const sc = (s0 + s1) / 2, tc = (t0 + t1) / 2;
    return { i, cx: sc * ax - tc * ay, cy: sc * ay + tc * ax, ax, ay, len: s1 - s0, wid: t1 - t0, h: map.buildings[i][1] };
  }
  return null;
}

/** 首都高などの高架：道の線の上 10〜12m に桁（灰色の床・白っぽい側面・壁高欄）、約 30m おきに橋脚。コースの上には橋脚を立てない */
function expressways(d: Deps, nearCourse: (x: number, y: number, r: number) => boolean) {
  const { map, G } = d; const u = map.unit;
  const kit = new Kit(), piers = new Kit();
  const S0 = [0, 0, 0, 0]; d.course.at(0, S0);
  for (const [f, w] of map.expressways ?? []) {
    const pts: [number, number][] = []; for (let i = 0; i < f.length; i += 2) pts.push([f[i] * u, f[i + 1] * u]);
    if (pts.length < 2) continue;
    // 西新宿の二層の道（都庁通りなど）は高架ではなくコースと同じ高さに描いているので、スタートの近く 400m は描かない
    if (pts.some(([x, y]) => Math.hypot(x - S0[0], y - S0[1]) < 400)) continue;
    const hw = w / 2; let acc = 0, nextPier = 15;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy); if (l < 0.2) continue;
      const nx = -dy / l * hw, ny = dx / l * hw;
      const h0 = Math.max(1, G.terrain(x0, y0)) + 11, h1 = Math.max(1, G.terrain(x1, y1)) + 11;
      const quad = (a: number[], b: number[], c: number[], e: number[], color: number) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...e], 3)); g.computeVertexNormals(); kit.add(g, color);
      };
      const L0 = [x0 + nx, -(y0 + ny)], R0 = [x0 - nx, -(y0 - ny)], L1 = [x1 + nx, -(y1 + ny)], R1 = [x1 - nx, -(y1 - ny)];
      quad([L0[0], h0, L0[1]], [R0[0], h0, R0[1]], [R1[0], h1, R1[1]], [L1[0], h1, L1[1]], 0x6d7075);           // 路面
      quad([R0[0], h0 - 2.2, R0[1]], [L0[0], h0 - 2.2, L0[1]], [L1[0], h1 - 2.2, L1[1]], [R1[0], h1 - 2.2, R1[1]], 0x8f949a); // 桁の下
      for (const [A, B, s] of [[L0, L1, 1], [R1, R0, -1]] as [number[], number[], number][]) {
        const ha = A === L0 ? h0 : h1, hb = A === L0 ? h1 : h0;
        quad([A[0], ha - 2.2, A[1]], [B[0], hb - 2.2, B[1]], [B[0], hb + 1.1, B[1]], [A[0], ha + 1.1, A[1]], s > 0 ? 0xc9cdd1 : 0xbfc3c8); // 側面と壁高欄
      }
      while (nextPier < acc + l) {
        const t = (nextPier - acc) / l, px = x0 + dx * t, py = y0 + dy * t;
        if (!nearCourse(px, py, 9)) {
          const gh = G.terrain(px, py), top = h0 + (h1 - h0) * t - 2.2;
          piers.add(new THREE.BoxGeometry(2.2, top - gh, 2.2).translate(0, (top - gh) / 2, 0), 0xa7abb0, at(px, py, gh, dx, dy));
          piers.add(new THREE.BoxGeometry(w * 0.85, 1.6, 2.6).translate(0, top - gh - 0.8, 0), 0xa7abb0, at(px, py, gh, dx / l, dy / l));
        }
        nextPier += 30;
      }
      acc += l;
    }
  }
  d.scene.add(kit.mesh(), piers.mesh());
}

/** 葉の無い街路樹（イチョウ・ケヤキ）：幹と枝と、細い枝の茂み（すけた円すい・半球） */
function streetTrees(d: Deps, nearCourse: (x: number, y: number, r: number) => boolean) {
  const { map, G, course } = d; const u = map.unit;
  const src: [number, number][] = []; const s = map.street ?? [];
  for (let i = 0; i < s.length; i += 2) src.push([s[i] * u, s[i + 1] * u]);
  // 写真で見つかった木の両どなりに、同じ並びで 9m おきに足す（写真では葉の重なりで 1 本ずつに分かれないので）
  const P = [0, 0, 0, 0];
  const cell = 30, grid = new Map<string, number[]>();
  for (let dd = 0; dd < course.L; dd += 10) { course.at(dd, P); const k = `${Math.floor(P[0] / cell)},${Math.floor(P[1] / cell)}`; const l = grid.get(k); if (l) l.push(dd); else grid.set(k, [dd]); }
  const nearestD = (x: number, y: number) => {
    let best = { d: -1, q: 900, side: 0 };
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const dd of grid.get(`${Math.floor(x / cell) + i},${Math.floor(y / cell) + j}`) ?? []) {
      course.at(dd, P); const q = (x - P[0]) ** 2 + (y - P[1]) ** 2; if (q < best.q) best = { d: dd, q, side: -P[3] * (x - P[0]) + P[2] * (y - P[1]) };
    }
    return best;
  };
  const occ = new Set<string>(); const key = (x: number, y: number) => `${Math.round(x / 5)},${Math.round(y / 5)}`;
  const out: [number, number][] = [];
  const put = (x: number, y: number) => { const k = key(x, y); if (occ.has(k) || nearCourse(x, y, 7)) return; occ.add(k); out.push([x, y]); };
  for (const [x, y] of src) {
    put(x, y);
    const n = nearestD(x, y); if (n.d < 0 || Math.abs(n.side) < 8) continue;
    for (const k of [-2, -1, 1, 2]) {
      const dd = n.d + k * 9; if (dd < 0 || dd > course.L) continue;
      course.at(dd, P); put(P[0] - P[3] * n.side, P[1] + P[2] * n.side);
    }
  }
  const n = out.length; if (!n) return 0;
  // 幹と、上へ広がる太い枝 5 本・その先の細い枝 10 本
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.13, 0.22, 4.4, 6).translate(0, 2.2, 0)];
  for (let k = 0; k < 5; k++) {
    const a = k * 1.2566 + 0.3;
    parts.push(new THREE.CylinderGeometry(0.035, 0.08, 3.4, 4).translate(0, 1.7, 0).rotateZ(0.42).rotateY(a).translate(0, 4.0, 0));
    for (const t of [-0.5, 0.5]) parts.push(new THREE.CylinderGeometry(0.015, 0.035, 2.4, 3).translate(0, 1.2, 0).rotateZ(0.25 + Math.abs(t) * 0.4).rotateY(a + t).translate(-1.3 * Math.cos(a), 6.9, 1.3 * Math.sin(a)));
  }
  const trunk = mergeGeometries(parts.map((g) => g.toNonIndexed()));
  // 細い枝の茂み：うすく透ける楕円の球
  const twig = new THREE.SphereGeometry(1, 10, 7).scale(2.6, 2.4, 2.6).translate(0, 7.6, 0);
  const mt = new THREE.MeshLambertMaterial({ color: 0x5b4a3c });
  const mw = new THREE.MeshLambertMaterial({ color: 0x7a6a58, transparent: true, opacity: 0.17, depthWrite: false });
  const iT = new THREE.InstancedMesh(trunk, mt, n), iW = new THREE.InstancedMesh(twig, mw, n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  out.forEach(([x, y], i) => {
    const r = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
    q.setFromAxisAngle(up, r * 6.28); sc.setScalar(0.8 + r * 0.45);
    m.compose(new THREE.Vector3(x, G.terrain(x, y), -y), q, sc); iT.setMatrixAt(i, m); iW.setMatrixAt(i, m);
  });
  iT.castShadow = true; d.scene.add(iT, iW);
  return n;
}

/** 東京タワー（高さ 333m、赤白）：4 本の脚と横の材・筋かい、150m の大展望台、250m のトップデッキ、上はアンテナ */
function tokyoTower() {
  const kit = new Kit(); const H = 250;
  const half = (y: number) => y < 50 ? 40 - (y / 50) * 14 : y < 150 ? 26 - ((y - 50) / 100) * 16 : 10 - ((y - 150) / 100) * 5.5;
  const col = (y: number) => (Math.floor(y / 30) % 2 ? 0xf5f5f2 : 0xe8461e);
  const lv = [0, 12, 25, 38, 50, 64, 80, 96, 112, 125, 138, 150, 165, 180, 195, 210, 225, 238, 250];
  for (let k = 0; k + 1 < lv.length; k++) {
    const y0 = lv[k], y1 = lv[k + 1], a = half(y0), b = half(y1), c = col((y0 + y1) / 2);
    const corners = (h: number, y: number) => [[h, h], [-h, h], [-h, -h], [h, -h]].map(([x, z]) => new THREE.Vector3(x, y, z));
    const A = corners(a, y0), B = corners(b, y1);
    for (let i = 0; i < 4; i++) {
      beam(kit, A[i], B[i], y0 < 50 ? 2.6 : 1.6, c);                       // 脚
      beam(kit, B[i], B[(i + 1) % 4], 0.8, c);                               // 横の材
      beam(kit, A[i], B[(i + 1) % 4], 0.5, c); beam(kit, A[(i + 1) % 4], B[i], 0.5, c); // 筋かい
    }
  }
  // 足もとのアーチ（脚の間を大きく抜く）は省略。下に低い建物（フットタウン）
  kit.box(80, 16, 60, 0, 0, 30 + 25, 0xd8d4cc);
  kit.box(26, 10, 26, 0, 145, 0, 0x9eaab4); kit.box(30, 3, 30, 0, 144, 0, 0xf5f5f2); kit.box(30, 2, 30, 0, 155, 0, 0xe8461e); // 大展望台
  kit.box(13, 7, 13, 0, 247, 0, 0x9eaab4);                                                                               // トップデッキ
  for (let k = 0; k < 6; k++) kit.add(new THREE.CylinderGeometry(2.2 - k * 0.32, 2.5 - k * 0.32, 14, 8).translate(0, H + 7 + k * 14, 0), k % 2 ? 0xf5f5f2 : 0xe8461e);
  return kit.mesh();
}

/** 東京スカイツリー（634m）：足もとは三角、上へ丸く細くなる白い塔。350m と 450m の展望台 */
function skytree() {
  const kit = new Kit();
  const r = (y: number) => y < 350 ? 36 - (y / 350) * 20 : y < 495 ? 16 - ((y - 350) / 145) * 7 : 6;
  for (let y = 0; y < 495; y += 15) kit.add(new THREE.CylinderGeometry(r(y + 15), r(y), 15, y < 60 ? 3 : 16, 1, false).translate(0, y + 7.5, 0), 0xdde6ec);
  kit.add(new THREE.CylinderGeometry(24, 22, 16, 24).translate(0, 350 + 8, 0), 0x8fa3b3);  // 天望デッキ
  kit.add(new THREE.CylinderGeometry(15, 15, 10, 24).translate(0, 450 + 5, 0), 0x8fa3b3);  // 天望回廊
  kit.add(new THREE.CylinderGeometry(2.5, 5, 139, 8).translate(0, 495 + 69.5, 0), 0xe9eef2);
  return kit.mesh(false);
}

/** 雷門：朱の柱と黒い瓦屋根、真ん中に大きな赤い提灯（「雷門」の字） */
function kaminarimon() {
  const g = new THREE.Group(); const kit = new Kit();
  const red = 0xb3261e, dark = 0x2f3236;
  for (const x of [-5.2, -1.8, 1.8, 5.2]) for (const z of [-2.2, 2.2]) kit.add(new THREE.CylinderGeometry(0.32, 0.32, 8.2, 10).translate(x, 4.1, z), red);
  kit.box(12.4, 0.9, 5.6, 0, 7.9, 0, red); kit.box(12.0, 0.5, 5.2, 0, 7.0, 0, red);
  // 屋根（寄棟の形を、下が広い台形の重なりで）
  kit.box(15.5, 0.6, 9.0, 0, 8.8, 0, dark); kit.box(13.5, 1.1, 7.2, 0, 9.4, 0, dark); kit.box(10.5, 1.1, 4.4, 0, 10.5, 0, dark); kit.box(8.6, 0.6, 1.2, 0, 11.6, 0, dark);
  // 左右の像の部屋（格子）
  for (const x of [-5.2, 5.2]) kit.box(3.0, 5.5, 4.2, x, 0, 0, 0x5a1a14);
  g.add(kit.mesh());
  // 提灯
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const c = cv.getContext('2d')!;
  c.fillStyle = '#c4231c'; c.fillRect(0, 0, 512, 256); c.fillStyle = '#111'; c.font = 'bold 150px serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('雷門', 128, 132); c.fillText('雷門', 384, 132);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const lan = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 3.6, 24, 1, true), new THREE.MeshLambertMaterial({ map: tex }));
  lan.position.set(0, 4.9, 0); g.add(lan);
  const rim = new THREE.MeshLambertMaterial({ color: 0x1b1b1b });
  for (const y of [3.0, 6.8]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.4, 20), rim); r.position.set(0, y, 0); g.add(r); }
  return g;
}

/** 増上寺 三解脱門：朱の二重の門（高さ約 21m）、灰色の瓦屋根 */
function sangedatsumon() {
  const kit = new Kit(); const red = 0xb5331f, roof = 0x4a4d52;
  for (const x of [-9, -3, 3, 9]) for (const z of [-4, 4]) kit.add(new THREE.CylinderGeometry(0.45, 0.45, 7, 10).translate(x, 3.5, z), red);
  kit.box(21, 2.2, 10, 0, 7, 0, red);
  kit.box(26, 0.8, 15, 0, 9.2, 0, roof); kit.box(22, 1.2, 11, 0, 10, 0, roof);
  kit.box(18, 4.5, 8, 0, 11.2, 0, red);
  kit.box(25, 0.8, 14, 0, 15.7, 0, roof); kit.box(21, 1.6, 10, 0, 16.5, 0, roof); kit.box(15, 1.6, 6, 0, 18.1, 0, roof); kit.box(10, 0.8, 1.4, 0, 19.7, 0, roof);
  return kit.mesh();
}

/** 富岡八幡宮の大鳥居（朱、高さ約 10m） */
function torii() {
  const kit = new Kit(); const red = 0xc0391e;
  for (const x of [-4.2, 4.2]) kit.add(new THREE.CylinderGeometry(0.42, 0.5, 9.2, 12).translate(x, 4.6, 0), red);
  kit.box(12.6, 0.8, 1.0, 0, 9.2, 0, 0x2a2a2a); kit.box(11.6, 0.6, 0.8, 0, 8.6, 0, red); kit.box(10, 0.55, 0.6, 0, 7.3, 0, red);
  kit.box(0.6, 1.3, 0.3, 0, 7.6, 0, red);
  return kit.mesh();
}

/** 東京駅 丸の内駅舎：赤れんがと白い帯、3 階建て、南北の端にドーム（灰色の屋根）と真ん中の棟 */
function tokyoStation(len: number, wid: number) {
  const kit = new Kit(); const brick = 0xa4473a, stone = 0xe8e2d4, roof = 0x5a6068;
  const L = Math.min(335, len), W = Math.max(18, Math.min(26, wid));
  kit.box(L, 20, W, 0, 0, 0, brick);
  for (const y of [6.5, 13]) kit.box(L + 0.2, 0.8, W + 0.2, 0, y, 0, stone);
  kit.box(L, 4, W - 4, 0, 20, 0, roof);
  for (const s of [-1, 1]) { // 南北のドーム
    const x = s * (L / 2 - 26);
    kit.box(34, 25, W + 8, x, 0, 0, brick); kit.box(34.2, 0.8, W + 8.2, x, 6.5, 0, stone); kit.box(34.2, 0.8, W + 8.2, x, 13, 0, stone);
    kit.add(new THREE.CylinderGeometry(9, 15, 10, 8).translate(x, 30, 0), roof);
    kit.add(new THREE.SphereGeometry(9, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, 35, 0), roof);
  }
  kit.box(30, 24, W + 6, 0, 0, 0, brick); kit.box(26, 6, W + 2, 0, 24, 0, roof); // 真ん中の棟
  // 窓（白い縦の線を並べる）
  for (let x = -L / 2 + 5; x < L / 2 - 4; x += 4.5) for (const y of [2.5, 8.5, 15]) for (const z of [-1, 1]) kit.box(1.4, 2.6, 0.2, x, y, z * (W / 2 + 0.05), 0x2e3338);
  return kit.mesh();
}

/** 都庁 第一本庁舎：33 階まで 1 つの棟、その上は 2 本の塔（約 243m）。灰色の石と格子の窓 */
function tochou(len: number, wid: number) {
  const kit = new Kit(); const c1 = 0xb9bcbf, c2 = 0x9ea3a8;
  const L = Math.min(110, len), W = Math.min(70, wid);
  kit.box(L, 160, W, 0, 0, 0, c1);
  for (const s of [-1, 1]) {
    const x = s * L * 0.27, tw = L * 0.36;
    kit.box(tw, 60, W * 0.8, x, 160, 0, c1);
    kit.box(tw * 0.8, 15, W * 0.62, x, 220, 0, c2);
    kit.box(tw * 0.55, 8, W * 0.45, x, 235, 0, c2);
  }
  // 縦の格子の線
  for (let x = -L / 2; x <= L / 2; x += 3.4) for (const z of [-1, 1]) kit.box(0.4, 158, 0.3, x, 1, z * (W / 2 + 0.1), 0x6d7378);
  return kit.mesh();
}

/** 東京ドーム：白い空気膜の低いドーム（楕円、高さ約 56m） */
function dome() {
  const g = new THREE.Group();
  const roof = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xf1f2ef }));
  roof.scale.set(105, 22, 105); roof.position.y = 32; g.add(roof);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(105, 108, 32, 40), new THREE.MeshLambertMaterial({ color: 0xd8d9d6 })); wall.position.y = 16; g.add(wall);
  return g;
}

/** 日本橋の街灯（青銅の柱に丸い灯り 4 つ）と麒麟の台座 */
function nihonbashiLamp() {
  const kit = new Kit(); const bronze = 0x4a5a48;
  kit.box(1.4, 2.2, 1.4, 0, 0, 0, 0x9a9890);
  kit.add(new THREE.CylinderGeometry(0.22, 0.32, 5, 8).translate(0, 4.7, 0), bronze);
  for (const [x, z] of [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) { kit.add(new THREE.SphereGeometry(0.35, 10, 8).translate(x, 6.6, z), 0xf3efe2); kit.box(0.9, 0.1, 0.1, x / 2, 6.3, z / 2, bronze); }
  kit.add(new THREE.SphereGeometry(0.4, 10, 8).translate(0, 7.4, 0), 0xf3efe2);
  return kit.mesh();
}

/** 秋葉原：中央通りのビルの壁に、色とりどりの縦長の看板（種類だけの字） */
function akihabara(d: Deps) {
  const { course, scene } = d; const P = [0, 0, 0, 0];
  const words = ['ゲーム', 'PC', '電気', 'カメラ', 'ホビー', 'カード', 'アニメ', 'パーツ', '中古', 'オーディオ', 'フィギュア', '免税'];
  const cols = ['#e53935', '#fdd835', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#00acc1', '#f4511e'];
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const c = cv.getContext('2d')!;
  words.forEach((w, i) => {
    const x0 = (i % 8) * 128, y0 = Math.floor(i / 8) * 256; c.fillStyle = cols[i % cols.length]; c.fillRect(x0, y0, 128, 256);
    c.fillStyle = i % cols.length === 1 ? '#111' : '#fff'; c.font = 'bold 40px sans-serif'; c.textAlign = 'center';
    [...w].forEach((ch, k) => c.fillText(ch, x0 + 64, y0 + 50 + k * 42 * Math.min(1, 5 / w.length)));
  });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const parts: THREE.BufferGeometry[] = [];
  // 万世橋の先（須田町）から上野広小路の手前まで：コースの 9.5〜10.5km の両側
  const s = course.L / 42195; let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let dd = 9500 * s; dd < 10450 * s; dd += 14) {
    course.at(dd, P);
    for (const sg of [1, -1]) {
      if (rnd() < 0.35) continue;
      const side = sg * (17.5 + rnd() * 1.5), x = P[0] - P[3] * side, y = P[1] + P[2] * side;
      const i = Math.floor(rnd() * words.length), u0 = (i % 8) / 8, v1 = 1 - Math.floor(i / 8) / 2;
      const g = new THREE.PlaneGeometry(2.2, 9); const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) ? u0 + 1 / 8 : u0, uv.getY(k) ? v1 : v1 - 0.5);
      g.rotateY(Math.atan2(P[3] * sg, P[2] * sg)); g.translate(x, 9 + rnd() * 10, -y); parts.push(g);
    }
  }
  if (parts.length) scene.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })));
  return parts.length;
}

type Found = NonNullable<ReturnType<typeof findBuilding>> & { make: (l: number, w: number) => THREE.Object3D };
/** 行幸通り（フィニッシュの先、東京駅へ）：御影石の敷石と、4 列のイチョウ並木（3 月なので葉は無い） */
function gyokoDori(d: Deps, nearCourse: (x: number, y: number, r: number) => boolean) {
  const { scene, G, course } = d; const P = [0, 0, 0, 0];
  course.at(course.L, P); const [x0, y0, tx, ty] = P;
  const xy = (f: number, sd: number): [number, number] => [x0 + tx * f - ty * sd, y0 + ty * f + tx * sd];
  // 敷石の模様（明るい灰色と薄い茶色の石を 1.2m 角で）
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d')!;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    const r = Math.abs(Math.sin(i * 12.9 + j * 78.2) * 43758.5) % 1;
    c.fillStyle = r < 0.7 ? `rgb(${196 + r * 20},${190 + r * 18},${178 + r * 14})` : `rgb(${176 + r * 10},${160 + r * 8},${140})`;
    c.fillRect(i * 16, j * 16, 15, 15);
  }
  c.fillStyle = 'rgba(120,115,105,0.6)'; for (let k = 0; k <= 8; k++) { c.fillRect(k * 16 - 1, 0, 1, 128); c.fillRect(0, k * 16 - 1, 128, 1); }
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
  const len = 185, wid = 46; tex.repeat.set(len / 9.6, wid / 9.6);
  const [cx, cy] = xy(3 + len / 2, 0);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(len, wid), new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  plane.rotation.x = -Math.PI / 2; plane.rotation.z = Math.atan2(ty, tx);
  plane.position.set(cx, G.stand(x0, y0) + 0.03, -cy); plane.receiveShadow = true; scene.add(plane);
  // イチョウ：幹がまっすぐ、枝は上向きにすぼむ形
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.12, 0.2, 9, 6).translate(0, 4.5, 0)];
  for (let k = 0; k < 6; k++) parts.push(new THREE.CylinderGeometry(0.025, 0.06, 2.8, 4).translate(0, 1.4, 0).rotateZ(0.35).rotateY(k * 1.05).translate(0, 3 + k * 0.9, 0));
  const g = mergeGeometries(parts.map((q) => q.toNonIndexed()));
  const crown = new THREE.ConeGeometry(2.2, 8, 9).translate(0, 7.5, 0);
  const pts: [number, number][] = [];
  for (let f = -30; f <= len; f += 8) for (const sd of [-21, -12, 12, 21]) { const [x, y] = xy(f, sd); if (!nearCourse(x, y, 6)) pts.push([x, y]); }
  const iT = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0x5e5044 }), pts.length);
  const iC = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial({ color: 0x7a6a58, transparent: true, opacity: 0.15, depthWrite: false }), pts.length);
  const m = new THREE.Matrix4();
  pts.forEach(([x, y], i) => { m.makeRotationY(i * 2.4); m.setPosition(x, G.terrain(x, y), -y); iT.setMatrixAt(i, m); iC.setMatrixAt(i, m); });
  iT.castShadow = true; scene.add(iT, iC);
  return pts.length;
}

const FOUND: Found[] = [];
/** 作った建物と重なる地図の建物を除く（world を作る前に呼ぶ）：東京ドームの中、東京駅 丸の内駅舎、都庁 第一本庁舎 */
export function dropTokyo(map: MapData) {
  const u = map.unit; const drop = new Set<number>();
  for (const [lat, lon, make] of [[35.68120, 139.76630, tokyoStation], [35.68960, 139.69170, tochou]] as [number, number, Found['make']][]) {
    const [x, y] = ll(lat, lon); const b = findBuilding(map, x, y); if (!b) continue;
    drop.add(b.i); FOUND.push({ ...b, make });
  }
  const [dx, dy] = ll(35.70563, 139.75186);
  map.buildings = map.buildings.filter(([r], i) => {
    if (drop.has(i)) return false;
    let sx = 0, sy = 0; for (let k = 0; k < r.length; k += 2) { sx += r[k]; sy += r[k + 1]; } const n = r.length / 2;
    return Math.hypot(sx / n * u - dx, sy / n * u - dy) > 100;
  });
}

export function buildTokyo(d: Deps) {
  const { scene, G, map, course } = d; const P = [0, 0, 0, 0];
  // コースの近くか（橋脚・木を道の上に置かない）
  const cell = 20, cg = new Map<string, [number, number][]>();
  for (const c of [course]) for (let dd = 0; dd <= c.L; dd += 6) { c.at(dd, P); const k = `${Math.floor(P[0] / cell)},${Math.floor(P[1] / cell)}`; const l = cg.get(k); if (l) l.push([P[0], P[1]]); else cg.set(k, [[P[0], P[1]]]); }
  const nearCourse = (x: number, y: number, r: number) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [px, py] of cg.get(`${Math.floor(x / cell) + i},${Math.floor(y / cell) + j}`) ?? []) if ((px - x) ** 2 + (py - y) ** 2 < r * r) return true;
    return false;
  };
  expressways(d, nearCourse);
  const nTree = streetTrees(d, nearCourse);
  const place = (o: THREE.Object3D, x: number, y: number, fx: number, fy: number, h = G.terrain(x, y)) => { o.position.set(x, h, -y); o.rotation.y = Math.atan2(fx, -fy); scene.add(o); };
  // 道の方を向ける：一番近いコースの点の方
  const faceCourse = (x: number, y: number): [number, number] => {
    let best = Infinity, bx = 0, by = 1;
    for (let dd = 0; dd < course.L; dd += 20) { course.at(dd, P); const q = (P[0] - x) ** 2 + (P[1] - y) ** 2; if (q < best) { best = q; bx = P[0] - x; by = P[1] - y; } }
    const l = Math.hypot(bx, by) || 1; return [bx / l, by / l];
  };
  { const [x, y] = ll(35.65858, 139.74543); place(tokyoTower(), x, y, 0, 1); }
  { const [x, y] = ll(35.71006, 139.81070); place(skytree(), x, y, 0, 1); }
  { const [x, y] = ll(35.71108, 139.79630); place(kaminarimon(), x, y, 0, -1); }            // 南（雷門通り）を向く
  { const [x, y] = ll(35.65745, 139.74860); const [fx, fy] = faceCourse(x, y); place(sangedatsumon(), x, y, fx, fy); }
  { const [x, y] = ll(35.70563, 139.75186); place(dome(), x, y, 0, 1); }
  // 東京駅・都庁：地図の建物の形の向きと大きさで作る（もとの箱は dropTokyo で除いてある）
  for (const b of FOUND) {
    const o = b.make(b.len, b.wid); o.position.set(b.cx, G.terrain(b.cx, b.cy), -b.cy); o.rotation.y = Math.atan2(b.ay, b.ax); scene.add(o);
  }
  { // 日本橋：橋の中ほどの両側に街灯
    const [x, y] = ll(35.68410, 139.77420); let best = { d: 0, q: Infinity };
    for (let dd = 0; dd < course.L; dd += 2) { course.at(dd, P); const q = (P[0] - x) ** 2 + (P[1] - y) ** 2; if (q < best.q) best = { d: dd, q }; }
    for (const a of [-12, 12]) for (const side of [-12.5, 12.5]) { course.at(best.d + a, P); const lx = P[0] - P[3] * side, ly = P[1] + P[2] * side; place(nihonbashiLamp(), lx, ly, P[2], P[3], G.stand(lx, ly)); }
  }
  { // 富岡八幡宮：永代通りの南、折り返しの所の大鳥居（道の方を向く）
    const [x, y] = ll(35.67155, 139.79960); const [fx, fy] = faceCourse(x, y); place(torii(), x, y, fx, fy);
  }
  const nSign = akihabara(d);
  const nGinkgo = gyokoDori(d, nearCourse);
  return { streetTrees: nTree, akibaSigns: nSign, ginkgo: nGinkgo };
}
