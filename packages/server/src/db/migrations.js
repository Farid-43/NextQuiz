// packages/server/src/db/migrations.js
// Database schema and migrations
// Updated to match the schema expected by quiz routes (Step 6)

const { getDatabase, exec, saveDatabase } = require("./index");

/**
 * Run all database migrations
 * Creates tables if they don't exist
 */
function runMigrations() {
  const db = getDatabase();

  console.log("🔄 Running database migrations...");

  // ============================================
  // USERS TABLE
  // Stores both students and teachers
  // ============================================
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      roll_number TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'teacher')),
      created_at INTEGER DEFAULT (strftime('%s', 'now') * 1000)
    )
  `);

  // ============================================
  // QUIZZES TABLE
  // Quiz definitions with JSON settings field
  // ============================================
  db.run(`
    CREATE TABLE IF NOT EXISTS quizzes (
      id TEXT PRIMARY KEY,
      teacher_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      settings TEXT DEFAULT '{}',
      created_at INTEGER DEFAULT (strftime('%s', 'now') * 1000),
      deleted_at INTEGER DEFAULT NULL,
      FOREIGN KEY (teacher_id) REFERENCES users(id)
    )
  `);

  // ============================================
  // QUESTIONS TABLE
  // Questions belong to a quiz, with JSON options
  // ============================================
  db.run(`
    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      quiz_id TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'multiple_choice' 
        CHECK (type IN ('multiple_choice', 'true_false', 'short_answer')),
      question_text TEXT NOT NULL,
      options TEXT DEFAULT '[]',
      correct_answer TEXT NOT NULL,
      time_limit INTEGER DEFAULT NULL,
      points INTEGER DEFAULT 1,
      order_index INTEGER NOT NULL,
      created_at INTEGER DEFAULT (strftime('%s', 'now') * 1000),
      FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE
    )
  `);

  // ============================================
  // QUIZ_SESSIONS TABLE
  // Live quiz sessions that students join
  // ============================================
  db.run(`
    CREATE TABLE IF NOT EXISTS quiz_sessions (
      id TEXT PRIMARY KEY,
      quiz_id TEXT NOT NULL,
      session_code TEXT UNIQUE NOT NULL,
      status TEXT DEFAULT 'waiting' 
        CHECK (status IN ('waiting', 'active', 'paused', 'ended')),
      settings TEXT DEFAULT '{}',
      started_at INTEGER,
      ended_at INTEGER,
      created_at INTEGER DEFAULT (strftime('%s', 'now') * 1000),
      FOREIGN KEY (quiz_id) REFERENCES quizzes(id)
    )
  `);

  // ============================================
  // STUDENT_STATES TABLE
  // CRITICAL: Stores each student's quiz progress
  // Used for crash recovery - stores answers as JSON
  // ============================================
  db.run(`
    CREATE TABLE IF NOT EXISTS student_states (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      student_id INTEGER NOT NULL,
      status TEXT DEFAULT 'active' CHECK (status IN ('active', 'finished', 'kicked')),
      question_order TEXT NOT NULL,
      current_index INTEGER DEFAULT 0,
      answers TEXT DEFAULT '{}',
      manual_grades TEXT DEFAULT '{}',
      score INTEGER DEFAULT NULL,
      started_at INTEGER DEFAULT (strftime('%s', 'now') * 1000),
      finished_at INTEGER DEFAULT NULL,
      last_activity INTEGER DEFAULT (strftime('%s', 'now') * 1000),
      FOREIGN KEY (session_id) REFERENCES quiz_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES users(id),
      UNIQUE(session_id, student_id)
    )
  `);

  // ============================================
  // EVENT_LOG TABLE
  // CRITICAL: Write-ahead log for crash recovery
  // Every action is logged BEFORE it happens
  // ============================================
  db.run(`
    CREATE TABLE IF NOT EXISTS event_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      session_id TEXT,
      student_id INTEGER,
      payload TEXT NOT NULL,
      processed INTEGER DEFAULT 0,
      created_at INTEGER DEFAULT (strftime('%s', 'now') * 1000)
    )
  `);

  // ============================================
  // INDEXES FOR PERFORMANCE
  // ============================================
  db.run(`CREATE INDEX IF NOT EXISTS idx_questions_quiz ON questions(quiz_id)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_student_states_session ON student_states(session_id)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_event_log_unprocessed ON event_log(processed) WHERE processed = 0`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_session_code ON quiz_sessions(session_code)`);

  // ============================================
  // COLUMN MIGRATIONS (safe for existing DBs)
  // ============================================
  try {
    db.run(`ALTER TABLE student_states ADD COLUMN manual_grades TEXT DEFAULT '{}'`);
  } catch (e) {
    // Column already exists — ignore
  }

  try {
    db.run(`ALTER TABLE users ADD COLUMN roll_number TEXT DEFAULT NULL`);
  } catch (e) {
    // Column already exists — ignore
  }

  try {
    db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_roll_number_unique ON users(roll_number) WHERE roll_number IS NOT NULL");
  } catch (e) {
    // Index may already exist
  }

  // ============================================
  // IMAGE SUPPORT COLUMNS (Phase A: Image Questions)
  // Added: 2026-04-06
  // ============================================
  const imageColumns = [
    { name: 'image_path', sql: "ALTER TABLE questions ADD COLUMN image_path TEXT DEFAULT NULL" },
    { name: 'image_alt', sql: "ALTER TABLE questions ADD COLUMN image_alt TEXT DEFAULT NULL" },
    { name: 'image_mime', sql: "ALTER TABLE questions ADD COLUMN image_mime TEXT DEFAULT NULL" },
    { name: 'image_size', sql: "ALTER TABLE questions ADD COLUMN image_size INTEGER DEFAULT NULL" },
    { name: 'image_width', sql: "ALTER TABLE questions ADD COLUMN image_width INTEGER DEFAULT NULL" },
    { name: 'image_height', sql: "ALTER TABLE questions ADD COLUMN image_height INTEGER DEFAULT NULL" },
    { name: 'image_hash', sql: "ALTER TABLE questions ADD COLUMN image_hash TEXT DEFAULT NULL" },
    { name: 'canvas_enabled', sql: "ALTER TABLE questions ADD COLUMN canvas_enabled INTEGER DEFAULT 0" },
  ];

  for (const col of imageColumns) {
    try {
      db.run(col.sql);
    } catch (e) {
      // Column already exists — ignore (this is expected on subsequent runs)
    }
  }

  // Index for orphan cleanup queries
  try {
    db.run("CREATE INDEX IF NOT EXISTS idx_questions_image_path ON questions(image_path)");
  } catch (e) {
    // Index may already exist
  }

  // ============================================
  // QUESTION TIMES COLUMN (Per-question timer recovery)
  // Stores elapsed seconds per question for crash recovery
  // ============================================
  try {
    db.run(`ALTER TABLE student_states ADD COLUMN question_times TEXT DEFAULT '{}'`);
  } catch (e) {
    // Ignore if already exists
  }

  // ============================================
  // KICK UNTIL COLUMN
  // Stores timestamp when a timed kick expires
  // ============================================
  try {
    db.run(`ALTER TABLE student_states ADD COLUMN kick_until INTEGER DEFAULT NULL`);
  } catch (e) {
    // Column already exists — ignore
  }

  // ============================================
  // RESULTS SEEN COLUMN
  // Set once a student has received the correct answers
  // ============================================
  try {
    db.run(`ALTER TABLE student_states ADD COLUMN results_seen INTEGER DEFAULT 0`);
  } catch (e) {
    // Column already exists — ignore
  }

  // Save all changes
  saveDatabase();

  console.log("✅ Database migrations complete");
}

/**
 * Drop all tables (use for testing only!)
 */
function dropAllTables() {
  const db = getDatabase();

  console.log("⚠️ Dropping all tables...");

  db.exec(`
    DROP TABLE IF EXISTS event_log;
    DROP TABLE IF EXISTS student_states;
    DROP TABLE IF EXISTS quiz_sessions;
    DROP TABLE IF EXISTS questions;
    DROP TABLE IF EXISTS quizzes;
    DROP TABLE IF EXISTS users;
  `);

  saveDatabase();
  console.log("✅ All tables dropped");
}

module.exports = {
  runMigrations,
  dropAllTables,
};
