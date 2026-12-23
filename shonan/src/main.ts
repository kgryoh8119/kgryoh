// 第20回湘南国際マラソン（2025-12-07）再現シミュレーション
import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import EVENT from '@event';
import { buildRace, runnerAt, hms, Ev, Kind, GUN, LIMIT, START_CLOSE, sweepDistAt, finishClock, finalize, NT, STEP, WATER_KM, FOOD, MEDIC, TOILET_KM, type Results, type Runner, type Profile } from './race';
import { Course } from './course';
import { buildRoadside } from './roadside';
import { buildOrtho } from './ortho';
import { buildWorld, paveAreas, terraceWalls, textSprite, Ground, ROAD_Y, URBAN, type MapData } from './world';
import { personGeometry, Crowd, Mode, CYCLE, CLIP_SPEED } from './people';
import { makeSky, makeFar, sunDir } from './sky';
import { Sound, toWav, type Ear } from './audio';
import { makeBoards, board, type KmBoard } from './kmsigns';
import type { StartBlock } from './event-types';
import { makeHeli, heliFromModel, type Heli, type HeliModelOpt } from './heli';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const KM_SIDE = 11.2; // 看板は進む向きの左の端
import { makeGate, makeStartTower, START_TOP, type Gate } from './gates';
import { guardStyle, guestStyle, kidStyle, medicStyle, runnerStyle, spectatorStyle, staffStyle } from './styles';

const map = EVENT.map;
const res = EVENT.results;
const U = map.unit;
const course = new Course(map.course, U);
const course10 = new Course(map.course10, U);
const race = buildRace(res, { L: course.L, turns: map.turns, L10: course10.L, turns10: map.turns10 });
const R = race.runners;
const SHONAN = EVENT.extras === 'shonan'; // 湘南だけの飾り・ミニ種目・説明
const NF = R.filter((r) => r.ev === Ev.Full).length;

// ---- 描画の土台 ----------------------------------------------------------------
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
/** 書き出しモード（#export=1）：大きさ・コマ数・テロップ */
const EXP = (() => {
  const q = new URLSearchParams(location.hash.slice(1));
  return q.get('export') ? { w: +(q.get('w') ?? 3840), h: +(q.get('h') ?? 2160), fps: +(q.get('fps') ?? 60), cap: q.get('cap') !== '0' } : null;
})();
// 画質（スマホは軽く）：画素の細かさ・影・人を描く範囲。選んだものはこのブラウザに覚える
const QUALITY = {
  high: { pr: 2, shadow: true, near: 1 },
  mid: { pr: 1.25, shadow: true, near: 0.7 },
  low: { pr: 1, shadow: false, near: 0.45 },
};
type QName = keyof typeof QUALITY;
const MOBILE = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
const autoQ = (): QName => (MOBILE ? 'low' : devicePixelRatio > 1.5 ? 'mid' : 'high');
let qSel = (localStorage.getItem('shonan-quality') ?? 'auto') as QName | 'auto';
let Q = QUALITY[EXP ? 'high' : qSel === 'auto' ? autoQ() : qSel] ?? QUALITY.high;
renderer.setPixelRatio(Math.min(Q.pr, devicePixelRatio));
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

URBAN.on = !!EVENT.urban;
const G = new Ground(map);
for (const t of EVENT.terraces ?? []) G.addTerrace(t.ring, (a) => t.wall.includes(t.ring.indexOf(a)));
G.levelRoads(map.roads); // 広い道の路面を横断面でいちばん高い地面に合わせる
EVENT.dropBuildings?.(map);
if (EVENT.woods) { // 林：外周の中に少しずらして植える（地図の木は 0.5m 単位）
  const add: number[] = [];
  for (const ring of EVENT.woods) {
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 7) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 7) {
      const jx = x + Math.sin(x * 12.9 + y * 78.2) * 2.5, jy = y + Math.sin(x * 39.3 - y * 11.1) * 2.5;
      let inside = false; // 外周の内側か（交差数）
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > jy) !== (yj > jy) && jx < (xj - xi) * (jy - yi) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) add.push(Math.round(jx / map.unit), Math.round(jy / map.unit));
    }
  }
  map.trees = map.trees.concat(add);
}
buildWorld(scene, map, G);
// 空・遠くの山・太陽（大会の日の時刻ごと）
const sky = makeSky(); scene.add(sky.mesh); scene.background = null;
if (EVENT.far) {
  const dm = map.dem;
  scene.add(makeFar(EVENT.far, { x0: dm.x0, y0: dm.y0, x1: dm.x0 + dm.nx * dm.step, y1: dm.y0 + dm.ny * dm.step }, new THREE.Color(0xc4d6e6)));
}
const sunV = new THREE.Vector3();
const SCALE = course.L / 42195; // race.ts と同じ距離の補正

// ---- 大会の設営：コースの線・距離表示・関門・スタートとゴール ----------------------
/** 地図の (x, y) → three.js。高さは地面（橋の上は橋桁）＋h */
function toWorld(x: number, y: number, h = 0) { return new THREE.Vector3(x, G.stand(x, y) + h, -y); }
const P = new Float32Array(4);
function posOn(c: Course, d: number, side: number, h = 0) { // side: 進む向きの左へ（m）。高さはコースの中心（道は横に水平）
  c.at(d, P);
  const x = P[0] - P[3] * side, y = P[1] + P[2] * side;
  return new THREE.Vector3(x, G.stand(x, y, P[0], P[1]) + h, -y);
}
/** 物をコースの横に置く。物の +Z が進む向き、+X が左 */
const tankStaff: number[] = []; // 給水タンク車の横の人（人の表が出来てから置く）
function placeOn(o: THREE.Object3D, c: Course, d: number, side: number, yaw = 0) {
  o.position.copy(posOn(c, d, side)); c.at(d, P); o.rotation.y = Math.atan2(P[2], -P[3]) + yaw; scene.add(o); return o;
}
{
  // コースの青い線（道の中央）
  const pos: number[] = [];
  const addLine = (c: Course, off: number, w: number, y: number) => {
    for (let d = 0; d < c.L - 4; d += 4) {
      const a = posOn(c, d, off), b = posOn(c, d + 4, off);
      c.at(d, P); const nx = -P[3] * w / 2, nz = -P[2] * w / 2; // 左の法線（world の z は -y）
      const q = [a.x + nx, a.z + nz, a.x - nx, a.z - nz, b.x - nx, b.z - nz, b.x + nx, b.z + nz];
      const ys = [a.y, a.y, b.y, b.y];
      for (const k of [0, 2, 1, 0, 3, 2]) pos.push(q[k * 2], ys[k] + y, q[k * 2 + 1]);
    }
  };
  addLine(course, 0.6, 0.35, 0.045); // 道の中央線（+0.031m 前後）より上に
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x2b6cd8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })));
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
// 遠くから見たときの目印（近くでは本物の看板が見えるので隠す）
const farSigns: THREE.Object3D[] = [];
for (let k = 5; k <= 40; k += 5) farSigns.push(sign(`${k}km`, posOn(course, k * 1000 * SCALE, 9), { bg: 'rgba(30,90,200,0.9)', size: 40 }, 3).g);
farSigns.push(sign('中間点', posOn(course, 21097.5 * SCALE, 9), { bg: 'rgba(30,90,200,0.9)', size: 40 }, 3).g);
map.turns.forEach((d, i) => sign(EVENT.turnNames[i] ?? '折り返し', posOn(course, d, 0), { bg: 'rgba(230,120,0,0.95)' }, 5));
map.turns10.forEach((d, i) => sign(EVENT.turnNames10?.[i] ?? '10km 折り返し', posOn(course10, d, 0), { bg: 'rgba(0,150,110,0.95)', size: 36 }, 4));
const gateSigns = race.gates.map((g) => {
  const s = sign(`${g.name.split(' ')[0]} ${fmtHM(g.close)}`, posOn(course, g.d, 10), { bg: 'rgba(20,140,60,0.95)', size: 38 }, 4);
  return { gate: g, ...s, closed: false };
});
// スタートとゴールのゲート（当日の写真から。スタートは同じつくりで推定）
const gates: Gate[] = [];
{ // フィニッシュのゲート（当日の写真から）
  const d = course.L - 2;
  const gt = SHONAN ? makeGate('FINISH', [['FULL', GUN], ['10K', race.start10]], 12) : makeGate('FINISH', [['FULL', GUN]], 22, true); // 駐車場の中の通路（写真：幅 10m ほど）
  course.at(d, P); gt.group.position.copy(posOn(course, d, 0)); gt.group.rotation.y = Math.atan2(P[2], -P[3]);
  scene.add(gt.group); gates.push(gt);
}
// スタートの台（道の右＝海側）と、道を横切る青い計測マット
const START_SIDE = EVENT.start.side;
if (EVENT.start.kind === 'tower') {
  const startTower = makeStartTower();
  course.at(0, P); startTower.position.copy(posOn(course, 1.5, START_SIDE)); startTower.rotation.y = Math.atan2(P[2], -P[3]);
  scene.add(startTower);
} else {
  const gt = makeGate('START', [['FULL', GUN]], 22, !SHONAN);
  course.at(0, P); gt.group.position.copy(posOn(course, 0, 0)); gt.group.rotation.y = Math.atan2(P[2], -P[3]);
  scene.add(gt.group); gates.push(gt);
}
if (!SHONAN && map.turns10.length === 0 && course10.L > 1000) { // 短い種目のゴールが別の所（東京の 10.7km は日本橋）
  const d = course10.L - 2, gt = makeGate('FINISH', [[EVENT.tenName ?? '10km', race.start10]], 22, true);
  course10.at(d, P); gt.group.position.copy(posOn(course10, d, 0)); gt.group.rotation.y = Math.atan2(P[2], -P[3]);
  scene.add(gt.group); gates.push(gt);
}
// 見出し
document.title = `${EVENT.title} 再現シミュレーション`;
document.querySelector('#top h1')!.textContent = document.title;
if (EVENT.tenName) { // 短い種目の名前（東京は 10.7km）
  document.querySelector('#top .grid div.h:nth-of-type(7)')!.textContent = EVENT.tenName;
  document.querySelector('#meEv option[value="1"]')!.textContent = EVENT.tenName;
}
document.querySelector('#top .sub')!.textContent = EVENT.sub ?? `${EVENT.date} ${EVENT.route}　公式記録 ${res.net.length.toLocaleString()} 人分から再現`;
{
  const mat = new THREE.Mesh(new THREE.BoxGeometry(17, 0.03, 2.4), new THREE.MeshLambertMaterial({ color: 0x1f5fbf }));
  course.at(0, P); mat.position.copy(posOn(course, 0, -1, 0.02)); mat.rotation.y = Math.atan2(P[2], -P[3]); mat.receiveShadow = true; scene.add(mat);
}
if (EVENT.paved) paveAreas(scene, G, EVENT.paved);
terraceWalls(scene, G);
// 交通規制の解除：コースのその場所を最後に通る収容車（行きと帰りで同じ道を通る所は遅い方）の 10 分後にコーンを片づけ、
// その 15 分後から車が戻る（コース誘導マニュアル：往路から順に解除、センターコーンは復路の最後尾のあと）
const reopen = (() => {
  const cell = 40, grid = new Map<number, number[]>(), kk = (x: number, y: number) => Math.floor(x / cell) * 100000 + Math.floor(y / cell);
  for (let d = 0; d <= course.L; d += 10) { course.at(d, P); const k = kk(P[0], P[1]); const l = grid.get(k); if (l) l.push(d); else grid.set(k, [d]); }
  const at = (x: number, y: number) => {
    let t = -Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const d of grid.get((Math.floor(x / cell) + i) * 100000 + Math.floor(y / cell) + j) ?? []) {
      course.at(d, P); if ((P[0] - x) ** 2 + (P[1] - y) ** 2 < 32 * 32) t = Math.max(t, sweepAt(d));
    }
    return t;
  };
  // コースの距離ごと（20m）の解除時刻
  const byD = new Float64Array(Math.ceil(course.L / 20) + 1);
  for (let i = 0; i < byD.length; i++) { course.at(Math.min(course.L, i * 20), P); byD[i] = at(P[0], P[1]); }
  return { at, d: (d: number) => byD[Math.max(0, Math.min(byD.length - 1, Math.round(d / 20)))] };
})();
const CONE_CLEAR = 600, CAR_BACK = 900;
const RS = buildRoadside(scene, G, map, course, (x, y) => { const t = reopen.at(x, y); return t > -Infinity ? t + CONE_CLEAR : Infinity; });
console.log('roadside', { ...RS, junctions: RS.junctions.length, coneMeshes: RS.coneMeshes.length, coneT: RS.coneT.length });
// 規制が解けたあとの車：コースに沿って左の 2 車線を進む（日本は左側通行）。60m に 1 台くらい
const traffic = (() => {
  const geo = mergeGeometries([
    new THREE.BoxGeometry(1.72, 0.75, 4.4).translate(0, 0.62, 0), new THREE.BoxGeometry(1.55, 0.6, 2.3).translate(0, 1.27, -0.25),
  ]);
  const N = Math.floor(course.L / 60);
  const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), N);
  const cols = [0xf2f2f0, 0xf2f2f0, 0xc8cbd0, 0x2a2c30, 0x1f3f7a, 0x9b2a2a, 0x6d7177, 0xe9e2d0];
  const base: number[] = [], v: number[] = [], side: number[] = [], col: THREE.Color[] = [];
  let r = 12345; const R = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  for (let i = 0; i < N; i++) {
    base.push(i * 60 + R() * 40); const fast = R() < 0.5; side.push(fast ? 2.1 : 5.4); v.push(fast ? 13 + R() * 3 : 10 + R() * 2);
    col.push(new THREE.Color(cols[Math.floor(R() * cols.length)])); im.setColorAt(i, col[i]);
  }
  im.count = 0; im.castShadow = true; im.frustumCulled = false; scene.add(im);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  const T = [...map.turns, course.L];
  return (t: number) => {
    let n = 0;
    for (let i = 0; i < N; i++) {
      const d = (base[i] + v[i] * (t - GUN)) % course.L;
      if (d < 80 || d > course.L - 420 || T.some((x) => Math.abs(d - x) < 70)) continue;
      if (t < reopen.d(d) + CONE_CLEAR + CAR_BACK) continue;
      course.at(d, P); q.setFromAxisAngle(up, Math.atan2(P[2], -P[3]));
      m.compose(posOn(course, d, side[i]), q, one); im.setMatrixAt(n, m); im.setColorAt(n, col[i]); n++;
    }
    im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  };
})();
/** 今の時刻で残っているコースの真ん中のコーンの数（遅く片づける順に並んでいる） */
function updateCones(t: number) {
  let lo = 0, hi = RS.coneT.length; while (lo < hi) { const m = (lo + hi) >> 1; if (RS.coneT[m] > t) lo = m + 1; else hi = m; }
  for (const m of RS.coneMeshes) m.count = lo;
}
console.log('ortho', buildOrtho(scene, G, map));
EVENT.decorate?.({ scene, G, map, course, nearSigns: [] });
// 折り返し（2025 年の大会の動画から）
//  江の島入口：交差点の中で右へ U ターン。中央分離帯の先に白い「折返し」の立て看板、白い帯のオレンジのコーン、
//              その先は青い大型バスと白いワゴンで道をふさぐ
//  二宮：西湘バイパスのコンクリートの分離帯が切れた所で右へ U ターン。分離帯の端に同じ立て看板とオレンジのコーン、
//        その先に白い大型バス 2 台、上に歩道橋。分離帯の向こう（北の擁壁ぎわ）に給水車と白いワゴン
//  10km の虹ケ浜：写真が無いので、看板とコーンだけ
{
  const coneGeo = (bodyC: number, bandC: number, baseC: number) => {
    const body = new THREE.CylinderGeometry(0.05, 0.2, 0.62, 12); body.translate(0, 0.35, 0);
    const band = new THREE.CylinderGeometry(0.14, 0.172, 0.16, 12); band.translate(0, 0.33, 0);
    const base = new THREE.BoxGeometry(0.44, 0.05, 0.44); base.translate(0, 0.025, 0);
    const pos: number[] = [], nor: number[] = [], col: number[] = [];
    for (const [g, c] of [[body, bodyC], [band, bandC], [base, baseC]] as [THREE.BufferGeometry, number][]) {
      const ng = g.toNonIndexed(); ng.computeVertexNormals(); const cc = new THREE.Color(c);
      pos.push(...ng.getAttribute('position').array); nor.push(...ng.getAttribute('normal').array);
      for (let i = 0; i < ng.getAttribute('position').count; i++) col.push(cc.r, cc.g, cc.b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return geo;
  };
  const cones: THREE.Vector3[] = [];
  const lam = (c: number) => new THREE.MeshLambertMaterial({ color: c });
  const shadowed = <T extends THREE.Object3D>(o: T) => { o.traverse((m) => { m.castShadow = true; }); return o; };
  const box = (g: THREE.Group, w: number, h: number, l: number, c: number, x: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), lam(c)); m.position.set(x, y, z); g.add(m); return m; };
  const wheelG = new THREE.CylinderGeometry(0.5, 0.5, 0.3, 14); wheelG.rotateZ(Math.PI / 2);
  const wheels = (g: THREE.Group, xs: number, zs: number[], r: number) => { for (const z of zs) for (const x of [-xs, xs]) { const w = new THREE.Mesh(wheelG, lam(0x1a1a1a)); w.scale.setScalar(r / 0.5); w.position.set(x, r, z); g.add(w); } };
  // 物の向き：+z が前（運転席）
  const bigBus = (bodyC: number, winC: number, stripeC: number) => {
    const g = new THREE.Group();
    box(g, 2.5, 2.5, 11, bodyC, 0, 1.75, 0); box(g, 2.54, 0.85, 9.6, winC, 0, 2.3, -0.4); box(g, 2.52, 1.3, 0.06, winC, 0, 2.15, 5.5);
    box(g, 2.56, 0.14, 11.02, stripeC, 0, 1.68, 0); box(g, 2.3, 0.12, 10.6, 0xdfe4ea, 0, 3.02, 0);
    wheels(g, 1.15, [-3.8, 3.6], 0.5); return shadowed(g);
  };
  const van = () => { const g = new THREE.Group(); box(g, 1.9, 1.6, 4.7, 0xf2f2f0, 0, 1.15, 0); box(g, 1.94, 0.6, 3.6, 0x222a33, 0, 1.45, 0.3); wheels(g, 0.9, [-1.5, 1.5], 0.36); return shadowed(g); };
  const tanker = () => { // 給水車：白い運転台に、銀色のタンクと荷台の枠
    const g = new THREE.Group(); box(g, 2.0, 2.1, 1.8, 0xf4f4f2, 0, 1.45, 2.6); box(g, 2.02, 0.7, 0.05, 0x222a33, 0, 1.9, 3.52);
    box(g, 2.1, 0.25, 5.0, 0x777b80, 0, 0.75, -0.9);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 3.6, 16), lam(0xc9ccd0)); t.rotation.x = Math.PI / 2; t.position.set(0, 1.65, -1.1); g.add(t);
    box(g, 2.1, 1.6, 0.06, 0xa9b3bd, 0, 2.2, 1.6); wheels(g, 0.95, [-2.4, 2.4], 0.42); return shadowed(g);
  };
  // 「折返し」の立て看板（白い板に黒い字と右へ回る矢印。A 型の脚）。+x の向きから来る人に見せる
  const signTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 384;
    const x2 = cv.getContext('2d')!;
    x2.fillStyle = '#fafafa'; x2.fillRect(0, 0, 256, 384); x2.strokeStyle = '#222'; x2.lineWidth = 6; x2.strokeRect(8, 8, 240, 368);
    x2.fillStyle = '#111'; x2.font = 'bold 64px sans-serif'; x2.textAlign = 'center'; x2.fillText('折返し', 128, 86);
    x2.lineWidth = 26; x2.beginPath(); x2.moveTo(88, 350); x2.lineTo(88, 190); x2.arc(128, 190, 40, Math.PI, 0); x2.lineTo(168, 250); x2.stroke();
    x2.beginPath(); x2.moveTo(132, 248); x2.lineTo(204, 248); x2.lineTo(168, 310); x2.closePath(); x2.fill();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  })();
  const turnSign = () => {
    const g = new THREE.Group();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.2), new THREE.MeshLambertMaterial({ map: signTex }));
    face.rotation.y = -Math.PI / 2; face.position.set(-0.02, 1.0, 0); g.add(face);
    box(g, 0.02, 1.2, 0.8, 0xe8e8e8, 0, 1.0, 0);
    for (const z of [-0.36, 0.36]) {
      const leg = box(g, 0.04, 1.6, 0.04, 0x9a9a9a, 0.25, 0.75, z); leg.rotation.z = 0.33;
      box(g, 0.04, 0.45, 0.04, 0x9a9a9a, 0, 0.2, z);
    }
    return shadowed(g);
  };
  // 折り返しの点の座標系：a は進む向き（m）、l は左（m）。折り返しの点ではコースの向きが逆になるので、少し手前の向きを使う
  const frame = (c: Course, d: number) => {
    c.at(d - 6, P); const fx = P[2], fy = P[3]; c.at(d, P); const ox = P[0], oy = P[1];
    const at = (a: number, l: number, h = 0) => { const x = ox + fx * a - fy * l, y = oy + fy * a + fx * l; return new THREE.Vector3(x, G.stand(x, y, ox, oy) + h, -y); };
    const yaw = Math.atan2(fy, fx); // 物の +x を進む向きへ
    const put = (o: THREE.Object3D, a: number, l: number, turn = 0) => { o.position.copy(at(a, l)); o.rotation.y = yaw + turn; scene.add(o); };
    return { at, put };
  };
  const BACK = -Math.PI / 2; // 車の前（+z）を戻る向き（来る人の方）へ
  if (!SHONAN) { // ほかの大会：写真が無いので、折り返しの点に立て看板とコーンだけ（推定）
    for (const [c, ds] of [[course, map.turns], [course10, map.turns10]] as [Course, number[]][]) for (const d of ds) {
      const { at, put } = frame(c, d);
      for (const [a, l] of [[0, 0], [1.4, 0.9], [1.4, -0.9], [-3, 0], [-6, 0], [-9, 0]]) cones.push(at(a, l));
      for (let l = -7.5; l <= 7.5; l += 2.5) cones.push(at(8, l));
      put(turnSign(), 1.8, 0);
    }
  } else { // 湘南
  { // 江の島入口
    const { at, put } = frame(course, map.turns[0]);
    for (const [a, l] of [[0, 0], [1.2, 0.8], [1.2, -0.8], [-3, 0], [-6, 0]]) cones.push(at(a, l));          // 分離帯の先と回る所
    for (let l = -9; l <= 9; l += 3) cones.push(at(9, l));                                                     // その先をふさぐ列
    for (const [a, l] of [[3, 7.5], [3, -7.5], [-2, 8.5], [-2, -8.5]]) cones.push(at(a, l));                   // 交差点の角
    put(turnSign(), 1.8, 0);
    put(bigBus(0x37557f, 0x1d2a3a, 0xe9edf2), 15, 2.5, Math.PI);   // 横向きに道をふさぐ
    put(van(), 14, -7, Math.PI / 2 + 0.25);
  }
  { // 二宮
    const { at, put } = frame(course, map.turns[1]);
    for (const [a, l] of [[0.6, 0], [2, 1], [2, -1], [4, 0]]) cones.push(at(a, l));                        // 分離帯の端と回る所
    for (let l = 1.5; l <= 9; l += 2.5) cones.push(at(11, l));                                              // 西向きの道をふさぐ列
    for (let a = 13; a <= 30; a += 4) cones.push(at(a, 0.6));
    put(turnSign(), 1.6, 0);
    put(bigBus(0xf3f3f1, 0x26303a, 0x9fb4c8), 30, 2.6, BACK);
    put(bigBus(0xf3f3f1, 0x26303a, 0x9fb4c8), 31, 6.0, BACK);
    put(tanker(), -14, -9.6, BACK);
    put(van(), -2, -9.8, BACK);
    // 歩道橋（青緑の桁と手すり、両端に橋脚）
    const br = new THREE.Group(), W = 34;
    box(br, 2.4, 0.7, W, 0x4f8f86, 0, 5.6, 0); box(br, 2.4, 0.05, W, 0x8e9a98, 0, 5.98, 0);
    for (const x of [-1.15, 1.15]) { box(br, 0.06, 1.1, W, 0x9fb8b2, x, 6.5, 0); for (let z = -W / 2; z <= W / 2; z += 1.2) box(br, 0.04, 1.1, 0.04, 0x9fb8b2, x, 6.5, z); }
    for (const z of [-W / 2 + 1, W / 2 - 1]) box(br, 0.7, 5.3, 0.7, 0x6f8c88, 0, 2.65, z);
    put(shadowed(br), 42, 0);
  }
  { // 10km 虹ケ浜
    const { at, put } = frame(course10, map.turns10[0]);
    for (const [a, l] of [[0, 0], [1.4, 0.9], [1.4, -0.9], [-3, 0], [-6, 0]]) cones.push(at(a, l));
    put(turnSign(), 1.8, 0);
  }
  }
  // 2t の給水タンク車（公式マニュアル：水かけ・近くの給水ポイントの補充用。止めたまま動かない）。待避所・道ばたの左に
  for (const km of EVENT.waterTanks ?? []) {
    const d = km * 1000 * SCALE; if (d > course.L - 20) continue;
    const near = WATER_KM.some((k) => Math.abs(k * 1000 * SCALE - d) < 14); // 給水ポイントと重ならないよう先へ
    const dd = d + (near ? 18 : 0);
    const { put } = frame(course, dd + 6);
    put(tanker(), 0, 12.4, Math.PI / 2);
    tankStaff.push(dd + 3);
  }
  const im = new THREE.InstancedMesh(coneGeo(0xf26a1e, 0xf4f4f4, 0x2a2a2a), new THREE.MeshLambertMaterial({ vertexColors: true }), cones.length);
  const m4 = new THREE.Matrix4();
  cones.forEach((v, i) => im.setMatrixAt(i, m4.makeTranslation(v.x, v.y, v.z)));
  im.castShadow = true; scene.add(im);
}
// ---- 給水・給食・救護所・トイレ・1km ごとの表示 --------------------------------------
// 物は進む向きの左（往路は山側、復路は海側）。ボランティアはオレンジのベスト
const nearSigns: THREE.Object3D[] = []; // 近くで見るときだけ出す札
function smallSign(text: string, bg: string, y: number, z = 0) {
  const sp = textSprite(text, { bg, size: 40 }); sp.scale.multiplyScalar(0.3); sp.position.set(0, y, z); nearSigns.push(sp); return sp;
}
const lam = (c: number) => new THREE.MeshLambertMaterial({ color: c });
const matTable = lam(0xf0f0ee), matPole = lam(0x8a8a8a), matJug = lam(0x2f7fd0), matCanopy = lam(0xf7f7f5), matCanopyB = lam(0x2a6bb8);
const matBooth = lam(0x86bcd9), matDoor = lam(0x3d6f96), matFood = lam(0xd9a441), matCot = lam(0x5a7fa8);
const geoTable = new THREE.BoxGeometry(0.75, 0.75, 3.6); geoTable.translate(0, 0.375, 0);
const geoJug = new THREE.CylinderGeometry(0.17, 0.17, 0.42, 10); geoJug.translate(0, 0.96, 0);
const geoPole = new THREE.CylinderGeometry(0.04, 0.04, 2.5, 5); geoPole.translate(0, 1.25, 0);
function canopy(g: THREE.Group, w: number, len: number, z0: number, mat: THREE.Material) {
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, len), mat); top.position.set(0, 2.55, z0 + len / 2); top.castShadow = true; g.add(top);
  for (const sx of [-1, 1]) for (const sz of [0, 1]) { const p = new THREE.Mesh(geoPole, matPole); p.position.set(sx * w / 2, 0, z0 + sz * len); g.add(p); }
}
function tableWith(g: THREE.Group, z: number, item: 'jug' | 'food', x = 0) {
  const t = new THREE.Mesh(geoTable, matTable); t.position.set(x, 0, z); t.castShadow = true; g.add(t);
  for (let j = 0; j < 4; j++) {
    const m = item === 'jug' ? new THREE.Mesh(geoJug, matJug) : new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.6), matFood);
    m.position.set(x, item === 'jug' ? 0 : 0.79, z - 1.35 + j * 0.9); g.add(m);
  }
}

