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
