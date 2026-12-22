// 道に迷ったとき・動けなくなったとき（指示書 16-2）：沢へ下る危なさ、救助への場所の伝え方、下山後の振り返り
import { clamp } from './noise.ts';
import { say } from './log.ts';
import type { Astray } from './astray.ts';
import { heightBase, trailDistAt, type Terrain } from './terrain.ts';
import { has } from './gear.ts';
import { KNEE_PAIN } from './legs.ts';
import { turnResult } from './safety.ts';
import type { GameState } from './state.ts';

/** 谷の底らしさ 0〜1：両わき 35 m が、ここより高いか（低い方のわきで見る） */
export function gully(t: Terrain, x: number, z: number): number {
  const h = heightBase(t, x, z), R = 35;
  let best = 0;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4, dx = Math.cos(a) * R, dz = Math.sin(a) * R;
    best = Math.max(best, Math.min(heightBase(t, x + dx, z + dz), heightBase(t, x - dx, z - dz)) - h);
  }
  return clamp((best - 3) / 10, 0, 1);
}

/** 道の外で沢を下っているときの、滑りやすさの倍率。引き返す（登る）ときは増えない */
export function gullyMul(s: GameState): number {
  const p = s.player;
  if (!p.moving || p.grade > -0.05 || trailDistAt(s.terrain, p.x, p.z) < 25) return 1;
  const g = gully(s.terrain, p.x, p.z);
  if (g > 0.4 && !s.lost.gully) {
    s.lost.gully = true;
    say(s, '沢に沿って下りている。沢は滝や崖に行き当たりやすい。登り返して、分かる所まで戻ろう', 'danger', 3);
  }
  return 1 + 1.6 * g;
}

export type Told = 'gps' | 'place' | 'vague';
/** いまいる所の緯度・経度 */
export const latLon = (s: GameState): [number, number] => {
  const m = s.terrain.meta;
  return [m.latN - s.player.z / m.mLat, m.lonW + s.player.x / m.mLon];
};
export function nearPlace(s: GameState): { name: string; d: number } | null {
  let best: { name: string; d: number } | null = null;
  for (const q of s.terrain.places) {
    const d = Math.hypot(q.x - s.player.x, q.z - s.player.z);
    if (!best || d < best.d) best = { name: q.name, d };
  }
  return best;
}
/** 場所の伝え方：ことばと、ヘリが見つけるまでの時間の倍率（ゲームの値） */
export function tellings(s: GameState): { id: Told; label: string; text: string; mul: number }[] {
  const [lat, lon] = latLon(s), n = nearPlace(s), out: { id: Told; label: string; text: string; mul: number }[] = [];
  if (has(s.gear, 'phone')) out.push({ id: 'gps', label: '緯度・経度を読み上げる', text: `北緯 ${lat.toFixed(4)}、東経 ${lon.toFixed(4)}`, mul: 1 });
  if (n) out.push({ id: 'place', label: '近くの地名を言う', text: `${n.name.replace(/（.*/, '')}から約 ${n.d < 1000 ? `${Math.max(1, Math.round(n.d / 50)) * 50} m` : `${(n.d / 1000).toFixed(1)} km`}`, mul: 1.1 + clamp((n.d - 200) / 1500, 0, 0.5) });
  out.push({ id: 'vague', label: '場所が分からないと言う', text: '山の中で動けません', mul: 1.8 });
  return out;
}

/** 救助の電話で場所を伝える。伝えないまま 3 分たつと「分からない」になる */
export function tellPlace(s: GameState, id: Told) {
  const r = s.rescue, q = tellings(s).find((k) => k.id === id);
  if (!r || r.told || !q) return;
  r.told = true; r.eta *= q.mul; s.lost.told = id;
  const m = `ヘリまで約 ${Math.round(r.eta / 60)} 分`;
  if (id === 'vague') say(s, `場所を伝えられなかった。広い範囲を探すことになる。${m}`, 'warn', 3);
  else say(s, `「${q.text}です」と伝えた。${m}。体を冷やさず、電池を節約して、その場で待とう`, 'good', 3);
}

