// 鳥の声の聞き分け（sim/birdsong.ts）の画面。声がすると小さなボタンが出て、押すと 4 つから選ぶ。当てると図鑑に載る
import { pickSinger, SONGS, songLength, type Singer } from '../sim/birdsong.ts';
import { noteText, observe, speciesById, type ZukanSave, ctxOf } from '../sim/zukan.ts';
import { say } from '../sim/log.ts';
import type { GameState } from '../sim/state.ts';
import { sideOf } from './cues.ts';

export function createBirdQuiz(o: { zukan: () => ZukanSave; commit: () => void; sing: (id: string, x: number, y: number, z: number) => void; soundOff: () => boolean }) {
  const chip = document.getElementById('songChip')!, box = document.getElementById('song')!, title = document.getElementById('songTitle')!, btns = document.getElementById('songBtns')!;
  let cur: Singer | null = null, life = 0, next = 25, again = 0, open = false, miss = 0, of: GameState | null = null, side = '';
  const known = (id: string) => !!o.zukan().e[id];
  const hide = () => { open = false; cur = null; chip.classList.add('hidden'); box.classList.add('hidden'); };
  const sing = () => { if (cur) o.sing(cur.id, cur.x, cur.y, cur.z); };
  const button = (text: string, f: () => void, small = '') => { const b = document.createElement('button'); b.textContent = text; if (small) { const q = document.createElement('small'); q.textContent = small; b.append(q); } b.addEventListener('click', f); btns.append(b); return b; };
  const head = (a: string, b = '') => { title.innerHTML = ''; const x = document.createElement('b'); x.textContent = a; title.append(x); if (b) { const y = document.createElement('p'); y.textContent = b; title.append(y); } };

  function ask(s: GameState) {
    if (!cur) return;
    const c = cur;
    open = true;
    chip.classList.add('hidden'); box.classList.remove('hidden');
    btns.innerHTML = '';
    // 音を切っている人には、聞きなし（声を言葉にしたもの）で出す
    head(`👂 ${side}から聞こえる声は？`, o.soundOff() ? `「${SONGS[c.id].kiki}」` : miss ? 'ちがう鳥のようです。もう一度聞いてみましょう' : '');
    for (const id of c.choices) button(speciesById(id)!.name, () => answer(s, id));
    if (!o.soundOff()) { button('🔁 もう一度聞く', sing).className = 'sub'; button('聞きなしを見る', () => head(`👂 ${side}から聞こえる声は？`, `「${SONGS[c.id].kiki}」`)).className = 'sub'; }
    button('やめる', hide).className = 'sub';
  }
  function answer(s: GameState, id: string) {
    if (!cur) return;
    const c = cur, q = SONGS[c.id];
    if (id !== c.id && miss++ < 1) { c.choices = c.choices.filter((k) => k !== id); sing(); ask(s); return; }
    btns.innerHTML = '';
    if (id === c.id) {
      const seen = observe(o.zukan(), c.id, { ...ctxOf(s), how: 'listen' });
      s.player.mental = Math.min(100, s.player.mental + (seen.first ? 4 : 1));
      if (seen.first) say(s, noteText({ id: c.id, seen, sp: c.sp, how: 'listen' }), 'good', 0);
      o.commit();
      head(`⭕ ${c.sp.name}「${q.kiki}」`, `${seen.first ? '図鑑に載りました。' : ''}${c.sp.note}`);
    } else head(`声の主は ${c.sp.name}「${q.kiki}」`, 'また聞こえたら、聞き分けてみましょう。');
    button('閉じる', hide);
  }
  chip.addEventListener('click', () => { if (of && cur) { miss = 0; ask(of); } });

  return {
    /** 答えているあいだは、山の時間を止める */
    open: (s: GameState) => open && of === s,
    /** 確かめ用：すぐに鳴かせる */
    force(s: GameState, id?: string) { of = s; let r: Singer | null = null; for (let i = 0; i < 400 && !(r && (!id || r.id === id)); i++) r = pickSinger(s, Math.random, known); if (r) start(s, r, 0); return r?.id ?? null; },
    /** 毎フレーム。busy：ほかの大事な知らせや場面があるとき */
    step(s: GameState, dt: number, yaw: number, busy: boolean) {
      if (of !== s) { of = s; hide(); next = 25; }
      if (cur) {
        life -= dt; again -= dt;
        if (life <= 0 || busy) { hide(); return; }
        if (again <= 0) { again = songLength(cur.id) + 3.5; sing(); }
        return;
      }
      next -= dt;
      if (next > 0 || busy) return;
      next = 20;
      const r = pickSinger(s, Math.random, known);
      if (r && !(known(r.id) && Math.random() < 0.5)) start(s, r, yaw);
    },
  };
  function start(s: GameState, r: Singer, yaw: number) {
    cur = r; life = 24; again = 0; miss = 0; next = 80 + Math.random() * 80;
    side = sideOf(r.x - s.player.x, r.z - s.player.z, yaw);
    chip.innerHTML = `<b>♪ 鳥の声</b><small>${side}・聞き分ける</small>`;
    chip.classList.remove('hidden');
  }
}
