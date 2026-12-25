// packages/server/src/services/state-manager.js
// State Manager Service - Step 8
// CRITICAL: Crash-safe state management for student quiz progress

const { v4: uuidv4 } = require("uuid");
const seedrandom = require("seedrandom");
const { run, get, all } = require("../db");
const { logEvent, markEventProcessed } = require("../db/recovery");

/**
 * Shuffle array with a deterministic seed
 * Same seed = same shuffle order every time
 * @param {Array} array - Array to shuffle
 * @param {string} seed - Seed for random number generator
 * @returns {Array} Shuffled array (new array, doesn't modify original)
 */
function shuffleWithSeed(array, seed) {
  const rng = seedrandom(seed);
  const shuffled = [...array];
  
  // Fisher-Yates shuffle with seeded random
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  
  return shuffled;
}

/**
 * Create a new student state when they join a quiz session
 * @param {string} sessionId - The quiz session ID
 * @param {number} studentId - The student's user ID
 * @returns {Object} The created student state
 */
function createStudentState(sessionId, studentId) {
  // Check if student already has a state for this session
  const existing = get(
    "SELECT * FROM student_states WHERE session_id = ? AND student_id = ?",
    [sessionId, studentId]
  );
  
  if (existing) {
    // Return existing state (for reconnection)
    return {
      ...existing,
      question_order: JSON.parse(existing.question_order || "[]"),
      answers: JSON.parse(existing.answers || "{}"),
      question_times: JSON.parse(existing.question_times || "{}"),
      isReconnect: true,
    };
  }
  
  // Get session info
  const session = get(
    `SELECT qs.id, qs.quiz_id, qs.settings, q.settings as quiz_settings
     FROM quiz_sessions qs
     JOIN quizzes q ON q.id = qs.quiz_id
     WHERE qs.id = ?`,
    [sessionId]
  );
  
  if (!session) {
    throw new Error("Session not found");
  }
  
  // Get all question IDs for this quiz
  const questions = all(
    "SELECT id FROM questions WHERE quiz_id = ? ORDER BY order_index ASC",
    [session.quiz_id]
  );
  
  if (questions.length === 0) {
    throw new Error("Quiz has no questions");
  }
  
  const questionIds = questions.map(q => q.id);
  
  // Check if we should shuffle questions
  const sessionSettings = JSON.parse(session.settings || "{}");
  const shouldShuffle = sessionSettings.shuffleQuestions !== false;
  
  // Generate question order
  let questionOrder;
  if (shouldShuffle) {
    // Create deterministic seed from session + student
    const seed = `${sessionId}-${studentId}`;
    questionOrder = shuffleWithSeed(questionIds, seed);
  } else {
    questionOrder = questionIds;
  }
  
  // Create state record
  const stateId = uuidv4();
  const now = Date.now();
  
  // Log event FIRST (write-ahead logging)
  const eventId = logEvent("STUDENT_JOINED", sessionId, studentId, {
    stateId,
    questionOrder,
    timestamp: now,
  });
  
  // Insert state
  run(
    `INSERT INTO student_states (id, session_id, student_id, status, question_order, current_index, answers, question_times, started_at, last_activity)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [stateId, sessionId, studentId, "active", JSON.stringify(questionOrder), 0, "{}", "{}", now, now]
  );
  
  // Mark event as processed
  markEventProcessed(eventId);
  
  console.log(`📝 Student state created for student ${studentId} in session ${sessionId}`);
  
  return {
    id: stateId,
    session_id: sessionId,
    student_id: studentId,
    status: "active",
    question_order: questionOrder,
    current_index: 0,
    answers: {},
    question_times: {},
    started_at: now,
    last_activity: now,
    isReconnect: false,
  };
}

/**
 * Submit an answer for a question
 * Uses write-ahead logging for crash safety
 * @param {string} sessionId - The quiz session ID
 * @param {number} studentId - The student's user ID
 * @param {string} questionId - The question ID
 * @param {string} answer - The student's answer
 * @returns {Object} Updated state
 */
function normalizeDrawingData(drawingData) {
  if (typeof drawingData !== "string") {
    return null;
  }

  const trimmed = drawingData.trim();
  if (!trimmed) {
    return null;
  }

  if (!trimmed.startsWith("data:image/png;base64,") || trimmed.length > 750000) {
    return null;
  }

  return trimmed;
}

// Student computers can have a wrong clock, so only the age of an answer is taken
// from them. Both arguments come from the same student clock.
function toServerTime(timestamp, sentAt) {
  const age = Number(sentAt) - Number(timestamp);
  return Date.now() - (age > 0 ? age : 0);
}

// An answer that waited in one browser must not replace a newer one from another.
// Answers from the same browser arrive in order and are always accepted.
function hasNewerAnswer(existing, device, answeredAt) {
  return Boolean(existing?.device && device && existing.device !== device && existing.timestamp > answeredAt);
}

function submitAnswer(sessionId, studentId, questionId, answer, options = {}) {
  // Get current state
  const state = get(
    "SELECT * FROM student_states WHERE session_id = ? AND student_id = ?",
    [sessionId, studentId]
  );
  
  if (!state) {
    throw new Error("Student state not found");
  }
  
  if (state.status !== "active") {
    throw new Error(`Cannot submit answer: quiz ${state.status}`);
  }
  
  const now = Date.now();
  const answers = JSON.parse(state.answers || "{}");
  const questionOrder = JSON.parse(state.question_order || "[]");
  const currentIndex = Number(state.current_index || 0);
  const { device } = options;
  const answeredAt = toServerTime(options.timestamp, options.sentAt);

  if (hasNewerAnswer(answers[questionId], device, answeredAt)) {
    return {
      questionId,
      answer: answers[questionId].answer,
      timestamp: answers[questionId].timestamp,
      current_index: currentIndex,
      answers_count: Object.keys(answers).length,
    };
  }
  
  const drawingData = normalizeDrawingData(options.drawingData ?? options.drawing_data);
  const eventId = logEvent("ANSWER_SUBMITTED", sessionId, studentId, {
    questionId,
    answer: answer ?? "",
    drawing_data: drawingData,
    timestamp: answeredAt,
    device,
  });
  
  answers[questionId] = {
    answer: answer == null ? "" : answer,
    timestamp: answeredAt,
    device,
  };

  if (drawingData) {
    answers[questionId].drawing_data = drawingData;
  }

  // If reconnect replay delivers answers before their navigate events,
  // heal the server's current_index to the furthest contiguous answered question.
  let healedCurrentIndex = currentIndex;
  for (let i = 0; i < questionOrder.length; i++) {
    if (!answers[questionOrder[i]]) {
      break;
    }
    healedCurrentIndex = Math.max(healedCurrentIndex, i);
  }
  
  // Update state
  run(
    "UPDATE student_states SET answers = ?, current_index = ?, last_activity = ? WHERE session_id = ? AND student_id = ?",
    [JSON.stringify(answers), healedCurrentIndex, now, sessionId, studentId]
  );
  
  // Mark event as processed
  markEventProcessed(eventId);
  
  return {
    questionId,
    answer,
    timestamp: now,
    current_index: healedCurrentIndex,
    answers_count: Object.keys(answers).length,
  };
}

function extractAnswerValue(answerEntry) {
  if (answerEntry && typeof answerEntry === "object" && Object.prototype.hasOwnProperty.call(answerEntry, "answer")) {
    return answerEntry.answer;
  }

  return answerEntry;
}

function syncRecoveredAnswers(sessionId, studentId, localAnswers = {}, { replay = false, device, sentAt } = {}) {
  const state = get(
    "SELECT * FROM student_states WHERE session_id = ? AND student_id = ?",
    [sessionId, studentId]
  );

  if (!state) {
    throw new Error("Student state not found");
  }

  // Once students have seen the correct answers, their attempt can no longer change.
  if (state.status === "kicked" || (state.results_seen && !replay)) {
    const existingAnswers = JSON.parse(state.answers || "{}");
    return {
      changed: 0,
      answers_count: Object.keys(existingAnswers).length,
      timestamp: Date.now(),
    };
  }

  const answers = JSON.parse(state.answers || "{}");
  const questionOrder = JSON.parse(state.question_order || "[]");
  const incomingCount = Object.keys(localAnswers || {}).length;
  const existingCount = Object.keys(answers).length;
  console.log(
    `[Recovery] Student ${studentId} syncRecoveredAnswers start: status=${state.status}, incoming=${incomingCount}, existing=${existingCount}`
  );
  const orderedQuestionIds = [
    ...questionOrder,
    ...Object.keys(localAnswers || {}).filter((questionId) => !questionOrder.includes(questionId)),
  ];

  const session = get("SELECT status, ended_at FROM quiz_sessions WHERE id = ?", [sessionId]);
  const eventIds = [];
  let changed = 0;
  let latestTimestamp = Number(state.last_activity || Date.now());

  for (const questionId of orderedQuestionIds) {
    if (!Object.prototype.hasOwnProperty.call(localAnswers, questionId)) {
      continue;
    }

    const rawEntry = localAnswers[questionId];
    const rawValue = extractAnswerValue(rawEntry);
    if (rawValue === undefined || rawValue === null) {
      continue;
    }

    const answerValue = String(rawValue);
    const drawingData = normalizeDrawingData(rawEntry?.drawing_data ?? rawEntry?.drawingData);
    const existingValue = extractAnswerValue(answers[questionId]);
    const existingDrawing = answers[questionId]?.drawing_data || null;
    if (
      answers[questionId] &&
      String(existingValue ?? "") === answerValue &&
      existingDrawing === drawingData
    ) {
      continue;
    }

    const entryTimestamp = replay ? Number(rawEntry.timestamp) : toServerTime(rawEntry?.timestamp, sentAt);
    if (!replay) {
      // Answers chosen offline before the end still count. Later ones do not.
      if (session?.status === "ended" && entryTimestamp > session.ended_at) continue;
      if (hasNewerAnswer(answers[questionId], device, entryTimestamp)) continue;
      eventIds.push(logEvent("ANSWER_RECOVERED", sessionId, studentId, {
        questionId,
        answer: answerValue,
        timestamp: entryTimestamp,
        drawing_data: drawingData,
        device,
      }));
    }

    answers[questionId] = {
      answer: answerValue,
      timestamp: entryTimestamp,
      device,
    };
    if (drawingData) {
      answers[questionId].drawing_data = drawingData;
    }
    latestTimestamp = Math.max(latestTimestamp, entryTimestamp);
    changed++;
  }

  let healedCurrentIndex = Number(state.current_index || 0);
  for (let i = 0; i < questionOrder.length; i++) {
    if (!answers[questionOrder[i]]) {
      break;
    }
    healedCurrentIndex = Math.max(healedCurrentIndex, i);
  }

  let recalculatedScore = null;
  if (changed > 0) {
    if (state.status === "finished") {
      recalculatedScore = calculateScore(sessionId, studentId, answers).score;
      run(
        "UPDATE student_states SET answers = ?, current_index = ?, last_activity = ?, score = ? WHERE session_id = ? AND student_id = ?",
        [JSON.stringify(answers), healedCurrentIndex, latestTimestamp, recalculatedScore, sessionId, studentId]
      );
    } else {
      run(
        "UPDATE student_states SET answers = ?, current_index = ?, last_activity = ? WHERE session_id = ? AND student_id = ?",
        [JSON.stringify(answers), healedCurrentIndex, latestTimestamp, sessionId, studentId]
      );
    }
  }

  // All entries in the batch must remain recoverable until the state write succeeds.
  for (const eventId of eventIds) markEventProcessed(eventId);

  const finalCount = Object.keys(answers).length;
  console.log(
    `[Recovery] Student ${studentId} syncRecoveredAnswers done: changed=${changed}, final=${finalCount}, current_index=${healedCurrentIndex}${recalculatedScore !== null ? `, score=${recalculatedScore}` : ""}`
  );

  return {
    changed,
    answers_count: finalCount,
    current_index: healedCurrentIndex,
    timestamp: latestTimestamp,
    score: recalculatedScore,
  };
}

function syncRecoveredQuestionTimes(sessionId, studentId, localQuestionTimes = {}) {
  const state = get(
    "SELECT status, question_order, question_times FROM student_states WHERE session_id = ? AND student_id = ?",
    [sessionId, studentId]
  );

  if (!state || !localQuestionTimes || typeof localQuestionTimes !== "object") {
    return { changed: 0, question_times: {}, timestamp: Date.now() };
  }

  const questionOrder = JSON.parse(state.question_order || "[]");
  const knownQuestionIds = new Set(questionOrder);
  const questionTimes = JSON.parse(state.question_times || "{}");
  let changed = 0;

  for (const [questionId, seconds] of Object.entries(localQuestionTimes)) {
    if (!knownQuestionIds.has(questionId)) {
      continue;
    }

    const nextSeconds = Number(seconds);
    if (!Number.isFinite(nextSeconds) || nextSeconds < 0) {
      continue;
    }

    const roundedSeconds = Math.max(0, Math.ceil(nextSeconds));
    if (roundedSeconds > Number(questionTimes[questionId] || 0)) {
      questionTimes[questionId] = roundedSeconds;
      changed++;
    }
  }

  const timestamp = Date.now();
  if (changed > 0 && state.status === "active") {
    run(
      "UPDATE student_states SET question_times = ?, last_activity = ? WHERE session_id = ? AND student_id = ?",
      [JSON.stringify(questionTimes), timestamp, sessionId, studentId]
    );
  }

  return {
    changed,
    question_times: questionTimes,
    timestamp,
  };
}

/**
 * Navigate to a different question
 * @param {string} sessionId - The quiz session ID
 * @param {number} studentId - The student's user ID
 * @param {number} newIndex - The new question index
 * @returns {Object} Updated state
 */
function navigateQuestion(sessionId, studentId, newIndex, options = {}) {
  const { timeSpentOnCurrentQuestion = null } = options;

  const state = get(
    "SELECT * FROM student_states WHERE session_id = ? AND student_id = ?",
    [sessionId, studentId]
  );
  
  if (!state) {
    throw new Error("Student state not found");
  }
  
  if (state.status !== "active") {
    throw new Error(`Cannot navigate: quiz ${state.status}`);
  }

  if (!Number.isInteger(newIndex)) {
    throw new Error(`Invalid question index: ${newIndex}`);
  }
  
  const questionOrder = JSON.parse(state.question_order || "[]");
  const answers = JSON.parse(state.answers || "{}");
  const questionTimes = JSON.parse(state.question_times || "{}");
  const currentIndex = Number(state.current_index || 0);

  // Check if allowBack is enabled for this session
  const session = get(
    "SELECT settings FROM quiz_sessions WHERE id = ?",
    [sessionId]
  );
  const sessionSettings = session ? JSON.parse(session.settings || "{}") : {};
  const allowBack = sessionSettings.allowBack === true;
  
  // Validate index
  if (newIndex < 0 || newIndex >= questionOrder.length) {
    throw new Error(`Invalid question index: ${newIndex}`);
  }

  if (allowBack) {
    // With allowBack: students can navigate freely to any valid question.
    // The client enforces reachability via highestReachedIndex.
    // Server only validates that the index is within bounds (already checked above).
  } else {
    // Without allowBack: sequential-only, must answer before moving next
    if (newIndex !== currentIndex + 1) {
      throw new Error("Manual question switching is disabled");
    }

    // Require the current question to be answered before moving forward.
    const currentQuestionId = questionOrder[currentIndex];
    if (!currentQuestionId || !answers[currentQuestionId]) {
      throw new Error("Answer current question before moving next");
    }
  }
  
  const now = Date.now();

  // Track time spent on the question being left
  if (timeSpentOnCurrentQuestion != null && Number.isFinite(Number(timeSpentOnCurrentQuestion))) {
    const currentQuestionId = questionOrder[currentIndex];
    if (currentQuestionId) {
      questionTimes[currentQuestionId] = Math.max(
        Number(questionTimes[currentQuestionId] || 0),
        Number(timeSpentOnCurrentQuestion)
      );
    }
  }
  
  // Log event
  const eventId = logEvent("QUESTION_NAVIGATED", sessionId, studentId, {
    fromIndex: currentIndex,
    toIndex: newIndex,
    elapsed: questionTimes[questionOrder[currentIndex]],
    timestamp: now,
  });
  
  // Update state
  run(
    "UPDATE student_states SET current_index = ?, question_times = ?, last_activity = ? WHERE session_id = ? AND student_id = ?",
    [newIndex, JSON.stringify(questionTimes), now, sessionId, studentId]
  );
  
  markEventProcessed(eventId);
  
  return {
    current_index: newIndex,
    question_id: questionOrder[newIndex],
    question_times: questionTimes,
    last_activity: now,
  };
}

/**
 * Get the current state for a student
 * @param {string} sessionId - The quiz session ID
 * @param {number} studentId - The student's user ID
 * @returns {Object|null} The student state or null
 */
function getStudentState(sessionId, studentId) {
  const state = get(
    "SELECT * FROM student_states WHERE session_id = ? AND student_id = ?",
    [sessionId, studentId]
  );
  
  if (!state) {
    return null;
  }
  
  return {
    ...state,
    question_order: JSON.parse(state.question_order || "[]"),
    answers: JSON.parse(state.answers || "{}"),
    question_times: JSON.parse(state.question_times || "{}"),
  };
}

/**
 * Recover student state after crash/reconnection
 * @param {string} sessionId - The quiz session ID
 * @param {number} studentId - The student's user ID
 * @returns {Object} Recovered state with questions
 */
function recoverStudentState(sessionId, studentId) {
  const state = getStudentState(sessionId, studentId);
  
  if (!state) {
    throw new Error("No state to recover");
  }
  
  // Get session info
  const session = get(
    `SELECT qs.*, q.title as quiz_title
     FROM quiz_sessions qs
     JOIN quizzes q ON q.id = qs.quiz_id
     WHERE qs.id = ?`,
    [sessionId]
  );
  
  if (!session) {
    throw new Error("Session not found");
  }
  
  // Get questions in the student's order
  const questions = [];
  for (const qId of state.question_order) {
    const question = get(
      `SELECT id, type, question_text, options, time_limit, points,
              image_path, image_alt, image_width, image_height, canvas_enabled
       FROM questions WHERE id = ?`,
      [qId]
    );
    if (question) {
      questions.push({
        id: question.id,
        type: question.type,
        question_text: question.question_text,
        options: JSON.parse(question.options || "[]"),
        time_limit: question.time_limit,
        points: question.points,
        // Image fields (Phase C)
        image_path: question.image_path || null,
        image_alt: question.image_alt || null,
        image_width: question.image_width || null,
        image_height: question.image_height || null,
        canvas_enabled: question.canvas_enabled === true || Number(question.canvas_enabled || 0) === 1,
        image_url: question.image_path 
          ? `/media/questions/${question.image_path}` 
          : null,
      });
    }
  }
  
  return {
    state,
    session: {
      id: session.id,
      quiz_title: session.quiz_title,
      status: session.status,
      settings: JSON.parse(session.settings || "{}"),
      started_at: session.started_at,
    },
    questions,
    answered_count: Object.keys(state.answers).length,
    total_questions: questions.length,
  };
}

/**
 * Finish the quiz and calculate score
 * @param {string} sessionId - The quiz session ID
 * @param {number} studentId - The student's user ID
 * @returns {Object} Final results
 */
function finishQuiz(sessionId, studentId) {
  const state = get(
    "SELECT * FROM student_states WHERE session_id = ? AND student_id = ?",
    [sessionId, studentId]
  );
  
  if (!state) {
    throw new Error("Student state not found");
  }
  
  if (state.status === "finished") {
    // Already finished, return existing score
    return {
      already_finished: true,
      score: state.score,
      finished_at: state.finished_at,
    };
  }
  
  const now = Date.now();
  const answers = JSON.parse(state.answers || "{}");
  
  // Calculate score
  const result = calculateScore(sessionId, studentId, answers);
  
  // Log event
  const eventId = logEvent("QUIZ_FINISHED", sessionId, studentId, {
    score: result.score,
    correct: result.correct,
    total: result.total,
    timestamp: now,
  });
  
  // Update state
  run(
    "UPDATE student_states SET status = 'finished', score = ?, finished_at = ? WHERE session_id = ? AND student_id = ?",
    [result.score, now, sessionId, studentId]
  );
  
  markEventProcessed(eventId);
  
  console.log(`🏁 Student ${studentId} finished quiz with score ${result.score}%`);
  
  return {
    ...result,
    finished_at: now,
  };
}

/**
 * Calculate score for a student's answers
 * @param {string} sessionId - The quiz session ID
 * @param {number} studentId - The student's user ID
 * @param {Object} answers - The student's answers { questionId: { answer, timestamp } }
 * @returns {Object} Score details
 */
function calculateScore(sessionId, studentId, answers) {
  // Get session to find quiz_id
  const session = get("SELECT quiz_id FROM quiz_sessions WHERE id = ?", [sessionId]);
  if (!session) {
    throw new Error("Session not found");
  }
  
  // Get all questions for this quiz
  const questions = all(
    "SELECT id, type, correct_answer, points FROM questions WHERE quiz_id = ?",
    [session.quiz_id]
  );

  // Get manual grades if any (safe for old DBs without the column)
  let manualGrades = {};
  try {
    const state = get(
      "SELECT manual_grades FROM student_states WHERE session_id = ? AND student_id = ?",
      [sessionId, studentId]
    );
    manualGrades = JSON.parse((state && state.manual_grades) || "{}");
  } catch (e) {
    // Column may not exist yet in old databases
  }  
  let correct = 0;
  let totalPoints = 0;
  let earnedPoints = 0;
  const details = [];
  
  for (const question of questions) {
    totalPoints += question.points;
    
    const studentAnswer = answers[question.id];
    const manualGrade = manualGrades[question.id];
    const hasCorrectAnswer = question.correct_answer != null && question.correct_answer.toString().trim() !== '';
    const isExactMatch = hasCorrectAnswer && studentAnswer && 
      studentAnswer.answer.toString().toLowerCase().trim() === 
      question.correct_answer.toString().toLowerCase().trim();

    // Determine if this needs teacher review (short_answer that doesn't match and has no manual grade)
    const isShortAnswer = question.type === 'short_answer';
    const hasAnswer = studentAnswer && studentAnswer.answer != null && studentAnswer.answer !== '';
    const hasDrawing = !!studentAnswer?.drawing_data;
    // If no correct answer set, all answered short answers need review
    const needsReview = isShortAnswer && (hasAnswer || hasDrawing) && !isExactMatch && !manualGrade;

    // Determine correctness: manual grade overrides auto-grade for short answers
    let isCorrect;
    let pointsEarned;
    if (manualGrade) {
      isCorrect = manualGrade.points > 0;
      pointsEarned = manualGrade.points;
    } else {
      isCorrect = !!isExactMatch;
      pointsEarned = isCorrect ? question.points : 0;
    }
    
    if (isCorrect) correct++;
    earnedPoints += pointsEarned;
    
    details.push({
      question_id: question.id,
      type: question.type,
      student_answer: studentAnswer?.answer || null,
      drawing_data: studentAnswer?.drawing_data || null,
      correct_answer: question.correct_answer,
      is_correct: isCorrect,
      points: pointsEarned,
      max_points: question.points,
      needs_review: needsReview,
      manually_graded: !!manualGrade,
    });
  }
  
  const score = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
  
  return {
    score,
    correct,
    total: questions.length,
    earned_points: earnedPoints,
    total_points: totalPoints,
    details,
  };
}

/**
 * Get final result payload to send to a student from persisted state.
 * It contains the correct answers, so the attempt is closed to further changes.
 * Optionally allows unfinished states so callers can release scores
 * immediately after a teacher ends the session.
 * @param {string} sessionId - The quiz session ID
 * @param {number} studentId - The student's user ID
 * @param {Object} options - Retrieval options
 * @returns {Object|null} Final results payload or null
 */
function getFinalResults(sessionId, studentId, options = {}) {
  const { allowUnfinished = false } = options;
  const state = get(
    "SELECT status, answers, finished_at, results_seen FROM student_states WHERE session_id = ? AND student_id = ?",
    [sessionId, studentId]
  );

  if (!state) {
    return null;
  }

  if (!allowUnfinished && state.status !== "finished") {
    return null;
  }

  if (!state.results_seen) {
    run("UPDATE student_states SET results_seen = 1 WHERE session_id = ? AND student_id = ?", [sessionId, studentId]);
  }

  const answers = JSON.parse(state.answers || "{}");
  const result = calculateScore(sessionId, studentId, answers);

  return {
    ...result,
    finished_at: state.finished_at || Date.now(),
  };
}

/**
 * Update student status (for kick, etc.)
 * @param {string} sessionId - The quiz session ID
 * @param {number} studentId - The student's user ID
 * @param {string} newStatus - New status ('active', 'finished', 'kicked')
 */
function updateStudentStatus(sessionId, studentId, newStatus, kickUntil = null) {
  const eventId = logEvent("STATUS_CHANGED", sessionId, studentId, { newStatus, kickUntil });
  
  run(
    "UPDATE student_states SET status = ?, last_activity = ?, kick_until = ? WHERE session_id = ? AND student_id = ?",
    [newStatus, Date.now(), kickUntil, sessionId, studentId]
  );
  
  markEventProcessed(eventId);
}

/**
 * Get all student states for a session (for teacher dashboard)
 * @param {string} sessionId - The quiz session ID
 * @returns {Array} List of student states
 */
function getSessionStudents(sessionId) {
  const students = all(
    `SELECT ss.*, ss.kick_until, u.name, u.email,
            (SELECT COUNT(*) FROM event_log el
             WHERE el.session_id = ss.session_id
               AND el.student_id = ss.student_id
               AND el.event_type = 'STUDENT_ATTENTION_AWAY') as tab_switch_count,
            (SELECT MAX(el.created_at) FROM event_log el
             WHERE el.session_id = ss.session_id
               AND el.student_id = ss.student_id
               AND el.event_type = 'STUDENT_ATTENTION_AWAY') as last_tab_switch_at
     FROM student_states ss
     JOIN users u ON u.id = ss.student_id
     WHERE ss.session_id = ?`,
    [sessionId]
  );
  
  return students.map(s => ({
    student_id: s.student_id,
    name: s.name,
    email: s.email,
    status: s.status,
    current_index: s.current_index,
    total_questions: JSON.parse(s.question_order || "[]").length,
    answers_count: Object.keys(JSON.parse(s.answers || "{}")).length,
    score: s.score,
    started_at: s.started_at,
    finished_at: s.finished_at,
    last_activity: s.last_activity,
    tab_switch_count: Number(s.tab_switch_count || 0),
    last_tab_switch_at: s.last_tab_switch_at ? Number(s.last_tab_switch_at) : null,
    illegal_action_detected: Number(s.tab_switch_count || 0) > 0,
  }));
}

module.exports = {
  shuffleWithSeed,
  createStudentState,
  submitAnswer,
  syncRecoveredAnswers,
  syncRecoveredQuestionTimes,
  navigateQuestion,
  getStudentState,
  recoverStudentState,
  finishQuiz,
  calculateScore,
  getFinalResults,
  updateStudentStatus,
  getSessionStudents,
};
