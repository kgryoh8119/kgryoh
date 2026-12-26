// 起動：地形データを読み込み → タイトル（燕山荘からの朝の景色）→ 計画・パッキング → 山行。
// 入力 → シミュレーション（src/sim）→ 描画（src/render）と表示（src/ui）
import { installLang, lang, setLang, setUnits } from './i18n/index.ts';
import { units } from './i18n/units.ts';
import { fetchData } from './sim/data.ts';
import { buildTerrain, cloneTerrain, placeByName, heightAt, inField, nearestTrailInside, standY, type Terrain } from './sim/terrain.ts';
import { doyOf, urgentReason, newGame, step, isEnded, setHour, enterHut, type Action, type Input } from './sim/game.ts';
import { SEASONS, dayOfYear, withDate, withFall, type OnDate } from './sim/season.ts';
import { seasonOfDate } from './sim/gpx.ts';
import { setSky, type Sky } from './sim/cover.ts';
import { forceWeather } from './sim/weather.ts';
import { STAY_LABEL, recommendPacking } from './sim/gear.ts';
import { checkSpots, renderCheckList, hourText, CHECK_HOURS, type Spot } from './ui/check.ts';
import type { SeasonId } from './sim/season.ts';
import { pickSources, spawnRock, startQuake } from './sim/rockfall.ts';
import { spawnNpc, spawnAnimal } from './sim/party.ts';
import type { GameState } from './sim/state.ts';
import { learned, MOVES } from './sim/moves.ts';
import { createView, type LongShot, type TitleScene } from './render/view.ts';
import { createHud } from './ui/hud.ts';
import { createPlanUi, defaultPlan, fallOf, planRegion, planStops, planTargets, type Plan } from './ui/plan.ts';
import { REGIONS, regionById, seasonOf, type RegionId } from './sim/regions.ts';
import { createControls } from './ui/input.ts';
import { createCharaUi } from './ui/chara.ts';
import { createBookUi } from './ui/book.ts';
import { initTracks, spotPhoto, trackById, type TrackSpot } from './ui/tracks.ts';
import { ghostH, leadText } from './sim/ghost.ts';
import { savePhoto, initAlbum, type Photo } from './ui/album.ts';
import type { FxMode } from './ui/hud.ts';
import { createSound } from './ui/sound.ts';
import { createHints } from './ui/hints.ts';
import { createTutorial, TUTORIAL_COURSE } from './ui/tutorial.ts';
import { createCloud } from './ui/cloud.ts';
import { clockText, holdFor } from './sim/log.ts';
import { homeFrom, SPA_XP, spaAt, wayFor } from './sim/access.ts';
import { dateText } from './sim/season.ts';
import { tripDay0, tripGpx, tripName } from './sim/trip.ts';
import { drawTripCard } from './ui/tripcard.ts';
import { downloadFile, inClaude, prepareDownload } from './ui/backup.ts';
import { peakDef } from './sim/mountains.ts';
import { ANIMAL_NAME } from './sim/party.ts';
import type { GameEvent } from './sim/state.ts';
import { darkYear } from './sim/moon.ts';
import { review } from './sim/lost.ts';
import { createWatchCard } from './ui/watch.ts';
import { beginWatch, watchNext } from './sim/watch.ts';
import { createCheckNotes } from './ui/cknote.ts';
import { createBirdQuiz } from './ui/birdquiz.ts';
import { createKoyariCard } from './ui/koyari.ts';
import { boltText, caption, createCues } from './ui/cues.ts';
import { memoryOf } from './ui/memories.ts';
import { applyText, CAM_HOME, comfort, setComfort, WIDTH_DEG } from './ui/comfort.ts';
import { createTuner, notice, skipFrame, watchContext } from './ui/power.ts';
import { armWalk, dropWalk, readWalk, takeAuto, writeWalk, type WalkSave } from './ui/walksave.ts';
import { canPack, pack, unpack } from './sim/resume.ts';
import type { Route } from './sim/route.ts';
import { clockOf, closeBookings, turnResult } from './sim/safety.ts';
import { CAUSE_FACT, counsel, READY, RESCUE_FACT, rescueWeight, type Prep } from './sim/app.ts';
import { charaSave, effectiveFitness, rewardFor, rescueBill, applyReward, charaById, careerOf, lockerOf, zukanOf, souvenirsOf, type CharaDef } from './sim/chara.ts';
import { courseById, courseLevel, coursesOf } from './sim/mountains.ts';
import { settleCareer, medalDef, specialDef, connDef, levelTitle, type TripSummary, waitOut } from './sim/career.ts';
import { selFor, cosmeticOf, selKgAdj } from './sim/wardrobe.ts';
import { goSpot } from './sim/interior.ts';
import { addSouvenir } from './sim/souvenir.ts';
import { zukanTick, newRun, photograph, observePeak, observeStar, observeView, noteText, type ZukanRun, type ZNote, type Cam } from './sim/zukan.ts';
import { say } from './sim/log.ts';
import { constellationAt } from './sim/stars.ts';
import { DIRS } from './sim/mapread.ts';
import { duskElev, eveningStar, planetNear } from './sim/planets.ts';

const $ = (id: string) => document.getElementById(id)!;
installLang();
const canvas = $('c') as HTMLCanvasElement;
const base = new URL('.', document.baseURI).href;
const view = createView(canvas, $('labels'), `${base}models/people/`);
/** 山の名前の表示（画面の上の「山名」ボタン・メニュー・N キー。端末に保存） */
let labelsPref = (() => { try { return localStorage.getItem('alps-labels') !== 'off'; } catch { return true; } })();
function setLabelsPref(on: boolean) {
  labelsPref = on;
  try { localStorage.setItem('alps-labels', on ? 'on' : 'off'); } catch { /* 保存できない */ }
  view.setLabels(on);
}
view.setLabels(labelsPref);
/** 夜空の星座線（メニュー・X キー。端末に保存） */
let starPref = (() => { try { return localStorage.getItem('alps-starlines') === 'on'; } catch { return false; } })();
function setStarPref(on: boolean) {
  starPref = on;
  try { localStorage.setItem('alps-starlines', on ? 'on' : 'off'); } catch { /* 保存できない */ }
  view.setStarLines(on);
}
view.setStarLines(starPref);
let world: Terrain | null = null;
let state: GameState | null = null;
let lastPlan: Plan | null = null;
const queued: Action[] = [];
let fxMode: FxMode = (() => { try { return (localStorage.getItem('alps-fx') as FxMode) || 'on'; } catch { return 'on'; } })();
/** 演出・撮影・ハイライトのあいだは山の時間を止める */
let paused = false;
const sound = createSound(`${base}audio/`);
const canAlpen = () => learned(career().medals).some((m) => m.id === 'alpen');
const koyariCard = createKoyariCard({ act: (a) => queued.push(a), canDance: canAlpen, face: (yaw) => { Object.assign(view.cam, { yaw, pitch: 0.12, dist: Math.min(view.cam.dist, 8) }); }, dance: () => { if (!canAlpen()) return false; view.pose('alpen'); sound.alpen(); return true; } });
const bird = createBirdQuiz({ zukan: () => zukanOf(charaUi.save()), commit: () => charaUi.commit(), sing: (id, x, y, z) => sound.sing(id, x, y, z), soundOff: () => sound.mode() === 'off' });
const cues = createCues((x, y, z) => sound.rustle(x, y, z));
const hints = createHints();
// チュートリアル（photoOn・view は下で決まるので、関数で後から読む）
const tut = createTutorial({
  act: (a) => queued.push(a),
  sheet: () => hud.sheet(),
  closeSheet: () => hud.closeSheet(),
  busy: () => view.cineActive() || photoOn || document.body.classList.contains('reel') || !!state?.quake || state?.player.mode === 'down',
  onDone: (completed) => {
    if (completed) hints.markSeen(['walk', 'vitals', 'scale', 'map', 'hut', 'helmet', 'drink', 'eat', 'photo', 'slide']);
    updateTut();
  },
});
// iPhone の Safari は user-scalable=no を無視して 2 本指で画面ごと拡大するので、それを止める（景色の寄り・引きは自前で扱う）
document.addEventListener('gesturestart', (e) => e.preventDefault());
// ボタンを押した音（画面のどのボタンでも）
document.addEventListener('click', (ev) => { if ((ev.target as HTMLElement | null)?.closest?.('button:not(.earBtn)')) sound.click(); }, true);

// ---------------------------------------------------------------- 画面の切り替え

const SCREENS = ['loading', 'title', 'chara', 'plan', 'pack', 'book', 'shop', 'end', 'check', 'ready'];
/** タイトルを開くたびに、記録の控えの案内を見直す（中身はアカウントへの保存を作ったあとで入れる） */
let saveHint = () => {};
function screen(id: string | null) {
  if (id === 'chara') charaUi.show();
  for (const s of SCREENS) $(s).classList.toggle('hidden', s !== id);
  // 結果画面・登山手帳などのうしろに、歩く画面のボタンが透けて見えないように
  document.body.classList.toggle('endOn', id !== null);
  saveHint();
}
for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-go]'))) {
  b.addEventListener('click', () => screen(b.dataset.go!));
}

applyText();
view.setComfort(comfort.calm, WIDTH_DEG[comfort.width]);
view.setCamHome(CAM_HOME[comfort.cam]);
view.setSaver(comfort.saver);
view.setCliffEdge(comfort.cliff === 'foot');
view.onBolt = (d) => {
  sound.thunder(d);
  // 字幕は、音が届くころに（1 秒に約 340 m）
  if (comfort.cues) setTimeout(() => { if (state && !state.inside && !document.hidden) caption(boltText(d)); }, (d / 340) * 1000);
};
const hud = createHud({
  act: (a) => queued.push(a),
  look: () => {
    view.cam.mode = view.cam.mode === 'look' ? 'follow' : 'look';
    view.cam.pitch = view.cam.mode === 'look' ? -0.05 : CAM_HOME[state?.inside ? 'back' : comfort.cam].pitch + 0.02;
    $('aLook').classList.toggle('on', view.cam.mode === 'look');
  },
  lookOut: () => lookOut(),
  quality: (q) => { view.setQuality(q); autoTune = false; }, // 自分で選んだら、勝手に変えない
  labels: (on) => setLabelsPref(on),
  labelsOn: () => labelsPref,
  starLines: () => starPref,
  setStarLines: (on) => setStarPref(on),
  quit: () => { dropWalk(); toTitle(); },
  getQuality: () => view.quality,
  comfort: (p) => { setComfort(p); if (p.cam) { view.setCamHome(CAM_HOME[p.cam], !check?.drone); hints.markSeen(['cam']); } view.setComfort(comfort.calm, WIDTH_DEG[comfort.width]); view.setSaver(comfort.saver); view.setCliffEdge(comfort.cliff === 'foot'); },
  photo: () => openPhoto(),
  fx: () => fxMode,
  setFx: (m) => { fxMode = m; try { localStorage.setItem('alps-fx', m); } catch { /* 保存できない */ } },
  sound: () => sound.mode(),
  setSound: (m) => sound.setMode(m),
  hints: () => hints.on(),
  setHints: (on) => { if (on) hints.reset(); hints.setOn(on); },
});

