// packages/server/src/db/index.js
// Database connection using sql.js (pure JavaScript SQLite)
// This doesn't require native compilation like better-sqlite3

const initSqlJs = require("sql.js");
const path = require("path");
const fs = require("fs");

let db = null;
let SQL = null;
let dbPath = null;

/**
 * Initialize sql.js and create/load database
 * Call this once at startup
 */
async function initDatabase() {
  if (db) return db;

  // Initialize sql.js
  SQL = await initSqlJs();

  // Ensure data directory exists
  // Use NEXTQUIZ_DATA_DIR env var if set (Electron production), otherwise default
  const dataDir = process.env.NEXTQUIZ_DATA_DIR || path.join(__dirname, "../../data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  dbPath = path.join(dataDir, "nextquiz.db");

  // Try to load existing database
  if (fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    db = new SQL.Database(buffer);
    console.log("✅ Database loaded from disk");
  } else {
    db = new SQL.Database();
    console.log("✅ New database created");
  }

  console.log(`   📁 Database file: ${dbPath}`);

  // Enable foreign keys
  db.run("PRAGMA foreign_keys = ON");

  return db;
}

/**
 * Get database connection (synchronous after init)
 * Make sure initDatabase() was called first
 */
function getDatabase() {
  if (!db) {
    throw new Error("Database not initialized! Call initDatabase() first");
  }
  return db;
}

/**
 * Save database to disk
 * CRITICAL: Call this after every write operation
 * This is our "WAL equivalent" - we save frequently to prevent data loss
 */
function saveDatabase() {
  if (db && dbPath && dbPath !== ":memory:") {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbPath, buffer);
  }
}

/**
 * Close database connection gracefully
 * Called on server shutdown
 */
function closeDatabase() {
  if (db) {
    try {
      // Final save before closing
      saveDatabase();
      db.close();
      db = null;
      console.log("✅ Database closed gracefully");
    } catch (error) {
      console.error("❌ Error closing database:", error);
    }
  }
}

/**
 * Get database file path (for backups)
 */
function getDatabasePath() {
  return dbPath;
}

/**
 * Helper: Run a query with parameters
 * For INSERT/UPDATE/DELETE
 */
function run(sql, params = []) {
  db.run(sql, params);
  saveDatabase(); // Auto-save after every write
}

/**
 * Helper: Get one row
 */
function get(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return row;
  }
  stmt.free();
  return null;
}

/**
 * Helper: Get all rows
 */
function all(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

/**
 * Helper: Execute raw SQL (for schema creation)
 */
function exec(sql) {
  db.exec(sql);
  saveDatabase();
}

/**
 * Get last inserted row ID
 */
function getLastInsertRowId() {
  const result = db.exec("SELECT last_insert_rowid() as id");
  return result[0]?.values[0]?.[0] || null;
}

/**
 * Testing hook: inject an in-memory database for unit tests.
 * This replaces the module-level `db` so all helpers (run/get/all/exec)
 * operate on the test database without any closure tricks.
 * @param {object} testDb - sql.js Database instance
 */
function _setDatabaseForTest(testDb) {
  db = testDb;
  dbPath = ":memory:";
}

module.exports = {
  initDatabase,
  getDatabase,
  saveDatabase,
  closeDatabase,
  getDatabasePath,
  run,
  get,
  all,
  exec,
  getLastInsertRowId,
  _setDatabaseForTest,
};
