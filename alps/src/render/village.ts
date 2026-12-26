// 大倉の集落の、家のまわりと道ばた：庭の土、生垣・ブロック塀・玉石積み、庭木、電柱と電線、車や農具小屋などの小物。
// 置く所は sim/village.ts。形・寸法・色は、農家のまわりに多い物からの推定（実在の 1 軒ずつの写しではない。番号や名前は書かない）
import * as THREE from 'three';
import { heightBase, type HutBox, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { clamp, smoothstep } from '../sim/noise.ts';
import { dayOfYear, grassAt, leafAt } from '../sim/season.ts';
import { bloomOf, cropLook, kakiFruit, villageOf, V_STEP, type CropLook, type Field, type GardenTree, type Prop, type Tree, type Village } from '../sim/village.ts';
import type { Buf, V3 } from './landmarks.ts';
import { LAYER_NEAR, patchMaterial } from './shared.ts';
import { SK } from './skins.ts';

type Surf = (x: number, z: number) => number;
type Near = (x: number, z: number, m?: number) => boolean;
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const HEDGES = [C(66, 92, 48), C(56, 80, 46), C(84, 106, 54), C(74, 96, 50)], BLOCK = [C(168, 166, 158), C(150, 148, 142), C(184, 180, 168)], COBBLE = C(146, 142, 132), COPING = C(92, 95, 100), CONC = C(172, 170, 160), POLE = C(164, 162, 156);
const STEEL = C(150, 154, 158), STEEL_D = C(92, 96, 100), DARK = C(34, 34, 36), WIRE = C(38, 38, 40), GLASS = C(58, 70, 82), WHITE = C(232, 232, 228), SNOW = C(232, 236, 244), WOOD = C(124, 100, 76), BARK = C(92, 80, 68), BARK_S = C(98, 76, 70), ORANGE = C(214, 104, 40), GRASS_S = C(104, 122, 62), GRASS_D = C(150, 136, 92), LAMP = C(236, 236, 224);
const SOIL = C(128, 106, 80), GRAVEL = C(158, 152, 140), MOSS = C(88, 98, 58);

/** 20 面・80 面の玉（向きのみ） */
const ball = (det: number) => { const p = new THREE.IcosahedronGeometry(1, det).attributes.position, o: V3[] = []; for (let i = 0; i < p.count; i++) o.push([p.getX(i), p.getY(i), p.getZ(i)]); return o; };
const BALL = [ball(0), ball(1)];
/** 葉のかたまり：でこぼこの玉。下の面ほど暗い */
function blob(b: Buf, x: number, y: number, z: number, r: number, h: number, col: THREE.Color, seed: number, det: 0 | 1, rough = 0.16, snow = false) {
  const T = BALL[det], P = (q: V3): V3 => { const k = 1 + rough * 2 * (hash2(Math.round(q[0] * 50) + seed, Math.round(q[1] * 50), Math.round(q[2] * 50)) - 0.5); return [x + q[0] * r * k, y + q[1] * h * k, z + q[2] * r * k]; };
  for (let i = 0; i < T.length; i += 3) {
    const [p, q, s] = [T[i], T[i + 1], T[i + 2]], nx = Math.abs(p[0] + q[0] + s[0]), ny = p[1] + q[1] + s[1], nz = Math.abs(p[2] + q[2] + s[2]), V = [P(p), P(q), P(s)];
    const st = V.map((c): [number, number] => (Math.abs(ny) > nx && Math.abs(ny) > nz ? [c[0] - x, c[2] - z] : nx > nz ? [c[2] - z, c[1] - y] : [c[0] - x, c[1] - y]));
    b.sp(V, st, snow && ny > 1.2 ? SNOW : col, SK.hedge, (seed % 97) / 97, 0.74 + 0.1 * (ny + 1));
  }
}
const mix = (a: THREE.Color, c: THREE.Color, k: number) => a.clone().lerp(c, clamp(k, 0, 1));

export interface VillageView { group: THREE.Group; setTerrain(t: Terrain): void; far(t: Terrain, at: (x: number, z: number) => Buf): void; near(b: Buf, t: Terrain, px: number, pz: number, inNear: Near, surf: Surf): void; /** 足もとの作物とうね。動いたら作り直す */
  update(px: number, pz: number): void; setNight(k: number): void }

/** 畑の中の位置：うねを横切る向き s（整数がうねのまん中）と、うねに沿う向き u（m） */
const along = (f: Field, x: number, z: number): [number, number] => [-(x - f.x0) * f.uz + (z - f.z0) * f.ux, (x - f.x0) * f.ux + (z - f.z0) * f.uz];

/** 作物 1 株の形（根もとが原点）。葉は面を 2 つ折りにして立てる */
function plantGeo(kind: 'leaf' | 'negi' | 'low' | 'nano') {
  const P: number[] = [], N: number[] = [], K: number[] = [], I: number[] = [];
  const leaf = (a: number, r0: number, r1: number, w: number, y0: number, y1: number, y2: number, k: number) => {
    const s = Math.sin(a), c = Math.cos(a), n = P.length / 3, m = (r0 + r1) / 2;
    for (const [r, o, y, q] of [[r0, 0, y0, 0.55], [m, -w, y1, 0.95], [m, w, y1, 0.95], [r1, 0, y2, 1.1]]) { P.push(s * r + c * o, y, c * r - s * o); N.push(s * 0.35, 0.9, c * 0.35); K.push(q * k, q * k, q * k); }
    I.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  };
  if (kind === 'leaf') { for (let i = 0; i < 8; i++) leaf(i * 0.785 + 0.2, 0.02, 0.24 + 0.03 * (i % 3), 0.1, 0.02, 0.13, 0.1 + 0.05 * (i % 2), 1); for (let i = 0; i < 5; i++) leaf(i * 1.257, 0, 0.12, 0.08, 0.06, 0.2, 0.22, 1.14); }
  else if (kind === 'negi') for (let i = 0; i < 7; i++) { const a = i * 2.4; leaf(a, 0.01, 0.06 + 0.02 * (i % 3), 0.014, 0, 0.55, 1 - 0.08 * (i % 3), 1); }
  else if (kind === 'low') for (let i = 0; i < 11; i++) { const a = i * 2.4, r = 0.12 + 0.03 * i; leaf(a, r * 0.4, r + 0.13, 0.11, 0.45, 0.95 - 0.05 * i, 0.72 - 0.05 * i, 0.9 + 0.03 * (i % 5)); }
  else { for (let i = 0; i < 5; i++) leaf(i * 1.257, 0.01, 0.17, 0.05, 0.05, 0.3, 0.32, 0.5); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.04 + 0.02 * i; leaf(a, r - 0.04, r + 0.05, 0.05, 0.86, 1 - 0.02 * i, 0.9, 1.05); } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I);
  return g;
}