// 沿道にいる人（応援・ボランティア）。1 回のインスタンス描画で
interface Person { x: number; y: number; h: number; cos: number; sin: number; d: number; d2: number; from: number; to: number; ph: number; rnd: number; staff: boolean; act: number; fixed?: boolean; kind?: number /* 1 警備員 2 救護 */ }
const people: Person[] = [];
let prng = 99; const rnd = () => { prng = (prng * 16807) % 2147483647; return prng / 2147483647; };
function sweepAt(d: number) { // 収容バスが d を通る時刻
  const s = race.sweep;
  for (let i = 1; i < s.length; i++) if (d <= s[i].d) return s[i - 1].t + (s[i].t - s[i - 1].t) * (d - s[i - 1].d) / (s[i].d - s[i - 1].d);
  return LIMIT;
}
/** コースの横（side、左が＋）に立つ人。face：1 道の方を向く */
function addPerson(d: number, side: number, staff: boolean, act: number, from: number, to: number, d2 = -1) {
  course.at(d, P);
  const x = P[0] - P[3] * side, y = P[1] + P[2] * side;
  const sg = side >= 0 ? 1 : -1; // 道の方を向く
  people.push({ x, y, h: G.stand(x, y, P[0], P[1]), sin: sg * P[3], cos: sg * P[2], d, d2, from, to, ph: rnd() * 6.28, rnd: rnd(), staff, act });
}
const STAFF_FROM = GUN - 3600;
for (const d of tankStaff) addPerson(d, 10.6, true, Mode.Stand, STAFF_FROM, sweepAt(d) + 600);
// コースの安全管理（公式の給水マニュアルの区間地図：誘導員が道ばたに 100〜200m おき、交差点に警備員と誘導員、
// 救護スタッフ（FR）が 2 人ずつ 200〜400m おき、AED が 1km 前後おき）。名前や番号は描かない。位置は資料の密度からの推定
const AED_SIGNS: number[] = [];
{
  const clear = (d: number) => !WATER_KM.some((k) => Math.abs(k * 1000 * SCALE - d) < 9);
  const until = (d: number) => sweepAt(d) + 300;
  const n0 = people.length;
  for (let d = 120; d < course.L - 150; d += 160) {
    const dd = clear(d) ? d : d + 18;
    addPerson(dd, 11.3, true, Mode.Clap, STAFF_FROM, until(dd));
  }
  for (const jd of RS.junctions) { // 交差点：手前と先に誘導員、角に警備員
    addPerson(jd - 9, 11.6, true, Mode.Clap, STAFF_FROM, until(jd));
    addPerson(jd + 9, 11.6, true, Mode.Stand, STAFF_FROM, until(jd));
    addPerson(jd + 2, 12.2, true, Mode.Stand, STAFF_FROM, until(jd)); people[people.length - 1].kind = 1;
  }
  let k = 0;
  for (let d = 300; d < course.L - 200; d += 380, k++) {
    const dd = clear(d) ? d : d + 20;
    addPerson(dd, 11.8, true, Mode.Stand, STAFF_FROM, LIMIT + 600); people[people.length - 1].kind = 2;
    addPerson(dd + 1.1, 12.1, true, Mode.Stand, STAFF_FROM, LIMIT + 600); people[people.length - 1].kind = 2;
    if (k % 3 === 1) AED_SIGNS.push(dd + 3);
  }
  console.log('course staff', people.length - n0);
}
// スタート台の上：スターター（大会名誉会長）と来賓・司会。大人だけで身長をそろえる（顔や名前は描かない）
// 号砲（2025 年の発表：9 時の号砲、スターターは大会名誉会長）：12 秒前から右手のピストルを真上に挙げ、9:00:00 に撃つ。
// 来賓は号砲まで立って待ち、そのあとは拍手と手を振って送り出す
let starterIdx = -1;
const towerP: number[] = [];
if (EVENT.start.kind === 'tower') {
  for (let k = 0; k < 5; k++) {
    const along = 1.5 + (k % 2 ? -0.6 : 0.6), across = START_SIDE + (k - 2) * 0.5;
    course.at(along, P);
    const x = P[0] - P[3] * across, y = P[1] + P[2] * across;
    if (k === 2) starterIdx = people.length;
    towerP.push(people.length);
    // 来る人の方（後ろ）を向く
    people.push({ x, y, h: posOn(course, along, across).y + START_TOP + 0.06, cos: P[3], sin: -P[2], d: along, d2: -1, from: GUN - 1500, to: START_CLOSE + 300, ph: k * 1.3, rnd: 0.2 + k * 0.1, staff: false, act: k % 2 ? Mode.Clap : Mode.Cheer, fixed: true });
  }
}
// 号砲の煙と光、ピストル（スターターの右手の先：体の -x 側、肩 1.31m の真上 0.6m ほど）
const smokeTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(240,240,236,0.6)'); g.addColorStop(1, 'rgba(230,230,226,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
})();
const smokes = [0, 1, 2].map(() => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: 0xdedcd6, transparent: true, depthWrite: false })); m.visible = false; scene.add(m); return m; });
const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: 0xffd27a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
flash.visible = false; scene.add(flash);
const pistol = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.1), new THREE.MeshLambertMaterial({ color: 0x18181a }));
pistol.visible = false; scene.add(pistol);
function startFx(t: number, scale: number) {
  const e = t - GUN, f = starterIdx >= 0 ? people[starterIdx] : null;
  const on = !!f && e > -12 && e < 2.5;
  pistol.visible = on;
  for (const m of smokes) m.visible = false;
  flash.visible = false;
  if (!f) return;
  const hs = 1.0 * scale; // guestStyle の男性の身長 ≈ 1.72m
  const hx = f.x - f.cos * 0.2 * hs, hz = -f.y + f.sin * 0.2 * hs, hy = f.h + 2.02 * hs;
  if (on) { pistol.position.set(hx, hy + 0.05 * hs, hz); pistol.scale.setScalar(scale); pistol.rotation.y = Math.atan2(f.sin, f.cos); }
  if (e >= 0 && e < 0.12) { flash.visible = true; flash.position.set(hx, hy + 0.2 * hs, hz); flash.scale.setScalar(0.7 * scale); }
  if (e >= 0 && e < 6) smokes.forEach((m, k) => {
    const u = Math.max(0, e - k * 0.08), a = Math.min(1, u / 0.1) * Math.max(0, 1 - u / 6);
    if (a <= 0) return;
    m.visible = true; m.material.opacity = 0.85 * a;
    const r = (0.25 + 1.1 * Math.sqrt(u / 6) + k * 0.1) * scale;
    m.position.set(hx + 0.12 * u * (k - 1), hy + 0.2 * hs + 0.25 * u, hz + 0.1 * u); m.scale.setScalar(r);
  });
}
/** 台の上の人の動き */
function towerMode(i: number, f: Person, t: number): number {
  const e = t - GUN;
  if (i === starterIdx) {
    if (e >= -12 && e < 2.5) return Mode.Pistol;
    if (e >= 2.5 && e < 600) return Mode.Cheer;
    return Mode.Stand;
  }
  if (e < 0) return e > -300 && f.act === Mode.Clap && e < -200 ? Mode.Clap : Mode.Stand; // 号砲の数分前に司会の紹介で一度拍手
  if (e < 30) return Mode.Clap;
  return e < 1500 ? f.act : Mode.Stand;
}

