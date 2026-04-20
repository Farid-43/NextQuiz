# NextQuiz

LAN-based offline quiz system with a student web app, a teacher desktop app, real-time sessions, and crash recovery.

## Requirements

- Node.js 20 or newer
- npm

## Quick Start

```bash
# Install workspace dependencies
npm install

# Run the backend and student client in development
npm run dev
```

Development URLs:

- Student client: http://localhost:5173
- Backend API: http://localhost:3000
- Health check: http://localhost:3000/api/health

To run the full teacher desktop development setup:

```bash
npm run dev:teacher-full
```

This starts the student client build watcher, the teacher renderer on port `5174`, and the Electron teacher app.

## Common Scripts

```bash
npm run dev              # Start server + student client
npm run dev:server       # Start Fastify/Socket.io backend only
npm run dev:client       # Start student Vite client only
npm run dev:teacher-full # Start full Electron teacher dev setup
npm run build            # Build server workspace step + student client
npm run build:teacher    # Build student client + packaged teacher app
npm run start            # Start backend server
npm test                 # Run server test suite
npm run test:critical    # Run critical-path server tests
```

## Project Structure

```text
NextQuiz/
|-- packages/
|   |-- client/       # React + Vite student app
|   |-- server/       # Fastify + Socket.io backend
|   `-- teacher-app/  # Electron teacher dashboard
|-- details.md        # Extended project details
|-- plan.md           # Full implementation guide
|-- package.json      # npm workspace scripts
`-- README.md
```

## Features

- LAN-first quiz flow for offline classroom networks.
- Teacher Electron app with dashboard, quiz editor, sessions, students, live monitor, and results views.
- Student React app with login, lobby, quiz-taking, and results screens.
- Fastify API with Socket.io real-time session events.
- Quiz/session management: create quizzes, start sessions, pause, resume, end, and remove students.
- Question management: multiple choice, true/false, short answer, reordering, points, timers, and image questions.
- CSV, XLS, and XLSX question import with validation and template download.
- Real-time student progress tracking and final results release.
- Manual grading support for short-answer responses.
- SQL.js-backed local database with event logging and crash recovery hooks.

## Import Format

Question import accepts `.csv`, `.xlsx`, and `.xls` files. Supported columns include:

```text
type, question, option_a, option_b, option_c, option_d, correct_answer, point, time_limit
```

Type aliases are supported:

- `1`, `mc`, `multiple`, `choice`, or `multiple_choice`
- `2`, `tf`, `true/false`, `truefalse`, or `true_false`
- `3`, `short`, `text`, `open`, or `short_answer`

Download the CSV template from:

```text
GET /api/quiz/import/template
```

## Notes

- The backend listens on `0.0.0.0:3000`, so students on the same LAN can connect through the teacher machine's local IP address.
- In development, the student Vite app proxies `/api`, `/socket.io`, and `/media` requests to the backend.
- The server can serve the built student client from `packages/client/dist` when that build exists.
- The student PWA plugin is currently disabled in the Vite config to avoid stale cached login/auth code during development.