/** 小屋の窓辺に立って、外を見る */
function lookOut() {
  const i = state?.inside;
  if (!state || !i) return;
  goSpot(i, 'window');
  const top = i.sights[0], hidden = state.weather.now.fog > 0.002 || state.light < 0.12;
  view.cam.mode = 'look';
  view.cam.yaw = i.yaw + (top ? Math.max(-0.7, Math.min(0.7, top.off)) * 0.8 : 0);
  view.cam.pitch = top ? -Math.min(0.3, Math.max(0, top.el) * 0.6) : 0;
  $('aLook').classList.add('on');
  const list = i.sights.slice(0, 3).map((q) => `${q.name}（${q.km.toFixed(1)} km）`).join('・');
  say(state, hidden ? (state.light < 0.12 ? '窓の外は真っ暗だ' : '窓の外は霧で真っ白だ') : list ? `窓の外に ${list}` : '窓の外を眺めた', 'info');
}
/** 小屋に入った・出たとき：さっと暗くして、カメラを部屋の奥へ向ける */
function insideChanged(s: GameState, on: boolean) {
  const f = $('fade');
  f.classList.add('on');
  setTimeout(() => f.classList.remove('on'), 160);
  view.cam.mode = 'follow';
  if (on) Object.assign(view.cam, { dist: 9, pitch: 0.2 }); else view.homeCam();
  if (on && s.inside) view.cam.yaw = s.inside.yaw;
  $('aLook').classList.remove('on');
  if (check && !on && !check.drone) ckTexts();
}

const charaUi = createCharaUi({ onGo: () => { view.preload([charaUi.current().id]); planUi.showPlan(); } });
const career = () => careerOf(charaUi.save());
const locker = () => lockerOf(charaUi.save());
const selOf = (c: CharaDef) => selFor(locker(), c.id, c.look);
/** 選んでいる主人公（成長・道具・特殊スキル・コネを入れた体） */
function who() {
  const c = charaUi.current();
  const cs = charaSave(charaUi.save(), c);
  const fit = effectiveFitness(c, cs, career());
  return { c, cs, fit, charaId: c.id, icon: c.icon, name: c.name, note: `${c.sex}・${c.age} 歳・${c.weightKg} kg・所持金 ${cs.money.toLocaleString()} 円` };
}
const planUi = createPlanUi({
  onGo: (p) => ready(p), onWatch: (p) => start(p, false, true), onScreen: (id) => screen(id), who, career, locker,
  money: () => who().cs.money,
  sel: () => selOf(charaUi.current()),
  commit: () => charaUi.commit(),
  onShop: () => book.showShop(() => planUi.showPack()),
  onBook: () => { bookBack = () => planUi.showPlan(); book.showBook(); },
  onRegion: (id) => useRegion(id), onSheet: (c) => showPlanSheet(c),
  onWait: () => { const first = waitOut(career()); charaUi.commit(); return first ? '荒れる予報を見て、出発を見送りました。勲章「撤退の勇気」をもらいました。' : '荒れる予報を見て、出発を見送りました。よい判断です。'; },
});
let bookBack = () => screen('title');
// ---- 記録をアカウントに保存（別の端末で続ける）。別の端末の新しい記録があれば、タイトルで聞く
const cloud = createCloud({
  onStatus: () => setTimeout(() => { book.refreshData(); saveHint(); }),
  onRemote: (r) => {
    const box = $('cloudAsk');
    if (!r) { box.classList.add('hidden'); return; }
    box.innerHTML = '<b>☁ 別の端末の記録があります</b><p class="rs"></p><p class="ls"></p><div class="row2"><button class="primary">読み込む</button><button>この端末の記録を使う</button></div>';
    box.querySelector('.rs')!.textContent = `${new Date(r.at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} に保存：${r.summary}`;
    box.querySelector('.ls')!.textContent = r.local ? `この端末：${r.local}（読み込むと置き換わります）` : '読み込むと、この端末の記録は置き換わります。';
    const [yes, no] = box.querySelectorAll('button');
    yes.addEventListener('click', () => {
      if (cloud.takeRemote()) { box.innerHTML = '<b>読み込みました。もう一度起動します…</b>'; setTimeout(() => location.reload(), 600); }
      else box.querySelector('.ls')!.textContent = '⚠ 読み込めませんでした';
    });
    no.addEventListener('click', () => { cloud.keepLocal(); });
    box.classList.remove('hidden');
  },
});
const book = createBookUi({
  career, locker, commit: () => charaUi.commit(), onScreen: (id) => screen(id),
  wallet: () => {
    const c = charaUi.current(), cs = charaSave(charaUi.save(), c);
    return { name: c.name, icon: c.icon, money: cs.money, spend: (n) => { if (cs.money < n) return false; cs.money -= n; return true; } };
  },
  viewPhoto: (p, list) => showPhoto(p, list),
  onTutorial: () => startTutorial(),
  cloud: () => cloud,
  zukan: () => zukanOf(charaUi.save()),
  souvenirs: () => souvenirsOf(charaUi.save()),
});
// アカウントへの保存が使えない画面では、記録はこの端末のブラウザの中だけ。iPhone の Safari は、ほかのページに埋めこまれた画面の記録を消すことがあるので、
// 記録ができたあとのタイトルで一度だけ、控えの取り方を知らせる
const SAVE_HINT = 'alps-save-hint';
saveHint = () => {
  const box = $('saveHint'), st = cloud.status();
  let seen = true;
  try { seen = !!localStorage.getItem(SAVE_HINT); } catch { /* 保存できない画面では、書き出しにも残す物がない */ }
  if (seen || (st !== 'off' && st !== 'readonly') || !cloud.hasProgress()) { box.classList.add('hidden'); return; }
  if ($('title').classList.contains('hidden') || !box.classList.contains('hidden')) return;
  box.innerHTML = '<b>💾 記録の控えを取っておけます</b><p>この画面では、アカウントへの保存が使えません。記録はこの端末のブラウザの中だけにあり、iPhone の Safari などでは、閉じたあとに消えることがあります。登山手帳の「記録の保存」で書き出しておくと、あとで戻せます。</p><div class="row2"><button class="primary">記録の保存を開く</button><button>閉じる</button></div>';
  const [go, no] = box.querySelectorAll('button'), done = () => { try { localStorage.setItem(SAVE_HINT, '1'); } catch { /* 次も出る */ } box.classList.add('hidden'); };
  go.addEventListener('click', () => { done(); bookBack = () => screen('title'); book.showBook('data'); });
  no.addEventListener('click', done);
  box.classList.remove('hidden');
};
$('bookBack').addEventListener('click', () => bookBack());
$('tBook').addEventListener('click', () => { bookBack = () => screen('title'); book.showBook('level'); });
$('tShop').addEventListener('click', () => book.showShop(() => screen('title')));
$('endBook').addEventListener('click', () => { bookBack = () => screen('end'); book.showBook('level'); });

// ---- 写真を大きく見る
let pvList: Photo[] = [], pvIdx = 0, pvBack = 'title';
function showPhoto(p: Photo, list: Photo[]) {
  pvList = list;
  pvIdx = Math.max(0, list.indexOf(p));
  pvBack = SCREENS.find((id) => !$(id).classList.contains('hidden')) ?? 'title';
  drawPhoto();
  $('photoView').classList.remove('hidden');
}
function drawPhoto() {
  const p = pvList[pvIdx];
  if (!p) return;
  ($('pvImg') as HTMLImageElement).src = p.src;
  $('pvCap').innerHTML = `${p.caption.replace(/[<>&]/g, '')}<small>${p.when.replace(/[<>&]/g, '')}（${pvIdx + 1} / ${pvList.length}）</small>`;
}
$('pvPrev').addEventListener('click', () => { pvIdx = (pvIdx + pvList.length - 1) % pvList.length; drawPhoto(); });
$('pvNext').addEventListener('click', () => { pvIdx = (pvIdx + 1) % pvList.length; drawPhoto(); });
$('pvClose').addEventListener('click', () => { $('photoView').classList.add('hidden'); void pvBack; });
$('tPlan').addEventListener('click', () => screen('chara'));
$('tTut').addEventListener('click', () => startTutorial());
$('tutGo').addEventListener('click', () => startTutorial());
$('tCont').addEventListener('click', () => { const w = readWalk(); if (w) resumeWalk(w); else updateTut(); });
$('tutSkip').addEventListener('click', () => { tut.markSkipped(); updateTut(); });
/** はじめて開いたときだけ、タイトルに「はじめての方へ」を出す */
function updateTut() {
  const first = !tut.seen() && !career().trips;
  $('tutBox').classList.toggle('hidden', !first);
  const w = readWalk(), on = !!w && w.chara === charaUi.current().id;
  $('tCont').classList.toggle('hidden', !on);
  if (on) $('tCont').textContent = `▶ 前の続きから歩く（${w!.label.near ? `${w!.label.near.replace(/（.*/, '')}・` : ''}${w!.label.day + 1}日目 ${hourText(w!.label.clock)}）`;
}
function startTutorial() {
  const rec = defaultPlan();
  start({
    ...rec, course: TUTORIAL_COURSE, from: '西穂高口駅（新穂高ロープウェイ）', via: '西穂丸山', to: '西穂高口駅（新穂高ロープウェイ）',
    season: 'summer', stay: 'day', nights: 0, party: 1, startHour: 9, play: 'real', weather: 'clear', hazard: 0,
  }, true);
}
$('tQuick').addEventListener('click', () => start(defaultPlan()));
const updateQuick = () => { $('tQuick').textContent = `すぐに歩く（${charaUi.current().icon} ${charaUi.current().name}・燕岳・夏・日帰り）`; };
updateQuick();

const controls = createControls(canvas, view.cam, (code) => {
  if (!state || check?.drone) return;
  const KEYS: Record<string, Action> = {
    Space: 'arrest', KeyR: 'rest', KeyE: 'eat', KeyQ: 'drink', KeyP: 'pace', KeyC: 'careful', KeyL: 'lamp', KeyG: 'down', KeyT: 'auto', KeyK: 'helmet', KeyY: 'offgo',
  };
  if (KEYS[code]) queued.push(KEYS[code]);
  if (code === 'KeyM') hud.sheetOpen() ? hud.closeSheet() : hud.openSheet('map');
  if (code === 'KeyI') hud.sheetOpen() ? hud.closeSheet() : hud.openSheet('gear');
  if (code === 'KeyH') hud.sheetOpen() ? hud.closeSheet() : hud.openSheet('hut');
  if (code === 'KeyF') { if (state.inside) hud.spotAct(); else if (state.atHut) queued.push('enter'); }
  if (code === 'KeyV') $('aLook').click();
  if (code === 'KeyZ') $('aCam').click();
  if (code === 'KeyX' && world && view.starSky().clear > 0.3) { setStarPref(!starPref); return; }
  if (code === 'KeyN') { setLabelsPref(!labelsPref); hud.labelsChanged(); }
  if (code === 'KeyB' && !$('aPhoto').classList.contains('hidden')) $('aPhoto').click();
  if (code === 'Escape') hud.closeSheet();
});

// ---------------------------------------------------------------- 開始・終了

