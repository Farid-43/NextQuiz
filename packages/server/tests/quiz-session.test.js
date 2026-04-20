// tests/quiz-session.test.js
// Quiz & session management tests — CRUD operations, session lifecycle,
// question management, results retrieval, and database integrity.

const { v4: uuidv4 } = require("uuid");
const {
  setupTestDB,
  teardownTestDB,
  createTestTeacher,
  createTestStudent,
  createTestQuiz,
  createTestSession,
} = require("./setup");

let dbModule;
let stateManager;

beforeEach(async () => {
  await setupTestDB();
  dbModule = require("../src/db");
  delete require.cache[require.resolve("../src/services/state-manager")];
  delete require.cache[require.resolve("../src/db/recovery")];
  stateManager = require("../src/services/state-manager");
});

afterEach(() => {
  teardownTestDB();
});

// ═══════════════════════════════════════════════════════
// QUIZ CRUD
// ═══════════════════════════════════════════════════════
describe("Quiz CRUD Operations", () => {
  let teacher;

  beforeEach(async () => {
    teacher = await createTestTeacher();
  });

  it("should create a quiz with settings", () => {
    const quiz = createTestQuiz(teacher.id, {
      title: "Biology Test",
      questionCount: 10,
      timeLimit: 1800,
      passingScore: 70,
    });

    const row = dbModule.get("SELECT * FROM quizzes WHERE id = ?", [quiz.quizId]);
    expect(row).toBeTruthy();
    expect(row.title).toBe("Biology Test");
    expect(row.teacher_id).toBe(teacher.id);

    const settings = JSON.parse(row.settings);
    expect(settings.timeLimit).toBe(1800);
    expect(settings.passingScore).toBe(70);
  });

  it("should create quiz with correct number of questions", () => {
    const quiz = createTestQuiz(teacher.id, { questionCount: 15 });
    const questions = dbModule.all("SELECT * FROM questions WHERE quiz_id = ?", [quiz.quizId]);
    expect(questions).toHaveLength(15);
  });

  it("should soft-delete a quiz (set deleted_at)", () => {
    const quiz = createTestQuiz(teacher.id);

    dbModule.run("UPDATE quizzes SET deleted_at = ? WHERE id = ?", [Date.now(), quiz.quizId]);

    const row = dbModule.get("SELECT * FROM quizzes WHERE id = ?", [quiz.quizId]);
    expect(row.deleted_at).toBeTruthy();

    // Querying for non-deleted quizzes should exclude it
    const active = dbModule.all("SELECT * FROM quizzes WHERE deleted_at IS NULL AND teacher_id = ?", [
      teacher.id,
    ]);
    expect(active).toHaveLength(0);
  });

  it("should update quiz title and settings", () => {
    const quiz = createTestQuiz(teacher.id, { title: "Old Title" });

    dbModule.run("UPDATE quizzes SET title = ? WHERE id = ?", ["New Title", quiz.quizId]);

    const row = dbModule.get("SELECT * FROM quizzes WHERE id = ?", [quiz.quizId]);
    expect(row.title).toBe("New Title");
  });

  it("should cascade delete questions when quiz is deleted", () => {
    const quiz = createTestQuiz(teacher.id, { questionCount: 5 });

    // Hard delete quiz (questions should cascade)
    dbModule.run("DELETE FROM quizzes WHERE id = ?", [quiz.quizId]);

    const questions = dbModule.all("SELECT * FROM questions WHERE quiz_id = ?", [quiz.quizId]);
    expect(questions).toHaveLength(0);
  });
});

