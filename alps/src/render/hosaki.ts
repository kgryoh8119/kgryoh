// 槍の穂先の設備：鉄のハシゴ・鎖・足場のピン・岩のペンキの印・山頂のハシゴの出口（縦材が曲がった手すり）
// ルート（sim/yari.ts）の点の並びから作る。地面は細かい格子（0.75 m）の面 surf に合わせる。
// 寸法は調べた値：
// ・ハシゴ：幅 45 cm、段は 30 cm ごと、傾き 75〜80 度。全体が錆びて赤茶色の鉄（銀色ではない）。縦材は平たい溝形鋼、
//   段は角の鉄。継ぎ目は添え板と大きなボルト 4 本。継ぎ目から斜めの支柱で岩へ突っ張り、横の岩からワイヤーで引く。
//   岩から数 cm〜10 cm あまり浮く。上の端は手すりとして伸びる。
//   いちばん上（山頂の直下）は登り・下りの 2 本が並ぶ。縦材がそのまま伸び、直角に 2 回曲がって手すりになり山頂の岩に刺さる。ステンレスの太い鎖。
// ・鎖：錆びて赤茶色になった太さ 16〜20 mm の輪（写真から）。1.5〜2 m ごとの輪の付いたボルト（アンカー）で岩壁の手の高さに留め、
//   少し垂れて岩に載る。鎖があるのは鎖場だけで、ほかの岩場（'rock'）は鎖なしでペンキの印をたどる
// ・足場のピン：岩に打ったコの字の鉄の足場（6 本の鉄杭）
// ・ペンキの印：白い ○（道）・矢印（進む向き。登りは ↑、下りは下り用の矢印）・×（ここから入るな）
import * as THREE from 'three';
import { clamp } from '../sim/noise.ts';
import type { Terrain } from '../sim/terrain.ts';
import type { YFeat } from '../sim/yari.ts';
import { hash2 } from '../sim/trees.ts';
import type { GeoBuf } from './structs.ts';

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len3 = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
/** 亜鉛めっきの鉄（くすんだ銀）・錆・鎖・白いペンキ */
const GALV = C(162, 165, 163), RUST = C(126, 84, 56), RUST_D = C(92, 62, 44), PAINT = C(236, 234, 224);
/** 道の鎖（錆びた赤茶の太い輪）：明るい錆・暗い錆 */
const CHAIN_R = C(124, 72, 42), CHAIN_RD = C(82, 50, 32);
/** ハシゴの鉄（錆びた赤茶）・すれて明るい所・影の側・ワイヤー・ステンレスの鎖 */
const LAD = C(118, 76, 62), LAD_L = C(158, 122, 108), LAD_D = C(80, 52, 42), WIRE = C(150, 150, 146), STAIN = C(176, 178, 180);
/** 岩に残る古い金具 */
const OLD = C(46, 42, 40);
/** 縦材（溝形鋼）の幅の半分・奥行きの半分 */
const RAIL_W = 0.035, RAIL_D = 0.02;
const mixC = (a: THREE.Color, b: THREE.Color, k: number) => a.clone().lerp(b, clamp(k, 0, 1));

/** ハシゴの幅の半分・横木の間隔 */
export const LADDER_HW = 0.225;
export const RUNG = 0.3;

export interface Hosaki {
  /** ハシゴの上なら足の高さ（ハシゴの線）。外なら null */
  groundY(x: number, z: number): number | null;
  /** ハシゴ・鎖場（足場のピンを含む）・鎖のない岩場 */
  featAt(x: number, z: number): 'ladder' | 'ledge' | 'chain' | 'rock' | null;
}

interface Seg { a: V3; b: V3; f: YFeat; rid: string }

