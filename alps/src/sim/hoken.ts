// 宝剣岳の岩場（指示書の 6 通目）：鎖・鉄の足場・岩のトンネル・山頂の岩と祠・遭難の碑、鎖の順番待ち、引き返しの案内。
// 確か：物があることと並ぶ順（山行記録の写真）。鎖の始まりと終わりは、写真に付いた撮影場所（記録 9 件）と 1 m 標高の急な所を合わせて決めた（±10 m）。
// 山頂の岩と祠のまわりのロープと立入禁止の札は、2026 年 10 月 1 日の記録の写真から（岩が不安定とある）。
// 推定：小さい峰の鎖と左を巻く鎖の位置（±20 m）、岩と祠の寸法、ペンキの印の間隔、待ち時間。写真は使わず、碑と札の字は写さない
import { at, lane, type LL, type P } from './fujiroad.ts';
import { heightBase, nearestTrail, placeByName, trailDistAt, type Terrain } from './terrain.ts';
import { say } from './log.ts';
import type { GameState } from './state.ts';
import type { Gear } from './ridgegear.ts';
import type { RouteBit, RouteBitKind } from './routebits.ts';

/** 鎖。pin：支柱がなく、岩に打った環に留める　twin：黒い太い鎖が 2 本　hang：両わきの岩に渡し、間は宙にたるむ */
export const HOKEN_GEAR: Gear[] = [
  // ---- 南：三ノ沢分岐 → 山頂
  { name: '宝剣岳の小さい峰の鎖', kind: 'chain', a: [35.779630, 137.808762], b: [35.779710, 137.808768], pin: true },
  { name: '宝剣岳の両わきの岩に渡した鎖', kind: 'chain', a: [35.779815, 137.808793], b: [35.779868, 137.808759], pin: true, hang: true },
  { name: '宝剣岳のやせた稜の下りの鎖', kind: 'chain', a: [35.779999, 137.808689], b: [35.780060, 137.808757], pin: true },
  { name: '宝剣岳の垂直に近い下りの鎖', kind: 'chain', a: [35.780174, 137.808780], b: [35.780285, 137.808746], pin: true },
  { name: '宝剣岳の左を巻く鎖', kind: 'chain', a: [35.780515, 137.808817], b: [35.780580, 137.808862], pin: true },
  { name: '宝剣岳の山頂の下の鎖（南）', kind: 'chain', a: [35.781180, 137.809039], b: [35.781280, 137.809118], pin: true },
  // ---- 北：宝剣山荘 → 山頂
  { name: '宝剣岳のよじ登る鎖（北）', kind: 'chain', a: [35.781800, 137.808938], b: [35.781690, 137.808999], pin: true },
  { name: '宝剣岳の山体を巻く鎖（北）', kind: 'chain', a: [35.781600, 137.809078], b: [35.781510, 137.809082], pin: true },
  { name: '宝剣岳の切れ落ちた横切りの鎖（北）', kind: 'chain', a: [35.781495, 137.809084], b: [35.781455, 137.809058], pin: true, twin: true },
];

const SOUTH: LL = [35.779163, 137.808611], TOP: LL = [35.781380, 137.809150], NORTH: LL = [35.782971, 137.808884];
type XZ = { x: number; z: number };
const xzOf = (t: Terrain, q: LL): XZ => ({ x: (q[1] - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - q[0]) * t.meta.mLat });

