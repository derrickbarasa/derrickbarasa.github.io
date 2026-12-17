// Renders scripts/resume.html to files/Derrick-Barasa-Resume.pdf. Needs Google Chrome.
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.goto(require('url').pathToFileURL(path.join(__dirname, 'resume.html')).href, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path: 'files/Derrick-Barasa-Resume.pdf', format: 'A4', printBackground: true, preferCSSPageSize: true });
  await browser.close();
  console.log('files/Derrick-Barasa-Resume.pdf');
})();
