// 車いす部門（東京：9:05 スタート、マラソン号砲の 5 分前）。
// 人数・タイム分布は推定（出走数は未確認。数十人規模、制限 2 時間 10 分以内に収まる分布）。
// 人数表示・結果・密度・先頭判定には混ぜない（ペースセッターと同じ別枠で描く）。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface WheelRacer {
  /** スタートラインを越える時刻（0:00 からの秒） */
  cross: number;
  /** ゴール時刻（同上） */
  finish: number;
  /** コース中心から左への横位置（m） */
  side: number;
  /** スタート前の列でラインの後ろ何 m にいるか */
  back: number;
  phase0: number;
}

/** 車いす部門の出走計画（推定）：36 人、記録 1:24〜2:08（制限 2:10 以内） */
export function planWheelchairs(gun: number): WheelRacer[] {
  const N = 36;
  const out: WheelRacer[] = [];
  for (let i = 0; i < N; i++) {
    const row = Math.floor(i / 6), col = i % 6;
    // 記録（分）：先頭集団は 1:24 前後、後ろほど間隔が開いて最後尾 2:08
    const minutes = 84 + 44 * Math.pow(i / (N - 1), 1.6) + ((i * 37) % 5 - 2) * 0.4;
    const cross = gun - 300 + row * 2; // 9:05 スタート、列の後ろは少し遅れてラインへ
    out.push({
      cross,
      finish: cross + minutes * 60,
      side: 2.2 + col * 1.15, // 給水机（左 9.6m）と重ならない範囲
      back: 4 + row * 2.4,
      phase0: (i * 2.399) % (Math.PI * 2),
    });
  }
  return out;
}

/** レーサー型車いすの形（頂点色付き、+z が前、地面が y=0、シート面は約 0.40m）。
 *  大きな後輪 2（キャンバー付き）＋プッシュリム、小さい前輪 1、低いシート、フレーム、フットレスト */
export function wheelchairGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, c: number) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute('uv');
    const col = new THREE.Color(c), n = ng.getAttribute('position').count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    ng.setAttribute('color', new THREE.BufferAttribute(a, 3));
    parts.push(ng);
  };
  const TIRE = 0x1a1a1c, RIM = 0xb9bec6, FRAME = 0x2a4a8a, SEAT = 0x22242a;
  // 後輪（半径 0.34m、キャンバー 7°）とプッシュリム・スポーク
  for (const sx of [-1, 1]) {
    const camber = -sx * 0.12;
    const wheel = new THREE.TorusGeometry(0.34, 0.018, 6, 24);
    wheel.rotateY(Math.PI / 2); wheel.rotateZ(camber); wheel.translate(sx * 0.32, 0.345, -0.06);
    add(wheel, TIRE);
    const rim = new THREE.TorusGeometry(0.275, 0.011, 5, 20);
    rim.rotateY(Math.PI / 2); rim.rotateZ(camber); rim.translate(sx * 0.365, 0.345, -0.06);
    add(rim, RIM);
    for (let k = 0; k < 3; k++) {
      const spoke = new THREE.BoxGeometry(0.012, 0.66, 0.012);
      spoke.rotateX(k * Math.PI / 3); spoke.rotateZ(camber); spoke.translate(sx * 0.32, 0.345, -0.06);
      add(spoke, RIM);
    }
    const hub = new THREE.CylinderGeometry(0.035, 0.035, 0.07, 8);
    hub.rotateZ(Math.PI / 2); hub.translate(sx * 0.32, 0.345, -0.06);
    add(hub, RIM);
    // 車軸からシートへのステー
    const stay = new THREE.BoxGeometry(0.03, 0.03, 0.34);
    stay.rotateX(0.35); stay.translate(sx * 0.2, 0.38, -0.08);
    add(stay, FRAME);
  }
  // 前輪（半径 0.25m）とフォーク
  const front = new THREE.TorusGeometry(0.25, 0.016, 6, 20);
  front.rotateY(Math.PI / 2); front.translate(0, 0.255, 0.88);
  add(front, TIRE);
  for (let k = 0; k < 3; k++) {
    const spoke = new THREE.BoxGeometry(0.01, 0.48, 0.01);
    spoke.rotateX(k * Math.PI / 3 + 0.4); spoke.translate(0, 0.255, 0.88);
    add(spoke, RIM);
  }
  for (const sx of [-1, 1]) {
    const fork = new THREE.BoxGeometry(0.025, 0.34, 0.025);
    fork.rotateX(-0.5); fork.translate(sx * 0.045, 0.38, 0.8);
    add(fork, FRAME);
  }
  // フレーム：シートから前輪へ伸びる主ビーム（2 本）
  for (const sx of [-1, 1]) {
    const beam = new THREE.BoxGeometry(0.035, 0.05, 1.05);
    beam.rotateX(0.13); beam.translate(sx * 0.09, 0.36, 0.32);
    add(beam, FRAME);
  }
  // シート（低い座面＋小さな背もたれ）とフットレスト
  add(new THREE.BoxGeometry(0.36, 0.06, 0.42).translate(0, 0.40, -0.08), SEAT);
  const back = new THREE.BoxGeometry(0.34, 0.3, 0.05);
  back.rotateX(-0.35); back.translate(0, 0.52, -0.32);
  add(back, SEAT);
  const foot = new THREE.BoxGeometry(0.3, 0.03, 0.24);
  foot.rotateX(0.25); foot.translate(0, 0.17, 0.58);
  add(foot, FRAME);
  return mergeGeometries(parts)!;
}
