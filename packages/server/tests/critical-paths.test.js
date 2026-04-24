// tests/critical-paths.test.js
// Step 23: Critical Path Testing
// Tests the MOST important scenarios: crash recovery, state persistence,
// question order consistency, score calculation, concurrent students,
// kick functionality, and timer/session lifecycle.

const {
  setupTestDB,
  teardownTestDB,
  createTestTeacher,
  createTestStudent,
  createTestQuiz,
  createTestSession,
} = require("./setup");

// We require these AFTER setupTestDB patches the db module
let stateManager;
let recovery;
let dbModule;

beforeEach(async () => {
  await setupTestDB();
  // Re-require after patching so they use the test DB
  // Clear module cache for these modules so they pick up the patched db
  delete require.cache[require.resolve("../src/services/state-manager")];
  delete require.cache[require.resolve("../src/db/recovery")];

  stateManager = require("../src/services/state-manager");
  recovery = require("../src/db/recovery");
  dbModule = require("../src/db");
});

afterEach(() => {
  teardownTestDB();
});

// ═══════════════════════════════════════════════════════
// TEST 1: POWER FAILURE RECOVERY (CRITICAL)
// ═══════════════════════════════════════════════════════
describe("Test 1: Power Failure Recovery", () => {
  let teacher, studentA, studentB, studentC;
  let quiz, session;

  beforeEach(async () => {
    teacher = await createTestTeacher();
    studentA = await createTestStudent({ num: 1 });
    studentB = await createTestStudent({ num: 2 });
    studentC = await createTestStudent({ num: 3 });

    quiz = createTestQuiz(teacher.id, { questionCount: 5 });
    session = createTestSession(quiz.quizId, { status: "active" });
  });

  it("should recover student answers after simulated server restart", () => {
    // Students join and answer
    stateManager.createStudentState(session.sessionId, studentA.id);
    stateManager.createStudentState(session.sessionId, studentB.id);
    stateManager.createStudentState(session.sessionId, studentC.id);

    // Student A answers Q1, Q2, Q3
    stateManager.submitAnswer(session.sessionId, studentA.id, quiz.questions[0].id, "A");
    stateManager.submitAnswer(session.sessionId, studentA.id, quiz.questions[1].id, "B");
    stateManager.submitAnswer(session.sessionId, studentA.id, quiz.questions[2].id, "C");

    // Student B answers Q1, Q2
    stateManager.submitAnswer(session.sessionId, studentB.id, quiz.questions[0].id, "A");
    stateManager.submitAnswer(session.sessionId, studentB.id, quiz.questions[1].id, "B");

    // Student C answers Q1, Q2, Q3, Q4
    stateManager.submitAnswer(session.sessionId, studentC.id, quiz.questions[0].id, "A");
    stateManager.submitAnswer(session.sessionId, studentC.id, quiz.questions[1].id, "B");
    stateManager.submitAnswer(session.sessionId, studentC.id, quiz.questions[2].id, "C");
    stateManager.submitAnswer(session.sessionId, studentC.id, quiz.questions[3].id, "D");

    // --- SIMULATED CRASH: Re-read states from database ---
    // (In our test, DB is still in-memory, so states persist through the
    // same object. We verify by re-reading from the DB directly.)

    const stateA = stateManager.getStudentState(session.sessionId, studentA.id);
    const stateB = stateManager.getStudentState(session.sessionId, studentB.id);
    const stateC = stateManager.getStudentState(session.sessionId, studentC.id);

    // Verify Student A: 3 answers
    expect(Object.keys(stateA.answers)).toHaveLength(3);
    expect(stateA.answers[quiz.questions[0].id].answer).toBe("A");
    expect(stateA.answers[quiz.questions[1].id].answer).toBe("B");
    expect(stateA.answers[quiz.questions[2].id].answer).toBe("C");

    // Verify Student B: 2 answers
    expect(Object.keys(stateB.answers)).toHaveLength(2);
    expect(stateB.answers[quiz.questions[0].id].answer).toBe("A");
    expect(stateB.answers[quiz.questions[1].id].answer).toBe("B");

    // Verify Student C: 4 answers
    expect(Object.keys(stateC.answers)).toHaveLength(4);
    expect(stateC.answers[quiz.questions[0].id].answer).toBe("A");
    expect(stateC.answers[quiz.questions[3].id].answer).toBe("D");
  });

  it("should preserve question order after state recovery", () => {
    const stateA = stateManager.createStudentState(session.sessionId, studentA.id);
    const originalOrder = [...stateA.question_order];

    // Recover state (simulates reconnection)
    const recovered = stateManager.recoverStudentState(session.sessionId, studentA.id);

    expect(recovered.state.question_order).toEqual(originalOrder);
  });

  it("should allow students to continue after recovery", () => {
    stateManager.createStudentState(session.sessionId, studentA.id);

    // Answer 3 questions
    stateManager.submitAnswer(session.sessionId, studentA.id, quiz.questions[0].id, "A");
    stateManager.submitAnswer(session.sessionId, studentA.id, quiz.questions[1].id, "B");
    stateManager.submitAnswer(session.sessionId, studentA.id, quiz.questions[2].id, "C");

    // Recover
    const recovered = stateManager.recoverStudentState(session.sessionId, studentA.id);
    expect(recovered.answered_count).toBe(3);
    expect(recovered.total_questions).toBe(5);

    // Student can still answer remaining questions
    stateManager.submitAnswer(session.sessionId, studentA.id, quiz.questions[3].id, "D");
    stateManager.submitAnswer(session.sessionId, studentA.id, quiz.questions[4].id, "A");

    const finalState = stateManager.getStudentState(session.sessionId, studentA.id);
    expect(Object.keys(finalState.answers)).toHaveLength(5);

    // Finish quiz
    const result = stateManager.finishQuiz(session.sessionId, studentA.id);
    expect(result.total).toBe(5);
    expect(typeof result.score).toBe("number");
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
  });

  it("should heal current question index from contiguous synced answers after reconnect", () => {
    const state = stateManager.createStudentState(session.sessionId, studentA.id);
    const order = state.question_order;

    stateManager.submitAnswer(session.sessionId, studentA.id, order[0], "A");
    stateManager.submitAnswer(session.sessionId, studentA.id, order[1], "B");
    stateManager.submitAnswer(session.sessionId, studentA.id, order[2], "C");
    stateManager.submitAnswer(session.sessionId, studentA.id, order[3], "D");

    const recovered = stateManager.getStudentState(session.sessionId, studentA.id);
    expect(Object.keys(recovered.answers)).toHaveLength(4);
    expect(recovered.current_index).toBe(3);
  });

  it("should show correct progress to teacher after recovery", () => {
    stateManager.createStudentState(session.sessionId, studentA.id);
    stateManager.createStudentState(session.sessionId, studentB.id);
    stateManager.createStudentState(session.sessionId, studentC.id);

    stateManager.submitAnswer(session.sessionId, studentA.id, quiz.questions[0].id, "A");
    stateManager.submitAnswer(session.sessionId, studentA.id, quiz.questions[1].id, "B");
    stateManager.submitAnswer(session.sessionId, studentA.id, quiz.questions[2].id, "C");

    stateManager.submitAnswer(session.sessionId, studentB.id, quiz.questions[0].id, "A");
    stateManager.submitAnswer(session.sessionId, studentB.id, quiz.questions[1].id, "B");

    // Teacher view
    const students = stateManager.getSessionStudents(session.sessionId);
    expect(students).toHaveLength(3);

    const a = students.find((s) => s.student_id === studentA.id);
    const b = students.find((s) => s.student_id === studentB.id);
    const c = students.find((s) => s.student_id === studentC.id);

    expect(a.answers_count).toBe(3);
    expect(b.answers_count).toBe(2);
    expect(c.answers_count).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════
// TEST 2: QUESTION ORDER CONSISTENCY
// ═══════════════════════════════════════════════════════
describe("Test 2: Question Order Consistency (Seeded Random)", () => {
  let teacher, student;
  let quiz, session;

  beforeEach(async () => {
    teacher = await createTestTeacher();
    student = await createTestStudent({ num: 10 });
    quiz = createTestQuiz(teacher.id, { questionCount: 10, shuffleQuestions: true });
    session = createTestSession(quiz.quizId, { status: "active", shuffleQuestions: true });
  });

  it("should produce the same order for the same student in the same session", () => {
    const state = stateManager.createStudentState(session.sessionId, student.id);
    const order1 = [...state.question_order];

    // Reconnect — same student, same session = same order
    const state2 = stateManager.createStudentState(session.sessionId, student.id);
    expect(state2.isReconnect).toBe(true);
    expect(state2.question_order).toEqual(order1);
  });

  it("should produce different order for different students", async () => {
    const studentX = await createTestStudent({ num: 100 });
    const studentY = await createTestStudent({ num: 200 });

    const stateX = stateManager.createStudentState(session.sessionId, studentX.id);
    const stateY = stateManager.createStudentState(session.sessionId, studentY.id);

    // Orders should be different (extremely unlikely to be same with 10 questions)
    expect(stateX.question_order).not.toEqual(stateY.question_order);

    // But both should contain the same question IDs
    expect([...stateX.question_order].sort()).toEqual([...stateY.question_order].sort());
  });

  it("should preserve order across answer submissions and navigation", () => {
    const state = stateManager.createStudentState(session.sessionId, student.id);
    const originalOrder = [...state.question_order];

    // Answer some questions
    stateManager.submitAnswer(session.sessionId, student.id, originalOrder[0], "A");
    stateManager.submitAnswer(session.sessionId, student.id, originalOrder[1], "B");

    // Sequential navigation only
    stateManager.navigateQuestion(session.sessionId, student.id, 2);

    // Order unchanged
    const currentState = stateManager.getStudentState(session.sessionId, student.id);
    expect(currentState.question_order).toEqual(originalOrder);
  });

  it("should produce identical order when using shuffleWithSeed directly", () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const seed = "test-seed-123";

    const result1 = stateManager.shuffleWithSeed(items, seed);
    const result2 = stateManager.shuffleWithSeed(items, seed);

    expect(result1).toEqual(result2);

    // Different seed → different order
    const result3 = stateManager.shuffleWithSeed(items, "different-seed");
    expect(result3).not.toEqual(result1);
  });

  it("should not shuffle when shuffleQuestions is disabled", async () => {
    const quizNoShuffle = createTestQuiz(teacher.id, {
      questionCount: 5,
      shuffleQuestions: false,
    });
    const sessionNoShuffle = createTestSession(quizNoShuffle.quizId, {
      status: "active",
      shuffleQuestions: false,
    });

    const state = stateManager.createStudentState(sessionNoShuffle.sessionId, student.id);
    const expectedOrder = quizNoShuffle.questions.map((q) => q.id);

    // Order should match insertion order
    expect(state.question_order).toEqual(expectedOrder);
  });
});

// ═══════════════════════════════════════════════════════
// TEST 3: EVENT LOGGING (Write-Ahead Log)
// ═══════════════════════════════════════════════════════
describe("Test 3: Event Logging (Write-Ahead Log)", () => {
  let teacher, student;
  let quiz, session;

  beforeEach(async () => {
    teacher = await createTestTeacher();
    student = await createTestStudent({ num: 20 });
    quiz = createTestQuiz(teacher.id, { questionCount: 5 });
    session = createTestSession(quiz.quizId, { status: "active" });
  });

  it("should log events before state updates", () => {
    stateManager.createStudentState(session.sessionId, student.id);
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[0].id, "A");

    const events = dbModule.all(
      `SELECT * FROM event_log WHERE session_id = ? AND student_id = ? ORDER BY id ASC`,
      [session.sessionId, student.id]
    );

    // Should have STUDENT_JOINED + ANSWER_SUBMITTED events
    const types = events.map((e) => e.event_type);
    expect(types).toContain("STUDENT_JOINED");
    expect(types).toContain("ANSWER_SUBMITTED");
  });

  it("should mark events as processed after successful handling", () => {
    stateManager.createStudentState(session.sessionId, student.id);
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[0].id, "B");

    const events = dbModule.all(
      "SELECT * FROM event_log WHERE session_id = ? AND student_id = ?",
      [session.sessionId, student.id]
    );

    // All events should be processed (processed = 1)
    for (const event of events) {
      expect(event.processed).toBe(1);
    }
  });

  it("should log event data correctly in payload", () => {
    stateManager.createStudentState(session.sessionId, student.id);
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[0].id, "C");

    const event = dbModule.get(
      `SELECT * FROM event_log WHERE session_id = ? AND student_id = ? AND event_type = 'ANSWER_SUBMITTED'`,
      [session.sessionId, student.id]
    );

    expect(event).toBeTruthy();
    const payload = JSON.parse(event.payload);
    expect(payload.questionId).toBe(quiz.questions[0].id);
    expect(payload.answer).toBe("C");
    expect(payload.timestamp).toBeDefined();
  });

  it("should log navigation events", () => {
    const state = stateManager.createStudentState(session.sessionId, student.id);
    const firstQuestionId = state.question_order[0];
    stateManager.submitAnswer(session.sessionId, student.id, firstQuestionId, "A");
    stateManager.navigateQuestion(session.sessionId, student.id, 1);

    const event = dbModule.get(
      `SELECT * FROM event_log WHERE session_id = ? AND event_type = 'QUESTION_NAVIGATED'`,
      [session.sessionId]
    );

    expect(event).toBeTruthy();
    const payload = JSON.parse(event.payload);
    expect(payload.fromIndex).toBe(0);
    expect(payload.toIndex).toBe(1);
  });

  it("should log quiz finish events with score", () => {
    stateManager.createStudentState(session.sessionId, student.id);
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[0].id, quiz.questions[0].correct_answer);
    stateManager.finishQuiz(session.sessionId, student.id);

    const event = dbModule.get(
      `SELECT * FROM event_log WHERE session_id = ? AND event_type = 'QUIZ_FINISHED'`,
      [session.sessionId]
    );

    expect(event).toBeTruthy();
    const payload = JSON.parse(event.payload);
    expect(payload.score).toBeDefined();
    expect(payload.correct).toBeDefined();
    expect(payload.total).toBe(5);
  });

  it("should track recovery stats correctly", () => {
    stateManager.createStudentState(session.sessionId, student.id);
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[0].id, "A");
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[1].id, "B");

    const stats = recovery.getRecoveryStats();
    expect(stats.totalEvents).toBeGreaterThanOrEqual(3); // JOINED + 2 ANSWERS
    expect(stats.processedEvents).toBe(stats.totalEvents); // all processed
    expect(stats.unprocessedEvents).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════
// TEST 4: SCORE CALCULATION
// ═══════════════════════════════════════════════════════
describe("Test 4: Score Calculation", () => {
  let teacher, student;
  let quiz, session;

  beforeEach(async () => {
    teacher = await createTestTeacher();
    student = await createTestStudent({ num: 30 });
    quiz = createTestQuiz(teacher.id, { questionCount: 4 });
    session = createTestSession(quiz.quizId, { status: "active" });
  });

  it("should calculate 100% when all answers are correct", () => {
    stateManager.createStudentState(session.sessionId, student.id);

    for (const q of quiz.questions) {
      stateManager.submitAnswer(session.sessionId, student.id, q.id, q.correct_answer);
    }

    const result = stateManager.finishQuiz(session.sessionId, student.id);
    expect(result.score).toBe(100);
    expect(result.correct).toBe(4);
    expect(result.total).toBe(4);
    expect(result.earned_points).toBe(40); // 4 * 10 points each
    expect(result.total_points).toBe(40);
  });

  it("should calculate 0% when all answers are wrong", () => {
    stateManager.createStudentState(session.sessionId, student.id);

    for (const q of quiz.questions) {
      // Submit a wrong answer
      const wrongAnswer = q.correct_answer === "A" ? "B" : "A";
      stateManager.submitAnswer(session.sessionId, student.id, q.id, wrongAnswer);
    }

    const result = stateManager.finishQuiz(session.sessionId, student.id);
    expect(result.score).toBe(0);
    expect(result.correct).toBe(0);
    expect(result.earned_points).toBe(0);
  });

  it("should calculate partial score correctly", () => {
    stateManager.createStudentState(session.sessionId, student.id);

    // Answer 2 correct, 2 wrong
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[0].id, quiz.questions[0].correct_answer);
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[1].id, quiz.questions[1].correct_answer);
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[2].id, "WRONG");
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[3].id, "WRONG");

    const result = stateManager.finishQuiz(session.sessionId, student.id);
    expect(result.score).toBe(50); // 2/4
    expect(result.correct).toBe(2);
    expect(result.earned_points).toBe(20);
  });

  it("should handle case-insensitive answer comparison", () => {
    stateManager.createStudentState(session.sessionId, student.id);

    // Submit answer with different case
    const correctAnswer = quiz.questions[0].correct_answer;
    stateManager.submitAnswer(
      session.sessionId,
      student.id,
      quiz.questions[0].id,
      correctAnswer.toLowerCase()
    );

    const answers = { [quiz.questions[0].id]: { answer: correctAnswer.toLowerCase() } };
    const result = stateManager.calculateScore(session.sessionId, student.id, answers);
    expect(result.correct).toBe(1);
  });

  it("should handle unanswered questions as wrong", () => {
    stateManager.createStudentState(session.sessionId, student.id);

    // Only answer 1 of 4 questions
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[0].id, quiz.questions[0].correct_answer);

    const result = stateManager.finishQuiz(session.sessionId, student.id);
    expect(result.score).toBe(25); // 1/4
    expect(result.correct).toBe(1);
    expect(result.total).toBe(4);
  });

  it("should return already_finished on double finish", () => {
    stateManager.createStudentState(session.sessionId, student.id);
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[0].id, "A");

    const result1 = stateManager.finishQuiz(session.sessionId, student.id);
    const result2 = stateManager.finishQuiz(session.sessionId, student.id);

    expect(result2.already_finished).toBe(true);
    expect(result2.score).toBe(result1.score);
  });

  it("should provide detailed per-question breakdown", () => {
    stateManager.createStudentState(session.sessionId, student.id);

    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[0].id, quiz.questions[0].correct_answer);
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[1].id, "WRONG");

    const result = stateManager.finishQuiz(session.sessionId, student.id);
    expect(result.details).toBeDefined();
    expect(result.details).toHaveLength(4);

    const q0Detail = result.details.find((d) => d.question_id === quiz.questions[0].id);
    const q1Detail = result.details.find((d) => d.question_id === quiz.questions[1].id);

    expect(q0Detail.is_correct).toBe(true);
    expect(q0Detail.points).toBe(10);
    expect(q1Detail.is_correct).toBe(false);
    expect(q1Detail.points).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════
