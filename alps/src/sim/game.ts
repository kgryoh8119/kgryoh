// ゲームの進行：入力を受けて進める（描画・DOM には依存しない）。時間はゲーム内の秒で、早送りできる
import { fenceSlide } from './yardfence.ts';
import { kappaBlock } from './kappabashi.ts';
import { myoBlock } from './myojin.ts';
import { yokBlock } from './yokoo.ts';
import { shiBlock } from './shinmura.ts';
import { spanBlock, spanLine, spanOn, spanUV } from './spans.ts';
import { tasBlock } from './tashiro.ts';
import { taishoBlock } from './taisho.ts';
import { okuBlock } from './okumiya.ts';
import { pondBlock } from './ponds.ts';
import { guideposts, readRange } from './guideposts.ts';
import { stepGhost, type Ghost } from './ghost.ts';
import { stepHelis, makeHeli, flyable, hoisting, heliCap, FLY_IN, PLAYER_LIFTED } from './heli.ts';
import { clamp } from './noise.ts';
import { mulberry32, range, pick } from './rng.ts';
import {
  altOf, heightAt, heightBase, walkBase, standY, gradAt, groundAt, spireWallAt, trailDistAt, exposureAt, inField, sheltersNear, hutsNear, insideHut, isPost, hutLocal, nearestTrail,
  applySeason, layDate, placeByName, SURFACES, S, type Terrain, type Place,
} from './terrain.ts';
import { makeLoadout, packKg, has, sleepRating, recommendPacking, type Packing, type StayStyle } from './gear.ts';
import { treesNear } from './trees.ts';
import { makeWeather, stepWeather, plannedKind, airTemp, windAt, forceWeather, WEATHER, WEATHER_ORDER, type WeatherKind } from './weather.ts';
import { TUNE, walkSpeed, pandolf, windChill, hypothermiaLabel, FITNESS, PACE, BASAL_W, type FitnessId, type Fitness } from './body.ts';
import { freshBody, stepBody, capacityOf, bodyNotes, thirstPct } from './physio.ts';
import { incidentBusy, markIncident, stepCalm } from './incident.ts';
import { burnRate, hatted, uvIndex, uvLabel } from './uv.ts';
import { slipRate, triggerSlip, forceFall, slideStep, endSlide, pressArrest, startDrill } from './hazards.ts';
import { BOIL_G, FIRE_NOTE, blockWall, burn, meltSnow, pitchMin, poleBreak, tentOf } from './camp.ts';
import { brace, feelsLike, gustOn, newWind, pushOf, stepWind, shelter, windNow, windPace } from './wind.ts';
import { onWood } from './bodysound.ts';
import { newCover, stepCover } from './cover.ts';
import { frostSlip, litterUnder } from './frost.ts';
import { crackBlock, newSnowState, snowMoved, stepSnow, traceAt, wadeMul, whiteout } from './snowpack.ts';
import { fordNow, newSpell, rimeAt, stepSpell, type TripEvent } from './spell.ts';
import { newMapRead, stepMapRead } from './mapread.ts';
import { dawnAt } from './dawn.ts';
import { HUT_DAY, dinnerAt, lightsOut, sunriseNote } from './hutday.ts';
import { astrayDir, astrayStuck, stepAstray, turnBack } from './astray.ts';
import { newLost, stepLost, tellPlace, type Told } from './lost.ts';
import { bearAct, bearWalk, newBear, stepBear } from './bear.ts';
import { moonAt, moonlight } from './moon.ts';
import { removeLeech, stepLeech } from './leech.ts';
import { coolDown, heatSpeed, hotDay, newHeat, stepHeat } from './heat.ts';
import { stepHoken } from './hoken.ts';
import { nightMul, queueGate, stepQueue, tentFull, weekOf, weekOfDate, type DayPick } from './crowd.ts';
import { seaForecast, seaWord, stepSkyShow } from './cloudsea.ts';
import { stepSkyExtras } from './skyshow.ts';
import { watchNext, watchTick } from './watch.ts';
import { careFoot, legsMoved, legsRest, legsSlept, legsSpeed, legsTired, newLegs } from './legs.ts';
import { hiveQuiet, placeHives, stepHives, stungSpeed } from './hive.ts';
import { stepToilet, TOILET_YEN, useKit } from './toilet.ts';
import { cancelHut, stepSafety, tonight } from './safety.ts';
import { newApp, signalOf, stepApp, tellFamily, type Prep } from './app.ts';
import { acceptRisk, avyNotice, cliffAt, gate, isOff, newOff, offFall, offGroundEvents, offMoved, offRate, stepGround, techOf, hatchoIce, trailAvalanche } from './offcourse.ts';
import { naturalFall, startQuake, quakeStep, rocksStep, shakeAmp, blockedByCollapse } from './rockfall.ts';
import { giveHelp, helpTarget, leafCrowd } from './folk.ts';
import { makeParty, stepParty, stepNpcs, stepAnimals, memberMetW } from './party.ts';
import { planRoute, progressOn, advanceProgress, type Route } from './route.ts';
import { planOpen, shutBlock } from './closure.ts';
import { seasonOf } from './regions.ts';
import { dayOfYear, sunPosition, daylight, withDate, withFall, type Fall, type SeasonId } from './season.ts';
import { hutStaffed, bathOpen, clinicOpen, PARK_RULE, type HutInfo } from './huts.ts';
import { closedText } from './hutopen.ts';
import { say, clockText, holdFor } from './log.ts';
import { heldNow, newHold, skipHold, stepHold, strollRate } from './hold.ts';
import { glare, nearLight } from './moon.ts';
import { newTrip, stepTrip } from './trip.ts';
import { koyariAct, railStep } from './koyari.ts';
import { pourWx, wxDate, wxMoonYear, type RealWx } from './realwx.ts';
import { ENDED, type GameState, type Player, type PlayMode, type SleepReport, type Body } from './state.ts';
import { zoneAt } from './zones.ts';
import { topDist } from './yari.ts';
import { cosmeticOf, defaultSel, type Cosmetic } from './wardrobe.ts';
import { repel } from './party.ts';
import { courseById, seasonPlan } from './mountains.ts';
import { snowRoute, standardFor } from './stdtime.ts';
import { emptyShoes, fujiPace, sandSlip } from './fujiplay.ts';
import { FUJI_RULE, fujiEntry } from './fujirules.ts';
import { stepBokka } from './bokka.ts';
import { goSpot, makeInside, roomFor, stepInside, type SpotId } from './interior.ts';
import { SOUVENIRS, souvenirsAt } from './souvenir.ts';

export type Action =
  | 'airplane' | 'family' | 'saveMap' | 'cancelHut'
  | 'quake' | 'slip' | 'drill' | 'rescueDrill' | 'arrest' | 'aid' | 'bivouac' | 'rescue' | 'weather' | 'autoquake'
  | 'down' | 'rain' | 'careful' | 'lamp' | 'pace' | 'rest' | 'auto' | 'eat' | 'drink' | 'cook' | 'battery' | 'toiletkit' | 'leech' | 'cool' | 'foot' | 'lampred'
  | `koyari:${'guide' | 'lead' | 'quit' | 'dance' | 'rappel'}` | 'offgo' | 'brace' | 'stay:lodge' | 'stay:slow' | 'stay:tent' | 'stay:bivy' | 'stay:winter' | 'helmet' | 'photo' | `repel:${string}` | `bear:${string}` | `tell:${Told}`
  /** 小屋の中（interior.ts）：入る・出る・その所へ行く、売店・ストーブ・登山届・受付で天気を聞く */
  | `help:${string}` | 'enter' | 'leave' | `go:${string}` | 'buy:noodle' | 'buy:warmer' | 'buy:map' | `souvenir:${string}` | 'dry' | 'file' | 'askWeather'
  | 'buy:water' | 'buy:snack' | 'buy:meal' | 'buy:beer' | 'charge' | 'bath' | 'clinic' | 'toilet' | 'continue'
  | `warp:${string}` | `scale:${number}` | 'scale:skip' | `goal:${string}`;

export interface Input {
  /** 進みたい向き（ワールド座標の x・z）。長さ 0 なら止まる */
  mx: number;
  mz: number;
  hurry: boolean;
  actions: Action[];
}

export const NO_INPUT: Input = { mx: 0, mz: 0, hurry: false, actions: [] };

export const TIME_SCALES = [1, 3, 10, 30, 120] as const;

export interface NewGameOptions {
  terrain: Terrain;
  seed?: number;
  season?: SeasonId;
  /** 秋の日付（season.ts の FALLS）。なければ 10 月上旬 */
  fall?: Fall;
  /** 出発する日：平日・週末・連休（なければ暦どおり） */
  dayPick?: DayPick;
  play?: PlayMode;
  fitness?: FitnessId;
  /** 主人公の種類（chara.ts）。fitness より優先 */
  chara?: { id: string; name: string; fit: Fitness; injury?: 0 | 1 | 2 };
  packing?: Packing;
  pack?: number;
  partySize?: number;
  /** たどる地点（名前か id）。1 つなら出発地点だけ */
  stops?: string[];
  startHour?: number;
  weather?: WeatherKind;
  money?: number;
  hazard?: 0 | 1 | 2;
  timeScale?: number;
  /** すれ違う人・動物を出さない（テスト用） */
  quiet?: boolean;
  /** コース（mountains.ts の id）と目指す山頂 */
  course?: string | null;
  targets?: string[];
  /** 山行記録から作った道と、あの日の自分（stops より優先） */
  track?: { route: Route; ghost: Ghost };
  /** 身につけている物の見た目 */
  look?: Cosmetic;
  /** 種類で変わる持ち物の重さの差（kg） */
  kgAdj?: number;
  /** 出発前に済ませたこと（登山計画書・地図の保存・家族への連絡） */
  prep?: Prep;
  /** 予約した小屋（夜ごと。null はその夜は予約なし）。なければ、予約の仕組みを使わない */
  book?: (string | null)[];
  /** 台風・大雨のあとか（spell.ts） */
  after?: TripEvent['what'] | null;
  /** 虫・ヒルのできごとを出すか */
  bugs?: boolean;
  /** 本物の天気（realwx.ts）。日付もその日になる */
  real?: RealWx;
  /** 歩く日（YYYY-MM-DD）。天気はゲームのままで、季節・日の出・月・曜日だけをその日に合わせる（思い出の山行） */
  date?: string;
  /** この時刻（初日の 0 時からの時間）までに着かなければ引き返す */
  turn?: { place: string; at: number } | null;
}

export function newGame(o: NewGameOptions): GameState {
  const terrain = o.terrain;
  const seasonId = o.season ?? 'summer';
  const date = o.real?.date ?? o.date, rd = date ? wxDate(date) : null, on = rd ? { month: rd.m, day: rd.d } : undefined;
  const want = withDate(withFall(seasonOf(terrain.region, seasonId), o.fall, terrain.region.id), on);
  if (terrain.season.id !== seasonId || terrain.season.month !== want.month || terrain.season.day !== want.day) applySeason(terrain, seasonId, o.fall, on);
  terrain.season = { ...terrain.season, week: date ? weekOfDate(date) : weekOf(o.dayPick) };
  const season = terrain.season;
  const seed = o.seed ?? 3180;
  const stopNames = o.stops?.length ? o.stops : ['槍ヶ岳山荘'];
  const stops = stopNames.map((n) => placeByName(terrain, n)).filter((p): p is Place => !!p);
  if (!stops.length) throw new Error(`地点が見つからない: ${stopNames.join(', ')}`);
  const plain = stops.length > 1 && !o.track ? planOpen(terrain, stops, season) ?? planRoute(terrain, stops) : null;
  const calc = o.track?.route ?? (plain && standardFor(plain, terrain.region.id)), route = calc && snowRoute(terrain, calc, season);
  const start = route ? route.pts[0] : nearestTrail(terrain, stops[0].x, stops[0].z).pt;
  const fitId = o.fitness ?? 'normal';
  const fit = o.chara?.fit ?? FITNESS[fitId];
  const rec = recommendPacking(seasonId, 'hut', 1);
  const startHour = o.startHour ?? 5.5;
  const player: Player = {
    ...freshBody(fit.bodyKg ?? TUNE.bodyKg),
    x: start.x, z: start.z, y: heightAt(terrain, start.x, start.z), heading: 0,
    mode: 'walk', modeT: 0, pace: 'normal', careful: false, wearDown: false, wearRain: false, helmetOn: false, lampOn: false, lampRed: false,
    fracture: o.chara?.injury ?? 0, bleeding: 0, lost: false, wet: 0, slide: null,
    speed: 0, grade: 0, moving: false, blocked: null, hypo: null, gasp: 0,
    phone: 100, money: o.money ?? 40000, fit, fitId,
    charaId: o.chara?.id ?? 'salaryman', charaName: o.chara?.name ?? 'ふつうの会社員',
    baby: fit.skills?.includes('baby') ? 80 : undefined,
  };
  const moonYear = date ? wxMoonYear(date) : Math.abs(seed) % 19;
  const s: GameState = {
    terrain,
    gear: makeLoadout(o.packing ?? rec.packing, o.pack ?? rec.pack, { kgAdj: (o.kgAdj ?? 0) - (fit.camKgMinus && o.packing?.camera ? fit.camKgMinus : 0), lampMul: fit.lampMul }),
    player,
    party: makeParty(Math.max(0, (o.partySize ?? 1) - 1)),
    npcs: [],
    animals: [],
    weather: makeWeather(seasonId, seed, o.weather, startHour, terrain.region.climate),
    season,
    play: o.play ?? 'real',
    timeScale: o.timeScale ?? 10,
    slowReason: null, held: null, hold: newHold(), stroll: 1, rate: 1,
    route,
    ghost: o.track?.ghost,
    routeIdx: 0,
    auto: false,
    visited: new Set(),
    quake: null,
    rocks: [],
    collapses: [],
    detour: null,
    rescue: null,
    app: newApp(o.prep, route, startHour), toilet: 0.1, leech: { on: 0, t: 0, told: false, n: 0 }, heat: newHeat(), legs: newLegs(), hives: [], spell: newSpell(seasonId), lost: newLost(), read: newMapRead(), bear: newBear(), bugs: o.bugs ?? true, soak: 0, fallT: 0, readPosts: [],
    filed: o.prep?.file || undefined,
    helis: [],
    heliCheck: 20,
    heliMet: [],
    scaleCap: null,
    t: 0,
    realT: 0,
    clock: startHour,
    day: 0,
    snowDay: 0,
    hours: startHour,
    sun: sunPosition(dayOfYear(season.month, season.day), startHour, terrain.region.sun),
    realDate: date, trip: newTrip(route, startHour), koyari: null,
    moonYear, moon: moonAt(dayOfYear(season.month, season.day), startHour, terrain.region.sun, moonYear), eye: 0,
    light: 0,
    skySeed: Math.abs(seed) % 9973,
    rng: mulberry32(seed * 7 + 1),
    events: [],
    log: [],
    nextId: 1,
    hazardLevel: o.hazard ?? 1,
    autoQuake: false,
    calm: 0,
    nextQuakeAt: 0,
    stats: {
      slips: 0, slides: 0, rockHits: 0, dist: 0, up: 0, down: 0, maxAlt: player.y, minHp: 100,
      summits: [], nights: [], spent: 0, greeted: 0, animals: [],
      walkT: 0, maxKg: 0, zoneT: 0, helmetBad: 0, zones: [], repelled: [], disturbed: 0, photos: 0, sunrise: null,
    },
    touched: new Set(),
    courseId: o.course ?? null,
    targets: o.targets ?? [],
    look: o.look ?? cosmeticOf(defaultSel({ pack: 0x2d6b3c, hat: 0x2b2f38, head: 'cap', jacket: 0x2f6fd0 }, [])),
    zone: null,
    near: null,
    atHut: null,
    checkedIn: null,
    crumbs: [],
    env: { airC: 10, feelC: 10, feelOut: 10, wind: 0, windOut: 0, signal: 0, surfName: '', slopeDeg: 0, exposure: 0, snow: 0, capacityW: 0 },
    freeRoam: false,
    off: newOff(seed, seasonId),
    snow: newSnowState(seasonId, season.day % 7 >= 5),
    cover: newCover(season.month, season.day, terrain.region.id),
    wind: newWind(seed, seasonId),
  };
  if (o.real) pourWx(s.weather, o.real, startHour);
  if (o.quiet) s.hazardLevel = o.hazard ?? 0;
  (s as GameState & { quiet?: boolean }).quiet = !!o.quiet;
  s.light = daylight(s.sun.elev);
  s.party.forEach((m, k) => { m.x = player.x - (k + 1) * 2; m.z = player.z; m.y = heightAt(terrain, m.x, m.z); });
  s.visited.add(stops[0].id);
  const goal = stops[stops.length - 1];
  const aim = s.targets.length ? `${s.targets.join('・')}を目指し、` : '';
  say(s, `${stops[0].name}から出発。季節は${season.label}。${route ? `${aim}${goal.kind === 'trailhead' ? `下山口は${goal.name}` : `目的地は${goal.name}`}（${(route.length / 1000).toFixed(1)} km）` : '自由に歩く'}`, 'info');
  if (o.real && rd) say(s, `${rd.y}年${rd.m}月${rd.d}日の、本物の天気で歩く`, 'info');
  if (s.light < 0.3) say(s, `${startHour % 24 < 12 ? 'まだ暗い' : '日が暮れて暗い'}。ヘッドランプをつけて歩こう`, 'info');
  // 富士山：通行料を払って入る
  if (terrain.region.id === 'fuji' && !o.quiet) {
    const e = fujiEntry({ stops: stopNames, season: seasonId, month: season.month, day: season.day, startHour, hut: true, level: 99, money: player.money, people: 1, weekend: false });
    if (e?.fee) {
      const yen = Math.min(player.money, e.fee * (1 + s.party.length));
      player.money -= yen; s.stats.spent += yen;
      say(s, `ゲートで通行料を払った（${yen.toLocaleString()} 円・${FUJI_RULE.year}年の決まり）。小屋では「急がず、深く息をして」と声をかけられた`, 'info', 2);
    }
  }
  if (o.after) { s.soak = 0.8; s.off.rainMm = 55; say(s, `${o.after === 'typhoon' ? '台風' : '大雨'}のあと。沢の水が多く、落石や崩れも起こりやすい。沢の近くでは特に気をつけよう`, 'warn', 3); }
  if (!has(s.gear, 'water')) say(s, '水を持っていない！ 小屋で買えるまでのどが渇く', 'warn');
  if (o.book) s.app.book = o.book.flatMap((hut, night) => (hut ? [{ hut, night, state: 'held' as const, called: false }] : []));
  if (o.turn) s.app.turn = { ...o.turn, state: 'wait', near: false };
  // 冬の行程・残雪期の上級者向けコース：その日の泊まる所に着いていなければ引き返す時刻と、難しい区間の手前の小屋
  const course = courseById(o.course ?? ''), back = seasonId === 'spring' ? course?.spring?.back : undefined;
  const sp0 = course && seasonPlan(course, seasonId), turnBack = sp0?.turnBack, leave = sp0?.leave;
  if (turnBack !== undefined) {
    (s as TurnBackState).turnBack = { at: turnBack, warned: -1, back, leave };
    if (leave) say(s, `${leave}。${clockText(turnBack)} までに山頂を出て、下り始めよう`, 'warn', 2.5);
    else if (!back && seasonId !== 'winter') say(s, `上級者向けの行程。${turnBack}時までに山頂に着けなければ、引き返そう`, 'warn', 2.5);
    else say(s, seasonId === 'winter' ? `冬は日が短い。${turnBack}時までにその日の泊まる所に着けなければ、引き返そう`
      : `残雪期は上級者向けのコース。${turnBack}時までに泊まる所に着けないとき、${back!.at}で雪の状態が悪いときは、引き返そう`, seasonId === 'winter' ? 'info' : 'warn');
  }
  if (!s.sandbox) s.hives = placeHives(s, seed);
  if (!s.sandbox && !o.real) {
    const hot = hotDay(terrain.region.id, season.month, seed);
    if (hot) { s.weather.hot = hot; s.weather.now.temp += hot; say(s, '今日は猛暑日の予報。熱中症に気をつけて、早い時間に歩こう', 'warn', 1.5); }
  }
  return s;
}

