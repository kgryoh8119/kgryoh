// 塔ノ岳の山頂の広場の見た目（2026 年 11〜12 月）：平たい石の敷石、南の弧の段と西・東のまっすぐな段（角材と砂利）、はちみつ色の山頂標、
// 大きな方位盤、石碑と石仏の塚、西のベンチとロープ柵、山荘の煙突、太陽光パネルの台、小物。山荘と別館・トイレは render/routehuts.ts。
// 置き場所は sim/tonodake.ts。高さ・太さ・色は写真から読んだ推定
import * as THREE from 'three';
import { LAYER_NEAR, patchMaterial } from './shared.ts';
import type { Buf, V3 } from './landmarks.ts';
import { P0 } from './hutcolor.ts';
import { hash2 } from '../sim/trees.ts';
import type { HutBox, Terrain } from '../sim/terrain.ts';
import { TABLE_TIER, laneAt, moundY, paveAt, rimDist, rowAt, type Tono } from '../sim/tonodake.ts';

type Surf = (x: number, z: number) => number;
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
// 山頂標：2026 年秋に塗り直したはちみつ色の丸太、橙色の板、銅色のふた。段の角材は新しい木の色
const LOG = P0([196, 140, 72]), LOG_D = P0([134, 92, 50]), CAP = P0([170, 104, 72]), PLATE = C(214, 140, 48), TIMBER = C(190, 152, 104), ROPE = C(228, 226, 216), BENCH = C(150, 130, 106), STAKE = C(120, 98, 76);
const STONE = C(148, 146, 138), CONC = C(196, 192, 182), STEEL = C(168, 172, 176), BOARD = P0([168, 104, 66]), GRASS = C(128, 128, 74), PALE = C(212, 208, 198), SNOW = C(232, 236, 244);

/** 高さ 1 本ぶんの丸太（n 角。面ごとに濃さを変えて、木目と細いひびを入れる） */
function log(b: Buf, x: number, y0: number, y1: number, z: number, r: number, seed: number) {
  const n = 14, p = (k: number, y: number, q = r): V3 => [x + Math.sin((k / n) * Math.PI * 2) * q, y, z + Math.cos((k / n) * Math.PI * 2) * q];
  for (let k = 0; k < n; k++) {
    const w = 0.9 + 0.18 * hash2(seed, k, 91), m = y0 + (y1 - y0) * (0.35 + 0.3 * hash2(seed, k, 92));
    b.quad(p(k, y0), p(k + 1, y0), p(k + 1, m), p(k, m), LOG, w);
    b.quad(p(k, m), p(k + 1, m), p(k + 1, y1), p(k, y1), LOG, w * (0.95 + 0.1 * hash2(seed, k, 93)));
    // 縦のひび
    if (hash2(seed, k, 94) < 0.45) {
      const a = y0 + (y1 - y0) * hash2(seed, k, 95) * 0.5, c = a + (y1 - y0) * (0.2 + 0.3 * hash2(seed, k, 96)), u = k + 0.35;
      b.quad(p(u, a, r + 0.002), p(u + 0.08, a, r + 0.002), p(u + 0.08, c, r + 0.002), p(u, c, r + 0.002), LOG_D, 0.85);
    }
    // 銅色のふた
    b.quad(p(k, y1 - 0.13, r + 0.014), p(k + 1, y1 - 0.13, r + 0.014), p(k + 1, y1 + 0.02, r + 0.014), p(k, y1 + 0.02, r + 0.014), CAP, 0.92 + 0.16 * hash2(seed, k, 90));
    b.tri(p(k, y1 + 0.02, r + 0.014), p(k + 1, y1 + 0.02, r + 0.014), [x, y1 + 0.06, z], CAP, 1.15);
  }
}

/** 山頂標の丸太：正面から見て右への ずれ・高さ・半径 */
const LOGS = [{ o: 0, h: 4, r: 0.25 }, { o: 0.46, h: 2.9, r: 0.21 }, { o: -0.44, h: 2, r: 0.19 }];

