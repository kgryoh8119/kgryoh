// v107b：目標と街の記録を撮る。node scripts/v107b-shots.mjs（先に npx vite build）。OUT=docs/shots/v107b
// 1. 目標の提案（右のパネル）  2. 受けた目標と進み具合  3. 今年の街（年度末のカード）  4. 記録の知らせ（駅ビル）  5. 街の記録（市史）  6. 記念碑
// 月は経営の月次処理（stepMonth）で本当に進める（画面の更新は最後に 1 回）。できごと・選挙で止まらないよう、止まる原因はその都度片づける
import { open } from './shot.mjs';
import fs from 'fs';
const OUT = process.env.OUT ?? 'docs/shots/v107b';
fs.mkdirSync(OUT, { recursive: true });
const { browser, page, errors } = await open(1280, 800, 'sumino');
page.setDefaultTimeout(900000); await page.waitForTimeout(1500);
await page.evaluate(() => { const S = window.__sumu, g = S.game, s = g.state; s.tutorial.done = true; s.goalPick = false; g.speed = 0; S.fixedQuality = true; S.view.setQuality('mid');
  s.notes = []; try { localStorage.setItem('sumu-staff', 'talk'); } catch {} S.ui.tab = 'home'; S.ui.refresh(); const md = document.getElementById('modal'); if (md) md.hidden = true; document.getElementById('tutorial')?.setAttribute('hidden', '');
  const v = S.view; v.clockRun = false; v.weatherForce = 'clear'; v.__frame = v.frame; v.frame = () => {}; v.hour = 14; }); // 描画は撮るときだけ（重さを抑える）
const frames = (n, dt = 0.1) => page.evaluate(([n, dt]) => { const v = window.__sumu.view; for (let k = 0; k < n; k++) v.__frame.call(v, dt); }, [n, dt]);
const shoot = async (name, clip) => { await frames(2); await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 84, ...(clip ? { clip } : {}) }); console.log('shot', name); };
const PANEL = { x: 868, y: 40, width: 412, height: 700 };
/** n か月進める（止まる原因を片づけながら。「今年の街」は close=true なら見た印をつける） */
const months = (n, close = true) => page.evaluate(([n, close]) => { const S = window.__sumu, g = S.game; for (let k = 0; k < n; k++) { const s = g.state; s.events.active = []; s.goalPick = false; s.pendingElection = null; if (s.mayor) s.mayor.seenLv = 20; /* 市長レベルの知らせの画面は撮影では出さない */ S.stepMonth(s); if (close && s.month % 12 === 0) { g.act({ type: 'aimCard', y: s.month / 12 }); S.ui.yearCard = 0; } } g.state.events.active = []; g.state.notes = []; S.ui.reportOpen = null; g.state.roadVersion++; g.state.bVersion++; g.rev++; for (const f of g.onChange) f(); S.ui.refresh(); S.ui.renderModal(); return { month: g.state.month, pop: Math.round(g.state.stats.pop) }; }, [n, close]);
/** 開いている画面（ランキングの発表など）を「閉じる」で閉じる */
const closeModal = () => page.evaluate(() => { for (let k = 0; k < 4; k++) { const md = document.getElementById('modal'); if (!md || md.hidden || document.querySelector('.yearcard')) return; const b = [...md.querySelectorAll('button')].find(x => x.textContent.trim() === '閉じる'); if (!b) { md.hidden = true; return; } b.click(); } });
const top = () => page.evaluate(() => { const S = window.__sumu; S.ui.tab = 'home'; S.ui.renderSide(); document.getElementById('panel').scrollTop = 0; });

console.log('start', await months(3));
// 1. 提案
await top(); await page.waitForTimeout(500);
console.log('offer', await page.evaluate(() => document.querySelector('.aims')?.innerText.slice(0, 600)));
await shoot('goal-offer', PANEL);
// 「ほかの目標は？」を 1 回押した画も
await page.evaluate(() => { const b = [...document.querySelectorAll('.aims button')].find(x => x.textContent === 'ほかの目標は？'); b?.click(); });
await page.waitForTimeout(400); await top(); await shoot('goal-offer-next', PANEL);
// 2. 受ける：駅ビル・待機児童・もう 1 つ（提案の順で）。駅ビル化の工事を始める
const acc = await page.evaluate(() => { const S = window.__sumu, g = S.game, out = []; for (const want of ['station', 'wait0', 'safeyear', 'sat70', 'pop10000', 'park']) { if (out.length >= 3) break; const r = g.act({ type: 'aim', op: 'accept', id: want }); if (r.ok) out.push(want); }
  g.state.cash += 40000; /* 撮影用：駅ビル化の費用を足す */ const st = g.state.buildings.find(b => b.kind === 'station' && b.status === 'operating' && b.connected); const r2 = st ? g.act({ type: 'stationUp', id: st.id, what: 'bldg' }) : null; S.ui.refresh(); return { out, up: r2?.msg }; });
