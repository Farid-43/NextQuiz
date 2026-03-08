// packages/client/src/pages/Quiz.jsx
// Main quiz taking page
// Step 16: Full integration with Zustand stores and Socket.io

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ConnectionStatus from '../components/ConnectionStatus';
import Question from '../components/Question';
import QuestionNav from '../components/QuestionNav';
import Timer from '../components/Timer';
import { navigateToQuestion, finishQuiz as socketFinishQuiz, submitAnswer } from '../services/socket';
import useAuthStore from '../stores/authStore';
import useConnectionStore from '../stores/connectionStore';
import useQuizStore from '../stores/quizStore';
import '../styles/Quiz.css';

function Quiz() {
  const navigate = useNavigate();

  // Auth store
  const { isAuthenticated } = useAuthStore();

  // Connection store
  const { isConnected, isOnline } = useConnectionStore();

  // Quiz store - select individual values to prevent unnecessary rerenders
  const session = useQuizStore((s) => s.session);
  const quizTitle = useQuizStore((s) => s.quizTitle);
  const questions = useQuizStore((s) => s.questions);
  const currentIndex = useQuizStore((s) => s.currentIndex);
  const answers = useQuizStore((s) => s.answers);
  const status = useQuizStore((s) => s.status);
  const startedAt = useQuizStore((s) => s.startedAt);
  const timeLimit = useQuizStore((s) => s.timeLimit);
  const results = useQuizStore((s) => s.results);
  
  // Quiz store actions
  const nextQuestion = useQuizStore((s) => s.nextQuestion);
  const prevQuestion = useQuizStore((s) => s.prevQuestion);
  const goToQuestion = useQuizStore((s) => s.goToQuestion);
  const endQuiz = useQuizStore((s) => s.endQuiz);

  // Computed values
  const currentQuestion = useMemo(() => questions[currentIndex], [questions, currentIndex]);
  const answeredCount = useMemo(() => Object.keys(answers).length, [answers]);
  const progress = useMemo(
    () => (questions.length > 0 ? (answeredCount / questions.length) * 100 : 0),
    [answeredCount, questions.length]
  );

  // Redirect if not authenticated
  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login');
    }
  }, [isAuthenticated, navigate]);

  // Redirect if no session or no questions loaded
  useEffect(() => {
    if (status === 'idle' || (!session && status !== 'finished')) {
      navigate('/lobby');
      return;
    }
    // If active but no questions, something went wrong - go back to lobby to rejoin
    if (status === 'active' && questions.length === 0) {
      console.warn('⚠️ Active quiz but no questions loaded, redirecting to lobby');
      navigate('/lobby');
    }
  }, [status, session, questions.length, navigate]);

  // Navigate to results when quiz is finished
  useEffect(() => {
    if (status === 'finished' && results) {
      navigate('/results');
    }
  }, [status, results, navigate]);

  // Handle answer submission
  const handleAnswer = useCallback(async (answer) => {
    if (!currentQuestion) return;
    await submitAnswer(currentQuestion.id, answer);
  }, [currentQuestion]);

  // Handle question navigation
  const handlePrev = useCallback(async () => {
    await prevQuestion();
    navigateToQuestion(currentIndex - 1);
  }, [prevQuestion, currentIndex]);

  const handleNext = useCallback(async () => {
    await nextQuestion();
    navigateToQuestion(currentIndex + 1);
  }, [nextQuestion, currentIndex]);

  const handleQuestionSelect = useCallback(async (index) => {
    await goToQuestion(index);
    navigateToQuestion(index);
  }, [goToQuestion]);

  // Handle quiz finish
  const handleFinish = useCallback(async () => {
    const unansweredCount = questions.length - answeredCount;

    if (unansweredCount > 0) {
      const confirm = window.confirm(
        `You have ${unansweredCount} unanswered question${unansweredCount > 1 ? 's' : ''}. Submit anyway?`
      );
      if (!confirm) return;
    }

    try {
      await socketFinishQuiz();
    } catch (err) {
      console.error('Error finishing quiz:', err);
      // Navigate anyway if offline - results will sync later
      if (!isConnected) {
        await endQuiz({
          score: 0,
          correct: 0,
          total: questions.length,
          message: 'Submitted offline - results will sync when connected',
        });
        navigate('/results');
      }
    }
  }, [questions.length, answeredCount, isConnected, endQuiz, navigate]);

  // Handle time up (quiz-wide timer)
  const handleTimeUp = useCallback(async () => {
    console.log('⏰ Time is up!');
    await socketFinishQuiz();
  }, []);

  // Per-question timer: auto-advance when individual question time expires
  const [questionStartTime, setQuestionStartTime] = useState(null);

  // Track current question's time_limit
  const currentQuestionTimeLimit = useMemo(
    () => currentQuestion?.time_limit || null,
    [currentQuestion]
  );

  // Reset question timer when navigating to a new question
  useEffect(() => {
    if (status === 'active' && currentQuestion) {
      setQuestionStartTime(Date.now());
    }
  }, [currentIndex, status, currentQuestion?.id]);

  // Handle per-question time up
  const handleQuestionTimeUp = useCallback(async () => {
    console.log(`⏰ Question ${currentIndex + 1} time expired`);
    if (currentIndex < questions.length - 1) {
      // Auto-advance to next question
      const newIndex = currentIndex + 1;
      await goToQuestion(newIndex);
      navigateToQuestion(newIndex);
    } else {
      // Last question — auto-finish
      await socketFinishQuiz();
    }
  }, [currentIndex, questions.length, goToQuestion]);

  // If waiting for quiz to start, show waiting screen
  if (status === 'waiting') {
    return (
      <div className="quiz-waiting">
        <ConnectionStatus />
        <div className="waiting-card">
          <h2>⏳ Waiting for Quiz to Start</h2>
          <p className="quiz-name">{quizTitle || 'Quiz'}</p>
          <div className="waiting-animation">
            <div className="dot"></div>
            <div className="dot"></div>
            <div className="dot"></div>
          </div>
          <p>Your teacher will start the quiz soon...</p>
          <button onClick={() => navigate('/lobby')} className="back-btn">
            ← Back to Lobby
          </button>
        </div>
      </div>
    );
  }

  // If paused, show paused screen
  if (status === 'paused') {
    return (
      <div className="quiz-paused">
        <ConnectionStatus />
        <div className="paused-card">
          <h2>⏸️ Quiz Paused</h2>
          <p>The teacher has paused the quiz.</p>
          <p>Your progress has been saved.</p>
          <p className="answered-info">
            Answered: {answeredCount} / {questions.length}
          </p>
        </div>
      </div>
    );
  }

  // If kicked, show kicked screen
  if (status === 'kicked') {
    return (
      <div className="quiz-kicked">
        <div className="kicked-card">
          <h2>🚫 Removed from Quiz</h2>
          <p>You have been removed from this quiz session.</p>
          <button onClick={() => navigate('/lobby')} className="back-btn">
            Back to Lobby
          </button>
        </div>
      </div>
    );
  }

  // If no questions loaded yet
  if (!questions.length) {
    return (
      <div className="quiz-loading">
        <div className="spinner"></div>
        <p>Loading questions...</p>
      </div>
    );
  }

  // Active quiz
  return (
    <div className="quiz-page">
      <ConnectionStatus />

      <header className="quiz-header">
        <div className="quiz-info">
          <h1>{quizTitle || 'Quiz'}</h1>
          {session?.sessionCode && (
            <span className="session-code">Code: {session.sessionCode}</span>
          )}
        </div>
        <div className="quiz-timers">
          {timeLimit && (
            <Timer
              startTime={startedAt}
              timeLimit={timeLimit}
              onTimeUp={handleTimeUp}
              label="Quiz"
            />
          )}
          {currentQuestionTimeLimit && status === 'active' && (
            <Timer
              key={`q-${currentIndex}-${questionStartTime}`}
              startTime={questionStartTime}
              timeLimit={currentQuestionTimeLimit}
              onTimeUp={handleQuestionTimeUp}
              label="Question"
            />
          )}
        </div>
      </header>

      <div className="progress-bar">
        <div className="progress-fill" style={{ width: `${progress}%` }}></div>
        <span className="progress-text">
          {answeredCount} / {questions.length} answered
        </span>
      </div>

      <main className="quiz-main">
        <Question
          question={currentQuestion}
          index={currentIndex}
          total={questions.length}
          selectedAnswer={answers[currentQuestion?.id]?.answer}
          onAnswer={handleAnswer}
        />
      </main>

      <footer className="quiz-footer">
        <div className="navigation">
          <button
            onClick={handlePrev}
            disabled={currentIndex === 0}
            className="nav-btn prev"
          >
            ← Previous
          </button>

          <QuestionNav
            total={questions.length}
            current={currentIndex}
            answers={answers}
            questions={questions}
            onSelect={handleQuestionSelect}
          />

          {currentIndex === questions.length - 1 ? (
            <button
              onClick={handleFinish}
              className="nav-btn finish"
            >
              Finish Quiz ✓
            </button>
          ) : (
            <button
              onClick={handleNext}
              disabled={currentIndex === questions.length - 1}
              className="nav-btn next"
            >
              Next →
            </button>
          )}
        </div>

        {/* Sync status */}
        {!isOnline && (
          <div className="offline-notice">
            📴 You're offline. Answers are saved locally and will sync when connected.
          </div>
        )}
      </footer>
    </div>
  );
}

export default Quiz;
