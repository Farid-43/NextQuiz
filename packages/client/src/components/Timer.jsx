// packages/client/src/components/Timer.jsx
// Quiz countdown timer
// Step 16: Enhanced with better formatting and callbacks

import { useCallback, useEffect, useRef, useState } from 'react';
import '../styles/Timer.css';

function Timer({ startTime, timeLimit, onTimeUp, paused = false, label = '' }) {
  const [timeRemaining, setTimeRemaining] = useState(null);
  const [isWarning, setIsWarning] = useState(false);
  const [isCritical, setIsCritical] = useState(false);
  const timeUpCalledRef = useRef(false);

  const calculateTimeRemaining = useCallback(() => {
    if (!startTime || !timeLimit) return null;

    const elapsed = Date.now() - startTime;
    // timeLimit is always in seconds (from server settings)
    const timeLimitMs = timeLimit * 1000;
    const remaining = timeLimitMs - elapsed;
    return Math.max(0, remaining);
  }, [startTime, timeLimit]);

  useEffect(() => {
    if (!startTime || !timeLimit || paused) return;

    // Reset timeUp flag when timer restarts
    timeUpCalledRef.current = false;

    const updateTimer = () => {
      const remaining = calculateTimeRemaining();
      setTimeRemaining(remaining);

      if (remaining !== null) {
        const seconds = remaining / 1000;
        setIsWarning(seconds <= 300 && seconds > 60); // Warning under 5 min
        setIsCritical(seconds <= 60); // Critical under 1 min

        // Call onTimeUp only once when time reaches 0
        if (remaining <= 0 && !timeUpCalledRef.current && onTimeUp) {
          timeUpCalledRef.current = true;
          onTimeUp();
        }
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);

    return () => clearInterval(interval);
  }, [startTime, timeLimit, paused, calculateTimeRemaining, onTimeUp]);

  const formatTime = (ms) => {
    if (ms === null || ms === undefined) return '--:--';

    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  // Don't render if no time limit
  if (!timeLimit) return null;

  return (
    <div className={`timer ${isWarning ? 'warning' : ''} ${isCritical ? 'critical' : ''} ${paused ? 'paused' : ''}`}>
      <span className="timer-icon">{paused ? '⏸️' : '⏱️'}</span>
      {label && <span className="timer-label">{label}:</span>}
      <span className="timer-value">{formatTime(timeRemaining)}</span>
      {paused && <span className="timer-paused-label">PAUSED</span>}
    </div>
  );
}

export default Timer;
