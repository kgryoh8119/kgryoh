// 主人公を選ぶ画面と、山を下りたあとの成長（能力ポイント・お金・道具）。記録はブラウザに保存する
import {
  CHARAS, SKILL_LABEL, UPGRADES, UPGRADE_MAX, SHOP, charaById, charaSave, effectiveFitness, emptySave, unlocked,
  buyUpgrade, buyShop, type CharaDef, type SaveData, type Skill,
} from '../sim/chara.ts';
import { clamp } from '../sim/noise.ts';
import { markLocalChanged } from './cloud.ts';

const KEY = 'alps-save-v1';

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as SaveData;
      if (d && d.v === 1 && d.charas) return d;
    }
  } catch { /* 保存できない環境 */ }
  return emptySave();
}

export function storeSave(sv: SaveData) {
  try { localStorage.setItem(KEY, JSON.stringify(sv)); } catch { /* 保存できない環境 */ }
  // アカウントへの保存（あれば）に知らせる
  markLocalChanged();
}

const yen = (n: number) => `${Math.round(n).toLocaleString()} 円`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 能力を 0〜100 の棒にする（比べやすい目安） */
function stats(c: CharaDef, sv: SaveData) {
  const f = effectiveFitness(c, sv.charas[c.id] ?? null);
  const kg = f.bodyKg ?? 65;
  // 登りの力：体重 1 kg あたりの最大の力
  const climb = clamp(((f.maxW / kg) - 8) / 14 * 100, 3, 100);
  const stam = clamp((f.fatigueKJ - 110) / 160 * 100, 3, 100);
  const speed = clamp(((f.speedMul ?? 1) - 0.8) / 0.4 * 100, 3, 100);
  const load = clamp(((f.maxPackKg ?? 25) / (f.loadMul ?? 1) - 6) / 60 * 100, 3, 100);
  const cold = clamp((1.4 - (f.coldMul ?? 1)) / 0.65 * 100 * Math.min(1.15, Math.pow(kg / 65, 0.25)), 3, 100);
  const foot = clamp((1.4 - (f.slipMul ?? 1)) / 0.8 * 100, 3, 100);
  const mind = clamp((1.6 - (f.mentalMul ?? 1)) / 1.2 * 100, 3, 100);
  return [
    ['登りの力', climb], ['持久力', stam], ['足の速さ', speed], ['背負う力', load], ['寒さに強い', cold], ['足運び', foot], ['心の強さ', mind],
  ] as [string, number][];
}

export interface CharaUi {
  /** 選んでいる主人公 */
  current(): CharaDef;
  save(): SaveData;
  show(): void;
  /** 保存し直す（山行のあと） */
  commit(): void;
}