// 給水ポイント（公式の給水・給食マニュアルの配置図）：長机 4 台を道に沿って並べ、手前 2 台に水（12L のリターナブルボトル）、
// 奥 2 台にスポーツドリンクなど（20L のステンレスのジャグ。机の下に替え）、真ん中に緑のかご台車。後ろのプラダンの上に替えのボトル。
// テントは無し。ボランティアは 1〜2 人。約 200m おき（171 か所）なので、1 つの形をインスタンスで並べる
const WATER_SIDE = 9.6, WATER_RUN = 8.6;
const WATER_INFO: { n: number; known: boolean; drinks?: string }[] = EVENT.waterInfo ?? WATER_KM.map((_, i) => ({ n: i + 1, known: false }));
{
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, c: number, x: number, y: number, z: number) => {
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.translate(x, y, z);
    const col = new THREE.Color(c), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g);
  };
  const box = (w: number, h: number, d: number, c: number, x: number, y: number, z: number) => add(new THREE.BoxGeometry(w, h, d), c, x, y + h / 2, z);
  const cyl = (r: number, h: number, c: number, x: number, y: number, z: number) => add(new THREE.CylinderGeometry(r, r, h, 10), c, x, y + h / 2, z);
  const table = (z: number) => { box(0.45, 0.04, 1.8, 0xf2f2ef, 0, 0.68, z); for (const sz of [-0.8, 0.8]) box(0.36, 0.68, 0.04, 0x8d8f93, 0, 0, z + sz); };
  for (const z of [-4.3, -2.2]) { // 水：ボトルを台に寝かせて、コックから注ぐ
    table(z);
    for (const dz of [-0.55, 0, 0.55]) { box(0.36, 0.1, 0.4, 0xe9e9e6, 0, 0.72, z + dz); add(new THREE.CylinderGeometry(0.135, 0.135, 0.38, 10).rotateZ(Math.PI / 2), 0x9cc9ea, 0.02, 0.96, z + dz); }
  }
  for (const z of [2.2, 4.3]) { // スポーツドリンクなど：ジャグを 3 つ、机の下に 3 つ
    table(z);
    for (const dz of [-0.55, 0, 0.55]) { cyl(0.165, 0.4, 0xc9ccd1, 0, 0.72, z + dz); cyl(0.165, 0.4, 0xb9bcc1, 0.02, 0, z + dz); box(0.06, 0.05, 0.05, 0x222222, -0.19, 0.78, z + dz); }
  }
  box(0.62, 1.5, 0.8, 0x3f9a4a, 0.15, 0.05, 0); // かご台車
  for (const dy of [0.25, 0.7, 1.15]) cyl(0.14, 0.38, 0x9cc9ea, 0.15, dy, 0);
  box(0.9, 0.03, 1.4, 0xd8dde3, 1.3, 0, -3.2); // プラダン + 替えのボトル
  for (const [dx, dz, dy] of [[1.12, -3.6, 0], [1.48, -3.6, 0], [1.12, -3.2, 0], [1.48, -3.2, 0], [1.12, -2.8, 0], [1.48, -2.8, 0], [1.3, -3.4, 0.4], [1.3, -3.0, 0.4]]) cyl(0.135, 0.38, 0x9cc9ea, dx, 0.03 + dy, dz);
  for (const z of [-3.25, 3.25]) box(0.4, 0.62, 0.4, 0x3b6fb6, 0.05, 0, z); // ゴミ箱（机の間）
  const geo = mergeGeometries(parts);
  const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }), WATER_KM.length * (EVENT.waterBoth ? 2 : 1));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  let n = 0;
  WATER_KM.forEach((km, i) => {
    const d0 = km * 1000 * SCALE;
    if (d0 > course.L - 30) return;
    course.at(d0, P); q.setFromAxisAngle(up, Math.atan2(P[2], -P[3]));
    m.compose(posOn(course, d0, WATER_SIDE), q, one); im.setMatrixAt(n++, m);
    if (EVENT.waterBoth) { // 道の右にも同じ机（向きは道の方）
      const q2 = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(up, Math.PI));
      m.compose(posOn(course, d0, -WATER_SIDE), q2, one); im.setMatrixAt(n++, m);
      addPerson(d0 + 1.5, -WATER_SIDE - 0.75, true, Mode.HandOut, STAFF_FROM, sweepAt(d0) + 600);
    }
    // ボランティア：水の机の後ろに 1 人、ジャグの机の後ろに 1 人（番号で 1 人の所もある）
    addPerson(d0 - 3.2, WATER_SIDE + 0.75, true, Mode.HandOut, STAFF_FROM, sweepAt(d0) + 600);
    if (WATER_INFO[i].n % 3) addPerson(d0 + 3.2, WATER_SIDE + 0.75, true, Mode.HandOut, STAFF_FROM, sweepAt(d0) + 600);
  });
  im.count = n; im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); im.frustumCulled = false; scene.add(im);
}
// 給食（公式の 6 か所と品目）
const FOOD_SIDE = 10.2, FOOD_RUN = 8.6;
for (const f of FOOD) {
  const d0 = f.km * 1000 * SCALE;
  const g = new THREE.Group();
  canopy(g, 2.6, 9, 0, matCanopy);
  tableWith(g, 2.3, 'food'); tableWith(g, 6.6, 'food');
  g.add(smallSign(`${f.name.split(' ')[0]}：${f.items}`, 'rgba(210,120,20,0.95)', 3.6, 4.5));
  placeOn(g, course, d0, FOOD_SIDE);
  for (let k = 0; k < 4; k++) addPerson(d0 + 1.5 + k * 2.2, FOOD_SIDE + 0.9, true, Mode.HandOut, STAFF_FROM, sweepAt(d0) + 600);
}
// 救護所（公式：往路・復路の距離）
for (const m of MEDIC) for (const km of m.km) {
  const d0 = km * 1000 * SCALE;
  const g = new THREE.Group();
  canopy(g, 4, 5, 0, matCanopy);
  const cot = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 1.9), matCot); cot.position.set(0.6, 0.23, 2.5); g.add(cot);
  g.add(smallSign('✚ 救護所', 'rgba(210,30,30,0.95)', 3.5, 2.5));
  placeOn(g, course, d0, 13);
  addPerson(d0 + 1, 11, true, Mode.Stand, STAFF_FROM, LIMIT + 1200); addPerson(d0 + 3.5, 11.4, true, Mode.Stand, STAFF_FROM, LIMIT + 1200);
}
// AED（オレンジの箱に白いハート。救護スタッフの横の台の上）
for (const d of AED_SIGNS) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.3), lam(0xe8641e)); b.position.set(0, 0.95, 0); g.add(b);
  const st = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.5), matTable); st.position.set(0, 0.35, 0); g.add(st);
  g.add(smallSign('AED', 'rgba(232,100,30,0.95)', 1.6));
  placeOn(g, course, d, 12.6);
}
// 仮設トイレ（関門を中心に）。並ぶ列は道の横
const TOILET_SIDE = 14.5, QUEUE_SIDE = 12.4, BOOTHS = 6;
const toiletD = TOILET_KM.map((k) => k * 1000 * SCALE);
// ---- 距離の看板（当日の写真から：白い板に緑の帯、「20 km」と「次のトイレまで 200m」）。1km ごと・中間点・あと1km --------
{
  const list: { d: number; c: Course; b: KmBoard; until: number }[] = [];
  const nextToilet = (k: number): KmBoard['sub'] => {
    const t = TOILET_KM.filter((q) => q > k + 0.05).sort((a, b) => a - b)[0];
    if (t === undefined) return undefined;
    const m = Math.round((t - k) * 100) * 10;
    return m < 1000 ? ['次のトイレまで ', String(m), 'm'] : ['次のトイレまで ', (m / 1000).toFixed(1), 'km'];
  };
  for (let k = 1; k <= 42; k++) {
    const b: KmBoard = k === 42 ? { main: '42', unit: 'km', sub: ['フィニッシュまで ', '195', 'm'] } : { main: String(k), unit: 'km', sub: nextToilet(k) };
    list.push({ d: k * 1000 * SCALE, c: course, b, until: LIMIT + 600 });
  }
  list.push({ d: 21097.5 * SCALE, c: course, b: { main: '中間点', unit: '', sub: ['', '21.0975', ' km'] }, until: LIMIT + 600 });
  list.push({ d: course.L - 1000 * SCALE, c: course, b: { main: 'あと1', unit: 'km', sub: ['フィニッシュまで ', '1', 'km'], header: '#c8264a' }, until: LIMIT + 600 }); // ラスト 1km（推定）
  for (let k = 1; k <= 9; k++) if (k * 1000 < race.ten.dist) list.push({ d: k * 1000 * (course10.L / race.ten.dist), c: course10, b: { main: String(k), unit: 'km', sub: ['', EVENT.tenName ?? '10km', ' の部'], header: '#1f6fb8' }, until: race.start10 + 7800 });
  const atlas = makeBoards(list.map((q) => q.b));
  const back = new THREE.MeshLambertMaterial({ color: 0xe9ebee }), pole = new THREE.MeshLambertMaterial({ color: 0x9a9fa5 });
  list.forEach((q, i) => {
    const g = board(atlas.material, atlas.uv(i), back, pole);
    placeOn(g, q.c, q.d, KM_SIDE, -0.25); // 少し道の方へ向ける
    if (q.c === course) addPerson(q.d - 1.2, KM_SIDE + 0.7, true, Mode.Stand, STAFF_FROM, q.until); // そばに立つスタッフ
  });
}
const geoBooth = new THREE.BoxGeometry(1.15, 2.3, 1.15); geoBooth.translate(0, 1.15, 0);
const geoDoor = new THREE.BoxGeometry(0.05, 1.9, 0.75); geoDoor.translate(-0.6, 0.95, 0);
for (const d0 of toiletD) {
  const g = new THREE.Group();
  for (let k = 0; k < BOOTHS; k++) {
    const b = new THREE.Mesh(geoBooth, matBooth); b.position.z = k * 1.3; b.castShadow = true;
    const dr = new THREE.Mesh(geoDoor, matDoor); dr.position.z = k * 1.3;
    g.add(b, dr);
  }
  g.add(smallSign('トイレ', 'rgba(60,90,140,0.95)', 3.4, 3));
  placeOn(g, course, d0, TOILET_SIDE);
}
// ---- フィニッシュエリア（大会の「フィニッシュ管理」資料 2025 の図 1）---------------------------------
// 第1駐車場の中。ゴールの先に計測マット 15m → 10m → メダル渡し 20m → 計測タグ回収 20m、その先は荷物エリアへ。
// 左（海側）に救護テントの列とフィニッシュ管理テント、右（山側）に中継のクレーン。手前の道の両側は白いフェンス
const FIN_LANE = 4.6; // 通路の半分の幅（資料：10km・フル 4m ＋ 2km 3m ＋ 間）
function finXY(fwd: number, side: number): [number, number] { // ゴールの所から前へ fwd、左へ side
  course.at(course.L, P);
  return [P[0] + P[2] * fwd - P[3] * side, P[1] + P[3] * fwd + P[2] * side];
}
{
  const fin = new THREE.Group();
  course.at(course.L, P);
  const yaw = Math.atan2(P[2], -P[3]); // local +z → 進む向き
  const put = (o: THREE.Object3D, fwd: number, side: number, rot = 0) => {
    const [x, y] = finXY(fwd, side); o.position.set(x, G.stand(x, y), -y); o.rotation.y = yaw + rot; fin.add(o); return o;
  };
  // 白いフェンス（2m の板）：ゴールの手前の道と、ゴールの先の通路の両側
  const geoFence = new THREE.BoxGeometry(0.06, 1.0, 2.0); geoFence.translate(0, 0.62, 0);
  const matFence = lam(0xf4f4f2);
  const fenceAt = (x: number, y: number, tx: number, ty: number) => {
    const m = new THREE.Mesh(geoFence, matFence); m.position.set(x, G.stand(x, y), -y); m.rotation.y = Math.atan2(tx, -ty); fin.add(m);
  };
  for (let d = course.L - 94; d < course.L - 1; d += 2) { // 手前：駐車場に入ってからコースに沿って
    course.at(d + 1, P);
    for (const sd of [-FIN_LANE - 0.6, FIN_LANE + 0.6]) fenceAt(P[0] - P[3] * sd, P[1] + P[2] * sd, P[2], P[3]);
  }
  course.at(course.L, P);
  for (let f = 1; f < 66; f += 2) for (const sd of [-FIN_LANE - 0.6, FIN_LANE + 0.6]) { const [x, y] = finXY(f, sd); fenceAt(x, y, P[2], P[3]); }
  // 計測マット（青）：ゴールの所
  const mat = new THREE.Mesh(new THREE.BoxGeometry(FIN_LANE * 2, 0.03, 4), lam(0x1f5fbf)); put(mat, 1.5, 0); mat.position.y += 0.015;
  // メダル渡し（25〜45m）：両側に机と、真ん中にメダルのラック
  const geoRack = new THREE.BoxGeometry(0.5, 1.5, 3.5); geoRack.translate(0, 0.75, 0);
  const matRack = lam(0xc9a43a);
  for (const z of [27, 32, 37, 42]) {
    for (const sd of [-FIN_LANE + 0.6, FIN_LANE - 0.6]) put(new THREE.Mesh(geoTable, matTable), z, sd);
    put(new THREE.Mesh(geoRack, matRack), z, 0);
  }
  // 計測タグ回収（45〜65m）：ベンチ 6 台 × 3 列
  const geoBench = new THREE.BoxGeometry(0.4, 0.45, 1.8); geoBench.translate(0, 0.225, 0);
  const matBench = lam(0x6b6f74);
  for (const sd of [-3, 0, 3]) for (let k = 0; k < 6; k++) put(new THREE.Mesh(geoBench, matBench), 47 + k * 3, sd);
  // テント：左（海側）に救護テント 8 張り（赤い屋根）、ゴールの横にフィニッシュ管理テント（青）
  const tentG = (w: number, len: number, top: THREE.Material) => { const g = new THREE.Group(); canopy(g, w, len, -len / 2, top); g.traverse((o) => { o.castShadow = true; }); return g; };
  const matRed = lam(0xd23a32);
  for (let k = 0; k < 8; k++) put(tentG(3, 3, matRed), 8 + k * 6.5, FIN_LANE + 5.5);
  put(tentG(4, 6, matCanopyB), -6, FIN_LANE + 6);
  const sp = smallSign('救護', 'rgba(200,40,40,0.95)', 3.4); put(sp, 30, FIN_LANE + 5.5);
  // 中継のクレーン（右＝山側、ゴールの 25m 先）：台車・柱・腕・カメラ
  {
    const cr = new THREE.Group(); const dark = lam(0x2b2f36);
    cr.add(new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 3.2).translate(0, 0.3, 0), dark));
    cr.add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 6, 8).translate(0, 3.6, 0), dark));
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 11).translate(0, 0, 3.5), dark); arm.position.y = 6.6; arm.rotation.x = -0.32; arm.rotation.y = -Math.PI * 0.6; cr.add(arm);
    const cam = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.7), lam(0x111111)); cam.position.set(0, 0, 9); arm.add(cam);
    cr.traverse((o) => { o.castShadow = true; });
    put(cr, 25, -FIN_LANE - 3.2);
  }
  scene.add(fin);
  // スタッフ：メダル渡し・計測タグ回収・テープ係（10:00 から）
  const STAFF_FIN = race.start10 + 1200;
  for (const z of [27, 32, 37, 42]) for (const sd of [-FIN_LANE + 1.4, FIN_LANE - 1.4]) { addPerson(course.L, 0, true, Mode.HandOut, STAFF_FIN, LIMIT + 900); relocate(z, sd); }
  for (let k = 0; k < 10; k++) { addPerson(course.L, 0, true, Mode.Stand, STAFF_FIN, LIMIT + 900); relocate(47 + (k % 5) * 4, k < 5 ? -1.5 : 1.5); }
  for (const sd of [-FIN_LANE - 1.2, FIN_LANE + 1.2]) { addPerson(course.L, 0, true, Mode.Clap, STAFF_FIN, LIMIT + 900); relocate(3, sd); }
  // 応援：手前の道のフェンスの外（ゴールに近いほど多い）。10km の先頭が来る少し前から
  for (let k = 0; k < 700; k++) {
    const back = 2 + 92 * rnd() ** 1.6, sg = rnd() < 0.5 ? -1 : 1;
    addPerson(course.L - back, sg * (FIN_LANE + 1.4 + rnd() * 3.2), false, Mode.Cheer, race.start10 + 1200, LIMIT + 1200);
  }
}
/** 最後に足した人を、ゴールの所から前へ fwd・左へ side の所へ動かし、通路の方を向かせる */
function relocate(fwd: number, side: number) {
  const pp = people[people.length - 1], [x, y] = finXY(fwd, side);
  course.at(course.L, P);
  const sg = side >= 0 ? 1 : -1;
  pp.x = x; pp.y = y; pp.h = G.stand(x, y); pp.sin = sg * P[3]; pp.cos = sg * P[2]; pp.d = course.L - 1;
}
// 関門の係員
for (const gt of race.gates) { addPerson(gt.d - 4, 10.5, true, Mode.Clap, STAFF_FROM, gt.close + 900); addPerson(gt.d + 4, 10.5, true, Mode.Stand, STAFF_FROM, gt.close + 900); }

// ---- ランナー -----------------------------------------------------------------
const NR = R.length;
const runCrowd = new Crowd(personGeometry(), NR, (i, st) => {
  const r = R[i];
  runnerStyle(i, { sex: r.sex, age: r.age, elite: r.ev === Ev.Full && r.net < 9600, ten: r.ev === Ev.Ten }, st);
});
scene.add(runCrowd.mesh);
const rndOf = R.map((_, i) => { const v = Math.sin(i * 12.9898 + 1.3) * 43758.5453; return v - Math.floor(v); });
const crossSortedFull = R.filter((r) => r.ev === Ev.Full).map((r) => r.cross).sort((a, b) => a - b);
const crossSorted10 = R.filter((r) => r.ev === Ev.Ten).map((r) => r.cross).sort((a, b) => a - b);
function countLE(a: number[], t: number) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= t) lo = m + 1; else hi = m; } return lo; }

// 密度（50m ごと）
const BIN = 50;
const binsF = new Float32Array(Math.ceil(course.L / BIN) + 1);
const binsT = new Float32Array(Math.ceil(course10.L / BIN) + 1);
// 音（ボタンで出す。ブラウザは操作の後でないと音を出せない）
let snd: Sound | null = null;
const ear: Ear = { run: 0, walk: 0, cheer: 0, clap: 0, height: 0, coast: 1, moving: false, heli: 0 };
let earT = -1;
const counts = { wait: 0, run: 0, fin: 0, dnf: 0, wait10: 0, run10: 0, fin10: 0, leader: 0, leader10: 0, leaderW: 0 };
let wall = 0; // 実時間（秒）
let dtWall = 0;
const ease = (u: number) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const TAU = Math.PI * 2;

// 足の運び：位相（rad、1 周期 = 左右 1 歩ずつ）を、進んだ距離 ÷ 1 周期の歩幅 で進める。
// 走りの強さ s：0 歩く・1 ジョグ・2 走る（モーションキャプチャ）を、身長あたりの速さで選ぶ
const phaseOf = new Float32Array(NR), lastD = new Float32Array(NR).fill(-1);
let loS = 1;
function loco(i: number, v: number, d: number, walk: boolean, wallLoco: boolean): number {
  const hs = runCrowd.height(i), vn = v / hs;
  let s: number, cyc: number;
  if (walk) { s = 0; cyc = CYCLE.walk; }
  else if (vn <= CLIP_SPEED.jog) { s = Math.min(1, Math.max(0.55, (vn - CLIP_SPEED.walk) / (CLIP_SPEED.jog - CLIP_SPEED.walk))); cyc = CYCLE.walk + (CYCLE.jog - CYCLE.walk) * s; }
  else if (vn <= CLIP_SPEED.run) { s = 1 + (vn - CLIP_SPEED.jog) / (CLIP_SPEED.run - CLIP_SPEED.jog); cyc = CYCLE.jog + (CYCLE.run - CYCLE.jog) * (s - 1); }
  else { s = 2; cyc = CYCLE.run * Math.pow(vn / CLIP_SPEED.run, 0.55); }
  cyc *= hs;
  if (!walk) cyc = Math.min(cyc, v / 1.2); // ゆっくり走る人も 1 秒に 1.2 周期（144 歩/分）より遅くしない
  if (wallLoco) phaseOf[i] += dtWall * v / cyc * TAU;
  else { const dd = d - lastD[i]; if (lastD[i] >= 0 && dd >= 0 && dd < 40) phaseOf[i] += dd / cyc * TAU; }
  lastD[i] = d;
  loS = s;
  return phaseOf[i];
}
/** 自分（追体験中のランナー）は描かない */
let hideIdx = -1;
/** 一人称（追体験）表示中 */
let fp = false;
/** 自分の今の位置（world）・向き・動き */
const me = { x: 0, y: 0, z: 0, hx: 0, hz: 1, mode: 0, phase: 0, k: 0, seen: false };