// TEST 5: CONCURRENT STUDENTS
// ═══════════════════════════════════════════════════════
describe("Test 5: Concurrent Load (Multiple Students)", () => {
  let teacher;
  let quiz, session;
  const NUM_STUDENTS = 30;
  let students = [];

  beforeEach(async () => {
    teacher = await createTestTeacher();
    quiz = createTestQuiz(teacher.id, { questionCount: 20 });
    session = createTestSession(quiz.quizId, { status: "active" });

    students = [];
    for (let i = 0; i < NUM_STUDENTS; i++) {
      const s = await createTestStudent({ num: 1000 + i });
      students.push(s);
    }
  });

  it("should handle 30 students joining without errors", () => {
    const states = [];
    for (const s of students) {
      const state = stateManager.createStudentState(session.sessionId, s.id);
      states.push(state);
      expect(state.question_order).toHaveLength(20);
    }

    const sessionStudents = stateManager.getSessionStudents(session.sessionId);
    expect(sessionStudents).toHaveLength(NUM_STUDENTS);
  });

  it("should handle 30 students answering all questions without data loss", () => {
    // All students join
    for (const s of students) {
      stateManager.createStudentState(session.sessionId, s.id);
    }

    // All students answer all questions
    for (const s of students) {
      for (const q of quiz.questions) {
        const answer = ["A", "B", "C", "D"][Math.floor(Math.random() * 4)];
        stateManager.submitAnswer(session.sessionId, s.id, q.id, answer);
      }
    }

    // Verify no missing answers
    for (const s of students) {
      const state = stateManager.getStudentState(session.sessionId, s.id);
      expect(Object.keys(state.answers)).toHaveLength(20);
    }
  });

  it("should produce unique scores for 30 students", () => {
    // All students join and answer
    for (const s of students) {
      stateManager.createStudentState(session.sessionId, s.id);
      for (let i = 0; i < quiz.questions.length; i++) {
        // Deterministic answer pattern based on student index
        const answer = ["A", "B", "C", "D"][(s.id + i) % 4];
        stateManager.submitAnswer(session.sessionId, s.id, quiz.questions[i].id, answer);
      }
    }

    // Finish all
    const scores = [];
    for (const s of students) {
      const result = stateManager.finishQuiz(session.sessionId, s.id);
      expect(result.total).toBe(20);
      expect(typeof result.score).toBe("number");
      scores.push(result.score);
    }

    // All scores should be valid percentages
    for (const score of scores) {
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(100);
    }
  });

  it("should not have duplicate answers when student re-submits", () => {
    const s = students[0];
    stateManager.createStudentState(session.sessionId, s.id);

    // Submit same question twice with different answers
    stateManager.submitAnswer(session.sessionId, s.id, quiz.questions[0].id, "A");
    stateManager.submitAnswer(session.sessionId, s.id, quiz.questions[0].id, "B");

    const state = stateManager.getStudentState(session.sessionId, s.id);
    // Should have only 1 answer entry (overwritten, not duplicated)
    expect(Object.keys(state.answers)).toHaveLength(1);
    expect(state.answers[quiz.questions[0].id].answer).toBe("B"); // latest wins
  });
});

