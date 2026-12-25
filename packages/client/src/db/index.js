// packages/client/src/db/index.js
// Dexie.js IndexedDB database setup for offline-first quiz support
// Step 13: Full IndexedDB implementation

import Dexie from 'dexie';

// Create database instance
const db = new Dexie('NextQuizStudent');

// Define schema version 1
// Note: Only indexed fields are listed in stores()
// Other fields are automatically stored
db.version(1).stores({
  // Store authentication - id is always 1 (single user)
  auth: 'id, email',
  
  // Current active session info
  currentSession: 'id, sessionId, sessionCode, status',
  
  // Full quiz state for crash recovery
  quizState: 'id, sessionId',
  
  // Pending actions queue for offline sync
  pendingActions: '++id, type, synced, timestamp',
});

db.version(2).stores({
  auth: 'id, email',
  currentSession: 'id, sessionId, sessionCode, status',
  quizState: 'id, sessionId',
  pendingActions: '++id, type, synced, timestamp',
  imageCache: 'url, cachedAt, sessionId',
});

// Export database instance
export default db;

// ============================================
// Database Initialization
// ============================================

/**
 * Initialize and open the database
 * Call this when the app starts
 */
export async function initDatabase() {
  try {
    await db.open();
    console.log('📦 IndexedDB initialized successfully');
    return true;
  } catch (error) {
    console.error('❌ Failed to initialize IndexedDB:', error);
    return false;
  }
}

/**
 * Check if database is ready
 */
export async function isDbReady() {
  try {
    if (!db.isOpen()) {
      await db.open();
    }
    return true;
  } catch (error) {
    console.error('Failed to open database:', error);
    return false;
  }
}

/**
 * Clear all data from the database
 * Useful for logout or reset
 */
export async function clearAllData() {
  await db.auth.clear();
  await db.currentSession.clear();
  await db.quizState.clear();
  await db.pendingActions.clear();
  await db.imageCache.clear();
  console.log('🗑️ All IndexedDB data cleared');
}

// ============================================
// Question Image Cache Helpers
// ============================================

/**
 * Save a question image blob for offline display.
 * @param {string} url - Absolute image URL used as the cache key
 * @param {Blob} blob - Image data
 * @param {Object} metadata - Optional session/question metadata
 */
export async function saveCachedImage(url, blob, metadata = {}) {
  if (!url || !blob) {
    return false;
  }

  await isDbReady();
  await db.imageCache.put({
    url,
    blob,
    contentType: blob.type || metadata.contentType || null,
    size: blob.size || metadata.size || null,
    sessionId: metadata.sessionId || null,
    questionId: metadata.questionId || null,
    cachedAt: Date.now(),
  });

  return true;
}

/**
 * Get a cached question image blob.
 * @param {string} url - Absolute image URL
 * @returns {Object|null} Cached image record
 */
export async function getCachedImage(url) {
  if (!url) {
    return null;
  }

  try {
    await isDbReady();
    return (await db.imageCache.get(url)) || null;
  } catch (error) {
    console.error('Failed to get cached image:', error);
    return null;
  }
}

/**
 * Remove old cached image blobs to keep student device storage bounded.
 * @param {number} maxAgeMs - Maximum cache age in milliseconds
 */
export async function clearOldCachedImages(maxAgeMs = 24 * 60 * 60 * 1000) {
  try {
    await isDbReady();
    const cutoff = Date.now() - maxAgeMs;
    await db.imageCache.where('cachedAt').below(cutoff).delete();
  } catch (error) {
    console.warn('Failed to clean old cached images:', error);
  }
}

// ============================================
// Authentication Helpers
// ============================================

/**
 * Save authentication data
 * @param {Object} user - User object { id, email, name, role, roll_number? }
 * @param {string} token - JWT token
 */
export async function saveAuth(user, token) {
  await db.auth.clear(); // Clear any existing auth
  await db.auth.put({
    id: 1, // Always use id=1 for single user
    userId: user.id, // Store user DB id separately so it doesn't overwrite IndexedDB key
    email: user.email,
    name: user.name,
    role: user.role,
    roll_number: user.roll_number ?? user.rollNumber ?? null,
    token,
    savedAt: Date.now(),
  });
  console.log('🔐 Auth saved to IndexedDB');
}

/**
 * Get saved authentication
 * @returns {Object|null} Auth data or null if not found
 */
export async function getAuth() {
  try {
    const auth = await db.auth.get(1);
    return auth || null;
  } catch (error) {
    console.error('Failed to get auth:', error);
    return null;
  }
}

/**
 * Clear authentication (logout)
 */