// ---- スタート前の整列（大会の「大磯会場 スタート誘導」資料から） ------------------------------
// フル A〜G：8:00〜8:35 は会場の中（第3駐車場・その手前のカーブ・くず川沿い・第1駐車場）に並び、8:35 から A→B→C→D、8:40 から
// E→F→G の順に西湘バイパスへ出る。8:45 にはスタートから後ろへ、バイパスの上（A〜D）から大磯西IC のランプ（E〜G）まで 1 本の列になる。
// 10km（H〜M）は 9:00 からくず川沿いに並び、9:20 にバイパスへ出て、9:30（フルのスタート閉鎖）まで IC の所で待ってから前へ詰める。
// 場所・幅・1 列の人数・順番は資料どおり。位置は資料の航空写真を国土地理院の写真に重ねて地図の座標にした
type XY = [number, number];
/** 折れ線：長さの累積と、距離 s の点・向き */
class Line {
  readonly p: XY[]; readonly cum: number[]; readonly L: number;
  constructor(p: XY[]) { this.p = p; this.cum = [0]; for (let i = 1; i < p.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); this.L = this.cum[this.cum.length - 1]; }
  seg(s: number) { let k = 0; while (k < this.p.length - 2 && this.cum[k + 1] < s) k++; return k; }
  /** s の点と、進む向き（単位） */
  at(s: number): [number, number, number, number, number] {
    s = Math.max(0, Math.min(this.L, s));
    const k = this.seg(s), a = this.p[k], b = this.p[k + 1], l = this.cum[k + 1] - this.cum[k] || 1, u = (s - this.cum[k]) / l;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) / l, (b[1] - a[1]) / l, k];
  }
  /** いちばん近い点の s */
  project(x: number, y: number) {
    let best = 0, bd = Infinity;
    for (let k = 0; k < this.p.length - 1; k++) {
      const a = this.p[k], b = this.p[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
      const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)), px = a[0] + dx * u, py = a[1] + dy * u, d = (px - x) ** 2 + (py - y) ** 2;
      if (d < bd) { bd = d; best = this.cum[k] + Math.sqrt(l2) * u; }
    }
    return best;
  }
  /** s0 から s1 までの点（向きどおり） */
  between(s0: number, s1: number): XY[] {
    const out: XY[] = [], [x0, y0] = this.at(s0), [x1, y1] = this.at(s1);
    out.push([x0, y0]);
    if (s1 > s0) { for (let k = 1; k < this.p.length - 1; k++) if (this.cum[k] > s0 && this.cum[k] < s1) out.push(this.p[k]); }
    else { for (let k = this.p.length - 2; k >= 1; k--) if (this.cum[k] < s0 && this.cum[k] > s1) out.push(this.p[k]); }
    out.push([x1, y1]);
    return out;
  }
}
// 列：スタートラインから後ろへの折れ線と幅。人は 0.6m おきに横へ、0.55m おきに前後に並ぶ（資料の整列の広さからの密度）
const Q_SIDE = 0.6, Q_ROW = 0.55;
function makeQueue(cfg: { path: XY[]; w: number[] }) {
  const line = new Line(cfg.path as XY[]);
  const wAt = (s: number) => { const [, , , , k] = line.at(s), l = line.cum[k + 1] - line.cum[k] || 1, u = Math.max(0, Math.min(1, (s - line.cum[k]) / l)); return cfg.w[k] + (cfg.w[k + 1] - cfg.w[k]) * u; };
  // 距離 → そこまでに並べる人数（0.5m きざみの表）
  const STEP = 0.5, n = Math.ceil(line.L / STEP) + 1, cap = new Float64Array(n);
  for (let i = 1; i < n; i++) cap[i] = cap[i - 1] + Math.max(1, Math.floor(wAt(i * STEP) / Q_SIDE)) / Q_ROW * STEP;
  const perM = Math.max(1, Math.floor(wAt(line.L) / Q_SIDE)) / Q_ROW; // 折れ線の先は、端の向きのまま延ばす
  const sAt = (rank: number) => {
    if (rank >= cap[n - 1]) return (n - 1) * STEP + (rank - cap[n - 1]) / perM;
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cap[m] <= rank) lo = m; else hi = m; }
    return (lo + (rank - cap[lo]) / Math.max(1e-6, cap[hi] - cap[lo])) * STEP;
  };
  const rankAt = (s: number) => cap[Math.min(n - 1, Math.max(0, Math.round(s / STEP)))];
  /** rank 番目の人の位置。lane は -1〜1（横のどこか）。向きはスタートへ向かう向き */
  const pos = (rank: number, lane: number): [number, number, number, number] => {
    const s = sAt(Math.max(0, rank)), [x, y, tx, ty] = line.at(Math.min(s, line.L)), ex = Math.max(0, s - line.L);
    const off = lane * (wAt(Math.min(s, line.L)) / 2 - 0.4);
    // 進む向き f = -t、その左 = (t.y, -t.x)
    return [x + tx * ex + ty * off, y + ty * ex - tx * off, -tx, -ty];
  };
  return { line, pos, rankAt, sAt, w0: cfg.w[0] };
}
course.at(0, P);
const straightQ = { path: [[P[0], P[1]], [P[0] - P[2] * 1500, P[1] - P[3] * 1500]] as XY[], w: [20, 20] };
const queue = makeQueue((EVENT.queue as { path: XY[]; w: number[] } | undefined) ?? straightQ);
// 10km の列（別の道に並ぶとき）と、フルのスタートが閉まるまで止まって待つ所
const queue10 = EVENT.queue?.path10 ? makeQueue({ path: EVENT.queue.path10 as XY[], w: EVENT.queue.w10 ?? EVENT.queue.path10.map(() => 8) }) : queue;
const HOLD10 = EVENT.queue?.hold10 ?? 0;
/** スタート直後の横の位置（列の横 → 走る位置へ寄せる元） */
const CORRAL_LAT = 6.1; // ブロックの待機場所から歩いて出たあとの横の広がり（m、片側）
const queueSide0 = (r: Runner) => r.lane * (EVENT.corrals ? CORRAL_LAT : queue.w0 / 2 - 0.4);

// ---- ブロックごとの待機場所（EVENT.corrals）。スタートを越える順に、ブロックの先頭から並べる ----
interface CorralLot { path: Line; x: number; y: number; hx: number; hy: number; lat: number }
const corralOf: (CorralLot | null)[] = R.map(() => null);
if (EVENT.corrals) {
  for (const ten of [false, true]) {
    const cs = EVENT.corrals.filter((c) => !!c.ten === ten); if (!cs.length) continue;
    const list = R.map((r, i) => [r, i] as [Runner, number]).filter(([r]) => (r.ev === Ev.Ten) === ten).sort((a, b) => a[0].cross - b[0].cross);
    const lines = cs.map((c) => new Line(c.path as XY[])), area = cs.map((c, k) => lines[k].L * c.w), tot = area.reduce((a, b) => a + b, 0);
    let k0 = 0;
    cs.forEach((c, ci) => {
      const cl = lines[ci], cnt = ci === cs.length - 1 ? list.length - k0 : Math.round(list.length * area[ci] / tot);
      const per = Math.max(1, Math.floor(c.w / Q_SIDE)), rows = Math.max(1, Math.ceil(cnt / per)), gap = cl.L / rows;
      for (let k = 0; k < cnt; k++) {
        const [, i] = list[k0 + k], row = Math.floor(k / per), col = k % per, j = rndOf[i];
        const sb = (row + 0.5) * gap, [cx, cy, tx, ty] = cl.at(sb);
        const left = (col - (per - 1) / 2) * (c.w / per) + (j - 0.5) * 0.25;
        // 並ぶ向きは先頭へ（f = -t）、その左 = (t.y, -t.x)
        const x = cx + ty * left, y = cy - tx * left;
        const pts: XY[] = [];
        for (const q of [[x, y] as XY, ...cl.between(sb, 0).slice(1), ...(c.route as XY[]).slice(1)]) {
          const z = pts[pts.length - 1]; if (!z || Math.hypot(q[0] - z[0], q[1] - z[1]) > 0.05) pts.push(q);
        }
        if (pts.length < 2) pts.push([pts[0][0] + 0.1, pts[0][1]]);
        corralOf[i] = { path: new Line(pts), x, y, hx: -tx, hy: -ty, lat: left };
      }
      k0 += cnt;
    });
  }
}

interface Lot { x: number; y: number; hx: number; hy: number; path: Line; lat: number; go: number; walk: number }
const lotOf: (Lot | null)[] = R.map(() => null);
/** 人を申告順に、ブロックの場所へ割り当て、列の自分の場所までの歩く道を作る */
function assignLots(list: [Runner, number][], blocks: StartBlock[], ten: boolean) {
  const tot = blocks.reduce((a, b) => a + b.n, 0);
  let k0 = 0;
  const q = ten ? queue10 : queue;
  blocks.forEach((B, bi) => {
    const cnt = bi === blocks.length - 1 ? list.length - k0 : Math.round(list.length * B.n / tot);
    const bl = new Line(B.path as XY[]), rows = Math.max(1, Math.ceil(cnt / B.row)), gap = bl.L / rows;
    const route = (B.route ?? []) as XY[];
    const join = route.length ? route[route.length - 1] : (B.path[0] as XY);
    const sJoin = q.line.project(join[0], join[1]);
    for (let k = 0; k < cnt; k++) {
      const [r, i] = list[k0 + k];
      const row = Math.floor(k / B.row), col = k % B.row;
      const sb = (row + 0.5) * gap, [cx, cy, tx, ty] = bl.at(sb);
      const left = (col - (B.row - 1) / 2) * (B.w / B.row);
      // 並ぶ向きは先頭（path の始め）へ向かう向き f = -t、その左 = (t.y, -t.x)
      const x = cx + ty * left, y = cy - tx * left;
      const rank = r.seedRank + (ten ? q.rankAt(HOLD10) : 0);
      const [qx, qy] = q.pos(rank, r.lane);
      const sq = q.sAt(rank);
      const pts: XY[] = [[x, y], ...bl.between(sb, 0).slice(1), ...route, ...q.line.between(sJoin, Math.min(sq, q.line.L)).slice(1), [qx, qy]];
      const path = new Line(pts);
      // 列の前の人から順に動く（前の方ほど先に出る）。歩く速さ 1.25m/s
      const go = B.go + row * gap / 1.2;
      lotOf[i] = { x, y, hx: -tx, hy: -ty, path, lat: Math.max(-2, Math.min(2, left)), go, walk: path.L / 1.25 };
    }
    k0 += cnt;
  });
}
{
  const byEv = (ev: Ev) => R.map((r, i) => [r, i] as [Runner, number]).filter(([r]) => r.ev === ev).sort((a, b) => a[0].seedRank - b[0].seedRank);
  if (EVENT.blocks) assignLots(byEv(Ev.Full), EVENT.blocks, false);
  if (EVENT.blocks10) assignLots(byEv(Ev.Ten), EVENT.blocks10, true);
}

