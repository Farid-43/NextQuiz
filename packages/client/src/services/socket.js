// packages/client/src/services/socket.js
// Socket.io Client Service - Step 15
// Handle real-time communication with auto-reconnect and offline support

import { io } from 'socket.io-client';
import {
    getPendingActionsCount,
    markAnswerSynced as markAnswerSyncedInDb,
    markAnswerUnsynced as markAnswerUnsyncedInDb,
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
let pendingSyncPromise = null;

function normalizeQueuedEventType(type) {
  const eventMap = {
    SUBMIT_ANSWER: 'student:submit-answer',
    'submit-answer': 'student:submit-answer',
    'student:submit-answer': 'student:submit-answer',
    navigate: 'student:navigate',
    'student:navigate': 'student:navigate',
    'finish-quiz': 'student:finish-quiz',
    'student:finish-quiz': 'student:finish-quiz',
    'sync-state': 'student:sync-state',
    'student:sync-state': 'student:sync-state',
  };

  return eventMap[type] || type;
}

async function joinRoom(sessionId) {
  if (!socket?.connected) {
    throw new Error('Socket not connected');
  }

  return new Promise((resolve, reject) => {
    socket.emit('room:join', { sessionId }, (response) => {
      if (response?.success) {
        resolve(response);
      } else {
        reject(new Error(response?.error || 'Failed to join room'));
      }
    });
  });
}

function isRealtimeReady() {
  const { isConnected, isOnline } = useConnectionStore.getState();
  return Boolean(isOnline && isConnected && socket?.connected);
}

function emitWithAckTimeout(event, data = {}, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    if (!socket?.connected) {
      reject(new Error('Socket not connected'));
      return;
    }

    const timer = setTimeout(() => {
      reject(new Error(`${event} acknowledgement timed out`));
    }, timeoutMs);

    socket.emit(event, data, (response) => {
      clearTimeout(timer);

      if (response?.success) {
        resolve(response);
      } else {
        reject(new Error(response?.error || `${event} failed`));
      }
    });
  });
}

async function queueActionForRetry(type, payload) {
  await queueAction(type, payload);
}

async function runQueuedSync(task) {
  if (pendingSyncPromise) {
    return pendingSyncPromise;
  }

  pendingSyncPromise = (async () => {
    try {
      return await task();
    } finally {
      pendingSyncPromise = null;
    }
  })();

  return pendingSyncPromise;
}

function trackPendingAnswerSubmission(taskPromise) {
  pendingAnswerSubmissions.add(taskPromise);
  return taskPromise.finally(() => {
    pendingAnswerSubmissions.delete(taskPromise);
  });
}

function hasRestorableQuizSession() {
  const quizStore = useQuizStore.getState();
  return Boolean(
    quizStore.sessionId
    && quizStore.status !== 'idle'
    && quizStore.status !== 'finished'
  );
}

function getRecoveredQuestionIndex(questions, answers = {}) {
  if (!Array.isArray(questions) || questions.length === 0) {
    return 0;
  }

  let lastAnsweredIndex = -1;
  for (let i = 0; i < questions.length; i++) {
    const questionId = questions[i]?.id;
    if (!questionId || !answers[questionId]) {
      break;
    }
    lastAnsweredIndex = i;
  }

  if (lastAnsweredIndex < 0) {
    return 0;
  }

  return Math.min(lastAnsweredIndex + 1, questions.length - 1);
}

function extractAnswerValue(answerEntry) {
  if (answerEntry && typeof answerEntry === 'object' && 'answer' in answerEntry) {
    return answerEntry.answer;
  }

  return answerEntry;
}

function getSerializableLocalAnswers() {
  const quizStore = useQuizStore.getState();
  const localAnswers = quizStore.answers || {};
  const serialized = {};

  for (const [questionId, answerEntry] of Object.entries(localAnswers)) {
    const answerValue = extractAnswerValue(answerEntry);
    const drawingData = answerEntry?.drawing_data || answerEntry?.drawingData || null;
    if ((answerValue === undefined || answerValue === null) && !drawingData) {
      continue;
    }

    serialized[questionId] = {
      answer: answerValue ?? '',
      timestamp: Number(answerEntry?.timestamp || Date.now()),
    };
    if (drawingData) {
      serialized[questionId].drawing_data = drawingData;
    }
  }

  return serialized;
}