// ═══════════════════════════════════════════════════════
// QUESTION MANAGEMENT
// ═══════════════════════════════════════════════════════
describe("Question Management", () => {
  let teacher;

  beforeEach(async () => {
    teacher = await createTestTeacher();
  });

  it("should create multiple choice question with options", () => {
    const quiz = createTestQuiz(teacher.id, { questionCount: 1 });
    const q = dbModule.get("SELECT * FROM questions WHERE quiz_id = ?", [quiz.quizId]);

    expect(q.type).toBe("multiple_choice");
    expect(q.question_text).toBeTruthy();

    const options = JSON.parse(q.options);
    expect(options).toHaveLength(4);
    expect(options[0].label).toBe("A");
  });

  it("should create true/false question", () => {
    const quizId = uuidv4();
    dbModule.run(
      "INSERT INTO quizzes (id, teacher_id, title, settings, created_at) VALUES (?, ?, ?, '{}', ?)",
      [quizId, teacher.id, "TF Quiz", Date.now()]
    );

    const qId = uuidv4();
    dbModule.run(
      `INSERT INTO questions (id, quiz_id, type, question_text, options, correct_answer, order_index, created_at)
       VALUES (?, ?, 'true_false', 'The earth is round', '[]', 'true', 0, ?)`,
      [qId, quizId, Date.now()]
    );

    const q = dbModule.get("SELECT * FROM questions WHERE id = ?", [qId]);
    expect(q.type).toBe("true_false");
    expect(q.correct_answer).toBe("true");
  });

  it("should maintain question order", () => {
    const quiz = createTestQuiz(teacher.id, { questionCount: 5 });
    const questions = dbModule.all(
      "SELECT * FROM questions WHERE quiz_id = ? ORDER BY order_index ASC",
      [quiz.quizId]
    );

    for (let i = 0; i < questions.length; i++) {
      expect(questions[i].order_index).toBe(i);
    }
  });

  it("should allow adding a question to existing quiz", () => {
    const quiz = createTestQuiz(teacher.id, { questionCount: 3 });
    const newQId = uuidv4();

    dbModule.run(
      `INSERT INTO questions (id, quiz_id, type, question_text, options, correct_answer, order_index, created_at)
       VALUES (?, ?, 'short_answer', 'What is gravity?', '[]', 'force', 3, ?)`,
      [newQId, quiz.quizId, Date.now()]
    );

    const questions = dbModule.all("SELECT * FROM questions WHERE quiz_id = ?", [quiz.quizId]);
    expect(questions).toHaveLength(4);
  });

  it("should delete a single question", () => {
    const quiz = createTestQuiz(teacher.id, { questionCount: 5 });
    const toDelete = quiz.questions[2].id;

    dbModule.run("DELETE FROM questions WHERE id = ?", [toDelete]);

    const remaining = dbModule.all("SELECT * FROM questions WHERE quiz_id = ?", [quiz.quizId]);
    expect(remaining).toHaveLength(4);
    expect(remaining.find((q) => q.id === toDelete)).toBeUndefined();
  });
});

// ═══════════════════════════════════════════════════════
// SESSION MANAGEMENT
// ═══════════════════════════════════════════════════════
describe("Session Management", () => {
  let teacher;
  let quiz;

  beforeEach(async () => {
    teacher = await createTestTeacher();
    quiz = createTestQuiz(teacher.id, { questionCount: 5 });
  });

  it("should create session with unique code", () => {
    const s1 = createTestSession(quiz.quizId, { sessionCode: "ABC001" });
    const s2 = createTestSession(quiz.quizId, { sessionCode: "ABC002" });

    expect(s1.sessionCode).not.toBe(s2.sessionCode);
  });

  it("should find session by code", () => {
    const session = createTestSession(quiz.quizId, { sessionCode: "FIND01" });
    const row = dbModule.get("SELECT * FROM quiz_sessions WHERE session_code = ?", ["FIND01"]);

    expect(row).toBeTruthy();
    expect(row.id).toBe(session.sessionId);
  });

  it("should store session settings", () => {
    const session = createTestSession(quiz.quizId, {
      timeLimit: 600,
      passingScore: 80,
    });

    const row = dbModule.get("SELECT * FROM quiz_sessions WHERE id = ?", [session.sessionId]);
    const settings = JSON.parse(row.settings);
    expect(settings.timeLimit).toBe(600);
    expect(settings.passingScore).toBe(80);
  });

  it("should track session status transitions", () => {
    const session = createTestSession(quiz.quizId);

    // Initially waiting
    let row = dbModule.get("SELECT status FROM quiz_sessions WHERE id = ?", [session.sessionId]);
    expect(row.status).toBe("waiting");

    // Start → active
    dbModule.run("UPDATE quiz_sessions SET status = 'active', started_at = ? WHERE id = ?", [
      Date.now(),
      session.sessionId,
    ]);
    row = dbModule.get("SELECT status FROM quiz_sessions WHERE id = ?", [session.sessionId]);
    expect(row.status).toBe("active");

    // Pause → paused
    dbModule.run("UPDATE quiz_sessions SET status = 'paused' WHERE id = ?", [session.sessionId]);
    row = dbModule.get("SELECT status FROM quiz_sessions WHERE id = ?", [session.sessionId]);
    expect(row.status).toBe("paused");

    // Resume → active
    dbModule.run("UPDATE quiz_sessions SET status = 'active' WHERE id = ?", [session.sessionId]);
    row = dbModule.get("SELECT status FROM quiz_sessions WHERE id = ?", [session.sessionId]);
    expect(row.status).toBe("active");

    // End → ended
    dbModule.run("UPDATE quiz_sessions SET status = 'ended', ended_at = ? WHERE id = ?", [
      Date.now(),
      session.sessionId,
    ]);
    row = dbModule.get("SELECT status FROM quiz_sessions WHERE id = ?", [session.sessionId]);
    expect(row.status).toBe("ended");
  });

  it("should cascade delete student_states when session is deleted", async () => {
    const session = createTestSession(quiz.quizId, { status: "active" });
    const student = await createTestStudent({ num: 80 });

    stateManager.createStudentState(session.sessionId, student.id);

    // Verify state exists
    let states = dbModule.all("SELECT * FROM student_states WHERE session_id = ?", [session.sessionId]);
    expect(states).toHaveLength(1);

    // Delete session → states should cascade
    dbModule.run("DELETE FROM quiz_sessions WHERE id = ?", [session.sessionId]);

    states = dbModule.all("SELECT * FROM student_states WHERE session_id = ?", [session.sessionId]);
    expect(states).toHaveLength(0);
  });
});

