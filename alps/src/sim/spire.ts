// 岩峰の頂：15 m 格子の標高データ（DEM10B）では、頂上が丸い小山になってしまう（細かな岩峰がならされる）。
// 槍ヶ岳は、穂先のまわりだけ国土地理院の 5 m 間隔の標高（DEM5A。yari-dem5.ts）に置きかえ、山頂を地理院地図の標高点（3180 m）に合わせる。
// 5 m 間隔でもならされる小槍（西の岩峰）は、データのふくらみの上に細い岩の頂を立てる。
// 地形を作る最初に 1 回だけ。道の高さ・勾配（ハシゴやクサリの場所）もこの地形から決まるので、歩く高さと見た目は一致する。
import { YARI_DEM5, YARI_DEM5_B64, YARI_TOP } from './yari-dem5.ts';

interface SubPeak {
  /** 主峰から見た向き（ラジアン。0 が +x＝東、+π/2 が +z＝南） */
  ang: number;
  /** 主峰からの水平距離（m） */
  dist: number;
  /** 主峰の頂上より何 m 低いか */
  drop: number;
  /** 頂の平らな所の半径・斜面の勾配（tan） */
  r0: number;
  slope: number;
  /** DEM5A を使うとき：データの頂に足す高さ（5 m 間隔でならされた分） */
  lift: number;
}

interface SpireDef {
  /** 山の名前（地図の地名） */
  at: string;
  /** 頂上の平らな所の半径（m） */
  plateau: number;
  /** 岩の三角錐の斜面の勾配（tan。1.6 ≒ 58°） */
  slope: number;
  /** 南北に長い（z の向きの距離をこの倍だけ縮めて測る） */
  stretchZ: number;
  /** 穂先の取り付き（岩の始まり）の高さ（主峰の頂上から何 m 下か） */
  baseDrop: number;
  /** 取り付きから下のガレの斜面の勾配 */
  apron: number;
  /** この半径（m）まで手を入れ、外側の 30 m でもとの地形に戻す */
  R: number;
  sub: SubPeak[];
  /** 国土地理院の 5 m 間隔の標高（DEM5A）に置きかえる（槍ヶ岳）。円錐に彫る値は使わない */
  dem5?: boolean;
}

const SPIRES: SpireDef[] = [
  {
    at: '槍ヶ岳', plateau: 6, slope: 1.6, stretchZ: 1.25, baseDrop: 68, apron: 0.36, R: 120, dem5: true,
    // 小槍：穂先の西の岩峰（山荘の広場から見上げると、穂先の左に並ぶ）。DEM5A では山頂の西 52 m に 3138 m の小さな頂があり、
    // 穂先との間は 3127〜3132 m の切れ込み。細い岩の塔なので 5 m 間隔ではならされる。データの頂に 4 m 足し、67° の岩の塔にする
    sub: [{ ang: Math.PI * 1.04, dist: 52, drop: 40, r0: 1.6, slope: 2.4, lift: 4 }],
  },
];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

let dem5: Float32Array | null = null;
function dem5Grid(): Float32Array {
  if (dem5) return dem5;
  const bin = atob(YARI_DEM5_B64);
  const dv = new DataView(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) dv.setUint8(i, bin.charCodeAt(i));
  const n = YARI_DEM5.n;
  dem5 = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) dem5[k] = 3000 + dv.getInt16(k * 2, true) / 10;
  return dem5;
}

