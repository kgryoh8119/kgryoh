// 第20回湘南国際マラソン（2025-12-07）再現シミュレーション
import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import results from '../data/results2025.json';
import mapJson from '../data/map.json';
import { buildRace, runnerAt, Ev, GUN, LIMIT, START_CLOSE, sweepDistAt, finishClock, type Results, type Runner } from './race';
import { Course } from './course';
import { buildWorld, textSprite, type MapData } from './world';
import { runnerGeometry, spectatorGeometry, crowdMesh, setTRS } from './people';

const map = mapJson as unknown as MapData;
const res = results as unknown as Results;
const U = map.unit;
const course = new Course(map.course, U);
const course10 = new Course(map.course10, U);
const race = buildRace(res, { L: course.L, turns: map.turns, L10: course10.L, turns10: map.turns10 });
const R = race.runners;
const NF = R.filter((r) => r.ev === Ev.Full).length;

// ---- 描画の土台 ----------------------------------------------------------------
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const SKY = new THREE.Color(0xbcd8ee);
scene.background = SKY;
scene.fog = new THREE.Fog(SKY, 3000, 26000);
const camera = new THREE.PerspectiveCamera(40, 1, 1, 200000);
const controls = new MapControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.12;
controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 12; controls.maxDistance = 30000;
controls.screenSpacePanning = false;

scene.add(new THREE.HemisphereLight(0xdfefff, 0x8a8468, 1.1));
const sun = new THREE.DirectionalLight(0xfff2dc, 2.0);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);

buildWorld(scene, map);

// ---- 大会の設営：コースの線・距離表示・関門・スタートとゴール ----------------------
function toWorld(x: number, y: number, h = 0) { return new THREE.Vector3(x, h, -y); }
const P = new Float32Array(4);
function posOn(c: Course, d: number, side: number, h = 0) { // side: 進む向きの左へ（m）
  c.at(d, P);
  return toWorld(P[0] - P[3] * side, P[1] + P[2] * side, h);
}
{
  // コースの青い線（道の中央）
  const pos: number[] = [];
  const addLine = (c: Course, off: number, w: number, y: number) => {
    for (let d = 0; d < c.L - 4; d += 4) {
      const a = posOn(c, d, off), b = posOn(c, d + 4, off);
      c.at(d, P); const nx = -P[3] * w / 2, nz = -P[2] * w / 2; // 左の法線（world の z は -y）
      const q = [a.x + nx, a.z + nz, a.x - nx, a.z - nz, b.x - nx, b.z - nz, b.x + nx, b.z + nz];
      for (const k of [0, 2, 1, 0, 3, 2]) pos.push(q[k * 2], y, q[k * 2 + 1]);
    }
  };
  addLine(course, 0.6, 0.35, 0.3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x2b6cd8, side: THREE.DoubleSide })));
}
const signs: THREE.Object3D[] = [];
function sign(text: string, at: THREE.Vector3, opts: Parameters<typeof textSprite>[1] = {}, pole = 4) {
  const g = new THREE.Group();
  const sp = textSprite(text, opts); sp.position.y = pole + sp.scale.y / 2;
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, pole, 5), new THREE.MeshLambertMaterial({ color: 0x555555 }));
  p.position.y = pole / 2;
  g.add(sp, p); g.position.copy(at); scene.add(g); signs.push(g);
  return { g, sp };
}
for (let k = 5; k <= 40; k += 5) sign(`${k}km`, posOn(course, k * 1000, 9), { bg: 'rgba(30,90,200,0.9)', size: 40 }, 3);
sign('中間点', posOn(course, 21097.5, 9), { bg: 'rgba(30,90,200,0.9)', size: 40 }, 3);
sign('折り返し① 江の島入口', posOn(course, map.turns[0], 0), { bg: 'rgba(230,120,0,0.95)' }, 5);
sign('折り返し② 西湘二宮IC', posOn(course, map.turns[1], 0), { bg: 'rgba(230,120,0,0.95)' }, 5);
sign('10km 折り返し 虹ケ浜', posOn(course10, map.turns10[0], 0), { bg: 'rgba(0,150,110,0.95)', size: 36 }, 4);
const gateSigns = race.gates.map((g) => {
  const s = sign(`${g.name.split(' ')[0]} ${fmtHM(g.close)}`, posOn(course, g.d, 10), { bg: 'rgba(20,140,60,0.95)', size: 38 }, 4);
  return { gate: g, ...s, closed: false };
});
// スタートとゴールのアーチ
function arch(at: THREE.Vector3, dir: number, label: string, color: number) {
  const g = new THREE.Group();
  const m = new THREE.MeshLambertMaterial({ color });
  const w = 22;
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1, 7, 1), m); p.position.set(s * w / 2, 3.5, 0); p.castShadow = true; g.add(p); }
  const top = new THREE.Mesh(new THREE.BoxGeometry(w + 1, 1.6, 1), m); top.position.y = 7.4; top.castShadow = true; g.add(top);
  const sp = textSprite(label, { bg: 'rgba(0,0,0,0)', fg: '#fff', size: 56 }); sp.position.set(0, 7.4, 0.8); sp.scale.multiplyScalar(0.55); g.add(sp);
  g.position.copy(at); g.rotation.y = dir; scene.add(g);
}
course.at(0, P); arch(posOn(course, 0, 2.5), Math.atan2(P[2], -P[3]), 'START', 0x1d4f9c);
course.at(course.L, P); arch(posOn(course, course.L - 2, 0), Math.atan2(P[2], -P[3]), 'FINISH', 0xc0392b);
// 折り返しのコーン
for (const [c, d] of [[course, map.turns[0]], [course, map.turns[1]], [course10, map.turns10[0]]] as [Course, number][]) {
  for (let k = -2; k <= 2; k++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 8), new THREE.MeshLambertMaterial({ color: 0xff6a00 }));
    cone.position.copy(posOn(c, d + 3, k * 1.6, 0.45)); scene.add(cone);
  }
}
// 給水・給食（マイボトル方式。約 2km ごとの給水所と、関門の所の給食）
{
  const tent = new THREE.Group();
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.4, 4), new THREE.MeshLambertMaterial({ color: 0xffffff })); roof.rotation.y = Math.PI / 4; roof.position.y = 3.1;
  const table = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.8, 0.8), new THREE.MeshLambertMaterial({ color: 0x2f7fd0 })); table.position.y = 0.4;
  tent.add(roof, table);
  for (let d = 2500; d < map.turns[0]; d += 2000) {
    const t = tent.clone(); t.position.copy(posOn(course, d, -11)); scene.add(t);
    const t2 = tent.clone(); t2.position.copy(posOn(course, 2 * map.turns[0] - d, -11)); scene.add(t2);
  }
}

