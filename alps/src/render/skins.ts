// 家・塀・石垣などの面の模様（瓦の筋、波板とさび、板張り、窓の枠とカーテンなど）。形を増やさず、画素ごとに描く。
// 面ごとの属性 aSkin =（種類, 横の位置 m, 縦の位置 m, そのほか）。render/landmarks.ts の Buf.sq で付ける。遠くの形には付けない
export const SK = { none: 0, kawara: 1, seam: 2, wave: 3, siding: 4, board: 5, mortar: 6, window: 7, door: 8, shutter: 9, stone: 10, block: 11, conc: 12, hedge: 13, vinyl: 14, yard: 15, furrow: 16 } as const;

export const SKIN_GLSL = /* glsl */ `
varying vec4 vSkin;
float skinK = 1.0;
/** 1 おきの線（太さ w、画素の幅 f）。遠くでは平均の濃さへ寄せる */
float ln1(float x, float w, float f) { float d = abs(fract(x - 0.5) - 0.5); return mix(1.0 - smoothstep(max(0.0, w - f) * 0.5, (w + f) * 0.5 + 1e-4, d), w, smoothstep(0.35, 1.0, f)); }
vec3 skinCol(vec3 c, vec4 q, vec2 fw, float night) {
  int ty = int(q.x + 0.5);
  vec2 p = q.yz;
  float big = vnoise(p * vec2(0.9, 0.35) + q.w * 37.0);
  if (ty == 1) { // 桟瓦：縦のうねり（0.3 m）と、段（0.26 m）の影
    vec2 g = p / vec2(0.3, 0.26), f = fw / vec2(0.3, 0.26); float kx = 1.0 - smoothstep(0.3, 0.8, f.x), ky = 1.0 - smoothstep(0.3, 0.8, f.y);
    float w = cos(6.2832 * g.x), v = hash12(floor(g) + 3.0);
    c *= 1.0 + kx * (0.20 * w - 0.05) + 0.10 * (v - 0.5) * kx * ky + 0.14 * (big - 0.5);
    c *= 1.0 - 0.45 * ky * smoothstep(0.80, 0.98, fract(g.y)) - 0.06 * (1.0 - ky);
  } else if (ty == 2) { // 金属の屋根：0.42 m おきのはぜ
    float x = p.x / 0.42, f = fw.x / 0.42;
    c *= 1.0 - 0.36 * ln1(x, 0.10, f) + 0.16 * ln1(x + 0.09, 0.07, f) + 0.05 * (hash12(vec2(floor(x + 0.5), 7.0)) - 0.5);
    c *= 0.93 + 0.14 * vnoise(p * vec2(2.2, 0.3));
  } else if (ty == 3) { // 波板：縦の筋、1.8 m ごとの重ね、さび（q.w）
    float x = p.x / 0.09, f = fw.x / 0.09, r = vnoise(p * vec2(1.1, 0.45) + 11.0) * 0.55 + vnoise(p * vec2(6.0, 2.2)) * 0.3 + vnoise(p * 17.0) * 0.15;
    c *= 1.0 + 0.20 * cos(6.2832 * x) * (1.0 - smoothstep(0.3, 0.8, f)) - 0.22 * ln1(p.y / 1.8, 0.012, fw.y / 1.8) - 0.10 * ln1(p.x / 0.8, 0.03, fw.x / 0.8);
    c = mix(c, vec3(0.20, 0.085, 0.040) * (0.7 + 0.6 * r), smoothstep(1.02 - q.w, 1.22 - q.w, r + 0.22 * ln1(p.y / 1.8, 0.10, fw.y / 1.8)) * 0.85);
  } else if (ty == 4) { // サイディング：横の目地 0.15 m と、板の継ぎ目
    c *= 1.0 - 0.20 * ln1(p.y / 0.152, 0.10, fw.y / 0.152) - 0.22 * ln1(p.x / 3.03 + 0.2, 0.005, fw.x / 3.03);
    c *= 0.96 + 0.08 * big;
  } else if (ty == 5) { // 縦の板張り：板ごとに濃さが違い、下ほど風雨で黒い
    float x = p.x / 0.2, f = fw.x / 0.2, v = hash12(vec2(floor(x), 5.0));
    c *= (1.0 - 0.5 * ln1(x, 0.07, f)) * (0.86 + 0.28 * mix(v, 0.5, smoothstep(0.4, 1.0, f))) * (0.80 + 0.20 * smoothstep(0.0, 1.2, p.y)) * (0.92 + 0.16 * vnoise(p * vec2(22.0, 1.2)));
  } else if (ty == 6) { // モルタル：むらと、下の泥はね
    c *= 0.93 + 0.10 * big + 0.05 * vnoise(p * 6.0);
    c = mix(c, c * vec3(0.66, 0.60, 0.52), 0.55 * smoothstep(0.7, 0.0, p.y + 0.5 * (vnoise(p * vec2(2.0, 1.0)) - 0.5)));
  } else if (ty == 7) { // 引き違いの窓：枠と桟、カーテンか暗い部屋、上のほうに空の映りこみ。夜は、雨戸を閉めた家もある
    float n = floor(p.x * 0.01), s = p.x - n * 100.0 - 10.0, t = p.y, id = q.w, fx = fw.x, fy = fw.y;
    float edge = min(min(s, n - s), 9.0), bar = min(edge, abs(fract(s + 0.5) - 0.5));
    bool brown = fract(id * 7.31) < 0.3; vec3 fr = brown ? vec3(0.055, 0.038, 0.028) : vec3(0.42, 0.44, 0.45);
    float frame = max(1.0 - smoothstep(0.05 - fx * 0.5, 0.05 + fx * 0.5 + 1e-4, bar), 1.0 - smoothstep(0.045 - fy * 0.5, 0.045 + fy * 0.5 + 1e-4, min(t, 1.0 - t)));
    if (id < 0.1 || (night > 0.3 && fract(id * 3.77) < 0.42)) { c = vec3(0.30, 0.28, 0.25) * (1.0 - 0.28 * ln1(s * 11.0, 0.35, fx * 11.0)); c = mix(c, fr * 0.8, frame); skinK = 0.0; }
    else {
      float cur = fract(id * 13.7), open = 0.16 + 0.2 * fract(id * 29.3), side = abs(s / n - 0.5) * 2.0;
      float lace = cur < 0.6 ? 1.0 : step(1.0 - open, side), fold = 0.95 + 0.05 * sin(s * 31.0 + 2.0 * sin(s * 9.0)) * (1.0 - smoothstep(0.02, 0.08, fx));
      vec3 room = vec3(0.020, 0.022, 0.024) + vec3(0.05, 0.06, 0.07) * smoothstep(0.35, 1.0, t);
      c = mix(room, vec3(0.30, 0.29, 0.265) * fold, lace * (cur < 0.6 ? 0.62 : 0.9)) + vec3(0.030, 0.040, 0.052) * smoothstep(0.2, 1.0, t);
      c = mix(c, fr, frame); skinK = (1.0 - frame) * (0.55 + 0.35 * lace * fold);
    }
  } else if (ty == 8) { // 玄関の引き戸：縦の格子とすりガラス
    float n = 2.0, s = p.x, fx = fw.x;
    float bar = max(1.0 - smoothstep(0.05, 0.05 + fx + 1e-4, abs(fract(s + 0.5) - 0.5)), max(ln1(s * 6.0, 0.22, fx * 6.0) * step(0.28, p.y), 1.0 - smoothstep(0.02, 0.02 + fw.y + 1e-4, min(abs(p.y - 0.28), min(p.y, 1.0 - p.y)))));
    if (p.y < 0.28) bar = max(bar, 0.85);
    c = mix(vec3(0.20, 0.205, 0.20), c, bar); skinK = 1.0 - bar;
  } else if (ty == 9) { c *= 1.0 - 0.30 * ln1(p.x / 0.07, 0.35, fw.x / 0.07) - 0.25 * ln1(p.y / 0.9, 0.03, fw.y / 0.9); }
  else if (ty == 10) { // 玉石積み：石ごとの丸みと、暗いすき間
    vec2 g = p / vec2(0.42, 0.34), i = floor(g), f = fract(g); float d1 = 9.0, d2 = 9.0, id = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), h = vec2(hash12(i + o), hash12(i + o + 19.7)) * 0.7 + 0.15; float d = length(o + h - f); if (d < d1) { d2 = d1; d1 = d; id = hash12(i + o + 5.1); } else d2 = min(d2, d); }
    float far = smoothstep(0.25, 0.7, max(fw.x, fw.y) / 0.38), gap = smoothstep(0.02, 0.20, d2 - d1);
    c *= mix((0.72 + 0.5 * id) * mix(0.34, 1.0, gap) * (1.10 - 0.35 * d1), 0.80, far);
    c = mix(c, vec3(0.055, 0.075, 0.030), 0.45 * smoothstep(0.55, 0.8, vnoise(p * 1.4)) * (1.0 - far));
  } else if (ty == 11) { // ブロック塀：0.4×0.2 m。黒い雨じみ
    float row = floor(p.y / 0.2), x = p.x / 0.4 + 0.5 * mod(row, 2.0);
    c *= 1.0 - 0.30 * max(ln1(p.y / 0.2, 0.06, fw.y / 0.2), ln1(x, 0.03, fw.x / 0.4)) + 0.10 * (hash12(vec2(floor(x), row)) - 0.5) * (1.0 - smoothstep(0.3, 0.8, fw.x / 0.4));
    c *= 1.0 - 0.32 * smoothstep(0.45, 0.8, vnoise(p * vec2(1.7, 0.25) + 3.0));
  } else if (ty == 12) { // 打ち放しのコンクリート
    c *= (0.90 + 0.14 * vnoise(p * 2.3)) * (1.0 - 0.26 * smoothstep(0.5, 0.85, vnoise(p * vec2(1.9, 0.22) + 9.0))) * (1.0 - 0.18 * ln1(p.x / 1.8, 0.012, fw.x / 1.8));
  } else if (ty == 13) { // 刈り込んだ生垣：葉の房と暗いすき間
    float a = vnoise(p * 7.0 + q.w * 13.0), e = vnoise(p * 19.0), k = 1.0 - smoothstep(0.05, 0.2, max(fw.x, fw.y));
    c *= mix(0.86, 0.50 + 0.62 * a + 0.42 * (e - 0.3), k);
  } else if (ty == 14) { // ビニールハウス：骨組みの筋と、よごれのむら
    c *= 1.0 - 0.30 * ln1(p.x / 0.5, 0.07, fw.x / 0.5) - 0.12 * ln1(p.y / 1.4, 0.03, fw.y / 1.4); c *= 0.88 + 0.18 * big;
  } else if (ty == 15) { // 庭の土：踏まれたむら、小石、落ち葉のかけら。q.w は砂利の多さ
    float k = 1.0 - smoothstep(0.012, 0.05, max(fw.x, fw.y)), n = vnoise(p * 1.1), m = vnoise(p * 5.3), g = hash12(floor(p / 0.045 + 0.5 * vnoise(p * 9.0))), s = step(0.93 - 0.5 * q.w, g);
    c *= 0.86 + 0.20 * n + 0.10 * m;
    c *= 1.0 + k * (s * (0.30 * (hash12(floor(p / 0.045)) - 0.35)) - 0.10 * (vnoise(p * 27.0) - 0.4) - 0.24 * q.w * smoothstep(0.5, 0.2, vnoise(p * 21.0)));
  } else if (ty == 16) { // 畑のうね（1 m おき）。q.w の整数は作物の色、小数は葉のおおう割合
    float x = p.x, f = fw.x, near = 1.0 - smoothstep(0.3, 0.9, f), row = 0.5 + 0.5 * cos(6.2832 * x), kd = floor(q.w), cv = fract(q.w), fine = 1.0 - smoothstep(0.02, 0.08, max(fw.x, fw.y));
    vec3 g = kd < 1.5 ? vec3(0.080, 0.145, 0.040) : kd < 2.5 ? vec3(0.075, 0.150, 0.085) : kd < 3.5 ? mix(vec3(0.10, 0.17, 0.045), vec3(0.60, 0.48, 0.035), smoothstep(0.25, 0.7, vnoise(p * vec2(6.0, 7.0)))) : kd < 4.5 ? vec3(0.255, 0.165, 0.060) : vec3(0.055, 0.125, 0.025);
    c *= (0.88 + 0.22 * vnoise(p * vec2(0.8, 0.21))) * (1.0 - near * 0.38 * (1.0 - row)) * (1.0 + near * 0.10 * sin(6.2832 * x));
    c *= 1.0 - fine * 0.26 * (vnoise(p * 23.0) - 0.45) - fine * 0.12 * (vnoise(p * 9.0) - 0.5);
    float clump = vnoise(vec2(floor(x) * 7.3, p.y * 2.3)), a = cv * mix(0.85, smoothstep(0.10, 0.75, row + 0.35 * (clump - 0.5)) * 1.25, near) * mix(1.0, step(0.12, clump), near * step(cv, 0.8));
    c = mix(c, g * (0.72 + 0.5 * vnoise(p * vec2(3.1, 5.3))), clamp(a, 0.0, 1.0));
  }
  return max(c, vec3(0.0));
}`;