/** 槍の穂先のまわりの DEM5A の高さ（2.5 m 格子を三次補間）。範囲の外は null */
export function yariDem5(x: number, z: number): number | null {
  const { x0, z0, step, n } = YARI_DEM5;
  const fx = (x - x0) / step, fz = (z - z0) / step;
  if (!(fx >= 1 && fz >= 1 && fx < n - 2 && fz < n - 2)) return null;
  const g = dem5Grid();
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  // Catmull-Rom
  const w = (t: number): [number, number, number, number] => [
    ((-t + 2) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((-3 * t + 4) * t + 1) * t / 2, (t - 1) * t * t / 2];
  const wu = w(u), wv = w(v);
  let y = 0;
  for (let b = 0; b < 4; b++) {
    const row = (j - 1 + b) * n + i - 1;
    y += wv[b] * (wu[0] * g[row] + wu[1] * g[row + 1] + wu[2] * g[row + 2] + wu[3] * g[row + 3]);
  }
  return y;
}

/** DEM5A をどれだけ効かせるか（範囲の中ほど 1、端の 20 m で 0 へ） */
export function yariDem5Weight(x: number, z: number): number {
  const { x0, z0, step, n } = YARI_DEM5;
  const L = (n - 1) * step;
  const d = Math.min(x - x0, x0 + L - x, z - z0, z0 + L - z) - step * 2;
  return d <= 0 ? 0 : d >= 20 ? 1 : smooth(0, 20, d);
}

/** 点 (x,z) から折れ線の集まりまでのいちばん近い距離 */
function distToLines(lines: [number, number][][], x: number, z: number, maxR: number): number {
  let best = Infinity;
  for (const L of lines) for (let i = 0; i + 1 < L.length; i++) {
    const [ax, az] = L[i], [bx, bz] = L[i + 1];
    if (Math.min(ax, bx) > x + maxR || Math.max(ax, bx) < x - maxR || Math.min(az, bz) > z + maxR || Math.max(az, bz) < z - maxR) continue;
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const u = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2));
    best = Math.min(best, Math.hypot(ax + dx * u - x, az + dz * u - z));
  }
  return best;
}

export interface SpireInfo {
  name: string;
  /** 主峰の頂上（格子の点） */
  x: number;
  z: number;
  y: number;
  /** 西の岩峰などの頂（r0：頂の丸みの半径、slope：まわりの岩の勾配） */
  subs: { x: number; z: number; y: number; r0: number; slope: number }[];
}

/**
 * 標高（h、格子）を彫り直す。places は地図の地名、paths は登山道の線（岩峰が道にかからないように）
 * 彫った山の情報を返す（描画で岩肌を付けるのに使う）
 */
