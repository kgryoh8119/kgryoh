// 起動：地形を作り、装備を選んで出発。キー入力 → シミュレーション → 描画
import { generateTerrain, cloneTerrain, type Terrain } from './sim/terrain.ts';
import { newGame, step, isEnded, type Action, type Input } from './sim/game.ts';
import type { GameState } from './sim/state.ts';
import { createView } from './render/view.ts';
import { createHud } from './ui/hud.ts';
import { createPacking, type PackChoice } from './ui/packing.ts';
import { pickSources, spawnRock } from './sim/rockfall.ts';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const view = createView(canvas, document.getElementById('labels')!);
const hud = createHud();
let base: Terrain | null = null;
let state: GameState | null = null;
let lastChoice: PackChoice | null = null;

const packing = createPacking((c) => start(c));

// ---------------------------------------------------------------- 開始・終了

function start(c: PackChoice) {
  if (!base) return;
  lastChoice = c;
  // 崩落で地形が変わるので、毎回まっさらな地形の写しから始める
  state = newGame({ terrain: cloneTerrain(base), items: c.items, weather: c.weather, start: c.start });
  state.events.length = 0;
  view.setTerrain(state.terrain);
  view.hiker.setGear(state);
  view.cam.yaw = state.player.heading;
  view.cam.pitch = 0.36;
  if (c.start !== 'start') {
    // 小屋から出発するときは南（縦走の向き）を向く
    view.cam.yaw = 0;
  }
  hud.reset(state);
  hud.show(true);
  packing.close();
  document.getElementById('end')!.classList.add('hidden');
}

function showEnd(s: GameState) {
  const p = s.player;
  const title: Record<string, string> = {
    goal: '縦走成功', escaped: 'エスケープ成功', rescued: '救助・生還', dead: '遭難死',
  };
  document.getElementById('endTitle')!.textContent = title[p.mode] ?? '';
  document.getElementById('endText')!.textContent = s.log[s.log.length - 1]?.text ?? '';
  const st = s.stats;
  const rows: [string, string][] = [
    ['行動時間（ゲーム内）', `${Math.floor((s.t * 20) / 3600)}時間${Math.floor(((s.t * 20) % 3600) / 60)}分`],
    ['歩いた距離', `${(st.dist / 1000).toFixed(2)} km`],
    ['最高到達点', `${st.maxAlt.toFixed(0)} m`],
    ['つまずき・転倒', `${st.slips} 回`],
    ['滑落', `${st.slides} 回`],
    ['落石に当たった', `${st.rockHits} 回`],
    ['最低体力', `${Math.max(0, st.minHp).toFixed(0)}`],
  ];
  document.getElementById('endStats')!.innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  document.getElementById('end')!.classList.remove('hidden');
}

document.getElementById('retryBtn')!.addEventListener('click', () => lastChoice && start(lastChoice));
document.getElementById('repackBtn')!.addEventListener('click', () => {
  document.getElementById('end')!.classList.add('hidden');
  hud.show(false);
  state = null;
  if (base) view.setTerrain(base);
  packing.open();
});

// ---------------------------------------------------------------- 入力

const held = new Set<string>();
const queued: Action[] = [];
const KEY_ACTIONS: Record<string, Action> = {
  KeyQ: 'quake', KeyF: 'slip', KeyV: 'weather', Space: 'arrest', KeyG: 'down', KeyR: 'rain',
  KeyH: 'aid', KeyB: 'bivouac', KeyT: 'rescue', KeyC: 'careful',
};

addEventListener('keydown', (e) => {
  if (!state || (e.target as HTMLElement).tagName === 'SELECT') return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  held.add(e.code);
  if (e.repeat) return;
  const a = KEY_ACTIONS[e.code];
  if (a) queued.push(a);
  if (e.code === 'KeyM') hud.toggleMap();
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());

for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('#test button[data-a]'))) {
  b.addEventListener('click', () => { queued.push(b.dataset.a as Action); b.blur(); });
}