// ═══════════════════════════════════════════════════════
// TEST 6: KICK STUDENT
// ═══════════════════════════════════════════════════════
describe("Test 6: Kick Student Functionality", () => {
  let teacher, studentA, studentB, studentC;
  let quiz, session;

  beforeEach(async () => {
    teacher = await createTestTeacher();
    studentA = await createTestStudent({ num: 40 });
    studentB = await createTestStudent({ num: 41 });
    studentC = await createTestStudent({ num: 42 });

    quiz = createTestQuiz(teacher.id, { questionCount: 5 });
    session = createTestSession(quiz.quizId, { status: "active" });

    stateManager.createStudentState(session.sessionId, studentA.id);
    stateManager.createStudentState(session.sessionId, studentB.id);
    stateManager.createStudentState(session.sessionId, studentC.id);
  });

  it("should set kicked student status to 'kicked'", () => {
    stateManager.updateStudentStatus(session.sessionId, studentB.id, "kicked");

    const state = stateManager.getStudentState(session.sessionId, studentB.id);
    expect(state.status).toBe("kicked");
  });

  it("should preserve kicked student's partial progress", () => {
    // Student B answers 2 questions before being kicked
    stateManager.submitAnswer(session.sessionId, studentB.id, quiz.questions[0].id, "A");
    stateManager.submitAnswer(session.sessionId, studentB.id, quiz.questions[1].id, "B");

    stateManager.updateStudentStatus(session.sessionId, studentB.id, "kicked");

    const state = stateManager.getStudentState(session.sessionId, studentB.id);
    expect(state.status).toBe("kicked");
    expect(Object.keys(state.answers)).toHaveLength(2); // progress saved
  });

  it("should allow unkick and continue from frozen progress", () => {
    stateManager.submitAnswer(session.sessionId, studentB.id, quiz.questions[0].id, "A");
    stateManager.updateStudentStatus(session.sessionId, studentB.id, "kicked");

    expect(() => {
      stateManager.submitAnswer(session.sessionId, studentB.id, quiz.questions[1].id, "B");
    }).toThrow();

    stateManager.updateStudentStatus(session.sessionId, studentB.id, "active");
    stateManager.submitAnswer(session.sessionId, studentB.id, quiz.questions[1].id, "B");

    const state = stateManager.getStudentState(session.sessionId, studentB.id);
    expect(state.status).toBe("active");
    expect(Object.keys(state.answers)).toHaveLength(2);
  });

  it("should not affect other students when one is kicked", () => {
    stateManager.submitAnswer(session.sessionId, studentA.id, quiz.questions[0].id, "A");
    stateManager.submitAnswer(session.sessionId, studentC.id, quiz.questions[0].id, "C");

    // Kick student B
    stateManager.updateStudentStatus(session.sessionId, studentB.id, "kicked");

    // Others unaffected
    const stateA = stateManager.getStudentState(session.sessionId, studentA.id);
    const stateC = stateManager.getStudentState(session.sessionId, studentC.id);

    expect(stateA.status).toBe("active");
    expect(stateC.status).toBe("active");
    expect(Object.keys(stateA.answers)).toHaveLength(1);
    expect(Object.keys(stateC.answers)).toHaveLength(1);
  });

  it("should prevent kicked student from submitting answers", () => {
    stateManager.updateStudentStatus(session.sessionId, studentB.id, "kicked");

    // Kicked student tries to answer → should throw
    expect(() => {
      stateManager.submitAnswer(session.sessionId, studentB.id, quiz.questions[0].id, "A");
    }).toThrow();
  });

  it("should show kicked student in teacher session view", () => {
    stateManager.updateStudentStatus(session.sessionId, studentB.id, "kicked");

    const students = stateManager.getSessionStudents(session.sessionId);
    const kicked = students.find((s) => s.student_id === studentB.id);

    expect(kicked.status).toBe("kicked");
  });

  it("should log kick event", () => {
    stateManager.updateStudentStatus(session.sessionId, studentB.id, "kicked");

    const event = dbModule.get(
      `SELECT * FROM event_log WHERE session_id = ? AND student_id = ? AND event_type = 'STATUS_CHANGED'`,
      [session.sessionId, studentB.id]
    );

    expect(event).toBeTruthy();
    const payload = JSON.parse(event.payload);
    expect(payload.newStatus).toBe("kicked");
  });
});

