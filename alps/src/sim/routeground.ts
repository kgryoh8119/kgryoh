// 2 つのルート（横尾〜槍ヶ岳山荘、大倉バス停〜塔ノ岳）の道ぞいの地面と、道の線。
// 地面は国土地理院の DEM1A（航空レーザ測量・1 m 格子。欠けは DEM5A）を 3 m 間隔にしたもの（routedem.ts）を、道の両側 40 m に重ねる。
// 線は、1 m 標高に出る実物の道の段に乗せたもの。沢の線は、同じ標高の水の筋に寄せた。山頂直下の階段だけは空中写真の線（scripts/route-dem.mts）
import type { CoreJson } from './data.ts';
import { decodeDem, edgeDist, matchGrid, packDelta, sm, type FineDem } from './finedem.ts';
import { ROUTE_DEM } from './routedem.ts';

/**
 * 1 m 標高に段が出ない所を、写真と空中写真に合わせた線：[山域, 線の番号, 入れかえる点の番号, 新しい点]。
 * 槍ヶ岳山荘：槍沢から上がる石の道は、東のふちの長い机の北の端の先で広場へ入る
 */
const TOUCH: [region: string, index: number, at: number, was: [number, number], pts: [number, number][]][] = [
  ['alps', 131, 1, [7480.5, 9155.8], [[7479.5, 9152.3], [7482, 9150], [7487, 9144.7], [7490.3, 9141.1]]],
];

/** 道の線を、実物の道の段に乗せた線へ置きかえる。もとの地図のデータが変わって合わない線は、そのまま */
export function routeLines(lines: CoreJson['lines'], region: string): CoreJson['lines'] {
  const D = ROUTE_DEM[region];
  if (!D) return lines;
  const out = { ...lines, path: lines.path.slice(), track: lines.track.slice(), road: lines.road.slice(), river: lines.river.slice() };
  for (const [kind, i, n, x, z, pts] of D.lines) {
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
  return out;
}

/**
 * h（15 m 格子）を道ぞいの細かい標高に合わせて書き換え、残りの差を返す。base は h を三次補間した高さ。
 * refit は、そのあとで h を変えたとき（小屋の敷地をならした 15 m 格子）に、同じ標高になるように差を取り直す
 */
export function buildRouteGround(h: Float32Array, nx: number, nz: number, cell: number, base: (x: number, z: number) => number, region: string): { way: FineDem; refit: () => FineDem } | null {
  const D = ROUTE_DEM[region];
  if (!D) return null;
  const { h: raw, mask } = decodeDem(D), e = edgeDist(D, mask), W = D.nx, T = new Float32Array(raw.length);
  matchGrid(D, h, nx, nz, cell, raw, mask);
  for (let k = 0; k < T.length; k++) if (mask[k]) {
    // ふちの 20 m で、まわりの地形へなじませる
    const b = base(D.x0 + (k % W) * D.step, D.z0 + Math.floor(k / W) * D.step);
    T[k] = b + (raw[k] / 10 - b) * sm(0, 20, e[k]);
  }
  const refit = () => packDelta(D, T, mask, e, base);
  return { way: refit(), refit };
}
