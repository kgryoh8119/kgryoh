// 地図の沢の線が実物とずれている所を、空中写真で見た流れの筋に引き直す。
// 地図では、広い川原のふちを一周する線になっていて、道の上に水と橋が出ていた。
/** 地物の印（terrain.ts の F と同じ） */
const FLAG = { ROCK: 1, CLIFF: 2, WATER: 8, GRAVEL: 32 } as const;
/** 植生と地面の種類（terrain.ts の V・S と同じ） */
const V = { CONIFER: 1, BROAD: 2 } as const, S = { FOREST: 0, MEADOW: 1, ROCK: 4, WATER: 9 } as const;

type P = [number, number];
interface Fix { /** 引き直す範囲（山域の座標、m） */ x0: number; z0: number; x1: number; z1: number; /** 流れの筋（上流から） */ line: P[]; /** 同じ範囲の、ほかの流れ */ more?: P[][]; /** 川原にする、筋からの幅（m） */ half: number }
const FIXES: Fix[] = [
  // 滝谷出合：滝谷の流れは、白い石の広い川原の南寄りを西へ下り、右俣谷は川原の北のふちを回る。登山道が渡るのは、滝谷の流れ 1 本だけ
  { x0: 6143, z0: 12303, x1: 6332, z1: 12445, half: 12, line: [[6335.5, 12442.9], [6320.6, 12425], [6311.6, 12413], [6301.6, 12403], [6288.6, 12395], [6273.6, 12391], [6258.6, 12387], [6251.6, 12380], [6240.6, 12375], [6228.6, 12367], [6218.6, 12363.4], [6206.6, 12364.4], [6193.6, 12361], [6168.6, 12361], [6143, 12363], [6125.7, 12374.3]],
    more: [[[6226.8, 12276.5], [6224, 12300], [6220, 12312], [6205, 12318], [6188, 12323], [6165, 12325], [6133.9, 12334.5]]] },
  // 小池新道の登り口の先：左俣谷の流れは、道の東 約 30 m の川原のまん中。道が横切るのは、西から出る水のない白い石の沢だけ。その先はコンクリートの橋の下をくぐる
  { x0: 2980, z0: 11237, x1: 3192, z1: 11466, half: 13, line: [[3096, 11232], [3092, 11246], [3089, 11269], [3088, 11289], [3087, 11305], [3086, 11319], [3086, 11333], [3087, 11347], [3090, 11361], [3095, 11375], [3103, 11393], [3112, 11403], [3124, 11412], [3136, 11422], [3149, 11431], [3164, 11443], [3178, 11455], [3190, 11467]] },
];
const dist = (L: P[], x: number, z: number) => {
  let best = Infinity;
  for (let i = 1; i < L.length; i++) {
    const [ax, az] = L[i - 1], dx = L[i][0] - ax, dz = L[i][1] - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(ax + dx * u - x, az + dz * u - z));
  }
  return best;
};
const inside = (f: Fix, x: number, z: number) => x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1;

/** 範囲の中の線を消して、筋を足す */
export function fixStreams(R: P[][]): P[][] {
  let out = R;
  for (const f of FIXES) {
    out = out.flatMap((L) => {
      if (!L.some(([x, z]) => inside(f, x, z))) return [L];
      const parts: P[][] = [[]];
      for (const p of L) { if (inside(f, p[0], p[1])) { if (parts[parts.length - 1].length) parts.push([]); } else parts[parts.length - 1].push(p); }
      return parts.filter((q) => q.length > 1);
    });
    out = [...out, f.line, ...(f.more ?? [])];
  }
  return out;
}
/** 範囲の中の、升いっぱいの水面を消して、筋のそばだけ川原にする（水は線で描く） */
export function fixStreamFlags(flags: Uint8Array, nx: number, cell: number) {
  for (const f of FIXES) for (let iz = Math.ceil(f.z0 / cell); iz * cell < f.z1; iz++) for (let ix = Math.ceil(f.x0 / cell); ix * cell < f.x1; ix++) {
    const k = iz * nx + ix;
    if (flags[k] & FLAG.WATER) flags[k] = (flags[k] & ~(FLAG.WATER | FLAG.GRAVEL)) | ([f.line, ...(f.more ?? [])].some((L) => dist(L, ix * cell, iz * cell) < f.half) ? FLAG.GRAVEL : 0);
  }
}

