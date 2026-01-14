// packages/server/src/db/migrations.js
// Database schema and migrations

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
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'teacher')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // ============================================
  // QUIZZES TABLE
  // Quiz definitions (questions are separate)
  // ============================================
  db.run(`
    CREATE TABLE IF NOT EXISTS quizzes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      teacher_id INTEGER NOT NULL,
      time_limit_minutes INTEGER DEFAULT NULL,
      question_time_limit_seconds INTEGER DEFAULT NULL,
      shuffle_questions INTEGER DEFAULT 1,
      shuffle_options INTEGER DEFAULT 1,
      show_correct_answer INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (teacher_id) REFERENCES users(id)
    )
  `);

  // ============================================
  // QUESTIONS TABLE
  // Questions belong to a quiz
  // ============================================
  db.run(`
    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quiz_id INTEGER NOT NULL,
      question_text TEXT NOT NULL,
      question_type TEXT NOT NULL DEFAULT 'multiple_choice' 
        CHECK (question_type IN ('multiple_choice', 'true_false', 'short_answer')),
      points INTEGER DEFAULT 1,
      time_limit_seconds INTEGER DEFAULT NULL,
      order_index INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE
    )
  `);

  // ============================================
  // OPTIONS TABLE
  // Answer options for multiple choice questions
  // ============================================
  db.run(`
    CREATE TABLE IF NOT EXISTS options (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_id INTEGER NOT NULL,
      option_text TEXT NOT NULL,
      is_correct INTEGER DEFAULT 0,
      order_index INTEGER NOT NULL,
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
    )
  `);

  // ============================================
  // QUIZ_SESSIONS TABLE
  // Live quiz sessions that students join
  // ============================================
  db.run(`
    CREATE TABLE IF NOT EXISTS quiz_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quiz_id INTEGER NOT NULL,
      session_code TEXT UNIQUE NOT NULL,
      status TEXT DEFAULT 'waiting' 
        CHECK (status IN ('waiting', 'active', 'paused', 'completed')),
      started_at DATETIME,
      ended_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (quiz_id) REFERENCES quizzes(id)
    )
  `);

  // ============================================
  // SESSION_PARTICIPANTS TABLE
  // Students who joined a session
  // ============================================
  db.run(`
    CREATE TABLE IF NOT EXISTS session_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      status TEXT DEFAULT 'connected' 
        CHECK (status IN ('connected', 'disconnected', 'kicked', 'finished')),
      joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      finished_at DATETIME,
      FOREIGN KEY (session_id) REFERENCES quiz_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES users(id),
      UNIQUE(session_id, student_id)
    )
  `);

  // ============================================
  // STUDENT_QUIZ_STATE TABLE
  // CRITICAL: Stores each student's quiz progress
  // Used for crash recovery
  // ============================================
  db.run(`
    CREATE TABLE IF NOT EXISTS student_quiz_state (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      question_order TEXT NOT NULL,
      option_orders TEXT NOT NULL,
      current_question_index INTEGER DEFAULT 0,
      started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (session_id) REFERENCES quiz_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES users(id),
      UNIQUE(session_id, student_id)
    )
  `);

  // ============================================
  // ANSWERS TABLE
  // Student answers to questions
  // ============================================
  db.run(`
    CREATE TABLE IF NOT EXISTS answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      question_id INTEGER NOT NULL,
      selected_option_id INTEGER,
      text_answer TEXT,
      is_correct INTEGER,
      points_earned INTEGER DEFAULT 0,
      answered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (session_id) REFERENCES quiz_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES users(id),
      FOREIGN KEY (question_id) REFERENCES questions(id),
      FOREIGN KEY (selected_option_id) REFERENCES options(id),
      UNIQUE(session_id, student_id, question_id)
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
      session_id INTEGER,
      student_id INTEGER,
      payload TEXT NOT NULL,
      processed INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // ============================================
  // INDEXES FOR PERFORMANCE
  // ============================================
  db.run(`CREATE INDEX IF NOT EXISTS idx_questions_quiz ON questions(quiz_id)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_options_question ON options(question_id)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_answers_session_student ON answers(session_id, student_id)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_student_state_session ON student_quiz_state(session_id)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_event_log_unprocessed ON event_log(processed, created_at)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_session_code ON quiz_sessions(session_code)`);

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
    DROP TABLE IF EXISTS answers;
    DROP TABLE IF EXISTS student_quiz_state;
    DROP TABLE IF EXISTS session_participants;
    DROP TABLE IF EXISTS quiz_sessions;
    DROP TABLE IF EXISTS options;
    DROP TABLE IF EXISTS questions;
    DROP TABLE IF EXISTS quizzes;
    DROP TABLE IF EXISTS users;
  `);

  console.log("✅ All tables dropped");
}

module.exports = {
  runMigrations,
  dropAllTables,
};
