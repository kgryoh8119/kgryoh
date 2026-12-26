// 描画で共有するもの：空の色の式（空・遠景のかすみで同じ式を使う）、地球の丸み、描画の層（遠景と近景の 2 回描き）
import { JOINT_GLSL } from './joints.ts';
import { SKIN_GLSL } from './skins.ts';
import * as THREE from 'three';

/** 遠景（空・遠くの山・広い地形）と近景（足もとの細かい地形・人・木）を別のカメラで描く */
export const LAYER_FAR = 1;
export const LAYER_NEAR = 2;

/** 大気の屈折を入れた地球の半径（見かけ。遠くの山ほど沈んで見える） */
const R_EFF = 6371000 / (1 - 0.13);

/** すべての材質で共有する値 */
export const U = {
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  /** 明るさ 0（夜）〜1（昼） */
  uDay: { value: 1 },
  /** 曇り 0〜1 */
  uOvercast: { value: 0 },
  /** かすみの濃さ（1/m） */
  uFogDen: { value: 1 / 90000 },
  /** かすみの色の明るさ */
  uFogLight: { value: 1 },
  /** ホワイトアウト 0〜1：雪とガスで、地面と空の境が消える */
  uWhite: { value: 0 },
  uCurv: { value: 1 / (2 * R_EFF) },
  uTime: { value: 0 },
  /** 虹の濃さ 0〜1（sim/skyshow.ts） */
  uBow: { value: 0 },
  /** 雲の量 0〜1 */
  uCloud: { value: 0.3 },
  /** 風：吹いていく向き（x, z）に強さ（m/s）を掛けたもの */
  uWindV: { value: new THREE.Vector2() },
  /** 星の見え方 */
  uStars: { value: 0 },
  /** 見える星の限界の等級 */
  uLim: { value: 6.3 },
  /** 夜の空気の湿りぐあい 0〜1（地平線の近くの星が消える） */
  uDamp: { value: 0.2 },
  /** 夕焼け・朝焼けの強さ */
  uGlow: { value: 0 },
  /** カメラが追っている人の頭の位置（間にある木を透かす） */
  uTarget: { value: new THREE.Vector3(0, -1e6, 0) },
  /** カメラのすぐそばの木を透かす半径（m）。自分の目で見ているときは小さく（歩くたびに網目がちらつかないように） */
  uCamFade: { value: 4.5 },
  /** ハイマツと低木の株の起伏を描く、いちばん遠い所（m。画質で変える） */
  uClumpR: { value: 900 },
  /** 小屋の中にいるとき：部屋の中心と向き（x, z, sin, cos）と半分の広さ（w が 0 なら使わない）。部屋の中にかかる外の物を描かない */
  uRoom: { value: new THREE.Vector4(0, 0, 0, 1) },
  uRoomH: { value: new THREE.Vector3(0, 0, 0) },
  /** 山の陰（render/shade.ts）：前と新しい陰の高さ、混ぜぐあい、格子の場所、効かせる強さ */
  uShadeA: { value: null as THREE.Texture | null },
  uShadeB: { value: null as THREE.Texture | null },
  uShadeK: { value: 1 },
  uShadeBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uShadeOff: { value: new THREE.Vector2() },
  uShadeOn: { value: 0 },
  uShadeLift: { value: new THREE.Vector2(12, 8) },
  /** 積もった雪の色（日付で、白から灰色へ）と、土ぼこりの汚れ 0〜1 */
  uSnowC: { value: new THREE.Vector3(0.84, 0.87, 0.94) },
  uSnowDirt: { value: 0 },
  /** 真冬の、岩壁にはりつく雪の多さ 0〜1 */
  uSnowStick: { value: 0 },
  /** 新しい雪（sim/cover.ts）：日陰の下の端の標高・白さ、日なたの標高・白さ。枝の雪 0〜1 */
  uFresh: { value: new THREE.Vector4(1e5, 0, 1e5, 0) },
  uFreshT: { value: 0 },
  /** 冬の風で新しい雪が飛ばされる割合（中央アルプスの稜線：もとの雪がない所だけ） */
  uScour: { value: 0 },
  /** 地面のぬれ 0〜1 と、水たまり 0〜1（画質「低」では 0） */
  uWet: { value: 0 },
  uPud: { value: 0 },
  /** 霜（sim/frost.ts）：日陰・日なた。霧氷：木に付く下の端の標高・濃さ・風上の向き。霜柱とぬかるみ */
  uFrost: { value: new THREE.Vector2() },
  uRimeT: { value: new THREE.Vector4(1e5, 0, 0, -1) },
  uPillar: { value: new THREE.Vector2() },
  /** 落ち葉の新しさ 1（黄と赤）〜0（茶色） */
  uLeafNew: { value: 1 },
};

/** 日なた 0〜1：その点が、山の陰の高さより上か */
export const SUNLIT_GLSL = /* glsl */ `
uniform sampler2D uShadeA, uShadeB;
uniform vec4 uShadeBox;
uniform vec2 uShadeOff;
uniform float uShadeK, uShadeOn;
uniform vec2 uShadeLift;
float sunlit(vec3 w) {
  if (uShadeOn < 0.01) return 1.0;
  vec2 q = (w.xz - uShadeBox.xy) * uShadeBox.zw + uShadeOff;
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return 1.0;
  float h = mix(texture2D(uShadeA, q).r, texture2D(uShadeB, q).r, uShadeK);
  return mix(1.0, smoothstep(h - uShadeLift.y, h + uShadeLift.y, w.y + uShadeLift.x), uShadeOn);
}
`;
/** 太陽（いちばん目の平行光）にだけ、日なたの値を掛ける。空の光と月には掛けない */
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
		#if UNROLLED_LOOP_INDEX == 0
		directLight.color *= sunlitK;
		#endif`) + `
