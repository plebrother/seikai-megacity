"""Plays the score and mixes it by numbers: every part gets the loudness that the score asks for (against the others of its section), every section the loudness of its place in the film.
mix.py <out folder> [first beat] [last beat]  ->  music.wav (48 kHz, 32 bit float, as long as the film) and balance.json"""
import sys, os, json, time, math, numpy as np, soundfile as sf
from concurrent.futures import ThreadPoolExecutor
from scipy import signal
import dsp as D, band as B, score as S
from dsp import SR
from tempo import T, END
N = int(round(END * SR)); REF = -20.0; PRE = int(.25 * SR)  # quarter of a second before zero, for sounds that start early
def d(eq=(), room=0., plate=0., hall=0., echo=0., duck=0., tail=2.): return dict(eq=eq, room=room, plate=plate, hall=hall, echo=echo, duck=duck, tail=tail)
hp = lambda f: ('hp', f)
DEF = {
    'koto': d([hp(110), ('peak', 330, 3.5, .8), ('peak', 3000, 1.5, 1.)], .10, .13, .06, 0, .1, 3), 'kalimba': d([hp(160)], .05, .12, .06, 0, .1), 'nylon': d([hp(110), ('peak', 220, 2, .9)], .12, .07, .03, 0, .15), 'uke': d([hp(200), ('peak', 500, 2, 1)], .14, .06), 'harp': d([hp(90)], .06, .1, .14, 0, .1, 3), 'harpsichord': d([hp(150), ('peak', 420, 2, 1), ('high', 9000, -3)], .14, .10, .04),
    'strings': d([hp(125), ('high', 7000, -2)], .06, .08, .15, 0, .25, 1.5), 'spiccato': d([hp(170)], .12, .10, .10, 0, .15, 1.2), 'pad': d([hp(130)], 0, .05, .14, 0, .4, 4), 'choir': d([hp(150), ('high', 6000, 3)], 0, .08, .25, 0, .25, 3), 'choir oo': d([hp(140), ('high', 6000, 3)], 0, .06, .28, 0, .2, 3), 'soprano': d([hp(280), ('peak', 2900, 2, 1)], 0, .12, .3, 0, 0, 2), 'chop': d([hp(220), ('high', 5000, 4)], .05, .14, .05, 0, .2, 1),
    'supersaw': d([hp(130), ('high', 9000, -1)], 0, .12, .05, 0, .6, 1.5), 'stab': d([hp(120)], .05, .14, .04, 0, .4, 1.2), 'lead': d([hp(200), ('peak', 1400, 1, .8), ('peak', 3600, -1.5, 1.2)], .03, .14, .05, 0, .15, 1), 'soft lead': d([hp(200)], .03, .12, .06, 0, .15, 1.2), 'pluck': d([hp(230)], .04, .13, .04, 0, .3, 1), 'arp': d([hp(120)], .03, .12, .04, 0, .35, 1), 'chip': d([hp(160), ('high', 9000, -3)], .05, .07, 0, 0, .1, .6), 'chip2': d([hp(250), ('high', 9000, -3)], .05, .07, 0, 0, .1, .6), 'clav': d([hp(230), ('peak', 1100, 2, .9)], .10, .05, 0, 0, .15, .6), 'accordion': d([hp(200), ('peak', 900, 1.5, .8)], .12, .08, 0, 0, .15, .8),
    'brass': d([hp(150), ('peak', 1500, 1.5, .8)], .12, .13, .06, 0, .15, 1), 'horns': d([hp(80)], .08, .08, .18, 0, .1, 2), 'steel': d([], .06, .08, 0, 0, .35, 1),
    'bass': d([hp(70), ('peak', 750, 2.5, .8)], 0, .02, 0, 0, .4, .5), 'reese': d([hp(75), ('peak', 280, -2, .8)], 0, .02, 0, 0, .5, .6), 'ebass': d([hp(38), ('low', 130, 5), ('peak', 800, 2, .8)], .04, 0, 0, 0, .3, .8), 'slap': d([hp(42), ('low', 120, 6), ('peak', 2200, 2, .9)], .05, .02, 0, 0, .3, .6), 'sub': d([('lp', 110)], 0, 0, 0, 0, .45, .4),
    'epiano': d([hp(110), ('peak', 280, -2, .8), ('high', 5000, 2)], .04, .13, .04, 0, .3, 2), 'piano': d([hp(55), ('peak', 300, -1.5, .8)], .10, .10, .12, 0, .1, 4), 'vibes': d([hp(180)], .03, .12, .10, 0, .15, 3), 'chime': d([hp(300)], .02, .10, .14, 0, .05, 3), 'musicbox': d([hp(300)], .03, .10, .12, 0, .05, 2.5), 'glock': d([hp(500)], .02, .12, .12, 0, .05, 2.5), 'marimba': d([hp(120)], .12, .10, .04, 0, .15, 1.5), 'steelpan': d([hp(180)], .06, .13, .04, 0, .1, 1.5), 'bonsho': d([], 0, 0, .3, 0, 0, 12),
    'flute': d([hp(300)], .04, .12, .14, 0, .08, 1.2), 'whistle': d([hp(400)], .05, .14, .10, 0, .1, 1), 'ocarina': d([hp(350)], .05, .12, .12, 0, .1, 1), 'shinobue': d([hp(380), ('peak', 3200, 1.5, 1)], .05, .10, .18, 0, .08, 1.2), 'shakuhachi': d([hp(220)], .03, .06, .26, 0, .05, 1.8), 'clarinet': d([hp(180)], .12, .10, .03, 0, .08, .8), 'shamisen': d([hp(150), ('peak', 480, 3, .9), ('high', 8000, -2)], .14, .08, .03, 0, .05, .8), 'pizz': d([hp(150)], .14, .10, .08, 0, .1, .8),
}
TRIM = {'hat': -4, 'open hat': -4, 'tick': -3, 'shaker': -3.5, 'tamb': -3.5, 'ride': -3, 'crash': -1.5, 'splash': -1.5, 'noise hat': -3, 'kane': -1.5, 'shime': -1, 'taiko': -2, 'odaiko': -.5, 'bass': 1.5, 'ebass': 1, 'slap': 1, 'reese': 1, 'supersaw low': 1.5, 'cello': 1.5, 'glock': -1}
SIDE = {'hat': .18, 'open hat': -.15, 'tick': .3, 'shaker': -.38, 'tamb': .38, 'conga': -.32, 'conga lo': -.2, 'kane': .42, 'shime': -.38, 'wood': .42, 'taiko': -.12, 'taiko hi': .18, 'ride': .32, 'snap': .05, 'noise hat': .25}  # where the drums stand
DRUM = {'kick': d([], .01, 0), 'soft kick': d([], .02), 'deep kick': d([], .03), 'chip kick': d([], .02), 'snare': d([hp(120)], .10, .12), 'big snare': d([hp(90)], .12, .16, .16), 'noise snare': d([hp(200), ('high', 9000, -4)], .06, .05), 'clap': d([hp(300)], .10, .14), 'snap': d([hp(300)], .14, .14), 'hat': d([], .04, .02), 'open hat': d([], .04, .03), 'tick': d([], .04), 'noise hat': d([('high', 9000, -5)], .04), 'shaker': d([], .06, .03), 'tamb': d([], .07, .05), 'crash': d([hp(300)], 0, .04, .06), 'splash': d([hp(300)], 0, .08, .08), 'ride': d([hp(400)], .04, .04), 'odaiko': d([hp(32)], .10, .08, .20), 'taiko': d([hp(50)], .14, .08, .14), 'taiko hi': d([hp(70)], .14, .10, .12), 'shime': d([hp(200)], .16, .10, .04), 'kane': d([hp(700)], .12, .10, .05), 'kane open': d([hp(700)], .1, .1, .1), 'wood': d([hp(400)], .16, .12, .08), 'conga': d([hp(120)], .14, .06), 'conga lo': d([hp(100)], .14, .06), 'rail': d([hp(110)], .10, .08, .05), 'timp': d([hp(45)], .08, .05, .22), 'drop': d([hp(300)], 0, .15, .3), **{f'tom{i}': d([hp(55)], .12, .12, .05) for i in (1, 2, 3, 4)}}
SYNTH = {k for k in B.PATCH}; EARLY = {'strings': .038, 'horns': .030, 'brass': .012, 'flute': .016, 'shakuhachi': .032, 'shinobue': .012, 'choir': .05, 'choir oo': .07, 'soprano': .045, 'accordion': .012, 'ocarina': .014, 'whistle': .014, 'clarinet': .014, 'soft lead': .008}  # whoever speaks slowly begins a little sooner
STIFF = SYNTH | {'sub', 'drum', 'fx', 'chop'}
def swing(b, s): f = (b * 4) % 2; return b + s / 4 if s and .9 < f < 1.6 else b
def effect(o, t, dur, kind, k):
    i, n = int(t * SR), int(dur * SR); n = min(n, o.shape[1] - i); m = n // 32 + 2; x = np.linspace(0, 1, m); one = np.ones(m); y = np.zeros((2, n)); r = np.random.default_rng(int(t * 10))
    if kind == 'rise': B.sweep(y, one * 100, 260 * (9500 / 260) ** x, .03 + .97 * x ** 2.4, 1, 0., 0., int(t * 7), .9, 1.); B.sweep(y, one * 100, 2500 * (13000 / 2500) ** x, .5 * x ** 3.5, 1, 0., 0., int(t * 9), .7, 1.); y *= np.clip((n - np.arange(n)) / (.012 * SR), 0, 1)
    elif kind == 'fall': B.sweep(y, one * 100, 8000 * (180 / 8000) ** (x ** .7), np.minimum(1, x * 25) * (1 - x) ** 1.6, 1, 0., 0., int(t * 7), .9, 1.)
    elif kind == 'reverse': c = B.hit('crash', 1)[:, :n]; y[:, n - c.shape[1]:] = c[:, ::-1] * np.linspace(0, 1, c.shape[1]) ** 1.3; y *= np.clip((n - np.arange(n)) / (.006 * SR), 0, 1)
    elif kind == 'boom':
        s = np.arange(n) / SR; b = np.sin(2 * np.pi * np.cumsum(k.get('f', 36.7) + 62 * np.exp(-s / .10)) / SR) * np.exp(-s / .62) * (1 - np.exp(-s / .002)); y += np.tanh(1.8 * b) * .8; w = B.band(r.standard_normal((2, n)), 60, 520) * np.exp(-s / .22) * .8; y += w; y *= np.clip((n - np.arange(n)) / (.1 * SR), 0, 1)
    elif kind == 'swell':
        for j, q in enumerate(k['notes']): B.sweep(y, one * D.hz(q) * 2 ** (-(1 - x) ** 2 * (0 if j else 1) * .0), 260 * (9000 / 260) ** (x ** 1.2), (.10 + .90 * x ** 1.8) * (.8 if j else 1.1), 5, 14. + 6, 1. if j else .2, int(t) + j, .75, 0.)
        y *= np.clip((n - np.arange(n)) / (.010 * SR), 0, 1)
    elif kind == 'stop':
        for j, q in enumerate(k['notes']): B.sweep(y, D.hz(q) * np.maximum(.04, 1 - x ** 1.25), 6500 * (300 / 6500) ** x, np.minimum(1, x * 60) * (1 - x ** 3), 5, 16., .9, int(t) + j, .75, 0.)
    o[:, i:i + n] += y