export function createCharaUi(o: { onGo: () => void }): CharaUi {
  const sv = loadSave();
  let cur = charaById(sv.last ?? 'salaryman');
  if (!unlocked(sv, cur)) cur = CHARAS[0];
  const body = document.getElementById('charaBody')!;
  const go = document.getElementById('charaGo') as HTMLButtonElement;
  go.addEventListener('click', () => { sv.last = cur.id; storeSave(sv); o.onGo(); });

  function render(jump = false) {
    const cs = charaSave(sv, cur);
    const lockedN = CHARAS.filter((c) => !unlocked(sv, c)).length;
    // 描き直しても読んでいた位置を保つ
    const keep = [body.scrollTop, body.querySelector('.chList')?.scrollTop ?? 0, body.querySelector('.chSide')?.scrollTop ?? 0];
    body.innerHTML = '';
    const list = document.createElement('div');
    list.className = 'chList';
    const side = document.createElement('div');
    side.className = 'chSide';
    body.append(list, side);
    const grid = document.createElement('div');
    grid.className = 'charas';
    for (const c of CHARAS) {
      const b = document.createElement('button');
      const lock = !unlocked(sv, c);
      b.className = `ch${c.id === cur.id ? ' on' : ''}${lock ? ' lock' : ''}`;
      b.innerHTML = `<span class="ic">${c.icon}</span><b>${esc(c.name)}</b><small>${lock ? `山を ${c.unlockClears} 回下りると解放` : esc(c.catch)}</small>`;
      b.addEventListener('click', () => {
        if (lock) return;
        cur = c;
        sv.last = c.id;
        storeSave(sv);
        render(true);
      });
      grid.appendChild(b);
    }
    list.appendChild(grid);
    if (lockedN) {
      const n = document.createElement('p');
      n.className = 'msg';
      n.style.cssText = 'font-size:12px;color:var(--sub);margin:8px 2px 0';
      n.textContent = `山を下りるたびに、新しい主人公が加わります（あと ${lockedN} 人）。これまでの下山：${sv.clears} 回`;
      list.appendChild(n);
    }

    const d = document.createElement('div');
    d.className = 'chDetail';
    const f = effectiveFitness(cur, cs);
    d.innerHTML = `
      <h2>${cur.icon} ${esc(cur.name)}</h2>
      <div class="who">${cur.sex}・${cur.age} 歳・${cur.heightCm} cm・${cur.weightKg} kg${cur.injury ? '・足を骨折（固定済み）' : ''}</div>
      <p>${esc(cur.desc)}</p>
      ${stats(cur, sv).map(([k, v]) => `<div class="stat"><span>${k}</span><div class="track"><span style="width:${v.toFixed(0)}%"></span></div><span class="v">${Math.round(v)}</span></div>`).join('')}
      <div class="skills">${cur.skills.map((s: Skill) => `<span>${esc(SKILL_LABEL[s])}</span>`).join('')}${f.maxPackKg ? `<span>背負える上限 ${Math.round(f.maxPackKg)} kg</span>` : ''}</div>
      <div class="wallet"><span>所持金 <b>${yen(cs.money)}</b></span><span>能力ポイント <b>${cs.points}</b></span><span>下山 ${cs.clears} 回</span></div>`;
    // 能力を上げる
    const g = document.createElement('div');
    g.className = 'grow';
    g.innerHTML = '<div style="grid-column:1/-1;font-size:13px;color:var(--sub);margin-top:6px">能力を上げる（ポイント 1 で 1 段）</div>';
    for (const u of UPGRADES) {
      const lv = cs.up[u.id] ?? 0;
      const l = document.createElement('div');
      l.innerHTML = `${u.name} <span class="pips">${'●'.repeat(lv)}${'○'.repeat(UPGRADE_MAX - lv)}</span><small>${esc(u.note)}</small>`;
      const b = document.createElement('button');
      b.textContent = lv >= UPGRADE_MAX ? '最大' : '上げる';
      b.disabled = lv >= UPGRADE_MAX || cs.points < 1;
      b.addEventListener('click', () => { if (buyUpgrade(sv, cur, u.id)) { storeSave(sv); render(); } });
      g.append(l, b);
    }
    const h = document.createElement('div');
    h.style.cssText = 'grid-column:1/-1;font-size:13px;color:var(--sub);margin-top:10px';
    h.textContent = '道具を買う（この人の所持金から）';
    g.appendChild(h);
    for (const it of SHOP) {
      const own = it.id !== 'insurance' && cs.owned.includes(it.id);
      const n = it.id === 'insurance' ? cs.owned.filter((x) => x === 'insurance').length : 0;
      const l = document.createElement('div');
      l.innerHTML = `${esc(it.name)}${n ? `（${n} 回分）` : ''}<small>${esc(it.note)}・${yen(it.price)}</small>`;
      const b = document.createElement('button');
      b.textContent = own ? '持っている' : '買う';
      b.disabled = own || cs.money < it.price;
      b.addEventListener('click', () => { if (buyShop(sv, cur, it.id)) { storeSave(sv); render(); } });
      g.append(l, b);
    }
    d.appendChild(g);
    side.appendChild(d);
    go.textContent = `${cur.name}で山行を計画する`;
    body.scrollTop = keep[0];
    list.scrollTop = keep[1];
    side.scrollTop = jump ? 0 : keep[2];
    // 縦画面では選んだ人の説明まで送る
    if (jump && getComputedStyle(body).flexDirection !== 'row') d.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return {
    current: () => cur,
    save: () => sv,
    show() { render(); },
    commit() { storeSave(sv); },
  };
}
