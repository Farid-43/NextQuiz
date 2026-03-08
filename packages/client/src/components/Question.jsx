// packages/client/src/components/Question.jsx
// Displays a single question with answer options
// Step 16: Enhanced with better UX and accessibility

import { useCallback, useEffect, useState } from 'react';
import '../styles/Question.css';

function Question({ question, index, total, selectedAnswer, onAnswer }) {
  const [localAnswer, setLocalAnswer] = useState(selectedAnswer || '');

  // Reset local answer when question changes
  useEffect(() => {
    setLocalAnswer(selectedAnswer || '');
  }, [question?.id, selectedAnswer]);

  // Handle option selection for multiple choice and true/false
  const handleOptionSelect = useCallback((value) => {
    onAnswer(value);
  }, [onAnswer]);

  // Handle text input for short answer with debounce
  const handleTextChange = useCallback((e) => {
    const value = e.target.value;
    setLocalAnswer(value);
  }, []);

  // Submit text answer on blur or enter
  const handleTextSubmit = useCallback(() => {
    if (localAnswer.trim()) {
      onAnswer(localAnswer.trim());
    }
  }, [localAnswer, onAnswer]);

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleTextSubmit();
    }
  }, [handleTextSubmit]);

  if (!question) {
    return <div className="question-empty">No question data</div>;
  }

  const renderOptions = () => {
    const questionType = question.type || question.question_type;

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
                  className={`option ${isSelected ? 'selected' : ''}`}
                  onClick={() => handleOptionSelect(letter)}
                  role="radio"
                  aria-checked={isSelected}
                >
                  <span className="option-letter">{letter}</span>
                  <span className="option-text">{optionText}</span>
                  {isSelected && <span className="option-check">✓</span>}
                </button>
              );
            })}
          </div>
        );

      case 'true_false':
        return (
          <div className="options-list true-false" role="radiogroup" aria-label="True or False">
            <button
              className={`option ${selectedAnswer === 'true' ? 'selected' : ''}`}
              onClick={() => handleOptionSelect('true')}
              role="radio"
              aria-checked={selectedAnswer === 'true'}
            >
              <span className="option-icon true-icon">✓</span>
              <span className="option-text">True</span>
              {selectedAnswer === 'true' && <span className="option-check">✓</span>}
            </button>
            <button
              className={`option ${selectedAnswer === 'false' ? 'selected' : ''}`}
              onClick={() => handleOptionSelect('false')}
              role="radio"
              aria-checked={selectedAnswer === 'false'}
            >
              <span className="option-icon false-icon">✗</span>
              <span className="option-text">False</span>
              {selectedAnswer === 'false' && <span className="option-check">✓</span>}
            </button>
          </div>
        );

      case 'short_answer':
        return (
          <div className="short-answer">
            <textarea
              value={localAnswer}
              onChange={handleTextChange}
              onBlur={handleTextSubmit}
              onKeyDown={handleKeyDown}
              placeholder="Type your answer here..."
              rows={4}
              aria-label="Your answer"
            />
            <p className="short-answer-hint">
              Press Enter or click outside to save your answer
            </p>
          </div>
        );

      default:
        return <p className="unknown-type">Unknown question type: {questionType}</p>;
    }
  };

  const questionText = question.text || question.question_text;
  const points = question.points || 1;

  return (
    <div className="question-card">
      <div className="question-header">
        <span className="question-number">
          Question {index + 1} of {total}
        </span>
        <span className="question-points">
          {points} {points === 1 ? 'point' : 'points'}
        </span>
      </div>

      <div className="question-content">
        <h2 className="question-text">{questionText}</h2>

        {question.hint && (
          <p className="question-hint">💡 Hint: {question.hint}</p>
        )}
      </div>

      <div className="question-options">
        {renderOptions()}
      </div>

      {selectedAnswer !== undefined && selectedAnswer !== null && selectedAnswer !== '' && (
        <div className="answer-saved">
          ✓ Answer saved
        </div>
      )}
    </div>
  );
}

export default Question;