def play(p):
    """One part: rendered, equalized, brought to its loudness. Returns first sample and buffer."""
    kind = p['inst']; L = p['notes']; q = DRUM[p['name'].split(' @')[0].replace(' roll', '')] if kind == 'drum' and p['name'].split(' @')[0].replace(' roll', '') in DRUM else DRUM.get(L[0][2].split()[0] if L[0][2].startswith('timp') else L[0][2]) if kind == 'drum' else d([], 0, .05, .10) if kind == 'fx' else DEF[kind]
    a0 = float(T(min(n[0] for n in L))) - .10; e0 = max(float(T(n[0] + n[1])) for n in L); tail = {'crash': 3.2, 'odaiko': 2, 'timp': 2.2, 'ride': 1.6}.get(str(L[0][2]).split()[0], 1.2) if kind == 'drum' else .6 if kind == 'fx' else q['tail'] + (p.get('R', 0) * 5); rate = 1 if kind in ('drum', 'fx') else B.KIT[kind].rate
    def run(shift=0, jit=0.):
        o = np.zeros((2, int((e0 - a0 + tail) * SR) * rate)); r = np.random.default_rng(len(L) * 31 + shift + int(L[0][0] * 4)); h = p.get('hum', 0 if kind in STIFF else .0025) + jit; b0, b1 = L[0][0], max(n[0] for n in L)
        for j, (b, l, m, v, k) in enumerate(L):
            b_ = swing(b, p.get('sw', 0)); t = float(T(b_)); u = float(T(b + l)) - float(T(b)); x = (b - b0) / max(1e-6, b1 - b0); t = max(a0, t - EARLY.get(kind, 0) + (r.normal(0, h) if h else 0)) - a0; v = v if kind in ('fx',) else v * (1 + (.05 if kind != 'drum' else .035) * r.uniform(-1, 1))
            if kind == 'fx': effect(o, t, u, m, k); continue
            if kind == 'drum': B.beat(o, t, m, v, j + shift, p.get('pan', SIDE.get(m, 0))); continue
            k = dict(k); k['open'] = k.get('open', 1) * p.get('open', 1) * (p['ramp'][0] * (p['ramp'][1] / p['ramp'][0]) ** x if 'ramp' in p else 1)
            for w in ('air', 'R', 'A'):
                if w in p: k[w] = p[w]
            if 'pan' in p and rate == 1: k['pan'] = p['pan']
            B.play(kind, o, t, u, m, v, j + 17 * shift + int(b * 4) % 97, k)
        return D.down(o) if rate == 2 else o
    x = run()
    if p.get('amp'):  # two takes of the guitar, one on each side, through an amplifier and a loudspeaker
        y = run(3, .004); m = max(np.abs(x).max(), 1e-6); x = np.stack([np.tanh(9 * x.mean(0) / m), np.tanh(9 * y.mean(0) / m)]); x = D.eq(x, hp(85), ('peak', 420, -3, .8), ('peak', 2300, 4, 1.1), ('lp', 4600), ('lp', 5200))
    if 'pan' in p and rate == 2: g = (p['pan'] + 1) * math.pi / 4; x = x * np.array([[math.cos(g)], [math.sin(g)]]) * 1.4142
    e = list(q['eq'])
    if p['name'] == 'cello': e[0] = hp(55)
    if e: x = D.eq(x, *e)
    if kind == 'bass': x = D.soft(x / max(1e-9, np.abs(x).max()) * 1.4, 1.2)
    n = x.shape[1]
    for key, sg in (('grow', 1), ('fade', -1)):
        if key in p: u = np.clip(np.arange(n) / SR / max(.1, e0 - a0), 0, 1); x = x * 10 ** ((p[key] * (u - 1) if sg > 0 else -p[key] * u) / 20)
    l = D.loud(x); l = l.max() if p.get('by') == 'max' else D.lufs(x); x = x * 10 ** ((REF + p['lev'] + TRIM.get(p['name'], TRIM.get(kind, 0)) - l) / 20)
    if kind not in ('fx', 'sub') and p.get('by') != 'max': c = 10 ** ((REF + p['lev'] + 17.5) / 20); x = np.where(np.abs(x) > c * .6, np.sign(x) * (c * .6 + c * .4 * np.tanh((np.abs(x) - c * .6) / (c * .4))), x)  # the highest peaks of plucked strings and drums are rounded
    return int(round(a0 * SR)) + PRE, x.astype(np.float32), q
