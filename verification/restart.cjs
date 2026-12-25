// Stops a writer process between completed writes and reads the file from a new process.
// Also runs 30 socket clients in one session. From the repository root:
//   node verification/restart.cjs > out.json
// Synthetic data only. The probes stop AFTER completed synchronous writes, never within a write.
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const assert = require('node:assert/strict');
const server = createRequire(path.resolve('packages/server/package.json'));
const client = createRequire(path.resolve('packages/client/package.json'));
const [mode, dir, point, trial] = process.argv.slice(2);
const print = console.log;
console.log = () => {}; // keep the report machine-readable
const ask = async (socket, event, data) => {
  const r = await socket.timeout(30000).emitWithAck(event, data);
  assert.equal(r.success, true, event + ' ' + JSON.stringify(r.error));
  return r;
};
async function open(folder) {
  process.env.NEXTQUIZ_DATA_DIR = folder;
  const db = server('./src/db');
  await db.initDatabase();
  server('./src/db/migrations').runMigrations();
  return db;
}
function prepare(db, n, sid) {
  const d = db.getDatabase();
  for (let id=1; id<=n+1; id++)
    d.run('INSERT INTO users(id,email,name,role,password_hash) VALUES(?,?,?,?,?)',
      [id,id+'@example.invalid','Fixture '+id,id===1?'teacher':'student','unused']);
  d.run("INSERT INTO quizzes(id,teacher_id,title) VALUES('q',1,'Example')");
  for (let j=1; j<=5; j++)
    d.run("INSERT INTO questions(id,quiz_id,question_text,options,correct_answer,order_index) VALUES(?,'q',?,?,?,?)",
      ['q'+j,'Item '+j,JSON.stringify(['A','B']),j%2?'A':'B',j]);
  d.run("INSERT INTO quiz_sessions(id,quiz_id,session_code,status,settings,started_at) VALUES(?,'q','ABC123','active',?,?)",
    [sid, JSON.stringify({shuffleQuestions:true}), Date.now()]);
  db.saveDatabase();
}
const key = id => Number(id.slice(1))%2 ? 'A':'B';
async function probe() {
  const sid = 'restart-'+trial, id = 2;
  const db = await open(dir);
  const recovery = server('./src/db/recovery');
  if (mode === 'write') {
    prepare(db,1,sid);
    const run = db.run;
    let armed = false, count = 0;
    db.run = function (...args) {
      run(...args);
      if (!armed) return;
      count++;
      if (point==='log' && count===1) {
        assert.match(args[0],/INSERT INTO event_log/);
        assert.equal(args[1][0],'ANSWER_SUBMITTED');
        process.exit(71);
      }
      if (point==='state' && count===2) {
        assert.match(args[0],/UPDATE student_states SET answers/);
        process.exit(72);
      }
    };
    // Reload the modules so both capture the instrumented run function.
    delete require.cache[server.resolve('./src/db/recovery')];
    const sm = server('./src/services/state-manager');
    const order = sm.createStudentState(sid,id).question_order;
    sm.submitAnswer(sid,id,order[0],key(order[0]));
    sm.navigateQuestion(sid,id,1,{timeSpentOnCurrentQuestion:17});
    fs.writeFileSync(path.join(dir,'expected.json'),JSON.stringify(order));
    armed=true;
    sm.submitAnswer(sid,id,order[1],key(order[1]));
    assert.equal(point,'return');
    process.exit(73);
  }
  assert.equal(mode,'read');
  const order = JSON.parse(fs.readFileSync(path.join(dir,'expected.json'),'utf8'));
  const pending = db.all("SELECT event_type FROM event_log WHERE processed=0").map(x=>x.event_type);
  recovery.recoverFromCrash();
  const sm = server('./src/services/state-manager');
  const getState = () => sm.recoverStudentState(sid,id).state;
  const before = getState();
  const saved = before.answers[order[1]]?.answer === key(order[1]);
  const payload = {[order[1]]:{answer:key(order[1]),timestamp:Date.now()}};
  const first = sm.syncRecoveredAnswers(sid,id,payload).changed;
  const repeat = sm.syncRecoveredAnswers(sid,id,payload).changed;
  const after = getState();
  print(JSON.stringify({trial:+trial,point,order,pending,
    firstAnswer:before.answers[order[0]]?.answer===key(order[0]),
    sameOrder:JSON.stringify(before.question_order)===JSON.stringify(order),
    position:before.current_index,seconds:before.question_times[order[0]],secondAnswer:saved,
    firstSyncChanges:first,repeatSyncChanges:repeat,
    bothAfterSync:order.slice(0,2).every(q=>after.answers[q]?.answer===key(q)) && Object.keys(after.answers).length===2}));
  db.closeDatabase();
}
async function sockets(folder) {
  const n = 30, sid = 'group', db = await open(folder);
  prepare(db,n,sid);
  const http = require('node:http').createServer();
  const io = new (server('socket.io').Server)(http);
  server('./src/sockets')(io);
  const {sessions} = server('./src/routes/auth');
  await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
  const url = 'http://127.0.0.1:'+http.address().port;
  const connect = async id=>{
    const token = 'fixture-'+id;
    sessions.set(token,{userId:id,role:id===1?'teacher':'student',createdAt:Date.now()});
    const s = client('socket.io-client').io(url,{forceNew:true,auth:{token},reconnection:false,transports:['websocket']});
    await new Promise((resolve,reject)=>{s.once('connect',resolve);s.once('connect_error',reject);});
    return s;
  };
  const teacher = await connect(1), received=[];
  teacher.on('student:attention',x=>received.push([x.studentId,x.state,x.tabSwitchCount]));
  await ask(teacher,'room:join',{sessionId:sid});
  const students = await Promise.all(Array.from({length:n},async (_,j)=>{
    const id=j+2,s=await connect(id);
    const r=await ask(s,'student:join-session',{sessionCode:'ABC123'});
    return {id,s,order:r.questions.map(q=>q.id)};
  }));
  assert.equal(io.engine.clientsCount,n+1);
  const all = fn=>Promise.all(students.map(fn));
  await all(async ({s,order})=>{
    await ask(s,'student:submit-answer',{questionId:order[0],answer:key(order[0])});
    await ask(s,'student:navigate',{questionIndex:1,timeSpentOnCurrentQuestion:17});
    for (const state of ['away','back'])
      await ask(s,'student:attention-status',{state,source:state==='away'?'tab-hidden':'tab-visible',timestamp:Date.now()});
  });
  for(const a of students) a.s.disconnect();
  await all(async a=>{
    const {id,order}=a;
    const localAnswers = {[order[1]]:{answer:key(order[1]),timestamp:Date.now()}};
    const s=a.s=await connect(id);
    const r=await ask(s,'student:join-session',{sessionCode:'ABC123'});
    assert.equal(r.isReconnect,true);
    assert.deepEqual(r.questions.map(q=>q.id),order);
    assert.equal(r.state.current_index,1);
    assert.equal(r.state.question_times[order[0]],17);
    assert.equal(r.state.answers[order[0]].answer,key(order[0]));
    assert.equal(Object.keys(r.state.answers).length,1);
    for(let k=0;k<2;k++){
      const synced=await ask(s,'student:sync-state',{localAnswers,localQuestionTimes:{[order[0]]:8}});
      assert.equal(synced.state.question_times[order[0]],17);
      assert.equal(synced.answered_count,2);
      for(const q of order.slice(0,2)) assert.equal(synced.state.answers[q].answer,key(q));
    }
    for(let j=2;j<5;j++){
      await ask(s,'student:navigate',{questionIndex:j,timeSpentOnCurrentQuestion:10});
      await ask(s,'student:submit-answer',{questionId:order[j],answer:key(order[j])});
    }
    await ask(s,'student:finish-quiz',{});
  });
  const records = db.all('SELECT student_id,status,score,answers FROM student_states ORDER BY student_id').map(x=>({
    id:x.student_id,status:x.status,score:x.score,count:Object.keys(JSON.parse(x.answers)).length,
    attention:received.filter(r=>r[0]===x.student_id).map(r=>r.slice(1))
  }));
  assert.equal(records.length,n);
  for(const x of records) {
    assert.equal(x.status,'finished'); assert.equal(x.score,100); assert.equal(x.count,5);
    assert.deepEqual(x.attention,[['away',1],['back',1]]);
  }
  students.forEach(a=>a.s.disconnect());teacher.disconnect();
  await new Promise(resolve=>io.close(resolve));
  db.closeDatabase();
  return {students:n,items:5,attentionMessages:received.length,records};
}
async function main() {
  if (mode) return probe();
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'nextquiz-study-'));
  const results = {node:process.version,platform:[os.platform(),os.release(),os.arch()],
    sqljs:server('sql.js/package.json').version, probes:[]};
  try {
    for(let j=1;j<=12;j++) for(const [stage,expected] of [['log',71],['state',72],['return',73]]) {
      const folder=path.join(root,stage+j);
      const launch = task => spawnSync(process.execPath,[__filename,task,folder,stage,String(j)],{encoding:'utf8',timeout:30000});
      const w=launch('write');
      assert.equal(w.status,expected,String(w.error||w.stderr));
      const r=launch('read');
      assert.equal(r.status,0,String(r.error||r.stderr));
      results.probes.push(JSON.parse(r.stdout));
    }
    results.loopback=await sockets(path.join(root,'socket'));
    print(JSON.stringify(results,null,2));
  } finally {
    fs.rmSync(root,{recursive:true,force:true});
  }
}
module.exports={open,prepare};
if (require.main===module) main().catch(e=>{console.error(e);process.exit(1);});
