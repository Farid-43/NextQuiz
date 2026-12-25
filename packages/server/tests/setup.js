// tests/setup.js
// Test helper — initializes an in-memory database for isolated tests.
// Uses _setDatabaseForTest() to inject the test DB into the real db module,
// so all modules (state-manager, recovery, etc.) use it automatically.

const initSqlJs = require("sql.js");
const bcrypt = require("bcryptjs");
const { v4: uuidv4 } = require("uuid");

let SQL = null;
let currentDb = null;

// Schema (mirrors migrations.js)
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    roll_number TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student' CHECK(role IN ('student', 'teacher')),
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE TABLE IF NOT EXISTS quizzes (
    id TEXT PRIMARY KEY,
    teacher_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    settings TEXT DEFAULT '{}',
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    deleted_at INTEGER DEFAULT NULL,
    FOREIGN KEY (teacher_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS questions (
    id TEXT PRIMARY KEY,
    quiz_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('multiple_choice', 'true_false', 'short_answer')),
    question_text TEXT NOT NULL,
    options TEXT DEFAULT '[]',
    correct_answer TEXT NOT NULL,
    time_limit INTEGER DEFAULT NULL,
    points INTEGER DEFAULT 1,
    order_index INTEGER DEFAULT 0,
    image_path TEXT DEFAULT NULL,
    image_alt TEXT DEFAULT NULL,
    image_mime TEXT DEFAULT NULL,
    image_size INTEGER DEFAULT NULL,
    image_width INTEGER DEFAULT NULL,
    image_height INTEGER DEFAULT NULL,
    image_hash TEXT DEFAULT NULL,
    canvas_enabled INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS quiz_sessions (
    id TEXT PRIMARY KEY,
    quiz_id TEXT NOT NULL,
    session_code TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting', 'active', 'paused', 'ended')),
    settings TEXT DEFAULT '{}',
    started_at INTEGER DEFAULT NULL,
    ended_at INTEGER DEFAULT NULL,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    FOREIGN KEY (quiz_id) REFERENCES quizzes(id)
  );

  CREATE TABLE IF NOT EXISTS student_states (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    student_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'finished', 'kicked')),
    question_order TEXT DEFAULT '[]',
    current_index INTEGER DEFAULT 0,
    answers TEXT DEFAULT '{}',
    manual_grades TEXT DEFAULT '{}',
    question_times TEXT DEFAULT '{}',
    score INTEGER DEFAULT NULL,
    started_at INTEGER DEFAULT NULL,
    finished_at INTEGER DEFAULT NULL,
    last_activity INTEGER DEFAULT NULL,
    kick_until INTEGER DEFAULT NULL,
    results_seen INTEGER DEFAULT 0,
    UNIQUE(session_id, student_id),
    FOREIGN KEY (session_id) REFERENCES quiz_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS event_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type TEXT NOT NULL,
    session_id TEXT,
    student_id INTEGER,
    payload TEXT DEFAULT '{}',
    processed INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE INDEX IF NOT EXISTS idx_questions_quiz ON questions(quiz_id);
  CREATE INDEX IF NOT EXISTS idx_questions_image_path ON questions(image_path);
  CREATE INDEX IF NOT EXISTS idx_student_states_session ON student_states(session_id);
  CREATE INDEX IF NOT EXISTS idx_event_log_unprocessed ON event_log(processed, created_at);
  CREATE INDEX IF NOT EXISTS idx_session_code ON quiz_sessions(session_code);
`;

/**
 * Initialize an in-memory database and inject it into the db module.
 * All modules that require('../db') will automatically use this test DB.
 */
async function setupTestDB() {
  if (!SQL) {
    SQL = await initSqlJs();
  }

  // Create a fresh in-memory database
  currentDb = new SQL.Database();
  currentDb.run("PRAGMA foreign_keys = ON");
  currentDb.exec(SCHEMA);

  // Inject into the real db module — all functions (run/get/all/exec) now
  // operate on this in-memory DB because they use the module-level `db` variable.
  const dbModule = require("../src/db");
  dbModule._setDatabaseForTest(currentDb);

  return currentDb;
}

/**
 * Drop all data (but keep schema) between tests.
 * Does NOT close the database — avoids the sql.js "out of memory" error
 * that occurs when a closed DB's WASM memory is accessed through stale refs.
 */
function teardownTestDB() {
  if (currentDb) {
    try {
      // Delete data from all tables in dependency order
      currentDb.exec(`
        DELETE FROM event_log;
        DELETE FROM student_states;
        DELETE FROM quiz_sessions;
        DELETE FROM questions;
        DELETE FROM quizzes;
        DELETE FROM users;
      `);
    } catch (e) {
      // DB may already be in bad state — just null it
    }
    currentDb = null;
  }

  // Reset the db module's internal state
  const dbModule = require("../src/db");
  dbModule._setDatabaseForTest(null);
}

// ──────────────────────────────────────────────────────
// Seed helpers — create test data quickly
// ──────────────────────────────────────────────────────

const { run, get, all, getLastInsertRowId } = require("../src/db");

/**
 * Create a teacher user
 */
async function createTestTeacher(overrides = {}) {
  const email = overrides.email || "teacher@test.local";
  const name = overrides.name || "Test Teacher";
  const password = overrides.password || "password123";
  const hash = await bcrypt.hash(password, 10);

  run(
    "INSERT INTO users (email, password_hash, name, role, created_at) VALUES (?, ?, ?, 'teacher', ?)",
    [email, hash, name, Date.now()]
  );
  const id = getLastInsertRowId();
  return { id, email, name, password, password_hash: hash };
}

/**
 * Create a student user
 */
async function createTestStudent(overrides = {}) {
  const num = overrides.num || Math.floor(Math.random() * 10000);
  const email = overrides.email || `student${num}@test.local`;
  const name = overrides.name || `Student ${num}`;
  const password = overrides.password || "pass123";
  const hash = await bcrypt.hash(password, 10);

  run(
    "INSERT INTO users (email, password_hash, name, role, created_at) VALUES (?, ?, ?, 'student', ?)",
    [email, hash, name, Date.now()]
  );
  const id = getLastInsertRowId();
  return { id, email, name, password, password_hash: hash };
}

/**
 * Create a quiz with N multiple-choice questions
 */
function createTestQuiz(teacherId, opts = {}) {
  const quizId = uuidv4();
  const title = opts.title || "Test Quiz";
  const settings = JSON.stringify({
    timeLimit: opts.timeLimit || 3600,
    shuffleQuestions: opts.shuffleQuestions !== undefined ? opts.shuffleQuestions : true,
    showResults: opts.showResults !== undefined ? opts.showResults : false,
    passingScore: opts.passingScore || 60,
    allowBack: opts.allowBack !== undefined ? opts.allowBack : false,
  });

  run(
    "INSERT INTO quizzes (id, teacher_id, title, description, settings, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [quizId, teacherId, title, opts.description || "", settings, Date.now()]
  );

  const questionCount = opts.questionCount || 5;
  const questions = [];

  for (let i = 0; i < questionCount; i++) {
    const qId = uuidv4();
    const options = JSON.stringify([
      { label: "A", text: `Option A for Q${i + 1}` },
      { label: "B", text: `Option B for Q${i + 1}` },
      { label: "C", text: `Option C for Q${i + 1}` },
      { label: "D", text: `Option D for Q${i + 1}` },
    ]);
    const correctAnswer = ["A", "B", "C", "D"][i % 4];

    run(
      `INSERT INTO questions (id, quiz_id, type, question_text, options, correct_answer, time_limit, points, order_index, created_at)
       VALUES (?, ?, 'multiple_choice', ?, ?, ?, 30, 10, ?, ?)`,
      [qId, quizId, `Question ${i + 1}?`, options, correctAnswer, i, Date.now()]
    );
    questions.push({ id: qId, correct_answer: correctAnswer, order_index: i });
  }

  return { quizId, title, questions };
}

/**
 * Create a quiz session
 */
function createTestSession(quizId, opts = {}) {
  const sessionId = uuidv4();
  const sessionCode =
    opts.sessionCode || "TST" + Math.floor(Math.random() * 1000).toString().padStart(3, "0");
  const settings = JSON.stringify({
    timeLimit: opts.timeLimit || 3600,
    shuffleQuestions: opts.shuffleQuestions !== undefined ? opts.shuffleQuestions : true,
    showResults: opts.showResults !== undefined ? opts.showResults : false,
    passingScore: opts.passingScore || 60,
    allowBack: opts.allowBack !== undefined ? opts.allowBack : false,
  });

  run(
    `INSERT INTO quiz_sessions (id, quiz_id, session_code, status, settings, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [sessionId, quizId, sessionCode, opts.status || "waiting", settings, Date.now()]
  );

  if (opts.status === "active") {
    run("UPDATE quiz_sessions SET started_at = ? WHERE id = ?", [Date.now(), sessionId]);
  }

  return { sessionId, sessionCode };
}

module.exports = {
  setupTestDB,
  teardownTestDB,
  createTestTeacher,
  createTestStudent,
  createTestQuiz,
  createTestSession,
};
