// 登山手帳（登山家レベル・勲章・特殊スキル・コネ・登った山・コース・アルバム・遊び方）と山道具店（身につける物・害獣対策）
import {
  MEDALS, SPECIALS, CONNS, levelOf, levelTitle, skillSlots, toggleSkill, courseLock, xpStep, type CareerSave,
} from '../sim/career.ts';
import { PEAKS, COURSES } from '../sim/mountains.ts';
import { hm } from '../sim/route.ts';
import { ITEMS } from '../sim/gear.ts';
import { WEARS, WEAPON_SHOP, SLOT_LABEL, COLORS, unlockReason, type Locker, type Slot } from '../sim/wardrobe.ts';
import { loadAlbum, removePhoto, albumMax, type Photo } from './album.ts';
import { stars } from './plan.ts';
import { exportCode, readCode, applyCode, downloadCode, prepareDownload, describe } from './backup.ts';
import { loadTracks, restoreTracks, tracksText } from './tracks.ts';
import { guideHtml } from './guide.ts';
import type { Cloud } from './cloud.ts';
import type { PlayState } from './plays.ts';
import { createZukanUi } from './zukan.ts';
import { KIND_LABEL, SOUVENIRS, type SouvenirKind, type SouvenirSave } from '../sim/souvenir.ts';
import { souvenirCanvas } from '../render/souvenirart.ts';
import type { ZukanSave } from '../sim/zukan.ts';

const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const yen = (n: number) => `${Math.round(n).toLocaleString()} 円`;

export interface BookUi {
  showBook(tab?: string): void;
  /** アカウントへの保存の状態が変わった（記録の保存のページを開いていれば書き直す） */
  refreshData(): void;
  showShop(back: () => void): void;
}

