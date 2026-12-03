// v107a：市民マラソンの画面（コース・ランナー全員・沿道の応援・通行止め・先導車と収容車・距離の表示・給水所・折り返しのコーン）。
// - ランナーは sim の marathon.ts のレース（raceField）どおり。描画の時計の時刻から、一人ひとりのコースの上の距離を出して置く。
//   遠くは簡略な人（lodcrowd.ts の lowPersonGeo を読むだけ。1 人 22 三角形）を 1 つのインスタンス描画で全員、近くはカメラに近い人から精細な人（people.ts）で。
//   描く人数は、その時刻にコースの上にいる人数（スタート待ち・走っている人）と同じ。完走した人・収容された人は描かない。
// - 通行止めは sim の closures（先導車の 15 分前に閉め、収容車の 10 分後に開ける）。交わる道の入口に柵とコーンを置き、開いた所から外す。
// - 沿道の応援は、人口と参加者から決めた人数（entrants の spect）を、コースの長さで割った密度で、注視点の近くのコースの両側に（scene の施設の人だかりと同じ仕組み）。
import * as THREE from 'three';
import { Geo } from './geo';
import { People, makeLook, seeded, type Look, type PType } from './people';
import { lowPersonGeo } from './lodcrowd';
import type { GameState } from '../sim/index';
import { W, H, TILE } from '../sim/index';
import { courseOf, raceField, runnerAt, closures, closedAt, pathTable, kmMarks, waterStations, turnPoint, carriageW, sweepDist, leadDist, CATS, CAT_DIST, CAT_NAME, type Course, type Field, type Closure, type Entrants } from '../sim/marathon';
import { popAtStart } from '../sim/dayevents';

/** follow.ts から：いまマラソンを見せているか（追いかけている住民が走っているかを出すため） */
export const RACE_VIEW: { on: boolean; s: GameState | null; hour: number } = { on: false, s: null, hour: 0 };
const NEAR_MAX = 360, STEP = 2;
const SHIRT = [0xf2c230, 0xe86a7a, 0x4fd2ff, 0x7cc36a, 0xff7a2a, 0xf4f4f2, 0x2b5ea8, 0xd02a2a, 0x9a6ad0, 0x2a2c33, 0x3fb8a0, 0xffa0c8];
const hsh = (a: number, b: number) => { let x = Math.imul((a * 2654435761) ^ (b * 40503), 0x85ebca6b) >>> 0; x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35) >>> 0; x ^= x >>> 16; return (x >>> 0) / 4294967296; };

export interface RaceCtx { s: GameState; cm: number; surfY: (x: number, z: number) => number; tx: number; tz: number }
export class RaceFx {
  on = false; s: GameState | null = null; course: Course | null = null; field: Field | null = null; ent: Entrants | null = null; cl: Closure | null = null;
  /** 種目ごとのコースの表（pathTable）と高さ */
  private tab: (Float32Array | null)[] = [null, null, null, null]; private ty: (Float32Array | null)[] = [null, null, null, null]; private thw: (Float32Array | null)[] = [null, null, null, null];
  private far: THREE.InstancedMesh | null = null; near: People; private nearOf = new Int32Array(NEAR_MAX).fill(-1); private looks = new Map<number, Look>();
  private stat: THREE.Mesh | null = null; private bar: THREE.Mesh | null = null; private labels: THREE.Sprite[] = []; private cars: THREE.Mesh[] = [];
  private mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  private surfY: (x: number, z: number) => number = () => 0;
  /** 通行止めの区画（scene の車の経路が避ける）と、変わった回数 */
  closed = new Set<number>(); closedVer = 0; private clKey = -1;
  /** 検査・撮影用：いまコースの上にいる人（待ち・走っている）・描いた人・完走・収容 */
  info = { onCourse: 0, drawn: 0, near: 0, finished: 0, swept: 0, waiting: 0, running: 0, closed: 0, total: 0, spect: 0 };
  /** 住民の番号 → ランナーの番号 */
  byPerson = new Map<number, number>();
  /** 追いかける人の位置（runnerPos） */
  private pos = new Float32Array(0);
  private preview: THREE.Line | null = null; private pvLabels: THREE.Sprite[] = [];
  constructor(private scene: THREE.Scene) { this.near = new People(NEAR_MAX, scene); }

