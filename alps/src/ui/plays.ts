// 遊ばれ方の計測：同意と、数えた分の置き場所。中身の作り方は sim/playcount.ts
//   ・「数えてもよい」を選んだあとの山行だけ数える。選ぶまで・断ったあとは、何も残さない
//   ・この端末の中（localStorage）だけに置く。送る処理は、まだどこにもない。送り先を作るときは TERMS を上げて、もう一度たずねる
//   ・記録の書き出し（backup.ts）・アカウントへの保存（cloud.ts）にも入れない。同意は端末ごと
import { tally, type PlayKind, type PlayRec } from '../sim/playcount.ts';

const KEY = 'alps-plays', MAX = 300;
/** 同意した説明の版。数えるもの・置き場所・送り先を変えたら上げる（前の同意は使わず、もう一度たずねる） */
export const TERMS = 1;
interface Store { terms: number; yes: boolean; recs: PlayRec[]; /** 歩いている途中の山行の、いまいる所。終わるか、続きをやめたら決まる */ open?: PlayRec }

export type PlayState = 'unset' | 'yes' | 'no';
export function createPlays() {
  const read = (): Store | null => {
    try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Store | null; return v && v.terms === TERMS && Array.isArray(v.recs) ? v : null; } catch { return null; }
  };
  const write = (v: Store) => { try { localStorage.setItem(KEY, JSON.stringify(v)); return true; } catch { return false; } };
  /** 同意があるときだけ書き換える */
  const edit = (f: (v: Store) => void) => { const v = read(); if (v?.yes) { f(v); v.recs = v.recs.slice(-MAX); write(v); } };
  const on = () => !!read()?.yes;
  return {
    state: (): PlayState => { const v = read(); return v ? (v.yes ? 'yes' : 'no') : 'unset'; },
    on,
    agree: () => write({ terms: TERMS, yes: true, recs: read()?.recs ?? [] }),
    /** 数えない：数えた分も消す */
    refuse: () => write({ terms: TERMS, yes: false, recs: [] }),
    clear: () => edit((v) => { v.recs = []; delete v.open; }),
    recs: (): PlayRec[] => read()?.recs ?? [],
    /** 歩いている途中の、いまいる所 */
    walking: (r: () => PlayRec) => { if (on()) { const q = r(); edit((v) => { v.open = q; }); } },
    /** 山行が終わった。数えない終わり方（完登など）なら null */
    ended: (r: () => PlayRec | null) => { if (on()) { const q = r(); edit((v) => { delete v.open; if (q) v.recs.push(q); }); } },
    /** 途中の山行の続きを、もう歩かない（別の山行を始めた・記録が古くなった） */
    dropped: () => edit((v) => { if (v.open) { v.recs.push(v.open); delete v.open; } }),
  };
}
export type Plays = ReturnType<typeof createPlays>;

const KINDS: [PlayKind, string, string][] = [['retreat', '🚩', '撤退した所'], ['rescued', '🚁', '救助された所（遭難も）'], ['quit', '🚪', '途中でやめた所']];
/** 同意と説明の画面。back は、決めたあとに戻る所 */
export function renderPlays(body: HTMLElement, o: { plays: Plays; region: (id: string) => string; done: () => void }) {
  const draw = (msg = '') => {
    const st = o.plays.state(), recs = o.plays.recs(), sum = tally(recs);
    body.innerHTML = `<div class="dataBox plays">
      <p class="lead2">難しすぎる所と、先に直す所を見つけるために、<b>同意した人の分だけ</b>数えます。選ばなくても、断っても、ゲームは同じように遊べます。</p>
      <h2>数えるもの</h2>
      <ul>${KINDS.map(([, i, n], k) => `<li>${i} <b>${n}</b><br>${['山頂に届かずに下りた山行で、その山頂にいちばん近づいた所', '救助されたとき・遭難したときに、いた所', '山行の途中でタイトルに戻った所。続きを歩かずに別の山行を始めたとき・3 日たったときも入ります'][k]}</li>`).join('')}</ul>
      <p class="note">1 件に残すのは、ゲームの中の場所（いちばん近い地名とそこまでの距離、100 m きざみの位置、10 m きざみの標高）、山域、コース、季節、数えた年と月、ゲームの版です。</p>
      <h2>数えないもの</h2>
      <p class="note">あなたの名前・アカウント・いまいる場所・端末のことは残しません。写真・メモ・思い出・主人公のことも入れません。
      自分の山行記録（GPX）で歩いた山行、チュートリアル、眺めるモード、確認モードは数えません。</p>
      <h2>置く場所</h2>
      <p class="note"><b>この端末のブラウザの中だけに置き、外へは送りません。</b>作った人にも見えません。
      これから送り先を作るときは、送る相手と内容を書いて、もう一度おたずねします。それまでは送りません。</p>
      <h2>やめる・消す</h2>
      <p class="note">いつでも、登山手帳の「記録の保存」からこの画面を開いて変えられます。「数えない」にすると、それまでに数えた分も消えます。</p>
      <div class="btnRow choice"><button class="yes${st === 'yes' ? ' on' : ''}">${st === 'yes' ? '✓ 数えている' : '数えてもよい'}</button><button class="no${st === 'no' ? ' on' : ''}">${st === 'no' ? '✓ 数えていない' : '数えない'}</button></div>
      <p class="note msgOut"></p>
      ${st === 'yes' ? `<h2>数えた分</h2>${sum.length ? KINDS.filter(([k]) => sum.some((q) => q.k === k)).map(([k, i, n]) => `<table><caption>${i} ${n}</caption>${sum.filter((q) => q.k === k).slice(0, 12).map(() => '<tr><td></td><td></td></tr>').join('')}</table>`).join('')
        + '<div class="btnRow"><button class="cp">📋 数えた分をコピー</button><button class="rm">🗑 数えた分を消す</button></div>' : '<p class="note">まだありません。</p>'}` : ''}
    </div>`;
    const out = body.querySelector('.msgOut') as HTMLElement;
    out.textContent = msg;
    // 地名は、文字として入れる
    const cells = body.querySelectorAll('table tr'), rows = KINDS.flatMap(([k]) => sum.filter((q) => q.k === k).slice(0, 12));
    const at = (q: { region: string; place: string }) => `${q.place.replace(/（.*/, '')}のあたり（${o.region(q.region)}）`;
    rows.forEach((q, i) => { cells[i].children[0].textContent = at(q); cells[i].children[1].textContent = `${q.n} 回`; });
    const on = (sel: string, f: () => void) => body.querySelector(sel)?.addEventListener('click', f);
    on('.yes', () => { const was = st === 'yes'; if (!o.plays.agree()) { draw('⚠ この端末には保存できないので、数えられません'); return; } if (!was) o.done(); });
    on('.no', () => { const was = st === 'no'; o.plays.refuse(); if (!was) o.done(); });
    on('.rm', () => { o.plays.clear(); draw('数えた分を消しました'); });
    on('.cp', async () => {
      const text = KINDS.flatMap(([k, , n]) => sum.filter((q) => q.k === k).map((q) => `${n}\t${at(q)}\t${q.n}`)).join('\n');
      try { await navigator.clipboard.writeText(text); out.textContent = 'コピーしました'; } catch { out.textContent = 'この画面ではコピーできません'; }
    });
  };
  draw();
}
