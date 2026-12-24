// カメラの視点（うしろから・近く低く）の設定
import { describe, expect, it } from 'vitest';
import { CAM_HOME, CAM_LABEL, comfort } from '../src/ui/comfort.ts';
import { HINTS } from '../src/ui/hints.ts';
import type { GameState } from '../src/sim/state.ts';

describe('カメラの視点', () => {
  it('はじめは、いままでと同じ「うしろから」（9 m・0.3 rad）', () => {
    expect(comfort.cam).toBe('back');
    expect(CAM_HOME.back).toEqual({ dist: 9, pitch: 0.3 });
  });
  it('「近く・低く」は、うしろからより近くて低い。ピンチで寄れる下限（2.5 m）より遠い', () => {
    const h = ({ dist, pitch }: { dist: number; pitch: number }) => dist * Math.sin(pitch);
    expect(CAM_HOME.near.dist).toBeLessThan(CAM_HOME.back.dist);
    expect(h(CAM_HOME.near)).toBeLessThan(h(CAM_HOME.back));
    expect(CAM_HOME.near.dist).toBeGreaterThan(2.5);
    expect(CAM_LABEL.map(([k]) => k).sort()).toEqual(Object.keys(CAM_HOME).sort());
  });
  it('歩き始めの案内：歩いてから出し、「近く・低く」の人には出さない。できごとのあいだは待つ', () => {
    const h = HINTS.find((q) => q.id === 'cam')!, s = {} as GameState;
    expect(h.at).toBe('aCam');
    expect(h.quiet).toBe(true);
    expect(h.when!(s, 60, 0)).toBe(false);
    expect(h.when!(s, 10, 4)).toBe(true);
    comfort.cam = 'near';
    try { expect(h.when!(s, 10, 4)).toBe(false); } finally { comfort.cam = 'back'; }
  });
});
