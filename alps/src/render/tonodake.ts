// 塔ノ岳の山頂の広場の見た目：赤茶の土と白い石の地面、弧に並ぶ砂利の段、丸太 3 本の山頂標、西のベンチとロープ柵、山荘の煙突・看板・別棟、小物。
// 置き場所は sim/tonodake.ts。高さ・太さ・色は写真から読んだ推定
import * as THREE from 'three';
import { LAYER_NEAR, patchMaterial } from './shared.ts';
import type { Buf, V3 } from './landmarks.ts';
import { hash2 } from '../sim/trees.ts';
import type { HutBox, Terrain } from '../sim/terrain.ts';
import { rimDist, rowAt, type Tono } from '../sim/tonodake.ts';

type Surf = (x: number, z: number) => number;
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const LOG = C(160, 158, 151), LOG_D = C(96, 92, 86), CAP = C(34, 34, 36), TIMBER = C(116, 92, 70), ROPE = C(228, 226, 216), BENCH = C(150, 130, 106), STAKE = C(120, 98, 76);
const STONE = C(148, 146, 138), CONC = C(196, 192, 182), STEEL = C(168, 172, 176), BRICK = C(150, 90, 70), GRASS = C(128, 128, 74), WALL = C(108, 80, 58), METAL = C(176, 180, 182), PALE = C(212, 208, 198), SNOW = C(232, 236, 244);

/** 高さ 1 本ぶんの丸太（n 角。面ごとに濃さを変えて、ひび割れた木に見せる） */
function log(b: Buf, x: number, y0: number, y1: number, z: number, r: number, seed: number) {
  const n = 14, p = (k: number, y: number, q = r): V3 => [x + Math.sin((k / n) * Math.PI * 2) * q, y, z + Math.cos((k / n) * Math.PI * 2) * q];
  for (let k = 0; k < n; k++) {
    const w = 0.86 + 0.26 * hash2(seed, k, 91), m = y0 + (y1 - y0) * (0.35 + 0.3 * hash2(seed, k, 92));
    b.quad(p(k, y0), p(k + 1, y0), p(k + 1, m), p(k, m), LOG, w);
    b.quad(p(k, m), p(k + 1, m), p(k + 1, y1), p(k, y1), LOG, w * (0.94 + 0.12 * hash2(seed, k, 93)));
    // 縦のひび
    if (hash2(seed, k, 94) < 0.75) {
      const a = y0 + (y1 - y0) * hash2(seed, k, 95) * 0.5, c = a + (y1 - y0) * (0.2 + 0.3 * hash2(seed, k, 96)), u = k + 0.35;
      b.quad(p(u, a, r + 0.002), p(u + 0.12, a, r + 0.002), p(u + 0.12, c, r + 0.002), p(u, c, r + 0.002), LOG_D, 0.7);
    }
    // 黒いキャップ
    b.quad(p(k, y1 - 0.09, r + 0.012), p(k + 1, y1 - 0.09, r + 0.012), p(k + 1, y1 + 0.02, r + 0.012), p(k, y1 + 0.02, r + 0.012), CAP);
    b.tri(p(k, y1 + 0.02, r + 0.012), p(k + 1, y1 + 0.02, r + 0.012), [x, y1 + 0.05, z], CAP, 1.2);
  }
}

/** 山頂標の丸太：東西のずれ・高さ・半径 */
const LOGS = [{ o: 0, h: 4, r: 0.25 }, { o: 0.46, h: 2.9, r: 0.21 }, { o: -0.44, h: 2, r: 0.19 }];

