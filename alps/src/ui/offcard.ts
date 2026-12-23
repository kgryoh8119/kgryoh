// コース外の足もとの札：むずかしさ（A〜E・ロープ要）と、足りない技術・装備。危ない所の手前では「それでも進む」を選べる
import type { GameState } from '../sim/state.ts';
import { GRADE_LABEL, TECH_LABEL, techOf, type TechId } from '../sim/offcourse.ts';

const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 崖の印：地図と同じ、くしの形 */
const COMB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 7h20M5.5 7v11M12 7v11M18.5 7v11" fill="none" stroke="currentColor" stroke-width="3.2"/></svg>';

export function createOffCard(go: () => void): { update(s: GameState): void } {
  const el = document.getElementById('offc')!, info = document.getElementById('offcInfo')!, btn = document.getElementById('offcGo') as HTMLButtonElement;
  btn.addEventListener('click', go);
  let key = '';
  return {
    update(s) {
      const o = s.off, walking = s.player.mode === 'walk';
      const v = walking ? o.ask?.view ?? o.view : null;
      const k = v ? `${o.ask?.level ?? 0}|${v.grade}|${v.deg}|${v.kind}|${v.risk}|${v.lack.join()}` : '';
      if (k === key) return;
      key = k;
      el.classList.toggle('hidden', !v);
      if (!v) return;
      el.classList.toggle('ask', !!o.ask);
      const g = `<i class="g${v.grade}">${v.grade === 'X' ? COMB : v.grade}</i>`;
      const head = o.ask ? (o.ask.level === 3 ? 'この先は崖です' : 'この先は危険です') : 'コース外';
      info.innerHTML = `${g}<div><b>${head}：${esc(GRADE_LABEL[v.grade])}${v.rope && v.grade !== 'E' ? '・ロープ要' : ''}</b>
        <span>${esc(v.kind)}・${v.deg}°・100 m で事故 ${v.risk >= 99 ? '99% 以上' : v.risk < 1 ? '1% 未満' : `約 ${v.risk}%`}</span>
        ${v.lack.length ? `<span class="lack">足りない：${esc(v.lack.join('・'))}</span>` : ''}</div>`;
      btn.classList.toggle('hidden', !o.ask);
      btn.innerHTML = `<b>それでも進む${touch ? '' : '（Y）'}</b><small>別の向きへ歩けば避けられます</small>`;
    },
  };
}

/** 「持ち物と体」に出す技術値とけが */
export function skillRows(s: GameState): [string, string][] {
  const t = techOf(s.player.fit, s.off.exp), h = s.player.hurt;
  const rows: [string, string][] = [['技術', (Object.keys(t) as TechId[]).map((k) => `${TECH_LABEL[k]} ${Math.round(t[k])}`).join('・')]];
  const hurt = [h && h.ankle > 0.05 ? `足首のねんざ（${h.ankle > 0.5 ? '重い' : '軽い'}）` : '', h && h.head > 0.05 ? `頭のけが（${h.head > 0.5 ? '重い' : '軽い'}）` : ''].filter(Boolean);
  if (hurt.length) rows.push(['けが', hurt.join('・')]);
  if (s.off.plants >= 1) rows.push(['傷めた高山植物', `約 ${Math.round(s.off.plants)} m`]);
  return rows;
}
