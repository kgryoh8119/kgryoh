// 小槍（sim/koyari.ts）の画面：山荘の板に出す申し込みと、登っているあいだの札（進みぐあい・操作の案内・ボタン）
import { koyariNeeds, koyariRail, KOYARI_HUT, type KoyariStage } from '../sim/koyari.ts';
import type { Action } from '../sim/game.ts';
import type { GameState } from '../sim/state.ts';

const TITLE: Record<KoyariStage, string> = { go: '小槍へ：ガレ場を横切る', up: '小槍を登る', top: '小槍の頂上', down: '懸垂下降', back: '山荘へ戻る' };
const HOW: Record<KoyariStage, string> = {
  go: '前に倒すと、決まった道を進みます', up: '前に倒すと登ります。横に外れると落ちます', top: '立てるのは 2 人ほどです',
  down: '谷の側へ少しずつ倒すと下ります。放すと止まります', back: '前に倒すと、来た道を戻ります',
};

/** 山荘の板の「小槍に登る」。登れる条件を並べ、そろっていれば申し込める */
export function koyariSection(s: GameState, hut: string, btn: (label: string, sub: string, a: Action, on?: boolean, disabled?: boolean) => HTMLElement): (HTMLElement | string)[] | null {
  if (hut !== KOYARI_HUT || !koyariRail(s.terrain) || s.sandbox) return null;
  const list = koyariNeeds(s, false), ok = list.every((q) => q.ok);
  const ul = (l: typeof list) => `<ul class="need">${l.map((q) => `<li class="${q.ok ? 'ok' : 'ng'}">${q.ok ? '○' : '✕'} ${q.text}</li>`).join('')}</ul>`;
  const out: (HTMLElement | string)[] = ['<p class="note">穂先の西の岩峰。一般の登山道はなく、ロープを結んで登り、懸垂下降で下ります（約 2 時間）。仲間は山荘で待ちます。</p>', ul(list), btn('🧗 ガイドと小槍に登る', ok ? '14,000 円・約 2 時間' : '条件がそろっていない', 'koyari:guide', false, !ok)];
  if (s.canLead) { const l2 = koyariNeeds(s, true), ok2 = l2.every((q) => q.ok); out.push(ul(l2.slice(4)), btn('自分たちで登る', ok2 ? '落ちると 3 m ほど止まらない' : '条件がそろっていない', 'koyari:lead', false, !ok2)); }
  return out;
}

export function createKoyariCard(o: { act: (a: Action) => void; dance: () => boolean; canDance: () => boolean; /** 段階が変わったら、壁（進む先）が見える向きへカメラを回す */ face: (yaw: number) => void }) {
  const el = document.getElementById('koy')!, head = document.getElementById('koyHead')!, bar = document.getElementById('koyBar')!, btns = document.getElementById('koyBtns')!;
  let key = '', st = '';
  const add = (text: string, f: () => void, off = false) => { const b = document.createElement('button'); b.textContent = text; b.disabled = off; b.addEventListener('click', f); btns.append(b); };
  return (s: GameState | null) => {
    const k = s?.koyari && s.player.mode === 'walk' ? s.koyari : null, r = k && koyariRail(s!.terrain);
    if (!k || !r) { if (key) { key = ''; el.classList.add('hidden'); document.body.classList.remove('koyari'); } st = ''; return; }
    const f = k.stage === 'go' ? k.u / r.foot : k.stage === 'up' ? (k.u - r.foot) / (r.upLen - r.foot) : k.stage === 'down' ? k.u / r.downLen : k.stage === 'back' ? 1 - k.u / r.foot : 1;
    if (st !== k.stage) { st = k.stage; if (k.stage !== 'top') o.face(s!.player.heading + (k.stage === 'down' ? Math.PI : 0)); }
    bar.style.width = `${Math.round(f * 100)}%`;
    const fast = k.stage === 'down' && k.v > 0.7, off = Math.abs(k.lat) > 0.9, auto = !!s!.auto;
    const now = `${k.stage}|${fast}|${off}|${auto}|${k.danced}`;
    if (now === key) return;
    key = now;
    el.classList.remove('hidden'); document.body.classList.add('koyari');
    el.classList.toggle('warn', fast || off);
    head.innerHTML = `<b>🧗 ${TITLE[k.stage]}</b><span>${fast ? '速すぎます。少し戻してください' : off ? `ルートから外れています。${k.lat > 0 ? '左' : '右'}へ戻ってください` : auto ? '自動で進んでいます' : HOW[k.stage]}</span>`;
    bar.parentElement!.classList.toggle('hidden', k.stage === 'top');
    btns.innerHTML = '';
    if (k.stage === 'top') {
      const can = o.canDance();
      add(can ? '💃 アルペン踊り' : '💃 踊り（槍ヶ岳に登って下山すると覚える）', () => { if (o.dance()) o.act('koyari:dance'); }, !can);
      add('📷 写真', () => o.act('photo'));
      add('懸垂下降で下りる', () => o.act('koyari:rappel'));
    } else {
      add(auto ? '止まる' : k.stage === 'down' ? '一定の速さで下りる' : '声に合わせて進む', () => o.act('auto'));
      if (k.stage === 'go' || k.stage === 'up') add('やめて戻る', () => o.act('koyari:quit'));
    }
  };
}