// ---- ランナー -----------------------------------------------------------------
const NR = R.length;
const shirt = [0xe74c3c, 0x2e86de, 0xf1c40f, 0x27ae60, 0xffffff, 0x8e44ad, 0xff7f50, 0x1abc9c, 0x34495e, 0xff69b4, 0xf39c12, 0x00b4d8];
const runnersMesh = crowdMesh(runnerGeometry(), NR, (i, c) => {
  const r = R[i];
  c.setHex(shirt[Math.floor(r.hue * shirt.length)]);
  if (r.ev === Ev.Ten) c.lerp(new THREE.Color(0x00c48c), 0.35);
});
scene.add(runnersMesh);
const RM = runnersMesh.instanceMatrix.array as Float32Array;
const crossSortedFull = R.filter((r) => r.ev === Ev.Full).map((r) => r.cross).sort((a, b) => a - b);
const crossSorted10 = R.filter((r) => r.ev === Ev.Ten).map((r) => r.cross).sort((a, b) => a - b);
function countLE(a: number[], t: number) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= t) lo = m + 1; else hi = m; } return lo; }

// 密度（50m ごと）
const BIN = 50;
const binsF = new Float32Array(Math.ceil(course.L / BIN) + 1);
const binsT = new Float32Array(Math.ceil(course10.L / BIN) + 1);
const counts = { wait: 0, run: 0, fin: 0, dnf: 0, wait10: 0, run10: 0, fin10: 0, leader: 0, leader10: 0 };

