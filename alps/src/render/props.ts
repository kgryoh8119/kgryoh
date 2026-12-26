// 地面の上の物：木・ハイマツ・岩・山小屋・テント場のテント・登山道（足もとの帯）・鎖場・落石・ルートの目印
import * as THREE from 'three';
import { dayOfYear, fallAt, leafAt, type SeasonDef } from '../sim/season.ts';
import { leafCrowd } from '../sim/folk.ts';
import { boardName } from './fujihuts.ts';
import { openAt, openKey, ownerOf, tentCrowd } from '../sim/hutopen.ts';
import { nightMul } from '../sim/crowd.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, smoothstep } from '../sim/noise.ts';
import { okuNoPlant } from '../sim/okumiya.ts';
import { kamiNoPlant } from '../sim/kamiterm.ts';
import { spanNoPlant, spanWater } from '../sim/spans.ts';
import { wetNoPlant } from '../sim/falls.ts';
import { fallMaterial } from './falls.ts';
import { litterField } from '../sim/frost.ts';
import { S, slopeAt, trailDistAt, V, heightAt, heightBase, insideHut, type Terrain, type HutBox } from '../sim/terrain.ts';
import { jonenBoulders, jonenNear } from '../sim/granite.ts';
import { siteRough } from '../sim/hutplace.ts';
import type { GameState } from '../sim/state.ts';
import { LAYER_FAR, LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

import { graniteMaterial } from './graniteblock.ts';
import { roundRock } from './joints.ts';
import { floorKind, hash2, treeAt, treeOutside, TREE_SP, youngAt, YOUNG_SP, type TreeKind } from '../sim/trees.ts';
import { closeGround, needleSkin } from './alpine.ts';
import { bandAt, bandsNear, lowWood, tallBand } from '../sim/coverbands.ts';
import { thicketAt, THICKET_SP } from '../sim/thicket.ts';
import { inScrub, scrubAt, SCRUB_SP } from '../sim/scrub.ts';
import { landAt, landBox } from '../sim/land.ts';
import { onYard } from '../sim/yards.ts';
import { makeNoise2 } from '../sim/noise.ts';
import { beechGeo, birchCrownGeo, birchTrunkGeo, blob, colored, firGeo, hemlockGeo, larchGeo, limbsGeo, shadeByHeight, sugiGeo, trunkGeo, willowGeo } from './treegeo.ts';
import { tentShare, tentSpots, tentTurn } from '../sim/tents.ts';
import { buildTrailDetail, DETAIL_R, type DecoList, type TrailDetail } from './trail.ts';
import { boardTexture, hutGeometry } from './huts.ts';
import { addRoads } from './roadribbon.ts';
import { onBare } from '../sim/landmarks.ts';
import { onVillage } from '../sim/village.ts';
import { gareAt, stonyAt } from '../sim/bare.ts';
import { sugoStone, sugoTuft } from '../sim/sugoroku.ts';
import { onSummitThing } from '../sim/summits.ts';
import { berryAmt } from '../sim/bloom.ts';
import { berryGeo, FLOWER_CAP, flowerGeos, thicketGeo } from './flora.ts';

function withGlow(g: THREE.BufferGeometry, v: number) {
  const n = g.attributes.position.count;
  g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n).fill(v), 1));
  return g;
}

// ---------------------------------------------------------------- 形

/** ハイマツ：低く横に広がる丸いかたまりが 3 つ */
function shrubGeo() {
  const a = blob(0.42, 1.25, 0.62, 1.05, 0, 0.12, 0, 4);
  const b = blob(0.3, 1.1, 0.6, 1.2, 0.42, 0.06, 0.18, 5);
  const c = blob(0.28, 1.2, 0.55, 1, -0.36, 0.05, -0.2, 6);
  return shadeByHeight(mergeGeometries([a, b, c]), -0.1, 0.38, 0.6, 1.15);
}

function rockGeo() {
  const g = new THREE.DodecahedronGeometry(0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.8 + 0.4 * hash2(Math.round(p.getX(i) * 100), Math.round(p.getZ(i) * 100), Math.round(p.getY(i) * 100));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.75, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return colored(g, srgb(255, 255, 255));
}

/** ドーム型のテント（フライシート）と、入口の前室 */
function tentGeo() {
  const g = new THREE.SphereGeometry(1, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.05, 0.9, 0.75);
  const v = new THREE.ConeGeometry(0.55, 0.75, 6, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 1.1, 1).translate(0, 0.28, 0.72);
  // 張り綱をとめる裾（少し暗い）
  const a = colored(g, srgb(255, 255, 255)), b = colored(v, srgb(225, 225, 225));
  const p = a.attributes.position, c = a.attributes.color;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.12) c.setXYZ(i, 0.7, 0.7, 0.7);
  return mergeGeometries([a, b]);
}

/** ササ：枝先に広い葉が 3 枚ずつ、斜め上や横を向く（高さ 1） */
function sasaGeo() {
  const pos: number[] = [], col: number[] = [];
  for (let k = 0; k < 11; k++) {
    const a0 = k * 2.39996;
    const r0 = 0.3 * Math.sqrt(hash2(k, 1, 90));
    const bx = Math.cos(a0) * r0, bz = Math.sin(a0) * r0;
    const top = 0.45 + 0.55 * hash2(k, 2, 90);
    for (let l = 0; l < 3; l++) {
      const a = a0 + (l - 1) * 1.3 + hash2(k, l, 91);
      const dx = Math.cos(a), dz = Math.sin(a);
      const len = 0.24 + 0.1 * hash2(k, l, 92), wid = 0.055;
      const droop = -0.08 - 0.12 * hash2(k, l, 93);
      const y0 = top - l * 0.07;
      const sx = bx + dx * 0.02, sz = bz + dz * 0.02;
      const tx = sx + dx * len, tz = sz + dz * len, ty = y0 + droop;
      const mx = sx + dx * len * 0.45, mz = sz + dz * len * 0.45, my = y0 + 0.02;
      const px = -dz * wid, pz = dx * wid;
      // ひし形の葉（2 枚の三角形）
      const v = [sx, y0, sz, mx + px, my, mz + pz, tx, ty, tz, sx, y0, sz, tx, ty, tz, mx - px, my, mz - pz];
      pos.push(...v);
      for (let i = 0; i < 6; i++) { const k2 = i === 2 || i === 4 ? 1.15 : i === 0 || i === 3 ? 0.7 : 0.95; col.push(k2, k2, k2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  // 葉は上から光が当たるように
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) { const y = Math.abs(n.getY(i)); n.setXYZ(i, n.getX(i) * 0.4, Math.max(0.6, y), n.getZ(i) * 0.4); }
  return g;
}

/** 草の株：細い葉が 9 本（高さ 1） */
function grassGeo() {
  const pos: number[] = [], col: number[] = [];
  for (let k = 0; k < 9; k++) {
    const a = k * 2.39996, lean = 0.15 + 0.3 * hash2(k, 3, 94);
    const dx = Math.cos(a), dz = Math.sin(a);
    const h = 0.65 + 0.35 * hash2(k, 4, 94), w = 0.035;
    pos.push(-dz * w, 0, dx * w, dz * w, 0, -dx * w, dx * lean, h, dz * lean);
    col.push(0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 1.15, 1.15, 1.15);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const nn: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) nn.push(0, 1, 0);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
  return g;
}

/** シダ（林床）：根もとから 7 枚の葉が弓なりに広がる（高さ 1） */
function fernGeo() {
  const pos: number[] = [], col: number[] = [];
  for (let k = 0; k < 7; k++) {
    const a = k * 2.39996 + 0.3, dx = Math.cos(a), dz = Math.sin(a);
    const len = 0.75 + 0.3 * hash2(k, 1, 95), w = 0.12;
    const px = -dz * w, pz = dx * w;
    // 根もと → 中ほど（高い・幅広）→ 先（垂れる）
    const mx = dx * len * 0.5, mz = dz * len * 0.5, my = 0.7 + 0.25 * hash2(k, 2, 95);
    const tx = dx * len, tz = dz * len, ty = 0.35;
    pos.push(0, 0, 0, mx + px, my, mz + pz, mx - px, my, mz - pz, mx + px, my, mz + pz, tx, ty, tz, mx - px, my, mz - pz);
    col.push(0.55, 0.55, 0.55, 1, 1, 1, 0.9, 0.9, 0.9, 1, 1, 1, 1.15, 1.15, 1.15, 0.9, 0.9, 0.9);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const nn: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) nn.push(0, 1, 0);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
  return g;
}

// ---------------------------------------------------------------- 散らす物（木など）

type TreeShape = 'fir' | 'hemlock' | 'larch' | 'larchBare' | 'beech' | 'beechBare' | 'willow' | 'willowBare' | 'birchT' | 'birchC' | 'limbs' | 'sugi';

interface Scatter {
  near: THREE.InstancedMesh;
  far: THREE.InstancedMesh;
  cap: number;
}

function makeScatter(geo: THREE.BufferGeometry, cap: number, key: string, shadow = false, fade = false, crown?: number, fadeR?: number): Scatter {
  const mk = (layer: number) => {
    const mat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: `sc-${key}-${layer}`, fade: fade && layer === LAYER_NEAR, fadeCrown: layer === LAYER_NEAR ? crown : undefined, fadeR, sway: crown && layer === LAYER_NEAR ? 'tree' : undefined, fresh: crown ? 'tree' : 0.85, scour: key === 'shrub', wet: /rock|stone|shelter/.test(key) ? 0.7 : 0.86 });
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.count = 0;
    m.frustumCulled = false;
    m.layers.set(layer);
    m.castShadow = shadow && layer === LAYER_NEAR;
    return m;
  };
  return { near: mk(LAYER_NEAR), far: mk(LAYER_FAR), cap };
}

export interface Props {
  group: THREE.Group;
  /** 道のまわりの石・斜面の岩・身を隠せる大岩 */
  stones: THREE.InstancedMesh[];
  /** 登山道の細かい形（岩場では岩の面） */
  trailMesh: THREE.Mesh;
  setTerrain(t: Terrain): void;
  /** 足もとの四角が変わったとき・大きく動いたとき */
  rebuild(t: Terrain, px: number, pz: number, inNear: (x: number, z: number, m?: number) => boolean, surf?: (x: number, z: number) => number, outY?: (x: number, z: number) => number): void;
  update(s: GameState, dt: number, inNear: (x: number, z: number, m?: number) => boolean, surf: (x: number, z: number) => number): void;
  /** 小屋の窓の明かり（夜） */
  setNight(k: number): void;
  /** 木などの量（0.5〜1）。スマホでは少なめ */
  setDensity(k: number): void;
  /** 登山道の上なら、描いている道の面の高さ（段を含む）。道の外なら null */
  groundY(x: number, z: number): number | null;
  /** 足もとの設備（ハシゴ・階段・木道・橋・鎖場） */
  featAt(x: number, z: number): string | null;
  /** 中にいる小屋の建物を隠す（窓の外を、自分の小屋の壁がふさがないように） */
  hideHut(placeId: string | null): void;
  huts(): { mesh: THREE.Mesh; hb: HutBox }[];
  lastCenter: THREE.Vector2;
}

/** 道の面に、落ち葉と霜柱の量を付ける。k は落ち葉の量（人の歩く所は少ない） */
function addLitter(g: THREE.BufferGeometry, t: Terrain, k: number) {
  const p = g.attributes.position, n = p.count, a = new Float32Array(n * 4), f = litterField(t), c = g.attributes.color;
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), z = p.getZ(i), q = clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1), bare = 1 - smoothstep(0.02, 0.2, t.snow[q]);
    if (f) { const [b, l] = f(x, z); a[i * 4] = b * k * bare; a[i * 4 + 1] = l * k * bare; }
    // 土の色（赤みのある明るい茶）の所だけ
    a[i * 4 + 3] = t.ground[q] === S.FOREST ? 1 : 0;
    a[i * 4 + 2] = bare * smoothstep(1.25, 1.6, c.getX(i) / Math.max(0.01, c.getZ(i)));
  }
  g.setAttribute('aLit', new THREE.BufferAttribute(a, 4));
}

