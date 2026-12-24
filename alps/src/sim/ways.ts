// 登山道の区間ごとの形：丸太の階段、縁つきの丸太階段、箱型の木の階段、木道、岩の急登、ガレ場など。
// 道は同じでも、階段の作り・幅・手すりのあるなしは場所で違う。記録と案内の写真（大倉尾根は 2026 年 2 月、槍沢は 2024〜2026 年）を見て、区間ごとに決めた。
// 確か：形の種類と並ぶ順、小屋や分岐との前後。標高・空中写真・撮影時刻で端まで測った区間：駒止茶屋の手前（±20 m）、花立の階段（±12 m）、花立ノ頭の木道（±3 m）、鞍部の下りと登り（±8 m）、山頂直下（±2 m）。
// 推定：ほかの区間の端（30〜80 m ずれている可能性がある）、幅、花立のほかの段の高さ
import type { TrailFeat } from './features.ts';
import { nearestTrail, type Terrain } from './terrain.ts';

/**
 * log 太い横丸太を杭で止めた、踏み面が土と石の階段（手すりなし）　edge その両わきに短い丸太の杭をすき間なく並べたもの
 * box 両側が厚い角材で、踏み板の間が抜けた木の階段　board 縦板 3 枚に滑り止めの細い横木を打った木道
 * rocks 大きな岩の急登（ところどころ丸太）　roots 木の根と土の段　scree 浮き石の広いガレ場　half 道の山側の半分だけに細い横木
 * plank 太い横丸太の踏み段に板をのせ、両わきの丸太の桁に架けた階段（合戦尾根）　rail 皮をむいた丸太 2 本を斜面に寝かせ、間に丸太の段を渡した階段（燕岳の山頂の下）
 * steps 自然石を並べた石段　pave 石を階段状に並べ、丸太で押さえた道　sand 砂と平石の細い道　path 土の道（幅だけを決める）
 * frame 両わきの角材の枠の間に、同じ角材の段を渡し、石を詰めた階段（北穂高岳の南稜）　slab 傾いた一枚岩
 */
export type WayForm = 'frame' | 'slab' | 'log' | 'edge' | 'box' | 'board' | 'rocks' | 'roots' | 'scree' | 'half' | 'steps' | 'pave' | 'sand' | 'path' | 'plank' | 'rail';

export interface WayDef {
  /** 登りの手前と先（緯度・経度） */
  a: readonly [number, number];
  b: readonly [number, number];
  form: WayForm;
  name: string;
  /** 道の幅の半分（m） */
  hw?: number;
  /** 両側に低い杭とロープ（green は緑のロープ、false は標高で決めたロープの柵も外す） */
  rope?: boolean | 'green';
  /** 上のほう（長さの割合 0〜1 から先）だけに、低い杭とロープ */
  ropeFrom?: number;
  /** 木道を 2 本並べる */
  twin?: boolean;
  /** 下半分は丸太を 2 段重ねにする */
  stack?: boolean;
  /** 段の高さの目安（m）。なければ形ごとの値 */
  rise?: number;
  /** 段の間が広い、ゆるい階段 */
  gentle?: boolean;
  /** まわりが白っぽい砕けた石 */
  pale?: boolean;
  /** コンクリートで固めた坂（段はない） */
  conc?: boolean;
  /** 赤茶の石がまじる（赤沢の押し出し） */
  ruddy?: boolean;
  /** 石を階段状に並べた道の石が大きく、押さえの丸太がない（本谷橋の先） */
  big?: boolean;
  /** 浮き石の斜面を、平らな石を並べた細い道が横切る（青ガレ） */
  slabs?: boolean;
  /** 新しい木：明るい黄土色で、黒い鉄の帯で留める。わきに、長い角材の土留め */
  fresh?: boolean;
  /** 道がえぐれて、まわりより低い深さ（m）。両わきは土の壁になる（描く形だけ） */
  sink?: number;
}
/** 道の上に置いた区間。s は道の起点からの距離（m） */
export interface Way extends WayDef { trail: string; s0: number; s1: number; /** 登りで s が増えるか */ up: boolean }