/** 自分の記録の写真と印：近くを通ると、その写真を出す */
let mySpots: { x: number; z: number; spot: TrackSpot; seen: boolean }[] = [], cardUntil = 0;
function placeSpots(s: GameState, p: Plan) {
  const t = s.terrain, tr = p.track && s.ghost ? trackById(p.track.id) : null;
  mySpots = (tr?.spots ?? []).map((spot) => ({ x: (spot.lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - spot.lat) * t.meta.mLat, spot, seen: false })).filter((q) => q.x > 0 && q.z > 0 && q.x < t.width && q.z < t.depth);
  view.setSpots(mySpots.map((q) => ({ x: q.x, y: heightAt(t, q.x, q.z), z: q.z, name: `${q.spot.photo ? '📷' : '📍'} ${q.spot.name}` })));
  $('spotCard').classList.add('hidden');
}
function stepSpots(s: GameState) {
  const now = performance.now();
  if (cardUntil && now > cardUntil) { cardUntil = 0; $('spotCard').classList.add('hidden'); }
  if (!mySpots.length || cardUntil) return;
  const q = mySpots.find((k) => !k.seen && Math.hypot(k.x - s.player.x, k.z - s.player.z) < 25);
  if (!q) return;
  q.seen = true;
  const ph = spotPhoto(q.spot), card = $('spotCard');
  if (!ph) return;
  card.innerHTML = '<img alt=""><span><b>あの日の写真</b><br><small></small></span>';
  card.querySelector('img')!.src = ph.src;
  card.querySelector('small')!.textContent = ph.when;
  card.onclick = () => showPhoto(ph, [ph]);
  card.classList.remove('hidden');
  cardUntil = now + 7000;
}

/** 出発前の確かめ：登山相談所の人のひとことと、済ませておくこと（出発は止めない） */
let readyPlan: Plan | null = null;
function ready(p: Plan) {
  readyPlan = p;
  const need = planUi.need();
  const c = p.course === 'custom' ? null : courseById(p.course);
  const say = counsel({ p: p.packing, season: p.season, needL: need?.waterL, needSnack: need?.snack, stay: p.stay, helmet: c?.helmet === 'required', money: who().cs.money });
  const prep = p.prep ?? { ...READY };
  const items: [keyof Prep, string, string][] = [
    ['file', '登山計画書を出す', 'もしものとき、探す範囲が狭くなる'],
    ['map', '地図をスマートフォンに保存する', '圏外でも地図が出る'],
    ['family', '家族に下山の予定を伝える', '予定を過ぎたら、通報してもらえる'],
  ];
  $('readyBody').innerHTML = `<div class="counsel"><b>登山相談所の人</b>${say.length
    ? `<ul>${say.map((q) => `<li>${q}</li>`).join('')}</ul>`
    : '<p>持ち物はそろっていますね。早めに着いて、早めに引き返す判断を。お気をつけて。</p>'}</div>`;
  for (const [k, t, n] of items) {
    if (k === 'map' && !p.packing.phone) continue;
    const l = document.createElement('label');
    l.className = 'readyRow';
    l.innerHTML = `<input type="checkbox" id="rd-${k}"${prep[k] ? ' checked' : ''}><span>${t}<small>${n}</small></span>`;
    l.querySelector('input')!.addEventListener('change', (e) => { prep[k] = (e.target as HTMLInputElement).checked; });
    $('readyBody').appendChild(l);
  }
  p.prep = prep;
  $('readyGo').textContent = say.length ? 'それでも出発する' : '出発する';
  screen('ready');
}
$('readyGo').addEventListener('click', () => readyPlan && start(readyPlan));
$('readyBack').addEventListener('click', () => $('toPack').click());

/** 歩いている途中の記録（walksave.ts）：出発したときの道と、次に書くまでの秒 */
let firstRoute: Route | null = null, saveIn = 0, savable = false, triedAt: number | undefined;
function saveWalk() {
  saveIn = 20;
  const s = state;
  if (!s || !savable || !lastPlan || !canPack(s)) return;
  try {
    const near = courseById(lastPlan.course)?.name ?? s.targets[0] ?? s.route?.stops[1]?.name ?? '';
    writeWalk({ plan: lastPlan, chara: s.player.charaId, packed: pack(s, firstRoute), at: Date.now(), label: { near, day: s.day, clock: s.clock }, tried: triedAt });
  } catch (e) { console.warn('resume: save failed', e); }
}
/** 書き残した所から続ける */
function resumeWalk(w: WalkSave) {
  triedAt = w.tried;
  if (w.chara !== who().c.id) { notice('続きは、歩いていた主人公を選ぶと始められます'); return; }
  start(w.plan, false, false, w);
}

function start(p: Plan, tutorial = false, watch = false, back?: WalkSave) {
  if (!world) return;
  // ほかの山域の地形を開いているとき（練習の山のあとの「すぐに歩く」など）は、読み込んでから始める
  const rid = planRegion(p);
  if (world.region.id !== rid) { void withRegion(rid, () => start(p, tutorial, watch, back)); return; }
  lastPlan = p;
  const safety = planUi.safetyOf(p);
  if (tutorial) tut.begin(); else tut.stop();
  // 崩落で地形が変わるので、毎回まっさらな写しから始める
  const t = cloneTerrain(world);
  const w = who();
  const sel = selOf(w.c);
  const way = tutorial || watch || rid === 'fuji' ? null : wayFor(planStops(p)[0], p.season, p.startHour, p.way, planUi.dayOfPlan(p)), wait = way?.wait ?? 0;
  state = newGame({
    terrain: t, season: p.season, fall: fallOf(p), dayPick: p.dayPick, play: p.play, fitness: p.fitness, packing: p.packing, pack: p.pack, partySize: p.party,
    stops: planStops(p), startHour: p.startHour + wait, weather: p.weather === 'auto' ? undefined : p.weather, hazard: p.hazard, bugs: comfort.bugs, real: tutorial ? undefined : p.real, date: tutorial ? undefined : p.day,
    seed: (tutorial ? undefined : p.wx) ?? Math.floor(Math.random() * 1e6), after: tutorial ? null : planUi.eventOf(p)?.what ?? null,
    chara: { id: w.c.id, name: w.c.name, fit: w.fit, injury: w.c.injury }, money: Math.max(0, w.cs.money - (way?.yen ?? 0)),
    track: planUi.trackOf(p), course: p.course === 'custom' ? null : p.course, targets: planTargets(p, world), look: cosmeticOf(sel), kgAdj: selKgAdj(sel, !!p.packing.helmet),
    prep: tutorial ? undefined : p.prep ?? READY,
    ...(tutorial ? {} : { book: safety.book, turn: safety.turn }),
  });
  state.app.nights = p.nights;
  state.canLead = !!career().medals.rock;
  document.body.classList.toggle('watch', watch);
  if (watch) { beginWatch(state); state.timeScale = 10; }
  p.wx = undefined;
  rewarded = false;
  firstRoute = state.route;
  saveIn = 5;
  // 山行記録（GPX）で歩くときと、チュートリアル・眺めるモードは書き残さない
  savable = !tutorial && !watch && !p.track;
  if (back) {
    try { unpack(state, back.packed); } catch (e) {
      console.warn('resume: load failed', e);
      dropWalk();
      toTitle();
      notice('前の続きを読み込めませんでした。はじめから計画してください');
      return;
    }
  } else { triedAt = undefined; dropWalk(); }
  const mem = p.day ? memoryOf(p.day) : null;
  if (mem && !tutorial && !back) say(state, `📔 ${mem.title}（${mem.day.replace(/-0?/g, '/')}）${mem.note ? `「${mem.note}」` : ''}`, 'good', 3);
  if (!back && way?.tired) state.player.mental = Math.max(40, state.player.mental - way.tired);
  if (!back && way?.slept) state.player.acclim = 8;
  if (!back && wait >= 0.25) say(state, `ロープウェイの列に ${Math.round(wait * 60)} 分ほど並んだ`, 'info');
  if (!back && way && (way.yen || way.tired)) say(state, `${way.name}で${planStops(p)[0].replace(/（.*/, '')}へ${way.yen ? `（${way.yen.toLocaleString()} 円）` : ''}`, 'info');
  placeSpots(state, p);
  state.events.length = 0;
  view.cam.mode = 'follow';
  view.homeCam();
  const r = state.route;
  if (r && r.pts.length > 3) {
    const a = r.pts[0], b = r.pts[Math.min(r.pts.length - 1, 12)];
    if (!back) state.player.heading = Math.atan2(b.x - a.x, b.z - a.z);
    view.cam.yaw = view.clearYaw(state, state.player.heading);
  }
  hud.reset(state);
  hud.show(true);
  if (watch) hints.hide(); else hints.start();
  screen(null);
  $('aLook').classList.remove('on');
  highlights.length = 0;
  cineQueue.length = 0;
  seenKinds.clear();
  closePhoto();
  const s0 = state;
  if (back) { say(s0, '歩いていた所から続ける', 'good', 2.5); return; }
  const c = courseById(p.course);
  const first = s0.route?.stops[0]?.name ?? '';
  // 出発：空から主人公へ降りてくる
  setTimeout(() => {
    if (state !== s0) return;
    play('depart', s0, c ? c.name.replace(/（.*/, '') : first, `${first}から出発${s0.targets.length ? `・目指すは${s0.targets.join('・')}` : ''}`, { dur: 5, shot: `${first}を出発` });
  }, 400);
}

// ---------------------------------------------------------------- 確認モード（場所を選んで、空から自由に見て回る）

