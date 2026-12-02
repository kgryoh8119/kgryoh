// v106b：住民を追いかける（朝の通勤）・花火大会（夜）・夏祭り（屋台）・市民マラソン・運動会・担当者の知らせ を撮る。
// node scripts/v106b-shots.mjs（先に npx vite build）。OUT=docs/shots/v106b  WHAT=follow,hanabi,natsu,marathon,undokai,staff
// 出来事の月は、撮影のために経営の月（s.month）をその月へ動かして撮る（暦は月と seed から決まるので、その月の出来事が出る）
import { open } from './shot.mjs';
import fs from 'fs';
const OUT = process.env.OUT ?? 'docs/shots/v106b', WHAT = (process.env.WHAT ?? 'follow,hanabi,natsu,marathon,undokai,staff').split(',');
fs.mkdirSync(OUT, { recursive: true });
const { browser, page, errors } = await open(1280, 800, 'sumino');
page.setDefaultTimeout(900000); await page.waitForTimeout(1500);
await page.evaluate(q => { const S = window.__sumu, g = S.game, s = g.state; s.tutorial.done = true; s.goalPick = false; g.speed = 0; S.fixedQuality = true; S.view.setQuality(q);
  s.notes = []; S.ui.refresh(); const md = document.getElementById('modal'); if (md) md.style.display = 'none';
  const v = S.view; v.clockRun = false; v.weatherForce = 'clear'; v.__frame = v.frame; v.frame = () => {}; v.dayNo = 1; }, process.env.Q ?? 'mid');
const frames = (n, dt = 0.1) => page.evaluate(([n, dt]) => { const v = window.__sumu.view; for (let k = 0; k < n; k++) v.__frame.call(v, dt); }, [n, dt]);
const photo = on => page.evaluate(on => document.getElementById('app').classList.toggle('photo', on), on);
const shoot = async (name, clip) => { await page.evaluate(() => { const v = window.__sumu.view; v.renderer.render(v.scene, v.camera); }); await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 82, ...(clip ? { clip } : {}) }); console.log('shot', name); };
/** 暦の月（1〜12）の、今より先で一番近い経営の月へ動かす */
const toCal = cal => page.evaluate(cal => { const S = window.__sumu, s = S.game.state; let m = s.month + 1; while ((((m % 12) + 3) % 12 + 1) !== cal) m++; s.month = m; s.history.push({ ...s.history[s.history.length - 1], month: m }); S.ui.refresh(); return m; }, cal);
/** 出来事を「見に行く」（会場へカメラを動かし、時計をその時刻にする） */
const go = async (id, hour, extra = {}) => { const r = await page.evaluate(([id, hour, ex]) => { const S = window.__sumu, v = S.view, s = S.game.state; v.dayFx.update(s, v.hour); S.ui.onAct('dayev', id, document.body); if (hour !== null) v.hour = hour; v.clockRun = false; v.holiday = true;
    if (ex.dist) v.want.dist = ex.dist; if (ex.pitch) v.want.pitch = ex.pitch; if (ex.yaw !== undefined) v.want.yaw = ex.yaw; v.target.x = v.want.x; v.target.z = v.want.z; v.dist = v.want.dist; v.pitch = v.want.pitch; v.yaw = v.want.yaw;
    v.applyTime?.(); v.agentSpawnAt && (v.agentSpawnAt.x = -1e9); v.spawnAgents?.(); v.lifeKey = '';
    return { month: s.month, ev: v.dayFx.pending().map(e => e.id), hour: v.hour }; }, [id, hour, extra]); await frames(6); const info = await page.evaluate(() => ({ act: window.__sumu.view.dayFx.active.map(e => e.id), info: window.__sumu.view.dayFx.info, fw: window.__sumu.view.dayFx.fwAt, life: window.__sumu.view.life?.length })); console.log(id, JSON.stringify(r), JSON.stringify(info)); };

