// packages/client/src/services/socket.js
// Socket.io Client Service - Step 15
// Handle real-time communication with auto-reconnect and offline support

import { io } from 'socket.io-client';
import {
    processPendingActions,
    queueAction
} from '../db/index.js';
import useAuthStore from '../stores/authStore.js';
import useConnectionStore from '../stores/connectionStore.js';
import useQuizStore from '../stores/quizStore.js';

// ============================================
// Socket Instance
// ============================================

let socket = null;
let pingInterval = null;

// ============================================
// Socket Initialization
// ============================================

/**
 * Initialize socket connection with authentication
 * @param {string} serverUrl - Optional server URL (defaults to current origin)
 * @returns {Socket} Socket.io client instance
 */
export function initSocket(serverUrl = '') {
  const token = useAuthStore.getState().token;
  
  if (!token) {
    console.warn('⚠️ Cannot initialize socket: No auth token');
    return null;
  }

  // If socket already exists and is connected with the same token, reuse it
  if (socket?.connected && socket.auth?.token === token) {
    console.log('🔌 Socket already connected, reusing');
    return socket;
  }

  // Disconnect existing socket if any
  if (socket) {
    socket.disconnect();
  }

  // Create socket connection
  socket = io(serverUrl || window.location.origin, {
    auth: { token },
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 20000,
    transports: ['websocket', 'polling'],
  });

  // Set up all event listeners
  setupConnectionEvents();
  setupQuizEvents();
  setupErrorEvents();
  startPingPong();

  // Store server URL
  useConnectionStore.getState().setServerUrl(serverUrl || window.location.origin);

  console.log('🔌 Socket initialized');
  return socket;
}

// ============================================
// Connection Event Handlers
// ============================================

function setupConnectionEvents() {
  // Connected to server
  socket.on('connect', async () => {
    console.log('🟢 Connected to server:', socket.id);
    
    const connectionStore = useConnectionStore.getState();
    connectionStore.setConnected(true);
    connectionStore.updateSyncTime();

    // Sync pending actions that were queued while offline
    await syncPendingActions();

    // If we were in an active quiz, re-join the room and sync state
    const quizStore = useQuizStore.getState();
    if (quizStore.sessionId && quizStore.status !== 'idle' && quizStore.status !== 'finished') {
      console.log('🔄 Re-joining session room after reconnect...');
      // First re-join the socket room so we receive broadcasts
      socket.emit('room:join', { sessionId: quizStore.sessionId });
      // Then request state sync
      console.log('🔄 Requesting state sync for active session...');
      socket.emit('student:sync-state', {}, (response) => {
        if (response?.success) {
          console.log('✅ State synced with server');
          // Only restore from IndexedDB if current in-memory state is missing questions
          // (i.e., actual recovery scenario). Don't overwrite valid in-memory state.
          const currentState = useQuizStore.getState();
          if (!currentState.questions || currentState.questions.length === 0) {
            quizStore.restoreFromLocal();
          }
        }
      });
    }
  });

  // Disconnected from server
  socket.on('disconnect', (reason) => {
    console.log('🔴 Disconnected from server:', reason);
    useConnectionStore.getState().setConnected(false);

    // If server initiated disconnect, may need to reauthenticate
    if (reason === 'io server disconnect') {
      console.warn('⚠️ Server disconnected us - may need to reauthenticate');
    }
  });

  // Connection error
  socket.on('connect_error', (error) => {
    console.error('❌ Connection error:', error.message);

    // If the server rejected us due to auth, stop retrying and logout
    const authErrors = ['Authentication required', 'Invalid or expired token', 'User not found', 'Authentication failed'];
    if (authErrors.some(msg => error.message?.includes(msg))) {
      console.warn('🔒 Auth rejected by server — logging out');
      socket.disconnect();
      useAuthStore.getState().logout();
      return;
    }

    const connectionStore = useConnectionStore.getState();
    connectionStore.setReconnecting(true);
    connectionStore.setConnected(false);
  });

  // Reconnecting
  socket.on('reconnecting', (attemptNumber) => {
    console.log(`🔄 Reconnecting... attempt ${attemptNumber}`);
    useConnectionStore.getState().setReconnecting(true);
  });

  // Reconnected
  socket.on('reconnect', (attemptNumber) => {
    console.log(`✅ Reconnected after ${attemptNumber} attempts`);
    useConnectionStore.getState().setReconnecting(false);
  });

  // Connection confirmed by server
  socket.on('connected', ({ message, socketId, user }) => {
    console.log(`✅ ${message} (${socketId})`);
  });
}

