// 一ノ倉沢への道の広場（ichinokura.ts の一部。ほかの表を読み込まないので、どこからでも先に読める）
/** 道のわきの広場（s は土合口駅から、off は一ノ倉沢へ向かって右が正）。kind は地面の見た目 */
export const ICHINOKURA_YARDS: { at: [number, number]; az: number; off: number; hw: number; hd: number; dy: number; g?: number; kind: 'gravel' | 'asphalt' | 'grass' }[] = [
  { at: [36.84181, 138.95608], az: 317, off: -5.2, hw: 2.6, hd: 7, dy: 0.1, kind: 'gravel' },
  { at: [36.84399, 138.95225], az: 317, off: 5, hw: 2.4, hd: 6, dy: -0.15, kind: 'gravel' },
  { at: [36.84676, 138.94891], az: 253, off: 5, hw: 2.4, hd: 6, dy: -0.15, kind: 'gravel' },
  // マチガ沢の手前の広場 約 45×12 m
  { at: [36.84122, 138.95335], az: 228, off: 7.8, hw: 5, hd: 21, dy: -0.25, kind: 'gravel' },
  // 一ノ倉沢出合：左に、避難小屋を囲む舗装の広場（約 46×24 m）、右に草地
  { at: [36.84719, 138.94317], az: 262, off: -14.6, hw: 11.4, hd: 18, dy: -0.9, g: 0.12, kind: 'asphalt' },
  { at: [36.84719, 138.94317], az: 262, off: 7.4, hw: 4.4, hd: 16, dy: -1.2, g: 0.13, kind: 'grass' },
];

/** 広場のまん中（緯度・経度） */
export const yardLL = (q: (typeof ICHINOKURA_YARDS)[number]): [number, number] => { const a = (q.az * Math.PI) / 180; return [q.at[0] - (Math.sin(a) * q.off) / 110950, q.at[1] + (Math.cos(a) * q.off) / 89120]; };
