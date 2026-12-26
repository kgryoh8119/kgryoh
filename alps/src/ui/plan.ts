// 山行の計画（季節・コース・人数・泊まり方・出発時刻・遊び方）と、パッキング（身につける物・何をいくつ持つか）。
// コースはいつも登山口から始まり、下山口で終わる。山頂は途中の目標
import { HUT_DAY } from '../sim/hutday.ts';
import { planSheet } from '../sim/plansheet.ts';
import type { Prep } from '../sim/app.ts';
import { packsTent } from '../sim/camp.ts';
import { dayOfYear, fallsOf, SEASON_ORDER, fallOfDate, sunTimes, withDate, withFall, type Fall, type SeasonId } from '../sim/season.ts';
import { clockOf, escapes, hutsOnRoute, lodgesOnRoute, shutOnRoute, suggestHuts, suggestTurn } from '../sim/safety.ts';
import { OPEN_NOTE, closedText } from '../sim/hutopen.ts';
import { snowRatio, snowRoute, standardFor } from '../sim/stdtime.ts';
import { FUJI_RULE, fujiEntry } from '../sim/fujirules.ts';
import { REGIONS, regionById, seasonOf, type RegionId } from '../sim/regions.ts';
import { hm, type Route } from '../sim/route.ts';
import { planOpen, shutWhy } from '../sim/closure.ts';
import { recommendForRoute, supplyNeed, type SupplyNeed } from '../sim/supply.ts';
import { decodeWxTable, WX_CREDIT, WX_URL, wxDate, wxOn, wxRange, type RealWx, type WxTable } from '../sim/realwx.ts';
import { fetchBytes } from '../sim/data.ts';
import { jst, seasonOfDate } from '../sim/gpx.ts';
import { fitTrack, type Ghost, type TrackFit } from '../sim/ghost.ts';
import { addPhotos, importGpx, loadTracks, removeTrack, trackById, type Track } from './tracks.ts';
import { isDay, loadMemories, recall, removeMemory, saveMemory, type Memory } from './memories.ts';
import { profileEl } from './profile.ts';
import { drawPlanSheet } from './plansheet.ts';
import { courseById, courseLevel, coursesOf, peakDef, regionOfCourse, seasonPlan, type Course } from '../sim/mountains.ts';
import {
  ITEMS, ITEM_CATS, WEAPONS, STAY_LABEL, packCheck, packLimitFor, packingKg, packingLiters, recommendPacking,
  type Packing, type StayStyle, type ItemId,
} from '../sim/gear.ts';
import type { FitnessId, Fitness } from '../sim/body.ts';
import { PLAY_MODES, type PlayMode } from '../sim/state.ts';
import { WEATHER, type WeatherKind } from '../sim/weather.ts';
import { ropeShut, wayFor, waysTo, type WayDay, type WayId } from '../sim/access.ts';
import { FC_ADVICE, REAL_ADVICE, planForecast, type FcDay } from '../sim/forecast.ts';
import { placeByName, type Terrain, type Place } from '../sim/terrain.ts';
import { routeHelmetLevel } from '../sim/zones.ts';
import { DAY_LABEL, DOW, dayOf, picksOf, tentFullAt, weekOf, weekOfDate, type DayPick } from '../sim/crowd.ts';
import { tripEvent, type TripEvent } from '../sim/spell.ts';
import { courseLock as careerLock, levelOf, levelTitle, CUSTOM_LEVEL, type CareerSave } from '../sim/career.ts';
import {
  WEARS, COLORS, WEAPON_SHOP, SLOT_LABEL, fitPack, packByLiters, selKgAdj, unlockReason, wearDef, type Locker, type Sel, type Slot,
} from '../sim/wardrobe.ts';

export interface Plan {
  /** 自分で決めるコースの山域（決まったコースは、コースから分かる）。なければ北アルプス */
  region?: RegionId;
  season: SeasonId;
  /** 秋の日付（山域ごと。season.ts の fallsOf） */
  fall?: Fall;
  /** 出発する日：平日・週末・連休（crowd.ts。なければ暦どおり） */
  dayPick?: DayPick;
  course: string;
  /** 自分の山行記録（GPX）で歩く：記録の番号と、道に当てはめた結果（コースは custom） */
  track?: { id: string; stops: string[]; peaks: string[] };
  /** 自分で決めるコース：登山口・目指す所（山頂・小屋）・下山口 */
  from: string;
  via: string;
  to: string;
  party: number;
  fitness: FitnessId;
  stay: StayStyle;
  nights: number;
  startHour: number;
  play: PlayMode;
  weather: WeatherKind | 'auto';
  hazard: 0 | 1 | 2;
  packing: Packing;
  pack: number;
  /** 出発前に済ませたこと（登山計画書・地図・家族） */
  prep?: Prep;
  /** 予約する小屋（夜ごと。null はその夜は予約しない）。決めていなければ、おすすめの小屋 */
  huts?: (string | null)[];
  /** 引き返す時刻（初日の 0 時からの時間）。null は決めない。決めていなければ、勧める時刻 */
  turn?: number | null;
  /** 天気のもとになる数。計画で見た予報が、出発してからの天気につながる */
  wx?: number;
  /** 本物の天気（その日の 1 時間ごとの値）。日付と天気はこれに合わせる */
  real?: RealWx;
  /** 歩いた日（YYYY-MM-DD。思い出の山行）。季節・日の出・月・曜日をその日に合わせる。天気は weather のまま */
  day?: string;
  /** 登山口までの乗り物。決めていなければ、出発時刻に間に合ういちばん安い物 */
  way?: WayId;
}

const NAKA = '中房温泉（燕岳登山口）';

export function defaultPlan(): Plan {
  const rec = recommendPacking('summer', 'day', 0);
  return {
    season: 'summer', course: 'enzan', from: NAKA, via: '燕岳', to: NAKA, party: 1, fitness: 'normal', stay: 'day', nights: 0,
    startHour: 5, play: 'real', weather: 'auto', hazard: 1, packing: rec.packing, pack: rec.pack,
  };
}

/** 秋の日付を選べるのは北アルプスの秋だけ */
/** 本物の天気の日付（なければ季節の決まった日付） */
const theDay = (p: Plan) => p.real?.date ?? p.day;
const onDate = (p: Plan) => { const q = theDay(p); if (!q) return undefined; const { m, d } = wxDate(q); return { month: m, day: d }; };
export const fallOf = (p: Plan): Fall | undefined => (p.season === 'autumn' ? p.fall : undefined);

/** 計画の山域 */
export const planRegion = (p: Plan): RegionId => (p.course === 'custom' ? p.region ?? 'alps' : regionOfCourse(p.course));

export function planStops(p: Plan): string[] {
  if (p.course === 'custom' && p.track) return p.track.stops;
  if (p.course === 'custom') return p.via ? [p.from, p.via, p.to] : [p.from, p.to];
  return (courseById(p.course) ?? courseById('enzan')!).stops;
}

