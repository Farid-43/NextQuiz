import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const quizzesLinkClass = ({ isActive }) => (
    isActive && location.pathname !== '/quizzes/new' ? 'active' : ''
  );

  return (
    <div className="app-layout">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-header">
          <h1>📡 NextQuiz</h1>
          <p style={{ fontSize: '0.8em', color: 'var(--text-dim)', marginTop: '4px' }}>
            Teacher Dashboard
          </p>
        </div>

        <nav className="sidebar-nav">
          <NavLink to="/" end>
            🏠 Dashboard
          </NavLink>
          <NavLink to="/quizzes" className={quizzesLinkClass}>
            📝 Quizzes
          </NavLink>
          <NavLink to="/quizzes/new">
            ➕ Create Quiz
          </NavLink>
          <NavLink to="/sessions">
            📡 Sessions
          </NavLink>
          <NavLink to="/students">
            👥 Students
          </NavLink>
          <NavLink to="/results">
            📊 Results
          </NavLink>
        </nav>

        <div className="sidebar-footer">
          <div style={{ marginBottom: '8px' }}>
            <strong>{user?.name || 'Teacher'}</strong>
            <div style={{ fontSize: '0.85em', color: 'var(--text-dim)' }}>
              {user?.email}
            </div>
          </div>
          <button
            className="btn btn-ghost btn-sm btn-block"
            onClick={logout}
          >
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}
