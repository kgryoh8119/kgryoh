// チュートリアル：西穂高口駅 → 西穂山荘 → 西穂丸山 → 往復。歩きながら、画面の見方・操作・道具の使い方・
// 山で気をつけることを、手順ごとにカードで案内する。説明を読むあいだは山の時間を止め、操作はやってみるのを待つ。
// いつでも「とばす」「やめる」ができる。
import type { GameEvent, GameState } from '../sim/state.ts';
import type { Action } from '../sim/game.ts';
import type { SheetKind } from './hud.ts';
import { noKeys } from '../i18n/keys.ts';

const KEY = 'alps-tutorial';
export const TUTORIAL_COURSE = 'maruyama';

interface Ctx {
  /** この手順になってからの実時間（秒） */
  t: number;
  dist0: number;
  ev: Set<string>;
}

interface Step {
  id: string;
  title?: string;
  text?: string | ((s: GameState | null) => string);
  /** 光らせる部品（id） */
  at?: string[];
  /** カードを出す所（top：上・mid：真ん中） */
  pos?: 'top' | 'mid';
  /** 読むあいだ山の時間を止める */
  pause?: boolean;
  /** 「次へ」の文字（wait がない手順） */
  next?: string;
  /** もうひとつのボタン（押すと altTo の手順へ） */
  alt?: string;
  altTo?: string;
  /** この操作をしたら次へ */
  wait?: (s: GameState, c: Ctx) => boolean;
  /** この手順を始める条件（そろうまでカードを出さない） */
  when?: (s: GameState, c: Ctx) => boolean;
  /** 次へ進んだとき */
  done?: (s: GameState, c: Ctx) => void;
  /** カードを出さずに待つ */
  silent?: boolean;
}

// 指で操作する端末か（hints.ts と同じ判定。(pointer: coarse) が立たない環境もある）
const touch = typeof matchMedia !== 'undefined' && (matchMedia('(pointer: coarse)').matches
  || (matchMedia('(hover: none)').matches && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0));

export interface Tutorial {
  active(): boolean;
  /** 山の時間を止めているか */
  holds(): boolean;
  begin(): void;
  update(s: GameState, dt: number): void;
  event(e: GameEvent): void;
  /** 山行が終わった（結果の画面で締めのカード） */
  finish(mode: string): void;
  stop(): void;
  /** いまの手順（確認用） */
  step(): string;
  /** 救助の練習中（「救助を呼ぶ」を押してもヘリは来ない・山行も終わらない） */
  practiceRescue(): boolean;
  /** チュートリアルを終えたか・とばしたか */
  seen(): boolean;
  markSkipped(): void;
}

