// 実物の外形から置いた小屋の棟（sim/hutsites.ts の表、sim/hutplace.ts の床と下の階）。
// 入口の階を高い側の地面に合わせ、低い側には下の階の壁を見せて、残りを石垣で受ける
import * as THREE from 'three';
import { openAt } from '../sim/hutopen.ts';
import { heightAt, snowAt, trailDistAt, type HutBox, type Terrain } from '../sim/terrain.ts';
import type { BlockInfo, Deck } from '../sim/hutplace.ts';
import { hash2 } from '../sim/trees.ts';
import { outAt } from '../sim/hutopen.ts';
import { Parts, stairPlan, type HutBuild } from './huts.ts';
import { C, P0 } from './hutcolor.ts';
import { sansoGeometry } from './yarisanso.ts';
import { routeBlock } from './routehuts.ts';
import { fujiBlock } from './fujihuts.ts';
import { takaoBlock } from './takaohuts.ts';
import { yardGeometry } from './hutyard.ts';
import { goodsGeometry } from './hutgoods.ts';

const GLASS = C(46, 56, 66), DOOR = C(84, 58, 40), STONE = C(126, 122, 114), PLANK = C(132, 112, 92), TABLE = C(176, 118, 66), FRAME = C(128, 52, 40), BLACK = C(34, 34, 38);
const tmp = new THREE.Color();
const masonry = (_x: number, _y: number, _z: number, tri: number) => tmp.copy(STONE).multiplyScalar(0.78 + 0.4 * hash2(tri >> 1, 7, 41));
const FLOOR = 2.7;

interface Rect { u0: number; u1: number; v0: number; v1: number }
type P3 = [number, number, number];

