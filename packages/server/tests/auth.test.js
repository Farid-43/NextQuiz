// tests/auth.test.js
// Authentication flow tests — registration, login, session management,
// teacher setup, token validation, expiry.

const bcrypt = require("bcryptjs");
const {
  setupTestDB,
  teardownTestDB,
  createTestTeacher,
  createTestStudent,
} = require("./setup");

let dbModule;

beforeEach(async () => {
  await setupTestDB();
  dbModule = require("../src/db");

  // Clear the auth module's session Map between tests
  delete require.cache[require.resolve("../src/routes/auth")];
});

afterEach(() => {
  teardownTestDB();
});

// Helper: directly use auth module internals for unit testing
function getAuthModule() {
  return require("../src/routes/auth");
}

// ═══════════════════════════════════════════════════════
// REGISTRATION
// ═══════════════════════════════════════════════════════
describe("Student Registration", () => {
  it("should create a student with hashed password", async () => {
    const hash = await bcrypt.hash("mypassword", 10);
    dbModule.run(
      "INSERT INTO users (email, password_hash, name, role, created_at) VALUES (?, ?, ?, 'student', ?)",
      ["newstudent@test.local", hash, "New Student", Date.now()]
    );

    const user = dbModule.get("SELECT * FROM users WHERE email = ?", ["newstudent@test.local"]);
    expect(user).toBeTruthy();
    expect(user.role).toBe("student");
    expect(user.name).toBe("New Student");

    // Password should be hashed (not plain text)
    expect(user.password_hash).not.toBe("mypassword");
    const match = await bcrypt.compare("mypassword", user.password_hash);
    expect(match).toBe(true);
  });

  it("should reject duplicate email registration", async () => {
    await createTestStudent({ email: "dup@test.local", num: 1 });

    // Try inserting same email again
    expect(() => {
      dbModule.run(
        "INSERT INTO users (email, password_hash, name, role, created_at) VALUES (?, ?, ?, 'student', ?)",
        ["dup@test.local", "hash", "Dup Student", Date.now()]
      );
    }).toThrow(); // UNIQUE constraint
  });

  it("should store the correct role", async () => {
    const student = await createTestStudent({ email: "role@test.local", num: 2 });
    const user = dbModule.get("SELECT role FROM users WHERE id = ?", [student.id]);
    expect(user.role).toBe("student");
  });
});

// ═══════════════════════════════════════════════════════
// LOGIN
// ═══════════════════════════════════════════════════════
describe("Login & Password Verification", () => {
  it("should verify correct password", async () => {
    const student = await createTestStudent({ password: "secret123", num: 3 });
    const user = dbModule.get("SELECT * FROM users WHERE id = ?", [student.id]);

    const match = await bcrypt.compare("secret123", user.password_hash);
    expect(match).toBe(true);
  });

  it("should reject wrong password", async () => {
    const student = await createTestStudent({ password: "correct", num: 4 });
    const user = dbModule.get("SELECT * FROM users WHERE id = ?", [student.id]);

    const match = await bcrypt.compare("wrong", user.password_hash);
    expect(match).toBe(false);
  });

  it("should find user by email", async () => {
    await createTestStudent({ email: "findme@test.local", name: "Find Me", num: 5 });

    const user = dbModule.get("SELECT * FROM users WHERE email = ?", ["findme@test.local"]);
    expect(user).toBeTruthy();
    expect(user.name).toBe("Find Me");
  });

  it("should return null for non-existent email", () => {
    const user = dbModule.get("SELECT * FROM users WHERE email = ?", ["nonexistent@test.local"]);
    expect(user).toBeNull();
  });
});

// ═══════════════════════════════════════════════════════
// SESSION TOKEN MANAGEMENT
// ═══════════════════════════════════════════════════════
describe("Session Token Management", () => {
  it("should create and verify a session token", () => {
    const auth = getAuthModule();
    // Create session directly using the sessions Map
    const { v4: uuidv4 } = require("uuid");
    const token = uuidv4();
    auth.sessions.set(token, {
      userId: 1,
      role: "student",
      createdAt: Date.now(),
    });

    const session = auth.verifySession(token);
    expect(session).toBeTruthy();
    expect(session.userId).toBe(1);
    expect(session.role).toBe("student");
  });

  it("should return null for invalid token", () => {
    const auth = getAuthModule();
    const session = auth.verifySession("invalid-token-xyz");
    expect(session).toBeNull();
  });

  it("should expire sessions after 24 hours", () => {
    const auth = getAuthModule();
    const { v4: uuidv4 } = require("uuid");
    const token = uuidv4();

    // Create a session from 25 hours ago
    auth.sessions.set(token, {
      userId: 1,
      role: "student",
      createdAt: Date.now() - 25 * 60 * 60 * 1000,
    });

    const session = auth.verifySession(token);
    expect(session).toBeNull(); // Expired
  });

  it("should not expire sessions within 24 hours", () => {
    const auth = getAuthModule();
    const { v4: uuidv4 } = require("uuid");
    const token = uuidv4();

    // Create a session from 23 hours ago
    auth.sessions.set(token, {
      userId: 1,
      role: "student",
      createdAt: Date.now() - 23 * 60 * 60 * 1000,
    });

    const session = auth.verifySession(token);
    expect(session).toBeTruthy();
  });

  it("should delete session on logout", () => {
    const auth = getAuthModule();
    const { v4: uuidv4 } = require("uuid");
    const token = uuidv4();

    auth.sessions.set(token, {
      userId: 1,
      role: "teacher",
      createdAt: Date.now(),
    });

    // Simulate logout
    auth.sessions.delete(token);

    const session = auth.verifySession(token);
    expect(session).toBeNull();
  });

  it("should handle multiple sessions for different users", () => {
    const auth = getAuthModule();
    const { v4: uuidv4 } = require("uuid");

    const token1 = uuidv4();
    const token2 = uuidv4();

    auth.sessions.set(token1, { userId: 1, role: "student", createdAt: Date.now() });
    auth.sessions.set(token2, { userId: 2, role: "teacher", createdAt: Date.now() });

    expect(auth.verifySession(token1).userId).toBe(1);
    expect(auth.verifySession(token2).userId).toBe(2);
  });
});

