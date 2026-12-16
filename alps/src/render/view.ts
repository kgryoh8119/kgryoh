// 3D の描画：地形・木・岩・山小屋・登山道・落石・雨・カメラ
import * as THREE from 'three';
import type { GameState } from '../sim/state.ts';
import { S, heightAt, type Terrain, type SurfaceId } from '../sim/terrain.ts';
import { SURF_RGB } from '../sim/mapimage.ts';
import { makeNoise2 } from '../sim/noise.ts';
import { mulberry32 } from '../sim/rng.ts';
import { shakeAmp } from '../sim/rockfall.ts';
import { createHiker, type Hiker } from './hiker.ts';

export interface Label {
  el: HTMLElement;
  pos: THREE.Vector3;
}

export interface View {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  cam: { yaw: number; pitch: number; dist: number };
  hiker: Hiker;
  setTerrain(t: Terrain): void;
  render(s: GameState | null, dt: number): void;
  /** カメラの向き（画面の前方向をワールドの x,z で） */
  forward(): [number, number];
  /** 3D の点を画面の座標へ */
  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean };
  resize(): void;
}

/** でこぼこの岩：同じ位置の頂点は同じだけ動かす（面が割れないように） */
function lumpy(g: THREE.BufferGeometry, seed: number, k0: number, dk: number, flat: number): THREE.BufferGeometry {
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const hsh = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * 0.618) * 43758.5453;
    const k = k0 + dk * (hsh - Math.floor(hsh));
    pos.setXYZ(i, x * k, y * k * flat, z * k);
  }
  g.computeVertexNormals();
  return g;
}

const sRGB = (rgb: [number, number, number], k = 1) => new THREE.Color().setRGB((rgb[0] / 255) * k, (rgb[1] / 255) * k, (rgb[2] / 255) * k, THREE.SRGBColorSpace);