def duck_curve():
    y = np.zeros(N + PRE); n = int(.30 * SR); s = np.arange(n) / n; shape = np.minimum(1, np.arange(n) / (.004 * SR)) * (1 - s) ** 1.5; pre = int(.004 * SR)
    for p in S.PARTS:
        if p['inst'] != 'drum': continue
        for b, _, name, v, _ in p['notes']:
            w = {'kick': 1., 'deep kick': 1., 'soft kick': .55, 'chip kick': 0.}.get(name, 0)
            if w: i = int(float(T(b)) * SR) + PRE - pre; k = min(n, len(y) - i); y[i:i + k] = np.maximum(y[i:i + k], shape[:k] * w * min(1, v + .15))
    return y
def main(out, b0=-10, b1=9999):
    t0 = time.time(); S.write(); Q = [p for p in S.PARTS if any(b0 <= n[0] < b1 for n in p['notes'])]; order = sorted(range(len(Q)), key=lambda i: -len(Q[i]['notes']))
    with ThreadPoolExecutor(20) as pool: R = dict(zip(order, pool.map(lambda i: play(Q[i]), order)))
    print(f'{len(Q)} parts played, {time.time() - t0:.0f} s', flush=True); W = N + PRE; duck = duck_curve(); gains, info = {}, {}
    for sec, (a, b, want) in S.SECTIONS.items():
        ids = [i for i in range(len(Q)) if Q[i]['sec'] == sec]
        if not ids: continue
        i0, i1 = int(float(T(a)) * SR) + PRE, min(W, int(float(T(min(b, 603))) * SR) + PRE); m = np.zeros((2, i1 - i0 + SR))
        for i in ids:
            if Q[i]['inst'] == 'fx' or Q[i].get('by') == 'max': continue
            o, x, q = R[i]; s, e = max(o, i0), min(o + x.shape[1], i1)
            if e > s: m[:, s - i0:e - i0] += x[:, s - o:e - o] * (1 - Q[i].get('duck', q['duck']) * duck[s:e])
        gains[sec] = want - D.lufs(m[:, : i1 - i0])
    dry = np.zeros((2, W)); bus = {k: np.zeros((2, W)) for k in ('room', 'plate', 'hall', 'echo')}
    for i, p in enumerate(Q):
        o, x, q = R[i]; g = 10 ** (gains.get(p['sec'], 0) / 20); n = min(x.shape[1], W - o); s = max(0, -o); y = x[:, s:n] * g * (1 - p.get('duck', q['duck']) * duck[o + s:o + n]); dry[:, o + s:o + n] += y
        for k in ('room', 'plate', 'hall'):
            a = p.get(k, q[k])
            if a: bus[k][:, o + s:o + n] += y * a
        if p.get('echo'): z = D.pingpong(y, (float(T(p['notes'][0][0] + .75)) - float(T(p['notes'][0][0]))), .40, 300., 4500., int(2.5 * SR)); e = min(z.shape[1], W - o - s); bus['echo'][:, o + s:o + s + e] += z[:, :e] * p['echo']
        R[i] = None
    bus['plate'] += bus['echo'] * .25; wet = D.conv(bus['room'], D.room(.55, .35, .004, 2, .5)) + D.conv(D.eq(bus['plate'], hp(220)), D.room(1.5, .35, .012, 3, .8, 11000)) + D.conv(D.eq(bus['hall'], hp(130)), D.room(2.9, .55, .028, 4, 1.5)); x = dry + bus['echo'] + wet * (1 - .30 * duck); x = x[:, PRE:]
    os.makedirs(out, exist_ok=True); sf.write(out + '/raw.wav', x.T.astype(np.float32), SR, subtype='FLOAT'); json.dump(gains, open(out + '/balance.json', 'w'), indent=1); print(f'mixed, {time.time() - t0:.0f} s; before the master {D.lufs(x):.1f} LUFS, peak {20 * math.log10(np.abs(x).max()):.1f} dB; gains of the sections', {k: round(v, 1) for k, v in gains.items()}, flush=True); return x
if __name__ == '__main__': main(sys.argv[1], *map(float, sys.argv[2:4]))