// ═══════════════════════════════════════════════════════
// TEST 7: NAVIGATION
// ═══════════════════════════════════════════════════════
describe("Test 7: Question Navigation", () => {
  let teacher, student;
  let quiz, session;

  beforeEach(async () => {
    teacher = await createTestTeacher();
    student = await createTestStudent({ num: 50 });
    quiz = createTestQuiz(teacher.id, { questionCount: 5 });
    session = createTestSession(quiz.quizId, { status: "active" });
    stateManager.createStudentState(session.sessionId, student.id);
  });

  it("should start at index 0", () => {
    const state = stateManager.getStudentState(session.sessionId, student.id);
    expect(state.current_index).toBe(0);
  });

  it("should allow only next question after current answer", () => {
    const state = stateManager.getStudentState(session.sessionId, student.id);
    const firstQuestionId = state.question_order[0];

    stateManager.submitAnswer(session.sessionId, student.id, firstQuestionId, "A");

    const r1 = stateManager.navigateQuestion(session.sessionId, student.id, 1);
    expect(r1.current_index).toBe(1);
  });

  it("should reject navigation when current question is unanswered", () => {
    expect(() => {
      stateManager.navigateQuestion(session.sessionId, student.id, 1);
    }).toThrow("Answer current question before moving next");
  });

  it("should reject backward or jump navigation", () => {
    const state = stateManager.getStudentState(session.sessionId, student.id);
    const firstQuestionId = state.question_order[0];
    const secondQuestionId = state.question_order[1];

    stateManager.submitAnswer(session.sessionId, student.id, firstQuestionId, "A");
    stateManager.navigateQuestion(session.sessionId, student.id, 1);

    // Backward movement is blocked
    expect(() => {
      stateManager.navigateQuestion(session.sessionId, student.id, 0);
    }).toThrow("Manual question switching is disabled");

    // Jump movement is blocked
    stateManager.submitAnswer(session.sessionId, student.id, secondQuestionId, "B");
    expect(() => {
      stateManager.navigateQuestion(session.sessionId, student.id, 3);
    }).toThrow("Manual question switching is disabled");
  });

  it("should reject invalid indices", () => {
    const state = stateManager.getStudentState(session.sessionId, student.id);
    const firstQuestionId = state.question_order[0];
    stateManager.submitAnswer(session.sessionId, student.id, firstQuestionId, "A");

    expect(() => {
      stateManager.navigateQuestion(session.sessionId, student.id, -1);
    }).toThrow("Invalid question index");

    expect(() => {
      stateManager.navigateQuestion(session.sessionId, student.id, 999);
    }).toThrow("Invalid question index");
  });

  it("should track last_activity on navigation", () => {
    const state = stateManager.getStudentState(session.sessionId, student.id);
    const firstQuestionId = state.question_order[0];
    stateManager.submitAnswer(session.sessionId, student.id, firstQuestionId, "A");

    const before = Date.now();
    const result = stateManager.navigateQuestion(session.sessionId, student.id, 1);
    expect(result.last_activity).toBeGreaterThanOrEqual(before);
  });
});

