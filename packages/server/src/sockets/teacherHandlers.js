// packages/server/src/sockets/teacherHandlers.js
// Teacher Socket Handlers - Step 11
// Handle teacher controls for live quiz management

const { v4: uuidv4 } = require("uuid");
const { get, all, run } = require("../db");
const stateManager = require("../services/state-manager");
const { getSocketByUserId } = require("./index");

// Store for live stats intervals (sessionId -> intervalId)
const statsIntervals = new Map();

/**
 * Generate a 6-character alphanumeric session code
 */
function generateSessionCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/**
 * Get live statistics for a session
 * @param {string} sessionId - The quiz session ID
 * @returns {Object} Live statistics
 */
function getLiveStats(sessionId) {
  const session = get(
    "SELECT * FROM quiz_sessions WHERE id = ?",
    [sessionId]
  );
  
  if (!session) {
    return null;
  }
  
  const students = stateManager.getSessionStudents(sessionId);
  
  // Calculate statistics
  const totalStudents = students.length;
  const activeStudents = students.filter(s => s.status === "active").length;
  const finishedStudents = students.filter(s => s.status === "finished").length;
  const kickedStudents = students.filter(s => s.status === "kicked").length;
  
  // Calculate average progress
  let totalProgress = 0;
  let totalScore = 0;
  let scoredStudents = 0;
  
  for (const student of students) {
    if (student.total_questions > 0) {
      totalProgress += (student.answers_count / student.total_questions) * 100;
    }
    if (student.status === "finished" && student.score !== null) {
      totalScore += student.score;
      scoredStudents++;
    }
  }
  
  const averageProgress = totalStudents > 0 ? Math.round(totalProgress / totalStudents) : 0;
  const averageScore = scoredStudents > 0 ? Math.round(totalScore / scoredStudents) : 0;
  
  return {
    sessionId,
    status: session.status,
    started_at: session.started_at,
    totalStudents,
    activeStudents,
    finishedStudents,
    kickedStudents,
    averageProgress,
    averageScore,
    students: students.map(s => ({
      id: s.student_id,
      name: s.name,
      status: s.status,
      progress: s.total_questions > 0 ? Math.round((s.answers_count / s.total_questions) * 100) : 0,
      answers_count: s.answers_count,
      total_questions: s.total_questions,
      score: s.score,
      last_activity: s.last_activity,
      tab_switch_count: Number(s.tab_switch_count || 0),
      last_tab_switch_at: s.last_tab_switch_at || null,
      illegal_action_detected: !!s.illegal_action_detected,
    })),
    timestamp: Date.now(),
  };
}

/**
 * Register teacher socket event handlers
 * @param {Server} io - Socket.io server instance
 * @param {Socket} socket - The connected socket
 */