#if defined( RE_IndirectDiffuse )
// 陰は空の青い光だけになる
irradiance *= mix(vec3(1.04, 1.13, 1.34), vec3(1.0), sunlitK);
#endif
`;

/** 空の色（線形の HDR。最後にトーンマップされる） */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform float uDay;
uniform float uOvercast;
uniform float uGlow;
uniform float uWhite;
uniform float uBow;
// 虹：太陽と反対の向きから 42°（外が赤、内が紫）。51° に、色の並びが逆の淡い 2 本めと、そのあいだの少し暗い帯
vec3 bowColor(vec3 d) {
  float cs = -dot(d, uSunDir);
  if (cs < 0.55 || cs > 0.999) return vec3(0.0);
  float a = degrees(acos(cs));
  vec3 p = (vec3(a) - vec3(42.1, 41.45, 40.75)) / vec3(0.62, 0.55, 0.6), q = (vec3(a) - vec3(50.6, 51.6, 52.7)) / vec3(0.95);
  vec3 c = exp(-p * p) + 0.16 * exp(-q * q) + 0.09 * smoothstep(42.0, 40.0, a) * smoothstep(20.0, 40.0, a) - 0.06 * smoothstep(42.4, 43.4, a) * smoothstep(50.4, 49.4, a);
  return c * mix(vec3(0.29, 0.28, 0.28), vec3(0.44, 0.20, 0.09), uGlow) * (0.1 + 0.9 * uDay) * uBow;
}
vec3 skyColor(vec3 d) {
  float y = max(d.y, 0.0);
  float day = uDay;
  vec3 zen = mix(vec3(0.0016, 0.0032, 0.0095), vec3(0.075, 0.20, 0.58), day);
  vec3 hor = mix(vec3(0.006, 0.010, 0.022), vec3(0.58, 0.70, 0.86), day);
  vec2 dh = normalize(d.xz + vec2(1e-5));
  vec2 sh = normalize(uSunDir.xz + vec2(1e-5));
  float toward = 0.5 + 0.5 * dot(dh, sh);
  float tw = uGlow * toward * toward;
  hor = mix(hor, vec3(1.15, 0.50, 0.20) * max(day, 0.35), clamp(tw, 0.0, 1.0) * 0.9);
  zen = mix(zen, vec3(0.10, 0.12, 0.30) * max(day, 0.35), uGlow * 0.35);
  float g = pow(1.0 - y, 4.0);
  vec3 c = mix(zen, hor, g);
  // 日の出前と日没後（太陽が -1〜-6°）の、太陽と反対側：低い所に地球の影の青い帯、その上に桃色の帯。日が沈むほど影が高くなる
  float av = smoothstep(-0.004, -0.028, uSunDir.y) * smoothstep(-0.125, -0.085, uSunDir.y) * (1.0 - uOvercast);
  if (av > 0.0) {
    av *= smoothstep(-0.05, -0.8, dot(dh, sh));
    float lm = dot(c, vec3(0.3, 0.5, 0.2)), top = 0.01 - uSunDir.y * 1.25, pk = (y - top - 0.075) / 0.062;
    c = mix(c, lm * vec3(1.75, 1.02, 1.12), av * 0.8 * exp(-pk * pk));
    c = mix(c, lm * vec3(0.62, 0.80, 1.18), av * 0.85 * smoothstep(top + 0.04, top - 0.03, y));
  }
  float cs = max(dot(d, uSunDir), 0.0);
  float sunUp = smoothstep(-0.12, 0.02, uSunDir.y);
  c += vec3(1.0, 0.78, 0.5) * (pow(cs, 6.0) * 0.18 + pow(cs, 48.0) * 0.45) * sunUp * (1.0 - 0.8 * uOvercast) * (0.4 + 0.6 * day);
  vec3 gray = vec3(0.50, 0.53, 0.57) * (0.04 + 0.96 * day);
  c = mix(c, gray * mix(1.05, 0.82, y), uOvercast);
  c = mix(c, vec3(0.62, 0.645, 0.68) * (0.04 + 0.96 * day), uWhite);
  return c;
}
`;