console.log('accepted', JSON.stringify(acc));
console.log('m', await months(8));
console.log('modal before active', await page.evaluate(() => { const md = document.getElementById('modal'); const r = [md?.hidden, md?.innerText.slice(0, 80)]; if (md) md.hidden = true; return JSON.stringify(r); }));
await top(); await page.waitForTimeout(400);
console.log('active', await page.evaluate(() => document.querySelector('.aims')?.innerText.slice(0, 800)));
await shoot('goal-active', PANEL);
// 3. 年度末：今年の街（UI が自分で出すのを待つ）
console.log('m', await months(1, false));
// 年度末は全国ランキングの発表が先に出る。それを閉じると「今年の街」が出る（遊ぶときと同じ順）
for (let k = 0; k < 6; k++) { const st = await page.evaluate(() => { const md = document.getElementById('modal'); if (document.querySelector('.yearcard')) return 'card'; if (md && !md.hidden) { const b = [...md.querySelectorAll('button')].find(x => x.textContent.trim() === '閉じる'); b?.click(); return 'closed ' + (md.querySelector('h2')?.textContent ?? ''); } return 'none'; }); console.log('pre-card', st); if (st === 'card') break; await page.waitForTimeout(1500); }
await page.waitForFunction(() => !!document.querySelector('.yearcard'), null, { timeout: 20000 }).catch(() => console.log('yearcard not shown'));
await page.waitForTimeout(500);
console.log('card', await page.evaluate(() => document.querySelector('.yearcard')?.innerText.slice(0, 700)));
await shoot('year-card');
await page.evaluate(() => { const b = [...document.querySelectorAll('.yearcard button')].find(x => /がんばる/.test(x.textContent)); b?.click(); });
// 4. 駅ビルの完成まで進める → 目標の達成と記録の知らせ
for (let k = 0; k < 20; k++) { const done = await page.evaluate(() => window.__sumu.game.state.buildings.some(b => b.kind === 'station' && (b.lv ?? 1) >= 2)); if (done) break; await months(1); await closeModal(); }
await closeModal();
await page.waitForFunction(() => document.getElementById('rectoast')?.classList.contains('on'), null, { timeout: 15000 }).catch(() => console.log('toast not shown'));
await page.waitForTimeout(700);
console.log('toast', await page.evaluate(() => document.getElementById('rectoast')?.innerText));
await shoot('record-toast');
await closeModal(); await top(); await page.waitForTimeout(300);
console.log('after', await page.evaluate(() => document.querySelector('.aims')?.innerText.slice(0, 600)));
await shoot('goal-done', PANEL);
// 5. もう少し進めて、街の記録を開く
console.log('m', await months(14));
await page.evaluate(() => { const S = window.__sumu; S.ui.yearCard = 0; S.ui.chronOpen = true; S.ui.renderModal(); });
await page.waitForTimeout(400);
console.log('chron', await page.evaluate(() => document.querySelector('.chron')?.innerText.slice(0, 1200)));
await shoot('chronicle');
await page.evaluate(() => { const d = document.querySelector('.chron'); if (d) d.scrollTop = 700; }); await page.waitForTimeout(200); await shoot('chronicle-2');
await page.evaluate(() => { const S = window.__sumu; S.ui.chronOpen = false; S.ui.renderModal(); });
// 6. 記念碑を置いて、近くから見る
const mon = await page.evaluate(() => { const S = window.__sumu, g = S.game, s = g.state, W = S.W, ch = s.buildings.find(b => b.kind === 'cityHall') ?? s.buildings.find(b => b.kind === 'station');
  for (let r = 1; r < 14; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const x = ch.x + dx, y = ch.y + dy; const res = g.act({ type: 'build', kind: 'kinenhi', x, y }); if (res.ok) { g.state.buildings.filter(b => b.kind === 'kinenhi').forEach(b => { b.status = 'operating'; b.remain = 0; }); g.state.bVersion++; S.ui.refresh(); const v = S.view; v.focus(y * W + x, 55); v.target.x = v.want.x; v.target.z = v.want.z; v.dist = v.want.dist = 55; v.want.pitch = v.pitch = 0.55; v.hour = 15; v.applyTime?.(); return { x, y, msg: res.msg }; } }
  return null; });
console.log('monument', JSON.stringify(mon));
await page.evaluate(() => { document.getElementById('app').classList.add('photo'); const md = document.getElementById('modal'); if (md) md.hidden = true; }); await frames(30); await page.waitForTimeout(500);
await shoot('monument');
console.log('errors', errors.filter(e => !e.includes('TUNNEL') && !e.includes('404')).slice(0, 8)); await browser.close();
