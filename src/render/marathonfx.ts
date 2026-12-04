// v107a：市民マラソンの画面（コース・ランナー全員・沿道の応援・通行止め・先導車と収容車・距離の表示・給水所・折り返しのコーン）。
// - ランナーは sim の marathon.ts のレース（raceField）どおり。描画の時計の時刻から、一人ひとりのコースの上の距離を出して置く。
//   遠くは簡略なランナー（lodcrowd.ts の lowRunnerGeo。1 人 26 三角形：明るいシャツと暗いパンツ・仮装の色）を 1 つのインスタンス描画で全員、
//   近くはカメラに近い人から精細なランナー（people.ts の runnerGeometry：走る格好・ゼッケン・仮装）で。
//   描く人数は、その時刻にコースの上にいる人数（スタート待ち・走っている人）と同じ。収容された人は描かない。完走した人はゴールの先を少し歩いて消える。
// - 通行止めは sim の closures（先導車の 15 分前に閉め、収容車の 10 分後に開ける）。交わる道の入口に柵とコーンを置き、開いた所から外す。
// - 沿道の応援は、人口と参加者から決めた人数（entrants の spect）を、コースの長さで割った密度で、注視点の近くのコースの両側に（scene の施設の人だかりと同じ仕組み）。
// v108：本当の市民マラソンらしく
// - 装い（runwear.ts）：全員が走る格好（シングレット・T シャツ・大会 T シャツ・ランニングパンツ・タイツ・アームスリーブ・明るいシューズ・帽子・ゼッケン）、
//   招待選手は短いユニフォーム、仮装ランナーが 2〜5%（後ろほど多い）。
// - 走り方：速さで脚の回転と振りを変える。遅い人は後半に歩く区間があり、収容車の前の最後の人たちは歩く。給水所では歩いて机の側へ寄る人がいる。
// - まわり：ペースランナー（3:30〜5:00 の風船と札）、車いすの部（号砲の 5 分前）、給水所のボランティアと地面の紙コップ、救護所（AED）、
//   交差点の係（旗）、先導車と時計を積んだ計測車、収容バスとその前の「最後尾」の係、応援の人の旗・ボード・手を振る姿、
//   スタートのブロックの札（A・B・C…）、計測マット、優勝の瞬間のフィニッシュテープ、完走した人のメダルとアルミシート・タオル。
import * as THREE from 'three';
import { Geo } from './geo';
import { People, makeLook, seeded, ACC, type Look, type PType } from './people';
import { lowRunnerGeo, lowRunnerMat } from './lodcrowd';
import { kitOf, kitLook, finisherLook, pacerLook, wheelLook, staffLook, eventTee, VEST, PACER_COL, type Kit } from './runwear';
import type { GameState } from '../sim/index';
import { W, H, TILE } from '../sim/index';
import { courseOf, raceField, runnerAt, closures, closedAt, pathTable, kmMarks, waterStations, turnPoint, carriageW, sweepDist, leadDist, pacers, wheelers, evenAt, CATS, CAT_DIST, CAT_NAME, CAT_TIME, PACE_TARGETS, type Course, type Field, type Closure, type Entrants } from '../sim/marathon';
import { popAtStart } from '../sim/dayevents';

/** follow.ts から：いまマラソンを見せているか（追いかけている住民が走っているかを出すため） */
export const RACE_VIEW: { on: boolean; s: GameState | null; hour: number } = { on: false, s: null, hour: 0 };
const NEAR_MAX = 360, STEP = 2;
/** 完走のあと、ゴールの先を歩いて見える時間（時） */
const FIN_H = 0.1;
const hsh = (a: number, b: number) => { let x = Math.imul((a * 2654435761) ^ (b * 40503), 0x85ebca6b) >>> 0; x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35) >>> 0; x ^= x >>> 16; return (x >>> 0) / 4294967296; };
/** 動き方：0 並んで待つ・1 走る・2 歩く（後半・給水・最後尾）・3 完走して歩く・4 車いす */
const M_WAIT = 0, M_RUN = 1, M_WALK = 2, M_FIN = 3, M_WC = 4;
/** 画面だけの人（ペースランナー・車いすの部・最後尾の係） */
interface Extra { kind: 'pacer' | 'wheel' | 'tail'; ci: number; start: number; T: number; queue: number; lat: number; L: Look; top: number; low: number; j: number }
type Spot = { x: number; z: number; y: number; r: number; ph: number; sp: number; L: Look; wp: number };

export interface RaceCtx { s: GameState; cm: number; surfY: (x: number, z: number) => number; tx: number; tz: number }
export class RaceFx {
  on = false; s: GameState | null = null; course: Course | null = null; field: Field | null = null; ent: Entrants | null = null; cl: Closure | null = null;
  /** 種目ごとのコースの表（pathTable）と高さ・道の半分の幅・給水所の近く（歩いて机へ寄る区間） */
  private tab: (Float32Array | null)[] = [null, null, null, null]; private ty: (Float32Array | null)[] = [null, null, null, null]; private thw: (Float32Array | null)[] = [null, null, null, null]; private wsN: (Uint8Array | null)[] = [null, null, null, null];
  private far: THREE.InstancedMesh | null = null; near: People; private nearOf = new Int32Array(NEAR_MAX).fill(-1); private looks = new Map<number, Look>();
  private stat: THREE.Mesh | null = null; private bar: THREE.Mesh | null = null; private labels: THREE.Sprite[] = []; private cars = new Map<string, THREE.Mesh>();
  private mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  private surfY: (x: number, z: number) => number = () => 0;
  /** 通行止めの区画（scene の車の経路が避ける）と、変わった回数 */
  closed = new Set<number>(); closedVer = 0; private clKey = -1;
  /** 検査・撮影用：いまコースの上にいる人（待ち・走っている）・描いた人・完走・収容・ゴールの先を歩く人・画面だけの人・仮装・歩いている人 */
  info = { onCourse: 0, drawn: 0, near: 0, finished: 0, swept: 0, waiting: 0, running: 0, closed: 0, total: 0, spect: 0, finWalk: 0, extras: 0, costumes: 0, walking: 0, staff: 0 };
  /** 住民の番号 → ランナーの番号 */
  byPerson = new Map<number, number>();
  /** ランナーの装い（v108） */
  kits: Kit[] = []; xs: Extra[] = []; private waves: { gun: number; last: number; len: number }[][] = []; private qOff: number[][] = [];
  /** 追いかける人の位置（runnerPos）・向き・動き方・回転の速さ */
  private pos = new Float32Array(0); private yaw = new Float32Array(0); private mode = new Uint8Array(0); private rate = new Float32Array(0);
  private preview: THREE.Line | null = null; private pvLabels: THREE.Sprite[] = [];
  /** 動く札（ペースランナー・最後尾）・ブロックの札・給水所の紙コップ・フィニッシュテープ・計測車の時計 */
  private dyn: { sp: THREE.Sprite; x: number }[] = []; private blockSp: THREE.Sprite[] = []; private nearSp: THREE.Sprite[] = []; private cups: { m: THREE.Mesh; ci: number; d: number; dense: boolean }[] = []; private tape: THREE.Mesh | null = null; private winner = 0;
  private clock: { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; sp: THREE.Sprite; text: string } | null = null;
  constructor(private scene: THREE.Scene) { this.near = new People(NEAR_MAX, scene, true); }

