// テスト用の山岳フィールド：槍ヶ岳〜大キレット〜北穂高岳をイメージした稜線を、尾根の「テント」を重ねて作る。
// 実在の地形の写しではなく、距離を縮めた架空の地形（北が -z、南が +z、西が -x、東が +x）。
import { makeNoise2, fbm, clamp, lerp, smoothstep, smax, smin, type Noise2 } from './noise.ts';
import { mulberry32, range } from './rng.ts';
import { findPath, chaikin, resample } from './pathfind.ts';

export const FIELD = { width: 1400, depth: 2400, cell: 5 } as const;

// 地表の種類（enum は使わず定数で持つ）
export const S = { FOREST: 0, MEADOW: 1, HAIMATSU: 2, SCREE: 3, ROCK: 4, SNOW: 5, TRAIL: 6, CHAIN: 7 } as const;
export type SurfaceId = (typeof S)[keyof typeof S];

export interface SurfaceInfo {
  name: string;
  /** 歩く速さの倍率 */
  speed: number;
  /** Pandolf 式の地表係数（大きいほど疲れる） */
  eta: number;
  /** 足を滑らせる基礎の危険度（1 秒あたり、斜度 25° のとき） */
  slip: number;
  /** 滑落中の摩擦係数 */
  mu: number;
  /** 手で岩角をつかめるか（滑落停止の窓の倍率） */
  grab: number;
}

export const SURFACES: Record<SurfaceId, SurfaceInfo> = {
  [S.FOREST]: { name: '樹林帯', speed: 0.85, eta: 1.5, slip: 0.00004, mu: 0.75, grab: 1.0 },
  [S.MEADOW]: { name: '草地・砂礫', speed: 0.9, eta: 1.3, slip: 0.00008, mu: 0.6, grab: 0.7 },
  [S.HAIMATSU]: { name: 'ハイマツ帯', speed: 0.55, eta: 2.1, slip: 0.00006, mu: 0.9, grab: 1.2 },
  [S.SCREE]: { name: 'ガレ場', speed: 0.7, eta: 1.8, slip: 0.0004, mu: 0.5, grab: 0.8 },
  [S.ROCK]: { name: '岩場', speed: 0.6, eta: 1.7, slip: 0.0005, mu: 0.42, grab: 1.0 },
  [S.SNOW]: { name: '雪渓', speed: 0.75, eta: 1.6, slip: 0.0009, mu: 0.12, grab: 0.35 },
  [S.TRAIL]: { name: '登山道', speed: 1.0, eta: 1.2, slip: 0.00004, mu: 0.55, grab: 0.8 },
  [S.CHAIN]: { name: '鎖場・ハシゴ', speed: 0.8, eta: 1.6, slip: 0.0004, mu: 0.42, grab: 1.4 },
};

export type TrailId = 'omote' | 'ridge' | 'yarisawa';

export interface TrailPt {
  x: number;
  z: number;
  y: number;
  /** 起点からの距離（m） */
  s: number;
  /** 進む向きの勾配（tan、登りが正） */
  grade: number;
  chain: boolean;
}

export interface Trail {
  id: TrailId;
  name: string;
  pts: TrailPt[];
  length: number;
}

export type PlaceKind = 'hut' | 'peak' | 'col' | 'trailhead' | 'exit';

export interface Place {
  id: string;
  name: string;
  kind: PlaceKind;
  x: number;
  z: number;
  y: number;
}

/** 落石から身を守れる大岩（岩陰） */
export interface Shelter {
  x: number;
  z: number;
  y: number;
  r: number;
}

/** 山小屋の建物（落石とプレイヤーの当たり判定用の箱） */
export interface HutBox {
  placeId: string;
  x: number;
  z: number;
  y: number;
  hw: number;
  hd: number;
  height: number;
}

export interface Terrain {
  seed: number;
  nx: number;
  nz: number;
  cell: number;
  width: number;
  depth: number;
  h: Float32Array;
  gx: Float32Array;
  gz: Float32Array;
  slope: Float32Array;
  /** 描画用の地表（登山道を重ねたもの） */
  surf: Uint8Array;
  /** 道を除いた自然の地表 */
  ground: Uint8Array;
  /** 道の種類（0 なし / 1 登山道 / 2 鎖場）。道から 4m 以内の頂点 */
  trailKind: Uint8Array;
  trailDist: Float32Array;
  signal: Float32Array;
  /** 風の当たりやすさ 0〜1（尾根・山頂で大きく、沢の中で小さい） */
  exposure: Float32Array;
  treeline: Float32Array;
  trails: Trail[];
  /** 登山道の点の索引（8m 四方の升目 → [道の番号, 点の番号]） */
  trailIndex: Map<number, [number, number][]>;
  places: Place[];
  shelters: Shelter[];
  huts: HutBox[];
  spire: { x: number; z: number; top: number };
  /** 地形を変えた回数（描画の更新用） */
  rev: number;
}

// ---------------------------------------------------------------- 尾根（テント）の定義

interface CrestCtl {
  x: number;
  z: number;
  /** 稜線の標高 */
  e: number;
  /** 稜線の丸み（m）。小屋の肩は広く、キレットは細い */
  r: number;
  /** 進行方向の右手（+側）の稜線直下の傾斜（tan） */
  kp: number;
  /** 左手（-側）の傾斜 */
  kn: number;
  /** 稜線上のギザギザ（ジャンダルム）の高さ */
  pin: number;
}

