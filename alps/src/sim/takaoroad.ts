// 高尾・陣馬の道ばたの設備：1号路の石像・石碑・車止め・ガードレール・街灯、たこ杉・浄心門・朱の灯籠・板塀・天狗の石柱、薬王院の石段の手すりと玉垣、
// 6号路の岩屋大師・琵琶滝の柵・沢の飛び石、稲荷山の展望デッキ、一丁平・城山・小仏峠・景信山・明王峠・陣馬山の像と標柱、新ハイキングコースの入口。
// あることと並ぶ順、形と色は 2019〜2026 年の山行記録の写真と、その撮影場所（±10〜20 m）から。写真は使わない。寄進した人の名前や、板の字の形は写さない。
// 推定：1 つずつの細かい位置と道のどちら側か、灯籠・板塀・手すりの始まりと終わり、間隔、高さ
import { at, lane, type LL, type P } from './fujiroad.ts';
import { bldsNear } from './buildings.ts';
import { heightBase, insideHut, nearestTrail, trailDistAt, type Terrain } from './terrain.ts';
import { hash2 } from './trees.ts';
import { KINPIRA } from './takaohuts.ts';
import type { RouteBit, RouteBitKind } from './routebits.ts';

type XZ = { x: number; z: number };
type Opt = Partial<RouteBit>;
export function takaoBits(t: Terrain): RouteBit[] {
  const out: RouteBit[] = [], xz = (q: LL): XZ => ({ x: (q[1] - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - q[0]) * t.meta.mLat }), H = (x: number, z: number) => heightBase(t, x, z);
  const clear = (x: number, z: number, m: number) => !t.huts.some((h) => Math.hypot(h.x - x, h.z - z) < 60 && insideHut(h, x, z, m)) && !bldsNear(t, x, z, m + 2).some((h) => insideHut(h, x, z, m));
  /** 通る点を順につないだ線 */
  const chain = (q: LL[]): P[] => {
    const r: P[] = [];
    for (let i = 1; i < q.length; i++) for (const p of lane(t, q[i - 1], q[i], true)) { const l = r[r.length - 1], d = l ? Math.hypot(p.x - l.x, p.z - l.z) : 0; if (l && d < 0.05) continue; r.push({ ...p, s: l ? l.s + d : 0 }); }
    return r;
  };
  const near = (L: P[], q: LL) => { const c = xz(q); return L.reduce((b, p) => (Math.hypot(p.x - c.x, p.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? p : b), L[0]).s; };
  /** 線の点から、進む向きの右へ o・先へ on */
  const off = (p: P, o: number, on = 0): XZ => ({ x: p.x - p.dz * o + p.dx * on, z: p.z + p.dx * o + p.dz * on });
  const put = (kind: RouteBitKind, p: XZ, yaw: number, o: Opt = {}) => out.push({ kind, x: p.x, z: p.z, yaw, len: 1, ...o });
  /** 道のわきに、道を向けて */
  const beside = (kind: RouteBitKind, L: P[], s: number, side: number, o: number, q: Opt = {}, gap = 1.6) => {
    const p = at(L, s), c = off(p, side * o); if (trailDistAt(t, c.x, c.z) < gap || !clear(c.x, c.z, 0.5)) return;
    put(kind, c, Math.atan2(p.dz * side, -p.dx * side), q);
  };
  /** 登ってくる人に向けて */
  const facing = (kind: RouteBitKind, L: P[], s: number, side: number, o: number, q: Opt = {}) => { const p = at(L, s), c = off(p, side * o); put(kind, c, Math.atan2(-p.dx + p.dz * side * 0.4, -p.dz - p.dx * side * 0.4), q); };
  /** 写真の場所の近くの、道のわき（o は道の線からの距離）に置く */
  const by = (kind: RouteBitKind, q: LL, o: number, opt: Opt = {}, yaw?: number) => {
    let c = xz(q); const h = nearestTrail(t, c.x, c.z), i = Math.max(1, Math.min(h.trail.pts.length - 1, h.index)), a = h.trail.pts[i - 1], b = h.trail.pts[i], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
    const k = (c.x - h.pt.x) * nx + (c.z - h.pt.z) * nz >= 0 ? 1 : -1;
    for (const e of [k, -k]) { c = { x: h.pt.x + nx * e * o, z: h.pt.z + nz * e * o }; if (trailDistAt(t, c.x, c.z) > o * 0.7 && clear(c.x, c.z, 0.6)) { put(kind, c, yaw ?? Math.atan2(-nx * e, -nz * e), opt); return; } }
  };
  /** 2 点を結ぶ長い物を、道に沿って。side 1 右・-1 左 */
  const run = (kind: RouteBitKind, L: P[], s0: number, s1: number, side: number, o: number, len: number, q: Opt = {}, gap = 1.3) => {
    for (let s = Math.max(0, s0); s + len <= Math.min(s1, L[L.length - 1].s); s += len) {
      const a = off(at(L, s), side * o), b = off(at(L, s + len), side * o), m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l < len * 0.4 || (o && Math.min(trailDistAt(t, a.x, a.z), trailDistAt(t, b.x, b.z), trailDistAt(t, m.x, m.z)) < gap) || (o && (!clear(a.x, a.z, 0.4) || !clear(b.x, b.z, 0.4)))) continue;
      // 正面は道の側
      out.push({ kind, ...m, yaw: Math.atan2((b.z - a.z) * (side || 1), -(b.x - a.x) * (side || 1)), len: l, ...q });
    }
  };
  /** 朱の灯籠を等間隔に */
  const toros = (L: P[], s0: number, s1: number, gap: number, sides: number[], o = 2.4) => { for (let s = s0; s <= s1; s += gap) for (const e of sides) beside('toro', L, s, e, o, {}, 1.7); };
  const text = (q: string, look: RouteBit['look'] = 'wood', o: Opt = {}): Opt => ({ text: q, look, len: 1.1, h: 0.26, up: 1.5, ...o });

  // ---------------------------------------------------------------- 1号路（高尾山口駅から）
  const A = chain([[35.632214, 139.270053], [35.63445, 139.26024], [35.63532, 139.26041], [35.63084, 139.25575]]);
  for (const [s, e] of [[262, 1], [262, -1]]) beside('lantern', A, s, e, 5, {}, 3);
  for (let s = 285; s < 400; s += 27) beside('lamp', A, s, 1, 2.6);
  by('jizo', [35.63174, 139.26701], 4.2, { len: 6.4, up: 1, h: 0.85 });
  by('jizo', [35.63078, 139.26455], 4.5, { len: 4.2, up: 3, h: 0.62, look: 'red' });
  const k0 = near(A, [35.63245, 139.26640]);
  for (const e of [1, -1]) { const p = at(A, k0 > 300 ? k0 : 360), c = off(p, e * 2.9); put('kuruma', c, Math.atan2(-p.dz * e, p.dx * e), { len: 1.9 }); }
  run('guard', A, 400, 1010, 1, 2.25, 4, {}, 1.7);
  beside('sekihi', A, near(A, [35.63344, 139.26318]), -1, 3, { len: 0.8, h: 1.7 });
  const hp = near(A, [35.63447, 139.26018]);
  beside('sharin', A, hp + 3, 1, 2.9); for (const [d, h] of [[6, 1.5], [8.2, 1.9], [10.2, 1.2]]) beside('sekihi', A, hp + d, 1, 3.3, { len: 0.7, h });
  run('crib', A, near(A, [35.63495, 139.2612]) - 10, near(A, [35.63495, 139.2612]) + 18, -1, 2.9, 4, { h: 2.2, look: 'gray' }, 1.9);
  facing('board', A, near(A, [35.63495, 139.2612]) - 4, 1, 2.6, text('金比羅台', 'brown'));
  const go = near(A, [35.63545, 139.26055]); for (const [d, h] of [[-3, 1.4], [0, 2.1], [3, 1.6]]) beside('sekihi', A, go + d, 1, 3, { len: 0.8, h });
  const be = near(A, [35.63462, 139.25777]); for (const e of [1, -1]) beside('seat', A, be, e, 2.6, { len: 1.8 });
  facing('mark', A, 1600, 1, 2.7, { len: 0.3, text: '城見台', look: 'yellow' }); for (const d of [3, 4.6, 6.2, 7.8]) beside('kirikabu', A, 1600 + d, 1, 3, { len: 0.5 });

  // ---------------------------------------------------------------- 金比羅台：土の広場、東の見晴らし、低い木の柵、案内板、厚い板の机とベンチ、竹垣の奥の小さい社と鳥居
  {
    const c = xz(KINPIRA), at2 = (dx: number, dz: number): XZ => ({ x: c.x + dx, z: c.z + dz }), E = Math.PI / 2;
    // 東の縁（道の外）の柵と案内板。柵の間から都心の方が見える
    for (let d = -9; d < 9; d += 3) { const p = nearestTrail(t, c.x + 12, c.z + d + 1.5).pt, q = { x: Math.max(c.x + 12, p.x + 1.9), z: c.z + d + 1.5 }; put('mokusaku', q, -E, { len: 3, look: 'log' }); }
    { const p = nearestTrail(t, c.x + 12, c.z - 1).pt; put('board', { x: Math.max(c.x + 11.6, p.x + 1.5), z: c.z - 1 }, -E, { len: 1.8, h: 0.6, up: 1, look: 'white', text: '東の眺め' }); }
    for (const [dx, dz] of [[5.6, 0.4], [0.2, 0], [-5.4, 0.5], [3, -4.3]]) put('table', at2(dx, dz), 0, {});
    for (const dx of [-1.8, 6.6]) put('low', at2(dx, -4.9), 0, { len: 1.8 });
    put('guide', at2(-3.6, -4.8), 0, { len: 1.8, text: '金比羅台', band: '高尾山|高尾山口' });
    // 西の奥：竹垣の間から、鳥居と社
    for (const [dz, len] of [[-9.6, 2.6], [-3.6, 4.2]]) put('mokusaku', at2(-12, dz), E, { len, look: 'green' });
    put('torii', at2(-12, -7), E, { len: 1.6, look: 'red' });
  }

  // ---------------------------------------------------------------- 高尾山駅 → たこ杉 → 浄心門 → 男坂 → 権現茶屋
  const B = chain([[35.63084, 139.25575], [35.63000, 139.25378], [35.62912, 139.25192], [35.62845, 139.25176], [35.62765, 139.25025]]), jo = near(B, [35.62998, 139.25330]), wa = near(B, [35.62910, 139.25200]), o0 = near(B, [35.62888, 139.25186]), o1 = near(B, [35.62842, 139.25176]);
  for (let s = 24, i = 0; s < jo - 12; s += 26, i++) { beside('lamp', B, s, i & 1 ? 1 : -1, 2.7); beside('benchi', B, s + 12, i & 1 ? -1 : 1, 2.7, { len: 1.8 }); }
  const ts = near(B, [35.63024, 139.25452]);
  by('osugi', [35.63024, 139.25452], 4.6, { len: 2.5, h: 33, look: 'red' }); beside('tako', B, ts + 9, -1, 3.4); beside('board', B, ts + 6.4, -1, 3.1, { len: 0.9, h: 0.7, up: 1.2, look: 'black' }); beside('tenchu', B, ts - 8, 1, 3);
  // 浄心門：柱 4 本だけが当たる
  { const p = at(B, jo), yaw = Math.atan2(-p.dx, -p.dz); put('jomon', p, yaw, { len: 6.2, h: 4.4 }); for (const e of [-1, 1]) for (const d of [-0.9, 0.9]) put('hashira', off(p, e * 2.7, d), yaw, { h: 3.9, len: 0.4 }); for (const e of [-1, 1]) run('rail', B, jo + 2, jo + 10, e, 2.6, 4, { look: 'white' }); }
  toros(B, jo + 12, wa - 6, 8, [1, -1]);
  beside('lantern', B, wa - 3, -1, 3.2); beside('sekihi', B, wa - 7, 1, 3.4, { len: 1.3, h: 2.8 }); facing('board', B, wa - 1, 1, 2.8, { len: 1.6, h: 0.9, up: 1.5, look: 'wood', text: '←男坂　女坂→' });
  // 男坂：108 段。まん中より右に銀の手すり、左に朱の灯籠、右に石積み。下に天狗をのせた石柱 2 本
  for (const e of [-1, 1]) beside('tenchu', B, o0 - 3, e, 2.8);
  run('rail', B, o0 + 1, o1 - 1, 1, 0.72, 4, { look: 'white' }, 0); toros(B, o0 + 3, o1, 6, [-1], 2.5); run('ishigaki', B, o0, o1, 1, 2.6, 4, { h: 0.9 }, 1.5);
  { const p = at(B, near(B, [35.62824, 139.25159])); put('ishimon', p, Math.atan2(-p.dx, -p.dz), { len: 3.4, h: 3.1 }); for (const e of [-1, 1]) put('hashira', off(p, e * 1.55), 0, { h: 0.1, len: 0.5, look: 'gray' }); }
  toros(B, o1 + 8, near(B, [35.62784, 139.25055]), 16, [-1]);

  // ---------------------------------------------------------------- 権現茶屋 → 四天王門：右に低い石積みと、木札の板塀。左に朱の灯籠と杉の大木
  const G = chain([[35.62765, 139.25025], [35.62650, 139.25017], [35.62615, 139.25091]]), g1 = G[G.length - 1].s;
  run('fuda', G, 12, 132, 1, 2.5, 4, { h: 2 }, 1.7); toros(G, 10, g1 - 16, 8, [-1]);
  for (let s = 18, i = 0; s < g1 - 20; s += 17, i++) beside('osugi', G, s + 5 * hash2(i, 3, 71), i % 3 === 2 && s > 134 ? 1 : -1, 5 + 2 * hash2(i, 4, 71), { len: 1.3 + 0.7 * hash2(i, 5, 71), h: 30 + 5 * hash2(i, 6, 71) }, 3.4);
  by('osugi', [35.62701, 139.25016], 4.2, { len: 2.3, h: 36, look: 'white' });

  // ---------------------------------------------------------------- 薬王院
  const Y = chain([[35.62615, 139.25091], [35.62600, 139.25085], [35.62575, 139.25070], [35.62562, 139.25049], [35.62558, 139.25033], [35.62577, 139.25028]]), ye = Y[Y.length - 1].s, y0 = near(Y, [35.62558, 139.25033]);
  for (const e of [-1, 1]) { run('rail', Y, y0 + 2, ye - 7, e, 0.22, 4, { look: 'white' }, 0); run('tamagaki', Y, y0 + 1, ye - 6, e, 3.7, 2.5, { h: 1 }, 2.4); run('tamagaki', Y, 2, 12, e, 3.4, 2.5, { h: 0.9 }, 2.2); beside('koma', Y, y0 + 0.5, e, 4.6, { h: -e, look: 'gray' }, 3); }
  // 本堂の前：香炉、青銅の灯籠 2、向かい合う天狗の像 2（本堂の正面 = 南）
  { const f = { x: 9251.5, z: 5569.4 }; for (const [k, u, v, yaw, o] of [['koro', 0, 1.6, 0, {}], ['lantern', -4.6, 0.4, 0, { look: 'green' }], ['lantern', 4.6, 0.4, 0, { look: 'green' }], ['tengu', -6.4, 1.4, 0.5, { h: 2.6, look: 'black' }], ['tengu', 6.4, 1.4, -0.5, { h: 2.6, look: 'black' }]] as [RouteBitKind, number, number, number, Opt][]) { const c = { x: f.x + u, z: f.z + v }; if (trailDistAt(t, c.x, c.z) > 0.9 && clear(c.x, c.z, 0.3)) put(k, c, yaw, o); } }
  // 本社への石段の下の、朱の大鳥居。登りきった左右に狛犬、奥へ石の柵
  const Z = chain([[35.62576, 139.25010], [35.62609, 139.24978], [35.62633, 139.24958], [35.62648, 139.24945], [35.62628, 139.24903], [35.62622, 139.24872]]), z1 = near(Z, [35.62588, 139.24994]), z2 = near(Z, [35.62609, 139.24978]), z3 = near(Z, [35.62645, 139.24952]);
  { const p = at(Z, z1 - 3); put('torii', p, Math.atan2(-p.dx, -p.dz), { len: 4.6, look: 'red' }); }
  run('rail', Z, z1, z2 - 2, 1, 0.9, 4, { look: 'white' }, 0); run('tamagaki', Z, z1, z3, -1, 2.3, 2.5, { h: 0.9 }, 1.6); run('rail', Z, z2 + 8, z3, 1, 0.9, 4, { look: 'white' }, 0);
  { const p = at(Z, near(Z, [35.62628, 139.24903]) - 14); put('torii', p, Math.atan2(-p.dx, -p.dz), { len: 3.2, look: 'red' }); }

  // ---------------------------------------------------------------- 奥之院 → 頂上：両わきに低い杭とロープ
  const T = chain([[35.62622, 139.24872], [35.62592, 139.24747], [35.62560, 139.24460], [35.62512, 139.24370]]);
  for (const e of [-1, 1]) run('rope', T, 20, T[T.length - 1].s - 60, e, 2.05, 3, { look: 'wood' }, 1.5);
  // 頂上：丸い石積みの台、大見晴の青い案内板と石畳
  { const c = { x: 8650, z: 5639.5 }; if (trailDistAt(t, c.x, c.z) > 3) put('dai', c, 0, { len: 4.4, h: 0.55 }); }
  by('guide', [35.62455, 139.24312], 3, { len: 2, text: '大見晴園地', band: '山頂|もみじ台' });

  // ---------------------------------------------------------------- 6号路
  const S6 = chain([[35.63060, 139.26250], [35.62840, 139.26045], [35.62885, 139.25918], [35.62291, 139.25104], [35.62233, 139.24547], [35.62395, 139.24491]]);
  beside('guide', S6, 3, 1, 2.2, { len: 1.9, text: '6号路', band: '高尾山|清滝駅' }, 1); facing('board', S6, 8, -1, 1.9, text('6号路　びわ滝コース', 'wood', { len: 0.42, h: 1.5, up: 1.5 }));
  // 岩屋大師：沢の向こうの丸石積みの上に、岩の洞 2 つ
  by('iwaya', [35.62840, 139.26045], 6.5, { len: 7, h: 3.6 });
  // 琵琶滝：朱の灯籠 6、石の玉垣、黒い柵
  const bi = near(S6, [35.62888, 139.25925]); toros(S6, bi - 14, bi + 11, 5, [1], 2.1); run('tamagaki', S6, bi - 8, bi + 4, -1, 1.9, 2, { h: 0.8 }, 1.1); beside('kurosaku', S6, bi + 7, -1, 2, { len: 4, h: 1.8 }, 1.1);
  const om = near(S6, [35.62291, 139.25104]); beside('board', S6, om - 6, 1, 1.9, { len: 1.3, h: 0.8, up: 1.3, look: 'wood' }, 1); for (const d of [5, 6.3]) beside('kirikabu', S6, om + d, 1, 1.9, { len: 0.55, look: 'gray' }, 1);
  // 沢の飛び石：道いっぱいの浅い流れに、平たい石と丸太（写真 4 件の撮影場所。前後の端は推定）
  const w0 = near(S6, [35.62224, 139.24570]), w1 = near(S6, [35.62236, 139.24540]);
  run('tobi', S6, Math.min(w0, w1) - 14, Math.max(w0, w1) + 16, 0, 0, 2.5, { h: 2.6 }, 0);
  const b5 = near(S6, [35.62395, 139.24491]); for (const d of [-9, -6.4]) beside('low', S6, b5 + d, 1, 2, {}, 1.1);

  // ---------------------------------------------------------------- 稲荷山コース：旭稲荷の鳥居、黒い手すり、展望台の木のデッキ
  const I = chain([[35.63094, 139.26705], [35.63040, 139.26742], [35.62998, 139.26743], [35.62590, 139.25700], [35.62460, 139.24329]]);
  by('torii', [35.63046, 139.26741], 4.2, { len: 1.5, look: 'red' }); by('lantern', [35.63036, 139.26735], 3, {}); by('kitsune', [35.63050, 139.26745], 2.6, { len: 0.4 });
  run('rail', I, near(I, [35.63010, 139.26740]) - 16, near(I, [35.63010, 139.26740]) + 14, 1, 1.5, 3, { look: 'black' }, 1.1); run('rail', I, near(I, [35.62660, 139.25750]) - 24, near(I, [35.62660, 139.25750]) + 20, 1, 1.4, 3, { look: 'black' }, 1.1);
  const deck = (q: LL, az: number, L: number, W: number, step: [number, number][], rails: number[]) => {
    const c = xz(q), a = (az * Math.PI) / 180, yaw = Math.atan2(Math.sin(a), -Math.cos(a)), P = (o: number, d: number): XZ => ({ x: c.x + Math.cos(yaw) * o + Math.sin(yaw) * d, z: c.z - Math.sin(yaw) * o + Math.cos(yaw) * d });
    for (const [d, w] of step) put('yuka', P(0, d), yaw, { len: L, h: w });
    // 見晴らしの側と、両わきの木の柵
    if (rails.includes(0)) for (let o = -L / 2 + 1.5; o < L / 2; o += 3) put('mokusaku', P(o, W / 2), yaw, { len: 3 });
    for (const e of rails.filter(Boolean)) for (let d = -W / 2 + 1.5; d < W / 2; d += 3) { const p = P((e * L) / 2, d); if (trailDistAt(t, p.x, p.z) > 1.6) put('mokusaku', p, yaw + (e * Math.PI) / 2, { len: 3 }); }
    return { P, yaw };
  };
  // 稲荷山展望台（2023 年に作り直し。あずまやは無い）：見晴らしは北東
  { const q = deck([35.62596, 139.25690], 45, 13, 10.5, [[-3.5, 3.4], [0, 3.4], [3.5, 3.4]], [0, 1, -1]); for (const [o, d] of [[-3.8, -3.4], [3.8, -3.4], [-3.6, 0.2], [3.6, 0.2]]) { const p = q.P(o, d); if (trailDistAt(t, p.x, p.z) > 1.8) put('rokkaku', p, q.yaw, { len: 1.9 }); } put('board', q.P(0, 4.7), q.yaw + Math.PI, { len: 1.7, h: 0.6, up: 0.95, look: 'white' }); }

  // ---------------------------------------------------------------- 一丁平・もみじ台・城山
  { const q = deck([35.62612, 139.22779], 200, 14, 10.8, [[-2.7, 5.2], [2.7, 5.2]], [0, 1, -1]); put('board', q.P(0, 4.7), q.yaw + Math.PI, { len: 2, h: 0.6, up: 0.95, look: 'white' }); for (const o of [-4.5, 0, 4.5]) { const p = q.P(o, 1); put('low', p, q.yaw, {}); } }
  by('mark', [35.62480, 139.24060], 2.4, { len: 0.3, text: 'もみじ台' });
  by('tengu', [35.63000, 139.22110], 3.4, { h: 2.1, look: 'wood' });
  // 小仏峠：たぬき（大・中・小 2）、明治天皇の石碑と鎖の柵、小さい地蔵、机
  const ko: LL = [35.63610, 139.21660]; by('tanuki', ko, 2.6, { h: 1.15 }); for (const [d, h] of [[0.000012, 0.7], [0.000022, 0.45], [0.00003, 0.42]]) by('tanuki', [ko[0] - d, ko[1] + d * 0.4], 2.6, { h, look: h < 0.5 ? 'gray' : undefined });
  by('sekihi', [35.63550, 139.21690], 4, { len: 0.75, h: 3, look: 'gray', band: 'chain' }); by('jizo', [35.63562, 139.21680], 3, { len: 0.9, up: 1, h: 0.55 });
  for (const q of [[35.63590, 139.21672], [35.63580, 139.21680], [35.63600, 139.21666]] as LL[]) by('table', q, 4.4, {});
  // 景信山：大きな案内図板
  by('guide', [35.64607, 139.21588], 2.8, { len: 2.4, text: '景信山', band: '景信山|小仏峠' });
  // 明王峠：銀の帽子の丸太の標柱、杭の列
  by('mark', [35.64494, 139.18420], 2.2, { len: 0.3, text: '明王峠' });
  const M = chain([[35.64440, 139.18470], [35.64498, 139.18416], [35.64560, 139.18370]]); run('rope', M, near(M, [35.64498, 139.18416]) - 12, near(M, [35.64498, 139.18416]) + 14, 1, 3.6, 3, { look: 'wood' }, 1.6);
  for (const [d, e] of [[-5, -1], [-2, -1], [4, 1]]) beside('kirikabu', M, near(M, [35.64498, 139.18416]) + d, e, 2.8, { len: 0.6 });
  // 陣馬山：白いロープの柵（草地へ入らないように）
  const J = chain([[35.65440, 139.16640], [35.65217, 139.16651], [35.65100, 139.16700]]); for (const e of [-1, 1]) run('rope', J, 60, J[J.length - 1].s - 20, e, 1.9, 3, { look: 'wood' }, 1.4);

  // ---------------------------------------------------------------- 和田峠・新ハイキングコース
  const N = chain([[35.66404, 139.18592], [35.65930, 139.17830], [35.65800, 139.17450], [35.65700, 139.17270]]), n0 = near(N, [35.65930, 139.17830]);
  by('jizo', [35.66404, 139.18592], 3, { len: 0.7, up: 1, h: 0.8 });
  beside('guide', N, n0 - 3, 1, 2.6, { len: 1.8, text: '新ハイキングコース', band: '陣馬山|陣馬高原下' }); facing('board', N, n0 + 1, -1, 2.2, text('陣馬山　新ハイキングコース', 'white', { len: 1.5 }));
  for (const q of [[35.66364, 139.18485], [35.66237, 139.18860], [35.66115, 139.18048]] as LL[]) { const h = xz(q), r = nearestTrail(t, h.x, h.z); if (r.dist > 14) continue; const L: P[] = r.trail.pts.map((p, i, a) => { const u = a[Math.max(0, i - 1)], v = a[Math.min(a.length - 1, i + 1)], l = Math.hypot(v.x - u.x, v.z - u.z) || 1; return { x: p.x, z: p.z, s: p.s, dx: (v.x - u.x) / l, dz: (v.z - u.z) / l }; }); for (const e of [-1, 1]) run('guard', L, r.pt.s - 6, r.pt.s + 6, e, 2.4, 4, { look: 'green' }, 1.6); }
  const rs = near(N, [35.65745, 139.17360]); run('rope', N, rs, rs + 15, 1, 0.95, 5, { look: 'log' }, 0.7);
  return out.filter((q) => q.kind === 'tobi' || q.kind === 'yuka' || Number.isFinite(H(q.x, q.z)));
}