/** 低い棟：波板の金属の屋根 */
function shed(b: Buf, q: HutBox, h: number, wall: THREE.Color, stripe: boolean, snow: boolean) {
  const cs = Math.cos(q.rot), sn = Math.sin(q.rot), W = q.hw, L = q.hd, y0 = q.y - 0.6, T = q.floor + h, rise = W * 0.3, ov = 0.3;
  const P = (u: number, y: number, v: number): V3 => [q.x + u * cs + v * sn, y, q.z - u * sn + v * cs];
  const c = [[-W, -L], [W, -L], [W, L], [-W, L]];
  c.forEach(([u, v], i) => { const [p, r] = c[(i + 1) % 4]; b.quad(P(u, y0, v), P(u, T, v), P(p, T, r), P(p, y0, r), wall, i % 2 ? 1 : 0.92); });
  for (const s of [-1, 1]) b.tri(P(-W, T, s * L), P(W, T, s * L), P(0, T + rise, s * L), wall, 0.95);
  const n = Math.max(4, Math.round((L * 2) / 0.9)), e = T - (rise * ov) / W;
  for (let i = 0; i < n; i++) {
    const a = -L - ov + ((2 * L + 2 * ov) * i) / n, d = a + (2 * L + 2 * ov) / n, col = snow ? SNOW : stripe && i % 2 ? PALE : METAL, k = snow ? 1 : 0.94 + 0.08 * (i % 2);
    for (const s of [-1, 1]) b.quad(P(s * (W + ov), e, a), P(s * (W + ov), e, d), P(0, T + rise + 0.02, d), P(0, T + rise + 0.02, a), col, k);
  }
  for (const v of [-0.5, 0.35]) b.quad(P(W + 0.03, q.floor + 0.9, v * L), P(W + 0.03, q.floor + 1.7, v * L), P(W + 0.03, q.floor + 1.7, v * L + 0.9), P(W + 0.03, q.floor + 0.9, v * L + 0.9), C(58, 70, 82));
  b.quad(P(-0.45, q.floor, L + 0.03), P(-0.45, q.floor + 1.9, L + 0.03), P(0.45, q.floor + 1.9, L + 0.03), P(0.45, q.floor, L + 0.03), LOG_D);
}

/** 山荘の南の妻：レンガ色の煙突、細いアンテナの柱。遠くからも見える */
function chimney(b: Buf, h: HutBox) {
  const cs = Math.cos(h.rot), sn = Math.sin(h.rot), P = (u: number, y: number, v: number): V3 => [h.x + u * cs + v * sn, y, h.z - u * sn + v * cs];
  const s = southEnd(h), x: V3 = [0.48 * cs, 0, -0.48 * sn], z: V3 = [0.42 * sn, 0, 0.42 * cs], u = -1.5 * s, v = s * (h.hd + 0.45), top = h.floor + 9.2;
  b.box(P(u, (h.y - 0.8 + top) / 2, v), x, [0, (top - h.y + 0.8) / 2, 0], z, BRICK);
  b.box(P(u, top + 0.07, v), [x[0] * 1.2, 0, x[2] * 1.2], [0, 0.09, 0], [z[0] * 1.2, 0, z[2] * 1.2], CONC);
  for (let y = h.floor + 0.6; y < top - 0.3; y += 0.6) b.box(P(u, y, v), [x[0] * 1.012, 0, x[2] * 1.012], [0, 0.012, 0], [z[0] * 1.012, 0, z[2] * 1.012], BRICK, 0.72);
  const a = P(2.6 * s, h.floor + 5, s * (h.hd + 0.25));
  b.bar([a[0], h.floor + 3, a[2]], [a[0], h.floor + 11.5, a[2]], 0.03, STEEL);
  for (const y of [10.2, 10.7, 11.2]) b.bar([a[0] - 0.45, h.floor + y, a[2]], [a[0] + 0.45, h.floor + y, a[2]], 0.012, STEEL);
}
/** 長い辺のどちらの端が南か（箱の座標の符号） */
const southEnd = (h: HutBox) => (Math.cos(h.rot) > 0 ? 1 : -1);