export function buildHosaki(g: GeoBuf, t: Terrain, surf: (x: number, z: number) => number): Hosaki | null {
  const Y = t.yari;
  if (!Y) return null;
  const segs: Seg[] = [];
  for (const R of Y.routes) for (let i = 0; i + 1 < R.pts.length; i++) {
    const p = R.pts[i], q = R.pts[i + 1];
    segs.push({ a: [p.x, p.y, p.z], b: [q.x, q.y, q.z], f: q.f, rid: R.id });
  }
  /** 岩の面までの距離：点 q から向き dir に進んで、地面より下に入るところ（最初から中なら負） */
  const rockDist = (q: V3, dir: V3, from = -0.6, to = 1.4) => {
    for (let k = from; k <= to; k += 0.02) {
      const x = q[0] + dir[0] * k, y = q[1] + dir[1] * k, z = q[2] + dir[2] * k;
      if (y < surf(x, z)) return k;
    }
    return to;
  };
  /** 面の向き（上向きの法線） */
  const normalAt = (x: number, z: number, e = 0.15): V3 => {
    const gx = (surf(x + e, z) - surf(x - e, z)) / (2 * e), gz = (surf(x, z + e) - surf(x, z - e)) / (2 * e);
    return norm([-gx, 1, -gz]);
  };

  // ---- ハシゴ
  /** 縦材の上の端：tp は 1 回目の角、bend は 2 回目の角、gy は脚が刺さる岩の高さ */
  interface Lad { p0: V3; p1: V3; rid: string; rails: { sx: number; tp: V3; bend: V3; gy: number }[] }
  const ladders: Lad[] = [];
  // ハシゴとハシゴの間の狭い足場（2.5 m 未満）：ここでは向き直らず、壁を向いたまま次のハシゴへ移る
  const ledges: Seg[] = [];
  {
    let k = 0;
    for (const R of Y.routes) {
      const n = R.pts.length - 1;
      for (let i = 0; i < n; i++) {
        if (segs[k + i].f === 'ladder') continue;
        let j = i, len = 0;
        while (j < n && segs[k + j].f !== 'ladder') { len += Math.hypot(segs[k + j].b[0] - segs[k + j].a[0], segs[k + j].b[2] - segs[k + j].a[2]); j++; }
        if (i > 0 && j < n && len < 2.5) for (let m = i; m < j; m++) ledges.push(segs[k + m]);
        i = j - 1;
      }
      k += n;
    }
  }
  let seed = 0;
  const ladSegs = segs.filter((q) => q.f === 'ladder');
  // ほかのハシゴまでの距離（となりのハシゴの側へワイヤーを張ると、2 本のワイヤーが間で交差してしまう）
  const otherLadder = (pt: V3, a: V3, b: V3) => {
    let m = Infinity;
    for (const q of ladSegs) {
      if ((q.a === a && q.b === b) || (q.a === b && q.b === a)) continue;
      const e = sub(q.b, q.a), L2 = e[0] * e[0] + e[1] * e[1] + e[2] * e[2] || 1;
      const f = clamp(((pt[0] - q.a[0]) * e[0] + (pt[1] - q.a[1]) * e[1] + (pt[2] - q.a[2]) * e[2]) / L2, 0, 1);
      m = Math.min(m, len3(sub(add(q.a, e, f), pt)));
    }
    return m;
  };
  for (const s of segs) if (s.f === 'ladder') ladder(s.a, s.b, ++seed, s.rid);

  // 槍の穂先のハシゴ（写真から）：錆びて赤茶色になった鉄。縦材は正面 7 cm・奥行き 4 cm の溝形鋼、
  // 段は幅 5 cm あまりの角の鉄で、30 cm ごと。2.7 m ほどの長さの部材を継ぎ足してあり、継ぎ目は外側に添え板を当てて
  // 大きなボルト 4 本で留める。継ぎ目の高さから、斜めの支柱（山形鋼）が下向きに岩へ伸びて突っ張る。
  // 横の岩のアイボルトからワイヤーを張ってハシゴの揺れを止め、まわりの岩には古い金具が残る。
  function ladder(a: V3, b: V3, sd: number, rid: string) {
    const [p0, p1] = a[1] <= b[1] ? [a, b] : [b, a];
    const top = p1[1] > Y!.y - 1.5;
    const LD: Lad = { p0, p1, rid, rails: [] };
    ladders.push(LD);
    const d = sub(p1, p0), L = len3(d), u = norm(d);
    const h = norm([u[0], 0, u[2]]);
    const s: V3 = [h[2], 0, -h[0]];
    let n = cross(u, s);
    if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
    const into: V3 = [-n[0], -n[1], -n[2]];
    // 岩からの浮き：途中の岩までの距離のいちばん小さい所が 8 cm ほどになるよう、ハシゴの面を岩へ寄せる（寄せすぎない）
    let minD = Infinity;
    for (let f = 0.12; f <= 0.9; f += 0.04) for (const sx of [-1, 1]) minD = Math.min(minD, rockDist(add(add(p0, d, f), s, sx * LADDER_HW), into));
    const shift = clamp(minD - 0.08, -0.45, 0.22);
    const o = add([0, 0, 0], into, shift);
    const tone = hash2(sd, 3, 91);
    const col = mixC(LAD, LAD_D, 0.15 + 0.35 * tone);
    // 縦材：下は地面まで。上はそのまま伸びて直角に 2 回曲がり、手すりになって上の岩に刺さる（写真から：縦材と別の枠はない。
    // 2 本の縦材の間に横木もない）。山頂の出口は 1 m 立ち上がって山頂の側へ 0.8 m 水平に出てから山頂の岩へ下りる。
    // ほかのハシゴは 0.6 m 立ち上がって 0.45 m 出て、上の岩棚へ下りる。
    const ext = top ? 1.0 : 0.6;
    const runs = top ? [0.8, 0.68, 0.56, 0.45] : [0.45];
    for (const sx of [-1, 1]) {
      const b0 = add(add(p0, o), s, sx * LADDER_HW);
      const gy = surf(b0[0], b0[2]);
      const foot: V3 = [b0[0], Math.min(b0[1], gy) - 0.06, b0[2]];
      const tp = add(add(add(p1, o), s, sx * LADDER_HW), u, ext);
      g.bar(foot, add(tp, u, RAIL_D), RAIL_W, col, n, RAIL_D / RAIL_W);
      for (const H of runs) {
        const bend = add(tp, h, H);
        const by = surf(bend[0], bend[2]);
        const leg = bend[1] - by;
        if (leg < (top ? 0.3 : 0.05) || leg > 1.4) continue;
        // 1 回目の角から水平の手すり、2 回目の角から下へ脚。脚は岩に刺さり、根もとに鉄板と錆の染み
        g.bar(add(tp, h, -RAIL_D), add(bend, h, RAIL_D), RAIL_W, col, [0, 1, 0], RAIL_D / RAIL_W);
        g.bar([bend[0], bend[1] + RAIL_D, bend[2]], [bend[0], by - (top ? 0.12 : 0.04), bend[2]], RAIL_W, col, h, RAIL_D / RAIL_W);
        if (top) {
          const nn = normalAt(bend[0], bend[2]);
          g.box([bend[0], by + 0.004, bend[2]], h, nn, 0.11, 0.003, 0.09, C(146, 104, 72));
          g.box(add([bend[0], by + 0.006, bend[2]], h, 0.04), s, nn, 0.07, 0.003, 0.05, C(132, 88, 58));
          g.box([bend[0], by + 0.01, bend[2]], h, [0, 1, 0], 0.06, 0.006, 0.06, LAD_D);
        } else g.box([bend[0], by + 0.01, bend[2]], h, [0, 1, 0], 0.07, 0.012, 0.07, LAD_D);
        LD.rails.push({ sx, tp, bend, gy: by });
        break;
      }
      // 下の端の台座（岩に留めた鉄板）
      g.box([foot[0], gy + 0.01, foot[2]], h, [0, 1, 0], 0.08, 0.012, 0.07, LAD_D);
    }
    if (top) {
      // 出口の踏み板（2 本の縦材の間に渡した錆びた鉄板）
      const st = add(add(p1, o), h, 0.1);
      g.box([st[0], p1[1] - 0.02, st[2]], h, [0, 1, 0], 0.22, 0.008, LADDER_HW - RAIL_W * 0.6, mixC(col, LAD_L, 0.25));
    }
    // 段：30 cm ごと。踏まれる所はすれて明るい
    const inner = LADDER_HW - RAIL_W * 0.6;
    const nr = Math.floor((L + 0.05) / RUNG);
    for (let k = 1; k <= nr; k++) {
      const c = add(add(add(p0, o), u, k * RUNG), n, -0.003);
      const rc = mixC(col, LAD_L, 0.25 + 0.35 * hash2(sd, k, 92));
      g.box(c, s, n, inner, 0.018, 0.03, rc);
    }
    // 継ぎ目：外側の添え板と、大きなボルト 4 本（頭と座金が外へ出る）
    const SPL = 2.7;
    const joints: number[] = [];
    for (let m = SPL * (0.85 + 0.3 * hash2(sd, 4, 95)); m < L - 0.5; m += SPL) joints.push(m);
    const boltC = mixC(LAD_D, C(60, 44, 36), 0.5);
    for (const m of joints) for (const sx of [-1, 1]) {
      const rc = add(add(add(p0, o), u, m), s, sx * LADDER_HW);
      const side: V3 = [s[0] * sx, 0, s[2] * sx];
      const pl = add(rc, side, RAIL_W + 0.007);
      g.box(pl, u, n, 0.17, RAIL_D + 0.006, 0.007, LAD_D);
      for (const du of [-0.125, -0.07, 0.07, 0.125]) {
        const bp = add(pl, u, du);
        g.box(add(bp, side, 0.012), side, n, 0.006, 0.026, 0.026, boltC);
        g.box(add(bp, side, 0.028), side, n, 0.011, 0.016, 0.016, boltC);
      }
    }
    // 岩に留める金具：上と下は短い腕で岩へ。継ぎ目からは斜めの支柱を下向きに岩へ突っ張る
    const arm = (f: number) => {
      for (const sx of [-1, 1]) {
        const r = add(add(add(add(p0, o), d, f), s, sx * LADDER_HW), n, -RAIL_D);
        const k2 = rockDist(r, into, 0, 1.3);
        if (k2 < 1.3) {
          const end = add(r, into, k2 + 0.03);
          g.bar(r, end, 0.02, LAD_D, s, 0.4);
          g.box(end, into, u, 0.012, 0.07, 0.06, LAD_D);
          g.box(add(end, n, 0.016), into, u, 0.014, 0.02, 0.02, boltC);
        } else {
          // 岩が遠いときは、斜めの支え棒を下の地面へ
          const gy = surf(r[0] + into[0] * 0.4, r[2] + into[2] * 0.4);
          if (r[1] - gy < 1.6) g.bar(r, [r[0] + into[0] * 0.4, gy - 0.03, r[2] + into[2] * 0.4], 0.02, LAD_D, s, 0.4);
        }
      }
    };
    arm(0.06);
    arm(top ? 0.97 : 0.93);
    const strutF = joints.length ? joints.map((m) => m / L) : L > 2.5 ? [0.5] : [];
    for (const f of strutF) for (const sx of [-1, 1]) {
      const r = add(add(add(add(p0, o), d, f), s, sx * (LADDER_HW - 0.01)), n, -RAIL_D);
      let done = false;
      for (const th of [0.62, 0.45, 0.8, 0.25]) {
        const dir = norm(add(add([0, 0, 0], into, Math.cos(th)), u, -Math.sin(th)));
        const k2 = rockDist(r, dir, 0.05, 1.7);
        if (k2 >= 1.7) continue;
        const end = add(r, dir, k2 + 0.04);
        // 山形鋼（L 字の断面を 2 枚の板で）
        g.bar(r, end, 0.022, LAD_D, s, 0.25);
        g.bar(add(r, s, -sx * 0.018), add(end, s, -sx * 0.018), 0.022, mixC(LAD_D, col, 0.4), n, 0.25);
        g.box(end, dir, u, 0.012, 0.075, 0.06, LAD_D);
        g.box(add(end, dir, -0.016), dir, u, 0.01, 0.02, 0.02, boltC);
        done = true;
        break;
      }
      if (!done && L > 3) {
        const k2 = rockDist(r, into, 0, 1.3);
        if (k2 < 1.3) g.bar(r, add(r, into, k2 + 0.03), 0.02, LAD_D, s, 0.4);
      }
    }
    // ワイヤー：横の岩のアイボルトから、ハシゴの縦材へ斜めに張る（長いハシゴは 2 本）
    const wf = L > 6 ? [0.33, 0.72] : L > 3 ? [0.55] : [];
    wf.forEach((f, i) => {
      let sx = (sd + i) % 2 ? 1 : -1;
      const mid = add(add(p0, o), d, f);
      const crowd = (k: number) => otherLadder(add(mid, s, k * 1.2), a, b);
      if (crowd(sx) < 2.2 && crowd(-sx) > crowd(sx)) sx = -sx;
      const r = add(mid, s, sx * (LADDER_HW + RAIL_W));
      for (const [out, upk] of [[1.7, 0.7], [1.2, 0.4], [0.9, 0.1]]) {
        const side = add(add(r, s, sx * out), u, upk);
        const k2 = rockDist(side, into, -0.7, 1.4);
        if (k2 >= 1.4) continue;
        const anchor = add(side, into, k2 - 0.03);
        g.bar(r, anchor, 0.007, WIRE, [0, 1, 0]);
        // 縦材に巻いた留め金と、岩のアイボルト（台の板と輪）
        g.box(r, s, n, 0.03, RAIL_D + 0.01, 0.025, boltC);
        g.box(add(anchor, n, -0.01), n, u, 0.012, 0.05, 0.04, LAD_D);
        ring(add(anchor, n, 0.03), n, u, 0.03, LAD_D);
        break;
      }
    });
    // まわりの岩に残る古い金具（黒い L 字の金物）
    for (let k = 0; k < 2 + (L > 6 ? 1 : 0); k++) {
      const f = 0.2 + 0.6 * hash2(sd, k, 96), sx = hash2(sd, k, 97) < 0.5 ? -1 : 1;
      const q = add(add(add(p0, o), d, f), s, sx * (0.9 + 0.6 * hash2(sd, k, 98)));
      const k2 = rockDist(q, into, -0.6, 1.2);
      if (k2 >= 1.2) continue;
      const at = add(q, into, k2 - 0.01);
      g.box(at, u, n, 0.035, 0.012, 0.03, OLD);
      g.box(add(at, n, 0.035), n, u, 0.035, 0.012, 0.03, OLD);
    }
  }

  /** 輪（8 本の短い棒）：中心 c、面の向き e1・e2 */
  function ring(c: V3, e1: V3, e2: V3, r: number, col: THREE.Color, t = 0.007) {
    for (let j = 0; j < 8; j++) {
      const a0 = (j / 8) * Math.PI * 2, a1 = ((j + 1) / 8) * Math.PI * 2;
      const pa = add(add(c, e1, Math.cos(a0) * r), e2, Math.sin(a0) * r), pb = add(add(c, e1, Math.cos(a1) * r), e2, Math.sin(a1) * r);
      g.bar(pa, pb, t, col, cross(e1, e2));
    }
  }

  // ---- 山頂の出口（写真から）：ハシゴの 2 本の縦材がそのまま上へ伸び、直角に 2 回曲がって手すりになり、山頂の岩に刺さる。
  //      縦材と別の枠はなく、縦材の間に横木もない。出口の縦材の間に錆びた踏み板。
  //      内側の縦材の手前の角（2 回目の角）にステンレスの太い鎖を巻いて山頂の岩場のボルトへ張る。手すりの上には錆びた平らな板と小さなフック。
  //      外側の縦材の脚からは黒い鎖を山頂の岩場へ。外側の岩に大きな輪のボルト
  {
    const tops = ladders.filter((l) => l.p1[1] > Y.y - 1.5);
    /** 山頂の岩に打った鎖の留め具（短い棒と輪） */
    const anchor = (q: V3, side: V3): V3 => {
      const ay = surf(q[0], q[2]);
      const A: V3 = [q[0], ay + 0.06, q[2]];
      g.bar([q[0], ay - 0.05, q[2]], A, 0.012, LAD_D);
      ring(add(A, [0, 0.03, 0]), side, [0, 1, 0], 0.03, LAD_D);
      return A;
    };
    for (const l of tops) {
      const u = norm(sub(l.p1, l.p0));
      const h = norm([u[0], 0, u[2]]);
      const s: V3 = [h[2], 0, -h[0]];
      // 外側：もう 1 本のハシゴと反対の側
      const other = tops.find((m) => m !== l);
      const out = other && dot(sub(other.p1, l.p1), s) > 0 ? -1 : 1;
      const inner = l.rails.find((r) => r.sx === -out), outer = l.rails.find((r) => r.sx === out);
      if (inner) {
        const c = inner.bend;
        // 角に巻いた鎖（脚に 2 重に巻く）と、そこから山頂の岩場へ張った鎖
        ring([c[0], c[1] - 0.06, c[2]], h, s, RAIL_W + 0.018, STAIN, 0.009);
        ring(add([c[0], c[1] - 0.1, c[2]], h, 0.01), norm(add(h, [0, 0.35, 0])), s, RAIL_W + 0.022, STAIN, 0.009);
        const A = anchor(add(add(c, h, 1.15), s, -out * 0.15), h);
        ringChain(add([c[0], c[1] - 0.1, c[2]], h, RAIL_W + 0.03), A, 0.12, STAIN, 0.095, 0.056, 0.009);
        // 手すりの上の錆びた平らな板と小さなフック（縦材の上の角の近く）
        const pl = add(inner.tp, h, 0.2);
        g.box([pl[0], pl[1] + RAIL_D + 0.005, pl[2]], h, [0, 1, 0], 0.14, 0.005, RAIL_W + 0.012, mixC(LAD, LAD_L, 0.35));
        ring([pl[0] - h[0] * 0.12, pl[1] + RAIL_D + 0.03, pl[2] - h[2] * 0.12], h, [0, 1, 0], 0.02, LAD_D, 0.004);
      }
      if (outer) {
        // 脚の中ほどから黒い鎖を山頂の岩場へ（垂れて岩に載る）
        const c = outer.bend;
        const from: V3 = [c[0], outer.gy + (c[1] - outer.gy) * 0.45, c[2]];
        const A = anchor(add(add(c, h, 1.4), s, out * 0.35), h);
        ringChain(add(from, h, RAIL_D + 0.02), A, 0.3, C(48, 48, 50), 0.075, 0.044, 0.007);
      }
      // 外側の岩の大きな輪のボルト
      const rq = add(add(l.p1, h, 0.9), s, out * 0.85);
      const ry = surf(rq[0], rq[2]);
      g.bar([rq[0], ry - 0.05, rq[2]], [rq[0], ry + 0.04, rq[2]], 0.012, LAD_D);
      ring([rq[0], ry + 0.1, rq[2]], h, [0, 1, 0], 0.07, C(62, 58, 54), 0.01);
      // 下りのハシゴ：縁から下へも 1 本、ハシゴの外側の岩に沿って垂らす
      if (l.rid === 'down') links(add(add(l.p1, s, out * (LADDER_HW + 0.12)), u, 0.4), add(add(l.p1, s, out * (LADDER_HW + 0.4)), u, -1.8), 0.15, C(70, 70, 72));
    }
  }

  /** 輪を 1 つずつ作る鎖（山頂の出口の太い鎖）：輪の長さ len・幅 wd・太さ t。となりの輪は 90 度ひねってつなぐ */
  function ringChain(a: V3, b: V3, sag: number, color: THREE.Color, len: number, wd: number, t: number) {
    const pitch = len - 2 * t;
    const n = Math.max(2, Math.round(len3(sub(b, a)) / pitch));
    const pts: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const p: V3 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - sag * 4 * f * (1 - f), a[2] + (b[2] - a[2]) * f];
      p[1] = Math.max(p[1], surf(p[0], p[2]) + t + 0.012);
      pts.push(p);
    }
    const hl = len / 2 - t, hw = wd / 2 - t;
    for (let i = 0; i < n; i++) {
      const c: V3 = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2, (pts[i][2] + pts[i + 1][2]) / 2];
      const ax = norm(sub(pts[i + 1], pts[i]));
      let side = cross(ax, [0, 1, 0]);
      side = len3(side) < 1e-3 ? [1, 0, 0] : norm(side);
      const e = i % 2 ? side : norm(cross(side, ax));
      const nn = cross(ax, e);
      for (const k of [-1, 1]) {
        g.bar(add(add(c, ax, -hl), e, k * hw), add(add(c, ax, hl), e, k * hw), t, color, nn);
        g.bar(add(add(c, ax, k * hl), e, -hw - t), add(add(c, ax, k * hl), e, hw + t), t, color, nn);
      }
    }
  }

  // ---- 鎖：続く鎖の区間ごと。1.7 m ごとのアンカー（輪の付いたボルト）を岩壁の側、手の高さに
  function links(a: V3, b: V3, sag: number, color: THREE.Color, k = 1) {
    const L = len3(sub(b, a));
    const n = Math.max(2, Math.round(L / (0.075 * k)));
    let prev = a;
    for (let i = 1; i <= n; i++) {
      const f = i / n;
      const p: V3 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - sag * 4 * f * (1 - f), a[2] + (b[2] - a[2]) * f];
      // 岩の上に垂れた所は岩に載せる
      p[1] = Math.max(p[1], surf(p[0], p[2]) + 0.025);
      const dd = sub(p, prev);
      const up: V3 = i % 2 ? [0, 1, 0] : cross(norm(dd), [0, 1, 0]);
      g.box([(p[0] + prev[0]) / 2, (p[1] + prev[1]) / 2, (p[2] + prev[2]) / 2], dd, up, len3(dd) * 0.62, 0.02 * k, 0.008 * k, color);
      prev = p;
    }
  }
  for (const R of Y.routes) {
    let run: V3[] = [];
    const flush = () => { if (run.length >= 2) chainRun(run, R.id === 'up' ? 1 : 2); run = []; };
    for (let i = 1; i < R.pts.length; i++) {
      const p = R.pts[i - 1], q = R.pts[i];
      if (q.f === 'chain') {
        if (!run.length) run.push([p.x, p.y, p.z]);
        run.push([q.x, q.y, q.z]);
      } else flush();
    }
    flush();
  }

  function chainRun(pts: V3[], rid: number) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
    const total = cum[cum.length - 1];
    const at = (sArc: number): { x: number; z: number; dx: number; dz: number } => {
      let i = 1;
      while (i < pts.length - 1 && cum[i] < sArc) i++;
      const a = pts[i - 1], b = pts[i], l = cum[i] - cum[i - 1] || 1, f = clamp((sArc - cum[i - 1]) / l, 0, 1);
      return { x: a[0] + (b[0] - a[0]) * f, z: a[2] + (b[2] - a[2]) * f, dx: (b[0] - a[0]) / l, dz: (b[2] - a[2]) / l };
    };
    const nA = Math.max(2, Math.round(total / 1.7) + 1);
    let side = 0;
    let prev: V3 | null = null;
    for (let k = 0; k < nA; k++) {
      const q = at((total * k) / (nA - 1));
      const lx = q.dz, lz = -q.dx;
      const ry = surf(q.x, q.z);
      // 岩壁の側：横へ 0.6〜1.8 m のうち、道より手の高さ（0.95 m）まで上がる所が近い側。ころころ変えない
      const wallAt = (sd: number) => {
        for (let d = 0.6; d <= 1.8; d += 0.1) if (surf(q.x + lx * sd * d, q.z + lz * sd * d) >= ry + 0.95) return d;
        return Infinity;
      };
      const dl = wallAt(1), dr = wallAt(-1);
      const hl = surf(q.x + lx * 1.2, q.z + lz * 1.2) - ry, hr = surf(q.x - lx * 1.2, q.z - lz * 1.2) - ry;
      const want = dl < Infinity || dr < Infinity ? (dl <= dr ? 1 : -1) : hl >= hr ? 1 : -1;
      if (!side || (want !== side && (Math.abs(dl - dr) > 0.4 || Math.abs(hl - hr) > 0.35))) side = want;
      const dw = side > 0 ? dl : dr;
      // 壁があれば壁の面に、手の高さでボルトを打つ。なければ道のわき 0.5 m の岩に杭
      const off = dw < Infinity ? dw - 0.06 : 0.5;
      const ax = q.x + lx * side * off, az = q.z + lz * side * off;
      const gy = surf(ax, az);
      const y = dw < Infinity ? ry + 0.95 : clamp(gy + 0.05, ry + 0.3, ry + 1.05);
      const A: V3 = [ax, y, az];
      if (dw === Infinity && gy + 0.05 < ry + 0.3) {
        // 壁がないところ：岩に打った鉄の杭に留める
        g.bar([ax, gy - 0.05, az], [ax, y + 0.04, az], 0.016, mixC(GALV, RUST, 0.5));
      } else {
        // 岩に打ったボルト：岩から出た軸と輪
        const into: V3 = norm([lx * side, 0, lz * side]);
        g.bar(add(A, into, 0.09), A, 0.011, RUST_D, [0, 1, 0]);
      }
      // 輪（4 本の短い棒）
      const r = 0.032;
      const e1: V3 = norm([lx * side, 0, lz * side]), e2: V3 = [0, 1, 0];
      for (let j = 0; j < 4; j++) {
        const a0 = (j / 4) * Math.PI * 2, a1 = ((j + 1) / 4) * Math.PI * 2;
        const pa = add(add(A, e1, Math.cos(a0) * r - r), e2, Math.sin(a0) * r), pb = add(add(A, e1, Math.cos(a1) * r - r), e2, Math.sin(a1) * r);
        g.bar(pa, pb, 0.006, RUST_D, [q.dx, 0, q.dz]);
      }
      // 輪を 1 つずつ（長さ 8.5 cm・幅 5.2 cm・太さ 17 mm）。区間ごとに錆の濃さを少し変える
      if (prev) ringChain(prev, A, 0.1 + 0.06 * hash2(k, rid, 94), mixC(CHAIN_R, CHAIN_RD, 0.2 + 0.55 * hash2(k, rid, 93)), 0.085, 0.052, 0.0085);
      prev = A;
    }
  }

  // ---- 足場のピン（コの字の鉄）：'pins' の区間に 6 本、左右に互い違い
  for (const s of segs) {
    if (s.f !== 'pins') continue;
    const dx = s.b[0] - s.a[0], dz = s.b[2] - s.a[2], l = Math.hypot(dx, dz) || 1;
    const lx = dz / l, lz = -dx / l;
    for (let k = 0; k < 6; k++) {
      const f = (k + 0.5) / 6, off = (k % 2 ? 0.2 : -0.2);
      const x = s.a[0] + dx * f + lx * off, z = s.a[2] + dz * f + lz * off;
      const y = surf(x, z);
      const N = normalAt(x, z);
      const lat: V3 = norm(cross(N, [dx / l, 0, dz / l]));
      const c: V3 = [x, y, z];
      const legs: V3[] = [];
      for (const sx of [-1, 1]) {
        const base = add(add(c, lat, sx * 0.09), N, -0.04);
        const tip = add(base, N, 0.17);
        g.bar(base, tip, 0.011, mixC(RUST, GALV, 0.25), lat);
        legs.push(tip);
      }
      g.bar(legs[0], legs[1], 0.012, mixC(RUST, C(180, 176, 170), 0.35), N);
    }
  }

  // ---- ペンキの印（白）。岩の面に沿って細い帯を並べる
  type Shape = 'o' | 'up' | 'x';
  function paint(x: number, z: number, dx: number, dz: number, shape: Shape, size = 1) {
    const N = normalAt(x, z, 0.2);
    let a: V3 = [dx, 0, dz];
    a = norm(sub(a, [N[0] * dot(a, N), N[1] * dot(a, N), N[2] * dot(a, N)]));
    const b = norm(cross(N, a));
    const P2 = (u: number, v: number): V3 => [x + (a[0] * u + b[0] * v) * size, 0, z + (a[2] * u + b[2] * v) * size];
    const stroke = (u0: number, v0: number, u1: number, v1: number) => {
      const n = Math.max(1, Math.ceil((Math.hypot(u1 - u0, v1 - v0) * size) / 0.07));
      for (let i = 0; i < n; i++) {
        const p = P2(u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * i) / n), q = P2(u0 + ((u1 - u0) * (i + 1)) / n, v0 + ((v1 - v0) * (i + 1)) / n);
        p[1] = surf(p[0], p[2]) + 0.016; q[1] = surf(q[0], q[2]) + 0.016;
        const dd = sub(q, p);
        g.box([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], dd, N, len3(dd) / 2 + 0.012, 0.004, 0.022 * size, PAINT, 1.15);
      }
    };
    if (shape === 'o') {
      const n = 14, r = 0.15;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        stroke(Math.cos(a0) * r, Math.sin(a0) * r, Math.cos(a1) * r, Math.sin(a1) * r);
      }
    } else if (shape === 'up') {
      stroke(-0.2, 0, 0.2, 0);
      stroke(0.2, 0, 0.07, 0.11);
      stroke(0.2, 0, 0.07, -0.11);
    } else {
      stroke(-0.14, -0.14, 0.14, 0.14);
      stroke(-0.14, 0.14, 0.14, -0.14);
    }
  }
  for (const R of Y.routes) {
    // 道に沿って印を描く（ハシゴの上は除く）。鎖のない岩場は 4.5 m ごと、鎖や鉄杭のある所は 9 m ごと。岩壁の側に少し寄せる。
    // 急な所は 1 つおきに進む向きの矢印（登りは ↑、下りは下り用の矢印）、ほかは ○
    const P = R.pts;
    let acc = 2.5, n = 0;
    for (let i = 1; i < P.length; i++) {
      const p = P[i - 1], q = P[i];
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      if (q.f === 'ladder' || l < 1e-3) { acc = Math.min(acc, 1.5); continue; }
      const gap = q.f === 'chain' || q.f === 'pins' ? 9 : 4.5;
      let s = 0;
      while (acc <= l - s) {
        s += acc;
        acc = gap;
        const f = s / l, x = p.x + (q.x - p.x) * f, z = p.z + (q.z - p.z) * f;
        const lx = (q.z - p.z) / l, lz = -(q.x - p.x) / l;
        const ry = surf(x, z);
        const sd = surf(x + lx * 0.6, z + lz * 0.6) - ry > surf(x - lx * 0.6, z - lz * 0.6) - ry ? 1 : -1;
        const steep = Math.abs(q.y - p.y) / l > 0.45;
        paint(x + lx * sd * 0.32, z + lz * sd * 0.32, (q.x - p.x) / l, (q.z - p.z) / l, steep && n++ % 2 === 0 ? 'up' : 'o');
      }
      acc -= l - s;
    }
  }
  {
    // 取り付き：登りの道に大きな ↑、下りの道（下の端）に ×（ここから登らない）
    const up = Y.routes.find((r) => r.id === 'up')!.pts, dn = Y.routes.find((r) => r.id === 'down')!.pts;
    const along = (P: { x: number; z: number }[], i: number, f: number) => ({ x: P[i].x + (P[i + 1].x - P[i].x) * f, z: P[i].z + (P[i + 1].z - P[i].z) * f, dx: P[i + 1].x - P[i].x, dz: P[i + 1].z - P[i].z });
    const a = along(up, 0, 0.55);
    paint(a.x, a.z, a.dx, a.dz, 'up', 2.2);
    const m = dn.length;
    const b = along(dn, m - 3, 0.5);
    paint(b.x, b.z, -b.dx, -b.dz, 'x', 2.2);
    // 山頂：登りのハシゴの出口に ×（ここから下りない）
    const li = up.findIndex((p, i) => i > 0 && p.f === 'ladder' && p.y > Y.y - 1);
    if (li > 0 && li + 1 < up.length) {
      const c = along(up, li, 0.6);
      paint(c.x, c.z, c.dx, c.dz, 'x', 1.1);
    }
  }

  // ---- 足の高さ・設備
  const hdist = (x: number, z: number, a: V3, b: V3): [number, number] => {
    const ex = b[0] - a[0], ez = b[2] - a[2], l2 = ex * ex + ez * ez;
    const u = l2 > 1e-9 ? ((x - a[0]) * ex + (z - a[2]) * ez) / l2 : 0;
    const uc = clamp(u, 0, 1);
    return [Math.hypot(a[0] + ex * uc - x, a[2] + ez * uc - z), u];
  };
  const x0 = Math.min(...segs.map((s) => Math.min(s.a[0], s.b[0]))) - 2, x1 = Math.max(...segs.map((s) => Math.max(s.a[0], s.b[0]))) + 2;
  const z0 = Math.min(...segs.map((s) => Math.min(s.a[2], s.b[2]))) - 2, z1 = Math.max(...segs.map((s) => Math.max(s.a[2], s.b[2]))) + 2;
  const inBox = (x: number, z: number) => x > x0 && x < x1 && z > z0 && z < z1;
  // 上や下の段のハシゴ・鎖（真上から見ると近い）を拾わない：足もとの地面がその高さの範囲にあるときだけ
  const level = (x: number, z: number, ya: number, yb: number) => {
    const y = surf(x, z);
    return y > Math.min(ya, yb) - 1.8 && y < Math.max(ya, yb) + 1.8;
  };
  return {
    groundY(x, z) {
      if (!inBox(x, z)) return null;
      let best = 0.55, y: number | null = null;
      for (const l of ladders) {
        const [d, u] = hdist(x, z, l.p0, l.p1);
        if (d < best && u > -0.05 && u < 1.05 && level(x, z, l.p0[1], l.p1[1])) { best = d; y = l.p0[1] + (l.p1[1] - l.p0[1]) * clamp(u, 0, 1); }
      }
      return y;
    },
    featAt(x, z) {
      if (!inBox(x, z)) return null;
      for (const l of ladders) {
        const [d, u] = hdist(x, z, l.p0, l.p1);
        if (d < 0.6 && u > -0.02 && u < 1.02 && level(x, z, l.p0[1], l.p1[1])) return 'ladder';
      }
      for (const s of ledges) if (hdist(x, z, s.a, s.b)[0] < 0.6 && level(x, z, s.a[1], s.b[1])) return 'ledge';
      let rock = false;
      for (const s of segs) {
        if ((s.f !== 'chain' && s.f !== 'pins' && s.f !== 'rock') || hdist(x, z, s.a, s.b)[0] >= 1) continue;
        const [, u] = hdist(x, z, s.a, s.b), y = s.a[1] + (s.b[1] - s.a[1]) * clamp(u, 0, 1);
        if (Math.abs(surf(x, z) - y) >= 2) continue;
        if (s.f !== 'rock') return 'chain';
        rock = true;
      }
      return rock ? 'rock' : null;
    },
  };
}