function getSerializableLocalQuestionTimes() {
  const questionTimeSpent = useQuizStore.getState().questionTimeSpent || {};
  const serialized = {};

  for (const [questionId, seconds] of Object.entries(questionTimeSpent)) {
    const numericSeconds = Math.ceil(Number(seconds));
    if (questionId && Number.isFinite(numericSeconds) && numericSeconds >= 0) {
      serialized[questionId] = numericSeconds;
    }
  }

  return serialized;
}

async function syncMissingLocalAnswers(serverAnswers = {}) {
  if (!socket?.connected) {
    return 0;
  }

  const quizStore = useQuizStore.getState();
  const localAnswers = quizStore.answers || {};
  const orderedQuestionIds = Array.isArray(quizStore.questions)
    ? quizStore.questions.map((question) => question?.id).filter(Boolean)
    : [];
  const extraQuestionIds = Object.keys(localAnswers).filter((questionId) => !orderedQuestionIds.includes(questionId));
  const questionIds = [...orderedQuestionIds, ...extraQuestionIds];

  let syncedCount = 0;
  for (const questionId of questionIds) {
    const localEntry = localAnswers[questionId];
    if (!localEntry) {
      continue;
    }

    const localValue = extractAnswerValue(localEntry);
    const serverValue = extractAnswerValue(serverAnswers[questionId]);
    const localDrawing = localEntry?.drawing_data || localEntry?.drawingData || '';
    const serverDrawing = serverAnswers[questionId]?.drawing_data || serverAnswers[questionId]?.drawingData || '';
    if (
      serverAnswers[questionId]
      && String(serverValue ?? '') === String(localValue ?? '')
      && String(serverDrawing || '') === String(localDrawing || '')
    ) {
      continue;
    }

    await emitWithAckTimeout('student:submit-answer', {
      questionId,
      answer: localValue ?? '',
      drawingData: localDrawing || null,
    });
    quizStore.markAnswerSynced(questionId);
    await markAnswerSyncedInDb(questionId);
    syncedCount++;
  }

  return syncedCount;
}

async function applyServerQuizState(response) {
  if (!response?.success) {
    return response;
  }

  const quizStore = useQuizStore.getState();

  if (response.session?.status === 'ended' && response.final_results) {
    await quizStore.endQuiz({
      ...response.final_results,
      message: response.final_results.message || 'Quiz ended by teacher. Here are your final results.',
    });
    return response;
  }

  if (response.session?.status === 'ended') {
    await quizStore.markSubmitted(
      'Quiz ended by teacher. Final results are loading.',
      null,
      'ended'
    );
    return response;
  }

  if (response.state?.status === 'kicked') {
    await quizStore.kicked('Removed by teacher', response.state.kick_until);
    return response;
  }

  if (quizStore.status === 'kicked' && response.state?.status && response.state.status !== 'kicked') {
    await quizStore.unkick({
      sessionStatus: response.session?.status || 'active',
    });
  }

  if (response.state?.answers) {
    for (const [qId, ans] of Object.entries(response.state.answers)) {
      quizStore.answers[qId] = {
        answer: ans?.answer ?? ans ?? '',
        timestamp: ans.timestamp || Date.now(),
        synced: true,
      };
      const drawingData = ans?.drawing_data || ans?.drawingData || null;
      if (drawingData) {
        quizStore.answers[qId].drawing_data = drawingData;
      }
    }
  }

  // Apply question_times from server
  if (response.state?.question_times) {
    const serverTimes = response.state.question_times;
    const localTimes = quizStore.questionTimeSpent || {};
    const merged = { ...localTimes };
    for (const [qId, seconds] of Object.entries(serverTimes)) {
      merged[qId] = Math.max(Number(merged[qId] || 0), Number(seconds));
    }
    useQuizStore.setState({ questionTimeSpent: merged });
  }

  // Apply allowBack from session settings
  if (response.session?.settings) {
    useQuizStore.setState({ allowBack: response.session.settings.allowBack === true });
  }

  const currentState = useQuizStore.getState();
  if (!currentState.questions || currentState.questions.length === 0) {
    quizStore.restoreFromLocal();
  }

  const latestState = useQuizStore.getState();
  const serverIndex = Number(response.state?.current_index ?? 0);
  const recoveredIndex = getRecoveredQuestionIndex(latestState.questions, latestState.answers);
  const targetIndex = latestState.allowBack
    ? serverIndex
    : Math.max(serverIndex, recoveredIndex);
  await quizStore.goToQuestion(targetIndex);

  return response;
}

