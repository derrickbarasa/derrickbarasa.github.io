// Records the POS demo into img/pos.mp4 and img/pos.webp from a throwaway local install: a scratch pos_demo
// database (dropped afterwards), the backend on 7740, the till on 5173 and the back office on 5180, filled with
// a demo restaurant by pos-demo.js. Needs Google Chrome, PostgreSQL, Java, the built backend jar and the POS repo
// at POS_DIR (default below).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readEnv, scratchDb, startServer, waitFor, recordClip, withTeardown } = require('./demo-kit');
const { seedPos } = require('./pos-demo');

const POS = process.env.POS_DIR || 'C:/Users/USER/Desktop/POS';
const API = 'http://localhost:7740', TILL = 'http://localhost:5173', OFFICE = 'http://127.0.0.1:5180';
const logs = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-demo-'));

withTeardown(async later => {
  const env = readEnv(path.join(POS, 'backend/.env'));
  const db = scratchDb({ name: 'pos_demo', host: env.DATABASE_IP, port: env.DATABASE_PORT, user: env.DATABASE_USERNAME, password: env.DATABASE_PASSWORD });
  later(db.drop);
  // The backend applies its own migrations at startup.
  later(startServer('java', ['-jar', 'target/pos-backend-1.0-SNAPSHOT-jar-with-dependencies.jar'], {
    cwd: path.join(POS, 'backend'), log: path.join(logs, 'backend.log'),
    env: { DATABASE_NAME: 'pos_demo', TRUST_PROXY: 'true', PLATFORM_ADMIN_EMAIL: '', PLATFORM_ADMIN_PASSWORD: '' },
  }));
  await waitFor(API + '/health/ready');
  const demo = await seedPos(API);

  later(startServer('node', ['web/serve.mjs', '5173'], { cwd: POS, log: path.join(logs, 'till.log') }));
  later(startServer('npm', ['run', 'dev'], { cwd: path.join(POS, 'frontend'), log: path.join(logs, 'office.log') }));
  await waitFor(TILL);
  await waitFor(OFFICE);

  await recordClip('pos', async ({ p, load, move, wait }) => {
    const click = async (loc, pause = 500, steps = 25) => { await move(loc, steps); await wait(150); await loc.click(); await wait(pause); };
    const tile = name => p.locator('button', { hasText: name }).first();

    // Register this browser as a till (once per device); cut from the clip.
    await load(async () => {
      await p.goto(TILL, { waitUntil: 'networkidle' });
      const server = p.locator('input[type=url]');
      if (!(await server.inputValue())) await server.fill(API);
      await p.fill('#email', demo.email);
      await p.fill('input[type=password]', demo.password);
      await p.click('button[type=submit]');
      await p.getByRole('button', { name: 'Register this till' }).click();
      await p.getByRole('button', { name: /Amina/ }).waitFor();
    });
    // PIN sign-in and opening the shift are cut too, so the clip opens on the till.
    await load(async () => {
      await p.getByRole('button', { name: /Amina/ }).click();
      for (const d of demo.pin) await p.getByRole('button', { name: d, exact: true }).click();
      await p.getByRole('button', { name: 'Sign in' }).click();
      await p.getByRole('button', { name: 'Open shift' }).first().click();
      await p.locator('#float').fill('5000');
      await p.locator('#float').press('Enter');
      await p.getByRole('button', { name: 'Shift open' }).waitFor();
      await p.waitForTimeout(2500);
    });
    await p.mouse.move(640, 260); await wait(900);

    // A table's order: dish options, then the kitchen and the bar get their tickets.
    await click(p.getByRole('button', { name: 'Choose a table' }), 600, 15);
    await click(p.getByRole('button', { name: 'Table T2, free' }), 600, 15);
    await click(tile('Nyama choma'), 700, 15);
    await click(p.locator('dialog[open] label').filter({ hasText: 'Well done' }).first(), 350, 10);
    await click(p.locator('dialog[open] button').filter({ hasText: 'Add to sale' }), 450, 10);
    for (const name of ['Ugali', 'Tusker', 'Tusker']) await click(tile(name), 250, 10);
    await wait(700);
    await click(p.getByRole('button', { name: 'Send to kitchen' }), 1300, 15);
    await click(p.getByRole('button', { name: 'Tables', exact: true }), 1800, 15);
    await p.keyboard.press('Escape'); await wait(300);

    // The kitchen board.
    await load(() => p.goto(TILL + '/kitchen.html', { waitUntil: 'networkidle' }));
    await p.mouse.move(640, 300); await wait(700);
    await click(p.getByRole('button', { name: 'Start cooking' }).first(), 1100, 15);
    const ready = p.locator('button:visible', { hasText: /ready/i }).first();
    if (await ready.count()) await click(ready, 1300, 15); else await wait(1000);

    // The owner's back office.
    await load(async () => {
      await p.goto(OFFICE, { waitUntil: 'networkidle' });
      await p.locator('input:visible').first().fill(demo.email);
      await p.locator('input[type=password]:visible').fill(demo.password);
      await p.keyboard.press('Enter');
      await p.getByText(/^Good (morning|afternoon|evening)/).first().waitFor();
    });
    await p.mouse.move(700, 250); await wait(800);
    await move(p.getByText('Top items today').first(), 15); await wait(1000);
    await p.mouse.wheel(0, 300); await wait(1500);
  });
}).catch(e => { console.error(e.message, '\nServer logs:', logs); process.exitCode = 1; });
