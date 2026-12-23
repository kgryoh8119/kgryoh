// 静止した街：地形（標高）・海と川・道路と橋・線路・建物（切妻屋根の家・窓のある集合住宅やビル）・松林・江の島シーキャンドル・富士山。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface MapData {
  origin: [number, number]; unit: number; source: string;
  course: number[]; L: number; turns: number[]; course10: number[]; L10: number; turns10: number[];
  wp: Record<string, [number, number]>;
  buildings: [number[], number, number?][]; /* [輪郭, 高さ, 1=PLATEAU の計測高さ（屋根の一番上まで）] */ roads: [number[], number, number][]; rails: number[][];
  water: number[][][]; trees: number[]; palms?: number[]; bp: string; coast: number[][];
  /** 都心の大会：葉の無い街路樹・首都高などの高架（[線, 幅]） */
  street?: number[]; expressways?: [number[], number][];
  labels: [string, number, number, number][];
  dem: { x0: number; y0: number; step: number; nx: number; ny: number; h: string };
  bridges: [number[], number][];
}

const U = 0.5;
/** 都心の大会（地面を舗装の色に、遠くの海を出さない）。main.ts が地形を作る前に決める */
export const URBAN = { on: false };
/** 道路の表面の高さ（地面からの上げ）。人・物はこの上に立つ */
export const ROAD_Y = 0.18;
/** 駐車場などの舗装の高さ（地面から） */
export const PAVE_Y = 0.13;
const BLEND = 8;
export function inRing(r: [number, number][], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  return inside;
}
function segDist(x: number, y: number, a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1;
  const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l));
  return Math.hypot(x - a[0] - dx * u, y - a[1] - dy * u);
}
function pts(f: number[]): THREE.Vector2[] { const o: THREE.Vector2[] = []; for (let i = 0; i < f.length; i += 2) o.push(new THREE.Vector2(f[i] * U, f[i + 1] * U)); return o; }

