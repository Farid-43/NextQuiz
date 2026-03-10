# 📋 NextQuiz Development Progress Report

> **Document Created:** February 4, 2026  
> **Last Updated:** February 25, 2026  
> **Project:** NextQuiz - LAN-Based Offline Quiz System  
> **Team:** 2 Members (Teammate A & Teammate B)

---

## 📊 Current Progress Overview

```
Progress: ████████████████████████░ 96% Complete (24/25 Steps)

✅ Phase 1: Project Setup (Steps 1-3)     - COMPLETE
✅ Phase 2: Server Core (Steps 4-8)       - COMPLETE
✅ Phase 3: Real-time (Steps 9-11)        - COMPLETE
✅ Phase 4: Student Client (Steps 12-16)  - COMPLETE
✅ Phase 5: Teacher App (Steps 17-21)     - COMPLETE
⏳ Phase 6: Testing & Polish (Steps 22-25) - 3/4 DONE (Step 25 remaining)
```

---

## 🏗️ What We've Built So Far

### The Big Picture

We've completed the **entire backend, student frontend, AND teacher desktop app** of NextQuiz. This means:

- ✅ Database is set up and crash-safe
- ✅ Server can handle all API requests
- ✅ Real-time communication (WebSockets) is ready
- ✅ Students and teachers can connect via sockets
- ✅ Student PWA is complete with mobile-first UI!
- ✅ Teacher Electron desktop app is complete!
- ✅ Quiz editor with drag-drop reordering and CSV/Excel import
- ✅ Live quiz monitor with real-time WebSocket updates
- ✅ Full student management (CRUD, bulk import, bulk actions)
- ✅ Results & Analytics with manual grading (Step 22)
- ✅ Critical path testing — 118 tests passing (Step 23)
- ✅ Electron app built & packaged as Windows installer (Step 24)
- ⏳ Documentation & user guides (Step 25)

```
CURRENT STATE:
┌─────────────────────────────────────────────────────────────┐
│                    WHAT'S WORKING NOW                       │
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │              SERVER (100% Complete)                  │   │
│  │  ┌───────────┐ ┌───────────┐ ┌───────────────────┐  │   │
│  │  │ Database  │ │ REST API  │ │ Socket.io Server  │  │   │
│  │  │ (sql.js)  │ │ (Fastify) │ │ (Real-time)       │  │   │
│  │  │ ✅ Ready  │ │ ✅ Ready  │ │ ✅ Ready          │  │   │
│  │  └───────────┘ └───────────┘ └───────────────────┘  │   │
│  └─────────────────────────────────────────────────────┘   │
│                           │                                 │
│              ┌────────────┼────────────┐                    │
│              ▼                         ▼                    │
│  ┌──────────────────────┐  ┌────────────────────────┐      │
│  │ Student PWA          │  │ Teacher Electron App   │      │
│  │ ✅ COMPLETE!         │  │ ✅ COMPLETE!           │      │
│  │                      │  │                        │      │
│  │ • Login & Register   │  │ • Dashboard            │      │
│  │ • Join Quiz (code)   │  │ • Quiz Editor          │      │
│  │ • Take Quiz          │  │ • Live Monitor         │      │
│  │ • View Results       │  │ • Student Management   │      │
│  │ • Offline Support    │  │ • Sessions List        │      │
│  │ • Crash Recovery     │  │ • Embedded Server      │      │
│  └──────────────────────┘  └────────────────────────┘      │
└─────────────────────────────────────────────────────────────┘
```

---

## 📝 Detailed Step-by-Step Breakdown

---

### Phase 1: Project Setup (Steps 1-3)

**Completed by:** Teammate A

---

#### Step 1: Initialize Monorepo Structure ✅

**What we did:**

- Created a "monorepo" - a single repository containing multiple packages
- Set up npm workspaces to manage dependencies across packages
- Created the folder structure for server, client, and shared code

**Why we did it:**
A monorepo allows us to:

1. Share code between server and client easily
2. Run all parts of the app with a single command (`npm run dev`)
3. Keep everything in sync (one git repo, one version history)
4. Simplify dependency management

**Files created:**

```
NextQuiz/
├── package.json              # Root workspace config
├── packages/
│   ├── server/
│   │   └── package.json      # Server dependencies
│   └── client/
│       └── package.json      # Client dependencies
```

**Key configuration:**

```json
// Root package.json
{
  "workspaces": ["packages/*"]
}
```

This tells npm: "Treat each folder in `packages/` as a separate project, but install all dependencies together."

---

#### Step 2: Set Up SQLite Database with sql.js ✅

**What we did:**

- Installed `sql.js` - a pure JavaScript SQLite implementation
- Created database initialization code
- Implemented "save-on-write" for crash safety
- Created all database tables via migrations

**Why we chose sql.js over better-sqlite3:**

| Feature             | sql.js          | better-sqlite3       |
| ------------------- | --------------- | -------------------- |
| Needs C++ compiler  | ❌ No           | ✅ Yes               |
| Works on any system | ✅ Yes          | ❌ Needs build tools |
| Installation issues | ❌ None         | ✅ Common on Windows |
| Speed               | Slightly slower | Faster               |
| Crash safety        | Manual saves    | Automatic WAL        |

Since sql.js doesn't need native compilation, it works immediately on any computer without installing Visual Studio Build Tools.

**Database tables created:**

```sql
users          -- Students and teachers
quizzes        -- Quiz metadata
questions      -- Quiz questions
quiz_sessions  -- Active quiz sessions
student_states -- Student progress (CRITICAL for recovery)
event_log      -- Write-ahead log for crash recovery
```

**Files created:**

- `packages/server/src/db/index.js` - Database connection and helpers
- `packages/server/src/db/migrations.js` - Table creation

**How save-on-write works:**

```javascript
// Every time we write to the database:
function run(sql, params) {
  db.run(sql, params);
  saveDatabase(); // Immediately write to disk!
}
```

This ensures that if power goes out, the last save contains all recent changes.

---

#### Step 3: Implement Crash Recovery System ✅

**What we did:**

- Created a "write-ahead log" (WAL) system
- Every action is logged BEFORE it's processed
- On server restart, unprocessed events are replayed

**Why we need crash recovery:**

Imagine this scenario:

```
1. Student submits answer
2. Server starts saving to database
3. 💥 POWER OUTAGE 💥
4. Power returns, server restarts
5. Was the answer saved? Maybe partially? 🤷
```

With our crash recovery:

```
1. Student submits answer
2. Server logs: "ANSWER_SUBMITTED" (saved to disk)
3. Server updates student_states
4. Server marks log entry as "processed"
5. 💥 POWER OUTAGE 💥
6. Power returns, server restarts
7. Server checks: any unprocessed events?
8. If yes → replay them
9. Student's answer is guaranteed safe! ✅
```

**Files created:**

- `packages/server/src/db/recovery.js` - Recovery logic

**Key functions:**

```javascript
// Log BEFORE processing (write-ahead)
logEvent('ANSWER_SUBMITTED', sessionId, studentId, { questionId, answer });

// Process the action
updateStudentState(...);

// Mark as processed AFTER success
markEventProcessed(eventId);
```

---

### Phase 2: Server Core (Steps 4-8)

---

#### Step 4: Create Fastify Server Entry Point ✅

**Completed by:** Teammate B

**What we did:**

- Set up Fastify as our HTTP server (faster than Express)
- Configured CORS for LAN access
- Set up static file serving
- Integrated Socket.io for real-time communication
- Added graceful shutdown handling

**Why Fastify over Express:**

- 2-3x faster request handling
- Built-in schema validation
- Better TypeScript support
- Plugin architecture

**Server startup flow:**

```
1. Initialize database (sql.js)
2. Run migrations (create tables if needed)
3. Run crash recovery (replay pending events)
4. Register API routes
5. Initialize Socket.io
6. Start listening on port 3000
7. Display connection URLs for students
```

**Files created:**

- `packages/server/src/index.js` - Main entry point

**What you see when server starts:**

```
═══════════════════════════════════════════════════════
  📡 NextQuiz Server is running!
═══════════════════════════════════════════════════════

  🖥️  Students can connect at:
     → http://192.168.1.109:3000

  🏠 Local: http://localhost:3000
  📊 Health: http://localhost:3000/api/health

═══════════════════════════════════════════════════════
```

---

#### Step 5: Implement Authentication Routes ✅

**Completed by:** Teammate B

**What we did:**

- Created user registration (students)
- Created login for students and teachers
- Implemented session-based authentication
- Added password hashing with bcryptjs

**API Endpoints:**

| Method | Endpoint                  | Purpose               |
| ------ | ------------------------- | --------------------- |
| POST   | `/api/auth/register`      | Register new student  |
| POST   | `/api/auth/login`         | Student login         |
| POST   | `/api/auth/teacher/login` | Teacher login         |
| GET    | `/api/auth/me`            | Get current user info |
| POST   | `/api/auth/logout`        | Logout                |

