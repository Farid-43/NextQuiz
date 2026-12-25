// packages/client/src/stores/quizStore.js
// Zustand store for quiz state with crash recovery via IndexedDB
// Step 14: Full implementation

import { create } from 'zustand';
import {
    clearCurrentSession,
    clearQuizState,
    getQuizState,
    queueAction,
    saveCurrentIndex,
    saveCurrentSession,
    saveQuizState,
} from '../db/index.js';
import useAuthStore from './authStore.js';
import { preloadQuestionImages } from '../services/questionImageCache.js';

export function getAttemptKey(sessionId) {
  const studentId = useAuthStore.getState().user?.id;
  return studentId != null && sessionId ? studentId + ':' + sessionId : null;
}

/**
 * Quiz Store
 * Manages all quiz-related state with automatic IndexedDB persistence
 * for crash recovery and offline support.
 */
const useQuizStore = create((set, get) => ({
  // ============================================
  // Session State
  // ============================================
  session: null,          // Session object from server
  attemptKey: null,
  sessionId: null,        // Session ID
  sessionCode: null,      // 6-character join code

  // ============================================
  // Quiz State
  // ============================================
  quizTitle: null,        // Quiz title
  questions: [],          // Array of questions (in shuffled order)
  questionOrder: [],      // Original indices for server sync
  currentIndex: 0,        // Current question index
  answers: {},            // { questionId: { answer, timestamp, synced } }
  questionTimeSpent: {},   // { questionId: secondsSpent } — tracks per-question elapsed time
  allowBack: false,       // Whether teacher enabled "Allow Going Back"
  highestReachedIndex: 0, // Highest question index ever visited
  
  // ============================================
  // Status & Timing
  // ============================================
  status: 'idle',         // idle | waiting | active | paused | submitted | kicked | finished
  startedAt: null,        // Quiz start timestamp
  timeLimit: null,        // Time limit in seconds (null = no limit)
  timeRemaining: null,    // Remaining time (updated by timer)
  serverTimeOffset: 0,    // Offset between server and client time
  
  // ============================================
  // Results
  // ============================================
  results: null,          // Final quiz results

  // ============================================
  // Recovery Flag
  // ============================================
  isRecovered: false,     // True if state was restored from IndexedDB

  // ============================================
  // Session Actions
  // ============================================

  /**
   * Set session after joining
   * @param {Object} session - Session data from server
   */
  setSession: async (session) => {
    const attemptKey = getAttemptKey(session.id);
    const code = session.sessionCode || session.session_code || session.code;
    const title = session.quizTitle || session.quiz_title || session.title;
    set({
      session: { ...session, sessionCode: code, quizTitle: title },
      attemptKey,
      answers: {},
      questionTimeSpent: {},
      currentIndex: 0,
      highestReachedIndex: 0,
      results: null,
      isRecovered: false,
      sessionId: session.id,
      sessionCode: code,
      quizTitle: title,
      status: 'waiting',
    });

    // Save to IndexedDB
    await saveCurrentSession({
      sessionId: session.id,
      sessionCode: code,
      quizTitle: title,
      status: 'waiting',
    });
  },

  /**
   * Set questions after quiz starts
   * @param {Array} questions - Shuffled questions array
   * @param {Array} questionOrder - Original order indices (for server mapping)
   */
  setQuestions: async (questions, questionOrder = null) => {
    const order = questionOrder || questions.map((_, i) => i);
    const sessionId = get().sessionId;
    
    set({
      questions,
      questionOrder: order,
    });

    // Save full state to IndexedDB
    await get().saveStateLocally();

    void preloadQuestionImages(questions, sessionId).catch((error) => {
      console.warn('Question image preload failed:', error);
    });
  },

  // ============================================
  // Answer Actions
  // ============================================

  /**
   * Submit answer for current question
   * @param {string} questionId - Question ID
   * @param {any} answer - Answer value (string, array for multiple choice, etc.)
   * @param {boolean} synced - Whether the server has already confirmed this answer
   */
  submitAnswer: async (questionId, answer, synced = false, metadata = {}) => {
    const { answers, attemptKey } = get();
    const drawingData = metadata.drawing_data || metadata.drawingData || null;
    
    // Create answer object with metadata
    const answerObj = {
      answer,
      timestamp: Date.now(),
      synced,
    };

    if (drawingData) {
      answerObj.drawing_data = drawingData;
    }

    // Update state
    const newAnswers = {
      ...answers,
      [questionId]: answerObj,
    };
    set({ answers: newAnswers });

    // Persist before sending, even when connected. The page can close after
    // the click but before the network failure or acknowledgement arrives.
    const actionId = synced ? null : await queueAction('student:submit-answer', {
      questionId,
      answer,
      drawingData,
      timestamp: answerObj.timestamp,
    }, attemptKey);
    await get().saveStateLocally();
    return { actionId, answerObj };
  },

  /**
   * Mark an answer as synced with server
   * @param {string} questionId - Question ID
   */
  markAnswerSynced: (questionId) => {
    const { answers } = get();
    if (answers[questionId]) {
      set({
        answers: {
          ...answers,
          [questionId]: {
            ...answers[questionId],
            synced: true,
          },
        },
      });
    }
  },

  /**
   * Mark an answer as unsynced/pending retry
   * @param {string} questionId - Question ID
   */
  markAnswerUnsynced: (questionId) => {
    const { answers } = get();
    if (answers[questionId]) {
      set({
        answers: {
          ...answers,
          [questionId]: {
            ...answers[questionId],
            synced: false,
          },
        },
      });
    }
  },

  /**
   * Get answer for a specific question
   * @param {string} questionId - Question ID
   * @returns {any} Answer value or undefined
   */
  getAnswer: (questionId) => {
    const { answers } = get();
    return answers[questionId]?.answer;
  },

  /**
   * Get count of answered questions
   */
  getAnsweredCount: () => {
    const { answers } = get();
    return Object.keys(answers).length;
  },

  /**
   * Get count of unsynced answers
   */
  getUnsyncedCount: () => {
    const { answers } = get();
    return Object.values(answers).filter(a => !a.synced).length;
  },

  // ============================================
  // Navigation Actions
  // ============================================

  /**
   * Set question index (internal sync/recovery use)
   * @param {number} index - Question index
   */
  goToQuestion: async (index) => {
    const { questions } = get();
    
    if (index >= 0 && index < questions.length) {
      set({ currentIndex: index });
      await saveCurrentIndex(index);
    }
  },

  /**
   * Go to next question only if current question is answered
   */
  nextQuestion: async () => {
    const { currentIndex, questions, answers } = get();
    const currentQuestion = questions[currentIndex];

    if (!currentQuestion || !answers[currentQuestion.id]) {
      return false;
    }
    
    if (currentIndex < questions.length - 1) {
      const newIndex = currentIndex + 1;
      set({ currentIndex: newIndex });
      await saveCurrentIndex(newIndex);
      return true;
    }

    return false;
  },

  /**
   * Previous navigation — enabled when allowBack is true.
   * Can only go back to unanswered (skipped) questions.
   */
  prevQuestion: async () => {
    const { currentIndex, allowBack } = get();
    if (!allowBack || currentIndex <= 0) {
      return false;
    }
    const newIndex = currentIndex - 1;
    set({ currentIndex: newIndex });
    await saveCurrentIndex(newIndex);
    return true;
  },

  /**
   * Update per-question time spent (seconds).
   * @param {string} questionId - Question ID
   * @param {number} seconds - Total seconds spent so far on this question
   */
  updateQuestionTimeSpent: (questionId, seconds) => {
    if (!questionId) return;
    const { questionTimeSpent } = get();
    set({
      questionTimeSpent: {
        ...questionTimeSpent,
        [questionId]: Math.max(Number(questionTimeSpent[questionId] || 0), Number(seconds)),
      },
    });
  },

  // ============================================
  // Quiz Lifecycle Actions
  // ============================================

  /**
   * Start quiz (triggered by teacher via socket)
   * @param {number} startTime - Server start timestamp
   * @param {number} timeLimit - Time limit in seconds
   */
  startQuiz: async (startTime, timeLimit = null) => {
    set({
      status: 'active',
      startedAt: startTime || Date.now(),
      timeLimit,
      timeRemaining: timeLimit,
    });

    await get().saveStateLocally();
    console.log('🚀 Quiz started!');
  },

  /**
   * Pause quiz (triggered by teacher)
   */
  pauseQuiz: async () => {
    set({ status: 'paused' });
    await get().saveStateLocally();
    console.log('⏸️ Quiz paused');
  },

  /**
   * Resume quiz (triggered by teacher)
   * @param {number} remainingTime - Remaining time in seconds
   */
  resumeQuiz: async (remainingTime) => {
    set({
      status: 'active',
      timeRemaining: remainingTime,
    });
    await get().saveStateLocally();
    console.log('▶️ Quiz resumed');
  },

  /**
   * Update remaining time (called by timer)
   * @param {number} seconds - Remaining seconds
   */
  updateTimeRemaining: (seconds) => {
    set({ timeRemaining: seconds });
  },

  /**
   * Update quiz time limit after teacher extends the session.
   * @param {number} seconds - New total time limit in seconds
   * @param {number|null} remainingSeconds - Optional updated remaining time
   */
  updateTimeLimit: async (seconds, remainingSeconds = null) => {
    const nextLimit = Number(seconds);
    if (!Number.isFinite(nextLimit) || nextLimit <= 0) {
      return;
    }

    const nextRemaining = Number(remainingSeconds);

    set({
      timeLimit: nextLimit,
      timeRemaining: Number.isFinite(nextRemaining) && nextRemaining >= 0
        ? nextRemaining
        : get().timeRemaining,
    });

    await get().saveStateLocally();
  },

  /**
   * Mark quiz as submitted and wait for teacher to release results
   * @param {string|null} message - Optional status message to display
   * @param {number|null} finishedAt - Submission timestamp
   */
  markSubmitted: async (message = null, finishedAt = null, sessionStatus = 'submitted') => {
    const { session, results: existingResults } = get();

    set({
      session: session ? { ...session, status: sessionStatus } : session,
      status: 'submitted',
      results: message || finishedAt || existingResults
        ? {
            ...(existingResults || {}),
            ...(message ? { message } : {}),
            ...(finishedAt ? { finished_at: finishedAt } : {}),
          }
        : null,
    });

    await get().saveStateLocally();
    console.log('📨 Quiz submitted. Waiting for teacher to end the quiz.');
  },

  /**
   * End quiz and show results
   * @param {Object} results - Results from server
   */
  endQuiz: async (results = null) => {
    const { session } = get();

    set({
      session: session ? { ...session, status: 'ended' } : session,
      status: 'finished',
      results,
    });

    // Clear quiz state from IndexedDB (no longer needed for recovery)
    await clearQuizState();
    await clearCurrentSession();
    
    console.log('🏁 Quiz finished!');
  },

  /**
   * Handle being kicked from session
   * @param {string} reason - Kick reason
   * @param {number|null} kickUntil - Timestamp when kick expires (optional)
   */
  kicked: async (reason, kickUntil = null) => {
    const { session } = get();

    set({
      session: session ? { ...session, status: 'kicked' } : session,
      status: 'kicked',
      results: {
        kicked: true,
        reason,
        kickUntil,
        message: `You were removed by the teacher (${reason || 'No reason provided'}).`,
      },
    });

    // Keep local progress intact so teacher can restore this student later.
    await get().saveStateLocally();
    
    console.log('🚫 Kicked from quiz:', reason);
  },

  /**
   * Restore a kicked student to quiz flow from frozen state
   * @param {Object} payload - Resume metadata from server
   * @param {string} payload.sessionStatus - Current session status
   * @param {number|null} payload.remainingTime - Remaining time in seconds
   */
  unkick: async ({ sessionStatus = 'active', remainingTime = null } = {}) => {
    const { session, timeRemaining } = get();

    let nextStatus = 'active';
    if (sessionStatus === 'paused') {
      nextStatus = 'paused';
    } else if (sessionStatus === 'waiting') {
      nextStatus = 'waiting';
    }

    set({
      session: session ? { ...session, status: sessionStatus } : session,
      status: nextStatus,
      timeRemaining: remainingTime ?? timeRemaining,
      results: null,
    });

    await get().saveStateLocally();
    console.log('✅ Student access restored by teacher');
  },

  // ============================================
  // Persistence Actions
  // ============================================

  /**
   * Save current state to IndexedDB
   * Call this after any important state change
   */
  saveStateLocally: async () => {
    const state = get();
    
    await saveQuizState({
      sessionId: state.sessionId,
      attemptKey: state.attemptKey,
      sessionCode: state.sessionCode,
      quizTitle: state.quizTitle,
      questions: state.questions,
      questionOrder: state.questionOrder,
      currentIndex: state.currentIndex,
      answers: state.answers,
      questionTimeSpent: state.questionTimeSpent,
      status: state.status,
      startedAt: state.startedAt,
      timeLimit: state.timeLimit,
    });
  },

  /**
   * Restore state from IndexedDB
   * Call this on app start if user was in active quiz
   * @returns {Object|null} Recovered state or null
   */
  restoreFromLocal: async () => {
    try {
      const savedState = await getQuizState();
      
      if (savedState?.attemptKey && savedState.attemptKey === getAttemptKey(savedState.sessionId) && savedState.attemptKey === get().attemptKey && savedState.status !== 'finished') {
        set({
          sessionId: savedState.sessionId,
          sessionCode: savedState.sessionCode,
          quizTitle: savedState.quizTitle,
          questions: savedState.questions || [],
          questionOrder: savedState.questionOrder || [],
          currentIndex: savedState.currentIndex || 0,
          answers: savedState.answers || {},
          questionTimeSpent: savedState.questionTimeSpent || {},
          status: savedState.status || 'active',
          startedAt: savedState.startedAt,
          timeLimit: savedState.timeLimit,
          isRecovered: true,
        });
        
        console.log('🔄 Quiz state restored from IndexedDB');
        return savedState;
      }
      
      return null;
    } catch (error) {
      console.error('❌ Failed to restore quiz state:', error);
      return null;
    }
  },

  /**
   * Check if there's a recoverable quiz session
   * @returns {boolean}
   */
  hasRecoverableSession: async () => {
    try {
      const savedState = await getQuizState();
      return savedState !== null && savedState.status !== 'finished';
    } catch {
      return false;
    }
  },

  // ============================================
  // Reset Action
  // ============================================

  /**
   * Reset all quiz state (on logout or after results viewed)
   */
  reset: async () => {
    // Clear IndexedDB
    await clearQuizState();
    await clearCurrentSession();

    // Reset store
    set({
      session: null,
      attemptKey: null,
      sessionId: null,
      sessionCode: null,
      quizTitle: null,
      questions: [],
      questionOrder: [],
      currentIndex: 0,
      answers: {},
      questionTimeSpent: {},
      allowBack: false,
      highestReachedIndex: 0,
      status: 'idle',
      startedAt: null,
      timeLimit: null,
      timeRemaining: null,
      results: null,
      isRecovered: false,
    });
    
    console.log('🗑️ Quiz state reset');
  },
}));

export default useQuizStore;

// ============================================
// Selector Hooks (for performance optimization)
// ============================================

/**
 * Get current question
 */
export const useCurrentQuestion = () => useQuizStore((state) => 
  state.questions[state.currentIndex] || null
);

/**
 * Get quiz status
 */
export const useQuizStatus = () => useQuizStore((state) => state.status);

/**
 * Get answer for specific question
 */
export const useQuestionAnswer = (questionId) => useQuizStore((state) => 
  state.answers[questionId]?.answer
);

/**
 * Get progress info
 */
export const useQuizProgress = () => useQuizStore((state) => ({
  current: state.currentIndex + 1,
  total: state.questions.length,
  answered: Object.keys(state.answers).length,
}));

/**
 * Get time remaining
 */
export const useTimeRemaining = () => useQuizStore((state) => state.timeRemaining);

/**
 * Check if recovered session
 */
export const useIsRecovered = () => useQuizStore((state) => state.isRecovered);
