// 石垣で囲んだ庭（sim/hutsites.ts の yard）：砂れきの面、丸石積みの石垣と石段、ふちの低い石の列、杭と綱、テーブル・長いす・案内板・方位盤。
// 地面の網目（3 m）では石垣のふちと石段が出ないので、庭の面はここで描く
import * as THREE from 'three';
import { heightAt, type HutBox, type Terrain } from '../sim/terrain.ts';
import { polyDist, type YardPlan } from '../sim/hutplace.ts';
import type { YardGood } from '../sim/hutsites.ts';
import { hash2 } from '../sim/trees.ts';
import { goodOut } from '../sim/yardfence.ts';
import { Parts, type HutBuild } from './huts.ts';
import { C } from './hutcolor.ts';

const STONE = C(170, 164, 152), CURB = C(198, 190, 174), SAND = C(192, 181, 160), SNOW = C(226, 231, 240);
const WOOD = C(96, 62, 46), LEG = C(82, 54, 40), END = C(225, 220, 210), POST = C(78, 58, 44), ROPE = C(150, 134, 104), SIGN = C(58, 42, 30), DIAL = C(120, 122, 124);
type P2 = [number, number];

/** 多角形を、軸に沿った四角の窓で切り取る */
function clip(P: P2[], x0: number, z0: number, x1: number, z1: number): P2[] {
  let out = P;
  for (const [k, lim, sg] of [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]] as const) {
    const src = out;
    out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[i], b = src[(i + 1) % src.length], da = (a[k] - lim) * sg, db = (b[k] - lim) * sg;
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) { const q = da / (da - db); out.push([a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q]); }
    }
    if (!out.length) return out;
  }
  return out;
}

