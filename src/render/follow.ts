// v106b：住民を追いかける（一人の 1 日）。画面に出す情報はすべて sim の住民（src/sim/people.ts）から作る。
// - 予定：平日は sim の区間（weekdayLegs）とバス停で待つ時間、公園への外出（sim の outings）、昼の用事（residents.ts の errandOf）。休日は休日の外出。
// - いまの様子：その時刻の区間（移動中）か、直前の区間の行き先（家・会社・学校・保育園・公園…にいる）。
// - ひとこと：その人の暮らしの実際の値（保育所の空き待ち・駅の混雑・通勤の時間・バスの待ち時間・公園やお店・病院までの距離・住まいの満足・今日の出来事）から選ぶ。
//   国籍などの属性で決めることはしない（v90 の方針）。
import type { GameState, Building } from '../sim/index';
import { W, DEFS, fam, SAT_PARTS, stationStats } from '../sim/index';
import { HH_NAMES } from '../sim/types';
import { people, weekdayLegs, householdOf, travelHours, careWaiting, wantsCare, personKey, ROLE_NAMES, MODE_NAMES, type PersonKey } from '../sim/people';
import { outings, OUT_NAMES } from '../sim/leisure';
import { dayEvents, type DayEv } from '../sim/dayevents';
import { nameOf, errandOf, holidayShift, dowOf } from './residents';
import { popAtStart } from '../sim/dayevents';
import { courseOf, raceField, runnerAt, CATS, CAT_NAME, CAT_DIST, CAT_TIME } from '../sim/marathon';
import { RACE_VIEW } from './marathonfx';

export interface FollowStep { t0: number; t1: number; kind: 'move' | 'stay' | 'wait' | 'ride'; text: string; mode: number; from: number; to: number; at: number; why: string }
export interface Voice { text: string; src: string; good: boolean }
export interface FollowCard {
  i: number; key: PersonKey; name: string; age: number; female: boolean; role: number; roleName: string; hh: string;
  family: { i: number; name: string; age: number; role: string }[];
  job: string;
  steps: FollowStep[];
  /** いまの様子。moving のときは from → to の進み具合 prog（0〜1）、そうでなければ at（建物の番号。-1 家、-2 市外、-3 バス停） */
  now: { text: string; moving: boolean; mode: number; from: number; to: number; prog: number; at: number; tile: number };
  voices: Voice[];
  holiday: boolean;
}

