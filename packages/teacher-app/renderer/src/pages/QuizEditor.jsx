import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd';
import { useEffect, useState } from 'react';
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
      passingScore: 50,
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

  async function loadQuiz() {
    try {
      const data = await api.get(`/api/quiz/${id}`);
      setQuiz({
        title: data.quiz.title,
        description: data.quiz.description || '',
        settings: data.quiz.settings || quiz.settings,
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
      if (isNew) {
        const data = await api.post('/api/quiz', quiz);
        navigate(`/quizzes/${data.quiz.id}`, { replace: true });
      } else {
        await api.put(`/api/quiz/${id}`, quiz);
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

          <div className="form-group">
            <label className="form-label">Passing Score (%)</label>
            <input
              type="number"
              className="form-input"
              min={0}
              max={100}
              value={quiz.settings.passingScore}
              onChange={(e) => updateSettings('passingScore', Number(e.target.value))}
            />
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

          <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <input
              type="checkbox"
              id="allowBack"
              checked={quiz.settings.allowBack}
              onChange={(e) => updateSettings('allowBack', e.target.checked)}
            />
            <label htmlFor="allowBack" style={{ cursor: 'pointer' }}>Allow Going Back</label>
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
    </div>
  );
}
