# 🎯 NextQuiz - LAN-Based Offline Quiz System

> **A crash-resilient, LAN-based quiz application that works without internet and survives power outages.**

---

## 📖 Table of Contents

1. [Project Overview](#-project-overview)
2. [Team Collaboration Guide](#-team-collaboration-guide)
3. [Development Setup (Your Laptop)](#-development-setup-your-laptop)
4. [Local Testing Guide (Single Machine)](#-local-testing-guide-single-machine)
5. [Why Each Technology](#-why-each-technology---full-scenario-breakdown)
6. [System Architecture](#-system-architecture)
7. [Core Requirements](#-core-requirements)
8. [Technology Stack](#-technology-stack)
9. [Database Schema](#-database-schema)
10. [Project Structure](#-project-structure)
11. [Implementation Steps (25 Steps)](#-implementation-steps-25-steps)
12. [Critical Implementation Notes](#-critical-implementation-notes)
13. [Testing Scenarios](#-testing-scenarios)
14. [Lab Deployment Checklist](#-lab-deployment-checklist)
15. [Deployment Guide](#-deployment-guide)

---

## 🌟 Project Overview

**NextQuiz** is a better alternative to Socrative, built specifically for environments where:

- ❌ Internet connectivity is unreliable or unavailable
- ⚡ Power outages can happen during exams
- 🔒 Student progress must NEVER be lost
- 🏫 All computers are connected via LAN

### Key Differentiators from Socrative

| Feature                      | Socrative | NextQuiz                     |
| ---------------------------- | --------- | ---------------------------- |
| Internet Required            | ✅ Yes    | ❌ No (LAN only)             |
| Survives Power Outage        | ❌ No     | ✅ Yes                       |
| Offline Student Progress     | ❌ No     | ✅ Yes                       |
| Random Questions Per Student | ✅ Yes    | ✅ Yes (with crash recovery) |
| Import Questions             | Limited   | ✅ CSV + Excel               |
| Self-Hosted                  | ❌ No     | ✅ Yes                       |

---

## 👥 Team Collaboration Guide

> **This is a 2-member team project. This section explains how to sync work between teammates.**

### Team Workflow Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                    TEAM COLLABORATION FLOW                         │
│                                                                     │
│  TEAMMATE A                              TEAMMATE B                 │
│  ──────────                              ──────────                 │
│  1. Completes Step X                                                │
│  2. Commits & pushes to GitHub                                      │
│                                          3. Pulls from GitHub       │
│                                          4. Runs sync commands      │
│                                          5. Verifies step works     │
│                                          6. Starts next step        │
│                                                                     │
│  ◄─────────────────── REPEAT ───────────────────►                  │
└─────────────────────────────────────────────────────────────────────┘
```

### 🔄 After Your Teammate Completes a Step

**Run these commands every time you pull new changes:**

```bash
# 1. Pull the latest code from GitHub
cd C:\Users\USER\Desktop\NextQuiz
git pull origin main

# 2. Install any new dependencies (ALWAYS run this after pull!)
npm install

# 3. Verify everything works
npm run check

# 4. If server files changed, delete old database to apply new migrations (optional)
# Only do this in development, NOT in production!
# del packages\server\data\nextquiz.db

# 5. Test that the project runs
npm run dev
```

### 📋 Step Completion Checklist

**Before pushing your completed step:**

```
□ Code compiles without errors
□ npm run dev starts successfully
□ Tested the feature manually
□ Committed all new files
□ Updated this plan.md if needed (mark step as ✅)
□ Pushed to GitHub
□ Notified teammate (message/call)
```

**After pulling teammate's completed step:**

```
□ Pulled latest code (git pull)
□ Ran npm install
□ Ran npm run check
□ Tested npm run dev works
□ Reviewed the code changes (optional but recommended)
□ Ready to start next step
```

### 🏷️ Step Ownership Tracking

Use this table to track who is doing which step:

| Step | Description                     | Assigned To | Status      | Date Completed |
| ---- | ------------------------------- | ----------- | ----------- | -------------- |
| 1    | Initialize Monorepo Structure   | Teammate A  | ✅ Complete | 2026-01-XX     |
| 2    | Set Up SQLite with sql.js       | Teammate A  | ✅ Complete | 2026-01-XX     |
| 3    | Implement Crash Recovery        | Teammate A  | ✅ Complete | 2026-01-XX     |
| 4    | Create Fastify Server           | Teammate B  | 🔄 Working  |                |
| 5    | Implement Auth Routes           |             | ⏳ Pending  |                |
| 6    | Quiz Management Routes          |             | ⏳ Pending  |                |
| 7    | Question Import Service         |             | ⏳ Pending  |                |
| 8    | State Manager Service           |             | ⏳ Pending  |                |
| 9    | Socket.io Server Setup          |             | ⏳ Pending  |                |
| 10   | Student Socket Handlers         |             | ⏳ Pending  |                |
| 11   | Teacher Socket Handlers         |             | ⏳ Pending  |                |
| 12   | React PWA Setup                 |             | ⏳ Pending  |                |
| 13   | IndexedDB with Dexie.js         |             | ⏳ Pending  |                |
| 14   | Zustand Stores                  |             | ⏳ Pending  |                |
| 15   | Socket.io Client                |             | ⏳ Pending  |                |
| 16   | Student UI Components           |             | ⏳ Pending  |                |
| 17   | Electron Main Process           |             | ⏳ Pending  |                |
| 18   | Teacher Dashboard               |             | ⏳ Pending  |                |
| 19   | Quiz Editor                     |             | ⏳ Pending  |                |
| 20   | Live Monitor                    |             | ⏳ Pending  |                |
| 21   | Results & Analytics             |             | ⏳ Pending  |                |
| 22   | Build & Package                 |             | ⏳ Pending  |                |
| 23   | Integration Testing             |             | ⏳ Pending  |                |
| 24   | Crash Recovery Testing          |             | ⏳ Pending  |                |
| 25   | Final Polish & Documentation    |             | ⏳ Pending  |                |

**Status Legend:**
- ✅ Complete - Done and pushed to GitHub
- 🔄 Working - Currently being worked on
- ⏳ Pending - Not started yet
- ⚠️ Blocked - Waiting on something

### 🚨 Common Issues When Syncing

#### Issue 1: "Module not found" error after pulling
```bash
# Solution: Install new dependencies
npm install
```

#### Issue 2: Database schema changed
```bash
# Solution: Delete the old database (development only!)
del packages\server\data\nextquiz.db
# Then restart the server - it will create a fresh database
npm run dev
```

#### Issue 3: Port already in use
```bash
# Solution: Kill the process using the port
# Find process using port 3000
netstat -ano | findstr :3000
# Kill it (replace XXXX with the PID)
taskkill /PID XXXX /F
```

#### Issue 4: node_modules conflicts
```bash
# Solution: Clean reinstall
Remove-Item -Recurse -Force node_modules
Remove-Item package-lock.json
npm install
```

### 💬 Communication Tips

1. **Before starting a step:** Tell your teammate which step you're starting
2. **When stuck:** Ask for help before spending hours debugging
3. **After completing:** Send a message with:
   - Which step you finished
   - Any important notes about the implementation
   - If you made any changes outside that step
4. **Code review:** Quickly review each other's code when pulling

### 📂 Git Branch Strategy (Simple)

For a 2-person team, keep it simple:

```bash
# Both teammates work on main branch
# Pull before starting work
git pull origin main

# After completing your step
git add .
git commit -m "Step X: Brief description"
git push origin main

# If there are conflicts
git pull origin main
# Resolve conflicts in VS Code
git add .
git commit -m "Merge: resolved conflicts"
git push origin main
```

### 📅 Suggested Work Split

**Option 1: Alternate Steps**
- Teammate A: Steps 1, 3, 5, 7, 9, 11...
- Teammate B: Steps 2, 4, 6, 8, 10, 12...

**Option 2: By Component (Recommended)**
- Teammate A: Server-side (Steps 1-8, 9-11)
- Teammate B: Client-side (Steps 12-16, 17-22)
- Both: Testing & Polish (Steps 23-25)

**Option 3: Current Progress**
- Since Steps 1-3 are done by Teammate A
- Teammate B can start Step 4 (Fastify Server)
- Or split Phase 2 (Steps 4-8) between both

---

## 💻 Development Setup (Your Laptop)

### Prerequisites

Before starting development, ensure you have:

| Software | Version | Download                       |
| -------- | ------- | ------------------------------ |
| Node.js  | 20 LTS  | https://nodejs.org/            |
| Git      | Latest  | https://git-scm.com/           |
| VS Code  | Latest  | https://code.visualstudio.com/ |
| Chrome   | Latest  | For testing PWA                |

### First-Time Setup (Run Once)

```bash
# 1. Clone or create the project folder
cd C:\Users\USER\Desktop
mkdir NextQuiz
cd NextQuiz

# 2. Initialize the monorepo (after creating package.json files)
npm install

# 3. Install all workspace dependencies
npm run install:all

# 4. Verify everything is installed
npm run check
```

### Daily Development Workflow

```bash
# Start development (runs server + client + teacher app)
cd C:\Users\USER\Desktop\NextQuiz
npm run dev

# This starts:
# - Server on http://localhost:3000
# - Student Client on http://localhost:5173
# - Teacher App (Electron) opens automatically
```

### Your Laptop Setup (with External Monitor)

```
┌─────────────────────────────────────────────────────────────────┐
│                     YOUR DEVELOPMENT SETUP                      │
│                                                                 │
│  ┌─────────────────────┐      ┌─────────────────────────────┐  │
│  │   LAPTOP SCREEN     │      │   EXTERNAL MONITOR          │  │
│  │                     │      │                             │  │
│  │  VS Code            │      │  Chrome (multiple tabs)     │  │
│  │  ├── Edit code      │      │  ├── Tab 1: Teacher App     │  │
│  │  ├── Terminal       │      │  │   localhost:5174         │  │
│  │  └── Git            │      │  ├── Tab 2: Student 1       │  │
│  │                     │      │  │   localhost:5173         │  │
│  │                     │      │  ├── Tab 3: Student 2       │  │
│  │                     │      │  │   localhost:5173         │  │
│  │                     │      │  └── Tab 4: Student 3       │  │
│  │                     │      │       localhost:5173        │  │
│  └─────────────────────┘      └─────────────────────────────┘  │
│                                                                 │
│  TIP: Use Chrome's "New Incognito Window" for each student     │
│       to have separate login sessions!                          │
└─────────────────────────────────────────────────────────────────┘
```

### VS Code Recommended Extensions

Install these for better development experience:

```
- ESLint (dbaeumer.vscode-eslint)
- Prettier (esbenp.prettier-vscode)
- SQLite Viewer (qwtel.sqlite-viewer)
- Thunder Client (rangav.vscode-thunder-client) - for API testing
```

---

## 🧪 Local Testing Guide (Single Machine)

### How to Test Multi-Student Scenarios on ONE Laptop

Since you're developing on a single laptop, here's how to simulate the lab environment:

### Method 1: Multiple Browser Profiles (RECOMMENDED)

```
Step 1: Open Chrome normally
        → Login as Teacher
        → Create quiz, start session
        → Note the session code

Step 2: Open Chrome Incognito (Ctrl+Shift+N)
        → This is a SEPARATE session
        → Register/Login as Student 1
        → Enter session code
        → Take quiz

Step 3: Open another Incognito window
        → Register/Login as Student 2
        → Enter session code
        → Take quiz

Step 4: Repeat for more students (up to 5-6 windows comfortably)
```

### Method 2: Different Browsers

```
- Chrome: Teacher dashboard
- Firefox: Student 1
- Edge: Student 2
- Chrome Incognito: Student 3
```

### Method 3: Browser DevTools (for quick testing)

```javascript
// In Chrome DevTools Console, simulate multiple students:
// This is useful for stress testing answer submission

async function simulateStudent(name, sessionCode) {
  // Register
  const reg = await fetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: `${name}@test.com`,
      password: "test123",
      name: name,
    }),
  });

  console.log(`${name} registered:`, await reg.json());
}

// Create 10 test students
for (let i = 1; i <= 10; i++) {
  simulateStudent(`Student${i}`, "ABC123");
}
```

### Local Testing Checklist

Run these tests before going to the lab:

#### Test 1: Basic Flow ✅

```
□ Start dev server (npm run dev)
□ Teacher: Create a quiz with 5 questions
□ Teacher: Start a session
□ Student (incognito): Login and join
□ Student: Answer all questions
□ Student: Submit quiz
□ Teacher: View results
```

#### Test 2: Power Failure Simulation ✅

```
□ Student joins quiz, answers 3 questions
□ KILL the server (Ctrl+C in terminal)
□ Wait 5 seconds
□ Restart server (npm run dev)
□ Student: Refresh browser, login again
□ VERIFY: Previous 3 answers are still there!
□ VERIFY: Question order is the same!
```

#### Test 3: Offline Mode ✅

```
□ Student joins quiz
□ Student answers 2 questions
□ Open Chrome DevTools → Network tab → Click "Offline"
□ Student answers 2 more questions
□ Check: UI shows "Offline" indicator
□ Uncheck "Offline" in DevTools
□ VERIFY: Answers sync to server
□ VERIFY: Teacher sees all 4 answers
```

#### Test 4: Multiple Students ✅

```
□ Open 3 incognito windows
□ Register 3 different students
□ All 3 join same session
□ Teacher starts quiz
□ All 3 answer simultaneously
□ Teacher: Check live monitor shows all 3
□ VERIFY: No data corruption
```

#### Test 5: Kick Student ✅

```
□ 2 students in session
□ Teacher: Kick Student 1
□ VERIFY: Student 1 sees "removed" message
□ VERIFY: Student 2 is unaffected
□ VERIFY: Student 1 cannot rejoin
```

#### Test 6: Timer ✅

```
□ Create quiz with 2-minute time limit
□ Student joins
□ Teacher starts quiz
□ Watch timer countdown
□ Let timer reach 0
□ VERIFY: Quiz auto-submits
□ VERIFY: Results show correctly
```

### Quick Test Commands

Add these to your root `package.json`:

```json
{
  "scripts": {
    "test:server": "cd packages/server && npm test",
    "test:client": "cd packages/client && npm test",
    "test:e2e": "playwright test",
    "test:all": "npm run test:server && npm run test:client"
  }
}
```

### Database Inspection During Development

```bash
# View database contents (install sqlite3 CLI or use VS Code extension)
cd packages/server
sqlite3 quiz.db

# Useful queries:
.tables                          # List all tables
SELECT * FROM users;             # See all users
SELECT * FROM student_states;    # See quiz progress
SELECT * FROM event_log WHERE processed = 0;  # See pending events
.quit                            # Exit
```

---

## 🔧 Why Each Technology - Full Scenario Breakdown

### Scenario 1: Power Goes Off During Quiz

```
PROBLEM: 30 students are taking a quiz. Power goes off suddenly.
         When power returns, what happens to their answers?

SOLUTION STACK:
┌─────────────────────────────────────────────────────────────────┐
│ SERVER SIDE (Teacher's PC)                                      │
│                                                                 │
│ SQLite + Save-on-Write (using sql.js)                          │
│ ├── Every answer is written to disk IMMEDIATELY                │
│ ├── Database saved after EVERY write operation                 │
│ ├── On restart: Load database file, replay any pending events  │
│ └── Event log table tracks every action for replay             │
│                                                                 │
│ WHY sql.js?                                                     │
│ ├── Pure JavaScript (no native compilation needed!)            │
│ ├── Works on any system without Visual Studio/build tools      │
│ ├── ACID compliant via frequent saves                          │
│ └── Single file = easy backup                                  │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│ CLIENT SIDE (Student's PC)                                      │
│                                                                 │
│ IndexedDB (via Dexie.js)                                       │
│ ├── Browser-based persistent storage                           │
│ ├── Survives browser crash, tab close, PC restart              │
│ ├── Stores: current answers, question position, auth token     │
│ └── On reconnect: syncs with server, no data lost              │
│                                                                 │
│ WHY IndexedDB?                                                  │
│ ├── Built into every browser (no installation)                 │
│ ├── Persistent (unlike localStorage which can be cleared)      │
│ ├── Large storage capacity (hundreds of MB)                    │
│ └── Async API (doesn't block UI)                               │
└─────────────────────────────────────────────────────────────────┘
```

### Scenario 2: No Internet Available

```
PROBLEM: School has no internet, only LAN network.
         How do students access the quiz?

SOLUTION STACK:
┌─────────────────────────────────────────────────────────────────┐
│ TEACHER'S PC runs everything:                                   │
│                                                                 │
│ Electron App                                                    │
│ ├── Desktop application (like a normal Windows program)        │
│ ├── Embeds the quiz server inside it                           │
│ ├── Shows teacher dashboard                                    │
│ └── Displays IP address for students to connect                │
│                                                                 │
│ Fastify Server (inside Electron)                               │
│ ├── REST API for login, quiz data, results                     │
│ ├── Serves the student web app                                 │
│ └── Handles all business logic                                 │
│                                                                 │
│ Socket.io (inside Electron)                                    │
│ ├── Real-time communication                                    │
│ ├── Live updates (student joined, answer submitted)            │
│ └── Auto-reconnection when connection drops                    │
│                                                                 │
│ WHY Electron?                                                   │
│ ├── Single installable app (teacher just runs .exe)            │
│ ├── Can embed Node.js server                                   │
│ ├── Cross-platform (Windows, Mac, Linux)                       │
│ └── Full system access (network, files)                        │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│ STUDENT'S PC (any browser):                                     │
│                                                                 │
│ React PWA (Progressive Web App)                                │
│ ├── Opens in browser: http://192.168.1.100:3000               │
│ ├── No installation required                                   │
│ ├── Can be "installed" for app-like experience                 │
│ └── Works on any device with a browser                         │
│                                                                 │
│ WHY PWA?                                                        │
│ ├── Zero installation on student PCs                           │
│ ├── Works on Windows, Mac, Linux, tablets                      │
│ ├── Service worker enables offline caching                     │
│ └── Installable for better UX                                  │
└─────────────────────────────────────────────────────────────────┘

NETWORK FLOW:
┌──────────────┐         LAN (192.168.x.x)        ┌──────────────┐
│  Teacher PC  │◄────────────────────────────────►│  Student PC  │
│  (Server)    │         No Internet Needed       │  (Browser)   │
│  Port 3000   │                                  │              │
└──────────────┘                                  └──────────────┘
```

### Scenario 3: Random Questions Per Student

````
PROBLEM: Each student gets questions in random order.
         If power goes off, how do we restore the SAME random order?

SOLUTION STACK:
┌─────────────────────────────────────────────────────────────────┐
│ SEEDED RANDOM (using seedrandom library)                       │
│                                                                 │
│ How it works:                                                   │
│ ├── Seed = sessionId + "-" + visitorId                        │
│ ├── Same seed ALWAYS produces same "random" sequence           │
│ ├── Student A: seed "quiz123-student456" → order [3,1,5,2,4]  │
│ ├── Student B: seed "quiz123-student789" → order [2,5,1,4,3]  │
│ └── On recovery: use same seed → get IDENTICAL order           │
│                                                                 │
│ Storage:                                                        │
│ ├── question_order JSON saved in student_states table          │
│ ├── Even if we regenerate, it matches                          │
│ └── Double safety: stored + reproducible                       │
│                                                                 │
│ WHY Seeded Random?                                              │
│ ├── Deterministic: same input = same output                    │
│ ├── No need to store order (but we do for safety)              │
│ └── Each student gets unique but reproducible order            │
└─────────────────────────────────────────────────────────────────┘

CODE EXAMPLE:
```javascript
const seedrandom = require('seedrandom');

function shuffleWithSeed(questions, visitorId, sessionId) {
  const seed = `${sessionId}-${studentId}`;
  const rng = seedrandom(seed);

  const shuffled = [...questions];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

// Student A joins: shuffleWithSeed(questions, "stu123", "quiz456")
// Power goes off...
// Student A reconnects: shuffleWithSeed(questions, "stu123", "quiz456")
// SAME ORDER! ✅
````

### Scenario 4: Student Answers While Disconnected

````
PROBLEM: Network cable unplugged. Student answers 3 questions.
         Cable plugged back in. What happens?

SOLUTION STACK:
┌─────────────────────────────────────────────────────────────────┐
│ OFFLINE-FIRST ARCHITECTURE                                     │
│                                                                 │
│ Step 1: Student clicks answer                                  │
│ ├── Save to IndexedDB FIRST (local)                           │
│ ├── Add to pendingActions queue                               │
│ └── Try to send to server                                      │
│                                                                 │
│ Step 2: Server unreachable                                     │
│ ├── Action stays in pendingActions                            │
│ ├── UI shows "Offline - answers saved locally"                │
│ └── Student continues answering (all saved locally)           │
│                                                                 │
│ Step 3: Connection restored                                    │
│ ├── Socket.io auto-reconnects                                 │
│ ├── Flush pendingActions queue to server                      │
│ ├── Server confirms each action                               │
│ └── Mark actions as synced                                     │
│                                                                 │
│ WHY This Pattern?                                               │
│ ├── Student never blocked by network issues                   │
│ ├── Data integrity: local first, then sync                    │
│ ├── Conflict resolution: server timestamp wins                │
│ └── Zero data loss                                             │
└─────────────────────────────────────────────────────────────────┘

SYNC QUEUE (Dexie.js):
```javascript
// pendingActions table in IndexedDB
{
  id: 1,
  type: 'ANSWER_SUBMIT',
  data: { questionId: 'q1', answer: 'B', timestamp: 1234567890 },
  synced: false
}

// On reconnect:
const pending = await db.pendingActions.where('synced').equals(false).toArray();
for (const action of pending) {
  await socket.emit('student:submit-answer', action.data);
  await db.pendingActions.update(action.id, { synced: true });
}
````

### Scenario 5: Teacher Kicks Misbehaving Student

```
PROBLEM: Student is cheating. Teacher needs to remove them immediately.

SOLUTION STACK:
┌─────────────────────────────────────────────────────────────────┐
│ REAL-TIME CONTROL (Socket.io)                                  │
│                                                                 │
│ Teacher clicks "Kick Student":                                 │
│ ├── Emit 'teacher:kick-student' event                         │
│ ├── Server updates student_states.status = 'kicked'           │
│ ├── Server sends 'session:kicked' to student's socket         │
│ ├── Student sees "You have been removed" screen               │
│ └── Student cannot rejoin (status checked on join)            │
│                                                                 │
│ WHY Socket.io?                                                  │
│ ├── Instant communication (< 50ms on LAN)                     │
│ ├── Bi-directional (server can push to client)                │
│ ├── Room-based (broadcast to all students in session)         │
│ └── Built-in reconnection                                      │
└─────────────────────────────────────────────────────────────────┘
```

### Scenario 6: Import 500 Questions from Excel

```
PROBLEM: Teacher has questions in Excel. Manual entry is tedious.

SOLUTION STACK:
┌─────────────────────────────────────────────────────────────────┐
│ FILE IMPORT (xlsx + csv-parse libraries)                       │
│                                                                 │
│ Supported formats:                                             │
│ ├── CSV (comma-separated values)                              │
│ ├── Excel .xlsx                                                │
│ └── Excel .xls (legacy)                                        │
│                                                                 │
│ Process:                                                        │
│ ├── Teacher uploads file                                       │
│ ├── Server parses with xlsx or csv-parse                      │
│ ├── Validates each question                                    │
│ ├── Shows preview with errors highlighted                     │
│ └── Imports valid questions to database                        │
│                                                                 │
│ WHY These Libraries?                                            │
│ ├── xlsx: Industry standard for Excel parsing                 │
│ ├── csv-parse: Fast, streaming CSV parser                     │
│ └── Both handle edge cases (quotes, special chars)            │
└─────────────────────────────────────────────────────────────────┘

TEMPLATE FORMAT:
| question | type | option_a | option_b | option_c | option_d | correct_answer | time_limit | points |
|----------|------|----------|----------|----------|----------|----------------|------------|--------|
| What is 2+2? | multiple_choice | 3 | 4 | 5 | 6 | B | 30 | 10 |
| Earth is flat | true_false | | | | | false | 15 | 5 |
```

### Complete Technology Decision Matrix

| Scenario              | Problem             | Solution             | Technology         | Why Not Alternatives                 |
| --------------------- | ------------------- | -------------------- | ------------------ | ------------------------------------ |
| Power outage (server) | Data loss           | Save-on-write        | sql.js + event log | better-sqlite3 needs C++ build tools |
| Power outage (client) | Lost answers        | Persistent storage   | IndexedDB          | localStorage can be cleared          |
| No internet           | Can't connect       | Local server         | Electron + Fastify | Web hosting needs internet           |
| Real-time updates     | Polling is slow     | WebSocket            | Socket.io          | Raw WS lacks reconnection            |
| Student app           | Installation hassle | Browser app          | React PWA          | Native app needs install per device  |
| Random order recovery | Order changes       | Deterministic random | seedrandom         | Math.random() not reproducible       |
| File import           | Manual entry        | Parse files          | xlsx + csv-parse   | Manual is error-prone                |
| State management      | Complex state       | Centralized store    | Zustand            | Redux too complex for this           |
| Package management    | Dependency hell     | Monorepo             | npm workspaces     | Separate repos harder to manage      |

---

## 🏗️ System Architecture

```
┌────────────────────────────────────────────────────────────────────────┐
│                         TEACHER'S COMPUTER                             │
│  ┌───────────────────────────────────────────────────────────────────┐ │
│  │                      ELECTRON APPLICATION                         │ │
│  │  ┌─────────────────────────────────────────────────────────────┐  │ │
│  │  │                    TEACHER DASHBOARD                        │  │ │
│  │  │  ┌─────────────┐ ┌─────────────┐ ┌─────────────────────────┐│  │ │
│  │  │  │ Create Quiz │ │Live Monitor │ │ Results & Analytics    ││   │ │
│  │  │  │ • Add Qs    │ │ • Students  │ │ • Score Distribution   ││   │ │
│  │  │  │ • Import    │ │ • Progress  │ │ • Question Analysis    ││   │ │
│  │  │  │ • Settings  │ │ • Kick User │ │ • Export CSV/Excel     ││   │ │
│  │  │  └─────────────┘ └─────────────┘ └─────────────────────────┘│  │ │
│  │  └─────────────────────────────────────────────────────────────┘  │ │
│  │                              │                                    │ │
│  │  ┌─────────────────────────────────────────────────────────────┐  │ │
│  │  │                    EMBEDDED SERVER                          │  │ │
│  │  │  ┌──────────────┐ ┌──────────────┐ ┌──────────────────────┐ │  │ │
│  │  │  │   FASTIFY    │ │  SOCKET.IO   │ │   SQLite (sql.js)    │ │  │ │
│  │  │  │   REST API   │ │  Real-time   │ │   ┌────────────────┐ │ │  │ │
│  │  │  │  • /auth     │ │  • Events    │ │   │ users          │ │ │  │ │
│  │  │  │  • /quiz     │ │  • Rooms     │ │   │ quizzes        │ │ │  │ │
│  │  │  │  • /results  │ │  • Broadcast │ │   │ questions      │ │ │  │ │
│  │  │  └──────────────┘ └──────────────┘ │   │ quiz_sessions  │ │ │  │ │
│  │  │                                    │   │ student_states │ │ │  │ │
│  │  │                                    │   │ event_log ⚡   │ │ │  │ │
│  │  │                                    │   └────────────────┘ │ │  │ │
│  │  │                                    └──────────────────────┘ │  │ │
│  │  └─────────────────────────────────────────────────────────────┘  │ │
│  └───────────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
                                    │
                                    │ LAN Network (192.168.x.x)
                                    │ No Internet Required
                                    │
          ┌─────────────────────────┼─────────────────────────┐
          │                         │                         │
          ▼                         ▼                         ▼
┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│   STUDENT PC 1   │     │   STUDENT PC 2   │     │   STUDENT PC N   │
│  ┌────────────┐  │     │  ┌────────────┐  │     │  ┌────────────┐  │
│  │ Browser    │  │     │  │ Browser    │  │     │  │ Browser    │  │
│  │ (PWA)      │  │     │  │ (PWA)      │  │     │  │ (PWA)      │  │
│  │ ┌────────┐ │  │     │  │ ┌────────┐ │  │     │  │ ┌────────┐ │  │
│  │ │ React  │ │  │     │  │ │ React  │ │  │     │  │ │ React  │ │  │
│  │ │  App   │ │  │     │  │ │  App   │ │  │     │  │ │  App   │ │  │
│  │ └────────┘ │  │     │  │ └────────┘ │  │     │  │ └────────┘ │  │
│  │ ┌────────┐ │  │     │  │ ┌────────┐ │  │     │  │ ┌────────┐ │  │
│  │ │Indexed │ │  │     │  │ │Indexed │ │  │     │  │ │Indexed │ │  │
│  │ │  DB    │ │  │     │  │ │  DB    │ │  │     │  │ │  DB    │ │  │
│  │ │ • Auth │ │  │     │  │ │ • Auth │ │  │     │  │ │ • Auth │ │  │
│  │ │ • State│ │  │     │  │ │ • State│ │  │     │  │ │ • State│ │  │
│  │ │ • Queue│ │  │     │  │ │ • Queue│ │  │     │  │ │ • Queue│ │  │
│  │ └────────┘ │  │     │  │ └────────┘ │  │     │  │ └────────┘ │  │
│  └────────────┘  │     │  └────────────┘  │     │  └────────────┘  │
└──────────────────┘     └──────────────────┘     └──────────────────┘
```

---

## ✅ Core Requirements

| #   | Requirement                     | Solution                         | Status |
| --- | ------------------------------- | -------------------------------- | ------ |
| 1   | Works without internet          | LAN-based server on teacher's PC | ✅     |
| 2   | Survives power outages (server) | sql.js save-on-write + Event log | ✅     |
| 3   | Survives power outages (client) | IndexedDB + Sync queue           | ✅     |
| 4   | Random questions per student    | Seeded shuffle (reproducible)    | ✅     |
| 5   | Student email/password login    | Auth routes + bcryptjs           | ✅     |
| 6   | Resume quiz after crash         | State recovery from event_log    | ✅     |
| 7   | Teacher imports questions       | CSV + Excel parser               | ✅     |
| 8   | Per-question time limit         | time_limit field in questions    | ✅     |
| 9   | Total quiz time limit           | Session settings                 | ✅     |
| 10  | Auto-stop when time ends        | Timer service                    | ✅     |
| 11  | Teacher kicks students          | Socket event + status update     | ✅     |
| 12  | Better results than Socrative   | Charts, analytics, export        | ✅     |

---

## 🛠️ Technology Stack

### Server Side

| Technology     | Version | Purpose                           |
| -------------- | ------- | --------------------------------- |
| **Node.js**    | 20 LTS  | Runtime environment               |
| **Fastify**    | 4.x     | HTTP server (faster than Express) |
| **Socket.io**  | 4.x     | Real-time WebSocket communication |
| **sql.js**     | 1.x     | Pure JS SQLite (no native build)  |
| **bcryptjs**   | 2.x     | Password hashing (pure JS)        |
| **uuid**       | 9.x     | Generate unique IDs               |
| **seedrandom** | 3.x     | Deterministic random numbers      |
| **xlsx**       | 0.18.x  | Excel file parsing                |
| **csv-parse**  | 5.x     | CSV file parsing                  |

### Client Side (Student)

| Technology           | Version | Purpose               |
| -------------------- | ------- | --------------------- |
| **React**            | 18.x    | UI framework          |
| **Vite**             | 5.x     | Build tool (fast HMR) |
| **React Router**     | 6.x     | Client-side routing   |
| **Zustand**          | 4.x     | State management      |
| **Dexie.js**         | 3.x     | IndexedDB wrapper     |
| **Socket.io-client** | 4.x     | WebSocket client      |
| **vite-plugin-pwa**  | 0.17.x  | PWA support           |

### Teacher App

| Technology           | Version | Purpose                        |
| -------------------- | ------- | ------------------------------ |
| **Electron**         | 28.x    | Desktop app framework          |
| **electron-builder** | 24.x    | App packaging                  |
| **Chart.js**         | 4.x     | Result visualizations          |
| **qrcode**           | 1.x     | QR code for student connection |

### Development

| Technology         | Purpose              |
| ------------------ | -------------------- |
| **npm workspaces** | Monorepo management  |
| **concurrently**   | Run multiple scripts |
| **nodemon**        | Auto-restart server  |

---

## 🗄️ Database Schema

### Entity Relationship Diagram

```
┌─────────────────┐       ┌─────────────────┐       ┌─────────────────┐
│     users       │       │    quizzes      │       │   questions     │
├─────────────────┤       ├─────────────────┤       ├─────────────────┤
│ id (PK)         │       │ id (PK)         │       │ id (PK)         │
│ email           │──┐    │ teacher_id (FK) │───────│ quiz_id (FK)    │
│ password_hash   │  │    │ title           │       │ type            │
│ name            │  │    │ description     │       │ question_text   │
│ role            │  │    │ settings (JSON) │       │ options (JSON)  │
│ created_at      │  │    │ created_at      │       │ correct_answer  │
└─────────────────┘  │    │ deleted_at      │       │ time_limit      │
                     │    └─────────────────┘       │ points          │
                     │              │               │ order_index     │
                     │              │               └─────────────────┘
                     │              │
                     │              ▼
                     │    ┌─────────────────┐       ┌─────────────────┐
                     │    │  quiz_sessions  │       │ student_states  │
                     │    ├─────────────────┤       ├─────────────────┤
                     │    │ id (PK)         │       │ id (PK)         │
                     │    │ quiz_id (FK)    │───────│ session_id (FK) │
                     │    │ code            │       │ student_id (FK) │──┘
                     │    │ status          │       │ question_order  │
                     │    │ started_at      │       │ current_index   │
                     │    │ ended_at        │       │ answers (JSON)  │
                     │    │ settings (JSON) │       │ score           │
                     │    └─────────────────┘       │ started_at      │
                     │                              │ last_activity   │
                     │                              │ status          │
                     │                              └─────────────────┘
                     │
                     │    ┌─────────────────┐
                     │    │   event_log     │  ⚡ CRITICAL FOR RECOVERY
                     │    ├─────────────────┤
                     │    │ id (PK)         │
                     └────│ student_id (FK) │
                          │ session_id (FK) │
                          │ event_type      │
                          │ payload (JSON)  │
                          │ processed       │
                          │ created_at      │
                          └─────────────────┘
```

### SQL Schema

```sql
-- sql.js uses save-on-write instead of WAL mode
-- PRAGMA foreign_keys = ON is still supported

-- Users table (students and teachers)
CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT DEFAULT 'student' CHECK (role IN ('student', 'teacher')),
    created_at INTEGER DEFAULT (strftime('%s', 'now') * 1000)
);

-- Quizzes table
CREATE TABLE quizzes (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    settings TEXT DEFAULT '{}',  -- JSON: {timeLimit, shuffleQuestions, showResults, passingScore}
    created_at INTEGER DEFAULT (strftime('%s', 'now') * 1000),
    deleted_at INTEGER,
    FOREIGN KEY (teacher_id) REFERENCES users(id)
);

-- Questions table
CREATE TABLE questions (
    id TEXT PRIMARY KEY,
    quiz_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('multiple_choice', 'true_false', 'short_answer')),
    question_text TEXT NOT NULL,
    options TEXT,  -- JSON: ["option1", "option2", "option3", "option4"]
    correct_answer TEXT NOT NULL,
    time_limit INTEGER,  -- seconds, NULL for no limit
    points INTEGER DEFAULT 10,
    order_index INTEGER NOT NULL,
    FOREIGN KEY (quiz_id) REFERENCES quizzes(id)
);

-- Quiz Sessions table
CREATE TABLE quiz_sessions (
    id TEXT PRIMARY KEY,
    quiz_id TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,  -- 6-char alphanumeric code
    status TEXT DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'paused', 'completed')),
    started_at INTEGER,
    ended_at INTEGER,
    paused_at INTEGER,
    remaining_time INTEGER,  -- for pause/resume
    settings TEXT DEFAULT '{}',  -- JSON: session-specific overrides
    FOREIGN KEY (quiz_id) REFERENCES quizzes(id)
);

-- Student States table (CRITICAL for recovery)
CREATE TABLE student_states (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    question_order TEXT NOT NULL,  -- JSON array of question IDs in shuffled order
    current_index INTEGER DEFAULT 0,
    answers TEXT DEFAULT '{}',  -- JSON: {questionId: answer}
    score REAL,
    started_at INTEGER,
    last_activity INTEGER,
    status TEXT DEFAULT 'active' CHECK (status IN ('active', 'completed', 'kicked')),
    FOREIGN KEY (session_id) REFERENCES quiz_sessions(id),
    FOREIGN KEY (student_id) REFERENCES users(id),
    UNIQUE (session_id, student_id)
);

-- Event Log table (WRITE-AHEAD LOG for crash recovery)
CREATE TABLE event_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type TEXT NOT NULL,
    session_id TEXT,
    student_id TEXT,
    payload TEXT NOT NULL,  -- JSON with event data
    processed INTEGER DEFAULT 0,  -- 0 = pending, 1 = processed
    created_at INTEGER DEFAULT (strftime('%s', 'now') * 1000)
);

-- Indexes for performance
CREATE INDEX idx_event_log_unprocessed ON event_log(processed) WHERE processed = 0;
CREATE INDEX idx_student_states_session ON student_states(session_id);
CREATE INDEX idx_questions_quiz ON questions(quiz_id);
```

---

## 📁 Project Structure

```
NextQuiz/
├── 📦 packages/
│   │
│   ├── 📂 server/                      # Backend API + Database
│   │   ├── 📂 src/
│   │   │   ├── 📂 db/
│   │   │   │   ├── 📄 index.js         # sql.js connection with save-on-write
│   │   │   │   ├── 📄 migrations.js    # Create tables on first run
│   │   │   │   └── 📄 recovery.js      # Crash recovery logic
│   │   │   │
│   │   │   ├── 📂 routes/
│   │   │   │   ├── 📄 auth.js          # POST /login, /register, GET /me
│   │   │   │   ├── 📄 quiz.js          # CRUD for quizzes
│   │   │   │   ├── 📄 questions.js     # Question management + import
│   │   │   │   └── 📄 results.js       # Results and analytics
│   │   │   │
│   │   │   ├── 📂 sockets/
│   │   │   │   ├── 📄 index.js         # Socket.io initialization
│   │   │   │   ├── 📄 student.js       # join, submit-answer, navigate
│   │   │   │   └── 📄 teacher.js       # start, pause, kick, end
│   │   │   │
│   │   │   ├── 📂 services/
│   │   │   │   ├── 📄 quiz-session.js  # Session management logic
│   │   │   │   ├── 📄 state-manager.js # State persistence (CRITICAL)
│   │   │   │   └── 📄 import.js        # CSV/Excel parsing
│   │   │   │
│   │   │   └── 📄 index.js             # Server entry point
│   │   │
│   │   └── 📄 package.json
│   │
│   ├── 📂 client/                      # Student PWA (React)
│   │   ├── 📂 src/
│   │   │   ├── 📂 db/
│   │   │   │   └── 📄 dexie.js         # IndexedDB setup
│   │   │   │
│   │   │   ├── 📂 stores/
│   │   │   │   ├── 📄 auth.js          # Login state
│   │   │   │   ├── 📄 quiz.js          # Quiz state + sync
│   │   │   │   └── 📄 connection.js    # Online/offline status
│   │   │   │
│   │   │   ├── 📂 services/
│   │   │   │   ├── 📄 socket.js        # Socket.io client
│   │   │   │   └── 📄 sync.js          # Offline sync queue
│   │   │   │
│   │   │   ├── 📂 pages/
│   │   │   │   ├── 📄 Login.jsx        # Email/password form
│   │   │   │   ├── 📄 Lobby.jsx        # Enter session code
│   │   │   │   ├── 📄 Quiz.jsx         # Take quiz
│   │   │   │   └── 📄 Results.jsx      # View score
│   │   │   │
│   │   │   ├── 📂 components/
│   │   │   │   ├── 📄 Question.jsx     # Question display
│   │   │   │   ├── 📄 Timer.jsx        # Countdown
│   │   │   │   └── 📄 ConnectionStatus.jsx
│   │   │   │
│   │   │   ├── 📄 App.jsx
│   │   │   └── 📄 main.jsx
│   │   │
│   │   ├── 📂 public/
│   │   │   └── 📄 manifest.json        # PWA config
│   │   │
│   │   ├── 📄 index.html
│   │   ├── 📄 vite.config.js
│   │   └── 📄 package.json
│   │
│   ├── 📂 teacher-app/                 # Electron Desktop App
│   │   ├── 📂 main/
│   │   │   ├── 📄 index.js             # Electron main process
│   │   │   ├── 📄 server.js            # Start embedded server
│   │   │   ├── 📄 ipc.js               # IPC handlers
│   │   │   └── 📄 tray.js              # System tray
│   │   │
│   │   ├── 📂 renderer/
│   │   │   ├── 📂 src/
│   │   │   │   ├── 📂 pages/
│   │   │   │   │   ├── 📄 Dashboard.jsx
│   │   │   │   │   ├── 📄 QuizCreate.jsx
│   │   │   │   │   ├── 📄 QuizImport.jsx
│   │   │   │   │   ├── 📄 LiveMonitor.jsx
│   │   │   │   │   ├── 📄 Students.jsx
│   │   │   │   │   └── 📄 Results.jsx
│   │   │   │   │
│   │   │   │   ├── 📂 components/
│   │   │   │   │   ├── 📄 StudentList.jsx
│   │   │   │   │   ├── 📄 QuestionEditor.jsx
│   │   │   │   │   └── 📄 ResultsChart.jsx
│   │   │   │   │
│   │   │   │   ├── 📄 App.jsx
│   │   │   │   └── 📄 main.jsx
│   │   │   │
│   │   │   └── 📄 index.html
│   │   │
│   │   ├── 📄 electron-builder.json
│   │   └── 📄 package.json
│   │
│   └── 📂 shared/                      # Shared utilities
│       ├── 📂 src/
│       │   ├── 📄 constants.js         # Event names, status codes
│       │   ├── 📄 types.js             # Type definitions
│       │   └── 📄 validation.js        # Input validation
│       │
│       └── 📄 package.json
│
├── 📄 package.json                     # Root (npm workspaces)
├── 📄 plan.md                          # This file
└── 📄 README.md                        # User guide
```

---

## 📋 Implementation Steps (25 Steps)

### Phase 1: Project Setup (Steps 1-3)

#### Step 1: Initialize Monorepo Structure

**Goal:** Set up the project foundation with npm workspaces.

**Tasks:**

1. Create root `package.json` with workspaces configuration
2. Create folder structure for all packages
3. Initialize `package.json` in each workspace
4. Set up root scripts for development

**Files to create:**

```json
// package.json (root)
{
  "name": "nextquiz",
  "version": "1.0.0",
  "private": true,
  "workspaces": ["packages/*"],
  "scripts": {
    "dev": "concurrently \"npm run dev:server\" \"npm run dev:client\"",
    "dev:server": "npm run dev -w @nextquiz/server",
    "dev:client": "npm run dev -w @nextquiz/client",
    "build": "npm run build -w @nextquiz/server && npm run build -w @nextquiz/client",
    "start": "npm run start -w @nextquiz/server"
  },
  "devDependencies": {
    "concurrently": "^8.2.2"
  }
}
```

```json
// packages/server/package.json
{
  "name": "@nextquiz/server",
  "version": "1.0.0",
  "main": "src/index.js",
  "scripts": {
    "dev": "nodemon src/index.js",
    "start": "node src/index.js"
  },
  "dependencies": {
    "fastify": "^4.25.0",
    "@fastify/cors": "^8.4.0",
    "@fastify/static": "^6.12.0",
    "@fastify/multipart": "^8.1.0",
    "socket.io": "^4.7.2",
    "sql.js": "^1.10.0",
    "bcryptjs": "^2.4.3",
    "uuid": "^9.0.1",
    "seedrandom": "^3.0.5",
    "xlsx": "^0.18.5",
    "csv-parse": "^5.5.2"
  },
  "devDependencies": {
    "nodemon": "^3.0.2"
  }
}
```

```json
// packages/client/package.json
{
  "name": "@nextquiz/client",
  "version": "1.0.0",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "react-router-dom": "^6.21.0",
    "zustand": "^4.4.7",
    "dexie": "^3.2.4",
    "socket.io-client": "^4.7.2"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.2.1",
    "vite": "^5.0.10",
    "vite-plugin-pwa": "^0.17.4"
  }
}
```

---

#### Step 2: Set Up SQLite Database with sql.js

**Goal:** Create crash-safe database layer using pure JavaScript SQLite.

**Tasks:**

1. Initialize sql.js (async initialization)
2. Create all database tables
3. Implement save-on-write for crash recovery
4. Implement graceful shutdown

**Key Code:**

```javascript
// packages/server/src/db/index.js
// Using sql.js - pure JavaScript SQLite (no native compilation needed)
const initSqlJs = require("sql.js");
const path = require("path");
const fs = require("fs");

let db = null;
let SQL = null;
let dbPath = null;

// Initialize database (async - call once at startup)
async function initDatabase() {
  if (db) return db;

  SQL = await initSqlJs();
  const dataDir = path.join(__dirname, "../../data");
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

  dbPath = path.join(dataDir, "nextquiz.db");

  if (fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    db = new SQL.Database(buffer);
    console.log("✅ Database loaded from disk");
  } else {
    db = new SQL.Database();
    console.log("✅ New database created");
  }
  return db;
}

function getDatabase() {
  if (!db) throw new Error("Call initDatabase() first");
  return db;
}

// CRITICAL: Save after every write operation
function saveDatabase() {
  if (db && dbPath) {
    const data = db.export();
    fs.writeFileSync(dbPath, Buffer.from(data));
  }
}

function closeDatabase() {
  if (db) {
    saveDatabase();
    db.close();
    db = null;
    console.log("✅ Database closed gracefully");
  }
}

module.exports = { initDatabase, getDatabase, saveDatabase, closeDatabase };
```

---

#### Step 3: Implement Crash Recovery System

**Goal:** Enable recovery of quiz state after power outage.

**Tasks:**

1. Implement write-ahead logging for all quiz actions
2. Create recovery function that runs on startup
3. Replay unprocessed events to rebuild state

**Key Code:**

```javascript
// packages/server/src/db/recovery.js
// Using sql.js helper functions
const { run, get, all, saveDatabase, getLastInsertRowId } = require("./index");

// Log event BEFORE processing (write-ahead)
function logEvent(eventType, sessionId, studentId, payload) {
  run(
    `INSERT INTO event_log (event_type, session_id, student_id, payload)
     VALUES (?, ?, ?, ?)`,
    [eventType, sessionId, studentId, JSON.stringify(payload)]
  );
  return getLastInsertRowId();
}

// Mark event as processed AFTER successful handling
function markEventProcessed(eventId) {
  run("UPDATE event_log SET processed = 1 WHERE id = ?", [eventId]);
}

// Run on server startup
function recoverFromCrash() {
  const unprocessed = all(
    `SELECT * FROM event_log WHERE processed = 0 ORDER BY created_at`
  );

  if (unprocessed.length > 0) {
    console.log(`🔄 Recovering ${unprocessed.length} unprocessed events...`);

    for (const event of unprocessed) {
      try {
        replayEvent(event);
        markEventProcessed(event.id);
      } catch (error) {
        console.error(`❌ Failed to replay event ${event.id}:`, error);
      }
    }

    console.log("✅ Recovery complete");
  }

  return unprocessed.length;
}

module.exports = { logEvent, markEventProcessed, recoverFromCrash };
```

---

### Phase 2: Server Core (Steps 4-8)

#### Step 4: Create Fastify Server Entry Point

**Goal:** Set up the main server with all routes and Socket.io.

**File:** `packages/server/src/index.js`

**Detailed Instructions:**

1. **Initialize Fastify with:**

   - Logger enabled
   - CORS enabled for LAN access

2. **Register plugins:**

   - `@fastify/cors` (allow all origins for LAN)
   - `@fastify/static` (serve client build)
   - `@fastify/multipart` (for file uploads)

3. **Initialize database on startup:**

   - Run migrations
   - Run crash recovery
   - Log recovered sessions if any

4. **Register route modules:**

   - `/api/auth` - authentication routes
   - `/api/quiz` - quiz management
   - `/api/questions` - question management
   - `/api/results` - results endpoints

5. **Initialize Socket.io** on the Fastify server

6. **Start server** on configurable port (default 3000)

7. **Display server IP addresses** on startup for students to connect

8. **Handle graceful shutdown:**
   - Close socket connections
   - Checkpoint database
   - Close database connection

**Key Code:**

```javascript
// packages/server/src/index.js
const fastify = require("fastify")({ logger: true });
const { Server } = require("socket.io");
const { getDatabase, closeDatabase } = require("./db");
const { runMigrations } = require("./db/migrations");
const { recoverFromCrash } = require("./db/recovery");
const os = require("os");

async function start() {
  // Register plugins
  await fastify.register(require("@fastify/cors"), { origin: true });
  await fastify.register(require("@fastify/multipart"));

  // Initialize database
  getDatabase();
  runMigrations();
  const recovered = recoverFromCrash();
  if (recovered > 0) {
    console.log(`🔄 Recovered ${recovered} events from crash`);
  }

  // Register routes
  fastify.register(require("./routes/auth"), { prefix: "/api/auth" });
  fastify.register(require("./routes/quiz"), { prefix: "/api/quiz" });
  fastify.register(require("./routes/questions"), { prefix: "/api/quiz" });
  fastify.register(require("./routes/results"), { prefix: "/api/results" });

  // Start server
  await fastify.listen({ port: 3000, host: "0.0.0.0" });

  // Display IP addresses
  const interfaces = os.networkInterfaces();
  console.log("\n📡 Server running! Students can connect at:");
  Object.values(interfaces)
    .flat()
    .forEach((iface) => {
      if (iface.family === "IPv4" && !iface.internal) {
        console.log(`   http://${iface.address}:3000`);
      }
    });

  // Initialize Socket.io
  const io = new Server(fastify.server, { cors: { origin: "*" } });
  require("./sockets")(io);
}

// Graceful shutdown
process.on("SIGINT", async () => {
  console.log("\n🛑 Shutting down...");
  closeDatabase();
  await fastify.close();
  process.exit(0);
});

start();
```

---

#### Step 5: Implement Authentication Routes

**Goal:** Student/teacher login with secure password storage.

**File:** `packages/server/src/routes/auth.js`

**Endpoints:**

| Method | Path                      | Description                          |
| ------ | ------------------------- | ------------------------------------ |
| POST   | `/api/auth/register`      | Register new student                 |
| POST   | `/api/auth/login`         | Student login                        |
| POST   | `/api/auth/teacher/login` | Teacher login                        |
| GET    | `/api/auth/me`            | Get current user + active quiz state |
| POST   | `/api/auth/logout`        | Logout                               |

**Detailed Instructions:**

**POST /api/auth/register**

- Body: `{ email, password, name }`
- Validate email format, password length (min 6)
- Hash password with bcryptjs (10 rounds)
- Insert into users table with `role='student'`
- Return `{ success: true, user: { id, email, name } }`

**POST /api/auth/login**

- Body: `{ email, password }`
- Find user by email
- Verify password with bcryptjs
- Create session token (UUID stored in sessions table or memory)
- Return `{ success: true, token, user: { id, email, name, role } }`

**GET /api/auth/me**

- Header: `Authorization: Bearer <token>`
- Validate token
- Return current user data
- For students: include any active quiz state

**POST /api/auth/logout**

- Invalidate session token

**POST /api/auth/teacher/login**

- Separate login for teacher with different credentials
- Teacher credentials can be set via environment variable or config

**Middleware:**

- Create `authenticateStudent` middleware
- Create `authenticateTeacher` middleware
- Attach to routes that need protection

---

#### Step 6: Implement Quiz Management Routes

**Goal:** CRUD operations for quizzes and sessions.

**File:** `packages/server/src/routes/quiz.js`

**Endpoints (all require teacher authentication):**

| Method | Path                                              | Description             |
| ------ | ------------------------------------------------- | ----------------------- |
| POST   | `/api/quiz`                                       | Create quiz             |
| GET    | `/api/quiz`                                       | List quizzes            |
| GET    | `/api/quiz/:id`                                   | Get quiz with questions |
| PUT    | `/api/quiz/:id`                                   | Update quiz             |
| DELETE | `/api/quiz/:id`                                   | Delete quiz             |
| POST   | `/api/quiz/:id/session`                           | Start new session       |
| GET    | `/api/quiz/session/:sessionId`                    | Get live session data   |
| PUT    | `/api/quiz/session/:sessionId`                    | Pause/resume/end        |
| DELETE | `/api/quiz/session/:sessionId/student/:studentId` | Kick student            |

**Detailed Instructions:**

**POST /api/quiz**

- Body: `{ title, description, settings }`
- Settings: `{ timeLimit, shuffleQuestions, showResults, passingScore }`
- Create new quiz, return quiz ID

**GET /api/quiz**

- List all quizzes for this teacher
- Include question count and last used date

**GET /api/quiz/:id**

- Get quiz details with all questions

**PUT /api/quiz/:id**

- Update quiz title, description, settings

**DELETE /api/quiz/:id**

- Soft delete (set `deleted_at` timestamp)

**POST /api/quiz/:id/session**

- Start a new quiz session
- Body: `{ settings }` - override quiz settings for this session
- Set session `status = 'waiting'`
- Generate session code (6 characters, alphanumeric)
- Return session ID and code

**GET /api/quiz/session/:sessionId**

- Get live session data
- Include all student states
- Include real-time statistics

**PUT /api/quiz/session/:sessionId**

- Update session (pause, resume, end)
- Body: `{ action: 'pause' | 'resume' | 'end' | 'start' }`

**DELETE /api/quiz/session/:sessionId/student/:studentId**

- Kick student from session
- Update `student_states.status = 'kicked'`
- Emit socket event to disconnect student

---

#### Step 7: Implement Question Import Service

**Goal:** Parse CSV and Excel files to import questions.

**File:** `packages/server/src/services/import.js`

**Supported Formats:**

- CSV (`.csv`)
- Excel (`.xlsx`, `.xls`)

**Functions to Implement:**

**parseCSV(fileBuffer)**

- Use `csv-parse` library
- Expected columns: `question, type, option_a, option_b, option_c, option_d, correct_answer, time_limit, points`
- Return array of question objects

**parseExcel(fileBuffer)**

- Use `xlsx` library
- Read first sheet
- Same column structure as CSV
- Return array of question objects

**validateQuestions(questions)**

- Validate each question has required fields
- Validate `correct_answer` matches one of options
- Validate type is `'multiple_choice' | 'true_false' | 'short_answer'`
- Return `{ valid: [], invalid: [] }`

**importQuestionsToQuiz(quizId, questions)**

- Insert validated questions into questions table
- Assign `order_index` sequentially
- Return count of imported questions

**Routes in `packages/server/src/routes/questions.js`:**

| Method | Path                                  | Description         |
| ------ | ------------------------------------- | ------------------- |
| POST   | `/api/quiz/:id/questions/import`      | Import from file    |
| POST   | `/api/quiz/:id/questions`             | Add single question |
| PUT    | `/api/quiz/:id/questions/:questionId` | Update question     |
| DELETE | `/api/quiz/:id/questions/:questionId` | Delete question     |
| PUT    | `/api/quiz/:id/questions/reorder`     | Reorder questions   |

**CSV Template:**

```csv
question,type,option_a,option_b,option_c,option_d,correct_answer,time_limit,points
"What is 2+2?",multiple_choice,"3","4","5","6","B",30,10
"The Earth is flat.",true_false,"","","","","false",15,5
"What is H2O commonly known as?",short_answer,"","","","","water",30,10
```

---

#### Step 8: Implement State Manager Service

**Goal:** Crash-safe state management for student quiz progress.

**File:** `packages/server/src/services/state-manager.js`

**⚠️ This is the CRITICAL service for crash-safe state management.**

**Functions to Implement:**

**createStudentState(sessionId, studentId)**

- Get quiz questions for session
- Generate random order using seeded shuffle:
  - Seed = `sessionId + '-' + studentId` (deterministic)
  - Use `seedrandom` library
- Create `student_states` record with:
  - `question_order`: shuffled question IDs (JSON array)
  - `current_index`: 0
  - `answers`: {}
  - `status`: 'active'
- Log `STUDENT_JOINED` event
- Return the student state

**submitAnswer(sessionId, studentId, questionId, answer)**

- **FIRST:** Log `ANSWER_SUBMITTED` event (write-ahead)
- **THEN:** Update `student_states`:
  - Add answer to `answers` JSON
  - Update `last_activity`
- Mark event as processed
- Calculate running score if needed
- Return updated state

**navigateQuestion(sessionId, studentId, newIndex)**

- Log `QUESTION_NAVIGATED` event
- Update `current_index`
- Update `last_activity`
- Return updated state

**getStudentState(sessionId, studentId)**

- Fetch current state from database
- Include answered questions, current position
- Calculate remaining time if timed

**recoverStudentState(sessionId, studentId)**

- Called when student reconnects
- Reconstruct state from `student_states` table
- Verify against `event_log`
- Return full state for client restoration

**calculateScore(studentId, sessionId)**

- Get all answers from `student_states`
- Compare against correct answers in `questions` table
- Calculate total score and percentage
- Update `student_states.score`
- Return detailed results

**Key Code - Seeded Shuffle:**

```javascript
const seedrandom = require("seedrandom");

function shuffleWithSeed(array, seed) {
  const rng = seedrandom(seed);
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

// Usage:
const seed = `${sessionId}-${studentId}`;
const questionOrder = shuffleWithSeed(questionIds, seed);
// Same seed = SAME order every time!
```

---

### Phase 3: Real-time Communication (Steps 9-11)

#### Step 9: Set Up Socket.io Server

**Goal:** Real-time bidirectional communication with crash recovery.

**File:** `packages/server/src/sockets/index.js`

**Detailed Instructions:**

1. **Create Socket.io initialization function:**

   - Accept Fastify server instance
   - Configure CORS for LAN access
   - Set up ping timeout/interval

2. **Authentication middleware:**

   - Verify JWT token from handshake auth
   - Attach user data to socket
   - Reject invalid connections

3. **Room management:**

   - Students join room: `session:${sessionId}`
   - Teachers join room: `teacher:${sessionId}`
   - Room = broadcast group

4. **Connection handling:**

   - On connect: log connection, check for existing state
   - On disconnect: update student status, notify teacher
   - Store socket-to-user mapping

5. **Heartbeat system:**
   - Detect disconnected clients
   - 30-second timeout threshold
   - Auto-mark as disconnected

**Key Code:**

```javascript
// packages/server/src/sockets/index.js
const { verifyToken } = require("../utils/jwt");
const studentHandlers = require("./studentHandlers");
const teacherHandlers = require("./teacherHandlers");

const socketToUser = new Map();
const userToSocket = new Map();

module.exports = function initializeSockets(io) {
  // Authentication middleware
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token;
      const user = await verifyToken(token);
      socket.user = user;
      next();
    } catch (err) {
      next(new Error("Authentication failed"));
    }
  });

  io.on("connection", (socket) => {
    console.log(`✅ ${socket.user.name} connected (${socket.user.role})`);

    // Track socket mapping
    socketToUser.set(socket.id, socket.user);
    userToSocket.set(socket.user.id, socket.id);

    // Register handlers based on role
    if (socket.user.role === "student") {
      studentHandlers(io, socket);
    } else if (socket.user.role === "teacher") {
      teacherHandlers(io, socket);
    }

    // Handle disconnect
    socket.on("disconnect", () => {
      console.log(`❌ ${socket.user.name} disconnected`);
      socketToUser.delete(socket.id);
      userToSocket.delete(socket.user.id);

      if (socket.user.role === "student" && socket.sessionId) {
        // Notify teacher of student disconnect
        io.to(`teacher:${socket.sessionId}`).emit("student:disconnected", {
          studentId: socket.user.id,
          studentName: socket.user.name,
        });
      }
    });
  });

  // Export for use in routes
  return { io, socketToUser, userToSocket };
};
```

---

#### Step 10: Implement Student Socket Handlers

**Goal:** Handle all student interactions during quiz.

**File:** `packages/server/src/sockets/studentHandlers.js`

**Events - Client to Server:**

| Event                   | Payload                  | Handler Action                         |
| ----------------------- | ------------------------ | -------------------------------------- |
| `student:join-session`  | `{ sessionCode }`        | Validate code, create state, join room |
| `student:submit-answer` | `{ questionId, answer }` | Write-ahead log, update state          |
| `student:navigate`      | `{ questionIndex }`      | Update current question                |
| `student:finish-quiz`   | `{ }`                    | Calculate score, mark complete         |
| `student:sync-state`    | `{ }`                    | Return full current state              |

**Events - Server to Client:**

| Event              | Payload                         | When Emitted          |
| ------------------ | ------------------------------- | --------------------- |
| `session:joined`   | `{ session, questions, state }` | After successful join |
| `answer:confirmed` | `{ questionId, timestamp }`     | After answer saved    |
| `quiz:started`     | `{ startTime, timeLimit }`      | Teacher starts quiz   |
| `quiz:paused`      | `{ }`                           | Teacher pauses        |
| `quiz:resumed`     | `{ remainingTime }`             | Teacher resumes       |
| `quiz:ended`       | `{ score, results }`            | Quiz finished         |
| `session:kicked`   | `{ reason }`                    | Removed by teacher    |

**Key Code:**

```javascript
// packages/server/src/sockets/studentHandlers.js
const stateManager = require("../services/state-manager");
const { getDatabase } = require("../db");

module.exports = function studentHandlers(io, socket) {
  // Join a quiz session
  socket.on("student:join-session", async ({ sessionCode }) => {
    try {
      const db = getDatabase();

      // Find session by code
      const session = db
        .prepare(
          `
        SELECT s.*, q.title as quiz_title
        FROM sessions s
        JOIN quizzes q ON s.quiz_id = q.id
        WHERE s.session_code = ? AND s.status IN ('waiting', 'active')
      `
        )
        .get(sessionCode.toUpperCase());

      if (!session) {
        return socket.emit("error", { message: "Invalid session code" });
      }

      // Create or recover student state
      let state = await stateManager.getStudentState(
        session.id,
        socket.user.id
      );

      if (!state) {
        state = await stateManager.createStudentState(
          session.id,
          socket.user.id
        );
      }

      // Get questions in student's shuffled order
      const questions = await stateManager.getQuestionsForStudent(
        session.id,
        socket.user.id,
        state.question_order
      );

      // Join the session room
      socket.join(`session:${session.id}`);
      socket.sessionId = session.id;

      // Notify teacher
      io.to(`teacher:${session.id}`).emit("student:joined", {
        studentId: socket.user.id,
        studentName: socket.user.name,
        currentIndex: state.current_index,
        answeredCount: Object.keys(JSON.parse(state.answers || "{}")).length,
      });

      // Send session data to student
      socket.emit("session:joined", {
        session: {
          id: session.id,
          title: session.quiz_title,
          status: session.status,
          timeLimit: session.time_limit,
          startedAt: session.started_at,
        },
        questions: questions.map((q) => ({
          id: q.id,
          text: q.question_text,
          type: q.question_type,
          options: q.options ? JSON.parse(q.options) : null,
          timeLimit: q.time_limit,
          points: q.points,
        })),
        state: {
          currentIndex: state.current_index,
          answers: JSON.parse(state.answers || "{}"),
          startedAt: state.started_at,
        },
      });
    } catch (err) {
      console.error("Join session error:", err);
      socket.emit("error", { message: "Failed to join session" });
    }
  });

  // Submit an answer
  socket.on("student:submit-answer", async ({ questionId, answer }) => {
    try {
      const result = await stateManager.submitAnswer(
        socket.sessionId,
        socket.user.id,
        questionId,
        answer
      );

      socket.emit("answer:confirmed", {
        questionId,
        timestamp: Date.now(),
      });

      // Update teacher's live view
      io.to(`teacher:${socket.sessionId}`).emit("student:answered", {
        studentId: socket.user.id,
        questionId,
        answeredCount: result.answeredCount,
      });
    } catch (err) {
      console.error("Submit answer error:", err);
      socket.emit("error", { message: "Failed to save answer" });
    }
  });

  // Navigate to different question
  socket.on("student:navigate", async ({ questionIndex }) => {
    await stateManager.navigateQuestion(
      socket.sessionId,
      socket.user.id,
      questionIndex
    );
  });

  // Finish quiz
  socket.on("student:finish-quiz", async () => {
    const results = await stateManager.calculateScore(
      socket.sessionId,
      socket.user.id
    );

    socket.emit("quiz:ended", { results });

    io.to(`teacher:${socket.sessionId}`).emit("student:finished", {
      studentId: socket.user.id,
      studentName: socket.user.name,
      score: results.score,
      percentage: results.percentage,
    });
  });

  // Sync state after reconnection
  socket.on("student:sync-state", async () => {
    if (!socket.sessionId) return;

    const state = await stateManager.recoverStudentState(
      socket.sessionId,
      socket.user.id
    );

    socket.emit("state:synced", state);
  });
};
```

---

#### Step 11: Implement Teacher Socket Handlers

**Goal:** Handle teacher controls for live quiz management.

**File:** `packages/server/src/sockets/teacherHandlers.js`

**Events - Client to Server:**

| Event                     | Payload                            | Handler Action                  |
| ------------------------- | ---------------------------------- | ------------------------------- |
| `teacher:create-session`  | `{ quizId, settings }`             | Create new session, return code |
| `teacher:start-quiz`      | `{ sessionId }`                    | Start quiz, notify students     |
| `teacher:pause-quiz`      | `{ sessionId }`                    | Pause all students              |
| `teacher:resume-quiz`     | `{ sessionId }`                    | Resume with remaining time      |
| `teacher:end-quiz`        | `{ sessionId }`                    | End quiz, calculate all scores  |
| `teacher:kick-student`    | `{ sessionId, studentId, reason }` | Remove student                  |
| `teacher:extend-time`     | `{ sessionId, minutes }`           | Add time to quiz                |
| `teacher:subscribe-stats` | `{ sessionId }`                    | Start receiving live stats      |

**Events - Server to Client:**

| Event                  | Payload                      | When Emitted             |
| ---------------------- | ---------------------------- | ------------------------ |
| `session:created`      | `{ sessionId, sessionCode }` | New session ready        |
| `student:joined`       | `{ studentId, name }`        | Student joins            |
| `student:disconnected` | `{ studentId, name }`        | Student loses connection |
| `student:reconnected`  | `{ studentId, name }`        | Student comes back       |
| `student:answered`     | `{ studentId, questionId }`  | Answer submitted         |
| `student:finished`     | `{ studentId, score }`       | Student completes        |
| `stats:update`         | `{ live stats object }`      | Every 2 seconds          |

**Key Code:**

````javascript
// packages/server/src/sockets/teacherHandlers.js
const { getDatabase } = require('../db');
const stateManager = require('../services/state-manager');

module.exports = function teacherHandlers(io, socket) {

  // Start quiz for all students
  socket.on('teacher:start-quiz', async ({ sessionId }) => {
    const db = getDatabase();
    const startTime = Date.now();

    db.prepare(`
      UPDATE sessions
      SET status = 'active', started_at = ?
      WHERE id = ?
    `).run(startTime, sessionId);

    const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId);

    // Notify all students in session
    io.to(`session:${sessionId}`).emit('quiz:started', {
      startTime,
      timeLimit: session.time_limit,
      endTime: session.time_limit ? startTime + (session.time_limit * 1000) : null
    });

    socket.emit('quiz:started', { success: true });
  });

  // Pause quiz
  socket.on('teacher:pause-quiz', async ({ sessionId }) => {
    const db = getDatabase();
    const pauseTime = Date.now();

    db.prepare(`
      UPDATE sessions
      SET status = 'paused', paused_at = ?
      WHERE id = ?
    `).run(pauseTime, sessionId);

    io.to(`session:${sessionId}`).emit('quiz:paused', { pausedAt: pauseTime });
  });

  // Resume quiz
  socket.on('teacher:resume-quiz', async ({ sessionId }) => {
    const db = getDatabase();
    const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId);

    // Calculate remaining time if timed
    let remainingTime = null;
    if (session.time_limit && session.paused_at) {
      const elapsed = session.paused_at - session.started_at;
      remainingTime = (session.time_limit * 1000) - elapsed;
    }

    db.prepare(`
      UPDATE sessions
      SET status = 'active', paused_at = NULL
      WHERE id = ?
    `).run(sessionId);

    io.to(`session:${sessionId}`).emit('quiz:resumed', {
      remainingTime,
      resumedAt: Date.now()
    });
  });

  // End quiz
  socket.on('teacher:end-quiz', async ({ sessionId }) => {
    const db = getDatabase();

    db.prepare(`
      UPDATE sessions
      SET status = 'completed', ended_at = ?
      WHERE id = ?
    `).run(Date.now(), sessionId);

    // Calculate scores for all students
    const students = db.prepare(`
      SELECT * FROM student_states WHERE session_id = ?
    `).all(sessionId);

    const results = [];
    for (const student of students) {
      const score = await stateManager.calculateScore(sessionId, student.student_id);
      results.push(score);
    }

    // Notify all students
    io.to(`session:${sessionId}`).emit('quiz:ended', { forced: true });

    // Send results to teacher
    socket.emit('quiz:results', { results });
  });

  // Kick student
  socket.on('teacher:kick-student', async ({ sessionId, studentId, reason }) => {
    const db = getDatabase();

    db.prepare(`
      UPDATE student_states
      SET status = 'kicked'
      WHERE session_id = ? AND student_id = ?
    `).run(sessionId, studentId);

    // Find student's socket and disconnect
    const studentSocketId = userToSocket.get(studentId);
    if (studentSocketId) {
      io.to(studentSocketId).emit('session:kicked', {
        reason: reason || 'Removed by teacher'
      });
      io.sockets.sockets.get(studentSocketId)?.leave(`session:${sessionId}`);
    }

    socket.emit('student:kicked', { studentId, success: true });
  });

  // Extend time
  socket.on('teacher:extend-time', async ({ sessionId, minutes }) => {
    const db = getDatabase();

    db.prepare(`
      UPDATE sessions
      SET time_limit = time_limit + ?
      WHERE id = ?
    `).run(minutes * 60, sessionId);

    io.to(`session:${sessionId}`).emit('time:extended', {
      additionalMinutes: minutes,
      newEndTime: Date.now() + (minutes * 60 * 1000) // Simplified
    });
  });

  // Subscribe to live stats
  socket.on('teacher:subscribe-stats', ({ sessionId }) => {
    socket.join(`teacher:${sessionId}`);
    socket.sessionId = sessionId;

    // Start sending stats every 2 seconds
    const statsInterval = setInterval(async () => {
      const stats = await getLiveStats(sessionId);
      socket.emit('stats:update', stats);
    }, 2000);

    socket.on('disconnect', () => clearInterval(statsInterval));
  });
};

// Helper function for live stats
async function getLiveStats(sessionId) {
  const db = getDatabase();

  const students = db.prepare(`
    SELECT
      ss.*,
      u.name as student_name,
      u.email as student_email
    FROM student_states ss
    JOIN users u ON ss.student_id = u.id
    WHERE ss.session_id = ?
  `).all(sessionId);

  const totalQuestions = db.prepare(`
    SELECT COUNT(*) as count
    FROM questions q
    JOIN sessions s ON s.quiz_id = q.quiz_id
    WHERE s.id = ?
  `).get(sessionId).count;

  return {
    totalStudents: students.length,
    activeStudents: students.filter(s => s.status === 'active').length,
    completedStudents: students.filter(s => s.status === 'completed').length,
    disconnectedStudents: students.filter(s => s.status === 'disconnected').length,
    students: students.map(s => ({
      id: s.student_id,
      name: s.student_name,
      status: s.status,
      currentQuestion: s.current_index + 1,
      totalQuestions,
      answeredCount: Object.keys(JSON.parse(s.answers || '{}')).length,
      progress: Math.round((s.current_index / totalQuestions) * 100),
      lastActivity: s.last_activity
    }))
  };
}

---

### Phase 4: Student Client PWA (Steps 12-16)

#### Step 12: Set Up React PWA with Vite

**Goal:** Create installable progressive web app.

**Features:**

- Service worker for offline caching
- Installable on desktop/mobile
- Mobile-first responsive design

**File:** `packages/student-client/vite.config.js`

**Detailed Instructions:**

1. **Initialize Vite project:**
   ```bash
   cd packages/student-client
   npm create vite@latest . -- --template react
   npm install
````

2. **Install dependencies:**

   ```bash
   npm install dexie zustand socket.io-client axios
   npm install -D vite-plugin-pwa
   ```

3. **Configure Vite PWA:**

```javascript
// vite.config.js
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.ico", "robots.txt", "apple-touch-icon.png"],
      manifest: {
        name: "NextQuiz Student",
        short_name: "NextQuiz",
        description: "Take quizzes offline-first",
        theme_color: "#4f46e5",
        icons: [
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
        ],
      },
      workbox: {
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: "CacheFirst",
            options: { cacheName: "google-fonts-cache" },
          },
        ],
      },
    }),
  ],
  server: {
    proxy: {
      "/api": "http://localhost:3000",
      "/socket.io": { target: "http://localhost:3000", ws: true },
    },
  },
});
```

4. **Create app structure:**
   ```
   src/
   ├── main.jsx
   ├── App.jsx
   ├── db/           # IndexedDB setup
   ├── stores/       # Zustand stores
   ├── services/     # API and Socket services
   ├── pages/        # Page components
   ├── components/   # Reusable components
   └── hooks/        # Custom hooks
   ```

---

#### Step 13: Set Up IndexedDB with Dexie.js

**Goal:** Persistent client-side storage for offline support.

**File:** `packages/student-client/src/db/index.js`

**Detailed Instructions:**

**Database Schema:**

```javascript
// src/db/index.js
import Dexie from "dexie";

export const db = new Dexie("NextQuizStudent");

db.version(1).stores({
  // Store authentication token
  auth: "id, email, token, name",

  // Current active session info
  currentSession: "id, sessionId, sessionCode, quizTitle, status",

  // Full quiz state for recovery
  quizState: "id, sessionId, questions, currentIndex, answers, startedAt",

  // Pending actions when offline
  pendingActions: "++id, type, payload, timestamp, synced",
});
```

**Helper Functions:**

```javascript
// src/db/helpers.js
import { db } from "./index";

// Save authentication
export async function saveAuth(user, token) {
  await db.auth.clear();
  await db.auth.put({ id: 1, ...user, token });
}

// Get saved auth
export async function getAuth() {
  return await db.auth.get(1);
}

// Clear auth on logout
export async function clearAuth() {
  await db.auth.clear();
}

// Save quiz state (called after every action)
export async function saveQuizState(state) {
  await db.quizState.put({ id: 1, ...state });
}

// Get quiz state for recovery
export async function getQuizState() {
  return await db.quizState.get(1);
}

// Clear quiz state when finished
export async function clearQuizState() {
  await db.quizState.clear();
}

// Queue action when offline
export async function queueAction(type, payload) {
  await db.pendingActions.add({
    type,
    payload,
    timestamp: Date.now(),
    synced: false,
  });
}

// Get pending actions to sync
export async function getPendingActions() {
  return await db.pendingActions.where("synced").equals(false).toArray();
}

// Mark action as synced
export async function markActionSynced(id) {
  await db.pendingActions.update(id, { synced: true });
}

// Clear all synced actions
export async function clearSyncedActions() {
  await db.pendingActions.where("synced").equals(true).delete();
}
```

---

#### Step 14: Create Zustand Stores

**Goal:** Centralized state management with persistence.

**Files:**

**1. Auth Store:** `packages/student-client/src/stores/authStore.js`

```javascript
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { saveAuth, clearAuth, getAuth } from "../db/helpers";

export const useAuthStore = create(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,

      login: async (user, token) => {
        await saveAuth(user, token);
        set({ user, token, isAuthenticated: true });
      },

      logout: async () => {
        await clearAuth();
        set({ user: null, token: null, isAuthenticated: false });
      },

      // Restore from IndexedDB on app start
      restoreAuth: async () => {
        const auth = await getAuth();
        if (auth?.token) {
          set({ user: auth, token: auth.token, isAuthenticated: true });
          return true;
        }
        return false;
      },
    }),
    { name: "auth-storage" }
  )
);
```

**2. Quiz Store:** `packages/student-client/src/stores/quizStore.js`

```javascript
import { create } from "zustand";
import {
  saveQuizState,
  getQuizState,
  clearQuizState,
  queueAction,
} from "../db/helpers";

export const useQuizStore = create((set, get) => ({
  // Session info
  session: null,
  sessionCode: null,

  // Quiz data
  questions: [],
  currentIndex: 0,
  answers: {},

  // State
  status: "idle", // idle, waiting, active, paused, completed
  startedAt: null,
  timeRemaining: null,

  // Results
  results: null,

  // Join session
  setSession: (session, questions) => {
    set({
      session,
      questions,
      status: session.status === "active" ? "active" : "waiting",
      startedAt: session.startedAt,
    });
  },

  // Set restored state
  restoreState: (state) => {
    set({
      currentIndex: state.currentIndex,
      answers: state.answers,
      startedAt: state.startedAt,
    });
  },

  // Navigate to question
  goToQuestion: async (index) => {
    set({ currentIndex: index });
    await get().saveStateLocally();
  },

  // Submit answer
  submitAnswer: async (questionId, answer, isOnline) => {
    const { answers } = get();
    const newAnswers = { ...answers, [questionId]: answer };
    set({ answers: newAnswers });

    // Save to IndexedDB immediately
    await get().saveStateLocally();

    // Queue for sync if offline
    if (!isOnline) {
      await queueAction("SUBMIT_ANSWER", { questionId, answer });
    }
  },

  // Go to next question
  nextQuestion: async () => {
    const { currentIndex, questions } = get();
    if (currentIndex < questions.length - 1) {
      set({ currentIndex: currentIndex + 1 });
      await get().saveStateLocally();
    }
  },

  // Go to previous question
  prevQuestion: async () => {
    const { currentIndex } = get();
    if (currentIndex > 0) {
      set({ currentIndex: currentIndex - 1 });
      await get().saveStateLocally();
    }
  },

  // Quiz started by teacher
  startQuiz: (startTime, timeLimit) => {
    set({
      status: "active",
      startedAt: startTime,
      timeRemaining: timeLimit,
    });
  },

  // Quiz paused
  pauseQuiz: () => set({ status: "paused" }),

  // Quiz resumed
  resumeQuiz: (remainingTime) => {
    set({ status: "active", timeRemaining: remainingTime });
  },

  // Quiz ended
  endQuiz: (results) => {
    set({ status: "completed", results });
    clearQuizState();
  },

  // Save state to IndexedDB
  saveStateLocally: async () => {
    const { session, questions, currentIndex, answers, startedAt } = get();
    await saveQuizState({
      sessionId: session?.id,
      questions,
      currentIndex,
      answers,
      startedAt,
    });
  },

  // Restore from IndexedDB
  restoreFromLocal: async () => {
    const state = await getQuizState();
    if (state) {
      set({
        currentIndex: state.currentIndex,
        answers: state.answers,
        questions: state.questions,
        startedAt: state.startedAt,
      });
      return state;
    }
    return null;
  },

  // Reset on logout
  reset: () => {
    clearQuizState();
    set({
      session: null,
      questions: [],
      currentIndex: 0,
      answers: {},
      status: "idle",
      results: null,
    });
  },
}));
```

**3. Connection Store:** `packages/student-client/src/stores/connectionStore.js`

```javascript
import { create } from "zustand";

export const useConnectionStore = create((set, get) => ({
  isOnline: navigator.onLine,
  isConnected: false, // Socket.io connected
  reconnecting: false,
  lastSyncTime: null,

  setOnline: (online) => set({ isOnline: online }),
  setConnected: (connected) => set({ isConnected: connected }),
  setReconnecting: (reconnecting) => set({ reconnecting }),
  setSyncTime: () => set({ lastSyncTime: Date.now() }),
}));

// Listen for online/offline events
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    useConnectionStore.getState().setOnline(true);
  });
  window.addEventListener("offline", () => {
    useConnectionStore.getState().setOnline(false);
  });
}
```

---

#### Step 15: Create Socket.io Client Service

**Goal:** Handle real-time communication with auto-reconnect.

**File:** `packages/student-client/src/services/socket.js`

**Detailed Implementation:**

```javascript
import { io } from "socket.io-client";
import { useQuizStore } from "../stores/quizStore";
import { useConnectionStore } from "../stores/connectionStore";
import { useAuthStore } from "../stores/authStore";
import { getPendingActions, markActionSynced } from "../db/helpers";

let socket = null;

export function initSocket(serverUrl) {
  const token = useAuthStore.getState().token;

  socket = io(serverUrl || "", {
    auth: { token },
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 20000,
  });

  // Connection events
  socket.on("connect", async () => {
    console.log("🟢 Connected to server");
    useConnectionStore.getState().setConnected(true);
    useConnectionStore.getState().setReconnecting(false);

    // Sync pending actions
    await syncPendingActions();

    // Request state sync if in active quiz
    const quizState = useQuizStore.getState();
    if (quizState.session) {
      socket.emit("student:sync-state");
    }
  });

  socket.on("disconnect", () => {
    console.log("🔴 Disconnected from server");
    useConnectionStore.getState().setConnected(false);
  });

  socket.on("connect_error", (err) => {
    console.error("Connection error:", err.message);
    useConnectionStore.getState().setReconnecting(true);
  });

  // Quiz events
  socket.on("session:joined", (data) => {
    useQuizStore.getState().setSession(data.session, data.questions);
    useQuizStore.getState().restoreState(data.state);
  });

  socket.on("answer:confirmed", ({ questionId, timestamp }) => {
    console.log(`✅ Answer confirmed: ${questionId}`);
  });

  socket.on("quiz:started", ({ startTime, timeLimit }) => {
    useQuizStore.getState().startQuiz(startTime, timeLimit);
  });

  socket.on("quiz:paused", () => {
    useQuizStore.getState().pauseQuiz();
  });

  socket.on("quiz:resumed", ({ remainingTime }) => {
    useQuizStore.getState().resumeQuiz(remainingTime);
  });

  socket.on("quiz:ended", ({ results, forced }) => {
    useQuizStore.getState().endQuiz(results);
  });

  socket.on("session:kicked", ({ reason }) => {
    alert(`You have been removed from the quiz: ${reason}`);
    useQuizStore.getState().reset();
    window.location.href = "/";
  });

  socket.on("state:synced", (state) => {
    useQuizStore.getState().restoreState(state);
    useConnectionStore.getState().setSyncTime();
  });

  socket.on("time:extended", ({ additionalMinutes }) => {
    alert(`Teacher added ${additionalMinutes} more minutes!`);
  });

  return socket;
}

// Emit events with offline support
export function emitWithFallback(event, data) {
  const isConnected = useConnectionStore.getState().isConnected;

  if (isConnected && socket) {
    socket.emit(event, data);
  } else {
    // Queue for later
    queueAction(event, data);
  }
}

// Join session
export function joinSession(sessionCode) {
  socket?.emit("student:join-session", { sessionCode });
}

// Submit answer
export function submitAnswer(questionId, answer) {
  emitWithFallback("student:submit-answer", { questionId, answer });
}

// Navigate to question
export function navigateToQuestion(index) {
  socket?.emit("student:navigate", { questionIndex: index });
}

// Finish quiz
export function finishQuiz() {
  socket?.emit("student:finish-quiz");
}

// Sync pending actions when reconnected
async function syncPendingActions() {
  const pending = await getPendingActions();

  for (const action of pending) {
    socket?.emit(action.type, action.payload);
    await markActionSynced(action.id);
  }

  console.log(`📤 Synced ${pending.length} pending actions`);
}

export function getSocket() {
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}
```

---

#### Step 16: Build Student UI Components

**Goal:** Create intuitive, mobile-first quiz taking interface.

**Pages to Implement:**

**1. Login Page:** `packages/student-client/src/pages/Login.jsx`

```jsx
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../stores/authStore";
import api from "../services/api";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const login = useAuthStore((s) => s.login);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
      const body = isRegister ? { email, password, name } : { email, password };

      const { data } = await api.post(endpoint, body);
      await login(data.user, data.token);
      navigate("/join");
    } catch (err) {
      setError(err.response?.data?.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 p-4">
      <div className="bg-white p-8 rounded-lg shadow-md w-full max-w-md">
        <h1 className="text-2xl font-bold text-center mb-6">
          {isRegister ? "Create Account" : "Student Login"}
        </h1>

        {error && (
          <div className="bg-red-100 text-red-700 p-3 rounded mb-4">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isRegister && (
            <input
              type="text"
              placeholder="Your Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full p-3 border rounded"
              required
            />
          )}

          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full p-3 border rounded"
            required
          />

          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full p-3 border rounded"
            required
          />

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-indigo-600 text-white p-3 rounded font-semibold hover:bg-indigo-700 disabled:opacity-50"
          >
            {loading ? "Please wait..." : isRegister ? "Register" : "Login"}
          </button>
        </form>

        <p className="text-center mt-4 text-gray-600">
          {isRegister ? "Already have an account?" : "Don't have an account?"}
          <button
            onClick={() => setIsRegister(!isRegister)}
            className="text-indigo-600 ml-1 hover:underline"
          >
            {isRegister ? "Login" : "Register"}
          </button>
        </p>
      </div>
    </div>
  );
}
```

**2. Join/Lobby Page:** `packages/student-client/src/pages/JoinSession.jsx`

```jsx
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQuizStore } from "../stores/quizStore";
import { useConnectionStore } from "../stores/connectionStore";
import { initSocket, joinSession } from "../services/socket";

export default function JoinSession() {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(false);

  const { session, status } = useQuizStore();
  const { isConnected } = useConnectionStore();
  const navigate = useNavigate();

  useEffect(() => {
    initSocket();
  }, []);

  useEffect(() => {
    if (status === "active") {
      navigate("/quiz");
    }
  }, [status, navigate]);

  const handleJoin = (e) => {
    e.preventDefault();
    if (!code.trim()) return;

    setError("");
    joinSession(code.toUpperCase());
    setWaiting(true);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 p-4">
      <div className="bg-white p-8 rounded-lg shadow-md w-full max-w-md">
        <h1 className="text-2xl font-bold text-center mb-6">Join Quiz</h1>

        {/* Connection Status */}
        <div
          className={`text-center mb-4 ${
            isConnected ? "text-green-600" : "text-red-600"
          }`}
        >
          {isConnected ? "🟢 Connected" : "🔴 Connecting..."}
        </div>

        {session && status === "waiting" ? (
          <div className="text-center">
            <h2 className="text-xl font-semibold mb-4">{session.title}</h2>
            <p className="text-gray-600 mb-4">
              Waiting for teacher to start...
            </p>
            <div className="animate-pulse">
              <div className="h-2 bg-indigo-200 rounded"></div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleJoin} className="space-y-4">
            <input
              type="text"
              placeholder="Enter Session Code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="w-full p-4 border rounded text-center text-2xl tracking-widest"
              maxLength={6}
            />

            {error && (
              <div className="bg-red-100 text-red-700 p-3 rounded">{error}</div>
            )}

            <button
              type="submit"
              disabled={!isConnected || waiting}
              className="w-full bg-indigo-600 text-white p-3 rounded font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              {waiting ? "Joining..." : "Join Session"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
```

**3. Quiz Page:** `packages/student-client/src/pages/Quiz.jsx`

```jsx
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQuizStore } from "../stores/quizStore";
import { useConnectionStore } from "../stores/connectionStore";
import { submitAnswer, finishQuiz } from "../services/socket";
import Question from "../components/Question";
import Timer from "../components/Timer";
import QuestionNav from "../components/QuestionNav";
import ConnectionStatus from "../components/ConnectionStatus";

export default function Quiz() {
  const {
    questions,
    currentIndex,
    answers,
    status,
    session,
    goToQuestion,
    nextQuestion,
    prevQuestion,
    submitAnswer: localSubmit,
  } = useQuizStore();

  const { isConnected, isOnline } = useConnectionStore();
  const navigate = useNavigate();

  const currentQuestion = questions[currentIndex];
  const isAnswered =
    currentQuestion && answers[currentQuestion.id] !== undefined;
  const answeredCount = Object.keys(answers).length;

  useEffect(() => {
    if (status === "completed") {
      navigate("/results");
    }
  }, [status, navigate]);

  const handleAnswer = async (answer) => {
    await localSubmit(currentQuestion.id, answer, isConnected);
    submitAnswer(currentQuestion.id, answer);
  };

  const handleFinish = () => {
    if (answeredCount < questions.length) {
      const confirm = window.confirm(
        `You have only answered ${answeredCount} of ${questions.length} questions. Submit anyway?`
      );
      if (!confirm) return;
    }
    finishQuiz();
  };

  if (status === "paused") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-yellow-100">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-yellow-800 mb-4">
            ⏸️ Quiz Paused
          </h1>
          <p className="text-yellow-700">
            Please wait for the teacher to resume.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 pb-24">
      {/* Header */}
      <header className="bg-white shadow-sm p-4 sticky top-0 z-10">
        <div className="max-w-2xl mx-auto flex justify-between items-center">
          <h1 className="font-semibold truncate">{session?.title}</h1>
          <div className="flex items-center gap-4">
            <ConnectionStatus />
            {session?.timeLimit && <Timer />}
          </div>
        </div>
      </header>

      {/* Question */}
      <main className="max-w-2xl mx-auto p-4">
        <div className="bg-white rounded-lg shadow-md p-6 mb-4">
          <div className="text-gray-500 mb-2">
            Question {currentIndex + 1} of {questions.length}
          </div>

          <Question
            question={currentQuestion}
            answer={answers[currentQuestion?.id]}
            onAnswer={handleAnswer}
          />
        </div>

        {/* Navigation */}
        <div className="flex justify-between mb-4">
          <button
            onClick={prevQuestion}
            disabled={currentIndex === 0}
            className="px-4 py-2 bg-gray-200 rounded disabled:opacity-50"
          >
            ← Previous
          </button>

          {currentIndex === questions.length - 1 ? (
            <button
              onClick={handleFinish}
              className="px-6 py-2 bg-green-600 text-white rounded font-semibold hover:bg-green-700"
            >
              Submit Quiz
            </button>
          ) : (
            <button
              onClick={nextQuestion}
              className="px-4 py-2 bg-indigo-600 text-white rounded"
            >
              Next →
            </button>
          )}
        </div>

        {/* Question Navigator */}
        <QuestionNav
          total={questions.length}
          current={currentIndex}
          answers={answers}
          questions={questions}
          onSelect={goToQuestion}
        />
      </main>
    </div>
  );
}
```

**4. Results Page:** `packages/student-client/src/pages/Results.jsx`

```jsx
import { useQuizStore } from "../stores/quizStore";
import { useNavigate } from "react-router-dom";

export default function Results() {
  const { results, session, reset } = useQuizStore();
  const navigate = useNavigate();

  const handleNewQuiz = () => {
    reset();
    navigate("/join");
  };

  if (!results) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>No results available</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 p-4">
      <div className="max-w-2xl mx-auto">
        <div className="bg-white rounded-lg shadow-md p-6 mb-4 text-center">
          <h1 className="text-2xl font-bold mb-2">Quiz Complete! 🎉</h1>
          <p className="text-gray-600 mb-6">{session?.title}</p>

          {/* Score Circle */}
          <div className="w-32 h-32 mx-auto rounded-full border-8 border-indigo-500 flex items-center justify-center mb-6">
            <div className="text-center">
              <div className="text-3xl font-bold">{results.percentage}%</div>
              <div className="text-sm text-gray-500">
                {results.correct}/{results.total}
              </div>
            </div>
          </div>

          <div className="text-xl font-semibold mb-2">
            Score: {results.score} points
          </div>

          <div
            className={`text-lg ${
              results.passed ? "text-green-600" : "text-red-600"
            }`}
          >
            {results.passed ? "✅ Passed!" : "❌ Did not pass"}
          </div>
        </div>

        {/* Question Breakdown */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-lg font-semibold mb-4">Question Breakdown</h2>

          {results.details?.map((q, i) => (
            <div
              key={i}
              className={`p-3 mb-2 rounded ${
                q.correct ? "bg-green-50" : "bg-red-50"
              }`}
            >
              <div className="flex justify-between">
                <span>Question {i + 1}</span>
                <span>
                  {q.correct ? "✅" : "❌"} {q.points}/{q.maxPoints}
                </span>
              </div>
            </div>
          ))}
        </div>

        <button
          onClick={handleNewQuiz}
          className="w-full mt-4 bg-indigo-600 text-white p-3 rounded font-semibold"
        >
          Join Another Quiz
        </button>
      </div>
    </div>
  );
}
```

**Key Components:**

**Question Component:** `packages/student-client/src/components/Question.jsx`

```jsx
export default function Question({ question, answer, onAnswer }) {
  if (!question) return null;

  if (question.type === "multiple_choice") {
    return (
      <div>
        <h2 className="text-xl font-semibold mb-4">{question.text}</h2>
        <div className="space-y-2">
          {question.options.map((option, idx) => (
            <button
              key={idx}
              onClick={() => onAnswer(idx)}
              className={`w-full p-4 text-left rounded border-2 transition ${
                answer === idx
                  ? "border-indigo-500 bg-indigo-50"
                  : "border-gray-200 hover:border-gray-300"
              }`}
            >
              <span className="font-semibold mr-2">
                {String.fromCharCode(65 + idx)}.
              </span>
              {option}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (question.type === "true_false") {
    return (
      <div>
        <h2 className="text-xl font-semibold mb-4">{question.text}</h2>
        <div className="flex gap-4">
          {["True", "False"].map((opt) => (
            <button
              key={opt}
              onClick={() => onAnswer(opt.toLowerCase())}
              className={`flex-1 p-4 rounded border-2 font-semibold ${
                answer === opt.toLowerCase()
                  ? "border-indigo-500 bg-indigo-50"
                  : "border-gray-200"
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (question.type === "short_answer") {
    return (
      <div>
        <h2 className="text-xl font-semibold mb-4">{question.text}</h2>
        <input
          type="text"
          value={answer || ""}
          onChange={(e) => onAnswer(e.target.value)}
          className="w-full p-3 border-2 rounded"
          placeholder="Type your answer..."
        />
      </div>
    );
  }

  return null;
}
```

**Timer Component:** `packages/student-client/src/components/Timer.jsx`

```jsx
import { useState, useEffect } from "react";
import { useQuizStore } from "../stores/quizStore";

export default function Timer() {
  const { startedAt, session, timeRemaining } = useQuizStore();
  const [remaining, setRemaining] = useState(timeRemaining);

  useEffect(() => {
    if (!session?.timeLimit || !startedAt) return;

    const interval = setInterval(() => {
      const elapsed = (Date.now() - startedAt) / 1000;
      const left = Math.max(0, session.timeLimit - elapsed);
      setRemaining(Math.floor(left));
    }, 1000);

    return () => clearInterval(interval);
  }, [startedAt, session]);

  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  const isLow = remaining < 60;

  return (
    <div
      className={`font-mono text-lg ${
        isLow ? "text-red-600 animate-pulse" : ""
      }`}
    >
      ⏱️ {minutes}:{seconds.toString().padStart(2, "0")}
    </div>
  );
}
```

**Connection Status Component:** `packages/student-client/src/components/ConnectionStatus.jsx`

````jsx
import { useConnectionStore } from '../stores/connectionStore';

export default function ConnectionStatus() {
  const { isOnline, isConnected, reconnecting } = useConnectionStore();

  if (!isOnline) {
    return (
      <div className="flex items-center gap-1 text-yellow-600">
        <span className="w-2 h-2 bg-yellow-500 rounded-full"></span>
        Offline
      </div>
    );
  }

  if (reconnecting) {
    return (
      <div className="flex items-center gap-1 text-yellow-600">
        <span className="w-2 h-2 bg-yellow-500 rounded-full animate-pulse"></span>
        Reconnecting...
      </div>
    );
  }

  if (!isConnected) {
    return (
      <div className="flex items-center gap-1 text-red-600">
        <span className="w-2 h-2 bg-red-500 rounded-full"></span>
        Disconnected
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1 text-green-600">
      <span className="w-2 h-2 bg-green-500 rounded-full"></span>
      Connected
    </div>
  );
}

---

### Phase 5: Teacher Electron App (Steps 17-22)

#### Step 17: Set Up Electron Main Process

**Goal:** Desktop app with embedded server.

**File:** `packages/teacher-app/main.js`

**Detailed Instructions:**

1. **Initialize Electron app with:**
   - Window management
   - App lifecycle hooks
   - IPC communication

2. **Start embedded server on app launch:**
   - Run the server from packages/server
   - Display server status in UI
   - Handle server errors

3. **System tray integration:**
   - Show/hide main window
   - Quick actions menu
   - Server status indicator

4. **Display LAN IP addresses** for students to connect

**Key Code:**

```javascript
// packages/teacher-app/main.js
const { app, BrowserWindow, Tray, Menu, ipcMain } = require('electron');
const path = require('path');
const { fork } = require('child_process');
const os = require('os');

let mainWindow;
let tray;
let serverProcess;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    },
    icon: path.join(__dirname, 'assets/icon.png')
  });

  // Load React app (built) or dev server
  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, 'renderer/dist/index.html'));
  }

  mainWindow.on('close', (e) => {
    e.preventDefault();
    mainWindow.hide();
  });
}

