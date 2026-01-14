// packages/server/src/db/recovery.js
// Crash recovery system using event replay

const { getDatabase, run, get, all, saveDatabase, getLastInsertRowId } = require("./index");

/**
 * Log an event BEFORE processing it
 * This is Write-Ahead Logging - if server crashes during processing,
 * we can replay this event on restart
 *
 * @param {string} eventType - Type of event (e.g., 'ANSWER_SUBMIT', 'QUIZ_START')
 * @param {number|null} sessionId - Quiz session ID
 * @param {number|null} studentId - Student ID
 * @param {object} payload - Event data
 * @returns {number} Event ID
 */
function logEvent(eventType, sessionId, studentId, payload) {
  run(
    `INSERT INTO event_log (event_type, session_id, student_id, payload)
     VALUES (?, ?, ?, ?)`,
    [eventType, sessionId, studentId, JSON.stringify(payload)]
  );
  return getLastInsertRowId();
}

/**
 * Mark event as processed AFTER successful handling
 * This way, if server crashes during processing,
 * the event will be replayed on restart
 *
 * @param {number} eventId - ID of event to mark as processed
 */
function markEventProcessed(eventId) {
  run("UPDATE event_log SET processed = 1 WHERE id = ?", [eventId]);
}

/**
 * Replay a single event
 * Called for each unprocessed event during recovery
 *
 * @param {object} event - Event record from database
 */
function replayEvent(event) {
  const payload = JSON.parse(event.payload);

  console.log(`   Replaying event ${event.id}: ${event.event_type}`);

  switch (event.event_type) {
    case "ANSWER_SUBMIT": {
      // Replay answer submission
      const { questionId, selectedOptionId, textAnswer, isCorrect, pointsEarned } = payload;

      // Check if answer already exists (idempotent)
      const existing = get(
        `SELECT id FROM answers 
         WHERE session_id = ? AND student_id = ? AND question_id = ?`,
        [event.session_id, event.student_id, questionId]
      );

      if (!existing) {
        run(
          `INSERT INTO answers 
           (session_id, student_id, question_id, selected_option_id, text_answer, is_correct, points_earned)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            event.session_id,
            event.student_id,
            questionId,
            selectedOptionId,
            textAnswer,
            isCorrect ? 1 : 0,
            pointsEarned
          ]
        );
      }
      break;
    }

    case "QUESTION_ADVANCE": {
      // Replay moving to next question
      const { newQuestionIndex } = payload;

      run(
        `UPDATE student_quiz_state 
         SET current_question_index = ?, last_updated = CURRENT_TIMESTAMP
         WHERE session_id = ? AND student_id = ?`,
        [newQuestionIndex, event.session_id, event.student_id]
      );
      break;
    }

    case "QUIZ_FINISH": {
      // Replay quiz completion
      run(
        `UPDATE session_participants 
         SET status = 'finished', finished_at = CURRENT_TIMESTAMP
         WHERE session_id = ? AND student_id = ?`,
        [event.session_id, event.student_id]
      );
      break;
    }

    case "SESSION_START": {
      // Replay session start
      run(
        `UPDATE quiz_sessions 
         SET status = 'active', started_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [event.session_id]
      );
      break;
    }

    case "SESSION_END": {
      // Replay session end
      run(
        `UPDATE quiz_sessions 
         SET status = 'completed', ended_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [event.session_id]
      );
      break;
    }

    case "STUDENT_KICKED": {
      // Replay kicking student
      run(
        `UPDATE session_participants 
         SET status = 'kicked'
         WHERE session_id = ? AND student_id = ?`,
        [event.session_id, event.student_id]
      );
      break;
    }

    default:
      console.log(`   ⚠️ Unknown event type: ${event.event_type}`);
  }
  
  // Save after each replay
  saveDatabase();
}

/**
 * Run crash recovery on server startup
 * Replays all unprocessed events to rebuild state
 *
 * @returns {number} Number of events recovered
 */
function recoverFromCrash() {
  // Find all unprocessed events
  const unprocessed = all(
    `SELECT * FROM event_log 
     WHERE processed = 0 
     ORDER BY created_at ASC`
  );

  if (unprocessed.length > 0) {
    console.log(`🔄 Recovering ${unprocessed.length} unprocessed events...`);

    for (const event of unprocessed) {
      try {
        replayEvent(event);
        markEventProcessed(event.id);
      } catch (error) {
        console.error(`❌ Failed to replay event ${event.id}:`, error.message);
        // Continue with other events even if one fails
      }
    }

    console.log("✅ Crash recovery complete");
  }

  return unprocessed.length;
}

/**
 * Get recovery statistics
 * Useful for admin dashboard
 */
function getRecoveryStats() {
  const totalResult = get("SELECT COUNT(*) as count FROM event_log");
  const processedResult = get("SELECT COUNT(*) as count FROM event_log WHERE processed = 1");
  const unprocessedResult = get("SELECT COUNT(*) as count FROM event_log WHERE processed = 0");

  return {
    totalEvents: totalResult?.count || 0,
    processedEvents: processedResult?.count || 0,
    unprocessedEvents: unprocessedResult?.count || 0,
  };
}

/**
 * Clean up old processed events (optional maintenance)
 * Keep last 7 days of events for debugging
 *
 * @param {number} daysToKeep - Number of days of events to keep
 * @returns {number} Number of events deleted
 */
function cleanupOldEvents(daysToKeep = 7) {
  run(
    `DELETE FROM event_log 
     WHERE processed = 1 
     AND created_at < datetime('now', '-' || ? || ' days')`,
    [daysToKeep]
  );
  // Note: sql.js doesn't return changes count directly, so we return 0
  return 0;
}

module.exports = {
  logEvent,
  markEventProcessed,
  replayEvent,
  recoverFromCrash,
  getRecoveryStats,
  cleanupOldEvents,
};
