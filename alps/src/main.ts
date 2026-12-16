// 起動：地形データを読み込み → タイトル（燕山荘からの朝の景色）→ 計画・パッキング → 山行。
// 入力 → シミュレーション（src/sim）→ 描画（src/render）と表示（src/ui）
import { fetchData, type AllData } from './sim/data.ts';
import { buildTerrain, cloneTerrain, placeByName, type Terrain } from './sim/terrain.ts';
import { newGame, step, isEnded, type Action, type Input } from './sim/game.ts';
import { SEASONS, dayOfYear } from './sim/season.ts';
import { STAY_LABEL } from './sim/gear.ts';
import { pickSources, spawnRock } from './sim/rockfall.ts';
import { spawnNpc, spawnAnimal } from './sim/party.ts';
import type { GameState } from './sim/state.ts';
import { createView, type TitleScene } from './render/view.ts';
import { createHud } from './ui/hud.ts';
import { createPlanUi, defaultPlan, planStops, type Plan } from './ui/plan.ts';
import { createControls } from './ui/input.ts';
import { createCharaUi } from './ui/chara.ts';
import { charaSave, effectiveFitness, rewardFor, applyReward, charaById } from './sim/chara.ts';
import { COURSES } from './sim/route.ts';

const $ = (id: string) => document.getElementById(id)!;
const canvas = $('c') as HTMLCanvasElement;
const base = new URL('.', document.baseURI).href;
const view = createView(canvas, $('labels'), `${base}models/Xbot.glb`);
let data: AllData | null = null;
let world: Terrain | null = null;
let state: GameState | null = null;
let lastPlan: Plan | null = null;
const queued: Action[] = [];

// ---------------------------------------------------------------- 画面の切り替え

const SCREENS = ['loading', 'title', 'chara', 'plan', 'pack', 'end'];
function screen(id: string | null) {
  if (id === 'chara') charaUi.show();
  for (const s of SCREENS) $(s).classList.toggle('hidden', s !== id);
}
for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-go]'))) {
  b.addEventListener('click', () => screen(b.dataset.go!));
}

const hud = createHud({
  act: (a) => queued.push(a),
  look: () => {
    view.cam.mode = view.cam.mode === 'look' ? 'follow' : 'look';
    view.cam.pitch = view.cam.mode === 'look' ? -0.05 : 0.32;
    $('aLook').classList.toggle('on', view.cam.mode === 'look');
  },
  quality: (q) => view.setQuality(q),
  labels: (on) => view.setLabels(on),
  quit: () => toTitle(),
  getQuality: () => view.quality,
});

const charaUi = createCharaUi({ onGo: () => planUi.showPlan() });
/** 選んでいる主人公（成長・道具を入れた体） */
function who() {
  const c = charaUi.current();
  const cs = charaSave(charaUi.save(), c);
  const fit = effectiveFitness(c, cs);
  return { c, cs, fit, icon: c.icon, name: c.name, note: `${c.sex}・${c.age} 歳・${c.weightKg} kg・所持金 ${cs.money.toLocaleString()} 円`.replace(/^/, '') };
}
const planUi = createPlanUi({ onGo: (p) => start(p), onScreen: (id) => screen(id), who });
$('tPlan').addEventListener('click', () => screen('chara'));
$('tQuick').addEventListener('click', () => start(defaultPlan()));
const updateQuick = () => { $('tQuick').textContent = `すぐに歩く（${charaUi.current().icon} ${charaUi.current().name}・燕岳・夏・日帰り）`; };
updateQuick();

const controls = createControls(canvas, view.cam, (code) => {
  if (!state) return;
  const KEYS: Record<string, Action> = {
    Space: 'arrest', KeyR: 'rest', KeyE: 'eat', KeyQ: 'drink', KeyP: 'pace', KeyC: 'careful', KeyL: 'lamp', KeyG: 'down', KeyT: 'auto',
  };
  if (KEYS[code]) queued.push(KEYS[code]);
  if (code === 'KeyM') hud.sheetOpen() ? hud.closeSheet() : hud.openSheet('map');
  if (code === 'KeyI') hud.sheetOpen() ? hud.closeSheet() : hud.openSheet('gear');
  if (code === 'KeyH') hud.sheetOpen() ? hud.closeSheet() : hud.openSheet('hut');
  if (code === 'KeyV') $('aLook').click();
  if (code === 'Escape') hud.closeSheet();
});

// ---------------------------------------------------------------- 開始・終了

