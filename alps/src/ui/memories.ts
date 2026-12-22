// 思い出の山行（指示書 9 章）：昔登った日付・コース・泊まった小屋・天気を残しておき、同じ条件で歩き直す。
// 端末の中（localStorage）だけに置き、どこへも送らない
import type { Plan } from './plan.ts';

/** 計画のうち、思い出として残す物（持ち物や天気の種は、そのつど決める） */
const KEEP = ['region', 'season', 'fall', 'dayPick', 'course', 'from', 'via', 'to', 'party', 'stay', 'nights', 'startHour', 'weather', 'huts', 'track', 'real', 'day'] as const;
type Kept = Pick<Plan, typeof KEEP[number]>;
export interface Memory { id: string; title: string; /** 歩いた日 YYYY-MM-DD */ day: string; note: string; plan: Kept }

const KEY = 'alps-memories', MAX = 30;
export const isDay = (d: unknown): d is string => typeof d === 'string' && /^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

export function loadMemories(): Memory[] {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Memory[];
    return Array.isArray(a) ? a.filter((m) => m && typeof m.id === 'string' && typeof m.title === 'string' && isDay(m.day) && !!m.plan && typeof m.plan.course === 'string') : [];
  } catch { return []; }
}
function store(a: Memory[]): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(a)); return true; } catch { return false; }
}
/** 残す。同じ id があれば書き直す。端末に残せたら true */
export function saveMemory(p: Plan, day: string, title: string, note: string, id = `m${Date.now()}`): boolean {
  const plan = Object.fromEntries(KEEP.filter((k) => p[k] !== undefined).map((k) => [k, p[k]])) as unknown as Kept;
  const m: Memory = { id, title: title.trim().slice(0, 40), day, note: note.trim().slice(0, 200), plan: JSON.parse(JSON.stringify(plan)) as Kept };
  return store([m, ...loadMemories().filter((q) => q.id !== id)].slice(0, MAX));
}
export const memoryOf = (day: string): Memory | null => loadMemories().find((m) => m.day === day) ?? null;
export const removeMemory = (id: string) => store(loadMemories().filter((q) => q.id !== id));

/** 思い出の条件を、今の計画に写す（残していない項目は消す。持ち物・遊び方・ハプニングの多さは今のまま） */
export function recall(p: Plan, m: Memory) {
  for (const k of KEEP) delete (p as Partial<Plan>)[k];
  Object.assign(p, JSON.parse(JSON.stringify(m.plan)), { wx: undefined, turn: undefined });
}