function startServer() {
  const serverPath = path.join(__dirname, '../server/src/index.js');

  serverProcess = fork(serverPath, [], {
    env: { ...process.env, ELECTRON: 'true' }
  });

  serverProcess.on('message', (msg) => {
    if (msg.type === 'ready') {
      mainWindow?.webContents.send('server:status', { running: true, port: msg.port });
    }
  });

  serverProcess.on('error', (err) => {
    mainWindow?.webContents.send('server:error', err.message);
  });

  serverProcess.on('exit', (code) => {
    mainWindow?.webContents.send('server:status', { running: false });
    if (code !== 0) {
      console.error(`Server exited with code ${code}`);
    }
  });
}

function createTray() {
  tray = new Tray(path.join(__dirname, 'assets/tray-icon.png'));

  const contextMenu = Menu.buildFromTemplate([
    { label: 'Show Dashboard', click: () => mainWindow.show() },
    { type: 'separator' },
    { label: 'Server Status: Running', enabled: false },
    { type: 'separator' },
    { label: 'Quit', click: () => {
      serverProcess?.kill();
      app.exit();
    }}
  ]);

  tray.setToolTip('NextQuiz Teacher');
  tray.setContextMenu(contextMenu);
  tray.on('click', () => mainWindow.show());
}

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

