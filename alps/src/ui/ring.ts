// 右下の「◎ 行動」から開く輪のメニュー（休憩・食べる・飲む・持ち物・ペース・景色・視点・撮る・かぶる）
// ・押して離す：輪が開いたままになる。項目を押すと決まる。外を押すか、もう一度「行動」を押すと閉じる
// ・押したまま指を払う：払った向きの項目が光り、指を離すと決まる（いちいち開いて押さなくてよい）
// 項目の場所はいつも同じ（上が「飲む」、右回りに 食べる・休憩・ペース…）なので、慣れると見ずに払える

export interface Ring {
  open(): void;
  close(): void;
  isOpen(): boolean;
}

export function createRing(): Ring {
  const $ = (id: string) => document.getElementById(id) as HTMLElement;
  const btn = $('aRing'), root = $('ring'), wheel = $('ringWheel');
  const nameEl = $('ringName'), tipEl = $('ringTip');
  const items = () => Array.from(wheel.querySelectorAll<HTMLButtonElement>('button')).filter((b) => !b.classList.contains('hidden'));
  let on = false;
  let angles: number[] = [];
  let pick = -1;
  let drag: { id: number; x: number; y: number; moved: boolean } | null = null;
  const DEAD = 22;

  const nameOf = (b: HTMLButtonElement) => b.dataset.name || b.title || b.querySelector('small')?.textContent || '';
  function setPick(i: number) {
    pick = i;
    const its = items();
    its.forEach((b, k) => b.classList.toggle('pick', k === i));
    const b = its[i];
    nameEl.textContent = b ? nameOf(b) : '行動';
    tipEl.textContent = b ? (b.disabled ? 'いまは使えない' : drag ? '離すと決まる' : '') : drag ? '払って選ぶ' : '押して選ぶ';
  }

  /** 輪を (x, y) のまわりに置く。画面の端では、輪がはみ出さないように内側へずらす */
  function place(x: number, y: number) {
    const W = innerWidth, H = innerHeight;
    const R = Math.round(Math.max(76, Math.min(112, Math.min(W, H) / 2 - 46)));
    const m = R + 36;
    const cx = Math.min(W - m, Math.max(m, x)), cy = Math.min(H - m, Math.max(m, y));
    wheel.style.left = `${cx}px`;
    wheel.style.top = `${cy}px`;
    wheel.style.setProperty('--R', `${R}px`);
    const its = items();
    angles = its.map((_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / its.length);
    its.forEach((b, i) => {
      b.style.setProperty('--tx', `${(Math.cos(angles[i]) * R).toFixed(1)}px`);
      b.style.setProperty('--ty', `${(Math.sin(angles[i]) * R).toFixed(1)}px`);
    });
  }

  function open() {
    const r = btn.getBoundingClientRect();
    place(r.left + r.width / 2, r.top + r.height / 2);
    on = true;
    root.classList.remove('hidden');
    btn.classList.add('on');
    btn.setAttribute('aria-expanded', 'true');
    // 次のフレームで開く動き（縮んだ所から広がる）
    root.classList.remove('shown');
    requestAnimationFrame(() => root.classList.add('shown'));
    setPick(-1);
  }
  function close() {
    if (!on) return;
    on = false;
    drag = null;
    root.classList.add('hidden');
    root.classList.remove('shown');
    btn.classList.remove('on');
    btn.setAttribute('aria-expanded', 'false');
    items().forEach((b) => b.classList.remove('pick'));
  }

  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (on) { close(); return; }
    open();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    try { btn.setPointerCapture(e.pointerId); } catch { /* 取れなくても動く */ }
    setPick(-1);
  });
  btn.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) < DEAD) { if (drag.moved) setPick(-1); return; }
    drag.moved = true;
    const a = Math.atan2(dy, dx);
    let best = -1, bd = Infinity;
    angles.forEach((t, i) => {
      const d = Math.abs(Math.atan2(Math.sin(a - t), Math.cos(a - t)));
      if (d < bd) { bd = d; best = i; }
    });
    setPick(best);
  });
  const release = (e: PointerEvent, cancel: boolean) => {
    if (!drag || e.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag = null;
    // 払わずに離した（タップ）：開いたまま、押して選ぶ
    if (!moved && !cancel) { setPick(-1); return; }
    const b = items()[pick];
    close();
    if (b && !b.disabled && !cancel) b.click();
  };
  btn.addEventListener('pointerup', (e) => release(e, false));
  btn.addEventListener('pointercancel', (e) => release(e, true));
  // キーボード（Enter・スペース）や、プログラムからの click では開け閉めだけ
  btn.addEventListener('click', (e) => { if (e.detail === 0) (on ? close() : open()); });

  // 開いているとき：項目を押したら閉じる。外（暗い所）を押したら閉じる
  wheel.addEventListener('click', (e) => { if ((e.target as Element).closest('button')) close(); });
  root.addEventListener('pointerdown', (e) => { if (e.target === root) { e.preventDefault(); close(); } });
  wheel.addEventListener('pointerover', (e) => {
    if (drag) return;
    const b = (e.target as Element).closest('button');
    const i = b ? items().indexOf(b as HTMLButtonElement) : -1;
    if (i >= 0) setPick(i);
  });
  addEventListener('keydown', (e) => { if (on && e.code === 'Escape') { e.stopPropagation(); close(); } }, true);
  addEventListener('resize', () => { if (on) close(); });

  return { open, close, isOpen: () => on };
}