const KM = 0.03 * 1.25;
const hm = (h: number) => { const t = Math.round(((h % 24) + 24) % 24 * 60); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const ctrTile = (b: Building) => { const d = DEFS[b.kind]; return (b.y + Math.floor(d.h / 2)) * W + b.x + Math.floor(d.w / 2); };
const tKm = (a: number, b: number) => (Math.abs(a % W - b % W) + Math.abs(Math.floor(a / W) - Math.floor(b / W))) * KM;

/** 建物の中にいるときの言い方 */
function stayText(s: GameState, at: number, role: number, byId: Map<number, Building>): string {
  if (at === -1) return '家にいる';
  if (at === -2) return role === 1 || role === 2 ? '市外の学校にいる' : '市外の会社にいる';
  if (at === -3) return 'バス停にいる';
  const b = byId.get(at); if (!b) return '出かけている';
  const f = fam(b.kind), n = DEFS[b.kind].name;
  if (f === 'school') return `${n}にいる（授業中）`;
  if (f === 'jhs') return `${n}にいる（授業中）`;
  if (f === 'care' || f === 'privCare' || b.kind === 'kindergarten') return `${n}にいる`;
  if (f === 'park') return `${n}にいる`;
  if (f === 'shop' || b.kind === 'mall') return `${n}で買い物中`;
  if (f === 'health' || b.kind === 'hospital') return `${n}にいる（診察）`;
  if (b.kind === 'station') return '駅にいる';
  return role === 3 ? `会社にいる（${n}）` : `${n}にいる`;
}

/** 住民 i の今日の予定（時刻の順）。holiday・day は描画の休日・日（曜日と昼の用事の乱数に使う） */
export function scheduleOf(s: GameState, i: number, holiday: boolean, day: number): FollowStep[] {
  const p = people(s), byId = new Map(s.buildings.map(b => [b.id, b] as [number, Building])), mv: FollowStep[] = [];
  const nm = (id: number) => (id === -1 ? '家' : id === -2 ? '市外' : id === -3 ? 'バス停' : id === -4 ? '保育園' : byId.get(id) ? DEFS[byId.get(id)!.kind].name : '');
  const role = p.role[i];
  if (!holiday) {
    const { legs, waits } = weekdayLegs(s);
    const pickFac = (() => { for (const l of legs) if (l.p === i && l.why === '子どもと帰宅' && l.with.length) return p.dest[l.with[0]]; return -4; })(); // 迎えに寄る園
    for (const l of legs) {
      if (l.p !== i && !l.with.includes(i)) continue;
      const dest = l.dest === -4 ? pickFac : l.dest, why = l.p === i ? l.why : l.why === '子どもと帰宅' ? '帰宅' : l.why === '集団登校' ? '集団登校' : l.why.includes('送る') ? '保育園・幼稚園へ' : l.why;
      const who = l.p !== i ? `（${nameOf(s, l.p).name}さんと）` : l.with.length ? `（${l.with.length > 3 ? `班の子 ${l.with.length} 人` : l.with.map(k => nameOf(s, k).name.split(' ')[1]).join('・')}といっしょ）` : '';
      mv.push({ t0: l.dep, t1: l.dep + l.dur, kind: 'move', text: `${why}：${MODE_NAMES[l.mode]}で${nm(dest)}へ${who}`, mode: l.mode, from: l.from, to: l.to, at: dest, why });
      // 電車の人：駅に着いてから電車で職場・学校へ（着く時刻 = 出発 + 片道の時間。build の式）。帰りは職場を出て電車で駅へ
      if (l.p === i && l.toSt && l.dest >= 0 && l.dest === p.station[i]) {
        const arr = Math.max(l.dep + l.dur + 0.05, p.depart[i] + travelHours(s, i)), dst = p.dest[i];
        mv.push({ t0: l.dep + l.dur, t1: arr, kind: 'ride', text: `電車で${dst === -2 ? '市外' : nm(dst)}へ`, mode: 3, from: l.to, to: l.to, at: dst, why: '電車' });
      }
      if (l.p === i && p.mode[i] === 3 && (l.dest === -1 || l.dest === -4) && p.station[i] >= 0 && byId.get(p.station[i])?.acc === l.from) {
        const ride = Math.max(0.1, travelHours(s, i) - l.dur);
        mv.push({ t0: l.dep - ride, t1: l.dep, kind: 'ride', text: `${p.dest[i] === -2 ? '市外' : nm(p.dest[i])}を出て、電車で駅へ`, mode: 3, from: l.from, to: l.from, at: p.station[i], why: '電車' });
      }
    }
    for (const w of waits) if (w.p === i) mv.push({ t0: w.t0, t1: w.t1, kind: 'wait', text: `バス停でバスを待つ（${Math.max(1, Math.round((w.t1 - w.t0) * 60))} 分）`, mode: 2, from: w.stop, to: w.stop, at: -3, why: 'バスを待つ' });
    const e = errandOf(s, i, false, day);
    if (e) { mv.push({ t0: e.t0, t1: e.t0 + e.tt, kind: 'move', text: `${e.why}：${MODE_NAMES[e.mode]}で${nm(e.destId)}へ`, mode: e.mode, from: e.from, to: e.to, at: e.destId, why: e.why });
      const b = e.t0 + e.tt + e.stay; mv.push({ t0: b, t1: b + e.tt, kind: 'move', text: `帰宅：${MODE_NAMES[e.mode]}で家へ`, mode: e.mode, from: e.to, to: e.from, at: -1, why: '帰宅' }); }
  } else {
    const e = errandOf(s, i, true, day);
    if (e) { mv.push({ t0: e.t0, t1: e.t0 + e.tt, kind: 'move', text: `${e.why}：${MODE_NAMES[e.mode]}で${nm(e.destId)}へ`, mode: e.mode, from: e.from, to: e.to, at: e.destId, why: e.why });
      const b = e.t0 + e.tt + e.stay; mv.push({ t0: b, t1: b + e.tt, kind: 'move', text: `帰宅：${MODE_NAMES[e.mode]}で家へ`, mode: e.mode, from: e.to, to: e.from, at: -1, why: '帰宅' }); }
    else if (holidayShift(s, i, day)) { const tt = travelHours(s, i), d = p.dest[i], hb = byId.get(p.home[i]); const ha = hb?.acc ?? -1, da = byId.get(d)?.acc ?? -1;
      mv.push({ t0: p.depart[i], t1: p.depart[i] + tt, kind: 'move', text: `休日の出勤：${nm(d)}へ`, mode: p.mode[i] === 3 ? 0 : p.mode[i], from: ha, to: da, at: d, why: '出勤' });
      mv.push({ t0: p.back[i], t1: p.back[i] + tt, kind: 'move', text: '帰宅：家へ', mode: p.mode[i] === 3 ? 0 : p.mode[i], from: da, to: ha, at: -1, why: '帰宅' }); }
  }
  // 公園への外出（平日も休日も。sim の outings）
  for (const o of outings(s, dowOf(holiday, day))) {
    if (o.p !== i && !o.with.includes(i)) continue;
    const a = o.dep + o.tt, b = a + o.stay, kind = OUT_NAMES[o.kind], who = o.p !== i ? `（${nameOf(s, o.p).name}さんと）` : '';
    mv.push({ t0: o.dep, t1: a, kind: 'move', text: `${kind}：${MODE_NAMES[o.mode]}で${nm(o.park)}へ${who}`, mode: o.mode, from: o.from, to: o.to, at: o.park, why: kind });
    mv.push({ t0: b, t1: b + o.tt, kind: 'move', text: `帰宅：${MODE_NAMES[o.mode]}で家へ${who}`, mode: o.mode, from: o.to, to: o.from, at: -1, why: '帰宅' });
  }
  mv.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);
  // 区間のあいだは、直前の区間の行き先にいる（はじめは家）
  const out: FollowStep[] = []; let at = -1, t = 0, atTile = byId.get(p.home[i])?.acc ?? -1;
  for (const m of mv) {
    if (m.t0 > t + 0.02) out.push({ t0: t, t1: m.t0, kind: 'stay', text: stayText(s, at, role, byId), mode: 255, from: atTile, to: atTile, at, why: '' });
    out.push(m); t = Math.max(t, m.t1);
    if (m.kind !== 'wait') { at = m.at === -4 ? at : m.at; atTile = m.kind === 'ride' ? (m.at >= 0 ? byId.get(m.at)?.acc ?? atTile : atTile) : m.to; }
  }
  out.push({ t0: t, t1: 24, kind: 'stay', text: stayText(s, at, role, byId), mode: 255, from: atTile, to: atTile, at, why: '' });
  return out;
}

