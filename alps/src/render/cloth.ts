// 人の体の「服・顔・髪」：Xbot（マネキン）の元の姿勢（T 字・+Z が前・単位はメートル）での位置で塗り分け、
// 服の厚みのぶん表面を少しふくらませ、細すぎる胴を人らしい太さにする。
// 顔（目・まゆ・口・ほお）・髪・ひげ・上着の切り替え・ファスナー・ポケット・裾・袖口・ひざのしわ・
// 靴のソール・靴ひも・スパッツ・ギプスまで、ここで描く。
import * as THREE from 'three';
import { patchMaterial } from './shared.ts';

/** 1 人分の塗り分けの値（uniform） */
export interface ClothUniforms {
  uJacket: { value: THREE.Color };
  uAccent: { value: THREE.Color };
  uPants: { value: THREE.Color };
  uBoots: { value: THREE.Color };
  uSkin: { value: THREE.Color };
  uHair: { value: THREE.Color };
  uGlove: { value: THREE.Color };
  uGaiterC: { value: THREE.Color };
  /** x 女性・y ひげ（0 なし 1 口ひげ 2 短いあごひげ）・z 手袋・w 年齢（0 若い〜1 年配） */
  uF1: { value: THREE.Vector4 };
  /** x 短パン・y 長い上着（白衣）・z スパッツ・w 半袖 */
  uF2: { value: THREE.Vector4 };
  /** x ギプス・y おなか（妊娠）・z ダウン・w 雨具（つや） */
  uF3: { value: THREE.Vector4 };
  /** x 筋肉・y 蝶ネクタイ・z 髪型・w 子ども */
  uF4: { value: THREE.Vector4 };
}

export const HAIR_ID = { short: 0, buzz: 1, long: 2, pony: 3, bun: 4, messy: 5, bald: 6 } as const;

export function clothUniforms(): ClothUniforms {
  const c = () => ({ value: new THREE.Color() });
  return {
    uJacket: c(), uAccent: c(), uPants: c(), uBoots: c(), uSkin: c(), uHair: c(), uGlove: c(), uGaiterC: c(),
    uF1: { value: new THREE.Vector4() }, uF2: { value: new THREE.Vector4() }, uF3: { value: new THREE.Vector4() }, uF4: { value: new THREE.Vector4() },
  };
}

const UNI = `
uniform vec3 uJacket; uniform vec3 uAccent; uniform vec3 uPants; uniform vec3 uBoots; uniform vec3 uSkin; uniform vec3 uHair; uniform vec3 uGlove; uniform vec3 uGaiterC;
uniform vec4 uF1; uniform vec4 uF2; uniform vec4 uF3; uniform vec4 uF4;
`;

// 体の場所の見分け（頂点・画素の両方で使う）
const REGION = `
float rArm(vec3 p) { return step(1.30, p.y) * smoothstep(0.175, 0.2, abs(p.x)); }
float rHand(vec3 p) { return rArm(p) * smoothstep(0.672, 0.69, abs(p.x)); }
float rHead(vec3 p) { return step(1.532, p.y) * (1.0 - rArm(p)); }
float hemY() { return mix(0.93, 0.70, uF2.y); }
float rTorso(vec3 p) { return step(hemY(), p.y) * (1.0 - rArm(p)) * (1.0 - rHead(p)); }
float rLeg(vec3 p) { return 1.0 - step(hemY(), p.y); }
float rBoot(vec3 p) { return rLeg(p) * (1.0 - smoothstep(0.148, 0.156, p.y)); }
float gauss2(vec2 d) { return exp(-dot(d, d)); }
`;

