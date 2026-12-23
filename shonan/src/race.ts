// 湘南国際マラソン 2025 の再現：レースのモデル（描画に依存しない純粋な計算）。
//
// 公式記録から分かること：完走者 16,142 人のネットタイム・性別・年代、ゼッケン（＝申告タイム順のスタート位置）から
// 推定した seed、出走数（17,343）、関門の距離と閉鎖時刻、号砲 9:00、制限 6 時間 30 分（15:30）、号砲 30 分後でスタート閉鎖。
// 分からないこと（モデルで補う）：各ランナーのスタートラインを越えた時刻（グロスとネットの差）、
// 途中の通過タイム（10km ごとの計測はあるが一覧は公開されていない）、途中棄権した 1,201 人のタイムと場所、10km の各人のタイム。

import EVENT from '@event';

export const FULL = 42195;
// 大会ごとの値は shonan/events/<id>/event.ts（ビルドのときに EVENT=<id> で選ぶ。ふだんは shonan2025）
export const GUN = EVENT.gun; // 号砲（時刻は 0:00 からの秒）
export const LIMIT = EVENT.limit;
export const START_CLOSE = EVENT.startClose;

export interface Results {
  sex: string; age: string; net: number[]; seed: number[];
  starters: { M: number; F: number }; finishers: { M: number; F: number };
  gates: { name: string; km: number; close: string }[];
  fun10k: { start: string; limitMin: number; starters: number; finishers: number; best: { M: number; F: number }; dist?: number; median?: number; sigma?: number; from?: string;
    /** 号砲からスタートラインを越え始めるまで（秒）と、最後尾までの時間（秒）。既定は 5 と 360 */
    delay?: number; spread?: number };
}

export interface Gate { name: string; d: number; close: number }

/** 予定の種類 */
export const enum Kind { None = 0, Water = 1, Food = 2, Toilet = 3, Walk = 4 }
export const WATER_KM = EVENT.waterKm;
export const FOOD = EVENT.food;
export const MEDIC = EVENT.medic;
export const TOILET_KM = EVENT.toiletKm;

/** 種目（0 フル・1 10km） */
export const enum Ev { Full = 0, Ten = 1 }

export interface Runner {
  ev: Ev;
  sex: 0 | 1; // 0 男子 1 女子
  age: number; // 年代（10 の位）
  net: number; // ネット（秒）。途中棄権は「走れたなら」の想定タイム
  cross: number; // スタートラインを越えた時刻（秒）
  prof: number; // ペース配分の型（PROFILES の番号）
  stopD: number; // 途中棄権する距離（m）。完走は Infinity
  stopT: number; // 途中棄権した時刻（関門で止められた時刻）
  lane: number; // 道の横の位置（-1〜1）
  dnfAt: string; // 途中棄権の理由（関門名・収容・体調）
  planDnf: boolean; // 途中棄権した 1,201 人（記録に無い人）
  // 途中の予定（距離の順）：給水・給食・トイレ・歩き。止まったり歩いたりした分、走る所を少し速くしてネットタイムを保つ
  evD: number[]; evDur: number[]; evRate: number[]; evKind: number[];
  evE: Float32Array; evR: Float32Array; // 予定の始まりの「走った時間」と実際の経過時間（finalize で計算）
  netRun: number; // 予定を除いた走る時間（τ の基準）
  // 予定で失う時間の累積キャッシュ（pre[i] = 先頭 i 件分）。evD/evDur/evRate の参照が変わったら作り直すので、
  // 予定を変えるときは中身を直接書き換えず配列ごと差し替えること（planEvents・関門救済の絞り込みはそうしている）
  evLost?: { d: number[]; dur: number[]; rate: number[]; pre: Float64Array } | null;
  hue: number; // 服の色
  seedRank: number; // スタート位置の順（0 が先頭）
}

export function hms(s: string): number { const [h, m] = s.split(':').map(Number); return h * 3600 + m * 60; }

/** 決まった種の乱数（xorshift）。同じデータからはいつも同じ再現になる */
export function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

