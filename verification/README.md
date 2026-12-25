# Interruption, crash and load tests

These scripts start the real server (`packages/server/src/index.js`) on a temporary data folder and use the built student page. They create synthetic accounts only and never open your own database.

## Results

| Test | Script | Result for v1.0.0 | Result for revision `a952f23` |
| --- | --- | --- | --- |
| Tab closed after saving | `browser.cjs` | 10 of 10 kept both answers | 5 of 5 |
| Student moves to a new browser profile | `browser.cjs` | 10 of 10 | 5 of 5 |
| Link lost, tab stays open | `browser.cjs` | 10 of 10 | 5 of 5 |
| Link lost, then tab closed | `browser.cjs` | 10 of 10 | **0 of 5** |
| Link lost, then browser crashed | `browser.cjs` | 10 of 10 | **0 of 5** |
| Server killed and restarted | `browser.cjs` | 10 of 10 | **0 of 5** |
| Link lost, typed answer, Next, then tab closed | `browser.cjs` | 10 of 10 | **0 of 5** |
| Link lost, newer answer given on another computer, then back to the first | `browser.cjs` | 10 of 10 kept the newer answer | 5 of 5 |
| Server killed while 30 students answer, 20 trials | `crash.cjs` | 1,536 of 1,536 acknowledged answers present | not run |
| Stopped after the event was saved | `restart.cjs` | 12 of 12 answers recovered | **0 of 12** |
| Stopped after the attempt was saved | `restart.cjs` | 12 of 12 | 12 of 12 |
| Stopped after the submission returned | `restart.cjs` | 12 of 12 | 12 of 12 |
| 20 tab switches | `visibility.cjs` | 20 departures and 20 returns received | not run |

One scenario records a known limit: text typed into a short answer is lost if the tab closes before **Next** is clicked (5 of 5 runs).

Time from sending an answer to its acknowledgement, with 30 students who wait 2 to 6 s between answers (middle value of three runs):

| Database at the start | Median | 95th percentile |
| --- | --- | --- |
| 0.1 MB | 15 ms | 25 ms |
| 2 MB | 25 ms | 82 ms |
| 5 MB | 46 ms | 380 ms |
| 10 MB | 410 ms | 5,120 ms |

No answer was lost in these runs. The server rewrites the whole database three times for each answer, which explains the growth. A quiz with 30 students and ten multiple-choice questions added 0.12 MB, and 0.03 MB remained after its old events had been removed (`growth.cjs`).

The times depend strongly on what else the computer is doing. `results/first-set` holds the response times of an earlier set of runs, made on the same computer with a slightly older version. For 100 students its median was 469 ms, compared with 23 ms in the final set. Run one after the other, the two versions were equally fast.

`python verification/summarize.py` prints these totals and the response times from the files in `results`. The server test suites run separately with `npm test`.

Measured on 25 and 26 December 2026 with Windows 11 (10.0.26300), an Intel Core i5-1135G7, 16 GB of memory, an NVMe solid-state drive, Node.js 24.21.0, sql.js 1.13.0, Chrome 159.0.8154.113 and Playwright 1.62.1.

## Run the tests

From the repository root, after `npm ci`:

```bash
npm run build:client

node verification/restart.cjs > restart.json
node verification/crash.cjs 5 30 > crash.json          # trials, students
node verification/load.cjs 30 timed 10 > load.json     # students, pace, questions
node verification/growth.cjs 30 10 > growth.json       # students, questions
node verification/load.cjs 30 timed 5 10 > size.json   # the same with 10 MiB of earlier records

# These two need Google Chrome and Playwright
npm install --no-save playwright@1.62.1
node verification/browser.cjs 10 > browser.json        # runs per scenario
node verification/browser.cjs 5 "browser crashed"      # one scenario, chosen by part of its name
node verification/browser.cjs 5 limit                  # the known limit
node verification/visibility.cjs 20 > visibility.json  # tab switches
```

Run the load test alone, because other work on the computer changes the times. Set `CHROME_PATH` for `visibility.cjs` if Chrome is not in its usual Windows folder.

To repeat the tests on the earlier revision, check out `a952f23` in a second folder, copy this `verification` folder into it, and run the same commands there.

## What each script does

- **`browser.cjs`** drives the student page in Chrome through eight interruptions. A small TCP relay stands in for the network cable. The script reads the stored answers through the teacher's results route, not through the student's connection.
- **`crash.cjs`** lets a class answer quickly, kills the server process at a random moment, restarts it and compares every acknowledged answer with what the student gets back. It then sends the unacknowledged answers again, as the student page does, answers the open questions, and checks that each finished attempt holds exactly the answers given.
- **`restart.cjs`** stops a writer process directly after each of the three saves that belong to one answer, then reads the file from a new process. It also runs 30 socket clients through one session.
- **`load.cjs`** measures the time from sending an answer to its acknowledgement. `timed` waits 2 to 6 s between answers and reports question time every 3 s. `burst` sends each question's answers from all students at once.
- **`growth.cjs`** plays one quiz and measures the database before it, after it, and after its events have been made eight days old and removed.
- **`visibility.cjs`** switches tabs in Chrome and counts the notices that the teacher receives.

To add an interruption, add a function to `scenarios` in `browser.cjs`.

## Limits

- The students, the server and the relay share one computer. The results do not include real network delay or loss.
- The tests stop processes. They do not cut power, and they do not damage files.
- Drawings, pausing and per-question time limits are not part of these scripts. `packages/client/tests/recovery.cjs` covers a pause.
- Chrome keeps helper processes for a short time after a crash (1.3 to 4.9 s here), and these still hold the browser profile. The crash scenario waits until they have ended. In an earlier version it reopened Chrome after 0.5 s, and the browser storage then sometimes failed to open until the page was loaded again.
- `results/crash-four-at-once` holds a first set of 20 server-kill trials, run with four copies of the script at the same time. All 1,033 acknowledged answers were present. In this set the last check was weaker, because the script answered every question again before finishing. Three simulated students reported an error before the kill. That version did not record the message, and the errors did not occur again with two copies at a time.
- On a hard disk, 4 of 4 load runs failed at first because Windows refused to replace the database file (`EPERM`) while another program held it for about 1 to 2 ms. The runs on the solid-state drive had no such error. An answer refused in this way stays queued in the browser. If the student then changes it and the server restarts before the student submits the quiz, the older answer can return.