interface RidgeDef {
  name: string;
  relief: number;
  /** 斜面の「広くゆるい成分」の傾斜（tan）。稜線から離れると最後はこの傾斜に近づく */
  broad: number;
  gully: number;
  ctl: CrestCtl[];
}


const c = (x: number, z: number, e: number, r: number, kp: number, kn: number, pin = 2): CrestCtl => ({ x, z, e, r, kp, kn, pin });

// 主稜線（北→南）。+側＝東（信州側・槍沢）、-側＝西（飛騨側、より切り立つ）
const MAIN: RidgeDef = {
  name: '主稜線',
  relief: 1000,
  broad: 0.62,
  gully: 0,
  ctl: [
    c(515, -120, 2880, 6, 1.4, 1.7),
    c(530, 80, 2990, 6, 1.35, 1.7, 3),
    c(552, 290, 3070, 10, 1.1, 1.7),
    c(566, 430, 3072, 26, 0.85, 1.6, 0),
    c(574, 570, 3096, 10, 0.8, 1.6, 2),
    c(562, 770, 3082, 9, 0.85, 1.6, 2),
    c(572, 950, 3052, 9, 1.0, 1.6, 2),
    c(562, 1110, 3030, 20, 1.15, 1.6, 0),
    c(556, 1260, 2950, 5, 1.6, 1.75, 3),
    c(550, 1410, 2800, 3, 1.7, 1.9, 4),
    c(548, 1500, 2752, 4, 1.7, 1.9, 3),
    c(551, 1580, 2826, 2, 1.8, 2.0, 6),
    c(547, 1665, 2795, 3, 1.8, 2.0, 5),
    c(551, 1785, 2885, 2, 1.8, 2.0, 6),
    c(556, 1895, 2990, 4, 1.6, 1.8, 4),
    c(561, 2000, 3090, 20, 1.3, 1.6, 0),
    c(566, 2085, 3104, 8, 1.3, 1.6, 2),
    c(575, 2260, 3040, 6, 1.4, 1.7, 3),
    c(582, 2560, 3080, 6, 1.4, 1.7, 3),
  ],
};

// 東鎌尾根（槍ヶ岳山荘から東へ。表銀座：燕山荘・大天井岳・西岳から来る道）。+側＝北
const EAST_KAMA: RidgeDef = {
  name: '東鎌尾根',
  relief: 850,
  broad: 0.42,
  gully: 0,
  ctl: [
    c(566, 430, 3060, 12, 1.0, 1.0, 0),
    c(700, 410, 3000, 5, 1.15, 1.05, 3),
    c(850, 388, 2930, 4, 1.15, 1.05, 3),
    c(1000, 420, 2850, 10, 1.0, 0.95, 0),
    c(1150, 400, 2810, 5, 1.05, 1.0, 3),
    c(1300, 386, 2740, 6, 1.05, 1.0, 2),
    c(1560, 380, 2620, 6, 1.05, 1.0, 2),
  ],
};

// 南岳から東へ下る支尾根（槍沢の南の壁）。+側＝北
const SOUTH_SPUR: RidgeDef = {
  name: '中岳東尾根',
  relief: 800,
  broad: 0.42,
  gully: 0,
  ctl: [
    c(570, 930, 3040, 8, 1.1, 1.2, 0),
    c(760, 990, 2800, 5, 1.15, 1.25, 3),
    c(960, 1080, 2630, 6, 1.1, 1.15, 2),
    c(1160, 1180, 2520, 8, 1.0, 1.05, 1),
    c(1560, 1340, 2420, 10, 0.95, 0.95, 1),
  ],
};

const RIDGES = [MAIN, EAST_KAMA, SOUTH_SPUR];

// ---------------------------------------------------------------- 曲線の補間

interface CrestSample extends CrestCtl {
  s: number;
  tx: number;
  tz: number;
  /** 稜線の標高を前後 ±数百 m で均したもの（稜線から離れた斜面は、局所的な鞍部やピークに引きずられない） */
  eS: number;
  kpS: number;
  knS: number;
}

const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) => {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
};

function sampleRidge(def: RidgeDef, step: number): CrestSample[] {
  const P = def.ctl;
  const out: CrestSample[] = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    const L = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    const n = Math.max(1, Math.ceil(L / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push({
        x: catmull(p0.x, p1.x, p2.x, p3.x, t),
        z: catmull(p0.z, p1.z, p2.z, p3.z, t),
        e: catmull(p0.e, p1.e, p2.e, p3.e, t),
        r: lerp(p1.r, p2.r, t),
        kp: lerp(p1.kp, p2.kp, t),
        kn: lerp(p1.kn, p2.kn, t),
        pin: lerp(p1.pin, p2.pin, t),
        s: 0, tx: 0, tz: 0, eS: 0, kpS: 0, knS: 0,
      });
    }
  }
  const last = P[P.length - 1];
  out.push({ ...last, s: 0, tx: 0, tz: 0, eS: 0, kpS: 0, knS: 0 });
  let s = 0;
  for (let i = 0; i < out.length; i++) {
    if (i > 0) s += Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z);
    out[i].s = s;
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)];
    const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    out[i].tx = (b.x - a.x) / L;
    out[i].tz = (b.z - a.z) / L;
  }
  // ガウスで均す（σ = 220m）
  const sigma = 220;
  for (let i = 0; i < out.length; i++) {
    let se = 0, sp = 0, sn = 0, w = 0;
    for (let j = 0; j < out.length; j++) {
      const ds = out[j].s - out[i].s;
      if (Math.abs(ds) > 3 * sigma) continue;
      const g = Math.exp(-(ds * ds) / (2 * sigma * sigma));
      se += out[j].e * g; sp += out[j].kp * g; sn += out[j].kn * g; w += g;
    }
    out[i].eS = se / w; out[i].kpS = sp / w; out[i].knS = sn / w;
  }
  return out;
}