async function restoreActiveQuizSession({ syncState = true } = {}) {
  if (!socket?.connected || !hasRestorableQuizSession()) {
    return { success: false, skipped: true, synced: 0, failed: 0 };
  }

  const quizStore = useQuizStore.getState();
  await joinRoom(quizStore.sessionId);

  const pendingSync = await syncPendingActions();
  if (!syncState) {
    return { success: true, synced: pendingSync.synced, failed: pendingSync.failed };
  }

  let response = await emit('student:sync-state', {
    localAnswers: getSerializableLocalAnswers(),
    localQuestionTimes: getSerializableLocalQuestionTimes(),
  });
  const canBackfillAnswers = response?.session?.status === 'active';
  const backfilledAnswers = canBackfillAnswers
    ? await syncMissingLocalAnswers(response?.state?.answers || {})
    : 0;
  if (backfilledAnswers > 0) {
    response = await emit('student:sync-state', {
      localAnswers: getSerializableLocalAnswers(),
      localQuestionTimes: getSerializableLocalQuestionTimes(),
    });
  }
  await applyServerQuizState(response);

  return {
    success: true,
    synced: pendingSync.synced + backfilledAnswers,
    failed: pendingSync.failed,
    response,
  };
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
  useConnectionStore.getState().registerReconnectCallback(async () => {
    if (!socket) {
      return;
    }

    if (!socket.connected) {
      socket.connect();
      return;
    }

    try {
      await restoreActiveQuizSession();
    } catch (error) {
      console.error('Failed to restore quiz after browser came back online:', error);
    }
  });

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

    const hasActiveQuizSession = hasRestorableQuizSession();

    // If we were in an active quiz, re-join the room first so queued answers
    // replay against the correct server-side session.
    if (hasActiveQuizSession) {
      try {
        await restoreActiveQuizSession();
        console.log('State synced with server');
        return;
        console.log('🔄 Re-joining session room after reconnect...');
        await joinRoom(quizStore.sessionId);

        // Replay offline answers only after the server knows which session
        // this socket belongs to.
        await syncPendingActions();

        // Then request authoritative state from the server.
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
              await quizStore.kicked('Removed by teacher', response.state.kick_until);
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
                  answer: ans?.answer ?? ans ?? '',
                  timestamp: ans.timestamp || Date.now(),
                  synced: true,
                };
                const drawingData = ans?.drawing_data || ans?.drawingData || null;
                if (drawingData) {
                  quizStore.answers[qId].drawing_data = drawingData;
                }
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
      } catch (error) {
        console.error('❌ Failed to restore active session after reconnect:', error);
      }
      return;
    }

    // Outside of an active quiz session, it's safe to replay any queued actions immediately.
    await syncPendingActions();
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
  socket.on('auth:replaced', async ({ message }) => {
    const notice = message || 'This student account was opened in another tab or device. You have been logged out here.';
    console.warn(notice);
    disconnectSocket();
    await useQuizStore.getState().reset();
    await useAuthStore.getState().logout();
    if (typeof window !== 'undefined') {
      window.alert(notice);
      window.location.href = '/login';
    }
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
            answer: ans?.answer ?? ans ?? '',
            timestamp: ans.timestamp || Date.now(),
            synced: true,
          };
          const drawingData = ans?.drawing_data || ans?.drawingData || null;
          if (drawingData) {
            store.answers[qId].drawing_data = drawingData;
          }
        }
      }
      const recoveredIndex = getRecoveredQuestionIndex(store.questions, store.answers);
      const serverIndex = Number(data.state.current_index ?? 0);
      await store.goToQuestion(Math.max(serverIndex, recoveredIndex));
    }
  });

  // Answer confirmed by server
  socket.on('answer:confirmed', ({ questionId, timestamp }) => {
    console.log(`✅ Answer confirmed: ${questionId}`);
    quizStore().markAnswerSynced(questionId);
    void markAnswerSyncedInDb(questionId);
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
      const syncResponse = await emit('student:sync-state', {
        localAnswers: getSerializableLocalAnswers(),
        localQuestionTimes: getSerializableLocalQuestionTimes(),
      });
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
  socket.on('session:kicked', async ({ reason, timestamp, kickUntil }) => {
    console.log('🚫 Kicked from session:', reason);
    await quizStore().kicked(reason, kickUntil);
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
    
    if (state.answers) {
      for (const [qId, ans] of Object.entries(state.answers)) {
        store.answers[qId] = {
          answer: ans?.answer ?? ans ?? '',
          timestamp: ans.timestamp || Date.now(),
          synced: true,
        };
        const drawingData = ans?.drawing_data || ans?.drawingData || null;
        if (drawingData) {
          store.answers[qId].drawing_data = drawingData;
        }
      }
    }

    const recoveredIndex = getRecoveredQuestionIndex(store.questions, store.answers);
    const serverIndex = Number(state.current_index ?? 0);
    await store.goToQuestion(Math.max(serverIndex, recoveredIndex));
    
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
    const canSendLive = isRealtimeReady();

    if (!canSendLive) {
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
  const canSendLive = isRealtimeReady();

  if (canSendLive) {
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
                answer: ans?.answer ?? ans ?? '',
                timestamp: ans.timestamp || Date.now(),
                synced: true,
              };
              const drawingData = ans?.drawing_data || ans?.drawingData || null;
              if (drawingData) {
                quizStore.answers[qId].drawing_data = drawingData;
              }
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

        // Apply allowBack setting
        if (response.session.settings) {
          useQuizStore.setState({ allowBack: response.session.settings.allowBack === true });
        }

        // Apply question_times from server state
        if (response.state?.question_times) {
          const serverTimes = response.state.question_times;
          const merged = { ...(useQuizStore.getState().questionTimeSpent || {}) };
          for (const [qId, seconds] of Object.entries(serverTimes)) {
            merged[qId] = Math.max(Number(merged[qId] || 0), Number(seconds));
          }
          useQuizStore.setState({ questionTimeSpent: merged });
        }
        
        // Handle kicked state on join
        if (response.state?.status === 'kicked') {
          await quizStore.kicked('Removed by teacher', response.state.kick_until);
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
export async function submitAnswer(questionId, answer, options = {}) {
  const submissionTask = (async () => {
    const quizStore = useQuizStore.getState();
    const canSendLive = isRealtimeReady();
    const now = Date.now();
    const drawingData = options.drawingData || options.drawing_data || null;
    const payload = { questionId, answer: answer ?? '' };
    if (drawingData) {
      payload.drawingData = drawingData;
    }

    // Always save locally first (crash protection)
    await quizStore.submitAnswer(questionId, answer ?? '', canSendLive, { drawingData });

    // Try to send to server
    if (canSendLive) {
      try {
        const response = await emitWithAckTimeout('student:submit-answer', payload);
        quizStore.markAnswerSynced(questionId);
        await markAnswerSyncedInDb(questionId);
        return response;
      } catch (error) {
        // If live delivery stalls during flaky mobile connectivity, preserve it offline.
        await queueActionForRetry('student:submit-answer', {
          ...payload,
          timestamp: now,
        });
        quizStore.markAnswerUnsynced(questionId);
        await markAnswerUnsyncedInDb(questionId);
        console.warn('Answer send failed; queued for retry:', error?.message || error);
        return { success: true, queued: true };
      }
    }

    // Already queued by quizStore when offline.
    return { success: true, queued: true };
  })();

  return trackPendingAnswerSubmission(submissionTask);
}

/**
 * Navigate to the next question only (sequential, answer-required)
 * @param {number} questionIndex - Zero-based question index
 */
export async function navigateToQuestion(questionIndex, options = {}) {
  const { timeSpentOnCurrentQuestion = null } = options;

  const pendingAnswers = await flushPendingAnswerSubmissions(5000);
  if (!pendingAnswers.flushed) {
    throw new Error('Still saving your latest answer. Please wait a moment and try again.');
  }

  const quizStore = useQuizStore.getState();
  const targetIndex = Number(questionIndex);
  const { currentIndex, questions, answers, allowBack } = quizStore;

  if (!Number.isInteger(targetIndex)) {
    throw new Error('Invalid question index');
  }

  if (targetIndex < 0 || targetIndex >= questions.length) {
    throw new Error('Invalid question index');
  }

  if (allowBack) {
    // With allowBack: free navigation to any valid question index.
    // The Quiz.jsx UI restricts to highestReachedIndex; server validates bounds.
  } else {
    // Without allowBack: sequential-only, must answer before moving next
    if (targetIndex !== currentIndex + 1) {
      throw new Error('Manual question switching is disabled');
    }

    const currentQuestionId = questions[currentIndex]?.id;
    if (!currentQuestionId || !answers[currentQuestionId]) {
      throw new Error('Answer current question before moving next');
    }
  }

  if (isRealtimeReady()) {
    try {
      await emitWithAckTimeout('student:navigate', {
        questionIndex: targetIndex,
        timeSpentOnCurrentQuestion,
      });
    } catch (error) {
      await queueActionForRetry('navigate', {
        questionIndex: targetIndex,
        timeSpentOnCurrentQuestion,
        timestamp: Date.now(),
      });
    }
  } else {
    await queueActionForRetry('navigate', {
      questionIndex: targetIndex,
      timeSpentOnCurrentQuestion,
      timestamp: Date.now(),
    });
  }

  // Update time spent on the question being left
  if (timeSpentOnCurrentQuestion != null) {
    const currentQuestionId = questions[currentIndex]?.id;
    if (currentQuestionId) {
      quizStore.updateQuestionTimeSpent(currentQuestionId, timeSpentOnCurrentQuestion);
    }
  }

  await quizStore.goToQuestion(targetIndex);

  // Track highest reached index
  useQuizStore.setState((prev) => ({
    highestReachedIndex: Math.max(prev.highestReachedIndex, targetIndex),
  }));

  return { success: true };
}

/**
 * Sync question time spent to the server (fire-and-forget).
 * Used on beforeunload and periodically so that if the student disconnects,
 * the server has up-to-date question time for recovery.
 * @param {string} questionId - Question ID
 * @param {number} timeSpentSeconds - Total seconds spent on this question
 */
export function syncQuestionTime(questionId, timeSpentSeconds) {
  if (!questionId || timeSpentSeconds == null) return;
  const seconds = Math.max(0, Math.ceil(Number(timeSpentSeconds)));
  if (!Number.isFinite(seconds)) return;

  // Update local store first (always)
  const quizStore = useQuizStore.getState();
  quizStore.updateQuestionTimeSpent(questionId, seconds);
  void quizStore.saveStateLocally();

  // Try to send to server (best-effort, no await)
  if (isRealtimeReady()) {
    try {
      socket.emit('student:sync-question-time', {
        questionId,
        timeSpent: seconds,
      });
    } catch (e) {
      // Swallow — best effort
    }
  }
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

  if (!isRealtimeReady()) {
    throw new Error('Must be connected to finish quiz');
  }

  if (hasRestorableQuizSession()) {
    const syncResult = await restoreActiveQuizSession({ syncState: true });
    const pendingCount = await getPendingActionsCount();
    const localAnsweredCount = Object.keys(useQuizStore.getState().answers || {}).length;
    const serverAnsweredCount = Object.keys(syncResult.response?.state?.answers || {}).length;

    if (syncResult.failed > 0 || pendingCount > 0 || serverAnsweredCount < localAnsweredCount) {
      throw new Error('Offline answers are still syncing. Please wait a moment and try Finish again.');
    }
  }

  return new Promise((resolve, reject) => {
    socket.emit('student:finish-quiz', {
      localAnswers: getSerializableLocalAnswers(),
      localQuestionTimes: getSerializableLocalQuestionTimes(),
    }, async (response) => {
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
  if (!isRealtimeReady()) {
    throw new Error('Not connected');
  }

  return emit('student:sync-state', {
    localAnswers: getSerializableLocalAnswers(),
    localQuestionTimes: getSerializableLocalQuestionTimes(),
  });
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

  return runQueuedSync(async () => {
    try {
      const result = await processPendingActions(async (type, payload) => {
        const socketEvent = normalizeQueuedEventType(type);
        let response;
        try {
          response = await emitWithAckTimeout(socketEvent, payload);
        } catch (error) {
          const errorMessage = error?.message || 'Sync failed';
          const isSkippableNavigateError =
            socketEvent === 'student:navigate' &&
            (
              errorMessage.includes('Manual question switching is disabled') ||
              errorMessage.includes('Answer current question before moving next')
            );

          if (!isSkippableNavigateError) {
            throw error;
          }

          response = { success: true, skipped: true, error: errorMessage };
        }

        if (socketEvent === 'student:submit-answer' && payload?.questionId) {
          useQuizStore.getState().markAnswerSynced(payload.questionId);
          await markAnswerSyncedInDb(payload.questionId);
        }

        if (socketEvent === 'student:navigate' && Number.isInteger(payload?.questionIndex)) {
          await useQuizStore.getState().goToQuestion(payload.questionIndex);
        }

        return response;
      });

    console.log(`📤 Synced ${result.synced} actions, ${result.failed} failed`);
    useConnectionStore.getState().updateSyncTime();
    return result;
    } catch (error) {
    console.error('❌ Error syncing pending actions:', error);
    return { synced: 0, failed: 0, error };
  }
  });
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
  syncQuestionTime,
  finishQuiz,
  flushPendingAnswerSubmissions,
  syncState,
  syncPendingActions,
};
