"""Where every beat of the music lies in the film. The bar lines are drawn to the turning points of the picture, the tempo changes as little and as smoothly as possible."""
import json, os, numpy as np
P = json.load(open(os.path.join(os.path.dirname(__file__), 'marks.json'))); M = P['marks']; END = P['T']
STREETS = ['resort', 'hai', 'danchi', 'kame', 'arcade', 'kura', 'onsen', 'london', 'cbd', 'denki', 'sakaya', 'kamon']; SIGHTS = ['skyline', 'tower', 'castle', 'spire', 'temple', 'opera', 'ferris', 'bridge']
# beat, second of the film, weight (1e5: exactly there)
PINS = [(0, 1.1, 1e4), (32, 16.4, 60), (64, M['orbit'], 3e3), (92, M['cliff'], 1e5), (128, M['out'], 30), (136, M['heron'], 300), (148, M['canyon'], 60), (164, M['neon'], 1e4), (188, M['reveal'], 1e4), (198, 94.5, 1e6), (230, M['under'], 1e4), (278, 132.25, 60), (294, M['to_skyline'], 60), (300, M['skyline'], 1e4)] + [(300 + 8 * i, M[k], 8) for i, k in enumerate(SIGHTS) if i] + [(364, M['plane'], 1e4), (372, 179.45, 300), (380, M['to_resort'], 60), (386, M['resort'], 1e4)] + [(386 + 16 * i, M[k], 5) for i, k in enumerate(STREETS) if i] + [(584, M['end'], 1e5)]
FREE = {188: 1e-3, 198: 1e-3, 294: .05, 300: .05, 372: .1, 380: .1, 386: .05, 136: .1, 92: .1, 576: .1, 580: .1}; LAST = 604
def solve(stiff=1e4):
    n = LAST; d0 = .468; A, y = [], []  # unknown: length of every beat
    for b, t, w in PINS:
        r = np.zeros(n + 1); r[:b] = 1; r[n] = 1; A.append(r * w ** .5); y.append(t * w ** .5)
    for i in range(n - 1): r = np.zeros(n + 1); w = (stiff * FREE.get(i + 1, 1)) ** .5; r[i] = -w; r[i + 1] = w; A.append(r); y.append(0)
    for i in range(n): r = np.zeros(n + 1); r[i] = .4; A.append(r); y.append(.4 * d0)
    x = np.linalg.lstsq(np.array(A), np.array(y), rcond=None)[0]; return np.concatenate([[x[n]], x[n] + np.cumsum(x[:n])])
G = solve(); BEATS = np.arange(LAST + 1.)
def T(b):
    """Second of the film for a beat (also between beats and before the first)."""
    b = np.asarray(b, float); return np.where(b < 0, G[0] + b * (G[1] - G[0]), np.interp(b, BEATS, G))
def beat_at(t): return float(np.interp(t, G, BEATS))
if __name__ == '__main__':
    print('distance of the bar lines from the picture (s):', ' '.join(f'{b}:{float(T(b)) - t:+.2f}' for b, t, w in PINS)); d = np.diff(G); q = 60 / d; print('tempo by bar:', ' '.join(f'{b}:{q[b:b + 4].mean():.0f}' for b in range(0, LAST - 3, 4)))
