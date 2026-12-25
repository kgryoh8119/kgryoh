// 燕岳の花こう岩の岩。名前のある岩と大きな岩の群れは rockset.ts、ここは砂れきに散らばる小さめの岩：丸く風化した塊を積み重ねた塔。位置と大きさは sim/granite.ts、当たり判定は大岩（shelters）と同じ
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { heightAt, heightBase, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { createRockSets } from './rockset.ts';
import { LAYER_FAR, LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

/** 角の丸い、ゆがんだ塊 */
function lump(seed: number, detail = 3): THREE.BufferGeometry {
  const g = mergeVertices(new THREE.IcosahedronGeometry(0.5, detail).deleteAttribute('normal').deleteAttribute('uv')), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) * 2, y = p.getY(i) * 2, z = p.getZ(i) * 2;
    // 箱と球のあいだの形にして、浅い割れ目を 2 本入れる
    const m = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)), k = 0.5 / (0.3 + 0.7 * m);
    const w = 1 + 0.12 * Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 + seed * 2) - 0.1 * Math.exp(-(((y - 0.25 + 0.3 * x) / 0.12) ** 2)) - 0.07 * Math.exp(-(((x - 0.3 + 0.2 * z) / 0.1) ** 2));
    x *= k * w; y *= k * w; z *= k * w;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

const COLS = [srgb(176, 171, 160), srgb(158, 154, 146), srgb(184, 178, 166), srgb(144, 141, 134)];
const CAP = 1200;
/** 遠さごとの細かさ：近く（影つき）・山の中・遠くの稜線。遠い岩まで細かく影つきで描くと、北アルプスのどこにいても重い */
const LOD = [{ to: 220, detail: 3 }, { to: 1300, detail: 1 }, { to: 4000, detail: 0 }];

export function createTors() {
  const group = new THREE.Group();
  const mat = patchMaterial(new THREE.MeshLambertMaterial({}), { key: 'tor', wet: 0.7 });
  const meshes = LOD.flatMap((q, l) => [1, 4, 9].map((seed) => {
    const g = lump(seed, q.detail);
    const m = new THREE.InstancedMesh(g, mat, CAP);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = l === 0; m.receiveShadow = l < 2;
    m.layers.set(LAYER_FAR); if (l < 2) m.layers.enable(LAYER_NEAR);
    group.add(m);
    return m;
  }));
  let key = '';
  const sets = createRockSets();
  group.add(sets.group);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), V = new THREE.Vector3(), col = new THREE.Color();
  return {
    group,
    /** 決まった岩は、近づいたら 1 コマに 1 群れずつ細かくする（毎コマ呼ぶ） */
    refine: sets.update,
    update(t: Terrain, px: number, pz: number) {
      const list = t.shelters.filter((s) => s.tor && s.tor.set === undefined), near = list.length > 0 && Math.hypot(list[0].x - px, list[0].z - pz) < 4000;
      const k = near ? `${t.rev}:${t.season.id}:${Math.round(px / 60)}:${Math.round(pz / 60)}` : '';
      if (k === key) return;
      key = k;
      for (const m of meshes) { m.count = 0; m.visible = false; }
      if (!near) return;
      for (const s of list) {
        const { h, seed } = s.tor!, H = (q: number) => hash2(seed, q, 311), d = Math.hypot(s.x - px, s.z - pz), close = d < 90;
        const l = LOD.findIndex((q) => d < q.to);
        if (l < 0) continue;
        let y = (close ? heightAt(t, s.x, s.z) : heightBase(t, s.x, s.z)) - 0.5, w = s.r * 2.1, x = s.x, z = s.z, i = 0;
        const top = y + 0.5 + h, lean = H(1) * 6.28;
        while (y < top && i < 6) {
          const bh = Math.min(top - y + 0.35, w * (0.55 + 0.45 * H(10 + i)));
          const m = meshes[l * 3 + Math.floor(H(20 + i) * 3)];
          if (m.count >= CAP) break;
          E.set((H(30 + i) - 0.5) * 0.35, H(40 + i) * 6.28, (H(50 + i) - 0.5) * 0.35);
          M.compose(P.set(x, y + bh / 2, z), Q.setFromEuler(E), V.set(w, bh * 1.15, w * (0.72 + 0.4 * H(60 + i))));
          m.setMatrixAt(m.count, M);
          col.copy(COLS[Math.floor(H(70 + i) * 4)]);
          if (t.season.id === 'winter' && i > 0) col.lerp(srgb(236, 240, 248), 0.45);
          m.setColorAt(m.count++, col);
          y += bh * 0.82; w *= 0.62 + 0.3 * H(80 + i);
          x += Math.cos(lean) * 0.16 * w; z += Math.sin(lean) * 0.16 * w; i++;
        }
      }
      for (const m of meshes) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
    },
  };
}
