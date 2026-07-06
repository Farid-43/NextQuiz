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
  syncQuestionTime,
} from '../services/socket';
import useAuthStore from '../stores/authStore';
import useConnectionStore from '../stores/connectionStore';
import useQuizStore from '../stores/quizStore';
import '../styles/Quiz.css';

function KickCountdown({ until }) {
  const [remaining, setRemaining] = useState('');

  useEffect(() => {
    const update = () => {
      const diff = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      if (diff <= 0) {
        setRemaining('Restoring...');
        return;
      }
      const m = Math.floor(diff / 60);
      const s = diff % 60;
      setRemaining(`${m}:${String(s).padStart(2, '0')}`);
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [until]);

  return (
    <div style={{ fontSize: '2em', fontWeight: 'bold', marginTop: '0.5rem', fontFamily: 'monospace' }}>
      {remaining}
    </div>
  );
}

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
  const allowBack = useQuizStore((s) => s.allowBack);
  const questionTimeSpent = useQuizStore((s) => s.questionTimeSpent);
  const questionTimeSpentRef = useRef(questionTimeSpent);

  useEffect(() => {
    questionTimeSpentRef.current = questionTimeSpent;
  }, [questionTimeSpent]);
  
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
  const selectedDrawingData = useMemo(() => {
    if (!currentQuestion?.id) return '';
    return answers[currentQuestion.id]?.drawing_data || answers[currentQuestion.id]?.drawingData || '';
  }, [answers, currentQuestion?.id]);
  const currentQuestionAllowsCanvas = useMemo(
    () => currentQuestion?.canvas_enabled === true || Number(currentQuestion?.canvas_enabled || 0) === 1,
    [currentQuestion]
  );
  const [shortAnswerDraft, setShortAnswerDraft] = useState('');
  const canProceedCurrentQuestion = useMemo(() => {
    if (!currentQuestion?.id) return false;
    if (currentQuestionAllowsCanvas && selectedDrawingData) {
      return true;
    }
    if (isCurrentQuestionShortAnswer) {
      return shortAnswerDraft.trim().length > 0;
    }
    return hasAnsweredCurrentQuestion;
  }, [currentQuestion?.id, currentQuestionAllowsCanvas, selectedDrawingData, isCurrentQuestionShortAnswer, shortAnswerDraft, hasAnsweredCurrentQuestion]);
  const isLastQuestion = useMemo(
    () => currentIndex === questions.length - 1,
    [currentIndex, questions.length]
  );
  // Is the current question's individual timer fully expired?
  const isQuestionTimedOut = useMemo(() => {
    if (!currentQuestion?.id || !currentQuestion?.time_limit) return false;
    const spent = Number(questionTimeSpent[currentQuestion.id] || 0);
    return spent >= currentQuestion.time_limit;
  }, [currentQuestion?.id, currentQuestion?.time_limit, questionTimeSpent]);

  // Track questions that have been answered AND navigated away from.
  // Only these are locked — tapping an MCQ option on the current question does NOT lock it.
  const [committedQuestions, setCommittedQuestions] = useState(new Set());

  // Commit the current question (mark as locked) when navigating away
  const commitCurrentQuestion = useCallback(() => {
    if (!currentQuestion?.id) return;
    if (answers[currentQuestion.id] || isQuestionTimedOut) {
      setCommittedQuestions((prev) => {
        const next = new Set(prev);
        next.add(currentQuestion.id);
        return next;
      });
    }
  }, [currentQuestion?.id, answers, isQuestionTimedOut]);

  // Is the current question locked?
  // Locked when: (committed — already answered and navigated away) OR (question timer expired)
  const isCurrentQuestionLocked = useMemo(
    () => (allowBack && committedQuestions.has(currentQuestion?.id)) || isQuestionTimedOut,
    [allowBack, committedQuestions, currentQuestion?.id, isQuestionTimedOut]
  );
  const attentionStateRef = useRef('back');

  const handleGoToLobby = useCallback(async () => {
    await resetQuiz();
    navigate('/lobby');
  }, [resetQuiz, navigate]);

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

  // Notify teacher when the student actually leaves/returns to the quiz tab.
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

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [status]);

  // Handle answer submission
  const handleAnswer = useCallback(async (answer) => {
    if (!currentQuestion) return;
    if (isCurrentQuestionShortAnswer) {
      setShortAnswerDraft(answer == null ? '' : String(answer));
      return;
    }
    await submitAnswer(currentQuestion.id, answer, { drawingData: selectedDrawingData || null });
  }, [currentQuestion, isCurrentQuestionShortAnswer, selectedDrawingData]);

  const handleDrawingChange = useCallback(async (drawingData) => {
    if (!currentQuestion || !currentQuestionAllowsCanvas) return;
    const existingAnswer = useQuizStore.getState().answers[currentQuestion.id]?.answer;
    const answerValue = isCurrentQuestionShortAnswer
      ? (existingAnswer ?? shortAnswerDraft)
      : (existingAnswer ?? '');
    await submitAnswer(currentQuestion.id, answerValue, { drawingData: drawingData || null });
  }, [currentQuestion, currentQuestionAllowsCanvas, isCurrentQuestionShortAnswer, shortAnswerDraft]);

  const finalizeCurrentAnswer = useCallback(async () => {
    if (!currentQuestion || !isCurrentQuestionShortAnswer) {
      return;
    }

    const finalAnswer = shortAnswerDraft;
    const existingAnswer = answers[currentQuestion.id]?.answer;
    const existingText = existingAnswer == null ? '' : String(existingAnswer);

    if (finalAnswer.trim().length === 0 && !selectedDrawingData) {
      return;
    }

    if (existingText === finalAnswer && !selectedDrawingData) {
      return;
    }

    await submitAnswer(currentQuestion.id, finalAnswer, { drawingData: selectedDrawingData || null });
  }, [currentQuestion, isCurrentQuestionShortAnswer, shortAnswerDraft, answers, selectedDrawingData]);

  // Per-question timer state (declared early so handlers below can reference it)
  const [questionStartTime, setQuestionStartTime] = useState(null);

  // Snapshot of accumulated time at the moment the student entered the current question.
  // This prevents double-counting: questionStartTime is offset backward by this value,
  // so we must NOT add it again when computing total time spent.
  const questionTimeSnapshotRef = useRef(0);

  // Calculate time spent on current question (seconds)
  const getCurrentQuestionTimeSpent = useCallback(() => {
    if (!currentQuestion?.id) return null;
    const storedSpent = Number(questionTimeSpentRef.current[currentQuestion.id] || 0);
    if (!questionStartTime) return Math.ceil(storedSpent);
    // questionStartTime is already offset backward by the snapshot, so
    // (Date.now() - questionStartTime) gives the TOTAL time including previous visits.
    const totalSpent = (Date.now() - questionStartTime) / 1000;
    return Math.max(Math.ceil(storedSpent), Math.ceil(totalSpent));
  }, [questionStartTime, currentQuestion?.id]);

  const persistCurrentQuestionTime = useCallback((overrideSeconds = null) => {
    if (!currentQuestion?.id) return null;
    const timeSpent = overrideSeconds ?? getCurrentQuestionTimeSpent();
    if (timeSpent == null) return null;
    syncQuestionTime(currentQuestion.id, timeSpent);
    return timeSpent;
  }, [currentQuestion?.id, getCurrentQuestionTimeSpent]);

  // Handle next question
  const handleNext = useCallback(async () => {
    if (!allowBack && !canProceedCurrentQuestion) {
      return;
    }

    try {
      commitCurrentQuestion();
      await finalizeCurrentAnswer();
      const timeSpent = persistCurrentQuestionTime();
      await navigateToQuestion(currentIndex + 1, { timeSpentOnCurrentQuestion: timeSpent });
    } catch (error) {
      console.error('Failed to move to next question:', error);
    }
  }, [currentIndex, canProceedCurrentQuestion, finalizeCurrentAnswer, persistCurrentQuestionTime, allowBack, commitCurrentQuestion]);

  // Handle skip (allowBack only) - move forward without answering
  const handleSkip = useCallback(async () => {
    if (!allowBack) return;
    try {
      commitCurrentQuestion();
      const timeSpent = persistCurrentQuestionTime();
      await navigateToQuestion(currentIndex + 1, { timeSpentOnCurrentQuestion: timeSpent });
    } catch (error) {
      console.error('Failed to skip question:', error);
    }
  }, [currentIndex, allowBack, persistCurrentQuestionTime, commitCurrentQuestion]);

  // Handle go back (allowBack only)
  const handleGoBack = useCallback(async () => {
    if (!allowBack || currentIndex <= 0) return;
    try {
      const timeSpent = persistCurrentQuestionTime();
      await navigateToQuestion(currentIndex - 1, { timeSpentOnCurrentQuestion: timeSpent });
    } catch (error) {
      console.error('Failed to go back:', error);
    }
  }, [currentIndex, allowBack, persistCurrentQuestionTime]);

  // Handle quiz finish
  const handleFinish = useCallback(async () => {
    await finalizeCurrentAnswer();

    // Persist current question time before submitting
    persistCurrentQuestionTime();

    const latestAnsweredCount = Object.keys(useQuizStore.getState().answers).length;
    const unansweredCount = questions.length - latestAnsweredCount;

    if (unansweredCount > 0) {
      const shouldSubmit = window.confirm(
        `You have ${unansweredCount} unanswered question${unansweredCount > 1 ? 's' : ''}. Submit anyway?`
      );
      if (!shouldSubmit) return;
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
  }, [questions.length, isConnected, finalizeCurrentAnswer, persistCurrentQuestionTime]);

  // Handle time up (quiz-wide timer)
  const handleTimeUp = useCallback(async () => {
    console.log('⏰ Time is up!');
    await finalizeCurrentAnswer();
    persistCurrentQuestionTime();
    await socketFinishQuiz();
  }, [finalizeCurrentAnswer, persistCurrentQuestionTime]);

  // Handle direct question navigation (from question number bar)
  const handleDirectNav = useCallback(async (targetIndex) => {
    if (targetIndex === currentIndex) return;
    if (!allowBack) return;
    const { highestReachedIndex } = useQuizStore.getState();
    if (targetIndex > highestReachedIndex) return;
    try {
      commitCurrentQuestion();
      const timeSpent = persistCurrentQuestionTime();
      await navigateToQuestion(targetIndex, { timeSpentOnCurrentQuestion: timeSpent });
    } catch (error) {
      console.error('Failed to navigate to question:', error);
    }
  }, [currentIndex, allowBack, persistCurrentQuestionTime, commitCurrentQuestion]);

  // Per-question timer: auto-advance when individual question time expires

  // Track current question's time_limit
  // Don't show timer if the question is already timed out or already answered
  const currentQuestionTimeLimit = useMemo(() => {
    if (!currentQuestion?.time_limit) return null;
    // If already timed out, don't show timer
    const spent = Number(questionTimeSpent[currentQuestion.id] || 0);
    if (spent >= currentQuestion.time_limit) return null;
    // If locked, don't show timer
    if (isCurrentQuestionLocked) return null;
    return currentQuestion.time_limit;
  }, [currentQuestion, questionTimeSpent, isCurrentQuestionLocked]);

  // Reset question timer when navigating to a new question
  // For recovery: offset startTime by previously spent seconds.
  // We read questionTimeSpent directly from the store (not the render closure)
  // to guarantee we always get the latest value after navigation updates it.
  useEffect(() => {
    if (status === 'active' && currentQuestion) {
      const latestTimeSpent = useQuizStore.getState().questionTimeSpent;
      const previouslySpentSeconds = Number(latestTimeSpent[currentQuestion.id] || 0);
      // Snapshot the accumulated time so getCurrentQuestionTimeSpent doesn't double-count
      questionTimeSnapshotRef.current = previouslySpentSeconds;
      // Offset the start time backwards so Timer calculates correct remaining time
      setQuestionStartTime(Date.now() - (previouslySpentSeconds * 1000));
    }
  }, [currentIndex, status, currentQuestion?.id]);

  // Periodically persist current question time to the store (crash recovery).
  // Also persists on beforeunload so a tab-close/power-off retains the time.
  useEffect(() => {
    if (status !== 'active' || !currentQuestion?.id || !currentQuestion?.time_limit) return;

    const persistCurrentTime = () => {
      if (!questionStartTime) return;
      const totalSpent = Math.ceil((Date.now() - questionStartTime) / 1000);
      if (totalSpent > 0) {
        syncQuestionTime(currentQuestion.id, totalSpent);
      }
    };

    // Tick counter for less frequent IndexedDB / server sync
    let tickCount = 0;

    // Sync to store every 3 seconds
    const intervalId = setInterval(() => {
      persistCurrentTime();
      tickCount++;
      // Every ~10 ticks (30 seconds), persist to IndexedDB and server for crash recovery
      if (tickCount % 10 === 0) {
        useQuizStore.getState().saveStateLocally();
        const totalSpent = Math.ceil((Date.now() - questionStartTime) / 1000);
        if (totalSpent > 0) {
          syncQuestionTime(currentQuestion.id, totalSpent);
        }
      }
    }, 3000);

    // Also persist on tab close / navigation away
    const handleBeforeUnload = () => {
      persistCurrentTime();
      // Fire-and-forget: send to server so reconnect picks it up
      syncQuestionTime(currentQuestion.id, Math.ceil((Date.now() - questionStartTime) / 1000));
      // Also save to IndexedDB (synchronous best-effort)
      useQuizStore.getState().saveStateLocally();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      // When leaving this question (unmount or question change), persist final time
      persistCurrentTime();
    };
  }, [status, currentQuestion?.id, currentQuestion?.time_limit, questionStartTime]);

  // Handle per-question time up
  // IMPORTANT: Individual timer expiry should NEVER auto-finish the entire quiz.
  // It only locks that specific question and moves to the next unanswered one.
  const handleQuestionTimeUp = useCallback(async () => {
    console.log(`⏰ Question ${currentIndex + 1} time expired`);

    // Record full time_limit as spent (locks this question)
    if (currentQuestion?.id && currentQuestion.time_limit) {
      persistCurrentQuestionTime(currentQuestion.time_limit);
    }

    // Save any partial answer
    await finalizeCurrentAnswer();

    // Submit empty answer if not yet answered (marks it as timed-out)
    const latestAnswers = useQuizStore.getState().answers;
    if (currentQuestion?.id && !latestAnswers[currentQuestion.id]) {
      await submitAnswer(currentQuestion.id, '');
    }

    // Find the next question to navigate to
    if (allowBack) {
      // With allowBack: find the next unanswered, non-timed-out question
      const updatedAnswers = useQuizStore.getState().answers;
      const updatedTimes = useQuizStore.getState().questionTimeSpent;
      let nextIdx = -1;

      // First, try forward from current position
      for (let i = currentIndex + 1; i < questions.length; i++) {
        const q = questions[i];
        if (!q) continue;
        const isAnswered = !!updatedAnswers[q.id];
        const isTimedOut = q.time_limit && Number(updatedTimes[q.id] || 0) >= q.time_limit;
        if (!isAnswered && !isTimedOut) {
          nextIdx = i;
          break;
        }
      }

      // Then try backward
      if (nextIdx === -1) {
        for (let i = 0; i < currentIndex; i++) {
          const q = questions[i];
          if (!q) continue;
          const isAnswered = !!updatedAnswers[q.id];
          const isTimedOut = q.time_limit && Number(updatedTimes[q.id] || 0) >= q.time_limit;
          if (!isAnswered && !isTimedOut) {
            nextIdx = i;
            break;
          }
        }
      }

      if (nextIdx !== -1) {
        try {
          await navigateToQuestion(nextIdx, { timeSpentOnCurrentQuestion: currentQuestion?.time_limit });
        } catch (error) {
          console.error('Failed to navigate after timer expiry:', error);
        }
      }
      // If no unanswered questions remain, stay on current (student can click Finish)
    } else {
      // Without allowBack: move to next sequential question if available
      if (currentIndex < questions.length - 1) {
        try {
          await navigateToQuestion(currentIndex + 1, { timeSpentOnCurrentQuestion: currentQuestion?.time_limit });
        } catch (error) {
          console.error('Failed to auto-advance after timer expiry:', error);
        }
      }
      // On last question without allowBack: do NOT auto-finish.
      // Student stays on the locked question and must click Finish manually.
    }
  }, [currentIndex, questions, currentQuestion, finalizeCurrentAnswer, allowBack, persistCurrentQuestionTime]);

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
          {submissionInfo?.kickUntil && (
            <div style={{ marginTop: '1rem', padding: '1rem', background: 'rgba(255, 165, 0, 0.1)', borderRadius: '8px', border: '1px solid rgba(255, 165, 0, 0.3)' }}>
              <p style={{ margin: 0, color: '#ffa500', fontWeight: 'bold' }}>
                You will be automatically restored in:
              </p>
              <KickCountdown until={submissionInfo.kickUntil} />
            </div>
          )}
          {!submissionInfo?.kickUntil && (
            <p>If your teacher restores access, this quiz will resume automatically from where you stopped.</p>
          )}
          <button onClick={() => navigate('/lobby')} className="back-btn" style={{ marginTop: '1.5rem' }}>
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
          <div className="session-details">
            {session?.sessionCode && (
              <span className="session-code">Code: {session.sessionCode}</span>
            )}
            <span className="session-code">Roll: {user?.roll_number || 'N/A'}</span>
          </div>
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
          selectedDrawingData={selectedDrawingData}
          onAnswer={handleAnswer}
          onDraftChange={isCurrentQuestionShortAnswer ? setShortAnswerDraft : undefined}
          onDrawingChange={handleDrawingChange}
          locked={isCurrentQuestionLocked}
        />
      </main>

      <footer className="quiz-footer">
        {/* Question number navigation bar (allowBack only) */}
        {allowBack && questions.length > 0 && (
          <div className="question-nav-bar">
            {questions.map((q, idx) => {
              const isAnswered = !!answers[q?.id];
              const isCurrent = idx === currentIndex;
              const highestReached = useQuizStore.getState().highestReachedIndex;
              const isReachable = idx <= highestReached;
              const isTimedOut = q?.time_limit && Number(questionTimeSpent[q.id] || 0) >= q.time_limit;
              let dotClass = 'question-nav-dot';
              if (isCurrent) dotClass += ' current';
              else if (isAnswered) dotClass += ' answered';
              else if (isTimedOut) dotClass += ' timed-out';
              if (!isReachable) dotClass += ' unreachable';
              return (
                <button
                  key={idx}
                  className={dotClass}
                  onClick={() => handleDirectNav(idx)}
                  disabled={!isReachable}
                  title={`Question ${idx + 1}${isAnswered ? ' (answered)' : isTimedOut ? ' (timed out)' : ''}`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        )}

        <div className="navigation">
          <span className="question-position">
            Question {currentIndex + 1} of {questions.length}
          </span>

          <div className="nav-btn-group">
            {/* Skip button (allowBack only, when not answered and not last) */}
            {allowBack && !hasAnsweredCurrentQuestion && !isLastQuestion && (
              <button onClick={handleSkip} className="nav-btn skip">
                Skip ⏭
              </button>
            )}

            {isLastQuestion ? (
              <button
                onClick={handleFinish}
                disabled={allowBack ? false : !canProceedCurrentQuestion}
                className="nav-btn finish"
              >
                Finish Quiz ✓
              </button>
            ) : (
              <button
                onClick={handleNext}
                disabled={allowBack ? (isCurrentQuestionLocked ? false : !canProceedCurrentQuestion) : !canProceedCurrentQuestion}
                className="nav-btn next"
              >
                Next →
              </button>
            )}
          </div>
        </div>

        {!allowBack && !canProceedCurrentQuestion && (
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
