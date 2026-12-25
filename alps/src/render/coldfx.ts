// 秋の終わりと冬の細かい物：舞う葉・白い息・小屋の軒のつらら・シモバシラの氷の花（いつ出るかは sim/frost.ts。形と数は推定）
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { breathK, icicleAmt, litterUnder, SHIMO_AT, shimoAmt } from '../sim/frost.ts';
import { dayOfYear, fallAt } from '../sim/season.ts';
import type { GameState } from '../sim/state.ts';
import { snowAt, type HutBox, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { airTemp } from '../sim/weather.ts';
import type { Person } from './people.ts';
import { LAYER_NEAR, patchMaterial } from './shared.ts';

type Y = (x: number, z: number) => number;
type InNear = (x: number, z: number, m?: number) => boolean;
const LEAVES = 30, PUFF = 72;

/** 屋根の軒：傾いた面のいちばん下の、水平な辺。小屋の座標で返す（n は外向き） */
export function eavesOf(g: THREE.BufferGeometry): { ax: number; az: number; bx: number; bz: number; y: number; nx: number; nz: number }[] {
  const p = g.attributes.position, ix = g.index, n = ix ? ix.count : p.count, at = (i: number) => { const k = ix ? ix.getX(i) : i; return new THREE.Vector3(p.getX(k), p.getY(k), p.getZ(k)); };
  type E = { a: THREE.Vector3; b: THREE.Vector3; nx: number; nz: number; u0: number; u1: number; d: number };
  const groups = new Map<number, E[]>();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    const v = [at(i), at(i + 1), at(i + 2)];
    nn.crossVectors(e1.subVectors(v[1], v[0]), e2.subVectors(v[2], v[0]));
    const area = nn.length() / 2;
    if (area < 0.02) continue;
    nn.divideScalar(area * 2);
    if (nn.y < 0.45 || nn.y > 0.985) continue;
    const l = Math.hypot(nn.x, nn.z), nx = nn.x / l, nz = nn.z / l, key = Math.round((Math.atan2(nx, nz) * 180) / Math.PI / 6);
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3];
      if (Math.abs(a.y - b.y) > 0.04 || Math.hypot(a.x - b.x, a.z - b.z) < 0.4 || c.y < a.y + 0.05) continue;
      const ua = a.x * nz - a.z * nx, ub = b.x * nz - b.z * nx;
      const q: E = { a, b, nx, nz, u0: Math.min(ua, ub), u1: Math.max(ua, ub), d: a.x * nx + a.z * nz };
      const list = groups.get(key); if (list) list.push(q); else groups.set(key, [q]);
    }
  }
  const out = [];
  for (const list of groups.values()) for (const q of list) {
    // 同じ屋根の、もっと外の辺があるときは、途中の線
    if (list.some((o) => o !== q && o.d > q.d + 0.04 && o.d < q.d + 9 && o.a.y < q.a.y - 0.01 && o.a.y > q.a.y - 7 && Math.min(o.u1, q.u1) - Math.max(o.u0, q.u0) > 0.2)) continue;
    out.push({ ax: q.a.x, az: q.a.z, bx: q.b.x, bz: q.b.z, y: q.a.y, nx: q.nx, nz: q.nz });
  }
  return out;
}