export function sculptSpires(h: Float32Array, nx: number, nz: number, cell: number,
  places: { name: string; kind: string; x: number; z: number }[], paths: [number, number][][]): SpireInfo[] {
  const out: SpireInfo[] = [];
  for (const sp of SPIRES) {
    const pl = places.find((p) => p.kind === 'peak' && p.name === sp.at);
    if (!pl) continue;
    // 地名の近く（40 m）でいちばん高い格子の点を頂上にする
    let ti = -1, H0 = -Infinity;
    const r0 = Math.ceil(40 / cell);
    const px = Math.round(pl.x / cell), pz = Math.round(pl.z / cell);
    for (let iz = pz - r0; iz <= pz + r0; iz++) for (let ix = px - r0; ix <= px + r0; ix++) {
      if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
      if (Math.hypot(ix - px, iz - pz) * cell > 40) continue;
      const y = h[iz * nx + ix];
      if (y > H0) { H0 = y; ti = iz * nx + ix; }
    }
    if (ti < 0) continue;
    if (sp.dem5) { out.push(sculptDem5(h, nx, nz, cell, sp)); continue; }
    // 頂上の中心は、登山道が登り着く所（地名や格子の点とは十数 m ずれることがある）。道がなければ格子の点
    let cx = (ti % nx) * cell, cz = Math.floor(ti / nx) * cell, best = -Infinity;
    const bil = (x: number, z: number) => {
      const fx = Math.min(nx - 1.001, Math.max(0, x / cell)), fz = Math.min(nz - 1.001, Math.max(0, z / cell));
      const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, i = iz * nx + ix;
      return (h[i] * (1 - u) + h[i + 1] * u) * (1 - v) + (h[i + nx] * (1 - u) + h[i + nx + 1] * u) * v;
    };
    for (const L of paths) for (const [x, z] of L) {
      if (Math.hypot(x - pl.x, z - pl.z) > 40) continue;
      const y = bil(x, z);
      if (y > best) { best = y; cx = x; cz = z; }
    }
    const baseH = H0 - sp.baseDrop;
    // 主峰：平らな頂 → 急な岩の斜面 → 取り付きから下はゆるいガレ。もとの地形より高くはしない
    const cap = (r: number) => {
      const cone = r < sp.plateau ? H0 - 1.2 * (r / sp.plateau) ** 2 : H0 - 1.2 - sp.slope * (r - sp.plateau);
      const rb = sp.plateau + (H0 - 1.2 - baseH) / sp.slope;
      return Math.max(cone, baseH - sp.apron * (r - rb));
    };
    // 西の岩峰：道から離れた所だけ（道に 14 m より近ければ、向きを少しずつずらして探す）
    const subs: { x: number; z: number; y: number; r0: number; slope: number; R: number }[] = [];
    for (const sb of sp.sub) {
      const R = sb.r0 + (sb.drop + 8) / sb.slope;
      for (const da of [0, 0.15, -0.15, 0.3, -0.3, 0.45, -0.45]) {
        // 格子の点に合わせる（点の間だと、なめらかな補間で頂がならされる）
        const x = Math.round((cx + Math.cos(sb.ang + da) * sb.dist) / cell) * cell, z = Math.round((cz + Math.sin(sb.ang + da) * sb.dist) / cell) * cell;
        if (distToLines(paths, x, z, R + 20) < R * 0.6 + 8) continue;
        subs.push({ x, z, y: H0 - sb.drop, r0: sb.r0, slope: sb.slope, R });
        break;
      }
    }
    const Rc = Math.ceil((sp.R + 30) / cell);
    const ix0 = Math.round(cx / cell), iz0 = Math.round(cz / cell);
    for (let iz = iz0 - Rc; iz <= iz0 + Rc; iz++) for (let ix = ix0 - Rc; ix <= ix0 + Rc; ix++) {
      if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
      const x = ix * cell, z = iz * cell;
      const r = Math.hypot(x - cx, (z - cz) / sp.stretchZ);
      const w = 1 - smooth(sp.R, sp.R + 30, Math.hypot(x - cx, z - cz));
      if (w <= 0) continue;
      const i = iz * nx + ix;
      const y0 = h[i];
      let y = Math.min(y0, cap(r));
      for (const s of subs) {
        const d = Math.hypot(x - s.x, z - s.z);
        if (d > s.R) continue;
        const top = d < s.r0 ? s.y - 0.8 * (d / s.r0) ** 2 : s.y - 0.8 - s.slope * (d - s.r0);
        y = Math.max(y, top);
      }
      h[i] = y0 + (y - y0) * w;
    }
    out.push({ name: sp.at, x: cx, z: cz, y: H0, subs: subs.map((s) => ({ x: s.x, z: s.z, y: s.y, r0: s.r0, slope: s.slope })) });
  }
  return out;
}

/**
 * DEM5A に置きかえる（槍ヶ岳）。山頂は地理院地図の標高点。15 m 格子の点の高さを DEM5A の値にする（範囲の端でもとに戻す）。
 * 西の岩峰（小槍）は、DEM5A の小さな頂に、ならされた分を足した細い岩の塔を立てる（主峰でもデータの最高点は標高点より 2.4 m 低い）
 */
