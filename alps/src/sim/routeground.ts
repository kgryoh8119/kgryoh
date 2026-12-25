// 調べたルート（横尾〜槍ヶ岳山荘、大倉バス停〜塔ノ岳、合戦尾根、谷川岳の 2 本の尾根など）の道ぞいの地面と、道の線。
// 地面は国土地理院の DEM1A（航空レーザ測量・1 m 格子。欠けは DEM5A）を 3 m 間隔にしたもの（routedem.ts）を、道の両側 40 m に重ねる。
// 線は、1 m 標高に出る実物の道の段に乗せたもの。沢の線は、同じ標高の水の筋に寄せた。山頂直下の階段だけは空中写真の線（scripts/route-dem.mts）
import type { CoreJson } from './data.ts';
import { decodeDem, edgeDist, matchGrid, packDelta, sm, type FineDem } from './finedem.ts';
import { ROUTE_DEM } from './routedem.ts';
import { RISERS } from './alpsgear.ts';

/**
 * 1 m 標高に段が出ない所を、写真と空中写真に合わせた線：[山域, 線の番号, 入れかえる点の番号, 新しい点]。
 * 槍ヶ岳山荘：槍沢から上がる石の道は、東のふちの長い机の先、広場の北の端から入る
 * 燕山荘：燕岳からの道は、庭の北の石段を上がって玄関の前を通り、庭の南西の口から西の前庭へ出る
 * 谷川岳：天神ザンゲ岩・天狗の留まり場・ザンゲ岩は、地図の線が岩の上か、10 m あまり離れた所を通る。空中写真の白い踏み跡に合わせて、岩のわきを通す（±5 m）
 */
const TOUCH: [region: string, index: number, at: number, was: [number, number], pts: [number, number][]][] = [
  // 大槍と槍の肩のあいだ：2 本のハシゴの上と下の端（下の LADDER_ROCKS と同じ点）
  ['alps', 134, 7, [7673.9, 9164.4], [[7672.7, 9163.2], [7673.4, 9163.9], [7673.9, 9164.4]]],
  ['alps', 134, 3, [7576.2, 9139], [[7572.1, 9137.8], [7573.1, 9138.1], [7576.2, 9139]]],
  // 北穂高岳の南稜：短いハシゴと長いハシゴの、下と上の端（下の LADDER_ROCKS と同じ点）
  ['alps', 154, 109, [8371.2, 13772.2], [[8370.75, 13773.5], [8371.1, 13772.6]]],
  ['alps', 154, 108, [8370, 13776.1], []],
  ['alps', 154, 107, [8368.5, 13779.8], []],
  ['alps', 154, 106, [8366.5, 13783.2], [[8365.3, 13784.7], [8367.5, 13781.3]]],
  ['alps', 131, 1, [7480.5, 9155.8], [[7478.9, 9151.6], [7480.8, 9149], [7485.3, 9148.2], [7490.3, 9141.1]]],
  ['tanigawa', 22, 34, [4052.5, 6328.3], [[4057.6, 6367.2], [4055.4, 6353.2], [4053.1, 6338.2], [4052.5, 6328.3]]],
  ['tanigawa', 22, 18, [4283.3, 6680.4], [[4288.9, 6691.2], [4281.3, 6687.5], [4273.8, 6683.5], [4269.3, 6677.5], [4261.3, 6673.1]]],
  ['tanigawa', 21, 13, [4321.5, 6225.4], [[4299.7, 6239.6], [4308.7, 6240.6], [4317.7, 6236.9], [4325.7, 6229.9]]],
  // 徳本峠：古い小屋の正面の空き地を通る。槍平：小屋の正面の縁台の前を通る（どちらも記録の写真。±2 m）
  ['alps', 195, 2, [10400.6, 21654.3], [[10401.2, 21662.7], [10405.2, 21657.6], [10406.5, 21653.1], [10404.2, 21647.1]]],
  ['alps', 114, 3, [6060.8, 11130.3], [[6062.6, 11127.6], [6061.2, 11134.1]]],
  ['alps', 114, 2, [6056.5, 11121.2], [[6057.6, 11116.6], [6060.2, 11122.1]]],
  ['alps', 205, 2, [13688.3, 2642.4], []],
  ['alps', 205, 1, [13689.7, 2634.8], [[13689.1, 2616.3], [13693.1, 2622.9], [13695.6, 2628], [13696.2, 2630.6], [13696.2, 2639.4], [13693.1, 2642.4], [13689.1, 2644.8], [13686.7, 2648.3], [13683, 2650.6]]],
];

