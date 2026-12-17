// 3D の描画のまとめ役：地面・空・木・小屋・人・動物・雨雪・山の名前を置き、
// 遠景（空・山並み）と近景（足もと・人）を別のカメラで 2 回描く（遠い山と足もとの両方をにじまずに描くため）
import * as THREE from 'three';
import { clamp, smoothstep } from '../sim/noise.ts';
import { heightAt, heightBase, inField, type Terrain } from '../sim/terrain.ts';
import { has, packKg } from '../sim/gear.ts';
import { shakeAmp } from '../sim/rockfall.ts';
import type { Rings } from './ground.ts';
import type { GameState, GameEvent } from '../sim/state.ts';
import type { WeatherKind } from '../sim/weather.ts';
import { sunPosition } from '../sim/season.ts';
import { charaById, bodyScale } from '../sim/chara.ts';
import { LAYER_FAR, LAYER_NEAR, U, setLayer } from './shared.ts';
import { createGround, NEAR_H } from './ground.ts';
import { createSky } from './sky.ts';
import { createProps } from './props.ts';
import { createPrecip } from './fx.ts';
import { createLabels } from './labels.ts';
import {
  initPeople, loadModel, modelReady, createPerson, createAnimal, peopleReady, CHARA_MODEL, HIKER_MODELS, RUNNER_MODELS, GUIDE_MODELS, STAFF_MODELS, OWN_HAT,
  type Person, type Outfit, type AnimalView, type Pose,
} from './people.ts';

export type Quality = 'low' | 'mid' | 'high';

export interface CamState {
  yaw: number;
  pitch: number;
  dist: number;
  /** 'follow' 後ろから追う / 'look' 景色を見る（自分の目の高さ） */
  mode: 'follow' | 'look';
  /** 手で回した直後は自動で回り込まない（秒） */
  manual: number;
}

export interface TitleScene {
  x: number;
  z: number;
  hour: number;
  doy: number;
  weather: WeatherKind;
  sea: boolean;
}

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
  /** 人の見た目を作り直す（確認用） */
  resetPeople(): void;
  setQuality(q: Quality): void;
  quality: Quality;
  setLabels(on: boolean): void;
  ready: Promise<void>;
  info(): Record<string, unknown>;
  dbg: Record<string, unknown>;
}