function placeRunners(t: number, camDist: number) {
  binsF.fill(0); binsT.fill(0);
  for (const k in counts) (counts as any)[k] = 0;
  const crossedF = countLE(crossSortedFull, t), crossed10 = countLE(crossSorted10, t);
  const scale = Math.min(3.2, Math.max(1, camDist / 260));
  const draw = camDist < 6000;
  for (let i = 0; i < NR; i++) {
    const r = R[i];
    const c = r.ev === Ev.Full ? course : course10;
    const s = runnerAt(race, r, t);
    let x = 0, y = 0, cos = 1, sin = 0, h = 0, show = true, sc = scale;
    const lane = 1.4 + (r.lane + 1) * 2.6;
    if (s.state === 0) {
      const ten = r.ev === Ev.Ten;
      if (ten) counts.wait10++; else counts.wait++;
      // 号砲の 40 分前から並ぶ
      const g0 = ten ? race.start10 : GUN;
      if (t < g0 - 2400) { show = false; }
      const ahead = r.seedRank - (ten ? crossed10 : crossedF);
      const back = 3 + Math.max(0, ahead) / 26 * 0.8;
      // スタートラインの後ろへまっすぐ並ぶ（10km は 206m 後ろから）
      c.at(0, P);
      const bk = back + (ten ? 206 : 0), side = lane * 1.6 - 5;
      x = P[0] - P[2] * bk - P[3] * side; y = P[1] - P[3] * bk + P[2] * side;
      cos = -P[3]; sin = P[2];
      h = Math.abs(Math.sin(t * 0.7 + i)) * 0.03;
      if (ten && t < race.start10 - 2400) show = false;
    } else if (s.state === 1) {
      if (r.ev === Ev.Full) { counts.run++; binsF[Math.floor(s.d / BIN)]++; counts.leader = Math.max(counts.leader, s.d); }
      else { counts.run10++; binsT[Math.floor(s.d / BIN)]++; counts.leader10 = Math.max(counts.leader10, s.d); }
      c.at(s.d, P);
      x = P[0] - P[3] * lane; y = P[1] + P[2] * lane;
      cos = -P[3]; sin = P[2];
      const speed = r.net > 0 ? c.L / r.net : 3;
      h = Math.abs(Math.sin((t - r.cross) * speed * 1.9 + i)) * 0.12;
    } else if (s.state === 2) {
      if (r.ev === Ev.Full) counts.fin++; else counts.fin10++;
      // ゴールの後は少し歩いて会場へ（10 分）
      const after = t - finishClock(r);
      if (after > 600) show = false;
      else {
        c.at(c.L, P);
        const w = 4 + after * 0.45;
        x = P[0] + P[2] * w - P[3] * (r.lane * 6); y = P[1] + P[3] * w + P[2] * (r.lane * 6);
        cos = -P[3]; sin = P[2]; sc = scale * 0.98;
      }
    } else {
      counts.dnf++;
      if (t - r.stopT > 1200) show = false; // 収容車・バスで会場へ
      else { c.at(s.d, P); const side = 9 + r.lane * 2; x = P[0] - P[3] * side; y = P[1] + P[2] * side; cos = P[2]; sin = P[3]; }
    }
    if (!show || !draw) { setTRS(RM, i, 0, -1000, 0, 1, 0, 0.0001); continue; }
    setTRS(RM, i, x, h, -y, cos, sin, sc);
  }
  runnersMesh.instanceMatrix.needsUpdate = true;
}

// ---- 車：先導車・最後尾の収容バス --------------------------------------------------
function vehicle(len: number, w: number, hgt: number, color: number, label: string) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, len), new THREE.MeshLambertMaterial({ color })); b.position.y = hgt / 2 + 0.3; b.castShadow = true;
  const win = new THREE.Mesh(new THREE.BoxGeometry(w * 1.01, hgt * 0.3, len * 0.8), new THREE.MeshLambertMaterial({ color: 0x223344 })); win.position.y = hgt * 0.72 + 0.3;
  const sp = textSprite(label, { bg: 'rgba(0,0,0,0.75)', size: 36 }); sp.position.y = hgt + 3; sp.scale.multiplyScalar(0.7);
  g.add(b, win, sp); scene.add(g); return g;
}
const lead = vehicle(4.6, 1.8, 1.5, 0xffffff, '先導車');
const bus = vehicle(11, 2.5, 3.0, 0xd35400, '最後尾 収容バス');
const bus10 = vehicle(7, 2.2, 2.6, 0x16a085, '10km 最後尾');
function placeVehicle(v: THREE.Group, c: Course, d: number, visible: boolean, side = 3.5) {
  v.visible = visible; if (!visible) return;
  c.at(d, P);
  v.position.set(P[0] - P[3] * side, 0, -(P[1] + P[2] * side));
  v.rotation.y = Math.atan2(P[2], -P[3]);
}
const sweep10 = [{ d: 0, t: race.start10 + 600 }, { d: course10.L, t: race.start10 + 120 * 60 }];