/** 南の分かれ → 山頂 → 宝剣山荘の南の分かれの、道の線 */
export function hokenLine(t: Terrain): P[] {
  const r: P[] = [];
  for (const [a, b] of [[SOUTH, TOP], [TOP, NORTH]] as const) for (const p of lane(t, a, b, true)) {
    const l = r[r.length - 1], d = l ? Math.hypot(p.x - l.x, p.z - l.z) : 0;
    if (l && d < 0.05) continue;
    r.push({ ...p, s: l ? l.s + d : 0 });
  }
  return r;
}
const nearS = (t: Terrain, L: P[], q: LL) => { const c = xzOf(t, q); return L.reduce((b, p) => (Math.hypot(p.x - c.x, p.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? p : b), L[0]).s; };

export function hokenBits(t: Terrain): RouteBit[] {
  const out: RouteBit[] = [], L = hokenLine(t);
  if (L.length < 40) return out;
  const E = L[L.length - 1].s, s = (q: LL) => nearS(t, L, q), dir = (k: number) => { const a = at(L, Math.max(0, k - 1.5)), b = at(L, Math.min(E, k + 1.5)), l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: (b.x - a.x) / l, z: (b.z - a.z) / l }; };
  /** 道の k の所から、北へ向かって右へ o・先へ on */
  const off = (k: number, o: number, on = 0): XZ => { const p = at(L, k), d = dir(k); return { x: p.x - d.z * o + d.x * on, z: p.z + d.x * o + d.z * on }; };
  const put = (kind: RouteBitKind, p: XZ, yaw: number, o: Partial<RouteBit> = {}) => out.push({ kind, x: p.x, z: p.z, yaw, len: 1, ...o });
  /** 北へ（f = 1）、南へ（-1）進む向き。side は北へ向かって右が 1：そちらに立つ札を、道のほうへ少し向ける */
  const yaw = (k: number, f: number, side = 0) => { const d = dir(k); return Math.atan2(d.x * f + d.z * side * 0.4, d.z * f - d.x * side * 0.4); };
  // ---------------------------------------------------------------- 三ノ沢分岐：遭難の碑、道標、注意の札
  { const k = s([35.779251, 137.808623]); put('himon', off(k, 2.7), yaw(k, 0, 1), { len: 1.5, h: 1.35 }); }
  { const c = off(3, 2.3); put('board', c, yaw(3, -1, 1), { text: '← 三ノ沢岳', look: 'red', len: 0.8, h: 0.2, up: 1.5 }); put('board', c, yaw(3, -1, 1), { text: '宝剣岳 →', look: 'red', len: 0.72, h: 0.2, up: 1.24 }); }
  { const k = s([35.779357, 137.808752]); put('board', off(k, -1.9), yaw(k, -1, -1), { text: '滑落に注意\nこの先 鎖場が続く\nヘルメットをかぶろう', look: 'warn', len: 0.8, h: 0.6, up: 1.1 }); }
  // ---------------------------------------------------------------- 南の岩場：狭いすき間、コの字の鉄の足場、岩のトンネル
  { const k = s([35.780135, 137.808791]); put('wareme', off(k + 2, 0), yaw(k + 2, 1), { len: 2.6, h: 1.7 }); }
  { const k = s([35.780235, 137.808755]); put('pegs', off(k, 0), yaw(k, 1), { len: 3.4, h: 5 }); }
  { const k = s([35.781163, 137.808984]); put('iwatunnel', off(k, 0), yaw(k, 1), { len: 3.4, h: 2.15 }); }
  // ---------------------------------------------------------------- 山頂：石の間の小さな祠、赤い字の札、張ったロープと立入禁止の札
  { const c = xzOf(t, [35.781380, 137.809160]);
    put('hokora', { x: c.x + 1.1, z: c.z - 3.25 }, 0.1, { len: 0.62, h: 0.95 });
    put('board', { x: c.x + 0.15, z: c.z - 3.5 }, -0.15, { text: '2931', look: 'akaji', len: 0.34, h: 0.16, up: 0.28 });
    put('nawa', { x: c.x + 1.2, z: c.z - 2.05 }, 0.05, { len: 3.2, h: 0.75 });
    put('board', { x: c.x + 0.6, z: c.z - 1.98 }, 0.05, { hang: true, text: '立入禁止\n岩が不安定', look: 'akaji', len: 0.44, h: 0.32, up: 0.5 });
    put('board', { x: c.x + 1.7, z: c.z - 1.98 }, 0.08, { hang: true, text: '立入禁止', look: 'akaji', len: 0.4, h: 0.22, up: 0.52 }); }
  // ---------------------------------------------------------------- 北の岩場の入口：黄色と緑のロープ、赤と白の注意札、登り口の札
  { const k = s([35.782506, 137.809168]); for (const o of [-1.9, 1.9]) put('nawa', off(k, o * 1.9), yaw(k, -1) + Math.PI, { len: 3.2, h: 0.8, look: 'log' });
    put('board', off(k, 2.1, 0.05), yaw(k, 1), { hang: true, text: '宝剣岳 鎖場\n慎重に', look: 'akaji', len: 0.52, h: 0.34, up: 0.6 }); }
  { const k = s([35.781911, 137.808930]); put('board', off(k, -1.7), yaw(k, 1, -1), { text: '滑落に注意\n鎖は 1 本に 1 人ずつ\nこわければ引き返す', look: 'white', len: 0.7, h: 0.5, up: 0.75 }); }
  // ---------------------------------------------------------------- 白いペンキの丸と矢印：岩場の道のわきに、左右かわるがわる
  for (let k = 44, i = 0; k < s([35.782180, 137.809050]); k += 11, i++) {
    const side = i % 2 ? 1 : -1, c = off(k, side * 1.2), d = dir(k), f = i % 3 === 2 ? 1 : -1;
    if (trailDistAt(t, c.x, c.z) < 0.85 || Math.abs(heightBase(t, c.x, c.z) - heightBase(t, at(L, k).x, at(L, k).z)) > 1.5 || out.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < (q.kind === 'iwatunnel' ? 3 : 1.7))) continue;
    put('paint', c, Math.atan2(d.x * f - d.z * side * 0.5, d.z * f + d.x * side * 0.5), { len: 0.5, text: i % 3 === 1 ? '↑' : '○' });
  }
  return out;
}
/** 体が当たる物：半分の幅と奥行き */
export function hokenSolid(q: RouteBit): [hw: number, hd: number] | null | undefined {
  switch (q.kind) {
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
  const gate = [NORTH, SOUTH].some((q) => { const c = xzOf(t, q); return Math.hypot(c.x - p.x, c.z - p.z) < 40; }), on = !!s.zone?.name.startsWith('宝剣岳');
  if (!gate && !on) return;
  // 宝剣岳へ向かわない人には、入口では言わない
  if (!on && s.route && !s.route.stops.some((q) => q.name === '宝剣岳')) return;
  const w = s.weather.now, why = hokenBad({ rain: w.rain, snow: s.env.snow, fog: w.fog, wind: s.env.windOut, rockWet: s.cover.wet });
  const m = s as GameState & { hokenMsg?: { why: string; at: number; on: boolean } };
  if (!why || (m.hokenMsg && m.hokenMsg.why === why && m.hokenMsg.on === on && s.t - m.hokenMsg.at < 1800)) return;
  m.hokenMsg = { why, at: s.t, on };
  say(s, on ? `${why}。宝剣岳の岩場では、無理に進まない。足場のよい所で待つか、来た道を引き返そう` : `${why}。宝剣岳の鎖場には入らず、引き返そう。岩が乾いて風がおさまってから`, 'danger', 3);
}