export function blockGeometry(hb: HutBox, info: BlockInfo, t: Terrain): HutBuild {
  const { site, def, front, lower } = info;
  if (site.style === 'sanso') return sansoGeometry(hb, info, t);
  if (site.style === 'route') return routeBlock(hb, info, t);
  if (site.style === 'fuji') return fujiBlock(hb, info, t);
  if (site.style === 'takao') return takaoBlock(hb, info, t);
  const P = new Parts();
  const winter = t.season.id === 'winter';
  const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot);
  const world = (u: number, v: number): [number, number] => [hb.x + u * cs + v * sn, hb.z - u * sn + v * cs];
  const g = (u: number, v: number) => heightAt(t, ...world(u, v));
  const td = (u: number, v: number) => trailDistAt(t, ...world(u, v));
  const wall = P0(def.wall ?? site.wall), trim = P0(site.trim), roofC = winter ? C(232, 236, 244) : P0(def.roof ?? site.roof);
  const F = hb.floor, hw = hb.hw, hd = hb.hd, full: Rect = { u0: -hw, u1: hw, v0: -hd, v1: hd };
  const groundMin = (r: Rect, m: number) => {
    let lo = Infinity;
    const nu = Math.max(2, Math.ceil((r.u1 - r.u0) / 1.5)), nv = Math.max(2, Math.ceil((r.v1 - r.v0) / 1.5));
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) lo = Math.min(lo, g(r.u0 - m + ((r.u1 - r.u0 + 2 * m) * i) / nu, r.v0 - m + ((r.v1 - r.v0 + 2 * m) * j) / nv));
    return lo;
  };
  const stone = (r: Rect, top: number, bot: number, m = 0.18) => {
    if (top - bot < 0.05) return;
    const w = r.u1 - r.u0 + 2 * m, l = r.v1 - r.v0 + 2 * m, h = top - bot, k = (x: number, s: number) => Math.min(48, Math.max(1, Math.round(x / s)));
    P.box(w, h, l, (r.u0 + r.u1) / 2, (top + bot) / 2, (r.v0 + r.v1) / 2, masonry, 0, 0, [k(w, 0.6), k(h, 0.42), k(l, 0.6)]);
  };
  const band = site.kind === 'log' ? 0.24 : site.kind === 'board' ? 0.2 : 0.9;
  const dark = wall.clone().multiplyScalar(site.kind === 'metal' ? 0.95 : 0.76);
  const walls = (r: Rect, y0: number, h: number) => {
    const w = r.u1 - r.u0, l = r.v1 - r.v0, cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2;
    P.box(w, h, l, cu, y0 + h / 2, cv, (_x, y) => (Math.floor((y - y0) / band) % 2 ? dark : wall), 0, 0, [1, Math.max(1, Math.round((h / band) * 1.0)), 1]);
    for (const u of [r.u0, r.u1]) for (const v of [r.v0, r.v1]) P.box(0.16, h, 0.16, u, y0 + h / 2, v, trim);
  };
  /** 壁の面に付ける板：n は面の向き、a は面に沿った位置 */
  const onWall = (r: Rect, n: [number, number], a: number, y: number, w: number, h: number, out: number, c: THREE.Color, glow = 0) => {
    const u = n[0] ? (n[0] > 0 ? r.u1 : r.u0) + n[0] * out : (r.u0 + r.u1) / 2 + a, v = n[1] ? (n[1] > 0 ? r.v1 : r.v0) + n[1] * out : (r.v0 + r.v1) / 2 + a;
    P.box(n[0] ? 0.08 : w, h, n[0] ? w : 0.08, u, y, v, c, glow);
    return [u, v] as const;
  };
  const windows = (r: Rect, y0: number, nF: number, door: boolean) => {
    for (const n of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) {
      const len = n[0] ? r.v1 - r.v0 : r.u1 - r.u0, cnt = Math.max(1, Math.floor((len - 1.2) / 2.6));
      for (let f = 0; f < nF; f++) for (let k = 0; k < cnt; k++) {
        const a = (k - (cnt - 1) / 2) * 2.6;
        if (door && f === 0 && n[0] === front[0] && n[1] === front[1] && Math.abs(a) < 1.7) continue;
        const y = y0 + 1.5 + f * FLOOR, ou = n[0] ? (n[0] > 0 ? r.u1 : r.u0) + n[0] * 0.5 : (r.u0 + r.u1) / 2 + a, ov = n[1] ? (n[1] > 0 ? r.v1 : r.v0) + n[1] * 0.5 : (r.v0 + r.v1) / 2 + a;
        if (g(ou, ov) > y - 0.6) continue;
        onWall(r, n, a, y, 1.5, 1.15, 0.03, trim);
        onWall(r, n, a, y, 1.3, 0.95, 0.06, GLASS, 1);
        onWall(r, n, a, y, 0.06, 0.95, 0.09, trim);
      }
    }
  };

  // ---- 石垣と下の階。上から順に、下の階の外側（山側）は石垣、下の階は壁と窓
  let R = full, y = F;
  for (const low of lower) {
    const rest: Rect = low.u1 - low.u0 < R.u1 - R.u0 - 0.01
      ? { ...R, ...(low.u0 > R.u0 + 0.01 ? { u1: low.u0 } : { u0: low.u1 }) }
      : { ...R, ...(low.v0 > R.v0 + 0.01 ? { v1: low.v0 } : { v0: low.v1 }) };
    if ((rest.u1 - rest.u0) * (rest.v1 - rest.v0) > 0.1 && (rest.u1 - rest.u0 < R.u1 - R.u0 - 0.01 || rest.v1 - rest.v0 < R.v1 - R.v0 - 0.01)) stone(rest, y, groundMin(rest, 0.3) - 0.8, 0.02);
    walls(low, low.y, y - low.y);
    windows(low, low.y, 1, !!def.dig);
    R = low; y = low.y;
  }
  stone(R, y, Math.min(groundMin(R, 0.3), y) - 0.8);

  // ---- 壁・窓・扉
  /** 正面の壁の端まで下の階があり、山側を掘り込んだ棟は、扉もその階（テラスの高さ）に付ける */
  const l0 = def.dig ? lower.filter((l) => (front[0] > 0 ? l.u1 >= hw - 0.01 : front[0] < 0 ? l.u0 <= -hw + 0.01 : front[1] > 0 ? l.v1 >= hd - 0.01 : l.v0 <= -hd + 0.01)).at(-1) : undefined;
  const DF = l0?.y ?? F;
  const h = def.small ? 2.3 : def.fl * FLOOR + 0.3;
  walls(full, F, h);
  const door = (!!def.main && !site.blocks.some((b) => b.board)) || (!def.main && def.front !== undefined) || !!def.small;
  if (!def.small) windows(full, F, def.fl, door);
  const half = front[0] ? hw : hd, sg = front[0] || front[1];
  let board: HutBuild['board'];
  if (door) {
    onWall(full, front, 0, DF + 1.05, def.small ? 0.9 : 1.7, 2.1, 0.05, DOOR);
    if (!def.small) {
      onWall(full, front, 0, DF + 1.3, 1.3, 0.9, 0.1, GLASS, 1);
      // ひさし
      const u = front[0] * (hw + 0.6), v = front[1] * (hd + 0.6);
      P.box(front[0] ? 1.3 : 3.2, 0.1, front[0] ? 3.2 : 1.3, u, DF + 2.32, v, roofC);
    }
    // 石段（扉から地面まで）。front を x の向きに読み替えて計算する
    const at = (a: number, b: number): [number, number] => (front[0] ? [a, b] : [b, a]);
    for (const st of stairPlan(sg, half * 2, 0, 0, DF, (a, b) => g(...at(a, b)), (a, b) => td(...at(a, b)))) {
      const [u, v] = at(st.x, st.z), [su, sv] = at(st.sx, st.sz);
      P.box(su, st.top - st.bot, sv, u, (st.top + st.bot) / 2, v, masonry);
    }
  }
  if (def.board ?? (def.main && !site.blocks.some((b) => b.board))) {
    const w = 3, bh = 0.56, by = DF + 2.72;
    onWall(full, front, 0, by, w + 0.12, bh + 0.1, 0.1, C(40, 30, 24));
    board = { x: front[0] * (hw + 0.17), y: by, z: front[1] * (hd + 0.17), ry: front[0] ? (sg > 0 ? Math.PI / 2 : -Math.PI / 2) : sg > 0 ? 0 : Math.PI, w, h: bh };
  }

  // ---- 屋根
  const top = F + h, OV = def.small ? 0.3 : 0.6;
  const rib = (_x: number, _y: number, _z: number, tri: number) => tmp.copy(roofC).multiplyScalar(0.92 + 0.12 * ((tri >> 1) % 2));
  const tri = (a: P3, b: P3, c: P3, col: THREE.Color) => {
    for (const q of [[a, b, c], [b, a, c]]) { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(q.flat(), 3)); G.computeVertexNormals(); P.add(G, col); }
  };
  /** 屋根の面の高さ（重石・太陽光パネル用） */
  let roofY: (u: number, v: number) => number = () => top + 0.16;
  const pitch = def.pitch ?? 0.4;
  const segs = (l: number) => Math.min(80, Math.max(1, Math.round(l / 0.5)));
  if (def.flat) {
    P.box(hw * 2 + 0.6, 0.3, hd * 2 + 0.6, 0, top + 0.15, 0, roofC);
  } else if (def.shed !== undefined) {
    // 片流れ：def.shed の方位が低い軒。短い辺の向きに傾ける
    const a = (def.shed * Math.PI) / 180, s = Math.sin(a) * cs + Math.cos(a) * sn >= 0 ? 1 : -1, ang = Math.atan(pitch);
    const len = (hw * 2 + OV * 2) / Math.cos(ang), rise = hw * 2 * pitch;
    P.box(len, 0.16, hd * 2 + OV * 2, 0, top + rise / 2 + 0.08, 0, rib, 0, 0, [1, 1, segs(hd * 2)], -s * ang);
    for (const v of [-hd, hd]) tri([s * hw, top, v], [-s * hw, top, v], [-s * hw, top + rise, v], wall);
    P.box(0.12, rise, hd * 2, -s * (hw - 0.06), top + rise / 2, 0, dark);
    roofY = (u) => top + rise / 2 - s * u * pitch + 0.18;
  } else {
    const along = def.ridge !== 'W', span = along ? hw : hd, len = along ? hd : hw, rise = span * pitch, ang = Math.atan(pitch), sl = (span + OV) / Math.cos(ang);
    const cy = top + rise - (pitch * (span + OV)) / 2 + 0.06;
    for (const s of [-1, 1]) {
      const c = (s * (span + OV)) / 2;
      if (along) P.box(sl, 0.16, len * 2 + OV * 2, c, cy, 0, rib, 0, 0, [1, 1, segs(len * 2)], -s * ang);
      else P.box(len * 2 + OV * 2, 0.16, sl, 0, cy, c, rib, 0, 0, [segs(len * 2), 1, 1], 0, s * ang);
      const e = s * len, G = site.trim === undefined || !def.main || site.kind !== 'log' || pitch < 0.6 ? wall : trim;
      if (along) tri([-span, top, e], [span, top, e], [0, top + rise, e], G); else tri([e, top, -span], [e, top, span], [e, top + rise, 0], G);
      if (G === trim) {
        // 燕山荘の妻：白い壁に黒い梁と、屋根裏の窓
        for (const k of [-0.6, -0.3, 0, 0.3, 0.6]) { const hh = rise * (1 - Math.abs(k)) * 0.94; P.box(along ? 0.16 : 0.08, hh, along ? 0.08 : 0.16, along ? k * span : e + s * 0.05, top + hh / 2, along ? e + s * 0.05 : k * span, wall); }
        P.box(along ? span * 2 : 0.1, 0.18, along ? 0.1 : span * 2, along ? 0 : e + s * 0.05, top + 0.06, along ? e + s * 0.05 : 0, wall);
        P.box(along ? 1.7 : 0.1, 1.1, along ? 0.1 : 1.7, along ? 0 : e + s * 0.09, top + rise * 0.4, along ? e + s * 0.09 : 0, GLASS, 1);
      }
    }
    P.box(along ? 0.3 : len * 2 + OV * 2, 0.12, along ? len * 2 + OV * 2 : 0.3, 0, top + rise + 0.14, 0, roofC.clone().multiplyScalar(0.8));
    roofY = (u, v) => top + rise - Math.abs(along ? u : v) * pitch + 0.18;
  }
  // 屋根の重石
  if (site.weights && !def.small && !winter) {
    for (let v = -hd + 0.8; v < hd; v += 1.7) for (const u of [-hw * 0.7, -hw * 0.1, hw * 0.55]) {
      const r = 0.14 + 0.1 * hash2(Math.round(v * 10), Math.round(u * 10), 9), G = new THREE.DodecahedronGeometry(r, 0);
      G.scale(1.3, 0.8, 1); G.translate(u + 0.3 * hash2(Math.round(v * 9), 3, 4), roofY(u, v) + r * 0.45, v);
      P.add(G, STONE);
    }
  }
  const idx = site.blocks.indexOf(def);
  if (site.solar?.includes(idx) && !winter && !def.flat) {
    const ang = Math.atan(pitch), sun = Math.sign(sn) || 1; // 南（または東）を向く側の屋根
    for (let i = 0; i < 5; i++) for (const q of [0.35, 0.65]) P.box(1.0, 0.05, 1.5, sun * hw * q, roofY(hw * q, 0) + 0.06, (i - 2) * 1.6, C(30, 42, 72), 0, 0, [1, 1, 1], -sun * ang);
  }
  // 貯水タンク（石垣の上に並ぶ黒い樽）：正面と同じ側の壁ぎわ
  if (site.tanks === idx) {
    const s = Math.abs(front[0]) || 1;
    for (let v = -hd + 0.7; v < hd - 0.5; v += 1.35) { const u = s * (hw + 0.62), yb = Math.max(F - 0.1, g(u, v)); stone({ u0: hw, u1: hw + 1.2, v0: v - 0.68, v1: v + 0.68 }, yb, g(u + 0.6, v) - 0.8, 0); P.add(new THREE.CylinderGeometry(0.5, 0.46, 1.1, 12).translate(u, yb + 0.55, v), BLACK); }
  }
  for (const d of info.decks) deckGeometry(P, hb, d, t);
  if (def.main) goodsGeometry(P, hb, t);
  const yard = info.yard ? yardGeometry(P, hb, info.yard, t) : undefined;
  return { geo: P.merge(), board, ...yard };
}

