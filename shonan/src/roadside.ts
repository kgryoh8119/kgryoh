// 沿道の道路の設備（当日の写真から）：コースが通る広い道（国道134号・西湘バイパス）に沿って置く。
// - 国道134号：歩道の街灯（片腕、約 35m おき、両側）、歩道との境の白い柵（交差点の所はあける）、車線の白い破線、
//   交差点の信号と横断歩道、大きな交差点の青い案内標識、行きと帰りを分ける真ん中のカラーコーン
// - 西湘バイパス：上りと下りの間のコンクリートの中央分離壁（高さ約 1.2m）とその上の両腕の街灯（約 40m おき）、
//   外側のガードレール、車線の白い破線、ときどき緑の標識。スタートの所・二宮の折り返し・フィニッシュへ入る所は分離壁をあける
// どれもインスタンス描画か、1 つにまとめた形で、描く回数を増やさない。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Course } from './course';
import { roadChains, ROAD_Y, type Ground, type MapData } from './world';

const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); return g; };
const cyl = (r0: number, r1: number, h: number, x = 0, y = 0, z = 0) => { const g = new THREE.CylinderGeometry(r1, r0, h, 6); g.translate(x, y + h / 2, z); return g; };

/** 置く物：位置（地図の x, y）・高さ・向き（local +x が道の方を向く角度） */
interface Spot { x: number; y: number; h: number; a: number }

function instanced(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[], shadow = false) {
  if (!spots.length) return null;
  const m = new THREE.InstancedMesh(geo, mat, spots.length);
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  spots.forEach((s, i) => { q.setFromAxisAngle(up, s.a); mm.compose(new THREE.Vector3(s.x, s.h, -s.y), q, one); m.setMatrixAt(i, mm); });
  m.castShadow = shadow; scene.add(m); return m;
}