// App lifecycle
app.whenReady().then(() => {
  createWindow();
  createTray();
  startServer();
});

app.on('window-all-closed', () => {
  // Keep running in tray
});

app.on('before-quit', () => {
  serverProcess?.kill();
});

// IPC Handlers
ipcMain.handle('get-server-ips', () => getLocalIPs());

ipcMain.handle('get-server-status', () => ({
  running: serverProcess && !serverProcess.killed,
  port: 3000
}));

ipcMain.handle('restart-server', async () => {
  serverProcess?.kill();
  startServer();
  return true;
});
````

**Preload Script:** `packages/teacher-app/preload.js`

```javascript
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  // Server management
  getServerIPs: () => ipcRenderer.invoke("get-server-ips"),
  getServerStatus: () => ipcRenderer.invoke("get-server-status"),
  restartServer: () => ipcRenderer.invoke("restart-server"),

  // Event listeners
  onServerStatus: (callback) => {
    ipcRenderer.on("server:status", (_, data) => callback(data));
  },
  onServerError: (callback) => {
    ipcRenderer.on("server:error", (_, msg) => callback(msg));
  },
});
```

---

#### Step 18: Create Teacher Dashboard

**Goal:** Central hub for quiz management.

**File:** `packages/teacher-app/renderer/src/pages/Dashboard.jsx`

