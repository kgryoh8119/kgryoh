// v107b：目標と街の記録の画面。中身はすべて sim/aims.ts の読むだけの関数から作る（ここでは状態を変えない。変えるのは data-act の操作だけ）。
// - 概要タブの「市役所からの目標」：担当の部長・秘書が目標を提案する（受ける・今回は見送る・ほかの目標は？）。受けた目標は進み具合の棒。
// - 「街の記録」の画面（市史のような年表）・「今年の街」のカード（年度末に秘書から）・記録の知らせ（画面の上のカード）。
import type { GameState } from '../sim/index';
import { aimsOf, currentOffer, goalDef, goalProgress, proposals, recDef, yearSummary, monumentsLeft, mayorTitle, MAX_ACTIVE, REC_DEFS, GOAL_DEFS, type AimRec, type YearSummary } from '../sim/aims';
import { calOf } from '../sim/dayevents';
import { STAFF, say, staffPlain } from './staff';

const esc = (t: string) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const n0 = (v: number) => Math.round(v).toLocaleString('ja-JP');
const signed = (v: number, unit = '') => `${v >= 0 ? '+' : '−'}${n0(Math.abs(v))}${unit}`;
const ym = (m: number) => `${Math.floor(m / 12) + 1} 年目 ${((m + 3) % 12) + 1} 月`;
/** 暦の日付（例「2027 年 4 月（2 年目）」） */
export const calText = (m: number) => { const c = calOf(m); return `${c.y} 年 ${c.cal} 月`; };
const nameOf = (dept: keyof typeof STAFF) => { const p = STAFF[dept].head; return `${p.name}${/部長$/.test(p.role) ? '部長' : /局長$/.test(p.role) ? '局長' : /危機管理監$/.test(p.role) ? '危機管理監' : dept === 'sec' ? '秘書' : ''}`; };

// ---------------------------------------------------------------- 概要タブ：目標
/** 目標の提案と、受けた目標の進み具合。draft（計画案）のときはボタンを出さない */
export function goalsHtml(s: GameState, draft = false): string {
  const A = aimsOf(s), plain = staffPlain(), offer = draft ? null : currentOffer(s), n = proposals(s).length;
  const parts: string[] = [];
  // 最近達成した目標：担当者のお祝いのひとこと（2 か月）
  for (const d of A.done.filter(x => s.month - x.done <= 1).slice(-2)) {
    const g = goalDef(d.id); if (!g) continue;
    const t = `市長、目標「${g.title}」を達成しました！ ${complimentFor(g.id)}称号「${d.title}」と、記念碑 1 基をどうぞ。`;
    parts.push(plain ? `<p class="aim-done">🎉 ${esc(t)}</p>` : say(STAFF[g.dept].head, t, monumentsLeft(s) > 0 && !draft ? [{ label: '記念碑を置く', act: 'aimmon', arg: '1', primary: true }] : [], 'aim-cheer'));
  }
  if (offer) {
    const due = offer.months(s), dueTxt = due > 0 ? `目安は ${Math.round(due / 12 * 10) / 10} 年（${ym(s.month + due)}ごろ）。期限を過ぎても罰はありません。` : '';
    const text = `市長、目標を提案します。「${offer.title}」。${offer.reason(s)}${dueTxt}`;
    const replies = [{ label: '受ける', act: 'aim', arg: `accept|${offer.id}`, primary: true }, { label: '今回は見送る', act: 'aim', arg: `skip|${offer.id}` }, ...(n > 1 ? [{ label: 'ほかの目標は？', act: 'aim', arg: `next|${offer.id}` }] : [])];
    parts.push(plain ? `<div class="aim-offer"><b>${offer.icon} ${esc(offer.title)}</b><p>${esc(offer.reason(s))}</p><div class="btnrow">${replies.map(r => `<button class="btn small${r.primary ? ' primary' : ''}" data-act="${r.act}" data-arg="${esc(r.arg)}">${r.label}</button>`).join('')}</div></div>` : say(STAFF[offer.dept].head, text, replies, 'aim-say'));
  }
  const rows = A.active.map(g => {
    const d = goalDef(g.id); if (!d) return '';
    const p = goalProgress(s, g), pc = Math.round(p.p * 100), over = g.due >= 0 && s.month > g.due;
    const dueTxt = g.due < 0 ? '' : over ? '目安の時期を過ぎました（ゆっくりで大丈夫です）' : `目安：${ym(g.due)}（あと ${g.due - s.month} か月）`;
    return `<div class="aim-row"><span class="st-ava aim-ava" style="--sc:${STAFF[d.dept].head.color}" title="${esc(STAFF[d.dept].dept)} ${esc(nameOf(d.dept))}の提案">${esc(STAFF[d.dept].head.name[0])}</span><div class="aim-main"><b>${d.icon} ${esc(d.title)}</b><div class="aim-bar" role="progressbar" aria-valuenow="${pc}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pc}%"></i></div><small>${esc(p.text)}・${pc}%${dueTxt ? `<br>${esc(dueTxt)}` : ''}</small></div>${draft ? '' : `<button class="btn small aim-drop" data-act="aim" data-arg="drop|${esc(g.id)}" title="この目標を取り下げます（罰はありません）">取り下げ</button>`}</div>`;
  }).join('');
  if (!parts.length && !rows) {
    if (!A.rec.length) return '';
    return `<section class="aims"><h2>🎯 市役所との目標 <small>いまは提案がありません</small><button class="btn small" data-act="chron">📜 街の記録</button></h2></section>`;
  }
  const mt = mayorTitle(s);
  return `<section class="aims" aria-label="市役所との目標"><h2>🎯 市役所との目標 <small>${A.active.length} / ${MAX_ACTIVE}・達成 ${A.done.length}${mt ? `・称号「${esc(mt)}」` : ''}</small><button class="btn small" data-act="chron">📜 街の記録</button></h2>${parts.join('')}${rows ? `<div class="aim-list">${rows}</div>` : ''}${monumentsLeft(s) > 0 && !draft ? `<p class="note">記念碑をあと ${monumentsLeft(s)} 基置けます（［施設を建てる］→［寺社・城・歴史］→ 記念碑と小さな広場）。<button class="btn small" data-act="aimmon" data-arg="1">いま置く</button></p>` : ''}</section>`;
}
function complimentFor(id: string): string {
  const C: Record<string, string> = {
    station: '駅前に人が集まるようになりました。', wait0: '「保育園に入れました」という声が窓口に届いています。', safeyear: '1 年間、交通事故で亡くなった方がいませんでした。',
    black3: '財政課も胸を張っています。', school15: '子どもたちが歩いて学校に通えます。', park: '休日の公園がにぎやかです。', marathon: '沿道の応援が途切れませんでした。',
    festival: '浴衣の子どもたちが楽しそうでした。', sat70: '「住みやすくなった」という声が増えました。', fame30: '街の名前を聞く機会が増えました。',
  };
  return C[id] ?? (id.startsWith('pop') ? '街を選んでくれた人が、こんなに増えました。' : '');
}

