// 槍ヶ岳山荘だけの描き方（sim/hutsites.ts の style: 'sanso'）。増築を重ねて棟ごとに材と色がちがうので、
// 壁の材（パネル・横板・縦板・トタン・ブロック）、屋根の形（切妻・寄棟・方形・片流れ）と縦はぜ、窓の並びを棟ごとに作り分ける。
// 本館の前の広場（柵・長い机・板石）、柵の下の段の石積み、貯水タンク、テーブルのテラスもここで描く。
// 形と色は、山行記録の写真と空中写真を見て決めた。文字の書体は写していない。細かい寸法は推定（根拠は data/sources/huts.json）
import * as THREE from 'three';
import { heightAt, insideHut, trailDistAt, type HutBox, type Terrain } from '../sim/terrain.ts';
import type { BlockInfo } from '../sim/hutplace.ts';
import { hash2 } from '../sim/trees.ts';
import { deckEdges, fenceOut, fenceRun, stiltDecks, yardAxes } from '../sim/yardfence.ts';
import { Parts, stairPlan, type HutBuild } from './huts.ts';
import { deckGeometry } from './hutblock.ts';
import { C, P0 } from './hutcolor.ts';

type P3 = [number, number, number];
type Shade = THREE.Color | ((x: number, y: number, z: number, tri: number) => THREE.Color);
interface Rect { u0: number; u1: number; v0: number; v1: number }

const GLASS = C(52, 62, 72), BROWN = P0([112, 84, 66]), ALU = P0([204, 204, 202]), FIN = P0([178, 58, 50]), DOOR = P0([104, 80, 66]);
const STONE = C(134, 130, 122), DRY = C(156, 150, 138), CONC = C(168, 164, 156), PALE = P0([222, 214, 200]), STEEL = P0([172, 176, 180]);
const FENCE = P0([174, 102, 77]), PLANK = P0([136, 84, 62]), PIPE = P0([124, 62, 52]), WOOD = P0([190, 112, 64]), TARP = P0([58, 128, 214]), TOP = P0([172, 124, 92]), SNOW = C(236, 241, 248);
/** 長いすに置いたザックの色 */
const PACKS = [C(150, 62, 54), C(58, 84, 118), C(168, 132, 62), C(70, 92, 78), C(74, 74, 80)];
const FLOOR = 2.7, TH = 0.14, SEAM = 0.45;
const tmp = new THREE.Color();
const mul = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
const rubble = (_x: number, _y: number, _z: number, tri: number) => tmp.copy(STONE).multiplyScalar(0.74 + 0.42 * hash2(tri >> 1, 7, 41));

/** 四角や三角の面を直接ためる（箱より三角形が少なくてすむ所：壁の目地・窓・屋根の面） */
export class Faces {
  pos: number[] = []; nor: number[] = []; col: number[] = []; glow: number[] = [];
  /** 平らな多角形。want の向きが表になる */
  poly(pts: P3[], want: P3, c: THREE.Color, glow = 0) {
    const [a, b, d] = pts, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-7) return;
    const flip = nx * want[0] + ny * want[1] + nz * want[2] < 0;
    const q = flip ? pts.slice().reverse() : pts, s = (flip ? -1 : 1) / l;
    nx *= s; ny *= s; nz *= s;
    for (let i = 1; i < q.length - 1; i++) for (const p of [q[0], q[i], q[i + 1]]) {
      this.pos.push(p[0], p[1], p[2]); this.nor.push(nx, ny, nz); this.col.push(c.r, c.g, c.b); this.glow.push(glow);
    }
  }
  flush(P: Parts) {
    if (!this.pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
    P.list.push(g);
  }
}

/** 2 点を結ぶ細い棒（手すり・筋かい・棟の押さえ） */
export function beam(P: Parts, a: P3, b: P3, w: number, h: number, c: Shade) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length();
  if (l < 0.02) return;
  const g = new THREE.BoxGeometry(w, h, l);
  g.lookAt(d.normalize());
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  P.add(g, c);
}

