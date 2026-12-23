// 東京マラソン：沿道の作り込み。首都高の高架、JR 高架橋（回廊判定。地下鉄は出さない）、
// 街路樹（3 月 1 日：落葉樹は葉の無い枝分かれ、常緑樹は濃緑の葉塊）、日本橋・蔵前橋の専用モデル、名所の建物
// （都庁・東京タワー・東京スカイツリー・雷門・増上寺 三解脱門・東京駅 丸の内駅舎・東京ドーム・富岡八幡宮の鳥居）、
// 秋葉原の看板（建物の壁面に吸着）。形・色・大きさは公開されている寸法と写真の一般的な印象からの簡略な推定（ロゴ・社名は描かない）。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Course } from './course';
import type { Ground, MapData, DeferFn } from './world';

const LAT0 = 35.685, LON0 = 139.755, KY = 111320, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
const ll = (lat: number, lon: number): [number, number] => [(lon - LON0) * KX, (lat - LAT0) * KY];

interface Deps { scene: THREE.Scene; G: Ground; map: MapData & { street?: number[]; expressways?: [number[], number][] }; course: Course; nearSigns: THREE.Object3D[]; defer?: DeferFn }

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
    // デッキ高さは地形+11m 決め打ちだと頂点間で跳ぶ（市ヶ谷で 4m 級）ので、沿線方向に平滑化する
    const rawH = pts.map(([x, y]) => Math.max(1, G.terrain(x, y)) + 11);
    const cumL = [0]; for (let i = 1; i < pts.length; i++) cumL.push(cumL[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const smH = rawH.map((_, i) => {
      let sum = 0, cnt = 0;
      for (let j = 0; j < pts.length; j++) if (Math.abs(cumL[j] - cumL[i]) <= 60) { sum += rawH[j]; cnt++; }
      return sum / cnt;
    });
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy); if (l < 0.2) continue;
      const nx = -dy / l * hw, ny = dx / l * hw;
      const h0 = smH[i], h1 = smH[i + 1];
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
        if (!nearCourse(px, py, 13)) { // 橋脚はランナーの走行幅（±8m）の外へ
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

/** コース中心線までの距離（6m ごとのサンプル＋格子。cap より遠ければ cap 超の値を返す） */
function courseDistFn(course: Course) {
  const cell = 100, grid = new Map<string, [number, number][]>();
  const P = [0, 0, 0, 0];
  for (let dd = 0; dd <= course.L; dd += 6) {
    course.at(dd, P);
    const k = Math.floor(P[0] / cell) + ',' + Math.floor(P[1] / cell);
    const l = grid.get(k); if (l) l.push([P[0], P[1]]); else grid.set(k, [[P[0], P[1]]]);
  }
  return (x: number, y: number, cap: number) => {
    let best = Infinity;
    const r = Math.ceil(cap / cell);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++)
      for (const [px, py] of grid.get((Math.floor(x / cell) + i) + ',' + (Math.floor(y / cell) + j)) ?? [])
        best = Math.min(best, Math.hypot(px - x, py - y));
    return best;
  };
}
/** 点と線分の距離 */
function segDistPt(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

/** 冬の落葉樹の枝分かれジオメトリ：幹から再帰的に枝を伸ばす（半透明の球は使わない）。
 *  upright=true はイチョウ（枝が上向きにすぼむ）、false はケヤキ（横へ広がる）。
 *  1 本あたり幹＋太枝 5＋中枝 10＋細枝 30 本ほど（約 290 三角形）でインスタンシングする */
function branchGeo(upright: boolean, seed0: number) {
  let seed = seed0;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const parts: THREE.BufferGeometry[] = [];
  const trunkH = upright ? 4.6 : 3.4;
  parts.push(new THREE.CylinderGeometry(0.13, 0.23, trunkH, 5, 1, true).translate(0, trunkH / 2, 0));
  const up = new THREE.Vector3(0, 1, 0);
  type Br = { pos: THREE.Vector3; dir: THREE.Vector3; len: number; rad: number; depth: number };
  const stack: Br[] = [];
  const limbs = upright ? 6 : 5;
  for (let k = 0; k < limbs; k++) {
    const a = (k / limbs) * Math.PI * 2 + rnd() * 0.7;
    const tilt = upright ? 0.32 + rnd() * 0.22 : 0.62 + rnd() * 0.3;
    const dir = new THREE.Vector3(Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a)).normalize();
    stack.push({ pos: new THREE.Vector3(0, trunkH - 0.5 + (upright ? k * 0.55 : rnd() * 0.4), 0), dir, len: upright ? 2.9 : 2.7, rad: 0.085, depth: 2 });
  }
  stack.push({ pos: new THREE.Vector3(0, trunkH - 0.3, 0), dir: new THREE.Vector3(0.06, 1, 0.03).normalize(), len: upright ? 3.4 : 2.6, rad: 0.1, depth: 2 }); // 主幹の続き
  while (stack.length) {
    const b = stack.pop()!;
    const end = b.pos.clone().addScaledVector(b.dir, b.len);
    const g = new THREE.CylinderGeometry(b.rad * 0.6, b.rad, b.len, b.depth >= 2 ? 4 : 3, 1, true);
    g.translate(0, b.len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.dir));
    g.translate(b.pos.x, b.pos.y, b.pos.z);
    parts.push(g);
    if (b.depth === 0) continue;
    const kids = b.depth === 1 ? 3 : 2;
    for (let k = 0; k < kids; k++) {
      const spread = (upright ? 0.3 : 0.48) * (0.7 + rnd() * 0.7);
      const axis = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(b.dir).normalize();
      const dir = b.dir.clone().applyAxisAngle(axis, spread);
      dir.y += upright ? 0.22 : 0.08; // 上へ向かう性質
      dir.normalize();
      stack.push({ pos: end, dir, len: b.len * (0.68 + rnd() * 0.14), rad: b.rad * 0.58, depth: b.depth - 1 });
    }
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}
/** 常緑樹（クスノキなど）：幹と太枝、濃緑の葉塊を層状に。公園の木（world.ts）と形をそろえる */
function evergreenGeos() {
  const trunk = mergeGeometries([
    new THREE.CylinderGeometry(0.16, 0.28, 3.6, 5, 1, true).translate(0, 1.8, 0),
    new THREE.CylinderGeometry(0.06, 0.12, 2.4, 4, 1, true).translate(0, 1.2, 0).rotateZ(0.55).translate(0.4, 3.2, 0.1),
    new THREE.CylinderGeometry(0.06, 0.12, 2.2, 4, 1, true).translate(0, 1.1, 0).rotateZ(-0.6).rotateY(2.4).translate(-0.3, 3.3, -0.2),
    new THREE.CylinderGeometry(0.05, 0.1, 2.0, 4, 1, true).translate(0, 1.0, 0).rotateZ(0.4).rotateY(4.4).translate(0.1, 3.5, 0.4),
  ].map((g) => g.toNonIndexed()));
  const blob = (r: number, x: number, y: number, z: number) => { const g = new THREE.IcosahedronGeometry(r, 0); g.scale(1, 0.62, 1); g.translate(x, y, z); return g; };
  const crown = mergeGeometries([
    blob(2.5, 0, 4.9, 0), blob(1.9, 1.8, 4.6, 0.7), blob(1.8, -1.7, 4.5, -0.6), blob(1.7, 0.3, 4.4, -1.8), // 下層
    blob(2.1, 0.2, 6.3, 0.1), blob(1.6, -1.4, 6.0, 1.0), blob(1.5, 1.5, 6.1, -0.9), // 中層
    blob(1.5, -0.1, 7.6, 0.3), blob(1.0, 0.7, 8.4, -0.4), // 上層
  ]);
  return { trunk, crown };
}

/** 街路樹（3 月 1 日）：落葉樹は葉の無い枝分かれ（イチョウ・ケヤキ）、常緑樹は濃緑の葉塊。
 *  以前は半透明の球・円錐で細い枝の茂みを表していたが、透けて見えて実物らしくなかったので廃止 */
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
  if (!out.length) return { total: 0, ginkgo: 0, keyaki: 0, evergreen: 0 };
  // 樹種の振り分けは位置のハッシュで決定的に（常緑 約 22%、残りはイチョウとケヤキ半々）
  const kinds: [number, number][][] = [[], [], []];
  for (const [x, y] of out) {
    const r = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
    kinds[r < 0.22 ? 2 : r < 0.61 ? 0 : 1].push([x, y]);
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tc = new THREE.Color();
  const place = (mesh: THREE.InstancedMesh, pts: [number, number][], tall: number, color: ((r: number, r2: number) => THREE.Color) | null) => {
    pts.forEach(([x, y], i) => {
      const r = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      const r2 = Math.abs(Math.sin(x * 39.34 - y * 11.13) * 24634.6345) % 1;
      q.setFromAxisAngle(up, r2 * 6.283);
      const s = 0.82 + r * 0.42;
      sc.set(s * (0.92 + r2 * 0.18), s * tall, s);
      m.compose(new THREE.Vector3(x, G.terrain(x, y), -y), q, sc);
      mesh.setMatrixAt(i, m);
      if (color) mesh.setColorAt(i, color(r, r2));
    });
    mesh.castShadow = true; mesh.computeBoundingSphere(); d.scene.add(mesh);
  };
  const bark = (r: number, r2: number) => tc.setHSL(0.07 + r2 * 0.02, 0.24 + r * 0.12, 0.2 + r * 0.09).clone();
  place(new THREE.InstancedMesh(branchGeo(true, 12345), new THREE.MeshLambertMaterial({ color: 0xffffff }), kinds[0].length), kinds[0], 1.12, bark);
  place(new THREE.InstancedMesh(branchGeo(false, 67890), new THREE.MeshLambertMaterial({ color: 0xffffff }), kinds[1].length), kinds[1], 1.0, bark);
  const eg = evergreenGeos();
  place(new THREE.InstancedMesh(eg.trunk, new THREE.MeshLambertMaterial({ color: 0x5d4c3a }), kinds[2].length), kinds[2], 1.0, null);
  place(new THREE.InstancedMesh(eg.crown, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), kinds[2].length), kinds[2], 1.0,
    (r, r2) => tc.setHSL(0.31 + r2 * 0.05, 0.34 + r * 0.12, 0.13 + r * 0.06).clone());
  return { total: out.length, ginkgo: kinds[0].length, keyaki: kinds[1].length, evergreen: kinds[2].length };
}

