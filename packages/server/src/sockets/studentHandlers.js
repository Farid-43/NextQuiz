// packages/server/src/sockets/studentHandlers.js
// Student Socket Handlers - Step 10
// Handle all student interactions during quiz

const { get, all, run } = require("../db");
const stateManager = require("../services/state-manager");

/**
 * Register student socket event handlers
 * @param {Server} io - Socket.io server instance
 * @param {Socket} socket - The connected socket
 */
function studentHandlers(io, socket) {
  const user = socket.user;
  // Random ID of the student's browser, stored with each answer.
  const sentDevice = socket.handshake?.auth?.device;
  const device = typeof sentDevice === "string" ? sentDevice.slice(0, 64) : undefined;

  const getAttentionSummary = (sessionId, studentId) => {
    const summary = get(
      `SELECT
         (SELECT COUNT(*)
          FROM event_log el
          WHERE el.session_id = ?
            AND el.student_id = ?
            AND el.event_type = 'STUDENT_ATTENTION_AWAY') AS tab_switch_count,
         (SELECT MAX(el.created_at)
          FROM event_log el
          WHERE el.session_id = ?
            AND el.student_id = ?
            AND el.event_type = 'STUDENT_ATTENTION_AWAY') AS last_tab_switch_at`,
      [sessionId, studentId, sessionId, studentId]
    );

    return {
      tabSwitchCount: Number(summary?.tab_switch_count || 0),
      lastTabSwitchAt: summary?.last_tab_switch_at ? Number(summary.last_tab_switch_at) : null,
    };
  };

  const isResultReleaseEnabled = () => {
    if (!socket.sessionId) {
      return true;
    }

    const session = get(
      "SELECT settings FROM quiz_sessions WHERE id = ?",
      [socket.sessionId]
    );

    if (!session) {
      return true;
    }

    try {
      const settings = JSON.parse(session.settings || "{}");
      return settings.showResults ?? true;
    } catch (error) {
      return true;
    }
  };

  // Build final results from persisted student state (used when quiz is ended).
  const buildFinalResults = (allowUnfinished = false) => {
    if (!isResultReleaseEnabled()) {
      return null;
    }

    return stateManager.getFinalResults(socket.sessionId, user.id, {
      allowUnfinished,
    });
  };
  
  // ============================================
  // student:join-session - Join a quiz session
  // ============================================
  socket.on("student:join-session", async ({ sessionCode }, callback) => {
    try {
      if (!sessionCode) {
        return callback?.({ success: false, error: "Session code is required" });
      }
      
      // Find session by code
      const session = get(
        `SELECT qs.*, q.title as quiz_title
         FROM quiz_sessions qs
         JOIN quizzes q ON q.id = qs.quiz_id
         WHERE qs.session_code = ? AND qs.status != 'ended'`,
        [sessionCode.toUpperCase()]
      );
      
      if (!session) {
        console.log(`❌ ${user.name}: Invalid session code ${sessionCode}`);
        return callback?.({ success: false, error: "Invalid session code or session has ended" });
      }
      // If student was kicked, we still allow them to "join" so the client receives the kicked state and kick_until timestamp.
      // The client UI will lock them out and display the countdown.
      // Create or recover student state
      const state = stateManager.createStudentState(session.id, user.id);
      
      // Get questions in student's order (without correct answers)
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
      
      // Join session room
      const sessionRoom = `session:${session.id}`;
      socket.join(sessionRoom);
      socket.sessionId = session.id;
      
      // Notify teacher of student joining
      io.to(`teacher:${session.id}`).emit("student:joined", {
        studentId: user.id,
        studentName: user.name,
        studentEmail: user.email,
        isReconnect: state.isReconnect,
        timestamp: Date.now(),
      });
      
      console.log(`👨‍🎓 ${user.name} joined session ${sessionCode} (${state.isReconnect ? 'reconnect' : 'new'})`);
      
      callback?.({
        success: true,
        session: {
          id: session.id,
          quiz_title: session.quiz_title,
          session_code: session.session_code,
          status: session.status,
          settings: JSON.parse(session.settings || "{}"),
          started_at: session.started_at,
        },
        questions,
        state: {
          current_index: state.current_index,
          answers: state.answers, // { questionId: { answer, timestamp } }
          question_times: state.question_times || {}, // { questionId: secondsSpent }
          status: state.status,
          started_at: state.started_at,
          kick_until: state.kick_until || null,
        },
        isReconnect: state.isReconnect,
      });
      
    } catch (error) {
      console.error(`❌ Error joining session:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // student:submit-answer - Submit an answer
  // ============================================
  socket.on("student:submit-answer", async ({ questionId, answer, drawingData, drawing_data, timestamp, sentAt }, callback) => {
    try {
      if (!socket.sessionId) {
        return callback?.({ success: false, error: "Not in a session" });
      }
      
      if (!questionId) {
        return callback?.({ success: false, error: "Question ID is required" });
      }
      
      const submittedDrawingData = drawingData ?? drawing_data;
      if ((answer === undefined || answer === null) && !submittedDrawingData) {
        return callback?.({ success: false, error: "Answer is required" });
      }
      
      // Check session status
      const session = get(
        "SELECT status FROM quiz_sessions WHERE id = ?",
        [socket.sessionId]
      );
      
      if (!session || session.status !== "active") {
        return callback?.({ 
          success: false, 
          error: session?.status === "paused" ? "Quiz is paused" : "Quiz is not active" 
        });
      }
      
      // Submit the answer
      const result = stateManager.submitAnswer(
        socket.sessionId,
        user.id,
        questionId,
        answer == null ? "" : answer.toString(),
        { drawingData: submittedDrawingData, device, timestamp, sentAt }
      );
      
      // Notify teacher of answer submission
      io.to(`teacher:${socket.sessionId}`).emit("student:answered", {
        studentId: user.id,
        studentName: user.name,
        questionId,
        answersCount: result.answers_count,
        timestamp: result.timestamp,
      });
      
      console.log(`📝 ${user.name} answered Q${questionId.slice(-4)}`);
      
      callback?.({
        success: true,
        confirmed: {
          questionId,
          timestamp: result.timestamp,
        },
      });
      
    } catch (error) {
      console.error(`❌ Error submitting answer:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // student:attention-status - Student switched away/back to quiz tab
  // ============================================
  socket.on("student:attention-status", async ({ state, source, timestamp }, callback) => {
    try {
      if (!socket.sessionId) {
        return callback?.({ success: false, error: "Not in a session" });
      }

      if (state !== "away" && state !== "back") {
        return callback?.({ success: false, error: "Invalid attention state" });
      }

      const session = get(
        "SELECT status FROM quiz_sessions WHERE id = ?",
        [socket.sessionId]
      );

      if (!session || (session.status !== "active" && session.status !== "paused")) {
        return callback?.({ success: true, ignored: true });
      }

      const studentState = get(
        "SELECT status FROM student_states WHERE session_id = ? AND student_id = ?",
        [socket.sessionId, user.id]
      );

      if (!studentState || studentState.status !== "active") {
        return callback?.({ success: true, ignored: true });
      }

      const eventTime = Number(timestamp || Date.now());
      const sourceName = source || "unknown";

      if (state === "away" && sourceName === "window-blur") {
        return callback?.({ success: true, ignored: true });
      }

      // Keep last activity fresh when student attention changes.
      run(
        "UPDATE student_states SET last_activity = ? WHERE session_id = ? AND student_id = ?",
        [eventTime, socket.sessionId, user.id]
      );

      const eventType = state === "away"
        ? "STUDENT_ATTENTION_AWAY"
        : "STUDENT_ATTENTION_BACK";

      run(
        `INSERT INTO event_log (event_type, session_id, student_id, payload, processed, created_at)
         VALUES (?, ?, ?, ?, 1, ?)`,
        [
          eventType,
          socket.sessionId,
          user.id,
          JSON.stringify({ state, source: sourceName, timestamp: eventTime }),
          eventTime,
        ]
      );

      const summary = getAttentionSummary(socket.sessionId, user.id);

      io.to(`teacher:${socket.sessionId}`).emit("student:attention", {
        studentId: user.id,
        studentName: user.name,
        state,
        source: sourceName,
        timestamp: eventTime,
        tabSwitchCount: summary.tabSwitchCount,
        lastAwayAt: summary.lastTabSwitchAt,
      });

      callback?.({
        success: true,
        tabSwitchCount: summary.tabSwitchCount,
        lastAwayAt: summary.lastTabSwitchAt,
      });
    } catch (error) {
      console.error(`❌ Error processing attention status:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // student:navigate - Navigate to a question
  // ============================================
  socket.on("student:navigate", async ({ questionIndex, timeSpentOnCurrentQuestion }, callback) => {
    try {
      if (!socket.sessionId) {
        return callback?.({ success: false, error: "Not in a session" });
      }
      
      if (questionIndex === undefined || questionIndex === null) {
        return callback?.({ success: false, error: "Question index is required" });
      }

      const parsedIndex = Number(questionIndex);
      if (!Number.isInteger(parsedIndex)) {
        return callback?.({ success: false, error: "Question index must be an integer" });
      }
      
      const result = stateManager.navigateQuestion(
        socket.sessionId,
        user.id,
        parsedIndex,
        { timeSpentOnCurrentQuestion: timeSpentOnCurrentQuestion ?? null }
      );
      
      callback?.({
        success: true,
        current_index: result.current_index,
        question_id: result.question_id,
        question_times: result.question_times || {},
      });
      
    } catch (error) {
      console.error(`❌ Error navigating:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // student:sync-question-time - Persist question timer progress
  // ============================================
  socket.on("student:sync-question-time", ({ questionId, timeSpent }) => {
    try {
      if (!socket.sessionId || !questionId || timeSpent == null) return;

      const state = get(
        "SELECT question_times, question_order, status FROM student_states WHERE session_id = ? AND student_id = ?",
        [socket.sessionId, user.id]
      );

      if (!state || state.status !== "active") return;

      const questionOrder = JSON.parse(state.question_order || "[]");
      if (!questionOrder.includes(questionId)) return;

      const questionTimes = JSON.parse(state.question_times || "{}");
      const newTime = Math.ceil(Number(timeSpent));
      if (!Number.isFinite(newTime) || newTime <= 0) return;

      // Only update if the new time is greater (monotonic increase)
      const existing = Number(questionTimes[questionId] || 0);
      if (newTime <= existing) return;

      questionTimes[questionId] = newTime;

      run(
        "UPDATE student_states SET question_times = ?, last_activity = ? WHERE session_id = ? AND student_id = ?",
        [JSON.stringify(questionTimes), Date.now(), socket.sessionId, user.id]
      );
    } catch (error) {
      // Best-effort, swallow errors
      console.error("❌ Error syncing question time:", error);
    }
  });

  // ============================================
  // student:finish-quiz - Finish and submit quiz
  // ============================================
  socket.on("student:finish-quiz", async (data, callback) => {
    try {
      if (!socket.sessionId) {
        return callback?.({ success: false, error: "Not in a session" });
      }

      if (data?.localAnswers && typeof data.localAnswers === "object") {
        console.log(
          `[Recovery] finish-quiz received localAnswers from ${user.name}: ${Object.keys(data.localAnswers).length}`
        );
        const synced = stateManager.syncRecoveredAnswers(
          socket.sessionId,
          user.id,
          data.localAnswers,
          { device, sentAt: data.sentAt }
        );

        if (synced.changed > 0) {
          io.to(`teacher:${socket.sessionId}`).emit("student:answered", {
            studentId: user.id,
            studentName: user.name,
            questionId: null,
            answersCount: synced.answers_count,
            timestamp: synced.timestamp,
            recovered: true,
          });
        }
      }

      if (data?.localQuestionTimes && typeof data.localQuestionTimes === "object") {
        stateManager.syncRecoveredQuestionTimes(
          socket.sessionId,
          user.id,
          data.localQuestionTimes
        );
      }
      
      const result = stateManager.finishQuiz(socket.sessionId, user.id);

      const session = get(
        "SELECT status FROM quiz_sessions WHERE id = ?",
        [socket.sessionId]
      );
      
      // Notify teacher
      io.to(`teacher:${socket.sessionId}`).emit("student:finished", {
        studentId: user.id,
        studentName: user.name,
        score: result.score,
        correct: result.correct,
        total: result.total,
        timestamp: result.finished_at,
      });
      
      console.log(`🏁 ${user.name} finished quiz with score ${result.score}%`);

      // If teacher has already ended the quiz, release final results immediately.
      if (session?.status === "ended") {
        if (!isResultReleaseEnabled()) {
          return callback?.({
            success: true,
            results_released: false,
            results_pending: true,
            message: "Quiz submitted. Your teacher has chosen to hide results.",
            finished_at: result.finished_at,
          });
        }

        // Make sure final score exists even if session ended right before this request.
        let finalResults = buildFinalResults();
        if (!finalResults) {
          try {
            stateManager.finishQuiz(socket.sessionId, user.id);
          } catch (e) {
            // If already finished or cannot be finished again, we'll still try a direct calculation.
          }
          finalResults = buildFinalResults(true);
        }

        if (finalResults) {
          return callback?.({
            success: true,
            results_released: true,
            ...finalResults,
            message: "Quiz ended. Here are your final results.",
          });
        }

        return callback?.({
          success: true,
          results_released: false,
          results_pending: true,
          message: "Quiz ended. Final results are not released yet.",
          finished_at: result.finished_at,
        });
      }

      callback?.({
        success: true,
        results_pending: true,
        message: "Quiz submitted successfully. Results will be visible after your teacher ends the quiz.",
        finished_at: result.finished_at,
      });
      
    } catch (error) {
      console.error(`❌ Error finishing quiz:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // student:sync-state - Get current state (for recovery)
  // ============================================
  socket.on("student:sync-state", async (data, callback) => {
    try {
      if (!socket.sessionId) {
        return callback?.({ success: false, error: "Not in a session" });
      }

      if (data?.localAnswers && typeof data.localAnswers === "object") {
        console.log(
          `[Recovery] sync-state received localAnswers from ${user.name}: ${Object.keys(data.localAnswers).length}`
        );
        const synced = stateManager.syncRecoveredAnswers(
          socket.sessionId,
          user.id,
          data.localAnswers,
          { device, sentAt: data.sentAt }
        );

        if (synced.changed > 0) {
          io.to(`teacher:${socket.sessionId}`).emit("student:answered", {
            studentId: user.id,
            studentName: user.name,
            questionId: null,
            answersCount: synced.answers_count,
            timestamp: synced.timestamp,
            recovered: true,
          });
        }
      }

      if (data?.localQuestionTimes && typeof data.localQuestionTimes === "object") {
        stateManager.syncRecoveredQuestionTimes(
          socket.sessionId,
          user.id,
          data.localQuestionTimes
        );
      }
      
      let recovered = stateManager.recoverStudentState(socket.sessionId, user.id);
      let finalResults = null;

      if (recovered.session?.status === "ended") {
        const resultReleaseEnabled = isResultReleaseEnabled();

        // Guarantee a finalized state after teacher ends the quiz.
        if (recovered.state?.status !== "finished" && recovered.state?.status !== "kicked") {
          try {
            stateManager.finishQuiz(socket.sessionId, user.id);
            recovered = stateManager.recoverStudentState(socket.sessionId, user.id);
          } catch (e) {
            // Continue and attempt score calculation from available answers.
          }
        }

        if (resultReleaseEnabled) {
          finalResults = buildFinalResults(true);
        }

        if (finalResults) {
          finalResults = {
            ...finalResults,
            message: "Quiz ended by teacher",
          };
        }

        return callback?.({
          success: true,
          ...recovered,
          final_results: finalResults,
          results_released: !!finalResults,
        });
      }

      callback?.({
        success: true,
        ...recovered,
        final_results: finalResults,
        results_released: !!finalResults,
      });
      
    } catch (error) {
      console.error(`❌ Error syncing state:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // student:get-question - Get a specific question
  // ============================================
  socket.on("student:get-question", async ({ questionId }, callback) => {
    try {
      if (!socket.sessionId) {
        return callback?.({ success: false, error: "Not in a session" });
      }
      
      // Verify student has access to this question
      const state = stateManager.getStudentState(socket.sessionId, user.id);
      if (!state || !state.question_order.includes(questionId)) {
        return callback?.({ success: false, error: "Question not found" });
      }
      
      const question = get(
        `SELECT id, type, question_text, options, time_limit, points,
                image_path, image_alt, image_width, image_height, canvas_enabled
         FROM questions WHERE id = ?`,
        [questionId]
      );
      
      if (!question) {
        return callback?.({ success: false, error: "Question not found" });
      }
      
      callback?.({
        success: true,
        question: {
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
        },
        answered: state.answers[questionId] || null,
      });
      
    } catch (error) {
      console.error(`❌ Error getting question:`, error);
      callback?.({ success: false, error: error.message });
    }
  });
}

module.exports = studentHandlers;