// ---- 地面の高さ ----------------------------------------------------------------
/** 標高（国土地理院 5m・10m メッシュを 25m 格子に）と、橋の上の高さ */
export class Ground {
  private h: Float32Array; private nx: number; private ny: number; private x0: number; private y0: number; private st: number;
  private deck = new Map<number, number>(); // 橋の上：8m 格子 → 高さ
  constructor(map: MapData) {
    const d = map.dem;
    const bin = atob(d.h); const n = d.nx * d.ny;
    const view = new DataView(new ArrayBuffer(n * 2));
    for (let i = 0; i < n * 2; i++) view.setUint8(i, bin.charCodeAt(i));
    this.h = new Float32Array(n);
    for (let i = 0; i < n; i++) this.h[i] = view.getInt16(i * 2, true) / 10;
    // 5m メッシュの細かい凹凸（植え込み・段差）をならす：陸だけ 3×3 の平均を 3 回
    // （都心では切通し・人工地盤の縁で標高が急に跳ぶので、25m 格子では実在しない段差になる）
    for (let pass = 0; pass < 3; pass++) {
      const src = this.h.slice();
      for (let j = 1; j < d.ny - 1; j++) for (let i = 1; i < d.nx - 1; i++) {
        const k = j * d.nx + i; if (src[k] < 0) continue;
        let sum = 0, cnt = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const v = src[k + dj * d.nx + di]; if (v >= 0) { sum += v; cnt++; } }
        this.h[k] = sum / cnt;
      }
    }
    this.nx = d.nx; this.ny = d.ny; this.x0 = d.x0; this.y0 = d.y0; this.st = d.step;
    // 橋：両端の地面の高さをつないだ橋桁（＋1m）
    for (const [f, w] of map.bridges) {
      const p = pts(f);
      let tot = 0; const cum = [0]; for (let i = 1; i < p.length; i++) cum.push(tot += p[i].distanceTo(p[i - 1]));
      const ha = Math.max(1.5, this.terrain(p[0].x, p[0].y)), hb = Math.max(1.5, this.terrain(p[p.length - 1].x, p[p.length - 1].y));
      for (let i = 0; i < p.length - 1; i++) {
        const seg = p[i + 1].distanceTo(p[i]);
        for (let s = 0; s <= seg; s += 3) {
          const u = (cum[i] + s) / (tot || 1);
          const x = p[i].x + (p[i + 1].x - p[i].x) * s / (seg || 1), y = p[i].y + (p[i + 1].y - p[i].y) * s / (seg || 1);
          const hh = ha + (hb - ha) * u + 1.0 + Math.sin(u * Math.PI) * Math.min(3, tot / 120);
          for (let ox = -w / 2 - 2; ox <= w / 2 + 2; ox += 4) for (let oy = -w / 2 - 2; oy <= w / 2 + 2; oy += 4) {
            const k = this.key(x + ox, y + oy); const old = this.deck.get(k);
            if (old === undefined || hh > old) this.deck.set(k, hh);
          }
        }
      }
    }
  }
  private key(x: number, y: number) { return Math.floor(x / 8) * 100000 + Math.floor(y / 8); }
  /** 高台（駐車場など）：中は平ら（level）。wall の辺は擁壁で段差、ほかの辺は BLEND m でまわりへなじませる */
  terraces: { ring: [number, number][]; wall: boolean[]; level: number; x0: number; x1: number; y0: number; y1: number }[] = [];
  addTerrace(ring: [number, number][], wall: (a: [number, number], b: [number, number]) => boolean) {
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    const t = { ring, wall: ring.map((a, i) => wall(a, ring[(i + 1) % ring.length])), level: 0, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    // 高さ：中の地面の高さの中央値
    const hs: number[] = [];
    for (let x = t.x0; x <= t.x1; x += 5) for (let y = t.y0; y <= t.y1; y += 5) if (inRing(ring, x, y)) hs.push(this.base(x, y));
    hs.sort((a, b) => a - b); t.level = hs[Math.floor(hs.length / 2)] ?? 0;
    // 地形のメッシュ：中で高台より高い所は下げる（舗装の上に地面が出ないように）
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
      const x = this.x0 + i * this.st, y = this.y0 + j * this.st, k = j * this.nx + i;
      if (inRing(ring, x, y) && this.h[k] > t.level - 0.2) this.h[k] = t.level - 0.2;
    }
    this.terraces.push(t);
    return t;
  }
  /** 地形だけの高さ（海は −3m）。高台を含む */
  terrain(x: number, y: number): number {
    const b = this.base(x, y);
    for (const t of this.terraces) {
      if (x < t.x0 - BLEND || x > t.x1 + BLEND || y < t.y0 - BLEND || y > t.y1 + BLEND) continue;
      if (inRing(t.ring, x, y)) return t.level;
      let d = BLEND; const r = t.ring;
      for (let i = 0; i < r.length; i++) if (!t.wall[i]) d = Math.min(d, segDist(x, y, r[i], r[(i + 1) % r.length]));
      if (d < BLEND) return t.level + (b - t.level) * (d / BLEND);
    }
    return b;
  }
  /** 標高だけ（高台なし） */
  base(x: number, y: number): number {
    const fx = (x - this.x0) / this.st, fy = (y - this.y0) / this.st;
    if (fx < 0 || fy < 0 || fx >= this.nx - 1 || fy >= this.ny - 1) return -3;
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const a = this.h[j * this.nx + i], b = this.h[j * this.nx + i + 1], c = this.h[(j + 1) * this.nx + i], d = this.h[(j + 1) * this.nx + i + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  /** 広い道の路面の高さ：4m 格子 → [道の幅, 高さ]。道の横方向は水平なので、横断面でいちばん高い地面に合わせる
   *  （25m 格子の標高をならすと、崖ぎわのバイパスなどで山側の地面が路面より高くなり、道の半分が地面に埋まっていた） */
  private road = new Map<number, [number, number]>();
  private rkey(x: number, y: number) { return Math.floor(x / 4) * 100000 + Math.floor(y / 4); }
  levelRoads(roads: [number[], number, number][], minW = 8) {
    for (const [f, w] of roads) {
      if (w < minW) continue;
      const p = pts(f), hw = w / 2;
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[i], b = p[i + 1], L = a.distanceTo(b); if (L < 0.01) continue;
        const nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L;
        for (let s = 0; s <= L; s += 2) {
          const x = a.x + (b.x - a.x) * s / L, y = a.y + (b.y - a.y) * s / L;
          let lv = -Infinity; for (let o = -hw; o <= hw + 0.01; o += Math.min(2, hw)) lv = Math.max(lv, this.terrain(x + nx * o, y + ny * o));
          lv += 0.12;
          for (let o = -hw - 1; o <= hw + 1.01; o += 2) {
            const k = this.rkey(x + nx * o, y + ny * o), old = this.road.get(k);
            if (!old || w > old[0] || (w === old[0] && lv > old[1])) this.road.set(k, [w, lv]);
          }
        }
      }
    }
  }
  /** 広い道の上か（木を植えない） */
  onRoad(x: number, y: number) { return this.road.has(this.rkey(x, y)); }
  /** 道路・人が立つ高さ（橋の上は橋桁）。
   *  格子（路面 4m・橋デッキ 8m）の値は双線形で引く。値の無いセルは fallback（地面や路面の高さ）へなじませる。
   *  以前はセルの値をそのまま使っていたので、セルの境で路面の高さが階段状に跳んでいた
   *  （東京のコースで 2m 間に 0.25m 超の跳びが 87 か所、最大 2.18m → この形で 49 か所、最大 1.09m）。
   *  呼び出し回数がとても多いので、クロージャを作らずにその場で展開してある（式と順序は従来どおり） */
  at(x: number, y: number): number {
    const terr = this.terrain(x, y);
    let fx = x / 4 - 0.5, fy = y / 4 - 0.5;
    let i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const r00 = this.road.get(i * 100000 + j), r10 = this.road.get((i + 1) * 100000 + j);
    const r01 = this.road.get(i * 100000 + j + 1), r11 = this.road.get((i + 1) * 100000 + j + 1);
    const lv = ((r00 === undefined ? terr : r00[1]) * (1 - u) + (r10 === undefined ? terr : r10[1]) * u) * (1 - v)
      + ((r01 === undefined ? terr : r01[1]) * (1 - u) + (r11 === undefined ? terr : r11[1]) * u) * v;
    // 路面の高さがある所では、地形の棘（切通しの縁・人工地盤の標高の跳び）に路面が引きずられないよう上限を付ける
    const t = Math.max(lv, Math.min(terr, lv + 0.3));
    fx = x / 8 - 0.5; fy = y / 8 - 0.5;
    i = Math.floor(fx); j = Math.floor(fy); u = fx - i; v = fy - j;
    const d00 = this.deck.get(i * 100000 + j), d10 = this.deck.get((i + 1) * 100000 + j);
    const d01 = this.deck.get(i * 100000 + j + 1), d11 = this.deck.get((i + 1) * 100000 + j + 1);
    const dk = ((d00 === undefined ? t : d00) * (1 - u) + (d10 === undefined ? t : d10) * u) * (1 - v)
      + ((d01 === undefined ? t : d01) * (1 - u) + (d11 === undefined ? t : d11) * u) * v;
    return Math.max(0.3, dk, t);
  }
  /** 地形メッシュそのものの高さ（三角形補間。mesh() と同じ分割）。
   *  terrain() の双線形とは最大で 1m 以上ずれる所があり（人工地盤の縁など）、
   *  双線形だけで立つとメッシュに埋まる人が出ていた */
  meshHeight(x: number, y: number): number {
    const fx = (x - this.x0) / this.st, fy = (y - this.y0) / this.st;
    const i = Math.floor(fx), j = Math.floor(fy);
    if (i < 0 || j < 0 || i >= this.nx - 1 || j >= this.ny - 1) return -3;
    const u = fx - i, v = fy - j, nx = this.nx;
    const a = this.h[j * nx + i], b = this.h[j * nx + i + 1], c = this.h[(j + 1) * nx + i], d = this.h[(j + 1) * nx + i + 1];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  /** 人が立つ高さ：(x, y) に立つ人。道の中心 (cx, cy) の表面、足元の局所路面、地形（メッシュ含む）のうち一番高い所。
   *  以前は中心と地形だけだったので、コース脇の並行車道・歩道の路面（平滑化回廊の外に残る旧路面高）が
   *  中心より高い所で、応援の人が路面に胸まで埋まっていた（スタート直後で最大約 0.9m）。
   *  局所路面は橋デッキ等の頭上の面を拾わないよう、中心＋2m を上限にする */
  stand(x: number, y: number, cx = x, cy = y): number {
    const center = this.at(cx, cy) + ROAD_Y;
    const local = this.onRoad(x, y) ? Math.min(this.at(x, y) + ROAD_Y, center + 2.0) : -Infinity;
    // 地形はメッシュが描画面。双線形がメッシュより大きく高い所（崖ぎわ）で浮かないよう上限を付ける
    // （高台の level はメッシュより 0.2m 高いだけなので、その分は残る）
    const mh = this.meshHeight(x, y);
    const terr = Math.max(mh, Math.min(this.terrain(x, y), mh + 0.35));
    const ground = this.onPaved(x, y) ? Math.max(0.3, terr) + PAVE_Y + 0.02 : terr + 0.03;
    return Math.max(center, local, ground);
  }
  /** コース回廊の縦断プロファイル平滑化：中心線（2m 刻みの点列）の路面高に中央値フィルタ＋移動平均＋勾配クランプを掛け、
   *  コース幅の路面レベルとして上書きする。DEM の人工地盤・切通し縁の凹凸（スタート直線の ±4m のうねり）と
   *  橋・水路横断部の段差（25m で 2.9m 級）を消し、公式高低図の形（序盤の下り→ほぼ平坦）に寄せる。
   *  gradeAt(d) はその地点で許す勾配（m/m）。地形メッシュ自体は変えない */
  smoothCourseProfile(pts: [number, number][], halfW: number, gradeAt: (d: number) => number) {
    const n = pts.length; if (n < 3) return;
    const h = pts.map(([x, y]) => this.at(x, y));
    // 中央値フィルタ（±25m = ±12 サンプル）
    const med = h.map((_, i) => {
      const w = h.slice(Math.max(0, i - 12), Math.min(n, i + 13)).sort((a, b) => a - b);
      return w[Math.floor(w.length / 2)];
    });
    // 移動平均（±50m = ±25 サンプル）
    const avg = med.map((_, i) => {
      let s = 0, c = 0;
      for (let j = Math.max(0, i - 25); j <= Math.min(n - 1, i + 25); j++) { s += med[j]; c++; }
      return s / c;
    });
    // 勾配クランプ（前後両方向）
    for (let i = 1; i < n; i++) { const lim = gradeAt(i * 2) * 2; avg[i] = Math.max(avg[i - 1] - lim, Math.min(avg[i - 1] + lim, avg[i])); }
    for (let i = n - 2; i >= 0; i--) { const lim = gradeAt(i * 2) * 2; avg[i] = Math.max(avg[i + 1] - lim, Math.min(avg[i + 1] + lim, avg[i])); }
    // コース幅の格子へ上書き（幅の優先度を最大にして levelRoads の値を置き換える）
    for (let i = 0; i < n; i++) {
      const [x, y] = pts[i];
      const [px, py] = pts[Math.max(0, i - 1)], [qx, qy] = pts[Math.min(n - 1, i + 1)];
      const dx = qx - px, dy = qy - py, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      for (let o = -halfW; o <= halfW + 0.01; o += 2) {
        this.road.set(this.rkey(x + nx * o, y + ny * o), [99, avg[i] - 0.12]);
        this.deck.delete(this.key(x + nx * o, y + ny * o)); // 橋デッキの段差もコースのプロファイルに合わせる
      }
    }
    return avg;
  }
  /** 地図の道路データに無い舗装（駐車場など）：paveAreas が足す */
  paved: { x0: number; x1: number; y0: number; y1: number; ring: [number, number][] }[] = [];
  onPaved(x: number, y: number): boolean {
    for (const a of this.paved) {
      if (x < a.x0 || x > a.x1 || y < a.y0 || y > a.y1) continue;
      let inside = false; const r = a.ring;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  }
  /** 地形のメッシュ */
  mesh(): THREE.Mesh {
    const { nx, ny, x0, y0, st } = this;
    const pos = new Float32Array(nx * ny * 3), col = new Float32Array(nx * ny * 3);
    const cLow = new THREE.Color(0xc3c9a4), cHigh = new THREE.Color(0x6f8a55), cSand = new THREE.Color(0xd9cfa8), cSea = new THREE.Color(0x8a8a70), c = new THREE.Color();
    const cCity = new THREE.Color(0xaeaca6);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, h = this.h[k];
      pos[k * 3] = x0 + i * st; pos[k * 3 + 1] = h < -2.9 && !URBAN.on ? -4 : h; pos[k * 3 + 2] = -(y0 + j * st);
      if (URBAN.on) c.copy(cCity); // 都心：地面は舗装・敷地の灰色（海抜ゼロメートルの所も陸）
      else if (h < 0) c.copy(cSea); else if (h < 1.2) c.copy(cSand).lerp(cLow, h / 1.2); else c.copy(cLow).lerp(cHigh, Math.min(1, (h - 8) / 40));
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    const idx: number[] = [];
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c2 = a + nx, d = c2 + 1;
      idx.push(a, c2, b, b, c2, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.receiveShadow = true;
    return m;
  }
}

/** ribbon / skirt の作業バッファ。再入はしない（互いを呼ばない）ので使い回して生成物を減らす */
const ribBuf = {
  qx: new Float64Array(1024), qy: new Float64Array(1024), hs: new Float64Array(1024),
  snx: new Float64Array(1024), sny: new Float64Array(1024), vnx: new Float64Array(1024), vny: new Float64Array(1024),
  fan: new Int32Array(1024), segN: new Int32Array(1024),
};
function ribGrow(n: number) {
  if (ribBuf.qx.length >= n) return;
  const m = Math.max(n, ribBuf.qx.length * 2);
  ribBuf.qx = new Float64Array(m); ribBuf.qy = new Float64Array(m); ribBuf.hs = new Float64Array(m);
  ribBuf.snx = new Float64Array(m); ribBuf.sny = new Float64Array(m); ribBuf.vnx = new Float64Array(m); ribBuf.vny = new Float64Array(m);
  ribBuf.fan = new Int32Array(m); ribBuf.segN = new Int32Array(m);
}
/** 両面の三角形（a, b, d, a, d, b）を pos/col の pp（col は pp-diff）から書く。次の pp を返す */
function triInto(pos: number[], col: number[], pp: number, diff: number,
  ax: number, ay: number, bx: number, by: number, dx: number, dy: number, y: number,
  cr: number, cg: number, cb: number): number {
  const cc = pp - diff;
  pos[pp] = ax; pos[pp + 1] = y; pos[pp + 2] = -ay;
  pos[pp + 3] = bx; pos[pp + 4] = y; pos[pp + 5] = -by;
  pos[pp + 6] = dx; pos[pp + 7] = y; pos[pp + 8] = -dy;
  pos[pp + 9] = ax; pos[pp + 10] = y; pos[pp + 11] = -ay;
  pos[pp + 12] = dx; pos[pp + 13] = y; pos[pp + 14] = -dy;
  pos[pp + 15] = bx; pos[pp + 16] = y; pos[pp + 17] = -by;
  for (let k = 0; k < 18; k += 3) { col[cc + k] = cr; col[cc + k + 1] = cg; col[cc + k + 2] = cb; }
  return pp + 18;
}

/** 線を幅 w の帯に。高さは地面＋off（長い区間は 6m ごとに分けて地面に沿わせる）。
 *  頂点の生成量が多いので Vector2 を作らず数値のまま計算し、出力配列は先に伸ばして直接書く
 *  （式と順序は Vector2 版と同一で、頂点列は変わらない） */
function ribbon(p: THREE.Vector2[], w: number | number[], off: number, pos: number[], col: number[], c: THREE.Color, G: Ground, caps = true) {
  // 道を 1 本の帯としてつなぐ（角は斜めに合わせる＝マイター。鋭い角は長さを抑えて、外側を扇で埋める）。
  // 以前は区間ごとの長方形を少し延ばして重ねていたので、曲がり角に段や三角のはみ出しが出ていた
  // w は一定の幅か、点ごとの幅（道の幅がなだらかに変わるとき）
  ribGrow(p.length);
  const { qx, qy, hs, snx, sny, vnx, vny, fan, segN } = ribBuf;
  const wArr = typeof w === 'number' ? null : w;
  let N = 0;
  for (let i = 0; i < p.length; i++) {
    if (i > 0) { const dx = p[i].x - p[i - 1].x, dy = p[i].y - p[i - 1].y; if (Math.sqrt(dx * dx + dy * dy) <= 0.05) continue; }
    qx[N] = p[i].x; qy[N] = p[i].y; hs[N] = (wArr ? wArr[i] : (w as number)) / 2; N++;
  }
  if (N < 2) return;
  for (let i = 0; i < N - 1; i++) { const dx = qx[i + 1] - qx[i], dy = qy[i + 1] - qy[i], l = Math.hypot(dx, dy); snx[i] = -dy / l; sny[i] = dx / l; }
  // 点ごとの法線（マイター）。鋭い角は扇で埋めるので、その点の番号を覚えておく
  let fanN = 0;
  for (let i = 0; i < N; i++) {
    if (i === 0) { vnx[i] = snx[0]; vny[i] = sny[0]; continue; }
    if (i === N - 1) { vnx[i] = snx[N - 2]; vny[i] = sny[N - 2]; continue; }
    const ax = snx[i - 1], ay = sny[i - 1], bx = snx[i], by = sny[i];
    let mx = ax + bx, my = ay + by;
    const ml = Math.sqrt(mx * mx + my * my);
    if (ml < 1e-3) { vnx[i] = bx; vny[i] = by; continue; }
    const inv = 1 / ml; mx *= inv; my *= inv;
    const cs = mx * ax + my * ay;
    const sc = 1 / Math.max(cs, 0.6);
    vnx[i] = mx * sc; vny[i] = my * sc;
    if (cs < 0.6) fan[fanN++] = i;
  }
  // 出力の大きさを先に数えて配列を伸ばす（端の半円 72 頂点・扇 12 頂点/角・帯 6 頂点/小区間）
  let verts = (caps ? 72 : 0) + fanN * 12;
  for (let i = 0; i < N - 1; i++) {
    const dx = qx[i + 1] - qx[i], dy = qy[i + 1] - qy[i];
    segN[i] = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy) / 6));
    verts += segN[i] * 6;
  }
  let pp = pos.length;
  const diff = pp - col.length;
  pos.length = pp + verts * 3; col.length = col.length + verts * 3;
  const cr = c.r, cg = c.g, cb = c.b;
  // 端は半円でふさぐ（別の線とつながる所のすき間を埋める）
  if (caps) for (let s = 0; s < 2; s++) {
    const i = s ? N - 1 : 0, dir = s ? 1 : -1, h = hs[i], ni = i === 0 ? 0 : N - 2;
    const nx = snx[ni], ny = sny[ni], tx = ny * -dir, ty = -nx * -dir; // 外向き
    const y = G.at(qx[i], qy[i]) + off;
    let prevx = qx[i] + nx * h, prevy = qy[i] + ny * h;
    for (let k = 1; k <= 6; k++) {
      const an = Math.PI * k / 6, hc = h * Math.cos(an), hsn = h * Math.sin(an);
      const curx = qx[i] + nx * hc + tx * hsn, cury = qy[i] + ny * hc + ty * hsn;
      pp = triInto(pos, col, pp, diff, qx[i], qy[i], prevx, prevy, curx, cury, y, cr, cg, cb);
      prevx = curx; prevy = cury;
    }
  }
  // 鋭い角：外側のすき間を扇で埋める
  for (let f = 0; f < fanN; f++) {
    const i = fan[f], ax = snx[i - 1], ay = sny[i - 1], bx = snx[i], by = sny[i];
    const y = G.at(qx[i], qy[i]) + off, h = hs[i];
    for (const sd of [-1, 1]) {
      pp = triInto(pos, col, pp, diff, qx[i], qy[i],
        qx[i] + ax * (sd * h), qy[i] + ay * (sd * h), qx[i] + bx * (sd * h), qy[i] + by * (sd * h), y, cr, cg, cb);
    }
  }
  for (let i = 0; i < N - 1; i++) {
    const ax = qx[i], ay = qy[i], bx = qx[i + 1], by = qy[i + 1];
    const Lax = ax + vnx[i] * hs[i], Lay = ay + vny[i] * hs[i];
    const Rax = ax + vnx[i] * -hs[i], Ray = ay + vny[i] * -hs[i];
    const Lbx = bx + vnx[i + 1] * hs[i + 1], Lby = by + vny[i + 1] * hs[i + 1];
    const Rbx = bx + vnx[i + 1] * -hs[i + 1], Rby = by + vny[i + 1] * -hs[i + 1];
    const dx = bx - ax, dy = by - ay, n = segN[i];
    // 区間の端点（中心・左右・高さ）は隣の小区間と共有するので 1 回だけ計算する
    let lx = Lax + (Lbx - Lax) * 0, ly = Lay + (Lby - Lay) * 0;
    let rx = Rax + (Rbx - Rax) * 0, ry = Ray + (Rby - Ray) * 0;
    let y = G.at(ax + dx * 0, ay + dy * 0) + off; // 道の横方向は水平（中心の高さ）。人もコースの中心の高さに立つ
    for (let k = 0; k < n; k++) {
      const u = (k + 1) / n;
      const lx1 = Lax + (Lbx - Lax) * u, ly1 = Lay + (Lby - Lay) * u;
      const rx1 = Rax + (Rbx - Rax) * u, ry1 = Ray + (Rby - Ray) * u;
      const y1 = G.at(ax + dx * u, ay + dy * u) + off;
      const cc = pp - diff;
      pos[pp] = lx; pos[pp + 1] = y; pos[pp + 2] = -ly;
      pos[pp + 3] = rx; pos[pp + 4] = y; pos[pp + 5] = -ry;
      pos[pp + 6] = rx1; pos[pp + 7] = y1; pos[pp + 8] = -ry1;
      pos[pp + 9] = lx; pos[pp + 10] = y; pos[pp + 11] = -ly;
      pos[pp + 12] = rx1; pos[pp + 13] = y1; pos[pp + 14] = -ry1;
      pos[pp + 15] = lx1; pos[pp + 16] = y1; pos[pp + 17] = -ly1;
      for (let t = 0; t < 18; t += 3) { col[cc + t] = cr; col[cc + t + 1] = cg; col[cc + t + 2] = cb; }
      pp += 18;
      lx = lx1; ly = ly1; rx = rx1; ry = ry1; y = y1;
    }
  }
}