const OUTFIT_COLORS = [0xc8322b, 0x2f6fb5, 0x3d8a4a, 0xe08a1e, 0x7a3fa0, 0x2a2f38, 0xd8c24a, 0x1f8f8f, 0xb84a78, 0x5a6b7a];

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
  const props = createProps();
  const precip = createPrecip();
  const labels = createLabels(labelsEl);
  scene.add(ground.group, sky.group, props.group, precip.group);

  // ヘッドランプ
  const lamp = new THREE.SpotLight(0xfff2dc, 0, 70, 0.5, 0.55, 2);
  lamp.layers.enableAll();
  scene.add(lamp, lamp.target);

  const cam: CamState = { yaw: 0, pitch: 0.32, dist: 9, mode: 'follow', manual: 0 };
  const target = new THREE.Vector3();
  let haveTarget = false;
  let terrain: Terrain | null = null;
  let rings: Rings | null = null;
  let quality: Quality = mobile ? 'mid' : 'high';
  let time = 0;
  let shake = 0;
  let flash = 0;

  // 人
  let me: Person | null = null;
  let eyeK = 1;
  const members = new Map<number, Person>();
  const npcs = new Map<number, Person>();
  const animals = new Map<number, { v: AnimalView; kind: string }>();
  const lastPos = new Map<string, { x: number; z: number; v: number }>();
  let gameRef: GameState | null = null;

  const ready = initPeople(peopleDir).then(() => undefined).catch((e) => { console.warn('人物の動きを読み込めない', e); });
  let lastMode = '';

  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    const pr = quality === 'low' ? 1 : quality === 'mid' ? Math.min(devicePixelRatio, 1.5) : Math.min(devicePixelRatio, 2);
    props.setDensity(quality === 'low' ? 0.35 : quality === 'mid' ? 0.65 : 1);
    ground.setDetail(quality === 'low' ? 0.5 : quality === 'mid' ? 0.7 : 1);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    // 縦長の画面では上下を広く（横の見える幅が狭くなりすぎないように）
    const fov = w / h < 1 ? 50 + 22 * Math.min(1, (1 - w / h) * 1.8) : 55;
    for (const c of [farCam, nearCam]) { c.aspect = w / h; c.fov = fov; c.updateProjectionMatrix(); }
  }
  resize();

  function setTerrain(t: Terrain) {
    terrain = t;
    ground.setTerrain(t);
    props.setTerrain(t);
    if (rings) labels.setTerrain(t, rings.mid, rings.far);
  }

  function outfitFor(s: GameState): Outfit {
    const g = s.gear;
    const winter = s.season.id === 'winter';
    const ch = charaById(s.player.charaId);
    const lk = ch.look;
    const model = CHARA_MODEL[ch.id] ?? 'Josh';
    const helmet = has(g, 'helmet') || lk.head === 'helmet';
    const head: Outfit['head'] = OWN_HAT.has(model) ? 'none' : helmet ? 'helmet' : winter && lk.head !== 'tophat' ? 'knit' : lk.head;
    return {
      model, pack: lk.pack,
      hat: head === 'helmet' ? (lk.head === 'helmet' ? lk.hat : 0xf2c200) : head === 'knit' && lk.head !== 'knit' ? 0x2a3a6a : lk.hat,
      head, packL: g.pack.liters, poles: has(g, 'poles'), axe: has(g, 'axe'), mat: has(g, 'tent'),
      baby: ch.skills.includes('baby'), belly: ch.skills.includes('gentle'), cast: ch.injury === 2,
    };
  }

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
    };
  }

  function npcOutfit(look: number, kind: string, winter: boolean): Outfit {
    const base = randomOutfit(look, winter);
    const pick = (a: string[]) => a[look % a.length];
    if (kind === 'staff') return { ...base, model: pick(STAFF_MODELS), jacket: undefined, head: 'towel', hat: 0xf2f0ea, packL: 0, poles: false, axe: false, mat: false };
    if (kind === 'runner') return { ...base, model: pick(RUNNER_MODELS), jacket: winter ? base.jacket : undefined, pack: 0x222222, hat: 0xffffff, head: winter ? 'knit' : 'cap', packL: 12, poles: look % 2 === 0, axe: false, mat: false };
    if (kind === 'guide') return { ...base, model: pick(GUIDE_MODELS), jacket: 0xb02020, pack: 0x333333, hat: 0xffffff, head: 'helmet', packL: 40, poles: true, axe: winter };
    return base;
  }

  /** モデルが読み込めていれば人を作る（まだなら読み込みを始めて null） */
  function make(o: Outfit): Person | null {
    if (!modelReady(o.model)) { void loadModel(o.model); return null; }
    return createPerson(o);
  }

  function speedOf(key: string, x: number, z: number, dtGame: number) {
    const lp = lastPos.get(key);
    let v = 0;
    if (lp && dtGame > 0) {
      const d = Math.hypot(x - lp.x, z - lp.z);
      v = d > 30 ? 0 : d / dtGame;
      v = lp.v + (v - lp.v) * 0.25;
    }
    lastPos.set(key, { x, z, v });
    return v;
  }

  function syncPeople(s: GameState, dt: number) {
    if (!peopleReady()) return;
    const anim = Math.min(dt * Math.min(s.timeScale, 3), 0.25);
    const p = s.player;
    const winter = s.season.id === 'winter';
    const night = s.light < 0.3;
    if (!me) {
      me = make(outfitFor(s));
      if (me) {
        const bs = bodyScale(charaById(p.charaId));
        // 体格はモデルの形にもう出ているので、横幅の差は半分だけ
        const w = 1 + (bs.w - 1) * 0.5;
        me.root.scale.set(w * bs.h, bs.h, w * bs.h);
        eyeK = bs.h;
        scene.add(me.root);
      }
    }
    if (me) {
      const jacket = p.wearRain ? 0x2a5fb0 : p.wearDown ? 0xe07020 : undefined;
      const st = p.mode === 'walk' ? (p.gasp > 0 ? 'gasp' : p.careful ? 'careful' : 'walk')
        : p.mode === 'rest' || p.mode === 'treat' ? 'sit'
          : p.mode === 'bivouac' ? (night ? 'sleep' : 'sit')
            : p.mode === 'down' || p.mode === 'dead' ? p.mode : p.mode === 'slide' ? 'slide' : 'walk';
      const pose: Pose = {
        x: p.x, y: p.y, z: p.z, heading: p.heading, speed: p.moving ? p.speed : 0, grade: p.grade, fatigue: p.fatigue, breath: p.breath,
        state: st, lamp: p.lampOn, jacket, puffy: p.wearDown, shiny: p.wearRain, splint: p.fracture === 2, limp: p.fracture > 0 || charaById(p.charaId).injury === 2,
      };
      // ゴールに着いたら喜ぶ
      if (p.mode === 'goal' && lastMode !== 'goal') me.emote('cheer');
      lastMode = p.mode;
      me.update(pose, anim, time);
      setLayer(me.root, true);
    }
    // 仲間
    for (const m of s.party) {
      let pm = members.get(m.id);
      if (!pm) {
        const base = randomOutfit(m.id * 7 + 3, winter, me?.outfit.model);
        const made = make({ ...base, jacket: m.color, head: has(s.gear, 'helmet') ? 'helmet' : base.head, packL: 40, poles: true, axe: winter });
        if (!made) continue;
        pm = made;
        members.set(m.id, pm);
        scene.add(pm.root);
      }
      const v = speedOf(`m${m.id}`, m.x, m.z, dt * s.timeScale);
      pm.update({
        x: m.x, y: m.y, z: m.z, heading: m.heading, speed: m.moving ? Math.max(v, m.speed) : 0, grade: p.grade, fatigue: m.fatigue, breath: m.breath,
        state: p.mode === 'rest' || p.mode === 'treat' ? 'sit' : p.mode === 'bivouac' ? (night ? 'sleep' : 'sit') : 'walk', lamp: p.lampOn,
        puffy: winter, shiny: s.weather.now.rain > 0.3,
      }, anim, time);
      pm.root.visible = ground.inNear(m.x, m.z, 2);
    }
    for (const [id, pm] of members) if (!s.party.some((m) => m.id === id)) { scene.remove(pm.root); pm.dispose(); members.delete(id); }
    // すれ違う人（近い人から。画質が低いときは少なめ）
    const maxN = quality === 'low' ? 3 : quality === 'mid' ? 5 : 6;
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
        const made = make(npcOutfit(n.look, n.kind, winter));
        if (!made) continue;
        pn = made;
        npcs.set(n.id, pn);
        scene.add(pn.root);
      }
      const v = speedOf(`n${n.id}`, n.x, n.z, dt * s.timeScale);
      const rain = s.weather.now.rain > 0.3 && n.kind !== 'staff';
      pn.update({
        x: n.x, y: n.y, z: n.z, heading: n.heading, speed: n.wait > 0 ? 0 : v, grade: 0, fatigue: (n.look % 50), breath: 0,
        state: n.wait > 0 ? 'wait' : 'walk', lamp: night && n.kind !== 'staff',
        jacket: rain ? OUTFIT_COLORS[(n.look >> 3) % OUTFIT_COLORS.length] : undefined, shiny: rain, puffy: winter && n.kind !== 'staff',
      }, anim, time);
    }
    // 動物
    const seen = new Set<number>();
    for (const a of s.animals) {
      if (Math.hypot(a.x - p.x, a.z - p.z) > 220 || !ground.inNear(a.x, a.z, 2)) continue;
      seen.add(a.id);
      let av = animals.get(a.id);
      if (!av) {
        av = { v: createAnimal(a.kind), kind: a.kind };
        animals.set(a.id, av);
        scene.add(av.v.root);
      }
      av.v.update(a, anim, time, winter || s.season.id === 'spring');
    }
    for (const [id, av] of animals) if (!seen.has(id)) { scene.remove(av.v.root); animals.delete(id); }
  }

  function clearPeople() {
    for (const pm of [me, ...members.values(), ...npcs.values()]) if (pm) { scene.remove(pm.root); pm.dispose(); }
    me = null;
    members.clear(); npcs.clear(); lastPos.clear();
    for (const av of animals.values()) scene.remove(av.v.root);
    animals.clear();
    labels.clear();
  }

  // ---- カメラ
  const tmp = new THREE.Vector3();
  function placeCamera(s: GameState | null, dt: number, title?: TitleScene) {
    const t = terrain;
    if (!t) return;
    let px: number, py: number, pz: number;
    if (s) {
      px = s.player.x; py = s.player.y; pz = s.player.z;
    } else if (title) {
      px = title.x; pz = title.z; py = heightAt(t, px, pz);
      cam.yaw += dt * 0.025;
    } else return;
    const eye = (cam.mode === 'look' ? 1.62 : 1.45) * eyeK;
    tmp.set(px, py + eye, pz);
    if (!haveTarget || tmp.distanceTo(target) > 40) { target.copy(tmp); haveTarget = true; }
    else target.lerp(tmp, Math.min(1, dt * 10));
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
      // 地面にめりこまない
      if (inField(t, pos.x, pos.z)) {
        const gy = (ground.inNear(pos.x, pos.z) ? heightAt(t, pos.x, pos.z) : heightBase(t, pos.x, pos.z)) + 0.9;
        if (pos.y < gy) pos.y = gy;
      }
      farCam.lookAt(target.x, target.y + Math.min(2, d * 0.04), target.z);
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
    if (s !== gameRef) {
      clearPeople();
      gameRef = s;
      haveTarget = false;
    }
    const t = s?.terrain ?? terrain;
    if (t && t !== terrain) setTerrain(t);
    if (!terrain) { renderer.clear(); return; }
    if (s && cam.mode === 'follow' && cam.manual <= 0 && s.player.moving && s.player.mode === 'walk') {
      let d = s.player.heading - cam.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      cam.yaw += d * Math.min(1, dt * (s.auto ? 1.1 : 0.7));
    }
    cam.manual = Math.max(0, cam.manual - dt);
    shake = Math.max(0, shake - dt * 2.5);
    if (s) shake = Math.max(shake, shakeAmp(s.quake) * 0.9);
    placeCamera(s, dt, title);
    const cp = farCam.position;
    const px = s ? s.player.x : title!.x, pz = s ? s.player.z : title!.z;
    // 地面・木
    const moved = ground.update(cp, px, pz);
    if (moved || Math.hypot(px - props.lastCenter.x, pz - props.lastCenter.y) > 90) props.rebuild(terrain, px, pz, ground.inNear);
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
    sky.update(s, cp, {
      hour, sunElev: elev, sunAzim: azim, kind: w ? w.kind : title!.weather,
      fog: w ? w.now.fog : 0.000012, cloud: w ? w.now.cloud : 0.1, py: s ? s.player.y : cp.y,
      sea: s ? null : title!.sea ? 1 : null,
    });
    const day = U.uDay.value;
    props.setNight(smoothstep(0.55, 0.1, day));
    renderer.toneMappingExposure = 1.12 + 0.85 * (1 - day);
    U.uTarget.value.copy(target);
    if (cam.mode === 'look' || !s) U.uTarget.value.y = -1e6;
    // 雷の光
    if (s && s.weather.kind === 'thunder' && Math.random() < dt * 0.12) flash = 0.18;
    flash = Math.max(0, flash - dt);
    if (flash > 0) sky.hemi.intensity += 3 * (flash / 0.18);
    // 影は近景の四角の中だけ。昼・晴れのときだけ
    const shadows = quality !== 'low' && sky.sun.intensity > 0.6;
    // ヘッドランプ
    if (s && me && s.player.lampOn && day < 0.6) {
      me.headWorld(lamp.position);
      const hx = Math.sin(s.player.heading), hz = Math.cos(s.player.heading);
      lamp.target.position.set(lamp.position.x + hx * 8, lamp.position.y - 2.6, lamp.position.z + hz * 8);
      lamp.intensity = 260 * (1 - day / 0.6);
    } else lamp.intensity = 0;
    if (s) {
      syncPeople(s, dt);
      props.update(s, dt, ground.inNear);
      const ww = s.weather.now;
      precip.update(cp, time, { rain: ww.rain, snow: ww.snowfall, wind: s.env.wind, windDir: 0.7, day });
    } else precip.update(cp, time, { rain: 0, snow: 0, wind: 0, windDir: 0, day });
    const W = canvas.clientWidth || innerWidth, H = canvas.clientHeight || innerHeight;
    labels.update(farCam, W, H, time, U.uFogDen.value);
    // 2 回描く
    renderer.setRenderTarget(null);
    renderer.info.reset();
    renderer.clear();
    // 遠景には影がいらない（影の地図は近景を描く前に作る）
    sky.sun.castShadow = false;
    renderer.render(scene, farCam);
    sky.sun.castShadow = shadows;
    renderer.clearDepth();
    if (shadows) renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, nearCam);
  }

  return {
    renderer,
    cam,
    get quality() { return quality; },
    setWorld(t, rs) {
      rings = rs;
      setTerrain(t);
      ground.setRings(rs);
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
      if (e.type === 'act') me?.emote('drink');
      void s;
    },
    setQuality(q) { quality = q; resize(); },
    setLabels(on) { labels.setVisible(on); },
    ready: ready.then(() => undefined),
    dbg: { scene, ground, props, sky, labels, farCam, nearCam, THREE, people: () => ({ me, members, npcs }) },
    info() {
      return {
        calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries,
        cam: farCam.position.toArray().map((v) => Math.round(v)), quality, packKg: gameRef ? packKg(gameRef.gear) : 0,
      };
    },
  };
}
