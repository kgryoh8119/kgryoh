// 単位の書き方（16-6）：英語の画面で、メートル法とフィート・マイルを選べる。
// ゲームの中の計算はメートル法のまま。画面に出す直前の英語の文から「数字＋単位」を見つけて書きかえる
export type Units = 'metric' | 'us';
export const UNIT_LABEL: [Units, string][] = [['metric', 'm・km・°C'], ['us', 'ft・mi・°F']];

const SPEC: Record<string, { u: string; k: number; small: number }> = {
  km: { u: 'mi', k: 0.621371, small: 10 }, m: { u: 'ft', k: 3.28084, small: 3 }, 'm/s': { u: 'mph', k: 2.23694, small: 0 },
  kg: { u: 'lb', k: 2.20462, small: 20 }, '°C': { u: '°F', k: 1.8, small: 0 }, '℃': { u: '°F', k: 1.8, small: 0 },
};
/** 数字ひとつ。もとが小数か、直した数が小さいときだけ小数 1 桁で出す */
function num(v: string, unit: string, delta: boolean): string {
  const q = SPEC[unit], x = parseFloat(v.replace(/,/g, '').replace('−', '-')) * q.k + (q.u === '°F' && !delta ? 32 : 0);
  if (unit === 'km' && Math.abs(x) < 0.95 && x !== 0) return x.toFixed(2);
  const d = Math.abs(x) < q.small && x !== 0 ? 1 : 0, r = x.toFixed(d);
  return (d ? r : Number(r).toLocaleString('en-US')).replace('-', v.includes('−') || q.u === '°F' ? '−' : '-');
}
const N = '\\d[\\d,]*(?:\\.\\d+)?';
// 前の 1 字は、後読み（(?<!…)。iOS 16.4 より前の Safari は読めず、起動で止まる）を使わずに、つかまえて戻す
const RE = new RegExp(`(^|[^\\w.,/])([−-]?)(${N})(?:(\\s?[–〜~]\\s?|\\s?-\\s?| to )([−-]?${N}))?(\\s?)(km|m/s|m|kg|°C|℃)(?![A-Za-z0-9²³/])`, 'g');
/** 差を言っている温度（「約 6°C 下がる」）は、32 を足さない */
const DELTA = /(?:drops?|falls?|rises?|colder|warmer|lower|higher|by)(?: by)?(?: about)? $/;

export function toUS(s: string): string {
  if (!/\d/.test(s)) return s;
  return s.replace(RE, (_, pre: string, sign: string, a: string, sep: string | undefined, b: string | undefined, _sp: string, unit: string, at: number) => {
    const d = DELTA.test(s.slice(0, at + pre.length)), u = SPEC[unit].u;
    // 温度のほかの「-」は、つなぎの線かもしれないので、そのまま前に残す
    const neg = u === '°F', head = neg ? '' : sign, one = num((neg ? sign : '') + a, unit, d);
    return `${pre}${head}${one}${sep ? sep + num(b!, unit, d) : ''}${u === '°F' ? '' : ' '}${u}`;
  });
}

const KEY = 'alps.units';
let cur: Units | null = null;
export function units(): Units {
  if (cur) return cur;
  try { cur = localStorage.getItem(KEY) === 'us' ? 'us' : 'metric'; } catch { cur = 'metric'; }
  return cur;
}
export function saveUnits(u: Units) {
  cur = u;
  try { localStorage.setItem(KEY, u); } catch { /* 保存できなくても、この画面を閉じるまでは変わる */ }
}
