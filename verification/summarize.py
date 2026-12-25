# Prints the totals reported in verification/README.md from the saved result files.
#   python verification/summarize.py
import glob, json
from collections import defaultdict
from pathlib import Path

results = Path(__file__).parent / 'results'
load = lambda pattern: [json.load(open(f)) for f in sorted(glob.glob(str(results / pattern)))]


def browser(pattern):
    rows = defaultdict(list)
    for d in load(pattern):
        for r in d['results']:
            rows[r['scenario']].append(r)
    for name, runs in rows.items():
        both = sum(len(r['stored']) == 2 for r in runs)
        clock = max(abs(r['clockErrorSeconds']) for r in runs)
        seen = {f"{r['position']}, {''.join(r['selected']) or 'nothing'} selected" for r in runs}
        print(f'  {name:55} both answers stored {both}/{len(runs)}  student sees {" / ".join(seen)}  largest clock error {clock} s')


def restart(pattern):
    for d in load(pattern):
        for point in ('log', 'state', 'return'):
            runs = [p for p in d['probes'] if p['point'] == point]
            print(f"  stopped after {point:7} second answer kept {sum(p['secondAnswer'] for p in runs)}/{len(runs)}")


print('Student browser, current revision'); browser('browser-*.json')
print('Student browser, revision a952f23'); browser('earlier-revision/browser-*.json')
print('Known limits, current revision (stored answers)')
for d in load('limits-*.json'):
    print(f"  {d['results'][0]['scenario']}:", [r['stored'] for r in d['results']])
print('Writer stopped between saves, current revision'); restart('restart.json')
print('Writer stopped between saves, revision a952f23'); restart('earlier-revision/restart.json')

runs = [r for d in load('crash-*.json') for r in d['runs']]
if runs:
    total = lambda k: sum(r[k] for r in runs)
    print(f'Server killed during a quiz: {len(runs)} trials')
    print(f"  acknowledged answers present {total('present')}/{total('acknowledged')}")
    print(f"  not acknowledged {total('unacknowledged')}, of which already stored {total('unacknowledgedPresent')}")
    print(f"  same question order {total('sameOrder')}, finished with exactly the answers given {total('completed')}")
    ms = sorted(r['restartMs'] for r in runs)
    print(f'  restart {ms[0]} to {ms[-1]} ms, median {ms[len(ms) // 2]} ms')
    print('  errors before the kill', [e for r in runs for e in r['errorsBeforeKill']])

groups = defaultdict(list)
for d in load('load-*.json'):
    groups[d['mode'], d['students']].append(d)
print('Acknowledgement time (ms)')
for (mode, n), ds in sorted(groups.items()):
    span = lambda k: ' / '.join(str(round(d['ackMs'][k])) for d in ds)
    print(f"  {mode:6} {n:4} students  answers {sum(d['acknowledged'] for d in ds)}/{sum(d['submitted'] for d in ds)}  median {span('p50')}  95th percentile {span('p95')}")

sizes = defaultdict(list)
for d in load('size-*.json'):
    sizes[round(d['databaseKiB'][0] / 1024)].append(d)
print('Acknowledgement time by database size, 30 students (ms)')
for mib, ds in sorted(sizes.items()):
    span = lambda k: ' / '.join(str(round(d['ackMs'][k])) for d in ds)
    print(f"  {mib:3} MiB  answers {sum(d['acknowledged'] for d in ds)}/{sum(d['submitted'] for d in ds)}  median {span('p50')}  95th percentile {span('p95')}")

for d in load('visibility.json'):
    print(f"Tab switches {d['switches']}: away {d['away']}, back {d['back']}, notice median {d['noticeMs']['p50']} ms, longest {d['noticeMs']['max']} ms")
