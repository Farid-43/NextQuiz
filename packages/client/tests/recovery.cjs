// From the repository root, with Playwright and Chrome available:
// node packages/client/tests/recovery.cjs
// Runs against a temporary database and an isolated, persistent Chrome profile.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createRequire } = require("node:module");
const { setTimeout: delay } = require("node:timers/promises");
const { chromium } = require("playwright");
const server = createRequire(path.resolve(__dirname, "../../server/package.json"));
const db = server("./src/db");
const { getStudentState } = server("./src/services/state-manager");

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nextquiz-rejoin-"));
  process.env.NEXTQUIZ_DATA_DIR = root;
  const app = server("fastify")();
  let context, page, io, offline = false;
  try {
    const { build } = await import("vite");
    const outDir = path.join(root, "dist");
    await build({ root: path.resolve(__dirname, ".."), logLevel: "error",
      build: { outDir, emptyOutDir: false } });
    await db.initDatabase();
    server("./src/db/migrations").runMigrations();
    db.exec(`
      INSERT INTO users(id,email,name,password_hash,role) VALUES
        (1,'t@example.invalid','Teacher','unused','teacher'),
        (2,'a@example.invalid','Student A','unused','student'),
        (3,'b@example.invalid','Student B','unused','student');
      INSERT INTO quizzes(id, teacher_id, title) VALUES ('quiz',1,'Example');
      INSERT INTO questions(id,quiz_id,question_text,options,correct_answer,order_index)
      VALUES ('first','quiz','First','["Red","Blue"]','B',0),
             ('second','quiz','Second','["Red","Blue"]','A',1);
      INSERT INTO quiz_sessions(id,quiz_id,session_code,status,settings)
      VALUES ('one','quiz','QUIZ01','active','{"shuffleQuestions":false}'),
             ('two','quiz','QUIZ02','active','{"shuffleQuestions":false}');
    `);
    db.run("UPDATE users SET password_hash=? WHERE role='student'",
      [server("bcryptjs").hashSync("synthetic", 6)]);
    app.register(server("@fastify/static"), {root: outDir});
    app.register(server("./src/routes/auth"), {prefix: "/api/auth"});
    io = new (server("socket.io").Server)(app.server, {
      allowRequest: (_, done) => done(null, !offline),
    });
    server("./src/sockets")(io);
    const url = await app.listen({port: 0, host: "127.0.0.1"});

    async function openBrowser() {
      context = await chromium.launchPersistentContext(path.join(root, "profile"),
        {channel:"chrome", headless:true});
      await context.route("**/*", r => r.request().url().startsWith(url + "/") ? r.continue() : r.abort());
      context.setDefaultTimeout(12000);
    }
    async function join(name, code) {
      page = await context.newPage();
      await page.goto(url);
      await page.locator("#email,.code-input").first().waitFor();
      if (await page.locator("#email").isVisible()) {
        await page.fill("#email", name + "@example.invalid");
        await page.fill("#password","synthetic");
        await page.click(".login-form button[type=submit]");
      }
      await page.fill(".code-input",code);
      await page.click(".join-btn");
    }
    async function logoutFromLobby() {
      await page.close();
      page = await context.newPage();
      await page.goto(url);
      await page.click(".logout-btn");
      await page.locator("#email").waitFor();
      await page.close();
    }
    const state = () => getStudentState("one", 2);
    const waitFor = async check => {
      for (let i = 0; i < 100; ++i) {
        if (check()) return;
        await delay(100);
      }
      throw Error("Timed out waiting for persistence");
    };

    await openBrowser();
    await join("a","QUIZ01");
    await page.locator(".question-text").waitFor();
    offline = true;
    for (const client of io.sockets.sockets.values()) client.conn.close();
    await page.getByText(/Disconnected from server|Reconnecting|You're offline/i).first().waitFor();
    await page.locator(".option").first().click();
    await page.locator(".option").last().click();
    await page.click(".nav-btn.next");
    await page.locator(".question-position",{hasText:"Question 2"}).waitFor();
    await page.locator(".option").first().click();
    await page.locator(".option.selected").waitFor();
    await delay(500);
    assert.deepEqual(state().answers, {});
    await context.close();
    offline = false;
    await openBrowser();

    // Same student and question IDs, different session. No work can leak.
    await join("a","QUIZ02");
    await page.locator(".question-text").waitFor();
    assert.deepEqual(getStudentState("two",2).answers, {});
    await logoutFromLobby();

    // Same session but another user on this machine. Their finish must
    // not be blocked by the original user's pending actions.
    await join("b","QUIZ01");
    await page.locator(".question-text").waitFor();
    assert.deepEqual(getStudentState("one",3).answers, {});
    await page.locator(".option").first().click();
    await page.click(".nav-btn.next");
    await page.locator(".nav-btn.finish").waitFor();
    await page.locator(".option").last().click();
    await page.click(".nav-btn.finish");
    await waitFor(() => getStudentState("one",3).status === "finished");
    assert.equal(getStudentState("one",3).score,0);
    await logoutFromLobby();

    db.run("UPDATE quiz_sessions SET status='paused' WHERE id='one'");
    await join("a","QUIZ01");
    await page.locator(".quiz-paused").waitFor();
    assert.deepEqual(state().answers, {});
    db.run("UPDATE quiz_sessions SET status='active' WHERE id='one'");
    io.to("session:one").emit("quiz:resumed", {timestamp:Date.now()});
    await waitFor(() => state().answers.second?.answer === "A");
    await page.locator(".progress-text",{hasText:"2 / 2"}).waitFor();
    assert.equal(state().answers.first.answer, "B");
    assert.equal(state().current_index,1);
    assert.equal(await page.locator(".option.selected .option-letter").innerText(),"A");
    await page.click(".nav-btn.finish");
    await waitFor(() => state().status === "finished");
    assert.equal(state().score,100);
    assert.deepEqual(getStudentState("two",2).answers,{});
    console.log("PASS: profile restart, offline edits, queued navigation, session and account isolation, pause/resume, finish and grading");
  } catch (error) {
    if (page && !page.isClosed()) console.error(await page.locator("body").innerText().catch(() => ""));
    throw error;
  } finally {
    if (context) await context.close();
    if (io) await new Promise(resolve => io.close(resolve));
    await app.close();
    db.closeDatabase();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:3});
  }
}
main().catch(e => {console.error(e);process.exitCode=1;});