// ---- ペース配分 --------------------------------------------------------------
// 速さ v(x) = v0 × f(x)。f は
//   ・スタート直後の渋滞：後ろのブロックほど最初の 2km が遅い（最大 18%）
//   ・折り返しで 8 秒ほど減速
//   ・30km 前後からの失速：速い人ほど小さく（2:25 で終盤 4%、6 時間で 30%）
// τ(x) = ∫0..x dx/f ÷ ∫0..L dx/f（0〜1）を表にしておき、ランナーの経過時間 e から τ = e/net → 距離 x を引く。
export interface Profile { inv: Float32Array; tau: Float32Array } // inv[k] = τ が k/N のときの距離 / tau[j] = 距離 j×STEP の τ
export const NT = 2000;
export const STEP = 50;
export const FADE_LV = 14, JAM_LV = 6;

export function fadeOf(net: number, L: number): number {
  const k = Math.min(1, Math.max(0, (net * (FULL / L) - 8700) / (21600 - 8700)));
  return 0.04 + 0.26 * Math.pow(k, 1.15);
}

export function buildProfiles(L: number, turns: number[]): Profile[] {
  const out: Profile[] = [];
  const n = Math.ceil(L / STEP);
  for (let a = 0; a < FADE_LV; a++) {
    const fade = 0.04 + (0.30 - 0.04) * a / (FADE_LV - 1);
    for (let c = 0; c < JAM_LV; c++) {
      const jam = 0.18 * c / (JAM_LV - 1);
      const tau = new Float32Array(n + 1);
      let acc = 0;
      for (let j = 1; j <= n; j++) {
        const x = Math.min(L, (j - 0.5) * STEP);
        let f = 1;
        const x1 = L * 0.55; // 失速の始まり（フルで約 23km）
        if (x > x1) f -= fade * Math.pow((x - x1) / (L - x1), 1.6);
        if (x < 2000) f -= jam * (1 - x / 2000);
        for (const t of turns) { const dd = Math.abs(x - t); if (dd < 40) f *= 0.55 + 0.45 * dd / 40; }
        const dx = Math.min(STEP, L - (j - 1) * STEP);
        acc += dx / Math.max(0.3, f);
        tau[j] = acc;
      }
      for (let j = 0; j <= n; j++) tau[j] /= acc;
      const inv = new Float32Array(NT + 1);
      let j = 0;
      for (let k = 0; k <= NT; k++) {
        const t = k / NT;
        while (j < n && tau[j + 1] < t) j++;
        const t0 = tau[j], t1 = tau[Math.min(n, j + 1)];
        const u = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
        inv[k] = Math.min(L, (j + Math.min(1, Math.max(0, u))) * STEP);
      }
      out.push({ inv, tau });
    }
  }
  return out;
}

export function profIndex(fade: number, jam: number): number {
  const a = Math.round((fade - 0.04) / (0.30 - 0.04) * (FADE_LV - 1));
  const c = Math.round(jam / 0.18 * (JAM_LV - 1));
  return Math.min(FADE_LV - 1, Math.max(0, a)) * JAM_LV + Math.min(JAM_LV - 1, Math.max(0, c));
}

/** 距離 x に着く経過時間の割合 τ */
export function tauAt(p: Profile, x: number): number {
  const f = x / STEP, j = Math.floor(f);
  if (j >= p.tau.length - 1) return 1;
  return p.tau[j] + (p.tau[j + 1] - p.tau[j]) * (f - j);
}
export function distAtTau(p: Profile, t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return p.inv[NT];
  const f = t * NT, k = Math.floor(f);
  return p.inv[k] + (p.inv[k + 1] - p.inv[k]) * (f - k);
}

// ---- 大会全体 ----------------------------------------------------------------
export interface Race {
  runners: Runner[];
  profiles: Profile[]; // フル用
  profiles10: Profile[]; // 10km 用
  gates: Gate[];
  L: number; L10: number;
  start10: number;
  /** 短い種目（ファンラン）の公式の距離（m） */
  ten: { dist: number };
  sweep: { d: number; t: number }[]; // 収容バスの時刻表（距離→時刻）
  stats: { full: number; finish: number; dnf: number; ten: number; dnfByGate: Record<string, number>; rescued: number };
}