/** 太陽光パネルの台：南へ傾く片流れの枠に、パネル 5 列。壁はなく、下に水と燃料のタンク */
function solar(b: Buf, q: HutBox, snow: boolean) {
  const cs = Math.cos(q.rot), sn = Math.sin(q.rot), W = q.hw, L = q.hd, F = q.floor, PANEL = C(26, 32, 50), TANK = [C(222, 158, 56), C(222, 158, 56), C(56, 108, 168)];
  // v は南が正（rot は長い辺の北の端を向く）
  const P = (u: number, y: number, v: number): V3 => [q.x + u * cs - v * sn, y, q.z - u * sn - v * cs], top = (v: number) => F + 1.75 - (v / L) * 0.85;
  const n = 5, w = (2 * L) / n;
  for (let i = 0; i < n; i++) {
    const a = -L + i * w + 0.06, c = a + w - 0.12;
    b.quad(P(-W, top(c), c), P(W, top(c), c), P(W, top(a), a), P(-W, top(a), a), snow ? SNOW : PANEL, 1);
    b.quad(P(-W, top(a) - 0.05, a), P(W, top(a) - 0.05, a), P(W, top(c) - 0.05, c), P(-W, top(c) - 0.05, c), STEEL, 0.6);
    // 銀の枠と、パネルの継ぎ目
    for (const v of [a, c]) b.bar(P(-W, top(v), v), P(W, top(v), v), 0.03, STEEL, 1.05);
    for (const u of [-W, -W / 3, W / 3, W]) b.bar(P(u, top(a) + 0.005, a), P(u, top(c) + 0.005, c), Math.abs(u) === W ? 0.03 : 0.012, STEEL, 1.05);
  }
  for (const u of [-W + 0.15, W - 0.15]) {
    b.bar(P(u, top(-L) - 0.1, -L), P(u, top(L) - 0.1, L), 0.045, STEEL, 0.9);
    for (let i = 0; i <= 4; i++) { const v = -L + 0.15 + (i * (2 * L - 0.3)) / 4; b.bar(P(u, q.y - 0.4, v), P(u, top(v) - 0.1, v), 0.04, STEEL, 0.9); if (i < 4) b.bar(P(u, F + 0.2, v), P(u, top(v + (2 * L) / 4) - 0.12, v + (2 * L - 0.3) / 4), 0.022, STEEL, 0.8); }
  }
  [[-0.75, -2.6], [0.75, -2.5], [0.1, -0.5]].forEach(([u, v], i) => {
    const y0 = Math.min(F, q.yTop) - 0.1, h = i < 2 ? 1.15 : 1;
    if (i < 2) { const c = P(u, y0 + h / 2, v); b.box(c, [0.6 * cs, 0, -0.6 * sn], [0, h / 2, 0], [0.75 * sn, 0, 0.75 * cs], TANK[i]); for (const k of [0.3, 0.6, 0.9]) b.box(P(u, y0 + k, v), [0.615 * cs, 0, -0.615 * sn], [0, 0.02, 0], [0.765 * sn, 0, 0.765 * cs], TANK[i], 0.8); }
    else { b.tube([P(u, y0, v), P(u, y0 + h, v), P(u, y0 + h + 0.08, v), P(u, y0 + h + 0.1, v)], [0.55, 0.55, 0.3, 0.01], 12, TANK[i]); }
  });
}

