// 花こう岩の稜線の石：こぶしから一抱えの石を足もとに、0.5〜1.8 m の角ばった岩を中ほどまで散らし、決まった大岩は割れた塊を 2〜5 個重ねて描く。
// 散らす場所は、細かい地面の区分（sim/land.ts の gritAt）。区分のある山域だけで働く。小石（3〜30 cm）は地面の模様（shared.ts の land）
import * as THREE from 'three';
import { finsOf, graniteAt, rockXZ, rocksOf } from '../sim/granite.ts';
import { siteRough } from '../sim/hutplace.ts';
import { gritAt, landBox, talusAt } from '../sim/land.ts';
import { onPlaza } from '../sim/landmarks.ts';
import { pondNoPlant } from '../sim/ponds.ts';
import { heightBase, insideHut, S, trailDistAt, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { onSummitThing } from '../sim/summits.ts';
import { wetNoPlant } from '../sim/falls.ts';
import { onYard } from '../sim/yards.ts';
import { graniteBlock, graniteMaterial } from './graniteblock.ts';
import { LAYER_FAR, LAYER_NEAR, srgb } from './shared.ts';

const TONE = [srgb(186, 183, 174), srgb(168, 165, 157), srgb(198, 194, 184), srgb(152, 149, 142), srgb(178, 172, 158)], SNOW = srgb(232, 236, 244);
/** 足もとの石の格子と広さ、中ほどの岩の格子と広さ（m） */
const SP1 = 0.8, SP2 = 2.3;

/** 大岩を、割れた塊の重なりに分ける：[横, 前後, 上の面の高さ, 幅, 高さ, 奥行き, 向き, 横の傾き, 前後の傾き]。w・d は岩の広がりの半分、h は高さ */
export function blockStack(seed: number, w: number, d: number, h: number): number[][] {
  const r = (i: number, k: number) => hash2(seed * 7 + 3, i, 640 + k), n = 2 + Math.floor(r(0, 0) * (h > 1.6 ? 3.9 : 2.4)), out: number[][] = [];
  // まん中の塊は、割れ目で 2 つに割れて少し開いている
  const s = r(0, 1) > 0.5 ? 1 : -1, gap = 0.04 * w;
  out.push([-s * (w * 0.42 + gap), 0, h, w * 1.18, h + 0.9, d * 1.75, 0.1 * (r(1, 1) - 0.5), s * 0.05, 0.06 * (r(1, 2) - 0.5)]);
  out.push([s * (w * 0.52 + gap), d * 0.12 * (r(2, 3) - 0.5), h * (0.62 + 0.22 * r(2, 1)), w * 1.05, h * 0.8 + 0.9, d * (1.35 + 0.4 * r(2, 2)), 0.3 * (r(2, 4) - 0.5), -s * (0.06 + 0.12 * r(2, 5)), 0.1 * (r(2, 6) - 0.5)]);
  if (n > 2) out.push([-s * w * 0.3, (r(3, 1) - 0.5) * d * 0.5, h * (1.1 + 0.08 * r(3, 2)), w * (0.85 + 0.3 * r(3, 3)), h * 0.3, d * 1.25, 1.1 * (r(3, 4) - 0.5), s * (0.1 + 0.14 * r(3, 5)), 0.16 * (r(3, 6) - 0.5)]);
  for (let i = 3; i < n; i++) { const a = r(i, 1) * 6.3, q = 0.35 + 0.3 * r(i, 2); out.push([Math.cos(a) * w * 1.05, Math.sin(a) * d * 1.05, h * q, w * (0.7 + 0.4 * r(i, 3)), h * q + 0.6, d * (0.7 + 0.4 * r(i, 4)), a, 0.3 * (r(i, 5) - 0.5), 0.3 * (r(i, 6) - 0.5)]); }
  return out;
}

export interface Stones { group: THREE.Group; update(t: Terrain, px: number, pz: number, surf: (x: number, z: number) => number, inNear: (x: number, z: number, m?: number) => boolean, q: number, cx?: number, cz?: number): void; clear(): void }
export function createStones(): Stones {
  const group = new THREE.Group(), mat = graniteMaterial('stones');
  const make = (seeds: number[], cuts: number, chip: number, cap: number, far: boolean, shadow: boolean) => seeds.map((s) => {
    const m = new THREE.InstancedMesh(graniteBlock(s, cuts, chip).translate(0, -0.5, 0), mat, cap);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; m.layers.set(far ? LAYER_FAR : LAYER_NEAR); if (far) m.layers.enable(LAYER_NEAR);
    group.add(m);
    return m;
  });
  let big: THREE.InstancedMesh[] | null = null, mid: THREE.InstancedMesh[] | null = null, small: THREE.InstancedMesh[] | null = null, kb = '', km = '', ks = '';
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), V = new THREE.Vector3(), col = new THREE.Color();
  const reset = (L: THREE.InstancedMesh[] | null) => { for (const m of L ?? []) { m.count = 0; m.visible = false; } };
  const show = (L: THREE.InstancedMesh[]) => { for (const m of L) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; } };
  const put = (m: THREE.InstancedMesh, x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, rx: number, rz: number, tone: number, k: number, snow: number) => {
    if (m.count >= m.instanceMatrix.count) return;
    M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, yaw, rz)), V.set(w, h, d)); m.setMatrixAt(m.count, M);
    m.setColorAt(m.count++, col.copy(TONE[Math.floor(tone * TONE.length) % TONE.length]).multiplyScalar(k).lerp(SNOW, snow));
  };
  const cellOf = (t: Terrain, x: number, z: number) => Math.round(z / t.cell) * t.nx + Math.round(x / t.cell);
  const free = (t: Terrain, x: number, z: number, r: number) => !(t.trailDist[cellOf(t, x, z)] < 20 && trailDistAt(t, x, z) < 0.95 + r) && !t.huts.some((b) => Math.abs(b.x - x) < 40 && Math.abs(b.z - z) < 40 && insideHut(b, x, z, r + 0.5)) && !onSummitThing(t, x, z) && !wetNoPlant(t, x, z, 0.3 + r) && !pondNoPlant(t.ponds, x, z, r) && (r < 0.2 || !onPlaza(t, x, z)) && !(t.marks?.things ?? []).some((p) => Math.abs(p.x - x) < 1.1 + r && Math.abs(p.z - z) < 1.1 + r);

  /** 決まった大岩（kit の rock と boulder） */
  function boulders(t: Terrain) {
    const L = (big ??= make([3, 5, 8, 14, 21, 27], 13, 0.6, 260, true, true)), w0 = t.season.id === 'winter' ? 0.4 : 0;
    const stack = (x: number, z: number, y: number, yaw: number, w: number, d: number, h: number, seed: number) => {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      blockStack(seed, w, d, h).forEach(([o, f, top, bw, bh, bd, a, rz, rx], i) => put(L[Math.floor(hash2(seed, i, 651) * L.length)], x + o * c + f * s, y + top, z - o * s + f * c, bw, bh, bd, yaw + a, rx, rz, hash2(seed, i, 652), 0.74 + 0.2 * hash2(seed, i, 653), w0));
    };
    for (const q of rocksOf(t)) if (q.stack) finsOf(t, q).forEach(([e, s, a, b, az, h], i) => { const [x, z] = rockXZ(t, q, e, s); stack(x, z, heightBase(t, x, z) - 0.15, Math.PI / 2 - (az * Math.PI) / 180, a, b, h, Math.round(x * 3 + z) + i); });
    for (const q of t.marks?.things ?? []) if (q.kind === 'boulder' && q.look === 'white') { const s = Math.round(q.x * 7 + q.z * 13), r = q.len / 2; stack(q.x, q.z, heightBase(t, q.x, q.z) - 0.12, q.yaw, r, r * (0.62 + 0.3 * hash2(s, 1, 654)), q.len * (0.42 + 0.3 * hash2(s, 2, 654)), s); }
    show(L);
  }

  return {
    group,
    update(t, px, pz, surf, inNear, q, cx = px, cz = pz) {
      const B = landBox(t), on = B && px > B.x0 - 1500 && pz > B.z0 - 1500 && px < B.x1 + 1500 && pz < B.z1 + 1500, base = on ? `${t.region.id}:${t.season.id}:${t.season.month}:${t.season.day}:${t.rev}` : '';
      if (kb !== base) { kb = base; reset(big); if (on) boulders(t); km = ks = ''; }
      if (!on) { reset(mid); reset(small); return; }
      const at2 = `${base}:${Math.round(px / 12)}:${Math.round(pz / 12)}:${q}`, at1 = `${base}:${Math.round(cx / 4)}:${Math.round(cz / 4)}:${q}`;
      if (km !== at2) {
        const R = 40 + 45 * q, L = (mid ??= make([2, 6, 11, 17], 9, 0.72, 500, false, false));
        reset(L); km = inNear(px - R, pz - R) && inNear(px + R, pz + R) ? at2 : '';
        for (let j = Math.floor((pz - R) / SP2); j <= (pz + R) / SP2; j++) for (let i = Math.floor((px - R) / SP2); i <= (px + R) / SP2; i++) {
          const a = hash2(i, j, 661), x = (i + a) * SP2, z = (j + hash2(i, j, 662)) * SP2, d = Math.hypot(x - px, z - pz);
          if (d > R || !inNear(x, z, 3)) continue;
          // 大きい岩ほど少なく、かたまって散る。遠いほど大きい岩だけ残す
          const s = 0.42 + 1.35 * hash2(i, j, 663) ** 2.6, g = gritAt(t, x, z), k = (g + 0.7 * talusAt(t, x, z)) * (0.45 + 0.7 * smooth(0.5 + 0.5 * t.noiseB(x / 8 + 9, z / 8)));
          if (hash2(i, j, 664) > k * (graniteAt(t, x, z) > 0.4 ? 0.2 : 1) || s < 0.42 + 0.3 * (d / R) ** 2) continue;
          const sn = t.snow[cellOf(t, x, z)];
          if (sn > 0.25 + s * 0.4 || !free(t, x, z, s * 0.6) || onYard(t, x, z) || (t.sites && siteRough(t.sites, x, z) < 0.6)) continue;
          put(L[Math.floor(a * 97) % 4], x, surf(x, z) + s * (0.34 + 0.2 * hash2(i, j, 665)), z, s, s * 0.85, s * (0.65 + 0.4 * hash2(i, j, 666)), a * 40, 0.5 * (hash2(i, j, 667) - 0.5), 0.5 * (hash2(i, j, 668) - 0.5), hash2(i, j, 669), 0.78 + 0.24 * hash2(i, j, 670), sn > 0.1 ? 0.35 : 0);
        }
        show(L);
      }
      if (ks !== at1) {
        const R = 12 + 13 * q, L = (small ??= make([4, 9, 13], 6, 0.7, 700, false, false));
        reset(L); ks = inNear(cx, cz, R) ? at1 : '';
        for (let j = Math.floor((cz - R) / SP1); j <= (cz + R) / SP1; j++) for (let i = Math.floor((cx - R) / SP1); i <= (cx + R) / SP1; i++) {
          const a = hash2(i, j, 671), x = (i + a) * SP1, z = (j + hash2(i, j, 672)) * SP1, d = Math.hypot(x - cx, z - cz);
          if (d > R || !inNear(x, z, 2)) continue;
          const yard = onYard(t, x, z) || (t.sites !== undefined && siteRough(t.sites!, x, z) < 0.6), s = (yard ? 0.1 : 0.14) + (yard ? 0.12 : 0.42) * hash2(i, j, 673) ** 2.4, g = gritAt(t, x, z);
          if (hash2(i, j, 674) > g * (yard ? 0.22 : 0.75) || t.snow[cellOf(t, x, z)] > 0.18 || !free(t, x, z, s * 0.5 - (yard ? 0 : 0.1))) continue;
          const e = Math.min(1, (R - d) / 3);
          put(L[Math.floor(a * 91) % 3], x, surf(x, z) + s * 0.42 * e, z, s, s * 0.8, s * (0.62 + 0.4 * hash2(i, j, 675)), a * 40, 0.6 * (hash2(i, j, 676) - 0.5), 0.6 * (hash2(i, j, 677) - 0.5), hash2(i, j, 678), 0.8 + 0.26 * hash2(i, j, 679), 0);
        }
        show(L);
      }
    },
    clear() { kb = km = ks = ''; reset(big); reset(mid); reset(small); },
  };
}
const smooth = (v: number) => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };
