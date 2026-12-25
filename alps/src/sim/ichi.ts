// 一ノ沢登山口（ヒエ平）とそのまわり：登山相談所・お手洗い・山の神・大滝・笠原沢・胸突八丁・最終水場、林道の駐車場、砂防の堰堤、道を横切る小さな沢。
// 地点の位置は、登山の記録の写真に付いていた座標（2 件を見比べた）と国土地理院の道の線。標高と距離は現地の標識の写真
// （大滝 1,610 m、笠原沢 1,900 m、胸突八丁 2,090 m、最終水場 2,250 m）。登山口の標高は標識が 1,260 m、地形データが約 1,320 m と食い違うので、板には書かない。
// 広場・駐車場・堰堤の位置と大きさは国土地理院の空中写真（林道の線に合わせて 6 m 西・8 m 南へずらした）。
// 建物の大きさと位置、堰堤の高さ、小さな沢の筋、車の数は推定
import { clamp } from './noise.ts';

type LL = [number, number];
type XZ = { x: number; z: number };

/** 林道の終点（登山道の始まり）と、登る向き f・右手の向き r */
export const ICHI = { x: 19205.3, z: 10079.2, fx: -0.605, fz: -0.796, rx: 0.796, rz: -0.605, R: 1300 } as const;
/** s は登る向き、r は右手（m）→ ゲームの座標 */
export const ichiXZ = (s: number, r: number): XZ => ({ x: ICHI.x + ICHI.fx * s + ICHI.rx * r, z: ICHI.z + ICHI.fz * s + ICHI.rz * r });
const F_ROT = Math.atan2(ICHI.fx, ICHI.fz);

/** 登山口の建物：登る向きの右手（山側）に石垣の上の木の平屋、左手（沢側）にお手洗い */
export const ICHI_BLDS: { kind: 'guide' | 'wc'; at: XZ; L: number; W: number; h: number; rot: number; lift: number; text: string }[] = [
  { kind: 'guide', at: ichiXZ(-10, 8.4), L: 14, W: 4.4, h: 2.6, rot: F_ROT, lift: 0.7, text: '登山相談所' },
  { kind: 'wc', at: ichiXZ(-3, -8.6), L: 7.5, W: 5.6, h: 2.5, rot: F_ROT, lift: 0.1, text: 'お手洗い' },
];

/** 登山道の地点。d は常念小屋までの距離（km。標識） */
export const ICHI_SPOTS: { name: string; at: LL; alt?: number; d?: number; bench?: true }[] = [
  { name: '山の神', at: [36.33422, 137.77249] },
  { name: '大滝', at: [36.33498, 137.75635], alt: 1610, d: 3.6, bench: true },
  { name: '笠原沢', at: [36.33542, 137.74252], alt: 1900, d: 2.2 },
  { name: '胸突八丁', at: [36.3347, 137.7353], alt: 2090, d: 1.4 },
  { name: '最終水場', at: [36.33497, 137.73209], alt: 2250, d: 1 },
];
/** 胸突八丁の上のベンチ（第 1〜第 3） */
export const ICHI_BENCHES: { name: string; at: LL }[] = [
  { name: '第1ベンチ', at: [36.33424, 137.7316] }, { name: '第2ベンチ', at: [36.33392, 137.73033] }, { name: '第3ベンチ', at: [36.33375, 137.72959] },
];
/** 登山道を横切る小さな沢（丸太の橋で渡る）。道の上の点だけが資料で、筋は斜面のいちばん急な向きにたどる */
const RILLS: LL[] = [[36.3338, 137.77553], [36.33526, 137.76266]];

/** 林道の駐車場（四角）：まん中・半分の幅・半分の長さ・長い向き。第 1 は登山口から約 1.1 km、第 2 はその少し下 */
export const ICHI_LOTS: { name: string; at: XZ; hw: number; hd: number; a: number; /** 車を並べる側 */ side: 1 | -1; /** 高さを合わせる線（まん中から横へ u[0] m、長い向き 1 m ごとに u[1] m 寄る）。第 2 は林道に沿った広がりなので、林道の高さ */ u: [number, number] }[] = [
  { name: '一ノ沢第1駐車場', at: { x: 19893, z: 10728 }, hw: 6, hd: 28, a: 1.29, side: 1, u: [0, 0] },
  { name: '一ノ沢第2駐車場', at: { x: 20098, z: 10911 }, hw: 6.5, hd: 33, a: 0.753, side: -1, u: [10.2, -0.11] },
];

