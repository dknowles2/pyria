#!/usr/bin/env node
// Recapture the gameplay and console screenshots that README.md and site/ use.
//
// `.agents/rules/docs-and-screenshots.md` asks for 1024x608 captures of four realm
// overworlds and the Builder Console, written byte-identical to assets/screenshots/
// and site/assets/. Doing that by hand means remembering five scenes and a viewport
// size, so it tended not to happen and the screenshots drifted behind the game.
//
// This drives the real game: it starts the local dev server on a throwaway database,
// seeds a fresh hero in the realm being captured, clicks Continue on the title screen
// and waits for the world to finish drawing. No new dependency: it talks to whichever
// Chrome is already installed over the DevTools protocol, using node's own WebSocket.
//
//   node scripts/capture-screenshots.mjs                      # all five
//   node scripts/capture-screenshots.mjs 64bit 32bit          # just these
//   node scripts/capture-screenshots.mjs --list
//   node scripts/capture-screenshots.mjs --keep-open 64bit    # leave Chrome up to look
//
// CHROME_PATH overrides which browser is used.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIRS = [path.join(ROOT, 'assets', 'screenshots'), path.join(ROOT, 'site', 'assets')];
const WIDTH = 1024;
const HEIGHT = 608;

// The scenes `.agents/rules/docs-and-screenshots.md` pins, in era order.
const TARGETS = [
  { key: '8bit', file: 'gameplay-8bit.png', realmId: 'realm-01-meadow', scene: 'Era 1 (8-Bit NES) - Whispering Meadow overworld' },
  { key: '16bit', file: 'gameplay-16bit.png', realmId: 'realm-16-01-shallows', scene: 'Era 2 (16-Bit SNES) - Coral Shallows overworld' },
  { key: '32bit', file: 'gameplay-32bit-iso.png', realmId: 'realm-32-01-highlands', scene: 'Era 3 (32-Bit Isometric 2.5D) - Blockstone Highlands overworld' },
  { key: '64bit', file: 'gameplay-64bit-n64.png', realmId: 'realm-64-01-valley', scene: 'Era 4 (64-Bit N64 3D) - Polygon Valley overworld' },
  { key: 'builder', file: 'builder-console.png', builder: true, scene: 'Builder Console - Story & Trials tab, Era 1 Realm 1' },
];

const CHROMES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

