// packages/client/src/components/ConnectionStatus.jsx
// Displays online/offline and socket connection status
// Step 16: Integrated with connectionStore

import { useEffect, useState } from 'react';
import useConnectionStore from '../stores/connectionStore';
import '../styles/ConnectionStatus.css';

function ConnectionStatus() {
  const [showBanner, setShowBanner] = useState(false);
  const [wasOffline, setWasOffline] = useState(false);

  // Get connection state from store
  const isOnline = useConnectionStore((s) => s.isOnline);
  const isConnected = useConnectionStore((s) => s.isConnected);
  const isReconnecting = useConnectionStore((s) => s.isReconnecting);
  const latency = useConnectionStore((s) => s.latency);

  // Show banner when status changes
  useEffect(() => {
    if (!isOnline || !isConnected) {
      setShowBanner(true);
      setWasOffline(true);
    } else if (wasOffline) {
      // Show "back online" briefly
      setShowBanner(true);
      const timer = setTimeout(() => {
        setShowBanner(false);
        setWasOffline(false);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [isOnline, isConnected, wasOffline]);

  // Determine status text and styling
  const getStatus = () => {
    if (!isOnline) {
      return {
        icon: '📴',
        text: 'Offline - Changes saved locally',
        className: 'offline',
      };
    }
    if (isReconnecting) {
      return {
        icon: '🔄',
        text: 'Reconnecting...',
        className: 'reconnecting',
      };
    }
    if (!isConnected) {
      return {
        icon: '🔴',
        text: 'Disconnected from server',
        className: 'disconnected',
      };
    }
    return {
      icon: '🟢',
      text: latency ? `Connected (${latency}ms)` : 'Connected',
      className: 'online',
    };
  };

  const status = getStatus();

  // Only show banner when offline or recently came online
  if (!showBanner && isOnline && isConnected) return null;

  return (
    <div className={`connection-status ${status.className}`}>
      <span className="status-icon">{status.icon}</span>
      <span className="status-text">{status.text}</span>
    </div>
  );
}

export default ConnectionStatus;
