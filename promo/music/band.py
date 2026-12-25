"""The band: every instrument of the film music as a function that plays one note into a buffer, and the drums as short recordings that are calculated once. play(name, buffer, start in s, length in s, MIDI note, strength 0..1, seed, options)."""
import math, functools, numpy as np
from scipy import signal
import dsp as D
from dsp import SR, hz, jit
A_ = np.array; F = lambda *v: np.array(v, float)
# ---- synthesizers: attack, decay, sustain, release | voices, detune (cents), width | cutoff from, to, its attack, decay, sustain, resonance, 24 dB | vibrato Hz, cents, delay | drift, pulse width, tremolo, key tracking of the cutoff
SAW = dict(A=.01, D=.4, S=.7, R=.12, nv=7, det=16, sp=.8, c0=400, c1=7000, cA=.006, cD=.35, cS=.45, q=.8, four=1, vr=5.2, vd=0, vl=.3, dr=3, pw=0, tr=0, trk=.35, up=0, g=1)
def syn(**k): return {**SAW, **k}
PATCH = {
    'lead': [syn(A=.006, D=.5, S=.82, R=.10, nv=3, det=7, sp=.25, c0=900, c1=8200, cD=.5, cS=.62, vd=14, vl=.22), syn(A=.008, D=.5, S=.8, R=.12, nv=7, det=19, sp=1, c0=1100, c1=10500, cD=.5, cS=.7, vd=10, vl=.25, up=12, g=.42), syn(A=.006, D=.6, S=.8, R=.08, nv=1, det=0, sp=0, c0=500, c1=2600, cD=.4, cS=.6, pw=.5, up=-12, g=.36, vd=8, vl=.25)],
    'soft lead': [syn(A=.02, D=.6, S=.8, R=.14, nv=2, det=6, sp=.3, c0=500, c1=3200, cD=.6, cS=.6, pw=.42, vd=16, vl=.2), syn(A=.03, D=.6, S=.8, R=.16, nv=5, det=14, sp=1, c0=500, c1=4200, cD=.6, cS=.6, g=.45, vd=10)],
    'supersaw': [syn(A=.012, D=.6, S=.78, R=.16, nv=9, det=24, sp=1, c0=500, c1=8800, cA=.012, cD=.6, cS=.62, q=.72)],
    'stab': [syn(A=.003, D=.22, S=.25, R=.10, nv=7, det=20, sp=1, c0=350, c1=9000, cA=.002, cD=.16, cS=.15, q=.9)],
    'pluck': [syn(A=.002, D=.20, S=.0, R=.10, nv=3, det=9, sp=.7, c0=300, c1=7600, cA=.001, cD=.11, cS=.05, q=1.1)],
    'arp': [syn(A=.002, D=.16, S=.1, R=.09, nv=2, det=8, sp=.6, c0=450, c1=5200, cA=.001, cD=.10, cS=.12, q=1.5, pw=.3)],
    'pad': [syn(A=.45, D=1.5, S=.85, R=.7, nv=7, det=15, sp=1, c0=350, c1=2300, cA=.8, cD=2, cS=.75, q=.7, vd=5)],
    'strings': [syn(A=.10, D=.8, S=.86, R=.22, nv=8, det=13, sp=1, c0=900, c1=4800, cA=.12, cD=1, cS=.8, q=.6, four=0, vr=5.4, vd=11, vl=.12, dr=5)],
    'spiccato': [syn(A=.012, D=.12, S=.12, R=.10, nv=7, det=12, sp=.9, c0=700, c1=5600, cA=.008, cD=.12, cS=.2, q=.6, four=0, dr=4)],
    'brass': [syn(A=.035, D=.35, S=.75, R=.09, nv=4, det=9, sp=.6, c0=380, c1=5200, cA=.045, cD=.30, cS=.52, q=.75, vd=9, vl=.3, dr=4)],
    'horns': [syn(A=.09, D=.8, S=.82, R=.25, nv=5, det=8, sp=.8, c0=260, c1=1900, cA=.12, cD=.9, cS=.7, q=.7, vd=7, vl=.3, dr=4)],
    'reese': [syn(A=.008, D=.6, S=.9, R=.07, nv=3, det=22, sp=.35, c0=160, c1=1050, cA=.02, cD=.5, cS=.45, q=.8, trk=.2)],
    'bass': [syn(A=.003, D=.30, S=.55, R=.05, nv=1, det=0, sp=0, c0=140, c1=2100, cA=.002, cD=.13, cS=.16, q=.95, trk=.3, dr=0), syn(A=.003, D=.3, S=.6, R=.05, nv=1, det=0, sp=0, c0=130, c1=1200, cA=.002, cD=.16, cS=.2, q=.8, trk=.3, dr=0, pw=.5, g=.6)],
    'chip': [syn(A=.001, D=.5, S=.72, R=.02, nv=1, det=0, sp=0, c0=16000, c1=16000, q=.7, four=0, pw=.25, vd=16, vl=.16, vr=6, dr=0)],
    'chip2': [syn(A=.001, D=.12, S=.4, R=.015, nv=1, det=0, sp=0, c0=15000, c1=15000, q=.7, four=0, pw=.125, dr=0)],
    'clav': [syn(A=.001, D=.18, S=.0, R=.03, nv=1, det=0, sp=0, c0=600, c1=6800, cA=.001, cD=.09, cS=.2, q=2.2, pw=.12, dr=0)],
    'accordion': [syn(A=.03, D=.3, S=.9, R=.05, nv=3, det=13, sp=.6, c0=2600, c1=4200, cA=.02, cD=.4, cS=.7, q=.6, four=0, pw=.35, dr=2)],
}
def synth(name):
    P = PATCH[name]
    def f(o, t, d, m, v, seed, k):  # o runs at 96 kHz
        for j, p in enumerate(P):
            q = {**p, **{a: b for a, b in k.items() if a in p}}; f1 = hz(m + p['up']); f0 = hz(k['frm'] + p['up']) if k.get('frm') else f1 * 2 ** (-k.get('scoop', 0) / 1200); s = (f1 / 440) ** q['trk']; b = (.45 + .75 * v) * k.get('open', 1)
            D.saws(o, int(t * 2 * SR), 2 * SR, f0, f1, k.get('tg', .022) if f0 != f1 else 0., d, v ** 1.3 * q['g'], q['A'], q['D'], q['S'], q['R'], q['nv'], q['det'], q['sp'], seed * 7 + j, min(q['c0'] * s, 15000), min(q['c1'] * s * b, 19000), q['cA'], q['cD'], q['cS'], q['q'], bool(q['four']), q['vr'], q['vd'], q['vl'], q['dr'], q['pw'], q['tr'])
    f.rate = 2; return f