/** 折れ線への最近点：距離（+側が正）と、区間内の補間位置 */
function closest(samples: { x: number; z: number }[], x: number, z: number): { i: number; t: number; d2: number; side: number; over: number } {
  let best = { i: 0, t: 0, d2: Infinity, side: 0, over: 0 };
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i], b = samples[i + 1];
    const ex = b.x - a.x, ez = b.z - a.z;
    const L2 = ex * ex + ez * ez || 1;
    const raw = ((x - a.x) * ex + (z - a.z) * ez) / L2;
    const t = raw < 0 ? 0 : raw > 1 ? 1 : raw;
    const px = a.x + ex * t, pz = a.z + ez * t;
    const dx = x - px, dz = z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 < best.d2) {
      // +側：南向きの尾根なら東、東向きの尾根なら北（dx·(-ez) + dz·ex が負の側）
      // over：始点より手前にはみ出した距離（支尾根が主稜線の向こうへ伸びないようにする）
      best = { i, t, d2, side: dx * -ez + dz * ex < 0 ? 1 : -1, over: i === 0 && raw < 0 ? -raw * Math.sqrt(L2) : 0 };
    }
  }
  return best;
}

// ---------------------------------------------------------------- 生成

export interface GenOptions {
  seed?: number;
}

export function generateTerrain(opts: GenOptions = {}): Terrain {
  const seed = opts.seed ?? 3180;
  const { width, depth, cell } = FIELD;
  const nx = Math.round(width / cell) + 1, nz = Math.round(depth / cell) + 1;
  const N = nx * nz;
  const nA = makeNoise2(seed), nB = makeNoise2(seed + 1), nC = makeNoise2(seed + 2), nD = makeNoise2(seed + 3);
  const ridges = RIDGES.map((r) => ({ def: r, smp: sampleRidge(r, 20) }));

  // 槍の穂先：主稜線の上に立つ尖塔
  const yariIdx = nearestSample(ridges[0].smp, 330);
  const spire = { x: ridges[0].smp[yariIdx].x - 4, z: 322, top: 0 };

  const h = new Float32Array(N);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const x = ix * cell, z = iz * cell;
      let H = -Infinity;
      let mainSigned = 0, dRidge = Infinity;
      for (const { def, smp } of ridges) {
        const q = closest(smp, x, z);
        const a = smp[q.i], b = smp[Math.min(smp.length - 1, q.i + 1)];
        const s = lerp(a.s, b.s, q.t);
        const r = lerp(a.r, b.r, q.t);
        const pin = lerp(a.pin, b.pin, q.t);
        const d = Math.sqrt(q.d2);
        const dd = Math.sqrt(d * d + r * r) - r;
        // 稜線の近くは稜線そのものの高さ・傾斜、離れるほど均した値
        const far = smoothstep(20, 380, dd);
        const e = lerp(lerp(a.e, b.e, q.t), lerp(a.eS, b.eS, q.t), far);
        const k = q.side > 0 ? lerp(lerp(a.kp, b.kp, q.t), lerp(a.kpS, b.kpS, q.t), far) : lerp(lerp(a.kn, b.kn, q.t), lerp(a.knS, b.knS, q.t), far);
        // 稜線直下は急で、離れるほど緩くなる凹型の斜面（岩壁 → ガレの裾 → 谷）。
        // 急な成分（稜線近くだけ効く）と、広くゆるい成分の 2 つを足す
        const k1 = Math.max(0.15, k - def.broad), D1 = 120 * k1;
        const D2 = def.relief;
        let hv = e - D1 * (1 - Math.exp((-dd * k1) / D1)) - D2 * (1 - Math.exp((-dd * def.broad) / D2));
        dRidge = Math.min(dRidge, d);
        if (def === MAIN) mainSigned = q.side * d;
        // 支尾根（どれも主稜線の東側）は、付け根より先や主稜線の西側へは伸ばさない
        else hv -= Math.max(q.over, -mainSigned) * 2.5;
        // 稜線上のギザギザ（ジャンダルム）。稜線のすぐそばだけ
        if (pin > 0 && dd < 60) {
          const pn = 1 - Math.abs(nA(s / 34, 3.7 + def.relief * 0.01));
          hv += pin * pn * pn * pn * Math.exp(-dd / 9);
        }
        H = H < -1e8 ? hv : smax(H, hv, 26);
      }
      // 槍の穂先
      const sx = x - spire.x, sz = (z - spire.z) * 1.15;
      const rho = Math.hypot(sx, sz) * (1 + 0.12 * nD(x / 18, z / 18));
      if (rho < 60) H += 112 * Math.pow(1 - rho / 60, 1.05) + 6 * (1 - rho / 60) * nA(x / 7, z / 7);
      // 全体の起伏と、水の通り道のきっかけになる中くらいの凹凸、細かい岩のでこぼこ
      // 稜線の形は保ち、斜面の大きな平面を崩す
      const face = 0.25 + 0.75 * smoothstep(15, 160, dRidge);
      H += face * (24 * fbm(nC, x / 240, z / 240, 3) + 14 * fbm(nB, x / 110, z / 110, 3) + 5 * fbm(nA, x / 40 + 9, z / 40, 2)) + 2 * fbm(nD, x / 22, z / 22, 3);
      h[iz * nx + ix] = H;
    }
  }
  // 斜面を流れる水が刻むルンゼ（ガリー）と、それが集まる沢
  flowCarve(h, nx, nz, cell, 1.0);
  flowCarve(h, nx, nz, cell, 0.5);
  for (let i = 0; i < N; i++) h[i] = smax(h[i], 2060, 30);

  const t: Terrain = {
    seed, nx, nz, cell, width, depth, h,
    gx: new Float32Array(N), gz: new Float32Array(N), slope: new Float32Array(N),
    surf: new Uint8Array(N), ground: new Uint8Array(N), trailKind: new Uint8Array(N), trailDist: new Float32Array(N).fill(60), signal: new Float32Array(N), exposure: new Float32Array(N),
    treeline: new Float32Array(N),
    trails: [], trailIndex: new Map(), places: [], shelters: [], huts: [], spire, rev: 0,
  };
  spire.top = maxHeightNear(t, spire.x, spire.z, 20);

  // ---- 地名（稜線の上の点から決める）
  const main = ridges[0].smp, ek = ridges[1].smp;
  const onMain = (z: number, dx = 0) => { const p = main[nearestSample(main, z)]; return { x: p.x + dx, z: p.z }; };
  const yariSanso = onMain(452, 10);
  const minami = onMain(1112, 10);
  const kitaho = onMain(1992, 10);
  const lowCol = lowestOnCrest(t, main, 1440, 1560);
  const hasegawa = highestOnCrest(t, main, 1545, 1615);
  const places: Place[] = [
    { id: 'start', name: '東鎌尾根（西岳・燕山荘方面）', kind: 'trailhead', x: 1385, z: crestZAt(ek, 1385), y: 0 },
    { id: 'mizumata', name: '水俣乗越', kind: 'col', x: 1000, z: crestZAt(ek, 1000), y: 0 },
    { id: 'yarisanso', name: '槍ヶ岳山荘', kind: 'hut', x: yariSanso.x, z: yariSanso.z, y: 0 },
    { id: 'yari', name: '槍ヶ岳 3180m', kind: 'peak', x: spire.x, z: spire.z, y: 0 },
    { id: 'ookui', name: '大喰岳', kind: 'peak', ...onMain(570), y: 0 },
    { id: 'nakadake', name: '中岳', kind: 'peak', ...onMain(770), y: 0 },
    { id: 'minami', name: '南岳小屋', kind: 'hut', x: minami.x, z: minami.z, y: 0 },
    { id: 'kiretto', name: '大キレット', kind: 'col', x: lowCol.x, z: lowCol.z, y: 0 },
    { id: 'hasegawa', name: '長谷川ピーク', kind: 'peak', x: hasegawa.x, z: hasegawa.z, y: 0 },
    { id: 'kitaho', name: '北穂高小屋', kind: 'hut', x: kitaho.x, z: kitaho.z, y: 0 },
    { id: 'exit', name: '槍沢（横尾・上高地方面）', kind: 'exit', ...lowestAlong(t, 1385, 560, 1250), y: 0 },
  ];
  t.places = places;

  // 小屋の敷地を平らにする
  for (const p of places) if (p.kind === 'hut') flatten(t, p.x, p.z, 15, 30);
  computeGrad(t);

  // ---- 登山道（A* で斜面に合わせて自動で引く）
  const P = (id: string) => places.find((p) => p.id === id)!;
  const legs: { id: TrailId; name: string; way: string[]; maxGrade: number; comfort: number }[] = [
    { id: 'omote', name: '東鎌尾根', way: ['start', 'mizumata', 'yarisanso'], maxGrade: 0.9, comfort: 0.55 },
    { id: 'ridge', name: '縦走路（槍〜大キレット〜北穂）', way: ['yarisanso', 'ookui', 'nakadake', 'minami', 'kiretto', 'hasegawa', 'kitaho'], maxGrade: 1.35, comfort: 0.6 },
    { id: 'yarisawa', name: '槍沢ルート（エスケープ）', way: ['yarisanso', 'exit'], maxGrade: 0.6, comfort: 0.45 },
  ];
  const rawTrails: { id: TrailId; name: string; xy: [number, number][] }[] = [];
  for (const leg of legs) {
    let xy: [number, number][] = [];
    for (let i = 0; i < leg.way.length - 1; i++) {
      const a = P(leg.way[i]), b = P(leg.way[i + 1]);
      const seg = findPath(t, [a.x, a.z], [b.x, b.z], { maxGrade: leg.maxGrade, comfortGrade: leg.comfort });
      if (!seg) throw new Error(`登山道を引けない: ${leg.way[i]} → ${leg.way[i + 1]}`);
      seg[0] = [a.x, a.z];
      seg[seg.length - 1] = [b.x, b.z];
      xy = xy.length ? xy.concat(seg.slice(1)) : seg;
    }
    rawTrails.push({ id: leg.id, name: leg.name, xy: resample(chaikin(xy, 3), 2) });
  }
  t.trails = rawTrails.map((r) => buildTrail(t, r.id, r.name, r.xy));
  indexTrails(t);
  carveTrails(t);
  for (const p of places) if (p.kind === 'hut') flatten(t, p.x, p.z, 13, 22);
  computeGrad(t);
  for (const tr of t.trails) for (const p of tr.pts) p.y = heightAt(t, p.x, p.z);
  for (const tr of t.trails) updateGrades(tr);
  for (const p of places) p.y = p.id === 'yari' ? spire.top : heightAt(t, p.x, p.z);

  classify(t, nA, nC);
  computeSignal(t);
  placeShelters(t, mulberry32(seed + 77));
  t.huts = places.filter((p) => p.kind === 'hut').map((p) => ({ placeId: p.id, x: p.x + 9, z: p.z, y: p.y, hw: 6, hd: 4, height: 6 }));
  return t;
}

