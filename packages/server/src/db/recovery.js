// packages/server/src/db/recovery.js
// Crash recovery system using event replay

const { getDatabase, run, get, all, saveDatabase, getLastInsertRowId } = require("./index");

/**
 * Log an event BEFORE processing it
 * This is Write-Ahead Logging - if server crashes during processing,
 * we can replay this event on restart
 *
 * @param {string} eventType - Type of event (e.g., 'ANSWER_SUBMITTED', 'QUIZ_FINISHED')
 * @param {string|null} sessionId - Quiz session ID
 * @param {number|null} studentId - Student ID
 * @param {object} payload - Event data
 * @returns {number} Event ID
 */
function logEvent(eventType, sessionId, studentId, payload) {
  run(
    `INSERT INTO event_log (event_type, session_id, student_id, payload, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [eventType, sessionId, studentId, JSON.stringify({ ...payload, version: 2 }), Date.now()]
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

// Older disk builds lost the processed marker on export. Treat existing
// records as authoritative for those events, especially edited answers and
// manual grades. Never replay an old kick or navigation over a later one.
function replayEvent(event) {
  const payload = JSON.parse(event.payload);
  const { event_type: type, session_id: sessionId, student_id: studentId } = event;
  const ids = [sessionId, studentId];
  const legacy = payload.version !== 2;
  const time = Number(payload.timestamp || event.created_at);
  const db = getDatabase();
  const state = get("SELECT * FROM student_states WHERE session_id = ? AND student_id = ?", ids);

  if (type === "STUDENT_JOINED") {
    if (state) return;
    if (!payload.stateId || !Array.isArray(payload.questionOrder) ||
        !get("SELECT id FROM quiz_sessions WHERE id = ? AND status != 'ended'", [sessionId]) ||
        !get("SELECT id FROM users WHERE id = ?", [studentId])) {
      throw Error("Invalid or obsolete join");
    }
    db.run(`INSERT INTO student_states
      (id, session_id, student_id, question_order, started_at, last_activity)
      VALUES (?, ?, ?, ?, ?, ?)`,
      [payload.stateId, ...ids, JSON.stringify(payload.questionOrder), time, time]);
    return;
  }

  if (!state) throw Error("Missing student attempt");
  const order = JSON.parse(state.question_order);
  switch (type) {
    case "ANSWER_SUBMIT":
    case "ANSWER_SUBMITTED":
    case "ANSWER_RECOVERED": {
      const { questionId, drawing_data } = payload;
      const answer = payload.answer ?? payload.textAnswer ?? payload.selectedOptionId;
      if (!order.includes(questionId) || answer == null || !Number.isFinite(time)) {
        throw Error("Invalid answer event");
      }
      const existing = JSON.parse(state.answers)[questionId];
      if (legacy && (existing || state.status !== "active")) return;
      // Versioned events are ordered by row ID, never by client timestamps.
      // An offline edit may carry a clock ahead of the teacher's computer.
      if (state.status === "kicked" || (state.status === "finished" && type !== "ANSWER_RECOVERED")) {
        throw Error("Attempt no longer accepts this answer");
      }
      // Use the same merge, index repair and grading as a reconnect. Resolve
      // lazily because the state manager itself uses the event log.
      const { syncRecoveredAnswers } = require("../services/state-manager");
      syncRecoveredAnswers(sessionId, studentId, {
        [questionId]: { answer, timestamp: time, drawing_data },
      }, { replay: true });
      break;
    }
    case "QUESTION_NAVIGATED": {
      if (legacy && state.last_activity >= time) return;
      const { fromIndex, toIndex, elapsed } = payload;
      if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex >= order.length) {
        throw Error("Invalid navigation event");
      }
      const times = JSON.parse(state.question_times || "{}");
      const questionId = order[fromIndex];
      if (questionId && Number.isFinite(elapsed)) {
        times[questionId] = Math.max(times[questionId] || 0, elapsed);
      }
      db.run(`UPDATE student_states SET current_index = ?, question_times = ?, last_activity = ?
        WHERE session_id = ? AND student_id = ?`, [toIndex, JSON.stringify(times), time, ...ids]);
      break;
    }
    case "QUIZ_FINISHED":
      if (state.status === "finished" || (legacy && state.last_activity > time)) return;
      if (!Number.isFinite(payload.score)) throw Error("Missing final score");
      db.run(`UPDATE student_states SET status = 'finished', score = ?, finished_at = ?
        WHERE session_id = ? AND student_id = ?`, [payload.score, time, ...ids]);
      break;
    case "STATUS_CHANGED":
      if (legacy && state.last_activity >= time) return;
      db.run(`UPDATE student_states SET status = ?, kick_until = ?, last_activity = ?
        WHERE session_id = ? AND student_id = ?`, [payload.newStatus, payload.kickUntil ?? null, time, ...ids]);
      break;
    default:
      throw Error("Unsupported event type: " + type);
  }
}

function recoverFromCrash() {
  // The clock on a client may differ from the host. IDs preserve write order.
  const pending = all("SELECT * FROM event_log WHERE processed = 0 ORDER BY id");
  let recovered = 0;
  for (const event of pending) {
    try {
      replayEvent(event);
      getDatabase().run("UPDATE event_log SET processed = 1 WHERE id = ?", [event.id]);
      recovered++;
    } catch (error) {
      console.error("Failed to replay event " + event.id + ":", error.message);
    }
  }
  // Batch the markers so upgrading a database with many legacy events
  // does not export the entire image once per historical event.
  if (recovered) saveDatabase();
  return recovered;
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