/** clearAt(x, y)：その場所のコーンを片づける時刻（交通規制の解除。最後の収容車が過ぎたあと） */
export function buildRoadside(scene: THREE.Scene, G: Ground, map: MapData, course: Course, clearAt?: (x: number, y: number) => number) {
  // コースの近くか・バイパスか：コースの点（5m おき）を 30m の格子に
  const cell = 30, grid = new Map<number, number[]>();
  const key = (x: number, y: number) => Math.floor(x / cell) * 100000 + Math.floor(y / cell);
  const P = [0, 0, 0, 0];
  for (let d = 0; d <= course.L; d += 5) { course.at(d, P); const k = key(P[0], P[1]); const l = grid.get(k); if (l) l.push(d); else grid.set(k, [d]); }
  /** (x, y) から 26m 以内のコースの距離（無ければ -1） */
  const near = (x: number, y: number): number => {
    let best = 26 * 26, bd = -1;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = grid.get((Math.floor(x / cell) + i) * 100000 + Math.floor(y / cell) + j); if (!l) continue;
      for (const d of l) { course.at(d, P); const e = (P[0] - x) ** 2 + (P[1] - y) ** 2; if (e < best) { best = e; bd = d; } }
    }
    return bd;
  };
  const isBypass = (d: number) => map.bp[Math.floor(d / 50)] === '1';
  // 分離壁をあける所：スタートの列（スタートから IC まで道いっぱいに並ぶ）・二宮の折り返し・フィニッシュへ曲がる所
  const gaps: [number, number, number][] = [];
  course.at(0, P); gaps.push([P[0], P[1], 420]);
  course.at(map.turns[1] - 6, P); gaps.push([P[0] + P[2] * 36, P[1] + P[3] * 36, 30]); // 二宮：分離帯は折り返しの点で切れ、その先 60m があいている（動画）
  course.at(course.L - 96, P); gaps.push([P[0], P[1], 35]);
  // コーンをあける所：江の島と 10km の折り返し（道を横切って戻る）
  const turnsXY: [number, number][] = [];
  course.at(map.turns[0], P); turnsXY.push([P[0], P[1]]);
  if (map.course10 && map.turns10?.length) { new Course(map.course10, map.unit).at(map.turns10[0], P); turnsXY.push([P[0], P[1]]); }
  const nearTurn = (x: number, y: number) => turnsXY.some(([tx, ty]) => (tx - x) ** 2 + (ty - y) ** 2 < 60 * 60);
  const inGap = (x: number, y: number) => gaps.some(([gx, gy, r]) => (gx - x) ** 2 + (gy - y) ** 2 < r * r);

  // 交差点：道の端の点で 3 本以上が集まる所（地図の区間の端）
  const deg = new Map<string, { x: number; y: number; n: number; wMax: number }>();
  for (const [f, w] of map.roads) for (const e of [0, f.length - 2]) {
    const x = f[e] * map.unit, y = f[e + 1] * map.unit, k = `${Math.round(x)},${Math.round(y)}`;
    const o = deg.get(k); if (o) { o.n++; o.wMax = Math.max(o.wMax, w); } else deg.set(k, { x, y, n: 1, wMax: w });
  }
  const crossings = [...deg.values()].filter((o) => o.n >= 3);
  const cgrid = new Map<number, typeof crossings>();
  for (const c of crossings) { const k = key(c.x, c.y); const l = cgrid.get(k); if (l) l.push(c); else cgrid.set(k, [c]); }

  const lamps: Spot[] = [], tall: Spot[] = [], rails: Spot[] = [], cones: Spot[] = [], fences: Spot[] = [], signals: Spot[] = [], blue: Spot[] = [], green: Spot[] = [];
  const dash: number[] = [], wall: number[] = [], zebra: number[] = [];
  const quad = (arr: number[], ax: number, ay: number, bx: number, by: number, w: number, h: number) => { // 地面の白い帯（a → b、幅 w）
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2;
    const v = [[ax + nx, ay + ny], [ax - nx, ay - ny], [bx - nx, by - ny], [ax + nx, ay + ny], [bx - nx, by - ny], [bx + nx, by + ny]];
    for (const [x, y] of v) arr.push(x, h, -y);
  };
  const placed: [number, number][] = []; // 同じ交差点（30m 以内の交点）に 2 回置かない
  const junctions: number[] = []; // 交差点のコースの距離（警備員・誘導員を立てる）

  for (const c of roadChains(map.roads)) {
    if (!c.main) continue;
    // 弧長
    const S = [0]; for (let k = 1; k < c.p.length; k++) S.push(S[k - 1] + c.p[k].distanceTo(c.p[k - 1]));
    const Lc = S[S.length - 1]; if (Lc < 30) continue;
    let k = 0;
    const at = (s: number) => { // 鎖の上の位置・向き・幅
      while (k < c.p.length - 2 && S[k + 1] < s) k++;
      while (k > 0 && S[k] > s) k--;
      const u = (s - S[k]) / ((S[k + 1] - S[k]) || 1), a = c.p[k], b = c.p[k + 1];
      const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
      return { x: a.x + dx * u, y: a.y + dy * u, tx: dx / l, ty: dy / l, w: c.w[k] + (c.w[k + 1] - c.w[k]) * u };
    };
    let lastLamp = -1e9, lastTall = -1e9, lastSign = -1e9, wallPrev: [number, number, number][] | null = null;
    for (let s = 0; s <= Lc; s += 2) {
      const q = at(s);
      if (q.w < 13) { wallPrev = null; continue; }
      const d = near(q.x, q.y);
      if (d < 0) { wallPrev = null; continue; }
      const byp = isBypass(d), hw = q.w / 2, nx = -q.ty, ny = q.tx; // n：左
      const hRoad = G.at(q.x, q.y) + ROAD_Y;
      // 車線の破線：片側 2 車線（中央線と端の白線の間）
      if (s % 12 === 0) for (const sd of [-1, 1]) {
        const o = sd * hw / 2, q2 = at(Math.min(Lc, s + 5));
        quad(dash, q.x + nx * o, q.y + ny * o, q2.x + nx * o, q2.y + ny * o, 0.15, hRoad + 0.008);
      }
      // 交差点（国道 134 号）：横断歩道・信号・青い標識。近くでは柵をあける
      let nearX = false;
      if (!byp) {
        const l = cgrid.get(key(q.x, q.y));
        if (l) for (const cr of l) {
          const e = Math.hypot(cr.x - q.x, cr.y - q.y);
          if (e < hw + 8) nearX = true;
          if (e < 3 && !placed.some(([px, py]) => (px - cr.x) ** 2 + (py - cr.y) ** 2 < 30 * 30)) {
            placed.push([cr.x, cr.y]); junctions.push(d);
            // 横断歩道：交差点の手前と先、道を横切る白い縞
            for (const along of [-hw - 4, hw + 4]) {
              const cx = q.x + q.tx * along, cy = q.y + q.ty * along;
              for (let z = -hw + 0.6; z < hw - 0.4; z += 0.9) quad(zebra, cx + nx * z - q.tx * 2, cy + ny * z - q.ty * 2, cx + nx * z + q.tx * 2, cy + ny * z + q.ty * 2, 0.45, hRoad + 0.009);
            }
            // 信号：進む向きごとに、交差点の手前の左側の柱から道の上へ腕
            for (const sd of [-1, 1]) {
              const sx = q.x - q.tx * sd * (hw + 6) + nx * sd * (hw + 0.8), sy = q.y - q.ty * sd * (hw + 6) + ny * sd * (hw + 0.8);
              signals.push({ x: sx, y: sy, h: G.at(sx, sy) + ROAD_Y, a: Math.atan2(-ny * sd, -nx * sd) });
            }
            // 広い道との交差点：手前に青い案内標識
            if (cr.wMax >= 8) for (const sd of [-1, 1]) {
              const sx = q.x - q.tx * sd * (hw + 45) + nx * sd * (hw + 1), sy = q.y - q.ty * sd * (hw + 45) + ny * sd * (hw + 1);
              blue.push({ x: sx, y: sy, h: G.at(sx, sy) + ROAD_Y, a: Math.atan2(-ny * sd, -nx * sd) });
            }
          }
        }
      }
      if (byp) {
        // 真ん中の分離壁（つなげて 1 枚に。上の面も）
        const gap = inGap(q.x, q.y);
        if (gap) wallPrev = null;
        else {
          const cur: [number, number, number][] = [-1, 1].map((sd) => [q.x + nx * sd * 0.3, q.y + ny * sd * 0.3, hRoad - 0.05]) as [number, number, number][];
          if (wallPrev) {
            for (let i = 0; i < 2; i++) {
              const [ax, ay, ah] = wallPrev[i], [bx, by, bh] = cur[i];
              wall.push(ax, ah, -ay, bx, bh, -by, bx, bh + 1.2, -by, ax, ah, -ay, bx, bh + 1.2, -by, ax, ah + 1.2, -ay);
            }
            const [a0, a1] = wallPrev, [b0, b1] = cur;
            wall.push(a0[0], a0[2] + 1.2, -a0[1], b0[0], b0[2] + 1.2, -b0[1], b1[0], b1[2] + 1.2, -b1[1], a0[0], a0[2] + 1.2, -a0[1], b1[0], b1[2] + 1.2, -b1[1], a1[0], a1[2] + 1.2, -a1[1]);
          }
          wallPrev = cur;
          // 分離壁の上の街灯（両腕）：約 40m おき
          if (s - lastTall >= 40) { lastTall = s; tall.push({ x: q.x, y: q.y, h: hRoad + 1.2, a: Math.atan2(ny, nx) }); }
        }
        // 外側のガードレール（4m の区間）
        if (s % 4 === 0) for (const sd of [-1, 1]) {
          const x = q.x + nx * sd * (hw + 0.4), y = q.y + ny * sd * (hw + 0.4);
          rails.push({ x, y, h: hRoad - 0.03, a: Math.atan2(q.tx, -q.ty) + (sd < 0 ? Math.PI : 0) });
        }
        if (s - lastSign >= 900) { // 緑の標識（距離・出口）
          lastSign = s; const x = q.x + nx * (hw + 1.2), y = q.y + ny * (hw + 1.2);
          green.push({ x, y, h: hRoad, a: Math.atan2(-ny, -nx) });
        }
      } else {
        wallPrev = null;
        // 歩道の街灯：両側、約 35m おき
        if (s - lastLamp >= 35) {
          lastLamp = s;
          for (const sd of [-1, 1]) { const x = q.x + nx * sd * (hw + 1.0), y = q.y + ny * sd * (hw + 1.0); lamps.push({ x, y, h: G.at(x, y) + ROAD_Y - 0.03, a: Math.atan2(-ny * sd, -nx * sd) }); }
        }
        // 真ん中のカラーコーン（行きと帰りを分ける、約 6m おき）
        if (s % 6 === 0 && !nearTurn(q.x, q.y)) cones.push({ x: q.x, y: q.y, h: hRoad, a: s });
        // 白い柵（2m の区間）：交差点の近くはあける
        if (!nearX) for (const sd of [-1, 1]) {
          const x = q.x + nx * sd * (hw + 0.3), y = q.y + ny * sd * (hw + 0.3);
          fences.push({ x, y, h: G.at(x, y) + ROAD_Y - 0.03, a: Math.atan2(q.tx, -q.ty) });
        }
      }
    }
  }

  // コース中心から 10.5m 以内の柱・柵・標識は置かない（交差する別の道の設備が動線内に立っていた）
  const distCourse = (x: number, y: number) => {
    let best = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      for (const d of grid.get((Math.floor(x / cell) + i) * 100000 + Math.floor(y / cell) + j) ?? []) {
        course.at(d, P); best = Math.min(best, Math.hypot(P[0] - x, P[1] - y));
      }
    return best;
  };
  const clearOfCourse = (arr: Spot[]) => arr.filter((sp) => distCourse(sp.x, sp.y) >= 10.5);
  const lampsC = clearOfCourse(lamps), tallC = clearOfCourse(tall), railsC = clearOfCourse(rails),
    fencesC = clearOfCourse(fences), signalsC = clearOfCourse(signals), blueC = clearOfCourse(blue), greenC = clearOfCourse(green);

  // 形
  const matPole = new THREE.MeshLambertMaterial({ color: 0x9aa1a8 });
  const lampGeo = mergeGeometries([cyl(0.13, 0.09, 8.5), box(2.4, 0.12, 0.14, 1.2, 8.35), box(0.7, 0.16, 0.32, 2.3, 8.25)]);
  const tallGeo = mergeGeometries([cyl(0.16, 0.1, 9.5), box(5.2, 0.14, 0.16, 0, 9.3), box(0.8, 0.18, 0.36, 2.5, 9.2), box(0.8, 0.18, 0.36, -2.5, 9.2)]);
  // ガードレール：波形の板（横から見て 2 段の帯）と柱。local z が道に沿う、local +x が道の外
  const railGeo = mergeGeometries([box(0.06, 0.32, 4.0, -0.1, 0.55), cyl(0.07, 0.07, 0.8, 0.05, 0, -2.0)]);
  const coneGeo = mergeGeometries([cyl(0.2, 0.05, 0.7, 0, 0.04), box(0.42, 0.04, 0.42)]);
  const coneBand = cyl(0.13, 0.1, 0.14, 0, 0.42);
  const fenceGeo = mergeGeometries([box(0.05, 0.05, 2.0, 0, 0.95), box(0.05, 0.05, 2.0, 0, 0.5), cyl(0.035, 0.035, 1.0, 0, 0, -0.95)]);
  const sigGeo = mergeGeometries([cyl(0.13, 0.11, 5.6), box(6.5, 0.14, 0.14, 3.25, 5.3)]);
  const sigHead = box(1.25, 0.42, 0.3, 5.6, 5.05); // 3 つの灯（横長）
  const blueGeo = mergeGeometries([cyl(0.16, 0.14, 5.8), box(5.5, 0.16, 0.16, 2.7, 5.5)]);
  const bluePanel = box(3.6, 2.0, 0.12, 3.4, 4.6);
  const greenGeo = mergeGeometries([cyl(0.1, 0.1, 2.0, -0.9), cyl(0.1, 0.1, 2.0, 0.9)]);
  const greenPanel = box(2.6, 1.5, 0.1, 0, 2.0);
  instanced(scene, lampGeo, matPole, lampsC, true);
  instanced(scene, tallGeo, matPole, tallC, true);
  instanced(scene, railGeo, new THREE.MeshLambertMaterial({ color: 0xd4d8dc }), railsC);
  // コーンは片づける時刻の遅い順に並べ、表示する数（count）だけで時刻に合わせて消せるように
  const coneT = cones.map((c) => clearAt ? clearAt(c.x, c.y) : Infinity);
  const ord = cones.map((_, i) => i).sort((a, b) => coneT[b] - coneT[a]);
  const conesS = ord.map((i) => cones[i]), coneTS = ord.map((i) => coneT[i]);
  const coneMeshes = [instanced(scene, coneGeo, new THREE.MeshLambertMaterial({ color: 0xf06a1e }), conesS), instanced(scene, coneBand, new THREE.MeshLambertMaterial({ color: 0xf4f4f4 }), conesS)].filter(Boolean) as THREE.InstancedMesh[];
  instanced(scene, fenceGeo, new THREE.MeshLambertMaterial({ color: 0xeef0f2 }), fencesC);
  instanced(scene, sigGeo, matPole, signalsC, true);
  const signTex = (bg: string, draw: (x: CanvasRenderingContext2D) => void) => {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 144;
    const x = cv.getContext('2d')!; x.fillStyle = bg; x.fillRect(0, 0, 256, 144); draw(x);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshLambertMaterial({ map: t });
  };
  const sigMat = signTex('#22252a', (x) => { // 赤・黄・青の灯
    ['#5a2320', '#6b5a1e', '#1f7a4d'].forEach((c, i) => { x.fillStyle = c; x.beginPath(); x.arc(48 + i * 80, 72, 30, 0, 6.29); x.fill(); });
  });
  instanced(scene, sigHead, sigMat, signalsC);
  instanced(scene, blueGeo, matPole, blueC, true);
  const guideMat = (bg: string) => signTex(bg, (x) => { // 白い枠・矢印・文字の代わりの線（地名は描かない）
    x.strokeStyle = '#fff'; x.lineWidth = 5; x.strokeRect(8, 8, 240, 128);
    x.fillStyle = '#fff';
    x.beginPath(); x.moveTo(196, 28); x.lineTo(232, 64); x.lineTo(196, 100); x.lineTo(196, 78); x.lineTo(160, 78); x.lineTo(160, 50); x.lineTo(196, 50); x.closePath(); x.fill();
    for (const [lx, ly, lw] of [[24, 34, 96], [24, 62, 72], [24, 102, 120]] as const) x.fillRect(lx, ly, lw, 13);
  });
  instanced(scene, bluePanel, guideMat('#1f5fb0'), blueC, true);
  instanced(scene, greenGeo, matPole, greenC);
  instanced(scene, greenPanel, guideMat('#1e7b4a'), greenC, true);
  const flat = (arr: number[], color: number) => {
    if (!arr.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  };
  flat(dash, 0xeeeeee); flat(zebra, 0xf2f2f2);
  if (wall.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xbdb9ae, side: THREE.DoubleSide })); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  }
  return { junctions, coneMeshes, coneT: coneTS, cones: cones.length, rails: railsC.length, lamps: lampsC.length, tall: tallC.length, fences: fencesC.length, signals: signalsC.length / 2 };
}