/** 新しい雪・ぬれ・水たまり：明るさを決める前の色に掛ける */
const coverGlsl = (o: PatchOpts) => /* glsl */ `
float wetK = 0.0, pudK = 0.0; vec3 wetN = normal * mat3(viewMatrix);
{
  float cfd = length(vW - cameraPosition), frK = 0.0;
  if (uFresh.y > 0.0) {
    // 日なた：南を向くほど早く消える
    float sf = smoothstep(0.08, 0.55, dot(wetN, vec3(0.0, 0.5, 0.866)));
    float a = mix(uFresh.y * smoothstep(uFresh.x - 80.0, uFresh.x + 80.0, vW.y), uFresh.w * smoothstep(uFresh.z - 80.0, uFresh.z + 80.0, vW.y), sf);
    ${o.fresh === 'tree' ? 'a = min(a, 1.0) * uFreshT;' : typeof o.fresh === 'number' ? `a *= ${o.fresh.toFixed(3)};` : ''}${o.scour ? ' a = mix(a, min(a, 1.0) * 0.48, uScour);' : ''}
    ${o.snow ? '// 流れる水（aSnow が負）の上には積もらない\n    a *= 1.0 - smoothstep(0.05, 0.35, -vSnow.x);\n    a *= 1.0 - uScour * (1.0 - smoothstep(0.03, 0.4, abs(vSnow.x)));' : ''}
    float pn = vnoise(vW.xz * 0.45) * 0.6 + vnoise(vW.xz * 1.9) * 0.4;
    float up = smoothstep(${o.fresh === 'tree' ? '0.05, 0.6' : '0.42, 0.78'}, wetN.y + (pn - 0.5) * 0.25);
    ${o.glow ? 'if (vGlow < -0.5) up = 1.0;' : ''}
    float th = 1.0 - a, wd = mix(0.12, 0.35, smoothstep(60.0, 600.0, cfd));
    frK = a <= 0.001 ? 0.0 : up * smoothstep(th - wd, th + wd, 0.12 + 0.76 * pn) * min(1.0, a * 2.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.895, 0.95) * (0.96 + 0.06 * pn), frK * 0.96);
  }
  ${o.litter ? `// 落ち葉：1 枚ずつの色の点。遠くは、まざった色にとどめる
  if (vLit.x + vLit.y > 0.01) {
    float lk = smoothstep(0.70, 0.90, wetN.y), pch = vnoise(vW.xz * 0.6) * 0.6 + vnoise(vW.xz * 2.1) * 0.4, far = smoothstep(14.0, 45.0, cfd);
    float br = clamp(vLit.x * (0.45 + 1.1 * pch), 0.0, 1.0), lc = clamp(vLit.y * (0.35 + 1.3 * pch), 0.0, 1.0);
    vec3 meanB = mix(vec3(0.125, 0.070, 0.036), vec3(0.200, 0.105, 0.036), uLeafNew), cb = meanB; float hit = br;
    if (far < 1.0) {
      float on = 0.0; vec3 c2 = meanB;
      for (int q = 0; q < 2; q++) {
        vec2 lp = (q == 0 ? vW.xz : vec2(vW.x * 0.8 - vW.z * 0.6, vW.x * 0.6 + vW.z * 0.8) + 3.7) * 11.0, li = floor(lp), lf = fract(lp) - 0.5;
        float r1 = hash12(li + float(q) * 17.0), r2 = hash12(li + 5.3 + float(q) * 9.0), an = r1 * 6.283;
        lf = mat2(cos(an), -sin(an), sin(an), cos(an)) * (lf + (r2 - 0.5) * 0.3);
        float inl = 1.0 - smoothstep(0.75, 1.0, length(lf * vec2(1.9, 3.0 - 0.9 * r2)));
        vec3 one = r2 < 0.45 ? vec3(0.17, 0.085, 0.040) : r2 < 0.72 ? mix(vec3(0.14, 0.085, 0.05), vec3(0.34, 0.20, 0.050), uLeafNew) : mix(vec3(0.11, 0.062, 0.04), vec3(0.25, 0.080, 0.034), uLeafNew);
        float hv = inl * step(r1, 0.25 + 0.75 * br);
        c2 = mix(c2, one * (0.75 + 0.5 * r1), hv); on = max(on, hv);
      }
      cb = mix(c2, meanB, far); hit = mix(max(on * smoothstep(0.02, 0.25, br), br * br * 0.85), br, far);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, cb, hit * lk * (1.0 - frK));
    vec3 gold = mix(vec3(0.20, 0.12, 0.045), vec3(0.42, 0.25, 0.06), uLeafNew) * (0.8 + 0.4 * mix(hash12(floor(vW.xz * 40.0)), 0.5, far));
    diffuseColor.rgb = mix(diffuseColor.rgb, gold, lc * 0.85 * lk * (1.0 - frK));
  }
  // 霜柱の白い筋と、昼のぬかるみ（vLit.z は土の出た所）
  if (vLit.z > 0.02 && uPillar.x + uPillar.y > 0.02) {
    float sun0 = sunlit(vW), np = vnoise(vec2(vW.x * 0.8 + vW.z * 0.6, vW.z * 0.8 - vW.x * 0.6) * vec2(26.0, 70.0)) * 0.5 + vnoise(vW.xz * 4.0) * 0.5;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.66, 0.70), vLit.z * uPillar.x * smoothstep(0.42, 0.78, np) * 0.6 * (1.0 - smoothstep(30.0, 90.0, cfd)));
    diffuseColor.rgb *= 1.0 - 0.45 * vLit.z * uPillar.y * mix(0.35, 1.0, sun0) * smoothstep(0.25, 0.55, vnoise(vW.xz * 1.3 + 6.0));
  }` : ''}
  ${o.fresh === 'tree' ? `if (uRimeT.y > 0.01) {
    // 霧氷：風上の側の枝が白くなる
    float rk = uRimeT.y * smoothstep(uRimeT.x - 60.0, uRimeT.x + 160.0, vW.y + 60.0 * (vnoise(vW.xz * 0.02) - 0.5));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.85, 0.91), rk * (0.25 + 0.65 * smoothstep(-0.4, 0.6, dot(wetN, vec3(uRimeT.z, 0.25, uRimeT.w)))));
  }` : `if (uFrost.x > 0.01 && cfd < 900.0) {
    float fz = mix(uFrost.x, uFrost.y, sunlit(vW)) * smoothstep(0.35, 0.8, wetN.y)${typeof o.fresh === 'number' ? ` * ${(o.fresh * 0.6).toFixed(3)}` : ''}${o.litter ? ' * (1.0 - 0.7 * vLit.z) * (1.0 - 0.72 * vLit.w)' : ''}${o.snow ? ' * (1.0 - smoothstep(0.05, 0.35, -vSnow.x))' : ''};
    float fn = mix(smoothstep(0.35, 0.75, vnoise(vW.xz * 97.0) * 0.55 + vnoise(vW.xz * 7.0) * 0.45), 0.42, smoothstep(5.0, 22.0, cfd));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.79, 0.84), clamp(fz * (0.10 + 0.62 * fn), 0.0, 1.0) * (1.0 - frK) * (1.0 - smoothstep(500.0, 900.0, cfd)));
  }`}
  if (uWet > 0.0) {
    wetK = uWet * (1.0 - frK) * smoothstep(-0.25, 0.5, wetN.y);
    ${o.snow ? 'wetK *= 1.0 - smoothstep(0.35, 0.6, vSnow.x) * 0.9;' : ''}
    vec3 dc = diffuseColor.rgb;
    float gr = smoothstep(1.02, 1.22, dc.g / max(max(dc.r, dc.b), 1e-3));
    diffuseColor.rgb = dc * mix(1.0, mix(${((o.wet ?? 0.82) ** 1.6).toFixed(3)}, 0.80, gr), wetK);
    wetK *= (1.0 - 0.85 * gr) * smoothstep(0.45, 0.95, wetN.y);
    ${o.puddle ? `if (uPud > 0.02 && cfd < 140.0) {
      float flatK = smoothstep(0.982, 0.996, wetN.y);
      float p = vnoise(vW.xz * 0.62 + 11.0) * 0.62 + vnoise(vW.xz * 1.7 + 3.0) * 0.38, t0 = mix(0.92, 0.60, uPud);
      pudK = flatK * (1.0 - frK) * smoothstep(t0, t0 + 0.035, p) * (1.0 - smoothstep(90.0, 140.0, cfd));
      diffuseColor.rgb *= mix(1.0, 0.55, pudK);
      wetN = normalize(mix(wetN, vec3(0.0, 1.0, 0.0), pudK)); wetK = max(wetK, pudK);
    }` : ''}
  }
}`;