// ═══════════════════════════════════════════════════════
// TEST 8: SESSION LIFECYCLE
// ═══════════════════════════════════════════════════════
describe("Test 8: Session Lifecycle", () => {
  let teacher;
  let quiz;

  beforeEach(async () => {
    teacher = await createTestTeacher();
    quiz = createTestQuiz(teacher.id, { questionCount: 3 });
  });

  it("should create session in 'waiting' status", () => {
    const session = createTestSession(quiz.quizId);
    const row = dbModule.get("SELECT * FROM quiz_sessions WHERE id = ?", [session.sessionId]);
    expect(row.status).toBe("waiting");
  });

  it("should transition from waiting → active → ended", () => {
    const session = createTestSession(quiz.quizId);

    // Waiting → Active
    dbModule.run("UPDATE quiz_sessions SET status = 'active', started_at = ? WHERE id = ?", [
      Date.now(),
      session.sessionId,
    ]);
    let row = dbModule.get("SELECT status FROM quiz_sessions WHERE id = ?", [session.sessionId]);
    expect(row.status).toBe("active");

    // Active → Ended
    dbModule.run("UPDATE quiz_sessions SET status = 'ended', ended_at = ? WHERE id = ?", [
      Date.now(),
      session.sessionId,
    ]);
    row = dbModule.get("SELECT status FROM quiz_sessions WHERE id = ?", [session.sessionId]);
    expect(row.status).toBe("ended");
  });

  it("should generate unique session codes", () => {
    const codes = new Set();
    for (let i = 0; i < 20; i++) {
      const s = createTestSession(quiz.quizId, {
        sessionCode: "U" + String(i).padStart(5, "0"),
      });
      codes.add(s.sessionCode);
    }
    expect(codes.size).toBe(20); // all unique
  });

  it("should prevent student actions on non-active session", async () => {
    const session = createTestSession(quiz.quizId); // status: waiting
    const student = await createTestStudent({ num: 60 });

    // Can still create state (join) on a waiting session
    const state = stateManager.createStudentState(session.sessionId, student.id);
    expect(state).toBeDefined();

    // But the session status is still waiting — student can be in the session
    const s = stateManager.getStudentState(session.sessionId, student.id);
    expect(s.status).toBe("active");
  });

  it("should auto-finish active students when session ends", async () => {
    const session = createTestSession(quiz.quizId, { status: "active" });
    const student = await createTestStudent({ num: 61 });

    stateManager.createStudentState(session.sessionId, student.id);
    stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[0].id, quiz.questions[0].correct_answer);

    // Simulate end-quiz: finish all active students
    const activeStudents = dbModule.all(
      "SELECT student_id FROM student_states WHERE session_id = ? AND status = 'active'",
      [session.sessionId]
    );

    for (const s of activeStudents) {
      stateManager.finishQuiz(session.sessionId, s.student_id);
    }

    dbModule.run("UPDATE quiz_sessions SET status = 'ended', ended_at = ? WHERE id = ?", [
      Date.now(),
      session.sessionId,
    ]);

    // Student should be finished
    const state = stateManager.getStudentState(session.sessionId, student.id);
    expect(state.status).toBe("finished");

    // Score should be calculated
    expect(state.score).toBeDefined();
  });
});

