// 格子の上の経路探索（A*）。登山道の自動生成と、崩落後の迂回ルートの提案に使う
export interface Grid {
  nx: number;
  nz: number;
  cell: number;
  h: Float32Array;
  /** 各頂点の最大傾斜（tan） */
  slope: Float32Array;
  /** 登山道からの距離（m）。迂回探索で道の上を安くするのに使う */
  trailDist?: Float32Array;
}

export interface PathOpts {
  /** 進む向きの勾配（tan）の上限。これより急な辺は通らない */
  maxGrade: number;
  /** これより急な辺は手も使う区間（鎖場）として割高にする */
  comfortGrade?: number;
  /** 通れない頂点 */
  blocked?: (ix: number, iz: number) => boolean;
  /** 道から外れた区間の割増（迂回探索用）。0 で無効 */
  offTrail?: number;
  /** 探索を打ち切る展開数 */
  maxExpand?: number;
}

// 16 方向（桂馬跳びを含めると、斜めの道がガタガタになりにくい）
const DIRS: [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
  [1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1],
];

class Heap {
  ids: number[] = [];
  keys: number[] = [];
  get size() { return this.ids.length; }
  push(id: number, k: number) {
    const ids = this.ids, keys = this.keys;
    let i = ids.length;
    ids.push(id); keys.push(k);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= k) break;
      ids[i] = ids[p]; keys[i] = keys[p];
      i = p;
    }
    ids[i] = id; keys[i] = k;
  }
  pop(): number {
    const ids = this.ids, keys = this.keys;
    const top = ids[0];
    const lid = ids.pop()!, lk = keys.pop()!;
    const n = ids.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i, mk = lk;
        if (l < n && keys[l] < mk) { m = l; mk = keys[l]; }
        if (r < n && keys[r] < mk) { m = r; mk = keys[r]; }
        if (m === i) break;
        ids[i] = ids[m]; keys[i] = keys[m];
        i = m;
      }
      ids[i] = lid; keys[i] = lk;
    }
    return top;
  }
}

/** 2 点を結ぶ経路（頂点の座標列、m）。見つからなければ null */
export function findPath(g: Grid, from: [number, number], to: [number, number], o: PathOpts): [number, number][] | null {
  const { nx, nz, cell, h, slope } = g;
  const comfort = o.comfortGrade ?? 0.7;
  const toIdx = (x: number, z: number) => {
    const ix = Math.max(0, Math.min(nx - 1, Math.round(x / cell)));
    const iz = Math.max(0, Math.min(nz - 1, Math.round(z / cell)));
    return iz * nx + ix;
  };
  const s = toIdx(from[0], from[1]), t = toIdx(to[0], to[1]);
  const tx = t % nx, tz = (t - tx) / nx;
  const N = nx * nz;
  const gScore = new Float32Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const heap = new Heap();
  gScore[s] = 0;
  heap.push(s, 0);
  const maxExpand = o.maxExpand ?? N;
  let expanded = 0;
  while (heap.size) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    if (cur === t) break;
    closed[cur] = 1;
    if (++expanded > maxExpand) return null;
    const cx = cur % nx, cz = (cur - cx) / nx;
    const hc = h[cur];
    for (const [dx, dz] of DIRS) {
      const ax = cx + dx, az = cz + dz;
      if (ax < 0 || az < 0 || ax >= nx || az >= nz) continue;
      const nb = az * nx + ax;
      if (closed[nb]) continue;
      if (o.blocked && o.blocked(ax, az)) continue;
      const L = Math.hypot(dx, dz) * cell;
      const grade = Math.abs(h[nb] - hc) / L;
      if (grade > o.maxGrade) continue;
      let c = L * (1 + 2.5 * grade * grade);
      if (grade > comfort) c *= 1 + 8 * (grade - comfort);
      // 横に急な斜面（足場が悪い）を避け、尾根や台地を選ぶ
      const sl = slope[nb];
      if (sl > 0.8) c += L * (sl - 0.8) * 3;
      if (o.offTrail && g.trailDist) c *= 1 + o.offTrail * Math.min(1, g.trailDist[nb] / 6);
      const ng = gScore[cur] + c;
      if (ng < gScore[nb]) {
        gScore[nb] = ng;
        came[nb] = cur;
        const hx = (ax - tx) * cell, hz = (az - tz) * cell;
        heap.push(nb, ng + Math.hypot(hx, hz));
      }
    }
  }
  if (came[t] < 0 && s !== t) return null;
  const out: [number, number][] = [];
  for (let c = t; c >= 0; c = came[c]) {
    const x = c % nx, z = (c - x) / nx;
    out.push([x * cell, z * cell]);
    if (c === s) break;
  }
  return out.reverse();
}

/** Chaikin 法で角を丸める（端点は保つ） */
export function chaikin(pts: [number, number][], iters = 2): [number, number][] {
  let p = pts;
  for (let k = 0; k < iters; k++) {
    if (p.length < 3) return p;
    const q: [number, number][] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1];
      q.push([0.75 * ax + 0.25 * bx, 0.75 * az + 0.25 * bz]);
      q.push([0.25 * ax + 0.75 * bx, 0.25 * az + 0.75 * bz]);
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

/** 折れ線を等間隔に打ち直す */
export function resample(pts: [number, number][], step: number): [number, number][] {
  if (pts.length < 2) return pts.slice();
  const out: [number, number][] = [pts[0]];
  let carry = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    let d = step - carry;
    while (d <= L) {
      const t = d / L;
      out.push([ax + (bx - ax) * t, az + (bz - az) * t]);
      d += step;
    }
    carry = L - (d - step);
  }
  const last = pts[pts.length - 1];
  const tail = out[out.length - 1];
  if (Math.hypot(last[0] - tail[0], last[1] - tail[1]) > step * 0.3) out.push(last);
  else out[out.length - 1] = last;
  return out;
}