  /** 片付け（大会の画面を消す） */
  clear(): void {
    this.on = false; RACE_VIEW.on = false; this.near.mesh.count = 0; this.nearOf.fill(-1);
    if (this.far) this.far.count = 0;
    for (const m of [this.stat, this.bar]) if (m) { this.scene.remove(m); m.geometry.dispose(); }
    this.stat = this.bar = null; for (const l of this.labels) { this.scene.remove(l); l.material.map?.dispose(); l.material.dispose(); } this.labels = [];
    for (const c of this.cars) c.visible = false;
    if (this.closed.size) { this.closed = new Set(); this.closedVer++; } this.clKey = -1;
  }
  /** 大会の画面を用意する（scene の rebuildLife から、DayFx.build を通して）。戻り値は沿道の応援の人（施設の人だかりに足す） */
  setup(c: RaceCtx, g: Geo): { x: number; z: number; y: number; r: number; ph: number; sp: number; L: Look; wp: number }[] {
    const s = c.s; this.surfY = c.surfY;
    const course = courseOf(s); if (!course.ok) { this.clear(); return []; }
    const pop = popAtStart(s), { f, e } = raceField(s, course, pop);
    const same = this.on && this.field === f && this.course === course;
    this.s = s; this.course = course; this.field = f; this.ent = e; this.cl = closures(course, f); this.on = true; RACE_VIEW.on = true; RACE_VIEW.s = s;
    if (!same) {
      this.looks.clear(); this.nearOf.fill(-1); this.byPerson.clear(); for (let k = 0; k < f.n; k++) if (f.person[k] >= 0) this.byPerson.set(f.person[k], k);
      const wide = new Set(s.wide ?? []);
      for (let ci = 0; ci < 4; ci++) { const cc = course.cats.find(x => x.cat === CATS[ci]); if (!cc || !f.count[ci]) { this.tab[ci] = this.ty[ci] = this.thw[ci] = null; continue; }
        const T = pathTable(cc, STEP), n = T.length / 5, Y = new Float32Array(n), HW = new Float32Array(n);
        for (let i = 0; i < n; i++) { const x = T[i * 5], z = T[i * 5 + 1], t = Math.min(W * H - 1, Math.max(0, Math.floor(z / TILE) * W + Math.floor(x / TILE))); Y[i] = c.surfY(x, z) + 0.2; HW[i] = Math.max(1.6, (carriageW(s, t, wide) || 5) / 2 - 0.8); }
        this.tab[ci] = T; this.ty[ci] = Y; this.thw[ci] = HW; }
      if (this.far) { this.scene.remove(this.far); this.far.dispose(); this.far = null; }
      if (f.n) {
        const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        const geo = lowPersonGeo(), gp = geo.getAttribute('position'), gc = geo.getAttribute('color'); for (let v = 0; v < gp.count; v++) if (gp.getY(v) < 0.5) gc.setXYZ(v, 0.22, 0.22, 0.22); // 足もとを暗く（ランニングパンツ。服の色だけの柱に見えないように。lodcrowd の形はそのまま）
        this.far = new THREE.InstancedMesh(geo, mat, f.n); this.far.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.far.frustumCulled = false; this.far.castShadow = false; this.far.receiveShadow = true;
        const col = new THREE.Color(); for (let k = 0; k < f.n; k++) this.far.setColorAt(k, col.setHex(SHIRT[Math.floor(hsh(f.bib[k], 3) * SHIRT.length)]));
        this.far.count = f.n; this.scene.add(this.far);
      }
      this.pos = new Float32Array(f.n * 3);
      this.buildStatic(c);
    }
    // 沿道の応援：注視点から 380m の内のコースの区画の両側。密度は応援の人数 ÷（コースの区画 × 2 側）、スタート・ゴールと給水所のまわりは 3 倍
    const spots: { x: number; z: number; y: number; r: number; ph: number; sp: number; L: Look; wp: number }[] = [];
    const per = Math.max(1, Math.min(14, e.spect / Math.max(1, course.tiles.length * 2))), crowdT: PType[] = ['parent', 'shopper', 'elderly', 'teen', 'student', 'worker', 'fan', 'shopper'];
    const hx = (course.hub % W + 0.5) * TILE, hz = (Math.floor(course.hub / W) + 0.5) * TILE, wide = new Set(s.wide ?? []);
    let ns = 0;
    for (const t of course.tiles) {
      const x = (t % W + 0.5) * TILE, z = (Math.floor(t / W) + 0.5) * TILE; if (Math.abs(x - c.tx) > 380 || Math.abs(z - c.tz) > 380) continue;
      const hot = Math.hypot(x - hx, z - hz) < 160 ? 3 : 1, hw = (carriageW(s, t, wide) || 5) / 2;
      const ew = !!s.road[t - 1] || !!s.road[t + 1], ns2 = !!s.road[t - W] || !!s.road[t + W], horiz = ew && !ns2 ? true : !ew && ns2 ? false : hsh(t, 1) < 0.5;
      const n = Math.round(per * hot + hsh(t, 2));
      for (let j = 0; j < n; j++) { const side = j % 2 ? 1 : -1, along = (hsh(t * 7 + j, 4) - 0.5) * 26, off = side * (hw + 1.2 + hsh(t * 7 + j, 5) * 2.2), px = horiz ? x + along : x + off, pz = horiz ? z + off : z + along;
        const L = makeLook(crowdT[(t + j) % crowdT.length], seeded(t * 131 + j), c.cm, false); spots.push({ x: px, z: pz, y: c.surfY(px, pz) + 0.2, r: 0.25, ph: hsh(t, j) * 6.28, sp: 0.05, L, wp: hsh(j, t) * 6.28 }); ns++; }
    }
    this.info.spect = ns; void g;
    return spots;
  }
  /** 動かないもの：スタート・ゴールのアーチ、5km ごとの距離の看板、給水所、折り返しのコーン（全部の種目） */
  private buildStatic(c: RaceCtx): void {
    if (this.stat) { this.scene.remove(this.stat); this.stat.geometry.dispose(); this.stat = null; }
    for (const l of this.labels) { this.scene.remove(l); l.material.map?.dispose(); l.material.dispose(); } this.labels = [];
    const course = this.course!, g = new Geo(), s = this.s!, wide = new Set(s.wide ?? []);
    const at = (ci: number, d: number) => { const T = this.tab[ci]!, i = Math.min(T.length / 5 - 1, Math.max(0, Math.round(d / STEP))); return { x: T[i * 5], z: T[i * 5 + 1], dx: T[i * 5 + 2], dz: T[i * 5 + 3] }; };
    // アーチ（会場の区画）
    { const hx = (course.hub % W + 0.5) * TILE, hz = (Math.floor(course.hub / W) + 0.5) * TILE, ci = this.tab.findIndex(Boolean), p = ci >= 0 ? at(ci, 0) : { dx: 1, dz: 0 }, hw = (carriageW(s, course.hub, wide) || 10) / 2 + 1.2;
      g.at(hx, c.surfY(hx, hz), hz, Math.atan2(p.dx, p.dz)); g.box(-hw, 0, 0, 0.8, 7, 0.8, 0xf8f8f8); g.box(hw, 0, 0, 0.8, 7, 0.8, 0xf8f8f8); g.box(0, 6.2, 0, hw * 2 + 0.8, 1.8, 0.7, 0x2b5ea8); g.box(0, 0.02, 0, hw * 2, 0.04, 0.5, 0xf8f8f8);
      this.label(hx, c.surfY(hx, hz) + 10.5, hz, 'スタート・フィニッシュ', '#2b5ea8', 1.3); }
    const full = this.tab[0] ? 0 : this.tab.findIndex(Boolean); if (full < 0) { g.at(0, 0, 0); this.stat = new THREE.Mesh(g.build(), this.mat); this.scene.add(this.stat); return; }
    const cc0 = course.cats.find(x => x.cat === CATS[full])!;
    for (const d of kmMarks(cc0)) { const p = at(full, d), hw = 7.5, x = p.x + p.dz * hw, z = p.z - p.dx * hw; g.at(x, c.surfY(x, z), z, Math.atan2(p.dx, p.dz)); g.box(0, 0, 0, 0.15, 2.6, 0.15, 0xd0d0d0); g.box(0, 2.4, 0, 1.4, 1.0, 0.1, 0xf2c230);
      this.label(x, c.surfY(x, z) + 4.2, z, `${d / 1000}km`, '#c08a00', 0.9); }
    if (cc0.cat === 'full') { const p = at(full, 21097.5), x = p.x + p.dz * 7.5, z = p.z - p.dx * 7.5; this.label(x, c.surfY(x, z) + 4.2, z, '中間点', '#c08a00', 0.9); }
    for (const d of waterStations(cc0)) { const p = at(full, d), hw = 8, x = p.x - p.dz * hw, z = p.z + p.dx * hw; g.at(x, c.surfY(x, z), z, Math.atan2(p.dx, p.dz));
      for (let k = -2; k <= 2; k++) { g.box(0, 0, k * 2.1, 0.8, 0.75, 1.9, 0xf4f4f4); for (let q = 0; q < 4; q++) g.box(0, 0.75, k * 2.1 - 0.6 + q * 0.4, 0.12, 0.14, 0.12, 0x4fa0e0); }
      g.box(0.9, 0, 0, 0.1, 2.4, 0.1, 0xb0b0b0); g.box(0.9, 2.4, 0, 0.1, 0.1, 10, 0x2b88d0); this.label(x, c.surfY(x, z) + 4, z, '給水', '#2b88d0', 0.8); }
    for (const cc of course.cats) { const tp = turnPoint(cc); if (!tp) continue; const [x, z] = tp; g.at(x, c.surfY(x, z), z); g.cyl(0, 0, 0, 0.55, 1.6, 0xff6a1a, 10, undefined, 0.08); g.box(0, 0.6, 0, 0.7, 0.18, 0.7, 0xf8f8f8);
      this.label(x, c.surfY(x, z) + 3.2, z, `${CAT_NAME[cc.cat].replace('マラソン', '')} 折り返し`, '#e05a10', 0.8); }
    g.at(0, 0, 0); this.stat = new THREE.Mesh(g.build(), this.mat); this.stat.castShadow = true; this.stat.receiveShadow = true; this.stat.frustumCulled = false; this.scene.add(this.stat);
  }
  private label(x: number, y: number, z: number, text: string, col: string, sc = 1, list = this.labels): void {
    const cv = document.createElement('canvas'), fs = 44; cv.width = 512; cv.height = 72; const cx = cv.getContext('2d'); if (!cx) return;
    cx.font = `bold ${fs}px sans-serif`; const w = Math.min(500, cx.measureText(text).width + 28); cx.fillStyle = 'rgba(255,255,255,0.92)'; cx.fillRect((512 - w) / 2, 6, w, 60); cx.strokeStyle = col; cx.lineWidth = 5; cx.strokeRect((512 - w) / 2, 6, w, 60);
    cx.fillStyle = col; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(text, 256, 38);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: list !== this.pvLabels, transparent: true })); sp.position.set(x, y, z); sp.scale.set(14 * sc, 14 * sc * 72 / 512, 1); sp.renderOrder = list === this.pvLabels ? 9 : 5; this.scene.add(sp); list.push(sp);
  }
  /** 通行止めの柵とコーン：通行止めの区画で、交わる道の入口（注視点から 1.5km の内） */
  private buildBarriers(tx: number, tz: number): void {
    if (this.bar) { this.scene.remove(this.bar); this.bar.geometry.dispose(); this.bar = null; }
    const s = this.s!; if (!this.closed.size) return; const g = new Geo();
    for (const t of this.closed) { const x = (t % W + 0.5) * TILE, z = (Math.floor(t / W) + 0.5) * TILE; if (Math.abs(x - tx) > 1500 || Math.abs(z - tz) > 1500) continue;
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = t + ox + oz * W, jx = t % W + ox; if (jx < 0 || jx >= W || j < 0 || j >= W * H || !s.road[j] || this.closed.has(j)) continue;
        const bx = x + ox * TILE * 0.55, bz = z + oz * TILE * 0.55, yy = this.surfY(bx, bz); g.at(bx, yy, bz, Math.atan2(ox, oz));
        g.box(0, 0.5, 0, TILE * 0.7, 0.25, 0.12, 0xf2c230); g.box(0, 0.2, 0, TILE * 0.7, 0.15, 0.12, 0x2a2a2a); for (const sx of [-TILE * 0.3, 0, TILE * 0.3]) { g.box(sx, 0, 0.6, 0.3, 0.75, 0.3, 0xff6a1a); g.box(sx, 0.35, 0.6, 0.32, 0.12, 0.32, 0xf8f8f8); } } }
    g.at(0, 0, 0); if (!g.pos.length) return; this.bar = new THREE.Mesh(g.build(), this.mat); this.bar.castShadow = true; this.bar.frustumCulled = false; this.scene.add(this.bar);
  }
  private car(i: number, bus: boolean): THREE.Mesh {
    if (!this.cars[i]) { const g = new Geo(); if (bus) { g.box(0, 0.4, 0, 2.5, 2.7, 10, 0xf4f4f2); g.box(0, 1.6, 0, 2.52, 0.9, 9.6, 0x2a3a4a); g.box(0, 0.4, 0, 2.53, 0.35, 10.02, 0x2e9a50); g.box(0, 3.1, 3.5, 1.8, 0.5, 0.3, 0xf2c230); }
      else { g.box(0, 0.3, 0, 1.8, 1.0, 4.4, 0xf4f4f2); g.box(0, 1.3, -0.3, 1.6, 0.6, 2.4, 0x2a3a4a); g.box(0, 1.9, -0.3, 1.2, 0.25, 0.4, 0xd02a2a); }
      const m = new THREE.Mesh(g.build(), this.mat); m.castShadow = true; this.scene.add(m); this.cars[i] = m; }
    return this.cars[i];
  }
  private m = new THREE.Matrix4(); private tmpV = new THREE.Vector3();
  /** 毎コマ：時刻 hour のランナー全員を置く。cam はカメラの位置（近い人を精細に） */
  tick(hour: number, cam: THREE.Vector3, tx: number, tz: number, cm: number, real: number): void {
    RACE_VIEW.hour = hour;
    if (!this.on || !this.field || !this.course) return;
    const f = this.field, cl = this.cl!;
    // 通行止め（0.01 時ごと）
    const ck = Math.floor(hour * 100); if (ck !== this.clKey) { this.clKey = ck; const nc = closedAt(cl, hour); let diff = nc.size !== this.closed.size; if (!diff) for (const t of nc) if (!this.closed.has(t)) { diff = true; break; } if (diff) { this.closed = nc; this.closedVer++; this.buildBarriers(tx, tz); } }
    this.info.closed = this.closed.size;
    const far = this.far, arr = far ? far.instanceMatrix.array as Float32Array : null, P = this.pos;
    let onC = 0, fin = 0, sw = 0, wait = 0, run = 0, nn = 0; const nr2 = 95 * 95, cx = cam.x, cz = cam.z, cy = cam.y;
    const nearIdx: number[] = [], nearD: number[] = [];
    for (let k = 0; k < f.n; k++) {
      const r = runnerAt(f, k, hour), ci = f.cat[k], T = this.tab[ci], o = k * 16;
      if (!T || r.st >= 2) { if (r.st === 2) fin++; else if (r.st === 3) sw++; if (arr) { arr[o] = 0; arr[o + 5] = 0; arr[o + 10] = 0; } P[k * 3 + 1] = -1e9; continue; }
      const n = T.length / 5, len = CAT_DIST[CATS[ci]]; let d = r.d; if (r.st === 0) { wait++; d = len + d; } else run++;
      const i = Math.min(n - 1, Math.max(0, Math.round(d / STEP))), q = i * 5, dx = T[q + 2], dz = T[q + 3], hw = this.thw[ci]![i];
      const lf = f.lat[k], lat = r.st === 0 ? lf * hw : T[q + 4] ? (0.12 + 0.88 * Math.abs(lf)) * hw * 0.98 : lf * hw * 0.92; // 折り返しの区間は進む向きの左（行きと帰りで道の半分ずつ）
      const x = T[q] - dz * lat, z = T[q + 1] + dx * lat, y = this.ty[ci]![i];
      P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = z; onC++;
      const dd = (x - cx) ** 2 + (z - cz) ** 2 + (y - cy) ** 2;
      if (dd < nr2) { nearIdx.push(k); nearD.push(dd); }
      if (arr) { const yaw = Math.atan2(dx, dz) * (r.st === 0 ? 1 : 1), c = Math.cos(yaw), sn = Math.sin(yaw), sc = f.person[k] >= 0 && CATS[ci] === 'family' && k % 2 === 0 ? 0.7 : 1;
        arr[o] = c * sc; arr[o + 1] = 0; arr[o + 2] = -sn * sc; arr[o + 3] = 0; arr[o + 4] = 0; arr[o + 5] = sc; arr[o + 6] = 0; arr[o + 7] = 0; arr[o + 8] = sn * sc; arr[o + 9] = 0; arr[o + 10] = c * sc; arr[o + 11] = 0; arr[o + 12] = x; arr[o + 13] = y + 0.1; arr[o + 14] = z; arr[o + 15] = 1; }
    }
    // 近い人：カメラに近い順に NEAR_MAX 人まで精細に（その人は遠くの形を消す）
    if (nearIdx.length > NEAR_MAX) { const ord = nearIdx.map((k, j) => j).sort((a, b) => nearD[a] - nearD[b]).slice(0, NEAR_MAX); const ni = ord.map(j => nearIdx[j]); nearIdx.length = 0; nearIdx.push(...ni); }
    let lookDirty = false;
    for (const k of nearIdx) {
      const slot = nn++; if (this.nearOf[slot] !== k) { this.nearOf[slot] = k; let L = this.looks.get(k); if (!L) { L = makeLook('jogger', seeded(f.bib[k]), cm, false); L.shirt = SHIRT[Math.floor(hsh(f.bib[k], 3) * SHIRT.length)]; L.bits = 0; if (CATS[f.cat[k]] === 'family' && f.person[k] >= 0 && k % 2 === 0) L.scale *= 0.7; this.looks.set(k, L); } this.near.setLook(slot, L); lookDirty = true; }
      const L = this.looks.get(k)!, r = runnerAt(f, k, hour), ci = f.cat[k], T = this.tab[ci]!, i = Math.min(T.length / 5 - 1, Math.max(0, Math.round((r.st === 0 ? CAT_DIST[CATS[ci]] + r.d : r.d) / STEP))), yaw = Math.atan2(T[i * 5 + 2], T[i * 5 + 3]);
      const moving = r.st === 1, ph = moving ? real * 2.9 * Math.PI * 2 + hsh(k, 6) * 6.28 : 0;
      this.m.makeRotationY(yaw); this.m.scale(this.tmpV.set(L.scale * L.width, L.scale, L.scale)); this.m.setPosition(P[k * 3], P[k * 3 + 1] + (moving ? (1 - Math.abs(Math.sin(ph))) * 0.06 : 0), P[k * 3 + 2]);
      this.near.mesh.setMatrixAt(slot, this.m); this.near.setPose(slot, ph, moving ? 1.5 : 0.05);
      if (arr) { const o = k * 16; arr[o] = 0; arr[o + 5] = 0; arr[o + 10] = 0; }
    }
    for (let j = nn; j < NEAR_MAX; j++) this.nearOf[j] = -1;
    this.near.mesh.count = nn; if (lookDirty) this.near.commitLooks(); if (nn) this.near.commitPose();
    if (far) far.instanceMatrix.needsUpdate = true;
    // 先導車（フル）と収容車（種目ごと）
    let ic = 0; for (let ci = 0; ci < 4; ci++) { const T = this.tab[ci]; if (!T || !f.count[ci]) continue; const len = CAT_DIST[CATS[ci]];
      for (const [d, bus] of [[leadDist(f, ci, hour), false], [sweepDist(f, ci, hour), true]] as [number, boolean][]) { const mesh = this.car(ic++, bus); const show = hour >= (bus ? f.sweep[ci] : f.gun[ci]) && d > 0 && d < len - 5 && (bus || ci === 0);
        mesh.visible = show; if (!show) continue; const i = Math.min(T.length / 5 - 1, Math.round((bus ? d - 14 : d + 25) / STEP)), q = Math.max(0, i) * 5; mesh.position.set(T[q], this.ty[ci]![Math.max(0, i)] - 0.2, T[q + 1]); mesh.rotation.y = Math.atan2(T[q + 2], T[q + 3]); } }
    for (; ic < this.cars.length; ic++) this.cars[ic].visible = false;
    this.info = { ...this.info, onCourse: onC, drawn: onC, near: nn, finished: fin, swept: sw, waiting: wait, running: run, total: f.n };
  }
  /** 追いかける住民の位置（走っている・並んでいるとき）。なければ null */
  runnerPos(person: number): [number, number, number] | null { const k = this.byPerson.get(person); if (k === undefined || !this.on) return null; const y = this.pos[k * 3 + 1]; return y > -1e8 ? [this.pos[k * 3], y, this.pos[k * 3 + 2]] : null; }

  /** コースの下見（編集の画面から）：コースの線と 5km ごとの距離。null で消す */
  showPreview(course: Course | null, surfY: (x: number, z: number) => number): void {
    if (this.preview) { this.scene.remove(this.preview); this.preview.geometry.dispose(); this.preview = null; }
    for (const l of this.pvLabels) { this.scene.remove(l); l.material.map?.dispose(); l.material.dispose(); } this.pvLabels = [];
    if (!course || !course.cats.length) return;
    const cc = course.cats[0], T = pathTable(cc, 10), pts: number[] = [];
    for (let i = 0; i < T.length; i += 5) pts.push(T[i], surfY(T[i], T[i + 1]) + 2.5, T[i + 1]);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.preview = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xff3a6a, depthTest: false, transparent: true, opacity: 0.95 })); this.preview.renderOrder = 8; this.preview.frustumCulled = false; this.scene.add(this.preview);
    const T2 = pathTable(cc, STEP); for (const d of kmMarks(cc)) { const i = Math.round(d / STEP) * 5; this.label(T2[i], surfY(T2[i], T2[i + 1]) + 12, T2[i + 1], `${d / 1000}km`, '#e0305a', 1.6, this.pvLabels); }
    const hx = (course.hub % W + 0.5) * TILE, hz = (Math.floor(course.hub / W) + 0.5) * TILE; this.label(hx, surfY(hx, hz) + 16, hz, `スタート・ゴール（${course.hubName}）`, '#2b5ea8', 2, this.pvLabels);
    const tp = turnPoint(cc); if (tp) this.label(tp[0], surfY(tp[0], tp[1]) + 12, tp[1], '折り返し', '#e05a10', 1.4, this.pvLabels);
  }
}
