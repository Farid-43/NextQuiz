// packages/server/src/routes/students.js
// Student Management Routes - Step 21

const bcrypt = require("bcryptjs");
const { run, get, all, saveDatabase } = require("../db");
const { authenticateTeacher } = require("./auth");

function normalizeRollNumber(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  return normalized.length > 0 ? normalized : null;
}

async function studentRoutes(fastify, options) {

  // ============================================
  // GET /api/students - List all students
  // ============================================
  fastify.get("/", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { search, sort, order } = request.query;

    let query = `
      SELECT u.id, u.email, u.name, u.roll_number, u.created_at,
             COUNT(DISTINCT ss.session_id) as quiz_count,
             ROUND(AVG(CASE WHEN ss.score IS NOT NULL THEN ss.score END), 1) as avg_score,
             MAX(ss.last_activity) as last_active
      FROM users u
      LEFT JOIN student_states ss ON ss.student_id = u.id
      WHERE u.role = 'student'
    `;

    const params = [];

    if (search) {
      query += ` AND (u.name LIKE ? OR u.email LIKE ? OR u.roll_number LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    query += ` GROUP BY u.id`;

    // Sort
    const allowedSorts = ["name", "email", "roll_number", "quiz_count", "avg_score", "last_active", "created_at"];
    const sortCol = allowedSorts.includes(sort) ? sort : "created_at";
    const sortOrder = order === "asc" ? "ASC" : "DESC";
    query += ` ORDER BY ${sortCol} ${sortOrder}`;

    const students = all(query, params);

    return reply.send({
      success: true,
      students,
      total: students.length,
    });
  });

  // ============================================
  // POST /api/students - Add a new student
  // ============================================
  fastify.post("/", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { email, password, name } = request.body || {};
    const rollNumber = normalizeRollNumber(request.body?.rollNumber ?? request.body?.roll_number);

    if (!email || !password || !name) {
      return reply.code(400).send({
        success: false,
        error: "Email, password, and name are required",
      });
    }

    if (password.length < 6) {
      return reply.code(400).send({
        success: false,
        error: "Password must be at least 6 characters",
      });
    }

    // Check for duplicate email
    const existing = get("SELECT id FROM users WHERE email = ?", [email.toLowerCase()]);
    if (existing) {
      return reply.code(409).send({
        success: false,
        error: "Email already registered",
      });
    }

    if (rollNumber) {
      if (rollNumber.length > 64) {
        return reply.code(400).send({
          success: false,
          error: "Roll number must be 64 characters or fewer",
        });
      }
      const existingRoll = get("SELECT id FROM users WHERE roll_number = ?", [rollNumber]);
      if (existingRoll) {
        return reply.code(409).send({
          success: false,
          error: "Roll number already registered",
        });
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);

    run(
      `INSERT INTO users (email, password_hash, name, role, roll_number) VALUES (?, ?, ?, 'student', ?)`,
      [email.toLowerCase(), passwordHash, name.trim(), rollNumber]
    );
    saveDatabase();

    const student = get(
      "SELECT id, email, name, role, roll_number, created_at FROM users WHERE email = ?",
      [email.toLowerCase()]
    );

    console.log(`👤 Student created by teacher: ${student.name} (${student.email})`);

    return reply.code(201).send({
      success: true,
      student,
    });
  });

  // ============================================
  // POST /api/students/bulk - Add multiple students
  // ============================================
  fastify.post("/bulk", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { students: studentList } = request.body || {};

    if (!Array.isArray(studentList) || studentList.length === 0) {
      return reply.code(400).send({
        success: false,
        error: "Provide an array of students with name, email, and password",
      });
    }

    const results = { created: 0, skipped: 0, errors: [] };

    for (const s of studentList) {
      try {
        if (!s.email || !s.password || !s.name) {
          results.errors.push({ email: s.email || "unknown", error: "Missing required fields" });
          results.skipped++;
          continue;
        }
        if (s.password.length < 6) {
          results.errors.push({ email: s.email, error: "Password too short" });
          results.skipped++;
          continue;
        }

        const existing = get("SELECT id FROM users WHERE email = ?", [s.email.toLowerCase()]);
        if (existing) {
          results.errors.push({ email: s.email, error: "Already registered" });
          results.skipped++;
          continue;
        }

        const rollNumber = normalizeRollNumber(s.rollNumber ?? s.roll_number);
        if (rollNumber && rollNumber.length > 64) {
          results.errors.push({ email: s.email, error: "Roll number must be 64 characters or fewer" });
          results.skipped++;
          continue;
        }
        if (rollNumber) {
          const existingRoll = get("SELECT id FROM users WHERE roll_number = ?", [rollNumber]);
          if (existingRoll) {
            results.errors.push({ email: s.email, error: "Roll number already registered" });
            results.skipped++;
            continue;
          }
        }

        const hash = await bcrypt.hash(s.password, 10);
        run(
          `INSERT INTO users (email, password_hash, name, role, roll_number) VALUES (?, ?, ?, 'student', ?)`,
          [s.email.toLowerCase(), hash, s.name.trim(), rollNumber]
        );
        results.created++;
      } catch (err) {
        results.errors.push({ email: s.email, error: err.message });
        results.skipped++;
      }
    }

    saveDatabase();

    return reply.send({
      success: true,
      ...results,
    });
  });

  // ============================================
  // GET /api/students/:id - Get student detail with history
  // ============================================
  fastify.get("/:id", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { id } = request.params;

    const student = get(
      "SELECT id, email, name, role, roll_number, created_at FROM users WHERE id = ? AND role = 'student'",
      [id]
    );

    if (!student) {
      return reply.code(404).send({ success: false, error: "Student not found" });
    }

    // Get quiz history
    const history = all(
      `SELECT ss.session_id, ss.status, ss.score, ss.started_at, ss.finished_at,
              ss.answers, ss.current_index, ss.last_activity,
              qs.session_code, qs.status as session_status,
              q.title as quiz_title, q.id as quiz_id,
              (SELECT COUNT(*) FROM questions WHERE quiz_id = q.id) as total_questions
       FROM student_states ss
       JOIN quiz_sessions qs ON qs.id = ss.session_id
       JOIN quizzes q ON q.id = qs.quiz_id
       WHERE ss.student_id = ?
       ORDER BY ss.started_at DESC`,
      [id]
    );

    // Parse answers to get count
    const quizHistory = history.map(h => {
      let answersCount = 0;
      try {
        const answers = JSON.parse(h.answers || "{}");
        answersCount = Object.keys(answers).length;
      } catch {}
      return {
        session_id: h.session_id,
        quiz_id: h.quiz_id,
        quiz_title: h.quiz_title,
        session_code: h.session_code,
        status: h.status,
        session_status: h.session_status,
        score: h.score,
        answers_count: answersCount,
        total_questions: h.total_questions,
        started_at: h.started_at,
        finished_at: h.finished_at,
        last_activity: h.last_activity,
      };
    });

    // Compute stats
    const completedQuizzes = quizHistory.filter(h => h.status === "finished");
    const scores = completedQuizzes.map(h => h.score).filter(s => s != null);
    const avgScore = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
    const bestScore = scores.length > 0 ? Math.max(...scores) : null;
    const worstScore = scores.length > 0 ? Math.min(...scores) : null;

    return reply.send({
      success: true,
      student,
      stats: {
        total_quizzes: quizHistory.length,
        completed: completedQuizzes.length,
        avg_score: avgScore,
        best_score: bestScore,
        worst_score: worstScore,
      },
      history: quizHistory,
    });
  });

  // ============================================
  // PUT /api/students/:id/password - Reset password
  // ============================================
  fastify.put("/:id/password", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { id } = request.params;
    const { password } = request.body || {};

    if (!password || password.length < 6) {
      return reply.code(400).send({
        success: false,
        error: "Password must be at least 6 characters",
      });
    }

    const student = get("SELECT id FROM users WHERE id = ? AND role = 'student'", [id]);
    if (!student) {
      return reply.code(404).send({ success: false, error: "Student not found" });
    }

    const hash = await bcrypt.hash(password, 10);
    run("UPDATE users SET password_hash = ? WHERE id = ?", [hash, id]);
    saveDatabase();

    console.log(`🔑 Password reset for student ID: ${id}`);

    return reply.send({ success: true, message: "Password updated" });
  });

  // ============================================
  // PUT /api/students/:id - Update student info
  // ============================================
  fastify.put("/:id", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { id } = request.params;
    const { name, email } = request.body || {};
    const hasRollNumberField = Object.prototype.hasOwnProperty.call(request.body || {}, "rollNumber") ||
      Object.prototype.hasOwnProperty.call(request.body || {}, "roll_number");
    const rollNumber = normalizeRollNumber(request.body?.rollNumber ?? request.body?.roll_number);

    const student = get("SELECT id FROM users WHERE id = ? AND role = 'student'", [id]);
    if (!student) {
      return reply.code(404).send({ success: false, error: "Student not found" });
    }

    if (email) {
      const emailExists = get(
        "SELECT id FROM users WHERE email = ? AND id != ?",
        [email.toLowerCase(), id]
      );
      if (emailExists) {
        return reply.code(409).send({ success: false, error: "Email already in use" });
      }
    }

    if (hasRollNumberField) {
      if (rollNumber && rollNumber.length > 64) {
        return reply.code(400).send({ success: false, error: "Roll number must be 64 characters or fewer" });
      }
      if (rollNumber) {
        const existingRoll = get(
          "SELECT id FROM users WHERE roll_number = ? AND id != ?",
          [rollNumber, id]
        );
        if (existingRoll) {
          return reply.code(409).send({ success: false, error: "Roll number already in use" });
        }
      }
    }

    const updates = [];
    const params = [];
    if (name) { updates.push("name = ?"); params.push(name.trim()); }
    if (email) { updates.push("email = ?"); params.push(email.toLowerCase()); }
    if (hasRollNumberField) { updates.push("roll_number = ?"); params.push(rollNumber); }

    if (updates.length === 0) {
      return reply.code(400).send({ success: false, error: "Nothing to update" });
    }

    params.push(id);
    run(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, params);
    saveDatabase();

    const updated = get(
      "SELECT id, email, name, role, roll_number, created_at FROM users WHERE id = ?",
      [id]
    );

    return reply.send({ success: true, student: updated });
  });

  // ============================================
  // DELETE /api/students/:id - Delete student
  // ============================================
  fastify.delete("/:id", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { id } = request.params;

    const student = get("SELECT id, name FROM users WHERE id = ? AND role = 'student'", [id]);
    if (!student) {
      return reply.code(404).send({ success: false, error: "Student not found" });
    }

    // Delete student states
    run("DELETE FROM student_states WHERE student_id = ?", [id]);
    // Delete user
    run("DELETE FROM users WHERE id = ?", [id]);
    saveDatabase();

    console.log(`🗑️ Student deleted: ${student.name} (ID: ${id})`);

    return reply.send({ success: true, message: "Student deleted" });
  });

  // ============================================
  // POST /api/students/bulk-delete - Bulk delete students
  // ============================================
  fastify.post("/bulk-delete", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { ids } = request.body || {};

    if (!Array.isArray(ids) || ids.length === 0) {
      return reply.code(400).send({
        success: false,
        error: "Provide an array of student IDs",
      });
    }

    let deletedCount = 0;
    for (const id of ids) {
      const student = get("SELECT id FROM users WHERE id = ? AND role = 'student'", [id]);
      if (student) {
        run("DELETE FROM student_states WHERE student_id = ?", [id]);
        run("DELETE FROM users WHERE id = ?", [id]);
        deletedCount++;
      }
    }

    saveDatabase();

    console.log(`🗑️ Bulk deleted ${deletedCount} students`);

    return reply.send({
      success: true,
      deleted: deletedCount,
    });
  });

  // ============================================
  // POST /api/students/bulk-reset-password - Bulk reset passwords
  // ============================================
  fastify.post("/bulk-reset-password", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { ids, password } = request.body || {};

    if (!Array.isArray(ids) || ids.length === 0) {
      return reply.code(400).send({
        success: false,
        error: "Provide an array of student IDs",
      });
    }

    if (!password || password.length < 6) {
      return reply.code(400).send({
        success: false,
        error: "Password must be at least 6 characters",
      });
    }

    const hash = await bcrypt.hash(password, 10);
    let resetCount = 0;

    for (const id of ids) {
      const student = get("SELECT id FROM users WHERE id = ? AND role = 'student'", [id]);
      if (student) {
        run("UPDATE users SET password_hash = ? WHERE id = ?", [hash, id]);
        resetCount++;
      }
    }

    saveDatabase();

    console.log(`🔑 Bulk password reset for ${resetCount} students`);

    return reply.send({
      success: true,
      reset: resetCount,
    });
  });
}

module.exports = studentRoutes;
