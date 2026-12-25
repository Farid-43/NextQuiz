# NextQuiz

NextQuiz runs classroom quizzes over a local area network with no internet connection. The teacher installs a desktop app on one Windows computer. Students open a web page on any computer on the same network, sign in and enter a session code.

It is built for computer labs where the internet, the network or the power can fail during a quiz. A student who is interrupted can sign in again, on the same computer or another one, and get back the same question order, saved answers and time.

![Teacher live monitor](docs/images/live-monitor.png)

## Features

**For the teacher**

- Create quizzes with multiple-choice, true/false and short-answer questions, with images and an optional drawing canvas
- Import questions from `.csv`, `.xlsx` or `.xls` files ([example](examples/sample_quiz_import.csv))
- Give each student a different, repeatable question order
- Set a time limit for the quiz and for single questions, and extend the time during a session
- Watch progress live, see when a student leaves the quiz tab, pause the quiz, and remove or readmit a student
- Review short answers by hand, and export results as CSV or PDF

**When something goes wrong**

| Interruption | What happens |
| --- | --- |
| The student's tab, browser or computer closes | The student joins again and continues from the same question |
| The network drops | Answers are stored in the browser and sent when the connection returns |
| The student moves to another computer | Every answer that reached the teacher's computer is restored |
| The server process stops | On restart it replays unfinished work from its event log. Students sign in again. If the app does not restart it, choose **Start Server** in the tray menu |

These cases are tested. See [verification](verification/README.md) for the scripts, results and limits.

## Install

You need [Node.js](https://nodejs.org) 20 or later. The installer build targets Windows.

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

The installer is written to `packages/teacher-app/dist`. Run it on the teacher's computer. That computer then needs neither Node.js nor internet access.

### Or run the server without the desktop app

```bash
npm run build:client
npm start
```

The student page is then at `http://localhost:3000`, and the terminal lists the addresses that other computers can use.

## Run a quiz

1. Connect the teacher's computer and the student computers to the same network. Internet access is not needed.
2. Start **NextQuiz Teacher**. Choose **New Teacher** the first time and enter the setup key (see [Security](#security)).
3. Add students under **Students**, or let them register on the student page.
4. Create a quiz, or import `examples/sample_quiz_import.csv`.
5. Start a session. The app shows a six-character code and the address for students, for example `http://192.168.1.100:3000`.
6. Students open the address, sign in, enter the code and wait. Start the quiz from the live monitor.
7. End the session, grade any short answers, and export the results.

If students cannot open the page, allow the app through Windows Firewall on private networks and check that both computers are on the same subnet.

**To see recovery work:** answer a question as a student, close the tab, open the address again and enter the same code.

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
- Leaving the quiz tab is a signal, not proof of misconduct. Closing a tab or minimising a window looks the same, and events are not recorded while a student is disconnected.

## Limits

- The teacher's computer is a single point of failure. Back up `nextquiz.db` after each session.
- Students need the network to sign in and to submit the quiz.
- Unsent answers are held in one browser profile. They are lost if site data is cleared or in a private window, and they are not sent if the session has ended before the student rejoins.
- Text typed into a short answer is stored when the student clicks **Next** or **Finish**, not while typing.
- The server rewrites the whole database for every answer, so responses slow down as `nextquiz.db` grows. When the app starts, it removes event records older than seven days. Answers, results and the count of departures stay. A ten-question multiple-choice quiz with 30 students then takes about 0.03 MB, but drawings take much more. See [verification](verification/README.md) for measured times.
- If the file still passes about 2 MB, close the app and move it to an archive folder. The app then starts with an empty database, so quizzes and accounts must be added again.
- To keep the full event history for research, copy `nextquiz.db` within seven days of a session.
- Countdown timers use each student computer's own clock. Check that the clocks agree before a timed quiz.
- If a disconnected student's page is still open when the session ends, answers given before the end are added when it reconnects. That student's mark can therefore change after the end. Answers given after the end are refused, and nothing changes once a student has seen the results.

## Develop and test

```bash
npm run dev                 # server on :3000 and student client on :5173
npm run dev:teacher-full    # or: teacher app, its interface and a watched student build (Windows)
npm test                    # server tests
```

Use one `dev` command at a time, because the teacher app starts its own server on port 3000. `node packages/server/seed.js` fills an empty development database with made-up accounts and results. It deletes any existing development database first.

| Folder | Contents |
| --- | --- |
| `packages/server` | Fastify and Socket.IO server, database, event log and tests |
| `packages/client` | Student web client (React) |
| `packages/teacher-app` | Electron app, with its interface in `renderer` |
| `verification` | Interruption, crash and load tests with their results |
| `docs` | [Architecture](docs/ARCHITECTURE.md): storage, recovery and message reference |

## Authors, licence and support

NextQuiz was written by Farid Ahmed Patwary and Md. Torikul Islam at the Department of Computer Science and Engineering, Khulna University of Engineering & Technology (KUET), supervised by Sk. Imran Hossain.

It is released under the [MIT License](LICENSE.txt). To cite it, use [CITATION.cff](CITATION.cff). For help, open an issue or write to faridpatwary2020@gmail.com.
