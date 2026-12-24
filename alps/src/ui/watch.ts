// 「眺める」モードの札とカメラ：止まっているあいだ、まわりをゆっくり見回し、名前・解説・見える山を出す
import type { GameState } from '../sim/state.ts';
import { CAM_HOME, comfort } from './comfort.ts';

interface Opts { cam: { yaw: number; pitch: number; dist: number; manual?: number }; peaks(): { name: string; km: number }[]; next(s: GameState): void }
const ICON = { peak: '⛰', hut: '🏠', view: '👀', spot: '📍' };

export function createWatchCard(el: HTMLElement, o: Opts) {
  let cur: object | null = null, back = { pitch: 0.3, dist: 9 }, view = comfort.cam, seeT = 0;
  const seen = new Map<string, number>();
  return {
    update(s: GameState, dt: number) {
      const st = s.watch?.stop ?? null;
      if (st !== cur) {
        // 見回しているあいだに視点を選び直していたら、選んだ方へ
        if (cur) { const b = view === comfort.cam ? back : CAM_HOME[comfort.cam]; o.cam.pitch = b.pitch; o.cam.dist = b.dist; }
        cur = st;
        el.classList.toggle('hidden', !st);
        document.body.classList.toggle('watchStop', !!st);
        if (!st) return;
        back = { pitch: o.cam.pitch, dist: o.cam.dist }; view = comfort.cam;
        seen.clear(); seeT = 0;
        el.innerHTML = `<b></b><small></small><p class="wcT"></p><p class="wcSee"></p><button>先へ進む ▶</button>`;
        el.querySelector('b')!.textContent = `${ICON[st.kind]} ${st.name}`;
        el.querySelector('small')!.textContent = `標高 ${st.alt.toLocaleString()} m`;
        el.querySelector('.wcT')!.textContent = st.text;
        el.querySelector('button')!.addEventListener('click', () => o.next(s));
      }
      if (!st || !dt) return;
      // 見回す：山頂と稜線では 1 周、ほかは少しだけ。酔いにくい設定では半分の速さ。指で動かしたら、しばらく任せる
      const wide = st.kind === 'peak' || st.kind === 'view', k = Math.min(1, dt * 1.2);
      if (!(o.cam.manual && o.cam.manual > 0)) {
        o.cam.yaw += dt * (wide ? 0.27 : 0.09) * (comfort.calm ? 0.5 : 1);
        o.cam.pitch += ((wide ? 0.1 : 0.16) - o.cam.pitch) * k;
        o.cam.dist += ((wide ? 7 : 13) - o.cam.dist) * k;
      }
      if (wide && (seeT -= dt) <= 0) {
        seeT = 0.8;
        for (const p of o.peaks()) if (p.name !== st.name) seen.set(p.name, p.km);
        const l = [...seen].sort((a, b) => a[1] - b[1]).slice(0, 7);
        el.querySelector('.wcSee')!.textContent = l.length ? `見える山：${l.map(([n, km]) => `${n}（${km < 10 ? km.toFixed(1) : Math.round(km)} km）`).join('・')}` : '';
      }
    },
  };
}
