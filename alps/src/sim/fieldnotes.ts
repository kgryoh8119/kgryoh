// 確認モードの「ここが実物と違う」メモ（指示書 10-3）：場所・カメラの向き・ひとことを残し、書き出して直す人に渡す
export const NOTE_KINDS = ['形が違う', '場所や向きが違う', '本物にはない', '本物にはあるのに、ない', '色や質感が違う', 'そのほか'] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];
export interface FieldNote {
  id: number;
  region: string; regionName: string;
  /** 選んでいた見どころと、いちばん近い地名（m） */
  spot: string; near: string; nearM: number;
  lat: number; lon: number; alt: number;
  /** カメラ：見る点の高さ（標高）・向き・見下ろす角度・距離（北を 0、東を 90 とした度も書き出す） */
  focus: { x: number; y: number; z: number }; yaw: number; pitch: number; dist: number;
  season: string;
  /** 選んだ日付（なければ季節の日付） */
  on?: { month: number; day: number }; hour: number;
  kind: NoteKind; text: string; at: string;
}
const KEY = 'alps-field-notes', MAX = 200;
type Store = Pick<Storage, 'getItem' | 'setItem'>;
const store = (): Store | null => { try { return localStorage; } catch { return null; } };

export function loadNotes(st: Store | null = store()): FieldNote[] {
  try {
    const a = JSON.parse(st?.getItem(KEY) ?? '[]');
    return Array.isArray(a) ? a.filter((n) => n && typeof n.text === 'string' && Number.isFinite(n.lat) && Number.isFinite(n.lon) && n.focus) : [];
  } catch { return []; }
}
/** 保存できたか */
export function saveNotes(a: FieldNote[], st: Store | null = store()): boolean {
  try { if (!st) return false; st.setItem(KEY, JSON.stringify(a.slice(-MAX))); return true; } catch { return false; }
}
/** カメラの向き（yaw）を、北を 0・東を 90 とした度に。x は東、z は南 */
export const bearing = (yaw: number) => Math.round(((Math.atan2(Math.sin(yaw), -Math.cos(yaw)) * 180) / Math.PI + 360) % 360) % 360;
const DIR = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
export const dirName = (deg: number) => DIR[Math.round(deg / 45) % 8];

/** 書き出し：人が読める形と、地図のリンク、同じ見え方に戻すための値 */
export function exportNotes(a: FieldNote[]): string {
  const out = [`# 「ここが実物と違う」メモ（${a.length} 件）`, ''];
  a.forEach((n, i) => {
    const b = bearing(n.yaw);
    out.push(
      `## ${i + 1}. ${n.kind}：${n.near}${n.nearM >= 15 ? `から約 ${n.nearM} m` : ''}（${n.regionName}）`,
      n.text || '（ひとことなし）',
      `- 場所：北緯 ${n.lat.toFixed(6)}・東経 ${n.lon.toFixed(6)}・標高 約 ${Math.round(n.alt)} m`,
      `- 地図：https://maps.gsi.go.jp/#18/${n.lat.toFixed(6)}/${n.lon.toFixed(6)}/`,
      `- 見ていた向き：${dirName(b)}（${b}°）・見下ろす角度 ${Math.round((n.pitch * 180) / Math.PI)}°・${Math.round(n.dist)} m 離れて`,
      `- 見どころ：${n.spot}・${n.season}・${Math.floor(n.hour)} 時ごろ　書いた日：${n.at}`,
      `- 確かさ：要確認`,
      `- カメラ：${JSON.stringify({ region: n.region, focus: [n.focus.x, n.focus.y, n.focus.z].map((v) => +v.toFixed(1)), yaw: +n.yaw.toFixed(3), pitch: +n.pitch.toFixed(3), dist: +n.dist.toFixed(1), season: n.season, hour: n.hour })}`,
      '',
    );
  });
  return out.join('\n');
}
