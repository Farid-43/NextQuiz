// packages/client/src/components/Question.jsx
// Displays a single question with answer options
// Step 16: Enhanced with better UX and accessibility

import { useCallback, useEffect, useState } from 'react';
import '../styles/Question.css';
import DrawingCanvas from './DrawingCanvas';
import QuestionImage from './QuestionImage';

function Question({
  question,
  index,
  total,
  selectedAnswer,
  selectedDrawingData = '',
  onAnswer,
  onDraftChange,
  onDrawingChange,
  locked = false,
}) {
  const [localAnswer, setLocalAnswer] = useState(selectedAnswer || '');
  const questionType = question?.type || question?.question_type;
  const isShortAnswerQuestion = questionType === 'short_answer';
  const hasDrawingCanvas = question?.canvas_enabled === true || Number(question?.canvas_enabled || 0) === 1;

  // Reset local answer when question changes
  useEffect(() => {
    const initialValue = selectedAnswer || '';
    setLocalAnswer(initialValue);

    if (isShortAnswerQuestion && typeof onDraftChange === 'function') {
      onDraftChange(String(initialValue));
    }
  }, [question?.id, selectedAnswer, isShortAnswerQuestion, onDraftChange]);

  // Handle option selection for multiple choice and true/false
  const handleOptionSelect = useCallback((value) => {
    if (locked) return;
    onAnswer(value);
  }, [onAnswer, locked]);

  // Handle text input for short answer with debounce
  const handleTextChange = useCallback((e) => {
    if (locked) return;
    const value = e.target.value;
    setLocalAnswer(value);
    if (typeof onDraftChange === 'function') {
      onDraftChange(value);
    }
  }, [onDraftChange, locked]);

  if (!question) {
    return <div className="question-empty">No question data</div>;
  }

  const renderOptions = () => {
    switch (questionType) {
      case 'multiple_choice':
        // Parse options if they're a JSON string
        let options = question.options;
        if (typeof options === 'string') {
          try {
            options = JSON.parse(options);
          } catch {
            options = [];
          }
        }

        return (
          <div className="options-list" role="radiogroup" aria-label="Answer options">
            {options?.map((option, i) => {
              const letter = String.fromCharCode(65 + i); // A, B, C, D
              const isSelected = selectedAnswer === letter || selectedAnswer === i;
              // option can be a string or an object {label, text}
              const optionText = typeof option === 'object' ? (option.text || option.label || JSON.stringify(option)) : option;
              return (
                <button
                  key={i}
                  className={`option ${isSelected ? 'selected' : ''} ${locked ? 'locked' : ''}`}
                  onClick={() => handleOptionSelect(letter)}
                  role="radio"
                  aria-checked={isSelected}
                  disabled={locked}
                >
                  <span className="option-letter">{letter}</span>
                  <span className="option-text">{optionText}</span>
                  {isSelected && <span className="option-check">{locked ? '🔒' : '✓'}</span>}
                </button>
              );
            })}
          </div>
        );

      case 'true_false':
        return (
          <div className="options-list true-false" role="radiogroup" aria-label="True or False">
            <button
              className={`option ${selectedAnswer === 'true' ? 'selected' : ''} ${locked ? 'locked' : ''}`}
              onClick={() => handleOptionSelect('true')}
              role="radio"
              aria-checked={selectedAnswer === 'true'}
              disabled={locked}
            >
              <span className="option-icon true-icon">✓</span>
              <span className="option-text">True</span>
              {selectedAnswer === 'true' && <span className="option-check">{locked ? '🔒' : '✓'}</span>}
            </button>
            <button
              className={`option ${selectedAnswer === 'false' ? 'selected' : ''} ${locked ? 'locked' : ''}`}
              onClick={() => handleOptionSelect('false')}
              role="radio"
              aria-checked={selectedAnswer === 'false'}
              disabled={locked}
            >
              <span className="option-icon false-icon">✗</span>
              <span className="option-text">False</span>
              {selectedAnswer === 'false' && <span className="option-check">{locked ? '🔒' : '✓'}</span>}
            </button>
          </div>
        );

      case 'short_answer':
        return (
          <div className="short-answer">
            <textarea
              value={localAnswer}
              onChange={handleTextChange}
              placeholder={locked ? '' : 'Type your answer here...'}
              rows={4}
              aria-label="Your answer"
              disabled={locked}
              className={locked ? 'locked' : ''}
            />
            {!locked && (
              <p className="short-answer-hint">
                Your final short answer is saved when you click Next or Finish.
              </p>
            )}
          </div>
        );

      default:
        return <p className="unknown-type">Unknown question type: {questionType}</p>;
    }
  };

  const questionText = (question.text || question.question_text || '').trim();
  const hasQuestionText = questionText.length > 0;
  const hasQuestionImage = Boolean(
    question.image_url || question.image_path || question.imageUrl || question.imagePath
  );
  const points = question.points || 1;

  return (
    <div className={`question-card ${locked ? 'question-locked' : ''}`}>
      <div className="question-header">
        <span className="question-number">
          Question {index + 1} of {total}
        </span>
        <span className="question-points">
          {points} {points === 1 ? 'point' : 'points'}
        </span>
      </div>

      <div className="question-content">
        {hasQuestionImage && <QuestionImage question={question} />}

        {hasQuestionText ? (
          <h2 className="question-text">{questionText}</h2>
        ) : hasQuestionImage ? (
          <p className="question-text image-only">Use the image to answer this question.</p>
        ) : (
          <p className="question-text missing-content">Question content unavailable.</p>
        )}

        {question.hint && (
          <p className="question-hint">💡 Hint: {question.hint}</p>
        )}
      </div>

      <div className="question-options">
        {renderOptions()}
      </div>

      {hasDrawingCanvas && (
        <DrawingCanvas
          value={selectedDrawingData}
          onChange={onDrawingChange}
          locked={locked}
        />
      )}

      {locked && ((selectedAnswer !== undefined && selectedAnswer !== null && selectedAnswer !== '') || selectedDrawingData) && (
        <div className="answer-locked-notice">
          🔒 Answer locked — cannot be changed
        </div>
      )}

      {!locked && ((selectedAnswer !== undefined && selectedAnswer !== null && selectedAnswer !== '') || selectedDrawingData) && (
        <div className="answer-saved">
          ✓ Answer saved
        </div>
      )}
    </div>
  );
}

export default Question;
