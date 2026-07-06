// packages/teacher-app/main.js
// Electron Main Process - Step 17
// Desktop app with embedded server for teacher quiz management

const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage } = require('electron');
const path = require('path');
const { fork } = require('child_process');
const os = require('os');

// Prevent multiple instances
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

let mainWindow = null;
let tray = null;
let serverProcess = null;
let serverReady = false;
let serverPort = 3000;
let focusHealthTimer = null;

/**
 * Force the renderer's webContents to regain input focus.
 * This fixes an Electron/Chromium bug on Windows where the internal
 * focus chain becomes stale after hide→show or after long uptime,
 * causing all <input>/<textarea> elements to stop accepting focus/clicks.
 */
function forceRendererFocus() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    // blur + focus cycle resets Chromium's internal focus bookkeeping
    mainWindow.webContents.focus();
  } catch (e) {
    // Window may have been destroyed between the check and the call
  }
}

const DEV_RENDERER_URL = 'http://localhost:5174';
const DEV_RENDERER_RETRY_DELAY_MS = 600;
const DEV_RENDERER_MAX_RETRIES = 40;

// ============================================
// WINDOW MANAGEMENT
// ============================================

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    title: 'NextQuiz Teacher',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    },
    show: false, // Show when ready to prevent flicker
    backgroundColor: '#1a1a2e'
  });

  // Load the renderer
  if (process.env.NODE_ENV === 'development') {
    // In dev mode, load from teacher renderer Vite dev server.
    // Vite may start after Electron, so retry on connection errors.
    let retryCount = 0;
    let retryTimer = null;
    let watchdogInterval = null;

    const clearRetryTimer = () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const clearWatchdog = () => {
      if (watchdogInterval) {
        clearInterval(watchdogInterval);
        watchdogInterval = null;
      }
    };

    const tryLoadRenderer = () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      console.log(`Loading teacher renderer: ${DEV_RENDERER_URL} (attempt ${retryCount + 1})`);
      mainWindow.loadURL(DEV_RENDERER_URL).catch((err) => {
        console.warn(`Renderer load attempt failed: ${err.message}`);
      });
    };

    const scheduleRetry = (reason) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (retryCount >= DEV_RENDERER_MAX_RETRIES) {
        console.error(`Renderer failed to load after ${DEV_RENDERER_MAX_RETRIES} attempts (${reason}).`);
        return;
      }
      retryCount += 1;
      clearRetryTimer();
      retryTimer = setTimeout(() => {
        tryLoadRenderer();
      }, DEV_RENDERER_RETRY_DELAY_MS);
    };

    mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame) return;
      if (!validatedURL || !validatedURL.startsWith(DEV_RENDERER_URL)) return;

      // Only retry for startup/network race errors.
      const retryableCodes = new Set([-102, -105, -106]); // refused, name not resolved, internet disconnected
      if (retryableCodes.has(errorCode)) {
        console.warn(`Renderer not ready yet (${errorDescription}), retrying...`);
        scheduleRetry(errorDescription);
      }
    });

    mainWindow.webContents.on('did-finish-load', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;

      const currentUrl = mainWindow.webContents.getURL() || '';
      if (currentUrl.startsWith(DEV_RENDERER_URL)) {
        mainWindow.webContents.executeJavaScript(
          "Boolean(document.getElementById('root'))",
          true
        ).then((hasRoot) => {
          if (!mainWindow || mainWindow.isDestroyed()) return;
          if (hasRoot) {
            // Renderer is actually available now.
            clearRetryTimer();
            clearWatchdog();
            retryCount = 0;
            return;
          }

          console.warn('Renderer loaded without #root, reloading dev renderer...');
          scheduleRetry('renderer root missing');
        }).catch((error) => {
          console.warn(`Could not verify renderer root: ${error.message}`);
          scheduleRetry('renderer root check failed');
        });
        return;
      }

      // Electron may finish-load an internal error page (chrome-error://...) after
      // connection failures; keep retrying in that case.
      if (currentUrl.startsWith('chrome-error://')) {
        scheduleRetry('renderer still unavailable');
      }
    });

    mainWindow.on('closed', () => {
      clearRetryTimer();
      clearWatchdog();
    });

    tryLoadRenderer();

    // Safety net: keep probing renderer URL until it loads.
    watchdogInterval = setInterval(() => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        clearWatchdog();
        return;
      }

      const currentUrl = mainWindow.webContents.getURL() || '';
      if (currentUrl.startsWith(DEV_RENDERER_URL)) {
        clearWatchdog();
        return;
      }

      tryLoadRenderer();
    }, 1000);

    mainWindow.webContents.openDevTools();
  } else {
    // In production, load built renderer
    mainWindow.loadFile(path.join(__dirname, 'renderer', 'dist', 'index.html'));
  }

  // Show window when content is ready
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Minimize to tray instead of closing
  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    if (focusHealthTimer) {
      clearInterval(focusHealthTimer);
      focusHealthTimer = null;
    }
    mainWindow = null;
  });

  // ── Fix: restore renderer input focus when window regains visibility ──
  // On Windows, hiding to tray and restoring can corrupt Chromium's
  // internal focus chain, making all <input> fields unresponsive.
  mainWindow.on('show', () => {
    forceRendererFocus();
  });

  mainWindow.on('restore', () => {
    forceRendererFocus();
  });

  mainWindow.on('focus', () => {
    // Small delay lets Chromium finish its own focus bookkeeping
    setTimeout(() => forceRendererFocus(), 50);
  });

  // ── Periodic focus health-check ──
  // Every 60 s, nudge the renderer focus so the input chain stays alive.
  // This is a lightweight no-op when focus is already correct.
  focusHealthTimer = setInterval(() => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && mainWindow.isFocused()) {
      forceRendererFocus();
    }
  }, 60_000);
}