export function sansoGeometry(hb: HutBox, info: BlockInfo, t: Terrain): HutBuild {
  const { site, def, front, lower } = info;
  const P = new Parts(), Q = new Parts(), W = new Faces();
  const winter = t.season.id === 'winter';
  const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot);
  const world = (u: number, v: number): [number, number] => [hb.x + u * cs + v * sn, hb.z - u * sn + v * cs];
  const g = (u: number, v: number) => heightAt(t, ...world(u, v));
  const wall = P0(def.wall ?? site.wall), roofC = winter ? C(232, 236, 244) : P0(def.roof ?? site.roof);
  const F = hb.floor, hw = hb.hw, hd = hb.hd, full: Rect = { u0: -hw, u1: hw, v0: -hd, v1: hd };
  const ground = (r: Rect, m: number) => {
    let lo = Infinity, hi = -Infinity;
    const nu = Math.max(2, Math.ceil((r.u1 - r.u0) / 1.5)), nv = Math.max(2, Math.ceil((r.v1 - r.v0) / 1.5));
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const y = g(r.u0 - m + ((r.u1 - r.u0 + 2 * m) * i) / nu, r.v0 - m + ((r.v1 - r.v0 + 2 * m) * j) / nv); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    return [lo, hi] as const;
  };
  const SIDES: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  /** 壁の面の上の点：n は面の向き、a は面に沿った位置、out は面からの出 */
  const onFace = (r: Rect, n: [number, number], a: number, out: number): [number, number] =>
    n[0] ? [(n[0] > 0 ? r.u1 : r.u0) + n[0] * out, (r.v0 + r.v1) / 2 + a] : [(r.u0 + r.u1) / 2 + a, (n[1] > 0 ? r.v1 : r.v0) + n[1] * out];
  const panel = (r: Rect, n: [number, number], a: number, y: number, w: number, h: number, out: number, c: THREE.Color, glow = 0) => {
    const p = onFace(r, n, a - w / 2, out), q = onFace(r, n, a + w / 2, out);
    W.poly([[p[0], y - h / 2, p[1]], [q[0], y - h / 2, q[1]], [q[0], y + h / 2, q[1]], [p[0], y + h / 2, p[1]]], [n[0], 0, n[1]], c, glow);
  };
  const stone = (r: Rect, top: number, bot: number, m = 0.18) => {
    if (top - bot < 0.05) return;
    const q: Rect = { u0: r.u0 - m, u1: r.u1 + m, v0: r.v0 - m, v1: r.v1 + m }, h = top - bot, rows = Math.max(1, Math.round(h / 0.42)), rh = h / rows;
    for (const n of SIDES) {
      const len = n[0] ? q.v1 - q.v0 : q.u1 - q.u0, k = Math.max(1, Math.round(len / 0.62)), w = len / k;
      for (let j = 0; j < rows; j++) for (let i = 0; i < k; i++) panel(q, n, (i + 0.5) * w - len / 2, bot + (j + 0.5) * rh, w, rh, 0, mul(STONE, 0.74 + 0.42 * hash2(i + j * 61, Math.round(n[0] * 3 + n[1] * 7 + hb.x), 41)));
    }
    W.poly([[q.u0, top, q.v0], [q.u1, top, q.v0], [q.u1, top, q.v1], [q.u0, top, q.v1]], [0, 1, 0], STONE);
  };
  const plate = (r: Rect, n: [number, number], a: number, y: number, w: number, h: number, th: number, c: THREE.Color) => {
    const [u, v] = onFace(r, n, a, th / 2);
    P.box(n[0] ? th : w, h, n[0] ? w : th, u, y, v, c);
  };

  // ---- 壁：材ごとの目地
  const mat = def.mat ?? 'board', dark = mul(wall, mat === 'panel' ? 0.86 : mat === 'tin' ? 0.8 : 0.88), corner = mul(wall, mat === 'panel' ? 0.94 : 0.8);
  const step = mat === 'tin' ? 0.24 : 0.3;
  const walls = (r: Rect, y0: number, h: number) => {
    const w = r.u1 - r.u0, l = r.v1 - r.v0, cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2;
    if (mat === 'panel') {
      P.box(w, h, l, cu, y0 + h / 2, cv, wall);
      for (const n of SIDES) {
        const len = n[0] ? l : w, k = Math.round(len / 0.91);
        for (let i = 1; i < k; i++) panel(r, n, (i / k - 0.5) * len, y0 + h / 2, 0.025, h, 0.012, dark);
        for (let y = y0 + FLOOR; y < y0 + h - 0.5; y += FLOOR) panel(r, n, 0, y, len, 0.03, 0.014, dark);
      }
    } else if (mat === 'board') {
      const k = Math.max(1, Math.round(h / 0.2)), b = h / k;
      P.box(w, h, l, cu, y0 + h / 2, cv, (_x, y) => (Math.floor((y - y0) / b) % 2 ? dark : wall), 0, 0, [1, k, 1]);
    } else if (mat === 'block') {
      const ky = Math.max(1, Math.round(h / 0.3));
      for (const n of SIDES) { const len = n[0] ? l : w, k = Math.max(1, Math.round(len / 0.5)); for (let i = 0; i < k; i++) for (let q = 0; q < ky; q++) panel(r, n, ((i + 0.5) / k - 0.5) * len, y0 + ((q + 0.5) * h) / ky, len / k, h / ky, 0, mul(wall, 0.86 + 0.24 * hash2(i + q * 31, n[0] * 2 + n[1] * 5, 17))); }
    } else {
      for (const n of SIDES) { const len = n[0] ? l : w, k = Math.max(1, Math.round(len / step)); for (let i = 0; i < k; i++) panel(r, n, ((i + 0.5) / k - 0.5) * len, y0 + h / 2, len / k, h, 0, i % 2 ? dark : wall); }
    }
    for (const u of [r.u0, r.u1]) for (const v of [r.v0, r.v1]) P.box(0.14, h, 0.14, u, y0 + h / 2, v, corner);
  };

  // ---- 窓：引き違いの 2 枚。両わきに赤い板の縦枠（雨戸受け）
  const blocked = (u: number, v: number) => { const [x, z] = world(u, v); return t.huts.some((o) => o !== hb && o.floor - 0.5 < F + 6 && insideHut(o, x, z, 0)); };
  const window1 = (r: Rect, n: [number, number], a: number, y: number, w: number, h: number, fins: boolean) => {
    const [ou, ov] = onFace(r, n, a, 0.5), q = onFace(r, n, a - w / 2, 0.3), q1 = onFace(r, n, a + w / 2, 0.3);
    if (g(ou, ov) > y - h / 2 - 0.1) return;
    // となりの棟の屋根より下で、壁がくっついている所には窓を作らない
    if (t.huts.some((o) => o !== hb && [q, q1].some(([u, v]) => { const [x, z] = world(u, v); return insideHut(o, x, z, 0.1) && y - h / 2 < o.floor + (o.block?.def.h ?? (o.block?.def.small ? 2.3 : (o.block?.def.fl ?? 1) * FLOOR + 0.3)) + 0.3; }))) return;
    panel(r, n, a, y, w, h, 0.03, mat === 'vboard' ? ALU : BROWN);
    for (const s of [-1, 1]) panel(r, n, a + (s * (w - 0.08)) / 4, y, (w - 0.2) / 2, h - 0.14, 0.045, GLASS, 1);
    if (fins) for (const s of [-1, 1]) plate(r, n, a + s * (w / 2 + 0.07), y, mat === 'panel' ? 0.09 : 0.12, h + 0.24, mat === 'panel' ? 0.16 : 0.07, mat === 'panel' ? FIN : corner);
  };
  const windows = (r: Rect, y0: number, nF: number, isFront: boolean) => {
    if (def.win === 'none' || typeof def.win === 'number') return;
    for (const n of SIDES) {
      const len = n[0] ? r.v1 - r.v0 : r.u1 - r.u0, fr = isFront && n[0] === front[0] && n[1] === front[1];
      for (let f = 0; f < nF; f++) {
        // 本館の 2 階：2 枚ずつの窓が、ほとんどすき間なく横に並ぶ
        const band = def.win === 'band' && f === nF - 1 && n[0] !== 0, high = def.win === 'high' && f === nF - 1;
        const gap = band ? 1.92 : high ? 2.3 : 2.6, w = band ? 1.62 : high ? 1 : 1.3, h = band ? 1.25 : high ? 0.55 : 1.1;
        const cnt = Math.max(1, Math.floor((len - 1) / gap));
        for (let k = 0; k < cnt; k++) {
          const a = (k - (cnt - 1) / 2) * gap;
          if (fr && doorAt !== null && f === 0 && Math.abs(a - doorAt) < 1.5) continue;
          window1(r, n, a, y0 + (high ? FLOOR * (f + 1) - 0.35 : 1.5 + f * FLOOR), w, h, !high);
        }
      }
    }
  };

  if (def.bit) return bit(def.bit);

  const h = def.h ?? (def.small ? 2.3 : def.fl * FLOOR + 0.3), top = F + h;
  // 床の下が開いた物置になっている端（表の open）を除いた、ふつうの壁の範囲
  const OP = def.open ?? 0, B: Rect = OP ? { ...full, v1: hd - OP } : full, Bv = (B.v0 + B.v1) / 2;
  const doorAt: number | null = def.door === false ? null : typeof def.win === 'number' ? ((front[0] ? (B.v1 - B.v0) / 2 : hw) * 2 * def.win) / (def.win + 1) / 2 : 0;
  // ---- 土台と下の階
  let R = full, y = F;
  for (const low of lower) {
    const rest: Rect = low.u1 - low.u0 < R.u1 - R.u0 - 0.01
      ? { ...R, ...(low.u0 > R.u0 + 0.01 ? { u1: low.u0 } : { u0: low.u1 }) }
      : { ...R, ...(low.v0 > R.v0 + 0.01 ? { v1: low.v0 } : { v0: low.v1 }) };
    if ((rest.u1 - rest.u0) * (rest.v1 - rest.v0) > 0.1 && (rest.u1 - rest.u0 < R.u1 - R.u0 - 0.01 || rest.v1 - rest.v0 < R.v1 - R.v0 - 0.01)) stone(rest, y, ground(rest, 0.3)[0] - 0.8, 0.02);
    walls(low, low.y, y - low.y);
    windows(low, low.y, 1, false);
    R = low; y = low.y;
  }
  const lo = Math.min(ground(R, 0.3)[0], y) - 0.8;
  if (OP) openStore(); else { if (def.skirt) { walls(R, lo, y - lo); if (y - lo > 3) windows(R, y - FLOOR, 1, false); } else stone(R, y, lo); walls(full, F, h); }
  if (!def.small) windows(full, F, def.fl, true);

  // ---- 正面だけに窓を並べる小さな棟と、扉
  if (typeof def.win === 'number') {
    const len = front[0] ? B.v1 - B.v0 : hw * 2, s = len / (def.win + 1);
    for (let k = 0; k < def.win; k++) window1(B, front, -len / 2 + s * (k + 0.5), F + 1.35, Math.min(1.2, s - 0.5), 0.85, true);
  }
  if (doorAt !== null) {
    const glass = def.door === 'glass', wide = glass ? 1.8 : def.small ? (def.win === 3 ? 1.5 : 0.95) : 1.6;
    panel(B, front, doorAt, F + 1.02, wide + 0.16, 2.1, 0.03, corner);
    panel(B, front, doorAt, F + 0.98, wide, 1.96, 0.05, glass ? BROWN : DOOR);
    if (glass) for (let i = 0; i < 4; i++) for (const [q, l] of [[1.38, 0.96], [0.46, 0.7]]) panel(B, front, doorAt + (i - 1.5) * (wide / 4), F + q, wide / 4 - 0.07, l, 0.065, GLASS, 1);
    else if (wide > 1.2) { panel(B, front, doorAt, F + 0.98, 0.04, 1.96, 0.06, corner); for (const s of [-1, 1]) panel(B, front, doorAt + (s * wide) / 4, F + 1.45, wide / 2 - 0.2, 0.75, 0.06, GLASS, 1); }
    const sg = front[0] || front[1], half = front[0] ? hw : hd, at = (a: number, b: number): [number, number] => (front[0] ? [a, b + doorAt + Bv] : [b + doorAt, a]);
    for (const st of stairPlan(sg, half * 2, 0, 0, F, (a, b) => g(...at(a, b)), (a, b) => trailDistAt(t, ...world(...at(a, b))))) {
      const [u, v] = at(st.x, st.z), [su, sv] = front[0] ? [st.sx, st.sz] : [st.sz, st.sx];
      P.box(su, st.top - st.bot, sv, u, (st.top + st.bot) / 2, v, rubble);
    }
  }

  // ---- 屋根
  const OV = def.small ? 0.28 : 0.45, pitch = def.pitch ?? 0.36, soffit = mul(wall, 0.55), edge = mul(roofC, winter ? 0.92 : 0.8);
  let roofY = (_u: number, _v: number) => top + TH;
  /** 傾いた面を、縦はぜの間隔で切って並べる。at(a, b)：a は軒に沿った位置、b は棟から外への距離。inner(a)：その位置で面が始まる b */
  const slope = (a0: number, a1: number, b1: number, inner: (a: number) => number, breaks: number[], at: (a: number, b: number, dy: number) => P3, out: P3) => {
    const cut = [a0, a1, ...breaks.filter((b) => b > a0 && b < a1)];
    const n = Math.max(1, Math.round((a1 - a0) / SEAM));
    for (let i = 0; i < n; i++) { const a = a0 + ((a1 - a0) * i) / n; if (i) cut.push(a); if (!winter) cut.push(a + 0.055); }
    cut.sort((p, q) => p - q);
    let k = 0;
    for (let i = 1; i < cut.length; i++) {
      const p = cut[i - 1], q = cut[i];
      if (q - p < 1e-4) continue;
      const seam = !winter && q - p < 0.08;
      if (seam) k++;
      const c = seam ? mul(roofC, 0.74) : mul(roofC, 0.97 + 0.06 * hash2(k, Math.round(hb.x), 23));
      W.poly([at(p, b1, 0), at(q, b1, 0), at(q, inner(q), 0), at(p, inner(p), 0)], [0, 1, 0], c);
    }
    // 軒裏と鼻隠し
    const E = [a0, ...breaks.filter((b) => b > a0 && b < a1).sort((p, q) => p - q), a1];
    for (let i = 1; i < E.length; i++) W.poly([at(E[i - 1], b1, -TH), at(E[i], b1, -TH), at(E[i], inner(E[i]), -TH), at(E[i - 1], inner(E[i - 1]), -TH)], [0, -1, 0], soffit);
    W.poly([at(a0, b1, 0), at(a1, b1, 0), at(a1, b1, -TH - 0.06), at(a0, b1, -TH - 0.06)], out, edge);
  };
  const rake = (p: P3, q: P3, out: P3) => W.poly([p, q, [q[0], q[1] - TH - 0.06, q[2]], [p[0], p[1] - TH - 0.06, p[2]]], out, edge);
  /** 妻の三角：縦板は縦、横板は横に切る */
  const gable = (e: number, rise: number, hL: number, hR: number) => {
    // hL・hR：u=-hw と u=hw での壁の上の高さ。切妻は中央が rise
    const yAt = (u: number) => (rise ? top + rise * (1 - Math.abs(u) / hw) : top + hL + ((hR - hL) * (u + hw)) / (2 * hw));
    const n = mat === 'vboard' || mat === 'tin' ? Math.round((2 * hw) / step) : 12;
    for (let i = 0; i < n; i++) { const a = -hw + (2 * hw * i) / n, b = -hw + (2 * hw * (i + 1)) / n; W.poly([[a, top, e], [b, top, e], [b, yAt(b), e], [a, yAt(a), e]], [0, 0, Math.sign(e)], (mat === 'vboard' || mat === 'tin') && i % 2 ? dark : wall); }
  };
  if (def.flat) {
    P.box(hw * 2 + 0.5, 0.22, hd * 2 + 0.5, 0, top + 0.11, 0, def.sheet ? mul(roofC, 0.82) : roofC);
    // 波板のような板：継ぎ目ごとに明るさを少し変え、細い影の筋を入れる
    if (def.sheet) {
      const n = Math.max(2, Math.round((hd * 2 + 0.5) / 0.62)), w = (hd * 2 + 0.5) / n, S = hw + 0.25;
      for (let i = 0; i < n; i++) for (const [a, b, k] of [[0, 0.06, 0.8], [0.06, 1, 0.95 + 0.09 * hash2(i, Math.round(hb.x), 27)]]) {
        const v0 = -hd - 0.25 + (i + a) * w, v1 = -hd - 0.25 + (i + b) * w;
        W.poly([[-S, top + 0.225, v0], [S, top + 0.225, v0], [S, top + 0.225, v1], [-S, top + 0.225, v1]], [0, 1, 0], mul(roofC, winter ? 1 : k));
      }
    }
  } else if (def.shed !== undefined) {
    const a = (def.shed * Math.PI) / 180, s = Math.sin(a) * cs + Math.cos(a) * sn >= 0 ? 1 : -1, H = hd + OV, S = hw + OV;
    const at = (v: number, b: number, dy: number): P3 => [s * b, top + (hw - b) * pitch + TH + dy, v];
    slope(-H, H, S, () => -S, [], at, [s, 0, 0]);
    for (const e of [-H, H]) rake(at(e, S, 0), at(e, -S, 0), [0, 0, Math.sign(e)]);
    rake(at(-H, -S, 0), at(H, -S, 0), [-s, 0, 0]);
    const rise = 2 * hw * pitch;
    for (const e of [-hd, hd]) gable(e, 0, s > 0 ? rise : 0, s > 0 ? 0 : rise);
    W.poly([[-s * hw, top, -hd], [-s * hw, top, hd], [-s * hw, top + rise, hd], [-s * hw, top + rise, -hd]], [-s, 0, 0], wall);
    roofY = (u) => top + (hw - s * u) * pitch + TH;
  } else {
    // 切妻・寄棟・方形。棟は長い辺（v）に沿う。寄棟の端は、まん中の面と同じ傾きで落とす
    const rise = hw * pitch, H = hd + OV, S = hw + OV, r0 = Math.max(0, hd - hw);
    const hp = def.hip === 'both' || def.hip === 'L+', hm = def.hip === 'both' || def.hip === 'L-', py = pitch * (hw / Math.max(0.1, hd - r0));
    const mid = (hd - r0) / hw; // 端の面の傾きの調整（幅より短い棟では急になる）
    const inner = (v: number) => Math.min(S, Math.max(0, hp ? (v - r0) / mid : 0, hm ? (-v - r0) / mid : 0));
    for (const s of [-1, 1]) {
      const at = (v: number, b: number, dy: number): P3 => [s * b, top + (hw - b) * pitch + TH + dy, v];
      const v0 = hm ? -(r0 + S * mid) : -H, v1 = hp ? r0 + S * mid : H;
      slope(v0, v1, S, inner, [hm ? -r0 : NaN, hp ? r0 : NaN].filter((q) => !Number.isNaN(q)), at, [s, 0, 0]);
      for (const [e, on] of [[H, !hp], [-H, !hm]] as [number, boolean][]) if (on) rake(at(e, S, 0), at(e, 0, 0), [0, 0, Math.sign(e)]);
    }
    for (const [e, on] of [[1, hp], [-1, hm]] as [number, boolean][]) {
      if (!on) { gable(e * hd, rise, 0, 0); continue; }
      const at = (u: number, b: number, dy: number): P3 => [u, top + (hw - b) * pitch + TH + dy, e * (r0 + b * mid)];
      slope(-S, S, S, (u) => Math.abs(u), [0], at, [0, 0, e]);
      for (const s of [-1, 1]) beam(P, [s * S, top - OV * pitch + TH + 0.02, e * (r0 + S * mid)], [0, top + rise + TH + 0.02, e * r0], 0.16, 0.05, edge);
    }
    const v0 = hm ? -r0 : -H, v1 = hp ? r0 : H;
    if (v1 - v0 > 0.2) P.box(0.26, 0.09, v1 - v0, 0, top + rise + TH + 0.03, (v0 + v1) / 2, edge);
    roofY = (u, v) => Math.min(top + rise - Math.abs(u) * pitch, hp && v > r0 ? top + rise - (v - r0) * py : 1e9, hm && v < -r0 ? top + rise - (-v - r0) * py : 1e9) + TH;
    // 軒先の白っぽい雨どいと、角の縦どい
    if (def.gutter) for (const s of [-1, 1]) {
      P.box(0.13, 0.13, hd * 2 + OV, s * (S + 0.05), top - OV * pitch + 0.02, 0, PALE);
      for (const v of [-hd + 0.12, hd - 0.12]) P.box(0.08, h + 0.6, 0.08, s * (hw + 0.1), top - (h + 0.6) / 2, v, PALE);
    }
  }
  // ---- 太陽光パネル：棟の南寄り。南館は東の面と南の寄棟の面、西館は東の面
  const idx = site.blocks.indexOf(def);
  if (site.solar?.includes(idx) && !winter) {
    const cell = mul(C(52, 66, 92), 1), ang = Math.atan(pitch);
    const v0 = -(hd - (def.hip === 'L-' ? hw : 0.6)) + 0.9;
    for (let i = 0; i < 5; i++) for (const q of [0.36, 0.7]) P.box(1.55, 0.05, 1.02, -hw * q, roofY(hw * q, 0) + 0.06, v0 + i * 1.08, cell, 0, 0, [1, 1, 1], ang);
    if (def.hip === 'L-') for (const [k, n] of [[0.45, 2], [0.75, 4]]) for (let i = 0; i < n; i++) { const v = -(hd - hw) - hw * k; P.box(1.02, 0.05, 1.55, (i - (n - 1) / 2) * 1.08, roofY(0, v) + 0.06, v, cell, 0, 0, [1, 1, 1], 0, -ang); }
  }
  // 南の端の棟：南の壁に付けた太陽光パネル 3 枚
  if (def.hip === 'both' && !def.small && !winter) for (let i = -1; i <= 1; i++) P.box(0.95, 1.5, 0.05, i * 1.1, F + 1.2, -hd - 0.12, C(44, 56, 84), 0, 0, [1, 1, 1], 0, 0.12);

  if (def.main) yard(P, W, hb, info, t);
  W.flush(P);
  return { geo: P.merge()! };

  // ---- 端の床の下が開いた物置：奥の壁と片がわだけ囲い、角の柱で上の壁を受ける。中にガスボンベ・木箱・棚
  function openStore() {
    const v0 = hd - OP, slab = F - 1.14, lin = F + 0.75, end: Rect = { ...full, v0 }, s = front[0] ? front[0] : -1, H = lin - slab, my = (lin + slab) / 2, vm = (v0 + hd) / 2;
    stone(B, F, lo);
    stone(end, slab, lo);
    walls(B, F, h);
    walls(end, lin, h - 0.75);
    P.box(0.12, H, OP, -s * (hw - 0.06), my, vm, mul(wall, 0.8));
    const inside = mul(wall, 0.4), W1 = hw - 0.125;
    W.poly([[-hw, slab, v0 + 0.02], [hw, slab, v0 + 0.02], [hw, lin, v0 + 0.02], [-hw, lin, v0 + 0.02]], [0, 0, 1], inside);
    W.poly([[-s * W1, slab, v0], [-s * W1, slab, hd], [-s * W1, lin, hd], [-s * W1, lin, v0]], [s, 0, 0], inside);
    W.poly([[-hw, lin - 0.01, v0], [hw, lin - 0.01, v0], [hw, lin - 0.01, hd], [-hw, lin - 0.01, hd]], [0, -1, 0], mul(wall, 0.32));
    W.poly([[-hw, slab + 0.015, v0], [hw, slab + 0.015, v0], [hw, slab + 0.015, hd], [-hw, slab + 0.015, hd]], [0, 1, 0], mul(CONC, 0.62));
    for (const [u, v] of [[s * (hw - 0.07), hd - 0.07], [s * (hw - 0.07), vm], [0, hd - 0.07]]) P.box(0.13, H, 0.13, u, my, v, corner);
    P.box(0.15, 0.17, OP, s * (hw - 0.06), lin + 0.02, vm, corner);
    P.box(hw * 2, 0.17, 0.15, 0, lin + 0.02, hd - 0.06, corner);
    for (const q of [0.75, 1.3]) P.box(0.45, 0.04, OP - 0.4, -s * (hw - 0.4), slab + q, vm, mul(PLANK, 0.8));
    for (let i = 0; i < 4; i++) P.add(new THREE.CylinderGeometry(0.16, 0.16, 1.15, 10).translate(s * (hw - 0.45 - 0.36 * (i % 2)), slab + 0.6, v0 + 0.3 + 0.36 * (i >> 1)), mul(STEEL, 0.72));
    for (const [u, y0, v, c] of [[-0.4, 0, hd - 0.75, WOOD], [-0.4, 0.42, hd - 0.75, BROWN], [-0.4, 0.79, vm, TARP], [-0.4, 0.79, vm + 0.8, WOOD]] as [number, number, number, THREE.Color][]) P.box(0.42, 0.36, 0.55, s * (hw * u - 0.35), slab + y0 + 0.2, v, mul(c, 0.7));
  }

  // ---- 建物に付く小さな造り（正面は u の front の側）
  function bit(kind: NonNullable<typeof def.bit>): HutBuild {
    const f = front[0] || 1, face = -f * hw, out = f * hw;
    const salmon = P0(site.wall), sd = mul(salmon, 0.86), red = P0(site.roof), base = Math.min(ground(full, 0.2)[0], F) - 0.5;
    let board: HutBuild['board'];
    if (kind === 'porch') {
      // 玄関：ゆるい切妻の小屋根。両開きのガラスの戸と、わきの赤い縦枠
      const H = 2.75, rs = 0.3;
      P.box(hw * 2, H + F - base, hd * 2, 0, (F + H + base) / 2, 0, salmon);
      P.box(hw * 2 + 0.06, 0.32 + F - base, hd * 2 + 0.06, 0, (F + 0.32 + base) / 2 - 0.1, 0, CONC);
      const S = hd + 0.18, ue = out + f * 0.22, yt = (v: number) => F + H + 0.12 + rs * (1 - Math.abs(v) / S);
      for (const s of [-1, 1]) {
        W.poly([[face, yt(0), 0], [ue, yt(0), 0], [ue, yt(S), s * S], [face, yt(S), s * S]], [0, 1, 0], roofC);
        W.poly([[face, yt(S), s * S], [ue, yt(S), s * S], [ue, yt(S) - 0.3, s * S], [face, yt(S) - 0.3, s * S]], [0, 0, s], mul(red, 0.86));
        W.poly([[ue, yt(0), 0], [ue, yt(S), s * S], [ue, yt(S) - 0.3, s * S], [ue, yt(0) - 0.3, 0]], [f, 0, 0], mul(red, 0.9));
        W.poly([[face, yt(0) - 0.3, 0], [ue, yt(0) - 0.3, 0], [ue, yt(S) - 0.3, s * S], [face, yt(S) - 0.3, s * S]], [0, -1, 0], sd);
        W.poly([[out, F + H, 0], [out, F + H, s * hd], [out, yt(0) - 0.3, 0]], [f, 0, 0], salmon);
      }
      panel(full, front, 0, F + 1.06, 1.72, 2.12, 0.02, BROWN);
      for (const s of [-1, 1]) {
        panel(full, front, s * 0.41, F + 1.5, 0.7, 1.02, 0.035, GLASS, 1);
        panel(full, front, s * 0.41, F + 0.5, 0.74, 0.86, 0.035, DOOR);
        plate(full, front, s * 0.95, F + 1.12, 0.1, 2.3, 0.18, FIN);
      }
      const bw = 1.3, bh = 0.42, by = F + 2.45;
      plate(full, front, 0, by, bw + 0.08, bh + 0.08, 0.06, WOOD);
      board = { x: out + f * 0.075, y: by, z: 0, ry: f > 0 ? Math.PI / 2 : -Math.PI / 2, w: bw, h: bh, wood: true };
    } else if (kind === 'bay') {
      // 張り出し部屋：低い赤い屋根と、南へ下りる階段室（屋根が斜めに下がる）
      const H = 2.45, V = -hd - 2.9;
      P.box(hw * 2, H, hd * 2, 0, F + H / 2, 0, salmon);
      P.box(hw * 2 + 0.05, F - base + 0.12, hd * 2 + 0.05, 0, (F + 0.12 + base) / 2, 0, CONC);
      P.box(hw * 2 + 0.24, 0.34, hd * 2 + 0.24, 0, F + H + 0.05, 0, mul(red, 0.9));
      W.poly([[-hw - 0.12, F + H + 0.24, -hd - 0.12], [hw + 0.12, F + H + 0.24, -hd - 0.12], [hw + 0.12, F + H + 0.24, hd + 0.12], [-hw - 0.12, F + H + 0.24, hd + 0.12]], [0, 1, 0], roofC);
      const y0 = F + H + 0.1, y1 = F - 0.1, gb = Math.min(base, g(0, V) - 0.4);
      for (const s of [-1, 1]) W.poly([[s * hw, gb, -hd], [s * hw, gb, V], [s * hw, y1, V], [s * hw, y0, -hd]], [s, 0, 0], s === f ? salmon : sd);
      W.poly([[-hw, gb, V], [hw, gb, V], [hw, y1, V], [-hw, y1, V]], [0, 0, -1], salmon);
      const o = 0.1;
      W.poly([[-hw - o, y0 + 0.08, -hd], [hw + o, y0 + 0.08, -hd], [hw + o, y1 + 0.02, V - o], [-hw - o, y1 + 0.02, V - o]], [0, 1, 0], roofC);
      for (const s of [-1, 1]) W.poly([[s * (hw + o), y0 + 0.08, -hd], [s * (hw + o), y1 + 0.02, V - o], [s * (hw + o), y1 - 0.16, V - o], [s * (hw + o), y0 - 0.1, -hd]], [s, 0, 0], mul(red, 0.86));
      const frame = (n: [number, number], a: number, w: number) => { panel(full, n, a, F + 1.35, w, 1.1, 0.02, BROWN); for (const s of [-1, 1]) { panel(full, n, a + (s * (w - 0.08)) / 4, F + 1.35, (w - 0.2) / 2, 0.96, 0.035, GLASS, 1); plate(full, n, a + s * (w / 2 + 0.06), F + 1.35, 0.08, 1.3, 0.14, FIN); } };
      frame([f, 0], 0.5, 1.35); frame([0, 1], 0, 1.5);
      // 目地
      for (const a of [-0.95, 0, 0.95]) panel(full, [f, 0], a, F + H / 2, 0.025, H, 0.01, sd);
    } else if (kind === 'lean') {
      // 風よけの差し掛け：木の柱と横桟に、くすんだ透明の波板。屋根は色あせた波板。中に長いす
      const hi = 2.75, lw = 2.35, yb = (u: number, v: number) => g(u, v);
      const n = 7;
      for (let i = 0; i <= n; i++) {
        const v = -hd + 0.06 + ((hd * 2 - 0.12) * i) / n, y0 = yb(out, v);
        P.box(0.09, F + lw - y0 + 0.2, 0.09, out - f * 0.06, (F + lw + y0 - 0.2) / 2, v, WOOD);
      }
      for (const v of [-hd + 0.06, 0, hd - 0.06]) { const u = face + f * 0.06, y0 = yb(u, v) - 0.3; P.box(0.09, F + hi - y0, 0.09, u, (F + hi + y0) / 2, v, WOOD); }
      for (const q of [0.35, 0.95, 1.55, 2.1]) P.box(0.05, 0.09, hd * 2 - 1.5, out - f * 0.02, F + q, 0.75, WOOD);
      P.box(0.12, 0.16, hd * 2 + 0.2, out, F + lw + 0.02, 0, BROWN);
      const rc = winter ? roofC : P0([190, 176, 158]);
      const k = Math.round((hd * 2) / 0.3);
      for (let i = 0; i < k; i++) {
        const a = -hd - 0.1 + ((hd * 2 + 0.2) * i) / k, b = a + (hd * 2 + 0.2) / k, q: P3[] = [[face, F + hi, a], [face, F + hi, b], [out + f * 0.25, F + lw + 0.1, b], [out + f * 0.25, F + lw + 0.1, a]];
        W.poly(q, [0, 1, 0], i % 2 && !winter ? mul(rc, 0.88) : rc);
      }
      W.poly([[face, F + hi - 0.03, -hd], [face, F + hi - 0.03, hd], [out, F + lw + 0.07, hd], [out, F + lw + 0.07, -hd]], [0, -1, 0], mul(rc, 0.6));
      // 波板の面。南の端の 1.4 m は出入り口
      const s0 = -hd + 1.4, col = new THREE.Color(1, 1, 1);
      Q.box(0.02, lw - 0.35, hd - s0, out + f * 0.03, F + lw / 2 + 0.15, (hd + s0) / 2, col);
      Q.box(hw * 2 - 0.1, lw - 0.35, 0.02, 0, F + lw / 2 + 0.15, hd, col);
      for (let v = s0 + 0.08; v < hd; v += 0.24) Q.box(0.02, lw - 0.35, 0.025, out + f * 0.05, F + lw / 2 + 0.15, v, col);
      if (!winter) for (const [u, w, y2] of [[face + f * 0.35, 0.5, 0.44], [face + f * 0.2, 0.32, 1.25]]) { P.box(w, 0.05, hd * 2 - 1.8, u, F + y2, 0.7, PLANK); for (const v of [s0 + 0.6, 0.8, hd - 0.5]) P.box(0.07, y2, 0.07, u, F + y2 / 2, v, PIPE); }
    } else {
      // 貯水タンクの列：ステンレスの四角いパネルのタンク
      const n = 5, L = (hd * 2) / n, H = 1.9, y0 = ground(full, 0)[1] + 0.12;
      P.box(hw * 2 + 0.2, y0 - base + 0.1, hd * 2 + 0.2, 0, (y0 + base - 0.1) / 2, 0, CONC);
      const rib = mul(STEEL, 0.8);
      for (let i = 0; i < n; i++) {
        const v = -hd + (i + 0.5) * L, r: Rect = { u0: -hw, u1: hw, v0: v - L / 2 + 0.06, v1: v + L / 2 - 0.06 };
        P.box(hw * 2, H, L - 0.12, 0, y0 + H / 2, v, winter ? mul(STEEL, 1.05) : STEEL);
        for (const m of SIDES) { const len = m[0] ? L - 0.12 : hw * 2; for (const a of [-0.5, 0, 0.5]) panel(r, m, a * (len - 0.05), y0 + H / 2, 0.05, H, 0.015, rib); for (const a of [0.02, 0.5, 0.98]) panel(r, m, 0, y0 + H * a, len, 0.05, 0.018, rib); }
        P.add(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 10).translate(0, y0 + H + 0.05, v), rib);
      }
    }
    W.flush(P);
    return { geo: P.merge()!, board, clear: Q.list.length ? Q.merge()! : undefined };
  }
}

