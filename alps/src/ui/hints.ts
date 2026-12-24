// はじめての人へのヒント（その場面に初めて来たときに一度だけ、小さなカードで出す）
//   見たものはブラウザに覚えておく。メニューから「出さない」「もう一度最初から」にできる。
import type { GameEvent, GameState } from '../sim/state.ts';
import { thirstPct, ENERGY_MAX } from '../sim/physio.ts';
import { has } from '../sim/gear.ts';
import { noKeys } from '../i18n/keys.ts';
import { comfort } from './comfort.ts';

interface HintDef {
  id: string;
  icon: string;
  title: string;
  /** HTML（短く） */
  text: string;
  /** 光らせるボタン */
  at?: string;
  /** 山の中で、この条件になったら出す（t は山行を始めてからの実時間・秒。w はそのうち歩いていた秒数） */
  when?: (s: GameState, t: number, w: number) => boolean;
  /** できごとやほかの札が出ていないときだけ出す。出してすぐできごとが起きたら引っこめて、あとで出し直す */
  quiet?: boolean;
}

// 指で操作する端末か。(pointer: coarse) が立たない環境（一部の WebView など）もあるので、マウスのない画面（hover: none）で
// 指を使えるものも含める（スマホでヒントが「WASD・Space」と言っていた。指示書 18-9）
const touch = typeof matchMedia !== 'undefined' && (matchMedia('(pointer: coarse)').matches
  || (matchMedia('(hover: none)').matches && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0));

export const HINTS: HintDef[] = [
  {
    id: 'walk', icon: '🥾', title: '歩き方', at: 'aAuto',
    text: touch
      ? '画面の左下を指でなぞると歩けます。<b>「▶ 自動で歩く」</b>を押すと、決めたルートを自分でたどります（小屋の前でも止まります）。'
      : '<b>WASD・矢印キー</b>で歩けます。<b>「▶ 自動で歩く」（Space）</b>を押すと、決めたルートを自分でたどります（小屋の前でも止まります）。',
    when: () => true,
  },
  {
    // ×1 は実際の歩く速さなので、うしろ 9 m からだと遅く見える。視点を選べることを、歩き始めに一度だけ知らせる
    id: 'cam', icon: '🎥', title: '歩きが遅く感じたら', at: 'aCam', quiet: true,
    text: '<b>「🎥 視点」</b>（Z キー）を押すと、カメラが近く低くなり、地面が速く流れて見えます。もう一度押すと元に戻ります。いつもは<b>「◎ 行動」</b>の中にあります。',
    when: (_s, _t, w) => comfort.cam === 'back' && w > 3,
  },
  {
    id: 'vitals', icon: '❤', title: '体のようす', at: 'vitals',
    text: '左上の 6 本は <b>体力・息・疲れ・水・食べ物・体温</b>。息が上がったら「🚶」でペースを落とし、疲れたら「🪑 休憩」。水と行動食はこまめに。',
    when: (_s, t) => t > 30,
  },
  {
    id: 'scale', icon: '⏩', title: '時間の早さ', at: 'btnScale',
    text: '右上の <b>「×10」</b>で、山の時間の進み方を変えられます。事故・クマ・困っている人・ご来光などの<b>できごとのあいだは自動で ×1</b> になり、終わると元の早さに戻ります。',
    when: (_s, t) => t > 75,
  },
  {
    id: 'map', icon: '🗺', title: '地図と記録', at: 'mini',
    text: '小さな地図を押すと、大きな地図・ルート・時間が見られます。<b>☰ メニュー</b>には、できごとの記録・画質・音の設定があります。',
    when: (_s, t) => t > 140,
  },
  {
    id: 'hut', icon: '🏠', title: '山小屋', at: 'aHut',
    text: '<b>「🏠 小屋」</b>で泊まる・水や食べ物を買う・休むができます。山の天気は午後に崩れやすいので、<b>午後 2〜3 時には着いて泊まる</b>のが山のきまり。',
    when: (s) => !!s.atHut,
  },
  {
    id: 'helmet', icon: '🪖', title: 'ヘルメット', at: 'aHelmet',
    text: '落石の多い所・岩場です。ボタンで<b>帽子とヘルメットをかぶり替え</b>られます（K キー）。赤く光る所でかぶっていないと、落石のけがが重くなります。',
    when: (s) => !!s.zone && has(s.gear, 'helmet'),
  },
  {
    id: 'zone', icon: '⚠', title: '危ない所', at: 'aGear',
    text: '岩場・鎖場では <b>🎒 持ち物 →「慎重に歩く」</b>（三点支持）にすると、遅くなるかわりに滑りにくくなります。',
    when: (s) => !!s.zone,
  },
  {
    id: 'offcourse', icon: '⛰', title: 'コース外', at: 'offc',
    text: '登山道を外れました。下の札に<b>むずかしさ（A〜E）と足りないもの</b>が出ます。急なほど滑落しやすく、高山植物も傷めます。登山道に戻りましょう。',
    when: (s) => !!s.off.view && !s.off.fell,
  },
  {
    id: 'drink', icon: '💧', title: 'のどが渇いた', at: 'aDrink',
    text: '水分が減っています。<b>「💧 飲む」</b>で水を飲もう。足りなくなったら水場や小屋で補給（小屋の水は有料のことが多い）。',
    when: (s) => thirstPct(s.player) > 1.4 && s.gear.n.water > 0,
  },
  {
    id: 'eat', icon: '🍙', title: 'おなかが空いた', at: 'aEat',
    text: 'エネルギーが減っています。<b>「🍙 食べる」</b>で行動食を。空っぽになると「シャリバテ」で急に歩けなくなります。',
    when: (s) => s.player.energy < ENERGY_MAX * 0.42,
  },
  {
    id: 'dark', icon: '🔦', title: '暗くなった',
    text: '暗いとヘッドランプが自動でつきます。<b>電池の残り</b>は 🎒 持ち物で。夜道は道に迷いやすく、滑りやすいので早めに小屋へ。',
    when: (s, t) => t > 5 && s.light < 0.25,
  },
  { id: 'photo', icon: '📷', title: '写真', at: 'aPhoto', text: '<b>「📷 撮る」</b>（B キー）で写真が撮れます。山頂では山頂標柱と一緒に。撮った写真は登山手帳のアルバムに残ります。' },
  { id: 'animal', icon: '🐻', title: '動物に会った', at: 'repel', text: 'クマ・サル・イノシシが近いと、下に<b>追い払う道具</b>のボタンが出ます。目を離さずに、ゆっくり離れるのが基本。熊鈴をつけると出会いにくくなります。' },
  { id: 'slide', icon: '🧗', title: '滑ったら', text: '滑落のときは、針が<b>緑の幅に入った瞬間に「止める！」</b>（Space）。慎重に歩く・ストック・アイゼンで滑りにくくなります。' },
  // 山の外
  { id: 'career', icon: '🏅', title: '登山家レベル', text: '歩くと経験値がたまって<b>レベル</b>が上がり、難しいコース・スキル・コネ・お店の品が増えます。<b>📖 登山手帳</b>で勲章や記録を見られます。' },
];

