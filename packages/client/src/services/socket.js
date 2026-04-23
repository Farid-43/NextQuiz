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
const pendingAnswerSubmissions = new Set();

function trackPendingAnswerSubmission(taskPromise) {
  pendingAnswerSubmissions.add(taskPromise);
  return taskPromise.finally(() => {
    pendingAnswerSubmissions.delete(taskPromise);
  });
}

export async function flushPendingAnswerSubmissions(timeoutMs = 4000) {
  const start = Date.now();

  while (pendingAnswerSubmissions.size > 0) {
    const elapsed = Date.now() - start;
    const remaining = timeoutMs - elapsed;

    if (remaining <= 0) {
      break;
    }

    const snapshot = Array.from(pendingAnswerSubmissions);
    await Promise.race([
      Promise.allSettled(snapshot),
      new Promise((resolve) => setTimeout(resolve, remaining)),
    ]);
  }

  return {
    flushed: pendingAnswerSubmissions.size === 0,
    pendingCount: pendingAnswerSubmissions.size,
  };
}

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
      socket.emit('student:sync-state', {}, async (response) => {
        if (response?.success) {
          console.log('✅ State synced with server');

          // If teacher already ended the session while we were disconnected,
          // immediately transition to final results.
          if (response.session?.status === 'ended' && response.final_results) {
            await quizStore.endQuiz({
              ...response.final_results,
              message: response.final_results.message || 'Quiz ended by teacher. Here are your final results.',
            });
            return;
          }

          if (response.session?.status === 'ended') {
            await quizStore.markSubmitted(
              'Quiz ended by teacher. Final results are loading.',
              null,
              'ended'
            );
            return;
          }

          if (response.state?.status === 'kicked') {
            await quizStore.kicked('Removed by teacher');
            return;
          }

          if (quizStore.status === 'kicked' && response.state?.status && response.state.status !== 'kicked') {
            await quizStore.unkick({
              sessionStatus: response.session?.status || 'active',
            });
          }

          if (response.state?.current_index !== undefined) {
            await quizStore.goToQuestion(response.state.current_index);
          }

          if (response.state?.answers) {
            for (const [qId, ans] of Object.entries(response.state.answers)) {
              quizStore.answers[qId] = {
                answer: ans.answer || ans,
                timestamp: ans.timestamp || Date.now(),
                synced: true,
              };
            }
          }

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
    const store = quizStore();

    if (results) {
      await store.endQuiz({
        ...results,
        message: results.message || message,
      });
      return;
    }

    // If end event doesn't include inline results, fetch latest state.
    try {
      const syncResponse = await emit('student:sync-state', {});
      if (syncResponse?.final_results) {
        await store.endQuiz({
          ...syncResponse.final_results,
          message: syncResponse.final_results.message || message,
        });
        return;
      }

      // Keep student in submitted state instead of showing incorrect fallback scores.
      await store.markSubmitted(
        message || 'Quiz ended by teacher. Final results are being prepared.',
        null,
        'ended'
      );
      return;
    } catch (error) {
      console.warn('⚠️ Could not fetch final results on quiz end:', error?.message || error);

      await store.markSubmitted(
        message || 'Quiz ended by teacher. Please wait while final results load.',
        null,
        'ended'
      );
      return;
    }
  });

  // Kicked from session
  socket.on('session:kicked', async ({ reason, timestamp }) => {
    console.log('🚫 Kicked from session:', reason);
    await quizStore().kicked(reason);
  });

  // Restored by teacher after being kicked
  socket.on('session:unkicked', async ({ sessionStatus, remainingTime }) => {
    console.log('✅ Restored to session by teacher');
    await quizStore().unkick({
      sessionStatus: sessionStatus || 'active',
      remainingTime: typeof remainingTime === 'number' ? remainingTime / 1000 : null,
    });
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
    store.updateTimeLimit(newTimeLimit, currentRemaining + (additionalMinutes * 60));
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
        } else if (response.session.status === 'paused') {
          await quizStore.startQuiz(response.session.started_at, response.session.settings?.timeLimit);
          await quizStore.pauseQuiz();
        }
        
        resolve(response);
      } else {
        reject(new Error(response?.error || 'Failed to join session'));
      }
    });
  });
}

