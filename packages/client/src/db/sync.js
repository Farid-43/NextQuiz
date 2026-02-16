// packages/client/src/db/sync.js
// Offline sync service - handles syncing local data with server

import {
    clearSyncedActions,
    getPendingActions,
    getQuizState,
    incrementActionAttempts,
    markActionSynced,
    markAnswerSynced,
    removeFailedActions,
} from './index';

// Sync status
let isSyncing = false;
let syncListeners = [];

/**
 * Add listener for sync status changes
 */
export function onSyncStatusChange(callback) {
  syncListeners.push(callback);
  return () => {
    syncListeners = syncListeners.filter(cb => cb !== callback);
  };
}

/**
 * Notify listeners of sync status change
 */
function notifySyncStatus(status) {
  syncListeners.forEach(cb => cb(status));
}

/**
 * Check if currently syncing
 */
export function isSyncInProgress() {
  return isSyncing;
}

/**
 * Sync all pending actions with the server
 * @param {Object} socket - Socket.io client instance
 * @returns {Object} { success, synced, failed, errors }
 */
export async function syncWithServer(socket) {
  if (isSyncing) {
    console.log('⏳ Sync already in progress');
    return { success: false, synced: 0, failed: 0, errors: ['Sync in progress'] };
  }

  if (!socket?.connected) {
    console.log('❌ Cannot sync: Not connected to server');
    return { success: false, synced: 0, failed: 0, errors: ['Not connected'] };
  }

  isSyncing = true;
  notifySyncStatus('syncing');

  const pending = await getPendingActions();
  let synced = 0;
  let failed = 0;
  const errors = [];

  console.log(`📤 Starting sync: ${pending.length} pending actions`);

  for (const action of pending) {
    try {
      // Send action to server based on type
      const result = await sendActionToServer(socket, action);
      
      if (result.success) {
        await markActionSynced(action.id);
        
        // If it was an answer, mark it synced in quiz state too
        if (action.type === 'submit-answer' && action.payload?.questionId) {
          await markAnswerSynced(action.payload.questionId);
        }
        
        synced++;
      } else {
        await incrementActionAttempts(action.id);
        failed++;
        errors.push(`Action ${action.id}: ${result.error}`);
      }
    } catch (error) {
      console.error(`Failed to sync action ${action.id}:`, error);
      await incrementActionAttempts(action.id);
      failed++;
      errors.push(`Action ${action.id}: ${error.message}`);
    }
  }

  // Cleanup
  await clearSyncedActions();
  await removeFailedActions(5); // Remove actions that failed 5+ times

  isSyncing = false;
  notifySyncStatus('idle');

  console.log(`✅ Sync complete: ${synced} synced, ${failed} failed`);
  
  return {
    success: failed === 0,
    synced,
    failed,
    errors,
  };
}

/**
 * Send a single action to the server
 * @param {Object} socket - Socket.io client instance
 * @param {Object} action - The action to send
 * @returns {Object} { success, error }
 */
async function sendActionToServer(socket, action) {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      resolve({ success: false, error: 'Timeout' });
    }, 10000); // 10 second timeout

    const eventName = getSocketEventName(action.type);
    
    socket.emit(eventName, action.payload, (response) => {
      clearTimeout(timeout);
      
      if (response?.success) {
        resolve({ success: true });
      } else {
        resolve({ success: false, error: response?.error || 'Unknown error' });
      }
    });
  });
}

/**
 * Map action types to socket event names
 */
function getSocketEventName(actionType) {
  const eventMap = {
    'submit-answer': 'student:submit-answer',
    'navigate': 'student:navigate',
    'finish-quiz': 'student:finish-quiz',
    'sync-state': 'student:sync-state',
  };
  
  return eventMap[actionType] || `student:${actionType}`;
}

/**
 * Sync unsynced answers from quiz state
 * @param {Object} socket - Socket.io client instance
 */
export async function syncUnsyncedAnswers(socket) {
  if (!socket?.connected) {
    console.log('❌ Cannot sync answers: Not connected');
    return { synced: 0, failed: 0 };
  }

  const quizState = await getQuizState();
  if (!quizState?.answers) {
    return { synced: 0, failed: 0 };
  }

  let synced = 0;
  let failed = 0;

  // Find unsynced answers
  const unsyncedAnswers = Object.entries(quizState.answers)
    .filter(([_, data]) => !data.synced);

  for (const [questionId, answerData] of unsyncedAnswers) {
    try {
      const result = await new Promise((resolve) => {
        const timeout = setTimeout(() => {
          resolve({ success: false });
        }, 5000);

        socket.emit('student:submit-answer', {
          questionId,
          answer: answerData.answer,
          timestamp: answerData.timestamp,
        }, (response) => {
          clearTimeout(timeout);
          resolve(response);
        });
      });

      if (result?.success) {
        await markAnswerSynced(questionId);
        synced++;
      } else {
        failed++;
      }
    } catch (error) {
      console.error(`Failed to sync answer for ${questionId}:`, error);
      failed++;
    }
  }

  console.log(`📥 Answer sync: ${synced} synced, ${failed} failed`);
  return { synced, failed };
}

/**
 * Auto-sync when connection is restored
 * Call this in the socket 'connect' event handler
 */
export async function onConnectionRestored(socket) {
  console.log('🔄 Connection restored, starting sync...');
  
  // First sync any unsynced answers
  await syncUnsyncedAnswers(socket);
  
  // Then sync pending actions queue
  await syncWithServer(socket);
}

export default {
  syncWithServer,
  syncUnsyncedAnswers,
  onConnectionRestored,
  onSyncStatusChange,
  isSyncInProgress,
};