/** skirt の作業バッファ（区間の端点ごと：上端の高さと、左右それぞれの外端・下端） */
const skirtBuf = {
  top: new Float64Array(256),
  exL: new Float64Array(256), eyL: new Float64Array(256), botL: new Float64Array(256),
  exR: new Float64Array(256), eyR: new Float64Array(256), botR: new Float64Array(256),
};
function skirtGrow(n: number) {
  if (skirtBuf.top.length >= n) return;
  const m = Math.max(n, skirtBuf.top.length * 2);
  skirtBuf.top = new Float64Array(m);
  skirtBuf.exL = new Float64Array(m); skirtBuf.eyL = new Float64Array(m); skirtBuf.botL = new Float64Array(m);
  skirtBuf.exR = new Float64Array(m); skirtBuf.eyR = new Float64Array(m); skirtBuf.botR = new Float64Array(m);
}

/** 道の端から下の地面までの側面（路面が地面より高い所：盛り土・擁壁）。
 *  端点の高さは左右・隣の小区間で共有するので 1 回だけ引き、出力配列は先に伸ばして直接書く
 *  （頂点列は従来どおり左側→右側の順） */
function skirt(p: THREE.Vector2[], w: number[], pos: number[], col: number[], c: THREE.Color, G: Ground) {
  const cr = c.r, cg = c.g, cb = c.b;
  for (let i = 0; i < p.length - 1; i++) {
    const ax = p[i].x, ay = p[i].y, bx = p[i + 1].x, by = p[i + 1].y;
    const dx = bx - ax, dy = by - ay, L = Math.sqrt(dx * dx + dy * dy); if (L < 0.05) continue;
    const nx = -dy / L, ny = dx / L, n = Math.max(1, Math.ceil(L / 6));
    skirtGrow(n + 1);
    const { top, exL, eyL, botL, exR, eyR, botR } = skirtBuf;
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      const cx = ax + dx * u, cy = ay + dy * u, hw = (w[i] + (w[i + 1] - w[i]) * u) / 2 + 3; // 歩道の外まで
      top[k] = G.at(cx, cy) + ROAD_Y - 0.06;
      exL[k] = cx + nx * -1 * hw; eyL[k] = cy + ny * -1 * hw; botL[k] = G.terrain(exL[k], eyL[k]) - 0.4;
      exR[k] = cx + nx * 1 * hw; eyR[k] = cy + ny * 1 * hw; botR[k] = G.terrain(exR[k], eyR[k]) - 0.4;
    }
    let quads = 0;
    for (let k = 0; k < n; k++) {
      if (!(top[k] - botL[k] < 0.6 && top[k + 1] - botL[k + 1] < 0.6)) quads++;
      if (!(top[k] - botR[k] < 0.6 && top[k + 1] - botR[k + 1] < 0.6)) quads++;
    }
    if (!quads) continue;
    let pp = pos.length;
    const diff = pp - col.length;
    pos.length = pp + quads * 18; col.length = col.length + quads * 18;
    for (let s = 0; s < 2; s++) {
      const ex = s ? exR : exL, ey = s ? eyR : eyL, bot = s ? botR : botL;
      for (let k = 0; k < n; k++) {
        if (top[k] - bot[k] < 0.6 && top[k + 1] - bot[k + 1] < 0.6) continue;
        const cc = pp - diff;
        pos[pp] = ex[k]; pos[pp + 1] = top[k]; pos[pp + 2] = -ey[k];
        pos[pp + 3] = ex[k]; pos[pp + 4] = bot[k]; pos[pp + 5] = -ey[k];
        pos[pp + 6] = ex[k + 1]; pos[pp + 7] = bot[k + 1]; pos[pp + 8] = -ey[k + 1];
        pos[pp + 9] = ex[k]; pos[pp + 10] = top[k]; pos[pp + 11] = -ey[k];
        pos[pp + 12] = ex[k + 1]; pos[pp + 13] = bot[k + 1]; pos[pp + 14] = -ey[k + 1];
        pos[pp + 15] = ex[k + 1]; pos[pp + 16] = top[k + 1]; pos[pp + 17] = -ey[k + 1];
        for (let t = 0; t < 18; t += 3) { col[cc + t] = cr; col[cc + t + 1] = cg; col[cc + t + 2] = cb; }
        pp += 18;
      }
    }
  }
}