/** 地形・物の材質に、かすみ（空の色に溶ける）・地球の丸み・穴（別の層が描く範囲）を足す */
/** 地面の細かい区分の色の絵（render/canopy.ts の landTexture が入れる。ない山域は 1 画素の透明） */
const NO_LAND = new THREE.DataTexture(new Uint8Array(4), 1, 1); NO_LAND.needsUpdate = true;
/** 砂れきの小石（3〜30 cm）の模様。gr は石の多さ、pd はカメラからの距離 */
const PEBBLE_GLSL = `vec3 pebble(vec3 col, vec2 xz, float gr, float pd) {
  for (int k = 0; k < 3; k++) {
    float fk = float(k), sc = k == 0 ? 2.6 : k == 1 ? 6.0 : 14.0, fd = 1.0 - smoothstep(60.0 / sc, 170.0 / sc, pd);
    if (fd <= 0.0) continue;
    vec2 p = mat2(0.8, 0.6, -0.6, 0.8) * xz * sc + fk * 19.0, c = floor(p), f = fract(p) - 0.5;
    float r1 = hash12(c), r2 = hash12(c + 31.7), an = r1 * 6.283; f -= (vec2(r2, hash12(c + 11.3)) - 0.5) * 0.36; f = mat2(cos(an), sin(an), -sin(an), cos(an)) * f; f.y *= 1.0 + 0.7 * r2;
    float rad = (0.12 + 0.24 * hash12(c + 5.1)) * step(hash12(c + 71.3), 0.25 + 0.55 * gr), dd = max(length(f), (abs(f.x) + abs(f.y)) * 0.78);
    float st = 1.0 - smoothstep(rad - 0.06, rad, dd), rim = (1.0 - smoothstep(rad, rad + 0.13, dd)) * (1.0 - st) * step(0.01, rad);
    col *= 1.0 - fd * smoothstep(0.02, 0.4, gr) * 0.42 * rim;
    col = mix(col, vec3(0.44, 0.43, 0.40) * (0.62 + 0.62 * r2 + 0.5 * (f.x + f.y)), fd * st * smoothstep(0.02, 0.4, gr) * 0.8);
  }
  return col;
}`;
export const landTex = { none: NO_LAND, uLand: { value: NO_LAND as THREE.DataTexture }, uGrit: { value: NO_LAND as THREE.DataTexture }, uLandBox: { value: new THREE.Vector4() } };

export interface PatchOpts {
  /** 地面の細かい区分（草・低木・ハイマツ・石）の色を重ねる */
  land?: boolean;
  /** 材料の側の色づけで clumps()（株の起伏）を使う */
  clump?: boolean;
  /** 材料の側で joints()（花こう岩の割れ目。render/joints.ts）を使う */
  joint?: boolean;
  /** 材料の側の色づけで pebble()（小石の模様）を使う */
  pebble?: boolean;
  /** 地球の丸みで遠くを下げる（地形だけ） */
  curv?: boolean;
  /** この長方形（minX, minZ, maxX, maxZ）の内側は描かない */
  hole?: { value: THREE.Vector4 };
  /** この長方形の外側は描かない */
  keep?: { value: THREE.Vector4 };
  /** 地表の細かなまだら模様 */
  detail?: boolean;
  /** 岩壁：横に走る層の縞（高さで変わる）も足す */
  rock?: boolean;
  /** 積もった雪（属性 aSnow：雪のある割合（流れる水の上は負）と、いちばん白くなる濃さ）。ふちは画素ごとに決める */
  snow?: boolean;
  /** 窓の明かりなど（属性 aGlow） */
  glow?: { value: number };
  /** 家や塀の面の模様（属性 aSkin。render/skins.ts） */
  skin?: boolean;
  /** カメラと人の間にある部分を透かす（木など） */
  fade?: boolean;
  /** 透かす範囲の大きさ（1 が木。岩は小さく） */
  fadeR?: number;
  /** 並べた木（InstancedMesh）の枝の広がり（高さに対する割合）。カメラと人のあいだに枝がかかる木は、網目にせずまるごと消す */
  fadeCrown?: number;
  /** 風で揺らす：'leaf' は草・針葉の束、'tree' は木（高さ 1 の形を並べたもの） */
  sway?: 'leaf' | 'tree';
  /** 新しい雪のつき方：'off' は付けない（水・人）、'tree' は枝の雪、数は白さの倍率（踏まれる道は少なく） */
  fresh?: 'off' | 'tree' | number;
  /** 風の強い稜線の低い木：積もった雪が飛んで、まだらに残る（uScour） */
  scour?: boolean;
  /** ぬれたときの、見た目の明るさの倍率（土 0.62・岩 0.7。書かなければ 0.82） */
  wet?: number;
  /** 平らな所に水たまりを出す（道） */
  puddle?: boolean;
  /** 落ち葉と霜柱（属性 aLit：広葉樹の落ち葉・カラマツの落ち葉・土の出た所・森の中） */
  litter?: boolean;
  key: string;
}

