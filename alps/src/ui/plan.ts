// 山行の計画（季節・コース・人数・体力・泊まり方・出発時刻・遊び方）と、パッキング（何をいくつ持つか）
import { SEASONS, SEASON_ORDER, type SeasonId } from '../sim/season.ts';
import { COURSES, planRoute, hm, courseStops } from '../sim/route.ts';
import { ITEMS, PACKS, STAY_LABEL, packCheck, packLimitFor, packingKg, packingLiters, recommendPacking, type Packing, type StayStyle, type ItemCat } from '../sim/gear.ts';
import type { FitnessId, Fitness } from '../sim/body.ts';
import { PLAY_MODES, type PlayMode } from '../sim/state.ts';
import { WEATHER, type WeatherKind } from '../sim/weather.ts';
import { placeByName, type Terrain, type Place } from '../sim/terrain.ts';

export interface Plan {
  season: SeasonId;
  course: string;
  from: string;
  to: string;
  party: number;
  fitness: FitnessId;
  stay: StayStyle;
  nights: number;
  startHour: number;
  play: PlayMode;
  weather: WeatherKind | 'auto';
  hazard: 0 | 1 | 2;
  packing: Packing;
  pack: number;
}

const COURSE_DEFAULT: Record<string, { stay: StayStyle; nights: number; start: number }> = {
  enzan: { stay: 'day', nights: 0, start: 5.5 },
  yarisawa: { stay: 'hut', nights: 1, start: 6 },
  omote: { stay: 'hut', nights: 2, start: 5.5 },
  kiretto: { stay: 'hut', nights: 0, start: 5.5 },
  karasawa: { stay: 'hut', nights: 1, start: 6 },
  custom: { stay: 'hut', nights: 1, start: 6 },
};

export function defaultPlan(): Plan {
  const rec = recommendPacking('summer', 'day', 0);
  return {
    season: 'summer', course: 'enzan', from: '中房温泉（燕岳登山口）', to: '燕岳', party: 1, fitness: 'normal', stay: 'day', nights: 0,
    startHour: 5.5, play: 'real', weather: 'auto', hazard: 1, packing: rec.packing, pack: rec.pack,
  };
}

