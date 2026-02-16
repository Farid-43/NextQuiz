// packages/client/src/components/QuestionNav.jsx
// Question navigation component - dots/grid for jumping between questions
// Step 16: Student UI Components

import { useMemo } from 'react';
import '../styles/QuestionNav.css';

/**
 * QuestionNav - Navigation dots/grid for jumping between questions
 * Shows answered/unanswered status and current position
 */
function QuestionNav({ total, current, answers, questions, onSelect }) {
  // Determine display mode based on number of questions
  const displayMode = useMemo(() => {
    if (total <= 10) return 'dots';
    if (total <= 30) return 'compact';
    return 'mini';
  }, [total]);

  // Get answer status for each question
  const questionStatus = useMemo(() => {
    return questions.map((q, index) => ({
      index,
      id: q.id,
      isAnswered: !!answers[q.id],
      isCurrent: index === current,
    }));
  }, [questions, answers, current]);

  if (total === 0) return null;

  // Dots mode - show individual clickable dots
  if (displayMode === 'dots') {
    return (
      <div className="question-nav dots-mode">
        {questionStatus.map((q) => (
          <button
            key={q.id}
            className={`nav-dot ${q.isCurrent ? 'current' : ''} ${q.isAnswered ? 'answered' : ''}`}
            onClick={() => onSelect(q.index)}
            title={`Question ${q.index + 1}${q.isAnswered ? ' (answered)' : ''}`}
            aria-label={`Go to question ${q.index + 1}`}
            aria-current={q.isCurrent ? 'true' : undefined}
          >
            {q.index + 1}
          </button>
        ))}
      </div>
    );
  }

  // Compact mode - show numbers in a grid
  if (displayMode === 'compact') {
    return (
      <div className="question-nav compact-mode">
        <div className="nav-grid">
          {questionStatus.map((q) => (
            <button
              key={q.id}
              className={`nav-cell ${q.isCurrent ? 'current' : ''} ${q.isAnswered ? 'answered' : ''}`}
              onClick={() => onSelect(q.index)}
              title={`Question ${q.index + 1}${q.isAnswered ? ' (answered)' : ''}`}
              aria-label={`Go to question ${q.index + 1}`}
              aria-current={q.isCurrent ? 'true' : undefined}
            >
              {q.index + 1}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Mini mode - just show progress indicator
  return (
    <div className="question-nav mini-mode">
      <span className="nav-progress">
        {current + 1} / {total}
      </span>
      <div className="nav-mini-bar">
        <div 
          className="nav-mini-fill" 
          style={{ width: `${((current + 1) / total) * 100}%` }}
        />
      </div>
      <span className="nav-answered">
        {Object.keys(answers).length} answered
      </span>
    </div>
  );
}

export default QuestionNav;
