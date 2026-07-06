// packages/server/src/routes/questions.js
// Question Management Routes - Step 7
// Handles CRUD operations for questions and file imports
// Updated: Phase C - Image Questions Support

const { v4: uuidv4 } = require("uuid");
const fs = require("fs");
const path = require("path");
const { run, get, all, saveDatabase } = require("../db");
const { authenticateTeacher } = require("./auth");
const { getUploadsDir } = require("../db/paths");
const {
  parseQuestionsFromFile,
  validateQuestions,
  generateCSVTemplate,
  QUESTION_TYPES,
} = require("../services/import");

/**
 * Format question response with computed image_url
 * @param {Object} question - Raw question from database
 * @returns {Object} - Formatted question with image_url
 */
function formatQuestionResponse(question) {
  return {
    id: question.id,
    quiz_id: question.quiz_id,
    type: question.type,
    question_text: question.question_text,
    options: typeof question.options === 'string' ? JSON.parse(question.options || "[]") : (question.options || []),
    correct_answer: question.correct_answer,
    time_limit: question.time_limit,
    points: question.points,
    order_index: question.order_index,
    // Image fields
    image_path: question.image_path || null,
    image_alt: question.image_alt || null,
    image_mime: question.image_mime || null,
    image_size: question.image_size || null,
    image_width: question.image_width || null,
    image_height: question.image_height || null,
    image_hash: question.image_hash || null,
    canvas_enabled: question.canvas_enabled === true || Number(question.canvas_enabled || 0) === 1,
    // Computed URL for client
    image_url: question.image_path 
      ? `/media/questions/${question.image_path}` 
      : null,
  };
}

/**
 * Write image-related events to event_log.
 * @param {string} eventType
 * @param {number|null} actorUserId
 * @param {Object} details
 */
function logImageEvent(eventType, actorUserId, details) {
  try {
    run(
      "INSERT INTO event_log (event_type, student_id, payload, processed, created_at) VALUES (?, ?, ?, 1, ?)",
      [eventType, actorUserId ?? null, JSON.stringify(details || {}), Date.now()]
    );
  } catch (error) {
    console.warn(`Failed to write image event ${eventType}:`, error.message);
  }
}

/**
 * Delete an image file if it exists and is orphaned
 * @param {string} imagePath - Filename of the image
 * @param {string} excludeQuestionId - Question ID to exclude from ref count check
 * @param {number|null} actorTeacherId - Teacher ID responsible for change (if available)
 * @param {string} reason - Why file was deleted
 */
function deleteOrphanedImage(
  imagePath,
  excludeQuestionId = null,
  actorTeacherId = null,
  reason = "orphan_cleanup"
) {
  if (!imagePath) return;
  
  try {
    // Check if any other question uses this image
    const query = excludeQuestionId
      ? "SELECT COUNT(*) as count FROM questions WHERE image_path = ? AND id != ?"
      : "SELECT COUNT(*) as count FROM questions WHERE image_path = ?";
    const params = excludeQuestionId ? [imagePath, excludeQuestionId] : [imagePath];
    const refCount = get(query, params);
    
    if (refCount.count === 0) {
      const filePath = path.join(getUploadsDir(), imagePath);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        console.log(`🗑️ Deleted orphan image: ${imagePath}`);
        logImageEvent("IMAGE_DELETED", actorTeacherId, {
          path: imagePath,
          reason,
        });
      }
    }
  } catch (error) {
    console.error(`Failed to delete image ${imagePath}:`, error.message);
  }
}

/**
 * Register question routes
 */