export function planStops(p: Plan): string[] {
  if (p.course === 'custom') return [p.from, p.to];
  return COURSES.find((c) => c.id === p.course)?.stops ?? ['槍ヶ岳山荘'];
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hhmm = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

export interface PlanUi {
  plan: Plan;
  showPlan(): void;
  showPack(): void;
  setTerrain(t: Terrain): void;
}

/** 計画の画面に出す主人公 */
export interface Who { icon: string; name: string; note: string; fit: Fitness }

export function createPlanUi(opts: { onGo: (p: Plan) => void; onScreen: (id: string) => void; who: () => Who }): PlanUi {
  let plan = defaultPlan();
  let terrain: Terrain | null = null;
  let packTouched = false;
  const body = document.getElementById('planBody')!;
  const packBody = document.getElementById('packBody')!;
  const meter = document.getElementById('packMeter')!;
  const routeCache = new Map<string, string>();

  function routeSummary(stops: string[]): string {
    if (!terrain) return '';
    const key = stops.join('>');
    let r = routeCache.get(key);
    if (r === undefined) {
      const pl = stops.map((n) => placeByName(terrain!, n)).filter((q): q is Place => !!q);
      const rt = pl.length >= 2 ? planRoute(terrain, pl) : null;
      r = rt ? `${(rt.length / 1000).toFixed(1)} km・登り ${Math.round(rt.up)} m・下り ${Math.round(rt.down)} m・コースタイム 約${hm(rt.hours)}` : '道が見つからない';
      routeCache.set(key, r);
    }
    return r;
  }

  function seg<T extends string | number>(name: string, items: [T, string][], cur: T, on: (v: T) => void) {
    const wrap = document.createElement('div');
    wrap.className = 'seg';
    for (const [v, label] of items) {
      const b = document.createElement('button');
      b.textContent = label;
      if (v === cur) b.classList.add('on');
      b.addEventListener('click', () => { on(v); render(); });
      wrap.appendChild(b);
    }
    wrap.dataset.name = name;
    return wrap;
  }

  function section(title: string, ...kids: (HTMLElement | string)[]) {
    const s = document.createElement('section');
    s.className = 'planSec';
    s.innerHTML = `<h2>${esc(title)}</h2>`;
    for (const k of kids) {
      if (typeof k === 'string') { const d = document.createElement('div'); d.innerHTML = k; s.appendChild(d); } else s.appendChild(k);
    }
    return s;
  }

  function opt(html: string, on: boolean, click: () => void) {
    const b = document.createElement('button');
    b.className = `opt${on ? ' on' : ''}`;
    b.innerHTML = html;
    b.addEventListener('click', () => { click(); render(); });
    return b;
  }

  function grid(wide: boolean, ...items: HTMLElement[]) {
    const g = document.createElement('div');
    g.className = `opts${wide ? ' wide' : ''}`;
    for (const i of items) g.appendChild(i);
    return g;
  }

  function resetPacking() {
    const r = recommendPacking(plan.season, plan.stay, plan.nights);
    plan.packing = r.packing;
    plan.pack = r.pack;
    packTouched = false;
  }

  function placeOptions(kinds: string[], sel: string) {
    if (!terrain) return '';
    const seen = new Set<string>();
    return terrain.places
      .filter((p) => kinds.includes(p.kind) && !seen.has(p.name) && seen.add(p.name))
      .sort((a, b) => a.name.localeCompare(b.name, 'ja'))
      .map((p) => `<option value="${esc(p.name)}"${p.name === sel ? ' selected' : ''}>${esc(p.name)}${p.kind === 'peak' ? `（${Math.round(p.y)} m）` : ''}</option>`)
      .join('');
  }

  function render() {
    body.innerHTML = '';
    // 季節
    body.appendChild(section('季節',
      grid(false, ...SEASON_ORDER.map((id) => {
        const se = SEASONS[id];
        const note = id === 'summer' ? '花と雪渓。混雑・夕立に注意' : id === 'autumn' ? '紅葉。朝晩は氷点下も' : id === 'spring' ? '雪が多く残る。ピッケル・アイゼン必須' : '上級者向け。吹雪・深い雪・営業小屋なし';
        return opt(`<b>${esc(se.label)}</b><small>${se.month}/${se.day}〜・${note}</small>`, plan.season === id, () => {
          plan.season = id;
          if (!packTouched) resetPacking();
        });
      }))));
    // コース
    const courseCards = COURSES.map((c) => opt(
      `<b>${esc(c.name)}<span class="lv ${c.level}">${c.level}</span></b><small>${esc(c.plan)}・${esc(routeSummary(c.stops))}</small><small>${esc(c.note)}</small>`,
      plan.course === c.id,
      () => {
        plan.course = c.id;
        const d = COURSE_DEFAULT[c.id];
        plan.stay = d.stay; plan.nights = d.nights; plan.startHour = d.start;
        if (!packTouched) resetPacking();
      },
    ));
    courseCards.push(opt('<b>自分で決める</b><small>出発地と目的地を選ぶ（登山口・小屋・山頂）</small>', plan.course === 'custom', () => {
      plan.course = 'custom';
    }));
    const courseSec = section('コース', grid(true, ...courseCards));
    if (plan.course === 'custom') {
      const box = document.createElement('div');
      box.className = 'sum';
      box.innerHTML = `<div class="grid2">
        <label>出発<select id="pFrom">${placeOptions(['trailhead', 'hut', 'tentsite'], plan.from)}</select></label>
        <label>目的地<select id="pTo">${placeOptions(['peak', 'hut', 'trailhead', 'col', 'tentsite'], plan.to)}</select></label>
      </div><p class="note">${esc(routeSummary([plan.from, plan.to]))}</p>`;
      box.querySelector('#pFrom')!.addEventListener('change', (e) => { plan.from = (e.target as HTMLSelectElement).value; render(); });
      box.querySelector('#pTo')!.addEventListener('change', (e) => { plan.to = (e.target as HTMLSelectElement).value; render(); });
      courseSec.appendChild(box);
    }
    if (plan.season === 'winter' && (plan.course === 'yarisawa' || plan.course === 'karasawa')) {
      courseSec.insertAdjacentHTML('beforeend', '<p class="note">冬は上高地へのバスが運休（釜トンネルから歩く）。ゲームでは上高地から出発します。</p>');
    }
    body.appendChild(courseSec);
    // 人数・体力
    body.appendChild(section('人数', seg('party', [[1, 'ソロ'], [2, '2人'], [3, '3人'], [4, '4人']], plan.party, (v) => { plan.party = v; }),
      '<p class="note">仲間は後ろをついて歩き、いちばん遅い人に合わせて進む。疲れると「ちょっと休もう」と声をかけてくる。</p>'));
    {
      const w = opts.who();
      const pill = document.createElement('div');
      pill.className = 'who-pill';
      pill.innerHTML = `<span class="ic">${w.icon}</span><div><b>${esc(w.name)}</b>${esc(w.note)}</div>`;
      const ch = document.createElement('button');
      ch.textContent = '変える';
      ch.addEventListener('click', () => opts.onScreen('chara'));
      pill.appendChild(ch);
      body.prepend(section('主人公', pill));
    }
    // 泊まり方
    body.appendChild(section('泊まり方の予定',
      seg('stay', (Object.keys(STAY_LABEL) as StayStyle[]).map((k) => [k, STAY_LABEL[k]]), plan.stay, (v) => { plan.stay = v; if (v === 'day') plan.nights = 0; else if (plan.nights === 0) plan.nights = 1; if (!packTouched) resetPacking(); }),
      plan.stay === 'day' ? '' : seg('nights', [[1, '1泊'], [2, '2泊'], [3, '3泊']], plan.nights, (v) => { plan.nights = v; if (!packTouched) resetPacking(); }),
      `<p class="note">${plan.stay === 'hut' ? '山小屋に着いたら「小屋」ボタンから宿泊の手続き。夕食・朝食つき、布団で眠れる。' : plan.stay === 'tent' ? 'テント場で受付してテントを張る。寝袋・マット・食料・バーナーが必要で荷物が重くなる。' : plan.stay === 'bivy' ? '国立公園では決められたテント場以外でのキャンプは禁止。ツェルトでの野宿は緊急時だけ。' : '暗くなる前に下山するか、小屋で休む。'}</p>`));
    // 出発時刻
    const startSel = document.createElement('select');
    for (let h = 3; h <= 10; h += 0.5) startSel.insertAdjacentHTML('beforeend', `<option value="${h}"${h === plan.startHour ? ' selected' : ''}>${hhmm(h)}</option>`);
    startSel.addEventListener('change', () => { plan.startHour = Number(startSel.value); render(); });
    const se = SEASONS[plan.season];
    body.appendChild(section('出発時刻', startSel, `<p class="note">${se.month}/${se.day} の日の出は 4〜7 時ごろ（季節で変わる）。暗いうちはヘッドランプが必要。山では「早出・早着」が基本。</p>`));
    // 遊び方・天気・ハプニング
    body.appendChild(section('遊び方',
      seg('play', (Object.keys(PLAY_MODES) as PlayMode[]).map((k) => [k, PLAY_MODES[k].label]), plan.play, (v) => { plan.play = v; }),
      `<p class="note">${esc(PLAY_MODES[plan.play].note)}</p>`));
    const wx = document.createElement('select');
    wx.innerHTML = `<option value="auto">季節の天気（予報どおりに変わる）</option>` + (Object.keys(WEATHER) as WeatherKind[]).map((k) => `<option value="${k}"${plan.weather === k ? ' selected' : ''}>最初から${WEATHER[k].label}</option>`).join('');
    wx.value = plan.weather;
    wx.addEventListener('change', () => { plan.weather = wx.value as WeatherKind | 'auto'; });
    body.appendChild(section('天気', wx));
    body.appendChild(section('ハプニング（地震・落石・クマなど）', seg('hz', [[0, 'なし'], [1, 'ふつう'], [2, '多い']], plan.hazard, (v) => { plan.hazard = v as 0 | 1 | 2; })));
  }

  // ---- パッキング
  function renderPack() {
    packBody.innerHTML = '';
    const top = document.createElement('div');
    top.className = 'planSec';
    top.innerHTML = '<h2>ザックの大きさ</h2>';
    top.appendChild(seg('pack', PACKS.map((p) => [p.liters, `${p.liters} L`] as [number, string]), plan.pack, (v) => { plan.pack = v; packTouched = true; }));
    const reset = document.createElement('button');
    reset.textContent = `おすすめに戻す（${SEASONS[plan.season].label.replace(/（.*/, '')}・${STAY_LABEL[plan.stay]}${plan.nights ? `${plan.nights}泊` : ''}）`;
    reset.style.marginTop = '8px';
    reset.addEventListener('click', () => { resetPacking(); renderPack(); });
    top.appendChild(reset);
    packBody.appendChild(top);
    const cats: ItemCat[] = ['食料・水', '服装', '安全', '冬・雪', '泊まり', '小物'];
    for (const cat of cats) {
      const sec = document.createElement('div');
      sec.className = 'planSec';
      sec.innerHTML = `<h2>${cat}</h2>`;
      for (const it of ITEMS.filter((i) => i.cat === cat)) {
        const n = plan.packing[it.id] ?? 0;
        const row = document.createElement('div');
        row.className = 'item';
        const kg = it.kg * (n || (it.unit ? it.step ?? 1 : 1));
        row.innerHTML = `<div class="nm"><b>${esc(it.name)}</b><small>${esc(it.note)}</small></div><span class="wt">${kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(1)} kg`}</span>`;
        if (it.unit) {
          const st = document.createElement('div');
          st.className = 'step';
          const minus = document.createElement('button'), plus = document.createElement('button'), v = document.createElement('span');
          minus.textContent = '−'; plus.textContent = '+';
          v.textContent = `${n}${it.unit}`;
          const stp = it.step ?? 1;
          minus.addEventListener('click', () => { plan.packing[it.id] = Math.max(0, Math.round((n - stp) * 10) / 10); packTouched = true; renderPack(); });
          plus.addEventListener('click', () => { plan.packing[it.id] = Math.min(it.max ?? 99, Math.round((n + stp) * 10) / 10); packTouched = true; renderPack(); });
          st.append(minus, v, plus);
          row.appendChild(st);
        } else {
          const c = document.createElement('button');
          c.className = `chk${n ? ' on' : ''}`;
          c.setAttribute('aria-label', it.name);
          c.addEventListener('click', () => { plan.packing[it.id] = n ? 0 : 1; packTouched = true; renderPack(); });
          row.appendChild(c);
        }
        sec.appendChild(row);
      }
      packBody.appendChild(sec);
    }
    renderMeter();
  }

  function renderMeter() {
    const f = opts.who().fit;
    const lim = packLimitFor(f.maxPackKg);
    // 実際に背負う重さ：良い道具なら軽く、赤ちゃんの分は足す
    const kg = Math.max(0, packingKg(plan.packing, plan.pack) - (f.packMinus ?? 0)) * (f.gearKgMul ?? 1) + (f.extraKg ?? 0);
    const L = packingLiters(plan.packing);
    const chk = packCheck(plan.packing, plan.pack, lim, kg);
    const warns: string[] = [];
    const p = plan.packing;
    if ((plan.season === 'spring' || plan.season === 'winter') && !(p.crampons && p.axe)) warns.push('雪の斜面にアイゼン・ピッケルがない');
    if (plan.season === 'winter' && !p.winterwear) warns.push('冬用アウターがないと凍える');
    if (!p.lamp) warns.push('ヘッドランプがない（暗くなると歩けない）');
    if (!p.rain) warns.push('レインウェアがない');
    if ((p.water ?? 0) < 1) warns.push('水が少ない');
    if (plan.stay === 'tent' && !p.tent) warns.push('テント泊なのにテントがない');
    if ((plan.stay === 'tent' || plan.stay === 'bivy') && !(p.sleeping || p.sleepingWinter)) warns.push('寝袋がない');
    if (plan.course === 'kiretto' && !p.helmet) warns.push('大キレットはヘルメット必携');
    if (f.extraKg) warns.push(`赤ちゃんの分 ${f.extraKg} kg を含む`);
    const kgPct = Math.min(100, (kg / lim.maxKg) * 100), lPct = Math.min(100, (L / plan.pack) * 100);
    const kgCol = kg > lim.maxKg ? 'var(--bad)' : kg > lim.recommendKg ? 'var(--warn)' : 'var(--good)';
    meter.innerHTML = `
      <div class="meter"><label>重さ</label><div class="track"><span style="width:${kgPct}%;background:${kgCol}"></span><i style="left:${(lim.recommendKg / lim.maxKg) * 100}%"></i></div><span class="v">${kg.toFixed(1)} kg</span></div>
      <div class="meter"><label>容量</label><div class="track"><span style="width:${lPct}%;background:${L > plan.pack ? 'var(--bad)' : 'var(--blue)'}"></span></div><span class="v">${L.toFixed(1)} / ${plan.pack} L</span></div>
      <div class="msg ${chk.level}">${esc(chk.msg)}${warns.length ? `<br><span class="msg warn">⚠ ${esc(warns.join('・'))}</span>` : ''}</div>`;
    (document.getElementById('goBtn') as HTMLButtonElement).disabled = !chk.ok;
  }

  document.getElementById('toPack')!.addEventListener('click', () => { renderPack(); opts.onScreen('pack'); });
  document.getElementById('goBtn')!.addEventListener('click', () => opts.onGo(structuredClone(plan)));

  return {
    get plan() { return plan; },
    set plan(p: Plan) { plan = p; },
    showPlan() { render(); opts.onScreen('plan'); },
    showPack() { renderPack(); opts.onScreen('pack'); },
    setTerrain(t) { terrain = t; routeCache.clear(); },
  };
}

export { courseStops };