type TurnBackState = GameState & { turnBack?: { at: number; warned: number; back?: { at: string; to: string; why: string }; leave?: string } };

/** 残雪期の上級者向けコース：難しい区間の手前の小屋に着いたら、引き返す案内を 1 回だけ出す（進むかどうかは自分で決める） */
function checkBackHut(s: GameState) {
  const tb = (s as TurnBackState).turnBack, b = tb?.back;
  if (!b || s.player.mode !== 'walk') return;
  const h = placeByName(s.terrain, b.at);
  if (!h || Math.hypot(h.x - s.player.x, h.z - s.player.z) > 45) return;
  tb.back = undefined;
  say(s, `この先は残雪期の難所：${b.why}。技術・アイゼン・ピッケル・天気のどれかに不安があれば、${b.to}へ引き返そう`, 'warn', 2);
}

/** 間違えやすい分岐の道標：読めたら知らせる。ガスの中では、近づかないと気づかない（1 回の山行で 1 度だけ） */
function readPost(s: GameState) {
  const p = s.player;
  if (p.mode !== 'walk' || s.inside) return;
  for (const q of guideposts(s.terrain)) {
    if (!q.tricky || s.readPosts.includes(q.id) || Math.hypot(q.x - p.x, q.z - p.z) > readRange(s.weather.now.fog)) continue;
    s.readPosts.push(q.id);
    say(s, `間違えやすい分岐。${q.tricky}。道標：${q.arms.slice(0, 3).map((a) => `${a.name} ${a.km.toFixed(1)}km`).join('、')}`, 'warn', 2);
  }
}

/** 冬の行程の「引き返す時刻」を過ぎても、泊まれる所の外を歩いていたら 1 日 1 回だけ知らせる */
function checkTurnBack(s: GameState) {
  const tb = (s as TurnBackState).turnBack;
  // 自分で決めた時刻があるときは、そちらで知らせる（safety.ts）
  if (!tb || (s.app.turn && s.day === 0) || tb.warned === s.day || s.clock < tb.at || s.clock > 20) return;
  if (s.player.mode !== 'walk' || s.atHut) return;
  tb.warned = s.day;
  if (tb.leave) { say(s, `${clockText(tb.at)} を過ぎた。${tb.leave}。まだ稜線にいるなら、もう下り始めよう`, 'warn', 2); return; }
  say(s, `引き返す時刻（${tb.at}時）を過ぎた。今日の泊まる所まで遠ければ、引き返すか近くの小屋・テント場に泊まろう`, 'warn', 2);
}

export const doyOf = (s: GameState) => dayOfYear(s.season.month, s.season.day) + s.day;

/** 事故の最中など、早送りしてはいけないとき */
export function urgentReason(s: GameState): string | null {
  const p = s.player;
  if (p.mode === 'slide') return '滑落中';
  if (p.mode === 'down') return '転倒';
  if (s.quake) return '地震';
  if (gustOn(s)) return '突風';
  if (s.rocks.some((r) => !r.resting)) return '落石';
  if (s.animals.some((a) => a.kind === 'bear' && Math.hypot(a.x - p.x, a.z - p.z) < 60)) return 'クマ';
  return null;
}

/** 実時間 dtReal 秒ぶん進める（早送りのぶん、ゲーム内の時間はもっと進む） */
export function step(s: GameState, input: Input, dtReal: number) {
  const p = s.player;
  s.realT += dtReal;
  for (const a of input.actions) doAction(s, a);
  if (ENDED.includes(p.mode)) return;
  if (s.watch) {
    if (watchTick(s, dtReal, (x) => say(s, x, 'good', 3), (sec) => passTime(s, sec))) return;
    input = { ...input, mx: 0, mz: 0, hurry: false };
  }
  if (s.inside) {
    // 小屋の中：歩くのは部屋の中だけ。外の自分は入口に立ったまま
    stepInside(s, input, dtReal);
    input = { ...input, mx: 0, mz: 0, hurry: false };
    s.auto = false;
  }
  checkTurnBack(s);
  checkBackHut(s);
  readPost(s);
  // 小槍：確保の支点を作るのを待つ時間
  if (s.koyari?.pend) { const w = s.koyari.pend; s.koyari.pend = 0; passTime(s, w); }
  const reason = urgentReason(s);
  s.slowReason = reason;
  // 見る・選ぶできごとのあいだは ×1 に留め、終わったら元の早さに戻す（hold.ts）
  s.held = stepHold(s, dtReal, !!reason);
  // ヘリが近くで降りてくる・吊り上げているあいだと、ハチの巣のそばは、そのあとも早送りを弱めておく
  s.scaleCap = reason ? null : heliCap(s);
  if (!reason && s.hives.some((h) => (h.stage === 1 || h.stage === 2) && Math.hypot(h.x - p.x, h.z - p.z) < 25)) s.scaleCap = Math.min(s.scaleCap ?? Infinity, 3);
  // 小槍の岩場では、手の操作が間に合うように
  if (!reason && (s.koyari?.stage === 'up' || s.koyari?.stage === 'down')) s.scaleCap = Math.min(s.scaleCap ?? Infinity, 3);
  // 小屋の中を歩いているあいだに、何時間もたってしまわないようにする
  // ハシゴ待ちの列では、待つあいだだけ早送りにする
  const walk = strollRate(s, dtReal);
  const scale = reason ? 1 : s.held ? walk : s.queue && p.blocked?.startsWith('順番') ? Math.max(s.timeScale, 60) : s.inside ? Math.min(s.timeScale, 10) : Math.min(walk, s.scaleCap ?? Infinity);
  s.rate = scale;
  let remain = Math.min(dtReal, 0.1) * scale;
  const maxSub = scale <= 1 ? 0.05 : scale <= 3 ? 0.1 : 0.5;
  let guard = 0;
  while (remain > 1e-6 && guard++ < 600) {
    const h = Math.min(remain, maxSub);
    substep(s, input, h);
    remain -= h;
    if (ENDED.includes(p.mode)) break;
    if (scale > 1 && (urgentReason(s) || (!s.held && heldNow(s)))) break;
  }
}

/** 時刻を直接変える（確認モード）。日付はそのまま */
export function setHour(s: GameState, hour: number) {
  const h = ((hour % 24) + 24) % 24;
  s.hours = Math.floor(s.hours / 24) * 24 + h;
  s.clock = h;
  s.sun = sunPosition(doyOf(s), s.clock, s.terrain.region.sun);
  s.moon = moonAt(doyOf(s), s.clock, s.terrain.region.sun, s.moonYear);
  s.light = daylight(s.sun.elev);
}

function advanceClock(s: GameState, dt: number) {
  s.t += dt;
  s.hours += dt / 3600;
  s.clock = s.hours % 24;
  s.day = Math.floor(s.hours / 24);
  s.sun = sunPosition(doyOf(s), s.clock, s.terrain.region.sun);
  s.moon = moonAt(doyOf(s), s.clock, s.terrain.region.sun, s.moonYear);
  s.light = daylight(s.sun.elev);
  stepGround(s, dt);
  stepCover(s, dt);
  stepSnow(s, dt);
  stepWind(s, dt);
}

function substep(s: GameState, input: Input, dt: number) {
  const p = s.player, t = s.terrain;
  advanceClock(s, dt);
  stepWeather(s.weather, s.hours, dt, s.player.y < s.terrain.region.ridgeY);
  if (s.player.fit.skills?.includes('forecast')) readSky(s);
  if (Math.floor(s.t / 4) !== Math.floor((s.t - dt) / 4)) { stepSkyShow(s, (x) => say(s, x, 'good', 3)); stepSkyExtras(s, (x) => say(s, x, 'good', 3)); }

  // ハプニング（地震）。ほかのできごとの最中や、そのすぐあとには起こさない
  stepCalm(s, dt);
  if (s.koyari) { /* 小槍では起こさない */ } else if (s.autoQuake && !s.quake && s.t >= s.nextQuakeAt && !incidentBusy(s)) {
    startQuake(s);
    s.nextQuakeAt = s.t + range(s.rng, 240, 480);
  } else if (!incidentBusy(s) && s.hazardLevel > 0 && s.rng() < (dt / 3600) * 0.015 * s.hazardLevel) startQuake(s);

  const g = groundAt(t, p.x, p.z);
  const exposure = exposureAt(t, p.x, p.z);
  const [gx, gz] = gradAt(t, p.x, p.z);
  const slope = Math.hypot(gx, gz);
  const shake = shakeAmp(s.quake);
  // 背負っている重さ（感じ方の違いも入れる）
  const kg = carriedKg(s) * (p.fit.loadMul ?? 1);

  // ---- 動き
  p.moving = false;
  p.blocked = null;
  if (hoisting(s)) leaveHut(s);
  if (p.mode !== 'slide' && hoisting(s)) {
    // 救助ヘリの真下：隊員が来るまで動かずに待つ
    p.speed = 0;
    s.auto = false;
  } else if (p.mode === 'slide') {
    if (input.actions.includes('arrest')) pressArrest(s);
    if (slideStep(s, dt)) { endSlide(s); rejoinAfterSlide(s); }
  } else if (p.mode === 'down' || p.mode === 'treat') {
    p.modeT -= dt;
    p.speed = 0;
    if (p.modeT <= 0) {
      if (p.mode === 'treat') finishAid(s);
      p.mode = 'walk';
    }
  } else if (p.mode === 'bivouac' || p.mode === 'rest') {
    p.speed = 0;
    if (Math.hypot(input.mx, input.mz) > 0.3) {
      say(s, p.mode === 'rest' ? '休憩を終えて歩き出した' : 'ビバークをやめて歩き出した', 'info');
      p.mode = 'walk';
    }
  } else if (p.mode === 'walk') {
    if (s.koyari) railStep(s, input, dt); else walk(s, input, dt, kg);
  }

  // ---- 足を滑らせる判定
  if (!s.koyari && (p.mode === 'walk' || p.mode === 'bivouac' || p.mode === 'rest')) {
    const wind = windNow(s, exposure) * (p.mode === 'bivouac' ? 0.15 : 1) * (s.wind.brace > 0 ? 0.3 : 1);
    const dark = lampLight(s) < 0.4 ? (p.lampOn && s.gear.lampHours > 0 ? (p.lampRed ? 0.45 : 0.2) : 1) * (1 - s.light) : 0;
    const rocky = g.surf === S.ROCK || g.surf === S.SCREE;
    // ハシゴの上とその両端の踊り場では、ハシゴや鎖をつかんでいる。±3 m で測る傾きはハシゴの高さを拾って
    // 足場そのものより急になるので、45° までとして扱う
    // 穂先の岩棚（登り専用・下り専用の道の上）では、足場は道に沿って傾いた岩棚で、鎖をつかんでいる。
    // ±3 m で測ると横の岩壁まで拾うので、道に沿った傾きを ±0.75 m で測り、横の傾きは足場の分（31° まで）として扱う
    let slipSlope = g.nearLadder ? Math.min(slope, 1) : slope;
    if (g.way && !g.nearLadder) {
      const e = 0.75, w = g.way;
      const along = (heightBase(t, p.x + w.dx * e, p.z + w.dz * e) - heightBase(t, p.x - w.dx * e, p.z - w.dz * e)) / (2 * e);
      const cross = -gx * w.dz + gz * w.dx;
      slipSlope = Math.min(slope, Math.hypot(along, Math.min(Math.abs(cross), 0.6)));
    }
    const off = offRate(s, kg, dark, shake);
    const hurt = 1 + 0.8 * (p.hurt?.ankle ?? 0) + 0.6 * (p.hurt?.head ?? 0);
    const ford = off === null && !s.sandbox ? fordNow(s) : null, iced = g.ladder || g.chain ? 1 + 1.2 * rimeAt(s, p.y, exposure) : 1;
    // 霜のおりた木の床と、落ち葉の積もった坂は、少し滑りやすい
    const cold = frostSlip(s, g.board || onWood(s)) * (slope > 0.2 && !g.board ? 1 + 0.4 * litterUnder(t, p.x, p.z) : 1);
    const rate = off ?? (ford?.slip ?? 1) * iced * cold * hatchoIce(s) * hurt * sandSlip(g, p.pace === 'fast') * (p.fit.slipMul ?? 1) * (rocky ? p.fit.rockSlipMul ?? 1 : 1) * (dark > 0.3 ? p.fit.nightSlipMul ?? 1 : 1) * slipRate({
      surf: g.surf, slope: slipSlope, tired: Math.max(p.breath / 100, p.fatigue / 100, legsTired(s, p.grade < -0.08)), packKg: kg, wind, exposure,
      wet: s.weather.now.rain > 0.3, moving: p.moving, hurry: p.pace === 'fast', careful: p.careful || p.mode !== 'walk',
      shake, fracture: p.fracture, mental: p.mental, dark,
      icyNoCrampons: g.snow > 0.12 && s.season.icy && !has(s.gear, 'crampons') && !(has(s.gear, 'spikes') && slope < 0.47), poles: has(s.gear, 'poles'),
      level: s.hazardLevel === 0 ? 0.15 : s.hazardLevel,
    });
    // ほかのできごとの最中・すぐあとは滑らない（地震の揺れで足をとられるのは、地震の最中でもよい）
    // ハシゴ・鎖にしがみついている間は、滑るかわりに握力で耐える（rockfall.ts）
    const free = !s.watch && (!incidentBusy(s) || (!!s.quake && s.calm <= 0)) && !s.quake?.clinging;
    if (free && s.rng() < 1 - Math.exp(-rate * dt)) {
      // ハシゴの上では、足を踏み外しても手で段をつかんでいる（三点支持）。疲れ・シャリバテ・冬の素手・急ぎ足だと手も離れる
      const sk = p.fit.skills ?? [];
      const hold = g.ladder && p.mode === 'walk' && shake <= 0.1 && s.rng() < clamp((p.careful ? 0.97 : 0.9)
        - 0.5 * Math.max(0, (p.fatigue - 60) / 40) - (p.energy < 200 ? 0.2 : 0) - (p.pace === 'fast' ? 0.15 : 0)
        - (s.season.id === 'winter' && !has(s.gear, 'gloves') ? 0.25 : 0) + (sk.includes('gorilla') ? 0.1 : 0), 0, 0.99);
      if (hold) {
        p.mental = Math.max(0, p.mental - 6);
        p.breath = Math.min(100, p.breath + 15);
        say(s, 'ハシゴで足を踏み外した！ 段をつかんで耐えた。三点支持で一歩ずつ', 'warn', 2);
      } else {
        const cause = shake > 0.1 ? '揺れで足をとられた' : g.ladder ? 'ハシゴで足を踏み外し、手が離れた' : p.fatigue > 80 ? '疲れて足がもつれた' : dark > 0.5 ? '暗くて足を踏み外した' : '足を滑らせた';
        if (off !== null) offFall(s, cause); else triggerSlip(s, cause);
      }
      markIncident(s);
    }
    if (p.mode === 'walk') snowMoved(s, p.moving ? p.speed * dt : 0, kg, incidentBusy(s));
    if (off !== null && p.mode === 'walk') offGroundEvents(s, p.moving ? p.speed * dt : 0, incidentBusy(s));
    else if (p.mode === 'walk') trailAvalanche(s, p.moving ? p.speed * dt : 0, incidentBusy(s));
  }
  if (!s.koyari) avyNotice(s);

  // 雨でたまり、12 時間で 1/e に乾く（目安）
  s.soak = clamp(s.soak * Math.exp(-dt / 43200) + s.weather.now.rain * (dt / 7200), 0, 1);
  stepLeech(s, dt);
  stepHives(s, dt);
  if (!s.koyari) { stepBear(s, dt); stepLost(s, dt); }
  stepMapRead(s);
  stepSpell(s, dt, doyOf(s), exposure);
  if (!s.koyari) naturalFall(s, dt, incidentBusy(s));
  if (s.quake) quakeStep(s, dt);
  if (s.rocks.length) rocksStep(s, dt);
  physiology(s, dt, kg, exposure);
  // 小槍へ行くあいだ、仲間は山荘で待つ
  if (s.party.length && !s.koyari) stepParty(s, dt);
  const quiet = (s as GameState & { quiet?: boolean }).quiet;
  // 小屋の中にいるあいだは、外の人・動物は動かさない
  stepQueue(s, dt);
  if (!quiet && !s.inside) { stepNpcs(s, dt); stepAnimals(s, dt); }
  checkPlace(s);
  if (s.rescue) stepRescue(s, dt);
  stepHelis(s, dt);
  thunder(s, dt, exposure);
  stepHoken(s);

  s.stats.maxAlt = Math.max(s.stats.maxAlt, p.y);
  s.stats.minHp = Math.min(s.stats.minHp, p.hp);
  if (p.moving) s.stats.walkT += dt;
  s.stats.maxKg = Math.max(s.stats.maxKg, carriedKg(s));
  // ヘルメット必携の区間にいた時間・かぶっていなかった時間
  if (s.zone?.level === 2) { s.stats.zoneT += dt; if (!p.helmetOn) s.stats.helmetBad += dt; }
  s.env.signal = signalOf(s);
  stepApp(s, dt, say);
  if (s.app.t === 0 && !s.sandbox) stepSafety(s, say);
  s.env.surfName = SURFACES[g.surf].name + (g.snow > 0.12 && g.onTrail ? '（雪の登山道）' : '');
  s.env.slopeDeg = Math.atan(slope) * 57.3;
  s.env.exposure = exposure;
  s.env.snow = g.snow;
  if (p.hp <= 0) {
    p.hp = 0;
    end(s, 'dead', '力尽きた……（遭難死）');
  }
}

/** ヘッドランプなしでの明るさ（月明かりを少し足す） */
const lampLight = (s: GameState) => Math.max(s.light, 0.05 + 0.15 * moonlight(s.moon, s.weather.now.cloud));

/** 自動で歩くときの向き（経路を数 m 先までたどった点へ） */
/**
 * 自分のルートの、いま歩いているあたり（少し前から先 60 点まで）までの水平の距離。
 * 次の山頂より先（槍ヶ岳なら下り専用の道）は数えない
 */