/**
 * 地図の道のデータにない、短い道：
 * 合戦尾根の道から、燕山荘の石段の下へ上がる木の階段（OpenStreetMap の階段の両端。alpsgear.ts と同じ）
 * 北穂高岳の分かれから、南峰の東の岩壁の下を回って北峰の手前のコルへ出る、ふつうの道（空中写真に写った踏み跡に、1 m 標高で合わせた。±3 m）
 */
const EXTRA: [region: string, pts: [number, number][]][] = [
  ['alps', [[13718.6, 2618.5], [13693.1, 2622.9]]],
  ['alps', [[8044.8, 13454.9], [8049.6, 13447.4], [8050.0, 13440.7], [8052.6, 13433.4], [8054.4, 13426.7], [8057.4, 13419.5], [8061.2, 13412.4], [8061.4, 13404.8], [8057.4, 13396.8], [8057.4, 13390.0], [8061.2, 13382.8], [8065.0, 13374.8], [8067.4, 13367.1], [8066.8, 13357.9], [8065.4, 13350.6], [8062.0, 13347.3]]],
];

/**
 * ハシゴの掛かる岩の段：3 m 間隔の標高ではならされて出ないので、道の線に沿って高さを付け直す。[x, z, 標高]。両わき 1.5〜4.5 m で、まわりの斜面へなじませる
 * 4 つめの値は、まん中の平らな幅と、なじませ終わる幅（m）。
 * 高尾の 2 つの滝：1 m 標高では木の下の崖がならされて坂になる。琵琶滝は道場の庭の奥を平らに切り込み、蛇滝は西の棚のふちを立てる（崖の上と下の高さは 1 m 標高、切り込みの形は推定）
 * 北穂高岳の南稜の取り付き：鎖場のすぐ上、尾根に出る所。短い約 2 m と、傾き約 60°・約 8 m（並びと傾きは記録の写真、位置は取り付きの標高 2,770〜2,780 m から。±10 m）
 */
const LADDER_ROCKS: [region: string, pts: [number, number, number][], w?: [number, number]][] = [
  // 大槍から槍の肩への道：10 段の鉄のハシゴと、短い丸太のハシゴの掛かる段（あることと順番は写真、位置は ±40 m）
  ['alps', [[7578.3, 9139.1, 3050.0], [7573.0, 9138.1, 3050.8], [7572.2, 9137.8, 3053.4], [7567.6, 9136.5, 3053.9]]],
  ['alps', [[7677.0, 9166.0, 3017.8], [7673.3, 9163.9, 3019.2], [7672.8, 9163.3, 3021.6], [7670.4, 9160.9, 3022.2]]],
  ['takao', [[10059.0, 5227.3, 279.7], [10059.0, 5229.3, 279.8], [10059.0, 5234.7, 279.9], [10059.0, 5235.2, 285.7], [10059.0, 5236.9, 287.3]], [3.4, 5.4]],
  ['takao', [[9586.0, 4910.2, 326.7], [9593.2, 4906.9, 326.4], [9594.0, 4906.6, 322.4], [9596.0, 4905.8, 322.1], [9599.0, 4903.2, 321.9]], [1.8, 3.6]],
  ['alps', [[8372, 13768, 2760], [8371.1, 13772.6, 2761.9], [8370.75, 13773.5, 2763.6], [8367.5, 13781.3, 2764.7], [8365.3, 13784.7, 2771.6], [8364.3, 13786.3, 2771.7]]],
];
/**
 * 岩稜の、休める狭い平場：[名前, 緯度, 経度, 道の向き（度）, 長さの半分, 平らな幅の半分]。高さは、まん中の地面のまま。
 * 場所は記録の写真の座標と 1 m 標高のゆるい所、広さは推定
 */
