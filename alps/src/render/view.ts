// 3D の描画のまとめ役：地面・空・木・小屋・人・動物・雨雪・山の名前を置き、
// 遠景（空・山並み）と近景（足もと・人）を別のカメラで 2 回描く（遠い山と足もとの両方をにじまずに描くため）
import { tr } from '../i18n/index.ts';
import { boxHit, cameraLift, clearYaw, ease, type CamBox } from './motion.ts';
import * as THREE from 'three';
import { clamp, smoothstep } from '../sim/noise.ts';
import { gradAt, heightAt, heightBase, inField, snowAt, type Terrain } from '../sim/terrain.ts';
import { bldsNear } from '../sim/buildings.ts';
import { has, packKg, WEAPONS } from '../sim/gear.ts';
import { shakeAmp } from '../sim/rockfall.ts';
import { coverLine } from '../sim/cover.ts';
import type { Rings } from './ground.ts';
import type { GameState, GameEvent, Npc } from '../sim/state.ts';
import { hutLit } from '../sim/moon.ts';
import type { WeatherKind } from '../sim/weather.ts';
import { dayOfYear, sunPosition } from '../sim/season.ts';
import { charaById, bodyScale } from '../sim/chara.ts';
import { ghostPose } from '../sim/ghost.ts';
import { createLamps } from './lamps.ts';
import { createHives } from './hives.ts';
import { createKoyari } from './koyari.ts';
import { leaderAt } from '../sim/koyari.ts';
import { createColdFx } from './coldfx.ts';
import { createSnowFx } from './snowfx.ts';
import { createCliffEdge } from './cliffedge.ts';
import { createRime } from './rime.ts';
import { tentOf } from '../sim/camp.ts';
import { gustShape } from '../sim/wind.ts';
import { LAYER_FAR, LAYER_NEAR, U, setLayer } from './shared.ts';
import { createGround, NEAR_H } from './ground.ts';
import { createMountainShade } from './shade.ts';
import { createSky } from './sky.ts';
import { createGlory } from './glory.ts';
import { createSkyShow } from './skyshow.ts';
import { brocken, cloudSea } from '../sim/cloudsea.ts';
import { createProps } from './props.ts';
import { createLandmarks } from './landmarks.ts';
import { createLake, OKU_LAKE } from './lake.ts';
import { createCityLights } from './citylights.ts';
import { monthDay } from '../sim/game.ts';
import { dayOf } from '../sim/crowd.ts';
import { litterFresh, rimeLine } from '../sim/frost.ts';
import { createPonds } from './ponds.ts';
import { createAlpine } from './alpine.ts';
import { createInsects } from './insects.ts';
import { createVisitors, type VisitorInfo } from './visitors.ts';
import { createPrecip } from './fx.ts';
import { createLabels, type Labels } from './labels.ts';
import { createSigns } from './signs.ts';
import { createTors } from './tors.ts';
import { createAkaRocks } from './akarocks.ts';
import { createCrags } from './crags.ts';
import { createRidgeCrags } from './ridgecrags.ts';
import { createHokenRock } from './hokenrock.ts';
import { createCanopy } from './canopy.ts';
import { createStones } from './stones.ts';
import type { NpcKind } from '../sim/folk.ts';
import { createInterior } from './interior.ts';
import { ROOMS, dirToRoom, roomToWorld, type Inside, type Seat } from '../sim/interior.ts';
import { createHeli, type HeliView } from './heli.ts';
import { heliPose, FLY_IN, HARNESS, type Heli } from '../sim/heli.ts';
import {
  initPeople, startPeople, setPeopleGround, setPeopleFeat, loadModel, modelReady, createPerson, createAnimal, peopleReady, CHARA_MODEL, HIKER_MODELS, RUNNER_MODELS, GUIDE_MODELS, STAFF_MODELS, OWN_HAT, BEAR_MODEL,
  outfitKey, type Person, type Outfit, type AnimalView, type Pose,
  type Emote,
} from './people.ts';

export type Quality = 'low' | 'mid' | 'high';

export interface CamState {
  yaw: number;
  pitch: number;
  dist: number;
  /** 'follow' 後ろから追う / 'look' 景色を見る（自分の目の高さ） / 'free' 確認モード：focus のまわりを空から自由に見る */
  mode: 'follow' | 'look' | 'free';
  /** 'free' のときに見る点（ワールド座標） */
  focus: { x: number; y: number; z: number };
  /** 手で回した直後は自動で回り込まない（秒） */
  manual: number;
}

export type CineKind = 'summit' | 'depart' | 'goal' | 'sunrise' | 'animal' | 'bear' | 'zone';

export interface TitleScene {
  x: number;
  z: number;
  hour: number;
  doy: number;
  weather: WeatherKind;
  sea: boolean;
}

/** 長く露光した写真：星を点で写す・星の動いた跡を写す */
export type LongShot = 'point' | 'trail';
/** 明るさの倍率と、星の跡の長さ（時間）。見た目で決めた値 */
const LONG_GAIN: Record<LongShot, number> = { point: 3.2, trail: 2.4 }, TRAIL_H = 0.5;

export interface View {
  renderer: THREE.WebGLRenderer;
  cam: CamState;
  setWorld(t: Terrain, rings: Rings): void;
  setTerrain(t: Terrain): void;
  render(s: GameState | null, dt: number, title?: TitleScene): void;
  /** カメラの前の向き（ワールドの x・z） */
  forward(): [number, number];
  resize(): void;
  event(e: GameEvent, s: GameState): void;
  /** 自分の記録の、写真と印の場所の札 */
  setSpots: Labels['setSpots'];
  /** 人の見た目を作り直す（確認用） */
  resetPeople(): void;
  /** 演出のカメラ（kind ごとの動き）。target は動物などの位置 */
  cinema(kind: CineKind, s: GameState, o?: { target?: { x: number; y: number; z: number }; dur?: number; onMid?: () => void; onEnd?: () => void }): void;
  cineActive(): boolean;
  skipCine(): void;
  /** 今の画面を写真にする（JPEG の data URL）。stamp は写真の下に入れる文字 */
  snap(o?: { maxW?: number; q?: number; stamp?: string; long?: LongShot | null }): string;
  /** 主人公にポーズをとらせる */
  pose(k: Emote): void;
  /** 撮影モード（自分を前から撮る・景色だけ） */
  photoCam(mode: 'self' | 'view' | null, s?: GameState): void;
  setQuality(q: Quality): void;
  /** 省電力：解像度・遠くの木・影を減らす */
  setSaver(on: boolean): void;
  /** 足もとの崖の印（19-4）を出すか */
  setCliffEdge(on: boolean): void;
  /** 描画が落ちて戻ったあと、影と大きさを作り直す */
  contextBack(): void;
  /** 稲妻が光ったとき（距離 m）。音と字幕はここから */
  onBolt: ((dist: number) => void) | null;
  /** 酔いにくくする（揺れを切り、向きの変わり方をゆっくりに）・視野の広さ（足す角度） */
  setComfort(calm: boolean, fovAdd: number): void;
  /** 歩くときのカメラの定位置（距離と見下ろす角度）。glide：いま歩いているなら、なめらかに移る */
  setCamHome(h: { dist: number; pitch: number }, glide?: boolean): void;
  /** カメラを定位置へ戻す */
  homeCam(): void;
  quality: Quality;
  setLabels(on: boolean): void;
  /** 建物をよけて、カメラを引ける向き（yaw にいちばん近いもの） */
  clearYaw(s: GameState, yaw: number): number;
  /** いま見えている山（名前と距離 km） */
  peaks(): { name: string; km: number }[];
  ready: Promise<void>;
  /** 自分（と仲間）のモデルを先に読み込んでおく（計画を立てているあいだに） */
  preload(charaIds: string[]): void;
  /** 図鑑の「まれに出会う」鳥・けものの姿を、カメラの前に出す */
  visit(s: GameState, o: { id: string; name: string; size?: number }): void;
  visitor(): VisitorInfo | null;
  info(): Record<string, unknown>;
  /** 星座線を出す・隠す */
  setStarLines(on: boolean): void;
  /** いまの夜空：赤道座標からの回転と、星の見え方 0〜1 */
  /** いま画面に入っている空の現象（写真の勲章） */
  skyShot(): { sea: boolean; brocken: boolean };
  starSky(): { m: number[] | null; clear: number; /** 雲のなさ 0〜1（夕方も） */ air: number };
  dbg: Record<string, unknown>;
}

const OUTFIT_COLORS = [0xc8322b, 0x2f6fb5, 0x3d8a4a, 0xe08a1e, 0x7a3fa0, 0x2a2f38, 0xd8c24a, 0x1f8f8f, 0xb84a78, 0x5a6b7a];

/** (x, z) から r m 以内の小屋を、カメラがよける箱にする。高さは石垣の下から屋根の上まで */
function hutBoxesNear(t: Terrain, x: number, z: number, r: number): CamBox[] {
  const out: CamBox[] = [];
  for (const h of t.blds.length ? t.huts.concat(bldsNear(t, x, z, r).filter((b) => b.label !== 'open' && b.label !== 'gate')) : t.huts) {
    if (Math.abs(h.x - x) > r + h.hd || Math.abs(h.z - z) > r + h.hd) continue;
    out.push({ x: h.x, z: h.z, rot: h.rot, hw: h.hw, hd: h.hd, y0: h.y - 1.2, y1: h.floor + h.height + 0.5 * h.hw });
  }
  return out;
}