// ---- 道路を 1 本ずつの道（鎖）にまとめる ------------------------------------------------
// 地図の道路は交差点ごと・幅の区分ごとの短い区間（ほとんど 2 点）に分かれていて、幅の区分（2.5・4.5・8・15・22m）が
// 区間ごとに飛ぶ。そのまま描くと幅が急に変わり、継ぎ目ごとに端の丸めが出る。
// そこで、まっすぐ続く区間どうしをつないで 1 本にし、幅は短い飛びを除いて（中央値）、なだらかに変える（移動平均。約 50m で変わる）。
export interface RoadChain { p: THREE.Vector2[]; w: number[]; main: boolean }
export function roadChains(roads: [number[], number, number][]): RoadChain[] {
  const segs = roads.map(([f, w, m]) => ({ p: pts(f), w, m }));
  // 交点のキー（0.5m 単位に丸めた座標。地図の座標範囲では衝突しない）
  const key = (v: THREE.Vector2) => Math.round(v.x * 2) * 1000000 + Math.round(v.y * 2);
  type End = { s: number; e: 0 | 1 };
  const nodes = new Map<number, End[]>();
  segs.forEach((sg, i) => {
    if (sg.p.length < 2) return;
    for (const e of [0, 1] as const) { const k = key(e ? sg.p[sg.p.length - 1] : sg.p[0]); const l = nodes.get(k); if (l) l.push({ s: i, e }); else nodes.set(k, [{ s: i, e }]); }
  });
  // 交点から区間へ出ていく向き
  const out = (en: End) => { const p = segs[en.s].p; const a = en.e ? p[p.length - 1] : p[0], b = en.e ? p[p.length - 2] : p[1]; return b.clone().sub(a).normalize(); };
  const link = new Map<number, End>(); const lk = (en: End) => en.s * 2 + en.e;
  for (const ends of nodes.values()) {
    if (ends.length < 2) continue;
    // まっすぐに近い組から順につなぐ（2 本だけの所は 90° まで、交差点では 35° まで）
    const lim = ends.length === 2 ? 0 : -0.82;
    const pairs: [number, End, End][] = [];
    const dirs = ends.map(out);
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
      if (ends[i].s === ends[j].s) continue;
      const d = dirs[i].dot(dirs[j]);
      const dw = Math.abs(segs[ends[i].s].w - segs[ends[j].s].w);
      if (d < lim) pairs.push([d + dw * 0.01, ends[i], ends[j]]);
    }
    pairs.sort((a, b) => a[0] - b[0]);
    for (const [, a, b] of pairs) if (!link.has(lk(a)) && !link.has(lk(b))) { link.set(lk(a), b); link.set(lk(b), a); }
  }
  const used = new Uint8Array(segs.length);
  const chains: RoadChain[] = [];
  for (let i0 = 0; i0 < segs.length; i0++) {
    if (used[i0] || segs[i0].p.length < 2) continue;
    // 鎖の始まりまで戻る（輪になっていたら止める）
    let cur: End = { s: i0, e: 0 }; const seen = new Set<number>([i0]);
    for (;;) { const n = link.get(lk(cur)); if (!n || seen.has(n.s)) break; seen.add(n.s); cur = { s: n.s, e: (1 - n.e) as 0 | 1 }; }
    // 始まりから前へ
    const P: THREE.Vector2[] = [], W: number[] = []; let mainLen = 0, len = 0;
    let s = cur.s, from = cur.e; // from：入ってくる端
    for (;;) {
      used[s] = 1;
      const sg = segs[s]; const p = from === 0 ? sg.p : sg.p.slice().reverse();
      for (let k = 0; k < p.length; k++) {
        if (k === 0 && P.length) { W[W.length - 1] = (W[W.length - 1] + sg.w) / 2; continue; } // 継ぎ目は 2 本の平均
        // 区間の中は 6m ごとに点を足す（幅をなだらかに変えるため）
        if (k > 0) {
          const a = p[k - 1], b = p[k], l = a.distanceTo(b), n = Math.floor(l / 6);
          for (let t = 1; t < n; t++) { P.push(a.clone().lerp(b, t / n)); W.push(sg.w); }
          len += l; if (sg.m) mainLen += l;
        }
        P.push(p[k].clone()); W.push(sg.w);
      }
      const n = link.get(lk({ s, e: (1 - from) as 0 | 1 }));
      if (!n || used[n.s]) break;
      s = n.s; from = n.e;
    }
    // 幅：±40m の中央値で短い飛びを消し、±25m の平均でなだらかに。
    // 窓の中身は従来どおり（自分から後ろへ、それから前へ）。平均の足し算の順序も同じ
    const S: number[] = [0]; for (let k = 1; k < P.length; k++) S.push(S[k - 1] + P[k].distanceTo(P[k - 1]));
    const med = new Array<number>(W.length), avg = new Array<number>(W.length);
    let winBuf = new Float64Array(64);
    for (let k = 0; k < W.length; k++) {
      let m = 0;
      for (let j = k; j >= 0 && S[k] - S[j] <= 40; j--) { if (m === winBuf.length) { const b = new Float64Array(m * 2); b.set(winBuf); winBuf = b; } winBuf[m++] = W[j]; }
      for (let j = k + 1; j < W.length && S[j] - S[k] <= 40; j++) { if (m === winBuf.length) { const b = new Float64Array(m * 2); b.set(winBuf); winBuf = b; } winBuf[m++] = W[j]; }
      med[k] = winBuf.subarray(0, m).sort()[m >> 1];
    }
    for (let k = 0; k < med.length; k++) {
      let sum = 0, cnt = 0;
      for (let j = k; j >= 0 && S[k] - S[j] <= 25; j--) { sum += med[j]; cnt++; }
      for (let j = k + 1; j < med.length && S[j] - S[k] <= 25; j++) { sum += med[j]; cnt++; }
      avg[k] = sum / cnt;
    }
    chains.push({ p: P, w: avg, main: mainLen > len / 2 });
  }
  return chains;
}
/** 条件を満たす点の続き（2 点以上）ごとに切り出す */
function runs(c: RoadChain, ok: (w: number) => boolean): { p: THREE.Vector2[]; w: number[] }[] {
  const out: { p: THREE.Vector2[]; w: number[] }[] = []; let cur: { p: THREE.Vector2[]; w: number[] } | null = null;
  for (let k = 0; k < c.p.length; k++) {
    if (ok(c.w[k])) { if (!cur) { cur = { p: [], w: [] }; out.push(cur); } cur.p.push(c.p[k]); cur.w.push(c.w[k]); } else cur = null;
  }
  return out.filter((r) => r.p.length >= 2);
}

/** 三角形の集まり（頂点は共有しない）の法線。three の computeVertexNormals と同じ計算を
 *  その場で展開したもの（外積を Float32 に丸めてから正規化する所まで同じなので、値は変わらない） */
function flatNormals(posF: Float32Array): Float32Array {
  const nor = new Float32Array(posF.length);
  for (let i = 0; i < posF.length; i += 9) {
    const ax = posF[i], ay = posF[i + 1], az = posF[i + 2];
    const bx = posF[i + 3], by = posF[i + 4], bz = posF[i + 5];
    const cbx = posF[i + 6] - bx, cby = posF[i + 7] - by, cbz = posF[i + 8] - bz;
    const abx = ax - bx, aby = ay - by, abz = az - bz;
    const nx = Math.fround(cby * abz - cbz * aby);
    const ny = Math.fround(cbz * abx - cbx * abz);
    const nz = Math.fround(cbx * aby - cby * abx);
    const inv = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    const vx = nx * inv, vy = ny * inv, vz = nz * inv;
    nor[i] = vx; nor[i + 1] = vy; nor[i + 2] = vz;
    nor[i + 3] = vx; nor[i + 4] = vy; nor[i + 5] = vz;
    nor[i + 6] = vx; nor[i + 7] = vy; nor[i + 8] = vz;
  }
  return nor;
}

function meshFrom(pos: number[], col: number[], mat: THREE.Material, uv?: number[]): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  const posF = Float32Array.from(pos);
  g.setAttribute('position', new THREE.BufferAttribute(posF, 3));
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(col), 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(uv), 2));
  g.setAttribute('normal', new THREE.BufferAttribute(flatNormals(posF), 3));
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}

// ---- 窓の模様 ------------------------------------------------------------------
/** 壁の模様（1 マス＝幅 3.2m・1 階 3m）。集合住宅はベランダの帯、ビルは窓の格子、家は小さな窓 */
function facadeTexture(kind: 'apt' | 'office' | 'house' | 'glass'): THREE.CanvasTexture {
  const S = 128, cv = document.createElement('canvas'); cv.width = S * 4; cv.height = S * 4;
  const x = cv.getContext('2d')!;
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, cv.width, cv.height);
  let seed = kind.length * 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
    const X = fx * S, Y = fy * S;
    if (kind === 'apt') {
      x.fillStyle = `rgba(60,75,95,${0.55 + rnd() * 0.3})`; x.fillRect(X + 14, Y + 18, S - 28, S * 0.5); // 窓（掃き出し）
      x.fillStyle = 'rgba(0,0,0,0.10)'; x.fillRect(X, Y + S * 0.62, S, S * 0.38); // ベランダの手すり（影）
      x.fillStyle = 'rgba(255,255,255,0.9)'; x.fillRect(X, Y + S * 0.64, S, 6);
      if (rnd() < 0.25) { x.fillStyle = `hsl(${rnd() * 360},40%,70%)`; x.fillRect(X + 20 + rnd() * 50, Y + S * 0.66, 26, S * 0.22); } // 洗濯物
    } else if (kind === 'glass') {
      // カーテンウォール：青灰色のガラス面に縦横の桟、階ごとに濃淡
      x.fillStyle = `hsl(${205 + rnd() * 18},${26 + rnd() * 16}%,${46 + rnd() * 20}%)`; x.fillRect(X, Y, S, S);
      x.fillStyle = 'rgba(255,255,255,0.20)'; x.fillRect(X, Y, S, 10);
      x.fillStyle = 'rgba(30,42,56,0.55)'; x.fillRect(X, Y + S - 5, S, 5); x.fillRect(X + S - 4, Y, 4, S);
      if (rnd() < 0.3) { x.fillStyle = 'rgba(255,255,255,0.28)'; x.fillRect(X + 12, Y + 18, S * 0.42, S * 0.5); }
    } else if (kind === 'office') {
      x.fillStyle = `rgba(70,95,120,${0.6 + rnd() * 0.3})`; x.fillRect(X + 6, Y + 22, S - 12, S * 0.6);
      x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillRect(X + S / 2 - 2, Y + 22, 4, S * 0.6);
    } else {
      if (rnd() < 0.75) { x.fillStyle = `rgba(55,70,90,${0.6 + rnd() * 0.25})`; const w = S * (0.3 + rnd() * 0.25); x.fillRect(X + (S - w) / 2, Y + 30, w, S * 0.4); }
      x.fillStyle = 'rgba(0,0,0,0.06)'; for (let k = 0; k < 8; k++) x.fillRect(X, Y + k * 16, S, 1); // 外壁の板の線
    }
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** 最小の外接長方形（家の切妻屋根用） */
function obb(ring: THREE.Vector2[]) {
  let best = { area: Infinity, ux: 1, uy: 0, min0: 0, max0: 0, min1: 0, max1: 0 };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const l = a.distanceTo(b); if (l < 0.5) continue;
    const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
    let m0 = Infinity, M0 = -Infinity, m1 = Infinity, M1 = -Infinity;
    for (const p of ring) { const s = p.x * ux + p.y * uy, t = -p.x * uy + p.y * ux; m0 = Math.min(m0, s); M0 = Math.max(M0, s); m1 = Math.min(m1, t); M1 = Math.max(M1, t); }
    const area = (M0 - m0) * (M1 - m1);
    if (area < best.area) best = { area, ux, uy, min0: m0, max0: M0, min1: m1, max1: M1 };
  }
  return best;
}

