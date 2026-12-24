import { jsPDF } from 'jspdf';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    ResponsiveContainer,
    Tooltip,
    XAxis, YAxis
} from 'recharts';
import api from '../services/api';

const CHART_COLORS = ['#ff4444', '#ff8c00', '#ffab00', '#4cc9f0', '#00c853'];
const SERVER_BASE_URL = 'http://localhost:3000';

function sanitizeFilePart(value, fallback = 'student') {
  const cleaned = String(value ?? '')
    .trim()
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function answerText(value) {
  if (value == null || value === '') return 'No answer';
  return String(value);
}

function correctAnswerText(value) {
  if (value == null || value === '') return 'No correct answer set';
  return String(value);
}

function addWrappedText(doc, text, x, y, maxWidth, lineHeight = 6) {
  const lines = doc.splitTextToSize(String(text ?? ''), maxWidth);
  doc.text(lines, x, y);
  return y + (lines.length * lineHeight);
}

function toAbsoluteImageUrl(pathOrUrl) {
  if (!pathOrUrl || typeof pathOrUrl !== 'string') return null;
  if (pathOrUrl.startsWith('data:')) {
    return pathOrUrl;
  }
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
    return pathOrUrl;
  }
  if (pathOrUrl.startsWith('/')) {
    return `${SERVER_BASE_URL}${pathOrUrl}`;
  }
  return `${SERVER_BASE_URL}/media/questions/${pathOrUrl}`;
}

function ReviewImage({ src, alt }) {
  const [hasError, setHasError] = useState(false);

  if (!src) return null;

  if (hasError) {
    return (
      <div style={{
        marginTop: 6,
        padding: '8px 10px',
        borderRadius: 8,
        background: 'rgba(255, 171, 0, 0.1)',
        border: '1px solid rgba(255, 171, 0, 0.3)',
        color: '#ffd54f',
        fontSize: '0.8em',
      }}>
        Image unavailable for this question.
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt || 'Question image'}
      loading="lazy"
      style={{
        marginTop: 8,
        maxWidth: '100%',
        maxHeight: 180,
        borderRadius: 8,
        border: '1px solid var(--border)',
        background: '#000',
        objectFit: 'contain',
      }}
      onError={() => setHasError(true)}
    />
  );
}

