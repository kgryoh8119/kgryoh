// 練習の山の建物：地理院の地図（ベクトルタイル）の建物の外形から、登山口の町・駅・茶屋・山小屋を本当の位置・大きさ・向きで置く。
// 外形は scripts/build-data.mjs が長方形にして core.json の blds に入れる。高さの資料はないので、階数は床の広さからの推定
import { TONO_AT, practiceOf } from './practice.ts';
import { openAt, outAt } from './hutopen.ts';
import { FUJI_BLDS } from './fujihuts.ts';
import { TAKAO_BLDS, TAKAO_GONE } from './takaohuts.ts';
import { TANIGAWA_BLDS } from './ichinokura.ts';
import { kitSites } from './kit/index.ts';
import { ROUTE_BLDS, ROUTE_DROP, ROUTE_HUTS, bldXZ } from './routehuts.ts';
import { heightBase, insideHut, setHutFloor, trailDistAt, type HutBox, type Place, type Terrain } from './terrain.ts';

const B = 64;
const key = (x: number, z: number) => Math.floor(x / B) + Math.floor(z / B) * 8192;

/** 建物の使い方（形と色を変える。render/landmarks.ts） */
export type BldKind = 'house' | 'big' | 'shed' | 'open' | 'lodge' | 'station' | 'temple' | 'gate' | 'statue' | 'rest' | 'alpine' | 'guide' | 'wc';

/** 階数の分かっている小屋（花立山荘は OpenStreetMap、ほかは台帳の推定） */
const TWO = new Set(['花立山荘', '尊仏山荘']);

/** 四隅の地面から、いちばん低い所・高い所を決める */
export function seat(t: Terrain, hb: HutBox) {
  const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot);
  hb.y = Infinity; hb.yTop = -Infinity;
  for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) {
    const y = heightBase(t, hb.x + a * hb.hw * cs + b * hb.hd * sn, hb.z - a * hb.hw * sn + b * hb.hd * cs);
    hb.y = Math.min(hb.y, y); hb.yTop = Math.max(hb.yTop, y);
  }
  hb.floor = hb.yTop + 0.2;
  return hb;
}

/** 専用の形で描く建物：地図の外形のうち近いものを、この位置・大きさ・向き（長い辺の方位、度）にする。open は壁のない屋根 */
export interface OwnBld { own: string; x: number; z: number; L: number; W: number; az: number; h: number; open?: boolean; /** 床の標高（なければ地面に合わせる） */ floor?: number; /** 置きかえる外形のまん中（位置が離れているとき） */ from?: [number, number] }
export function ownBuildings(t: Terrain, list: readonly OwnBld[]) {
  for (const q of list) {
    let hb: HutBox | null = null, bd = 6;
    const [fx, fz] = q.from ?? [q.x, q.z];
    for (const o of bldsNear(t, fx, fz, 6)) { const d = Math.hypot(o.x - fx, o.z - fz); if (d < bd && !o.own) { bd = d; hb = o; } }
    if (!hb) t.blds.push((hb = { placeId: '', name: '', x: 0, z: 0, y: 0, yTop: 0, floor: 0, hw: 0, hd: 0, height: 0, rot: 0, roof: 0, annex: 2 }));
    Object.assign(hb, { x: q.x, z: q.z, hw: q.W / 2, hd: q.L / 2, rot: ((180 - q.az) * Math.PI) / 180, height: q.h, own: q.own, label: q.open ? 'open' : 'alpine', tone: undefined });
    seat(t, hb);
    if (q.floor !== undefined) hb.floor = q.floor;
  }
  index(t);
}

/** 2 つのルートの、専用の形で描く建物（routehuts.ts） */
export function routeBuildings(t: Terrain) {
  for (const q of ROUTE_DROP) if (q.region === t.region.id) { const hb = bldsNear(t, q.x, q.z, 3).find((o) => Math.hypot(o.x - q.x, o.z - q.z) < 3); if (hb) t.blds.splice(t.blds.indexOf(hb), 1); }
  ownBuildings(t, ROUTE_BLDS.filter((b) => b.region === t.region.id).map((b) => ({ ...b, ...bldXZ(b, t.meta) })));
}