function nearestSample(smp: { z: number }[], z: number): number {
  let bi = 0, bd = Infinity;
  smp.forEach((p, i) => { const d = Math.abs(p.z - z); if (d < bd) { bd = d; bi = i; } });
  return bi;
}

function crestZAt(smp: { x: number; z: number }[], x: number): number {
  let bi = 0, bd = Infinity;
  smp.forEach((p, i) => { const d = Math.abs(p.x - x); if (d < bd) { bd = d; bi = i; } });
  return smp[bi].z;
}

function lowestOnCrest(t: Terrain, smp: CrestSample[], z0: number, z1: number) {
  let best = { x: 0, z: 0, y: Infinity };
  for (let z = z0; z <= z1; z += 2) {
    const p = smp[nearestSample(smp, z)];
    const x = crestXAt(t, p.x, z);
    const y = heightAt(t, x, z);
    if (y < best.y) best = { x, z, y };
  }
  return best;
}
function highestOnCrest(t: Terrain, smp: CrestSample[], z0: number, z1: number) {
  let best = { x: 0, z: 0, y: -Infinity };
  for (let z = z0; z <= z1; z += 2) {
    const p = smp[nearestSample(smp, z)];
    const x = crestXAt(t, p.x, z);
    const y = heightAt(t, x, z);
    if (y > best.y) best = { x, z, y };
  }
  return best;
}
/** 東西方向に ±20m 探して、いちばん高い x（実際の稜線の位置） */
function crestXAt(t: Terrain, x0: number, z: number): number {
  let bx = x0, by = -Infinity;
  for (let x = x0 - 20; x <= x0 + 20; x += 1) {
    const y = heightAt(t, x, z);
    if (y > by) { by = y; bx = x; }
  }
  return bx;
}