/**
 * 沢から高い所にかかる水面の印を外す。地図の水面は 15 m の升いっぱいに塗るので、深い谷では岸の斜面や林道まで水の色になる。
 * いちばん近い川の線（64 m まで。なければ池）より 1.5 m より高い升は陸に、2.5 m までは川原にする
 */
export function dryBanks(flags: Uint8Array, h: Float32Array, nx: number, nz: number, cell: number, rivers: P[][], hAt: (x: number, z: number) => number, keep: (x: number, z: number) => boolean) {
  const B = 64, cells = new Map<number, P[]>();
  for (const L of rivers) for (let i = 1; i < L.length; i++) {
    const [ax, az] = L[i - 1], [bx, bz] = L[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 6));
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, key = Math.floor(z / B) * 4096 + Math.floor(x / B);
      let l = cells.get(key);
      if (!l) cells.set(key, (l = []));
      l.push([x, z]);
    }
  }
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const k = iz * nx + ix, x = ix * cell, z = iz * cell;
    if (!(flags[k] & FLAG.WATER) || keep(x, z)) continue;
    let bd = B, best: P | null = null;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of cells.get((Math.floor(z / B) + b) * 4096 + Math.floor(x / B) + a) ?? []) {
      const d = Math.hypot(p[0] - x, p[1] - z);
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) continue;
    const up = h[k] - hAt(best[0], best[1]);
    if (up > 1.5) flags[k] = (flags[k] & ~(FLAG.WATER | FLAG.GRAVEL)) | (up < 2.5 ? FLAG.GRAVEL : 0);
  }
}

/**
 * 高尾・陣馬の、杉と雑木の林の中の崖の印を外す。地図の崖の印は、道ばたの切り土や沢の岸の数 m の土手で、
 * 15 m の升いっぱいに塗ると、谷の斜面が灰色の岩壁に見える（記録の写真と空中写真では林）
 */
export function softCuts(flags: Uint8Array, veg: Uint8Array) {
  for (let i = 0; i < flags.length; i++) if (flags[i] & (FLAG.ROCK | FLAG.CLIFF) && (veg[i] === V.CONIFER || veg[i] === V.BROAD)) flags[i] &= ~(FLAG.ROCK | FLAG.CLIFF);
}
/**
 * 高尾・陣馬の、幅が数 m の沢と川の升を、水ではなく林か草の地面にする（水は線で描く）。まわり 25 升のうち 16 升から水なら、湖か大きな川のまま。
 * 傾きだけで岩になった林の升も、林にする
 */
export function narrowStreams(ground: Uint8Array, veg: Uint8Array, nx: number, nz: number) {
  const hit: number[] = [], wide = new Uint8Array(ground.length), wood = (i: number) => veg[i] === V.CONIFER || veg[i] === V.BROAD;
  for (let iz = 2; iz < nz - 2; iz++) for (let ix = 2; ix < nx - 2; ix++) {
    const i = iz * nx + ix;
    if (ground[i] === S.ROCK && wood(i)) ground[i] = S.FOREST;
    if (ground[i] !== S.WATER) continue;
    let n = 0;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (ground[i + b * nx + a] === S.WATER) n++;
    if (n >= 16) wide[i] = 1; else hit.push(i);
  }
  // 湖や川のふちの升は、広い水のとなりなので残す
  const edge = (i: number) => { for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (wide[i + b * nx + a]) return true; return false; };
  for (const i of hit) if (!edge(i)) ground[i] = wood(i) ? S.FOREST : S.MEADOW;
}