/** 山荘の南の妻：入口の上から屋根をつきぬける、壁と同じ横板の四角い煙突と、細いアンテナの柱。遠くからも見える */
function chimney(b: Buf, h: HutBox) {
  const cs = Math.cos(h.rot), sn = Math.sin(h.rot), P = (u: number, y: number, v: number): V3 => [h.x + u * cs + v * sn, y, h.z - u * sn + v * cs];
  const s = southEnd(h), hx = CHIM.hw, hz = CHIM.d, x: V3 = [hx * cs, 0, -hx * sn], z: V3 = [hz * sn, 0, hz * cs], u = CHIM.u * s, v = s * (h.hd + hz - 0.1), y0 = h.floor + CHIM.y0, top = h.floor + CHIM.y1, bh = 0.3, n = Math.round((top - y0) / bh);
  for (let i = 0; i < n; i++) {
    const y = y0 + i * bh, k = 0.94 + 0.12 * hash2(i, 5, 43);
    b.box(P(u, y + bh / 2, v), x, [0, bh / 2 - 0.012, 0], z, BOARD, k);
    b.box(P(u, y, v), [x[0] * 0.985, 0, x[2] * 0.985], [0, 0.014, 0], [z[0] * 0.985, 0, z[2] * 0.985], BOARD, 0.66);
  }
  b.box(P(u, top + 0.05, v), [x[0] * 1.1, 0, x[2] * 1.1], [0, 0.06, 0], [z[0] * 1.1, 0, z[2] * 1.1], C(84, 76, 70));
  for (const e of [-0.22, 0.22]) b.bar(P(u + e, top, v), P(u + e, top + 0.45, v), 0.07, PALE, 1);
  const a = P(-0.1 * s, h.floor + 5, s * (h.hd - 1.2));
  b.bar([a[0], h.floor + 5.6, a[2]], [a[0], h.floor + 12, a[2]], 0.025, STEEL);
}
/** 長い辺のどちらの端が南か（箱の座標の符号） */
const southEnd = (h: HutBox) => (Math.cos(h.rot) > 0 ? 1 : -1);
/** 煙突：妻のまん中から東へ u、幅の半分、壁からの出の半分、床からの下と上の高さ */
const CHIM = { u: -0.95, hw: 0.56, d: 0.36, y0: 2.62, y1: 8.6 };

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

/** 平たい石の敷石（3.2 m 四方を並べる）：不ぞろいな石を 0.4 m ほどの間隔で敷き、すき間は赤茶の土 */
function paveTex() {
  const S = 512, N = 8, G = S / N;
  return canvas(S, S, (g) => {
    const im = g.createImageData(S, S), cx = (i: number, j: number) => (i + 0.5 + 0.72 * (hash2(((i % N) + N) % N, ((j % N) + N) % N, 21) - 0.5)) * G, cy = (i: number, j: number) => (j + 0.5 + 0.72 * (hash2(((i % N) + N) % N, ((j % N) + N) % N, 22) - 0.5)) * G;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const I = Math.floor(x / G), J = Math.floor(y / G);
      let a = 1e9, b = 1e9, ai = 0, aj = 0;
      for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) { const d = Math.hypot(cx(i, j) - x, cy(i, j) - y); if (d < a) { b = a; a = d; ai = i; aj = j; } else if (d < b) b = d; }
      const m = ((ai % N) + N) % N, k = ((aj % N) + N) % N, e = b - a - 3 - 4 * hash2(m, k, 23), h = hash2(m, k, 24), n = hash2(x >> 1, y >> 1, 25) * 14 - 7, o = (y * S + x) * 4;
      // 石：灰色〜黄土色。ふちは暗く、すき間は土
      const l = 104 + 46 * h + n + Math.min(0, e - 6) * 4, w = hash2(m, k, 26) * 20;
      const c = e > 0 ? [l + w, l + w * 0.4, l - w * 0.9 - 4] : [92 + n, 74 + n, 60 + n];
      for (let q = 0; q < 3; q++) im.data[o + q] = c[q];
      im.data[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  });
}

