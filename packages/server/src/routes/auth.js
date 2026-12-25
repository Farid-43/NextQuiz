// packages/server/src/routes/auth.js
// Authentication routes - Step 5

const bcrypt = require("bcryptjs");
const { v4: uuidv4 } = require("uuid");
const { run, get, all, saveDatabase } = require("../db");

// In-memory session store (for simplicity - works fine for LAN deployment)
// Key: token, Value: { userId, role, createdAt }
const sessions = new Map();

// Session expiry time (24 hours)
const SESSION_EXPIRY = 24 * 60 * 60 * 1000;

/**
 * Clean up expired sessions periodically
 */
function cleanupExpiredSessions() {
  const now = Date.now();
  for (const [token, session] of sessions.entries()) {
    if (now - session.createdAt > SESSION_EXPIRY) {
      sessions.delete(token);
    }
  }
}

// Run cleanup every hour
const sessionCleanupInterval = setInterval(
  cleanupExpiredSessions,
  60 * 60 * 1000
);
if (typeof sessionCleanupInterval.unref === "function") {
  sessionCleanupInterval.unref();
}

/**
 * Validate email format
 */
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Normalize roll number input from API payloads
 */
function normalizeRollNumber(value) {
  if (value == null) return null;
  const normalized = String(value).trim();
  return normalized.length > 0 ? normalized : null;
}

/**
 * Create a new session token
 */
function createSession(userId, role) {
  const token = uuidv4();
  sessions.set(token, {
    userId,
    role,
    createdAt: Date.now(),
  });
  return token;
}

/**
 * Keep student accounts single-login without restricting teacher workflows.
 * A newer student login invalidates older tokens for that same student.
 */
function invalidateStudentSessions(userId) {
  for (const [token, session] of sessions.entries()) {
    if (session.role === "student" && Number(session.userId) === Number(userId)) {
      sessions.delete(token);
    }
  }
}

/**
 * Verify session token and return session data
 */
function verifySession(token) {
  const session = sessions.get(token);
  if (!session) return null;
  
  // Check expiry
  if (Date.now() - session.createdAt > SESSION_EXPIRY) {
    sessions.delete(token);
    return null;
  }
  
  return session;
}

/**
 * Authentication middleware - extracts user from token
 */
async function authenticate(request, reply) {
  const authHeader = request.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return reply.code(401).send({ 
      success: false, 
      error: "Missing or invalid authorization header" 
    });
  }
  
  const token = authHeader.substring(7);
  const session = verifySession(token);
  
  if (!session) {
    return reply.code(401).send({ 
      success: false, 
      error: "Invalid or expired token" 
    });
  }
  
  // Get user from database
  const user = get("SELECT id, email, name, role, roll_number FROM users WHERE id = ?", [session.userId]);
  
  if (!user) {
    sessions.delete(token);
    return reply.code(401).send({ 
      success: false, 
      error: "User not found" 
    });
  }
  
  // Attach user to request
  request.user = user;
  request.token = token;
}

/**
 * Teacher-only middleware
 */
async function authenticateTeacher(request, reply) {
  await authenticate(request, reply);
  
  if (reply.sent) return; // authenticate already sent error
  
  if (request.user.role !== "teacher") {
    return reply.code(403).send({ 
      success: false, 
      error: "Teacher access required" 
    });
  }
}

/**
 * Register auth routes
 */
