// Switches Chrome tabs during a quiz and counts what the teacher's connection receives.
//   npm run build:client
//   node verification/visibility.cjs [switches] > out.json
// Chrome is started directly because Playwright normally keeps every page marked as visible.
'use strict';
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const h = require('./harness.cjs');
const n = Number(process.argv[2] || 20);

(async () => {
  const dir = h.tempDir('visibility'), profile = h.tempDir('profile'), port = await h.freePort(), url = 'http://127.0.0.1:' + port;
  let server, chrome, browser;
  try {
    await h.fixture(dir, { students: 1, items: 5 });
    server = await h.startServer(dir, port);
    const teacher = await h.connect(url, await h.login(url, 'teacher@example.invalid'));
    await h.ask(teacher, 'room:join', { sessionId: 'session' });
    const seen = [];
    teacher.on('student:attention', e => seen.push({ state: e.state, count: e.tabSwitchCount, at: Date.now(), sent: e.timestamp }));

    chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      ['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--user-data-dir=' + profile, 'about:blank']);
    const endpoint = await new Promise((resolve, reject) => {
      chrome.once('error', reject);
      chrome.stderr.on('data', d => { const m = /ws:\/\/\S+/.exec(d); if (m) resolve(m[0]); });
    });
    browser = await chromium.connectOverCDP(endpoint, { noDefaults: true });
    const context = browser.contexts()[0], page = await context.newPage();
    await page.goto(url);
    await page.fill('#email', 's1@example.invalid');
    await page.fill('#password', 'synthetic-only');
    await page.click('.login-form button[type=submit]');
    await page.fill('.code-input', 'ABC123');
    await page.click('.join-btn');
    await page.locator('.question-text').waitFor();
    const other = await context.newPage();
    await page.bringToFront();
    await h.wait(500);
    seen.length = 0;
    for (let i = 0; i < n; i++) {
      await other.bringToFront(); await h.wait(500);
      await page.bringToFront(); await h.wait(500);
    }
    const away = seen.filter(e => e.state === 'away'), back = seen.filter(e => e.state === 'back');
    const delay = seen.map(e => e.at - e.sent).sort((a, b) => a - b);
    console.log(JSON.stringify({ ...h.environment(), chrome: browser.version(), switches: n, away: away.length, back: back.length,
      countsRiseByOne: away.every((e, i) => i === 0 || e.count === away[i - 1].count + 1),
      noticeMs: { p50: h.percentile(delay, 50), max: delay.at(-1) } }, null, 1));
    teacher.disconnect();
  } finally {
    await browser?.close().catch(() => {});
    if (chrome) await h.kill(chrome);
    if (server) await h.kill(server);
    await h.wait(1500);
    for (const d of [dir, profile]) try { h.remove(d); } catch { /* Chrome can hold the profile briefly */ }
  }
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