export function createProps(): Props {
  const group = new THREE.Group();
  // 木：種類ごとに、近く（細かい形）と遠く（軽い形）の 2 つ
  const TREE_GEO: Record<TreeShape, (lo: boolean) => THREE.BufferGeometry> = {
    fir: firGeo, hemlock: hemlockGeo, larch: (lo) => larchGeo(lo), larchBare: (lo) => larchGeo(lo, true),
    beech: (lo) => beechGeo(lo), beechBare: (lo) => beechGeo(lo, true), willow: (lo) => willowGeo(lo), willowBare: (lo) => willowGeo(lo, true),
    birchT: birchTrunkGeo, birchC: birchCrownGeo, limbs: () => limbsGeo(), sugi: sugiGeo,
  };
  const LO_CAP: Record<TreeShape, number> = { fir: 9000, hemlock: 6000, larch: 3000, larchBare: 3000, beech: 6000, beechBare: 6000, willow: 1500, willowBare: 1500, birchT: 5000, birchC: 5000, limbs: 1, sugi: 9000 };
  // 枝の広がり（木の高さに対する割合。sim/trees.ts の CANOPY）：カメラと人のあいだの木を、まるごと消すのに使う
  const CROWN: Record<TreeShape, number> = { fir: 0.17, hemlock: 0.21, larch: 0.17, larchBare: 0.17, beech: 0.36, beechBare: 0.36, willow: 0.19, willowBare: 0.19, birchT: 0.2, birchC: 0.2, limbs: 0.36, sugi: 0.14 };
  const treeHi = {} as Record<TreeShape, Scatter>, treeLo = {} as Record<TreeShape, Scatter>;
  for (const k of Object.keys(TREE_GEO) as TreeShape[]) {
    treeHi[k] = makeScatter(TREE_GEO[k](false), 2500, `t-${k}-hi`, false, true, CROWN[k]);
    treeLo[k] = makeScatter(TREE_GEO[k](true), LO_CAP[k], `t-${k}-lo`, false, true, CROWN[k]);
    group.add(treeHi[k].near, treeLo[k].near, treeLo[k].far);
  }
  // 近くの針葉樹の幹と切り株
  const trunk = makeScatter(trunkGeo(), 5000, 'trunk', false, true, 0.25);
  group.add(trunk.near);
  const treeScatters = [...Object.values(treeHi), ...Object.values(treeLo), trunk];
  const shrub = makeScatter(shrubGeo(), 12000, 'shrub');
  needleSkin(shrub.near.material as THREE.Material);
  // 岩が積み重なる尾根では、近くも遠くも 5000 個を超える（足りないと、当たるのに見えない岩ができる）
  const BED_STONE = [srgb(178, 176, 170), srgb(150, 156, 160), srgb(196, 190, 180), srgb(166, 156, 146)];
  const rocks = makeScatter(rockGeo(), 9000, 'rock');
  const tents = makeScatter(tentGeo(), 600, 'tent');
  // カールの低い落葉樹（ナナカマド・ミヤマハンノキなど）。秋に赤・橙・黄へ色づき、葉を落とす
  const bush = makeScatter(shrubGeo(), 6000, 'bush');
  for (const sc of [shrub, bush, rocks, tents]) group.add(sc.near, sc.far);
  // ナナカマドの赤い実（9 月中旬〜11 月）：株の上のほうに、房で下がる
  const berry = makeScatter(berryGeo(), 400, 'berry');
  // 近く（50 m まで）は、葉と枝の見える形
  const thicket = makeScatter(thicketGeo(), 900, 'thicket', true), twigs = makeScatter(thicketGeo(true), 900, 'twigs');
  for (const sc of [berry, thicket, twigs]) { group.add(sc.near); (sc.near.material as THREE.Material).side = THREE.DoubleSide; }
  const shelterMesh = makeScatter(rockGeo(), 800, 'shelter', true);
  group.add(shelterMesh.near);
  // 足もとの登山道（段・丸太・石・根・道ばたの草）
  const DETAIL = { vertexColors: true, flatShading: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  const detailMat = patchMaterial(new THREE.MeshLambertMaterial(DETAIL), { key: 'trail-d', fresh: 0.7, wet: 0.66, litter: true });
  const detailMesh: THREE.Mesh = new THREE.Mesh(new THREE.BufferGeometry(), detailMat);
  detailMesh.layers.set(LAYER_NEAR);
  detailMesh.receiveShadow = true;
  detailMesh.frustumCulled = false;
  group.add(detailMesh);
  let detail: TrailDetail | null = null;
  const logGeo = colored(new THREE.CylinderGeometry(1, 1, 1, 8, 1).rotateZ(Math.PI / 2), srgb(255, 255, 255));
  const decoLog = makeScatter(logGeo, 3000, 'log', true);
  const decoStake = makeScatter(colored(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).translate(0, 0.5, 0), srgb(255, 255, 255)), 6000, 'stake');
  const decoStone = makeScatter(rockGeo(), 7000, 'stone', true);
  const decoRoot = makeScatter(logGeo, 2000, 'root');
  const decoSasa = makeScatter(sasaGeo(), 9000, 'sasa', false, true);
  const decoGrass = makeScatter(grassGeo(), 9000, 'grass', false, true);
  const decoFlowers = flowerGeos().map((g, i) => makeScatter(g, FLOWER_CAP[i], `flower${i}`));
  const plain = [decoStone, rocks, shelterMesh].map((q) => ({ geo: q.near.geometry, mat: q.near.material }));
  let granite: { geo: THREE.BufferGeometry; mat: THREE.Material; way: THREE.Material } | null = null;
  const decos = [decoLog, decoStake, decoStone, decoRoot, decoSasa, decoGrass, ...decoFlowers];
  for (const d of decos) group.add(d.near);
  for (const d of [decoSasa, decoGrass, ...decoFlowers]) (d.near.material as THREE.Material).side = THREE.DoubleSide;
  // 森の地面（足もとのまわりだけ）：ササの群れ・シダや下草・倒木・苔むした石
  const floorSasa = makeScatter(sasaGeo(), 6000, 'f-sasa', false, true, undefined, 0.45);
  const floorFern = makeScatter(fernGeo(), 6000, 'f-fern', false, true, undefined, 0.45);
  const floorLog = makeScatter(logGeo, 500, 'f-log', true);
  const floorStone = makeScatter(rockGeo(), 1200, 'f-stone');
  const floors = [floorSasa, floorFern, floorLog, floorStone];
  for (const d of floors) group.add(d.near);
  for (const d of [floorSasa, floorFern]) (d.near.material as THREE.Material).side = THREE.DoubleSide;
  const patchN = makeNoise2(4127);

  const glow = { value: 0 };
  const hutMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, shadowSide: THREE.DoubleSide }), { key: 'hut', glow });
  let hutMeshes: { mesh: THREE.Mesh; hb: HutBox; reach: number }[] = [];

  // 登山道の帯・鎖・ルートの目印
  const trailMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), { key: 'trail', fresh: 0.6, wet: 0.62, puddle: true, litter: true });
  const trailMesh = new THREE.Mesh(new THREE.BufferGeometry(), trailMat);
  trailMesh.layers.set(LAYER_NEAR);
  trailMesh.receiveShadow = true;
  trailMesh.frustumCulled = false;
  group.add(trailMesh);
  // ハシゴ・鎖・階段・木道・柵・橋・ベンチ・ヘリポート（trail.ts が作る）
  const structMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), { key: 'struct', wet: 0.72 });
  const structMesh = new THREE.Mesh(new THREE.BufferGeometry(), structMat);
  structMesh.layers.set(LAYER_NEAR);
  structMesh.castShadow = true;
  structMesh.receiveShadow = true;
  structMesh.frustumCulled = false;
  group.add(structMesh);
  // 川の水面
  const waterMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.86, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), { key: 'water', fresh: 'off' });
  const waterMesh = new THREE.Mesh(new THREE.BufferGeometry(), waterMat);
  waterMesh.layers.set(LAYER_NEAR);
  waterMesh.frustumCulled = false;
  waterMesh.renderOrder = 1;
  group.add(waterMesh);
  const fallMesh = new THREE.Mesh(new THREE.BufferGeometry(), fallMaterial());
  fallMesh.layers.set(LAYER_NEAR);
  fallMesh.frustumCulled = false;
  fallMesh.renderOrder = 2;
  group.add(fallMesh);
  const markGeo = new THREE.CircleGeometry(0.22, 10).rotateX(-Math.PI / 2);
  const markMat = new THREE.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.85, depthWrite: false });
  const marks = new THREE.InstancedMesh(markGeo, markMat, 80);
  marks.layers.set(LAYER_NEAR);
  marks.frustumCulled = false;
  marks.count = 0;
  group.add(marks);
  const detourMat = new THREE.MeshBasicMaterial({ color: 0x48d0ff, transparent: true, opacity: 0.9, depthWrite: false });
  const detourMarks = new THREE.InstancedMesh(markGeo, detourMat, 120);
  detourMarks.layers.set(LAYER_NEAR);
  detourMarks.frustumCulled = false;
  detourMarks.count = 0;
  group.add(detourMarks);

  // 落石
  const rockMat = patchMaterial(new THREE.MeshLambertMaterial({ color: 0x8a837c, flatShading: true }), { key: 'fallrock', wet: 0.7 });
  const fallGeo = new THREE.DodecahedronGeometry(1, 0);
  const fall = new THREE.InstancedMesh(fallGeo, rockMat, 200);
  fall.layers.set(LAYER_NEAR);
  fall.castShadow = true;
  fall.frustumCulled = false;
  fall.count = 0;
  group.add(fall);
  // 崩落の通行止め（ロープの杭）
  const poleMat = patchMaterial(new THREE.MeshLambertMaterial({ color: 0xff6a1a }), { key: 'pole' });
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 5).translate(0, 0.55, 0), poleMat, 120);
  poles.layers.set(LAYER_NEAR);
  poles.frustumCulled = false;
  poles.count = 0;
  group.add(poles);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), sc3 = new THREE.Vector3(), col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const lastCenter = new THREE.Vector2(-1e9, -1e9);
  let terrain: Terrain | null = null;
  let density = 1;

  function put(scat: Scatter, near: boolean, x: number, y: number, z: number, rotY: number, sx: number, sy: number, sz: number, c: THREE.Color) {
    const m = near ? scat.near : scat.far;
    if (m.count >= scat.cap) return;
    q.setFromAxisAngle(up, rotY);
    m4.compose(v3.set(x, y, z), q, sc3.set(sx, sy, sz));
    m.setMatrixAt(m.count, m4);
    m.setColorAt(m.count, c);
    m.count++;
  }

  // ---- 山小屋（形は huts.ts）
  /** 閉まっている小屋：窓の明かりをなくす（負の値は雪の面の印なので残す） */
  const dark = (g: THREE.BufferGeometry, hb: HutBox, t: Terrain) => {
    if (openAt(t, ownerOf(hb))) return;
    const a = g.getAttribute('aGlow').array as Float32Array;
    for (let i = 0; i < a.length; i++) if (a[i] > 0) a[i] = 0;
  };
  let hutKey = '', hutDoy: number | undefined, hutSe: Terrain['season'] | undefined;
  function buildHuts(t: Terrain) {
    hutKey = openKey(t);
    for (const h of hutMeshes) {
      group.remove(h.mesh);
      h.mesh.geometry.dispose();
      for (const c of h.mesh.children) { const m = c as THREE.Mesh; m.geometry.dispose(); const mm = m.material as THREE.MeshLambertMaterial; mm.map?.dispose(); mm.dispose(); }
    }
    // 実物の外形から置いた小屋は、別棟の形も本館の 1 つにまとめる（描画の回数を減らす）
    const owner = new Map<string, HutBox>();
    for (const hb of t.huts) if (hb.block && !hb.annex) owner.set(hb.placeId, hb);
    const kids = new Map<HutBox, HutBox[]>();
    for (const hb of t.huts) { const o = hb.block && hb.annex ? owner.get(hb.placeId) : undefined; if (o) kids.set(o, [...(kids.get(o) ?? []), hb]); }
    const merged = new Set([...kids.values()].flat());
    hutMeshes = t.huts.filter((hb) => !merged.has(hb)).map((hb) => {
      const b = hutGeometry(hb, t);
      let reach = Math.max(hb.hw, hb.hd);
      const inv = new THREE.Matrix4().makeRotationY(hb.rot).setPosition(hb.x, 0, hb.z).invert(), geos = [b.geo], clears = b.clear ? [b.clear] : [];
      for (const k of kids.get(hb) ?? []) {
        const c = hutGeometry(k, t), m = new THREE.Matrix4().makeRotationY(k.rot).setPosition(k.x, 0, k.z).premultiply(inv);
        geos.push(c.geo.applyMatrix4(m));
        if (c.clear) clears.push(c.clear.applyMatrix4(m));
        if (c.board) { const p = new THREE.Vector3(c.board.x, c.board.y, c.board.z).applyMatrix4(m); b.board = { ...c.board, x: p.x, y: p.y, z: p.z, ry: c.board.ry + k.rot - hb.rot }; }
        reach = Math.max(reach, Math.hypot(k.x - hb.x, k.z - hb.z) + Math.max(k.hw, k.hd));
      }
      if (geos.length > 1) { b.geo = mergeGeometries(geos); for (const q of geos) q.dispose(); }
      if (clears.length > 1) b.clear = mergeGeometries(clears); else b.clear = clears[0];
      dark(b.geo, hb, t);
      const mesh = new THREE.Mesh(b.geo, hutMat);
      mesh.position.set(hb.x, 0, hb.z);
      mesh.rotation.y = hb.rot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.layers.set(LAYER_FAR);
      // 名前の看板
      if (hb.name && b.board) {
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(b.board.w, b.board.h), patchMaterial(new THREE.MeshLambertMaterial({ map: boardTexture(boardName(hb.name), b.board.wood, b.board.h > b.board.w ? b.board.w / b.board.h : undefined) }), { key: 'hut-board' }));
        plane.position.set(b.board.x, b.board.y, b.board.z);
        plane.rotation.y = b.board.ry;
        plane.layers.set(LAYER_FAR);
        mesh.add(plane);
      }
      for (const q of hb.name ? b.signs ?? [] : []) {
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(q.w, q.h), patchMaterial(new THREE.MeshLambertMaterial({ map: boardTexture(hb.name, false, q.w / q.h) }), { key: 'hut-board' }));
        plane.position.set(q.x, q.y, q.z);
        plane.rotation.y = q.ry;
        plane.layers.set(LAYER_FAR);
        mesh.add(plane);
      }
      if (b.sand) {
        const m = new THREE.Mesh(b.sand, patchMaterial(closeGround(new THREE.MeshLambertMaterial({ vertexColors: true })), { key: 'hut-sand', detail: true }));
        m.receiveShadow = true;
        m.layers.set(LAYER_FAR);
        mesh.add(m);
      }
      // 透ける所（入口の風よけの波板）
      if (b.clear) {
        const cm = new THREE.Mesh(b.clear, patchMaterial(new THREE.MeshLambertMaterial({ color: 0xe4ecf0, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide }), { key: 'hut-clear', fresh: 'off' }));
        cm.layers.set(LAYER_FAR);
        mesh.add(cm);
      }
      group.add(mesh);
      return { mesh, hb, reach };
    });
  }

  function fillDeco(sc: Scatter, L: DecoList) {
    const m = sc.near;
    m.count = 0;
    for (let o = 0; o + 9 < L.length + 1 && m.count < sc.cap; o += 10) {
      q.setFromAxisAngle(up, L[o + 3]);
      m4.compose(v3.set(L[o], L[o + 1], L[o + 2]), q, sc3.set(L[o + 4], L[o + 5], L[o + 6]));
      m.setMatrixAt(m.count, m4);
      m.setColorAt(m.count, col.setRGB(L[o + 7], L[o + 8], L[o + 9]));
      m.count++;
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  const C = (r: number, g: number, b: number) => srgb(r, g, b);
  /** 1 本の木を置く。種類と季節で形と色を変える */
  function putTree(kind: TreeKind, sc: (k: TreeShape) => Scatter, hi: boolean, near: boolean, x: number, y: number, z: number, rot: number, w: number, h: number, jit: number, tilt: number, snowy: boolean, gx: number, gz: number, late: { spring: number; fall: number }, cold: number, se: SeasonDef) {
    // 芽吹きの途中と散る途中は、葉のある木とない木が混ざる
    const off = (leaf: number) => leaf <= 0.02 || hash2(gx, gz, 9) >= leaf;
    const P = (k: TreeShape, sx: number, sy: number) => put(sc(k), hi || near, x, y, z, rot, sx, sy, sx, col);
    switch (kind) {
      case 'fir':
      case 'hemlock': {
        // シラビソは低い所、オオシラビソは高い所ほど黒っぽい青緑。コメツガはさらに暗い
        if (kind === 'fir') col.copy(y > 1950 ? C(42, 76, 58) : C(56, 90, 54));
        else col.copy(C(46, 74, 56));
        col.multiplyScalar(jit);
        if (snowy) col.lerp(C(220, 226, 236), 0.55);
        P(kind, w, h);
        if (hi) { col.copy(C(104, 92, 80)).multiplyScalar(0.8 + 0.3 * tilt); put(trunk, true, x, y, z, rot, h * 0.02, h * 0.75, h * 0.02, col); }
        return;
      }
      case 'sugi': {
        // スギ・ヒノキ：濃い緑。冬（12〜3 月）は赤茶色がかる
        col.copy(tilt < 0.6 ? C(52, 84, 46) : C(60, 92, 56)).lerp(C(78, 84, 52), cold).multiplyScalar(jit);
        P('sugi', w, h);
        if (hi) { col.copy(C(122, 92, 72)).multiplyScalar(0.8 + 0.3 * tilt); put(trunk, true, x, y, z, rot, h * 0.016, h * 0.85, h * 0.016, col); }
        return;
      }
      case 'larch': {
        // カラマツ：芽吹きは早く、葉が落ちるのは遅い。春は明るい新緑、秋は金色、冬は葉を落とす
        const l = leafAt(se, y, { ...late, early: 5, later: 12 });
        if (off(l.leaf)) {
          col.copy(C(124, 106, 92)).multiplyScalar(jit);
          if (snowy) col.lerp(C(200, 204, 212), 0.2);
          P('larchBare', w, h);
          return;
        }
        col.copy(C(96, 140, 64)).lerp(C(170, 206, 104), l.young).lerp(tilt < 0.75 ? C(224, 168, 56) : C(198, 132, 46), l.turn).multiplyScalar(jit);
        P('larch', w, h);
        // 樹皮は一年じゅう灰色がかった赤茶（葉の色に染まらないよう、近くでは別に描く）
        if (hi) { col.copy(C(124, 100, 82)).multiplyScalar(0.8 + 0.3 * tilt); put(trunk, true, x, y, z, rot, w * 0.027, h * 0.93, w * 0.027, col); }
        return;
      }
      case 'willow': {
        const l = leafAt(se, y, { ...late, early: 5, later: 8 });
        if (off(l.leaf)) { col.copy(C(132, 104, 88)).multiplyScalar(jit); P('willowBare', w * 0.9, h); return; }
        col.copy(C(124, 152, 98)).lerp(C(164, 198, 112), l.young).lerp(C(206, 186, 78), l.turn).multiplyScalar(jit);
        P('willow', w, h);
        if (hi) { col.copy(C(120, 112, 104)).multiplyScalar(0.85 + 0.3 * tilt); put(trunk, true, x, y, z, rot, h * 0.035, h * 0.55, h * 0.035, col); }
        return;
      }
      case 'kashi': {
        // カシ：一年じゅう濃い緑。春の若葉のころだけ少し明るい
        col.copy(tilt < 0.6 ? C(54, 88, 44) : C(64, 96, 50)).lerp(C(128, 148, 74), 0.6 * leafAt(se, y, late).young).multiplyScalar(jit);
        P('beech', w * 0.8, h);
        if (hi) { col.copy(C(92, 86, 76)); put(treeHi.limbs, true, x, y, z, rot, w * 0.8, h, w * 0.8, col); }
        return;
      }
      case 'beech': {
        // ブナ・ミズナラ・ハルニレ・カエデ類。秋は黄・茶・赤が混ざる。芽吹きの前と、散ったあとは枝だけ
        const l = leafAt(se, y, { ...late, later: (hash2(gx, gz, 8) - 0.5) * 9 });
        if (off(l.leaf)) {
          col.copy(C(126, 114, 104)).multiplyScalar(jit);
          if (snowy) col.lerp(C(210, 214, 222), 0.2);
          P('beechBare', w * 0.8, h * 0.95);
          return;
        }
        const pick = hash2(gx, gz, 5);
        col.copy(C(86, 126, 56)).lerp(C(152, 192, 92), l.young)
          .lerp(pick < 0.38 ? C(206, 160, 62) : pick < 0.62 ? C(180, 112, 48) : pick < 0.8 ? C(198, 68, 36) : pick < 0.9 ? C(226, 196, 74) : C(110, 130, 60), l.turn).multiplyScalar(jit);
        P('beech', w * 0.8, h);
        // ブナは灰白色、ミズナラ・ハルニレは暗い茶の幹
        if (hi) { col.copy(tilt < 0.5 ? C(150, 146, 136) : C(98, 86, 72)); put(treeHi.limbs, true, x, y, z, rot, w * 0.8, h, w * 0.8, col); }
        return;
      }
      case 'birch': {
        // ダケカンバ：白い幹。秋は黄葉、芽吹きの前と散ったあとは葉がない
        col.copy(C(226, 222, 212)).multiplyScalar(0.9 + 0.15 * tilt);
        if (snowy) col.lerp(C(240, 242, 246), 0.3);
        P('birchT', w * 0.8, h);
        const l = leafAt(se, y, { ...late, later: (hash2(gx, gz, 8) - 0.5) * 9 });
        if (off(l.leaf)) return;
        col.copy(C(104, 140, 62)).lerp(C(150, 186, 90), l.young).lerp(hash2(gx, gz, 5) < 0.7 ? C(222, 176, 52) : C(196, 120, 44), l.turn).multiplyScalar(jit);
        P('birchC', w * 0.8, h);
      }
    }
  }

  /**
   * 森の地面。足もとのまわり（60〜80 m）だけ、3 m 格子で置く。
   * - ササ：まとまった群れ（ノイズで場所を決める）。2,300 m まで
   * - シダ・下草：ササのない所
   * - 倒木：12 m 格子に 2 割ほど。斜面に沿って（等高線の向きに）寝かせ、根もとに切り株
   * - 苔むした石
   * 冬は雪に埋もれる（雪が深いと置かない）
   */
  function buildFloor(t: Terrain, px: number, pz: number, inNear: (x: number, z: number, m?: number) => boolean, surf: (x: number, z: number) => number) {
    const R = 50 + 30 * density, SP = 3;
    const { nx, cell } = t;
    const cellAt = (x: number, z: number) => clamp(Math.round(z / cell), 0, t.nz - 1) * nx + clamp(Math.round(x / cell), 0, nx - 1);
    // 小屋・テント場・登山口のまわり（広場・草地）には置かない
    const open = t.places.filter((p) => p.kind !== 'peak' && Math.hypot(p.x - px, p.z - pz) < R + 80);
    const inOpen = (x: number, z: number, m: number) => open.some((p) => Math.hypot(p.x - x, p.z - z) < (p.kind === 'tentsite' ? m : m * 0.6));
    for (let gz = Math.floor((pz - R) / SP); gz <= Math.ceil((pz + R) / SP); gz++) for (let gx = Math.floor((px - R) / SP); gx <= Math.ceil((px + R) / SP); gx++) {
      const x = (gx + hash2(gx, gz, 61)) * SP, z = (gz + hash2(gx, gz, 62)) * SP;
      if (Math.hypot(x - px, z - pz) > R || x < 0 || z < 0 || x > t.width || z > t.depth) continue;
      const i = cellAt(x, z);
      // 一面のササの斜面（帯の sasa）は、林の外でもササで埋める
      const fb = t.ground[i] !== S.FOREST && t.ground[i] !== S.WATER ? bandAt(t, x, z) : null, field = !!fb?.b.sasa && fb.over <= 0 && slopeAt(t, x, z) < 1.7;
      if ((t.ground[i] !== S.FOREST && !field) || (t.trailDist[i] < 2.2 && !field) || t.snow[i] > (field ? 0.08 : 0.35)) continue;
      if (!inNear(x, z, 2) || inOpen(x, z, field ? 14 : 55) || onVillage(t, x, z) || onBare(t, x, z) || onYard(t, x, z) || gareAt(t, x, z) > 0.3 || spanNoPlant(t.spans, x, z) || wetNoPlant(t, x, z) || (t.kappa && (okuNoPlant(x, z) || kamiNoPlant(x, z))) || (t.trailDist[i] < 14 && trailDistAt(t, x, z) < 1.3)) continue;
      // gy：描いている地面（道のそばは、山側を削って平らにしてある）
      const y0 = heightAt(t, x, z), gy = t.trailDist[i] < 14 ? surf(x, z) : y0;
      const r = hash2(gx, gz, 63);
      const patch = patchN(x / 22, z / 22) + 0.35 * patchN(x / 7, z / 7), bd = bandAt(t, x, z), bk = bd && bd.over <= 0 ? bd.b.kind : null;
      if (bk === 'riverbed' || bk === 'scree' || bk === 'clump' || bk === 'tuft') continue;
      // 林の種類で、地面を分ける：針葉樹の林は苔とササ、植林は下草が半分、丹沢の上のブナ林はササが少ない（鹿とスズタケの減り）。割合は推定
      const wood = floorKind(t, i);
      if ((!field && wood === 'plant' && hash2(gx, gz, 60) < 0.5) || (wood === 'deer' && hash2(gx, gz, 60) < 0.6)) continue;
      if (field) {
        // 丹沢の稜線は、膝より低いミヤマクマザサ
        const lw = t.region.id === 'tanzawa' ? 0.65 : 1, s = (0.7 + 0.35 * hash2(gx, gz, 64)) * lw;
        col.copy(C(92, 134, 52)).multiplyScalar(0.8 + 0.35 * hash2(gx, gz, 65)).lerp(C(150, 140, 70), 0.25 * fallAt(t.season, y0).turn);
        put(floorSasa, true, x, gy - 0.08, z, r * 30, (s * 2.1) / lw, s, (s * 2.1) / lw, col);
        // 近くは、すき間なく茂らせる
        if (Math.hypot(x - px, z - pz) < 34) for (const q of [1, 2, 3]) {
          const ax = x + 1.5 * (hash2(gx, gz, 70 + q) * 2 - 1), az = z + 1.5 * (hash2(gx, gz, 73 + q) * 2 - 1);
          if (trailDistAt(t, ax, az) > 1) put(floorSasa, true, ax, (t.trailDist[i] < 14 ? surf(ax, az) : heightAt(t, ax, az)) - 0.08, az, r * 30 + q, (s * 1.9) / lw, s * 0.92, (s * 1.9) / lw, col);
        }
      } else if (y0 < (wood === 'moss' ? 2620 : 2300) && patch > (wood === 'moss' ? 0.12 : wood === 'deer' ? 0.42 : wood === 'plant' ? 0.4 : 0.22)) {
        // ササ：群れの中ほど背が高い
        if (r < 0.85) {
          const s = 0.6 + 0.7 * clamp(patch - 0.2, 0, 1) + 0.3 * hash2(gx, gz, 64);
          col.copy(C(74, 112, 46)).multiplyScalar(0.8 + 0.35 * hash2(gx, gz, 65));
          col.lerp(C(150, 140, 70), 0.25 * fallAt(t.season, y0).turn);
          put(floorSasa, true, x, gy - 0.05, z, r * 30, s * 1.4, s, s * 1.4, col);
        }
      } else if (r < (wood === 'moss' ? 0.6 : 0.45)) {
        const s = 0.35 + 0.35 * hash2(gx, gz, 66);
        col.copy(C(66, 106, 50)).lerp(C(176, 138, 66), fallAt(t.season, y0).turn).multiplyScalar(0.8 + 0.4 * hash2(gx, gz, 67));
        put(floorFern, true, x, gy - 0.02, z, r * 40, s, s, s, col);
      } else if (r > (wood === 'moss' ? 0.87 : 0.95)) {
        const s = 0.25 + 0.5 * hash2(gx, gz, 68) ** 2;
        col.copy(wood === 'moss' ? C(84, 108, 52) : C(96, 112, 74)).multiplyScalar(0.8 + 0.3 * hash2(gx, gz, 69));
        put(floorStone, true, x, gy - s * 0.25, z, r * 50, s, s * 0.8, s, col);
      }
    }
    // 倒木
    const SP2 = 12;
    for (let gz = Math.floor((pz - R) / SP2); gz <= Math.ceil((pz + R) / SP2); gz++) for (let gx = Math.floor((px - R) / SP2); gx <= Math.ceil((px + R) / SP2); gx++) {
      if (hash2(gx, gz, 71) > 0.28) continue;
      const x = (gx + hash2(gx, gz, 72)) * SP2, z = (gz + hash2(gx, gz, 73)) * SP2;
      if (Math.hypot(x - px, z - pz) > R || x < 4 || z < 4 || x > t.width - 4 || z > t.depth - 4) continue;
      const i = cellAt(x, z);
      if (t.ground[i] !== S.FOREST || t.trailDist[i] < 5 || t.snow[i] > 0.5 || !inNear(x, z, 6) || inOpen(x, z, 45) || gareAt(t, x, z) > 0.1 || spanNoPlant(t.spans, x, z) || wetNoPlant(t, x, z) || (t.kappa && (okuNoPlant(x, z) || kamiNoPlant(x, z)))) continue;
      const wood = floorKind(t, i);
      if ((wood !== 'moss' && hash2(gx, gz, 71) > 0.22) || lowWood(t, i)) continue;
      const bd = bandAt(t, x, z);
      if (bd && bd.over <= 0 && !tallBand(bd.b.kind)) continue;
      const len = 3 + 4 * hash2(gx, gz, 74), rad = 0.12 + 0.18 * hash2(gx, gz, 75);
      // 等高線の向き（斜面を転がらない向き）に寝かせる
      const dhx = heightAt(t, x + 1, z) - heightAt(t, x - 1, z), dhz = heightAt(t, x, z + 1) - heightAt(t, x, z - 1);
      const ang = Math.atan2(dhx, dhz) + (hash2(gx, gz, 76) - 0.5) * 0.5; // (dhz, -dhx) の向き → three の Y 回り
      const dx = Math.cos(ang), dz = -Math.sin(ang);
      if ([-0.5, -0.25, 0, 0.25, 0.5].some((k) => trailDistAt(t, x + dx * len * k, z + dz * len * k) < 1.5)) continue; // 登山道をふさがない
      const ends = [heightAt(t, x - dx * len / 2, z - dz * len / 2), heightAt(t, x + dx * len / 2, z + dz * len / 2), heightAt(t, x, z)];
      if (Math.max(...ends) - Math.min(...ends) > rad * 2.5) continue; // 宙に浮く・埋まる所はやめる
      col.copy(C(104, 92, 72)).lerp(wood === 'moss' ? C(78, 104, 48) : C(84, 110, 60), wood === 'moss' ? 0.45 + 0.45 * hash2(gx, gz, 77) : 0.35 * hash2(gx, gz, 77)).multiplyScalar(0.85 + 0.25 * hash2(gx, gz, 78));
      put(floorLog, true, x, Math.min(...ends) + rad * 0.6, z, ang, len, rad, rad, col);
      // 根もとの切り株（折れた木）
      if (hash2(gx, gz, 79) < 0.5) {
        const sx = x - dx * (len / 2 + 0.4), sz = z - dz * (len / 2 + 0.4);
        col.copy(C(110, 96, 78));
        put(trunk, true, sx, heightAt(t, sx, sz) - 0.05, sz, ang, rad * 1.3, 0.4 + 0.8 * hash2(gx, gz, 80), rad * 1.3, col);
      }
    }
  }

  function rebuild(t: Terrain, px: number, pz: number, inNear: (x: number, z: number, m?: number) => boolean, surf?: (x: number, z: number) => number, outY?: (x: number, z: number) => number) {
    lastCenter.set(px, pz);
    // 足もとの登山道
    detail = buildTrailDetail(t, px, pz, density, inNear, surf ?? ((x, z) => heightAt(t, x, z)));
    detailMesh.geometry.dispose();
    addLitter(detail.geo, t, 0.6);
    detailMesh.geometry = detail.geo;
    structMesh.geometry.dispose();
    structMesh.geometry = detail.structGeo;
    waterMesh.geometry.dispose();
    waterMesh.geometry = detail.waterGeo;
    fallMesh.geometry.dispose();
    fallMesh.geometry = detail.fallGeo;
    fillDeco(decoLog, detail.logs);
    fillDeco(decoStake, detail.stakes);
    // 花こう岩の山（木曽駒）の道の石は、縁の丸い割れた岩の形にする（ほかの山は前のまま）
    const block = t.region.id === 'kisokoma';
    if (block) granite ??= { geo: roundRock(41, { n: 4, chip: 0.36, soft: 0.07, seg: 2 }).scale(1, 0.8, 1), mat: graniteMaterial('trail-stone', 0.35, 0.22, undefined, false), way: graniteMaterial('trail-g', 0.5, 0.45, { base: DETAIL, patch: { fresh: 0.7, wet: 0.66, litter: true } }) };
    detailMesh.material = block ? granite!.way : detailMat;
    for (const [sc, k] of [[decoStone, 0], [rocks, 1], [shelterMesh, 2]] as const) { sc.near.geometry = block ? granite!.geo : plain[k].geo; sc.near.material = block ? granite!.mat : plain[k].mat; }
    fillDeco(decoStone, detail.stones);
    fillDeco(decoRoot, detail.roots);
    fillDeco(decoSasa, detail.sasa);
    fillDeco(decoGrass, detail.grass);
    decoFlowers.forEach((d, i) => fillDeco(d, detail!.flowers[i]));
    for (const sc of [...treeScatters, ...floors, shrub, bush, berry, thicket, twigs, rocks, tents, shelterMesh]) { sc.near.count = 0; sc.far.count = 0; }
    const { nx, cell } = t;
    const season = t.season.id;
    const winter = season === 'winter', doy = dayOfYear(t.season.month, t.season.day);
    // 春の芽吹きは雪の多い山ほど遅い（低い標高でもまだ葉がない）
    const late = { spring: t.region.vegShift * 0.6, fall: t.region.vegShift * 0.5 }, cold = doy < 60 || doy > 350 ? 1 : doy < 100 ? (100 - doy) / 40 : doy > 320 ? (doy - 320) / 30 : 0;
    const cellAt = (x: number, z: number) => clamp(Math.round(z / cell), 0, t.nz - 1) * nx + clamp(Math.round(x / cell), 0, nx - 1);
    // 木（650 m 以内、7 m 間隔。画質が低いと狭く）
    const R = Math.round(650 * (0.45 + 0.55 * density)), SP = TREE_SP;
    const LOD = 90 + 70 * density;
    const gx0 = Math.floor((px - R) / SP), gx1 = Math.ceil((px + R) / SP), gz0 = Math.floor((pz - R) / SP), gz1 = Math.ceil((pz + R) / SP);
    for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
      // 先に距離で間引く（木の判定は少し重い）
      const r1 = hash2(gx, gz, 1);
      const cx = (gx + 0.5) * SP, cz = (gz + 0.5) * SP;
      const d = Math.hypot(cx - px, cz - pz);
      if (d > R + SP) continue;
      if (d > 380 * (0.5 + 0.5 * density) && r1 > 0.42) continue;
      const tr = treeAt(t, gx, gz) ?? (outY ? treeOutside(t, gx, gz, outY) : null);
      if (!tr) continue;
      const { x, z } = tr, out = x < 0 || z < 0 || x > t.width || z > t.depth;
      const i = cellAt(x, z);
      const near = inNear(x, z, 4);
      // 道のそばの木は、削った面の下まで幹を伸ばす（根もとが浮かないように）
      const y = near && !out ? Math.min(heightAt(t, x, z), surf && t.trailDist[i] < 14 ? surf(x, z) : Infinity) - 0.2 : tr.y - 0.3;
      const hgt = tr.h;
      const rot = r1 * 40;
      const snowy = t.snow[i] > 0.3 && winter;
      // 近い木は細かい形（near の層だけ）。遠い木は軽い形
      const hi = near && d < LOD;
      const sc = (k: TreeShape) => (hi ? treeHi[k] : treeLo[k]);
      const w = hgt * (0.85 + 0.3 * hash2(gx, gz, 21));
      const jit = 0.82 + 0.33 * hash2(gx, gz, 6);
      const tilt = hash2(gx, gz, 22);
      putTree(tr.kind, sc, hi, near, x, y, z, rot, w, hgt, jit, tilt, snowy, gx, gz, late, cold, t.season);
    }
    // 道のわきの、細い幹と若い木（足もとのまわりだけ。軽い形で描く）
    if (t.region.alpine) {
      const R1 = 34 + 34 * density;
      for (let gz = Math.floor((pz - R1) / YOUNG_SP); gz <= Math.ceil((pz + R1) / YOUNG_SP); gz++) for (let gx = Math.floor((px - R1) / YOUNG_SP); gx <= Math.ceil((px + R1) / YOUNG_SP); gx++) {
        if (hash2(gx, gz, 87) > density || Math.hypot((gx + 0.5) * YOUNG_SP - px, (gz + 0.5) * YOUNG_SP - pz) > R1) continue;
        const q = youngAt(t, gx, gz);
        if (!q || !inNear(q.x, q.z, 4)) continue;
        const y = Math.min(heightAt(t, q.x, q.z), surf && t.trailDist[q.i] < 14 ? surf(q.x, q.z) : Infinity) - 0.12;
        const hi1 = density > 0.6 && Math.hypot(q.x - px, q.z - pz) < 28;
        putTree(q.kind, (k) => (hi1 ? treeHi[k] : treeLo[k]), hi1, true, q.x, y, q.z, q.r * 60, q.h * 0.85, q.h, 0.8 + 0.3 * hash2(gx, gz, 88), hash2(gx, gz, 89), t.snow[q.i] > 0.3 && winter, gx, gz, late, cold, t.season);
        if (!hi1 && (q.kind === 'fir' || q.kind === 'hemlock')) { col.copy(C(104, 92, 80)).multiplyScalar(0.8 + 0.3 * hash2(gx, gz, 89)); put(trunk, true, q.x, y, q.z, q.r * 60, q.d / 2, q.h * 0.75, q.d / 2, col); }
      }
    }
    // 森の地面（足もとのまわり）
    buildFloor(t, px, pz, inNear, surf ?? ((x, z) => heightAt(t, x, z)));
    // ハイマツ・岩（320 m 以内、4 m 間隔。位置は sim/scrub.ts。近くの針葉は alpine.ts がかぶせる）
    const land = landBox(t) !== null, R2 = Math.round(320 * (0.5 + 0.5 * density)), SP2 = SCRUB_SP;
    for (let gz = Math.floor((pz - R2) / SP2); gz <= Math.ceil((pz + R2) / SP2); gz++) for (let gx = Math.floor((px - R2) / SP2); gx <= Math.ceil((px + R2) / SP2); gx++) {
      if (Math.hypot((gx + 0.5) * SP2 - px, (gz + 0.5) * SP2 - pz) > R2) continue;
      const b = scrubAt(t, gx, gz);
      if (!b) continue;
      const near = inNear(b.x, b.z, 3);
      const y = (near ? (surf ?? ((x, z) => heightAt(t, x, z)))(b.x, b.z) : heightBase(t, b.x, b.z)) - 0.1;
      if (b.kind === 'pine') {
        if (land && landAt(t, b.x, b.z) >= 0) continue; // つながった茂みの面（canopy.ts）で描く
        // 青みのある暗い緑
        col.copy(srgb(52, 82, 56)).multiplyScalar(0.8 + 0.4 * hash2(gx, gz, 14));
        put(shrub, near, b.x, y, b.z, b.rot, b.sx, b.sy, b.sz, col);
      } else {
        col.copy(t.region.above === 'lava' ? (hash2(gx, gz, 19) < 0.25 ? srgb(112, 72, 58) : srgb(80, 70, 67)) : stonyAt(t, b.x, b.z) || (land && landAt(t, b.x, b.z) >= 0) ? BED_STONE[(gx + gz * 5) & 3] : t.ground[b.i] === S.ROCK ? srgb(128, 120, 112) : srgb(156, 148, 136)).multiplyScalar(0.85 + 0.3 * hash2(gx, gz, 18));
        if (t.snow[b.i] > 0.3) col.lerp(srgb(230, 234, 242), 0.6);
        put(rocks, near, b.x, y, b.z, b.rot, b.sx, b.sy, b.sz, col);
      }
    }
    // 積み重なった岩のすき間を、小さめの岩でうめる（足もとのまわりだけ。当たり判定はない）
    const R3 = 30 + 40 * density;
    const stony = [[0, 0], [R3, 0], [-R3, 0], [0, R3], [0, -R3]].some(([a, b]) => stonyAt(t, px + a, pz + b));
    if (stony || jonenNear(t, px, pz, R3)) for (let gz = Math.floor((pz - R3) / SP2); gz <= Math.ceil((pz + R3) / SP2); gz++) for (let gx = Math.floor((px - R3) / SP2); gx <= Math.ceil((px + R3) / SP2); gx++) for (let k = 0; k < (stony ? 14 : 6); k++) {
      const x = (gx + hash2(gx, gz, 120 + k)) * SP2, z = (gz + hash2(gx, gz, 126 + k)) * SP2, bed = stony && stonyAt(t, x, z), s = bed ? 0.24 + 0.8 * hash2(gx, gz, 132 + k) ** 2.2 : 0.3 + 0.95 * hash2(gx, gz, 132 + k) ** 1.6;
      if (Math.hypot(x - px, z - pz) > R3 || (!bed && !jonenBoulders(t, x, z))) continue;
      const g = t.ground[Math.round(z / t.cell) * t.nx + Math.round(x / t.cell)];
      if ((!bed && g !== S.SCREE && g !== S.ROCK) || trailDistAt(t, x, z) < (bed ? 0.7 : 1) + 0.6 * s || onSummitThing(t, x, z) || (!bed && gareAt(t, x, z) > 0.4) || (bed && spanWater(t.spans, x, z) !== null) || (t.sites && siteRough(t.sites, x, z) < 0.6)) continue;
      const near = inNear(x, z, 3);
      col.copy(bed ? BED_STONE[(gx * 7 + gz * 3 + k) & 3] : g === S.ROCK ? srgb(128, 120, 112) : srgb(156, 148, 136)).multiplyScalar(0.82 + 0.34 * hash2(gx, gz, 144 + k));
      if (winter && t.region.alpine) col.lerp(srgb(230, 234, 242), 0.6);
      put(rocks, near, x, (near ? (surf ?? ((p, q) => heightAt(t, p, q)))(x, z) : heightBase(t, x, z)) - 0.08, z, hash2(gx, gz, 150 + k) * 7, s, s * (bed ? 1 : 0.7 + 0.5 * hash2(gx, gz, 138 + k)), s, col);
    }
    // 双六岳の台地：割れた小石が一面に（足もとのまわりだけ。当たり判定はない）
    const R4 = 14 + 16 * density;
    if ([[0, 0], [R4, 0], [-R4, 0], [0, R4], [0, -R4]].some(([a, b]) => sugoStone(t, px + a, pz + b) > 0)) for (let gz = Math.floor((pz - R4) / 1.5); gz <= Math.ceil((pz + R4) / 1.5); gz++) for (let gx = Math.floor((px - R4) / 1.5); gx <= Math.ceil((px + R4) / 1.5); gx++) for (let k = 0; k < 2; k++) {
      const x = (gx + hash2(gx, gz, 160 + k)) * 1.5, z = (gz + hash2(gx, gz, 163 + k)) * 1.5, s = 0.07 + 0.26 * hash2(gx, gz, 166 + k) ** 2.6, d = Math.hypot(x - px, z - pz);
      if (d > R4 || (s < 0.12 && d > 15) || sugoStone(t, x, z) < 0.6 || sugoTuft(t, x, z) > 0.5 || trailDistAt(t, x, z) < 0.45 + s || onSummitThing(t, x, z) || !inNear(x, z, 3) || t.snow[Math.round(z / t.cell) * t.nx + Math.round(x / t.cell)] > 0.2) continue;
      col.copy(srgb(152, 147, 138)).multiplyScalar(0.74 + 0.42 * hash2(gx, gz, 169 + k));
      put(rocks, true, x, (surf ?? ((p, q) => heightAt(t, p, q)))(x, z) - 0.02, z, hash2(gx, gz, 172 + k) * 7, s, s * (0.45 + 0.4 * hash2(gx, gz, 175 + k)), s * (0.6 + 0.4 * hash2(gx, gz, 178 + k)), col);
    }
    // 低い木の帯：やぶと、草の株。芽吹き・紅葉・落葉は標高と日付で
    if (bandsNear(t, px, pz, R2)) for (let gz = Math.floor((pz - R2) / THICKET_SP); gz <= Math.ceil((pz + R2) / THICKET_SP); gz++) for (let gx = Math.floor((px - R2) / THICKET_SP); gx <= Math.ceil((px + R2) / THICKET_SP); gx++) {
      const dx = (gx + 0.5) * THICKET_SP - px, dz = (gz + 0.5) * THICKET_SP - pz, d = Math.hypot(dx, dz);
      if (d > R2 || hash2(gx, gz, 100) > (d < 60 ? 1 : 0.4 + 0.6 * density)) continue;
      const b = thicketAt(t, gx, gz);
      if (!b) continue;
      const near = inNear(b.x, b.z, 3), y0 = t.h[b.i], q = hash2(gx, gz, 96), f = leafAt(t.season, y0, { ...late, later: (hash2(gx, gz, 94) - 0.5) * 8 });
      const by = (near ? (surf ?? ((a, c) => heightAt(t, a, c)))(b.x, b.z) : heightBase(t, b.x, b.z)) - 0.1;
      if (b.tuft) {
        // オンタデなど：夏は緑、秋に黄から茶、冬と春先は枯れた株
        col.copy(C(150, 128, 92)).lerp(C(92, 116, 56), f.leaf * (1 - f.turn)).lerp(C(186, 146, 66), f.leaf * f.turn * 0.8).multiplyScalar(0.8 + 0.35 * hash2(gx, gz, 99));
        put(bush, near, b.x, by + 0.04, b.z, q * 40, b.w, b.h, b.d, col);
        continue;
      }
      const bare = hash2(gx, gz, 95) >= f.leaf || f.leaf <= 0.02, fine = near && density > 0.6 && d < 50;
      if (bare) col.copy(C(116, 92, 78));
      else if (t.region.alpine) col.copy(C(84, 122, 56)).lerp(C(146, 180, 88), f.young).lerp(q < 0.35 ? C(196, 52, 32) : q < 0.55 ? C(214, 108, 38) : q < 0.85 ? C(220, 172, 52) : C(122, 120, 58), f.turn);
      else col.copy(C(88, 124, 58)).lerp(C(146, 180, 88), f.young).lerp(q < 0.6 ? C(208, 162, 58) : C(130, 118, 62), f.turn);
      col.multiplyScalar(0.8 + 0.35 * hash2(gx, gz, 99));
      if (fine) put(bare ? twigs : thicket, near, b.x, by + 0.06, b.z, q * 40, b.w, b.h, b.d, col); else put(bush, near, b.x, by, b.z, q * 40, b.w, b.h * (bare ? 0.6 : 0.85), b.d, col);
      if (t.region.alpine && q < 0.35 && fine && hash2(gx, gz, 89) < 0.7 * berryAmt(t.doy ?? doy)) put(berry, near, b.x, by + 0.06, b.z, q * 40, b.w, b.h, b.d, col.copy(C(206, 40, 24)));
    }
    if (t.region.alpine && !winter) {
      const SP3 = 3.2, berries = berryAmt(t.doy ?? dayOfYear(t.season.month, t.season.day));
      const huts = t.places.filter((p) => p.kind !== 'peak' && Math.hypot(p.x - px, p.z - pz) < R2 + 40);
      for (let gz = Math.floor((pz - R2) / SP3); gz <= Math.ceil((pz + R2) / SP3); gz++) for (let gx = Math.floor((px - R2) / SP3); gx <= Math.ceil((px + R2) / SP3); gx++) {
        const x = (gx + 0.15 + 0.7 * hash2(gx, gz, 91)) * SP3, z = (gz + 0.15 + 0.7 * hash2(gx, gz, 92)) * SP3;
        if (Math.hypot(x - px, z - pz) > R2 || x < 4 || z < 4 || x > t.width - 4 || z > t.depth - 4) continue;
        const i = cellAt(x, z), y0 = t.h[i];
        if (land && landAt(t, x, z) >= 0) continue;
        if (y0 < 2050 || y0 > 2620 || (t.ground[i] !== S.MEADOW && t.ground[i] !== S.HAIMATSU) || t.trailDist[i] < 4 || t.snow[i] > 0.05) continue;
        // まとまって生える。高い所ほど少ない
        const patch = patchN(x / 34 + 9, z / 34) + 0.4 * patchN(x / 9, z / 9);
        // 地図で広葉樹の所（森の終わりより上）は、ハイマツの間に背の低いダケカンバ・ナナカマドが多い
        if (patch < 0.02 + 0.5 * clamp((y0 - 2350) / 270, 0, 1) - (t.veg[i] === V.BROAD ? 0.4 : 0) || hash2(gx, gz, 93) > 0.55 + 0.35 * density) continue;
        if (bandAt(t, x, z)?.over! <= 0) continue;
        if (huts.some((p) => Math.hypot(p.x - x, p.z - z) < 26) || inScrub(t, x, z, 0.2) || onYard(t, x, z) || wetNoPlant(t, x, z, 1)) continue;
        const f = leafAt(t.season, y0, { later: (hash2(gx, gz, 94) - 0.5) * 8 });
        const bare = hash2(gx, gz, 95) >= f.leaf || f.leaf <= 0.02, near = inNear(x, z, 3), q = hash2(gx, gz, 96);
        const w = 1.7 + 1.7 * hash2(gx, gz, 97), h = (0.9 + 0.9 * hash2(gx, gz, 98)) * (bare ? 0.6 : 1);
        // ナナカマドの赤、ミネカエデ・ダケカンバの幼木の橙・黄、ミヤマハンノキは緑のまま茶へ
        if (bare) col.copy(C(116, 92, 78));
        else col.copy(C(84, 122, 56)).lerp(C(146, 180, 88), f.young).lerp(q < 0.45 ? C(196, 44, 32) : q < 0.65 ? C(214, 108, 38) : q < 0.85 ? C(220, 172, 52) : C(122, 120, 58), f.turn);
        col.multiplyScalar(0.8 + 0.35 * hash2(gx, gz, 99));
        const by = (near ? (surf ?? ((a, b) => heightAt(t, a, b)))(x, z) : heightBase(t, x, z)) - 0.1, bw = w * (0.8 + 0.4 * hash2(gx, gz, 90));
        const fine = near && density > 0.6 && Math.hypot(x - px, z - pz) < 50, fh = (0.9 + 0.9 * hash2(gx, gz, 98)) * 1.15;
        if (fine) put(bare ? twigs : thicket, near, x, by + 0.06, z, q * 40, w, fh, bw, col); else put(bush, near, x, by, z, q * 40, w, h, bw, col);
        if (q < 0.45 && fine && hash2(gx, gz, 89) < 0.7 * berries) put(berry, near, x, by + 0.06, z, q * 40, w, fh, bw, col.copy(C(206, 40, 24)));
      }
    }
    // 落石から身を守れる大岩
    for (const sh of t.shelters) {
      if (sh.tor || !inNear(sh.x, sh.z, sh.r)) continue;
      col.copy(t.region.above === 'lava' ? srgb(78, 69, 66) : srgb(116, 110, 104));
      if (t.snow[cellAt(sh.x, sh.z)] > 0.3) col.lerp(srgb(230, 234, 242), 0.4);
      put(shelterMesh, true, sh.x, heightAt(t, sh.x, sh.z) - sh.r * 0.25, sh.z, sh.x, sh.r * 2.1, sh.r * 2.0, sh.r * 2.1, col);
    }
    // テント場のテント（季節の混み具合で数が変わる）
    tentList = [];
    const TENT_COL = [srgb(236, 190, 40), srgb(226, 96, 40), srgb(60, 150, 90), srgb(60, 110, 200), srgb(200, 50, 60), srgb(230, 230, 220)];
    for (const p of t.places) {
      if (p.kind !== 'tentsite' || Math.hypot(p.x - px, p.z - pz) > 900) continue;
      let k = 0;
      // 置き場所は sim/tents.ts（道・小屋・ヘリポート・水面を避けた平らな所）
      for (const { x, z, ang, a } of tentSpots(t, p, tentCrowd(t, p.tentOf) * (p.name.includes('涸沢') ? leafCrowd(t.season, 0) || 1 : nightMul(t.season, 0)))) {
        const near = inNear(x, z, 2);
        const ty = (near ? heightAt(t, x, z) : heightBase(t, x, z)) - 0.05;
        tentList.push({ near, x, y: ty, z, ang, turn: tentTurn(p, a), col: TENT_COL[k % TENT_COL.length] });
        // 稜線のテント場：風上に石を積んだ風よけ
        if (p.y > 2300 && hash2(a, 5, 23) < 0.6) {
          for (let r = 0; r < 7; r++) {
            const aa = ang + Math.PI + (r - 3) * 0.32;
            const sx = x + Math.cos(aa) * 1.55, sz = z + Math.sin(aa) * 1.55;
            const sy = (near ? heightAt(t, sx, sz) : heightBase(t, sx, sz));
            const sz2 = 0.35 + 0.2 * hash2(a, r, 24);
            col.copy(srgb(132, 126, 118)).multiplyScalar(0.85 + 0.3 * hash2(a, r, 25));
            put(rocks, near, sx, sy + sz2 * 0.2, sz, r * 1.3, sz2 * 1.3, sz2, sz2, col);
            if (r % 2 === 0) put(rocks, near, sx, sy + sz2 * 0.75, sz, r * 2.1, sz2 * 1.1, sz2 * 0.8, sz2 * 0.9, col);
          }
        }
        k++;
      }
    }
    layTents();
    for (const sc of [...treeScatters, ...floors, shrub, bush, berry, thicket, twigs, rocks, tents, shelterMesh]) {
      sc.near.visible = sc.near.count > 0; sc.far.visible = sc.far.count > 0;
      sc.near.instanceMatrix.needsUpdate = true; sc.far.instanceMatrix.needsUpdate = true;
      if (sc.near.instanceColor) sc.near.instanceColor.needsUpdate = true;
      if (sc.far.instanceColor) sc.far.instanceColor.needsUpdate = true;
    }
    buildTrailRibbon(t, px, pz, inNear, surf ?? ((x, z) => heightAt(t, x, z)));
  }

  // ---- 登山道の帯
  function buildTrailRibbon(t: Terrain, px: number, pz: number, inNear: (x: number, z: number, m?: number) => boolean, surf: (x: number, z: number) => number) {
    const pos: number[] = [], nor: number[] = [], cols: number[] = [], idx: number[] = [];
    const lava = t.region.above === 'lava', cPath = lava ? srgb(114, 96, 86) : srgb(150, 128, 98), cRock = lava ? srgb(96, 82, 76) : srgb(130, 118, 104), cSnow = srgb(220, 222, 228);
    const addStrip = (pts: { x: number; z: number; chain?: boolean }[], width: number, c0: THREE.Color, lift: number) => {
      if (pts.length < 2) return;
      const base = pos.length / 3;
      // 橋の上は帯を張らない（橋の床がある）
      const onBridge = pts.map((p) => !!detail && detail.featAt(p.x, p.z) === 'bridge');
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        let dx = b.x - a.x, dz = b.z - a.z;
        const dl = Math.hypot(dx, dz) || 1;
        dx /= dl; dz /= dl;
        const p = pts[i];
        const w = width * (0.85 + 0.3 * hash2(Math.round(p.x), Math.round(p.z), 31));
        const ci = clamp(Math.round(p.z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(p.x / t.cell), 0, t.nx - 1);
        const c = t.snow[ci] > 0.25 ? cSnow : p.chain ? cRock : c0;
        for (const side of [-1, 1]) {
          const x = p.x - dz * w * side, z = p.z + dx * w * side;
          pos.push(x, heightAt(t, x, z) + lift, z);
          nor.push(0, 1, 0);
          cols.push(c.r, c.g, c.b);
        }
        if (i > 0 && !(onBridge[i] && onBridge[i - 1])) {
          const k = base + i * 2;
          idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
        }
      }
    };
    addRoads(t, { pos, nor, cols, idx }, inNear, surf, (x, z) => !!detail && detail.featAt(x, z) === 'bridge');
    for (const tr of t.trails) {
      if (tr.kind !== 'path') continue; // 車道・林道は roadribbon.ts
      let seg: { x: number; z: number; chain?: boolean }[] = [];
      const flush = () => { addStrip(seg, 0.55, cPath, 0.05); seg = []; };
      // 近くの登山道は trail.ts で細かく作る（同じ条件の区間はここでは描かない）
      const det = (i: number) => {
        if (i < 0 || i + 1 >= tr.pts.length) return false;
        const a = tr.pts[i], b = tr.pts[i + 1];
        return Math.min(Math.hypot(a.x - px, a.z - pz), Math.hypot(b.x - px, b.z - pz)) < DETAIL_R && inNear(a.x, a.z, 3) && inNear(b.x, b.z, 3);
      };
      for (let i = 0; i < tr.pts.length; i++) {
        const p = tr.pts[i];
        if (!inNear(p.x, p.z, 3) || onBare(t, p.x, p.z)) { flush(); continue; }
        const dPrev = det(i - 1), dNext = det(i);
        const nxp = tr.pts[i + 1];
        if (dPrev && dNext) { flush(); continue; }
        // 2.5 m ごとに細かく
        seg.push({ x: p.x, z: p.z, chain: p.chain });
        if (dNext) { flush(); continue; }
        if (nxp && inNear(nxp.x, nxp.z, 3)) {
          const d = Math.hypot(nxp.x - p.x, nxp.z - p.z);
          const n = Math.floor(d / 2.5);
          for (let k = 1; k < n; k++) seg.push({ x: p.x + ((nxp.x - p.x) * k) / n, z: p.z + ((nxp.z - p.z) * k) / n, chain: p.chain });
        }
      }
      flush();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.setIndex(idx);
    trailMesh.geometry.dispose();
    addLitter(g, t, 1);
    trailMesh.geometry = g;
  }

  // テントは、時刻で数が変わる（昼はほとんど出払い、夕方に増える）
  let tentList: { near: boolean; x: number; y: number; z: number; ang: number; turn: number; col: THREE.Color }[] = [], tentK = 1;
  function layTents() {
    tents.near.count = tents.far.count = 0;
    for (const q of tentList) if (q.turn < tentK) put(tents, q.near, q.x, q.y, q.z, q.ang, 1, 1, 1, q.col);
  }
  function update(s: GameState, _dt: number, inNear: (x: number, z: number, m?: number) => boolean, surf: (x: number, z: number) => number) {
    const t = s.terrain;
    // 小屋が開いた・閉まった日は、形を作り直す（旅の間に日付をまたいだとき）
    if ((t.doy !== hutDoy || t.season !== hutSe) && openKey(t) !== hutKey) { buildHuts(t); lastCenter.set(-1e9, -1e9); }
    hutDoy = t.doy; hutSe = t.season;
    // 小屋：近景の四角の中なら近景で描く
    for (const h of hutMeshes) {
      const near = inNear(h.hb.x, h.hb.z, h.reach + 2);
      h.mesh.layers.set(near ? LAYER_NEAR : LAYER_FAR);
      for (const c of h.mesh.children) c.layers.set(near ? LAYER_NEAR : LAYER_FAR);
    }
    { const k = Math.round(tentShare(s.clock) * 40) / 40; if (k !== tentK) { tentK = k; if (tentList.length) { layTents(); for (const m of [tents.near, tents.far]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; } } } }
    // 落石
    let n = 0;
    for (const r of s.rocks) {
      if (n >= 200) break;
      q.setFromEuler(new THREE.Euler(r.rx, r.id, r.rz));
      m4.compose(v3.set(r.x, r.y, r.z), q, sc3.set(r.r, r.r * 0.85, r.r));
      fall.setMatrixAt(n++, m4);
    }
    fall.count = n;
    fall.instanceMatrix.needsUpdate = true;
    // 崩落の通行止め
    n = 0;
    for (const c of s.collapses) {
      for (let k = 0; k < 8 && n < 120; k++) {
        const a = (k / 8) * Math.PI * 2;
        const x = c.x + Math.cos(a) * (c.r + 1.5), z = c.z + Math.sin(a) * (c.r + 1.5);
        m4.makeTranslation(x, heightAt(t, x, z), z);
        poles.setMatrixAt(n++, m4);
      }
    }
    poles.count = n;
    poles.instanceMatrix.needsUpdate = true;
    // ルートの目印（これから 150 m 先まで、10 m ごと）
    n = 0;
    const r = s.route;
    if (r && s.auto !== undefined) {
      let acc = 0;
      for (let i = Math.max(1, s.routeIdx); i < r.pts.length && n < 80; i++) {
        const a = r.pts[i - 1], b = r.pts[i];
        acc += Math.hypot(b.x - a.x, b.z - a.z);
        if (acc < 8) continue;
        acc = 0;
        if (!inNear(b.x, b.z, 2)) break;
        if (Math.hypot(b.x - s.player.x, b.z - s.player.z) > 160) break;
        m4.makeTranslation(b.x, surf(b.x, b.z) + 0.12, b.z);
        marks.setMatrixAt(n++, m4);
      }
    }
    marks.count = n;
    marks.instanceMatrix.needsUpdate = true;
    n = 0;
    if (s.detour) {
      for (let i = 0; i < s.detour.length && n < 120; i += 2) {
        const p = s.detour[i];
        m4.makeTranslation(p.x, (inNear(p.x, p.z) ? surf(p.x, p.z) : heightAt(t, p.x, p.z)) + 0.15, p.z);
        detourMarks.setMatrixAt(n++, m4);
      }
    }
    detourMarks.count = n;
    detourMarks.instanceMatrix.needsUpdate = true;
  }

  return {
    group,
    trailMesh: detailMesh,
    stones: [decoStone.near, rocks.near, shelterMesh.near],
    huts: () => hutMeshes,
    hideHut(id) { for (const h of hutMeshes) h.mesh.visible = h.hb.placeId !== id; },
    lastCenter,
    setTerrain(t) { terrain = t; buildHuts(t); lastCenter.set(-1e9, -1e9); },
    rebuild,
    update,
    setNight(k) { glow.value = k; },
    setDensity(k) { if (k !== density) { density = k; lastCenter.set(-1e9, -1e9); } },
    groundY: (x, z) => detail?.groundY(x, z) ?? null,
    featAt: (x, z) => detail?.featAt(x, z) ?? null,
  };
}
