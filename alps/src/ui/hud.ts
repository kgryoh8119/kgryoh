// 歩いているときの表示：時刻・天気・標高、体の状態の棒、小さな地図、次の目的地、仲間、できごと、滑落の操作、
// 下から出る板（持ち物と体・山小屋の設備・地図・記録・メニュー）
import { dinnerAt } from '../sim/hutday.ts';
import { height, lang, LANG_LABEL, setLang, setUnits, tr } from '../i18n/index.ts';
import { UNIT_LABEL, units } from '../i18n/units.ts';
import { koyariSection } from './koyari.ts';
import { wbgtLabel } from '../sim/heat.ts';
import { HOT, legNotes } from '../sim/legs.ts';
import { DOW, dayOf, tentFull } from '../sim/crowd.ts';
import { clamp } from '../sim/noise.ts';
import { clockText } from '../sim/log.ts';
import { dateText } from '../sim/season.ts';
import { WEATHER } from '../sim/weather.ts';
import { PACE } from '../sim/body.ts';
import { ENERGY_MAX, bodyNotes, thirstPct } from '../sim/physio.ts';
import { has, STAY_LABEL } from '../sim/gear.ts';
import { bathOpen, clinicOpen, type HutInfo, type Facility } from '../sim/huts.ts';
import { OPEN_NOTE, closedText } from '../sim/hutopen.ts';
import { carriedKg, hutAt, monthDay, TIME_SCALES, type Action } from '../sim/game.ts';
import { hm } from '../sim/route.ts';
import { reliefImage } from '../sim/mapimage.ts';
import { PLAY_MODES, type GameState, type GameEvent, type PlayMode, type SleepReport } from '../sim/state.ts';
import { altOf, trailDistAt, type Terrain, type Place } from '../sim/terrain.ts';
import type { Quality } from '../render/view.ts';
import { helpTarget, troubleDef } from '../sim/folk.ts';
import { ghostLead, ghostPose, leadText } from '../sim/ghost.ts';
import { tellings } from '../sim/lost.ts';
import { bearNear, CUES, MOVES } from '../sim/bear.ts';
import { threatNear, weaponsReady, ANIMAL_NAME } from '../sim/party.ts';
import type { SoundMode } from './sound.ts';
import { guideHtml } from './guide.ts';
import { ROOMS, roomFor } from '../sim/interior.ts';
import { souvenirsAt } from '../sim/souvenir.ts';
import { souvenirCanvas } from '../render/souvenirart.ts';
import { drawCompass, drawNoFix, renderPaperMap } from './papermap.ts';
import { bearingOf } from '../sim/mapread.ts';
import { createRing } from './ring.ts';
import { tentOf } from '../sim/camp.ts';
import { GUST, gustOn } from '../sim/wind.ts';
import { drawCliffs, drawZones } from './cliffdraw.ts';
import { CAM_LABEL, CLIFF_LABEL, HAND_LABEL, comfort, TEXT_LABEL, WIDTH_LABEL, type Comfort } from './comfort.ts';
import { clockOf, escapes, nextBooking, quickestDown } from '../sim/safety.ts';
import { TOILET_NOTE } from '../sim/toilet.ts';
import { appMap, courseH, dueText, lagOf, lagText, miniMode, OFF_CLEAR, phoneOn, toSunset } from '../sim/app.ts';
import { createOffCard, skillRows } from './offcard.ts';

const touchUi = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const yen = (n: number) => `${n.toLocaleString()} 円`;

export interface HudOpts {
  act(a: Action): void;
  look(): void;
  /** 小屋の窓から外を見る */
  lookOut(): void;
  quality(q: Quality): void;
  /** 見やすさの設定を変える */
  comfort(p: Partial<Comfort>): void;
  labels(on: boolean): void;
  /** 山の名前を出しているか（保存した設定） */
  labelsOn(): boolean;
  starLines(): boolean;
  setStarLines(on: boolean): void;
  quit(): void;
  getQuality(): Quality;
  /** 写真を撮る（撮影モード） */
  photo(): void;
  /** 演出（映画のようなカメラ・ハイライト）の長さ */
  fx(): FxMode;
  setFx(m: FxMode): void;
  /** 音の大きさ */
  sound(): SoundMode;
  setSound(m: SoundMode): void;
  /** はじめての人へのヒント（出すにすると最初から出し直す） */
  hints(): boolean;
  setHints(on: boolean): void;
}

export type FxMode = 'on' | 'short' | 'off';

export interface Hud {
  show(on: boolean): void;
  reset(s: GameState): void;
  update(s: GameState, dt: number): void;
  event(e: GameEvent, s: GameState): void;
  openSheet(kind: SheetKind): void;
  /** 小屋の中：いま立っている所のことをする（戸口なら出る・窓なら外を見る・ほかは板を開く） */
  spotAct(): void;
  closeSheet(): void;
  sheetOpen(): boolean;
  /** 開いている板の種類 */
  sheet(): SheetKind | null;
  modalOpen(): boolean;
  /** 山の名前の表示を切り替えたあと（キーなどで）ボタンの見た目を合わせる */
  labelsChanged(): void;
}

export type SheetKind = 'gear' | 'hut' | 'map' | 'log' | 'menu' | 'guide' | 'app';

const FAC_LABEL: Record<Facility, [string, string]> = {
  lodge: ['🛏', '宿泊（1 泊 2 食）'], tent: ['⛺', 'テント場'], water: ['💧', '水'], shop: ['🛒', '売店'], meal: ['🍛', '食堂・軽食'],
  charge: ['🔌', '充電'], bath: ['♨', 'お風呂'], clinic: ['🏥', '診療所'], winterRoom: ['❄', '冬期小屋'], signal: ['📶', '携帯の電波'], cafe: ['☕', 'カフェ'],
};