/** 収容バスが距離 d を通る時刻：関門の閉鎖時刻をつなぐ（スタート閉鎖 9:30 に 0m、15:30 にゴール） */
export function sweepTimeAt(sweep: { d: number; t: number }[], d: number): number {
  for (let i = 1; i < sweep.length; i++) {
    if (d <= sweep[i].d) {
      const a = sweep[i - 1], b = sweep[i];
      return a.t + (b.t - a.t) * (d - a.d) / (b.d - a.d);
    }
  }
  return sweep[sweep.length - 1].t;
}
export function sweepDistAt(sweep: { d: number; t: number }[], t: number): number {
  if (t <= sweep[0].t) return 0;
  for (let i = 1; i < sweep.length; i++) {
    if (t <= sweep[i].t) {
      const a = sweep[i - 1], b = sweep[i];
      return a.d + (b.d - a.d) * (t - a.t) / (b.t - a.t);
    }
  }
  return sweep[sweep.length - 1].d;
}

export interface CourseInfo { L: number; turns: number[]; L10: number; turns10: number[] }

export function buildRace(res: Results, course: CourseInfo): Race {
  const L = course.L;
  const scale = L / FULL; // 地図のコース長が 42.195km からずれるときの補正（ふつうは 1）
  const gates: Gate[] = res.gates.map((g) => ({ name: g.name, d: g.km * 1000 * scale, close: hms(g.close) }));
  const sweep = [{ d: 0, t: START_CLOSE }, ...gates.map((g) => ({ d: g.d, t: g.close })), { d: L, t: LIMIT }];
  const profiles = buildProfiles(L, course.turns);
  const profiles10 = buildProfiles(course.L10, course.turns10);
  const R = rng(20251207);
  const runners: Runner[] = [];

  // 完走者
  const nFin = res.net.length;
  for (let i = 0; i < nFin; i++) {
    runners.push({
      ev: Ev.Full, evD: [], evDur: [], evRate: [], evKind: [], evE: new Float32Array(0), evR: new Float32Array(0), netRun: 0, evLost: null, sex: res.sex[i] === 'F' ? 1 : 0, age: +res.age[i], net: res.net[i], // タイムは公式のまま（地図のコースが少し長い分は、速さのほうで合わせる）
      cross: 0, prof: 0, stopD: Infinity, stopT: Infinity, lane: R() * 2 - 1, dnfAt: '', planDnf: false, hue: R(), seedRank: res.seed[i] + (R() - 0.5) * 900,
    });
  }
  // 途中棄権（出走 − 完走：男子 907・女子 294）。タイムは分からないので、完走者の遅い側を伸ばした想定タイムを与える。
  const dnfM = res.starters.M - res.finishers.M, dnfF = res.starters.F - res.finishers.F;
  const slow = res.net.slice().sort((a, b) => a - b);
  const q = (p: number) => slow[Math.min(slow.length - 1, Math.floor(p * slow.length))];
  for (let k = 0; k < dnfM + dnfF; k++) {
    const u = R();
    // 7 割は関門に間に合わないペース（想定 6:10〜7:30）、3 割は完走できるペースで体調不良などで途中でやめる
    const capable = u < 0.3;
    const net = capable ? q(0.25 + 0.75 * R()) : 21900 + Math.pow(R(), 1.4) * 4200;
    runners.push({
      ev: Ev.Full, evD: [], evDur: [], evRate: [], evKind: [], evE: new Float32Array(0), evR: new Float32Array(0), netRun: 0, evLost: null, sex: k < dnfM ? 0 : 1, age: 3 + Math.floor(R() * 4), net, cross: 0, prof: 0,
      stopD: capable ? L * (0.08 + 0.85 * Math.pow(R(), 0.8)) : Infinity, stopT: Infinity,
      lane: R() * 2 - 1, dnfAt: capable ? '体調不良などでリタイア' : '', planDnf: true, hue: R(), seedRank: net * 0.8 + 4000 * R() + 2500,
    });
  }

  // スタート：申告順（seed）に並び、号砲と同時に先頭から飛び出す。最前列は 1 秒以内、
  // 前の方（列の前から数十 m）は前の人が空けた所へ走って詰めながら数十秒で、最後尾は約 20 分でラインを越える。
  const full = runners.slice();
  full.sort((a, b) => a.seedRank - b.seedRank);
  const N = full.length, T_ALL = 20 * 60;
  full.forEach((r, i) => {
    r.seedRank = i;
    // 走って詰める速さ（列の前から何 m か ÷ 3m/s）と、ラインを越えられる人数の上限の、遅い方
    const back = i / 36 * 0.55; // 列は横 36 人・前後 0.55m おき
    let delay = Math.max(0.3 + back / 3, T_ALL * Math.pow(i / N, 1.35));
    // ゴールの制限は時刻（15:30）。完走した人は必ず間に合っていたので、遅い人のスタートの遅れはそこまでに収める
    if (!r.planDnf) delay = Math.min(delay, LIMIT - GUN - r.net - 30);
    r.cross = GUN + Math.max(0, delay);
    const jam = 0.18 * Math.min(1, i / N * 1.1);
    r.prof = profIndex(r.planDnf && r.dnfAt === '' ? 0.30 : fadeOf(r.net, L), jam);
  });

  // 途中の予定（finalize は関門判定のあと最後に 1 回だけ：判定は evE/evR/netRun を使わない）
  const RE = rng(1207);
  for (const r of full) planEvents(r, L, scale, RE);

  // 関門と収容バス：その時刻にまだ着いていない人は止められる。完走者が引っかかるときは失速を弱めて救う（記録は事実）。
  const dnfByGate: Record<string, number> = {};
  let rescued = 0;
  // 関門判定の高速化：τ（プロファイル×関門）は全ランナー共通、失う時間（関門ごと）と走る時間は
  // プロファイルによらないので、どちらも先に表にしておく。式は clockAtD と同じ順序で計算する
  const gateTau = profiles.map((p) => {
    const a = new Float64Array(gates.length);
    for (let i = 0; i < gates.length; i++) a[i] = tauAt(p, gates[i].d);
    return a;
  });
  const profA = profiles.map((_, pi) => Math.floor(pi / JAM_LV)), profC = profiles.map((_, pi) => pi % JAM_LV);
  type GateInfo = { netRun: number; lost: Float64Array } | null;
  const gateInfoOf = (r: Runner): GateInfo => {
    const pre = lostPrefix(r);
    if (!pre) return null;
    const lost = new Float64Array(gates.length);
    for (let i = 0; i < gates.length; i++) lost[i] = pre[lostCount(r, gates[i].d)];
    return { netRun: r.net - pre[r.evD.length], lost };
  };
  const firstBad = (r: Runner, pi: number, info: GateInfo): Gate | null => {
    if (!info) { // 予定が距離順でないとき（通常は起きない）は元の計算のまま
      const p = profiles[pi];
      for (const g of gates) {
        if (g.d > r.stopD) break;
        if (clockAtD(r, p, g.d) > g.close) return g;
      }
      return null;
    }
    const taus = gateTau[pi];
    for (let i = 0; i < gates.length; i++) {
      const g = gates[i];
      if (g.d > r.stopD) break;
      if (r.cross + info.netRun * taus[i] + info.lost[i] > g.close) return g;
    }
    return null;
  };
  for (const r of full) {
    const isFinisher = !r.planDnf;
    let info = gateInfoOf(r);
    const bad = firstBad(r, r.prof, info);
    if (bad && isFinisher) {
      // 記録は事実なので、関門に間に合うペース配分のうち元の型にいちばん近いものを選ぶ
      const a0 = Math.floor(r.prof / JAM_LV), c0 = r.prof % JAM_LV;
      let best = -1, bestCost = Infinity;
      for (let pi = 0; pi < profiles.length; pi++) {
        const cost = Math.abs(profA[pi] - a0) + 2 * Math.abs(profC[pi] - c0);
        if (cost < bestCost && !firstBad(r, pi, info)) { best = pi; bestCost = cost; }
      }
      for (let k = 0; best < 0 && k < 200 && r.cross > GUN + 1; k++) { // それでも無理ならスタートを早める（グロスとの差は分からない）
        r.cross = Math.max(GUN + 1, r.cross - 15);
        for (let pi = 0; pi < profiles.length; pi++) {
          const cost = Math.abs(profA[pi] - a0) + 2 * Math.abs(profC[pi] - c0);
          if (cost < bestCost && !firstBad(r, pi, info)) { best = pi; bestCost = cost; }
        }
      }
      if (best < 0 && r.evD.length) { // それでも無理なら、歩き・トイレの予定をやめる
        const keep = r.evKind.map((k) => k === Kind.Water || k === Kind.Food);
        r.evD = r.evD.filter((_, i) => keep[i]); r.evDur = r.evDur.filter((_, i) => keep[i]);
        r.evRate = r.evRate.filter((_, i) => keep[i]); r.evKind = r.evKind.filter((_, i) => keep[i]);
        info = gateInfoOf(r);
        for (let pi = 0; pi < profiles.length; pi++) {
          const cost = Math.abs(profA[pi] - a0) + 2 * Math.abs(profC[pi] - c0);
          if (cost < bestCost && !firstBad(r, pi, info)) { best = pi; bestCost = cost; }
        }
      }
      if (best >= 0) { r.prof = best; rescued++; }
    } else if (bad) {
      r.stopD = bad.d; r.stopT = bad.close; r.dnfAt = bad.name;
    }
    if (!isFinisher) {
      if (r.stopD !== Infinity && r.stopT === Infinity) r.stopT = clockAtD(r, profiles[r.prof], r.stopD);
      if (r.stopD === Infinity) { // どの関門にもかからなかった遅い人はゴール前で収容
        r.stopD = L * 0.995; r.stopT = Math.min(LIMIT, clockAtD(r, profiles[r.prof], r.stopD)); r.dnfAt = '収容（制限時間）';
      }
      const key = r.dnfAt.replace(/ .*/, '');
      dnfByGate[key] = (dnfByGate[key] ?? 0) + 1;
    }
  }

  for (const r of full) finalize(r, profiles[r.prof]);

  // 並び順をスタートラインを越える順に合わせる。制限時間・関門に間に合わせるためにスタートを早めた人は、
  // そのままだと列の後ろから一気にラインへ飛ぶので、越える順の位置（前の方のブロック）に並んでいたことにする
  full.sort((a, b) => a.cross - b.cross || a.seedRank - b.seedRank);
  full.forEach((r, i) => { r.seedRank = i; });

  // 10km（記録の一覧は無い。完走 4,433 人・トップ 32:31／女子 37:06・制限 2 時間から対数正規で作った推定）
  const start10 = hms(res.fun10k.start);
  const F10 = res.fun10k, D10 = F10.dist ?? 10000; // 種目の距離（m）。記録の分布はこの距離での値
  const n10 = res.fun10k.finishers;
  const L10 = course.L10;
  const ten: Runner[] = [];
  for (let k = 0; k < n10; k++) {
    const p = (k + 0.5) / n10;
    const z = normInv(p);
    let net = Math.exp(Math.log(F10.median ?? 3720) + (F10.sigma ?? 0.24) * z); // 湘南：中央値 62 分（10km）
    net = Math.max(F10.best.M + k * 0.6, Math.min(res.fun10k.limitMin * 60 - 60, net));
    const sex: 0 | 1 = R() < 0.47 ? 1 : 0;
    if (sex === 1) net = Math.max(F10.best.F, net * 1.06);
    ten.push({ ev: Ev.Ten, evD: [], evDur: [], evRate: [], evKind: [], evE: new Float32Array(0), evR: new Float32Array(0), netRun: 0, evLost: null, sex, age: 2 + Math.floor(R() * 5), net: net * (L10 / D10), cross: 0, prof: 0, stopD: Infinity, stopT: Infinity, lane: R() * 2 - 1, dnfAt: '', planDnf: false, hue: R(), seedRank: net + R() * 600 });
  }
  ten.sort((a, b) => a.seedRank - b.seedRank);
  ten.forEach((r, i) => {
    r.seedRank = i;
    r.cross = start10 + (F10.delay ?? 5) + (F10.spread ?? 360) * Math.pow(i / ten.length, 1.05); // 既定：最後尾まで約 6 分（10 分で閉鎖）
    r.prof = profIndex(0.04 + 0.05 * Math.min(1, (r.net - 1900 * L10 / D10) / 5000), 0.16 * i / ten.length);
  });
  for (const r of ten) finalize(r, profiles10[r.prof]);
  runners.push(...ten);

  const nDnf = full.filter((r) => r.stopD !== Infinity).length;
  return {
    runners, profiles, profiles10, gates, L, L10, start10, sweep, ten: { dist: D10 },
    stats: { full: full.length, finish: full.length - nDnf, dnf: nDnf, ten: ten.length, dnfByGate, rescued },
  };
}