/** 後回し構築の登録口。at は地図の座標 [x, y]（カメラに近いものから作る。null は中ほどの優先度）。
 *  main.ts が段階構築のキューを渡す。渡されなければ（書き出し等）その場で実行する */
export type DeferFn = (at: [number, number] | null, fn: () => void) => void;

export function buildWorld(scene: THREE.Scene, map: MapData, G: Ground, defer?: DeferFn, startAt?: [number, number]) {
  const deferFn: DeferFn = defer ?? ((_at, fn) => fn());
  // コース中心線からの距離（線路・橋欄干が車道に食い込むのを避けるため）
  const coursePts = pts(map.course);
  const cGrid = new Map<number, number[]>(); // 20m 格子 -> [x, y, x, y, ...]
  for (let i = 0; i + 1 < coursePts.length; i++) {
    const a = coursePts[i], b = coursePts[i + 1], l = a.distanceTo(b), n = Math.max(1, Math.ceil(l / 5));
    const dx = b.x - a.x, dy = b.y - a.y;
    for (let k = 0; k <= n; k++) {
      const u = k / n, px = a.x + dx * u, py = a.y + dy * u;
      const key = Math.floor(px / 20) * 100000 + Math.floor(py / 20);
      const arr = cGrid.get(key); if (arr) arr.push(px, py); else cGrid.set(key, [px, py]);
    }
  }
  const distCourse = (x: number, y: number) => {
    let best = Infinity;
    const ix = Math.floor(x / 20), iy = Math.floor(y / 20);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const arr = cGrid.get((ix + i) * 100000 + iy + j);
      if (arr) for (let t = 0; t < arr.length; t += 2) best = Math.min(best, Math.hypot(arr[t] - x, arr[t + 1] - y));
    }
    return best;
  };
  // 道・砂浜・線路は地形より手前に（地形の 25m 格子と道の細かい線のずれを隠す）
  const flatMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });

  // 地形（陸・丘・江の島の山）。外側は平らな陸と海
  scene.add(G.mesh());
  const land = new THREE.Mesh(new THREE.PlaneGeometry(90000, 60000), new THREE.MeshLambertMaterial({ color: URBAN.on ? 0xaeaca6 : 0xbfc59f }));
  land.rotation.x = -Math.PI / 2; land.position.set(-5000, -6, -8000); scene.add(land);

  // 海・川（穴＝島つき）。川は地面の高さに合わせる
  const seaPos: number[] = [];
  for (const rings of map.water) {
    const outer = pts(rings[0]); const holes = rings.slice(1).map(pts);
    const tris = THREE.ShapeUtils.triangulateShape(outer, holes);
    const all = outer.concat(...holes);
    const seaH = all.map((q) => Math.max(0.25, Math.min(6, G.terrain(q.x, q.y) + 0.25)));
    for (const t of tris) for (const k of t) seaPos.push(all[k].x, seaH[k], -all[k].y);
  }
  const seaGeo = new THREE.BufferGeometry();
  const seaF = Float32Array.from(seaPos);
  seaGeo.setAttribute('position', new THREE.BufferAttribute(seaF, 3));
  seaGeo.setAttribute('normal', new THREE.BufferAttribute(flatNormals(seaF), 3));
  const seaMat = new THREE.MeshPhongMaterial({ color: 0x3a86bd, specular: 0x30485a, shininess: 30, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
  const sea = new THREE.Mesh(seaGeo, seaMat); sea.receiveShadow = true;
  scene.add(sea);
  // 遠くの海
  const farSea = new THREE.Mesh(new THREE.PlaneGeometry(200000, 80000), new THREE.MeshPhongMaterial({ color: 0x3a86bd, specular: 0x283c4c, shininess: 20 }));
  farSea.rotation.x = -Math.PI / 2; farSea.position.set(0, -2.5, 40000 + 4000); if (!URBAN.on) scene.add(farSea);

  // 砂浜
  const sandPos: number[] = [], sandCol: number[] = [];
  for (const c of map.coast) ribbon(pts(c), 50, 0.05, sandPos, sandCol, new THREE.Color(0xe6d9b0), G);
  scene.add(meshFrom(sandPos, sandCol, flatMat));

  // 道路（国道・高速は濃く、白線つき）
  const cMain = new THREE.Color(0x5f6267), cSub = new THREE.Color(0x8f9194), cLine = new THREE.Color(0xf2f2f2), cWalk = new THREE.Color(0xb9b2a6), cYellow = new THREE.Color(0xf2c230), cSkirt = new THREE.Color(0x9c9a92);
  // 1 本ずつの道にまとめ、幅をなだらかに（roadChains）。細い道から描いて、広い道を上に
  const chains = roadChains(map.roads)
    .map((c) => { let wm = -Infinity; for (const w of c.w) wm = Math.max(wm, w); return { c, wm }; })
    .sort((a, b) => a.wm - b.wm);
  // 段階構築：スタート近傍を通る鎖はその場で、遠方の鎖は 1km 格子のグループごとに後回しにする。
  // 鎖そのものは割らないので、頂点の集合は一括構築と同一（メッシュの分割だけが変わる）
  type ChainItem = typeof chains[number];
  const buildRoadGroup = (list: ChainItem[]) => {
    if (!list.length) return;
    const rPos: number[] = [], rCol: number[] = [];
    for (const { c, wm } of list) {
      const lift = Math.min(wm, 30) * 0.001;
      // 歩道：幅 8m 以上の所。幅が 6〜8m の間で歩道の幅を 0〜6m に（急に出たり消えたりしない）
      for (const r of runs(c, (w) => w > 6)) ribbon(r.p, r.w.map((w) => w + 6 * Math.min(1, (w - 6) / 2)), ROAD_Y - 0.06, rPos, rCol, cWalk, G);
      ribbon(c.p, c.w, ROAD_Y - 0.03 + lift, rPos, rCol, c.main ? cMain : cSub, G);
      if (wm >= 8) skirt(c.p, c.w, rPos, rCol, cSkirt, G);
      for (const r of runs(c, (w) => w >= 13)) ribbon(r.p, 0.3, ROAD_Y + 0.006 + lift, rPos, rCol, cYellow, G, false); // 中央線
      for (const r of runs(c, (w) => w >= 8)) for (const sd of [-1, 1]) { // 端の白線
        const off = r.p.map((q, i) => { const a = r.p[Math.max(0, i - 1)], b = r.p[Math.min(r.p.length - 1, i + 1)]; const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; const o = r.w[i] / 2 - 0.4; return new THREE.Vector2(q.x - dy / l * sd * o, q.y + dx / l * sd * o); });
        ribbon(off, 0.18, ROAD_Y + 0.006 + lift, rPos, rCol, cLine, G, false);
      }
    }
    scene.add(meshFrom(rPos, rCol, flatMat));
  };
  {
    const nearChains: ChainItem[] = [];
    const farGroups = new Map<string, { at: [number, number]; list: ChainItem[] }>();
    for (const item of chains) {
      let cx = 0, cy = 0, minD2 = Infinity;
      for (const q of item.c.p) {
        cx += q.x; cy += q.y;
        if (startAt) { const dx = q.x - startAt[0], dy = q.y - startAt[1], d2 = dx * dx + dy * dy; if (d2 < minD2) minD2 = d2; }
      }
      cx /= item.c.p.length; cy /= item.c.p.length;
      if (!startAt || minD2 < 800 * 800) { nearChains.push(item); continue; }
      const k = Math.floor(cx / 1000) + ',' + Math.floor(cy / 1000);
      let g = farGroups.get(k);
      if (!g) { g = { at: [Math.floor(cx / 1000) * 1000 + 500, Math.floor(cy / 1000) * 1000 + 500], list: [] }; farGroups.set(k, g); }
      g.list.push(item);
    }
    buildRoadGroup(nearChains);
    for (const g of farGroups.values()) deferFn(g.at, () => buildRoadGroup(g.list));
  }

  // 橋：橋桁の側面と欄干（1 橋ごとに後回し構築。頂点の集合は一括構築と同一）
  const cGirder = new THREE.Color(0x9aa0a6), cRail = new THREE.Color(0xd8dde2);
  // 専用モデルで描く橋（東京：日本橋・蔵前橋。tokyo.ts の bridges()）では汎用の桁・欄干・橋脚を出さない
  // （白い壁の欄干と専用モデルの欄干が二重になるため）。座標は日本橋の緯度経度と蔵前橋の地図座標
  const specialBridges: [number, number, number][] = URBAN.on
    ? [[(139.77420 - map.origin[1]) * 111320 * Math.cos(map.origin[0] * Math.PI / 180), (35.68410 - map.origin[0]) * 111320, 42], [3810, 1695, 105]]
    : [];
  const inSpecialBridge = (x: number, y: number) => specialBridges.some(([bx, by, r]) => (x - bx) ** 2 + (y - by) ** 2 < r * r);
  for (const [f, w] of map.bridges) {
    const mid: [number, number] = [f[Math.floor(f.length / 4) * 2] * U, f[Math.floor(f.length / 4) * 2 + 1] * U];
    deferFn(mid, () => {
    const bPos: number[] = [], bCol: number[] = [];
    const p = pts(f);
    for (const s of [-1, 1]) for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1]; const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
      const ox = -dy / l * s * w / 2, oy = dx / l * s * w / 2;
      const n = Math.max(1, Math.ceil(l / 6));
      for (let k = 0; k < n; k++) {
        const x0 = a.x + dx * k / n + ox, y0 = a.y + dy * k / n + oy, x1 = a.x + dx * (k + 1) / n + ox, y1 = a.y + dy * (k + 1) / n + oy;
        if (distCourse((x0 + x1) / 2, (y0 + y1) / 2) < 9) continue; // 側橋の欄干が車道を横切る所
        if (inSpecialBridge((x0 + x1) / 2, (y0 + y1) / 2)) continue; // 専用モデルの橋（日本橋・蔵前橋）
        const h0 = G.at(x0 - ox * 0.5, y0 - oy * 0.5), h1 = G.at(x1 - ox * 0.5, y1 - oy * 0.5);
        const quad = (ya0: number, ya1: number, yb0: number, yb1: number, c: THREE.Color) => {
          const q = [[x0, ya0, y0], [x1, ya1, y1], [x1, yb1, y1], [x0, yb0, y0]];
          for (const t of [0, 1, 2, 0, 2, 3]) { bPos.push(q[t][0], q[t][1], -q[t][2]); bCol.push(c.r, c.g, c.b); }
        };
        quad(h0 - 1.6, h1 - 1.6, h0 + 0.1, h1 + 0.1, cGirder); // 桁
        quad(h0 + 0.1, h1 + 0.1, h0 + 1.1, h1 + 1.1, cRail); // 欄干
      }
      // 橋脚（40m ごと）
      for (let d = 20; d < l; d += 40) {
        const x = a.x + dx * d / l, y = a.y + dy * d / l, top = G.at(x, y) - 1.6;
        if (s === 1 && distCourse(x, y) >= 12 && !inSpecialBridge(x, y)) {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, Math.max(1, top + 3), 1.6), new THREE.MeshLambertMaterial({ color: 0x8e9398 }));
          pier.position.set(x, (top - 3) / 2, -y); pier.rotation.y = Math.atan2(dx, dy) + Math.PI / 2; scene.add(pier);
        }
      }
    }
    if (bPos.length) {
      const bm = meshFrom(bPos, bCol, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      bm.castShadow = true; scene.add(bm);
    }
    });
  }

  // 線路：コースの回廊（中心から 16m 以内）は描かない。地下鉄まで地表の茶色帯になって
  // 路面の上に乗り、横断部では車道を横切っていた。
  // 都心（東京）では茶色帯そのものをやめる：map.rails は地下鉄・私鉄・JR の分類が無く、
  // 地下鉄が地表に出てしまうため。JR 高架が実在する回廊だけ tokyo.ts の jrElevated() が高架橋で描く
  const cRail2 = new THREE.Color(0x7b6a5a);
  deferFn(null, () => {
  const tPos: number[] = [], tCol: number[] = [];
  for (const f of URBAN.on ? [] : map.rails) {
    const line = pts(f); let run: THREE.Vector2[] = [];
    const flush = () => { if (run.length >= 2) ribbon(run, 3.4, 0.16, tPos, tCol, cRail2, G); run = []; };
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], b = line[i + 1], l = a.distanceTo(b), n = Math.max(1, Math.ceil(l / 4));
      for (let k = i === 0 ? 0 : 1; k <= n; k++) {
        const p = a.clone().lerp(b, k / n);
        if (distCourse(p.x, p.y) > 16) run.push(p); else flush();
      }
    }
    flush();
  }
  scene.add(meshFrom(tPos, tCol, flatMat));
  });

  // 建物：家（切妻屋根・小窓）・集合住宅（ベランダ）・ビル（窓の格子）。1km ごとの塊に
  type Buf = { pos: number[]; col: number[]; uv: number[] };
  const newBuf = (): Buf => ({ pos: [], col: [], uv: [] });
  const tmp = new THREE.Color();
  const wallPal = [0xf3efe6, 0xebe3d0, 0xdcd8d0, 0xd3c6ae, 0xe6e8ea, 0xdccdb9, 0xc9c2b8, 0xefe9dc];
  const roofPal = [0x4c4f55, 0x5b4b45, 0x3f4f63, 0x6a5a4f, 0x7a3e33, 0x52605a, 0x3a3a3f];
  // 壁の模様テクスチャは最初の建物チャンクを作るときに用意する（プレビューを遅らせない）
  let mats: Record<'apt' | 'office' | 'house' | 'glass' | 'roof', THREE.MeshLambertMaterial> | null = null;
  const ensureMats = () => mats ??= {
    apt: new THREE.MeshLambertMaterial({ vertexColors: true, map: facadeTexture('apt') }),
    office: new THREE.MeshLambertMaterial({ vertexColors: true, map: facadeTexture('office') }),
    house: new THREE.MeshLambertMaterial({ vertexColors: true, map: facadeTexture('house') }),
    glass: new THREE.MeshLambertMaterial({ vertexColors: true, map: facadeTexture('glass') }),
    roof: new THREE.MeshLambertMaterial({ vertexColors: true }),
  };
  // 段階構築：1km チャンクへの振り分けだけ先に済ませ、ジオメトリ生成はチャンクごとに後回しにする。
  // チャンク内の建物の順序は元の並びのままなので、頂点の集合は一括構築と同一
  {
    type Bld = typeof map.buildings[number];
    const groups = new Map<number, { at: [number, number]; list: Bld[] }>();
    for (const b of map.buildings) {
      const f = b[0], n = f.length / 2;
      if (n < 3) continue;
      let cx = 0, cy = 0;
      for (let i = 0; i < f.length; i += 2) { cx += f[i] * U; cy += f[i + 1] * U; }
      cx /= n; cy /= n;
      const key = Math.floor(cx / 1000) * 1000 + Math.floor(cy / 1000);
      let g = groups.get(key);
      if (!g) { g = { at: [Math.floor(cx / 1000) * 1000 + 500, Math.floor(cy / 1000) * 1000 + 500], list: [] }; groups.set(key, g); }
      g.list.push(b);
    }
    for (const g of groups.values()) deferFn(g.at, () => {
      const mm = ensureMats();
      const ch: Record<keyof typeof mm, Buf> = { apt: newBuf(), office: newBuf(), house: newBuf(), glass: newBuf(), roof: newBuf() };
      for (const [f, h, measured] of g.list) {
      const ring = pts(f);
      if (ring.length < 3) continue;
      if (THREE.ShapeUtils.isClockWise(ring)) ring.reverse();
      let cx = 0, cy = 0, base = Infinity, top = -Infinity;
      for (const p of ring) {
        cx += p.x; cy += p.y;
        const v = Math.max(0.3, G.terrain(p.x, p.y));
        if (v < base) base = v;
        if (v > top) top = v;
      }
      cx /= ring.length; cy /= ring.length;
      const area = Math.abs(THREE.ShapeUtils.area(ring));
      const hash = Math.abs(Math.sin(cx * 12.9898 + cy * 78.233) * 43758.5453) % 1;
      const y0 = base - 1.5, H = h + (top - base);
      const o = obb(ring);
      const L0 = o.max0 - o.min0, L1 = o.max1 - o.min1;
      const isHouse = !URBAN.on && h <= 10 && area < 260; // 都心の小さい建物は店舗・ビル（切妻の家にしない）
      const gable = isHouse && area / o.area > 0.72 && Math.min(L0, L1) > 4;
      const kind: 'apt' | 'office' | 'house' | 'glass' = isHouse ? 'house'
        : h >= 38 ? 'glass' // 高層はガラス系（ベランダと洗濯物を付けない）
        : h >= 24 ? (hash < 0.45 ? 'glass' : 'office')
        : hash < 0.5 ? 'apt' : hash < 0.8 ? 'office' : 'glass';
      tmp.setHex(kind === 'glass' ? 0xf2f5f8 : kind === 'office' ? [0xe3e7ea, 0xd6dde2, 0xcbd4da, 0xe9e4d8][Math.floor(hash * 4)] : wallPal[Math.floor(hash * wallPal.length)]);
      const wb = ch[kind];
      // 計測高さは屋根のてっぺんまでなので、切妻の家は棟の高さの分だけ軒を下げる
      const eave = base + (measured && gable ? Math.max(2.6, h - (Math.min(L0, L1) + 0.8) / 4) : h);
      // 壁（UV：横は周長÷3.2、縦は高さ÷3）
      let per = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const len = a.distanceTo(b);
        const s = 0.8 + 0.2 * Math.abs((b.x - a.x) / (len || 1));
        const u0 = per / 3.2, u1 = (per + len) / 3.2; per += len;
        const v0 = (y0 - base) / 3, v1 = (eave - base) / 3;
        const q = [[a.x, y0, a.y, u0, v0], [b.x, y0, b.y, u1, v0], [b.x, eave, b.y, u1, v1], [a.x, eave, a.y, u0, v1]];
        for (const t of [0, 1, 2, 0, 2, 3]) { wb.pos.push(q[t][0], q[t][1], -q[t][2]); wb.col.push(tmp.r * s, tmp.g * s, tmp.b * s); wb.uv.push(q[t][3], q[t][4]); }
      }
      const rb = ch.roof;
      if (gable) {
        // 長い辺に沿った棟。勾配 約 26°、軒の出 0.4m
        const along = L0 >= L1;
        const ux = along ? o.ux : -o.uy, uy = along ? o.uy : o.ux; // 棟の向き
        const vx = -uy, vy = ux;
        const sMin = (along ? o.min0 : o.min1) - 0.4, sMax = (along ? o.max0 : o.max1) + 0.4;
        // 直交方向の範囲
        let tMin = Infinity, tMax = -Infinity; for (const p of ring) { const t = p.x * vx + p.y * vy; tMin = Math.min(tMin, t); tMax = Math.max(tMax, t); }
        tMin -= 0.4; tMax += 0.4;
        const ridge = eave + (tMax - tMin) / 2 * 0.5;
        const tm = (tMin + tMax) / 2;
        const P = (s: number, t: number) => [ux * s + vx * t, uy * s + vy * t];
        const rc = new THREE.Color(roofPal[Math.floor((hash * 7.3 % 1) * roofPal.length)]);
        const tri = (A: number[], B: number[], C: number[], ya: number, yb: number, yc: number, c: THREE.Color, buf: Buf) => {
          for (const [p, y] of [[A, ya], [B, yb], [C, yc]] as [number[], number][]) { buf.pos.push(p[0], y, -p[1]); buf.col.push(c.r, c.g, c.b); buf.uv.push(0, 0); }
        };
        const a1 = P(sMin, tMin), a2 = P(sMax, tMin), m1 = P(sMin, tm), m2 = P(sMax, tm), b1 = P(sMin, tMax), b2 = P(sMax, tMax);
        const ye = eave - 0.15;
        tri(a1, a2, m2, ye, ye, ridge, rc, rb); tri(a1, m2, m1, ye, ridge, ridge, rc, rb);
        const rc2 = rc.clone().multiplyScalar(0.82);
        tri(b2, b1, m1, ye, ye, ridge, rc2, rb); tri(b2, m1, m2, ye, ridge, ridge, rc2, rb);
        // 妻壁
        const g1 = P(sMin + 0.4, tMin + 0.4), g2 = P(sMin + 0.4, tMax - 0.4), g3 = P(sMin + 0.4, tm);
        const h1 = P(sMax - 0.4, tMin + 0.4), h2 = P(sMax - 0.4, tMax - 0.4), h3 = P(sMax - 0.4, tm);
        tri(g2, g1, g3, eave, eave, ridge - 0.2, tmp, rb); tri(h1, h2, h3, eave, eave, ridge - 0.2, tmp, rb);
      } else {
        const rc = tmp.clone().multiplyScalar(H > 12 ? 0.86 : 0.78);
        if (isHouse && hash > 0.5) rc.setHex(roofPal[Math.floor((hash * 3.1 % 1) * roofPal.length)]);
        const tris = THREE.ShapeUtils.triangulateShape(ring, []);
        for (const t of tris) for (const k of [t[0], t[2], t[1]]) { rb.pos.push(ring[k].x, eave, -ring[k].y); rb.col.push(rc.r, rc.g, rc.b); rb.uv.push(0, 0); }
        // 屋上の塔屋・室外機（大きな建物）
        if (!isHouse && area > 300 && hash > 0.3) {
          const s = Math.sqrt(area) * 0.18;
          const bx = cx, by = cy, bh = 2.6;
          const q = [[bx - s, by - s], [bx + s, by - s], [bx + s, by + s], [bx - s, by + s]];
          const pc = tmp.clone().multiplyScalar(0.9);
          for (let i = 0; i < 4; i++) {
            const a = q[i], b = q[(i + 1) % 4];
            const quad = [[a[0], eave, a[1]], [b[0], eave, b[1]], [b[0], eave + bh, b[1]], [a[0], eave + bh, a[1]]];
            for (const t of [0, 1, 2, 0, 2, 3]) { rb.pos.push(quad[t][0], quad[t][1], -quad[t][2]); rb.col.push(pc.r, pc.g, pc.b); rb.uv.push(0, 0); }
          }
          for (const t of [[0, 2, 1], [0, 3, 2]]) for (const k of t) { rb.pos.push(q[k][0], eave + bh, -q[k][1]); rb.col.push(pc.r * 0.9, pc.g * 0.9, pc.b * 0.9); rb.uv.push(0, 0); }
        }
      }
      }
      for (const k of Object.keys(mm) as (keyof typeof mm)[]) {
        const b = ch[k]; if (!b.pos.length) continue;
        const m = meshFrom(b.pos, b.col, mm[k], b.uv);
        m.castShadow = true; scene.add(m);
      }
    });
  }

  // 松林（クロマツ：写真のとおり、細く高い幹が少し傾き、上の方に笠のような葉のかたまりが いくつか）。根元に低い木（下草・生け垣）
  const nT = map.trees.length / 2;
  const blob = (r: number, x: number, y: number, z: number, sy = 0.5) => { const g = new THREE.IcosahedronGeometry(r, 0); g.scale(1, sy, 1); g.translate(x, y, z); return g; };
  // 湘南：海辺の松（高い幹の上に平たい葉の塊）。都心：公園の常緑の広葉樹（クスノキ・シイなど。
  // 冬でも濃緑の葉塊が層状に重なる姿。街路樹の常緑樹（tokyo.ts）と形をそろえる）
  const crownGeo = URBAN.on
    ? mergeGeometries([
      blob(3.1, 0, 5.6, 0, 0.62), blob(2.4, 2.2, 5.2, 0.9, 0.62), blob(2.3, -2.1, 5.0, -0.8, 0.62), blob(2.1, 0.4, 4.9, -2.2, 0.62), // 下層
      blob(2.7, 0.3, 7.3, 0.2, 0.7), blob(2.0, -1.7, 6.9, 1.2, 0.7), blob(1.9, 1.9, 7.0, -1.1, 0.7), // 中層
      blob(1.9, -0.2, 8.9, 0.4, 0.75), blob(1.3, 0.9, 9.8, -0.5, 0.8), // 上層
    ])
    : mergeGeometries([blob(2.4, 0, 10.6, 0), blob(1.9, 1.6, 9.6, 0.6), blob(1.7, -1.3, 9.2, -0.8), blob(1.5, 0.4, 8.2, -1.5, 0.55), blob(1.3, -0.6, 11.6, 0.9, 0.6)]);
  const trunkGeo = URBAN.on
    ? mergeGeometries([
      new THREE.CylinderGeometry(0.2, 0.34, 4.6, 5).translate(0, 2.3, 0),
      new THREE.CylinderGeometry(0.07, 0.13, 2.8, 4).translate(0, 1.4, 0).rotateZ(0.55).translate(0.5, 4.0, 0.2),
      new THREE.CylinderGeometry(0.07, 0.13, 2.6, 4).translate(0, 1.3, 0).rotateZ(-0.6).rotateY(2.2).translate(-0.4, 4.1, -0.3),
      new THREE.CylinderGeometry(0.06, 0.11, 2.4, 4).translate(0, 1.2, 0).rotateZ(0.4).rotateY(4.2).translate(0.1, 4.3, 0.5),
    ])
    : mergeGeometries([new THREE.CylinderGeometry(0.16, 0.27, 10.5, 5).translate(0, 5.25, 0), new THREE.CylinderGeometry(0.06, 0.1, 2.6, 4).rotateZ(-1.0).translate(1.0, 9.2, 0.4)]);
  trunkGeo.rotateZ(0.07);
  const bushGeo = new THREE.IcosahedronGeometry(1.5, 0); bushGeo.scale(1.3, 0.75, 1.3); bushGeo.translate(0, 0.9, 0);
  // 600m ごとの塊に分けて描く（画面の外の塊は描かない）
  const treeChunks = new Map<number, number[]>();
  for (let i = 0; i < nT; i++) { const k = Math.floor(map.trees[i * 2] * U / 600); const l = treeChunks.get(k); if (l) l.push(i); else treeChunks.set(k, [i]); }
  const matCrown = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), matTrunk = new THREE.MeshLambertMaterial({ color: 0x6e5844 }), matBush = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tc = new THREE.Color();
  for (const [chunkKey, idx] of treeChunks) {
    deferFn([chunkKey * 600 + 300, map.trees[idx[0] * 2 + 1] * U], () => {
    const crownMesh = new THREE.InstancedMesh(crownGeo, matCrown, idx.length);
    const trunkMesh = new THREE.InstancedMesh(trunkGeo, matTrunk, idx.length);
    const bushMesh = new THREE.InstancedMesh(bushGeo, matBush, idx.length);
    let nb = 0;
    idx.forEach((i, n) => {
      const x = map.trees[i * 2] * U, y = map.trees[i * 2 + 1] * U;
      if (G.onRoad(x, y)) { mm.makeScale(0, 0, 0); crownMesh.setMatrixAt(n, mm); trunkMesh.setMatrixAt(n, mm); return; } // 広い道の上には植えない
      const r1 = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1, r2 = Math.abs(Math.sin(x * 39.34 - y * 11.13) * 24634.6345) % 1;
      const s = 0.72 + r1 * 0.5;
      q.setFromAxisAngle(up, r2 * 6.283);
      sc.set(s * (0.9 + r2 * 0.25), s * (0.85 + r1 * 0.3), s);
      const terr = G.terrain(x, y);
      const h = terr > -1 ? Math.max(0.3, terr) : 0.3;
      mm.compose(new THREE.Vector3(x, h, -y), q, sc);
      crownMesh.setMatrixAt(n, mm); trunkMesh.setMatrixAt(n, mm);
      // 都心の常緑樹は冬でも濃い緑。湘南の松は従来どおり
      if (URBAN.on) tc.setHSL(0.31 + r2 * 0.05, 0.34 + r1 * 0.12, 0.13 + r1 * 0.06);
      else tc.setHSL(0.29 + r2 * 0.06, 0.26 + r1 * 0.1, 0.17 + r1 * 0.07);
      crownMesh.setColorAt(n, tc);
      if (r2 < 0.55) { // 根元の低い木（半分ほど）
        sc.set(0.7 + r1 * 0.8, 0.6 + r2 * 0.8, 0.7 + r2 * 0.6);
        mm.compose(new THREE.Vector3(x + (r1 - 0.5) * 3, h, -y + (r2 - 0.5) * 3), q, sc);
        bushMesh.setMatrixAt(nb, mm); tc.setHSL(0.26 + r1 * 0.08, 0.28, 0.19 + r2 * 0.07); bushMesh.setColorAt(nb, tc); nb++;
      }
    });
    bushMesh.count = nb;
    for (const m of [crownMesh, trunkMesh, bushMesh]) m.computeBoundingSphere();
    crownMesh.castShadow = true; trunkMesh.castShadow = true;
    scene.add(crownMesh, trunkMesh, bushMesh);
    });
  }

  // ヤシ（ヤシ科樹林の記号の所）
  const palms = map.palms ?? [];
  if (palms.length) deferFn([palms[0] * U, palms[1] * U], () => {
    const nP = palms.length / 2;
    const leaf = (a: number) => new THREE.ConeGeometry(0.5, 3.6, 3).rotateZ(Math.PI / 2 + 0.5).translate(1.6, 7.6, 0).rotateY(a);
    const palmTop = mergeGeometries([0, 1, 2, 3, 4, 5, 6].map((k) => leaf(k * 0.9)));
    const palmTrunk = new THREE.CylinderGeometry(0.22, 0.32, 8, 6).translate(0, 4, 0);
    const pt = new THREE.InstancedMesh(palmTop, new THREE.MeshLambertMaterial({ color: 0x4f7f3a, flatShading: true }), nP);
    const pk = new THREE.InstancedMesh(palmTrunk, new THREE.MeshLambertMaterial({ color: 0x8a7458 }), nP);
    for (let i = 0; i < nP; i++) {
      const x = palms[i * 2] * U, y = palms[i * 2 + 1] * U, s = 0.85 + (Math.abs(Math.sin(x * 7 + y)) % 0.4);
      q.setFromAxisAngle(up, x); sc.set(s, s, s); mm.compose(new THREE.Vector3(x, Math.max(0.3, G.terrain(x, y)), -y), q, sc);
      pt.setMatrixAt(i, mm); pk.setMatrixAt(i, mm);
    }
    pt.castShadow = true; scene.add(pt, pk);
  });

  // 江の島シーキャンドル（展望灯台、高さ約 60m、島の頂上）。湘南だけ（都心では作らない）
  if (!URBAN.on) {
    const lat = 35.29966, lon = 139.48073;
    const x = (lon - map.origin[1]) * 111320 * Math.cos(map.origin[0] * Math.PI / 180), y = (lat - map.origin[0]) * 111320;
    const g0 = G.terrain(x, y);
    const grp = new THREE.Group();
    const white = new THREE.MeshLambertMaterial({ color: 0xf2f4f6 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 5.5, 44, 12, 1, true), new THREE.MeshLambertMaterial({ color: 0xd9dee3, wireframe: false }));
    shaft.position.y = 22;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 50, 10), white); core.position.y = 25;
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 5, 4.5, 16), new THREE.MeshLambertMaterial({ color: 0xbfd8e8 })); deck.position.y = 47;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.5, 5, 16), white); roof.position.y = 52;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe9a8 })); lamp.position.y = 55.5;
    for (const m of [shaft, core, deck, roof]) m.castShadow = true;
    grp.add(shaft, core, deck, roof, lamp); grp.position.set(x, g0, -y); scene.add(grp);
  }

  // 富士山（実際の方角と距離：大磯から約 59km、新宿から約 95km）
  // 霞（大気遠近）：遠いほど空の色に寄せる。makeFar の遠景地形と同じ考え方で、こちらは少し弱め
  // （湘南では冬の朝の富士山が主役なので、遠景地形ほどは霞ませない）。
  // 東京では地球の丸みで山頂が約 700m 下がって見える分（仰角 約1.8°）だけ高さを下げ、大きく見えすぎを抑える。
  // 湘南は遠景地形（far.json）にも富士山が入っていて、その山頂（3648m）がコーンから突き出ないよう高さは下げない
  // （山麓の地形がコーンの裾から出るのは自然な重なりで、二重の山頂にはなっていないことを数値で確認済み）。
  const fx = (138.7274 - map.origin[1]) * 111320 * Math.cos(map.origin[0] * Math.PI / 180);
  const fy = (35.3606 - map.origin[0]) * 111320;
  const fDist = Math.hypot(fx, fy);
  const hazeF = 1 - Math.exp(-fDist / 110000); // 湘南 59km で 0.41、東京 100km で 0.60
  const hazeC = new THREE.Color(0xc4d6e6);
  const fH = URBAN.on ? 3776 - fDist * fDist / (2 * 6371000) : 3776;
  const fuji = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ConeGeometry(16000, fH, 48, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7c8db0).lerp(hazeC, hazeF), fog: false }));
  body.position.y = fH / 2;
  const capH = 1280 * fH / 3776;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(5400, capH, 48, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf4f7fb).lerp(hazeC, hazeF), fog: false }));
  cap.position.y = fH - capH / 2 + 2;
  fuji.add(body, cap); fuji.position.set(fx, -40, -fy);
  scene.add(fuji);
}

