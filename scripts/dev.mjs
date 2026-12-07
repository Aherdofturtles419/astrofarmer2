// `npm run dev`: start the Vite dev server and open the game in its own window whose
// inside is exactly 360×780 CSS pixels, the size of a Samsung Galaxy S23 in portrait.
//
// Keys in this terminal: p = open the phone window again, o = open in your normal browser,
// r = restart the server, q = quit.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

const PHONE = { width: 360, height: 780 };
const DEBUG_PORT = 9222;

function findBrowser() {
  const env = process.env;
  const pf = env.ProgramFiles ?? 'C:\\Program Files';
  const pf86 = env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  const candidates = [
    env.PHONE_BROWSER,
    join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ];
  return candidates.find((p) => p && existsSync(p));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Talk to the window over the Chrome DevTools Protocol (the same thing VS Code's debugger uses). */
async function devtools(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(String(event.data));
    const done = pending.get(msg.id);
    if (done) {
      pending.delete(msg.id);
      done(msg);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      id += 1;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  return { send, close: () => ws.close() };
}

/**
 * The page resizes its own window to 360×780 inside. Check that it worked and, if not,
 * resize the window from here. Prints the result so you can see it in the terminal.
 */
async function checkWindowSize() {
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    await sleep(250);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      const targets = await res.json();
      page = targets.find((t) => t.type === 'page' && t.url.includes('window=phone'));
    } catch {
      // The browser is still starting.
    }
  }
  if (!page) return;
  await sleep(1800);
  const cdp = await devtools(page.webSocketDebuggerUrl);
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await cdp.send('Runtime.evaluate', {
        expression: 'JSON.stringify([innerWidth, innerHeight, devicePixelRatio])',
        returnByValue: true,
      });
      const [w, h, dpr] = JSON.parse(res.result.result.value);
      if (w === PHONE.width && h === PHONE.height) {
        console.log(`[astrofarmer] phone window inside is ${w}x${h} CSS px (screen scale ${dpr}x)`);
        return;
      }
      const win = await cdp.send('Browser.getWindowForTarget');
      const { windowId, bounds } = win.result;
      await cdp.send('Browser.setWindowBounds', {
        windowId,
        bounds: { width: bounds.width + PHONE.width - w, height: bounds.height + PHONE.height - h },
      });
      await sleep(400);
    }
    console.log('[astrofarmer] could not make the window exactly 360x780; the game adapts to its size anyway');
  } finally {
    cdp.close();
  }
}

const browsers = new Set();

function openPhoneWindow(url) {
  const exe = findBrowser();
  if (!exe) {
    console.log(`[astrofarmer] Chrome / Edge not found. Open ${url} in a browser yourself.`);
    return;
  }
  // A separate browser profile, so this window doesn't mix with your normal browsing.
  const profile = join(tmpdir(), 'astrofarmer-phone-window');
  mkdirSync(profile, { recursive: true });
  const proc = spawn(
    exe,
    [
      `--app=${url}`,
      `--user-data-dir=${profile}`,
      `--window-size=${PHONE.width + 16},${PHONE.height + 40}`,
      '--window-position=80,20',
      `--remote-debugging-port=${DEBUG_PORT}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-features=Translate',
    ],
    { stdio: 'ignore' },
  );
  proc.on('error', (err) => console.log(`[astrofarmer] could not start the browser: ${err.message}`));
  proc.on('exit', () => browsers.delete(proc));
  browsers.add(proc);
  checkWindowSize().catch(() => undefined);
}

console.log('[astrofarmer] starting the dev server...');
const server = await createServer();
await server.listen();
server.printUrls();
const local = server.resolvedUrls?.local[0] ?? 'http://localhost:5173/';
const phoneUrl = `${local}?window=phone`;
openPhoneWindow(phoneUrl);
console.log(`[astrofarmer] ready at ${phoneUrl}`);

server.bindCLIShortcuts({
  print: true,
  customShortcuts: [
    { key: 'p', description: 'open the phone-sized game window', action: () => openPhoneWindow(phoneUrl) },
  ],
});

const closeBrowser = () => {
  for (const proc of browsers) proc.kill();
};
process.on('exit', closeBrowser);
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    closeBrowser();
    await server.close();
    process.exit(0);
  });
}
