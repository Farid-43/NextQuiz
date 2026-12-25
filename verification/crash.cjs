// Kills the server process at a random moment while a class is answering, restarts it on the
// same data directory and compares every acknowledged answer with what each student gets back.
//   node verification/crash.cjs [trials] [students] > out.json
'use strict';
const h = require('./harness.cjs');
const trials = Number(process.argv[2] || 5), n = Number(process.argv[3] || 30), items = 10;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function trial() {
  const dir = h.tempDir('crash'), port = await h.freePort(), url = 'http://127.0.0.1:' + port;
  let child;
  const enter = async s => {
    s.socket = await h.connect(url, await h.login(url, s.email));
    return h.ask(s.socket, 'student:join-session', { sessionCode: 'ABC123' });
  };
  try {
    await h.fixture(dir, { students: n, items });
    child = await h.startServer(dir, port);
    const students = [];
    for (let i = 1; i <= n; i++) {
      const s = { email: `s${i}@example.invalid`, acked: {}, sent: {}, at: 0 };
      s.order = (await enter(s)).questions.map(q => q.id);
      students.push(s);
    }
    let down = false;
    const work = students.map(async s => {
      try {
        for (let k = 0; k < items && !down; k++) {
          s.at = k;
          const q = s.order[k];
          // Three in ten answers are first chosen wrongly and then changed.
          const choices = Math.random() < 0.3 ? ['D', h.correct(+q.slice(1))] : [h.correct(+q.slice(1))];
          for (const answer of choices) {
            await h.wait(h.between(100, 700));
            if (down) return;
            s.sent[q] = answer;
            await h.ask(s.socket, 'student:submit-answer', { questionId: q, answer }, 1500);
            s.acked[q] = answer;
          }
          if (k + 1 < items) await h.ask(s.socket, 'student:navigate', { questionIndex: k + 1, timeSpentOnCurrentQuestion: 5 }, 1500);
        }
      } catch (e) { if (!down) s.error = e.message; }
    });
    await h.wait(h.between(1000, 4500));
    down = true;
    await h.kill(child);
    await Promise.all(work);
    students.forEach(s => s.socket.disconnect());
    const t = performance.now();
    child = await h.startServer(dir, port);
    const restartMs = Math.round(performance.now() - t);

    const r = { acknowledged: 0, present: 0, unacknowledged: 0, unacknowledgedPresent: 0, sameOrder: 0, completed: 0, restartMs,
      errorsBeforeKill: students.map(s => s.error).filter(Boolean) };
    for (const s of students) {
      const back = await enter(s), saved = q => back.state.answers[q]?.answer;
      if (same(back.questions.map(q => q.id), s.order)) r.sameOrder++;
      for (const [q, answer] of Object.entries(s.sent)) {
        if (s.acked[q] === answer) { r.acknowledged++; if (saved(q) === answer) r.present++; }
        else { r.unacknowledged++; if (saved(q) === answer) r.unacknowledgedPresent++; }
      }
      // The student client keeps unacknowledged answers and sends them again. Then finish the quiz.
      for (const [q, answer] of Object.entries(s.sent))
        if (s.acked[q] !== answer) await h.ask(s.socket, 'student:submit-answer', { questionId: q, answer });
      // Answer only the questions that were still open, so that a lost answer would stay visible below.
      const expected = Object.fromEntries(s.order.map(q => [q, s.sent[q] ?? h.correct(+q.slice(1))]));
      for (const q of s.order) if (!(q in s.sent)) await h.ask(s.socket, 'student:submit-answer', { questionId: q, answer: expected[q] });
      await h.ask(s.socket, 'student:finish-quiz', {});
      const end = (await h.ask(s.socket, 'student:sync-state', {})).state;
      const marks = 100 * s.order.filter(q => expected[q] === h.correct(+q.slice(1))).length / items;
      if (s.order.every(q => end.answers[q]?.answer === expected[q]) && Math.abs(end.score - marks) < 0.5) r.completed++;
      s.socket.disconnect();
    }
    return r;
  } finally {
    if (child) await h.kill(child);
    h.remove(dir);
  }
}
(async () => {
  const runs = [];
  for (let i = 0; i < trials; i++) runs.push(await trial());
  console.log(JSON.stringify({ ...h.environment(), students: n, items, runs }, null, 1));
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
