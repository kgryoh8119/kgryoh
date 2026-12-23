// 小屋の色
import * as THREE from 'three';

export const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
/** 表の色（写真・空中写真で見た色）。画面の明るさの処理で鮮やかになりすぎるぶん、灰色へ寄せて少し暗くする */
export const P0 = (c: [number, number, number]) => { const m = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; return C(...(c.map((v) => (v + (m - v) * 0.22) * 0.84) as [number, number, number])); };