export function createTutorial(o: {
  act: (a: Action) => void;
  sheet: () => SheetKind | null;
  closeSheet: () => void;
  /** 演出・撮影のあいだはカードを隠す */
  busy: () => boolean;
  /** 終えた（とばした場合も）：ヒントのうち教えたものを出さないようにする */
  onDone: (completed: boolean) => void;
}): Tutorial {
  let on = false, idx = 0, shown = -1, quitAsk = 0;
  let lastSos = { ok: false, why: '' };
  let ctx: Ctx = { t: 0, dist0: 0, ev: new Set() };
  let cur: GameState | null = null;

  const STEPS: Step[] = [
    {
      id: 'welcome', title: '🎓 ようこそ！', pause: true, next: 'はじめる', pos: 'mid',
      text: 'ロープウェイの<b>西穂高口駅</b>から、西穂山荘を通って<b>西穂丸山（2,452 m）</b>まで歩き、ここへ戻ってきます（実際の時間で 10 分ほど。画面の「約49分」などは、山の中での時間です）。<br>画面の見方・操作・道具の使い方・山で気をつけることを、順に説明します。',
      when: (_s, c) => c.t > 0.6,
    },
    {
      id: 'top', title: '画面の上', pause: true, next: '次へ', at: ['top'], pos: 'mid',
      text: '左から <b>時刻・日付</b>、<b>天気と体感の気温・風</b>（縦向きのスマホでは帯のすぐ下）、<b>標高</b>、<b>山名</b>（山の名前を出す・隠す）、<b>時間の早さ</b>（×10）、<b>☰ メニュー</b>（音・画質・ヒント・記録・タイトルへ戻る）。',
    },
    {
      id: 'vitals', title: '体のようす', pause: true, next: '次へ', at: ['vitals'], pos: 'mid',
      text: '❤ 体力・💨 息・🦵 疲れ・💧 水分・🍙 エネルギー・🌡 体温。<b>短くなる・黄色や赤になる</b>のは危ないしるし。下に出る小さな札（「足が重い」「シャリバテ」など）にも気をつけて。',
    },
    {
      id: 'map', title: '地図と知らせ', pause: true, next: '次へ', at: ['mini', 'goal', 'ticker'], pos: 'mid',
      text: '右上は<b>地図</b>（押すと大きくなり、ルートと時間が見られる）。上の帯は<b>次の目的地まで</b>の距離・登り・時間。下の文字は、<b>できごとの知らせ</b>（押すと記録）。',
    },
    {
      id: 'walk', title: '歩いてみよう', at: ['joyBase'], pos: 'top',
      text: touch ? '<b>左下を指でなぞる</b>と、その向きに歩きます。少し歩いてみよう。<br>（画面の右側をなぞると、まわりを見回せます）'
        : '<b>WASD・矢印キー</b>で歩きます。少し歩いてみよう。<br>（画面をドラッグすると見回し、ホイールで寄る・離れる）',
      wait: (s, c) => s.stats.dist - c.dist0 > 6,
    },
    {
      id: 'auto', title: '自動で歩く', at: ['aAuto'], pos: 'top',
      text: '<b>「▶ 自動で歩く」</b>（Space キー）を押すと、決めたルートを自分でたどります。山小屋の前では止まります。押してみよう。',
      wait: (s) => s.auto,
    },
    {
      id: 'scale', title: '時間の早さ', at: ['btnScale'], pos: 'top', next: '×30 にして次へ',
      text: '右上の<b>「×10」</b>を押すたびに ×30・×120 と早くなります。<b>×30</b> にしてみよう（このチュートリアルは ×30 で、実際の時間で 10 分ほど）。できごとのあいだは自動で ×1 になり、終わると元の早さに戻ります。',
      wait: (s) => s.timeScale >= 30,
      done: (s) => { if (s.timeScale < 30) o.act('scale:30'); },
    },
    {
      id: 'ring', title: '行動の輪', at: ['aRing'], pos: 'top', next: 'わかった',
      text: (touch
        ? '右下の<b>「◎ 行動」</b>に、休憩・食べる・飲む・持ち物・ペース・景色・視点・撮る がまとまっています。<b>押すと輪が開き</b>、項目を押して選びます。慣れたら<b>押したまま指を払う</b>だけで選べます（上が「飲む」、右回りに 食べる・休憩・ペース…）。'
        : '右下の<b>「◎ 行動」</b>に、休憩・食べる・飲む・持ち物・ペース・景色・視点・撮る がまとまっています。<b>押すと輪が開き</b>、項目を押して選びます。押したままドラッグして離しても選べます。キーでも R 休憩・E 食べる・Q 飲む・I 持ち物。')
        + '<br>水・食事・休憩・ヘルメットなどが<b>いま要るときは、そのボタンが大きなボタンのまわりに出てきます</b>。',
      when: (_s, c) => c.t > 2,
    },
    {
      id: 'body', title: '息と疲れ', at: ['aPace', 'aRest'], pos: 'top', next: 'わかった',
      text: '歩くと<b>息</b>と<b>疲れ</b>がたまります。息が上がりきると立ち止まってしまうので、<b>「🚶 ペース」</b>で<b>ゆっくり</b>に。疲れたら<b>「🪑 休憩」</b>。荷物が重いほど、登りが急なほど、早く疲れます。',
      when: (_s, c) => c.t > 6,
    },
    {
      id: 'drink', title: '水を飲む', at: ['aDrink'], pos: 'top',
      text: 'のどが渇く前に、<b>こまめに飲む</b>のがこつ。右下に出た<b>「💧 飲む」</b>を押してみよう（「◎ 行動」の輪の中にもあります）。',
      wait: (_s, c) => c.ev.has('drink'), when: (_s, c) => c.t > 4,
    },
    {
      id: 'eat', title: '食べる', at: ['aEat'], pos: 'top',
      text: '行動食も、おなかが空く前に少しずつ。右下に出た<b>「🍙 食べる」</b>を押してみよう。エネルギーが切れると<b>シャリバテ</b>で急に歩けなくなります。',
      wait: (_s, c) => c.ev.has('eat'),
    },
    {
      id: 'gear', title: '持ち物', at: ['aGear'], pos: 'top',
      text: '右下に出た<b>「🎒 持ち物」</b>を開いてみよう（I キー）。持ってきた物と、使える道具が並んでいます。',
      wait: () => o.sheet() === 'gear', when: (_s, c) => c.t > 3,
    },
    {
      id: 'gearInfo', title: '道具の使い方', pause: true, next: '次へ', pos: 'top',
      text: '<b>レインウェア</b>は雨と風に、<b>防寒着</b>は休憩や山頂で着る。<b>ヘッドランプ</b>は暗くなると自動でつく。岩場では<b>慎重に歩く</b>（三点支持）。けがには<b>応急処置</b>、動けないときは<b>ビバーク</b>や<b>救助を呼ぶ</b>。<br>持ち物は、出発前のパッキングで<b>おまかせ</b>にしておけば、コースと季節に合わせて入ります。',
      done: () => o.closeSheet(),
    },
    { id: 'toHut', silent: true, wait: (s) => s.atHut === '西穂山荘' },
    {
      id: 'hut', title: '山小屋に着いた', at: ['aHut'], pos: 'top',
      text: '<b>西穂山荘</b>に着きました。山小屋では、泊まる・水や食べ物を買う・休むができます。<b>「🏠 小屋」</b>を押してみよう。',
      wait: () => o.sheet() === 'hut',
    },
    {
      id: 'hutInfo', title: '早出・早着', pause: true, next: '次へ', pos: 'top',
      text: '山の午後は<b>雷や霧</b>が出やすいので、<b>早く出て、早く着く</b>のがきまり。遅くなったら無理せず小屋に泊まろう（泊まりの山行では、ここで宿泊の手続き）。<br>ここから西穂丸山までは 30 分ほど。',
      done: () => o.closeSheet(),
    },
    {
      id: 'helmet', title: 'ヘルメット', at: ['aHelmet'], pos: 'top', next: 'とばす',
      text: 'このボタンで<b>帽子とヘルメットをかぶり替え</b>ます（K キー）。落石の多い所や岩場（地図でしま模様や横線の区間）では必ずかぶろう。かぶってみよう。',
      wait: (_s, c) => c.ev.has('helmet'),
    },
    {
      id: 'go2', title: '丸山へ', at: ['aAuto'], pos: 'top',
      text: '<b>「▶ 自動で歩く」</b>で、西穂丸山へ出発しよう。',
      wait: (s) => s.auto,
    },
    {
      id: 'toTop', silent: true,
      wait: (s, c) => c.ev.has('summit:西穂丸山') || s.stats.summits.includes('西穂丸山'),
      done: (s) => { s.auto = false; },
    },
    {
      id: 'photo', title: '登頂！ 記念写真', at: ['aPhoto'], pos: 'top', next: 'とばす',
      text: '<b>西穂丸山</b>に着きました！ <b>「📷 撮る」</b>（B キー）で記念写真を撮ろう。自分を写す・景色を写すを切り替えられ、山頂では山頂標柱と一緒に写ります。',
      wait: (_s, c) => c.ev.has('photo'),
      when: (s) => { if (s.auto) s.auto = false; return true; },
    },
    {
      id: 'look', title: '景色を見る', pause: true, next: '次へ', at: ['aLook'], pos: 'top',
      text: '<b>「👀 景色」</b>でカメラが前を向き、遠くまで見渡せます。画面をドラッグすると見回し、ピンチ（ホイール）で寄る・離れる。南に焼岳、西に笠ヶ岳、北には西穂高岳の岩稜。',
    },
    {
      id: 'watch', title: '山で気をつけること', pause: true, next: '次へ', pos: 'mid',
      text: '・<b>天気</b>：雲が増えたら早めに下りる（☰ メニューの記録・地図で確かめる）<br>・<b>時刻</b>：暗くなる前に下山。午後 2〜3 時には小屋か下山口へ<br>・<b>水と食べ物</b>：渇く前・空く前に<br>・<b>息と疲れ</b>：ペースを落とし、休む<br>・<b>引き返す勇気</b>：途中で戻っても、無事に下りれば「撤退」として記録に残ります',
    },
    {
      id: 'drill', title: '練習：滑落の止め方', pause: true, next: '練習する', alt: 'とばす', altTo: 'sos', pos: 'top',
      text: '足を滑らせると<b>「止める！」</b>の画面が出ます。<b>針が緑の幅に入った瞬間</b>にボタン（Space キー）を押すと止まります。わざと滑ってみよう（練習なので、けがはせず、元の場所に戻ります）。',
      done: () => o.act('drill'),
    },
    { id: 'drilling', silent: true, wait: (_s, c) => c.ev.has('drill') || c.t > 15 },
    {
      id: 'sos', title: 'もしものとき：遭難したら', pause: true, next: '次へ', alt: 'とばす', altTo: 'back', pos: 'mid',
      text: '道に迷った・けがで動けない・暗くなって進めない。そんなときは、むやみに歩き回らず、<br>'
        + '<b>① 応急処置</b>（出血を止め、骨折を固定）→ <b>② ビバーク</b>（ツェルトで風雨と寒さをしのぐ）→ <b>③ 救助を呼ぶ</b>（持ち物のスマホで、救助のヘリを呼ぶ）。<br>'
        + '救助には<b>電波</b>が要ります。谷や樹林の中は圏外になりやすく、<b>尾根や山頂・小屋の前</b>は入りやすい。',
    },
    {
      id: 'sosGear', title: '電波を確かめる', at: ['aGear'], pos: 'top',
      text: 'もう一度<b>「🎒 持ち物」</b>を開こう。「まわり」の<b>電波</b>に、いまいる場所の電波の強さが出ています（40% あれば呼べる）。',
      wait: () => o.sheet() === 'gear',
    },
    {
      id: 'sosCall', title: '救助を呼ぶ（練習）', at: ['[data-act="rescue"]'], pos: 'top',
      text: '下のほうの<b>「救助を呼ぶ」</b>を押してみよう。<b>練習なので、ヘリは来ません（山行も終わりません）。</b><br>'
        + '<small>※ ゲームの中だけのことです。あなたのスマホから実際に電話がかかることはありません。</small>',
      wait: (_s, c) => c.ev.has('rescueDrill'),
    },
    {
      id: 'sosInfo', title: '救助を待つあいだ', pause: true, next: '次へ', pos: 'top',
      text: () => (lastSos.ok ? '<b>つながりました。</b>' : `<b>つながりませんでした</b>（${lastSos.why.match(/（(.*?)）/)?.[1] ?? lastSos.why}）。電波の入る尾根や小屋の前まで動いてから呼びます。<br>`)
        + '練習でないときは、ヘリが<b>1〜2 時間</b>で来て、山行はそこで終わります。ただし<b>暗いあいだと悪天候は飛べない</b>ので、ビバークして体を冷やさないように待ちます。'
        + '救助されると、ゲームの<b>所持金から治療や捜索の費用（最大 13 万円）</b>が引かれ、ごほうびも減ります。お店の<b>山岳保険</b>に入っておくと安心。',
      done: () => o.closeSheet(),
    },
    {
      id: 'back', title: '下山口へ', at: ['aAuto'], pos: 'top',
      text: 'あとは<b>下山口（西穂高口駅）</b>まで戻るだけ。山頂はゴールではなく、<b>無事に下りるまでが登山</b>です。<b>「▶ 自動で歩く」</b>で戻ろう。',
      wait: (s) => s.auto,
    },
    { id: 'toHut2', silent: true, wait: (s) => s.atHut === '西穂山荘' && !s.auto },
    {
      id: 'hut2', title: 'また西穂山荘', at: ['aAuto'], pos: 'top',
      text: '自動歩行は、小屋に着くたびに止まります（泊まるか、先へ進むか決めるため）。<b>「▶ 自動で歩く」</b>で、もう一度歩き出そう。',
      wait: (s) => s.auto,
    },
    { id: 'toEnd', silent: true, wait: () => false },
  ];

  const card = document.createElement('aside');
  card.id = 'coach';
  card.className = 'hidden';
  card.setAttribute('role', 'dialog');
  card.innerHTML = `<div class="cHead"><span class="cStep"></span><button class="cQuit">チュートリアルをやめる</button></div>
    <b class="cTitle"></b><p class="cText"></p>
    <div class="cFoot"><span class="cDo">👆 やってみよう</span><div class="cBtns"><button class="cAlt"></button><button class="cNext primary"></button></div></div>`;
  document.body.appendChild(card);
  const $c = <T extends HTMLElement>(sel: string) => card.querySelector(sel) as T;
  const glowOff = () => document.querySelectorAll('.hintAt').forEach((el) => el.classList.remove('hintAt'));

  function hide() {
    card.classList.add('hidden');
    glowOff();
    shown = -1;
  }
  function show(i: number) {
    const st = STEPS[i];
    shown = i;
    quitAsk = 0;
    const real = STEPS.filter((q) => !q.silent);
    $c('.cStep').textContent = `チュートリアル ${real.indexOf(st) + 1} / ${real.length}`;
    $c('.cTitle').textContent = st.title ?? '';
    const raw = typeof st.text === 'function' ? st.text(cur) : st.text ?? '';
    $c('.cText').innerHTML = touch ? noKeys(raw) : raw;
    $c('.cQuit').textContent = 'チュートリアルをやめる';
    ($c('.cDo')).classList.toggle('hidden', !st.wait);
    const nx = $c<HTMLButtonElement>('.cNext');
    nx.textContent = st.next ?? '';
    nx.classList.toggle('hidden', !st.next);
    nx.classList.toggle('primary', !st.wait);
    // 操作を待つ手順は、できないときのために「とばす」も出す
    const alt = $c<HTMLButtonElement>('.cAlt');
    alt.textContent = st.alt ?? (st.wait && !st.next ? 'とばす' : '');
    alt.classList.toggle('hidden', !alt.textContent);
    card.className = `pos-${st.pos ?? 'top'}`;
    glow(st);
    // 板の中のボタン（救助を呼ぶ など）は、見える所までスクロールしておく
    for (const q of st.at ?? []) if (/^[[.]/.test(q)) document.querySelector(`#sheetBody ${q}`)?.scrollIntoView({ block: 'end' });
  }
  /** 光らせる（id か、[data-act=…] のような選び方）。板が描き直されても光るように、ときどき付け直す */
  function glow(st: Step) {
    glowOff();
    for (const q of st.at ?? []) {
      if (/^[[.#]/.test(q)) document.querySelectorAll(q).forEach((el) => el.classList.add('hintAt'));
      else document.getElementById(q)?.classList.add('hintAt');
    }
  }
  let glowT = 0;
  function advance(skipDone = false) {
    const st = STEPS[idx];
    if (cur && !skipDone) st.done?.(cur, ctx);
    idx++;
    const s = cur;
    ctx = { t: 0, dist0: s?.stats.dist ?? 0, ev: new Set() };
    hide();
  }
  $c('.cNext').addEventListener('click', () => { if (on) advance(); });
  $c('.cAlt').addEventListener('click', () => {
    if (!on) return;
    const to = STEPS[idx].altTo;
    if (!to) { advance(); return; }
    // done は呼ばずに先の手順へ
    idx = STEPS.findIndex((q) => q.id === to) - 1;
    advance(true);
  });
  $c('.cQuit').addEventListener('click', () => {
    if (!quitAsk) { quitAsk = 1; $c('.cQuit').textContent = 'もう一度押すとやめる'; return; }
    stop(false);
  });

  function stop(completed: boolean) {
    if (!on) return;
    on = false;
    hide();
    try { localStorage.setItem(KEY, completed ? 'done' : 'skipped'); } catch { /* 保存できない */ }
    o.onDone(completed);
  }

  return {
    active: () => on,
    holds: () => on && shown >= 0 && !!STEPS[shown].pause,
    begin() {
      on = true;
      idx = 0;
      ctx = { t: 0, dist0: 0, ev: new Set() };
    },
    update(s, dt) {
      if (!on) return;
      cur = s;
      if (idx === 0 && ctx.t === 0) ctx.dist0 = s.stats.dist;
      if (o.busy()) { if (shown >= 0) { card.classList.add('hidden'); glowOff(); shown = -1; } return; }
      ctx.t += dt;
      const st = STEPS[idx];
      if (!st) return;
      if (shown !== idx) {
        if (st.when && !st.when(s, ctx)) return;
        if (!st.silent) show(idx);
        else shown = idx;
      }
      glowT += dt;
      if (glowT > 0.4 && shown === idx && st.at?.length) { glowT = 0; glow(st); }
      if (st.wait && st.wait(s, ctx)) advance();
    },
    event(e) {
      if (!on) return;
      if (e.type === 'rescueDrill') lastSos = { ok: e.ok, why: e.why };
      const k = e.type === 'act' ? e.what : e.type === 'summit' ? `summit:${e.name}` : e.type;
      ctx.ev.add(k);
    },
    finish(mode) {
      if (!on) return;
      on = false;
      hide();
      try { localStorage.setItem(KEY, 'done'); } catch { /* 保存できない */ }
      o.onDone(true);
      // 結果の画面で、締めのカード
      card.className = 'pos-end';
      $c('.cStep').textContent = 'チュートリアル';
      $c('.cTitle').textContent = mode === 'goal' ? '🎓 チュートリアル完了！' : '🎓 おつかれさまでした';
      $c('.cText').innerHTML = (mode === 'goal' ? '無事に下山しました。' : '') + '山に登ると<b>経験値</b>がたまり、<b>登山家レベル</b>が上がって、行ける山・スキル・お店の品が増えます。<br>次は<b>「山行を計画する」</b>から、上高地や燕岳のコースへ。持ち物は<b>おまかせ</b>で大丈夫。慣れてきたら、パッキングの<b>「自分で選ぶ」</b>や、計画の<b>「くわしい設定」</b>で細かく決められます。';
      $c('.cDo').classList.add('hidden');
      $c('.cQuit').classList.add('hidden');
      $c('.cAlt').classList.add('hidden');
      const nx = $c<HTMLButtonElement>('.cNext');
      nx.textContent = 'とじる';
      nx.classList.remove('hidden');
      nx.classList.add('primary');
      const close = () => { card.classList.add('hidden'); $c('.cQuit').classList.remove('hidden'); nx.removeEventListener('click', close); };
      nx.addEventListener('click', close);
    },
    stop: () => stop(false),
    step: () => (on ? STEPS[idx]?.id ?? '' : ''),
    practiceRescue: () => on && ['sos', 'sosGear', 'sosCall'].includes(STEPS[idx]?.id ?? ''),
    seen: () => { try { return !!localStorage.getItem(KEY); } catch { return true; } },
    markSkipped: () => { try { localStorage.setItem(KEY, 'skipped'); } catch { /* 保存できない */ } },
  };
}