# ---- strings that are plucked
def pluck(T, bright, pos, damp, buzz=0., bend=6., hit=None, wide=.35, low=0):
    def f(o, t, d, m, v, seed, k):
        fr = hz(m); T60 = T * (330 / fr) ** .45; p = max(-1, min(1, (m - 69) / 24 * wide + k.get('pan', 0))); D.string(o, int(t * SR), fr, d, v, T60, min(1, bright * (.7 + .4 * v)), pos, seed, p, k.get('bend', bend) * (.6 + v), k.get('tb', .03), damp, buzz, float(SR))
        if hit: a, fc, w = hit; r = np.random.default_rng(seed); n = int(w * 6 * SR); i = int(t * SR); x = signal.sosfilt(signal.butter(2, [fc * .7, fc * 1.5], 'band', fs=SR, output='sos'), r.standard_normal(n)) * np.exp(-np.arange(n) / SR / w) * a * v; n = min(n, o.shape[1] - i); o[0, i:i + n] += x[:n] * .75; o[1, i:i + n] += x[:n] * .75
    f.rate = 1; return f
# ---- struck bars, bells, glass
def mallet(rat, gain, t60, trem=0., dep=0., damp=.25, slope=.5, tick=0., wide=.5, hard=1.2, att=.0008):
    R, G, T = F(*rat), F(*gain), F(*t60)
    def f(o, t, d, m, v, seed, k):
        fr = hz(m); r = np.random.default_rng(seed); D.bars(o, int(t * SR), fr, v * .5, R, G * np.array([1.] + [v ** (hard * (i > 0)) * (.92 + .16 * r.random()) for i in range(1, len(R))]), T * (440 / fr) ** slope, max(-1, min(1, (m - 72) / 24 * wide + k.get('pan', 0))), trem, dep, att, d if k.get('damped') else 99., damp)
        if tick: i = int(t * SR); n = min(int(.02 * SR), o.shape[1] - i); x = r.standard_normal(n) * np.exp(-np.arange(n) / SR / .003) * tick * v; o[:, i:i + n] += signal.lfilter([.5, .5], [1], x)
    f.rate = 1; return f
