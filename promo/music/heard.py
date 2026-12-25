"""Is the tune heard? Looks for the strongest melodic pitch in the finished mix at every moment and compares it with the leading voice of the section. heard.py <file.wav>"""
import sys, numpy as np, soundfile as sf
from scipy import signal
import score as S
from tempo import T
x, sr = sf.read(sys.argv[1]); x = x.mean(1); x = signal.resample_poly(x, 1, 3); sr //= 3; S.write(); n = 2048; f, t, Z = signal.stft(x, sr, nperseg=n, noverlap=n - 320, nfft=8192); A = np.abs(Z); A = np.log1p(A / np.median(A[(f > 200) & (f < 5000)], axis=0, keepdims=True)); notes = np.arange(60, 97); sal = np.zeros((len(notes), A.shape[1]))
for i, m in enumerate(notes):
    f0 = 440 * 2 ** ((m - 69) / 12)
    for h, w in ((1, 1.), (2, .7), (3, .45), (4, .3)):
        k = np.abs(f - h * f0) < h * f0 * .022
        if h * f0 < sr / 2 - 200 and k.any(): sal[i] += w * A[k].max(0)
rel = {}; miss = {}
for p in S.PARTS:
    if p['lev'] != 0 or p['inst'] in ('drum', 'fx') or p.get('by') == 'max': continue
    ok = tot = pc = 0; bad = []
    for b, l, m, v, o in p['notes']:
        if l < .2: continue
        a, e = float(T(b)), float(T(b + l)); j = (t > a + .05) & (t < max(a + .12, min(e, a + .45)))
        if not j.any() or not 60 <= m < 97: continue
        s = sal[:, j].mean(1); k = notes[s.argmax()]; rank = (s > s[m - 60] + 1e-9).sum(); tot += 1; ok += k == m; pc += (k - m) % 12 == 0
        if rank > 4: bad.append(f'{b:g}')
    if tot: print(f"{p['sec']:9s} {p['name']:12s} strongest pitch = tune: {100 * ok / tot:3.0f} %, tune or its octave: {100 * pc / tot:3.0f} %  of {tot} notes; weak at beats {' '.join(bad[:8])}")