/** シモバシラの氷の花：茎のまわりに、うすい氷の帯がうずを巻く */
function curl(h: number, seed: number): THREE.BufferGeometry {
  const P: number[] = [], I: number[] = [], N = 16;
  for (let arm = 0; arm < 3; arm++) {
    const b = P.length / 3, a0 = arm * 2.1 + seed;
    for (let i = 0; i <= N; i++) {
      const u = i / N, a = a0 + u * (4.2 + hash2(arm, seed, 1) * 2), r = 0.006 + u * h * (0.4 + 0.25 * hash2(arm, seed, 2)), up = h * (0.65 + 0.35 * Math.sin(u * 5 + arm)) * (1 - 0.45 * u);
      P.push(Math.cos(a) * r, 0.004 * u, Math.sin(a) * r, Math.cos(a) * r * 1.25, up, Math.sin(a) * r * 1.25);
      if (i) I.push(b + i * 2 - 2, b + i * 2 - 1, b + i * 2, b + i * 2, b + i * 2 - 1, b + i * 2 + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

export function createColdFx() {
  const group = new THREE.Group();
  // ---- 舞う葉
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.045, 0.03, 0.008, 0, 0, 0, 0.045, -0.03, 0.008, 0], 3));
  lg.setIndex([0, 1, 2, 0, 2, 3]); lg.computeVertexNormals();
  const leaves = new THREE.InstancedMesh(lg, patchMaterial(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), { key: 'leaf-fly', fresh: 'off' }), LEAVES);
  leaves.layers.set(LAYER_NEAR); leaves.frustumCulled = false; leaves.count = 0;
  const TONE = [0xb08a2c, 0x9c5a24, 0x8a3a1e, 0xc09a3a, 0x7a5a34].map((c) => new THREE.Color(c));
  for (let i = 0; i < LEAVES; i++) leaves.setColorAt(i, TONE[i % TONE.length]);
  const lv = Array.from({ length: LEAVES }, () => ({ x: 0, y: -1e4, z: 0, a: Math.random() * 6, w: 1.5 + Math.random() * 3, k: Math.random() }));
  // ---- 白い息
  const pp = new Float32Array(PUFF * 3), pa = new Float32Array(PUFF * 2), pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('aPuff', new THREE.BufferAttribute(pa, 2));
  const pu = { uH: { value: 600 }, uDay: { value: 1 } };
  const puffs = new THREE.Points(pg, new THREE.ShaderMaterial({
    uniforms: pu, transparent: true, depthWrite: false,
    vertexShader: 'attribute vec2 aPuff; uniform float uH; varying float vA; void main() { vec4 mv = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vA = aPuff.y * smoothstep(0.25, 0.8, -mv.z); gl_PointSize = min(aPuff.x * projectionMatrix[1][1] * uH / -mv.z, uH * 0.4); }',
    fragmentShader: 'uniform float uDay; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = vA * pow(max(0.0, 1.0 - r), 1.6); if (a < 0.004) discard; gl_FragColor = vec4(vec3(0.80, 0.84, 0.88) * mix(0.18, 1.0, uDay), a); }',
  }));
  puffs.layers.set(LAYER_NEAR); puffs.frustumCulled = false; puffs.visible = false; puffs.renderOrder = 6;
  const pf = Array.from({ length: PUFF }, () => ({ t: 9, life: 1, a: 0, s: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }));
  let pn = 0;
  const beat = new WeakMap<Person, { t: number; out: number }>(), head = new THREE.Vector3();
  // ---- つらら・氷の花
  const ice = patchMaterial(new THREE.MeshLambertMaterial({ color: 0xd4e6f0, emissive: 0x40586a, emissiveIntensity: 0.5, transparent: true, opacity: 0.8 }), { key: 'icicle', fresh: 'off' });
  const icicles = new THREE.Mesh(new THREE.BufferGeometry(), ice), flower = new THREE.Mesh(new THREE.BufferGeometry(), patchMaterial(new THREE.MeshLambertMaterial({ color: 0xf4f8fc, emissive: 0x506070, emissiveIntensity: 0.45, side: THREE.DoubleSide, transparent: true, opacity: 0.93 }), { key: 'shimo', fresh: 'off' }));
  for (const m of [icicles, flower]) { m.layers.set(LAYER_NEAR); m.frustumCulled = false; m.visible = false; }
  group.add(leaves, puffs, icicles, flower);
  let iceSig = '', shiSig = '';
  const eaves = new WeakMap<THREE.BufferGeometry, ReturnType<typeof eavesOf>>();
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);

  function buildIcicles(t: Terrain, doy: number, huts: { mesh: THREE.Mesh; hb: HutBox }[], px: number, pz: number) {
    const P: number[] = [], I: number[] = [];
    for (const h of huts) {
      if (Math.hypot(h.hb.x - px, h.hb.z - pz) > 260) continue;
      const amt = icicleAmt(doy, h.hb.floor, snowAt(t, h.hb.x, h.hb.z) > 0.15);
      if (amt < 0.05) continue;
      let list = eaves.get(h.mesh.geometry);
      if (!list) eaves.set(h.mesh.geometry, list = eavesOf(h.mesh.geometry));
      const cs = Math.cos(h.mesh.rotation.y), sn = Math.sin(h.mesh.rotation.y);
      for (const [i, e] of list.entries()) {
        // 日の当たる側（南から東・西まで）。+z が南
        if (-e.nx * sn + e.nz * cs < -0.25 || e.y < h.hb.floor + 1.6) continue;
        const L = Math.hypot(e.bx - e.ax, e.bz - e.az), n = Math.min(80, Math.round(L / 0.22));
        for (let k = 0; k < n; k++) {
          const r1 = hash2(k, i, 401), r2 = hash2(k, i, 402), clump = 0.35 + 0.65 * hash2(Math.floor((k * 0.22) / 1.3), i, 403);
          if (r1 > 0.95 * amt * clump + 0.12) continue;
          const u = (k + r2) / n, lx = e.ax + (e.bx - e.ax) * u + e.nx * -0.02, lz = e.az + (e.bz - e.az) * u + e.nz * -0.02;
          const x = h.mesh.position.x + lx * cs + lz * sn, z = h.mesh.position.z - lx * sn + lz * cs, y = e.y + 0.01, len = (0.2 + 0.6 * r2 * r2 * clump) * (0.5 + 0.5 * amt), r = 0.012 + 0.022 * len / 0.8, b = P.length / 3;
          for (let q = 0; q < 5; q++) { const a = (q / 5) * Math.PI * 2; P.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r); }
          P.push(x, y - len, z);
          for (let q = 0; q < 5; q++) I.push(b + ((q + 1) % 5), b + q, b + 5);
        }
      }
    }
    icicles.geometry.dispose();
    const g = icicles.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
    icicles.visible = I.length > 0;
  }
  function buildShimo(t: Terrain, surf: Y, inNear: InNear) {
    const gs: THREE.BufferGeometry[] = [];
    for (const [i, [lat, lon]] of SHIMO_AT.entries()) {
      const at = shimoSpot(t, lat, lon);
      if (!at || !inNear(at.x, at.z, 12)) continue;
      const n = 5 + Math.floor(hash2(i, 3, 411) * 11);
      for (let k = 0; k < n; k++) {
        const h = 0.02 + 0.08 * hash2(k, i, 412), al = (hash2(k, i, 413) - 0.5) * 7, off = 0.95 + hash2(k, i, 414) * 0.9, x = at.x + at.dx * al - at.dz * off * at.side, z = at.z + at.dz * al + at.dx * off * at.side;
        gs.push(curl(h, k + i * 20).translate(x, surf(x, z) + 0.01, z));
      }
    }
    flower.geometry.dispose();
    flower.geometry = gs.length ? mergeGeometries(gs) : new THREE.BufferGeometry();
    flower.visible = gs.length > 0;
  }

  return {
    group,
    /** @param people 主人公と、近くの人 */
    update(s: GameState, dt: number, o: { px: number; pz: number; people: Iterable<Person>; huts: { mesh: THREE.Mesh; hb: HutBox }[]; surf: Y; inNear: InNear; redo: boolean; low: boolean; room: boolean; day: number; h: number }) {
      const t = s.terrain, doy = dayOfYear(s.season.month, s.season.day) + s.day, free = s.sandbox, wv = free ? Math.max(1, s.weather.now.wind * 0.6) : s.env.windOut, wx = Math.sin(s.wind.dir), wz = Math.cos(s.wind.dir);
      // 舞う葉
      const drop = fallAt(s.season, s.player.y + t.region.vegShift * 0.5).drop;
      const fly = !o.low && !o.room && drop > 0.05 && drop < 0.9 && wv > (free ? 0.5 : 4) && litterUnder(t, o.px, o.pz) > 0.02 ? Math.round(Math.min(1, 0.34 + (wv - 4) / 10) * LEAVES) : 0;
      leaves.count = fly > 0 ? Math.max(10, fly) : 0;
      if (leaves.count) {
        for (let i = 0; i < leaves.count; i++) {
          const q = lv[i], g = q.y > -9e3 ? o.surf(q.x, q.z) : 0;
          if (q.y < g + 0.02 || Math.hypot(q.x - o.px, q.z - o.pz) > 16) { const a = Math.random() * 6.283, r = 2 + Math.random() * 12; q.x = o.px + Math.cos(a) * r - wx * 3; q.z = o.pz + Math.sin(a) * r - wz * 3; q.y = o.surf(q.x, q.z) + 0.3 + Math.random() * 6; }
          q.a += dt * q.w;
          const v = Math.min(5, 0.4 + wv * 0.35) * (0.6 + 0.5 * q.k);
          q.x += (wx * v + Math.sin(q.a * 1.3) * 0.5) * dt; q.z += (wz * v + Math.cos(q.a) * 0.5) * dt; q.y -= (0.75 + 0.5 * q.k + 0.35 * Math.sin(q.a * 2)) * dt;
          leaves.setMatrixAt(i, M.compose(V.set(q.x, q.y, q.z), Q.setFromEuler(E.set(Math.sin(q.a) * 1.1, q.a * 0.7, Math.cos(q.a * 1.3) * 1.1)), ONE));
        }
        leaves.instanceMatrix.needsUpdate = true;
      }
      // 白い息：主人公と、10 m 以内の人
      const k = o.room ? 0 : breathK(free ? airTemp(doy, s.clock, s.player.y, s.weather) : s.env.airC, wv) * (s.weather.now.fog > 0.01 ? 0.5 : 1);
      let live = false;
      if (k > 0.03) for (const p of o.people) {
        if (!p.root.visible) continue;
        const r = p.root.position;
        if (Math.hypot(r.x - o.px, r.z - o.pz) > 10) continue;
        let b = beat.get(p);
        if (!b) beat.set(p, b = { t: Math.random() * 3, out: 0 });
        b.t -= dt;
        if (b.t <= 0) { b.t = s.player.moving ? 2 + Math.random() : 4; b.out = 5; }
        if (b.out > 0 && Math.random() < dt * 14) {
          b.out--;
          p.headWorld(head);
          const yaw = p.root.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw), q = pf[pn++ % PUFF], sp = s.player.moving ? 1.1 : 0;
          Object.assign(q, { t: 0, life: 1 + Math.random() * 0.8, a: 0.14 + 0.5 * k, s: 0.7 + Math.random() * 0.6, x: head.x + fx * 0.24, y: head.y - 0.05, z: head.z + fz * 0.24, vx: fx * (1.15 + sp), vy: -0.12, vz: fz * (1.15 + sp) });
        }
      }
      for (let i = 0; i < PUFF; i++) {
        const q = pf[i];
        if (q.t >= q.life) { pa[i * 2 + 1] = 0; pa[i * 2] = 0; continue; }
        live = true; q.t += dt;
        const u = Math.min(1, q.t / q.life), f = Math.max(0, 1 - dt * 2.4), w = Math.min(4, wv) * 0.5;
        q.vx = q.vx * f + wx * w * (1 - f); q.vz = q.vz * f + wz * w * (1 - f); q.vy = q.vy * f + 0.14 * (1 - f);
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        pp[i * 3] = q.x; pp[i * 3 + 1] = q.y; pp[i * 3 + 2] = q.z;
        pa[i * 2] = (0.07 + 0.3 * Math.sqrt(u)) * q.s; pa[i * 2 + 1] = q.a * Math.min(1, q.t * 9) * (1 - u) ** 1.4;
      }
      puffs.visible = live;
      if (live) { pg.attributes.position.needsUpdate = pg.attributes.aPuff.needsUpdate = true; pu.uH.value = o.h; pu.uDay.value = o.day; }
      // つらら・氷の花（場所か日が変わったときだけ作り直す）
      const is = `${t.region.id}:${t.rev}:${doy}:${Math.round(o.px / 60)}:${Math.round(o.pz / 60)}:${o.huts.length}`;
      if (is !== iceSig) { iceSig = is; buildIcicles(t, doy, o.huts, o.px, o.pz); }
      const am = shimoAmt(s), ss = am > 0.02 ? `${is}:${o.redo ? Math.random() : ''}` : '';
      if (ss !== shiSig && (o.redo || !ss || shiSig === '' || !shiSig.startsWith(is))) { shiSig = am > 0.02 ? `${is}:` : ''; if (am > 0.02) buildShimo(t, o.surf, o.inNear); else flower.visible = false; }
      if (flower.visible) (flower.material as THREE.Material).opacity = 0.93 * Math.min(1, am * 1.5);
    },
  };
}
/** 氷の花の場所：道の上のいちばん近い点と、道の向き。北側の道ばた */
export function shimoSpot(t: Terrain, lat: number, lon: number): { x: number; z: number; dx: number; dz: number; side: 1 | -1 } | null {
  const x = (lon - t.meta.lonW) * t.meta.mLon, z = (t.meta.latN - lat) * t.meta.mLat;
  let best: { x: number; z: number; dx: number; dz: number; side: 1 | -1 } | null = null, bd = 150;
  for (const tr of t.trails) if (tr.kind === 'path') for (let i = 1; i < tr.pts.length; i++) {
    const a = tr.pts[i - 1], b = tr.pts[i], d = Math.hypot(b.x - x, b.z - z), l = Math.hypot(b.x - a.x, b.z - a.z);
    if (d < bd && l > 0.1) { bd = d; const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l; best = { x: b.x, z: b.z, dx, dz, side: dx > 0 ? -1 : 1 }; }
  }
  return best;
}