export interface RunnerState { d: number; state: 0 | 1 | 2 | 3; kind: number; prog: number; evIdx: number }
const ST: RunnerState = { d: 0, state: 0, kind: 0, prog: 0, evIdx: -1 };

/** 時刻 t のランナーの状態（同じ物を使い回すので、すぐ読むこと）。
 *  d 距離（m）、state 0 スタート待ち・1 走っている・2 完走・3 リタイア、kind 今している予定（Kind）、prog その予定の進み（0〜1） */
export function runnerAt(race: Race, r: Runner, t: number): RunnerState {
  const L = r.ev === Ev.Full ? race.L : race.L10;
  ST.kind = 0; ST.prog = 0; ST.evIdx = -1;
  if (t < r.cross) { ST.d = 0; ST.state = 0; return ST; }
  if (t >= r.stopT) { ST.d = r.stopD; ST.state = 3; return ST; }
  const e = t - r.cross;
  if (e >= r.net) { ST.d = L; ST.state = 2; return ST; }
  // 実際の経過時間 → 走った時間
  let eff = e, lost = 0;
  for (let i = 0; i < r.evR.length; i++) {
    const rs = r.evR[i];
    if (e < rs) break;
    const dur = r.evDur[i], rate = r.evRate[i];
    if (e < rs + dur) { eff = r.evE[i] + (e - rs) * rate; ST.kind = r.evKind[i]; ST.prog = (e - rs) / dur; ST.evIdx = i; lost = -1; break; }
    lost += dur * (1 - rate);
  }
  if (lost >= 0) eff = e - lost;
  const p = (r.ev === Ev.Full ? race.profiles : race.profiles10)[r.prof];
  const d = distAtTau(p, Math.min(1, eff / r.netRun));
  if (d >= r.stopD) { ST.d = r.stopD; ST.state = 3; return ST; }
  ST.d = d; ST.state = 1;
  return ST;
}