let check: { spot: Spot; season: SeasonId; hour: number; on?: OnDate; drone: boolean } | null = null;
const ckSel: { season: SeasonId; hour: number; on?: OnDate; sky?: Sky; region?: RegionId } = { season: 'summer', hour: 9 };
const ckHold = { up: false, down: false };
let ckLabels = labelsPref;
let spots: Spot[] = [];
function openCheck() {
  if (!world) return;
  if (!spots.length) spots = checkSpots(world);
  if (check) { ckSel.season = check.season; ckSel.hour = check.hour; ckSel.on = check.on; }
  ckSel.region = world?.region.id;
  renderCheckList($('checkBody'), spots, ckSel, (sp, season, hour, on) => { sound.hush(); startCheck(sp, season, hour, on); }, { mode: () => sound.mode(), setMode: (m) => sound.setMode(m), play: (id, d) => sound.audition(id, d), stop: () => sound.hush() });
  // 山域を変える（地形を読み直して、一覧を作り直す）
  const sel = document.createElement('select');
  for (const r of REGIONS.filter((q) => coursesOf(q.id).length)) sel.add(new Option(r.name, r.id, false, r.id === world.region.id));
  sel.addEventListener('change', () => { if (check) toTitle(); void withRegion(sel.value as RegionId, () => openCheck()); });
  const lab = document.createElement('label');
  lab.append('山域 ', sel);
  $('checkBody').querySelector('.ckOpts')?.prepend(lab);
  screen('check');
}
$('tCheck').addEventListener('click', () => openCheck());
$('tLang').addEventListener('click', () => { setLang(lang() === 'en' ? 'ja' : 'en'); syncLang(); });
$('tUnit').addEventListener('click', () => { setUnits(units() === 'us' ? 'metric' : 'us'); syncLang(); });
const syncLang = () => {
  $('tLang').textContent = lang() === 'en' ? '🌐 日本語' : '🌐 English';
  $('tUnit').classList.toggle('hidden', lang() !== 'en');
  $('tUnit').textContent = units() === 'us' ? 'Units: ft / mi / °F' : 'Units: m / km / °C';
};
syncLang();
$('ckBack').addEventListener('click', () => sound.hush());
$('ckBack').addEventListener('click', () => (check && state ? screen(null) : screen('title')));
$('ckList').addEventListener('click', () => openCheck());
$('ckEnd').addEventListener('click', () => toTitle());
$('ckHour').addEventListener('click', () => {
  if (!state || !check) return;
  const i = CHECK_HOURS.findIndex((h) => h > check!.hour + 0.01);
  check.hour = CHECK_HOURS[i < 0 ? 0 : i];
  setHour(state, check.hour);
  if (!check.spot.weather) ckSky(state, check.spot);
  ckTexts();
});
const watchCard = createWatchCard($('watchCard'), { cam: view.cam, peaks: () => view.peaks(), next: watchNext });
const ckNotes = createCheckNotes($('ckNotes'), {
  now: () => {
    if (!check || !state) return null;
    const c = view.cam, p = state.player, f = check.drone ? c.focus : { x: p.x, y: p.y + 1.5, z: p.z };
    return { t: state.terrain, view: { focus: { ...f }, yaw: c.yaw, pitch: c.pitch, dist: c.dist }, spot: check.spot.name, season: check.season, on: check.on, hour: Math.round(state.clock * 10) / 10 };
  },
  go: (n) => {
    const sp: Spot = { group: 'メモ', name: n.near, focus: n.focus, yaw: n.yaw, pitch: n.pitch, dist: n.dist, place: n.near };
    const run = () => startCheck(sp, n.season as SeasonId, n.hour, n.on);
    if (world?.region.id === n.region) run(); else { toTitle(); void withRegion(n.region as RegionId, run); }
  },
});
$('ckNote').addEventListener('click', () => (ckNotes.isOpen ? ckNotes.close() : ckNotes.open()));
$('ckLabel').addEventListener('click', () => { ckLabels = !ckLabels; setLabelsPref(ckLabels); ckTexts(); });
$('ckStand').addEventListener('click', () => (check?.drone ? ckStand() : ckFly()));
for (const [id, k] of [['ckUp', 'up'], ['ckDown', 'down']] as const) {
  const b = $(id);
  b.addEventListener('pointerdown', (e) => { ckHold[k] = true; b.setPointerCapture(e.pointerId); e.preventDefault(); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(ev, () => { ckHold[k] = false; });
}
function ckTexts() {
  if (!check) return;
  $('ckWhere').textContent = check.spot.name;
  $('ckHourTxt').textContent = hourText(state?.clock ?? check.hour);
  $('ckLabel').classList.toggle('on', ckLabels);
  $('ckStand').textContent = check.drone ? '🧍 ここに立つ' : '🚁 空から見る';
}


/** 確認モードの空もよう（晴れ・雨・雨上がり・雪の朝）と、その地面 */
function ckSky(s: GameState, sp: Spot) {
  if (!setSky(s, ckSel.sky ?? 'clear', sp.focus.y)) say(s, 'この日付では、ここには雪が積もらない。もっと寒い日付か、高い場所を選ぶと見られる', 'info', 6);
}

/** 確認モードを始める（同じ季節なら作り直さずに、カメラだけ動かす） */
function startCheck(sp: Spot, season: SeasonId, hour: number, on?: OnDate) {
  if (!world) return;
  const want = withDate(withFall(seasonOf(world.region, season), sp.fall, world.region.id), on);
  const reuse = !!(check && state && state.season.id === season && state.season.month === want.month && state.season.day === want.day);
  if (!reuse) {
    tut.stop();
    hints.hide();
    cineQueue.length = 0;
  if (view.cineActive()) view.skipCine();
    closePhoto();
    const w = who();
    const sel = selOf(w.c);
    const rec = recommendPacking(season, 'day', 0);
    state = newGame({
      terrain: cloneTerrain(world), season, fall: sp.fall, date: on ? `2026-${String(on.month).padStart(2, '0')}-${String(on.day).padStart(2, '0')}` : undefined, play: 'nofatigue', fitness: 'normal', packing: rec.packing, pack: rec.pack, partySize: 1,
      stops: [sp.place], startHour: hour, weather: 'clear', hazard: 0, quiet: true, seed: 3180,
      chara: { id: w.c.id, name: w.c.name, fit: w.fit, injury: 0 }, money: w.cs.money,
      course: null, targets: [], look: cosmeticOf(sel), kgAdj: selKgAdj(sel, !!rec.packing.helmet),
    });
    state.sandbox = true;
    state.autoQuake = false;
    state.freeRoam = true;
    state.events.length = 0;
    hud.reset(state);
    highlights.length = 0;
    cineQueue.length = 0;
  }
  const s = state!;
  // 確認モードの夜は、星がよく見える月のない晩にする
  s.moonYear = darkYear(dayOfYear(s.season.month, s.season.day), s.terrain.region.sun);
  s.eye = 1;
  setHour(s, hour);
  if (sp.weather) forceWeather(s.weather, sp.weather, s.hours);
  else ckSky(s, sp);
  if (sp.stand) {
    const p = s.player;
    p.x = sp.stand.x; p.z = sp.stand.z; p.y = standY(s.terrain, p.x, p.z);
    p.mode = 'walk'; p.moving = false; p.speed = 0;
  }
  s.inside = null;
  check = { spot: sp, season, hour, on, drone: false };
  ckFlyTo(sp);
  if (sp.inside) {
    // 小屋の中から見る（季節の外でも入れる）
    check.drone = false;
    document.body.classList.remove('drone');
    view.cam.mode = 'follow';
    s.atHut = sp.inside;
    enterHut(s);
  }
  ckLabels = labelsPref;
  view.setLabels(ckLabels);
  screen(null);
  hud.show(true);
  document.body.classList.add('check');
  $('checkUi').classList.remove('hidden');
  ckTexts();
}
function ckFlyTo(sp: { focus: { x: number; y: number; z: number }; yaw: number; pitch: number; dist: number }) {
  if (!check) return;
  if (state) state.inside = null;
  const c = view.cam;
  c.mode = 'free';
  c.focus = { ...sp.focus };
  c.yaw = sp.yaw; c.pitch = sp.pitch; c.dist = sp.dist;
  check.drone = true;
  document.body.classList.add('drone');
  $('aLook').classList.remove('on');
  hud.closeSheet();
}
/** 見ている点の真下に立って、ふつうに歩く */
function ckStand() {
  if (!state || !check) return;
  const s = state, p = s.player, f = view.cam.focus;
  if (inField(s.terrain, f.x, f.z, 20)) {
    // 近くに登山道があれば、その上に立つ
    const on = nearestTrailInside(s.terrain, f.x, f.z, 12, 8, heightAt(s.terrain, f.x, f.z));
    p.x = on ? on.x : f.x; p.z = on ? on.z : f.z; p.y = standY(s.terrain, p.x, p.z);
  }
  p.mode = 'walk'; p.lost = false;
  check.drone = false;
  document.body.classList.remove('drone');
  view.cam.mode = 'follow';
  view.homeCam();
  ckTexts();
}
/** 自分のまわりを空から見る */
function ckFly() {
  if (!state || !check) return;
  const p = state.player;
  ckFlyTo({ focus: { x: p.x, y: p.y + 1.5, z: p.z }, yaw: view.cam.yaw, pitch: 0.45, dist: 30 });
  ckTexts();
}
function endCheck() {
  if (!check) return;
  check = null;
  ckNotes.close();
  document.body.classList.remove('check', 'drone');
  $('checkUi').classList.add('hidden');
  view.cam.mode = 'follow';
  view.setLabels(labelsPref);
}
/** 空から見ているあいだ：スティック・WASD で見る点を動かし、▲▼（E・Q）で上下。山の時間は止める */
function droneStep(dt: number) {
  const s = state;
  if (!s) return;
  for (const a of queued.splice(0)) void a;
  const t = s.terrain, c = view.cam, f = c.focus;
  const { f: fw, r, hurry } = controls.move();
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  const g0 = heightAt(t, f.x, f.z);
  let agl = f.y - g0;
  const sp = Math.min(400, Math.max(4, c.dist * 0.7)) * (hurry ? 3 : 1);
  const nx = f.x + (fx * fw - fz * r) * sp * dt, nz = f.z + (fz * fw + fx * r) * sp * dt;
  if (inField(t, nx, nz, 30)) { f.x = nx; f.z = nz; }
  const vz = (ckHold.up || controls.held.has('KeyE') ? 1 : 0) - (ckHold.down || controls.held.has('KeyQ') ? 1 : 0);
  agl += vz * Math.min(300, Math.max(2, c.dist * 0.5)) * dt * (hurry ? 3 : 1);
  f.y = heightAt(t, f.x, f.z) + Math.max(0.3, agl);
  $('ckHourTxt').textContent = hourText(s.clock);
}

// ---------------------------------------------------------------- 演出・ハイライト

const highlights: Photo[] = [];
const seenKinds = new Set<string>();
const pendingShots: { caption: string; stamp?: string }[] = [];

function whenText(s: GameState) { return `${dateText(s.season, s.day)} ${clockText(s.clock)}`; }

/** 道中のハイライト（その山行のあいだだけ持つ小さな写真） */
function takeHighlight(s: GameState, caption: string) {
  const src = view.snap({ maxW: 720, q: 0.72 });
  highlights.push({ id: `h${Date.now()}${highlights.length}`, src, caption, when: whenText(s), kind: 'highlight', course: s.courseId ?? undefined });
  if (highlights.length > 24) highlights.splice(1, 1);
}

function cineUi(on: boolean, title = '', sub = '') {
  const c = $('cine');
  document.body.classList.toggle('cinema', on);
  if (on) {
    $('cineTitle').textContent = title;
    $('cineSub').textContent = sub;
    c.classList.remove('hidden');
    requestAnimationFrame(() => c.classList.add('on'));
  } else {
    c.classList.remove('on');
    setTimeout(() => { if (!c.classList.contains('on')) c.classList.add('hidden'); }, 600);
  }
}
$('cineSkip').addEventListener('click', () => view.skipCine());

type PlayOpts = { dur?: number; target?: { x: number; y: number; z: number }; shot?: string; stamp?: string; onEnd?: () => void };
/** 演出の順番待ち（ほかの演出・撮影・滑落の最中に来たもの）。古くなったら流さずに写真だけ残す */
const cineQueue: { kind: Parameters<typeof view.cinema>[0]; title: string; sub: string; o: PlayOpts; at: number }[] = [];
let cineGap = 0;
/** いま演出を始めてよいか（ほかの演出・撮影・滑落や転倒・地震・お知らせの板の最中は待つ） */
function cineFree(s: GameState) {
  const p = s.player;
  return !view.cineActive() && !photoOn && !document.body.classList.contains('reel') && !hud.modalOpen()
    && p.mode !== 'slide' && p.mode !== 'down' && !s.quake && cineGap <= 0;
}
function pumpCine(s: GameState, dt: number) {
  if (view.cineActive()) { cineGap = 0.8; return; }
  cineGap = Math.max(0, cineGap - dt);
  if (!cineQueue.length || !cineFree(s)) return;
  const c = cineQueue.shift()!;
  // 20 秒以上待ったものは、演出は流さずにハイライトの写真だけ
  if (performance.now() - c.at > 20000) {
    if (c.o.shot) pendingShots.push({ caption: c.o.shot, stamp: c.o.stamp });
    c.o.onEnd?.();
    return;
  }
  play(c.kind, s, c.title, c.sub, c.o);
}

/** 演出のカメラを流す。shot があれば途中でハイライトを撮る */
function play(kind: Parameters<typeof view.cinema>[0], s: GameState, title: string, sub: string, o: PlayOpts = {}) {
  if (fxMode === 'off') {
    if (o.shot) pendingShots.push({ caption: o.shot, stamp: o.stamp });
    o.onEnd?.();
    return;
  }
  // ほかの演出などの最中なら、順番を待つ（下山の演出は先頭に）
  if (!cineFree(s)) {
    const item = { kind, title, sub, o, at: performance.now() };
    if (kind === 'goal') cineQueue.unshift(item);
    else if (cineQueue.length < 2) cineQueue.push(item);
    else { if (o.shot) pendingShots.push({ caption: o.shot, stamp: o.stamp }); o.onEnd?.(); }
    return;
  }
  hud.closeSheet();
  hints.hide();
  cineUi(true, title, sub);
  sound.sting(kind);
  view.cinema(kind, s, {
    dur: (o.dur ?? 6) * (fxMode === 'short' ? 0.55 : 1), target: o.target,
    onMid: () => { if (o.shot) pendingShots.push({ caption: o.shot, stamp: o.stamp }); },
    onEnd: () => { cineUi(false); o.onEnd?.(); },
  });
}

/** 山の中のできごとから、演出とハイライトを決める */
function director(e: GameEvent, s: GameState) {
  const p = s.player;
  if (e.type === 'inside') { insideChanged(s, e.on); return; }
  if (e.type === 'souvenir') {
    if (!s.sandbox && addSouvenir(souvenirsOf(charaUi.save()), e.id, e.hut)) say(s, '登山手帳の「おみやげ」に加えた', 'good');
    charaUi.commit();
    return;
  }
  if (e.type === 'summit') {
    if (!check && !s.sandbox) { const r = observePeak(zukanOf(charaUi.save()), e.name, s); if (r.first) say(s, `図鑑に載った：${e.name}`, 'good'); charaUi.commit(); }
    const alt = peakDef(e.name)?.alt ?? e.y;
    const target = s.targets.includes(e.name);
    play('summit', s, e.name, `${alt.toLocaleString()} m 登頂${target ? '' : '（寄り道）'}`, {
      dur: 7, shot: `${e.name} 山頂（${alt.toLocaleString()} m）`, stamp: `${e.name} ${alt.toLocaleString()}m`,
      onEnd: () => { if (fxMode !== 'off' && highlights.length >= 3) setTimeout(() => playReel(highlights.slice(-8), `${e.name}までの道のり`, 1.9), 250); },
    });
  } else if (e.type === 'sunrise') {
    play('sunrise', s, 'ご来光', e.at === 'hut' ? `${e.peak}の前から` : e.at === 'ridge' ? '稜線から' : `${e.peak}の山頂から`, { dur: 7, shot: `${e.peak}のご来光`, stamp: `${e.peak} ご来光` });
  } else if (e.type === 'animal' && e.what === 'seen' && !seenKinds.has(e.kind)) {
    seenKinds.add(e.kind);
    const a = s.animals.find((q) => q.id === e.id);
    if (!a) return;
    const name = ANIMAL_NAME[e.kind];
    if (e.kind === 'bear' || e.kind === 'inoshishi') {
      play('bear', s, name, '目を離さず、ゆっくり距離をとる。追い払う道具を手に', { dur: 3, target: a, shot: `${name}に出会った` });
    } else {
      const sub = e.kind === 'raicho' ? '国の特別天然記念物。静かに見守ろう' : e.kind === 'kamoshika' ? '国の特別天然記念物' : e.kind === 'shika' ? '高山植物を食べてしまう。増えすぎが問題に' : '食べ物をねらう。休憩中は気をつけて';
      play('animal', s, name, sub, { dur: 4.5, target: a, shot: `${name}に出会った` });
    }
  } else if (e.type === 'animal' && e.what === 'repelled') {
    pendingShots.push({ caption: `${ANIMAL_NAME[e.kind]}を追い払った` });
  } else if (e.type === 'zone' && e.enter && e.level === 2 && !seenKinds.has(`z:${e.name}`)) {
    seenKinds.add(`z:${e.name}`);
    play('zone', s, e.name, p.helmetOn ? 'ヘルメット必携の難所。三点支持で慎重に' : 'ヘルメット必携の難所！ 🪖をかぶろう', { dur: 4.5, shot: `${e.name}へ` });
  } else if (e.type === 'arrive') {
    const pl = s.terrain.places.find((q) => q.id === e.placeId);
    if (pl && pl.kind !== 'trailhead') pendingShots.push({ caption: `${pl.name}に到着` });
  }
}

// ---------------------------------------------------------------- 図鑑（観察の登録）

let zRun: ZukanRun = newRun();
let zFor: GameState | null = null;
/** 図鑑に載ったときの知らせ（最初に見たとき・最大記録の更新）。保存も */
function zukanNotes(s: GameState, notes: ZNote[], photo = false): string[] {
  const lines: string[] = [];
  for (const n of notes) {
    if (n.how === 'ambient') {
      // 姿と声を出す（知らせの文は zukanTick が出している）
      view.visit(s, { id: n.id, name: n.sp.name, size: n.size });
      sound.voice(n.id);
      // 最大記録の更新は、出会いの文とは別に知らせる
      if (n.seen.record) say(s, noteText(n), 'good', 3);
      charaUi.commit();
      continue;
    }
    if (n.seen.first || n.seen.record || photo) lines.push(noteText(n));
    if (!photo && (n.seen.first || n.seen.record)) say(s, noteText(n), 'good', n.seen.record ? 3 : 2.5);
  }
  if (notes.length) charaUi.commit();
  return lines;
}
function zukanStep(s: GameState, dt: number) {
  if (zFor !== s) { zFor = s; zRun = newRun(); }
  const z = zukanOf(charaUi.save());
  const notes = zukanTick(s, z, zRun, dt);
  if (notes.length) zukanNotes(s, notes);
}
/** 山座同定：札の出ている山を 3 秒見ると「見た山」に載る（13-6）。遠さの記録は 1 回の山行で 1 度だけ直す */
let seenT = new Map<string, number>(), seenFor: GameState | null = null, seenTick = 0;
function viewStep(s: GameState, dt: number) {
  if (seenFor !== s) { seenFor = s; seenT = new Map(); }
  seenTick += dt;
  if (seenTick < 0.5) return;
  const step = Math.min(1, seenTick);
  seenTick = 0;
  if (s.inside || s.light < 0.15) return;
  const z = zukanOf(charaUi.save()), fresh: { name: string; km: number }[] = [];
  let got = false;
  for (const q of view.peaks()) {
    const a = seenT.get(q.name) ?? 0;
    seenT.set(q.name, a + step);
    const e = z.e[`view:${q.name}`];
    // 初めての山と、前よりも 2 割以上遠くから見えたとき
    if (a >= 3 || a + step < 3 || (e && q.km < (e.max ?? 0) * 1.2)) continue;
    if (observeView(z, q.name, q.km, s).first) fresh.push(q);
    got = true;
  }
  if (got) charaUi.commit();
  if (!fresh.length) return;
  fresh.sort((a, b) => b.km - a.km);
  say(s, `🔭 図鑑の「見た山」に載った：${fresh.slice(0, 3).map((q) => `${q.name}（${q.km.toFixed(q.km < 10 ? 1 : 0)} km）`).join('・')}${fresh.length > 3 ? ` ほか ${fresh.length - 3} 山` : ''}`, 'good', 2.5);
}
/** 一番星：晴れた夕方に、明るい惑星が見え始めたら 1 日 1 回だけ知らせる */
let duskDay = -1, duskGame: GameState | null = null;
function duskStep(s: GameState) {
  if (duskGame !== s) { duskGame = s; duskDay = -1; }
  if (s.inside || s.day === duskDay || s.clock < 15 || s.weather.now.cloud > 0.45 || s.weather.now.fog > 0.3) return;
  const p = eveningStar(doyOf(s), s.clock, s.moonYear, s.sun.elev, s.terrain.region.sun);
  if (!p) return;
  duskDay = s.day;
  holdFor(s, 'dusk', 10, '⭐', '一番星');
  say(s, `一番星が見える：${p.name}（${DIRS[(Math.round(Math.atan2(p.v[0], -p.v[2]) / (Math.PI / 4)) + 8) % 8]}の空）`, 'info', 1.5);
}
/** 星座と惑星：晴れた夜に、画面のまん中に 2 秒とらえると図鑑に載る */
let starAt = '', starT = 0;
function starStep(s: GameState, dt: number) {
  // 惑星は、星座がそろう前の夕方から見つけられる
  const q = view.starSky(), cam = q.air > 0.55 && s.sun.elev < -3 && q.m && !s.inside ? photoCam() : null;
  const pl = cam ? planetNear(doyOf(s), s.clock, s.moonYear, q.m!, [cam.dx, cam.dy, cam.dz]) : null;
  const c = pl && s.sun.elev < duskElev(pl.mag) - 1.5 ? pl : cam && q.clear > 0.55 ? constellationAt(q.m!, [cam.dx, cam.dy, cam.dz]) : null;
  if (!c) { starAt = ''; return; }
  if (c.id !== starAt) { starAt = c.id; starT = 0; }
  const before = starT;
  starT += dt;
  if (before >= 2 || starT < 2) return;
  if (observeStar(zukanOf(charaUi.save()), c.id, s).first) { say(s, `図鑑に載った：${c.name}`, 'good', 2.5); charaUi.commit(); }
}
/** 撮影のカメラ（画面のまん中・向き） */
function photoCam(): Cam | null {
  const d = view.dbg as { nearCam?: { position: { x: number; y: number; z: number }; fov: number; aspect: number; getWorldDirection(v: unknown): { x: number; y: number; z: number } }; THREE?: { Vector3: new () => unknown } };
  if (!d.nearCam || !d.THREE) return null;
  const dir = d.nearCam.getWorldDirection(new d.THREE.Vector3());
  return { x: d.nearCam.position.x, y: d.nearCam.position.y, z: d.nearCam.position.z, dx: dir.x, dy: dir.y, dz: dir.z, fovY: d.nearCam.fov, aspect: d.nearCam.aspect };
}

// ---------------------------------------------------------------- 撮影モード

let photoOn = false;
let poseI = 0;
function openPhoto() {
  const s = state;
  if (!s || photoOn || view.cineActive()) return;
  photoOn = true;
  paused = true;
  hud.closeSheet();
  document.body.classList.add('photo');
  $('photoUi').classList.remove('hidden');
  setPhotoMode('self');
  setLong(null);
  $('phLong').classList.toggle('hidden', !!s.inside || view.starSky().clear < 0.25);
  const pl = s.near ? s.terrain.places.find((q) => q.name === s.near) : null;
  $('photoWhere').textContent = pl?.kind === 'peak' ? `${pl.name} 山頂（${(peakDef(pl.name)?.alt ?? Math.round(pl.y)).toLocaleString()} m）` : pl ? pl.name : `標高 ${Math.round(s.player.y).toLocaleString()} m`;
}
/** 夜の長い露光：ふつう → 星を点で → 星の跡 */
let longShot: LongShot | null = null;
const LONG_TEXT: Record<LongShot, string> = { point: '星（15 秒）', trail: '星の跡（30 分）' };
function setLong(v: LongShot | null) { longShot = v; $('phLong').innerHTML = `🌌<small>${v ? LONG_TEXT[v] : 'ふつう'}</small>`; $('phLong').classList.toggle('on', !!v); }
$('phLong').addEventListener('click', () => {
  setLong(longShot === null ? 'point' : longShot === 'point' ? 'trail' : null);
  if (longShot) { setPhotoMode('view'); view.cam.pitch = -0.32; }
});
function setPhotoMode(m: 'self' | 'view') {
  if (!state) return;
  view.photoCam(m, state);
  $('phSelf').classList.toggle('on', m === 'self');
  $('phView').classList.toggle('on', m === 'view');
  $('phPose').classList.toggle('hidden', m !== 'self');
}
function closePhoto() {
  if (!photoOn) return;
  photoOn = false;
  paused = false;
  document.body.classList.remove('photo');
  $('photoUi').classList.add('hidden');
  view.photoCam(null);
}
/** 写真に写った山の名前（遠い順ではなく、目立つ札の順に 4 つまで） */
const inShot = () => { const l = view.peaks().map((q) => q.name).filter((n) => n !== state?.near).slice(0, 4); return l.length ? `・写った山：${l.join('、')}` : ''; };
$('phSelf').addEventListener('click', () => setPhotoMode('self'));
$('phView').addEventListener('click', () => setPhotoMode('view'));
$('phPose').addEventListener('click', () => { const l = learned(career().medals), m = l[poseI++ % l.length]; view.pose(m.id); if (m.id === 'alpen') { sound.alpen(); if (state?.koyari?.stage === 'top') queued.push('koyari:dance'); } $('phPose').innerHTML = `${m.icon}<small>${m.name}</small>`; });
$('phIn').addEventListener('click', () => { view.cam.dist = Math.max(2.2, view.cam.dist * 0.8); });
$('phOut').addEventListener('click', () => { view.cam.dist = Math.min(80, view.cam.dist * 1.25); });
$('phClose').addEventListener('click', () => closePhoto());
$('phShot').addEventListener('click', () => {
  const s = state;
  if (!s) return;
  const where = $('photoWhere').textContent ?? '';
  const pl = s.near ? s.terrain.places.find((q) => q.name === s.near) : null;
  const stamp = pl?.kind === 'peak' ? `${pl.name} ${(peakDef(pl.name)?.alt ?? Math.round(pl.y)).toLocaleString()}m` : where;
  $('photoUi').classList.add('hidden');
  const src = view.snap({ stamp: `${stamp}  ${dateText(s.season, s.day)}`, long: longShot });
  $('photoUi').classList.remove('hidden');
  sound.shutter();
  const f = $('flash');
  f.classList.add('snap');
  requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('snap')));
  const sky = view.skyShot();
  if (sky.sea) (s.stats.shots ??= {}).sea = true;
  if (sky.brocken) (s.stats.shots ??= {}).brocken = true;
  const ph: Photo = { id: `p${Date.now()}`, src, caption: `${where}${inShot()}${sky.sea ? '・雲海' : ''}${sky.brocken ? '・ブロッケン現象' : ''}${longShot ? `・${LONG_TEXT[longShot]}の露光` : ''}`, when: whenText(s), kind: 'photo', course: s.courseId ?? undefined };
  const ok = savePhoto(ph);
  highlights.push({ ...ph, src: longShot ? src : view.snap({ maxW: 720, q: 0.72 }), kind: 'highlight' });
  queued.push('photo');
  // 図鑑：写った動物（画面のまん中・30 m より近く）と、足もとの花・木
  const cam = ok && !check && !s.sandbox ? photoCam() : null;
  const zl = cam ? zukanNotes(s, photograph(s, zukanOf(charaUi.save()), cam, ph.id, s.rng, view.visitor()), true) : [];
  const t = $('photoToast');
  t.textContent = ok ? `📔 アルバムに保存しました${zl.length ? `（図鑑：${zl.slice(0, 2).join('／')}）` : ''}` : '保存できませんでした（ブラウザの空きがない）';
  t.classList.add('on');
  setTimeout(() => t.classList.remove('on'), 1600);
});

