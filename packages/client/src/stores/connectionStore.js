// packages/client/src/stores/connectionStore.js
// Zustand store for connection/network status
// Step 14: Full implementation

import { create } from 'zustand';

/**
 * Connection Store
 * Manages network and WebSocket connection state.
 * Used to show offline indicators and manage sync behavior.
 */
const useConnectionStore = create((set, get) => ({
  // ============================================
  // State
  // ============================================
  
  // Browser online/offline status
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  
  // Socket.io connection status
  isConnected: false,
  
  // Currently attempting to reconnect
  isReconnecting: false,
  
  // Reconnection attempt count
  reconnectAttempts: 0,
  
  // Last successful sync timestamp
  lastSyncTime: null,
  
  // Server URL (set when socket connects)
  serverUrl: null,
  
  // Latency in ms (ping/pong measurement)
  latency: null,

  // ============================================
  // Actions
  // ============================================

  /**
   * Set browser online status
   * @param {boolean} online - Is browser online
   */
  setOnline: (online) => {
    const wasOffline = !get().isOnline;
    set({ isOnline: online });
    
    if (online && wasOffline) {
      console.log('🌐 Network restored');
      // Trigger sync callback if registered
      const { onReconnect } = get();
      if (onReconnect) onReconnect();
    } else if (!online) {
      console.log('📴 Network lost');
    }
  },

  /**
   * Set socket connection status
   * @param {boolean} connected - Is socket connected
   */
  setConnected: (connected) => {
    set({ 
      isConnected: connected,
      isReconnecting: false,
      reconnectAttempts: connected ? 0 : get().reconnectAttempts,
    });
    
    if (connected) {
      set({ lastSyncTime: Date.now() });
    }
  },

  /**
   * Set reconnecting status
   * @param {boolean} reconnecting - Is attempting reconnect
   */
  setReconnecting: (reconnecting) => {
    set({ 
      isReconnecting: reconnecting,
      reconnectAttempts: reconnecting ? get().reconnectAttempts + 1 : 0,
    });
  },

  /**
   * Update last sync time
   */
  updateSyncTime: () => {
    set({ lastSyncTime: Date.now() });
  },

  /**
   * Set server URL
   * @param {string} url - Server URL
   */
  setServerUrl: (url) => {
    set({ serverUrl: url });
  },

  /**
   * Update latency measurement
   * @param {number} ms - Latency in milliseconds
   */
  setLatency: (latency) => {
    set({ latency });
  },

  // ============================================
  // Callback Registration
  // ============================================
  
  // Callback to run when connection is restored
  onReconnect: null,

  /**
   * Register callback for when connection restores
   * @param {Function} callback - Function to call on reconnect
   */
  registerReconnectCallback: (callback) => {
    set({ onReconnect: callback });
  },

  // ============================================
  // Computed/Derived State Helpers
  // ============================================

  /**
   * Check if fully connected (both online and socket connected)
   * @returns {boolean}
   */
  isFullyConnected: () => {
    const state = get();
    return state.isOnline && state.isConnected;
  },

  /**
   * Get connection status text for UI
   * @returns {string}
   */
  getStatusText: () => {
    const state = get();
    
    if (!state.isOnline) {
      return 'Offline - No network';
    }
    if (state.isReconnecting) {
      return `Reconnecting... (attempt ${state.reconnectAttempts})`;
    }
    if (!state.isConnected) {
      return 'Disconnected from server';
    }
    return 'Connected';
  },

  /**
   * Get status color for UI
   * @returns {'green'|'yellow'|'red'}
   */
  getStatusColor: () => {
    const state = get();
    
    if (state.isOnline && state.isConnected) {
      return 'green';
    }
    if (state.isReconnecting) {
      return 'yellow';
    }
    return 'red';
  },

  // ============================================
  // Reset
  // ============================================

  /**
   * Reset connection store (on logout)
   */
  reset: () => {
    set({
      isConnected: false,
      isReconnecting: false,
      reconnectAttempts: 0,
      lastSyncTime: null,
      serverUrl: null,
      latency: null,
      onReconnect: null,
    });
  },
}));

// ============================================
// Browser Event Listeners
// ============================================

// Set up online/offline listeners when module loads
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    useConnectionStore.getState().setOnline(true);
  });

  window.addEventListener('offline', () => {
    useConnectionStore.getState().setOnline(false);
  });

  // Visibility change - check connection when tab becomes visible
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      // Update online status (might have changed while hidden)
      useConnectionStore.getState().setOnline(navigator.onLine);
    }
  });
}

export default useConnectionStore;

// ============================================
// Selector Hooks (for performance optimization)
// ============================================

/**
 * Get online status only
 */
export const useIsOnline = () => useConnectionStore((state) => state.isOnline);

/**
 * Get socket connected status only
 */
export const useIsConnected = () => useConnectionStore((state) => state.isConnected);

/**
 * Get combined connection status
 */
export const useConnectionStatus = () => useConnectionStore((state) => ({
  isOnline: state.isOnline,
  isConnected: state.isConnected,
  isReconnecting: state.isReconnecting,
}));

/**
 * Get reconnecting status
 */
export const useIsReconnecting = () => useConnectionStore((state) => state.isReconnecting);

/**
 * Get last sync time
 */
export const useLastSyncTime = () => useConnectionStore((state) => state.lastSyncTime);
