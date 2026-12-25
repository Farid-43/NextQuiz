const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const db = require("../src/db");
const { runMigrations } = require("../src/db/migrations");
const recovery = require("../src/db/recovery");
const manager = require("../src/services/state-manager");

let dir;
const original = process.env.NEXTQUIZ_DATA_DIR;
const state = () => manager.getStudentState("s", 2);
const drawing = "data:image/png;base64,AA==";

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "nextquiz-disk-"));
  process.env.NEXTQUIZ_DATA_DIR = dir;
  await db.initDatabase();
  runMigrations();
  db.exec(`
    INSERT INTO users (id,email,password_hash,name,role) VALUES
      (1,'t@example.invalid','unused','Teacher','teacher'),
      (2,'s@example.invalid','unused','Student','student');
    INSERT INTO quizzes (id,teacher_id,title) VALUES ('q',1,'Test');
    INSERT INTO questions (id,quiz_id,question_text,correct_answer,order_index)
      VALUES ('one','q','First','A',0), ('two','q','Second','B',1);
    INSERT INTO quiz_sessions (id,quiz_id,session_code,status,settings)
      VALUES ('s','q','TEST01','active','{"shuffleQuestions":false}');
  `);
  manager.createStudentState("s", 2);
});

afterEach(() => {
  jest.restoreAllMocks();
  db.closeDatabase();
  if (original === undefined) delete process.env.NEXTQUIZ_DATA_DIR;
  else process.env.NEXTQUIZ_DATA_DIR = original;
  fs.rmSync(dir, {recursive: true, force: true});
});

// Fail exactly between logging and applying a change. No graceful shutdown
// or extra export before reopening the last image on disk.
async function interrupt(operation, sqlPrefix) {
  const conn = db.getDatabase();
  const run = conn.run.bind(conn);
  const spy = jest.spyOn(conn, "run").mockImplementation((sql, params) => {
    if (sql.startsWith(sqlPrefix)) throw Error("interrupted");
    return run(sql, params);
  });
  try {
    expect(operation).toThrow("interrupted");
  } finally {
    spy.mockRestore();
  }
  conn.close();
  db._setDatabaseForTest(null);
  await db.initDatabase();
  runMigrations();
  return recovery.recoverFromCrash();
}

test("completed writes have durable processed markers even after sql.js export", async () => {
  manager.submitAnswer("s", 2, "one", "A");
  db.closeDatabase();
  await db.initDatabase();
  expect(recovery.getRecoveryStats()).toEqual({totalEvents:2, processedEvents:2, unprocessedEvents:0});
  expect(recovery.recoverFromCrash()).toBe(0);
});

test("a join interrupted before the attempt insert restores the original order exactly once", async () => {
  db.run("INSERT INTO users (id,email,password_hash,name) VALUES (3,'other@example.invalid','unused','Other')");
  await interrupt(() => manager.createStudentState("s", 3), "INSERT INTO student_states");
  const saved = JSON.parse(db.get("SELECT payload FROM event_log WHERE student_id=3").payload);
  expect(manager.createStudentState("s", 3)).toMatchObject({
    id:saved.stateId, question_order:saved.questionOrder, isReconnect:true, started_at:saved.timestamp
  });
  expect(recovery.recoverFromCrash()).toBe(0);
});

test("replaying after a state write does not shift a saved index or duplicate the answer", async () => {
  await interrupt(() => manager.submitAnswer("s", 2, "one", "A"),
    "UPDATE event_log SET processed");
  expect(state()).toMatchObject({current_index:0,answers:{one:{answer:"A"}}});
  expect(recovery.getRecoveryStats()).toEqual({totalEvents:2,processedEvents:2,unprocessedEvents:0});
  expect(recovery.recoverFromCrash()).toBe(0);
});

test("a pending edit recovers text and canvas once without losing the first answer", async () => {
  manager.submitAnswer("s", 2, "one", "A");
  manager.navigateQuestion("s", 2, 1, {timeSpentOnCurrentQuestion: 17});
  manager.submitAnswer("s", 2, "two", "A");
  await interrupt(() => manager.submitAnswer("s", 2, "two", "B", {drawingData:drawing}),
    "UPDATE student_states SET answers");
  expect(state()).toMatchObject({current_index:1, question_times:{one:17},
    answers:{one:{answer:"A"},two:{answer:"B",drawing_data:drawing}}});
  expect(recovery.recoverFromCrash()).toBe(0);
  expect(recovery.getRecoveryStats().totalEvents).toBe(5);
});

