import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';

// ─── Add / Edit Student Modal ─────────────────────
function StudentFormModal({ student, onSave, onClose }) {
  const isEdit = !!student;
  const [rollNumber, setRollNumber] = useState(student?.roll_number || '');
  const [name, setName] = useState(student?.name || '');
  const [email, setEmail] = useState(student?.email || '');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (isEdit) {
        const body = {};
        if (rollNumber !== (student.roll_number || '')) body.rollNumber = rollNumber;
        if (name !== student.name) body.name = name;
        if (email !== student.email) body.email = email;
        await api.put(`/api/students/${student.id}`, body);
        if (password) {
          await api.put(`/api/students/${student.id}/password`, { password });
        }
      } else {
        await api.post('/api/students', { rollNumber, name, email, password });
      }
      onSave();
    } catch (err) {
      setError(err.message || 'Failed to save student');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{isEdit ? 'Edit Student' : 'Add Student'}</h2>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && <div className="alert alert-danger">⚠️ {error}</div>}
            <div className="form-group">
              <label className="form-label">Roll Number {isEdit ? '' : '*'}</label>
              <input
                className="form-input"
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                required={!isEdit}
                maxLength={64}
                placeholder="e.g. 2026-001"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Name *</label>
              <input
                className="form-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
                placeholder="Student name"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Email *</label>
              <input
                className="form-input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="student@example.com"
              />
            </div>
            <div className="form-group">
              <label className="form-label">
                Password {isEdit ? '(leave blank to keep current)' : '*'}
              </label>
              <input
                className="form-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required={!isEdit}
                minLength={6}
                placeholder={isEdit ? '••••••' : 'Min 6 characters'}
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : isEdit ? 'Update' : 'Add Student'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Bulk Import Modal ─────────────────────────────
function BulkImportModal({ onSave, onClose }) {
  const [text, setText] = useState('');
  const [defaultPassword, setDefaultPassword] = useState('student123');
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  function parseStudents() {
    const lines = text.trim().split('\n').filter(l => l.trim());
    return lines.map(line => {
      const parts = line.split(',').map(p => p.trim());
      // Format: name, email[, password]
      return {
        name: parts[0] || '',
        email: parts[1] || '',
        password: parts[2] || defaultPassword,
      };
    }).filter(s => s.name && s.email);
  }

  async function handleImport() {
    setError(null);
    const students = parseStudents();
    if (students.length === 0) {
      setError('No valid students found. Use format: name, email[, password]');
      return;
    }

    setImporting(true);
    try {
      const res = await api.post('/api/students/bulk', { students });
      setResult(res);
      if (res.created > 0) {
        setTimeout(() => onSave(), 2000);
      }
    } catch (err) {
      setError(err.message || 'Import failed');
    } finally {
      setImporting(false);
    }
  }

  const preview = parseStudents();

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Bulk Import Students</h2>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          {error && <div className="alert alert-danger">⚠️ {error}</div>}
          {result && (
            <div className="alert alert-success">
              ✅ Created {result.created} student(s), skipped {result.skipped}
              {result.errors?.length > 0 && (
                <ul style={{ margin: '8px 0 0', paddingLeft: '20px', fontSize: '0.85em' }}>
                  {result.errors.slice(0, 5).map((e, i) => (
                    <li key={i}>{e.email}: {e.error}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="form-group">
            <label className="form-label">Default Password</label>
            <input
              className="form-input"
              value={defaultPassword}
              onChange={(e) => setDefaultPassword(e.target.value)}
              placeholder="Default password for imported students"
              style={{ maxWidth: '300px' }}
            />
            <small className="text-muted" style={{ display: 'block', marginTop: '4px' }}>
              Used when no password is specified per student
            </small>
          </div>

          <div className="form-group">
            <label className="form-label">
              Student List (one per line: name, email, password)
            </label>
            <textarea
              className="form-input"
              rows={10}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Alice Johnson, alice@school.com\nBob Smith, bob@school.com, custompass\nCarol Davis, carol@school.com`}
              style={{ fontFamily: 'monospace', fontSize: '0.9em' }}
            />
          </div>

          {preview.length > 0 && (
            <div style={{ marginTop: '12px' }}>
              <strong className="text-muted" style={{ fontSize: '0.85em' }}>
                Preview: {preview.length} student(s) detected
              </strong>
              <div className="table-container" style={{ maxHeight: '200px', overflow: 'auto', marginTop: '8px' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Password</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.slice(0, 20).map((s, i) => (
                      <tr key={i}>
                        <td>{s.name}</td>
                        <td>{s.email}</td>
                        <td className="text-muted">{'•'.repeat(Math.min(s.password.length, 8))}</td>
                      </tr>
                    ))}
                    {preview.length > 20 && (
                      <tr><td colSpan={3} className="text-muted text-center">...and {preview.length - 20} more</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button
            className="btn btn-primary"
            onClick={handleImport}
            disabled={importing || preview.length === 0}
          >
            {importing ? 'Importing...' : `Import ${preview.length} Student(s)`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Student Detail Modal ──────────────────────────
function StudentDetailModal({ studentId, onClose, onRefresh }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadDetail();
  }, [studentId]);

  async function loadDetail() {
    try {
      const data = await api.get(`/api/students/${studentId}`);
      setDetail(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function formatDate(ts) {
    if (!ts) return '—';
    return new Date(Number(ts)).toLocaleString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  }

  function formatShortDate(ts) {
    if (!ts) return '—';
    return new Date(Number(ts)).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric',
    });
  }

  if (loading) {
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal-content modal-lg" onClick={(e) => e.stopPropagation()}>
          <div className="loading-screen"><div className="spinner"></div></div>
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal-content" onClick={(e) => e.stopPropagation()}>
          <div className="modal-header">
            <h2>Error</h2>
            <button className="modal-close" onClick={onClose}>×</button>
          </div>
          <div className="modal-body">
            <div className="alert alert-danger">{error || 'Failed to load student'}</div>
          </div>
        </div>
      </div>
    );
  }

  const { student, stats, history } = detail;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0 }}>{student.name}</h2>
            <div className="text-muted" style={{ fontSize: '0.9em' }}>{student.email}</div>
            <div className="text-muted" style={{ fontSize: '0.9em' }}>Roll: {student.roll_number || '—'}</div>
          </div>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          {/* Stats grid */}
          <div className="grid-4 mb-4">
            <div className="stat-card stat-total">
              <div className="stat-card-value">{stats.total_quizzes}</div>
              <div className="stat-card-label">Quizzes</div>
            </div>
            <div className="stat-card stat-finished">
              <div className="stat-card-value">{stats.completed}</div>
              <div className="stat-card-label">Completed</div>
            </div>
            <div className="stat-card stat-active">
              <div className="stat-card-value">
                {stats.avg_score != null ? `${stats.avg_score}%` : '—'}
              </div>
              <div className="stat-card-label">Avg Score</div>
            </div>
            <div className="stat-card stat-progress">
              <div className="stat-card-value">
                {stats.best_score != null ? `${stats.best_score}%` : '—'}
              </div>
              <div className="stat-card-label">Best Score</div>
            </div>
          </div>

          {/* Quiz history */}
          <h3 style={{ margin: '16px 0 8px', fontSize: '1em', color: 'var(--text-secondary)' }}>
            Quiz History
          </h3>

          {history.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px' }}>
              <p className="text-muted">No quiz history yet.</p>
            </div>
          ) : (
            <div className="table-container" style={{ maxHeight: '350px', overflow: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th>Quiz</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th>Progress</th>
                    <th>Score</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.session_id}>
                      <td><strong>{h.quiz_title}</strong></td>
                      <td className="text-muted">{formatShortDate(h.started_at)}</td>
                      <td>
                        <span className={`student-status-badge ${
                          h.status === 'finished' ? 'status-finished' :
                          h.status === 'kicked' ? 'status-kicked' :
                          'status-active'
                        }`}>
                          {h.status === 'finished' ? '✅' : h.status === 'kicked' ? '🚫' : '🔵'}{' '}
                          {h.status}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div className="progress-bar-track">
                            <div
                              className={`progress-bar-fill${h.answers_count >= h.total_questions ? ' completed' : ''}`}
                              style={{ width: `${h.total_questions > 0 ? (h.answers_count / h.total_questions * 100) : 0}%` }}
                            />
                          </div>
                          <span className="text-muted" style={{ fontSize: '0.8em', whiteSpace: 'nowrap' }}>
                            {h.answers_count}/{h.total_questions}
                          </span>
                        </div>
                      </td>
                      <td>
                        {h.score != null ? (
                          <span className={h.score >= 50 ? 'score-pass' : 'score-fail'}>
                            {h.score}%
                          </span>
                        ) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="text-muted" style={{ fontSize: '0.8em', marginTop: '12px' }}>
            Registered: {formatDate(student.created_at)}
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

// ─── Bulk Password Reset Modal ─────────────────────
function BulkResetModal({ selectedIds, onSave, onClose }) {
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  async function handleReset(e) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.post('/api/students/bulk-reset-password', {
        ids: selectedIds,
        password,
      });
      onSave();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Reset Passwords ({selectedIds.length} students)</h2>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <form onSubmit={handleReset}>
          <div className="modal-body">
            {error && <div className="alert alert-danger">⚠️ {error}</div>}
            <div className="form-group">
              <label className="form-label">New Password for All Selected</label>
              <input
                className="form-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                placeholder="Min 6 characters"
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-warning" disabled={saving}>
              {saving ? 'Resetting...' : 'Reset Passwords'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Main Students Page ────────────────────────────
export default function Students() {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [notification, setNotification] = useState(null);

  // Modals
  const [showAddForm, setShowAddForm] = useState(false);
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [editStudent, setEditStudent] = useState(null);
  const [viewStudentId, setViewStudentId] = useState(null);
  const [showBulkReset, setShowBulkReset] = useState(false);

  const loadStudents = useCallback(async () => {
    try {
      const data = await api.get('/api/students');
      setStudents(data.students || []);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  // Auto-clear notification
  useEffect(() => {
    if (notification) {
      const t = setTimeout(() => setNotification(null), 3000);
      return () => clearTimeout(t);
    }
  }, [notification]);

  async function handleDeleteStudent(id, name) {
    if (!confirm(`Delete ${name}? This will remove all their quiz data.`)) return;
    try {
      await api.delete(`/api/students/${id}`);
      setNotification({ type: 'success', message: `${name} deleted` });
      setSelectedIds(prev => prev.filter(i => i !== id));
      loadStudents();
    } catch (err) {
      setNotification({ type: 'error', message: err.message });
    }
  }

  async function handleBulkDelete() {
    if (!confirm(`Delete ${selectedIds.length} student(s)? This cannot be undone.`)) return;
    try {
      const res = await api.post('/api/students/bulk-delete', { ids: selectedIds });
      setNotification({ type: 'success', message: `Deleted ${res.deleted} student(s)` });
      setSelectedIds([]);
      loadStudents();
    } catch (err) {
      setNotification({ type: 'error', message: err.message });
    }
  }

  async function handleResetPassword(id, name) {
    const password = prompt(`Enter new password for ${name} (min 6 chars):`);
    if (!password) return;
    if (password.length < 6) {
      setNotification({ type: 'error', message: 'Password must be at least 6 characters' });
      return;
    }
    try {
      await api.put(`/api/students/${id}/password`, { password });
      setNotification({ type: 'success', message: `Password updated for ${name}` });
    } catch (err) {
      setNotification({ type: 'error', message: err.message });
    }
  }

  function toggleSelect(id) {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  }

  function toggleSelectAll() {
    if (selectedIds.length === filteredStudents.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredStudents.map(s => s.id));
    }
  }

  function formatDate(ts) {
    if (!ts) return '—';
    return new Date(Number(ts)).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  }

  const filteredStudents = students.filter(s =>
    s.name.toLowerCase().includes(search.toLowerCase()) ||
    s.email.toLowerCase().includes(search.toLowerCase()) ||
    (s.roll_number || '').toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p className="text-muted">Loading students...</p>
      </div>
    );
  }

  return (
    <div>
      {/* Notification toast */}
      {notification && (
        <div className={`monitor-toast toast-${notification.type}`}>
          {notification.message}
        </div>
      )}

      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="page-title" style={{ marginBottom: 0 }}>Students</h1>
          <p className="text-muted" style={{ marginTop: '4px', fontSize: '0.9em' }}>
            {students.length} registered student{students.length !== 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button className="btn btn-ghost btn-sm" onClick={() => setShowBulkImport(true)}>
            📥 Bulk Import
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => setShowAddForm(true)}>
            ➕ Add Student
          </button>
        </div>
      </div>

      {error && <div className="alert alert-danger mb-4">⚠️ {error}</div>}

      {/* Search + Bulk Actions */}
      <div className="flex justify-between items-center mb-4 flex-wrap gap-2">
        <div style={{ position: 'relative', flex: '1', maxWidth: '360px' }}>
          <input
            className="form-input"
            type="text"
            placeholder="Search by roll, name, or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ paddingLeft: '36px' }}
          />
          <span style={{
            position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)',
            color: 'var(--text-dim)', pointerEvents: 'none',
          }}>🔍</span>
        </div>

        {selectedIds.length > 0 && (
          <div className="flex gap-2">
            <button className="btn btn-warning btn-sm" onClick={() => setShowBulkReset(true)}>
              🔑 Reset Passwords ({selectedIds.length})
            </button>
            <button className="btn btn-danger btn-sm" onClick={handleBulkDelete}>
              🗑️ Delete ({selectedIds.length})
            </button>
          </div>
        )}
      </div>

      {/* Student Table */}
      {students.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <div className="icon">👥</div>
            <p>No students yet.</p>
            <p className="text-muted" style={{ fontSize: '0.85em', marginTop: '8px' }}>
              Students can self-register, or you can add them manually.
            </p>
            <div className="flex gap-2 mt-4" style={{ justifyContent: 'center' }}>
              <button className="btn btn-ghost" onClick={() => setShowBulkImport(true)}>
                📥 Bulk Import
              </button>
              <button className="btn btn-primary" onClick={() => setShowAddForm(true)}>
                ➕ Add Student
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>
                    <input
                      type="checkbox"
                      checked={selectedIds.length === filteredStudents.length && filteredStudents.length > 0}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th>Roll</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Quizzes</th>
                  <th>Avg Score</th>
                  <th>Last Active</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center text-muted" style={{ padding: '24px' }}>
                      No students match "{search}"
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map(student => (
                    <tr key={student.id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(student.id)}
                          onChange={() => toggleSelect(student.id)}
                        />
                      </td>
                      <td className="text-muted">{student.roll_number || '—'}</td>
                      <td>
                        <strong
                          className="student-name-link"
                          onClick={() => setViewStudentId(student.id)}
                          style={{ cursor: 'pointer', color: 'var(--primary)' }}
                        >
                          {student.name}
                        </strong>
                      </td>
                      <td className="text-muted">{student.email}</td>
                      <td>
                        <span className="type-badge">{student.quiz_count || 0}</span>
                      </td>
                      <td>
                        {student.avg_score != null ? (
                          <span className={student.avg_score >= 50 ? 'score-pass' : 'score-fail'}>
                            {student.avg_score}%
                          </span>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="text-muted" style={{ fontSize: '0.85em' }}>
                        {formatDate(student.last_active)}
                      </td>
                      <td>
                        <div className="flex gap-2">
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => setViewStudentId(student.id)}
                            title="View details"
                          >
                            👁
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => setEditStudent(student)}
                            title="Edit"
                          >
                            ✏️
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleResetPassword(student.id, student.name)}
                            title="Reset password"
                          >
                            🔑
                          </button>
                          <button
                            className="btn-icon-danger"
                            onClick={() => handleDeleteStudent(student.id, student.name)}
                            title="Delete"
                          >
                            🗑️
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modals */}
      {showAddForm && (
        <StudentFormModal
          onSave={() => { setShowAddForm(false); setNotification({ type: 'success', message: 'Student added' }); loadStudents(); }}
          onClose={() => setShowAddForm(false)}
        />
      )}

      {editStudent && (
        <StudentFormModal
          student={editStudent}
          onSave={() => { setEditStudent(null); setNotification({ type: 'success', message: 'Student updated' }); loadStudents(); }}
          onClose={() => setEditStudent(null)}
        />
      )}

      {showBulkImport && (
        <BulkImportModal
          onSave={() => { setShowBulkImport(false); setNotification({ type: 'success', message: 'Students imported' }); loadStudents(); }}
          onClose={() => setShowBulkImport(false)}
        />
      )}

      {viewStudentId && (
        <StudentDetailModal
          studentId={viewStudentId}
          onClose={() => setViewStudentId(null)}
          onRefresh={loadStudents}
        />
      )}

      {showBulkReset && (
        <BulkResetModal
          selectedIds={selectedIds}
          onSave={() => { setShowBulkReset(false); setSelectedIds([]); setNotification({ type: 'success', message: 'Passwords reset' }); }}
          onClose={() => setShowBulkReset(false)}
        />
      )}
    </div>
  );
}