// ═══════════════════════════════════════════════════════
// RESULTS & ANALYTICS
// ═══════════════════════════════════════════════════════
describe("Results & Analytics", () => {
  let teacher;
  let quiz, session;

  beforeEach(async () => {
    teacher = await createTestTeacher();
    quiz = createTestQuiz(teacher.id, { questionCount: 4 });
    session = createTestSession(quiz.quizId, { status: "active" });
  });

  it("should calculate per-student results", async () => {
    const student = await createTestStudent({ num: 90 });
    stateManager.createStudentState(session.sessionId, student.id);

    // Answer 3/4 correctly
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[0].id, quiz.questions[0].correct_answer);
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[1].id, quiz.questions[1].correct_answer);
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[2].id, quiz.questions[2].correct_answer);
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[3].id, "WRONG");

    const result = stateManager.finishQuiz(session.sessionId, student.id);
    expect(result.score).toBe(75);
    expect(result.correct).toBe(3);
    expect(result.total).toBe(4);
  });

  it("should build final result payload for already-finished students", async () => {
    const student = await createTestStudent({ num: 91 });
    stateManager.createStudentState(session.sessionId, student.id);

    stateManager.submitAnswer(
      session.sessionId,
      student.id,
      quiz.questions[0].id,
      quiz.questions[0].correct_answer
    );
    stateManager.finishQuiz(session.sessionId, student.id);

    const finalResults = stateManager.getFinalResults(session.sessionId, student.id);
    expect(finalResults).toBeTruthy();
    expect(finalResults.score).toBe(25);
    expect(finalResults.correct).toBe(1);
    expect(finalResults.total).toBe(4);
    expect(finalResults.finished_at).toBeDefined();
    expect(finalResults.details).toHaveLength(4);
  });

  it("should calculate session-wide statistics", async () => {
    const students = [];
    for (let i = 0; i < 5; i++) {
      const s = await createTestStudent({ num: 100 + i });
      students.push(s);
      stateManager.createStudentState(session.sessionId, s.id);
    }

    // Different scores for each student
    const correctCounts = [4, 3, 2, 1, 0]; // 100%, 75%, 50%, 25%, 0%
    for (let i = 0; i < students.length; i++) {
      for (let j = 0; j < correctCounts[i]; j++) {
        stateManager.submitAnswer(
          session.sessionId,
          students[i].id,
          quiz.questions[j].id,
          quiz.questions[j].correct_answer
        );
      }
      // Fill remaining with wrong answers
      for (let j = correctCounts[i]; j < 4; j++) {
        stateManager.submitAnswer(session.sessionId, students[i].id, quiz.questions[j].id, "WRONG");
      }
      stateManager.finishQuiz(session.sessionId, students[i].id);
    }

    // Verify individual scores
    const sessionStudents = stateManager.getSessionStudents(session.sessionId);
    expect(sessionStudents).toHaveLength(5);

    const scores = sessionStudents.map((s) => s.score).sort((a, b) => b - a);
    expect(scores).toEqual([100, 75, 50, 25, 0]);
  });

  it("should provide per-question answer distribution", async () => {
    const students = [];
    for (let i = 0; i < 4; i++) {
      const s = await createTestStudent({ num: 110 + i });
      students.push(s);
      stateManager.createStudentState(session.sessionId, s.id);
    }

    // All students answer Q1 — 3 correct, 1 wrong
    stateManager.submitAnswer(session.sessionId, students[0].id, quiz.questions[0].id, quiz.questions[0].correct_answer);
    stateManager.submitAnswer(session.sessionId, students[1].id, quiz.questions[0].id, quiz.questions[0].correct_answer);
    stateManager.submitAnswer(session.sessionId, students[2].id, quiz.questions[0].id, quiz.questions[0].correct_answer);
    stateManager.submitAnswer(session.sessionId, students[3].id, quiz.questions[0].id, "WRONG");

    // Get all states to check answers
    const allStates = stateManager.getSessionStudents(session.sessionId);
    const q1Answers = allStates.filter((s) => {
      const state = stateManager.getStudentState(session.sessionId, s.student_id);
      return state.answers[quiz.questions[0].id] !== undefined;
    });

    expect(q1Answers).toHaveLength(4); // all 4 answered Q1
  });

  it("should calculate average score for finished students", async () => {
    const s1 = await createTestStudent({ num: 120 });
    const s2 = await createTestStudent({ num: 121 });

    stateManager.createStudentState(session.sessionId, s1.id);
    stateManager.createStudentState(session.sessionId, s2.id);

    // S1: all correct = 100%
    for (const q of quiz.questions) {
      stateManager.submitAnswer(session.sessionId, s1.id, q.id, q.correct_answer);
    }
    stateManager.finishQuiz(session.sessionId, s1.id);

    // S2: none correct = 0%
    for (const q of quiz.questions) {
      stateManager.submitAnswer(session.sessionId, s2.id, q.id, "WRONG");
    }
    stateManager.finishQuiz(session.sessionId, s2.id);

    // Average should be 50%
    const students = stateManager.getSessionStudents(session.sessionId);
    const finishedScores = students.filter((s) => s.status === "finished").map((s) => s.score);
    const avg = finishedScores.reduce((a, b) => a + b, 0) / finishedScores.length;

    expect(avg).toBe(50);
  });
});

