// packages/client/src/pages/Results.jsx
// Quiz results page
// Step 16: Full integration with Zustand stores

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { syncState } from '../services/socket';
import useAuthStore from '../stores/authStore';
import useQuizStore from '../stores/quizStore';
import '../styles/Results.css';

function resolveImageUrl(pathOrUrl) {
  if (!pathOrUrl || typeof pathOrUrl !== 'string') return null;
  if (pathOrUrl.startsWith('data:')) {
    return pathOrUrl;
  }
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
    return pathOrUrl;
  }
  if (pathOrUrl.startsWith('/')) {
    return pathOrUrl;
  }
  return `/media/questions/${pathOrUrl}`;
}

function ReviewQuestionImage({ src, alt }) {
  const [hasError, setHasError] = useState(false);

  if (!src) return null;

  if (hasError) {
    return (
      <div className="results-question-image-fallback" role="status" aria-live="polite">
        Image unavailable for this question.
      </div>
    );
  }

  return (
    <div className="results-question-image-wrap">
      <img
        src={src}
        alt={alt || 'Question image'}
        className="results-question-image"
        loading="lazy"
        decoding="async"
        onError={() => setHasError(true)}
      />
    </div>
  );
}

function Results() {
  const navigate = useNavigate();

  // Auth store
  const { isAuthenticated, user } = useAuthStore();

  // Quiz store
  const status = useQuizStore((s) => s.status);
  const session = useQuizStore((s) => s.session);
  const results = useQuizStore((s) => s.results);
  const quizTitle = useQuizStore((s) => s.quizTitle);
  const questions = useQuizStore((s) => s.questions);
  const endQuiz = useQuizStore((s) => s.endQuiz);
  const markSubmitted = useQuizStore((s) => s.markSubmitted);
  const resetQuiz = useQuizStore((s) => s.reset);
  const [isLoadingFinalResults, setIsLoadingFinalResults] = useState(false);
  const [finalResultsError, setFinalResultsError] = useState('');
  const hasReleasedResults = typeof results?.score === 'number' || Array.isArray(results?.details);

  // Redirect if not authenticated
  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login');
    }
  }, [isAuthenticated, navigate]);

  const teacherEndedSession = session?.status === 'ended';
  const canShowResultsScreen = status === 'kicked'
    || status === 'finished';

  // Block premature result view until the teacher ends the session.
  useEffect(() => {
    if (!isAuthenticated) return;

    if (canShowResultsScreen) {
      return;
    }

    const code = session?.sessionCode || session?.session_code || session?.code;
    navigate(code ? `/quiz/${code}` : '/lobby');
  }, [canShowResultsScreen, isAuthenticated, session, navigate]);

  // If the teacher has ended the quiz but this client only has a pending state,
  // fetch the released result payload and promote the store to "finished".
  useEffect(() => {
    if (
      !isAuthenticated
      || !canShowResultsScreen
      || status === 'kicked'
      || !teacherEndedSession
      || hasReleasedResults
    ) {
      return;
    }

    let cancelled = false;

    const loadFinalResults = async () => {
      setIsLoadingFinalResults(true);
      setFinalResultsError('');

      try {
        const syncResponse = await syncState();
        if (cancelled) return;

        if (syncResponse?.final_results) {
          await endQuiz({
            ...syncResponse.final_results,
            message: syncResponse.final_results.message || 'Quiz ended by teacher',
          });
          return;
        }

        await markSubmitted(
          'Quiz ended by teacher. Final results are still being prepared.',
          null,
          'ended'
        );
        setFinalResultsError('Final results are not ready yet.');
      } catch (error) {
        if (cancelled) return;
        setFinalResultsError(error?.message || 'Could not load final results yet.');
      } finally {
        if (!cancelled) {
          setIsLoadingFinalResults(false);
        }
      }
    };

    loadFinalResults();

    return () => {
      cancelled = true;
    };
  }, [canShowResultsScreen, hasReleasedResults, isAuthenticated, status, teacherEndedSession, endQuiz, markSubmitted]);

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
    const drawingData = item.drawing_data || item.drawingData || null;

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
      questionImageUrl: resolveImageUrl(
        q?.image_url || q?.imageUrl || item.image_url || item.imageUrl || q?.image_path || item.image_path
      ),
      questionImageAlt: q?.image_alt || q?.imageAlt || item.image_alt || item.imageAlt || null,
      yourAnswer: drawingData && (studentAns === null || studentAns === undefined || studentAns === '')
        ? 'Drawing submitted'
        : resolveOptionText(studentAns, q),
      drawingData,
      correctAnswer: resolveOptionText(correctAns, q),
      correct: isCorrect,
      points: item.points ?? 0,
      maxPoints: q?.points || item.maxPoints || 1,
      needsReview: item.needs_review || false,
      type: item.type || q?.type || 'multiple_choice',
    };
  };

  // Only use server-provided details; client question payload does not include correct answers.
  const details = Array.isArray(displayResults.details) && displayResults.details.length > 0
    ? displayResults.details.map(normalizeDetail)
    : [];

  // Split results: instant (MC/TF) vs pending (short answer needing review)
  const pendingItems = details.filter(d => d.needsReview);
  const gradedItems = details.filter(d => !d.needsReview);
  const hasPending = pendingItems.length > 0;

  // Instant score = earned from graded items only
  const instantEarned = gradedItems.reduce((sum, d) => sum + d.points, 0);
  const instantMax = gradedItems.reduce((sum, d) => sum + d.maxPoints, 0);
  const pendingMax = pendingItems.reduce((sum, d) => sum + d.maxPoints, 0);
  const instantPercent = totalPoints > 0 ? Math.round((instantEarned / totalPoints) * 100) : 0;
  const instantPassed = instantPercent >= 50;

  if (teacherEndedSession && !hasReleasedResults) {
    return (
      <div className="results-page">
        <header className="results-header">
          <h1>Loading Results...</h1>
          {quizTitle && <p className="quiz-title">{quizTitle}</p>}
          <p className="quiz-title">Roll: {user?.roll_number || 'N/A'}</p>
        </header>

        <main className="results-main">
          <div className="score-card">
            <div className="results-loading">
              {isLoadingFinalResults && <div className="spinner"></div>}
              <p>{displayResults.message || 'Final results are loading...'}</p>
            </div>
            {finalResultsError && (
              <p className="result-message">{finalResultsError}</p>
            )}
          </div>
        </main>

        <footer className="results-footer">
          <button onClick={handleBackToLobby} className="back-btn">
            Back to Lobby
          </button>
        </footer>
      </div>
    );
  }

  return (
    <div className="results-page">
      <header className="results-header">
        <h1>🎯 Quiz Complete!</h1>
        {quizTitle && <p className="quiz-title">{quizTitle}</p>}
        <p className="quiz-title">Roll: {user?.roll_number || 'N/A'}</p>
      </header>

      <main className="results-main">
        <div className="score-card">
          {hasPending ? (
            <>
              <div className={`score-circle ${instantPassed ? 'passed' : 'failed'}`}>
                <span className="score-value">{instantPercent}%</span>
                <span className="score-label">Score so far</span>
              </div>

              <div className="score-details">
                <div className="detail">
                  <span className="detail-value">{gradedItems.filter(d => d.correct).length}</span>
                  <span className="detail-label">Correct</span>
                </div>
                <div className="detail">
                  <span className="detail-value">{displayResults.total || questions.length}</span>
                  <span className="detail-label">Total</span>
                </div>
                <div className="detail">
                  <span className="detail-value">
                    {instantEarned}/{totalPoints}
                  </span>
                  <span className="detail-label">Points</span>
                </div>
              </div>

              <div className="pending-notice" style={{
                background: '#fff8e1', border: '1px solid #ffe082', borderRadius: '8px',
                padding: '12px 16px', marginTop: '12px', textAlign: 'center'
              }}>
                <p style={{ margin: 0, fontWeight: 600, color: '#f57f17' }}>
                  ⏳ {pendingItems.length} short answer question{pendingItems.length > 1 ? 's' : ''} pending teacher review
                </p>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#666' }}>
                  {pendingMax} more point{pendingMax > 1 ? 's' : ''} possible — your score will update after review
                </p>
              </div>
            </>
          ) : (
            <>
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
            </>
          )}

          {displayResults.message && (
            <p className="result-message">{displayResults.message}</p>
          )}
        </div>

        {details.length > 0 && (
          <div className="answers-review">
            <h2>📝 Answer Review</h2>
            <div className="answers-list">
              {details.map((item, index) => (
                <div key={index} className={`answer-item ${item.needsReview ? 'pending' : item.correct ? 'correct' : 'incorrect'}`}>
                  <div className="answer-header">
                    <span className="question-number">Q{index + 1}</span>
                    <span className={`status-badge ${item.needsReview ? 'pending' : item.correct ? 'correct' : 'incorrect'}`}>
                      {item.needsReview ? '⏳' : item.correct ? '✓' : '✗'}
                    </span>
                  </div>
                  <p className="question-text">{item.question}</p>
                  {item.questionImageUrl && (
                    <ReviewQuestionImage
                      src={item.questionImageUrl}
                      alt={item.questionImageAlt || item.question}
                    />
                  )}
                  <div className="answer-details">
                    <p>
                      <strong>Your answer:</strong>
                    </p>
                    <p className={item.type === 'short_answer' ? 'answer-multiline' : ''}>
                      {item.yourAnswer}
                    </p>
                    {item.drawingData && (
                      <div className="results-drawing-wrap">
                        <img
                          src={item.drawingData}
                          alt="Your drawing answer"
                          className="results-drawing-image"
                          loading="lazy"
                          decoding="async"
                        />
                      </div>
                    )}
                    {item.needsReview ? (
                      <p className="pending-review" style={{ color: '#ffab00', fontStyle: 'italic' }}>
                        Pending teacher review
                      </p>
                    ) : (
                      <>
                        {!item.correct && (
                          <>
                            <p className="correct-answer">
                              <strong>Correct answer:</strong>
                            </p>
                            <p className={`correct-answer ${item.type === 'short_answer' ? 'answer-multiline' : ''}`}>
                              {item.correctAnswer}
                            </p>
                          </>
                        )}
                        <p className="points">
                          <strong>Points:</strong> {item.points}/{item.maxPoints}
                        </p>
                      </>
                    )}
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
