import * as THREE from 'three';
import type { Ground, MapData } from './world';

/**
 * 地面に貼る航空写真（国土地理院 シームレス空中写真）。tools/build_ortho.py が作った 400m 四方の画像を、地形に沿わせて貼る。
 * コースから 190〜225m で透明にして、もとの地面へなじませる。
 */
const TILES = import.meta.glob('../data/ortho/*.jpg', { query: '?inline', import: 'default', eager: true }) as Record<string, string>;
const T = 400, CELL = 20, R0 = 190, R1 = 225;

export function buildOrtho(scene: THREE.Scene, G: Ground, map: MapData): number {
  const U = map.unit, c = map.course;
  // コースの点（10m おき）を 50m 格子に
  const grid = new Map<number, number[]>();
  const key = (gx: number, gy: number) => gx * 100000 + gy;
  let lx = Infinity, ly = Infinity;
  for (let i = 0; i < c.length; i += 2) {
    const x = c[i] * U, y = c[i + 1] * U;
    if (Math.hypot(x - lx, y - ly) < 10) continue; lx = x; ly = y;
    const k = key(Math.floor(x / 50), Math.floor(y / 50)); const l = grid.get(k); if (l) l.push(x, y); else grid.set(k, [x, y]);
  }
  const dist = (x: number, y: number) => {
    let best = Infinity; const gx = Math.floor(x / 50), gy = Math.floor(y / 50);
    for (let dx = -5; dx <= 5; dx++) for (let dy = -5; dy <= 5; dy++) {
      const l = grid.get(key(gx + dx, gy + dy)); if (!l) continue;
      for (let i = 0; i < l.length; i += 2) best = Math.min(best, (l[i] - x) ** 2 + (l[i + 1] - y) ** 2);
    }
    return Math.sqrt(best);
  };
  const loader = new THREE.TextureLoader();
  const N = T / CELL + 1;
  let n = 0;
  for (const [path, url] of Object.entries(TILES)) {
    const m = /(-?\d+)_(-?\d+)\.jpg$/.exec(path); if (!m) continue;
    const ti = +m[1], tj = +m[2];
    const pos = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2), col = new Float32Array(N * N * 4);
    let any = false;
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
      const k = b * N + a, x = ti * T + a * CELL, y = tj * T + b * CELL;
      const t = G.terrain(x, y);
      const d = dist(x, y), al = Math.max(0, Math.min(1, (R1 - d) / (R1 - R0)));
      if (al > 0) any = true;
      pos[k * 3] = x; pos[k * 3 + 1] = (t < 0.05 ? Math.max(t, -3) - 1 : t + 0.08); pos[k * 3 + 2] = -y; // 海の上は沈める（海の面を見せる）
      uv[k * 2] = a / (N - 1); uv[k * 2 + 1] = b / (N - 1);
      col[k * 4] = col[k * 4 + 1] = col[k * 4 + 2] = 1; col[k * 4 + 3] = al;
    }
    if (!any) continue;
    const idx: number[] = [];
    for (let b = 0; b < N - 1; b++) for (let a = 0; a < N - 1; a++) {
      const p = b * N + a; idx.push(p, p + 1, p + N, p + 1, p + N + 1, p + N);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    g.setIndex(idx); g.computeVertexNormals();
    const tex = loader.load(url); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const mat = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.renderOrder = -1;
    scene.add(mesh); n++;
  }
  return n;
}
