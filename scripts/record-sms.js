// Records the School Management System demo into img/sms.mp4 and img/sms.webp from a throwaway local install:
// a scratch sms_demo database (dropped afterwards), the backend on 8891 and the frontend on 5190.
// Needs Google Chrome, PostgreSQL, Java, the built backend jar and the SMS repo at SMS_DIR (default below).
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readEnv, scratchDb, startServer, waitFor, recordClip, withTeardown } = require('./demo-kit');

const SMS = process.env.SMS_DIR || 'C:/Users/USER/Desktop/SMS';
const SITE = 'http://127.0.0.1:5190';
const EMAIL = 'principal@demo.invalid';
const logs = fs.mkdtempSync(path.join(os.tmpdir(), 'sms-demo-'));

withTeardown(async later => {
  const env = readEnv(path.join(SMS, 'backend/.env'));
  const db = scratchDb({ name: 'sms_demo', host: env.DATABASE_IP, port: env.DATABASE_PORT, user: env.DATABASE_USERNAME, password: env.DATABASE_PASSWORD });
  later(db.drop);
  for (const f of fs.readdirSync(path.join(SMS, 'database/migrations')).filter(f => f.endsWith('.sql')).sort()) {
    db.file(path.join(SMS, 'database/migrations', f));
  }

  // A fresh principal password for this run only; the database is dropped afterwards.
  const password = crypto.randomBytes(18).toString('base64url') + 'Aa1!';
  later(startServer('java', ['-jar', 'target/school-mgmt-backend-fat.jar'], {
    cwd: path.join(SMS, 'backend'), log: path.join(logs, 'backend.log'),
    env: {
      DATABASE_NAME: 'sms_demo', HTTP_PORT: '8891', PRINCIPAL_EMAIL: EMAIL, PRINCIPAL_PASSWORD: password,
      SUPER_ADMIN_EMAIL: '', SUPER_ADMIN_PASSWORD: '', AUTH_OTP_ENABLED: 'false', AUTH_TOTP_ENABLED: 'false', AUTH_RATE_LIMIT: '1000',
      ZEPTOMAIL_API_URL: 'http://127.0.0.1:9/email', ZEPTOMAIL_API_TOKEN: 'throwaway', MPESA_CONSUMER_KEY: ' ',
    },
  }));
  await waitFor('http://127.0.0.1:8891/health');
  db.file(path.join(__dirname, 'sms-demo-seed.sql'));
  db.sql(`UPDATE users SET must_change_password = false WHERE email = '${EMAIL}'`);

  later(startServer('npm', ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '5190', '--strictPort'], {
    cwd: path.join(SMS, 'frontend'), log: path.join(logs, 'frontend.log'), env: { VITE_API_PROXY: 'http://127.0.0.1:8891' },
  }));
  await waitFor(SITE);

  await recordClip('sms', async ({ p, load, move, go, wait }) => {
    await p.addInitScript(() => { try { localStorage.setItem('sms.live', 'off'); } catch {} });
    await load(async () => {
      await p.goto(SITE, { waitUntil: 'networkidle' });
      await p.getByLabel(/email/i).first().fill(EMAIL);
      await p.getByLabel(/password/i).first().fill(password);
      await p.keyboard.press('Enter');
      await p.getByText(/^Good (morning|afternoon|evening)/).first().waitFor();
    });
    await p.mouse.move(700, 160); await wait(900);
    await move(p.getByText('Fee collection').first()); await wait(1300);
    await p.mouse.wheel(0, 300); await wait(1300);
    await p.mouse.wheel(0, -300); await wait(500);
    await go('Students'); await wait(1800);
    await go('Fees & finance'); await wait(1800);
    await go('Attendance'); await wait(1600);
    await go('Exams & Results'); await wait(1600);
    await go('Settings'); await wait(600);
    const modules = p.getByText('School modules', { exact: true }).first();
    await move(modules); await wait(300); await modules.click(); await wait(1200);
    await p.mouse.wheel(0, 320); await wait(2600);
  });
}).catch(e => { console.error(e.message, '\nServer logs:', logs); process.exitCode = 1; });
