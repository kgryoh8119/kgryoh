// 画面の表示：体の状態・周りの状況・記録・大きな知らせ・滑落停止のゲージ・ミニマップ
import type { GameState, GameEvent, LogEntry } from '../sim/state.ts';
import type { Terrain } from '../sim/terrain.ts';
import { has, packKg, packLiters, PACK } from '../sim/gear.ts';
import { WEATHER } from '../sim/weather.ts';
import { clockText } from '../sim/log.ts';
import { reliefImage } from '../sim/mapimage.ts';
import { hypothermiaLabel } from '../sim/body.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export interface Hud {
  show(on: boolean): void;
  update(s: GameState, dt: number): void;
  event(e: GameEvent, s: GameState): void;
  reset(s: GameState): void;
  toggleMap(): void;
}

export function createHud(): Hud {
  const panels = ['status', 'info', 'mapBox', 'log', 'test', 'keys'].map((id) => $(id));
  const bars = new Map<string, { el: HTMLElement; fill: HTMLElement; txt: HTMLElement }>();
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('#status .bar'))) {
    bars.set(el.dataset.k!, { el, fill: el.querySelector('i')!, txt: el.querySelector('span')! });
  }
  const chips = $('chips');
  const info = $('info');
  const logEl = $('log');
  const banner = $('banner');
  const flash = $('flash');
  const qte = $('qte'), qteTitle = $('qteTitle'), qteWin = $('qteWin'), qteNeedle = $('qteNeedle'), qteSub = $('qteSub');
  const map = $<HTMLCanvasElement>('map');
  const mapBox = $('mapBox');
  const mapNote = $('mapNote');
  const mctx = map.getContext('2d')!;
  let base: HTMLCanvasElement | null = null;
  let baseRev = -1;
  let baseTerrain: Terrain | null = null;
  let bannerT = 0;
  let flashA = 0;
  let slow = 0;
  let lastChips = '';

  const setBar = (k: string, frac: number, text: string, low: boolean) => {
    const b = bars.get(k)!;
    b.fill.style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
    b.txt.textContent = text;
    b.el.classList.toggle('low', low);
  };

  function addLog(e: LogEntry) {
    const d = document.createElement('div');
    d.className = e.level;
    d.innerHTML = `<span class="t">${clockText(e.clock)}</span>`;
    d.append(e.text);
    logEl.appendChild(d);
    while (logEl.childElementCount > 9) logEl.firstElementChild!.remove();
  }

  function buildBase(t: Terrain) {
    const img = reliefImage(t, 'surface');
    const c = document.createElement('canvas');
    c.width = img.w;
    c.height = img.h;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0);
    base = c;
    baseRev = t.rev;
    baseTerrain = t;
    map.width = img.w;
    map.height = img.h;
  }

  function drawMap(s: GameState) {
    const t = s.terrain;
    if (!base || baseTerrain !== t || baseRev !== t.rev) buildBase(t);
    const k = 1 / t.cell;
    mctx.drawImage(base!, 0, 0);
    const withMap = has(s.gear, 'map');
    if (withMap) {
      mctx.lineWidth = 2;
      for (const tr of t.trails) {
        mctx.strokeStyle = tr.id === 'yarisawa' ? '#6fb3ff' : '#ffe14d';
        mctx.beginPath();
        tr.pts.forEach((q, i) => (i ? mctx.lineTo(q.x * k, q.z * k) : mctx.moveTo(q.x * k, q.z * k)));
        mctx.stroke();
      }
      for (const pl of t.places) {
        mctx.fillStyle = pl.kind === 'hut' ? '#ff5a4a' : pl.kind === 'peak' ? '#ffd98a' : '#e8f0ff';
        mctx.fillRect(pl.x * k - 3, pl.z * k - 3, 6, 6);
      }
    }
    if (s.detour) {
      mctx.strokeStyle = '#ff8c1a';
      mctx.setLineDash([4, 3]);
      mctx.beginPath();
      s.detour.forEach((q, i) => (i ? mctx.lineTo(q.x * k, q.z * k) : mctx.moveTo(q.x * k, q.z * k)));
      mctx.stroke();
      mctx.setLineDash([]);
    }
    for (const c of s.collapses) {
      mctx.strokeStyle = '#ff2a1a';
      mctx.lineWidth = 3;
      const x = c.x * k, y = c.z * k;
      mctx.beginPath();
      mctx.moveTo(x - 6, y - 6); mctx.lineTo(x + 6, y + 6);
      mctx.moveTo(x + 6, y - 6); mctx.lineTo(x - 6, y + 6);
      mctx.stroke();
    }
    // 自分の位置と向き
    const p = s.player;
    const x = p.x * k, y = p.z * k;
    mctx.save();
    mctx.translate(x, y);
    mctx.rotate(-p.heading + Math.PI);
    mctx.fillStyle = '#fff';
    mctx.strokeStyle = '#c8322b';
    mctx.lineWidth = 2;
    mctx.beginPath();
    mctx.moveTo(0, -9); mctx.lineTo(6, 6); mctx.lineTo(0, 3); mctx.lineTo(-6, 6); mctx.closePath();
    mctx.fill();
    mctx.stroke();
    mctx.restore();
    mapNote.textContent = withMap ? '北が上。黄：縦走路 / 青：槍沢（エスケープ）' : '地図・コンパスがないので道がわからない';
  }

  function chipsFor(s: GameState): [string, string][] {
    const p = s.player;
    const c: [string, string][] = [];
    if (p.lost) c.push(['遭難', 'danger']);
    if (p.fracture === 1) c.push(['骨折', 'danger']);
    if (p.fracture === 2) c.push(['骨折（固定済み）', 'warn']);
    if (p.bleeding > 0) c.push([p.bleeding >= 0.1 ? '出血' : 'すり傷', p.bleeding >= 0.1 ? 'danger' : 'warn']);
    const hypo = hypothermiaLabel(p.core);
    if (hypo) c.push([hypo, 'danger']);
    if (p.core > 38.5) c.push(['熱がこもっている', 'warn']);
    if (p.wet > 0.3) c.push([`濡れ ${Math.round(p.wet * 100)}%`, 'warn']);
    if (p.stamina < 15) c.push(['ばてている', 'warn']);
    if (p.mental < 30) c.push(['パニック気味', 'warn']);
    if (p.wearDown) c.push(['防寒着', 'good']);
    if (p.wearRain) c.push(['レインウェア', 'good']);
    if (p.careful) c.push(['慎重', '']);
    if (p.hurry && p.moving) c.push(['急ぎ足', '']);
    if (p.mode === 'bivouac') c.push([has(s.gear, 'tent') ? 'テント泊' : 'ツェルトでビバーク', 'good']);
    if (p.mode === 'treat') c.push(['応急処置中', '']);
    if (s.rescue) c.push([`救助待ち ${Math.ceil(s.rescue.eta)} 秒`, 'good']);
    if (s.atHut) c.push(['小屋で休憩', 'good']);
    return c;
  }

  return {
    show(on) {
      for (const p of panels) p.classList.toggle('hidden', !on);
      if (!on) qte.classList.add('hidden');
    },
    reset(s) {
      logEl.innerHTML = '';
      for (const e of s.log.slice(-9)) addLog(e);
      banner.classList.remove('show');
      flashA = 0;
      lastChips = '';
      base = null;
    },
    toggleMap() {
      mapBox.classList.toggle('big');
    },
    event(e) {
      if (e.type === 'log') addLog(e.entry);
      else if (e.type === 'banner') {
        banner.textContent = e.text;
        banner.className = 'show ' + e.level;
        bannerT = e.dur;
      } else if (e.type === 'hit') {
        flashA = Math.min(0.95, Math.max(flashA, 0.25 + e.dmg / 30));
      }
    },
    update(s, dt) {
      const p = s.player;
      // ---- 数値
      setBar('hp', p.hp / 100, p.hp.toFixed(0), p.hp < 30);
      setBar('stamina', p.stamina / 100, p.stamina.toFixed(0), p.stamina < 15);
      setBar('core', (p.core - 30) / 9, `${p.core.toFixed(1)}℃`, p.core < 35);
      setBar('mental', p.mental / 100, p.mental.toFixed(0), p.mental < 30);

      // ---- 大きな知らせ・赤いフラッシュ・滑落停止
      if (bannerT > 0) {
        bannerT -= dt;
        if (bannerT <= 0) banner.classList.remove('show');
      }
      flashA = Math.max(0, flashA - dt * 1.4);
      const coldA = p.core < 34 ? 0.25 : 0;
      flash.style.opacity = String(Math.max(flashA, p.hp < 25 ? 0.18 + 0.1 * Math.sin(s.t * 6) : 0, coldA));
      flash.style.filter = flashA < coldA ? 'hue-rotate(200deg)' : '';

      const sl = p.mode === 'slide' ? p.slide : null;
      qte.classList.toggle('hidden', !sl);
      if (sl) {
        const q = sl.qte;
        qteTitle.textContent = q.tool === 'axe' ? '滑落！ SPACE でピッケルを打ち込め' : '滑落！ SPACE で岩をつかめ';
        qteWin.style.left = `${(q.center - q.width / 2) * 100}%`;
        qteWin.style.width = `${q.width * 100}%`;
        qteNeedle.style.left = `${q.needle * 100}%`;
        const sp = Math.hypot(sl.vx, sl.vz);
        qteSub.textContent = sl.arrest > 0
          ? `止めている… 速さ ${sp.toFixed(1)} m/s`
          : `針が緑に入った瞬間に押す｜速さ ${sp.toFixed(1)} m/s・滑った距離 ${sl.dist.toFixed(0)}m${q.cooldown > 0 ? '（体勢を立て直し中）' : ''}`;
        qte.classList.toggle('ok', sl.arrest > 0);
        qte.classList.toggle('miss', q.last === 'miss' && s.t - q.lastT < 0.3);
      }

      // ---- 文字の多い所は 1 秒に 6 回だけ
      slow -= dt;
      if (slow > 0) return;
      slow = 1 / 6;
      const kg = packKg(s.gear), L = packLiters(s.gear);
      $('packTxt').textContent = `${kg.toFixed(1)} kg（目安 ${PACK.recommendKg}kg）・${L.toFixed(0)}/${PACK.capacity} L`;
      const ch = chipsFor(s);
      const key = ch.map((c) => c.join(':')).join('|');
      if (key !== lastChips) {
        lastChips = key;
        chips.innerHTML = ch.map(([txt, cls]) => `<span class="chip ${cls}">${txt}</span>`).join('');
      }
      const e = s.env;
      const sig = Math.round(e.signal * 100);
      const row = (k: string, v: string) => `<div class="row"><span>${k}</span><b>${v}</b></div>`;
      const mode = {
        walk: p.moving ? `歩行 ${(p.speed / 4.5 * 3.6).toFixed(1)} km/h 相当` : '立ち止まっている',
        down: '倒れている', slide: '滑落中！', treat: '応急処置中', bivouac: 'ビバーク中',
        dead: '行動不能', goal: '到着', escaped: '下山', rescued: '救助',
      }[p.mode];
      info.innerHTML = [
        row('時刻', `${clockText(s.clock)}（経過 ${Math.floor(s.t / 60)}分${String(Math.floor(s.t % 60)).padStart(2, '0')}秒）`),
        row('天気', WEATHER[s.weather.kind].label),
        row('標高', `${p.y.toFixed(0)} m`),
        row('足もと', `${e.surfName}・傾斜 ${e.slopeDeg.toFixed(0)}°`),
        row('気温 / 体感', `${e.airC.toFixed(1)}℃ / ${e.feelC.toFixed(1)}℃`),
        row('風', `${e.wind.toFixed(1)} m/s`),
        row('携帯の電波', has(s.gear, 'phone') ? (sig >= 40 ? `${sig}%（通話可）` : `${sig}%（圏外）`) : '（持っていない）'),
        row('状態', mode),
        p.blocked ? `<div class="place" style="color:#ff9d8a">${p.blocked}</div>` : '',
        s.near ? `<div class="place">${s.near}</div>` : '',
      ].join('');
      $('autoBtn').classList.toggle('on', s.autoQuake);
      $('autoBtn').textContent = `地震の自動発生：${s.autoQuake ? 'オン' : 'オフ'}`;
      drawMap(s);
    },
  };
}