const KEY = 'alps-hints';
/** 自分で消える長さと、教えたボタンを押してから消えるまでの長さ（秒） */
const READ = 22, DONE = 5;

export interface Hints {
  /** 山の中で毎フレーム（止まっているあいだは呼ばない） */
  update(s: GameState, dt: number): void;
  event(e: GameEvent): void;
  /** 山の外の画面（結果など） */
  screen(id: 'end'): void;
  /** 山行を始めた */
  start(): void;
  hide(): void;
  on(): boolean;
  setOn(v: boolean): void;
  /** もう一度最初から */
  reset(): void;
  /** チュートリアルで教えたもの・もう自分で使ったものは、出さない（出ていれば、少しあとに消す） */
  markSeen(ids: string[]): void;
}

export function createHints(): Hints {
  let saved: { off?: boolean; seen: string[] } = { seen: [] };
  try { saved = { seen: [], ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* 読めなくてもよい */ }
  const seen = new Set(saved.seen);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ off: saved.off, seen: [...seen] })); } catch { /* 保存できない */ } };
  const queue: string[] = [];
  let shown: string | null = null, shownT = 0, tripT = 0, walkT = 0, gap = 0, sliding = false;
  /** できごと（×1 に留めているあいだ）や、画面のまん中に出る札・知らせがあるか */
  const busy = (s: GameState) => !!s.held || !!s.slowReason || !!document.querySelector('#banner.on, #help:not(.hidden), #repel:not(.hidden), #bearCard:not(.hidden)');

  const card = document.createElement('aside');
  card.id = 'hint';
  card.className = 'hidden';
  card.setAttribute('role', 'status');
  card.innerHTML = `<div class="hIcon"></div><div class="hBody"><b class="hTitle"></b><p class="hText"></p>
    <div class="hBtns"><button class="hOk">わかった</button><button class="hOff">ヒントを出さない</button></div></div>`;
  document.body.appendChild(card);
  const glowOff = () => document.querySelectorAll('.hintAt').forEach((el) => el.classList.remove('hintAt'));
  const hide = () => {
    card.classList.add('hidden');
    glowOff();
    shown = null;
    gap = 4;
  };
  card.querySelector('.hOk')!.addEventListener('click', hide);
  card.querySelector('.hOff')!.addEventListener('click', () => { saved.off = true; save(); hide(); queue.length = 0; });

  /**
   * 縦向きのスマホでは、カードを「次の目的地まで」の案内（#goal）のすぐ下に置く（同じ高さに重なって案内を隠していた。指示書 18-9）
   */
  function placeCard() {
    card.style.top = '';
    card.style.bottom = '';
    // 終わりの画面は、下に「同じ計画でもう一度」などのボタンが並ぶ。カードは上に出して、ボタンを隠さない
    if (card.classList.contains('out') && !document.getElementById('end')?.classList.contains('hidden')) {
      card.style.top = 'calc(var(--st) + 12px)';
      card.style.bottom = 'auto';
      return;
    }
    if (card.classList.contains('out') || !matchMedia('(orientation: portrait) and (max-width: 600px)').matches) return;
    const g = document.getElementById('goal');
    if (!g || g.classList.contains('hidden')) return;
    const r = g.getBoundingClientRect();
    if (r.height > 0 && r.bottom > 0) card.style.top = `${Math.round(r.bottom + 8)}px`;
  }

  function show(id: string, out = false) {
    const h = HINTS.find((q) => q.id === id);
    if (!h) return;
    seen.add(id);
    save();
    shown = id;
    shownT = 0;
    (card.querySelector('.hIcon') as HTMLElement).textContent = h.icon;
    (card.querySelector('.hTitle') as HTMLElement).textContent = h.title;
    (card.querySelector('.hText') as HTMLElement).innerHTML = touch ? noKeys(h.text) : h.text;
    card.classList.toggle('out', out);
    card.classList.remove('hidden');
    placeCard();
    glowOff();
    if (h.at) document.getElementById(h.at)?.classList.add('hintAt');
  }
  const want = (id: string) => !saved.off && !seen.has(id) && !queue.includes(id) && shown !== id;

  return {
    update(s, dt) {
      tripT += dt;
      if (s.player.moving) walkT += dt;
      // 滑落のあいだは出さない（止めるボタンの邪魔をしない）。止まったあとに滑落のヒント
      if (s.player.mode === 'slide') { sliding = true; if (shown) hide(); return; }
      if (sliding) { sliding = false; if (want('slide')) queue.unshift('slide'); }
      if (shown) {
        shownT += dt;
        // 読む前にできごとが起きたら、引っこめる（まだ見ていないことにして、静かになったら出し直す）
        if ((s.held || s.slowReason) && HINTS.find((q) => q.id === shown)?.quiet) {
          if (shownT < 5) { seen.delete(shown); save(); }
          hide();
          return;
        }
        // 読む時間をとって、しばらくしたら自分で消える
        if (shownT > READ) hide();
        return;
      }
      if (saved.off) return;
      // 地震・転倒・できごとのすぐあとは、新しいヒントを出さない（画面が混み合わないように）
      if (s.quake || s.player.mode === 'down' || s.calm > 0) return;
      if (gap > 0) { gap -= dt; return; }
      const b = busy(s);
      for (const h of HINTS) if (h.when && want(h.id) && !(h.quiet && b) && h.when(s, tripT, walkT)) queue.push(h.id);
      // 出す順は、条件がそろった順（同時なら一覧の順）
      const id = queue.shift(), h = HINTS.find((q) => q.id === id);
      // 順番を待つあいだにできごとが起きた・もう視点を選んだときは、出さない（条件がそろえば、また並ぶ）
      if (h?.quiet && (b || !h.when?.(s, tripT, walkT))) return;
      if (id && !seen.has(id)) show(id);
    },
    event(e) {
      if (e.type === 'summit' && want('photo')) queue.push('photo');
      else if (e.type === 'animal' && e.what === 'seen' && e.kind !== 'raicho' && want('animal')) queue.push('animal');
    },
    screen(id) {
      if (id === 'end' && want('career')) {
        gap = 0;
        show('career', true);
        // 山の外では毎フレームの処理がないので、時間で消す
        setTimeout(() => { if (shown === 'career') hide(); }, 20000);
      }
    },
    // 出発してすぐは景色を見てもらい、最初は「歩き方」から
    start() { tripT = 0; walkT = 0; queue.length = 0; sliding = false; if (shown) hide(); gap = 1.5; },
    hide() { if (shown) hide(); },
    on: () => !saved.off,
    setOn(v) { saved.off = !v; save(); if (!v && shown) hide(); },
    reset() { seen.clear(); saved.off = false; save(); },
    markSeen(ids) { for (const id of ids) seen.add(id); save(); if (shown && ids.includes(shown)) shownT = Math.max(shownT, READ - DONE); },
  };
}