test("batch reconciliation stays pending until the answers and revised score are saved", async () => {
  manager.finishQuiz("s", 2);
  await interrupt(() => manager.syncRecoveredAnswers("s", 2,
    {one:{answer:"A"},two:{answer:"B",drawing_data:drawing}}),
    "UPDATE student_states SET answers");
  expect(state()).toMatchObject({status:"finished",score:100,
    answers:{one:{answer:"A"},two:{answer:"B",drawing_data:drawing}}});
  expect(recovery.getRecoveryStats().unprocessedEvents).toBe(0);
});

test("navigation, kick and finish of an existing attempt survive interruption", async () => {
  manager.submitAnswer("s", 2, "one", "A");
  await interrupt(() => manager.navigateQuestion("s", 2, 1, {timeSpentOnCurrentQuestion: 7}),
    "UPDATE student_states SET current_index");
  expect(state()).toMatchObject({current_index:1,question_times:{one:7}});
  const until = Date.now()+60000;
  await interrupt(() => manager.updateStudentStatus("s", 2, "kicked", until),
    "UPDATE student_states SET status");
  expect(state()).toMatchObject({status:"kicked",kick_until:until});
  manager.updateStudentStatus("s", 2, "active");
  await interrupt(() => manager.finishQuiz("s", 2), "UPDATE student_states SET status");
  expect(state()).toMatchObject({status:"finished",score:50});
});

test("old pending events cannot roll back existing answers or erase drawings", () => {
  manager.submitAnswer("s", 2, "one", "A", {drawingData:drawing});
  for (const [id,answer] of [["one","B"],["two","B"]]) {
    db.run("INSERT INTO event_log(event_type,session_id,student_id,payload) VALUES('ANSWER_SUBMITTED','s',2,?)",
      [JSON.stringify({questionId:id,answer,timestamp:1})]);
  }
  recovery.recoverFromCrash();
  expect(state().answers).toMatchObject({one:{answer:"A",drawing_data:drawing},two:{answer:"B"}});
});

test("unknown or invalid events remain pending and are excluded from the recovery count", () => {
  recovery.logEvent("UNHANDLED","s",2,{});
  recovery.logEvent("ANSWER_SUBMITTED","s",2,{questionId:"other",answer:"X"});
  expect(recovery.recoverFromCrash()).toBe(0);
  expect(recovery.getRecoveryStats().unprocessedEvents).toBe(2);
  expect(state().answers).toEqual({});
});

test("failed replacement leaves the previous database image readable", () => {
  const previous = fs.readFileSync(db.getDatabasePath());
  jest.spyOn(fs, "renameSync").mockImplementationOnce(() => { throw Error("disk error"); });
  expect(() => manager.submitAnswer("s", 2, "one", "A")).toThrow("disk error");
  expect(fs.readFileSync(db.getDatabasePath())).toEqual(previous);
});

test("a file that is briefly locked is replaced as soon as it is free", () => {
  const rename = fs.renameSync, locked = Object.assign(Error("locked"), { code: "EPERM" });
  let refused = 0;
  jest.spyOn(fs, "renameSync").mockImplementation((from, to) => { if (refused++ < 3) throw locked; rename(from, to); });
  manager.submitAnswer("s", 2, "one", "A");
  expect(refused).toBeGreaterThan(3);
  expect(state().answers.one.answer).toBe("A");
});

test("an answer whose save was refused does not return over the one that followed", async () => {
  jest.spyOn(fs, "renameSync").mockImplementationOnce(() => { throw Error("disk error"); });
  expect(() => manager.submitAnswer("s", 2, "one", "B")).toThrow("disk error");
  manager.submitAnswer("s", 2, "one", "A");
  expect(recovery.getRecoveryStats().unprocessedEvents).toBe(1);
  db.closeDatabase();
  await db.initDatabase();
  recovery.recoverFromCrash();
  expect(state().answers.one.answer).toBe("A");
  expect(recovery.getRecoveryStats().unprocessedEvents).toBe(0);
});