let leadLane = 0, leadLaneW = 0; // 先頭の人の列（横の位置。中継カメラが狙う）
// ---- 2km の部とラン＆ウォーク 1.4km（大会要項：2km は 10km のスタート地点から平塚方面へ折り返してプリンスホテルへ。
// 中学生 10:50・200 人、小学生高学年 10:55・400 人、ファミリーラン親子 11:00・400 組。ラン＆ウォークは江の島 9:00・100 人、
// 西浜歩道橋〜江の島入口交差点（折返し）〜西浜歩道橋）。記録は無いので速さは推定。号砲で一斉に、並んだ所から走り出す ----
interface Mini { line: Line; t0: number; n: number; kid: number; v0: number; v1: number; pair?: boolean }
const minis: Mini[] = [];
if (SHONAN) {
  const off = (c: Course, d0: number, d1: number, o: number, step = 5): XY[] => {
    const out: XY[] = [], sg = d1 >= d0 ? 1 : -1;
    for (let d = d0; sg > 0 ? d <= d1 : d >= d1; d += sg * step) { c.at(d, P); out.push([P[0] - P[3] * o * sg, P[1] + P[2] * o * sg]); }
    return out;
  };
  // フルのコースが最後にスタートラインの近くを通る所（そこからフィニッシュへ）
  course.at(0, P); const sx = P[0], sy = P[1];
  let dF = course.L - 50; for (let d = course.L - 50; d > course.L - 3000; d -= 5) { course.at(d, P); if (Math.hypot(P[0] - sx, P[1] - sy) < 25) { dF = d; break; } }
  const x = Math.max(300, (2000 * SCALE - (course.L - dF)) / 2);
  const two = new Line([...off(course10, 0, x, 5), ...off(course10, x, 0, 5), ...off(course, dF, course.L, 3)]);
  minis.push({ line: two, t0: hm2('10:50'), n: 200, kid: 3, v0: 3.4, v1: 5.4 });
  minis.push({ line: two, t0: hm2('10:55'), n: 400, kid: 2, v0: 2.7, v1: 4.3 });
  minis.push({ line: two, t0: hm2('11:00'), n: 800, kid: 1, v0: 1.9, v1: 3.2, pair: true });
  const tE = map.turns[0];
  minis.push({ line: new Line(off(course, tE - 700 * SCALE, tE + 700 * SCALE, 5)), t0: GUN, n: 100, kid: 0, v0: 0.9, v1: 2.6 });
}
function hm2(s: string) { const [h, m] = s.split(':').map(Number); return h * 3600 + m * 60; }
const miniKid: number[] = [], miniOf: [Mini, number, number, number][] = []; // [組, 列の後ろからの距離, 速さ, 横]
{
  let r = 777; const R = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  for (const m of minis) for (let k = 0; k < m.n; k++) {
    const j = m.pair ? k >> 1 : k, row = Math.floor(j / 14), col = j % 14;
    const v = m.pair && k % 2 ? miniOf[miniOf.length - 1][2] : m.v0 + (m.v1 - m.v0) * Math.pow(R(), 0.8) * (1 - Math.min(0.5, row / 200));
    const lat = m.pair ? (col - 6.5) * 0.9 + (k % 2) * 0.5 : (col - 6.5) * 0.6;
    miniOf.push([m, row * 0.7 + 1, v, lat]); miniKid.push(m.pair ? (k % 2 ? 1 : 0) : m.kid);
  }
}
const miniCrowd = new Crowd(personGeometry(), miniOf.length, (i, st) => kidStyle(i, miniKid[i], st));
scene.add(miniCrowd.mesh);
function placeMinis(t: number, camDist: number, tgt: THREE.Vector3) {
  miniCrowd.begin();
  const scale = fp ? 1 : Math.min(3.2, Math.max(1, camDist / 260));
  const near2 = (Math.max(1200, camDist * 2.5) * Q.near) ** 2;
  if (camDist < 6000) for (let i = 0; i < miniOf.length; i++) {
    const [m, back, v, lat] = miniOf[i];
    if (t < m.t0 - 1200 || t > m.t0 + 2400) continue;
    const e = t - m.t0, s0 = -back + (e > 0 ? v * e - Math.min(e, 2) * v * 0.4 : 0); // 走り出しの 2 秒で加速
    let s = s0;
    let mode: number = Mode.Run, phase = 0, k = 1, after = 0;
    if (s > m.line.L) { after = (s - m.line.L) / v; if (after > 150) continue; s = m.line.L + Math.min(25, after * 1.2); mode = after < 20 ? Mode.Walk : Mode.Stand; }
    const [x0, y0, tx, ty] = m.line.at(Math.max(0, Math.min(m.line.L, s)));
    const ex = s < 0 ? s : s > m.line.L ? s - m.line.L : 0;
    const X = x0 + tx * ex - ty * lat, Y = y0 + ty * ex + tx * lat;
    const dx = X - tgt.x, dz = -Y - tgt.z; if (dx * dx + dz * dz > near2) continue;
    const hs = miniCrowd.height(i);
    if (t <= m.t0) { mode = Mode.Stand; phase = wall * 2 + i; }
    else if (after <= 0) {
      if (v < 1.9) { mode = Mode.Walk; phase = (s / (CYCLE.walk * hs)) * TAU; k = 0; }
      else { const vn = v / hs; k = vn <= CLIP_SPEED.jog ? 0.8 : Math.min(1.9, 1 + (vn - CLIP_SPEED.jog) / (CLIP_SPEED.run - CLIP_SPEED.jog)); phase = (s / ((k < 1 ? CYCLE.jog : CYCLE.jog + (CYCLE.run - CYCLE.jog) * (k - 1)) * hs)) * TAU; }
    } else phase = wall * 3 + i;
    miniCrowd.put(i, X, G.stand(X, Y), -Y, -ty, tx, scale, phase, mode, k, (i * 0.618) % 1);
  }
  miniCrowd.end();
}
function placeRunners(t: number, camDist: number, tgt: THREE.Vector3) {
  binsF.fill(0); binsT.fill(0);
  for (const k in counts) (counts as any)[k] = 0;
  const crossedF = countLE(crossSortedFull, t), crossed10 = countLE(crossSorted10, t);
  const crossedF1 = countLE(crossSortedFull, t - 1), crossed10_1 = countLE(crossSorted10, t - 1); // 1 秒前（列の進む速さ）
  const scale = fp ? 1 : Math.min(3.2, Math.max(1, camDist / 260));
  const draw = camDist < 6000;
  const near2 = fp ? 600 ** 2 : (Math.max(1200, camDist * 2.5) * Q.near) ** 2;
  const wallLoco = speed > 3; // 速い再生では手足は実時間で振る（そのままだと速すぎて見えない）
  runCrowd.begin();
  for (let i = 0; i < NR; i++) {
    const r = R[i];
    const ten = r.ev === Ev.Ten;
    const c = ten ? course10 : course;
    const s = runnerAt(race, r, t);
    const st = s.state, d = s.d, kind = s.kind, prog = s.prog, ei = s.evIdx;
    // 数える
    if (st === 0) { if (ten) counts.wait10++; else counts.wait++; }
    else if (st === 1) {
      if (!ten) { counts.run++; binsF[Math.floor(d / BIN)]++; if (d > counts.leader) leadLane = r.lane; counts.leader = Math.max(counts.leader, d); if (r.sex) { if (d > counts.leaderW) leadLaneW = r.lane; counts.leaderW = Math.max(counts.leaderW, d); } }
      else { counts.run10++; binsT[Math.floor(d / BIN)]++; counts.leader10 = Math.max(counts.leader10, d); }
    } else if (st === 2) { if (ten) counts.fin10++; else counts.fin++; }
    else counts.dnf++;
    if (!draw && i !== hideIdx) continue;

    const rn = rndOf[i];
    const lane = 1.4 + (r.lane + 1) * 2.6;
    const vAvg = c.L / r.net;
    let X = 0, Y = 0, dd = d, side = lane, yaw = 0, mode: number = Mode.Run, phase = 0, k = 0, custom = false;
    let heading: [number, number] | null = null; // 地図の向き（指定するとき）
    const walkWall = () => { lastD[i] = -1; return wall * 5.5 + rn * TAU; };

    if (st === 0) {
      // 列に並ぶ。号砲の前は立って待つ・準備運動、号砲の後は前の人がラインを越えた分だけ列ごと前へ進む
      const g0 = ten ? race.start10 : GUN;
      if (t < g0 - (ten ? 3000 : 3600)) continue; // フルは 8:00、10km は 9:00 から並ぶ
      const co = corralOf[i];
      if (co) {
        // ブロックの待機場所で待つ → 号砲の後、自分がラインを越える時刻に着くように歩く（前の方の人は小走り）
        const Lp = co.path.L, v = Math.max(1.0, Lp / Math.max(1, r.cross - g0)), rem = t < g0 ? Lp : Math.min(Lp, v * (r.cross - t));
        custom = true;
        if (rem >= Lp - 0.01) {
          X = co.x; Y = co.y; heading = [co.hx, co.hy];
          mode = rn < 0.13 && t < g0 - 90 ? Mode.Stretch : Mode.Stand; phase = wall * 2 + rn * TAU; lastD[i] = -1;
        } else {
          const s = Lp - rem, [wx, wy, tx, ty] = co.path.at(s), u = Math.min(1, s / 25);
          const lat = co.lat + (r.lane * CORRAL_LAT - co.lat) * u; // 進む向きの左 = (-t.y, t.x)
          X = wx - ty * lat; Y = wy + tx * lat; heading = [tx, ty];
          if (v > 1.9) { mode = Mode.Run; phase = loco(i, v, 9000 - rem, false, wallLoco); k = loS; }
          else { mode = Mode.Walk; phase = walkWall(); }
        }
      } else {
      let ahead = r.seedRank - (ten ? crossed10 : crossedF);
      // 10km は 9:30 まで IC の所で止まって待ち、そのあと 3 分ほどでスタートの後ろへ詰める
      if (ten) ahead += queue10.rankAt(HOLD10) * Math.max(0, Math.min(1, 1 - (t - START_CLOSE) / 180));
      const [qx, qy, fx, fy] = (ten ? queue10 : queue).pos(Math.max(0, ahead), r.lane);
      X = qx; Y = qy; custom = true; heading = [fx, fy];
      const lot = lotOf[i];
      if (lot && t < lot.go + lot.walk) {
        // 会場の中のブロックに並ぶ → 順にバイパスへ歩いて出て、列の場所へ
        if (t < lot.go) { X = lot.x; Y = lot.y; heading = [lot.hx, lot.hy]; mode = rn < 0.1 ? Mode.Stretch : Mode.Stand; phase = wall * 2 + rn * TAU; lastD[i] = -1; }
        else {
          const [wx, wy, tx, ty] = lot.path.at((t - lot.go) * 1.25);
          const k = Math.min(1, (t - lot.go) / 20); // 歩き出してから横へ少しずつ散る
          X = wx + ty * lot.lat * k; Y = wy - tx * lot.lat * k; heading = [tx, ty];
          mode = Mode.Walk; phase = walkWall();
        }
      } else if (t >= g0) {
        // 列の進む速さ（この 1 秒）で、走って詰める・歩く・止まって待つ
        const q = ten ? queue10 : queue, a1 = Math.max(0, ahead + (ten ? crossed10 - crossed10_1 : crossedF - crossedF1));
        const s0 = q.sAt(Math.max(0, ahead)), v = q.sAt(a1) - s0;
        if (v > 1.9) { mode = Mode.Run; phase = loco(i, v, 9000 - s0, false, wallLoco); k = loS; }
        else if (v > 0.15) { mode = Mode.Walk; phase = walkWall(); }
        else { mode = Mode.Stand; phase = wall * 2 + rn * TAU; lastD[i] = -1; }
      }
      else { mode = rn < 0.13 && t < g0 - 90 ? Mode.Stretch : Mode.Stand; phase = wall * 2 + rn * TAU; lastD[i] = -1; }
      }
    } else if (st === 1) {
      // スタート直後の 150m で、列の横の位置（道いっぱい）から走る位置（左寄り）へなめらかに寄る
      if (d < 150) { const q0 = queueSide0(r); side = q0 + (lane - q0) * ease(d / 150); }
      if (kind === Kind.None) {
        // 渋滞（スタート直後など）で遅いときは歩く
        const v = t - 4 > r.cross ? (d - runnerAt(race, r, t - 4).d) / 4 : vAvg;
        if (v < 1.9) { mode = Mode.Walk; phase = loco(i, Math.max(0.5, v), d, true, wallLoco); }
        else { mode = Mode.Run; phase = loco(i, v, d, false, wallLoco); k = loS; }
      } else if (kind === Kind.Walk) {
        mode = Mode.Walk; phase = loco(i, 1.3, d, true, wallLoco);
      } else if (kind === Kind.Water) {
        // 左の机へ寄る → 止まってマイボトルに注いで飲む → 戻る
        if (prog < 0.18) { const u = ease(prog / 0.18); side = lane + (WATER_RUN - lane) * u; yaw = 0.9 * Math.sin(u * Math.PI); mode = Mode.Walk; phase = walkWall(); }
        else if (prog < 0.86) { side = WATER_RUN; yaw = Math.PI / 2; mode = Mode.Drink; phase = wall * 3 + rn * TAU; lastD[i] = -1; }
        else { const u = ease((prog - 0.86) / 0.14); side = WATER_RUN + (lane - WATER_RUN) * u; yaw = -0.9 * Math.sin(u * Math.PI) + Math.PI / 2 * (1 - u); mode = Mode.Walk; phase = walkWall(); }
      } else if (kind === Kind.Food) {
        // 机から取って、食べながら歩く
        const u = prog < 0.2 ? ease(prog / 0.2) : 1 - ease((prog - 0.2) / 0.4);
        side = lane + (FOOD_RUN - lane) * u; yaw = prog < 0.2 ? 0.5 * u : 0;
        mode = Mode.Eat; phase = loco(i, 1.0, d, true, wallLoco);
      } else if (kind === Kind.Toilet) {
        // 列に並ぶ → 中へ（見えない）→ 戻る
        const e0 = r.evD[ei];
        let tD = toiletD[0]; for (const q of toiletD) if (Math.abs(q - e0) < Math.abs(tD - e0)) tD = q;
        const booth = tD + Math.floor(rn * BOOTHS) * 1.3;
        if (prog < 0.06) { const u = ease(prog / 0.06); side = lane + (QUEUE_SIDE - lane) * u; yaw = 1.2 * Math.sin(u * Math.PI); mode = Mode.Walk; phase = walkWall(); }
        else if (prog < 0.78) { dd = e0 + (tD - 1 - e0) * (prog - 0.06) / 0.72; side = QUEUE_SIDE; mode = Mode.Stand; phase = wall * 2 + rn * TAU; lastD[i] = -1; }
        else if (prog < 0.93) continue; // 中にいる
        else { const u = ease((prog - 0.93) / 0.07); dd = booth + (e0 - booth) * u; side = TOILET_SIDE - 1 + (lane - TOILET_SIDE + 1) * u; yaw = -Math.PI * 0.75; mode = Mode.Walk; phase = walkWall(); }
      }
    } else if (st === 2) {
      // ゴールの後：通路（メダル・計測タグ回収、約 65m）を歩き、その先の荷物エリアの方へ広がる → 4 割ほどは座りこむ、ほかは立って休む・ストレッチ
      const after = t - finishClock(r);
      if (after > 1500) continue;
      let w: number, sd: number;
      if (after < 130) { w = 4 + after * 0.5; sd = r.lane * (FIN_LANE - 1); }
      else { const u = ease(Math.min(1, (after - 130) / 150)); w = 69 + u * (20 + rn * 60); sd = r.lane * ((FIN_LANE - 1) + u * 22); }
      [X, Y] = finXY(w, sd); custom = true;
      if (after < 280) { mode = Mode.Walk; phase = walkWall(); }
      else if (rn < 0.4) { mode = Mode.SitGround; yaw = rn * 20; lastD[i] = -1; }
      else { mode = rn > 0.85 ? Mode.Stretch : Mode.Stand; phase = wall * 2 + rn * TAU; yaw = rn * 9; lastD[i] = -1; }
    } else {
      // 途中棄権：道の端へ歩いて座りこみ、収容バスを待つ
      const since = t - r.stopT;
      const pick = Math.min(r.stopT + 9000, Math.max(r.stopT + 120, sweepAt(r.stopD)));
      if (t > pick) continue;
      if (since < 25) { const u = ease(since / 25); side = lane + (10 - lane) * u; yaw = 1.3 * Math.sin(u * Math.PI); mode = Mode.Walk; phase = walkWall(); }
      else { side = 10.3 + rn * 1.5; yaw = -Math.PI / 2; mode = Mode.SitGround; lastD[i] = -1; }
    }
    c.at(dd, P);
    if (!custom) { X = P[0] - P[3] * side; Y = P[1] + P[2] * side; }
    // 向き：進む向き（world (tx, -ty)）を yaw だけ左へ回す（左 = world (-ty, -tx)）
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    let wx = P[2] * cy - P[3] * sy, wz = -P[3] * cy - P[2] * sy;
    if (heading) { wx = heading[0]; wz = -heading[1]; }
    if (i === hideIdx) { // 自分：描かずに、目の位置と向きを覚える
      me.x = X; me.y = custom ? G.stand(X, Y) : G.stand(X, Y, P[0], P[1]); me.z = -Y; me.hx = wx; me.hz = wz;
      me.mode = mode; me.phase = phase; me.k = k; me.seen = true;
      continue;
    }
    if (snd) { // 耳（カメラ）の近くの人を数える
      const ex = X - camera.position.x, ez = -Y - camera.position.z, ey = camera.position.y - G.stand(X, Y);
      const e2 = ex * ex + ez * ez + ey * ey;
      if (e2 < 6400) { const w = 1 / (1 + e2 / 150); if (mode === Mode.Run) ear.run += w; else if (mode === Mode.Walk || mode === Mode.Eat) ear.walk += w; }
    }
    const dx = X - tgt.x, dz = -Y - tgt.z;
    if (dx * dx + dz * dz > near2) continue;
    runCrowd.put(i, X, custom ? G.stand(X, Y) : G.stand(X, Y, P[0], P[1]), -Y, wz, wx, scale, phase, mode, k, rn);
  }
  runCrowd.end();
}

// ---- 車：先導車・最後尾の収容バス --------------------------------------------------
function vehicle(len: number, w: number, hgt: number, color: number, label: string) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, len), new THREE.MeshLambertMaterial({ color })); b.position.y = hgt / 2 + 0.3; b.castShadow = true;
  const win = new THREE.Mesh(new THREE.BoxGeometry(w * 1.01, hgt * 0.3, len * 0.8), new THREE.MeshLambertMaterial({ color: 0x223344 })); win.position.y = hgt * 0.72 + 0.3;
  for (const z of [-len * 0.32, len * 0.32]) for (const x of [-w / 2, w / 2]) {
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.25, 10), new THREE.MeshLambertMaterial({ color: 0x1a1a1a }));
    wh.rotation.z = Math.PI / 2; wh.position.set(x, 0.38, z); g.add(wh);
  }
  const sp = textSprite(label, { bg: 'rgba(0,0,0,0.75)', size: 36 }); sp.position.y = hgt + 3; sp.scale.multiplyScalar(0.7);
  g.add(b, win, sp); g.userData.label = sp; scene.add(g); return g;
}
const lead = vehicle(4.6, 1.8, 1.5, 0xffffff, '先導車');
const bus = vehicle(11, 2.5, 3.0, 0xd35400, '最後尾 収容バス');
const bus10 = vehicle(7, 2.2, 2.6, 0x16a085, '10km 最後尾');
function placeVehicle(v: THREE.Group, c: Course, d: number, visible: boolean, side = 3.5) {
  v.visible = visible; if (!visible) return;
  v.userData.label.visible = camMode === 'free'; // 中継・ハイライトでは札を出さない（人が隠れる）
  v.position.copy(posOn(c, d, side));
  v.rotation.y = Math.atan2(P[2], -P[3]);
}
const sweep10 = [{ d: 0, t: race.start10 + 600 }, { d: course10.L, t: race.start10 + 120 * 60 }];
// ---- 中継のヘリ：男子の先頭・女子の先頭の上を、少し後ろ・横 140m・高さ 110m ほどで追う ----------------
// ときどきコースの反対側へ回り込む。横の位置だけをなめらかに動かす（前後は先頭にぴったり付く）
interface TVHeli { h: Heli; lead: () => number; on: () => boolean; side: number; sideCur: number; sideAt: number; ph: number; cam: () => THREE.Vector3; prevSide: number }
function tvHeli(body: number, stripe: number, lead: () => number, on: () => boolean, side: number, ph: number): TVHeli {
  const h = makeHeli(body, stripe); h.g.visible = false; scene.add(h.g);
  const o: TVHeli = { h, lead, on, side, sideCur: side * 140, prevSide: side * 140, sideAt: 0, ph, cam: () => o.h.g.localToWorld((o.h.g.userData.cam as THREE.Vector3 | undefined)?.clone() ?? new THREE.Vector3(0, 0.22, 2.85)) };
  return o;
}
const racing = () => counts.leader > 0 && counts.run > 0 && counts.leader < course.L - 40;
const helis = [
  tvHeli(0xf2f2ee, 0x1f5fa8, () => leadD(), () => simT > GUN - 900 && (simT < GUN + 600 || racing()), 1, 0),
  tvHeli(0xf2f2ee, 0xc0392b, () => Math.max(5, counts.leaderW), () => counts.leaderW > 0 && counts.run > 0 && counts.leaderW < course.L - 40 && simT > GUN + 600, -1, 2.1),
];
// 外のヘリのモデル：shonan/assets/heli/ に *.glb（と heli.json）があればそれを使う。画面に .glb を落としても試せる
const HELI_GLB = import.meta.glob('../assets/heli/*.glb', { query: '?inline', import: 'default', eager: true }) as Record<string, string>;
const HELI_OPT = (Object.values(import.meta.glob('../assets/heli/heli.json', { import: 'default', eager: true }))[0] ?? {}) as HeliModelOpt;
function useHeliModel(src: THREE.Object3D, opt: HeliModelOpt) {
  for (const o of helis) {
    const old = o.h.g, nh = heliFromModel(src, opt);
    nh.g.position.copy(old.position); nh.g.rotation.copy(old.rotation); nh.g.visible = old.visible;
    scene.remove(old); scene.add(nh.g); o.h = nh;
  }
}
const heliLoader = new GLTFLoader();
{
  const url = Object.values(HELI_GLB)[0];
  if (url) heliLoader.load(url, (gl) => useHeliModel(gl.scene, HELI_OPT), undefined, (e) => console.warn('ヘリのモデルを読めませんでした', e));
}
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', async (e) => {
  const f = e.dataTransfer?.files[0]; if (!f || !/\.(glb|gltf)$/i.test(f.name)) return;
  e.preventDefault();
  const q = new URLSearchParams(location.hash.slice(1));
  heliLoader.parse(await f.arrayBuffer(), '', (gl) => useHeliModel(gl.scene, { rotateY: +(q.get('heliRot') ?? 0) }), (err) => alert('ヘリのモデルを読めませんでした：' + err.message));
});
const HV = new THREE.Vector3();
function placeHelis(dt: number, camDist: number) {
  for (const o of helis) {
    const g = o.h.g; g.visible = o.on(); if (!g.visible) continue;
    if (wall > o.sideAt) { if (o.sideAt) o.side = -o.side; o.sideAt = wall + 35 + Math.random() * 50; }
    o.ph += dt * 0.12;
    o.prevSide = o.sideCur; o.sideCur += (o.side * 140 - o.sideCur) * (1 - Math.exp(-dt * 0.35));
    const d = o.lead(), sd = o.sideCur + 25 * Math.cos(o.ph * 0.7) * Math.sign(o.sideCur || 1);
    g.position.copy(posX(course, d - 90 + 30 * Math.sin(o.ph), sd, 0));
    g.position.y = Math.max(g.position.y, 0) + 110 + 8 * Math.sin(o.ph * 1.3);
    // 機首を先頭の少し前に向け、少し前に傾ける。横へ動くときは傾ける
    HV.copy(posX(course, d + 30, 0, 0)).sub(g.position);
    g.rotation.set(0, 0, 0, 'YXZ');
    g.rotation.y = Math.atan2(HV.x, HV.z); g.rotation.x = 0.08;
    g.rotation.z = Math.max(-0.35, Math.min(0.35, (o.sideCur - o.prevSide) / Math.max(dt, 1e-3) * 0.02));
    g.scale.setScalar(camMode === 'free' ? Math.min(3, Math.max(1, camDist / 400)) : 1);
    o.h.spin(dt);
  }
}
/** 耳に届くヘリの音（0〜0.5）。ヘリの画面ではいちばん大きい */
function heliLoud(cp: THREE.Vector3) {
  if (camMode === 'tv' && shot?.heli) return 0.5;
  let a = 0;
  for (const o of helis) if (o.h.g.visible) a = Math.max(a, 0.5 * Math.min(1, (110 / Math.max(1, o.h.g.position.distanceTo(cp))) ** 2));
  return a;
}