def piano(o, t, d, m, v, seed, k):
    """Partials of a stiff string, two strings a little apart, a quick and a slow decay, the knock of the hammer."""
    fr = hz(m); B = 7e-5 * 2 ** ((m - 48) / 9.5); r = np.random.default_rng(m); n = int(min(36, 9500 / fr)); q = np.arange(1, n + 1); rat = q * np.sqrt(1 + B * q * q) / math.sqrt(1 + B); g = np.abs(np.sin(np.pi * q * .118)) / q ** (.55 + .75 * (1 - v)) * np.exp(-q * fr / (2600 + 5200 * v)); slow = 9.5 * (110 / fr) ** .62 / (1 + .16 * (q - 1)); dt = .0009 * (.5 + r.random(n)); pan = max(-.55, min(.55, (m - 62) / 40)); i = int(t * SR)
    D.bars(o, i, fr, v * .55, rat, g * .75, slow * .24, pan - .12, 0., 0., .0012, d, .28); D.bars(o, i, fr, v * .55, rat * (1 + dt), g * .42, slow, pan + .12, 0., 0., .002, d, .28)
    n = min(int(.05 * SR), o.shape[1] - i); x = signal.lfilter([.09], [1, -.91], np.random.default_rng(seed).standard_normal(n)) * np.exp(-np.arange(n) / SR / .012) * .16 * v; o[:, i:i + n] += x
piano.rate = 1
def epiano(o, t, d, m, v, seed, k): D.tines(o, int(t * SR), hz(m), d, v, max(-.5, min(.5, (m - 62) / 40)), .16, .28)
epiano.rate = 1
def pipe(A, R, breath, vd, vdel, scoop, h, vr=5.2, pan=0., gl=.03):
    def f(o, t, d, m, v, seed, k): f1 = hz(m); f0 = hz(k['frm']) if k.get('frm') else f1; D.wind(o, int(t * 2 * SR), f0, f1, gl if f0 != f1 else 0., d, .5 * v, k.get('A', A), R, breath * k.get('air', 1), vr, k.get('vd', vd), vdel, k.get('scoop', scoop), *h, seed, pan, 2. * SR)
    f.rate = 2; return f
def voice(a, b, tv, A, R, nv, det, sp, air=.02, vd=24, scale=1.):
    def f(o, t, d, m, v, seed, k): f1 = hz(m); f0 = hz(k['frm']) if k.get('frm') else f1 * 2 ** (-k.get('scoop', 0) / 1200); D.throat(o, int(t * SR), f0, f1, .035 if f0 != f1 else 0., d, 1.6 * v, k.get('A', A), R, nv, det, sp, seed, D.VOW[k.get('a', a)] * scale, D.VOW[k.get('b', b)] * scale, D.BW, D.VG, k.get('tv', tv), 5.3, vd, .25, air)
    f.rate = 1; return f
def sub(o, t, d, m, v, seed, k):
    i, n = int(t * SR), int((d + .06) * SR); n = min(n, o.shape[1] - i); s = np.arange(n) / SR; fr = hz(m); f0 = hz(k['frm']) if k.get('frm') else fr * 2 ** (k.get('drop', 0) / 12); ph = 2 * np.pi * np.cumsum(fr + (f0 - fr) * np.exp(-s / .03)) / SR; e = np.minimum(1, s / .004) * np.exp(-s / k.get('len', 3.)) * np.clip((d + .05 - s) / .05, 0, 1); x = np.tanh(1.5 * np.sin(ph)) * .62 * e * v; o[0, i:i + n] += x; o[1, i:i + n] += x