async function questionRoutes(fastify, options) {
  
  // ============================================
  // POST /api/quiz/:quizId/questions - Add single question
  // ============================================
  fastify.post("/:quizId/questions", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { quizId } = request.params;
    const { 
      type, 
      question_text, 
      options, 
      correct_answer, 
      time_limit, 
      points,
      // Image fields (Phase C)
      image_path,
      image_alt,
      image_mime,
      image_size,
      image_width,
      image_height,
      image_hash,
      canvas_enabled,
    } = request.body || {};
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

    // ============================================
    // VALIDATION: Text OR Image required (Phase C)
    // ============================================
    const hasText = question_text && question_text.trim().length >= 1;
    const hasImage = image_path && image_path.trim().length > 0;

    if (!hasText && !hasImage) {
      return reply.code(400).send({
        success: false,
        error: "Question must have text, image, or both",
        code: "CONTENT_REQUIRED",
      });
    }

    // If image_path provided, verify file exists
    if (hasImage) {
      const imagePath = path.join(getUploadsDir(), image_path.trim());
      if (!fs.existsSync(imagePath)) {
        return reply.code(400).send({
          success: false,
          error: "Referenced image file not found. Please upload the image first.",
          code: "IMAGE_NOT_FOUND",
        });
      }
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
      `INSERT INTO questions (
        id, quiz_id, type, question_text, options, correct_answer, 
        time_limit, points, order_index, created_at,
        image_path, image_alt, image_mime, image_size, image_width, image_height, image_hash,
        canvas_enabled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        questionId,
        quizId,
        type,
        hasText ? question_text.trim() : '',
        JSON.stringify(options || []),
        correct_answer || '',
        time_limit !== undefined && time_limit !== null && time_limit > 0 ? Math.min(Math.max(time_limit, 5), 300) : null,
        points || 1,
        orderIndex,
        now,
        // Image fields
        hasImage ? image_path.trim() : null,
        hasImage && image_alt ? image_alt.trim() : null,
        hasImage ? image_mime : null,
        hasImage ? image_size : null,
        hasImage ? image_width : null,
        hasImage ? image_height : null,
        hasImage ? image_hash : null,
        canvas_enabled ? 1 : 0,
      ]
    );

    console.log(`❓ Question added to quiz ${quizId}${hasImage ? ' (with image)' : ''}`);

    return reply.code(201).send({
      success: true,
      question: formatQuestionResponse({
        id: questionId,
        quiz_id: quizId,
        type,
        question_text: hasText ? question_text.trim() : '',
        options: options || [],
        correct_answer,
        time_limit: time_limit !== undefined && time_limit !== null && time_limit > 0 ? Math.min(Math.max(time_limit, 5), 300) : null,
        points: points || 1,
        order_index: orderIndex,
        image_path: hasImage ? image_path.trim() : null,
        image_alt: hasImage && image_alt ? image_alt.trim() : null,
        image_mime: hasImage ? image_mime : null,
        image_size: hasImage ? image_size : null,
        image_width: hasImage ? image_width : null,
        image_height: hasImage ? image_height : null,
        image_hash: hasImage ? image_hash : null,
        canvas_enabled: canvas_enabled ? 1 : 0,
      }),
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
      `SELECT id, type, question_text, options, correct_answer, time_limit, points, order_index,
              image_path, image_alt, image_mime, image_size, image_width, image_height, image_hash,
              canvas_enabled
       FROM questions
       WHERE quiz_id = ?
       ORDER BY order_index ASC`,
      [quizId]
    );

    // Format questions with image_url
    const formattedQuestions = questions.map(formatQuestionResponse);

    return {
      success: true,
      quiz_id: quizId,
      quiz_title: quiz.title,
      questions: formattedQuestions,
      count: formattedQuestions.length,
    };
  });

  // ============================================
  // PUT /api/quiz/:quizId/questions/:questionId - Update question
  // ============================================
  fastify.put("/:quizId/questions/:questionId", { preHandler: authenticateTeacher }, async (request, reply) => {
    const { quizId, questionId } = request.params;
    const { 
      type, 
      question_text, 
      options, 
      correct_answer, 
      time_limit, 
      points,
      // Image fields (Phase C)
      image_path,
      image_alt,
      image_mime,
      image_size,
      image_width,
      image_height,
      image_hash,
      canvas_enabled,
    } = request.body || {};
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

    // Verify question exists and get current state
    const existing = get(
      "SELECT id, question_text, image_path FROM questions WHERE id = ? AND quiz_id = ?",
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
    let oldImagePath = existing.image_path;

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
      updates.push("question_text = ?");
      params.push(question_text ? question_text.trim() : '');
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

    // ============================================
    // IMAGE HANDLING (Phase C)
    // image_path === undefined: keep existing (no change)
    // image_path === null or "": remove image
    // image_path === "filename.jpg": set/replace image
    // ============================================
    if (image_path !== undefined) {
      if (image_path === null || image_path === '') {
        // Remove image
        updates.push("image_path = ?", "image_alt = ?", "image_mime = ?", "image_size = ?", "image_width = ?", "image_height = ?", "image_hash = ?");
        params.push(null, null, null, null, null, null, null);
      } else {
        // Add or replace image
        const imagePath = path.join(getUploadsDir(), image_path.trim());
        if (!fs.existsSync(imagePath)) {
          return reply.code(400).send({
            success: false,
            error: "Referenced image file not found. Please upload the image first.",
            code: "IMAGE_NOT_FOUND",
          });
        }
        updates.push("image_path = ?");
        params.push(image_path.trim());
        
        // Only update these if provided
        if (image_alt !== undefined) {
          updates.push("image_alt = ?");
          params.push(image_alt ? image_alt.trim() : null);
        }
        if (image_mime !== undefined) {
          updates.push("image_mime = ?");
          params.push(image_mime);
        }
        if (image_size !== undefined) {
          updates.push("image_size = ?");
          params.push(image_size);
        }
        if (image_width !== undefined) {
          updates.push("image_width = ?");
          params.push(image_width);
        }
        if (image_height !== undefined) {
          updates.push("image_height = ?");
          params.push(image_height);
        }
        if (image_hash !== undefined) {
          updates.push("image_hash = ?");
          params.push(image_hash);
        }
      }
    } else if (image_alt !== undefined) {
      // Can update alt text without changing image
      updates.push("image_alt = ?");
      params.push(image_alt ? image_alt.trim() : null);
    }

    if (canvas_enabled !== undefined) {
      updates.push("canvas_enabled = ?");
      params.push(canvas_enabled ? 1 : 0);
    }

    if (updates.length === 0) {
      return reply.code(400).send({
        success: false,
        error: "No fields to update",
      });
    }

    params.push(questionId);
    run(`UPDATE questions SET ${updates.join(", ")} WHERE id = ?`, params);

    // Get updated question to check final state
    const updated = get(
      `SELECT id, quiz_id, type, question_text, options, correct_answer, time_limit, points, order_index,
              image_path, image_alt, image_mime, image_size, image_width, image_height, image_hash,
              canvas_enabled
       FROM questions WHERE id = ?`,
      [questionId]
    );

    // ============================================
    // VALIDATION: After update, must still have text OR image
    // ============================================
    const hasText = updated.question_text && updated.question_text.trim().length >= 1;
    const hasImage = updated.image_path && updated.image_path.trim().length > 0;

    if (!hasText && !hasImage) {
      // Rollback: restore previous state
      // For simplicity, just reject the update (caller should ensure valid state)
      return reply.code(400).send({
        success: false,
        error: "Question must have text, image, or both. Cannot remove both.",
        code: "CONTENT_REQUIRED",
      });
    }

    // Cleanup old image if it was replaced or removed
    const newImagePath = updated.image_path;
    if (oldImagePath && oldImagePath !== newImagePath) {
      const reason = !newImagePath ? "question_image_removed" : "question_image_replaced";
      deleteOrphanedImage(oldImagePath, questionId, teacherId, reason);
    }

    console.log(`📝 Question ${questionId} updated${updated.image_path ? ' (with image)' : ''}`);

    return {
      success: true,
      question: formatQuestionResponse(updated),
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

    // Verify question exists and get its order_index + image_path
    const existing = get(
      "SELECT id, order_index, image_path FROM questions WHERE id = ? AND quiz_id = ?",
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

    // Cleanup orphan image (Phase C)
    if (existing.image_path) {
      deleteOrphanedImage(existing.image_path, null, teacherId, "question_deleted");
    }

    console.log(`🗑️ Question ${questionId} deleted${existing.image_path ? ' (image cleaned up)' : ''}`);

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

        // Defensive defaults for import payload.
        const normalizedPoints = Number.isInteger(q.points) && q.points >= 1
          ? Math.min(q.points, 100)
          : 1;
        const normalizedTimeLimit = Number.isInteger(q.time_limit) && q.time_limit > 0
          ? Math.min(Math.max(q.time_limit, 5), 300)
          : null;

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
            normalizedTimeLimit,
            normalizedPoints,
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
