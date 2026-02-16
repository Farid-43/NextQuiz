// packages/client/src/pages/SocketTest.jsx
// Test page for Socket.io Client Service - Step 15
// Navigate to /socket-test to use this page

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPendingActionsCount } from '../db/index.js';
import {
    disconnectSocket,
    finishQuiz,
    getSocket,
    initSocket,
    isSocketConnected,
    joinSession,
    navigateToQuestion,
    submitAnswer,
    syncPendingActions
} from '../services/socket.js';
import useAuthStore from '../stores/authStore.js';
import useConnectionStore, { useIsConnected, useIsOnline } from '../stores/connectionStore.js';
import useQuizStore from '../stores/quizStore.js';

export default function SocketTest() {
  const [logs, setLogs] = useState([]);
  const [sessionCode, setSessionCode] = useState('');
  const [pendingCount, setPendingCount] = useState(0);
  const [testAnswer, setTestAnswer] = useState('A');

  // Store states
  const authStore = useAuthStore();
  const quizStore = useQuizStore();
  const connectionStore = useConnectionStore();
  const isOnline = useIsOnline();
  const isConnected = useIsConnected();

  // Add log entry
  const log = (message, type = 'info') => {
    const timestamp = new Date().toLocaleTimeString();
    setLogs(prev => [...prev, { timestamp, message, type }]);
  };

  // Update pending count periodically
  useEffect(() => {
    const updatePending = async () => {
      const count = await getPendingActionsCount();
      setPendingCount(count);
    };
    updatePending();
    const interval = setInterval(updatePending, 2000);
    return () => clearInterval(interval);
  }, []);

  // ============================================
  // Socket Actions
  // ============================================

  const handleInitSocket = () => {
    log('Initializing socket...', 'action');
    
    if (!authStore.token) {
      log('⚠️ No auth token! Please login first or create test auth.', 'error');
      return;
    }

    const socket = initSocket();
    if (socket) {
      log('✅ Socket initialized', 'success');
      
      // Add temporary event listeners for testing
      socket.on('connect', () => log('🟢 Connected!', 'success'));
      socket.on('disconnect', (r) => log(`🔴 Disconnected: ${r}`, 'warning'));
      socket.on('error', (e) => log(`❌ Error: ${e.message}`, 'error'));
    } else {
      log('❌ Failed to initialize socket', 'error');
    }
  };

  const handleDisconnect = () => {
    log('Disconnecting socket...', 'action');
    disconnectSocket();
    log('✅ Socket disconnected', 'success');
  };

  const handleCheckConnection = () => {
    const connected = isSocketConnected();
    const socket = getSocket();
    log(`Socket connected: ${connected}`, connected ? 'success' : 'warning');
    if (socket) {
      log(`Socket ID: ${socket.id || 'N/A'}`, 'info');
    }
  };

  const handleCreateTestAuth = async () => {
    log('Creating test auth...', 'action');
    const testUser = {
      id: `test-${Date.now()}`,
      email: 'sockettest@test.com',
      name: 'Socket Tester',
      role: 'student',
    };
    const testToken = `test-token-${Date.now()}`;
    
    await authStore.login(testUser, testToken);
    log('✅ Test auth created', 'success');
  };

  const handleJoinSession = async () => {
    if (!sessionCode) {
      log('⚠️ Enter a session code first', 'warning');
      return;
    }

    log(`Joining session ${sessionCode}...`, 'action');
    
    try {
      const result = await joinSession(sessionCode);
      log(`✅ Joined session: ${result.session?.quiz_title}`, 'success');
      log(`Questions: ${result.questions?.length || 0}`, 'info');
      log(`Status: ${result.session?.status}`, 'info');
    } catch (error) {
      log(`❌ Failed to join: ${error.message}`, 'error');
    }
  };

  const handleSubmitAnswer = async () => {
    const currentQuestion = quizStore.questions[quizStore.currentIndex];
    if (!currentQuestion) {
      log('⚠️ No current question - join a session first', 'warning');
      return;
    }

    log(`Submitting answer: ${testAnswer} for Q${quizStore.currentIndex + 1}...`, 'action');
    
    try {
      const result = await submitAnswer(currentQuestion.id, testAnswer);
      if (result.queued) {
        log('📤 Answer queued (offline)', 'warning');
      } else {
        log('✅ Answer submitted and synced', 'success');
      }
    } catch (error) {
      log(`❌ Submit failed: ${error.message}`, 'error');
    }
  };

  const handleNavigate = async (direction) => {
    const newIndex = direction === 'next' 
      ? quizStore.currentIndex + 1 
      : quizStore.currentIndex - 1;
    
    if (newIndex < 0 || newIndex >= quizStore.questions.length) {
      log('⚠️ Cannot navigate beyond quiz bounds', 'warning');
      return;
    }

    log(`Navigating to question ${newIndex + 1}...`, 'action');
    await navigateToQuestion(newIndex);
    log(`✅ Now on question ${newIndex + 1}`, 'success');
  };

  const handleFinishQuiz = async () => {
    log('Finishing quiz...', 'action');
    
    try {
      const result = await finishQuiz();
      log('✅ Quiz finished!', 'success');
      log(`Score: ${result.score}%`, 'info');
      log(`Correct: ${result.correct}/${result.total}`, 'info');
    } catch (error) {
      log(`❌ Failed to finish: ${error.message}`, 'error');
    }
  };

  const handleSyncPending = async () => {
    log('Syncing pending actions...', 'action');
    
    try {
      const result = await syncPendingActions();
      log(`✅ Synced: ${result.synced}, Failed: ${result.failed}`, 'success');
      
      const count = await getPendingActionsCount();
      setPendingCount(count);
    } catch (error) {
      log(`❌ Sync failed: ${error.message}`, 'error');
    }
  };

  const handleClearLogs = () => {
    setLogs([]);
  };

  // ============================================
  // Render
  // ============================================

  return (
    <div style={{ padding: '20px', maxWidth: '900px', margin: '0 auto', fontFamily: 'system-ui' }}>
      <h1>🔌 Socket.io Client Test</h1>
      <p style={{ color: '#666' }}>Step 15: Test real-time communication with the server</p>

      {/* Connection Status */}
      <div style={{ 
        padding: '15px', 
        background: isConnected ? '#dcfce7' : isOnline ? '#fef3c7' : '#fee2e2',
        borderRadius: '8px',
        marginBottom: '20px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}>
        <div>
          <strong>Connection Status:</strong>
          <span style={{ marginLeft: '10px' }}>
            {isConnected ? '🟢 Connected' : isOnline ? '🟡 Disconnected' : '🔴 Offline'}
          </span>
          <span style={{ marginLeft: '20px', color: '#666' }}>
            Latency: {connectionStore.latency ? `${connectionStore.latency}ms` : 'N/A'}
          </span>
        </div>
        <div>
          <span style={{ 
            background: pendingCount > 0 ? '#f59e0b' : '#22c55e',
            color: 'white',
            padding: '4px 12px',
            borderRadius: '12px',
            fontSize: '14px',
          }}>
            {pendingCount} pending actions
          </span>
        </div>
      </div>

      {/* Current State Display */}
      <div style={{ 
        background: '#f5f5f5', 
        padding: '15px', 
        borderRadius: '8px',
        marginBottom: '20px',
        fontSize: '14px'
      }}>
        <h3 style={{ margin: '0 0 10px 0' }}>📊 Current State</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '15px' }}>
          <div>
            <strong>Auth:</strong><br />
            User: {authStore.user?.email || 'None'}<br />
            Token: {authStore.token ? '✅ Present' : '❌ None'}
          </div>
          <div>
            <strong>Quiz:</strong><br />
            Session: {quizStore.sessionCode || 'None'}<br />
            Status: {quizStore.status}<br />
            Question: {quizStore.currentIndex + 1}/{quizStore.questions.length || 0}
          </div>
          <div>
            <strong>Answers:</strong><br />
            Total: {Object.keys(quizStore.answers).length}<br />
            Unsynced: {quizStore.getUnsyncedCount ? quizStore.getUnsyncedCount() : 0}
          </div>
        </div>
      </div>

      {/* Actions */}
      <div style={{ marginBottom: '20px' }}>
        <h3>🔧 Socket Actions</h3>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '15px' }}>
          <button onClick={handleCreateTestAuth} style={btnStyle('#6b7280')}>
            👤 Create Test Auth
          </button>
          <button onClick={handleInitSocket} style={btnStyle('#3b82f6')}>
            🔌 Init Socket
          </button>
          <button onClick={handleCheckConnection} style={btnStyle('#8b5cf6')}>
            🔍 Check Connection
          </button>
          <button onClick={handleDisconnect} style={btnStyle('#ef4444')}>
            ❌ Disconnect
          </button>
          <button onClick={handleSyncPending} style={btnStyle('#f59e0b')}>
            📤 Sync Pending ({pendingCount})
          </button>
        </div>

        <h3>📚 Quiz Actions</h3>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '15px' }}>
          <input
            type="text"
            placeholder="Session Code (e.g., ABC123)"
            value={sessionCode}
            onChange={(e) => setSessionCode(e.target.value.toUpperCase())}
            style={{
              padding: '10px',
              border: '1px solid #ccc',
              borderRadius: '6px',
              width: '180px',
              textTransform: 'uppercase',
            }}
          />
          <button onClick={handleJoinSession} style={btnStyle('#22c55e')}>
            🚪 Join Session
          </button>
        </div>
        
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button onClick={() => handleNavigate('prev')} style={btnStyle('#6b7280')}>
            ⬅️ Prev
          </button>
          <button onClick={() => handleNavigate('next')} style={btnStyle('#6b7280')}>
            ➡️ Next
          </button>
          <select 
            value={testAnswer} 
            onChange={(e) => setTestAnswer(e.target.value)}
            style={{ padding: '10px', borderRadius: '6px', border: '1px solid #ccc' }}
          >
            <option value="A">Answer A</option>
            <option value="B">Answer B</option>
            <option value="C">Answer C</option>
            <option value="D">Answer D</option>
          </select>
          <button onClick={handleSubmitAnswer} style={btnStyle('#8b5cf6')}>
            ✅ Submit Answer
          </button>
          <button onClick={handleFinishQuiz} style={btnStyle('#22c55e')}>
            🏁 Finish Quiz
          </button>
        </div>
      </div>

      {/* Logs */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3>📋 Event Log</h3>
          <button onClick={handleClearLogs} style={btnStyle('#6b7280', true)}>
            Clear
          </button>
        </div>
        <div style={{ 
          background: '#1e1e1e', 
          color: '#fff', 
          padding: '15px', 
          borderRadius: '8px',
          height: '300px',
          overflowY: 'auto',
          fontFamily: 'monospace',
          fontSize: '13px',
        }}>
          {logs.length === 0 ? (
            <div style={{ color: '#666' }}>No events yet. Initialize socket to begin.</div>
          ) : (
            logs.map((entry, i) => (
              <div key={i} style={{ 
                marginBottom: '4px',
                color: entry.type === 'error' ? '#ef4444' 
                     : entry.type === 'success' ? '#22c55e'
                     : entry.type === 'warning' ? '#f59e0b'
                     : entry.type === 'action' ? '#3b82f6'
                     : '#a0a0a0'
              }}>
                <span style={{ color: '#666' }}>[{entry.timestamp}]</span> {entry.message}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Navigation */}
      <div style={{ marginTop: '30px', paddingTop: '20px', borderTop: '1px solid #eee' }}>
        <Link to="/" style={{ color: '#3b82f6', textDecoration: 'none' }}>
          ← Back to App
        </Link>
        {' | '}
        <Link to="/store-test" style={{ color: '#3b82f6', textDecoration: 'none' }}>
          Store Tests
        </Link>
        {' | '}
        <Link to="/db-test" style={{ color: '#3b82f6', textDecoration: 'none' }}>
          IndexedDB Tests
        </Link>
      </div>

      {/* Instructions */}
      <div style={{ 
        marginTop: '20px', 
        padding: '15px', 
        background: '#f0f9ff', 
        borderRadius: '8px',
        fontSize: '14px',
      }}>
        <h4 style={{ margin: '0 0 10px 0' }}>📖 How to Test</h4>
        <ol style={{ margin: 0, paddingLeft: '20px' }}>
          <li><strong>Create Test Auth</strong> - Creates fake auth for testing (or use real login)</li>
          <li><strong>Init Socket</strong> - Connect to the server (requires auth token)</li>
          <li><strong>Join Session</strong> - Enter a session code from the teacher app</li>
          <li><strong>Submit Answer</strong> - Test answer submission (works offline too!)</li>
          <li><strong>Disconnect & Reconnect</strong> - Test offline queuing and sync</li>
        </ol>
        <p style={{ margin: '10px 0 0 0', color: '#666' }}>
          <strong>Note:</strong> For full testing, start the server with <code>npm run dev:server</code> 
          and have a teacher create a quiz session.
        </p>
      </div>
    </div>
  );
}

// Button style helper
function btnStyle(color, small = false) {
  return {
    padding: small ? '6px 12px' : '10px 18px',
    background: color,
    color: 'white',
    border: 'none',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: small ? '12px' : '14px',
  };
}