export function createHud(o: HudOpts): Hud {
  const hud = $('hud');
  const mini = $('mini') as HTMLCanvasElement;
  const mctx = mini.getContext('2d')!;
  const sheet = $('sheet'), sheetBack = $('sheetBack'), sheetBody = $('sheetBody'), sheetTitle = $('sheetTitle');
  let sheetKind: SheetKind | null = null;
  let state: GameState | null = null;
  let relief: HTMLCanvasElement | null = null;
  let reliefT: Terrain | null = null;
  let miniT = 0, sheetT = 0, bannerT = 0, vignT = 0;
  let mapZoom = 1;
  /** 地図の板で開いている方 */
  let mapTab: 'app' | 'paper' = 'app';
  const modal = $('modal'), modalCard = $('modalCard');

  // ---- ボタン
  for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('#acts button[data-a], #ringWheel button[data-a]'))) {
    b.addEventListener('click', () => { o.act(b.dataset.a as Action); refreshSoon(); });
  }
  for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('#acts button[data-sheet], #ringWheel button[data-sheet]'))) {
    b.addEventListener('click', () => (b.id === 'aHut' && state?.inside ? spotAct() : openSheet(b.dataset.sheet as SheetKind)));
  }
  // 行動の輪と、大きなボタンのまわりに出す「いま要る物」の枠（輪の中のボタンの写し。押すと元のボタンを押す）
  const ring = createRing();
  $('bearCardX').addEventListener('click', () => { o.act('bear:close'); $('bearCard').classList.add('hidden'); });
  const offCard = createOffCard(() => o.act('offgo'));
  $('gustBtn').addEventListener('click', () => o.act('brace'));
  const quick = [0, 1, 2].map((i) => $(`qk${i}`) as HTMLButtonElement);
  for (const q of quick) q.addEventListener('click', () => { const src = q.dataset.for && $(q.dataset.for); if (src) (src as HTMLButtonElement).click(); });
  let quickT = 0, summitT = -1e9, clockT = 0;
  const QUICK_CLS = ['on', 'glow', 'need', 'hintAt'];
  /** いま要る物を選ぶ（多くて 3 つ。小屋は別に出る） */
  function quickPick(s: GameState): string[] {
    const p = s.player;
    const want: string[] = [];
    const add = (id: string) => { const b = $(id); if (!b.classList.contains('hidden') && !want.includes(id)) want.push(id); };
    // チュートリアル・ヒントが指している物
    for (const b of Array.from(document.querySelectorAll<HTMLElement>('#ringWheel button.hintAt'))) add(b.id);
    if (!$('aHelmet').classList.contains('hidden') && !!s.zone && !p.helmetOn) add('aHelmet');
    if (p.mode === 'rest') add('aRest');
    if ($('aLook').classList.contains('on')) add('aLook');
    if (thirstPct(p) > 1.4 && s.gear.n.water > 0) add('aDrink');
    if (p.energy < ENERGY_MAX * 0.42 && s.gear.n.snack + s.gear.n.meal > 0) add('aEat');
    if (p.mode === 'walk' && (p.fatigue > 72 || p.breath > 88)) add('aRest');
    if (clockT - summitT < 150) add('aPhoto');
    return want;
  }
  function layoutQuick(s: GameState) {
    const hut = $('aHut');
    const slots: HTMLElement[] = [];
    if (!hut.classList.contains('hidden')) slots.push(hut);
    const ids = quickPick(s).slice(0, 3 - slots.length);
    quick.forEach((q, i) => {
      const id = ids[i];
      q.classList.toggle('hidden', !id);
      if (!id) { delete q.dataset.for; return; }
      const src = $(id) as HTMLButtonElement;
      q.dataset.for = id;
      if (q.innerHTML !== src.innerHTML) q.innerHTML = src.innerHTML;
      for (const c of QUICK_CLS) q.classList.toggle(c, src.classList.contains(c));
      q.disabled = src.disabled;
      q.title = src.dataset.name || src.title || '';
      slots.push(q);
    });
    for (const el of [hut, ...quick]) for (const k of [0, 1, 2]) el.classList.toggle(`s${k}`, slots[k] === el);
    // 輪の中にチュートリアル・ヒントの指す物があって、前に出しきれないときは「行動」を光らせる
    const hidden = Array.from(document.querySelectorAll<HTMLElement>('#ringWheel button.hintAt')).some((b) => !quick.some((q) => q.dataset.for === b.id && !q.classList.contains('hidden')));
    $('aRing').classList.toggle('hintAt', hidden && !ring.isOpen());
  }
  $('aLook').addEventListener('click', () => { o.look(); });
  const syncCam = () => { const near = comfort.cam === 'near', b = $('aCam'); b.classList.toggle('on', near); b.dataset.name = near ? 'カメラをうしろへ戻す' : 'カメラを近く・低く'; };
  $('aCam').addEventListener('click', () => { o.comfort({ cam: comfort.cam === 'near' ? 'back' : 'near' }); syncCam(); });
  syncCam();
  $('aPhoto').addEventListener('click', () => o.photo());
  let repelKey = '';
  let helpKey = '';
  let tickerKey = '';
  $('btnMenu').addEventListener('click', () => openSheet('menu'));
  // 山の名前：画面の上のボタンで、いつでも出す・隠す（設定は保存される）
  const btnLabels = $('btnLabels');
  function syncLabels() {
    const on = o.labelsOn();
    btnLabels.classList.toggle('on', on);
    btnLabels.setAttribute('aria-pressed', String(on));
    btnLabels.title = on ? '山の名前を隠す（N キー）' : '山の名前を出す（N キー）';
  }
  btnLabels.addEventListener('click', () => { o.labels(!o.labelsOn()); syncLabels(); if (sheetKind === 'menu' && state) renderSheet(state); });
  syncLabels();
  $('btnScale').addEventListener('click', () => {
    if (!state) return;
    // できごとで ×1 に留めているときは、押すと元の早さに戻す
    if (state.held && !state.slowReason && state.timeScale > 1) { o.act('scale:skip'); return; }
    const i = TIME_SCALES.indexOf(state.timeScale as (typeof TIME_SCALES)[number]);
    o.act(`scale:${TIME_SCALES[(i + 1) % TIME_SCALES.length]}`);
  });
  mini.addEventListener('click', () => openSheet('map'));
  $('ticker').addEventListener('click', () => openSheet('log'));
  $('sheetClose').addEventListener('click', () => closeSheet());
  sheetBack.addEventListener('click', () => closeSheet());
  $('qteBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); o.act('arrest'); });

  function refreshSoon() { setTimeout(() => { if (sheetKind && state) renderSheet(state); }, 120); }

  // ---- 体の棒
  const bars = new Map<string, HTMLElement>();
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('#vitals .vb'))) bars.set(el.dataset.k!, el);
  function setBar(k: string, v: number, warn: number, bad: number, title: string) {
    const el = bars.get(k)!;
    (el.querySelector('span') as HTMLElement).style.width = `${clamp(v, 0, 100)}%`;
    el.classList.toggle('warn', v <= warn && v > bad);
    el.classList.toggle('bad', v <= bad);
    el.title = title;
  }

  // ---- 地図
  function ensureRelief(t: Terrain) {
    if (reliefT === t && relief) return relief;
    const img = reliefImage(t, 2);
    const c = document.createElement('canvas');
    c.width = img.w; c.height = img.h;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0);
    relief = c;
    reliefT = t;
    return c;
  }

  function canSeeMap(s: GameState) { return has(s.gear, 'map') || appMap(s); }
  function gps(s: GameState) { return phoneOn(s); }

  function drawMap(ctx: CanvasRenderingContext2D, s: GameState, W: number, H: number, cx: number, cz: number, mPerPx: number, opts: { trails: boolean; labels: boolean; round: boolean; blind?: boolean }) {
    const t = s.terrain;
    const rel = ensureRelief(t);
    const px = (x: number) => W / 2 + (x - cx) / mPerPx, pz = (z: number) => H / 2 + (z - cz) / mPerPx;
    ctx.save();
    ctx.fillStyle = '#26303c';
    ctx.fillRect(0, 0, W, H);
    if (opts.round) { ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2, 0, Math.PI * 2); ctx.clip(); }
    // 陰影図（2 格子 = 30 m で 1 画素）
    const rs = t.cell * 2;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(rel, px(0), pz(0), (rel.width * rs) / mPerPx, (rel.height * rs) / mPerPx);
    // 崖（進めない所）：くしの形。小さい地図は 1 px が細かいので、その分だけ大きく描く
    const vw = { x0: cx - (W / 2) * mPerPx, x1: cx + (W / 2) * mPerPx, z0: cz - (H / 2) * mPerPx, z1: cz + (H / 2) * mPerPx, X: px, Z: pz, mpp: mPerPx, u: opts.round ? Math.max(1, W / (mini.clientWidth || W)) : 1 };
    if (opts.trails && comfort.cliff !== 'off') drawCliffs(ctx, t, vw);
    if (opts.trails) {
      ctx.lineCap = 'round';
      for (const tr of t.trails) {
        ctx.strokeStyle = tr.kind === 'path' ? 'rgba(200,40,30,0.85)' : 'rgba(255,255,255,0.8)';
        ctx.lineWidth = tr.kind === 'path' ? Math.max(1, 3 / Math.sqrt(mPerPx)) : 1.5;
        ctx.setLineDash(tr.kind === 'path' ? [4, 3] : []);
        ctx.beginPath();
        let first = true;
        for (let i = 0; i < tr.pts.length; i += mPerPx > 12 ? 3 : 1) {
          const p = tr.pts[i];
          const X = px(p.x), Y = pz(p.z);
          if (first) { ctx.moveTo(X, Y); first = false; } else ctx.lineTo(X, Y);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    // 途中で下りられる道（薄い破線）と、いまの所からいちばん早く下りる道
    if (opts.trails && opts.labels && s.route) {
      const line = (path: { x: number; z: number }[]) => { ctx.beginPath(); path.forEach((p, i) => (i ? ctx.lineTo(px(p.x), pz(p.z)) : ctx.moveTo(px(p.x), pz(p.z)))); ctx.stroke(); };
      ctx.setLineDash([7, 6]); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(120,220,255,.38)';
      for (const e of escapes(t, s.route).exits) line(e.path);
      const q = quickestDown(t, s.player.x, s.player.z);
      if (q) { ctx.strokeStyle = 'rgba(120,230,255,.85)'; line(q.path); }
      ctx.setLineDash([]);
    }
    // ルート
    if (s.route) {
      ctx.strokeStyle = 'rgba(255,190,40,0.95)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      s.route.pts.forEach((p, i) => (i ? ctx.lineTo(px(p.x), pz(p.z)) : ctx.moveTo(px(p.x), pz(p.z))));
      ctx.stroke();
    }
    // ヘルメット必携の難所：道をしま模様にする
    if (opts.trails) drawZones(ctx, t, { ...vw, u: Math.min(vw.u, 1.25) });
    // 鎖・ハシゴの所：色だけでなく、はしごの形の横線で示す（詳しい地図だけ）
    if (opts.trails && opts.labels && mPerPx < 14) {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (const tr of t.trails) {
        let last = -99;
        for (let i = 1; i < tr.pts.length; i++) {
          const a = tr.pts[i - 1], p = tr.pts[i], X = px(p.x), Y = pz(p.z);
          if (!p.chain || X < 0 || Y < 0 || X > W || Y > H || Math.abs(i - last) * Math.hypot(p.x - a.x, p.z - a.z) < mPerPx * 5) continue;
          const L = Math.hypot(p.x - a.x, p.z - a.z) || 1, nx = (-(p.z - a.z) / L) * 5, nz = ((p.x - a.x) / L) * 5;
          ctx.moveTo(X - nx, Y - nz); ctx.lineTo(X + nx, Y + nz); last = i;
        }
      }
      ctx.stroke();
    }
    // 崩落
    for (const c of s.collapses) {
      ctx.fillStyle = '#ff3b30';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('✕', px(c.x) - 5, pz(c.z) + 5);
    }
    // 地点
    if (opts.labels) {
      ctx.font = `${W > 300 ? 12 : 10}px sans-serif`;
      for (const p of t.places) {
        if (!['hut', 'peak', 'trailhead', 'tentsite', 'col'].includes(p.kind)) continue;
        const X = px(p.x), Y = pz(p.z);
        if (X < -20 || Y < -20 || X > W + 20 || Y > H + 20) continue;
        ctx.fillStyle = p.kind === 'hut' ? '#ffd36b' : p.kind === 'peak' ? '#fff' : p.kind === 'tentsite' ? '#9fd4ff' : '#cde';
        if (p.kind === 'peak') { ctx.beginPath(); ctx.moveTo(X, Y - 5); ctx.lineTo(X - 4, Y + 3); ctx.lineTo(X + 4, Y + 3); ctx.fill(); }
        else ctx.fillRect(X - 3, Y - 3, 6, 6);
        if (mPerPx < 14 || p.kind === 'peak' || p.kind === 'hut') {
          ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 3;
          const nm = tr(p.name);
          ctx.strokeText(nm, X + 6, Y + 4);
          ctx.fillText(nm, X + 6, Y + 4);
        }
      }
    }
    // 人
    if (opts.blind) { ctx.restore(); return; } // 現在地が分からないときは、自分・仲間・まわりの人の印を出さない
    for (const n of s.npcs) { ctx.fillStyle = '#cfd8e3'; ctx.beginPath(); ctx.arc(px(n.x), pz(n.z), 2.2, 0, 7); ctx.fill(); }
    if (s.ghost) { const w = ghostPose(s.ghost, s.hours); ctx.fillStyle = 'rgba(159,232,255,.75)'; ctx.beginPath(); ctx.arc(px(w.x), pz(w.z), 4, 0, 7); ctx.fill(); }
    for (const m of s.party) { ctx.fillStyle = `#${m.color.toString(16).padStart(6, '0')}`; ctx.beginPath(); ctx.arc(px(m.x), pz(m.z), 3, 0, 7); ctx.fill(); }
    if (gps(s) || opts.round) {
      const p = s.player;
      const X = px(p.x), Y = pz(p.z);
      ctx.save();
      ctx.translate(X, Y);
      ctx.rotate(-p.heading + Math.PI);
      ctx.fillStyle = '#ff3b30'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function spotAct() {
    const i = state?.inside;
    if (!i) return;
    if (i.near === 'door') o.act('leave');
    else if (i.near === 'window') o.lookOut();
    else openSheet('hut');
  }
  // ---- 下から出る板
  function openSheet(kind: SheetKind) {
    if (!state) return;
    sheetKind = kind;
    sheet.classList.remove('hidden');
    sheetBack.classList.remove('hidden');
    sheetBody.scrollTop = 0;
    renderSheet(state);
  }
  function closeSheet() {
    sheetKind = null;
    sheet.classList.add('hidden');
    sheetBack.classList.add('hidden');
  }

  let layoutT = 0;
  const portrait = matchMedia('(orientation: portrait) and (max-width: 600px)');
  function btn(label: string, sub: string, a: Action | (() => void), on = false, disabled = false) {
    const b = document.createElement('button');
    b.className = `act${on ? ' on' : ''}`;
    if (typeof a === 'string') b.dataset.act = a;
    b.innerHTML = `<b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}`;
    b.disabled = disabled;
    b.addEventListener('click', () => { if (typeof a === 'function') a(); else o.act(a); refreshSoon(); });
    return b;
  }
  function sec(title: string, ...kids: (HTMLElement | string)[]) {
    const d = document.createElement('div');
    d.className = 'sec';
    if (title) d.innerHTML = `<h3>${esc(title)}</h3>`;
    for (const k of kids) { if (typeof k === 'string') d.insertAdjacentHTML('beforeend', k); else d.appendChild(k); }
    return d;
  }
  function grid(cls: string, ...kids: HTMLElement[]) { const g = document.createElement('div'); g.className = cls; g.append(...kids); return g; }
  const kv = (rows: [string, string][]) => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;

  function renderSheet(s: GameState) {
    const pick = <T extends string>(list: [T, string][], cur: T, on: (v: T) => void) => {
      const d = document.createElement('div'); d.className = 'seg';
      for (const [k, l] of list) {
        const b = document.createElement('button');
        b.textContent = l; if (k === cur) b.classList.add('on');
        b.addEventListener('click', () => { on(k); renderSheet(s); });
        d.appendChild(b);
      }
      return d;
    };
    const keep = sheetBody.scrollTop;
    sheetBody.innerHTML = '';
    const p = s.player, g = s.gear;
    if (sheetKind === 'gear') {
      sheetTitle.textContent = '持ち物と体';
      const tp = thirstPct(p);
      sheetBody.append(sec('体の状態', kv([
        ['体力', `${Math.round(p.hp)} / 100${p.bleeding > 0 ? '（出血）' : ''}${p.fracture === 1 ? `（${p.broken === 'arm' ? '腕' : '足'}の骨折）` : p.fracture === 2 ? '（固定済み）' : ''}`],
        ['息切れ', `${Math.round(p.breath)}%${p.gasp > 0 ? '（立ち止まって息を整え中）' : ''}`],
        ['疲労', `${Math.round(p.fatigue)}%`],
        ['水分', tp < 0.5 ? '十分' : `${tp.toFixed(1)}% 不足${tp > 3 ? '（脱水）' : ''}`],
        ['エネルギー', `${Math.round(p.energy)} kcal（胃に ${Math.round(p.gut)} kcal）`],
        ['体温', `${p.core.toFixed(1)}℃${p.wet > 0.3 ? '・服が濡れている' : ''}`],
        ['心拍', `${Math.round(p.hr)} 拍/分・運動の強さ ${Math.round(p.intensity * 100)}%`],
        ['高山病', p.ams > 60 ? '重い（頭痛・吐き気）' : p.ams > 35 ? '軽い頭痛' : 'なし'],
        ['足', legNotes(s).join('・') || '痛みなし'],
        ['主人公', `${p.charaName}（${p.fit.label}・${p.kg} kg）・ペース「${PACE[p.pace].label}」`],
        ...skillRows(s),
        ...(p.baby !== undefined ? [['赤ちゃん', p.baby > 70 ? 'ご機嫌' : p.baby > 30 ? 'ふつう' : 'ぐずっている（休んであやそう）'] as [string, string]] : []),
      ])));
      sheetBody.append(sec('まわり', kv([
        ['気温', `${s.env.airC.toFixed(0)}℃（体感 ${s.env.feelOut.toFixed(0)}℃）`],
        ['風', `${s.env.windOut.toFixed(0)} m/s`],
        ...(s.heat.wbgt >= 21 ? [['暑さ指数', `${s.heat.wbgt.toFixed(0)}（${wbgtLabel(s.heat.wbgt)}）`] as [string, string]] : []),
        ['足もと', `${s.env.surfName}・斜度 ${s.env.slopeDeg.toFixed(0)}°`],
        ['電波', `${Math.round(s.env.signal * 100)}%`],
        ['背負う重さ', `${carriedKg(s).toFixed(1)} kg（${g.pack.liters} L のザック${p.fit.extraKg ? `・赤ちゃん ${p.fit.extraKg} kg` : ''}）`],
      ])));
      sheetBody.append(sec('持ち物', kv([
        ['水', `${g.n.water.toFixed(1)} / ${g.bottleL.toFixed(1)} L`],
        ['行動食', `${g.n.snack} 個`],
        ['山ごはん', `${g.n.meal} 食${has(g, 'stove') ? `・ガス ${Math.round(g.gasLeft)} g` : ''}`],
        ['スマートフォン', has(g, 'phone') ? `${Math.round(p.phone)}%${has(g, 'battery') ? `・バッテリー ${Math.round(g.batteryLeft)}%` : ''}` : 'なし'],
        ['ヘッドランプ', has(g, 'lamp') ? `電池 ${g.lampHours.toFixed(1)} 時間` : 'なし'],
        ['救急用品', has(g, 'firstaid') ? `${g.firstAidLeft} 回分` : 'なし'],
        ['お金', yen(p.money)],
      ])));
      sheetBody.append(sec('する', grid('grid2',
        btn('水を飲む', `${g.n.water.toFixed(1)} L`, 'drink', false, g.n.water <= 0),
        btn('行動食を食べる', `${g.n.snack} 個`, 'eat', false, g.n.snack <= 0 && g.n.meal <= 0),
        btn('お湯を沸かす', has(g, 'stove') ? '山ごはん・温かい飲み物（30 分）' : 'バーナーなし', 'cook', false, !has(g, 'stove')),
        btn('携帯トイレ', g.n.toiletkit > 0 ? `残り ${g.n.toiletkit} 個${s.toilet >= 0.75 ? '・行きたい' : ''}` : 'なし', 'toiletkit', false, g.n.toiletkit <= 0),
        ...(s.terrain.region.id === 'tanzawa' ? [btn('ヒルを取る', s.leech.on && s.leech.told ? '足もとに付いている！' : '足もとを確かめる', 'leech', !!s.leech.on && s.leech.told)] : []),
        ...(s.heat.wbgt >= 21 || p.core > 38 ? [btn('体を冷やす', s.hours < s.heat.coolUntil ? '首すじと腕がぬれている' : '水 0.2 L で首すじをぬらす', 'cool', s.hours < s.heat.coolUntil, g.n.water < 0.2)] : []),
        ...(s.legs.rub >= HOT || s.legs.blister ? [btn('足の手当て', s.legs.blister === 2 ? 'テープで保護している' : has(g, 'firstaid') ? 'こすれる所にテープを貼る（5 分）' : '靴ひもを締め直す（5 分）', 'foot', s.legs.blister === 2)] : []),
        btn('防寒着', p.wearDown ? '着ている' : '着る', 'down', p.wearDown, !has(g, 'down')),
        btn('レインウェア', p.wearRain ? '着ている' : '着る', 'rain', p.wearRain, !has(g, 'rain')),
        btn('ヘッドランプ', p.lampOn ? 'ついている' : 'つける', 'lamp', p.lampOn, !has(g, 'lamp')),
        ...(p.lampOn ? [btn('赤い光', p.lampRed ? '赤（星が見えやすい）' : '白', 'lampred', p.lampRed)] : []),
        btn('慎重に歩く', p.careful ? '三点支持で慎重に' : 'ふつう', 'careful', p.careful),
        btn('ペースを変える', PACE[p.pace].label, 'pace'),
        btn('スマホを充電', 'モバイルバッテリー', 'battery', false, !has(g, 'battery')),
        btn('応急処置', '止血・骨折の固定（2 分）', 'aid', false, !has(g, 'firstaid')),
        btn(p.mode === 'bivouac' ? 'ビバークをやめる' : 'ビバーク', 'ツェルトで風雨をしのぐ', 'bivouac', p.mode === 'bivouac'),
        btn('救助を呼ぶ', 'ヘリで下山（電波が必要）', 'rescue', !!s.rescue),
        btn('ここで野宿', '緊急時だけ（国立公園）', 'stay:bivy'),
      )));
    } else if (sheetKind === 'hut') {
      renderHut(s);
    } else if (sheetKind === 'map') {
      sheetTitle.textContent = '地図';
      // 電池や電波があればアプリの地図、紙の地図は持っていればいつでも。現在地を出さない設定では紙だけ
      const paper = has(s.gear, 'map'), app = !comfort.nogps && (gps(s) || !paper), tab = paper && (mapTab === 'paper' || !app) ? 'paper' : 'app';
      if (paper && app) {
        const row = document.createElement('div');
        row.className = 'seg';
        for (const [k, l] of [['app', '📱 アプリの地図'], ['paper', '🧭 紙の地図']] as const) {
          const b = document.createElement('button');
          b.textContent = l; b.classList.toggle('on', k === tab);
          b.addEventListener('click', () => { mapTab = k; renderSheet(s); });
          row.appendChild(b);
        }
        sheetBody.append(row);
      }
      const gpsRow = () => sec('自分で現在地を探す', pick([['off', '切'], ['on', '入']], comfort.nogps ? 'on' : 'off', (v) => { o.comfort({ nogps: v === 'on' }); renderSheet(s); }), '<p class="note">入にすると、小さい地図の代わりにコンパスを出し、アプリの現在地を使わない。紙の地図・コンパスを持っているときだけ。読図の経験が 1.5 倍になる。</p>');
      if (tab === 'paper') { renderPaperMap(sheetBody, s, comfort.nogps); sheetBody.append(gpsRow()); sheetBody.scrollTop = keep; return; }
      if (!canSeeMap(s)) {
        sheetBody.append(sec('', `<p class="note">${phoneOn(s) ? '圏外で、アプリの地図が出ない（出発前に保存しておくと、圏外でも見られる）。' : '地図・コンパスを持っておらず、スマートフォンも使えない。道がわからない…'}</p>`));
      }
      const c = document.createElement('canvas');
      c.id = 'bigmap';
      const zoomRow = document.createElement('div');
      zoomRow.className = 'seg';
      ([[0.35, '近く'], [1, '周り'], [3, '広く'], [7, '全体']] as [number, string][]).forEach(([z, l]) => {
        const b = document.createElement('button');
        b.textContent = l;
        if (z === mapZoom) b.classList.add('on');
        b.addEventListener('click', () => { mapZoom = z; renderSheet(s); });
        zoomRow.appendChild(b);
      });
      sheetBody.append(zoomRow, c);
      requestAnimationFrame(() => {
        const W = c.clientWidth || 320, H = c.clientHeight || W, wide = 18700 / Math.min(W, H);
        c.width = W * devicePixelRatio; c.height = H * devicePixelRatio;
        const ctx = c.getContext('2d')!;
        ctx.scale(devicePixelRatio, devicePixelRatio);
        const mpp = 10 * mapZoom;
        // 現在地が分からないとき（電池切れで紙の地図もない）は、自分ではなくコースのまん中を中心にする
        const blind = !gps(s) && !s.sandbox, mid = blind ? s.route?.pts[s.route.pts.length >> 1] ?? { x: s.terrain.width / 2, z: s.terrain.depth / 2 } : p;
        const cx = mapZoom >= 7 ? s.terrain.width / 2 : mid.x, cz = mapZoom >= 7 ? s.terrain.depth / 2 : mid.z;
        drawMap(ctx, s, W, H, cx, cz, mapZoom >= 7 ? wide : mpp, { trails: canSeeMap(s), labels: true, round: false, blind });
        c.onclick = (e) => {
          const r = c.getBoundingClientRect();
          const m = mapZoom >= 7 ? wide : mpp;
          const x = cx + (e.clientX - r.left - W / 2) * m, z = cz + (e.clientY - r.top - H / 2) * m;
          let best: Place | null = null, bd = 28 * m;
          for (const q of s.terrain.places) {
            if (!['hut', 'peak', 'trailhead', 'tentsite', 'col'].includes(q.kind)) continue;
            const d = Math.hypot(q.x - x, q.z - z);
            if (d < bd) { bd = d; best = q; }
          }
          if (best) { o.act(`goal:${best.id}`); refreshSoon(); }
        };
      });
      // 下山口（ゴール）
      const heads = document.createElement('div');
      heads.className = 'placeList';
      const goalId = s.route?.stops[s.route.stops.length - 1]?.id;
      for (const { q, d } of s.terrain.places.filter((q) => q.kind === 'trailhead').map((q) => ({ q, d: Math.hypot(q.x - p.x, q.z - p.z) })).sort((a, b) => a.d - b.d)) {
        const b = document.createElement('button');
        b.innerHTML = `<span>🚏 ${esc(q.name)}${q.id === goalId ? ' <small>（今の下山口）</small>' : ''}</span><small>直線 ${(d / 1000).toFixed(1)} km・ここへ下りる</small>`;
        b.addEventListener('click', () => { o.act(`goal:${q.id}`); refreshSoon(); });
        heads.appendChild(b);
      }
      // 目的地の候補
      const list = document.createElement('div');
      list.className = 'placeList';
      const cands = s.terrain.places
        .filter((q) => ['hut', 'peak', 'trailhead', 'tentsite'].includes(q.kind))
        .map((q) => ({ q, d: Math.hypot(q.x - p.x, q.z - p.z) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 14);
      for (const { q, d } of cands) {
        const b = document.createElement('button');
        b.innerHTML = `<span>${esc(q.name)}${q.kind === 'peak' ? ` <small>${altOf(q)} m</small>` : ''}</span><small>${(d / 1000).toFixed(1)} km・目的地にする</small>`;
        b.addEventListener('click', () => { o.act(`goal:${q.id}`); refreshSoon(); });
        list.appendChild(b);
      }
      const r = s.route;
      sheetBody.append(sec('', r ? `<p class="note">いまのルート：${esc(r.stops.map((q) => q.name).join(' → '))}（${(r.length / 1000).toFixed(1)} km・↑${Math.round(r.up)} m ↓${Math.round(r.down)} m・コースタイム約${hm(r.hours)}）。地図の地点をタップすると目的地にできる。<br>太い線＝ルート、横線＝鎖・ハシゴ、青い破線＝途中で下りられる道（濃いのが、いまの所からいちばん早い）、✕＝崩落。<br>しま模様の道＝ヘルメット必携の難所、くしの形＝進めない崖（歯の向きが下り側）。どちらも「近く」「周り」の地図に出る。</p>` : ''), sec('近くの地点', list), sec('下山口へ（ゴール）', heads));
      if (paper) sheetBody.append(gpsRow());
    } else if (sheetKind === 'app') {
      sheetTitle.textContent = '⛰ Mt.app';
      const a = s.app;
      if (!phoneOn(s)) {
        sheetBody.append(sec('', `<p class="note">${has(g, 'phone') ? '電池が切れて、画面がつかない。モバイルバッテリーか小屋で充電しよう。' : 'スマートフォンを持っていない。'}${has(g, 'map') ? '紙の地図とコンパスで道を確かめられる。' : ''}</p>`));
        if (has(g, 'map')) sheetBody.append(sec('', btn('紙の地図を見る', '', () => openSheet('map'))));
        return;
      }
      const quick = quickestDown(s.terrain, p.x, p.z), bk = nextBooking(s), tn = a.turn;
      const lag = lagOf(s), sun = toSunset(s), left = s.route ? Math.max(0, s.route.hours - courseH(s.route, s.routeIdx)) : null;
      sheetBody.append(
        sec('いま', kv([
          ['電池・電波', `${Math.round(p.phone)}%・${a.airplane ? '機内モード' : s.env.signal < 0.2 ? '圏外' : `${Math.round(s.env.signal * 100)}%`}`],
          ['標高', `${Math.round(p.y)} m`],
          ['登山道から', trailDistAt(s.terrain, p.x, p.z) < OFF_CLEAR ? '道の上' : `${Math.round(trailDistAt(s.terrain, p.x, p.z))} m`],
          ...(lag !== null ? [['予定との差', Math.abs(lag) < 0.1 ? '予定どおり' : `${lagText(lag)} ${lag > 0 ? '遅れ' : '早い'}`] as [string, string]] : []),
          ...(left !== null ? [['終点まで', `コースタイム ${lagText(left)}`] as [string, string]] : []),
          ['日没まで', sun > 0 ? lagText(sun) : '日が暮れた'],
          ...(tn ? [['引き返す時刻', `${clockOf(tn.at)}（${tn.place}まで）${tn.state === 'reached' ? ' ✓ 間に合った' : tn.state === 'wait' ? '' : ' 過ぎた'}`] as [string, string]] : []),
        ])),
        ...(quick && s.route ? [sec('いちばん早く下りられる道', kv([[quick.place.name, `コースタイム ${lagText(quick.h)}`]]), grid('grid2', btn('ここへ下りる', '目的地をこの登山口にする', `goal:${quick.place.id}`)))] : []),
        ...(a.book?.length ? [sec('小屋の予約', kv(a.book.map((b) => [`${b.night + 1} 泊目`, `${b.hut}${({ held: '', stayed: '（泊まった）', cancelled: '（取り消した）', noshow: '（連絡せず泊まらなかった）' })[b.state]}`] as [string, string])),
          ...(bk ? [grid('grid2', btn('予約を取り消す', `${bk.hut}・電波がいる`, 'cancelHut'))] : []))] : []),
        sec('地図', grid('grid2',
          btn('地図を開く', appMap(s) ? '現在地つき' : '圏外で出ない', () => openSheet('map')),
          btn(a.map ? '地図は保存済み' : '地図を保存する', a.map ? '圏外でも見られる' : '電波のある所で', 'saveMap', a.map, a.map),
        )),
        sec('連絡', kv([
          ['登山計画書', s.filed ? '出した' : '出していない'],
          ['家族に伝えた下山予定', a.due !== null ? dueText(a.due) : '伝えていない'],
          ...(a.search !== null ? [['捜索', a.near ? '近くまで来ている' : '始まっている'] as [string, string]] : []),
        ]), grid('grid2',
          btn(a.search !== null ? '無事を伝える' : a.due !== null ? '遅れると伝える' : '下山の予定を伝える', '電波がいる', 'family'),
          btn(s.filed ? '計画書は提出済み' : '計画書を出す', '電波がいる', s.env.signal < 0.3 ? () => { /* 圏外 */ } : 'file', !!s.filed, !!s.filed || s.env.signal < 0.3),
        )),
        sec('電池', btn('機内モード', a.airplane ? '入：減りがゆっくり・連絡は届かない' : '切：圏外では電池が早く減る', 'airplane', a.airplane)),
        sec('できごと', `<p class="note">${s.log.slice(-4).reverse().map((l) => `${clockText(l.clock)}　${esc(l.text)}`).join('<br>')}</p>`),
      );
    } else if (sheetKind === 'log') {
      sheetTitle.textContent = 'できごとの記録';
      const d = document.createElement('div');
      d.className = 'loglist';
      d.innerHTML = s.log.slice().reverse().map((l) => `<div class="${l.level}"><span class="t">${l.day + 1}日目 ${clockText(l.clock)}</span>${esc(l.text)}</div>`).join('');
      sheetBody.append(d);
    } else if (sheetKind === 'guide') {
      sheetTitle.textContent = '遊び方のてびき';
      sheetBody.insertAdjacentHTML('beforeend', guideHtml(touchUi, []));
    } else if (sheetKind === 'menu') {
      sheetTitle.textContent = 'メニュー';
      const scale = document.createElement('div');
      scale.className = 'seg';
      for (const k of TIME_SCALES) {
        const b = document.createElement('button');
        b.textContent = `×${k}`;
        if (s.timeScale === k) b.classList.add('on');
        b.addEventListener('click', () => { o.act(`scale:${k}`); refreshSoon(); });
        scale.appendChild(b);
      }
      const play = document.createElement('div');
      play.className = 'seg';
      for (const k of Object.keys(PLAY_MODES) as PlayMode[]) {
        const b = document.createElement('button');
        b.textContent = PLAY_MODES[k].label;
        if (s.play === k) b.classList.add('on');
        b.addEventListener('click', () => { s.play = k; renderSheet(s); });
        play.appendChild(b);
      }
      const q = document.createElement('div');
      q.className = 'seg';
      for (const [k, l] of [['low', '軽い'], ['mid', 'ふつう'], ['high', 'きれい']] as [Quality, string][]) {
        const b = document.createElement('button');
        b.textContent = l;
        if (o.getQuality() === k) b.classList.add('on');
        b.addEventListener('click', () => { o.quality(k); renderSheet(s); });
        q.appendChild(b);
      }
      const fx = document.createElement('div');
      fx.className = 'seg';
      for (const [k, l] of [['on', 'たっぷり'], ['short', '短く'], ['off', 'なし']] as [FxMode, string][]) {
        const b = document.createElement('button');
        b.textContent = l;
        if (o.fx() === k) b.classList.add('on');
        b.addEventListener('click', () => { o.setFx(k); renderSheet(s); });
        fx.appendChild(b);
      }
      const snd = document.createElement('div');
      snd.className = 'seg';
      for (const [k, l] of [['on', '大きめ'], ['low', '小さめ'], ['off', 'なし']] as [SoundMode, string][]) {
        const b = document.createElement('button');
        b.textContent = l;
        if (o.sound() === k) b.classList.add('on');
        b.addEventListener('click', () => { o.setSound(k); renderSheet(s); });
        snd.appendChild(b);
      }
      sheetBody.append(
        sec('時間の早さ（ゲーム内の 1 秒が何秒か）', scale, `<p class="note">できごとのあいだは自動で ×1 になり、終わると元の早さに戻る。×1 は、実際に歩く速さ。</p>`),
        sec('演出（登頂・ご来光・動物・難所のカメラとハイライト）', fx),
        sec('音（風・雨・足音・熊鈴・鳥・雷など）', snd),
        sec('遊び方', play, `<p class="note">${esc(PLAY_MODES[s.play].note)}</p>`),
        sec('画質', q),
        sec('省電力', pick([['off', '切'], ['on', '入']], comfort.saver ? 'on' : 'off', (v) => o.comfort({ saver: v === 'on' })), '<p class="note">動きを 1 秒 30 コマに抑え、遠くの木と影を減らす。電池が長もちし、熱くなりにくい。</p>'),
        sec('酔いにくくする', pick([['off', '切'], ['on', '入']], comfort.calm ? 'on' : 'off', (v) => o.comfort({ calm: v === 'on' })), '<p class="note">カメラの上下の揺れ・地震や高い所の揺れをなくし、向きの変わり方をゆっくりにする。地平線はいつも水平。</p>'),
        sec('音の字幕', pick([['on', '出す'], ['off', '出さない']], comfort.cues ? 'on' : 'off', (v) => o.comfort({ cues: v === 'on' })), '<p class="note">雷鳴の距離や、やぶの音の向きを文字でも出す。</p>'),
        sec('崖の印', pick(CLIFF_LABEL, comfort.cliff, (v) => o.comfort({ cliff: v })), '<p class="note">進めない崖を、くしの形で示す（歯の向きが下り側）。「足もとにも出す」にすると、コース外で崖に近づいたとき、境に白黒のしまの線が出る。</p>'),
        sec('カメラの視点', pick(CAM_LABEL, comfort.cam, (v) => { o.comfort({ cam: v }); syncCam(); }), '<p class="note">歩くときのカメラの位置。「◎ 行動」の輪の 🎥 視点 でも切り替えられる。どちらでも、2 本指（ホイール）で寄る・引く。</p>'),
        sec('視野の広さ', pick(WIDTH_LABEL, comfort.width, (v) => o.comfort({ width: v }))),
        sec('文字の大きさ', pick(TEXT_LABEL, comfort.text, (v) => o.comfort({ text: v }))),
        sec('操作する手', pick(HAND_LABEL, comfort.hand, (v) => o.comfort({ hand: v })), '<p class="note">「右手だけ」「左手だけ」にすると、スティックとボタンが同じ側に集まる。</p>'),
        sec('🌐 言葉 / Language', pick(LANG_LABEL, lang(), setLang), '<p class="note">英語は下訳です。小屋や山の名前は、読みのローマ字で出します。</p>'),
        ...(lang() === 'en' ? [sec('単位', pick(UNIT_LABEL, units(), setUnits), '<p class="note">道標や看板は、日本の山と同じくメートルのままです。</p>')] : []),
        sec('', grid('grid2',
          btn('山の名前', o.labelsOn() ? '表示している' : '隠している', () => { o.labels(!o.labelsOn()); syncLabels(); renderSheet(s); }, o.labelsOn()),
          btn('星座線（夜）', o.starLines() ? '表示している' : '隠している', () => { o.setStarLines(!o.starLines()); renderSheet(s); }, o.starLines()),
          btn('ヒント', o.hints() ? '出す' : '出さない', () => { o.setHints(!o.hints()); renderSheet(s); }, o.hints()),
          btn('虫・ヒル・ハチ', comfort.bugs ? '出る' : '出ない', () => { o.comfort({ bugs: !comfort.bugs }); s.bugs = comfort.bugs; if (!s.bugs) s.leech.on = 0; renderSheet(s); }, comfort.bugs),
          btn('遊び方のてびき', '画面・操作・もしものとき', () => openSheet('guide')),
          btn('できごとの記録', '', () => openSheet('log')),
          btn('📱 Mt.app', '地図・予定・連絡', () => openSheet('app')),
          btn('地図', '', () => openSheet('map')),
          btn('タイトルへ戻る', '山行をやめる', () => { closeSheet(); o.quit(); }),
        )),
      );
      // テスト
      const warpSel = document.createElement('select');
      warpSel.innerHTML = '<option value="">（地点へ移動）</option>' + s.terrain.places
        .filter((q2) => ['hut', 'peak', 'trailhead', 'tentsite', 'col'].includes(q2.kind))
        .map((q2) => `<option value="${esc(q2.id)}">${esc(q2.name)}</option>`).join('');
      warpSel.addEventListener('change', () => { if (warpSel.value) { o.act(`warp:${warpSel.value}`); closeSheet(); } });
      warpSel.style.cssText = 'width:100%;padding:10px;border-radius:10px;background:#1b2534;color:#eef2f7;border:1px solid rgba(255,255,255,.14);margin-top:8px';
      sheetBody.append(sec('テスト用', grid('grid2',
        btn('地震＆落石', '', 'quake'),
        btn('滑落させる', '', 'slip'),
        btn('天気を変える', WEATHER[s.weather.kind].label, 'weather'),
        btn('地震の自動発生', s.autoQuake ? 'オン' : 'オフ', 'autoquake', s.autoQuake),
      ), warpSel));
    }
    sheetBody.scrollTop = keep;
  }

  function facTag(h: HutInfo, f: Facility) {
    return h.verified.includes(f) ? '<span class="tag v">✓確認済み</span>' : '<span class="tag g">※ゲーム上の設定</span>';
  }

  /** 小屋の中：立っている所でできることだけを出す。どこの前でもなければ、部屋の中の一覧 */
  function renderRoom(s: GameState) {
    const i = s.inside!, here = hutAt(s), h = here?.hut, p = s.player, g = s.gear, d = ROOMS[i.room];
    const n = 1 + s.party.length, checked = !!h && s.checkedIn === h.name, q = d.spots.find((k) => k.id === i.near);
    const rest = () => btn(p.mode === 'rest' ? '休憩をやめる' : '座って休憩する', '疲れが少しずつ戻る', 'rest', p.mode === 'rest');
    sheetTitle.textContent = q ? `${q.icon} ${q.name}` : i.name;
    const btns: HTMLElement[] = [], extra: (HTMLElement | string)[] = [];
    const note = (t: string) => extra.push(`<p class="note">${esc(t)}</p>`);
    if (q?.id === 'desk' && h) {
      if (h.lodge) btns.push(...stayBtns(s, h.lodge * n, checked, checked));
      if (h.tent) btns.push(btn('テントを張る（外）', tentFull(s, h.name) ? '満杯（39 張）' : tentOf(g) ? yen(h.tent.price * n) : 'テントがない', 'stay:tent', false, !tentOf(g)));
      if (h.charge) btns.push(btn('スマホを充電', h.charge === 'guest' ? (checked ? '宿泊者・1 時間' : '宿泊者のみ') : `${yen(h.charge)}・1 時間`, 'charge', false, h.charge === 'guest' && !checked));
      btns.push(btn('天気を聞く', '予報を教えてもらう', 'askWeather'));
      if (h.clinic) btns.push(btn('診療所', clinicOpen(h, s.season) ? '手当てを受ける' : '夏山のあいだだけ', 'clinic', false, !clinicOpen(h, s.season)));
      note(`「いらっしゃい。おつかれさまでした」${checked ? 'ゆっくり休んでいこう。' : ''}`);
    } else if (q?.id === 'shop' && h) {
      const kid = !!p.fit.skills?.includes('kid') || p.charaId === 'magician';
      if (h.water !== null) btns.push(btn(h.water === 0 ? '水をくむ' : '水を買う', `水筒 ${g.n.water.toFixed(1)} / ${g.bottleL.toFixed(1)} L`, 'buy:water'));
      if (h.shop) {
        btns.push(btn('行動食', 'ようかん・栄養バー 2 個 600 円', 'buy:snack'), btn('カップ麺', '500 円・お湯つき・15 分', 'buy:noodle'),
          btn('カイロ', (s.warmUntil ?? -1) > s.hours ? 'まだあたたかい' : '200 円・10 時間', 'buy:warmer'), btn('登山地図', has(g, 'map') ? '持っている' : '1,200 円', 'buy:map', false, has(g, 'map')),
          btn(kid ? 'ジュースを飲む' : 'ビールを飲む', kid ? '500 円・15 分' : '900 円・15 分', 'buy:beer'));
        const box = document.createElement('div');
        box.className = 'souv';
        for (const o1 of souvenirsAt(h.name)) {
          const b = document.createElement('button');
          b.append(souvenirCanvas(o1.id, o1.kind === 'tenugui' ? 84 : 168, 168));
          b.insertAdjacentHTML('beforeend', `<b>${esc(o1.name)}</b><small>${yen(o1.yen)}</small>`);
          b.dataset.act = `souvenir:${o1.id}`;
          b.addEventListener('click', () => { o.act(`souvenir:${o1.id}`); refreshSoon(); });
          box.append(b);
        }
        extra.push('<h3>おみやげ</h3>', box);
        note('買うと登山手帳の「おみやげ」に残ります。絵柄はこのゲームのオリジナルで、実際の小屋の品ではありません。');
      } else note('ここには売店がない。');
    } else if (q?.id === 'stove') {
      btns.push(btn('服を乾かす', p.wet > 0.03 ? `ぬれ ${Math.round(p.wet * 100)}%・30 分` : '乾いている', 'dry', false, p.wet <= 0.03), rest());
      note(s.env.airC < 13 ? '薪がはぜて、じんわりあたたかい。' : '今日はあたたかいので、火は入っていない。');
    } else if (q?.id === 'table') {
      if (h?.meal) btns.push(btn('ごはんを食べる', `${yen(h.meal * n)}・30 分`, 'buy:meal'));
      btns.push(btn('行動食を食べる', `残り ${g.n.snack} 個`, 'eat', false, g.n.snack <= 0 && g.n.meal <= 0), btn('水を飲む', `${g.n.water.toFixed(1)} L`, 'drink', false, g.n.water <= 0), rest());
    } else if (q?.id === 'post') btns.push(btn(s.filed ? '登山届は提出済み' : '登山届を出す', '行き先・日程・人数を書く', 'file', !!s.filed, !!s.filed));
    else if (q?.id === 'board') {
      extra.push(`<p class="note">最新の営業情報は各小屋の公式サイトで確認してください。</p><p class="note">早く出て早く着く・午後の雷に気をつける・水と行動食を確かめる。</p>`);
    } else if (q?.id === 'packs') { btns.push(btn('持ち物を見る', 'ザックの中を確かめる', () => openSheet('gear')), rest()); }
    else if (q?.id === 'hall' && h) {
      btns.push(btn('トイレ', TOILET_NOTE, 'toilet'));
      if (bathOpen(h, s.season.month)) btns.push(btn('お風呂に入る', checked ? h.bath : '宿泊者のみ', 'bath', false, !checked));
      if (h.lodge) btns.push(btn(checked ? '宿泊の手続き済み' : '泊まる', checked ? '' : '受付で手続きする', 'go:desk', false, checked));
    } else if (q?.id === 'bench') {
      if (i.winter && h?.winterRoom) btns.push(btn('冬期小屋に泊まる', yen(h.winterRoom * n), 'stay:winter'));
      btns.push(rest(), btn('お湯を沸かす', has(g, 'stove') ? '30 分' : 'バーナーがない', 'cook', false, !has(g, 'stove')));
      note(i.winter ? '小屋が閉まっている間に使える、無人の部屋。' : '土間と板の間だけの、無人の避難小屋。体を休めたら、きれいにして出よう。');
    }
    if (q?.id === 'desk' && h && i.manned) koyariSec(s, h.name);
    if (btns.length || extra.length) sheetBody.append(sec(h ? `所持金 ${yen(p.money)}` : '', ...(btns.length ? [grid('grid2', ...btns)] : []), ...extra));
    sheetBody.append(sec(q ? 'ほかの所へ' : '行く所を選ぶ（歩いて近づいてもよい）', grid('grid2', ...d.spots.filter((k) => k !== q).map((k) => btn(`${k.icon} ${k.name}`, '', () => {
      if (k.id === 'door') { o.act('leave'); closeSheet(); return; }
      o.act(`go:${k.id}`);
      if (k.id === 'window') { closeSheet(); setTimeout(() => o.lookOut(), 80); }
    })))));
    sheetBody.append(sec('', '<p class="fine">内装は架空のもので、実際の小屋の間取りとは違います。料金は目安です。最新の営業情報は各小屋の公式サイトで確認してください。</p>'));
  }

  /** 泊まり方：早立ちか、ご来光と朝食か。夕食に間に合うかも出す（10-6） */
  function stayBtns(s: GameState, cost: number, checked: boolean, off: boolean) {
    if (checked) return [btn('宿泊の手続き済み', '', 'stay:lodge', true, true)];
    const w = s.season.id === 'winter', t = dinnerAt(s.clock), meal = t === 'ok' ? '夕食 17:30' : t === 'late' ? '夕食はおにぎりだけ' : '夕食なし（消灯のあと）';
    return [btn('泊まる（早立ち）', `${yen(cost)}・${meal}・朝 ${w ? '6:30' : '4:30'} 発、朝食は弁当`, 'stay:lodge', false, off),
      btn('泊まる（ご来光と朝食）', `${yen(cost)}・${meal}・朝 ${w ? '8:00' : '6:00'} 発`, 'stay:slow', false, off)];
  }
  /** 槍ヶ岳山荘：小槍に登る */
  function koyariSec(s: GameState, name: string) { const k = koyariSection(s, name, btn); if (k) sheetBody.append(sec('小槍', ...k)); }
  function renderHut(s: GameState) {
    if (s.inside) { renderRoom(s); return; }
    const here = hutAt(s);
    if (!here) { sheetTitle.textContent = '小屋'; sheetBody.innerHTML = '<p class="note">小屋のそばにいない。</p>'; return; }
    const { place, hut: h, open } = here;
    sheetTitle.textContent = place.name;
    const people = 1 + s.party.length;
    const room = roomFor(place, h, open || !!s.sandbox);
    const into = () => { const b = btn('🚪 中に入る', room?.winter ? '冬期小屋（無人）' : room?.manned ? '受付・売店・ストーブ・食卓・窓からの眺め' : '無人の避難小屋', () => { o.act('enter'); closeSheet(); }); b.classList.add('wide'); return b; };
    if (room) sheetBody.append(sec('', into()));
    if (!h) {
      sheetBody.append(sec('', `<p class="note">${esc(place.kind === 'trailhead' ? '登山口。トイレ・登山届のポストがある。' : 'ここには山小屋の設備がない。')}</p>`));
      sheetBody.append(sec('', grid('grid2', ...(place.kind === 'trailhead' ? [btn('トイレ', '登山口のトイレ', 'toilet')] : []), btn(s.player.mode === 'rest' ? '休憩をやめる' : '休憩する', '', 'rest', s.player.mode === 'rest'))));
      return;
    }
    const rows: string[] = [];
    const li = (f: Facility, txt: string) => rows.push(`<li><i>${FAC_LABEL[f][0]}</i><span><b>${FAC_LABEL[f][1]}</b>：${esc(txt)} ${facTag(h, f)}</span></li>`);
    if (h.lodge) li('lodge', `${yen(h.lodge)}（${people} 人で ${yen(h.lodge * people)}）・定員の目安 ${h.cap ?? '?'} 人`);
    else if (h.restOnly) rows.push('<li><i>🪑</i><span><b>休憩のみ</b>（宿泊不可）</span></li>');
    if (h.tent) li('tent', `1 人 ${yen(h.tent.price)}${h.tent.where ? `（${h.tent.where}）` : ''}`);
    li('water', h.water === null ? 'なし' : h.water === 0 ? '水場あり（無料）' : `1 L ${yen(h.water)}（天水・ろ過）`);
    li('shop', h.shop ? '行動食・飲み物・手ぬぐい・バッジなど' : 'なし');
    if (h.meal) li('meal', `軽食・弁当 ${yen(h.meal)}`);
    li('charge', !h.charge ? 'なし' : h.charge === 'guest' ? '宿泊者のみ（館内のコンセント）' : `1 回 ${yen(h.charge)}`);
    if (bathOpen(h, s.season.month)) li('bath', h.bath);
    if (h.clinic) li('clinic', h.clinic);
    if (h.winterRoom) li('winterRoom', `${yen(h.winterRoom)}（小屋が閉まっている間に使える避難用の部屋）`);
    li('signal', h.signal ? '小屋の前で入る' : '入らない');
    if (h.cafe) li('cafe', h.cafe);
    sheetBody.append(sec(open ? '小屋の設備' : closedText(s.terrain.region.id, s.season, h, s.day), `<p class="note official">${OPEN_NOTE}</p>`, `<ul class="fac" style="padding:0;margin:0">${rows.join('')}</ul>`, `${h.arrive ? `<p class="note">ℹ️ ${esc(h.arrive)}</p>` : ''}${h.note ? `<p class="note">${esc(h.note)}</p>` : ''}`));
    const p = s.player, g = s.gear;
    const checked = s.checkedIn === h.name;
    const btns: HTMLElement[] = [];
    if (h.lodge) btns.push(...stayBtns(s, h.lodge * people, checked, !open || checked));
    if (h.tent) btns.push(btn('テントを張る', tentFull(s, h.name) ? '満杯（39 張）' : tentOf(g) ? `${yen(h.tent.price * people)}` : 'テントがない', 'stay:tent', false, !tentOf(g)));
    if (h.winterRoom && !open) btns.push(btn('冬期小屋に泊まる', yen(h.winterRoom * people), 'stay:winter'));
    if (h.water !== null) btns.push(btn(h.water === 0 ? '水をくむ' : '水を買う', `水筒 ${g.n.water.toFixed(1)} / ${g.bottleL.toFixed(1)} L`, 'buy:water', false, !open));
    if (h.shop) btns.push(btn('行動食を買う', '2 個 600 円', 'buy:snack', false, !open));
    const kid = !!s.player.fit.skills?.includes('kid') || s.player.charaId === 'magician';
    if (h.shop) btns.push(btn(kid ? 'ジュースを飲む' : 'ビールを飲む', kid ? '500 円・15 分' : '900 円・15 分', 'buy:beer', false, !open));
    if (h.meal) btns.push(btn('食堂で食べる', `${yen(h.meal * people)}・30 分`, 'buy:meal', false, !open));
    if (h.charge) btns.push(btn('スマホを充電', h.charge === 'guest' ? (checked ? '宿泊者・1 時間' : '宿泊者のみ') : `${yen(h.charge)}・1 時間`, 'charge', false, !open || (h.charge === 'guest' && !checked)));
    if (bathOpen(h, s.season.month)) btns.push(btn('お風呂に入る', checked ? h.bath : '宿泊者のみ', 'bath', false, !open || !checked));
    if (h.clinic) btns.push(btn('診療所', clinicOpen(h, s.season) ? '手当てを受ける' : '夏山のあいだだけ', 'clinic', false, !clinicOpen(h, s.season)));
    btns.push(btn('トイレ', TOILET_NOTE, 'toilet', false, !open));
    btns.push(btn(p.mode === 'rest' ? '休憩をやめる' : 'ベンチで休憩', '', 'rest', p.mode === 'rest'));
    sheetBody.append(sec(`所持金 ${yen(p.money)}`, grid('grid2', ...btns)));
    if (open) koyariSec(s, h.name);
    sheetBody.append(sec('', '<p class="fine">「✓確認済み」は、設備があることを公式サイトなどで確かめた項目です。料金・時刻は、どの小屋も同じゲームの設定で、実際とは違います。</p>'));
  }

  // ---- 眠りのお知らせ
  function sleepModal(r: SleepReport) {
    modalCard.innerHTML = `<h1>🌅 ${esc(clockText(r.to % 24))} 起床</h1>
      <p>${esc(r.where)}（${esc(STAY_LABEL[r.style])}）</p>
      <table>
        <tr><td>過ごした時間</td><td>${(r.hours).toFixed(1)} 時間（${esc(clockText(r.from % 24))}〜）</td></tr>
        <tr><td>眠りの質</td><td>${Math.round(r.quality * 100)}%</td></tr>
        <tr><td>夜の最低気温</td><td>${r.minTemp.toFixed(0)}℃</td></tr>
      </table>
      ${r.notes.length ? `<p class="note">${r.notes.map(esc).join('<br>')}</p>` : ''}
      <div class="col"><button class="primary" id="mOk">出発の準備をする</button></div>`;
    modal.classList.remove('hidden');
    $('mOk').addEventListener('click', () => modal.classList.add('hidden'));
  }

  // お知らせの帯：続けて来たら順番に出す（どれも 1.6 秒は読めるように）。急ぎのもの（危険）は割り込む
  const RANK: Record<string, number> = { danger: 3, warn: 2, good: 1, info: 0 };
  const bannerQ: { text: string; level: string; dur: number }[] = [];
  let bannerShown = 0, bannerLevel = '', bannerText = '';
  const BANNER_MIN = 1.6;
  function showBanner(text: string, level: string, dur: number) {
    const b = $('banner');
    b.textContent = text;
    b.className = `on ${level}`;
    bannerT = dur;
    bannerShown = 0;
    bannerLevel = level;
    bannerText = text;
  }
  function banner(text: string, level: string, dur: number) {
    if (bannerT > 0 && bannerText === text) { bannerT = Math.max(bannerT, dur); return; }
    if (bannerQ.some((q) => q.text === text)) return;
    if (bannerT > 0 && bannerShown < BANNER_MIN) {
      if ((RANK[level] ?? 0) > (RANK[bannerLevel] ?? 0)) {
        // 割り込む。出ていたほうは、あとでもう一度
        if (bannerT > 0.8) bannerQ.unshift({ text: bannerText, level: bannerLevel, dur: Math.max(BANNER_MIN, bannerT) });
        showBanner(text, level, dur);
      } else if (bannerQ.length < 3) bannerQ.push({ text, level, dur });
      else if ((RANK[level] ?? 0) > 0) { bannerQ.pop(); bannerQ.push({ text, level, dur }); }
      return;
    }
    showBanner(text, level, dur);
  }

  const api: Hud = {
    show(on) { hud.classList.toggle('hidden', !on); if (!on) { closeSheet(); ring.close(); } else syncLabels(); },
    labelsChanged() { syncLabels(); if (sheetKind === 'menu' && state) renderSheet(state); },
    reset(s) {
      state = s;
      ring.close();
      summitT = -1e9;
      bannerQ.length = 0;
      closeSheet();
      modal.classList.add('hidden');
      $('qte').classList.add('hidden');
      ensureRelief(s.terrain);
      $('vignette').style.opacity = '0';
    },
    update(s, dt) {
      state = s;
      const p = s.player;
      $('clock').textContent = clockText(s.clock);
      const wd = dayOf(s.season, s.day);
      $('date').textContent = `${dateText(s.season, s.day)}（${DOW[wd.dow]}${wd.off && wd.dow < 5 ? '・休' : ''}）・${s.day + 1}日目`;
      const w = WEATHER[s.weather.kind];
      $('wxIcon').textContent = s.light < 0.25 && s.weather.kind === 'clear' ? '🌙' : w.icon;
      $('wxTxt').innerHTML = `${esc(w.label)} ${s.env.airC.toFixed(0)}℃<br><small>体感 ${s.env.feelOut.toFixed(0)}℃・風 ${s.env.windOut.toFixed(0)} m/s</small>`;
      [$('alt').textContent, $('altU').textContent] = height(p.y);
      const sc = $('btnScale');
      const cap = !s.slowReason && !s.held && !!s.scaleCap && s.scaleCap < s.timeScale, held = !s.slowReason && s.timeScale > 1 ? s.held : null;
      sc.textContent = s.slowReason ? '×1 ⚠' : held ? `×1 ${held.icon}` : cap ? `×${s.scaleCap} ${s.koyari ? '🧗' : s.helis.length ? '🚁' : '🐝'}` : `×${s.timeScale}`;
      sc.title = s.slowReason ?? (held ? `${held.text}：×1 に留めています。押すと ×${s.timeScale} に戻ります` : cap ? 'まわりのようすが分かるように、早送りを弱めている' : '時間の早さ');
      sc.classList.toggle('held', !!held);
      $('heldTxt').classList.toggle('hidden', !held);
      if (held) $('heldTxt').textContent = `${held.text}・押すと×${s.timeScale}`;
      // 体
      const tp = thirstPct(p);
      setBar('hp', p.hp, 50, 25, `体力 ${Math.round(p.hp)}`);
      setBar('breath', 100 - p.breath, 40, 15, `息切れ ${Math.round(p.breath)}%`);
      setBar('fatigue', 100 - p.fatigue, 40, 15, `疲労 ${Math.round(p.fatigue)}%`);
      setBar('water', 100 - tp * 20, 60, 30, `水分 ${tp.toFixed(1)}% 不足`);
      setBar('energy', (p.energy / ENERGY_MAX) * 100, 35, 18, `エネルギー ${Math.round(p.energy)} kcal`);
      setBar('core', ((p.core - 33) / 4) * 100, 55, 30, `体温 ${p.core.toFixed(1)}℃`);
      const chips: [string, string][] = [...bodyNotes(p), ...((p.snowEye ?? 0) > 50 ? ['雪目'] : []), ...((p.sunburn ?? 0) > 45 ? ['日焼け'] : []), ...legNotes(s)].map((n) => [n, /脱水|低体温|シャリバテ|高山病|熱中症/.test(n) ? '' : 'w']);
      if (p.gasp > 0) chips.unshift(['息切れで休止', '']);
      if (p.bleeding > 0) chips.unshift(['出血', '']);
      if (p.fracture === 1) chips.unshift([p.broken === 'arm' ? '腕を骨折' : '足を骨折', '']);
      if ((p.hurt?.ankle ?? 0) > 0.15) chips.unshift(['ねんざ', 'w']);
      if ((p.hurt?.head ?? 0) > 0.15) chips.unshift(['頭のけが', '']);
      if (s.off.avy >= 2) chips.push(['雪崩注意', s.off.avy > 2 ? '' : 'w']);
      if (p.lost) chips.unshift(['道迷い', '']);
      if (s.light < 0.3 && !p.lampOn && !s.inside) chips.push(['暗い', 'w']);
      if (p.wet > 0.4) chips.push(['濡れ', 'w']);
      if (s.rescue) chips.push([`救助まで約${Math.ceil(s.rescue.eta / 60)}分`, 'i']);
      if (s.zone) chips.unshift([`${s.zone.name}${s.zone.level === 2 ? '（🪖必携）' : '（🪖推奨）'}`, s.zone.level === 2 && !p.helmetOn ? '' : 'i']);
      $('chips').innerHTML = chips.slice(0, 4).map(([t, c]) => `<span class="${c}">${esc(t)}</span>`).join('');
      // 地図
      miniT -= dt;
      if (miniT <= 0) {
        miniT = 0.25;
        const W = mini.width;
        mctx.clearRect(0, 0, W, W);
        const mode = miniMode(s, comfort.nogps);
        if (mode === 'compass') drawCompass(mctx, W, bearingOf(p.heading));
        else if (mode === 'none') drawNoFix(mctx, W, has(s.gear, 'phone') ? '電池切れ' : 'スマホなし');
        else drawMap(mctx, s, W, W, p.x, p.z, 3.2, { trails: canSeeMap(s), labels: false, round: true });
      }
      // 次の目的地
      const r = s.route;
      let goal = '';
      if (r && !s.freeRoam) {
        // まだ立っていない山頂は、すぐ先（ハシゴの上など点が細かい所）でも次の目的地にする
        const k = r.stopIdx.findIndex((ix, i) => ix > s.routeIdx + 2 || (ix >= s.routeIdx && r.stops[i].kind === 'peak' && !s.stats.summits.includes(r.stops[i].name)));
        if (k >= 0) {
          const stop = r.stops[k];
          const rem = r.pts[r.stopIdx[k]].s - r.pts[Math.min(s.routeIdx, r.pts.length - 1)].s;
          const dy = r.pts[r.stopIdx[k]].y - p.y;
          const hrs = (rem / r.length) * r.hours * (r.hours > 0 ? 1 : 0);
          // 現在地を出さないときは、残りの距離や時間も出さない（自分で地図から読む）
          goal = comfort.nogps && has(s.gear, 'map') ? `▶ 次は ${stop.name}（地図とコンパスで）` : `▶ ${stop.name}まで ${(rem / 1000).toFixed(1)} km・${dy >= 0 ? '↑' : '↓'}${Math.abs(Math.round(dy))} m・歩く時間 約${hm(Math.max(0.05, hrs))}`;
        }
      }
      const lead = goal && s.ghost ? ghostLead(s) : null;
      const tn = s.app.turn, tl = tn && tn.state === 'wait' && tn.at - s.hours < 1 ? `⏱ あと ${Math.max(0, Math.round((tn.at - s.hours) * 60))}分・` : tn?.state === 'due' ? '⏱ 時刻切れ：引き返す・' : '';
      $('goal').textContent = tl + goal + (lead === null ? '' : `・👤 ${leadText(lead)}`);
      // 仲間
      $('party').innerHTML = s.party.map((m) => {
        const v = Math.min(m.hp, 100 - m.fatigue, 100 - m.breath);
        const col = v < 25 ? 'var(--bad)' : v < 45 ? 'var(--warn)' : 'var(--good)';
        return `<div class="pm"><b style="background:#${m.color.toString(16).padStart(6, '0')}"></b>${esc(m.name)}<div class="track"><span style="width:${clamp(v, 0, 100)}%;background:${col}"></span></div></div>`;
      }).join('');
      // ボタン
      const auto = $('aAuto');
      auto.classList.toggle('on', s.auto);
      auto.innerHTML = s.auto ? '<b>⏸</b><small>止まる</small>' : '<b>▶</b><small>自動で歩く</small>';
      $('aRest').classList.toggle('on', p.mode === 'rest');
      ($('aPace').querySelector('small') as HTMLElement).textContent = PACE[p.pace].label;
      ($('aPace').querySelector('b') as HTMLElement).textContent = p.pace === 'slow' ? '🐢' : p.pace === 'fast' ? '🏃' : '🚶';
      ($('aEat') as HTMLButtonElement).disabled = s.gear.n.snack <= 0 && s.gear.n.meal <= 0;
      ($('aDrink') as HTMLButtonElement).disabled = s.gear.n.water <= 0;
      {
        const b = $('aHut'), q = s.inside && ROOMS[s.inside.room].spots.find((k) => k.id === s.inside!.near), html = s.inside ? (q ? `<b>${q.icon}</b><small>${q.id === 'window' ? '外を見る' : q.id === 'hall' ? '廊下' : q.id === 'post' ? '登山届' : q.id === 'packs' ? 'ザック' : esc(q.name)}</small>` : '<b>🏠</b><small>小屋の中</small>') : '<b>🏠</b><small>小屋</small>';
        if (b.dataset.h !== html) { b.dataset.h = html; b.innerHTML = html; }
        b.classList.toggle('hidden', !s.atHut);
        if (s.inside && !sheetKind) b.classList.toggle('glow', !!q);
      }
      if (!s.atHut || sheetKind === 'hut') $('aHut').classList.remove('glow');
      // 1：滑落の板が出ているあいだは、大きな知らせを出さない（重なって読めないので。下の知らせには残る）
      document.body.classList.toggle('qteOn', p.mode === 'slide');
      // 3：縦画面で、体のようすの札（ヘルメットの区間など）が増えたら、目的地の帯をその下へ
      layoutT += dt;
      if (layoutT > 0.3) {
        layoutT = 0;
        const g = $('goal');
        g.style.top = '';
        if (portrait.matches && g.textContent) {
          const v = $('vitals').getBoundingClientRect(), r = g.getBoundingClientRect();
          if (r.left < v.right && r.top < v.bottom + 4) g.style.top = `${Math.round(v.bottom + 6)}px`;
        }
      }
      // ヘルメットと帽子のかぶり替え（必携の区間でかぶっていないと光る）
      const hb = $('aHelmet');
      hb.classList.toggle('hidden', !has(s.gear, 'helmet'));
      hb.classList.toggle('on', p.helmetOn);
      hb.classList.toggle('glow', !!s.zone && !p.helmetOn);
      hb.classList.toggle('need', s.zone?.level === 2 && !p.helmetOn);
      // ボタンには「押すと何が起きるか」を書く
      hb.innerHTML = `<b>🪖</b><small>${p.helmetOn ? '脱ぐ' : 'かぶる'}</small>`;
      hb.title = p.helmetOn ? 'ヘルメットを脱ぐ' : 'ヘルメットをかぶる';
      hb.dataset.name = hb.title;
      // 大きなボタンのまわりの「いま要る物」（0.25 秒ごと）
      clockT += dt;
      quickT += dt;
      if (quickT > 0.25) { quickT = 0; layoutQuick(s); }
      // 動物が近い：追い払う道具を出す
      const th = p.mode === 'walk' || p.mode === 'rest' ? threatNear(s, 45) : null;
      const rp = $('repel');
      rp.classList.toggle('hidden', !th);
      // 実際の対処のカード：クマが離れて落ち着いてから、1 回の山行で 1 度
      $('bearCard').classList.toggle('hidden', !(s.bear.card === 1 && s.bear.away > 3 && !s.bear.act && !sheetKind && p.mode !== 'dead' && p.mode !== 'rescued' && p.mode !== 'goal' && !s.sandbox));
      if (th) {
        const d = Math.hypot(th.x - p.x, th.z - p.z);
        const ws = weaponsReady(s);
        const B = s.bear, bear = th.kind === 'bear' && !!bearNear(s, 90);
        const key = `${bear ? `${B.act}${B.round}${B.cue}${d < 6}` : ''}|${th.id}|${th.state}|${ws.map((w) => w.id).join(',')}|${s.gear.sprayLeft}|${s.gear.n.firecracker}|${s.gear.shotsLeft}`;
        $('repelTitle').innerHTML = `${th.kind === 'bear' ? '🐻' : th.kind === 'inoshishi' ? '🐗' : '🐒'} ${esc(ANIMAL_NAME[th.kind])}が${th.state === 'charge' ? '突進してくる！' : th.state === 'approach' ? '近づいてくる' : 'いる'}<small>${Math.round(d)} m</small>`;
        if (bear && B.act === 'fight') $('repelTitle').innerHTML = `🐻 ${esc(CUES[B.cue].text)}！<small>${B.round}/3・あと ${Math.max(0, B.left).toFixed(1)} 秒</small>`;
        rp.classList.toggle('fight', bear && B.act === 'fight');
        rp.classList.toggle('danger', th.state === 'charge');
        if (key !== repelKey) {
          repelKey = key;
          const bb = $('bearBtns');
          bb.innerHTML = '';
          if (bear) {
            const add = (t: string, a: string, on = false) => { const e = document.createElement('button'); e.textContent = t; e.className = on ? 'on' : ''; e.addEventListener('click', () => o.act(`bear:${a}`)); bb.append(e); };
            if (B.act === 'fight') for (const m of MOVES) add(`${m.icon} ${m.name}`, `move:${m.id}`);
            else {
              add('ゆっくり下がる', 'back', B.act === 'back');
              add('隠れる', 'hide', B.act === 'hide');
              if (d < 6) add('押し返す', 'fight');
              add('防御姿勢', 'guard', B.act === 'guard');
            }
          }
          const btns = $('repelBtns');
          btns.innerHTML = '';
          const icon: Record<string, string> = { spray: '🧯', rifle: '🔫', firecracker: '🧨', whistle: '📯', nata: '🔪', poles: '🦯', shout: '📣' };
          for (const w of ws) {
            const b = document.createElement('button');
            const left = w.id === 'spray' ? `残り${s.gear.sprayLeft}` : w.id === 'firecracker' ? `残り${s.gear.n.firecracker}` : w.id === 'rifle' ? `残り${s.gear.shotsLeft}` : '';
            const far = d > w.range;
            b.className = far ? 'far' : '';
            b.innerHTML = `<b>${icon[w.id] ?? '❗'}</b><span>${esc(w.name)}</span><small>${far ? `届かない（${w.range} m）` : left || `${w.range} m まで`}</small>`;
            b.addEventListener('click', () => o.act(`repel:${w.id}`));
            btns.appendChild(b);
          }
        }
      } else repelKey = '';
      // 困っている人が近い：声をかける
      const hn = th || sheetKind ? null : helpTarget(s, 9);
      $('help').classList.toggle('hidden', !hn);
      document.body.classList.toggle('helping', !!hn);
      if (hn) {
        const d = troubleDef(hn.trouble!), key = `${hn.id}|${d.options.map((q) => q.need?.(s) ?? '').join('|')}`;
        if (key !== helpKey) {
          helpKey = key;
          $('helpTitle').innerHTML = `<b>🙋 ${esc(d.sees)}</b><br><q>${esc(d.says)}</q>`;
          const box = $('helpBtns');
          box.innerHTML = '';
          for (const q of d.options) {
            const no = q.need?.(s) ?? null, b = document.createElement('button');
            b.innerHTML = `${esc(q.label)}<small>${esc(no ?? q.sub)}</small>`;
            b.disabled = !!no;
            b.addEventListener('click', () => o.act(`help:${q.id}`));
            box.appendChild(b);
          }
        }
      } else helpKey = '';
      // 救助の電話：場所を伝える
      const ask = !!s.rescue && !s.rescue.told && !th && !sheetKind;
      if (ask !== !$('tell').classList.contains('hidden')) {
        $('tell').classList.toggle('hidden', !ask);
        const box = $('tellBtns');
        box.innerHTML = '';
        if (ask) for (const q of tellings(s)) {
          const b = document.createElement('button');
          b.innerHTML = `${esc(q.label)}<small>「${esc(q.text)}」</small>`;
          b.addEventListener('click', () => o.act(`tell:${q.id}`));
          box.append(b);
        }
      }
      offCard.update(s);
      // 突風：かがむ
      const gu = gustOn(s);
      $('gust').classList.toggle('hidden', !gu);
      if (gu) { const on = s.wind.brace > 0; $('gustBtn').classList.toggle('on', on); $('gust').firstElementChild!.textContent = (s.wind.gust?.t ?? 0) < GUST.warn ? '💨 突風が来ます' : '💨 突風！'; $('gustBtn').innerHTML = on ? '<b>かがんでいます</b>' : `<b>かがむ${touchUi ? '' : '（Space）'}</b>`; }
      // できごと
      const last = s.log.slice(-2);
      const tk = last.map((l) => l.level + l.text).join('\n');
      if (tk !== tickerKey) {
        // 2 つ並べて 3 行に収まらなければ、いちばん新しい 1 つだけにする（新しい知らせを途中で切らない）
        tickerKey = tk;
        const el = $('ticker');
        const html = (ls: typeof last) => ls.map((l) => `<div class="${l.level}">${esc(l.text)}</div>`).join('');
        el.classList.remove('long');
        el.innerHTML = html(last);
        if (last.length > 1 && el.scrollHeight > el.clientHeight + 1) el.innerHTML = html(last.slice(-1));
        if (el.scrollHeight > el.clientHeight + 1) el.classList.add('long');
        // 画面に出ていない間は測れないので、出てからもう一度
        if (!el.clientHeight) tickerKey = '';
      }
      // 滑落
      const q = $('qte');
      if (p.mode === 'slide' && p.slide) {
        q.classList.remove('hidden');
        const qt = p.slide.qte;
        ($('qteNeedle') as HTMLElement).style.left = `calc(${qt.needle * 100}% - 2px)`;
        const win = $('qteWin') as HTMLElement;
        win.style.left = `${(qt.center - qt.width / 2) * 100}%`;
        win.style.width = `${qt.width * 100}%`;
        $('qteTitle').textContent = qt.tool === 'axe' ? '滑落！ ピッケルを打ち込め' : '滑落！ 岩をつかめ';
        $('qteSub').textContent = qt.last === 'miss' ? '外した！ もう一度' : '針が緑に入った瞬間に押す（スペースキーでも）';
      } else q.classList.add('hidden');
      // 画面の赤み
      vignT = Math.max(0, vignT - dt);
      const vg = Math.max(vignT, p.hp < 30 ? (30 - p.hp) / 40 : 0);
      ($('vignette') as HTMLElement).style.opacity = String(clamp(vg, 0, 0.9));
      bannerT -= dt;
      bannerShown += dt;
      // 待っているお知らせがあれば、いまのものは短めに切り上げて次へ
      if (bannerQ.length && bannerShown >= BANNER_MIN && bannerT > 0.6) bannerT = Math.min(bannerT, 0.6);
      if (bannerT <= 0) {
        const nx = bannerQ.shift();
        if (nx) showBanner(nx.text, nx.level, Math.max(BANNER_MIN, nx.dur * (bannerQ.length ? 0.7 : 1)));
        else { $('banner').classList.remove('on'); bannerText = ''; }
      }
      // 開いている板の数字を更新
      sheetT -= dt;
      if (sheetKind && sheetT <= 0 && sheetKind !== 'map' && sheetKind !== 'menu' && sheetKind !== 'guide') {
        sheetT = 2;
        const active = document.activeElement;
        if (!(active instanceof HTMLSelectElement)) renderSheet(s);
      }
    },
    event(e, s) {
      if (e.type === 'banner') banner(e.text, e.level, e.dur);
      else if (e.type === 'hit') {
        vignT = e.head ? 0.9 : 0.5;
        const f = $('flash') as HTMLElement;
        f.style.opacity = '0.35';
        setTimeout(() => { f.style.opacity = '0'; }, 90);
      } else if (e.type === 'sleep') {
        closeSheet();
        sleepModal(e.report);
      } else if (e.type === 'summit') {
        summitT = clockT;
        banner(`${e.name} 山頂（${Math.round(e.y)} m）`, 'good', 3.5);
      } else if (e.type === 'arrive') {
        const pl = s.terrain.places.find((q) => q.id === e.placeId);
        // 山小屋に着いたら「小屋」を光らせる（登山口の駅や駐車場では光らせない）
        if (pl?.hut && pl.kind === 'hut' && !sheetKind) $('aHut').classList.add('glow');
      }
    },
    openSheet,
    closeSheet,
    spotAct,
    sheetOpen: () => !!sheetKind,
    sheet: () => sheetKind,
    modalOpen: () => !modal.classList.contains('hidden'),
  };
  return api;
}
