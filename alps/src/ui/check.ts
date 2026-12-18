// 確認モード：山・小屋・登山口・槍の穂先の見どころを一覧から選んで、空から自由に見て回る
import type { Terrain, Place } from '../sim/terrain.ts';
import { heightAt, placeByName } from '../sim/terrain.ts';
import { SEASONS, type SeasonId } from '../sim/season.ts';

export interface Spot {
  group: string;
  name: string;
  /** 見る点と、そこを見るカメラ（向き・見下ろす角度・距離） */
  focus: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  dist: number;
  /** 自分が立つ所（なければ近くの登山道） */
  stand?: { x: number; z: number };
  /** 始める地点（地名） */
  place: string;
}

/** カメラの位置 from から look を見る、をカメラの向き・角度・距離に直す（[x, z, y] の並び） */
export function aim(from: [number, number, number], look: [number, number, number]) {
  const dx = look[0] - from[0], dz = look[1] - from[1], dy = look[2] - from[2];
  const dist = Math.max(1, Math.hypot(dx, dy, dz));
  return { focus: { x: look[0], y: look[2], z: look[1] }, yaw: Math.atan2(dx, dz), pitch: Math.asin(Math.max(-1, Math.min(1, -dy / dist))), dist };
}

/** 一覧に出す場所 */
export function checkSpots(t: Terrain): Spot[] {
  const out: Spot[] = [];
  const Y = t.yari;
  if (Y) {
    // 穂先の座標：W(u, r) = 山頂 + 取り付きの向き * r + 右 * u
    const W = (u: number, r: number): [number, number] => [Y.x + Y.fx * r + Y.rx * u, Y.z + Y.fz * r + Y.rz * u];
    const g = (x: number, z: number) => heightAt(t, x, z);
    const G = '槍の穂先';
    const add = (name: string, from: [number, number, number], look: [number, number, number], stand?: [number, number]) =>
      out.push({ group: G, name, ...aim(from, look), place: '槍ヶ岳', stand: stand && { x: stand[0], z: stand[1] } });
    const hut = placeByName(t, '槍ヶ岳山荘');
    if (hut) {
      const dx = Y.x - hut.x, dz = Y.z - hut.z, l = Math.hypot(dx, dz) || 1;
      const x = hut.x + (dx / l) * 30 - (dz / l) * 6, z = hut.z + (dz / l) * 30 + (dx / l) * 6;
      add('山荘の前の広場から', [x, z, g(x, z) + 1.6], [Y.x, Y.z, Y.y - 22], [x + (dx / l) * 3, z + (dz / l) * 3]);
    }
    {
      const [x, z] = W(0.5, 75), [lx, lz] = W(-2, 20);
      add('取り付き（肩）から見上げる', [x, z, g(x, z) + 1.6], [lx, lz, 3150], W(0.5, 72));
    }
    {
      const [x, z] = W(0.5, 70.5), [lx, lz] = W(0, 63.5);
      add('取り付きのペンキの印（↑・×）', [x, z, g(x, z) + 1.7], [lx, lz, g(lx, lz)]);
    }
    {
      const [x, z] = W(-22, 58), [lx, lz] = W(-4.5, 46.6);
      add('1 本目のハシゴ（約 7 m）', [x, z, 3123], [lx, lz, 3117]);
    }
    {
      const [x, z] = W(-45, 30), [lx, lz] = W(-4, 24);
      add('西から：登り専用の道', [x, z, 3150], [lx, lz, 3146]);
    }
    {
      const [x, z] = W(45, 30), [lx, lz] = W(4, 24);
      add('東から：下り専用の道', [x, z, 3150], [lx, lz, 3146]);
    }
    {
      const [x, z] = W(-0.2, 8.5), [lx, lz] = W(0, 1.5);
      add('頂上直下の 2 段のハシゴ（下から）', [x, z, 3164.5], [lx, lz, 3177]);
    }
    {
      const [x, z] = W(14, 6), [lx, lz] = W(0, 3);
      add('2 段のハシゴを横から', [x, z, 3176], [lx, lz, 3172]);
    }
    {
      const [x, z] = W(0.3, -0.6), [lx, lz] = W(0, 2.2);
      add('頂上の出口から見下ろす', [x, z, 3181.7], [lx, lz, 3178.5], W(-1.5, 0.3));
    }
    {
      const [x, z] = W(4.5, 2.5);
      add('山頂の岩場と祠', [x, z, 3182.6], [Y.shrine.x, Y.shrine.z, 3180.2], W(1.2, -0.6));
    }
    {
      const [x, z] = W(-60, 140);
      add('遠くから全体', [x, z, 3175], [Y.x, Y.z, 3140]);
    }
    out.push({ group: G, name: '真上から', focus: { x: Y.x, y: 3140, z: Y.z }, yaw: Math.atan2(-Y.fx, -Y.fz), pitch: 1.45, dist: 170, place: '槍ヶ岳' });
  }
  // 山頂・小屋・登山口（地名の一覧から）
  const sw = Math.PI * 0.85;
  const fromPlaces = (group: string, ps: Place[], dist: number, pitch: number, up: number) => {
    for (const p of ps) {
      const top = p.top ?? { x: p.x, z: p.z, y: p.y };
      out.push({ group, name: p.name, focus: { x: p.x, y: p.y + up, z: p.z }, yaw: sw, pitch, dist, place: p.name, stand: p.kind === 'peak' ? { x: top.x, z: top.z } : undefined });
    }
  };
  const named = (k: Place['kind']) => t.places.filter((p) => p.kind === k);
  fromPlaces('山頂', named('peak').sort((a, b) => b.y - a.y), 150, 0.38, 2);
  fromPlaces('山小屋', named('hut'), 75, 0.42, 3);
  fromPlaces('登山口・下山口', named('trailhead'), 110, 0.5, 2);
  fromPlaces('難所・名所', t.places.filter((p) => p.kind === 'col' || p.kind === 'rock' || p.kind === 'ridge' || p.kind === 'landmark'), 110, 0.45, 2);
  return out;
}