/** 住民 i のいまの様子（時刻 hour） */
export function nowOf(s: GameState, steps: FollowStep[], hour: number, i: number): FollowCard['now'] {
  const p = people(s), byId = new Map(s.buildings.map(b => [b.id, b] as [number, Building]));
  const st = steps.find(x => hour >= x.t0 && hour < x.t1) ?? steps[steps.length - 1];
  const homeB = byId.get(p.home[i]), homeTile = homeB ? ctrTile(homeB) : 0;
  const tileOfAt = (at: number, fb: number) => (at === -1 ? homeTile : at >= 0 && byId.get(at) ? ctrTile(byId.get(at)!) : fb);
  if (!st) return { text: '家にいる', moving: false, mode: 255, from: -1, to: -1, prog: 0, at: -1, tile: homeTile };
  if (st.kind === 'move') {
    const q = Math.max(0, Math.min(1, (hour - st.t0) / Math.max(1e-3, st.t1 - st.t0))), x = st.from % W + (st.to % W - st.from % W) * q, y = Math.floor(st.from / W) + (Math.floor(st.to / W) - Math.floor(st.from / W)) * q;
    const left = Math.max(1, Math.round((st.t1 - hour) * 60));
    return { text: `${st.why === '帰宅' ? '家へ帰るところ' : `${st.why}の途中`}（${MODE_NAMES[st.mode]}・あと ${left} 分）`, moving: true, mode: st.mode, from: st.from, to: st.to, prog: q, at: st.at, tile: Math.round(y) * W + Math.round(x) };
  }
  if (st.kind === 'ride') return { text: `電車に乗っている（あと ${Math.max(1, Math.round((st.t1 - hour) * 60))} 分）`, moving: false, mode: 3, from: st.from, to: st.to, prog: 0, at: st.at, tile: st.from >= 0 ? st.from : tileOfAt(st.at, homeTile) };
  if (st.kind === 'wait') return { text: st.text.replace('待つ', '待っている'), moving: false, mode: 2, from: st.from, to: st.to, prog: 0, at: -3, tile: st.from };
  // 市外にいるときは、市外へ出た所（駅・道路の出入口）を映す
  return { text: st.text, moving: false, mode: 255, from: st.from, to: st.to, prog: 0, at: st.at, tile: st.at === -2 ? (st.from >= 0 ? st.from : homeTile) : tileOfAt(st.at, st.from >= 0 ? st.from : homeTile) };
}