function maxHeightNear(t: Terrain, x: number, z: number, r: number): number {
  let m = -Infinity;
  for (let dz = -r; dz <= r; dz += 1) for (let dx = -r; dx <= r; dx += 1) m = Math.max(m, heightAt(t, x + dx, z + dz));
  return m;
}

function flatten(t: Terrain, x: number, z: number, r0: number, r1: number) {
  const target = heightAt(t, x, z);
  forEachVertexNear(t, x, z, r1, (i, d) => {
    const w = 1 - smoothstep(r0, r1, d);
    t.h[i] = lerp(t.h[i], target, w);
  });
}

function forEachVertexNear(t: Terrain, x: number, z: number, r: number, f: (i: number, d: number, ix: number, iz: number) => void) {
  const { nx, nz, cell } = t;
  const ix0 = Math.max(0, Math.floor((x - r) / cell)), ix1 = Math.min(nx - 1, Math.ceil((x + r) / cell));
  const iz0 = Math.max(0, Math.floor((z - r) / cell)), iz1 = Math.min(nz - 1, Math.ceil((z + r) / cell));
  for (let iz = iz0; iz <= iz1; iz++) {
    for (let ix = ix0; ix <= ix1; ix++) {
      const d = Math.hypot(ix * cell - x, iz * cell - z);
      if (d <= r) f(iz * t.nx + ix, d, ix, iz);
    }
  }
}

export function computeGrad(t: Terrain, ix0 = 0, iz0 = 0, ix1 = t.nx - 1, iz1 = t.nz - 1) {
  const { nx, nz, cell, h } = t;
  for (let iz = iz0; iz <= iz1; iz++) {
    for (let ix = ix0; ix <= ix1; ix++) {
      const i = iz * nx + ix;
      const xl = Math.max(0, ix - 1), xr = Math.min(nx - 1, ix + 1);
      const zl = Math.max(0, iz - 1), zr = Math.min(nz - 1, iz + 1);
      const gx = (h[iz * nx + xr] - h[iz * nx + xl]) / ((xr - xl) * cell);
      const gz = (h[zr * nx + ix] - h[zl * nx + ix]) / ((zr - zl) * cell);
      t.gx[i] = gx;
      t.gz[i] = gz;
      t.slope[i] = Math.hypot(gx, gz);
    }
  }
}

