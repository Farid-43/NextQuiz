// packages/client/src/stores/index.js
// Central export for all Zustand stores
// Step 14: Store exports

// Auth Store
export { default as useAuthStore, useIsAuthLoading, useIsAuthenticated, useToken, useUser } from './authStore.js';

// Quiz Store
export {
    useCurrentQuestion, useIsRecovered, useQuestionAnswer,
    useQuizProgress, useQuizStatus, default as useQuizStore, useTimeRemaining
} from './quizStore.js';

// Connection Store
export {
    useConnectionStatus, default as useConnectionStore, useIsConnected, useIsOnline, useIsReconnecting,
    useLastSyncTime
} from './connectionStore.js';