**How authentication works:**

```
1. User sends email + password
2. Server verifies password (bcrypt compare)
3. Server creates session token (UUID)
4. Server stores: token → userId mapping
5. Client stores token in localStorage
6. All future requests include: Authorization: Bearer <token>
7. Server verifies token on each request
```

**Why session-based auth (not JWT):**

- Simpler for offline/LAN environment
- Can invalidate sessions instantly
- No need for refresh tokens
- Works perfectly for our use case

**Files created:**

- `packages/server/src/routes/auth.js` - All auth endpoints

---

#### Step 6: Implement Quiz Management Routes ✅

**Completed by:** Teammate B

**What we did:**

- Full CRUD for quizzes (Create, Read, Update, Delete)
- Quiz session management (start, pause, resume, end)
- Student management within sessions

**API Endpoints:**

| Method | Endpoint                  | Purpose                 |
| ------ | ------------------------- | ----------------------- |
| POST   | `/api/quiz`               | Create new quiz         |
| GET    | `/api/quiz`               | List all quizzes        |
| GET    | `/api/quiz/:id`           | Get quiz with questions |
| PUT    | `/api/quiz/:id`           | Update quiz             |
| DELETE | `/api/quiz/:id`           | Soft-delete quiz        |
| POST   | `/api/quiz/:id/session`   | Start new session       |
| GET    | `/api/quiz/session/:code` | Get session by code     |
| PUT    | `/api/quiz/session/:id`   | Update session status   |

**Quiz settings supported:**

```javascript
{
  timeLimit: 3600,        // Total quiz time (seconds)
  shuffleQuestions: true, // Randomize order per student
  shuffleOptions: true,   // Randomize answer options
  showResults: true,      // Show score after completion
  passingScore: 60        // Minimum passing percentage
}
```

**Files created:**

- `packages/server/src/routes/quiz.js` - Quiz CRUD operations

---

#### Step 7: Implement Question Import Service ✅

**Completed by:** Teammate A

**What we did:**

- CSV file parsing (comma-separated values)
- Excel file parsing (.xlsx, .xls)
- Question validation
- Bulk import to database

**Why import is important:**
Teachers often have hundreds of questions in Excel. Manual entry would take hours. With import:

- Upload CSV/Excel file
- Preview questions
- Fix any errors
- Import all at once

**Supported question types:**

1. `multiple_choice` - A, B, C, D options
2. `true_false` - True or False
3. `short_answer` - Text input

**CSV Template:**

```csv
question,type,option_a,option_b,option_c,option_d,correct_answer,time_limit,points
"What is 2+2?",multiple_choice,"3","4","5","6","B",30,10
"Earth is flat",true_false,"","","","","false",15,5
```

**Files created:**

- `packages/server/src/services/import.js` - Import logic
- `packages/server/src/routes/questions.js` - Question endpoints

---

#### Step 8: Implement State Manager Service ✅

**Completed by:** Teammate A

**What we did:**

- Created the core state management for student quiz progress
- Implemented seeded random shuffling (reproducible order)
- Built answer submission with write-ahead logging
- Added score calculation

**This is the MOST CRITICAL service** for crash recovery!

**How seeded random works:**

```javascript
const seedrandom = require("seedrandom");

// Same seed = SAME "random" sequence every time
const seed = `${sessionId}-${studentId}`;
// Student ABC in Session XYZ always gets: [Q3, Q1, Q5, Q2, Q4]

// After power outage:
// Same seed = SAME order restored!
```

**Why this matters:**
Without seeded random, if power goes out and student reconnects:

- ❌ New random order = confusing
- ❌ Previous answers might be for wrong questions
- ✅ With seed: exact same order = seamless recovery

**Key functions:**

```javascript
createStudentState(sessionId, studentId)
  → Creates new state with shuffled questions

submitAnswer(sessionId, studentId, questionId, answer)
  → Saves answer with write-ahead logging

navigateQuestion(sessionId, studentId, questionIndex)
  → Updates current question position

getStudentState(sessionId, studentId)
  → Retrieves current state

recoverStudentState(sessionId, studentId)
  → Recovers state after crash

finishQuiz(sessionId, studentId)
  → Marks quiz complete, calculates score

calculateScore(sessionId, studentId)
  → Computes final score
```

**Files created:**

- `packages/server/src/services/state-manager.js` - State management

---

### Phase 3: Real-time Communication (Steps 9-11)

**Completed by:** Teammate B

---

#### Step 9: Set Up Socket.io Server ✅

**What we did:**

- Integrated Socket.io with Fastify server
- Created authentication middleware for sockets
- Implemented room management (sessions)
- Set up connection tracking (socket ↔ user mapping)
- Added heartbeat/ping-pong for connection monitoring

**Why Socket.io:**
Real-time features need instant communication:

- Teacher starts quiz → All students notified instantly
- Student submits answer → Teacher sees it immediately
- Teacher kicks student → Student removed instantly

HTTP polling would be too slow and resource-intensive.

**Socket authentication flow:**

```
1. Client connects with token in handshake
2. Server middleware verifies token
3. If valid → connection allowed, user attached to socket
4. If invalid → connection rejected
```

**Room structure:**

```
session:ABC123     ← All students in this session
teacher:ABC123     ← Only the teacher (for private events)
```

**Files created:**

- `packages/server/src/sockets/index.js` - Socket.io setup

---

#### Step 10: Implement Student Socket Handlers ✅

**What we did:**

- `student:join-session` - Join quiz by session code
- `student:submit-answer` - Submit answer (crash-safe)
- `student:navigate` - Move to different question
- `student:finish-quiz` - Complete the quiz
- `student:sync-state` - Recover state after reconnection
- `student:get-question` - Get question data

**Event flow when student answers:**

```
1. Student clicks answer option
2. Client emits: student:submit-answer { questionId, answer }
3. Server logs event (write-ahead)
4. Server updates student_states
5. Server marks event processed
6. Server emits: answer:confirmed { questionId }
7. Server notifies teacher: student:answered { studentId, questionId }
```

**Files created:**

- `packages/server/src/sockets/studentHandlers.js` - Student events

---

#### Step 11: Implement Teacher Socket Handlers ✅

**What we did:**

- `teacher:create-session` - Create new quiz session
- `teacher:start-quiz` - Start the quiz
- `teacher:pause-quiz` - Pause all students
- `teacher:resume-quiz` - Resume with remaining time
- `teacher:end-quiz` - End quiz, calculate all scores
- `teacher:kick-student` - Remove misbehaving student
- `teacher:extend-time` - Add more time
- `teacher:subscribe-stats` - Get live statistics every 2 seconds
- `teacher:get-session` - Get session details
- `teacher:get-results` - Get detailed results with analytics

**Live stats include:**

```javascript
{
  totalStudents: 30,
  activeStudents: 28,
  finishedStudents: 2,
  averageProgress: 45,  // percentage
  averageScore: 78,     // for finished students
  students: [
    { name: "John", progress: 60, status: "active" },
    { name: "Jane", progress: 100, status: "finished", score: 85 }
  ]
}
```

**Files created:**

- `packages/server/src/sockets/teacherHandlers.js` - Teacher events

---

### Phase 4: Student Client PWA (Steps 12-16) ✅ COMPLETE!

**Completed by:** Teammate A

---

#### Step 12: Set Up React PWA with Vite ✅

**What we did:**

- Created React 18 application with Vite bundler
- Configured React Router for navigation
- Set up PWA manifest and service worker
- Created mobile-first responsive CSS

**Why Vite:**

- 10-100x faster than Create React App
- Hot Module Replacement (instant updates)
- Built-in PWA plugin support
- Modern ES modules

**Files created:**

- `packages/client/package.json` - Dependencies (React, Zustand, Dexie, Socket.io-client)
- `packages/client/vite.config.js` - Vite configuration with PWA plugin
- `packages/client/index.html` - HTML entry point
- `packages/client/src/main.jsx` - React entry point
- `packages/client/src/App.jsx` - Main app with routing
- `packages/client/src/index.css` - Global styles with CSS variables

---

#### Step 13: Set Up IndexedDB with Dexie.js ✅

**What we did:**

- Installed Dexie.js for IndexedDB abstraction
- Created tables for auth, sessions, quiz state, pending actions
- Implemented crash recovery on client side
- Built offline action queue

**Why IndexedDB + Dexie:**

- Survives browser close (unlike sessionStorage)
- Much more storage than localStorage
- Supports complex queries
- Dexie makes it as easy as MongoDB

**Database schema:**

```javascript
db.version(1).stores({
  auth: "id, email", // Single user auth
  currentSession: "id, sessionId, sessionCode, status",
  quizState: "id, sessionId", // Full state backup
  pendingActions: "++id, type, synced, timestamp", // Offline queue
});
```