/** 本館の前の広場とまわり。形は本館の座標で返す */
function yard(P: Parts, W: Faces, hb: HutBox, info: BlockInfo, t: Terrain) {
  const winter = t.season.id === 'winter', c0 = Math.cos(hb.rot), s0 = Math.sin(hb.rot);
  const loc = (x: number, z: number): [number, number] => { const dx = x - hb.x, dz = z - hb.z; return [dx * c0 - dz * s0, dx * s0 + dz * c0]; };
  const L3 = (x: number, y: number, z: number): P3 => { const [u, v] = loc(x, z); return [u, y, v]; };
  const def = info.def, ax = hb.x - def.e, az = hb.z - def.s;
  /** 表の基準点からの東・南（m）→ 世界の座標（本館は動かされていない前提） */
  const free = (x: number, z: number, m: number, tr = 1.3) => trailDistAt(t, x, z) >= tr && !t.huts.some((o) => insideHut(o, x, z, m));
  for (const d of info.decks) if (d.def.kind !== 'stilt') deckGeometry(P, hb, d, t);
  stilts();
  const D = info.decks[0];
  if (!D) return;
  // 広場の座標：k は北へ、o は東へ
  const { nx, nz, ex, ez, at } = yardAxes(D);
  const Y = D.y, E = fenceOut(D), yaw = Math.atan2(nx, nz) - hb.rot;
  const box = (w: number, h: number, l: number, k: number, y: number, o: number, c: Shade) => { const [u, v] = loc(...at(k, o)); P.box(w, h, l, u, y, v, c, 0, yaw); };

  // ---- 東のふち：赤茶の板の柵と、その内側に一列に続く長い机と長いす。机に向かうと、常念岳の方の山々を向く（場所は sim/yardfence.ts）
  const run = fenceRun(t, D);
  if (run) {
    const [a, b] = run, m = (a + b) / 2, len = b - a;
    box(0.07, 1.05, len, m, Y + 0.68, E, FENCE);
    for (let y = 0.36; y < 1.2; y += 0.26) box(0.075, 0.02, len, m, Y + y, E, mul(FENCE, 0.8));
    box(0.12, 0.09, len + 0.1, m, Y + 1.25, E, PIPE);
    const n = Math.max(2, Math.round(len / 1.7)), L = len / n;
    for (let i = 0; i <= n; i++) {
      const k = a + L * i, g = (o: number) => Math.min(Y, heightAt(t, ...at(k, o))) - 0.1;
      const leg = (o: number, top: number, w: number) => { const y0 = g(o); box(w, top - y0, w, k, (top + y0) / 2, o, PIPE); };
      leg(E - 0.1, Y + 1.22, 0.09);
      leg(E - 0.66, Y + 0.94, 0.07);
      for (const o of [E - 1.06, E - 1.34]) leg(o, Y + 0.56, 0.06);
      // 机と長いすを受ける横木と、柵からの筋かい
      box(0.6, 0.07, 0.06, k, Y + 0.9, E - 0.42, PIPE);
      box(0.4, 0.06, 0.06, k, Y + 0.52, E - 1.2, PIPE);
      const p = at(k, E - 0.12), q = at(k, E - 0.66);
      beam(P, L3(p[0], Y + 0.3, p[1]), L3(q[0], Y + 0.88, q[1]), 0.05, 0.05, PIPE);
    }
    // 天板は 4 枚、座面は 2 枚の厚い板。1 区切りごとに継ぎ、日に焼けて柵より白っぽい
    for (let i = 0; i < n; i++) {
      const k = a + L * (i + 0.5), l = L - 0.015;
      const tone = (j: number) => mul(TOP, 0.86 + 0.22 * hash2(i, j, 171));
      for (let j = 0; j < 4; j++) box(0.152, 0.055, l, k, Y + 0.96, E - 0.13 - j * 0.162, tone(j));
      box(0.035, 0.12, l, k, Y + 0.9, E - 0.71, mul(TOP, 0.72));
      for (let j = 0; j < 2; j++) box(0.172, 0.055, l, k, Y + 0.58, E - 1.11 - j * 0.182, tone(j + 5));
      box(0.03, 0.09, l, k, Y + 0.53, E - 1.375, mul(TOP, 0.72));
      if (winter) { box(0.62, 0.16, l, k, Y + 1.06, E - 0.38, SNOW); box(0.34, 0.13, l, k, Y + 0.67, E - 1.2, SNOW); continue; }
      // 机の上のカップと、長いすに置いたザック
      for (let j = 0; j < 2; j++) {
        if (hash2(i, j, 172) > 0.45) continue;
        const [u, v] = loc(...at(k + (hash2(i, j, 173) - 0.5) * l * 0.8, E - 0.3 - 0.2 * hash2(i, j, 174)));
        P.add(new THREE.CylinderGeometry(0.042, 0.034, 0.1, 8).translate(u, Y + 1.037, v), hash2(i, j, 175) < 0.5 ? C(236, 236, 232) : C(206, 148, 52));
      }
      if (hash2(i, 3, 176) < 0.36) {
        const c = PACKS[Math.floor(hash2(i, 4, 176) * PACKS.length)], q = k + (hash2(i, 5, 176) - 0.5) * 0.7;
        // 本体・ふた・外のポケット・両わきのポケット（底は座面の上）
        box(0.24, 0.44, 0.3, q, Y + 0.83, E - 1.16, c);
        box(0.2, 0.1, 0.25, q, Y + 1.09, E - 1.16, mul(c, 0.74));
        box(0.08, 0.22, 0.2, q, Y + 0.76, E - 1.31, mul(c, 0.84));
        for (const e of [-0.17, 0.17]) box(0.13, 0.18, 0.05, q + e, Y + 0.72, E - 1.17, mul(c, 0.64));
      }
    }
  }
  // 石の道の北がわ：赤茶のパイプの手すり
  let last: number | null = null;
  for (let k = run ? run[1] + 0.1 : 1; k <= D.hd - 0.3; k += 1.3) {
    if (!free(...at(k, E), 0.3, 1.4)) { last = null; continue; }
    box(0.07, 1.05, 0.07, k, Y + 0.5, E, PIPE);
    if (last !== null) for (const y of [0.35, 0.68, 1.02]) box(0.055, 0.055, k - last, (k + last) / 2, Y + y, E, PIPE);
    last = k;
  }

  // ---- 玄関の前：ふぞろいの平らな石を、灰色の目地にはめて敷く
  const porch = t.huts.find((o) => o.block?.def.bit === 'porch' && o.placeId === hb.placeId);
  if (porch && !winter) {
    const px = porch.x + ex * porch.hw, pz = porch.z + ez * porch.hw, top = Y + 0.07, RX = 3.4, RZ = 2.9;
    const ring = Array.from({ length: 17 }, (_, i) => { const a = (Math.PI * i) / 16; return L3(px + nx * Math.cos(a) * RX + ex * Math.sin(a) * RZ, top, pz + nz * Math.cos(a) * RX + ez * Math.sin(a) * RZ); });
    W.poly(ring, [0, 1, 0], mul(CONC, 0.8));
    for (let i = 0; i < 16; i++) W.poly([ring[i], ring[i + 1], [ring[i + 1][0], top - 0.25, ring[i + 1][2]], [ring[i][0], top - 0.25, ring[i][2]]], [ring[i][0] - ring[8][0] * 0.5, 0, ring[i][2]], mul(CONC, 0.7));
    const tones = [C(150, 152, 140), C(172, 168, 154), C(134, 142, 136), C(166, 146, 122), C(142, 136, 130)];
    for (let i = -7; i <= 7; i++) for (let j = 0; j <= 6; j++) {
      const a = i * 0.5 + (j % 2) * 0.25 + (hash2(i, j, 61) - 0.5) * 0.14, b = 0.28 + j * 0.44 + (hash2(i, j, 62) - 0.5) * 0.12;
      if ((a / (RX - 0.2)) ** 2 + (b / (RZ - 0.2)) ** 2 > 1) continue;
      const pts: P3[] = [], m = 5 + Math.floor(hash2(i, j, 63) * 2);
      for (let q = 0; q < m; q++) { const w = (q / m) * Math.PI * 2 + hash2(i, j, 64), r = 0.2 + 0.07 * hash2(i * 9 + q, j, 65); const A = a + Math.cos(w) * r * 1.12, B = b + Math.sin(w) * r; pts.push(L3(px + nx * A + ex * B, top + 0.02, pz + nz * A + ez * B)); }
      W.poly(pts, [0, 1, 0], mul(tones[Math.floor(hash2(i, j, 66) * 5)], 0.86 + 0.24 * hash2(i, j, 67)));
    }
  }

  // ---- 玄関の両わきの壁ぎわ：赤茶の小さな机と長いす（山行記録の写真）
  if (porch && !winter) for (const q of [-1, 1]) {
    const at2 = (a: number, o: number): [number, number] => [porch.x + nx * (q * (porch.hd + 0.95) + a) + ex * (o - porch.hw), porch.z + nz * (q * (porch.hd + 0.95) + a) + ez * (o - porch.hw)];
    if (!free(...at2(0, 1.4), 0.1, 1.1)) continue;
    const put = (w: number, h: number, l: number, a: number, y: number, o: number, c: Shade) => { const [u, v] = loc(...at2(a, o)); P.box(w, h, l, u, Y + 0.05 + y, v, c, 0, yaw); };
    for (let j = 0; j < 3; j++) put(0.17, 0.05, 1.3, 0, 0.68, 0.62 + j * 0.18, mul(PLANK, 0.95 + 0.12 * (j % 2)));
    for (const o of [0.26, 1.34]) { put(0.24, 0.05, 1.3, 0, 0.42, o, PLANK); for (const a of [-0.5, 0.5]) put(0.06, 0.4, 0.06, a, 0.2, o, PIPE); }
    for (const a of [-0.5, 0.5]) { put(0.5, 0.06, 0.06, a, 0.62, 0.8, PIPE); put(0.07, 0.64, 0.07, a, 0.32, 0.8, PIPE); }
  }

  // ---- 柵の下・テラスの下の斜面：石を詰めた低い段が、階段状に並ぶ
  if (!winter) {
    /** 段ごとに高さをそろえ、地面がその高さになる所（等高線）に沿って石を積む */
    const steps = (d: { x: number; z: number; y: number; hw: number }, k0: number, k1: number, rows: number) => {
      const RISE = 0.62, ST = 0.6, n = Math.round((k1 - k0) / ST);
      const P2 = (k: number, o: number): [number, number] => [d.x + nx * k + ex * (d.hw + o), d.z + nz * k + ez * (d.hw + o)];
      for (let i = 0; i < rows; i++) {
        const lv = d.y - 0.15 - i * RISE, os: number[] = [];
        for (let j = 0; j <= n; j++) { let o = 0.1; while (o < 13 && heightAt(t, ...P2(k0 + j * ST, o)) > lv - RISE * 0.6) o += 0.12; os.push(o); }
        const sm = os.map((_, j) => { let q = 0, w = 0; for (let e = -3; e <= 3; e++) { const v = os[j + e]; if (v !== undefined) { q += v; w++; } } return q / w; });
        for (let j = Math.floor(hash2(i, 5, 75) * 2); j < n - Math.floor(hash2(i, 6, 75) * 3); j++) {
          const p = P2(k0 + j * ST, sm[j]), q = P2(k0 + (j + 1) * ST, sm[j + 1]), x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, l = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (sm[j] > 12 || l > 1.7 || !free(x, z, 0.4, 1.4)) continue;
          // 見える面（上・外側・両端）だけを作る。上の面は明るく、石の面は暗く：離れて見ると細い筋が並ぶ
          const h1 = hash2(j + Math.round(d.x), i, 71), y1 = lv + 0.1 + 0.05 * h1, y0 = Math.min(heightAt(t, x + ex * 0.5, z + ez * 0.5), y1 - 0.4) - 0.2, hh = y1 - y0;
          const ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l, w = 0.27 + 0.05 * h1, back = 0.75, c = l / 2 + 0.02, shade = mul(DRY, 0.84 + 0.22 * hash2(j, i, 73));
          const pt = (k: number, o: number, y: number) => L3(x + ux * k - uz * o, y, z + uz * k + ux * o), O = L3(hb.x + -uz, 0, hb.z + ux), K = L3(hb.x + ux, 0, hb.z + uz);
          W.poly([pt(-c, -back, y1), pt(c, -back, y1), pt(c, w, y1), pt(-c, w, y1)], [0, 1, 0], mul(shade, 1.12));
          const rows2 = Math.max(1, Math.round(hh / 0.24));
          for (let r = 0; r < rows2; r++) for (const m of [-1, 1]) {
            const k0 = m < 0 ? -c : 0, k1 = m < 0 ? 0 : c, a0 = y0 + (hh * r) / rows2, a1 = y0 + (hh * (r + 1)) / rows2;
            W.poly([pt(k0, w, a0), pt(k1, w, a0), pt(k1, w, a1), pt(k0, w, a1)], O, mul(shade, 0.42 + 0.26 * hash2(j * 2 + m, r + i * 7, 74)));
          }
          for (const m of [-1, 1]) W.poly([pt(m * c, -back, y0), pt(m * c, w, y0), pt(m * c, w, y1), pt(m * c, -back, y1)], [K[0] * m, 0, K[2] * m], mul(shade, 0.55));
        }
      }
    };
    steps(D, -D.hd - 1.6, 1, 14);
    const T2 = info.decks[1];
    if (T2) steps(T2, -T2.hd - 0.5, T2.hd + 1, 11);
  }

  // ---- 石の道：広場の東のふちから尾根の方へ下りる登山道に、平らな石を並べる
  if (!winter) for (const tr of t.trails) for (let i = 1; i < tr.pts.length; i++) {
    const a = tr.pts[i - 1], b = tr.pts[i], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 0.62));
    if (Math.hypot(a.x - D.x, a.z - D.z) > 40) continue;
    // 広場より低く、広場の東〜北東にある所だけ
    for (let q = 0; q < n; q++) {
      const w = q / n, x = a.x + (b.x - a.x) * w, z = a.z + (b.z - a.z) * w, rx = x - D.x, rz = z - D.z, K = rx * nx + rz * nz, O = rx * ex + rz * ez;
      if (O < D.hw + 0.4 || K < -2 || K > 24 || O > 14) continue;
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = (b.x - a.x) / l, uz = (b.z - a.z) / l, rot = Math.atan2(ux, uz) - hb.rot;
      for (const s of [-1, 1]) {
        const h1 = hash2(Math.round(x * 10), Math.round(z * 10) + s, 81), o = s * (0.38 + 0.08 * h1), X = x + uz * o, Z = z - ux * o, [lx, lz] = loc(X, Z);
        P.box(0.66 + 0.16 * h1, 0.24, 0.5 + 0.12 * h1, lx, heightAt(t, X, Z) - 0.03, lz, mul(C(170, 166, 154), 0.82 + 0.3 * h1), 0, rot + (h1 - 0.5) * 0.5);
      }
    }
  }

  // ---- 青いシートで包んだ筒：穂先へ向かう道の西わき（写真 2 枚から求めた位置）と、南の端のデッキの上
  const roll = (e: number, s: number, azim: number, L: number, r: number, y?: number) => {
    const x = ax + e, z = az + s, a = (azim * Math.PI) / 180, kx = Math.sin(a), kz = -Math.cos(a);
    if (winter || (y === undefined && !free(x, z, 1.2, 1.4))) return;
    const g = new THREE.CylinderGeometry(r, r, L, 14, 7), q = g.attributes.position;
    // しわとたるみ：下は地面でつぶれ、縛った所は細い
    for (let i = 0; i < q.count; i++) {
      const X = q.getX(i), Y = q.getY(i), Z = q.getZ(i), tie = Math.min(Math.abs(Y - L * 0.22), Math.abs(Y + L * 0.22)), k = Math.hypot(X, Z) < 0.01 ? 1 : (tie < L * 0.05 ? 0.88 : 1) * (0.94 + 0.12 * hash2(Math.round(X * 40) + 7, Math.round((Y + Z) * 40), 91));
      q.setXYZ(i, X * k, Y, Math.max(Z * k, -r * 0.78));
    }
    // 筒の軸（y）を寝かせ、下（-z）を地面へ
    const [u, v] = loc(x, z), [u1, v1] = loc(x + kx, z + kz), ax1 = new THREE.Vector3(u1 - u, 0, v1 - v).normalize(), up = new THREE.Vector3(0, 1, 0);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(ax1, up), ax1, up));
    g.computeVertexNormals();
    const y0 = (y ?? Math.min(heightAt(t, x + kx * L * 0.4, z + kz * L * 0.4), heightAt(t, x - kx * L * 0.4, z - kz * L * 0.4))) + r * 0.74;
    g.translate(u, y0, v);
    P.add(g, TARP);
    for (const m of [-0.22, 0.22]) P.add(new THREE.TorusGeometry(r * 0.9, 0.018, 5, 14).applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(ax1, up), up, ax1.clone().negate())).translate(u + ax1.x * L * m, y0, v + ax1.z * L * m), PALE);
  };
  roll(34, -62.6, 335, 2.2, 0.46);
  const SD = info.decks.find((d) => d.def.kind === 'stilt');
  if (SD) roll(4, 29.9, 5, 1.6, 0.4, SD.y + 0.05);

  // ---- 小物：診療所のわきの赤いドラム缶、南の赤茶の縦型タンクと黒い樽、南の小屋の白いタンク
  const drum = (e: number, s: number, r: number, h: number, c: THREE.Color) => {
    const x = ax + e, z = az + s;
    if (!free(x, z, r + 0.1)) return;
    const [u, v] = loc(x, z);
    P.add(new THREE.CylinderGeometry(r, r, h, 12).translate(u, heightAt(t, x, z) + h / 2 - 0.08, v), c);
  };
  const RED = P0([206, 44, 40]), TANK = P0([140, 66, 54]), BLACK = C(38, 38, 42);
  for (const [e, s] of [[27.3, -41.6], [27.9, -42.1], [26.7, -42.2], [27.4, -42.8]]) drum(e, s, 0.29, 0.9, RED);
  drum(7.9, 17.6, 0.62, 1.9, TANK);
  for (const s of [21.6, 22.8, 24]) drum(8.1, s, 0.44, 1.05, BLACK);
  if (!winter) for (const s of [61.6, 63.2]) { const x = ax - 4.6, z = az + s; if (free(x, z, 0.7)) { const [u, v] = loc(x, z); P.box(1.1, 1.1, 1.2, u, heightAt(t, x, z) + 0.5, v, PALE, 0, 0.2); } }

  /** 南の端の、柱で支えたデッキ：板の床、赤茶の鉄パイプの脚、外まわりに筋かいの入った木の手すり */
  function stilts() {
    const RAIL = mul(FENCE, 0.94), wz = (d: { x: number; z: number; rot: number }, u: number, v: number): [number, number] => [d.x + u * Math.cos(d.rot) + v * Math.sin(d.rot), d.z - u * Math.sin(d.rot) + v * Math.cos(d.rot)];
    for (const d of info.decks) {
      if (d.def.kind !== 'stilt') continue;
      const long = d.hd > d.hw, n = Math.round(((long ? d.hw : d.hd) * 2) / 0.19), w = ((long ? d.hw : d.hd) * 2) / n, L = (long ? d.hd : d.hw) * 2;
      for (let i = 0; i < n; i++) {
        const o = -(long ? d.hw : d.hd) + (i + 0.5) * w, [u, v] = loc(...wz(d, long ? o : 0, long ? 0 : o));
        P.box(long ? w - 0.015 : L, 0.05, long ? L : w - 0.015, u, d.y + 0.005, v, winter ? C(226, 231, 240) : mul(PLANK, 0.95 + 0.25 * hash2(i, Math.round(d.x), 93)), 0, d.rot - hb.rot);
      }
      // 床を受ける横木
      const m = Math.max(2, Math.round(L / 1.25) + 1);
      for (let i = 0; i < m; i++) {
        const q = -L / 2 + 0.06 + ((L - 0.12) * i) / (m - 1), a = wz(d, long ? -d.hw : q, long ? q : -d.hd), b = wz(d, long ? d.hw : q, long ? q : d.hd);
        beam(P, L3(a[0], d.y - 0.1, a[1]), L3(b[0], d.y - 0.1, b[1]), 0.08, 0.14, mul(PLANK, 0.7));
      }
    }
    const Y0 = stiltDecks(t)[0]?.y, posts = new Set<string>();
    if (Y0 === undefined) return;
    deckEdges(t).forEach(([x0, z0, x1, z1], i) => {
      for (const [x, z] of [[x0, z0], [x1, z1]]) {
        const key = `${Math.round(x * 4)},${Math.round(z * 4)}`;
        if (posts.has(key)) continue;
        posts.add(key);
        const gy = heightAt(t, x, z), [u, v] = loc(x, z);
        P.box(0.09, 1.12, 0.09, u, Y0 + 0.52, v, RAIL, 0, 0);
        if (Y0 - gy > 0.1) P.box(0.075, Y0 - gy + 0.3, 0.075, u, (Y0 + gy - 0.3) / 2, v, PIPE);
      }
      const at3 = (q: number, y: number) => L3(x0 + (x1 - x0) * q, y, z0 + (z1 - z0) * q);
      beam(P, at3(0, Y0 + 1.06), at3(1, Y0 + 1.06), 0.11, 0.05, RAIL);
      beam(P, at3(0, Y0 + 0.56), at3(1, Y0 + 0.56), 0.04, 0.09, RAIL);
      beam(P, at3(0, Y0 + 0.12), at3(1, Y0 + 0.12), 0.04, 0.09, RAIL);
      beam(P, at3(0, Y0 - 0.09), at3(1, Y0 - 0.09), 0.07, 0.16, mul(PLANK, 0.78));
      // 手すりの筋かい：1 区切りごとに向きを変える
      const [a, b] = i % 2 ? [Y0 + 0.14, Y0 + 1.02] : [Y0 + 1.02, Y0 + 0.14];
      beam(P, at3(0, a), at3(1, b), 0.045, 0.08, mul(RAIL, 0.9));
      // 脚の筋かい：高い所だけ
      const g0 = heightAt(t, x0, z0), g1 = heightAt(t, x1, z1);
      if (Y0 - Math.max(g0, g1) > 1.3) beam(P, at3(0, i % 2 ? g0 + 0.25 : Y0 - 0.25), at3(1, i % 2 ? Y0 - 0.25 : g1 + 0.25), 0.05, 0.05, PIPE);
    });
  }
}