// ---- 沿道の応援 ---------------------------------------------------------------
// 西湘バイパス（自動車専用道）には人がいない。会場・江の島・浜辺の公園の前は多め。
interface Fan { d: number; side: number; x: number; y: number; cos: number; sin: number; leave: number; ph: number }
const fans: Fan[] = [];
{
  let seed = 99; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const turn1 = map.turns[0];
  const hot = [{ d: 0, w: 3.5, r: 900 }, { d: turn1, w: 3, r: 700 }, { d: 10800, w: 1.6, r: 500 }, { d: 14200, w: 1.5, r: 500 }, { d: 5100, w: 1.6, r: 600 }];
  for (let d = 0; d < turn1; d += 1) {
    if (map.bp[Math.floor(d / 50)] === '1') continue;
    let dens = 0.16; for (const hz of hot) dens += 0.16 * hz.w * Math.exp(-(((d - hz.d) / hz.r) ** 2));
    for (const side of [-1, 1]) {
      if (rnd() > dens) continue;
      const off = side * (10.5 + rnd() * 3.5);
      course.at(d, P);
      const x = P[0] - P[3] * off, y = P[1] + P[2] * off;
      // 道の方を向く
      const fx = side * P[3], fy = -side * P[2];
      const back = 2 * turn1 - d; // 帰りに同じ所を通る距離
      const tLeave = Math.max(sweepAt(d), sweepAt(back));
      fans.push({ d, side, x, y, cos: fy * -1, sin: fx, leave: tLeave + 900 + rnd() * 900, ph: rnd() * 6.28 });
    }
  }
  // ゴールの会場のまわり
  course.at(course.L, P);
  for (let k = 0; k < 900; k++) {
    const a = 0.25 + rnd() * 2.64, rr = 20 + rnd() * 45; // 陸側（北）の半円
    fans.push({ d: course.L, side: 0, x: P[0] + Math.cos(a) * rr, y: P[1] + Math.sin(a) * rr, cos: Math.cos(a), sin: Math.sin(a), leave: LIMIT + 1800, ph: rnd() * 6.28 });
  }
}
function sweepAt(d: number) { // 収容バスが d を通る時刻
  const s = race.sweep;
  for (let i = 1; i < s.length; i++) if (d <= s[i].d) return s[i - 1].t + (s[i].t - s[i - 1].t) * (d - s[i - 1].d) / (s[i].d - s[i - 1].d);
  return LIMIT;
}
const coats = [0x2c3e50, 0x7f8c8d, 0xc0392b, 0xecf0f1, 0x8e5a2b, 0x1f6fb2, 0x556b2f, 0xe67e22, 0x4b3f72, 0x111111];
const fansMesh = crowdMesh(spectatorGeometry(), fans.length, (i, c) => c.setHex(coats[Math.floor(Math.abs(Math.sin(i * 7.31)) * coats.length) % coats.length]));
scene.add(fansMesh);
const FM = fansMesh.instanceMatrix.array as Float32Array;
function placeFans(t: number, camDist: number, tgt: THREE.Vector3) {
  const scale = Math.min(3.2, Math.max(1, camDist / 260));
  const near2 = Math.max(1500, camDist * 2.5) ** 2;
  const turn1 = map.turns[0];
  for (let i = 0; i < fans.length; i++) {
    const f = fans[i];
    const dx = f.x - tgt.x, dy = -f.y - tgt.z;
    if (t < GUN - 3600 || t > f.leave || dx * dx + dy * dy > near2 || camDist > 6000) { setTRS(FM, i, 0, -1000, 0, 1, 0, 0.0001); continue; }
    // 近くをランナーが通っているほど跳ねる
    const b = Math.floor(f.d / BIN), b2 = Math.floor((2 * turn1 - f.d) / BIN);
    const busy = Math.min(1, ((binsF[b] ?? 0) + (binsF[b2] ?? 0)) / 20);
    const h = busy * Math.max(0, Math.sin(t * 9 + f.ph)) * 0.25;
    setTRS(FM, i, f.x, h, -f.y, f.cos, f.sin, scale, scale * (1 + busy * 0.04));
  }
  fansMesh.instanceMatrix.needsUpdate = true;
}

