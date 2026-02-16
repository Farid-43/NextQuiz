// packages/client/src/pages/Results.jsx
// Quiz results page
// Step 16: Full integration with Zustand stores

import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import useAuthStore from '../stores/authStore';
import useQuizStore from '../stores/quizStore';
import '../styles/Results.css';

function Results() {
  const navigate = useNavigate();

  // Auth store
  const { isAuthenticated } = useAuthStore();

  // Quiz store
  const results = useQuizStore((s) => s.results);
  const quizTitle = useQuizStore((s) => s.quizTitle);
  const questions = useQuizStore((s) => s.questions);
  const answers = useQuizStore((s) => s.answers);
  const resetQuiz = useQuizStore((s) => s.resetQuiz);

  // Redirect if not authenticated
  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login');
    }
  }, [isAuthenticated, navigate]);

  const handleBackToLobby = async () => {
    await resetQuiz();
    navigate('/lobby');
  };

  // Calculate local results if server results not available
  const displayResults = results || {
    score: 0,
    correct: 0,
    total: questions.length || 0,
    earnedPoints: 0,
    totalPoints: 0,
    passed: false,
    percentage: 0,
    details: [],
    message: 'Results pending - your answers were saved',
  };

  // Calculate percentage if not provided
  const percentage = displayResults.percentage || 
    (displayResults.total > 0 
      ? Math.round((displayResults.correct / displayResults.total) * 100) 
      : 0);

  // Generate details from local answers if not provided by server
  const details = displayResults.details?.length > 0 
    ? displayResults.details 
    : questions.map((q, index) => {
        const answer = answers[q.id];
        return {
          question: q.text || q.question_text || `Question ${index + 1}`,
          yourAnswer: answer?.answer || 'Not answered',
          correctAnswer: q.correct_answer || 'N/A',
          correct: answer?.answer === q.correct_answer,
          points: answer?.answer === q.correct_answer ? (q.points || 10) : 0,
          maxPoints: q.points || 10,
        };
      });

  return (
    <div className="results-page">
      <header className="results-header">
        <h1>🎯 Quiz Complete!</h1>
        {quizTitle && <p className="quiz-title">{quizTitle}</p>}
      </header>

      <main className="results-main">
        <div className="score-card">
          <div className={`score-circle ${displayResults.passed ? 'passed' : 'failed'}`}>
            <span className="score-value">{percentage}%</span>
            <span className="score-label">Score</span>
          </div>

          <div className="score-details">
            <div className="detail">
              <span className="detail-value">{displayResults.correct || 0}</span>
              <span className="detail-label">Correct</span>
            </div>
            <div className="detail">
              <span className="detail-value">{displayResults.total || questions.length}</span>
              <span className="detail-label">Total</span>
            </div>
            <div className="detail">
              <span className="detail-value">
                {displayResults.earnedPoints || displayResults.score || 0}/
                {displayResults.totalPoints || (questions.length * 10)}
              </span>
              <span className="detail-label">Points</span>
            </div>
          </div>

          <div className={`result-badge ${displayResults.passed ? 'passed' : 'failed'}`}>
            {displayResults.passed ? '✓ Passed' : '✗ Not Passed'}
          </div>

          {displayResults.message && (
            <p className="result-message">{displayResults.message}</p>
          )}
        </div>

        {details.length > 0 && (
          <div className="answers-review">
            <h2>📝 Answer Review</h2>
            <div className="answers-list">
              {details.map((item, index) => (
                <div key={index} className={`answer-item ${item.correct ? 'correct' : 'incorrect'}`}>
                  <div className="answer-header">
                    <span className="question-number">Q{index + 1}</span>
                    <span className={`status-badge ${item.correct ? 'correct' : 'incorrect'}`}>
                      {item.correct ? '✓' : '✗'}
                    </span>
                  </div>
                  <p className="question-text">{item.question}</p>
                  <div className="answer-details">
                    <p>
                      <strong>Your answer:</strong> {item.yourAnswer}
                    </p>
                    {!item.correct && (
                      <p className="correct-answer">
                        <strong>Correct answer:</strong> {item.correctAnswer}
                      </p>
                    )}
                    <p className="points">
                      <strong>Points:</strong> {item.points}/{item.maxPoints}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      <footer className="results-footer">
        <button onClick={handleBackToLobby} className="back-btn">
          ← Join Another Quiz
        </button>
      </footer>
    </div>
  );
}

export default Results;
