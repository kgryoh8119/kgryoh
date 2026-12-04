// 静止した街：陸・海と川・道路・線路・建物・松林・遠くの富士山。
import * as THREE from 'three';

export interface MapData {
  origin: [number, number]; unit: number; source: string;
  course: number[]; L: number; turns: number[]; course10: number[]; L10: number; turns10: number[];
  wp: Record<string, [number, number]>;
  buildings: [number[], number][]; roads: [number[], number, number][]; rails: number[][];
  water: number[][][]; trees: number[]; bp: string; coast: number[][];
  labels: [string, number, number, number][];
}

const U = 0.5;
function pts(f: number[]): THREE.Vector2[] { const o: THREE.Vector2[] = []; for (let i = 0; i < f.length; i += 2) o.push(new THREE.Vector2(f[i] * U, f[i + 1] * U)); return o; }

/** 線を幅 w の帯にした三角形（高さ y）。positions に足す */
function ribbon(p: THREE.Vector2[], w: number, y: number, pos: number[], col: number[], c: THREE.Color) {
  const h = w / 2;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
    if (l < 1e-3) continue;
    const nx = -dy / l * h, ny = dx / l * h;
    // 継ぎ目が切れないよう少し延ばす
    const ex = dx / l * h * 0.6, ey = dy / l * h * 0.6;
    const ax = a.x - ex, ay = a.y - ey, bx = b.x + ex, by = b.y + ey;
    const q = [ax + nx, ay + ny, ax - nx, ay - ny, bx - nx, by - ny, bx + nx, by + ny];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k * 2], y, -q[k * 2 + 1]); col.push(c.r, c.g, c.b); }
  }
}

function meshFrom(pos: number[], col: number[], mat: THREE.Material): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}