const VERT = `
varying vec3 vB;
${UNI}
${REGION}
vec3 shapeBody(vec3 p, vec3 n) {
  vec3 q = p;
  float ax = abs(p.x), y = p.y;
  // 細すぎる腰まわりを楕円の外まで押し出す
  float tw = exp(-pow((y - 1.2) / 0.11, 2.0)) * (1.0 - smoothstep(0.16, 0.2, ax)) * step(y, 1.40);
  if (tw > 0.002) {
    float hw = mix(0.122, 0.148, smoothstep(1.17, 1.34, y)) - 0.01 * uF1.x + uF4.x * 0.012;
    float e = length(vec2(p.x / hw, p.z / (p.z > 0.0 ? 0.104 : 0.098)));
    if (e < 1.0) q.xz = p.xz * mix(1.0, 1.0 / max(e, 0.2), tw);
  }
  // 腰の横の張り出しを細く（人形は腰が広すぎる）
  float pw = exp(-pow((y - 0.94) / 0.1, 2.0)) * smoothstep(0.11, 0.15, ax) * (1.0 - step(1.3, y));
  q.x *= mix(1.0, (0.11 + (ax - 0.11) * (0.5 + 0.12 * uF1.x)) / max(ax, 0.11), pw);
  float arm = rArm(p), hand = rHand(p), head = rHead(p), torso = rTorso(p), leg = rLeg(p), boot = rBoot(p);
  float sleeve = arm * (1.0 - hand) * (1.0 - uF2.w * smoothstep(0.33, 0.345, ax));
  float inf = 0.0;
  // 上着（ダウンはふくらみと縫い目）
  float puffT = 0.016 * (0.72 + 0.28 * cos(y * 6.2832 / 0.07));
  float puffA = 0.012 * (0.72 + 0.28 * cos(ax * 6.2832 / 0.075));
  inf += torso * (0.012 + uF3.z * puffT + smoothstep(1.455, 1.48, y) * 0.006 + uF4.x * 0.01 * smoothstep(1.2, 1.32, y));
  inf += sleeve * (0.010 + uF3.z * puffA + uF4.x * 0.014 * (1.0 - smoothstep(0.3, 0.46, ax)));
  inf += hand * uF1.z * 0.003;
  inf += leg * (1.0 - boot) * (0.006 + uF2.z * 0.012 * step(0.12, y) * (1.0 - smoothstep(0.39, 0.41, y)));
  inf += boot * (0.007 + 0.005 * (1.0 - smoothstep(0.02, 0.035, y)) + 0.004 * smoothstep(0.125, 0.145, y));
  // 胸（女性）
  inf += uF1.x * torso * 0.024 * gauss2(vec2((ax - 0.068) / 0.046, (y - 1.312) / 0.05)) * smoothstep(0.0, 0.09, p.z);
  // ギプス（右の脛）
  inf += uF3.x * leg * step(p.x, -0.015) * smoothstep(0.09, 0.11, y) * (1.0 - smoothstep(0.49, 0.51, y)) * 0.024;
  q += n * inf;
  // おなか（妊娠）
  q.z += uF3.y * 0.115 * gauss2(vec2(p.x / 0.115, (y - 1.13) / 0.115)) * smoothstep(-0.03, 0.07, p.z) * (1.0 - arm);
  return q;
}
`;