export const CHECK_HOURS = [5, 7, 9, 12, 15, 17, 19, 22];
export const hourText = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

/** 一覧の画面を作る */
export function renderCheckList(
  el: HTMLElement, spots: Spot[], sel: { season: SeasonId; hour: number },
  onPick: (sp: Spot, season: SeasonId, hour: number) => void,
) {
  el.innerHTML = '';
  const intro = document.createElement('p');
  intro.className = 'ckIntro';
  intro.textContent = '見たい場所を選ぶと、空から自由に見て回れます（人・動物・事故は出ません）。「ここに立つ」で、その場所を歩いて確かめることもできます。';
  el.append(intro);
  const row = document.createElement('div');
  row.className = 'ckOpts';
  const seasonSel = document.createElement('select');
  for (const [id, d] of Object.entries(SEASONS)) seasonSel.add(new Option(d.label, id, false, id === sel.season));
  seasonSel.addEventListener('change', () => { sel.season = seasonSel.value as SeasonId; });
  const hourSel = document.createElement('select');
  for (const h of CHECK_HOURS) hourSel.add(new Option(`${hourText(h)}`, String(h), false, h === sel.hour));
  hourSel.addEventListener('change', () => { sel.hour = +hourSel.value; });
  const lab = (t: string, c: HTMLElement) => { const l = document.createElement('label'); l.append(t, c); return l; };
  row.append(lab('季節 ', seasonSel), lab('時刻 ', hourSel));
  el.append(row);
  const groups = [...new Set(spots.map((s) => s.group))];
  for (const gname of groups) {
    const h = document.createElement('h2');
    h.className = 'ckGroup';
    h.textContent = gname;
    const box = document.createElement('div');
    box.className = 'ckGrid';
    for (const sp of spots.filter((s) => s.group === gname)) {
      const b = document.createElement('button');
      b.textContent = sp.name;
      b.dataset.spot = `${gname}/${sp.name}`;
      b.addEventListener('click', () => onPick(sp, sel.season, sel.hour));
      box.append(b);
    }
    el.append(h, box);
  }
}