// ---- 沿道の応援 ---------------------------------------------------------------
// 西湘バイパス（自動車専用道）には人がいない。会場・江の島・浜辺の公園の前は多め。
// ランナーが近くを通ると手を振る・拍手する。1 割ほどは縁石や椅子に座って見る
const NSTAFF = people.length;
// コースの道の端（中心線から、m）：25m ごとに、コースの点にかかる地図の道の幅から（湘南は 11m）
const EDGE_BIN = 25, edgeOf: number[] = [];
if (!SHONAN) {
  const cell = 60, grid = new Map<string, [number, number, number, number, number][]>();
  for (const [f, w] of map.roads) for (let i = 0; i + 3 < f.length; i += 2) {
    const a = [f[i] * U, f[i + 1] * U], b = [f[i + 2] * U, f[i + 3] * U];
    for (const q of [a, b]) { const k = Math.floor(q[0] / cell) + ',' + Math.floor(q[1] / cell); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push([a[0], a[1], b[0], b[1], w]); }
  }
  for (let d = 0; d < course.L; d += EDGE_BIN) {
    course.at(d, P); const x = P[0], y = P[1]; let e = 11;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [ax, ay, bx, by, w] of grid.get((Math.floor(x / cell) + i) + ',' + (Math.floor(y / cell) + j)) ?? []) {
      const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l));
      const q = Math.hypot(x - ax - dx * u, y - ay - dy * u);
      if (q < w / 2 + 2) e = Math.max(e, q + w / 2);
    }
    edgeOf.push(Math.min(26, e));
  }
}
const edgeAt = (d: number) => SHONAN ? 11 : edgeOf[Math.max(0, Math.min(edgeOf.length - 1, Math.round(d / EDGE_BIN)))];
if (!SHONAN) { // ほかの大会：コース全体の両側。スタート・フィニッシュ・折り返しの前は多め。帰りに同じ道を通る所は、遅い方の収容バスまで残る
  const hot = [{ d: 0, w: 3.5, r: 700 }, { d: course.L, w: 4, r: 900 }, ...map.turns.map((d) => ({ d, w: 2.5, r: 600 }))];
  // 大会の設定の「応援の多い所」：コースがそこから 80m 以内を通るたびに
  const kx = 111320 * Math.cos(map.origin[0] * Math.PI / 180);
  for (const sp of EVENT.cheerSpots ?? []) {
    const sx = (sp.lon - map.origin[1]) * kx, sy = (sp.lat - map.origin[0]) * 111320; let inside = -1, best = { d: 0, q: Infinity };
    for (let d = 0; d <= course.L; d += 5) {
      course.at(d, P); const q = Math.hypot(P[0] - sx, P[1] - sy);
      if (q < 80) { if (inside < 0) best = { d, q: Infinity }; inside = d; if (q < best.q) best = { d, q }; }
      else if (inside >= 0) { hot.push({ d: best.d, w: sp.w, r: sp.r }); inside = -1; }
    }
    if (inside >= 0) hot.push({ d: best.d, w: sp.w, r: sp.r });
  }
  const base = EVENT.cheerBase ?? 0.14;
  for (let d = 0; d < course.L - 150; d += 1) {
    let dens = base; for (const hz of hot) dens += base * hz.w * Math.exp(-(((d - hz.d) / hz.r) ** 2));
    for (const side of [-1, 1]) {
      if (rnd() > dens) continue;
      const off = side * (edgeAt(d) + 0.6 + rnd() * 3);
      if (side > 0 && (WATER_KM.some((k) => Math.abs(d - k * 1000 * SCALE) < 9) || toiletD.some((q) => d - q > -35 && d - q < 10))) continue;
      course.at(d, P); const t = reopen.at(P[0], P[1]);
      addPerson(d, off, false, Mode.Cheer, GUN - 3600, (t > -Infinity ? t : sweepAt(d)) + 900 + rnd() * 900);
    }
  }
} else {
  const turn1 = map.turns[0];
  const hot = [{ d: 0, w: 3.5, r: 900 }, { d: turn1, w: 3, r: 700 }, { d: 10800, w: 1.6, r: 500 }, { d: 14200, w: 1.5, r: 500 }, { d: 5100, w: 1.6, r: 600 }];
  for (let d = 0; d < turn1; d += 1) {
    if (map.bp[Math.floor(d / 50)] === '1') continue;
    let dens = 0.16; for (const hz of hot) dens += 0.16 * hz.w * Math.exp(-(((d - hz.d) / hz.r) ** 2));
    for (const side of [-1, 1]) {
      if (rnd() > dens) continue;
      const off = side * (11 + rnd() * 3.5);
      // 給水・給食・トイレの所は空ける
      if (side > 0 && (WATER_KM.some((k) => Math.abs(d - k * 1000 * SCALE) < 7) || toiletD.some((q) => d - q > -35 && d - q < 10))) continue;
      const back = 2 * turn1 - d; // 帰りに同じ所を通る距離
      const tLeave = Math.max(sweepAt(d), sweepAt(back));
      addPerson(d, off, false, Mode.Cheer, GUN - 3600, tLeave + 900 + rnd() * 900, back);
    }
  }
}
const coats = [0x2c3e50, 0x7f8c8d, 0xc0392b, 0xecf0f1, 0x8e5a2b, 0x1f6fb2, 0x556b2f, 0xe67e22, 0x4b3f72, 0x111111];
const pplCrowd = new Crowd(personGeometry(), people.length, (i, st) => {
  const f = people[i];
  if (f.fixed) guestStyle(i, st); else if (f.kind === 1) guardStyle(i, st); else if (f.kind === 2) medicStyle(i, st); else if (f.staff) staffStyle(i, st); else spectatorStyle(i, st);
});
scene.add(pplCrowd.mesh);
void NSTAFF;
function placePeople(t: number, camDist: number, tgt: THREE.Vector3) {
  const scale = Math.min(3.2, Math.max(1, camDist / 260));
  const near2 = (Math.max(1200, camDist * 2.5) * Q.near) ** 2;
  pplCrowd.begin();
  if (camDist < 6000) for (let i = 0; i < people.length; i++) {
    const f = people[i];
    if (t < f.from || t > f.to) continue;
    const dx = f.x - tgt.x, dz = -f.y - tgt.z;
    if (dx * dx + dz * dz > near2) continue;
    // 近くをランナーが通っているか
    const b = Math.floor(f.d / BIN);
    const busy = Math.min(1, ((binsF[b] ?? 0) + (binsF[b + 1] ?? 0) + (f.d2 >= 0 ? (binsF[Math.floor(f.d2 / BIN)] ?? 0) : 0)) / 14);
    let mode: number;
    if (f.fixed) mode = towerMode(i, f, t);
    else if (f.staff) mode = f.act === Mode.HandOut ? (busy > 0.03 ? Mode.HandOut : Mode.Stand) : f.act === Mode.Clap && busy > 0.03 ? Mode.Clap : Mode.Stand;
    else if (f.rnd < 0.11) mode = Mode.SitCurb;
    else if (busy > 0.25) mode = f.rnd < 0.55 ? Mode.Cheer : Mode.Clap;
    else if (busy > 0.02) mode = f.rnd < 0.35 ? Mode.Clap : Mode.Stand;
    else mode = Mode.Stand;
    if (snd && (mode === Mode.Cheer || mode === Mode.Clap)) {
      const ex = f.x - camera.position.x, ez = -f.y - camera.position.z, ey = camera.position.y - f.h;
      const e2 = ex * ex + ez * ez + ey * ey;
      if (e2 < 10000) { const w = 1 / (1 + e2 / 200); if (mode === Mode.Cheer) ear.cheer += w; else ear.clap += w; }
    }
    pplCrowd.put(i, f.x, f.h, -f.y, f.cos, f.sin, scale, wall * 3 + f.ph, mode, busy, f.rnd);
  }
  pplCrowd.end();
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
    const hy = [a.y, a.y, b.y, b.y];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(verts[k][0], hy[k] + 3, verts[k][1]); nn.push(verts[k][2], verts[k][3]); uu.push(us[k]); }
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
  return { el, p: new THREE.Vector3(x * U, G.terrain(x * U, y * U) + 8, -y * U), cat };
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
  finish: () => { follow = null; flyTo(posOn(course, course.L - 30, 0), 230, 1.0, 2.6); },
  all: () => {
    follow = null;
    if (SHONAN) { flyTo(posOn(course, 9000, 0, 0), 21000, 0.75, 0.02); return; }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let d = 0; d < course.L; d += 100) { course.at(d, P); x0 = Math.min(x0, P[0]); x1 = Math.max(x1, P[0]); y0 = Math.min(y0, P[1]); y1 = Math.max(y1, P[1]); }
    flyTo(toWorld((x0 + x1) / 2, (y0 + y1) / 2), Math.max(x1 - x0, y1 - y0) * 1.25, 0.75, 0.02);
  },
  leader: () => { followRunner = null; follow = () => posOn(course, Math.max(10, counts.leader), 0); flyTo(follow(), 160, 1.05); },
  bus: () => { followRunner = null; follow = () => posOn(course, Math.max(5, sweepDistAt(race.sweep, simT)), 0); flyTo(follow(), 200, 1.05); },
};
{ // 大会ごとの「見る場所」（ボタンはフィニッシュの前に入れる）
  const fin = document.querySelector<HTMLButtonElement>('[data-view="finish"]')!;
  EVENT.views.forEach((v, i) => {
    const key = 'ev' + i, d = v.turn !== undefined ? map.turns[v.turn] : v.km !== undefined ? v.km * 1000 * SCALE : v.d ?? 0;
    views[key] = () => { follow = null; flyTo(posOn(course, d, 0), v.dist, v.polar, v.az); };
    const b = document.createElement('button'); b.dataset.view = key; b.textContent = v.label; fin.before(b);
  });
}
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

