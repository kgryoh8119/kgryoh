#!/usr/bin/env node
// 再現を 1 コマずつ書き出して MP4 にする（YouTube 用。4K・60fps でもカクつかない）。
// ページの時計を 1/fps 秒ずつ進め、毎コマの絵（テロップ込み）を ffmpeg へ渡す。音はあとでまとめて作って重ねる。
//
//   npm run shonan:build
//   npx playwright install chromium     # 初回だけ（Playwright が無ければ npm i -D playwright）
//   node shonan/tools/export_video.cjs --out highlight.mp4                 # ハイライト、4K 60fps、音あり
//   node shonan/tools/export_video.cjs --w 1920 --h 1080 --fps 30 --out hd.mp4
//   node shonan/tools/export_video.cjs --hash "km=13&t=10:20&dist=25&side=4" --dur 60 --out chigasaki.mp4   # 場所と時刻を決めて 60 秒
//
// オプション
//   --html <path>   書き出すページ（既定 dist-shonan/index.html）
//   --hash <str>    ページの #（既定 hl=0 ＝ ハイライトを最初から）。tv=1 で中継モードの自動切り替え
//   --w --h --fps   大きさとコマ数（既定 3840×2160・60）
//   --dur <秒>      長さ（ハイライトなら省略可：台本の長さ）
//   --speed <倍>    ハイライト以外のときの再生の速さ（既定 30）
//   --no-audio      音なし    --no-caption  テロップなし
//   --headed        画面を出して動かす（GPU が使われやすく速い）
//   --swiftshader   GPU の無い機械（サーバ）で。とても遅い
//   --crf <n>       画質（小さいほど高画質・大きいファイル。既定 16）
// ffmpeg が要る（https://ffmpeg.org/）。
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const flag = (k) => argv.includes('--' + k);
const W = +opt('w', 3840), H = +opt('h', 2160), FPS = +opt('fps', 60);
const html = path.resolve(opt('html', 'dist-shonan/index.html'));
const out = path.resolve(opt('out', 'shonan_highlight.mp4'));
const hash = opt('hash', 'hl=0');
const audio = !flag('no-audio');
const crf = opt('crf', '16');

function run(cmd, args, input) {
  return new Promise((res, rej) => {
    const p = spawn(cmd, args, { stdio: [input ? 'pipe' : 'ignore', 'ignore', 'inherit'] });
    p.on('error', rej); p.on('close', (c) => (c === 0 ? res() : rej(new Error(`${cmd} exited ${c}`))));
    if (input) input(p.stdin);
  });
}

(async () => {
  if (!fs.existsSync(html)) throw new Error(`${html} がありません。先に npm run shonan:build`);
  const args = flag('swiftshader') ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--ignore-gpu-blocklist', '--enable-gpu-rasterization'];
  const browser = await chromium.launch({ headless: !flag('headed'), args });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  const extra = `export=1&w=${W}&h=${H}&fps=${FPS}${flag('no-caption') ? '&cap=0' : ''}`;
  await page.goto(`file://${html}#${hash}&${extra}`);
  await page.waitForFunction(() => window.__exp, null, { timeout: 120000 });
  // 速さ（ハイライトは台本が決める）
  if (!hash.includes('hl=')) await page.evaluate((sp) => document.querySelector(`[data-speed="${sp}"]`)?.click(), opt('speed', '30'));
  const len = await page.evaluate(() => window.__exp.length());
  const secs = +opt('dur', 0) || len;
  if (!secs) throw new Error('--dur で長さ（秒）を決めてください');
  const N = Math.round(secs * FPS);
  console.log(`${W}x${H} ${FPS}fps ${secs.toFixed(1)}秒（${N} コマ）→ ${out}`);
  if (audio) await page.evaluate((s) => window.__exp.audioInit(s), secs);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shonan-export-'));
  const vid = audio ? path.join(tmp, 'video.mp4') : out;
  const t0 = Date.now();
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', crf, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', vid], async (stdin) => {
    for (let i = 0; i < N; i++) {
      const more = await page.evaluate(() => window.__exp.step());
      const url = await page.evaluate(() => window.__exp.frame('image/jpeg', 0.95));
      const buf = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
      if (!stdin.write(buf)) await new Promise((r) => stdin.once('drain', r));
      if (i % FPS === 0) {
        const el = (Date.now() - t0) / 1000, eta = el / (i + 1) * (N - i - 1);
        process.stdout.write(`\r${i}/${N} コマ　経過 ${el.toFixed(0)}s　残り約 ${(eta / 60).toFixed(1)} 分   `);
      }
      if (!more && !opt('dur')) break; // ハイライトの終わり
    }
    stdin.end();
  });
  console.log('\n映像 OK');
  if (audio) {
    const b64 = await page.evaluate(() => window.__exp.audio());
    const wav = path.join(tmp, 'audio.wav');
    fs.writeFileSync(wav, Buffer.from(b64, 'base64'));
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', vid, '-i', wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest', out]);
    console.log('音 OK');
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  await browser.close();
  console.log(`できました：${out}（${((Date.now() - t0) / 60000).toFixed(1)} 分）`);
})().catch((e) => { console.error(e); process.exit(1); });