export function createView(canvas: HTMLCanvasElement, labelsEl: HTMLElement): View {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const sky = new THREE.Color(0x9cc4e8);
  scene.background = sky.clone();
  scene.fog = new THREE.FogExp2(sky.clone(), 0.00035);

  const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 8000);
  const hemi = new THREE.HemisphereLight(0xdfeeff, 0x4a4036, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 10; sc.far = 900;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  const world = new THREE.Group();
  scene.add(world);
  const hiker = createHiker();
  scene.add(hiker.root);

  // 落石（使い回し）
  const rockGeo = lumpy(new THREE.IcosahedronGeometry(1, 1), 5, 0.75, 0.4, 0.85);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x77706a, roughness: 0.95, flatShading: true });
  const rockPool: THREE.Mesh[] = [];
  const rockGroup = new THREE.Group();
  scene.add(rockGroup);

  // 雨（カメラのまわりだけ）
  const RAIN = 1800;
  const rainPos = new Float32Array(RAIN * 6);
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xaabbcc, transparent: true, opacity: 0.5 }));
  rain.frustumCulled = false;
  scene.add(rain);
  const rainSeed = new Float32Array(RAIN * 3);
  const rr = mulberry32(9);
  for (let i = 0; i < RAIN * 3; i++) rainSeed[i] = rr();

  // 崩落・迂回の表示
  const markGroup = new THREE.Group();
  scene.add(markGroup);
  let markRev = '';

  let terrain: Terrain | null = null;
  let terrainMesh: THREE.Mesh | null = null;
  let terrainRev = -1;
  let trailsGroup: THREE.Group | null = null;
  const labels: Label[] = [];

  const cam = { yaw: -Math.PI * 0.5, pitch: 0.36, dist: 16 };
  const camPos = new THREE.Vector3();
  const look = new THREE.Vector3();
  let first = true;

  function setTerrain(t: Terrain) {
    terrain = t;
    world.clear();
    for (const l of labels) l.el.remove();
    labels.length = 0;
    terrainMesh = buildTerrainMesh(t);
    world.add(terrainMesh);
    world.add(buildVegetation(t));
    trailsGroup = buildTrails(t, []);
    world.add(trailsGroup);
    world.add(buildShelters(t));
    world.add(buildHuts(t));
    for (const p of t.places) {
      const el = document.createElement('div');
      el.className = 'label ' + p.kind;
      el.innerHTML = `<b>${p.name}</b><span></span>`;
      labelsEl.appendChild(el);
      const y = p.kind === 'peak' && p.id === 'yari' ? t.spire.top + 8 : p.y + (p.kind === 'hut' ? 10 : 4);
      labels.push({ el, pos: new THREE.Vector3(p.x, y, p.z) });
    }
    terrainRev = t.rev;
    markRev = '';
    first = true;
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();

  const tmp = new THREE.Vector3();
  function project(x: number, y: number, z: number) {
    tmp.set(x, y, z).project(camera);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    return { x: ((tmp.x + 1) / 2) * w, y: ((1 - tmp.y) / 2) * h, visible: tmp.z < 1 && tmp.z > -1 };
  }

  let time = 0;
  function render(s: GameState | null, dt: number) {
    time += dt;
    if (s && terrain && s.terrain !== terrain) setTerrain(s.terrain);
    if (s && terrain && terrain.rev !== terrainRev && terrainMesh) {
      updateTerrainMesh(terrainMesh, terrain);
      terrainRev = terrain.rev;
      // 崩れた所の道は消す
      if (trailsGroup) world.remove(trailsGroup);
      trailsGroup = buildTrails(terrain, s.collapses);
      world.add(trailsGroup);
    }
    const t = terrain;
    // ---- 天気・時刻
    const hour = s ? s.clock : 9;
    const w = s?.weather.now;
    const fog = w ? w.fog : 0.0004;
    const storm = w ? Math.min(1, w.rain) : 0;
    const day = Math.max(0, Math.min(1, (Math.sin(((hour - 6) / 12) * Math.PI) + 0.25) / 0.6));
    const clearSky = new THREE.Color(0x9cc4e8).lerp(new THREE.Color(0xf0a070), Math.max(0, 0.6 - day) * 0.6);
    const fogSky = new THREE.Color(0xc5cbd0);
    const stormSky = new THREE.Color(0x5d656e);
    const skyNow = clearSky.clone().lerp(fogSky, Math.min(1, fog / 0.02)).lerp(stormSky, storm * 0.85).multiplyScalar(0.25 + 0.75 * day);
    (scene.background as THREE.Color).copy(skyNow);
    const f = scene.fog as THREE.FogExp2;
    f.color.copy(skyNow);
    f.density = fog;
    sun.intensity = (2.4 * (1 - 0.75 * Math.min(1, fog / 0.015)) * (1 - 0.6 * storm)) * day;
    hemi.intensity = 0.35 + 0.65 * day;

    // ---- 登山者・カメラ
    const px = s ? s.player.x : t ? t.width / 2 : 0;
    const pz = s ? s.player.z : t ? t.depth / 2 : 0;
    const py = s ? s.player.y : t ? heightAt(t, px, pz) : 0;
    if (s) {
      hiker.root.visible = true;
      hiker.sync(s, dt);
    } else hiker.root.visible = false;
    const sunAz = ((hour - 12) / 12) * Math.PI;
    sun.position.set(px - Math.sin(sunAz) * 300, py + 260 + 200 * day, pz - 220);
    sun.target.position.set(px, py, pz);

    const cp = Math.cos(cam.pitch), spch = Math.sin(cam.pitch);
    const want = new THREE.Vector3(px - Math.sin(cam.yaw) * cp * cam.dist, py + 1.4 + spch * cam.dist, pz - Math.cos(cam.yaw) * cp * cam.dist);
    if (!s) {
      // タイトル画面：ゆっくり回る
      cam.yaw += dt * 0.05;
    }
    if (t) {
      const ground = heightAt(t, want.x, want.z) + 1.2;
      if (want.y < ground) want.y = ground;
    }
    if (first) { camPos.copy(want); first = false; } else camPos.lerp(want, Math.min(1, dt * 6));
    look.set(px, py + 1.2, pz);
    // 揺れ
    let shake = s ? shakeAmp(s.quake) : 0;
    if (s?.player.mode === 'slide' && s.player.slide) shake = Math.max(shake, Math.min(0.5, Math.hypot(s.player.slide.vx, s.player.slide.vz) / 25));
    camera.position.copy(camPos);
    if (shake > 0) {
      const a = shake * 0.45;
      camera.position.x += Math.sin(time * 37.1) * a + Math.sin(time * 23.3) * a * 0.6;
      camera.position.y += Math.sin(time * 41.7) * a * 0.8;
      camera.position.z += Math.sin(time * 29.9) * a;
    }
    camera.lookAt(look);

    // ---- 落石
    if (s) {
      while (rockPool.length < s.rocks.length) {
        const m = new THREE.Mesh(rockGeo, rockMat);
        m.castShadow = true;
        rockPool.push(m);
        rockGroup.add(m);
      }
      for (let i = 0; i < rockPool.length; i++) {
        const m = rockPool[i];
        const r = s.rocks[i];
        if (!r) { m.visible = false; continue; }
        m.visible = true;
        m.position.set(r.x, r.y, r.z);
        // 小石は遠くから見えないので、少し大きめに描く
        m.scale.setScalar(Math.max(0.22, r.r * 1.4));
        m.rotation.set(r.rx, r.id, r.rz);
      }
    }

    // ---- 雨
    rain.visible = storm > 0.05;
    if (rain.visible) {
      const wind = s ? s.env.wind : 0;
      const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
      const n = Math.floor(RAIN * Math.min(1, storm));
      for (let i = 0; i < RAIN; i++) {
        const o = i * 6;
        if (i >= n) { rainPos.fill(0, o, o + 6); continue; }
        const fall = (rainSeed[i * 3 + 1] * 30 - time * 22) % 30;
        const x = cx + (rainSeed[i * 3] - 0.5) * 50 + fall * wind * 0.04;
        const z = cz + (rainSeed[i * 3 + 2] - 0.5) * 50;
        const y = cy + 12 + (fall < 0 ? fall + 30 : fall) - 20;
        rainPos[o] = x; rainPos[o + 1] = y; rainPos[o + 2] = z;
        rainPos[o + 3] = x + wind * 0.05; rainPos[o + 4] = y - 1.0; rainPos[o + 5] = z;
      }
      (rainGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // ---- 崩落・迂回
    if (s) {
      const key = s.collapses.length + ':' + (s.detour ? s.detour.length : 0);
      if (key !== markRev) {
        markRev = key;
        markGroup.clear();
        for (const c of s.collapses) markGroup.add(collapseMarker(c.x, heightAt(s.terrain, c.x, c.z), c.z, c.r));
        if (s.detour) {
          const g = new THREE.BufferGeometry().setFromPoints(s.detour.map((q) => new THREE.Vector3(q.x, q.y + 0.3, q.z)));
          const line = new THREE.Line(g, new THREE.LineDashedMaterial({ color: 0xff8c1a, dashSize: 2, gapSize: 1.2, depthTest: false, transparent: true }));
          line.computeLineDistances();
          line.renderOrder = 5;
          markGroup.add(line);
          // 目印の小旗
          const flagMat = new THREE.MeshBasicMaterial({ color: 0xff8c1a });
          const flagGeo = new THREE.ConeGeometry(0.25, 0.7, 6);
          for (let i = 0; i < s.detour.length; i += 3) {
            const q = s.detour[i];
            const f = new THREE.Mesh(flagGeo, flagMat);
            f.position.set(q.x, q.y + 0.6, q.z);
            f.rotation.x = Math.PI;
            markGroup.add(f);
          }
        }
      }
    }

    // ---- 地名の札
    for (const l of labels) {
      const pr = project(l.pos.x, l.pos.y, l.pos.z);
      const d = Math.hypot(l.pos.x - px, l.pos.z - pz);
      const show = pr.visible && d < (fog > 0.01 ? 120 : 1600) && d > 6;
      l.el.style.display = show ? '' : 'none';
      if (show) {
        l.el.style.transform = `translate(${pr.x.toFixed(0)}px, ${pr.y.toFixed(0)}px) translate(-50%, -100%)`;
        (l.el.lastChild as HTMLElement).textContent = d > 60 ? `${Math.round(d / 10) * 10}m` : '';
      }
    }

    renderer.render(scene, camera);
  }

  return {
    renderer, scene, camera, cam, hiker, setTerrain, render, project, resize,
    forward() {
      return [Math.sin(cam.yaw), Math.cos(cam.yaw)];
    },
  };
}

// ---------------------------------------------------------------- 地形

const GRAVEL = sRGB([150, 140, 126]);

function terrainColors(t: Terrain, colors: Float32Array, i0 = 0, i1 = t.nx * t.nz - 1) {
  const n = makeNoise2(t.seed + 99);
  const c = new THREE.Color();
  for (let i = i0; i <= i1; i++) {
    const ix = i % t.nx, iz = (i - ix) / t.nx;
    const x = ix * t.cell, z = iz * t.cell;
    const s = t.surf[i] as SurfaceId;
    let rgb = SURF_RGB[s];
    // 道は細い帯で別に描くので、地形は下地の色にする
    if (s === S.TRAIL || s === S.CHAIN) rgb = SURF_RGB[t.ground[i] as SurfaceId];
    const v = 0.86 + 0.22 * n(x / 9, z / 9) + 0.08 * n(x / 40, z / 40);
    // 樹林帯の地面は暗く、標高が高い岩は少し青みがかる
    const dark = s === S.FOREST ? 0.7 : 1;
    c.copy(sRGB(rgb, v * dark));
    // 高い所の草地は、ほとんど砂礫
    if (s === S.MEADOW || (s !== t.surf[i] && t.ground[i] === S.MEADOW)) c.lerp(GRAVEL, Math.max(0, Math.min(0.85, (t.h[i] - 2650) / 400)));
    if (s === S.ROCK || s === S.SCREE) c.lerp(new THREE.Color(0x8a8f99), Math.max(0, Math.min(0.25, (t.h[i] - 2900) / 800)));
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
}

function buildTerrainMesh(t: Terrain): THREE.Mesh {
  const { nx, nz, cell } = t;
  const pos = new Float32Array(nx * nz * 3);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const i = iz * nx + ix;
      pos[i * 3] = ix * cell;
      pos[i * 3 + 1] = t.h[i];
      pos[i * 3 + 2] = iz * cell;
    }
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let k = 0;
  for (let iz = 0; iz < nz - 1; iz++) {
    for (let ix = 0; ix < nx - 1; ix++) {
      const a = iz * nx + ix, b = a + 1, c = a + nx, d = c + 1;
      // heightAt と同じ分け方（b–c の対角線）
      idx[k++] = a; idx[k++] = c; idx[k++] = b;
      idx[k++] = b; idx[k++] = c; idx[k++] = d;
    }
  }
  const colors = new Float32Array(nx * nz * 3);
  terrainColors(t, colors);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0 }));
  m.receiveShadow = true;
  m.castShadow = false;
  return m;
}

