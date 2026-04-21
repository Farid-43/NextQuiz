import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd';
import { jsPDF } from 'jspdf';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import ImportModal from '../components/ImportModal';
import QuestionForm from '../components/QuestionForm';
import api from '../services/api';

const TYPE_ICONS = {
  multiple_choice: '🔤',
  true_false: '✅',
  short_answer: '✏️',
};

const TYPE_LABELS = {
  multiple_choice: 'MC',
  true_false: 'T/F',
  short_answer: 'Short',
};

function sanitizeFilePart(value, fallback = 'paper') {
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

function normalizeOptionText(option) {
  if (option == null) return '';
  if (typeof option === 'string') return option;
  if (typeof option === 'object') {
    return String(option.text ?? option.label ?? '').trim();
  }
  return String(option);
}

export default function QuizEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isNew = !id;

  const [quiz, setQuiz] = useState({
    title: '',
    description: '',
    settings: {
      timeLimit: null,
      shuffleQuestions: true,
      showResults: true,
      allowBack: true,
    },
  });
  const [questions, setQuestions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(!isNew);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [showQuestionForm, setShowQuestionForm] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [showPdfGenerator, setShowPdfGenerator] = useState(false);
  const [paperCount, setPaperCount] = useState(10);
  const [paperVariants, setPaperVariants] = useState([]);
  const [isGeneratingPapers, setIsGeneratingPapers] = useState(false);
  const [isDownloadingAllPapers, setIsDownloadingAllPapers] = useState(false);

  useEffect(() => {
    if (id) {
      loadQuiz();
    }
  }, [id]);

  // Auto-clear success message
  useEffect(() => {
    if (successMsg) {
      const t = setTimeout(() => setSuccessMsg(null), 3000);
      return () => clearTimeout(t);
    }
  }, [successMsg]);

  function sanitizeSettings(settings = {}) {
    return {
      timeLimit: settings?.timeLimit || null,
      shuffleQuestions: settings?.shuffleQuestions ?? true,
      showResults: settings?.showResults ?? true,
      allowBack: settings?.allowBack ?? true,
    };
  }

  async function loadQuiz() {
    try {
      const data = await api.get(`/api/quiz/${id}`);
      setQuiz({
        title: data.quiz.title,
        description: data.quiz.description || '',
        settings: sanitizeSettings(data.quiz.settings),
      });
      setQuestions(data.quiz.questions || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const payload = {
        ...quiz,
        settings: sanitizeSettings(quiz.settings),
      };

      if (isNew) {
        const data = await api.post('/api/quiz', payload);
        navigate(`/quizzes/${data.quiz.id}`, { replace: true });
      } else {
        await api.put(`/api/quiz/${id}`, payload);
        setSuccessMsg('Quiz saved successfully');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function updateSettings(key, value) {
    setQuiz(prev => ({
      ...prev,
      settings: { ...prev.settings, [key]: value },
    }));
  }

  // ---- Question CRUD ----

  async function addQuestion(questionData) {
    const data = await api.post(`/api/quiz/${id}/questions`, questionData);
    setQuestions(prev => [...prev, data.question]);
    setShowQuestionForm(false);
    setSuccessMsg('Question added');
  }

  async function updateQuestion(questionData) {
    const data = await api.put(
      `/api/quiz/${id}/questions/${editingQuestion.id}`,
      questionData
    );
    setQuestions(prev =>
      prev.map(q => q.id === editingQuestion.id ? { ...q, ...data.question } : q)
    );
    setEditingQuestion(null);
    setShowQuestionForm(false);
    setSuccessMsg('Question updated');
  }

  async function deleteQuestion(questionId) {
    if (!confirm('Delete this question? This cannot be undone.')) return;

    try {
      await api.delete(`/api/quiz/${id}/questions/${questionId}`);
      setQuestions(prev => prev.filter(q => q.id !== questionId));
      setSuccessMsg('Question deleted');
    } catch (err) {
      setError(err.message);
    }
  }

  function openAddQuestion() {
    setEditingQuestion(null);
    setShowQuestionForm(true);
  }

  function openEditQuestion(question) {
    setEditingQuestion(question);
    setShowQuestionForm(true);
  }

  function closeQuestionForm() {
    setShowQuestionForm(false);
    setEditingQuestion(null);
  }

  // ---- Drag & Drop Reorder ----

  async function handleDragEnd(result) {
    if (!result.destination) return;
    if (result.source.index === result.destination.index) return;

    const items = Array.from(questions);
    const [reordered] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, reordered);

    setQuestions(items);

    try {
      await api.put(`/api/quiz/${id}/questions/reorder`, {
        question_ids: items.map(q => q.id),
      });
    } catch (err) {
      // Revert on failure
      setQuestions(questions);
      setError('Failed to reorder questions');
    }
  }

  // ---- Import ----

  function handleImportComplete(data) {
    setShowImport(false);
    loadQuiz(); // Reload to get all questions with proper data
    setSuccessMsg(`Imported ${data.imported} question(s)`);
  }

  const buildQuestionPaperPdf = useCallback((variant) => {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 14;
    const contentWidth = pageWidth - (margin * 2);
    const quizTitle = quiz?.title || 'Quiz';
    const now = new Date();
    let y = 16;

    const ensureSpace = (requiredHeight = 14) => {
      if (y + requiredHeight <= pageHeight - margin) {
        return;
      }
      doc.addPage();
      y = 16;
    };

    const addWrappedText = (text, x, maxWidth, fontSize = 11, lineHeight = 6) => {
      doc.setFontSize(fontSize);
      const lines = doc.splitTextToSize(String(text ?? ''), maxWidth);
      doc.text(lines, x, y);
      y += lines.length * lineHeight;
    };

    doc.setFillColor(230, 238, 255);
    doc.roundedRect(margin, y - 6, contentWidth, 30, 3, 3, 'F');

    doc.setFont('helvetica', 'bold');
    addWrappedText(quizTitle, margin + 3, contentWidth - 6, 17, 8);

    doc.setFont('helvetica', 'normal');
    addWrappedText(`Question Set ${variant.index}`, margin + 3, contentWidth - 6, 10, 5);
    addWrappedText(
      `Generated: ${now.toLocaleDateString()} ${now.toLocaleTimeString()}`,
      margin + 3,
      contentWidth - 6,
      9,
      5
    );

    y += 3;
    doc.setDrawColor(216, 225, 240);
    doc.line(margin, y, pageWidth - margin, y);
    y += 8;

    variant.questions.forEach((question, qIndex) => {
      ensureSpace(22);

      const qType = String(question.type || 'multiple_choice');
      const maxPoints = Number(question.points || 1);
      const perQuestionTime = question.time_limit ? `${question.time_limit}s` : 'No per-question limit';

      doc.setFont('helvetica', 'bold');
      addWrappedText(
        `Q${qIndex + 1}. (${qType}) [${maxPoints} point${maxPoints > 1 ? 's' : ''}]`,
        margin,
        contentWidth,
        11,
        6
      );

      doc.setFont('helvetica', 'normal');
      addWrappedText(question.question_text || '(No question text)', margin + 2, contentWidth - 2, 11, 6);
      addWrappedText(`Time: ${perQuestionTime}`, margin + 2, contentWidth - 2, 9, 5);

      if (qType === 'short_answer') {
        ensureSpace(16);
        doc.setDrawColor(180, 190, 210);
        for (let line = 0; line < 3; line += 1) {
          const lineY = y + (line * 7);
          doc.line(margin + 2, lineY, pageWidth - margin - 2, lineY);
        }
        y += 24;
      } else {
        let optionLines = [];

        if (qType === 'true_false') {
          optionLines = ['A) True', 'B) False'];
        } else {
          const rawOptions = Array.isArray(question.options) ? question.options : [];
          optionLines = rawOptions
            .map((opt, optIndex) => {
              const label = String.fromCharCode(65 + optIndex);
              const text = normalizeOptionText(opt);
              return text ? `${label}) ${text}` : '';
            })
            .filter(Boolean);
        }

        optionLines.forEach((lineText) => {
          ensureSpace(8);
          doc.setFont('helvetica', 'normal');
          addWrappedText(lineText, margin + 6, contentWidth - 6, 10, 5);
        });

        y += 3;
      }
    });

    const safeQuizName = sanitizeFilePart(quizTitle, 'quiz');
    const fileName = `${safeQuizName}-set-${String(variant.index).padStart(2, '0')}.pdf`;

    return {
      blob: doc.output('blob'),
      fileName,
    };
  }, [quiz?.title]);

  const handleGenerateQuestionPapers = useCallback(async () => {
    const requested = Number.parseInt(String(paperCount), 10);
    const totalPapers = Number.isFinite(requested)
      ? Math.min(Math.max(requested, 1), 100)
      : 1;

    if (!questions.length) {
      setPaperVariants([]);
      setError('No questions found to generate PDFs.');
      return;
    }

    setIsGeneratingPapers(true);
    setError(null);

    try {
      const baseQuestions = [...questions].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
      const entropy = `${id || 'quiz'}-${Date.now()}-${Math.random()}`;
      const variants = Array.from({ length: totalPapers }, (_, index) => {
        const rng = createSeededRandom(`${entropy}-${index + 1}`);
        return {
          index: index + 1,
          questions: shuffleWithRandom(baseQuestions, rng),
        };
      });

      setPaperVariants(variants);
      setPaperCount(totalPapers);
      setSuccessMsg(`${totalPapers} question paper set(s) generated.`);
    } catch (err) {
      setError(err.message || 'Failed to generate question papers.');
    } finally {
      setIsGeneratingPapers(false);
    }
  }, [id, paperCount, questions]);

  const handleDownloadPaper = useCallback((variant) => {
    const { blob, fileName } = buildQuestionPaperPdf(variant);
    downloadBlob(blob, fileName);
  }, [buildQuestionPaperPdf]);

  const handleDownloadAllPapers = useCallback(async () => {
    if (!paperVariants.length) return;

    setIsDownloadingAllPapers(true);
    try {
      for (const variant of paperVariants) {
        const { blob, fileName } = buildQuestionPaperPdf(variant);
        downloadBlob(blob, fileName);
        // Small pause improves multi-download reliability in Electron shell.
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => window.setTimeout(resolve, 180));
      }
    } finally {
      setIsDownloadingAllPapers(false);
    }
  }, [paperVariants, buildQuestionPaperPdf]);

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p className="text-muted">Loading quiz...</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="page-title" style={{ marginBottom: 0 }}>
          {isNew ? 'Create New Quiz' : 'Edit Quiz'}
        </h1>
        <button
          className="btn btn-ghost"
          onClick={() => navigate('/quizzes')}
        >
          ← Back to Quizzes
        </button>
      </div>

      {error && <div className="alert alert-danger">⚠️ {error}</div>}
      {successMsg && <div className="alert alert-success">✅ {successMsg}</div>}

      <div className="grid grid-2">
        {/* Quiz Details */}
        <div className="card">
          <h2 className="card-title mb-4">Quiz Details</h2>
          <form onSubmit={handleSave}>
            <div className="form-group">
              <label className="form-label">Title *</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Chapter 5 Review"
                value={quiz.title}
                onChange={(e) => setQuiz(prev => ({ ...prev, title: e.target.value }))}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Description</label>
              <textarea
                className="form-input"
                placeholder="Optional description..."
                rows={3}
                style={{ resize: 'vertical' }}
                value={quiz.description}
                onChange={(e) => setQuiz(prev => ({ ...prev, description: e.target.value }))}
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : (isNew ? 'Create Quiz' : 'Save Changes')}
            </button>
          </form>
        </div>

        {/* Quiz Settings */}
        <div className="card">
          <h2 className="card-title mb-4">Settings</h2>

          <div className="form-group">
            <label className="form-label">Time Limit (minutes)</label>
            <input
              type="number"
              className="form-input"
              placeholder="No limit"
              min={0}
              value={quiz.settings.timeLimit ? quiz.settings.timeLimit / 60 : ''}
              onChange={(e) => updateSettings('timeLimit', e.target.value ? Number(e.target.value) * 60 : null)}
            />
            <small className="text-muted" style={{ fontSize: '0.8em' }}>
              Leave empty for no time limit
            </small>
          </div>

          <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <input
              type="checkbox"
              id="shuffle"
              checked={quiz.settings.shuffleQuestions}
              onChange={(e) => updateSettings('shuffleQuestions', e.target.checked)}
            />
            <label htmlFor="shuffle" style={{ cursor: 'pointer' }}>Shuffle Questions</label>
          </div>

          <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <input
              type="checkbox"
              id="showResults"
              checked={quiz.settings.showResults}
              onChange={(e) => updateSettings('showResults', e.target.checked)}
            />
            <label htmlFor="showResults" style={{ cursor: 'pointer' }}>Show Results to Students</label>
          </div>

        </div>
      </div>

      {/* Questions Section (only show for existing quizzes) */}
      {!isNew && (
        <div className="card mt-4">
          <div className="card-header">
            <span className="card-title">
              Questions ({questions.length})
            </span>
            <div className="actions">
              <button className="btn btn-ghost btn-sm" onClick={() => setShowImport(true)}>
                📥 Import
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowPdfGenerator(true)}>
                🧾 Download PDF
              </button>
              <button className="btn btn-primary btn-sm" onClick={openAddQuestion}>
                ➕ Add Question
              </button>
            </div>
          </div>

          {questions.length === 0 ? (
            <div className="empty-state">
              <div className="icon">❓</div>
              <p>No questions yet. Add questions manually or import from a file.</p>
              <div className="actions" style={{ justifyContent: 'center' }}>
                <button className="btn btn-primary" onClick={openAddQuestion}>
                  ➕ Add Question
                </button>
                <button className="btn btn-ghost" onClick={() => setShowImport(true)}>
                  📥 Import from File
                </button>
              </div>
            </div>
          ) : (
            <DragDropContext onDragEnd={handleDragEnd}>
              <Droppable droppableId="questions">
                {(provided) => (
                  <div
                    className="question-list"
                    {...provided.droppableProps}
                    ref={provided.innerRef}
                  >
                    {questions.map((question, index) => (
                      <Draggable
                        key={question.id}
                        draggableId={String(question.id)}
                        index={index}
                      >
                        {(provided, snapshot) => (
                          <div
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            className={`question-item ${snapshot.isDragging ? 'dragging' : ''}`}
                          >
                            <div
                              className="drag-handle"
                              {...provided.dragHandleProps}
                              title="Drag to reorder"
                            >
                              ⋮⋮
                            </div>

                            <div className="question-number">
                              {index + 1}
                            </div>

                            <div className="question-info">
                              <div className="question-text-preview">
                                {question.question_text?.trim()
                                  ? question.question_text
                                  : (question.image_path || question.image_url)
                                    ? '[Image-only question]'
                                    : '(No question text)'}
                              </div>
                              <div className="question-meta">
                                <span className="type-badge">
                                  {TYPE_ICONS[question.type]} {TYPE_LABELS[question.type]}
                                </span>
                                <span>{question.points || 1} pts</span>
                                {question.time_limit && (
                                  <span>⏱ {question.time_limit}s</span>
                                )}
                                {(question.image_path || question.image_url) && (
                                  <span>🖼 Image</span>
                                )}
                                {question.type === 'multiple_choice' && (
                                  <span>
                                    {Array.isArray(question.options) ? question.options.length : 0} options
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="question-actions">
                              <button
                                className="btn-icon"
                                onClick={() => openEditQuestion(question)}
                                title="Edit question"
                              >
                                ✏️
                              </button>
                              <button
                                className="btn-icon btn-icon-danger"
                                onClick={() => deleteQuestion(question.id)}
                                title="Delete question"
                              >
                                🗑️
                              </button>
                            </div>
                          </div>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>
          )}
        </div>
      )}

      {/* Question Form Modal */}
      {showQuestionForm && (
        <QuestionForm
          question={editingQuestion}
          onSave={editingQuestion ? updateQuestion : addQuestion}
          onClose={closeQuestionForm}
        />
      )}

      {/* Import Modal */}
      {showImport && (
        <ImportModal
          quizId={id}
          onImport={handleImportComplete}
          onClose={() => setShowImport(false)}
        />
      )}

      {/* Question Paper PDF Modal */}
      {showPdfGenerator && (
        <div className="modal-overlay" onClick={() => setShowPdfGenerator(false)}>
          <div className="modal-content modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>🧾 Randomized Question Papers (PDF)</h2>
              <button className="modal-close" onClick={() => setShowPdfGenerator(false)}>
                &times;
              </button>
            </div>

            <div className="modal-body">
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

            <div className="modal-footer">
              <button type="button" className="btn btn-ghost" onClick={() => setShowPdfGenerator(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