  /** 片付け（大会の画面を消す） */
  clear(): void {
    this.on = false; RACE_VIEW.on = false; this.near.mesh.count = 0; this.nearOf.fill(-1);
    if (this.far) this.far.count = 0;
    for (const m of [this.stat, this.bar]) if (m) { this.scene.remove(m); m.geometry.dispose(); }
    this.stat = this.bar = null; this.clearLabels();
    for (const c of this.cars.values()) c.visible = false;
    if (this.closed.size) { this.closed = new Set(); this.closedVer++; } this.clKey = -1;
  }
  private clearLabels(): void {
    for (const l of [...this.labels, ...this.dyn.map(d => d.sp), ...this.blockSp, ...this.nearSp]) { this.scene.remove(l); l.material.map?.dispose(); l.material.dispose(); } this.labels = []; this.dyn = []; this.blockSp = []; this.nearSp = [];
    for (const c of this.cups) { this.scene.remove(c.m); c.m.geometry.dispose(); } this.cups = [];
    if (this.tape) { this.scene.remove(this.tape); this.tape.geometry.dispose(); this.tape = null; }
  }
  /** 大会の画面を用意する（scene の rebuildLife から、DayFx.build を通して）。戻り値は沿道の応援・係の人（施設の人だかりに足す） */
  setup(c: RaceCtx, g: Geo): Spot[] {
    const s = c.s; this.surfY = c.surfY;
    const course = courseOf(s); if (!course.ok) { this.clear(); return []; }
    const pop = popAtStart(s), { f, e } = raceField(s, course, pop);
    const same = this.on && this.field === f && this.course === course;
    this.s = s; this.course = course; this.field = f; this.ent = e; this.cl = closures(course, f); this.on = true; RACE_VIEW.on = true; RACE_VIEW.s = s;
    const wide = new Set(s.wide ?? []);
    if (!same) {
      this.looks.clear(); this.nearOf.fill(-1); this.byPerson.clear(); for (let k = 0; k < f.n; k++) if (f.person[k] >= 0) this.byPerson.set(f.person[k], k);
      for (let ci = 0; ci < 4; ci++) { const cc = course.cats.find(x => x.cat === CATS[ci]); if (!cc || !f.count[ci]) { this.tab[ci] = this.ty[ci] = this.thw[ci] = this.wsN[ci] = null; continue; }
        const T = pathTable(cc, STEP), n = T.length / 5, Y = new Float32Array(n), HW = new Float32Array(n), WS = new Uint8Array(n);
        for (let i = 0; i < n; i++) { const x = T[i * 5], z = T[i * 5 + 1], t = Math.min(W * H - 1, Math.max(0, Math.floor(z / TILE) * W + Math.floor(x / TILE))); Y[i] = c.surfY(x, z) + 0.2; HW[i] = Math.max(1.6, (carriageW(s, t, wide) || 5) / 2 - 0.8); }
        for (const d of waterStations(cc)) for (let i = Math.max(0, Math.round((d - 14) / STEP)); i < Math.min(n, Math.round((d + 34) / STEP)); i++) WS[i] = 1; // 給水所の手前 14m〜先 34m
        this.tab[ci] = T; this.ty[ci] = Y; this.thw[ci] = HW; this.wsN[ci] = WS; }
      // 装い（ゼッケンと街の seed で決まる）と、画面だけの人（ペースランナー・車いすの部・最後尾の係）
      const tee = eventTee(s.seed, Math.floor(s.month / 12)); this.kits = new Array(f.n);
      let nc = 0; for (let k = 0; k < f.n; k++) { const K = kitOf(f, k, s.seed, tee, CATS[f.cat[k]] === 'family' && f.person[k] >= 0 && k % 2 === 0); this.kits[k] = K; if (K.costume) nc++; }
      this.info.costumes = nc;
      this.xs = [];
      for (const p of pacers(f)) this.xs.push({ kind: 'pacer', ci: 0, start: p.start, T: p.target, queue: p.queue, lat: p.lat, L: pacerLook(p.j, this.xs.length, s.seed), top: PACER_COL[p.j], low: 0x16161a, j: p.j });
      for (const w of wheelers(f, s.seed)) this.xs.push({ kind: 'wheel', ci: 0, start: w.start, T: w.T, queue: 0.5 + w.j * 1.4, lat: w.lat, L: wheelLook(w.j, s.seed), top: 0xe0302a, low: 0x2a2c33, j: w.j });
      for (let ci = 0; ci < 4; ci++) if (this.tab[ci]) this.xs.push({ kind: 'tail', ci, start: 0, T: 0, queue: 0, lat: -0.3, L: staffLook(ci, VEST.staff, s.seed), top: VEST.staff, low: 0x2a2c33, j: ci });
      const N = f.n + this.xs.length;
      if (this.far) { this.scene.remove(this.far); this.far.geometry.dispose(); (this.far.material as THREE.Material).dispose(); this.far.dispose(); this.far = null; }
      if (N) {
        const geo = lowRunnerGeo(), low = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); geo.setAttribute('aLow', low);
        this.far = new THREE.InstancedMesh(geo, lowRunnerMat(), N); this.far.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.far.frustumCulled = false; this.far.castShadow = false; this.far.receiveShadow = true;
        const col = new THREE.Color();
        for (let k = 0; k < N; k++) { const top = k < f.n ? this.kits[k].farTop : this.xs[k - f.n].top, lo = k < f.n ? this.kits[k].farLow : this.xs[k - f.n].low;
          this.far.setColorAt(k, col.setHex(top)); col.setHex(lo); low.setXYZ(k, col.r, col.g, col.b); }
        this.far.count = N; this.scene.add(this.far);
      }
      // ウェーブごとの列（並ぶ長さ・号砲・最後の人が線を越える時刻）。sim の並ぶ位置はウェーブの中の位置なので、画面では前のウェーブ・前の種目のまだ出ていない分だけ後ろに並べる
      this.waves = []; for (let ci = 0; ci < 4; ci++) { const L: { gun: number; last: number; len: number }[] = []; for (let k = 0; k < f.n; k++) { if (f.cat[k] !== ci) continue; const w = f.wave[k]; while (L.length <= w) L.push({ gun: f.gun[ci] + L.length / 6, last: f.gun[ci] + L.length / 6, len: 0 }); L[w].last = Math.max(L[w].last, f.start[k]); L[w].len = Math.max(L[w].len, f.queue[k] + 0.75); } this.waves.push(L); }
      this.pos = new Float32Array(N * 3).fill(-1e9); this.yaw = new Float32Array(N); this.mode = new Uint8Array(N); this.rate = new Float32Array(N);
      this.winner = 99; { const ci0 = this.tab.findIndex(Boolean); for (let k = 0; k < f.n; k++) if (f.cat[k] === ci0) this.winner = Math.min(this.winner, f.start[k] + f.T[k] / 3600); }
      this.buildStatic(c);
    }
    // 沿道の応援：注視点から 380m の内のコースの区画の両側。密度は応援の人数 ÷（コースの区画 × 2 側）、スタート・ゴールのまわりは 3 倍、給水所のまわりは 2 倍
    const spots: Spot[] = [];
    const per = Math.max(1, Math.min(14, e.spect / Math.max(1, course.tiles.length * 2))), crowdT: PType[] = ['parent', 'shopper', 'elderly', 'teen', 'student', 'worker', 'fan', 'shopper'];
    const hx = (course.hub % W + 0.5) * TILE, hz = (Math.floor(course.hub / W) + 0.5) * TILE;
    const wsPts = this.stations().map(o => [o.x, o.z]);
    const FLAG = [0xd02a2a, 0xf4f4f2, 0x2b5ea8, 0xf2c230, 0xff4f7a, 0x2ea84a], BOARD = [0xffe14a, 0xff7ab8, 0x4fd2ff, 0xf4f4f2, 0x8ae05a, 0xff9a3a];
    const onCourse = new Set(course.tiles); let ns = 0, nst = 0;
    const staff = (x: number, z: number, vest: number, k: number, bits = 0, acc = 0xf2c230, r = 0.15): void => { const L = makeLook('worker', seeded(k * 977 + 31), c.cm, false); L.bits = bits; L.shirt = vest; L.pants = 0x2a2c33; L.acc = acc; L.speed = 0.6; spots.push({ x, z, y: c.surfY(x, z) + 0.2, r, ph: hsh(k, 7) * 6.28, sp: 0.04, L, wp: hsh(k, 8) * 6.28 }); nst++; };
    for (const t of course.tiles) {
      const x = (t % W + 0.5) * TILE, z = (Math.floor(t / W) + 0.5) * TILE; if (Math.abs(x - c.tx) > 380 || Math.abs(z - c.tz) > 380) continue;
      const hot = Math.hypot(x - hx, z - hz) < 160 ? 3 : wsPts.some(p => Math.hypot(x - p[0], z - p[1]) < 60) ? 2 : 1, hw = (carriageW(s, t, wide) || 5) / 2;
      const ew = !!s.road[t - 1] || !!s.road[t + 1], ns2 = !!s.road[t - W] || !!s.road[t + W], horiz = ew && !ns2 ? true : !ew && ns2 ? false : hsh(t, 1) < 0.5;
      const n = Math.round(per * hot + hsh(t, 2));
      for (let j = 0; j < n; j++) { const side = j % 2 ? 1 : -1, along = (hsh(t * 7 + j, 4) - 0.5) * 26, off = side * (hw + 1.2 + hsh(t * 7 + j, 5) * 2.2), px = horiz ? x + along : x + off, pz = horiz ? z + off : z + along;
        const L = makeLook(crowdT[(t + j) % crowdT.length], seeded(t * 131 + j), c.cm, false), u = hsh(t * 13 + j, 6);
        if (!(L.bits & ACC.stroller)) { // v108：応援の身ぶり（手を振る・小旗・ボード）
          if (u < 0.36) { L.bits = (L.bits & ~(ACC.phone | ACC.umbrella | ACC.cane)) | ACC.cheer; if (hsh(t, j + 9) < 0.4) { L.bits |= ACC.flag; L.acc = FLAG[(t + j) % FLAG.length]; } }
          else if (u < 0.52) { L.bits = (L.bits & ~(ACC.phone | ACC.umbrella | ACC.cane | ACC.handbag | ACC.shopBag)) | ACC.flag; L.acc = FLAG[(t * 3 + j) % FLAG.length]; }
          else if (u < 0.6) { L.bits = (L.bits & ~(ACC.phone | ACC.umbrella | ACC.cane | ACC.handbag | ACC.shopBag)) | ACC.sign; L.acc = BOARD[(t + j * 5) % BOARD.length]; } }
        spots.push({ x: px, z: pz, y: c.surfY(px, pz) + 0.2, r: 0.25, ph: hsh(t, j) * 6.28, sp: 0.05, L, wp: hsh(j, t) * 6.28 }); ns++; }
      // 交差点の係（旗を持つ）：交わる道の入口の角に
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const jt = t + ox + oz * W, jx = t % W + ox; if (jx < 0 || jx >= W || jt < 0 || jt >= W * H || !s.road[jt] || onCourse.has(jt) || nst > 140) continue;
        const bx = x + ox * TILE * 0.42 + oz * (hw + 1.4), bz = z + oz * TILE * 0.42 + ox * (hw + 1.4); staff(bx, bz, VEST.marshal, t * 4 + ox + 2 * oz + 9, ACC.flag, 0xf2c230, 0.05); }
    }
    // 給水所のボランティア（机の後ろ）・救護所の係・スタートのブロックの札を持つ係・フィニッシュテープを持つ係
    for (const o of this.stations()) { if (Math.abs(o.x - c.tx) > 400 || Math.abs(o.z - c.tz) > 400) continue;
      for (let q = 0; q < 7; q++) { const a = (q - 3) * 1.6, back = o.off + 1.3 + hsh(q, o.i) * 0.6; staff(o.cx - o.dz * back + o.dx * a, o.cz + o.dx * back + o.dz * a, VEST.volunteer, o.i * 31 + q, 0, 0xf2c230, 0.12); } }
    for (const o of this.aids()) { if (Math.abs(o.x - c.tx) > 400 || Math.abs(o.z - c.tz) > 400) continue; for (let q = 0; q < 2; q++) staff(o.x + o.dx * (q * 2 - 1) * 1.4 + o.dz * 2.4, o.z + o.dz * (q * 2 - 1) * 1.4 - o.dx * 2.4, VEST.aid, o.i * 17 + q); }
    for (const b of this.blocks()) if (Math.abs(b.x - c.tx) < 400 && Math.abs(b.z - c.tz) < 400) staff(b.x, b.z, VEST.volunteer, 700 + b.i, ACC.sign, 0xf4f4f2, 0.02);
    { const ci0 = this.tab.findIndex(Boolean); if (ci0 >= 0) { const T = this.tab[ci0]!, hw = this.thw[ci0]![0] + 0.8, dx = T[2], dz = T[3]; for (const sd of [-1, 1]) staff(T[0] - dz * hw * sd * 1.08, T[1] + dx * hw * sd * 1.08, VEST.staff, 800 + sd, 0, 0xf2c230, 0.02); } }
    this.info.spect = ns; this.info.staff = nst; void g;
    return spots;
  }
  /** 給水所（フルの、なければ一番長い種目のコース）：位置・道の向き・机の中心 */
  private stations(): { i: number; d: number; off: number; x: number; z: number; cx: number; cz: number; dx: number; dz: number }[] {
    const full = this.tab[0] ? 0 : this.tab.findIndex(Boolean); if (full < 0 || !this.course) return [];
    const cc = this.course.cats.find(x => x.cat === CATS[full])!, T = this.tab[full]!;
    return waterStations(cc).map((d, i) => { const q = Math.min(T.length / 5 - 1, Math.round(d / STEP)) * 5, dx = T[q + 2], dz = T[q + 3]; const off = Math.min(8, this.thw[full]![q / 5] + 0.8 + 0.7); return { i, d, off, x: T[q] - dz * off, z: T[q + 1] + dx * off, cx: T[q], cz: T[q + 1], dx, dz }; }); // 机は歩道の車道側（道に寄せる）
  }
  /** 救護所：会場のそばと、フルの 10km ごと（給水所の反対の側） */
  private aids(): { i: number; x: number; z: number; dx: number; dz: number }[] {
    const full = this.tab[0] ? 0 : this.tab.findIndex(Boolean); if (full < 0 || !this.course) return [];
    const T = this.tab[full]!, n = T.length / 5, out: { i: number; x: number; z: number; dx: number; dz: number }[] = [];
    const ds = [Math.min(n - 1, 40 / STEP) * STEP]; for (let d = 10000; d < CAT_DIST[CATS[full]] - 1000; d += 10000) ds.push(d);
    ds.forEach((d, i) => { const q = Math.min(n - 1, Math.round(d / STEP)) * 5, dx = T[q + 2], dz = T[q + 3], hw = this.thw[full]![q / 5] + 0.8 + 4.5; out.push({ i, x: T[q] + dz * hw, z: T[q + 1] - dx * hw, dx, dz }); });
    return out;
  }
  /** スタートのブロック（A・B・C…）：最初の種目の並ぶ列を 45m ごとに分け、その先頭の歩道に札を持つ係 */
  private blocks(): { i: number; x: number; z: number; letter: string; ci: number }[] {
    const f = this.field, ci = this.tab.findIndex(Boolean); if (!f || ci < 0) return [];
    const mq = (this.waves[ci] ?? []).reduce((a, w) => a + w.len, 0); // 号砲の前の列の長さ（全部のウェーブ）
    const T = this.tab[ci]!, n = T.length / 5, len = CAT_DIST[CATS[ci]], out: { i: number; x: number; z: number; letter: string; ci: number }[] = [];
    for (let b = 0; b < Math.min(8, Math.ceil(mq / 45)); b++) { const i = Math.min(n - 1, Math.max(0, Math.round((len - (b * 45 + 2)) / STEP))), q = i * 5, hw = this.thw[ci]![i] + 0.8 + 0.6, side = b % 2 ? 1 : -1;
      out.push({ i: b, x: T[q] - T[q + 3] * hw * side, z: T[q + 1] + T[q + 2] * hw * side, letter: 'ABCDEFGH'[b], ci }); }
    return out;
  }
  /** 動かないもの：スタート・ゴールのアーチ、計測マット、5km ごとの距離の看板、給水所と紙コップ、救護所、折り返しのコーン、応援の横断幕、ブロックの札 */
  private buildStatic(c: RaceCtx): void {
    if (this.stat) { this.scene.remove(this.stat); this.stat.geometry.dispose(); this.stat = null; }
    this.clearLabels();
    const course = this.course!, g = new Geo(), s = this.s!, wide = new Set(s.wide ?? []);
    const at = (ci: number, d: number) => { const T = this.tab[ci]!, i = Math.min(T.length / 5 - 1, Math.max(0, Math.round(d / STEP))); return { x: T[i * 5], z: T[i * 5 + 1], dx: T[i * 5 + 2], dz: T[i * 5 + 3], hw: this.thw[ci]![i] + 0.8 }; };
    const mat = (ci: number, d: number, col = 0x1f3a8a) => { const p = at(ci, d); g.at(p.x, c.surfY(p.x, p.z) + 0.2, p.z, Math.atan2(p.dx, p.dz)); g.box(0, 0.0, 0, p.hw * 2, 0.035, 1.6, col); g.box(0, 0.035, 0, p.hw * 2, 0.01, 0.12, 0xf2c230); }; // 計測マット（道幅いっぱい）
    // アーチ（会場の区画）
    { const hx = (course.hub % W + 0.5) * TILE, hz = (Math.floor(course.hub / W) + 0.5) * TILE, ci = this.tab.findIndex(Boolean), p = ci >= 0 ? at(ci, 0) : { dx: 1, dz: 0 }, hw = (carriageW(s, course.hub, wide) || 10) / 2 + 1.2;
      g.at(hx, c.surfY(hx, hz), hz, Math.atan2(p.dx, p.dz)); g.box(-hw, 0, 0, 0.8, 7, 0.8, 0xf8f8f8); g.box(hw, 0, 0, 0.8, 7, 0.8, 0xf8f8f8); g.box(0, 6.2, 0, hw * 2 + 0.8, 1.8, 0.7, 0x2b5ea8); g.box(0, 0.02, 0, hw * 2, 0.04, 0.5, 0xf8f8f8);
      g.box(-hw, 6.5, 0.36, 1.2, 1.0, 0.05, 0x1a1a1a); g.box(hw, 6.5, 0.36, 1.2, 1.0, 0.05, 0x1a1a1a); // アーチの時計
      this.label(hx, c.surfY(hx, hz) + 10.5, hz, 'スタート・フィニッシュ', '#2b5ea8', 1.3);
      if (ci >= 0) { mat(ci, 0); mat(ci, 4); this.label(hx, c.surfY(hx, hz) + 1.6, hz, '計測マット', '#1f3a8a', 0.45, this.nearSp); }
      // 応援の横断幕（会場の手前の歩道）
      if (ci >= 0) { const len = CAT_DIST[CATS[ci]]; for (const [d, sd, txt] of [[len - 30, 1, 'がんばれ！ランナー'], [len - 70, -1, 'ゴールまであと少し！'], [60, 1, 'いってらっしゃい！']] as [number, number, string][]) { const q = at(ci, d), off = q.hw + 2.6, x = q.x - q.dz * off * sd, z = q.z + q.dx * off * sd, y = c.surfY(x, z);
        g.at(x, y, z, Math.atan2(q.dx, q.dz) + Math.PI / 2); g.box(-2.6, 0, 0, 0.1, 2.4, 0.1, 0xb0b0b0); g.box(2.6, 0, 0, 0.1, 2.4, 0.1, 0xb0b0b0); g.box(0, 1.4, 0, 5.4, 0.9, 0.05, sd > 0 ? 0xffe14a : 0xff7ab8); this.label(x, y + 1.85, z, txt, sd > 0 ? '#c0302a' : '#2b5ea8', 0.5, this.nearSp); } }
    }
    const full = this.tab[0] ? 0 : this.tab.findIndex(Boolean); if (full < 0) { g.at(0, 0, 0); this.stat = new THREE.Mesh(g.build(), this.mat); this.scene.add(this.stat); return; }
    const cc0 = course.cats.find(x => x.cat === CATS[full])!;
    for (const d of kmMarks(cc0)) { const p = at(full, d), hw = 7.5, x = p.x + p.dz * hw, z = p.z - p.dx * hw; g.at(x, c.surfY(x, z), z, Math.atan2(p.dx, p.dz)); g.box(0, 0, 0, 0.15, 2.6, 0.15, 0xd0d0d0); g.box(0, 2.4, 0, 1.4, 1.0, 0.1, 0xf2c230);
      this.label(x, c.surfY(x, z) + 4.2, z, `${d / 1000}km`, '#c08a00', 0.9); mat(full, d); }
    if (cc0.cat === 'full') { const p = at(full, 21097.5), x = p.x + p.dz * 7.5, z = p.z - p.dx * 7.5; this.label(x, c.surfY(x, z) + 4.2, z, '中間点', '#c08a00', 0.9); }
    for (const o of this.stations()) { const x = o.x, z = o.z; g.at(x, c.surfY(x, z), z, Math.atan2(o.dx, o.dz));
      for (let k = -2; k <= 2; k++) { g.box(0, 0, k * 2.1, 0.8, 0.75, 1.9, 0xf4f4f4); for (let q = 0; q < 8; q++) g.box(-0.2 + (q % 2) * 0.4, 0.75, k * 2.1 - 0.75 + (q >> 1) * 0.5, 0.11, 0.13, 0.11, q % 3 ? 0xf8f8f8 : 0x4fa0e0); } // 机と紙コップ
      for (const k of [-1, 1]) { g.box(-1.2, 0, k * 3.2, 0.5, 0.55, 0.5, 0x3a7ad0); g.box(-1.2, 0, k * 3.2 + 0.6, 0.5, 0.55, 0.5, 0x3a7ad0); } // 水の箱
      g.box(0.9, 0, 0, 0.1, 2.4, 0.1, 0xb0b0b0); g.box(0.9, 2.4, 0, 0.1, 0.1, 10, 0x2b88d0); this.label(x, c.surfY(x, z) + 4, z, '給水', '#2b88d0', 0.8);
      // 地面の紙コップ：先頭が通ったら少し、集団の中ほどが通ったら多く（収容車が通って 10 分で片付ける）
      for (const dense of [false, true]) { const cg = new Geo(), n = dense ? 70 : 22;
        for (let q = 0; q < n; q++) { const u = hsh(o.i * 131 + q, dense ? 2 : 1), p = at(full, o.d - 4 + u * 48), lat = (0.25 + 0.75 * hsh(q, o.i + 40)) * p.hw * 0.95, px = p.x - p.dz * lat, pz = p.z + p.dx * lat;
          cg.at(px, c.surfY(px, pz) + 0.2, pz, hsh(q, 3) * 6.28); if (hsh(q, 5) < 0.6) cg.box(0, 0, 0, 0.1, 0.035, 0.12, q % 4 ? 0xf8f8f8 : 0x4fa0e0); else cg.box(0, 0, 0, 0.08, 0.1, 0.08, q % 4 ? 0xf8f8f8 : 0x4fa0e0); }
        cg.at(0, 0, 0); const m = new THREE.Mesh(cg.build(), this.mat); m.visible = false; m.frustumCulled = false; this.scene.add(m); this.cups.push({ m, ci: full, d: o.d, dense }); } }
    for (const o of this.aids()) { const y = c.surfY(o.x, o.z); g.at(o.x, y, o.z, Math.atan2(o.dx, o.dz)); for (const [sx, sz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) g.box(sx, 0, sz, 0.09, 2.3, 0.09, 0xd0d0d0);
      g.box(0, 2.3, 0, 3.6, 0.12, 3.6, 0xf8f8f8); g.gable(0, 2.42, 0, 3.6, 3.6, 0.5, 0xf8f8f8, 'x', 0xf8f8f8, 0.1); g.box(-1.85, 1.2, 0, 0.05, 0.7, 0.22, 0xd82a2a); g.box(-1.85, 1.44, 0, 0.05, 0.22, 0.7, 0xd82a2a); // 白いテントと赤十字
      g.box(-1.6, 0, 1.1, 0.5, 0.75, 1.6, 0xf4f4f4); g.box(1.2, 0, -1.2, 0.35, 0.45, 0.25, 0xe03030); // 机・AED の箱
      this.label(o.x, y + 3.6, o.z, '救護', '#d82a2a', 0.7, this.nearSp); this.label(o.x, y + 2.75, o.z, 'AED', '#d82a2a', 0.45, this.nearSp); }
    for (const cc of course.cats) { const tp = turnPoint(cc); if (!tp) continue; const [x, z] = tp; g.at(x, c.surfY(x, z), z); g.cyl(0, 0, 0, 0.55, 1.6, 0xff6a1a, 10, undefined, 0.08); g.box(0, 0.6, 0, 0.7, 0.18, 0.7, 0xf8f8f8);
      this.label(x, c.surfY(x, z) + 3.2, z, `${CAT_NAME[cc.cat].replace('マラソン', '')} 折り返し`, '#e05a10', 0.8); }
    // ブロックの札（係が持つボードの上に）
    for (const b of this.blocks()) { this.label(b.x, c.surfY(b.x, b.z) + 2.7, b.z, `${b.letter}ブロック`, '#2b5ea8', 0.55, this.blockSp); }
    // 動く札：ペースランナー（組の 1 人目）と最後尾
    const f = this.field!; const seen = new Set<number>();
    this.xs.forEach((x, j) => { if (x.kind === 'pacer' && !seen.has(x.j)) { seen.add(x.j); const h = PACE_TARGETS[x.j], t = `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`; this.dynLabel(`ペース ${t}`, '#' + PACER_COL[x.j].toString(16).padStart(6, '0'), 0.55, f.n + j); }
      if (x.kind === 'tail') this.dynLabel('最後尾', '#2b5ea8', 0.5, f.n + j); });
    // フィニッシュテープ（優勝の人が切るまで）
    { const ci = this.tab.findIndex(Boolean), p = at(ci, 0), tg = new Geo(); tg.at(p.x, c.surfY(p.x, p.z) + 0.2, p.z, Math.atan2(p.dx, p.dz)); tg.box(0, 1.15, -0.6, p.hw * 2 + 2, 0.08, 0.02, 0xd82a2a); tg.box(0, 1.23, -0.6, p.hw * 2 + 2, 0.03, 0.02, 0xf8f8f8); tg.at(0, 0, 0);
      this.tape = new THREE.Mesh(tg.build(), this.mat); this.tape.visible = false; this.tape.frustumCulled = false; this.scene.add(this.tape); }
    g.at(0, 0, 0); this.stat = new THREE.Mesh(g.build(), this.mat); this.stat.castShadow = true; this.stat.receiveShadow = true; this.stat.frustumCulled = false; this.scene.add(this.stat);
  }
  private sprite(text: string, col: string, sc: number, depth = true): THREE.Sprite | null {
    const cv = document.createElement('canvas'), fs = 44; cv.width = 512; cv.height = 72; const cx = cv.getContext('2d'); if (!cx) return null;
    cx.font = `bold ${fs}px sans-serif`; const w = Math.min(500, cx.measureText(text).width + 28); cx.fillStyle = 'rgba(255,255,255,0.92)'; cx.fillRect((512 - w) / 2, 6, w, 60); cx.strokeStyle = col; cx.lineWidth = 5; cx.strokeRect((512 - w) / 2, 6, w, 60);
    cx.fillStyle = col; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(text, 256, 38);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: depth, transparent: true })); sp.scale.set(14 * sc, 14 * sc * 72 / 512, 1); return sp;
  }
  private label(x: number, y: number, z: number, text: string, col: string, sc = 1, list = this.labels): void {
    const sp = this.sprite(text, col, sc, list !== this.pvLabels); if (!sp) return; sp.position.set(x, y, z); sp.renderOrder = list === this.pvLabels ? 9 : 5; this.scene.add(sp); list.push(sp);
  }
  private dynLabel(text: string, col: string, sc: number, k: number): void { const sp = this.sprite(text, col, sc); if (!sp) return; sp.visible = false; sp.renderOrder = 5; this.scene.add(sp); this.dyn.push({ sp, x: k }); }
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
  /** 車：先導車（赤い灯）・計測車（屋根に時計）・収容バス（「収容バス」の札） */
  private car(key: string, kind: 'lead' | 'clock' | 'bus'): THREE.Mesh {
    let m = this.cars.get(key);
    if (!m) { const g = new Geo();
      if (kind === 'bus') { g.box(0, 0.4, 0, 2.5, 2.7, 10, 0xf4f4f2); g.box(0, 1.6, 0, 2.52, 0.9, 9.6, 0x2a3a4a); g.box(0, 0.4, 0, 2.53, 0.35, 10.02, 0x2e9a50); g.box(0, 3.1, 3.5, 1.8, 0.5, 0.3, 0xf2c230); }
      else { g.box(0, 0.3, 0, 1.8, 1.0, 4.4, 0xf4f4f2); g.box(0, 1.3, -0.3, 1.6, 0.6, 2.4, 0x2a3a4a); if (kind === 'lead') g.box(0, 1.9, -0.3, 1.2, 0.25, 0.4, 0xd02a2a); else { g.box(0, 1.9, -0.6, 1.5, 0.75, 0.25, 0x16161a); g.box(0, 2.0, -0.74, 1.3, 0.5, 0.02, 0xf2c230); } }
      m = new THREE.Mesh(g.build(), this.mat); m.castShadow = true; this.scene.add(m); this.cars.set(key, m);
      const txt = kind === 'bus' ? '収容バス' : kind === 'lead' ? '先導車' : '';
      if (txt) { const sp = this.sprite(txt, kind === 'bus' ? '#2e9a50' : '#d02a2a', 0.5); if (sp) { sp.position.set(0, kind === 'bus' ? 4.6 : 3.2, 0); m.add(sp); } }
      else if (typeof document !== 'undefined') { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const tex = new THREE.CanvasTexture(cv), sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true })); sp.scale.set(4.2, 1.05, 1); sp.position.set(0, 3.3, 0); sp.renderOrder = 6; m.add(sp); this.clock = { cv, tex, sp, text: '' }; } }
    return m;
  }
  private setClock(sec: number): void {
    const c = this.clock; if (!c) return; const t = `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}:${String(Math.floor(sec) % 60).padStart(2, '0')}`; if (t === c.text) return; c.text = t;
    const x = c.cv.getContext('2d'); if (!x) return; x.fillStyle = '#111'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#ffd23a'; x.font = 'bold 50px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 128, 34); c.tex.needsUpdate = true;
  }
  private m = new THREE.Matrix4(); private tmpV = new THREE.Vector3();
  /** 毎コマ：時刻 hour のランナー全員を置く。cam はカメラの位置（近い人を精細に） */
  tick(hour: number, cam: THREE.Vector3, tx: number, tz: number, cm: number, real: number): void {
    RACE_VIEW.hour = hour;
    if (!this.on || !this.field || !this.course) return;
    const f = this.field, cl = this.cl!, xs = this.xs, N = f.n + xs.length;
    // 通行止め（0.01 時ごと）
    const ck = Math.floor(hour * 100); if (ck !== this.clKey) { this.clKey = ck; const nc = closedAt(cl, hour); let diff = nc.size !== this.closed.size; if (!diff) for (const t of nc) if (!this.closed.has(t)) { diff = true; break; } if (diff) { this.closed = nc; this.closedVer++; this.buildBarriers(tx, tz); } }
    this.info.closed = this.closed.size;
    const far = this.far, arr = far ? far.instanceMatrix.array as Float32Array : null, P = this.pos, YW = this.yaw, MD = this.mode, RT = this.rate;
    let onC = 0, fin = 0, sw = 0, wait = 0, run = 0, nn = 0, fw = 0, ex = 0, wk = 0; const nr2 = 95 * 95, cx = cam.x, cz = cam.z, cy = cam.y;
    const nearIdx: number[] = [], nearD: number[] = [];
    const sweep = [0, 1, 2, 3].map(ci => this.tab[ci] ? sweepDist(f, ci, hour) : 0);
    // 並ぶ列の後ろへのずれ：前のウェーブ（前の種目）のまだ線を越えていない分の長さ
    { let acc = 0; this.qOff = this.waves.map(L => L.map(w => { const o = acc; const rem = hour <= w.gun ? 1 : hour >= w.last ? 0 : (w.last - hour) / Math.max(1e-6, w.last - w.gun); acc += w.len * rem; return o; })); }
    const hide = (k: number) => { if (arr) arr.fill(0, k * 16, k * 16 + 11); P[k * 3 + 1] = -1e9; }; // 回転の成分も 0 に（対角だけだと向きによって平たい六角形が地面に残る）
    const put = (k: number, ci: number, d: number, lat: number, md: number, rate: number, sc = 1) => {
      const T = this.tab[ci]!, n = T.length / 5, u = Math.min(n - 1, Math.max(0, d / STEP)), i = Math.min(n - 2, Math.floor(u)), fr = Math.max(0, Math.min(1, u - i)), q = i * 5, dx = T[q + 2], dz = T[q + 3]; // 表の 2m の間をなめらかに（並ぶ列が 2m ごとに固まらないように）
      const x = T[q] + (T[q + 5] - T[q]) * fr - dz * lat, z = T[q + 1] + (T[q + 6] - T[q + 1]) * fr + dx * lat, y = this.ty[ci]![i] + (this.ty[ci]![i + 1] - this.ty[ci]![i]) * fr, yaw = Math.atan2(dx, dz);
      P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = z; YW[k] = yaw; MD[k] = md; RT[k] = rate;
      const dd = (x - cx) ** 2 + (z - cz) ** 2 + (y - cy) ** 2; if (dd < nr2) { nearIdx.push(k); nearD.push(dd); }
      if (arr) { const o = k * 16, c = Math.cos(yaw), sn = Math.sin(yaw); arr[o] = c * sc; arr[o + 1] = 0; arr[o + 2] = -sn * sc; arr[o + 3] = 0; arr[o + 4] = 0; arr[o + 5] = sc; arr[o + 6] = 0; arr[o + 7] = 0; arr[o + 8] = sn * sc; arr[o + 9] = 0; arr[o + 10] = c * sc; arr[o + 11] = 0; arr[o + 12] = x; arr[o + 13] = y + 0.1; arr[o + 14] = z; arr[o + 15] = 1; }
    };
    for (let k = 0; k < f.n; k++) {
      const r = runnerAt(f, k, hour), ci = f.cat[k], T = this.tab[ci];
      const sc = f.person[k] >= 0 && CATS[ci] === 'family' && k % 2 === 0 ? 0.7 : 1;
      if (!T || r.st === 3) { if (r.st === 3) sw++; hide(k); continue; }
      const len = CAT_DIST[CATS[ci]], hw = this.thw[ci]!, lf = f.lat[k];
      if (r.st === 2) { // 完走：ゴールの先を FIN_H 時間だけ、ゆっくり歩く（メダルとアルミシート・タオル）
        fin++; const el = hour - (f.start[k] + f.T[k] / 3600); if (el > FIN_H || f.T[k] > CAT_TIME[CATS[ci]].cut) { hide(k); continue; }
        const d = 4 + 50 * el / FIN_H, i = Math.min(T.length / 5 - 1, Math.round(d / STEP)); put(k, ci, d, lf * hw[i] * 0.9, M_FIN, 1.1, sc); fw++; continue; }
      let d = r.d, md = M_RUN, lat: number, rate: number;
      if (r.st === 0) { wait++; d = Math.max(0, len + d - (this.qOff[ci]?.[f.wave[k]] ?? 0)); md = M_WAIT; rate = 0; const i = Math.min(T.length / 5 - 1, Math.max(0, Math.round(d / STEP))); lat = lf * hw[i]; }
      else {
        run++; const i = Math.min(T.length / 5 - 1, Math.max(0, Math.round(d / STEP))), v = len / f.T[k], frac = d / len;
        lat = T[i * 5 + 4] ? (0.12 + 0.88 * Math.abs(lf)) * hw[i] * 0.98 : lf * hw[i] * 0.92; // 折り返しの区間は進む向きの左（行きと帰りで道の半分ずつ）
        // 歩く：収容車のすぐ前（200m の内）・遅い人の後半（歩く区間と走る区間をくり返す）・給水所（机の側へ寄って）
        const slow = f.T[k] > CAT_TIME[CATS[ci]].med * 1.22, ws = this.wsN[ci]![i] && hsh(k, 13) < 0.45;
        if (d - sweep[ci] < 200 || (slow && frac > 0.6 && hsh(k, 11) < 0.6 && Math.sin(d / 170 + hsh(k, 12) * 6.28) > -0.1) || ws) { md = M_WALK; rate = 1.45; wk++; if (ws) lat = (0.55 + 0.4 * Math.abs(lf)) * hw[i]; }
        else rate = 2.0 + 0.28 * v; // 速い人ほど脚の回転が速い
      }
      put(k, ci, d, lat, md, rate, sc); onC++;
    }
    // 画面だけの人：ペースランナー・車いすの部（一定の速さ）・最後尾の係（収容バスの 8m 前）
    for (let j = 0; j < xs.length; j++) { const x = xs[j], k = f.n + j, T = this.tab[x.ci]; if (!T) { hide(k); continue; } const len = CAT_DIST[CATS[x.ci]];
      if (x.kind === 'tail') { const d = sweep[x.ci] + 8; if (hour < f.sweep[x.ci] || d <= 8 || d >= len - 5) { hide(k); continue; } const i = Math.min(T.length / 5 - 1, Math.round(d / STEP)); put(k, x.ci, d, x.lat * this.thw[x.ci]![i], M_WALK, 1.45); ex++; continue; }
      const r = evenAt(x.start, x.T, x.queue, hour, len); if (r.st === 2) { hide(k); continue; }
      const wq = this.waves[x.ci] ?? [], wv = Math.max(0, wq.findIndex(w => x.start <= w.last + 1e-6)), d = r.st === 0 ? Math.max(0, len + r.d - (x.kind === 'wheel' ? 0 : this.qOff[x.ci]?.[wv] ?? 0)) : r.d, i = Math.min(T.length / 5 - 1, Math.max(0, Math.round(d / STEP)));
      const hw = this.thw[x.ci]![i], lat = r.st === 1 && T[i * 5 + 4] ? (0.5 + 0.4 * x.lat) * hw : x.lat * hw;
      put(k, x.ci, d, lat, r.st === 0 ? M_WAIT : x.kind === 'wheel' ? M_WC : M_RUN, x.kind === 'wheel' ? 1.5 : 2.0 + 0.28 * len / x.T); ex++; }
    // 近い人：カメラに近い順に NEAR_MAX 人まで精細に（その人は遠くの形を消す）
    if (nearIdx.length > NEAR_MAX) { const ord = nearIdx.map((k, j) => j).sort((a, b) => nearD[a] - nearD[b]).slice(0, NEAR_MAX); const ni = ord.map(j => nearIdx[j]); nearIdx.length = 0; nearIdx.push(...ni); }
    let lookDirty = false;
    for (const k of nearIdx) {
      const md = MD[k], key = k * 2 + (md === M_FIN ? 1 : 0), slot = nn++;
      if (this.nearOf[slot] !== key) { this.nearOf[slot] = key; let L = this.looks.get(key); if (!L) { L = this.lookOf(k, md === M_FIN, cm); this.looks.set(key, L); } this.near.setLook(slot, L); lookDirty = true; }
      const L = this.looks.get(key)!, moving = md !== M_WAIT, ph = moving ? real * RT[k] * Math.PI * 2 + hsh(k, 6) * 6.28 : 0;
      const amp = md === M_RUN ? (RT[k] > 3.1 ? 1.5 : RT[k] < 2.55 ? 1.32 : 1.42) : md === M_WALK ? 0.95 : md === M_FIN ? 0.7 : md === M_WC ? 0.8 : 0.05;
      const bob = md === M_RUN ? (1 - Math.abs(Math.sin(ph))) * (RT[k] > 3.1 ? 0.075 : 0.055) : md === M_WALK || md === M_FIN ? (1 - Math.abs(Math.sin(ph))) * 0.02 : 0;
      this.m.makeRotationY(YW[k]); this.m.scale(this.tmpV.set(L.scale * L.width, L.scale, L.scale)); this.m.setPosition(P[k * 3], P[k * 3 + 1] + bob, P[k * 3 + 2]);
      this.near.mesh.setMatrixAt(slot, this.m); this.near.setPose(slot, ph, amp);
      if (arr) arr.fill(0, k * 16, k * 16 + 11);
    }
    for (let j = nn; j < NEAR_MAX; j++) this.nearOf[j] = -1;
    this.near.mesh.count = nn; if (lookDirty) this.near.commitLooks(); if (nn) this.near.commitPose();
    if (far) { far.count = N; far.instanceMatrix.needsUpdate = true; }
    // 動く札（ペースランナー・最後尾）：その人の頭の上
    for (const sp of this.nearSp) sp.visible = (sp.position.x - cx) ** 2 + (sp.position.z - cz) ** 2 < 350 * 350; // 小さい札は近くだけ（遠くの絵で draw call を増やさない）
    for (const dl of this.dyn) { const k = dl.x, y = P[k * 3 + 1]; dl.sp.visible = y > -1e8 && (P[k * 3] - cx) ** 2 + (P[k * 3 + 2] - cz) ** 2 < 350 * 350; if (dl.sp.visible) dl.sp.position.set(P[k * 3], y + (xs[k - f.n].kind === 'pacer' ? 3.5 : 2.6), P[k * 3 + 2]); }
    const ciB = this.tab.findIndex(Boolean); for (const sp of this.blockSp) sp.visible = ciB >= 0 && hour < f.lastWave[ciB] + 0.03;
    // 地面の紙コップ（先頭が通ったら少し、中ほどが通ったら多く、収容車が通って 10 分で片付け）
    for (const cu of this.cups) { const ct = CAT_TIME[CATS[cu.ci]], len = CAT_DIST[CATS[cu.ci]], pass = cu.dense ? f.gun[cu.ci] + (cu.d / len) * ct.med * 0.8 / 3600 : f.gun[cu.ci] + (cu.d / len) * ct.best / 3600 + 0.02, gone = f.sweep[cu.ci] + cu.d * ct.cut / len / 3600 + 1 / 6; cu.m.visible = hour >= pass && hour < gone; }
    if (this.tape) this.tape.visible = hour < this.winner && hour > f.gun[Math.max(0, ciB)] - 1;
    // 先導車（フル）・計測車（フル。時計は号砲からの時間）と収容バス（種目ごと）
    const used = new Set<string>();
    for (let ci = 0; ci < 4; ci++) { const T = this.tab[ci]; if (!T || !f.count[ci]) continue; const len = CAT_DIST[CATS[ci]], lead = leadDist(f, ci, hour);
      const list: [string, 'lead' | 'clock' | 'bus', number, boolean][] = [[`${ci}b`, 'bus', sweep[ci] - 14, hour >= f.sweep[ci] && sweep[ci] > 0 && sweep[ci] < len - 5]];
      if (ci === 0) list.push([`${ci}l`, 'lead', lead + 38, hour >= f.gun[ci] && lead > 0 && lead < len - 5], [`${ci}c`, 'clock', lead + 14, hour >= f.gun[ci] && lead > 0 && lead < len - 5]);
      for (const [key, kind, d, show] of list) { const mesh = this.car(key, kind); used.add(key); mesh.visible = show; if (!show) continue; const i = Math.max(0, Math.min(T.length / 5 - 1, Math.round(d / STEP))), q = i * 5; mesh.position.set(T[q], this.ty[ci]![i] - 0.2, T[q + 1]); mesh.rotation.y = Math.atan2(T[q + 2], T[q + 3]); if (kind === 'clock') this.setClock((hour - f.gun[ci]) * 3600); } }
    for (const [key, m] of this.cars) if (!used.has(key)) m.visible = false;
    this.info = { ...this.info, onCourse: onC, drawn: onC + fw + ex, near: nn, finished: fin, swept: sw, waiting: wait, running: run, total: f.n, finWalk: fw, extras: ex, walking: wk };
  }
  /** 精細な人の見た目：ランナーは装い（runwear）、完走したらメダルとアルミシート・タオル、画面だけの人はその見た目 */
  private lookOf(k: number, finished: boolean, cm: number): Look {
    const f = this.field!; void cm;
    if (k >= f.n) return this.xs[k - f.n].L;
    let L = kitLook(this.kits[k]); if (CATS[f.cat[k]] === 'family' && f.person[k] >= 0 && k % 2 === 0) L.scale *= 0.7;
    if (finished) L = finisherLook(L, k);
    return L;
  }
  /** 追いかける住民の位置（走っている・並んでいる・ゴールの先を歩いているとき）。なければ null */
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
