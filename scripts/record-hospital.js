// Records the MedicAid demo into img/hospital.mp4 and img/hospital.webp from a throwaway local install:
// a scratch hms_demo database (dropped afterwards), the backend on 8080 (the frontend's dev proxy expects it)
// and the frontend on 5174. Needs Google Chrome, PostgreSQL, Java, the built backend jar and the HMS repo at
// HMS_DIR (default below), including its local database/seed.sql.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readEnv, scratchDb, startServer, waitFor, recordClip, withTeardown } = require('./demo-kit');

const HMS = process.env.HMS_DIR || 'C:/Users/USER/Desktop/HMS';
const SITE = 'http://localhost:5174';
const logs = fs.mkdtempSync(path.join(os.tmpdir(), 'hms-demo-'));

withTeardown(async later => {
  const env = readEnv(path.join(HMS, 'backend/.env'));
  const db = scratchDb({ name: 'hms_demo', host: env.DB_HOST, port: env.DB_PORT, user: env.DB_USER, password: env.DB_PASSWORD });
  later(db.drop);
  db.file(path.join(HMS, 'database/schema.sql'));
  db.file(path.join(HMS, 'database/seed.sql'));

  later(startServer('java', ['-jar', 'target/hms-backend-1.0.0-fat.jar'], {
    cwd: path.join(HMS, 'backend'), log: path.join(logs, 'backend.log'), env: { DB_NAME: 'hms_demo', HTTP_PORT: '8080' },
  }));
  await waitFor('http://localhost:8080/ready');
  db.file(path.join(__dirname, 'hms-demo.sql'));

  later(startServer('npm', ['run', 'dev'], { cwd: path.join(HMS, 'frontend'), log: path.join(logs, 'frontend.log') }));
  await waitFor(SITE);

  // HMS's own seed gives every demo account the documented development password.
  const seedPassword = fs.readFileSync(path.join(HMS, 'README.md'), 'utf8').match(/demo users, password (\S+)/)[1];
  await recordClip('hospital', async ({ p, load, move, go, wait }) => {
    await load(async () => {
      await p.goto(SITE, { waitUntil: 'networkidle' });
      await p.getByLabel(/email/i).first().fill('admin@hms.local');
      await p.getByLabel(/password/i).first().fill(seedPassword);
      await p.keyboard.press('Enter');
      await p.waitForURL(u => !/login/.test(u.toString()));
      await wait(5000);
      const close = p.locator('.v-snackbar button').first();
      if (await close.isVisible().catch(() => false)) await close.click();
      await wait(1500);
    });
    await p.mouse.move(700, 200); await wait(900);
    await move(p.getByText('Patient statistics').first()); await wait(1300);
    await p.mouse.wheel(0, 380); await wait(1500);
    await p.mouse.wheel(0, -380); await wait(500);
    await go('Patients'); await wait(1800);
    await go('Admissions'); await wait(1600);
    await go('Specimen Tracking'); await wait(1700);
    await go('Medications'); await wait(1700);
    await go('Payments'); await wait(1900);
  });
}).catch(e => { console.error(e.message, '\nServer logs:', logs); process.exitCode = 1; });