/** 砂防の堰堤：a は道の側、b は対岸。d は下流の向き、u は a から水通しのまん中まで */
export const DAM = (() => {
  const a = { x: 19291, z: 10209 }, b = { x: 19245, z: 10241 }, len = Math.hypot(b.x - a.x, b.z - a.z), ex = (b.x - a.x) / len, ez = (b.z - a.z) / len;
  // 下流（南東）を向く法線
  return { a, b, len, ex, ez, dx: -ez, dz: ex, u: 33, notch: 5.5 } as const;
})();
/** 堰堤の座標：u は a からの長さ、t は下流への距離 */
export const damUT = (x: number, z: number): [number, number] => [(x - DAM.a.x) * DAM.ex + (z - DAM.a.z) * DAM.ez, (x - DAM.a.x) * DAM.dx + (z - DAM.a.z) * DAM.dz];

/** 整地した四角。y は長い向きに傾いた平面（まん中の高さと傾き） */
interface Pad extends XZ { hw: number; hd: number; sn: number; cs: number; y: number; g: number; /** 長い向きの端の土手の傾き */ e: number }
export interface Ichi {
  pads: Pad[];
  /** 堰堤：水通しの高さ、袖の高さ、下流の河床の高さ */
  dam: { notch: number; wing: number; bed: number };
}

export function makeIchi(base: (x: number, z: number) => number): Ichi {
  const pads: Pad[] = [];
  const pad = (c: XZ, hw: number, hd: number, a: number, y: number, g: number, e = 0.9) => pads.push({ ...c, hw, hd, sn: Math.sin(a), cs: Math.cos(a), y, g, e });
  // 広場：林道の終点の 24 m。林道の傾きをゆるめた平面（まん中の高さは元のまま。上下の端は 0.32 の坂で林道・登山道につなぐ）
  const lo = ichiXZ(-24, 0), hi = ichiXZ(0, 0), y0 = base(lo.x, lo.z), y1 = base(hi.x, hi.z), g = clamp((y1 - y0) / 24, -0.13, 0.13), ym = (y0 + y1) / 2;
  const yard = ichiXZ(-10, -0.6), yd = (s: number) => ym + g * (s + 12);
  pad(yard, 5, 13, F_ROT, yd(-10), g, 0.32);
  for (const b of ICHI_BLDS) {
    const s = (b.at.x - ICHI.x) * ICHI.fx + (b.at.z - ICHI.z) * ICHI.fz;
    pad(b.at, b.W / 2 + 0.5, b.L / 2 + 0.6, b.rot, yd(s) + b.lift, 0);
  }
  for (const q of ICHI_LOTS) {
    const sn = Math.sin(q.a), cs = Math.cos(q.a), at = (v: number) => { const o = q.u[0] + q.u[1] * v; return base(q.at.x + sn * v + cs * o, q.at.z + cs * v - sn * o); };
    pad(q.at, q.hw + 1, q.hd, q.a, (at(-q.hd * 0.7) + at(0) + at(q.hd * 0.7)) / 3, clamp((at(q.hd * 0.8) - at(-q.hd * 0.8)) / (q.hd * 1.6), -0.09, 0.09));
  }
  const c = { x: DAM.a.x + DAM.ex * DAM.u, z: DAM.a.z + DAM.ez * DAM.u }, y = base(c.x, c.z);
  return { pads, dam: { notch: y + 0.7, wing: y + 2.2, bed: y - 3.6 } };
}

/** 登山口・駐車場・堰堤のまわりか */
export const ichiNear = (x: number, z: number) => x > 19130 && x < 20180 && z > 10000 && z < 11000;