function findChrome() {
  for (const p of CHROMES) {
    try {
      fs.accessSync(p, fs.constants.X_OK);
      return p;
    } catch {
      /* keep looking */
    }
  }
  throw new Error(
    `No Chrome found. Looked in:\n  ${CHROMES.join('\n  ')}\nSet CHROME_PATH to the browser to use.`
  );
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(label, fn, { timeout = 30000, every = 150 } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  for (;;) {
    try {
      last = await fn();
      if (last) return last;
    } catch (err) {
      last = err.message;
    }
    if (Date.now() > deadline) {
      throw new Error(`Timed out after ${timeout}ms waiting for ${label}` + (last ? ` (last: ${last})` : ''));
    }
    await sleep(every);
  }
}

// ---- the local dev server ----

async function startServer() {
  const port = await freePort();
  const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyria-shots-'));
  const proc = spawn(
    'python3',
    ['server/app.py', '--host', '127.0.0.1', '--port', String(port), '--dev',
     '--db', path.join(dbDir, 'capture.sqlite3')],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let log = '';
  proc.stdout.on('data', (d) => { log += d; });
  proc.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  await until('the dev server to come up', async () => {
    if (proc.exitCode !== null) throw new Error(`server exited (${proc.exitCode}):\n${log}`);
    const res = await fetch(`${base}/api/health`).catch(() => null);
    return res?.ok;
  });
  return {
    base,
    stop() {
      proc.kill('SIGTERM');
      fs.rmSync(dbDir, { recursive: true, force: true });
    },
  };
}

// ---- Chrome, over the DevTools protocol ----

class Chrome {
  #ws;
  #next = 1;
  #pending = new Map();

  constructor(ws, proc, profileDir) {
    this.#ws = ws;
    this.proc = proc;
    this.profileDir = profileDir;
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.#pending.has(msg.id)) {
        const { resolve, reject } = this.#pending.get(msg.id);
        this.#pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${JSON.stringify(msg.error.data ?? '')})`));
        else resolve(msg.result);
      }
    });
  }

  static async launch({ headless = true } = {}) {
    const bin = findChrome();
    const port = await freePort();
    const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyria-chrome-'));
    const args = [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profileDir}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--hide-scrollbars',
      '--mute-audio',
      '--force-device-scale-factor=1',
      // The 64-Bit era renders through WebGL, which needs a software rasteriser here
      // or the realm silently falls back to its flat 2D canvas and the shot is wrong.
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      'about:blank',
    ];
    if (headless) args.unshift('--headless=new');
    const proc = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d; });

    const version = await until('Chrome to open its debugging port', async () => {
      if (proc.exitCode !== null) throw new Error(`Chrome exited (${proc.exitCode}):\n${stderr}`);
      const res = await fetch(`http://127.0.0.1:${port}/json/version`).catch(() => null);
      return res?.ok ? res.json() : null;
    });

    const ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('Could not connect to Chrome')), { once: true });
    });
    return new Chrome(ws, proc, profileDir);
  }

  send(method, params = {}, sessionId) {
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      this.#ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  async newPage() {
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(this, sessionId, targetId);
    await page.init();
    return page;
  }

  async close({ keepOpen = false } = {}) {
    if (keepOpen) return;
    try { this.#ws.close(); } catch { /* already gone */ }
    const exited = new Promise((resolve) => this.proc.once('exit', resolve));
    this.proc.kill('SIGTERM');
    // Chrome is still flushing its profile, so removing it immediately fails with ENOTEMPTY.
    await Promise.race([exited, sleep(5000)]);
    fs.rmSync(this.profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

class Page {
  constructor(chrome, sessionId, targetId) {
    this.chrome = chrome;
    this.sessionId = sessionId;
    this.targetId = targetId;
  }

  send(method, params) {
    return this.chrome.send(method, params, this.sessionId);
  }

  async init() {
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    // Pin the viewport so the capture is exactly 1024x608 whatever the window did.
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false,
    });
  }

  async goto(url) {
    await this.send('Page.navigate', { url });
    await until(`${url} to finish loading`, async () => await this.eval('document.readyState === "complete"'));
  }

  async eval(expression) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise: true,
    });
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    }
    return result.value;
  }

  waitFor(label, expression, opts) {
    return until(label, async () => await this.eval(expression), opts);
  }

  async screenshot(file) {
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: false,
    });
    const png = Buffer.from(data, 'base64');
    for (const dir of OUT_DIRS) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, file), png);
    }
    return png.length;
  }
}

// ---- the scenes ----

async function seedHero(base, realmId) {
  const era = realmId.startsWith('realm-16-') ? ['era-02-16bit', '16bit']
    : realmId.startsWith('realm-32-') ? ['era-03-32bit', '32bit']
      : realmId.startsWith('realm-64-') ? ['era-04-64bit', '64bit']
        : ['era-01-8bit', '8bit'];
  const res = await fetch(`${base}/api/saves`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      heroName: 'Rowan',
      realmId,
      eraId: era[0],
      visualEra: era[1],
      // A new hero arriving in Whispering Meadow is shown the prologue, which would be
      // what got captured instead of the overworld (web/js/main.js, enterOverworld).
      seenCutscenes: ['opening'],
    }),
  });
  if (!res.ok) throw new Error(`Could not seed a hero in ${realmId}: ${res.status} ${await res.text()}`);
  return (await res.json()).save;
}

