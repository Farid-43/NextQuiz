// packages/client/src/pages/DbTest.jsx
// Test page for IndexedDB functionality - Step 13 verification

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    clearAllData,
    clearAllPendingActions,
    clearAuth,
    clearQuizState,
    getAuth,
    getDebugState,
    getPendingActions,
    getPendingActionsCount,
    getQuizState,
    initDatabase,
    processPendingActions,
    queueAction,
    saveAnswer,
    saveAuth,
    saveCurrentIndex,
    saveQuizState,
} from '../db';

function DbTest() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('');
  const [dbState, setDbState] = useState(null);
  const [testResults, setTestResults] = useState([]);

  const addResult = (test, passed, message = '') => {
    setTestResults(prev => [...prev, { test, passed, message }]);
  };

  const clearResults = () => {
    setTestResults([]);
  };

  // Initialize database on mount
  useEffect(() => {
    initDatabase().then(success => {
      if (success) {
        setStatus('✅ IndexedDB initialized');
        refreshState();
      } else {
        setStatus('❌ Failed to initialize IndexedDB');
      }
    });
  }, []);

  const refreshState = async () => {
    const state = await getDebugState();
    setDbState(state);
  };

  // Test 1: Authentication
  const testAuth = async () => {
    setStatus('Testing authentication...');
    try {
      // Save auth
      await saveAuth(
        { id: 'test-user-1', email: 'test@example.com', name: 'Test User', role: 'student' },
        'test-token-12345'
      );
      
      // Retrieve auth
      const auth = await getAuth();
      
      if (auth && auth.email === 'test@example.com' && auth.token === 'test-token-12345') {
        addResult('Auth: Save & Retrieve', true, 'Auth saved and retrieved correctly');
      } else {
        addResult('Auth: Save & Retrieve', false, 'Auth data mismatch');
      }
      
      // Clear auth
      await clearAuth();
      const clearedAuth = await getAuth();
      
      if (!clearedAuth) {
        addResult('Auth: Clear', true, 'Auth cleared successfully');
      } else {
        addResult('Auth: Clear', false, 'Auth not cleared');
      }
      
      await refreshState();
      setStatus('✅ Auth tests complete');
    } catch (error) {
      addResult('Auth', false, error.message);
      setStatus('❌ Auth tests failed');
    }
  };

  // Test 2: Quiz State
  const testQuizState = async () => {
    setStatus('Testing quiz state...');
    try {
      // Save quiz state
      const mockState = {
        sessionId: 'session-123',
        sessionCode: 'ABC123',
        quizTitle: 'Test Quiz',
        questions: [
          { id: 'q1', text: 'Question 1?', type: 'multiple_choice' },
          { id: 'q2', text: 'Question 2?', type: 'true_false' },
          { id: 'q3', text: 'Question 3?', type: 'multiple_choice' },
        ],
        questionOrder: ['q2', 'q1', 'q3'], // Shuffled
        currentIndex: 0,
        answers: {},
        status: 'active',
        startedAt: Date.now(),
        timeLimit: 30,
      };
      
      await saveQuizState(mockState);
      const retrieved = await getQuizState();
      
      if (retrieved && retrieved.sessionCode === 'ABC123' && retrieved.questions.length === 3) {
        addResult('QuizState: Save & Retrieve', true, 'Quiz state saved correctly');
      } else {
        addResult('QuizState: Save & Retrieve', false, 'Quiz state mismatch');
      }
      
      // Test saving an answer
      await saveAnswer('q1', 'B');
      const afterAnswer = await getQuizState();
      
      if (afterAnswer.answers['q1']?.answer === 'B') {
        addResult('QuizState: Save Answer', true, 'Answer saved to quiz state');
      } else {
        addResult('QuizState: Save Answer', false, 'Answer not saved correctly');
      }
      
      // Test updating current index
      await saveCurrentIndex(2);
      const afterNav = await getQuizState();
      
      if (afterNav.currentIndex === 2) {
        addResult('QuizState: Update Index', true, 'Current index updated');
      } else {
        addResult('QuizState: Update Index', false, 'Index not updated');
      }
      
      // Clear quiz state
      await clearQuizState();
      const cleared = await getQuizState();
      
      if (!cleared) {
        addResult('QuizState: Clear', true, 'Quiz state cleared');
      } else {
        addResult('QuizState: Clear', false, 'Quiz state not cleared');
      }
      
      await refreshState();
      setStatus('✅ Quiz state tests complete');
    } catch (error) {
      addResult('QuizState', false, error.message);
      setStatus('❌ Quiz state tests failed');
    }
  };

  // Test 3: Pending Actions Queue
  const testPendingActions = async () => {
    setStatus('Testing pending actions queue...');
    try {
      // Clear first
      await clearAllPendingActions();
      
      // Queue some actions
      await queueAction('submit-answer', { questionId: 'q1', answer: 'A' });
      await queueAction('submit-answer', { questionId: 'q2', answer: 'true' });
      await queueAction('navigate', { questionIndex: 2 });
      
      const pending = await getPendingActions();
      const count = await getPendingActionsCount();
      
      if (pending.length === 3 && count === 3) {
        addResult('PendingActions: Queue', true, `3 actions queued`);
      } else {
        addResult('PendingActions: Queue', false, `Expected 3, got ${pending.length}`);
      }
      
      // Test order (should be by timestamp)
      if (pending[0].type === 'submit-answer' && pending[2].type === 'navigate') {
        addResult('PendingActions: Order', true, 'Actions ordered by timestamp');
      } else {
        addResult('PendingActions: Order', false, 'Actions not ordered correctly');
      }
      
      // Test processing with mock sender
      const mockSend = async (type, payload) => {
        // Simulate success
        return { success: true };
      };
      
      const result = await processPendingActions(mockSend);
      
      if (result.synced === 3 && result.failed === 0) {
        addResult('PendingActions: Process', true, 'All actions processed');
      } else {
        addResult('PendingActions: Process', false, `Synced: ${result.synced}, Failed: ${result.failed}`);
      }
      
      // Verify queue is empty after sync
      const remaining = await getPendingActionsCount();
      if (remaining === 0) {
        addResult('PendingActions: Cleanup', true, 'Queue cleaned after sync');
      } else {
        addResult('PendingActions: Cleanup', false, `${remaining} actions remaining`);
      }
      
      await refreshState();
      setStatus('✅ Pending actions tests complete');
    } catch (error) {
      addResult('PendingActions', false, error.message);
      setStatus('❌ Pending actions tests failed');
    }
  };

  // Test 4: Crash Recovery Simulation
  const testCrashRecovery = async () => {
    setStatus('Testing crash recovery...');
    try {
      // Save a quiz state simulating mid-quiz
      const mockState = {
        sessionId: 'session-recovery',
        sessionCode: 'REC123',
        quizTitle: 'Recovery Test Quiz',
        questions: [
          { id: 'q1', text: 'Q1?' },
          { id: 'q2', text: 'Q2?' },
          { id: 'q3', text: 'Q3?' },
          { id: 'q4', text: 'Q4?' },
        ],
        questionOrder: ['q3', 'q1', 'q4', 'q2'],
        currentIndex: 2, // On question 3
        answers: {
          'q3': { answer: 'A', timestamp: Date.now() - 60000, synced: true },
          'q1': { answer: 'B', timestamp: Date.now() - 30000, synced: true },
          'q4': { answer: 'C', timestamp: Date.now(), synced: false }, // Unsynced!
        },
        status: 'active',
        startedAt: Date.now() - 120000,
        timeLimit: 10,
      };
      
      await saveQuizState(mockState);
      
      // Simulate "crash" by just retrieving state
      const recovered = await getQuizState();
      
      // Verify recovery
      const checks = [
        recovered.sessionCode === 'REC123',
        recovered.currentIndex === 2,
        Object.keys(recovered.answers).length === 3,
        recovered.answers['q4'].synced === false, // Unsynced answer preserved
        recovered.questionOrder[0] === 'q3', // Order preserved
      ];
      
      const allPassed = checks.every(c => c);
      
      if (allPassed) {
        addResult('CrashRecovery: State Preserved', true, 'All state recovered correctly');
        addResult('CrashRecovery: Answers Preserved', true, '3 answers recovered, 1 unsynced');
        addResult('CrashRecovery: Order Preserved', true, 'Question order maintained');
      } else {
        addResult('CrashRecovery', false, 'Some recovery checks failed');
      }
      
      await clearQuizState();
      await refreshState();
      setStatus('✅ Crash recovery tests complete');
    } catch (error) {
      addResult('CrashRecovery', false, error.message);
      setStatus('❌ Crash recovery tests failed');
    }
  };

  // Run all tests
  const runAllTests = async () => {
    clearResults();
    await testAuth();
    await testQuizState();
    await testPendingActions();
    await testCrashRecovery();
    setStatus('🎉 All tests complete!');
  };

  // Clear all data
  const handleClearAll = async () => {
    await clearAllData();
    await refreshState();
    clearResults();
    setStatus('🗑️ All data cleared');
  };

  const passedCount = testResults.filter(r => r.passed).length;
  const failedCount = testResults.filter(r => !r.passed).length;

  return (
    <div style={{ padding: '20px', maxWidth: '800px', margin: '0 auto', fontFamily: 'system-ui' }}>
      <h1>🧪 IndexedDB Test Page (Step 13)</h1>
      
      <div style={{ marginBottom: '20px', padding: '10px', background: '#f0f0f0', borderRadius: '8px' }}>
        <strong>Status:</strong> {status}
      </div>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '20px' }}>
        <button onClick={runAllTests} style={btnStyle('#4CAF50')}>
          ▶️ Run All Tests
        </button>
        <button onClick={testAuth} style={btnStyle('#2196F3')}>
          🔐 Test Auth
        </button>
        <button onClick={testQuizState} style={btnStyle('#2196F3')}>
          📝 Test Quiz State
        </button>
        <button onClick={testPendingActions} style={btnStyle('#2196F3')}>
          📤 Test Pending Actions
        </button>
        <button onClick={testCrashRecovery} style={btnStyle('#2196F3')}>
          💥 Test Crash Recovery
        </button>
        <button onClick={refreshState} style={btnStyle('#9E9E9E')}>
          🔄 Refresh State
        </button>
        <button onClick={handleClearAll} style={btnStyle('#f44336')}>
          🗑️ Clear All Data
        </button>
        <button onClick={() => navigate('/login')} style={btnStyle('#9E9E9E')}>
          ← Back to App
        </button>
      </div>

      {testResults.length > 0 && (
        <div style={{ marginBottom: '20px' }}>
          <h2>Test Results ({passedCount} passed, {failedCount} failed)</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            {testResults.map((result, i) => (
              <div
                key={i}
                style={{
                  padding: '8px 12px',
                  background: result.passed ? '#E8F5E9' : '#FFEBEE',
                  borderLeft: `4px solid ${result.passed ? '#4CAF50' : '#f44336'}`,
                  borderRadius: '4px',
                }}
              >
                <strong>{result.passed ? '✅' : '❌'} {result.test}</strong>
                {result.message && <span style={{ marginLeft: '10px', color: '#666' }}>{result.message}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <h2>📊 Current Database State</h2>
        <pre style={{ 
          background: '#1e1e1e', 
          color: '#d4d4d4', 
          padding: '15px', 
          borderRadius: '8px',
          overflow: 'auto',
          maxHeight: '400px',
          fontSize: '12px',
        }}>
          {JSON.stringify(dbState, null, 2)}
        </pre>
      </div>

      <div style={{ marginTop: '20px', padding: '15px', background: '#E3F2FD', borderRadius: '8px' }}>
        <h3>💡 How to Test</h3>
        <ol>
          <li>Click <strong>"Run All Tests"</strong> to verify IndexedDB is working</li>
          <li>All tests should show ✅ (green)</li>
          <li>Check "Current Database State" to see stored data</li>
          <li>Open <strong>DevTools → Application → IndexedDB</strong> to inspect directly</li>
          <li>Try closing browser and reopening - data should persist!</li>
        </ol>
      </div>
    </div>
  );
}

const btnStyle = (bg) => ({
  padding: '10px 16px',
  background: bg,
  color: 'white',
  border: 'none',
  borderRadius: '6px',
  cursor: 'pointer',
  fontWeight: '500',
});

export default DbTest;
