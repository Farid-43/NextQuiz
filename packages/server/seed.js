#!/usr/bin/env node
// ==============================================
// NextQuiz Seed Script
// Creates fake/mock data for testing
// Run: node packages/server/seed.js
// ==============================================

const path = require("path");
const fs = require("fs");
const bcrypt = require("bcryptjs");
const { v4: uuidv4 } = require("uuid");

// ---- Configuration ----
const TEACHER_EMAIL = "teacher@nextquiz.local";
const TEACHER_PASSWORD = "teacher123";
const TEACHER_NAME = "Ms. Johnson";

const STUDENT_PASSWORD = "pass123"; // Same password for ALL students (easy testing)
const NUM_STUDENTS = 25;

const SETUP_KEY = "nextquiz-setup-2026";

// ---- Student names pool ----
const FIRST_NAMES = [
  "Aaliya", "Ahmed", "Bilal", "Dina", "Emaan", "Farhan", "Ghazi", "Hira",
  "Ibrahim", "Javeria", "Kamran", "Laiba", "Moiz", "Nadia", "Omar",
  "Palwasha", "Qasim", "Rabia", "Saad", "Tania", "Usman", "Vaneeza",
  "Waseem", "Yumna", "Zain", "Ayesha", "Danish", "Fatima", "Hassan", "Iqra",
];
const LAST_NAMES = [
  "Khan", "Ahmed", "Ali", "Malik", "Hussain", "Shah", "Iqbal", "Raza",
  "Butt", "Siddiqui", "Chaudhry", "Qureshi", "Noor", "Aslam", "Javed",
];

// ---- Quiz data ----
const QUIZZES = [
  {
    title: "General Knowledge",
    description: "Test your general knowledge across various topics.",
    settings: { passingScore: 50, shuffleQuestions: true, showResults: true, allowBack: true },
    questions: [
      { q: "What is the capital of Pakistan?", opts: ["Lahore", "Karachi", "Islamabad", "Peshawar"], ans: "Islamabad" },
      { q: "Which planet is known as the Red Planet?", opts: ["Venus", "Mars", "Jupiter", "Saturn"], ans: "Mars" },
      { q: "How many continents are there?", opts: ["5", "6", "7", "8"], ans: "7" },
      { q: "What is the largest ocean on Earth?", opts: ["Atlantic", "Indian", "Arctic", "Pacific"], ans: "Pacific" },
      { q: "Who wrote 'Hamlet'?", opts: ["Dickens", "Shakespeare", "Keats", "Austen"], ans: "Shakespeare" },
      { q: "What is the boiling point of water in Celsius?", opts: ["90", "100", "110", "120"], ans: "100" },
      { q: "Which gas do plants absorb?", opts: ["Oxygen", "Nitrogen", "Carbon Dioxide", "Hydrogen"], ans: "Carbon Dioxide" },
      { q: "How many days are in a leap year?", opts: ["364", "365", "366", "367"], ans: "366" },
      { q: "What is the hardest natural substance?", opts: ["Gold", "Iron", "Diamond", "Platinum"], ans: "Diamond" },
      { q: "Which is the smallest country in the world?", opts: ["Monaco", "Vatican City", "Malta", "Liechtenstein"], ans: "Vatican City" },
    ],
  },
  {
    title: "Mathematics Basics",
    description: "Elementary mathematics for all levels.",
    settings: { passingScore: 60, shuffleQuestions: true, showResults: true, allowBack: true },
    questions: [
      { q: "What is 15 × 12?", opts: ["150", "170", "180", "190"], ans: "180" },
      { q: "Solve: 144 ÷ 12", opts: ["10", "11", "12", "13"], ans: "12" },
      { q: "What is the square root of 256?", opts: ["14", "15", "16", "17"], ans: "16" },
      { q: "What is 2³?", opts: ["4", "6", "8", "16"], ans: "8" },
      { q: "What is 25% of 200?", opts: ["25", "40", "50", "75"], ans: "50" },
      { q: "Solve: 3x + 5 = 20, x = ?", opts: ["3", "4", "5", "6"], ans: "5" },
      { q: "What is the value of π (approx)?", opts: ["2.14", "3.14", "4.14", "3.41"], ans: "3.14" },
      { q: "How many degrees in a triangle?", opts: ["90", "180", "270", "360"], ans: "180" },
    ],
  },
  {
    title: "Science & Nature",
    description: "Questions about science, biology, chemistry, and nature.",
    settings: { passingScore: 50, shuffleQuestions: false, showResults: true, allowBack: true },
    questions: [
      { q: "What is the chemical symbol for water?", opts: ["HO", "H2O", "H2O2", "OH"], ans: "H2O" },
      { q: "Which organ pumps blood?", opts: ["Brain", "Lungs", "Heart", "Liver"], ans: "Heart" },
      { q: "What is the speed of light (approx km/s)?", opts: ["100,000", "200,000", "300,000", "400,000"], ans: "300,000" },
      { q: "How many bones in the adult human body?", opts: ["186", "196", "206", "216"], ans: "206" },
      { q: "What element does 'O' represent?", opts: ["Osmium", "Oxygen", "Oganesson", "None"], ans: "Oxygen" },
      { q: "Which animal is the tallest?", opts: ["Elephant", "Giraffe", "Horse", "Camel"], ans: "Giraffe" },
      { q: "What is the powerhouse of the cell?", opts: ["Nucleus", "Ribosome", "Mitochondria", "Golgi"], ans: "Mitochondria" },
      { q: "Which planet has the most moons?", opts: ["Jupiter", "Saturn", "Uranus", "Neptune"], ans: "Saturn" },
      { q: "What is the pH of pure water?", opts: ["5", "6", "7", "8"], ans: "7" },
      { q: "Photosynthesis produces which gas?", opts: ["CO2", "N2", "O2", "H2"], ans: "O2" },
      { q: "What vitamin do we get from sunlight?", opts: ["A", "B", "C", "D"], ans: "D" },
      { q: "What is the largest mammal?", opts: ["Elephant", "Blue Whale", "Giraffe", "Hippo"], ans: "Blue Whale" },
    ],
  },
];