/** JR 高架橋：map.rails は地下鉄・私鉄・JR の分類が無いので、JR 高架が実在する地理的回廊
 *  （駅を結ぶ折れ線から 45m 以内）にある線路セグメントだけを、桁・側面・バラスト・レール・橋脚のある
 *  高架橋として描く。地下鉄は地表に出さない。性能のためコースから 450m 以内に限定し、1 つのジオメトリに統合。
 *  橋脚はコース中心 13m 以内に立てない。電車は未対応（静止した電車は置かない） */
function jrElevated(d: Deps, distCourse: (x: number, y: number, cap: number) => number) {
  const { map, G } = d; const u = map.unit;
  // 回廊：駅の緯度経度を結ぶ折れ線（位置は概略。判定の許容 45m で複線・駅構内の広がりを吸収する）
  const corridors: [number, number][][] = [
    // 山手線・京浜東北線・東海道線・横須賀線（東側）：高輪ゲートウェイ〜田町〜浜松町〜新橋〜有楽町〜東京〜神田〜秋葉原〜御徒町〜上野
    [[35.6357, 139.7407], [35.6457, 139.7476], [35.6554, 139.7571], [35.6662, 139.7583], [35.6751, 139.7632], [35.6812, 139.7671], [35.6917, 139.7709], [35.6984, 139.7731], [35.7074, 139.7748], [35.7141, 139.7774]],
    // 中央線・総武線：新宿〜代々木〜千駄ヶ谷〜信濃町〜四ツ谷〜市ヶ谷〜飯田橋〜水道橋〜御茶ノ水〜秋葉原〜浅草橋〜両国
    [[35.6906, 139.7006], [35.6831, 139.7020], [35.6814, 139.7130], [35.6805, 139.7203], [35.6860, 139.7300], [35.6910, 139.7359], [35.7022, 139.7448], [35.7023, 139.7533], [35.6997, 139.7653], [35.6984, 139.7731], [35.6970, 139.7848], [35.6935, 139.7935]],
    // 山手線（西側のうちコースに近い所）：代々木〜新宿〜新大久保
    [[35.6831, 139.7020], [35.6906, 139.7006], [35.7013, 139.7003]],
  ].map((line) => line.map(([lat, lon]) => ll(lat, lon)));
  // 赤れんがの高架橋（新橋〜有楽町〜東京〜神田）は側面をれんが色に
  const brickLine = [[35.6662, 139.7583], [35.6751, 139.7632], [35.6812, 139.7671], [35.6917, 139.7709]].map(([lat, lon]) => ll(lat, lon));
  const distLine = (x: number, y: number, line: [number, number][]) => {
    let best = Infinity;
    for (let i = 0; i + 1 < line.length; i++) best = Math.min(best, segDistPt(x, y, line[i][0], line[i][1], line[i + 1][0], line[i + 1][1]));
    return best;
  };
  const kit = new Kit(), piers = new Kit();
  const pierKeys = new Set<string>();
  let segCount = 0, totalLen = 0, pierCount = 0, pierMinCourse = Infinity;
  const DECK_H = 7.2; // 地面から線路盤まで（推定。ガード下の空頭 約 5.3m）
  for (const f of map.rails) {
    const pts: [number, number][] = [];
    for (let i = 0; i < f.length; i += 2) pts.push([f[i] * u, f[i + 1] * u]);
    if (pts.length < 2) continue;
    // デッキ高さは地形＋7.2m を沿線方向に平滑化（頂点ごとに跳ばないように）
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const rawH = pts.map(([x, y]) => Math.max(0.5, G.terrain(x, y)) + DECK_H);
    const smH = rawH.map((_, i) => {
      let sum = 0, cnt = 0;
      for (let j = 0; j < pts.length; j++) if (Math.abs(cum[j] - cum[i]) <= 70) { sum += rawH[j]; cnt++; }
      return sum / cnt;
    });
    let acc = 0, nextPier = 10 + (Math.abs(Math.sin(pts[0][0] * 3.1 + pts[0][1] * 7.7)) % 1) * 18;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      const segLen = Math.hypot(x1 - x0, y1 - y0); if (segLen < 0.2) continue;
      const n = Math.max(1, Math.ceil(segLen / 22));
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        const ax = x0 + (x1 - x0) * t0, ay = y0 + (y1 - y0) * t0;
        const bx = x0 + (x1 - x0) * t1, by = y0 + (y1 - y0) * t1;
        const mx = (ax + bx) / 2, my = (ay + by) / 2, subLen = segLen / n;
        const inCorridor = corridors.some((line) => distLine(mx, my, line) <= 45);
        if (!inCorridor || distCourse(mx, my, 450) > 450) { acc += subLen; continue; }
        segCount++; totalLen += subLen;
        const h0 = smH[i] + (smH[i + 1] - smH[i]) * t0, h1 = smH[i] + (smH[i + 1] - smH[i]) * t1;
        const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
        const nx = -dy / l, ny = dx / l; // 左向きの法線
        const brick = distLine(mx, my, brickLine) <= 50;
        const sideCol = brick ? 0x8a5a48 : 0xb0aca2;
        const quad = (a: number[], b: number[], c: number[], e: number[], color: number) => {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...e], 3));
          g.computeVertexNormals(); kit.add(g, color);
        };
        const P3 = (x: number, y: number, h: number) => [x, h, -y];
        const hw = 2.3; // 1 線あたりの桁幅（複線では隣と重なって連続した高架になる）
        const L0 = P3(ax + nx * hw, ay + ny * hw, h0), R0 = P3(ax - nx * hw, ay - ny * hw, h0);
        const L1 = P3(bx + nx * hw, by + ny * hw, h1), R1 = P3(bx - nx * hw, by - ny * hw, h1);
        quad(L0, R0, R1, L1, 0x655c52); // バラスト面
        // 枕木の帯とレール 2 本
        const strip = (off: number, half: number, dh: number, color: number) => {
          quad(P3(ax + nx * (off + half), ay + ny * (off + half), h0 + dh), P3(ax + nx * (off - half), ay + ny * (off - half), h0 + dh),
               P3(bx + nx * (off - half), by + ny * (off - half), h1 + dh), P3(bx + nx * (off + half), by + ny * (off + half), h1 + dh), color);
        };
        strip(0, 1.15, 0.07, 0x4c463f);
        strip(0.72, 0.08, 0.16, 0xc9ced4); strip(-0.72, 0.08, 0.16, 0xc9ced4);
        // 側面：桁の下端から高欄の上まで
        quad(P3(ax + nx * hw, ay + ny * hw, h0 - 1.9), P3(bx + nx * hw, by + ny * hw, h1 - 1.9),
             P3(bx + nx * hw, by + ny * hw, h1 + 1.0), P3(ax + nx * hw, ay + ny * hw, h0 + 1.0), sideCol);
        quad(P3(bx - nx * hw, by - ny * hw, h1 - 1.9), P3(ax - nx * hw, ay - ny * hw, h0 - 1.9),
             P3(ax - nx * hw, ay - ny * hw, h0 + 1.0), P3(bx - nx * hw, by - ny * hw, h1 + 1.0), brick ? 0x7e5140 : 0xa3a097);
        // 桁の下
        quad(P3(ax - nx * hw, ay - ny * hw, h0 - 1.9), P3(ax + nx * hw, ay + ny * hw, h0 - 1.9),
             P3(bx + nx * hw, by + ny * hw, h1 - 1.9), P3(bx - nx * hw, by - ny * hw, h1 - 1.9), 0x8f8c84);
        // 橋脚（約 28m おき。コース中心 13m 以内には立てない。複線では近くの橋脚と重ねない）
        while (nextPier < acc + subLen) {
          const t = (nextPier - acc) / subLen;
          const px = ax + dx * t, py = ay + dy * t;
          const key = Math.round(px / 11) + ',' + Math.round(py / 11);
          const dc = distCourse(px, py, 80);
          if (dc >= 13 && !pierKeys.has(key)) {
            pierKeys.add(key); pierCount++; pierMinCourse = Math.min(pierMinCourse, dc);
            const gh = Math.min(G.terrain(px, py), h0) - 0.5, top = h0 + (h1 - h0) * t - 1.9;
            piers.add(new THREE.BoxGeometry(5.4, Math.max(1, top - gh), 1.7).translate(0, (top - gh) / 2, 0), 0xa8a49a, at(px, py, gh, dx, dy));
            piers.add(new THREE.BoxGeometry(6.4, 0.9, 2.2).translate(0, top - gh - 0.45, 0), 0x9d998f, at(px, py, gh, dx, dy));
          }
          nextPier += 28;
        }
        acc += subLen;
      }
    }
  }
  d.scene.add(kit.mesh(), piers.mesh());
  return { segments: segCount, lengthKm: Math.round(totalLen / 100) / 10, piers: pierCount, pierMinCourseM: Math.round(pierMinCourse * 10) / 10 };
}