/** 文字の板（看板・札） */
/** 地図の道路データに無い舗装（駐車場など）：外周を三角形に分け、細かく割って地形に沿わせる */
export function paveAreas(scene: THREE.Scene, G: Ground, areas: { ring: [number, number][]; kind?: 'asphalt' | 'dirt' }[]) {
  const pos: number[] = [], col: number[] = [];
  const cA = new THREE.Color(0x9a9da0), cD = new THREE.Color(0xa8977a), c = new THREE.Color();
  const v = (x: number, y: number, base: THREE.Color) => {
    // 少しまだらに（補修の跡・汚れ）
    const n = Math.sin(x * 0.37 + y * 0.11) * Math.sin(y * 0.29 - x * 0.07);
    c.copy(base).multiplyScalar(1 + n * 0.035);
    pos.push(x, Math.max(0.3, G.terrain(x, y)) + PAVE_Y, -y); col.push(c.r, c.g, c.b);
  };
  const tri = (a: THREE.Vector2, b: THREE.Vector2, d: THREE.Vector2, base: THREE.Color, depth = 0): void => {
    const ab = a.distanceTo(b), bd = b.distanceTo(d), da = d.distanceTo(a), m = Math.max(ab, bd, da);
    if (m > 8 && depth < 12) { // 一番長い辺を半分に
      if (m === ab) { const h = a.clone().lerp(b, 0.5); tri(a, h, d, base, depth + 1); tri(h, b, d, base, depth + 1); }
      else if (m === bd) { const h = b.clone().lerp(d, 0.5); tri(a, b, h, base, depth + 1); tri(a, h, d, base, depth + 1); }
      else { const h = d.clone().lerp(a, 0.5); tri(a, b, h, base, depth + 1); tri(h, b, d, base, depth + 1); }
      return;
    }
    v(a.x, a.y, base); v(b.x, b.y, base); v(d.x, d.y, base);
  };
  for (const ar of areas) {
    const xs = ar.ring.map((p) => p[0]), ys = ar.ring.map((p) => p[1]);
    G.paved.push({ x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), ring: ar.ring });
    const ring = ar.ring.map(([x, y]) => new THREE.Vector2(x, y));
    if (THREE.ShapeUtils.isClockWise(ring)) ring.reverse(); // 反時計回り（上から見て表）
    const base = ar.kind === 'dirt' ? cD : cA;
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(ring, [])) tri(ring[i], ring[j], ring[k], base);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  m.receiveShadow = true; scene.add(m);
}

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