function start(p: Plan) {
  if (!world) return;
  lastPlan = p;
  // 崩落で地形が変わるので、毎回まっさらな写しから始める
  const t = cloneTerrain(world);
  const w = who();
  state = newGame({
    terrain: t, season: p.season, play: p.play, fitness: p.fitness, packing: p.packing, pack: p.pack, partySize: p.party,
    stops: planStops(p), startHour: p.startHour, weather: p.weather === 'auto' ? undefined : p.weather, hazard: p.hazard,
    seed: Math.floor(Math.random() * 1e6),
    chara: { id: w.c.id, name: w.c.name, fit: w.fit, injury: w.c.injury }, money: w.cs.money,
  });
  rewarded = false;
  state.events.length = 0;
  view.cam.mode = 'follow';
  view.cam.dist = 9;
  view.cam.pitch = 0.3;
  const r = state.route;
  if (r && r.pts.length > 3) {
    const a = r.pts[0], b = r.pts[Math.min(r.pts.length - 1, 12)];
    view.cam.yaw = Math.atan2(b.x - a.x, b.z - a.z);
  }
  hud.reset(state);
  hud.show(true);
  screen(null);
  $('aLook').classList.remove('on');
}

function toTitle() {
  state = null;
  hud.show(false);
  screen('title');
  if (world) view.setTerrain(world);
}

let rewarded = false;
/** 山を下りたら（成功・救助）ごほうびを記録に入れる */
function settle(s: GameState): string {
  if (rewarded || !lastPlan) return '';
  const p = s.player;
  if (p.mode !== 'goal' && p.mode !== 'rescued' && p.mode !== 'dead') return '';
  rewarded = true;
  const sv = charaUi.save();
  const c = charaById(p.charaId);
  const cs = charaSave(sv, c);
  const course = COURSES.find((x) => x.id === lastPlan!.course);
  const level = course?.level ?? (s.stats.up > 1400 ? '中級' : '初級');
  let left = p.money;
  const lines: string[] = [];
  if (p.mode === 'rescued') {
    const ins = cs.owned.indexOf('insurance');
    if (ins >= 0) { cs.owned.splice(ins, 1); lines.push('山岳保険で救助の費用をまかなった'); }
    else { const cost = Math.min(left, 100000); left -= cost; lines.push(`救助の費用：-${cost.toLocaleString()} 円（山岳保険に入っておくと安心）`); }
  }
  if (p.mode === 'dead') {
    cs.money = left;
    cs.trips++;
    charaUi.commit();
    return '<b>ごほうびなし</b>（遭難）。体力・天気・装備を見直して、もう一度。';
  }
  const r = rewardFor({ level, season: s.season.id, nights: s.stats.nights.length, summits: s.stats.summits.length, rescued: p.mode === 'rescued', hazard: s.hazardLevel });
  const res = applyReward(sv, c, course?.id ?? null, r, p.mode === 'goal', left);
  charaUi.commit();
  updateQuick();
  const unl = res.unlockedNow.map((u) => `<br>🔓 新しい主人公「${u.icon} ${u.name}」が加わった！`).join('');
  return `<b>ごほうび：${r.money.toLocaleString()} 円・能力ポイント ${r.points}</b><br>${[...lines, ...r.lines].join('<br>')}<br>所持金 ${cs.money.toLocaleString()} 円・ポイント ${cs.points}${unl}`;
}

function showEnd(s: GameState) {
  const p = s.player;
  const rw = settle(s);
  $('endReward').innerHTML = rw;
  $('endGrow').classList.toggle('hidden', !rw || p.mode === 'dead');
  const title: Record<string, string> = { goal: '🎉 山行成功', rescued: '🚁 救助・生還', dead: '遭難…' };
  $('endTitle').textContent = title[p.mode] ?? '';
  $('endText').textContent = s.log[s.log.length - 1]?.text ?? '';
  const st = s.stats;
  const h = s.hours - (lastPlan?.startHour ?? 0);
  const rows: [string, string][] = [
    ['かかった時間', `${Math.floor(h)}時間${Math.round((h % 1) * 60)}分（${s.day + 1}日目）`],
    ['歩いた距離', `${(st.dist / 1000).toFixed(2)} km`],
    ['登り・下り', `↑${Math.round(st.up)} m ↓${Math.round(st.down)} m`],
    ['最高到達点', `${Math.round(st.maxAlt)} m`],
    ['山頂', st.summits.length ? st.summits.join('・') : '—'],
    ['泊まり', st.nights.length ? st.nights.map((n) => `${n.where}（${STAY_LABEL[n.style]}）`).join('・') : '—'],
    ['あいさつした人', `${st.greeted} 人`],
    ['出会った動物', st.animals.length ? st.animals.join('・') : '—'],
    ['使ったお金', `${st.spent.toLocaleString()} 円`],
    ['つまずき・滑落', `${st.slips} 回・${st.slides} 回`],
    ['最低の体力', `${Math.max(0, Math.round(st.minHp))}`],
  ];
  $('endStats').innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  $('endWalk').classList.toggle('hidden', p.mode !== 'goal');
  screen('end');
}
$('endRetry').addEventListener('click', () => lastPlan && start(lastPlan));
$('endGrow').addEventListener('click', () => { state = null; hud.show(false); screen('chara'); });
$('endPlan').addEventListener('click', () => { state = null; hud.show(false); planUi.showPlan(); });
$('endWalk').addEventListener('click', () => { queued.push('continue'); screen(null); });