function routeDistNear(s: GameState, x: number, z: number): number {
  const r = s.route!, P = r.pts;
  let end = Math.min(P.length - 1, s.routeIdx + 60);
  r.stops.forEach((q, k) => { if (q.kind === 'peak' && r.stopIdx[k] >= s.routeIdx && r.stopIdx[k] < end) end = r.stopIdx[k]; });
  let d = Infinity;
  for (let i = Math.max(0, s.routeIdx - 8); i < end; i++) {
    const a = P[i], b = P[i + 1], ex = b.x - a.x, ez = b.z - a.z, L2 = ex * ex + ez * ez;
    const u = L2 > 0 ? clamp(((x - a.x) * ex + (z - a.z) * ez) / L2, 0, 1) : 0;
    d = Math.min(d, Math.hypot(a.x + ex * u - x, a.z + ez * u - z));
  }
  return d;
}

/**
 * 滑り落ちて、自分のルート（高さも合う所）から離れた所に止まったとき、ルートを今いる所から引き直す。
 * ルートのままだと、自動歩行が十数 m 上のルートの点へまっすぐ向かい、急な斜面（槍の穂先では岩壁）に止められて動けなくなる。
 * 引き直すと、まずいちばん近い道の点へ向かう（道へ戻る向きなら、手も使ってよじ登れる）。
 * 大キレットの通しテストが乱数しだいで落ちていた（槍の穂先で種 17、大切戸の先で種 30）
 */
function rejoinAfterSlide(s: GameState) {
  const t = s.terrain, p = s.player, r = s.route;
  if (!r || s.freeRoam || ENDED.includes(p.mode) || p.lost) return;
  const P = r.pts;
  let d = Infinity;
  for (let i = Math.max(0, s.routeIdx - 8); i < Math.min(P.length - 1, s.routeIdx + 60); i++) {
    const a = P[i], b = P[i + 1], ex = b.x - a.x, ez = b.z - a.z, L2 = ex * ex + ez * ez;
    const u = L2 > 0 ? clamp(((p.x - a.x) * ex + (p.z - a.z) * ez) / L2, 0, 1) : 0;
    d = Math.min(d, Math.hypot(a.x + ex * u - p.x, a.z + ez * u - p.z, a.y + (b.y - a.y) * u - p.y));
  }
  if (d < 2.5) return;
  (s as GameState & { backToTrail?: boolean }).backToTrail = true;
  const rest = r.stops.filter((_q, k) => r.stopIdx[k] > s.routeIdx);
  if (!rest.length) return;
  const here: Place = { id: 'here', name: '現在地', kind: 'area', kana: '', x: p.x, z: p.z, y: p.y };
  const nr = planOpen(t, [here, ...rest], s.season, (k) => s.collapses.some((q) => Math.hypot(t.graph.x[k] - q.x, t.graph.z[k] - q.z) < q.r + 2));
  if (!nr) return;
  s.route = snowRoute(t, nr, s.season);
  s.lost.astray = null;
  s.routeIdx = 0;
}

/** 経路の i 番目の前後が木道か */
function boardAhead(s: GameState, i: number): boolean {
  const g = s.terrain.graph, P = s.route!.pts;
  for (let k = Math.max(0, i - 1); k <= Math.min(P.length - 1, i + 2); k++) {
    const n = P[k].node;
    if (n >= 0 && s.terrain.trails[g.trail[n]]?.pts[g.pt[n]]?.feat === 'board') return true;
  }
  return false;
}

/** 短い橋の上か、そのたもと。先の点へ斜めに向かうと、手すりに当たって進まなくなる */
const spanAhead = (s: GameState) => s.terrain.spans.some((b) => { const [u, v] = spanUV(b, s.player.x, s.player.z); return u > -3 && u < b.len + 1 && Math.abs(v) < 3; });

/** 石垣で囲んだ庭と、その石段のたもと（燕山荘）。4 m 先へ斜めに向かうと、石段のわきの石垣やテーブルに当たって進まなくなる */
const yardAhead = (s: GameState) => { const { x, z } = s.player; return !!s.terrain.sites?.yards.some((y) => x > y.box[0] - 6 && z > y.box[1] - 6 && x < y.box[2] + 3 && z < y.box[3] + 3); };

/** 自動歩行で、つづら折りの角を切ろうとして急な斜面に止められた所。そこから 12 m のあいだは、道の線に沿って歩く */
type Hug = GameState & { hug?: { x: number; z: number } };
const hugAhead = (s: Hug) => !!s.hug && (Math.hypot(s.player.x - s.hug.x, s.player.z - s.hug.z) < 12 || !!(s.hug = undefined));
const steepStop = (s: Hug) => { if (!s.auto) return; s.hug = { x: s.player.x, z: s.player.z }; astrayStuck(s); };

function autoDir(s: GameState): [number, number] | null {
  const r = s.route, p = s.player;
  if (!r) return null;
  // 分岐でまちがえた道を進んでいる・戻っているあいだ
  const wrong = astrayDir(s);
  if (wrong) return wrong;
  s.routeIdx = advanceProgress(r, p.x, p.z, s.routeIdx, p.y);
  const i0 = s.routeIdx;
  if (i0 >= r.pts.length - 1) return null;
  // 滑り落ちて道のすぐ外に止まったあとは、まずいちばん近い道の点へまっすぐ戻る（rejoinAfterSlide が印をつける）。
  // 道に沿った先の点へ斜めに向かうと、道へ近づく向きにならず（手を使ってよじ登れない）、急な斜面に止められる
  const Yz = s.terrain.yari;
  const sb = s as GameState & { backToTrail?: boolean };
  if (sb.backToTrail) {
    const td = trailDistAt(s.terrain, p.x, p.z);
    if (groundAt(s.terrain, p.x, p.z).onTrail || td <= 0.8 || td >= 8) sb.backToTrail = false;
    else if (!(Yz && Math.abs(p.x - Yz.x) < 110 && Math.abs(p.z - Yz.z) < 110)) {
      const h = nearestTrail(s.terrain, p.x, p.z);
      return [h.pt.x - p.x, h.pt.z - p.z];
    }
  }
  if (Math.hypot(r.pts[i0].x - p.x, r.pts[i0].z - p.z) > 18) return [r.pts[i0].x - p.x, r.pts[i0].z - p.z];
  // 道に沿って 4 m 以上、かつ今の位置から 3 m 以上離れた点をめざす（つづら折りで止まらない）
  // 3 m 以内まで来た点は「通った」ことにして進みも進める。こうしないと、ヘアピンの角の手前で
  // めざす点が角と角の先（背中側）とを行き来して、同じ所で足踏みしつづける
  // ハシゴは水平にはほとんど進まずに高さだけ変わるので、4 m 先まで読むと上（下）の岩棚へ斜めに近道して
  // 切り立った岩に出てしまう。ハシゴの向こうの端は、水平に近くても飛ばさず、まずそこをめざす
  const P = r.pts;
  // （ゆるい傾きで長く続くハシゴは、ふつうの急な道と同じに扱う）
  const ladderEnd = (k: number) => {
    if (k <= 0) return false;
    const dy = Math.abs(P[k].y - P[k - 1].y);
    return dy > 2.5 && dy > 2 * Math.hypot(P[k].x - P[k - 1].x, P[k].z - P[k - 1].z)
      && groundAt(s.terrain, (P[k].x + P[k - 1].x) / 2, (P[k].z + P[k - 1].z) / 2).ladder;
  };
  // 山頂は、その点まで行ってから先へ（槍ヶ岳の頂上は狭く、下りの道がハシゴの出口のすぐ横へ戻ってくるので、
  // 先の点を「近い」として山頂を踏まずに引き返さない）
  let cap = P.length - 1;
  r.stops.forEach((q, k) => { if (q.kind === 'peak' && r.stopIdx[k] >= i0 && r.stopIdx[k] < cap) cap = r.stopIdx[k]; });
  // 槍の穂先は、道（ペンキの印）から 1.3 m より外は岩壁。4 m 先をめざすと、つづら折りの角を切って岩壁に出るので、
  // 道の上でいちばん近い所から、道に沿って 1.6 m 先をめざす。ハシゴの向こうの端と山頂では、いったんそこをめざす
  // 木道も同じ：板の幅は 60 cm ほどなので、4 m 先をめざして角を切ると板から 1 m も外れる
  const Y = s.terrain.yari;
  const nearYari = !!Y && Math.abs(p.x - Y.x) < 110 && Math.abs(p.z - Y.z) < 110;
  if (nearYari || boardAhead(s, i0) || spanAhead(s) || yardAhead(s) || hugAhead(s)) {
    let lim = cap;
    if (lim <= i0) {
      if (Math.hypot(P[lim].x - p.x, P[lim].z - p.z) >= 3) return [P[lim].x - p.x, P[lim].z - p.z];
      lim = P.length - 1;
      r.stops.forEach((q, k) => { if (q.kind === 'peak' && r.stopIdx[k] > i0 && r.stopIdx[k] < lim) lim = r.stopIdx[k]; });
    }
    // 道の上のいちばん近い所（ハシゴは上下に重なるので、高さの違いも距離に入れる）
    let bk = i0, bf = 0, bd = Infinity;
    // 木道では今の点から前だけを見る（小屋への枝道の折り返しで、行きの道を選ぶと向きが打ち消し合って止まる）
    for (let k = nearYari ? Math.max(0, i0 - 1) : i0; k < Math.min(lim, i0 + 10); k++) {
      const a = P[k], b = P[k + 1], ex = b.x - a.x, ez = b.z - a.z, L2 = ex * ex + ez * ez;
      const f = L2 > 0 ? clamp(((p.x - a.x) * ex + (p.z - a.z) * ez) / L2, 0, 1) : 0;
      const d = Math.hypot(a.x + ex * f - p.x, a.z + ez * f - p.z, a.y + (b.y - a.y) * f - p.y);
      if (d < bd) { bd = d; bk = k; bf = f; }
    }
    // 穂先で滑り落ちて、道の外の岩に止まったとき：先の点へ斜めに向かうと、道へ近づく向きにならず岩壁に止められたまま動けない
    // （種 17 で、ハシゴの脇に 2 時間立ちつくして倒れた）。まず、いちばん近い道の点へまっすぐ戻る
    if (nearYari) {
      const a = P[bk], b = P[bk + 1], qx = a.x + (b.x - a.x) * bf - p.x, qz = a.z + (b.z - a.z) * bf - p.z;
      if (Math.hypot(qx, qz) > 0.8 && spireWallAt(s.terrain, p.x, p.z) && !groundAt(s.terrain, p.x, p.z).onTrail) return [qx, qz];
    }
    if (bk > s.routeIdx) s.routeIdx = bk;
    let k = bk, f = bf, rem = 1.6;
    for (;;) {
      const a = P[k], b = P[k + 1], L = Math.hypot(b.x - a.x, b.z - a.z), left = L * (1 - f);
      const ladderFar = Math.abs(b.y - p.y) > 2.5 && ladderEnd(k + 1);
      if (left > rem && L > 0) {
        const g = f + rem / L;
        return [a.x + (b.x - a.x) * g - p.x, a.z + (b.z - a.z) * g - p.z];
      }
      if (ladderFar) {
        // ハシゴの向こうの端をめざすときは、まずこちらの端に寄る（横から斜めに取り付くと切り立った岩に阻まれる）
        const lx = b.x - a.x, lz = b.z - a.z, L2 = lx * lx + lz * lz || 1;
        const t2 = clamp(((p.x - a.x) * lx + (p.z - a.z) * lz) / L2, 0, 1);
        const off = Math.hypot(a.x + lx * t2 - p.x, a.z + lz * t2 - p.z);
        if (off > 0.3 && Math.hypot(a.x - p.x, a.z - p.z) > 0.25) return [a.x - p.x, a.z - p.z];
        return [b.x - p.x, b.z - p.z];
      }
      if (k + 1 >= lim || k + 1 >= P.length - 1) return [b.x - p.x, b.z - p.z];
      rem -= left; k++; f = 0;
    }
  }
  let i = i0, acc = 0;
  while (i < P.length - 1) {
    const high = Math.abs(P[i].y - p.y) > 2.5 && ladderEnd(i);
    const near = Math.hypot(P[i].x - p.x, P[i].z - p.z) < 3 && !high;
    if (near && i > s.routeIdx) s.routeIdx = i;
    if (i >= cap && !near) break;
    if (acc >= 4 && !near) break;
    if (high) break;
    acc += Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z);
    i++;
  }
  // ハシゴの向こうの端をめざすときは、まずこちらの端に寄る。横から斜めに取り付くと切り立った岩に阻まれる
  const b = P[i], a = P[i - 1];
  if (a && Math.abs(b.y - p.y) > 2.5 && ladderEnd(i)) {
    const lx = b.x - a.x, lz = b.z - a.z, L2 = lx * lx + lz * lz || 1;
    const f = clamp(((p.x - a.x) * lx + (p.z - a.z) * lz) / L2, 0, 1);
    const off = Math.hypot(a.x + lx * f - p.x, a.z + lz * f - p.z);
    if (off > 0.3 && Math.hypot(a.x - p.x, a.z - p.z) > 0.25) return [a.x - p.x, a.z - p.z];
  }
  return [b.x - p.x, b.z - p.z];
}

/** 突風で横へ押される。ハシゴ・鎖・穂先の上では動かさず、崖のマスへは入れない */
function shove(s: GameState, ex: number, dt: number) {
  const p = s.player, t = s.terrain, [vx, vz] = pushOf(s, ex);
  if (!vx && !vz) return;
  const g = groundAt(t, p.x, p.z);
  if (g.ladder || g.chain || g.way) return;
  const x = p.x + vx * dt, z = p.z + vz * dt;
  if (cliffAt(t, x, z) || hutsNear(t, x, z, 4).some((h) => insideHut(h, x, z, 0.4)) || (t.yari && spireWallAt(t, x, z))) return;
  p.x = clamp(x, 3, t.width - 3); p.z = clamp(z, 3, t.depth - 3); p.y = standY(t, p.x, p.z);
}

