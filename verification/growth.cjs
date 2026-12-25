// Database growth for one quiz, before and after the old events are removed at start-up.
//   node verification/growth.cjs [students] [items] > out.json
'use strict';
const fs = require('node:fs'), path = require('node:path');
const h = require('./harness.cjs');
const { server } = h;
const students = Number(process.argv[2] || 30), items = Number(process.argv[3] || 10);

(async () => {
  const dir = h.tempDir('growth'), log = console.log;
  try {
    await h.fixture(dir, { students, items });
    console.log = () => {};
    const db = server('./src/db'), state = server('./src/services/state-manager'), recovery = server('./src/db/recovery');
    await db.initDatabase();
    const kiB = () => Math.round(fs.statSync(path.join(dir, 'nextquiz.db')).size / 1024);
    const empty = kiB();
    for (let id = 2; id <= students + 1; id++) {
      const { question_order: order } = state.createStudentState('session', id);
      order.forEach((q, k) => {
        state.submitAnswer('session', id, q, h.correct(+q.slice(1)), { device: 'browser-' + id });
        if (k + 1 < items) state.navigateQuestion('session', id, k + 1, { timeSpentOnCurrentQuestion: 4 });
      });
      state.finishQuiz('session', id);
    }
    const afterQuiz = kiB();
    db.run('UPDATE event_log SET created_at = created_at - ?', [8 * 24 * 60 * 60 * 1000]);
    const removed = recovery.cleanupOldEvents();
    const afterCleanup = kiB();
    db.closeDatabase();
    log(JSON.stringify({ students, items, removed, databaseKiB: { empty, afterQuiz, afterCleanup } }, null, 1));
  } finally { console.log = log; h.remove(dir); }
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