function teacherHandlers(io, socket) {
  const user = socket.user;

  const releaseResultsToConnectedStudents = (sessionId, timestamp, message, { showResults = true } = {}) => {
    const studentStates = all(
      "SELECT student_id FROM student_states WHERE session_id = ? AND status != 'kicked'",
      [sessionId]
    );

    for (const student of studentStates) {
      const studentSocketId = getSocketByUserId(student.student_id);

      if (!studentSocketId) {
        continue;
      }

      if (!showResults) {
        io.to(studentSocketId).emit("quiz:ended", {
          timestamp,
          message,
          resultsReleased: false,
        });
        continue;
      }

      const results = stateManager.getFinalResults(sessionId, student.student_id, {
        allowUnfinished: true,
      });

      const payload = {
        timestamp,
        message,
        resultsReleased: true,
      };

      if (results) {
        payload.results = {
          ...results,
          message,
        };
      }

      io.to(studentSocketId).emit("quiz:ended", {
        ...payload,
      });
    }
  };

  const shouldShowResultsToStudents = (sessionId) => {
    const sessionRow = get(
      "SELECT settings FROM quiz_sessions WHERE id = ?",
      [sessionId]
    );

    if (!sessionRow) {
      return true;
    }

    try {
      const settings = JSON.parse(sessionRow.settings || "{}");
      return settings.showResults ?? true;
    } catch (error) {
      return true;
    }
  };

  const computeRemainingTime = (session) => {
    if (!session?.settings || !session?.started_at) {
      return null;
    }

    try {
      const settings = JSON.parse(session.settings || "{}");
      if (!settings.timeLimit) {
        return null;
      }

      const elapsed = Date.now() - Number(session.started_at);
      return Math.max(0, (settings.timeLimit * 1000) - elapsed);
    } catch (error) {
      return null;
    }
  };

  const getStudentSyncState = (sessionId, studentId) => {
    const state = get(
      "SELECT current_index, answers FROM student_states WHERE session_id = ? AND student_id = ?",
      [sessionId, studentId]
    );

    if (!state) {
      return null;
    }

    let parsedAnswers = {};
    try {
      parsedAnswers = JSON.parse(state.answers || "{}");
    } catch (error) {
      parsedAnswers = {};
    }

    return {
      current_index: Number(state.current_index || 0),
      answers: parsedAnswers,
    };
  };
  
  // ============================================
  // teacher:create-session - Create a new quiz session
  // ============================================
  socket.on("teacher:create-session", async ({ quizId, settings }, callback) => {
    try {
      if (!quizId) {
        return callback?.({ success: false, error: "Quiz ID is required" });
      }
      
      // Verify quiz exists and belongs to teacher
      const quiz = get(
        `SELECT q.*, (SELECT COUNT(*) FROM questions WHERE quiz_id = q.id) as question_count
         FROM quizzes q
         WHERE q.id = ? AND q.teacher_id = ? AND q.deleted_at IS NULL`,
        [quizId, user.id]
      );
      
      if (!quiz) {
        return callback?.({ success: false, error: "Quiz not found" });
      }
      
      if (quiz.question_count === 0) {
        return callback?.({ success: false, error: "Quiz has no questions" });
      }
      
      // Generate unique session code
      let sessionCode;
      let attempts = 0;
      do {
        sessionCode = generateSessionCode();
        const existing = get(
          "SELECT id FROM quiz_sessions WHERE session_code = ? AND status != 'ended'",
          [sessionCode]
        );
        if (!existing) break;
        attempts++;
      } while (attempts < 10);
      
      const sessionId = uuidv4();
      const now = Date.now();
      
      // Merge settings
      const quizSettings = JSON.parse(quiz.settings || "{}");
      const sessionSettings = { ...quizSettings, ...settings };
      
      run(
        `INSERT INTO quiz_sessions (id, quiz_id, session_code, status, settings, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [sessionId, quizId, sessionCode, "waiting", JSON.stringify(sessionSettings), now]
      );
      
      // Join teacher room
      socket.join(`teacher:${sessionId}`);
      socket.join(`session:${sessionId}`);
      socket.sessionId = sessionId;
      
      console.log(`🚀 ${user.name} created session ${sessionCode} for "${quiz.title}"`);
      
      callback?.({
        success: true,
        session: {
          id: sessionId,
          quiz_id: quizId,
          quiz_title: quiz.title,
          session_code: sessionCode,
          status: "waiting",
          settings: sessionSettings,
          question_count: quiz.question_count,
          created_at: now,
        },
      });
      
    } catch (error) {
      console.error(`❌ Error creating session:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // teacher:start-quiz - Start the quiz
  // ============================================
  socket.on("teacher:start-quiz", async ({ sessionId }, callback) => {
    try {
      if (!sessionId) {
        return callback?.({ success: false, error: "Session ID is required" });
      }
      
      // Verify session
      const session = get(
        `SELECT qs.*, q.teacher_id
         FROM quiz_sessions qs
         JOIN quizzes q ON q.id = qs.quiz_id
         WHERE qs.id = ? AND q.teacher_id = ?`,
        [sessionId, user.id]
      );
      
      if (!session) {
        return callback?.({ success: false, error: "Session not found" });
      }
      
      if (session.status !== "waiting") {
        return callback?.({ success: false, error: `Cannot start: session is ${session.status}` });
      }
      
      const now = Date.now();
      const settings = JSON.parse(session.settings || "{}");
      
      run(
        "UPDATE quiz_sessions SET status = 'active', started_at = ? WHERE id = ?",
        [now, sessionId]
      );
      
      // Notify all students in the session
      io.to(`session:${sessionId}`).emit("quiz:started", {
        startTime: now,
        timeLimit: settings.timeLimit || null,
      });
      
      console.log(`▶️ ${user.name} started quiz session ${sessionId}`);
      
      callback?.({
        success: true,
        started_at: now,
      });
      
    } catch (error) {
      console.error(`❌ Error starting quiz:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // teacher:pause-quiz - Pause the quiz
  // ============================================
  socket.on("teacher:pause-quiz", async ({ sessionId }, callback) => {
    try {
      if (!sessionId) {
        return callback?.({ success: false, error: "Session ID is required" });
      }
      
      const session = get(
        `SELECT qs.*, q.teacher_id
         FROM quiz_sessions qs
         JOIN quizzes q ON q.id = qs.quiz_id
         WHERE qs.id = ? AND q.teacher_id = ?`,
        [sessionId, user.id]
      );
      
      if (!session) {
        return callback?.({ success: false, error: "Session not found" });
      }
      
      if (session.status !== "active") {
        return callback?.({ success: false, error: `Cannot pause: session is ${session.status}` });
      }
      
      run("UPDATE quiz_sessions SET status = 'paused' WHERE id = ?", [sessionId]);
      
      // Notify all students
      io.to(`session:${sessionId}`).emit("quiz:paused", {
        timestamp: Date.now(),
      });
      
      console.log(`⏸️ ${user.name} paused quiz session ${sessionId}`);
      
      callback?.({ success: true });
      
    } catch (error) {
      console.error(`❌ Error pausing quiz:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // teacher:resume-quiz - Resume the quiz
  // ============================================
  socket.on("teacher:resume-quiz", async ({ sessionId }, callback) => {
    try {
      if (!sessionId) {
        return callback?.({ success: false, error: "Session ID is required" });
      }
      
      const session = get(
        `SELECT qs.*, q.teacher_id
         FROM quiz_sessions qs
         JOIN quizzes q ON q.id = qs.quiz_id
         WHERE qs.id = ? AND q.teacher_id = ?`,
        [sessionId, user.id]
      );
      
      if (!session) {
        return callback?.({ success: false, error: "Session not found" });
      }
      
      if (session.status !== "paused") {
        return callback?.({ success: false, error: `Cannot resume: session is ${session.status}` });
      }
      
      run("UPDATE quiz_sessions SET status = 'active' WHERE id = ?", [sessionId]);
      
      // Calculate remaining time if applicable
      const settings = JSON.parse(session.settings || "{}");
      let remainingTime = null;
      if (settings.timeLimit && session.started_at) {
        const elapsed = Date.now() - session.started_at;
        remainingTime = Math.max(0, (settings.timeLimit * 1000) - elapsed);
      }
      
      // Notify all students
      io.to(`session:${sessionId}`).emit("quiz:resumed", {
        timestamp: Date.now(),
        remainingTime,
      });
      
      console.log(`▶️ ${user.name} resumed quiz session ${sessionId}`);
      
      callback?.({ success: true, remainingTime });
      
    } catch (error) {
      console.error(`❌ Error resuming quiz:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // teacher:end-quiz - End the quiz
  // ============================================
  socket.on("teacher:end-quiz", async ({ sessionId }, callback) => {
    try {
      if (!sessionId) {
        return callback?.({ success: false, error: "Session ID is required" });
      }
      
      const session = get(
        `SELECT qs.*, q.teacher_id
         FROM quiz_sessions qs
         JOIN quizzes q ON q.id = qs.quiz_id
         WHERE qs.id = ? AND q.teacher_id = ?`,
        [sessionId, user.id]
      );
      
      if (!session) {
        return callback?.({ success: false, error: "Session not found" });
      }
      
      if (session.status === "ended") {
        return callback?.({ success: false, error: "Session already ended" });
      }
      
      const now = Date.now();
      
      // Update session status
      run(
        "UPDATE quiz_sessions SET status = 'ended', ended_at = ? WHERE id = ?",
        [now, sessionId]
      );
      
      // Auto-finish all active students
      const activeStudents = all(
        "SELECT student_id FROM student_states WHERE session_id = ? AND status = 'active'",
        [sessionId]
      );
      
      const results = [];
      for (const student of activeStudents) {
        try {
          const result = stateManager.finishQuiz(sessionId, student.student_id);
          results.push({
            student_id: student.student_id,
            score: result.score,
          });
        } catch (e) {
          console.error(`Error finishing student ${student.student_id}:`, e);
        }
      }

      const showResultsToStudents = shouldShowResultsToStudents(sessionId);
      const endMessage = showResultsToStudents
        ? "Quiz has ended"
        : "Quiz has ended. Results are hidden by teacher.";

      releaseResultsToConnectedStudents(sessionId, now, endMessage, {
        showResults: showResultsToStudents,
      });
      
      // Stop stats updates
      if (statsIntervals.has(sessionId)) {
        clearInterval(statsIntervals.get(sessionId));
        statsIntervals.delete(sessionId);
      }
      
      console.log(`🏁 ${user.name} ended quiz session ${sessionId}`);
      
      // Get final stats
      const finalStats = getLiveStats(sessionId);
      
      callback?.({
        success: true,
        ended_at: now,
        auto_finished: results.length,
        stats: finalStats,
      });
      
    } catch (error) {
      console.error(`❌ Error ending quiz:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // teacher:kick-student - Remove a student
  // ============================================
  socket.on("teacher:kick-student", async ({ sessionId, studentId, reason }, callback) => {
    try {
      if (!sessionId || !studentId) {
        return callback?.({ success: false, error: "Session ID and Student ID are required" });
      }
      
      // Verify session belongs to teacher
      const session = get(
        `SELECT qs.id FROM quiz_sessions qs
         JOIN quizzes q ON q.id = qs.quiz_id
         WHERE qs.id = ? AND q.teacher_id = ?`,
        [sessionId, user.id]
      );
      
      if (!session) {
        return callback?.({ success: false, error: "Session not found" });
      }
      
      // Get student info
      const studentState = get(
        `SELECT ss.*, u.name, u.email
         FROM student_states ss
         JOIN users u ON u.id = ss.student_id
         WHERE ss.session_id = ? AND ss.student_id = ?`,
        [sessionId, studentId]
      );
      
      if (!studentState) {
        return callback?.({ success: false, error: "Student not in session" });
      }

      if (studentState.status === "kicked") {
        return callback?.({ success: false, error: "Student is already kicked" });
      }
      
      // Update status
      stateManager.updateStudentStatus(sessionId, studentId, "kicked");
      
      // Find student's socket and notify them
      const studentSocketId = getSocketByUserId(studentId);
      if (studentSocketId) {
        io.to(studentSocketId).emit("session:kicked", {
          reason: reason || "Removed by teacher",
          timestamp: Date.now(),
        });
      }
      
      // Notify other students (optional - for live monitor)
      io.to(`teacher:${sessionId}`).emit("student:kicked", {
        studentId,
        studentName: studentState.name,
        reason: reason || "Removed by teacher",
        timestamp: Date.now(),
      });
      
      console.log(`👢 ${user.name} kicked ${studentState.name} from session ${sessionId}`);
      
      callback?.({
        success: true,
        kicked: {
          student_id: studentId,
          name: studentState.name,
        },
      });
      
    } catch (error) {
      console.error(`❌ Error kicking student:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // teacher:unkick-student - Restore kicked student
  // ============================================
  socket.on("teacher:unkick-student", async ({ sessionId, studentId }, callback) => {
    try {
      if (!sessionId || !studentId) {
        return callback?.({ success: false, error: "Session ID and Student ID are required" });
      }

      const session = get(
        `SELECT qs.id, qs.status, qs.settings, qs.started_at
         FROM quiz_sessions qs
         JOIN quizzes q ON q.id = qs.quiz_id
         WHERE qs.id = ? AND q.teacher_id = ?`,
        [sessionId, user.id]
      );

      if (!session) {
        return callback?.({ success: false, error: "Session not found" });
      }

      if (session.status === "ended") {
        return callback?.({ success: false, error: "Cannot unkick after session ended" });
      }

      const studentState = get(
        `SELECT ss.status, u.name
         FROM student_states ss
         JOIN users u ON u.id = ss.student_id
         WHERE ss.session_id = ? AND ss.student_id = ?`,
        [sessionId, studentId]
      );

      if (!studentState) {
        return callback?.({ success: false, error: "Student not in session" });
      }

      if (studentState.status !== "kicked") {
        return callback?.({ success: false, error: "Student is not kicked" });
      }

      stateManager.updateStudentStatus(sessionId, studentId, "active");

      const now = Date.now();
      const remainingTime = computeRemainingTime(session);

      const studentSocketId = getSocketByUserId(studentId);
      if (studentSocketId) {
        io.to(studentSocketId).emit("session:unkicked", {
          timestamp: now,
          sessionStatus: session.status,
          remainingTime,
          message: "Teacher allowed you back into the quiz",
        });

        const syncState = getStudentSyncState(sessionId, studentId);
        if (syncState) {
          io.to(studentSocketId).emit("state:synced", syncState);
        }
      }

      io.to(`teacher:${sessionId}`).emit("student:unkicked", {
        studentId,
        studentName: studentState.name,
        timestamp: now,
      });

      console.log(`✅ ${user.name} un-kicked ${studentState.name} in session ${sessionId}`);

      callback?.({
        success: true,
        student: {
          student_id: studentId,
          name: studentState.name,
          status: "active",
        },
        sessionStatus: session.status,
        remainingTime,
      });
    } catch (error) {
      console.error(`❌ Error un-kicking student:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // teacher:extend-time - Add time to the quiz
  // ============================================
  socket.on("teacher:extend-time", async ({ sessionId, minutes }, callback) => {
    try {
      if (!sessionId || !minutes) {
        return callback?.({ success: false, error: "Session ID and minutes are required" });
      }
      
      const session = get(
        `SELECT qs.*, q.teacher_id
         FROM quiz_sessions qs
         JOIN quizzes q ON q.id = qs.quiz_id
         WHERE qs.id = ? AND q.teacher_id = ?`,
        [sessionId, user.id]
      );
      
      if (!session) {
        return callback?.({ success: false, error: "Session not found" });
      }
      
      // Update settings with extended time
      const settings = JSON.parse(session.settings || "{}");
      settings.timeLimit = (settings.timeLimit || 0) + (minutes * 60);
      
      run(
        "UPDATE quiz_sessions SET settings = ? WHERE id = ?",
        [JSON.stringify(settings), sessionId]
      );
      
      // Notify all students
      io.to(`session:${sessionId}`).emit("quiz:time-extended", {
        additionalMinutes: minutes,
        newTimeLimit: settings.timeLimit,
        timestamp: Date.now(),
      });
      
      console.log(`⏰ ${user.name} extended time by ${minutes} minutes`);
      
      callback?.({
        success: true,
        newTimeLimit: settings.timeLimit,
      });
      
    } catch (error) {
      console.error(`❌ Error extending time:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // teacher:subscribe-stats - Start receiving live stats
  // ============================================
  socket.on("teacher:subscribe-stats", async ({ sessionId }, callback) => {
    try {
      if (!sessionId) {
        return callback?.({ success: false, error: "Session ID is required" });
      }
      
      // Verify session
      const session = get(
        `SELECT qs.id FROM quiz_sessions qs
         JOIN quizzes q ON q.id = qs.quiz_id
         WHERE qs.id = ? AND q.teacher_id = ?`,
        [sessionId, user.id]
      );
      
      if (!session) {
        return callback?.({ success: false, error: "Session not found" });
      }
      
      // Send immediate stats
      const stats = getLiveStats(sessionId);
      socket.emit("stats:update", stats);
      
      // Set up interval for periodic updates (every 2 seconds)
      if (!statsIntervals.has(sessionId)) {
        const intervalId = setInterval(() => {
          const currentStats = getLiveStats(sessionId);
          if (currentStats) {
            io.to(`teacher:${sessionId}`).emit("stats:update", currentStats);
          } else {
            // Session no longer exists, clean up
            clearInterval(intervalId);
            statsIntervals.delete(sessionId);
          }
        }, 2000);
        
        statsIntervals.set(sessionId, intervalId);
      }
      
      console.log(`📊 ${user.name} subscribed to stats for session ${sessionId}`);
      
      callback?.({ success: true, stats });
      
    } catch (error) {
      console.error(`❌ Error subscribing to stats:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // teacher:unsubscribe-stats - Stop receiving live stats
  // ============================================
  socket.on("teacher:unsubscribe-stats", async ({ sessionId }, callback) => {
    try {
      if (statsIntervals.has(sessionId)) {
        clearInterval(statsIntervals.get(sessionId));
        statsIntervals.delete(sessionId);
      }
      
      console.log(`📊 ${user.name} unsubscribed from stats for session ${sessionId}`);
      
      callback?.({ success: true });
      
    } catch (error) {
      console.error(`❌ Error unsubscribing from stats:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // teacher:get-session - Get session details
  // ============================================
  socket.on("teacher:get-session", async ({ sessionId }, callback) => {
    try {
      if (!sessionId) {
        return callback?.({ success: false, error: "Session ID is required" });
      }
      
      const session = get(
        `SELECT qs.*, q.title as quiz_title, q.teacher_id,
                (SELECT COUNT(*) FROM questions WHERE quiz_id = q.id) as question_count
         FROM quiz_sessions qs
         JOIN quizzes q ON q.id = qs.quiz_id
         WHERE qs.id = ? AND q.teacher_id = ?`,
        [sessionId, user.id]
      );
      
      if (!session) {
        return callback?.({ success: false, error: "Session not found" });
      }
      
      const stats = getLiveStats(sessionId);
      
      callback?.({
        success: true,
        session: {
          id: session.id,
          quiz_id: session.quiz_id,
          quiz_title: session.quiz_title,
          session_code: session.session_code,
          status: session.status,
          settings: JSON.parse(session.settings || "{}"),
          question_count: session.question_count,
          started_at: session.started_at,
          ended_at: session.ended_at,
          created_at: session.created_at,
        },
        stats,
      });
      
    } catch (error) {
      console.error(`❌ Error getting session:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // ============================================
  // teacher:get-results - Get detailed results
  // ============================================
  socket.on("teacher:get-results", async ({ sessionId }, callback) => {
    try {
      if (!sessionId) {
        return callback?.({ success: false, error: "Session ID is required" });
      }
      
      // Verify session
      const session = get(
        `SELECT qs.*, q.title as quiz_title
         FROM quiz_sessions qs
         JOIN quizzes q ON q.id = qs.quiz_id
         WHERE qs.id = ? AND q.teacher_id = ?`,
        [sessionId, user.id]
      );
      
      if (!session) {
        return callback?.({ success: false, error: "Session not found" });
      }
      
      // Get all student results
      const studentResults = all(
        `SELECT ss.*, u.name, u.email
         FROM student_states ss
         JOIN users u ON u.id = ss.student_id
         WHERE ss.session_id = ?
         ORDER BY ss.score DESC NULLS LAST`,
        [sessionId]
      );
      
      // Get questions for detailed analysis
      const questions = all(
        `SELECT q.id, q.type, q.question_text, q.correct_answer, q.points
         FROM questions q
         WHERE q.quiz_id = ?
         ORDER BY q.order_index`,
        [session.quiz_id]
      );
      
      // Analyze each question
      const questionAnalysis = questions.map(q => {
        let correctCount = 0;
        let totalAnswered = 0;
        const answerDistribution = {};
        
        for (const student of studentResults) {
          const answers = JSON.parse(student.answers || "{}");
          const studentAnswer = answers[q.id];
          
          if (studentAnswer) {
            totalAnswered++;
            const answer = studentAnswer.answer.toString();
            answerDistribution[answer] = (answerDistribution[answer] || 0) + 1;
            
            if (answer.toLowerCase().trim() === q.correct_answer.toLowerCase().trim()) {
              correctCount++;
            }
          }
        }
        
        return {
          id: q.id,
          type: q.type,
          question_text: q.question_text,
          correct_answer: q.correct_answer,
          points: q.points,
          total_answered: totalAnswered,
          correct_count: correctCount,
          correct_percentage: totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0,
          answer_distribution: answerDistribution,
        };
      });
      
      callback?.({
        success: true,
        session: {
          id: session.id,
          quiz_title: session.quiz_title,
          status: session.status,
          started_at: session.started_at,
          ended_at: session.ended_at,
        },
        students: studentResults.map(s => ({
          id: s.student_id,
          name: s.name,
          email: s.email,
          status: s.status,
          score: s.score,
          answers_count: Object.keys(JSON.parse(s.answers || "{}")).length,
          total_questions: JSON.parse(s.question_order || "[]").length,
          started_at: s.started_at,
          finished_at: s.finished_at,
        })),
        question_analysis: questionAnalysis,
        summary: {
          total_students: studentResults.length,
          finished_students: studentResults.filter(s => s.status === "finished").length,
          average_score: studentResults.filter(s => s.score !== null).length > 0
            ? Math.round(studentResults.filter(s => s.score !== null).reduce((sum, s) => sum + s.score, 0) / studentResults.filter(s => s.score !== null).length)
            : 0,
        },
      });
      
    } catch (error) {
      console.error(`❌ Error getting results:`, error);
      callback?.({ success: false, error: error.message });
    }
  });

  // Clean up on disconnect
  socket.on("disconnect", () => {
    // Clean up any stats intervals this teacher was subscribed to
    if (socket.sessionId && statsIntervals.has(socket.sessionId)) {
      // Only clean up if no other teachers are watching
      const teacherRoom = `teacher:${socket.sessionId}`;
      const roomSockets = io.sockets.adapter.rooms.get(teacherRoom);
      if (!roomSockets || roomSockets.size === 0) {
        clearInterval(statsIntervals.get(socket.sessionId));
        statsIntervals.delete(socket.sessionId);
      }
    }
  });
}

module.exports = teacherHandlers;
module.exports.getLiveStats = getLiveStats;