// ============================================
// Main seed function
// ============================================
async function seed() {
  console.log("🌱 NextQuiz Seed Script");
  console.log("========================\n");

  // Delete old DB
  const dbPath = path.join(__dirname, "data", "nextquiz.db");
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
    console.log("🗑️  Deleted old database");
  }

  // Init fresh DB
  const { initDatabase, run, get, all, saveDatabase } = require("./src/db");
  await initDatabase();

  // Run migrations
  const { runMigrations } = require("./src/db/migrations");
  runMigrations();

  const now = Date.now();

  // ---- 1. Create teacher ----
  const teacherHash = await bcrypt.hash(TEACHER_PASSWORD, 10);
  run(
    "INSERT INTO users (email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?)",
    [TEACHER_EMAIL, teacherHash, TEACHER_NAME, "teacher", now - 86400000 * 30]
  );
  const teacher = get("SELECT id FROM users WHERE email = ?", [TEACHER_EMAIL]);
  console.log(`👩‍🏫 Teacher created: ${TEACHER_EMAIL} / ${TEACHER_PASSWORD}  (id: ${teacher.id})`);

  // ---- 2. Create students ----
  const studentHash = await bcrypt.hash(STUDENT_PASSWORD, 10);
  const students = [];
  console.log(`\n👨‍🎓 Creating ${NUM_STUDENTS} students (password for ALL: "${STUDENT_PASSWORD}"):\n`);

  for (let i = 0; i < NUM_STUDENTS; i++) {
    const first = FIRST_NAMES[i % FIRST_NAMES.length];
    const last = LAST_NAMES[i % LAST_NAMES.length];
    const name = `${first} ${last}`;
    const email = `${first.toLowerCase()}${i + 1}@student.local`;

    run(
      "INSERT INTO users (email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?)",
      [email, studentHash, name, "student", now - 86400000 * (20 - i)]
    );
    const u = get("SELECT id FROM users WHERE email = ?", [email]);
    students.push({ id: u.id, name, email });
    console.log(`   ${String(i + 1).padStart(2)}. ${email.padEnd(28)} ${name}`);
  }

  // ---- 3. Create quizzes & questions ----
  console.log("\n📝 Creating quizzes:\n");
  const quizRecords = [];

  for (const quiz of QUIZZES) {
    const quizId = uuidv4();
    run(
      "INSERT INTO quizzes (id, teacher_id, title, description, settings, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [quizId, teacher.id, quiz.title, quiz.description, JSON.stringify(quiz.settings), now - 86400000 * 7]
    );

    const questionIds = [];
    quiz.questions.forEach((q, idx) => {
      const qid = uuidv4();
      run(
        "INSERT INTO questions (id, quiz_id, type, question_text, options, correct_answer, time_limit, points, order_index) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [qid, quizId, "multiple_choice", q.q, JSON.stringify(q.opts), q.ans, 30, 10, idx]
      );
      questionIds.push({ id: qid, correct: q.ans, opts: q.opts });
    });

    quizRecords.push({ id: quizId, title: quiz.title, settings: quiz.settings, questionIds });
    console.log(`   📋 "${quiz.title}" — ${quiz.questions.length} questions`);
  }

  // ---- 4. Create sessions with results ----
  console.log("\n🎮 Creating sessions:\n");

  // Helper: simulate student answers
  function simulateAnswers(questionIds, skillLevel) {
    // skillLevel: 0.0 (bad) to 1.0 (perfect)
    const answers = {};
    let correct = 0;
    questionIds.forEach((q) => {
      const isCorrect = Math.random() < skillLevel;
      let answer;
      if (isCorrect) {
        answer = q.correct;
        correct++;
      } else {
        // pick a random wrong answer
        const wrong = q.opts.filter((o) => o !== q.correct);
        answer = wrong[Math.floor(Math.random() * wrong.length)];
      }
      answers[q.id] = { answer, timestamp: now - Math.floor(Math.random() * 200000) };
    });
    const pct = Math.round((correct / questionIds.length) * 100);
    return { answers, correct, pct };
  }

  // Session A: "General Knowledge" — ended, all students finished (past session)
  {
    const quiz = quizRecords[0];
    const sessionId = uuidv4();
    const sessionCode = "GEN101";
    const startTime = now - 86400000 * 3; // 3 days ago
    const endTime = startTime + 1800000; // 30 min session

    run(
      "INSERT INTO quiz_sessions (id, quiz_id, session_code, status, settings, started_at, ended_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [sessionId, quiz.id, sessionCode, "ended", JSON.stringify(quiz.settings), startTime, endTime, startTime - 60000]
    );

    // All 25 students participate
    const skillLevels = students.map(() => 0.3 + Math.random() * 0.6); // 30% to 90% skill
    students.forEach((s, i) => {
      const { answers, pct } = simulateAnswers(quiz.questionIds, skillLevels[i]);
      const sStart = startTime + Math.floor(Math.random() * 60000);
      const sFinish = sStart + 120000 + Math.floor(Math.random() * 600000);
      run(
        "INSERT INTO student_states (id, session_id, student_id, status, question_order, current_index, answers, score, started_at, finished_at, last_activity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [uuidv4(), sessionId, s.id, "finished", JSON.stringify(quiz.questionIds.map((q) => q.id)), quiz.questionIds.length - 1, JSON.stringify(answers), pct, sStart, sFinish, sFinish]
      );
    });
    console.log(`   ✅ "${quiz.title}" — ENDED — 25/25 students finished`);
  }

  // Session B: "Mathematics Basics" — ended, 20 students finished, 5 didn't join
  {
    const quiz = quizRecords[1];
    const sessionId = uuidv4();
    const sessionCode = "MATH02";
    const startTime = now - 86400000 * 1; // yesterday
    const endTime = startTime + 1200000;

    run(
      "INSERT INTO quiz_sessions (id, quiz_id, session_code, status, settings, started_at, ended_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [sessionId, quiz.id, sessionCode, "ended", JSON.stringify(quiz.settings), startTime, endTime, startTime - 60000]
    );

    // Only 20 students
    const subset = students.slice(0, 20);
    subset.forEach((s) => {
      const skill = 0.2 + Math.random() * 0.7;
      const { answers, pct } = simulateAnswers(quiz.questionIds, skill);
      const sStart = startTime + Math.floor(Math.random() * 60000);
      const sFinish = sStart + 90000 + Math.floor(Math.random() * 400000);
      run(
        "INSERT INTO student_states (id, session_id, student_id, status, question_order, current_index, answers, score, started_at, finished_at, last_activity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [uuidv4(), sessionId, s.id, "finished", JSON.stringify(quiz.questionIds.map((q) => q.id)), quiz.questionIds.length - 1, JSON.stringify(answers), pct, sStart, sFinish, sFinish]
      );
    });
    console.log(`   ✅ "${quiz.title}" — ENDED — 20/25 students finished`);
  }

  // Session C: "Science & Nature" — ACTIVE (ongoing), some students mid-quiz
  {
    const quiz = quizRecords[2];
    const sessionId = uuidv4();
    const sessionCode = "SCI303";
    const startTime = now - 600000; // started 10 min ago

    run(
      "INSERT INTO quiz_sessions (id, quiz_id, session_code, status, settings, started_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [sessionId, quiz.id, sessionCode, "active", JSON.stringify(quiz.settings), startTime, startTime - 60000]
    );

    // 15 students joined, at various stages
    const subset = students.slice(0, 15);
    subset.forEach((s, i) => {
      const totalQ = quiz.questionIds.length;
      // Some finished, some still in progress
      const isFinished = i < 5; // first 5 finished
      const answeredCount = isFinished ? totalQ : Math.floor(Math.random() * (totalQ - 1)) + 1;

      const answers = {};
      const answeredQs = quiz.questionIds.slice(0, answeredCount);
      let correct = 0;
      answeredQs.forEach((q) => {
        const isCorrect = Math.random() < 0.6;
        answers[q.id] = {
          answer: isCorrect ? q.correct : q.opts.filter((o) => o !== q.correct)[0],
          timestamp: now - Math.floor(Math.random() * 500000),
        };
        if (isCorrect) correct++;
      });

      const pct = isFinished ? Math.round((correct / totalQ) * 100) : null;
      const sStart = startTime + Math.floor(Math.random() * 60000);

      run(
        "INSERT INTO student_states (id, session_id, student_id, status, question_order, current_index, answers, score, started_at, finished_at, last_activity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          uuidv4(), sessionId, s.id,
          isFinished ? "finished" : "active",
          JSON.stringify(quiz.questionIds.map((q) => q.id)),
          answeredCount - 1,
          JSON.stringify(answers),
          pct, sStart,
          isFinished ? now - 120000 : null,
          now - Math.floor(Math.random() * 30000),
        ]
      );
    });
    console.log(`   🟢 "${quiz.title}" — ACTIVE — code: ${sessionCode} — 15 students (5 finished, 10 in progress)`);
  }

  saveDatabase();

  // ---- Summary ----
  console.log("\n========================================");
  console.log("🌱 SEED COMPLETE!");
  console.log("========================================\n");
  console.log("📌 CREDENTIALS:\n");
  console.log("   TEACHER:");
  console.log(`     Email:    ${TEACHER_EMAIL}`);
  console.log(`     Password: ${TEACHER_PASSWORD}`);
  console.log(`     Login at: http://localhost:5174\n`);
  console.log("   STUDENTS (all 25 share the same password):");
  console.log(`     Password: ${STUDENT_PASSWORD}`);
  console.log(`     Login at: http://localhost:5173`);
  console.log(`     Emails:   aaliya1@student.local, ahmed2@student.local, ... zain25@student.local\n`);
  console.log("📌 SESSIONS:\n");
  console.log("   1. General Knowledge — ENDED (3 days ago) — 25 students");
  console.log("   2. Mathematics Basics — ENDED (yesterday) — 20 students");
  console.log("   3. Science & Nature — ACTIVE — code: SCI303 — 15 students");
  console.log(`\n📌 TEACHER SETUP KEY: ${SETUP_KEY}\n`);
  console.log("   (Use if you need to re-create teacher via /api/auth/teacher/setup)\n");

  process.exit(0);
}

seed().catch((err) => {
  console.error("❌ Seed failed:", err);
  process.exit(1);
});