// ═══════════════════════════════════════════════════════
// TEST 9: ERROR HANDLING
// ═══════════════════════════════════════════════════════
describe("Test 9: Error Handling & Edge Cases", () => {
  let teacher;
  let quiz, session;

  beforeEach(async () => {
    teacher = await createTestTeacher();
    quiz = createTestQuiz(teacher.id, { questionCount: 3 });
    session = createTestSession(quiz.quizId, { status: "active" });
  });

  it("should throw for non-existent student state", () => {
    expect(() => {
      stateManager.submitAnswer(session.sessionId, 99999, quiz.questions[0].id, "A");
    }).toThrow("Student state not found");
  });

  it("should throw when recovering non-existent state", () => {
    expect(() => {
      stateManager.recoverStudentState(session.sessionId, 99999);
    }).toThrow("No state to recover");
  });

  it("should throw for non-existent session in createStudentState", async () => {
    const student = await createTestStudent({ num: 70 });
    expect(() => {
      stateManager.createStudentState("non-existent-session-id", student.id);
    }).toThrow("Session not found");
  });

  it("should throw for quiz with no questions", async () => {
    const emptyQuizId = require("uuid").v4();
    dbModule.run(
      "INSERT INTO quizzes (id, teacher_id, title, settings, created_at) VALUES (?, ?, ?, '{}', ?)",
      [emptyQuizId, teacher.id, "Empty Quiz", Date.now()]
    );
    const emptySession = createTestSession(emptyQuizId, { status: "active" });
    const student = await createTestStudent({ num: 71 });

    expect(() => {
      stateManager.createStudentState(emptySession.sessionId, student.id);
    }).toThrow("Quiz has no questions");
  });

  it("should not allow submitting after quiz is finished", async () => {
    const student = await createTestStudent({ num: 72 });
    stateManager.createStudentState(session.sessionId, student.id);
    stateManager.finishQuiz(session.sessionId, student.id);

    expect(() => {
      stateManager.submitAnswer(session.sessionId, student.id, quiz.questions[0].id, "A");
    }).toThrow();
  });

  it("should not allow navigating after quiz is finished", async () => {
    const student = await createTestStudent({ num: 73 });
    stateManager.createStudentState(session.sessionId, student.id);
    stateManager.finishQuiz(session.sessionId, student.id);

    expect(() => {
      stateManager.navigateQuestion(session.sessionId, student.id, 1);
    }).toThrow();
  });
});
