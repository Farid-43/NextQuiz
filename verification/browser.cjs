// Drives the built student client in Chrome against the real server through interruptions.
//   npm run build:client
//   node verification/browser.cjs [runs] [part of a scenario name] > out.json
// Scenarios that start with 'limit:' record known limits and run only when named.
// Needs Playwright (npm install --no-save playwright) and Google Chrome. Synthetic accounts only.
'use strict';
const { execFileSync } = require('node:child_process');
const net = require('node:net'), path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const h = require('./harness.cjs');
const runs = Number(process.argv[2] || 1), LIMIT = 1800;

// A TCP relay stands in for the network cable. cut() drops every connection and refuses new ones.
async function relay(target) {
  const open = new Set();
  let up = true;
  const s = net.createServer(a => {
    if (!up) return a.destroy();
    const b = net.connect(target, '127.0.0.1');
    for (const x of [a, b]) { open.add(x); x.on('error', () => {}); x.on('close', () => { open.delete(x); a.destroy(); b.destroy(); }); }
    a.pipe(b).pipe(a);
  });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  return { url: 'http://127.0.0.1:' + s.address().port, cut() { up = false; for (const x of open) x.destroy(); },
    restore() { up = true; }, close: () => new Promise(r => { for (const x of open) x.destroy(); s.close(r); }) };
}