// ============================================
// Quiz Event Handlers
// ============================================

function setupQuizEvents() {
  const quizStore = useQuizStore.getState;

  // Session joined successfully
  socket.on('session:joined', async (data) => {
    console.log('📚 Joined session:', data.session?.quiz_title);
    
    const store = quizStore();
    await store.setSession(data.session);
    await store.setQuestions(data.questions, data.questionOrder);
    
    // Restore any existing state
    if (data.state) {
      if (data.state.answers && Object.keys(data.state.answers).length > 0) {
        // Merge answers - prefer server state
        for (const [qId, ans] of Object.entries(data.state.answers)) {
          store.answers[qId] = {
            answer: ans.answer || ans,
            timestamp: ans.timestamp || Date.now(),
            synced: true,
          };
        }
      }
      if (data.state.current_index !== undefined) {
        await store.goToQuestion(data.state.current_index);
      }
    }
  });

  // Answer confirmed by server
  socket.on('answer:confirmed', ({ questionId, timestamp }) => {
    console.log(`✅ Answer confirmed: ${questionId}`);
    quizStore().markAnswerSynced(questionId);
  });

  // Quiz started by teacher
  socket.on('quiz:started', async ({ startTime, timeLimit }) => {
    console.log('🚀 Quiz started!');
    await quizStore().startQuiz(startTime, timeLimit);
  });

  // Quiz paused by teacher
  socket.on('quiz:paused', async ({ timestamp }) => {
    console.log('⏸️ Quiz paused');
    await quizStore().pauseQuiz();
  });

  // Quiz resumed by teacher
  socket.on('quiz:resumed', async ({ timestamp, remainingTime }) => {
    console.log('▶️ Quiz resumed');
    await quizStore().resumeQuiz(remainingTime ? remainingTime / 1000 : null);
  });

  // Quiz ended by teacher
  socket.on('quiz:ended', async ({ timestamp, message, results }) => {
    console.log('🏁 Quiz ended:', message);
    await quizStore().endQuiz(results || null);
  });

  // Kicked from session
  socket.on('session:kicked', async ({ reason, timestamp }) => {
    console.log('🚫 Kicked from session:', reason);
    await quizStore().kicked(reason);
    
    // Show alert and redirect
    alert(`You have been removed from the quiz: ${reason}`);
    window.location.href = '/lobby';
  });

  // State synced from server
  socket.on('state:synced', async (state) => {
    console.log('🔄 State synced from server');
    const store = quizStore();
    
    if (state.current_index !== undefined) {
      await store.goToQuestion(state.current_index);
    }
    if (state.answers) {
      for (const [qId, ans] of Object.entries(state.answers)) {
        store.answers[qId] = {
          answer: ans.answer || ans,
          timestamp: ans.timestamp || Date.now(),
          synced: true,
        };
      }
    }
    
    useConnectionStore.getState().updateSyncTime();
  });

  // Time extended by teacher
  socket.on('quiz:time-extended', ({ additionalMinutes, newTimeLimit }) => {
    console.log(`⏰ Time extended by ${additionalMinutes} minutes`);
    alert(`Teacher added ${additionalMinutes} more minutes!`);
    
    // Update time limit in store
    const store = quizStore();
    const currentRemaining = store.timeRemaining || 0;
    store.updateTimeRemaining(currentRemaining + (additionalMinutes * 60));
  });

  // Room joined confirmation
  socket.on('room:joined', ({ sessionId, room }) => {
    console.log(`🚪 Joined room: ${room}`);
  });
}