sub.rate = 1
KIT = {**{k: synth(k) for k in PATCH}, 'sub': sub, 'piano': piano, 'epiano': epiano,
    'koto': pluck(3.0, .62, .11, .35, bend=9), 'harp': pluck(2.6, .42, .22, .9, bend=2, wide=.8), 'shamisen': pluck(.62, .72, .09, .07, buzz=.10, bend=14, hit=(.45, 850, .008), wide=.15), 'nylon': pluck(2.2, .36, .19, .10, bend=3), 'uke': pluck(1.0, .5, .2, .06, bend=3, wide=.3), 'pizz': pluck(.38, .30, .25, .10, bend=10, wide=.6, hit=(.2, 500, .01)), 'ebass': pluck(4.2, .33, .16, .05, bend=4, wide=0, hit=(.10, 1500, .004)), 'slap': pluck(3.0, .75, .08, .035, bend=6, wide=0, hit=(.35, 2400, .003)), 'steel': pluck(3.6, .95, .13, .05, bend=5, wide=0), 'harpsichord': pluck(1.5, 1., .09, .06, bend=0, wide=.5, hit=(.12, 3800, .002)),
    'marimba': mallet((1, 3.93, 9.6), (1, .28, .10), (.95, .28, .08), tick=.10), 'kalimba': mallet((1, 2.02, 5.4, 8.7), (1, .10, .22, .07), (1.5, .8, .3, .12), tick=.12), 'vibes': mallet((1, 4, 9.9), (1, .16, .04), (4.5, 1.2, .3), trem=4.8, dep=.28), 'glock': mallet((1, 2.756, 5.404, 8.93), (1, .42, .22, .08), (2.4, 1.3, .6, .25)), 'musicbox': mallet((1, 2.003, 3.01, 6.27, 11.2), (1, .22, .06, .16, .04), (1.9, 1.2, .8, .3, .1), tick=.05), 'steelpan': mallet((1, 2.006, 3.02, 4.03, 5.1), (1, .75, .36, .16, .06), (.9, .8, .5, .3, .2), att=.004), 'chime': mallet((1, 2, 3.01, 4.17, 5.43), (1, .30, .22, .14, .06), (2.4, 1.6, 1.0, .6, .3), wide=.2), 'bonsho': mallet((.5, 1, 1.004, 1.19, 1.52, 2.01, 2.56, 3.1, 4.2, 5.4), (.30, 1, .5, .32, .30, .28, .16, .12, .08, .05), (15, 11, 11, 8, 7, 5, 3.4, 2.6, 1.6, .9), slope=0, wide=0, att=.003),
    'flute': pipe(.045, .07, .16, 20, .22, 35, (.30, .14, .05, .03)), 'shakuhachi': pipe(.075, .13, .42, 30, .35, 110, (.36, .20, .08, .04), vr=4.7, gl=.05), 'shinobue': pipe(.028, .05, .26, 26, .18, 70, (.42, .26, .12, .06), vr=5.8), 'ocarina': pipe(.04, .06, .09, 14, .25, 25, (.05, .06, .01, .01)), 'whistle': pipe(.035, .06, .13, 24, .15, 60, (.02, .015, 0, 0), vr=5.6), 'clarinet': pipe(.03, .05, .05, 12, .3, 20, (.05, .62, .06, .34), vr=5),
    'choir': voice('o', 'a', .25, .13, .35, 7, 17, 1.), 'choir oo': voice('u', 'o', .5, .25, .5, 7, 15, 1.), 'soprano': voice('a', 'a', .1, .07, .18, 2, 6, .3, vd=38, scale=1.08), 'chop': voice('e', 'a', .07, .012, .06, 3, 11, .7, vd=0, scale=1.16)}
# ---- drums: calculated once in a few versions, then put in place
R0 = np.random.default_rng
def env(n, d, a=.0006): t = np.arange(n) / SR; return np.exp(-t / d) * (1 - np.exp(-t / a))
def band(x, lo, hi, o=2): return signal.sosfilt(signal.butter(o, [lo, min(hi, 23000)], 'band', fs=SR, output='sos') if lo else signal.butter(o, hi, 'low', fs=SR, output='sos'), x)
def drum(n, f0, f1, tf, dec, drive=1.5): t = np.arange(n) / SR; return np.tanh(drive * np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / tf)) / SR) * env(n, dec)) / math.tanh(drive)
def st(x, y=None): return np.stack([x, x if y is None else y])
def metal(n, lo, hi, k, dec, seed, spread=.6):
    r = R0(seed); t = np.arange(n) / SR; o = np.zeros((2, n))
    for _ in range(k): f = lo * (hi / lo) ** r.random(); p = r.uniform(-spread, spread); x = np.sin(2 * np.pi * f * t + 6.28 * r.random()) * np.exp(-t / (dec * r.uniform(.4, 1.3) * (lo / f) ** .25)) * r.uniform(.4, 1); o[0] += x * (1 - p) / 2; o[1] += x * (1 + p) / 2
    return o / math.sqrt(k)
