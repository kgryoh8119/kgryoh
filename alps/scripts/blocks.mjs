// 建物の外形（多角形）を長方形の棟に分ける（hut-buildings.mjs・kamikochi-buildings.mjs で使う）
export const area = (P) => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
/** いちばん小さい外接長方形（どれかの辺に平行なもの） */
export function minRect(P) {
  let best = null;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.5) continue;
    const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    const s = P.map((p) => p[0] * ux + p[1] * uz), t = P.map((p) => -p[0] * uz + p[1] * ux);
    const s0 = Math.min(...s), s1 = Math.max(...s), t0 = Math.min(...t), t1 = Math.max(...t);
    const A = (s1 - s0) * (t1 - t0);
    if (!best || A < best.A) best = { A, L: s1 - s0, W: t1 - t0, cx: ((s0 + s1) / 2) * ux - ((t0 + t1) / 2) * uz, cz: ((s0 + s1) / 2) * uz + ((t0 + t1) / 2) * ux, ux, uz };
  }
  if (best && best.L < best.W) best = { ...best, L: best.W, W: best.L, ux: -best.uz, uz: best.ux };
  return best;
}
/** 点が多角形の中か */
export const inside = (P, x, z) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
/**
 * 入り組んだ外形（重なり・タイルの境で切れたものも）を、向きのそろった長方形の棟に分ける。
 * 外形を 1 m の升目に塗り、いちばん大きい長方形から順に取り出す（12 m² より小さい残りは捨てる）
 */
export function toBlocks(polys) {
  const blocks = [];
  const left = polys.slice().sort((a, b) => area(b) - area(a));
  while (left.length) {
    // 重なる・ふれている外形をまとめる
    const grp = [left.shift()];
    for (let again = true; again;) {
      again = false;
      for (let i = left.length - 1; i >= 0; i--) {
        if (grp.some((g) => left[i].some((p) => inside(g, ...p)) || g.some((p) => inside(left[i], ...p)))) { grp.push(left.splice(i, 1)[0]); again = true; }
      }
    }
    // いちばん長い辺の向きを軸にする
    let al = 0, ux = 1, uz = 0;
    grp[0].forEach((a, i) => { const b = grp[0][(i + 1) % grp[0].length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > al) { al = l; ux = (b[0] - a[0]) / l; uz = (b[1] - a[1]) / l; } });
    const S = grp.flat().map((p) => p[0] * ux + p[1] * uz), T = grp.flat().map((p) => -p[0] * uz + p[1] * ux);
    const s0 = Math.min(...S), t0 = Math.min(...T), ns = Math.ceil(Math.max(...S) - s0), nt = Math.ceil(Math.max(...T) - t0);
    const g = Array.from({ length: nt }, (_, j) => Array.from({ length: ns }, (_, i) => { const s = s0 + i + 0.5, t = t0 + j + 0.5; return grp.some((P) => inside(P, s * ux - t * uz, s * uz + t * ux)); }));
    for (let k = 0; k < 6; k++) {
      let best = null;
      for (let j0 = 0; j0 < nt; j0++) {
        const run = new Array(ns).fill(true);
        for (let j1 = j0; j1 < nt; j1++) {
          let c = 0;
          for (let i = 0; i <= ns; i++) {
            if (i < ns) run[i] = run[i] && g[j1][i];
            if (i < ns && run[i]) { c++; continue; }
            const w = j1 - j0 + 1;
            if (c && Math.min(c, w) >= 3 && (!best || c * w > best.A)) best = { A: c * w, i0: i - c, i1: i, j0, j1: j1 + 1 };
            c = 0;
          }
        }
      }
      if (!best || best.A < 12) break;
      for (let j = best.j0; j < best.j1; j++) for (let i = best.i0; i < best.i1; i++) g[j][i] = false;
      const s = s0 + (best.i0 + best.i1) / 2, t = t0 + (best.j0 + best.j1) / 2;
      let L = best.i1 - best.i0, W = best.j1 - best.j0, vx = ux, vz = uz;
      if (L < W) { [L, W] = [W, L]; [vx, vz] = [-uz, ux]; }
      blocks.push({ x: s * ux - t * uz, z: s * uz + t * ux, L, W, az: ((Math.atan2(vx, -vz) * 180) / Math.PI + 360) % 180 });
    }
  }
  return blocks.sort((a, b) => b.L * b.W - a.L * a.W);
}
