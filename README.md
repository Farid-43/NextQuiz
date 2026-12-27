# NextQuiz

Run a classroom quiz over a local network (LAN), even when the internet is down. One Windows computer hosts the teacher app and the quiz server. Students use a browser to sign in and enter a six-character code. They install nothing.

**[Video demo · 2 min 41 s](img_vid/NextQuiz-demo-github.mp4)** · [Download MP4 (6.8 MB)](https://github.com/Farid-43/NextQuiz/raw/refs/heads/main/img_vid/NextQuiz-demo-github.mp4)

[Install](#install) · [Run a quiz](#run-a-quiz) · [Features](#features) · [Recovery](#common-classroom-problems) · [Test results](#test-results)

## What happens when the network drops?

In the demo, Student 01 answers two questions while disconnected and then closes the tab. When the student rejoins in the same browser, the teacher’s count goes from one answer to three. The student answers a fourth question while the server is down. After it restarts, both screens show four answers.

| 0:50 · Network disconnected | 1:24 · Server restarted |
| --- | --- |
| ![The browser has saved three answers. The teacher has received one.](img_vid/NextQuiz-gallery/3-network-lost.png) | ![After sign-in, the student and teacher both see four answers.](img_vid/NextQuiz-gallery/4-recovered.png) |
| **3** saved in the browser, **1** on the server | **4** saved in the browser, **4** on the server |

**The browser saves first.** It queues each submitted answer in IndexedDB for that student and session. The server logs the change, updates the attempt in SQLite and confirms the save. The browser then removes the queued copy. [See the storage and recovery sequence](docs/ARCHITECTURE.md).

## Common classroom problems

| Situation | What NextQuiz does |
| --- | --- |
| The internet goes down | The teacher hosts the quiz on the LAN. Students can still join and submit while the LAN works. |
| A student loses the LAN connection | An open quiz can keep accepting answers locally. The browser retries when the connection returns. Reconnect to finish the quiz. |
| A tab closes, the browser crashes or a student’s computer restarts | Rejoin the active session with the same account and code. Use the **same browser profile and server address** to recover any answers still queued there. |
| A student changes computers | The server restores confirmed answers, question order and progress. Unsent work stays in the original browser. If two browsers edited the same answer, the server uses the answer times to keep the newer one. |
| The server stops | On restart, the server replays unfinished events in order. Sign in again and rejoin. If needed, choose **Start Server** in the teacher app’s tray menu. |
| Students share a computer | The browser keeps a separate queue for each student and session. If a student signs in elsewhere, NextQuiz signs them out on the first tab or device. |
| A teacher needs to check a student’s progress | The live monitor shows connection status, answer counts, last activity and when a student leaves the quiz page. An alert alone cannot establish cheating. |

## Features

### Prepare the quiz

- Write multiple-choice, true/false and short-answer questions. Assign points, attach images, enable drawing and drag questions into order.
- Preview and import questions from CSV or Excel (`.csv`, `.xls`, `.xlsx`). [Download the example question file](examples/sample_quiz_import.csv).
- Add or remove students individually or in bulk. Edit names and roll numbers, reset passwords or let students register themselves.
- Shuffle the question order per student. The order stays the same after rejoining. Generate shuffled PDF question papers for printing.

### Run the session

- Start from a waiting room. Pause, resume, add time or end the session for the class.
- Set a quiz time limit, individual question timers or both. Allow students to skip and revisit questions with **Allow Going Back**.
- Students can select an option, type a response or draw when a canvas is enabled. They can see their progress, remaining time and connection status.
- Track tab switches and returns while students are connected. Remove a student for a set time or until readmitted, and restore access early if needed.

### Grade and review

- Mark objective answers and matching short answers automatically. Review text and drawings, award partial credit and choose whether students see results.
- Reopen past sessions. Inspect the score distribution, pass rate, question-by-question performance and each student’s answers.
- Export scores to CSV or download PDF reports for one student or the whole class.

<details>
<summary>See the teacher controls and results for a simulated class</summary>

![The teacher temporarily removes a student. The student sees a countdown and the teacher can restore access.](img_vid/NextQuiz-gallery/8-teacher-control.png)

![Results for twelve simulated students, with score distribution, question analysis and individual reports.](img_vid/NextQuiz-gallery/9-results.png)

</details>

## Install

Build the installer on Windows with Git, [Node.js](https://nodejs.org) 20 or later and npm. The first build needs internet access to download dependencies. You can then copy the installer to the teacher’s computer and run quizzes offline.

```bash
git clone https://github.com/Farid-43/NextQuiz.git
cd NextQuiz
npm ci
npm ci --prefix packages/teacher-app/renderer
```

### Build the teacher app

```bash
npm run build:teacher
```

Run the installer from `packages/teacher-app/dist` on the teacher’s computer. It includes the server and the student web app. The teacher does not need a separate Node.js installation.

### Or run the server without the desktop app

```bash
npm run build:client
npm start
```

This starts the server and student page at `http://localhost:3000`. The terminal lists the LAN addresses for other computers. Use the desktop app for the teacher dashboard.

## Run a quiz

1. Connect the teacher's computer and the student computers to the same network. Internet access is not needed.
2. Start **NextQuiz Teacher**. Choose **New Teacher** the first time and enter the [setup key](#settings).
3. Add students under **Students**, or let them register on the student page.
4. Create and save a quiz. Add questions or import the [sample CSV](examples/sample_quiz_import.csv).
5. Start a session. The app shows a six-character code and the address for students, for example `http://192.168.1.100:3000`.
6. Students open the address, sign in, enter the code and wait. Start the quiz from the live monitor.
7. End the session, grade any short answers, and export the results.

If students cannot open the page, allow the app through Windows Firewall on private networks and check that both computers are on the same subnet.

**Try recovery with a test account.** Answer a multiple-choice question and wait for the teacher’s count to increase. Close the tab and rejoin the same active quiz. Check that the selection and question order match and that the countdown has continued.

## Settings

Set these as environment variables before starting the app or server.

| Variable | Default | Purpose |
| --- | --- | --- |
| `TEACHER_SETUP_KEY` | `nextquiz-setup-2026` | Key needed to register a teacher account |
| `NEXTQUIZ_DATA_DIR` | `packages/server/data`, or the app's data folder once installed | Database and uploaded images |
| `PORT` | `3000` | Server port when run with `npm start` |
| `MAX_IMAGE_SIZE_MB` | `2` | Largest question image |

## Security

- Teacher accounts can be created only on the computer that runs the server, so students cannot register as teachers over the network. The default setup key is public. Change it if other people use that computer.
- Traffic uses plain HTTP. Use a network you control.
- The browser reports when the quiz page becomes hidden or visible. Minimising the window can trigger the same alert as switching tabs. Events are not recorded while the student is disconnected.

## Limits

- The teacher’s computer is a single point of failure. After a session, stop the server and back up `nextquiz.db` and `uploads/questions/`. The automated tests cover process crashes, not physical power cuts or disk damage.
- Clearing site data or closing the last private window can erase unsent work. A student who reopens the page after the session ends cannot send queued answers.
- For short answers, click **Next** or **Finish** to save the text. Closing the tab while typing can lose the draft.
- With **Allow Going Back**, reloading the page can remove the lock on previously answered questions.
- The server rewrites the database for each answer. Large files and drawings can slow responses. At startup, it removes processed events older than seven days, keeping attempts, results and visibility events. See [response times by database size](verification/README.md).
- If the database grows beyond about 2 MB, consider archiving it between courses. Stop the server and keep a complete backup first. Starting with a fresh database means adding accounts and quizzes again.
- To keep the full event history for research, copy `nextquiz.db` within seven days of a session.
- Synchronise student clocks before a timed quiz. The quiz deadline continues during disconnections and pauses. The teacher can extend it.
- A page that stays open through the end of a session can still send earlier answers on reconnection. The server uses timing information from the student device. Marks may change until the student receives their results.

## Test results

In a university computer lab, we hosted a quiz on the teacher’s PC and joined from student PCs over the LAN. We saw saved answers return after rejoining and alerts appear when students switched tabs. We did not record measurements during that walkthrough. The lab figures in the video are estimates.

The table reports **automated tests with simulated students on one computer**.

| Test | Recorded result for v1.0.0 |
| --- | --- |
| Eight browser interruption scenarios, ten runs each | Both expected answer values were present in all 80 runs, including a short answer saved with **Next**. |
| 20 server stops with 30 simulated students | All 1,536 confirmed answers checked after restart were present. All 600 attempts finished with the expected scores. |
| Server stopped at three stages of saving an answer | The interrupted answer was recovered in 36 of 36 trials. |
| 20 browser tab switches | The teacher received 20 departures and 20 returns. |
| Simulated classes of 10, 30, 60 and 100 students | The server acknowledged all 12,000 submissions across 24 runs. |

[Reproduce the tests](verification/README.md) · [Inspect the recorded results](verification/results/) · [Review the limits](#limits)

## Develop and test

```bash
npm run dev                 # server on :3000 and student client on :5173
npm run dev:teacher-full    # or: teacher app, its interface and a watched student build (Windows)
npm test                    # server tests
```

Use one `dev` command at a time, because the teacher app starts its own server on port 3000. **Use `node packages/server/seed.js` only with a disposable development database.** It deletes existing development data before loading example accounts and results.

| Folder | Contents |
| --- | --- |
| `packages/server` | Fastify and Socket.IO server, database, event log and tests |
| `packages/client` | Student web client (React) |
| `packages/teacher-app` | Electron app, with its interface in `renderer` |
| `verification` | Interruption, crash and load tests with their results |
| `docs` | [Architecture](docs/ARCHITECTURE.md), storage, recovery and message reference |

## Authors, licence and support

NextQuiz was written by Farid Ahmed Patwary and Md. Torikul Islam at the Department of Computer Science and Engineering, Khulna University of Engineering & Technology (KUET), supervised by Sk. Imran Hossain.

It is released under the [MIT License](LICENSE.txt). To cite it, use [CITATION.cff](CITATION.cff). For help, open an issue or write to faridpatwary2020@gmail.com.