/** 形ごとの幅の半分（m）と、歩き方の扱い（階段・木道）、段の作り方（段の高さの目安・踏み面のいちばん短い所と長い所） */
export const FORMS: Record<WayForm, { hw: number; feat?: TrailFeat; step?: readonly [rise: number, min: number, max: number] }> = {
  log: { hw: 1, feat: 'stairs', step: [0.19, 0.35, 1.3] },
  edge: { hw: 0.95, feat: 'stairs', step: [0.19, 0.35, 1.2] },
  box: { hw: 0.5, feat: 'stairs' }, plank: { hw: 0.55, feat: 'stairs' }, rail: { hw: 0.6, feat: 'stairs' },
  board: { hw: 0.36, feat: 'board' },
  steps: { hw: 0.5, feat: 'stairs', step: [0.17, 0.35, 1.1] },
  pave: { hw: 0.6, feat: 'stairs', step: [0.17, 0.45, 1.5] },
  frame: { hw: 0.5, feat: 'stairs', step: [0.2, 0.3, 0.9] }, slab: { hw: 1.6 },
  rocks: { hw: 0.75 }, roots: { hw: 0.6 }, scree: { hw: 1.5 }, half: { hw: 0.7 }, sand: { hw: 0.32 }, path: { hw: 0.5 },
};

/** 2 本並ぶ木道：1 本の幅の半分と、道のまん中の 1 本目から 2 本目の中心まで（登りで右） */
export const TWIN_HALF = 0.27, TWIN_OFF = 0.84;

