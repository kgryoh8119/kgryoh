// でたらめな操作をぶつけて、止まる・数が壊れる所を探す（画面なし。src/sim だけを動かす）。
//   npm run fuzz                      5 山域を 6 回ずつ（1 分ほど）
//   npm run fuzz -- --region alps --n 14    1 山域だけ（北アルプスは 1 回 3 秒ほど、ほかは 1 秒ほど）
//   npm run fuzz -- --region tanigawa --seed 71 --n 1 --trace     見つかった 1 件をもう一度（同じ種なら同じ結果）
// 見る所：例外、NaN・Infinity、画面に出る文（NaN・undefined・「-0℃」など）、範囲の外の数（体力・お金・持ち物・電池・水）、地図の外、書き残して続けたときの違い。
// 見つかったら終了コード 1。種・操作の番号・直前の操作を出す。
import { readFileSync } from 'node:fs';
import { decodeCore } from '../../src/sim/data.ts';
import { buildTerrain, cloneTerrain, type Terrain } from '../../src/sim/terrain.ts';
import { newGame, step, warp, type Action } from '../../src/sim/game.ts';
import { coursesOf } from '../../src/sim/mountains.ts';
import { ITEMS, type Packing } from '../../src/sim/gear.ts';
import { ENDED, type GameState } from '../../src/sim/state.ts';
import { canPack, pack, unpack } from '../../src/sim/resume.ts';
import type { RegionId } from '../../src/sim/regions.ts';
import type { SeasonId } from '../../src/sim/season.ts';

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? undefined : process.argv[i + 1]; };
const N = +(arg('n') ?? 6), FROM = +(arg('seed') ?? 1), STEPS = +(arg('steps') ?? 2500), trace = process.argv.includes('--trace');
const REGIONS = (arg('region')?.split(',') ?? ['alps', 'takao', 'tanzawa', 'tanigawa', 'fuji']) as RegionId[];
const SEASONS: SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

