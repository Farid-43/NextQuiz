// packages/client/src/pages/StoreTest.jsx
// Test page for Zustand stores - Step 14
// Navigate to /store-test to use this page

import { useState } from 'react';
import { Link } from 'react-router-dom';
import useAuthStore, { useIsAuthenticated, useUser } from '../stores/authStore.js';
import useConnectionStore, { useIsConnected, useIsOnline } from '../stores/connectionStore.js';
import useQuizStore, { useQuizProgress, useQuizStatus } from '../stores/quizStore.js';

export default function StoreTest() {
  const [testResults, setTestResults] = useState([]);
  const [status, setStatus] = useState('Ready to test');

  // Auth Store
  const authStore = useAuthStore();
  const user = useUser();
  const isAuthenticated = useIsAuthenticated();

  // Quiz Store
  const quizStore = useQuizStore();
  const quizStatus = useQuizStatus();
  const progress = useQuizProgress();

  // Connection Store
  const connectionStore = useConnectionStore();
  const isOnline = useIsOnline();
  const isConnected = useIsConnected();

  const addResult = (name, passed, message = '') => {
    setTestResults(prev => [...prev, { name, passed, message }]);
  };

  const clearResults = () => {
    setTestResults([]);
    setStatus('Ready to test');
  };

  // ============================================
  // Auth Store Tests
  // ============================================

  const testAuthStore = async () => {
    setStatus('🔄 Testing Auth Store...');
    setTestResults([]);

    try {
      // Test 1: Login
      const testUser = { 
        id: 'test-123', 
        email: 'test@example.com', 
        name: 'Test User',
        role: 'student' 
      };
      const testToken = 'test-jwt-token-xyz';
      
      await authStore.login(testUser, testToken);
      
      const currentState = useAuthStore.getState();
      if (currentState.isAuthenticated && currentState.user?.email === testUser.email) {
        addResult('Auth: Login', true, 'User logged in successfully');
      } else {
        addResult('Auth: Login', false, 'State not updated correctly');
      }

      // Test 2: Check token stored
      if (currentState.token === testToken) {
        addResult('Auth: Token Storage', true, 'Token stored correctly');
      } else {
        addResult('Auth: Token Storage', false, 'Token mismatch');
      }

      // Test 3: Restore auth
      // Simulate app restart by restoring
      await authStore.restoreAuth();
      const restoredState = useAuthStore.getState();
      
      if (restoredState.isAuthenticated) {
        addResult('Auth: Restore', true, 'Auth restored from IndexedDB');
      } else {
        addResult('Auth: Restore', false, 'Failed to restore auth');
      }

      // Test 4: Logout
      await authStore.logout();
      const afterLogout = useAuthStore.getState();
      
      if (!afterLogout.isAuthenticated && !afterLogout.user) {
        addResult('Auth: Logout', true, 'User logged out successfully');
      } else {
        addResult('Auth: Logout', false, 'State not cleared');
      }

      setStatus('✅ Auth Store tests complete');
    } catch (error) {
      addResult('Auth: Error', false, error.message);
      setStatus('❌ Auth Store tests failed');
    }
  };

  // ============================================
  // Quiz Store Tests
  // ============================================

  const testQuizStore = async () => {
    setStatus('🔄 Testing Quiz Store...');
    setTestResults([]);

    try {
      // Reset first
      await quizStore.reset();

      // Test 1: Set session
      const testSession = {
        id: 'session-123',
        code: 'ABC123',
        quizTitle: 'Test Quiz',
      };
      await quizStore.setSession(testSession);
      
      let state = useQuizStore.getState();
      if (state.sessionCode === 'ABC123' && state.status === 'waiting') {
        addResult('Quiz: Set Session', true, 'Session set correctly');
      } else {
        addResult('Quiz: Set Session', false, `Got: ${state.sessionCode}, status: ${state.status}`);
      }

      // Test 2: Set questions
      const testQuestions = [
        { id: 'q1', text: 'Question 1', options: ['A', 'B', 'C', 'D'] },
        { id: 'q2', text: 'Question 2', options: ['A', 'B', 'C', 'D'] },
        { id: 'q3', text: 'Question 3', options: ['A', 'B', 'C', 'D'] },
      ];
      await quizStore.setQuestions(testQuestions);
      
      state = useQuizStore.getState();
      if (state.questions.length === 3) {
        addResult('Quiz: Set Questions', true, '3 questions loaded');
      } else {
        addResult('Quiz: Set Questions', false, `Expected 3, got ${state.questions.length}`);
      }

      // Test 3: Submit answer (online)
      await quizStore.submitAnswer('q1', 'A', true);
      state = useQuizStore.getState();
      
      if (state.answers['q1']?.answer === 'A' && state.answers['q1']?.synced === true) {
        addResult('Quiz: Submit Answer (Online)', true, 'Answer saved and marked synced');
      } else {
        addResult('Quiz: Submit Answer (Online)', false, 'Answer not saved correctly');
      }

      // Test 4: Submit answer (offline)
      await quizStore.submitAnswer('q2', 'B', false);
      state = useQuizStore.getState();
      
      if (state.answers['q2']?.answer === 'B' && state.answers['q2']?.synced === false) {
        addResult('Quiz: Submit Answer (Offline)', true, 'Answer queued for sync');
      } else {
        addResult('Quiz: Submit Answer (Offline)', false, 'Answer not queued correctly');
      }

      // Test 5: Navigation
      await quizStore.nextQuestion();
      state = useQuizStore.getState();
      if (state.currentIndex === 1) {
        addResult('Quiz: Next Question', true, 'Navigated to question 2');
      } else {
        addResult('Quiz: Next Question', false, `Expected index 1, got ${state.currentIndex}`);
      }

      await quizStore.prevQuestion();
      state = useQuizStore.getState();
      if (state.currentIndex === 0) {
        addResult('Quiz: Prev Question', true, 'Navigated back to question 1');
      } else {
        addResult('Quiz: Prev Question', false, `Expected index 0, got ${state.currentIndex}`);
      }

      // Test 6: Start quiz
      await quizStore.startQuiz(Date.now(), 300);
      state = useQuizStore.getState();
      if (state.status === 'active' && state.timeLimit === 300) {
        addResult('Quiz: Start', true, 'Quiz started with 5 min timer');
      } else {
        addResult('Quiz: Start', false, `Status: ${state.status}, timeLimit: ${state.timeLimit}`);
      }

      // Test 7: Pause/Resume
      await quizStore.pauseQuiz();
      state = useQuizStore.getState();
      if (state.status === 'paused') {
        addResult('Quiz: Pause', true, 'Quiz paused');
      } else {
        addResult('Quiz: Pause', false, `Expected paused, got ${state.status}`);
      }

      await quizStore.resumeQuiz(250);
      state = useQuizStore.getState();
      if (state.status === 'active' && state.timeRemaining === 250) {
        addResult('Quiz: Resume', true, 'Quiz resumed with 250s remaining');
      } else {
        addResult('Quiz: Resume', false, `Status: ${state.status}, time: ${state.timeRemaining}`);
      }

      // Test 8: Crash Recovery
      // Save state then restore
      await quizStore.saveStateLocally();
      await quizStore.reset();
      
      const restored = await quizStore.restoreFromLocal();
      state = useQuizStore.getState();
      
      if (restored && state.isRecovered && state.questions.length === 3) {
        addResult('Quiz: Crash Recovery', true, 'State restored from IndexedDB');
      } else {
        addResult('Quiz: Crash Recovery', false, 'Failed to restore state');
      }

      // Cleanup
      await quizStore.reset();
      
      setStatus('✅ Quiz Store tests complete');
    } catch (error) {
      addResult('Quiz: Error', false, error.message);
      setStatus('❌ Quiz Store tests failed');
    }
  };

  // ============================================
  // Connection Store Tests
  // ============================================

  const testConnectionStore = () => {
    setStatus('🔄 Testing Connection Store...');
    setTestResults([]);

    try {
      // Test 1: Initial online status
      const initialOnline = navigator.onLine;
      const storeOnline = useConnectionStore.getState().isOnline;
      
      if (storeOnline === initialOnline) {
        addResult('Connection: Initial Online', true, `Online: ${storeOnline}`);
      } else {
        addResult('Connection: Initial Online', false, `Expected ${initialOnline}, got ${storeOnline}`);
      }

      // Test 2: Set connected
      connectionStore.setConnected(true);
      let state = useConnectionStore.getState();
      if (state.isConnected) {
        addResult('Connection: Set Connected', true, 'Socket marked as connected');
      } else {
        addResult('Connection: Set Connected', false, 'Failed to set connected');
      }

      // Test 3: Set reconnecting
      connectionStore.setReconnecting(true);
      state = useConnectionStore.getState();
      if (state.isReconnecting && state.reconnectAttempts === 1) {
        addResult('Connection: Reconnecting', true, 'Reconnect attempt tracked');
      } else {
        addResult('Connection: Reconnecting', false, `Attempts: ${state.reconnectAttempts}`);
      }

      // Test 4: Status text
      const statusText = connectionStore.getStatusText();
      if (statusText.includes('Reconnecting')) {
        addResult('Connection: Status Text', true, statusText);
      } else {
        addResult('Connection: Status Text', false, statusText);
      }

      // Test 5: Latency
      connectionStore.setLatency(25);
      state = useConnectionStore.getState();
      if (state.latency === 25) {
        addResult('Connection: Latency', true, '25ms latency recorded');
      } else {
        addResult('Connection: Latency', false, `Got ${state.latency}`);
      }

      // Test 6: Reset
      connectionStore.reset();
      state = useConnectionStore.getState();
      if (!state.isConnected && state.reconnectAttempts === 0) {
        addResult('Connection: Reset', true, 'Store reset successfully');
      } else {
        addResult('Connection: Reset', false, 'Reset incomplete');
      }

      setStatus('✅ Connection Store tests complete');
    } catch (error) {
      addResult('Connection: Error', false, error.message);
      setStatus('❌ Connection Store tests failed');
    }
  };

  // ============================================
  // Run All Tests
  // ============================================

  const runAllTests = async () => {
    clearResults();
    await testAuthStore();
    await testQuizStore();
    testConnectionStore();
  };

  // ============================================
  // Render
  // ============================================

  const passedCount = testResults.filter(r => r.passed).length;
  const failedCount = testResults.filter(r => !r.passed).length;

  return (
    <div style={{ padding: '20px', maxWidth: '800px', margin: '0 auto', fontFamily: 'system-ui' }}>
      <h1>🏪 Zustand Store Tests</h1>
      <p style={{ color: '#666' }}>Step 14: Test all Zustand stores and their IndexedDB integration</p>
      
      {/* Status */}
      <div style={{ 
        padding: '12px', 
        background: '#f0f9ff', 
        borderRadius: '8px',
        marginBottom: '20px'
      }}>
        <strong>Status:</strong> {status}
      </div>

      {/* Current State Display */}
      <div style={{ 
        background: '#f5f5f5', 
        padding: '15px', 
        borderRadius: '8px',
        marginBottom: '20px',
        fontSize: '14px'
      }}>
        <h3 style={{ margin: '0 0 10px 0' }}>📊 Current Store State</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '15px' }}>
          <div>
            <strong>Auth:</strong><br />
            User: {user?.email || 'None'}<br />
            Authenticated: {isAuthenticated ? '✅' : '❌'}
          </div>
          <div>
            <strong>Quiz:</strong><br />
            Status: {quizStatus}<br />
            Progress: {progress.answered}/{progress.total}
          </div>
          <div>
            <strong>Connection:</strong><br />
            Online: {isOnline ? '✅' : '❌'}<br />
            Socket: {isConnected ? '✅' : '❌'}
          </div>
        </div>
      </div>

      {/* Test Buttons */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '20px' }}>
        <button
          onClick={runAllTests}
          style={{
            padding: '12px 24px',
            background: '#22c55e',
            color: 'white',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
            fontWeight: 'bold',
          }}
        >
          ▶️ Run All Tests
        </button>
        <button
          onClick={testAuthStore}
          style={{
            padding: '12px 24px',
            background: '#3b82f6',
            color: 'white',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
          }}
        >
          🔐 Test Auth Store
        </button>
        <button
          onClick={testQuizStore}
          style={{
            padding: '12px 24px',
            background: '#8b5cf6',
            color: 'white',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
          }}
        >
          📝 Test Quiz Store
        </button>
        <button
          onClick={testConnectionStore}
          style={{
            padding: '12px 24px',
            background: '#f59e0b',
            color: 'white',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
          }}
        >
          🌐 Test Connection Store
        </button>
        <button
          onClick={clearResults}
          style={{
            padding: '12px 24px',
            background: '#6b7280',
            color: 'white',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
          }}
        >
          🗑️ Clear Results
        </button>
      </div>

      {/* Results */}
      {testResults.length > 0 && (
        <div>
          <h2>Test Results ({passedCount} passed, {failedCount} failed)</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {testResults.map((result, i) => (
              <div
                key={i}
                style={{
                  padding: '12px',
                  background: result.passed ? '#dcfce7' : '#fee2e2',
                  borderLeft: `4px solid ${result.passed ? '#22c55e' : '#ef4444'}`,
                  borderRadius: '0 8px 8px 0',
                }}
              >
                <span style={{ marginRight: '8px' }}>
                  {result.passed ? '✅' : '❌'}
                </span>
                <strong>{result.name}</strong>
                {result.message && (
                  <span style={{ color: '#666', marginLeft: '10px' }}>
                    {result.message}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Navigation */}
      <div style={{ marginTop: '30px', paddingTop: '20px', borderTop: '1px solid #eee' }}>
        <Link to="/" style={{ color: '#3b82f6', textDecoration: 'none' }}>
          ← Back to App
        </Link>
        {' | '}
        <Link to="/db-test" style={{ color: '#3b82f6', textDecoration: 'none' }}>
          IndexedDB Tests →
        </Link>
      </div>
    </div>
  );
}
