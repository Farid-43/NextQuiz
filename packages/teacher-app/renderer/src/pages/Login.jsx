import { useState } from 'react';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { login, setup, error } = useAuth();
  const [mode, setMode] = useState('login'); // 'login' or 'setup'
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    name: '',
    setupKey: '',
  });
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState('');

  function handleChange(e) {
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
    setLocalError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setLocalError('');

    try {
      if (mode === 'login') {
        await login(formData.email, formData.password);
      } else {
        await setup(formData.email, formData.password, formData.name, formData.setupKey);
      }
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const displayError = localError || error;

  return (
    <div className="login-page">
      <div className="login-card">
        <h1>📡 NextQuiz</h1>
        <p className="subtitle">Teacher Dashboard</p>

        {/* Mode Toggle */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '24px' }}>
          <button
            type="button"
            className={`btn btn-block ${mode === 'login' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setMode('login')}
          >
            Login
          </button>
          <button
            type="button"
            className={`btn btn-block ${mode === 'setup' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setMode('setup')}
          >
            First-Time Setup
          </button>
        </div>

        {displayError && (
          <div className="login-error">{displayError}</div>
        )}

        <form onSubmit={handleSubmit}>
          {mode === 'setup' && (
            <>
              <div className="form-group">
                <label className="form-label">Your Name</label>
                <input
                  type="text"
                  name="name"
                  className="form-input"
                  placeholder="e.g. Mr. Smith"
                  value={formData.name}
                  onChange={handleChange}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Setup Key</label>
                <input
                  type="text"
                  name="setupKey"
                  className="form-input"
                  placeholder="Enter the setup key"
                  value={formData.setupKey}
                  onChange={handleChange}
                  required
                />
                <small style={{ color: 'var(--text-dim)', fontSize: '0.8em' }}>
                  Default: nextquiz-setup-2026
                </small>
              </div>
            </>
          )}

          <div className="form-group">
            <label className="form-label">Email</label>
            <input
              type="email"
              name="email"
              className="form-input"
              placeholder="teacher@school.com"
              value={formData.email}
              onChange={handleChange}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">Password</label>
            <input
              type="password"
              name="password"
              className="form-input"
              placeholder="Min 6 characters"
              value={formData.password}
              onChange={handleChange}
              required
              minLength={6}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-block btn-lg"
            disabled={loading}
            style={{ marginTop: '8px' }}
          >
            {loading
              ? (mode === 'login' ? 'Logging in...' : 'Setting up...')
              : (mode === 'login' ? 'Login' : 'Create Teacher Account')}
          </button>
        </form>
      </div>
    </div>
  );
}