/** 目指す山頂（ここに立って下山口まで下りると完登） */
export function planTargets(p: Plan, t?: Terrain | null): string[] {
  if (p.course !== 'custom') return courseById(p.course)?.summits ?? [];
  if (p.track) return p.track.peaks;
  const v = p.via && t ? placeByName(t, p.via) : null;
  return v?.kind === 'peak' || (!t && p.via && peakDef(p.via)) ? [p.via] : [];
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hhmm = (h: number) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
const yen = (n: number) => `${Math.round(n).toLocaleString()} 円`;
const short = (n: string) => n.replace(/（.*?）/g, '');
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
export const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

/** 予約と引き返す時刻：計画で決めたもの（決めていなければ、おすすめ） */
export interface Safety { book: (string | null)[]; turn: { place: string; at: number } | null; suggest: { place: string; at: number } | null }

export interface PlanUi {
  plan: Plan;
  showPlan(): void;
  showPack(): void;
  setTerrain(t: Terrain): void;
  /** 予約した小屋と、引き返す時刻（決めていない所はおすすめ） */
  safetyOf(p: Plan): Safety;
  /** 出発の日（乗り物の時刻と待ち時間に使う） */
  dayOfPlan(p: Plan): WayDay;
  /** 台風・大雨のあとのできごと（spell.ts） */
  eventOf(p: Plan): TripEvent | null;
  /** 自分の記録で歩くとき：道と、あの日の自分 */
  trackOf(p: Plan): { route: Route; ghost: Ghost } | undefined;
  /** いまの計画の水・行動食の目安 */
  need(): SupplyNeed | null;
}

/** 計画の画面に出す主人公 */
export interface Who { icon: string; name: string; note: string; fit: Fitness; charaId: string }

export function createPlanUi(opts: {
  onGo: (p: Plan) => void;
  /** けがをせず、自動で歩いて眺める */
  onWatch: (p: Plan) => void;
  onScreen: (id: string) => void;
  who: () => Who;
  /** 所持金（円） */
  money: () => number;
  career: () => CareerSave;
  locker: () => Locker;
  sel: () => Sel;
  commit: () => void;
  onShop: () => void;
  onBook: () => void;
  /** 山域の地形を読み込む（終わったら setTerrain が呼ばれる）。失敗したら例外 */
  onRegion: (id: RegionId) => Promise<void>;
  /** 荒れる予報を見て、出発を 1 日のばした。知らせの文を返す */
  onWait: () => string;
  /** 予習のまとめ（1 枚の紙）を開く */
  onSheet: (c: HTMLCanvasElement) => void;
}): PlanUi {
  let plan = defaultPlan();
  let terrain: Terrain | null = null;
  let packTouched = false;
  const body = document.getElementById('planBody')!;
  const packBody = document.getElementById('packBody')!;
  const packTabs = document.getElementById('packTabs')!;
  /**
   * パッキング画面のタブ：おまかせ（おすすめの持ち物とその理由）・自分で選ぶ（持ち物の一覧・詳しい人向け）・見た目。
   * 標準はおまかせ。自分で選ぶを使った人には、次からもそれを開く
   */
  let packTab: 'auto' | 'gear' | 'look' = (() => { try { return localStorage.getItem('alps-packtab') === 'gear' ? 'gear' : 'auto'; } catch { return 'auto'; } })();
  const setPackTab = (k: 'auto' | 'gear' | 'look') => {
    packTab = k;
    if (k !== 'look') { try { localStorage.setItem('alps-packtab', k); } catch { /* 保存できない */ } }
  };
  /** 計画の「くわしい設定」を開いているか（詳しい人向け） */
  let planPro = (() => { try { return localStorage.getItem('alps-planpro') === '1'; } catch { return false; } })();
  const meter = document.getElementById('packMeter')!;
  const routeCache = new Map<string, Route | null>();

  /** 選んでいる山域。地形の読み込みが終わるまでは terrain と違う */
  let region: RegionId = 'alps';
  let regionMsg = '';
  const regionReady = () => !!terrain && terrain.region.id === region;
  const season = () => withDate(withFall(seasonOf(regionById(region), plan.season), fallOf(plan), region), onDate(plan));

  /** 決めた日付（本物の天気・思い出の日）をやめて、季節の日付に戻す */
  const noDate = () => { plan.real = undefined; plan.day = undefined; memId = ''; };

  /** 山域を選ぶ：その山域の地形を読み込み、コースを選び直す */
  function pickRegion(id: RegionId) {
    if (id === region && regionReady()) return;
    region = id;
    plan.region = id;
    plan.track = undefined; plan.fall = undefined; noDate();
    if (planRegion(plan) !== id || plan.course === 'custom') {
      const c = coursesOf(id)[0], def = id === 'alps' ? courseById(defaultPlan().course)! : c;
      plan.course = def.id;
      plan.from = def.stops[0]; plan.to = def.stops[def.stops.length - 1]; plan.via = def.summits[0] ?? '';
      applyCoursePlan(def);
    }
    regionMsg = '地形を読み込み中…';
    render();
    if (regionReady()) { regionMsg = ''; if (!packTouched) resetPacking(); render(); return; }
    opts.onRegion(id).then(() => { if (region !== id) return; regionMsg = ''; render(); }, () => {
      if (region !== id) return;
      regionMsg = '⚠ 地形を読み込めませんでした。通信を確かめて、もう一度山域を選んでください';
      render();
    });
  }

  /** 地点の名前の並びから、ルート（コースタイムつき）を引く。結果は覚えておく */
  function routeOf(stops: string[], season = plan.season): Route | null {
    if (!terrain || !regionReady()) return null;
    const on = dayOfPlan({ ...plan, season }), key = `${season}|${on.month}/${on.day}|${stops.join('>')}`;
    let r = routeCache.get(key);
    if (r === undefined) {
      const pl = stops.map((n) => placeByName(terrain!, n)).filter((q): q is Place => !!q);
      r = pl.length >= 2 && pl.length === stops.length ? planOpen(terrain, pl, on) : null;
      if (r) r = snowRoute(terrain, standardFor(r, terrain.region.id), seasonOf(terrain.region, season));
      routeCache.set(key, r);
    }
    return r;
  }

  /** 冬に立入禁止になる所へ行く計画の、理由 */
  const shutText = (): string | null => (terrain && regionReady() && region === 'kisokoma' ? shutWhy(terrain, planStops(plan).map((n) => placeByName(terrain!, n)).filter((q): q is Place => !!q), dayOfPlan(plan)) : null);
  /** 今の計画の道（自分の記録なら、記録を当てはめた道） */
  const curRoute = (): Route | null => (plan.course === 'custom' && plan.track ? fitOf(plan.track.id)?.route ?? null : routeOf(planStops(plan)));
  const fits = new Map<string, TrackFit | { why: string }>();
  let trackMsg = '';
  function fitRaw(id: string) {
    const tr = trackById(id);
    if (!tr || !terrain || !regionReady() || terrain.region.id !== tr.region) return null;
    let f = fits.get(id);
    if (!f) fits.set(id, f = fitTrack(terrain, tr.gpx));
    return f;
  }
  const fitOf = (id: string): TrackFit | null => { const f = fitRaw(id); return f && 'route' in f ? f : null; };

  /** 記録を選ぶ：山域を開き、道・季節・出発時刻・泊数を記録に合わせる */
  function pickTrack(tr: Track) {
    const use = () => {
      const f = fitRaw(tr.id);
      if (!f) return;
      if ('why' in f) { trackMsg = `⚠ ${f.why}`; render(); return; }
      plan.course = 'custom'; plan.region = tr.region;
      plan.track = { id: tr.id, stops: f.route.stops.map((q) => q.name), peaks: f.peaks };
      const t0 = tr.gpx.pts[0][3];
      if (t0 !== null) { const j = jst(t0); plan.season = seasonOfDate(j.m, j.d, tr.region); }
      plan.startHour = f.startHour; plan.nights = Math.min(4, f.nights); plan.stay = f.nights ? 'hut' : 'day';
      if (!packTouched) resetPacking();
      trackMsg = '';
      render();
    };
    if (region === tr.region && regionReady()) { use(); return; }
    trackMsg = '地形を読み込み中…';
    region = tr.region;
    plan.region = tr.region; plan.fall = undefined; noDate(); plan.course = coursesOf(tr.region)[0].id; plan.track = undefined;
    render();
    opts.onRegion(tr.region).then(() => { if (region === tr.region) use(); }, () => { trackMsg = '⚠ 地形を読み込めませんでした。通信を確かめて、もう一度選んでください'; render(); });
  }

  function trackSection(): HTMLElement {
    const list = loadTracks(), cur = plan.course === 'custom' ? plan.track?.id : undefined;
    const cards = list.map((tr) => {
      const t0 = tr.gpx.pts[0][3], j = t0 !== null ? jst(t0) : null, ph = tr.spots.filter((q) => q.photo).length;
      return opt(`<b>${esc(tr.gpx.name)}</b><small>${j ? `${j.y}年${j.m}月${j.d}日` : '時刻のない記録'}・${esc(regionById(tr.region).name)}${ph ? `・写真 ${ph} 枚` : ''}</small>`, cur === tr.id, () => pickTrack(tr));
    });
    const sec = section('自分の山行記録で歩き直す', ...(cards.length ? [grid(true, ...cards)] : []));
    const row = document.createElement('div');
    row.className = 'btnRow trackRow';
    const file = (label: string, accept: string, many: boolean, on: (fs: File[]) => void) => {
      const l = document.createElement('label'), i = document.createElement('input');
      l.className = 'file'; i.type = 'file'; i.multiple = many;
      if (accept) i.accept = accept;
      i.addEventListener('change', () => { const fs = [...(i.files ?? [])]; if (fs.length) on(fs); });
      l.append(i, label);
      row.appendChild(l);
    };
    // iPhone は拡張子 .gpx を知らないことがあり、しぼると選べなくなるので、種類はしぼらない
    file('📂 GPX ファイルを読み込む', '', false, (fs) => { void importGpx(fs[0]).then((r) => {
      if (!r.ok) { trackMsg = `⚠ ${r.why}`; render(); return; }
      pickTrack(r.track);
      if (!r.kept) { trackMsg = 'この端末には残せないため、画面を閉じるまで使えます'; render(); }
    }); });
    const tr = cur ? trackById(cur) : null;
    if (tr) {
      file('🖼 その日の写真を足す', 'image/*', true, (fs) => {
        trackMsg = '写真を読み込み中…'; render();
        void addPhotos(tr, fs).then((r) => {
          trackMsg = `写真を ${r.added} 枚、撮った場所に置きました${r.noPlace ? `（${r.noPlace} 枚は、撮った場所も時刻も分からないため置けません）` : ''}${r.failed ? `（${r.failed} 枚は読めませんでした）` : ''}`;
          render();
        });
      });
      const del = document.createElement('button');
      del.textContent = '🗑 この記録を消す';
      let sure = false;
      del.addEventListener('click', () => {
        if (!sure) { sure = true; del.textContent = 'もう一度押すと、記録と写真を消します'; return; }
        removeTrack(tr.id); fits.delete(tr.id);
        plan.track = undefined; plan.course = coursesOf(region)[0].id; trackMsg = '記録を消しました'; render();
      });
      row.appendChild(del);
      const f = fitOf(tr.id);
      if (f) sec.insertAdjacentHTML('beforeend', `<div class="sum">${esc(short(f.route.stops[0].name))} → ${esc((f.peaks.length ? f.peaks : ['（山頂なし）']).map(short).join('・'))} → ${esc(short(f.route.stops[f.route.stops.length - 1].name))}<br>
        ${(f.route.length / 1000).toFixed(1)} km・登り ${Math.round(f.route.up)} m・コースタイム 約${hm(f.route.hours)}・ゲームの道と重なる割合 ${Math.round(f.onTrail * 100)}%
        ${f.joined.start || f.joined.end ? `<br>${f.joined.start && f.joined.end ? '登山口までと下山口まで' : f.joined.start ? '登山口まで' : '下山口まで'}は、記録にないので道をつなぎました。` : ''}
        <br>${f.ghost.noTime ? '時刻のない記録なので、「あの日の自分」はコースタイムで歩きます。' : '半透明の「あの日の自分」が、記録の時刻どおりに歩きます。'}</div>`);
    }
    sec.appendChild(row);
    sec.insertAdjacentHTML('beforeend', `${trackMsg ? `<p class="note">${esc(trackMsg)}</p>` : ''}<p class="note">記録と写真は、この端末の中だけに置き、どこにも送りません。</p>`);
    return sec;
  }

  /** 思い出の山行（9 章）：日付・コース・泊まった小屋・天気を残し、同じ条件で歩き直す */
  let memId = '', memMsg = '', memOpen = false;
  const memForm = { day: '', title: '', note: '' };
  function toDay(day: string) {
    const { m, d } = wxDate(day);
    plan.season = seasonOfDate(m, d, planRegion(plan));
    if (plan.season === 'autumn') plan.fall = fallOfDate(m, d, planRegion(plan));
    // 前の版の天気のデータ（気象庁の記録でないもの）は使わず、日付だけ残す
    if (plan.real && (plan.real.date !== day || plan.real.src !== 'jma')) plan.real = undefined;
    plan.day = day; plan.dayPick = undefined; plan.turn = undefined;
  }
  function pickMemory(m: Memory) {
    const rid = m.plan.region ?? regionOfCourse(m.plan.course);
    const use = () => {
      if (m.plan.track && !trackById(m.plan.track.id)) { memMsg = '⚠ この思い出で使った山行記録（GPX）が、この端末にありません'; render(); return; }
      recall(plan, m); plan.region = rid; toDay(m.day);
      if (m.plan.track) fitRaw(m.plan.track.id);
      memId = m.id; memMsg = '';
      if (!packTouched) resetPacking();
      render();
    };
    if (region === rid && regionReady()) { use(); return; }
    memMsg = '地形を読み込み中…';
    region = rid; plan.fall = undefined; noDate(); plan.region = rid; plan.track = undefined; plan.course = coursesOf(rid)[0].id;
    render();
    opts.onRegion(rid).then(() => { if (region === rid) use(); }, () => { memMsg = '⚠ 地形を読み込めませんでした。通信を確かめて、もう一度選んでください'; render(); });
  }
  function memorySection(): HTMLElement {
    const list = loadMemories(), cur = list.find((m) => m.id === memId);
    const date = (d: string) => { const { y, m, d: q } = wxDate(d); return `${y}年${m}月${q}日`; };
    const sec = section('📔 思い出の山行', ...(list.length ? [grid(true, ...list.map((m) => opt(
      `<b data-ja>${esc(m.title)}</b><small>${date(m.day)}${m.plan.huts?.some(Boolean) ? `・${esc(m.plan.huts.filter(Boolean).join('・'))}` : ''}</small>${m.note ? `<small data-ja>${esc(m.note)}</small>` : ''}`, m.id === memId, () => pickMemory(m))))] : []));
    const box = document.createElement('details');
    box.className = 'memNew'; box.open = memOpen;
    box.addEventListener('toggle', () => { memOpen = box.open; });
    const n = jst(Date.now()), p2 = (v: number) => String(v).padStart(2, '0');
    box.innerHTML = `<summary>昔登った日を残す</summary>
      <p class="note">上でコース・泊まる小屋・天気を、その日と同じに選んでから、日付を入れて残します。季節・日の出・月の形・曜日もその日に合わせます。</p>
      <div class="memForm"><label>歩いた日<input class="d" type="date" min="1940-01-01" max="${n.y}-${p2(n.m)}-${p2(n.d)}" value="${esc(memForm.day || theDay(plan) || '')}"></label>
      <label>題<input class="t" type="text" maxlength="40" value="${esc(memForm.title)}"></label>
      <label>ひとこと<input class="n" type="text" maxlength="200" value="${esc(memForm.note)}"></label></div>
      <div class="btnRow"><button class="keep">📔 この条件で残す</button></div>`;
    const inp = (c: string) => box.querySelector<HTMLInputElement>(`input.${c}`)!;
    for (const [c, k] of [['d', 'day'], ['t', 'title'], ['n', 'note']] as const) inp(c).addEventListener('input', () => { memForm[k] = inp(c).value; });
    box.querySelector('.keep')!.addEventListener('click', () => {
      const day = inp('d').value;
      if (!isDay(day)) { memMsg = '⚠ 歩いた日を入れてください'; render(); return; }
      plan.huts = safetyOf(plan).book;
      toDay(day);
      const id = `m${Date.now()}`, cs = plan.course === 'custom' ? undefined : courseById(plan.course), stops = planStops(plan);
      const ok = saveMemory(plan, day, memForm.title || (cs ? short(cs.name) : `${short(stops[0])} → ${short(stops.at(-1)!)}`), memForm.note, id);
      memMsg = ok ? '残しました。「出発する」で、その日の条件で歩けます' : 'この端末には残せないため、画面を閉じるまで使えます';
      if (ok) { memId = id; memOpen = false; memForm.title = ''; memForm.note = ''; memForm.day = ''; }
      if (!packTouched) resetPacking();
      render();
    });
    sec.appendChild(box);
    if (cur) {
      const row = document.createElement('div'), del = document.createElement('button');
      row.className = 'btnRow'; del.textContent = '🗑 この思い出を消す';
      let sure = false;
      del.addEventListener('click', () => {
        if (!sure) { sure = true; del.textContent = 'もう一度押すと消します'; return; }
        removeMemory(cur.id); memId = ''; memMsg = ''; render();
      });
      row.appendChild(del); sec.appendChild(row);
    }
    sec.insertAdjacentHTML('beforeend', `${memMsg ? `<p class="note">${esc(memMsg)}</p>` : ''}<p class="note">思い出は、この端末の中だけに置き、どこにも送りません。写真は、山行記録（GPX）を読み込むと、撮った場所に置けます。</p>`);
    return sec;
  }

  function routeSummary(stops: string[]): string {
    if (!terrain || !regionReady()) return '';
    const rt = routeOf(stops);
    return rt ? `${(rt.length / 1000).toFixed(1)} km・登り ${Math.round(rt.up)} m・下り ${Math.round(rt.down)} m・${rt.dryH ? `歩く時間の見込み 約${hm(rt.hours)}（雪で夏の ${snowRatio(rt).toFixed(1)} 倍。踏み跡がある日）` : `コースタイム 約${hm(rt.hours)}`}` : '道が見つからない';
  }

  /** 水と行動食の目安（コースの長さと水を足せる小屋から）。道がわからなければ null */
  function curNeed(): SupplyNeed | null {
    const r = curRoute();
    return r ? supplyNeed(r, season(), plan.nights, !!plan.packing.stove, terrain?.region.id) : null;
  }

  /** 登山口までの乗り物（13-2）。選んだ物に間に合わない出発時刻なら、時刻のほうを合わせる */
  function waySection(): HTMLElement {
    const head = planStops(plan)[0], on = dayOfPlan(plan), ways = waysTo(head, plan.season, on, plan.startHour), cur = wayFor(head, plan.season, plan.startHour, plan.way, on);
    const sec = section(`${short(head)}までの行き方`, grid(ways.length === 1, ...ways.map((w) => opt(
      `<b>${esc(w.name)}</b><small>${w.yen ? `${yen(w.yen)}・` : ''}${w.from ? `${hhmm(w.from)} から歩ける・` : ''}${esc(w.note)}</small>`, w.id === cur.id,
      () => { plan.way = w.id; if (plan.startHour < w.from) { plan.startHour = w.from; plan.turn = undefined; } }))));
    sec.insertAdjacentHTML('beforeend', `<p class="note">${hhmm(plan.startHour + (cur.wait ?? 0))} に歩き出します。値段はゲームの値です。バスの時刻と道路の規制は年ごとに変わるので、本当に行くときは公式の案内で確かめてください。</p>`);
    return sec;
  }

  /** 出発前に読む、稜線の天気予報（13-7） */
  let waitMsg = '';
  function weatherSection(rt: Route): HTMLElement {
    plan.wx ??= Math.floor(Math.random() * 1e6);
    const se = season(), alt = Math.max(...rt.pts.map((q) => q.y)), region = planRegion(plan);
    const days = planForecast({
      season: plan.season, seed: plan.wx, first: plan.weather === 'auto' ? undefined : plan.weather, startHour: plan.startHour,
      area: regionById(region).climate, doy: dayOfYear(se.month, se.day), alt, days: Math.min(3, plan.nights + 1), real: plan.real,
    });
    const row = (q: FcDay) => `<table class="fc"><caption>${days.length > 1 ? `${q.day} 日目` : '当日'}<b class="fc${q.level}">${['おだやか', '注意', '荒れる'][q.level]}</b></caption>
      <tr><th></th>${q.slots.map((s) => `<th>${s.h}時</th>`).join('')}</tr>
      <tr><th>天気</th>${q.slots.map((s) => `<td>${WEATHER[s.kind].icon}<small>${WEATHER[s.kind].label.replace(/（.*/, '')}</small></td>`).join('')}</tr>
      <tr><th>気温</th>${q.slots.map((s) => `<td>${Math.round(s.temp)}℃</td>`).join('')}</tr>
      <tr><th>風</th>${q.slots.map((s) => `<td${s.wind >= 12 ? ' class="hot"' : ''}>${Math.round(s.wind)} m/s</td>`).join('')}</tr>
      <tr><th>体感</th>${q.slots.map((s) => `<td${s.feel <= -20 ? ' class="hot"' : ''}>${Math.round(s.feel)}℃</td>`).join('')}</tr></table>
      ${q.why.length ? `<p class="fcWhy">${q.why.map(esc).join('<br>')}</p>` : ''}`;
    const lv = Math.max(...days.map((q) => q.level)) as 0 | 1 | 2;
    const rd = plan.real && wxDate(plan.real.date);
    const sec = section(rd ? `${rd.y}年${rd.m}月${rd.d}日の本物の天気（稜線・${Math.round(alt / 10) * 10} m）` : `山の天気予報（稜線・${Math.round(alt / 10) * 10} m）`, days.map(row).join(''),
      `<p class="note">${(rd ? REAL_ADVICE : FC_ADVICE)[lv]}<br>${rd ? `出典：${WX_CREDIT}（<a class="wxSrc" href="${WX_URL}" target="_blank" rel="noopener noreferrer">気象庁のページ</a>）。山の上の天気は、ふもとと上空の観測からの推定です。本当の登山の判断には使わないでください。` : 'ゲームの中の予報で、外れることもあります。'}</p>`);
    if (plan.real) { sec.appendChild(realBox(rt)); return sec; }
    const b = document.createElement('button');
    b.textContent = '🗓 今回は見送って、1 日のばす';
    b.addEventListener('click', () => { waitMsg = days[0].level === 2 ? opts.onWait() : '1 日のばしました。'; plan.wx = undefined; render(); });
    const r = document.createElement('div');
    r.className = 'seg'; r.appendChild(b); sec.appendChild(r);
    if (waitMsg) { sec.insertAdjacentHTML('beforeend', `<p class="note">${esc(waitMsg)}</p>`); waitMsg = ''; }
    sec.appendChild(realBox(rt));
    return sec;
  }

  /** 本物の天気で歩く（10-1）：日付を選んで、気象庁の観測の記録（同梱）から、その日の天気を作る */
  let realDay = '', realMsg = '';
  const wxTables = new Map<RegionId, WxTable | 'wait' | 'none'>();
  function realBox(rt: Route): HTMLElement {
    const box = document.createElement('div'), p2 = (v: number) => String(v).padStart(2, '0');
    box.className = 'realWx';
    if (plan.real) {
      const b = document.createElement('button');
      b.textContent = '↩ ゲームの季節の天気に戻す';
      b.addEventListener('click', () => { noDate(); realMsg = ''; render(); });
      const r = document.createElement('div');
      r.className = 'seg'; r.appendChild(b); box.appendChild(r);
      return box;
    }
    const head = `<h4>🌏 本物の天気で歩く</h4>
      <p class="note">気象庁の観測の記録から、実際にあったあの日の天気で歩けます。季節・日の出・月の形もその日に合わせます。</p>`;
    const at = region, table = wxTables.get(at);
    if (!table || typeof table === 'string') {
      box.innerHTML = `${head}<div class="btnRow"><button class="get"${table === 'wait' ? ' disabled' : ''}>${table === 'wait' ? '読み込み中…' : '日付を選ぶ'}</button></div>${table === 'none' ? '<p class="note">⚠ 天気の記録を読み込めませんでした。通信を確かめて、もう一度押してください</p>' : ''}`;
      box.querySelector('.get')!.addEventListener('click', () => {
        wxTables.set(at, 'wait'); render();
        fetchBytes(`data/wx/${at}.bin.gz`).then((b) => { wxTables.set(at, decodeWxTable(b)); }).catch(() => { wxTables.set(at, 'none'); }).then(() => render());
      });
      return box;
    }
    const range = wxRange(table), inRange = (d: string) => d >= range.min && d <= range.max;
    // 思い出の日か、自分の記録の日から。どちらもなければ、記録のある最後の年の、いまの季節の日
    const t0 = plan.course === 'custom' && plan.track ? trackById(plan.track.id)?.gpx.pts[0][3] ?? null : null, j = t0 !== null ? jst(t0) : null, se = season();
    const last = +range.max.slice(0, 4), md = `-${p2(se.month)}-${p2(se.day)}`;
    const day = realDay || [plan.day ?? '', j ? `${j.y}-${p2(j.m)}-${p2(j.d)}` : '', `${last}${md}`].find((d) => d && inRange(d)) || `${last - 1}${md}`;
    const use = (date: string) => {
      const r = wxOn(table, date, Math.max(...rt.pts.map((q) => q.y)));
      realDay = date;
      if (!r.ok) { realMsg = `⚠ ${r.why}`; render(); return; }
      const { m, d } = wxDate(date);
      plan.real = r.wx; plan.weather = 'auto'; plan.season = seasonOfDate(m, d, region);
      if (plan.season === 'autumn') plan.fall = fallOfDate(m, d, region);
      plan.huts = undefined; plan.turn = undefined;
      if (!packTouched) resetPacking();
      realMsg = ''; render();
    };
    box.innerHTML = `${head}
      <div class="btnRow"><input type="date" min="${range.min}" max="${range.max}" value="${day}" aria-label="歩く日"><button class="get">この日の天気で歩く</button><button class="any">🎲 この季節のどこかの日</button></div>
      ${realMsg ? `<p class="note">${esc(realMsg)}</p>` : ''}
      <p class="note">選べるのは ${range.min.replace(/-/g, '/')} から ${range.max.replace(/-/g, '/')} までです。</p>`;
    const inp = box.querySelector('input')!;
    inp.addEventListener('change', () => { realDay = inp.value; realMsg = ''; });
    box.querySelector('.get')!.addEventListener('click', () => use(inp.value));
    box.querySelector('.any')!.addEventListener('click', () => {
      const a = Date.parse(`${range.min}T00:00:00Z`), n = (Date.parse(`${range.max}T00:00:00Z`) - a) / 864e5 + 1, days: string[] = [];
      for (let i = 0; i < n; i++) { const d = new Date(a + i * 864e5); if (seasonOfDate(d.getUTCMonth() + 1, d.getUTCDate(), region) === plan.season) days.push(d.toISOString().slice(0, 10)); }
      use(days[Math.floor(Math.random() * days.length)]);
    });
    return box;
  }

  /** 予約する小屋と引き返す時刻（決めていない所はおすすめ） */
  function safetyOf(p: Plan): Safety {
    const none: Safety = { book: [], turn: null, suggest: null };
    if (!terrain || terrain.region.id !== planRegion(p)) return none;
    const r = p.course === 'custom' && p.track ? fitOf(p.track.id)?.route ?? null : routeOf(planStops(p), p.season);
    if (!r) return none;
    const se = withDate(withFall(seasonOf(terrain.region, p.season), fallOf(p), terrain.region.id), onDate(p)), c = p.course === 'custom' ? null : courseById(p.course);
    const sp = c ? seasonPlan(c, p.season) : null;
    const T = terrain, nights = p.stay === 'hut' ? p.nights : 0, on = Array.from({ length: nights }, (_, i) => hutsOnRoute(T, r, se, i).map((q) => q.place.name));
    const def = suggestHuts(terrain, r, se, p.startHour, nights, sp?.nights === nights ? sp.plan : '');
    const book = Array.from({ length: nights }, (_, i) => { const h = p.huts?.[i]; return h === null ? null : h && on[i].includes(h) ? h : def[i] ?? null; });
    const suggest = suggestTurn(terrain, r, se, p.startHour, planTargets(p, terrain), book[0] ?? null);
    // 冬・残雪期の行程には、決まった「引き返す時刻」がある
    if (suggest && sp?.turnBack !== undefined) suggest.at = sp.turnBack;
    return { book, suggest, turn: suggest && p.turn !== null ? { place: suggest.place, at: p.turn ?? suggest.at } : null };
  }

  /** 予約・引き返す時刻・途中で下りられる道（計画の画面） */
  function safetySection(r: Route): HTMLElement {
    const sf = safetyOf(plan), kids: (HTMLElement | string)[] = [], sel = (label: string, html: string, on: (v: string) => void) => {
      const l = document.createElement('label'); l.className = 'sfRow';
      l.innerHTML = `<span>${label}</span><select>${html}</select>`;
      l.querySelector('select')!.addEventListener('change', (e) => { on((e.target as HTMLSelectElement).value); render(); });
      kids.push(l);
    };
    if (plan.stay === 'hut' && plan.nights) {
      const se = season(), T = terrain!, lodges = lodgesOnRoute(T, r), open = sf.book.map((_, i) => hutsOnRoute(T, r, se, i)), some = open.some((q) => q.length), tent = !!recommended().need?.closed;
      sf.book.forEach((cur, i) => sel(`🛏 ${i + 1} 泊目の予約`,
        `<option value="">予約しない</option>${lodges.map((q) => !open[i].some((k) => k.place === q.place) ? `<option disabled>${esc(q.place.name)}：${esc(closedText(T.region.id, se, q.place.hut!, i))}</option>` : `<option${q.place.name === cur ? ' selected' : ''} value="${esc(q.place.name)}">${esc(q.place.name)}（登山口から ${hm(q.h)}）</option>`).join('')}`,
        (v) => { plan.huts = sf.book.map((b, k) => (k === i ? v || null : b)); }));
      // 選んでいた小屋が、日付を変えて閉まっている日になったとき
      plan.huts?.slice(0, plan.nights).forEach((h, i) => {
        const q = h && !open[i].some((k) => k.place.name === h) ? lodges.find((k) => k.place.name === h) : undefined;
        if (q) kids.push(`<p class="note lock">⚠ ${i + 1} 泊目の${esc(q.place.name)}：${esc(closedText(T.region.id, se, q.place.hut!, i))}。開いている小屋を選び直してください</p>`);
      });
      const shut = shutOnRoute(T, r, se, plan.nights);
      if (shut.length) kids.push(`<p class="note">🚪 この日は営業していない小屋：${esc(shut.map((q) => (q.why ? `${q.name}（${q.why}）` : q.name)).join('・'))}</p>`);
      if (tent && some) kids.push('<p class="note lock">⛺ 開いている小屋だけでは 1 日が長すぎるので、テント場に泊まる夜があります。おまかせの持ち物に、テント・寝袋・食事を入れます</p>');
      kids.push(`<p class="note">${some ? '予約がないと、泊まれても眠りが浅くなります。着けないときは、Mt.app から取り消しの連絡を。' : 'この日、コースの上の小屋はどこも閉まっています。テント場か冬期小屋に泊まります。'}${OPEN_NOTE}</p>`);
    }
    // 小屋の夕食に間に合うか（10-6）
    if (plan.stay === 'hut' && plan.nights) {
      planSheet(terrain!, r, { startHour: plan.startHour, huts: sf.book, nights: plan.nights }).legs.filter((q) => q.night).forEach((q, i) => {
        const h = q.eta % 24, late = h > HUT_DAY.last || h < HUT_DAY.up;
        if (late) kids.push(`<p class="note lock">⚠ ${i + 1} 泊目（${esc(q.to)}）に着くのは ${clockOf(h)} ごろの見込み。夕食（17:30〜18:30）に間に合いません。早く出るか、手前の小屋にしましょう</p>`);
        else if (h > HUT_DAY.hope + 0.25) kids.push(`<p class="note">${i + 1} 泊目（${esc(q.to)}）に着くのは ${clockOf(h)} ごろの見込み。夕食には間に合いますが、16 時までに着けると安心です</p>`);
      });
    }
    if (sf.suggest) {
      const g = sf.suggest.at, cur = sf.turn?.at, list = new Set<number>([g, ...(cur !== undefined ? [cur] : [])]);
      for (let h = Math.ceil(plan.startHour) + 1; h <= Math.max(17, g + 1); h += 0.5) list.add(h);
      sel(`⏱ ${esc(short(sf.suggest.place))}に着く時刻の限り`,
        `<option value="">決めない</option>${[...list].sort((a, b) => a - b).map((h) => `<option value="${h}"${h === cur ? ' selected' : ''}>${clockOf(h)}${h === g ? '（おすすめ）' : ''}</option>`).join('')}`,
        (v) => { plan.turn = v ? Number(v) : null; });
      kids.push('<p class="note">この時刻までに着かなければ引き返す、と先に決めておきます。日の入りとコースタイムからおすすめを出しています。守って引き返すと、手帳に残ります。</p>');
    }
    const ex = escapes(terrain!, r), best = new Map<string, number>();
    for (const e of ex.exits) best.set(e.place.name, Math.min(best.get(e.place.name) ?? Infinity, e.h));
    const ways = [...best].filter(([n]) => n !== r.stops[r.stops.length - 1].name && n !== r.stops[0].name);
    kids.push(`<p class="note">↘ 途中で下りられる登山口：${ways.length ? esc(ways.map(([n]) => short(n)).join('・')) : '出発した登山口と下山口だけ'}</p>${ex.gaps.map((g) => `<p class="note lock">⚠ ${esc(g.name)}：コースタイム 約${hm(g.h)}、途中で下りる道がありません</p>`).join('')}`);
    // 今の通行止めや警戒レベルはゲームに書かない（ずれると危ないため。指示書 16-5）
    const volcano = region === 'alps' ? '焼岳などの噴火警戒レベル・' : region === 'fuji' ? '富士山の噴火警戒レベル・' : '';
    kids.push(`<p class="note">本当に登るときは、出発前に<b>登山道と林道の通行止め・${volcano}天気</b>を、県の山岳情報や気象庁のページで確かめてください（このゲームには今の情報は入っていません）。</p>`);
    return section('予約と引き返す時刻', ...kids);
  }

  /** 「足りる？」の行：持っている量と目安を比べる */
  function supplyRows(need: SupplyNeed): string {
    const w = plan.packing.water ?? 0, sn = plan.packing.snack ?? 0;
    const mark = (have: number, want: number, many: number) => have < want
      ? `<span class="sLack">⚠ 足りないかも</span>`
      : have >= want + many ? `<span class="sMany">多め（重くなる）</span>` : `<span class="sOk">✓ 足りる</span>`;
    const leg = need.legH > 0 ? `水を足せない最長の区間：${esc(short(need.legFrom))} → ${esc(short(need.legTo))}（歩く時間 約${hm(need.legH)}）` : '';
    const refill = need.melt ? 'バーナーで雪を溶かして水を作れる' : need.refill.length ? `途中で水を買える：${esc(need.refill.map(short).join('・'))}` : '途中で水を買える小屋はない';
    return `<div class="supply"><b>足りる？</b>
      <div class="sRow"><span>💧 水</span><span class="sv">${w.toFixed(1)} L ／ 目安 ${need.waterL.toFixed(1)} L</span>${mark(w, need.waterL, 1.5)}</div>
      <div class="sRow"><span>🍫 行動食</span><span class="sv">${sn} 個 ／ 目安 ${need.snack} 個</span>${mark(sn, need.snack, 6)}</div>
      <small>${leg}${leg ? '<br>' : ''}${refill}。暑い日・ゆっくり歩く人は多めに</small></div>`;
  }

  function seg<T extends string | number>(name: string, items: [T, string][], cur: T, on: (v: T) => void) {
    const wrap = document.createElement('div');
    wrap.className = 'seg';
    for (const [v, label] of items) {
      const b = document.createElement('button');
      b.textContent = label;
      if (v === cur) b.classList.add('on');
      b.addEventListener('click', () => { on(v); render(); });
      wrap.appendChild(b);
    }
    wrap.dataset.name = name;
    return wrap;
  }

  function section(title: string, ...kids: (HTMLElement | string)[]) {
    const s = document.createElement('section');
    s.className = 'planSec';
    s.innerHTML = `<h2>${esc(title)}</h2>`;
    for (const k of kids) {
      if (typeof k === 'string') { const d = document.createElement('div'); d.innerHTML = k; s.appendChild(d); } else s.appendChild(k);
    }
    return s;
  }

  function opt(html: string, on: boolean, click: (() => void) | null, cls = '') {
    const b = document.createElement('button');
    b.className = `opt${on ? ' on' : ''}${cls ? ` ${cls}` : ''}`;
    b.innerHTML = html;
    if (click) b.addEventListener('click', () => { click(); render(); });
    else b.disabled = true;
    return b;
  }

  function grid(wide: boolean, ...items: HTMLElement[]) {
    const g = document.createElement('div');
    g.className = `opts${wide ? ' wide' : ''}`;
    for (const i of items) g.appendChild(i);
    return g;
  }

  const owned = () => opts.locker().owned;

  /** おすすめの持ち物（計画は変えない） */
  function recommended(): { packing: Packing; pack: number; need: SupplyNeed | null } {
    // 季節と泊まり方のおすすめに、コースの長さ（水を足せない区間）に合わせた水と行動食
    const rt = curRoute();
    // 雪のない低い山の春・冬は、秋の持ち物をもとにする（アイゼン・ピッケルはいらない）。水と小屋に人がいるかは、その季節で見る
    const se = season(), g = region === 'alps' && fallOf(plan) === 3 ? 'spring' as const : regionById(region).gear?.[plan.season];
    const r = recommendForRoute(rt, g ? { ...se, id: g } : se, plan.stay, plan.nights, terrain?.region.id);
    // ヘルメットは岩場（必携・推奨の区間）を通るときだけ入れる
    const course = plan.course !== 'custom' ? courseById(plan.course) : undefined;
    const helm = course ? !!course.helmet : !!(terrain && rt && routeHelmetLevel(terrain, rt.pts));
    if (helm) r.packing.helmet = 1; else delete r.packing.helmet;
    // 持っていない害獣対策の道具は入れない
    for (const id of WEAPONS) if (id !== 'bell' && !owned().includes(id)) delete r.packing[id];
    return { packing: r.packing, pack: fitPack(owned(), r.pack), need: r.need };
  }

  /** パッキングの画面を開いたときの、身につける物（「いま」の装備）。見た目のタブで比べる */
  let base: { sel: Sel; helm: boolean } | null = null;
  const snapBase = () => { base = { sel: structuredClone(opts.sel()), helm: !!plan.packing.helmet }; };
  type LookKey = 'pack' | 'hat' | 'helmet' | 'wear';
  const LOOK_COLOR: Record<LookKey, keyof Sel> = { pack: 'packColor', hat: 'hatColor', helmet: 'helmetColor', wear: 'wearColor' };
  /** その欄で身につけている物の id（ヘルメットを持っていかないときは 'none'） */
  const lookId = (k: LookKey, sel: Sel, helm: boolean) => (k === 'helmet' && !helm ? 'none' : sel[k]);
  /** いまと比べて：same＝そのまま、color＝色だけ変える、swap＝物を変える */
  function lookChange(k: LookKey, sel: Sel): 'same' | 'color' | 'swap' {
    if (!base) return 'same';
    const a = lookId(k, base.sel, base.helm), b = lookId(k, sel, !!plan.packing.helmet);
    if (a !== b) return 'swap';
    if (a === 'none' || a === 'hatnone' || a === 'wearnone') return 'same';
    return base.sel[LOOK_COLOR[k]] === sel[LOOK_COLOR[k]] ? 'same' : 'color';
  }
  const COLOR_ONLY: [keyof Sel, string][] = [['rainColor', 'レインウェア'], ['downColor', 'ダウン'], ['poleColor', 'ストック']];
  /** いまと変わる所の数 */
  function lookChanges(sel: Sel) {
    let n = 0;
    for (const k of ['pack', 'hat', 'helmet', 'wear'] as LookKey[]) if (lookChange(k, sel) !== 'same') n++;
    if (base) for (const [ck] of COLOR_ONLY) if (base.sel[ck] !== sel[ck]) n++;
    return n;
  }

  function resetPacking() {
    const r = recommended();
    plan.packing = r.packing;
    plan.pack = r.pack;
    const sel = opts.sel();
    sel.pack = packByLiters(plan.pack)?.id ?? sel.pack;
    packTouched = false;
  }

  function placeOptions(kinds: string[], sel: string, empty?: string) {
    if (!terrain) return '';
    const seen = new Set<string>();
    const list = terrain.places
      .filter((p) => kinds.includes(p.kind) && !seen.has(p.name) && seen.add(p.name))
      .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'ja') : a.kind === 'peak' ? -1 : 1));
    return (empty !== undefined ? `<option value=""${!sel ? ' selected' : ''}>${esc(empty)}</option>` : '')
      + list.map((p) => `<option value="${esc(p.name)}"${p.name === sel ? ' selected' : ''}>${p.kind === 'peak' ? '⛰ ' : p.kind === 'trailhead' ? '🚏 ' : '🏠 '}${esc(p.name)}${p.kind === 'peak' ? `（${peakDef(p.name)?.alt ?? Math.round(p.y)} m）` : ''}</option>`).join('');
  }

  /** コースの行程（泊まり方・泊数・出発時刻）を計画に入れる。冬は冬用の行程 */
  function applyCoursePlan(c: Course) {
    const sp = seasonPlan(c, plan.season);
    plan.stay = sp.stay; plan.nights = sp.nights; plan.startHour = sp.start;
    plan.huts = undefined; plan.turn = undefined;
  }

  /** 台風・大雨のあとの、ゲームの中のできごと（14-3）。通れないコースを 1 つ決める */
  const eventOf = (p: Plan) => tripEvent(opts.career().trips, p.season, planRegion(p), coursesOf(planRegion(p)).filter((c, i) => i > 0 && c.id !== 'enzan' && c.id !== 'maruyama' && !careerLock(opts.career(), c)).map((c) => c.id));
  const courseLock = (cr: CareerSave, c: Course): string | null => careerLock(cr, c) ?? (eventOf(plan)?.closed === c.id ? '通行止め（ゲームの中のできごと）：1 回登ると通れるようになる' : null);
  function courseCard(c: Course, lock: string | null) {
    const cr = opts.career();
    const rec = cr.courses[c.id];
    const first = c.stops[0], last = c.stops[c.stops.length - 1];
    const mid = c.summits.length ? c.summits.map(short).join('・') : short(c.stops[Math.floor(c.stops.length / 2)]);
    const way = `${short(first)} → ${mid} → ${short(last)}`;
    const badges = `<span class="lv ${courseLevel(c)}">${stars(c.stars)}</span><span class="kind">${c.kind}</span>${c.helmet ? `<span class="helm ${c.helmet}">🪖${c.helmet === 'required' ? '必携' : '推奨'}</span>` : ''}`;
    const mark = rec ? `<small class="done">${rec.full ? `✓ 完登 ${rec.full} 回` : ''}${rec.retreat ? `${rec.full ? '・' : ''}撤退 ${rec.retreat} 回` : ''}${rec.best ? `・最短 ${hm(rec.best)}` : ''}</small>` : '';
    const sel = plan.course === c.id;
    const sp = seasonPlan(c, plan.season);
    const html = `<b>${esc(c.name)}</b><span class="badges">${badges}</span>`
      + `<small>${esc(way)}・${esc(sp.plan)}</small>`
      + (c.purpose ? `<small><b>練習の目的</b>：${esc(c.purpose)}</small>` : '')
      + (sp.hard ? `<small class="lock">❄ ${hardWhen(c)}は上級者向け：${esc(sp.hard)}</small>` : '')
      + (lock ? `<small class="lock">🔒 ${esc(lock)}</small>` : `${sel ? `<small>${esc(routeSummary(c.stops))}</small><small>${esc(c.note)}</small>` : ''}${mark}`);
    return opt(html, sel, lock ? null : () => {
      plan.course = c.id;
      plan.track = undefined;
      applyCoursePlan(c);
      if (!packTouched) resetPacking();
    }, lock ? 'locked' : '');
  }

  const hardWhen = (c: Course) => (c.off ? '開山期の外' : plan.season === 'winter' ? '冬' : '残雪期');
  /** 出発の日（季節の日付・選んだ日・混み具合） */
  function dayOfPlan(p: Plan): WayDay {
    const r = planRegion(p), se = withDate(withFall(seasonOf(regionById(r), p.season), fallOf(p), r), onDate(p)), on = theDay(p);
    return { ...se, week: on ? weekOfDate(on) : weekOf(p.dayPick) };
  }
  /** 富士山に入れるか（ほかの山域は null） */
  function fujiCheck() {
    if (region !== 'fuji') return null;
    const se = season();
    return fujiEntry({ stops: planStops(plan), season: plan.season, month: se.month, day: se.day, startHour: plan.startHour, hut: plan.stay === 'hut' && plan.nights > 0,
      level: levelOf(opts.career().xp).level, money: opts.money(), people: plan.party, weekend: dayOf({ ...se, week: weekOf(plan.dayPick) }, 0).off });
  }

  /** 計画の画面の「出発する」の下に、どの持ち物で出るかを書く */
  function goLabel() {
    const pg = document.getElementById('planGo');
    if (pg) pg.innerHTML = packTouched ? '出発する<small>自分で選んだ持ち物</small>' : '出発する<small>おまかせの持ち物</small>';
  }

  function render() {
    body.innerHTML = '';
    goLabel();
    const cr = opts.career();
    const lv = levelOf(cr.xp);
    // 主人公と登山家レベル
    {
      const w = opts.who();
      const pill = document.createElement('div');
      pill.className = 'who-pill';
      pill.innerHTML = `<span class="ic">${w.icon}</span><div><b>${esc(w.name)}</b>${esc(w.note)}</div>`;
      const ch = document.createElement('button');
      ch.textContent = '変える';
      ch.addEventListener('click', () => opts.onScreen('chara'));
      pill.appendChild(ch);
      const car = document.createElement('div');
      car.className = 'who-pill career';
      car.innerHTML = `<span class="ic">🏅</span><div><b>登山家レベル ${lv.level}・${esc(levelTitle(lv.level))}</b><div class="xp"><span style="width:${(lv.into / lv.need) * 100}%"></span></div><small>次のレベルまで ${lv.need - lv.into} XP・勲章 ${Object.keys(cr.medals).length}・登った山 ${Object.keys(cr.climbed).length}</small></div>`;
      const bk = document.createElement('button');
      bk.textContent = '手帳';
      bk.addEventListener('click', () => opts.onBook());
      car.appendChild(bk);
      body.appendChild(section('主人公', pill, car));
    }
    // 山域（先に選ぶ）
    if (planRegion(plan) !== region) region = planRegion(plan);
    body.appendChild(section('山域', grid(true, ...REGIONS.filter((r) => coursesOf(r.id).length).map((r) => opt(`<b>${esc(r.name)}</b><small>${esc(r.note)}</small>`, region === r.id, () => pickRegion(r.id)))),
      ...(regionMsg ? [`<p class="note">${esc(regionMsg)}</p>`] : [])));
    (document.getElementById('planGo') as HTMLButtonElement).disabled = !regionReady();
    (document.getElementById('toPack') as HTMLButtonElement).disabled = !regionReady();
    // 季節
    body.appendChild(section('季節',
      grid(false, ...SEASON_ORDER.map((id) => {
        const se = seasonOf(regionById(region), id);
        const note = region !== 'alps' ? se.note : id === 'summer' ? '花と雪渓。混雑・夕立に注意' : id === 'autumn' ? '紅葉。朝晩は氷点下も' : id === 'rainy' ? '雨が続き、沢が増水。雪渓も大きい' : id === 'spring' ? '雪が多く残る。ピッケル・アイゼン必須' : '上級者向け。吹雪・深い雪・ほとんどの小屋は閉まる';
        return opt(`<b>${esc(se.label)}</b><small>${se.month}/${se.day}〜・${note}</small>`, plan.season === id, () => {
          plan.season = id; noDate();
          // 季節を変えたら、選んでいるコースの行程もその季節のものにする（冬は冬用の行程）
          const c = courseById(plan.course);
          if (c) applyCoursePlan(c);
          if (!packTouched) resetPacking();
        });
      }))));
    if (plan.season === 'autumn') {
      const falls = fallsOf(region), cur = plan.fall !== undefined && plan.fall < falls.list.length ? plan.fall : falls.base;
      body.appendChild(section('秋の日付', grid(false, ...falls.list.map((f, i) => opt(`<b>${esc(f.short)}</b><small>${esc(f.note)}</small>`, cur === i, () => {
        plan.fall = i as Fall; noDate(); plan.huts = undefined; plan.turn = undefined;
        if (!packTouched) resetPacking();
      })))));
    }
    {
      // 出発する日（10-7）。本物の天気の日は、その日の曜日
      const cal = { ...season(), week: theDay(plan) ? weekOfDate(theDay(plan)!) : undefined }, c0 = dayOf(cal, 0);
      const auto = opt(`<b>暦どおり</b><small>${DOW[c0.dow]}曜日・${DAY_LABEL[c0.kind]}</small>`, !!theDay(plan) || !plan.dayPick, () => { plan.dayPick = undefined; });
      const sec = section('出発する日と混雑', grid(false, auto, ...(theDay(plan) ? [] : picksOf(region)).map((d) => opt(`<b>${esc(d.label)}</b><small>${esc(d.note)}</small>`, plan.dayPick === d.id, () => { plan.dayPick = d.id; }))));
      const now = { ...season(), week: theDay(plan) ? cal.week : weekOf(plan.dayPick) };
      const full = planStops(plan).some((n) => n.includes('槍')) && region === 'alps' ? [0, 1, 2, 3].slice(0, plan.nights + 1).filter((d) => tentFullAt(now, d) !== null) : [];
      if (full.length && plan.stay === 'tent') sec.insertAdjacentHTML('beforeend', `<p class="note">槍ヶ岳山荘のテント場（39 張）は、${full.length > 1 ? `${full[0] + 1}〜${full.at(-1)! + 1}` : full[0] + 1} 日目は ${Math.min(...full.map((d) => tentFullAt(now, d)!))} 時ごろに埋まりそうです。間に合わなければ、殺生小屋のテント場へ下ります。</p>`);
      body.appendChild(sec);
    }
    const ev = eventOf(plan);
    if (ev) {
      const cl = ev.closed ? courseById(ev.closed) : null;
      body.insertAdjacentHTML('beforeend', `<p class="planEvent"><b>${ev.what === 'typhoon' ? '🌀 台風のあとです' : '🌧 大雨のあとです'}</b>沢の水が多く、落石や崩れも起こりやすくなっています。${cl ? `「${esc(cl.name)}」は、倒木と崩れで通行止めです。` : ''}<small>ゲームの中のできごとです。本当の通行止めは、県や国立公園の案内で確かめてください。</small></p>`);
    }
    // コース（解放されたもの → まだのもの）
    if (plan.course !== 'custom' && (!courseById(plan.course) || courseLock(cr, courseById(plan.course)!))) plan.course = region === 'alps' ? 'enzan' : coursesOf(region)[0].id;
    const all = coursesOf(region);
    const open = all.filter((c) => !courseLock(cr, c));
    const shut = all.filter((c) => courseLock(cr, c));
    const cards = open.map((c) => courseCard(c, null));
    const customLock = lv.level < CUSTOM_LEVEL ? `登山家レベル ${CUSTOM_LEVEL} で解放` : null;
    if (plan.course === 'custom' && customLock && !plan.track) plan.course = region === 'alps' ? 'enzan' : coursesOf(region)[0].id;
    cards.push(opt(`<b>自分で決める</b><small>登山口・目指す山（小屋）・下山口を選ぶ。縦走もピストンも</small>${customLock ? `<small class="lock">🔒 ${customLock}</small>` : ''}`,
      plan.course === 'custom' && !plan.track, customLock ? null : () => { plan.course = 'custom'; plan.track = undefined; plan.region = region; plan.huts = undefined; plan.turn = undefined; if (!packTouched) resetPacking(); }, customLock ? 'locked' : ''));
    for (const c of shut) cards.push(courseCard(c, courseLock(cr, c)));
    const courseSec = section(`コース（${open.length} / ${all.length} 解放）`, grid(true, ...cards));
    courseSec.insertAdjacentHTML('beforeend', '<p class="note">ゴールは下山口（登山口・ロープウェイの駅）。目指す山頂に立ってから無事に下りると「完登」、途中で引き返しても無事に下りれば「撤退」として記録に残ります。</p>');
    if (plan.course === 'custom' && !plan.track) {
      const box = document.createElement('div');
      box.className = 'sum';
      const tg = planTargets(plan, terrain);
      box.innerHTML = `<div class="grid3">
        <label>登山口<select id="pFrom">${placeOptions(['trailhead'], plan.from)}</select></label>
        <label>目指す所<select id="pVia">${placeOptions(['peak', 'hut', 'tentsite'], plan.via, '（なし：下山口へ歩く）')}</select></label>
        <label>下山口<select id="pTo">${placeOptions(['trailhead'], plan.to)}</select></label>
      </div><p class="note">${plan.from === plan.to ? 'ピストン（同じ道を戻る）' : '縦走（別の下山口へ）'}${tg.length ? `・目標 ${esc(tg.join('・'))}` : ''}<br>${esc(routeSummary(planStops(plan)))}</p>`;
      const bind = (id: string, k: 'from' | 'via' | 'to') => box.querySelector(id)!.addEventListener('change', (e) => { plan[k] = (e.target as HTMLSelectElement).value; plan.huts = undefined; plan.turn = undefined; if (!packTouched) resetPacking(); render(); });
      bind('#pFrom', 'from'); bind('#pVia', 'via'); bind('#pTo', 'to');
      courseSec.appendChild(box);
    }
    if (plan.season === 'winter' && planStops(plan)[0].startsWith('上高地')) {
      courseSec.insertAdjacentHTML('beforeend', '<p class="note">冬は上高地へのバスが運休（釜トンネルから歩く）。ゲームでは上高地から出発します。</p>');
    }
    body.appendChild(courseSec);
    body.append(trackSection(), memorySection());
    // 富士山に入る決まり（年ごとの表）
    const fj = fujiCheck();
    if (fj) body.appendChild(section(`富士山に入る決まり（${FUJI_RULE.year}年）`,
      ...(fj.block ? [`<p class="note lock">🚫 ${esc(fj.block)}</p>`] : []),
      `<p class="note">${fj.lines.map(esc).join('<br>')}<br>決まりは年ごとに変わります。本当に登るときは、公式の「富士登山オフィシャルサイト」で確かめてください。</p>`,
      ...(fj.closed ? [] : ['<p class="note">五合目で 1 時間ほど休んで体を慣らし、ゆっくり登ると、高山病になりにくくなります。</p>'])));
    (document.getElementById('planGo') as HTMLButtonElement).disabled = !regionReady() || !!fj?.block;
    const shut0 = ropeShut(planStops(plan)[0], dayOfPlan(plan));
    if (shut0) { body.insertAdjacentHTML('beforeend', `<p class="note lock">🚫 ${esc(shut0)}</p>`); (document.getElementById('planGo') as HTMLButtonElement).disabled = true; }
    const shut1 = shutText();
    if (shut1) { body.insertAdjacentHTML('beforeend', `<p class="note lock">🚫 ${esc(shut1)}</p>`); (document.getElementById('planGo') as HTMLButtonElement).disabled = true; }
    // コースの高低図と区間ごとの時間
    const rt = curRoute();
    if (rt && rt.stops.length >= 2) {
      const sh = document.createElement('button');
      sh.id = 'planSheetBtn';
      sh.textContent = '📄 予習のまとめ（紙 1 枚）';
      sh.addEventListener('click', () => {
        const cs = plan.course === 'custom' ? undefined : courseById(plan.course), sf = safetyOf(plan), se = season(), stops = planStops(plan);
        opts.onSheet(drawPlanSheet(terrain!, rt, {
          title: cs?.name ?? stops.map(short).filter((n, i, a) => n !== a[i - 1]).join(' → '), when: se.label, startHour: plan.startHour, huts: sf.book, nights: plan.nights,
          stay: `${STAY_LABEL[plan.stay]}${plan.nights ? ` ${plan.nights}泊` : ''}`, party: plan.party, sun: sunTimes(dayOfYear(se.month, se.day)),
          turn: sf.turn ? { place: sf.turn.place, at: sf.turn.at } : null, helmet: cs?.helmet, hard: cs ? seasonPlan(cs, plan.season).hard : undefined,
        }));
      });
      body.append(section('高低図と区間の時間', profileEl(rt, planTargets(plan, terrain)), sh), safetySection(rt));
    }
    if (rt) body.append(weatherSection(rt));
    if (region !== 'fuji') body.append(waySection());
    // ここから下は「くわしい設定」（標準はコースのおすすめのまま。詳しい人は開いて変える）
    const pro = document.createElement('details');
    pro.className = 'planPro';
    pro.open = planPro;
    const st = STAY_LABEL[plan.stay] + (plan.nights ? ` ${plan.nights}泊` : '');
    pro.innerHTML = `<summary><b>⚙ くわしい設定</b><small>人数・泊まり方・出発時刻・遊び方・天気・ハプニング（詳しい人向け）</small>
      <span class="now">${plan.party === 1 ? 'ソロ' : `${plan.party}人`}・${esc(st)}・${hhmm(plan.startHour)} 出発・${esc(PLAY_MODES[plan.play].label)}・天気${plan.real ? `：${plan.real.date.replace(/-/g, '/')} の記録` : plan.weather === 'auto' ? 'は季節どおり' : `：${esc(WEATHER[plan.weather].label)}`}・ハプニング${['なし', 'ふつう', '多い'][plan.hazard]}</span></summary>`;
    pro.addEventListener('toggle', () => { planPro = pro.open; try { localStorage.setItem('alps-planpro', planPro ? '1' : '0'); } catch { /* 保存できない */ } });
    const body2 = document.createElement('div');
    pro.appendChild(body2);
    body.appendChild(pro);
    // 人数
    body2.appendChild(section('人数', seg('party', [[1, 'ソロ'], [2, '2人'], [3, '3人'], [4, '4人']], plan.party, (v) => { plan.party = v; }),
      '<p class="note">仲間は後ろをついて歩き、いちばん遅い人に合わせて進む。疲れると「ちょっと休もう」と声をかけてくる。</p>'));
    // 泊まり方
    body2.appendChild(section('泊まり方の予定',
      seg('stay', (Object.keys(STAY_LABEL) as StayStyle[]).map((k) => [k, STAY_LABEL[k]]), plan.stay, (v) => { plan.stay = v; if (v === 'day') plan.nights = 0; else if (plan.nights === 0) plan.nights = 1; if (!packTouched) resetPacking(); }),
      plan.stay === 'day' ? '' : seg('nights', [[1, '1泊'], [2, '2泊'], [3, '3泊'], [4, '4泊']], plan.nights, (v) => { plan.nights = v; if (!packTouched) resetPacking(); }),
      `<p class="note">${plan.stay === 'hut' ? '山小屋に着いたら「小屋」ボタンから宿泊の手続き。夕食・朝食つき、布団で眠れる。' : plan.stay === 'tent' ? 'テント場で受付してテントを張る。寝袋・マット・食料・バーナーが必要で荷物が重くなる。' : plan.stay === 'bivy' ? '国立公園では決められたテント場以外でのキャンプは禁止。ツェルトでの野宿は緊急時だけ。' : '暗くなる前に下山するか、小屋で休む。'}</p>`));
    // 出発時刻
    const startSel = document.createElement('select');
    if (plan.startHour % 0.5) startSel.add(new Option(`${hhmm(plan.startHour)}（記録の時刻）`, String(plan.startHour), true, true));
    for (let h = 3; h <= (region === 'fuji' ? 22 : 10); h += 0.5) startSel.insertAdjacentHTML('beforeend', `<option value="${h}"${h === plan.startHour ? ' selected' : ''}>${hhmm(h)}</option>`);
    startSel.addEventListener('change', () => { plan.startHour = Number(startSel.value); render(); });
    const se = season();
    body2.appendChild(section('出発時刻', startSel, `<p class="note">${se.month}/${se.day} の日の出は ${hhmm(sunTimes(dayOfYear(se.month, se.day)).rise)} ごろ、日の入りは ${hhmm(sunTimes(dayOfYear(se.month, se.day)).set)} ごろ。暗いうちはヘッドランプが必要。山では「早出・早着」が基本。</p>`));
    // 遊び方・天気・ハプニング
    body2.appendChild(section('遊び方',
      seg('play', (Object.keys(PLAY_MODES) as PlayMode[]).map((k) => [k, PLAY_MODES[k].label]), plan.play, (v) => { plan.play = v; }),
      `<p class="note">${esc(PLAY_MODES[plan.play].note)}${plan.play !== 'real' ? '（もらえる経験値は少なめ）' : ''}</p>`));
    const wx = document.createElement('select');
    wx.innerHTML = `<option value="auto">季節の天気（予報どおりに変わる）</option>` + (Object.keys(WEATHER) as WeatherKind[]).map((k) => `<option value="${k}"${plan.weather === k ? ' selected' : ''}>最初から${WEATHER[k].label}</option>`).join('');
    wx.value = plan.weather;
    wx.addEventListener('change', () => { plan.weather = wx.value as WeatherKind | 'auto'; });
    body2.appendChild(section('天気', wx));
    body2.appendChild(section('ハプニング（地震・落石・クマなど）', seg('hz', [[0, 'なし'], [1, 'ふつう'], [2, '多い']], plan.hazard, (v) => { plan.hazard = v as 0 | 1 | 2; })));
  }

  // ---- 身につける物（種類・色・大きさ）
  function swatches(cur: number, on: (hex: number) => void, was?: number) {
    const cr = opts.career();
    const L = levelOf(cr.xp).level;
    const row = document.createElement('div');
    row.className = 'swatches';
    // 主人公のもとの色（色の一覧にないとき）
    const list = COLORS.some((c) => c.hex === cur) ? COLORS : [{ name: 'もとの色', hex: cur }, ...COLORS];
    for (const c of list) {
      const lock = unlockReason(c.unlock, L, cr.medals, cr.conns);
      const b = document.createElement('button');
      b.className = `sw${c.hex === cur ? ' on' : ''}${lock ? ' lock' : ''}${was !== undefined && c.hex === was ? ' was' : ''}`;
      b.style.background = hex(c.hex);
      b.title = (lock ? `${c.name}（${lock}）` : c.name) + (was !== undefined && c.hex === was ? '・いまの色' : '');
      b.setAttribute('aria-label', b.title);
      if (lock) b.disabled = true;
      else b.addEventListener('click', () => { on(c.hex); opts.commit(); renderPack(); });
      row.appendChild(b);
    }
    return row;
  }

  function wearRow(slot: Slot, sel: Sel, key: 'pack' | 'hat' | 'helmet' | 'wear', colorKey: keyof Sel) {
    const box = document.createElement('div');
    box.className = 'wearRow';
    const chg = lookChange(key, sel);
    box.innerHTML = `<h3>${SLOT_LABEL[slot]}${base ? `<span class="chg ${chg}">${chg === 'same' ? '＝ いまのまま' : chg === 'color' ? '色だけ変える' : '● 変える'}</span>` : ''}</h3>`;
    const curId = base ? lookId(key, base.sel, base.helm) : '';
    const kinds = document.createElement('div');
    kinds.className = 'kinds';
    // ヘルメットは「持っていかない」も選べる（荷物から外す）
    const noHelm = slot === 'helmet' && !plan.packing.helmet;
    if (slot === 'helmet') {
      const b = document.createElement('button');
      b.className = `kind${noHelm ? ' on' : ''}${curId === 'none' ? ' cur' : ''}`;
      b.innerHTML = `${curId === 'none' ? '<em class="now">いま</em>' : ''}<b>持っていかない</b><small>岩場のない道なら</small>`;
      b.addEventListener('click', () => { plan.packing.helmet = 0; packTouched = true; opts.commit(); renderPack(); });
      kinds.appendChild(b);
    }
    for (const w of WEARS.filter((x) => x.slot === slot)) {
      const have = owned().includes(w.id);
      const b = document.createElement('button');
      const isCur = curId === w.id;
      b.className = `kind${sel[key] === w.id && !noHelm ? ' on' : ''}${have ? ' have' : ' lock'}${isCur ? ' cur' : ''}`;
      const spec = w.liters ? `${w.kg} kg` : w.protect ? `${w.kg} kg・守り ${Math.round((1 - w.protect) * 100)}%` : w.clo ? `暖かさ +${w.clo}` : '';
      b.innerHTML = `${isCur ? '<em class="now">いま</em>' : ''}<i class="${have ? 'own' : 'lk'}" aria-hidden="true">${have ? '✓' : '🔒'}</i>`
        + `<b>${esc(w.liters ? `${w.liters} L` : w.name)}</b><small>${have ? esc(spec || w.note) : `店で ${yen(w.price)}`}</small>`;
      b.title = `${w.name}：${w.note}（${have ? '持っている' : '持っていない・店で買える'}${isCur ? '・いま使っている' : ''}）`;
      if (!have) b.addEventListener('click', () => opts.onShop());
      else b.addEventListener('click', () => {
        sel[key] = w.id;
        if (slot === 'pack') { plan.pack = w.liters!; packTouched = true; }
        if (slot === 'helmet' && !plan.packing.helmet) { plan.packing.helmet = 1; packTouched = true; }
        opts.commit();
        renderPack();
      });
      kinds.appendChild(b);
    }
    box.appendChild(kinds);
    if (!(key === 'hat' && sel.hat === 'hatnone') && !(key === 'wear' && sel.wear === 'wearnone') && !noHelm) {
      box.appendChild(swatches(sel[colorKey] as number, (h) => { (sel[colorKey] as number) = h; }, base && curId === sel[key] ? base.sel[colorKey] as number : undefined));
    }
    return box;
  }

  function colorRow(label: string, sel: Sel, colorKey: 'rainColor' | 'downColor' | 'poleColor') {
    const box = document.createElement('div');
    box.className = 'wearRow';
    const same = !base || base.sel[colorKey] === sel[colorKey];
    box.innerHTML = `<h3>${label}の色${base ? `<span class="chg ${same ? 'same' : 'color'}">${same ? '＝ いまのまま' : '色を変える'}</span>` : ''}</h3>`;
    box.appendChild(swatches(sel[colorKey], (h) => { sel[colorKey] = h; }, base?.sel[colorKey]));
    return box;
  }

  // ---- パッキング
  function renderPack() {
    const keep = packBody.scrollTop;
    packBody.innerHTML = '';
    const sel = opts.sel();
    plan.pack = wearDef(sel.pack)?.liters ?? plan.pack;
    packTabs.innerHTML = '';
    const nChg = lookChanges(sel);
    for (const [k, l] of [['auto', '✅ おまかせ'], ['gear', '🧰 自分で選ぶ'], ['look', '👕 見た目']] as const) {
      const b = document.createElement('button');
      b.textContent = l;
      if (k === 'look' && nChg) b.insertAdjacentHTML('beforeend', `<i class="cnt" title="いまの装備から変える所">${nChg}</i>`);
      b.className = packTab === k ? 'on' : '';
      b.addEventListener('click', () => { if (packTab !== k) { setPackTab(k); packBody.scrollTop = 0; renderPack(); packBody.scrollTop = 0; } });
      packTabs.appendChild(b);
    }
    if (packTab === 'auto') renderAuto();
    else if (packTab === 'gear') renderGear();
    else renderLook(sel);
    if (packTab === 'gear') packBody.scrollTop = keep;
    // 種類の列：選んだ物（なければいまの物）が見えるように横へ寄せる
    if (packTab === 'look') for (const row of Array.from(packBody.querySelectorAll<HTMLElement>('.kinds'))) {
      const b = row.querySelector<HTMLElement>('.kind.on') ?? row.querySelector<HTMLElement>('.kind.cur');
      if (b && (b.offsetLeft + b.offsetWidth > row.scrollLeft + row.clientWidth || b.offsetLeft < row.scrollLeft)) row.scrollLeft = Math.max(0, b.offsetLeft - 8);
    }
    renderMeter();
    goLabel();
  }

  function renderLook(sel: Sel) {
    const top = document.createElement('div');
    top.className = 'planSec';
    top.innerHTML = '<h2>身につける物（見た目が変わる）</h2>';
    top.appendChild(compareBox(sel));
    top.insertAdjacentHTML('beforeend', '<p class="legend"><span><i class="own">✓</i>持っている</span><span><i class="lk">🔒</i>店で買える</span><span><em class="now">いま</em>いまの装備</span><span><b class="selb"></b>選んだ物</span></p>');
    top.append(
      wearRow('pack', sel, 'pack', 'packColor'),
      wearRow('hat', sel, 'hat', 'hatColor'),
      wearRow('helmet', sel, 'helmet', 'helmetColor'),
      wearRow('wear', sel, 'wear', 'wearColor'),
      colorRow('レインウェア', sel, 'rainColor'),
      colorRow('ダウン', sel, 'downColor'),
      colorRow('ストック', sel, 'poleColor'),
    );
    top.insertAdjacentHTML('beforeend', '<p class="note">ヘルメットは「荷物」の安全で「ヘルメット」を入れたときに持っていきます。山の中では 🪖 ボタンで帽子とかぶり替え（必携・推奨の区間に入ると知らせます）。</p>');
    const shop = document.createElement('button');
    shop.textContent = '🏪 山道具店へ（種類・色を増やす）';
    shop.addEventListener('click', () => opts.onShop());
    const row = document.createElement('div');
    row.className = 'btnRow';
    row.appendChild(shop);
    top.appendChild(row);
    packBody.appendChild(top);
  }

  /** いまの装備（パッキングを開いたとき）と、選んだ装備を並べて比べる。重さ・容量・守り・暖かさの差を ▲▼ で */
  function compareBox(sel: Sel): HTMLElement {
    const box = document.createElement('div');
    box.className = 'cmp';
    if (!base) return box;
    const b0 = base;
    const helm1 = !!plan.packing.helmet;
    const sw = (h: number) => `<i class="dot" style="background:${hex(h)}"></i>`;
    const num = (v: number, d: number) => (Math.round(Math.abs(v) * 10 ** d) / 10 ** d).toString();
    /** 差：up が良いこと（goodUp）か悪いことか */
    const delta = (label: string, v: number, unit: string, goodUp: boolean, d = 1) => {
      if (Math.abs(v) < 0.5 * 10 ** -d) return '';
      return `${label} <b class="${(v > 0) === goodUp ? 'good' : 'bad'}">${v > 0 ? '▲' : '▼'}${num(v, d)}${unit}</b>`;
    };
    const name = (k: LookKey, id: string) => {
      if (id === 'none') return '持っていかない';
      const w = wearDef(id);
      return w ? (w.liters ? `${w.liters} L` : w.name) : id;
    };
    const showColor = (id: string) => id !== 'none' && id !== 'hatnone' && id !== 'wearnone';
    let kg0 = 0, kg1 = 0;
    const rows: string[] = [];
    for (const k of ['pack', 'hat', 'helmet', 'wear'] as LookKey[]) {
      const a = lookId(k, b0.sel, b0.helm), b = lookId(k, sel, helm1);
      const wa = wearDef(a), wb = wearDef(b);
      kg0 += wa?.kg ?? 0; kg1 += wb?.kg ?? 0;
      const ch = lookChange(k, sel);
      const ck = LOOK_COLOR[k];
      const diffs = [
        delta('重さ', (wb?.kg ?? 0) - (wa?.kg ?? 0), ' kg', false, 2),
        k === 'pack' ? delta('容量', (wb?.liters ?? 0) - (wa?.liters ?? 0), ' L', true, 0) : '',
        k === 'helmet' ? delta('守り', ((wb ? 1 - (wb.protect ?? 1) : 0) - (wa ? 1 - (wa.protect ?? 1) : 0)) * 100, '%', true, 0) : '',
        k === 'wear' ? delta('暖かさ', (wb?.clo ?? 0) - (wa?.clo ?? 0), '', true, 2) : '',
        k === 'wear' ? delta('風よけ', ((1 - (wb?.wind ?? 1)) - (1 - (wa?.wind ?? 1))) * 100, '%', true, 0) : '',
      ].filter(Boolean);
      const was = `${showColor(a) ? sw(b0.sel[ck] as number) : ''}${esc(name(k, a))}`;
      const now = `${showColor(b) ? sw(sel[ck] as number) : ''}${esc(name(k, b))}`;
      rows.push(`<div class="cmpRow ${ch}"><span class="lab">${SLOT_LABEL[k].replace(/（.*/, '')}</span><span class="was">${was}</span><span class="arr">${ch === 'same' ? '＝' : '→'}</span><span class="nw">${now}</span>`
        + (ch === 'same' ? '' : `<span class="df">${ch === 'color' ? '色だけ変える' : diffs.join('・') || '見た目だけ変わる'}</span>`) + '</div>');
    }
    for (const [ck, label] of COLOR_ONLY) {
      const same = b0.sel[ck] === sel[ck];
      rows.push(`<div class="cmpRow ${same ? 'same' : 'color'}"><span class="lab">${label}</span><span class="was">${sw(b0.sel[ck] as number)}色</span><span class="arr">${same ? '＝' : '→'}</span><span class="nw">${sw(sel[ck] as number)}色</span>${same ? '' : '<span class="df">色だけ変える</span>'}</div>`);
    }
    const n = lookChanges(sel);
    const dk = kg1 - kg0;
    box.innerHTML = `<div class="cmpHead"><b>いまの装備と比べる</b><span>${n ? `${n} か所を変える` : 'いまの装備のまま'}${Math.abs(dk) >= 0.005 ? `・身につける物の重さ <b class="${dk > 0 ? 'bad' : 'good'}">${dk > 0 ? '▲' : '▼'}${num(dk, 2)} kg</b>` : ''}</span></div>`
      + `<div class="cmpCols"><span></span><span>いま</span><span></span><span>選んだ物</span></div>` + rows.join('');
    if (n) {
      const back = document.createElement('button');
      back.className = 'cmpBack';
      back.textContent = '↩ いまの装備に戻す';
      back.addEventListener('click', () => {
        Object.assign(sel, structuredClone(b0.sel));
        plan.packing.helmet = b0.helm ? 1 : 0;
        plan.pack = wearDef(sel.pack)?.liters ?? plan.pack;
        opts.commit();
        renderPack();
      });
      box.appendChild(back);
    }
    return box;
  }

  /** おすすめに入れた理由（短く） */
  function whyOf(id: ItemId, course: Course | null): string {
    const winter = plan.season === 'winter', snow = winter || plan.season === 'spring';
    const night = plan.stay !== 'day';
    switch (id) {
      case 'water': {
        const nd = curNeed();
        if (nd?.melt) return '冬は凍りにくい量だけ。足りなければ雪を溶かして作る';
        if (nd && nd.legH > 0) return `水を足せない最長の区間（${short(nd.legFrom)} → ${short(nd.legTo)}・歩く時間 約${hm(nd.legH)}）の分と予備${nd.refill.length ? '。途中の小屋で買い足せる' : ''}`;
        return plan.season === 'summer' ? '夏は汗が多い。小屋で買い足せる' : '1 時間に 0.3 L ほどが目安。小屋で買い足せる';
      }
      case 'snack': {
        const r = curRoute();
        return r ? `歩く時間 約${hm(r.hours)}。体の蓄えで足りない分と、予備 2 個` : '1 時間に 1 個くらい。少し多めに';
      }
      case 'meal': return '夕食と朝食。お湯で戻す';
      case 'stove': return winter ? '雪を溶かして水を作る・温かい食事' : '山ごはんと温かい飲み物に';
      case 'down': return '休憩・山頂・朝晩は夏でも冷える';
      case 'rain': return '山の天気は変わりやすい。風よけにも（必ず持つ）';
      case 'winterwear': return '冬山の強い風と寒さに（必須）';
      case 'helmet': return course?.helmet === 'required' ? 'このコースには必携の区間がある' : course?.helmet === 'recommended' ? 'このコースの岩場であると安心' : '落石に備えて。岩場でかぶる';
      case 'axe': return '雪の斜面で滑ったときに止める（必須）';
      case 'crampons': return '凍った雪で滑らないように（必須）';
      case 'wakan': return '深い雪で沈みにくい';
      case 'gloves': return '冬は素手だと数分で指がかじかむ（必須）';
      case 'goggles': return '吹雪で前が見えるように・雪目を防ぐ';
      case 'balaclava': return '稜線の強風から顔を守る';
      case 'knit': return '頭を冷やさない';
      case 'boots': return '足先の凍傷を防ぎ、アイゼンをしっかり付ける';
      case 'sunglasses': return snow ? '雪の照り返しで目を傷めないように' : '稜線の強い日差しに';
      case 'rope': return '仲間と結んで、急な雪や岩で滑落を止める';
      case 'poles': return '下りで膝を守り、疲れを減らす';
      case 'tsuelt': return plan.stay === 'bivy' ? '野宿で風雨をしのぐ' : 'もしものビバーク（動けなくなったとき）に';
      case 'tent': case 'tentWinter': return 'テント場で泊まる';
      case 'gasS': case 'gasL': return 'お湯を沸かす燃料';
      case 'gasCold': return '寒いと、ふつうのガスは火が弱い';
      case 'leechspray': return '丹沢の森のヤマビルよけ（靴とすそに）';
      case 'toiletkit': return 'トイレのない区間が長いときに。使ったら持ち帰る';
      case 'windscreen': return 'ガスの節約に';
      case 'beacon': case 'probe': case 'shovel': return '雪崩に埋まった人を早く見つけて掘り出す';
      case 'sleeping': case 'sleepingWinter': return night ? '夜の寒さをしのぐ' : '';
      case 'battery': return '泊まりの山行でスマートフォンを充電';
      case 'bell': return '樹林帯でクマに出会いにくくする';
      case 'firstaid': return 'けがの止血・骨折の固定に（必ず持つ）';
      case 'lamp': return snow ? '冬は日が短い。日帰りでも必ず持つ' : '遅くなったとき・早出に。日帰りでも必ず持つ';
      case 'phone': return '地図・地震速報・救助を呼ぶ';
      case 'map': return '電池が切れても道がわかる';
      default: return ITEMS.find((i) => i.id === id)?.note ?? '';
    }
  }

  function renderAuto() {
    const course = plan.course === 'custom' ? null : courseById(plan.course) ?? null;
    const what = `${season().label.replace(/（.*/, '')}・${STAY_LABEL[plan.stay]}${plan.nights ? ` ${plan.nights}泊` : ''}${course ? `・${short(course.name)}` : ''}`;
    const top = document.createElement('div');
    top.className = 'planSec autoPack';
    top.innerHTML = packTouched
      ? `<div class="autoHead"><b>🧰 いまは自分で選んだ荷物です</b><p>おすすめに戻すと、<b>${esc(what)}</b>に合った持ち物に入れ直します。</p></div>`
      : `<div class="autoHead"><b>✅ おまかせの持ち物</b><p><b>${esc(what)}</b>に合わせて、山に慣れた人がすすめる物を入れてあります。<br>はじめてなら、このまま出発して大丈夫です。</p></div>`;
    if (packTouched) {
      const reset = document.createElement('button');
      reset.className = 'primary';
      reset.textContent = '✅ おすすめに戻す';
      reset.addEventListener('click', () => { resetPacking(); opts.commit(); renderPack(); });
      top.appendChild(reset);
    }
    const list = document.createElement('div');
    list.className = 'autoList';
    for (const cat of ITEM_CATS) {
      for (const it of ITEMS.filter((i) => i.cat === cat)) {
        const n = plan.packing[it.id] ?? 0;
        if (!n) continue;
        const row = document.createElement('div');
        row.className = 'autoItem';
        row.innerHTML = `<b>${esc(it.name)}</b>${it.unit ? `<span class="amt">${n}${esc(it.unit)}</span>` : ''}<small>${esc(whyOf(it.id, course))}</small>`;
        list.appendChild(row);
      }
    }
    top.appendChild(list);
    const pro = document.createElement('button');
    pro.className = 'toPro';
    pro.innerHTML = '🧰 自分で細かく選ぶ<small>数や種類を変える・道具を足す（詳しい人向け）</small>';
    pro.addEventListener('click', () => { setPackTab('gear'); packBody.scrollTop = 0; renderPack(); });
    top.appendChild(pro);
    packBody.appendChild(top);
  }

  function renderGear() {
    const top = document.createElement('div');
    top.className = 'planSec';
    const row = document.createElement('div');
    row.className = 'btnRow';
    const reset = document.createElement('button');
    reset.textContent = `持ち物をおすすめに戻す（${season().label.replace(/（.*/, '')}・${STAY_LABEL[plan.stay]}${plan.nights ? `${plan.nights}泊` : ''}）`;
    reset.addEventListener('click', () => { resetPacking(); opts.commit(); renderPack(); });
    row.appendChild(reset);
    top.appendChild(row);
    // 分類へ飛ぶ（入れた数つき）
    const jump = document.createElement('div');
    jump.className = 'catJump';
    for (const cat of ITEM_CATS) {
      const n = ITEMS.filter((i) => i.cat === cat && (plan.packing[i.id] ?? 0) > 0).length;
      const b = document.createElement('button');
      b.innerHTML = `${esc(cat)}<small>${n}</small>`;
      b.addEventListener('click', () => {
        const el = packBody.querySelector<HTMLElement>(`[data-cat="${cat}"]`);
        if (el) packBody.scrollTo({ top: el.getBoundingClientRect().top - packBody.getBoundingClientRect().top + packBody.scrollTop - 4, behavior: 'smooth' });
      });
      jump.appendChild(b);
    }
    top.appendChild(jump);
    packBody.appendChild(top);
    const rec = recommended().packing;
    for (const cat of ITEM_CATS) {
      const sec = document.createElement('div');
      sec.className = 'planSec';
      sec.dataset.cat = cat;
      sec.innerHTML = `<h2>${cat}</h2>`;
      if (cat === '食料・水') { const nd = curNeed(); if (nd) sec.insertAdjacentHTML('beforeend', supplyRows(nd)); }
      for (const it of ITEMS.filter((i) => i.cat === cat)) {
        const n = plan.packing[it.id] ?? 0;
        const weapon = (WEAPONS as ItemId[]).includes(it.id) && it.id !== 'bell';
        const have = !weapon || owned().includes(it.id);
        const row = document.createElement('div');
        const rn = rec[it.id] ?? 0;
        const off = have && rn !== n;
        row.className = `item${have ? '' : ' lock'}${off ? ' off' : ''}`;
        const kg = it.kg * (n || (it.unit ? it.step ?? 1 : 1));
        const shopIt = WEAPON_SHOP.find((w) => w.id === it.id);
        const tags = (weapon ? `<span class="tg ${have ? 'own' : 'lk'}">${have ? '✓ 持っている' : '🔒 持っていない'}</span>` : '')
          + (off ? `<span class="tg rec">おすすめは${rn ? (it.unit ? ` ${rn}${esc(it.unit)}` : '「入れる」') : '「入れない」'}</span>` : '');
        row.innerHTML = `<div class="nm"><b>${esc(it.name)}</b>${tags ? `<span class="tgs">${tags}</span>` : ''}<small>${esc(it.note)}</small></div><span class="wt">${kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(1)} kg`}</span>`;
        if (!have) {
          const b = document.createElement('button');
          b.className = 'buy';
          b.textContent = shopIt ? `店で ${yen(shopIt.price)}` : '店へ';
          b.addEventListener('click', () => opts.onShop());
          row.appendChild(b);
        } else if (it.unit) {
          const st = document.createElement('div');
          st.className = 'step';
          const minus = document.createElement('button'), plus = document.createElement('button'), v = document.createElement('span');
          minus.textContent = '−'; plus.textContent = '+';
          v.textContent = `${n}${it.unit}`;
          const stp = it.step ?? 1;
          minus.addEventListener('click', () => { plan.packing[it.id] = Math.max(0, Math.round((n - stp) * 10) / 10); packTouched = true; renderPack(); });
          plus.addEventListener('click', () => { plan.packing[it.id] = Math.min(it.max ?? 99, Math.round((n + stp) * 10) / 10); packTouched = true; renderPack(); });
          st.append(minus, v, plus);
          row.appendChild(st);
        } else {
          const c = document.createElement('button');
          c.className = `chk${n ? ' on' : ''}`;
          c.setAttribute('aria-label', it.name);
          c.addEventListener('click', () => { plan.packing[it.id] = n ? 0 : 1; packTouched = true; renderPack(); });
          row.appendChild(c);
        }
        sec.appendChild(row);
      }
      packBody.appendChild(sec);
    }
  }

  /** 実際に背負う重さ（良い道具なら軽く、赤ちゃんの分は足す） */
  function carriedKg(f: Fitness) {
    const adj = selKgAdj(opts.sel(), !!plan.packing.helmet) - (f.camKgMinus && plan.packing.camera ? f.camKgMinus : 0);
    return Math.max(0, packingKg(plan.packing, plan.pack, adj) - (f.packMinus ?? 0)) * (f.gearKgMul ?? 1) + (f.extraKg ?? 0);
  }

  function renderMeter() {
    const f = opts.who().fit;
    const lim = packLimitFor(f.maxPackKg);
    const kg = carriedKg(f);
    const L = packingLiters(plan.packing);
    const chk = packCheck(plan.packing, plan.pack, lim, kg);
    const warns: string[] = [];
    const p = plan.packing;
    const course = plan.course === 'custom' ? null : courseById(plan.course);
    if ((plan.season === 'spring' || plan.season === 'winter') && !(p.crampons && p.axe)) warns.push('雪の斜面にアイゼン・ピッケルがない');
    if (plan.season === 'winter' && !p.winterwear) warns.push('冬用アウターがないと凍える');
    // 冬・残雪期は上級者向けのコース（選べるが、おまかせでは勧めない）
    const hard = course ? seasonPlan(course, plan.season).hard : undefined;
    if (hard) warns.push(`${hardWhen(course!)}は上級者向けのコース：${hard}`);
    if (!p.lamp) warns.push('ヘッドランプがない（暗くなると歩けない）');
    if (!p.rain) warns.push('レインウェアがない');
    const need = curNeed();
    if (need && (p.water ?? 0) < need.waterL) warns.push(`水が目安（${need.waterL} L）より少ない`);
    else if (!need && (p.water ?? 0) < 1) warns.push('水が少ない');
    if (need && (p.snack ?? 0) < need.snack) warns.push(`行動食が目安（${need.snack} 個）より少ない`);
    if (plan.stay === 'tent' && !packsTent(p)) warns.push('テント泊なのにテントがない');
    if ((plan.stay === 'tent' || plan.stay === 'bivy') && !(p.sleeping || p.sleepingWinter)) warns.push('寝袋がない');
    if (p.stove && !p.gasS && !p.gasL && !p.gasCold) warns.push('バーナーのガス缶がない');
    else if (p.stove && !p.gasCold && plan.season === 'winter') warns.push('冬に寒冷地用のガス缶がない（火が弱い）');
    if (!p.stove && (p.gasS || p.gasL || p.gasCold)) warns.push('ガス缶だけでバーナーがない');
    if (course?.helmet === 'required' && !p.helmet) warns.push('ヘルメット必携の区間がある');
    if (f.extraKg) warns.push(`赤ちゃんの分 ${f.extraKg} kg を含む`);
    const kgPct = Math.min(100, (kg / lim.maxKg) * 100), lPct = Math.min(100, (L / plan.pack) * 100);
    const kgCol = kg > lim.maxKg ? 'var(--bad)' : kg > lim.recommendKg ? 'var(--warn)' : 'var(--good)';
    meter.innerHTML = `
      <div class="meter"><label>重さ</label><div class="track"><span style="width:${kgPct}%;background:${kgCol}"></span><i style="left:${(lim.recommendKg / lim.maxKg) * 100}%"></i></div><span class="v">${kg.toFixed(1)} kg</span></div>
      <div class="meter"><label>容量</label><div class="track"><span style="width:${lPct}%;background:${L > plan.pack ? 'var(--bad)' : 'var(--blue)'}"></span></div><span class="v">${L.toFixed(1)} / ${plan.pack} L</span></div>
      <div class="msg ${chk.level}">${esc(chk.msg)}${warns.length ? `<br><span class="msg warn">⚠ ${esc(warns.join('・'))}</span>` : ''}</div>`;
    (document.getElementById('goBtn') as HTMLButtonElement).disabled = !chk.ok;
  }

  function go() {
    // 持っていない害獣対策の道具は持っていけない
    for (const id of WEAPONS) if (id !== 'bell' && !owned().includes(id)) delete plan.packing[id];
    if (fujiCheck()?.block || ropeShut(planStops(plan)[0], dayOfPlan(plan)) || shutText()) { render(); opts.onScreen('plan'); return; }
    opts.onGo(structuredClone(plan));
  }
  /** 重さ・容量が背負える範囲か */
  function packOk() {
    const f = opts.who().fit;
    return packCheck(plan.packing, plan.pack, packLimitFor(f.maxPackKg), carriedKg(f)).ok;
  }
  document.getElementById('toPack')!.addEventListener('click', () => { if (!base) snapBase(); renderPack(); opts.onScreen('pack'); });
  // 計画の画面から、そのまま出発（おまかせの持ち物）。背負えないときはパッキングの画面へ
  document.getElementById('planGo')!.addEventListener('click', () => {
    if (packOk()) go();
    else { if (!base) snapBase(); renderPack(); opts.onScreen('pack'); }
  });
  document.getElementById('goBtn')!.addEventListener('click', () => go());
  document.getElementById('planWatch')!.addEventListener('click', () => { if (regionReady()) opts.onWatch(structuredClone(plan)); });

  return {
    trackOf: (p) => (p.course === 'custom' && p.track ? fitOf(p.track.id) ?? undefined : undefined),
    need: curNeed,
    safetyOf,
    dayOfPlan,
    eventOf,
    get plan() { return plan; },
    set plan(p: Plan) { plan = p; },
    showPlan() {
      snapBase();
      render();
      opts.onScreen('plan');
      // ほかの山域の地形が開いているとき（チュートリアルのあとなど）は、計画の山域に戻す
      if (terrain && !regionReady()) pickRegion(region);
    },
    showPack() { if (!base) snapBase(); renderPack(); opts.onScreen('pack'); },
    setTerrain(t) { terrain = t; if (!regionMsg) region = t.region.id; routeCache.clear(); fits.clear(); if (!packTouched) resetPacking(); },
  };
}