/**
 * Report whether student is actively on quiz tab or moved away
 * @param {'away'|'back'} state - Attention state
 * @param {string} source - Event source (visibility/blur/focus)
 */
export function reportAttentionStatus(state, source = 'visibility') {
  if (!socket?.connected) {
    return false;
  }

  socket.emit('student:attention-status', {
    state,
    source,
    timestamp: Date.now(),
  });

  return true;
}

/**
 * Submit an answer to a question
 * @param {string} questionId - Question ID
 * @param {any} answer - Answer value
 * @returns {Promise} Submit result
 */
export async function submitAnswer(questionId, answer) {
  const submissionTask = (async () => {
    const quizStore = useQuizStore.getState();
    const isConnected = useConnectionStore.getState().isConnected;
    const now = Date.now();

    // Always save locally first (crash protection)
    await quizStore.submitAnswer(questionId, answer, isConnected);

    // Try to send to server
    if (isConnected && socket?.connected) {
      return new Promise((resolve) => {
        socket.emit('student:submit-answer', { questionId, answer }, async (response) => {
          if (response?.success) {
            quizStore.markAnswerSynced(questionId);
            resolve(response);
          } else {
            // Preserve intent by queueing for retry when this send fails.
            await queueAction('student:submit-answer', {
              questionId,
              answer,
              timestamp: now,
            });
            console.warn('Answer send failed; queued for retry:', response?.error);
            resolve({ success: true, queued: true });
          }
        });
      });
    }

    // Already queued by quizStore when offline.
    // If connection store says online but socket is unavailable, queue explicitly.
    if (isConnected) {
      await queueAction('student:submit-answer', {
        questionId,
        answer,
        timestamp: now,
      });
    }

    return { success: true, queued: true };
  })();

  return trackPendingAnswerSubmission(submissionTask);
}

/**
 * Navigate to the next question only (sequential, answer-required)
 * @param {number} questionIndex - Zero-based question index
 */
export async function navigateToQuestion(questionIndex) {
  const quizStore = useQuizStore.getState();
  const targetIndex = Number(questionIndex);
  const { currentIndex, questions, answers } = quizStore;

  if (!Number.isInteger(targetIndex)) {
    throw new Error('Invalid question index');
  }

  if (targetIndex !== currentIndex + 1) {
    throw new Error('Manual question switching is disabled');
  }

  if (targetIndex < 0 || targetIndex >= questions.length) {
    throw new Error('Invalid question index');
  }

  const currentQuestionId = questions[currentIndex]?.id;
  if (!currentQuestionId || !answers[currentQuestionId]) {
    throw new Error('Answer current question before moving next');
  }

  if (socket?.connected) {
    await new Promise((resolve, reject) => {
      socket.emit('student:navigate', { questionIndex: targetIndex }, (response) => {
        if (response?.success) {
          resolve(response);
          return;
        }

        reject(new Error(response?.error || 'Failed to navigate'));
      });
    });
  } else {
    await queueAction('navigate', { questionIndex: targetIndex });
  }

  await quizStore.goToQuestion(targetIndex);
  return { success: true };
}

/**
 * Finish and submit the quiz
 * Results are released after teacher ends the quiz.
 * @returns {Promise} Submit acknowledgement or final results
 */
export async function finishQuiz() {
  // Prevent last-answer loss by waiting for in-flight submissions (e.g., textarea blur save).
  const flushResult = await flushPendingAnswerSubmissions();
  if (!flushResult.flushed) {
    throw new Error('Still saving your latest answer. Please try Finish again.');
  }

  if (!socket?.connected) {
    throw new Error('Must be connected to finish quiz');
  }

  return new Promise((resolve, reject) => {
    socket.emit('student:finish-quiz', {}, async (response) => {
      if (response?.success) {
        const quizStore = useQuizStore.getState();

        // Strict gate: never show results until teacher/session explicitly releases them.
        if (response.results_released === true) {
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
        } else {
          await quizStore.markSubmitted(
            response.message || 'Quiz submitted successfully. Waiting for your teacher to end the quiz.',
            response.finished_at || null
          );
        }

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
  reportAttentionStatus,
  submitAnswer,
  navigateToQuestion,
  finishQuiz,
  flushPendingAnswerSubmissions,
  syncState,
  syncPendingActions,
};
