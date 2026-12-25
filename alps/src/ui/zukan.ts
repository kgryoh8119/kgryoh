// 図鑑の画面（登山手帳のタブ）。山・鳥・けもの・木・花を、種ごとのカードで見せる。
//   見つけた種：名前・初めて見た日と場所と季節・見た回数・最大記録（本物の幅のどのあたりか）・いちばんよい写真・説明。
//   まだ見ていない種は影だけ（名前も伏せる）。山は、登る前も名前を出して絵だけ影にする。数字は data/sources/zukan.md の台帳に出典がある（推定のものは「推定」と出す）。
import {
  SPECIES, CAT_LABEL, CAT_ORDER, seenCount, sizeText, sizeRank, peakEntries, type ZCat, type ZukanSave, type Species,
} from '../sim/zukan.ts';
import { FAR_PEAKS } from '../sim/farpeaks.ts';
import { constellations, seenFrom } from '../sim/stars.ts';
import { PLANETS } from '../sim/planets.ts';
import type { CareerSave } from '../sim/career.ts';
import { learned, MOVES } from '../sim/moves.ts';
import { loadAlbum } from './album.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const SEASON_JA: Record<string, string> = { spring: '残雪期', rainy: '梅雨', summer: '夏', autumn: '秋', winter: '冬' };
const ICON: Record<ZCat, string> = { peak: '⛰', bird: '🐦', mammal: '🐾', tree: '🌲', flower: '🌸' };
const MONTHS = (m: [number, number]) => (m[0] === 1 && m[1] === 12 ? '一年中' : `${m[0]}〜${m[1]} 月`);

export interface ZukanUi {
  render(host: HTMLElement): void;
}