/** 石畳：大きさも形もふぞろいな自然の平石を、すき間をあけて敷く */
function flagstones(P: Parts, d: Deck, col: THREE.Color, at: (u: number, v: number) => [number, number] | null) {
  const S = 0.92, nu = Math.max(2, Math.round((d.hw * 2) / S)), nv = Math.max(2, Math.round((d.hd * 2) / S)), su = (d.hw * 2) / nu, sv = (d.hd * 2) / nv, sx = Math.round(d.x), sz = Math.round(d.z);
  // 目の角を、となりの石と同じだけずらす
  const knot = (i: number, j: number): [number, number] => [-d.hw + i * su + (i % nu ? 0.62 : 0.24) * su * (hash2(i + sx, j + sz, 71) - 0.5), -d.hd + j * sv + (j % nv ? 0.62 : 0.24) * sv * (hash2(i + sx, j + sz, 72) - 0.5)];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const Q = [knot(i, j), knot(i + 1, j), knot(i + 1, j + 1), knot(i, j + 1)], cu = (Q[0][0] + Q[1][0] + Q[2][0] + Q[3][0]) / 4, cv = (Q[0][1] + Q[1][1] + Q[2][1] + Q[3][1]) / 4;
    if (!at(cu, cv)) continue;
    const k = hash2(i + sx, j + sz, 73), top = d.y + 0.03 + 0.045 * k, ring: [number, number, number][] = [];
    // 8 角形に近い、角の丸い石
    for (let q = 0; q < 4; q++) for (const f of [0.2, 0.8]) {
      const a = Q[q], b = Q[(q + 1) % 4], u = a[0] + (b[0] - a[0]) * f, v = a[1] + (b[1] - a[1]) * f, L = Math.hypot(u - cu, v - cv) || 1, m = Math.max(0, 1 - 0.045 / L), p = at(cu + (u - cu) * m, cv + (v - cv) * m) ?? at(cu, cv)!;
      ring.push([p[0], top + 0.03 * (hash2(q + i * 5, j * 3 + sx, 74) - 0.5), p[1]]);
    }
    const c = at(cu, cv)!, pos: number[] = [];
    for (let q = 0; q < 8; q++) { const a = ring[q], b = ring[(q + 1) % 8]; pos.push(c[0], top + 0.01, c[1], ...b, ...a, ...a, ...b, b[0], top - 0.26, b[2], ...a, b[0], top - 0.26, b[2], a[0], top - 0.26, a[2]); }
    // 上の面が上を向く側に、面の回り方をそろえる
    const up = (ring[1][0] - c[0]) * (ring[0][2] - c[1]) - (ring[1][2] - c[1]) * (ring[0][0] - c[0]);
    if (up > 0) for (let q = 0; q < pos.length; q += 9) for (let e = 0; e < 3; e++) { const s = pos[q + 3 + e]; pos[q + 3 + e] = pos[q + 6 + e]; pos[q + 6 + e] = s; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    P.add(g, col.clone().multiplyScalar(0.72 + 0.4 * hash2(i * 3 + sx, j * 7 + sz, 75)));
  }
}