// ---------------------------------------------------------------- 街の記録（市史）
export function chronicleHtml(s: GameState): string {
  const A = aimsOf(s), recs = A.rec.slice().sort((a, b) => a.m - b.m || REC_DEFS.findIndex(d => d.id === a.id) - REC_DEFS.findIndex(d => d.id === b.id));
  const byYear = new Map<number, AimRec[]>(); for (const r of recs) { const y = Math.floor(r.m / 12) + 1; if (!byYear.has(y)) byYear.set(y, []); byYear.get(y)!.push(r); }
  const goalsDone = A.done.slice().sort((a, b) => a.done - b.done);
  const tl = [...byYear.entries()].map(([y, l]) => `<li class="chr-year"><h3>${y} 年目 <small>${calOf(12 * (y - 1)).y} 年度</small></h3><ol>${l.map(r => { const d = recDef(r.id); return `<li class="chr-item"><span class="chr-ic" aria-hidden="true">${d?.icon ?? '📌'}</span><div><time>${esc(calText(r.m))}</time><b>${esc(d?.name ?? r.id)}</b><p>${esc(r.t)}</p>${r.old ? '<small class="chr-old">この版より前のできごと（あとから記録。日付は分かる範囲）</small>' : ''}${d?.praise && !r.old ? `<small class="chr-praise">${esc(STAFF.sec.head.name)}秘書「${esc(d.praise)}」</small>` : ''}</div></li>`; }).join('')}</ol></li>`).join('');
  const notYet = REC_DEFS.filter(d => !A.rec.some(r => r.id === d.id) && d.id !== 'start');
  const mt = mayorTitle(s);
  return `<div class="dialog chron" role="dialog" aria-modal="true" aria-label="街の記録"><header><small>${esc(s.cityName)}・${esc(ym(s.month))}</small><h2>📜 ${esc(s.cityName)}の記録（市史）</h2></header><div class="body">
    <div class="chr-head"><div><small>記録</small><b>${recs.length}</b></div><div><small>達成した目標</small><b>${A.done.length}</b></div><div><small>記念碑（置ける数）</small><b>${monumentsLeft(s)}</b></div><div class="wide"><small>市長の称号</small><b class="t">${mt ? esc(mt) : 'まだありません'}</b></div></div>
    ${A.titles.length > 1 ? `<p class="note">これまでの称号：${A.titles.map(t => `「${esc(t)}」`).join('')}</p>` : ''}
    ${recs.length ? `<ol class="chr-tl">${tl}</ol>` : '<p class="note">時間を進めると、ここに街の歩みが記録されます。</p>'}
    ${goalsDone.length ? `<h3 class="chr-sub">達成した目標</h3><table class="t"><tr><th>目標</th><th>受けた月</th><th>達成</th></tr>${goalsDone.map(g => `<tr><td>${goalDef(g.id)?.icon ?? ''} ${esc(goalDef(g.id)?.title ?? g.id)}</td><td>${esc(ym(g.at))}</td><td>${esc(ym(g.done))}</td></tr>`).join('')}</table>` : ''}
    <details class="chr-more"><summary>まだの記録（${notYet.length}）</summary><ul>${notYet.map(d => `<li><span aria-hidden="true">${d.icon}</span> <b>${esc(d.name)}</b>：${esc(d.cond)}</li>`).join('')}</ul></details>
    <details class="chr-more"><summary>目標の一覧（市役所が提案する目標と条件）</summary><ul>${GOAL_DEFS.map(d => `<li><span aria-hidden="true">${d.icon}</span> <b>${esc(d.title)}</b>（${esc(STAFF[d.dept].dept)}）：${esc(d.cond)}</li>`).join('')}</ul></details>
    <div class="btnrow"><button class="btn primary" data-act="chron">閉じる</button></div></div></div>`;
}