@functools.lru_cache(None)
def hit(name, s=0): x = strike(name, s); return x * np.clip((x.shape[1] - np.arange(x.shape[1])) / min(.12 * SR, x.shape[1] * .3), 0, 1)
def strike(name, s=0):
    r = R0(sum(map(ord, name)) * 13 + s); N = lambda sec: int(sec * SR); wn = lambda n: r.standard_normal(n)
    if name == 'kick': n = N(.5); x = drum(n, 210, 49, .026, .15, 2.4) + band(wn(n), 2500, 9000) * env(n, .0035) * .30; return st(np.tanh(1.2 * x)) * .9
    if name == 'soft kick': n = N(.4); return st(band(drum(n, 130, 50, .024, .11, 1.5), 0, 2600) + band(wn(n), 800, 2500) * env(n, .003) * .10) * .9
    if name == 'deep kick': n = N(.6); return st(band(drum(n, 150, 46, .035, .20, 2.0), 0, 5000) + band(wn(n), 1500, 5000) * env(n, .004) * .15) * .9
    if name == 'snare': n = N(.4); b = drum(n, 330, 186, .012, .075, 1.4) * .75 + drum(n, 480, 331, .01, .045, 1) * .35; m = band(wn(n), 1400, 11500); return np.tanh(1.4 * st(b + .62 * m * env(n, .10) + .3 * band(wn(n), 3000, 9000) * env(n, .012), b + .62 * (.6 * m + .8 * band(wn(n), 1400, 11500)) * env(n, .10))) * .7
    if name == 'big snare': n = N(1.0); b = drum(n, 290, 158, .018, .13, 1.8); return np.tanh(1.5 * st(b + .7 * band(wn(n), 900, 9000) * env(n, .20), b + .7 * band(wn(n), 900, 9000) * env(n, .20))) * .7
    if name in ('clap', 'wide clap'):
        n = N(.5); o = np.zeros((2, n)); T = (0, .0095, .0205, .031) if name == 'clap' else (0, .013, .024, .041)
        for c in range(2):
            x = .75 * band(wn(n), 900, 3200) + .4 * band(wn(n), 4000, 11000); e = np.zeros(n)
            for i, d in enumerate(T): k = N(d + (.0012 * r.random() if c else 0)); e[k:] += np.exp(-np.arange(n - k) / SR / (.0055 if i < 3 else .085)) * (.8 if i < 3 else 1)
            o[c] = x * e
        return np.tanh(1.6 * o) * .7
    if name == 'snap': n = N(.18); return st(sum(np.sin(2 * np.pi * f * np.arange(n) / SR + 6 * r.random()) * env(n, d) * g for f, d, g in ((1650 + 40 * s, .012, .6), (2350, .016, .8), (3300, .009, .5))) + band(wn(n), 1500, 6000) * env(n, .012) * .8) * .6
    if name in ('hat', 'open hat', 'pedal hat', 'tick'):
        d = {'hat': .028, 'open hat': .19, 'pedal hat': .07, 'tick': .012}[name] * (1 + .12 * s); n = N(d * 6 + .02); t = np.arange(n) / SR; x = sum(signal.square(2 * np.pi * f * 2.03 * t + 6 * r.random()) for f in (205.3, 304.4, 369.6, 522.7, 540, 800)) / 6; return np.stack([band(signal.sosfilt(signal.butter(4, 6200, 'high', fs=SR, output='sos'), x + .45 * wn(n)), 0, 12500) * env(n, d, .0004) for _ in range(2)]) * .9
    if name == 'shaker': n = N(.13); t = np.arange(n) / SR; e = np.clip(t / (.016 + .004 * s), 0, 1) ** 1.6 * np.exp(-np.maximum(0, t - .018) / .026); return np.stack([band(wn(n), 4800, 12000) * e, band(wn(n), 4800, 12000) * e]) * .7
    if name == 'tamb': n = N(.35); return metal(n, 4200, 13500, 46, .09, 5 + s) * env(n, .11) * 1.6 + np.stack([band(wn(n), 6000, 14000) * env(n, .05) * .25] * 2)
    if name == 'crash': n = N(3.2); return (metal(n, 900, 15000, 130, .95, 9 + s, 1) * .9 + np.stack([signal.sosfilt(signal.butter(2, 2600, 'high', fs=SR, output='sos'), wn(n)) * (env(n, .75) * .22 + env(n, .06) * .5) for _ in range(2)])) * np.clip((n - np.arange(n)) / N(.4), 0, 1)
    if name == 'ride': n = N(1.6); return metal(n, 2900, 12500, 70, .38, 21 + s, .6) * .8 + metal(n, 4600, 5600, 5, .22, 3) * .55 + np.stack([band(wn(n), 5000, 14000) * env(n, .012) * .4] * 2)
    if name == 'splash': n = N(1.2); return metal(n, 2200, 15000, 90, .30, 33 + s, 1) + np.stack([band(wn(n), 4000, 15000) * env(n, .2) * .25 for _ in range(2)])
    if name in ('odaiko', 'taiko', 'taiko hi'):
        f, d, n = {'odaiko': (55, .40, N(1.9)), 'taiko': (110, .15, N(.9)), 'taiko hi': (165, .11, N(.6))}[name]; t = np.arange(n) / SR; x = drum(n, f * 1.95, f * .94, .055, d * .8, 1.6) * .72
        for q, g, z in ((1.594, .5, .55), (2.136, .32, .38), (2.65, .22, .28), (3.6, .12, .16)): x = x + g * np.sin(2 * np.pi * np.cumsum(f * q * (1 + .18 * np.exp(-t / .02))) / SR + 6 * r.random()) * env(n, d * z)
        y = x + band(wn(n), 220, 2600) * env(n, .014) * 1.15; return np.tanh(1.1 * st(y, .92 * y + .1 * np.roll(y, 40))) * .8
    if name == 'shime': n = N(.3); return st(drum(n, 560, 455 + 12 * s, .008, .045, 1.2) * .8 + np.sin(2 * np.pi * 1015 * np.arange(n) / SR) * env(n, .018) * .4 + band(wn(n), 1500, 7000) * env(n, .008) * .8) * .7
    if name in ('kane', 'kane open'): n = N(.9 if 'open' in name else .25); d = .20 if 'open' in name else .035; t = np.arange(n) / SR; return st(sum(np.sin(2 * np.pi * 2280 * q * t + 6 * r.random()) * np.exp(-t / (d / q ** .5)) * g for q, g in ((1, 1), (1.483, .8), (2.12, .55), (2.74, .5), (3.63, .3))) * .35 + band(wn(n), 5000, 12000) * env(n, .003) * .4)
    if name == 'wood': n = N(.2); t = np.arange(n) / SR; return st(sum(np.sin(2 * np.pi * 1180 * q * t) * env(n, d) * g for q, d, g in ((1, .022, 1), (2.57, .011, .5), (4.9, .006, .3))) + band(wn(n), 2000, 7000) * env(n, .0025) * .5) * .7
    if name in ('conga', 'conga lo', 'slap conga'): f, d = {'conga': (330, .10), 'conga lo': (220, .15), 'slap conga': (390, .035)}[name]; n = N(.6); y = drum(n, f * 1.22, f, .012, d, 1.1) + .3 * drum(n, f * 1.9, f * 1.6, .01, d * .35, 1) + band(wn(n), 900, 5000) * env(n, .006) * (.9 if 'slap' in name else .35); return st(y) * .7
    if name in ('tom1', 'tom2', 'tom3', 'tom4'): f = {'tom1': 220, 'tom2': 165, 'tom3': 123.5, 'tom4': 92.5}[name]; n = N(.9); p = {'tom1': -.5, 'tom2': -.2, 'tom3': .2, 'tom4': .5}[name]; y = drum(n, f * 1.5, f, .03, .17, 1.6) + band(wn(n), 800, 6000) * env(n, .014) * .45; return np.stack([y * (1 - p) ** .5, y * (1 + p) ** .5]) * .7
    if name == 'rail': n = N(.3); t = np.arange(n) / SR; return st(drum(n, 240, 150, .01, .03, 1.5) * .8 + sum(np.sin(2 * np.pi * f * t + 6 * r.random()) * env(n, d) * g for f, d, g in ((610, .02, .5), (1370, .014, .5), (2650, .010, .35), (4100, .006, .3))) + band(wn(n), 1200, 6000) * env(n, .006) * .6) * .7
    if name == 'noise snare': n = N(.22); h = 5; x = np.repeat(np.sign(wn(n // h + 1)), h)[:n]; return st(x * env(n, .055)) * .5
    if name == 'noise hat': n = N(.06); x = np.repeat(np.sign(wn(n // 2 + 1)), 2)[:n]; return st(signal.lfilter([1, -1], [1], x) * env(n, .012)) * .3
    if name == 'chip kick': n = N(.18); t = np.arange(n) / SR; return st(signal.sawtooth(2 * np.pi * np.cumsum(55 + 330 * np.exp(-t / .022)) / SR, .5) * env(n, .07)) * .8
    if name.startswith('timp'): n = N(2.2); f = hz(int(name.split()[1])); t = np.arange(n) / SR; return st(sum(np.sin(2 * np.pi * f * q * (1 + .012 * np.exp(-t / .05)) * t + 6 * r.random()) * env(n, d) * g for q, d, g in ((1, .6, 1), (1.5, .45, .55), (1.98, .35, .35), (2.44, .25, .2))) + band(wn(n), 120, 900) * env(n, .015) * .6) * .6
    if name == 'drop': n = N(1.0); t = np.arange(n) / SR; return st(np.sin(2 * np.pi * np.cumsum(780 + 900 * (t / .11) ** 2 * (t < .11) + 900 * (t >= .11)) / SR) * env(n, .035, .002)) * .5
    raise KeyError(name)
def beat(o, t, name, v, seed=0, pan=0., rate=1.):
    x = hit(name, seed % 3); i = int(round(t * SR)); n = min(x.shape[1], o.shape[1] - i)
    if n <= 0 or i < 0: return
    a = (pan + 1) * math.pi / 4; o[0, i:i + n] += x[0, :n] * v * math.cos(a) * 1.4142; o[1, i:i + n] += x[1, :n] * v * math.sin(a) * 1.4142
# ---- things that glide: curves with one value for every 32 samples
@jit
def sweep(out, f, fc, amp, nv, det, spread, seed, res, noise):
    """Detuned saws whose pitch, cutoff and loudness follow curves; noise = share of noise instead."""
    n = min(out.shape[1], len(f) * 32); s = (seed * 2654435761 + 5) & 0xFFFFFFFF or 1; k = 1 / res; ph = np.zeros(nv); dm = np.zeros(nv); gl = np.zeros(nv); gr = np.zeros(nv)
    for v in range(nv):
        for _ in range(3): s = D.rnd(s)
        ph[v] = s / 4294967296.0; x = 2.0 * v / max(1, nv - 1) - 1; dm[v] = 2 ** (det * x / 1200); p = spread * (x if min(v, nv - 1 - v) % 2 == 0 else -x); gl[v] = math.cos((p + 1) * math.pi / 4) / math.sqrt(nv); gr[v] = math.sin((p + 1) * math.pi / 4) / math.sqrt(nv)
    a1 = a2 = b1 = b2 = 0.0; G = 0.0; dn = 1.0
    for i in range(n):
        j = i // 32; u = (i % 32) / 32.0; j2 = min(j + 1, len(f) - 1)
        if i % 32 == 0: G = math.tan(math.pi * min(fc[j], 20000.) / SR); dn = 1 / (1 + G * (G + k))
        fr = f[j] + (f[j2] - f[j]) * u; e = amp[j] + (amp[j2] - amp[j]) * u; L = R = 0.0
        if noise < 1:
            for v in range(nv):
                dt = fr * dm[v] / SR; ph[v] += dt
                if ph[v] >= 1: ph[v] -= 1
                y = 2 * ph[v] - 1 - D.blep(ph[v], dt); L += y * gl[v]; R += y * gr[v]
        s = D.rnd(s); w = s / 2147483648.0 - 1; s = D.rnd(s); w2 = s / 2147483648.0 - 1; L = L * (1 - noise) + w * noise; R = R * (1 - noise) + w2 * noise
        v3 = L - a2; v1 = (a1 + G * v3) * dn; v2 = a2 + G * v1; a1 = 2 * v1 - a1; a2 = 2 * v2 - a2; q = v3 - k * v1 if False else v2; l1 = v1 * k
        v3 = R - b2; v1 = (b1 + G * v3) * dn; v2 = b2 + G * v1; b1 = 2 * v1 - b1; b2 = 2 * v2 - b2
        out[0, i] += (l1 if noise >= 1 else q) * e; out[1, i] += (v1 * k if noise >= 1 else v2) * e
def play(name, o, t, d, m, v, seed, k): KIT[name](o, t, d, m, v, seed, k)
