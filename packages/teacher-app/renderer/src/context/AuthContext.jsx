import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api, { setAuthToken, getAuthToken } from '../services/api';

const AuthContext = createContext(null);
const SERVER_WAIT_TIMEOUT_MS = 12000;
const SERVER_WAIT_INTERVAL_MS = 400;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForServer(timeoutMs = SERVER_WAIT_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      await api.get('/api/health');
      return true;
    } catch (err) {
      if (!err.isNetworkError && err.status !== 0 && err.status < 500) {
        return true;
      }
      await delay(SERVER_WAIT_INTERVAL_MS);
    }
  }

  return false;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Check existing session on mount
  useEffect(() => {
    checkAuth();
  }, []);

  useEffect(() => {
    const handleAuthExpired = () => {
      setAuthToken(null);
      setUser(null);
      setError('Session expired after server restart. Please log in again.');
    };

    window.addEventListener('nextquiz:auth-expired', handleAuthExpired);
    return () => window.removeEventListener('nextquiz:auth-expired', handleAuthExpired);
  }, []);

  useEffect(() => {
    if (!window.electronAPI?.onServerStatus) {
      return undefined;
    }

    return window.electronAPI.onServerStatus((status) => {
      if (status?.running && getAuthToken()) {
        checkAuth();
      }
    });
  }, []);

  async function checkAuth() {
    const token = getAuthToken();
    if (!token) {
      setLoading(false);
      return;
    }

    try {
      const serverReady = await waitForServer();
      if (!serverReady) {
        console.warn('Auth check skipped: server is still starting.');
        return;
      }

      const data = await api.get('/api/auth/me');
      if (data.user && data.user.role === 'teacher') {
        setUser(data.user);
      } else {
        // Not a teacher - clear token
        setAuthToken(null);
      }
    } catch (err) {
      console.warn('Auth check failed:', err.message);
      if (err.status === 401 || err.status === 403) {
        setAuthToken(null);
      }
    } finally {
      setLoading(false);
    }
  }

  const login = useCallback(async (email, password) => {
    setError(null);
    try {
      const data = await api.post('/api/auth/login', { email, password });
      
      if (!data.success) {
        throw new Error(data.error || 'Login failed');
      }

      if (data.user.role !== 'teacher') {
        throw new Error('This app is for teachers only. Students should use the browser app.');
      }

      setAuthToken(data.token);
      setUser(data.user);
      return data.user;
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }, []);

  const setup = useCallback(async (email, password, name, setupKey) => {
    setError(null);
    try {
      const data = await api.post('/api/auth/teacher/setup', {
        email,
        password,
        name,
        setupKey,
      });

      if (!data.success) {
        throw new Error(data.error || 'Setup failed');
      }

      // After setup, log in
      return await login(email, password);
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }, [login]);

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Ignore logout errors
    }
    setAuthToken(null);
    setUser(null);
  }, []);

  const value = {
    user,
    loading,
    error,
    login,
    setup,
    logout,
    isAuthenticated: !!user,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}

export default AuthContext;
