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
  const resetQuiz = useQuizStore((s) => s.reset);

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
    earned_points: 0,
    total_points: 0,
    passed: false,
    percentage: 0,
    details: [],
    message: 'Results pending - your answers were saved',
  };

  // Normalize earned/total points (handle both snake_case and camelCase)
  const earnedPoints = displayResults.earned_points ?? displayResults.earnedPoints ?? 0;
  const totalPoints = displayResults.total_points ?? displayResults.totalPoints ?? (questions.length * 10);

  // Calculate percentage if not provided
  const percentage = displayResults.percentage || displayResults.score ||
    (displayResults.total > 0 
      ? Math.round((displayResults.correct / displayResults.total) * 100) 
      : 0);

  // Determine pass/fail (default 50% threshold)
  const passed = displayResults.passed ?? (percentage >= 50);

  // Build a lookup map from question id to question object
  const questionMap = {};
  questions.forEach((q, i) => {
    questionMap[q.id] = { ...q, index: i };
  });

  // Normalize server details into a consistent format for rendering
  const normalizeDetail = (item, index) => {
    // Server sends: { question_id, student_answer, correct_answer, is_correct, points }
    // Client expects: { question, yourAnswer, correctAnswer, correct, points, maxPoints }
    const qId = item.question_id || item.questionId;
    const q = questionMap[qId];
    const studentAns = item.student_answer ?? item.yourAnswer ?? '';
    const correctAns = item.correct_answer ?? item.correctAnswer ?? '';
    const isCorrect = item.is_correct ?? item.correct ?? false;

    // Format the answer for display (handle object options like {label, text})
    const formatAnswer = (ans) => {
      if (ans === null || ans === undefined || ans === '') return 'Not answered';
      if (typeof ans === 'object') return ans.text || ans.label || JSON.stringify(ans);
      return String(ans);
    };

    // Try to find the option text for MC answers (server stores label like "A", "B")
    const resolveOptionText = (ans, question) => {
      if (!ans || !question?.options) return formatAnswer(ans);
      const strAns = String(ans);
      // If answer is an option label (A, B, C, D), find the matching option text
      const opt = question.options.find(o => 
        (typeof o === 'object' && (o.label === strAns || o.text === strAns)) ||
        o === strAns
      );
      if (opt && typeof opt === 'object') {
        return `${opt.label || ''}) ${opt.text || ''}`.trim();
      }
      return formatAnswer(ans);
    };

    return {
      question: q?.question_text || q?.text || item.question || `Question ${index + 1}`,
      yourAnswer: resolveOptionText(studentAns, q),
      correctAnswer: resolveOptionText(correctAns, q),
      correct: isCorrect,
      points: item.points ?? 0,
      maxPoints: q?.points || item.maxPoints || 10,
    };
  };

  // Generate details from server details or fall back to local answers
  const details = displayResults.details?.length > 0 
    ? displayResults.details.map(normalizeDetail)
    : questions.map((q, index) => {
        const answer = answers[q.id];
        return normalizeDetail({
          question_id: q.id,
          student_answer: answer?.answer || null,
          correct_answer: q.correct_answer || '',
          is_correct: answer?.answer != null && 
            String(answer.answer).toLowerCase().trim() === String(q.correct_answer || '').toLowerCase().trim(),
          points: (answer?.answer != null && 
            String(answer.answer).toLowerCase().trim() === String(q.correct_answer || '').toLowerCase().trim())
            ? (q.points || 10) : 0,
        }, index);
      });

  return (
    <div className="results-page">
      <header className="results-header">
        <h1>🎯 Quiz Complete!</h1>
        {quizTitle && <p className="quiz-title">{quizTitle}</p>}
      </header>

      <main className="results-main">
        <div className="score-card">
          <div className={`score-circle ${passed ? 'passed' : 'failed'}`}>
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
                {earnedPoints}/{totalPoints}
              </span>
              <span className="detail-label">Points</span>
            </div>
          </div>

          <div className={`result-badge ${passed ? 'passed' : 'failed'}`}>
            {passed ? '✓ Passed' : '✗ Not Passed'}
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
