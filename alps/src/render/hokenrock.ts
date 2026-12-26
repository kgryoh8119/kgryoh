// 宝剣岳と千畳敷カールの岩壁：縦の割れ目で割れた、灰色の花崗岩。壁は 1 枚につながった面（rockface.ts）、名前のある岩と狭いすき間は割れた塊（graniteblock.ts）で作る。
// 岩壁が灰色で縦に割れていること、溝が白いガレで、出口で扇に広がること、棚と肩にハイマツと低木の緑が入ることは記録の写真から。1 つずつの割れ目と、緑とガレの境は、国土地理院の標高の形から決めた推定。
// 登山道と小屋の敷地には置かない。歩ける所と当たりは変えない
import * as THREE from 'three';
import { fineWeight } from '../sim/finedem.ts';
import { cragAt, hokenRockAt } from '../sim/land.ts';
import { heightBase, hutLocal, nearestTrail, placeByName, trailDistAt, type HutBox, type Terrain } from '../sim/terrain.ts';
import { finsOf, rockMid, rockXZ, rocksOf } from '../sim/granite.ts';
import { smoothstep } from '../sim/noise.ts';
import { leafAt } from '../sim/season.ts';
import { hash2 } from '../sim/trees.ts';
import { graniteMaterial } from './graniteblock.ts';
import { grassCol, leafCol } from './canopy.ts';
import { roundRock } from './joints.ts';
import { createRockFace, type RockFace } from './rockface.ts';
import { LAYER_NEAR, srgb } from './shared.ts';

const R = 74, CAP = 120;
/** 岩のトンネルの、もたれた大岩：上の面のまん中の横・前後・高さ（トンネルの高さとの比）、横と前後の傾き。道が登っていくので、前後にも道に合わせて傾ける。下の面は、道のまん中で約 2 m、谷側へ下がって地面に着く（人の背は約 1.7 m） */
const LEAN = [1.2, 0.1, 1.25, -0.78, -0.6] as const;
/** 建物の壁までの距離（m。中なら 0） */
const hutDist = (h: HutBox, x: number, z: number) => { const [u, v] = hutLocal(h, x, z); return Math.hypot(Math.max(0, Math.abs(u) - h.hw), Math.max(0, Math.abs(v) - h.hd)); };
/** 岩壁の範囲（緯度・経度） */
const BOX = [35.7762, 35.7840, 137.8052, 137.8172] as const;
const TONE = [srgb(158, 156, 149), srgb(141, 139, 133), srgb(172, 169, 161), srgb(122, 120, 115), srgb(150, 144, 131)], SNOW = srgb(230, 234, 242);

const HAI = srgb(52, 80, 42), BUSH = srgb(84, 112, 50), TURF = srgb(118, 134, 72), SCREE = srgb(180, 176, 166), FROST = srgb(92, 95, 86), DEAD = srgb(120, 114, 100);

