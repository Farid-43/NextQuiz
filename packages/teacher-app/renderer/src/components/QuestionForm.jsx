import { useEffect, useState } from 'react';

const QUESTION_TYPES = [
  { value: 'multiple_choice', label: 'Multiple Choice', icon: '🔤' },
  { value: 'true_false', label: 'True / False', icon: '✅' },
  { value: 'short_answer', label: 'Short Answer', icon: '✏️' },
];

const DEFAULT_OPTIONS = [
  { label: 'A', text: '' },
  { label: 'B', text: '' },
  { label: 'C', text: '' },
  { label: 'D', text: '' },
];

const TF_OPTIONS = [
  { label: 'A', text: 'True' },
  { label: 'B', text: 'False' },
];

export default function QuestionForm({ question, onSave, onClose }) {
  const isEditing = !!question;

  const [type, setType] = useState('multiple_choice');
  const [questionText, setQuestionText] = useState('');
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
  const [correctAnswer, setCorrectAnswer] = useState('');
  const [timerEnabled, setTimerEnabled] = useState(false);
  const [timeLimit, setTimeLimit] = useState(30);
  const [points, setPoints] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (question) {
      setType(question.type || 'multiple_choice');
      setQuestionText(question.question_text || '');
      setCorrectAnswer(question.correct_answer || '');
      setTimerEnabled(question.time_limit != null && question.time_limit > 0);
      setTimeLimit(question.time_limit > 0 ? question.time_limit : 30);
      setPoints(question.points || 1);

      if (question.type === 'true_false') {
        setOptions(TF_OPTIONS);
      } else if (question.type === 'multiple_choice') {
        const opts = Array.isArray(question.options) && question.options.length > 0
          ? question.options.map((o, i) => ({
              label: o.label || String.fromCharCode(65 + i),
              text: o.text || '',
            }))
          : DEFAULT_OPTIONS;
        setOptions(opts);
      } else {
        setOptions([]);
      }
    }
  }, [question]);

  function handleTypeChange(newType) {
    setType(newType);
    setCorrectAnswer('');

    if (newType === 'true_false') {
      setOptions(TF_OPTIONS);
    } else if (newType === 'multiple_choice') {
      setOptions(DEFAULT_OPTIONS);
    } else {
      setOptions([]);
    }
  }

  function updateOption(index, text) {
    setOptions(prev => prev.map((o, i) => i === index ? { ...o, text } : o));
  }

  function addOption() {
    if (options.length >= 6) return;
    const label = String.fromCharCode(65 + options.length);
    setOptions(prev => [...prev, { label, text: '' }]);
  }

  function removeOption(index) {
    if (options.length <= 2) return;
    const removed = options[index];
    const newOptions = options
      .filter((_, i) => i !== index)
      .map((o, i) => ({ ...o, label: String.fromCharCode(65 + i) }));
    setOptions(newOptions);

    // Clear correct answer if it was the removed option
    if (correctAnswer === removed.label) {
      setCorrectAnswer('');
    } else {
      // Re-map correct answer to new label
      const oldIdx = options.findIndex(o => o.label === correctAnswer);
      if (oldIdx >= 0) {
        const newIdx = oldIdx > index ? oldIdx - 1 : oldIdx;
        setCorrectAnswer(String.fromCharCode(65 + newIdx));
      }
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);

    // Validation
    if (!questionText.trim() || questionText.trim().length < 3) {
      setError('Question text is required (at least 3 characters)');
      return;
    }

    if (type === 'multiple_choice') {
      const filledOptions = options.filter(o => o.text.trim());
      if (filledOptions.length < 2) {
        setError('At least 2 options are required');
        return;
      }
      if (!correctAnswer) {
        setError('Please select the correct answer');
        return;
      }
      const correctOpt = options.find(o => o.label === correctAnswer);
      if (!correctOpt || !correctOpt.text.trim()) {
        setError('The correct answer option must have text');
        return;
      }
    }

    if (type === 'true_false' && !correctAnswer) {
      setError('Please select True or False as the correct answer');
      return;
    }

    // Short answer correct answer is optional — if left empty, all student answers go to manual review

    setSaving(true);
    try {
      const data = {
        type,
        question_text: questionText.trim(),
        options: type === 'multiple_choice'
          ? options.filter(o => o.text.trim()).map(o => ({ label: o.label, text: o.text.trim() }))
          : type === 'true_false'
            ? TF_OPTIONS
            : [],
        correct_answer: type === 'short_answer' ? (correctAnswer.trim() ? correctAnswer.trim().toLowerCase() : '') : correctAnswer,
        time_limit: timerEnabled ? Math.max(5, Math.min(300, timeLimit)) : null,
        points: Math.max(1, Math.min(100, points)),
      };

      await onSave(data);
    } catch (err) {
      setError(err.message || 'Failed to save question');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content modal-lg" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{isEditing ? 'Edit Question' : 'Add Question'}</h2>
          <button className="modal-close" onClick={onClose}>&times;</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && <div className="alert alert-danger">{error}</div>}

            {/* Question Type Selector */}
            <div className="form-group">
              <label className="form-label">Question Type</label>
              <div className="type-selector">
                {QUESTION_TYPES.map(t => (
                  <button
                    key={t.value}
                    type="button"
                    className={`type-option ${type === t.value ? 'active' : ''}`}
                    onClick={() => handleTypeChange(t.value)}
                  >
                    <span className="type-icon">{t.icon}</span>
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Question Text */}
            <div className="form-group">
              <label className="form-label">Question Text *</label>
              <textarea
                className="form-input"
                rows={3}
                placeholder="Enter your question here..."
                value={questionText}
                onChange={e => setQuestionText(e.target.value)}
                style={{ resize: 'vertical' }}
                autoFocus
              />
            </div>

            {/* Multiple Choice Options */}
            {type === 'multiple_choice' && (
              <div className="form-group">
                <label className="form-label">Answer Options</label>
                <div className="options-list">
                  {options.map((opt, index) => (
                    <div key={index} className="option-row">
                      <button
                        type="button"
                        className={`option-selector ${correctAnswer === opt.label ? 'correct' : ''}`}
                        onClick={() => setCorrectAnswer(opt.label)}
                        title={correctAnswer === opt.label ? 'Correct answer' : 'Click to mark as correct'}
                      >
                        {opt.label}
                      </button>
                      <input
                        type="text"
                        className="form-input"
                        placeholder={`Option ${opt.label}`}
                        value={opt.text}
                        onChange={e => updateOption(index, e.target.value)}
                      />
                      {options.length > 2 && (
                        <button
                          type="button"
                          className="btn-icon btn-icon-danger"
                          onClick={() => removeOption(index)}
                          title="Remove option"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {options.length < 6 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm mt-2"
                    onClick={addOption}
                  >
                    + Add Option
                  </button>
                )}
                <small className="text-muted" style={{ display: 'block', marginTop: '8px' }}>
                  Click a letter to mark it as the correct answer (highlighted in green)
                </small>
              </div>
            )}

            {/* True/False Selector */}
            {type === 'true_false' && (
              <div className="form-group">
                <label className="form-label">Correct Answer *</label>
                <div className="tf-selector">
                  <button
                    type="button"
                    className={`tf-option ${correctAnswer === 'true' ? 'correct' : ''}`}
                    onClick={() => setCorrectAnswer('true')}
                  >
                    ✅ True
                  </button>
                  <button
                    type="button"
                    className={`tf-option ${correctAnswer === 'false' ? 'correct' : ''}`}
                    onClick={() => setCorrectAnswer('false')}
                  >
                    ❌ False
                  </button>
                </div>
              </div>
            )}

            {/* Short Answer */}
            {type === 'short_answer' && (
              <div className="form-group">
                <label className="form-label">Correct Answer (optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Enter the correct answer or leave empty for manual review"
                  value={correctAnswer}
                  onChange={e => setCorrectAnswer(e.target.value)}
                />
                <small className="text-muted" style={{ display: 'block', marginTop: '6px' }}>
                  {correctAnswer.trim()
                    ? 'Student answers will be compared case-insensitively'
                    : 'All student answers will be sent to you for manual review'}
                </small>
              </div>
            )}

            {/* Time & Points Row */}
            <div className="form-row">
              <div className="form-group" style={{ flex: 1 }}>
                <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>⏱ Time Limit</span>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.85rem', fontWeight: 'normal', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={timerEnabled}
                      onChange={e => setTimerEnabled(e.target.checked)}
                    />
                    Enable
                  </label>
                </label>
                {timerEnabled ? (
                  <input
                    type="number"
                    className="form-input"
                    min={5}
                    max={300}
                    value={timeLimit}
                    onChange={e => setTimeLimit(Number(e.target.value))}
                    placeholder="Seconds (5-300)"
                  />
                ) : (
                  <div style={{ padding: '8px 12px', background: '#f5f7fa', borderRadius: '6px', color: '#999', fontSize: '0.9rem' }}>
                    No timer for this question
                  </div>
                )}
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label className="form-label">Points</label>
                <input
                  type="number"
                  className="form-input"
                  min={1}
                  max={100}
                  value={points}
                  onChange={e => setPoints(Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : isEditing ? 'Update Question' : 'Add Question'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