// ---------------------------------------------------------------- ハイライトの再生

let reelTimer = 0;
function playReel(list: Photo[], title: string, sec = 2.2, onEnd?: () => void) {
  if (!list.length) { onEnd?.(); return; }
  paused = true;
  document.body.classList.add('reel');
  const r = $('reel');
  r.classList.remove('hidden');
  $('reelTitle').textContent = title;
  const imgs = [$('reelA') as HTMLImageElement, $('reelB') as HTMLImageElement];
  let i = 0;
  const show = () => {
    const ph = list[i];
    const img = imgs[i % 2], other = imgs[(i + 1) % 2];
    img.src = ph.src;
    img.classList.remove('on');
    void img.offsetWidth;
    img.classList.add('on');
    other.classList.remove('on');
    $('reelCap').innerHTML = `${ph.caption.replace(/[<>&]/g, '')}<small>${ph.when.replace(/[<>&]/g, '')}</small>`;
  };
  const close = () => {
    clearInterval(reelTimer);
    r.classList.add('hidden');
    document.body.classList.remove('reel');
    for (const im of imgs) im.classList.remove('on');
    paused = photoOn;
    onEnd?.();
  };
  show();
  clearInterval(reelTimer);
  reelTimer = window.setInterval(() => { i++; if (i >= list.length) close(); else show(); }, sec * 1000);
  $('reelSkip').onclick = close;
}