/** 地図には箱があるが、空中写真（2026 年 12 月に確かめた）では建物が写っていない所：なくなった小屋や室の跡、土留めの壁など */
const FUJI_GONE: [number, number][] = [
  [3233, 4392], [3661, 4629], [3680, 4622], [3620, 4696], [3524, 5052], [3749, 7243], [3696, 7173], [4134, 6331], [5579, 3579], [5248, 5396], [5370, 5482], [5451, 5429], [5232, 5733], [5977, 6191], [6817, 6538], [7308, 3823],
  [8335, 3757], [8058, 4120], [8978, 7187], [5381, 865], [5275, 1030], [5289, 1093], [5162, 1388], [5215, 1255], [5100, 1621], [5107, 1724], [4998, 1835], [5092, 1596], [2890, 421],
];
/** 富士山と高尾の、泊まれない建物（fujihuts.ts の FUJI_BLDS、takaohuts.ts の TAKAO_BLDS）。近くにある地図の外形と入れかえる */
export function fujiBuildings(t: Terrain) {
  const takao = t.region.id !== 'fuji';
  for (const own of Object.keys({ tanigawa: TANIGAWA_BLDS, takao: TAKAO_BLDS, fuji: FUJI_BLDS }[t.region.id as string] ?? kitSites(t.region.id).blds)) for (const b of t.sites?.boxes.get(own) ?? []) {
    for (const o of bldsNear(t, b.x, b.z, 12)) if (!o.own && Math.hypot(o.x - b.x, o.z - b.z) < (takao ? 4 : Math.max(13, Math.min(b.hd, 20)))) t.blds.splice(t.blds.indexOf(o), 1);
    const { def } = b.info, hb = seat(t, { placeId: '', name: '', x: b.x, z: b.z, y: 0, yTop: 0, floor: 0, hw: b.hw, hd: b.hd, height: (def.fj?.eave ?? 2.4) + 0.5, rot: b.rot, roof: 0, annex: 2, own, label: def.fj?.thru ? (def.fj.form === 'gate' ? 'gate' : 'open') : 'alpine', block: b.info });
    hb.floor = b.floor;
    t.blds.push(hb);
    index(t);
  }
}

export function addBuildings(t: Terrain, blds: number[]) {
  const town = t.region.townY ?? 0;
  for (let i = 0; i + 4 < blds.length; i += 5) {
    const x = blds[i] / 10, z = blds[i + 1] / 10, L = blds[i + 2] / 10, W = blds[i + 3] / 10, open = blds[i + 4] >= 180;
    const area = L * W, y = heightBase(t, x, z);
    const kind: BldKind = open ? 'open' : t.region.alpine ? (area < 28 ? 'shed' : 'alpine') : t.region.id === 'fuji' && y > 2420 && area >= 30 ? 'lodge' : y > town && area < 400 ? (area < 30 ? 'shed' : 'lodge') : area > 260 ? 'big' : area < 28 ? 'shed' : 'house';
    // 高さ（推定）：物置・あずまや 1 階、家と山の小さな建物 1〜2 階、大きい建物 3 階
    // 上高地：板張りと急な屋根。2 階建てまで（ホテルなどは landmarks.ts の表で足す）
    const height = kind === 'open' || kind === 'shed' ? 2.7 : kind === 'alpine' ? (area > 110 ? 5.8 : 3) : kind === 'lodge' ? 3.2 : kind === 'house' ? 5.8 : Math.min(11, 6 + area / 250);
    t.blds.push(seat(t, { placeId: '', name: '', x, z, y: 0, yTop: 0, floor: 0, hw: W / 2, hd: L / 2, height, rot: ((blds[i + 4] % 180) * Math.PI) / 180, roof: (Math.round(x * 3) ^ Math.round(z * 5)) & 7, annex: 2, label: kind }));
  }
  index(t);
}