function sculptDem5(h: Float32Array, nx: number, nz: number, cell: number, sp: SpireDef): SpireInfo {
  const cx = YARI_TOP.x, cz = YARI_TOP.z, H0 = YARI_TOP.y;
  const subs: { x: number; z: number; y: number; r0: number; slope: number; R: number }[] = [];
  for (const sb of sp.sub) {
    // 決めた位置から 15 m 以内で、まわり 5 m のどこよりも高い所（尾根の斜面の途中ではなく、本当の頂）のいちばん高いもの
    const ox = cx + Math.cos(sb.ang) * sb.dist, oz = cz + Math.sin(sb.ang) * sb.dist;
    let bx = 0, bz = 0, by = -Infinity;
    for (let dz = -15; dz <= 15; dz += 0.5) for (let dx = -15; dx <= 15; dx += 0.5) {
      if (Math.hypot(dx, dz) > 15) continue;
      const x = ox + dx, z = oz + dz, y = yariDem5(x, z);
      if (y === null || y <= by) continue;
      let top = true;
      for (let a = 0; a < 16 && top; a++) {
        const q = yariDem5(x + Math.cos(a * Math.PI / 8) * 5, z + Math.sin(a * Math.PI / 8) * 5);
        if (q !== null && q >= y) top = false;
      }
      if (top) { bx = x; bz = z; by = y; }
    }
    if (!Number.isFinite(by)) continue;
    subs.push({ x: bx, z: bz, y: by + sb.lift, r0: sb.r0, slope: sb.slope, R: sb.r0 + 14 / sb.slope });
  }
  const { x0, z0, step, n } = YARI_DEM5;
  const L = (n - 1) * step;
  for (let iz = Math.max(0, Math.floor(z0 / cell)); iz <= Math.min(nz - 1, Math.ceil((z0 + L) / cell)); iz++) {
    for (let ix = Math.max(0, Math.floor(x0 / cell)); ix <= Math.min(nx - 1, Math.ceil((x0 + L) / cell)); ix++) {
      const x = ix * cell, z = iz * cell;
      const w = yariDem5Weight(x, z), y5 = yariDem5(x, z);
      if (w <= 0 || y5 === null) continue;
      const i = iz * nx + ix;
      let y = y5;
      for (const s of subs) {
        const d = Math.hypot(x - s.x, z - s.z);
        if (d < s.R) y = Math.max(y, d < s.r0 ? s.y - 0.8 * (d / s.r0) ** 2 : s.y - 0.8 - s.slope * (d - s.r0));
      }
      h[i] += (y - h[i]) * w;
    }
  }
  return { name: sp.at, x: cx, z: cz, y: H0, subs: subs.map((s) => ({ x: s.x, z: s.z, y: s.y, r0: s.r0, slope: s.slope })) };
}

/** 稜線の上の大きな小屋は、石垣を積んでならした平らな敷地に建つ。小屋のまわりの格子をその高さにならす */
const PADS: { at: string; r0: number; r1: number }[] = [
  { at: '槍ヶ岳山荘', r0: 32, r1: 56 },
];

export function levelPads(h: Float32Array, nx: number, nz: number, cell: number,
  places: { name: string; kind: string; x: number; z: number }[]) {
  const at = (x: number, z: number) => {
    const fx = Math.min(nx - 1.001, Math.max(0, x / cell)), fz = Math.min(nz - 1.001, Math.max(0, z / cell));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const k = j * nx + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + nx] * (1 - u) + h[k + nx + 1] * u) * v;
  };
  for (const P of PADS) {
    const pl = places.find((p) => p.kind === 'hut' && p.name === P.at);
    if (!pl) continue;
    const level = at(pl.x, pl.z);
    const i0 = Math.max(0, Math.floor((pl.x - P.r1) / cell)), i1 = Math.min(nx - 1, Math.ceil((pl.x + P.r1) / cell));
    const j0 = Math.max(0, Math.floor((pl.z - P.r1) / cell)), j1 = Math.min(nz - 1, Math.ceil((pl.z + P.r1) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const r = Math.hypot(i * cell - pl.x, j * cell - pl.z);
      const w = 1 - smooth(P.r0, P.r1, r);
      if (w <= 0) continue;
      const k = j * nx + i;
      h[k] += (level - h[k]) * w;
    }
  }
}