/** 日本橋・蔵前橋の専用モデル。汎用橋欄干は world.ts 側でこの 2 橋の範囲を抑えてある。
 *  橋の向きと路面高さはコース中心線から取る（欄干が路面の勾配に沿う） */
function specialBridges(d: Deps) {
  const { G, course } = d; const P = [0, 0, 0, 0];
  const kit = new Kit();
  const nearestD = (x: number, y: number) => {
    let best = { d: 0, q: Infinity };
    for (let dd = 0; dd < course.L; dd += 2) { course.at(dd, P); const q = (P[0] - x) ** 2 + (P[1] - y) ** 2; if (q < best.q) best = { d: dd, q }; }
    return best.d;
  };
  // コース距離 d0 の中心から s m 先、左へ side m の点と路面高さ・向き
  const frame = (d0: number, s: number, side: number) => {
    course.at(d0 + s, P);
    return { x: P[0] - P[3] * side, y: P[1] + P[2] * side, cx: P[0], cy: P[1], tx: P[2], ty: P[3], deckY: G.stand(P[0], P[1]) };
  };
  const boxAt = (w: number, h: number, dep: number, x: number, y: number, baseY: number, tx: number, ty: number, color: number) =>
    kit.box(w, h, dep, 0, 0, 0, color, at(x, y, baseY, tx, ty));
  let balusters = 0, lattice = 0;

  // ---- 日本橋：石造アーチ（長さ約 49m・幅約 27m）、石の欄干（手すり＋子柱）、親柱、麒麟像の台座とシルエット ----
  {
    const [bx, by] = ll(35.68410, 139.77420);
    const d0 = nearestD(bx, by), halfLen = 25, halfW = 12.6;
    const c0 = frame(d0, 0, 0), deckY0 = c0.deckY, waterY = 0.3;
    const stone = 0x9b968c, stoneL = 0xb5b0a4, stoneD = 0x847f74, bronze = 0x4f6152;
    for (const side of [halfW, -halfW]) {
      // アーチのある側壁（石造）：長方形にアーチの開口を抜いて押し出す
      const shape = new THREE.Shape();
      shape.moveTo(-halfLen, waterY - 1); shape.lineTo(halfLen, waterY - 1);
      shape.lineTo(halfLen, deckY0 - 0.1); shape.lineTo(-halfLen, deckY0 - 0.1); shape.closePath();
      const arch = new THREE.Path();
      arch.moveTo(-15, waterY - 1);
      arch.quadraticCurveTo(-14, deckY0 - 1.6, 0, deckY0 - 1.35);
      arch.quadraticCurveTo(14, deckY0 - 1.6, 15, waterY - 1);
      arch.closePath();
      shape.holes.push(arch);
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.1, bevelEnabled: false });
      geo.translate(0, 0, -0.55);
      const e = frame(d0, 0, side);
      // local x＝コースの向き、local z＝右側。回転は at() とは別（x 軸を接線に合わせる）
      const m = new THREE.Matrix4().makeRotationY(Math.atan2(e.ty, e.tx));
      m.setPosition(e.x, 0, -e.y);
      kit.add(geo, stone, m);
      // アーチの縁石（外側の面に沿う帯）と石積みの水平目地
      const outer = side + Math.sign(side) * 0.62;
      let prev: THREE.Vector3 | null = null;
      for (let s = -15; s <= 15; s += 2.5) {
        const f = frame(d0, s, outer);
        const ay = deckY0 - 1.35 - Math.pow(Math.abs(s) / 15, 2.2) * (deckY0 - waterY - 0.6);
        const pt = new THREE.Vector3(f.x, ay, -f.y);
        if (prev) beam(kit, prev, pt, 0.5, stoneD);
        prev = pt;
      }
      for (const dy of [-2.4, -4.2]) {
        const f = frame(d0, 0, outer);
        if (deckY0 + dy > waterY + 0.6) boxAt(0.18, 0.22, halfLen * 2, f.x, f.y, deckY0 + dy, f.tx, f.ty, stoneD);
      }
      // 欄干：地覆・子柱・笠木（路面の勾配に沿って区切る）
      for (let s = -halfLen; s < halfLen; s += 2.5) {
        const f = frame(d0, s + 1.25, side);
        boxAt(0.55, 0.2, 2.6, f.x, f.y, f.deckY + 0.02, f.tx, f.ty, stoneL);
        boxAt(0.72, 0.17, 2.6, f.x, f.y, f.deckY + 0.95, f.tx, f.ty, stoneL);
      }
      for (let s = -halfLen + 0.7; s < halfLen; s += 1.25) {
        const f = frame(d0, s, side);
        boxAt(0.17, 0.73, 0.17, f.x, f.y, f.deckY + 0.22, f.tx, f.ty, stoneL);
        balusters++;
      }
      // 歩道の石畳の帯
      for (let s = -halfLen; s < halfLen; s += 5) {
        const f = frame(d0, s + 2.5, side - Math.sign(side) * 1.5);
        boxAt(2.4, 0.09, 5.1, f.x, f.y, f.deckY + 0.01, f.tx, f.ty, 0xcac4b4);
      }
      // 親柱（両端）と麒麟像の台座＋シルエット（中央）
      for (const s of [-halfLen + 0.4, halfLen - 0.4]) {
        const f = frame(d0, s, side);
        boxAt(1.15, 1.5, 1.15, f.x, f.y, f.deckY, f.tx, f.ty, stone);
        boxAt(1.4, 0.24, 1.4, f.x, f.y, f.deckY + 1.5, f.tx, f.ty, stoneL);
        kit.add(new THREE.SphereGeometry(0.34, 10, 8).translate(0, 0.32, 0), bronze, at(f.x, f.y, f.deckY + 1.74, f.tx, f.ty));
      }
      const f = frame(d0, 0, side);
      boxAt(1.7, 2.3, 2.6, f.x, f.y, f.deckY, f.tx, f.ty, stone); // 台座
      boxAt(2.0, 0.28, 2.9, f.x, f.y, f.deckY + 2.3, f.tx, f.ty, stoneL);
      const km = at(f.x, f.y, f.deckY + 2.58, f.tx, f.ty); // local +z＝コースの向き
      const body = new THREE.SphereGeometry(0.62, 12, 9); body.scale(0.72, 0.85, 1.45); body.translate(0, 1.05, 0);
      kit.add(body, bronze, km);
      for (const [lx, lz] of [[-0.3, 0.55], [0.3, 0.55], [-0.3, -0.55], [0.3, -0.55]] as [number, number][])
        kit.add(new THREE.CylinderGeometry(0.09, 0.11, 0.85, 6).translate(lx, 0.42, lz), bronze, km);
      kit.add(new THREE.CylinderGeometry(0.16, 0.26, 1.0, 7).translate(0, 0.5, 0).rotateX(-0.6).translate(0, 1.45, 0.75), bronze, km); // 首
      kit.add(new THREE.ConeGeometry(0.24, 0.85, 7).rotateX(1.15).translate(0, 2.15, 1.15), bronze, km); // 頭
      kit.add(new THREE.ConeGeometry(0.07, 0.55, 5).rotateX(-0.5).translate(0, 2.5, 0.95), bronze, km); // 角
      for (const sg of [-1, 1]) { // 翼
        const wing = new THREE.ConeGeometry(0.5, 2.0, 6); wing.scale(0.28, 1, 0.8);
        wing.translate(0, 1.0, 0); wing.rotateZ(sg * 0.85); wing.rotateX(0.35); wing.translate(sg * 0.35, 1.35, -0.15);
        kit.add(wing, bronze, km);
      }
      kit.add(new THREE.CylinderGeometry(0.05, 0.12, 1.1, 5).translate(0, 0.55, 0).rotateX(0.9).translate(0, 1.15, -0.95), bronze, km); // 尾
    }
  }

  // ---- 蔵前橋：鋼アーチ（黄色系とされる。色は推定）、格子欄干、街灯、石の親柱 ----
  {
    const d0 = nearestD(3810, 1695), halfLen = 86, halfW = 10.6;
    const c0 = frame(d0, 0, 0), deckY0 = c0.deckY, waterY = 0.4;
    const steel = 0xd8b34c, steelD = 0xc39a35, steelL = 0xe3c878, stone = 0x9b968c;
    // 河中の橋脚（径間の境）
    for (const s of [-30, 30]) {
      const f = frame(d0, s, 0);
      boxAt(halfW * 2 + 1, Math.max(1, f.deckY - 1.8 - waterY + 1), 3.2, f.x, f.y, waterY - 1, f.tx, f.ty, 0x8e9398);
    }
    for (const side of [halfW, -halfW]) {
      // 桁の側面（黄色い鋼の帯）と歩道
      for (let s = -halfLen; s < halfLen; s += 4) {
        const f = frame(d0, s + 2, side);
        boxAt(0.5, 1.7, 4.15, f.x, f.y, f.deckY - 1.65, f.tx, f.ty, steel);
        const w = frame(d0, s + 2, side - Math.sign(side) * 1.4);
        boxAt(2.3, 0.09, 4.15, w.x, w.y, w.deckY + 0.01, w.tx, w.ty, 0xbdb8aa);
      }
      // アーチリブ（3 径間、桁の下）と吊材・支柱
      for (const [s0, s1] of [[-halfLen, -30], [-30, 30], [30, halfLen]] as [number, number][]) {
        let prev: THREE.Vector3 | null = null;
        for (let s = s0; s <= s1; s += 4) {
          const u = (s - s0) / (s1 - s0);
          const f = frame(d0, s, side);
          const ay = waterY + 0.8 + (deckY0 - 2.1 - waterY - 0.8) * Math.pow(Math.sin(Math.PI * u), 0.85);
          const pt = new THREE.Vector3(f.x, ay, -f.y);
          if (prev) beam(kit, prev, pt, 0.55, steelD);
          prev = pt;
          if (s > s0 + 2 && s < s1 - 2 && Math.round(s) % 8 === 0) {
            const top = f.deckY - 1.6;
            if (top - ay > 0.4) boxAt(0.3, top - ay, 0.3, f.x, f.y, ay, f.tx, f.ty, steelD);
          }
        }
      }
      // 格子欄干：上桟・中桟・支柱・斜め格子
      for (let s = -halfLen; s < halfLen; s += 3) {
        const f = frame(d0, s + 1.5, side);
        boxAt(0.16, 0.14, 3.1, f.x, f.y, f.deckY + 1.02, f.tx, f.ty, steelL);
        boxAt(0.1, 0.1, 3.1, f.x, f.y, f.deckY + 0.52, f.tx, f.ty, steel);
        const a = frame(d0, s, side), b = frame(d0, s + 3, side);
        beam(kit, new THREE.Vector3(a.x, a.deckY + 0.12, -a.y), new THREE.Vector3(b.x, b.deckY + 0.98, -b.y), 0.07, steel);
        beam(kit, new THREE.Vector3(a.x, a.deckY + 0.98, -a.y), new THREE.Vector3(b.x, b.deckY + 0.12, -b.y), 0.07, steel);
        lattice += 2;
      }
      for (let s = -halfLen; s <= halfLen; s += 3) {
        const f = frame(d0, s, side);
        boxAt(0.15, 1.08, 0.15, f.x, f.y, f.deckY, f.tx, f.ty, steel);
      }
      // 街灯（青銅色の柱に丸い灯り）と親柱
      for (let s = -72; s <= 72; s += 24) {
        const f = frame(d0, s, side - Math.sign(side) * 0.7);
        kit.add(new THREE.CylinderGeometry(0.09, 0.14, 4.4, 7).translate(0, 2.2, 0), 0x4a5a48, at(f.x, f.y, f.deckY, f.tx, f.ty));
        kit.add(new THREE.SphereGeometry(0.34, 10, 8).translate(0, 4.65, 0), 0xf3efe2, at(f.x, f.y, f.deckY, f.tx, f.ty));
        kit.add(new THREE.ConeGeometry(0.42, 0.35, 8).translate(0, 5.05, 0), 0x4a5a48, at(f.x, f.y, f.deckY, f.tx, f.ty));
      }
      for (const s of [-halfLen + 0.5, halfLen - 0.5]) {
        const f = frame(d0, s, side);
        boxAt(1.2, 1.6, 1.2, f.x, f.y, f.deckY, f.tx, f.ty, stone);
        boxAt(1.45, 0.24, 1.45, f.x, f.y, f.deckY + 1.6, f.tx, f.ty, 0xb5b0a4);
      }
    }
  }
  d.scene.add(kit.mesh());
  return { nihonbashiBalusters: balusters, kuramaeLattice: lattice };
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