/** 高台の擁壁（コンクリート）と、上のフェンス（緑の金網） */
export function terraceWalls(scene: THREE.Scene, G: Ground) {
  const wp: number[] = [], fp: number[] = [];
  const quad = (o: number[], a: number[], b: number[], c: number[], d: number[]) => o.push(...a, ...b, ...c, ...a, ...c, ...d);
  const posts: THREE.Matrix4[] = [];
  for (const t of G.terraces) {
    const r = t.ring, top = t.level + PAVE_Y;
    const cw = THREE.ShapeUtils.isClockWise(r.map(([x, y]) => new THREE.Vector2(x, y)));
    for (let i = 0; i < r.length; i++) {
      if (!t.wall[i]) continue;
      const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
      const ox = cw ? -uy : uy, oy = cw ? ux : -ux; // 外向き
      const n = Math.max(1, Math.ceil(L / 3));
      for (let k = 0; k < n; k++) {
        const p0 = [a[0] + ux * L * k / n, a[1] + uy * L * k / n], p1 = [a[0] + ux * L * (k + 1) / n, a[1] + uy * L * (k + 1) / n];
        const g0 = Math.min(top, G.base(p0[0] + ox, p0[1] + oy)) - 0.4, g1 = Math.min(top, G.base(p1[0] + ox, p1[1] + oy)) - 0.4;
        quad(wp, [p0[0], top, -p0[1]], [p1[0], top, -p1[1]], [p1[0], g1, -p1[1]], [p0[0], g0, -p0[1]]);
        // 上端の笠木（少し厚く）
        const ix = -ox * 0.3, iy = -oy * 0.3;
        quad(wp, [p0[0] + ix, top + 0.12, -(p0[1] + iy)], [p1[0] + ix, top + 0.12, -(p1[1] + iy)], [p1[0], top + 0.12, -p1[1]], [p0[0], top + 0.12, -p0[1]]);
        quad(wp, [p0[0], top + 0.12, -p0[1]], [p1[0], top + 0.12, -p1[1]], [p1[0], top, -p1[1]], [p0[0], top, -p0[1]]);
        // フェンス（金網の面）
        const fx0 = p0[0] + ix, fy0 = p0[1] + iy, fx1 = p1[0] + ix, fy1 = p1[1] + iy;
        quad(fp, [fx0, top + 0.12, -fy0], [fx1, top + 0.12, -fy1], [fx1, top + 1.8, -fy1], [fx0, top + 1.8, -fy0]);
      }
      for (let s = 0; s <= L; s += 2.4) posts.push(new THREE.Matrix4().makeTranslation(a[0] + ux * s - ox * 0.3, top + 0.12 + 0.9, -(a[1] + uy * s - oy * 0.3)));
    }
  }
  const mk = (pos: number[], mat: THREE.Material) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m); return m; };
  if (wp.length) mk(wp, new THREE.MeshLambertMaterial({ color: 0xb9b6ae, side: THREE.DoubleSide })).castShadow = true;
  if (fp.length) {
    // 金網：細かい格子のテクスチャ
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!;
    x.strokeStyle = 'rgba(46,94,62,0.95)'; x.lineWidth = 3;
    for (let k = -64; k < 128; k += 16) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + 64, 64); x.stroke(); x.beginPath(); x.moveTo(k + 64, 0); x.lineTo(k, 64); x.stroke(); }
    const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    const uv: number[] = [];
    for (let i = 0; i < fp.length; i += 18) { // 1 枚 = 三角 2 つ
      const L = Math.hypot(fp[i + 3] - fp[i], fp[i + 5] - fp[i + 2]) / 0.5, H = 1.68 / 0.5;
      uv.push(0, 0, L, 0, L, H, 0, 0, L, H, 0, H);
    }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide })));
    const pg = new THREE.CylinderGeometry(0.03, 0.03, 1.8, 6);
    const im = new THREE.InstancedMesh(pg, new THREE.MeshLambertMaterial({ color: 0x2e5e3e }), posts.length);
    posts.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = true; scene.add(im);
    // 上と下の横棒
    const rp: number[] = [];
    for (let i = 0; i < fp.length; i += 18) for (const yy of [1.8, 0.12]) {
      const a = [fp[i], fp[i + 1] - 0.12 + yy, fp[i + 2]], b = [fp[i + 3], fp[i + 4] - 0.12 + yy, fp[i + 5]];
      quad(rp, [a[0], a[1] + 0.03, a[2]], [b[0], b[1] + 0.03, b[2]], [b[0], b[1] - 0.03, b[2]], [a[0], a[1] - 0.03, a[2]]);
    }
    mk(rp, new THREE.MeshLambertMaterial({ color: 0x2e5e3e, side: THREE.DoubleSide }));
  }
}