// ---- 自分の記録で追体験 -------------------------------------------------------------
// 記録（ネット、任意でグロス・5km ごとの通過）から、データの中のいちばん近い人を自分とみなす。
// グロスがあればスタートラインを越えた時刻を合わせ、通過タイムがあればペース配分をそれに置きかえる。
// 入力はこのブラウザ（localStorage）にだけ保存する
const parseT = (v: string) => { const m = v.trim().match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/); return m ? (m[3] !== undefined ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 3600 + +m[2] * 60) : NaN; };
const ME_KEY = `${EVENT.id}-me`;
const meInputs = ['meEv', 'meSex', 'meNet', 'meGross', 'meSplits'];
try { const sv = JSON.parse(localStorage.getItem(ME_KEY) ?? '{}'); for (const k of meInputs) if (sv[k] !== undefined) ($(k) as HTMLInputElement).value = sv[k]; } catch { /* 無視 */ }
let meRunner: Runner | null = null, behind = false, lookYaw = 0, lookPitch = 0;
let meSaved: { cross: number; prof: number; net: number } | null = null;
function profileFromSplits(L: number, pts: [number, number][]): Profile {
  const n = Math.ceil(L / STEP);
  const tau = new Float32Array(n + 1), inv = new Float32Array(NT + 1);
  const T = pts[pts.length - 1][1];
  const tAt = (d: number) => { for (let i = 1; i < pts.length; i++) if (d <= pts[i][0]) return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * (d - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return T; };
  const dAt = (t: number) => { for (let i = 1; i < pts.length; i++) if (t <= pts[i][1]) return pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * (t - pts[i - 1][1]) / (pts[i][1] - pts[i - 1][1]); return L; };
  for (let j = 0; j <= n; j++) tau[j] = tAt(Math.min(L, j * STEP)) / T;
  for (let k = 0; k <= NT; k++) inv[k] = dAt(k / NT * T);
  return { tau, inv };
}
function startMe() {
  const ev = +($('meEv') as HTMLSelectElement).value, sex = +($('meSex') as HTMLSelectElement).value;
  const net = parseT(($('meNet') as HTMLInputElement).value), gross = parseT(($('meGross') as HTMLInputElement).value);
  if (!(net > 0)) { alert('ネットタイムを 4:12:34 のように入れてください'); return; }
  const sv: Record<string, string> = {}; for (const k of meInputs) sv[k] = ($(k) as HTMLInputElement).value;
  try { localStorage.setItem(ME_KEY, JSON.stringify(sv)); } catch { /* 無視 */ }
  stopMe();
  const g0 = ev ? race.start10 : GUN;
  let best = -1, bestErr = Infinity;
  for (let i = 0; i < NR; i++) {
    const r = R[i];
    if (r.ev !== (ev ? Ev.Ten : Ev.Full) || r.stopD !== Infinity || (sex >= 0 && r.sex !== sex)) continue;
    let e = Math.abs(r.net - net);
    if (gross > 0) e += Math.abs((r.cross - g0) - (gross - net)) * 0.3;
    if (e < bestErr) { bestErr = e; best = i; }
  }
  if (best < 0) return;
  const r = R[best];
  meSaved = { cross: r.cross, prof: r.prof, net: r.net };
  if (gross > net) r.cross = g0 + gross - net;
  const c = ev ? course10 : course;
  const sp = ($('meSplits') as HTMLInputElement).value.split(/[,、\s]+/).map(parseT).filter((v) => v > 0);
  if (sp.length) {
    const pts: [number, number][] = [[0, 0]];
    sp.forEach((t, k) => { const d = (k + 1) * 5000 * SCALE; if (d < c.L && t > pts[pts.length - 1][1] && t < net) pts.push([d, t]); });
    pts.push([c.L, net]);
    const list = ev ? race.profiles10 : race.profiles;
    list.push(profileFromSplits(c.L, pts)); r.prof = list.length - 1;
  }
  r.net = net; // 自分の記録そのものにする
  finalize(r, (ev ? race.profiles10 : race.profiles)[r.prof]);
  meRunner = r; hideIdx = best; fp = true; behind = false; lookYaw = 0; lookPitch = 0; me.seen = false;
  followRunner = r; follow = null;
  camera.near = 0.08; camera.fov = 70; camera.updateProjectionMatrix();
  controls.enabled = false;
  document.body.classList.add('fpmode'); $('fp').classList.add('show');
  if (simT < r.cross - 240 || simT > finishClock(r)) simT = r.cross - 240;
  speed = 10; document.querySelectorAll('[data-speed]').forEach((x) => x.classList.toggle('on', (x as HTMLElement).dataset.speed === '10'));
}
function stopMe() {
  if (!fp) return;
  if (meRunner && meSaved) {
    const r = meRunner; r.cross = meSaved.cross; r.prof = meSaved.prof; r.net = meSaved.net;
    finalize(r, (r.ev === Ev.Ten ? race.profiles10 : race.profiles)[r.prof]);
  }
  fp = false; hideIdx = -1; meRunner = null; followRunner = null;
  camera.near = 1; baseFov = 40; fitFov(); camera.updateProjectionMatrix();
  controls.enabled = true;
  document.body.classList.remove('fpmode'); $('fp').classList.remove('show');
  flyTo(new THREE.Vector3(me.x, me.y, me.z), 90, 1.1);
}
$('meGo').onclick = startMe;
$('fpExit').onclick = stopMe;
$('fpView').onclick = () => { behind = !behind; $('fpView').textContent = behind ? '自分の目線に戻る' : '後ろから見る'; };
addEventListener('keydown', (e) => {
  if (!fp || (e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'Escape') stopMe();
  if (e.key === 'v' || e.key === 'V') $('fpView').click();
});
{ // ドラッグで見回す（放すとゆっくり前へ戻る）
  let drag = false, px = 0, py = 0;
  canvas.addEventListener('pointerdown', (e) => { if (fp) { drag = true; px = e.clientX; py = e.clientY; } });
  addEventListener('pointerup', () => { drag = false; });
  addEventListener('pointermove', (e) => {
    if (!fp || !drag) return;
    lookYaw += (e.clientX - px) * 0.005; lookPitch = Math.max(-1.2, Math.min(1.0, lookPitch - (e.clientY - py) * 0.004));
    px = e.clientX; py = e.clientY;
  });
  (window as any).__fpRelax = () => { if (!drag) { lookYaw *= 0.985; lookPitch *= 0.985; } };
}
const hd = new THREE.Vector3();
/** 一人称のカメラ。頭は走りに合わせて少し上下・左右にゆれる */
function fpCamera(dt: number) {
  if (!meRunner || !me.seen) return;
  (window as any).__fpRelax();
  const hs = runCrowd.height(hideIdx);
  const len = Math.hypot(me.hx, me.hz) || 1;
  const fx = me.hx / len, fz = me.hz / len;
  hd.set(fx, 0, fz);
  const run = me.mode === Mode.Run, walk = me.mode === Mode.Walk || me.mode === Mode.Eat;
  const amp = run ? 0.035 + 0.02 * Math.min(1, me.k) : walk ? 0.02 : 0;
  const bob = amp * Math.abs(Math.cos(me.phase)) , sway = (run || walk ? 0.02 : 0) * Math.sin(me.phase);
  const sit = me.mode === Mode.SitGround ? 0.55 : 1;
  const eye = 1.6 * hs * sit + bob;
  const cy = Math.cos(lookYaw), sy = Math.sin(lookYaw);
  const lx = fx * cy - fz * sy, lz = fz * cy + fx * sy; // 見る向き（水平）
  if (!behind) {
    camera.position.set(me.x + fz * sway + fx * 0.12, me.y + eye, me.z - fx * sway + fz * 0.12);
    const cp = Math.cos(lookPitch - 0.06), spch = Math.sin(lookPitch - 0.06);
    camera.lookAt(camera.position.x + lx * cp * 10, camera.position.y + spch * 10, camera.position.z + lz * cp * 10);
  } else {
    const k = 1 - Math.exp(-dt * 4);
    const want = new THREE.Vector3(me.x - lx * 6, me.y + 2.6 + lookPitch * 2, me.z - lz * 6);
    camera.position.lerp(want, k);
    camera.lookAt(me.x + lx * 2, me.y + 1.3, me.z + lz * 2);
  }
  controls.target.set(me.x + fx * 20, me.y, me.z + fz * 20);
}
/** 一人称の表示：距離・ペース・次の給水・給食・関門 */
let paceHist: [number, number][] = [];
function fpHud() {
  const r = meRunner; if (!r) return;
  const s = runnerAt(race, r, simT);
  const ten = r.ev === Ev.Ten, L = ten ? course10.L : course.L;
  const el = s.state === 1 ? simT - r.cross : s.state === 2 ? r.net : 0;
  paceHist.push([simT, s.d]); while (paceHist.length > 2 && paceHist[0][0] < simT - 120) paceHist.shift();
  const [t0, d0] = paceHist[0];
  const pnow = s.state === 1 && s.d - d0 > 5 ? (simT - t0) / ((s.d - d0) / 1000) : 0;
  const pace = (p: number) => p > 0 && p < 3600 ? `${Math.floor(p / 60)}'${String(Math.round(p % 60)).padStart(2, '0')}"/km` : '—';
  const km = s.d / 1000 / (ten ? 1 : SCALE);
  let next = '';
  if (!ten && s.state === 1) {
    const w = WATER_KM.find((k) => k * 1000 * SCALE > s.d + 5), f = FOOD.find((x) => x.km * 1000 * SCALE > s.d + 5);
    const g = race.gates.find((x) => x.d > s.d);
    if (w) { const wi = WATER_INFO[WATER_KM.indexOf(w)]; next += `次の給水（${wi.n} 番${wi.drinks ? '：' + wi.drinks : ''}）まで ${Math.round(w * 1000 * SCALE - s.d)}m<br>`; }
    if (f) next += `次の給食 ${f.name.split(' ')[0]}（${f.items}）まで ${((f.km * 1000 * SCALE - s.d) / 1000).toFixed(1)}km<br>`;
    if (g) next += `次の関門 ${g.name.split(' ')[0]}：閉鎖 ${fmtHM(g.close)}（あと ${fmtHMS(Math.max(0, g.close - simT))}）<br>`;
  }
  const act = s.kind === Kind.Water ? '給水中' : s.kind === Kind.Food ? '給食を食べながら歩く' : s.kind === Kind.Toilet ? 'トイレ' : s.kind === Kind.Walk ? '歩き' : '';
  const head = s.state === 0 ? `スタート待ち（号砲まで ${fmtHMS(Math.max(0, (ten ? race.start10 : GUN) - simT))}・ライン通過 ${fmtHMS(r.cross)}）`
    : s.state === 2 ? `<b class="big">フィニッシュ ${fmtHMS(r.net)}</b>（グロス ${fmtHMS(finishClock(r) - (ten ? race.start10 : GUN))}）` : `<b class="big">${km.toFixed(2)}km</b> / ${ten ? '10' : '42.195'}km　${act}`;
  $('fpText').innerHTML = `<b>追体験：${ten ? EVENT.tenName ?? '10km' : 'フル'} ${fmtHMS(r.net)} の記録</b><br>${head}<br>` +
    (s.state === 1 ? `経過 ${fmtHMS(el)}・平均 ${pace(el / Math.max(0.2, km))}・いま ${pace(pnow / (ten ? 1 : 1 / SCALE))}<br>残り ${((L - s.d) / 1000 / (ten ? 1 : SCALE)).toFixed(2)}km<br>` : '') + next +
    `時刻 ${fmtHMS(simT)}`;
}

// ---- 定点カメラ・テレビ中継 -------------------------------------------------------------
/** コースの外（スタートの手前・フィニッシュの先）は、端の向きのまま延ばす */
function posX(c: Course, d: number, side: number, h = 0) {
  const dc = Math.min(c.L, Math.max(0, d));
  c.at(dc, P);
  const ex = d - dc;
  const x = P[0] + P[2] * ex - P[3] * side, y = P[1] + P[3] * ex + P[2] * side;
  return new THREE.Vector3(x, G.stand(x, y) + h, -y);
}
interface Shot { name: string; pos: () => THREE.Vector3; look: () => THREE.Vector3; d?: number; heli?: TVHeli }
/** 地名から、往路でいちばん近いコースの位置と横 */
function nearLabel(name: string): { d: number; side: number } | null {
  const l = map.labels.find((q) => q[0] === name); if (!l) return null;
  const x = l[1] * U, y = l[2] * U;
  let best = { d: 0, side: 0, q: Infinity };
  for (let d = 0; d < (SHONAN ? map.turns[0] : course.L); d += 10) { course.at(d, P); const dx = x - P[0], dy = y - P[1], q = dx * dx + dy * dy; if (q < best.q) best = { d, side: -P[3] * dx + P[2] * dy, q }; }
  return best.q < 600 ** 2 ? best : null;
}
const fixedCams: Shot[] = [];
const roadside = (name: string, d: number, side: number, h = 2.6, back = 45) => {
  const sd = Math.sign(side || 1) * Math.min(14, Math.max(11, Math.abs(side)));
  fixedCams.push({ name, d, pos: () => posX(course, d, sd, h), look: () => posX(course, d - back, 0, 1.2) });
};
fixedCams.push({ name: 'スタート台（正面）', d: 0, pos: () => posX(course, 22, -3, 2.2), look: () => posX(course, -25, -2, 2.4) });
fixedCams.push({ name: 'スタート（俯瞰）', d: 0, pos: () => posX(course, 60, 70, 45), look: () => posX(course, -120, 0, 0) });
for (const [label, nm] of EVENT.cams) {
  const n = nearLabel(label); if (n) roadside(nm, n.d, label.includes('水族館') ? -n.side : n.side, label.includes('水族館') ? 3.2 : 2.6, label.includes('水族館') ? 60 : 45);
}
map.turns.forEach((td, i) => { const sd = i % 2 ? -14 : 14; fixedCams.push({ name: `${EVENT.turnShort[i] ?? ''} 折り返し`, d: td, pos: () => posX(course, td + 25, sd, 7), look: () => posX(course, td - 25, 0, 1) }); });
fixedCams.push({ name: 'フィニッシュ（正面）', d: course.L, pos: () => posX(course, course.L + 16, 2, 2.3), look: () => posX(course, course.L - 35, 0, 2.2) });
fixedCams.push({ name: 'フィニッシュ（俯瞰）', d: course.L, pos: () => posX(course, course.L - 70, 45, 30), look: () => posX(course, course.L, 0, 1) });
fixedCams.sort((a, b) => (a.d ?? 0) - (b.d ?? 0));

let camMode: 'free' | 'fixed' | 'tv' = 'free';
let shot: Shot | null = null, shotUntil = 0, shotName = '';
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let snap = true, snapN = 0; // snapN：時刻を飛ばした後、先頭の位置が数え直されるまで数コマは追いかけずに置く
function useShot(sh: Shot, secs: number) { shot = sh; shotName = sh.name; shotUntil = wall + secs; snap = true; }
const leadD = () => Math.max(5, counts.leader);
const laneSide = (lane: number) => 1.4 + (lane + 1) * 2.6;
/** 中継バイク：先頭の人の斜め前、同じ側（コーンや中央線をはさまない）を並走して、少し振り返って撮る。外側の列なら内側から、内側の列なら外側から */
function bikeShot(d: () => number, lane: () => number, name: string): Shot {
  return {
    name,
    pos: () => { const sd = laneSide(lane()); return posX(course, d() + 4.5, sd < 4 ? sd + 3.2 : sd - 3.2, 1.65); },
    look: () => posX(course, d() - 1.5, laneSide(lane()), 1.15),
  };
}
// 中継のカメラ：バイク（横から並走）・先導車（前から）・ヘリ（上から）・定点・女子の先頭・集団・フィニッシュ
const TV = {
  bike: (): Shot => bikeShot(leadD, () => leadLane, '中継バイク（先頭）'),
  car: (): Shot => ({ name: '先導車（先頭）', pos: () => posX(course, leadD() + 11, laneSide(leadLane) * 0.75, 2.7), look: () => posX(course, leadD() - 3, laneSide(leadLane), 1.2) }),
  // ヘリの画面は、空を飛んでいるヘリ（男子の先頭の上）の機首のカメラから撮る
  heli: (): Shot => ({ name: 'ヘリコプター', heli: helis[0], pos: () => helis[0].cam(), look: () => posX(course, leadD() + 30, 0, 0) }),
  women: (): Shot => bikeShot(() => Math.max(5, counts.leaderW), () => leadLaneW, '中継バイク（女子の先頭）'),
  pack: (): Shot => {
    let bi = 0; for (let i = 0; i < binsF.length; i++) if (binsF[i] > binsF[bi]) bi = i;
    const d = bi * BIN + BIN / 2;
    return { name: `ランナーの集団（${(d / SCALE / 1000).toFixed(1)}km）`, pos: () => posX(course, d + 8, 12, 4.5), look: () => posX(course, d - 25, 0, 1) };
  },
};
function director() {
  // 次のカット。号砲の前はスタート、先頭が走っている間は先頭まわりを中心に、先頭のゴール後はフィニッシュと集団
  const t = simT;
  const fin = fixedCams.filter((c) => c.name.startsWith('フィニッシュ'));
  if (t < GUN - 30) return useShot(fixedCams[Math.random() < 0.6 ? 0 : 1], 14);
  if (t < GUN + 240) return useShot(Math.random() < 0.5 ? fixedCams[0] : fixedCams[1], 10);
  const L = counts.leader;
  if (counts.run > 0 && L < course.L - 400 && counts.fin === 0) {
    const ahead = fixedCams.find((c) => (c.d ?? 0) > L + 40 && (c.d ?? 0) < L + 500);
    const r = Math.random();
    if (ahead && r < 0.3) return useShot(ahead, 14);
    if (r < 0.52) return useShot(TV.bike(), 12);
    if (r < 0.7) return useShot(TV.car(), 10);
    if (r < 0.82) return useShot(TV.heli(), 10);
    if (r < 0.92 && counts.leaderW > 0) return useShot(TV.women(), 10);
    return useShot(TV.pack(), 10);
  }
  if (counts.run > 0 && counts.fin < 3) return useShot(Math.random() < 0.6 ? fin[0] : TV.car(), 10);
  const r = Math.random();
  if (r < 0.45) return useShot(fin[Math.floor(Math.random() * fin.length)], 12);
  if (r < 0.75) return useShot(TV.pack(), 10);
  const busy = fixedCams.filter((c) => (binsF[Math.floor((c.d ?? 0) / BIN)] ?? 0) > 3);
  return useShot(busy.length ? busy[Math.floor(Math.random() * busy.length)] : fin[0], 12);
}
function tvCamera(dt: number) {
  if (camMode === 'tv' && (wall > shotUntil || !shot)) { if (script) nextScene(); else director(); }
  if (!shot) return;
  const p = shot.pos(), l = shot.look();
  if (snap || snapN > 0) { camPos.copy(p); camLook.copy(l); snap = false; snapN--; }
  else { const k = 1 - Math.exp(-dt * 5); camPos.lerp(p, k); camLook.lerp(l, k); }
  camera.position.copy(camPos); camera.lookAt(camLook);
  controls.target.copy(camLook);
}
function setCamMode(m: 'free' | 'fixed' | 'tv', sh?: Shot) {
  if (fp) stopMe();
  camMode = m; follow = null;
  controls.enabled = m === 'free';
  camera.near = m === 'free' ? 1 : 0.3; baseFov = m === 'free' ? 40 : 45; fitFov(); camera.updateProjectionMatrix();
  document.body.classList.toggle('tvmode', m !== 'free');
  if (m === 'fixed' && sh) useShot(sh, 1e9);
  if (m === 'tv') { shot = null; shotUntil = 0; }
  if (m !== 'tv') script = null;
  if (m === 'free') { shot = null; flyTo(camLook.clone(), 160, 1.0); }
  $('tvOn').classList.toggle('on', m === 'tv');
}
// ---- ハイライト（台本どおりにカメラと時刻を切り替える。YouTube 用の 3 分ほど）------------------
interface Scene { t?: number; sp: number; secs: number; title: string; shot: () => Shot }
let script: Scene[] | null = null, sceneIdx = 0;
/** その人がコースの d に来る時刻 */
function whenAt(r: Runner, d: number) {
  let a = r.cross, b = finishClock(r);
  for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (runnerAt(race, r, m).d < d) a = m; else b = m; }
  return b;
}
function highlightScript(): Scene[] {
  const full = R.filter((r) => r.ev !== Ev.Ten && r.net > 0);
  const best = (f: (r: Runner) => boolean) => full.filter(f).reduce((a, r) => (finishClock(r) < finishClock(a) ? r : a));
  const win = best(() => true), winW = best((r) => !!r.sex);
  const km = (k: number) => course.L * k / 42.195;
  const fc = (name: string) => fixedCams.find((c) => c.name.startsWith(name))!;
  let peak = 0; for (let i = 0; i < finBins.length; i++) if (finBins[i] > finBins[peak]) peak = i;
  const lots = lotOf.filter((l, i): l is Lot => !!l && R[i].ev === Ev.Full);
  const lx = lots.reduce((a, l) => a + l.x, 0) / Math.max(1, lots.length), ly = lots.reduce((a, l) => a + l.y, 0) / Math.max(1, lots.length);
  const at = (x: number, y: number, h: number) => new THREE.Vector3(x, G.stand(x, y) + h, -y);
  // 富士山（地図の座標：東 x・北 y、m）
  const fx = (138.727 - EVENT.sun.lon) * 111320 * Math.cos(EVENT.sun.lat * Math.PI / 180), fy = (35.361 - EVENT.sun.lat) * 111320;
  const S: Scene[] = SHONAN ? [
    { t: GUN - 3600, sp: 30, secs: 8, title: '冬の朝　富士山と大磯', shot: () => ({ name: '', pos: () => posX(course, 30, -40, 70), look: () => new THREE.Vector3(fx, 2600, -fy) }) },
  ] : [
    { t: GUN - 3600, sp: 30, secs: 8, title: `朝の${EVENT.startName}`, shot: () => ({ name: '', pos: () => posX(course, -200, -150, 160), look: () => posX(course, 300, 0, 0) }) },
  ];
  const gunHM = `${Math.floor(GUN / 3600)}:${String(Math.floor(GUN / 60) % 60).padStart(2, '0')}`;
  if (lots.length) S.push({ t: GUN - 2100, sp: 20, secs: 8, title: 'スタート前　ブロックごとに会場で待機', shot: () => ({ name: '', pos: () => at(lx + 160, ly - 120, 110), look: () => at(lx, ly, 0) }) });
  S.push(
    { t: GUN - 600, sp: 15, secs: 7, title: 'スタート地点へ整列', shot: () => fc('スタート（俯瞰）') },
    { t: GUN - 9, sp: 1, secs: 15, title: `号砲　${gunHM} スタート`, shot: () => fc('スタート台') },
    { t: GUN + 45, sp: 4, secs: 9, title: 'スタートを切るランナーの波', shot: () => fc('スタート（俯瞰）') },
    { t: whenAt(win, map.turns[0] - 70), sp: 1, secs: 12, title: `先頭　${EVENT.turnShort[0]}の折り返し`, shot: () => fc(EVENT.turnShort[0]) },
    { sp: 1, secs: 9, title: '先頭を中継バイクで', shot: TV.bike },
    { t: GUN + 5400, sp: 6, secs: 8, title: '大きな集団', shot: TV.pack },
    { t: whenAt(win, km(30)), sp: 2, secs: 9, title: '先頭　30km', shot: TV.heli },
    { t: whenAt(winW, km(35)), sp: 1, secs: 9, title: '女子の先頭　35km', shot: TV.women },
    { t: finishClock(win) - 14, sp: 1, secs: 17, title: '優勝　フィニッシュ', shot: () => fc('フィニッシュ（正面）') },
    { t: GUN + peak * 300, sp: 6, secs: 10, title: 'フィニッシュの混雑', shot: () => fc('フィニッシュ（俯瞰）') },
    { sp: 2, secs: 8, title: '次々とゴールへ', shot: () => fc('フィニッシュ（正面）') },
    { t: LIMIT - 600, sp: 10, secs: 8, title: '制限時間まぎわ　収容バス', shot: () => ({ name: '', pos: () => posX(course, sweepDistAt(race.sweep, simT) + 30, 10, 6), look: () => posX(course, sweepDistAt(race.sweep, simT) - 10, 0, 1.5) }) },
  );
  return S;
}
function setSpeed(v: number) {
  speed = v; document.querySelectorAll<HTMLElement>('[data-speed]').forEach((x) => x.classList.toggle('on', +x.dataset.speed! === v));
  if (!playing) $('play').click();
}
function nextScene() {
  if (!script || sceneIdx >= script.length) { script = null; return director(); }
  const sc = script[sceneIdx++];
  if (sc.t !== undefined) { simT = sc.t; earT = -1; snapN = 3; }
  setSpeed(sc.sp);
  useShot(sc.shot(), sc.secs); shotName = sc.title;
}
// 書き出し・確かめ用（コンソールから見られる）
(window as any).__sim = () => ({ simT, speed, playing, camMode, shotName, sceneIdx, frame, cam: camera.position.toArray().map(Math.round), tgt: controls.target.toArray().map(Math.round), leadKm: counts.leader / SCALE / 1000, helis: helis.map((o) => o.h.g.visible ? o.h.g.position.toArray().map(Math.round) : null) });
function startHighlight() { setCamMode('tv'); script = highlightScript(); sceneIdx = 0; }

{
  const sel = $('camSel') as HTMLSelectElement;
  fixedCams.forEach((c, k) => { const o = document.createElement('option'); o.value = String(k); o.textContent = `${c.name}（${((c.d ?? 0) / SCALE / 1000).toFixed(1)}km）`; sel.appendChild(o); });
  sel.onchange = () => { if (sel.value !== '') setCamMode('fixed', fixedCams[+sel.value]); };
  $('tvOn').onclick = () => setCamMode(camMode === 'tv' ? 'free' : 'tv');
  $('hlOn').onclick = () => startHighlight();
  $('camFree').onclick = () => { sel.value = ''; setCamMode('free'); };
  $('cleanOn').onclick = () => document.body.classList.toggle('clean');
  addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('clean');
    if (e.key === 't' || e.key === 'T') $('tvOn').click();
    if (camMode !== 'free' && e.key >= '1' && e.key <= '9') { const c = fixedCams[+e.key - 1]; if (c) { sel.value = String(+e.key - 1); setCamMode('fixed', c); } }
    if (e.key === 'Escape' && camMode !== 'free') $('camFree').click();
  });
}
// 中継のテロップ（録画にも入るよう、canvas にも描く）
function tvCaption(): [string, string] {
  const after = simT - GUN;
  const l1 = `LIVE　${EVENT.title}　${shotName}`;
  const l2 = counts.run > 0 ? `先頭 ${(counts.leader / SCALE / 1000).toFixed(1)}km　号砲から ${fmtHMS(Math.max(0, after))}　走行中 ${counts.run.toLocaleString()} 人　完走 ${counts.fin.toLocaleString()} 人`
    : after < 0 ? `号砲まで ${fmtHMS(-after)}　スタート：${EVENT.startName}` : `号砲から ${fmtHMS(after)}　完走 ${counts.fin.toLocaleString()} 人`;
  return [l1, l2];
}

// ---- 音 ----------------------------------------------------------------------------
function soundTick(dt: number) {
  const cp = camera.position;
  ear.height = Math.max(0, cp.y - G.stand(cp.x, -cp.z));
  ear.moving = playing; ear.heli = heliLoud(cp);
  // 号砲（フル・10km）：時刻がまたいだら。早送りで大きく飛んだときは鳴らさない
  if (earT >= 0 && simT > earT && simT - earT < 90) for (const g0 of [GUN, race.start10]) if (earT < g0 && simT >= g0) {
    course.at(0, P); snd!.gun(Math.hypot(P[0] - cp.x, -P[1] - cp.z, cp.y));
  }
  earT = simT;
  snd!.update(ear, dt);
}
$('sndBtn').onclick = async () => {
  if (!snd) { snd = new Sound(); earT = simT; }
  else if (snd.running) { await snd.suspend(); $('sndBtn').textContent = '🔇 音を出す'; $('sndBtn').classList.remove('on'); return; }
  await snd.resume(); $('sndBtn').textContent = '🔊 音を止める'; $('sndBtn').classList.add('on');
};

