// Acknowledgement time for submitted answers, by class size.
//   node verification/load.cjs <students> [paced|timed|burst] [items] [MiB of earlier records] > out.json
// paced: every student waits 2 to 6 s between answers.
// timed: the same, and every student also reports question time each 3 s, as the client does for timed questions.
// burst: all students submit each item at the same moment.
// The server and the simulated students share one computer, so this excludes network delay.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const h = require('./harness.cjs');
const n = Number(process.argv[2] || 30), mode = process.argv[3] || 'paced', items = Number(process.argv[4] || 10), pastMiB = Number(process.argv[5] || 0);

(async () => {
  const dir = h.tempDir('load'), port = await h.freePort(), url = 'http://127.0.0.1:' + port;
  let child;
  try {
    await h.fixture(dir, { students: n, items, pastMiB });
    const file = path.join(dir, 'nextquiz.db'), startBytes = fs.statSync(file).size;
    child = await h.startServer(dir, port);
    const teacher = await h.connect(url, await h.login(url, 'teacher@example.invalid'));
    await h.ask(teacher, 'room:join', { sessionId: 'session' });
    let notices = 0;
    teacher.on('student:answered', () => notices++);
    const students = [];
    for (let i = 1; i <= n; i++) {
      const socket = await h.connect(url, await h.login(url, `s${i}@example.invalid`));
      const r = await h.ask(socket, 'student:join-session', { sessionCode: 'ABC123' });
      students.push({ socket, order: r.questions.map(q => q.id) });
    }
    const times = [];
    let failed = 0;
    const submit = async (s, k) => {
      const t = performance.now();
      try {
        await h.ask(s.socket, 'student:submit-answer', { questionId: s.order[k], answer: h.correct(+s.order[k].slice(1)) });
        times.push(performance.now() - t);
      } catch { failed++; }
      if (k + 1 < items) await h.ask(s.socket, 'student:navigate', { questionIndex: k + 1, timeSpentOnCurrentQuestion: 4 });
    };
    const began = performance.now();
    if (mode === 'burst') {
      for (let k = 0; k < items; k++) await Promise.all(students.map(s => submit(s, k)));
    } else {
      await Promise.all(students.map(async s => {
        let k = 0, spent = 0;
        const clock = mode === 'timed' && setInterval(() => s.socket.emit('student:sync-question-time', { questionId: s.order[k], timeSpent: spent += 3 }), 3000);
        for (; k < items; k++, spent = 0) { await h.wait(h.between(2000, 6000)); await submit(s, k); if (k + 1 === items) break; }
        clearInterval(clock);
      }));
    }
    const seconds = (performance.now() - began) / 1000;
    const scores = await Promise.all(students.map(async s => {
      await h.ask(s.socket, 'student:finish-quiz', {});
      return (await h.ask(s.socket, 'student:sync-state', {})).state.score;
    }));
    await h.wait(300);
    times.sort((a, b) => a - b);
    const ms = p => Math.round(h.percentile(times, p) * 10) / 10;
    console.log(JSON.stringify({ ...h.environment(), disk: process.env.DISK, mode, students: n, items, submitted: n * items, acknowledged: times.length, failed,
      teacherNotices: notices, fullScores: scores.filter(x => x === 100).length, seconds: Math.round(seconds * 10) / 10,
      ackMs: { p50: ms(50), p95: ms(95), p99: ms(99), max: ms(100) },
      databaseKiB: [startBytes, fs.statSync(file).size].map(b => Math.round(b / 1024)) }, null, 1));
    students.forEach(s => s.socket.disconnect());
    teacher.disconnect();
  } finally {
    if (child) await h.kill(child);
    h.remove(dir);
  }
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
