// 調べたルート（横尾〜槍ヶ岳山荘、大倉バス停〜塔ノ岳、合戦尾根）の道ぞいの地面と、道の線。
// 地面は国土地理院の DEM1A（航空レーザ測量・1 m 格子。欠けは DEM5A）を 3 m 間隔にしたもの（routedem.ts）を、道の両側 40 m に重ねる。
// 線は、1 m 標高に出る実物の道の段に乗せたもの。沢の線は、同じ標高の水の筋に寄せた。山頂直下の階段だけは空中写真の線（scripts/route-dem.mts）
import type { CoreJson } from './data.ts';
import { decodeDem, edgeDist, matchGrid, packDelta, sm, type FineDem } from './finedem.ts';
import { ROUTE_DEM } from './routedem.ts';

/**
 * 1 m 標高に段が出ない所を、写真と空中写真に合わせた線：[山域, 線の番号, 入れかえる点の番号, 新しい点]。
 * 槍ヶ岳山荘：槍沢から上がる石の道は、東のふちの長い机の先、広場の北の端から入る
 * 燕山荘：燕岳からの道は、庭の北の石段を上がって玄関の前を通り、庭の南西の口から西の前庭へ出る
 */
const TOUCH: [region: string, index: number, at: number, was: [number, number], pts: [number, number][]][] = [
  ['alps', 131, 1, [7480.5, 9155.8], [[7478.9, 9151.6], [7480.8, 9149], [7485.3, 9148.2], [7490.3, 9141.1]]],
  ['alps', 205, 2, [13688.3, 2642.4], []],
  ['alps', 205, 1, [13689.7, 2634.8], [[13689.1, 2616.3], [13693.1, 2622.9], [13695.6, 2628], [13696.2, 2630.6], [13696.2, 2639.4], [13693.1, 2642.4], [13689.1, 2644.8], [13686.7, 2648.3], [13683, 2650.6]]],
];

/** 地図の道のデータにない、短い道：合戦尾根の道から、燕山荘の石段の下へ上がる木の階段（OpenStreetMap の階段の両端。alpsgear.ts と同じ） */
const EXTRA: [region: string, pts: [number, number][]][] = [
  ['alps', [[13718.6, 2618.5], [13693.1, 2622.9]]],
];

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
  return out;
}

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
  return () => { out.length = 0; for (const f of refit) f(); };
}