function toTitle() {
  endCheck();
  document.body.classList.remove('watch', 'watchStop');
  $('watchCard').classList.add('hidden');
  closePhoto();
  hints.hide();
  tut.stop();
  if (view.cineActive()) view.skipCine();
  state = null;
  hud.show(false);
  mySpots = []; view.setSpots([]);
  screen('title');
  updateTut();
  if (world) view.setTerrain(world);
}

let rewarded = false;
let careerHtml = '';

/** 登山家の記録に入れる（経験値・勲章・スキル・コネ・解放） */
function settleTrip(s: GameState, courseId: string | null): string {
  const p = s.player, st = s.stats;
  const missed = s.targets.filter((n) => !st.summits.includes(n));
  const outcome = p.mode === 'dead' ? 'dead' : p.mode === 'rescued' ? 'rescued' : missed.length ? 'retreat' : 'full';
  if (outcome === 'full' || outcome === 'retreat') closeBookings(s);
  const trip: TripSummary = {
    courseId, outcome, summits: st.summits, season: s.season.id, play: s.play, nights: st.nights,
    walkHours: st.walkT / 3600, ct: s.route ? s.route.dryH?.at(-1) ?? s.route.hours : null, endClock: s.clock, days: s.day + 1,
    slips: st.slips, slides: st.slides, rockHits: st.rockHits, maxKg: st.maxKg, zoneT: st.zoneT, helmetBad: st.helmetBad, zones: st.zones,
    animals: st.animals, repelled: st.repelled, guarded: st.guarded, koyari: st.koyari, disturbed: st.disturbed, greeted: st.greeted, helped: st.helped, manner: (st.yielded ?? 0) + (st.tipped ?? 0), photos: st.photos, sunrise: st.sunrise, shots: st.shots,
    charaId: p.charaId, hazard: s.hazardLevel, party: s.party.length + 1, exp: s.off.exp, plants: s.off.plants,
    turnKept: turnResult(s) === 'kept', noshow: s.app.book?.filter((b) => b.state === 'noshow').map((b) => b.hut),
  };
  const cr = career();
  const r = settleCareer(cr, trip);
  const esc = (x: string) => x.replace(/[<>&]/g, '');
  const got = [
    ...r.medals.map((id) => `${medalDef(id).icon} 勲章「${medalDef(id).name}」`),
    ...MOVES.filter((m) => m.medal && r.medals.includes(m.medal)).map((m) => `${m.icon} 動き「${m.name}」（撮影モードで使えます）`),
    ...r.skills.map((id) => `${specialDef(id).icon} スキル「${specialDef(id).name}」`),
    ...r.conns.map((id) => `${connDef(id).icon} コネ「${connDef(id).name}」`),
    ...r.newPeaks.map((n) => `⛰ 初登頂：${n}`),
    ...r.courses.map((c) => `🔓 コース「${c.name.replace(/（.*/, '')}」`),
  ];
  return `<div><span class="big">+${r.xp.toLocaleString()} XP</span>${r.levelAfter > r.levelBefore ? `<span class="lvup">Lv ${r.levelAfter}！</span>` : ''}</div>`
    + `<div>登山家レベル ${r.levelAfter}・${esc(levelTitle(r.levelAfter))}</div>`
    + (r.lines.length ? `<div class="note">${r.lines.map(esc).join('<br>')}</div>` : '')
    + (got.length ? `<div class="got">${got.map((g) => `<span>${esc(g)}</span>`).join('')}</div>` : '');
}
/** 山を下りたら（成功・救助）ごほうびを記録に入れる */
function settle(s: GameState): string {
  // 確認モードは記録・ごほうびに入れない
  if (rewarded || !lastPlan || s.sandbox) return '';
  const p = s.player;
  if (p.mode !== 'goal' && p.mode !== 'rescued' && p.mode !== 'dead') return '';
  rewarded = true;
  dropWalk();
  const sv = charaUi.save();
  const c = charaById(p.charaId);
  const cs = charaSave(sv, c);
  const course = courseById(lastPlan.course) ?? null;
  const level = course ? courseLevel(course) : s.stats.up > 1400 ? '中級' : '初級';
  careerHtml = settleTrip(s, course?.id ?? null);
  let left = p.money;
  const lines: string[] = [];
  if (p.mode === 'rescued') {
    const b = rescueBill(cs, left, s.app.search !== null);
    left = b.left;
    lines.push(b.line);
  }
  if (p.mode === 'dead') {
    cs.money = left;
    cs.trips++;
    charaUi.commit();
    careerHtml = '';
    return '<b>ごほうびなし</b>（遭難）。体力・天気・装備を見直して、もう一度。';
  }
  const r = rewardFor({ level, season: s.season.id, nights: s.stats.nights.length, summits: s.stats.summits.length, rescued: p.mode === 'rescued', hazard: s.hazardLevel });
  const res = applyReward(sv, c, course?.id ?? null, r, p.mode === 'goal', left);
  charaUi.commit();
  updateQuick();
  const unl = res.unlockedNow.map((u) => `<br>🔓 新しい主人公「${u.icon} ${u.name}」が加わった！`).join('');
  return `<b>ごほうび：${r.money.toLocaleString()} 円・能力ポイント ${r.points}</b><br>${[...lines, ...r.lines].join('<br>')}<br>所持金 ${cs.money.toLocaleString()} 円・ポイント ${cs.points}${unl}`;
}

