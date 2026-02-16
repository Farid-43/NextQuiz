// packages/client/src/db/hooks.js
// React hooks for IndexedDB operations

import { useCallback, useEffect, useState } from 'react';
import db, {
    clearAuth,
    clearQuizState,
    getAuth,
    getPendingActionsCount,
    getQuizState,
    hasRecoverableState,
    saveAuth,
    saveQuizState,
} from './index';

/**
 * Hook to manage authentication state with IndexedDB persistence
 */
export function usePersistedAuth() {
  const [auth, setAuth] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Load auth from IndexedDB on mount
  useEffect(() => {
    async function loadAuth() {
      try {
        const storedAuth = await getAuth();
        if (storedAuth?.token) {
          setAuth(storedAuth);
        }
      } catch (error) {
        console.error('Failed to load auth:', error);
      } finally {
        setIsLoading(false);
      }
    }
    loadAuth();
  }, []);

  // Save auth to IndexedDB
  const login = useCallback(async (user, token) => {
    await saveAuth(user, token);
    setAuth({ ...user, token });
  }, []);

  // Clear auth from IndexedDB
  const logout = useCallback(async () => {
    await clearAuth();
    setAuth(null);
  }, []);

  return {
    auth,
    isAuthenticated: !!auth?.token,
    isLoading,
    login,
    logout,
  };
}

/**
 * Hook to manage quiz state with IndexedDB persistence
 */
export function usePersistedQuizState() {
  const [quizState, setQuizState] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasRecovery, setHasRecovery] = useState(false);

  // Check for recoverable state on mount
  useEffect(() => {
    async function checkRecovery() {
      try {
        const canRecover = await hasRecoverableState();
        setHasRecovery(canRecover);
        
        if (canRecover) {
          const state = await getQuizState();
          setQuizState(state);
        }
      } catch (error) {
        console.error('Failed to check recovery state:', error);
      } finally {
        setIsLoading(false);
      }
    }
    checkRecovery();
  }, []);

  // Save state to IndexedDB
  const saveState = useCallback(async (state) => {
    await saveQuizState(state);
    setQuizState(state);
  }, []);

  // Clear state from IndexedDB
  const clearState = useCallback(async () => {
    await clearQuizState();
    setQuizState(null);
    setHasRecovery(false);
  }, []);

  // Recover state from IndexedDB
  const recoverState = useCallback(async () => {
    const state = await getQuizState();
    if (state) {
      setQuizState(state);
      return state;
    }
    return null;
  }, []);

  return {
    quizState,
    hasRecovery,
    isLoading,
    saveState,
    clearState,
    recoverState,
  };
}

/**
 * Hook to track pending actions count
 */
export function usePendingActionsCount() {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    const pendingCount = await getPendingActionsCount();
    setCount(pendingCount);
  }, []);

  useEffect(() => {
    refresh();
    
    // Refresh count periodically
    const interval = setInterval(refresh, 5000);
    return () => clearInterval(interval);
  }, [refresh]);

  return { count, refresh };
}

/**
 * Hook to check if IndexedDB is available
 */
export function useIndexedDBAvailable() {
  const [isAvailable, setIsAvailable] = useState(true);

  useEffect(() => {
    async function check() {
      try {
        await db.open();
        setIsAvailable(true);
      } catch (error) {
        console.error('IndexedDB not available:', error);
        setIsAvailable(false);
      }
    }
    check();
  }, []);

  return isAvailable;
}

export default {
  usePersistedAuth,
  usePersistedQuizState,
  usePendingActionsCount,
  useIndexedDBAvailable,
};
