// 写真（JPEG）の中の、撮った時刻と場所だけを読む
export interface Exif { t: number | null; lat: number | null; lon: number | null }

export function readExif(buf: ArrayBuffer): Exif {
  const none: Exif = { t: null, lat: null, lon: null };
  try {
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xffd8) return none;
    let p = 2;
    while (p + 4 < v.byteLength) {
      const mark = v.getUint16(p), len = v.getUint16(p + 2);
      if ((mark & 0xff00) !== 0xff00 || mark === 0xffda) return none;
      if (mark === 0xffe1 && v.getUint32(p + 4) === 0x45786966) return tiff(new DataView(buf, p + 10, Math.min(len - 8, v.byteLength - p - 10)));
      p += 2 + len;
    }
  } catch { /* こわれた写真 */ }
  return none;
}

function tiff(v: DataView): Exif {
  const le = v.getUint16(0) === 0x4949, u16 = (o: number) => v.getUint16(o, le), u32 = (o: number) => v.getUint32(o, le);
  const dir = (at: number) => {
    const m = new Map<number, number>();
    for (let i = 0, n = Math.min(u16(at), 200); i < n; i++) m.set(u16(at + 2 + i * 12), at + 2 + i * 12);
    return m;
  };
  const text = (e: number | undefined) => {
    if (e === undefined) return '';
    const n = u32(e + 4), o = n > 4 ? u32(e + 8) : e + 8;
    let s = '';
    for (let i = 0; i < Math.min(n, 40); i++) { const c = v.getUint8(o + i); if (c) s += String.fromCharCode(c); }
    return s;
  };
  const dms = (e: number | undefined, ref: string, neg: string) => {
    if (e === undefined) return null;
    const o = u32(e + 8), q = (k: number) => u32(o + k * 8) / (u32(o + k * 8 + 4) || 1), d = q(0) + q(1) / 60 + q(2) / 3600;
    return Number.isFinite(d) ? (ref.startsWith(neg) ? -d : d) : null;
  };
  const top = dir(u32(4)), ex = top.get(0x8769), gp = top.get(0x8825);
  const out: Exif = { t: null, lat: null, lon: null };
  if (ex !== undefined) {
    const E = dir(u32(ex + 8)), m = text(E.get(0x9003)).match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/), z = text(E.get(0x9011));
    // 時差が書かれていなければ、日本の時刻とみなす
    if (m) { const t = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${/^[+-]\d\d:\d\d$/.test(z) ? z : '+09:00'}`); out.t = Number.isFinite(t) ? t : null; }
  }
  if (gp !== undefined) {
    const G = dir(u32(gp + 8)), la = dms(G.get(2), text(G.get(1)), 'S'), lo = dms(G.get(4), text(G.get(3)), 'W');
    if (la !== null && lo !== null && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && (la || lo)) { out.lat = la; out.lon = lo; }
  }
  return out;
}