// ============================================
// Error Event Handlers
// ============================================

function setupErrorEvents() {
  socket.on('error', ({ message, code }) => {
    console.error('🔴 Socket error:', message, code);
  });

  socket.on('exception', (error) => {
    console.error('🔴 Socket exception:', error);
  });
}

// ============================================
// Ping/Pong for Latency Measurement
// ============================================

function startPingPong() {
  // Clear existing interval
  if (pingInterval) {
    clearInterval(pingInterval);
  }

  // Measure latency every 30 seconds
  pingInterval = setInterval(() => {
    if (socket?.connected) {
      const start = Date.now();
      socket.emit('ping', {}, () => {
        const latency = Date.now() - start;
        useConnectionStore.getState().setLatency(latency);
      });
    }
  }, 30000);
}

// ============================================
// Emit Functions with Offline Support
// ============================================

/**
 * Emit event with callback acknowledgement
 * Falls back to queuing if offline
 * @param {string} event - Event name
 * @param {Object} data - Event data
 * @returns {Promise} Response from server
 */
export function emit(event, data = {}) {
  return new Promise((resolve, reject) => {
    const isConnected = useConnectionStore.getState().isConnected;

    if (!isConnected || !socket?.connected) {
      reject(new Error('Socket not connected'));
      return;
    }

    socket.emit(event, data, (response) => {
      if (response?.success) {
        resolve(response);
      } else {
        reject(new Error(response?.error || 'Event failed'));
      }
    });
  });
}

/**
 * Emit with offline fallback - queues action if not connected
 * @param {string} event - Event name
 * @param {Object} data - Event data
 * @param {boolean} queueIfOffline - Whether to queue if offline (default: true)
 */
export async function emitWithFallback(event, data = {}, queueIfOffline = true) {
  const isConnected = useConnectionStore.getState().isConnected;

  if (isConnected && socket?.connected) {
    return emit(event, data);
  } else if (queueIfOffline) {
    // Queue for later sync
    await queueAction(event, data);
    console.log(`📤 Action queued for later: ${event}`);
    return { queued: true };
  } else {
    throw new Error('Not connected and queuing disabled');
  }
}

// ============================================
// Session Actions
// ============================================

/**
 * Join a quiz session by code
 * @param {string} sessionCode - 6-character session code
 * @returns {Promise} Join result
 */
export async function joinSession(sessionCode) {
  if (!socket?.connected) {
    throw new Error('Not connected to server');
  }

  return new Promise((resolve, reject) => {
    socket.emit('student:join-session', { sessionCode }, async (response) => {
      if (response?.success) {
        const quizStore = useQuizStore.getState();
        
        // Update store with session data
        await quizStore.setSession(response.session);
        await quizStore.setQuestions(response.questions);
        
        // Restore state if recovering
        if (response.state) {
          if (response.state.current_index !== undefined) {
            await quizStore.goToQuestion(response.state.current_index);
          }
          // Restore answers
          if (response.state.answers) {
            for (const [qId, ans] of Object.entries(response.state.answers)) {
              quizStore.answers[qId] = {
                answer: ans.answer || ans,
                timestamp: ans.timestamp || Date.now(),
                synced: true,
              };
            }
          }
        }

        // Check if quiz already started
        if (response.session.status === 'active') {
          await quizStore.startQuiz(response.session.started_at, response.session.settings?.timeLimit);
        }
        
        resolve(response);
      } else {
        reject(new Error(response?.error || 'Failed to join session'));
      }
    });
  });
}

/**
 * Submit an answer to a question
 * @param {string} questionId - Question ID
 * @param {any} answer - Answer value
 * @returns {Promise} Submit result
 */