// ---------------------------------------------------------------- 今年の街（年度末のカード）
export function yearCardHtml(s: GameState, y: number): string {
  const Y = yearSummary(s, y); if (!Y) return '';
  return `<div class="dialog yearcard" role="dialog" aria-modal="true" aria-label="今年の街"><header><small>${esc(s.cityName)}・${Y.cal} 年度（${y} 年目）のまとめ</small><h2>🗓 今年の街</h2></header><div class="body">
    ${say(STAFF.sec.head, yearTalk(s, Y), [], 'st-sec')}
    <div class="yc-grid">
      <div><small>人口</small><b>${n0(Y.pop1)}<i>人</i></b><em class="${Y.pop1 >= Y.pop0 ? 'up' : 'down'}">${signed(Y.pop1 - Y.pop0, ' 人')}</em></div>
      <div><small>暮らしの満足</small><b>${Math.round(Y.sat1 * 100)}<i>%</i></b><em>${signed(Math.round((Y.sat1 - Y.sat0) * 100), ' ポイント')}</em></div>
      <div><small>1 年の収支</small><b class="${(Y.op ?? 0) >= 0 ? 'up' : 'down'}">${Y.op === null ? '―' : signed(Y.op)}<i>万円</i></b><em>資金 ${n0(Y.cash)} 万円</em></div>
      <div><small>待機児童</small><b>${n0(Y.wait1)}<i>人</i></b><em>年度の初め ${n0(Y.wait0)} 人</em></div>
      <div><small>交通事故</small><b>${n0(Y.traffic)}<i>件</i></b><em>${Y.killed === null ? '死者の内訳は記録なし' : `亡くなった人 ${Y.killed} 人`}</em></div>
      <div><small>記録・目標</small><b>${Y.recs.length + Y.goals.length}<i>件</i></b><em>記録 ${Y.recs.length}・目標 ${Y.goals.length}</em></div>
    </div>
    ${Y.recs.length || Y.goals.length ? `<h3 class="chr-sub">今年のできごと</h3><ul class="yc-list">${Y.recs.map(r => `<li><span aria-hidden="true">${recDef(r.id)?.icon ?? '📌'}</span> <time>${esc(calText(r.m))}</time> ${esc(r.t)}</li>`).join('')}${Y.goals.map(g => `<li><span aria-hidden="true">🎯</span> <time>${esc(calText(g.done))}</time> 目標「${esc(goalDef(g.id)?.title ?? g.id)}」を達成</li>`).join('')}</ul>` : ''}
    <div class="btnrow"><button class="btn primary" data-act="yearcard" data-arg="${y}">来年もがんばる</button><button class="btn" data-act="yearcard" data-arg="${y}:chron">街の記録を見る</button></div></div></div>`;
}
function yearTalk(s: GameState, Y: YearSummary): string {
  const d = Y.pop1 - Y.pop0, hi = [...Y.recs.map(r => recDef(r.id)?.name ?? ''), ...Y.goals.map(g => `目標「${goalDef(g.id)?.title ?? ''}」の達成`)].filter(Boolean);
  const pop = d > 0 ? `人口は ${n0(d)} 人増えて ${n0(Y.pop1)} 人になりました。` : d < 0 ? `人口は ${n0(-d)} 人減って ${n0(Y.pop1)} 人です。` : `人口は ${n0(Y.pop1)} 人で、ほぼ横ばいでした。`;
  const fin = Y.op === null ? '' : Y.op >= 0 ? `収支は ${n0(Y.op)} 万円の黒字です。` : `収支は ${n0(-Y.op)} 万円の赤字でした。来年度はやりくりを見直しましょう。`;
  const top = hi.length ? `今年のいちばんは、${hi.slice(0, 3).join('、')}です。` : '大きな節目はありませんでしたが、街は一歩ずつ育っています。';
  return `市長、${Y.cal} 年度の${s.cityName}をまとめました。${pop}${fin}${top}来年も、よろしくお願いします。`;
}

// ---------------------------------------------------------------- 記録の知らせ（画面の上のカード）
export function recToastHtml(r: AimRec): string {
  const d = recDef(r.id);
  return `<span class="rt-ic" aria-hidden="true">${d?.icon ?? '📌'}</span><div><small>街の記録に残りました・${esc(calText(r.m))}</small><b>${esc(d?.name ?? '')}</b><p>${esc(r.t)}</p></div>`;
}
