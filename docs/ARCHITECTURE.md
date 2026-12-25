# Architecture

![Components and data flow](images/architecture.png)

The Electron app (`packages/teacher-app/main.js`) starts the server (`packages/server/src/index.js`) as a child process and restarts it if it exits with an error code. The tray menu can also start it. The server delivers the built student client, the REST API under `/api`, question images under `/media/questions/` and the Socket.IO connection, all on one port.

## Where an answer is stored

| Copy | Location | Written |
| --- | --- | --- |
| Browser queue | IndexedDB table `pendingActions` | Before the answer is sent, even while online |
| Browser snapshot | IndexedDB, through `quizStore.saveStateLocally` | After each answer, on navigation and every 30 seconds on timed questions |
| Server event | `event_log` row with `processed = 0` | Before the attempt is changed |
| Server attempt | `student_states` row | After the event |

The server sends its acknowledgement after all three server writes (event, attempt, processed mark) have reached the file. The client then deletes the queued copy. Queued work is labelled with the student and session, so two students who share a computer never send each other's answers.

`student_states` holds one row per student and session: `question_order`, `current_index`, `answers`, `question_times`, `status`, `score`, `manual_grades` and `results_seen`.

## Writing the database

[sql.js](https://sql.js.org) keeps the SQLite database in memory. After each write, `saveDatabase` (`packages/server/src/db/index.js`) exports the whole database to `nextquiz.db.tmp`, flushes it and renames it over `nextquiz.db`. A crash during a write therefore leaves the previous complete file. If Windows refuses the rename because another program holds the file, the server tries again for up to half a second. The cost of a write grows with the size of the database.

`cleanupOldEvents` runs at each start, after recovery. It removes processed events older than seven days, because their effect is already in `student_states`, and compacts the file. Departures and returns are kept, because the monitor and the results count them from the log.

## Recovery

**Server start.** `recoverFromCrash` (`packages/server/src/db/recovery.js`) replays unprocessed events in the order they were written. Replaying an event twice gives the same result. A pending event is skipped if a later event of the same kind (for answers, on the same question) has already been applied. An event that cannot be applied is reported and left unprocessed.

**Student joins again.** `joinSession` (`packages/client/src/services/socket.js`):

1. The server finds the existing attempt and returns the questions in the stored order, with the saved answers, position and times.
2. The client sends queued answers and navigation for that student and session. If the session is paused, it waits until the session resumes.
3. The client requests the state again and displays it. For time spent on a question, the larger of the two values is kept.

**Two computers.** Each browser has a random ID, which is stored with every answer. If a waiting answer comes from another browser than the stored one, the newer of the two is kept. Student clocks can be wrong, so the server uses only the age of the waiting answer (`sentAt` minus `timestamp`, both from the student's clock).

**After the end.** Unconfirmed answers in a page that is still open are sent when it reconnects. The server accepts those given before the session ended. Once it has sent a student the results, `student_states.results_seen` is set and the attempt can no longer change.

**Question order.** On first entry, a Fisher–Yates shuffle seeded with the session and student identifiers sets the order. The order is then stored, so later code changes cannot alter it.

**Time.** The quiz countdown is the server's start time plus the limit, compared with the student computer's clock. Pausing a session does not move the deadline. The teacher can extend the time.

**Sign-in.** Login tokens are kept in memory. After a server restart, students and the teacher sign in again.

## Socket messages

Clients connect with `auth: { token, device }`. The token comes from `POST /api/auth/login`, and `device` is the random browser ID, sent by students only. Requests are acknowledged with `{ success, ... }`.

| Student sends | Purpose |
| --- | --- |
| `student:join-session` | Join or rejoin with a session code |
| `student:submit-answer` | Save one answer |
| `student:navigate` | Move to another question |
| `student:sync-question-time` | Report time spent, not acknowledged |
| `student:sync-state` | Send recovered work and read the stored attempt |
| `student:attention-status` | Report that the page was hidden or shown |
| `student:finish-quiz` | Submit the quiz |

| Teacher receives | When |
| --- | --- |
| `student:joined`, `student:disconnected`, `student:finished` | A student's connection or status changes |
| `student:answered` | An answer is saved |
| `student:attention` | A student leaves or returns, with the running count |
| `stats:update` | Regularly, after `teacher:subscribe-stats` |

| Student receives | When |
| --- | --- |
| `quiz:started`, `quiz:paused`, `quiz:resumed`, `quiz:ended` | The teacher controls the session |
| `quiz:time-extended` | The teacher adds time |
| `session:kicked`, `session:unkicked` | The teacher removes or readmits the student |
| `auth:replaced` | The account signed in on another computer |
