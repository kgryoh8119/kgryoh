// 宝剣岳の岩場の動き：鎖の順番待ち、引き返しの案内と、道ばたの物の当たり。鎖・足場・トンネル・碑などの物と、その根拠は regions/kisokoma/items.ts。
// 推定：待ち時間
import KISOKOMA from '../../regions/kisokoma/region.ts';
import type { P } from './fujiroad.ts';
import type { LL } from './kit/format.ts';
import { llXZ, nearS, viaLine } from './kit/place.ts';
import { nearestTrail, placeByName, type Terrain } from './terrain.ts';
import { say } from './log.ts';
import type { GameState } from './state.ts';
import type { RouteBit } from './routebits.ts';

const HOKEN = KISOKOMA.lines.hoken, SOUTH = HOKEN.via[0], NORTH = HOKEN.via[HOKEN.via.length - 1];

/** 南の分かれ → 山頂 → 宝剣山荘の南の分かれの、道の線（regions/kisokoma/region.ts の hoken） */
export const hokenLine = (t: Terrain): P[] => viaLine(t, HOKEN.via);

/** 中央アルプスの道ばたの物の当たり：半分の幅と奥行き。鳥居はくぐれる */
export function hokenSolid(q: RouteBit): [hw: number, hd: number] | null | undefined {
  switch (q.kind) {
    case 'senjo': return [q.len / 2 + 0.2, 0.3];
    case 'hyochu': return [0.18, 0.18];
    case 'sekihi': return [q.len / 2, 0.16];
    case 'hokoraato': return [q.len / 2 + 0.1, 0.6];
    case 'ottosei': return [q.len / 2, q.len * 0.3];
    case 'himon': return [q.len / 2, 0.55];
    case 'hokora': return [q.len / 2 + 0.1, 0.35];
    case 'wareme': case 'iwatunnel': case 'nawa': return null; // すき間とトンネルは通り抜ける。ロープは岩の側にある
    default: return undefined;
  }
}

// ---------------------------------------------------------------- 鎖の順番待ち（crowd.ts）
/** 南から北への線と、北から南への線。spots は待つ所（鎖の手前） */
export function hokenQueue(t: Terrain): { pts: { x: number; z: number; y: number }[]; spots: { s: number; share: number; max: number; gap: number }[] }[] | null {
  const L = hokenLine(t);
  if (L.length < 40) return null;
  const E = L[L.length - 1].s, s = (q: LL) => nearS(t, L, q), A = L.map((p) => ({ x: p.x, z: p.z, y: nearestTrail(t, p.x, p.z).pt.y }));
  return [
    { pts: A, spots: [{ s: s([35.780174, 137.808780]) - 1, share: 0.8, max: 3, gap: 1.5 }, { s: s([35.781455, 137.809058]) - 1, share: 0.6, max: 2, gap: 1.3 }] },
    { pts: [...A].reverse(), spots: [{ s: E - s([35.781800, 137.808938]) - 1, share: 1, max: 6, gap: 1.5 }] },
  ];
}

// ---------------------------------------------------------------- 引き返しの案内
/** 岩場が危ないとき：理由（なければ null） */
export function hokenBad(o: { rain: number; snow: number; fog: number; wind: number; rockWet: number }): string | null {
  if (o.wind >= 13) return '風が強く、体が振られる';
  if (o.rain > 0.05 || o.rockWet > 0.45) return '岩がぬれて滑りやすい';
  if (o.snow > 0.05) return '雪で足もとが見えない';
  if (o.fog > 0.009) return 'ガスで先が見えない';
  return null;
}

/** 岩場の入口と途中で、ぬれた岩・強い風・ガスのときに引き返しをすすめる。同じわけでは 30 分に 1 回 */
export function stepHoken(s: GameState) {
  const t = s.terrain, p = s.player;
  if (t.region.id !== 'kisokoma' || s.sandbox || s.inside || p.mode !== 'walk') return;
  const top = placeByName(t, '宝剣岳');
  if (!top || Math.hypot(p.x - top.x, p.z - top.z) > 330) return;
  const gate = [NORTH, SOUTH].some((q) => { const c = llXZ(t, q); return Math.hypot(c.x - p.x, c.z - p.z) < 40; }), on = !!s.zone?.name.startsWith('宝剣岳');
  if (!gate && !on) return;
  // 宝剣岳へ向かわない人には、入口では言わない
  if (!on && s.route && !s.route.stops.some((q) => q.name === '宝剣岳')) return;
  const w = s.weather.now, why = hokenBad({ rain: w.rain, snow: s.env.snow, fog: w.fog, wind: s.env.windOut, rockWet: s.cover.wet });
  const m = s as GameState & { hokenMsg?: { why: string; at: number; on: boolean } };
  if (!why || (m.hokenMsg && m.hokenMsg.why === why && m.hokenMsg.on === on && s.t - m.hokenMsg.at < 1800)) return;
  m.hokenMsg = { why, at: s.t, on };
  say(s, on ? `${why}。宝剣岳の岩場では、無理に進まない。足場のよい所で待つか、来た道を引き返そう` : `${why}。宝剣岳の鎖場には入らず、引き返そう。岩が乾いて風がおさまってから`, 'danger', 3);
}