function canvas(w: number, h: number, f: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  f(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** 縦書き。small は下に横書きで小さく */
const textTex = (text: string, small: string, w: number, h: number, ink: string, paper: string | null) => canvas(w, h, (g) => {
  if (paper) { g.fillStyle = paper; g.fillRect(0, 0, w, h); }
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  const ch = [...text], H = small ? h * 0.84 : h, s = Math.min(w * 0.86, (H / ch.length) * 0.92);
  g.font = `bold ${s}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", "Noto Sans CJK JP", serif`;
  ch.forEach((c, i) => g.fillText(c, w / 2, (H * (i + 0.5)) / ch.length));
  if (small) { g.font = `bold ${w * 0.3}px "Hiragino Sans", "Noto Sans JP", sans-serif`; g.fillText(small, w / 2, h * 0.92); }
});

/** 石ころの地面（3.2 m 四方を並べる。はしは反対側へ続く）。base は土、n は石の数 */
function stoneTex(base: string, n: number, big: number, seed: number) {
  const S = 512;
  return canvas(S, S, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) { g.fillStyle = hash2(i, seed, 1) < 0.5 ? 'rgba(70,46,34,0.16)' : 'rgba(206,176,146,0.14)'; const q = 2 + 7 * hash2(i, seed, 2); g.fillRect(hash2(i, seed, 3) * S, hash2(i, seed, 4) * S, q, q); }
    for (let i = 0; i < n; i++) {
      const x = hash2(i, seed, 5) * S, y = hash2(i, seed, 6) * S, r = 2.2 + big * hash2(i, seed, 7) ** 10, l = 138 + 84 * hash2(i, seed, 8), m = 5 + Math.floor(3 * hash2(i, seed, 9)), t0 = hash2(i, seed, 10) * 6.28;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        if (x + ox < -30 || x + ox > S + 30 || y + oy < -30 || y + oy > S + 30) continue;
        // 影・石の横・日の当たる上の面
        for (const [o, e, c] of [[1.6, 1.08, 'rgba(48,32,24,0.55)'], [0, 1, `rgb(${l * 0.74},${l * 0.71},${l * 0.65})`], [-r * 0.09, 0.78, `rgb(${l},${l - 5},${l - 16})`]] as const) {
          g.fillStyle = c; g.beginPath();
          for (let k = 0; k < m; k++) { const a = t0 + (k / m) * 6.28, q = r * e * (0.7 + 0.5 * hash2(i, k, 11)); g.lineTo(x + ox + o + Math.cos(a) * q, y + oy + o + Math.sin(a) * q * 0.8); }
          g.fill();
        }
      }
    }
  });
}