export const FLATS: [name: string, lat: number, lon: number, az: number, half: number, w: number][] = [
  ['A沢のコル', 36.307086, 137.650286, 138, 1.8, 1.4], ['滝谷展望台', 36.306003, 137.651179, 86, 2.2, 1.7],
  ['雷鳥広場', 36.279712, 137.656342, 276, 2.6, 2.8], ['岳沢パノラマ', 36.278434, 137.654433, 55, 2.2, 2.7], ['カモシカの立場', 36.278021, 137.652302, 94, 2.2, 2.7],
  ['天狗のコル', 36.284568, 137.637696, 211, 1.9, 1.5], ['紀美子平', 36.281268, 137.658067, 162, 2.2, 1.6],
];
const FLAT_AT = { lonW: 137.5625, latN: 36.4235, mLon: 89679.403, mLat: 110950 };
/** まん中の高さでそろえた平らな所。まわりの斜面へ、差の大きさに合わせた幅でなじませる */
function flatRock([, lat, lon, az, half, w]: (typeof FLATS)[number], base: (x: number, z: number) => number): FineDem {
  const step = 0.5, cx = (lon - FLAT_AT.lonW) * FLAT_AT.mLon, cz = (FLAT_AT.latN - lat) * FLAT_AT.mLat, a = (az * Math.PI) / 180, sn = Math.sin(a), cs = Math.cos(a), y = base(cx, cz);
  const m = Math.max(half, w) + 5.5, n = Math.ceil((2 * m) / step), T = new Float32Array(n * n);
  for (let k = 0; k < T.length; k++) {
    const x = cx - m + (k % n) * step, z = cz - m + Math.floor(k / n) * step, u = (x - cx) * sn - (z - cz) * cs, v = (x - cx) * cs + (z - cz) * sn, h = base(x, z);
    const d = Math.hypot(Math.max(0, Math.abs(u) - half), Math.max(0, Math.abs(v) - w));
    T[k] = h + (y - h) * (1 - sm(0, 4, d));
  }
  return packDelta({ x0: cx - m, z0: cz - m, nx: n, nz: n, step, count: 0, runs: 0, b64: '' }, T, new Uint8Array(n * n).fill(1), new Float32Array(n * n).fill(99), base);
}
function ladderRock(P: [number, number, number][], base: (x: number, z: number) => number, [w0, w1] = [1.5, 4.5]): FineDem {
  const step = 0.5, m = w1 + 1.5, x0 = Math.min(...P.map((p) => p[0])) - m, z0 = Math.min(...P.map((p) => p[1])) - m;
  const nx = Math.ceil((Math.max(...P.map((p) => p[0])) + m - x0) / step), nz = Math.ceil((Math.max(...P.map((p) => p[1])) + m - z0) / step), N = nx * nz;
  const T = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const x = x0 + (k % nx) * step, z = z0 + Math.floor(k / nx) * step;
    let d = Infinity, add = 0;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], dx = b[0] - a[0], dz = b[1] - a[1], u = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))), qx = a[0] + dx * u, qz = a[1] + dz * u, r = Math.hypot(x - qx, z - qz);
      // 両端は、まわりの高さのまま
      if (r < d) { d = r; add = (i === 1 ? u : i === P.length - 1 ? 1 - u : 1) * (a[2] + (b[2] - a[2]) * u - base(qx, qz)); }
    }
    T[k] = base(x, z) + add * (1 - sm(w0, w1, d));
  }
  return packDelta({ x0, z0, nx, nz, step, count: 0, runs: 0, b64: '' }, T, new Uint8Array(N).fill(1), new Float32Array(N).fill(99), base);
}

/** ハシゴの下と上の端を、いちばん近い道の線の点にする（あいだと、すぐそばの点は外す） */
function cutIn(paths: [number, number][][], a: readonly [number, number], b: readonly [number, number], c?: readonly [number, number]) {
  const on = (L: [number, number][], p: readonly [number, number]) => {
    let d = Infinity, at = 0;
    for (let i = 1; i < L.length; i++) {
      const [x, z] = L[i - 1], dx = L[i][0] - x, dz = L[i][1] - z, u = Math.min(1, Math.max(0, ((p[0] - x) * dx + (p[1] - z) * dz) / (dx * dx + dz * dz || 1))), r = Math.hypot(x + dx * u - p[0], z + dz * u - p[1]);
      if (r < d) { d = r; at = i - 1 + u; }
    }
    return { d, at };
  };
  let k = -1, best = 1.5;
  paths.forEach((L, i) => { const d = Math.max(on(L, a).d, on(L, b).d); if (d < best) { best = d; k = i; } });
  if (k < 0) return;
  const L = paths[k], ia = on(L, a).at, ib = on(L, b).at, [p, q, lo, hi] = ia < ib ? [a, b, ia, ib] : [b, a, ib, ia];
  const far = (c: [number, number], i: number) => i === 0 || i === L.length - 1 || Math.min(Math.hypot(c[0] - a[0], c[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])) > 1.4;
  paths[k] = [...L.filter((c, i) => i <= lo && far(c, i)), ...(c && ia >= ib ? [[c[0], c[1]] as [number, number]] : []), [p[0], p[1]], [q[0], q[1]], ...(c && ia < ib ? [[c[0], c[1]] as [number, number]] : []), ...L.filter((c, i) => i >= hi && far(c, i))];
}

export const cutRisers = (paths: [number, number][][]) => { for (const q of RISERS) cutIn(paths, q.P[1], q.P[2], q.gap ? q.P[3] : undefined); };