export function createZukanUi(o: { zukan: () => ZukanSave; career: () => CareerSave; viewPhoto: (id: string) => void }): ZukanUi {
  let cat: ZCat | 'star' | 'view' | 'move' = 'bird';
  const STARS = constellations().filter((c) => seenFrom(c));

  const shadow = (cls: string, c: ZCat, hint: string) => `<div class="zc shadow ${cls}"><span class="zi">${ICON[c]}</span><b>？？？</b><small>${esc(hint)}</small></div>`;

  function card(sp: Species, z: ZukanSave): string {
    const e = z.e[sp.id];
    const hint = `${CAT_LABEL[sp.cat]}・標高 ${sp.alt[0].toLocaleString()}〜${sp.alt[1].toLocaleString()} m・${MONTHS(sp.months)}${sp.voice ? '・声で見つける' : ''}`;
    if (!e) return shadow('', sp.cat, hint);
    const z0 = sp.size;
    let rec = '';
    if (z0 && e.max !== undefined) {
      const r = sizeRank(sp, e.max);
      rec = `<div class="zrec"><span>最大記録 <b>${esc(sizeText(sp, e.max))}</b></span>
        <i class="bar"><u style="left:${(r * 100).toFixed(0)}%"></u></i>
        <small>本物の幅 ${z0.min}〜${z0.max} ${z0.unit}（平均 ${z0.mean}）${z0.sure === 'estimated' ? '・推定' : ''}</small></div>`;
    }
    const ph = e.photoId ? loadAlbum().find((p) => p.id === e.photoId) : null;
    return `<div class="zc">
      ${ph ? `<img class="zp" src="${ph.src}" alt="${esc(sp.name)}の写真" data-ph="${esc(ph.id)}">` : `<span class="zi">${ICON[sp.cat]}</span>`}
      <b>${esc(sp.name)}</b>${sp.sci ? `<em>${esc(sp.sci)}</em>` : ''}
      <small class="zf">初めて：${esc(e.first.when)}・${esc(e.first.where)}・${SEASON_JA[e.first.season] ?? ''}${e.first.how === 'photo' ? '（写真）' : e.first.how === 'listen' ? '（声）' : ''}</small>
      <small>${sp.voice ? '聞き分けた回数' : '見た回数'} ${e.n} 回・標高 ${sp.alt[0].toLocaleString()}〜${sp.alt[1].toLocaleString()} m・${MONTHS(sp.months)}</small>
      ${rec}
      <p>${esc(sp.note)}</p>
      <small class="zs">${sp.where ? `見られる所：${esc(sp.where)}` + (sp.region === 'estimated' ? '（種類や時期は推定）' : '') : sp.region === 'estimated' ? '北アルプス南部での分布は推定' : '北アルプス南部：出典で確認'}</small>
    </div>`;
  }

  function peaks(z: ZukanSave, cr: CareerSave): string {
    const list = peakEntries();
    const got = list.filter((p) => cr.climbed[p.name] || z.e[p.id]);
    const hyaku = list.filter((p) => p.rank === '百名山');
    let html = `<p class="note">登った山 ${got.length} / ${list.length}・日本百名山 ${hyaku.filter((p) => cr.climbed[p.name] || z.e[p.id]).length} / ${hyaku.length}。山頂に立つと載ります。</p><div class="zgrid">`;
    for (const p of list.slice().sort((a, b) => b.alt - a.alt)) {
      const e = z.e[p.id];
      const n = cr.climbed[p.name] ?? 0;
      const mark = p.rank ? `<i class="rank">${p.rank}</i>` : '';
      if (!n && !e) { html += `<div class="zc shadow"><span class="zi">${ICON.peak}</span><b>${esc(p.name)}</b>${mark}<small>標高 ${p.alt.toLocaleString()} m・${esc(p.area)}・まだ登っていません</small></div>`; continue; }
      html += `<div class="zc"><span class="zi">⛰</span><b>${esc(p.name)}</b>${mark}
        <small class="zf">${e ? `初めて：${esc(e.first.when)}・${SEASON_JA[e.first.season] ?? ''}` : '登頂済み'}</small>
        <small>標高 ${p.alt.toLocaleString()} m・${esc(p.area)}・登頂 ${Math.max(n, e?.n ?? 0)} 回</small><p>${esc(p.note)}</p></div>`;
    }
    return html + '</div>';
  }

  /** 山座同定：山の上から見えた山（13-6） */
  function views(z: ZukanSave): string {
    const seen = Object.keys(z.e).filter((k) => k.startsWith('view:')).map((k) => ({ name: k.slice(5), e: z.e[k] })).sort((a, b) => (b.e.max ?? 0) - (a.e.max ?? 0));
    const yet = FAR_PEAKS.filter(([n]) => !z.e[`view:${n}`]);
    return `<p class="note">山の上から見えた山の一覧です。名前の札が 3 秒ほど出ていると載ります。遠くの山は、晴れて空気の澄んだ日だけ見えます。</p><div class="zgrid">${
      seen.map(({ name, e }) => `<div class="zc"><span class="zi">🔭</span><b>${esc(name)}</b><small class="zf">初めて：${esc(e.first.when)}・${esc(e.first.where)}・${SEASON_JA[e.first.season] ?? ''}</small><small>見えたいちばん遠い距離 ${(e.max ?? 0).toFixed(e.max! < 10 ? 1 : 0)} km${e.maxWhere ? `（${esc(e.maxWhere)}）` : ''}</small></div>`).join('')}${
      yet.map(([n, , , alt]) => `<div class="zc shadow"><span class="zi">🔭</span><b>${esc(n)}</b><small>標高 ${alt.toLocaleString()} m・まだ見ていません</small></div>`).join('')}</div>`;
  }

  function stars(z: ZukanSave): string {
    let html = '<p class="note">晴れた夜に空を見上げ、星座や惑星を画面のまん中に 2 秒ほどとらえると載ります。メニューの「星座線」で線と名前を出せます。星と惑星の位置は日付と時刻から計算した本物の空です。</p><div class="zgrid">';
    for (const p of PLANETS) {
      const e = z.e[`con:${p.id}`];
      html += e ? `<div class="zc"><span class="zi">🪐</span><b>${esc(p.name)}</b><small class="zf">初めて：${esc(e.first.when)}・${esc(e.first.where)}・${SEASON_JA[e.first.season] ?? ''}</small></div>`
        : `<div class="zc shadow"><span class="zi">🪐</span><b>${esc(p.name)}</b><small>まだ見つけていません</small></div>`;
    }
    for (const c of STARS.slice().sort((a, b) => Number(!!z.e[`con:${b.id}`]) - Number(!!z.e[`con:${a.id}`]))) {
      const e = z.e[`con:${c.id}`];
      html += e ? `<div class="zc"><span class="zi">✨</span><b>${esc(c.name)}</b><small class="zf">初めて：${esc(e.first.when)}・${esc(e.first.where)}・${SEASON_JA[e.first.season] ?? ''}</small></div>`
        : `<div class="zc shadow"><span class="zi">✨</span><b>${esc(c.name)}</b><small>まだ見つけていません</small></div>`;
    }
    return html + '</div>';
  }

  /** 動きのコレクション（11-2） */
  function moves(cr: CareerSave): string {
    const have = new Set(learned(cr.medals).map((m) => m.id));
    return `<p class="note">撮影モードの「ポーズ」で使えます。勲章をもらうと増えます。</p><div class="zgrid">${MOVES.map((m) => (have.has(m.id)
      ? `<div class="zc"><span class="zi">${m.icon}</span><b>${esc(m.name)}</b><p>${esc(m.note)}</p></div>`
      : `<div class="zc shadow"><span class="zi">${m.icon}</span><b>${esc(m.name)}</b><small>まだ覚えていません：${esc(m.how)}</small></div>`)).join('')}</div>`;
  }

  return {
    render(host) {
      const z = o.zukan(), cr = o.career();
      const tabs = CAT_ORDER.map((c) => {
        const total = c === 'peak' ? peakEntries().length : SPECIES.filter((s) => s.cat === c).length;
        const have = c === 'peak' ? peakEntries().filter((p) => cr.climbed[p.name] || z.e[p.id]).length : seenCount(z, c);
        return `<button data-c="${c}" class="${c === cat ? 'on' : ''}">${ICON[c]} ${CAT_LABEL[c]} ${have}/${total}</button>`;
      }).join('') + `<button data-c="star" class="${cat === 'star' ? 'on' : ''}">✨ 星座・惑星 ${[...STARS, ...PLANETS].filter((c) => z.e[`con:${c.id}`]).length}/${STARS.length + PLANETS.length}</button><button data-c="view" class="${cat === 'view' ? 'on' : ''}">🔭 見た山 ${Object.keys(z.e).filter((k) => k.startsWith('view:')).length}</button><button data-c="move" class="${cat === 'move' ? 'on' : ''}">💃 動き ${learned(cr.medals).length}/${MOVES.length}</button>`;
      host.insertAdjacentHTML('beforeend', `<div class="ztabs">${tabs}</div>`);
      const body = document.createElement('div');
      body.className = 'zbody';
      if (cat === 'peak') body.innerHTML = peaks(z, cr);
      else if (cat === 'star') body.innerHTML = stars(z);
      else if (cat === 'view') body.innerHTML = views(z);
      else if (cat === 'move') body.innerHTML = moves(cr);
      else {
        const all = SPECIES.filter((s) => s.cat === cat).sort((p, q) => Number(!!z.e[q.id]) - Number(!!z.e[p.id]));
        body.innerHTML = `<p class="note">${cat === 'flower' ? '咲く月・標高・場所（砂れき・草原・湿地・岩場）が合うときに咲きます。' : '近く（18 m）で 4 秒ほど見るか、写真に撮ると載ります。'}
          大きさは本物の幅の中で出会うたびに決まり、大きい個体ほどまれです。最大記録を更新すると知らせます。</p>
          <div class="zgrid">${all.map((s) => card(s, z)).join('')}</div>`;
      }
      host.appendChild(body);
      host.querySelectorAll<HTMLButtonElement>('.ztabs button').forEach((b) => b.addEventListener('click', () => {
        cat = b.dataset.c as ZCat | 'star' | 'view' | 'move';
        host.innerHTML = '';
        this.render(host);
      }));
      host.querySelectorAll<HTMLImageElement>('img[data-ph]').forEach((im) => im.addEventListener('click', () => o.viewPhoto(im.dataset.ph!)));
    },
  };
}