/** 帰り道と、下山後の温泉（13-2） */
function homeward(s: GameState, first: boolean) {
  const box = $('endHome');
  box.innerHTML = '';
  box.classList.toggle('hidden', s.player.mode !== 'goal' || !first);
  if (s.player.mode !== 'goal' || !first) return;
  const foot = s.route?.stops[s.route.stops.length - 1].name ?? '', cs = charaSave(charaUi.save(), charaById(s.player.charaId));
  const h = homeFrom(foot, s.season.id, s.clock, { on: s.season, day: s.day, windy: s.env.wind > 20 || ['storm', 'blizzard'].includes(s.weather.kind) }), spa = spaAt(foot, s.terrain.region.id);
  if (h) {
    const paid = Math.min(cs.money, h.yen);
    cs.money -= paid;
    charaUi.commit();
    box.insertAdjacentHTML('beforeend', `<p>🚌 ${esc2(h.text)}${paid ? `（${paid.toLocaleString()} 円）` : ''}</p>`);
  }
  const b = document.createElement('button');
  b.textContent = `♨ ${spa.name}につかっていく（${spa.yen.toLocaleString()} 円）`;
  b.disabled = cs.money < spa.yen;
  b.addEventListener('click', () => {
    cs.money -= spa.yen;
    career().xp += SPA_XP;
    charaUi.commit();
    updateQuick();
    b.outerHTML = `<p>♨ ${esc2(spa.name)}で足をのばした。冷えた体がほどけ、歩いてきた道がゆっくりよみがえる（経験 +${SPA_XP}・残り ${cs.money.toLocaleString()} 円）</p>`;
  });
  box.appendChild(b);
}

const esc2 = (x: string) => x.replace(/[<>&]/g, '');
function showEnd(s: GameState) {
  const p = s.player;
  hints.hide();
  // 演出（出発の場面など）の途中で終わったときは、演出を閉じてから結果を出す（黒い帯と題字が結果の上に残っていた）
  if (view.cineActive()) view.skipCine();
  if (tut.active()) tut.finish(p.mode);
  else setTimeout(() => hints.screen('end'), 1500);
  careerHtml = '';
  const rw = settle(s);
  $('endReward').innerHTML = rw;
  $('endCareer').innerHTML = careerHtml;
  $('endGrow').classList.toggle('hidden', !rw || p.mode === 'dead');
  const full = !s.targets.some((n) => !s.stats.summits.includes(n));
  const title: Record<string, string> = { goal: full ? '🎉 完登・下山' : '🚩 撤退・無事に下山', rescued: '🚁 救助・生還', dead: '遭難…' };
  $('endTitle').textContent = title[p.mode] ?? '';
  $('endText').textContent = s.log[s.log.length - 1]?.text ?? '';
  const st = s.stats;
  const h = s.hours - (lastPlan?.startHour ?? 0);
  const rows: [string, string][] = [
    ['かかった時間', `${Math.floor(h)}時間${Math.round((h % 1) * 60)}分（${s.day + 1}日目）`],
    ...(s.ghost && !s.ghost.noTime && p.mode === 'goal' ? [['あの日の自分と', leadText(Math.round((ghostH(s.ghost, s.ghost.route.length) - s.hours) * 60))] as [string, string]] : []),
    ['歩いた距離', `${(st.dist / 1000).toFixed(2)} km`],
    ['登り・下り', `↑${Math.round(st.up)} m ↓${Math.round(st.down)} m`],
    ['最高到達点', `${Math.round(st.maxAlt)} m`],
    ['山頂', st.summits.length ? st.summits.join('・') : '—'],
    ['泊まり', st.nights.length ? st.nights.map((n) => `${n.where}（${STAY_LABEL[n.style]}）`).join('・') : '—'],
    ...(s.app.turn && s.app.turn.state !== 'wait' ? [['引き返す時刻', `${clockOf(s.app.turn.at)}（${s.app.turn.place}）${({ reached: '間に合った', due: 'に間に合わず、決めたとおり引き返した', pushed: 'を過ぎて進んだ', wait: '' })[s.app.turn.state]}`] as [string, string]] : []),
    ['あいさつした人', `${st.greeted} 人`],
    ...(st.yielded ? [['道をゆずった', `${st.yielded} 回`] as [string, string]] : []),
    ...(st.helped ? [['手を貸した人', `${st.helped} 人`] as [string, string]] : []),
    ['出会った動物', st.animals.length ? st.animals.join('・') : '—'],
    ['使ったお金', `${st.spent.toLocaleString()} 円`],
    ['つまずき・滑落', `${st.slips} 回・${st.slides} 回`],
    ['最低の体力', `${Math.max(0, Math.round(st.minHp))}`],
  ];
  $('endStats').innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  // 遭難の重さ（17-2）：動いた人・時間・家族
  const bad = (p.mode === 'rescued' || p.mode === 'dead') && !s.sandbox;
  $('endWeight').classList.toggle('hidden', !bad);
  if (bad) $('endWeight').innerHTML = (p.mode === 'rescued' ? `<table>${rescueWeight(s).map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>` : '') + `<p class="note">${RESCUE_FACT}</p><p class="note">${CAUSE_FACT}</p>`;
  // 振り返り（16-2）
  const rv = s.sandbox ? { good: [], bad: [] } : review(s);
  $('endReview').classList.toggle('hidden', !rv.good.length && !rv.bad.length);
  $('endReview').innerHTML = `<b>振り返り</b>${[...rv.bad.map((q) => ['△', q]), ...rv.good.map((q) => ['○', q])].map(([m, q]) => `<p><i>${m}</i>${esc2(q)}</p>`).join('')}`;
  $('endWalk').classList.toggle('hidden', p.mode !== 'goal');
  $('endCard').classList.toggle('hidden', !!s.sandbox || p.mode === 'dead' || s.trip.pts.length < 5);
  homeward(s, !!rw);
  const strip = $('endReel');
  strip.innerHTML = '';
  strip.classList.toggle('hidden', !highlights.length);
  if (highlights.length) {
    const list = highlights.slice();
    const play1 = document.createElement('button');
    play1.className = 'endReelBtn';
    play1.innerHTML = `<b>▶</b><span>ハイライト<br>${list.length} 枚</span>`;
    play1.addEventListener('click', () => playReel(list, '山行のハイライト', 2.4));
    strip.appendChild(play1);
    for (const ph of list) {
      const f = document.createElement('figure');
      f.innerHTML = `<img src="${ph.src}" alt=""><figcaption>${ph.caption.replace(/[<>&]/g, '')}</figcaption>`;
      f.querySelector('img')!.addEventListener('click', () => showPhoto(ph, list));
      strip.appendChild(f);
    }
  }
  screen('end');
}
$('endRetry').addEventListener('click', () => lastPlan && start(lastPlan));
/** 山行記録を 1 枚にまとめる（13-10） */
async function showTripCard(s: GameState) {
  const box = $('tripCard'), msg = box.querySelector('.tcMsg')!, img = box.querySelector('.tcImg')!;
  prepareDownload();
  img.innerHTML = '';
  msg.textContent = 'まとめています…';
  box.classList.remove('hidden');
  // 道中のハイライトから、始め・なか・終わりの 3 枚
  const all = highlights, pick = all.length <= 3 ? all : [all[0], all[Math.floor(all.length / 2)], all[all.length - 1]];
  const c = await drawTripCard(s, pick);
  img.appendChild(c);
  msg.textContent = '';
  // 名前は英数字だけ（日本語の名前を落とすブラウザがある）
  const name = `alps-${new Date(tripDay0(s) + 9 * 36e5).toISOString().slice(0, 10).replace(/-/g, '')}`;
  const told = (r: string, what: string) => { msg.textContent = r === 'saved' ? `${what}を保存しました` : r === 'declined' ? '保存をやめました' : 'この画面では保存できませんでした'; };
  const on = (q: string, f: () => void) => { (box.querySelector(q) as HTMLButtonElement).onclick = f; };
  on('.tcSave', () => c.toBlob((b) => { if (b) void downloadFile(`${name}.png`, b).then((r) => told(r, '画像')); }));
  on('.tcAlbum', () => {
    const ok = savePhoto({ id: `t${Date.now()}`, src: c.toDataURL('image/jpeg', 0.82), caption: `山行記録：${tripName(s)}`, when: whenText(s), kind: 'photo', course: s.courseId ?? undefined });
    msg.textContent = ok ? '登山手帳のアルバムに入れました' : 'アルバムに保存できませんでした';
  });
  // claude.ai の中では .gpx を保存できないので、.txt を付ける
  on('.tcGpx', () => void downloadFile(`${name}.gpx${inClaude() ? '.txt' : ''}`, tripGpx(s)).then((r) => { told(r, 'GPX'); if (r === 'saved' && inClaude()) msg.textContent += '（ほかのアプリで開くときは、名前の最後の .txt を消してください）'; }));
  on('.tcClose', () => box.classList.add('hidden'));
}
/** 予習のまとめ（10-5）：画像で保存するか、印刷する */
function showPlanSheet(c: HTMLCanvasElement) {
  const box = $('planSheet'), msg = box.querySelector('.tcMsg')!, on = (q: string, f: () => void) => { (box.querySelector(q) as HTMLButtonElement).onclick = f; };
  prepareDownload();
  box.querySelector('.tcImg')!.replaceChildren(c);
  msg.textContent = '';
  box.classList.remove('hidden');
  box.scrollTop = 0;
  on('.psSave', () => c.toBlob((b) => { if (b) void downloadFile('alps-plan.png', b).then((r) => { msg.textContent = r === 'saved' ? '画像を保存しました' : r === 'declined' ? '保存をやめました' : 'この画面では保存できませんでした'; }); }));
  // claude.ai の中では印刷の窓が開かないので、画像を保存して印刷してもらう
  box.querySelector('.psPrint')!.classList.toggle('hidden', inClaude());
  on('.psPrint', () => {
    document.body.classList.add('printSheet');
    window.addEventListener('afterprint', () => document.body.classList.remove('printSheet'), { once: true });
    window.print();
  });
  on('.psClose', () => box.classList.add('hidden'));
}
$('endCard').addEventListener('click', () => { if (state) void showTripCard(state); });
$('endGrow').addEventListener('click', () => { state = null; hud.show(false); screen('chara'); });
$('endPlan').addEventListener('click', () => { state = null; hud.show(false); planUi.showPlan(); });
$('endWalk').addEventListener('click', () => { queued.push('continue'); screen(null); });

// ---------------------------------------------------------------- 入力

function readInput(): Input {
  const { f, r, hurry } = controls.move();
  const [fx, fz] = view.forward();
  // 画面の右 = 前を時計回りに 90°（x 東・z 南）
  const rx = -fz, rz = fx;
  // チュートリアルの救助の練習中は、どこから押しても（ボタン・キー）「救助を呼ぶ」をヘリの来ない練習（rescueDrill）にする
  const actions = queued.splice(0).map((a): Action => (a === 'rescue' && tut.practiceRescue() ? 'rescueDrill' : a));
  return { mx: fx * f + rx * r, mz: fz * f + rz * r, hurry, actions };
}