export function buildWorld(scene: THREE.Scene, map: MapData) {
  const flatMat = new THREE.MeshLambertMaterial({ vertexColors: true });

  // 陸（広い板）
  const land = new THREE.Mesh(new THREE.PlaneGeometry(90000, 60000), new THREE.MeshLambertMaterial({ color: 0xc9cfae }));
  land.rotation.x = -Math.PI / 2; land.position.set(-5000, -0.02, -8000); land.receiveShadow = true;
  scene.add(land);

  // 海・川（穴＝島つき）
  const seaPos: number[] = [];
  for (const rings of map.water) {
    const outer = pts(rings[0]); const holes = rings.slice(1).map(pts);
    const tris = THREE.ShapeUtils.triangulateShape(outer, holes);
    const all = outer.concat(...holes);
    for (const t of tris) for (const k of t) seaPos.push(all[k].x, 0.05, -all[k].y);
  }
  const seaGeo = new THREE.BufferGeometry();
  seaGeo.setAttribute('position', new THREE.Float32BufferAttribute(seaPos, 3));
  seaGeo.computeVertexNormals();
  const seaMat = new THREE.MeshPhongMaterial({ color: 0x3f8fc4, specular: 0x9fd4ff, shininess: 60, side: THREE.DoubleSide });
  const sea = new THREE.Mesh(seaGeo, seaMat); sea.receiveShadow = true;
  scene.add(sea);

  // 砂浜：海岸線に沿った帯
  const sandPos: number[] = [], sandCol: number[] = [];
  const sand = new THREE.Color(0xe8dcb5);
  for (const c of map.coast) ribbon(pts(c), 26, 0.03, sandPos, sandCol, sand);
  scene.add(meshFrom(sandPos, sandCol, flatMat));

  // 道路（国道・高速は濃く）
  const rPos: number[] = [], rCol: number[] = [];
  const cMain = new THREE.Color(0x6d7075), cSub = new THREE.Color(0x9a9c9e);
  const sorted = map.roads.slice().sort((a, b) => a[1] - b[1]);
  for (const [f, w, m] of sorted) ribbon(pts(f), w, 0.08 + (m ? 0.04 : 0) + w * 0.002, rPos, rCol, m ? cMain : cSub);
  scene.add(meshFrom(rPos, rCol, flatMat));

  // 線路
  const tPos: number[] = [], tCol: number[] = [];
  const cRail = new THREE.Color(0x7b6a5a);
  for (const f of map.rails) ribbon(pts(f), 3.2, 0.14, tPos, tCol, cRail);
  scene.add(meshFrom(tPos, tCol, flatMat));

  // 建物：1km ごとの塊に分けて（見えない塊は描かない）
  const chunks = new Map<number, { pos: number[]; col: number[] }>();
  const tmp = new THREE.Color();
  for (const [f, h] of map.buildings) {
    const ring = pts(f);
    if (ring.length < 3) continue;
    if (THREE.ShapeUtils.isClockWise(ring)) ring.reverse();
    let cx = 0, cy = 0; for (const p of ring) { cx += p.x; cy += p.y; } cx /= ring.length; cy /= ring.length;
    const key = Math.floor(cx / 1000) * 1000 + Math.floor(cy / 1000);
    let ch = chunks.get(key); if (!ch) { ch = { pos: [], col: [] }; chunks.set(key, ch); }
    const hash = Math.abs(Math.sin(cx * 12.9898 + cy * 78.233) * 43758.5453) % 1;
    // 色：白・クリーム・灰・薄い茶（高い建物ほど白っぽく）
    const palette = [0xf1ede4, 0xe9e1cf, 0xd8d5cf, 0xcfc4b0, 0xe4e6e8, 0xd9cbb8];
    tmp.setHex(palette[Math.floor(hash * palette.length)]);
    const wall = tmp.clone(), roof = tmp.clone().multiplyScalar(h > 12 ? 0.9 : 0.78);
    if (h <= 10 && hash > 0.55) roof.setHex(hash > 0.8 ? 0x7d6a62 : 0x5f6d7a); // 家の屋根の色
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const s = 0.82 + 0.18 * Math.abs((b.x - a.x) / (Math.hypot(b.x - a.x, b.y - a.y) || 1)); // 面の向きで少し陰影
      const q = [[a.x, 0, a.y], [b.x, 0, b.y], [b.x, h, b.y], [a.x, h, a.y]];
      for (const k of [0, 1, 2, 0, 2, 3]) { ch.pos.push(q[k][0], q[k][1], -q[k][2]); ch.col.push(wall.r * s, wall.g * s, wall.b * s); }
    }
    const tris = THREE.ShapeUtils.triangulateShape(ring, []);
    for (const t of tris) for (const k of [t[0], t[2], t[1]]) { ch.pos.push(ring[k].x, h, -ring[k].y); ch.col.push(roof.r, roof.g, roof.b); }
  }
  const bMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  for (const ch of chunks.values()) {
    const m = meshFrom(ch.pos, ch.col, bMat);
    m.castShadow = true;
    scene.add(m);
  }

  // 松林
  const nT = map.trees.length / 2;
  const tree = new THREE.ConeGeometry(2.6, 7, 6); tree.translate(0, 6.5, 0);
  const trunk = new THREE.CylinderGeometry(0.3, 0.4, 3.2, 5); trunk.translate(0, 1.6, 0);
  const treeMesh = new THREE.InstancedMesh(tree, new THREE.MeshLambertMaterial({ color: 0x3e6b3a }), nT);
  const trunkMesh = new THREE.InstancedMesh(trunk, new THREE.MeshLambertMaterial({ color: 0x6b4f3a }), nT);
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  for (let i = 0; i < nT; i++) {
    const x = map.trees[i * 2] * U, y = map.trees[i * 2 + 1] * U;
    const s = 0.75 + (Math.abs(Math.sin(x * 3.1 + y)) % 0.6);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), x);
    sc.set(s, s * (0.9 + 0.3 * (Math.abs(Math.cos(y)) % 1)), s);
    mm.compose(new THREE.Vector3(x, 0, -y), q, sc);
    treeMesh.setMatrixAt(i, mm); trunkMesh.setMatrixAt(i, mm);
  }
  treeMesh.castShadow = true;
  scene.add(treeMesh, trunkMesh);

  // 富士山（実際の方角と距離：大磯から西北西に約 60km）
  const fx = (138.7274 - map.origin[1]) * 111320 * Math.cos(map.origin[0] * Math.PI / 180);
  const fy = (35.3606 - map.origin[0]) * 111320;
  const fuji = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ConeGeometry(16000, 3776, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0x7c8db0, fog: false }));
  body.position.y = 3776 / 2;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(5400, 1280, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0xf4f7fb, fog: false }));
  cap.position.y = 3776 - 640 + 2;
  fuji.add(body, cap); fuji.position.set(fx, -40, -fy);
  scene.add(fuji);
}

/** 文字の板（看板・札） */
export function textSprite(text: string, opts: { bg?: string; fg?: string; size?: number; scale?: number } = {}): THREE.Sprite {
  const size = opts.size ?? 44;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  ctx.font = `bold ${size}px "Noto Sans JP", "Hiragino Sans", sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + size;
  c.width = w; c.height = Math.ceil(size * 1.6);
  ctx.font = `bold ${size}px "Noto Sans JP", "Hiragino Sans", sans-serif`;
  ctx.fillStyle = opts.bg ?? 'rgba(20,30,50,0.85)';
  ctx.beginPath(); ctx.roundRect(0, 0, c.width, c.height, size * 0.35); ctx.fill();
  ctx.fillStyle = opts.fg ?? '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.fillText(text, c.width / 2, c.height / 2 + 1);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, sizeAttenuation: true }));
  const s = opts.scale ?? 1;
  sp.scale.set(c.width / c.height * 6 * s, 6 * s, 1);
  return sp;
}
