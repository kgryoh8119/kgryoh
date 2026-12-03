// v107a：市民マラソン（コースの地図・スタートの密集・途中の縦長の列・コースの編集の画面・走る住民を追いかける）を撮る。
// node scripts/v107a-shots.mjs（先に npx vite build）。OUT=docs/shots/v107a  POP=60000（撮影のために、月初の人口をこの数として数える。道路・建物はそのまま）
// WHAT=map,start,mid,editor,follow,closed
import { open } from './shot.mjs';
import fs from 'fs';
const OUT = process.env.OUT ?? 'docs/shots/v107a', POP = Number(process.env.POP ?? 60000), WHAT = (process.env.WHAT ?? 'map,start,mid,editor,follow,closed').split(',');
fs.mkdirSync(OUT, { recursive: true });
const { browser, page, errors } = await open(1280, 800, 'sumino');
page.setDefaultTimeout(900000); await page.waitForTimeout(1500);
await page.evaluate(q => { const S = window.__sumu, g = S.game, s = g.state; s.tutorial.done = true; s.goalPick = false; g.speed = 0; S.fixedQuality = true; S.view.setQuality(q);
  s.notes = []; S.ui.refresh(); const md = document.getElementById('modal'); if (md) md.style.display = 'none';
  const v = S.view; v.clockRun = false; v.weatherForce = 'clear'; v.__frame = v.frame; v.frame = () => {}; v.dayNo = 1; }, process.env.Q ?? 'mid');
const frames = (n, dt = 0.1) => page.evaluate(([n, dt]) => { const v = window.__sumu.view; for (let k = 0; k < n; k++) v.__frame.call(v, dt); }, [n, dt]);
const photo = on => page.evaluate(on => document.getElementById('app').classList.toggle('photo', on), on);
const shoot = async (name, clip) => { await page.evaluate(() => { const v = window.__sumu.view; v.renderer.render(v.scene, v.camera); }); await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 84, ...(clip ? { clip } : {}) }); console.log('shot', name); };
// マラソンの月へ（11 月か 2 月）。月初の人口を POP に
const mon = await page.evaluate(pop => { const S = window.__sumu, s = S.game.state; for (let m = s.month + 1; m < s.month + 30; m++) { const cal = ((m % 12) + 3) % 12 + 1; if (cal !== 11 && cal !== 2) continue; s.month = m; s.history.push({ ...s.history[s.history.length - 1], month: m, pop });
    const ev = window.__sumu.view.dayFx; ev.update(s, 9); if (ev.pending().some(e => e.id === 'marathon')) break; s.history.pop(); }
  S.ui.refresh(); return { month: s.month, pend: S.view.dayFx.pending().map(e => e.name + ':' + e.look) }; }, POP);
console.log('month', JSON.stringify(mon));
const at = async (hour, o = {}) => { const r = await page.evaluate(([hour, o]) => { const S = window.__sumu, v = S.view, s = S.game.state; S.ui.onAct('dayev', 'marathon', document.body); v.hour = hour; v.clockRun = false; v.holiday = true;
    if (o.tile !== undefined) v.focus(o.tile, o.dist ?? 150); if (o.dist) v.want.dist = o.dist; if (o.pitch) v.want.pitch = o.pitch; if (o.yaw !== undefined) v.want.yaw = o.yaw; v.target.x = v.want.x; v.target.z = v.want.z; v.dist = v.want.dist; v.pitch = v.want.pitch; v.yaw = v.want.yaw;
    v.applyTime?.(); v.agentSpawnAt && (v.agentSpawnAt.x = -1e9); v.spawnAgents?.(); v.lifeKey = ''; return true; }, [hour, o]); void r;
  await frames(6); await page.evaluate(h => { window.__sumu.view.hour = h; }, hour); await frames(3);
  const info = await page.evaluate(() => { const v = window.__sumu.view, R = v.dayFx.race; return { act: v.dayFx.active.map(e => e.id), race: R.info, hour: v.hour.toFixed(2), closed: v.dayFx.closed.size, cars: v.cars.length, life: v.life.length, lifeFar: v.lifeFar?.length }; });
  console.log(hour, JSON.stringify(info)); return info; };
await at(8.3); // 大会の画面を用意する（コース・ランナー）