const DEFS: Record<string, WayDef[]> = {
  // 大倉〜塔ノ岳（大倉尾根）。先に書いた区間が優先
  tanzawa: [
    { name: '観音茶屋の上の階段', form: 'log', a: [35.415147, 139.162197], b: [35.415349, 139.162721] },
    { name: '尾根の東側を巻く道', form: 'roots', a: [35.416037, 139.162713], b: [35.417279, 139.162402] },
    { name: '見晴茶屋の先の最初の階段', form: 'log', a: [35.419974, 139.162144], b: [35.421367, 139.162916] },
    { name: 'モミジ坂の木道', form: 'board', a: [35.421367, 139.162916], b: [35.422187, 139.163763] },
    { name: '段の間が広い階段', form: 'log', gentle: true, a: [35.422187, 139.163763], b: [35.422782, 139.16457] },
    { name: '浮き石のガレ場', form: 'scree', a: [35.422961, 139.164812], b: [35.423268, 139.165195] },
    { name: '一本松の先の階段', form: 'log', gentle: true, a: [35.423346, 139.165234], b: [35.424071, 139.165706] },
    { name: '駒止茶屋の手前の急な階段', form: 'log', a: [35.427727, 139.166624], b: [35.428647, 139.165481] },
    { name: '駒止茶屋の上の木道', form: 'board', a: [35.428707, 139.1654], b: [35.429216, 139.164912] },
    { name: '堀山の東を巻く道', form: 'half', a: [35.432579, 139.163923], b: [35.433446, 139.163803] },
    { name: '堀山の家への登り返し', form: 'log', a: [35.435577, 139.163562], b: [35.436281, 139.162640] },
    { name: '堀山の家の上の岩の急登', form: 'rocks', a: [35.436310, 139.162207], b: [35.438076, 139.162378] },
    { name: '天神尾根分岐の下の階段', form: 'edge', a: [35.438076, 139.162378], b: [35.439761, 139.16329] },
    { name: '天神尾根分岐の上の階段', form: 'box', a: [35.439802, 139.16329], b: [35.440229, 139.163144] },
    { name: '茅場平の木道', form: 'board', rope: true, a: [35.440229, 139.163144], b: [35.441635, 139.1623] },
    { name: '針葉樹のわきの階段', form: 'box', a: [35.441635, 139.1623], b: [35.442691, 139.162511] },
    { name: '花立の下の岩の登り', form: 'rocks', a: [35.442691, 139.162511], b: [35.444118, 139.162679] },
    { name: '花立の階段', form: 'log', stack: true, rise: 0.215, a: [35.444118, 139.162679], b: [35.445577, 139.16259] },
    { name: '花立山荘の上の階段', form: 'log', pale: true, a: [35.445872, 139.162562], b: [35.446964, 139.161979] },
    { name: '花立ノ頭の木道', form: 'board', twin: true, rope: true, a: [35.447766, 139.161719], b: [35.447992, 139.161739] },
    { name: 'やせた鞍部へ下る急な木の階段', form: 'box', a: [35.449230, 139.161609], b: [35.449418, 139.161348] },
    { name: '金冷シへの登りの階段', form: 'log', a: [35.449604, 139.161187], b: [35.449767, 139.160981] },
    { name: '金冷シの先の木道', form: 'board', a: [35.449899, 139.160975], b: [35.45044, 139.161023] },
    { name: '笹原の階段', form: 'log', a: [35.450528, 139.161013], b: [35.4512, 139.161393] },
    { name: '塔ノ岳が見える木道', form: 'board', a: [35.45139, 139.161614], b: [35.451659, 139.161877] },
    { name: '山頂の手前の木道', form: 'board', a: [35.452438, 139.162242], b: [35.452723, 139.162351] },
    { name: '山頂直下の階段', form: 'box', ropeFrom: 0.55, a: [35.452723, 139.162351], b: [35.453892, 139.163304] },
    // 幅だけを決める所：登山口〜雑事場ノ平と、一本松〜駒止茶屋は広く、堀山の家から上のやせ尾根は人 1 人分
    { name: 'コンクリートの坂', form: 'path', hw: 1.3, conc: true, a: [35.411000, 139.162395], b: [35.411459, 139.161765] },
    { name: 'えぐれた土の道', form: 'path', hw: 0.75, sink: 0.72, a: [35.411800, 139.161885], b: [35.412505, 139.161745] },
    { name: '広い登山道', form: 'path', hw: 1.1, a: [35.411459, 139.161765], b: [35.414799, 139.161910] },
    { name: '広い登山道', form: 'path', hw: 1.1, a: [35.414799, 139.161910], b: [35.418070, 139.162257] },
    { name: '広い登山道', form: 'path', hw: 1.15, a: [35.424071, 139.165706], b: [35.427727, 139.166624] },
    { name: 'やせ尾根', form: 'path', hw: 0.42, a: [35.446964, 139.161979], b: [35.449230, 139.161609] },
  ],
  // 横尾〜槍ヶ岳山荘（槍沢）。鎖・ハシゴ・土留めの丸太の階段は無い
  alps: [
    { name: '一ノ俣の手前の石段', form: 'steps', a: [36.312391, 137.699573], b: [36.314121, 137.698699] },
    { name: '一ノ俣橋の先の短い木道', form: 'board', a: [36.314672, 137.698432], b: [36.314749, 137.698093] },
    { name: '二ノ俣橋の先の石と丸太の道', form: 'pave', a: [36.315739, 137.693563], b: [36.315657, 137.693136] },
    { name: '赤沢の押し出しのガレ場', form: 'scree', ruddy: true, hw: 1.1, a: [36.320279, 137.680249], b: [36.321543, 137.678852] },
    { name: '沢のわきの砂と平石の道', form: 'sand', a: [36.325700, 137.673724], b: [36.331634, 137.663886] },
    { name: '岩と石くずのつづら折り', form: 'scree', hw: 0.55, a: [36.332639, 137.659912], b: [36.335455, 137.653560] },
    { name: '岩と石くずのつづら折り', form: 'scree', hw: 0.55, a: [36.335490, 137.653440], b: [36.337770, 137.650340] },
    // 横尾〜本谷橋〜涸沢〜北穂高岳（横尾〜涸沢は 2026 年 8 月、南稜は 2025 年 9 月の記録の写真で形を見た。端は、写真の撮影時刻と標高から：±30 m。青ガレと S ガレは空中写真の白い石の斜面に合わせた。地名の板は ±80 m）
    { name: '横尾の林のゆるい道', form: 'path', hw: 0.8, a: [36.293639, 137.698254], b: [36.301542, 137.691484] },
    { name: '横尾岩小屋跡の先の短い階段', form: 'log', hw: 0.7, a: [36.302310, 137.691290], b: [36.302484, 137.691267] },
    { name: '本谷橋の先の大きな石の急登', form: 'pave', big: true, a: [36.307313, 137.677529], b: [36.303660, 137.671266] },
    { name: '青ガレ', form: 'scree', slabs: true, pale: true, a: [36.303670, 137.671264], b: [36.303085, 137.671397] },
    { name: '青ガレの先の石の道', form: 'pave', big: true, a: [36.303090, 137.671396], b: [36.298400, 137.670712] },
    { name: 'Sガレ', form: 'scree', pale: true, a: [36.298420, 137.670713], b: [36.298285, 137.670637] },
    { name: '涸沢への石畳と石段', form: 'steps', hw: 0.75, a: [36.298291, 137.670647], b: [36.297420, 137.669380] },
    { name: '涸沢への石畳と石段', form: 'steps', hw: 0.75, a: [36.297380, 137.669330], b: [36.294930, 137.664200] },
    { name: '涸沢ヒュッテへの石段', form: 'steps', hw: 0.75, a: [36.294846, 137.664297], b: [36.294250, 137.664186] },
    { name: '涸沢ヒュッテの下の大きな石段', form: 'steps', hw: 1.25, a: [36.294221, 137.664177], b: [36.293670, 137.663750] },
    { name: '涸沢のテント場を横切る平石の道', form: 'steps', hw: 0.6, gentle: true, a: [36.294935, 137.663466], b: [36.295739, 137.660930] },
    { name: '涸沢小屋のわきの石段', form: 'steps', hw: 0.4, a: [36.295805, 137.660869], b: [36.296836, 137.660720] },
    { name: 'クロユリスラブ', form: 'slab', a: [36.298800, 137.658935], b: [36.299056, 137.658882] },
    { name: '南稜の角材の階段', form: 'frame', a: [36.299869, 137.657153], b: [36.299509, 137.656349] },
    { name: '南稜の新しい角材の階段', form: 'frame', fresh: true, a: [36.300094, 137.654820], b: [36.300367, 137.654494] },
    { name: '北穂高小屋から北峰への石段', form: 'steps', hw: 1, a: [36.303719, 137.652864], b: [36.303594, 137.652636] },
    // 中房温泉〜燕山荘〜燕岳（合戦尾根）。階段は第三ベンチから富士見ベンチまでに集まる（2016 年と 2026 年の写真）。1 本ごとの端は推定
    ...([[36.389437, 137.733030, 36.389503, 137.732836], [36.389540, 137.732711, 36.389624, 137.732524], [36.389731, 137.732385, 36.389630, 137.732272],
      [36.389598, 137.731919, 36.389628, 137.731659], [36.389676, 137.731174, 36.389655, 137.730911], [36.389705, 137.730448, 36.389782, 137.730191]] as const)
      .map(([p, q, r, s]): WayDef => ({ name: '合戦尾根の丸太に板をのせた階段', form: 'plank', a: [p, q], b: [r, s] })),
    { name: '花こう岩の砂がえぐれた溝の道', form: 'path', hw: 0.55, sink: 0.95, pale: true, a: [36.389627, 137.731531], b: [36.389664, 137.731250] },
    { name: '合戦尾根の下の根と石の道', form: 'roots', a: [36.392770, 137.746973], b: [36.391311, 137.742829] },
    { name: '第一ベンチの上の根と石の道', form: 'roots', a: [36.391114, 137.742487], b: [36.389715, 137.741100] },
    { name: '根でおおわれた尾根', form: 'roots', a: [36.389757, 137.740427], b: [36.389459, 137.733616] },
    { name: '第三ベンチの上の石と根の急登', form: 'roots', a: [36.389441, 137.733134], b: [36.390115, 137.729679] },
    { name: '白い花こう岩の大きな石の道', form: 'rocks', pale: true, a: [36.390226, 137.728820], b: [36.393306, 137.726927] },
    { name: '合戦小屋の前の広場を通る道', form: 'path', hw: 0.6, pale: true, a: [36.393408, 137.727090], b: [36.393815, 137.726590] },
    { name: '合戦小屋の上の砂の道', form: 'sand', hw: 0.5, pale: true, a: [36.393854, 137.726544], b: [36.395231, 137.725436] },
    { name: '合戦沢ノ頭の砂の広場を通る道', form: 'path', hw: 0.6, pale: true, a: [36.395262, 137.725462], b: [36.395509, 137.724925] },
    { name: '丸い岩の横を通る尾根道', form: 'path', pale: true, a: [36.396304, 137.721764], b: [36.397086, 137.719809] },
    // 山頂の下：4 本続く。2 本目は、丸太の縁のない幅の広い角材の段（本数と端は推定）
    ...([[36.406007, 137.712778, 36.406060, 137.712734], [36.406109, 137.712694, 36.406159, 137.712684], [36.406171, 137.712713, 36.406192, 137.712763], [36.406205, 137.712792, 36.406230, 137.712852]] as const)
      .map(([p, q, r, s], i): WayDef => ({ name: '燕岳の山頂の下の丸太の階段', form: 'rail', hw: i === 1 ? 0.9 : undefined, a: [p, q], b: [r, s] })),
    { name: '燕岳の山頂への白い砂の道', form: 'path', hw: 0.6, pale: true, rope: 'green', a: [36.406236, 137.712858], b: [36.406650, 137.712848] },
    // 岩の重なる山頂には、柵のロープがない
    { name: '燕岳の山頂への白い砂の道', form: 'path', hw: 0.6, pale: true, rope: false, a: [36.406650, 137.712848], b: [36.406966, 137.712610] },
    { name: '燕山荘から燕岳への白い砂の道', form: 'path', hw: 0.7, pale: true, rope: 'green', a: [36.399718, 137.715144], b: [36.405977, 137.712802] },
  ],
};