if (WHAT.includes('follow')) {
  // 朝 7 時 50 分・平日：駅へ歩く人を 1 人選んで追いかける
  const pick = await page.evaluate(() => { const S = window.__sumu, v = S.view, s = S.game.state; v.holiday = false; v.hour = 7.8; v.applyTime?.();
    const st = s.buildings.find(b => b.kind === 'station' && b.status === 'operating'); if (st) { v.focus(st.acc, 150); v.target.x = v.want.x; v.target.z = v.want.z; v.dist = 150; }
    v.agentSpawnAt && (v.agentSpawnAt.x = -1e9); v.spawnAgents(); return true; });
  void pick; await frames(8);
  const who = await page.evaluate(() => { const S = window.__sumu, v = S.view, l = v.peds.filter(a => a.rt && !a.ldA && /通勤|送る/.test(a.rt.why)); const a = l.find(a => a.rt.via === 3) ?? l[0]; if (!a) return null; S.ui.fw.start(a.rt.person); return { person: a.rt.person, why: a.rt.why }; });
  console.log('follow', JSON.stringify(who));
  await photo(true); await frames(14); await page.waitForTimeout(600);
  console.log('card', await page.evaluate(() => document.getElementById('followcard')?.innerText.slice(0, 400)), 'seen', await page.evaluate(() => window.__sumu.view.followSeen));
  await shoot('follow-commute-0750');
  // しばらく進めて（8 時 30 分）、会社・駅に着いたあと
  await page.evaluate(() => { window.__sumu.view.hour = 8.6; }); await frames(14); await page.waitForTimeout(600); await shoot('follow-0836');
  console.log('card2', await page.evaluate(() => document.getElementById('followcard')?.innerText.slice(0, 300)));
  await page.evaluate(() => window.__sumu.ui.fw.stop('')); await photo(false);
}
if (WHAT.includes('hanabi')) { await toCal(7); await photo(true); await go('hanabi', 20.2, { dist: 560, pitch: 0.18 }); await frames(8, 0.15); await shoot('hanabi-night'); await photo(false); }
if (WHAT.includes('natsu')) { await toCal(8); await photo(true); await go('natsu', 18.6, { dist: 95, pitch: 0.5 }); await frames(4); await shoot('natsu-yatai'); await photo(false); }
if (WHAT.includes('marathon')) { const cal = await page.evaluate(() => { const S = window.__sumu; return [11, 2]; }); void cal;
  for (const c of [11, 2]) { await toCal(c); const ok = await page.evaluate(() => window.__sumu.view.dayFx.update(window.__sumu.game.state, 9.5) || window.__sumu.view.dayFx.pending().map(e => e.id).join(',')); if (String(ok).includes('marathon')) break; }
  await photo(true); await go('marathon', 9.6, { dist: 150, pitch: 0.55 }); await frames(8); await shoot('marathon'); await photo(false); }
if (WHAT.includes('undokai')) { for (const c of [10, 9]) { await toCal(c); const ok = await page.evaluate(() => window.__sumu.view.dayFx.update(window.__sumu.game.state, 10) || window.__sumu.view.dayFx.pending().map(e => e.id).join(',')); if (String(ok).includes('undokai')) break; }
  await photo(true); await go('undokai', 10.5, { dist: 130, pitch: 0.65 }); await frames(8); await shoot('undokai'); await photo(false); }
if (WHAT.includes('staff')) { await toCal(7); await page.evaluate(() => { const S = window.__sumu; S.ui.tab = 'home'; S.ui.refresh(); document.getElementById('panel').scrollTop = 0; }); await page.waitForTimeout(500);
  console.log('panel', await page.evaluate(() => document.querySelector('.st-dayev')?.innerText.slice(0, 500)));
  await shoot('staff-announce', { x: 880, y: 40, width: 400, height: 560 }); }
console.log('errors', errors.filter(e => !e.includes('TUNNEL') && !e.includes('404')).slice(0, 8)); await browser.close();
