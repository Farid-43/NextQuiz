// packages/teacher-app/preload.js
// Preload script - Step 17
// Exposes safe IPC bridge between Electron main process and renderer

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Expose a safe API to the renderer process via window.electronAPI
 * This follows Electron security best practices:
 * - contextIsolation: true
 * - nodeIntegration: false
 * - Only explicitly defined methods are available
 */
contextBridge.exposeInMainWorld('electronAPI', {
  // ============================================
  // SERVER MANAGEMENT
  // ============================================

  /** Get LAN IP addresses for student connections */
  getServerIPs: () => ipcRenderer.invoke('get-server-ips'),

  /** Get current server status (running, port, pid) */
  getServerStatus: () => ipcRenderer.invoke('get-server-status'),

  /** Restart the embedded server */
  restartServer: () => ipcRenderer.invoke('restart-server'),

  /** Stop the embedded server */
  stopServer: () => ipcRenderer.invoke('stop-server'),

  // ============================================
  // APP INFO
  // ============================================

  /** Get application metadata */
  getAppInfo: () => ipcRenderer.invoke('get-app-info'),

  // ============================================
  // EVENT LISTENERS (Main → Renderer)
  // ============================================

  /** Listen for server status changes */
  onServerStatus: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('server:status', handler);
    // Return cleanup function
    return () => ipcRenderer.removeListener('server:status', handler);
  },

  /** Listen for server errors */
  onServerError: (callback) => {
    const handler = (_event, msg) => callback(msg);
    ipcRenderer.on('server:error', handler);
    return () => ipcRenderer.removeListener('server:error', handler);
  },

  // ============================================
  // UTILITY
  // ============================================

  /** Check if running inside Electron */
  isElectron: true,

  /** Get platform info */
  platform: process.platform,

  /**
   * Force a focus reset on the BrowserWindow.
   * Call this when input fields become unresponsive.
   */
  forceFocusReset: () => ipcRenderer.invoke('force-focus-reset')
});

console.log('NextQuiz Teacher - Preload script loaded');
