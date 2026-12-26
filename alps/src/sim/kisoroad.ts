// 中央アルプスの道ばたの物：千畳敷の広場の看板と案内板、神社の鳥居・標柱・石畳、カールの道の札、剣ヶ池の札、八丁坂の登り口の注意板・蛇籠・石垣、稜線の道標と大岩、中岳と木曽駒ヶ岳の頂の標識。
// あることと並ぶ順、形と色は山行記録の写真と、その撮影場所（±10〜20 m）から（写真は使わない。板の字の形は写さず、注意板の文は自作）。
// 推定：1 つずつの細かい位置と道のどちら側か、蛇籠と石垣の始まりと終わり、板の大きさ、立入禁止の札の間隔
import { at, lane, type LL, type P } from './fujiroad.ts';
import { bldsNear } from './buildings.ts';
import { insideHut, trailDistAt, type Terrain } from './terrain.ts';
import { hash2 } from './trees.ts';
import { hokenBits, hokenSolid } from './hoken.ts';
import type { RouteBit, RouteBitKind } from './routebits.ts';

type XZ = { x: number; z: number };
type Opt = Partial<RouteBit>;
/** カールの道と八丁坂の、通る点（駅の前 → 神社の分かれ → 西の道 → 分岐 → 乗越浄土） */
const WEST: LL[] = [[35.777631, 137.813234], [35.779208, 137.812884], [35.780587, 137.812485], [35.782802, 137.81067], [35.783168, 137.810244]];
const EAST: LL[] = [[35.777719, 137.813492], [35.778645, 137.815093], [35.779564, 137.813498], [35.780587, 137.812485]];
/** 稜線の、通る点：乗越浄土 → 宝剣山荘の南 → 巻き道の分かれ → 中岳 → 頂上山荘の分かれ → 山頂 */
const RIDGE: LL[] = [[35.783168, 137.810244], [35.782971, 137.808884], [35.784445, 137.807869], [35.786168, 137.807643], [35.787499, 137.806369], [35.789547, 137.804571]];
const MAKI: LL[] = [[35.787499, 137.806369], [35.7862, 137.806251], [35.785098, 137.807128], [35.784445, 137.807869]];
const INA: LL[] = [[35.783168, 137.810244], [35.784051, 137.819703]];
const NOTICE = 'この先 八丁坂\n登山の装備が要る\n軽装の人はここまで', NOTICE2 = '急な岩の道と落石に注意\nくつ・雨具・防寒着を確かめよう';