/** 予定で失う時間の累積（pre[i] = 先頭 i 件分）。同じランナーへの繰り返し計算を避けるため
 *  Runner に覚えておく。足し算の順序は元の全件走査と同じなので値はビット単位で同じ。
 *  予定が距離順でないときは累積で代用できないので null（呼び出し側は元の走査に戻る） */
function lostPrefix(r: Runner): Float64Array | null {
  const c = r.evLost;
  if (c && c.d === r.evD && c.dur === r.evDur && c.rate === r.evRate) return c.pre;
  const n = r.evD.length;
  for (let i = 1; i < n; i++) if (r.evD[i] < r.evD[i - 1]) { r.evLost = null; return null; }
  const pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + r.evDur[i] * (1 - r.evRate[i]);
  r.evLost = { d: r.evD, dur: r.evDur, rate: r.evRate, pre };
  return pre;
}
/** 距離 d より前にある予定の件数（evD は距離順） */
function lostCount(r: Runner, d: number): number {
  let lo = 0, hi = r.evD.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (r.evD[mid] < d) lo = mid + 1; else hi = mid; }
  return lo;
}

/** 距離 d を通る時刻（予定の分を足す） */
export function clockAtD(r: Runner, p: Profile, d: number): number {
  const pre = lostPrefix(r);
  if (!pre) { // 予定が距離順でないとき（通常は起きない）は元の計算のまま
    const netRun = r.net - lostOf(r);
    const eff = netRun * tauAt(p, d);
    let lost = 0;
    for (let i = 0; i < r.evD.length; i++) if (r.evD[i] < d) lost += r.evDur[i] * (1 - r.evRate[i]);
    return r.cross + eff + lost;
  }
  const netRun = r.net - pre[r.evD.length];
  const eff = netRun * tauAt(p, d);
  return r.cross + eff + pre[lostCount(r, d)];
}
function lostOf(r: Runner): number {
  const pre = lostPrefix(r);
  if (pre) return pre[r.evD.length];
  let l = 0; for (let i = 0; i < r.evD.length; i++) l += r.evDur[i] * (1 - r.evRate[i]); return l;
}

