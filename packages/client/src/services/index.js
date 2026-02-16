// packages/client/src/services/index.js
// Export all services
// Step 15: Updated socket exports

export { api, default as apiService } from './api';

// Socket service exports
export {
    disconnectSocket, emit,
    emitWithFallback, finishQuiz, getSocket, initSocket, isSocketConnected, joinSession, navigateToQuestion, reconnectSocket, default as socketService, submitAnswer, syncPendingActions, syncState
} from './socket';