export default function Results() {
  const [sessions, setSessions] = useState([]);
  const [selectedSession, setSelectedSession] = useState(null);
  const [results, setResults] = useState(null);
  const [expandedStudent, setExpandedStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sortField, setSortField] = useState('percentage');
  const [sortDir, setSortDir] = useState('desc');

  // Load sessions list
  const loadSessions = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.get('/api/quiz/sessions');
      // Only show ended sessions (past sessions with results)
      const ended = (data.sessions || []).filter(s => s.status === 'ended');
      setSessions(ended);
      if (ended.length > 0 && !selectedSession) {
        setSelectedSession(ended[0].id);
      }
      if (ended.length === 0) setLoading(false);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }, []);

  // Load results for selected session
  const loadResults = useCallback(async (sessionId) => {
    try {
      setLoading(true);
      setError(null);
      const data = await api.get(`/api/quiz/session/${sessionId}/results`);
      setResults(data);
    } catch (err) {
      setError(err.message);
      setResults(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (selectedSession) {
      loadResults(selectedSession);
    }
  }, [selectedSession, loadResults]);

  // Score distribution buckets
  const scoreDistribution = results ? [
    { range: '0-20%', count: results.students.filter(s => s.percentage <= 20).length },
    { range: '21-40%', count: results.students.filter(s => s.percentage > 20 && s.percentage <= 40).length },
    { range: '41-60%', count: results.students.filter(s => s.percentage > 40 && s.percentage <= 60).length },
    { range: '61-80%', count: results.students.filter(s => s.percentage > 60 && s.percentage <= 80).length },
    { range: '81-100%', count: results.students.filter(s => s.percentage > 80).length },
  ] : [];

  // Sort students
  const sortedStudents = results ? [...results.students].sort((a, b) => {
    let aVal = a[sortField];
    let bVal = b[sortField];
    if (sortField === 'name') {
      aVal = (aVal || '').toLowerCase();
      bVal = (bVal || '').toLowerCase();
      return sortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
    }
    aVal = aVal ?? -1;
    bVal = bVal ?? -1;
    return sortDir === 'asc' ? aVal - bVal : bVal - aVal;
  }) : [];

  function handleSort(field) {
    if (sortField === field) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  }

  function sortIcon(field) {
    if (sortField !== field) return '';
    return sortDir === 'asc' ? ' ▲' : ' ▼';
  }

  // Export CSV
  function exportCSV() {
    if (!results) return;
    const header = ['Name', 'Roll', 'Marks', 'Total Marks', 'Percentage'];
    const rows = sortedStudents.map((s) => {
      return [
        s.name ?? '',
        s.roll_number ?? '',
        s.earnedPoints ?? 0,
        s.maxScore ?? 0,
        `${s.percentage ?? 0}%`,
      ];
    });
    const csv = [header, ...rows].map(r => r.map(c => `"${c}"`).join(',')).join('\n');
    downloadBlob(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `results-${sanitizeFilePart(results.session.quiz_title, 'quiz')}-${new Date().toISOString().slice(0, 10)}.csv`
    );
  }

  function formatTime(seconds) {
    if (seconds == null) return '—';
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  }

  // Grade a short answer manually
  const gradeAnswer = async (studentId, questionId, points) => {
    try {
      await api.post(`/api/quiz/session/${selectedSession}/grade`, {
        studentId,
        questionId,
        points,
      });
      // Reload results to reflect updated score
      loadResults(selectedSession);
    } catch (err) {
      setError(err.message);
    }
  };

  async function downloadStudentReport(student) {
    if (!results || !student) return;

    const quizSlug = sanitizeFilePart(results.session.quiz_title, 'quiz');
    const studentSlug = sanitizeFilePart(student.roll_number || student.name || student.id, 'student');
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 14;
    const contentWidth = pageWidth - (margin * 2);
    let y = 18;

    const ensureSpace = (required = 16) => {
      if (y + required <= pageHeight - margin) {
        return;
      }
      doc.addPage();
      y = 18;
    };

    doc.setFillColor(230, 238, 255);
    doc.roundedRect(margin, 10, contentWidth, 34, 4, 4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    y = addWrappedText(doc, results.session.quiz_title || 'Quiz Result', margin + 4, 20, contentWidth - 8, 8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    y = addWrappedText(doc, 'Student result report', margin + 4, y + 1, contentWidth - 8, 6);

    y = 52;
    doc.setFontSize(11);
    const summaryRows = [
      ['Student', student.name || 'Unknown'],
      ['Roll', student.roll_number || 'N/A'],
      ['Marks', `${student.earnedPoints ?? 0} / ${student.maxScore ?? 0}`],
      ['Percentage', `${student.percentage ?? 0}%`],
      ['Status', student.passed ? 'Passed' : 'Failed'],
      ['Time Taken', formatTime(student.timeTaken)],
    ];

    summaryRows.forEach(([label, value], index) => {
      const column = index % 2;
      const row = Math.floor(index / 2);
      const cardX = margin + (column * ((contentWidth - 6) / 2 + 6));
      const cardY = y + (row * 18);
      const cardWidth = (contentWidth - 6) / 2;
      doc.setDrawColor(216, 225, 240);
      doc.roundedRect(cardX, cardY, cardWidth, 14, 3, 3);
      doc.setFont('helvetica', 'bold');
      doc.text(label, cardX + 3, cardY + 5);
      doc.setFont('helvetica', 'normal');
      doc.text(String(value), cardX + 3, cardY + 10);
    });

    y += 60;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('Submitted Answers', margin, y);
    y += 8;

    if (!student.answers || student.answers.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(11);
      doc.text('No submitted answers found for this student.', margin, y);
    } else {
      student.answers.forEach((answer, index) => {
        ensureSpace(44);

        const statusText = answer.needs_review
          ? 'Pending Review'
          : answer.correct
            ? 'Correct'
            : 'Incorrect';

        doc.setDrawColor(216, 225, 240);
        doc.roundedRect(margin, y - 4, contentWidth, 34, 3, 3);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.text(`Question ${index + 1}`, margin + 3, y + 2);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.text(`Status: ${statusText}`, pageWidth - margin - 34, y + 2);

        y = addWrappedText(doc, answer.question_text || `Question ${index + 1}`, margin + 3, y + 8, contentWidth - 6, 5);
        y = addWrappedText(doc, `Student answer: ${answerText(answer.student_answer)}`, margin + 3, y + 2, contentWidth - 6, 5);
        if (answer.drawing_data || answer.drawingData) {
          y = addWrappedText(doc, 'Drawing answer: submitted', margin + 3, y + 2, contentWidth - 6, 5);
        }
        y = addWrappedText(doc, `Correct answer: ${correctAnswerText(answer.correct_answer)}`, margin + 3, y + 2, contentWidth - 6, 5);
        y = addWrappedText(
          doc,
          `Points: ${answer.points_earned ?? 0}/${answer.max_points ?? 0} | Type: ${answer.type || 'unknown'}`,
          margin + 3,
          y + 2,
          contentWidth - 6,
          5
        );
        y += 8;
      });
    }

    ensureSpace(12);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.text(`Generated on ${new Date().toLocaleString()}`, margin, pageHeight - 10);
    doc.save(`${quizSlug}-${studentSlug}-result.pdf`);
  }

  async function downloadAllStudentReports() {
    if (!results) return;

    for (const student of sortedStudents) {
      // Small pause keeps repeated downloads more reliable in the Electron shell.
      // eslint-disable-next-line no-await-in-loop
      await downloadStudentReport(student);
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => window.setTimeout(resolve, 180));
    }
  }

  // Empty state
  if (!loading && sessions.length === 0) {
    return (
      <div>
        <h1 className="page-title">Results & Analytics</h1>
        <div className="card">
          <div className="empty-state">
            <div className="icon">📊</div>
            <p>No completed sessions yet.</p>
            <p className="text-muted" style={{ fontSize: '0.85em', marginTop: '8px' }}>
              Results will appear here after you end a quiz session.
            </p>
            <Link to="/sessions" className="btn btn-primary mt-4">
              Go to Sessions
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="page-title" style={{ marginBottom: 0 }}>Results & Analytics</h1>
        <div className="flex gap-2 items-center">
          <select
            className="form-input"
            style={{ width: 'auto', minWidth: 240 }}
            value={selectedSession || ''}
            onChange={e => setSelectedSession(e.target.value)}
          >
            {sessions.map(s => (
              <option key={s.id} value={s.id}>
                {s.quiz_title} — {new Date(s.ended_at || s.created_at).toLocaleDateString()} ({s.student_count} students)
              </option>
            ))}
          </select>
          <button className="btn btn-success btn-sm" onClick={exportCSV} disabled={!results}>
            📥 Export CSV
          </button>
          <button className="btn btn-primary btn-sm" onClick={downloadAllStudentReports} disabled={!results}>
            Download All Reports
          </button>
        </div>
      </div>

      {error && <div className="alert alert-danger mb-4">⚠️ {error}</div>}

      {loading && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
          <div className="spinner" />
        </div>
      )}

      {!loading && results && (
        <>
          {/* Summary Cards */}
          <div className="grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 24 }}>
            <div className="card" style={{ textAlign: 'center' }}>
              <div className="stat-value" style={{ color: '#4cc9f0' }}>
                {results.summary.totalStudents}
              </div>
              <div className="stat-label">Total Students</div>
            </div>
            <div className="card" style={{ textAlign: 'center' }}>
              <div className="stat-value" style={{ color: 'var(--success)' }}>
                {results.summary.avgScore.toFixed(1)}%
              </div>
              <div className="stat-label">Average Score</div>
            </div>
            <div className="card" style={{ textAlign: 'center' }}>
              <div className="stat-value" style={{ color: 'var(--primary-light)' }}>
                {results.summary.passRate.toFixed(1)}%
              </div>
              <div className="stat-label">Pass Rate</div>
            </div>
            <div className="card" style={{ textAlign: 'center' }}>
              <div className="stat-value" style={{ color: 'var(--warning)' }}>
                {formatTime(results.summary.avgTime)}
              </div>
              <div className="stat-label">Avg Time</div>
            </div>
          </div>

          {/* Score Distribution Chart */}
          <div className="card mb-6">
            <div className="card-header">
              <div className="card-title">Score Distribution</div>
              <span className="text-muted" style={{ fontSize: '0.85em' }}>
                {results.summary.totalQuestions} questions · {results.students.length} students
              </span>
            </div>
            <div style={{ width: '100%', height: 220 }}>
              <ResponsiveContainer>
                <BarChart data={scoreDistribution} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="range" tick={{ fill: '#888', fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fill: '#888', fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{ background: '#16213e', border: '1px solid #2a2a4a', borderRadius: 8, color: '#eee' }}
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                    {scoreDistribution.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Question Analysis */}
          {results.questionAnalysis && results.questionAnalysis.length > 0 && (
            <div className="card mb-6">
              <div className="card-header">
                <div className="card-title">Question Analysis</div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {results.questionAnalysis.map((q, idx) => {
                  const pct = q.correct_percentage;
                  const bg = pct >= 70 ? 'rgba(0,200,83,0.15)' : pct >= 40 ? 'rgba(255,171,0,0.15)' : 'rgba(255,68,68,0.15)';
                  const color = pct >= 70 ? '#66ff99' : pct >= 40 ? '#ffd54f' : '#ff6b6b';
                  return (
                    <div key={q.id} style={{
                      background: bg,
                      border: `1px solid ${color}33`,
                      borderRadius: 8,
                      padding: '8px 14px',
                      textAlign: 'center',
                      minWidth: 70,
                    }}>
                      <div style={{ fontSize: '0.78em', color: '#888' }}>Q{idx + 1}</div>
                      <div style={{ fontWeight: 700, color }}>{pct}%</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Results Table */}
          <div className="card">
            <div className="card-header">
              <div className="card-title">Student Results</div>
              <span className="text-muted" style={{ fontSize: '0.85em' }}>
                Click a column header to sort
              </span>
            </div>
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 50 }}>#</th>
                    <th onClick={() => handleSort('name')} style={{ cursor: 'pointer' }}>
                      Student{sortIcon('name')}
                    </th>
                    <th>Roll</th>
                    <th onClick={() => handleSort('earnedPoints')} style={{ cursor: 'pointer' }}>
                      Score{sortIcon('earnedPoints')}
                    </th>
                    <th onClick={() => handleSort('percentage')} style={{ cursor: 'pointer' }}>
                      Percentage{sortIcon('percentage')}
                    </th>
                    <th>Status</th>
                    <th onClick={() => handleSort('timeTaken')} style={{ cursor: 'pointer' }}>
                      Time{sortIcon('timeTaken')}
                    </th>
                    <th style={{ width: 180 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedStudents.map((student, idx) => (
                    <StudentRow
                      key={student.id}
                      student={student}
                      rank={idx + 1}
                      expanded={expandedStudent === student.id}
                      onToggle={() => setExpandedStudent(expandedStudent === student.id ? null : student.id)}
                      onDownload={() => downloadStudentReport(student)}
                      onGrade={gradeAnswer}
                      formatTime={formatTime}
                    />
                  ))}
                  {sortedStudents.length === 0 && (
                    <tr>
                      <td colSpan={8} className="text-center text-muted" style={{ padding: 40 }}>
                        No students participated in this session.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function GradeInput({ maxPoints, onGrade }) {
  const [value, setValue] = useState('');

  const normalizedMaxPoints = Math.max(0, Number(maxPoints) || 0);
  const numericValue = Number(value);
  const canSubmit = value !== ''
    && Number.isFinite(numericValue)
    && numericValue >= 0
    && numericValue <= normalizedMaxPoints;

  const handleChange = (e) => {
    const nextValue = e.target.value.replace(',', '.');
    if (nextValue === '' || /^\d*\.?\d*$/.test(nextValue)) {
      setValue(nextValue);
    }
  };

  const handleSubmit = () => {
    const pts = Number(value);
    if (!Number.isFinite(pts) || pts < 0 || pts > normalizedMaxPoints) return;
    onGrade(pts);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end', minWidth: 140 }}>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <input
          type="text"
          inputMode="decimal"
          pattern="[0-9]*[.]?[0-9]*"
          autoComplete="off"
          placeholder={`0-${normalizedMaxPoints}`}
          value={value}
          onChange={handleChange}
          onPointerDown={(e) => e.currentTarget.focus()}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit(); }}
          style={{
            width: 70,
            padding: '4px 6px',
            borderRadius: 6,
            border: '1px solid rgba(255,255,255,0.2)',
            background: 'rgba(255,255,255,0.08)',
            color: '#eee',
            fontSize: '0.85em',
            textAlign: 'center',
          }}
        />
        <button
          onClick={handleSubmit}
          disabled={!canSubmit}
          style={{
            padding: '4px 10px',
            borderRadius: 6,
            border: '1px solid rgba(0,200,83,0.4)',
            background: 'rgba(0,200,83,0.2)',
            color: '#66ff99',
            cursor: 'pointer',
            fontSize: '0.8em',
            fontWeight: 600,
          }}
        >
          Grade
        </button>
      </div>
    </div>
  );
}

function StudentRow({ student, rank, expanded, onToggle, onDownload, onGrade, formatTime }) {
  const pctColor = student.percentage >= 80 ? 'var(--success)' : student.percentage >= 50 ? 'var(--warning)' : 'var(--danger)';

  return (
    <>
      <tr>
        <td style={{ fontWeight: 600, color: rank <= 3 ? '#ffd54f' : 'inherit' }}>
          {rank <= 3 ? ['🥇', '🥈', '🥉'][rank - 1] : rank}
        </td>
        <td>
          <div style={{ fontWeight: 500 }}>{student.name}</div>
          <div style={{ fontSize: '0.8em', color: '#666' }}>{student.email}</div>
        </td>
        <td>{student.roll_number || 'â€”'}</td>
        <td>{student.earnedPoints}/{student.maxScore}</td>
        <td>
          <div className="flex items-center gap-2">
            <div style={{
              width: 80,
              height: 6,
              background: 'rgba(255,255,255,0.08)',
              borderRadius: 3,
              overflow: 'hidden',
            }}>
              <div style={{
                width: `${student.percentage}%`,
                height: '100%',
                background: pctColor,
                borderRadius: 3,
                transition: 'width 0.3s',
              }} />
            </div>
            <span style={{ color: pctColor, fontWeight: 600, fontSize: '0.9em' }}>
              {student.percentage}%
            </span>
          </div>
        </td>
        <td>
          <span style={{
            padding: '3px 10px',
            borderRadius: 20,
            fontSize: '0.8em',
            fontWeight: 500,
            background: student.passed ? 'rgba(0,200,83,0.15)' : 'rgba(255,68,68,0.15)',
            color: student.passed ? '#66ff99' : '#ff6b6b',
          }}>
            {student.passed ? 'Passed' : 'Failed'}
          </span>
        </td>
        <td>{formatTime(student.timeTaken)}</td>
        <td>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-ghost btn-sm" onClick={onToggle}>
              {expanded ? 'Hide' : 'Show'}
            </button>
            <button className="btn btn-primary btn-sm" onClick={onDownload}>
              Download
            </button>
          </div>
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={8} style={{ padding: '12px 16px', background: 'rgba(255,255,255,0.02)' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {student.answers.map((a, i) => {
                const isShortAnswer = a.type === 'short_answer';
                const needsReview = a.needs_review;
                const imageUrl = toAbsoluteImageUrl(a.image_url || a.image_path);
                const imageAlt = a.image_alt || a.question_text || `Question ${i + 1} image`;
                const drawingUrl = toAbsoluteImageUrl(a.drawing_data || a.drawingData);
                const studentAnswerText = a.student_answer == null || a.student_answer === ''
                  ? drawingUrl ? 'Drawing submitted' : 'No answer'
                  : String(a.student_answer);
                const correctAnswerText = a.correct_answer == null || a.correct_answer === ''
                  ? 'No correct answer set'
                  : String(a.correct_answer);

                // Short answer: show answer text + grade buttons
                if (isShortAnswer && (needsReview || a.manually_graded || a.student_answer)) {
                  const borderColor = needsReview ? 'rgba(255,171,0,0.4)' : a.correct ? 'rgba(0,200,83,0.3)' : 'rgba(255,68,68,0.3)';
                  const bgColor = needsReview ? 'rgba(255,171,0,0.08)' : a.correct ? 'rgba(0,200,83,0.08)' : 'rgba(255,68,68,0.08)';
                  return (
                    <div key={i} style={{
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: `1px solid ${borderColor}`,
                      background: bgColor,
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                        <div style={{ flex: 1 }}>
                          <span style={{ fontSize: '0.78em', color: '#888' }}>Q{i + 1} (Short Answer):</span>
                          {a.question_text && (
                            <div style={{ fontSize: '0.85em', color: '#ccc', marginTop: 2 }}>
                              {a.question_text}
                            </div>
                          )}
                          {imageUrl && (
                            <ReviewImage src={imageUrl} alt={imageAlt} />
                          )}
                          <div style={{ marginTop: 4 }}>
                            <div style={{ fontWeight: 500 }}>Student answer:</div>
                            <div style={{
                              whiteSpace: 'pre-wrap',
                              wordBreak: 'break-word',
                              fontWeight: 500,
                            }}>
                              {studentAnswerText}
                            </div>
                          </div>
                          {drawingUrl && (
                            <div style={{ marginTop: 6 }}>
                              <div style={{ fontWeight: 500, fontSize: '0.86em' }}>Drawing answer:</div>
                              <ReviewImage src={drawingUrl} alt="Student drawing answer" />
                            </div>
                          )}
                          {a.correct_answer != null && String(a.correct_answer).trim() !== '' && (
                            <div style={{ marginTop: 2, fontSize: '0.86em', color: '#d9e6ff' }}>
                              <div>Teacher expected answer:</div>
                              <div style={{
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                                fontWeight: 600,
                              }}>
                                {String(a.correct_answer)}
                              </div>
                            </div>
                          )}
                          {a.manually_graded && (
                            <span style={{ fontSize: '0.75em', color: '#888' }}>Manually graded</span>
                          )}
                        </div>
                        {needsReview ? (
                          <GradeInput
                            maxPoints={a.max_points}
                            onGrade={(pts) => onGrade(student.id, a.question_id, pts)}
                          />
                        ) : (
                          <span style={{
                            padding: '4px 10px',
                            borderRadius: 12,
                            fontSize: '0.8em',
                            fontWeight: 600,
                            color: a.points_earned > 0 ? '#66ff99' : '#ff6b6b',
                          }}>
                            {a.points_earned > 0 ? `✓ ${a.points_earned}/${a.max_points}pt` : `✗ 0pt`}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                }

                // Regular question: include content and answer details for review
                return (
                  <div key={i} style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: a.correct ? 'rgba(0,200,83,0.15)' : 'rgba(255,68,68,0.15)',
                    border: `1px solid ${a.correct ? 'rgba(0,200,83,0.3)' : 'rgba(255,68,68,0.3)'}`,
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                      <div style={{ flex: 1 }}>
                        <span style={{ fontSize: '0.78em', color: '#888' }}>Q{i + 1}:</span>
                        {a.question_text && (
                          <div style={{ fontSize: '0.9em', color: '#ddd', marginTop: 2 }}>
                            {a.question_text}
                          </div>
                        )}
                        {imageUrl && (
                          <ReviewImage src={imageUrl} alt={imageAlt} />
                        )}
                        <div style={{ marginTop: 6, fontSize: '0.86em' }}>
                          Student answer: <strong>{studentAnswerText}</strong>
                        </div>
                        {drawingUrl && (
                          <div style={{ marginTop: 6 }}>
                            <div style={{ fontSize: '0.86em', fontWeight: 500 }}>Drawing answer:</div>
                            <ReviewImage src={drawingUrl} alt="Student drawing answer" />
                          </div>
                        )}
                        {!a.correct && (
                          <div style={{ marginTop: 2, fontSize: '0.86em', color: '#ffd2d2' }}>
                            Correct answer: <strong>{correctAnswerText}</strong>
                          </div>
                        )}
                      </div>
                      <span style={{
                        padding: '4px 10px',
                        borderRadius: 12,
                        fontSize: '0.8em',
                        fontWeight: 600,
                        color: a.correct ? '#66ff99' : '#ff6b6b',
                        whiteSpace: 'nowrap',
                      }}>
                        {a.correct ? `✓ ${a.points_earned ?? a.max_points}pt` : `✗ ${a.points_earned ?? 0}pt`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