export async function submitAnswer(questionId, answer) {
  const quizStore = useQuizStore.getState();
  const isConnected = useConnectionStore.getState().isConnected;

  // Always save locally first (crash protection)
  await quizStore.submitAnswer(questionId, answer, isConnected);

  // Try to send to server
  if (isConnected && socket?.connected) {
    return new Promise((resolve, reject) => {
      socket.emit('student:submit-answer', { questionId, answer }, (response) => {
        if (response?.success) {
          quizStore.markAnswerSynced(questionId);
          resolve(response);
        } else {
          // Still saved locally, just not synced
          console.warn('Answer saved locally but not synced:', response?.error);
          resolve({ success: true, queued: true });
        }
      });
    });
  } else {
    // Queued for later sync
    return { success: true, queued: true };
  }
}

/**
 * Navigate to a specific question
 * @param {number} questionIndex - Zero-based question index
 */
export async function navigateToQuestion(questionIndex) {
  const quizStore = useQuizStore.getState();
  await quizStore.goToQuestion(questionIndex);

  // Notify server (non-critical, don't queue)
  if (socket?.connected) {
    socket.emit('student:navigate', { questionIndex }, (response) => {
      if (!response?.success) {
        console.warn('Navigation not synced:', response?.error);
      }
    });
  }
}

/**
 * Finish and submit the quiz
 * @returns {Promise} Results from server
 */
export async function finishQuiz() {
  if (!socket?.connected) {
    throw new Error('Must be connected to finish quiz');
  }

  return new Promise((resolve, reject) => {
    socket.emit('student:finish-quiz', {}, async (response) => {
      if (response?.success) {
        const quizStore = useQuizStore.getState();
        await quizStore.endQuiz({
          score: response.score,
          correct: response.correct,
          total: response.total,
          earned_points: response.earned_points,
          total_points: response.total_points,
          details: response.details,
          finished_at: response.finished_at,
          message: response.message,
        });
        resolve(response);
      } else {
        reject(new Error(response?.error || 'Failed to finish quiz'));
      }
    });
  });
}

/**
 * Request state sync from server
 * @returns {Promise} Current state
 */
export async function syncState() {
  if (!socket?.connected) {
    throw new Error('Not connected');
  }

  return emit('student:sync-state', {});
}

// ============================================
// Offline Sync
// ============================================

/**
 * Sync all pending actions queued while offline
 */
export async function syncPendingActions() {
  if (!socket?.connected) {
    console.log('⏳ Cannot sync - not connected');
    return { synced: 0, failed: 0 };
  }

  try {
    const result = await processPendingActions(async (type, payload) => {
      return new Promise((resolve, reject) => {
        socket.emit(type, payload, (response) => {
          if (response?.success) {
            resolve(response);
          } else {
            reject(new Error(response?.error || 'Sync failed'));
          }
        });
      });
    });

    console.log(`📤 Synced ${result.synced} actions, ${result.failed} failed`);
    useConnectionStore.getState().updateSyncTime();
    return result;
  } catch (error) {
    console.error('❌ Error syncing pending actions:', error);
    return { synced: 0, failed: 0, error };
  }
}

// ============================================
// Socket Getters
// ============================================

/**
 * Get current socket instance
 * @returns {Socket|null}
 */
export function getSocket() {
  return socket;
}

/**
 * Check if socket is connected
 * @returns {boolean}
 */
export function isSocketConnected() {
  return socket?.connected || false;
}

// ============================================
// Socket Cleanup
// ============================================

/**
 * Disconnect socket and cleanup
 */
export function disconnectSocket() {
  if (pingInterval) {
    clearInterval(pingInterval);
    pingInterval = null;
  }

  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }

  useConnectionStore.getState().setConnected(false);
  console.log('🔌 Socket disconnected');
}

/**
 * Reconnect socket (useful after re-authentication)
 */
export function reconnectSocket() {
  const serverUrl = useConnectionStore.getState().serverUrl;
  return initSocket(serverUrl || '');
}

// ============================================
// Default Export
// ============================================

export default {
  initSocket,
  getSocket,
  isSocketConnected,
  disconnectSocket,
  reconnectSocket,
  emit,
  emitWithFallback,
  joinSession,
  submitAnswer,
  navigateToQuestion,
  finishQuiz,
  syncState,
  syncPendingActions,
};
