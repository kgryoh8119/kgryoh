// 岩稜（大キレット〜西穂独標・前穂）の岩の表情：足もとのまわりだけ、急な所に割れた岩を軽く並べる（斜面に半分埋め、地面と近い明るさにする）。
// 地形は 3 m 間隔の標高で描いてあるので、岩は小さめにして形をこわさない。登山道と小屋の敷地には置かない。岩の並びは推定
import * as THREE from 'three';
import { siteRough } from '../sim/hutplace.ts';
import { fineWeight } from '../sim/finedem.ts';
import { gradAt, nearestTrail, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { ROCK, blockGeo } from './crags.ts';
import { LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

const R = 78, SP = 2.3, CAP = 900, MOVE = 20;

export function createRidgeCrags() {
  const group = new THREE.Group();
  const mat = patchMaterial(new THREE.MeshLambertMaterial({ flatShading: true }), { key: 'crag', wet: 0.7, fade: true, fadeR: 0.45 });
  const meshes = [blockGeo(11, 0.7), blockGeo(12, 0.9)].map((g) => {
    const m = new THREE.InstancedMesh(g, mat, CAP);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    m.count = 0;
    m.visible = false;
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    m.layers.set(LAYER_NEAR);
    group.add(m);
    return m;
  });
  let key = '';
  const M = new THREE.Matrix4(), S = new THREE.Matrix4(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  const vs = new THREE.Vector3(), vn = new THREE.Vector3(), vd = new THREE.Vector3();

  function rebuild(t: Terrain, px: number, pz: number, surf: (x: number, z: number) => number) {
    const cx = Math.round(px / MOVE) * MOVE, cz = Math.round(pz / MOVE) * MOVE, on = !!t.ridge && t.region.id !== 'kisokoma'; // 宝剣岳は hokenrock.ts
    const k = on ? `${cx}:${cz}:${t.rev}:${t.season.id}` : '';
    if (k === key) return;
    key = k;
    for (const m of meshes) { m.count = 0; m.visible = false; }
    if (!on) return;
    const winter = t.season.id === 'winter', n = Math.ceil(R / SP), gx0 = Math.round(cx / SP), gz0 = Math.round(cz / SP);
    for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) {
      const gx = gx0 + a, gz = gz0 + b, r = hash2(gx, gz, 201);
      const x = (gx + r - 0.5) * SP, z = (gz + hash2(gx, gz, 202) - 0.5) * SP;
      if (Math.hypot(x - cx, z - cz) > R || fineWeight(t.ridge!, x, z) < 0.5) continue;
      const [sx, sz] = gradAt(t, x, z), sl = Math.hypot(sx, sz);
      if (sl < 0.6 || hash2(gx, gz, 203) > (sl - 0.45) * (t.noiseA(x / 11, z / 11) > 0.05 ? 1.3 : 0.18)) continue;
      if (t.sites && siteRough(t.sites, x, z) < 1) continue;
      const big = hash2(gx, gz, 204), td = nearestTrail(t, x, z).dist, f = Math.min(1, Math.max(0.45, (td - 1.2) / 6));
      const L = (1.6 + 3.2 * big * big) * f, W = (1.3 + 1.7 * hash2(gx, gz, 205)) * f, T = (0.8 + 0.9 * hash2(gx, gz, 206)) * f;
      if (td < 1.4 + Math.max(L, W) * 0.55) continue;
      // 長い辺は等高線の向き。上の面は斜面より少し水平に起こす（岩の段）
      vn.set(-sx, 1, -sz).normalize().lerp(up, 0.22).normalize();
      vs.set(-sz, 0, sx).normalize().applyAxisAngle(vn, (hash2(gx, gz, 207) - 0.5) * 0.7);
      vd.crossVectors(vs, vn).normalize();
      vs.crossVectors(vn, vd).normalize();
      const m = meshes[hash2(gx, gz, 208) < 0.5 ? 0 : 1];
      if (m.count >= CAP) continue;
      M.makeBasis(vs, vn, vd).multiply(S.makeScale(L, T, W)).setPosition(x, surf(x, z) - T * 0.27 * Math.hypot(1, sl) / 1.4, z);
      m.setMatrixAt(m.count, M);
      col.copy(ROCK[Math.floor(hash2(gx, gz, 209) * ROCK.length)]).multiplyScalar(0.56 + 0.2 * hash2(gx, gz, 210));
      if (winter && sl < 1.3) col.lerp(srgb(228, 232, 240), 0.35);
      m.setColorAt(m.count++, col);
    }
    for (const m of meshes) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    }
  }
  return { group, rebuild, clear() { key = ''; for (const m of meshes) { m.count = 0; m.visible = false; } } };
}