function updateTerrainMesh(m: THREE.Mesh, t: Terrain) {
  const g = m.geometry;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  for (let i = 0; i < t.nx * t.nz; i++) arr[i * 3 + 1] = t.h[i];
  pos.needsUpdate = true;
  const col = g.attributes.color as THREE.BufferAttribute;
  terrainColors(t, col.array as Float32Array);
  col.needsUpdate = true;
  g.computeVertexNormals();
}

// ---------------------------------------------------------------- 木・ハイマツ・岩

function buildVegetation(t: Terrain): THREE.Group {
  const grp = new THREE.Group();
  const rng = mulberry32(t.seed + 11);
  const trees: THREE.Matrix4[] = [], pines: THREE.Matrix4[] = [], stones: THREE.Matrix4[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let iz = 1; iz < t.nz - 1; iz++) {
    for (let ix = 1; ix < t.nx - 1; ix++) {
      const i = iz * t.nx + ix;
      const s = t.surf[i];
      if (t.trailDist[i] < 3.5) continue;
      const x = ix * t.cell + (rng() - 0.5) * t.cell, z = iz * t.cell + (rng() - 0.5) * t.cell;
      if (s === S.FOREST && rng() < 0.55) {
        const h = 7 + rng() * 7;
        // 森林限界に近いほど低くなる
        const k = Math.max(0.35, Math.min(1, (t.treeline[i] - t.h[i]) / 120));
        p.set(x, heightAt(t, x, z) - 0.5, z);
        q.setFromAxisAngle(up, rng() * 6.28);
        sc.set(2.0 * k, h * k, 2.0 * k);
        trees.push(m.compose(p, q, sc).clone());
      } else if (s === S.HAIMATSU && rng() < 0.5) {
        p.set(x, heightAt(t, x, z), z);
        q.setFromAxisAngle(up, rng() * 6.28);
        const r = 1.5 + rng() * 2.2;
        sc.set(r, 0.5 + rng() * 0.4, r * (0.7 + rng() * 0.5));
        pines.push(m.compose(p, q, sc).clone());
      } else if ((s === S.SCREE && rng() < 0.08) || (s === S.ROCK && rng() < 0.03) || (s === S.MEADOW && rng() < 0.02)) {
        p.set(x, heightAt(t, x, z), z);
        q.setFromEuler(new THREE.Euler(rng() * 3, rng() * 3, rng() * 3));
        const r = 0.3 + rng() * rng() * 1.6;
        sc.set(r, r * 0.7, r);
        stones.push(m.compose(p, q, sc).clone());
      }
    }
  }
  const coneGeo = new THREE.ConeGeometry(1, 1, 7);
  coneGeo.translate(0, 0.5, 0);
  const treeMesh = new THREE.InstancedMesh(coneGeo, new THREE.MeshStandardMaterial({ color: 0x24452c, roughness: 0.9 }), trees.length);
  trees.forEach((mm, i) => treeMesh.setMatrixAt(i, mm));
  treeMesh.castShadow = true;
  treeMesh.receiveShadow = true;
  const pineGeo = new THREE.IcosahedronGeometry(1, 1);
  const pineMesh = new THREE.InstancedMesh(pineGeo, new THREE.MeshStandardMaterial({ color: 0x35552e, roughness: 1, flatShading: true }), pines.length);
  pines.forEach((mm, i) => pineMesh.setMatrixAt(i, mm));
  pineMesh.receiveShadow = true;
  const stoneGeo = new THREE.DodecahedronGeometry(1, 0);
  const stoneMesh = new THREE.InstancedMesh(stoneGeo, new THREE.MeshStandardMaterial({ color: 0x8b8580, roughness: 1, flatShading: true }), stones.length);
  stones.forEach((mm, i) => stoneMesh.setMatrixAt(i, mm));
  stoneMesh.castShadow = true;
  stoneMesh.receiveShadow = true;
  grp.add(treeMesh, pineMesh, stoneMesh);
  return grp;
}