function walk(s: GameState, input: Input, dt: number, kg: number) {
  const p = s.player, t = s.terrain;
  let mx = input.mx, mz = input.mz, autoTo = 0;
  // クマの前での行動（下がる・隠れる・防御・もみ合い）。下がる・隠れるは、手で動かせばやめられる
  if (s.bear.act && Math.hypot(mx, mz) > 0.3 && s.bear.act !== 'fight' && s.bear.t > 0.8) s.bear.act = null;
  const bw = bearWalk(s);
  if (bw) {
    p.heading = bw.face;
    if (!bw.mx && !bw.mz) { p.speed = 0; p.metabolicW = BASAL_W * 2; return; }
    mx = bw.mx; mz = bw.mz;
  }
  if (Math.hypot(mx, mz) > 0.3) {
    if (s.auto) { s.auto = false; say(s, '自動歩行をやめた（手で操作）', 'info'); }
  } else if (s.auto && s.heat.rest) {
    // 暑さで熱がたまったら、引くまで立ち止まる
    p.speed = 0; p.metabolicW = BASAL_W * 1.1; p.blocked = '暑いので休んで、体の熱を逃がしています';
    return;
  } else if (s.auto) {
    const d = autoDir(s);
    if (d) { mx = d[0]; mz = d[1]; autoTo = Math.hypot(mx, mz); }
    else { s.auto = false; mx = mz = 0; }
  }
  const len = Math.hypot(mx, mz);
  p.metabolicW = BASAL_W * 1.25;
  // 揺れている間はハシゴ・鎖にしがみついて動けない
  if (s.quake?.clinging) {
    p.speed = 0;
    p.blocked = 'しがみついて揺れに耐えている';
    p.metabolicW = BASAL_W * 3;
    return;
  }
  if (p.gasp > 0) {
    p.gasp -= dt;
    p.speed = 0;
    if (p.gasp <= 0 && s.t - ((s as GameState & { gaspSaid?: number }).gaspSaid ?? -1e9) < 60) say(s, '息が整った', 'info');
    return;
  }
  const ex0 = exposureAt(t, p.x, p.z);
  // かがんで突風に耐えている間は動かない
  if (s.wind.brace > 0) { p.speed = 0; p.blocked = s.wind.gust ? 'かがんで突風に耐えています' : ''; p.metabolicW = BASAL_W * 2; return; }
  if (s.wind.gust) shove(s, ex0, dt);
  if (len < 0.1) { p.speed = 0; p.grade = 0; return; }
  const dx = mx / len, dz = mz / len;
  // 2 m 先の高さで急さを見る。自動歩行でめざす点（ハシゴの端など）がもっと近いときは、その点の先の岩壁を見ないように近くを見る
  const look = autoTo ? clamp(autoTo, 0.6, 2) : 2;
  const hb = (x: number, z: number) => walkBase(t, x, z);
  // 短い橋の上では、手すりの外（沢の底）ではなく、手すりに沿った先の床を見る
  const rail = t.spans.length && spanOn(t.spans, p.x, p.z) ? spanBlock(t.spans, p.x, p.z, p.x + dx * look, p.z + dz * look) : null;
  const g = ((rail ? hb(rail.x, rail.z) : hb(p.x + dx * look, p.z + dz * look)) - hb(p.x, p.z)) / look;
  p.grade = g;
  p.heading = bw ? bw.face : Math.atan2(dx, dz);
  const here = groundAt(t, p.x, p.z), ahead = groundAt(t, p.x + dx * look, p.z + dz * look);
  // 登山道（鎖場・ハシゴを含む）の上なら、手も使えばかなり急でも登り下りできる
  // ハシゴは垂直に近い（75〜80 度）ので、2 m 先の高さの差がとても大きい。短いハシゴの端に立つと、
  // 足もとも 2 m 先もハシゴの外になるので、すぐ前（50 cm 先）がハシゴかも見る
  const step = !here.ladder && !ahead.ladder && (here.chain || ahead.chain) ? groundAt(t, p.x + dx * 0.5, p.z + dz * 0.5) : null;
  let lim = here.ladder || ahead.ladder || step?.ladder ? 12 : here.chain || ahead.chain ? 3 : here.onTrail && ahead.onTrail ? 1.8 : 1;
  // 道のすぐ外（滑り落ちて止まった所など）から道へ戻るときは、手も使ってよじ登れる
  let back = false;
  if (!here.onTrail) {
    const d0 = trailDistAt(t, p.x, p.z);
    back = d0 < 8 && trailDistAt(t, p.x + dx * look, p.z + dz * look) < d0 - 0.5;
    if (back && lim < 2) lim = 2;
  }
  // 槍の穂先で滑り落ちて、自分のルートの脇（となりの道との間の岩など）に止まったとき：
  // 自分のルートへ近づく向きなら、岩をよじ登って戻れる（遠ざかる向き・となりの道へ渡る向きは岩壁で止まる）
  let rejoin = false;
  if (t.yari && s.route && Math.abs(p.x - t.yari.x) < 110 && Math.abs(p.z - t.yari.z) < 110) {
    const d0 = routeDistNear(s, p.x, p.z), d1 = routeDistNear(s, p.x + dx * 0.5, p.z + dz * 0.5);
    rejoin = d0 > 0.6 && d0 < 8 && d1 < d0 - 0.1;
    if (rejoin && lim < 2) lim = 2;
  }
  // コース外：崖へは入れない。急な所は、技術と装備が足りなければ止めて知らせる（offcourse.ts）
  const oc = gate(s, p.x + dx * look, p.z + dz * look, !!autoTo);
  if (oc?.block) {
    p.blocked = oc.block; p.speed = 0;
    if (s.auto && astrayStuck(s)) return;
    const w = s as GameState & { offSaid?: number };
    if (s.auto) { s.auto = false; say(s, `${oc.block}。自動歩行をやめました。緩い所を選んで登山道へ戻りましょう`, 'warn', 2.5); }
    else if (!s.off.ask && s.realT - (w.offSaid ?? -1e9) > 6) { w.offSaid = s.realT; say(s, oc.block, 'warn', 1.8); }
    return;
  }
  // 槍の穂先は登り専用・下り専用の道に分かれている（すれ違えないので逆には進まない）
  // 山頂の岩場の上は、どちらの道でもない（向きの注意は出さない）
  if (here.way && dx * here.way.dx + dz * here.way.dz < -0.6 && !(t.yari && topDist(t.yari, p.x, p.z) < 0.5)) {
    const w = s as GameState & { wayWarned?: number };
    if (s.t - (w.wayWarned ?? -1e9) > 40) {
      w.wayWarned = s.t;
      const upOnly = here.way.name.includes('登り');
      say(s, upOnly ? 'ここは登り専用の道。下りは隣の「下り専用」の道を使おう' : 'ここは下り専用の道。登りは隣の「登り専用」の道を使おう', 'warn');
    }
  }
  if (g > (oc ? oc.lim : TUNE.maxUp * lim)) { p.blocked = '急すぎて登れない'; p.speed = 0; steepStop(s); return; }
  if (g < -(oc ? oc.lim : TUNE.maxDown * lim)) { p.blocked = '崖だ。ここからは下れない'; p.speed = 0; steepStop(s); return; }
  const line = queueGate(s, dx, dz);
  if (line) { p.blocked = line; p.speed = 0; p.metabolicW = BASAL_W * 1.3; return; }
  const info = SURFACES[here.surf];
  const fj = t.region.id === 'fuji' ? fujiPace(s, here, g, dt, input.hurry || p.pace === 'fast') : null;
  let v = walkSpeed(g) * info.speed * (fj?.mul ?? 1) * (p.fit.speedMul ?? 1) * (oc ? oc.speed : 1);
  // 雪目で見えにくい・冬に手袋がなく手がかじかむ（鎖やピッケルをうまく使えない）
  if ((p.snowEye ?? 0) > 80) v *= 0.8;
  if (s.season.id === 'winter' && !has(s.gear, 'gloves') && (here.chain || here.snow > 0.12)) v *= 0.85;
  // キャラの得意・不得意：ゴリラは鎖場・ハシゴが大得意、大きな体はきゅうくつ、トレランは平らな所と下りを走る、クマは四つ足で急な所に強い
  const sk = p.fit.skills ?? [];
  if (here.chain || ahead.chain) v *= sk.includes('gorilla') ? 1.7 : sk.includes('giant') ? 0.75 : sk.includes('bear') ? 1.3 : 1;
  if (sk.includes('ultra') && g > -0.4 && g < 0.1 && !p.careful) v *= input.hurry ? 2 : 1.6;
  if (sk.includes('bear') && Math.abs(g) > 0.3) v *= 1.25;
  // 雪：冬は深い新雪（ラッセル）、残雪期は硬い雪（アイゼンが要る）
  if (here.snow > 0.12) {
    if (s.season.id === 'winter') {
      // 踏み跡の上は沈まない。踏み跡が消えていれば、ワカンと、先頭を代わる仲間が頼り
      v *= wadeMul(here.snow, traceAt(s, p.x, p.z, here.onTrail), has(s.gear, 'wakan'), s.party.length) / info.speed * 0.85;
    } else v *= (has(s.gear, 'crampons') ? 0.95 : 0.65) / info.speed * 0.85;
  }
  if (!s.sandbox) v *= fordNow(s)?.pace ?? 1;
  // 風：向かい風ほど遅く、強すぎると進めない（風の弱まる間に進む）
  {
    const pace = windPace(windNow(s, ex0), -(dx * Math.sin(s.wind.dir) + dz * Math.cos(s.wind.dir)));
    if (pace <= 0) { p.blocked = '風が強すぎて前へ進めません。弱まるのを待つか、風下へ下りましょう'; p.speed = 0; p.metabolicW = BASAL_W * 2.5; return; }
    v *= pace;
  }
  // けが・寒さ・暗さ・歩き方
  const arm = p.broken === 'arm';
  v *= p.fracture === 1 ? (arm ? 0.7 : 0.35) : p.fracture === 2 ? (arm ? 0.9 : 0.6) : 1;
  if (p.hurt) v *= (1 - 0.45 * p.hurt.ankle) * (1 - 0.2 * p.hurt.head);
  v *= (p.core < 34 ? 0.55 : p.core < 35.5 ? 0.8 : heatSpeed(p.core)) * stungSpeed(s) * legsSpeed(s, g);
  const dark = 1 - lampLight(s);
  if (dark > 0.5) v *= p.lampOn && s.gear.lampHours > 0 ? (p.lampRed ? 0.6 : 0.8) : 0.3;
  if (p.careful || s.bear.act === 'back' || hiveQuiet(s)) v *= 0.6;
  if (s.play === 'fast') v *= 2.5;
  // 自分と仲間の力に合わせて速さを抑える（重い荷物・急な登り・疲れ・高い所で遅くなる）
  const eta = info.eta * (here.snow > 0.12 ? 1.4 : 1);
  if (s.play === 'real') {
    const gentle = !!p.fit.skills?.includes('gentle');
    let target = PACE[input.hurry && !gentle ? 'fast' : p.pace].target;
    if (gentle) target = Math.min(target, 0.55);
    if (p.breath > 70) target *= 0.85;
    const capP = capacityOf(p, p.fit, p.y);
    const caps = s.party.map((m) => capacityOf(m, m.fit, m.y));
    const intensity = (vv: number) => {
      let r = pandolf(p.kg, kg, vv, g * 100, eta) / capP;
      s.party.forEach((m, k) => { r = Math.max(r, (memberMetW(m, vv, g, eta) / caps[k]) * (m.breath > 80 ? 1.2 : 1)); });
      return r;
    };
    if (intensity(v) > target) {
      let lo = 0.08, hi = v;
      for (let k = 0; k < 9; k++) {
        const mid = (lo + hi) / 2;
        if (intensity(mid) > target) hi = mid; else lo = mid;
      }
      v = Math.max(lo, 0.1);
    }
  }
  if (fj) v = Math.min(v, fj.cap);
  // 速さは急に変えない：地面の種類や傾きが変わる所で 1 コマに 0.6 m/s も飛び、歩きがガクガクして見えていた。
  // 人が歩き出す・ゆるめるときの加速（上げ 1.0・下げ 1.6 m/s²）で追う
  // 壁や手すりに沿って横へ動いているあいだは、実際に進んだ速さではなく、足の速さから続ける（毎コマ遅くなって、止まってしまうため）
  const w = s as GameState & { gait?: [number, number] };
  const v0 = w.gait && w.gait[0] === p.speed ? w.gait[1] : p.speed;
  // ×1 で時間を早めている（hold.ts の strollRate）ときは、その分ゆるめて、画面の上の加減速が急にならないようにする
  const ease = s.timeScale <= 1 || s.held ? 1 / Math.max(1, s.stroll) : 1;
  v = clamp(v, v0 - 1.6 * dt * ease, v0 + 1.0 * dt * ease);
  let nx = p.x + dx * v * dt, nz = p.z + dz * v * dt;
  nx = clamp(nx, 3, t.width - 3);
  nz = clamp(nz, 3, t.depth - 3);
  const gap = here.snow > 0.3 || ahead.snow > 0.3 ? crackBlock(s, nx, nz) : null;
  if (gap) { p.blocked = gap; p.speed = 0; return; }
  if (blockedByCollapse(s, nx, nz)) { p.blocked = '崩落していて進めない'; p.speed = 0; return; }
  for (const b of sheltersNear(t, nx, nz, 6)) {
    const ddx = nx - b.x, ddz = nz - b.z, d = Math.hypot(ddx, ddz), m = b.r + 0.4;
    if (d < m && d > 1e-4) { nx = b.x + (ddx / d) * m; nz = b.z + (ddz / d) * m; }
  }
  // 木の幹（低い木は枝）にぶつかったら、回り込む
  for (const tr of treesNear(t, nx, nz, 1)) {
    const ddx = nx - tr.x, ddz = nz - tr.z, d = Math.hypot(ddx, ddz);
    if (d < tr.hitR && d > 1e-4) { nx = tr.x + (ddx / d) * tr.hitR; nz = tr.z + (ddz / d) * tr.hitR; }
  }
  // 小屋の壁：近い方の壁の外へ押し出して、壁に沿って歩けるようにする
  for (const hbx of hutsNear(t, nx, nz, 10)) {
    // 細い柱や丸い物：正面から当たっても止まらず、体が横へすべる
    if (isPost(hbx)) {
      const ddx = nx - hbx.x, ddz = nz - hbx.z, d = Math.hypot(ddx, ddz), m = hbx.hw * 1.42 + 0.41;
      if (d < m && d > 1e-4) { nx = hbx.x + (ddx / d) * m; nz = hbx.z + (ddz / d) * m; }
      continue;
    }
    if (!insideHut(hbx, nx, nz, 0.4)) continue;
    const [u, v] = hutLocal(hbx, nx, nz);
    const pu = hbx.hw + 0.4 - Math.abs(u), pv = hbx.hd + 0.4 - Math.abs(v);
    const u2 = pu < pv ? Math.sign(u || 1) * (hbx.hw + 0.41) : u, v2 = pu < pv ? v : Math.sign(v || 1) * (hbx.hd + 0.41);
    const sn = Math.sin(hbx.rot), cs = Math.cos(hbx.rot);
    nx = hbx.x + u2 * cs + v2 * sn;
    nz = hbx.z - u2 * sn + v2 * cs;
    // 押し出した先が遠い（L 字の角の中から奥の壁に当たった）ときも、その場に止まる
    if (insideHut(hbx, nx, nz, 0.4) || Math.hypot(nx - p.x, nz - p.z) < 1e-3 || (hbx.block?.def.nook && Math.hypot(nx - p.x, nz - p.z) > 1.2)) { nx = p.x; nz = p.z; p.blocked = hbx.placeId ? '山小屋の壁' : '建物の壁'; }
  }
  // 棟どうしがつながる小屋では、押し出した先が別の棟の中になることがある
  if (hutsNear(t, nx, nz, 10).some((h) => !isPost(h) && insideHut(h, nx, nz, 0.39))) { nx = p.x; nz = p.z; p.blocked = '山小屋の壁'; }
  // 槍ヶ岳山荘の広場の柵
  const slid = fenceSlide(t, p.x, p.z, nx, nz);
  if (slid) { [nx, nz] = slid; if (nx === p.x && nz === p.z) p.blocked = '柵'; }
  // 河童橋・明神橋・横尾大橋・新村橋：欄干・塔の柱・橋台の縁
  if (t.kappa) {
    const q = kappaBlock(t.kappa, p.x, p.z, nx, nz);
    if (q) { nx = q.x; nz = q.z; if (q.why) p.blocked = q.why; }
  }
  if (t.myojin) {
    const q = myoBlock(p.x, p.z, nx, nz) ?? yokBlock(p.x, p.z, nx, nz) ?? shiBlock(p.x, p.z, nx, nz) ?? tasBlock(p.x, p.z, nx, nz) ?? taishoBlock(p.x, p.z, nx, nz) ?? okuBlock(p.x, p.z, nx, nz);
    if (q) { nx = q.x; nz = q.z; if (q.why) p.blocked = q.why; }
  }
  if (t.ponds && !spanLine(t.spans, nx, nz)) { const q = pondBlock(t.ponds, p.x, p.z, nx, nz); if (q) { nx = q.x; nz = q.z; if (q.why) p.blocked = q.why; } }
  if (t.spans.length) { const q = spanBlock(t.spans, p.x, p.z, nx, nz, s.auto); if (q) { nx = q.x; nz = q.z; if (q.why) p.blocked = q.why; } }
  // 冬に張ったロープ（中央アルプス）
  { const why = shutBlock(t, p.x, p.z, nx, nz); if (why) { p.blocked = why; p.speed = 0; return; } }
  // 槍の穂先：道（ペンキの印）の外は切り立った岩壁。道を外れては登り下りできない（滑り落ちたあとは、道へ戻る向きだけ）
  if (t.yari && !back && !rejoin && spireWallAt(t, nx, nz) && !groundAt(t, nx, nz).onTrail) {
    p.blocked = '岩壁だ。ペンキの印の道を外れては進めない'; p.speed = 0;
    // 自分で歩いているときは、止まった理由を知らせる（何度も出さない）
    const w = s as GameState & { wallWarned?: number };
    if (!s.auto && s.t - (w.wallWarned ?? -1e9) > 12) { w.wallWarned = s.t; say(s, `${p.blocked}（○の印をたどろう）`, 'warn', 2.5); }
    return;
  }
  // 木や岩をよけて押し出された先・崖のマスの角にも入らない
  if (s.off.ok < 3 && !s.off.fell && cliffAt(t, nx, nz) && isOff(s, nx, nz, trailDistAt(t, nx, nz))
    && !(cliffAt(t, p.x, p.z) && isOff(s, p.x, p.z, trailDistAt(t, p.x, p.z)))) { p.blocked = '崖です。ここから先へは進めません'; p.speed = 0; return; }
  const moved = Math.hypot(nx - p.x, nz - p.z);
  const ny = standY(t, nx, nz);
  s.stats.dist += moved;
  stepAstray(s, moved);
  const dh = walkBase(t, nx, nz) - walkBase(t, p.x, p.z);
  if (dh > 0) s.stats.up += dh; else s.stats.down -= dh;
  p.x = nx; p.z = nz; p.y = ny;
  // 木・壁・手すりに押し出されて動いた分は、歩く速さに入れない（入れると、次のコマからその速さで滑り続ける）
  p.speed = Math.min(moved / dt, v);
  w.gait = p.speed > v * 0.3 ? [p.speed, v] : undefined;
  p.moving = moved > 1e-3;
  offMoved(s, moved, here);
  if (p.moving) legsMoved(s, moved, g, kg, say, !!fj && g < 0);
  if (p.moving) p.metabolicW = pandolf(p.kg, kg, p.speed, g * 100, eta) * (has(s.gear, 'poles') && g < -0.15 ? p.fit.poleDown ?? 0.93 : 1);
}