export function createView(canvas: HTMLCanvasElement, labelsEl: HTMLElement, peopleDir: string): View {
  const mobile = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  const farCam = new THREE.PerspectiveCamera(55, 1, 60, 420000);
  const nearCam = new THREE.PerspectiveCamera(55, 1, 0.12, 1400);
  farCam.layers.set(LAYER_FAR);
  nearCam.layers.set(LAYER_NEAR);

  const ground = createGround();
  const sky = createSky();
  const glory = createGlory(), gloryAt = new THREE.Vector3();
  const seen: { sea: ReturnType<typeof cloudSea>; gl: ReturnType<typeof brocken> } = { sea: null, gl: null };
  const props = createProps();
  const marks = createLandmarks();
  // 人の足は、描いている地面（登山道の段の上なら段）に合わせる
  // 小屋の中では、部屋の床に合わせる
  const interior = createInterior();
  let roomOn = false;
  const inCam = new THREE.PerspectiveCamera(60, 1, 0.05, 60);
  inCam.layers.set(LAYER_NEAR);
  let onFloor = false;
  setPeopleGround((x, z) => (onFloor ? interior.floorY(x, z) : props.groundY(x, z) ?? marks.groundY(x, z) ?? ground.surfaceY(x, z)));
  setPeopleFeat((x, z) => (onFloor ? null : props.featAt(x, z)));
  const precip = createPrecip();
  const labels = createLabels(labelsEl);
  const signs = createSigns();
  const crags = createCrags(), ridgeCrags = createRidgeCrags(), hokenRock = createHokenRock(), canopy = createCanopy(), stones = createStones(), tors = createTors(), akaRocks = createAkaRocks();
  const insects = createInsects();
  scene.add(insects.group);
  const alpine = createAlpine(), visitors = createVisitors(), lake = createLake(), oku = createLake(OKU_LAKE), ponds = createPonds(), city = createCityLights(), rideDay = { month: 8, day: 5, off: false };
  scene.add(akaRocks.group, lake.group, oku.group, ponds.group, visitors.group, alpine.group, ground.group, sky.group, props.group, marks.group, precip.group, signs.group, crags.group, canopy.group, stones.group, ridgeCrags.group, hokenRock.group, tors.group);
  // 追い払うときの煙・光
  const puffs: { m: THREE.Mesh; t: number; life: number; v: THREE.Vector3; grow: number }[] = [];
  const puffGeo = new THREE.SphereGeometry(0.5, 10, 8);
  const flashLight = new THREE.PointLight(0xffd080, 0, 30, 2);
  flashLight.layers.enableAll();
  scene.add(flashLight);
  function puff(at: THREE.Vector3, color: number, n: number, speed: number, life: number, dir?: THREE.Vector3) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false }));
      m.layers.set(LAYER_NEAR);
      m.position.copy(at);
      m.scale.setScalar(0.15);
      const v = new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 0.5, (Math.random() - 0.5) * speed);
      if (dir) v.addScaledVector(dir, speed * (1 + Math.random()));
      scene.add(m);
      puffs.push({ m, t: 0, life: life * (0.7 + Math.random() * 0.6), v, grow: 0.5 + Math.random() * 0.7 });
    }
  }
  function stepPuffs(dt: number) {
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.t += dt;
      const u = p.t / p.life;
      p.m.position.addScaledVector(p.v, dt);
      p.v.multiplyScalar(Math.max(0, 1 - dt * 1.5));
      p.m.scale.setScalar(0.15 + u * p.grow);
      (p.m.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - u) * Math.min(1, p.t * 8);
      if (u >= 1) { scene.remove(p.m); (p.m.material as THREE.Material).dispose(); puffs.splice(i, 1); }
    }
    flashLight.intensity = Math.max(0, flashLight.intensity - dt * 400);
  }

  // ---- 演出のカメラ
  interface Cine { kind: CineKind; t: number; dur: number; at: THREE.Vector3; yaw: number; tg: THREE.Vector3; sun: THREE.Vector3; mid: boolean; onMid?: () => void; onEnd?: () => void }
  let cine: Cine | null = null;
  let photo: 'self' | 'view' | null = null;

  // ヘッドランプ
  const lamp = new THREE.SpotLight(0xfff2dc, 0, 70, 0.5, 0.55, 2);
  lamp.layers.enableAll();
  scene.add(lamp, lamp.target);

  const lamps = createLamps(), hives = createHives();
  const snowFx = createSnowFx(), cliffs = createCliffEdge(scene);
  const rime = createRime(), cold = createColdFx();
  scene.add(cold.group);
  const skyShow = createSkyShow(ground);
  scene.add(rime.group, glory.mesh, skyShow.group);
  scene.add(lamps.group, snowFx.group, hives.group, city.mesh);

  const cam: CamState = { yaw: 0, pitch: 0.32, dist: 9, mode: 'follow', manual: 0, focus: { x: 0, y: 0, z: 0 } };
  const target = new THREE.Vector3(), rectV = new THREE.Vector4();
  let haveTarget = false;
  /** 岩を越えて見るためにカメラを上げている量（なめらかに追う） */
  let camLift = 0;
  /** 小屋をよけてカメラを寄せている割合（1 はふつうの距離） */
  let camArm = 1;
  let terrain: Terrain | null = null;
  let rings: Rings | null = null;
  /** 省電力（19-6） */
  let saver = false;
  const mtShade = createMountainShade();
  let quality: Quality = mobile ? 'mid' : 'high';
  let time = 0;
  let shake = 0;
  let calm = false, fovAdd = 0;
  /** カメラの定位置と、そこへ移っている途中（指で動かしたら、そこでやめる） */
  let camHome = { dist: 9, pitch: 0.3 }, glide: { dist: number; pitch: number } | null = null;
  let flash = 0, flashK = 1;
  let onBolt: ((dist: number) => void) | null = null;

  // 人
  let me: Person | null = null;
  let eyeK = 1;
  const members = new Map<number, Person>();
  /** 小屋の中の人（受付・ほかの登山者） */
  const folk = new Map<string, Person>();
  const npcs = new Map<number, Person>();
  const animals = new Map<number, { v: AnimalView; kind: string }>();
  const lastPos = new Map<string, { x: number; z: number; v: number; y: number; g: number }>();
  let gameRef: GameState | null = null;
  // ヘリと、ワイヤーで降りてくる隊員・吊り上げられる人
  const helis = new Map<number, { v: HeliView; rescuer: Person | null; victim: Person | null; look: number }>();
  /** 自分が吊り上げられている所（なければ null）と、カメラが見るヘリ */
  let playerHang: THREE.Vector3 | null = null;
  let heliFocus: THREE.Vector3 | null = null;
  const hangV = new THREE.Vector3(), focusV = new THREE.Vector3(), hookV = new THREE.Vector3();

  const ready = initPeople(peopleDir).then(() => undefined).catch((e) => { console.warn('人物の動きを読み込めない', e); });
  let lastMode = '';
  let lastWave = -99;
  // 高度感のカメラ（exposureCam）の強さと向き。resize() より前に宣言しておく
  let expo = 0, baseFov = 55;
  const expoDir = new THREE.Vector2();

  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    const pr = Math.min(devicePixelRatio, quality === 'low' ? 1 : quality === 'mid' || saver ? 1.5 : 2);
    props.setDensity((quality === 'low' ? 0.35 : quality === 'mid' ? 0.65 : 1) * (saver ? 0.6 : 1));
    U.uClumpR.value = saver || quality === 'low' ? 330 : quality === 'mid' ? 620 : 950;
    ground.setDetail(quality === 'low' ? 0.5 : quality === 'mid' ? 0.7 : 1);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    // 縦長の画面では上下を広く（横の見える幅が狭くなりすぎないように）
    const fov = w / h < 1 ? 50 + 22 * Math.min(1, (1 - w / h) * 1.8) : 55;
    baseFov = fov + fovAdd;
    for (const c of [farCam, nearCam]) { c.aspect = w / h; c.fov = baseFov + 9 * expo; c.updateProjectionMatrix(); }
  }
  resize();

  function setTerrain(t: Terrain) {
    terrain = t;
    ground.setTerrain(t);
    props.setTerrain(t);
    marks.setTerrain(t);
    lake.setTerrain(t);
    oku.setTerrain(t);
    ponds.setTerrain(t);
    if (rings) labels.setTerrain(t, rings.mid, rings.far);
    mtShade.setTerrain(t, rings);
  }

  /** 主人公の見た目：選んだ物（色・大きさ）と、かぶっているもの（ヘルメットか帽子か） */
  function outfitFor(s: GameState): Outfit {
    const g = s.gear, p = s.player, lk = s.look;
    const winter = s.season.id === 'winter';
    const ch = charaById(p.charaId);
    const model = CHARA_MODEL[ch.id] ?? 'Josh';
    const helmet = has(g, 'helmet');
    // 小槍ではガイドから借りてかぶる
    const on = helmet && p.helmetOn || !!s.koyari;
    let head: Outfit['head'] = on ? 'helmet' : lk.hat;
    // 冬に帽子なしは寒いので、ニット帽をかぶる。ニット帽を持っていれば冬と残雪期はかぶる
    const snowy = winter || s.season.id === 'spring';
    if (!on && ((winter && head === 'none') || (snowy && has(g, 'knit')))) head = 'knit';
    if (!on && OWN_HAT.has(model)) head = 'none';
    // キャラごとの体と持ち物：裸族（ふんどし一丁）・ゴリラ（毛皮・頭）・トレラン（半袖と短パン）・配信者（自撮り棒）・歩荷（背負子）
    const sk = ch.skills;
    const special: Partial<Outfit> = sk.includes('naked') ? { body: 'naked', skin: ch.look.skin, jacket: undefined }
      : sk.includes('gorilla') ? { body: 'gorilla', skin: 0x2e2a28, jacket: undefined, head: 'none', poles: false, eyes: undefined, balaclava: undefined, gloves: undefined, helmetOnPack: helmet ? lk.helmetColor : undefined }
        : sk.includes('ultra') ? { body: 'sport', skin: ch.look.skin, packL: Math.min(g.pack.liters, 12) }
          : sk.includes('giant') ? { jacket: lk.wear !== 'wearnone' ? lk.wearColor : ch.look.jacket }
          : sk.includes('stream') ? { selfie: true, poles: false }
            : sk.includes('porter') ? { porter: true, packL: 60 }
              : sk.includes('bear') ? { jacket: undefined, poles: false, eyes: undefined, balaclava: undefined, gloves: undefined, boots: undefined, crampons: false, axeHand: false, camera: false }
                : {};
    // 小屋の中では、荷物を置いて帽子を脱ぐ
    if (s.inside) Object.assign(special, { packL: 0, poles: false, axe: false, axeHand: false, crampons: false, mat: false, helmetOnPack: undefined, rope: false, extras: [], porter: false, selfie: false, balaclava: undefined, eyes: undefined, gloves: undefined, head: 'none' });
    return {
      model, pack: lk.packColor,
      hat: on ? lk.helmetColor : head === 'knit' && lk.hat !== 'knit' ? 0x2a3a6a : lk.hatColor,
      head, packL: g.pack.liters, poles: has(g, 'poles'), axe: has(g, 'axe'), mat: !!tentOf(g),
      baby: ch.skills.includes('baby'), belly: ch.skills.includes('gentle'), cast: ch.injury === 2,
      jacket: lk.wear !== 'wearnone' ? lk.wearColor : undefined,
      helmetOnPack: helmet && !on ? lk.helmetColor : undefined,
      extras: WEAPONS.filter((w) => has(g, w)),
      poleColor: lk.poleColor,
      crampons: has(g, 'crampons'), axeHand: snowy && has(g, 'axe'), rope: has(g, 'rope'), camera: has(g, 'camera'),
      // 冬はゴーグル、明るいときはサングラス（夜はかけない）
      eyes: winter && has(g, 'goggles') ? 'goggles' as const : has(g, 'sunglasses') && s.light > 0.45 ? 'sun' as const : snowy && has(g, 'goggles') && s.light > 0.45 ? 'goggles' as const : undefined,
      balaclava: winter && has(g, 'balaclava') ? 0x1d2026 : undefined,
      gloves: snowy && has(g, 'gloves') ? 0x202226 : undefined,
      boots: snowy && has(g, 'boots') ? 0x2e3136 : undefined,
      ...special,
    };
  }
  let meKey = '';
  const memberKey = new Map<number, string>();

  /** すれ違う人・仲間の見た目（番号から決める）。avoid は使わないモデル */
  function randomOutfit(look: number, winter: boolean, avoid = ''): Outfit {
    const h = (k: number) => ((look * 2654435761 + k * 40503) >>> 0) % 1000 / 1000;
    const pool = HIKER_MODELS.filter((m) => m !== avoid);
    const model = pool[Math.floor(h(1) * pool.length)];
    const heads: Outfit['head'][] = ['cap', 'brim', 'cap', 'none', 'helmet', 'brim', 'none'];
    const head = winter ? (h(3) < 0.2 ? 'helmet' : 'knit') : heads[Math.floor(h(4) * heads.length)];
    return {
      model,
      // 夏は半分くらいが上着を羽織る。冬はみんな
      jacket: winter || h(6) < 0.55 ? OUTFIT_COLORS[look % OUTFIT_COLORS.length] : undefined,
      pack: OUTFIT_COLORS[(look >> 2) % OUTFIT_COLORS.length],
      hat: head === 'helmet' ? [0xf2f2f2, 0xe8c020, 0xd03030][Math.floor(h(7) * 3)] : OUTFIT_COLORS[(look >> 4) % OUTFIT_COLORS.length],
      head, packL: 30 + ((look >> 1) % 3) * 12, poles: (look >> 6) % 3 !== 0, axe: winter, mat: h(16) < 0.2,
      // 冬山の人は、アイゼン・ピッケル・手袋・冬靴・ゴーグル（目出し帽の人も）
      ...(winter ? {
        crampons: true, axeHand: true, gloves: 0x202226, boots: 0x2e3136,
        eyes: h(9) < 0.6 ? 'goggles' as const : 'sun' as const, balaclava: h(10) < 0.4 ? 0x1d2026 : undefined, rope: h(11) < 0.15,
      } : { eyes: h(9) < 0.25 ? 'sun' as const : undefined }),
    };
  }
  /** 足もとが雪（アイゼンを付ける） */
  function snowUnder(s: GameState, x: number, z: number) {
    const t = s.terrain;
    return t.snow[Math.min(t.nz - 1, Math.max(0, Math.round(z / t.cell))) * t.nx + Math.min(t.nx - 1, Math.max(0, Math.round(x / t.cell)))] > 0.12;
  }

  /** 雨具の色。救助隊・学生はそろい、雨具を持っていない人は濡れたまま */
  function rainColor(n: Npc): number | undefined {
    if (n.trouble === 'norain' || n.trouble === 'sneaker') return undefined;
    if (n.kind === 'rescue') return 0xe25a18;
    if (n.kind === 'student') return OUTFIT_COLORS[n.gid % OUTFIT_COLORS.length];
    return OUTFIT_COLORS[(n.look >> 3) % OUTFIT_COLORS.length];
  }
  function npcOutfit(look: number, kind: NpcKind, winter: boolean, n?: Pick<Npc, 'gid' | 'nth' | 'trouble' | 'party'>): Outfit {
    const base = randomOutfit(look, winter);
    const pick = (a: string[]) => a[look % a.length];
    if (kind === 'staff') return { ...base, model: pick(STAFF_MODELS), jacket: undefined, head: 'towel', hat: 0xf2f0ea, packL: 0, poles: false, axe: false, mat: false };
    if (kind === 'runner') return { ...base, model: pick(RUNNER_MODELS), jacket: winter ? base.jacket : undefined, pack: 0x222222, hat: 0xffffff, head: winter ? 'knit' : 'cap', packL: 12, poles: look % 2 === 0, axe: false, mat: false };
    if (kind === 'guide') return { ...base, model: pick(GUIDE_MODELS), jacket: 0xb02020, pack: 0x333333, hat: 0xffffff, head: 'helmet', packL: 40, poles: true, axe: winter };
    const gid = n?.gid ?? look, nth = n?.nth ?? 0;
    const light = { packL: 0, poles: false, axe: false, mat: false, rope: false, jacket: undefined };
    // 足もとの軽い人：ザックもストックもなし。水のない人は小さなザックだけ
    if (n?.trouble === 'sneaker') return { ...base, ...light, head: 'none', eyes: undefined };
    if (n?.trouble === 'norain') return { ...base, ...light, packL: 14, head: 'none' };
    if (n?.trouble === 'nowater' || n?.trouble === 'late' || n?.trouble === 'nolamp') return { ...base, ...light, packL: 14 };
    // ツアー：先頭のガイドが小さな旗をザックに立てる
    if (kind === 'tour') return nth === 0 ? { ...base, model: pick(GUIDE_MODELS), jacket: 0x1f6f8b, pack: 0x333333, hat: 0xf4f4f4, head: 'cap', packL: 40, poles: true, mat: false, extras: ['flag'] } : { ...base, packL: 26, poles: true, mat: false };
    // 学生：そろいの色の上着と、大きな荷物
    if (kind === 'student') return { ...base, jacket: OUTFIT_COLORS[gid % OUTFIT_COLORS.length], pack: OUTFIT_COLORS[(gid + 3 + nth) % OUTFIT_COLORS.length], packL: 70, poles: false, mat: true, eyes: undefined };
    // 家族：大人と子ども
    if (kind === 'family') return nth >= (n?.party ?? 3) - 1 || nth === 2 ? { ...base, ...light, model: 'Timmy', packL: 12, head: 'cap', eyes: undefined, jacket: winter ? base.jacket : undefined } : { ...base, packL: 26, poles: false, mat: false };
    if (kind === 'photo') return { ...base, packL: 48, camera: true, poles: false };
    if (kind === 'porter') return { ...base, model: 'Peasant_Man', porter: true, poles: false, head: 'towel', hat: 0xf2f0ea, jacket: undefined, eyes: undefined, mat: false };
    if (kind === 'rescue') return { ...base, model: pick(GUIDE_MODELS), jacket: 0xe25a18, pack: 0x2a2a2a, hat: 0xf4f4f4, head: 'helmet', packL: 45, poles: false, rope: true, mat: false, gloves: 0x1e1e1e, axe: winter };
    if (kind === 'solo') return { ...base, packL: 42, poles: true, mat: look % 3 === 0 };
    if (kind === 'tourist') return { ...base, ...light, packL: look % 3 ? 0 : 12, head: look % 4 ? 'none' : 'cap', eyes: undefined, jacket: winter ? base.jacket : undefined };
    return base;
  }

  /** モデルが読み込めていれば人を作る（まだなら読み込みを始めて null） */
  function make(o: Outfit, later = false): Person | null {
    if (!modelReady(o.model)) { void loadModel(o.model, later); return null; }
    return createPerson(o);
  }

  function speedOf(key: string, x: number, z: number, dtGame: number, y = 0) {
    const lp = lastPos.get(key);
    let v = 0, g = lp?.g ?? 0;
    if (lp && dtGame > 0) {
      const d = Math.hypot(x - lp.x, z - lp.z);
      v = d > 30 ? 0 : d / dtGame;
      v = lp.v + (v - lp.v) * 0.25;
      // 勾配（ハシゴ・岩場で手足を使うかを決める）。止まっているときは前の値のまま
      if (d > 0.02 && d < 30) g = lp.g + ((y - lp.y) / d - lp.g) * 0.3;
    }
    lastPos.set(key, { x, z, v, y, g });
    return v;
  }
  const gradeOf = (key: string) => lastPos.get(key)?.g ?? 0;

  /** あの日の自分（山行記録）：半透明の人 */
  let shade: Person | null = null;
  const faded = new WeakSet<THREE.Material>();
  function syncGhost(s: GameState, dtGame: number, anim: number, fast: number, night: boolean) {
    const drop = () => { if (shade) { scene.remove(shade.root); shade.dispose(); shade = null; } };
    if (!s.ghost || !me || s.sandbox) { drop(); return; }
    const w = ghostPose(s.ghost, s.hours);
    const on = Math.hypot(w.x - s.player.x, w.z - s.player.z) < 160 && ground.inNear(w.x, w.z, 2) && !roomOn;
    if (!on) { if (shade) shade.root.visible = false; return; }
    if (!shade) {
      shade = make({ ...me.outfit });
      if (!shade) return;
      scene.add(shade.root);
    }
    const y = props.groundY(w.x, w.z) ?? ground.surfaceY(w.x, w.z), v = speedOf('ghost', w.x, w.z, dtGame, y);
    shade.root.visible = true;
    shade.update({ x: w.x, y, z: w.z, heading: w.heading, speed: w.moving ? v : 0, grade: gradeOf('ghost'), fatigue: 0, breath: 0, state: w.moving ? 'walk' : 'wait', lamp: night, fast, snow: snowUnder(s, w.x, w.z) }, anim, time);
    // 透かす。道具や服は人どうしで材質を分け合っているので、写しを作って透かす
    shade.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material) || faded.has(m.material)) return;
      const c = m.material.clone();
      c.onBeforeCompile = m.material.onBeforeCompile; c.customProgramCacheKey = m.material.customProgramCacheKey;
      c.transparent = true; c.opacity = 0.5;
      const em = (c as THREE.MeshStandardMaterial).emissive;
      if (em) em.setHex(0x2f6f8a);
      m.material = c; m.castShadow = false;
      faded.add(c);
    });
    setLayer(shade.root, true);
  }

  function* coldPeople(): Generator<Person> { if (me) yield me; yield* members.values(); yield* npcs.values(); }
  function syncPeople(s: GameState, dt: number) {
    if (!peopleReady()) return;
    // 実際の早さ（できごとで ×1 に留めている・歩きを少し早めている、なども入った値）
    const scale = s.rate;
    const anim = Math.min(dt * Math.min(scale, 3), 0.25);
    // 動きの時間に入れていない早送りの分（歩く動きだけ、この分だけ速める）
    const fast = scale / Math.min(scale, 3);
    const p = s.player;
    const winter = s.season.id === 'winter';
    const night = s.light < 0.3;
    const myOutfit = outfitFor(s);
    if (me && outfitKey(myOutfit) !== meKey) { meKey = outfitKey(myOutfit); me.setOutfit(myOutfit); }
    if (!me) {
      me = make(myOutfit);
      meKey = outfitKey(myOutfit);
      if (me) {
        const bs = bodyScale(charaById(p.charaId));
        // 体格はモデルの形にもう出ているので、横幅の差は半分だけ。クマは目の高さが低い
        const w = 1 + (bs.w - 1) * 0.5;
        if (myOutfit.model === BEAR_MODEL) eyeK = 0.55;
        else { me.root.scale.set(w * bs.h, bs.h, w * bs.h); eyeK = bs.h; }
        scene.add(me.root);
      }
    }
    if (me) {
      // 裸族・ゴリラ・クマは服を着ない
      const bare = !!myOutfit.body && myOutfit.body !== 'sport' || myOutfit.model === BEAR_MODEL;
      const jacket = bare ? undefined : p.wearRain ? s.look.rainColor : p.wearDown ? s.look.downColor : undefined;
      const st = p.mode === 'walk' ? s.bear.act === 'guard' ? 'guard' : s.bear.act === 'hide' ? 'gasp' : (p.gasp > 0 || s.wind.brace > 0 ? 'gasp' : p.careful ? 'careful' : 'walk')
        : p.mode === 'rest' || p.mode === 'treat' ? 'sit'
          : p.mode === 'bivouac' ? (night ? 'sleep' : 'sit')
            : p.mode === 'down' || p.mode === 'dead' ? p.mode : p.mode === 'slide' ? 'slide' : 'walk';
      const pose: Pose = {
        x: p.x, y: p.y, z: p.z, heading: p.heading, speed: p.moving ? p.speed : 0, grade: p.grade, fatigue: p.fatigue, breath: p.breath,
        state: st, lamp: p.lampOn, jacket, puffy: !bare && p.wearDown, shiny: !bare && p.wearRain, cover: p.wearRain ? s.look.rainColor : undefined, splint: p.fracture === 2, limp: p.fracture > 0 || charaById(p.charaId).injury === 2,
        fast, snow: snowUnder(s, p.x, p.z), rope: s.koyari?.stage === 'up' ? 'climb' : s.koyari?.stage === 'down' ? 'rappel' : undefined,
        lean: !roomOn && p.mode === 'walk' && s.env.windOut > 9 ? { dir: s.wind.dir, a: 0.2 * Math.min(1, (s.env.windOut - 9) / 22) } : undefined,
      };
      // 救助ヘリのワイヤーで吊り上げられている
      if (roomOn) insidePose(s, pose);
      if (playerHang) Object.assign(pose, { x: playerHang.x, y: playerHang.y, z: playerHang.z, state: 'wait', speed: 0, hang: true });
      // 救助ヘリが近づいてきたら手を振る
      if (heliFocus && !playerHang && (p.mode === 'walk' || p.mode === 'rest') && time - lastWave > 6) { lastWave = time; me.emote('wave'); }
      // 自分の目で見ているとき（景色・撮影の景色）は自分の体を描かない（帽子のつばや髪が目の前を横切ってちらつく）
      // 確認モードで自由に見ているとき、カメラのすぐ前に立っていれば描かない（背中や帽子で見たい物が隠れる）
      const onLens = cam.mode === 'free' && Math.hypot(farCam.position.x - p.x, farCam.position.y - p.y - 1.2, farCam.position.z - p.z) < 2.6;
      me.root.visible = cam.mode !== 'look' && !(roomOn && roomArm < 0.6) && !onLens;
      // ゴールに着いたら喜ぶ
      if (p.mode === 'goal' && lastMode !== 'goal') me.emote('cheer');
      lastMode = p.mode;
      const home = roomOn ? interior.scene : scene;
      if (me.root.parent !== home) home.add(me.root);
      onFloor = roomOn;
      me.update(pose, anim, time);
      onFloor = false;
      setLayer(me.root, true);
    }
    syncFolk(s, dt);
    syncGhost(s, dt * scale, anim, fast, night);
    // 仲間
    for (const [k, m] of s.party.entries()) {
      let pm = members.get(m.id);
      // 仲間も、主人公がヘルメットをかぶるとかぶる
      const base = randomOutfit(m.id * 7 + 3, winter, me?.outfit.model);
      const helm = has(s.gear, 'helmet');
      const mo: Outfit = {
        ...base, jacket: m.color, head: helm && p.helmetOn ? 'helmet' : base.head === 'helmet' ? 'cap' : base.head,
        hat: helm && p.helmetOn ? [0xf2f2f2, 0xe8c020, 0xd03030][m.id % 3] : base.hat, helmetOnPack: helm && !p.helmetOn ? [0xf2f2f2, 0xe8c020, 0xd03030][m.id % 3] : undefined,
        packL: 40, poles: true, axe: winter,
      };
      if (pm && memberKey.get(m.id) !== outfitKey(mo)) { pm.setOutfit(mo); memberKey.set(m.id, outfitKey(mo)); }
      if (!pm) {
        const made = make(mo);
        if (!made) continue;
        pm = made;
        memberKey.set(m.id, outfitKey(mo));
        members.set(m.id, pm);
        scene.add(pm.root);
      }
      if (roomOn && s.inside) {
        // 小屋の中では、あいている席に座って休む
        const seat = ROOMS[s.inside.room].seats[k];
        if (pm.root.parent !== interior.scene) interior.scene.add(pm.root);
        pm.root.visible = !!seat;
        if (seat) seatPose(pm, s.inside, seat, dt, m.fatigue);
        continue;
      }
      if (pm.root.parent !== scene) scene.add(pm.root);
      const v = speedOf(`m${m.id}`, m.x, m.z, dt * scale);
      pm.update({
        x: m.x, y: m.y, z: m.z, heading: m.heading, speed: m.moving ? Math.max(v, m.speed) : 0, grade: p.grade, fatigue: m.fatigue, breath: m.breath,
        state: p.mode === 'rest' || p.mode === 'treat' ? 'sit' : p.mode === 'bivouac' ? (night ? 'sleep' : 'sit') : 'walk', lamp: p.lampOn,
        puffy: winter, shiny: s.weather.now.rain > 0.3, cover: s.weather.now.rain > 0.3 ? m.color : undefined, fast, snow: snowUnder(s, m.x, m.z),
      }, anim, time);
      pm.root.visible = ground.inNear(m.x, m.z, 2);
    }
    for (const [id, pm] of members) if (!s.party.some((m) => m.id === id)) { scene.remove(pm.root); pm.dispose(); members.delete(id); }
    syncKoyari(s, dt * scale, anim, fast);
    // すれ違う人（近い人から。画質が低いときは少なめ）
    // 人だかり（高尾山の山頂や駅）と団体では、少し多めに
    const many = s.npcs.some((n) => n.still || n.queue || n.party >= 4);
    const maxN = quality === 'low' ? (many ? 4 : 3) : quality === 'mid' ? (many ? 8 : 5) : many ? 11 : 6;
    const near = s.npcs
      .map((n) => ({ n, d: Math.hypot(n.x - p.x, n.z - p.z) }))
      .filter((o) => o.d < 160 && ground.inNear(o.n.x, o.n.z, 2))
      .sort((a, b) => a.d - b.d)
      .slice(0, maxN);
    const keep = new Set(near.map((o) => o.n.id));
    for (const [id, pn] of npcs) if (!keep.has(id)) { scene.remove(pn.root); pn.dispose(); npcs.delete(id); lastPos.delete(`n${id}`); }
    for (const { n } of near) {
      let pn = npcs.get(n.id);
      if (!pn) {
        const made = make(npcOutfit(n.look, n.kind, winter, n), true);
        if (!made) continue;
        pn = made;
        npcs.set(n.id, pn);
        scene.add(pn.root);
      }
      const v = speedOf(`n${n.id}`, n.x, n.z, dt * scale, n.y);
      const rain = s.weather.now.rain > 0.3 && n.kind !== 'staff' ? rainColor(n) : undefined;
      pn.update({
        x: n.x, y: n.y, z: n.z, heading: n.heading, speed: n.wait > 0 ? 0 : v, grade: gradeOf(`n${n.id}`), fatigue: (n.look % 50), breath: 0,
        state: n.wait > 0 ? ((n.trouble === 'nowater' || n.trouble === 'hurt') && !n.helped ? 'sit' : 'wait') : 'walk', lamp: night && n.kind !== 'staff' && n.trouble !== 'nolamp',
        jacket: rain, shiny: rain !== undefined, puffy: winter && n.kind !== 'staff', fast,
        cover: rain, snow: snowUnder(s, n.x, n.z),
      }, anim, time);
    }
    // 動物
    const seen = new Set<number>();
    for (const a of s.animals) {
      if (Math.hypot(a.x - p.x, a.z - p.z) > 220 || !ground.inNear(a.x, a.z, 2)) continue;
      seen.add(a.id);
      let av = animals.get(a.id);
      if (!av) {
        av = { v: createAnimal(a.kind, a), kind: a.kind };
        animals.set(a.id, av);
        scene.add(av.v.root);
      }
      av.v.update(a, anim, time, winter || s.season.id === 'spring', dayOfYear(s.season.month, s.season.day) + s.day);
    }
    for (const [id, av] of animals) if (!seen.has(id)) { scene.remove(av.v.root); animals.delete(id); }
  }

  // ---- 小槍：ガイドとロープ
  let koyari: ReturnType<typeof createKoyari> | null = null, koyariOf: Terrain | null = null, kGuide: Person | null = null;
  const kAt = new THREE.Vector3();
  function syncKoyari(s: GameState, dt: number, anim: number, fast: number) {
    if (koyariOf !== s.terrain) { if (koyari) scene.remove(koyari.root); koyari = createKoyari(s.terrain); koyariOf = s.terrain; scene.add(koyari.root); setLayer(koyari.root, true); }
    const k = s.koyari, w = k ? leaderAt(s) : null;
    if (kGuide && !(k?.guide && w)) { scene.remove(kGuide.root); kGuide.dispose(); kGuide = null; }
    if (k?.guide && w) {
      if (!kGuide) { kGuide = make({ ...npcOutfit(2, 'guide', false), poles: false }, true) ?? null; if (kGuide) scene.add(kGuide.root); }
      if (kGuide) {
        const v = speedOf('koyari-guide', w.x, w.z, dt), walk = k.stage === 'go' || k.stage === 'back', up = k.stage === 'back' ? -1 : 1;
        // 確保しているときは、登ってくる人の方（壁の下）を見る
        const face = walk ? Math.atan2(w.dx * up, w.dz * up) : Math.atan2(s.player.x - w.x, s.player.z - w.z);
        kGuide.update({ x: w.x, y: w.y, z: w.z, heading: face, speed: walk && s.player.moving ? v : 0, grade: 0, fatigue: 0, breath: 0, state: walk ? 'walk' : 'wait', lamp: s.light < 0.3, fast }, anim, time);
        setLayer(kGuide.root, true);
      }
    }
    koyari!.update(s, me?.root.position ?? null, w ? kAt.set(w.x, w.y, w.z) : null);
  }

  // ---- 小屋の中の人
  let roomArm = 3;
  /** 自分：部屋の中の位置と向き */
  function insidePose(s: GameState, pose: Pose) {
    const i = s.inside!, [x, z] = roomToWorld(i, i.x, i.z);
    Object.assign(pose, {
      x, z, y: interior.floorY(x, z), heading: i.heading + i.yaw, speed: i.moving ? i.speed : 0, grade: 0, lamp: false, snow: false,
      jacket: undefined, puffy: false, shiny: false, cover: undefined, fast: 1, state: s.player.mode === 'rest' || s.player.mode === 'treat' ? 'sit' : 'walk',
    });
  }
  function seatPose(pm: Person, i: Inside, q: Seat, dt: number, fatigue: number) {
    const [x, z] = roomToWorld(i, q.x, q.z);
    onFloor = true;
    pm.update({ x, z, y: interior.floorY(x, z), heading: q.face + i.yaw, speed: 0, grade: 0, fatigue, breath: 0, state: q.stand ? 'wait' : 'sit', lamp: false }, dt, time);
    onFloor = false;
    setLayer(pm.root, true);
  }
  /** 受付の人と、休んでいる登山者。混みぐあいは季節で変わる（確認モードでは出さない） */
  function syncFolk(s: GameState, dt: number) {
    const i = roomOn ? s.inside! : null, want = new Map<string, { o: Outfit; seat: Seat }>();
    if (i && !s.sandbox) {
      const d = ROOMS[i.room], seed = Math.abs(Math.round(i.cx * 7 + i.cz * 3)) + s.day * 11;
      if (i.manned && d.staff) want.set('staff', { o: npcOutfit(seed, 'staff', false), seat: { ...d.staff, stand: true } });
      const max = quality === 'low' ? 1 : quality === 'mid' ? 2 : 4, free = d.seats.slice(s.party.length);
      const n = Math.min(max, free.length, Math.round(free.length * s.season.crowd * (i.manned ? 0.9 : 0.3)));
      for (let k = 0; k < n; k++) want.set(`g${k}`, { o: { ...randomOutfit(seed + k * 37 + 5, false), packL: 0, poles: false, axe: false, mat: false, head: 'none', eyes: undefined }, seat: free[k] });
    }
    for (const [k, pm] of folk) if (!want.has(k)) { pm.root.parent?.remove(pm.root); pm.dispose(); folk.delete(k); }
    for (const [k, { o, seat }] of want) {
      let pm = folk.get(k);
      if (!pm) {
        const made = make(o, true);
        if (!made) continue;
        pm = made; folk.set(k, pm); interior.scene.add(pm.root);
      }
      seatPose(pm, i!, seat, dt, 20);
    }
  }
  /** 部屋の中のカメラ：壁・天井の中に入らないように、自分の後ろへ引く */
  function insideCamera(s: GameState, dt: number) {
    const i = s.inside!, d = ROOMS[i.room], [px, pz] = roomToWorld(i, i.x, i.z);
    for (const c of [farCam, nearCam]) if (c.fov !== 62) { c.fov = 62; c.updateProjectionMatrix(); }
    expo = 0;
    const eye = (cam.mode === 'look' ? 1.6 : 1.35) * eyeK;
    tmp.set(px, interior.floorY(px, pz) + eye, pz);
    if (!haveTarget || tmp.distanceTo(target) > 3) { target.copy(tmp); haveTarget = true; } else target.lerp(tmp, ease(12, dt));
    const pos = farCam.position, cp = Math.cos(cam.pitch), fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    farCam.up.set(0, 1, 0);
    if (cam.mode === 'look') {
      pos.copy(target);
      farCam.lookAt(pos.x + fx * cp, pos.y - Math.sin(cam.pitch), pos.z + fz * cp);
    } else {
      const [ux, uz] = dirToRoom(i.yaw, -fx, -fz), [tx, tz] = dirToRoom(i.yaw, target.x - i.cx, target.z - i.cz);
      const room = (p: number, u: number, lim: number) => (Math.abs(u) < 1e-4 ? 99 : ((u > 0 ? lim : -lim) - p) / u);
      const want = Math.min(3.6, cam.dist * 0.4), free = Math.max(0.05, Math.min(room(tx, ux, d.hw - 0.22), room(tz, uz, d.hd - 0.22)));
      let arm = Math.min(want * cp, free);
      // ストーブの煙突が自分との間に入るときは、その手前まで寄る
      const st = d.furn.find((f) => f.k === 'stove');
      if (st) {
        const a = (st.x - tx) * ux + (st.z - tz) * uz, off = Math.abs((st.x - tx) * uz - (st.z - tz) * ux);
        if (a > 0 && a < arm + 0.3 && off < 0.4) arm = Math.max(0.9, a - 0.35);
      }
      camArm = arm < camArm ? arm : camArm + (arm - camArm) * ease(3, dt);
      // 後ろが壁で引けないときは、上から見下ろす
      const up = Math.max(want * Math.sin(Math.max(-0.1, cam.pitch)), (1 - Math.min(1, camArm / 1.9)) * 0.55);
      pos.set(target.x - fx * camArm, Math.min(i.y + d.h - 0.34, target.y + up), target.z - fz * camArm);
      roomArm = pos.distanceTo(target);
      farCam.lookAt(target.x + fx * 0.6, target.y - 0.12, target.z + fz * 0.6);
    }
    farCam.updateMatrixWorld();
    nearCam.position.copy(farCam.position);
    nearCam.quaternion.copy(farCam.quaternion);
    nearCam.updateMatrixWorld();
  }

  /** 地面（ヘリポートの床・鉄骨の台・登山道の段）の高さ */
  const groundOf = (x: number, z: number) => props.groundY(x, z) ?? ground.surfaceY(x, z);

  function rescuerOutfit(): Outfit {
    return {
      ...randomOutfit(7, false), model: GUIDE_MODELS[0], jacket: 0xe25a18, pack: 0x2a2a2a, hat: 0xf4f4f4, head: 'helmet',
      packL: 0, poles: false, axe: false, mat: false, gloves: 0x1e1e1e, eyes: 'sun',
    };
  }

  function syncHelis(s: GameState, dt: number) {
    playerHang = null;
    heliFocus = null;
    const p = s.player;
    const seen = new Set<number>();
    for (const h of s.helis) {
      seen.add(h.id);
      let hv = helis.get(h.id);
      if (!hv) {
        hv = { v: createHeli(h.kind), rescuer: null, victim: null, look: h.id * 13 + 5 };
        helis.set(h.id, hv);
        scene.add(hv.v.root);
      }
      const pose = heliPose(h);
      // 描いている地面（床・台）に合わせる。行き先に近いほど強く
      const gy = h.forPlayer && me ? groundOf(p.x, p.z) : groundOf(h.x, h.z);
      const k = 1 - smoothstep(150, 600, Math.hypot(pose.x - h.x, pose.z - h.z));
      pose.y += (gy - h.y) * k;
      const camD = Math.hypot(pose.x - farCam.position.x, pose.z - farCam.position.z);
      hv.v.root.visible = camD < 9000;
      hv.v.update(pose, h, gy, dt, time);
      setLayer(hv.v.root, camD < 1250 && ground.inNear(pose.x, pose.z, 15));
      // 砂ぼこり（ダウンウォッシュ）
      if (pose.agl < 22 && pose.phase !== 'in' && camD < 400 && Math.random() < dt * 14 * (1 - pose.agl / 22)) {
        const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 5;
        const at = new THREE.Vector3(h.x + Math.cos(a) * r, gy + 0.3, h.z + Math.sin(a) * r);
        puff(at, 0xb9ad96, 1, 6, 1.6, new THREE.Vector3(Math.cos(a), 0.15, Math.sin(a)));
      }
      if (h.job !== 'hoist') continue;
      // ---- 吊り上げ：隊員がワイヤーで降り、けが人と一緒に上がる
      hv.v.hook(hookV);
      const fwdX = Math.sin(pose.yaw), fwdZ = Math.cos(pose.yaw);
      const showRescuer = pose.load === 'rescuer' || pose.load === 'pair';
      if (showRescuer && !hv.rescuer) {
        hv.rescuer = make(rescuerOutfit());
        if (hv.rescuer) { scene.add(hv.rescuer.root); setLayer(hv.rescuer.root, true); }
      }
      if (hv.rescuer) {
        hv.rescuer.root.visible = showRescuer;
        if (showRescuer) {
          const down = pose.rescuerDown;
          const rx = down ? h.x + fwdZ * 0.9 : hookV.x, rz = down ? h.z - fwdX * 0.9 : hookV.z;
          hv.rescuer.update({
            x: rx, y: down ? groundOf(rx, rz) : hookV.y - HARNESS, z: rz, heading: pose.yaw + Math.PI / 2 + (down ? Math.PI : 0), speed: 0, grade: 0, fatigue: 0, breath: 0,
            state: down ? 'wait' : 'wait', lamp: s.light < 0.4, hang: !down,
          }, dt, time);
          setLayer(hv.rescuer.root, true);
        }
      }
      const inside = pose.phase === 'out' || (pose.phase === 'work' && pose.line < 0.5 && pose.load === 'none' && h.t > FLY_IN + 60);
      if (h.forPlayer) {
        // 自分：隊員と並んで吊られる
        if (pose.load === 'pair' || inside) {
          playerHang = hangV.set(hookV.x - fwdZ * 0.45, hookV.y - HARNESS, hookV.z + fwdX * 0.45);
        }
        focusV.set(pose.x, pose.y + 1.5, pose.z);
        if (h.t > FLY_IN - 70) heliFocus = focusV;
        continue;
      }
      // ほかの人のけが人：寝ている → 一緒に吊り上げられる → 機内へ
      if (!hv.victim && camDist(h.x, h.z) < 300) {
        hv.victim = make(randomOutfit(hv.look, s.season.id === 'winter'), true);
        if (hv.victim) { scene.add(hv.victim.root); setLayer(hv.victim.root, true); }
      }
      if (hv.victim) {
        const hang = pose.load === 'pair';
        hv.victim.root.visible = !inside && camDist(h.x, h.z) < 400;
        hv.victim.update({
          x: hang ? hookV.x - fwdZ * 0.45 : h.x, y: hang ? hookV.y - HARNESS : groundOf(h.x, h.z), z: hang ? hookV.z + fwdX * 0.45 : h.z,
          heading: pose.yaw, speed: 0, grade: 0, fatigue: 60, breath: 0, state: hang ? 'wait' : 'down', lamp: false, hang, splint: true,
        }, dt, time);
      }
    }
    for (const [id, hv] of helis) if (!seen.has(id)) disposeHeli(id, hv);
  }
  const camDist = (x: number, z: number) => Math.hypot(x - farCam.position.x, z - farCam.position.z);
  function disposeHeli(id: number, hv: { v: HeliView; rescuer: Person | null; victim: Person | null }) {
    scene.remove(hv.v.root); hv.v.dispose();
    for (const pm of [hv.rescuer, hv.victim]) if (pm) { scene.remove(pm.root); pm.dispose(); }
    helis.delete(id);
  }

  function clearPeople() {
    for (const [id, hv] of [...helis]) disposeHeli(id, hv);
    playerHang = null;
    heliFocus = null;
    for (const pm of [me, ...members.values(), ...npcs.values(), ...folk.values()]) if (pm) { pm.root.parent?.remove(pm.root); pm.dispose(); }
    folk.clear();
    me = null;
    meKey = '';
    memberKey.clear();
    members.clear(); npcs.clear(); lastPos.clear();
    for (const av of animals.values()) scene.remove(av.v.root);
    animals.clear();
    labels.clear();
    signs.clear();
    crags.clear(); ridgeCrags.clear(); hokenRock.clear(); canopy.clear(); stones.clear();
    cine = null;
    photo = null;
  }

  // ---- カメラ
  const tmp = new THREE.Vector3();
  const cpos = new THREE.Vector3(), clook = new THREE.Vector3();
  function cineCamera(c: Cine, dt: number) {
    const t = terrain!;
    c.t += dt;
    const u = clamp(c.t / c.dur, 0, 1), e = u * u * (3 - 2 * u);
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    const at = c.at;
    if (c.kind === 'summit') {
      // 背中から舞い上がり、山頂を回り込んで景色を見せる
      const a = c.yaw + Math.PI + e * Math.PI * 1.15, r = 3.5 + e * 24, h = 1.0 + e * 10;
      cpos.set(at.x + Math.sin(a) * r, at.y + h, at.z + Math.cos(a) * r);
      clook.set(at.x, at.y + 1.3 - e * 0.5, at.z);
    } else if (c.kind === 'depart') {
      const r = 70 - e * 62, h = 45 - e * 42, a = c.yaw + Math.PI + 0.7 * (1 - e);
      cpos.set(at.x + Math.sin(a) * r, at.y + h, at.z + Math.cos(a) * r);
      clook.set(at.x + fx * 6 * (1 - e), at.y + 1.3, at.z + fz * 6 * (1 - e));
    } else if (c.kind === 'goal') {
      const r = 5 + e * 40, h = 1.6 + e * 22, a = c.yaw + 0.4 + e * 0.8;
      cpos.set(at.x + Math.sin(a) * r, at.y + h, at.z + Math.cos(a) * r);
      clook.set(at.x, at.y + 1.2, at.z);
    } else if (c.kind === 'sunrise') {
      // 太陽を背にした主人公の影絵
      const sx = c.sun.x, sz = c.sun.z, l = Math.hypot(sx, sz) || 1;
      const dx = sx / l, dz = sz / l;
      const r = 6 - e * 2.5;
      cpos.set(at.x - dx * r + dz * 1.5, at.y + 1.1 + e * 0.6, at.z - dz * r - dx * 1.5);
      clook.set(at.x + dx * 60, at.y + 4 + e * 8, at.z + dz * 60);
    } else if (c.kind === 'animal') {
      const tg = c.tg, a = Math.atan2(tg.x - at.x, tg.z - at.z) + Math.PI / 2 + e * 0.8;
      cpos.set(tg.x + Math.sin(a) * (3.2 - e), tg.y + 0.7, tg.z + Math.cos(a) * (3.2 - e));
      clook.set(tg.x, tg.y + 0.35, tg.z);
    } else if (c.kind === 'bear') {
      // クマの肩ごしに主人公を見る
      const tg = c.tg, dx = at.x - tg.x, dz = at.z - tg.z, l = Math.hypot(dx, dz) || 1;
      cpos.set(tg.x - (dx / l) * 2.5 + (dz / l) * 1.2, tg.y + 1.3, tg.z - (dz / l) * 2.5 - (dx / l) * 1.2);
      clook.set(at.x, at.y + 1.2, at.z);
      shake = Math.max(shake, 0.4);
    } else {
      // 難所：横から稜線を見わたす
      const sx = Math.cos(c.yaw), sz = -Math.sin(c.yaw);
      cpos.set(at.x + sx * 38 + fx * (-14 + 28 * e), at.y + 16 - e * 4, at.z + sz * 38 + fz * (-14 + 28 * e));
      clook.set(at.x + fx * 25, at.y, at.z + fz * 25);
    }
    if (inField(t, cpos.x, cpos.z)) {
      const gy = (ground.inNear(cpos.x, cpos.z) ? heightAt(t, cpos.x, cpos.z) : heightBase(t, cpos.x, cpos.z)) + 0.7;
      if (cpos.y < gy) cpos.y = gy;
    }
    farCam.position.copy(cpos);
    farCam.up.set(0, 1, 0);
    farCam.lookAt(clook);
    if (!c.mid && u > 0.55) { c.mid = true; c.onMid?.(); }
    if (u >= 1) endCine();
  }
  function endCine() {
    const c = cine;
    if (!c) return;
    cine = null;
    if (!c.mid) c.onMid?.();
    c.onEnd?.();
  }
  /** 確認用：カメラの位置と見る所を決め打ちにする（自動テストの撮影） */
  const camOverride: { pos: THREE.Vector3 | null; look: THREE.Vector3 } = { pos: null, look: new THREE.Vector3() };
  // ハシゴ・鎖場の高度感：足もとが切れ落ちている所では、画角を少し広げ、カメラを谷の側へ出して下が見えるようにする
  let shutter: { h: number; gain: number } | null = null;
  function exposureCam(s: GameState | null, px: number, pz: number, dt: number) {
    const t = terrain!;
    let want = 0;
    if (s && !cine && cam.mode === 'follow') {
      const f = props.featAt(px, pz);
      if (f === 'ladder' || f === 'ledge' || f === 'chain' || f === 'rock') {
        const [gx, gz] = gradAt(t, px, pz);
        const g = Math.hypot(gx, gz);
        if (g > 0.6) {
          want = clamp((g - 0.6) / 1.1, 0, 1);
          expoDir.lerp(new THREE.Vector2(-gx / g, -gz / g), Math.min(1, dt * 1.5));
        }
      }
    }
    if (calm) want = 0;
    expo += (want - expo) * Math.min(1, dt * 1.2);
    const fov = baseFov + 9 * expo;
    if (Math.abs(farCam.fov - fov) > 0.05) for (const c of [farCam, nearCam]) { c.fov = fov; c.updateProjectionMatrix(); }
  }

  function placeCamera(s: GameState | null, dt: number, title?: TitleScene) {
    const t = terrain;
    if (!t) return;
    if (camOverride.pos) {
      farCam.position.copy(camOverride.pos);
      farCam.up.set(0, 1, 0);
      farCam.lookAt(camOverride.look);
      farCam.updateMatrixWorld();
      nearCam.position.copy(farCam.position);
      nearCam.quaternion.copy(farCam.quaternion);
      nearCam.updateMatrixWorld();
      return;
    }
    if (cine && s) {
      cineCamera(cine, dt);
      if (shake > 0) farCam.position.addScalar((Math.random() - 0.5) * shake * 0.3);
      farCam.updateMatrixWorld();
      nearCam.position.copy(farCam.position);
      nearCam.quaternion.copy(farCam.quaternion);
      nearCam.updateMatrixWorld();
      target.set(s.player.x, s.player.y + 1.45 * eyeK, s.player.z);
      return;
    }
    if (cam.mode === 'free') {
      // 確認モード：見る点のまわりを、なぞって回し・寄って・引いて見る（地面にはもぐらない）
      exposureCam(null, 0, 0, dt);
      const f = cam.focus;
      target.set(f.x, f.y, f.z);
      haveTarget = false;
      const cp = Math.cos(cam.pitch), d = cam.dist;
      const pos = farCam.position;
      pos.set(f.x - Math.sin(cam.yaw) * d * cp, f.y + d * Math.sin(cam.pitch), f.z - Math.cos(cam.yaw) * d * cp);
      if (inField(t, pos.x, pos.z)) {
        const gy = (ground.inNear(pos.x, pos.z) ? Math.max(heightAt(t, pos.x, pos.z), ground.surfaceY(pos.x, pos.z)) : heightBase(t, pos.x, pos.z)) + 0.6;
        if (pos.y < gy) pos.y = gy;
      }
      farCam.up.set(0, 1, 0);
      farCam.lookAt(target);
      farCam.updateMatrixWorld();
      nearCam.position.copy(farCam.position);
      nearCam.quaternion.copy(farCam.quaternion);
      nearCam.updateMatrixWorld();
      return;
    }
    if (roomOn && s) { insideCamera(s, dt); return; }
    let px: number, py: number, pz: number;
    if (s) {
      px = s.player.x; py = s.player.y; pz = s.player.z;
      if (playerHang) { px = playerHang.x; py = playerHang.y; pz = playerHang.z; }
    } else if (title) {
      px = title.x; pz = title.z; py = heightAt(t, px, pz);
      cam.yaw += dt * 0.025;
    } else return;
    exposureCam(s, px, pz, dt);
    const eye = (cam.mode === 'look' ? 1.62 : 1.45) * eyeK;
    tmp.set(px, py + eye, pz);
    if (!haveTarget || tmp.distanceTo(target) > 40) { target.copy(tmp); haveTarget = true; }
    else if (calm) {
      // 酔いにくくする：段差や足の上げ下ろしの上下を、ゆっくり追う（離れすぎたら追いつく）
      const dy = tmp.y - target.y;
      target.x += (tmp.x - target.x) * ease(10, dt); target.z += (tmp.z - target.z) * ease(10, dt);
      target.y += dy * ease(1.6 + Math.abs(dy) * 2.5, dt);
    } else target.lerp(tmp, ease(10, dt));
    if (glide) {
      if (cam.mode !== 'follow' || photo || glide.dist !== cam.dist || glide.pitch !== cam.pitch) glide = null;
      else {
        const k = ease(7, dt);
        cam.dist += (camHome.dist - cam.dist) * k; cam.pitch += (camHome.pitch - cam.pitch) * k;
        if (Math.abs(cam.dist - camHome.dist) < 0.02) { Object.assign(cam, camHome); glide = null; } else glide = { dist: cam.dist, pitch: cam.pitch };
      }
    }
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
    const pos = farCam.position;
    if (cam.mode === 'look') {
      pos.copy(target);
      const look = new THREE.Vector3(fx * Math.cos(-cam.pitch), Math.sin(-cam.pitch), fz * Math.cos(-cam.pitch));
      farCam.up.set(0, 1, 0);
      farCam.lookAt(pos.clone().add(look));
    } else {
      const d = cam.dist;
      pos.set(target.x - fx * d * Math.cos(cam.pitch), target.y + d * Math.sin(cam.pitch), target.z - fz * d * Math.cos(cam.pitch));
      if (expo > 0.01) {
        // 谷の側へ出て少し下から：岩壁と足もとの高さが入るように。風で少しゆらぐ
        pos.x += expoDir.x * 2.6 * expo;
        pos.z += expoDir.y * 2.6 * expo;
        pos.y -= 0.9 * expo;
        pos.x += Math.sin(time * 0.9) * 0.06 * expo;
        pos.y += Math.sin(time * 1.3 + 1) * 0.04 * expo;
      }
      // 地面にめりこまない
      const gAt = (x: number, z: number) => (ground.inNear(x, z) ? Math.max(heightAt(t, x, z), ground.surfaceY(x, z)) : heightBase(t, x, z));
      if (inField(t, pos.x, pos.z)) {
        const gy = gAt(pos.x, pos.z) + 0.9;
        // 自分とのあいだに岩（切り立った岩壁）があれば、見えるところまでカメラを上げる。
        // 要る高さを 0.3 m 刻みで探し、実際に上げる量はなめらかに追う（毎フレーム 1.2 m 刻みで決め直すと、カメラが跳ねていた）
        // 地面からの高さ（0.9 m）も同じ量に入れ、カメラの下の岩や段の凸凹がそのまま上下の揺れにならないようにする
        const base = Math.max(0, gy - pos.y);
        const clear = (n: number) => {
          for (let k = 2; k < 12; k++) {
            const f = k / 12, qx = target.x + (pos.x - target.x) * f, qz = target.z + (pos.z - target.z) * f;
            if (target.y + (pos.y + n - target.y) * f < gAt(qx, qz) + 0.35) return false;
          }
          return true;
        };
        let need = base;
        for (let it = 0; it < 32 && !clear(need); it++) need += 0.3;
        if (need > base) {
          // 0.3 m の刻みの間を詰める（要る高さが刻みの間で行き来して揺れないように）
          let lo = need - 0.3, hi = need;
          for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2; if (clear(m)) hi = m; else lo = m; }
          need = hi;
        }
        camLift = cameraLift(camLift, need, dt);
        pos.y += camLift;
        // 追いつくまでのあいだも、地面にはもぐらない
        if (pos.y < gy - 0.5) pos.y = gy - 0.5;
        // 小屋：頭とカメラのあいだに小屋があれば、小屋の手前までカメラを寄せる（中に入ったり、壁しか見えなくなったりしない）。
        // 小屋がすぐ後ろ（2 m 以内）で寄せきれないときは、屋根の上から見下ろす。寄せるのはすぐ、離れるのはゆっくり
        const boxes = hutBoxesNear(t, target.x, target.z, d + 25);
        let arm = 1;
        if (boxes.length) {
          const len = target.distanceTo(pos);
          const f = boxHit(target.x, target.y, target.z, pos.x, pos.y, pos.z, boxes) || boxHit(target.x, target.y, target.z, pos.x, pos.y, pos.z, boxes, 0.05);
          if (f < 1) {
            if (f * len >= 2) arm = Math.max(0.12, (f * len - 0.5) / len);
            else if (cam.manual <= 0 && !photo && s && (s.auto || !s.player.moving)) {
              // 自分で向きを決めていないとき（止まっている・自動で歩いている）は、カメラを引ける向きへ回り込む。
              // スティックで歩いている間は回さない（押した向きが変わって、ぐるぐる回ってしまう）
              const a = clearYaw(target.x, target.y, target.z, cam.yaw, cam.pitch, d, boxes);
              cam.yaw += Math.sign(a - cam.yaw) * Math.min(Math.abs(a - cam.yaw), 2.5 * dt);
              arm = Math.max(0.12, (f * len - 0.1) / len);
            } else {
              // 屋根の上へ：線が箱の上を通るまで上げる
              let up = 0;
              while (up < 14 && boxHit(target.x, target.y, target.z, pos.x, pos.y + up, pos.z, boxes) < 1) up += 0.5;
              pos.y += up;
            }
          }
        }
        camArm = arm < camArm ? arm : camArm + (arm - camArm) * ease(2.5, dt);
        if (camArm < 0.999) {
          pos.x = target.x + (pos.x - target.x) * camArm;
          pos.y = target.y + (pos.y - target.y) * camArm;
          pos.z = target.z + (pos.z - target.z) * camArm;
          const g2 = gAt(pos.x, pos.z) + 0.5;
          if (pos.y < g2) pos.y = g2;
        }
      } else { camLift = 0; camArm = 1; }
      farCam.lookAt(target.x, target.y + Math.min(2, d * 0.04), target.z);
      // 救助ヘリが来るとき：少し離れて、自分とヘリの両方が入るように見上げる
      if (heliFocus && cam.manual <= 0) {
        const hx = heliFocus.x - target.x, hz = heliFocus.z - target.z, hd = Math.hypot(hx, hz);
        // 真上にいるときは、いまのカメラの向きの後ろから。遠いときはヘリの来る向きの反対から
        const bx = hd > 25 ? -hx / hd : -fx, bz = hd > 25 ? -hz / hd : -fz;
        const span = heliFocus.y - target.y;
        const near = hd < 60;
        const dd = near ? clamp(span * 0.95, 12, 40) : Math.max(d, 14);
        pos.set(target.x + bx * dd + bz * dd * 0.3, target.y + 2.5, target.z + bz * dd - bx * dd * 0.3);
        if (inField(t, pos.x, pos.z)) pos.y = Math.max(pos.y, heightAt(t, pos.x, pos.z) + 1.6);
        // 近いときは自分とヘリの真ん中、遠いときは自分から少しヘリのほうを見上げる
        const k = near ? 0.48 : Math.min(0.4, 30 / Math.max(30, heliFocus.distanceTo(target)));
        farCam.lookAt(target.x + hx * k * (near ? 1 : 0.6), target.y + span * k, target.z + hz * k * (near ? 1 : 0.6));
      }
    }
    // 地震・落石で揺れる
    if (shake > 0) {
      pos.x += (Math.random() - 0.5) * shake * 0.5;
      pos.y += (Math.random() - 0.5) * shake * 0.5;
      pos.z += (Math.random() - 0.5) * shake * 0.5;
    }
    farCam.updateMatrixWorld();
    nearCam.position.copy(farCam.position);
    nearCam.quaternion.copy(farCam.quaternion);
    nearCam.updateMatrixWorld();
  }

  // ---- 描く
  function render(s: GameState | null, dt: number, title?: TitleScene) {
    time += dt;
    U.uTime.value = time;
    if (s) {
      const a = coverLine(s.cover.cold), b = coverLine(s.cover.sun);
      U.uFresh.value.set(a.y, a.amt, b.y, b.amt); U.uFreshT.value = s.cover.tree;
      U.uScour.value = (s.terrain.region.id === 'kisokoma' || s.terrain.region.id === 'akadake') && s.season.id === 'winter' ? 0.9 * (1 - s.weather.now.snowfall) : 0;
      const fr = s.cover.frost, wd = s.wind.dir;
      U.uFrost.value.set(fr.shade, fr.sun); U.uPillar.value.set(fr.pillar, fr.mud); U.uLeafNew.value = litterFresh(s.season, s.player.y + s.terrain.region.vegShift * 0.5);
      U.uRimeT.value.set(rimeLine(s.terrain.region.id), fr.rime, -Math.sin(wd), -Math.cos(wd)); U.uWet.value = s.cover.wet; U.uPud.value = quality === 'low' ? 0 : s.cover.wet;
    } else { U.uFresh.value.set(1e5, 0, 1e5, 0); U.uFrost.value.set(0, 0); U.uPillar.value.set(0, 0); U.uRimeT.value.y = 0; U.uFreshT.value = U.uWet.value = U.uPud.value = 0; }
    if (s) { const wv = Math.min(30, s.env.windOut); U.uWindV.value.set(Math.sin(s.wind.dir) * wv, Math.cos(s.wind.dir) * wv); }
    if (s !== gameRef) {
      clearPeople();
      gameRef = s;
      haveTarget = false;
    }
    const t = s?.terrain ?? terrain;
    if (t && t !== terrain) setTerrain(t);
    if (!terrain) { renderer.clear(); return; }
    if (s && !photo && cam.mode === 'follow' && cam.manual <= 0 && s.player.moving && s.player.mode === 'walk') {
      // ハシゴ・鎖場を下りるときは、後ろ（岩壁の中）からではなく谷の側から、壁に向かう自分を見る
      let want = s.player.heading;
      let pinned = false;
      if (expo > 0.2) {
        const ux = -expoDir.x, uz = -expoDir.y;
        if (Math.sin(want) * ux + Math.cos(want) * uz < -0.2) { want = Math.atan2(ux, uz); pinned = true; }
      }
      let d = want - cam.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      // 自分で歩くとき（スティック・方向キー）は、カメラは回さない。入力は画面の向きが基準なので、
      // 歩く向きをカメラが追うと「横を押す→カメラが回る→さらに横へ」とぐるぐる回ってしまう。
      // ほぼまっすぐ前（±25° 以内）に歩いているときだけ、道の曲がりに合わせてゆっくり後ろへ回り込む。
      let rate = s.auto ? 1.1 : 0;
      if (!s.auto) {
        const c = Math.cos(d), c0 = Math.cos(0.44);
        rate = pinned ? 0.7 : c > c0 ? 0.45 * (c - c0) / (1 - c0) : 0;
      }
      if (calm) rate *= 0.5;
      cam.yaw += d * Math.min(1, dt * rate);
    }
    cam.manual = Math.max(0, cam.manual - dt);
    shake = Math.max(0, shake - dt * 2.5);
    if (s) shake = Math.max(shake, shakeAmp(s.quake) * 0.9);
    if (calm) shake = 0;
    // 小屋の中：部屋を用意して、部屋にかかる外の物（その小屋の建物・地面のふくらみ）は描かない
    {
      const i = s?.inside && !cine ? s.inside : null;
      if (!!i !== roomOn) { haveTarget = false; camArm = 1; camLift = 0; }
      roomOn = !!i;
      interior.show(i);
      props.hideHut(i?.placeId ?? null);
      const d = i && ROOMS[i.room];
      if (i && d) { U.uRoom.value.set(i.cx, i.cz, Math.sin(i.yaw), Math.cos(i.yaw)); U.uRoomH.value.set(d.hw + 0.12, d.hd + 0.12, 1); } else U.uRoomH.value.z = 0;
      const g = seen.gl;
      // 小屋の中は窓ごしの札だけ。ブロッケンの霧の向こうの札は隠す
      labels.setGate(i ? (x, y, z) => interior.through(farCam.position, x, y, z) : g && glory.a > 0.2 ? (x, y, z) => {
        const c = farCam.position, dx = x - c.x, dy = y - c.y, dz = z - c.z, l = Math.hypot(dx, dy, dz);
        return l < 60 || (dx * g.x + dy * g.y + dz * g.z) / l < 0.95;
      } : null);
    }
    placeCamera(s, dt, title);
    const cp = farCam.position;
    // 細かく描く範囲の中心：ふだんは自分、確認モードでは見ている点
    const free = cam.mode === 'free' && !!s;
    const px = free ? cam.focus.x : s ? s.player.x : title!.x, pz = free ? cam.focus.z : s ? s.player.z : title!.z;
    // 足もとの細かい四角が、遠くまで引いたカメラからも切れずに見えるように、描く奥行きを延ばす
    {
      const away = Math.hypot(cp.x - px, cp.z - pz, free ? cp.y - cam.focus.y : 0), f = away > 800 ? Math.ceil((away + 650) / 200) * 200 : 1400;
      if (nearCam.far !== f) { nearCam.far = f; nearCam.near = f > 1400 ? 0.5 : 0.12; nearCam.updateProjectionMatrix(); }
    }
    // 地面・木
    const moved = ground.update(cp, px, pz);
    const redo = moved || Math.hypot(px - props.lastCenter.x, pz - props.lastCenter.y) > 90;
    if (redo) {
      props.rebuild(terrain, px, pz, ground.inNear, ground.surfaceY, ground.outY);
      marks.rebuild(terrain, px, pz, ground.inNear, ground.surfaceY);
      ridgeCrags.rebuild(terrain, px, pz, ground.surfaceY);
      tors.update(terrain, px, pz); akaRocks.update(terrain);
      crags.rebuild(terrain, px, pz, ground.inNear, ground.surfaceY);
    }
    tors.refine(terrain, px, pz);
    hokenRock.rebuild(terrain, px, pz, ground.surfaceY);
    const fine = quality === 'low' ? 0.35 : quality === 'mid' ? 0.65 : 1;
    // 確認モードではカメラが見る先から離れるので、細かい葉と石はカメラのまわりに置く
    const off = Math.hypot(cp.x - px, cp.z - pz) > 16, nx = off ? cp.x : px, nz = off ? cp.z : pz, close = off && !ground.inNear(nx, nz, 48);
    canopy.rebuild(terrain, px, pz, ground.surfaceY, ground.inNear, fine, close ? px : nx, close ? pz : nz);
    stones.update(terrain, px, pz, ground.surfaceY, ground.inNear, fine, close ? px : nx, close ? pz : nz);
    if (s) visitors.update(dt, px, pz);
    if (s) hives.update(s, dt, (x, z) => ground.surfaceY(x, z));
    if (s) snowFx.update(s, px, pz, ground.surfaceY, ground.inNear, redo);
    cliffs.update(terrain, px, pz, !!s && !roomOn, ground.surfaceY, redo);
    alpine.update(terrain, px, pz, ground.surfaceY, ground.inNear, quality === 'low' ? 0.35 : quality === 'mid' ? 0.65 : 1, redo);
    const nc = ground.nearCenter;
    sky.setNearRect(new THREE.Vector4(nc.x - NEAR_H, nc.y - NEAR_H, nc.x + NEAR_H, nc.y + NEAR_H));
    // 空と光
    const hour = s ? s.clock : title!.hour;
    const sun = s ? s.sun : null;
    let elev: number, azim: number;
    if (sun) { elev = sun.elev; azim = sun.azim; } else {
      const sp = sunPosition(title!.doy, title!.hour);
      elev = sp.elev; azim = sp.azim;
    }
    const w = s?.weather;
    const seaNow = s ? cloudSea(s) : null, gl = s ? brocken(s) : null;
    seen.sea = seaNow; seen.gl = gl;
    sky.update(s, cp, {
      hour: hour + (shutter?.h ?? 0), sunElev: elev, sunAzim: azim, kind: w ? w.kind : title!.weather,
      fog: w ? w.now.fog : 0.000012, cloud: w ? w.now.cloud : 0.1, py: s ? s.player.y : cp.y,
      sea: s ? null : title!.sea ? 1 : null, seaNow,
      doy: s ? dayOfYear(s.season.month, s.season.day) + s.day : title!.doy,
    });
    const day = U.uDay.value;
    if (s) glory.update(gl, gloryAt.set(s.player.x, s.player.y + 1.6, s.player.z), dt, day); else glory.mesh.visible = false;
    skyShow.update(s, cp, px, pz, dt, quality === 'low', roomOn);
    // 小屋の窓：消灯のあとは入口の明かりだけ。閉まっている小屋は、形を作るときに明かりを外してある（props.ts）
    props.setNight(smoothstep(0.55, 0.1, day) * (s ? hutLit(terrain.region.id, hour) : 1));
    marks.setNight(smoothstep(0.55, 0.1, day));
    { const q = s?.season; if (q) { const [month, day] = monthDay(s!); rideDay.month = month; rideDay.day = day; rideDay.off = dayOf(q, s!.day).off; } marks.update(dt, hour, ground.inNear, px, pz, rideDay); }
    city.update({ sunElev: elev, clock: hour, over: U.uOvercast.value, seaY: sky.seaY, seaA: sky.seaK, px: renderer.getPixelRatio() * (renderer.domElement.clientHeight || 600) / 700, dt });
    renderer.toneMappingExposure = (1.12 + 0.85 * (1 - day)) * (shutter?.gain ?? 1);
    U.uTarget.value.copy(target);
    // カメラと自分のあいだの岩を透かすのは、ふだんの追うカメラだけ（確認モード・決め打ちのカメラでは透かさない）
    if (roomOn || cam.mode !== 'follow' || !s || cine || photo || camOverride.pos) U.uTarget.value.y = -1e6;
    U.uCamFade.value = cam.mode === 'look' ? 1.3 : 4.5;
    // 雷の光
    sky.stars.step(dt);
    if (s && s.weather.kind === 'thunder' && Math.random() < dt * 0.1) {
      const d = 700 + Math.random() * 6300;
      flash = 0.18;
      flashK = clamp(1.3 - d / 7000, 0.3, 1.2);
      onBolt?.(d);
    }
    flash = Math.max(0, flash - dt);
    if (flash > 0) sky.hemi.intensity += 3 * flashK * (flash / 0.18);
    // 影は近景の四角の中だけ。昼・晴れのときだけ
    const shadows = quality !== 'low' && !saver && sky.sun.intensity > 0.6;
    // ヘッドランプ
    if (s && me && s.player.lampOn && day < 0.6 && !roomOn) {
      me.headWorld(lamp.position);
      const hx = Math.sin(s.player.heading), hz = Math.cos(s.player.heading);
      lamp.target.position.set(lamp.position.x + hx * 8, lamp.position.y - 2.6, lamp.position.z + hz * 8);
      lamp.color.set(s.player.lampRed ? 0xff3020 : 0xfff2dc);
      lamp.intensity = (s.player.lampRed ? 110 : 260) * (1 - day / 0.6);
    } else lamp.intensity = 0;
    if (s) {
      syncHelis(s, dt);
      syncPeople(s, dt);
      lamps.update(s, day < 0.45 && !roomOn, ground.inNear);
      signs.update(s.terrain, px, pz, ground.inNear, ground.surfaceY);
      rime.update(s, px, pz, [...props.stones, crags.group, ridgeCrags.group, tors.group], signs.group, marks.crops, props.trailMesh, redo, marks.frosty);
      U.uWhite.value = snowAt(s.terrain, px, pz) > 0.2 && !roomOn ? smoothstep(0.009, 0.018, s.weather.now.fog) : 0;
      stepPuffs(dt);
      cold.update(s, dt, { px, pz, people: coldPeople(), huts: props.huts(), surf: ground.surfaceY, inNear: ground.inNear, redo, low: quality === 'low', room: roomOn, day, h: renderer.domElement.height });
      insects.update(s, dt, { px, pz, surf: ground.surfaceY, low: quality === 'low', room: roomOn });
      props.update(s, dt, ground.inNear, ground.surfaceY);
      const ww = s.weather.now;
      // 突風のあいだは、雪の上なら地吹雪が舞う
      const gs = s.wind.gust ? gustShape(s.wind.gust.t) * Math.min(1, s.wind.gust.add / 14) : 0, drift = s.env.snow > 0.15 ? Math.max(gs * 0.7, s.env.windOut > 14 ? 0.15 : 0) : 0;
      precip.update(cp, time, { rain: ww.rain, snow: Math.max(ww.snowfall, drift), wind: s.env.windOut, windDir: s.wind.dir, day });
    } else precip.update(cp, time, { rain: 0, snow: 0, wind: 0, windDir: 0, day });
    const W = canvas.clientWidth || innerWidth, H = canvas.clientHeight || innerHeight;
    labels.update(farCam, W, H, time, U.uFogDen.value);
    // 2 回描く
    renderer.setRenderTarget(null);
    renderer.info.reset();
    mtShade.setQuality(quality === 'low');
    mtShade.update(elev, azim, U.uOvercast.value, dt);
    // 大正池・明神池の水面に映る景色（池のそばだけ。2 つは 3 km 離れているので、同時には描かない）
    rectV.set(nc.x - NEAR_H + 2, nc.y - NEAR_H + 2, nc.x + NEAR_H - 2, nc.y + NEAR_H - 2);
    sky.sun.castShadow = false;
    const mirK = roomOn || quality === 'low' || saver ? 0 : quality === 'mid' ? 0.4 : 0.5, mirN = quality === 'mid' ? 3 : 2;
    for (const l of [lake, oku]) {
      l.setNearRect(rectV);
      if (terrain) l.setIce(terrain.water.ice, terrain.water.melt);
      l.mirror(renderer, scene, farCam, nearCam, mirK, mirN);
    }
    ponds.update(farCam);
    ponds.mirror(rectV, renderer, scene, farCam, nearCam, mirK, mirN);
    renderer.clear();
    if (roomOn) {
      inCam.fov = farCam.fov; inCam.aspect = farCam.aspect; inCam.updateProjectionMatrix();
      inCam.position.copy(farCam.position); inCam.quaternion.copy(farCam.quaternion); inCam.updateMatrixWorld();
    }
    // 部屋の中で窓が画面に入っていないときは、外を描かない
    if (!roomOn || interior.seesOutside(inCam)) {
      // 遠景には影がいらない（影の地図は近景を描く前に作る）
      sky.sun.castShadow = false;
      renderer.render(scene, farCam);
      sky.sun.castShadow = shadows;
      renderer.clearDepth();
      if (shadows) renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, nearCam);
    }
    mtShade.off();
    if (roomOn && s) {
      interior.update(dt, {
        day, sun: U.uSunDir.value, sunI: sky.sun.intensity * (1 - U.uOvercast.value) * 0.35, exposure: renderer.toneMappingExposure, shadows: quality !== 'low',
        // 火を入れるのは寒いとき。夏でも高い所の朝晩は冷える
        stove: s.inside!.manned && s.env.airC < 13,
      });
      renderer.clearDepth();
      U.uRoomH.value.z = 0; // 部屋の中の人まで消さない
      if (quality !== 'low') renderer.shadowMap.needsUpdate = true;
      renderer.render(interior.scene, inCam);
    }
  }

  return {
    renderer,
    cam,
    get quality() { return quality; },
    setWorld(t, rs) {
      startPeople();
      rings = rs;
      setTerrain(t);
      ground.setRings(rs);
      city.set(t, [rs.near, rs.mid, rs.far]);
    },
    setTerrain,
    render,
    /** 人の見た目を作り直す（確認用） */
    resetPeople: () => clearPeople(),
    forward() {
      if (cam.mode === 'look') return [Math.sin(cam.yaw), Math.cos(cam.yaw)];
      const dx = target.x - farCam.position.x, dz = target.z - farCam.position.z;
      const l = Math.hypot(dx, dz) || 1;
      return [dx / l, dz / l];
    },
    resize,
    event(e, s) {
      if (e.type === 'hit') shake = Math.max(shake, e.head ? 1.4 : 0.8);
      if (e.type === 'terrain') ground.refreshNear();
      if (e.type === 'speech') {
        const who = e.who === 'npc' ? () => npcs.get(e.id)?.root.position.clone().add(new THREE.Vector3(0, 2.05, 0)) ?? null
          : e.who === 'member' ? () => members.get(e.id)?.root.position.clone().add(new THREE.Vector3(0, 2.05, 0)) ?? null
            : () => me?.root.position.clone().add(new THREE.Vector3(0, 2.05, 0)) ?? null;
        labels.bubble(e.text, who, time, e.who);
        if (e.who === 'npc') npcs.get(e.id)?.emote('bow');
        if (e.who === 'member') members.get(e.id)?.nod();
        if (e.who === 'me') me?.emote('wave');
      }
      // 山頂で喜ぶ・水を飲む
      if (e.type === 'summit') { me?.emote('cheer'); for (const m of members.values()) m.emote('cheer'); }
      if (e.type === 'act') {
        const cup = e.what === 'beer' ? (e.jug ? 'jug' : 'beer') : 'drink';
        me?.emote(cup);
        // 仲間もいっしょに乾杯
        if (cup !== 'drink') for (const m of members.values()) m.emote(cup);
      }
      if (e.type === 'repel' && me) {
        // 道具を使う：スプレーの霧・爆竹の煙と光・銃声の光
        const p = s.player;
        const tg = e.targetId !== null ? s.animals.find((a) => a.id === e.targetId) : null;
        const dir = new THREE.Vector3(tg ? tg.x - p.x : Math.sin(p.heading), 0, tg ? tg.z - p.z : Math.cos(p.heading)).normalize();
        const at = new THREE.Vector3(p.x, p.y + 1.3, p.z).addScaledVector(dir, 0.6);
        if (e.weapon === 'spray') puff(at, 0xe88a3a, 14, 3.5, 1.6, dir);
        else if (e.weapon === 'firecracker') {
          const g = new THREE.Vector3(p.x, p.y + 0.2, p.z).addScaledVector(dir, 4);
          puff(g, 0xd8d0c8, 10, 1.5, 2.2);
          flashLight.position.copy(g).add(new THREE.Vector3(0, 0.5, 0));
          flashLight.intensity = 120;
        } else if (e.weapon === 'rifle') {
          const up = new THREE.Vector3(p.x, p.y + 2.2, p.z);
          puff(up, 0xcfcac2, 5, 0.6, 1.4);
          flashLight.position.copy(up);
          flashLight.intensity = 260;
          shake = Math.max(shake, 0.5);
        }
        me.emote(e.weapon === 'whistle' || e.weapon === 'shout' ? 'wave' : 'cheer');
      }
      if (e.type === 'animal' && e.what === 'repelled') {
        const a = s.animals.find((q) => q.id === e.id);
        if (a) puff(new THREE.Vector3(a.x, a.y + 0.3, a.z), 0xb8a888, 6, 1.2, 1.2);
      }
      // クマが襲いかかる（立ち上がって前足を振り下ろす）・追い払われてひるむ
      if (e.type === 'animal' && (e.what === 'attack' || e.what === 'repelled')) animals.get(e.id)?.v.act?.(e.what);
    },
    cinema(kind, s, o = {}) {
      const p = s.player;
      const sd = sky.sun.position.clone().sub(sky.sun.target.position);
      cine = {
        kind, t: 0, dur: o.dur ?? 6, at: new THREE.Vector3(p.x, p.y, p.z), yaw: p.heading, mid: false,
        tg: o.target ? new THREE.Vector3(o.target.x, o.target.y, o.target.z) : new THREE.Vector3(p.x, p.y, p.z), sun: sd, onMid: o.onMid, onEnd: o.onEnd,
      };
    },
    cineActive: () => !!cine,
    skipCine: () => endCine(),
    snap(o = {}) {
      // 描いた直後に読む（描画の外では中身が消えていることがある）
      const long = o.long && gameRef ? o.long : null;
      if (long) shutter = { h: 0, gain: LONG_GAIN[long] };
      if (gameRef) render(gameRef, 0);
      const src = renderer.domElement;
      const maxW = o.maxW ?? 1280;
      const k = Math.min(1, maxW / src.width);
      const c = document.createElement('canvas');
      c.width = Math.round(src.width * k);
      c.height = Math.round(src.height * k);
      const g = c.getContext('2d')!;
      g.drawImage(src, 0, 0, c.width, c.height);
      if (long === 'trail') {
        // 星の跡：空だけを少しずつ回して描き、明るい方を残して重ねる（比較明合成）
        g.globalCompositeOperation = 'lighten';
        const n = Math.max(16, Math.min(72, Math.round(c.width / 14)));
        for (let i = 1; i <= n; i++) { shutter = { h: (TRAIL_H * i) / n, gain: LONG_GAIN.trail }; render(gameRef!, 0); g.drawImage(src, 0, 0, c.width, c.height); }
        g.globalCompositeOperation = 'source-over';
      }
      if (long) { shutter = null; render(gameRef!, 0); }
      if (o.stamp) {
        const fs = Math.max(14, Math.round(c.width / 34));
        g.font = `bold ${fs}px system-ui, sans-serif`;
        g.textBaseline = 'bottom';
        g.textAlign = 'right';
        g.fillStyle = 'rgba(0,0,0,0.45)';
        g.fillText(tr(o.stamp), c.width - fs * 0.8 + 2, c.height - fs * 0.6 + 2);
        g.fillStyle = '#ffd28a';
        g.fillText(tr(o.stamp), c.width - fs * 0.8, c.height - fs * 0.6);
      }
      return c.toDataURL('image/jpeg', o.q ?? 0.85);
    },
    pose(k) { me?.emote(k); },
    photoCam(mode, s) {
      photo = mode;
      if (!mode) { cam.mode = 'follow'; Object.assign(cam, roomOn ? { dist: 9, pitch: 0.3 } : camHome); return; }
      if (mode === 'self' && s) { cam.mode = 'follow'; cam.yaw = (s.inside ? s.inside.heading + s.inside.yaw : s.player.heading) + Math.PI; cam.dist = 4.2; cam.pitch = 0.12; cam.manual = 999; }
      if (mode === 'view') { cam.mode = 'look'; cam.pitch = -0.05; if (s) cam.yaw = s.inside ? s.inside.heading + s.inside.yaw : s.player.heading; }
    },
    setQuality(q) { quality = q; resize(); },
    setCliffEdge(on) { cliffs.set(on); },
    setSaver(on) { if (saver !== on) { saver = on; resize(); } },
    get onBolt() { return onBolt; },
    set onBolt(f) { onBolt = f; },
    contextBack() { renderer.shadowMap.needsUpdate = true; resize(); },
    setComfort(c, f) { calm = c; fovAdd = f; resize(); },
    setCamHome(h, go) { camHome = { dist: h.dist, pitch: h.pitch }; if (go && cam.mode === 'follow' && !roomOn && !photo) glide = { dist: cam.dist, pitch: cam.pitch }; },
    homeCam() { glide = null; Object.assign(cam, camHome); },
    setLabels(on) { labels.setVisible(on); },
    peaks: () => labels.peaks(),
    clearYaw: (s, yaw) => { const p = s.player; return clearYaw(p.x, p.y + 1.45, p.z, yaw, cam.pitch, cam.dist, hutBoxesNear(s.terrain, p.x, p.z, cam.dist + 25)); },
    setSpots(list) { labels.setSpots(list); },
    ready: ready.then(() => undefined),
    preload(ids) { for (const id of ids) void loadModel(CHARA_MODEL[id] ?? 'Josh'); },
    setStarLines(on) { sky.stars.showLines = on; },
    skyShot: () => {
      const d = farCam.getWorldDirection(new THREE.Vector3()), q = seen.sea, b = seen.gl;
      return {
        sea: !!q && q.a > 0.4 && U.uDay.value > 0.15 && farCam.position.y > q.y + 150 && d.y > -0.75 && d.y < 0.25,
        brocken: !!b && glory.a > 0.25 && d.x * b.x + d.y * b.y + d.z * b.z > 0.88,
      };
    },
    starSky: () => ({ m: sky.eq, clear: U.uStars.value * (1 - U.uOvercast.value), air: 1 - U.uOvercast.value }),
    dbg: { skyShow, interior, folk, alpine, scene, ground, props, sky, labels, farCam, nearCam, THREE, people: () => ({ me, members, npcs }), camOverride, helis, animals, groundOf },
    visit(s, o) { visitors.show({ ...o, winter: s.season.id === 'winter' || s.season.id === 'spring' }, s.terrain, farCam, (x, z) => props.groundY(x, z) ?? ground.surfaceY(x, z)); },
    visitor: () => visitors.current(),
    info() {
      return {
        calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries,
        cam: farCam.position.toArray().map((v) => Math.round(v)), quality, packKg: gameRef ? packKg(gameRef.gear) : 0,
      };
    },
  };
}