function readInput(): Input {
  let f = 0, r = 0;
  if (held.has('KeyW') || held.has('ArrowUp')) f += 1;
  if (held.has('KeyS') || held.has('ArrowDown')) f -= 1;
  if (held.has('KeyD') || held.has('ArrowRight')) r += 1;
  if (held.has('KeyA') || held.has('ArrowLeft')) r -= 1;
  const [fx, fz] = view.forward();
  // 画面の右 = 前 × 上
  const rx = -fz, rz = fx;
  const actions = queued.splice(0);
  return { mx: fx * f + rx * r, mz: fz * f + rz * r, hurry: held.has('ShiftLeft') || held.has('ShiftRight'), actions };
}

// カメラ：ドラッグで回す・ホイールで寄る
let drag: { x: number; y: number } | null = null;
let dragging = 0;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  view.cam.yaw -= (e.clientX - drag.x) * 0.006;
  view.cam.pitch = Math.max(-0.15, Math.min(1.35, view.cam.pitch + (e.clientY - drag.y) * 0.005));
  drag = { x: e.clientX, y: e.clientY };
  dragging = 1.5;
});
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  view.cam.dist = Math.max(4, Math.min(90, view.cam.dist * Math.exp(e.deltaY * 0.0012)));
}, { passive: false });
addEventListener('resize', () => view.resize());

// ---------------------------------------------------------------- ループ

let last = performance.now();
let ended = false;
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const s = state;
  if (s) {
    const input = readInput();
    // 前に進んでいるときは、カメラがゆっくり背中側へ回り込む
    dragging = Math.max(0, dragging - dt);
    if (!drag && dragging <= 0 && s.player.moving && held.has('KeyW') && !held.has('KeyA') && !held.has('KeyD')) {
      let d = s.player.heading - view.cam.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      view.cam.yaw += d * Math.min(1, dt * 0.9);
    }
    // シミュレーションは 1 回 0.05 秒まで
    let rest = dt;
    let first = true;
    while (rest > 1e-6) {
      const h = Math.min(0.05, rest);
      step(s, first ? input : { ...input, actions: [] }, h);
      first = false;
      rest -= h;
    }
    for (const e of s.events) {
      hud.event(e, s);
      if (e.type === 'end') ended = true;
    }
    s.events.length = 0;
    hud.update(s, dt);
    if (ended && isEnded(s)) {
      ended = false;
      setTimeout(() => state === s && showEnd(s), 1800);
    }
  }
  view.render(s, dt);
  requestAnimationFrame(frame);
}

// 地形づくりは 1 秒ほどかかるので、画面を出してから
setTimeout(() => {
  const t0 = performance.now();
  base = generateTerrain({ seed: 3180 });
  view.setTerrain(base);
  const warps = document.getElementById('warps')!;
  for (const pl of base.places) {
    const b = document.createElement('button');
    b.textContent = pl.name.replace(/（.*）|\s.*$/, '');
    b.title = pl.name;
    b.addEventListener('click', () => { queued.push(`warp:${pl.id}`); b.blur(); });
    warps.appendChild(b);
  }
  packing.ready();
  console.info(`terrain ${(performance.now() - t0).toFixed(0)} ms`);
  requestAnimationFrame(frame);
}, 30);

// 確認用（ブラウザの開発者ツール・自動テストから触れる）
(window as unknown as { __alps: unknown }).__alps = {
  get state() { return state; },
  view,
  start: (c?: Partial<PackChoice>) => start({ ...packing.choice, ...c }),
  act: (a: Action) => queued.push(a),
  hold: (code: string, on = true) => (on ? held.add(code) : held.delete(code)),
  /** 上の斜面から石を落とす（当たり判定・ヘルメットの確認用） */
  dropRocks: (n = 5, r = 0.3) => {
    if (!state) return 0;
    let k = 0;
    for (const src of pickSources(state, n)) if (spawnRock(state, src.x, src.z, r, 3)) k++;
    return k;
  },
};
