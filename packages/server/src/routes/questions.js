// packages/server/src/routes/questions.js
// Question Management Routes - Step 7
// Handles CRUD operations for questions and file imports

const { v4: uuidv4 } = require("uuid");
const { run, get, all, saveDatabase } = require("../db");
const { authenticateTeacher } = require("./auth");
const {
  parseQuestionsFromFile,
  validateQuestions,
  generateCSVTemplate,
  QUESTION_TYPES,
} = require("../services/import");

/**
 * Register question routes
 */
async function questionRoutes(fastify, options) {
  
  // ============================================
  // POST /api/quiz/:quizId/questions - Add single question
  // ============================================
  fastify.post("/:quizId/questions", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { quizId } = request.params;
    const { type, question_text, options, correct_answer, time_limit, points } = request.body || {};
    const teacherId = request.user.id;

    // Verify quiz exists and belongs to teacher
    const quiz = get(
      "SELECT id FROM quizzes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL",
      [quizId, teacherId]
    );

    if (!quiz) {
      return reply.code(404).send({
        success: false,
        error: "Quiz not found",
      });
    }

    // Validate input
    if (!question_text || question_text.trim().length < 3) {
      return reply.code(400).send({
        success: false,
        error: "Question text is required (min 3 characters)",
      });
    }

    if (!QUESTION_TYPES.includes(type)) {
      return reply.code(400).send({
        success: false,
        error: `Invalid type. Must be one of: ${QUESTION_TYPES.join(", ")}`,
      });
    }

    if (!correct_answer && type !== 'short_answer') {
      return reply.code(400).send({
        success: false,
        error: "Correct answer is required",
      });
    }

    // Get next order_index
    const lastQuestion = get(
      "SELECT MAX(order_index) as max_order FROM questions WHERE quiz_id = ?",
      [quizId]
    );
    const orderIndex = (lastQuestion?.max_order ?? -1) + 1;

    const questionId = uuidv4();
    const now = Date.now();

    run(
      `INSERT INTO questions (id, quiz_id, type, question_text, options, correct_answer, time_limit, points, order_index, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        questionId,
        quizId,
        type,
        question_text.trim(),
        JSON.stringify(options || []),
        correct_answer || '',
        time_limit !== undefined && time_limit !== null && time_limit > 0 ? Math.min(Math.max(time_limit, 5), 300) : null,
        points || 1,
        orderIndex,
        now,
      ]
    );

    console.log(`❓ Question added to quiz ${quizId}`);

    return reply.code(201).send({
      success: true,
      question: {
        id: questionId,
        quiz_id: quizId,
        type,
        question_text: question_text.trim(),
        options: options || [],
        correct_answer,
        time_limit: time_limit !== undefined && time_limit !== null && time_limit > 0 ? Math.min(Math.max(time_limit, 5), 300) : null,
        points: points || 1,
        order_index: orderIndex,
      },
    });
  });

  // ============================================
  // GET /api/quiz/:quizId/questions - List all questions
  // ============================================
  fastify.get("/:quizId/questions", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { quizId } = request.params;
    const teacherId = request.user.id;

    // Verify quiz exists and belongs to teacher
    const quiz = get(
      "SELECT id, title FROM quizzes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL",
      [quizId, teacherId]
    );

    if (!quiz) {
      return reply.code(404).send({
        success: false,
        error: "Quiz not found",
      });
    }

    const questions = all(
      `SELECT id, type, question_text, options, correct_answer, time_limit, points, order_index
       FROM questions
       WHERE quiz_id = ?
       ORDER BY order_index ASC`,
      [quizId]
    );

    // Parse JSON fields
    const parsedQuestions = questions.map((q) => ({
      ...q,
      options: JSON.parse(q.options || "[]"),
    }));

    return {
      success: true,
      quiz_id: quizId,
      quiz_title: quiz.title,
      questions: parsedQuestions,
      count: parsedQuestions.length,
    };
  });

  // ============================================
  // PUT /api/quiz/:quizId/questions/:questionId - Update question
  // ============================================
  fastify.put("/:quizId/questions/:questionId", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { quizId, questionId } = request.params;
    const { type, question_text, options, correct_answer, time_limit, points } = request.body || {};
    const teacherId = request.user.id;

    // Verify quiz exists and belongs to teacher
    const quiz = get(
      "SELECT id FROM quizzes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL",
      [quizId, teacherId]
    );

    if (!quiz) {
      return reply.code(404).send({
        success: false,
        error: "Quiz not found",
      });
    }

    // Verify question exists
    const existing = get(
      "SELECT id FROM questions WHERE id = ? AND quiz_id = ?",
      [questionId, quizId]
    );

    if (!existing) {
      return reply.code(404).send({
        success: false,
        error: "Question not found",
      });
    }

    // Build update query dynamically
    const updates = [];
    const params = [];

    if (type !== undefined) {
      if (!QUESTION_TYPES.includes(type)) {
        return reply.code(400).send({
          success: false,
          error: `Invalid type. Must be one of: ${QUESTION_TYPES.join(", ")}`,
        });
      }
      updates.push("type = ?");
      params.push(type);
    }

    if (question_text !== undefined) {
      if (question_text.trim().length < 3) {
        return reply.code(400).send({
          success: false,
          error: "Question text must be at least 3 characters",
        });
      }
      updates.push("question_text = ?");
      params.push(question_text.trim());
    }

    if (options !== undefined) {
      updates.push("options = ?");
      params.push(JSON.stringify(options));
    }

    if (correct_answer !== undefined) {
      updates.push("correct_answer = ?");
      params.push(correct_answer);
    }

    if (time_limit !== undefined) {
      updates.push("time_limit = ?");
      params.push(time_limit !== null && time_limit > 0 ? Math.min(Math.max(time_limit, 5), 300) : null);
    }

    if (points !== undefined) {
      updates.push("points = ?");
      params.push(Math.min(Math.max(points, 1), 100));
    }

    if (updates.length === 0) {
      return reply.code(400).send({
        success: false,
        error: "No fields to update",
      });
    }

    params.push(questionId);
    run(`UPDATE questions SET ${updates.join(", ")} WHERE id = ?`, params);

    // Return updated question
    const updated = get("SELECT * FROM questions WHERE id = ?", [questionId]);

    console.log(`📝 Question ${questionId} updated`);

    return {
      success: true,
      question: {
        ...updated,
        options: JSON.parse(updated.options || "[]"),
      },
    };
  });

  // ============================================
  // DELETE /api/quiz/:quizId/questions/:questionId - Delete question
  // ============================================
  fastify.delete("/:quizId/questions/:questionId", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { quizId, questionId } = request.params;
    const teacherId = request.user.id;

    // Verify quiz exists and belongs to teacher
    const quiz = get(
      "SELECT id FROM quizzes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL",
      [quizId, teacherId]
    );

    if (!quiz) {
      return reply.code(404).send({
        success: false,
        error: "Quiz not found",
      });
    }

    // Verify question exists and get its order_index
    const existing = get(
      "SELECT id, order_index FROM questions WHERE id = ? AND quiz_id = ?",
      [questionId, quizId]
    );

    if (!existing) {
      return reply.code(404).send({
        success: false,
        error: "Question not found",
      });
    }

    // Delete the question
    run("DELETE FROM questions WHERE id = ?", [questionId]);

    // Reorder remaining questions
    run(
      "UPDATE questions SET order_index = order_index - 1 WHERE quiz_id = ? AND order_index > ?",
      [quizId, existing.order_index]
    );

    console.log(`🗑️ Question ${questionId} deleted`);

    return {
      success: true,
      message: "Question deleted successfully",
    };
  });

  // ============================================
  // PUT /api/quiz/:quizId/questions/reorder - Reorder questions
  // ============================================
  fastify.put("/:quizId/questions/reorder", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { quizId } = request.params;
    const { question_ids } = request.body || {};
    const teacherId = request.user.id;

    // Verify quiz exists and belongs to teacher
    const quiz = get(
      "SELECT id FROM quizzes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL",
      [quizId, teacherId]
    );

    if (!quiz) {
      return reply.code(404).send({
        success: false,
        error: "Quiz not found",
      });
    }

    // Validate input
    if (!Array.isArray(question_ids) || question_ids.length === 0) {
      return reply.code(400).send({
        success: false,
        error: "question_ids must be a non-empty array",
      });
    }

    // Get current question count
    const questionCount = get(
      "SELECT COUNT(*) as count FROM questions WHERE quiz_id = ?",
      [quizId]
    );

    if (question_ids.length !== questionCount.count) {
      return reply.code(400).send({
        success: false,
        error: `Expected ${questionCount.count} question IDs, got ${question_ids.length}`,
      });
    }

    // Verify all question IDs exist for this quiz
    const existingIds = all(
      "SELECT id FROM questions WHERE quiz_id = ?",
      [quizId]
    ).map(q => q.id);

    for (const id of question_ids) {
      if (!existingIds.includes(id)) {
        return reply.code(400).send({
          success: false,
          error: `Question ID ${id} not found in this quiz`,
        });
      }
    }

    // Update order
    for (let i = 0; i < question_ids.length; i++) {
      run("UPDATE questions SET order_index = ? WHERE id = ?", [i, question_ids[i]]);
    }

    console.log(`🔀 Questions reordered for quiz ${quizId}`);

    return {
      success: true,
      message: "Questions reordered successfully",
    };
  });

  // ============================================
  // POST /api/quiz/:quizId/questions/import - Import from file
  // ============================================
  fastify.post("/:quizId/questions/import", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { quizId } = request.params;
    const teacherId = request.user.id;

    // Verify quiz exists and belongs to teacher
    const quiz = get(
      "SELECT id, title FROM quizzes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL",
      [quizId, teacherId]
    );

    if (!quiz) {
      return reply.code(404).send({
        success: false,
        error: "Quiz not found",
      });
    }

    // Get uploaded file
    const data = await request.file();
    
    if (!data) {
      return reply.code(400).send({
        success: false,
        error: "No file uploaded. Please upload a .csv, .xlsx, or .xls file",
      });
    }

    const filename = data.filename;
    const fileBuffer = await data.toBuffer();

    try {
      // Parse questions from file
      const { questions: parsedQuestions, fileType } = parseQuestionsFromFile(fileBuffer, filename);

      if (parsedQuestions.length === 0) {
        return reply.code(400).send({
          success: false,
          error: "No questions found in the file",
        });
      }

      // Validate questions
      const { valid, invalid } = validateQuestions(parsedQuestions);

      if (valid.length === 0) {
        return reply.code(400).send({
          success: false,
          error: "No valid questions found",
          invalid,
        });
      }

      // Get current max order_index
      const lastQuestion = get(
        "SELECT MAX(order_index) as max_order FROM questions WHERE quiz_id = ?",
        [quizId]
      );
      let orderIndex = (lastQuestion?.max_order ?? -1) + 1;

      // Insert valid questions
      const importedIds = [];
      const now = Date.now();

      for (const q of valid) {
        const questionId = uuidv4();

        // Build options array for storage
        const optionsForDb = q.options.map(opt => ({
          label: opt.label,
          text: opt.text,
        }));

        run(
          `INSERT INTO questions (id, quiz_id, type, question_text, options, correct_answer, time_limit, points, order_index, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            questionId,
            quizId,
            q.type,
            q.question,
            JSON.stringify(optionsForDb),
            q.correct_answer,
            q.time_limit,
            q.points,
            orderIndex,
            now,
          ]
        );

        importedIds.push(questionId);
        orderIndex++;
      }

      console.log(`📥 Imported ${valid.length} questions to quiz "${quiz.title}" from ${fileType} file`);

      return {
        success: true,
        message: `Successfully imported ${valid.length} question(s)`,
        imported: valid.length,
        skipped: invalid.length,
        invalid: invalid.length > 0 ? invalid : undefined,
        question_ids: importedIds,
      };

    } catch (error) {
      console.error("Import error:", error);
      return reply.code(400).send({
        success: false,
        error: error.message || "Failed to parse file",
      });
    }
  });

  // ============================================
  // GET /api/quiz/import/template - Download CSV template
  // ============================================
  fastify.get("/import/template", async (request, reply) => {
    const template = generateCSVTemplate();
    
    reply
      .header("Content-Type", "text/csv")
      .header("Content-Disposition", 'attachment; filename="nextquiz_template.csv"')
      .send(template);
  });

  // ============================================
  // POST /api/quiz/:quizId/questions/import/preview - Preview import
  // ============================================
  fastify.post("/:quizId/questions/import/preview", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { quizId } = request.params;
    const teacherId = request.user.id;

    // Verify quiz exists and belongs to teacher
    const quiz = get(
      "SELECT id FROM quizzes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL",
      [quizId, teacherId]
    );

    if (!quiz) {
      return reply.code(404).send({
        success: false,
        error: "Quiz not found",
      });
    }

    // Get uploaded file
    const data = await request.file();
    
    if (!data) {
      return reply.code(400).send({
        success: false,
        error: "No file uploaded",
      });
    }

    const filename = data.filename;
    const fileBuffer = await data.toBuffer();

    try {
      // Parse questions from file
      const { questions: parsedQuestions, fileType } = parseQuestionsFromFile(fileBuffer, filename);

      // Validate questions
      const { valid, invalid } = validateQuestions(parsedQuestions);

      return {
        success: true,
        fileType,
        total: parsedQuestions.length,
        valid: valid.length,
        invalid: invalid.length,
        preview: {
          valid: valid.slice(0, 10).map(q => ({
            question: q.question.substring(0, 100),
            type: q.type,
            options_count: q.options.length,
            correct_answer: q.correct_answer,
            points: q.points,
          })),
          invalid: invalid.slice(0, 10),
        },
      };

    } catch (error) {
      return reply.code(400).send({
        success: false,
        error: error.message || "Failed to parse file",
      });
    }
  });
}

module.exports = questionRoutes;