/** 道の線を、実物の道の段に乗せた線へ置きかえる。もとの地図のデータが変わって合わない線は、そのまま */
export function routeLines(lines: CoreJson['lines'], region: string): CoreJson['lines'] {
  const packs = ROUTE_DEM[region];
  if (!packs) return lines;
  const out = { ...lines, path: lines.path.slice(), track: lines.track.slice(), road: lines.road.slice(), river: lines.river.slice() };
  for (const [kind, i, n, x, z, pts] of packs.flatMap((D) => D.lines)) {
    const L = out[kind][i];
    if (!L || L.length !== n || Math.abs(L[0][0] * 10 - x) > 1 || Math.abs(L[0][1] * 10 - z) > 1) continue;
    const v = pts.split(' ').map(Number), P: [number, number][] = [];
    let a = 0, b = 0;
    for (let k = 0; k < v.length; k += 2) { a += v[k]; b += v[k + 1]; P.push([a / 10, b / 10]); }
    out[kind][i] = P;
  }
  for (const [r, i, k, was, pts] of TOUCH) {
    const p = r === region ? out.path[i]?.[k] : undefined;
    if (p && Math.hypot(p[0] - was[0], p[1] - was[1]) < 0.2) out.path[i] = [...out.path[i].slice(0, k), ...pts, ...out.path[i].slice(k + 1)];
  }
  for (const [r, pts] of EXTRA) if (r === region) out.path.push(pts);
  if (region === 'alps') cutRisers(out.path);
  return out;
}
/** 写真の踏み跡に合わせてある道（岩稜の道を歩ける所へ寄せるときに、動かさない） */
export const pinnedLine = (L: [number, number][]) => EXTRA.some(([, pts]) => pts === L);

/**
 * h（15 m 格子）を道ぞいの細かい標高に合わせて書き換え、残りの差を out に足していく。base は、h を三次補間した高さに out の差を足したもの
 * （同じ山域のルートが重なる所は、先のルートの上に重なる）。
 * 返す関数は、そのあとで h を変えたとき（小屋の敷地をならした 15 m 格子）に、同じ標高になるように差を取り直す
 */
export function buildRouteGround(h: Float32Array, nx: number, nz: number, cell: number, base: (x: number, z: number) => number, region: string, out: FineDem[]): () => void {
  const refit: (() => void)[] = [];
  for (const D of ROUTE_DEM[region] ?? []) {
    const { h: raw, mask } = decodeDem(D), e = edgeDist(D, mask), W = D.nx, T = new Float32Array(raw.length);
    matchGrid(D, h, nx, nz, cell, raw, mask);
    for (let k = 0; k < T.length; k++) if (mask[k]) {
      // ふちの 20 m で、まわりの地形へなじませる
      const b = base(D.x0 + (k % W) * D.step, D.z0 + Math.floor(k / W) * D.step);
      T[k] = b + (raw[k] / 10 - b) * sm(0, 20, e[k]);
    }
    refit.push(() => { out.push({ ...packDelta(D, T, mask, e, base), dem5: D.dem5 }); });
    refit[refit.length - 1]();
  }
  for (const [r, P, w] of LADDER_ROCKS) if (r === region) { refit.push(() => { out.push({ ...ladderRock(P, base, w), made: true }); }); refit[refit.length - 1](); }
  // ハシゴの岩の段：範囲の両端の高さは地面のまま、あいだをハシゴの所に寄せる
  if (region === 'alps') for (const { P, h, w } of RISERS) {
    refit.push(() => {
      const lo = base(...(P[0] as [number, number])), hi = base(...(P[3] as [number, number])), y = h ?? [lo, lo + 0.15, hi - 0.15, hi], at = (i: number): [number, number, number] => [P[i][0], P[i][1], y[i]], Q = [at(0), at(1), at(2), at(3)];
      // 高さを決めた所は、範囲の外へ 14 m でもとの坂へ戻す
      if (h) for (const [i, j] of [[0, 1], [3, 2]]) { const l = Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]), x = P[i][0] + ((P[i][0] - P[j][0]) / l) * 14, z = P[i][1] + ((P[i][1] - P[j][1]) / l) * 14, e: [number, number, number] = [x, z, base(x, z)]; if (i) Q.push(e); else Q.unshift(e); }
      out.push({ ...ladderRock(Q, base, w), made: true });
    });
    refit[refit.length - 1]();
  }
  if (region === 'alps') for (const q of FLATS) { refit.push(() => { out.push({ ...flatRock(q, base), made: true }); }); refit[refit.length - 1](); }
  return () => { out.length = 0; for (const f of refit) f(); };
}