function rngOf(seed: number) { let a = (seed * 0x9e3779b1) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** 遊ぶ人が画面から出せる操作。片方だけ・2 回続けて・場違いな所でも押す */
const ACTS: Action[] = [
  'airplane', 'family', 'saveMap', 'cancelHut', 'quake', 'slip', 'drill', 'rescueDrill', 'arrest', 'aid', 'bivouac', 'rescue', 'down', 'rain', 'careful', 'lamp', 'lampred', 'pace', 'rest', 'auto', 'eat', 'drink',
  'cook', 'battery', 'toiletkit', 'leech', 'cool', 'foot', 'offgo', 'brace', 'stay:lodge', 'stay:slow', 'stay:tent', 'stay:bivy', 'stay:winter', 'helmet', 'photo', 'enter', 'leave', 'dry', 'file', 'askWeather',
  'buy:water', 'buy:snack', 'buy:meal', 'buy:beer', 'buy:noodle', 'buy:warmer', 'buy:map', 'charge', 'bath', 'clinic', 'toilet', 'continue', 'scale:1', 'scale:30', 'scale:120', 'scale:skip',
  'koyari:guide', 'koyari:lead', 'koyari:quit', 'koyari:dance', 'koyari:rappel', 'tell:gps', 'tell:place', 'tell:vague', 'bear:back', 'bear:fight', 'bear:close', 'repel:spray', 'repel:whistle', 'repel:firecracker',
  'go:desk', 'go:shop', 'go:stove', 'go:table', 'go:door',
];

/** 事故を起こす操作は、たまにだけ。小屋では小屋の操作を多めに */
const CALM = ACTS.filter((a) => !['quake', 'slip', 'drill', 'rescueDrill', 'rescue', 'bivouac', 'stay:bivy'].includes(a));
const HUT = ACTS.filter((a) => /^(enter|leave|dry|file|askWeather|charge|bath|clinic|toilet|continue|stay:(lodge|tent|slow)|buy:.*|go:.*)$/.test(a));

/** 数が壊れていないか。最初に見つけた 1 つを返す */
function broken(s: GameState): string | null {
  const seen = new Set<object>();
  const nan = (v: unknown, at: string, depth: number): string | null => {
    if (typeof v === 'number') return Number.isNaN(v) ? `${at} が NaN` : null;
    if (!v || typeof v !== 'object' || depth > 4 || seen.has(v) || ArrayBuffer.isView(v)) return null;
    seen.add(v);
    if (Array.isArray(v) && v.length > 60) return null;
    for (const [k, x] of Object.entries(v)) { const r = nan(x, `${at}.${k}`, depth + 1); if (r) return r; }
    return null;
  };
  for (const k of ['player', 'gear', 'env', 'weather', 'stats', 'legs', 'heat', 'lost', 'off', 'wind', 'snow', 'party', 'app', 'trip', 'sun', 'moon'] as const) { const r = nan(s[k], k, 0); if (r) return r; }
  for (const k of ['t', 'hours', 'clock', 'day', 'light', 'soak', 'toilet'] as const) if (!Number.isFinite(s[k])) return `${k} が ${s[k]}`;
  const p = s.player, g = s.gear, t = s.terrain, E = 1e-6;
  const range = (n: string, v: number, lo: number, hi: number) => (v < lo - E || v > hi + E ? `${n} = ${v}（${lo}〜${hi} のはず）` : null);
  const r = range('体力', p.hp, 0, 100) ?? range('疲労', p.fatigue, 0, 100) ?? range('息', p.breath, 0, 100) ?? range('電池', p.phone, 0, 100) ?? range('所持金', p.money, 0, 1e9) ?? range('予備電池', g.batteryLeft, 0, 1000)
    ?? range('水', g.n.water, 0, Math.max(g.bottleL, 0) + 0.01) ?? range('ガス', g.gasLeft, 0, 1e5) ?? range('応急処置', g.firstAidLeft, 0, 99) ?? range('スプレー', g.sprayLeft, 0, 99) ?? range('濡れ', p.wet, 0, 1) ?? range('時計', s.clock, 0, 24)
    ?? range('x', p.x, 0, t.width) ?? range('z', p.z, 0, t.depth);
  if (r) return r;
  for (const i of ITEMS) if (g.n[i.id] < -E) return `持ち物「${i.name}」 = ${g.n[i.id]}`;
  return null;
}

interface Found { region: string; seed: number; step: number; what: string; last: string; ctx: string }

function run(base: Terrain, region: RegionId, seed: number): Found | null {
  const r = rngOf(seed), one = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const season = one(SEASONS), c = one(coursesOf(region));
  // 装備も でたらめ：何も持たない人から、全部持つ人まで
  const full = r(), packing: Packing = {};
  for (const i of ITEMS) packing[i.id] = r() < full ? (i.max ?? 1) : 0;
  const make = () => newGame({ terrain: cloneTerrain(base), season, seed, stops: c.stops, course: c.id, targets: c.summits, startHour: Math.floor(r2 * 24), packing, pack: 60, partySize: 1 + (seed % 3), money: seed % 4 ? 30000 : 0, hazard: (seed % 3) as 0 | 1 | 2 });
  const r2 = r();
  const last: string[] = [];
  let k = -1, s: GameState | null = null;
  const fail = (what: string): Found => ({ region, seed, step: k, what, last: last.slice(-6).join(' → '), ctx: s ? `${c.id}・${season}・${s.day + 1}日目 ${s.clock.toFixed(1)}時・${s.player.mode}${s.atHut ? `・${s.atHut}` : ''}` : `${c.id}・${season}` });
  try {
    s = make();
    const first = s.route;
    // 半分は、途中の小屋や山頂から始める（登山口のまわりだけにしない）
    const huts = s.terrain.places.filter((q) => q.kind === 'hut');
    if (r() < 0.6) warp(s, one(r() < 0.7 && huts.length ? huts : s.terrain.places).name);
    // 半分は「倒れない人」：すぐ倒れて終わらず、先の場所と先の日まで行かせる
    const tough = r() < 0.5;
    let mx = 0, mz = 0;
    for (k = 0; k < STEPS && !ENDED.includes(s.player.mode); k++) {
      if (r() < 0.05) { const a = r() * Math.PI * 2, on = r() < 0.6; mx = on ? Math.cos(a) : 0; mz = on ? Math.sin(a) : 0; }
      const acts: Action[] = [];
      if (r() < 0.25) { const a = one(s.atHut && r() < 0.6 ? HUT : tough || r() < 0.9 ? CALM : ACTS); acts.push(a); if (r() < 0.2) acts.push(a); }
      // 3 割の時間は自動で歩かせて、先の場所まで行かせる
      if (!s.auto && r() < 0.05 && s.player.mode === 'walk') acts.push('auto');
      if (acts.length) { last.push(`${k}:${acts.join('+')}`); if (trace) console.log(k, acts.join('+'), s.player.mode, s.clock.toFixed(2)); }
      if (tough) { const p = s.player; p.hp = 100; p.bleeding = 0; p.fatigue = Math.min(p.fatigue, 60); p.thirst = Math.min(p.thirst, 1); p.core = Math.max(p.core, 36); p.energy = Math.max(p.energy, 60); p.ams = Math.min(p.ams, 20); }
      const before: number = s.t, seen: unknown = s.log[s.log.length - 1];
      step(s, { mx: s.auto ? 0 : mx, mz: s.auto ? 0 : mz, hurry: r() < 0.1, actions: acts }, one([1 / 60, 1 / 30, 0.1]));
      s.events.length = 0;
      if (s.atHut) cover.huts.add(s.atHut);
      if (s.inside) cover.inside++;
      const b = broken(s); if (b) return fail(b);
      // 画面に出る文に、プログラムの値がそのまま出ていないか
      for (const l of s.log.slice(s.log.indexOf(seen as never) + 1)) if (BAD_TEXT.test(l.text)) { const f = fail(`文がおかしい「${l.text}」`); if (!texts.has(l.text.replaceAll(/[0-9]+/g, '#'))) { texts.add(l.text.replaceAll(/[0-9]+/g, '#')); found.push(f); show(f); } }
      if (s.t < before) return fail('時間が戻った');
      // ときどき画面を閉じて、続きから開く
      if (k % 400 === 399 && canPack(s)) {
        const d = JSON.stringify(pack(s, first)), q = make();
        unpack(q, JSON.parse(d));
        // 道を変えていなければ、もう一度書いても同じ中身になる（書き落としがない）
        if (s.route === first && JSON.stringify(pack(q, q.route)) !== d) return fail('続きから開くと、書き残した中身と違う');
        for (const key of ['player', 'gear', 'stats', 'legs', 'heat', 'app', 'trip', 'snow', 'party', 'day', 'hours', 'soak', 'visited'] as const) {
          const w = (g: GameState) => JSON.stringify(g[key], (_, x) => (x instanceof Set ? [...x] : x));
          if (w(q) !== w(s)) return fail(`続きから開くと ${key} が違う`);
        }
        cover.resumed++;
        const b2 = broken(q); if (b2) return fail(`続きから開いたら ${b2}`);
      }
    }
    cover.end[s.player.mode] = (cover.end[s.player.mode] ?? 0) + 1;
    if (process.argv.includes('--ends')) console.log(`  種${seed} ${tough ? '倒れない人' : 'ふつう'} ${k}手 ${s.player.mode}：${s.log.slice(-2).map((l) => l.text).join(' ／ ')}`);
    cover.nights += s.stats.nights.length; cover.slides += s.stats.slides; cover.hours += s.hours; for (const l of s.log) cover.logs.add(l.text.replaceAll(/[0-9０-９.,]+/g, '#'));
    return null;
  } catch (e) {
    return fail(`例外 ${(e as Error).stack?.split('\n').slice(0, 4).join(' | ').replaceAll(/file:\/\/\S*\/alps\//g, '') ?? e}`);
  }
}

/** NaN・undefined・[object …]・「-0」が文に混ざっている */
const BAD_TEXT = /NaN|undefined|\[object|Infinity|(?<![0-9A-Za-z])[-−]0(?![0-9.])|(?<![0-9A-Za-z])[-−]0\.0+(?![0-9])/;
const texts = new Set<string>();
const show = (f: Found) => console.log(`× ${f.region} 種${f.seed} ${f.step}手目 ${f.what}\n    ${f.ctx}\n    直前：${f.last}`);
/** どこまで届いたか（少なすぎれば、見つからなくても安心できない） */
const cover = { end: {} as Record<string, number>, huts: new Set<string>(), inside: 0, nights: 0, slides: 0, resumed: 0, hours: 0, logs: new Set<string>() };
const found: Found[] = [], t0 = Date.now();
let runs = 0;
for (const region of REGIONS) {
  const D = new URL(`../../public/data/${region}/`, import.meta.url);
  const base = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
  for (let i = 0; i < N; i++) { const f = run(base, region, FROM + i); runs++; if (f) { found.push(f); show(f); } }
}
console.log(`# ${runs} 回・${STEPS} 手ずつ、${Math.round((Date.now() - t0) / 1000)} 秒。見つかったのは ${found.length} 件`);
console.log(`  届いた所：小屋 ${cover.huts.size} 軒（中に ${cover.inside} 手）、泊まり ${cover.nights} 回、滑落 ${cover.slides} 回、続きから ${cover.resumed} 回、ゲーム内 ${Math.round(cover.hours)} 時間、出たメッセージ ${cover.logs.size} 種類、終わり方 ${JSON.stringify(cover.end)}`);
process.exit(found.length ? 1 : 0);
