import { useEffect, useRef, useState } from 'react';
import api from '../services/api';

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

const SERVER_BASE_URL = 'http://localhost:3000';
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function toAbsoluteImageUrl(pathOrUrl) {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
    return pathOrUrl;
  }
  if (pathOrUrl.startsWith('/')) {
    return `${SERVER_BASE_URL}${pathOrUrl}`;
  }
  return `${SERVER_BASE_URL}/media/questions/${pathOrUrl}`;
}

function extractImagePath(question) {
  if (question?.image_path) return question.image_path;
  if (!question?.image_url) return null;
  const cleanUrl = question.image_url.split('?')[0];
  const segments = cleanUrl.split('/').filter(Boolean);
  return segments.length > 0 ? segments[segments.length - 1] : null;
}

function normalizeExistingImage(question) {
  const imagePath = extractImagePath(question);
  if (!imagePath) return null;

  return {
    image_path: imagePath,
    image_alt: question.image_alt || null,
    image_mime: question.image_mime || null,
    image_size: question.image_size || null,
    image_width: question.image_width || null,
    image_height: question.image_height || null,
    image_hash: question.image_hash || null,
    url: toAbsoluteImageUrl(question.image_url || imagePath),
  };
}

export default function QuestionForm({ question, onSave, onClose }) {
  const isEditing = !!question;
  const fileInputRef = useRef(null);

  const [type, setType] = useState('multiple_choice');
  const [questionText, setQuestionText] = useState('');
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
  const [correctAnswer, setCorrectAnswer] = useState('');
  const [timerEnabled, setTimerEnabled] = useState(false);
  const [timeLimit, setTimeLimit] = useState(30);
  const [points, setPoints] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [dragActive, setDragActive] = useState(false);

  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [existingImage, setExistingImage] = useState(null);
  const [imageRemoved, setImageRemoved] = useState(false);
  const [imageAlt, setImageAlt] = useState('');
  const [imageError, setImageError] = useState(null);
  const [canvasEnabled, setCanvasEnabled] = useState(false);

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

      const existing = normalizeExistingImage(question);
      setExistingImage(existing);
      setImagePreview(existing?.url || null);
      setImageAlt(question.image_alt || '');
      setCanvasEnabled(question.canvas_enabled === true || Number(question.canvas_enabled || 0) === 1);
      setImageRemoved(false);
      setImageFile(null);
      setImageError(null);
      return;
    }

    setType('multiple_choice');
    setQuestionText('');
    setOptions(DEFAULT_OPTIONS);
    setCorrectAnswer('');
    setTimerEnabled(false);
    setTimeLimit(30);
    setPoints(1);
    setImageFile(null);
    setImagePreview(null);
    setExistingImage(null);
    setImageRemoved(false);
    setImageAlt('');
    setImageError(null);
    setCanvasEnabled(false);
  }, [question]);

  useEffect(() => {
    return () => {
      if (imagePreview && imagePreview.startsWith('blob:')) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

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

  function validateImageFile(file) {
    if (!file) return 'No file selected';

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      return 'Invalid file type. Use JPG, PNG, WebP, or GIF';
    }

    if (file.size > MAX_IMAGE_BYTES) {
      return 'File too large. Maximum size is 2 MB';
    }

    return null;
  }

  function updatePreviewUrl(nextUrl) {
    setImagePreview((prev) => {
      if (prev && prev.startsWith('blob:')) {
        URL.revokeObjectURL(prev);
      }
      return nextUrl;
    });
  }

  function handleImageFile(file) {
    const validationError = validateImageFile(file);
    if (validationError) {
      setImageError(validationError);
      return;
    }

    setImageError(null);
    setImageFile(file);
    setImageRemoved(false);
    updatePreviewUrl(URL.createObjectURL(file));
  }

  function handleImageDrop(e) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleImageFile(file);
    }
  }

  function handleRemoveImage() {
    setImageFile(null);
    setExistingImage(null);
    setImageRemoved(true);
    setImageError(null);
    setImageAlt('');
    updatePreviewUrl(null);
  }

  function getCurrentImageMetadata(uploadedImage) {
    if (uploadedImage) {
      return {
        image_path: uploadedImage.path || null,
        image_mime: uploadedImage.mime || null,
        image_size: uploadedImage.size || null,
        image_width: uploadedImage.width || null,
        image_height: uploadedImage.height || null,
        image_hash: uploadedImage.hash || null,
      };
    }

    if (imageRemoved) {
      return {
        image_path: null,
        image_mime: null,
        image_size: null,
        image_width: null,
        image_height: null,
        image_hash: null,
      };
    }

    if (existingImage?.image_path) {
      return {
        image_path: existingImage.image_path,
        image_mime: existingImage.image_mime,
        image_size: existingImage.image_size,
        image_width: existingImage.image_width,
        image_height: existingImage.image_height,
        image_hash: existingImage.image_hash,
      };
    }

    return {
      image_path: null,
      image_mime: null,
      image_size: null,
      image_width: null,
      image_height: null,
      image_hash: null,
    };
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);

    // Validation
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
      let uploadedImage = null;

      if (imageFile) {
        const uploadResult = await api.upload('/api/quiz/media/upload', imageFile, 'image');
        if (!uploadResult?.success || !uploadResult?.image) {
          throw new Error(uploadResult?.error || 'Image upload failed');
        }
        uploadedImage = uploadResult.image;
      }

      const imageMeta = getCurrentImageMetadata(uploadedImage);
      const hasText = questionText.trim().length >= 1;
      const hasImage = !!imageMeta.image_path;

      if (!hasText && !hasImage) {
        setError('Question must have text, image, or both');
        return;
      }

      const data = {
        type,
        question_text: hasText ? questionText.trim() : '',
        options: type === 'multiple_choice'
          ? options.filter(o => o.text.trim()).map(o => ({ label: o.label, text: o.text.trim() }))
          : type === 'true_false'
            ? TF_OPTIONS
            : [],
        correct_answer: type === 'short_answer' ? (correctAnswer.trim() ? correctAnswer.trim().toLowerCase() : '') : correctAnswer,
        time_limit: timerEnabled ? Math.max(5, Math.min(300, timeLimit)) : null,
        points: Math.max(1, Math.min(100, points)),
        image_path: imageMeta.image_path,
        image_alt: hasImage && imageAlt.trim() ? imageAlt.trim() : null,
        image_mime: imageMeta.image_mime,
        image_size: imageMeta.image_size,
        image_width: imageMeta.image_width,
        image_height: imageMeta.image_height,
        image_hash: imageMeta.image_hash,
        canvas_enabled: canvasEnabled,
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
              <label className="form-label">Question Text</label>
              <textarea
                className="form-input"
                rows={3}
                placeholder="Enter question text (optional when using image)..."
                value={questionText}
                onChange={e => setQuestionText(e.target.value)}
                style={{ resize: 'vertical' }}
                autoFocus
              />
              <small className="text-muted question-form-hint">
                Enter text, add an image below, or both.
              </small>
            </div>

            {/* Question Image */}
            <div className="form-group">
              <label className="form-label">Question Image (optional)</label>
              <div
                className={`image-uploader ${dragActive ? 'drag-active' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) {
                    setDragActive(false);
                  }
                }}
                onDrop={handleImageDrop}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      handleImageFile(file);
                    }
                    e.target.value = '';
                  }}
                  hidden
                />

                {imagePreview ? (
                  <div className="image-preview-container">
                    <img src={imagePreview} alt="Question preview" className="image-preview" />
                    <div className="image-preview-actions">
                      {existingImage && !imageFile && !imageRemoved && (
                        <span className="image-badge">Existing image</span>
                      )}
                      {imageFile && (
                        <span className="image-badge image-badge-new">New image selected</span>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={handleRemoveImage}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className="image-upload-placeholder"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <div className="image-upload-icon">📷</div>
                    <p>Drop image here or click to upload</p>
                    <small>JPG, PNG, WebP, GIF - Max 2 MB</small>
                  </div>
                )}
              </div>

              {imageError && <div className="image-upload-error">{imageError}</div>}
            </div>

            <div className="form-group">
              <label className="form-label">Image Alt Text (optional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="Describe the image for accessibility"
                value={imageAlt}
                onChange={(e) => setImageAlt(e.target.value)}
              />
              <small className="text-muted question-form-hint">
                Alt text helps if the image cannot be displayed and improves accessibility.
              </small>
            </div>

            <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <input
                type="checkbox"
                id="canvasEnabled"
                checked={canvasEnabled}
                onChange={(e) => setCanvasEnabled(e.target.checked)}
              />
              <label htmlFor="canvasEnabled" style={{ cursor: 'pointer' }}>
                Enable drawing canvas for student answer
              </label>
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
