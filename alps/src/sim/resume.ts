// 歩いている途中の状態を書き残し、あとで同じ所から続ける（指示書 19-6：描画が落ちたとき、画面を閉じられたとき）。
// 地形・季節・まわりの人や動物は書かない。続けるときは、同じ計画で新しく作った状態の上に、書き残した分を重ねる
import type { Route } from './route.ts';
import { ENDED, type GameState } from './state.ts';
import { digCrater, type Terrain } from './terrain.ts';

/** 書き方が変わったら増やす（古い書き方の記録は使わない） */
export const RESUME_V = 1;

export interface Packed { v: number; body: unknown; routes: unknown[]; craters: Terrain['craters'] }

/** 続けるときに作り直す物（作ったばかりの状態のまま使う） */
const SKIP = new Set(['terrain', 'season', 'events', 'npcs', 'animals', 'rocks', 'helis', 'inside', 'held', 'hold', 'stroll', 'rate']);

/** いま書き残してよいか：滑落・地震・救助・演出のさなかは書かず、その前の記録を残す */
export function canPack(s: GameState): boolean {
  const p = s.player;
  return !ENDED.includes(p.mode) && (p.mode === 'walk' || p.mode === 'rest') && !p.slide && !s.sandbox && !s.watch && !s.quake && !s.rescue && !s.koyari && !s.queue && !s.ghost
    && !s.rocks.some((r) => !r.resting);
}

const isRoute = (v: object): v is Route => Array.isArray((v as Route).pts) && Array.isArray((v as Route).stops) && 'stopIdx' in v;

/** 状態を、文字にできる形にする。first は、出発したときの道（同じ道は中身を書かない） */
export function pack(s: GameState, first: Route | null): Packed {
  const places = new Set<unknown>(s.terrain.places), routes: Route[] = [], out: unknown[] = [];
  const enc = (v: unknown): unknown => {
    if (v === undefined) return { $u: 1 };
    if (typeof v === 'number') return Number.isFinite(v) ? v : { $n: String(v) };
    if (v === null || typeof v !== 'object') return v;
    if (places.has(v)) return { $p: (v as { id: string }).id };
    if (v instanceof Set) return { $s: [...v].map(enc) };
    if (v instanceof Map) return { $m: [...v].map(([k, x]) => [enc(k), enc(x)]) };
    if (ArrayBuffer.isView(v)) throw new Error('resume: typed array');
    if (isRoute(v)) {
      if (v === first) return { $r: -1 };
      let i = routes.indexOf(v);
      if (i < 0) { i = routes.push(v) - 1; out[i] = obj(v); }
      return { $r: i };
    }
    return Array.isArray(v) ? v.map(enc) : obj(v);
  };
  const obj = (v: object, skip?: Set<string>) => {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) if (typeof x !== 'function' && !skip?.has(k)) o[k] = enc(x);
    return o;
  };
  return { v: RESUME_V, body: obj(s, SKIP), routes: out, craters: s.terrain.craters.map((c) => ({ ...c })) };
}

/** 同じ計画で作ったばかりの状態 s に、書き残した分を重ねる。合わないときは投げる */
export function unpack(s: GameState, d: Packed): void {
  if (d.v !== RESUME_V) throw new Error('resume: version');
  const first = s.route, byId = new Map(s.terrain.places.map((p) => [p.id, p])), routes = d.routes.map(() => ({}) as Record<string, unknown>);
  const dec = (v: unknown): unknown => {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(dec);
    const o = v as Record<string, unknown>;
    if ('$u' in o) return undefined;
    if ('$n' in o) return Number(o.$n);
    if ('$p' in o) { const p = byId.get(o.$p as string); if (!p) throw new Error('resume: place'); return p; }
    if ('$s' in o) return new Set((o.$s as unknown[]).map(dec));
    if ('$m' in o) return new Map((o.$m as [unknown, unknown][]).map(([k, x]) => [dec(k), dec(x)]));
    if ('$r' in o) { const i = o.$r as number; if (i < 0 && !first) throw new Error('resume: route'); return i < 0 ? first : routes[i]; }
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, dec(x)]));
  };
  d.routes.forEach((r, i) => Object.assign(routes[i], dec(r)));
  const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
  /** 関数（乱数など）は新しい状態の物を残し、ほかは書き残した分と同じにする */
  const lay = (to: Record<string, unknown>, from: Record<string, unknown>, skip?: Set<string>) => {
    for (const k of Object.keys(to)) if (!(k in from) && typeof to[k] !== 'function' && !skip?.has(k)) delete to[k];
    for (const [k, v] of Object.entries(from)) {
      if (plain(v) && plain(to[k]) && !isRoute(v) && Object.values(to[k]).some((x) => typeof x === 'function')) lay(to[k], v);
      else to[k] = v;
    }
  };
  const body = dec(d.body) as Record<string, unknown>;
  if (!plain(body.player) || !plain(body.weather)) throw new Error('resume: broken');
  lay(s as unknown as Record<string, unknown>, body, SKIP);
  s.events.length = 0;
  for (const c of d.craters) digCrater(s.terrain, c.x, c.z, c.r, c.depth);
}