/** その人の暮らしの実際の値から選ぶ、ひとこと（多くて 2 つ）。src はもとにした値の種類（テスト用） */
export function voicesOf(s: GameState, i: number, holiday: boolean, day: number, evs: DayEv[] = dayEvents(s)): Voice[] {
  const p = people(s), byId = new Map(s.buildings.map(b => [b.id, b] as [number, Building])), role = p.role[i], hb = byId.get(p.home[i]); if (!hb) return [];
  const fam6 = householdOf(s, i), out: (Voice & { w: number })[] = [], add = (w: number, src: string, good: boolean, text: string) => out.push({ w, src, good, text });
  const near = (pred: (b: Building) => boolean) => { let bd = 1e9; const hx = hb.x + DEFS[hb.kind].w / 2, hy = hb.y + DEFS[hb.kind].h / 2; for (const b of s.buildings) { if (b.status !== 'operating' || !pred(b)) continue; const d = Math.abs(b.x + DEFS[b.kind].w / 2 - hx) + Math.abs(b.y + DEFS[b.kind].h / 2 - hy); if (d < bd) bd = d; } return bd * KM; };
  // 保育所の空き待ち（世帯の未就学児が保育を使いたいのに行き先がない）
  const waitKid = fam6.find(k => careWaiting(s, k));
  if (waitKid !== undefined) {
    if (role === 0 && waitKid === i) add(9, 'care', false, '保育園に行けたらいいな。');
    else if (role === 3 || role === 4 || role === 5) add(9, 'care', false, `保育所に空きがなくて、${nameOf(s, waitKid).name.split(' ')[1]}はまだ家で見ています。${role === 4 ? '働きに出たいのですが…' : '仕事との両立がたいへんで…'}`);
  } else if (role === 0 && wantsCare(s, i) && p.dest[i] >= 0) add(3, 'care-ok', true, '保育園、たのしい！');
  // 駅の混雑（電車で通う人。v90 の駅の混雑率）
  if (p.mode[i] === 3 && p.station[i] >= 0) { const st = s.pol ? stationStats(s).find(x => x.b.id === p.station[i]) : undefined; if (st && st.crowd >= 150) add(st.crowd >= 180 ? 8 : 6, 'station', false, `朝の駅が混んでいて…（混雑率 ${st.crowd}%）。電車の本数が増えるとうれしいです。`); else if (st) add(2, 'station-ok', true, '電車で座れる日もあって、通勤は楽なほうです。'); }
  // 学校からあふれて遠くの学校へ
  if ((role === 1 || role === 2) && p.dest[i] === -2) add(8, 'school-far', false, '近くの学校がいっぱいで、遠くの学校まで通っています。');
  // 通勤・通学の時間
  const tt = travelHours(s, i);
  if (role === 3 && tt >= 1) add(6, 'commute', false, `通勤は片道 ${Math.round(tt * 60)} 分。もう少し近ければ…`);
  else if ((role === 3 || role === 1 || role === 2) && p.mode[i] === 0 && p.dist[i] < 1.2) add(3, 'walk', true, role === 3 ? '歩いて通えるのが、この街のいいところです。' : '学校まで歩いてすぐ！');
  if (role === 3 && p.mode[i] === 255 && p.dest[i] !== -1) add(3, 'tele', true, '今日は在宅勤務。通勤がないと時間に余裕ができます。');
  // バス停で待つ時間（平日の区間）
  if (!holiday) { const w = weekdayLegs(s).waits.filter(x => x.p === i).reduce((a, x) => Math.max(a, x.t1 - x.t0), 0); if (w >= 0.15) add(5, 'bus', false, `今朝はバスを ${Math.round(w * 60)} 分待ちました。もう少し本数があれば…`); }
  // 公園・お店・病院までの距離
  const park = near(b => fam(b.kind) === 'park'), kids = fam6.some(k => p.role[k] <= 1);
  if (park <= 0.6) add(kids ? 5 : 3, 'park', true, kids ? '公園が近くて、子どもとよく遊びに行きます。' : role === 5 ? '近くの公園で、朝の体操をしています。' : '公園が近くて、気分転換にちょうどいいです。');
  else if (kids && park > 1.5) add(4, 'park-far', false, '子どもを遊ばせる公園が近くにないのが残念です。');
  if (role === 4 || role === 5) { const sh = near(b => fam(b.kind) === 'shop' || b.kind === 'mall'); if (sh <= 0.4) add(3, 'shop', true, 'スーパーが近くて、買い物が楽です。'); else if (sh > 1.5) add(5, 'shop-far', false, '買い物できるお店が遠くて、ちょっと不便です。'); }
  if (role === 5 && p.clinic[i]) { const hd = near(b => fam(b.kind) === 'health' || b.kind === 'hospital'); if (hd <= 0.8) add(5, 'clinic', true, '病院が近くて助かります。'); else add(6, 'clinic-far', false, `通院に片道 ${hd.toFixed(1)}km。病院がもう少し近ければ…`); }
  // 住まいの満足（建物の類型別の満足）
  const sat = hb.sat?.[p.hhType[i]] ?? s.stats.sat;
  if (sat >= 0.72) add(2, 'sat', true, 'この街は暮らしやすいと思います。');
  else if (sat <= 0.42) { const dr = s.stats.satDrag ?? [], k = dr.indexOf(Math.max(...dr)); add(4, 'sat-low', false, `暮らしにくさを感じています${k >= 0 && dr[k] > 0 ? `（とくに${SAT_PARTS[k]}）` : ''}。`); }
  // 今日の出来事
  for (const e of evs.slice(0, 1).concat(evs.filter(x => !x.good))) {
    if (e.id === 'delay') { if (p.mode[i] === 3 && !holiday) add(7, 'event', false, '電車が遅れていて、ホームが人でいっぱいです…'); continue; }
    if (e.id === 'typhoon') { add(4, 'event', false, '台風が近づいているみたい。今日は早めに帰ろうかな。'); continue; }
    if ((e.id === 'undokai' || e.id === 'nyugaku' || e.id === 'sotsugyo') && !fam6.some(k => p.role[k] === 1)) continue;
    add(e.id === 'undokai' && role === 1 ? 7 : 3, 'event', true, role === 1 && e.id === 'undokai' ? '運動会、リレーでがんばる！' : e.id === 'nyugaku' && role === 1 ? 'ランドセル、ぴかぴか！' : `${e.name}、楽しみです。`);
  }
  out.sort((a, b) => b.w - a.w || a.src.localeCompare(b.src));
  const pick: Voice[] = []; for (const v of out) { if (pick.length >= 2) break; if (pick.some(x => x.good === v.good && pick.length === 1 && out.some(y => y.good !== v.good))) continue; pick.push({ text: v.text, src: v.src, good: v.good }); }
  return pick;
}

