// 槍ヶ岳の穂先：15 m 格子の標高データでは、頂上が丸い小山になってしまう（細かな岩峰がならされる）。
// 実際の姿（槍ヶ岳山荘のある肩から、急な岩の三角錐が 80 m ほど突き上がり、西に小さな岩峰が並ぶ）に彫り直す。
// 山頂の高さは変えない。頂上のまわりを削り、肩へ下るガレの斜面につなぐ。
// 地形を作る最初に 1 回だけ。道の高さ・勾配（ハシゴやクサリの場所）もこの地形から決まるので、歩く高さと見た目は一致する。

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
}

const SPIRES: SpireDef[] = [
  {
    at: '槍ヶ岳', plateau: 6, slope: 1.6, stretchZ: 1.25, baseDrop: 68, apron: 0.36, R: 120,
    // 小槍：穂先の西の岩峰（山荘の広場から見上げると、穂先の左に並ぶ）
    sub: [{ ang: Math.PI * 1.08, dist: 46, drop: 40, r0: 2.5, slope: 2.1 }],
  },
];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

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
  /** 西の岩峰などの頂 */
  subs: { x: number; z: number; y: number }[];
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
    out.push({ name: sp.at, x: cx, z: cz, y: H0, subs: subs.map((s) => ({ x: s.x, z: s.z, y: s.y })) });
  }
  return out;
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