/** 東京スカイツリー（全高 634m）：足もとは一辺約 68m の正三角形、高さ 50m で頂点がつながり、
 *  315m で円形になる（公式）。天望デッキ 340〜350m、天望回廊 445〜451.2m、ゲイン塔（アンテナ塔）約 140m。
 *  鉄骨ラチス（鋼管最大径 2.3m）を柱・水平材・斜材の梁で再現し、中心に心柱（375m まで、径約 8m）。
 *  色は「スカイツリーホワイト」（藍白ベースの青みがかった白）。デッキ・回廊の直径は写真からの推定 */
function skytree() {
  const kit = new Kit();
  const white = 0xe6edf3, shade = 0xcdd9e4, glass = 0x7490a8, metal = 0xaebfcd;
  // 断面の外接半径（そり・むくりの凹曲線を折れ線で）。足もと一辺 68m の正三角形 → 外接半径 68/√3 ≒ 39.3m
  const prof: [number, number][] = [[0, 39.3], [50, 33.5], [100, 28.5], [150, 25], [200, 22], [250, 19.5], [300, 17.8], [350, 16.3], [400, 13.8], [450, 11.3], [495, 8.2]];
  const R = (y: number) => {
    for (let i = 0; i + 1 < prof.length; i++) if (y <= prof[i + 1][0]) { const [y0, r0] = prof[i], [y1, r1] = prof[i + 1]; return r0 + (r1 - r0) * (y - y0) / (y1 - y0); }
    return 8.2;
  };
  // 三角形→円形の遷移（315m で円）。頂点は現地で南向き（配置の回転 π を込みで、local では -z 側）
  const round = (y: number) => Math.min(1, Math.max(0, (y - 30) / 285)) ** 1.3;
  const N = 24; // 周方向の節点（1 辺に 8）
  const node = (y: number, i: number) => {
    const th = -Math.PI / 2 + (i / N) * Math.PI * 2; // i=0,8,16 が三角形の頂点
    const rel = ((th + Math.PI / 2) % (Math.PI * 2 / 3) + Math.PI * 2 / 3) % (Math.PI * 2 / 3) - Math.PI / 3;
    const rTri = (R(y) / 2) / Math.cos(rel); // 正三角形の極半径（内接半径 = 外接半径/2）
    const r = rTri + (R(y) - rTri) * round(y);
    return new THREE.Vector3(r * Math.cos(th), y, r * Math.sin(th));
  };
  const levels: number[] = []; for (let y = 0; y < 495; y += 15) levels.push(y); levels.push(495);
  for (let k = 0; k + 1 < levels.length; k++) {
    const y0 = levels[k], y1 = levels[k + 1], t = 1 - y0 / 560; // 上ほど細く
    for (let i = 0; i < N; i++) {
      const a = node(y0, i), b = node(y1, i), a2 = node(y0, (i + 1) % N), b2 = node(y1, (i + 1) % N);
      beam(kit, a, b, (i % 8 === 0 ? 2.1 : 0.85) * t + 0.25, white);       // 主柱（頂点は太く）・中柱
      beam(kit, b, b2, 0.55 * t + 0.2, shade);                              // 水平材
      beam(kit, a, b2, 0.5 * t + 0.18, white);                              // 斜材
      if (y0 < 200) beam(kit, a2, b, 0.5 * t + 0.18, shade);                // 下部は X ブレース
    }
  }
  // 心柱（鉄筋コンクリート、375m まで）とエレベーターシャフトの灰色
  kit.add(new THREE.CylinderGeometry(4.2, 4.6, 375, 14).translate(0, 187.5, 0), 0xb6bfc7);
  // 天望デッキ（340〜350m の 3 層）：下すぼまりの逆台形、ガラス帯と白い縁。直径は写真からの推定（最大約 47m）
  kit.add(new THREE.CylinderGeometry(20.5, 16.8, 5, 28).translate(0, 337.5, 0), metal);
  kit.add(new THREE.CylinderGeometry(23.2, 20.5, 11, 28).translate(0, 345.5, 0), glass);
  kit.add(new THREE.CylinderGeometry(23.6, 23.2, 2.2, 28).translate(0, 352, 0), white);
  kit.add(new THREE.CylinderGeometry(18.5, 23.6, 4, 28).translate(0, 355, 0), metal);
  // 天望回廊（445〜451.2m）：ガラス張りのチューブ。直径は写真からの推定（約 29m）
  kit.add(new THREE.CylinderGeometry(14.6, 13.2, 3, 24).translate(0, 443.5, 0), metal);
  kit.add(new THREE.CylinderGeometry(14.6, 14.6, 6.5, 24).translate(0, 448.2, 0), glass);
  kit.add(new THREE.CylinderGeometry(12.6, 14.6, 2.4, 24).translate(0, 452.6, 0), white);
  // ゲイン塔（約 495〜634m、外径約 6m の鉄塔）とアンテナ
  const gN = 8, gLev: number[] = []; for (let y = 495; y < 600; y += 15) gLev.push(y); gLev.push(600);
  const gNode = (y: number, i: number) => {
    const r = 4.6 - (y - 495) / 105 * 2.6, th = (i / gN) * Math.PI * 2;
    return new THREE.Vector3(r * Math.cos(th), y, r * Math.sin(th));
  };
  for (let k = 0; k + 1 < gLev.length; k++) for (let i = 0; i < gN; i++) {
    beam(kit, gNode(gLev[k], i), gNode(gLev[k + 1], i), 0.55, white);
    beam(kit, gNode(gLev[k + 1], i), gNode(gLev[k + 1], (i + 1) % gN), 0.3, shade);
    beam(kit, gNode(gLev[k], i), gNode(gLev[k + 1], (i + 1) % gN), 0.28, white);
  }
  kit.add(new THREE.CylinderGeometry(0.35, 1.5, 34, 8).translate(0, 617, 0), 0xf2f6fa); // アンテナ（頂部は鮮やかな白）
  for (const y of [520, 575, 626]) kit.add(new THREE.SphereGeometry(1.5, 8, 6).translate(0, y, 0), 0xd23b2e); // 航空障害灯
  return kit.mesh(false);
}