export function stepLost(s: GameState, dt: number) {
  const p = s.player, L = s.lost, walking = p.mode === 'walk' && p.moving;
  if (s.rescue && !s.rescue.told && s.app.called !== null && s.hours - s.app.called > 0.05) tellPlace(s, 'vague');
  if (!walking) return;
  if (s.light < 0.12 && !(p.lampOn && s.gear.lampHours > 0)) L.darkNoLamp += dt;
  if (p.thirst < 25) L.dry += dt;
}

/** 下山後の振り返り：よかったこと・危なかったこと（多くても 4 つずつ。大事な順） */
export function review(s: GameState): { good: string[]; bad: string[] } {
  const st = s.stats, a = s.app, good: string[] = [], bad: string[] = [];
  const h = (sec: number) => (sec >= 5400 ? `${(sec / 3600).toFixed(1)} 時間` : `${Math.max(1, Math.round(sec / 60))} 分`);
  if (s.lost.gully) bad.push('道の外で沢を下った。迷ったら下らず、分かる所まで登り返す');
  if (st.zoneT > 60 && st.helmetBad > st.zoneT * 0.2) bad.push(`ヘルメット必携の区間を、かぶらずに ${h(st.helmetBad)}歩いた`);
  if (s.lost.wrong) bad.push(`分岐で道をまちがえ、${Math.max(10, Math.round(s.lost.wrongM / 10) * 10)} m 進んだ。分かれ道では、道標と地図で行き先を確かめる`);
  if (s.lost.darkNoLamp > 300) bad.push(`明かりなしで、暗い中を ${h(s.lost.darkNoLamp)}歩いた`);
  if (st.slides > 0) bad.push(`滑落が ${st.slides} 回。急な所と疲れたときは、ペースを落とす`);
  if (s.lost.dry > 1800) bad.push(`水が足りないまま ${h(s.lost.dry)}歩いた`);
  if (turnResult(s) === 'pushed') bad.push('決めた時刻を過ぎても進んだ');
  if (a.search !== null) bad.push('下山の予定を過ぎ、家族が通報した。遅れるときは早めに連絡する');
  if (s.off.dist > 150) bad.push(`登山道の外を約 ${Math.round(s.off.dist / 10) * 10} m 歩いた`);
  if (s.lost.told === 'vague') bad.push('救助を呼んだとき、場所を伝えられなかった。地図アプリの緯度・経度を読み上げる');
  if (s.legs.blister === 1) bad.push('靴擦れで水ぶくれができた。かかとが熱いと感じたら、早めにテープを貼る');
  if (s.legs.knee >= KNEE_PAIN) bad.push(`膝を痛めた。長い下りは小またで、ときどき休む${has(s.gear, 'poles') ? '' : '。ストックも役に立つ'}`);
  if (turnResult(s) === 'kept') good.push('決めた時刻を守って引き返した');
  if (st.guarded) good.push('クマの前で、顔と頭を守った');
  if (st.zoneT > 60 && st.helmetBad < 5) good.push('必携の区間で、ずっとヘルメットをかぶっていた');
  if (s.lost.told === 'gps') good.push('救助に、緯度・経度で場所を伝えた');
  if (s.filed) good.push('登山届を出していた');
  if (st.slips + st.slides === 0 && st.dist > 2000) good.push('つまずきも滑落もなく歩いた');
  if (s.off.dist < 5 && st.dist > 2000) good.push('登山道から外れなかった');
  if (st.minHp > 80 && st.dist > 2000) good.push('体力に余裕を残して歩いた');
  return { good: good.slice(0, 4), bad: bad.slice(0, 4) };
}
export const newLost = () => ({ gully: false, darkNoLamp: 0, dry: 0, told: null as Told | null, /** 分岐でまちがえた道（astray.ts）・気づいて戻った回数・いちばん長く進んだ距離 */ astray: null as Astray | null, wrong: 0, wrongM: 0 });
