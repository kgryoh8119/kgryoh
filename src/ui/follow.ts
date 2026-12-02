// v106b：住民を追いかける（画面の左上の小さなカード）。中身は render/follow.ts（sim の住民から作る）。
// - 画面の人を押したときの紹介の「追いかける」か、表示メニューの「今日のだれか」から始める。Esc か「やめる」で終わる。
// - 経営の月が変わると住民の番号が付け直されるので、住民の呼び名（住まい・役割・建物の中の番号）で同じ人を探し直す。見つからなければ「引っ越した」として終える。
import type { GameState } from '../sim/index';
import { personKey, findPerson, type PersonKey } from '../sim/people';
import { followCard, pickToday, hm, type FollowCard } from '../render/follow';
import type { View } from '../render/scene';
import { W, TILE } from '../sim/index';

const esc = (t: string) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const ICON: Record<string, string> = { 未就学児: '🧒', 小学生: '🎒', 中学生: '🏫', 働く人: '💼', 家の大人: '🏠', 高齢者: '🍵' };

export class FollowUI {
  key: PersonKey | null = null; i = -1; private month = -1; private timer = 0; private last = ''; card: FollowCard | null = null;
  constructor(private view: View, private state: () => GameState, private toast: (m: string) => void) {}
  get on(): boolean { return this.i >= 0; }
  /** 住民 i を追いかける */
  start(i: number): void {
    const s = this.state(), k = personKey(s, i); if (!k) return;
    this.key = k; this.i = i; this.month = s.month; this.last = '';
    this.view.followCar = -1; this.view.followPerson = i; this.view.want.dist = Math.min(Math.max(this.view.want.dist, 70), 110); this.view.want.pitch = Math.min(Math.max(this.view.want.pitch, 0.55), 0.85);
    document.getElementById('followpick')?.remove(); document.getElementById('personcard')?.remove();
    this.tick(); if (!this.timer) this.timer = window.setInterval(() => this.tick(), 400);
  }
  stop(msg = '追いかけるのをやめました'): void {
    if (this.i < 0 && !this.timer) return;
    this.i = -1; this.key = null; this.card = null; this.view.followPerson = -1; window.clearInterval(this.timer); this.timer = 0;
    document.getElementById('followcard')?.remove(); if (msg) this.toast(msg);
  }
  /** 「今日のだれか」：種類ごとの候補から選ぶ小さな一覧 */
  pick(): void {
    document.getElementById('followpick')?.remove();
    const s = this.state(), { day } = this.view.dayInfo(), list = pickToday(s, day);
    const d = document.createElement('div'); d.id = 'followpick'; d.className = 'fw-pick';
    if (!list.length) { this.toast('まだ住民がいません'); return; }
    d.innerHTML = `<b>今日のだれかを追いかける</b><small>その人の 1 日を、カメラが追います（Esc でやめる）</small>${list.map(o => { const c = followCard(s, o.i, this.view.hour, this.view.dayInfo().holiday, day, t => this.view.placeName(t)); return c ? `<button class="btn small" data-fw="${o.i}">${esc(o.label)}：${esc(c.name)}さん（${c.age}歳）</button>` : ''; }).join('')}<button class="btn small" data-fw="x">閉じる</button>`;
    d.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('[data-fw]') as HTMLElement | null; if (!b) return; e.stopPropagation(); const v = b.dataset.fw!; d.remove(); if (v !== 'x') this.start(Number(v)); });
    document.body.appendChild(d);
  }
  /** 0.4 秒に 1 回：同じ人を探し直し、カードとカメラの行き先を合わせる */
  tick(): void {
    if (this.i < 0 || !this.key) return;
    const s = this.state();
    if (s.month !== this.month) { const j = findPerson(s, this.key); this.month = s.month; if (j < 0) { this.stop('追いかけていた人は、引っ越していきました'); return; } this.i = j; this.view.followPerson = j; }
    const { day, holiday } = this.view.dayInfo(), c = followCard(s, this.i, this.view.hour, holiday, day, t => this.view.placeName(t)); if (!c) { this.stop(''); return; }
    this.card = c; this.view.followMoving = c.now.moving; this.view.followAt.set((c.now.tile % W + 0.5) * TILE, 0, (Math.floor(c.now.tile / W) + 0.5) * TILE);
    this.render(c);
  }
  private render(c: FollowCard): void {
    let d = document.getElementById('followcard');
    if (!d) { d = document.createElement('div'); d.id = 'followcard'; d.className = 'fw-card'; d.setAttribute('role', 'region'); d.setAttribute('aria-label', '追いかけている住民'); d.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('[data-fwx]'); if (b) { e.stopPropagation(); this.stop(); } }); document.body.appendChild(d); }
    const h = this.view.hour, cur = c.steps.findIndex(x => h >= x.t0 && h < x.t1), seen = this.view.followSeen;
    const fam = c.family.length ? c.family.map(f => `${esc(f.name.split(' ')[1])}（${f.age}・${esc(f.role)}）`).join('、') : 'ひとり暮らし';
    const tl = c.steps.filter(x => x.kind !== 'stay' || x.t1 - x.t0 > 0.1 || c.steps.indexOf(x) === cur).map(x => { const k = c.steps.indexOf(x); return `<li class="${k === cur ? 'now' : k < cur ? 'past' : ''}"><time>${hm(x.t0)}</time>${esc(x.text)}</li>`; }).join('');
    const where = c.now.moving ? (seen ? '' : '<small class="fw-off">（画面の外を移動中。位置に印）</small>') : c.now.at === -2 ? '<small class="fw-off">（市外。カメラは市外へ出た所）</small>' : c.now.mode === 255 ? '<small class="fw-off">（建物の中。カメラは建物を映す）</small>' : '';
    const html = `<div class="fw-h"><span class="fw-ico" aria-hidden="true">${ICON[c.roleName] ?? '👤'}</span><div><b>${esc(c.name)}さん</b> <span>${c.age}歳・${esc(c.roleName)}</span><small>${esc(c.hh)}世帯｜家族：${fam}</small></div><button class="btn small" data-fwx="1" title="Esc でもやめられます">やめる</button></div>
      <p class="fw-job">${esc(c.job)}</p>
      <p class="fw-now"><b>いま ${hm(h)}</b> ${esc(c.now.text)}${where}</p>
      ${c.voices.map(v => `<p class="fw-say ${v.good ? 'good' : 'bad'}">「${esc(v.text)}」</p>`).join('')}
      <details class="fw-tl" open><summary>今日の予定（${c.holiday ? '休日' : '平日'}）</summary><ol>${tl}</ol></details>`;
    if (html === this.last) return; this.last = html; d.innerHTML = html;
    const now = d.querySelector('li.now') as HTMLElement | null; const ol = d.querySelector('ol'); if (now && ol) ol.scrollTop = Math.max(0, now.offsetTop - ol.offsetTop - 24);
  }
}
