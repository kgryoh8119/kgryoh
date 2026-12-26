// 部品にない形だけの、その山の専用のコード：items の place.code の名前 → 置き方
import type { Extra } from '../src/sim/kit/place.ts';
import * as KISOKOMA from './kisokoma/extra.ts';
import * as AKADAKE from './akadake/extra.ts';

export const EXTRA: Record<string, Extra | undefined> = { ...KISOKOMA, ...AKADAKE };