/** 予定から、走る時間と各予定の始まりを計算する */
export function finalize(r: Runner, p: Profile) {
  const pre = lostPrefix(r);
  r.netRun = r.net - (pre ? pre[r.evD.length] : lostOf(r));
  const n = r.evD.length;
  r.evE = new Float32Array(n); r.evR = new Float32Array(n);
  let lost = 0;
  for (let i = 0; i < n; i++) {
    r.evE[i] = r.netRun * tauAt(p, r.evD[i]);
    r.evR[i] = r.evE[i] + (pre ? pre[i] : lost);
    if (!pre) lost += r.evDur[i] * (1 - r.evRate[i]);
  }
}

/** 給水位置（m）。scale が同じ間は全ランナーで使い回す（東京は 150 か所ある） */
let waterCache: { scale: number; ws: number[] } | null = null;

/** ランナーごとの予定（推定）。速い人ほど止まらない、遅い人ほど給食・歩きが多い */
function planEvents(r: Runner, L: number, scale: number, R: () => number) {
  const ev: [number, number, number, number][] = []; // d, dur, rate, kind
  const slow = Math.min(1, Math.max(0, (r.net - 9600) / (22800 - 9600))); // 0（2:40）〜1（6:20）
  if (r.net < 9600) return; // 招待・上位の選手は止まらない（スペシャルドリンク等は描かない）
  // 給水：マイボトルにジャグから注ぐ（止まる 6〜22 秒）。回数は 2〜7
  const nW = Math.round(2 + slow * 4 + R() * 1.5);
  if (!waterCache || waterCache.scale !== scale) waterCache = { scale, ws: WATER_KM.map((k) => k * 1000 * scale) };
  const ws = waterCache.ws;
  for (let k = 0; k < nW; k++) {
    const d = ws[Math.min(ws.length - 1, Math.floor((k + 0.3 + R() * 0.6) * ws.length / nW))];
    if (!ev.some((e) => Math.abs(e[0] - d) < 30)) ev.push([d - 4.5 + R() * 9, 6 + R() * 10 + slow * 6, 0, Kind.Water]); // 机（給水ポイントの前後 ±4.5m）の前で止まる
  }
  // 給食：歩きながら食べる（ゆっくり歩く 8〜40 秒）
  for (const f of FOOD) if (R() < 0.15 + slow * 0.7) ev.push([f.km * 1000 * scale + (EVENT.foodOffsetM ?? 0) + 2 + R() * 25, 8 + R() * 20 + slow * 12, 0.25, Kind.Food]);
  // トイレ：1 割ほどが 1 回（並んで 1.5〜5 分）
  if (R() < 0.11 + slow * 0.05) {
    const k = TOILET_KM[Math.floor(R() * TOILET_KM.length)];
    ev.push([k * 1000 * scale - 30 + R() * 20, 90 + R() * 210, 0, Kind.Toilet]);
  }
  // 歩き：4 時間 45 分より遅い人は 25km 過ぎから、遅いほど多く長く
  if (r.net > 17100) {
    const n = Math.min(7, 1 + Math.floor((r.net - 17100) / 1500));
    const v = L / r.net, rate = Math.min(0.85, 1.35 / v);
    for (let k = 0; k < n; k++) ev.push([L * (0.6 + 0.37 * (k + R()) / n), 50 + R() * 150 + slow * 60, rate, Kind.Walk]);
  }
  ev.sort((a, b) => a[0] - b[0]);
  // 重なりを除く・走る時間の 2 割を超える予定は除く
  let lost = 0; const out: typeof ev = [];
  for (const e of ev) {
    if (out.length && e[0] - out[out.length - 1][0] < 60) continue;
    const l = e[1] * (1 - e[2]);
    if (lost + l > r.net * 0.2) continue;
    lost += l; out.push(e);
  }
  r.evD = out.map((e) => e[0]); r.evDur = out.map((e) => e[1]); r.evRate = out.map((e) => e[2]); r.evKind = out.map((e) => e[3]);
}

/** ゴール時刻（完走者）・グロス */
export function finishClock(r: Runner): number { return r.cross + r.net; }

// 標準正規分布の分位点（Acklam の近似）
export function normInv(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