function buildTrail(t: Terrain, id: TrailId, name: string, xy: [number, number][]): Trail {
  const raw = xy.map(([x, z]) => heightAt(t, x, z));
  // 道の高さは前後を均して、ギザギザを削る（道を付けたぶん地形も削る）
  const W = 5;
  const ys = raw.map((_, i) => {
    let s = 0, n = 0;
    for (let k = -W; k <= W; k++) {
      const j = i + k;
      if (j < 0 || j >= raw.length) continue;
      const w = 1 - Math.abs(k) / (W + 1);
      s += raw[j] * w;
      n += w;
    }
    return s / n;
  });
  let s = 0;
  const pts: TrailPt[] = xy.map(([x, z], i) => {
    if (i > 0) s += Math.hypot(x - xy[i - 1][0], z - xy[i - 1][1]);
    return { x, z, y: ys[i], s, grade: 0, chain: false };
  });
  const tr: Trail = { id, name, pts, length: s };
  updateGrades(tr);
  return tr;
}

function updateGrades(tr: Trail) {
  const p = tr.pts;
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 2)], b = p[Math.min(p.length - 1, i + 2)];
    const L = b.s - a.s || 1;
    p[i].grade = (b.y - a.y) / L;
  }
  // 急な区間（約 37° 超）は鎖場・ハシゴ扱い。前後に少し広げる
  const steep = p.map((q) => Math.abs(q.grade) > 0.75);
  for (let i = 0; i < p.length; i++) {
    let on = false;
    for (let k = -2; k <= 2 && !on; k++) on = steep[Math.min(p.length - 1, Math.max(0, i + k))];
    p[i].chain = on;
  }
}

function carveTrails(t: Terrain) {
  const N = t.nx * t.nz;
  const target = new Float32Array(N);
  t.trailDist.fill(60);
  for (const tr of t.trails) {
    for (const p of tr.pts) {
      forEachVertexNear(t, p.x, p.z, 40, (i, d) => {
        if (d < t.trailDist[i]) {
          t.trailDist[i] = d;
          target[i] = p.y;
        }
      });
    }
  }
  for (let i = 0; i < N; i++) {
    const d = t.trailDist[i];
    if (d < 11) t.h[i] = lerp(t.h[i], target[i], 1 - smoothstep(2.5, 11, d));
  }
}

function boxBlur(src: Float32Array, nx: number, nz: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      let s = 0, n = 0;
      for (let k = -r; k <= r; k++) { const x = ix + k; if (x >= 0 && x < nx) { s += src[iz * nx + x]; n++; } }
      tmp[iz * nx + ix] = s / n;
    }
  }
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      let s = 0, n = 0;
      for (let k = -r; k <= r; k++) { const z = iz + k; if (z >= 0 && z < nz) { s += tmp[z * nx + ix]; n++; } }
      out[iz * nx + ix] = s / n;
    }
  }
  return out;
}

function classify(t: Terrain, nA: Noise2, nC: Noise2) {
  const { nx, nz, cell, h, slope } = t;
  const hb = boxBlur(h, nx, nz, 5);
  // 道の点ごとの「鎖場か」を頂点へ写す
  const chainNear = new Uint8Array(nx * nz);
  for (const tr of t.trails) for (const p of tr.pts) if (p.chain) forEachVertexNear(t, p.x, p.z, 4, (i) => { chainNear[i] = 1; });
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const i = iz * nx + ix;
      const x = ix * cell, z = iz * cell;
      const y = h[i];
      const deg = Math.atan(slope[i]) * 57.2958;
      const tl = 2560 + 60 * nA(x / 160, z / 160);
      t.treeline[i] = tl;
      const patch = nC(x / 45 + 11, z / 45 - 4);
      const concave = hb[i] - y;
      let s: SurfaceId;
      if (deg > 41) s = S.ROCK;
      else if (y < tl && deg < 38) s = S.FOREST;
      // 雪渓：標高 2500〜2900 の東・北向きの窪み（ルンゼの底）に残る
      else if (y > 2480 && y < 2900 && deg < 34 && deg > 8 && concave > 2.5 && t.gx[i] < 0.15 && patch > -0.25) s = S.SNOW;
      else if (y < tl + 170 && deg < 30) s = patch > 0.05 ? S.HAIMATSU : S.MEADOW;
      else if (deg > 29) s = patch > 0.45 ? S.ROCK : S.SCREE;
      else s = patch > 0.25 ? S.SCREE : S.MEADOW;
      t.ground[i] = s;
      t.trailKind[i] = t.trailDist[i] < 4 ? (chainNear[i] ? 2 : 1) : 0;
      t.surf[i] = t.trailDist[i] < 2.6 ? (chainNear[i] ? S.CHAIN : S.TRAIL) : s;
    }
  }
}

function computeSignal(t: Terrain) {
  const { nx, nz, h } = t;
  const hb = boxBlur(h, nx, nz, 12);
  for (let i = 0; i < nx * nz; i++) {
    const open = h[i] - hb[i];
    t.signal[i] = smoothstep(2820, 3060, h[i]) * smoothstep(-8, 12, open);
    t.exposure[i] = 0.25 + 0.75 * smoothstep(-12, 18, open) * (0.5 + 0.5 * smoothstep(2600, 3050, h[i]));
  }
  for (const p of t.places) {
    if (p.kind !== 'hut') continue;
    forEachVertexNear(t, p.x, p.z, 45, (i, d) => { t.signal[i] = Math.max(t.signal[i], 1 - smoothstep(25, 45, d)); });
  }
}