export async function clearAuth() {
  await db.auth.clear();
  console.log('🔓 Auth cleared from IndexedDB');
}

/**
 * Check if user is authenticated (has saved token)
 */
export async function hasStoredAuth() {
  const auth = await getAuth();
  return auth?.token ? true : false;
}

// ============================================
// Session Helpers
// ============================================

/**
 * Save current session info
 * @param {Object} session - Session data
 */
export async function saveCurrentSession(session) {
  await db.currentSession.clear();
  await db.currentSession.put({
    id: 1,
    ...session,
    joinedAt: Date.now(),
  });
  console.log('📋 Session saved to IndexedDB');
}

/**
 * Get current session
 */
export async function getCurrentSession() {
  try {
    return await db.currentSession.get(1);
  } catch (error) {
    console.error('Failed to get session:', error);
    return null;
  }
}

/**
 * Clear current session
 */
export async function clearCurrentSession() {
  await db.currentSession.clear();
}

// ============================================
// Quiz State Helpers (CRITICAL for crash recovery)
// ============================================

/**
 * Save full quiz state for crash recovery
 * Call this after EVERY action (answer, navigate)
 * @param {Object} state - Full quiz state
 */
export async function saveQuizState(state) {
  const quizState = {
    id: 1,
    sessionId: state.sessionId,
    attemptKey: state.attemptKey,
    sessionCode: state.sessionCode,
    quizTitle: state.quizTitle,
    questions: state.questions,
    questionOrder: state.questionOrder,
    currentIndex: state.currentIndex,
    answers: state.answers,
    questionTimeSpent: state.questionTimeSpent || {},
    status: state.status,
    startedAt: state.startedAt,
    timeLimit: state.timeLimit,
    savedAt: Date.now(),
  };
  
  await db.quizState.put(quizState);
  console.log('💾 Quiz state saved to IndexedDB');
}

/**
 * Get saved quiz state for recovery
 */
export async function getQuizState() {
  try {
    const state = await db.quizState.get(1);
    if (state) {
      console.log('🔄 Quiz state recovered from IndexedDB');
    }
    return state || null;
  } catch (error) {
    console.error('Failed to get quiz state:', error);
    return null;
  }
}

/**
 * Update specific field in quiz state
 * @param {Object} updates - Fields to update
 */
export async function updateQuizState(updates) {
  const current = await getQuizState();
  if (current) {
    await db.quizState.update(1, {
      ...updates,
      savedAt: Date.now(),
    });
  }
}

/**
 * Save answer to quiz state
 * @param {string} questionId - Question ID
 * @param {any} answer - The answer value
 */
export async function saveAnswer(questionId, answer, metadata = {}) {
  const state = await getQuizState();
  if (state) {
    const answers = state.answers || {};
    answers[questionId] = {
      answer,
      timestamp: Date.now(),
      synced: false,
    };
    if (metadata.drawing_data || metadata.drawingData) {
      answers[questionId].drawing_data = metadata.drawing_data || metadata.drawingData;
    }
    await db.quizState.update(1, {
      answers,
      savedAt: Date.now(),
    });
    console.log(`✅ Answer saved for question ${questionId}`);
  }
}

/**
 * Mark answer as synced with server
 * @param {string} questionId - Question ID
 */
export async function markAnswerSynced(questionId) {
  const state = await getQuizState();
  if (state && state.answers?.[questionId]) {
    state.answers[questionId].synced = true;
    await db.quizState.update(1, {
      answers: state.answers,
    });
  }
}

/**
 * Mark answer as pending/unsynced locally
 * @param {string} questionId - Question ID
 */
export async function markAnswerUnsynced(questionId) {
  const state = await getQuizState();
  if (state && state.answers?.[questionId]) {
    state.answers[questionId].synced = false;
    await db.quizState.update(1, {
      answers: state.answers,
      savedAt: Date.now(),
    });
  }
}

/**
 * Update current question index
 * @param {number} index - New question index
 */
export async function saveCurrentIndex(index) {
  await db.quizState.update(1, {
    currentIndex: index,
    savedAt: Date.now(),
  });
}

/**
 * Clear quiz state (when quiz is complete)
 */
export async function clearQuizState() {
  await db.quizState.clear();
  console.log('🗑️ Quiz state cleared from IndexedDB');
}

/**
 * Check if there's a recoverable quiz state
 */
export async function hasRecoverableState() {
  const state = await getQuizState();
  return state !== null && state.status !== 'finished';
}

// ============================================
// Pending Actions Queue (Offline Sync)
// ============================================

/**
 * Queue an action for later sync when offline
 * @param {string} type - Action type (e.g., 'submit-answer', 'navigate')
 * @param {Object} payload - Action payload
 */
