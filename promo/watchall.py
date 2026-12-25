"""Runs watch.py over a whole recording in parallel parts and puts the results together: watchall.py <film.mp4> <out.json> <start of the piece in the film> [workers]. Prints doubled pictures, jumps and the strongest blinks."""
import sys, json, os, subprocess, time, av
src, out, off = sys.argv[1], sys.argv[2], float(sys.argv[3]); K = int(sys.argv[4]) if len(sys.argv) > 4 else 8
b = av.open(src); s = b.streams.video[0]; T = s.frames / float(s.average_rate); b.close(); N = K * 2; todo = [(i, T * i / N, T * (i + 1) / N) for i in range(N)]; run = []; t0 = time.time(); here = os.path.dirname(os.path.abspath(__file__))
while todo or run:
    while todo and len(run) < K: i, p, q = todo.pop(0); run.append(subprocess.Popen([sys.executable, here + '/watch.py', src, f'{out}.{i}', str(p), str(q), str(off)], stdout=subprocess.DEVNULL))
    run = [r for r in run if r.poll() is None]; time.sleep(0.1)
A = {'twice': [], 'jump': [], 'blink': []}; calm = {}
for i in range(N): J = json.load(open(f'{out}.{i}')); [A[k].extend(J[k]) for k in A]; calm.update({round(t * 60): v for t, v in zip(J['time'], J['res'])}); os.remove(f'{out}.{i}')
A['blink'] = [q for q in A['blink'] if calm.get(round(q[1] * 60), 9) < 1.6] # in fast flights the movement cannot be followed: nothing to say about single places there
A['blink'].sort(reverse=True); L = []
for q in A['blink']:
    if all(abs(q[1] - w[1]) > 0.5 or abs(q[2] - w[2]) + abs(q[3] - w[3]) > 60 for w in L): L.append(q)
A['blink'] = L; json.dump(A, open(out, 'w')); print(f'{T:.1f} s in {time.time() - t0:.0f} s; shown twice {len(A["twice"])} {A["twice"][:10]}; jumps {len(A["jump"])}'); print('jumps (time, change, usual change):', A['jump'][:40]); print('blinks (strength, time, x, y in 960 x 540):', [q[:4] for q in L[:40]])