function placeShelters(t: Terrain, rng: () => number) {
  for (const tr of t.trails) {
    let next = range(rng, 20, 50);
    for (const p of tr.pts) {
      if (p.s < next) continue;
      next = p.s + range(rng, 45, 85);
      const [gx, gz] = gradAt(t, p.x, p.z);
      const g = Math.hypot(gx, gz);
      if (g < 0.3) continue;
      // 斜面の上側（落石が来る側）に置く
      const ux = gx / g, uz = gz / g;
      const r = range(rng, 1.3, 2.1);
      const x = p.x + ux * (r + 1.4), z = p.z + uz * (r + 1.4);
      const nearHut = t.places.some((q) => q.kind === 'hut' && Math.hypot(q.x - x, q.z - z) < 25);
      if (nearHut) continue;
      t.shelters.push({ x, z, y: heightAt(t, x, z) + r * 0.55, r });
    }
  }
}

/** x を固定して z の範囲でいちばん低い点（沢の出口） */
function lowestAlong(t: Terrain, x: number, z0: number, z1: number) {
  let best = { x, z: z0, y: Infinity };
  for (let z = z0; z <= z1; z += 2) {
    const y = heightAt(t, x, z);
    if (y < best.y) best = { x, z, y };
  }
  return { x: best.x, z: best.z };
}

/**
 * 流水による侵食（1 回分）。各点から最も急に下る隣へ水を流し、集まった水の量（集水面積）と
 * 傾斜に応じて削る（ストリームパワー則 E = K·A^0.5·S^0.5 の簡略版）。
 * 稜線の雨はすぐ分かれて流れるので削れず、下るほど沢が深くなる
 */
function flowCarve(h: Float32Array, nx: number, nz: number, cell: number, K: number) {
  const N = nx * nz;
  const order = new Uint32Array(N);
  for (let i = 0; i < N; i++) order[i] = i;
  order.sort((a, b) => h[b] - h[a]);
  const acc = new Float32Array(N).fill(1);
  const recv = new Int32Array(N).fill(-1);
  const sl = new Float32Array(N);
  const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const i = iz * nx + ix;
      let best = 0, bi = -1;
      for (const [dx, dz] of D8) {
        const x = ix + dx, z = iz + dz;
        if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
        const j = z * nx + x;
        const g = (h[i] - h[j]) / (Math.hypot(dx, dz) * cell);
        if (g > best) { best = g; bi = j; }
      }
      recv[i] = bi;
      sl[i] = best;
    }
  }
  for (let k = 0; k < N; k++) {
    const i = order[k];
    if (recv[i] >= 0) acc[recv[i]] += acc[i];
  }
  const cut = new Float32Array(N);
  for (let i = 0; i < N; i++) cut[i] = K * Math.sqrt(Math.min(acc[i], 1500) - 1) * Math.sqrt(Math.min(sl[i], 1.2));
  const sm = boxBlur(cut, nx, nz, 1);
  for (let i = 0; i < N; i++) h[i] -= sm[i];
}

// ---------------------------------------------------------------- 問い合わせ

const clampIdx = (v: number, n: number) => (v < 0 ? 0 : v > n - 1 ? n - 1 : v);

/** 描画と同じ三角形分割での高さ（足が地面にめり込まない） */
export function heightAt(t: Terrain, x: number, z: number): number {
  const { nx, nz, cell, h } = t;
  const fx = clamp(x / cell, 0, nx - 1.0001), fz = clamp(z / cell, 0, nz - 1.0001);
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const u = fx - ix, v = fz - iz;
  const a = h[iz * nx + ix], b = h[iz * nx + ix + 1], cc = h[(iz + 1) * nx + ix], d = h[(iz + 1) * nx + ix + 1];
  if (u + v <= 1) return a + (b - a) * u + (cc - a) * v;
  return d + (cc - d) * (1 - u) + (b - d) * (1 - v);
}

const bilerp = (arr: Float32Array, t: Terrain, x: number, z: number) => {
  const { nx, nz, cell } = t;
  const fx = clamp(x / cell, 0, nx - 1.0001), fz = clamp(z / cell, 0, nz - 1.0001);
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const u = fx - ix, v = fz - iz;
  const i = iz * nx + ix;
  return lerp(lerp(arr[i], arr[i + 1], u), lerp(arr[i + nx], arr[i + nx + 1], u), v);
};

/** なめらかな勾配（dh/dx, dh/dz） */
export function gradAt(t: Terrain, x: number, z: number): [number, number] {
  return [bilerp(t.gx, t, x, z), bilerp(t.gz, t, x, z)];
}
export const slopeAt = (t: Terrain, x: number, z: number) => bilerp(t.slope, t, x, z);
export const signalAt = (t: Terrain, x: number, z: number) => bilerp(t.signal, t, x, z);
const BUCKET = 8;
const bucketKey = (bx: number, bz: number) => bx + bz * 4096;