// ---------------------------------------------------------------- 登山道（細い帯）と鎖場の杭

function buildTrails(t: Terrain, holes: { x: number; z: number; r: number }[]): THREE.Group {
  const grp = new THREE.Group();
  const posts: THREE.Matrix4[] = [];
  const m = new THREE.Matrix4();
  for (const tr of t.trails) {
    const P = tr.pts;
    const pos = new Float32Array(P.length * 6);
    const col = new Float32Array(P.length * 6);
    const idx: number[] = [];
    const cTrail = sRGB(SURF_RGB[S.TRAIL]), cChain = sRGB([200, 120, 70]), cEsc = sRGB([190, 170, 130]);
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z;
      const L = Math.hypot(dx, dz) || 1;
      dx /= L; dz /= L;
      const w = 0.55;
      const lx = P[i].x - dz * w, lz = P[i].z + dx * w, rx = P[i].x + dz * w, rz = P[i].z - dx * w;
      pos.set([lx, heightAt(t, lx, lz) + 0.15, lz, rx, heightAt(t, rx, rz) + 0.15, rz], i * 6);
      const c = P[i].chain ? cChain : tr.id === 'yarisawa' ? cEsc : cTrail;
      col.set([c.r, c.g, c.b, c.r, c.g, c.b], i * 6);
      const gone = (q: { x: number; z: number }) => holes.some((h) => Math.hypot(q.x - h.x, q.z - h.z) < h.r + 1.5);
      if (i < P.length - 1 && !gone(P[i]) && !gone(P[i + 1])) {
        const o = i * 2;
        idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
      }
      if (P[i].chain && i % 4 === 0) {
        const y = heightAt(t, rx, rz);
        m.makeTranslation(rx + dz * 0.3, y + 0.5, rz - dx * 0.3);
        posts.push(m.clone());
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }));
    mesh.receiveShadow = true;
    grp.add(mesh);
  }
  const postGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.0, 5);
  const postMesh = new THREE.InstancedMesh(postGeo, new THREE.MeshStandardMaterial({ color: 0x555a60, metalness: 0.6, roughness: 0.4 }), posts.length);
  posts.forEach((mm, i) => postMesh.setMatrixAt(i, mm));
  grp.add(postMesh);
  return grp;
}