// 画素ごとの色・つや・凹凸
const FRAG = `
varying vec3 vB;
${UNI}
${REGION}
// 細い線や小さな形を、遠くでもちらつかないようにぼかす
float fill(float d) { float w = fwidth(d) * 0.9 + 1e-6; return 1.0 - smoothstep(-w, w, d); }
float ellD(vec2 q, vec2 c, vec2 r) { vec2 d = (q - c) / r; return (length(d) - 1.0) * min(r.x, r.y); }
float boxD(vec2 q, vec2 c, vec2 h) { vec2 d = abs(q - c) - h; return max(d.x, d.y); }
float segD(vec2 q, vec2 a, vec2 b) { vec2 pa = q - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float fine(float scale) { return 1.0 - smoothstep(0.25, 1.0, fwidth(vB.y) * scale); }

float gSkin = 0.0;
void clothShade(vec3 p, out vec3 col, out float rough, out float bump) {
  float ax = abs(p.x), y = p.y;
  float arm = rArm(p), hand = rHand(p), head = rHead(p), torso = rTorso(p), leg = rLeg(p), boot = rBoot(p);
  float hem = hemY();
  float front = smoothstep(0.02, 0.06, p.z);
  bump = 0.0;
  rough = 0.82;
  // 生地の細かいむら
  float grain = (vnoise(p.xy * 420.0 + p.z * 170.0) - 0.5) * 0.07 * fine(160.0);
  if (head > 0.5) {
    // ---- 頭：肌・顔・髪・ひげ
    vec3 skin = uSkin;
    vec2 q = vec2(ax, y);
    float fm = smoothstep(0.045, 0.085, p.z);
    // ほお・耳まわりの赤み、あごの影
    skin = mix(skin, skin * vec3(1.06, 0.84, 0.82), (0.10 + 0.14 * max(uF1.x, uF4.w)) * gauss2((q - vec2(0.05, 1.628)) / 0.019) * fm);
    skin *= 1.0 - 0.10 * smoothstep(1.575, 1.545, y);
    col = skin;
    rough = 0.6;
    gSkin = 1.0;
    // 口（唇と、合わせ目の線）
    vec3 lip = mix(skin, vec3(0.42, 0.12, 0.12), 0.32 + 0.22 * uF1.x);
    float lips = fill(ellD(q, vec2(0.0, 1.5975), vec2(0.0165, 0.0058 + 0.0012 * uF1.x)));
    col = mix(col, lip, lips * fm);
    col = mix(col, vec3(0.2, 0.08, 0.07), fill(segD(q, vec2(0.0, 1.598), vec2(0.0155, 1.5992)) - 0.0007) * fm * 0.85);
    // 目：白目・黒目・瞳・光
    vec2 E = vec2(0.0338, 1.6642);
    float ew = ellD(q, E, vec2(0.0118, 0.0062));
    col = mix(col, vec3(0.93, 0.91, 0.88), fill(ew) * fm);
    float iris = fill(length(q - (E + vec2(-0.0006, -0.0003))) - 0.0056) * fill(ew);
    col = mix(col, vec3(0.16, 0.09, 0.05), iris * fm);
    col = mix(col, vec3(0.02), fill(length(q - (E + vec2(-0.0006, -0.0003))) - 0.0026) * fm);
    col = mix(col, vec3(1.0), fill(length(q - (E + vec2(-0.0024, 0.0015))) - 0.0012) * fm);
    // まぶたのふち（まつげ）
    float lid = fill(abs(ew + 0.0002) - 0.0007 - 0.0005 * uF1.x) * step(E.y - 0.0015, y);
    col = mix(col, vec3(0.06, 0.04, 0.035), lid * fm);
    // まゆ
    float bx = clamp((ax - 0.0355) / 0.0175, -1.0, 1.0);
    float by = 1.6868 + 0.0032 * (1.0 - bx * bx) - 0.0012 * bx;
    float brow = fill(max(abs(y - by) - (0.0023 - 0.0007 * uF1.x) * (1.0 - 0.45 * bx * bx), abs(ax - 0.0355) - 0.0175));
    col = mix(col, uHair * 0.55, brow * fm);
    // ひげ
    float stub = 0.65 + 0.35 * vnoise(q * 900.0);
    if (uF1.y > 0.5) {
      float mus = fill(max(abs(y - 1.6085) - 0.0042, ax - 0.022 - (1.613 - y) * 0.6));
      float full = (uF1.y > 1.5 ? 1.0 : 0.0) * step(y, 1.622) * smoothstep(-0.02, 0.03, p.z) * (1.0 - smoothstep(0.075, 0.085, ax)) * (1.0 - lips);
      float bd = max(mus, full * (0.6 + 0.4 * step(y, 1.592)));
      col = mix(col, uHair * 0.85, bd * stub * 0.92);
    }
    // 髪：前は額の上、横は耳の上、後ろはうなじまで
    float at = abs(atan(p.x, p.z - 0.003));
    float st = uF4.z;
    float hl = 1.722 - 0.012 * smoothstep(0.3, 0.9, at) - 0.045 * smoothstep(1.0, 1.5, at) - 0.064 * smoothstep(1.9, 2.6, at);
    hl -= 0.022 * smoothstep(1.15, 1.3, at) * (1.0 - smoothstep(1.4, 1.55, at));
    if (abs(st - 2.0) < 0.5) hl = min(hl, 1.722 - 0.012 * smoothstep(0.3, 0.9, at) - 0.12 * smoothstep(0.95, 1.4, at) - 0.1 * smoothstep(1.9, 2.6, at));
    float hair = smoothstep(hl - 0.002, hl + 0.002, y);
    if (abs(st - 6.0) < 0.5) hair *= smoothstep(1.15, 1.4, at) * (1.0 - smoothstep(1.695, 1.70, y));
    float strand = 0.78 + 0.34 * mix(0.5, vnoise(vec2(at * 70.0, y * 9.0)), fine(90.0));
    vec3 hc = uHair * strand;
    if (abs(st - 1.0) < 0.5) hc = mix(skin, uHair, 0.55 + 0.25 * vnoise(q * 700.0 + p.z * 300.0));
    col = mix(col, hc, hair);
    rough = mix(rough, 0.5, hair);
    return;
  }
  if (hand > 0.5) {
    if (uF1.z > 0.5) {
      col = uGlove * (1.0 + grain);
      // 手の甲の補強と指の付け根
      col *= 1.0 - 0.18 * step(0.735, ax) * step(1.44, y) * (1.0 - step(0.79, ax));
      col *= 1.0 - 0.25 * fill(abs(ax - 0.682) - 0.004);
      rough = 0.85;
    } else {
      col = uSkin * (1.0 - 0.12 * step(0.8, ax));
      rough = 0.6;
      gSkin = 1.0;
    }
    return;
  }
  if (arm > 0.5) {
    // ---- 袖
    col = uJacket;
    float ss = uF2.w * smoothstep(0.335, 0.34, ax);
    // 肩の切り替え（上側）
    col = mix(col, uAccent, fill(1.466 - y) * step(ax, 0.36) * (1.0 - ss));
    // 袖口
    float cuff = fill(abs(ax - 0.659) - 0.014);
    col *= 1.0 - 0.22 * cuff;
    col = mix(col, uAccent, fill(boxD(vec2(ax, y), vec2(0.66, 1.474), vec2(0.008, 0.006))));
    // ひじのしわ
    bump += sin(ax * 6.2832 / 0.016 + sin(y * 300.0) * 0.6) * 0.0011 * exp(-pow((ax - 0.43) / 0.035, 2.0));
    bump += sin(ax * 6.2832 / 0.02) * 0.0006 * smoothstep(0.55, 0.64, ax);
    // ダウンの縫い目
    if (uF3.z > 0.5) { float c = cos(ax * 6.2832 / 0.075); bump += c * 0.004; col *= 1.0 - 0.3 * fill(-(c + 0.96)); }
    col *= 1.0 + grain;
    // 半袖：ひじから先は肌
    if (ss > 0.5) { col = mix(uSkin, uJacket * 0.8, fill(ax - 0.347)); bump = 0.0; rough = 0.6; gSkin = 1.0; return; }
    rough = mix(0.8, 0.38, uF3.w);
    return;
  }
  if (torso > 0.5) {
    // ---- 上着
    col = uJacket;
    // 肩の切り替え
    float yoke = fill(1.402 + 0.03 * smoothstep(0.0, 0.17, ax) * front - y);
    col = mix(col, uAccent, yoke);
    // 裾のゴム
    col *= 1.0 - 0.2 * fill(abs(y - hem - 0.014) - 0.014);
    // 襟の内側
    col = mix(col, uAccent * 0.8, fill(1.527 - y) * (1.0 - front * 0.4));
    // 前のファスナーとフラップ
    float zip = fill(ax - 0.0042) * front;
    col *= 1.0 - 0.12 * fill(ax - 0.013) * front;
    col = mix(col, vec3(0.05), zip);
    col = mix(col, vec3(0.62, 0.62, 0.6), fill(boxD(vec2(ax, y), vec2(0.0, 1.497), vec2(0.0055, 0.011))) * front);
    // 胸ポケットのファスナー（左胸）と小さなロゴ（右胸）
    float pz = fill(segD(vec2(p.x, y), vec2(0.04, 1.365), vec2(0.088, 1.33)) - 0.0016) * front;
    col = mix(col, vec3(0.06), pz);
    col = mix(col, mix(col, vec3(0.95), 0.6), fill(ellD(vec2(p.x, y), vec2(-0.072, 1.37), vec2(0.008, 0.0045))) * front);
    // 脇の縫い目
    col *= 1.0 - 0.15 * fill(abs(p.z) - 0.0016) * step(0.08, ax);
    // 蝶ネクタイ
    if (uF4.y > 0.5) {
      float bt = fill(max(abs(y - 1.478) - 0.012 * (0.4 + ax / 0.03), ax - 0.03)) * front;
      col = mix(col, vec3(0.6, 0.04, 0.06), bt);
    }
    // しわ：脇・おなか
    bump += sin(y * 6.2832 / 0.022 + p.x * 40.0) * 0.0007 * exp(-pow((y - 1.16) / 0.05, 2.0));
    bump += sin(p.z * 6.2832 / 0.02 + y * 30.0) * 0.0008 * smoothstep(0.1, 0.15, ax) * exp(-pow((y - 1.34) / 0.05, 2.0));
    if (uF3.z > 0.5) { float c = cos(y * 6.2832 / 0.07); bump += c * 0.004; col *= 1.0 - 0.3 * fill(-(c + 0.96)); }
    col *= 1.0 + grain;
    rough = mix(0.8, 0.38, uF3.w);
    return;
  }
  if (boot > 0.5) {
    // ---- 靴
    col = uBoots;
    rough = 0.6;
    float sx = p.x - sign(p.x) * 0.085;
    // かかと・つま先の補強（ゴム）
    float rand = fill(y - 0.04 - 0.025 * smoothstep(0.08, 0.14, p.z));
    col = mix(col, vec3(0.06), rand * 0.9);
    // 中底の色の帯とソール
    col = mix(col, vec3(0.42, 0.4, 0.36), fill(abs(y - 0.026) - 0.005));
    col = mix(col, vec3(0.04), fill(y - 0.021));
    // 靴ひも
    float tongue = smoothstep(0.03, 0.05, p.z) * fill(abs(sx) - 0.016) * step(0.065, y);
    col = mix(col, uBoots * 0.55, tongue);
    float lace = fill(abs(fract(y / 0.013) - 0.5) - 0.18) * tongue * fill(abs(sx) - 0.013);
    col = mix(col, vec3(0.45, 0.12, 0.06), lace);
    // 履き口
    col = mix(col, vec3(0.08), smoothstep(0.134, 0.14, y));
    bump += lace * 0.0006;
    return;
  }
  // ---- ズボン
  col = uPants;
  float lx = ax - 0.088;
  // 横の縫い目・太もものポケット・ひざの立体裁断
  col *= 1.0 - 0.16 * fill(abs(p.z + 0.004) - 0.0015) * step(0.03, lx);
  float pk = step(0.025, lx) * step(abs(p.z), 0.05);
  float pkO = fill(abs(boxD(vec2(p.z, y), vec2(0.0, 0.70), vec2(0.042, 0.075))) - 0.0018);
  col *= 1.0 - 0.3 * pkO * pk;
  col *= 1.0 - 0.12 * pk * fill(boxD(vec2(p.z, y), vec2(0.0, 0.765), vec2(0.044, 0.012)));
  float knee = exp(-pow((y - 0.53) / 0.05, 2.0)) * front;
  bump += sin(y * 6.2832 / 0.02 + lx * 40.0) * 0.0009 * knee;
  col *= 1.0 - 0.16 * fill(abs(y - 0.56) - 0.0016) * front * step(lx, 0.04);
  col *= 1.0 - 0.15 * fill(abs(y - 0.5) - 0.0016) * front * step(lx, 0.04);
  // 股の補強
  col *= 1.0 - 0.08 * fill(ax - 0.022) * step(0.82, y);
  // 裾
  col *= 1.0 - 0.22 * fill(abs(y - 0.172) - 0.016);
  rough = 0.85;
  // 短パン：ひざから下は肌、くるぶしは靴下
  if (uF2.x > 0.5 && y < 0.57) {
    col = mix(uSkin, uPants * 0.75, fill(abs(y - 0.575) - 0.008));
    col = mix(col, vec3(0.85, 0.85, 0.82), fill(y - 0.205));
    bump = 0.0;
    rough = 0.6;
    gSkin = step(0.21, y);
  }
  // スパッツ（冬）
  if (uF2.z > 0.5) {
    float g = step(0.12, y) * fill(y - 0.40);
    col = mix(col, uGaiterC, g);
    col = mix(col, vec3(0.05), g * fill(abs(p.z - 0.06 - 0.0) - 0.004) * front);
    col = mix(col, vec3(0.04), fill(abs(y - 0.13) - 0.006) * step(0.11, y));
  }
  // ギプス（右の脛）と包帯の筋
  if (uF3.x > 0.5 && p.x < -0.015 && y > 0.1 && y < 0.5) {
    col = vec3(0.92, 0.91, 0.87);
    float bw = fract((y + atan(p.x + 0.088, p.z) * 0.006) / 0.024);
    col *= 1.0 - 0.1 * fill(abs(bw - 0.5) - 0.06);
    rough = 0.95;
  }
  col *= 1.0 + grain;
}
`;

/** 体（Surface と Joints）の材質。joints は関節の部品で、少し暗くして服のしわに見せる */
export function clothMaterial(joints: boolean, u: ClothUniforms) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvB = position;\ntransformed = shapeBody(position, normal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 clothCol; float clothRough; float clothBump;
clothShade(vB, clothCol, clothRough, clothBump);
diffuseColor.rgb = clothCol * ${joints ? 'mix(0.86, 1.0, gSkin)' : '1.0'};`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clothRough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec2 dH = vec2(dFdx(clothBump), dFdy(clothBump));
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection;
  vec3 grad = sign(det) * (dH.x * r1 + dH.y * r2);
  normal = normalize(abs(det) * normal - grad);
}`);
  };
  m.customProgramCacheKey = () => (joints ? 'cloth3-j' : 'cloth3');
  return patchMaterial(m, { key: joints ? 'cloth3-j' : 'cloth3' });
}