function index(t: Terrain) {
  t.bldIndex.clear();
  for (const hb of t.blds) {
    const r = Math.hypot(hb.hw, hb.hd), seen = new Set<number>();
    for (let x = hb.x - r; x <= hb.x + r + B; x += B) for (let z = hb.z - r; z <= hb.z + r + B; z += B) {
      const k = key(Math.min(x, hb.x + r), Math.min(z, hb.z + r));
      if (seen.has(k)) continue;
      seen.add(k);
      const l = t.bldIndex.get(k);
      if (l) l.push(hb); else t.bldIndex.set(k, [hb]);
    }
  }
}

/** (x, z) から r m にかかる建物 */
export function bldsNear(t: Terrain, x: number, z: number, r: number): HutBox[] {
  const out: HutBox[] = [];
  for (let bz = Math.floor((z - r) / B); bz <= Math.floor((z + r) / B); bz++) for (let bx = Math.floor((x - r) / B); bx <= Math.floor((x + r) / B); bx++) {
    for (const hb of t.bldIndex.get(bx + bz * 8192) ?? []) if (!out.includes(hb) && !(hb.summer && t.season.id === 'winter') && !(hb.out && !(hb.out.snow ? openAt : outAt)(t, hb.out.hut)) && Math.hypot(hb.x - x, hb.z - z) < r + hb.hw + hb.hd) out.push(hb);
  }
  return out;
}

/** 床の中で、登山道にいちばん近い所の距離 */
function trailGap(t: Terrain, hb: HutBox) {
  const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot);
  const nu = Math.ceil(hb.hw), nv = Math.ceil(hb.hd);
  let d = Infinity;
  for (let a = -nu; a <= nu; a++) for (let b = -nv; b <= nv; b++) {
    const u = (a / nu) * hb.hw, v = (b / nv) * hb.hd;
    d = Math.min(d, trailDistAt(t, hb.x + u * cs + v * sn, hb.z - u * sn + v * cs));
  }
  return d;
}

/** 小屋・茶屋を、地図の建物の外形で建てる。12 m 以内に外形がなければ null（道の脇に建てる、ほかの決め方にまかせる） */
export function realHut(t: Terrain, p: Place): HutBox | null {
  const q = practiceOf(t.region.id)?.huts.find((h) => h.name === p.name);
  if (!q) return null;
  const x = (q.lon - t.meta.lonW) * t.meta.mLon, z = (t.meta.latN - q.lat) * t.meta.mLat;
  let best: HutBox | null = null, bd = 12;
  for (const hb of bldsNear(t, x, z, 12)) {
    const d = insideHut(hb, x, z) ? 0 : Math.hypot(hb.x - x, hb.z - z);
    if (d < bd && hb.hw * hb.hd * 4 > 15) { bd = d; best = hb; }
  }
  if (!best) return null;
  const hb: HutBox = { ...best, placeId: p.id, name: p.name, height: TWO.has(p.name) ? 7 : 5, annex: undefined, label: undefined, roof: (p.name.charCodeAt(0) * 7) % 4 };
  if (q.box) {
    const o = q.box;
    const at = o.at ?? TONO_AT;
    hb.x = (at[1] - t.meta.lonW) * t.meta.mLon + o.dx; hb.z = (t.meta.latN - at[0]) * t.meta.mLat + o.dz;
    hb.hw = o.W / 2; hb.hd = o.L / 2; hb.rot = ((180 - o.az) * Math.PI) / 180;
  }
  // 地図の道が建物にかかる所（山頂の広場など）は、道から離れる向きへ少しずらす。場所を測って決めた小屋（routehuts.ts）は、道が壁に触れないかぎり動かさない
  const at = { x: hb.x, z: hb.z }, own = ROUTE_HUTS[p.name], room = own ? 0.7 : 1.6;
  for (let r = 0; r <= 8 && trailGap(t, hb) < room; r += 1) {
    let g = -1, bx = at.x, bz = at.z;
    for (let k = 0; k < 16; k++) {
      hb.x = at.x + Math.sin((k * Math.PI) / 8) * (r + 1); hb.z = at.z + Math.cos((k * Math.PI) / 8) * (r + 1);
      const d = trailGap(t, hb);
      if (d > g) { g = d; bx = hb.x; bz = hb.z; }
    }
    hb.x = bx; hb.z = bz;
  }
  t.blds.splice(t.blds.indexOf(best), 1);
  seat(t, hb);
  setHutFloor(t, hb, hb.yTop - hb.y > 2);
  // 形を調べて作った小屋：床の高さと階数は表から
  if (own) { hb.floor = own.floor; hb.height = own.fl > 1 ? 7 : 5; }
  return hb;
}

