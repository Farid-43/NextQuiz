import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';

export default function Quizzes() {
  const navigate = useNavigate();
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadQuizzes();
  }, []);

  async function loadQuizzes() {
    try {
      const data = await api.get('/api/quiz');
      setQuizzes(data.quizzes || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(quizId) {
    if (!confirm('Are you sure you want to delete this quiz?')) return;

    try {
      await api.delete(`/api/quiz/${quizId}`);
      setQuizzes(prev => prev.filter(q => q.id !== quizId));
    } catch (err) {
      alert('Failed to delete: ' + err.message);
    }
  }

  async function handleStartSession(quizId) {
    try {
      const data = await api.post(`/api/quiz/${quizId}/session`, {});
      navigate(`/monitor/${data.session.id}`);
    } catch (err) {
      setError('Failed to start session: ' + err.message);
    }
  }

  function formatDate(timestamp) {
    if (!timestamp) return 'Never';
    return new Date(Number(timestamp)).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  }

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p className="text-muted">Loading quizzes...</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="page-title" style={{ marginBottom: 0 }}>Quizzes</h1>
        <Link to="/quizzes/new" className="btn btn-primary">
          ➕ Create New Quiz
        </Link>
      </div>

      {error && <div className="alert alert-danger">⚠️ {error}</div>}

      {quizzes.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <div className="icon">📝</div>
            <p>No quizzes yet. Create your first one!</p>
            <Link to="/quizzes/new" className="btn btn-primary">Create Quiz</Link>
          </div>
        </div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>Questions</th>
                <th>Created</th>
                <th>Last Used</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {quizzes.map(quiz => (
                <tr key={quiz.id}>
                  <td>
                    <div style={{ fontWeight: 500 }}>{quiz.title}</div>
                    {quiz.description && (
                      <div className="text-muted" style={{ fontSize: '0.85em' }}>
                        {quiz.description.substring(0, 60)}
                      </div>
                    )}
                  </td>
                  <td>{quiz.question_count || 0}</td>
                  <td className="text-muted">{formatDate(quiz.created_at)}</td>
                  <td className="text-muted">{formatDate(quiz.last_used)}</td>
                  <td>
                    <div className="actions" style={{ justifyContent: 'flex-end' }}>
                      <Link to={`/quizzes/${quiz.id}`} className="btn btn-ghost btn-sm">
                        ✏️ Edit
                      </Link>
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => handleStartSession(quiz.id)}
                      >
                        ▶ Start
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDelete(quiz.id)}
                      >
                        🗑️
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