/** 雷門（風雷神門）：高さ 11.7m・間口 11.4m、本瓦葺き切妻造りの八脚門。
 *  大提灯は高さ 3.9m・直径 3.3m、表に「雷門」裏に「風雷神門」、上に山号「金龍山」の額。
 *  左右の龕に風神（向かって右・2.18m）と雷神（左・2.09m）、裏側に天龍・金龍（シルエットのみ）。
 *  local +z が南（雷門通り側）。文字は一般的な明朝体で、実物の書体はトレースしない */
function kaminarimon() {
  const g = new THREE.Group(); const kit = new Kit();
  const red = 0xa81f16, redD = 0x7e150e, tile = 0x363b42, plaster = 0xe9e2d2, stone = 0x8d8a82, dark = 0x241a16;
  kit.box(13.2, 0.35, 7.6, 0, 0, 0, stone); // 基壇
  const px = [-4.7, -1.6, 1.6, 4.7];
  for (const x of px) for (const z of [-2.35, 2.35]) {
    kit.add(new THREE.CylinderGeometry(0.5, 0.55, 0.5, 10).translate(x, 0.6, z), stone);   // 礎石
    kit.add(new THREE.CylinderGeometry(0.33, 0.36, 7.3, 12).translate(x, 4.35, z), red);    // 柱
  }
  for (const z of [-2.35, 2.35]) {
    kit.box(10.6, 0.55, 0.5, 0, 5.9, z, red);   // 虹梁
    kit.box(11.0, 0.7, 0.55, 0, 7.55, z, red);  // 頭貫・台輪
    for (const x of px) kit.box(0.9, 0.55, 0.9, x, 8.25, z, redD); // 斗栱
  }
  for (const x of [-4.7, 4.7]) kit.box(0.5, 0.55, 5.2, x, 5.9, 0, red);
  // 左右の間：白壁と龕（正面・裏面に開口、像のシルエット）
  const statue = (x: number, z: number, h: number, color: number, bag: boolean) => {
    kit.box(1.7, 1.0, 1.2, x, 0.35, z, stone);                                            // 台座
    kit.add(new THREE.CylinderGeometry(0.34, 0.52, h * 0.62, 8).translate(x, 1.35 + h * 0.31, z), color); // 胴
    kit.add(new THREE.SphereGeometry(0.27, 10, 8).translate(x, 1.35 + h * 0.62 + 0.3, z), color);          // 頭
    for (const s of [-1, 1]) beam(kit, new THREE.Vector3(x + s * 0.3, 1.35 + h * 0.55, z), new THREE.Vector3(x + s * 0.85, 1.35 + h * 0.78, z + 0.15), 0.17, color); // 腕
    if (bag) kit.add(new THREE.TorusGeometry(0.62, 0.17, 8, 14, Math.PI).translate(x, 1.35 + h * 0.72, z - 0.1), color); // 風神の風袋
    else kit.add(new THREE.TorusGeometry(0.72, 0.09, 8, 18).translate(x, 1.35 + h * 0.62, z - 0.35), color);            // 雷神の太鼓の輪
  };
  for (const s of [-1, 1]) {
    const cx = s * 3.15;
    kit.box(3.1, 7.2, 0.35, cx, 0.35, 0, plaster);                    // 中央の壁
    for (const z of [-2.35, 2.35]) {                                  // 龕の開口まわり（上・左右の壁）
      kit.box(3.1, 1.6, 0.3, cx, 5.95, z, plaster);
      kit.box(0.45, 5.6, 0.3, cx - 1.35, 0.35, z, plaster); kit.box(0.45, 5.6, 0.3, cx + 1.35, 0.35, z, plaster);
      kit.box(2.3, 5.6, 0.15, cx, 0.35, z > 0 ? 0.25 : -0.25, dark);  // 龕の奥
    }
    statue(cx, 1.25, s < 0 ? 2.18 : 2.09, s < 0 ? 0x6e5a4a : 0x5d6e5a, s < 0);   // 正面：向かって右（西）風神・左（東）雷神
    statue(cx, -1.25, s < 0 ? 2.93 : 2.74, 0x7a6a52, false);                      // 裏面：天龍・金龍
  }
  // 切妻屋根：棟は東西（x 方向）、軒先は反り上がる。本瓦の色、妻面は白壁に朱の破風
  const roofY = (t: number) => 11.7 - 3.1 * t ** 1.25; // t: 棟 0 → 軒 1（凹曲線）
  const quad = (a: number[], b: number[], c: number[], e: number[], color: number) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...e], 3));
    geo.computeVertexNormals(); kit.add(geo, color);
  };
  for (const sz of [-1, 1]) {
    const seg = 5;
    for (let k = 0; k < seg; k++) {
      const t0 = k / seg, t1 = (k + 1) / seg, z0 = sz * 4.9 * t0, z1 = sz * 4.9 * t1;
      const lift = (x: number, t: number) => 0.85 * t ** 3 * (Math.abs(x) / 7.8) ** 3; // 軒の反り（隅が上がる）
      for (const [xa, xb] of [[-7.8, 0], [0, 7.8]] as [number, number][]) {
        quad([xa, roofY(t0) + lift(xa, t0), z0], [xb, roofY(t0) + lift(xb, t0), z0],
             [xb, roofY(t1) + lift(xb, t1), z1], [xa, roofY(t1) + lift(xa, t1), z1], tile);
      }
    }
    quad([-7.8, roofY(1) + 0.85, sz * 4.9], [7.8, roofY(1) + 0.85, sz * 4.9], [7.8, 8.35, sz * 4.55], [-7.8, 8.35, sz * 4.55], redD); // 軒裏
  }
  kit.box(11.6, 0.55, 1.1, 0, 11.55, 0, tile); // 棟瓦
  for (const s of [-1, 1]) { // 妻面（白壁の三角）と破風
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([s * 5.6, 8.4, -4.2, s * 5.6, 8.4, 4.2, s * 5.6, 11.55, 0], 3));
    tri.computeVertexNormals(); kit.add(tri, plaster);
    beam(kit, new THREE.Vector3(s * 7.75, 9.45, -4.9), new THREE.Vector3(s * 7.75, 11.95, 0), 0.34, redD);
    beam(kit, new THREE.Vector3(s * 7.75, 11.95, 0), new THREE.Vector3(s * 7.75, 9.45, 4.9), 0.34, redD);
  }
  g.add(kit.mesh());
  // 山号額「金龍山」（提灯の上、正面）
  const pcv = document.createElement('canvas'); pcv.width = 512; pcv.height = 160; const pc = pcv.getContext('2d')!;
  pc.fillStyle = '#1c1a17'; pc.fillRect(0, 0, 512, 160); pc.strokeStyle = '#c9a44a'; pc.lineWidth = 8; pc.strokeRect(10, 10, 492, 140);
  pc.fillStyle = '#e8c96a'; pc.font = 'bold 96px "Hiragino Mincho ProN", "Yu Mincho", serif'; pc.textAlign = 'center'; pc.textBaseline = 'middle';
  pc.fillText('金龍山', 256, 86);
  const ptex = new THREE.CanvasTexture(pcv); ptex.colorSpace = THREE.SRGBColorSpace;
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.82, 0.14), new THREE.MeshLambertMaterial({ map: ptex }));
  plaque.position.set(0, 7.0, 2.72); g.add(plaque);
  // 大提灯（高さ 3.9m・直径 3.3m）：表「雷門」裏「風雷神門」、骨の縦縞、上下の金具
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const c = cv.getContext('2d')!;
  c.fillStyle = '#b81f16'; c.fillRect(0, 0, 1024, 512);
  c.fillStyle = 'rgba(0,0,0,0.16)'; for (let x = 0; x < 1024; x += 32) c.fillRect(x, 0, 3, 512);
  c.fillStyle = '#14100e'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = 'bold 210px "Hiragino Mincho ProN", "Yu Mincho", serif';
  c.fillText('雷', 512, 128); c.fillText('門', 512, 356);
  c.font = 'bold 104px "Hiragino Mincho ProN", "Yu Mincho", serif';
  for (const cx of [0, 1024]) ['風', '雷', '神', '門'].forEach((ch, k) => c.fillText(ch, cx, 74 + k * 122));
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const prof: THREE.Vector2[] = [];
  for (let k = 0; k <= 12; k++) { const t = k / 12; prof.push(new THREE.Vector2(1.65 * Math.sin(Math.PI * (0.14 + 0.72 * t)) ** 0.8, -1.95 + 3.9 * t)); }
  const lan = new THREE.Mesh(new THREE.LatheGeometry(prof, 36, -Math.PI), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
  lan.position.set(0, 5.05, 0); lan.castShadow = true; g.add(lan);
  const iron = new THREE.MeshLambertMaterial({ color: 0x1b1b1b }), gold = new THREE.MeshLambertMaterial({ color: 0xb08a3e });
  for (const [y, r] of [[3.02, 1.02], [7.08, 1.02]] as [number, number][]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.34, 24), iron); cap.position.set(0, y, 0); g.add(cap);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.06, 8, 24).rotateX(Math.PI / 2), gold); ring.position.set(0, y + (y < 5 ? -0.2 : 0.2), 0); g.add(ring);
  }
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), iron); rod.position.set(0, 7.6, 0); g.add(rod);
  return g;
}

