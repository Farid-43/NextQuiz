# 🎯 NextQuiz

> LAN-based offline quiz system with crash recovery

## Quick Start

```bash
# Install dependencies
npm install

# Start development
npm run dev

# Server runs at: http://localhost:3000
# Client runs at: http://localhost:5173

# Teacher full mode (Electron + auto-rebuild student bundle)
npm run dev:teacher-full
```

## Project Structure

```
NextQuiz/
├── packages/
│   ├── server/          # Fastify + Socket.io backend
│   └── client/          # React PWA for students
├── package.json         # Root workspace config
└── plan.md             # Full implementation guide
```

## Features

- ✅ Works offline (LAN only)
- ✅ Survives power outages (WAL mode)
- ✅ Random questions per student
- ✅ Real-time progress tracking
- ✅ Import from CSV/Excel