function physiology(s: GameState, dt: number, kg: number, exposure: number) {
  const p = s.player;
  if (!p.moving) p.metabolicW = p.mode === 'rest' || p.mode === 'bivouac' ? BASAL_W * 1.05 : p.mode === 'slide' ? 600 : BASAL_W * 1.25;
  void kg;
  const doy = doyOf(s);
  // ---- 環境
  const air = airTemp(doy, s.clock, p.y, s.weather);
  let wind = windNow(s, exposure);
  // 画面に出すのは外の風（下で、着ている物で体に当たる風を弱める。以前はそれを表示していたので、暴風雨でも 2〜4 m/s に見えた）
  s.env.windOut = wind;
  let rain = s.weather.now.rain + s.weather.now.snowfall * 0.3;
  const winter = s.season.id === 'winter' || s.season.id === 'spring';
  let clo = 0.7 + s.look.wearClo + (winter && has(s.gear, 'winterwear') ? 0.9 : 0) + (p.wearDown ? 1.1 * (p.fit.downMul ?? 1) : 0) + (p.wearRain ? 0.25 : 0);
  wind *= s.look.wearWind;
  // 裸族：ふんどしだけ（鍛えた肌の寒さへの強さは coldMul）。雨と風はじかに当たる。クマ・ゴリラは毛皮
  const naked = !!p.fit.skills?.includes('naked'), fur = !!p.fit.skills?.some((k) => k === 'bear' || k === 'gorilla');
  if (naked) { clo = 0.25; wind *= 1.3; rain *= 1.5; }
  if (fur) { clo = Math.max(clo, p.fit.skills?.includes('bear') ? 2.2 : 1.2); }
  if (p.wearRain || (winter && has(s.gear, 'winterwear'))) wind *= 0.6;
  // 冬の小物：手袋・目出し帽・冬靴・ニット帽
  const g = s.gear;
  if (winter) clo += (has(g, 'gloves') ? 0.12 : 0) + (has(g, 'balaclava') ? 0.08 : 0) + (has(g, 'boots') ? 0.12 : 0);
  if (has(g, 'knit') && (winter || air < 6)) clo += 0.08;
  if (winter && (has(g, 'balaclava') || has(g, 'goggles'))) wind *= 0.9;
  // 雪目：晴れた日の雪の照り返し。サングラスかゴーグルで防ぐ。夜や小屋の中では治っていく
  {
    const snow = groundAt(s.terrain, p.x, p.z).snow, uv = uvIndex(s.sun.elev, p.y, s.weather.kind, snow);
    const indoor = !!s.inside || p.mode === 'bivouac';
    const glare = !indoor && snow > 0.15 && s.light > 0.6 && (s.weather.kind === 'clear' || s.weather.kind === 'cloudy');
    const prot = has(g, 'sunglasses') || has(g, 'goggles');
    const e0 = p.snowEye ?? 0;
    const e = clamp(e0 + (glare && !prot ? (s.weather.kind === 'clear' ? 30 : 12) * clamp(uv / 7, 0.4, 1.4) : -8) * (dt / 3600), 0, 100);
    p.snowEye = e;
    if (e0 < 50 && e >= 50) say(s, '目がしみる…雪の照り返しで「雪目」になりかけている。サングラスかゴーグルがあれば…', 'warn', 2);
    if (e0 < 90 && e >= 90) say(s, '雪目で目が痛くてよく見えない。足どりが遅くなる', 'danger', 2);
    // 日焼け：紫外線の強さ（太陽の高さ・標高・雲・雪）で進む。帽子で減る
    const b0 = p.sunburn ?? 0, b1 = clamp(b0 + burnRate(uv, { hat: hatted(s), cover: p.wearRain || winter, indoor }) * (dt / 3600), 0, 100);
    p.sunburn = b1;
    if (b0 < 45 && b1 >= 45) say(s, `首と顔がひりひりする。紫外線が${uvLabel(uv)}（UV ${Math.round(uv)}）${hatted(s) ? '。日陰で休もう' : '。帽子があると楽になる'}`, 'warn', 2);
    if (b0 < 85 && b1 >= 85) say(s, 'ひどい日焼け。ひりひりして気が散る', 'warn', 2);
  }
  if (p.wearRain) rain *= 0.08;
  if (p.mode === 'bivouac') {
    const shelter = has(s.gear, 'tsuelt') || !!tentOf(s.gear);
    wind *= shelter ? 0.12 : 0.5;
    rain *= shelter ? 0 : 0.6;
    clo += (shelter ? 0.6 : 0) + (p.fit.skills?.includes('survival') ? 0.5 : 0);
  }
  let feel = windChill(air, wind);
  // 人のいる小屋のそばで止まっていれば、中で休んでいることにする
  const hutHere = s.atHut && (p.mode === 'rest' || !p.moving) ? hutAt(s) : null;
  const inHut = s.inside ? s.inside.manned : !!hutHere && hutHere.open && hutHere.place.kind !== 'tentsite';
  if (inHut) { feel = Math.max(feel, s.inside?.near === 'stove' ? 22 : 14); rain = 0; wind = 0; }
  // 無人の小屋の中：火の気はないが、風と雨はしのげる
  else if (s.inside) { feel = air + 5; rain = 0; wind = 0; }
  if ((s.warmUntil ?? -1) > s.hours) clo += 0.35;
  p.wet = clamp(p.wet + rain * 0.0008 * dt - (inHut ? 0.0006 : p.moving ? 0.00008 : 0.00004) * dt, 0, 1);
  const cloEff = clo * (1 - 0.6 * p.wet);
  const sweat = stepHeat(s, dt, { air: s.inside || inHut ? Math.min(air, 26) : air, wind, indoor: !!s.inside || inHut });
  stepBody(p, { fit: p.fit, y: p.y, feelC: feel, clo: cloEff, sweat, moving: p.moving, sleeping: false, play: s.play, dt, thinAir: s.terrain.region.thinAir });
  s.env.airC = air;
  s.env.feelC = feel;
  s.env.feelOut = s.inside || inHut || p.mode === 'bivouac' ? feel : feelsLike(air, s.env.windOut);
  s.env.wind = wind;
  s.env.capacityW = capacityOf(p, p.fit, p.y);

  // 休憩・小屋で疲れが少し戻る
  if (!p.moving && (p.mode === 'rest' || inHut) && s.play === 'real') p.fatigue = Math.max(0, p.fatigue - (inHut ? 2.5 : 1.2) * (p.fit.restMul ?? 1) * (dt / 3600));
  legsRest(s, dt, !p.moving && (p.mode === 'rest' || inHut));
  // 息が上がりきったら立ち止まる
  if (p.breath >= 99.5 && p.gasp <= 0 && p.mode === 'walk') {
    p.gasp = 40;
    p.breath = 92;
    // 何度も続くときは、知らせは 10 分に 1 回だけ
    const g = s as GameState & { gaspSaid?: number };
    if (s.t - (g.gaspSaid ?? -1e9) > 600) { g.gaspSaid = s.t; say(s, '息が上がって立ち止まった。ペースを落とそう', 'warn', 1.5); }
  }

  // ---- 出血・回復
  if (p.bleeding > 0) {
    p.hp -= p.bleeding * dt;
    if (p.bleeding < 0.02) p.bleeding = Math.max(0, p.bleeding - 0.00001 * dt);
  }
  if (p.bleeding <= 0 && p.core > 36 && !p.moving) p.hp += (inHut ? 3 : 0.8) * (dt / 3600);
  p.hp = Math.min(100, p.hp);

  // ---- メンタル（1 時間あたり）
  let dM = s.weather.now.mental;
  if (s.weather.kind === 'clear' && p.y > 2600 && s.light > 0.5) dM += 4;
  if (p.lost) dM -= 15;
  if (p.bleeding > 0) dM -= 10;
  if (p.fracture === 1) dM -= 8;
  if (p.core < 35.5) dM -= 10;
  if (p.hp < 30) dM -= 10;
  if (s.light < 0.2 && !(p.lampOn && s.gear.lampHours > 0)) dM -= 10;
  if (p.energy < 400) dM -= 6;
  if (p.fatigue > 80) dM -= 5;
  if ((p.sunburn ?? 0) > 45) dM -= p.sunburn! > 85 ? 4 : 2;
  if (s.party.length) dM += 2;
  if (inHut) dM += 15;
  if (p.mode === 'bivouac') dM += 2;
  dM += stepToilet(s, dt, inHut, say);
  // 主人公の種類：落ち込みやすさ・手品・赤ちゃん
  if (dM < 0) dM *= p.fit.mentalMul ?? 1;
  if (p.fit.skills?.includes('magic')) dM += 3;
  if (p.baby !== undefined) {
    // 高い所・寒さ・雨で赤ちゃんの機嫌が悪くなり、休むと直る
    let dB = 4;
    if (p.y > 2500) dB -= 10;
    if (s.env.feelC < 8) dB -= 10;
    if (s.weather.now.rain > 0.3) dB -= 8;
    if (!p.moving && (p.mode === 'rest' || inHut)) dB += 25;
    const before = p.baby;
    p.baby = clamp(p.baby + dB * (dt / 3600), 0, 100);
    if (p.baby < 30) dM -= 8; else if (p.baby > 70) dM += 3;
    if (before >= 30 && p.baby < 30) say(s, '赤ちゃんがぐずって泣き出した。休んであやそう', 'warn', 2);
    if (before < 70 && p.baby >= 70) say(s, '赤ちゃんがにこにこしている', 'good');
  }
  p.mental = clamp(p.mental + dM * (dt / 3600), 0, 100);

  // ---- 電池
  if (has(s.gear, 'phone') && p.phone > 0) {
    const drain = (s.app.airplane ? 0.8 : 2.5 + (s.env.signal < 0.2 ? 2 : 0)) * (air < 0 ? 1.7 : 1) * (p.fit.phoneMul ?? 1);
    p.phone = Math.max(0, p.phone - drain * (dt / 3600));
    if (p.phone <= 0) say(s, `スマートフォンの電池が切れた。小さい地図の現在地が出なくなる${has(s.gear, 'map') ? '（紙の地図とコンパスで確かめよう）' : ''}`, 'warn', 2);
  }
  // 目の慣れ：暗い所で 25 分ほどかけて慣れ、白い明かりを見ると 1 分ほどで戻る。赤い光なら保てる
  const bright = s.light > 0.12 || !!s.inside || (p.lampOn && !p.lampRed && s.gear.lampHours > 0);
  // 小屋の窓の明かりのそばでは、慣れきらない
  const eyeTop = s.light > 0.12 ? 1 : 1 - glare(nearLight(s.terrain, p.x, p.z, s.clock, s.season, s.day));
  s.eye = bright ? clamp(s.eye - dt / 60, 0, 1) : s.eye > eyeTop ? Math.max(eyeTop, s.eye - dt / 120) : Math.min(eyeTop, s.eye + dt / 1500);
  if (p.lampOn) {
    if (s.light > 0.6) p.lampOn = false;
    else if (s.gear.lampHours > 0) {
      s.gear.lampHours = Math.max(0, s.gear.lampHours - dt / 3600);
      if (s.gear.lampHours <= 0) say(s, 'ヘッドランプの電池が切れた', 'warn', 2);
    }
  } else if (s.light < 0.3 && has(s.gear, 'lamp') && s.gear.lampHours > 0 && p.moving) {
    p.lampOn = true;
    say(s, 'ヘッドランプをつけた', 'info');
  }

  autoCare(s, feel);

  // ---- 体の状態の知らせ（変わったときだけ）
  const hypo = hypothermiaLabel(p.core);
  if (hypo && hypo !== p.hypo) say(s, `${hypo}：体が冷えている。防寒着・レインウェアを着る、風を避けて休む`, 'warn', 2.5);
  p.hypo = hypo;
  const notes = bodyNotes(p).join('・');
  const prev = (p as Player & { notesPrev?: string }).notesPrev ?? '';
  if (notes !== prev) {
    const added = bodyNotes(p).filter((n) => !prev.includes(n));
    for (const n of added) {
      if (n === 'シャリバテ') say(s, 'シャリバテ：エネルギー切れで力が出ない。行動食を食べよう', 'warn', 2);
      else if (n === '脱水') say(s, '脱水：体の水が足りない。水を飲もう', 'warn', 2);
      else if (n === '高山病（頭痛・吐き気）') say(s, '高山病：頭痛と吐き気。水を飲み、ゆっくり歩くか下ろう', 'warn', 2);
      else if (n === '足が重い') say(s, '疲れがたまってきた（足が重い）', 'info');
    }
    (p as Player & { notesPrev?: string }).notesPrev = notes;
  }
}

/** こまめな補給と着替え（自動）。小さな行動は自分でしなくてもよい */
function autoCare(s: GameState, feel: number) {
  const p = s.player, a = s as GameState & { careT?: { drink: number; eat: number; dress: number } };
  a.careT ??= { drink: -1e9, eat: -1e9, dress: -1e9 };
  const c = a.careT;
  if (s.play === 'real') {
    if (p.thirst > 0.45 && s.t - c.drink > 900 && s.gear.n.water >= 0.2) { c.drink = s.t; drink(s, 0.25, true); }
    if (p.energy < 900 && p.gut < 120 && s.t - c.eat > 2400 && s.gear.n.snack > 0) { c.eat = s.t; eat(s, true); }
  }
  // 裸族・クマ・ゴリラは服を着ない
  if (s.t - c.dress > 300 && !p.fit.skills?.some((k) => k === 'naked' || k === 'bear' || k === 'gorilla')) {
    c.dress = s.t;
    if (has(s.gear, 'rain') && !p.wearRain && s.weather.now.rain > 0.3) { p.wearRain = true; say(s, '雨が降ってきた。レインウェアを着た', 'info'); }
    else if (has(s.gear, 'rain') && p.wearRain && s.weather.now.rain < 0.05 && p.core > 37.4 && p.moving) { p.wearRain = false; say(s, '雨がやんだ。レインウェアを脱いだ', 'info'); }
    // 着たり脱いだりを数分おきにくり返さないように：体感 −8℃ より寒い所では歩いていても脱がず、着替えは 15 分あける
    // （冬の稜線で「寒い。着た」「暑い。脱いだ」が 5 分おきに出つづけていた）。
    // 体が冷えてきたら（36.4℃ 未満）、歩いていても着る（秋の北穂高岳からの下りで、着ないまま低体温症で遭難死していた）
    const dw = s as GameState & { downT?: number };
    const settled = s.t - (dw.downT ?? -1e9) > 900;
    if (has(s.gear, 'down') && !p.wearDown && (feel < 3 || p.core < 36.4) && (!p.moving || feel < -8 || p.core < 36.4) && (settled || p.core < 36.4)) { p.wearDown = true; dw.downT = s.t; say(s, '寒い。防寒着を着た', 'info'); }
    else if (p.wearDown && p.moving && p.core > 37.5 && feel > -6 && settled) { p.wearDown = false; dw.downT = s.t; say(s, '暑くなってきた。防寒着を脱いだ', 'info'); }
  }
}

function drink(s: GameState, L: number, auto = false) {
  const p = s.player, n = s.gear.n;
  const d = Math.min(L, n.water);
  if (d <= 0) {
    say(s, s.season.id === 'winter' && has(s.gear, 'stove') ? '水がない。バーナーで雪を溶かそう（料理）' : '水がない！ 小屋や水場で補給しよう', 'warn');
    return;
  }
  n.water = Math.round((n.water - d) * 100) / 100;
  p.thirst = Math.max(0, p.thirst - d);
  s.events.push({ type: 'act', what: 'drink' });
  if (!auto || n.water < 0.5) say(s, `水を飲んだ（残り ${n.water.toFixed(1)} L）`, n.water < 0.5 ? 'warn' : 'info');
}

function eat(s: GameState, auto = false) {
  const p = s.player, n = s.gear.n;
  if (n.snack <= 0) { say(s, '行動食がない！', 'warn'); return; }
  n.snack--;
  p.gut += 240;
  s.events.push({ type: 'act', what: 'eat' });
  p.mental = Math.min(100, p.mental + 1.5);
  if (!auto || n.snack <= 1) say(s, `行動食を食べた（残り ${n.snack} 個）`, n.snack <= 1 ? 'warn' : 'info');
}

/** 時間を進める（料理・休憩・眠り）。体は安静のまま */
function passTime(s: GameState, sec: number, o: { sleeping?: boolean; feelC?: (air: number, wind: number) => number; clo?: number; onStep?: (dt: number) => boolean | void } = {}) {
  const p = s.player;
  const dt = 60;
  for (let k = 0; k < sec / dt; k++) {
    advanceClock(s, dt);
    stepWeather(s.weather, s.hours, dt, s.player.y < s.terrain.region.ridgeY);
    const air = airTemp(doyOf(s), s.clock, p.y, s.weather);
    const wind = windAt(s.weather, exposureAt(s.terrain, p.x, p.z), s.t) * shelter(s);
    const feel = o.feelC ? o.feelC(air, wind) : windChill(air, wind);
    p.metabolicW = o.sleeping ? 80 : BASAL_W;
    p.moving = false;
    stepBody(p, { fit: p.fit, y: p.y, feelC: feel, clo: o.clo ?? 1.5, moving: false, sleeping: !!o.sleeping, play: s.play, dt, thinAir: s.terrain.region.thinAir });
    for (const m of s.party) {
      m.metabolicW = 80;
      stepBody(m, { fit: m.fit, y: m.y, feelC: feel, clo: o.clo ?? 1.5, moving: false, sleeping: !!o.sleeping, play: s.play, dt, thinAir: s.terrain.region.thinAir });
    }
    if (p.bleeding > 0) p.hp -= p.bleeding * dt;
    if (has(s.gear, 'phone') && p.phone > 0) p.phone = Math.max(0, p.phone - (air < 0 ? 1.5 : 0.8) * (dt / 3600));
    if (o.onStep?.(dt)) break;
    if (p.hp <= 0) break;
  }
}

// ---------------------------------------------------------------- 天気を読む（主人公の得意なこと）

const BAD_WX: WeatherKind[] = ['rain', 'storm', 'thunder', 'snow', 'blizzard'];
/** 3 時間先までに天気が崩れるなら、前もって知らせる */
function readSky(s: GameState) {
  const st = s as GameState & { skyWarned?: number };
  const now = plannedKind(s.weather, s.hours);
  for (const ahead of [1, 2, 3]) {
    const k = plannedKind(s.weather, s.hours + ahead);
    const slot = Math.floor((s.hours + ahead) / 3);
    if (BAD_WX.includes(k) && !BAD_WX.includes(now) && st.skyWarned !== slot) {
      st.skyWarned = slot;
      say(s, `空を読んだ：あと ${ahead} 時間ほどで「${WEATHER[k].label}」になりそう。早めに小屋へ`, 'warn', 3);
      return;
    }
  }
}

// ---------------------------------------------------------------- 場所

function checkPlace(s: GameState) {
  const p = s.player, t = s.terrain;
  if (p.mode === 'slide' || s.inside || s.koyari) return;
  const td = trailDistAt(t, p.x, p.z);
  // 踏み跡が雪で消え、白くて見えないときは、道から少し離れただけで見失う
  if (!s.sandbox && !p.lost && td > (whiteout(s) ? 0.45 : 1) * (p.fit.skills?.includes('navi') ? 90 : p.fit.skills?.includes('gorilla') ? 25 : 40 + 0.8 * Math.max(0, techOf(p.fit, s.off.exp).navi - 40))) {
    p.lost = true;
    say(s, '道迷い：登山道から大きく外れた（遭難モード）', 'danger', 3);
  } else if (p.lost && td < 6) {
    p.lost = false;
    say(s, '登山道に戻った', 'good', 2);
  }
  s.near = null;
  // いちばん近い小屋・テント場・登山口（小屋とテント場が並んでいるときは小屋を優先）
  let hut: string | null = null, hutD = 1e9, topOf: string | null = null;
  for (const pl of t.places) {
    const d = Math.min(...(pl.tops ?? [pl]).map((q) => Math.hypot(q.x - p.x, q.z - p.z)));
    if (d > 90) continue;
    if (d < 30) s.near = pl.name;
    if (d < 45) s.touched.add(pl.name);
    if ((pl.kind === 'hut' || pl.kind === 'shelter' || pl.kind === 'tentsite' || pl.kind === 'trailhead') && d < (pl.reach ?? 32)) {
      const score = d - (pl.kind === 'hut' || pl.kind === 'shelter' ? 15 : 0);
      if (score < hutD) { hutD = score; hut = pl.id; }
    }
    if (pl.kind === 'peak') {
      // 山頂：登山道でいちばん近い点に立つ（なければ地図の山頂の点）
      const top = pl.tops?.reduce((a, b) => (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a)) ?? pl.top ?? pl;
      const dt2 = Math.hypot(top.x - p.x, top.z - p.z);
      // 切り立った穂先（槍ヶ岳）は、すぐ下の岩棚でも 10 m 以内に入るので、高さもほぼ同じ所まで登ってから
      // ハシゴの途中では数えない（ハシゴを登りきって、山頂の岩場に立ってから）
      const steep = !!t.yari && Math.hypot(top.x - t.yari.x, top.z - t.yari.z) < 1;
      const onTop = steep
        ? dt2 < 6 && Math.abs(top.y - p.y) < 1.6 && topDist(t.yari!, p.x, p.z) < 0.6 && !groundAt(t, p.x, p.z).nearLadder
        : dt2 < 10 && Math.abs(top.y - p.y) < 20;
      if (onTop) {
        topOf = pl.name;
        s.touched.add(pl.name);
        if (!s.stats.summits.includes(pl.name)) {
          s.stats.summits.push(pl.name);
          p.mental = Math.min(100, p.mental + 15);
          s.events.push({ type: 'summit', name: pl.name, y: altOf(pl) });
          holdFor(s, `summit${pl.id}`, 12, '⛰', '山頂');
          const left = s.targets.filter((n) => !s.stats.summits.includes(n));
          const goal = s.route?.stops[s.route.stops.length - 1];
          const next = s.targets.includes(pl.name)
            ? left.length ? `次は${left[0]}` : goal?.kind === 'trailhead' ? `目標の山頂はすべて登った。${goal.name}まで無事に下りよう` : ''
            : '';
          say(s, `${pl.name}（${altOf(pl)} m）の山頂に立った！${next ? ` ${next}` : ''}`, 'good', 3);
          if (p.fit.skills?.includes('stream')) {
            // 配信の投げ銭：高い山ほど多い
            const tip = Math.round((1500 + Math.max(0, pl.y - 2000) * 4 + s.rng() * 3000) / 100) * 100;
            p.money += tip;
            p.mental = Math.min(100, p.mental + 8);
            say(s, `配信に投げ銭が届いた！ +${tip.toLocaleString()} 円「${pick(s.rng, ['絶景ありがとう！', '山頂おめでとう！', '景色やばい', '気をつけて下りてね'])}」`, 'good', 2);
          }
        }
      }
    }
  }
  // 日の出を迎える（ご来光）
  const dawn = dawnAt(s, topOf);
  if (dawn) {
    s.stats.sunrise = dawn.name;
    p.mental = Math.min(100, p.mental + (dawn.at === 'top' ? 20 : 12));
    s.events.push({ type: 'sunrise', peak: dawn.name, at: dawn.at });
    holdFor(s, 'sunrise', 20, '🌅', 'ご来光');
    say(s, `${dawn.name}でご来光！ 雲の向こうから太陽が昇る`, 'good', 3);
  }
  if (hut !== s.atHut) {
    s.atHut = hut;
    if (hut) {
      const pl = t.places.find((q) => q.id === hut)!;
      if (!s.visited.has(hut)) {
        s.visited.add(hut);
        s.events.push({ type: 'arrive', placeId: hut });
        say(s, `${pl.name}に着いた（${clockText(s.clock)}）`, 'good', 2);
        if (pl.hut?.arrive) say(s, pl.hut.arrive, 'info', 6);
        // 歩荷：人のいる小屋に荷を届けると運び賃
        const hi = pl.kind === 'hut' ? hutAt(s) : null;
        if (p.fit.skills?.includes('porter') && hi?.hut?.shop && hi.open) {
          p.money += 8000;
          say(s, `${pl.name}に荷を届けた（ビールと食料）。運び賃 +8,000 円`, 'good', 2);
        }
        if (pl.headNote && s.route && s.routeIdx > 3) say(s, pl.headNote, 'info', 1.5);
      }
      // 自動歩行は小屋で止まる（泊まるか、先へ進むか決める）
      if (s.auto && !s.watch && s.route && pl.kind !== 'trailhead') {
        const idx = s.route.stops.findIndex((q) => q.id === hut);
        if (idx > 0 && idx < s.route.stops.length - 1) { s.auto = false; holdFor(s, `stop:${hut}`, 20, '🏠', '小屋に着いた'); say(s, '小屋で自動歩行を止めた。泊まるか、先へ進むか', 'info'); }
      }
    }
  }
  checkZone(s);
  stepBokka(s, say);
  if (s.route) s.routeIdx = advanceProgress(s.route, p.x, p.z, s.routeIdx, p.y);
  stepTrip(s);
  if (s.route) {
    stepGhost(s);
    const goal = s.route.stops[s.route.stops.length - 1];
    if (!s.freeRoam && s.routeIdx >= s.route.pts.length - 3 && Math.hypot(goal.x - p.x, goal.z - p.z) < 30) {
      if (goal.kind === 'trailhead') {
        // ゴールは下山口。目標の山頂に全部立っていれば完登、そうでなければ撤退（無事に下りた）
        const missed = s.targets.filter((n) => !s.stats.summits.includes(n));
        const text = !s.targets.length ? `${goal.name}に下山！ 無事に歩き終えた`
          : !missed.length ? `${goal.name}に下山！ ${s.targets.join('・')}に登って無事に下りた（完登）`
            : `${goal.name}に下山（撤退）。${missed.join('・')}はまた今度。無事に下りるのがいちばん大事`;
        end(s, 'goal', text);
      } else {
        s.freeRoam = true;
        s.auto = false;
        holdFor(s, `stop:${goal.id}`, 20, '🚩', '次の目的地を選ぶ');
        say(s, `${goal.name}に着いた。ゴールは下山口。地図で次の目的地か下山口を選ぼう`, 'info', 2.5);
      }
    }
  }
}