// ---- 遠くから見たとき：コースの上の人の密度を色の帯で ----------------------------------
const densTex = new THREE.DataTexture(new Uint8Array(binsF.length * 4), binsF.length, 1, THREE.RGBAFormat);
densTex.magFilter = THREE.LinearFilter; densTex.needsUpdate = true;
const densMat = new THREE.ShaderMaterial({
  uniforms: { tex: { value: densTex }, alpha: { value: 1 }, uW: { value: 26 } },
  vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute float aU; attribute vec2 aN; uniform float uW; varying float vU; void main(){ vU=aU; vec3 p=position+vec3(aN.x,0.0,aN.y)*uW; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);\n#include <logdepthbuf_vertex>\n}',
  fragmentShader: '#include <logdepthbuf_pars_fragment>\nuniform sampler2D tex; uniform float alpha; varying float vU; void main(){\n#include <logdepthbuf_fragment>\n vec4 c=texture2D(tex,vec2(vU,0.5)); if(c.a<0.02) discard; gl_FragColor=vec4(c.rgb, c.a*alpha);}',
  transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
});
// 帯の中心は進む向きの左（行きと帰りで道の反対側）。幅は見る距離で変える
const densMesh = (() => {
  const pos: number[] = [], uu: number[] = [], nn: number[] = [];
  const STEPD = 20;
  for (let d = 0; d < course.L - STEPD; d += STEPD) {
    const a = posOn(course, d, 8), b = posOn(course, d + STEPD, 8);
    course.at(d, P); const ax = -P[3], az = -P[2];
    course.at(d + STEPD, P); const bx = -P[3], bz = -P[2];
    // 左右の端：中心 + 法線 × (0〜1) × 幅（左へだけ広げる）
    const verts = [[a.x, a.z, 0, 0], [a.x, a.z, ax, az], [b.x, b.z, bx, bz], [b.x, b.z, 0, 0]];
    const u0 = d / course.L, u1 = (d + STEPD) / course.L, us = [u0, u0, u1, u1];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(verts[k][0], 3, verts[k][1]); nn.push(verts[k][2], verts[k][3]); uu.push(us[k]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aU', new THREE.Float32BufferAttribute(uu, 1));
  g.setAttribute('aN', new THREE.Float32BufferAttribute(nn, 2));
  const m = new THREE.Mesh(g, densMat); m.renderOrder = 5; m.frustumCulled = false; scene.add(m); return m;
})();
function updateDensity(camDist: number) {
  const a = densTex.image.data as Uint8Array;
  for (let i = 0; i < binsF.length; i++) {
    const v = binsF[i] / 120; // 50m に 120 人で最大
    const k = Math.min(1, v);
    // 黄 → 橙 → 赤 → 紫
    const r = 255, g = Math.round(230 - 200 * k), b = Math.round(60 + 120 * Math.max(0, k - 0.6) * 2.5);
    a[i * 4] = r; a[i * 4 + 1] = g; a[i * 4 + 2] = Math.min(255, b); a[i * 4 + 3] = binsF[i] > 0 ? Math.round(110 + 145 * Math.min(1, v * 3)) : 0;
  }
  densTex.needsUpdate = true;
  densMat.uniforms.alpha.value = Math.min(1, Math.max(0, (camDist - 700) / 1500));
  densMat.uniforms.uW.value = Math.max(20, camDist * 0.0045);
  densMesh.visible = densMat.uniforms.alpha.value > 0.01;
}

// ---- 地名 ---------------------------------------------------------------------
const labelLayer = document.getElementById('labels')!;
const labels = map.labels.map(([k, x, y, cat]) => {
  const el = document.createElement('div'); el.className = 'lbl c' + cat; el.textContent = k; labelLayer.appendChild(el);
  return { el, p: new THREE.Vector3(x * U, 8, -y * U), cat };
});
const v3 = new THREE.Vector3();
function placeLabels(camDist: number) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  for (const l of labels) {
    v3.copy(l.p).project(camera);
    const far = camera.position.distanceTo(l.p);
    const big = l.cat === 352 || l.cat === 422 || l.cat === 412;
    const ok = v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1 && far < (big ? 14000 : 5000) && !(camDist > 9000 && !big);
    l.el.style.display = ok ? 'block' : 'none';
    if (ok) l.el.style.transform = `translate(${(v3.x * 0.5 + 0.5) * w}px, ${(-v3.y * 0.5 + 0.5) * h}px) translate(-50%,-100%)`;
  }
}

// ---- 時計と操作 -----------------------------------------------------------------
const T0 = 8 * 3600 + 30 * 60, T1 = 16 * 3600;
let simT = 8 * 3600 + 50 * 60;
let speed = 30; let playing = true;
const $ = (id: string) => document.getElementById(id)!;
const slider = $('time') as HTMLInputElement;
slider.min = String(T0); slider.max = String(T1); slider.step = '10';
slider.oninput = () => { simT = +slider.value; };
$('play').onclick = () => { playing = !playing; $('play').textContent = playing ? '⏸' : '▶'; };
document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) => b.onclick = () => {
  speed = +b.dataset.speed!; document.querySelectorAll('[data-speed]').forEach((x) => x.classList.toggle('on', x === b));
  if (!playing) $('play').click();
});
function fmtHM(t: number) { const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60; return `${h}:${String(m).padStart(2, '0')}`; }
function fmtHMS(t: number) { t = Math.max(0, Math.round(t)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`; }

// カメラ
let follow: null | (() => THREE.Vector3) = null;
let followRunner: Runner | null = null;
function flyTo(target: THREE.Vector3, dist: number, polar = 0.9, azim?: number) {
  const az = azim ?? controls.getAzimuthalAngle();
  controls.target.copy(target);
  camera.position.set(target.x + dist * Math.sin(polar) * Math.sin(az), target.y + dist * Math.cos(polar), target.z + dist * Math.sin(polar) * Math.cos(az));
  controls.update();
}
const views: Record<string, () => void> = {
  start: () => {
    follow = null;
    course.at(0, P); const tgt = toWorld(P[0] - P[2] * 120, P[1] - P[3] * 120);
    // 進む向きの右（海側）・前方から、スタートラインと後ろに並ぶ列を見る
    const fx = P[2], fz = -P[3], rx = P[3], rz = P[2];
    flyTo(tgt, 330, 1.0, Math.atan2(rx + fx * 0.9, rz + fz * 0.9));
  },
  enoshima: () => { follow = null; flyTo(posOn(course, map.turns[0], 0), 700, 0.95, -0.4); },
  chigasaki: () => { follow = null; flyTo(posOn(course, 10800, 0), 600, 0.95, -0.3); },
  ninomiya: () => { follow = null; flyTo(posOn(course, map.turns[1], 0), 600, 0.95, 0.4); },
  finish: () => { follow = null; flyTo(posOn(course, course.L - 30, 0), 230, 1.0, 2.6); },
  all: () => { follow = null; flyTo(posOn(course, 9000, 0, 0), 21000, 0.75, 0.02); },
  leader: () => { followRunner = null; follow = () => posOn(course, Math.max(10, counts.leader), 0); flyTo(follow(), 160, 1.05); },
  bus: () => { followRunner = null; follow = () => posOn(course, Math.max(5, sweepDistAt(race.sweep, simT)), 0); flyTo(follow(), 200, 1.05); },
};
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.onclick = () => views[b.dataset.view!]());
$('pick').onclick = () => {
  const m = ($('target') as HTMLInputElement).value.match(/(\d+):(\d+)/);
  if (!m) return;
  const want = +m[1] * 3600 + +m[2] * 60;
  let best: Runner | null = null;
  for (const r of R) if (r.ev === Ev.Full && r.stopD === Infinity && (!best || Math.abs(r.net - want) < Math.abs(best.net - want))) best = r;
  if (!best) return;
  followRunner = best;
  follow = () => { const s = runnerAt(race, best!, simT); return s.state === 0 ? posOn(course, 0, 0) : posOn(course, s.d, 3); };
  if (simT < best.cross - 300) simT = best.cross - 300;
  flyTo(follow(), 90, 1.1);
};

// グラフ：コースの上の人数（0〜42km）と、ゴールした人数（5 分ごと）
const strip = $('strip') as HTMLCanvasElement, sctx = strip.getContext('2d')!;
const hist = $('hist') as HTMLCanvasElement, hctx = hist.getContext('2d')!;
const finBins = new Float32Array(Math.ceil((LIMIT + 1800 - GUN) / 300));
const finishTimes = R.filter((r) => r.ev === Ev.Full && r.stopD === Infinity).map(finishClock);
for (const f of finishTimes) finBins[Math.floor((f - GUN) / 300)]++;
const finMax = Math.max(...finBins);
function drawCharts(t: number) {
  const W = strip.width, H = strip.height;
  sctx.clearRect(0, 0, W, H);
  sctx.fillStyle = 'rgba(255,255,255,0.08)'; sctx.fillRect(0, 0, W, H);
  const per = 5; // 250m ごとにまとめる
  let mx = 1; const agg: number[] = [];
  for (let i = 0; i < binsF.length; i += per) { let s = 0; for (let k = 0; k < per; k++) s += binsF[i + k] ?? 0; agg.push(s); mx = Math.max(mx, s); }
  mx = Math.max(mx, 400);
  agg.forEach((s, i) => { const x = i / agg.length * W, h = s / mx * (H - 14); sctx.fillStyle = '#ff9f43'; sctx.fillRect(x, H - 12 - h, Math.max(1, W / agg.length), h); });
  sctx.fillStyle = '#9ad'; sctx.font = '10px sans-serif';
  for (let k = 0; k <= 40; k += 10) { const x = k * 1000 / course.L * W; sctx.fillRect(x, H - 12, 1, 4); sctx.fillText(`${k}`, x + 2, H - 2); }
  for (const g of race.gates) { const x = g.d / course.L * W; sctx.fillStyle = t > g.close ? '#e74c3c' : '#2ecc71'; sctx.fillRect(x - 1, 0, 2, 6); }
  const bd = sweepDistAt(race.sweep, t); if (t > START_CLOSE) { sctx.fillStyle = '#e67e22'; sctx.fillRect(bd / course.L * W - 2, H - 22, 4, 10); }
  for (const [d, name] of [[map.turns[0], '江の島'], [map.turns[1], '二宮']] as [number, string][]) { sctx.fillStyle = '#ccd'; sctx.fillText(name, d / course.L * W - 12, 18); }
  // ゴール
  const HW = hist.width, HH = hist.height;
  hctx.clearRect(0, 0, HW, HH); hctx.fillStyle = 'rgba(255,255,255,0.08)'; hctx.fillRect(0, 0, HW, HH);
  for (let i = 0; i < finBins.length; i++) {
    const x = i / finBins.length * HW, h = finBins[i] / finMax * (HH - 14);
    const tb = GUN + i * 300;
    hctx.fillStyle = tb + 300 <= t ? '#54a0ff' : tb < t ? '#54a0ff' : 'rgba(84,160,255,0.22)';
    hctx.fillRect(x, HH - 12 - h, Math.max(1, HW / finBins.length - 0.5), h);
  }
  hctx.fillStyle = '#9ad'; hctx.font = '10px sans-serif';
  for (let hh = 11; hh <= 15; hh++) { const x = (hh * 3600 - GUN) / 300 / finBins.length * HW; hctx.fillRect(x, HH - 12, 1, 4); hctx.fillText(`${hh}時`, x + 2, HH - 2); }
}

// ---- 毎フレーム ----------------------------------------------------------------
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
views.start();
let last = performance.now();
let frame = 0;
function tick(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (playing) simT = Math.min(T1, simT + dt * speed);
  if (simT >= T1) { playing = false; $('play').textContent = '▶'; }
  slider.value = String(simT);
  if (follow) {
    const p = follow(); const dlt = p.clone().sub(controls.target);
    controls.target.add(dlt); camera.position.add(dlt);
  }
  controls.update();
  const camDist = camera.position.distanceTo(controls.target);
  // 影は注視点のまわりだけ
  const tg = controls.target;
  sun.position.set(tg.x - 300, 420, tg.z + 420); sun.target.position.copy(tg);
  const ext = Math.min(900, Math.max(120, camDist * 0.9));
  const sc = sun.shadow.camera; sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 10; sc.far = 2000; sc.updateProjectionMatrix();
  sun.castShadow = camDist < 2500;

  placeRunners(simT, camDist);
  if (frame % 2 === 0) placeFans(simT, camDist, tg);
  updateDensity(camDist);
  placeVehicle(lead, course, counts.leader + 45, counts.leader > 0 && counts.run > 0 && counts.leader < course.L - 40);
  placeVehicle(bus, course, sweepDistAt(race.sweep, simT), simT > START_CLOSE && simT < LIMIT, 4);
  placeVehicle(bus10, course10, sweepDistAt(sweep10, simT), simT > sweep10[0].t && simT < sweep10[1].t, 4);
  for (const s of gateSigns) {
    const closed = simT > s.gate.close;
    if (closed !== s.closed) {
      s.closed = closed;
      const ns = textSprite(`${s.gate.name.split(' ')[0]} ${closed ? '閉鎖' : fmtHM(s.gate.close)}`, { bg: closed ? 'rgba(200,40,40,0.95)' : 'rgba(20,140,60,0.95)', size: 38 });
      ns.position.copy(s.sp.position); s.g.remove(s.sp); s.g.add(ns); s.sp = ns;
    }
  }
  for (const s of signs) s.scale.setScalar(Math.min(6, Math.max(1, camDist / 300)));
  lead.scale.setScalar(Math.min(4, Math.max(1, camDist / 300))); bus.scale.copy(lead.scale); bus10.scale.copy(lead.scale);
  placeLabels(camDist);
  if (frame % 6 === 0) updateHud();
  if (frame % 10 === 0) drawCharts(simT);
  renderer.render(scene, camera);
  frame++;
  requestAnimationFrame(tick);
}

function updateHud() {
  $('clock').textContent = fmtHMS(simT);
  const after = simT - GUN;
  $('since').textContent = after >= 0 ? `号砲から ${fmtHMS(after)}` : `号砲まで ${fmtHMS(-after)}`;
  $('nWait').textContent = counts.wait.toLocaleString();
  $('nRun').textContent = counts.run.toLocaleString();
  $('nFin').textContent = counts.fin.toLocaleString();
  $('nDnf').textContent = counts.dnf.toLocaleString();
  $('nWait10').textContent = counts.wait10.toLocaleString();
  $('nRun10').textContent = counts.run10.toLocaleString();
  $('nFin10').textContent = counts.fin10.toLocaleString();
  $('lead').textContent = counts.run > 0 ? `${(counts.leader / 1000).toFixed(1)}km` : simT > GUN ? 'ゴール' : '—';
  $('busd').textContent = simT > START_CLOSE && simT < LIMIT ? `${(sweepDistAt(race.sweep, simT) / 1000).toFixed(1)}km` : '—';
  const next = race.gates.find((g) => g.close > simT);
  $('gate').textContent = next ? `${next.name}（${(next.d / 1000).toFixed(1)}km）閉鎖 ${fmtHM(next.close)}・あと ${fmtHMS(next.close - simT)}` : (simT < LIMIT ? `フィニッシュ閉鎖 15:30・あと ${fmtHMS(LIMIT - simT)}` : '競技終了');
  const fr = followRunner;
  $('who').style.display = fr ? 'block' : 'none';
  if (fr) {
    const s = runnerAt(race, fr, simT);
    const st = ['スタート待ち', '走行中', '完走', 'リタイア'][s.state];
    const el = s.state === 1 ? simT - fr.cross : s.state === 2 ? fr.net : 0;
    const pace = s.state === 1 && s.d > 200 ? el / (s.d / 1000) : 0;
    $('who').innerHTML = `<b>追いかけ中：${fr.sex ? '女子' : '男子'} ${fr.age * 10}歳代</b><br>記録（ネット）${fmtHMS(fr.net)}・推定グロス ${fmtHMS(finishClock(fr) - GUN)}<br>` +
      `スタート ${fmtHMS(fr.cross)}（ロス ${fmtHMS(fr.cross - GUN)}）<br>${st}${s.state === 1 ? `：${(s.d / 1000).toFixed(2)}km・平均 ${Math.floor(pace / 60)}'${String(Math.round(pace % 60)).padStart(2, '0')}"/km` : ''}`;
  }
}

// 説明
$('about').onclick = () => $('aboutPanel').classList.toggle('show');
$('aboutText').innerHTML = `
<p><b>使ったデータ（実際の記録）</b></p>
<ul>
<li>フルマラソン完走者 <b>${race.stats.finish.toLocaleString()}</b> 人全員のネットタイム・性別・年代（大会公式「年代別順位」）。氏名とゼッケンは使っていません。</li>
<li>出走 ${NF.toLocaleString()} 人・完走率 93.1%、号砲 9:00、制限 6 時間 30 分、スタート閉鎖 9:30、関門 9 か所の距離と閉鎖時刻（大会公式）。</li>
<li>コースと街：国土地理院 地理院タイル（道路中心線・ベクトルタイル）を加工。地図の道路だけで測ったコース長は 42.20km（公式 42.195km と 9m 差）。建物 ${map.buildings.length.toLocaleString()} 棟。</li>
</ul>
<p><b>推定でおぎなった所</b></p>
<ul>
<li>スタートラインを越えた時刻：ゼッケン（申告タイム順）から並び順を推定し、最後尾まで約 20 分で越えるとした。</li>
<li>途中の通過タイム：10km ごとの計測はあるが一覧は非公開。後半の失速（速い人ほど小さい）・スタート直後の渋滞・折り返しの減速を入れた配分で、ネットタイムに合わせた。全完走者が全関門と 15:30 に間に合うことを確かめてある（${race.stats.rescued} 人は配分を調整）。</li>
<li>途中棄権 ${race.stats.dnf.toLocaleString()} 人：タイムも場所も非公開。関門で止められた人（推定 ${Object.entries(race.stats.dnfByGate).filter(([k]) => k.startsWith('第')).reduce((a, [, v]) => a + v, 0)} 人）と体調不良などでやめた人に分けた。</li>
<li>ファンラン 10km（9:50 スタート・虹ケ浜折り返し）${race.stats.ten.toLocaleString()} 人のタイムは、完走数・優勝タイム・制限時間から作った分布。</li>
<li>沿道の応援の人数・場所、松林、建物の高さ（地図に高さが無い）は推定。西湘バイパス区間には応援を置いていない。</li>
</ul>
<p>出典：第20回湘南国際マラソン公式サイト（shonan-kokusai.jp）、国土地理院。</p>`;

requestAnimationFrame(tick);