**Files created:**
| File | Purpose |
|------|---------|
| `src/db/index.js` | Database setup + all CRUD helpers |
| `src/db/hooks.js` | React hooks for database access |
| `src/db/sync.js` | Sync queue management for offline |

---

#### Step 14: Create Zustand Stores ✅

**What we did:**

- Created 3 Zustand stores for state management
- Integrated with IndexedDB for persistence
- Added automatic state recovery

**Why Zustand over Redux:**

- Much simpler API (no actions, reducers, etc.)
- Smaller bundle size
- Works great with React hooks
- No provider wrapper needed

**Stores created:**

| Store                | Purpose        | Key State                                         |
| -------------------- | -------------- | ------------------------------------------------- |
| `authStore.js`       | Authentication | user, token, isAuthenticated, login(), logout()   |
| `quizStore.js`       | Quiz progress  | session, questions, answers, status, currentIndex |
| `connectionStore.js` | Network status | isOnline, isConnected, latency, reconnectAttempts |

**Files created:**
| File | Purpose |
|------|---------|
| `src/stores/authStore.js` | Login/logout, token persistence |
| `src/stores/quizStore.js` | Full quiz state with IndexedDB backup |
| `src/stores/connectionStore.js` | Network & socket status |
| `src/stores/index.js` | Export all stores |

---

#### Step 15: Implement Socket.io Client Service ✅

**What we did:**

- Created socket.io client wrapper with auto-reconnect
- Integrated with all stores for real-time updates
- Implemented offline queue sync
- Added ping/pong for latency measurement

**Key features:**

- Auto-reconnect with exponential backoff
- Offline action queue (answers saved locally, sync when online)
- State sync after reconnection
- Latency tracking

**Socket events handled:**

```javascript
// Outgoing (client → server)
joinSession(sessionCode)      // Join a quiz session
submitAnswer(questionId, answer)  // Submit answer
navigateToQuestion(index)     // Track position
finishQuiz()                  // Complete quiz

// Incoming (server → client)
quiz:started       → Update status to 'active'
quiz:paused        → Update status to 'paused'
quiz:resumed       → Update status to 'active'
quiz:ended         → Calculate & show results
student:kicked     → Update status to 'kicked'
answer:confirmed   → Mark answer as synced
```

**Files created:**
| File | Purpose |
|------|---------|
| `src/services/socket.js` | Full socket.io client (584 lines) |
| `src/services/api.js` | REST API helper |
| `src/services/index.js` | Export all services |

---

#### Step 16: Build Student UI Components ✅

**What we did:**

- Built 4 main pages with mobile-first design
- Created 5 reusable components
- Full integration with stores and socket service
- Accessibility features (ARIA attributes)

**Pages created:**

| Page    | File                    | Purpose                                               |
| ------- | ----------------------- | ----------------------------------------------------- |
| Login   | `src/pages/Login.jsx`   | Student login/registration with authStore integration |
| Lobby   | `src/pages/Lobby.jsx`   | Enter session code, join quiz, see waiting status     |
| Quiz    | `src/pages/Quiz.jsx`    | Take quiz with timer, navigation, offline support     |
| Results | `src/pages/Results.jsx` | View score, answer review, pass/fail status           |

**Components created:**

| Component        | File                                  | Purpose                                               |
| ---------------- | ------------------------------------- | ----------------------------------------------------- |
| Question         | `src/components/Question.jsx`         | Display question with options (MC, T/F, short answer) |
| QuestionNav      | `src/components/QuestionNav.jsx`      | Navigation dots/grid for jumping between questions    |
| Timer            | `src/components/Timer.jsx`            | Countdown timer with warning states                   |
| ConnectionStatus | `src/components/ConnectionStatus.jsx` | Online/offline indicator banner                       |
| Button           | `src/components/Button.jsx`           | Reusable styled button                                |

**Styles created:**

| Style File                        | Purpose                     |
| --------------------------------- | --------------------------- |
| `src/styles/Login.css`            | Login page styling          |
| `src/styles/Lobby.css`            | Lobby page + waiting card   |
| `src/styles/Quiz.css`             | Quiz page + status screens  |
| `src/styles/Results.css`          | Results page + score circle |
| `src/styles/Question.css`         | Question options + types    |
| `src/styles/QuestionNav.css`      | Navigation dots/grid        |
| `src/styles/Timer.css`            | Timer + warning states      |
| `src/styles/ConnectionStatus.css` | Connection banner           |
| `src/styles/Button.css`           | Button component            |

**Quiz flow:**

```
1. Student logs in → authStore.login()
2. Navigate to Lobby → Enter 6-digit code
3. Socket: joinSession() → Waiting screen
4. Teacher starts quiz → status: 'active'
5. Answer questions → submitAnswer() (syncs or queues)
6. Finish quiz → socketFinishQuiz()
7. See results → Results page with score
```

**Quiz statuses handled:**

```
idle     → No active session
waiting  → Joined session, waiting for teacher
active   → Quiz in progress
paused   → Teacher paused quiz
finished → Quiz complete, results available
kicked   → Removed by teacher
```

---

## ✅ Phase 5: Teacher Electron App (Steps 17-21) — COMPLETE!

**Completed by:** February 24, 2026

---

### Step 17: Set Up Electron Main Process ✅

**What we did:**

- Created a full Electron desktop application shell
- Embedded the Fastify server as a child process (fork)
- Implemented system tray integration with server status
- Set up IPC (Inter-Process Communication) bridge via preload script
- Added single-instance lock to prevent duplicate app windows
- Configured auto-restart if the server crashes

**Why we did it:**
The teacher needs a **standalone desktop app** — not just a browser tab. Electron lets us:

1. **Embed the server directly** inside the app, so the teacher doesn't need to run terminal commands
2. **System tray** keeps the server running even when the window is minimized
3. **IPC bridge** lets the React UI communicate with the Electron main process securely (e.g., get LAN IPs, restart server)
4. **Single-instance lock** prevents the teacher from accidentally opening two servers on the same port
5. **Auto-restart on crash** means the quiz session keeps going even if the server process dies unexpectedly

**How the embedded server works:**

```
┌──────────────────────────────────┐
│       ELECTRON MAIN PROCESS      │
│                                   │
│  1. app.whenReady()               │
│  2. createWindow()  → BrowserWindow (loads renderer)
│  3. createTray()    → System tray icon
│  4. startServer()   → fork('server/src/index.js')
│                                   │
│  Server ←→ Main Process (IPC)     │
│  Main Process ←→ Renderer (preload bridge)
│                                   │
│  On crash → auto-restart in 3s    │
│  On quit  → stopServer() + cleanup│
└──────────────────────────────────┘
```

**Preload bridge (security best practice):**
Instead of giving the renderer full Node.js access (dangerous), we expose only specific methods:

```javascript
// preload.js - Only these methods are available in the browser
window.electronAPI = {
  getServerIPs()      // Get LAN addresses for students
  getServerStatus()   // Check if server is running
  restartServer()     // Restart the embedded server
  stopServer()        // Stop the server
  getAppInfo()        // App version/platform info
  onServerStatus(cb)  // Listen for server status changes
  onServerError(cb)   // Listen for server errors
  isElectron: true    // Quick check if running in Electron
}
```

**Build configuration:**
The `package.json` includes `electron-builder` config for packaging:

- Windows: NSIS installer (`.exe`)
- macOS: DMG
- Linux: AppImage
- Server code is bundled as `extraResources` so it ships alongside the app

**Files created:**

| File                                | Lines | Purpose                                                               |
| ----------------------------------- | ----- | --------------------------------------------------------------------- |
| `packages/teacher-app/main.js`      | 382   | Electron main process — window, tray, server management, IPC handlers |
| `packages/teacher-app/preload.js`   | 68    | Secure IPC bridge between main and renderer                           |
| `packages/teacher-app/package.json` | 66    | App config with electron-builder scripts                              |

---

### Step 18: Build Teacher Dashboard & Auth ✅

**What we did:**

- Created the React renderer app with Vite inside `teacher-app/renderer/`
- Built a login page with **two modes** — "Login" (returning teacher) and "First-Time Setup" (creates the teacher account)
- Built a comprehensive dashboard showing server status, LAN IPs, quiz stats, and quick actions
- Created a sidebar navigation layout with all routes
- Implemented `AuthContext` for session management with localStorage persistence
- Built a reusable API service that wraps `fetch` with Bearer token auth

**Why we did it:**