function indexTrails(t: Terrain) {
  t.trailIndex.clear();
  t.trails.forEach((tr, ti) => tr.pts.forEach((p, pi) => {
    const k = bucketKey(Math.floor(p.x / BUCKET), Math.floor(p.z / BUCKET));
    let a = t.trailIndex.get(k);
    if (!a) t.trailIndex.set(k, (a = []));
    a.push([ti, pi]);
  }));
}

/** 近くの登山道（線分）までの正確な距離。16m 以上離れていれば null */
function nearTrailExact(t: Terrain, x: number, z: number): TrailHit | null {
  const bx = Math.floor(x / BUCKET), bz = Math.floor(z / BUCKET);
  let best: TrailHit | null = null;
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const a = t.trailIndex.get(bucketKey(bx + dx, bz + dz));
      if (!a) continue;
      for (const [ti, pi] of a) {
        const tr = t.trails[ti], p = tr.pts[pi], q = tr.pts[Math.min(tr.pts.length - 1, pi + 1)];
        const ex = q.x - p.x, ez = q.z - p.z, L2 = ex * ex + ez * ez;
        const u = L2 > 0 ? clamp(((x - p.x) * ex + (z - p.z) * ez) / L2, 0, 1) : 0;
        const d = Math.hypot(p.x + ex * u - x, p.z + ez * u - z);
        if (!best || d < best.dist) best = { trail: tr, index: u > 0.5 ? Math.min(tr.pts.length - 1, pi + 1) : pi, dist: d, pt: u > 0.5 ? q : p };
      }
    }
  }
  return best && best.dist < 16 ? best : null;
}

/** 登山道までの距離（m）。近くは線分までの正確な距離、遠くは格子の値 */
export function trailDistAt(t: Terrain, x: number, z: number): number {
  const hit = nearTrailExact(t, x, z);
  return hit ? hit.dist : Math.max(16, bilerp(t.trailDist, t, x, z));
}
export const exposureAt = (t: Terrain, x: number, z: number) => bilerp(t.exposure, t, x, z);

/** 足もとの地表（道の上なら登山道・鎖場） */
export function surfaceAt(t: Terrain, x: number, z: number): SurfaceId {
  const ix = clampIdx(Math.round(x / t.cell), t.nx), iz = clampIdx(Math.round(z / t.cell), t.nz);
  const i = iz * t.nx + ix;
  const hit = nearTrailExact(t, x, z);
  if (hit && hit.dist < 2.5) return hit.pt.chain ? S.CHAIN : S.TRAIL;
  return t.ground[i] as SurfaceId;
}

export function normalAt(t: Terrain, x: number, z: number): [number, number, number] {
  const [gx, gz] = gradAt(t, x, z);
  const L = Math.hypot(gx, 1, gz);
  return [-gx / L, 1 / L, -gz / L];
}

export const inField = (t: Terrain, x: number, z: number, m = 0) => x >= m && z >= m && x <= t.width - m && z <= t.depth - m;

export interface TrailHit {
  trail: Trail;
  index: number;
  dist: number;
  pt: TrailPt;
}

export function nearestTrail(t: Terrain, x: number, z: number): TrailHit {
  const near = nearTrailExact(t, x, z);
  if (near) return near;
  let best: TrailHit | null = null;
  for (const tr of t.trails) {
    const p = tr.pts;
    for (let i = 0; i < p.length; i += 1) {
      const d = Math.hypot(p[i].x - x, p[i].z - z);
      if (!best || d < best.dist) best = { trail: tr, index: i, dist: d, pt: p[i] };
    }
  }
  return best!;
}

/** 崩落：地形をえぐる。変えた頂点の範囲を返す（描画の更新用） */
export function digCrater(t: Terrain, x: number, z: number, r: number, depth: number) {
  forEachVertexNear(t, x, z, r, (i, d) => {
    const w = 1 - (d / r) * (d / r);
    t.h[i] -= depth * w;
  });
  const ix0 = Math.max(0, Math.floor((x - r) / t.cell) - 1), ix1 = Math.min(t.nx - 1, Math.ceil((x + r) / t.cell) + 1);
  const iz0 = Math.max(0, Math.floor((z - r) / t.cell) - 1), iz1 = Math.min(t.nz - 1, Math.ceil((z + r) / t.cell) + 1);
  computeGrad(t, ix0, iz0, ix1, iz1);
  forEachVertexNear(t, x, z, r, (i) => { t.surf[i] = S.SCREE; t.ground[i] = S.SCREE; t.trailKind[i] = 0; t.trailDist[i] = Math.max(t.trailDist[i], 5); });
  t.rev++;
  return { ix0, iz0, ix1, iz1 };
}

/** やり直し用の複製（崩落で削った地形を元に戻す） */
export function cloneTerrain(t: Terrain): Terrain {
  const c: Terrain = {
    ...t,
    h: t.h.slice(), gx: t.gx.slice(), gz: t.gz.slice(), slope: t.slope.slice(),
    surf: t.surf.slice(), ground: t.ground.slice(), trailKind: t.trailKind.slice(), trailDist: t.trailDist.slice(),
    trails: t.trails.map((tr) => ({ ...tr, pts: tr.pts.map((p) => ({ ...p })) })),
    places: t.places.map((p) => ({ ...p })),
    shelters: t.shelters.map((s) => ({ ...s })),
    huts: t.huts.map((h) => ({ ...h })),
    trailIndex: new Map(),
    rev: t.rev + 1,
  };
  indexTrails(c);
  return c;
}