/**
 * 株の起伏（render/canopy.ts のハイマツと低木）：地面や茂みの面の上に、丸い株を並べ、視線の手前へ株の高さの分だけたどって、いちばん手前の株を描く。
 * 手前の株がすき間を隠すので、低い角度から見ても、塗りが横へ流れない。uGrit の 2 番目の値が、株のある所
 */
const CLUMP_GLSL = `
vec3 gTilt = vec3(0.0);
/** なめらかな三角の波（-0.5〜0.5。sin より軽い） */
vec2 wave(vec2 v) { v = abs(fract(v) - 0.5) * 2.0; return v * v * (3.0 - 2.0 * v) - 0.5; }
vec4 dome(vec2 p, float S, float H, float lod, float all, out vec2 o) {
  // 格子が見えないように、30° まわし、1 段ごとに半分ずらす
  vec2 q = vec2(p.x * 0.866 - p.y * 0.5, p.x * 0.5 + p.y * 0.866) / S, c = floor(q); float sh = 0.5 * mod(c.y, 2.0); c.x = floor(q.x + sh) - sh;
  vec3 r3 = fract(vec3(c.xyx) * vec3(0.1031, 0.1030, 0.0973)); r3 += dot(r3, r3.yxz + 33.33); r3 = fract((r3.xxy + r3.yzz) * r3.zyx);
  float h = r3.z; vec2 e = c + 0.5 + (r3.xy - 0.5) * 0.36, u = (q - e) / (0.44 + 0.2 * h);
  o = vec2(e.x * 0.866 + e.y * 0.5, e.y * 0.866 - e.x * 0.5) * S;
  float k = 1.0 - dot(u, u);
  if (k <= 0.0) return vec4(0.0, h, 0.0, 0.0);
  float g = all > 0.5 ? 1.0 : smoothstep(0.3, 0.6, textureLod(uGrit, (o - uLandBox.xy) * uLandBox.zw, lod).g);
  return vec4(H * (0.55 + 0.6 * h) * g * sqrt(k), h, vec2(u.x * 0.866 + u.y * 0.5, u.y * 0.866 - u.x * 0.5) * g);
}
/** col の上に株を描く。S 株の間、H 株の高さ、far たどるいちばん長い距離、N 世界の向きの法線、all 1 なら面の全体が茂み */
vec3 clumps(vec3 col, vec3 N, float S, float H, float far, float all, float g0) {
  float px = min(length(dFdx(vW)), length(dFdy(vW))), fade = (1.0 - smoothstep(0.22 * S, 0.62 * S, px)) * (1.0 - smoothstep(0.7, 1.0, length(cameraPosition - vW) / uClumpR));
  vec3 mean = col * mix(1.0, 0.86, g0);
  if (fade <= 0.0) return mean;
  // まわりに株のない所（石と草の広い所）は、たどらない
  if (all < 0.5 && textureLod(uGrit, (vW.xz - uLandBox.xy) * uLandBox.zw, 1.6).g < 0.04) return mean;
  vec3 V = cameraPosition - vW, W = vW; int ax = 1; float sg = 1.0;
  // 近くの茂みの急な横の面は、横向きの面として枝先を並べる
  if (all > 0.5 && N.y < 0.62) { if (abs(N.x) > abs(N.z)) { ax = 0; sg = sign(N.x); V = vec3(V.y, V.x * sg, V.z); N = vec3(N.y, N.x * sg, N.z); W = vW.yxz; } else { ax = 2; sg = sign(N.z); V = vec3(V.x, V.z * sg, V.y); N = vec3(N.x, N.z * sg, N.y); W = vW.xzy; } }
  float vl = max(length(V.xz), 1e-3); vec2 vd = V.xz / vl, o, hitO;
  float m = max(V.y / vl + dot(N.xz, vd) / max(N.y, 0.25), 0.07), d0 = min(H * 1.1 / m, far), lod = max(0.0, log2(px / 3.0)), step0 = d0 / 3.0, d = d0; vec4 r = vec4(0.0), hit = vec4(0.0); float hd = -1.0;
  // 株の大きさと形をそろえない：大きなうねりで寄せたり離したりし、ふちは細かくでこぼこに
  vec2 at = W.xz + S * (0.42 * wave(W.zx * (vec2(0.27, 0.23) / S) + 0.35 * wave(W.xz * (0.11 / S))) + 0.19 * wave(W.zx * (vec2(1.37, 1.61) / S) + 0.4 * wave(W.xz * (0.61 / S))));
  for (int i = 0; i < 4; i++) {
    r = dome(at + vd * d, S, H, lod, all, o);
    if (r.x > m * d && r.x > 0.0) { hit = r; hitO = o; hd = d; break; }
    d -= step0;
  }
  if (hd >= 0.0) {
    // 近めの株だけ、当たった所を 1 回細かくする
    if (px < 0.05 * S) { float d2 = min(hd + step0 * 0.5, d0); r = dome(at + vd * d2, S, H, lod, all, o); if (r.x > m * d2 && r.x > 0.0) { hit = r; hitO = o; } }
    vec3 c = all > 0.5 ? col : textureLod(uLand, (hitO - uLandBox.xy) * uLandBox.zw, lod).rgb; if (all < 0.5) c *= c;
    float t = clamp(hit.x / (H * (0.55 + 0.6 * hit.y)), 0.0, 1.0);
    vec2 g = hit.zw * fade; gTilt = ax == 1 ? vec3(g.x, 0.0, g.y) : ax == 0 ? vec3(0.0, g.x, g.y) : vec3(g.x, g.y, 0.0);
    return mix(mean, c * mix(0.34, 1.12, smoothstep(0.1, 0.95, t)) * (0.86 + 0.28 * hit.y) * (0.94 + 0.2 * wave(hitO * 0.031 + hitO.yx * 0.017).x), fade);
  }
  return mix(mean, mix(col, mix(col, vec3(dot(col, vec3(0.3, 0.59, 0.11))) * vec3(1.02, 0.98, 0.78), 0.55) * 0.36, g0), fade);
}`;