1. **Two login modes** — On first launch, there's no teacher account in the database. The "Setup" mode calls `/api/auth/teacher/setup` with a setup key (`nextquiz-setup-2026`) to create the initial teacher. After that, only "Login" mode is needed.
2. **AuthContext** — React Context provides global auth state. It automatically checks if a stored token is still valid on app load, and only allows teacher-role users (students who try to log in here get rejected).
3. **Dashboard** — The teacher needs an at-a-glance view: Is the server running? What's the LAN IP students should connect to? How many quizzes exist? Are there active sessions?
4. **Sidebar layout** — All teacher pages (Dashboard, Quizzes, Sessions, Students, Results) are accessible from a persistent sidebar, with the teacher's name and a logout button at the bottom.

**Login flow:**

```
First-Time Setup:
1. Teacher enters name, email, password, setup key
2. Frontend calls POST /api/auth/teacher/setup
3. Server verifies setup key = "nextquiz-setup-2026"
4. Server creates teacher account with role='teacher'
5. Frontend then calls POST /api/auth/login with same credentials
6. Token stored in localStorage → Dashboard loads

Returning Login:
1. Teacher enters email + password
2. Frontend calls POST /api/auth/login
3. Server verifies role === 'teacher' (students rejected here)
4. Token stored → Dashboard loads
```

**Dashboard features:**

```
┌─────────────────────────────────────────────────────────┐
│  📡 NextQuiz - Teacher Dashboard                        │
├──────────┬──────────────────────────────────────────────┤
│          │                                              │
│ 🏠 Dash  │  ┌────────────┐ ┌──────────┐ ┌──────────┐  │
│ 📝 Quiz  │  │ Server     │ │ Quick    │ │ Stats    │  │
│ ➕ Create│  │ Status: ✅ │ │ Actions  │ │ 5 quizzes│  │
│ 📡 Sess  │  │ IP: 192..  │ │ + Create │ │ 50 Q's   │  │
│ 👥 Stud  │  │ Port: 3000 │ │ 📋 View  │ │          │  │
│ 📊 Resul │  └────────────┘ └──────────┘ └──────────┘  │
│          │                                              │
│ ──────── │  ┌──────────────────────────────────────┐    │
│ Teacher  │  │ Recent Quizzes                       │    │
│ Email    │  │ • Biology Final (10 Q) — Edit | Start│    │
│ [Logout] │  │ • Math Test (20 Q)    — Edit | Start│    │
│          │  └──────────────────────────────────────┘    │
└──────────┴──────────────────────────────────────────────┘
```

**Electron ↔ Browser compatibility:**
The dashboard checks `window.electronAPI` — if it exists (running in Electron), it fetches real LAN IPs and server status from the main process. If not (running as standalone Vite dev server), it falls back to assuming `localhost:3000`. This lets developers test the teacher UI in a regular browser during development.

**Files created:**

| File                                   | Lines | Purpose                                                                        |
| -------------------------------------- | ----- | ------------------------------------------------------------------------------ |
| `renderer/src/App.jsx`                 | 88    | React Router with protected/auth routes                                        |
| `renderer/src/main.jsx`                | 12    | React entry point                                                              |
| `renderer/src/pages/Login.jsx`         | 143   | Login + First-Time Setup with toggle                                           |
| `renderer/src/pages/Dashboard.jsx`     | 256   | Server status, LAN IPs, quiz stats, quick actions                              |
| `renderer/src/components/Layout.jsx`   | 61    | Sidebar nav + main content outlet                                              |
| `renderer/src/context/AuthContext.jsx` | 119   | Auth state, login/setup/logout, token persistence                              |
| `renderer/src/services/api.js`         | 109   | Fetch wrapper with Bearer auth, file upload support                            |
| `renderer/src/styles/global.css`       | 500+  | Full dark theme CSS (variables, layout, cards, tables, modals, forms, buttons) |
| `renderer/index.html`                  | —     | HTML entry with viewport meta                                                  |
| `renderer/package.json`                | —     | React, React Router, socket.io-client, @hello-pangea/dnd                       |
| `renderer/vite.config.js`              | —     | Vite config with React plugin                                                  |

---

### Step 19: Create Quiz Editor ✅

**What we did:**

- Built a full quiz editor page with create/edit modes
- Implemented question CRUD (add, edit, delete) with modal forms
- Added drag-and-drop question reordering using `@hello-pangea/dnd`
- Built CSV/Excel file import with file picker modal
- Created quiz settings panel (time limit, shuffle, passing score)
- Built Quizzes list page with table view, start session, edit, delete actions

**Why we did it:**

1. **Quiz Editor** — The teacher needs to create quizzes, add questions, and organize them. Without this UI, they'd need to use Postman/curl to call APIs.
2. **Drag & Drop Reordering** — Teachers want to control question order. `@hello-pangea/dnd` (accessible fork of `react-beautiful-dnd`) makes this intuitive — just drag a question card up or down, and the new order is saved via `PUT /api/quiz/:id/questions/reorder`.
3. **Question Form Modal** — Supports all 3 question types (multiple choice, true/false, short answer). For multiple choice, dynamic option inputs let you add/remove answer choices. Form validates before submission.
4. **CSV Import Modal** — For teachers with existing question banks. Uses the `FormData` + `fetch` file upload API we built in `api.js` to call `POST /api/quiz/:quizId/questions/import`.
5. **Quizzes List** — A table showing all quizzes with question count, creation date, and action buttons (Edit, Start Session, Delete).

**Question types supported:**

```
┌─────────────────────────────────────────────────┐
│ Multiple Choice:                                │
│  What is DNA?                                   │
│  ○ Protein  ○ Sugar  ● Nucleic Acid  ○ Lipid   │
│  Correct: Nucleic Acid                          │
├─────────────────────────────────────────────────┤
│ True/False:                                     │
│  The sun is a star                              │
│  ○ True  ○ False                                │
│  Correct: True                                  │
├─────────────────────────────────────────────────┤
│ Short Answer:                                   │
│  What is the capital of France?                 │
│  [_________________________]                    │
│  Correct: Paris                                 │
└─────────────────────────────────────────────────┘
```

**Editor page sections:**

```
1. Quiz Details Form (title, description)
2. Settings Panel (time limit, shuffle, passing score, allow back-navigation)
3. Question List with drag handles
4. Add Question / Import buttons
5. Question Form Modal (appears on add/edit)
6. Import Modal (CSV/Excel file upload)
```

**Files created:**

| File                                       | Lines | Purpose                                               |
| ------------------------------------------ | ----- | ----------------------------------------------------- |
| `renderer/src/pages/QuizEditor.jsx`        | 437   | Full quiz editor — CRUD, settings, drag-drop reorder  |
| `renderer/src/pages/Quizzes.jsx`           | 135   | Quiz list table with Edit, Start, Delete actions      |
| `renderer/src/components/QuestionForm.jsx` | ~200  | Modal form for adding/editing questions (all 3 types) |
| `renderer/src/components/ImportModal.jsx`  | ~150  | CSV/Excel file upload modal with preview              |

---

### Step 20: Build Live Quiz Monitor ✅

**What we did:**

- Built a real-time live quiz monitoring page using Socket.io client
- Shows live student progress, scores, and connection status
- Implemented teacher controls: Start, Pause, Resume, End quiz
- Added kick student functionality
- Created time extension feature
- Auto-refreshing stats every 2 seconds via WebSocket
- Built Sessions list page showing active and past sessions

**Why we did it:**