// ═══════════════════════════════════════════════════════
// DATABASE INTEGRITY
// ═══════════════════════════════════════════════════════
describe("Database Integrity", () => {
  it("should enforce foreign key constraints", async () => {
    // Try to create a quiz with non-existent teacher_id
    expect(() => {
      dbModule.run(
        "INSERT INTO quizzes (id, teacher_id, title, settings, created_at) VALUES (?, ?, ?, '{}', ?)",
        [uuidv4(), 99999, "Bad Quiz", Date.now()]
      );
    }).toThrow(); // FK constraint
  });

  it("should enforce unique session code", async () => {
    const teacher = await createTestTeacher();
    const quiz = createTestQuiz(teacher.id);

    createTestSession(quiz.quizId, { sessionCode: "UNIQUE" });

    expect(() => {
      createTestSession(quiz.quizId, { sessionCode: "UNIQUE" });
    }).toThrow(); // UNIQUE constraint
  });

  it("should enforce unique student per session", async () => {
    const teacher = await createTestTeacher();
    const quiz = createTestQuiz(teacher.id, { questionCount: 3 });
    const session = createTestSession(quiz.quizId, { status: "active" });
    const student = await createTestStudent({ num: 130 });

    stateManager.createStudentState(session.sessionId, student.id);

    // Creating again should return existing (reconnect), not throw
    const state2 = stateManager.createStudentState(session.sessionId, student.id);
    expect(state2.isReconnect).toBe(true);
  });

  it("should enforce valid status values", () => {
    expect(() => {
      dbModule.run(
        `INSERT INTO quiz_sessions (id, quiz_id, session_code, status, created_at)
         VALUES (?, ?, ?, 'invalid_status', ?)`,
        [uuidv4(), uuidv4(), "BAD001", Date.now()]
      );
    }).toThrow(); // CHECK constraint
  });
});
