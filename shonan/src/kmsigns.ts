// 距離の看板（当日の写真から）：白い板の上に緑の帯、大きく「20 km」、その下に「次のトイレまで 200m」（数字は赤）。
// 道の左端に棒で立て、スタッフがそばに立つ。全部の板を 1 枚の絵（atlas）にまとめて描く。
// 大会のロゴは描かない（帯には文字だけ）。
import * as THREE from 'three';

export interface KmBoard {
  main: string;      // 大きい字（例 "20"、"あと1"）
  unit: string;      // 横の小さい字（例 "km"）
  sub?: [string, string, string]; // 下の行：前・赤い数字・後（例 ["次のトイレまで ", "200", "m"]）
  header?: string;   // 帯の色（既定は写真の緑）
}

const CELL = 256, COLS = 8;

// 帯の文字は呼び出し側が大会ごとに必ず渡す（既定値に特定の大会名を置かない）
export function makeBoards(list: KmBoard[], headerLeft: string, headerRight: string): { material: THREE.Material; uv: (i: number) => [number, number, number, number] } {
  const rows = Math.ceil(list.length / COLS);
  const cv = document.createElement('canvas'); cv.width = CELL * COLS; cv.height = CELL * rows;
  const x = cv.getContext('2d')!;
  list.forEach((b, i) => {
    const X = (i % COLS) * CELL, Y = Math.floor(i / COLS) * CELL;
    x.fillStyle = '#fbfbf8'; x.fillRect(X, Y, CELL, CELL);
    const hh = CELL * 0.13;
    x.fillStyle = b.header ?? '#2f8a5f'; x.fillRect(X, Y, CELL, hh);
    x.fillStyle = '#fff'; x.textBaseline = 'middle';
    x.font = 'bold 9px sans-serif'; x.textAlign = 'left'; x.fillText(headerLeft, X + 8, Y + hh / 2);
    x.textAlign = 'right'; x.fillText(headerRight, X + CELL - 8, Y + hh / 2);
    // 大きい数字と km（数字の下に揃える）
    x.fillStyle = '#33262a'; x.textBaseline = 'alphabetic';
    // 板の幅に収まる大きさまで字を小さくする
    let big = 118, mw = 0;
    x.font = `bold 40px Arial, sans-serif`;
    const uw = x.measureText(b.unit).width;
    for (; big > 40; big -= 4) { x.font = `900 ${big}px "Helvetica Neue", Arial, "Noto Sans JP", sans-serif`; mw = x.measureText(b.main).width; if (mw + uw + 10 < CELL - 24) break; }
    const left = X + (CELL - mw - uw - 10) / 2, base = Y + (b.sub ? 168 : 190);
    x.font = `900 ${big}px "Helvetica Neue", Arial, "Noto Sans JP", sans-serif`; x.textAlign = 'left'; x.fillText(b.main, left, base);
    x.font = `bold 40px Arial, sans-serif`; x.fillText(b.unit, left + mw + 10, base);
    if (b.sub) {
      const [a, n, c] = b.sub;
      // 幅に収まるまで小さくする
      let fs = 26, wa = 0, wn = 0, wc = 0;
      const fa = () => `bold ${fs}px "Noto Sans JP", sans-serif`, fn = () => `bold ${Math.round(fs * 1.22)}px Arial, sans-serif`;
      for (; fs > 12; fs--) {
        x.font = fa(); wa = x.measureText(a).width; wc = x.measureText(c).width;
        x.font = fn(); wn = x.measureText(n).width;
        if (wa + wn + wc < CELL - 18) break;
      }
      let px = X + (CELL - wa - wn - wc) / 2; const by = Y + 222;
      x.fillStyle = '#2a2a3a'; x.font = fa(); x.fillText(a, px, by); px += wa;
      x.fillStyle = '#c8264a'; x.font = fn(); x.fillText(n, px, by); px += wn;
      x.fillStyle = '#2a2a3a'; x.font = fa(); x.fillText(c, px, by);
    }
    x.strokeStyle = '#c9cdd2'; x.lineWidth = 3; x.strokeRect(X + 1.5, Y + 1.5, CELL - 3, CELL - 3);
  });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const material = new THREE.MeshLambertMaterial({ map: tex });
  const uv = (i: number): [number, number, number, number] => {
    const c = i % COLS, r = Math.floor(i / COLS);
    return [c / COLS, 1 - (r + 1) / rows, (c + 1) / COLS, 1 - r / rows];
  };
  return { material, uv };
}

/** 1 枚の看板（板 1m 角・下の端 1.9m・棒 1 本）。+Z が進む向き。板は向かってくるランナーの方（-Z）を向く */
export function board(material: THREE.Material, uv: [number, number, number, number], back: THREE.Material, poleMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const W = 1.0, H = 1.0, BOT = 1.9;
  const front = new THREE.PlaneGeometry(W, H);
  const a = front.attributes.uv as THREE.BufferAttribute;
  for (let k = 0; k < a.count; k++) a.setXY(k, a.getX(k) ? uv[2] : uv[0], a.getY(k) ? uv[3] : uv[1]);
  const f = new THREE.Mesh(front, material); f.rotation.y = Math.PI; f.position.set(0, BOT + H / 2, -0.02); f.castShadow = true;
  const b = new THREE.Mesh(new THREE.PlaneGeometry(W, H), back); b.position.set(0, BOT + H / 2, 0.0);
  const p = new THREE.Mesh(new THREE.BoxGeometry(0.05, BOT + H * 0.8, 0.05), poleMat); p.position.set(0, (BOT + H * 0.8) / 2, 0.03); p.castShadow = true;
  g.add(f, b, p);
  return g;
}