// ============================================
// EMBEDDED SERVER MANAGEMENT
// ============================================

function startServer() {
  if (serverProcess && !serverProcess.killed) {
    console.log('Server is already running');
    return;
  }

  // In production (packaged), server is in resources/server/
  // In development, it's at ../server/
  let serverPath;
  if (app.isPackaged) {
    serverPath = path.join(process.resourcesPath, 'server', 'src', 'index.js');
  } else {
    serverPath = path.join(__dirname, '..', 'server', 'src', 'index.js');
  }

  console.log(`Starting embedded server from: ${serverPath}`);

  // Set the data directory to a writable location in production
  const dataDir = app.isPackaged
    ? path.join(app.getPath('userData'), 'data')
    : undefined;

  serverProcess = fork(serverPath, [], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      ELECTRON: 'true',
      PORT: String(serverPort),
      NODE_ENV: process.env.NODE_ENV || 'production',
      ...(dataDir ? { NEXTQUIZ_DATA_DIR: dataDir } : {})
    },
    stdio: ['pipe', 'pipe', 'pipe', 'ipc']
  });

  // Capture server stdout
  serverProcess.stdout?.on('data', (data) => {
    const msg = data.toString().trim();
    console.log(`[Server] ${msg}`);

    // Detect server ready from console output
    if (msg.includes('NextQuiz Server is running') || msg.includes('Server ready')) {
      serverReady = true;
      mainWindow?.webContents.send('server:status', {
        running: true,
        port: serverPort
      });
      updateTrayMenu();
    }
  });

  serverProcess.stderr?.on('data', (data) => {
    const msg = data.toString().trim();
    console.error(`[Server Error] ${msg}`);
  });

  // Handle IPC messages from server (if process.send is used)
  serverProcess.on('message', (msg) => {
    console.log('[Server IPC]', msg);
    if (msg.type === 'ready') {
      serverReady = true;
      serverPort = msg.port || serverPort;
      mainWindow?.webContents.send('server:status', {
        running: true,
        port: serverPort
      });
      updateTrayMenu();
    }
  });

  serverProcess.on('error', (err) => {
    console.error('Server process error:', err);
    serverReady = false;
    mainWindow?.webContents.send('server:error', err.message);
    updateTrayMenu();
  });

  serverProcess.on('exit', (code, signal) => {
    console.log(`Server process exited (code: ${code}, signal: ${signal})`);
    serverReady = false;
    serverProcess = null;
    mainWindow?.webContents.send('server:status', { running: false });
    updateTrayMenu();

    // Auto-restart if crashed (non-zero exit), but not if intentionally killed
    if (code !== 0 && code !== null && signal !== 'SIGTERM') {
      console.log('Server crashed, restarting in 3 seconds...');
      setTimeout(() => startServer(), 3000);
    }
  });
}

function stopServer() {
  if (serverProcess && !serverProcess.killed) {
    console.log('Stopping embedded server...');
    serverProcess.kill('SIGTERM');

    // Force kill after 5 seconds if still alive
    setTimeout(() => {
      if (serverProcess && !serverProcess.killed) {
        console.log('Force killing server...');
        serverProcess.kill('SIGKILL');
      }
    }, 5000);
  }
}

function restartServer() {
  stopServer();
  setTimeout(() => startServer(), 1000);
}

// ============================================
// SYSTEM TRAY
// ============================================