/** 追いかける住民のカード（名前・世帯・仕事や学校・今日の予定・いまの様子・ひとこと） */
export function followCard(s: GameState, i: number, hour: number, holiday: boolean, day: number, place: (tile: number) => string): FollowCard | null {
  const p = people(s); if (i < 0 || i >= p.n) return null;
  const byId = new Map(s.buildings.map(b => [b.id, b] as [number, Building])), n = nameOf(s, i), role = p.role[i], key = personKey(s, i)!;
  const family = householdOf(s, i).filter(k => k !== i).map(k => { const q = nameOf(s, k); return { i: k, name: q.name, age: q.age, role: ROLE_NAMES[p.role[k]] }; });
  const db = p.dest[i] >= 0 ? byId.get(p.dest[i]) : undefined, dn = db ? `${DEFS[db.kind].name}（${place(db.acc)}）` : '';
  const job = role === 3 ? (p.dest[i] === -2 ? `市外の会社に勤める（${p.regular[i] ? '正社員' : 'パート・契約'}）` : db ? `${dn}で働く（${p.regular[i] ? '正社員' : 'パート・契約'}）${p.mode[i] === 255 ? '・今日は在宅勤務' : ''}` : '働いている')
    : role === 1 || role === 2 ? (p.dest[i] === -2 ? '市外の学校に通う' : db ? `${dn}に通う` : '学校に通う')
    : role === 0 ? (db ? `${dn}に通う` : careWaiting(s, i) ? '家で過ごす（保育所の空き待ち）' : '家で過ごす')
    : role === 4 ? '家のこと・子育て' : '年金で暮らす';
  let steps = scheduleOf(s, i, holiday, day); let now = nowOf(s, steps, hour, i);
  const voices = voicesOf(s, i, holiday, day);
  { const r = raceOf(s, i, hour); if (r) { now = r.now; steps = raceSchedule(s, i, r.k); voices.unshift({ text: r.voice, src: 'marathon', good: true }); if (voices.length > 2) voices.length = 2; } } // v107a：市民マラソンを走っている（v108：今日の予定もマラソンの日の予定に）
  return { i, key, name: n.name, age: n.age, female: n.female, role, roleName: ROLE_NAMES[role], hh: HH_NAMES[p.hhType[i]] ?? '', family, job, steps, now, voices, holiday };
}

