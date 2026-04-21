// packages/client/src/pages/Quiz.jsx
// Main quiz taking page
// Step 16: Full integration with Zustand stores and Socket.io

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ConnectionStatus from '../components/ConnectionStatus';
import Question from '../components/Question';
import Timer from '../components/Timer';
import {
  navigateToQuestion,
  finishQuiz as socketFinishQuiz,
  reportAttentionStatus,
  submitAnswer,
} from '../services/socket';
import useAuthStore from '../stores/authStore';
import useConnectionStore from '../stores/connectionStore';
import useQuizStore from '../stores/quizStore';
import '../styles/Quiz.css';

function Quiz() {
  const navigate = useNavigate();

  // Auth store
  const { isAuthenticated, user } = useAuthStore();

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
  const submissionInfo = useQuizStore((s) => s.results);
  const resetQuiz = useQuizStore((s) => s.reset);
  
  // Computed values
  const currentQuestion = useMemo(() => questions[currentIndex], [questions, currentIndex]);
  const answeredCount = useMemo(() => Object.keys(answers).length, [answers]);
  const progress = useMemo(
    () => (questions.length > 0 ? (answeredCount / questions.length) * 100 : 0),
    [answeredCount, questions.length]
  );
  const hasAnsweredCurrentQuestion = useMemo(() => {
    if (!currentQuestion?.id) return false;
    return !!answers[currentQuestion.id];
  }, [answers, currentQuestion]);
  const isCurrentQuestionShortAnswer = useMemo(() => {
    if (!currentQuestion) return false;
    return (currentQuestion.type || currentQuestion.question_type) === 'short_answer';
  }, [currentQuestion]);
  const storedCurrentAnswer = useMemo(() => {
    if (!currentQuestion?.id) return '';
    const answer = answers[currentQuestion.id]?.answer;
    return answer == null ? '' : String(answer);
  }, [answers, currentQuestion?.id]);
  const [shortAnswerDraft, setShortAnswerDraft] = useState('');
  const canProceedCurrentQuestion = useMemo(() => {
    if (!currentQuestion?.id) return false;
    if (isCurrentQuestionShortAnswer) {
      return shortAnswerDraft.trim().length > 0;
    }
    return hasAnsweredCurrentQuestion;
  }, [currentQuestion?.id, isCurrentQuestionShortAnswer, shortAnswerDraft, hasAnsweredCurrentQuestion]);
  const isLastQuestion = useMemo(
    () => currentIndex === questions.length - 1,
    [currentIndex, questions.length]
  );
  const attentionStateRef = useRef('back');

  useEffect(() => {
    if (isCurrentQuestionShortAnswer) {
      setShortAnswerDraft(storedCurrentAnswer);
      return;
    }
    setShortAnswerDraft('');
  }, [isCurrentQuestionShortAnswer, currentQuestion?.id, storedCurrentAnswer]);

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

  // Navigate to results only when final results are released.
  useEffect(() => {
    if (status === 'finished') {
      navigate('/results');
    }
  }, [status, navigate]);

  // Notify teacher immediately when student leaves/returns to quiz tab.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return undefined;
    }

    if (status !== 'active') {
      attentionStateRef.current = 'back';
      return undefined;
    }

    const markAway = (source) => {
      if (attentionStateRef.current === 'away') return;
      attentionStateRef.current = 'away';
      reportAttentionStatus('away', source);
    };

    const markBack = (source) => {
      if (attentionStateRef.current === 'back') return;
      attentionStateRef.current = 'back';
      reportAttentionStatus('back', source);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        markAway('tab-hidden');
        return;
      }
      markBack('tab-visible');
    };

    const handleWindowBlur = () => {
      markAway('window-blur');
    };

    const handleWindowFocus = () => {
      if (document.visibilityState !== 'hidden') {
        markBack('window-focus');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [status]);

  // Handle answer submission
  const handleAnswer = useCallback(async (answer) => {
    if (!currentQuestion) return;
    if (isCurrentQuestionShortAnswer) {
      setShortAnswerDraft(answer == null ? '' : String(answer));
      return;
    }
    await submitAnswer(currentQuestion.id, answer);
  }, [currentQuestion, isCurrentQuestionShortAnswer]);

  const finalizeCurrentAnswer = useCallback(async () => {
    if (!currentQuestion || !isCurrentQuestionShortAnswer) {
      return;
    }

    const finalAnswer = shortAnswerDraft;
    const existingAnswer = answers[currentQuestion.id]?.answer;
    const existingText = existingAnswer == null ? '' : String(existingAnswer);

    if (finalAnswer.trim().length === 0 || existingText === finalAnswer) {
      return;
    }

    await submitAnswer(currentQuestion.id, finalAnswer);
  }, [currentQuestion, isCurrentQuestionShortAnswer, shortAnswerDraft, answers]);

  // Handle next question (sequential-only)
  const handleNext = useCallback(async () => {
    if (!canProceedCurrentQuestion) {
      return;
    }

    try {
      await finalizeCurrentAnswer();
      await navigateToQuestion(currentIndex + 1);
    } catch (error) {
      console.error('Failed to move to next question:', error);
    }
  }, [currentIndex, canProceedCurrentQuestion, finalizeCurrentAnswer]);

  // Handle quiz finish
  const handleFinish = useCallback(async () => {
    await finalizeCurrentAnswer();

    const latestAnsweredCount = Object.keys(useQuizStore.getState().answers).length;
    const unansweredCount = questions.length - latestAnsweredCount;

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
      if (!isConnected) {
        window.alert('You are offline. Reconnect to submit your quiz. Your answers are already saved.');
      } else {
        window.alert(err?.message || 'Could not submit quiz right now. Please try again.');
      }
    }
  }, [questions.length, isConnected, finalizeCurrentAnswer]);

  // Handle time up (quiz-wide timer)
  const handleTimeUp = useCallback(async () => {
    console.log('⏰ Time is up!');
    await finalizeCurrentAnswer();
    await socketFinishQuiz();
  }, [finalizeCurrentAnswer]);

  const handleGoToLobby = useCallback(async () => {
    await resetQuiz();
    navigate('/lobby');
  }, [resetQuiz, navigate]);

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

    await finalizeCurrentAnswer();

    if (currentIndex < questions.length - 1) {
      // Ensure timed-out questions are locked in before moving forward.
      const latestAnswers = useQuizStore.getState().answers;
      if (currentQuestion?.id && !latestAnswers[currentQuestion.id]) {
        await submitAnswer(currentQuestion.id, '');
      }

      // Auto-advance to next question.
      try {
        await navigateToQuestion(currentIndex + 1);
      } catch (error) {
        console.error('Failed to auto-advance after timer expiry:', error);
      }
    } else {
      // Last question — auto-finish
      await socketFinishQuiz();
    }
  }, [currentIndex, questions.length, currentQuestion, finalizeCurrentAnswer]);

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

  // If submitted, wait until teacher ends the quiz to reveal final results
  if (status === 'submitted') {
    const resultsHiddenByTeacher =
      session?.status === 'ended'
      && (session?.settings?.showResults === false
        || String(submissionInfo?.message || '').toLowerCase().includes('hidden'));

    return (
      <div className="quiz-waiting">
        <ConnectionStatus />
        <div className="waiting-card">
          <h2>✅ Quiz Submitted</h2>
          <p>Your answers were submitted successfully.</p>
          <p>{submissionInfo?.message || 'Results will be visible after your teacher ends the quiz.'}</p>
          <p className="answered-info">
            Answered: {answeredCount} / {questions.length}
          </p>

          {resultsHiddenByTeacher && (
            <button onClick={handleGoToLobby} className="back-btn">
              Start New Quiz / Go to Lobby
            </button>
          )}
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
          <p>If your teacher restores access, this quiz will resume automatically from where you stopped.</p>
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
          <span className="session-code">Roll: {user?.roll_number || 'N/A'}</span>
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
          onDraftChange={isCurrentQuestionShortAnswer ? setShortAnswerDraft : undefined}
        />
      </main>

      <footer className="quiz-footer">
        <div className="navigation">
          <span className="question-position">
            Question {currentIndex + 1} of {questions.length}
          </span>

          {isLastQuestion ? (
            <button
              onClick={handleFinish}
              disabled={!canProceedCurrentQuestion}
              className="nav-btn finish"
            >
              Finish Quiz ✓
            </button>
          ) : (
            <button
              onClick={handleNext}
              disabled={!canProceedCurrentQuestion}
              className="nav-btn next"
            >
              Next →
            </button>
          )}
        </div>

        {!canProceedCurrentQuestion && (
          <div className="navigation-hint">
            Answer this question to continue.
          </div>
        )}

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
