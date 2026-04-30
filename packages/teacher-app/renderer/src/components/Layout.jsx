import { useEffect, useCallback, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * Renderer-side focus watchdog.
 * Detects when Chromium's internal focus chain becomes stale (all inputs
 * stop accepting focus/clicks) and forces a recovery via the Electron
 * main-process IPC bridge.
 *
 * How it works:
 *  1. Every 30 s we create a hidden <input>, append it, call .focus(),
 *     and check if document.activeElement === that input.
 *  2. If the focus fails twice in a row the watchdog calls
 *     electronAPI.forceFocusReset() which blur→focus the BrowserWindow.
 *  3. The hidden input is removed immediately after the probe.
 */
function useFocusWatchdog() {
  const consecutiveFailsRef = useRef(0);

  useEffect(() => {
    const INTERVAL_MS = 30_000; // probe every 30 s
    const FAIL_THRESHOLD = 2;   // recover after 2 consecutive failures

    const probe = () => {
      try {
        const input = document.createElement('input');
        input.style.cssText =
          'position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;';
        input.setAttribute('aria-hidden', 'true');
        input.setAttribute('tabindex', '-1');
        document.body.appendChild(input);
        input.focus({ preventScroll: true });

        const gotFocus = document.activeElement === input;
        input.blur();
        document.body.removeChild(input);

        if (gotFocus) {
          consecutiveFailsRef.current = 0;
          return;
        }

        consecutiveFailsRef.current += 1;

        if (consecutiveFailsRef.current >= FAIL_THRESHOLD) {
          console.warn(
            '[FocusWatchdog] Input focus chain appears broken – requesting Electron focus reset'
          );
          consecutiveFailsRef.current = 0;

          if (window.electronAPI?.forceFocusReset) {
            window.electronAPI.forceFocusReset();
          } else {
            // Fallback: blur and re-focus the window at the JS level
            window.blur();
            setTimeout(() => window.focus(), 120);
          }
        }
      } catch {
        // Swallow – the probe must never crash the app.
      }
    };

    const id = setInterval(probe, INTERVAL_MS);
    return () => clearInterval(id);
  }, []);
}

export default function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const quizzesLinkClass = ({ isActive }) => (
    isActive && location.pathname !== '/quizzes/new' ? 'active' : ''
  );

  // Start the focus watchdog for the entire authenticated session
  useFocusWatchdog();

  const handleFocusReset = useCallback(() => {
    if (window.electronAPI?.forceFocusReset) {
      window.electronAPI.forceFocusReset();
    } else {
      window.blur();
      setTimeout(() => window.focus(), 120);
    }
  }, []);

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
          {window.electronAPI?.isElectron && (
            <button
              className="btn btn-ghost btn-sm btn-block"
              onClick={handleFocusReset}
              title="Click if input fields stop responding"
              style={{ marginTop: '6px', fontSize: '0.78em', color: 'var(--text-dim)' }}
            >
              🔧 Fix Input Focus
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}