addEventListener('resize', () => view.resize());
addEventListener('orientationchange', () => setTimeout(() => view.resize(), 300));

// ---------------------------------------------------------------- タイトルの景色

let title: TitleScene | null = null;
function titleScene(t: Terrain): TitleScene {
  if (t.region.id !== 'alps') {
    // 練習の山：主な山頂を、空から（谷に雲海は出さない）
    const pk = t.places.find((p) => p.kind === 'peak' && peakDef(p.name)) ?? t.places[0];
    view.cam.mode = 'follow';
    view.cam.yaw = 0.5;
    view.cam.pitch = 0.25;
    view.cam.dist = 90;
    return { x: pk.x, z: pk.z, hour: 7, doy: dayOfYear(8, 5), weather: 'clear', sea: false };
  }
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
const tuner = createTuner();
/** 自動テストの遅い描画では、画質を勝手に変えない */
let autoTune = !navigator.webdriver;
const gl = watchContext(canvas, { back: () => { view.contextBack(); last = performance.now(); tuner.hold(); }, lost: () => saveWalk(), arm: () => {
  if (!state || !savable || !armWalk()) return false;
  savable = false; // 読み直すときの pagehide で、続ける印を書きつぶさない
  return true;
} });
window.addEventListener('pagehide', () => saveWalk());
document.addEventListener('visibilitychange', () => { if (document.hidden) saveWalk(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = performance.now(); fpsT = 0; fpsN = 0; tuner.hold(3); } });
function frame(now: number) {
  // 裏にあるあいだ・描画が落ちているあいだは、描画も山の時間も止める
  if (document.hidden || gl.lost || skipFrame(comfort.saver, now - last)) { if (document.hidden || gl.lost) last = now; requestAnimationFrame(frame); return; }
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fpsT += dt; fpsN++;
  if (fpsT > 1) {
    fps = fpsN / fpsT; fpsT = 0; fpsN = 0;
    const q = autoTune && state && !paused ? tuner.tick(fps, view.quality, comfort.saver) : null;
    const up = q && (q === 'high' || view.quality === 'low');
    if (q && up) { view.setQuality(q); notice(`動きが軽くなったので、画質を「${q === 'high' ? 'きれい' : 'ふつう'}」に戻しました`); }
    else if (q) { view.setQuality(q); notice(`動きが重いので、画質を「${q === 'low' ? '軽い' : 'ふつう'}」に下げました（メニューで戻せます）`); }
  }
  const s = state;
  if (s) {
    // 演出・撮影のあいだは山の時間を止める（押したボタンは止まっているあいだも取っておく）
    if (check?.drone) droneStep(dt);
    else if (!paused && !(state && bird.open(state)) && !view.cineActive()) {
      const input = readInput();
      // 板やお知らせを開いているときは歩かない
      if (hud.modalOpen()) { input.mx = 0; input.mz = 0; }
      // てびきを読んでいるあいだは、山の時間を止める
      if (!tut.holds() && hud.sheet() !== 'guide') step(s, input, dt);
      if ((saveIn -= dt) <= 0) saveWalk();
      if (!isEnded(s) && !tut.active() && !check && !s.watch) hints.update(s, dt);
      if (!isEnded(s) && !tut.active() && !check && !s.sandbox) { zukanStep(s, dt); starStep(s, dt); duskStep(s); viewStep(s, dt); bird.step(s, dt, view.cam.yaw, !!urgentReason(s) || !!s.rescue || !!s.koyari || photoOn || document.body.classList.contains('helping') || hud.sheetOpen()); }
    }
    for (const e of s.events) {
      sound.event(e, s);
      if (tut.active()) tut.event(e); else hints.event(e);
      hud.event(e, s);
      view.event(e, s);
      director(e, s);
      if (e.type === 'app') navigator.vibrate?.(e.what === 'off' ? [200, 100, 200] : 120);
      if (e.type === 'end') {
        if (e.mode === 'goal' && fxMode !== 'off') {
          const g = s.route?.stops[s.route.stops.length - 1]?.name ?? '';
          const full = !s.targets.some((n) => !s.stats.summits.includes(n));
          endTimer = 0;
          play('goal', s, `${g.replace(/（.*/, '')}に下山`, full ? '完登。おつかれさまでした' : '撤退。無事に下りるのがいちばん', {
            dur: 6, shot: `${g}に下山`, onEnd: () => { endTimer = 0.6; },
          });
        } else endTimer = 2;
      }
    }
    s.events.length = 0;
    pumpCine(s, dt);
    if (!isEnded(s)) tut.update(s, paused ? 0 : dt);
    { const c = photoCam(); if (c) sound.listen({ x: s.player.x * 0.7 + c.x * 0.3, y: s.player.y + 1.6, z: s.player.z * 0.7 + c.z * 0.3, dx: c.dx, dy: c.dy, dz: c.dz }); }
    if (!paused && !isEnded(s) && !tut.holds()) cues.step(s, dt, view.cam.yaw, comfort.cues);
    sound.recorded(view.quality !== 'low' && !comfort.saver);
    sound.update(s, dt, paused || view.cineActive() || tut.holds());
    hud.update(s, dt);
    koyariCard(s);
    watchCard.update(s, paused || view.cineActive() ? 0 : dt);
    stepSpots(s);
    if (endTimer > 0) {
      endTimer -= dt;
      if (endTimer <= 0 && isEnded(s)) showEnd(s);
    }
    view.render(s, dt);
    // 演出の途中で撮るハイライト（描いた直後に撮る）
    while (pendingShots.length) {
      const sh = pendingShots.shift()!;
      takeHighlight(s, sh.caption);
    }
  } else if (world && title) {
    sound.update(null, dt, true);
    view.render(null, dt, title);
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- 読み込み

/** 山域の地形を読み込んで、世界を入れ替える（同時に頼まれたら順番に。最後に頼まれたものが残る） */
let regionJob: Promise<void> = Promise.resolve();
function useRegion(id: RegionId, onProgress?: (msg: string) => void): Promise<void> {
  const job = regionJob.catch(() => { /* 前の失敗は引きずらない */ }).then(async () => {
    if (world?.region.id === id) return;
    const d = await fetchData(`${base}data/${id}/`, onProgress);
    onProgress?.('地形を組み立て中…');
    await new Promise((r) => setTimeout(r, 30));
    const t0 = performance.now();
    const w = buildTerrain(d.core, 'summer');
    console.info(`terrain ${id} ${(performance.now() - t0).toFixed(0)} ms`);
    world = w;
    spots = [];
    view.setWorld(w, d);
    planUi.setTerrain(w);
    title = titleScene(w);
  });
  regionJob = job;
  return job;
}
/** 読み込みの画面を出して山域を入れ替え、できたら then へ。失敗したらタイトルへ戻す */
async function withRegion(id: RegionId, then: () => void) {
  const bar = $('loadBar') as HTMLElement;
  let n = 0;
  bar.style.width = '0%';
  $('loadMsg').textContent = `${regionById(id).name}の地形を読み込み中…`;
  screen('loading');
  try {
    await useRegion(id, (msg) => { $('loadMsg').textContent = msg; bar.style.width = `${Math.min(90, (++n / 6) * 90)}%`; });
    then();
  } catch (e) {
    console.error(e);
    toTitle();
    alert(`${regionById(id).name}の地形を読み込めませんでした。通信を確かめて、もう一度お試しください。`);
  }
}

async function boot() {
  const bar = $('loadBar') as HTMLElement;
  void initAlbum();
  void initTracks();
  let n = 0;
  // はじめは北アルプスだけ。練習の山は選んだときに読む
  await useRegion('alps', (msg) => {
    $('loadMsg').textContent = msg;
    bar.style.width = `${Math.min(90, (++n / 6) * 90)}%`;
  });
  bar.style.width = '100%';
  screen('title');
  updateTut();
  // 自分のモデルは、タイトルを見ているあいだに読み込んでおく（すれ違う人は山の中で 1 人ずつ）
  view.preload([charaUi.current().id]);
  requestAnimationFrame(frame);
  // 描画が落ちて読み直したときは、聞かずに続ける
  const w = takeAuto();
  if (w) resumeWalk(w);
}

boot().catch((e) => {
  console.error(e);
  $('loadMsg').textContent = `読み込みに失敗しました：${e instanceof Error ? e.message : e}`;
});

// ---------------------------------------------------------------- 確認用（開発者ツール・自動テストから触れる）

(window as unknown as { __alps: unknown }).__alps = {
  bird,
  get state() { return state; },
  get world() { return world; },
  view,
  hud,
  get fps() { return fps; },
  tut: () => ({ step: tut.step(), shown: !$('coach').classList.contains('hidden') }),
  start: (p?: Partial<Plan>) => start({ ...defaultPlan(), ...p }),
  plan: () => planUi.showPlan(),
  act: (a: Action) => queued.push(a),
  stick: (f: number, r: number) => controls.setStick(f, r),
  hold: (code: string, on = true) => (on ? controls.held.add(code) : controls.held.delete(code)),
  /** 山域を入れ替える */
  region: (id: RegionId) => useRegion(id),
  setTitle: (o: Partial<TitleScene>) => { if (title) Object.assign(title, o); },
  seasons: SEASONS,
  dropRocks: (n = 5, r = 0.3) => {
    if (!state) return 0;
    let k = 0;
    for (const src of pickSources(state, n)) if (spawnRock(state, src.x, src.z, r, 3)) k++;
    return k;
  },
  spawnNpc: (o = {}) => state && spawnNpc(state, { ahead: 25, toward: true, ...o }),
  quake: (I?: number) => state && startQuake(state, I),
  /** 確認モード：名前（「槍の穂先/山頂の岩場と祠」や「山頂/奥穂高岳」）で場所を選ぶ。名前なしなら一覧を開く */
  check: (name?: string, season: SeasonId = 'summer', hour = 9, on?: [number, number], sky?: Sky) => {
    ckSel.sky = sky;
    if (!name) { openCheck(); return true; }
    if (!world) return false;
    if (!spots.length) spots = checkSpots(world);
    const sp = spots.find((q) => `${q.group}/${q.name}` === name || q.name === name);
    if (sp) startCheck(sp, on ? seasonOfDate(on[0], on[1], world.region.id) : season, hour, on ? { month: on[0], day: on[1] } : sp.on);
    return !!sp;
  },
  spots: () => (world ? (spots.length ? spots : (spots = checkSpots(world))).map((q) => `${q.group}/${q.name}`) : []),
  spawnAnimal: (kind: 'raicho' | 'kamoshika' | 'bear' | 'saru' | 'inoshishi' | 'shika') => state && spawnAnimal(state, kind),
  book: (t?: string) => book.showBook(t),
  play: (k: Parameters<typeof view.cinema>[0]) => state && play(k, state, 'テスト', '演出の確認', { shot: 'テスト' }),
  reel: () => playReel(highlights, 'ハイライト'),
  highlights,
  photo: () => openPhoto(),
  shop: () => book.showShop(() => screen('title')),
  career,
  locker,
};
