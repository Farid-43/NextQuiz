// packages/server/src/routes/quiz.js
// Quiz Management Routes - Step 6

const { v4: uuidv4 } = require("uuid");
const { run, get, all, saveDatabase } = require("../db");
const { authenticateTeacher, authenticate, sessions } = require("./auth");
const { getIO } = require("../index");
const stateManager = require("../services/state-manager");
const { getSocketByUserId } = require("../sockets");

// ============================================
// Helpers (shared with teacherHandlers socket)
// ============================================

function computeRemainingTime(session) {
  if (!session?.settings || !session?.started_at) return null;
  try {
    const settings = typeof session.settings === 'string'
      ? JSON.parse(session.settings || '{}')
      : session.settings;
    if (!settings.timeLimit) return null;
    const elapsed = Date.now() - Number(session.started_at);
    return Math.max(0, (settings.timeLimit * 1000) - elapsed);
  } catch (e) {
    return null;
  }
}

function getStudentSyncState(sessionId, studentId) {
  const state = get(
    'SELECT current_index, answers FROM student_states WHERE session_id = ? AND student_id = ?',
    [sessionId, studentId]
  );
  if (!state) return null;
  let parsedAnswers = {};
  try { parsedAnswers = JSON.parse(state.answers || '{}'); } catch (e) { parsedAnswers = {}; }
  return { current_index: Number(state.current_index || 0), answers: parsedAnswers };
}

/**
 * Generate a 6-character alphanumeric session code
 */
function generateSessionCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Removed confusing characters (0,O,1,I)
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/**
 * Ensure session code is unique
 */
function generateUniqueSessionCode() {
  let code;
  let attempts = 0;
  do {
    code = generateSessionCode();
    const existing = get(
      "SELECT id FROM quiz_sessions WHERE session_code = ? AND status != 'ended'",
      [code]
    );
    attempts++;
  } while (get("SELECT id FROM quiz_sessions WHERE session_code = ? AND status != 'ended'", [code]) && attempts < 10);
  
  return code;
}

/**
 * Register quiz routes
 */
