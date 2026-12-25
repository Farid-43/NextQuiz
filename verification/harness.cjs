// Shared helpers. Starts the real server entry point (packages/server/src/index.js)
// as a separate process on a temporary data directory, with synthetic accounts only.
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const { createRequire } = require('node:module');
const { setTimeout: wait } = require('node:timers/promises');

const repo = path.resolve(__dirname, '..');
const server = createRequire(path.join(repo, 'packages/server/package.json'));
const client = createRequire(path.join(repo, 'packages/client/package.json'));
const PASSWORD = 'synthetic-only';
const correct = i => (i % 2 ? 'A' : 'B');

// Build the database first, in this process, then close it before the server opens it.
// type: question type. pastMiB: size of made-up event records from earlier quizzes.
async function fixture(dir, { students, items, settings = {}, code = 'ABC123', type = 'multiple_choice', pastMiB = 0 }) {
  process.env.NEXTQUIZ_DATA_DIR = dir;
  const log = console.log;
  console.log = () => {};
  try {
    const db = server('./src/db');
    await db.initDatabase();
    server('./src/db/migrations').runMigrations();
    const d = db.getDatabase();
    const hash = server('bcryptjs').hashSync(PASSWORD, 4);
    d.run("INSERT INTO users(id,email,name,role,password_hash) VALUES(1,'teacher@example.invalid','Example Teacher','teacher',?)", [hash]);
    for (let i = 1; i <= students; i++)
      d.run("INSERT INTO users(id,email,name,role,password_hash) VALUES(?,?,?,'student',?)",
        [i + 1, `s${i}@example.invalid`, `Student ${String(i).padStart(2, '0')}`, hash]);
    d.run("INSERT INTO quizzes(id,teacher_id,title) VALUES('quiz',1,'Example quiz')");
    for (let i = 1; i <= items; i++)
      d.run("INSERT INTO questions(id,quiz_id,type,question_text,options,correct_answer,order_index) VALUES(?,'quiz',?,?,?,?,?)",
        ['q' + i, type, 'Example question ' + i, type === 'multiple_choice' ? '["Option one","Option two","Option three","Option four"]' : '[]', correct(i), i]);
    d.run("INSERT INTO quiz_sessions(id,quiz_id,session_code,status,settings,started_at) VALUES('session','quiz',?,'active',?,?)",
      [code, JSON.stringify({ shuffleQuestions: true, showResults: true, ...settings }), Date.now()]);
    if (pastMiB) {
      const record = JSON.stringify({ questionId: 'past-question', answer: 'A', drawing_data: null, timestamp: Date.now(), version: 2 });
      const insert = d.prepare("INSERT INTO event_log(event_type,session_id,student_id,payload,processed,created_at) VALUES('ANSWER_SUBMITTED','past',2,?,1,?)");
      d.run('BEGIN');
      for (let i = 0; i < pastMiB * 2 ** 20 / 147; i++) insert.run([record, Date.now()]);
      d.run('COMMIT');
      insert.free();
    }
    db.closeDatabase();
  } finally {
    console.log = log;
  }
}

// Random start, so that test processes running side by side do not pick the same port.
const freePort = async () => {
  for (;;) {
    const port = 20000 + Math.floor(Math.random() * 25000);
    const free = await new Promise(resolve => {
      const s = net.createServer().once('error', () => resolve(false));
      s.listen(port, '0.0.0.0', () => s.close(() => resolve(true)));
    });
    if (free) return port;
  }
};

async function startServer(dir, port) {
  const child = spawn(process.execPath, [path.join(repo, 'packages/server/src/index.js')],
    { cwd: repo, env: { ...process.env, NEXTQUIZ_DATA_DIR: dir, PORT: String(port), NODE_ENV: 'production' } });
  let out = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Server did not start\n' + out.slice(-2000))), 30000);
    const read = b => { out = (out + b).slice(-20000); if (out.includes('Server ready')) { clearTimeout(timer); resolve(); } };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.once('exit', c => { clearTimeout(timer); reject(Error('Server exited ' + c + '\n' + out.slice(-2000))); });
  });
  return child;
}

// On Windows this is TerminateProcess, so no shutdown handler runs.
const kill = child => new Promise(resolve => {
  if (child.exitCode !== null || child.signalCode) return resolve();
  child.once('exit', resolve);
  child.kill('SIGKILL');
});

async function login(url, email) {
  const r = await fetch(url + '/api/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });
  const body = await r.json();
  if (!body.token) throw Error('Login failed ' + JSON.stringify(body));
  return body.token;
}

async function connect(url, token) {
  const s = client('socket.io-client').io(url, { forceNew: true, auth: { token }, reconnection: false, transports: ['websocket'] });
  await new Promise((resolve, reject) => { s.once('connect', resolve); s.once('connect_error', reject); });
  return s;
}

async function ask(socket, event, data, ms = 30000) {
  const r = await socket.timeout(ms).emitWithAck(event, data);
  if (!r.success) throw Error(event + ': ' + r.error);
  return r;
}

const tempDir = name => fs.mkdtempSync(path.join(os.tmpdir(), 'nextquiz-' + name + '-'));
const remove = dir => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil(p / 100 * sorted.length) - 1)];
const between = (a, b) => a + Math.random() * (b - a);
const environment = () => ({ node: process.version, os: `${os.type()} ${os.release()} ${os.arch()}`, cpu: os.cpus()[0].model.trim(),
  logicalCpus: os.cpus().length, memoryGiB: Math.round(os.totalmem() / 2 ** 30), sqljs: server('sql.js/package.json').version });

module.exports = { repo, server, client, correct, fixture, freePort, startServer, kill, login, connect, ask, wait, tempDir, remove, percentile, between, environment };