/** ヘルメットの区間に入った・出た */
function checkZone(s: GameState) {
  const p = s.player;
  const z = zoneAt(s.terrain, p.x, p.z);
  const cur = s.zone;
  if ((z?.name ?? null) === (cur?.name ?? null)) return;
  if (cur) s.events.push({ type: 'zone', name: cur.name, level: cur.level, enter: false });
  s.zone = z ? { name: z.name, level: z.level } : null;
  if (!z) return;
  s.events.push({ type: 'zone', name: z.name, level: z.level, enter: true });
  const first = !s.stats.zones.includes(z.name);
  if (first) s.stats.zones.push(z.name);
  const have = has(s.gear, 'helmet');
  // 同じ区間に入り直したとき（往復の帰りなど）は、必携でかぶっていないときだけ知らせる
  if (!first && (p.helmetOn || z.level < 2)) return;
  if (p.helmetOn) say(s, `${z.name}：${z.level === 2 ? 'ヘルメット必携の区間' : 'ヘルメット推奨の区間'}。準備よし`, 'info', 2);
  else if (have && s.auto && z.level === 2) { setHelmet(s, true); say(s, `${z.name}：ヘルメット必携の区間。ヘルメットをかぶった`, 'info', 2); }
  else if (have) say(s, `${z.name}：${z.level === 2 ? 'ヘルメット必携！' : 'ヘルメット推奨'}。🪖ボタンでかぶろう`, z.level === 2 ? 'warn' : 'info', 2.5);
  else say(s, `${z.name}：${z.level === 2 ? 'ヘルメット必携の区間なのに、ヘルメットがない。落石に十分注意' : 'ヘルメット推奨の区間（持っていない）'}`, z.level === 2 ? 'danger' : 'warn', 2.5);
}

function setHelmet(s: GameState, on: boolean) {
  const p = s.player;
  if (on && !has(s.gear, 'helmet')) { say(s, 'ヘルメットを持っていない', 'warn'); return; }
  if (p.helmetOn === on) return;
  p.helmetOn = on;
  s.events.push({ type: 'helmet', on });
}

function thunder(s: GameState, dt: number, exposure: number) {
  if (s.weather.kind !== 'thunder' || s.inside) return;
  const p = s.player;
  const a = s as GameState & { thunderMsg?: number };
  if (exposure > 0.55 && p.y > s.terrain.region.ridgeY) {
    if (!a.thunderMsg || s.t - a.thunderMsg > 1800) {
      a.thunderMsg = s.t;
      say(s, '雷鳴が近い！ 稜線や山頂から離れ、くぼ地で姿勢を低く', 'danger', 3);
    }
    if (!s.sandbox && !incidentBusy(s) && s.rng() < dt * 2e-5 * exposure * (p.mode === 'rest' || p.careful ? 0.3 : 1)) {
      markIncident(s);
      p.hp -= 55;
      p.mental -= 30;
      s.events.push({ type: 'hit', dmg: 55, head: true });
      say(s, '近くに落雷！ 体がしびれて倒れた', 'danger', 3);
      p.mode = 'down';
      p.modeT = 6;
    }
  }
}

/** 救助を呼べない理由（呼べるなら null）：スマホ・電池・電波 */
export function rescueBlock(s: GameState): string | null {
  const p = s.player;
  if (s.app.near) return null;
  if (!has(s.gear, 'phone')) return 'スマートフォンを持っていない';
  if (p.phone <= 3) return 'スマートフォンの電池がない';
  if (s.app.airplane) return '機内モードになっている（📱 の Mt.app で切れる）';
  const sig = signalOf(s);
  if (sig < 0.4) return `圏外（電波 ${Math.round(sig * 100)}%）。見晴らしのよい尾根や小屋の前へ動けば入るかも`;
  return null;
}

function stepRescue(s: GameState, dt: number) {
  const r = s.rescue!, p = s.player;
  // 救助ヘリが来ている：隊員が降りてきて、一緒に吊り上げられたら生還
  const h = s.helis.find((q) => q.forPlayer);
  if (h) {
    const said = r.said ?? 0;
    if (!(said & 1) && h.t >= FLY_IN - 4) { r.said = said | 1; say(s, '救助隊員がワイヤーで降りてくる。その場で動かずに待とう', 'good', 2.5); }
    else if (!(said & 2) && h.t >= FLY_IN + 55) { r.said = said | 2; say(s, '隊員と一緒に、ワイヤーで吊り上げられていく…', 'good', 2); }
    if (h.t >= PLAYER_LIFTED) end(s, 'rescued', '救助ヘリに吊り上げられた。生還！');
    return;
  }
  const fly = flyable(s);
  if (!fly && !r.waitingMsg) {
    r.waitingMsg = true;
    say(s, s.light <= 0.45 ? '暗いあいだはヘリが飛べない。朝まで耐えろ（ビバーク）' : '悪天候でヘリが飛べない。天気の回復まで耐えろ', 'warn', 2.5);
  }
  if (fly) r.waitingMsg = false;
  r.eta -= dt * (fly ? 1 : 0);
  // 着くより少し前に、遠くからヘリが見えてくる
  if (fly && r.eta <= FLY_IN) {
    s.helis.push(makeHeli(s, { kind: 'rescue', job: 'hoist', where: 'ここ', pad: null, x: p.x, y: p.y, z: p.z, forPlayer: true, t: FLY_IN - Math.max(0, r.eta) }));
    say(s, 'ヘリの音が近づいてきた！ 手を振って居場所を知らせよう', 'good', 3);
  }
}

function end(s: GameState, mode: GameState['player']['mode'], text: string) {
  const p = s.player;
  if (ENDED.includes(p.mode)) return;
  p.mode = mode;
  p.slide = null;
  s.inside = null;
  s.auto = false;
  say(s, text, mode === 'dead' ? 'danger' : 'good', 6);
  s.events.push({ type: 'end', mode });
}

export function cycleWeather(s: GameState) {
  const winter = s.season.id === 'winter';
  const list = WEATHER_ORDER.filter((k) => (winter ? !['rain', 'storm', 'thunder'].includes(k) : !['snow', 'blizzard'].includes(k)));
  const i = list.indexOf(s.weather.kind);
  forceWeather(s.weather, list[(i + 1) % list.length], s.hours);
  say(s, `天気：${WEATHER[s.weather.kind].label}`, ['storm', 'blizzard', 'thunder'].includes(s.weather.kind) ? 'warn' : 'info', 1.5);
}

// ---------------------------------------------------------------- 行動

/** 小屋に人がいるか：その日に営業しているか、最後の営業の夜の次の朝（9 時まで） */
export const hutOpenNow = (s: GameState, hut: HutInfo) => hutStaffed(s.terrain.region.id, s.season, hut, s.day) || (s.clock < 9 && s.day > 0 && hutStaffed(s.terrain.region.id, s.season, hut, s.day - 1));
const shutText = (s: GameState, h: HutInfo) => `${h.name}：${closedText(s.terrain.region.id, s.season, h, s.day)}`;
/** そばの小屋。open は人がいるか（小屋ごとの営業期間。hutopen.ts） */
export const hutAt = (s: GameState): { place: Place; hut: HutInfo | undefined; open: boolean } | null => {
  if (!s.atHut) return null;
  const place = s.terrain.places.find((q) => q.id === s.atHut)!;
  const owner = place.kind === 'tentsite' ? s.terrain.places.find((q) => q.name === place.tentOf) : place;
  const hut = owner?.hut;
  return { place, hut, open: !!hut && (place.kind === 'shelter' || hutOpenNow(s, hut)) };
};

export function monthDay(s: GameState): [number, number] {
  const d = new Date(Date.UTC(2026, s.season.month - 1, s.season.day + s.day));
  return [d.getUTCMonth() + 1, d.getUTCDate()];
}

const people = (s: GameState) => 1 + s.party.length;
/** 小屋の料金（自分の分は主人公の種類で割り引き。仲間はふつう） */
const hutPrice = (s: GameState, base: number) => Math.round(base * ((s.player.fit.priceMul ?? 1) + s.party.length) * (s.player.fit.hutMul ?? 1));
/** 小屋で買う水・食べ物（歩荷さんのコネで安い） */
const buyPrice = (s: GameState, yen: number) => Math.round(yen * (s.player.fit.buyMul ?? 1));

/** 背負っている重さ（kg）：ザックと中身（良い道具なら軽い）・赤ちゃん */
export function carriedKg(s: GameState): number {
  const f = s.player.fit;
  return Math.max(0, packKg(s.gear) - (f.packMinus ?? 0)) * (f.gearKgMul ?? 1) + (f.extraKg ?? 0) + (s.bokkaKg ?? 0);
}

function pay(s: GameState, yen: number, what: string): boolean {
  const p = s.player;
  if (p.money < yen) { say(s, `お金が足りない（${what} ${yen.toLocaleString()} 円・所持金 ${p.money.toLocaleString()} 円）`, 'warn', 2); return false; }
  p.money -= yen;
  s.stats.spent += yen;
  return true;
}

