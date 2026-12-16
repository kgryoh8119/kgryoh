// 装備（パッキング）と出発地・天気を選ぶ画面
import { ITEMS, PACK, DEFAULT_LOADOUT, packKg, packLiters, packCheck, type ItemId } from '../sim/gear.ts';
import type { WeatherKind } from '../sim/weather.ts';

export interface PackChoice {
  items: ItemId[];
  start: string;
  weather: WeatherKind;
}

export interface Packing {
  open(): void;
  close(): void;
  ready(): void;
  readonly choice: PackChoice;
}

export function createPacking(onStart: (c: PackChoice) => void): Packing {
  const root = document.getElementById('packing')!;
  const list = document.getElementById('items')!;
  const btn = document.getElementById('startBtn') as HTMLButtonElement;
  const startSel = document.getElementById('startSel') as HTMLSelectElement;
  const weatherSel = document.getElementById('weatherSel') as HTMLSelectElement;
  const sel = new Set<ItemId>(DEFAULT_LOADOUT);
  let isReady = false;

  for (const it of ITEMS) {
    const row = document.createElement('label');
    row.className = 'item';
    row.innerHTML = `<input type="checkbox" /><span class="nm">${it.name}<span class="nt">${it.note}</span></span><span class="w">${it.kg.toFixed(2)}kg<br>${it.liters ? it.liters + 'L' : '外付け'}</span>`;
    const cb = row.querySelector('input')!;
    cb.checked = sel.has(it.id);
    row.classList.toggle('sel', cb.checked);
    cb.addEventListener('change', () => {
      if (cb.checked) sel.add(it.id);
      else sel.delete(it.id);
      row.classList.toggle('sel', cb.checked);
      refresh();
    });
    list.appendChild(row);
  }

  function refresh() {
    const kg = packKg(sel), L = packLiters(sel);
    const chk = packCheck(sel);
    (document.getElementById('kgBar') as HTMLElement).style.width = `${Math.min(100, (kg / PACK.maxKg) * 100)}%`;
    (document.getElementById('kgBar') as HTMLElement).style.background = kg > PACK.maxKg ? '#ff5a4a' : kg > PACK.recommendKg ? '#e8c547' : '#5cc07a';
    (document.getElementById('kgRec') as HTMLElement).style.left = `${(PACK.recommendKg / PACK.maxKg) * 100}%`;
    (document.getElementById('lBar') as HTMLElement).style.width = `${Math.min(100, (L / PACK.capacity) * 100)}%`;
    (document.getElementById('lBar') as HTMLElement).style.background = L > PACK.capacity ? '#ff5a4a' : '#7ea8e8';
    document.getElementById('kgTxt')!.textContent = `${kg.toFixed(1)} kg`;
    document.getElementById('lTxt')!.textContent = `${L.toFixed(1)}/${PACK.capacity} L`;
    const msg = document.getElementById('packMsg')!;
    const tips: string[] = [];
    if (!sel.has('helmet')) tips.push('ヘルメットなし：落石が頭に当たると致命的');
    if (!sel.has('axe')) tips.push('ピッケルなし：滑落を止めにくい');
    if (!sel.has('phone')) tips.push('スマホなし：救助を呼べない');
    msg.textContent = chk.msg + (tips.length ? '｜' + tips.join('｜') : '');
    msg.className = !chk.ok ? 'bad' : kg > PACK.recommendKg ? 'heavy' : '';
    btn.disabled = !isReady || !chk.ok;
    if (isReady) btn.textContent = chk.ok ? '出発する' : 'ザックを詰め直して';
  }
  refresh();

  btn.addEventListener('click', () => {
    if (btn.disabled) return;
    onStart(api.choice);
  });

  const api: Packing = {
    open() {
      root.classList.remove('hidden');
      refresh();
    },
    close() {
      root.classList.add('hidden');
    },
    ready() {
      isReady = true;
      refresh();
    },
    get choice(): PackChoice {
      return { items: [...sel], start: startSel.value, weather: weatherSel.value as WeatherKind };
    },
  };
  return api;
}
