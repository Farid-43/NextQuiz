import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';

const STATUS_STYLES = {
  waiting: { label: 'Waiting', className: 'badge-waiting', icon: '⏳' },
  active: { label: 'Active', className: 'badge-active', icon: '🟢' },
  paused: { label: 'Paused', className: 'badge-paused', icon: '⏸️' },
  ended: { label: 'Ended', className: 'badge-ended', icon: '✅' },
};

export default function Sessions() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadSessions();
  }, []);

  async function loadSessions() {
    try {
      const data = await api.get('/api/quiz/sessions');
      setSessions(data.sessions || []);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function formatDate(timestamp) {
    if (!timestamp) return '—';
    return new Date(Number(timestamp)).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p className="text-muted">Loading sessions...</p>
      </div>
    );
  }

  const activeSessions = sessions.filter(s => ['waiting', 'active', 'paused'].includes(s.status));
  const pastSessions = sessions.filter(s => s.status === 'ended');

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="page-title" style={{ marginBottom: 0 }}>Sessions</h1>
      </div>

      {error && <div className="alert alert-danger">⚠️ {error}</div>}

      {/* Active Sessions */}
      {activeSessions.length > 0 && (
        <div className="card mb-4">
          <div className="card-header">
            <span className="card-title flex items-center gap-2">
              <span className="status-dot running"></span>
              Live Sessions
            </span>
          </div>
          {activeSessions.map(session => {
            const st = STATUS_STYLES[session.status] || STATUS_STYLES.waiting;
            return (
              <div key={session.id} className="session-list-item">
                <div className="session-list-info">
                  <div className="flex items-center gap-2">
                    <strong>{session.quiz_title}</strong>
                    <span className={`session-badge ${st.className}`}>
                      {st.icon} {st.label}
                    </span>
                  </div>
                  <div className="text-muted" style={{ fontSize: '0.85em' }}>
                    Code: <span className="session-code">{session.session_code}</span>
                    {' • '}
                    {session.student_count} student(s)
                    {' • '}
                    Created {formatDate(session.created_at)}
                  </div>
                </div>
                <Link to={`/monitor/${session.id}`} className="btn btn-success btn-sm">
                  📡 Monitor
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {/* Past Sessions */}
      <div className="card">
        <div className="card-header">
          <span className="card-title">Past Sessions</span>
        </div>

        {pastSessions.length === 0 && activeSessions.length === 0 ? (
          <div className="empty-state">
            <div className="icon">📡</div>
            <p>No sessions yet.</p>
            <p className="text-muted" style={{ fontSize: '0.85em', marginTop: '8px' }}>
              Start a session from a quiz to begin monitoring.
            </p>
            <Link to="/quizzes" className="btn btn-primary mt-4">
              Go to Quizzes
            </Link>
          </div>
        ) : pastSessions.length === 0 ? (
          <div className="empty-state">
            <div className="icon">📋</div>
            <p className="text-muted">No past sessions yet.</p>
          </div>
        ) : (
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Quiz</th>
                  <th>Code</th>
                  <th>Students</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pastSessions.map(session => (
                  <tr key={session.id}>
                    <td><strong>{session.quiz_title}</strong></td>
                    <td><span className="session-code">{session.session_code}</span></td>
                    <td>{session.student_count}</td>
                    <td>
                      <span className="session-badge badge-ended">✅ Ended</span>
                    </td>
                    <td className="text-muted">{formatDate(session.ended_at || session.created_at)}</td>
                    <td>
                      <Link to={`/monitor/${session.id}`} className="btn btn-ghost btn-sm">
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