/** アサヒグループ本社ビル（高さ 100m、琥珀色のガラス＝ビールジョッキ、上部 2 階は白い泡）と
 *  ホール棟（黒い逆台形の聖火台）＋金の炎オブジェ（長さ約 44m）。ロゴ・文字は描かない。
 *  位置・平面寸法は写真と地図からの推定（地図データにこの 2 棟が無い） */
function asahi() {
  const g = new THREE.Group(); const kit = new Kit();
  // 本社ビル：琥珀ガラス（縦の目地入りテクスチャ）
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; const c = cv.getContext('2d')!;
  const grad = c.createLinearGradient(0, 0, 0, 512); grad.addColorStop(0, '#d9a83c'); grad.addColorStop(1, '#a87a24');
  c.fillStyle = grad; c.fillRect(0, 0, 256, 512);
  c.fillStyle = 'rgba(60,40,10,0.45)'; for (let x = 0; x <= 256; x += 21) c.fillRect(x, 0, 2, 512);
  c.fillStyle = 'rgba(255,230,160,0.35)'; for (let y = 0; y <= 512; y += 26) c.fillRect(0, y, 256, 2);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const tower = new THREE.Mesh(new THREE.BoxGeometry(42, 91, 42), new THREE.MeshLambertMaterial({ map: tex }));
  tower.position.set(0, 45.5, 0); tower.castShadow = true; g.add(tower);
  kit.box(43, 9, 43, 0, 91, 0, 0xf0ece2); // 泡（21・22 階の白い外装）
  for (let i = 0; i < 26; i++) { // 泡のもこもこ
    const a = i / 26 * Math.PI * 2, r = 19 + (i % 3) * 1.6;
    kit.add(new THREE.SphereGeometry(3.4 + (i % 4) * 0.8, 10, 8).translate(Math.cos(a) * r, 100.5, Math.sin(a) * r), 0xf5f1e8);
  }
  kit.add(new THREE.CylinderGeometry(15, 19, 4, 20).translate(0, 101, 0), 0xe9e4d8);
  // ホール棟：黒御影石の逆台形（聖火台）。本社の東隣に置くので、ここでは local +x に 78m
  const hall = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.78, 38, 4).rotateY(Math.PI / 4), new THREE.MeshLambertMaterial({ color: 0x232326 }));
  hall.scale.set(34, 1, 30); hall.position.set(78, 19, 6); hall.castShadow = true; g.add(hall);
  kit.box(50, 2.5, 44, 78, 38, 6, 0x2e2e33);
  // 金の炎（長さ約 44m）：横向きの涙滴、先端は東（+x）へ少し持ち上がる
  const prof: THREE.Vector2[] = [];
  for (let k = 0; k <= 16; k++) { const t = k / 16; prof.push(new THREE.Vector2(Math.max(0.01, 6.2 * Math.sin(Math.PI * t ** 0.72) * (1 - t * 0.35)), -22 + 44 * t)); }
  const flame = new THREE.Mesh(new THREE.LatheGeometry(prof, 20), new THREE.MeshLambertMaterial({ color: 0xd8a820 }));
  flame.rotation.z = -Math.PI / 2 + 0.10; flame.scale.set(1, 1, 0.82); flame.position.set(80, 47, 6); flame.castShadow = true; g.add(flame);
  g.add(kit.mesh());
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

/** 都庁 第一本庁舎の格子窓ファサード：石材の格子（縦の柱型と階の帯）に暗い小窓が並ぶ。
 *  1 タイル＝横 4 スパン（13.6m）×縦 4 階（14.4m）。実物の回路基板のような格子模様を簡略化した推定 */
function tochouTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#b7babc'; c.fillRect(0, 0, 256, 256);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 900; i++) { // 石の粒
    c.fillStyle = `rgba(${120 + rnd() * 60},${122 + rnd() * 60},${125 + rnd() * 60},0.25)`;
    c.fillRect(rnd() * 256, rnd() * 256, 2, 2);
  }
  for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
    const X = fx * 64, Y = fy * 64;
    // 階の帯（スラブの影）と縦の柱型
    c.fillStyle = 'rgba(70,74,80,0.55)'; c.fillRect(X, Y + 58, 64, 6);
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(X, Y + 56, 64, 2);
    c.fillStyle = 'rgba(90,95,102,0.8)'; c.fillRect(X, Y, 5, 64);
    c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(X + 5, Y, 2, 64);
    // 窓：暗いガラスに石の枠、内側に格子の桟
    const g = c.createLinearGradient(X, Y, X, Y + 64);
    g.addColorStop(0, `hsl(212,18%,${26 + rnd() * 10}%)`); g.addColorStop(1, `hsl(212,16%,${17 + rnd() * 8}%)`);
    c.fillStyle = g; c.fillRect(X + 14, Y + 10, 38, 42);
    c.strokeStyle = 'rgba(60,64,70,0.9)'; c.lineWidth = 3; c.strokeRect(X + 14, Y + 10, 38, 42);
    c.fillStyle = 'rgba(150,156,164,0.85)';
    c.fillRect(X + 31, Y + 10, 3, 42); c.fillRect(X + 14, Y + 29, 38, 3); // 十字の桟
    if (rnd() < 0.3) { c.fillStyle = 'rgba(210,225,240,0.35)'; c.fillRect(X + 17, Y + 13, 12, 16); } // 反射
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** 都庁 第一本庁舎：下部は 1 つの棟、その上は中央に切れ込みのある 2 本の塔（約 243m）。
 *  格子窓のテクスチャを面の寸法に合わせて繰り返し、塔の頂部は段状に細くする */
