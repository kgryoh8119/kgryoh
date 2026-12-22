// 入力：画面左下のスティック（指）・キーボード（WASD・矢印）・画面をなぞって視点を回す・2 本指で寄る／引く
import type { CamState } from '../render/view.ts';

export interface Controls {
  /** 前後・左右（-1〜1） */
  move(): { f: number; r: number; hurry: boolean };
  held: Set<string>;
  /** スティックを外から動かす（自動テスト用） */
  setStick(f: number, r: number): void;
  enabled: boolean;
}

export function createControls(canvas: HTMLCanvasElement, cam: CamState, onKey: (code: string) => void): Controls {
  const held = new Set<string>();
  const joy = document.getElementById('joy')!;
  const base = document.getElementById('joyBase')!;
  const knob = document.getElementById('joyKnob')!;
  let stick = { f: 0, r: 0 };
  let stickId: number | null = null;
  let center = { x: 0, y: 0 };
  let forced: { f: number; r: number } | null = null;
  const R = 52;

  const ctl: Controls = {
    held,
    enabled: true,
    move() {
      if (forced) return { ...forced, hurry: false };
      let f = stick.f, r = stick.r;
      if (held.has('KeyW') || held.has('ArrowUp')) f += 1;
      if (held.has('KeyS') || held.has('ArrowDown')) f -= 1;
      if (held.has('KeyD') || held.has('ArrowRight')) r += 1;
      if (held.has('KeyA') || held.has('ArrowLeft')) r -= 1;
      const l = Math.hypot(f, r);
      if (l > 1) { f /= l; r /= l; }
      return { f, r, hurry: held.has('ShiftLeft') || held.has('ShiftRight') || Math.hypot(stick.f, stick.r) > 0.98 };
    },
    setStick(f, r) { forced = f || r ? { f, r } : null; },
  };

  // ---- スティック
  const setKnob = (dx: number, dy: number) => { knob.style.transform = `translate(${dx}px, ${dy}px)`; };
  joy.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId;
    joy.setPointerCapture(e.pointerId);
    joy.classList.add('active');
    // 指を置いた所にスティックを出す
    const jr = joy.getBoundingClientRect();
    const bw = base.offsetWidth;
    const x = Math.max(bw / 2 + 6, Math.min(jr.width - bw / 2 - 6, e.clientX - jr.left));
    const y = Math.max(bw / 2 + 6, Math.min(jr.height - bw / 2 - 6, e.clientY - jr.top));
    base.style.left = `${x - bw / 2}px`;
    base.style.top = `${y - bw / 2}px`;
    base.style.bottom = 'auto';
    center = { x: jr.left + x, y: jr.top + y };
    e.preventDefault();
  });
  joy.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - center.x, dy = e.clientY - center.y;
    const l = Math.hypot(dx, dy);
    if (l > R) { dx *= R / l; dy *= R / l; }
    setKnob(dx, dy);
    const dz = 0.12;
    const fx = dx / R, fy = -dy / R;
    const m = Math.hypot(fx, fy);
    stick = m < dz ? { f: 0, r: 0 } : { f: fy, r: fx };
  });
  const endStick = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    stick = { f: 0, r: 0 };
    setKnob(0, 0);
    joy.classList.remove('active');
    base.style.left = ''; base.style.top = ''; base.style.bottom = '';
  };
  joy.addEventListener('pointerup', endStick);
  joy.addEventListener('pointercancel', endStick);

  // ---- 視点（1 本指でなぞる・2 本指で寄る）。確認モード（free）は遠くまで引ける
  const maxDist = () => (cam.mode === 'free' ? 2500 : 600);
  const ptrs = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  canvas.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    if (ptrs.size === 1) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      const k = cam.mode === 'look' ? 0.0045 : 0.006;
      cam.yaw += dx * k * (cam.mode === 'look' ? 1 : -1);
      const lo = cam.mode === 'look' ? -1.2 : cam.mode === 'free' ? -1.2 : -0.25, hi = cam.mode === 'look' ? 1.2 : cam.mode === 'free' ? 1.5 : 1.45;
      cam.pitch = Math.max(lo, Math.min(hi, cam.pitch + dy * 0.005));
      cam.manual = 2.5;
    } else if (ptrs.size === 2) {
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0) cam.dist = Math.max(2.5, Math.min(maxDist(), cam.dist * (pinch / d)));
      pinch = d;
      return;
    }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  const up = (e: PointerEvent) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = 0; };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    cam.dist = Math.max(2.5, Math.min(maxDist(), cam.dist * Math.exp(e.deltaY * 0.0012)));
  }, { passive: false });

  // ---- キーボード
  addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    held.add(e.code);
    if (!e.repeat) onKey(e.code);
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear());

  return ctl;
}
