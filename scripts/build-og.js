// Renders scripts/og.html to img/og.jpg (1200 x 630), the picture shown when the site is shared.
// The POS screen in it is a frame of img/pos.mp4. Needs Google Chrome.
const { chromium } = require('playwright');
const ffmpeg = require('ffmpeg-static');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

(async () => {
  const frame = path.join(os.tmpdir(), 'og-pos-frame.png');
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-ss', '15.5', '-i', 'img/pos.mp4', '-frames:v', '1', frame]);
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(require('url').pathToFileURL(path.join(__dirname, 'og.html')).href, { waitUntil: 'networkidle' });
  await page.evaluate(src => new Promise(done => { const img = document.getElementById('pos-frame'); img.onload = done; img.src = src; }), 'data:image/png;base64,' + fs.readFileSync(frame).toString('base64'));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'img/og.jpg', type: 'jpeg', quality: 86 });
  await browser.close();
  fs.rmSync(frame, { force: true });
  console.log(`img/og.jpg ${(fs.statSync('img/og.jpg').size / 1024).toFixed(0)} KB`);
})();