if (WHAT.includes('map')) { // コースの地図（編集の画面の地図）と、3D の全景にコースの線
  await at(8.3);
  await page.evaluate(() => window.__sumu.ui.mara.show()); await page.waitForTimeout(400);
  const box = await page.evaluate(() => { const r = document.getElementById('maraedit').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: Math.min(r.height, 800 - r.top) }; });
  console.log('editor', await page.evaluate(() => document.getElementById('maraedit').innerText.slice(0, 900)));
  await shoot('course-map', box);
  const ctr = await page.evaluate(() => { const S = window.__sumu, R = S.view.dayFx.race, c = R.course, W = S.W; let x = 0, y = 0; for (const t of c.tiles) { x += t % W; y += Math.floor(t / W); } return Math.round(y / c.tiles.length) * W + Math.round(x / c.tiles.length); });
  await photo(true); await page.evaluate(t => { const v = window.__sumu.view; v.focus(t, 2300); v.want.pitch = 1.05; v.want.yaw = 0.0; v.target.x = v.want.x; v.target.z = v.want.z; v.dist = v.want.dist; v.pitch = v.want.pitch; v.yaw = v.want.yaw; }, ctr); await frames(4);
  await shoot('course-overview-3d'); await photo(false);
  await page.evaluate(() => window.__sumu.ui.mara.close());
}
if (WHAT.includes('start')) { // 号砲の直前（並んでいる）と直後
  await photo(true);
  const hub = await page.evaluate(() => window.__sumu.view.dayFx.race.course.hub);
  await at(8.47, { tile: hub, dist: 85, pitch: 0.42, yaw: 0.6 }); await shoot('start-waiting');
  await at(8.52, { tile: hub, dist: 120, pitch: 0.5, yaw: 0.6 }); await shoot('start-gun');
  await photo(false);
}
if (WHAT.includes('mid')) { // 11 時：先頭の集団と、厚い中ほど、後ろの人。上から広く
  await photo(true);
  const ctr = await page.evaluate(() => { const S = window.__sumu, R = S.view.dayFx.race, c = R.course, W = S.W; return c.loop.length ? c.loop[Math.floor(c.loop.length * 0.35)] : c.hub; });
  await at(10.6, { tile: ctr, dist: 300, pitch: 0.62, yaw: 0.3 }); await shoot('mid-race-wide');
  await at(10.6, { tile: ctr, dist: 110, pitch: 0.45, yaw: 0.9 }); await shoot('mid-race-near');
  await photo(false);
}
if (WHAT.includes('closed')) { // 通行止め：閉めた道の入口の柵、開いた道
  await photo(true);
  const t = await page.evaluate(() => { const R = window.__sumu.view.dayFx.race; return R.course.tiles[Math.floor(R.course.tiles.length * 0.6)]; });
  await at(15.2, { tile: t, dist: 380, pitch: 0.75, yaw: 0.2 }); await shoot('closures-late');
  await photo(false);
}
if (WHAT.includes('editor')) { // 編集：通過点を 1 つ足し、周回を選ぶ
  await at(8.3);
  await page.evaluate(() => window.__sumu.ui.mara.show()); await page.waitForTimeout(300);
  const r = await page.evaluate(() => { const S = window.__sumu, el = document.getElementById('maraedit'), cv = el.querySelector('canvas'), c = S.view.dayFx.race.course, W = S.W, s = S.game.state;
    // 周回の外側の広い道を 1 つ選んで押す
    const ed = S.ui.mara, box = ed.box; let pick = -1, bd = -1; const set = new Set(c.tiles); for (let t = 0; t < s.road.length; t++) { if (s.road[t] < 2 || set.has(t)) continue; const x = t % W, y = Math.floor(t / W); if (x < box.x0 + 3 || x > box.x1 - 3 || y < box.y0 + 3 || y > box.y1 - 3) continue; let m = 1e9; for (const q of c.tiles) m = Math.min(m, Math.abs(q % W - x) + Math.abs(Math.floor(q / W) - y)); if (m > bd && m < 25) { bd = m; pick = t; } }
    const rc = cv.getBoundingClientRect(), px = rc.left + (pick % W + 0.5 - box.x0) / (box.x1 - box.x0) * rc.width, py = rc.top + (Math.floor(pick / W) + 0.5 - box.y0) / (box.y1 - box.y0) * rc.height; return { px, py, pick }; });
  console.log('click', JSON.stringify(r));
  if (r.pick >= 0) await page.mouse.click(r.px, r.py); await page.waitForTimeout(400);
  console.log('editor2', await page.evaluate(() => document.getElementById('maraedit').innerText.slice(0, 900)));
  await shoot('course-editor');
  await page.evaluate(() => { const el = document.querySelector('#maraedit [data-me="cancel"]'); el?.click(); });
}
if (WHAT.includes('follow')) { // 走っている住民を追いかける
  await at(10.2);
  const who = await page.evaluate(() => { const S = window.__sumu, v = S.view, R = v.dayFx.race, f = R.field; let pick = -1; for (let k = 0; k < f.n; k++) if (f.person[k] >= 0 && f.cat[k] === 0) { pick = f.person[k]; break; } if (pick < 0) for (let k = 0; k < f.n; k++) if (f.person[k] >= 0) { pick = f.person[k]; break; } if (pick >= 0) S.ui.fw.start(pick); return pick; });
  console.log('follow', who);
  await photo(true); await page.evaluate(() => { const v = window.__sumu.view; v.want.dist = 45; v.want.pitch = 0.35; v.dist = 45; v.pitch = 0.35; }); await frames(30); await page.waitForTimeout(700);
  console.log('card', await page.evaluate(() => document.getElementById('followcard')?.innerText.slice(0, 500)), 'seen', await page.evaluate(() => window.__sumu.view.followSeen));
  await shoot('follow-runner');
  await page.evaluate(() => window.__sumu.ui.fw.stop('')); await photo(false);
}
console.log('errors', errors.filter(e => !e.includes('TUNNEL') && !e.includes('404')).slice(0, 8)); await browser.close();