export function createBookUi(o: {
  career: () => CareerSave;
  locker: () => Locker;
  /** 今の主人公のお財布 */
  wallet: () => { name: string; icon: string; money: number; spend: (n: number) => boolean };
  commit: () => void;
  onScreen: (id: string) => void;
  /** 写真を大きく見る */
  viewPhoto: (p: Photo, list: Photo[]) => void;
  /** チュートリアルをもう一度 */
  onTutorial: () => void;
  /** アカウントへの保存 */
  cloud: () => Cloud;
  /** 遊ばれ方の計測：同意の状態と、説明の画面を開く */
  plays: { state: () => PlayState; open: () => void };
  /** 図鑑 */
  zukan: () => ZukanSave;
  /** おみやげ */
  souvenirs: () => SouvenirSave;
}): BookUi {
  const bookBody = document.getElementById('bookBody')!;
  const shopBody = document.getElementById('shopBody')!;
  const bookTabs = document.getElementById('bookTabs')!;
  let tab = 'level';
  let shopBack: () => void = () => o.onScreen('title');
  document.getElementById('shopBack')!.addEventListener('click', () => shopBack());
  let shopTab: Slot | 'weapon' = 'pack';
  const zukanUi = createZukanUi({
    zukan: o.zukan, career: o.career,
    viewPhoto: (id) => { const list = loadAlbum().slice().reverse(); const p = list.find((q) => q.id === id); if (p) o.viewPhoto(p, list); },
  });

  const TABS: [string, string][] = [['level', 'レベル'], ['medal', '勲章'], ['skill', 'スキル'], ['conn', 'コネ'], ['peak', '山'], ['course', 'コース'], ['zukan', '図鑑'], ['souvenir', 'おみやげ'], ['album', 'アルバム'], ['guide', '遊び方'], ['data', '記録の保存']];

  /** アカウントへの保存の状態（記録の保存のページの上） */
  let cloudBox: HTMLElement | null = null;
  function renderCloud() {
    if (!cloudBox) return;
    const c = o.cloud(), st = c.status(), at = c.lastAt();
    const when = at ? new Date(at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    const line = st === 'ready' ? `自動で保存しています。${when ? `最後に保存：${when}` : 'まだ保存していません'}`
      : st === 'saving' ? '保存しています…'
      : st === 'connecting' ? 'つないでいます…'
      : st === 'readonly' ? c.why()
      : st === 'error' ? `⚠ ${c.why()}`
      : `使えません（${c.why() || 'この画面では使えません'}）。下の「書き出す」で移してください`;
    cloudBox.innerHTML = `<h2>☁ アカウントに保存</h2>
      <p class="note">claude.ai で同じアカウントで開けば、<b>別の端末（スマホとパソコンなど）でも続き</b>から遊べます。
      保存先はあなただけが読める場所です。写真は入りません。</p><p class="cst"></p>`;
    (cloudBox.querySelector('.cst') as HTMLElement).textContent = line;
    const row = document.createElement('div');
    row.className = 'btnRow';
    if (st === 'ready' || st === 'error') {
      const b = document.createElement('button');
      b.textContent = '☁ 今すぐ保存';
      b.addEventListener('click', () => c.saveNow());
      row.appendChild(b);
    }
    if (c.pending()) {
      const p = document.createElement('p');
      p.className = 'note';
      p.textContent = '別の端末の新しい記録があります。タイトル画面で、読み込むか、この端末の記録を使うか選んでください。';
      cloudBox.appendChild(p);
    }
    if (row.children.length) cloudBox.appendChild(row);
  }

  /** 記録の書き出し・読み込み */
  function renderData() {
    let code = exportCode();
    prepareDownload();
    cloudBox = document.createElement('div');
    cloudBox.className = 'dataBox cloudBox';
    bookBody.appendChild(cloudBox);
    renderCloud();
    const box = document.createElement('div');
    box.className = 'dataBox';
    box.innerHTML = `<h2>書き出す</h2>
      <p class="note">記録（主人公の成長・お金・登山家レベル・勲章・装備・設定）は、<b>この端末のブラウザの中</b>にあります（上のアカウントへの保存が使えるときは、そちらにも）。
      claude.ai の外で遊ぶときや、ブラウザのデータを消す前は、下のコードを取っておいてください。写真は入りません。</p>
      <label class="note trk"${loadTracks().length ? '' : ' hidden'}><input type="checkbox"> 自分の山行記録（GPX の道と時刻）も入れる。<b>歩いた場所と日時が分かる</b>ので、人に渡すときは入れないでください</label>
      <textarea class="code" readonly rows="5"></textarea>
      <div class="btnRow"><button class="dl">📄 ファイルに保存</button><button class="cp">📋 コードをコピー</button></div>
      <p class="note msgOut"></p>
      <h2>読み込む</h2>
      <p class="note">書き出したコードを貼るか、保存したファイルを選びます。<b>今の記録は置き換わります。</b></p>
      <textarea class="paste" rows="4" placeholder="ALPS-SAVE-1: から始まる文字をまるごと貼る"></textarea>
      <div class="btnRow"><button class="ld">⬇ このコードを読み込む</button><label class="file"><input type="file" accept=".txt,text/plain">📂 ファイルから</label></div>
      <p class="note msgIn"></p>`;
    const out = box.querySelector('.code') as HTMLTextAreaElement;
    out.value = code;
    const trk = box.querySelector('.trk input') as HTMLInputElement;
    trk.addEventListener('change', () => { code = exportCode(trk.checked ? tracksText() : undefined); out.value = code; });
    out.addEventListener('focus', () => out.select());
    const msgOut = box.querySelector('.msgOut') as HTMLElement, msgIn = box.querySelector('.msgIn') as HTMLElement;
    box.querySelector('.dl')!.addEventListener('click', async () => {
      const r = await downloadCode(code);
      msgOut.textContent = r === 'saved' ? 'ファイルを保存しました（見つからないときは、コードをコピーしてメモなどに貼ってください）'
        : r === 'declined' ? '保存をやめました' : 'この画面ではファイルに保存できません。コードをコピーしてください';
    });
    box.querySelector('.cp')!.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(code); msgOut.textContent = 'コピーしました。メモやメールに貼って取っておけます'; }
      catch { out.focus(); out.select(); msgOut.textContent = 'コードを選びました。長押し（または Ctrl+C）でコピーしてください'; }
    });
    // 確かめてから読み込む（ブラウザの確認の窓は、埋め込まれた画面では出ないことがあるので、画面の中で聞く）
    const load = (text: string) => {
      const r = readCode(text);
      if (!r.ok) { msgIn.textContent = `⚠ ${r.why}`; return; }
      msgIn.textContent = '';
      const ask = document.createElement('div');
      ask.className = 'ask';
      ask.innerHTML = `<b>この記録を読み込みますか？</b><small></small><small>今の記録は置き換わります。</small>`;
      (ask.querySelector('small') as HTMLElement).textContent = describe(r.save);
      const yes = document.createElement('button'), no = document.createElement('button');
      yes.className = 'primary';
      yes.textContent = '置き換えて読み込む';
      no.textContent = 'やめる';
      yes.addEventListener('click', () => {
        if (!applyCode(r.data)) { msgIn.textContent = '⚠ この端末には保存できませんでした'; ask.remove(); return; }
        ask.remove();
        msgIn.textContent = '読み込みました。もう一度起動します…';
        void Promise.resolve(r.data['alps-tracks'] ? restoreTracks(r.data['alps-tracks']) : 0).then(() => setTimeout(() => location.reload(), 600));
      });
      no.addEventListener('click', () => ask.remove());
      ask.append(yes, no);
      msgIn.after(ask);
    };
    box.querySelector('.ld')!.addEventListener('click', () => load((box.querySelector('.paste') as HTMLTextAreaElement).value));
    box.querySelector('input[type=file]')!.addEventListener('change', async (ev) => {
      const f = (ev.target as HTMLInputElement).files?.[0];
      if (f) load(await f.text());
    });
    bookBody.appendChild(box);
    const pl = document.createElement('div');
    pl.className = 'dataBox';
    pl.innerHTML = `<h2>📊 遊ばれ方の計測</h2><p class="note"></p><div class="btnRow"><button>内容を見る・変える</button></div>`;
    pl.querySelector('p')!.textContent = { unset: 'まだ選んでいません（何も数えていません）。', yes: '数えています。この端末の中だけに置き、外へは送りません。', no: '数えていません。' }[o.plays.state()];
    pl.querySelector('button')!.addEventListener('click', () => o.plays.open());
    bookBody.appendChild(pl);
  }

  /** タブの続きが左右にあるときの印（端をぼかして矢印を出す） */
  const edgeOf = (el: HTMLElement) => {
    const x = el.scrollLeft, m = el.scrollWidth - el.clientWidth;
    el.parentElement!.classList.toggle('moreL', x > 4);
    el.parentElement!.classList.toggle('moreR', x < m - 4);
  };
  const tabEdge = () => edgeOf(bookTabs);
  bookTabs.addEventListener('scroll', tabEdge, { passive: true });
  window.addEventListener('resize', tabEdge);

  function renderBook() {
    const cr = o.career();
    const lv = levelOf(cr.xp);
    const keep = bookTabs.scrollLeft;
    bookTabs.innerHTML = '';
    for (const [id, label] of TABS) {
      const b = document.createElement('button');
      b.textContent = label;
      b.className = tab === id ? 'on' : '';
      b.addEventListener('click', () => { tab = id; renderBook(); });
      bookTabs.appendChild(b);
    }
    // 選んだタブを、見える位置（なるべくまん中）まで動かす
    bookTabs.scrollLeft = keep;
    requestAnimationFrame(() => {
      const on = bookTabs.querySelector<HTMLElement>('.on');
      if (on) bookTabs.scrollLeft = on.offsetLeft - bookTabs.offsetLeft - (bookTabs.clientWidth - on.offsetWidth) / 2;
      tabEdge();
    });
    bookBody.innerHTML = '';
    const add = (html: string) => bookBody.insertAdjacentHTML('beforeend', html);
    if (tab === 'level') {
      const slots = skillSlots(lv.level);
      add(`<div class="lvCard"><div class="lvNum">Lv <b>${lv.level}</b></div><div class="lvT"><b>${esc(levelTitle(lv.level))}</b>
        <div class="xp"><span style="width:${(lv.into / lv.need) * 100}%"></span></div>
        <small>経験値 ${cr.xp.toLocaleString()} XP・次のレベルまで ${lv.need - lv.into} XP・特殊スキルの枠 ${slots}</small></div></div>`);
      const rows: [string, string][] = [
        ['山行', `${cr.trips} 回`], ['歩いた距離', `${(cr.dist / 1000).toFixed(1)} km`], ['登った高さ', `${Math.round(cr.up).toLocaleString()} m`],
        ['登った山', `${Object.keys(cr.climbed).length} 座（のべ ${Object.values(cr.climbed).reduce((a, b) => a + b, 0)} 回）`],
        ['泊まった小屋', `${cr.huts.length} 軒・${cr.hutNights} 泊`], ['勲章', `${Object.keys(cr.medals).length} / ${MEDALS.length}`],
        ['写真', `${cr.photos} 枚`], ['あいさつ', `${cr.greeted} 回`], ['手を貸した', `${cr.helped ?? 0} 回`], ['ゆずり合い・協力金', `${cr.manner ?? 0} 回`],
        ...(cr.turnKept ? [['時刻を守って引き返した', `${cr.turnKept} 回`] as [string, string]] : []),
        ...(cr.noshow?.length ? [['連絡せずに泊まらなかった小屋', esc([...new Set(cr.noshow)].join('・'))] as [string, string]] : []),
        ...(cr.plants ? [['傷めた高山植物', `約 ${cr.plants.toLocaleString()} m`] as [string, string]] : []),
      ];
      add(`<table class="kvt">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`);
      add(`<p class="note">経験値は、山頂に立つ・コースを歩き通す・泊まる・写真を撮る・勲章をもらうと入ります。初めての山とコースは多め。季節が厳しいほど多く（冬は 1.8 倍）、「疲れない」「早送り」の遊び方では少なめ。レベルが上がると、新しいコース・特殊スキルの枠・店の品物が増えます。</p>`);
      const next = [2, 3, 4, 5, 6, 8, 10, 12, 14, 15, 18, 20].filter((L) => L > lv.level).slice(0, 4);
      if (next.length) {
        const acc = lv.need - lv.into;
        const at = (L: number) => { let x = acc; for (let k = lv.level + 1; k < L; k++) x += xpStep(k); return x; };
        add(`<h3 class="sub">これから</h3><ul class="plain">${next.map((L) => {
          const what = [
            ...COURSES.filter((c) => c.unlock.level === L).map((c) => `コース「${c.name.replace(/（.*/, '')}」`),
            ...SPECIALS.filter((s) => s.level === L).map((s) => `スキル「${s.name}」`),
            ...(skillSlots(L) > skillSlots(L - 1) ? ['スキルの枠 +1'] : []),
            ...WEARS.filter((w) => w.unlock?.level === L).map((w) => `店に「${w.name}」`),
            ...COLORS.filter((c) => c.unlock?.level === L).map((c) => `${c.name}の色`),
            ...(L === 3 ? ['自分で決めるコース'] : []),
            ...(L === 10 ? ['コネ「山岳ガイド協会」'] : []),
          ];
          return what.length ? `<li><b>Lv ${L}</b>（あと ${at(L).toLocaleString()} XP）：${esc(what.join('・'))}</li>` : '';
        }).join('')}</ul>`);
      }
    } else if (tab === 'medal') {
      add(`<div class="medals">${MEDALS.map((m) => {
        const got = !!cr.medals[m.id];
        return `<div class="medal${got ? ' got' : ''}"><span class="ic">${m.icon}</span><b>${esc(m.name)}</b><small>${esc(m.how)}</small><small class="xpv">${got ? '✓ もらった・' : ''}+${m.xp} XP</small></div>`;
      }).join('')}</div>`);
    } else if (tab === 'skill') {
      const slots = skillSlots(lv.level);
      add(`<p class="note">特殊スキルは、レベルや勲章で覚えます。つけられるのは枠の数まで（いま ${cr.equip.length} / ${slots}）。Lv 2・6・12・20 で枠が増えます。</p>`);
      const g = document.createElement('div');
      g.className = 'skillsList';
      for (const s of SPECIALS) {
        const learned = cr.skills.includes(s.id);
        const on = cr.equip.includes(s.id);
        const how = s.level ? `登山家レベル ${s.level}` : `勲章「${MEDALS.find((m) => m.id === s.medal)?.name}」`;
        const row = document.createElement('div');
        row.className = `skill${learned ? '' : ' lock'}${on ? ' on' : ''}`;
        row.innerHTML = `<span class="ic">${s.icon}</span><div><b>${esc(s.name)}</b><small>${esc(s.note)}</small>${learned ? '' : `<small class="lock">🔒 ${esc(how)}で覚える</small>`}</div>`;
        if (learned) {
          const b = document.createElement('button');
          b.textContent = on ? 'はずす' : 'つける';
          b.disabled = !on && cr.equip.length >= slots;
          b.addEventListener('click', () => { toggleSkill(cr, s.id); o.commit(); renderBook(); });
          row.appendChild(b);
        }
        g.appendChild(row);
      }
      bookBody.appendChild(g);
    } else if (tab === 'zukan') {
      zukanUi.render(bookBody);
    } else if (tab === 'souvenir') {
      const sv = o.souvenirs();
      add(`<p class="note">山小屋の売店で買ったもの ${SOUVENIRS.filter((q) => sv[q.id]).length} / ${SOUVENIRS.length} 種類。置いてある品は小屋ごとに違います。絵柄はすべてこのゲームのオリジナルです。</p>`);
      for (const k of Object.keys(KIND_LABEL) as SouvenirKind[]) {
        add(`<h3 class="sub">${KIND_LABEL[k]}</h3>`);
        const box = document.createElement('div');
        box.className = 'souv';
        for (const q of SOUVENIRS.filter((r) => r.kind === k)) {
          const have = sv[q.id], d = document.createElement('div');
          if (!have) d.className = 'lock';
          d.append(souvenirCanvas(q.id, k === 'tenugui' ? 84 : 168, 168));
          d.insertAdjacentHTML('beforeend', `<b>${have ? esc(q.name) : '？？？'}</b><small>${have ? `${esc(have.at)}${have.n > 1 ? `・${have.n} 個` : ''}` : 'まだ持っていない'}</small>`);
          box.append(d);
        }
        bookBody.appendChild(box);
      }
    } else if (tab === 'guide') {
      const top = document.createElement('div');
      top.className = 'guideTop';
      top.innerHTML = '<p class="note">チュートリアルで説明したことと、チュートリアルでは出てこない場面（小屋泊・夜・天気・クマ・遭難）のまとめです。山の中でも ☰ メニューの「遊び方のてびき」から読めます。</p>';
      const b = document.createElement('button');
      b.className = 'primary';
      b.textContent = '🎓 チュートリアルをもう一度（西穂丸山・10 分ほど）';
      b.addEventListener('click', () => o.onTutorial());
      top.appendChild(b);
      bookBody.appendChild(top);
      add(guideHtml(touch));
    } else if (tab === 'data') {
      renderData();
    } else if (tab === 'conn') {
      add(`<p class="note">山で出会った人とのつながり。持っているだけで効きます。</p><div class="skillsList">${CONNS.map((c) => {
        const have = cr.conns.includes(c.id);
        return `<div class="skill${have ? ' on' : ' lock'}"><span class="ic">${c.icon}</span><div><b>${esc(c.name)}</b><small>${esc(c.perk)}</small>${have ? '' : `<small class="lock">🔒 ${esc(c.how)}</small>`}</div></div>`;
      }).join('')}</div>`);
    } else if (tab === 'peak') {
      const hyaku = PEAKS.filter((p) => p.rank === '百名山');
      add(`<p class="note">登った山 ${Object.keys(cr.climbed).length} / ${PEAKS.length}・日本百名山 ${hyaku.filter((p) => cr.climbed[p.name]).length} / ${hyaku.length}</p>`);
      const areas = [...new Set(PEAKS.map((p) => p.area))];
      for (const a of areas) {
        add(`<h3 class="sub">${esc(a)}</h3><div class="peaks">${PEAKS.filter((p) => p.area === a).sort((x, y) => y.alt - x.alt).map((p) => {
          const n = cr.climbed[p.name] ?? 0;
          return `<div class="peak${n ? ' got' : ''}"><b>${n ? '⛰' : '▵'} ${esc(p.name)}</b><span>${p.alt.toLocaleString()} m${p.rank ? `<i class="rank">${p.rank}</i>` : ''}</span><small>${n ? `${n} 回` : esc(p.note)}</small></div>`;
        }).join('')}</div>`);
      }
    } else if (tab === 'course') {
      add(`<div class="opts wide">${COURSES.map((c) => {
        const r = cr.courses[c.id];
        const lock = courseLock(cr, c);
        return `<div class="opt${lock ? ' locked' : ''}"><b>${esc(c.name)}</b><span class="badges"><span class="lv">${stars(c.stars)}</span><span class="kind">${c.kind}</span></span>
          <small>${lock ? `🔒 ${esc(lock)}` : r ? `${r.full ? `✓ 完登 ${r.full} 回` : '完登まだ'}${r.retreat ? `・撤退 ${r.retreat} 回` : ''}${r.best ? `・最短 ${hm(r.best)}` : ''}` : 'まだ歩いていない'}</small></div>`;
      }).join('')}</div>`);
    } else if (tab === 'album') {
      const list = loadAlbum().slice().reverse();
      if (!list.length) add('<p class="note">まだ写真がありません。山の中で 📷 ボタンを押すと撮れます（山頂では山頂標柱と一緒に）。</p>');
      else add(`<p class="note">${list.length} / ${albumMax()} 枚（この端末のブラウザに保存。いっぱいになると古いものから消えます）</p>`);
      const g = document.createElement('div');
      g.className = 'album';
      for (const p of list) {
        const f = document.createElement('figure');
        f.innerHTML = `<img src="${p.src}" alt="${esc(p.caption)}"><figcaption>${esc(p.caption)}<small>${esc(p.when)}</small></figcaption>`;
        f.querySelector('img')!.addEventListener('click', () => o.viewPhoto(p, list));
        const del = document.createElement('button');
        del.className = 'del';
        del.textContent = '✕';
        del.setAttribute('aria-label', '消す');
        // 1 回目で「消す？」、もう一度押すと消える
        del.addEventListener('click', () => {
          if (del.classList.contains('sure')) { removePhoto(p.id); renderBook(); return; }
          del.classList.add('sure');
          del.textContent = '消す？';
          setTimeout(() => { del.classList.remove('sure'); del.textContent = '✕'; }, 3000);
        });
        f.appendChild(del);
        g.appendChild(f);
      }
      bookBody.appendChild(g);
    }
  }

  // ---------------------------------------------------------------- 山道具店

  function price(id: string, base: number) {
    return id === 'spray' && o.career().conns.includes('hunter') ? Math.round(base / 2) : base;
  }

  function renderShop() {
    const cr = o.career();
    const L = levelOf(cr.xp).level;
    const lk = o.locker();
    const w = o.wallet();
    shopBody.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'wallet';
    head.innerHTML = `<span>${w.icon} ${esc(w.name)}の所持金 <b>${yen(w.money)}</b></span><span>買った物はみんなで使えます</span>`;
    shopBody.appendChild(head);
    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    const TAB: [Slot | 'weapon', string][] = [['pack', 'ザック'], ['hat', '帽子'], ['helmet', 'ヘルメット'], ['wear', 'ウェア'], ['weapon', '害獣対策']];
    for (const [id, label] of TAB) {
      const b = document.createElement('button');
      b.textContent = label;
      b.className = shopTab === id ? 'on' : '';
      b.addEventListener('click', () => { shopTab = id; renderShop(); });
      tabs.appendChild(b);
    }
    const wrap = document.createElement('div');
    wrap.className = 'tabWrap';
    wrap.appendChild(tabs);
    shopBody.appendChild(wrap);
    tabs.addEventListener('scroll', () => edgeOf(tabs), { passive: true });
    requestAnimationFrame(() => {
      const on = tabs.querySelector<HTMLElement>('.on');
      if (on) tabs.scrollLeft = on.offsetLeft - tabs.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2;
      edgeOf(tabs);
    });
    const list = document.createElement('div');
    list.className = 'grow shop';
    const items: { id: string; name: string; note: string; price: number; lock: string | null }[] = shopTab === 'weapon'
      ? WEAPON_SHOP.map((s) => {
        const it = ITEMS.find((i) => i.id === s.id)!;
        return { id: s.id, name: it.name, note: `${it.note}（${it.kg < 1 ? `${Math.round(it.kg * 1000)} g` : `${it.kg} kg`}）`, price: price(s.id, s.price), lock: unlockReason(s.unlock, L, cr.medals, cr.conns) };
      })
      : WEARS.filter((x) => x.slot === shopTab).map((x) => ({
        id: x.id, name: x.name, price: x.price, lock: unlockReason(x.unlock, L, cr.medals, cr.conns),
        note: [x.note, x.liters ? `${x.kg} kg` : '', x.protect ? `${x.kg} kg・頭への落石ダメージ ${Math.round(x.protect * 100)}%` : '', x.clo ? `暖かさ +${x.clo}・風 ${Math.round((x.wind ?? 1) * 100)}%` : ''].filter(Boolean).join('・'),
      }));
    for (const it of items) {
      const own = lk.owned.includes(it.id);
      const l = document.createElement('div');
      if (own) l.className = 'own';
      l.innerHTML = `${esc(it.name)}<small>${esc(it.note)}${it.price ? `・${yen(it.price)}` : ''}${it.lock && !own ? `<br>🔒 ${esc(it.lock === '勲章が要る' ? `勲章「${MEDALS.find((m) => m.id === WEARS.find((x) => x.id === it.id)?.unlock?.medal)?.name ?? ''}」が要る` : it.lock === 'コネが要る' ? 'コネ「猟友会」が要る' : it.lock)}` : ''}</small>`;
      const b = document.createElement('button');
      b.textContent = own ? '✓ 持っている' : it.lock ? '🔒 まだ買えない' : w.money < it.price ? 'お金が足りない' : '買う';
      b.className = own ? 'own' : it.lock ? 'lockd' : w.money < it.price ? '' : 'primary';
      b.disabled = own || !!it.lock || w.money < it.price;
      b.addEventListener('click', () => {
        if (!w.spend(it.price)) return;
        lk.owned.push(it.id);
        o.commit();
        renderShop();
      });
      list.append(l, b);
    }
    shopBody.appendChild(list);
    shopBody.insertAdjacentHTML('beforeend', `<p class="note">${shopTab === 'weapon'
      ? '買った物は、パッキングの「害獣対策」で持っていけます。山で動物が近づくと「追い払う」ボタンが出ます。ライチョウ・カモシカは保護されている動物なので、道具を使うと記録に残ります。'
      : '色はパッキングの画面でいつでも変えられます（シルバー・ゴールドはレベルで解放）。'}</p>`);
  }

  return {
    showBook(t) { if (t) tab = t; renderBook(); o.onScreen('book'); },
    refreshData() { if (tab === 'data' && cloudBox?.isConnected) renderCloud(); },
    showShop(back) { shopBack = back; renderShop(); o.onScreen('shop'); },
  };
}