// ═══════════════════════════════════════════════════════
// TEACHER SETUP
// ═══════════════════════════════════════════════════════
describe("Teacher Account", () => {
  it("should create a teacher with correct role", async () => {
    const teacher = await createTestTeacher({ email: "teach@test.local" });
    const user = dbModule.get("SELECT * FROM users WHERE id = ?", [teacher.id]);

    expect(user.role).toBe("teacher");
    expect(user.email).toBe("teach@test.local");
  });

  it("should distinguish teacher from student by role", async () => {
    const teacher = await createTestTeacher({ email: "t@test.local" });
    const student = await createTestStudent({ email: "s@test.local", num: 6 });

    const tUser = dbModule.get("SELECT role FROM users WHERE id = ?", [teacher.id]);
    const sUser = dbModule.get("SELECT role FROM users WHERE id = ?", [student.id]);

    expect(tUser.role).toBe("teacher");
    expect(sUser.role).toBe("student");
  });

  it("should count teachers correctly", async () => {
    expect(
      dbModule.get("SELECT COUNT(*) as count FROM users WHERE role = 'teacher'").count
    ).toBe(0);

    await createTestTeacher({ email: "t1@test.local" });
    expect(
      dbModule.get("SELECT COUNT(*) as count FROM users WHERE role = 'teacher'").count
    ).toBe(1);

    await createTestTeacher({ email: "t2@test.local" });
    expect(
      dbModule.get("SELECT COUNT(*) as count FROM users WHERE role = 'teacher'").count
    ).toBe(2);
  });
});

// ═══════════════════════════════════════════════════════
// USER DATA
// ═══════════════════════════════════════════════════════
describe("User Data Integrity", () => {
  it("should store and retrieve user fields correctly", async () => {
    const student = await createTestStudent({
      email: "data@test.local",
      name: "Data Student",
      password: "testpass",
      num: 7,
    });

    const user = dbModule.get("SELECT * FROM users WHERE id = ?", [student.id]);
    expect(user.email).toBe("data@test.local");
    expect(user.name).toBe("Data Student");
    expect(user.role).toBe("student");
    expect(user.created_at).toBeDefined();
  });

  it("should support listing all students", async () => {
    await createTestStudent({ email: "s1@test.local", num: 8 });
    await createTestStudent({ email: "s2@test.local", num: 9 });
    await createTestStudent({ email: "s3@test.local", num: 10 });

    const students = dbModule.all("SELECT * FROM users WHERE role = 'student'");
    expect(students).toHaveLength(3);
  });

  it("should handle password update", async () => {
    const student = await createTestStudent({ password: "old", num: 11 });
    const newHash = await bcrypt.hash("newpassword", 10);

    dbModule.run("UPDATE users SET password_hash = ? WHERE id = ?", [newHash, student.id]);

    const user = dbModule.get("SELECT * FROM users WHERE id = ?", [student.id]);
    expect(await bcrypt.compare("newpassword", user.password_hash)).toBe(true);
    expect(await bcrypt.compare("old", user.password_hash)).toBe(false);
  });
});

// ═══════════════════════════════════════════════════════
// TEACHER REGISTRATION OVER THE NETWORK
// ═══════════════════════════════════════════════════════
describe("Teacher registration route", () => {
  let app;
  const setup = (remoteAddress, body = {}, headers = {}) => app.inject({
    method: "POST", url: "/teacher/setup", remoteAddress, headers,
    payload: { email: "new@test.local", password: "abcdef", name: "New", setupKey: "nextquiz-setup-2026", ...body },
  });
  const role = (email) => dbModule.get("SELECT role FROM users WHERE email = ?", [email])?.role;

  beforeEach(async () => {
    app = require("fastify")();
    await app.register(getAuthModule());
  });
  afterEach(() => app.close());

  it.each(["127.0.0.1", "::1", "::ffff:127.0.0.1"])("accepts the teacher app on the same computer (%s)", async (address) => {
    const response = await setup(address);
    expect(response.json()).toMatchObject({ success: true, user: { role: "teacher" } });
  });

  it.each(["192.168.1.50", "::ffff:192.168.1.50", "10.0.127.1", "fe80::1"])("refuses another computer that knows the key (%s)", async (address) => {
    const student = await createTestStudent({ email: "student@test.local", num: 9 });
    for (const email of ["new@test.local", student.email]) {
      const response = await setup(address, { email }, { "x-forwarded-for": "127.0.0.1" });
      expect(response.statusCode).toBe(403);
    }
    expect(role("new@test.local")).toBeUndefined();
    expect(role(student.email)).toBe("student");
  });

  it("still needs the setup key on the same computer", async () => {
    expect((await setup("127.0.0.1", { setupKey: "wrong" })).statusCode).toBe(403);
    expect(role("new@test.local")).toBeUndefined();
  });
});