async function authRoutes(fastify, options) {
  
  // ============================================
  // POST /api/auth/register - Register new student
  // ============================================
  fastify.post("/register", async (request, reply) => {
    const { email, password, name } = request.body || {};
    const rollNumber = normalizeRollNumber(request.body?.rollNumber ?? request.body?.roll_number);
    
    // Validate input
    if (!email || !password || !name || !rollNumber) {
      return reply.code(400).send({
        success: false,
        error: "Email, password, name, and roll number are required",
      });
    }
    
    if (!isValidEmail(email)) {
      return reply.code(400).send({
        success: false,
        error: "Invalid email format",
      });
    }
    
    if (password.length < 6) {
      return reply.code(400).send({
        success: false,
        error: "Password must be at least 6 characters",
      });
    }
    
    if (name.trim().length < 2) {
      return reply.code(400).send({
        success: false,
        error: "Name must be at least 2 characters",
      });
    }

    if (rollNumber.length > 64) {
      return reply.code(400).send({
        success: false,
        error: "Roll number must be 64 characters or fewer",
      });
    }
    
    // Check if email already exists
    const existingUser = get("SELECT id FROM users WHERE email = ?", [email.toLowerCase()]);
    
    if (existingUser) {
      return reply.code(409).send({
        success: false,
        error: "Email already registered",
      });
    }

    const existingRoll = get("SELECT id FROM users WHERE roll_number = ?", [rollNumber]);
    if (existingRoll) {
      return reply.code(409).send({
        success: false,
        error: "Roll number already registered",
      });
    }
    
    // Hash password
    const passwordHash = await bcrypt.hash(password, 10);
    
    // Insert user
    run(
      `INSERT INTO users (email, password_hash, name, role, roll_number) VALUES (?, ?, ?, ?, ?)`,
      [email.toLowerCase(), passwordHash, name.trim(), "student", rollNumber]
    );
    
    // Get the created user
    const user = get("SELECT id, email, name, role, roll_number FROM users WHERE email = ?", [email.toLowerCase()]);
    
    invalidateStudentSessions(user.id);

    // Create session
    const token = createSession(user.id, user.role);
    
    console.log(`👤 New student registered: ${user.name} (${user.email})`);
    
    return {
      success: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        roll_number: user.roll_number,
      },
    };
  });
  
  // ============================================
  // POST /api/auth/login - Student/Teacher login
  // ============================================
  fastify.post("/login", async (request, reply) => {
    const { email, password } = request.body || {};
    
    // Validate input
    if (!email || !password) {
      return reply.code(400).send({
        success: false,
        error: "Email and password are required",
      });
    }
    
    // Find user
    const user = get(
      "SELECT id, email, password_hash, name, role, roll_number FROM users WHERE email = ?",
      [email.toLowerCase()]
    );
    
    if (!user) {
      return reply.code(401).send({
        success: false,
        error: "Invalid email or password",
      });
    }
    
    // Verify password
    const validPassword = await bcrypt.compare(password, user.password_hash);
    
    if (!validPassword) {
      return reply.code(401).send({
        success: false,
        error: "Invalid email or password",
      });
    }
    
    if (user.role === "student") {
      invalidateStudentSessions(user.id);
    }

    // Create session
    const token = createSession(user.id, user.role);
    
    console.log(`🔐 User logged in: ${user.name} (${user.role})`);
    
    return {
      success: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        roll_number: user.roll_number,
      },
    };
  });
  
  // ============================================
  // GET /api/auth/me - Get current user info
  // ============================================
  fastify.get("/me", { preHandler: authenticate }, async (request, reply) => {
    const user = request.user;
    
    // For students, also get any active quiz state
    let activeQuizState = null;
    
    if (user.role === "student") {
      // Check if student has an active quiz session
      const activeState = get(
        `SELECT sq.*, qs.session_code, qs.status as session_status, q.title as quiz_title
         FROM student_states sq
         JOIN quiz_sessions qs ON sq.session_id = qs.id
         JOIN quizzes q ON qs.quiz_id = q.id
         WHERE sq.student_id = ? AND qs.status IN ('waiting', 'active')
         ORDER BY sq.started_at DESC
         LIMIT 1`,
        [user.id]
      );
      
      if (activeState) {
        activeQuizState = {
          sessionId: activeState.session_id,
          sessionCode: activeState.session_code,
          sessionStatus: activeState.session_status,
          quizTitle: activeState.quiz_title,
          currentQuestionIndex: activeState.current_index,
          startedAt: activeState.started_at,
        };
      }
    }
    
    return {
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        roll_number: user.roll_number,
      },
      activeQuizState,
    };
  });
  
  // ============================================
  // POST /api/auth/logout - Logout (invalidate token)
  // ============================================
  fastify.post("/logout", { preHandler: authenticate }, async (request, reply) => {
    sessions.delete(request.token);
    
    console.log(`👋 User logged out: ${request.user.name}`);
    
    return {
      success: true,
      message: "Logged out successfully",
    };
  });
  
  // ============================================
  // POST /api/auth/teacher/setup - Register a new teacher account
  // ============================================
  fastify.post("/teacher/setup", async (request, reply) => {
    const { email, password, name, setupKey } = request.body || {};

    // Students reach this server over the network. The teacher app runs on the
    // same computer as the server and uses its local address.
    if (!/^(::1$|(::ffff:)?127\.)/.test(request.ip)) {
      return reply.code(403).send({
        success: false,
        error: "Teacher accounts can only be created in the teacher app on the computer that runs NextQuiz",
      });
    }
    
    // Require a setup key to prevent unauthorized teacher registration
    const expectedSetupKey = process.env.TEACHER_SETUP_KEY || "nextquiz-setup-2026";
    
    if (setupKey !== expectedSetupKey) {
      return reply.code(403).send({
        success: false,
        error: "Invalid setup key",
      });
    }
    
    // Validate input
    if (!email || !password || !name) {
      return reply.code(400).send({
        success: false,
        error: "Email, password, and name are required",
      });
    }
    
    if (!isValidEmail(email)) {
      return reply.code(400).send({
        success: false,
        error: "Invalid email format",
      });
    }
    
    if (password.length < 6) {
      return reply.code(400).send({
        success: false,
        error: "Password must be at least 6 characters",
      });
    }
    
    // Check if email already exists
    const existingUser = get("SELECT id, role FROM users WHERE email = ?", [email.toLowerCase()]);
    
    if (existingUser) {
      if (existingUser.role === 'teacher') {
        return reply.code(409).send({
          success: false,
          error: "This email is already registered as a teacher. Use login instead.",
        });
      }
      // If registered as student, upgrade to teacher
      const passwordHash = await bcrypt.hash(password, 10);
      run(
        `UPDATE users SET role = 'teacher', password_hash = ?, name = ? WHERE id = ?`,
        [passwordHash, name.trim(), existingUser.id]
      );
      const user = get("SELECT id, email, name, role, roll_number FROM users WHERE id = ?", [existingUser.id]);
      const token = createSession(user.id, user.role);
      console.log(`👨‍🏫 Student upgraded to teacher: ${user.name} (${user.email})`);
      return {
        success: true,
        token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          roll_number: user.roll_number,
        },
      };
    }
    
    // Hash password
    const passwordHash = await bcrypt.hash(password, 10);
    
    // Insert teacher
    run(
      `INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, ?)`,
      [email.toLowerCase(), passwordHash, name.trim(), "teacher"]
    );
    
    // Get the created user
    const user = get("SELECT id, email, name, role, roll_number FROM users WHERE email = ?", [email.toLowerCase()]);
    
    // Create session
    const token = createSession(user.id, user.role);
    
    console.log(`👨‍🏫 Teacher account created: ${user.name} (${user.email})`);
    
    return {
      success: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        roll_number: user.roll_number,
      },
    };
  });
  
  // ============================================
  // GET /api/auth/check-teacher - Check if teacher exists
  // ============================================
  fastify.get("/check-teacher", async (request, reply) => {
    const teachers = all("SELECT id FROM users WHERE role = 'teacher'");
    
    return {
      success: true,
      teacherExists: teachers.length > 0,
      teacherCount: teachers.length,
    };
  });
}

module.exports = authRoutes;
module.exports.authenticate = authenticate;
module.exports.authenticateTeacher = authenticateTeacher;
module.exports.verifySession = verifySession;
module.exports.sessions = sessions;
module.exports.invalidateStudentSessions = invalidateStudentSessions;
