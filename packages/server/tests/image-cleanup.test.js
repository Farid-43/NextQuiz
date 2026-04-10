// tests/image-cleanup.test.js
// Phase G: orphan cleanup scheduler and file cleanup behavior

const fs = require("fs");
const os = require("os");
const path = require("path");
const { v4: uuidv4 } = require("uuid");
const { setupTestDB, teardownTestDB } = require("./setup");
const db = require("../src/db");

let imageCleanup;
let tempDataDir;

function getUploadsPath() {
  return path.join(tempDataDir, "uploads", "questions");
}

function writeUploadFile(fileName, ageHours = 0, content = "x") {
  const uploadsPath = getUploadsPath();
  fs.mkdirSync(uploadsPath, { recursive: true });

  const filePath = path.join(uploadsPath, fileName);
  fs.writeFileSync(filePath, content);

  if (ageHours > 0) {
    const timestampMs = Date.now() - ageHours * 60 * 60 * 1000;
    fs.utimesSync(filePath, timestampMs / 1000, timestampMs / 1000);
  }

  return filePath;
}

function insertQuestionWithImage(imagePath) {
  const now = Date.now();
  db.run(
    "INSERT INTO users (email, password_hash, name, role, created_at) VALUES (?, ?, ?, 'teacher', ?)",
    [`teacher-${uuidv4()}@test.local`, "hash", "Teacher", now]
  );
  const teacherId = db.getLastInsertRowId();

  const quizId = uuidv4();
  db.run(
    "INSERT INTO quizzes (id, teacher_id, title, description, settings, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [quizId, teacherId, "Cleanup Quiz", "", "{}", now]
  );

  db.run(
    `INSERT INTO questions (
      id, quiz_id, type, question_text, options, correct_answer,
      time_limit, points, order_index,
      image_path, image_alt, image_mime, image_size, image_width, image_height, image_hash,
      created_at
    ) VALUES (?, ?, 'multiple_choice', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      uuidv4(),
      quizId,
      "Question with image",
      "[]",
      "A",
      null,
      1,
      0,
      imagePath,
      "alt",
      "image/png",
      100,
      10,
      10,
      "sha256:test",
      now,
    ]
  );
}

beforeEach(async () => {
  await setupTestDB();

  tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nextquiz-image-cleanup-"));
  process.env.NEXTQUIZ_DATA_DIR = tempDataDir;

  delete require.cache[require.resolve("../src/services/image-cleanup")];
  imageCleanup = require("../src/services/image-cleanup");
});

afterEach(() => {
  teardownTestDB();
  delete process.env.NEXTQUIZ_DATA_DIR;

  if (tempDataDir) {
    fs.rmSync(tempDataDir, { recursive: true, force: true });
    tempDataDir = null;
  }
});

describe("Image Orphan Cleanup", () => {
  it("deletes old orphaned image files", () => {
    const oldOrphan = "old-orphan.png";
    const oldOrphanPath = writeUploadFile(oldOrphan, 30);

    const summary = imageCleanup.cleanupOrphanedImages({
      maxOrphanAgeHours: 24,
    });

    expect(summary.deletedFiles).toBe(1);
    expect(summary.deletedFileNames).toContain(oldOrphan);
    expect(fs.existsSync(oldOrphanPath)).toBe(false);
  });

  it("keeps image files that are still referenced by a question", () => {
    const referenced = "in-use.png";
    const referencedPath = writeUploadFile(referenced, 48);
    insertQuestionWithImage(referenced);

    const summary = imageCleanup.cleanupOrphanedImages({
      maxOrphanAgeHours: 24,
    });

    expect(summary.referencedFiles).toBe(1);
    expect(summary.deletedFiles).toBe(0);
    expect(fs.existsSync(referencedPath)).toBe(true);
  });

  it("keeps recent orphan files until they exceed age threshold", () => {
    const recent = "recent-orphan.png";
    const recentPath = writeUploadFile(recent, 2);

    const summary = imageCleanup.cleanupOrphanedImages({
      maxOrphanAgeHours: 24,
    });

    expect(summary.recentOrphans).toBe(1);
    expect(summary.deletedFiles).toBe(0);
    expect(fs.existsSync(recentPath)).toBe(true);
  });

  it("runs orphan cleanup on startup when scheduler starts", () => {
    const startupOrphan = "startup-orphan.png";
    const startupOrphanPath = writeUploadFile(startupOrphan, 26);

    const job = imageCleanup.startOrphanCleanupJob({
      runOnStart: true,
      intervalHours: 24,
      cleanupOptions: { maxOrphanAgeHours: 24 },
      logger: { log: () => {} },
    });

    job.stop();

    expect(fs.existsSync(startupOrphanPath)).toBe(false);
  });
});