export function kisoBits(t: Terrain): RouteBit[] {
  const out: RouteBit[] = [], xz = (q: LL): XZ => ({ x: (q[1] - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - q[0]) * t.meta.mLat });
  const clear = (x: number, z: number, m: number) => !t.huts.some((h) => Math.hypot(h.x - x, h.z - z) < 60 && insideHut(h, x, z, m)) && !bldsNear(t, x, z, m + 2).some((h) => insideHut(h, x, z, m));
  const chain = (q: LL[]): P[] => {
    const r: P[] = [];
    for (let i = 1; i < q.length; i++) for (const p of lane(t, q[i - 1], q[i], true)) { const l = r[r.length - 1], d = l ? Math.hypot(p.x - l.x, p.z - l.z) : 0; if (l && d < 0.05) continue; r.push({ ...p, s: l ? l.s + d : 0 }); }
    return r;
  };
  const near = (L: P[], q: LL) => { const c = xz(q); return L.reduce((b, p) => (Math.hypot(p.x - c.x, p.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? p : b), L[0]).s; };
  /** 線の点から、進む向きの右へ o・先へ on */
  const off = (p: P, o: number, on = 0): XZ => ({ x: p.x - p.dz * o + p.dx * on, z: p.z + p.dx * o + p.dz * on });
  const put = (kind: RouteBitKind, p: XZ, yaw: number, o: Opt = {}) => out.push({ kind, x: p.x, z: p.z, yaw, len: 1, ...o });
  /** 方位（度）を向いた正面 */
  const face = (az: number) => Math.atan2(Math.sin((az * Math.PI) / 180), -Math.cos((az * Math.PI) / 180));
  /** 道のわきに、道を向けて。side 1 は進む向きの右 */
  const beside = (kind: RouteBitKind, L: P[], s: number, side: number, o: number, q: Opt = {}, gap = 1.3) => {
    const p = at(L, s), c = off(p, side * o); if (trailDistAt(t, c.x, c.z) < gap || inner(L, s, side) || !clear(c.x, c.z, 0.4)) return;
    put(kind, c, Math.atan2(p.dz * side, -p.dx * side), q);
  };
  /** 登ってくる人に向けて */
  const facing = (kind: RouteBitKind, L: P[], s: number, side: number, o: number, q: Opt = {}) => { const p = at(L, s), c = off(p, side * o); put(kind, c, Math.atan2(-p.dx + p.dz * side * 0.4, -p.dz - p.dx * side * 0.4), q); };
  /** 曲がり角の内がわか（角を小さく回る人の通り道なので、物を置かない） */
  const inner = (L: P[], s: number, side: number) => [3, 5, 8].some((r) => { const p = at(L, s), a = at(L, Math.max(0, s - r)), b = at(L, Math.min(L[L.length - 1].s, s + r)); return ((a.x + b.x) / 2 - p.x) * -p.dz * side + ((a.z + b.z) / 2 - p.z) * p.dx * side > 0.45; });
  /** 道に沿って並べる */
  const run = (kind: RouteBitKind, L: P[], s0: number, s1: number, side: number, o: number, len: number, q: Opt = {}, gap = 1.1) => {
    for (let s = Math.max(0, s0); s + len <= Math.min(s1, L[L.length - 1].s); s += len) {
      const a = off(at(L, s), side * o), b = off(at(L, s + len), side * o), m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l < len * 0.5 || Math.min(trailDistAt(t, a.x, a.z), trailDistAt(t, b.x, b.z), trailDistAt(t, m.x, m.z)) < gap || inner(L, s + len / 2, side)) continue;
      out.push({ kind, ...m, yaw: Math.atan2((b.z - a.z) * side, -(b.x - a.x) * side), len: l, ...q });
    }
  };

  const W = chain(WEST), E = chain(EAST);
  if (W.length < 2 || E.length < 2) return out;
  // ---------------------------------------------------------------- 千畳敷の広場
  // 「千畳敷カール」：左が高い灰色の柱 2 本と、太い横板。カールを背に、広場を向く
  { const p = at(E, 0.5), c = off(p, -3.4, 1); put('senjo', c, face(150), { len: 3.2, text: '千畳敷カール' }); }
  beside('guide', E, 13, 1, 2.6, { len: 2.2, text: '千畳敷カール 案内図', band: '剣ヶ池|八丁坂' });
  put('board', { x: 3021, z: 3821.4 }, face(300), { hang: true, text: '千畳敷駅', look: 'white', len: 2.6, h: 0.55, up: 3.5 });
  // ---------------------------------------------------------------- 信州駒ヶ岳神社：丸太の鳥居、石畳、白木の標柱
  put('marutorii', { x: 2995.6, z: 3813.6 }, face(90), { len: 2.2, h: 2.5 });
  put('pave', { x: 2995.2, z: 3813.6 }, face(0), { len: 3.6 });
  put('hyochu', { x: 2996.2, z: 3816.6 }, face(75), { text: '信州駒ヶ岳神社', h: 2.3 });
  // ---------------------------------------------------------------- カールの道：分かれ道の道標と、立入禁止の小さな札
  facing('board', W, 2.5, 1, 1.7, { text: '← 剣ヶ池・ホテル\n八丁坂・駒ヶ岳 →', look: 'brown', len: 1.05, h: 0.42, up: 1.35 });
  for (let s = 34; s < 345; s += 52) beside('board', W, s, s % 104 === 34 ? 1 : -1, 1.75, { text: '植生保護\n立入禁止', look: 'white', len: 0.34, h: 0.24, up: 0.62 });
  for (let s = 40; s < 520; s += 58) beside('board', E, s, s % 116 === 40 ? -1 : 1, 1.75, { text: '植生保護\n立入禁止', look: 'white', len: 0.34, h: 0.24, up: 0.62 });
  // 剣ヶ池：焦げ茶の板に金色の字。東の石畳に長いす
  const k = near(E, [35.778645, 137.815093]);
  beside('board', E, k - 2, -1, 2.2, { text: '剣ヶ池', look: 'dark', len: 1.3, h: 0.36, up: 1.2 });
  for (const o of [-9, 8]) beside('low', E, k + o, 1, 3.4, { len: 2 });
  // ---------------------------------------------------------------- 八丁坂の登り口：えんじ色と白の注意板、道標
  const f = near(W, [35.780682, 137.812556]);
  facing('board', W, f + 2.5, 1, 2.1, { text: NOTICE, look: 'enji', len: 1.5, h: 0.95, up: 1.35 });
  facing('board', W, f + 3.4, -1, 2.1, { text: NOTICE2, look: 'white', len: 1.25, h: 0.7, up: 1.3 });
  // ---------------------------------------------------------------- 八丁坂の中ほど：石を詰めたさびた金網のかごと、石垣
  const g = f + 147, top = near(W, [35.783168, 137.810244]);
  for (const [a, b] of [[0, 26], [44, 78], [96, 130], [150, 196]]) run('gabion', W, g + a, Math.min(g + b, top - 70), -1, 1.8, 1.2, { h: 0.4, look: 'rust' }, 1.7);
  for (const [a, b] of [[28, 42], [80, 95], [132, 149]]) run('ishigaki', W, g + a, g + b, -1, 1.85, 1.6, { h: 0.7, look: 'white' }, 1.75);
  for (let s = g + 12; s < top - 40; s += 47) beside('board', W, s, 1, 1.7, { text: '落石注意\n立ち止まらない', look: 'yellow', len: 0.42, h: 0.3, up: 0.9 }, 1.1);
  // 岩壁の下に落ちてたまった大きな岩（オットセイの形に見える岩は、まん中あたりの道の右。位置は推定）
  for (const d of [0, 6, -6, 12, -12, 20, -20]) { const n = out.length; beside('ottosei', W, g + 118 + d, 1, 3.6, { len: 2.4 }, 2.6); if (out.length > n) break; }
  for (const [s, o, l] of [[-120, 3.4, 1.5], [-92, -4.2, 1.8], [-61, 4.8, 2.4], [-30, -3.6, 1.3], [18, 4.4, 2], [55, 5.6, 2.8], [90, 3.8, 1.6], [160, 4.4, 2.2]] as const) { const p = at(W, g + s), c = off(p, o); if (trailDistAt(t, c.x, c.z) > l * 0.5 + 1.1) put('boulder', c, s, { len: l, look: 'white' }); }
  ridgeBits();
  out.push(...hokenBits(t));
  return out;

  // ---------------------------------------------------------------- 稜線（指示書の 5 通目）
  function ridgeBits() {
    const r = chain(RIDGE), m = chain(MAKI), n = chain(INA);
    if (r.length < 2) return;
    /** 1 本の柱に、横板を重ねる */
    const post = (c: XZ, yaw: number, look: 'brown' | 'gray', rows: [string, number][], top: number, gap = 0.27) => rows.forEach(([text, len], i) => put('board', c, yaw, { text, look, len, h: 0.21, up: top - i * gap, hang: i > 0 }));
    const where = (L: P[], s: number, side: number, o: number, on = 0) => off(at(L, s), side * o, on);
    // 乗越浄土：焦げ茶の柱に 4 枚、わきに灰色の古い道標
    post(where(r, 0.5, 1, 3.6, 2), face(118), 'brown', [['乗越浄土', 0.95], ['伊那前岳・北御所 →', 0.85], ['← 宝剣岳・中岳・駒ヶ岳', 0.9], ['千畳敷駅 →', 0.95]], 1.75, 0.36);
    post(where(r, 0.5, 1, 6.4, 0.5), face(128), 'gray', [['木曽駒ヶ岳 →', 0.62], ['伊那前岳 →', 0.6], ['千畳敷駅へ', 0.95]], 1.95);
    // 宝剣山荘の南の分かれと、宝剣岳へ向かう所の注意
    const h = near(r, [35.782971, 137.808884]);
    post(where(r, h, -1, 2.6, 1.5), face(60), 'brown', [['← 中岳・駒ヶ岳', 0.95], ['宝剣岳 →', 0.8]], 1.6);
    // 中岳の巻き道の分かれ：灰色の板と、悪い天気の日は使わない注意
    const k = near(r, [35.784445, 137.807869]);
    post(where(r, k - 2, -1, 2.3), face(165), 'gray', [['中岳・駒ヶ岳へ →', 1], ['← 巻き道', 0.7]], 1.5);
    put('board', where(r, k - 1, -1, 3.8, 0.6), face(160), { text: '巻き道は岩場\n悪天候の日は通らない', look: 'warn', len: 0.78, h: 0.46, up: 1 });
    // 中岳の頂：焦げ茶の柱に横板、低い四角い石の柱、石を積んだ祠のあと
    const c = xz([35.786168, 137.807643]);
    put('board', { x: c.x + 2.6, z: c.z - 1.9 }, face(215), { text: '中岳山頂 2,925 m', look: 'brown', len: 1.05, h: 0.2, up: 1.55 });
    put('hokoraato', { x: c.x - 3.9, z: c.z + 0.2 }, face(100), { len: 1.5 });
    // 頂上山荘の分かれ：3 本の道のあいだの、道から 2.5 m より離れた所
    const q = near(r, [35.787499, 137.806369]), w0 = xz([35.787499, 137.806369]);
    post({ x: w0.x - 1.4, z: w0.z - 3.8 }, face(165), 'brown', [['← 木曽駒ヶ岳', 0.9], ['頂上山荘・濃ヶ池 →', 0.95]], 1.6);
    post({ x: w0.x + 0.4, z: w0.z + 5 }, face(345), 'gray', [['中岳', 0.6], ['巻き道 →', 0.7]], 1.45);
    // 木曽駒ヶ岳の頂：灰色の角材の柱、足もとの横長の板
    const p = xz([35.789551, 137.804563]);
    put('hyochu', { x: p.x + 3.4, z: p.z - 3.2 }, face(215), { text: '中央アルプス国定公園 駒ヶ岳', h: 2.3, look: 'gray' });
    put('board', { x: p.x + 1.9, z: p.z - 3.6 }, face(200), { text: '木曽駒ヶ岳　標高 2,956 m', look: 'gray', len: 1.5, h: 0.24, up: 0.42 });
    put('board', { x: p.x - 4.6, z: p.z + 3.4 }, face(120), { text: '御嶽山・乗鞍岳・穂高・槍', look: 'brown', len: 0.9, h: 0.42, up: 1 });
    // 神社の鳥居と標柱（社は sim/kisohuts.ts の km:okusha・km:inasha）
    for (const b of t.blds) if (b.own === 'km:okusha') {
      const a = (152 * Math.PI) / 180, f = Math.min(b.hw, b.hd), g = (d: number, o: number): XZ => ({ x: b.x + Math.sin(a) * (f + d) + Math.cos(a) * o, z: b.z - Math.cos(a) * (f + d) + Math.sin(a) * o });
      if (trailDistAt(t, g(1.6, 0).x, g(1.6, 0).z) > 1) put('marutorii', g(1.6, 0), face(152), { len: 3.1, h: 3.3 });
      put('hyochu', g(1.5, 3.1), face(152), { text: '木曽駒ヶ岳 奥社', h: 2.1 });
    }
    // 伊那前岳
    const i0 = xz([35.784051, 137.819703]);
    put('board', { x: i0.x + 1.6, z: i0.z - 1.8 }, face(210), { text: '伊那前岳山頂 2,884 m', look: 'brown', len: 1.05, h: 0.2, up: 1.45 });
    // 巻き道：両わきに大岩。途中に、字の読めない石碑が 3 つ並ぶ
    const L = m.length ? m[m.length - 1].s : 0;
    for (let s = 16, i = 0; s < L - 14; s += 6.5, i++) for (const side of [-1, 1]) {
      const a = hash2(i, side + 3, 811), l = 1.3 + 1.9 * hash2(i, side + 3, 812), o = 1.1 + l * 0.62 + 2.4 * a;
      if (hash2(i, side + 3, 813) > 0.62) continue;
      const w = where(m, s + 3 * a, side, o); if (trailDistAt(t, w.x, w.z) > l * 0.5 + 0.9 && !inner(m, s + 3 * a, side)) put('boulder', w, i * 1.7, { len: l, look: 'white' });
    }
    for (let i = 0; i < 3; i++) { const s = L * 0.52 + i * 0.95, w = where(m, s, 1, 2); if (trailDistAt(t, w.x, w.z) > 1.1) { const a = at(m, s); put('sekihi', w, Math.atan2(a.dz, -a.dx), { len: 0.55, h: [1.05, 1.3, 0.9][i] }); } }
    // 稜線の道のわきの岩：天狗荘の先と、中岳の登り、木曽駒の登り
    for (let s = 60, i = 0; s < r[r.length - 1].s - 30; s += 13, i++) for (const side of [-1, 1]) {
      const l = 0.7 + 1.3 * hash2(i, side + 5, 821) ** 2 + (s > k + 60 && s < q - 40 ? 0.7 : 0), a = hash2(i, side + 5, 822), w = where(r, s + 8 * a, side, 1.9 + l * 0.6 + 5 * a);
      if (hash2(i, side + 5, 823) > 0.55 || trailDistAt(t, w.x, w.z) < l * 0.5 + 1.4 || !clear(w.x, w.z, l + 1)) continue;
      put('boulder', w, i * 2.3, { len: l, look: 'white' });
    }
    // 伊那前岳への尾根の、勒銘石のあたりの大岩（字は写さない）
    if (n.length > 1) { const s = near(n, [35.78425, 137.8183]), w = where(n, s, 1, 3.4); if (trailDistAt(t, w.x, w.z) > 2.4) put('boulder', w, 0.4, { len: 3, look: 'white' }); }
  }
}

export function kisoSolid(q: RouteBit): [hw: number, hd: number] | null | undefined {
  switch (q.kind) {
    case 'senjo': return [q.len / 2 + 0.2, 0.3];
    case 'hyochu': return [0.18, 0.18];
    case 'sekihi': return [q.len / 2, 0.16];
    case 'hokoraato': return [q.len / 2 + 0.1, 0.6];
    case 'ottosei': return [q.len / 2, q.len * 0.3];
    default: return hokenSolid(q); // 鳥居はくぐれる
  }
}