export function createTono() {
  const group = new THREE.Group();
  const flat = (map: THREE.Texture, key: string, o: THREE.MeshLambertMaterialParameters = {}) => patchMaterial(new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, ...o }), { key });
  let made = false, T: Terrain | null = null, q: Tono | null = null, ys: number[][] = [], ls: number[][][] = [], ty = 0;
  let ground: THREE.Mesh, pave: THREE.Mesh, gravel: THREE.Mesh, words: THREE.Group;
  /** 使うときに 1 回だけ作る（ほかの山では画像を描かない） */
  function make() {
    if (made) return;
    made = true;
    const rep = (t: THREE.Texture) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
    ground = new THREE.Mesh(new THREE.BufferGeometry(), flat(rep(stoneTex('#826450', 1300, 24, 5)), 'tono-ground', { vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    pave = new THREE.Mesh(new THREE.BufferGeometry(), flat(rep(paveTex()), 'tono-pave', { vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
    pave.renderOrder = 1;
    gravel = new THREE.Mesh(new THREE.BufferGeometry(), flat(rep(stoneTex('#88837a', 3000, 8, 6)), 'tono-gravel'));
    for (const m of [ground, pave, gravel]) { m.layers.set(LAYER_NEAR); m.receiveShadow = true; m.frustumCulled = false; group.add(m); }
    words = new THREE.Group();
    // 山頂標：まん中の柱に橙色の板をはめ、黒い字。左の低い柱に「神奈川県」
    const on = (i: number, tex: THREE.CanvasTexture, y0: number, y1: number, arc: number, o: number) => {
      const l = LOGS[i], m = new THREE.Mesh(new THREE.CylinderGeometry(l.r + o, l.r + o, y1 - y0, 8, 1, true, -arc / 2, arc), flat(tex, 'tono-text', { transparent: true, alphaTest: 0.02 }));
      m.position.set(l.o, (y0 + y1) / 2, 0); words.add(m);
    };
    const px = (i: number, y0: number, y1: number, arc: number) => [128, Math.round((128 * (y1 - y0)) / (LOGS[i].r * arc))] as const;
    {
      const [w, h] = px(0, 0.7, 3.72, 1.5);
      on(0, canvas(w, h, (g) => {
        g.fillStyle = '#d68c30'; g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(110,64,24,0.55)'; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, h - 4);
        g.fillStyle = '#1c1612'; g.textAlign = 'center'; g.textBaseline = 'middle';
        const F = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", "Noto Sans CJK JP", serif', T = h * 0.76, ch = [...'塔ノ岳山頂'], q = Math.min(w * 0.84, (T / ch.length) * 0.92);
        g.font = `bold ${q}px ${F}`; ch.forEach((c, i) => g.fillText(c, w / 2, h * 0.02 + (T * (i + 0.5)) / ch.length));
        g.font = `bold ${w * 0.36}px ${F}`; g.fillText('1491', w / 2, h * 0.82);
        g.font = `bold ${w * 0.86}px ${F}`; g.fillText('M', w / 2, h * 0.92);
      }), 0.7, 3.72, 1.5, 0.012);
    }
    { const [w, h] = px(2, 0.55, 1.75, 1.3); on(2, textTex('神奈川県', '', w, h, '#1c1612', null), 0.55, 1.75, 1.3, 0.006); }
    // 山荘：煙突の壁の白い字と、入口のわきの古い板。トイレの青い札
    const flat2 = (name: string, w: number, h: number, tex: THREE.Texture) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat(tex, 'tono-sign', { transparent: true, alphaTest: 0.02 })); m.name = name; words.add(m); };
    flat2('sign', 0.72, 2.75, textTex('尊仏山荘', '', 128, 489, '#f6f3ea', null));
    flat2('plate', 0.36, 1.35, textTex('尊仏山荘', '', 96, 360, '#2a2620', '#a5a196'));
    flat2('wc', 0.72, 0.36, canvas(256, 128, (g) => { g.fillStyle = '#1f6fb4'; g.fillRect(0, 0, 256, 128); g.strokeStyle = '#f4f6f8'; g.lineWidth = 5; g.strokeRect(7, 7, 242, 114); g.fillStyle = '#f4f6f8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 70px "Hiragino Sans", "Noto Sans JP", "Noto Sans CJK JP", sans-serif'; g.fillText('トイレ', 128, 68); }));
    words.traverse((m) => m.layers.set(LAYER_NEAR));
    group.add(words);
  }
  const hide = () => { if (made) ground.visible = pave.visible = gravel.visible = words.visible = false; };

  function rebuild(b: Buf, surf: Surf, near: (p: { x: number; z: number }, r?: number) => boolean, snowy: boolean, crop: (x: number, y: number, z: number, s: number, seed: number, white: boolean) => void) {
    if (!q || !T) return;
    ys = []; ls = [];
    if (!near(q, 260)) { hide(); return; }
    make();
    ground.visible = pave.visible = !snowy; gravel.visible = words.visible = true;
    const { arc, marker: mk, hut } = q, at = (r: number, a: number) => ({ x: arc.x + Math.sin(a) * r, z: arc.z + Math.cos(a) * r });

    // 地面：足もとの 3 m 格子の三角形を半分に割った面
    {
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], pcol: number[] = [], idx: number[] = [], pidx: number[] = [], st = 1.5, x0 = Math.floor((q.x - 21) / st), z0 = Math.floor((q.z - 45) / st), nx = 29, nz = 53, al: number[] = [];
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const x = (x0 + i) * st, z = (z0 + j) * st, e = rimDist(q.rim, x, z) + 1.6 * T.noiseB(x / 4, z / 4), a = Math.min(1, Math.max(0, (e + 3) / 3.5));
        const gx = (surf(x + 1.5, z) - surf(x - 1.5, z)) / 3, gz = (surf(x, z + 1.5) - surf(x, z - 1.5)) / 3, l = Math.hypot(gx, 1, gz), k = 0.94 + 0.12 * T.noiseA(x / 7, z / 7);
        pos.push(x, surf(x, z) + 0.02, z); nor.push(-gx / l, 1 / l, -gz / l); uv.push(x / 3.2, z / 3.2); col.push(k, k, k, a); al.push(a);
        pcol.push(k, k, k, Math.min(1, Math.max(0, paveAt(q, x, z) * 1.5 - 0.25 + 0.4 * T.noiseB(x / 2.6, z / 2.6))) * (paveAt(q, x, z) > 0 ? 1 : 0));
      }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, c = a + nx + 1;
        if (al[a] + al[a + 1] + al[c] + al[c + 1] < 0.02) continue;
        if ((Math.floor((x0 + i) / 2) + Math.floor((z0 + j) / 2)) & 1) idx.push(a, c, a + 1, a + 1, c, c + 1); else idx.push(a, c, c + 1, a, c + 1, a + 1);
        if (pcol[a * 4 + 3] + pcol[a * 4 + 7] + pcol[c * 4 + 3] + pcol[c * 4 + 7] > 0.02) pidx.push(...idx.slice(-6));
      }
      setGeo(ground, pos, nor, uv, idx, col);
      setGeo(pave, pos, nor, uv, pidx, pcol);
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
      // 西と東のまっすぐな段：外がわのふちに太い角材、中に砂利。いちばん高いふちにも角材を回す
      for (const w of q.lanes) {
        const L: number[][] = [], dz = (w.z1 - w.z0) / w.m, X = (a: number) => w.x0 + w.s * w.d * a;
        for (let i = 0; i < w.n; i++) {
          const y: number[] = [];
          for (let k = 0; k <= w.m; k++) { let m = -Infinity; for (const u of [0, 0.5, 1]) m = Math.max(m, surf(X(i + u), w.z0 + k * dz)); y.push(m + 0.05); }
          L.push(y);
          const x0 = X(i), x1 = X(i + 1);
          for (let k = 0; k <= w.m; k++) {
            const z = w.z0 + k * dz, g = surf(x1, z);
            for (const x of [x0, x1]) { pos.push(x, y[k], z); nor.push(0, 1, 0); uv.push(x / 1.6, z / 1.6); }
            if (!k) continue;
            const n = pos.length / 3, za = z - dz; idx.push(...(w.s > 0 ? [n - 4, n - 2, n - 3, n - 3, n - 2, n - 1] : [n - 4, n - 3, n - 2, n - 2, n - 3, n - 1]));
            const beam = (x: number, ya: number, yb: number, lo: number, j: number) => {
              // 角材は 3 区切り（3.75 m）ごとに継ぐ。色は 1 本ごとに少し変える
              const top = (ya + yb) / 2, t = 0.92 + 0.16 * hash2(j, Math.floor((k - 1 + (j % 3)) / 3), 97), e = (k + (j % 3)) % 3 === 0 ? 0.012 : 0;
              b.box([x, (top + lo) / 2, (za + z) / 2], [0.1, 0, 0], [0, (top - lo) / 2, 0], [0, (yb - ya) / 2, dz / 2 - e], TIMBER, t);
            };
            beam(x1, y[k - 1] + 0.04, y[k] + 0.04, Math.min(g, surf(x1, za)) - 0.12, i + (w.s > 0 ? 20 : 0));
            if (!i) { const ya = surf(x0 - w.s * 0.1, za) + 0.16, yb = surf(x0 - w.s * 0.1, z) + 0.16; beam(x0, Math.max(ya, y[k - 1] + 0.1), Math.max(yb, y[k] + 0.1), Math.min(ya, yb) - 0.4, 40 + w.s); }
          }
          // 北と南の端を角材でとめる
          for (const [k, z] of [[0, w.z0], [w.m, w.z1]]) { const g = Math.min(surf(x0, z), surf(x1, z)) - 0.12, t = y[k] + 0.03; b.box([(x0 + x1) / 2, (t + g) / 2, z], [w.d / 2, 0, 0], [0, (t - g) / 2, 0], [0, 0, 0.09], TIMBER, 0.98); }
        }
        ls.push(L);
      }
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
    const y = surf(mk.x, mk.z), mc = Math.cos(mk.yaw), ms = Math.sin(mk.yaw), mp = (o: number, h: number, f: number): V3 => [mk.x + o * mc + f * ms, y + h, mk.z - o * ms + f * mc];
    LOGS.forEach((l, i) => { const c = mp(l.o, 0, i === 1 ? -0.12 : i === 2 ? 0.04 : 0); log(b, c[0], y - 0.3, y + l.h, c[2], l.r, i + 3); });
    for (const h of [0.55, 1.6]) {
      b.bar(mp(-0.69, h, 0), mp(0.73, h, 0), 0.018, STEEL, 0.7);
      for (const x of [-0.65, 0.69]) { const c = mp(x, 0, 0); b.box([c[0], y + h, c[2]], [0.03, 0, 0], [0, 0.05, 0], [0, 0, 0.03], STEEL, 0.75, true); }
    }
    words.children.forEach((m) => {
      if (m.name) return;
      m.userData.y ??= m.position.y; m.userData.x ??= m.position.x;
      const c = mp(m.userData.x, m.userData.y, m.userData.x < 0 ? 0.04 : 0);
      m.position.set(...c); m.rotation.y = mk.yaw;
    });
    // 低い方位盤：円いみかげ石の台（直径 2.2 m）に、暗い盤面
    { const g = surf(q.disc.x, q.disc.z); ring(b, q.disc, g - 0.3, 0.72, 1.1, CONC, 0.92); ring(b, q.disc, g + 0.42, 0.02, 0.86, C(112, 120, 116), 1); }
    // 大きな方位盤：円い石の台 2 段、太い脚、ふちの厚い円い卓
    {
      const o = q.table, g = ty = surf(o.x, o.z), DISC = C(150, 146, 136);
      TABLE_TIER.forEach((w, i) => { const lo = i ? TABLE_TIER[i - 1].h - 0.02 : -0.5; ring(b, o, g + lo, w.h - lo, w.r, DISC, 0.94 + 0.05 * i, 30); });
      const h = TABLE_TIER[1].h;
      b.tube([[o.x, g + h - 0.02, o.z], [o.x, g + 1.04, o.z]], [0.32, 0.32], 16, CONC);
      b.tube([[o.x, g + 1.02, o.z], [o.x, g + 1.12, o.z], [o.x, g + 1.27, o.z]], [0.38, 0.66, 0.66], 24, CONC);
      ring(b, o, g + 1.2, 0.09, 0.65, CONC, 1.04, 24); ring(b, o, g + 1.29, 0.012, 0.42, C(74, 78, 80), 1, 24);
    }
    // 石を積んだ塚：土の芯に、角ばった石を重ねる
    {
      const m = q.mound, N = 20, at2 = (k: number, f: number): V3 => { const x = m.x + Math.sin((k / N) * 6.2832) * m.rx * f, z = m.z + Math.cos((k / N) * 6.2832) * m.rz * f; return [x, surf(x, z) + moundY(q!, x, z) - (f > 0.95 ? 0.15 : 0.08), z]; };
      for (let k = 0; k < N; k++) for (const [f0, f1] of [[1, 0.75], [0.75, 0.5], [0.5, 0]]) b.quad(at2(k, f0), at2(k + 1, f0), at2(k + 1, f1), at2(k, f1), C(104, 92, 80), 0.9);
      for (let i = 0; i < 290; i++) {
        const a = hash2(i, 1, 61) * 6.2832, f = 1.14 * Math.sqrt(hash2(i, 2, 61)), x = m.x + Math.sin(a) * m.rx * f, z = m.z + Math.cos(a) * m.rz * f, w = f < 0.45 ? 0.13 + 0.07 * hash2(i, 3, 61) : 0.16 + 0.16 * hash2(i, 3, 61);
        crop(x, surf(x, z) + moundY(q, x, z) - w * 0.2, z, w, i + 400, false);
      }
    }
    // 塚の上：石碑 3 つ（まん中は先のとがった黒っぽい自然石、両わきは額のある四角い石）、石仏 2 体、小さな灯籠 2 つ。どれも東を向く
    const base = (p: { x: number; z: number }) => surf(p.x, p.z) + moundY(q!, p.x, p.z) - 0.02, DARK = C(74, 74, 76);
    q.steles.forEach((p, i) => {
      const g = base(p), { x, z } = p;
      if (!i) {
        b.box([x, g + 0.12, z], [0.24, 0, 0], [0, 0.16, 0], [0, 0, 0.34], STONE, 0.85);
        // 先のとがった板石：正面（東）と裏、ふち
        const o: [number, number][] = [[-0.26, 0.26], [0.26, 0.26], [0.29, 0.75], [0.16, 1.12], [0, 1.24], [-0.17, 1.1], [-0.28, 0.72]], v = (k: number, d: number): V3 => [x + d, g + o[k % 7][1], z - o[k % 7][0]];
        for (const d of [-0.08, 0.08]) for (let k = 1; k < 6; k++) b.tri(v(0, d), v(k, d), v(k + 1, d), DARK, d > 0 ? 1 : 0.9);
        for (let k = 0; k < 7; k++) b.quad(v(k, -0.08), v(k + 1, -0.08), v(k + 1, 0.08), v(k, 0.08), DARK, 0.85);
        b.box([x + 0.084, g + 0.72, z], [0.002, 0, 0], [0, 0.3, 0], [0, 0, 0.03], C(176, 174, 166), 1);
      } else {
        b.box([x, g + 0.1, z], [0.22, 0, 0], [0, 0.14, 0], [0, 0, 0.32], STONE, 0.85);
        b.box([x, g + 0.5, z], [0.1, 0, 0], [0, 0.3, 0], [0, 0, 0.26], STONE, 0.98);
        b.box([x + 0.101, g + 0.5, z], [0.004, 0, 0], [0, 0.23, 0], [0, 0, 0.18], STONE, 0.7);
      }
    });
    for (const p of q.buddhas) {
      const g = base(p);
      b.box([p.x, g + 0.12, p.z], [0.17, 0, 0], [0, 0.16, 0], [0, 0, 0.17], STONE, 0.85);
      b.tube([[p.x, g + 0.26, p.z], [p.x, g + 0.5, p.z], [p.x, g + 0.72, p.z], [p.x, g + 0.8, p.z]], [0.1, 0.095, 0.1, 0.05], 8, STONE);
      b.tube([[p.x, g + 0.78, p.z], [p.x, g + 0.87, p.z], [p.x, g + 0.98, p.z]], [0.045, 0.075, 0.015], 8, STONE);
    }
    for (const p of q.lamps) {
      const g = base(p);
      b.tube([[p.x, g, p.z], [p.x, g + 0.3, p.z]], [0.06, 0.05], 6, STONE); b.box([p.x, g + 0.36, p.z], [0.08, 0, 0], [0, 0.07, 0], [0, 0, 0.08], STONE, 0.9);
      b.tube([[p.x, g + 0.43, p.z], [p.x, g + 0.47, p.z], [p.x, g + 0.58, p.z]], [0.14, 0.13, 0.02], 8, STONE);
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

    // 山荘の字：煙突の壁の南の面、入口の右の板、トイレの札
    const put = (h: HutBox, name: string, u: number, y: number, o: number) => {
      const s = southEnd(h), cs = Math.cos(h.rot), sn = Math.sin(h.rot), v = s * (h.hd + o), m = words.getObjectByName(name)!;
      m.position.set(h.x + u * s * cs + v * sn, h.floor + y, h.z - u * s * sn + v * cs); m.rotation.y = h.rot + (s < 0 ? Math.PI : 0);
    };
    if (hut) { put(hut, 'sign', CHIM.u, 4.75, CHIM.d * 2 - 0.09); put(hut, 'plate', -0.12, 1.45, 0.05); }
    const wc = T.blds.find((h) => h.own === 'sonwc');
    if (wc) put(wc, 'wc', 0.32, 2.2, 0.05);
  }

  /** 遠くからも見える建物。near と far の両方に描く */
  function buildings(b: Buf, m: Tono, snowy: boolean) {
    solar(b, m.solar, snowy);
    if (m.hut) chimney(b, m.hut);
  }
  return {
    group, rebuild, buildings,
    setTerrain(t: Terrain) { T = t; q = t.marks?.tono ?? null; ys = []; ls = []; hide(); },
    /** 段の上と、方位盤の台の上の高さ */
    groundY(x: number, z: number): number | null {
      if (!q || !ys.length || Math.hypot(x - q.arc.x, z - q.arc.z) > 32) return null;
      const n = laneAt(q, x, z);
      if (n) { const y = ls[n.l][n.i], k = Math.min(y.length - 2, Math.floor(n.k)); return y[k] + (y[k + 1] - y[k]) * (n.k - k); }
      const d = Math.hypot(x - q.table.x, z - q.table.z);
      if (d < TABLE_TIER[0].r) return ty + TABLE_TIER[d < TABLE_TIER[1].r ? 1 : 0].h;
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

function ring(b: Buf, p: { x: number; z: number }, y: number, h: number, r: number, col: THREE.Color, k: number, n = 18) {
  const v = (i: number, d: number): V3 => [p.x + Math.sin((i / n) * Math.PI * 2) * r, y + d, p.z + Math.cos((i / n) * Math.PI * 2) * r];
  for (let i = 0; i < n; i++) { b.quad(v(i, 0), v(i + 1, 0), v(i + 1, h), v(i, h), col, k); b.tri(v(i, h), v(i + 1, h), [p.x, y + h, p.z], col, k * 1.03); }
}