1. **Live Monitor** — During a quiz, the teacher needs to see who's connected, how far each student has progressed, who's finished, and what the average score is — all in real time, not by refreshing a page.
2. **Socket.io Client** — The monitor connects to the server via WebSocket (same `socket.io-client` library the student uses). It subscribes to `teacher:subscribe-stats` which sends a stats payload every 2 seconds with all student states.
3. **Quiz Controls** — The teacher must be able to pause the quiz (if there's a disruption), resume it, extend the time (if students are struggling), kick a misbehaving student, or end the quiz early.
4. **Sessions List** — Shows all quiz sessions (active and past) with their codes, student counts, and status badges. Active sessions have a "Monitor" button that goes directly to the live monitor.

**Live monitor layout:**

```
┌─────────────────────────────────────────────────────┐
│  📡 Live Quiz Monitor                               │
│  Quiz: Biology Final  |  Code: ABC123  |  🟢 Active │
├─────────────────────────────────────────────────────┤
│                                                     │
│  ┌──────┐  ┌──────┐  ┌──────┐  ┌──────┐           │
│  │  30  │  │  28  │  │  2   │  │  45% │           │
│  │Total │  │Active│  │Done  │  │Avg   │           │
│  └──────┘  └──────┘  └──────┘  └──────┘           │
│                                                     │
│  [⏸ Pause] [⏹ End Quiz] [⏰ +5 min]               │
│                                                     │
│  ┌─────────────────────────────────────────────┐   │
│  │ Student         Progress    Status    Score  │   │
│  │ Alice           ████░░ 60%  🟢 Active   —   │   │
│  │ Bob             ██████ 100% ✅ Finished 85%  │   │
│  │ Carol           ██░░░░ 30%  🟢 Active   —   │   │
│  │ Dave            ░░░░░░  0%  🔴 Offline  —   │   │
│  └─────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────┘
```

**Socket events used by the monitor:**

```javascript
// Teacher subscribes to live stats
socket.emit('teacher:subscribe-stats', { sessionId });

// Server sends stats every 2 seconds
socket.on('stats:update', (data) => {
  // data.totalStudents, data.activeStudents, data.finishedStudents
  // data.averageProgress, data.averageScore, data.students[]
});

// Real-time notifications
socket.on('student:joined', (data) => ...);    // "Alice joined"
socket.on('student:finished', (data) => ...);  // "Bob finished! Score: 85%"
socket.on('student:disconnected', (data) => ...); // "Carol disconnected"
```

**Why Socket.io instead of polling:**
Polling (making HTTP requests every few seconds) would:

- Use more bandwidth (full HTTP headers each time)
- Be slower (minimum 1-2 second delay)
- Not scale well with 30+ students

Socket.io keeps a persistent connection and pushes updates instantly — the teacher sees a student's answer appear within milliseconds of submission.

**Files created:**

| File                                 | Lines | Purpose                                                        |
| ------------------------------------ | ----- | -------------------------------------------------------------- |
| `renderer/src/pages/LiveMonitor.jsx` | 543   | Real-time monitor with Socket.io, quiz controls, student table |
| `renderer/src/pages/Sessions.jsx`    | 161   | Sessions list with active/past separation, status badges       |

**Server endpoint added:**

| Method | Endpoint             | Purpose                                      |
| ------ | -------------------- | -------------------------------------------- |
| GET    | `/api/quiz/sessions` | List all quiz sessions for the Sessions page |

---

### Step 21: Implement Student Management ✅

**What we did:**

- Built a full student management page with CRUD operations
- Added modal forms for Add/Edit student
- Implemented bulk import (paste CSV-style text: name, email, password)
- Added bulk delete and bulk password reset
- Built a detailed student view with quiz history and stats
- Created 8 new server API endpoints for student operations
- Added search and sort functionality

**Why we did it:**

1. **Teacher creates student accounts** — In a school lab setting, the teacher pre-creates accounts for students rather than letting them self-register. This ensures consistent naming, controlled access, and the ability to reset passwords.
2. **Bulk import** — If a teacher has 30+ students, creating them one-by-one is tedious. The bulk import lets the teacher paste a CSV-style list (`Alice, alice@school.com, pass123`) and create all accounts at once.
3. **Bulk actions** — After exams, the teacher may want to reset all passwords to a default, or delete old student accounts. Bulk operations save time.
4. **Quiz history per student** — The teacher can click a student to see all quizzes they've taken, their scores, and completion status. This helps identify struggling students.
5. **Server-side search & sort** — With many students, the teacher needs to quickly find a specific student by name or email, and sort by score, activity, or creation date.

**Student management features:**

```
┌─────────────────────────────────────────────────────────┐
│  👥 Students (15 total)                                 │
│                                                         │
│  [🔍 Search...]  [➕ Add Student] [📥 Bulk Import]      │
│                                                         │
│  ☐ Name           Email              Quizzes  Avg Score │
│  ☐ Alice Johnson   alice@school.com   3       85%       │
│  ☐ Bob Smith       bob@school.com     2       72%       │
│  ☐ Carol Davis     carol@school.com   3       91%       │
│                                                         │
│  Selected: 2  [🗑️ Delete] [🔑 Reset Passwords]          │
└─────────────────────────────────────────────────────────┘
```

**Server API endpoints created:**

| Method | Endpoint                            | Purpose                                                  |
| ------ | ----------------------------------- | -------------------------------------------------------- |
| GET    | `/api/students`                     | List all students with quiz stats (searchable, sortable) |
| POST   | `/api/students`                     | Create a single student account                          |
| POST   | `/api/students/bulk`                | Create multiple students at once                         |
| GET    | `/api/students/:id`                 | Get student detail with quiz history                     |
| PUT    | `/api/students/:id`                 | Update student name/email                                |
| PUT    | `/api/students/:id/password`        | Reset a student's password                               |
| DELETE | `/api/students/:id`                 | Delete a student and their data                          |
| POST   | `/api/students/bulk-delete`         | Delete multiple students                                 |
| POST   | `/api/students/bulk-reset-password` | Reset passwords for multiple students                    |

**Why these specific endpoints:**

- **GET with search/sort** — The student list uses SQL `LIKE` for search and parameterized `ORDER BY` for sorting. We also JOIN with `student_states` to compute per-student stats (quiz count, avg score, last activity) in a single query — efficient for large student counts.
- **Bulk operations** — Instead of making N individual API calls (slow, unreliable), a single bulk endpoint handles all insertions/deletions in one transaction.
- **Separate password endpoint** — Password changes are a distinct security operation. The PUT for profile info (name/email) doesn't touch the password, preventing accidental overwrites.

**Files created:**

| File                              | Lines | Purpose                                                 |
| --------------------------------- | ----- | ------------------------------------------------------- |
| `renderer/src/pages/Students.jsx` | 805   | Full student management UI (list, modals, bulk actions) |
| `server/src/routes/students.js`   | 398   | All 8 student API endpoints with auth middleware        |

---

## 🚀 What's Coming Next

### Phase 6: Testing & Polish (Steps 22-25)

#### Step 22: Results & Analytics + Manual Grading ✅

**What we did:**
- Added `manual_grades` column to `student_states` table for short-answer grading
- Created `POST /api/quiz/session/:sessionId/grade` endpoint for teacher manual grading
- Updated `calculateScore()` to respect manual grades for short-answer questions
- Results API now returns `needs_review`, `points_earned`, `max_points`, `manually_graded` fields
- Changed defaults: `time_limit` default NULL (unlimited), `points` default 1

**Why this matters:** Multiple-choice questions auto-grade, but short-answer questions need teacher review. The manual grading system lets teachers award partial/full credit.

#### Step 23: Critical Path Testing ✅

**What we did:**
- Created comprehensive test suite with Jest v30 (118 tests across 4 test suites)
- Test covers: database operations, API routes, state management, crash recovery
- Uses sql.js in-memory databases for fast isolated testing
- Seed helpers: `createTestTeacher`, `createTestStudent`, `createTestQuiz`, `createTestSession`
- Added `_setDatabaseForTest()` hook in db/index.js for test database injection

**Test Results:** All 118 tests passing across 4 suites.

```bash
# Run tests
cd packages/server && npm test
```

#### Step 24: Build & Package Electron App ✅

**What we did:**
- Generated app icons (256x256 icon.png + 32x32 tray-icon.png)
- Fixed server path resolution for production: uses `process.resourcesPath` when packaged
- Added `NEXTQUIZ_DATA_DIR` env var for writable data directory in production
- Configured electron-builder with NSIS target (Windows installer)
- Built renderer with Vite (772 modules, optimized production bundle)
- Packaged as `NextQuiz Teacher Setup 1.0.0.exe` (72.86 MB NSIS installer)
- Server src + node_modules bundled as extraResources

**Build Output:**
```
packages/teacher-app/dist/
├── win-unpacked/                    # Unpacked app (can run directly)
│   ├── NextQuiz Teacher.exe         # Main executable (168 MB)
│   └── resources/
│       └── server/                  # Bundled server
│           ├── src/                 # Server source
│           ├── node_modules/        # Server dependencies
│           └── package.json
└── NextQuiz Teacher Setup 1.0.0.exe # NSIS installer (72.86 MB)
```

**Build Commands:**
```bash
# Build renderer + package Electron
cd packages/teacher-app
npm run build

# Or build from root
npm run build:teacher
```

#### Step 25: Documentation ⏳

- User guide for teachers
- Student quick-start guide
- API documentation
- Deployment guide for lab setup

**🎉 After Step 25:** Ready for lab deployment!

---

## 📅 Milestones

| Milestone               | Steps       | Status     |
| ----------------------- | ----------- | ---------- |
| **Backend Complete**    | Steps 1-11  | ✅ DONE    |
| **Student UI Complete** | Steps 12-16 | ✅ DONE    |
| **Teacher Dashboard**   | Steps 17-18 | ✅ DONE    |
| **Teacher Full UI**     | Steps 19-21 | ✅ DONE    |
| **Results & Analytics** | Step 22     | ✅ DONE    |
| **Testing**             | Step 23     | ✅ DONE    |
| **Electron Packaged**   | Step 24     | ✅ DONE    |
| **Documentation**       | Step 25     | ⏳ Pending |

---

## 📦 Using the Packaged Installer (Step 24)

### Installation

1. Navigate to `packages/teacher-app/dist/`
2. Run **"NextQuiz Teacher Setup 1.0.0.exe"**
3. Follow the NSIS installer wizard (choose install location, desktop shortcut, etc.)
4. Launch **NextQuiz Teacher** from the desktop shortcut or Start Menu

### First Launch

1. The app opens and automatically starts the embedded server on port 3000
2. Wait for the server status indicator to show **"Running"** (green)
3. Do the **First-Time Teacher Setup** (create teacher account with setup key `nextquiz-setup-2026`)
4. The Dashboard shows your LAN IP addresses — share these with students

### Connecting Students

1. Students connect from their devices (phones/tablets/laptops) on the **same LAN/Wi-Fi**
2. Students open a browser and navigate to: `http://<TEACHER_IP>:3000`
3. Students register/login, then enter the quiz session code to join

### Running Without Installer (Portable)

You can also run the app directly from the unpacked directory:
```
packages/teacher-app/dist/win-unpacked/NextQuiz Teacher.exe
```

---

## 🧪 How to Test the Application (Dev Mode)

### 1. Start all services

```bash
cd C:\Users\USER\Desktop\NextQuiz

# Terminal 1: Start the server
cd packages/server && node src/index.js

# Terminal 2: Start the teacher UI (dev mode, without Electron)
cd packages/teacher-app/renderer && npx vite --port 5174

# Terminal 3: Start the student client
cd packages/client && npx vite --port 5173
```

### 2. Access the apps

| App                   | URL                     | Purpose                         |
| --------------------- | ----------------------- | ------------------------------- |
| **Server API**        | `http://localhost:3000` | Backend (health: `/api/health`) |
| **Teacher Dashboard** | `http://localhost:5174` | Teacher login, quiz management  |
| **Student Client**    | `http://localhost:5173` | Student login, take quizzes     |

### 3. First-time teacher setup

1. Open `http://localhost:5174`
2. Click **"First-Time Setup"** tab
3. Fill in:
   - Name: `Your Name`
   - Setup Key: `nextquiz-setup-2026` (default)
   - Email: `your@email.com`
   - Password: (min 6 characters)
4. Click "Create Teacher Account"
5. After setup, use **"Login"** tab for subsequent logins

### 4. Create students

**Option A: Via Teacher Dashboard**

- Log into teacher dashboard → Navigate to **Students** → Click "Add Student"

**Option B: Via API**

```
POST http://localhost:3000/api/auth/register
Body: { "email": "student@test.com", "password": "123456", "name": "Test Student" }
```

### 5. Full quiz flow

```
1. Teacher: Create Quiz → Add Questions → Start Session
2. Students: Login → Enter session code → Wait
3. Teacher: Click "Start Quiz"
4. Students: Answer questions → Finish
5. Teacher: Monitor in real-time → End Quiz → View Results
```

---

## 📁 Current File Structure

```
NextQuiz/
├── 📄 package.json           # Root workspace config
├── 📄 plan.md                # Full implementation plan (25 steps)
├── 📄 details.md             # This file
├── 📄 README.md              # Project readme
├── 📄 test_import.csv        # Sample CSV import file
│
└── 📂 packages/
    │
    ├── 📂 server/            # Backend (100% Complete) ✅
    │   ├── 📄 package.json
    │   ├── 📂 data/          # Database files
    │   │   └── 📄 nextquiz.db
    │   ├── 📂 tests/         # Jest test suites (Step 23)
    │   │   ├── 📄 setup.js
    │   │   ├── 📄 db.test.js
    │   │   ├── 📄 auth.test.js
    │   │   ├── 📄 quiz.test.js
    │   │   └── 📄 state-manager.test.js
    │   └── 📂 src/
    │       ├── 📄 index.js           # Server entry point (Fastify + Socket.io)
    │       ├── 📂 db/
    │       │   ├── 📄 index.js       # Database connection & helpers
    │       │   ├── 📄 migrations.js  # Table creation SQL
    │       │   └── 📄 recovery.js    # Crash recovery logic
    │       ├── 📂 routes/
    │       │   ├── 📄 auth.js        # Login/register/teacher-setup endpoints
    │       │   ├── 📄 quiz.js        # Quiz CRUD + session endpoints
    │       │   ├── 📄 questions.js   # Question CRUD + import
    │       │   └── 📄 students.js    # Student management (Step 21) ← NEW
    │       ├── 📂 services/
    │       │   ├── 📄 import.js      # CSV/Excel import logic
    │       │   └── 📄 state-manager.js # Student state + crash recovery
    │       └── 📂 sockets/
    │           ├── 📄 index.js       # Socket.io setup + auth middleware
    │           ├── 📄 studentHandlers.js  # Student events (join, submit, etc.)
    │           └── 📄 teacherHandlers.js  # Teacher events (start, pause, kick, etc.)
    │
    ├── 📂 teacher-app/       # Teacher Desktop App (Packaged) ✅
    │   ├── 📄 main.js             # Electron main process (382 lines)
    │   ├── 📄 preload.js          # Secure IPC bridge (68 lines)
    │   ├── 📄 package.json        # Electron + electron-builder config
    │   ├── 📂 assets/             # App icons (icon.png + tray-icon.png)
    │   ├── 📂 dist/               # Build output (Step 24)
    │   │   ├── 📄 NextQuiz Teacher Setup 1.0.0.exe  # NSIS installer
    │   │   └── 📂 win-unpacked/   # Portable app
    │   └── 📂 renderer/           # React UI (Vite)
    │       ├── 📄 index.html
    │       ├── 📄 package.json
    │       ├── 📄 vite.config.js
    │       └── 📂 src/
    │           ├── 📄 App.jsx           # React Router with protected routes
    │           ├── 📄 main.jsx          # React entry point
    │           ├── 📂 pages/
    │           │   ├── 📄 Dashboard.jsx   # Server status, stats, quick actions (256 lines)
    │           │   ├── 📄 Login.jsx       # Login + first-time setup (143 lines)
    │           │   ├── 📄 Quizzes.jsx     # Quiz list with table (135 lines)
    │           │   ├── 📄 QuizEditor.jsx  # Full quiz editor (437 lines)
    │           │   ├── 📄 Sessions.jsx    # Active/past sessions (161 lines)
    │           │   ├── 📄 LiveMonitor.jsx # Real-time monitoring (543 lines)
    │           │   ├── 📄 Students.jsx    # Student CRUD + bulk (805 lines)
    │           │   └── 📄 Results.jsx     # Results & manual grading (Step 22)
    │           ├── 📂 components/
    │           │   ├── 📄 Layout.jsx       # Sidebar nav + content (61 lines)
    │           │   ├── 📄 QuestionForm.jsx # Question add/edit modal
    │           │   └── 📄 ImportModal.jsx  # CSV/Excel import modal
    │           ├── 📂 context/
    │           │   └── 📄 AuthContext.jsx  # Auth state provider (119 lines)
    │           ├── 📂 services/
    │           │   └── 📄 api.js          # Fetch wrapper + Bearer auth (109 lines)
    │           └── 📂 styles/
    │               └── 📄 global.css      # Full dark theme CSS
    │
    └── 📂 client/            # Student PWA (100% Complete) ✅
        ├── 📄 package.json   # React, Zustand, Dexie, Socket.io-client
        ├── 📄 index.html     # HTML entry
        ├── 📄 vite.config.js # Vite + PWA configuration
        └── 📂 src/
            ├── 📄 App.jsx          # Main app with React Router
            ├── 📄 main.jsx         # React entry point
            ├── 📄 index.css        # Global styles
            ├── 📂 pages/           # Route pages
            │   ├── 📄 Login.jsx    # Login/register page
            │   ├── 📄 Lobby.jsx    # Session code entry
            │   ├── 📄 Quiz.jsx     # Quiz taking interface
            │   ├── 📄 Results.jsx  # Results display
            │   ├── 📄 DbTest.jsx   # Dev: IndexedDB testing
            │   ├── 📄 StoreTest.jsx # Dev: Zustand testing
            │   ├── 📄 SocketTest.jsx # Dev: Socket.io testing
            │   └── 📄 index.js     # Page exports
            ├── 📂 components/      # Reusable components
            │   ├── 📄 Question.jsx      # Question display
            │   ├── 📄 QuestionNav.jsx   # Navigation dots/grid
            │   ├── 📄 Timer.jsx         # Countdown timer
            │   ├── 📄 ConnectionStatus.jsx # Online/offline banner
            │   ├── 📄 Button.jsx        # Styled button
            │   └── 📄 index.js          # Component exports
            ├── 📂 stores/          # Zustand state stores
            │   ├── 📄 authStore.js      # Authentication state
            │   ├── 📄 quizStore.js      # Quiz progress state
            │   ├── 📄 connectionStore.js # Network status
            │   └── 📄 index.js          # Store exports
            ├── 📂 services/        # External services
            │   ├── 📄 socket.js    # Socket.io client (584 lines)
            │   ├── 📄 api.js       # REST API helper
            │   └── 📄 index.js     # Service exports
            ├── 📂 db/              # IndexedDB with Dexie
            │   └── 📄 index.js     # Database setup + CRUD
            ├── 📂 hooks/           # Custom React hooks
            │   ├── 📄 index.js
            │   ├── 📄 useLocalStorage.js
            │   └── 📄 useOnlineStatus.js
            └── 📂 styles/          # Component styles
                ├── 📄 Login.css
                ├── 📄 Lobby.css
                ├── 📄 Quiz.css
                ├── 📄 Results.css
                ├── 📄 Question.css
                ├── 📄 QuestionNav.css
                ├── 📄 Timer.css
                ├── 📄 ConnectionStatus.css
                └── 📄 Button.css
```

---

## 🎯 Summary

### What's Done (Steps 1-24):

✅ Complete backend server (Fastify + sql.js + crash recovery)  
✅ Crash-safe database with write-ahead logging  
✅ User authentication (teacher setup + student register/login)  
✅ Quiz management (CRUD + sessions)  
✅ Question import (CSV/Excel)  
✅ Real-time WebSocket communication (Socket.io)  
✅ Student & teacher event handling (16 socket events)  
✅ IndexedDB with Dexie.js (client-side crash recovery)  
✅ Zustand stores (auth, quiz, connection states)  
✅ Socket.io client with offline queue  
✅ Complete student UI (Login, Lobby, Quiz, Results)  
✅ **Electron desktop app (embedded server, system tray, IPC bridge)**  
✅ **Teacher dashboard (server status, LAN IPs, quiz stats)**  
✅ **Quiz editor (CRUD, drag-drop reorder, CSV/Excel import)**  
✅ **Live quiz monitor (real-time WebSocket, quiz controls, student tracking)**  
✅ **Student management (CRUD, bulk import, bulk delete, bulk password reset)**  
✅ **Sessions list (active/past sessions, status badges)**  
✅ **Results & Analytics with manual grading for short answers**  
✅ **Critical path testing (118 tests, 4 test suites, all passing)**  
✅ **Electron app packaged as Windows installer (72.86 MB)**

### What's Remaining (Step 25):

⏳ Documentation & user guides (Step 25)

### Milestones:

🎨 **Step 16 COMPLETE** — Students can take quizzes!  
🖥️ **Step 21 COMPLETE** — Teacher has full control!  
📊 **Step 22 COMPLETE** — Results with manual grading  
🧪 **Step 23 COMPLETE** — 118 tests all passing  
📦 **Step 24 COMPLETE** — Windows installer built (72.86 MB)  
🚀 **After Step 25** — Production-ready for lab deployment

---

_This document was last updated on February 24, 2026._

---

## 🎓 Possible Teacher/Viva Questions & Answers

### 🔌 Q1: How does your system handle a sudden power outage mid-quiz?

**Answer:** We have a **two-layer crash recovery** system:

**Server side (sql.js + Write-Ahead Log):**

- We use `sql.js` (pure JavaScript SQLite). Every database write is immediately flushed to disk ("save-on-write").
- On top of that, we implement a **Write-Ahead Log (WAL)**: before any action is processed (e.g., student submits an answer), we first write an event to the `event_log` table with `processed = 0`. Only after the action completes successfully do we mark it `processed = 1`.
- When the server restarts after a crash, the recovery module scans for unprocessed events and **replays** them. This guarantees no data is lost even if the server dies mid-operation.

**Client side (IndexedDB via Dexie.js):**

- The student's browser stores all quiz state (current question, answers, session info) in **IndexedDB** using the Dexie.js library.
- IndexedDB is a built-in browser database that persists even if the browser crashes or the tab is closed.
- When the student reopens the app, the Zustand store checks IndexedDB and **restores the exact state** — same question, same answers already submitted.
- On reconnection, Socket.io re-establishes the connection, the client re-joins the session room, and syncs any state differences with the server.

**Files involved:** `server/src/db/recovery.js` (server WAL replay), `client/src/db/index.js` (IndexedDB with Dexie.js), `client/src/stores/quizStore.js` (state restore via `restoreFromLocal()`).

---

### 🌐 Q2: How does this work without internet? What if there's no WiFi?

**Answer:** NextQuiz is designed to work **entirely on a Local Area Network (LAN)** — no internet required at all.

- The **teacher runs an Electron desktop app** that embeds the Fastify HTTP server as a child process. The server listens on port 3000 on the teacher's machine.
- Students connect to the teacher's **LAN IP address** (e.g., `http://192.168.1.109:3000`) within the same network (WiFi router, LAN cable, or even a mobile hotspot).
- All communication (REST API + Socket.io WebSockets) happens directly between the student's browser and the teacher's machine — no cloud, no internet.
- The teacher dashboard displays the LAN IP on the Dashboard page so students know where to connect.

**Files involved:** `server/src/index.js` (displays LAN IPs on startup), `teacher-app/main.js` (Electron embeds the server), `teacher-app/preload.js` (IPC bridge exposes `getServerIPs()` to the renderer).

---

### 🔀 Q3: How do you shuffle questions differently for each student while still being recoverable?

**Answer:** We use a **seeded pseudo-random number generator** from the `seedrandom` library.

- The seed is: `seed = sessionId + "-" + studentId`
- Since the seed is deterministic (same session + same student = same seed), the "random" shuffle produces the **exact same question order** every time.
- This means if power goes out and the student reconnects, we regenerate the shuffle with the same seed and get the identical order — all previous answers still map correctly to the right questions.
- Without seeded random, a reconnecting student would get a different question order, and their saved answers would be mismatched.

**Files involved:** `server/src/services/state-manager.js` (function `createStudentState()` uses `seedrandom` to generate `question_order`).

---

### 📴 Q4: What happens if a student loses connection while answering?

**Answer:** The system has a complete **offline answer queue**:

1. Student clicks an answer → saved to **Zustand store** (in-memory) immediately
2. Simultaneously saved to **IndexedDB** (persistent) via `saveAnswerToDb()`
3. If the socket is connected → emits `student:submit-answer` to the server → server confirms with `answer:confirmed`
4. If the socket is **disconnected** → the answer is added to a **pending actions queue** in IndexedDB (`queueAction('SUBMIT_ANSWER', {...})`)
5. Student can continue answering other questions — all saved locally
6. When the connection is restored, Socket.io **auto-reconnects** (configured with `reconnection: true, reconnectionAttempts: Infinity`)
7. On reconnect, the `syncPendingActions()` function processes the queue — replays all queued answers to the server in order
8. Server confirms each one, and the client marks them as synced

**The student never loses an answer**, whether the disconnect lasts 5 seconds or 5 minutes.

**Files involved:** `client/src/services/socket.js` (functions `submitAnswer()`, `syncPendingActions()`, reconnect logic), `client/src/db/index.js` (`queueAction()`, `processPendingActions()`), `client/src/stores/quizStore.js` (`submitAnswer()` with `isOnline` flag).

---

### 👢 Q5: How does the "kick student" feature work?

**Answer:** The teacher can remove a misbehaving student from the live quiz monitor.

**Flow:**

1. Teacher clicks the kick button (🚫) next to a student in the LiveMonitor page
2. The teacher app calls `socket.emit('teacher:kick-student', { sessionId, studentId, reason })`
3. Server handler in `teacherHandlers.js` updates the student's state to `status = 'kicked'` in the database
4. Server emits `session:kicked` event to that specific student's socket
5. Student's client receives the event → Zustand store sets `status: 'kicked'`
6. The Quiz page renders a "🚫 Removed from Quiz" screen with the reason
7. An `alert()` shows the kick reason, and the student is redirected to the lobby
8. If the kicked student tries to rejoin with the same session code, the server checks `student_states` and rejects them: `"You have been removed from this session"`

**Files involved:** `server/src/sockets/teacherHandlers.js` (`teacher:kick-student` handler), `server/src/sockets/studentHandlers.js` (kick check in `student:join-session`), `client/src/services/socket.js` (`session:kicked` listener), `client/src/pages/Quiz.jsx` (kicked UI screen).

---

### 📥 Q6: How does CSV/Excel import work for questions?

**Answer:** Teachers can bulk-import questions from CSV or Excel files instead of adding them one by one.

**Flow:**

1. Teacher clicks "Import Questions" in the Quiz Editor
2. A modal opens where they can select a `.csv`, `.xlsx`, or `.xls` file
3. The file is uploaded via `POST /api/quiz/:quizId/questions/import` using `FormData` (multipart file upload)
4. On the server, the `import.js` service parses the file:
   - CSV → parsed with `csv-parse` library (handles commas, quotes, etc.)
   - Excel → parsed with `xlsx` library (reads cell values from first sheet)
5. Each row is validated: must have question text, valid type (`multiple_choice`, `true_false`, `short_answer`), correct answer, and for MC — at least 2 options
6. Valid questions are bulk-inserted into the `questions` table with a single SQL transaction
7. Response includes count of imported questions and any errors for skipped rows

**CSV format expected:**

```
question,type,option_a,option_b,option_c,option_d,correct_answer,time_limit,points
"What is 2+2?",multiple_choice,"3","4","5","6","B",30,10
"Earth is flat",true_false,"","","","","false",15,5
```

**Files involved:** `server/src/services/import.js` (CSV/Excel parsing + validation), `server/src/routes/questions.js` (`POST /:quizId/questions/import` endpoint), `teacher-app/renderer/src/components/ImportModal.jsx` (file upload UI).

---

### 🗄️ Q7: Where exactly is IndexedDB used and why not just localStorage?

**Answer:** IndexedDB is used on the **student client** for 4 purposes:

| IndexedDB Table  | What's Stored                                           | Why                                                   |
| ---------------- | ------------------------------------------------------- | ----------------------------------------------------- |
| `auth`           | User email, token, role                                 | Restore login after browser close                     |
| `currentSession` | Session ID, code, quiz title, status                    | Know which session to rejoin                          |
| `quizState`      | Full state: questions, answers, currentIndex, timeLimit | Complete crash recovery — restore exact quiz position |
| `pendingActions` | Queued socket events (answer submissions, etc.)         | Offline queue — sync when connection returns          |

**Why not localStorage?**

- localStorage has a **5MB limit** — quiz state with 50+ questions and answers can exceed this
- localStorage only stores strings — we'd need `JSON.stringify/parse` for everything
- localStorage is **synchronous** — blocks the main thread on large reads/writes
- IndexedDB is **asynchronous**, supports **structured data** (objects, arrays, blobs), and has **much larger storage** (50MB+ typically)
- Dexie.js makes IndexedDB as easy to use as `db.quizState.put(state)` and `db.quizState.get(id)`

**Files involved:** `client/src/db/index.js` (Dexie schema + all CRUD functions: `saveQuizState()`, `getQuizState()`, `saveAnswer()`, `queueAction()`, `processPendingActions()`, etc.)

---

### ⚡ Q8: Why did you choose Fastify over Express.js?

**Answer:**

- Fastify is **2-3x faster** than Express in request handling (benchmarked)
- Built-in **schema validation** for request/response (we use it for API input validation)
- Better **plugin architecture** — CORS, static files, multipart uploads are all plugins
- Fastify is more modern and actively maintained
- For a quiz system handling 30+ concurrent students submitting answers, performance matters

**Files involved:** `server/src/index.js` (Fastify server setup with CORS, static serving, Socket.io integration).

---

### 🔄 Q9: How does Socket.io handle real-time communication? Why not plain WebSockets?

**Answer:** Socket.io adds several features on top of raw WebSockets:

1. **Auto-reconnection** — If a student's connection drops (WiFi blip), Socket.io automatically retries with exponential backoff (`reconnectionDelay: 1000ms`, increasing up to `5000ms`). Raw WebSockets would just disconnect permanently.
2. **Room management** — We use rooms to group sockets: `session:${sessionId}` for all students in a session, `teacher:${sessionId}` for the teacher. Broadcasting to a room (e.g., `io.to('session:ABC').emit('quiz:started')`) sends to all students at once.
3. **Acknowledgements (callbacks)** — When a student submits an answer, they get a callback confirming the server received it. This is built into Socket.io — raw WebSockets don't have this.
4. **Fallback to polling** — If WebSockets are blocked by a firewall, Socket.io falls back to HTTP long-polling transparently. Raw WebSockets would just fail.
5. **Event-based API** — Named events like `quiz:started`, `student:submit-answer` make the code readable. Raw WebSockets use a single `onmessage` handler.
6. **Authentication middleware** — We verify the token in the socket handshake before allowing the connection. Socket.io has built-in middleware support for this.

**Files involved:** `server/src/sockets/index.js` (Socket.io setup, auth middleware, room management), `client/src/services/socket.js` (client-side Socket.io with reconnect config).

---

### 🏗️ Q10: Why Zustand instead of Redux or React Context?

**Answer:**

- **Much simpler API** — No actions, reducers, action types, dispatch. Just `set({ status: 'active' })`.
- **Smaller bundle** — Zustand is ~1KB, Redux toolkit is ~30KB+
- **No Provider wrapper needed** — Works outside React components too (we call `useQuizStore.getState()` inside `socket.js` which is not a React component)
- **Built-in state selectors** — `useQuizStore((s) => s.status)` only re-renders when `status` changes, not the whole store
- **Perfect for our 3 stores** — `authStore` (login state), `quizStore` (quiz progress + IndexedDB sync), `connectionStore` (network status)

**Files involved:** `client/src/stores/authStore.js`, `client/src/stores/quizStore.js`, `client/src/stores/connectionStore.js`.

---

### 🖥️ Q11: Why Electron for the teacher app? Why not just a web page?

**Answer:**

- The teacher app needs to **embed the server** — with Electron, we fork the Fastify server as a child process. The teacher just opens the app, and the server starts automatically.
- **System tray integration** — The server keeps running in the background even when the window is closed. A tray icon shows server status.
- **Single-instance lock** — Prevents the teacher from accidentally opening two instances (which would conflict on port 3000).
- **Auto-restart** — If the server crashes, Electron automatically restarts it within 3 seconds.
- **Packaging** — We can build it into a `.exe` installer that includes everything (Node.js runtime, server code, student client files). The teacher doesn't need to install Node.js or run terminal commands.
- In a regular web page, none of this is possible — you can't start a server process from a browser.

**Files involved:** `teacher-app/main.js` (Electron main process: window, tray, server fork, IPC), `teacher-app/preload.js` (secure IPC bridge).

---

### 📊 Q12: How is scoring calculated?

**Answer:**

- When a student finishes (clicks "Finish Quiz" or time runs out), the server's `calculateScore()` function runs
- It fetches all questions for the quiz from the database
- For each question, it compares the student's answer (from `student_states.answers`) with the `correct_answer` in the `questions` table
- Comparison is **case-insensitive** and **trimmed** (`answer.toLowerCase().trim() === correct.toLowerCase().trim()`)
- Each correct answer earns the question's `points` value (default 10)
- Final score = `(earnedPoints / totalPoints) * 100` as a percentage
- The result includes a per-question breakdown: which questions the student got right/wrong, their answer vs. the correct answer

**Files involved:** `server/src/services/state-manager.js` (functions `finishQuiz()` and `calculateScore()`).

---

### 🔐 Q13: How does authentication work? Is it secure?

**Answer:**

- Passwords are **hashed with bcrypt** (using `bcryptjs` library) — we never store plain text passwords
- On login, the server generates a **UUID session token** and stores it in an in-memory Map (`token → userId`)
- The client stores this token in localStorage and sends it as `Authorization: Bearer <token>` on every API request
- For Socket.io, the token is sent in the handshake `auth` object and verified by middleware before the connection is allowed
- **Teacher account creation** requires a setup key (`nextquiz-setup-2026`) — students can't create teacher accounts
- Session tokens are invalidated on logout or server restart

**Files involved:** `server/src/routes/auth.js` (login, register, token management), `server/src/sockets/index.js` (socket auth middleware).

---

### 📱 Q14: What does "PWA" mean for the student app? What advantages does it give?

**Answer:** PWA = Progressive Web App. It means the student client is a regular website that can behave like a native app:

- **Installable** — Students can "Add to Home Screen" on their phones, and it opens like a native app (no browser chrome)
- **Offline-capable** — With service worker caching, the app shell loads even without network connection
- **Responsive** — Mobile-first CSS design works on phones, tablets, and desktops
- **No app store needed** — Students just visit the URL, no download/install required
- In our project, the main offline capability comes from **IndexedDB** (quiz state) and **Socket.io reconnection** (sync queue), which work together to ensure no data is lost

**Files involved:** `client/vite.config.js` (PWA plugin configuration), `client/index.html` (manifest link), `client/src/index.css` (mobile-first responsive CSS).

---

### 🧪 Q15: How would you test the crash recovery? Can you demonstrate it?

**Answer (Demo steps):**

1. Start the server, create a quiz, start a session
2. Have a student join and answer 2-3 questions
3. **Kill the server** (Ctrl+C in terminal) — simulating a crash
4. Check: student's browser still has answers saved (IndexedDB)
5. **Restart the server** — recovery module replays any unprocessed events
6. Student refreshes the page — the app restores from IndexedDB, Socket.io reconnects, syncs state
7. Student is back at the same question with all previous answers intact

**For client-side crash:**

1. Student is mid-quiz, close the browser tab entirely
2. Open a new tab, navigate to the app URL
3. App detects saved state in IndexedDB → asks to restore
4. Student continues from exactly where they left off