// How many Chrome processes still use a profile folder.
const helpers = profile => {
  const name = path.basename(profile);
  const out = process.platform === 'win32'
    ? execFileSync('powershell', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${name}*' }).Count`])
    : execFileSync('sh', ['-c', `ps ax -o command | grep -c '[u]ser-data-dir=.*${name}' || true`]);
  return Number(String(out).trim());
};

const scenarios = {
  'tab closed after saving': async t => { await t.choose(); await t.saved(); await t.page.close(); await t.enter(); },
  'other computer after saving': async t => { await t.choose(); await t.saved(); await t.context.close(); await t.browser(); await t.enter(); },
  'link lost, tab kept open': async t => { await t.cut(); await t.choose(); await t.unsaved(); t.link.restore(); await t.saved(); },
  'link lost, tab closed': async t => { await t.cut(); await t.choose(); await t.unsaved(); await t.page.close(); t.link.restore(); await t.enter(); },
  'link lost, browser crashed': async t => { await t.cut(); await t.choose(); await t.unsaved(); await t.crash(); t.link.restore(); await t.browser(t.profile); await t.enter(); },
  'server killed and restarted': async t => {
    await h.kill(t.child); await t.offline(); await t.choose(); await h.wait(1000);
    t.child = await h.startServer(t.dir, t.port); await t.enter(); },
  'link lost, newer answer on another computer': async t => {
    await t.cut(); await t.choose(1); await t.unsaved(); const first = t.profile; await t.context.close(); t.link.restore();
    await t.browser(); await t.enter(); await t.choose(2); await t.saved('C'); await t.context.close();
    await t.browser(first); await t.enter(); },
};

// Known limits. Run them with: node verification/browser.cjs 5 limit
const limits = {
  'limit: typed answer, Next not clicked, tab closed': async t => { await t.type('second'); await h.wait(2500); await t.page.close(); await t.enter(); },
};
const typed = {
  'typed answer, link lost, tab closed after Next': async t => { await t.cut(); await t.type('second'); await t.next(3); await h.wait(1500);
    assert.deepEqual(await t.answers(), ['first']); await t.page.close(); t.link.restore(); await t.enter(); },
};

async function run(name, act) {
  const t = { dir: h.tempDir('ui'), port: await h.freePort(), profiles: [] };
  try {
    const short = name.includes('typed');
    await h.fixture(t.dir, { students: 1, items: 5, settings: { timeLimit: LIMIT }, type: short ? 'short_answer' : 'multiple_choice' });
    t.child = await h.startServer(t.dir, t.port);
    t.link = await relay(t.port);
    const direct = 'http://127.0.0.1:' + t.port;
    // Reads the stored attempt through the teacher's results route, never through the student's connection.
    const teacher = async route => (await fetch(direct + '/api/quiz/session/session' + route,
      { headers: { authorization: 'Bearer ' + await h.login(direct, 'teacher@example.invalid') } })).json();
    const answers = async () => (await teacher('/results')).students[0].answers.map(a => a.student_answer).filter(Boolean).sort();
    t.answers = answers;
    t.browser = async profile => {
      t.profile = profile || h.tempDir('profile');
      if (!profile) t.profiles.push(t.profile);
      t.context = await chromium.launchPersistentContext(t.profile, { channel: 'chrome', headless: true });
      await t.context.route(u => !u.href.startsWith(t.link.url), r => r.abort());
      t.version = t.context.browser()?.version() ?? t.version;
    };
    t.enter = async () => {
      t.page = !t.page || t.page.isClosed() ? await t.context.newPage() : t.page;
      t.page.setDefaultTimeout(20000);
      await t.page.goto(t.link.url);
      // Do what a student would do with whichever page is showing. After a server restart the
      // lobby can appear for a moment before the app finds that the old login has expired.
      const shown = q => t.page.locator(q).first().isVisible();
      const quick = { timeout: 2000 };
      for (const from = Date.now(); !(await shown('.question-text')); await h.wait(300)) {
        if (Date.now() - from > 40000) throw Error('Could not rejoin: ' + await t.page.locator('body').innerText());
        try {
          if (await shown('#email')) {
            await t.page.fill('#email', 's1@example.invalid', quick);
            await t.page.fill('#password', 'synthetic-only', quick);
            await t.page.click('.login-form button[type=submit]', quick);
            await t.page.locator('.code-input').waitFor(quick);
          } else if (await shown('.code-input')) {
            await t.page.fill('.code-input', 'ABC123', quick);
            await t.page.click('.join-btn', quick);
            await t.page.locator('.question-text').waitFor(quick);
          }
        } catch (e) { if (e.name !== 'TimeoutError') throw e; }
      }
    };
    t.choose = async (n = 1) => { await t.page.locator('.option').nth(n).click(); await t.page.locator('.option.selected', { hasText: ['Option one', 'Option two', 'Option three'][n] }).waitFor(); };
    t.type = text => t.page.locator('textarea').fill(text);
    t.next = async n => { await t.page.click('.nav-btn.next'); await t.page.locator('.question-position', { hasText: `Question ${n} of 5` }).waitFor(); };
    t.offline = () => t.page.getByText(/Disconnected from server|Reconnecting|You're offline/i).first().waitFor();
    t.cut = async () => { t.link.cut(); await t.offline(); };
    t.saved = async (x = 'B') => { for (let i = 0; i < 100; i++) { if ((await answers()).includes(x)) return; await h.wait(100); } throw Error(x + ' not stored'); };
    t.unsaved = async () => { await h.wait(1500); assert.deepEqual(await answers(), ['A']); };
    t.crash = async () => {
      const gone = new Promise(r => t.context.once('close', r));
      const cdp = await t.context.newCDPSession(t.page);
      cdp.send('Browser.crash').catch(() => {});
      await gone;
      // Chrome's helper processes can outlive the crash briefly and still hold the profile.
      // A person cannot reopen the browser that fast, so wait until they are gone.
      const from = Date.now();
      while (helpers(t.profile)) { if (Date.now() - from > 30000) throw Error('Chrome did not exit'); await h.wait(250); }
      t.exitMs = Date.now() - from;
    };

    await t.browser();
    await t.enter();
    const texts = [await t.page.locator('.question-text').innerText()];
    if (short) await t.type('first'); else await t.choose(0);
    await t.next(2);
    texts.push(await t.page.locator('.question-text').innerText());
    await act(t);
    await h.wait(2500);

    const [position, item, clock] = [await t.page.locator('.question-position').innerText(),
      await t.page.locator('.question-text').innerText(), await t.page.locator('.timer-value').first().innerText()];
    const { session } = await teacher('');
    const shown = clock.split(':').reduce((a, x) => a * 60 + Number(x), 0);
    const due = LIMIT - (Date.now() - session.started_at) / 1000;
    return { scenario: name, stored: await answers(), position, sameItem: item === texts[1],
      selected: await t.page.locator('.option.selected .option-letter').allTextContents(),
      count: await t.page.locator('.progress-text').innerText(), clockErrorSeconds: Math.round((shown - due) * 10) / 10, chrome: t.version, ...(t.exitMs === undefined ? {} : { exitMs: t.exitMs }) };
  } finally {
    await t.context?.close().catch(() => {});
    await t.link?.close();
    if (t.child) await h.kill(t.child);
    [t.dir, ...t.profiles].forEach(d => { try { h.remove(d); } catch { /* Chrome can hold the profile briefly */ } });
  }
}
(async () => {
  const only = process.argv[3], results = [];
  for (let i = 0; i < runs; i++)
    for (const [name, act] of Object.entries({ ...scenarios, ...typed, ...limits }))
      if (only ? name.includes(only) : !(name in limits)) results.push(await run(name, act));
  console.log(JSON.stringify({ ...h.environment(), playwright: require('playwright/package.json').version, results }, null, 1));
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