/** 区間を道の上に置き、歩き方の扱い（階段・木道）を付ける。前に付いていたものは、区間の中では外す */
export function placeWays(t: Terrain): Way[] {
  const ll = ([lat, lon]: readonly [number, number]) => ({ x: (lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - lat) * t.meta.mLat });
  const out: Way[] = [];
  /** 道の上の、点にいちばん近い所の s */
  const on = (p: { x: number; z: number }) => {
    const h = nearestTrail(t, p.x, p.z), P = h.trail.pts;
    let best = { d: Infinity, s: h.pt.s };
    for (let i = Math.max(0, h.index - 2); i < Math.min(P.length - 1, h.index + 2); i++) {
      const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, u = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(a.x + dx * u - p.x, a.z + dz * u - p.z);
      if (d < best.d) best = { d, s: a.s + (b.s - a.s) * u };
    }
    return { trail: h.trail, dist: h.dist, s: best.s };
  };
  for (const d of DEFS[t.region.id] ?? []) {
    const p = on(ll(d.a)), q = on(ll(d.b));
    if (p.dist > 12 || q.dist > 12) continue;
    if (p.trail === q.trail) { out.push({ ...d, trail: p.trail.id, s0: Math.min(p.s, q.s), s1: Math.max(p.s, q.s), up: q.s > p.s }); continue; }
    // 分岐をまたぐ：それぞれの道の、近いほうの端まで
    const ends = (tr: typeof p.trail) => [tr.pts[0], tr.pts[tr.pts.length - 1]] as const;
    let best = { d: Infinity, i: 0, j: 0 };
    ends(p.trail).forEach((e, i) => ends(q.trail).forEach((f, j) => { const k = Math.hypot(e.x - f.x, e.z - f.z); if (k < best.d) best = { d: k, i, j }; }));
    if (best.d > 40) continue;
    const e = ends(p.trail)[best.i].s, f = ends(q.trail)[best.j].s;
    out.push({ ...d, trail: p.trail.id, s0: Math.min(p.s, e), s1: Math.max(p.s, e), up: e > p.s }, { ...d, ropeFrom: undefined, rope: d.rope || d.ropeFrom !== undefined, trail: q.trail.id, s0: Math.min(q.s, f), s1: Math.max(q.s, f), up: q.s > f });
  }
  for (const tr of t.trails) {
    const W = out.filter((w) => w.trail === tr.id && w.form !== 'path');
    if (W.length) for (const p of tr.pts) {
      const w = W.find((q) => p.s >= q.s0 && p.s <= q.s1);
      if (!w) continue;
      p.feat = FORMS[w.form].feat;
      // 角材の階段のある急な斜面は、手を使わずに登れる
      if (w.form === 'frame') { p.chain = false; p.rock = false; }
    }
    // 低い杭とロープを自分で持つ道では、標高で決めたロープの柵を重ねない
    const R = out.filter((w) => w.trail === tr.id && w.form === 'path' && w.rope !== undefined);
    if (R.length) for (const p of tr.pts) if (p.feat === 'rope' && R.some((q) => p.s >= q.s0 && p.s <= q.s1)) p.feat = undefined;
  }
  return out;
}
/** 区間の中の割合 f（登りの手前 0〜先 1）の所の位置と、登りの向き */
export function wayPoint(t: Terrain, w: Way, f: number): { x: number; z: number; dx: number; dz: number } {
  const P = t.trails.find((q) => q.id === w.trail)!.pts, s = w.up ? w.s0 + (w.s1 - w.s0) * f : w.s1 - (w.s1 - w.s0) * f;
  let i = 0;
  while (i < P.length - 2 && P[i + 1].s < s) i++;
  const a = P[i], b = P[i + 1], u = Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s || 1))), L = (Math.hypot(b.x - a.x, b.z - a.z) || 1) * (w.up ? 1 : -1);
  return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, dx: (b.x - a.x) / L, dz: (b.z - a.z) / L };
}
/** 道の s の所の区間（先に書いたものが優先） */
export const wayAt = (W: Way[], s: number) => W.find((w) => s >= w.s0 && s <= w.s1);
/** 道の幅の半分（m）。2 本並ぶ木道は、2 本目まで */
export const wayHalf = (w: Way | undefined, base: number) => (w ? w.hw ?? (w.twin ? TWIN_OFF + TWIN_HALF : FORMS[w.form].hw) : base);
/** えぐれた道の、s の所の深さ（m）。両端は 12 m かけて浅くする */
export const waySink = (w: Way | undefined, s: number) => {
  if (!w?.sink) return 0;
  const k = Math.min(1, Math.max(0, Math.min(s - w.s0, w.s1 - s) / 12));
  return w.sink * k * k * (3 - 2 * k);
};
