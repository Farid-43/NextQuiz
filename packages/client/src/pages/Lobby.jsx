// packages/client/src/pages/Lobby.jsx
// Session code entry page - where students join a quiz
// Step 16: Full integration with Zustand stores and Socket.io

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { disconnectSocket, joinSession } from '../services/socket';
import useAuthStore from '../stores/authStore';
import useConnectionStore from '../stores/connectionStore';
import useQuizStore from '../stores/quizStore';
import '../styles/Lobby.css';

function Lobby() {
  const navigate = useNavigate();
  const [sessionCode, setSessionCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [joining, setJoining] = useState(false);

  // Auth store
  const { user, isAuthenticated, token, logout } = useAuthStore();

  // Connection store
  const { isConnected, isReconnecting } = useConnectionStore();

  // Quiz store
  const { session, status, reset: resetQuiz } = useQuizStore();

  // Socket is initialized by ProtectedRoute in App.jsx
  // No need to initialize here

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login');
    }
  }, [isAuthenticated, navigate]);

  // Navigate to quiz when session becomes active
  useEffect(() => {
    if (['active', 'paused', 'kicked', 'submitted'].includes(status)) {
      const code = session?.sessionCode || session?.code || sessionCode;
      navigate(code ? `/quiz/${code}` : '/quiz/session');
    } else if (status === 'waiting' && session) {
      // Stay on lobby with waiting status
    }
  }, [status, session, sessionCode, navigate]);

  const handleCodeChange = (e) => {
    // Only allow alphanumeric, convert to uppercase
    const value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (value.length <= 6) {
      setSessionCode(value);
      setError('');
    }
  };

  const handleJoin = useCallback(async (e) => {
    e.preventDefault();

    if (sessionCode.length !== 6) {
      setError('Session code must be 6 characters');
      return;
    }

    if (!isConnected) {
      setError('Not connected to server. Please wait...');
      return;
    }

    setJoining(true);
    setError('');

    try {
      await joinSession(sessionCode);
      // Navigation is handled by useEffect watching status
    } catch (err) {
      console.error('Join error:', err);
      setError(err.message || 'Failed to join session');
      setJoining(false);
    }
  }, [sessionCode, isConnected]);

  const handleLogout = async () => {
    disconnectSocket();
    await resetQuiz();
    await logout();
    navigate('/login');
  };

  const handleLeaveSession = async () => {
    await resetQuiz();
    setJoining(false);
  };

  if (!isAuthenticated) {
    return <div className="loading">Checking authentication...</div>;
  }

  return (
    <div className="lobby-page">
      <header className="lobby-header">
        <h1>🎯 NextQuiz</h1>
        <div className="user-info">
          <span className={`connection-dot ${isConnected ? 'connected' : 'disconnected'}`}></span>
          <span className="user-roll user-identity">🎫 Roll: {user?.roll_number || 'N/A'}</span>
          <span className="user-name user-identity">👤 {user?.name}</span>
          <button onClick={handleLogout} className="logout-btn">
            Logout
          </button>
        </div>
      </header>

      <main className="lobby-main">
        {/* Waiting for quiz to start */}
        {status === 'waiting' && session ? (
          <div className="lobby-card waiting-card">
            <h2>⏳ Waiting for Quiz to Start</h2>
            <p className="quiz-title">{session.quizTitle || session.title || 'Quiz'}</p>
            <p className="session-code-display">
              Session Code: <strong>{session.sessionCode || session.code}</strong>
            </p>
            <div className="waiting-animation">
              <div className="dot"></div>
              <div className="dot"></div>
              <div className="dot"></div>
            </div>
            <p className="waiting-message">Your teacher will start the quiz soon...</p>
            <button onClick={handleLeaveSession} className="leave-btn">
              Leave Session
            </button>
          </div>
        ) : (
          /* Join session form */
          <div className="lobby-card">
            <h2>Join a Quiz</h2>
            <p>Enter the session code provided by your teacher</p>

            {/* Connection status indicator */}
            <div className={`lobby-connection-status ${isConnected ? 'connected' : 'disconnected'}`}>
              {isReconnecting ? (
                <>🔄 Reconnecting...</>
              ) : isConnected ? (
                <>🟢 Connected to server</>
              ) : (
                <>🔴 Connecting to server...</>
              )}
            </div>

            <form onSubmit={handleJoin} className="code-form">
              <div className="code-input-container">
                <input
                  type="text"
                  value={sessionCode}
                  onChange={handleCodeChange}
                  placeholder="XXXXXX"
                  className="code-input"
                  maxLength={6}
                  autoFocus
                  disabled={joining}
                />
              </div>

              {error && <div className="error-message">{error}</div>}

              <button
                type="submit"
                className="join-btn"
                disabled={!isConnected || joining || sessionCode.length !== 6}
              >
                {joining ? 'Joining...' : 'Join Quiz'}
              </button>
            </form>
          </div>
        )}

        <div className="lobby-info">
          <h3>📋 Instructions</h3>
          <ul>
            <li>Ask your teacher for the 6-character session code</li>
            <li>Your progress is saved automatically</li>
            <li>If you lose connection, your answers are safe</li>
            <li>You can resume from where you left off</li>
          </ul>
        </div>
      </main>

      <footer className="lobby-footer">
        <p>NextQuiz-Never loses your progress</p>
      </footer>
    </div>
  );
}

export default Lobby;