export function patchMaterial<T extends THREE.Material>(mat: T, o: PatchOpts): T {
  const prev = mat.onBeforeCompile;
  const lam = (mat as unknown as THREE.MeshLambertMaterial).isMeshLambertMaterial === true && o.fresh !== 'off';
  (mat as unknown as { fog: boolean }).fog = false;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, U);
    if (o.hole) sh.uniforms.uHole = o.hole;
    if (o.land || o.clump) { sh.uniforms.uLand = landTex.uLand; sh.uniforms.uGrit = landTex.uGrit; sh.uniforms.uLandBox = landTex.uLandBox; }
    if (o.keep) sh.uniforms.uKeep = o.keep;
    if (o.glow) sh.uniforms.uGlowAmt = o.glow;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vW;
uniform float uCurv;
${o.fadeCrown ? 'uniform vec3 uTarget; varying float vTreeK;' : ''}
${o.sway ? 'uniform vec2 uWindV; uniform float uTime;' : ''}
${o.glow ? 'attribute float aGlow; varying float vGlow;' : ''}
${o.skin ? 'attribute vec4 aSkin; varying vec4 vSkin;' : ''}
${o.snow ? 'attribute vec2 aSnow; varying vec2 vSnow;' : ''}
${o.litter ? 'attribute vec4 aLit; varying vec4 vLit;' : ''}`)
      .replace('#include <project_vertex>', `
{
  vec4 w0 = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  w0 = instanceMatrix * w0;
  #endif
  w0 = modelMatrix * w0;
  vW = w0.xyz;
  ${o.curv ? 'vec2 dd = vW.xz - cameraPosition.xz; transformed.y -= dot(dd, dd) * uCurv;' : ''}
  ${o.glow ? 'vGlow = aGlow;' : ''}
  ${o.skin ? 'vSkin = aSkin;' : ''}
  ${o.snow ? 'vSnow = aSnow;' : ''}
  ${o.litter ? 'vLit = aLit;' : ''}
  ${o.fadeCrown ? `vTreeK = 0.0;
  if (uTarget.y > -1e5) {
    vec3 tc = instanceMatrix[3].xyz;
    float th = length(instanceMatrix[1].xyz), tr = ${o.fadeCrown.toFixed(3)} * th;
    vec2 ab = uTarget.xz - cameraPosition.xz;
    float tt = clamp(dot(tc.xz - cameraPosition.xz, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
    float d = length(tc.xz - cameraPosition.xz - ab * tt), ly = mix(cameraPosition.y, uTarget.y, tt);
    vTreeK = smoothstep(tr + 1.3, tr + 0.7, d) * smoothstep(0.98, 0.9, tt) * step(ly, tc.y + th);
  }` : ''}
}
#include <project_vertex>
${o.sway ? `{
  float ws = length(uWindV), ph = uTime * (1.6 + ws * 0.12) + vW.x * 0.7 + vW.z * 0.5;
  float yy = max(0.0, position.y), amp = ${o.sway === 'tree' ? 'yy * yy * length(instanceMatrix[1].xyz) * 0.0035' : 'yy * 0.035'};
  vec2 off = uWindV * amp * (0.55 + 0.45 * sin(ph) + 0.2 * sin(ph * 2.7));
  float lim = ${o.sway === 'tree' ? '0.9' : 'yy * 0.8 + 0.001'};
  off *= min(1.0, lim / max(length(off), 1e-4));
  mvPosition.xyz += (viewMatrix * vec4(off.x, 0.0, off.y, 0.0)).xyz;
  gl_Position = projectionMatrix * mvPosition;
}` : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vW;
uniform float uFogDen;
uniform float uFogLight;
uniform vec4 uRoom;
uniform vec3 uRoomH;
${o.hole ? 'uniform vec4 uHole;' : ''}
${o.land || o.clump ? 'uniform sampler2D uLand; uniform sampler2D uGrit; uniform vec4 uLandBox; uniform float uClumpR;' : ''}
${o.keep ? 'uniform vec4 uKeep;' : ''}
${o.glow ? 'uniform float uGlowAmt; varying float vGlow;' : ''}
${o.snow ? 'uniform vec3 uSnowC; uniform float uSnowDirt; uniform float uSnowStick; varying vec2 vSnow;' : ''}
${o.fade ? 'uniform vec3 uTarget; uniform float uCamFade;' : ''}
${lam ? 'uniform vec4 uFresh, uRimeT; uniform vec2 uFrost, uPillar; uniform float uFreshT, uScour, uWet, uPud, uLeafNew;' : ''}
${o.litter ? 'varying vec4 vLit;' : ''}
${o.fadeCrown ? 'varying float vTreeK;' : ''}
${SKY_GLSL}
${SUNLIT_GLSL}
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y); }
${o.land || o.pebble ? PEBBLE_GLSL : ''}
${o.land || o.clump ? CLUMP_GLSL : ''}
${o.joint ? JOINT_GLSL : ''}
${o.skin ? SKIN_GLSL : ''}`)
      .replace('void main() {', `void main() {
if (uRoomH.z > 0.5) { vec2 rd = vW.xz - uRoom.xy; if (abs(rd.x * uRoom.w - rd.y * uRoom.z) < uRoomH.x && abs(rd.x * uRoom.z + rd.y * uRoom.w) < uRoomH.y) discard; }
${o.hole ? 'if (vW.x > uHole.x && vW.x < uHole.z && vW.z > uHole.y && vW.z < uHole.w) discard;' : ''}
${o.keep ? 'if (vW.x < uKeep.x || vW.x > uKeep.z || vW.z < uKeep.y || vW.z > uKeep.w) discard;' : ''}
${o.fade ? `{
  vec3 ab = uTarget - cameraPosition;
  float tt = clamp(dot(vW - cameraPosition, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
  float dd = length(vW - (cameraPosition + ab * tt));
  // カメラと人を結ぶ線のまわり、とカメラのすぐそばを透かす
  float fr = ${(o.fadeR ?? 1).toFixed(3)};
  float k = uTarget.y < -1e5 ? 0.0 : smoothstep(3.4 * fr, 1.6 * fr, dd) * smoothstep(0.97, 0.8, tt); // 人を追っていないときは、カメラの真下を抜かない
${o.joint ? '  // 岩は、カメラと人のあいだだけを透かす（まわりの岩に網目を出さない）。目の前 0.25 m だけは、画面をふさがないように抜く\n  k = max(k, smoothstep(0.25, 0.12, length(vW - cameraPosition)));' : '  k = max(k, smoothstep(uCamFade * fr, uCamFade * fr * 0.45, length(vW - cameraPosition)));'}
  ${o.fadeCrown ? 'k = max(k, vTreeK * 1.1);' : ''}
  // 4×4 の細かい網目で抜いて、半透明のように見せる（縞にならないように）
  ivec2 q = ivec2(mod(floor(gl_FragCoord.xy), 4.0));
  int bi = q.x + q.y * 4;
  float bm[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  if (k * 0.92 > (bm[bi] + 0.5) / 16.0) discard;
}` : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
${o.skin ? `{ vec2 sfw = fwidth(vSkin.yz); if (vSkin.x > 0.5) diffuseColor.rgb = skinCol(diffuseColor.rgb, vSkin, sfw, uGlowAmt); }` : ''}
${o.land ? `{
  vec2 lu = (vW.xz - uLandBox.xy) * uLandBox.zw;
  if (uLandBox.z > 0.0 && lu.x > 0.0 && lu.y > 0.0 && lu.x < 1.0 && lu.y < 1.0) { vec4 lc = texture2D(uLand, lu); vec2 gg = texture2D(uGrit, lu).rg; float gr = gg.r, pd = length(vW - cameraPosition);
    vec3 lcol = lc.rgb * lc.rgb;
    // 遠いほど、白い石と緑の明るさの差が小さく見える（株のすき間の影と、空気のかすみ）
    if (pd > 150.0) { vec3 av = textureLod(uLand, lu, 3.5).rgb; lcol = mix(lcol, av * av, 0.42 * smoothstep(150.0, 1100.0, pd)); }
    if (lc.a > 0.03 && pd > 165.0) lcol = clumps(lcol, normalize(vNormal) * mat3(viewMatrix), 2.3, 1.15, 7.0, 0.0, smoothstep(0.3, 0.7, gg.g));
    diffuseColor.rgb = mix(diffuseColor.rgb, lcol, lc.a); gTilt *= lc.a;
    // 砂れきの小石（3〜30 cm）は模様で。遠くは、石の散らばりのむらだけ
    if (gr > 0.02 && pd < 320.0) {
      float sp = vnoise(vW.xz * 1.15) * 0.5 + vnoise(vW.xz * 0.43 + 7.0) * 0.5;
      diffuseColor.rgb *= 1.0 + gr * 0.62 * (sp - 0.5) * (1.0 - smoothstep(120.0, 320.0, pd));
      diffuseColor.rgb = pebble(diffuseColor.rgb, vW.xz, gr, pd);
    }
  }
}` : ''}
${o.detail ? `{
  float fd = length(vW - cameraPosition);
  float k = 1.0 - smoothstep(60.0, 1400.0, fd);
  float n = ${o.land ? 'fd > 165.0 && dot(gTilt, gTilt) > 0.0 ? 0.5 : ' : ''}vnoise(vW.xz * 0.9) * 0.55 + vnoise(vW.xz * 0.21) * 0.45;
  float m = vnoise(vW.xz * 0.035);
  diffuseColor.rgb *= mix(1.0, 0.80 + 0.40 * n, k) * (0.92 + 0.16 * m);
${o.rock ? `  float s1 = vnoise(vec2((vW.x + vW.z) * 0.16, vW.y * 1.6));
  float s2 = vnoise(vec2((vW.x - vW.z) * 0.8, vW.y * 0.8));
  diffuseColor.rgb *= mix(1.0, 0.8 + 0.28 * s1 + 0.14 * s2, k);` : ''}
}` : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${o.land || o.clump ? 'if (dot(gTilt, gTilt) > 1e-4) normal = normalize(normal + (viewMatrix * vec4(gTilt, 0.0)).xyz * 0.62);' : ''}`)
      .replace('#include <lights_lambert_fragment>', o.snow ? `if (vSnow.x > 0.002) {
  // 雪のふち：格子の間の三角形が見えないように、大小のむらで決める。急な壁では、棚にだけ残る
  float fd = length(vW - cameraPosition), nk = 1.0 - smoothstep(40.0, 500.0, fd), s = vSnow.x;
  float steep = smoothstep(0.70, 0.46, (normal * mat3(viewMatrix)).y);
  float e = (vnoise(vW.xz * 0.028) - 0.5) * 0.55 + (vnoise(vW.xz * 0.11 + 7.3) - 0.5) * 0.45 + (vnoise(vW.xz * 0.55) - 0.5) * 0.25 * nk;
  ${lam ? '// 風で飛ばされた薄い雪のふちは細かい\n  e += uScour * nk * ((vnoise(vW.xz * 1.6 + 5.0) - 0.5) * 0.36 + (vnoise(vW.xz * 4.7) - 0.5) * 0.30 * (1.0 - smoothstep(20.0, 70.0, fd)));' : ''}
  float ledge = vnoise(vec2((vW.x + vW.z) * 0.035, vW.y * 0.13)) * 0.6 + vnoise(vec2((vW.x - vW.z) * 0.12, vW.y * 0.45 + 3.7)) * 0.4;
  float h = s + e * smoothstep(0.0, 0.3, s) * (1.0 - smoothstep(0.72, 0.98, s)) - steep * (0.95 - 0.95 * ledge) * (1.0 - 0.4 * uSnowStick);
  float wd = mix(0.16, 0.05, nk);
  float k = smoothstep(0.5 - wd, 0.5 + wd, h);
  float n = vnoise(vW.xz * 0.9), m = vnoise(vW.xz * 0.19 + 2.1);
  vec3 sc = uSnowC * (0.97 + 0.05 * m) * mix(1.0, 0.95 + 0.09 * n, nk);
  // 春から夏の雪：でこぼこのくぼみと、土ぼこり
  sc *= 1.0 - uSnowDirt * (0.10 * smoothstep(0.45, 0.8, m) + nk * 0.20 * smoothstep(0.55, 0.85, vnoise(vW.xz * 2.3)) + 0.12 * (1.0 - smoothstep(0.5, 0.75, h)));
  // 雪の森を遠くから：白い地面に、木の枝の色が点々と
  float cv = 1.0 - vSnow.y;
  if (cv > 0.01) {
    float tr = vnoise(vW.xz * 0.17 + 4.0) * 0.55 + vnoise(vW.xz * 0.43) * 0.45, th = 0.5 + (0.5 - cv) * 0.62;
    k *= 1.0 - mix(smoothstep(th - 0.07, th + 0.07, tr), cv, smoothstep(500.0, 2200.0, fd));
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, sc, k);
}
${lam ? coverGlsl(o) : ''}
#include <lights_lambert_fragment>` : `${lam ? coverGlsl(o) : ''}\n#include <lights_lambert_fragment>`)
      .replace('#include <lights_fragment_begin>', `float sunlitK = sunlit(vW);\n${LIGHTS}`)
      .replace('#include <opaque_fragment>', `
${o.glow ? '// 窓：昼は暗いガラス、夜は暖かい明かり（明るくしすぎると、色が飛んで白い窓になる）\noutgoingLight = mix(outgoingLight, vec3(1.0, 0.59, 0.22) * 0.85, clamp(vGlow * uGlowAmt * SKINK, 0.0, 1.0));'.replace('SKINK', o.skin ? 'skinK' : '1.0') : ''}
{
  vec3 vd = vW - cameraPosition;
  float fd = length(vd);
  vec3 dir = vd / max(fd, 1e-3);
${lam ? `  // ぬれた面のつやと、水たまりに映る空
  if (wetK > 0.01 && fd < 260.0) {
    float nv = max(dot(-dir, wetN), 0.0), fr = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
    vec3 rf = reflect(dir, wetN);
    vec3 sk = skyColor(normalize(vec3(rf.x, abs(rf.y) + 0.02, rf.z)));
    outgoingLight = mix(outgoingLight, sk, mix(min(fr, 0.6) * 0.32 * wetK, fr, pudK) * (1.0 - smoothstep(160.0, 260.0, fd)));
  }` : ''}
  float f = 1.0 - exp(-pow(fd * uFogDen, 1.6));
  vec3 fc = skyColor(normalize(vec3(dir.x, abs(dir.y) * 0.25 + 0.01, dir.z))) * uFogLight;
  // 白い面（雪）は、かすみより先に空の色へ溶ける
  float wh = smoothstep(0.55, 0.8, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)));
  f = max(f, uWhite * wh * smoothstep(2.0, 13.0, fd) * 0.97);
  outgoingLight = mix(outgoingLight, fc, clamp(f, 0.0, 1.0));
  // 虹は、向かいの山の手前にもかかる
  if (uBow > 0.0 && fd > 250.0) outgoingLight = max(outgoingLight + bowColor(dir) * smoothstep(250.0, 1800.0, fd), vec3(0.0));
}
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => o.key;
  return mat;
}

/** sRGB（0〜255）から線形の色 */
export const srgb = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);

/** 物を遠景・近景どちらの層で描くか（近景の四角の中なら近景） */
export function setLayer(o: THREE.Object3D, near: boolean) {
  const m = near ? 1 << LAYER_NEAR : 1 << LAYER_FAR;
  if (o.layers.mask !== m) o.traverse((c) => { c.layers.mask = m; });
}