// The student's clock is an hour ahead in these tests. Only the age of an answer counts.
const clock = Date.now() + 3600000;
const waited = seconds => ({ timestamp: clock - seconds * 1000, sentAt: clock });

test("an answer that waited in one browser does not replace a newer one from another", () => {
  manager.submitAnswer("s", 2, "one", "A", { device: "second" });
  expect(manager.submitAnswer("s", 2, "one", "B", { device: "first", ...waited(60) }).answers_count).toBe(1);
  manager.syncRecoveredAnswers("s", 2, { one: { answer: "B", timestamp: clock - 60000 } }, { device: "first", sentAt: clock });
  expect(state().answers.one.answer).toBe("A");
  // A question that the second browser did not answer is still taken from the first.
  manager.submitAnswer("s", 2, "two", "B", { device: "first", ...waited(60) });
  expect(state().answers.two.answer).toBe("B");
});

test("waiting answers from the same browser, or newer ones, are always accepted", () => {
  manager.submitAnswer("s", 2, "one", "A", { device: "first" });
  manager.submitAnswer("s", 2, "one", "B", { device: "first", ...waited(60) });
  expect(state().answers.one.answer).toBe("B");
  manager.submitAnswer("s", 2, "two", "A", { device: "second", ...waited(60) });
  manager.submitAnswer("s", 2, "two", "B", { device: "first", ...waited(30) });
  expect(state().answers.two.answer).toBe("B");
});

test("after the quiz has ended, only answers given before the end count, until results are shown", () => {
  manager.submitAnswer("s", 2, "one", "B", { device: "first" });
  manager.finishQuiz("s", 2);
  db.run("UPDATE quiz_sessions SET status='ended', ended_at=? WHERE id='s'", [Date.now() - 10000]);
  const send = (answers, sentAt = clock) => manager.syncRecoveredAnswers("s", 2, answers, { device: "first", sentAt }).changed;
  expect(send({ one: { answer: "A", timestamp: clock - 5000 } })).toBe(0);
  expect(send({ two: { answer: "B", timestamp: clock - 60000 } })).toBe(1);
  expect(state()).toMatchObject({ score: 50, answers: { one: { answer: "B" }, two: { answer: "B" } } });
  expect(manager.getFinalResults("s", 2).score).toBe(50);
  expect(send({ one: { answer: "A", timestamp: clock - 60000 } })).toBe(0);
  expect(state()).toMatchObject({ score: 50, answers: { one: { answer: "B" } } });
});

test("cleaning the log shrinks the file and keeps attempts, departures and recent or pending events", async () => {
  manager.submitAnswer("s", 2, "one", "A", { drawingData: "data:image/png;base64," + "A".repeat(400000) });
  db.run("INSERT INTO event_log(event_type,session_id,student_id,payload,processed) VALUES('STUDENT_ATTENTION_AWAY','s',2,'{}',1)");
  db.run("UPDATE event_log SET created_at = ?", [Date.now() - 8 * 86400000]);
  recovery.logEvent("ANSWER_SUBMITTED", "s", 2, { questionId: "two", answer: "B", timestamp: 1 });
  manager.navigateQuestion("s", 2, 1);
  const before = fs.statSync(db.getDatabasePath()).size, attempt = state();
  expect(recovery.cleanupOldEvents()).toBe(2);
  expect(fs.statSync(db.getDatabasePath()).size).toBeLessThan(before - 350000);
  db.closeDatabase();
  await db.initDatabase();
  expect(state()).toEqual(attempt);
  expect(db.all("SELECT event_type FROM event_log ORDER BY id").map(e => e.event_type))
    .toEqual(["STUDENT_ATTENTION_AWAY", "ANSWER_SUBMITTED", "QUESTION_NAVIGATED"]);
  expect(manager.getSessionStudents("s")[0].tab_switch_count).toBe(1);
  expect(recovery.cleanupOldEvents()).toBe(0);
});