/** テラス（板張り・石畳）：地面はテラスの高さにならしてある。低い側は石垣と柱、落差のあるふちに手すり */
export function deckGeometry(P: Parts, hb: HutBox, d: Deck, t: Terrain) {
  if (d.def.kind === 'gravel' && d.def.bare) return; // ならしただけの地面
  const c0 = Math.cos(hb.rot), s0 = Math.sin(hb.rot), rel = d.rot - hb.rot, cs = Math.cos(d.rot), sn = Math.sin(d.rot);
  const world = (u: number, v: number): [number, number] => [d.x + u * cs + v * sn, d.z - u * sn + v * cs];
  const loc = (u: number, v: number): [number, number] => { const [x, z] = world(u, v); const dx = x - hb.x, dz = z - hb.z; return [dx * c0 - dz * s0, dx * s0 + dz * c0]; };
  const g = (u: number, v: number) => heightAt(t, ...world(u, v));
  const box = (w: number, h: number, l: number, u: number, y: number, v: number, c: THREE.Color | ((x: number, y: number, z: number, tri: number) => THREE.Color), seg?: [number, number, number]) => { const [x, z] = loc(u, v); P.box(w, h, l, x, y, z, c, 0, rel, seg); };
  /** 石垣の目：横 0.6 m・縦 0.42 m ごと */
  const cut = (m: number, k: number) => Math.max(1, Math.min(14, Math.round(m / k)));
  const inHut = (u: number, v: number, m: number) => {
    const [x, z] = world(u, v);
    return t.huts.some((o) => { const dx = x - o.x, dz = z - o.z, a = Math.cos(o.rot), b = Math.sin(o.rot); return Math.abs(dx * a - dz * b) < o.hw + m && Math.abs(dx * b + dz * a) < o.hd + m; });
  };
  const td = (u: number, v: number) => trailDistAt(t, ...world(u, v));
  const T = 1.2, nu = Math.max(1, Math.round((d.hw * 2) / T)), nv = Math.max(1, Math.round((d.hd * 2) / T)), tu = (d.hw * 2) / nu, tv = (d.hd * 2) / nv;
  const FLAG = C(160, 154, 144), YARD = t.season.id === 'winter' ? C(226, 231, 240) : C(172, 168, 160);
  /** 冬の深い雪の下：石畳は見えない。板のすき間も雪で埋まる。春も、まだ開いていない小屋のデッキは掘り出していない */
  const deep = snowAt(t, d.x, d.z) > 0.3 && (t.season.id === 'winter' || (t.season.id === 'spring' && !openAt(t, hb.name ?? '')));
  if (d.def.kind === 'stone' && !deep) flagstones(P, d, FLAG, (u, v) => { if (inHut(u, v, -0.3)) return null; const [x, z] = loc(u, v); return [x, z]; });
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u = -d.hw + (i + 0.5) * tu, v = -d.hd + (j + 0.5) * tv;
    if (inHut(u, v, -0.3)) continue;
    const k = hash2(i + Math.round(d.x), j + Math.round(d.z), 51);
    if (d.def.kind === 'gravel' || d.def.kind === 'stone') { /* 地面のまま・上で敷いた */ }
    else if (d.def.kind === 'yard') box(tu, 0.14, tv, u, d.y - 0.03, v, YARD.clone().multiplyScalar(0.9 + 0.12 * hash2((i + Math.round(d.x)) >> 1, (j + Math.round(d.z)) >> 1, 53) + 0.05 * k));
    else for (let q = 0; q < 4; q++) box(tu - (deep ? -0.02 : 0.01), 0.12, tv / 4 - (deep ? -0.02 : 0.02), u, d.y - 0.01, v + ((q + 0.5) / 4 - 0.5) * tv, deep ? C(226, 231, 240) : PLANK.clone().multiplyScalar(0.84 + 0.26 * hash2(i, j * 4 + q, 52)));
    // ふちの下：石垣（ならした土の面を隠す）
    for (const [eu, ev, on] of [[1, 0, i === nu - 1], [-1, 0, i === 0], [0, 1, j === nv - 1], [0, -1, j === 0]] as [number, number, boolean][]) {
      if (!on) continue;
      const lo = g(u + eu * (tu / 2 + 1.4), v + ev * (tv / 2 + 1.4));
      if (d.y - lo > 0.35) box(eu ? 0.5 : tu + 0.1, d.y - 0.1 - lo + 0.6, eu ? tv + 0.1 : 0.5, u + eu * (tu / 2 + 0.1), (d.y - 0.1 + lo - 0.6) / 2, v + ev * (tv / 2 + 0.1) - (d.def.skirt ? ev * 0.24 : 0), deep && d.y - lo < 1.6 ? C(226, 231, 240) /* 低い縁は雪にうもれる */ : d.def.skirt ? PLANK.clone().multiplyScalar(0.55) : masonry, d.def.skirt ? undefined : [eu ? 1 : cut(tu, 0.6), cut(d.y - lo + 0.5, 0.42), eu ? cut(tv, 0.6) : 1]);
      // 手すり：1 m 以上の落差があり、登山道が通らず、建物に接していない所
      const u1 = u + eu * (tu / 2 + 0.05), v1 = v + ev * (tv / 2 + 0.05), out = g(u + eu * (tu / 2 + 4.2), v + ev * (tv / 2 + 4.2));
      if (d.def.rail === false || d.y - out < 1.2 || td(u1, v1) < 1.3 || inHut(u1, v1, 0.4)) continue;
      const W = eu ? 0.07 : tu, L = eu ? tv : 0.07;
      box(0.1, 1.05, 0.1, u1, d.y + 0.52, v1, FRAME);
      box(eu ? 0.16 : W, 0.06, eu ? L : 0.16, u1, d.y + 1.05, v1, FRAME);
      for (const h of [0.35, 0.7]) box(W, 0.1, L, u1, d.y + h, v1, FRAME);
    }
  }
  if (d.def.bare || !outAt(t, hb.name)) return; // 閉まっている小屋は、机と長いすを中へしまう
  // テーブルと長いす
  const [dv, du] = d.def.kind === 'stone' ? [5.4, 5] : d.def.kind === 'gravel' ? [1.85, 3.2] : [2.6, 3.2];
  for (let v = -d.hd + 1.6; v <= d.hd - 1.4; v += dv) for (let u = -d.hw + 1.5; u <= d.hw - 1.3; u += du) {
    if (td(u, v) < 1.9 || inHut(u, v, 1.7)) continue;
    box(1.7, 0.06, 0.62, u, d.y + 0.72, v, TABLE);
    for (const s of [-1, 1]) {
      box(1.7, 0.05, 0.26, u, d.y + 0.42, v + s * 0.58, TABLE);
      box(0.07, 0.7, 0.5, u + s * 0.7, d.y + 0.36, v, FRAME);
      for (const q of [-1, 1]) box(0.06, 0.4, 0.06, u + q * 0.7, d.y + 0.21, v + s * 0.58, FRAME);
    }
  }
}