/** 登山道・車道の上にかかる建物（道のまん中が中を通る）と、小屋に重なる建物を除く */
export function pruneBuildings(t: Terrain) {
  t.blds = t.blds.filter((hb) => {
    if (t.huts.some((o) => Math.hypot(o.x - hb.x, o.z - hb.z) < Math.min(o.hw, o.hd) + Math.min(hb.hw, hb.hd))) return false;
    // 富士山：測った棟の表がある小屋のそばの、地図の外形（同じ小屋を 5〜10 m ずれて写したもの）は使わない
    // 地図の建物のうち、空中写真では草木だけの所と、木曽駒ヶ岳の山頂の神社の囲いを大きな建物として写した所
    if (t.region.id === 'kisokoma' && !hb.own && [[2979, 3821], [2206.5, 2465.2]].some(([x, z]) => Math.hypot(x - hb.x, z - hb.z) < 4)) return false;
    if (t.region.id === 'fuji' && !hb.own && FUJI_GONE.some(([x, z]) => Math.hypot(x - hb.x, z - hb.z) < 4)) return false;
    if (t.region.id === 'fuji' && hb.label === 'lodge' && t.huts.some((o) => o.block && Math.hypot(o.x - hb.x, o.z - hb.z) < 17)) return false;
    if (hb.own?.startsWith('fj:') || hb.own?.startsWith('tk:') || hb.own?.startsWith('tz:') || hb.own?.startsWith('tn:') || hb.own?.startsWith('km:')) return true;
    if (t.region.id === 'takao' && (TAKAO_GONE.some(([x, z]) => Math.hypot(x - hb.x, z - hb.z) < 3) || t.blds.some((o) => o.own?.startsWith('tk:') && Math.hypot(o.x - hb.x, o.z - hb.z) < Math.min(o.hw, o.hd) + Math.min(hb.hw, hb.hd)))) return false;
    // 壁のない屋根（あずまや・ホーム）と山門は、くぐれるので道の上でもよい
    return hb.label === 'open' || hb.label === 'gate' || trailGap(t, hb) > 0.9;
  });
  index(t);
}

/** 大倉の集落（丹沢）のまん中と広さ：この中の 260〜420 m² の建物は、平らな屋根のビルではなく農家か納屋（国土地理院の空中写真で、どれも傾いた屋根） */
export const OKURA: [number, number, number] = [35.4048, 139.1650, 560];
/** ふもとの家：母屋・平屋・総 2 階・納屋の形で描く（render/houses.ts）。山小屋と上高地は別 */
export function isTownHouse(t: Terrain, hb: HutBox): boolean {
  if (hb.own || t.region.alpine) return false;
  if (hb.label === 'house') return true;
  if (hb.label === 'shed') return hb.y < (t.region.townY ?? 0);
  if (hb.label !== 'big' || t.region.id !== 'tanzawa' || hb.hw * hb.hd * 4 > 420) return false;
  const x = (OKURA[1] - t.meta.lonW) * t.meta.mLon, z = (t.meta.latN - OKURA[0]) * t.meta.mLat;
  return Math.hypot(hb.x - x, hb.z - z) < OKURA[2];
}
