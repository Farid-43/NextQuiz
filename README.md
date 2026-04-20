# � NextQuiz - LAN-Based Offline Quiz System

> **A crash-resilient, feature-complete quiz platform designed for school labs without internet connectivity**

[![Status: Feature Complete](https://img.shields.io/badge/Status-Feature%20Complete-brightgreen)](https://github.com)
[![Node.js](https://img.shields.io/badge/Node.js-v20%20LTS-brightgreen)](https://nodejs.org)
[![React](https://img.shields.io/badge/React-18-blue)](https://react.dev)
[![Electron](https://img.shields.io/badge/Electron-28-blue)](https://www.electronjs.org)

---

## 📋 Table of Contents

- [Overview](#overview)
- [Key Features](#-key-features)
- [Architecture](#-architecture)
- [Quick Start](#-quick-start)
- [Project Structure](#-project-structure)
- [Technology Stack](#-technology-stack)
- [Core Components](#-core-components)
- [Development Guide](#-development-guide)
- [Deployment](#-deployment)

---

## Overview

**NextQuiz** is a complete quiz management and administration system built for **school environments** where:

- ❌ Internet is unavailable or unreliable
- ⚡ Power outages can happen during exams
- 🔒 Student data must **NEVER** be lost
- 📱 30+ students take quizzes simultaneously
- 🖥️ Teacher needs a desktop app (not web-based)

### What Makes NextQuiz Different?

| Feature                   | Socrative   | Kahoot      | NextQuiz        |
| ------------------------- | ----------- | ----------- | --------------- |
| **Offline Support**       | ❌ No       | ❌ No       | ✅ Yes          |
| **Survives Power Outage** | ❌ No       | ❌ No       | ✅ Yes          |
| **LAN-Only Deployment**   | ❌ No       | ❌ No       | ✅ Yes          |
| **Desktop Teacher App**   | ❌ Web-only | ❌ Web-only | ✅ Electron     |
| **Crash Recovery**        | ❌ No       | ❌ No       | ✅ Event Replay |
| **CSV/Excel Import**      | Limited     | Limited     | ✅ Full         |
| **Student PWA**           | ✅ Yes      | ✅ Yes      | ✅ Yes          |
| **Real-time Updates**     | ✅ Yes      | ✅ Yes      | ✅ Yes          |

---

## ✨ Key Features

### Core Functionality

- ✅ **Quiz Management** - Create, edit, delete quizzes with unlimited questions
- ✅ **Question Types** - Multiple choice, True/False, Short answer
- ✅ **Image Support** - Add images to questions (validation, magic bytes check)
- ✅ **CSV/Excel Import** - Bulk import questions from Excel or CSV files
- ✅ **Session Management** - Start/pause/end quiz sessions with 6-char session codes
- ✅ **Student Management** - Add, remove, track students with bulk operations

### Real-time Features

- ✅ **Live Monitoring** - Watch students' progress in real-time on teacher dashboard
- ✅ **Socket.io Broadcasting** - Instant updates to all connected clients
- ✅ **Answer Confirmation** - Callback-based delivery confirmation for answers
- ✅ **Live Results** - See scores and completion status as they finish

### Reliability & Offline

- ✅ **Crash Recovery** - Write-ahead logging (event replay) for zero data loss
- ✅ **Offline Mode** - Students can take quizzes on LAN without internet
- ✅ **Service Worker** - PWA app shell caching for fast startup
- ✅ **IndexedDB** - Client-side data persistence for offline access
- ✅ **Auto-sync** - Pending answers sync when connection returns
- ✅ **Seeded Random** - Question order is deterministic (same per student per session)

### Teacher Desktop App

- ✅ **Electron App** - Single .exe installer, zero dependencies
- ✅ **Embedded Server** - Node.js server runs inside Electron process
- ✅ **Quiz Editor** - Drag-drop reorder, inline editing, image upload
- ✅ **Dashboard** - Sessions list, student management, quick stats
- ✅ **Live Monitor** - Real-time student progress tracking per question
- ✅ **Results & Analytics** - Score breakdown, pass/fail analysis, manual grading
- ✅ **Auto-restart** - Server crashes are automatically detected and restarted

### Security

- ✅ **Password Hashing** - Bcryptjs with 10 salt rounds
- ✅ **Role-based Access** - Students see only their own answers
- ✅ **Token Authentication** - Socket.io and REST API token verification
- ✅ **Image Validation** - Magic bytes verification, MIME type checking, dimension limits

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                    NEXTQUIZ SYSTEM ARCHITECTURE                     │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  TEACHER'S COMPUTER (Server)                                       │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │  Electron Desktop App                                        │  │
│  │  ├─ React Dashboard (Quiz Editor, Monitor, Results)         │  │
│  │  └─ IPC Bridge to Child Process                             │  │
│  │                                                               │  │
│  │  Node.js Server (Child Process)                              │  │
│  │  ├─ Fastify HTTP API (http://localhost:3000)               │  │
│  │  ├─ Socket.io WebSocket Server (Real-time)                 │  │
│  │  ├─ SQLite Database (sql.js)                                │  │
│  │  └─ File Upload Handler                                     │  │
│  │                                                               │  │
│  │  Storage                                                      │  │
│  │  ├─ nextquiz.db (Database)                                  │  │
│  │  └─ uploads/questions/ (Question Images)                    │  │
│  └──────────────────────────────────────────────────────────────┘  │
│           │                                    │                    │
│           │ LAN Network                       │                    │
│           │ (No Internet Required)            │                    │
│  ┌────────┴────────────────────────────────────┴─────────────┐    │
│  │                                                             │    │
│  │  STUDENT COMPUTERS (Browser-based PWA)                     │    │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐     │    │
│  │  │ Student 1    │  │ Student 2    │  │ Student 3... │     │    │
│  │  │              │  │              │  │              │     │    │
│  │  │ React PWA    │  │ React PWA    │  │ React PWA    │     │    │
│  │  │ ├─ Login     │  │ ├─ Login     │  │ ├─ Login     │     │    │
│  │  │ ├─ Join Quiz │  │ ├─ Join Quiz │  │ ├─ Join Quiz │     │    │
│  │  │ ├─ Take Quiz │  │ ├─ Take Quiz │  │ ├─ Take Quiz │     │    │
│  │  │ ├─ Results   │  │ ├─ Results   │  │ ├─ Results   │     │    │
│  │  │ │            │  │ │            │  │ │            │     │    │
│  │  │ Offline:    │  │ Offline:    │  │ Offline:    │     │    │
│  │  │ ├─ IndexedDB│  │ ├─ IndexedDB│  │ ├─ IndexedDB│     │    │
│  │  │ └─ Service  │  │ └─ Service  │  │ └─ Service  │     │    │
│  │  │   Worker   │  │   Worker   │  │   Worker   │     │    │
│  │  └──────────────┘  └──────────────┘  └──────────────┘     │    │
│  │         │                 │                 │              │    │
│  │         └─────────────────┼─────────────────┘              │    │
│  │                           │                                │    │
│  │            HTTP + Socket.io (WebSocket)                   │    │
│  │                                                             │    │
│  └─────────────────────────────────────────────────────────────┘   │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 🚀 Quick Start

### Prerequisites

- Node.js v20 LTS or higher
- npm v10+

### Installation & Development

```bash
# 1. Clone repository
git clone https://github.com/nextquiz/nextquiz.git
cd NextQuiz

# 2. Install dependencies (monorepo)
npm install

# 3. Start development server and student client
npm run dev
# Server: http://localhost:3000
# Student Client: http://localhost:5173

# 4. In another terminal, start teacher app (Electron)
npm run dev:teacher-full
# Launches Electron app + auto-rebuilds client on changes

# 5. Access the system:
# - Student PWA: http://localhost:5173 (or LAN IP)
# - Teacher Electron: Runs in separate window
# - API: http://localhost:3000/api/*
```

### Quick Test Flow

```bash
# Terminal 1: Start backend
npm run dev

# Terminal 2: Start student client
cd packages/client && npm run dev

# Terminal 3: Start teacher app
cd packages/teacher-app && npm run dev
```

---

## 📁 Project Structure

```
NextQuiz/
│
├── packages/
│   │
│   ├── server/                           # Backend (Node.js + Fastify)
│   │   ├── src/
│   │   │   ├── index.js                  # Server entry point
│   │   │   ├── db/                       # Database layer
│   │   │   │   ├── index.js              # sql.js connection
│   │   │   │   ├── migrations.js         # Table creation
│   │   │   │   ├── recovery.js           # Crash recovery (write-ahead log)
│   │   │   │   └── paths.js              # Data directory handling
│   │   │   ├── routes/                   # HTTP endpoints
│   │   │   │   ├── auth.js               # Login/register
│   │   │   │   ├── quiz.js               # Quiz CRUD + sessions
│   │   │   │   ├── questions.js          # Question CRUD
│   │   │   │   ├── students.js           # Student management
│   │   │   │   └── media.js              # Image upload/serving
│   │   │   ├── sockets/                  # WebSocket handlers
│   │   │   │   ├── index.js              # Socket.io setup
│   │   │   │   ├── studentHandlers.js    # Student events
│   │   │   │   └── teacherHandlers.js    # Teacher events
│   │   │   └── services/                 # Business logic
│   │   │       ├── state-manager.js      # Student state + shuffling
│   │   │       ├── import.js             # CSV/Excel parser
│   │   │       └── image-cleanup.js      # Orphan image cleanup
│   │   ├── tests/                        # Unit/integration tests
│   │   │   ├── critical-paths.test.js    # 118 tests
│   │   │   ├── auth.test.js
│   │   │   ├── quiz-session.test.js
│   │   │   └── import.test.js
│   │   ├── data/                         # Runtime data (created on start)
│   │   │   ├── nextquiz.db               # SQLite database
│   │   │   └── uploads/questions/        # Question images
│   │   └── package.json
│   │
│   ├── client/                           # Student PWA (React)
│   │   ├── src/
│   │   │   ├── main.jsx                  # Entry point
│   │   │   ├── App.jsx                   # Router setup
│   │   │   ├── pages/                    # Page components
│   │   │   │   ├── Login.jsx             # Student login
│   │   │   │   ├── Lobby.jsx             # Join session
│   │   │   │   ├── Quiz.jsx              # Take quiz
│   │   │   │   ├── Results.jsx           # View results
│   │   │   │   └── DbTest.jsx            # Debug pages
│   │   │   ├── components/               # Reusable components
│   │   │   │   ├── Question.jsx          # Question display
│   │   │   │   ├── QuestionImage.jsx     # Image rendering
│   │   │   │   ├── Timer.jsx             # Countdown timer
│   │   │   │   ├── ConnectionStatus.jsx  # Online/offline badge
│   │   │   │   └── QuestionNav.jsx       # Question navigation
│   │   │   ├── stores/                   # Zustand state management
│   │   │   │   ├── quizStore.js          # Quiz state
│   │   │   │   ├── authStore.js          # Auth state
│   │   │   │   └── connectionStore.js    # Connection status
│   │   │   ├── db/                       # IndexedDB layer
│   │   │   │   ├── index.js              # Dexie.js setup
│   │   │   │   ├── hooks.js              # IndexedDB hooks
│   │   │   │   └── sync.js               # Offline sync queue
│   │   │   ├── services/                 # API clients
│   │   │   │   ├── api.js                # REST API client
│   │   │   │   └── socket.js             # Socket.io client
│   │   │   └── hooks/                    # React hooks
│   │   │       ├── useOnlineStatus.js
│   │   │       └── useLocalStorage.js
│   │   ├── public/                       # Static assets
│   │   ├── vite.config.js                # PWA config
│   │   └── package.json
│   │
│   └── teacher-app/                      # Teacher Desktop App (Electron)
│       ├── main.js                       # Electron main process
│       ├── preload.js                    # IPC security bridge
│       ├── renderer/                     # React renderer process
│       │   ├── src/
│       │   │   ├── main.jsx              # Entry point
│       │   │   ├── App.jsx               # Router
│       │   │   ├── pages/                # Pages
│       │   │   │   ├── Login.jsx         # Teacher login
│       │   │   │   ├── Dashboard.jsx     # Main dashboard
│       │   │   │   ├── Quizzes.jsx       # Quiz list
│       │   │   │   ├── QuizEditor.jsx    # Create/edit quiz
│       │   │   │   ├── Sessions.jsx      # Active sessions
│       │   │   │   ├── LiveMonitor.jsx   # Real-time monitoring
│       │   │   │   ├── Students.jsx      # Student management
│       │   │   │   └── Results.jsx       # Results view
│       │   │   ├── components/           # Components
│       │   │   │   ├── QuestionForm.jsx  # Question editor
│       │   │   │   ├── ImportModal.jsx   # File import dialog
│       │   │   │   └── Layout.jsx        # Shared layout
│       │   │   ├── context/              # React context
│       │   │   │   └── AuthContext.jsx   # Auth state
│       │   │   ├── services/             # API clients
│       │   │   │   └── api.js            # REST + Socket.io
│       │   │   └── vite.config.js
│       │   └── package.json
│       ├── assets/                       # App icons
│       └── package.json
│
├── documentation/
│   ├── SYSTEM_DESIGN.md                  # Full architecture docs (4000+ lines)
│   ├── SYSTEM_DESIGN_BN.md              # Bengali translation (3600+ lines)
│   ├── QNA.md                           # Q&A guide (English)
│   ├── QNA_BANGLA.md                    # Q&A guide (Bengali)
│   ├── plan.md                          # Development plan (25 steps)
│   ├── details.md                       # Implementation walkthrough
│   └── update.md                        # Image questions feature spec
│
├── package.json                          # Root workspace config
├── package-lock.json
├── README.md                             # This file
└── .git/                                # Git repository
```

---

## 🛠️ Technology Stack

### Backend

| Technology          | Purpose               | Why?                                                     |
| ------------------- | --------------------- | -------------------------------------------------------- |
| **Node.js v20 LTS** | JavaScript runtime    | Proven, stable, widely available                         |
| **Fastify 4.25**    | HTTP server           | 2-3x faster than Express, built-in schema validation     |
| **Socket.io 4.7**   | Real-time WebSockets  | Room management, automatic fallbacks, 30+ client support |
| **sql.js**          | SQLite (JavaScript)   | Pure JS, no native compilation, works on any system      |
| **Dexie.js**        | IndexedDB wrapper     | Easy offline-first data management                       |
| **seedrandom**      | Deterministic shuffle | Reproducible question order per student                  |
| **bcryptjs**        | Password hashing      | Secure with 10 salt rounds (~10ms)                       |
| **xlsx**            | Excel parsing         | CSV + .xlsx/.xls import support                          |

### Frontend (Student)

| Technology           | Purpose             | Why?                                               |
| -------------------- | ------------------- | -------------------------------------------------- |
| **React 18**         | UI framework        | Component-based, widely used, good ecosystem       |
| **Vite**             | Build tool          | Fast, modern, PWA-friendly                         |
| **Zustand**          | State management    | Lightweight, no boilerplate, IndexedDB integration |
| **React Router**     | Client-side routing | Efficient SPA navigation                           |
| **Service Worker**   | App shell caching   | Offline access, fast startup                       |
| **Socket.io Client** | WebSocket client    | Real-time updates from server                      |

### Desktop (Teacher)

| Technology           | Purpose               | Why?                                   |
| -------------------- | --------------------- | -------------------------------------- |
| **Electron 28**      | Desktop app framework | Single installer, no runtime needed    |
| **electron-builder** | Packaging tool        | Creates .exe/.dmg/.AppImage            |
| **React 18**         | Renderer UI           | Reuse components, fast development     |
| **IPC Bridge**       | Process communication | Secure main↔renderer data flow         |
| **Embedded Server**  | Node.js child process | No separate server installation needed |

### Quality & Testing

| Technology   | Purpose                                |
| ------------ | -------------------------------------- |
| **Jest**     | Unit & integration tests (118 passing) |
| **ESLint**   | Code quality linting                   |
| **Prettier** | Code formatting                        |

---

## 🔌 Core Components

### State Management (3-Layer)

```
Layer 1: Server Database (SQLite)
├─ Persistent storage (on disk)
├─ Survives power outages
└─ Write-ahead logging for crash recovery

Layer 2: Client IndexedDB
├─ Offline copy of data
├─ Automatic sync when online
└─ Fast local access

Layer 3: Client Memory (Zustand)
├─ Instant UI updates
├─ Syncs to IndexedDB
└─ Best UX response time
```

### Crash Recovery (Event Replay)

```
Timeline:
1. Event arrives → Log to event_log (FIRST!)
2. Process event → Update database
3. Save to disk → Synchronous write
4. Mark processed → processed=1

On restart:
1. Load database
2. Check event_log
3. Replay unprocessed events (idempotent)
4. Resume normal operation
```

### Real-time Communication (Socket.io)

```
Student                   Server                Teacher
─────────                ────────              ───────
  │                        │                      │
  ├─ submit-answer ────→   │                      │
  │                        ├─ Log to event_log    │
  │                        ├─ Save to database    │
  │                        │                      │
  │                   ← ─ ─ ┤ student:answered ← ┤
  │                        │                      │
  │ ← ─ ─ confirmed ─ ─ ─┤ broadcast            │
  │                        └─ push update ────→  │
```

---

## 📚 Development Guide

### Running Tests

```bash
# Run all tests (118 critical paths)
npm run test --workspace=@nextquiz/server

# Run specific test suite
npm run test:critical
npm run test:auth
npm run test:quiz
npm run test:import

# Test during development (watch mode)
npm run test:watch
```

### Adding a New Feature

1. **Plan** - Add to plan.md, detail in document
2. **Backend** - Add API route/socket handler
3. **Frontend** - Add UI component + state
4. **Test** - Add test cases
5. **Deploy** - Package and test in lab

### Database Migrations

When schema changes:

```bash
# 1. Update packages/server/src/db/migrations.js
# 2. Delete local database to apply new migrations (dev only!)
rm packages/server/data/nextquiz.db
# 3. Restart server
npm run dev
```

---

## 🚀 Deployment

### Teacher Computer (Lab Server)

#### Option 1: Electron App (Recommended)

```bash
# Build the desktop app
npm run build -w @nextquiz/teacher-app

# Output: packages/teacher-app/dist/NextQuiz Teacher Setup.exe
# Teacher clicks → Installs → Runs automatically
# Data stored in: C:\Users\{user}\AppData\Roaming\nextquiz-teacher\
```

#### Option 2: Manual Node.js

```bash
# If teacher prefers command-line
cd packages/server
node src/index.js
# Server runs at http://localhost:3000
```

### Student Computers

Students connect via browser:

```
http://{TEACHER_IP}:3000  (or http://localhost:3000 if same network)
```

Or scan QR code (if configured):

```
Shows LAN IP on startup
Example: http://192.168.1.100:3000
```

### Network Setup

```
School Router
├── Teacher PC (Server)
│   ├── Electron app running
│   ├── Node.js server :3000
│   └── SQLite database
│
└── Student PCs (Clients) - via LAN cable or WiFi
    ├── Browser: http://192.168.1.100:3000
    ├── Student PWA
    └── IndexedDB (offline copy)
```

---

## 📖 Documentation

### Reference Docs

| Document                                   | Purpose                         | Lines |
| ------------------------------------------ | ------------------------------- | ----- |
| [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md)       | Complete architecture (English) | 4000+ |
| [SYSTEM_DESIGN_BN.md](SYSTEM_DESIGN_BN.md) | Complete architecture (বাংলা)   | 3600+ |
| [QNA.md](QNA.md)                           | Q&A guide for teacher (English) | 1300+ |
| [QNA_BANGLA.md](QNA_BANGLA.md)             | Q&A guide for teacher (বাংলা)   | 1300+ |
| [plan.md](plan.md)                         | Development plan (25 steps)     | 600+  |
| [details.md](details.md)                   | Implementation walkthrough      | 800+  |
| [update.md](update.md)                     | Image feature spec              | 500+  |

### Key Architecture Docs

- **SYSTEM_DESIGN.md** - Everything: architecture, patterns, components, deployment
- **QNA.md** - Answers to teacher questions: "How do you...?", "What tech...?", "Why...?"
- **plan.md** - 25-step implementation plan with ownership tracking

---

## 🎯 Project Status

### ✅ Completed (Feature Complete)

**Backend** (100%)

- ✅ Database setup (sql.js) with crash recovery
- ✅ REST API (authentication, quiz, questions, students)
- ✅ Socket.io server (student/teacher handlers)
- ✅ State manager (shuffle, recovery)
- ✅ CSV/Excel import
- ✅ Image upload + validation
- ✅ Unit tests (118 passing)

**Frontend - Student PWA** (100%)

- ✅ Login/logout
- ✅ Session joining
- ✅ Quiz taking (questions, timer, image support)
- ✅ Results display
- ✅ Offline support (IndexedDB + Service Worker)
- ✅ Zustand store + recovery
- ✅ Responsive design

**Frontend - Teacher Desktop** (100%)

- ✅ Electron app (main.js + preload.js)
- ✅ Dashboard (overview, stats)
- ✅ Quiz editor (drag-drop, image, import)
- ✅ Session management
- ✅ Live monitor (real-time updates)
- ✅ Student management
- ✅ Results & analytics
- ✅ Auto-restart on crash

---

## 🎓 Team

- **Teammate A** - Backend, state management, database
- **Teammate B** - Frontend, real-time, Electron

---

## 📝 License

MIT - Free to use and modify

---

## 🤝 Contributing

For internal team development, see [plan.md](plan.md) for step ownership and [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md) for architecture details.

---

## 📧 Support

For questions about the system:

1. Check [QNA.md](QNA.md) or [QNA_BANGLA.md](QNA_BANGLA.md)
2. Review [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md)
3. See [details.md](details.md) for implementation walkthrough

---

**Made with ❤️ for school labs** 🎓✨

Last Updated: April 21, 2026  
Current Version: 1.0.0 (Feature Complete)
