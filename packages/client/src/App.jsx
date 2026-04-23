// packages/client/src/App.jsx
// Main React application component with routing

import { Component, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

// Pages
import DbTest from './pages/DbTest';
import Lobby from './pages/Lobby';
import Login from './pages/Login';
import Quiz from './pages/Quiz';
import Results from './pages/Results';
import SocketTest from './pages/SocketTest';
import StoreTest from './pages/StoreTest';

// Database initialization
import { initDatabase } from './db';

// Stores - for auth restoration
import useAuthStore from './stores/authStore';

// Socket service
import { initSocket } from './services/socket';

// Error Boundary to catch rendering crashes and show useful error instead of blank page
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    console.error('🔴 React Error Boundary caught:', error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 40, fontFamily: 'sans-serif' }}>
          <h2>Something went wrong</h2>
          <pre style={{ color: 'red', whiteSpace: 'pre-wrap' }}>{this.state.error?.toString()}</pre>
          <button onClick={() => { this.setState({ hasError: false }); window.location.href = '/lobby'; }}>
            Go to Lobby
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Protected Route wrapper component
function ProtectedRoute({ children }) {
  const { isAuthenticated, isLoading, restoreAuth, token, logout } = useAuthStore();

  useEffect(() => {
    // Hydrate auth on initial protected route load.
    // Persisted localStorage can set isAuthenticated=true before IndexedDB
    // restoration runs, while isLoading is still true.
    if (isLoading) {
      restoreAuth();
    }
  }, [isLoading, restoreAuth]);

  // Validate token against server on startup
  useEffect(() => {
    if (isAuthenticated && token) {
      fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => {
          if (res.status === 401 || res.status === 403) {
            // Only logout for actual auth failures, NOT server errors (500)
            console.warn('🔒 Stored token is invalid — forcing re-login');
            logout();
          }
        })
        .catch(() => {
          // Network error — don't logout, might be offline
          console.warn('⚠️ Could not validate token (server unreachable)');
        });
    }
  }, [isAuthenticated, token, logout]);

  // Initialize socket when authenticated
  useEffect(() => {
    if (isAuthenticated && token) {
      initSocket();
    }
    return () => {
      // Cleanup socket on unmount only if logging out
    };
  }, [isAuthenticated, token]);

  // Loading state while checking auth
  if (isLoading) {
    return (
      <div className="app-loading">
        <div className="spinner"></div>
        <p>Loading...</p>
      </div>
    );
  }

  // Redirect to login if not authenticated
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

function App() {
  // Initialize IndexedDB on app start
  useEffect(() => {
    initDatabase();
  }, []);

  return (
    <ErrorBoundary>
    <BrowserRouter>
      <Routes>
        {/* Public routes */}
        <Route path="/login" element={<Login />} />
        
        {/* Development/Test routes */}
        <Route path="/db-test" element={<DbTest />} />
        <Route path="/store-test" element={<StoreTest />} />
        <Route path="/socket-test" element={<SocketTest />} />
        
        {/* Protected routes */}
        <Route
          path="/lobby"
          element={
            <ProtectedRoute>
              <Lobby />
            </ProtectedRoute>
          }
        />
        <Route
          path="/quiz/:sessionCode"
          element={
            <ProtectedRoute>
              <Quiz />
            </ProtectedRoute>
          }
        />
        {/* Redirect bare /quiz to lobby */}
        <Route path="/quiz" element={<Navigate to="/lobby" replace />} />
        <Route
          path="/results"
          element={
            <ProtectedRoute>
              <Results />
            </ProtectedRoute>
          }
        />
        
        {/* Redirect root to lobby (will go to login if not authenticated) */}
        <Route path="/" element={<Navigate to="/lobby" replace />} />
        
        {/* 404 - redirect to lobby */}
        <Route path="*" element={<Navigate to="/lobby" replace />} />
      </Routes>
    </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;