function tochou(len: number, wid: number) {
  const g = new THREE.Group();
  const L = Math.min(110, len), W = Math.min(70, wid);
  const tex = tochouTexture();
  const stone = new THREE.MeshLambertMaterial({ color: 0xa9adb2 });
  const stoneD = new THREE.MeshLambertMaterial({ color: 0x8d9298 });
  // 寸法に合わせて窓の大きさが実物らしくなるよう、面ごとに繰り返し数を変える
  const facade = (w: number, h: number) => {
    const t = tex.clone(); t.needsUpdate = true;
    t.repeat.set(Math.max(1, Math.round(w / 13.6)), Math.max(1, Math.round(h / 14.4)));
    return new THREE.MeshLambertMaterial({ map: t });
  };
  const block = (w: number, h: number, dep: number, x: number, y: number, z: number) => {
    const side = facade(dep, h), front = facade(w, h);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, dep), [side, side, stone, stone, front, front]);
    mesh.position.set(x, y + h / 2, z); mesh.castShadow = true; mesh.receiveShadow = true;
    g.add(mesh); return mesh;
  };
  block(L, 158, W, 0, 0, 0); // 下部（1 つの棟）
  // 下部の頂部の帯（塔への切り替え）
  const band = new THREE.Mesh(new THREE.BoxGeometry(L + 1.2, 3, W + 1.2), stoneD);
  band.position.set(0, 159.5, 0); g.add(band);
  for (const s of [-1, 1]) {
    const x = s * L * 0.275, tw = L * 0.37;
    block(tw, 58, W * 0.82, x, 161, 0);          // 塔（中央に切れ込みが残る）
    block(tw * 0.82, 15, W * 0.66, x, 219, 0);   // 段状に細くなる頂部
    block(tw * 0.58, 9, W * 0.48, x, 234, 0);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(tw * 0.62, 1.6, W * 0.52), stoneD);
    cap.position.set(x, 243.8, 0); g.add(cap);
    // 塔の外側の角の柱型（縦の強調）
    for (const zz of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 58, 1.6), stone);
      fin.position.set(x + s * tw / 2, 161 + 29, zz * W * 0.41); g.add(fin);
    }
  }
  // 中央の切れ込みの奥：暗いガラスの壁（塔より奥まらせる）
  const notch = new THREE.Mesh(new THREE.BoxGeometry(L * 0.16, 52, W * 0.5),
    new THREE.MeshLambertMaterial({ color: 0x39424c }));
  notch.position.set(0, 161 + 26, 0); g.add(notch);
  // 低層部：正面の柱列と庇（入口まわり）
  for (let x = -L / 2 + 4; x < L / 2 - 2; x += 6.8) for (const zz of [-1, 1]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, 14, 1.1), stone);
    col.position.set(x, 7, zz * (W / 2 + 1.2)); g.add(col);
  }
  for (const zz of [-1, 1]) {
    const eave = new THREE.Mesh(new THREE.BoxGeometry(L * 0.9, 1.2, 3.4), stoneD);
    eave.position.set(0, 14.6, zz * (W / 2 + 1.4)); g.add(eave);
  }
  return g;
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

/** 秋葉原：中央通りのビルの壁に、色とりどりの縦長の看板（業種の字だけ。店名・ロゴは描かない）。
 *  看板は map.buildings の輪郭からコースに面した壁面を探し、壁から 0.35m 手前に壁と平行に貼る。
 *  壁が見つからない場所には置かない（以前はコース両側 17.5m 前後に浮かせていた） */
function akihabara(d: Deps) {
  const { course, scene, map } = d; const P = [0, 0, 0, 0]; const u = map.unit;
  const words = ['ゲーム', 'PC', '電気', 'カメラ', 'ホビー', 'カード', 'アニメ', 'パーツ', '中古', 'オーディオ', 'フィギュア', '免税'];
  const cols = ['#e53935', '#fdd835', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#00acc1', '#f4511e'];
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const c = cv.getContext('2d')!;
  words.forEach((w, i) => {
    const x0 = (i % 8) * 128, y0 = Math.floor(i / 8) * 256; c.fillStyle = cols[i % cols.length]; c.fillRect(x0, y0, 128, 256);
    c.fillStyle = i % cols.length === 1 ? '#111' : '#fff'; c.font = 'bold 40px sans-serif'; c.textAlign = 'center';
    [...w].forEach((ch, k) => c.fillText(ch, x0 + 64, y0 + 50 + k * 42 * Math.min(1, 5 / w.length)));
  });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  // 万世橋の先（須田町）から上野広小路の手前まで：コースの 9.5〜10.5km
  const s = course.L / 42195;
  const d0 = 9500 * s, d1 = 10450 * s;
  // コースのサンプル（7m ごと）と格子（建物の事前選別用）
  const samples: { d: number; x: number; y: number; tx: number; ty: number }[] = [];
  const cell = 60, grid = new Map<string, number[]>();
  for (let dd = d0; dd <= d1; dd += 7) {
    course.at(dd, P);
    const idx = samples.length;
    samples.push({ d: dd, x: P[0], y: P[1], tx: P[2], ty: P[3] });
    const k = Math.floor(P[0] / cell) + ',' + Math.floor(P[1] / cell);
    const l = grid.get(k); if (l) l.push(idx); else grid.set(k, [idx]);
  }
  const nearestSample = (x: number, y: number) => {
    let best: (typeof samples)[number] | null = null, bq = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      for (const idx of grid.get((Math.floor(x / cell) + i) + ',' + (Math.floor(y / cell) + j)) ?? []) {
        const q = (samples[idx].x - x) ** 2 + (samples[idx].y - y) ** 2;
        if (q < bq) { bq = q; best = samples[idx]; }
      }
    return best;
  };
  // 候補：コースに面した壁面の上に等間隔に置ける位置
  type Cand = { d: number; side: number; x: number; y: number; nx: number; ny: number; h: number; wallDist: number };
  const cands: Cand[] = [];
  const OFFSET = 0.35; // 壁面から看板面までの距離（m）
  for (const [ring, bh] of map.buildings) {
    if (bh < 15) continue; // 高さ 9m の看板が収まる建物だけ
    // 建物の重心がコース区間の近くにあるかで事前選別
    let cx = 0, cy = 0; const n = ring.length / 2;
    for (let i = 0; i < ring.length; i += 2) { cx += ring[i] * u; cy += ring[i + 1] * u; }
    cx /= n; cy /= n;
    if (!nearestSample(cx, cy)) continue;
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length;
      const ax = ring[i] * u, ay = ring[i + 1] * u, bx = ring[j] * u, by = ring[j + 1] * u;
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 7) continue;
      const dx = (bx - ax) / len, dy = (by - ay) / len;
      // 壁の法線（コース側を向く方）
      let nx = -dy, ny = dx;
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      const smp = nearestSample(mx, my);
      if (!smp) continue;
      if (nx * (smp.x - mx) + ny * (smp.y - my) < 0) { nx = -nx; ny = -ny; }
      // コースに面しているか：法線がコースの向きとほぼ直交し、壁がコースとほぼ平行
      if (Math.abs(nx * smp.tx + ny * smp.ty) > 0.45) continue;
      // コース中心線からの横距離（壁面の位置）と左右
      const side = -smp.ty * (mx - smp.x) + smp.tx * (my - smp.y);
      if (Math.abs(side) < 11 || Math.abs(side) > 34) continue;
      // 壁に沿って候補位置を置く（壁の端から 2.2m 以上離す）
      for (let t = 2.2; t <= len - 2.2; t += 6.5) {
        const wx = ax + dx * t, wy = ay + dy * t;
        const sp = nearestSample(wx, wy);
        if (!sp) continue;
        const sd = -sp.ty * (wx - sp.x) + sp.tx * (wy - sp.y);
        if (Math.abs(sd) < 11 || Math.abs(sd) > 34 || Math.sign(sd) !== Math.sign(side)) continue;
        cands.push({ d: sp.d, side: Math.sign(sd), x: wx + nx * OFFSET, y: wy + ny * OFFSET, nx, ny, h: bh, wallDist: OFFSET });
      }
    }
  }
  // コース距離順に、同じ側では 11m 以上あけて選ぶ（ランダムに間引いて密度を実物らしく）
  cands.sort((a, b) => a.d - b.d);
  let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const lastD: Record<number, number> = { 1: -Infinity, [-1]: -Infinity };
  const parts: THREE.BufferGeometry[] = [];
  const arms = new Kit();
  let wallDistSum = 0;
  for (const cand of cands) {
    if (cand.d - lastD[cand.side] < 11) continue;
    if (rnd() < 0.22) { lastD[cand.side] = cand.d - 5; continue; }
    lastD[cand.side] = cand.d;
    const i = Math.floor(rnd() * words.length), u0 = (i % 8) / 8, v1 = 1 - Math.floor(i / 8) / 2;
    const g = new THREE.PlaneGeometry(2.2, 9); const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) ? u0 + 1 / 8 : u0, uv.getY(k) ? v1 : v1 - 0.5);
    const cy = Math.min(10 + rnd() * 9, cand.h - 4.8);
    g.rotateY(Math.atan2(cand.nx, -cand.ny)); // 看板面を壁と平行に、法線をコース側へ
    g.translate(cand.x, cy, -cand.y);
    parts.push(g);
    wallDistSum += cand.wallDist;
    // 壁への取り付け腕（上下 2 本）
    for (const dy of [-3.6, 3.6])
      beam(arms, new THREE.Vector3(cand.x - cand.nx * OFFSET, cy + dy, -(cand.y - cand.ny * OFFSET)),
        new THREE.Vector3(cand.x, cy + dy, -cand.y), 0.09, 0x555a60);
  }
  if (parts.length) {
    scene.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })));
    scene.add(arms.mesh(false));
  }
  return { signs: parts.length, candidates: cands.length, wallOffsetM: parts.length ? Math.round(wallDistSum / parts.length * 100) / 100 : 0 };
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
  // イチョウ並木：葉の無い枝分かれ（半透明の円錐は廃止）。行幸通りのイチョウは大きく育っているので背を高く
  const pts: [number, number][] = [];
  for (let f = -30; f <= len; f += 8) for (const sd of [-21, -12, 12, 21]) { const [x, y] = xy(f, sd); if (!nearCourse(x, y, 6)) pts.push([x, y]); }
  const iT = new THREE.InstancedMesh(branchGeo(true, 24680), new THREE.MeshLambertMaterial({ color: 0xffffff }), pts.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), tc = new THREE.Color();
  pts.forEach(([x, y], i) => {
    const r = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
    q.setFromAxisAngle(up, i * 2.4);
    const s = 1.25 + r * 0.35;
    m.compose(new THREE.Vector3(x, G.terrain(x, y), -y), q, new THREE.Vector3(s, s * 1.25, s));
    iT.setMatrixAt(i, m);
    iT.setColorAt(i, tc.setHSL(0.07, 0.26, 0.2 + r * 0.08));
  });
  iT.castShadow = true; iT.computeBoundingSphere(); scene.add(iT);
  return pts.length;
}