function buildShelters(t: Terrain): THREE.Group {
  const grp = new THREE.Group();
  const geo = lumpy(new THREE.DodecahedronGeometry(1, 1), t.seed + 3, 0.85, 0.25, 0.8);
  const rr = mulberry32(t.seed + 3);
  const mat = new THREE.MeshStandardMaterial({ color: 0x7d7670, roughness: 1, flatShading: true });
  for (const s of t.shelters) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(s.x, s.y, s.z);
    m.scale.setScalar(s.r);
    m.rotation.y = rr() * 6;
    m.castShadow = true;
    m.receiveShadow = true;
    grp.add(m);
  }
  return grp;
}

function buildHuts(t: Terrain): THREE.Group {
  const grp = new THREE.Group();
  const wall = new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.9 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x9c2f2a, roughness: 0.7 });
  for (const h of t.huts) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(h.hw * 2, h.height * 0.6, h.hd * 2), wall);
    body.position.y = h.height * 0.3;
    const r = new THREE.Mesh(new THREE.CylinderGeometry(h.hd * 1.25, h.hd * 1.25, h.hw * 2.1, 3, 1), roof);
    r.rotation.z = Math.PI / 2;
    r.rotation.x = Math.PI / 2;
    r.scale.set(1, 1, 0.55);
    r.position.y = h.height * 0.6 + h.hd * 0.3;
    body.castShadow = r.castShadow = true;
    body.receiveShadow = true;
    g.add(body, r);
    // 土台は斜面に埋める
    const base = new THREE.Mesh(new THREE.BoxGeometry(h.hw * 2, 6, h.hd * 2), new THREE.MeshStandardMaterial({ color: 0x6b6660, roughness: 1 }));
    base.position.y = -3;
    g.add(base);
    g.position.set(h.x, h.y, h.z);
    grp.add(g);
  }
  return grp;
}

function collapseMarker(x: number, y: number, z: number, r: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
  const bar = new THREE.BoxGeometry(5, 0.6, 0.6);
  const a = new THREE.Mesh(bar, mat), b = new THREE.Mesh(bar, mat);
  a.rotation.z = Math.PI / 4;
  b.rotation.z = -Math.PI / 4;
  const x0 = new THREE.Group();
  x0.add(a, b);
  x0.position.y = 6;
  const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.6, r, 40), new THREE.MeshBasicMaterial({ color: 0xff3b1f, side: THREE.DoubleSide, transparent: true, opacity: 0.6, depthTest: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 1.5;
  ring.renderOrder = 4;
  g.add(x0, ring);
  g.position.set(x, y, z);
  g.userData.billboard = x0;
  return g;
}