export function createVillageView(): VillageView {
  const group = new THREE.Group();
  const yardMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), { key: 'vil-yard', fresh: 0.95, wet: 0.7, skin: true, glow: { value: 0 } });
  const yard = new THREE.Mesh(new THREE.BufferGeometry(), yardMat);
  yard.layers.set(LAYER_NEAR); yard.receiveShadow = true; yard.frustumCulled = false; yard.renderOrder = -2;
  // 街灯の下の明かり
  const poolMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  const pool = new THREE.Mesh(new THREE.BufferGeometry(), poolMat);
  pool.layers.set(LAYER_NEAR); pool.frustumCulled = false; pool.renderOrder = 2;
  group.add(yard, pool);
  // 足もとの畑：うねの盛り上がりと、作物の株
  const ridge = new THREE.Mesh(new THREE.BufferGeometry(), patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'vil-ridge', fresh: 0.95, wet: 0.7, skin: true, glow: { value: 0 } }));
  ridge.layers.set(LAYER_NEAR); ridge.receiveShadow = true; ridge.frustumCulled = false; group.add(ridge);
  const PLANTS = ['leaf', 'negi', 'low', 'nano'] as const, MAXP = 2600, plantMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { key: 'vil-plant' });
  const plants = PLANTS.map((k) => { const m = new THREE.InstancedMesh(plantGeo(k), plantMat, MAXP); m.setColorAt(0, WHITE); m.count = 0; m.visible = false; m.layers.set(LAYER_NEAR); m.frustumCulled = false; m.receiveShadow = true; group.add(m); return m; });
  let T0: Terrain | null = null, T: Terrain | null = null, S: Surf | null = null, NR: Near | null = null, cx = 1e9, cz = 1e9;
  const clear = () => { yard.visible = pool.visible = ridge.visible = false; for (const m of plants) m.visible = false; T = null; };
  clear();
  let lamps = false;

  const snowy = (t: Terrain, x: number, z: number) => t.snow[clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1)] > 0.2;

  /** 短い草の色：冬は枯れた薄茶 */
  let turf = GRASS_S;
  const setTurf = (t: Terrain) => { const g = grassAt(t.season, 290); turf = mix(GRASS_S, GRASS_D, Math.max(1 - g.green, 0.45 * g.turn, 0.85 * g.dead)); };

  // ---------------------------------------------------------------- 囲い
  function fence(b: Buf, v: Village, i: number, lod: 0 | 1, surf: Surf, snow: boolean) {
    const f = v.fences[i], seed = v.lots[f.lot].seed, r = (k: number) => hash2(seed, 74, k), step = f.kind === 'block' ? 2.4 : lod ? 0.9 : 3, P = [f.pts[0]];
    let acc = 0;
    for (let k = 1; k < f.pts.length; k++) { acc += Math.hypot(f.pts[k].x - f.pts[k - 1].x, f.pts[k].z - f.pts[k - 1].z); if (acc >= step - 0.02 || k === f.pts.length - 1) { P.push(f.pts[k]); acc = 0; } }
    // 向き：点ごとに、前後の向きの平均
    const N = P.map((_, k) => { const a = P[Math.max(0, k - 1)], c = P[Math.min(P.length - 1, k + 1)], l = Math.hypot(c.x - a.x, c.z - a.z) || 1; return { x: -(c.z - a.z) / l, z: (c.x - a.x) / l }; });
    const at = (k: number, o: number, y: number): V3 => [P[k].x + N[k].x * o, y, P[k].z + N[k].z * o], G = P.map((p) => surf(p.x, p.z));
    let s = 0;
    if (f.kind === 'block') {
      const col = BLOCK[Math.floor(r(1) * 3)], w = 0.075, tile = r(2) < 0.5, rows = Math.round(f.h / 0.2) * 0.2;
      for (let k = 1; k < P.length; k++) {
        const L = Math.hypot(P[k].x - P[k - 1].x, P[k].z - P[k - 1].z), y0 = Math.min(G[k], G[k - 1]) - 0.35, y1 = (G[k] + G[k - 1]) / 2 + rows, h = y1 - y0;
        for (const o of [-w, w]) b.sq(at(k - 1, o, y0), at(k - 1, o, y1), at(k, o, y1), at(k, o, y0), col, lod ? SK.block : 0, s, -h, s + L, 0);
        b.quad(at(k - 1, -w, y1), at(k - 1, w, y1), at(k, w, y1), at(k, -w, y1), snow ? SNOW : col);
        if (lod) {
          for (const q of [k - 1, k]) b.sq(at(q, -w, y0), at(q, -w, y1), at(q, w, y1), at(q, w, y0), col, SK.block, 0, -h, 0.15, 0, 0, 0.9);
          // 笠木：瓦か、コンクリートの板。断面は低い山形
          const cw = tile ? 0.15 : 0.11, ch = tile ? 0.09 : 0.05, cc = snow ? SNOW : tile ? COPING : col;
          for (const q of [-1, 1]) { b.sq(at(k - 1, q * cw, y1), at(k - 1, 0, y1 + ch), at(k, 0, y1 + ch), at(k, q * cw, y1), cc, snow ? 0 : tile ? SK.kawara : SK.conc, s, 0, s + L, 0.2); b.quad(at(k - 1, q * cw, y1 - 0.04), at(k - 1, q * cw, y1), at(k, q * cw, y1), at(k, q * cw, y1 - 0.04), cc, 0.8); }
          // 透かし穴：上から 2 段目に、1 つ
          if (L > 1.4 && rows > 1.1) { const c = (o: number, u: number, y: number): V3 => { const a = at(k - 1, o, y), e = at(k, o, y); return [a[0] + (e[0] - a[0]) * u, y, a[2] + (e[2] - a[2]) * u]; }, u0 = 0.5 - 0.17 / L, u1 = 0.5 + 0.17 / L; for (const o of [-w - 0.004, w + 0.004]) for (const [e0, e1] of [[u0, 0.5 - 0.02 / L], [0.5 + 0.02 / L, u1]]) b.quad(c(o, e0, y1 - 0.36), c(o, e0, y1 - 0.24), c(o, e1, y1 - 0.24), c(o, e1, y1 - 0.36), DARK, 1.6); }
        }
        s += L;
      }
      return;
    }
    const hedge = f.kind === 'hedge', col = hedge ? HEDGES[Math.floor(r(1) * 4)] : COBBLE, wd = hedge ? 0.3 : 0.26, sk = lod ? (hedge ? SK.hedge : SK.stone) : 0;
    // 断面：生垣は角の丸い四角、石積みは上へ少し細い
    const S: [number, number][] = hedge ? [[-0.9, 0], [-1.1, 0.5], [-0.92, 0.93], [0, 1], [0.92, 0.93], [1.1, 0.5], [0.9, 0]] : lod ? [[-1.15, 0], [-0.85, 1], [0.85, 1], [1.15, 0]] : [[-1, 0], [-1, 1], [1, 1], [1, 0]];
    const J = (k: number, m: number, q: number) => (lod ? (hash2(seed + k, m, 60 + q) - 0.5) * (hedge ? 0.11 : 0.07) : 0);
    const V = (k: number, m: number): V3 => { const [o, u] = S[m]; return at(k, o * wd + J(k, m, 0), u ? G[k] + u * f.h + J(k, m, 1) : G[k] - 0.3); };
    for (let k = 1; k < P.length; k++) {
      const L = Math.hypot(P[k].x - P[k - 1].x, P[k].z - P[k - 1].z);
      let tt = 0;
      for (let m = 1; m < S.length; m++) { const h = Math.hypot((S[m][0] - S[m - 1][0]) * wd, (S[m][1] - S[m - 1][1]) * f.h), up = Math.abs(S[m][0] + S[m - 1][0]) < (hedge ? 1 : 0.1); b.sq(V(k - 1, m - 1), V(k - 1, m), V(k, m), V(k, m - 1), snow && up ? SNOW : !hedge && up ? turf : col, !hedge && up ? 0 : sk, s, tt, s + L, tt + h, r(3), hedge ? (up ? 1.12 : 0.92) : 1); tt += h; }
      s += L;
    }
    for (const k of [0, P.length - 1]) b.sp(S.map((_, m) => V(k, m)), S.map(([o, u]): [number, number] => [o * wd, u * f.h]), col, sk, r(3), 0.88);
    // 石積みの上の、低い植えこみ（ツツジなど）
    if (!hedge && lod && r(4) < 0.6) for (let k = 0; k < P.length; k++) if (hash2(seed + k, 5, 61) < 0.5) blob(b, P[k].x, G[k] + f.h + 0.12, P[k].z, 0.34, 0.3, HEDGES[1], seed + k, 0, 0.2, snow);
  }

  // ---------------------------------------------------------------- 庭木
  const LEAF: Record<GardenTree, [THREE.Color, THREE.Color]> = { ball: [C(58, 82, 44), C(58, 82, 44)], kaki: [C(88, 116, 48), C(184, 98, 54)], ume: [C(92, 118, 56), C(176, 152, 66)], sakura: [C(82, 112, 54), C(178, 84, 48)], momo: [C(98, 128, 58), C(182, 146, 60)] };
  const PETAL: Record<string, THREE.Color[]> = { ume: [C(244, 238, 234), C(236, 158, 178), C(248, 244, 240)], sakura: [C(246, 224, 230)], momo: [C(232, 92, 130), C(244, 168, 190), C(214, 62, 92)] };
  function tree(b: Buf, t: Terrain, q: Tree, lod: 0 | 1, y: number, snow: boolean) {
    const r = (k: number) => hash2(q.seed, 77, k), se = t.season, doy = dayOfYear(se.month, se.day), det = lod;
    if (q.kind === 'ball') {
      const col = mix(HEDGES[Math.floor(r(1) * 4)], C(48, 66, 40), 0.3);
      if (q.h > 2.1 && r(2) < 0.7) { // 玉散らし：曲がった幹に、平たい玉を 4〜6 つ
        const n = 4 + Math.floor(r(3) * 3), bend = (u: number): V3 => [q.x + Math.sin(u * 4 + r(4) * 6) * 0.2, y + u * q.h * 0.92, q.z + Math.cos(u * 3.4 + r(5) * 6) * 0.2];
        if (lod) b.tube([bend(-0.05), bend(0.3), bend(0.6), bend(0.92)], [0.11, 0.09, 0.07, 0.04], 5, BARK);
        for (let i = 0; i < n; i++) { const u = 0.36 + (0.64 * i) / (n - 1), a = i * 2.4 + r(6) * 6, o = i === n - 1 ? 0 : q.r * (0.62 - 0.3 * u), p = bend(u), rr = q.r * (0.62 - 0.2 * u); if (lod) b.bar([p[0], p[1] - 0.12, p[2]], [p[0] + Math.sin(a) * o, p[1] - 0.05, p[2] + Math.cos(a) * o], 0.03, BARK); blob(b, p[0] + Math.sin(a) * o, p[1], p[2] + Math.cos(a) * o, rr, rr * 0.55, col, q.seed + i, det, 0.1, snow); }
      } else { if (lod) b.bar([q.x, y - 0.2, q.z], [q.x, y + q.h * 0.4, q.z], 0.06, BARK); blob(b, q.x, y + q.h * 0.56, q.z, q.r, q.h * 0.46, col, q.seed, det, 0.09, snow); }
      return;
    }
    const lf = leafAt(se, y, { fall: q.kind === 'kaki' ? 420 : 560 }), bl = bloomOf(q.kind, doy), leaf = Math.min(lf.leaf, 1 - bl), bark = q.kind === 'sakura' ? BARK_S : BARK;
    // 幹と枝
    const fork = q.kind === 'momo' ? 0.22 : 0.3, n = lod ? 6 : 0, tips: V3[] = [], top: V3 = [q.x + (r(1) - 0.5) * 0.3, y + q.h * fork, q.z + (r(2) - 0.5) * 0.3], w = q.h * 0.02 + 0.03;
    if (lod) b.tube([[q.x, y - 0.2, q.z], top], [w * 1.25, w], 6, bark); else b.bar([q.x, y - 0.2, q.z], [q.x, y + q.h * 0.6, q.z], w, bark);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047 + r(10 + i) * 0.7, up = i % 2 ? 0.92 : 0.68, sp = q.kind === 'momo' ? 0.55 : i % 2 ? 0.45 : 0.85, e: V3 = [q.x + Math.sin(a) * q.r * sp, y + q.h * (up + 0.08 * (r(20 + i) - 0.5)), q.z + Math.cos(a) * q.r * sp], m: V3 = [(top[0] * 0.45 + e[0] * 0.55), (top[1] * 0.6 + e[1] * 0.4), (top[2] * 0.45 + e[2] * 0.55)];
      tips.push(e);
      if (i < n) { b.tube([top, m, e], [w * 0.62, w * 0.42, w * 0.12], 4, bark); if (leaf < 0.6) for (let k = 0; k < 5; k++) { const u = 0.35 + 0.13 * k, a2 = a + (k % 2 ? 1 : -1) * (0.7 + 0.4 * r(30 + i * 5 + k)), l = q.r * (0.42 - 0.04 * k), o: V3 = [m[0] + (e[0] - m[0]) * u, m[1] + (e[1] - m[1]) * u, m[2] + (e[2] - m[2]) * u]; b.bar(o, [o[0] + Math.sin(a2) * l, o[1] + l * (0.5 + 0.5 * r(60 + k)), o[2] + Math.cos(a2) * l], w * 0.13, bark); } }
    }
    const k0 = Math.max(leaf, bl);
    if (k0 > 0.12) {
      const pet = PETAL[q.kind], col = bl > leaf && pet ? pet[Math.floor(r(3) * pet.length)] : mix(mix(LEAF[q.kind][0], LEAF[q.kind][1], lf.turn), C(150, 176, 76), 0.5 * lf.young * (1 - lf.turn)), thin = 0.55 + 0.45 * k0, nb = lod ? 15 : 2;
      for (let i = 0; i < nb; i++) {
        const e = i < 6 && lod ? tips[i] : ([q.x + Math.sin(i * 2.4) * q.r * (0.25 + 0.4 * r(40 + i)), y + q.h * (0.52 + 0.13 * (i % 4)), q.z + Math.cos(i * 2.4) * q.r * (0.25 + 0.4 * r(50 + i))] as V3), rr = (lod ? 0.36 : 0.85) * q.r * thin * (0.85 + 0.3 * r(60 + i));
        blob(b, e[0], e[1] - rr * 0.1, e[2], rr, rr * 0.8, col, q.seed + i * 7, det, 0.24);
      }
    }
    // 柿の実：葉が落ちたあとも、枝先に残る
    if (q.kind === 'kaki' && lod) { const f = kakiFruit(doy); if (f > 0) for (let i = 0; i < 30 * f; i++) { const e = tips[i % 6], u = 0.55 + 0.5 * r(80 + i), x = top[0] + (e[0] - top[0]) * u + (r(120 + i) - 0.5) * 0.7, z = top[2] + (e[2] - top[2]) * u + (r(160 + i) - 0.5) * 0.7, yy = top[1] + (e[1] - top[1]) * u - 0.1 + 0.25 * r(200 + i); b.box([x, yy, z], [0.04, 0, 0.018], [0, 0.036, 0], [-0.018, 0, 0.04], C(222, 112, 36), 0.9 + 0.2 * r(i), true); } }
  }

  // ---------------------------------------------------------------- 電柱と電線
  const HI = 9.35, LO = 7.1, TEL = 6.6;
  function pole(b: Buf, v: Village, i: number, lod: 0 | 1, surf: Surf) {
    const p = v.poles[i], y = surf(p.x, p.z), nx = -p.dz, nz = p.dx, X = (o: number, h: number, f = 0): V3 => [p.x + nx * o + p.dx * f, y + h, p.z + nz * o + p.dz * f];
    if (!lod) { b.bar(X(0, -0.5), X(0, 10), 0.13, POLE); b.bar(X(-0.8, HI), X(0.8, HI), 0.06, STEEL_D); return; }
    b.tube([X(0, -0.5), X(0, 5), X(0, 10)], [0.17, 0.14, 0.105], 9, POLE); b.box(X(0, 10), [0.09, 0, 0], [0, 0.02, 0], [0, 0, 0.09], POLE, 0.8);
    for (const [h, w] of [[HI, 0.85], [HI - 0.75, 0.6]]) { b.bar(X(-w, h - 0.12, 0.13), X(w, h - 0.12, 0.13), 0.04, STEEL); for (const o of h === HI ? [-0.75, 0.05, 0.75] : [-0.5, 0.5]) { b.bar(X(o, h - 0.1, 0.13), X(o, h, 0.13), 0.045, WHITE); } }
    for (const o of [-0.45, 0.45]) b.bar(X(o, HI - 0.14, 0.13), X(0, HI - 0.5, 0.11), 0.015, STEEL);
    for (const h of [LO, TEL]) b.bar(X(0, h, 0.1), X(0, h, 0.2), 0.035, STEEL_D);
    for (let k = 0; k < 9; k++) b.bar(X(k % 2 ? -0.14 : 0.14, 2 + k * 0.45), X(k % 2 ? -0.3 : 0.3, 2 + k * 0.45), 0.012, STEEL_D); // 足場ボルト
    if (p.trans) { const c = X(-0.42, 7.95); b.tube([[c[0], c[1] - 0.42, c[2]], [c[0], c[1] + 0.36, c[2]]], [0.25, 0.25], 10, C(178, 180, 178)); b.tube([[c[0], c[1] + 0.36, c[2]], [c[0], c[1] + 0.44, c[2]]], [0.26, 0.08], 10, STEEL); b.bar(X(-0.18, 7.75), X(0, 7.75), 0.04, STEEL_D); b.bar(X(-0.18, 8.15), X(0, 8.15), 0.04, STEEL_D); for (const o of [-0.1, 0.1]) b.bar([c[0] + p.dx * o, c[1] + 0.42, c[2] + p.dz * o], [c[0] + p.dx * o, c[1] + 0.6, c[2] + p.dz * o], 0.03, WHITE); }
    if (p.lamp) { const s = i + 1 < v.poles.length || i === 0 ? side(v, i) : 1; b.bar(X(0, 5.1), X(s * 0.95, 5.35), 0.022, STEEL_D); const c = X(s * 1.12, 5.33); b.box(c, [nx * 0.26, 0, nz * 0.26], [0, 0.045, 0], [p.dx * 0.09, 0, p.dz * 0.09], LAMP, 0.95, true); b.quad([c[0] - nx * 0.24 - p.dx * 0.08, c[1] - 0.05, c[2] - nz * 0.24 - p.dz * 0.08], [c[0] + nx * 0.24 - p.dx * 0.08, c[1] - 0.05, c[2] + nz * 0.24 - p.dz * 0.08], [c[0] + nx * 0.24 + p.dx * 0.08, c[1] - 0.05, c[2] + nz * 0.24 + p.dz * 0.08], [c[0] - nx * 0.24 + p.dx * 0.08, c[1] - 0.05, c[2] - nz * 0.24 + p.dz * 0.08], LAMP, 1, 1.6); }
  }
  /** 道のある側（+1 は線の向きの右手） */
  const side = (v: Village, i: number) => { const p = v.poles[i], D = (s: number) => { const x = p.x - p.dz * s * 1.6, z = p.z + p.dx * s * 1.6, k = Math.round((z - v.z0) / V_STEP) * v.nx + Math.round((x - v.x0) / V_STEP); return v.road[k]; }; return D(1) < D(-1) ? 1 : -1; };
  function line(b: Buf, a: V3, c: V3, sag: number, r: number, n = 9) {
    const l = Math.hypot(c[0] - a[0], c[2] - a[2]) || 1, sx = -(c[2] - a[2]) / l * r, sz = (c[0] - a[0]) / l * r, at = (u: number): V3 => [a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u - sag * 4 * u * (1 - u), a[2] + (c[2] - a[2]) * u];
    for (let k = 0; k < n; k++) { const p = at(k / n), q = at((k + 1) / n); b.quad([p[0], p[1] - r, p[2]], [p[0], p[1] + r, p[2]], [q[0], q[1] + r, q[2]], [q[0], q[1] - r, q[2]], WIRE); b.quad([p[0] - sx, p[1], p[2] - sz], [p[0] + sx, p[1], p[2] + sz], [q[0] + sx, q[1], q[2] + sz], [q[0] - sx, q[1], q[2] - sz], WIRE); }
  }
  function wires(b: Buf, v: Village, i: number, surf: Surf, d: number) {
    // 遠くで点線にならないよう、離れるほど少し太く
    const w = Math.max(0, d - 20) * 0.00022;
    const p = v.poles[i - 1], q = v.poles[i], y0 = surf(p.x, p.z), y1 = surf(q.x, q.z), A = (o: number, h: number): V3 => [p.x - p.dz * o, y0 + h, p.z + p.dx * o], B = (o: number, h: number): V3 => [q.x - q.dz * o, y1 + h, q.z + q.dx * o];
    for (const o of [-0.75, 0.05, 0.75]) line(b, A(o, HI), B(o, HI), 0.42, 0.011 + w);
    line(b, A(0, LO), B(0, LO), 0.45, 0.016 + w); line(b, A(0, TEL), B(0, TEL), 0.5, 0.02 + w);
  }

  // ---------------------------------------------------------------- 小物
  const KEI = [C(232, 232, 230), C(188, 194, 200), C(128, 150, 168), C(96, 62, 58), C(150, 170, 150)];
  function prop(b: Buf, q: Prop, surf: Surf, snow: boolean, det: boolean) {
    const sx = Math.cos(q.yaw), sz = -Math.sin(q.yaw), fx = Math.sin(q.yaw), fz = Math.cos(q.yaw), y = surf(q.x, q.z), r = (k: number) => hash2(q.seed, 78, k);
    const P = (u: number, h: number, v: number): V3 => [q.x + sx * u + fx * v, y + h, q.z + sz * u + fz * v];
    const box = (u: number, h: number, v: number, hu: number, hh: number, hv: number, c: THREE.Color, k = 1, under = false) => b.box(P(u, h, v), [sx * hu, 0, sz * hu], [0, hh, 0], [fx * hv, 0, fz * hv], c, k, under);
    if (q.kind === 'truck' || q.kind === 'kei') {
      const truck = q.kind === 'truck', col = truck ? (r(1) < 0.8 ? WHITE : KEI[1]) : KEI[Math.floor(r(1) * KEI.length)], cap = snow ? SNOW : col;
      for (const u of [-0.62, 0.62]) for (const v of [-1.05, 1.15]) { const c = P(u, 0.27, v), a: V3 = [c[0] - sx * 0.07, c[1], c[2] - sz * 0.07], e: V3 = [c[0] + sx * 0.07, c[1], c[2] + sz * 0.07]; const n = 10; for (let k = 0; k < n; k++) { const w = (m: number, o: V3, rr: number): V3 => { const g = (m / n) * 6.283; return [o[0] + fx * Math.cos(g) * rr, o[1] + Math.sin(g) * rr, o[2] + fz * Math.cos(g) * rr]; }; b.quad(w(k, a, 0.27), w(k, e, 0.27), w(k + 1, e, 0.27), w(k + 1, a, 0.27), DARK); const o = u > 0 ? e : a; b.tri(w(k, o, 0.27), w(k + 1, o, 0.27), o, DARK, 1.3); b.tri(w(k, o, 0.17), w(k + 1, o, 0.17), [o[0] + sx * Math.sign(u) * 0.01, o[1], o[2] + sz * Math.sign(u) * 0.01], STEEL); } }
      // 横から見た外形を、幅いっぱいに押し出す
      const body = (S: [number, number][], hw: number, c: THREE.Color) => { for (const s of [-1, 1]) b.sp(S.map(([v, h]) => P(s * hw, h, v)), S.map(() => [0, 0]), c, 0, 0, 1); for (let k = 0; k < S.length; k++) { const a = S[k], e = S[(k + 1) % S.length]; b.quad(P(-hw, a[1], a[0]), P(hw, a[1], a[0]), P(hw, e[1], e[0]), P(-hw, e[1], e[0]), Math.abs(a[1] - e[1]) < 0.12 && a[1] > 1.4 ? cap : c); } };
      const pane = (s: number, V: [number, number][], hw: number) => b.sp(V.map(([v, h]) => P(s * (hw + 0.006), h, v)), V.map(() => [0, 0]), GLASS, 0);
      if (truck) {
        body([[0.55, 0.42], [1.68, 0.42], [1.7, 0.9], [1.32, 1.72], [0.62, 1.76], [0.55, 1.7]], 0.72, col);
        for (const s of [-1, 1]) pane(s, [[0.72, 1.02], [1.5, 1.02], [1.24, 1.6], [0.72, 1.63]], 0.72);
        b.quad(P(-0.62, 0.98, 1.675), P(-0.6, 1.64, 1.37), P(0.6, 1.64, 1.37), P(0.62, 0.98, 1.675), GLASS); b.quad(P(-0.5, 1.15, 0.545), P(-0.5, 1.6, 0.555), P(0.5, 1.6, 0.555), P(0.5, 1.15, 0.545), GLASS);
        box(0, 0.62, -0.6, 0.7, 0.05, 1.1, snow ? SNOW : STEEL, 0.9, true); box(0, 0.45, -0.5, 0.35, 0.12, 1.1, DARK);
        for (const s of [-0.7, 0.7]) box(s, 0.78, -0.6, 0.02, 0.15, 1.1, col); box(0, 0.78, -1.68, 0.7, 0.15, 0.02, col); box(0, 0.92, 0.48, 0.7, 0.29, 0.02, col);
      } else {
        body([[-1.66, 0.36], [1.68, 0.36], [1.7, 0.86], [1.25, 0.98], [0.82, 1.62], [-1.45, 1.68], [-1.66, 0.98]], 0.72, col);
        for (const s of [-1, 1]) { pane(s, [[-0.25, 1.0], [1.02, 1.0], [0.68, 1.54], [-0.25, 1.57]], 0.72); pane(s, [[-1.45, 1.0], [-0.33, 1.0], [-0.33, 1.57], [-1.36, 1.58]], 0.72); }
        b.quad(P(-0.62, 1.02, 1.232), P(-0.6, 1.56, 0.87), P(0.6, 1.56, 0.87), P(0.62, 1.02, 1.232), GLASS); b.quad(P(-0.58, 1.04, -1.655), P(-0.56, 1.55, -1.505), P(0.56, 1.55, -1.505), P(0.58, 1.04, -1.655), GLASS);
      }
      for (const s of [-0.55, 0.55]) { box(s, truck ? 0.72 : 0.7, 1.69, 0.12, 0.07, 0.02, C(214, 218, 220)); box(s * 1.12, 0.74, truck ? -1.7 : -1.66, 0.07, 0.1, 0.02, C(150, 34, 30)); }
      box(0, 0.42, 1.7, 0.7, 0.08, 0.03, truck ? STEEL_D : col, 0.9);
      return;
    }
    if (q.kind === 'hut') {
      // 鋼板の物置（農具小屋）：前へ少し下がる屋根、引き戸
      const w = 0.9 + 0.3 * r(1), d = 0.65 + 0.2 * r(2), h = 1.85, col = [C(196, 192, 178), C(122, 104, 84), C(150, 160, 150), C(176, 170, 160)][Math.floor(r(3) * 4)];
      const V = (u: number, hh: number, v: number) => P(u * w, hh, v * d), K = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
      for (let k = 0; k < 4; k++) { const [a, c] = K[k], [e, g] = K[(k + 1) % 4], L = k & 1 ? 2 * d : 2 * w; b.sq(V(a, -0.2, c), V(a, h + (c < 0 ? 0.1 : 0), c), V(e, h + (g < 0 ? 0.1 : 0), g), V(e, -0.2, g), col, k ? SK.wave : SK.shutter, 0, 0, L, h, 0.12); }
      b.sq(V(-1.1, h + 0.0, 1.18), V(-1.1, h + 0.16, -1.12), V(1.1, h + 0.16, -1.12), V(1.1, h + 0.0, 1.18), snow ? SNOW : col, snow ? 0 : SK.wave, 0, 0, 2 * w, 2 * d, 0.3, 0.86);
      b.quad(V(-1.1, h - 0.07, 1.18), V(-1.1, h, 1.18), V(1.1, h, 1.18), V(1.1, h - 0.07, 1.18), col, 0.7);
      return;
    }
    if (q.kind === 'mirror') {
      b.tube([P(0, -0.3, 0), P(0, 2.95, 0)], [0.04, 0.04], 7, ORANGE);
      const disc = (rr: number, o: number, c: THREE.Color, k: number) => { const n = 18; for (let i = 0; i < n; i++) { const g = (m: number): V3 => P(Math.cos((m / n) * 6.283) * rr, 2.6 + Math.sin((m / n) * 6.283) * rr, o); b.tri(g(i), g(i + 1), P(0, 2.6, o + (c === ORANGE ? 0 : 0.05)), c, k); } };
      disc(0.36, 0.05, ORANGE, 1); disc(0.31, 0.06, C(142, 160, 172), 1); disc(0.36, 0.045, C(196, 120, 60), 0.8);
      b.quad(P(-0.3, 2.86, 0.02), P(-0.26, 3.02, 0.2), P(0.26, 3.02, 0.2), P(0.3, 2.86, 0.02), ORANGE, 0.9);
      return;
    }
    if (!det) return;
    if (q.kind === 'dry') { // 物干し台：両わきの支柱に、さお 2 本
      for (const u of [-1.15, 1.15]) { b.bar(P(u, 0.05, 0), P(u, 1.72, 0), 0.02, STEEL); box(u, 0.05, 0, 0.2, 0.06, 0.2, CONC, 0.95); b.bar(P(u, 1.55, -0.3), P(u, 1.68, 0.3), 0.012, STEEL); }
      for (const [v, h] of [[-0.22, 1.6], [0.22, 1.7]]) b.bar(P(-1.45, h, v), P(1.45, h, v), 0.016, v > 0 ? C(150, 172, 190) : STEEL);
    } else if (q.kind === 'wood') { // 薪：木口の丸が見える山と、上のトタン
      const w = 0.8 + 0.5 * r(1), h = 0.7 + 0.5 * r(2), d = 0.2;
      for (const s of [-1, 1]) b.sq(P(-w, -0.05, s * d), P(-w, h, s * d), P(w, h, s * d), P(w, -0.05, s * d), C(164, 132, 94), SK.stone, 0, 0, 6 * w, 3 * h);
      for (const s of [-1, 1]) b.sq(P(s * w, -0.05, -d), P(s * w, h, -d), P(s * w, h, d), P(s * w, -0.05, d), WOOD, SK.board, 0, 0, 2 * d, h);
      b.sq(P(-w - 0.1, h + 0.02, d + 0.12), P(-w - 0.1, h + 0.1, -d - 0.1), P(w + 0.1, h + 0.1, -d - 0.1), P(w + 0.1, h + 0.02, d + 0.12), snow ? SNOW : C(128, 142, 150), snow ? 0 : SK.wave, 0, 0, 2 * w, 0.6, 0.55);
    } else if (q.kind === 'bags') { // 肥料の袋（字は書かない）
      const n = 2 + Math.floor(r(1) * 4), c = [C(224, 222, 210), C(206, 214, 196), C(214, 200, 150)][Math.floor(r(2) * 3)];
      for (let i = 0; i < n; i++) { const a = (r(5 + i) - 0.5) * 0.3, u = i % 2 ? 0.36 : -0.3; b.box(P(u, 0.07 + 0.13 * Math.floor(i / 2), a * 0.3), [sx * 0.3, 0, sz * 0.3], [0, 0.065, 0], [fx * 0.2, 0, fz * 0.2], c, 0.94 + 0.1 * r(9 + i)); }
    } else if (q.kind === 'stakes') { for (let i = 0; i < 11; i++) { const o = (r(i) - 0.5) * 0.35, h = 0.03 + 0.045 * (i % 4), a = (r(20 + i) - 0.5) * 0.25; b.bar(P(o - a, h, -0.95), P(o + a, h + 0.02, 0.95), 0.012, i % 3 ? C(86, 128, 84) : C(170, 150, 104)); } }
    else if (q.kind === 'sheet') { blob(b, q.x, y + 0.12, q.z, 0.75, 0.32, C(56, 104, 168), q.seed, 1, 0.22, snow); for (const [u, v] of [[-0.6, 0.3], [0.55, -0.35], [0.1, 0.62]]) box(u, 0.12, v, 0.2, 0.1, 0.1, BLOCK[0]); }
  }

  // ---------------------------------------------------------------- 庭の地面と、門から玄関への道
  function yards(v: Village, t: Terrain, px: number, pz: number, inNear: Near, surf: Surf) {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], skin: number[] = [], idx: number[] = [], id = new Map<number, number>(), R = 300, c = new THREE.Color(), L = v.lots.map((l) => ({ l, c: Math.cos(l.home.rot), s: Math.sin(l.home.rot) }));
    const i0 = Math.max(1, Math.floor((px - R - v.x0) / V_STEP)), i1 = Math.min(v.nx - 2, Math.ceil((px + R - v.x0) / V_STEP)), j0 = Math.max(1, Math.floor((pz - R - v.z0) / V_STEP)), j1 = Math.min(v.nz - 2, Math.ceil((pz + R - v.z0) / V_STEP));
    const put = (k: number) => {
      let q = id.get(k);
      if (q !== undefined) return q;
      const x = v.x0 + (k % v.nx) * V_STEP, z = v.z0 + Math.floor(k / v.nx) * V_STEP, y = surf(x, z), e = 1.5, gx = (surf(x + e, z) - surf(x - e, z)) / (2 * e), gz = (surf(x, z + e) - surf(x, z - e)) / (2 * e), g = Math.hypot(gx, 1, gz);
      const o = v.own[k], l = o >= 0 ? L[o].l : null, m = 0.5 + 0.5 * t.noiseB(x / 3.3, z / 3.3), gr = l ? l.gravel : 0;
      // 家の北の日かげは苔。庭のまん中は踏まれた土か砂利、ふちに短い草
      const shade = l ? smoothstep(3.2, 0.8, v.bld[k]) * smoothstep(0.5, 3, l.home.z - Math.min(l.home.hw, l.home.hd) * 0.6 - z) : 0;
      c.copy(SOIL).lerp(GRAVEL, gr).lerp(MOSS, clamp(0.75 * shade + 0.5 * smoothstep(0.62, 0.9, m) * (1 - gr), 0, 0.85)).multiplyScalar(0.92 + 0.14 * m);
      q = pos.length / 3; id.set(k, q);
      pos.push(x, y + 0.012, z); nor.push(-gx / g, 1 / g, -gz / g); col.push(c.r, c.g, c.b, v.yard[k]); skin.push(SK.yard, x - v.x0, z - v.z0, gr);
      return q;
    };
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const k = j * v.nx + i, a = v.yard;
      if (a[k] + a[k + 1] + a[k + v.nx] + a[k + v.nx + 1] < 0.03) continue;
      const x = v.x0 + i * V_STEP, z = v.z0 + j * V_STEP;
      if (!inNear(x, z, 4) || snowy(t, x, z)) continue;
      const q = [put(k), put(k + 1), put(k + v.nx), put(k + v.nx + 1)], odd = (Math.floor(Math.round(x / V_STEP) / 2) + Math.floor(Math.round(z / V_STEP) / 2)) & 1;
      if (odd) idx.push(q[0], q[2], q[1], q[1], q[2], q[3]); else idx.push(q[0], q[2], q[3], q[0], q[3], q[1]);
    }
    // 畑：うねの向きに沿った模様。ふちは草の土手へ溶かす
    const doy = dayOfYear(t.season.month, t.season.day), PAL = { none: 1, low: 1, bean: 1, leaf: 1, negi: 2, nano: 3, dead: 4 };
    for (const f of v.fields) {
      if (f.crop === 'grass' || Math.max(f.x0 - px, px - f.x1) > R || Math.max(f.z0 - pz, pz - f.z1) > R) continue;
      const c0 = cropLook(f.crop, f.id, doy), a0 = Math.floor((f.x0 - v.x0) / V_STEP) - 1, a1 = Math.ceil((f.x1 - v.x0) / V_STEP) + 1, d0 = Math.floor((f.z0 - v.z0) / V_STEP) - 1, d1 = Math.ceil((f.z1 - v.z0) / V_STEP) + 1, W = a1 - a0 + 1, b0 = pos.length / 3, al: number[] = [], w = PAL[c0.kind] + Math.min(0.95, c0.cover * (c0.stake ? 0.35 : 1)), so = C(...c0.soil);
      for (let j = d0; j <= d1; j++) for (let i = a0; i <= a1; i++) {
        const x = v.x0 + i * V_STEP, z = v.z0 + j * V_STEP, y = surf(x, z), e = 1.5, gx = (surf(x + e, z) - surf(x - e, z)) / (2 * e), gz = (surf(x, z + e) - surf(x, z - e)) / (2 * e), g = Math.hypot(gx, 1, gz), k = j * v.nx + i, ins = v.field[k] === f.id ? v.inside[k] : -2, m = 0.93 + 0.14 * t.noiseA(x / 7, z / 7);
        const A = inNear(x, z, 4) && !snowy(t, x, z) ? smoothstep(-0.5, 0.9, ins) * smoothstep(0.2, 0.9, v.road[k]) * (v.bld[k] < 1 ? 0 : 1) : 0;
        al.push(A); pos.push(x, y + 0.014, z); nor.push(-gx / g, 1 / g, -gz / g); col.push(so.r * m, so.g * m, so.b * m, A);
        const [s, u] = along(f, x, z); skin.push(SK.furrow, s, u, w);
      }
      for (let j = 0; j < d1 - d0; j++) for (let i = 0; i < W - 1; i++) {
        const k = j * W + i; if (al[k] + al[k + 1] + al[k + W] + al[k + W + 1] < 0.03) continue;
        const q = b0 + k, odd = (Math.floor(Math.round((v.x0 + (a0 + i) * V_STEP) / V_STEP) / 2) + Math.floor(Math.round((v.z0 + (d0 + j) * V_STEP) / V_STEP) / 2)) & 1;
        if (odd) idx.push(q, q + W, q + 1, q + 1, q + W, q + W + 1); else idx.push(q, q + W, q + W + 1, q, q + W + 1, q + 1);
      }
    }
    // 門：道のふちから玄関へ、コンクリートの通り道（庭の面のすぐ上に重ねて描く）
    v.lots.forEach((l, i) => {
      if (!l.gate || Math.hypot(l.gate.x - px, l.gate.z - pz) > 200 || !inNear(l.gate.x, l.gate.z, 5) || snowy(t, l.gate.x, l.gate.z)) return;
      const { x: gx, z: gz, dx, dz } = l.gate, w = 1.05;
      let n = 11;
      for (let k = 3; k <= n; k++) { const x = gx + dx * k * 0.5, z = gz + dz * k * 0.5, q = Math.round((z - v.z0) / V_STEP) * v.nx + Math.round((x - v.x0) / V_STEP); if (v.own[q] !== i || v.bld[q] < 1.2) n = k - 1; }
      const b0 = pos.length / 3;
      for (let k = 0; k <= n; k++) for (const o of [-w, 0, w]) { const f = k * 0.5 - 0.6, x = gx + dx * f - dz * o, z = gz + dz * f + dx * o; pos.push(x, surf(x, z) + 0.02, z); nor.push(0, 1, 0); col.push(CONC.r * 0.86, CONC.g * 0.86, CONC.b * 0.86, k ? 1 : 0); skin.push(SK.conc, o + i * 3, k * 0.5, 0); }
      for (let k = 0; k < n; k++) for (const o of [0, 1]) { const a = b0 + k * 3 + o; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setAttribute('aSkin', new THREE.Float32BufferAttribute(skin, 4)); g.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
    g.setIndex(idx); yard.geometry.dispose(); yard.geometry = g; yard.visible = idx.length > 0;
  }
  function pools(v: Village, surf: Surf, inNear: Near) {
    const pos: number[] = [], col: number[] = [], idx: number[] = [], R = 7.5, nr = 7, na = 20;
    v.poles.forEach((p, i) => {
      if (!p.lamp || !inNear(p.x, p.z, 9)) return;
      const s = side(v, i), cx = p.x - p.dz * s * 1.12, cz = p.z + p.dx * s * 1.12, b0 = pos.length / 3;
      for (let j = 0; j <= nr; j++) for (let k = 0; k < na; k++) { const r = (R * j) / nr, a = (k / na) * 6.283, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = 5.3, q = Math.pow(h / Math.hypot(h, r), 3) * (1 - smoothstep(0.55, 1, j / nr)) * 0.075; pos.push(x, surf(x, z) + 0.05, z); col.push(q, q * 0.95, q * 0.78); }
      for (let j = 0; j < nr; j++) for (let k = 0; k < na; k++) { const a = b0 + j * na + k, c = b0 + j * na + ((k + 1) % na); idx.push(a, c, a + na, c, c + na, a + na); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    pool.geometry.dispose(); pool.geometry = g; lamps = idx.length > 0; pool.visible = lamps && poolMat.opacity > 0.01;
  }

  return {
    group,
    setTerrain() { clear(); lamps = false; },
    far(t, at) {
      const v = villageOf(t);
      if (!v) return;
      const surf: Surf = (x, z) => heightBase(t, x, z);
      setTurf(t);
      v.fences.forEach((f, i) => fence(at(f.pts[0].x, f.pts[0].z), v, i, 0, surf, snowy(t, f.pts[0].x, f.pts[0].z)));
      for (const q of v.trees) tree(at(q.x, q.z), t, q, 0, surf(q.x, q.z), snowy(t, q.x, q.z));
      v.poles.forEach((p, i) => pole(at(p.x, p.z), v, i, 0, surf));
      mast(at(v.mast.x, v.mast.z), v, 0, surf);
    },
    near(b, t, px, pz, inNear, surf) {
      const v = villageOf(t);
      if (!v || Math.hypot(px - v.x0 - (v.nx * V_STEP) / 2, pz - v.z0 - (v.nz * V_STEP) / 2) > 1500) { clear(); lamps = false; return; }
      setTurf(t);
      const D = (p: { x: number; z: number }) => Math.hypot(p.x - px, p.z - pz), dl = (p: { x: number; z: number }) => (D(p) < 150 ? 1 : 0);
      v.fences.forEach((f, i) => { const p = f.pts[f.pts.length >> 1]; if (inNear(p.x, p.z, -2)) fence(b, v, i, dl(p), surf, snowy(t, p.x, p.z)); });
      for (const q of v.trees) if (inNear(q.x, q.z, -2)) tree(b, t, q, dl(q), surf(q.x, q.z), snowy(t, q.x, q.z));
      v.poles.forEach((p, i) => { if (inNear(p.x, p.z, -1)) { pole(b, v, i, dl(p), surf); if (i && D(p) < 220 && inNear(v.poles[i - 1].x, v.poles[i - 1].z, 1)) wires(b, v, i, surf, D(p)); } });
      for (const q of v.drops) if (D(q) < 160 && inNear(q.x, q.z, 1)) { const p = v.poles[q.pole], y = surf(p.x, p.z), dy = y - p.y; line(b, [p.x, y + LO, p.z], [q.x, q.y + dy, q.z], 0.3, 0.012, 6); }
      for (const q of v.props) if (D(q) < 220 && inNear(q.x, q.z, 1)) prop(b, q, surf, snowy(t, q.x, q.z), D(q) < 120);
      if (inNear(v.mast.x, v.mast.z, 0)) mast(b, v, 1, surf);
      const doy = dayOfYear(t.season.month, t.season.day);
      for (const f of v.fields) if (f.crop === 'bean' && Math.max(f.x0 - px, px - f.x1, f.z0 - pz, pz - f.z1) < 100 && inNear((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2, 5)) stakes(b, v, f, cropLook(f.crop, f.id, doy), px, pz, surf);
      T0 = t;
      for (const run of v.tea) if (D(run[0]) < 260 && inNear(run[0].x, run[0].z, 2)) tea(b, run, surf, D(run[0]) < 150, snowy(t, run[0].x, run[0].z));
      for (const w of v.walls) if (D(w[0]) < 260 && inNear(w[0].x, w[0].z, 2)) curb(b, w, surf, snowy(t, w[0].x, w[0].z));
      yards(v, t, px, pz, inNear, surf);
      T = t; S = surf; NR = inNear; cx = 1e9;
      pools(v, surf, inNear);
    },
    update(px, pz) {
      if (!T || !S || !NR || Math.hypot(px - cx, pz - cz) < 7) return;
      cx = px; cz = pz; crops(T, villageOf(T)!, px, pz, NR, S);
    },
    setNight(k) { poolMat.opacity = k; pool.visible = lamps && k > 0.01; },
  };

  /** 茶の列：丸く刈った低い生垣 */
  function tea(b: Buf, P: { x: number; z: number }[], surf: Surf, det: boolean, snow: boolean) {
    const G = P.map((p) => surf(p.x, p.z)), col = C(58, 88, 44), Q = [-0.5, -0.46, -0.24, 0.24, 0.46, 0.5], H = [-0.15, 0.36, 0.66, 0.66, 0.36, -0.15];
    const V = (k: number, m: number): V3 => { const a = P[Math.max(0, k - 1)], c = P[Math.min(P.length - 1, k + 1)], l = Math.hypot(c.x - a.x, c.z - a.z) || 1, j = det ? (hash2(k + Math.round(P[0].x), m, 79) - 0.5) * 0.09 : 0; return [P[k].x - ((c.z - a.z) / l) * Q[m], G[k] + H[m] + j, P[k].z + ((c.x - a.x) / l) * Q[m]]; };
    for (let k = 1; k < P.length; k++) for (let m = 1; m < 6; m++) b.sq(V(k - 1, m - 1), V(k - 1, m), V(k, m), V(k, m - 1), snow && m === 3 ? SNOW : col, det ? SK.hedge : 0, k * 0.9 - 0.9, m * 0.35, k * 0.9, m * 0.35 + 0.35, 0.4, m === 3 ? 1.15 : 0.9);
    for (const k of [0, P.length - 1]) b.sp([0, 1, 2, 3, 4, 5].map((m) => V(k, m)), Q.map((q, m): [number, number] => [q, H[m]]), col, det ? SK.hedge : 0, 0.4, 0.85);
  }
  /** 道ぞいの低い土留め：道の側は垂直のコンクリート、上は 0.12 m の縁 */
  function curb(b: Buf, W: Village['walls'][number], surf: Surf, snow: boolean) {
    const at = (k: number, o: number, y: number): V3 => [W[k].x + W[k].nx * o, y, W[k].z + W[k].nz * o], top = W.map((w, k) => { const q = surf(w.x - w.nx * 0.45, w.z - w.nz * 0.45), e = Math.min(k, W.length - 1 - k); return q + Math.min(w.y - heightBase(T0!, w.x - w.nx * 0.45, w.z - w.nz * 0.45), 0.2 + 0.2 * e); });
    for (let k = 1; k < W.length; k++) {
      b.sq(at(k - 1, 0, W[k - 1].y - 1.2), at(k - 1, 0, top[k - 1]), at(k, 0, top[k]), at(k, 0, W[k].y - 1.2), CONC, SK.conc, k * 0.75, 0, k * 0.75 + 0.75, 1, 0, 0.92);
      b.sq(at(k - 1, 0, top[k - 1]), at(k - 1, 0.13, top[k - 1]), at(k, 0.13, top[k]), at(k, 0, top[k]), snow ? SNOW : CONC, snow ? 0 : SK.conc, k * 0.75, 0, k * 0.75 + 0.75, 0.13);
      b.quad(at(k - 1, 0.13, top[k - 1] - 0.5), at(k - 1, 0.13, top[k - 1]), at(k, 0.13, top[k]), at(k, 0.13, top[k] - 0.5), CONC, 0.8);
    }
  }

  /** 足もと（40 m ほど）の畑：うねの山と、作物の株。離れるほど低くして、切りかわりを見せない */
  function crops(t: Terrain, v: Village, px: number, pz: number, inNear: Near, surf: Surf) {
    const R = 40, doy = dayOfYear(t.season.month, t.season.day), pos: number[] = [], nor: number[] = [], col: number[] = [], skin: number[] = [], idx: number[] = [], n = [0, 0, 0, 0], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), A = new THREE.Vector3(), Z = new THREE.Vector3(), K = new THREE.Color();
    const inn = (f: Field, x: number, z: number) => { const i = Math.round((x - v.x0) / V_STEP), j = Math.round((z - v.z0) / V_STEP), k = j * v.nx + i; return v.field[k] === f.id && v.inside[k] > 0.4 && v.road[k] > 0.9 && v.bld[k] > 1.2; };
    for (const f of v.fields) {
      if (f.crop === 'grass' || Math.max(f.x0 - px, px - f.x1) > R || Math.max(f.z0 - pz, pz - f.z1) > R || !inNear(px, pz, 45) || snowy(t, (f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2)) continue;
      const c = cropLook(f.crop, f.id, doy), [s0, u0] = along(f, px, pz), so = C(...c.soil), pl = C(...c.rgb), at = (s: number, u: number): [number, number] => [f.x0 - s * f.uz + u * f.ux, f.z0 + s * f.ux + u * f.uz], w = ({ none: 1, low: 1, bean: 1, leaf: 1, negi: 2, nano: 3, dead: 4 })[c.kind] + Math.min(0.95, c.cover * (c.stake ? 0.35 : 1));
      const kind = c.kind === 'leaf' ? 0 : c.kind === 'negi' ? 1 : c.kind === 'nano' ? 3 : 2, step = c.kind === 'leaf' ? 0.42 : c.kind === 'negi' ? 0.13 : c.kind === 'nano' ? 0.34 : 0.5;
      for (let s = Math.ceil(s0 - R); s <= s0 + R; s++) {
        const half = Math.sqrt(R * R - (s - s0) ** 2);
        // うね：0.75 m ごとの、低い山形
        if (c.ridge > 0.05) {
          let prev = -1;
          for (let u = Math.ceil((u0 - half) / 0.75) * 0.75; u <= u0 + half; u += 0.75) {
            const [x, z] = at(s, u);
            if (!inn(f, x, z)) { prev = -1; continue; }
            const d = Math.hypot(x - px, z - pz), h = c.ridge * smoothstep(R, R - 9, d) * (0.85 + 0.3 * hash2(s, Math.round(u * 4), 81)), b0 = pos.length / 3;
            for (const [o, q, k] of [[-0.47, -0.02, 0.7], [-0.2, h, 1.02], [0.2, h, 1.06], [0.47, -0.02, 0.74]]) { const X = x - f.uz * o, Zz = z + f.ux * o; pos.push(X, surf(X, Zz) + q, Zz); const m = Math.sign(o) * (Math.abs(o) > 0.3 ? 0.55 : 0.25), l = Math.hypot(m, 1); nor.push((-f.uz * m) / l, 1 / l, (f.ux * m) / l); col.push(so.r * k, so.g * k, so.b * k); skin.push(SK.furrow, s + o, u, w); }
            if (prev >= 0) for (let m = 0; m < 3; m++) { const a = prev + m, e = b0 + m; idx.push(a, e, a + 1, a + 1, e, e + 1); }
            prev = b0;
          }
        }
        // 株
        if (c.kind === 'none' || c.kind === 'bean' || c.kind === 'dead') continue;
        for (let i = Math.ceil((u0 - half) / step); i * step <= u0 + half; i++) {
          if (hash2(i, s, 82 + f.id) > c.cover + 0.12 || n[kind] >= MAXP) continue;
          const u = i * step + (hash2(i, s, 83) - 0.5) * step * 0.5, o = (hash2(i, s, 84) - 0.5) * 0.12 + (c.kind === 'leaf' ? (i % 2 ? 0.14 : -0.14) : 0), [x, z] = at(s + o, u);
          if (!inn(f, x, z)) continue;
          const d = Math.hypot(x - px, z - pz), g = smoothstep(R, R - 10, d) * (0.8 + 0.4 * hash2(i, s, 85)), hh = c.kind === 'leaf' ? c.h / 0.24 : c.h, ww = c.kind === 'leaf' ? c.h / 0.27 : c.kind === 'low' ? 0.75 + 0.5 * c.h : 1;
          M.compose(A.set(x, surf(x, z) + c.ridge * 0.9 * smoothstep(R, R - 9, d), z), Q.setFromEuler(E.set(0, hash2(i, s, 86) * 6.283, 0)), Z.set(ww * g, hh * g, ww * g));
          plants[kind].setMatrixAt(n[kind], M); plants[kind].setColorAt(n[kind]++, K.copy(pl).multiplyScalar(0.85 + 0.35 * hash2(i, s, 87)));
        }
      }
    }
    plants.forEach((m, i) => { m.count = n[i]; m.visible = n[i] > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aSkin', new THREE.Float32BufferAttribute(skin, 4)); g.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
    g.setIndex(idx); ridge.geometry.dispose(); ridge.geometry = g; ridge.visible = idx.length > 0;
  }

  /** 支柱：2 本を上で組んだ列と、はい上がったつる */
  function stakes(b: Buf, v: Village, f: Field, c: CropLook, px: number, pz: number, surf: Surf) {
    const L = Math.hypot(f.x1 - f.x0, f.z1 - f.z0), GR = C(76, 122, 84), pl = C(...c.rgb), ok = (x: number, z: number) => { const k = Math.round((z - v.z0) / V_STEP) * v.nx + Math.round((x - v.x0) / V_STEP); return v.field[k] === f.id && v.inside[k] > 1 && v.road[k] > 1.4; };
    for (let s = -Math.ceil(L); s <= L; s += 2) {
      if (hash2(s, f.id, 88) > c.stake) continue;
      let prev: V3 | null = null;
      for (let u = -Math.ceil(L); u <= L; u += 1.2) {
        const x = f.x0 - s * f.uz + u * f.ux, z = f.z0 + s * f.ux + u * f.uz;
        if (!ok(x, z) || Math.hypot(x - px, z - pz) > 110) { prev = null; continue; }
        const y = surf(x, z), top: V3 = [x, y + 1.85, z];
        for (const o of [-0.42, 0.42]) b.bar([x - f.uz * o, y - 0.1, z + f.ux * o], [x + f.uz * o * 0.12, y + 2, z - f.ux * o * 0.12], 0.011, GR);
        if (prev) { b.bar(prev, top, 0.011, GR); if (c.cover > 0.1 && c.h > 0.4) for (const o of [-1, 1]) { const h = c.h * (0.85 + 0.25 * hash2(Math.round(u * 5), s, 89)), q = (p: V3, yy: number, w: number): V3 => [p[0] - f.uz * o * w, p[1] - 1.85 + yy, p[2] + f.ux * o * w]; if (hash2(Math.round(u * 5), s + o, 90) < c.cover + 0.1) b.sq(q(prev, 0.05, 0.44), q(prev, h, 0.12), q(top, h * (0.9 + 0.2 * hash2(s, Math.round(u * 5), 91)), 0.12), q(top, 0.05, 0.44), pl, SK.hedge, u, 0, u + 1.2, h, 0.3); } }
        prev = top;
      }
    }
  }

  /** 西の畑の高い柱：灰色の鋼の管、上に板のアンテナ 3 組、根もとに箱と金網 */
  function mast(b: Buf, v: Village, lod: 0 | 1, surf: Surf) {
    const { x, z, h } = v.mast, y = surf(x, z), G = C(158, 164, 168);
    b.tube([[x, y - 0.4, z], [x, y + h * 0.6, z], [x, y + h, z]], [0.36, 0.28, 0.2], lod ? 10 : 5, G);
    for (let k = 0; k < 6; k++) { const a = (k % 3) * 2.094 + 0.4, hh = y + h - 1.1 - 2.6 * Math.floor(k / 3), r = 0.55, cx = x + Math.sin(a) * r, cz = z + Math.cos(a) * r; b.box([cx, hh, cz], [Math.cos(a) * 0.15, 0, -Math.sin(a) * 0.15], [0, 0.95, 0], [Math.sin(a) * 0.06, 0, Math.cos(a) * 0.06], C(214, 216, 214), 1, true); if (lod) for (const o of [-0.6, 0.6]) b.bar([x, hh + o, z], [cx, hh + o, cz], 0.025, STEEL_D); }
    if (!lod) return;
    for (const hh of [h - 2.4, h - 5]) { const n = 10; for (let k = 0; k < n; k++) { const p = (m: number): V3 => [x + Math.sin((m / n) * 6.283) * 0.42, y + hh, z + Math.cos((m / n) * 6.283) * 0.42]; b.bar(p(k), p(k + 1), 0.025, STEEL_D); } }
    for (let k = 0; k < 34; k++) b.bar([x + 0.34 - k * 0.003, y + 2.6 + k * 0.6, z - 0.12], [x + 0.34 - k * 0.003, y + 2.6 + k * 0.6, z + 0.12], 0.012, STEEL_D);
    b.box([x + 1.3, y + 0.75, z + 0.4], [0.35, 0, 0], [0, 0.8, 0], [0, 0, 0.5], C(200, 200, 192), 1); b.box([x, y + 0.05, z], [0.9, 0, 0], [0, 0.12, 0], [0, 0, 0.9], CONC);
    const w = 2.3, K = [[-w, -w], [w, -w], [w, w], [-w, w]];
    for (let k = 0; k < 4; k++) { const [ax, az] = K[k], [cx, cz] = K[(k + 1) % 4]; for (let m = 0; m < 3; m++) { const u = m / 3, e = (m + 1) / 3, p = (f: number, hh: number): V3 => { const qx = x + ax + (cx - ax) * f, qz = z + az + (cz - az) * f; return [qx, surf(qx, qz) + hh, qz]; }; b.bar(p(u, -0.2), p(u, 1.8), 0.025, STEEL); for (const hh of [0.1, 0.95, 1.78]) b.bar(p(u, hh), p(e, hh), 0.012, STEEL); for (let c = 1; c < 7; c++) b.bar(p(u + ((e - u) * c) / 7, 0.1), p(u + ((e - u) * c) / 7, 1.78), 0.004, STEEL); } }
  }
}

/** 西の沢ぞいの棟：半透明のビニールハウス（かまぼこ形の列）と、壁の低い畜舎。会社の名は書かない */
export function buildFarm(b: Buf, hb: HutBox, q: { kind: 'vinyl' | 'barn'; n: number; cross: boolean }, lod: 0 | 1, snow: boolean) {
  // a は棟を横切る向き、l は棟の向き
  const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot), A = q.cross ? hb.hd : hb.hw, L = q.cross ? hb.hw : hb.hd, y0 = hb.y - 0.5, F = hb.yTop + 0.05;
  const P = (a: number, y: number, l: number): V3 => { const u = q.cross ? l : a, w = q.cross ? a : l; return [hb.x + u * cs + w * sn, y, hb.z - u * sn + w * cs]; };
  const seed = Math.round(hb.x * 10) ^ Math.round(hb.z * 10), r = (k: number) => hash2(seed, 92, k);
  if (q.kind === 'vinyl') {
    const w = A / q.n, col = C(214, 222, 218), n = lod ? 8 : 4, side = 1.5, rise = Math.min(1.7, w * 0.55);
    for (let i = 0; i < q.n; i++) {
      const c = -A + (2 * i + 1) * w, S: [number, number][] = [[-w * 0.98, y0]];
      for (let k = 0; k <= n; k++) { const g = Math.PI * (1 - k / n); S.push([Math.cos(g) * w * 0.98, F + side + Math.sin(g) * rise]); }
      S.push([w * 0.98, y0]);
      let t = 0;
      for (let k = 1; k < S.length; k++) { const [a0, h0] = S[k - 1], [a1, h1] = S[k], d = Math.hypot(a1 - a0, h1 - h0), wall = k === 1 || k === S.length - 1; b.sq(P(c + a0, h0, -L), P(c + a1, h1, -L), P(c + a1, h1, L), P(c + a0, h0, L), snow && !wall && k > 2 && k < S.length - 2 ? SNOW : col, lod ? SK.vinyl : 0, 0, t, 2 * L, t + d, 0, wall ? 0.84 : 1); t += d; }
      for (const s of [-1, 1]) {
        b.sp(S.map(([a, h]) => P(c + a, h, s * L)), S.map(([a, h]): [number, number] => [a + w, h - y0]), col, lod ? SK.vinyl : 0, 0, 0.9);
        if (!lod) continue;
        // 妻の出入口：白い枠の引き戸
        for (const [a0, a1, h0, h1, cc, o] of [[-0.95, 0.95, -0.1, 2.05, C(196, 200, 198), 0.02], [-0.85, -0.04, 0.05, 1.95, C(150, 168, 160), 0.03], [0.04, 0.85, 0.05, 1.95, C(158, 176, 168), 0.03]] as const) b.quad(P(c + a0, F + h0, s * (L + o)), P(c + a0, F + h1, s * (L + o)), P(c + a1, F + h1, s * (L + o)), P(c + a1, F + h0, s * (L + o)), cc);
      }
      if (lod) for (const s of [-1, 1]) b.bar(P(c + s * w * 0.99, F + 0.9, -L), P(c + s * w * 0.99, F + 0.9, L), 0.03, STEEL, 0.9); // 巻き上げの管
    }
    return;
  }
  const eave = F + 2.7, pitch = 0.3, ov = 0.7, top = eave + pitch * A, green = r(1) < 0.4, roof = green ? C(96, 118, 104) : [C(140, 138, 132), C(126, 122, 118), C(152, 146, 136)][Math.floor(r(2) * 3)], w0 = C(156, 152, 142), n = Math.max(2, Math.round((2 * L) / 3.8));
  for (const s of [-1, 1]) {
    const V = [P(s * (A + ov), eave - pitch * ov, -L - 0.5), P(s * (A + ov), eave - pitch * ov, L + 0.5), P(0, top, L + 0.5), P(0, top, -L - 0.5)];
    b.sp(V, [[0, 0], [2 * L + 1, 0], [2 * L + 1, A + ov], [0, A + ov]], snow ? SNOW : roof, lod && !snow ? SK.wave : 0, green ? 0.15 : 0.5);
    if (lod) b.sp(V.map((p): V3 => [p[0], p[1] - 0.08, p[2]]), [[0, 0], [2 * L, 0], [2 * L, A], [0, A]], WOOD, SK.board, 0, 0.55);
    // 腰の高さのブロックの壁。上は開いていて、中は暗い
    b.sq(P(s * A, y0, -L), P(s * A, F + 1.05, -L), P(s * A, F + 1.05, L), P(s * A, y0, L), w0, lod ? SK.block : 0, 0, 0, 2 * L, F + 1.05 - y0);
    b.quad(P(s * (A - 0.5), F, -L + 0.4), P(s * (A - 0.5), eave + 0.1, -L + 0.4), P(s * (A - 0.5), eave + 0.1, L - 0.4), P(s * (A - 0.5), F, L - 0.4), DARK, 0.9);
    const g = [P(-A, y0, s * L), P(-A, eave, s * L), P(0, top, s * L), P(A, eave, s * L), P(A, y0, s * L)];
    b.sp(g, [[0, 0], [0, eave - y0], [A, top - y0], [2 * A, eave - y0], [2 * A, 0]], w0, lod ? SK.wave : 0, 0.35, 0.95);
    if (lod) {
      for (let k = 0; k <= n; k++) { const l = -L + (2 * L * k) / n; b.bar(P(s * A, y0, l), P(s * A, eave, l), 0.06, WOOD, 0.8); }
      const D = Math.min(A * 0.55, 1.8); b.quad(P(-D, F - 0.05, s * (L + 0.03)), P(-D, F + 2.4, s * (L + 0.03)), P(D, F + 2.4, s * (L + 0.03)), P(D, F - 0.05, s * (L + 0.03)), DARK, 1.2);
    }
  }
  if (lod) b.bar(P(0, top + 0.04, -L - 0.5), P(0, top + 0.04, L + 0.5), 0.09, snow ? SNOW : roof, 0.85);
}