/** 当たり（横と奥行きの半分）。描くだけの物は null */
export function takaoSolid(q: RouteBit): [hw: number, hd: number] | null | undefined {
  switch (q.kind) {
    case 'toro': case 'lamp': case 'sharin': return [0.16, 0.16];
    case 'hashira': return [q.len / 2, q.len / 2];
    case 'fuda': case 'tamagaki': case 'mokusaku': case 'kurosaku': case 'guard': case 'kuruma': return [q.len / 2, 0.14];
    case 'ishigaki': return [q.len / 2, 0.3];
    case 'jizo': return [q.len / 2, 0.25 + 0.3 * (q.up ?? 1)];
    case 'tako': case 'tanuki': return [0.45 * (q.h ?? 1.2), 0.4 * (q.h ?? 1.2)];
    case 'tengu': case 'tenchu': return [0.32, 0.32];
    case 'osugi': return [q.len * 0.55, q.len * 0.55];
    case 'sekihi': return [q.len / 2 + 0.1, 0.3];
    case 'koro': return [0.45, 0.45];
    case 'benchi': return [q.len / 2, 0.25];
    case 'kirikabu': return [q.len / 2, q.len / 2];
    case 'iwaya': return [q.len / 2, 1.2];
    case 'rokkaku': return [q.len * 0.42, q.len * 0.42];
    case 'dai': return [q.len * 0.42, q.len * 0.42];
    case 'table': return [0.9, 0.75];
    case 'kitsune': return [0.25, 0.25];
    default: return undefined;
  }
}