function createTray() {
  // Create a simple 16x16 tray icon programmatically (no external asset needed)
  const iconSize = 16;
  const icon = nativeImage.createEmpty();
  
  // Try to load icon from assets, fall back to app icon
  const iconPath = path.join(__dirname, 'assets', 'tray-icon.png');
  try {
    const fs = require('fs');
    if (fs.existsSync(iconPath)) {
      tray = new Tray(iconPath);
    } else {
      // Create a simple colored icon as fallback
      tray = new Tray(createFallbackIcon());
    }
  } catch {
    tray = new Tray(createFallbackIcon());
  }

  tray.setToolTip('NextQuiz Teacher Dashboard');
  updateTrayMenu();

  tray.on('click', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow.show();
      }
    }
  });
}

function createFallbackIcon() {
  // Create a 16x16 icon with a simple "Q" visual
  // Using a data URL approach for cross-platform compatibility
  const canvas = Buffer.alloc(16 * 16 * 4); // RGBA

  // Fill with a blue-ish color (#4361ee)
  for (let i = 0; i < 16 * 16; i++) {
    // Simple circle pattern
    const x = i % 16;
    const y = Math.floor(i / 16);
    const cx = 8, cy = 8, r = 6;
    const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);

    if (dist <= r) {
      canvas[i * 4] = 67;     // R
      canvas[i * 4 + 1] = 97; // G
      canvas[i * 4 + 2] = 238;// B
      canvas[i * 4 + 3] = 255;// A
    } else {
      canvas[i * 4 + 3] = 0;  // Transparent
    }
  }

  return nativeImage.createFromBuffer(canvas, { width: 16, height: 16 });
}

function updateTrayMenu() {
  if (!tray) return;

  const statusLabel = serverReady ? '✅ Server: Running' : '❌ Server: Stopped';
  const ips = getLocalIPs();
  const ipLabels = ips.map(ip => ({
    label: `  📡 ${ip}:${serverPort}`,
    enabled: false
  }));

  const template = [
    { label: 'NextQuiz Teacher', enabled: false },
    { type: 'separator' },
    { label: 'Show Dashboard', click: () => mainWindow?.show() },
    { type: 'separator' },
    { label: statusLabel, enabled: false },
    ...ipLabels,
    { type: 'separator' },
    {
      label: serverReady ? 'Restart Server' : 'Start Server',
      click: () => serverReady ? restartServer() : startServer()
    },
    { type: 'separator' },
    {
      label: 'Quit NextQuiz',
      click: () => {
        app.isQuitting = true;
        stopServer();
        app.quit();
      }
    }
  ];

  tray.setContextMenu(Menu.buildFromTemplate(template));
}

// ============================================
// NETWORK UTILITIES
// ============================================

function getLocalIPs() {
  const interfaces = os.networkInterfaces();
  const ips = [];

  Object.values(interfaces).forEach(iface => {
    iface.forEach(alias => {
      if (alias.family === 'IPv4' && !alias.internal) {
        ips.push(alias.address);
      }
    });
  });

  return ips;
}

// ============================================
// IPC HANDLERS (Renderer ↔ Main Process)
// ============================================

// Get LAN IP addresses for student connections
ipcMain.handle('get-server-ips', () => {
  return getLocalIPs();
});

// Get current server status
ipcMain.handle('get-server-status', () => {
  return {
    running: serverReady,
    port: serverPort,
    pid: serverProcess?.pid || null
  };
});

// Restart the embedded server
ipcMain.handle('restart-server', async () => {
  restartServer();
  return true;
});

// Stop the embedded server
ipcMain.handle('stop-server', async () => {
  stopServer();
  return true;
});

// Get app info
ipcMain.handle('get-app-info', () => {
  return {
    version: app.getVersion(),
    name: app.getName(),
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron,
    nodeVersion: process.versions.node
  };
});

// Let the renderer request a focus reset when it detects inputs are broken
ipcMain.handle('force-focus-reset', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.blur();
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.focus();
        mainWindow.webContents.focus();
      }
    }, 100);
  }
  return true;
});

// ============================================
// APP LIFECYCLE
// ============================================

app.whenReady().then(() => {
  console.log('NextQuiz Teacher App starting...');

  createWindow();
  createTray();
  startServer();

  // macOS: re-create window when dock icon is clicked
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else {
      mainWindow?.show();
    }
  });
});

// Handle second instance - focus existing window
app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    if (process.env.NODE_ENV === 'development') {
      mainWindow.loadURL(DEV_RENDERER_URL).catch((error) => {
        console.warn(`Could not reload dev renderer on second launch: ${error.message}`);
      });
    }
  }
});

// Keep app running in tray when all windows closed
app.on('window-all-closed', () => {
  // Don't quit - keep running in system tray
  // On macOS this is standard behavior
  if (process.platform !== 'darwin') {
    // On Windows/Linux, app stays in tray
  }
});

// Clean up before quitting
app.on('before-quit', () => {
  app.isQuitting = true;
  stopServer();
});

app.on('will-quit', () => {
  stopServer();
});

console.log('NextQuiz Teacher - Electron Main Process loaded');