// ---------------------------------------------------------------- 入力

function readInput(): Input {
  const { f, r, hurry } = controls.move();
  const [fx, fz] = view.forward();
  // 画面の右 = 前を時計回りに 90°（x 東・z 南）
  const rx = -fz, rz = fx;
  const actions = queued.splice(0);
  return { mx: fx * f + rx * r, mz: fz * f + rz * r, hurry, actions };
}

addEventListener('resize', () => view.resize());
addEventListener('orientationchange', () => setTimeout(() => view.resize(), 300));

// ---------------------------------------------------------------- タイトルの景色

let title: TitleScene | null = null;
function titleScene(t: Terrain): TitleScene {
  const hut = placeByName(t, '燕山荘')!;
  const yari = placeByName(t, '槍ヶ岳')!;
  // 小屋の上から槍ヶ岳の方を見下ろす（雲海の朝）
  view.cam.mode = 'follow';
  view.cam.yaw = Math.atan2(yari.x - hut.x, yari.z - hut.z) - 0.25;
  view.cam.pitch = 0.2;
  view.cam.dist = 70;
  return { x: hut.x - 30, z: hut.z + 30, hour: 5.5, doy: dayOfYear(8, 5), weather: 'clear', sea: true };
}

// ---------------------------------------------------------------- ループ

let last = performance.now();
let endTimer = 0;
let fpsT = 0, fpsN = 0, fps = 60;
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fpsT += dt; fpsN++;
  if (fpsT > 1) { fps = fpsN / fpsT; fpsT = 0; fpsN = 0; }
  const s = state;
  if (s) {
    const input = readInput();
    // 板やお知らせを開いているときは歩かない
    if (hud.modalOpen()) { input.mx = 0; input.mz = 0; }
    step(s, input, dt);
    for (const e of s.events) {
      hud.event(e, s);
      view.event(e, s);
      if (e.type === 'end') endTimer = 2;
    }
    s.events.length = 0;
    hud.update(s, dt);
    if (endTimer > 0) {
      endTimer -= dt;
      if (endTimer <= 0 && isEnded(s)) showEnd(s);
    }
    view.render(s, dt);
  } else if (world && title) {
    view.render(null, dt, title);
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- 読み込み

async function boot() {
  const bar = $('loadBar') as HTMLElement;
  let n = 0;
  data = await fetchData(`${base}data/`, (msg) => {
    $('loadMsg').textContent = msg;
    bar.style.width = `${Math.min(90, (++n / 5) * 90)}%`;
  });
  await new Promise((r) => setTimeout(r, 30));
  const t0 = performance.now();
  world = buildTerrain(data.core, 'summer');
  console.info(`terrain ${(performance.now() - t0).toFixed(0)} ms`);
  $('loadMsg').textContent = '景色を準備中…';
  bar.style.width = '95%';
  view.setWorld(world, data);
  planUi.setTerrain(world);
  await view.ready;
  title = titleScene(world);
  bar.style.width = '100%';
  screen('title');
  requestAnimationFrame(frame);
}

boot().catch((e) => {
  console.error(e);
  $('loadMsg').textContent = `読み込みに失敗しました：${e instanceof Error ? e.message : e}`;
});

// ---------------------------------------------------------------- 確認用（開発者ツール・自動テストから触れる）

(window as unknown as { __alps: unknown }).__alps = {
  get state() { return state; },
  get world() { return world; },
  view,
  hud,
  get fps() { return fps; },
  start: (p?: Partial<Plan>) => start({ ...defaultPlan(), ...p }),
  plan: () => planUi.showPlan(),
  act: (a: Action) => queued.push(a),
  stick: (f: number, r: number) => controls.setStick(f, r),
  hold: (code: string, on = true) => (on ? controls.held.add(code) : controls.held.delete(code)),
  setTitle: (o: Partial<TitleScene>) => { if (title) Object.assign(title, o); },
  seasons: SEASONS,
  dropRocks: (n = 5, r = 0.3) => {
    if (!state) return 0;
    let k = 0;
    for (const src of pickSources(state, n)) if (spawnRock(state, src.x, src.z, r, 3)) k++;
    return k;
  },
  spawnNpc: () => state && spawnNpc(state, { ahead: 25, toward: true }),
  spawnAnimal: (kind: 'raicho' | 'kamoshika' | 'bear' | 'saru') => state && spawnAnimal(state, kind),
};