function doAction(s: GameState, a: Action) {
  const p = s.player;
  if (a === 'scale:skip') { skipHold(s); return; }
  if (a.startsWith('scale:')) { s.timeScale = clamp(Number(a.slice(6)) || 1, 1, 240); return; }
  if (a === 'weather') { cycleWeather(s); return; }
  if (a === 'continue') {
    if (p.mode === 'goal') { p.mode = 'walk'; s.freeRoam = true; say(s, 'このまま歩き続ける（自由に歩く）', 'info'); }
    return;
  }
  if (ENDED.includes(p.mode)) return;
  if (s.koyari || a.startsWith('koyari:')) { if (s.inside) leaveHut(s); if (koyariAct(s, a)) return; }
  // テストのボタンは、外に出てから
  if (s.inside && (a === 'quake' || a === 'slip' || a === 'drill')) leaveHut(s);
  if (a === 'quake') { if (s.quake) say(s, 'まだ揺れている', 'info'); else startQuake(s); return; }
  if (a === 'autoquake') {
    s.autoQuake = !s.autoQuake;
    if (s.autoQuake) s.nextQuakeAt = s.t + range(s.rng, 60, 180);
    say(s, `地震の自動発生（テスト）：${s.autoQuake ? 'オン' : 'オフ'}`, 'info');
    return;
  }
  if (a.startsWith('warp:')) { warp(s, a.slice(5)); return; }
  if (a.startsWith('goal:')) { setGoal(s, a.slice(5)); return; }
  if (a === 'arrest') { if (gustOn(s)) brace(s); return; } // 滑落中の処理で扱う
  if (a === 'brace') { brace(s); return; }
  if (a === 'offgo') { acceptRisk(s); return; }
  if (a === 'helmet') {
    if (!has(s.gear, 'helmet')) { say(s, 'ヘルメットを持っていない', 'warn'); return; }
    setHelmet(s, !p.helmetOn);
    say(s, p.helmetOn ? 'ヘルメットをかぶった' : `ヘルメットを脱いで${s.look.hat === 'none' ? 'ザックにかけた' : '帽子にかぶり替えた'}`, 'info');
    return;
  }
  if (a === 'photo') {
    s.stats.photos++;
    s.events.push({ type: 'photo' });
    if (p.fit.skills?.includes('stream') && s.t - ((s as GameState & { cheerAt?: number }).cheerAt ?? -1e9) > 600) {
      (s as GameState & { cheerAt?: number }).cheerAt = s.t;
      p.mental = Math.min(100, p.mental + 4);
      say(s, `配信のコメント「${pick(s.rng, ['きれい！', 'がんばれー！', 'その山どこ？', '行ってみたい', '888888'])}」`, 'info', 1.5);
    }
    return;
  }
  if (a.startsWith('help:')) {
    const r = giveHelp(s, a.slice(5));
    if (!r) { say(s, '今はできない', 'warn'); return; }
    s.events.push({ type: 'help', good: r.good });
    say(s, `「${r.reply}」`, 'good', 2);
    say(s, `💡 ${r.learn}`, 'info', 2);
    return;
  }
  if (a.startsWith('tell:')) { tellPlace(s, a.slice(5) as Told); return; }
  if (a.startsWith('bear:')) { bearAct(s, a.slice(5)); return; }
  if (a.startsWith('repel:')) { repel(s, a.slice(6)); return; }
  if (p.mode === 'slide') return;
  if (a === 'drill') { startDrill(s); return; }
  if (a === 'slip') {
    if (p.mode !== 'walk' && p.mode !== 'bivouac' && p.mode !== 'rest') return;
    forceFall(s, '（テスト）足を踏み外した');
    return;
  }
  // 小屋の中ではできないこと。自動で歩くときは外へ出てから
  if (s.inside) {
    if (a === 'auto') leaveHut(s);
    if (a === 'bivouac' || (a === 'cook' && s.inside.manned)) { say(s, a === 'cook' ? 'ここでは火を使えない。食卓や売店で食べよう' : '小屋の中ではできない', 'info'); return; }
  }
  if (a === 'auto') {
    if (!s.route) { say(s, 'ルートが決まっていない。地図で目的地を選ぼう', 'warn'); return; }
    if (s.watch) { if (s.watch.stop) watchNext(s); else s.watch.pause = !s.watch.pause; s.auto = !s.watch.pause; return; }
    s.auto = !s.auto;
    // 立ち止まって歩き直すと、道の違いに気づく
    if (s.auto) turnBack(s);
    if (s.auto && p.mode === 'rest') p.mode = 'walk';
    say(s, s.auto ? '自動で歩く（ルートをたどる）' : '自動歩行をやめた', 'info');
    return;
  }
  if (a === 'pace') {
    p.pace = p.pace === 'slow' ? 'normal' : p.pace === 'normal' ? 'fast' : 'slow';
    say(s, `歩くペース：${PACE[p.pace].label}`, 'info');
    return;
  }
  if (a === 'careful') { p.careful = !p.careful; say(s, p.careful ? '慎重に歩く（三点支持・足もとを確かめる）' : 'ふつうに歩く', 'info'); return; }
  if (a === 'lampred') {
    p.lampRed = !p.lampRed;
    say(s, p.lampRed ? 'ヘッドランプを赤い光にした。暗さに慣れた目が保てる。足もとは見えにくい' : 'ヘッドランプを白い光に戻した', 'info');
    return;
  }
  if (a === 'lamp') {
    if (!has(s.gear, 'lamp')) { say(s, 'ヘッドランプを持っていない', 'warn'); return; }
    p.lampOn = !p.lampOn;
    say(s, p.lampOn ? 'ヘッドランプをつけた' : 'ヘッドランプを消した', 'info');
    return;
  }
  if ((a === 'down' || a === 'rain') && p.fit.skills?.some((k) => k === 'naked' || k === 'bear' || k === 'gorilla')) {
    say(s, p.fit.skills?.includes('naked') ? '服は着ない主義だ（ふんどし一丁で行く）' : '毛皮があるので服は着ない', 'info');
    return;
  }
  if (a === 'down') {
    if (!has(s.gear, 'down')) { say(s, '防寒着を持っていない', 'warn'); return; }
    p.wearDown = !p.wearDown;
    say(s, p.wearDown ? '防寒着を着た' : '防寒着を脱いだ', 'info');
    return;
  }
  if (a === 'rain') {
    if (!has(s.gear, 'rain')) { say(s, 'レインウェアを持っていない', 'warn'); return; }
    p.wearRain = !p.wearRain;
    say(s, p.wearRain ? 'レインウェアを着た' : 'レインウェアを脱いだ', 'info');
    return;
  }
  if (a === 'drink') { drink(s, 0.3); return; }
  if (a === 'eat') { eat(s); return; }
  if (a === 'cook') { cook(s); return; }
  if (a === 'leech') { removeLeech(s); return; }
  if (a === 'cool') { coolDown(s); return; }
  if (a === 'foot') {
    if (p.mode !== 'walk' && p.mode !== 'rest') return;
    const r = careFoot(s);
    if (r.ok) passTime(s, 300);
    say(s, r.text, r.ok ? 'good' : 'info');
    return;
  }
  if (a === 'toiletkit') { useKit(s, say); return; }
  if (a === 'battery') {
    if (s.gear.batteryLeft <= 0) { say(s, has(s.gear, 'battery') ? 'モバイルバッテリーが空になった' : 'モバイルバッテリーを持っていない', 'warn'); return; }
    const add = Math.min(100 - p.phone, s.gear.batteryLeft);
    p.phone += add;
    s.gear.batteryLeft -= add;
    say(s, `スマートフォンを充電した（${Math.round(p.phone)}%）`, 'good');
    return;
  }
  if (a === 'rest') {
    if (p.mode === 'rest') { p.mode = 'walk'; say(s, '休憩を終えた', 'info'); return; }
    if (p.mode !== 'walk') return;
    p.mode = 'rest';
    s.auto = false;
    emptyShoes(s);
    say(s, s.atHut ? '小屋で休憩する（ベンチに座る）' : '座って休憩する', 'info');
    return;
  }
  if (a === 'aid') {
    if (s.gear.firstAidLeft <= 0) { say(s, has(s.gear, 'firstaid') ? '救急用品を使い切った' : 'ファーストエイドキットを持っていない', 'warn'); return; }
    if (p.bleeding <= 0 && p.fracture !== 1 && p.hp > 90 && !((p.hurt?.ankle ?? 0) > 0.3)) { say(s, '手当てが必要なけがはない', 'info'); return; }
    if (p.mode !== 'walk' && p.mode !== 'bivouac' && p.mode !== 'rest') return;
    p.mode = 'treat';
    p.modeT = 120;
    say(s, '応急処置をしている…', 'info');
    return;
  }
  if (a === 'bivouac') {
    if (p.mode === 'bivouac') { p.mode = 'walk'; say(s, 'ツェルトをたたんだ', 'info'); return; }
    if (p.mode !== 'walk' && p.mode !== 'rest') return;
    p.mode = 'bivouac';
    s.auto = false;
    say(s, has(s.gear, 'tsuelt') || !!tentOf(s.gear) ? 'ツェルトをかぶって風雨をしのぐ（動くとやめる）' : '岩陰で体を丸めて風を避ける（動くとやめる）', 'info', 1.5);
    return;
  }
  if (a === 'rescueDrill') {
    // チュートリアルの練習：ヘリは来させず（s.rescue を立てない）、いまの場所で呼べるかだけを確かめる
    const why = rescueBlock(s);
    s.events.push({ type: 'rescueDrill', ok: !why, why: why ?? '' });
    say(s, why ? `（練習）${why}` : '（練習）ここなら救助につながります。練習なのでヘリは来ません', why ? 'warn' : 'good', 3);
    return;
  }
  if (a === 'rescue') {
    if (s.rescue) { say(s, `救助を待っている（あと約 ${Math.ceil(s.rescue.eta / 60)} 分・ヘリが飛べるとき）`, 'info'); return; }
    const why = rescueBlock(s);
    if (why) { say(s, why, 'warn', 2); return; }
    s.rescue = { eta: range(s.rng, 3600, 6000) * (p.fit.rescueMul ?? 1) * (s.filed ? 0.85 : 1) * (s.app.near ? 0.4 : 1), waitingMsg: false };
    s.app.called = s.hours;
    p.phone = Math.max(0, p.phone - 3);
    say(s, '救助につながった。いまいる場所を伝えよう。ヘリは約 1〜2 時間で来る', 'good', 3);
    return;
  }
  // ---- 小屋の中
  if (a === 'enter') { enterHut(s); return; }
  if (a === 'leave') { if (leaveHut(s)) say(s, '小屋の外に出た', 'info'); return; }
  if (a.startsWith('go:')) { if (s.inside) goSpot(s.inside, a.slice(3) as SpotId); return; }
  if (a === 'airplane') {
    s.app.airplane = !s.app.airplane;
    say(s, s.app.airplane ? '機内モードにした（電池の減りがゆっくりになる。現在地は分かるが、連絡も緊急地震速報も届かない）' : '機内モードを切った', 'info', 2);
    return;
  }
  if (a === 'family') { tellFamily(s, say); return; }
  if (a === 'cancelHut') { cancelHut(s, say); return; }
  if (a === 'saveMap') {
    if (signalOf(s) < 0.3) { say(s, '電波が弱く、地図を保存できない', 'warn', 2); return; }
    s.app.map = true;
    say(s, '地図を保存した。圏外でも見られる', 'good');
    return;
  }
  if (a === 'file') {
    if (s.filed) { say(s, '登山届はもう出してある', 'info'); return; }
    s.filed = true;
    say(s, '登山届を書いて、ポストに入れた（行き先・日程・人数）。もしものとき、早く見つけてもらえる', 'good', 2);
    return;
  }
  // ---- 小屋・テント場
  if (a === 'stay:slow') { stay(s, 'lodge', true); return; }
  if (a.startsWith('stay:')) { stay(s, a.slice(5) as 'lodge' | 'tent' | 'bivy' | 'winter'); return; }
  const here = hutAt(s);
  if (a === 'toilet' && here && !here.hut && here.place.kind === 'trailhead') { s.toilet = 0; say(s, '登山口のトイレを使った', 'info'); return; }
  if (a === 'buy:noodle' || a === 'buy:warmer' || a === 'buy:map' || a.startsWith('souvenir:') || a === 'dry' || a === 'askWeather' || a === 'buy:water' || a === 'buy:snack' || a === 'buy:meal' || a === 'buy:beer' || a === 'charge' || a === 'bath' || a === 'clinic' || a === 'toilet') {
    if (!here || !here.hut) { say(s, '小屋のそばでないとできない', 'warn'); return; }
    const h = here.hut;
    if (p.fit.skills?.includes('bear') && here.hut) { say(s, '「クマだ！」小屋は大騒ぎ。売店も使えない（クマは山の水と木の実で）', 'warn', 2); return; }
    if (!here.open) { say(s, shutText(s, h), 'warn'); return; }
    if (lightsOut(s.clock) && !s.sandbox && !['buy:water', 'toilet', 'dry', 'clinic'].includes(a)) { say(s, '消灯のあとで、だれもいない。朝になってから', 'warn'); return; }
    if (a === 'buy:water') {
      if (h.water === null) { say(s, 'ここでは水を売っていない', 'warn'); return; }
      const need = Math.max(0, s.gear.bottleL - s.gear.n.water);
      if (need < 0.1) { say(s, '水筒はいっぱい', 'info'); return; }
      const L = Math.ceil(need * 2) / 2;
      if (h.water > 0 && !pay(s, buyPrice(s, h.water * L * people(s)), '水')) return;
      s.gear.n.water = s.gear.bottleL;
      p.thirst = Math.max(0, p.thirst - 0.4);
      say(s, h.water > 0 ? `水を ${L.toFixed(1)} L 買った（${buyPrice(s, h.water * L * people(s)).toLocaleString()} 円）` : `水場で水をくんだ（${L.toFixed(1)} L・無料）`, 'good');
      return;
    }
    if (a === 'buy:noodle' || a === 'buy:warmer' || a === 'buy:map' || a.startsWith('souvenir:')) {
      if (!h.shop) { say(s, '売店がない', 'warn'); return; }
      if (a === 'buy:noodle') {
        const price = buyPrice(s, 500);
        if (!pay(s, price, 'カップ麺')) return;
        p.gut += 380; p.thirst = Math.max(0, p.thirst - 0.15); p.mental = Math.min(100, p.mental + 5);
        passTime(s, 900, { feelC: () => 16, clo: 1.4 });
        say(s, `お湯を入れてもらって、カップ麺を食べた（${price} 円・15 分）。しみる…`, 'good');
      } else if (a === 'buy:warmer') {
        if ((s.warmUntil ?? -1) > s.hours) { say(s, 'カイロはまだあたたかい', 'info'); return; }
        const price = buyPrice(s, 200);
        if (!pay(s, price, 'カイロ')) return;
        s.warmUntil = s.hours + 10;
        say(s, `カイロを買って貼った（${price} 円・10 時間ほどあたたかい）`, 'good');
      } else if (a === 'buy:map') {
        if (has(s.gear, 'map')) { say(s, '地図・コンパスはもう持っている', 'info'); return; }
        const price = buyPrice(s, 1200);
        if (!pay(s, price, '地図')) return;
        s.gear.n.map = 1;
        say(s, `登山地図とコンパスを買った（${price.toLocaleString()} 円）。電池が切れても道がわかる`, 'good', 2);
      } else {
        const q = souvenirsAt(h.name).find((o) => `souvenir:${o.id}` === a);
        if (!q) { say(s, 'その品はここには置いていない', 'warn'); return; }
        if (s.sandbox) { say(s, '確認モードでは買えない', 'info'); return; }
        if (!pay(s, q.yen, q.name)) return;
        p.mental = Math.min(100, p.mental + 3);
        s.events.push({ type: 'souvenir', id: q.id, hut: h.name });
        say(s, `${q.name}を買った（${q.yen.toLocaleString()} 円）。山のいい思い出`, 'good');
      }
      return;
    }
    if (a === 'dry') {
      if (p.wet < 0.03) { say(s, '服は乾いている', 'info'); return; }
      passTime(s, 1800, { feelC: () => 20, clo: 1.2 });
      p.wet = Math.max(0, p.wet - 0.75);
      p.mental = Math.min(100, p.mental + 3);
      say(s, `ストーブのそばで服と靴を乾かした（30 分${p.wet > 0.05 ? '・まだ少し湿っている' : ''}）`, 'good');
      return;
    }
    if (a === 'askWeather') {
      const at = (d: number) => s.weather.forecast[Math.min(s.weather.forecast.length - 1, Math.max(0, Math.floor((s.hours + d) / 3)))];
      const list = [3, 6, 12, 24].map((d) => `${d === 24 ? '明日の今ごろ' : `${clockText((s.clock + d) % 24)}ごろ`} ${WEATHER[at(d)].icon}${WEATHER[at(d)].label}`);
      say(s, `受付で天気予報を教えてもらった：${list.join('、')}（予報は外れることもある）`, 'info', 2.5);
      const early = s.clock < 4;
      say(s, `${early ? '今朝' : 'あすの朝'}の雲海は、${seaWord(seaForecast(s.weather, Math.floor(s.hours / 24) + (early ? 0 : 1), s.season.id))}`, 'info', 2);
      return;
    }
    if (a === 'buy:snack') {
      if (!h.shop) { say(s, '売店がない', 'warn'); return; }
      if (!pay(s, buyPrice(s, 600), '行動食')) return;
      s.gear.n.snack += 2;
      say(s, `売店で行動食を 2 個買った（${buyPrice(s, 600)} 円）`, 'good');
      return;
    }
    if (a === 'buy:beer') {
      // 小屋の前のベンチで缶ビール（子どもはジュース）。気分は上がるが、体の水は減り、高い所では高山病が出やすくなる
      if (!h.shop) { say(s, '売店がない', 'warn'); return; }
      const kid = !!p.fit.skills?.includes('kid') || p.charaId === 'magician';
      const price = buyPrice(s, kid ? 500 : 900);
      if (!pay(s, price, kid ? 'ジュース' : 'ビール')) return;
      p.mental = Math.min(100, p.mental + (kid ? 6 : 10));
      if (kid) p.thirst = Math.max(0, p.thirst - 0.3);
      else {
        p.thirst = Math.max(0, p.thirst - 0.1) + 0.15;
        if (p.y > 2400) p.ams = Math.min(100, p.ams + 4);
      }
      p.mode = 'rest';
      passTime(s, 900, { feelC: () => 14, clo: 1.2 });
      const jug = !!s.inside && !kid;
      s.events.push({ type: 'act', what: 'beer', jug });
      if (jug) say(s, `食堂で中ジョッキの生ビールを頼んだ（${price} 円）。${s.party.length ? '仲間と乾杯！ ' : ''}山では酔いやすいので、水もいっしょに`, 'good', 2);
      else say(s, kid ? `ベンチでジュースを飲んだ（${price} 円）。おいしい！` : `ベンチで缶ビールを飲んだ（${price} 円）。最高の一杯！ ただし山の上では酔いやすく、のども渇く`, 'good', 2);
      return;
    }
    if (a === 'buy:meal') {
      if (!h.meal) { say(s, '軽食の用意がない', 'warn'); return; }
      if (!pay(s, hutPrice(s, h.meal), '軽食')) return;
      p.gut += 700; p.thirst = Math.max(0, p.thirst - 0.3); p.mental = Math.min(100, p.mental + 6);
      for (const m of s.party) m.gut += 700;
      passTime(s, 1800, { feelC: () => 16, clo: 1.4 });
      say(s, `小屋の食堂で温かいごはんを食べた（${hutPrice(s, h.meal).toLocaleString()} 円・30 分）`, 'good');
      return;
    }
    if (a === 'charge') {
      if (!h.charge) { say(s, 'ここでは充電できない', 'warn'); return; }
      if (h.charge === 'guest' && s.checkedIn !== h.name) { say(s, '館内のコンセントは宿泊者のみ', 'warn'); return; }
      if (typeof h.charge === 'number' && !pay(s, h.charge, '充電')) return;
      passTime(s, 3600, { feelC: () => 16, clo: 1.4 });
      p.phone = 100;
      say(s, 'スマートフォンを充電した（100%・1 時間）', 'good');
      return;
    }
    if (a === 'bath') {
      if (!bathOpen(h, s.season.month)) { say(s, h.bath ? 'いまの季節、お風呂は休み' : 'この小屋にはお風呂がない', 'warn'); return; }
      if (s.checkedIn !== h.name) { say(s, 'お風呂は宿泊者のみ（先に宿泊の手続きを）', 'warn'); return; }
      (s as GameState & { bathed?: boolean }).bathed = true;
      p.mental = Math.min(100, p.mental + 12);
      p.wet = 0;
      p.fatigue = Math.max(0, p.fatigue - 4);
      say(s, `お風呂に入った。生き返る…（${h.bath}）`, 'good', 2);
      return;
    }
    if (a === 'clinic') {
      if (!clinicOpen(h, s.season)) { say(s, h.clinic ? '診療所を使えるのは夏山のあいだだけ（ゲームの設定）' : 'この小屋に診療所はない', 'warn'); return; }
      p.bleeding = 0;
      if (p.fracture === 1) p.fracture = 2;
      p.hp = Math.min(100, p.hp + 15);
      p.ams = Math.max(0, p.ams - 20);
      say(s, '診療所で手当てを受けた（費用は実費）', 'good', 2);
      return;
    }
    if (a === 'toilet') {
      if (!pay(s, TOILET_YEN, 'トイレ協力金')) return;
      s.stats.tipped = (s.stats.tipped ?? 0) + 1;
      s.toilet = 0;
      p.mental = Math.min(100, p.mental + 2);
      say(s, `トイレを借りた（協力金の目安 ${TOILET_YEN} 円）`, 'info');
      return;
    }
  }
}

/** 小屋の中に入る。入れないときは理由を知らせる */
export function enterHut(s: GameState): boolean {
  const p = s.player;
  if (s.inside) return false;
  const here = hutAt(s);
  if (!here || (here.place.kind !== 'hut' && here.place.kind !== 'shelter')) { say(s, '入れる小屋のそばにいない', 'warn'); return false; }
  if (p.mode !== 'walk' && p.mode !== 'rest') return false;
  if (s.quake || hoisting(s) || s.rocks.some((r) => !r.resting)) { say(s, '今は入れない。落ち着いてから', 'warn'); return false; }
  if (p.fit.skills?.includes('bear')) { say(s, '「クマだ！」 小屋には入れない（クマは外で過ごす）', 'warn', 2); return false; }
  // 確認モードでは、無人の季節でも中を見られる
  const open = here.open || !!s.sandbox;
  if (!roomFor(here.place, here.hut, open)) { say(s, here.hut && !here.open ? shutText(s, here.hut) : `${here.place.name}には入れない`, 'warn'); return false; }
  const i = makeInside(s.terrain, here.place, here.hut, open);
  if (!i) { say(s, `${here.place.name}には入れない`, 'warn'); return false; }
  s.inside = i;
  if (i.manned && lightsOut(s.clock) && !s.sandbox) say(s, '消灯のあとの小屋。みんな眠っている。明かりは手もとだけ、荷物の音も小さく', 'info', 2.5);
  // クマに追われて逃げ込んだときなど：出るころには、外の動物はいなくなっている
  s.animals.length = 0;
  s.auto = false;
  p.mode = 'walk'; p.moving = false; p.speed = 0;
  s.events.push({ type: 'inside', on: true });
  say(s, i.winter ? `${i.name}の冬期小屋に入った（無人）` : i.manned ? `${i.name}に入った` : `${i.name}に入った（無人）`, 'info');
  return true;
}
/** 外に出る（入る前に立っていた所に戻る） */
export function leaveHut(s: GameState): boolean {
  if (!s.inside) return false;
  s.inside = null;
  if (s.player.mode === 'rest') s.player.mode = 'walk';
  s.events.push({ type: 'inside', on: false });
  return true;
}

/** 料理（お湯を沸かす）。冬は雪を溶かして水も作る */
function cook(s: GameState) {
  const p = s.player, g = s.gear;
  if (!has(s.gear, 'stove')) { say(s, 'バーナーを持っていない', 'warn'); return; }
  const air = airTemp(doyOf(s), s.clock, p.y, s.weather);
  // ビバークのツェルト・テントの中：危険を知らせ、もう一度選んだときだけ使う
  const covered = p.mode === 'bivouac' && (!!tentOf(g) || has(g, 'tsuelt'));
  const w = s as GameState & { fireWarned?: number };
  if (covered && s.t - (w.fireWarned ?? -1e9) > 1800) { w.fireWarned = s.t; say(s, `${FIRE_NOTE}（それでも使うなら、もう一度押す）`, 'danger', 3); return; }
  const wind = covered ? 0 : s.env.windOut;
  if (!burn(g, BOIL_G, air, wind)) { say(s, g.gasLeft > 0 ? 'ガスの残りが少なく、お湯が沸かない' : 'ガスがない', 'warn'); return; }
  const got = s.env.snow > 0.1 ? meltSnow(g, air, wind) : 0;
  passTime(s, 1800 + 900 * got, { clo: 1.5 });
  const melt = got > 0.05 ? `（雪を溶かして水を ${got.toFixed(1)} L 作った）` : '', gas = `・ガス残り ${Math.round(g.gasLeft)} g`;
  if (got) p.thirst = Math.max(0, p.thirst - 0.3);
  if (g.n.meal > 0) {
    g.n.meal--;
    const fm = p.fit.foodMul ?? 1;
    p.gut += 550 * fm; p.thirst = Math.max(0, p.thirst - 0.3); p.mental = Math.min(100, p.mental + 6 * fm);
    say(s, `お湯を沸かして山ごはんを食べた${melt}（残り ${g.n.meal} 食${gas}）`, 'good');
  } else {
    p.thirst = Math.max(0, p.thirst - 0.3); p.mental = Math.min(100, p.mental + 3);
    say(s, `温かい飲み物を作った${melt}${gas}`, 'good');
  }
  if (covered && s.rng() < 0.3) {
    p.hp -= 14; p.mental -= 10; p.ams = Math.min(100, p.ams + 20);
    say(s, '頭が痛い…一酸化炭素中毒の症状だ。すぐに入口を開けて換気した', 'danger', 3);
  } else if (!s.season.icy && s.env.windOut > 8 && !g.n.windscreen) say(s, '風で火があおられ、ガスを多く使った。風よけがあると節約できる', 'info');
}