// ---- 録画（YouTube 用）：canvas をそのまま WebM に。テロップも重ねる ---------------------------
let rec: MediaRecorder | null = null, recChunks: Blob[] = [];
const recCanvas = document.createElement('canvas'), recCtx = recCanvas.getContext('2d')!;
const WATERMARK = `非公式の再現シミュレーション（公式記録をもとに推定を含む）`;
function drawRecFrame() {
  if (!rec && !EXP) return;
  const w = canvas.width, h = canvas.height;
  if (recCanvas.width !== w || recCanvas.height !== h) { recCanvas.width = w; recCanvas.height = h; }
  recCtx.drawImage(canvas, 0, 0);
  if (EXP ? EXP.cap && camMode !== 'free' : camMode !== 'free' || document.body.classList.contains('clean')) {
    const [a, b] = tvCaption(), s = h / 1080;
    recCtx.fillStyle = 'rgba(10,30,60,0.78)'; recCtx.fillRect(60 * s, h - 170 * s, 1150 * s, 110 * s);
    recCtx.fillStyle = '#e8343a'; recCtx.fillRect(60 * s, h - 170 * s, 14 * s, 110 * s);
    recCtx.fillStyle = '#fff'; recCtx.font = `bold ${34 * s}px sans-serif`; recCtx.fillText(a, 92 * s, h - 125 * s);
    recCtx.font = `${28 * s}px sans-serif`; recCtx.fillText(b, 92 * s, h - 80 * s);
  }
  { // 右上に小さく「非公式・推定を含む」
    const s = h / 1080; recCtx.font = `${20 * s}px sans-serif`; recCtx.textAlign = 'right';
    recCtx.fillStyle = 'rgba(0,0,0,0.35)'; recCtx.fillText(WATERMARK, w - 28 * s + 1.5 * s, 44 * s + 1.5 * s);
    recCtx.fillStyle = 'rgba(255,255,255,0.85)'; recCtx.fillText(WATERMARK, w - 28 * s, 44 * s); recCtx.textAlign = 'left';
  }
}
$('recBtn').onclick = () => {
  if (rec) { rec.stop(); return; }
  recCanvas.width = canvas.width; recCanvas.height = canvas.height; recCtx.drawImage(canvas, 0, 0); // 先に大きさを決める（後で変えると録れないことがある）
  const stream = (recCanvas as any).captureStream(60) as MediaStream;
  if (snd?.running && snd.dest) for (const tr of snd.dest.stream.getAudioTracks()) stream.addTrack(tr); // 音も入れる
  const mt = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
  rec = new MediaRecorder(stream, { mimeType: mt, videoBitsPerSecond: 20_000_000 });
  recChunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) recChunks.push(e.data); };
  rec.onstop = async () => {
    const blob = new Blob(recChunks, { type: 'video/webm' });
    const filename = `${EVENT.id}_${fmtHMS(simT).replace(/:/g, '')}.webm`;
    rec = null; $('recBtn').textContent = '● 録画'; $('recBtn').classList.remove('on');
    // claude.ai の中では downloads の機能で保存（見る人が確かめる）。ふつうのページではリンクで
    const dl = (window as any).claude?.use ? await (window as any).claude.use('downloads').catch(() => null) : null;
    if (dl) { try { await dl.save({ filename, data: blob }); } catch (e: any) { if (e?.code !== 'declined') alert('保存できませんでした：' + (e?.message ?? e)); } return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  };
  rec.start(1000);
  $('recBtn').textContent = '■ 録画を止めて保存'; $('recBtn').classList.add('on');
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
  for (const [d, name] of map.turns.map((d, i) => [d, EVENT.turnShort[i] ?? '']) as [number, string][]) { sctx.fillStyle = '#ccd'; sctx.fillText(name, d / course.L * W - 12, 18); }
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
/** 縦長の画面（スマホ）では、横の見える幅が横長と同じくらいになるよう縦の画角を広げる */
let baseFov = 40;
function fitFov() { const a = camera.aspect; camera.fov = a >= 1 ? baseFov : Math.min(78, 2 * Math.atan(Math.tan(baseFov * Math.PI / 360) * 0.8 / a) * 180 / Math.PI); }
function resize() {
  if (EXP) renderer.setPixelRatio(1);
  const w = EXP ? EXP.w : canvas.clientWidth, h = EXP ? EXP.h : canvas.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; fitFov(); camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
/** URL の # で場所と時刻を指定できる（例 #km=10.8&t=11:20&dist=60&az=0.5） */
function fromHash() {
  const q = new URLSearchParams(location.hash.slice(1));
  const km = q.get('km'), tt = q.get('t');
  if (tt) { const m = tt.match(/(\d+):(\d+)(?::(\d+(?:\.\d+)?))?/); if (m) simT = +m[1] * 3600 + +m[2] * 60 + +(m[3] ?? 0); }
  if (q.get('tv')) setCamMode('tv');
  // #cam=km,横,高さ,見るkm,見る横,見る高さ ：コースの上の決まった所から決まった所を見る（リンクで場面を共有できる）
  const cm = q.get('cam')?.split(',').map(Number);
  if (cm && cm.length >= 5) setCamMode('fixed', { name: '指定のカメラ', pos: () => posX(course, cm[0] * 1000 * SCALE, cm[1], cm[2]), look: () => posX(course, cm[3] * 1000 * SCALE, cm[4], cm[5] ?? 1.5) });
  // #xy=x,y,高さ,見るx,見るy,見る高さ ：地図の座標（m）で決めたカメラ（スタートの待機場所などコースの外を見る）
  const xy = q.get('xy')?.split(',').map(Number);
  if (xy && xy.length >= 5 && xy.every(Number.isFinite)) {
    const at = (x: number, y: number, h: number) => new THREE.Vector3(x, G.stand(x, y) + h, -y);
    setCamMode('fixed', { name: '指定のカメラ', pos: () => at(xy[0], xy[1], xy[2]), look: () => at(xy[3], xy[4], xy[5] ?? 1.5) });
  }
  const tvShot = q.get('shot') as keyof typeof TV | null; // #shot=bike など：中継のカメラに固定
  if (tvShot && TV[tvShot]) setCamMode('fixed', TV[tvShot]());
  if (q.get('hl') !== null) { startHighlight(); sceneIdx = +(q.get('hl') || 0); } // #hl=0 でハイライトを最初から（数字はその場面から）
  if (q.get('pause')) { playing = false; $('play').textContent = '▶'; }
  if (!km) return false;
  follow = null;
  flyTo(posOn(course, +km * 1000 * SCALE, +(q.get('side') ?? 6)), +(q.get('dist') ?? 80), +(q.get('polar') ?? 1.05), q.get('az') ? +q.get('az')! : undefined);
  return true;
}
if (!fromHash()) views.start();
addEventListener('hashchange', fromHash);
let last = performance.now();
let frame = 0;
function tick(now: number) {
  const dt = EXP ? 1 / EXP.fps : Math.min(0.1, (now - last) / 1000); last = now; wall = now / 1000; dtWall = dt;
  if (playing) {
    // 号砲の前後（12 秒前〜15 秒後）は、早送りでも実際の速さで見せる
    const S0 = GUN - 12, S1 = GUN + 15;
    let nt = simT + dt * speed;
    if (speed > 1 && simT < S1 && nt > S0) nt = simT < S0 ? S0 : simT + dt;
    simT = Math.min(T1, nt);
  }
  if (simT >= T1) { playing = false; $('play').textContent = '▶'; }
  slider.value = String(simT);
  if (follow) {
    const p = follow(); const dlt = p.clone().sub(controls.target);
    controls.target.add(dlt); camera.position.add(dlt);
  }
  if (!fp && camMode === 'free') controls.update();
  const camDist = camera.position.distanceTo(controls.target);
  // 影は注視点のまわりだけ
  const tg = controls.target;
  const sd = sunDir(simT, EVENT.sun.lat, EVENT.sun.lon, EVENT.sun.doy, sunV);
  const alt = Math.max(0.06, sd.alt);
  sunV.y = Math.max(sunV.y, 0.06); sunV.normalize();
  sun.position.set(tg.x + sunV.x * 900, tg.y + sunV.y * 900, tg.z + sunV.z * 900); sun.target.position.copy(tg);
  sun.intensity = 2.3 * Math.min(1, 0.45 + Math.sin(alt) * 1.4);
  sun.color.setRGB(1, 0.86 + 0.12 * Math.min(1, alt / 0.5), 0.72 + 0.22 * Math.min(1, alt / 0.5));
  sky.update(sunV, sd.alt);
  const ext = Math.min(900, Math.max(120, camDist * 0.9));
  const sc = sun.shadow.camera; sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 10; sc.far = 2000; sc.updateProjectionMatrix();
  sun.castShadow = Q.shadow && camDist < 2500;

  for (const gt of gates) gt.update(simT);
  placeHelis(dt, camDist);
  if (!fp && camMode !== 'free') tvCamera(dt);
  for (const o of helis) if (camMode === 'tv' && shot?.heli === o) o.h.g.visible = false; // 自分の乗っているヘリは映さない
  ear.run = ear.walk = ear.cheer = ear.clap = 0;
  placeRunners(simT, camMode !== 'free' ? camera.position.distanceTo(controls.target) : camDist, controls.target);
  if (fp) fpCamera(dt);
  placePeople(simT, camDist, tg);
  updateCones(simT); traffic(simT);
  placeMinis(simT, camMode !== 'free' ? camera.position.distanceTo(controls.target) : camDist, controls.target);
  startFx(simT, Math.min(3.2, Math.max(1, camDist / 260)));
  if (snd) soundTick(dt);
  for (const s of nearSigns) s.visible = camDist < 1600;
  for (const s of farSigns) s.visible = camDist > 350 || camMode === 'free' && camDist > 200;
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
  for (const s of signs) {
    s.scale.setScalar(Math.min(6, Math.max(0.3, camDist / 300)));
    s.visible = camMode === 'free' || s.position.distanceToSquared(camera.position) > 70 ** 2; // 中継の画面では、目の前の目印の札は出さない
  }
  lead.scale.setScalar(Math.min(4, Math.max(1, camDist / 300))); bus.scale.copy(lead.scale); bus10.scale.copy(lead.scale);
  placeLabels(camDist);
  if (frame % 6 === 0) { updateHud(); if (fp) fpHud(); }
  if (frame % 10 === 0) drawCharts(simT);
  renderer.render(scene, camera);
  drawRecFrame();
  if (camMode !== 'free' && frame % 10 === 0) { const [a, b] = tvCaption(); $('tvbar').innerHTML = `<b><span class="live">LIVE</span>${a.replace('LIVE　', '')}</b><br>${b}`; }
  frame++;
  if (!EXP) requestAnimationFrame(tick);
}

function updateHud() {
  $('clock').textContent = fmtHMS(simT);
  { // 号砲の前の 10 秒のカウントダウン（司会と会場の声に合わせて、という想定）と「スタート！」
    const cd = $('countdown'), e = simT - GUN, on = e >= -10 && e < 2.5 && speed <= 30;
    cd.style.display = on ? 'block' : 'none';
    if (on) cd.textContent = e < 0 ? String(Math.ceil(-e)) : 'スタート！';
  }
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
// ---- 画質・スマホのメニュー・注意書き --------------------------------------------------
{
  const qs = $('quality') as HTMLSelectElement;
  qs.value = qSel;
  qs.onchange = () => {
    qSel = qs.value as QName | 'auto'; localStorage.setItem('shonan-quality', qSel);
    Q = QUALITY[qSel === 'auto' ? autoQ() : qSel]; renderer.setPixelRatio(Math.min(Q.pr, devicePixelRatio)); resize();
  };
  $('menuBtn').onclick = () => document.body.classList.toggle('menu');
  if (!EXP && !localStorage.getItem('shonan-notice')) $('notice').classList.add('show');
  $('noticeOk').onclick = () => { $('notice').classList.remove('show'); localStorage.setItem('shonan-notice', '1'); };
}
$('about').onclick = () => $('aboutPanel').classList.toggle('show');
$('aboutText').innerHTML = !SHONAN ? `
<p><b>使ったデータ・推定した所</b></p>
<ul>${(EVENT.notes ?? []).map((n) => `<li>${n}</li>`).join('')}
<li>建物 ${map.buildings.length.toLocaleString()} 棟の形は国土地理院の地図から。${EVENT.urban ? '' : '高さ・'}屋根・窓は推定。沿道の応援の人数・場所、誘導員・警備員・救護の一人ひとりの位置、車の量は推定。</li>
<li>走る・ジョグ・歩くの動きは、カーネギーメロン大学のモーションキャプチャ（CMU Graphics Lab Motion Capture Database、BVH 版）の実測から。服装・身長は一人ひとり違う（推定）。ロゴは描いていない。</li>
<li>「自分の記録で追体験」は、入力したタイムにいちばん近い人を自分とみなす。入力はこのブラウザの中だけに保存。</li>
</ul>
<p>出典：${EVENT.sources}${HELI_OPT.credit ? `、中継のヘリのモデル：${HELI_OPT.credit}` : ''}</p>` : `
<p><b>使ったデータ（実際の記録）</b></p>
<ul>
<li>フルマラソン完走者 <b>${race.stats.finish.toLocaleString()}</b> 人全員のネットタイム・性別・年代（大会公式「年代別順位」）。氏名とゼッケンは使っていません。</li>
<li>出走 ${NF.toLocaleString()} 人・完走率 93.1%、号砲 9:00、制限 6 時間 30 分、スタート閉鎖 9:30、関門 9 か所の距離と閉鎖時刻（大会公式）。</li>
<li>コースと街：国土地理院 地理院タイル（道路中心線・ベクトルタイル）を加工。折り返しは江の島入口交差点（片瀬橋の先）と西湘二宮IC。地図の道路の中心線で測ると、公式の距離（ランナーの最短の線で測る）より約 2% 長いので、画面の距離・関門・給水の位置は、復路の第8関門（37.1km）が実際の大磯西IC に来る比率で換算している。タイムは公式のまま。建物 ${map.buildings.length.toLocaleString()} 棟（藤沢市内の高さは PLATEAU 3D 都市モデルの計測高さ。ほかの市町は PLATEAU の建物データがまだ無いので、建物の種類と広さから見積もり）、標高（5m・10m メッシュ）。</li>
</ul>
<p><b>推定でおぎなった所</b></p>
<ul>
<li>スタートラインを越えた時刻：ゼッケン（申告タイム順）から並び順を推定し、最後尾まで約 20 分で越えるとした。</li>
<li>途中の通過タイム：10km ごとの計測はあるが一覧は非公開。後半の失速（速い人ほど小さい）・スタート直後の渋滞・折り返しの減速を入れた配分で、ネットタイムに合わせた。全完走者が全関門と 15:30 に間に合うことを確かめてある（${race.stats.rescued} 人は配分を調整）。</li>
<li>途中棄権 ${race.stats.dnf.toLocaleString()} 人：タイムも場所も非公開。関門で止められた人（推定 ${Object.entries(race.stats.dnfByGate).filter(([k]) => k.startsWith('第')).reduce((a, [, v]) => a + v, 0)} 人）と体調不良などでやめた人に分けた。</li>
<li>ファンラン 10km（9:50 スタート・虹ケ浜折り返し）${race.stats.ten.toLocaleString()} 人のタイムは、完走数・優勝タイム・制限時間から作った分布。</li>
<li>給水・給食・トイレ・歩き：給食 6 か所と品目・救護所・トイレの場所は公式。給水ポイントは公式の給水・給食マニュアルどおり約 200m おきに 171 か所（長机 4 台・水のボトルとスポーツドリンクなどのジャグ・かご台車）。番号と km・置いてある飲み物は資料のある区間（大磯西IC・柳島・浜須賀・辻堂）は資料から、ほかの区間は番号の並びから推定。2t の給水タンク車 4 台（33・35・37・39.6km）も資料から。</li>
<li>コースの安全管理：公式の給水マニュアルの区間地図の密度から、道ばたの誘導員（約 160m おき）、交差点の警備員（紺の制服・黄色のベスト）と誘導員、救護スタッフ（赤い上着・2 人ずつ約 380m おき）、AED（約 1km おき）を置いた。一人ひとりの位置は推定。</li>
<li>交通規制の解除：コース誘導マニュアル（往路から順に解除、センターコーンは復路の最後尾のあと）に合わせ、その場所を最後に通る収容車（同じ道を行きと帰りで通る所は遅い方）の 10 分後にコーンを片づけ、その 15 分後から車が戻るとした。車の量は推定。</li>
<li>2km の部（中学生 10:50・小学生高学年 10:55・ファミリーラン親子 11:00）と、江の島のラン＆ウォーク 1.4km（9:00）：種目・時刻・人数・コースは大会要項から。2km の折り返しの位置はコースの長さから、走る速さは推定（記録は非公開）。誰がどこで何秒止まるかは推定（2:40 より速い人は止まらない、遅い人ほど給食と歩きが多い、1 割強がトイレに並ぶ）。止まった分は走る所を速くして、ネットタイムは記録どおり。</li>
<li>沿道の地面：コースから約 200m までは国土地理院のシームレス空中写真（約 1m/画素）を地形に貼った。松林は地図の植生記号（針葉樹林など）と空中写真の緑の所から置いた。街灯・ガードレール・中央分離帯・フェンス・コーン・信号・横断歩道・案内標識は当日の写真の並びから推定して道路に沿って置いた。</li>
<li>沿道の応援の人数・場所、建物の高さ・屋根・窓（地図には形だけ）は推定。地面の高さと橋は国土地理院の標高と道路から。西湘バイパス区間には応援を置いていない。</li>
</ul>
<p><b>人の動き・服装・会場</b></p>
<ul>
<li>走る・ジョグ・歩くの動きは、カーネギーメロン大学のモーションキャプチャ（CMU Graphics Lab Motion Capture Database、BVH 版）の実測から。速さに合わせて混ぜ、歩幅とピッチを合わせて足が滑らないようにした。立つ・座る・飲む・応援などは手づけ。</li>
<li>足は地面と道の高さ（橋・坂を含む）に合わせて立たせている。</li>
<li>距離の看板：当日の写真（20km・35km）から、白い板に緑の帯・大きな距離・「次のトイレまで ◯m」の形で 1km ごとに。中間点と「あと1km」の看板は形を推定。</li>
<li>服装：当日の写真（ランナーのブログ）から、参加賞のベージュの T シャツ（約 4 割）・黒タイツ・アームカバー・キャップ・手袋・ランニングベスト・サンタなどの仮装の割合を推定。一人ひとり色・長さ・小物・身長が違う。</li>
<li>フィニッシュの場所：大会の「フィニッシュ管理」資料（2025）から、大磯プリンスホテル第1駐車場の中。東向きのバイパスから北の出口へ上がり、橋の手前で西へ回って折り返し、駐車場の東の端を南へ下りて、西向きにゴール（参加者が会場マップに描いた道筋と、当日のゴール写真の向き）。ゴールの先の計測マット・メダル渡し・計測タグ回収・救護テント・中継クレーンの並びは資料の図のとおり。道の細かい位置は航空写真に合わせた。</li>
<li>フィニッシュのゲート：当日の写真から（黄色の水玉の板・FINISH・Take Action, Be Better・FULL と 10K の時計）。スタートのゲートは写真が見つからず、同じつくりと推定。</li>
<li>新江ノ島水族館・片瀬江ノ島駅（竜宮城の形）・江の島シーキャンドルは、写真の記憶と地図からの簡略な形。沿道の店の名前と場所は OpenStreetMap（© OpenStreetMap contributors）から、名前のわからない店は種類だけの看板（推定）。ロゴは描いていない。</li>
<li>「自分の記録で追体験」は、入力したタイムにいちばん近い人を自分とみなし、グロスや 5km ごとの通過があればそれに合わせる。入力はこのブラウザの中だけに保存。</li>
</ul>
<p>出典：${EVENT.sources}${HELI_OPT.credit ? `、中継のヘリのモデル：${HELI_OPT.credit}` : ''}</p>`;

if (!EXP) requestAnimationFrame(tick);
else {
  // ---- 書き出し：コマを 1 つずつ進めて、絵（と音）を外のスクリプト（tools/export_video.cjs）へ渡す ----
  // 例 #export=1&hl=0&w=3840&h=2160&fps=60 。時計は 1/fps 秒ずつ進むので、遅い機械でもカクつかない
  document.body.classList.add('clean', 'export');
  let fno = 0; last = 0;
  (window as any).__exp = {
    /** ハイライトの長さ（秒）。台本が無ければ 0 */
    length: () => (script ? script.slice(sceneIdx).reduce((a, sc) => a + sc.secs, 0) : 0),
    step: (n = 1) => { for (let k = 0; k < n; k++) { fno++; tick(fno * 1000 / EXP.fps); } return script !== null || sceneIdx === 0; },
    frame: (type = 'image/jpeg', q = 0.95) => recCanvas.toDataURL(type, q),
    audioInit: (secs: number) => {
      const oc = new OfflineAudioContext(2, Math.ceil(48000 * secs), 48000);
      snd = new Sound(oc); snd.clock = () => fno / EXP.fps; earT = simT;
      (window as any).__exp.oc = oc;
    },
    audio: async () => {
      const buf = await ((window as any).__exp.oc as OfflineAudioContext).startRendering();
      const bytes = new Uint8Array(toWav(buf)); let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(bin);
    },
  };
}

