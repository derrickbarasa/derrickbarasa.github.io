// Shared plumbing for recording demo clips from local, throwaway installs of my systems
// (record-sms.js, record-hospital.js): a scratch database, the app's servers, the recording and the encode.
const { chromium } = require('playwright');
const ffmpeg = require('ffmpeg-static');
const { execFileSync, spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Reads KEY=value pairs from a project's .env without printing them.
function readEnv(file) {
  const env = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return env;
}

function findPsql() {
  const root = 'C:/Program Files/PostgreSQL';
  const v = fs.existsSync(root) && fs.readdirSync(root).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
  if (!v) throw new Error('PostgreSQL not found under ' + root);
  return path.join(root, v, 'bin', 'psql.exe');
}

// A scratch database: dropped and recreated on start, dropped again by drop().
function scratchDb({ name, host = 'localhost', port = '5432', user = 'postgres', password }) {
  const psql = findPsql();
  const env = { ...process.env, PGPASSWORD: password, PGOPTIONS: '-c client_min_messages=warning' };
  const run = (db, args) => execFileSync(psql, ['-h', host, '-p', port, '-U', user, '-d', db, '-q', '-v', 'ON_ERROR_STOP=1', ...args], { env, stdio: ['ignore', 'pipe', 'inherit'] }).toString();
  run('postgres', ['-c', `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`]);
  run('postgres', ['-c', `CREATE DATABASE ${name}`]);
  return {
    file: f => run(name, ['-f', f]),
    sql: q => run(name, ['-At', '-c', q]),
    drop: () => run('postgres', ['-c', `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`]),
  };
}

// Starts a server and returns a stop() that ends it and anything it started.
function startServer(cmd, args, { cwd, env, log }) {
  const out = fs.openSync(log, 'w');
  const opts = { cwd, env: { ...process.env, ...env }, stdio: ['ignore', out, out] };
  // npm is a .cmd on Windows, so it needs a shell; the arguments here are fixed strings, never user input.
  const child = process.platform === 'win32' && cmd === 'npm'
    ? spawn([cmd, ...args].join(' '), { ...opts, shell: true })
    : spawn(cmd, args, opts);
  return () => {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill();
  };
}

async function waitFor(url, seconds = 90) {
  for (let i = 0; i < seconds * 2; i++) {
    try { if ((await fetch(url)).ok) return; } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error('Timed out waiting for ' + url);
}

// Playwright videos have no pointer, so draw one.
const cursor = `addEventListener('DOMContentLoaded',()=>{const c=document.createElement('div');c.style.cssText='position:fixed;z-index:2147483647;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(17,17,17,.55);border:2px solid #fff;pointer-events:none;left:-40px;top:-40px;transition:transform .12s';document.body.appendChild(c);addEventListener('mousemove',e=>{c.style.left=e.clientX+'px';c.style.top=e.clientY+'px'},true);addEventListener('mousedown',()=>c.style.transform='scale(.7)',true);addEventListener('mouseup',()=>c.style.transform='',true)})`;
// Dev servers show a Vue devtools button; keep it out of the clip.
const noDevtools = `addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='[id*="vue-devtools"],[class*="vue-devtools"]{display:none!important}';document.head.appendChild(s)})`;

// Records `script(helpers)` at 1280x720 and writes img/<name>.mp4 and img/<name>.webp.
// Anything wrapped in helpers.load() (sign-in, page loads) is cut from the clip.
async function recordClip(name, script) {
  const raw = fs.mkdtempSync(path.join(os.tmpdir(), name + '-rec-'));
  const browser = await chromium.launch({ channel: 'chrome' });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: raw, size: { width: 1280, height: 720 } } });
  await ctx.addInitScript(cursor);
  await ctx.addInitScript(noDevtools);
  const p = await ctx.newPage();
  const t0 = Date.now(), cuts = [];
  const t = () => (Date.now() - t0) / 1000;
  const settled = () => p.waitForFunction(() => !document.querySelector('.v-skeleton-loader, .v-progress-linear--active, .v-progress-circular'), null, { timeout: 15000 }).catch(() => {});
  const load = async fn => { const s = t(); await fn(); await p.waitForLoadState('networkidle'); await settled(); await p.waitForTimeout(900); cuts.push([s, t() - 0.3]); };
  const move = async (loc, steps = 25) => { await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps }); };
  const nav = label => p.locator('.v-navigation-drawer a', { hasText: label }).first();
  const go = async label => { await move(nav(label)); await p.waitForTimeout(250); await load(async () => { await nav(label).click(); await p.waitForTimeout(600); }); };
  await script({ p, load, move, go, wait: ms => p.waitForTimeout(ms) });
  const end = t();
  await ctx.close(); await browser.close();

  const video = path.join(raw, fs.readdirSync(raw).find(f => f.endsWith('.webm')));
  // The video starts a little after t0; shift the cuts by the difference.
  const probe = spawnSync(ffmpeg, ['-hide_banner', '-i', video], { encoding: 'utf8' }).stderr;
  const [, h, m, s] = probe.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const shift = end - (+h * 3600 + +m * 60 + +s);
  const keep = cuts.map(([, to], i) => [to - shift, cuts[i + 1] ? cuts[i + 1][0] - shift : null]);
  const parts = keep.map(([a, b], i) => `[0:v]trim=${Math.max(0, a).toFixed(2)}${b ? ':' + b.toFixed(2) : ''},setpts=PTS-STARTPTS[p${i}]`);
  const filter = `${parts.join(';')};${keep.map((_, i) => `[p${i}]`).join('')}concat=n=${keep.length}:v=1:a=0,fps=15,scale=800:450:flags=lanczos,format=yuv420p[v]`;
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', video, '-filter_complex', filter, '-map', '[v]',
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'veryslow', '-crf', '30', '-tune', 'stillimage', '-movflags', '+faststart', '-an', `img/${name}.mp4`]);
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-ss', '0.5', '-i', `img/${name}.mp4`, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '72', '-compression_level', '6', `img/${name}.webp`]);
  fs.rmSync(raw, { recursive: true, force: true });
  console.log(`img/${name}.mp4 ${(fs.statSync(`img/${name}.mp4`).size / 1024).toFixed(0)} KB`);
}

// Runs setup, recording and teardown; teardown always happens, even after a failure.
async function withTeardown(fn) {
  const undo = [];
  try { await fn(f => undo.unshift(f)); }
  finally { for (const f of undo) { try { f(); } catch (e) { console.error('cleanup:', e.message); } } }
}

module.exports = { readEnv, scratchDb, startServer, waitFor, recordClip, withTeardown };