async function quizRoutes(fastify, options) {
  const releaseResultsToConnectedStudents = (sessionId, timestamp, message, { showResults = true } = {}) => {
    const io = getIO();
    if (!io) {
      return;
    }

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

  const shouldShowResultsToStudents = (sessionSettings) => {
    try {
      const parsed = typeof sessionSettings === "string"
        ? JSON.parse(sessionSettings || "{}")
        : (sessionSettings || {});

      return parsed.showResults ?? true;
    } catch (error) {
      return true;
    }
  };

  const computeRemainingTime = (sessionRow) => {
    if (!sessionRow?.settings || !sessionRow?.started_at) {
      return null;
    }

    try {
      const settings = JSON.parse(sessionRow.settings || "{}");
      if (!settings.timeLimit) {
        return null;
      }

      const elapsed = Date.now() - Number(sessionRow.started_at);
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
  // POST /api/quiz - Create a new quiz
  // ============================================
  fastify.post("/", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { title, description, settings } = request.body || {};
    const teacherId = request.user.id;

    // Validate input
    if (!title || title.trim().length < 1) {
      return reply.code(400).send({
        success: false,
        error: "Quiz title is required",
      });
    }

    const quizId = uuidv4();
    const now = Date.now();

    // Default settings
    const quizSettings = {
      timeLimit: settings?.timeLimit || null, // Total quiz time in seconds (null = no limit)
      shuffleQuestions: settings?.shuffleQuestions ?? true,
      showResults: settings?.showResults ?? false,
      passingScore: settings?.passingScore || 50, // Percentage
      allowBack: settings?.allowBack ?? false, // Allow navigating back to previous questions
    };

    run(
      `INSERT INTO quizzes (id, teacher_id, title, description, settings, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [quizId, teacherId, title.trim(), description?.trim() || "", JSON.stringify(quizSettings), now]
    );

    console.log(`📝 Quiz created: "${title}" by teacher ${request.user.email}`);

    return reply.code(201).send({
      success: true,
      quiz: {
        id: quizId,
        title: title.trim(),
        description: description?.trim() || "",
        settings: quizSettings,
        created_at: now,
        question_count: 0,
      },
    });
  });

  // ============================================
  // GET /api/quiz - List all quizzes for teacher
  // ============================================
  fastify.get("/", { preHandler: authenticateTeacher }, async (request, reply) => {
    const teacherId = request.user.id;

    const quizzes = all(
      `SELECT q.id, q.title, q.description, q.settings, q.created_at,
              (SELECT COUNT(*) FROM questions WHERE quiz_id = q.id) as question_count,
              (SELECT MAX(created_at) FROM quiz_sessions WHERE quiz_id = q.id) as last_used
       FROM quizzes q
       WHERE q.teacher_id = ? AND q.deleted_at IS NULL
       ORDER BY q.created_at DESC`,
      [teacherId]
    );

    // Parse settings JSON
    const parsedQuizzes = quizzes.map((quiz) => ({
      ...quiz,
      settings: JSON.parse(quiz.settings || "{}"),
    }));

    return {
      success: true,
      quizzes: parsedQuizzes,
    };
  });

  // ============================================
  // GET /api/quiz/:id - Get quiz with questions
  // ============================================
  fastify.get("/:id", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { id } = request.params;
    const teacherId = request.user.id;

    const quiz = get(
      `SELECT id, title, description, settings, created_at
       FROM quizzes
       WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL`,
      [id, teacherId]
    );

    if (!quiz) {
      return reply.code(404).send({
        success: false,
        error: "Quiz not found",
      });
    }

    // Get questions
    const questions = all(
      `SELECT id, type, question_text, options, correct_answer, time_limit, points, order_index,
              image_path, image_alt, image_mime, image_size, image_width, image_height, image_hash,
              canvas_enabled
       FROM questions
       WHERE quiz_id = ?
       ORDER BY order_index ASC`,
      [id]
    );

    // Parse JSON fields
    const parsedQuestions = questions.map((q) => ({
      ...q,
      options: JSON.parse(q.options || "[]"),
      image_path: q.image_path || null,
      image_alt: q.image_alt || null,
      image_mime: q.image_mime || null,
      image_size: q.image_size || null,
      image_width: q.image_width || null,
      image_height: q.image_height || null,
      image_hash: q.image_hash || null,
      canvas_enabled: q.canvas_enabled === true || Number(q.canvas_enabled || 0) === 1,
      image_url: q.image_path ? `/media/questions/${q.image_path}` : null,
    }));

    return {
      success: true,
      quiz: {
        ...quiz,
        settings: JSON.parse(quiz.settings || "{}"),
        questions: parsedQuestions,
      },
    };
  });

  // ============================================
  // PUT /api/quiz/:id - Update quiz
  // ============================================
  fastify.put("/:id", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { id } = request.params;
    const { title, description, settings } = request.body || {};
    const teacherId = request.user.id;

    // Check if quiz exists and belongs to teacher
    const existing = get(
      "SELECT id FROM quizzes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL",
      [id, teacherId]
    );

    if (!existing) {
      return reply.code(404).send({
        success: false,
        error: "Quiz not found",
      });
    }

    // Build update query dynamically
    const updates = [];
    const params = [];

    if (title !== undefined) {
      if (title.trim().length < 1) {
        return reply.code(400).send({
          success: false,
          error: "Quiz title cannot be empty",
        });
      }
      updates.push("title = ?");
      params.push(title.trim());
    }

    if (description !== undefined) {
      updates.push("description = ?");
      params.push(description?.trim() || "");
    }

    if (settings !== undefined) {
      // Merge with existing settings
      const existingQuiz = get("SELECT settings FROM quizzes WHERE id = ?", [id]);
      const existingSettings = JSON.parse(existingQuiz.settings || "{}");
      const mergedSettings = { ...existingSettings, ...settings };
      updates.push("settings = ?");
      params.push(JSON.stringify(mergedSettings));
    }

    if (updates.length === 0) {
      return reply.code(400).send({
        success: false,
        error: "No fields to update",
      });
    }

    params.push(id);
    run(`UPDATE quizzes SET ${updates.join(", ")} WHERE id = ?`, params);

    // Return updated quiz
    const updatedQuiz = get(
      "SELECT id, title, description, settings, created_at FROM quizzes WHERE id = ?",
      [id]
    );

    console.log(`📝 Quiz updated: "${updatedQuiz.title}"`);

    return {
      success: true,
      quiz: {
        ...updatedQuiz,
        settings: JSON.parse(updatedQuiz.settings || "{}"),
      },
    };
  });

  // ============================================
  // DELETE /api/quiz/:id - Soft delete quiz
  // ============================================
  fastify.delete("/:id", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { id } = request.params;
    const teacherId = request.user.id;

    // Check if quiz exists and belongs to teacher
    const existing = get(
      "SELECT id, title FROM quizzes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL",
      [id, teacherId]
    );

    if (!existing) {
      return reply.code(404).send({
        success: false,
        error: "Quiz not found",
      });
    }

    // Soft delete
    run("UPDATE quizzes SET deleted_at = ? WHERE id = ?", [Date.now(), id]);

    console.log(`🗑️ Quiz soft-deleted: "${existing.title}"`);

    return {
      success: true,
      message: "Quiz deleted successfully",
    };
  });

  // ============================================
  // POST /api/quiz/:id/session - Start new session
  // ============================================
  fastify.post("/:id/session", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { id } = request.params;
    const { settings } = request.body || {};
    const teacherId = request.user.id;

    // Check if quiz exists and has questions
    const quiz = get(
      `SELECT q.id, q.title, q.settings,
              (SELECT COUNT(*) FROM questions WHERE quiz_id = q.id) as question_count
       FROM quizzes q
       WHERE q.id = ? AND q.teacher_id = ? AND q.deleted_at IS NULL`,
      [id, teacherId]
    );

    if (!quiz) {
      return reply.code(404).send({
        success: false,
        error: "Quiz not found",
      });
    }

    if (quiz.question_count === 0) {
      return reply.code(400).send({
        success: false,
        error: "Cannot start session for quiz with no questions",
      });
    }

    // Generate unique session code
    const sessionCode = generateUniqueSessionCode();
    const sessionId = uuidv4();
    const now = Date.now();

    // Merge session-specific settings with quiz settings
    const quizSettings = JSON.parse(quiz.settings || "{}");
    const sessionSettings = {
      ...quizSettings,
      ...settings,
    };

    run(
      `INSERT INTO quiz_sessions (id, quiz_id, session_code, status, settings, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [sessionId, id, sessionCode, "waiting", JSON.stringify(sessionSettings), now]
    );

    console.log(`🚀 Session created: ${sessionCode} for quiz "${quiz.title}"`);

    return reply.code(201).send({
      success: true,
      session: {
        id: sessionId,
        quiz_id: id,
        quiz_title: quiz.title,
        session_code: sessionCode,
        status: "waiting",
        settings: sessionSettings,
        question_count: quiz.question_count,
        created_at: now,
      },
    });
  });

  // ============================================
  // GET /api/quiz/sessions - List all sessions for this teacher
  // ============================================
  fastify.get("/sessions", { preHandler: authenticateTeacher }, async (request, reply) => {
    const teacherId = request.user.id;

    const sessions = all(
      `SELECT qs.id, qs.quiz_id, qs.session_code, qs.status, qs.settings,
              qs.started_at, qs.ended_at, qs.created_at,
              q.title as quiz_title,
              (SELECT COUNT(*) FROM student_states ss WHERE ss.session_id = qs.id) as student_count
       FROM quiz_sessions qs
       JOIN quizzes q ON q.id = qs.quiz_id
       WHERE q.teacher_id = ?
       ORDER BY qs.created_at DESC`,
      [teacherId]
    );

    const parsed = sessions.map(s => ({
      ...s,
      settings: JSON.parse(s.settings || "{}"),
    }));

    return reply.send({ success: true, sessions: parsed });
  });

  // ============================================
  // GET /api/quiz/session/:sessionId - Get live session data
  // ============================================
  fastify.get("/session/:sessionId", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { sessionId } = request.params;
    const teacherId = request.user.id;

    // Get session with quiz info
    const session = get(
      `SELECT qs.id, qs.quiz_id, qs.session_code, qs.status, qs.settings,
              qs.started_at, qs.ended_at, qs.created_at,
              q.title as quiz_title
       FROM quiz_sessions qs
       JOIN quizzes q ON q.id = qs.quiz_id
       WHERE qs.id = ? AND q.teacher_id = ?`,
      [sessionId, teacherId]
    );

    if (!session) {
      return reply.code(404).send({
        success: false,
        error: "Session not found",
      });
    }

    // Get all student states for this session
    const studentStates = all(
      `SELECT ss.student_id, ss.status, ss.current_index, ss.answers, ss.score,
              ss.started_at, ss.finished_at, ss.last_activity,
              (SELECT COUNT(*) FROM event_log el
               WHERE el.session_id = ss.session_id
                 AND el.student_id = ss.student_id
                 AND el.event_type = 'STUDENT_ATTENTION_AWAY') as tab_switch_count,
              (SELECT MAX(el.created_at) FROM event_log el
               WHERE el.session_id = ss.session_id
                 AND el.student_id = ss.student_id
                 AND el.event_type = 'STUDENT_ATTENTION_AWAY') as last_tab_switch_at,
              u.name as student_name, u.email as student_email
       FROM student_states ss
       JOIN users u ON u.id = ss.student_id
       WHERE ss.session_id = ?`,
      [sessionId]
    );

    // Parse JSON fields and calculate stats
    const students = studentStates.map((s) => ({
      id: s.student_id,
      name: s.student_name,
      email: s.student_email,
      status: s.status,
      current_index: s.current_index,
      answers_count: Object.keys(JSON.parse(s.answers || "{}")).length,
      score: s.score,
      started_at: s.started_at,
      finished_at: s.finished_at,
      last_activity: s.last_activity,
      tab_switch_count: Number(s.tab_switch_count || 0),
      last_tab_switch_at: s.last_tab_switch_at ? Number(s.last_tab_switch_at) : null,
      illegal_action_detected: Number(s.tab_switch_count || 0) > 0,
    }));

    // Get question count
    const questionCount = get(
      "SELECT COUNT(*) as count FROM questions WHERE quiz_id = ?",
      [session.quiz_id]
    );

    // Calculate statistics
    const stats = {
      total_students: students.length,
      active_students: students.filter((s) => s.status === "active").length,
      finished_students: students.filter((s) => s.status === "finished").length,
      kicked_students: students.filter((s) => s.status === "kicked").length,
    };

    return {
      success: true,
      session: {
        id: session.id,
        quiz_id: session.quiz_id,
        quiz_title: session.quiz_title,
        session_code: session.session_code,
        status: session.status,
        settings: JSON.parse(session.settings || "{}"),
        question_count: questionCount.count,
        started_at: session.started_at,
        ended_at: session.ended_at,
        created_at: session.created_at,
      },
      students,
      stats,
    };
  });

  // ============================================
  // PUT /api/quiz/session/:sessionId - Pause/resume/end/start session
  // ============================================
  fastify.put("/session/:sessionId", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { sessionId } = request.params;
    const { action } = request.body || {};
    const teacherId = request.user.id;

    // Validate action
    const validActions = ["start", "pause", "resume", "end"];
    if (!action || !validActions.includes(action)) {
      return reply.code(400).send({
        success: false,
        error: `Invalid action. Must be one of: ${validActions.join(", ")}`,
      });
    }

    // Get session
    const session = get(
      `SELECT qs.id, qs.status, qs.started_at, qs.settings,
              q.teacher_id
       FROM quiz_sessions qs
       JOIN quizzes q ON q.id = qs.quiz_id
       WHERE qs.id = ? AND q.teacher_id = ?`,
      [sessionId, teacherId]
    );

    if (!session) {
      return reply.code(404).send({
        success: false,
        error: "Session not found",
      });
    }

    // Validate state transitions
    const currentStatus = session.status;
    let newStatus;
    const updates = [];
    const params = [];

    switch (action) {
      case "start":
        if (currentStatus !== "waiting") {
          return reply.code(400).send({
            success: false,
            error: "Can only start a session that is in 'waiting' status",
          });
        }
        newStatus = "active";
        updates.push("status = ?", "started_at = ?");
        params.push(newStatus, Date.now());
        break;

      case "pause":
        if (currentStatus !== "active") {
          return reply.code(400).send({
            success: false,
            error: "Can only pause an active session",
          });
        }
        newStatus = "paused";
        updates.push("status = ?");
        params.push(newStatus);
        break;

      case "resume":
        if (currentStatus !== "paused") {
          return reply.code(400).send({
            success: false,
            error: "Can only resume a paused session",
          });
        }
        newStatus = "active";
        updates.push("status = ?");
        params.push(newStatus);
        break;

      case "end":
        if (currentStatus === "ended") {
          return reply.code(400).send({
            success: false,
            error: "Session is already ended",
          });
        }
        const endedAt = Date.now();
        newStatus = "ended";
        updates.push("status = ?", "ended_at = ?");
        params.push(newStatus, endedAt);

        // Auto-finish all active students with proper scoring details.
        const activeStudents = all(
          "SELECT student_id FROM student_states WHERE session_id = ? AND status = 'active'",
          [sessionId]
        );

        for (const student of activeStudents) {
          try {
            stateManager.finishQuiz(sessionId, student.student_id);
          } catch (error) {
            console.error(`❌ Failed to auto-finish student ${student.student_id}:`, error);
          }
        }
        break;
    }

    params.push(sessionId);
    run(`UPDATE quiz_sessions SET ${updates.join(", ")} WHERE id = ?`, params);

    console.log(`📢 Session ${sessionId} action: ${action} -> ${newStatus}`);

    // Emit socket events to notify students in real-time
    const io = getIO();
    if (io) {
      const now = Date.now();
      const settings = JSON.parse(session.settings || '{}');
      switch (action) {
        case 'start':
          io.to(`session:${sessionId}`).emit('quiz:started', {
            startTime: now,
            timeLimit: settings.timeLimit || null,
          });
          break;
        case 'pause':
          io.to(`session:${sessionId}`).emit('quiz:paused', { timestamp: now });
          break;
        case 'resume':
          io.to(`session:${sessionId}`).emit('quiz:resumed', {
            timestamp: now,
            remainingTime: settings.timeLimit ? settings.timeLimit * 60 * 1000 : null,
          });
          break;
        case 'end':
          {
            const showResultsToStudents = shouldShowResultsToStudents(session.settings);
            const endMessage = showResultsToStudents
              ? 'Quiz ended by teacher'
              : 'Quiz ended by teacher. Results are hidden.';

            releaseResultsToConnectedStudents(sessionId, now, endMessage, {
              showResults: showResultsToStudents,
            });
          }
          break;
      }
    }

    // Get updated session
    const updatedSession = get(
      "SELECT id, status, started_at, ended_at FROM quiz_sessions WHERE id = ?",
      [sessionId]
    );

    return {
      success: true,
      session: updatedSession,
      message: `Session ${action}ed successfully`,
    };
  });

  // ============================================
  // DELETE /api/quiz/session/:sessionId/student/:studentId - Kick student
  // ============================================
  fastify.delete("/session/:sessionId/student/:studentId", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { sessionId, studentId } = request.params;
    const { reason } = request.body || {};
    const teacherId = request.user.id;

    // Verify session belongs to teacher
    const session = get(
      `SELECT qs.id
       FROM quiz_sessions qs
       JOIN quizzes q ON q.id = qs.quiz_id
       WHERE qs.id = ? AND q.teacher_id = ?`,
      [sessionId, teacherId]
    );

    if (!session) {
      return reply.code(404).send({
        success: false,
        error: "Session not found",
      });
    }

    // Check if student is in this session
    const studentState = get(
      `SELECT ss.id, ss.status, u.name, u.email
       FROM student_states ss
       JOIN users u ON u.id = ss.student_id
       WHERE ss.session_id = ? AND ss.student_id = ?`,
      [sessionId, studentId]
    );

    if (!studentState) {
      return reply.code(404).send({
        success: false,
        error: "Student not found in this session",
      });
    }

    if (studentState.status === "kicked") {
      return reply.code(400).send({
        success: false,
        error: "Student is already kicked",
      });
    }

    // Update student status to kicked with optional duration
    const kickDurationStr = request.query ? request.query.kickDuration : null;
    const kickDuration = kickDurationStr ? Number(kickDurationStr) : null;
    let kickUntil = null;
    
    if (kickDuration && kickDuration > 0) {
      kickUntil = Date.now() + (kickDuration * 60 * 1000);
    }
    
    stateManager.updateStudentStatus(sessionId, studentId, "kicked", kickUntil);

    console.log(`👢 Student kicked: ${studentState.name} (${studentState.email}) from session ${sessionId}${kickDuration ? ` for ${kickDuration} min` : ''}`);

    const io = getIO();
    if (io) {
      const now = Date.now();
      const kickReason = reason || (kickDuration ? `Removed by teacher for ${kickDuration} minutes` : "Removed by teacher");
      const studentSocketId = getSocketByUserId(studentId);

      if (studentSocketId) {
        io.to(studentSocketId).emit("session:kicked", {
          reason: kickReason,
          timestamp: now,
          kickUntil,
        });
      }

      io.to(`teacher:${sessionId}`).emit("student:kicked", {
        studentId,
        studentName: studentState.name,
        reason: kickReason,
        timestamp: now,
        kickDuration,
        kickUntil,
      });
    }

    // Auto-unkick logic
    if (kickDuration && kickDuration > 0) {
      setTimeout(() => {
        try {
          // Re-fetch session info for remainingTime calculation
          const currentSession = get(
            `SELECT qs.id, qs.status, qs.settings, qs.started_at FROM quiz_sessions qs WHERE qs.id = ?`,
            [sessionId]
          );
          // Check if still kicked before unkicking
          const currentState = get(
            `SELECT status FROM student_states WHERE session_id = ? AND student_id = ?`,
            [sessionId, studentId]
          );
          if (currentState && currentState.status === 'kicked') {
            stateManager.updateStudentStatus(sessionId, studentId, 'active', null);
            console.log(`🔓 Auto-unkicked: ${studentState.name} from session ${sessionId} after ${kickDuration} min`);
            const ioInst = getIO();
            if (ioInst) {
              const remainingTime = computeRemainingTime(currentSession);
              const studentSyncState = getStudentSyncState(sessionId, studentId);
              const studentSocketId = getSocketByUserId(studentId);
              if (studentSocketId) {
                ioInst.to(studentSocketId).emit('session:unkicked', {
                  timestamp: Date.now(),
                  sessionStatus: currentSession ? currentSession.status : 'active',
                  remainingTime,
                  message: 'You have been automatically restored to the quiz',
                });
                if (studentSyncState) {
                  ioInst.to(studentSocketId).emit('state:synced', studentSyncState);
                }
              }
              ioInst.to(`teacher:${sessionId}`).emit('student:unkicked', {
                studentId,
                studentName: studentState.name,
                timestamp: Date.now(),
              });
            }
          }
        } catch (e) {
          console.error('Auto-unkick failed:', e);
        }
      }, kickDuration * 60 * 1000);
    }

    return {
      success: true,
      message: `Student ${studentState.name} has been removed from the session`,
      kicked: {
        student_id: studentId,
        name: studentState.name,
        email: studentState.email,
        reason: reason || "Removed by teacher",
      },
    };
  });

  // ============================================
  // POST /api/quiz/session/:sessionId/student/:studentId/unkick - Restore kicked student
  // ============================================
  fastify.post("/session/:sessionId/student/:studentId/unkick", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { sessionId, studentId } = request.params;
    const teacherId = request.user.id;

    // Verify session belongs to teacher
    const session = get(
      `SELECT qs.id, qs.status, qs.settings, qs.started_at
       FROM quiz_sessions qs
       JOIN quizzes q ON q.id = qs.quiz_id
       WHERE qs.id = ? AND q.teacher_id = ?`,
      [sessionId, teacherId]
    );

    if (!session) {
      return reply.code(404).send({
        success: false,
        error: "Session not found",
      });
    }

    if (session.status === "ended") {
      return reply.code(400).send({
        success: false,
        error: "Cannot unkick after session has ended",
      });
    }

    // Check if student is in this session
    const studentState = get(
      `SELECT ss.id, ss.status, ss.current_index, u.name, u.email
       FROM student_states ss
       JOIN users u ON u.id = ss.student_id
       WHERE ss.session_id = ? AND ss.student_id = ?`,
      [sessionId, studentId]
    );

    if (!studentState) {
      return reply.code(404).send({
        success: false,
        error: "Student not found in this session",
      });
    }

    if (studentState.status !== "kicked") {
      return reply.code(400).send({
        success: false,
        error: "Student is not kicked",
      });
    }

    stateManager.updateStudentStatus(sessionId, studentId, "active");

    const now = Date.now();
    const remainingTime = computeRemainingTime(session);
    const studentSyncState = getStudentSyncState(sessionId, studentId);

    const io = getIO();
    if (io) {
      const studentSocketId = getSocketByUserId(studentId);

      if (studentSocketId) {
        io.to(studentSocketId).emit("session:unkicked", {
          timestamp: now,
          sessionStatus: session.status,
          remainingTime,
          message: "Teacher allowed you back into the quiz",
        });

        if (studentSyncState) {
          io.to(studentSocketId).emit("state:synced", studentSyncState);
        }
      }

      io.to(`teacher:${sessionId}`).emit("student:unkicked", {
        studentId,
        studentName: studentState.name,
        timestamp: now,
      });
    }

    console.log(`✅ Student un-kicked: ${studentState.name} (${studentState.email}) in session ${sessionId}`);

    return {
      success: true,
      message: `Student ${studentState.name} restored to the session`,
      unkicked: {
        student_id: studentId,
        name: studentState.name,
        email: studentState.email,
        status: "active",
        resume_from_index: studentState.current_index,
      },
      session_status: session.status,
      remaining_time: remainingTime,
    };
  });

  // ============================================
  // GET /api/quiz/session/:sessionId/results - Detailed results for analytics
  // ============================================
  fastify.get("/session/:sessionId/results", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { sessionId } = request.params;
    const teacherId = request.user.id;

    // Get session with quiz info
    const session = get(
      `SELECT qs.id, qs.quiz_id, qs.session_code, qs.status, qs.settings,
              qs.started_at, qs.ended_at, qs.created_at,
              q.title as quiz_title
       FROM quiz_sessions qs
       JOIN quizzes q ON q.id = qs.quiz_id
       WHERE qs.id = ? AND q.teacher_id = ?`,
      [sessionId, teacherId]
    );

    if (!session) {
      return reply.code(404).send({ success: false, error: "Session not found" });
    }

    // Get questions for this quiz
    const questions = all(
      `SELECT id, type, question_text, correct_answer, points, order_index, options,
              image_path, image_alt, image_width, image_height, canvas_enabled
       FROM questions WHERE quiz_id = ? ORDER BY order_index ASC`,
      [session.quiz_id]
    );

    const totalPoints = questions.reduce((sum, q) => sum + q.points, 0);

    // Get all student states
    const studentStates = all(
      `SELECT ss.student_id, ss.status, ss.answers, ss.manual_grades, ss.score, ss.question_order,
              ss.started_at, ss.finished_at,
              u.name as student_name, u.email as student_email, u.roll_number as student_roll_number
       FROM student_states ss
       JOIN users u ON u.id = ss.student_id
       WHERE ss.session_id = ?`,
      [sessionId]
    );

    // Build per-student results with answer breakdown
    const students = studentStates.map((s) => {
      const answers = JSON.parse(s.answers || "{}");
      const manualGrades = JSON.parse(s.manual_grades || "{}");
      const questionOrder = JSON.parse(s.question_order || "[]");
      const totalQ = questionOrder.length || questions.length;

      let correct = 0;
      let earned = 0;
      const answerDetails = questions.map((q) => {
        const studentAnswer = answers[q.id];
        const manualGrade = manualGrades[q.id];
        const hasCorrectAnswer = q.correct_answer != null && q.correct_answer.toString().trim() !== '';
        const isExactMatch = hasCorrectAnswer && studentAnswer &&
          studentAnswer.answer.toString().toLowerCase().trim() ===
          q.correct_answer.toString().toLowerCase().trim();

        const isShortAnswer = q.type === 'short_answer';
        const hasAnswer = studentAnswer && studentAnswer.answer != null && studentAnswer.answer !== '';
        const hasDrawing = !!studentAnswer?.drawing_data;
        const needsReview = isShortAnswer && (hasAnswer || hasDrawing) && !isExactMatch && !manualGrade;

        let isCorrect;
        let pointsEarned;
        if (manualGrade) {
          isCorrect = manualGrade.points > 0;
          pointsEarned = manualGrade.points;
        } else {
          isCorrect = !!isExactMatch;
          pointsEarned = isCorrect ? q.points : 0;
        }

        if (isCorrect) {
          correct++;
          earned += pointsEarned;
        } else {
          earned += pointsEarned; // could be partial from manual grade
        }
        return {
          question_id: q.id,
          type: q.type,
          question_text: q.question_text,
          image_path: q.image_path || null,
          image_alt: q.image_alt || null,
          image_width: q.image_width || null,
          image_height: q.image_height || null,
          canvas_enabled: q.canvas_enabled === true || Number(q.canvas_enabled || 0) === 1,
          image_url: q.image_path ? `/media/questions/${q.image_path}` : null,
          student_answer: studentAnswer?.answer ?? null,
          drawing_data: studentAnswer?.drawing_data || null,
          correct_answer: q.correct_answer,
          correct: isCorrect,
          points_earned: pointsEarned,
          max_points: q.points,
          needs_review: needsReview,
          manually_graded: !!manualGrade,
        };
      });

      const percentage = totalPoints > 0 ? Math.round((earned / totalPoints) * 100) : 0;
      const timeTaken = s.finished_at && s.started_at
        ? Math.round((s.finished_at - s.started_at) / 1000)
        : null;

      return {
        id: s.student_id,
        name: s.student_name,
        email: s.student_email,
        roll_number: s.student_roll_number || null,
        status: s.status,
        score: s.score ?? percentage,
        percentage,
        correct,
        total: totalQ,
        maxScore: totalPoints,
        earnedPoints: earned,
        timeTaken,
        passed: percentage >= (JSON.parse(session.settings || "{}").passingScore || 50),
        started_at: s.started_at,
        finished_at: s.finished_at,
        answers: answerDetails,
      };
    });

    // Question analysis
    const questionAnalysis = questions.map((q) => {
      let correctCount = 0;
      let totalAnswered = 0;
      for (const s of studentStates) {
        const answers = JSON.parse(s.answers || "{}");
        const sa = answers[q.id];
        if (sa) {
          totalAnswered++;
          if (sa.answer && q.correct_answer && q.correct_answer.trim() !== '' &&
              sa.answer.toString().toLowerCase().trim() === q.correct_answer.toLowerCase().trim()) {
            correctCount++;
          }
        }
      }
      return {
        id: q.id,
        type: q.type,
          question_text: q.question_text,
          image_path: q.image_path || null,
        image_alt: q.image_alt || null,
        image_width: q.image_width || null,
        image_height: q.image_height || null,
        canvas_enabled: q.canvas_enabled === true || Number(q.canvas_enabled || 0) === 1,
        image_url: q.image_path ? `/media/questions/${q.image_path}` : null,
        correct_answer: q.correct_answer,
        points: q.points,
        total_answered: totalAnswered,
        correct_count: correctCount,
        correct_percentage: totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0,
      };
    });

    // Summary stats
    const finishedStudents = students.filter((s) => s.status === "finished");
    const scoredStudents = students.filter((s) => s.percentage !== null);
    const avgScore = scoredStudents.length > 0
      ? scoredStudents.reduce((sum, s) => sum + s.percentage, 0) / scoredStudents.length
      : 0;
    const passRate = scoredStudents.length > 0
      ? (scoredStudents.filter((s) => s.passed).length / scoredStudents.length) * 100
      : 0;
    const timesArr = students.filter((s) => s.timeTaken !== null).map((s) => s.timeTaken);
    const avgTime = timesArr.length > 0
      ? Math.round(timesArr.reduce((a, b) => a + b, 0) / timesArr.length)
      : 0;

    return {
      success: true,
      session: {
        id: session.id,
        quiz_id: session.quiz_id,
        quiz_title: session.quiz_title,
        session_code: session.session_code,
        status: session.status,
        settings: JSON.parse(session.settings || "{}"),
        started_at: session.started_at,
        ended_at: session.ended_at,
      },
      summary: {
        totalStudents: students.length,
        finishedStudents: finishedStudents.length,
        avgScore,
        passRate,
        avgTime,
        totalQuestions: questions.length,
      },
      students,
      questionAnalysis,
    };
  });

  // ============================================
  // POST /api/quiz/session/:sessionId/grade - Teacher manually grades a short answer
  // ============================================
  fastify.post("/session/:sessionId/grade", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { sessionId } = request.params;
    const { studentId, questionId, points } = request.body || {};
    const teacherId = request.user.id;

    if (!studentId || !questionId || points === undefined) {
      return reply.code(400).send({ success: false, error: "studentId, questionId, and points are required" });
    }

    // Verify teacher owns this session
    const session = get(
      `SELECT qs.id, qs.quiz_id FROM quiz_sessions qs
       JOIN quizzes q ON q.id = qs.quiz_id
       WHERE qs.id = ? AND q.teacher_id = ?`,
      [sessionId, teacherId]
    );
    if (!session) {
      return reply.code(404).send({ success: false, error: "Session not found" });
    }

    // Verify question belongs to the quiz and is short_answer
    const question = get(
      "SELECT id, type, points as max_points FROM questions WHERE id = ? AND quiz_id = ?",
      [questionId, session.quiz_id]
    );
    if (!question) {
      return reply.code(404).send({ success: false, error: "Question not found" });
    }
    if (question.type !== 'short_answer') {
      return reply.code(400).send({ success: false, error: "Only short answer questions can be manually graded" });
    }

    // Clamp points
    const gradedPoints = Math.max(0, Math.min(Number(points), question.max_points));

    // Get current student state
    const state = get(
      "SELECT id, manual_grades, answers FROM student_states WHERE session_id = ? AND student_id = ?",
      [sessionId, studentId]
    );
    if (!state) {
      return reply.code(404).send({ success: false, error: "Student state not found" });
    }

    // Update manual grades
    const manualGrades = JSON.parse(state.manual_grades || "{}");
    manualGrades[questionId] = {
      points: gradedPoints,
      graded_at: Date.now(),
    };

    run(
      "UPDATE student_states SET manual_grades = ? WHERE id = ?",
      [JSON.stringify(manualGrades), state.id]
    );

    // Recalculate score with manual grades applied
    const answers = JSON.parse(state.answers || "{}");
    const questions = all(
      "SELECT id, type, correct_answer, points FROM questions WHERE quiz_id = ?",
      [session.quiz_id]
    );

    let earnedPoints = 0;
    let totalPoints = 0;
    for (const q of questions) {
      totalPoints += q.points;
      const studentAnswer = answers[q.id];
      const mg = manualGrades[q.id];
      if (mg) {
        earnedPoints += mg.points;
      } else {
        const isCorrect = studentAnswer &&
          studentAnswer.answer.toString().toLowerCase().trim() ===
          q.correct_answer.toString().toLowerCase().trim();
        if (isCorrect) earnedPoints += q.points;
      }
    }
    const newScore = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;

    run(
      "UPDATE student_states SET score = ? WHERE id = ?",
      [newScore, state.id]
    );

    saveDatabase();

    return {
      success: true,
      questionId,
      studentId,
      points: gradedPoints,
      newScore,
    };
  });

  // ============================================
  // GET /api/quiz/join/:sessionCode - Get session info for students
  // (Public endpoint for joining)
  // ============================================
  fastify.get("/join/:sessionCode", { preHandler: authenticate }, async (request, reply) => {
    const { sessionCode } = request.params;
    const studentId = request.user.id;

    // Find active session with this code
    const session = get(
      `SELECT qs.id, qs.quiz_id, qs.status, qs.settings, qs.started_at,
              q.title as quiz_title
       FROM quiz_sessions qs
       JOIN quizzes q ON q.id = qs.quiz_id
       WHERE qs.session_code = ? AND qs.status != 'ended'`,
      [sessionCode.toUpperCase()]
    );

    if (!session) {
      return reply.code(404).send({
        success: false,
        error: "Session not found or has ended",
      });
    }

    // Check if student was kicked from this session
    const existingState = get(
      "SELECT status FROM student_states WHERE session_id = ? AND student_id = ?",
      [session.id, studentId]
    );

    if (existingState?.status === "kicked") {
      return reply.code(403).send({
        success: false,
        error: "You have been removed from this session",
      });
    }

    // Get question count
    const questionCount = get(
      "SELECT COUNT(*) as count FROM questions WHERE quiz_id = ?",
      [session.quiz_id]
    );

    return {
      success: true,
      session: {
        id: session.id,
        quiz_title: session.quiz_title,
        status: session.status,
        question_count: questionCount.count,
        settings: JSON.parse(session.settings || "{}"),
        started_at: session.started_at,
      },
    };
  });
}

module.exports = quizRoutes;