/** v107a：市民マラソンを見せている間、住民 i がランナーなら、そのいまの様子（ゼッケン・距離・見込みの時間） */
export function raceOf(s: GameState, i: number, hour: number): { now: FollowCard['now']; voice: string; k: number } | null {
  if (!RACE_VIEW.on || RACE_VIEW.s !== s) return null;
  const c = courseOf(s); if (!c.ok) return null; const { f } = raceField(s, c, popAtStart(s));
  let k = -1; for (let q = 0; q < f.n; q++) if (f.person[q] === i) { k = q; break; } if (k < 0) return null;
  const r = runnerAt(f, k, hour), cat = CATS[f.cat[k]], nm = CAT_NAME[cat], bib = f.bib[k], dur = (sec: number) => `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}:${String(Math.floor(sec) % 60).padStart(2, '0')}`;
  const text = r.st === 0 ? `市民マラソン ${nm}のスタートを待っている（第 ${f.wave[k] + 1} ウェーブ・ゼッケン ${bib}・号砲 ${hm(f.gun[f.cat[k]])}）`
    : r.st === 1 ? `市民マラソン ${nm}を走っている（${(r.d / 1000).toFixed(1)}km 地点／${(CAT_DIST[cat] / 1000).toFixed(cat === 'half' ? 4 : cat === 'full' ? 3 : 0)}km・ゼッケン ${bib}・ゴールの見込み ${hm(f.start[k] + f.T[k] / 3600)}）`
    : r.st === 2 ? `市民マラソン ${nm}を完走した（記録 ${dur(f.T[k])}・ゼッケン ${bib}）` : `市民マラソン ${nm}は関門で収容された（${(r.d / 1000).toFixed(1)}km・ゼッケン ${bib}）`;
  const voice = r.st === 0 ? 'いよいよスタート。完走めざしてがんばります！' : r.st === 1 ? (r.d / CAT_DIST[cat] > 0.7 ? 'あと少し…沿道の応援が力になります。' : '沿道の応援がうれしい！') : r.st === 2 ? '完走できました！また来年も走りたいです。' : '来年こそは完走したいです。';
  return { now: { text, moving: r.st <= 1, mode: 0, from: c.hub, to: c.hub, prog: r.st === 1 ? r.d / CAT_DIST[cat] : 0, at: r.st >= 2 ? -1 : -3, tile: c.hub }, voice, k };
}
/** v108：マラソンを走る住民の今日の予定：家を出る → 会場でスタートを待つ（ウェーブ・号砲） → 走る（スタートの線を越える時刻・ゴールの見込み） → 会場で休む → 帰宅。
 *  会場までは 1.5km より近ければ徒歩、遠ければ自転車（コースの道は車が通れない）。会場にはウェーブの号砲の 45 分前に着く */