const FOUND: Found[] = [];
/** 作った建物と重なる地図の建物を除く（world を作る前に呼ぶ）：東京ドームの中、東京駅 丸の内駅舎、都庁 第一本庁舎。
 *  あわせて、コースの中心線が中を通る建物も除く：人工地盤・地下道の上部構造物などの粗いポリゴンが
 *  道を横切って箱として描かれ、スタートゲート（高さ 7.8m）が高さ 25.8m の箱の中に埋まって見えなくなっていた。
 *  実測ではフルコースで 4 棟（スタート、スタート+120m、12.2km、38.2km）だけが該当し、いずれも道幅いっぱいに横切る構造物 */
export function dropTokyo(map: MapData) {
  const u = map.unit; const drop = new Set<number>();
  { // コース中心線（2m ごと）が中に入る建物
    const cell = 100, grid = new Map<string, number[]>();
    map.buildings.forEach(([r], i) => {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let k = 0; k < r.length; k += 2) { x0 = Math.min(x0, r[k] * u); x1 = Math.max(x1, r[k] * u); y0 = Math.min(y0, r[k + 1] * u); y1 = Math.max(y1, r[k + 1] * u); }
      for (let gx = Math.floor(x0 / cell); gx <= Math.floor(x1 / cell); gx++) for (let gy = Math.floor(y0 / cell); gy <= Math.floor(y1 / cell); gy++) {
        const key = gx + ',' + gy; const l = grid.get(key); if (l) l.push(i); else grid.set(key, [i]);
      }
    });
    const inRing = (r: number[], x: number, y: number) => {
      let inside = false;
      for (let a = 0, b = r.length - 2; a < r.length; b = a, a += 2) {
        const ya = r[a + 1] * u, yb = r[b + 1] * u, xa = r[a] * u, xb = r[b] * u;
        if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) inside = !inside;
      }
      return inside;
    };
    for (const flat of [map.course, map.course10]) {
      const n = flat.length / 2;
      for (let i = 0; i < n - 1; i++) {
        const ax = flat[i * 2] * u, ay = flat[i * 2 + 1] * u, bx = flat[i * 2 + 2] * u, by = flat[i * 2 + 3] * u;
        const L = Math.hypot(bx - ax, by - ay), steps = Math.max(1, Math.ceil(L / 2));
        for (let s = 0; s <= steps; s++) {
          const x = ax + (bx - ax) * s / steps, y = ay + (by - ay) * s / steps;
          for (const bi of grid.get(Math.floor(x / cell) + ',' + Math.floor(y / cell)) ?? []) {
            if (!drop.has(bi) && inRing(map.buildings[bi][0], x, y)) drop.add(bi);
          }
        }
      }
    }
  }
  for (const [lat, lon, make] of [[35.68120, 139.76630, tokyoStation], [35.68960, 139.69170, tochou]] as [number, number, Found['make']][]) {
    const [x, y] = ll(lat, lon); const b = findBuilding(map, x, y); if (!b) continue;
    drop.add(b.i); FOUND.push({ ...b, make });
  }
  const [dx, dy] = ll(35.70563, 139.75186);
  const [ax, ay] = ll(35.71065, 139.80045); // アサヒ本社・ホール棟（自前モデルと重なる地図の建物を除く）
  map.buildings = map.buildings.filter(([r], i) => {
    if (drop.has(i)) return false;
    let sx = 0, sy = 0; for (let k = 0; k < r.length; k += 2) { sx += r[k]; sy += r[k + 1]; } const n = r.length / 2;
    const cx = sx / n * u, cy = sy / n * u;
    return Math.hypot(cx - dx, cy - dy) > 100 && Math.hypot(cx - ax, cy - ay) > 95;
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
  // 段階構築：内訳ごと後回しにする（都庁などスタート近傍のランドマークは位置の近さで先に作られる）
  const defer: DeferFn = d.defer ?? ((_at, fn) => fn());
  defer(null, () => expressways(d, nearCourse));
  defer(null, () => console.log('[tokyo] jr', JSON.stringify(jrElevated(d, courseDistFn(course)))));
  defer(ll(35.68410, 139.77420), () => console.log('[tokyo] bridges', JSON.stringify(specialBridges(d))));
  defer(null, () => console.log('[tokyo] streetTrees', streetTrees(d, nearCourse)));
  const place = (o: THREE.Object3D, x: number, y: number, fx: number, fy: number, h = G.terrain(x, y)) => { o.position.set(x, h, -y); o.rotation.y = Math.atan2(fx, -fy); scene.add(o); };
  // 道の方を向ける：一番近いコースの点の方
  const faceCourse = (x: number, y: number): [number, number] => {
    let best = Infinity, bx = 0, by = 1;
    for (let dd = 0; dd < course.L; dd += 20) { course.at(dd, P); const q = (P[0] - x) ** 2 + (P[1] - y) ** 2; if (q < best) { best = q; bx = P[0] - x; by = P[1] - y; } }
    const l = Math.hypot(bx, by) || 1; return [bx / l, by / l];
  };
  { const [x, y] = ll(35.65858, 139.74543); defer([x, y], () => place(tokyoTower(), x, y, 0, 1)); }
  { const [x, y] = ll(35.71006, 139.81070); defer([x, y], () => place(skytree(), x, y, 0, 1)); }
  { const [x, y] = ll(35.71108, 139.79630); defer([x, y], () => place(kaminarimon(), x, y, 0, -1)); }            // 南（雷門通り）を向く
  { const [x, y] = ll(35.71065, 139.80045); defer([x, y], () => place(asahi(), x, y, 0, -1)); }                 // 隅田川対岸の金色ビルと金の炎（回転なし：local +x = 東。位置は推定）
  { const [x, y] = ll(35.65745, 139.74860); defer([x, y], () => { const [fx, fy] = faceCourse(x, y); place(sangedatsumon(), x, y, fx, fy); }); }
  { const [x, y] = ll(35.70563, 139.75186); defer([x, y], () => place(dome(), x, y, 0, 1)); }
  // 東京駅・都庁：地図の建物の形の向きと大きさで作る（もとの箱は dropTokyo で除いてある）
  for (const b of FOUND) {
    defer([b.cx, b.cy], () => {
      const o = b.make(b.len, b.wid); o.position.set(b.cx, G.terrain(b.cx, b.cy), -b.cy); o.rotation.y = Math.atan2(b.ay, b.ax); scene.add(o);
    });
  }
  defer(ll(35.68410, 139.77420), () => { // 日本橋：橋の中ほどの両側に街灯
    const [x, y] = ll(35.68410, 139.77420); let best = { d: 0, q: Infinity };
    for (let dd = 0; dd < course.L; dd += 2) { course.at(dd, P); const q = (P[0] - x) ** 2 + (P[1] - y) ** 2; if (q < best.q) best = { d: dd, q }; }
    for (const a of [-12, 12]) for (const side of [-12.5, 12.5]) { course.at(best.d + a, P); const lx = P[0] - P[3] * side, ly = P[1] + P[2] * side; place(nihonbashiLamp(), lx, ly, P[2], P[3], G.stand(lx, ly)); }
  });
  { // 富岡八幡宮：永代通りの南、折り返しの所の大鳥居（道の方を向く）
    const [x, y] = ll(35.67155, 139.79960); defer([x, y], () => { const [fx, fy] = faceCourse(x, y); place(torii(), x, y, fx, fy); });
  }
  defer(null, () => console.log('[tokyo] akibaSigns', akihabara(d)));
  defer(ll(35.68120, 139.76630), () => console.log('[tokyo] ginkgo', gyokoDori(d, nearCourse)));
}
