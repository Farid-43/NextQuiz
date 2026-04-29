import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import api from '../services/api';
import { buildQuestionPaperPdf as createQuestionPaperPdf } from '../utils/questionPaperPdf';

const STATUS_CONFIG = {
  active: { label: 'Active', className: 'status-active', icon: '🟢' },
  finished: { label: 'Finished', className: 'status-finished', icon: '✅' },
  kicked: { label: 'Kicked', className: 'status-kicked', icon: '🚫' },
  disconnected: { label: 'Offline', className: 'status-disconnected', icon: '🔴' },
  waiting: { label: 'Waiting', className: 'status-waiting', icon: '⏳' },
  paused: { label: 'Paused', className: 'status-paused', icon: '⏸️' },
};

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function createSeededRandom(seedInput) {
  let seed = 2166136261;
  const input = String(seedInput ?? 'seed');

  for (let i = 0; i < input.length; i += 1) {
    seed ^= input.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }

  return () => {
    seed += 0x6D2B79F5;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRandom(items, randomFn) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(randomFn() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function KickCountdown({ until }) {
  const [remaining, setRemaining] = useState('');

  useEffect(() => {
    const update = () => {
      const diff = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      if (diff <= 0) {
        setRemaining('Restoring...');
        return;
      }
      const m = Math.floor(diff / 60);
      const s = diff % 60;
      setRemaining(`${m}:${String(s).padStart(2, '0')}`);
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [until]);

  return (
    <span style={{
      fontSize: '0.7em',
      color: '#ffa500',
      fontWeight: 500,
      whiteSpace: 'nowrap',
    }}>
      {remaining}
    </span>
  );
}

export default function LiveMonitor() {
  const { sessionId } = useParams();
  const navigate = useNavigate();

  const [session, setSession] = useState(null);
  const [students, setStudents] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [connected, setConnected] = useState(false);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [notification, setNotification] = useState(null);
  const [paperCount, setPaperCount] = useState(10);
  const [paperVariants, setPaperVariants] = useState([]);
  const [isGeneratingPapers, setIsGeneratingPapers] = useState(false);
  const [isDownloadingAllPapers, setIsDownloadingAllPapers] = useState(false);
  const [kickPrompt, setKickPrompt] = useState(null);

  const socketRef = useRef(null);
  const timerRef = useRef(null);

  // Auto-clear notification
  useEffect(() => {
    if (notification) {
      const t = setTimeout(() => setNotification(null), 4000);
      return () => clearTimeout(t);
    }
  }, [notification]);

  // Load session data via REST API first
  const loadSession = useCallback(async () => {
    try {
      const data = await api.get(`/api/quiz/session/${sessionId}`);
      setSession(data.session);
      setStudents(data.students || []);
      setStats(data.stats || null);
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to load session');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  // Connect socket for real-time updates
  useEffect(() => {
    loadSession();

    const token = api.getToken();
    if (!token) return;

    const socket = io('http://localhost:3000', {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 20,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('🔌 Teacher socket connected');
      setConnected(true);

      // Join the teacher room
      socket.emit('room:join', { sessionId });

      // Subscribe to live stats
      socket.emit('teacher:subscribe-stats', { sessionId }, (res) => {
        if (res?.stats) {
          applyStats(res.stats);
        }
      });
    });

    socket.on('disconnect', (reason) => {
      console.log('🔌 Teacher socket disconnected:', reason);
      setConnected(false);
    });

    socket.on('connect_error', (err) => {
      console.error('🔌 Socket connection error:', err.message);
      setConnected(false);
    });

    // Live stats update (every 2s from server)
    socket.on('stats:update', (data) => {
      applyStats(data);
    });

    // Student joined
    socket.on('student:joined', (data) => {
      setNotification({ type: 'info', message: `${data.studentName} joined the session` });
      // Reload full data to get fresh student list
      loadSession();
    });

    // Student answered
    socket.on('student:answered', (data) => {
      // Stats update will handle the UI, but show a subtle indicator
    });

    socket.on('student:attention', (data) => {
      setStudents((prev) => prev.map((student) => {
        if (student.id !== data.studentId) {
          return student;
        }

        const currentCount = Number(student.tab_switch_count || 0);
        const nextCount = Number(data.tabSwitchCount || currentCount);

        return {
          ...student,
          tab_switch_count: Math.max(currentCount, nextCount),
          last_tab_switch_at: data.lastAwayAt || student.last_tab_switch_at || null,
          illegal_action_detected: Math.max(currentCount, nextCount) > 0,
          last_activity: data.timestamp || student.last_activity,
        };
      }));
    });

    // Student finished
    socket.on('student:finished', (data) => {
      setNotification({
        type: 'success',
        message: `${data.studentName} finished! Score: ${data.score}%`,
      });
    });

    // Student disconnected
    socket.on('student:disconnected', (data) => {
      setNotification({
        type: 'warning',
        message: `${data.studentName} disconnected`,
      });
    });

    // Student kicked confirmation
    socket.on('student:kicked', (data) => {
      const msg = data.kickDuration
        ? `${data.studentName} was removed for ${data.kickDuration} min`
        : `${data.studentName} was removed`;
      setNotification({ type: 'info', message: msg });
      // Update student kick_until if timed kick
      if (data.kickUntil) {
        setStudents(prev =>
          prev.map(s => s.id === data.studentId ? { ...s, status: 'kicked', kick_until: data.kickUntil } : s)
        );
      }
    });

    socket.on('student:unkicked', (data) => {
      setNotification({
        type: 'success',
        message: `${data.studentName} was restored`,
      });
      setStudents(prev =>
        prev.map(s => s.id === data.studentId ? { ...s, status: 'active', kick_until: null } : s)
      );
    });

    // Session status changes (from our own actions or other sources)
    socket.on('session:status-changed', (data) => {
      setSession(prev => prev ? { ...prev, status: data.status } : prev);
    });

    socket.on('quiz:time-extended', (data) => {
      if (!data?.newTimeLimit) return;
      setSession(prev => prev ? {
        ...prev,
        settings: {
          ...(prev.settings || {}),
          timeLimit: data.newTimeLimit,
        },
      } : prev);
    });

    return () => {
      socket.emit('teacher:unsubscribe-stats', { sessionId });
      socket.emit('room:leave', { sessionId });
      socket.disconnect();
      socketRef.current = null;
    };
  }, [sessionId, loadSession]);

  // Elapsed time counter
  useEffect(() => {
    if (session?.status === 'active' && session?.started_at) {
      const updateElapsed = () => {
        const elapsed = Math.floor((Date.now() - session.started_at) / 1000);
        setElapsedTime(elapsed);
      };
      updateElapsed();
      timerRef.current = setInterval(updateElapsed, 1000);
      return () => clearInterval(timerRef.current);
    } else {
      setElapsedTime(0);
      if (timerRef.current) clearInterval(timerRef.current);
    }
  }, [session?.status, session?.started_at]);

  // Apply stats from socket to local state
  function applyStats(data) {
    if (!data) return;
    setStats({
      totalStudents: data.totalStudents,
      activeStudents: data.activeStudents,
      finishedStudents: data.finishedStudents,
      kickedStudents: data.kickedStudents,
      averageProgress: data.averageProgress,
      averageScore: data.averageScore,
    });
    if (data.students) {
      setStudents(data.students);
    }
    if (data.status) {
      setSession(prev => prev ? { ...prev, status: data.status } : prev);
    }
  }

  // ---- Control Actions ----

  async function handleStartQuiz() {
    try {
      await api.put(`/api/quiz/session/${sessionId}`, { action: 'start' });
      setSession(prev => prev ? { ...prev, status: 'active', started_at: Date.now() } : prev);
      setNotification({ type: 'success', message: 'Quiz started!' });
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePauseQuiz() {
    try {
      await api.put(`/api/quiz/session/${sessionId}`, { action: 'pause' });
      setSession(prev => prev ? { ...prev, status: 'paused' } : prev);
      setNotification({ type: 'info', message: 'Quiz paused' });
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleResumeQuiz() {
    try {
      await api.put(`/api/quiz/session/${sessionId}`, { action: 'resume' });
      setSession(prev => prev ? { ...prev, status: 'active' } : prev);
      setNotification({ type: 'success', message: 'Quiz resumed' });
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleEndQuiz() {
    if (!confirm('End the quiz for all students? This cannot be undone.')) return;
    try {
      await api.put(`/api/quiz/session/${sessionId}`, { action: 'end' });
      setSession(prev => prev ? { ...prev, status: 'ended' } : prev);
      setNotification({ type: 'info', message: 'Quiz ended' });
    } catch (err) {
      setError(err.message);
    }
  }

  function handleKickStudentClick(studentId, studentName) {
    setKickPrompt({ studentId, studentName });
  }

  async function confirmKickStudent(minutes) {
    if (!kickPrompt) return;
    const { studentId, studentName } = kickPrompt;
    setKickPrompt(null);

    try {
      const queryStr = minutes > 0 ? `?kickDuration=${minutes}` : '';
      await api.delete(`/api/quiz/session/${sessionId}/student/${studentId}${queryStr}`);
      const kickUntil = minutes > 0 ? Date.now() + (minutes * 60 * 1000) : null;
      setStudents(prev =>
        prev.map(s => s.id === studentId ? { ...s, status: 'kicked', kick_until: kickUntil } : s)
      );
      const msg = minutes > 0
        ? `${studentName} was removed for ${minutes} minute${minutes > 1 ? 's' : ''}`
        : `${studentName} was removed permanently`;
      setNotification({ type: 'info', message: msg });
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleUnkickStudent(studentId, studentName) {
    try {
      await api.post(`/api/quiz/session/${sessionId}/student/${studentId}/unkick`);
      setStudents(prev =>
        prev.map(s => s.id === studentId ? { ...s, status: 'active', kick_until: null } : s)
      );
      setNotification({ type: 'success', message: `${studentName} can continue now` });
    } catch (err) {
      setError(err.message);
    }
  }

  function handleExtendTime(minutes) {
    if (!socketRef.current) return;
    socketRef.current.emit('teacher:extend-time', { sessionId, minutes }, (res) => {
      if (res?.success) {
        setSession(prev => prev ? {
          ...prev,
          settings: {
            ...(prev.settings || {}),
            timeLimit: res.newTimeLimit,
          },
        } : prev);
        setNotification({ type: 'success', message: `Added ${minutes} minutes` });
      } else {
        setError(res?.error || 'Failed to extend time');
      }
    });
  }

  // ---- Formatting helpers ----

  function formatElapsed(totalSeconds) {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function formatTime(timestamp) {
    if (!timestamp) return '—';
    return new Date(Number(timestamp)).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  function timeAgo(timestamp) {
    if (!timestamp) return '—';
    const seconds = Math.floor((Date.now() - Number(timestamp)) / 1000);
    if (seconds < 5) return 'Just now';
    if (seconds < 60) return `${seconds}s ago`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    return `${Math.floor(seconds / 3600)}h ago`;
  }

  const buildPdf = useCallback((variant) => createQuestionPaperPdf({
    variant,
    quizTitle: session?.quiz_title || 'Quiz',
    sessionCode: session?.session_code || 'SESSION',
    quizSettings: session?.settings || {},
  }), [session?.quiz_title, session?.session_code, session?.settings]);

  const handleGenerateQuestionPapers = useCallback(async () => {
    if (!session?.quiz_id) {
      setError('Quiz information is not available for this session.');
      return;
    }

    const requested = Number.parseInt(String(paperCount), 10);
    const totalPapers = Number.isFinite(requested)
      ? Math.min(Math.max(requested, 1), 100)
      : 1;

    setIsGeneratingPapers(true);
    setError(null);

    try {
      const quizData = await api.get(`/api/quiz/${session.quiz_id}`);
      const baseQuestions = [...(quizData?.quiz?.questions || [])]
        .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));

      if (baseQuestions.length === 0) {
        setPaperVariants([]);
        setNotification({ type: 'warning', message: 'No questions found to generate papers.' });
        return;
      }

      const entropy = `${sessionId}-${Date.now()}-${Math.random()}`;
      const variants = Array.from({ length: totalPapers }, (_, index) => {
        const rng = createSeededRandom(`${entropy}-${index + 1}`);
        return {
          index: index + 1,
          questions: shuffleWithRandom(baseQuestions, rng),
        };
      });

      setPaperVariants(variants);
      setPaperCount(totalPapers);
      setNotification({ type: 'success', message: `${totalPapers} question paper set(s) generated.` });
    } catch (err) {
      setError(err.message || 'Failed to generate question papers.');
    } finally {
      setIsGeneratingPapers(false);
    }
  }, [paperCount, session?.quiz_id, sessionId]);

  const handleDownloadPaper = useCallback(async (variant) => {
    try {
      const { blob, fileName } = await buildPdf(variant);
      downloadBlob(blob, fileName);
    } catch (err) {
      setError(err.message || 'Failed to download question paper.');
    }
  }, [buildPdf]);

  const handleDownloadAllPapers = useCallback(async () => {
    if (!paperVariants.length) return;

    setIsDownloadingAllPapers(true);
    try {
      for (const variant of paperVariants) {
        const { blob, fileName } = await buildPdf(variant);
        downloadBlob(blob, fileName);
        // Small pause improves multi-download reliability in Electron shell.
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => window.setTimeout(resolve, 180));
      }
    } finally {
      setIsDownloadingAllPapers(false);
    }
  }, [paperVariants, buildPdf]);

  // ---- Render ----

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p className="text-muted">Loading session...</p>
      </div>
    );
  }

  if (!session) {
    return (
      <div>
        <div className="alert alert-danger">Session not found or access denied.</div>
        <button className="btn btn-ghost" onClick={() => navigate('/sessions')}>
          ← Back to Sessions
        </button>
      </div>
    );
  }

  const sessionStatus = session.status || 'waiting';
  const isWaiting = sessionStatus === 'waiting';
  const isActive = sessionStatus === 'active';
  const isPaused = sessionStatus === 'paused';
  const isEnded = sessionStatus === 'ended';
  const canGeneratePapers = !isWaiting;

  return (
    <div className="live-monitor">
      {/* Notification toast */}
      {notification && (
        <div className={`monitor-toast monitor-toast-${notification.type}`}>
          {notification.message}
        </div>
      )}

      {/* Session Header */}
      <div className="monitor-header">
        <div className="monitor-header-left">
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/sessions')}>
            ← Back
          </button>
          <div>
            <h1 className="monitor-title">{session.quiz_title}</h1>
            <div className="monitor-subtitle">
              <span className="monitor-session-code">{session.session_code}</span>
              <span className={`monitor-status monitor-status-${sessionStatus}`}>
                {sessionStatus.toUpperCase()}
              </span>
              {isActive && (
                <span className="monitor-timer">⏱ {formatElapsed(elapsedTime)}</span>
              )}
              <span className={`connection-indicator ${connected ? 'connected' : 'disconnected'}`}>
                {connected ? '● Live' : '○ Reconnecting...'}
              </span>
            </div>
          </div>
        </div>

        {/* Controls */}
        <div className="monitor-controls">
          {isWaiting && (
            <button className="btn btn-success" onClick={handleStartQuiz}>
              ▶ Start Quiz
            </button>
          )}
          {isActive && (
            <button className="btn btn-warning" onClick={handlePauseQuiz}>
              ⏸ Pause
            </button>
          )}
          {isPaused && (
            <button className="btn btn-success" onClick={handleResumeQuiz}>
              ▶ Resume
            </button>
          )}
          {(isActive || isPaused) && (
            <>
              <button className="btn btn-danger" onClick={handleEndQuiz}>
                ⏹ End Quiz
              </button>
              <div className="extend-time-group">
                <button className="btn btn-ghost btn-sm" onClick={() => handleExtendTime(5)}>
                  +5 min
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => handleExtendTime(10)}>
                  +10 min
                </button>
              </div>
            </>
          )}
          {isEnded && (
            <button className="btn btn-primary" onClick={() => navigate(`/results`)}>
              📊 View Results
            </button>
          )}
        </div>
      </div>

      {/* Waiting State - Show join instructions */}
      {isWaiting && (
        <div className="monitor-waiting">
          <div className="card">
            <div className="waiting-info">
              <div className="waiting-icon">📡</div>
              <h2>Waiting for students to join...</h2>
              <p className="text-muted">Share the session code with your students</p>
              <div className="session-code-large">{session.session_code}</div>
              <p className="text-muted" style={{ fontSize: '0.85em' }}>
                Students connect at: <strong>http://&lt;server-ip&gt;:3000</strong>
              </p>
              <p className="text-muted" style={{ fontSize: '0.85em' }}>
                {students.length} student(s) joined so far
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Stats Cards */}
      {canGeneratePapers && (
        <div className="card mt-4">
          <div className="card-header">
            <span className="card-title">🧾 Randomized Question Papers (PDF)</span>
            <span className="text-muted">Generate printable shuffled sets for students</span>
          </div>

          <div style={{ padding: '14px 16px' }}>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div className="form-group" style={{ marginBottom: 0, minWidth: '220px' }}>
                <label className="form-label">How many random PDFs?</label>
                <input
                  type="number"
                  className="form-input"
                  min={1}
                  max={100}
                  value={paperCount}
                  onChange={(e) => setPaperCount(e.target.value)}
                />
              </div>

              <button
                className="btn btn-primary"
                disabled={isGeneratingPapers}
                onClick={handleGenerateQuestionPapers}
              >
                {isGeneratingPapers ? 'Generating...' : 'Generate Papers'}
              </button>

              {paperVariants.length > 0 && (
                <button
                  className="btn btn-ghost"
                  disabled={isDownloadingAllPapers}
                  onClick={handleDownloadAllPapers}
                >
                  {isDownloadingAllPapers ? 'Downloading...' : 'Download All (Separate PDFs)'}
                </button>
              )}
            </div>

            {paperVariants.length > 0 && (
              <div className="table-container" style={{ marginTop: '14px' }}>
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: '90px' }}>Set</th>
                      <th>Question Order</th>
                      <th style={{ width: '150px' }}>Questions</th>
                      <th style={{ width: '170px' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paperVariants.map((variant) => (
                      <tr key={`paper-${variant.index}`}>
                        <td>Set {variant.index}</td>
                        <td className="text-muted">Shuffled uniquely for this set</td>
                        <td>{variant.questions.length}</td>
                        <td>
                          <button
                            className="btn btn-sm btn-primary"
                            onClick={() => handleDownloadPaper(variant)}
                          >
                            Download PDF
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="monitor-stats grid grid-4">
        <div className="stat-card stat-card-total">
          <div className="stat-card-value">{stats?.totalStudents || students.length || 0}</div>
          <div className="stat-card-label">Total Students</div>
        </div>
        <div className="stat-card stat-card-active">
          <div className="stat-card-value">{stats?.activeStudents || 0}</div>
          <div className="stat-card-label">Active</div>
        </div>
        <div className="stat-card stat-card-finished">
          <div className="stat-card-value">{stats?.finishedStudents || 0}</div>
          <div className="stat-card-label">Finished</div>
        </div>
        <div className="stat-card stat-card-progress">
          <div className="stat-card-value">{stats?.averageProgress || 0}%</div>
          <div className="stat-card-label">Avg Progress</div>
        </div>
      </div>

      {/* Average Score (shown when at least one student finished) */}
      {stats?.averageScore > 0 && (
        <div className="monitor-avg-score">
          <span className="text-muted">Average Score:</span>
          <span className="avg-score-value">{stats.averageScore}%</span>
        </div>
      )}

      {/* Student List */}
      <div className="card mt-4">
        <div className="card-header">
          <span className="card-title">Student Progress</span>
          <span className="text-muted">{students.length} student(s)</span>
        </div>

        {students.length === 0 ? (
          <div className="empty-state">
            <div className="icon">👥</div>
            <p>No students have joined yet.</p>
          </div>
        ) : (
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th style={{ width: '30px' }}>#</th>
                  <th>Student</th>
                  <th>Status</th>
                  <th>Progress</th>
                  <th>Answered</th>
                  <th>Score</th>
                  <th>Last Activity</th>
                  <th style={{ width: '80px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student, index) => {
                  const st = STATUS_CONFIG[student.status] || STATUS_CONFIG.active;
                  const totalQ = student.total_questions || session.question_count || 0;
                  const answeredCount = student.answers_count || 0;
                  const progressPct = totalQ > 0 ? Math.round((answeredCount / totalQ) * 100) : (student.progress || 0);

                  return (
                    <tr key={student.id} className={`student-row student-row-${student.status}`}>
                      <td className="text-muted">{index + 1}</td>
                      <td>
                        <div className="student-name-cell">
                          <strong>{student.name}</strong>
                          {student.email && (
                            <span className="text-muted" style={{ fontSize: '0.8em' }}>
                              {student.email}
                            </span>
                          )}
                          {Number(student.tab_switch_count || 0) > 0 && (
                            <span className="student-illegal-flag">
                              ⚠ Illegal action detected ({student.tab_switch_count} tab switch{Number(student.tab_switch_count) > 1 ? 'es' : ''})
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span className={`student-status-badge ${st.className}`}>
                          {st.icon} {st.label}
                        </span>
                      </td>
                      <td>
                        <div className="progress-cell">
                          <div className="progress-bar-track">
                            <div
                              className={`progress-bar-fill ${student.status === 'finished' ? 'completed' : ''}`}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                          <span className="progress-text">{progressPct}%</span>
                        </div>
                      </td>
                      <td>
                        <span className="answered-count">
                          {answeredCount}/{totalQ}
                        </span>
                      </td>
                      <td>
                        {student.status === 'finished' && student.score !== null
                          ? <span className={`score-badge ${student.score >= 70 ? 'score-pass' : 'score-fail'}`}>
                              {student.score}%
                            </span>
                          : <span className="text-muted">—</span>
                        }
                      </td>
                      <td>
                        <span className="last-activity">{timeAgo(student.last_activity)}</span>
                      </td>
                      <td>
                        {student.status === 'kicked' ? (
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                            <button
                              className="btn btn-ghost btn-sm btn-unkick"
                              onClick={() => handleUnkickStudent(student.id, student.name)}
                              title="Restore student now"
                            >
                              🔓
                            </button>
                            {student.kick_until && (
                              <KickCountdown until={student.kick_until} />
                            )}
                          </div>
                        ) : student.status !== 'finished' && (
                          <button
                            className="btn btn-ghost btn-sm btn-kick"
                            onClick={() => handleKickStudentClick(student.id, student.name)}
                            title="Remove student"
                          >
                            🚫
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Kick Prompt Modal */}
      {kickPrompt && (
        <div className="modal-overlay" style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex',
          alignItems: 'center', justifyContent: 'center', zIndex: 1000
        }}>
          <div className="card" style={{ padding: '20px', minWidth: '300px', backgroundColor: '#1e293b' }}>
            <h3 style={{ marginTop: 0, marginBottom: '15px' }}>Remove {kickPrompt.studentName}?</h3>
            <div className="form-group">
              <label className="form-label">Kick duration in minutes:</label>
              <input
                type="number"
                className="form-input"
                id="kick-duration-input"
                defaultValue="5"
                min="0"
                style={{ width: '100%' }}
              />
              <small className="text-muted" style={{ display: 'block', marginTop: '5px' }}>
                Leave as 0 for permanent removal.
              </small>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
              <button
                className="btn btn-ghost"
                onClick={() => setKickPrompt(null)}
              >
                Cancel
              </button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  const val = document.getElementById('kick-duration-input').value;
                  const mins = val.trim() === '' ? 0 : Number(val);
                  if (Number.isFinite(mins) && mins >= 0) {
                    confirmKickStudent(mins);
                  } else {
                    setError('Please enter a valid number of minutes.');
                    setKickPrompt(null);
                  }
                }}
              >
                Remove Student
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Session Info Footer */}
      <div className="monitor-footer">
        <span className="text-muted">
          Session started: {session.started_at ? formatTime(session.started_at) : 'Not started'}
        </span>
        {session.settings?.timeLimit && (
          <span className="text-muted">
            Time limit: {Math.round(session.settings.timeLimit / 60)} min
          </span>
        )}
        <span className="text-muted">
          Questions: {session.question_count || 0}
        </span>
      </div>
    </div>
  );
}
