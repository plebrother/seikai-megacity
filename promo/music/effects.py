"""Sounds of the film that are neither music nor from the program: air that rushes by as fast as the camera moves, and the engines of the aircraft. effects.py <out.wav>"""
import sys, json, os, numpy as np, soundfile as sf
from scipy import signal
import dsp as D, band as B
from dsp import SR
H = os.path.dirname(os.path.abspath(__file__)); P = json.load(open(H + '/marks.json')); p = np.array(P['path']); M = P['marks']; N = int(round(P['T'] * SR)); m = N // 32 + 2; tt = np.arange(m) * 32 / SR
rush = p[:, 1] / (p[:, 3] + 15) + np.abs(p[:, 4]) / 40 + np.abs(p[:, 5]) / 40; turn = np.clip(p[:, 4] / 90, -1, 1); k = np.hanning(9); k /= k.sum(); at = lambda y: np.interp(tt, p[:, 0], np.convolve(np.pad(y, 4, mode='edge'), k, 'valid'))
# in a street the camera is part of it, and there is no rush: only the flights are heard
r = np.log2(np.maximum(at(rush), .05)); a = np.clip((r - .45) / 3.6, 0, 1) ** 1.25; x = np.zeros((2, N)); B.sweep(x, np.full(m, 100.), 230 * 2 ** (3.0 * a), .9 * a, 1, 0., 0., 5, .85, 1.); y = np.zeros((2, N)); B.sweep(y, np.full(m, 100.), 1500 * 2 ** (1.7 * a), .35 * a ** 1.8, 1, 0., 0., 9, .7, 1.); x += y
x *= np.interp(np.arange(N) / SR, [0, 87, 91], [.35, .35, 1.])  # quiet flights until the city opens
w = np.repeat(at(turn), 32)[:N] * .6; x = np.stack([x[0] * np.sqrt(1 - w), x[1] * np.sqrt(1 + w)]) # turning to the right: the air comes from the right
# engines: a deep roar that flutters, a hiss, the whine of the fans that rises until the nose goes up
t = np.arange(N) / SR; q = np.interp(t, [M['to_plane'] - .3, M['plane'] - .6, M['plane'] + 1.5, 179.0, 180.2, 182, M['to_resort'], M['to_resort'] + 1.2, M['to_resort'] + 2.4], [0, .30, .62, 1, .95, .62, .42, .12, 0]); i, j = int((M['to_plane'] - .4) * SR), int((M['to_resort'] + 2.6) * SR); g = np.random.default_rng(8); e = np.zeros((2, N)); n = j - i; s = np.arange(n) / SR
for c in range(2):
    z = g.standard_normal(n); f = 1 + .35 * signal.sosfiltfilt(signal.butter(2, 9, fs=SR, output='sos'), g.standard_normal(n)) * 40; roar = B.band(z, 45, 420) * np.clip(f, .3, 2) * 1.6 + B.band(z, 420, 1600) * .55 * np.clip(f, .5, 1.7); hiss = B.band(g.standard_normal(n), 1600, 6500) * .22; whine = sum(np.sin(2 * np.pi * np.cumsum(h * (1500 + 520 * np.clip(s / 6.5, 0, 1)) * (1 + .0015 * c)) / SR + c) * v for h, v in ((1, .05), (1.5, .025), (2.02, .02))); e[c, i:j] = (roar + hiss + whine) * q[i:j] ** 1.6
def to(v, l): return v * 10 ** ((l - D.loud(v).max()) / 20)
o = to(x, -21.) + to(e, -18.5); sf.write(sys.argv[1], o.T.astype(np.float32), SR, subtype='FLOAT'); q = D.loud(o, 1., 1.); print('loudness every second:', ' '.join(f'{int(v)}' for v in q))