export function createTono() {
  const group = new THREE.Group();
  const flat = (map: THREE.Texture, key: string, o: THREE.MeshLambertMaterialParameters = {}) => patchMaterial(new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, ...o }), { key });
  let made = false, T: Terrain | null = null, q: Tono | null = null, ys: number[][] = [];
  let ground: THREE.Mesh, gravel: THREE.Mesh, words: THREE.Group;
  /** 使うときに 1 回だけ作る（ほかの山では画像を描かない） */
  function make() {
    if (made) return;
    made = true;
    const rep = (t: THREE.Texture) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
    ground = new THREE.Mesh(new THREE.BufferGeometry(), flat(rep(stoneTex('#826450', 1300, 24, 5)), 'tono-ground', { vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    gravel = new THREE.Mesh(new THREE.BufferGeometry(), flat(rep(stoneTex('#88837a', 3000, 8, 6)), 'tono-gravel'));
    for (const m of [ground, gravel]) { m.layers.set(LAYER_NEAR); m.receiveShadow = true; m.frustumCulled = false; group.add(m); }
    words = new THREE.Group();
    // 山頂標の字：丸太の南の面にそわせる
    const on = (i: number, text: string, small: string, y0: number, y1: number, arc: number) => {
      const l = LOGS[i], w = l.r * arc, m = new THREE.Mesh(new THREE.CylinderGeometry(l.r + 0.006, l.r + 0.006, y1 - y0, 8, 1, true, -arc / 2, arc), flat(textTex(text, small, 128, Math.round((128 * (y1 - y0)) / w), '#241c16', null), 'tono-text', { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.position.set(l.o, (y0 + y1) / 2, 0); words.add(m);
    };
    on(0, '塔の岳山頂', '1491M', 1.35, 3.6, 1.5);
    on(2, '神奈川県', '', 0.75, 1.8, 1.3);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 2.7), flat(textTex('尊仏山荘', '', 128, 557, '#f2ece0', '#3a2a1e'), 'tono-sign'));
    sign.name = 'sign'; words.add(sign);
    words.traverse((m) => m.layers.set(LAYER_NEAR));
    group.add(words);
  }
  const hide = () => { if (made) ground.visible = gravel.visible = words.visible = false; };

  function rebuild(b: Buf, surf: Surf, near: (p: { x: number; z: number }, r?: number) => boolean, snowy: boolean, crop: (x: number, y: number, z: number, s: number, seed: number, white: boolean) => void) {
    if (!q || !T) return;
    ys = [];
    if (!near(q, 260)) { hide(); return; }
    make();
    ground.visible = !snowy; gravel.visible = words.visible = true;
    const { arc, marker: mk, hut } = q, at = (r: number, a: number) => ({ x: arc.x + Math.sin(a) * r, z: arc.z + Math.cos(a) * r });

    // 地面：足もとの 3 m 格子の三角形を半分に割った面
    {
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], st = 1.5, x0 = Math.floor((q.x - 21) / st), z0 = Math.floor((q.z - 45) / st), nx = 29, nz = 53, al: number[] = [];
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const x = (x0 + i) * st, z = (z0 + j) * st, e = rimDist(q.rim, x, z) + 1.6 * T.noiseB(x / 4, z / 4), a = Math.min(1, Math.max(0, (e + 3) / 3.5));
        const gx = (surf(x + 1.5, z) - surf(x - 1.5, z)) / 3, gz = (surf(x, z + 1.5) - surf(x, z - 1.5)) / 3, l = Math.hypot(gx, 1, gz), k = 0.94 + 0.12 * T.noiseA(x / 7, z / 7);
        pos.push(x, surf(x, z) + 0.02, z); nor.push(-gx / l, 1 / l, -gz / l); uv.push(x / 3.2, z / 3.2); col.push(k, k, k, a); al.push(a);
      }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, c = a + nx + 1;
        if (al[a] + al[a + 1] + al[c] + al[c + 1] < 0.02) continue;
        if ((Math.floor((x0 + i) / 2) + Math.floor((z0 + j) / 2)) & 1) idx.push(a, c, a + 1, a + 1, c, c + 1); else idx.push(a, c, c + 1, a, c + 1, a + 1);
      }
      setGeo(ground, pos, nor, uv, idx, col);
    }
    // 段：角材の枠の中に灰色の砂利。上の面は、いちばん高い内がわの地面の少し上でそろえる
    {
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
      q.rows.forEach((w, i) => {
        const y: number[] = [];
        for (let k = 0; k <= w.n; k++) {
          let m = -Infinity;
          for (const u of [0, 0.5, 1]) { const p = at(w.r0 + (w.r1 - w.r0) * u, w.a0 + k * w.da); m = Math.max(m, surf(p.x, p.z)); }
          y.push(m + 0.06);
        }
        ys.push(y);
        for (let k = 0; k <= w.n; k++) {
          const a = w.a0 + k * w.da, p = at(w.r0, a), e = at(w.r1, a), g = surf(e.x, e.z);
          for (const c of [p, e]) { pos.push(c.x, y[k], c.z); nor.push(0, 1, 0); uv.push(c.x / 1.6, c.z / 1.6); }
          // 枠を留める杭と、段を仕切る角材
          b.bar([e.x, g - 0.25, e.z], [e.x, y[k] + 0.03, e.z], 0.05, TIMBER, 0.85);
          if (k % 3 === 0) b.bar([p.x, y[k] - 0.03, p.z], [e.x, y[k] - 0.03, e.z], 0.045, TIMBER);
          if (!k) continue;
          const n = pos.length / 3; idx.push(n - 4, n - 3, n - 2, n - 2, n - 3, n - 1);
          const f = at(w.r1, a - w.da), t = 0.85 + 0.3 * hash2(i, k, 97), gy = Math.min(g, surf(f.x, f.z)) - 0.15;
          const ux = (e.x - f.x) / 2, uz = (e.z - f.z) / 2, top = (y[k] + y[k - 1]) / 2 + 0.015, nx = Math.sin(a) * 0.055, nz = Math.cos(a) * 0.055;
          b.box([(e.x + f.x) / 2, (top + gy) / 2, (e.z + f.z) / 2], [ux, (y[k] - y[k - 1]) / 2, uz], [0, (top - gy) / 2, 0], [nx, 0, nz], TIMBER, t);
        }
      });
      setGeo(gravel, pos, nor, uv, idx);
    }
    // 段の西の端の石積み
    q.wall.forEach((p, i) => { for (const h of [0.08, 0.32]) for (const o of [-0.28, 0.24]) crop(p.x + (hash2(i, h * 50, 98) - 0.5) * 0.2, surf(p.x, p.z) + h, p.z + o, 0.34, i * 7 + h * 100 + o * 10, false); });
    // 自然の岩と、まわりの草
    crop(q.rock.x, surf(q.rock.x, q.rock.z) + 0.1, q.rock.z, q.rock.s, 77, false);
    for (let i = 0; i < 90; i++) {
      const a = hash2(i, 1, 99) * 6.28, r = 0.7 + 0.7 * hash2(i, 2, 99), x = q.rock.x + Math.cos(a) * r, z = q.rock.z + Math.sin(a) * r, y = surf(x, z), h = 0.14 + 0.2 * hash2(i, 3, 99), d = hash2(i, 4, 99) * 6.28;
      b.tri([x - Math.cos(d) * 0.05, y, z - Math.sin(d) * 0.05], [x + Math.cos(d) * 0.05, y, z + Math.sin(d) * 0.05], [x + (hash2(i, 5, 99) - 0.5) * 0.2, y + h, z + (hash2(i, 6, 99) - 0.5) * 0.2], GRASS, 0.8 + 0.4 * hash2(i, 7, 99));
    }
    if (!snowy) for (const s of q.stones) crop(s.x, surf(s.x, s.z) - s.s * 0.1, s.z, s.s, s.seed, true);

    // 西のベンチ：長さ 2 m の厚い板と、丸太の脚 2 本
    for (const p of q.benches) {
      const y = surf(p.x, p.z), ax = Math.cos(p.yaw), az = -Math.sin(p.yaw), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      b.box([p.x, y + 0.37, p.z], [ax, 0, az], [0, 0.04, 0], [fx * 0.19, 0, fz * 0.19], BENCH, 1, true);
      for (const s of [-0.65, 0.65]) b.bar([p.x + ax * s, y - 0.2, p.z + az * s], [p.x + ax * s, y + 0.33, p.z + az * s], 0.12, STAKE);
    }
    // 丸太の杭と、たるんだ白い太いロープ
    q.fence.forEach((p, i) => {
      const y = surf(p.x, p.z);
      b.bar([p.x, y - 0.3, p.z], [p.x, y + 0.9, p.z], 0.065, STAKE, 0.9 + 0.2 * hash2(i, 3, 98));
      const o = q!.fence[i - 1];
      if (!o || Math.hypot(o.x - p.x, o.z - p.z) > 4) return;
      const y0 = surf(o.x, o.z), v = (k: number): V3 => { const u = k / 6; return [o.x + (p.x - o.x) * u, y0 + (y - y0) * u + 0.76 - 0.5 * u * (1 - u), o.z + (p.z - o.z) * u]; };
      for (let k = 0; k < 6; k++) b.bar(v(k), v(k + 1), 0.024, ROPE);
    });

    // 山頂標：丸太 3 本をボルトで横に束ねる
    const y = surf(mk.x, mk.z);
    LOGS.forEach((l, i) => log(b, mk.x + l.o, y - 0.3, y + l.h, mk.z, l.r, i + 3));
    for (const h of [0.55, 1.6]) {
      b.bar([mk.x - 0.69, y + h, mk.z], [mk.x + 0.73, y + h, mk.z], 0.018, STEEL, 0.7);
      for (const x of [-0.65, 0.69]) b.box([mk.x + x, y + h, mk.z], [0.015, 0, 0], [0, 0.05, 0], [0, 0, 0.05], STEEL, 0.75, true);
    }
    words.children.forEach((m) => { if (m.name !== 'sign') { m.userData.y ??= m.position.y; m.userData.x ??= m.position.x; m.position.set(mk.x + m.userData.x, y + m.userData.y, mk.z); } });
    // 方位盤：円いコンクリートの台
    ring(b, q.disc, surf(q.disc.x, q.disc.z) - 0.2, 0.92, 0.42, CONC, 0.92); ring(b, q.disc, surf(q.disc.x, q.disc.z) + 0.7, 0.09, 0.62, CONC, 1);
    // 石碑・石仏
    { const { x, z } = q.stele, g = surf(x, z); b.box([x, g + 0.12, z], [0.62, 0, 0], [0, 0.24, 0], [0, 0, 0.42], STONE, 0.88); b.box([x, g + 1.05, z], [0.32, 0, 0.02], [0.01, 0.75, 0], [0, 0, 0.14], STONE); }
    for (const p of q.buddhas) {
      const g = surf(p.x, p.z);
      b.box([p.x, g + 0.12, p.z], [0.26, 0, 0], [0, 0.2, 0], [0, 0, 0.22], STONE, 0.85);
      b.tube([[p.x, g + 0.3, p.z], [p.x, g + 0.48, p.z], [p.x, g + 0.72, p.z], [p.x, g + 0.77, p.z]], [0.21, 0.2, 0.13, 0.07], 8, STONE);
      b.tube([[p.x, g + 0.75, p.z], [p.x, g + 0.86, p.z], [p.x, g + 0.98, p.z]], [0.06, 0.1, 0.02], 8, STONE);
    }
    // 三角点の石と、三角形の距離標源（低い石の三角柱）
    { const g = surf(q.trig.x, q.trig.z); b.box([q.trig.x, g + 0.06, q.trig.z], [0.09, 0, 0], [0, 0.14, 0], [0, 0, 0.09], PALE); for (const [u, v] of [[-0.35, 0], [0.35, 0], [0, -0.35], [0, 0.35]]) crop(q.trig.x + u, surf(q.trig.x + u, q.trig.z + v), q.trig.z + v, 0.16, u * 40 + v * 90, false); }
    {
      const o = q.origin, g = surf(o.x, o.z), v = (k: number, h: number): V3 => [o.x + Math.sin(k * 2.094) * 0.3, g + h, o.z + Math.cos(k * 2.094) * 0.3];
      for (let k = 0; k < 3; k++) b.quad(v(k, -0.1), v(k + 1, -0.1), v(k + 1, 0.42), v(k, 0.42), STONE, 0.9 + 0.08 * k);
      b.tri(v(0, 0.42), v(1, 0.42), v(2, 0.42), PALE);
    }
    // 温度計の付いた柱
    { const { x, z } = q.thermo, g = surf(x, z); b.bar([x, g - 0.3, z], [x, g + 1.7, z], 0.06, STAKE); b.box([x, g + 1.4, z + 0.075], [0.05, 0, 0], [0, 0.2, 0], [0, 0, 0.012], PALE, 1, true); b.box([x, g + 1.36, z + 0.09], [0.008, 0, 0], [0, 0.13, 0], [0, 0, 0.004], C(180, 40, 36), 1, true); }

    // 山荘の縦書きの看板（南の妻。煙突の東）
    if (hut) {
      const s = southEnd(hut), cs = Math.cos(hut.rot), sn = Math.sin(hut.rot), u = 0.1 * s, v = s * (hut.hd + 0.14), m = words.getObjectByName('sign')!;
      m.position.set(hut.x + u * cs + v * sn, hut.floor + 3.3, hut.z - u * sn + v * cs); m.rotation.y = hut.rot + (s < 0 ? Math.PI : 0);
    }
  }

  /** 遠くからも見える建物。near と far の両方に描く */
  function buildings(b: Buf, m: Tono, snowy: boolean) {
    m.sheds.forEach((h, i) => shed(b, h, i ? 2.6 : 2.3, i ? C(150, 146, 136) : WALL, !i, snowy));
    if (m.hut) chimney(b, m.hut);
  }
  return {
    group, rebuild, buildings,
    setTerrain(t: Terrain) { T = t; q = t.marks?.tono ?? null; ys = []; hide(); },
    /** 段の上の高さ */
    groundY(x: number, z: number): number | null {
      if (!q || !ys.length || Math.hypot(x - q.arc.x, z - q.arc.z) > 30) return null;
      const w = rowAt(q, x, z);
      if (!w) return null;
      const y = ys[w.i], k = Math.min(y.length - 2, Math.floor(w.k));
      return y[k] + (y[k + 1] - y[k]) * (w.k - k);
    },
  };
}

function setGeo(m: THREE.Mesh, pos: number[], nor: number[], uv: number[], idx: number[], col?: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  m.geometry.dispose(); m.geometry = g;
}

function ring(b: Buf, p: { x: number; z: number }, y: number, h: number, r: number, col: THREE.Color, k: number) {
  const n = 18, v = (i: number, d: number): V3 => [p.x + Math.sin((i / n) * Math.PI * 2) * r, y + d, p.z + Math.cos((i / n) * Math.PI * 2) * r];
  for (let i = 0; i < n; i++) { b.quad(v(i, 0), v(i + 1, 0), v(i + 1, h), v(i, h), col, k); b.tri(v(i, h), v(i + 1, h), [p.x, y + h, p.z], col, k * 1.03); }
}