export function createHokenRock() {
  const group = new THREE.Group(), face = createRockFace(group);
  const mat = graniteMaterial('hokenrock', 0.4, 0.24);
  // 上の面が原点、下へ -1 まで。0〜3 は角ばった塊、4・5 は先の細い岩、6 は山頂の先の丸い岩、7〜9 は近くで見る大きな塊（細かく割る）
  const make = () => [...[3, 5, 8, 14].map((q) => roundRock(q, { n: 5, chip: 0.42, soft: 0.045, seg: 4 })), roundRock(5, { n: 5, chip: 0.3, soft: 0.08, seg: 7, taper: 0.4 }), roundRock(9, { n: 5, chip: 0.34, soft: 0.08, seg: 7, taper: 0.66 }),
    roundRock(21, { n: 4, chip: 0.2, soft: 0.13, seg: 10, taper: 0.44, dome: 0.12 }), ...[4, 11, 16].map((q) => roundRock(q, { n: 4, chip: 0.26, soft: 0.035, seg: 6, taper: 0.92 }))].map((g) => {
    const m = new THREE.InstancedMesh(g.translate(0, -0.5, 0), mat, CAP);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.layers.set(LAYER_NEAR);
    group.add(m);
    return m;
  });
  let blocks: THREE.InstancedMesh[] | null = null, key = '', wall = '';
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), V = new THREE.Vector3(), col = new THREE.Color();
  const reset = (L: THREE.InstancedMesh[] | null) => { for (const m of L ?? []) { m.count = 0; m.visible = false; } };
  const show = (L: THREE.InstancedMesh[]) => { for (const m of L) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; } };

  /** 決まった岩：狭いすき間の両わきと、岩のトンネル（sim/hoken.ts の wareme・iwatunnel）。[横, 前後, 幅, 奥行き, 上の面の高さ, 厚さ, 横の傾き] */
  function named(L: THREE.InstancedMesh[], t: Terrain, px: number, pz: number) {
    for (const q of t.marks?.things ?? []) {
      const roof = q.kind === 'iwatunnel';
      if ((!roof && q.kind !== 'wareme') || Math.hypot(q.x - px, q.z - pz) > R + 20) continue;
      const fx = Math.sin(q.yaw), fz = Math.cos(q.yaw), y = nearestTrail(t, q.x, q.z).pt.y, H = q.h ?? 2;
      const list = roof
        ? [[-1.95, -0.5, 2.1, 2, H * 1.62, 7, 0.03], [-1.9, 1.3, 1.9, 1.5, H * 1.05, 6, -0.04], [-3.1, 0.4, 2, 2.6, H * 1.3, 7, 0.05], [2.95, -0.9, 1.5, 1.5, 0.75, 4, -0.1], [LEAN[0], LEAN[1], 4.9, 3, H * LEAN[2], 1.25, LEAN[3], LEAN[4]], [2.7, 1.5, 1.3, 1.2, 0.55, 4, 0.12]]
        : [[-1.25, -0.6, 1.3, 1.3, H * 0.95, 5, 0.03], [-1.35, 0.8, 1.5, 1.4, H * 0.7, 5, -0.04], [1.25, -0.5, 1.3, 1.5, H * 0.8, 5, -0.03], [1.4, 0.95, 1.5, 1.2, H * 1.05, 5, 0.05]];
      list.forEach(([o, d, w, l, up, h, tilt, pitch = 0], i) => {
        const x = q.x + fz * o + fx * d, z = q.z - fx * o + fz * d, one = (n: number, top: number, hh: number, kw: number, kl: number, dx: number, dz: number, turn: number) => {
          const m = L[7 + (n % 3)];
          if (m.count >= m.instanceMatrix.count) return;
          E.set(pitch, q.yaw + 0.12 * (hash2(i, 5, 3) - 0.5) + turn, tilt);
          M.compose(P.set(x + dx, y + top, z + dz), Q.setFromEuler(E), V.set(w * kw, hh, l * kl)); m.setMatrixAt(m.count, M);
          m.setColorAt(m.count++, col.copy(TONE[(i + n) % TONE.length]).multiplyScalar(0.72 + 0.14 * hash2(i, 9 + n, 3)));
        };
        if (pitch || up < 1.4) { one(i, up, h, 1, 1, 0, 0, 0); return; }
        // 高い岩は、寝た割れ目で上下に割れ、縦の割れ目で 2 枚に分かれて、段になって重なる
        const c = 0.5 + 0.16 * hash2(i, 6, 3), s = hash2(i, 7, 3) > 0.5 ? 1 : -1;
        one(i, up * c, h - up * (1 - c), 1.06, 1.06, 0, 0, 0);
        one(i + 1, up, up * (1 - c) + 0.3, 0.98, 0.56, fx * l * 0.2 * s, fz * l * 0.2 * s, 0.05); one(i + 2, up * (0.86 + 0.06 * c), up * (1 - c) + 0.2, 0.9, 0.46, -fx * l * 0.27 * s, -fz * l * 0.27 * s, -0.08);
      });
    }
  }
  /** 名前のある岩（sim/granite.ts の ROCKS_KISO で joint の群れ）：先の細い柱と、岩壁から突き出した平たい岩 */
  function own(L: THREE.InstancedMesh[], t: Terrain) {
    const add = (m: THREE.InstancedMesh, x: number, y: number, z: number, az: number, w: number, h: number, d: number, tilt: number, i: number) => {
      if (m.count >= m.instanceMatrix.count) return;
      M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, az, tilt)), V.set(w, h, d)); m.setMatrixAt(m.count, M); m.setColorAt(m.count++, col.copy(TONE[(i * 2) % TONE.length]).multiplyScalar(0.84 + 0.1 * hash2(i, 4, 7)));
    };
    // 山頂のまわりを埋める、角ばった岩。道と祠と札のそばには置かない。低いので、歩ける所は変えない
    const boulders = (at: readonly [number, number]) => {
      const cx = (at[1] - t.meta.lonW) * t.meta.mLon, cz = (t.meta.latN - at[0]) * t.meta.mLat;
      for (let i = 0; i < 150; i++) {
        const an = i * 2.39996, d = 1.4 + 12 * Math.sqrt((i + 0.5) / 150), r = 0.35 + 0.75 * hash2(i, 1, 51) ** 1.6, x = cx + Math.cos(an) * d + (hash2(i, 2, 51) - 0.5), z = cz + Math.sin(an) * d + (hash2(i, 3, 51) - 0.5);
        if (trailDistAt(t, x, z) < r + 0.95 || (t.marks?.things ?? []).some((m) => Math.abs(m.x - x) < 9 && Math.abs(m.z - z) < 9 && Math.hypot(m.x - x, m.z - z) < r + 0.5 + (m.len ?? 0) / 2)) continue;
        add(L[i % 4], x, heightBase(t, x, z) + r * (0.5 + 0.45 * hash2(i, 4, 51)), z, hash2(i, 5, 51) * 3.1, r * 2.1, r * 1.7, r * (1.4 + 0.7 * hash2(i, 6, 51)), 0.5 * (hash2(i, 7, 51) - 0.5), i);
      }
    };
    for (const q of rocksOf(t)) if (q.joint) {
      finsOf(t, q).forEach(([e, s, a, b, az, h, , , k = 0.5], i) => {
        const [x, z] = rockXZ(t, q, e, s), y = heightBase(t, x, z), r = Math.PI / 2 - (az * Math.PI) / 180;
        if (!(h > 3 && k < 0.4)) { add(L[k < 0.5 ? 4 : 7 + (i % 3)], x, y + h, z, r, a * 2, h + 1.6, b * 2, 0, i); return; }
        // 山頂の岩：縦と横の割れ目で割れた台の岩 4 つ（すき間をあけて並ぶ）の上に、先の細い、頂の丸い岩が立つ（記録の写真。数とすき間は推定）
        const c = Math.cos(r), n = Math.sin(r), put = (m: number, u: number, v: number, top: number, w: number, hh: number, d: number, yaw: number, tilt: number, j: number) => add(L[m], x + u * c + v * n, y + top, z - u * n + v * c, r + yaw, w, hh, d, tilt, j);
        put(6, 0.12, 0.05, h, a * 1.6, h * 0.86, b * 1.75, 0.06, 0.02, i);
        put(7, -a * 0.72, b * 0.1, h * 0.43, a * 0.92, h * 0.43 + 1.4, b * 1.5, 0.08, 0.03, i + 1); put(8, a * 0.78, -b * 0.2, h * 0.34, a * 0.86, h * 0.34 + 1.4, b * 1.3, -0.12, -0.05, i + 2);
        put(9, a * 0.06, b * 0.86, h * 0.27, a * 0.95, h * 0.27 + 1.3, b * 0.8, 0.14, 0.04, i + 3); put(7, a * 0.1, -b * 0.9, h * 0.38, a * 1.0, h * 0.38 + 1.4, b * 0.78, -0.1, -0.03, i + 4);
      });
      if (q.at && q.fins.length > 5) boulders(q.at);
      if (!q.slab) continue;
      // 根もとの岩、その上から東の空へ約 4 m 突き出した平たい岩、根もとの重しの岩
      const [x0, z0] = rockXZ(t, q, q.slab.e, q.slab.s), y = heightBase(t, x0, z0), az = (q.slab.az * Math.PI) / 180, ux = Math.sin(az), uz = -Math.cos(az), r = Math.atan2(-uz, ux), at = (u: number) => [x0 + ux * u, z0 + uz * u] as const;
      const [[ax, az0], [bx, bz], [cx, cz]] = [at(-0.6), at(1.2), at(-1.2)];
      add(L[8], ax, y + 2.25, az0, r, 2.7, 5, 2.5, 0, 1); add(L[9], bx, y + 3.3, bz, r, 6.2, 1.35, 2.3, -0.05, 2); add(L[7], cx, y + 4.2, cz, r, 1.9, 1.3, 2.1, 0.1, 3);
    }
  }
  /** 岩壁の範囲と色 */
  function wallOf(t: Terrain): RockFace {
    const X = (lon: number) => (lon - t.meta.lonW) * t.meta.mLon, Z = (lat: number) => (t.meta.latN - lat) * t.meta.mLat, rgb = (c: THREE.Color) => [c.r, c.g, c.b] as const, cold = t.season.id === 'winter', a = rgb(cold ? FROST : HAI);
    let b = rgb(cold ? DEAD : BUSH), c = rgb(cold ? DEAD : TURF);
    const f = leafAt(t.season, 2750), G = 2.4, tint = !cold && (f.turn > 0.02 || f.young > 0.02 || f.leaf < 0.98) ? (y: number, x: number, z: number) => leafCol(t, Math.round(y / 40) * 40, hash2(Math.floor(x / G), Math.floor(z / G), 81), hash2(Math.floor(x / G), Math.floor(z / G), 82)).c : null;
    const keep: (readonly [number, number, number])[] = rocksOf(t).flatMap((q) => (q.joint ? [...finsOf(t, q).map((f) => [...rockXZ(t, q, f[0], f[1]), 1] as const), ...(q.slab ? [[...rockMid(t, q), 2] as const, ...[1.5, 3, 4.5].map((u) => { const w = (q.slab!.az * Math.PI) / 180, [x, z] = rockMid(t, q); return [x + Math.sin(w) * u, z - Math.cos(w) * u, 1.6] as const; })] : [])] : []));
    // 碑・道標・札・祠のまわりは、岩にうずめない
    for (const m of t.marks?.things ?? []) if (m.x > X(BOX[2]) && m.x < X(BOX[3]) && m.z > Z(BOX[1]) && m.z < Z(BOX[0]) && !['wareme', 'iwatunnel', 'pegs', 'paint'].includes(m.kind)) keep.push([m.x, m.z, m.kind === 'himon' ? 4 : 1.2]);
    const top = placeByName(t, '宝剣岳');
    const huts = [...t.huts, ...t.blds].filter((h) => h.label !== 'statue' && h.hw * h.hd > 4 && h.x > X(BOX[2]) - 40 && h.x < X(BOX[3]) + 40 && h.z > Z(BOX[1]) - 40 && h.z < Z(BOX[0]) + 40);
    return {
      open: (x, z) => { let d = 99; for (const h of huts) if (Math.abs(h.x - x) < 45 && Math.abs(h.z - z) < 45) d = Math.min(d, hutDist(h, x, z)); return d; },
      x0: X(BOX[2]), x1: X(BOX[3]), z0: Z(BOX[1]), z1: Z(BOX[0]), tones: TONE.map(rgb), scree: rgb(SCREE), keep,
      // 若葉と紅葉のころは、カールの低木と草と同じ日付の色（ハイマツは緑のまま）
      green: (y, m, x, z) => { if (tint) { b = tint(y, x, z); c = grassCol(t, Math.round(y / 40) * 40); } const [p, q, k] = m < 0.5 ? [a, b, smoothstep(0.3, 0.5, m)] : [b, c, smoothstep(0.55, 0.8, m)]; return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]; },
      // 鎖場の道の両わきは、傾きがゆるくても岩
      loose: (x, z) => cragAt(t, x, z),
      bare: (x, z) => Math.max(top ? smoothstep(17, 11, Math.hypot(x - top.x, z - top.z)) : 0, hokenRockAt(t, x, z) * (0.4 + 0.6 * smoothstep(-0.35, 0.15, t.noiseA(x / 7, z / 7)))),
      // 八丁坂の上半分は、ガレの外側に岩壁が迫る
      ridge: (x, z, td) => Math.max(t.ridge ? smoothstep(18, 9, td) * smoothstep(0.15, 0.5, fineWeight(t.ridge, x, z)) : 0, cragAt(t, x, z) ? 0.78 * smoothstep(4.5, 7.5, td) * smoothstep(20, 13, td) : 0),
    };
  }

  /** 毎フレーム呼んでよい（動いたときだけ作り直す） */
  function rebuild(t: Terrain, px: number, pz: number, surf: (x: number, z: number) => number, cx = px, cz = pz) {
    const top = t.region.id === 'kisokoma' ? placeByName(t, '宝剣岳') : undefined;
    if (!top) { if (wall) { wall = key = ''; face.clear(); reset(blocks); } return; }
    const w = `${t.season.id}:${t.season.month}:${t.season.day}`, on = Math.hypot(px - top.x, pz - top.z) < 1100;
    if (w !== wall) { wall = w; key = ''; face.setup(t, wallOf(t)); }
    face.place(t, px, pz, on, surf, `${t.rev}:${w}`, cx, cz);
    const k = on ? `${Math.round(px / 18)}:${Math.round(pz / 18)}:${t.rev}:${w}` : 'off';
    if (k === key) return;
    key = k; blocks ??= make(); reset(blocks);
    if (!on) return;
    named(blocks, t, px, pz); own(blocks, t);
    show(blocks);
  }
  return { group, rebuild, clear() { key = wall = ''; face.clear(); reset(blocks); }, size: face.size };
}