**Sections to Implement:**

1. **Server Status Panel:**

   - Green/red status indicator
   - LAN IP address display
   - QR code for easy student access
   - Connection count

2. **Quick Actions:**

   - "Create New Quiz" button
   - "Import Questions" button
   - "Start Quick Session" button

3. **Recent Quizzes List:**

   - Last 5 quizzes with quick actions
   - Edit, start session, view results

4. **Active Session Indicator:**
   - If session running, show banner
   - Student count, progress stats
   - Quick link to live monitor

**Key Code:**

```jsx
// packages/teacher-app/renderer/src/pages/Dashboard.jsx
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import QRCode from "qrcode.react";
import api from "../services/api";

export default function Dashboard() {
  const [serverIPs, setServerIPs] = useState([]);
  const [serverStatus, setServerStatus] = useState({ running: false });
  const [quizzes, setQuizzes] = useState([]);
  const [activeSession, setActiveSession] = useState(null);

  useEffect(() => {
    loadData();

    // Listen for server status
    window.electronAPI?.onServerStatus((status) => {
      setServerStatus(status);
    });
  }, []);

  async function loadData() {
    const ips = await window.electronAPI?.getServerIPs();
    const status = await window.electronAPI?.getServerStatus();
    setServerIPs(ips || []);
    setServerStatus(status || { running: false });

    // Load quizzes
    const { data } = await api.get("/api/quiz");
    setQuizzes(data.quizzes || []);

    // Check for active session
    const { data: sessionData } = await api.get("/api/quiz/session/active");
    setActiveSession(sessionData.session);
  }

  const serverUrl = serverIPs[0] ? `http://${serverIPs[0]}:3000` : "";

  return (
    <div className="p-6">
      {/* Active Session Banner */}
      {activeSession && (
        <div className="bg-green-100 border-l-4 border-green-500 p-4 mb-6 rounded">
          <div className="flex justify-between items-center">
            <div>
              <h3 className="font-bold text-green-800">
                🔴 Live Session Active
              </h3>
              <p className="text-green-700">
                {activeSession.title} - Code:{" "}
                <span className="font-mono font-bold">
                  {activeSession.code}
                </span>
              </p>
            </div>
            <Link
              to={`/monitor/${activeSession.id}`}
              className="bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700"
            >
              View Live Monitor
            </Link>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Server Status */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <span
              className={`w-3 h-3 rounded-full ${
                serverStatus.running ? "bg-green-500" : "bg-red-500"
              }`}
            ></span>
            Server Status
          </h2>

          {serverStatus.running ? (
            <>
              <p className="text-green-600 mb-4">✅ Server is running</p>
              <div className="mb-4">
                <p className="text-sm text-gray-500 mb-1">
                  Students can connect at:
                </p>
                {serverIPs.map((ip, i) => (
                  <p key={i} className="font-mono text-lg">
                    {ip}:3000
                  </p>
                ))}
              </div>
              {serverUrl && (
                <div className="flex justify-center">
                  <QRCode value={serverUrl} size={150} />
                </div>
              )}
            </>
          ) : (
            <>
              <p className="text-red-600 mb-4">❌ Server is not running</p>
              <button
                onClick={() => window.electronAPI?.restartServer()}
                className="w-full bg-blue-600 text-white py-2 rounded"
              >
                Start Server
              </button>
            </>
          )}
        </div>

        {/* Quick Actions */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-lg font-semibold mb-4">Quick Actions</h2>
          <div className="space-y-3">
            <Link
              to="/quiz/new"
              className="block w-full bg-indigo-600 text-white text-center py-3 rounded hover:bg-indigo-700"
            >
              ➕ Create New Quiz
            </Link>
            <Link
              to="/import"
              className="block w-full bg-green-600 text-white text-center py-3 rounded hover:bg-green-700"
            >
              📥 Import Questions
            </Link>
            <Link
              to="/students"
              className="block w-full bg-gray-600 text-white text-center py-3 rounded hover:bg-gray-700"
            >
              👥 Manage Students
            </Link>
          </div>
        </div>

        {/* Stats */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-lg font-semibold mb-4">Statistics</h2>
          <div className="space-y-4">
            <div className="flex justify-between">
              <span className="text-gray-600">Total Quizzes</span>
              <span className="font-bold">{quizzes.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Total Students</span>
              <span className="font-bold">--</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Sessions Today</span>
              <span className="font-bold">--</span>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Quizzes */}
      <div className="mt-6 bg-white rounded-lg shadow">
        <div className="p-4 border-b flex justify-between items-center">
          <h2 className="text-lg font-semibold">Recent Quizzes</h2>
          <Link to="/quizzes" className="text-indigo-600 hover:underline">
            View All →
          </Link>
        </div>
        <div className="divide-y">
          {quizzes.slice(0, 5).map((quiz) => (
            <div
              key={quiz.id}
              className="p-4 flex justify-between items-center"
            >
              <div>
                <h3 className="font-medium">{quiz.title}</h3>
                <p className="text-sm text-gray-500">
                  {quiz.questionCount} questions • Last used:{" "}
                  {quiz.lastUsed || "Never"}
                </p>
              </div>
              <div className="flex gap-2">
                <Link
                  to={`/quiz/${quiz.id}/edit`}
                  className="px-3 py-1 bg-gray-100 rounded hover:bg-gray-200"
                >
                  Edit
                </Link>
                <Link
                  to={`/quiz/${quiz.id}/start`}
                  className="px-3 py-1 bg-indigo-600 text-white rounded hover:bg-indigo-700"
                >
                  Start
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
```

---

#### Step 19: Create Quiz Editor

**Goal:** Create and edit quizzes with questions.

**File:** `packages/teacher-app/renderer/src/pages/QuizEditor.jsx`

**Features to Implement:**

1. **Quiz metadata form:**

   - Title, description
   - Time limit settings
   - Passing score
   - Shuffle questions toggle

2. **Question list:**

   - Drag-to-reorder with react-beautiful-dnd
   - Inline edit/delete
   - Question type icons

3. **Question form modal:**

   - Question text (rich text optional)
   - Type selector (MC/TF/Short)
   - Options for multiple choice
   - Correct answer selector
   - Time limit per question
   - Points

4. **Import section:**
   - File upload dropzone
   - Preview imported questions
   - Confirm import

**Key Code:**

```jsx
// packages/teacher-app/renderer/src/pages/QuizEditor.jsx
import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { DragDropContext, Droppable, Draggable } from "react-beautiful-dnd";
import api from "../services/api";
import QuestionForm from "../components/QuestionForm";
import ImportModal from "../components/ImportModal";

export default function QuizEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isNew = !id || id === "new";

  const [quiz, setQuiz] = useState({
    title: "",
    description: "",
    settings: {
      timeLimit: null,
      shuffleQuestions: true,
      showResults: true,
      passingScore: 60,
    },
  });
  const [questions, setQuestions] = useState([]);
  const [showQuestionForm, setShowQuestionForm] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isNew) {
      loadQuiz();
    }
  }, [id]);

  async function loadQuiz() {
    const { data } = await api.get(`/api/quiz/${id}`);
    setQuiz(data.quiz);
    setQuestions(data.questions || []);
  }

  async function saveQuiz() {
    setSaving(true);
    try {
      if (isNew) {
        const { data } = await api.post("/api/quiz", quiz);
        navigate(`/quiz/${data.id}/edit`);
      } else {
        await api.put(`/api/quiz/${id}`, quiz);
      }
    } finally {
      setSaving(false);
    }
  }

  async function addQuestion(questionData) {
    const { data } = await api.post(`/api/quiz/${id}/questions`, questionData);
    setQuestions([...questions, data.question]);
    setShowQuestionForm(false);
  }

  async function updateQuestion(questionData) {
    await api.put(
      `/api/quiz/${id}/questions/${editingQuestion.id}`,
      questionData
    );
    setQuestions(
      questions.map((q) =>
        q.id === editingQuestion.id ? { ...q, ...questionData } : q
      )
    );
    setEditingQuestion(null);
    setShowQuestionForm(false);
  }

  async function deleteQuestion(questionId) {
    if (!confirm("Delete this question?")) return;
    await api.delete(`/api/quiz/${id}/questions/${questionId}`);
    setQuestions(questions.filter((q) => q.id !== questionId));
  }

  async function handleDragEnd(result) {
    if (!result.destination) return;

    const items = Array.from(questions);
    const [reordered] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, reordered);

    setQuestions(items);

    // Save new order
    await api.put(`/api/quiz/${id}/questions/reorder`, {
      order: items.map((q) => q.id),
    });
  }

  async function handleImport(importedQuestions) {
    const { data } = await api.post(`/api/quiz/${id}/questions/import`, {
      questions: importedQuestions,
    });
    setQuestions([...questions, ...data.questions]);
    setShowImport(false);
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">
          {isNew ? "Create New Quiz" : "Edit Quiz"}
        </h1>
        <div className="flex gap-2">
          <button
            onClick={() => navigate(-1)}
            className="px-4 py-2 border rounded"
          >
            Cancel
          </button>
          <button
            onClick={saveQuiz}
            disabled={saving}
            className="px-4 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Quiz"}
          </button>
        </div>
      </div>

      {/* Quiz Details */}
      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <h2 className="text-lg font-semibold mb-4">Quiz Details</h2>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Title</label>
            <input
              type="text"
              value={quiz.title}
              onChange={(e) => setQuiz({ ...quiz, title: e.target.value })}
              className="w-full p-2 border rounded"
              placeholder="Enter quiz title"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              Description
            </label>
            <textarea
              value={quiz.description}
              onChange={(e) =>
                setQuiz({ ...quiz, description: e.target.value })
              }
              className="w-full p-2 border rounded"
              rows={3}
              placeholder="Optional description"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">
                Time Limit (minutes)
              </label>
              <input
                type="number"
                value={quiz.settings.timeLimit || ""}
                onChange={(e) =>
                  setQuiz({
                    ...quiz,
                    settings: {
                      ...quiz.settings,
                      timeLimit: e.target.value
                        ? parseInt(e.target.value)
                        : null,
                    },
                  })
                }
                className="w-full p-2 border rounded"
                placeholder="No limit"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Passing Score (%)
              </label>
              <input
                type="number"
                value={quiz.settings.passingScore}
                onChange={(e) =>
                  setQuiz({
                    ...quiz,
                    settings: {
                      ...quiz.settings,
                      passingScore: parseInt(e.target.value),
                    },
                  })
                }
                className="w-full p-2 border rounded"
              />
            </div>
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={quiz.settings.shuffleQuestions}
              onChange={(e) =>
                setQuiz({
                  ...quiz,
                  settings: {
                    ...quiz.settings,
                    shuffleQuestions: e.target.checked,
                  },
                })
              }
            />
            Shuffle questions for each student
          </label>
        </div>
      </div>

      {/* Questions */}
      {!isNew && (
        <div className="bg-white rounded-lg shadow">
          <div className="p-4 border-b flex justify-between items-center">
            <h2 className="text-lg font-semibold">
              Questions ({questions.length})
            </h2>
            <div className="flex gap-2">
              <button
                onClick={() => setShowImport(true)}
                className="px-3 py-1 border rounded hover:bg-gray-50"
              >
                📥 Import
              </button>
              <button
                onClick={() => {
                  setEditingQuestion(null);
                  setShowQuestionForm(true);
                }}
                className="px-3 py-1 bg-indigo-600 text-white rounded hover:bg-indigo-700"
              >
                ➕ Add Question
              </button>
            </div>
          </div>

          <DragDropContext onDragEnd={handleDragEnd}>
            <Droppable droppableId="questions">
              {(provided) => (
                <div {...provided.droppableProps} ref={provided.innerRef}>
                  {questions.map((question, index) => (
                    <Draggable
                      key={question.id}
                      draggableId={String(question.id)}
                      index={index}
                    >
                      {(provided, snapshot) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.draggableProps}
                          className={`p-4 border-b flex items-center gap-4 ${
                            snapshot.isDragging ? "bg-blue-50" : ""
                          }`}
                        >
                          <div
                            {...provided.dragHandleProps}
                            className="cursor-grab"
                          >
                            ⋮⋮
                          </div>
                          <div className="flex-1">
                            <p className="font-medium">
                              {question.question_text}
                            </p>
                            <p className="text-sm text-gray-500">
                              {question.question_type} • {question.points} pts
                              {question.time_limit &&
                                ` • ${question.time_limit}s`}
                            </p>
                          </div>
                          <div className="flex gap-2">
                            <button
                              onClick={() => {
                                setEditingQuestion(question);
                                setShowQuestionForm(true);
                              }}
                              className="text-blue-600 hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => deleteQuestion(question.id)}
                              className="text-red-600 hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </Draggable>
                  ))}
                  {provided.placeholder}
                </div>
              )}
            </Droppable>
          </DragDropContext>

          {questions.length === 0 && (
            <div className="p-8 text-center text-gray-500">
              No questions yet. Add questions or import from a file.
            </div>
          )}
        </div>
      )}

      {/* Question Form Modal */}
      {showQuestionForm && (
        <QuestionForm
          question={editingQuestion}
          onSave={editingQuestion ? updateQuestion : addQuestion}
          onClose={() => {
            setShowQuestionForm(false);
            setEditingQuestion(null);
          }}
        />
      )}

      {/* Import Modal */}
      {showImport && (
        <ImportModal
          onImport={handleImport}
          onClose={() => setShowImport(false)}
        />
      )}
    </div>
  );
}
```

---

#### Step 20: Create Live Quiz Monitor

**Goal:** Real-time view of student progress during quiz.

**File:** `packages/teacher-app/renderer/src/pages/LiveMonitor.jsx`

**Features to Implement:**

1. **Session header:**

   - Quiz title, session code
   - Timer (if timed)
   - Student count

2. **Control buttons:**

   - Start (if waiting)
   - Pause/Resume
   - End Quiz
   - Extend Time (+5, +10 min)

3. **Student list table:**

   - Name, status (active/paused/finished/disconnected)
   - Current question number
   - Progress bar
   - Answer count
   - Last activity
   - Kick button

4. **Live statistics:**
   - Completion chart
   - Per-question response counts
   - Average progress

**Key Code:**

```jsx
// packages/teacher-app/renderer/src/pages/LiveMonitor.jsx
import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { io } from "socket.io-client";

export default function LiveMonitor() {
  const { sessionId } = useParams();
  const navigate = useNavigate();

  const [session, setSession] = useState(null);
  const [stats, setStats] = useState(null);
  const [socket, setSocket] = useState(null);

  useEffect(() => {
    loadSession();
    connectSocket();

    return () => socket?.disconnect();
  }, [sessionId]);

  async function loadSession() {
    const { data } = await api.get(`/api/quiz/session/${sessionId}`);
    setSession(data.session);
  }

  function connectSocket() {
    const newSocket = io({
      auth: { token: localStorage.getItem("teacherToken") },
    });

    newSocket.on("connect", () => {
      newSocket.emit("teacher:subscribe-stats", { sessionId });
    });

    newSocket.on("stats:update", (data) => {
      setStats(data);
    });

    newSocket.on("student:joined", (data) => {
      // Handle new student
    });

    newSocket.on("student:finished", (data) => {
      // Handle student completion
    });

    setSocket(newSocket);
  }

  function handleStartQuiz() {
    socket?.emit("teacher:start-quiz", { sessionId });
  }

  function handlePauseQuiz() {
    socket?.emit("teacher:pause-quiz", { sessionId });
  }

  function handleResumeQuiz() {
    socket?.emit("teacher:resume-quiz", { sessionId });
  }

  function handleEndQuiz() {
    if (!confirm("End the quiz for all students?")) return;
    socket?.emit("teacher:end-quiz", { sessionId });
    navigate(`/results/${sessionId}`);
  }

  function handleKickStudent(studentId, studentName) {
    if (!confirm(`Remove ${studentName} from the quiz?`)) return;
    socket?.emit("teacher:kick-student", {
      sessionId,
      studentId,
      reason: "Removed by teacher",
    });
  }

  function handleExtendTime(minutes) {
    socket?.emit("teacher:extend-time", { sessionId, minutes });
  }

  if (!session) return <div>Loading...</div>;

  return (
    <div className="p-6">
      {/* Header */}
      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-2xl font-bold">{session.title}</h1>
            <p className="text-gray-500">
              Session Code:{" "}
              <span className="font-mono text-xl font-bold">
                {session.code}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`px-3 py-1 rounded-full text-sm ${
                session.status === "active"
                  ? "bg-green-100 text-green-800"
                  : session.status === "paused"
                  ? "bg-yellow-100 text-yellow-800"
                  : "bg-gray-100 text-gray-800"
              }`}
            >
              {session.status.toUpperCase()}
            </span>
          </div>
        </div>

        {/* Controls */}
        <div className="mt-4 flex gap-2 flex-wrap">
          {session.status === "waiting" && (
            <button
              onClick={handleStartQuiz}
              className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700"
            >
              ▶️ Start Quiz
            </button>
          )}

          {session.status === "active" && (
            <button
              onClick={handlePauseQuiz}
              className="px-4 py-2 bg-yellow-600 text-white rounded hover:bg-yellow-700"
            >
              ⏸️ Pause
            </button>
          )}

          {session.status === "paused" && (
            <button
              onClick={handleResumeQuiz}
              className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700"
            >
              ▶️ Resume
            </button>
          )}

          <button
            onClick={handleEndQuiz}
            className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700"
          >
            🛑 End Quiz
          </button>

          <div className="border-l pl-2 ml-2 flex gap-2">
            <button
              onClick={() => handleExtendTime(5)}
              className="px-3 py-2 border rounded hover:bg-gray-50"
            >
              +5 min
            </button>
            <button
              onClick={() => handleExtendTime(10)}
              className="px-3 py-2 border rounded hover:bg-gray-50"
            >
              +10 min
            </button>
          </div>
        </div>
      </div>

      {/* Stats Overview */}
      {stats && (
        <div className="grid grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-lg shadow p-4 text-center">
            <div className="text-3xl font-bold text-blue-600">
              {stats.totalStudents}
            </div>
            <div className="text-gray-500">Total Students</div>
          </div>
          <div className="bg-white rounded-lg shadow p-4 text-center">
            <div className="text-3xl font-bold text-green-600">
              {stats.activeStudents}
            </div>
            <div className="text-gray-500">Active</div>
          </div>
          <div className="bg-white rounded-lg shadow p-4 text-center">
            <div className="text-3xl font-bold text-purple-600">
              {stats.completedStudents}
            </div>
            <div className="text-gray-500">Completed</div>
          </div>
          <div className="bg-white rounded-lg shadow p-4 text-center">
            <div className="text-3xl font-bold text-red-600">
              {stats.disconnectedStudents}
            </div>
            <div className="text-gray-500">Disconnected</div>
          </div>
        </div>
      )}

      {/* Student List */}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left">Student</th>
              <th className="px-4 py-3 text-left">Status</th>
              <th className="px-4 py-3 text-left">Progress</th>
              <th className="px-4 py-3 text-left">Answered</th>
              <th className="px-4 py-3 text-left">Last Activity</th>
              <th className="px-4 py-3 text-left">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {stats?.students.map((student) => (
              <tr
                key={student.id}
                className={student.status === "disconnected" ? "bg-red-50" : ""}
              >
                <td className="px-4 py-3 font-medium">{student.name}</td>
                <td className="px-4 py-3">
                  <span
                    className={`px-2 py-1 rounded text-xs ${
                      student.status === "active"
                        ? "bg-green-100 text-green-800"
                        : student.status === "completed"
                        ? "bg-purple-100 text-purple-800"
                        : student.status === "disconnected"
                        ? "bg-red-100 text-red-800"
                        : "bg-gray-100 text-gray-800"
                    }`}
                  >
                    {student.status}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <div className="w-24 h-2 bg-gray-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-indigo-600"
                        style={{ width: `${student.progress}%` }}
                      />
                    </div>
                    <span className="text-sm text-gray-500">
                      {student.currentQuestion}/{student.totalQuestions}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3">{student.answeredCount}</td>
                <td className="px-4 py-3 text-sm text-gray-500">
                  {new Date(student.lastActivity).toLocaleTimeString()}
                </td>
                <td className="px-4 py-3">
                  {student.status !== "completed" &&
                    student.status !== "kicked" && (
                      <button
                        onClick={() =>
                          handleKickStudent(student.id, student.name)
                        }
                        className="text-red-600 hover:underline text-sm"
                      >
                        Kick
                      </button>
                    )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {(!stats || stats.students.length === 0) && (
          <div className="p-8 text-center text-gray-500">
            Waiting for students to join...
          </div>
        )}
      </div>
    </div>
  );
}
```

---

#### Step 21: Implement Student Management

**Goal:** Manage student accounts and history.

**File:** `packages/teacher-app/renderer/src/pages/Students.jsx`

**Features to Implement:**

1. **Student list table:**

   - Name, email
   - Quiz count, average score
   - Last active date
   - Actions (view history, reset password, delete)

2. **Add student form:**

   - Manual entry
   - Bulk import from CSV

3. **Student detail modal:**

   - Quiz history
   - Score trends
   - Individual results

4. **Bulk actions:**
   - Select multiple students
   - Reset passwords
   - Delete accounts

**Key Code:**

```jsx
// packages/teacher-app/renderer/src/pages/Students.jsx
import { useState, useEffect } from "react";
import api from "../services/api";

export default function Students() {
  const [students, setStudents] = useState([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [search, setSearch] = useState("");

  useEffect(() => {
    loadStudents();
  }, []);

  async function loadStudents() {
    const { data } = await api.get("/api/students");
    setStudents(data.students);
  }

  async function addStudent(studentData) {
    await api.post("/api/students", studentData);
    loadStudents();
    setShowAddForm(false);
  }

  async function resetPassword(studentId) {
    const newPassword = prompt("Enter new password:");
    if (!newPassword) return;
    await api.put(`/api/students/${studentId}/password`, {
      password: newPassword,
    });
    alert("Password updated");
  }

  async function deleteStudent(studentId) {
    if (!confirm("Delete this student?")) return;
    await api.delete(`/api/students/${studentId}`);
    loadStudents();
  }

  async function bulkDelete() {
    if (!confirm(`Delete ${selectedIds.length} students?`)) return;
    await api.post("/api/students/bulk-delete", { ids: selectedIds });
    setSelectedIds([]);
    loadStudents();
  }

  const filteredStudents = students.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.email.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Student Management</h1>
        <div className="flex gap-2">
          {selectedIds.length > 0 && (
            <button
              onClick={bulkDelete}
              className="px-4 py-2 bg-red-600 text-white rounded"
            >
              Delete Selected ({selectedIds.length})
            </button>
          )}
          <button
            onClick={() => setShowAddForm(true)}
            className="px-4 py-2 bg-indigo-600 text-white rounded"
          >
            ➕ Add Student
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="mb-4">
        <input
          type="text"
          placeholder="Search students..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full max-w-md p-2 border rounded"
        />
      </div>

      {/* Student Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left">
                <input
                  type="checkbox"
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedIds(students.map((s) => s.id));
                    } else {
                      setSelectedIds([]);
                    }
                  }}
                />
              </th>
              <th className="px-4 py-3 text-left">Name</th>
              <th className="px-4 py-3 text-left">Email</th>
              <th className="px-4 py-3 text-left">Quizzes</th>
              <th className="px-4 py-3 text-left">Avg Score</th>
              <th className="px-4 py-3 text-left">Last Active</th>
              <th className="px-4 py-3 text-left">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {filteredStudents.map((student) => (
              <tr key={student.id}>
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(student.id)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds([...selectedIds, student.id]);
                      } else {
                        setSelectedIds(
                          selectedIds.filter((id) => id !== student.id)
                        );
                      }
                    }}
                  />
                </td>
                <td className="px-4 py-3 font-medium">{student.name}</td>
                <td className="px-4 py-3">{student.email}</td>
                <td className="px-4 py-3">{student.quizCount}</td>
                <td className="px-4 py-3">
                  {student.avgScore ? `${student.avgScore}%` : "-"}
                </td>
                <td className="px-4 py-3 text-sm text-gray-500">
                  {student.lastActive
                    ? new Date(student.lastActive).toLocaleDateString()
                    : "Never"}
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => setSelectedStudent(student)}
                    className="text-blue-600 hover:underline mr-2"
                  >
                    View
                  </button>
                  <button
                    onClick={() => resetPassword(student.id)}
                    className="text-yellow-600 hover:underline mr-2"
                  >
                    Reset PW
                  </button>
                  <button
                    onClick={() => deleteStudent(student.id)}
                    className="text-red-600 hover:underline"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add Student Modal */}
      {showAddForm && (
        <AddStudentModal
          onAdd={addStudent}
          onClose={() => setShowAddForm(false)}
        />
      )}

      {/* Student Detail Modal */}
      {selectedStudent && (
        <StudentDetailModal
          student={selectedStudent}
          onClose={() => setSelectedStudent(null)}
        />
      )}
    </div>
  );
}
```

---

#### Step 22: Create Results & Analytics Page

**Goal:** View and export quiz results.

**File:** `packages/teacher-app/renderer/src/pages/Results.jsx`

**Features to Implement:**

1. **Session selector:**

   - List past sessions
   - Filter by quiz, date

2. **Results summary:**

   - Average score, pass rate
   - Score distribution chart
   - Time taken distribution

3. **Detailed results table:**

   - Student, score, percentage
   - Time taken
   - Per-question breakdown on expand

4. **Export options:**
   - Export as CSV
   - Export as PDF report
   - Print-friendly view

**Key Code:**

````jsx
// packages/teacher-app/renderer/src/pages/Results.jsx
import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import api from '../services/api';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';

export default function Results() {
  const { sessionId } = useParams();
  const [sessions, setSessions] = useState([]);
  const [selectedSession, setSelectedSession] = useState(sessionId || null);
  const [results, setResults] = useState(null);
  const [expandedStudent, setExpandedStudent] = useState(null);

  useEffect(() => {
    loadSessions();
  }, []);

  useEffect(() => {
    if (selectedSession) {
      loadResults(selectedSession);
    }
  }, [selectedSession]);

  async function loadSessions() {
    const { data } = await api.get('/api/results/sessions');
    setSessions(data.sessions);
    if (!selectedSession && data.sessions.length > 0) {
      setSelectedSession(data.sessions[0].id);
    }
  }

  async function loadResults(sid) {
    const { data } = await api.get(`/api/results/${sid}`);
    setResults(data);
  }

  async function exportCSV() {
    const { data } = await api.get(`/api/results/${selectedSession}/export?format=csv`, {
      responseType: 'blob'
    });
    const url = window.URL.createObjectURL(new Blob([data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `results-${selectedSession}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  if (!results) return <div className="p-6">Loading...</div>;

  const scoreDistribution = [
    { range: '0-20%', count: results.students.filter(s => s.percentage <= 20).length },
    { range: '21-40%', count: results.students.filter(s => s.percentage > 20 && s.percentage <= 40).length },
    { range: '41-60%', count: results.students.filter(s => s.percentage > 40 && s.percentage <= 60).length },
    { range: '61-80%', count: results.students.filter(s => s.percentage > 60 && s.percentage <= 80).length },
    { range: '81-100%', count: results.students.filter(s => s.percentage > 80).length },
  ];

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Quiz Results</h1>
        <div className="flex gap-2">
          <select
            value={selectedSession || ''}
            onChange={(e) => setSelectedSession(e.target.value)}
            className="p-2 border rounded"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.quizTitle} - {new Date(s.endedAt).toLocaleDateString()}
              </option>
            ))}
          </select>
          <button
            onClick={exportCSV}
            className="px-4 py-2 bg-green-600 text-white rounded"
          >
            📥 Export CSV
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <div className="bg-white rounded-lg shadow p-4">
          <div className="text-3xl font-bold text-blue-600">
            {results.summary.totalStudents}
          </div>
          <div className="text-gray-500">Total Students</div>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <div className="text-3xl font-bold text-green-600">
            {results.summary.avgScore.toFixed(1)}%
          </div>
          <div className="text-gray-500">Average Score</div>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <div className="text-3xl font-bold text-purple-600">
            {results.summary.passRate.toFixed(1)}%
          </div>
          <div className="text-gray-500">Pass Rate</div>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <div className="text-3xl font-bold text-orange-600">
            {Math.floor(results.summary.avgTime / 60)}m
          </div>
          <div className="text-gray-500">Avg Time</div>
        </div>
      </div>

      {/* Score Distribution Chart */}
      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <h2 className="text-lg font-semibold mb-4">Score Distribution</h2>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={scoreDistribution}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="range" />
            <YAxis />
            <Tooltip />
            <Bar dataKey="count" fill="#4f46e5" />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Results Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left">Rank</th>
              <th className="px-4 py-3 text-left">Student</th>
              <th className="px-4 py-3 text-left">Score</th>
              <th className="px-4 py-3 text-left">Percentage</th>
              <th className="px-4 py-3 text-left">Status</th>
              <th className="px-4 py-3 text-left">Time</th>
              <th className="px-4 py-3 text-left">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {results.students
              .sort((a, b) => b.percentage - a.percentage)
              .map((student, idx) => (
                <>
                  <tr key={student.id}>
                    <td className="px-4 py-3">{idx + 1}</td>
                    <td className="px-4 py-3 font-medium">{student.name}</td>
                    <td className="px-4 py-3">{student.score}/{student.maxScore}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-20 h-2 bg-gray-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${student.percentage >= 60 ? 'bg-green-500' : 'bg-red-500'}`}
                            style={{ width: `${student.percentage}%` }}
                          />
                        </div>
                        {student.percentage}%
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded text-xs ${
                        student.passed ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                      }`}>
                        {student.passed ? 'Passed' : 'Failed'}
                      </span>
                    </td>
                    <td className="px-4 py-3">{Math.floor(student.timeTaken / 60)}m {student.timeTaken % 60}s</td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setExpandedStudent(
                          expandedStudent === student.id ? null : student.id
                        )}
                        className="text-blue-600 hover:underline"
                      >
                        {expandedStudent === student.id ? 'Hide' : 'Show'}
                      </button>
                    </td>
                  </tr>
                  {expandedStudent === student.id && (
                    <tr>
                      <td colSpan={7} className="px-4 py-3 bg-gray-50">
                        <div className="grid grid-cols-5 gap-2">
                          {student.answers.map((answer, qIdx) => (
                            <div
                              key={qIdx}
                              className={`p-2 rounded text-center ${
                                answer.correct ? 'bg-green-100' : 'bg-red-100'
                              }`}
                            >
                              Q{qIdx + 1}: {answer.correct ? '✓' : '✗'}
                            </div>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

---

### Phase 6: Testing & Deployment (Steps 23-25)

#### Step 23: Critical Path Testing

**Goal:** Ensure the system survives all failure scenarios.

**Detailed Test Scenarios:**

**Test 1: Power Failure Recovery (CRITICAL)**

```
Setup:
1. Start quiz session with 3 students
2. Each student logs in and joins session

Execute:
3. Student A answers questions 1, 2, 3
4. Student B answers questions 1, 2
5. Student C answers questions 1, 2, 3, 4

Simulate Crash:
6. Kill server process (CTRL+C or task manager)
7. Do NOT close student browsers

Recovery:
8. Restart server
9. Each student refreshes page and logs back in
10. Each student enters same session code

Verify:
✅ Student A sees questions 1, 2, 3 answered (same answers)
✅ Student B sees questions 1, 2 answered
✅ Student C sees questions 1, 2, 3, 4 answered
✅ Question ORDER is identical for each student
✅ Teacher sees all students with correct progress
✅ Students can continue and finish quiz
```

**Test 2: Client Network Disconnection**

```
Setup:
1. Student joins active quiz
2. Student answers 2 questions normally

Execute:
3. Disable student's WiFi/network
4. Answer 3 more questions (UI shows "Offline" indicator)
5. Note the pending indicator showing 3 queued

Recovery:
6. Re-enable network

Verify:
✅ Connection status changes to "Connected"
✅ "Syncing..." appears briefly
✅ All 5 answers appear on teacher's monitor
✅ No duplicate submissions
✅ Student can continue normally
```

**Test 3: Concurrent Load Test**

```
Setup:
1. Create quiz with 20 questions
2. Prepare script to simulate 30 students

Execute:
3. All 30 students join within 10 seconds
4. Teacher starts quiz
5. All students answer all questions rapidly (simulate fast clicking)
6. Monitor server CPU and memory

Verify:
✅ No 500 errors in server logs
✅ All 30 students receive final scores
✅ No missing answers
✅ No duplicate answers
✅ SQLite database under 50MB
✅ Server memory under 200MB
```

**Test 4: Question Order Consistency**

```
Setup:
1. Create quiz with "shuffle questions" enabled
2. Student joins and notes question order (Q5, Q2, Q8, Q1...)

Execute:
3. Student answers first 3 questions
4. Student closes browser tab
5. Student reopens browser and logs in again
6. Student rejoins same session

Verify:
✅ Question order is IDENTICAL (Q5, Q2, Q8, Q1...)
✅ Previous 3 answers are preserved
✅ Current position is at question 4
```

**Test 5: Timer Synchronization**

```
Setup:
1. Create quiz with 10-minute time limit
2. 5 students join the session

Execute:
3. Teacher starts quiz at exactly XX:00:00
4. Check each student's timer display at XX:05:00

Verify:
✅ All students show ~5:00 remaining (±2 seconds)
✅ If teacher pauses, all timers pause
✅ If teacher resumes, all timers resume with same remaining
✅ Quiz auto-submits when timer reaches 0
```

**Test 6: Kick Student Functionality**

```
Setup:
1. Session with 3 students actively taking quiz

Execute:
3. Teacher clicks "Kick" on Student B
4. Confirm the action

Verify:
✅ Student B sees "You have been removed" message
✅ Student B cannot rejoin with same code
✅ Student B's partial results are saved
✅ Students A and C are unaffected
✅ Teacher sees Student B as "Kicked" status
```

**Automated Test Script:**

```javascript
// packages/server/tests/critical-paths.test.js
const { describe, it, expect, beforeEach, afterEach } = require('@jest/globals');
const { getDatabase, closeDatabase } = require('../src/db');
const stateManager = require('../src/services/state-manager');

describe('Critical Path Tests', () => {
  beforeEach(() => {
    // Setup fresh database
    getDatabase();
  });

  afterEach(() => {
    closeDatabase();
  });

  describe('State Recovery', () => {
    it('should recover student answers after server restart', async () => {
      // Create session and student
      const sessionId = createTestSession();
      const studentId = createTestStudent();

      // Submit answers
      await stateManager.submitAnswer(sessionId, studentId, 'q1', 'A');
      await stateManager.submitAnswer(sessionId, studentId, 'q2', 'B');
      await stateManager.submitAnswer(sessionId, studentId, 'q3', 'C');

      // Simulate restart by closing and reopening database
      closeDatabase();
      getDatabase();

      // Recovery should replay unprocessed events
      const recovered = await stateManager.recoverStudentState(sessionId, studentId);

      expect(recovered.answers).toEqual({
        q1: 'A',
        q2: 'B',
        q3: 'C'
      });
    });

    it('should maintain question order after recovery', async () => {
      const sessionId = createTestSession();
      const studentId = createTestStudent();

      // Get initial order
      const state1 = await stateManager.createStudentState(sessionId, studentId);
      const originalOrder = state1.question_order;

      // Simulate restart
      closeDatabase();
      getDatabase();

      // Recreate state (should use same seed)
      const state2 = await stateManager.createStudentState(sessionId, studentId);

      expect(state2.question_order).toEqual(originalOrder);
    });
  });

  describe('Event Logging', () => {
    it('should log events before state updates', async () => {
      const sessionId = createTestSession();
      const studentId = createTestStudent();

      await stateManager.submitAnswer(sessionId, studentId, 'q1', 'A');

      const db = getDatabase();
      const event = db.prepare(`
        SELECT * FROM event_log
        WHERE session_id = ? AND student_id = ? AND event_type = 'ANSWER_SUBMITTED'
      `).get(sessionId, studentId);

      expect(event).toBeTruthy();
      expect(JSON.parse(event.event_data).answer).toBe('A');
    });
  });
});
```

---

#### Step 24: Build and Package Electron App

**Goal:** Create distributable installer for teachers.

**File:** `packages/teacher-app/electron-builder.json`

**Detailed Configuration:**

```json
{
  "$schema": "https://raw.githubusercontent.com/electron-userland/electron-builder/master/packages/app-builder-lib/scheme.json",
  "appId": "com.nextquiz.teacher",
  "productName": "NextQuiz Teacher",
  "copyright": "Copyright © 2024",

  "directories": {
    "output": "dist",
    "buildResources": "assets"
  },

  "files": [
    "main.js",
    "preload.js",
    "renderer/dist/**/*",
    "!**/node_modules/*/{CHANGELOG.md,README.md,README,readme.md,readme}",
    "!**/node_modules/*/{test,__tests__,tests,powered-test,example,examples}",
    "!**/node_modules/.bin"
  ],

  "extraResources": [
    {
      "from": "../server",
      "to": "server",
      "filter": [
        "**/*",
        "!node_modules",
        "!tests",
        "!*.db"
      ]
    }
  ],

  "win": {
    "target": [
      {
        "target": "nsis",
        "arch": ["x64"]
      }
    ],
    "icon": "assets/icon.ico",
    "publisherName": "NextQuiz"
  },

  "nsis": {
    "oneClick": false,
    "allowToChangeInstallationDirectory": true,
    "createDesktopShortcut": true,
    "createStartMenuShortcut": true,
    "shortcutName": "NextQuiz Teacher",
    "installerIcon": "assets/icon.ico",
    "uninstallerIcon": "assets/icon.ico",
    "installerHeaderIcon": "assets/icon.ico",
    "license": "LICENSE.txt"
  },

  "mac": {
    "target": ["dmg"],
    "icon": "assets/icon.icns",
    "category": "public.app-category.education"
  },

  "linux": {
    "target": ["AppImage", "deb"],
    "icon": "assets/icons",
    "category": "Education"
  }
}
```

**Package.json Scripts:**

```json
{
  "scripts": {
    "start": "electron .",
    "dev": "concurrently \"npm run dev:renderer\" \"wait-on http://localhost:5173 && electron .\"",
    "dev:renderer": "cd renderer && npm run dev",
    "build:renderer": "cd renderer && npm run build",
    "build": "npm run build:renderer",
    "package": "npm run build && electron-builder",
    "package:win": "npm run build && electron-builder --win",
    "package:mac": "npm run build && electron-builder --mac",
    "package:linux": "npm run build && electron-builder --linux"
  }
}
```

**Build Steps:**

```bash
# 1. Install dependencies
cd packages/teacher-app
npm install

# 2. Install renderer dependencies
cd renderer
npm install
cd ..

# 3. Build React app
npm run build:renderer

# 4. Package for Windows
npm run package:win

# Output: dist/NextQuiz Teacher Setup 1.0.0.exe
```

**Code Signing (Optional but Recommended):**

```bash
# Windows: Use signtool or electron-builder's built-in signing
# Set environment variables:
export CSC_LINK=/path/to/certificate.p12
export CSC_KEY_PASSWORD=your-password

# Then build - it will sign automatically
npm run package:win
```

---

#### Step 25: Create Documentation

**Goal:** Comprehensive documentation for users and IT admins.

**File 1: `README.md`**

```markdown
# NextQuiz - Offline-First Quiz System

A LAN-based quiz application that **never loses student progress**, even during:
- 🔌 Power outages
- 📶 Network disconnections
- 💻 Browser crashes
- 🔄 Server restarts

## Quick Start (Teacher)

1. **Download** `NextQuiz-Teacher-Setup.exe` from releases
2. **Install** and launch the application
3. **Note the IP address** displayed (e.g., `192.168.1.100:3000`)
4. **Share this address** with students
5. **Create a quiz** and start a session

## Quick Start (Student)

1. **Open browser** (Chrome, Firefox, or Edge recommended)
2. **Go to** the IP address your teacher provided
3. **Register/Login** with email and password
4. **Enter session code** from teacher
5. **Take quiz** - your progress saves automatically!

## Features

### For Teachers
- ✅ Create quizzes with multiple choice, true/false, and short answer
- ✅ Import questions from CSV or Excel
- ✅ Set time limits per quiz or per question
- ✅ Live monitoring of student progress
- ✅ Pause/resume quiz for entire class
- ✅ Remove disruptive students
- ✅ Detailed results and analytics
- ✅ Export results to CSV

### For Students
- ✅ Works on any device with a browser
- ✅ Install as PWA on phone/tablet
- ✅ See progress saved indicator
- ✅ Works offline - syncs when back online
- ✅ Resume exactly where you left off after any interruption

## System Requirements

### Teacher Computer
- Windows 10/11, macOS 10.14+, or Linux
- 4GB RAM minimum
- Port 3000 available

### Student Devices
- Any device with a modern web browser
- Chrome 80+, Firefox 75+, Edge 80+, Safari 13+
- No installation required

### Network
- All devices on same local network (LAN)
- No internet required
- Teacher firewall must allow port 3000

## Support

- 📧 Email: support@nextquiz.example.com
- 📖 Documentation: See `/docs` folder
- 🐛 Issues: GitHub Issues

## License

MIT License - See LICENSE file
```

**File 2: `docs/SETUP.md`**

```markdown
# IT Administrator Setup Guide

## Network Configuration

### Firewall Rules
The teacher computer needs to accept incoming connections on port 3000.

**Windows Defender Firewall:**
```
netsh advfirewall firewall add rule name="NextQuiz" dir=in action=allow protocol=tcp localport=3000
```

**Linux (ufw):**
```
sudo ufw allow 3000/tcp
```

**macOS:**
```
# Usually prompts automatically, or:
sudo /usr/libexec/ApplicationFirewall/socketfilterfw --add /Applications/NextQuiz.app
```

### DHCP Reservation
For consistent IP addresses, reserve a static IP for the teacher's computer in your DHCP server.

### VLANs
If using VLANs, ensure teacher and student devices are on the same VLAN or have routing between them.

## Deployment

### Standalone Installation
1. Copy installer to teacher computer
2. Run as administrator
3. Allow firewall prompt
4. App installs to `C:\Program Files\NextQuiz Teacher\`

### Network Deployment (MDT/SCCM)
Silent install command:
```
NextQuiz-Teacher-Setup.exe /S /NCRC
```

### Data Location
- Database: `%APPDATA%\NextQuiz\quiz.db`
- Logs: `%APPDATA%\NextQuiz\logs\`
- Config: `%APPDATA%\NextQuiz\config.json`

## Backup

The SQLite database should be backed up regularly:
```bash
# Backup while running (uses checkpoint)
sqlite3 quiz.db ".backup backup.db"

# Or copy file when app is closed
copy "%APPDATA%\NextQuiz\quiz.db" "backup.db"
```

## Troubleshooting

### Students can't connect
1. Verify firewall allows port 3000
2. Check both devices on same subnet
3. Try pinging teacher IP from student device
4. Check antivirus isn't blocking

### Database locked error
1. Ensure only one instance of app is running
2. Check for zombie processes: `taskkill /f /im electron.exe`
3. If persists, app will auto-recover on restart

### Recovery after crash
The app automatically recovers all data. If issues persist:
1. Close the app
2. Backup `quiz.db`
3. Run: `sqlite3 quiz.db "PRAGMA integrity_check"`
4. Restart app
```

**File 3: `docs/TROUBLESHOOTING.md`**

```markdown
# Troubleshooting Guide

## Student Issues

### "Cannot connect to server"
**Cause:** Network connectivity issue

**Solutions:**
1. Verify the IP address is correct
2. Check you're on the same WiFi/network as the teacher
3. Try refreshing the page
4. Ask teacher to verify server is running

### "Session code invalid"
**Cause:** Incorrect code or session ended

**Solutions:**
1. Double-check the 6-character code
2. Ask teacher if session is still active
3. Make sure caps lock isn't affecting entry

### Progress not saving
**Cause:** Usually a display issue - data IS saved

**Solutions:**
1. Check for the "Saved" indicator after each answer
2. If offline, you'll see "Pending" - data will sync when online
3. Do NOT close the browser - just wait for reconnection

### Got kicked unexpectedly
**Cause:** Teacher removed you from session

**Solutions:**
1. Contact your teacher
2. You cannot rejoin the same session after being kicked

## Teacher Issues

### Server won't start
**Cause:** Port already in use

**Solutions:**
1. Check if another app is using port 3000
2. Restart the computer
3. Check Task Manager for running electron processes

### Students disconnecting frequently
**Cause:** Network instability

**Solutions:**
1. Check WiFi signal strength
2. Reduce distance to access point
3. Check for network congestion

### Cannot see student progress
**Cause:** WebSocket connection issue

**Solutions:**
1. Refresh the monitor page
2. Check student is still connected (green dot)
3. Verify session is in "active" state

### Results show incomplete data
**Cause:** Students may have been kicked or timed out

**Solutions:**
1. Check each student's status in results
2. Kicked/timed-out students still have partial data
3. Export results to see all recorded answers

## Data Recovery

### After power outage
1. Start the app normally
2. Check "Recovered X events" message in logs
3. All data should be intact

### Database corruption (rare)
If the app won't start after a crash:
1. Backup the database file
2. Try running: `sqlite3 quiz.db "PRAGMA integrity_check"`
3. If OK, restart app
4. If NOT OK, contact support with the backup

## Performance

### App running slowly
**Solutions:**
1. Close other applications
2. Check available RAM (need 2GB+ free)
3. Check database size (in settings)
4. Large databases can be archived

### Questions loading slowly
**Solutions:**
1. Reduce image sizes in questions
2. Limit quiz to 100 questions max
3. Check network speed

## Getting Help

If problems persist:
1. Check logs at: `%APPDATA%\NextQuiz\logs\`
2. Take screenshot of any error messages
3. Note the steps to reproduce the issue
4. Contact support with this information
```

---

## ⚠️ Critical Implementation Notes

### 1. Save-on-Write is Non-Negotiable (sql.js)

```javascript
// ALWAYS save database after every write operation
function run(sql, params = []) {
  db.run(sql, params);
  saveDatabase(); // Save to disk immediately!
}

function saveDatabase() {
  const data = db.export();
  fs.writeFileSync(dbPath, Buffer.from(data));
}
```

**Why:** sql.js runs in-memory. Without saving after each write, data is lost on crash.

### 2. Write-Ahead Pattern for All State Changes

```javascript
// WRONG ❌
function submitAnswer(data) {
  updateState(data); // If crash here, event lost
  logEvent(data);
}

// CORRECT ✅
function submitAnswer(data) {
  const eventId = logEvent(data); // Log FIRST
  updateState(data); // Then update
  markEventProcessed(eventId); // Then mark done
}
```

### 3. Client-First Storage

```javascript
// WRONG ❌
async function submitAnswer(answer) {
  await sendToServer(answer); // If offline, fails
  saveLocally(answer);
}

// CORRECT ✅
async function submitAnswer(answer) {
  await saveLocally(answer); // Save locally FIRST
  await addToPendingQueue(answer);
  trySync(); // Try to sync (will retry)
}
```

### 4. Seeded Random for Reproducibility

```javascript
// WRONG ❌
const shuffled = questions.sort(() => Math.random() - 0.5); // Different each time!

// CORRECT ✅
const rng = seedrandom(`${sessionId}-${studentId}`);
const shuffled = questions.sort(() => rng() - 0.5); // Same every time!
```

### 5. Server Timestamps Only

```javascript
// WRONG ❌
const timeRemaining = clientEndTime - Date.now(); // Client clock may be wrong

// CORRECT ✅
const timeRemaining = serverEndTime - serverNow; // Always use server time
```

---

## 🧪 Testing Scenarios

### Power Failure Recovery Test

```
1. Start quiz session with 3 students
2. Each student answers 5 questions
3. CTRL+C to kill server (simulate crash)
4. Restart server
5. Students refresh browser and login
6. VERIFY: All 5 answers are preserved for each student
7. VERIFY: Question order is identical
8. Students complete quiz normally
```

### Offline Mode Test

```
1. Student joins quiz and answers 2 questions
2. Unplug network cable (or disable WiFi)
3. Student answers 3 more questions (UI shows "Offline")
4. Plug network cable back in
5. VERIFY: "Syncing..." appears briefly
6. VERIFY: All 5 answers visible on teacher monitor
7. VERIFY: No duplicate answers
```

### Concurrent Load Test

```
1. Create quiz with 50 questions
2. Open 30 browser tabs (simulate 30 students)
3. All 30 students start answering simultaneously
4. VERIFY: Teacher monitor updates in real-time
5. VERIFY: No answers lost or duplicated
6. End quiz
7. VERIFY: All 30 students have complete results
```

---

## � Lab Deployment Checklist

### 🗓️ Day Before Lab (Preparation)

```
□ Build the teacher app installer
  cd packages/teacher-app
  npm run package:win

□ Copy installer to USB drive:
  - NextQuiz-Teacher-Setup.exe
  - Sample quiz CSV file (for testing)

□ Prepare student accounts (optional):
  - Create CSV with student emails
  - Or let students register on the spot

□ Charge laptop (backup if lab PC fails)
```

### 🏫 At the Lab (Setup - 15 minutes before class)

```
TEACHER PC SETUP (Your laptop or lab PC):
□ Step 1: Install NextQuiz Teacher app
          - Run NextQuiz-Teacher-Setup.exe
          - Allow firewall when prompted (IMPORTANT!)

□ Step 2: Launch the app
          - Double-click NextQuiz Teacher icon
          - Wait for "Server Running" indicator (green)

□ Step 3: Note the IP address shown
          - Example: 192.168.1.100:3000
          - Write this on the board for students

□ Step 4: Create/Import quiz
          - If new quiz: Create questions
          - If existing: Import from CSV/Excel

□ Step 5: Start a session
          - Click "Start Session"
          - Note the 6-character code (e.g., "ABC123")
          - Write code on board

VERIFY SERVER IS ACCESSIBLE:
□ Step 6: On a student PC, open browser
□ Step 7: Type http://[IP]:3000
□ Step 8: Should see NextQuiz login page
□ If NOT working:
  - Check Windows Firewall
  - Check both PCs on same network
  - Try: netsh advfirewall firewall add rule name="NextQuiz" dir=in action=allow protocol=tcp localport=3000
```

### 👨‍🎓 Student Instructions (Put on Board)

```
┌─────────────────────────────────────────────────────────────┐
│                    NEXTQUIZ INSTRUCTIONS                    │
│                                                             │
│  1. Open Chrome/Firefox/Edge                                │
│                                                             │
│  2. Go to: http://192.168.X.X:3000                         │
│            (replace with actual IP on board)                │
│                                                             │
│  3. Register with your email & password                     │
│     (or login if you already have account)                  │
│                                                             │
│  4. Enter Session Code: XXXXXX                              │
│                                                             │
│  5. Wait for teacher to start the quiz                      │
│                                                             │
│  ⚠️ DON'T WORRY: Your answers are saved automatically!     │
│     If anything crashes, just login again.                  │
└─────────────────────────────────────────────────────────────┘
```

### 🚨 Troubleshooting Quick Reference

| Problem | Solution |
|---------|----------|
| "Cannot connect to server" | Check firewall, verify IP address |
| "Session code invalid" | Verify code, check if session started |
| Student disconnected | Just refresh and login again |
| Server crashed | Restart app, all data is saved |
| Forgot to save quiz | Quiz auto-saves, no manual save needed |

### ✅ During Quiz (Teacher Checklist)

```
□ Monitor student progress on Live Monitor
□ Watch for disconnected students (red indicator)
□ Remind students they can refresh if stuck
□ Use "Pause" if needed for announcements
□ Use "Extend Time" if students need more time
□ Kick students only if necessary (cannot rejoin)
```

### 📊 After Quiz (Results)

```
□ Click "End Quiz" to finalize
□ View results on Results page
□ Export to CSV if needed
□ Show class statistics on projector
□ Individual scores visible to each student
```

### 💾 Backup (End of Day)

```
□ Export results as CSV
□ Database auto-saved at: %APPDATA%\NextQuiz\quiz.db
□ Copy database file to USB for backup (optional)
```

---

## �🚀 Deployment Guide

### Teacher Setup

1. **Download** `NextQuiz-Teacher-Setup.exe` from releases
2. **Run installer** (allow firewall access)
3. **Launch app** → Note the IP address shown
4. **Create quiz** or import questions
5. **Start session** → Share code with students

### Student Setup

1. **Open browser** (Chrome, Firefox, Edge)
2. **Navigate to** `http://[TEACHER-IP]:3000`
3. **Login** with provided credentials
4. **Enter** session code
5. **Wait** for teacher to start
6. **Answer** questions (progress auto-saved)

### Network Requirements

- All computers on same LAN subnet
- Teacher's firewall allows port 3000
- No internet required

---

## 📝 Quick Reference

### Start Development

```bash
cd NextQuiz
npm install
npm run dev
```

### Build for Production

```bash
npm run build
cd packages/teacher-app
npm run package:win
```

### CSV Template

```csv
question,type,option_a,option_b,option_c,option_d,correct_answer,time_limit,points
"Capital of France?",multiple_choice,"London","Paris","Berlin","Madrid","B",30,10
"2+2=5",true_false,"","","","","false",15,5
```

---

**End of Plan**
````