export function ichiHeight(I: Ichi, x: number, z: number, y: number): number {
  if (!ichiNear(x, z)) return y;
  for (const p of I.pads) {
    const dx = x - p.x, dz = z - p.z, u = Math.abs(dx * p.cs - dz * p.sn) - p.hw, v0 = dx * p.sn + dz * p.cs, v = Math.abs(v0) - p.hd;
    const d = Math.hypot(Math.max(0, u), Math.max(0, v));
    if (d > 16) continue;
    // ふちの外 1.2 m までは平ら。その先は土手（山側は切り、沢側は盛る）
    const q = Math.max(0, d - 1.2), w = d > 0 ? Math.max(0, v) / d : 0, k = q * (0.9 + (p.e - 0.9) * w * w) + q * q * 0.12 * (1 - w * w), h = p.y + p.g * clamp(v0, -p.hd, p.hd);
    y = Math.min(h + k, Math.max(h - k, y));
  }
  const [u, t] = damUT(x, z);
  if (u > -6 && u < DAM.len + 6 && t > -34 && t < 44) {
    const w = Math.abs(u - DAM.u);
    // 上流：たまった土砂で、水通しの高さまで埋まった平らな河原
    if (t <= 1) y = Math.max(y, I.dam.notch - 0.25 - Math.max(0, w - 9) * 0.6 - Math.max(0, -t - 26) * 0.5);
    // 下流：水のたたきと、もとの河床へ続く溝
    else y = Math.min(y, Math.max(I.dam.bed + Math.max(0, w - 6) * 0.9, I.dam.bed + Math.max(0, t - 26) * 0.4));
  }
  return y;
}

/** 小さな沢の線：道の上の点から、斜面を上へ 110 m・下へ本流（または 160 m）まで、いちばん急な向きにたどる */
/** 三股の烏川：地図の水面は駐車場の下まで 15 m の升で広がる。5 m 間隔の標高から谷の底をたどった線に置き換え、線で描く（川の幅は推定） */
export const KARASU: [number, number][] = [[17358, 13351], [17370, 13356], [17392, 13350], [17412, 13346], [17428, 13345], [17450, 13345], [17470, 13341], [17492, 13331], [17512, 13333], [17530, 13331], [17552, 13322], [17570, 13315], [17592, 13307], [17610, 13305]];
/** 烏川の線からの距離（m）。遠い所は 99 */
export function karasuDist(x: number, z: number) {
  if (x < 17320 || x > 17620 || z < 13260 || z > 13400) return 99;
  let best = 99;
  for (let i = 1; i < KARASU.length; i++) {
    const [ax, az] = KARASU[i - 1], dx = KARASU[i][0] - ax, dz = KARASU[i][1] - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - dx * u, z - az - dz * u));
  }
  return best;
}

export function ichiRills(ll: (p: LL) => XZ, base: (x: number, z: number) => number, rivers: [number, number][][]): [number, number][][] {
  const local = rivers.filter((L) => L.some(([x, z]) => x > 17000 && x < 19500 && z > 9600 && z < 10300));
  return RILLS.map((q) => {
    const p = ll(q), walk = (dir: 1 | -1, n: number) => {
      const out: [number, number][] = [];
      let { x, z } = p;
      for (let i = 0; i < n; i++) {
        const e = 12, gx = (base(x + e, z) - base(x - e, z)) / (2 * e), gz = (base(x, z + e) - base(x, z - e)) / (2 * e), g = Math.hypot(gx, gz);
        if (g < 0.02) break;
        x += (gx / g) * dir * 10; z += (gz / g) * dir * 10;
        out.push([x, z]);
        if (dir < 0 && nearLine(local, x, z, 7)) break;
      }
      return out;
    };
    return [...walk(1, 11).reverse(), [p.x, p.z] as [number, number], ...walk(-1, 16)];
  });
}
function nearLine(rivers: [number, number][][], x: number, z: number, r: number) {
  for (const L of rivers) for (let i = 1; i < L.length; i++) {
    const [c, d] = L[i - 1], ex = L[i][0] - c, ez = L[i][1] - d, k = clamp(((x - c) * ex + (z - d) * ez) / (ex * ex + ez * ez || 1), 0, 1);
    if (Math.hypot(c + ex * k - x, d + ez * k - z) < r) return true;
  }
  return false;
}
