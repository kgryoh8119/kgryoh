// 八ヶ岳の植生：標高の帯で木の種類を決め直す（帯の高さは指示書と記録の写真。割合とむらは推定）
//  〜1,700 m カラマツ・アカマツ・シラカバ・ミズナラ／1,700〜2,300 m コメツガ・シラビソの暗い苔の森／
//  2,300〜2,550 m シラビソにダケカンバ／その上はハイマツと岩・砂れき・草。稜線の西は岩とザレ、東はハイマツと草
import { F, S, V, type Terrain } from './terrain.ts';
import { COVER } from './coverbands.ts';
import { smoothstep } from './noise.ts';
import { hash2 } from './trees.ts';

/** 沢ぞいの砂れきの印は、森の中では幅が数 m しかない。升いっぱいの川原にせず、苔の森の床にする（川原は coverbands.ts の帯と、沢の線のまわりで描く） */
export function akaBanks(t: Terrain) {
  for (let i = 0; i < t.h.length; i++) if (t.flags[i] & F.GRAVEL && t.h[i] < 2400 && (t.veg[i] === V.CONIFER || t.veg[i] === V.BROAD)) t.flags[i] &= ~F.GRAVEL;
}

export function akaWood(t: Terrain) {
  const { nx, nz, h, ground, cell } = t;
  t.veg = t.veg.slice(); t.shrub ??= new Uint8Array(nx * nz);
  const { veg, shrub } = t;
  for (let iz = 1; iz < nz - 1; iz++) for (let ix = 1; ix < nx - 1; ix++) {
    const i = iz * nx + ix, y = h[i], n = t.noiseA(ix / 7, iz / 7), r = hash2(ix, iz, 871);
    // 森の中の小さな崖の印は、道ばたの岩と切り土。升いっぱいの岩壁にしない
    if (ground[i] === S.ROCK && y < 2330 && Math.hypot(h[i + 1] - h[i - 1], h[i + nx] - h[i - nx]) < 2.2 * cell) ground[i] = S.FOREST;
    const g = ground[i];
    if (g === S.FOREST) {
      // 林班のように、カラマツの植林がかたまって入る
      const low = 1 - smoothstep(1640, 1790, y + 45 * n), larch = low * (n > 0.05 ? 0.85 : 0.3), broad = low * (n > 0.05 ? 0.08 : 0.4);
      const birch = 0.34 * smoothstep(2330, 2520, y + 25 * n);
      if (r < larch) { veg[i] = V.CONIFER; shrub[i] = COVER.LARCH; } else if (r < larch + broad) { veg[i] = V.BROAD; shrub[i] = 0; } else if (r > 1 - birch) { veg[i] = V.BROAD; shrub[i] = COVER.BIRCH; } else { veg[i] = V.CONIFER; shrub[i] = 0; }
      continue;
    }
    if (y < 2520 || g === S.ROCK || g === S.WATER) continue;
    // 西（下がる向きが西）の急な面は、ハイマツが切れて赤茶のザレになる
    const gx = (h[i + 1] - h[i - 1]) / (2 * cell), gz = (h[i + nx] - h[i - nx]) / (2 * cell), sl = Math.hypot(gx, gz);
    if (g === S.HAIMATSU && gx > 0.35 && sl > 0.62 + 0.25 * t.noiseB(ix / 4, iz / 4)) ground[i] = S.SCREE;
    // 東のゆるい面には、ハイマツのあいだに草地がまじる
    else if (g === S.HAIMATSU && gx < -0.1 && t.noiseB(ix / 5, iz / 5) > 0.28) ground[i] = S.MEADOW;
  }
}

/** 赤岳鉱泉の人工の氷の壁の姿：2 高さ約 15 m の氷（12 月下旬〜3 月下旬）・1 育つ途中の薄い氷・0 足場だけ（10 月、4 月〜6/21）・-1 何もない */
export function kooriUp(doy: number): -1 | 0 | 1 | 2 {
  const d = ((doy - 1) % 365) + 1;
  return d >= 355 || d <= 84 ? 2 : d >= 329 ? 1 : d >= 278 || d <= 172 ? 0 : -1;
}

/** 赤茶の岩とザレの色の濃さ（0〜1）。鉄分をふくむ火山の岩で、赤岳のまわりほど赤い。大同心のまわりは灰色（むらは推定） */
export function akaRed(t: Terrain, x: number, z: number, y: number): number {
  if (t.region.id !== 'akadake' || y < 2250) return 0;
  const lat = t.meta.latN - z / t.meta.mLat, south = 1 - smoothstep(35.9745, 35.984, lat);
  return smoothstep(2250, 2480, y) * Math.min(1, Math.max(0, 0.38 + 0.37 * south + 0.38 * t.noiseA(x / 62, z / 62) + 0.14 * t.noiseB(x / 17, z / 17)));
}
