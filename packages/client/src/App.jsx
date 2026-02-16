// packages/client/src/App.jsx
// Main React application component with routing

import { useEffect } from 'react';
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

// Protected Route wrapper component
function ProtectedRoute({ children }) {
  const { isAuthenticated, isLoading, restoreAuth, token } = useAuthStore();

  useEffect(() => {
    // Try to restore auth from IndexedDB on mount
    restoreAuth();
  }, [restoreAuth]);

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
  );
}

export default App;
