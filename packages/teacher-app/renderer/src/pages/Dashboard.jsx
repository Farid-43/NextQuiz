import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';

export default function Dashboard() {
  const [serverStatus, setServerStatus] = useState({ running: false, port: 3000 });
  const [serverIPs, setServerIPs] = useState([]);
  const [quizzes, setQuizzes] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [stats, setStats] = useState({ totalStudents: 0, sessionsToday: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  async function checkServerHealth() {
    try {
      const response = await fetch('http://localhost:3000/api/health', {
        cache: 'no-store',
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  const loadData = useCallback(async () => {
    try {
      // Load server info from Electron API
      if (window.electronAPI) {
        const ips = await window.electronAPI.getServerIPs();
        const status = await window.electronAPI.getServerStatus();
        const healthOk = await checkServerHealth();
        setServerIPs(ips || []);
        setServerStatus({
          ...(status || { port: 3000 }),
          running: Boolean(status?.running || healthOk),
          port: status?.port || 3000,
        });
      } else {
        // Running in browser (dev mode without Electron)
        setServerStatus({ running: true, port: 3000 });
        setServerIPs(['localhost']);
      }

      // Load quizzes from API
      try {
        const data = await api.get('/api/quiz');
        setQuizzes(data.quizzes || []);
        setError(null);
      } catch (err) {
        console.warn('Failed to load quizzes:', err.message);
        if (err.status !== 401) {
          setError(err.message || 'Failed to load quizzes');
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    // Listen for server status changes from Electron
    let cleanup;
    if (window.electronAPI?.onServerStatus) {
      cleanup = window.electronAPI.onServerStatus(() => {
        loadData();
      });
    }

    // Refresh every 30 seconds
    const interval = setInterval(loadData, 30000);

    return () => {
      if (cleanup) cleanup();
      clearInterval(interval);
    };
  }, [loadData]);

  async function handleStartSession(quizId) {
    try {
      const data = await api.post(`/api/quiz/${quizId}/session`, {});
      setActiveSession(data.session);
      loadData();
    } catch (err) {
      alert('Failed to start session: ' + err.message);
    }
  }

  function formatDate(timestamp) {
    if (!timestamp) return 'Never';
    const d = new Date(Number(timestamp));
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p className="text-muted">Loading dashboard...</p>
      </div>
    );
  }

  const primaryIP = serverIPs[0] || 'localhost';
  const serverUrl = `http://${primaryIP}:${serverStatus.port}`;

  return (
    <div>
      <h1 className="page-title">Dashboard</h1>

      {/* Active Session Banner */}
      {activeSession && (
        <div className="session-banner">
          <div>
            <div className="flex items-center gap-2" style={{ marginBottom: '4px' }}>
              <span className="status-dot running"></span>
              <strong>Live Session Active</strong>
            </div>
            <p className="text-muted">
              Session Code: <span className="session-code">{activeSession.session_code}</span>
            </p>
          </div>
          <Link to={`/monitor/${activeSession.id}`} className="btn btn-success">
            View Live Monitor
          </Link>
        </div>
      )}

      {error && (
        <div className="alert alert-danger">⚠️ {error}</div>
      )}

      {/* Top Cards */}
      <div className="grid grid-3 mb-6">
        {/* Server Status Card */}
        <div className="card">
          <div className="card-header">
            <span className="card-title flex items-center gap-2">
              <span className={`status-dot ${serverStatus.running ? 'running' : 'stopped'}`}></span>
              Server Status
            </span>
          </div>

          {serverStatus.running ? (
            <div>
              <p className="text-success" style={{ marginBottom: '12px' }}>
                ✅ Server is running on port {serverStatus.port}
              </p>
              <p className="text-muted" style={{ fontSize: '0.85em', marginBottom: '8px' }}>
                Students connect at:
              </p>
              {serverIPs.map((ip, i) => (
                <div className="ip-address" key={i}>
                  http://{ip}:{serverStatus.port}
                </div>
              ))}
              {serverIPs.length === 0 && (
                <p className="text-muted">No network interfaces detected</p>
              )}
            </div>
          ) : (
            <div>
              <p className="text-danger" style={{ marginBottom: '12px' }}>
                ❌ Server is not running
              </p>
              <button
                className="btn btn-primary btn-block"
                onClick={() => window.electronAPI?.restartServer()}
              >
                Start Server
              </button>
            </div>
          )}
        </div>

        {/* Quick Actions Card */}
        <div className="card">
          <div className="card-header">
            <span className="card-title">Quick Actions</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <Link to="/quizzes/new" className="btn btn-primary btn-block">
              ➕ Create New Quiz
            </Link>
            <Link to="/quizzes" className="btn btn-ghost btn-block">
              📋 View All Quizzes
            </Link>
            {window.electronAPI && (
              <button
                className="btn btn-ghost btn-block"
                onClick={() => window.electronAPI.restartServer()}
              >
                🔄 Restart Server
              </button>
            )}
          </div>
        </div>

        {/* Statistics Card */}
        <div className="card">
          <div className="card-header">
            <span className="card-title">Statistics</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <div className="stat-value">{quizzes.length}</div>
              <div className="stat-label">Total Quizzes</div>
            </div>
            <div>
              <div className="stat-value">
                {quizzes.reduce((sum, q) => sum + (q.question_count || 0), 0)}
              </div>
              <div className="stat-label">Total Questions</div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Quizzes */}
      <div className="card">
        <div className="card-header">
          <span className="card-title">Recent Quizzes</span>
          <Link to="/quizzes" className="btn btn-ghost btn-sm">
            View All →
          </Link>
        </div>

        {quizzes.length === 0 ? (
          <div className="empty-state">
            <div className="icon">📝</div>
            <p>No quizzes yet. Create your first quiz to get started!</p>
            <Link to="/quizzes/new" className="btn btn-primary">
              Create Quiz
            </Link>
          </div>
        ) : (
          <div>
            {quizzes.slice(0, 5).map((quiz) => (
              <div key={quiz.id} className="quiz-list-item">
                <div>
                  <div className="quiz-title">{quiz.title}</div>
                  <div className="quiz-meta">
                    {quiz.question_count || 0} questions
                    {quiz.description && ` • ${quiz.description.substring(0, 50)}`}
                    {' • '}Created {formatDate(quiz.created_at)}
                  </div>
                </div>
                <div className="actions">
                  <Link to={`/quizzes/${quiz.id}`} className="btn btn-ghost btn-sm">
                    Edit
                  </Link>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => handleStartSession(quiz.id)}
                  >
                    ▶ Start
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