export async function queueAction(type, payload, attemptKey) {
  return db.pendingActions.add({
    attemptKey,
    type,
    payload,
    timestamp: Number(payload?.timestamp || Date.now()),
    synced: 0,
    attempts: 0,
  });
}

/**
 * Get all pending (unsynced) actions
 */
// A lab PC can be reused across accounts and quizzes. Never guess the owner
// of legacy actions without a key. Only the unscoped DB tools can read those.
export async function getPendingActions(attemptKey) {
  const pending = (await db.pendingActions.toArray())
    .filter((action) => action.attemptKey === attemptKey && action.synced !== true && action.synced !== 1);

  // Preserve insertion order when multiple actions share the same millisecond timestamp.
  return pending.sort((a, b) => {
    const timeDiff = Number(a.timestamp || 0) - Number(b.timestamp || 0);
    if (timeDiff !== 0) {
      return timeDiff;
    }

    return Number(a.id || 0) - Number(b.id || 0);
  });
}

/**
 * Get count of pending actions
 */
export async function getPendingActionsCount(attemptKey) {
  const pending = await getPendingActions(attemptKey);
  return pending.length;
}

// A newer acknowledged edit supersedes any timed-out sends for this item.
// Only retire actions up to its ID, since a later edit may still be in flight.
export async function confirmAnswerAction(attemptKey, questionId, id) {
  await db.pendingActions.where('id').belowOrEqual(id)
    .filter(a => a.attemptKey === attemptKey && a.type === 'student:submit-answer'
      && a.payload.questionId === questionId).delete();
}

/**
 * Mark an action as synced
 * @param {number} id - Action ID
 */
export async function markActionSynced(id) {
  await db.pendingActions.update(id, { synced: 1 });
  console.log(`✅ Action ${id} marked as synced`);
}

/**
 * Increment retry attempts for an action
 * @param {number} id - Action ID
 */
export async function incrementActionAttempts(id) {
  const action = await db.pendingActions.get(id);
  if (action) {
    await db.pendingActions.update(id, {
      attempts: (action.attempts || 0) + 1,
    });
  }
}

/**
 * Remove actions that exceeded max retry attempts
 * @param {number} maxAttempts - Maximum retry attempts
 */
export async function removeFailedActions(maxAttempts = 5) {
  const failed = await db.pendingActions
    .where('attempts')
    .above(maxAttempts)
    .toArray();
  
  for (const action of failed) {
    await db.pendingActions.delete(action.id);
    console.warn(`⚠️ Removed failed action: ${action.type}`);
  }
  
  return failed.length;
}

/**
 * Clear all synced actions (cleanup)
 */
export async function clearSyncedActions() {
  const syncedActionIds = (await db.pendingActions.toArray())
    .filter((action) => action.synced === true || action.synced === 1)
    .map((action) => action.id);
  const count = syncedActionIds.length;
  if (count > 0) {
    await db.pendingActions.bulkDelete(syncedActionIds);
  }
  console.log(`🗑️ Cleared ${count} synced actions`);
  return count;
}

/**
 * Clear all pending actions
 */
export async function clearAllPendingActions() {
  await db.pendingActions.clear();
}

// ============================================
// Sync Queue Processor
// ============================================

/**
 * Process pending actions queue
 * Call this when connection is restored
 * @param {Function} sendAction - Function to send action to server
 * @returns {Object} Result { synced, failed }
 */
export async function processPendingActions(sendAction, attemptKey) {
  const pending = await getPendingActions(attemptKey);
  let synced = 0;
  let failed = 0;
  
  for (const action of pending) {
    try {
      await sendAction(action.type, action.payload);
      await markActionSynced(action.id);
      synced++;
    } catch (error) {
      console.error(`Failed to sync action ${action.id}:`, error);
      await incrementActionAttempts(action.id);
      failed++;
      break;
    }
  }
  
  // Cleanup synced actions
  await clearSyncedActions();
  
  // Never auto-delete failed actions here.
  // Losing offline quiz answers is worse than retrying later.
  
  console.log(`📥 Sync complete: ${synced} synced, ${failed} failed`);
  return { synced, failed };
}

// ============================================
// Debug Helpers
// ============================================

/**
 * Get full database state for debugging
 */
export async function getDebugState() {
  return {
    auth: await db.auth.toArray(),
    currentSession: await db.currentSession.toArray(),
    quizState: await db.quizState.toArray(),
    pendingActions: await db.pendingActions.toArray(),
  };
}

/**
 * Log database state to console
 */
export async function logDebugState() {
  const state = await getDebugState();
  console.log('📊 IndexedDB State:', state);
  return state;
}