async function captureGameplay(page, base, target) {
  await seedHero(base, target.realmId);
  await page.goto(`${base}/`);
  await page.waitFor('the hero list on the title screen', '!!document.querySelector(".save-card .btn-card-continue")');
  await page.eval('document.querySelector(".save-card .btn-card-continue").click(), true');
  await page.waitFor('the overworld to open', '!!document.querySelector("#screen-game.active")');
  await page.waitFor(
    `the hero to arrive in ${target.realmId}`,
    `document.querySelector("#hud-admin-realm-jump")?.value === ${JSON.stringify(target.realmId)}`
  );
  // The world canvas is sized on its first frame, so a drawn canvas means the realm rendered.
  await page.waitFor('the world to draw', 'document.querySelector("#world-canvas")?.width > 0');
  await page.waitFor('toasts to fade out', '!document.querySelector("#toast-container")?.childElementCount');
  // A cutscene covers the whole screen while the world happily renders behind it, so every
  // other wait here passes and the shot is of the cutscene. Refuse rather than capture it.
  if (await page.eval('!!document.querySelector(".cutscene-overlay")')) {
    throw new Error('a cutscene is covering the overworld; the hero needs it marked seen');
  }
  // Settle: a couple of animation frames of water, torches and the follow camera.
  await sleep(1500);
}

async function captureBuilder(page, base) {
  await page.goto(`${base}/builder`);
  await page.waitFor('the Builder Console to load', 'document.readyState === "complete"');
  await page.eval(`
    (() => {
      const tab = [...document.querySelectorAll('button, a, [role=tab]')]
        .find((el) => /story\\s*&?\\s*trials/i.test(el.textContent || ''));
      if (tab) tab.click();
      return true;
    })()
  `);
  await sleep(1500);
}

// ---- main ----

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--list')) {
    for (const t of TARGETS) console.log(`${t.key.padEnd(8)} ${t.file.padEnd(24)} ${t.scene}`);
    return;
  }
  const keepOpen = argv.includes('--keep-open');
  const keys = argv.filter((a) => !a.startsWith('--'));
  const chosen = keys.length ? TARGETS.filter((t) => keys.includes(t.key)) : TARGETS;
  const unknown = keys.filter((k) => !TARGETS.some((t) => t.key === k));
  if (unknown.length) {
    throw new Error(`Unknown screenshot(s): ${unknown.join(', ')}. Try --list.`);
  }

  console.log(`Capturing ${chosen.length} screenshot(s) at ${WIDTH}x${HEIGHT}`);
  const server = await startServer();
  console.log(`  dev server  ${server.base}`);
  const chrome = await Chrome.launch({ headless: !keepOpen });
  console.log(`  browser     ${findChrome()}`);

  let failures = 0;
  try {
    for (const target of chosen) {
      const page = await chrome.newPage();
      try {
        if (target.builder) await captureBuilder(page, server.base);
        else await captureGameplay(page, server.base, target);
        const bytes = await page.screenshot(target.file);
        console.log(`  ✓ ${target.file.padEnd(24)} ${(bytes / 1024).toFixed(0)} KB  ${target.scene}`);
      } catch (err) {
        failures += 1;
        console.error(`  ✗ ${target.file.padEnd(24)} ${err.message}`);
      } finally {
        if (!keepOpen) await chrome.send('Target.closeTarget', { targetId: page.targetId }).catch(() => {});
      }
    }
  } finally {
    await chrome.close({ keepOpen });
    if (!keepOpen) server.stop();
  }

  if (failures) {
    console.error(`\n${failures} screenshot(s) failed.`);
    process.exitCode = 1;
    return;
  }
  console.log(`\nWritten to ${OUT_DIRS.map((d) => path.relative(ROOT, d)).join(' and ')}.`);
  console.log('Look at every PNG before committing: the rules ask for a visual check.');
  if (keepOpen) console.log('Chrome and the dev server are still running; stop them yourself.');
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
