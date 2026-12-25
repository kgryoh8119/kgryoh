// 確認モードの「メモと根拠」のパネル：近くの物の根拠と確かさを出し、実物と違う所をひとことで残す
import { evidenceNear, groundEvidence, SOURCES, SURE_LABEL, type SourceId } from '../sim/evidence.ts';
import { bearing, dirName, exportNotes, loadNotes, NOTE_KINDS, saveNotes, type FieldNote, type NoteKind } from '../sim/fieldnotes.ts';
import type { Terrain } from '../sim/terrain.ts';
import { tr } from '../i18n/index.ts';
import { downloadFile } from './backup.ts';

export interface NoteView { focus: { x: number; y: number; z: number }; yaw: number; pitch: number; dist: number }
interface Opts {
  now(): { t: Terrain; view: NoteView; spot: string; season: string; on?: { month: number; day: number }; hour: number } | null;
  go(n: FieldNote): void;
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const from = (ids: SourceId[]) => ids.map((k) => { const s = SOURCES[k]; return s.url ? `<a href="${s.url}" target="_blank" rel="noopener">${esc(s.label)}</a>` : `<span>${esc(s.label)}</span>`; }).join(' ');

export function createCheckNotes(el: HTMLElement, o: Opts) {
  let notes = loadNotes(), kind: NoteKind = NOTE_KINDS[0], draft = '', msg = '';
  const close = () => { el.classList.add('hidden'); (document.activeElement as HTMLElement | null)?.blur(); };
  function add() {
    const c = o.now();
    if (!c) return;
    const { t, view } = c, f = view.focus, m = t.meta;
    let near = t.places[0], d = Infinity;
    for (const p of t.places) { const q = Math.hypot(p.x - f.x, p.z - f.z); if (q < d) { d = q; near = p; } }
    const now = new Date();
    const n: FieldNote = {
      id: now.getTime(), region: t.region.id, regionName: t.region.name, spot: c.spot, near: near.name, nearM: Math.round(d / 5) * 5,
      lat: m.latN - f.z / m.mLat, lon: m.lonW + f.x / m.mLon, alt: f.y, focus: { ...f }, yaw: view.yaw, pitch: view.pitch, dist: view.dist,
      season: c.season, ...(c.on ? { on: c.on } : {}), hour: c.hour, kind, text: draft.trim(), at: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    };
    const next = [...notes, n];
    notes = next;
    if (saveNotes(next)) { draft = ''; msg = 'メモを残しました'; } else msg = 'この端末には保存できませんでした。先に「まとめて書き出す」で控えを取ってください';
    render();
  }
  function render() {
    const c = o.now();
    if (!c) return close();
    const f = c.view.focus, ev = evidenceNear(c.t, f.x, f.z), g = groundEvidence(c.t, f.x, f.z), b = bearing(c.view.yaw);
    el.innerHTML = `<div class="cnBox"><div class="cnHead"><h2>📝 メモと根拠</h2><button class="icon" data-x aria-label="閉じる">✕</button></div>
      <h3>ここが実物と違う</h3>
      <p class="note">${`いま見ている所（${dirName(b)}向き・${Math.round(c.view.dist)} m 先）を、カメラの向きといっしょに残します。`}</p>
      <div class="cnKinds">${NOTE_KINDS.map((k) => `<button data-k="${k}" aria-pressed="${k === kind}" class="${k === kind ? 'on' : ''}">${k}</button>`).join('')}</div>
      <textarea rows="2" maxlength="400" aria-label="ひとこと"></textarea>
      <div class="btnRow"><button class="primary" data-add>メモを残す</button></div>
      <p class="note cnMsg" role="status">${esc(msg)}</p>
      ${notes.length ? `<h3>残したメモ <small>${notes.length} 件</small></h3><ul class="cnList">${notes.map((n) => `<li><div><b>${esc(n.kind)}</b> <span>${esc(n.near)}</span><br><span data-ja>${esc(n.text)}</span></div>
        <button data-go="${n.id}">見る</button><button data-del="${n.id}" aria-label="このメモを消す">🗑</button></li>`).join('')}</ul>
      <div class="btnRow"><button data-out>📄 まとめて書き出す</button><button data-copy>コピーする</button></div>` : ''}
      <h3>この近くの根拠</h3>
      <ul class="cnEv">${ev.map((e) => `<li><b>${esc(e.name)}</b> <em class="${e.sure}">${SURE_LABEL[e.sure]}</em><small>${Math.round(e.d)} m</small><p>${esc(e.text)}</p><div class="cnSrc">${from(e.from)}</div></li>`).join('')}
      <li><b>地形</b><p>${esc(g.text)}</p><div class="cnSrc">${from(g.from)}</div></li></ul></div>`;
    const q = <T extends HTMLElement>(s: string) => el.querySelector(s) as T | null, ta = q<HTMLTextAreaElement>('textarea')!;
    ta.value = draft;
    ta.placeholder = tr('ひとこと（例：手すりは右側だけ）');
    ta.addEventListener('input', () => { draft = ta.value; });
    q('[data-x]')!.addEventListener('click', close);
    q('[data-add]')!.addEventListener('click', add);
    el.querySelectorAll<HTMLElement>('[data-k]').forEach((x) => x.addEventListener('click', () => {
      kind = x.dataset.k as NoteKind;
      el.querySelectorAll<HTMLElement>('[data-k]').forEach((y) => { const on = y === x; y.classList.toggle('on', on); y.setAttribute('aria-pressed', String(on)); });
    }));
    el.querySelectorAll<HTMLElement>('[data-go]').forEach((x) => x.addEventListener('click', () => { const n = notes.find((k) => k.id === +x.dataset.go!); if (n) { close(); o.go(n); } }));
    // 消すのは 2 回押したとき
    el.querySelectorAll<HTMLElement>('[data-del]').forEach((x) => x.addEventListener('click', () => {
      if (!x.dataset.sure) { x.dataset.sure = '1'; x.textContent = '消す？'; return; }
      notes = notes.filter((k) => k.id !== +x.dataset.del!); saveNotes(notes); msg = ''; render();
    }));
    const say = (t: string) => { msg = t; q('.cnMsg')!.textContent = t; q('.cnMsg')!.scrollIntoView({ block: 'nearest' }); };
    q('[data-out]')?.addEventListener('click', async () => { const r = await downloadFile('alps-field-notes.txt', exportNotes(notes)); if (r !== 'declined') say(r === 'saved' ? 'メモを書き出しました' : '書き出せませんでした。「コピーする」を試してください'); });
    q('[data-copy]')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(exportNotes(notes)); say('コピーしました。このまま貼り付けて渡せます'); } catch { say('コピーできませんでした'); } });
  }
  return { open() { msg = ''; render(); el.classList.remove('hidden'); }, close, get isOpen() { return !el.classList.contains('hidden'); } };
}