/** 庭を、本館の部品 P（小屋の座標）に足す。返すのは、砂れきの面と、案内板の名前を貼る所 */
export function yardGeometry(P: Parts, hb: HutBox, y: YardPlan, t: Terrain): Required<Pick<HutBuild, 'signs' | 'sand'>> {
  const winter = t.season.id === 'winter', c0 = Math.cos(hb.rot), s0 = Math.sin(hb.rot), Y = y.y;
  const loc = (x: number, z: number): P2 => { const dx = x - hb.x, dz = z - hb.z; return [dx * c0 - dz * s0, dx * s0 + dz * c0]; };
  const g = (x: number, z: number) => heightAt(t, x, z);
  const tmp = new THREE.Color();
  /** 世界の向き（横・奥）に合わせた箱。u は (ax, az) の向き */
  const box = (w: number, h: number, l: number, x: number, cy: number, z: number, ax: number, az: number, c: Parameters<Parts['box']>[6], seg: [number, number, number] = [1, 1, 1], rotX = 0) => {
    const [u, v] = loc(x, z);
    P.box(w, h, l, u, cy, v, c, 0, Math.atan2(-az, ax) - hb.rot, seg, 0, rotX);
  };
  const cobble = (k: number, base = STONE) => (_x: number, _y: number, _z: number, tri: number) => tmp.copy(base).multiplyScalar(0.74 + 0.42 * hash2(tri >> 1, k, 43));

  /**
   * 丸石積みの面：(ax, az) から (dx, dz) の向きへ長さ L、top から lo まで。(nx, nz) が見える側。
   * 石を互いちがいに並べ、1 つずつ大きさ・出っぱり・明るさを変える（前の面と、まわりの斜めの 4 面）
   */
  const wall = (ax: number, az: number, dx: number, dz: number, L: number, top: number, lo: (d: number) => number, nx: number, nz: number, k: number) => {
    const H = 0.4, rows = Math.ceil((top - lo(L / 2)) / H) + 2, sp: number[] = [], sc: number[] = [];
    const v3 = (d: number, h: number, o: number) => { const [u, v] = loc(ax + dx * d + nx * o, az + dz * d + nz * o); return [u, h, v]; };
    const turn = dz * nx - dx * nz > 0;
    for (let r = 0; r < rows; r++) {
      const y1 = top - r * H, y0 = y1 - H;
      for (let d = r % 2 ? -0.3 : 0, c = 0; d < L - 0.05; c++) {
        const w = 0.42 + 0.36 * hash2(r * 41 + c, k, 71), a = Math.max(0, d), b = Math.min(L, d + w);
        d += w;
        if (b - a < 0.05 || y1 < lo((a + b) / 2)) continue;
        const h = hash2(r * 37 + c, k, 72), m = Math.min(0.09, (b - a) * 0.3), o = 0.07 + 0.09 * h, j = (i: number) => 0.05 * (hash2(r * 29 + c * 4 + i, k, 73) - 0.5);
        const O = [v3(a, y0, 0), v3(b, y0, 0), v3(b, y1, 0), v3(a, y1, 0)], I = [v3(a + m, y0 + m + j(0), o), v3(b - m, y0 + m + j(1), o), v3(b - m, y1 - m + j(2), o), v3(a + m, y1 - m + j(3), o)];
        const quads = [I, ...[0, 1, 2, 3].map((e) => [O[e], O[(e + 1) % 4], I[(e + 1) % 4], I[e]])];
        quads.forEach(([p, q2, r2, s2], e) => {
          for (const f of turn ? [p, r2, q2, p, s2, r2] : [p, q2, r2, p, r2, s2]) sp.push(...f);
          const sh = (0.74 + 0.36 * h) * (e ? 0.8 : 1);
          sc.push(sh, sh);
        });
      }
    }
    if (!sp.length) return;
    const q3 = new THREE.BufferGeometry();
    q3.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    q3.computeVertexNormals();
    P.add(q3, (_x, _y, _z, tri) => tmp.copy(STONE).multiplyScalar(sc[tri]));
  };

  // ---- 砂れきの面：1.5 m の升に切る。粒は地面の材質が描く
  const pos: number[] = [], shade: number[] = [], G = 1.5, flat = winter ? SNOW : SAND;
  for (let x = Math.floor(y.box[0] / G) * G; x < y.box[2]; x += G) for (let z = Math.floor(y.box[1] / G) * G; z < y.box[3]; z += G) {
    const q = clip(y.poly, x, z, x + G, z + G);
    if (q.length < 3) continue;
    const V = q.map(([a, b]) => new THREE.Vector2(a, b));
    for (const f of THREE.ShapeUtils.triangulateShape(V, [])) {
      // 上を向くように並べる
      const [a, b, c] = f.map((i) => V[i]), up = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0;
      for (const p of up ? [a, b, c] : [a, c, b]) {
        const [u, v] = loc(p.x, p.y), k = 0.94 + 0.1 * t.noiseB(p.x / 3.1, p.y / 3.1);
        pos.push(u, Y + 0.04, v);
        shade.push(flat.r * k, flat.g * k, flat.b * k);
      }
    }
  }
  const top = new THREE.BufferGeometry();
  top.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  top.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  top.computeVertexNormals();

  // ---- 石段：両わきの石垣のあいだを、下の道へ
  const q = y.steps;
  const rampY = (x: number, z: number) => (q ? Y + (q.y1 - Y) * Math.min(1, Math.max(0, ((x - q.x) * q.dx + (z - q.z) * q.dz) / q.len)) : Y);
  if (q) for (let k = 0; k < q.n; k++) {
    const run = q.len / q.n, a = (k + 0.5) * run, sy = Y + ((q.y1 - Y) * (k + 1)) / q.n;
    box(q.w, 0.7, run + 0.06, q.x + q.dx * a, sy - 0.35, q.z + q.dz * a, -q.dz, q.dx, cobble(k + 3, winter ? SNOW : C(188, 181, 168)), [5, 1, 1]);
  }

  // ---- ふち：石垣（外が低い所）、受けの石垣（外が高い所）、低い石の列、杭と綱
  y.poly.forEach(([ax, az], i) => {
    const [bx, bz] = y.poly[(i + 1) % y.poly.length], kind = y.edge[i], L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
    if (kind === 'open' || kind === 'hid') return;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, o = polyDist(y.poly, mx + dz * 0.05, mz - dx * 0.05) > 0 ? 1 : -1, nx = dz * o, nz = -dx * o;
    const g2 = (d: number, o: number) => g(ax + dx * d + nx * o, az + dz * d + nz * o);
    if (kind === 'bank') {
      // 外の高い地面を受ける。天端は、裏の地面の高さ
      const n = Math.max(1, Math.round(L / 1.2)), l = L / n;
      for (let j = 0; j < n; j++) {
        const a = j * l, h = Math.min(2.4, Math.max(0.35, g2(a + l / 2, 1.7) - Y + 0.12)), x = ax + dx * (a + l / 2), z = az + dz * (a + l / 2);
        box(l + 0.02, h + 0.5, 0.5, x + nx * 0.25, Y + (h - 0.5) / 2, z + nz * 0.25, dx, dz, cobble(i * 31 + j), [2, 1, 1]);
        wall(ax + dx * a, az + dz * a, dx, dz, l, Y + h, () => Y - 0.3, -nx, -nz, i * 31 + j);
      }
      return;
    }
    const lo = (d: number) => (kind === 'step' ? rampY(ax + dx * d, az + dz * d) - 0.45 : Math.min(g2(d, 1.2), g2(d, 2.6)) - 0.5);
    if (Y - lo(L / 2) > 0.75) {
      const b = Math.min(lo(0), lo(L));
      box(L, Y + 0.02 - b, 0.4, mx - nx * 0.2, (Y + 0.02 + b) / 2, mz - nz * 0.2, dx, dz, tmp.copy(STONE).multiplyScalar(0.55).clone());
      wall(ax, az, dx, dz, L, Y + 0.02, lo, nx, nz, i * 31);
    }
    // 白っぽい石の列（高さ 0.2〜0.3 m）
    const n = Math.max(1, Math.round(L / 0.55)), l = L / n;
    for (let j = 0; j < n; j++) {
      const r = hash2(i * 97 + j, 1, 47), e = (j + 0.5) * l;
      box(l * (0.84 + 0.14 * r), 0.2 + 0.1 * r, 0.24 + 0.08 * r, ax + dx * e - nx * 0.14, Y + 0.1 + 0.04 * r, az + dz * e - nz * 0.14, dx + 0.12 * (r - 0.5), dz, tmp.copy(winter ? SNOW : CURB).multiplyScalar(0.86 + 0.18 * r).clone());
    }
    if (kind !== 'rope') return;
    // こげ茶の木の杭（高さ約 1 m）と綱 2 本
    const m = Math.max(1, Math.round(L / 2));
    for (let j = 0; j < m; j++) {
      const e0 = (j / m) * L, px = ax + dx * e0 - nx * 0.42, pz = az + dz * e0 - nz * 0.42, s = L / m;
      box(0.11, 1.1, 0.11, px, Y + 0.5, pz, dx, dz, POST);
      for (const h of [0.52, 0.92]) box(s, 0.035, 0.035, px + (dx * s) / 2, Y + h, pz + (dz * s) / 2, dx, dz, ROPE);
    }
  });

  const signs: NonNullable<HutBuild['signs']> = [];
  for (const o of y.def.goods) if (goodOut(t, y.hut, o)) good(o);
  return { signs, sand: top };

  /** 置いた物。u は長い辺（az の向き）、v はその右 */
  function good(o: YardGood) {
    const [x, z] = y.at(o.e, o.s), a = (o.az * Math.PI) / 180, lx = Math.sin(a), lz = -Math.cos(a), F = Y + 0.04;
    const put = (w: number, h: number, l: number, u: number, cy: number, v: number, c: THREE.Color, rotX = 0) => box(w, h, l, x + lx * u - lz * v, F + cy, z + lz * u + lx * v, lx, lz, c, [1, 1, 1], rotX);
    const tone = (c: THREE.Color, k: number) => c.clone().multiplyScalar(0.9 + 0.2 * hash2(Math.round(o.e * 10), k, 17));
    if (o.k === 'table') {
      // 天板 4 枚と、両わきの座面 2 枚ずつ。板の端は白塗り
      for (let k = 0; k < 4; k++) put(1.76, 0.045, 0.17, 0, 0.72, (k - 1.5) * 0.18, tone(WOOD, k));
      for (const s of [-1, 1]) for (const k of [0, 1]) put(1.76, 0.045, 0.13, 0, 0.43, s * (0.57 + k * 0.14), tone(WOOD, 5 + k + s));
      for (const e of [-1, 1]) {
        put(0.03, 0.05, 0.72, e * 0.89, 0.72, 0, END);
        for (const s of [-1, 1]) {
          put(0.03, 0.05, 0.28, e * 0.89, 0.43, s * 0.64, END);
          // A 形の脚
          put(0.05, 0.84, 0.09, e * 0.62, 0.36, s * 0.42, LEG, -s * 0.52);
        }
        put(0.05, 0.08, 1.4, e * 0.62, 0.37, 0, LEG);
        put(0.05, 0.06, 0.66, e * 0.62, 0.665, 0, LEG);
      }
    } else if (o.k === 'bench' || o.k === 'back') {
      const L = o.L ?? 2.4, one = L > 3;
      if (one) put(L, 0.07, 0.34, 0, 0.42, 0, tone(WOOD, 1)); else for (let k = 0; k < 3; k++) put(L, 0.045, 0.11, 0, 0.42, (k - 1) * 0.125, tone(WOOD, k));
      for (let k = 0, n = Math.max(2, Math.round(L / 1.4) + 1); k < n; k++) put(0.09, 0.4, 0.3, (k / (n - 1) - 0.5) * (L - 0.36), 0.2, 0, LEG);
      if (o.k === 'back') { for (const h of [0.62, 0.78]) put(L, 0.12, 0.04, 0, h, -0.2, tone(WOOD, 8)); for (const e of [-1, 1]) put(0.07, 0.86, 0.06, e * (L / 2 - 0.12), 0.43, -0.24, LEG); }
    } else if (o.k === 'dial') {
      const [u, v] = loc(x, z), base = new THREE.CylinderGeometry(0.42, 0.5, 0.92, 12, 3), plate = new THREE.CylinderGeometry(0.46, 0.46, 0.07, 20);
      base.translate(u, F + 0.44, v); plate.translate(u, F + 0.94, v);
      P.add(base, cobble(77)); P.add(plate, DIAL);
    } else {
      // 平石を積んだ低い台と、2 本の柱に渡したこげ茶の板
      for (let k = 0; k < 2; k++) box(2.5 - k * 0.2, 0.17, 0.9 - k * 0.14, x, F + 0.08 + k * 0.16, z, lx, lz, cobble(60 + k, CURB), [6, 1, 2]);
      for (const e of [-1, 1]) put(0.14, 1.75, 0.14, e * 0.92, 1.15, 0, SIGN);
      put(2, 1.08, 0.08, 0, 1.4, 0.05, SIGN);
      // 読む面は、長い辺の右（v の向き）
      const [u, v] = loc(x - lz * 0.105, z + lx * 0.105);
      signs.push({ x: u, y: F + 1.4, z: v, ry: Math.atan2(-lz, lx) - hb.rot, w: 1.86, h: 0.94 });
    }
  }
}