export function raceSchedule(s: GameState, i: number, k: number): FollowStep[] {
  const c = courseOf(s), { f } = raceField(s, c, popAtStart(s)), p = people(s), byId = new Map(s.buildings.map(b => [b.id, b] as [number, Building]));
  const home = byId.get(p.home[i])?.acc ?? c.hub, ci = f.cat[k], cat = CATS[ci], nm = CAT_NAME[cat], ct = CAT_TIME[cat];
  const km = tKm(home, c.hub), mode = km < 1.5 ? 0 : 1, tt = Math.max(0.08, km / (mode === 0 ? 4.5 : 12));
  const waveGun = f.gun[ci] + f.wave[k] / 6, arrive = waveGun - 0.75, dep = arrive - tt, st = f.start[k], swept = f.T[k] > ct.cut;
  const fin = swept ? st + ct.cut / 3600 : st + f.T[k] / 3600, rest = fin + (swept ? 0.25 : 0.5), back = rest + tt, venue = `会場（${c.hubName}）`;
  const S = (t0: number, t1: number, kind: FollowStep['kind'], text: string, why: string, from: number, to: number, at: number, md = 255): FollowStep => ({ t0, t1, kind, text, mode: md, from, to, at, why });
  return [
    S(0, dep, 'stay', '家にいる（今日は市民マラソン）', '', home, home, -1),
    S(dep, arrive, 'move', `市民マラソン：${MODE_NAMES[mode]}で${venue}へ`, 'マラソンの会場へ', home, c.hub, c.hubB, mode),
    S(arrive, st, 'stay', `${venue}でスタートを待つ（${nm}・第 ${f.wave[k] + 1} ウェーブ・号砲 ${hm(waveGun)}・ゼッケン ${f.bib[k]}）`, 'スタートを待つ', c.hub, c.hub, c.hubB),
    S(st, fin, 'move', `${nm}を走る（スタートの線 ${hm(st)}・${swept ? `制限時間 ${hm(fin)} まで` : `ゴールの見込み ${hm(fin)}`}）`, 'マラソン', c.hub, c.hub, c.hubB, 0),
    S(fin, rest, 'stay', swept ? '収容バスで会場へ戻る' : `${venue}で休む（完走メダル・記録証を受け取る）`, '', c.hub, c.hub, c.hubB),
    S(rest, back, 'move', `帰宅：${MODE_NAMES[mode]}で家へ`, '帰宅', c.hub, home, -1, mode),
    S(back, 24, 'stay', '家にいる', '', home, home, -1),
  ];
}
/** 予定の 1 行（時刻つき） */
export const stepLine = (x: FollowStep) => `${hm(x.t0)} ${x.text}`;
export { hm };

/** 「今日のだれか」：その日に追いかけて楽しい人を、種類ごとに 1 人ずつ（日と seed で決まる） */
export function pickToday(s: GameState, day: number): { label: string; i: number }[] {
  const p = people(s), out: { label: string; i: number }[] = []; if (!p.n) return out;
  const { legs } = weekdayLegs(s), esc = new Set<number>(), grp = new Set<number>(); for (const l of legs) { if (l.with.length && l.why.includes('送る')) esc.add(l.p); if (l.why === '集団登校') grp.add(l.p); }
  const kinds: [string, (i: number) => boolean][] = [
    ['電車で通う人', i => p.role[i] === 3 && p.mode[i] === 3],
    ['保育園へ送る親', i => esc.has(i)],
    ['集団登校の小学生', i => grp.has(i)],
    ['車で通う人', i => p.role[i] === 3 && p.mode[i] === 4],
    ['お年寄り', i => p.role[i] === 5],
    ['中学生', i => p.role[i] === 2 && p.dest[i] >= 0],
  ];
  if (RACE_VIEW.on && RACE_VIEW.s === s) { const c = courseOf(s); if (c.ok) { const { f } = raceField(s, c, popAtStart(s)); let best = -1; for (let k = 0; k < f.n; k++) { if (f.person[k] < 0) continue; const st = runnerAt(f, k, RACE_VIEW.hour).st; if (st === 1 && (best < 0 || f.cat[k] < f.cat[best])) best = k; else if (best < 0 && st === 0) best = k; } if (best >= 0) out.push({ label: `マラソンを走る人（${CAT_NAME[CATS[f.cat[best]]]}）`, i: f.person[best] }); } } // v107a
  const h = (k: number) => { let x = Math.imul((s.seed ^ (day * 2654435761)) >>> 0, 2246822519) ^ k * 3266489917; x ^= x >>> 15; return (x >>> 0) % p.n; };
  kinds.forEach(([label, ok], k) => { const st = h(k + 1); for (let q = 0; q < p.n; q++) { const i = (st + q) % p.n; if (ok(i)) { out.push({ label, i }); break; } } });
  return out;
}
export { tKm, ctrTile };