/** 泊まる：小屋泊・テント泊・冬期小屋・野宿。朝まで時間を進める */
function stay(s: GameState, kind: 'lodge' | 'tent' | 'bivy' | 'winter', slow = false) {
  const p = s.player, g = s.gear;
  if (kind === 'tent' || kind === 'bivy') leaveHut(s);
  if (p.mode !== 'walk' && p.mode !== 'rest' && p.mode !== 'bivouac') return;
  const here = hutAt(s);
  const h = here?.hut;
  const notes: string[] = [];
  let style: StayStyle = 'hut', where = here?.place.name ?? '現在地';
  let feelC: (air: number, wind: number) => number = (air, wind) => windChill(air, wind);
  let clo = 1.2 + (p.wearDown ? 1.1 * (p.fit.downMul ?? 1) : 0);
  let quality = 0.85;
  let dinner = 0, breakfast = 0;
  let camp: { tent: NonNullable<ReturnType<typeof tentOf>>; max: number; rain: number; snowy: boolean } | null = null;
  if (p.fit.skills?.includes('bear') && (kind === 'lodge' || kind === 'winter' || kind === 'tent')) { say(s, 'クマは小屋にもテント場にも泊まれない（その場で寝る＝ビバーク）', 'warn', 2); return; }
  if (kind === 'lodge') {
    if (!h || here!.place.kind === 'tentsite') { say(s, '小屋のそばでないと泊まれない', 'warn'); return; }
    if (!here!.open) { say(s, `${shutText(s, h)}${h.winterRoom ? '。冬期小屋なら使える' : ''}`, 'warn'); return; }
    if (!h.lodge) { say(s, `${h.name}は泊まれない（休憩のみ）`, 'warn'); return; }
    if (!pay(s, hutPrice(s, h.lodge), '1 泊 2 食')) return;
    s.checkedIn = h.name;
    where = h.name;
    feelC = () => 15;
    clo = 2.6; // 布団
    const leaf = h.name.startsWith('涸沢') ? leafCrowd(s.season, s.day) : 0;
    const crowd = Math.min(1.3, s.season.crowd * (leaf || nightMul(s.season, s.day))) * (s.clock > 14 ? 1 : 0.8);
    if (leaf > 2) notes.push('紅葉の週末。夕食は何回にも分けて、廊下まで人でいっぱい');
    quality = 0.92 - 0.25 * crowd * (h.cap && h.cap > 300 ? 1 : 0.6);
    if (crowd > 0.8) notes.push('混雑していて、布団 1 枚に 2 人の窮屈な夜');
    // 予約（19-2）：予約なしでも断られないが、すみの寝床で眠りが浅い
    if (s.app.book) {
      const b = tonight(s);
      if (b?.hut === h.name) { b.state = 'stayed'; notes.push('予約していたので、寝床が用意されていた'); }
      else {
        quality -= 0.18;
        notes.push('予約がなく、通路のわきの寝床。人が通るたびに目が覚めた');
        say(s, `小屋の人：「予約がないのですね。安全のためにお泊めしますが、次からは予約をお願いします」`, 'warn', 3);
      }
    }
    // 夕食の時間に間に合ったか（10-6）
    const table = dinnerAt(s.clock);
    dinner = table === 'ok' ? 900 : table === 'late' ? 400 : 0; breakfast = 700;
    if (table === 'late') { notes.push('夕食の時間に間に合わず、残りごはんのおにぎりだけ'); say(s, '小屋の人：「遅かったですね、心配しました。夕食は終わったので、おにぎりだけ用意します」', 'warn', 3); }
    else if (table === 'none') {
      quality -= 0.08; p.mental = Math.max(0, p.mental - 5);
      const k = Math.min(2, g.n.snack); g.n.snack -= k; dinner = 240 * k;
      notes.push(k ? '消灯のあとに着き、夕食は行動食だけ' : '消灯のあとに着き、夕食はなし');
      say(s, '消灯のあとに着いた。小屋の人を起こしてしまい、暗い廊下を静かに通って寝床へ', 'warn', 3);
    } else if (s.clock > HUT_DAY.hope) say(s, '小屋の人：「間に合ってよかった。次は 16 時までに着くつもりで歩いてくださいね」', 'info', 2);
    if (h.charge === 'guest' || typeof h.charge === 'number') { p.phone = 100; notes.push('館内でスマートフォンを充電'); }
    say(s, `${h.name}に泊まる（1 泊 2 食 ${hutPrice(s, h.lodge).toLocaleString()} 円）。${table === 'ok' ? '夕食 17:30・' : ''}消灯 20:00`, 'good', 2);
  } else if (kind === 'winter') {
    if (!h?.winterRoom) { say(s, '冬期小屋がない', 'warn'); return; }
    if (here!.open) { say(s, '小屋が営業している間は、本館に泊まろう', 'info'); return; }
    if (!pay(s, hutPrice(s, h.winterRoom), '冬期小屋')) return;
    style = 'hut';
    where = `${h.name} 冬期小屋`;
    feelC = (air) => air + 12;
    const r = sleepRating(g);
    clo = 1.2 + (p.wearDown ? 1.1 * (p.fit.downMul ?? 1) : 0) + (r === null ? 0.3 : r < -5 ? 6 : 3.5);
    quality = 0.7;
  } else if (kind === 'tent') {
    style = 'tent';
    const site = here?.place.kind === 'tentsite' ? here.place : here?.hut?.tent ? here.place : null;
    if (!site) { say(s, 'テント場でないとテントは張れない（国立公園のきまり）', 'warn', 2); return; }
    const tent = tentOf(g);
    if (!tent) { say(s, 'テントを持っていない', 'warn'); return; }
    if (here!.open && tentFull(s, h?.name)) {
      say(s, `${h!.name}のテント場は満杯（39 張）。小屋の人：「殺生小屋のテント場まで下りてください。小屋の中なら泊まれます」`, 'warn', 3.5);
      return;
    }
    const price = h?.tent?.price ?? 2000;
    if (here!.open && !pay(s, hutPrice(s, price), 'テント場')) return;
    where = site.name;
    const r = sleepRating(g);
    const snowy = s.env.snow > 0.2, spade = has(g, 'shovel'), min = pitchMin(tent, snowy, spade), wall = blockWall(snowy, spade);
    passTime(s, min * 60, { clo: 1.5 });
    notes.push(snowy ? `雪を踏み固めて${wall < 1 ? '、風よけのブロックを積み' : ''}、${min} 分で張った` : `張り綱を石で留め、${min} 分で張った`);
    camp = { tent, max: 0, rain: 0, snowy };
    const cp = camp, hole = g.tentBroken ? 0.35 : 0.08;
    feelC = (air, wind) => { cp.max = Math.max(cp.max, wind * wall); cp.rain = Math.max(cp.rain, s.weather.now.rain); return windChill(air + (g.tentBroken ? 1 : tent.warm), wind * hole * wall); };
    clo = 1.2 + (p.wearDown ? 1.1 * (p.fit.downMul ?? 1) : 0) + (r === null ? 0.4 : r < -5 ? 6 : 3.6);
    if (r === null) notes.push('寝袋がなく、寒くてほとんど眠れない');
    quality = 0.8;
    say(s, `${site.name}にテントを張った${here!.open ? `（${hutPrice(s, price).toLocaleString()} 円）` : ''}`, 'good', 2);
  } else {
    style = 'bivy';
    const emergency = p.lost || p.hp < 50 || p.fracture > 0 || s.light < 0.2;
    if (!emergency) say(s, s.terrain.region.parkRule ?? PARK_RULE, 'warn', 3);
    const shelter = !!tentOf(g) || has(g, 'tsuelt');
    const r = sleepRating(g);
    feelC = (air, wind) => windChill(air + (shelter ? 2 : 0), wind * (shelter ? 0.2 : 0.6));
    clo = 1.2 + (p.wearDown ? 1.1 * (p.fit.downMul ?? 1) : 0) + (shelter ? 0.5 : 0) + (r === null ? 0 : r < -5 ? 5 : 3);
    quality = shelter ? 0.55 : 0.35;
    where = '野宿（ビバーク）';
    notes.push(shelter ? 'ツェルトの中で、岩の上に横になった' : '何もなく、岩陰で膝を抱えて夜を明かした');
  }
  // 冬期小屋は管理人がいない（食事は出ない）ので、テントや野宿と同じく自炊する
  const selfCook = style !== 'hut' || kind === 'winter';
  // 火は、テントの外の風の弱い所で使う（中では使わない）
  const airNow = () => airTemp(doyOf(s), s.clock, p.y, s.weather), cookWind = kind === 'winter' ? 0 : Math.min(8, s.env.windOut * 0.5);
  if (camp && has(g, 'stove')) notes.push('火はテントの外で使った（中では火事と一酸化炭素中毒のおそれ）');
  if (selfCook) {
    // 自分で夕食を作る。雪があれば、ついでに雪を溶かして水を満たす（料理と同じ）
    if (g.n.meal > 0 && has(g, 'stove') && burn(g, BOIL_G, airNow(), cookWind)) {
      g.n.meal--; dinner = 550 * (p.fit.foodMul ?? 1); notes.push(p.fit.foodMul && p.fit.foodMul > 1 ? '腕をふるった山ごはんで夕食' : '山ごはんで夕食');
      const got = s.env.snow > 0.1 ? meltSnow(g, airNow(), cookWind) : 0;
      if (got > 0.05) notes.push(`雪を溶かして水を ${got.toFixed(1)} L 作った（ガス残り ${Math.round(g.gasLeft)} g）`);
    }
    else if (g.n.snack > 0) { const k = Math.min(2, g.n.snack); g.n.snack -= k; dinner = 240 * k; notes.push('夕食は行動食だけ'); }
    else notes.push('食べるものがない');
  }
  const report = sleepUntil(s, { style, where, feelC, clo, quality, dinner, breakfast, notes });
  if (selfCook && g.n.meal > 0 && has(g, 'stove') && burn(g, BOIL_G, airNow(), cookWind)) {
    g.n.meal--; p.gut += 550 * (p.fit.foodMul ?? 1); report.notes.push('朝は山ごはん');
    if (s.env.snow > 0.1) meltSnow(g, airNow(), cookWind);
  }
  else if (selfCook && g.n.snack > 0) { g.n.snack--; p.gut += 240; }
  if (camp) morningCamp(s, camp, report);
  if (kind === 'lodge') {
    if (slow) {
      // 朝食の時間（5:30。冬は起きてから 1 時間後）まで待って、30 分で食べる
      passTime(s, 5400, { clo: 1.8 });
      report.notes.push(sunriseNote(s));
      p.mental = Math.min(100, p.mental + 6); p.fatigue = Math.max(0, p.fatigue - 3);
      report.to = s.hours; report.hours = report.to - report.from;
    } else report.notes.push('朝食は弁当にしてもらい、早立ち');
  }
  s.stats.nights.push({ where, style });
  s.events.push({ type: 'sleep', report });
}

/** テント泊の朝：強い風でポールが折れることがある。結露で濡れる。片づけに時間がかかる */
function morningCamp(s: GameState, c: { tent: NonNullable<ReturnType<typeof tentOf>>; max: number; rain: number; snowy: boolean }, r: SleepReport) {
  const p = s.player, g = s.gear;
  if (!g.tentBroken && s.off.rng() < poleBreak(c.tent, c.max)) {
    g.tentBroken = true;
    p.mental -= 12; p.fatigue = Math.min(100, p.fatigue + 8); p.wet = Math.min(1, p.wet + 0.3);
    r.quality *= 0.6;
    r.notes.push(`夜中の強風（${Math.round(c.max)} m/s）でポールが折れ、つぶれたテントの中で朝を待った`);
  }
  const dew = 0.08 + c.rain * (1 - c.tent.rain) * 0.8;
  p.wet = Math.min(1, p.wet + dew);
  r.notes.push(c.rain * (1 - c.tent.rain) > 0.12 ? '雨がしみて、寝袋も服も湿った' : '結露でテントの内側が濡れていた');
  passTime(s, (c.snowy ? 25 : 15) * 60, { clo: 1.8 });
}

/** 夕方〜朝まで（起きる時刻は 4:30、冬は 6:30）。睡眠の質で疲れの戻りが変わる */
function sleepUntil(s: GameState, o: {
  style: StayStyle; where: string; feelC: (air: number, wind: number) => number; clo: number; quality: number;
  dinner: number; breakfast: number; notes: string[];
}): SleepReport {
  const p = s.player;
  const from = s.hours;
  // 冬は日の出が 7 時ごろ。4:30 に起きると、暗い外で 2 時間以上待つか、凍った道を暗いうちに歩くことになっていた
  const wake = s.season.id === 'winter' ? 6.5 : 4.5;
  let target = Math.floor(s.hours / 24) * 24 + wake;
  if (target - s.hours < 6) target += 24;
  const sleepAt = target - (wake + 4); // 20:00
  let minTemp = Infinity, qSum = 0, qN = 0, woke = false;
  const bathed = (s as GameState & { bathed?: boolean }).bathed;
  if (bathed) o.quality = Math.min(1, o.quality + 0.06);
  const ate = { dinner: false };
  s.npcs.length = 0;
  s.animals.length = 0;
  s.rocks.length = 0;
  p.mode = 'rest';
  s.auto = false;
  const total = (target - s.hours) * 3600;
  passTime(s, total, {
    feelC: (air, wind) => { minTemp = Math.min(minTemp, air); return o.feelC(air, wind); },
    clo: o.clo,
    sleeping: false,
    onStep: (dt) => {
      if (!ate.dinner && (s.clock >= 17.5 || s.hours >= sleepAt - 2)) {
        ate.dinner = true;
        if (o.dinner) { p.gut += o.dinner; for (const m of s.party) m.gut += o.dinner; }
        p.thirst = Math.max(0, p.thirst - (o.style === 'hut' ? 1.5 : 0.6));
        for (const m of s.party) m.thirst = Math.max(0, m.thirst - 1);
      }
      if (s.hours >= sleepAt) {
        // 眠っている：寒さと高山病で眠りが浅くなる
        let q = o.quality;
        if (p.core < 36.2) q *= 0.5;
        if (p.ams > 40) q *= 0.75;
        qSum += q; qN++;
        p.fatigue = Math.max(0, p.fatigue - 11 * q * (dt / 3600));
        p.breath = 0;
        p.hp = Math.min(100, p.hp + 1.5 * q * (dt / 3600));
        for (const m of s.party) { m.fatigue = Math.max(0, m.fatigue - 11 * q * (dt / 3600)); m.breath = 0; }
        if (p.core < 33.5) { woke = true; return true; }
      }
      return false;
    },
  });
  if (s.day > s.snowDay) { s.snowDay = s.day; layDate(s.terrain, s.day); } // 夜のうちに解けた分・積もった分
  const quality = qN ? qSum / qN : o.quality;
  if (o.breakfast) { p.gut += o.breakfast; for (const m of s.party) m.gut += o.breakfast; p.thirst = Math.max(0, p.thirst - 0.5); }
  p.mental = clamp(p.mental + 18 * quality - (quality < 0.4 ? 10 : 0), 0, 100);
  s.toilet = 0.1; // 泊まる所（小屋・テント場）のトイレで済ませる
  p.mode = 'walk';
  p.wet = o.style === 'hut' ? 0 : p.wet * 0.6;
  if (p.hurt) { p.hurt.ankle = Math.max(0, p.hurt.ankle - 0.25); p.hurt.head = Math.max(0, p.hurt.head - 0.3); }
  (s as GameState & { bathed?: boolean }).bathed = false;
  s.checkedIn = null;
  const notes = o.notes.slice();
  if (woke) notes.push('寒さで目が覚めた！ 低体温の危険');
  if (bathed) notes.push('お風呂で疲れがとれた');
  const ache = legsSlept(s, quality);
  if (ache) notes.push(ache);
  const r: SleepReport = {
    where: o.where, style: o.style, from, to: s.hours, hours: s.hours - from, quality,
    minTemp: Number.isFinite(minTemp) ? minTemp : 0, notes,
  };
  say(s, `${clockText(s.clock)} 起床（${o.where}）。眠りの質 ${Math.round(quality * 100)}%・最低気温 ${r.minTemp.toFixed(0)}℃`, quality > 0.6 ? 'good' : 'warn', 3);
  return r;
}

function finishAid(s: GameState) {
  const p = s.player;
  s.gear.firstAidLeft--;
  const done: string[] = [];
  if (p.bleeding > 0) { p.bleeding = 0; done.push('止血'); }
  if (p.fracture === 1) { p.fracture = 2; done.push('骨折を固定'); }
  if ((p.hurt?.ankle ?? 0) > 0.05) { p.hurt!.ankle *= 0.5; done.push('足首をテーピング'); }
  p.hp = Math.min(100, p.hp + 6);
  p.mental = Math.min(100, p.mental + 8);
  say(s, `応急処置：${done.length ? done.join('・') : '傷の手当て'}（残り ${s.gear.firstAidLeft} 回）`, 'good', 1.8);
}

/** 目的地を変える（現在地から経路を引き直す） */
export function setGoal(s: GameState, id: string) {
  const t = s.terrain, p = s.player;
  const dest = placeByName(t, id);
  if (!dest) return;
  const here: Place = { id: 'here', name: '現在地', kind: 'area', kana: '', x: p.x, z: p.z, y: p.y };
  const r = planOpen(t, [here, dest], s.season, (k) => s.collapses.some((q) => Math.hypot(t.graph.x[k] - q.x, t.graph.z[k] - q.z) < q.r + 2));
  if (!r) { say(s, `${dest.name}への道が見つからない`, 'warn'); return; }
  s.route = snowRoute(t, r, s.season);
  s.lost.astray = null;
  s.routeIdx = 0;
  s.freeRoam = false;
  say(s, `目的地を${dest.name}にした（${(r.length / 1000).toFixed(1)} km・↑${Math.round(r.up)} m ↓${Math.round(r.down)} m）`, 'info', 2);
}

/** テスト用：地点へ移動する */
export function warp(s: GameState, id: string) {
  const t = s.terrain;
  const pl = placeByName(t, id);
  if (!pl) return;
  const p = s.player;
  const hit = nearestTrail(t, pl.x, pl.z);
  let q = hit.pt;
  // 小屋の中なら、少しずらす
  const tr = hit.trail;
  for (let k = 1; k < 12 && t.huts.some((h) => insideHut(h, q.x, q.z, 1)); k++) q = tr.pts[Math.min(tr.pts.length - 1, hit.index + k)];
  p.x = q.x; p.z = q.z; p.y = heightAt(t, p.x, p.z);
  p.mode = 'walk'; p.slide = null; p.lost = false; p.gasp = 0;
  s.inside = null;
  s.crumbs.length = 0;
  s.party.forEach((m, k) => { m.x = p.x; m.z = p.z + (k + 1) * 1.5; m.y = heightAt(t, m.x, m.z); });
  s.npcs.length = 0;
  if (s.route) s.routeIdx = progressOn(s.route, p.x, p.z).i;
  say(s, `（テスト）${pl.name}へ移動`, 'info');
}

/** 仲間を含めた体の状態のまとめ（表示用） */
export function bodySummary(b: Body) {
  return { thirstPct: thirstPct(b), notes: bodyNotes(b) };
}

export const isEnded = (s: GameState) => ENDED.includes(s.player.mode);
export { inField, S, type Route, gradAt };
