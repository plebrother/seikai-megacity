"""The score. One theme goes through the whole film: small on the koto in the fishing village, in full when the name of the city appears, slow and wide for the landmarks, and in the twelve streets every quarter plays it on its own instrument.
Lengths are sixteenths, positions are beats (tempo.py). A part = one instrument in one section with its loudness against the rest of the section (lev, in dB); mix.py plays and mixes them."""
import numpy as np
from tempo import T, beat_at, M as MARK
PC = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}
KIND = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'm7': (0, 3, 7, 10), 'maj7': (0, 4, 7, 11), 'sus4': (0, 5, 7), '7sus4': (0, 5, 7, 10), 'add9': (0, 4, 7, 14), 'madd9': (0, 3, 7, 14), 'm9': (0, 3, 7, 10, 14), 'maj9': (0, 4, 7, 11, 14), '5': (0, 7), '6': (0, 4, 7, 9)}
VEL = {'X': 1.0, 'x': .82, 'o': .6, ',': .38}
PARTS, TONES = [], []  # TONES: (beat, beats, pitch classes) of the harmony, for the check
def midi(s): n = s.rstrip('0123456789'); return 12 * (int(s[len(n):]) + 1) + PC[n]
def mel(text, at, up=0, v=.8, leg=.94, k=1, whole=True):
    """'D5:3 ~E5:3 -:2 F#5:4!' : name, length in sixteenths; ~ glides from the note before, ! louder, . short, - rest. k: stretch."""
    out, b, last = [], at, None
    for bar in text.split('|'):
        n = 0
        for w in bar.split():
            x, l = w.split(':'); acc = l.endswith('!'); sh = l.endswith('.'); l = float(l.rstrip('!.')); n += l; d = l / 4 * k
            if x != '-': g = x.startswith('~'); m = midi(x.lstrip('~')) + up; o = {'frm': last} if g and last else {}; out.append((b, d * (.5 if sh else leg), m, min(1, v * (1.15 if acc else 1)), o)); last = m
            b += d
        assert not whole or abs(n - 16) < 1e-6, (n, bar)
    mid = np.mean([x[2] for x in out]) if out else 0; return [(b, d, m, min(1, w * (1 + .014 * (m - mid))), o) for b, d, m, w, o in out]  # a line swells towards its highest notes
class Chord:
    def __init__(s, sym, up=0):
        a, _, bs = sym.partition('/'); r = a[:2] if a[1:2] in ('#', 'b') else a[:1]; s.sym = sym; s.root = (PC[r] + up) % 12; s.tones = [(PC[r] + up + i) % 12 for i in KIND[a[len(r):]]]; s.bass = (PC[bs] + up) % 12 if bs else s.root; k = a[len(r):]; s.upper = [(PC[r] + up + i) % 12 for i in ((4, 7, 11, 14) if k in ('maj7', 'maj9') else (3, 7, 10, 14) if k == 'm9' else KIND[k])]  # chords with a major seventh leave their root to the bass: beside the seventh it would grate
def prog(text, at, up=0):
    out, b = [], at
    for w in text.split(): x, _, l = w.partition(':'); l = float(l or 4); c = Chord(x, up); out.append((b, l, c)); TONES.append((b, l, sorted(set(c.tones + [c.bass])))); b += l
    return out
def at_beat(pr, b):
    for a, l, c in pr:
        if a - 1e-6 <= b < a + l - 1e-6: return c
    return pr[-1][2] if b >= pr[-1][0] else pr[0][2]
def voice(c, n, top, prev=None, low=45):
    """n notes of the chord, the highest near top and near the last one: close together, nothing twice until all are there."""
    best = None
    for t in range(top - 6, top + 5):
        if t % 12 not in c.upper: continue
        v, m = [t], t - 1
        while len(v) < n and m > low:
            if m % 12 in c.upper and (m % 12 not in [x % 12 for x in v] or len(set(x % 12 for x in v)) == len(set(c.upper))): v.append(m)
            m -= 1
        if len(set(x % 12 for x in v)) < min(n, len(set(c.upper))): continue
        cost = abs(t - top) * .6 + (sum(min(abs(a - b) for b in prev) for a in v) if prev else 0) + (abs(v[0] - prev[0]) * 1.2 if prev else 0) + 15 * sum(1 for a, b in zip(v, v[1:]) if a - b == 1)
        if best is None or cost < best[0]: best = (cost, v)
    return best[1]
def hold(pr, n=4, top=72, v=.7, leg=.98, low=45):
    out, p = [], None
    for b, l, c in pr: p = voice(c, n, top, p, low); out += [(b, l * leg, m, v, {}) for m in p]
    return out
def steps(pat): return [x for x in pat.replace(' ', '').split('|')]
def comp(pr, pat, n=4, top=72, v=.75, strum=0., gate=.92, low=45):
    """Chords in a rhythm: x X o , = strokes, - = let it ring."""
    P = steps(pat); b0 = pr[0][0]; end = pr[-1][0] + pr[-1][1]; out, p, b, i = [], None, b0, 0
    cells = [(b0 + 4 * j + s / 4, P[j % len(P)][s]) for j in range(int(np.ceil((end - b0) / 4))) for s in range(16)]
    for q, (b, ch) in enumerate(cells):
        if ch in VEL and b < end - 1e-6:
            l = 1
            while q + l < len(cells) and cells[q + l][1] == '-': l += 1
            p = voice(at_beat(pr, b), n, top, p, low); up = (q % 4) // 2 % 2; order = p if up else p[::-1]; out += [(b + strum * j, min(l / 4 * gate, end - b), m, v * VEL[ch] * (1 - .05 * j if strum else 1), {}) for j, m in enumerate(order)]
    return out
def ladder(c, lo, n): t = [m for m in range(lo, lo + 60) if m % 12 in c.tones]; return t[:n]
def arp(pr, idx, lo, v=.6, step=1, gate=.9, acc=(1, .72, .84, .72)):
    out, b, i = [], pr[0][0], 0; end = pr[-1][0] + pr[-1][1]
    while b < end - 1e-6:
        k = idx[i % len(idx)]
        if k is not None: c = at_beat(pr, b); out.append((b, step / 4 * gate, ladder(c, lo, 24)[k], v * acc[i % len(acc)], {}))
        b += step / 4; i += 1
    return out
def above(c, lo, n): return [m for m in range(lo, lo + 48) if m % 12 in c.upper][:n]
def finger(pr, pat, lo=43, hi=57, v=.55):
    """Broken chords of a guitar, a harp or a koto in eighths: 0 = the bass note, 1, 2, 3 ... the notes of the chord above it. Every string rings on until the harmony changes."""
    out, i, b = [], 0, pr[0][0]; end = pr[-1][0] + pr[-1][1]
    while b < end - 1e-6:
        k = pat[i % len(pat)]
        if k is not None: c = at_beat(pr, b); e = next((x + l for x, l, q in pr if x - 1e-6 <= b < x + l - 1e-6), end); out.append((b, min(2., e - b), lo + (c.bass - lo) % 12 if k == 0 else above(c, hi, 9)[k - 1], v * (1.12 if k == 0 else .92 if i % 2 == 0 else .8), {}))
        b += .5; i += 1
    return out
def roots(pr, lo=38, v=.55): return [(b, l, lo + (c.bass - lo) % 12, v, {}) for b, l, c in pr]
def bass(pr, pat, lo=28, v=.85, gate=.92):
    """r root, o an octave higher, 5 fifth, 7 the note below the next root, - ring on."""
    P = steps(pat); b0 = pr[0][0]; end = pr[-1][0] + pr[-1][1]; cells = [(b0 + 4 * j + s / 4, P[j % len(P)][s]) for j in range(int(np.ceil((end - b0) / 4))) for s in range(16)]; out = []
    for q, (b, ch) in enumerate(cells):
        if ch in '.-' or b >= end - 1e-6: continue
        l = 1
        while q + l < len(cells) and cells[q + l][1] == '-': l += 1
        c = at_beat(pr, b); m = lo + (c.bass - lo) % 12; w = v
        if ch == 'o': m += 12; w *= .9
        elif ch == '5': f = lo + (c.root + 7 - lo) % 12; m = f if f > m else f + 12
        elif ch == '7': nx = at_beat(pr, min(end - .1, b + 1.01 + l / 4)); t = lo + (nx.bass - lo) % 12; m = t - 2 if (t - 2) % 12 in SCALE else t - 1
        out.append((b, min(l / 4 * gate, end - b), m, w, {}))
    return out
SCALE = {2, 4, 6, 7, 9, 11, 1}
def harmonize(notes, pr, n=2):
    """Two more voices under a melody, taken from the chord of the moment."""
    out = []
    for b, d, m, v, o in notes:
        c = at_beat(pr, b); q = [x for x in range(m - 3, m - 14, -1) if x % 12 in c.tones][:n]; out.append((b, d, m, v, o)); out += [(b, d, x, v * .8, {}) for x in q]
    return out
def P(sec, name, inst, notes, lev, **o): PARTS.append(dict(sec=sec, name=name, inst=inst, notes=notes, lev=lev, **o)); return PARTS[-1]
def drums(sec, b0, bars, lev, sw=0., **pats):
    """Patterns of 16 steps, | between bars, repeated. lev: loudness of every drum."""
    for name, pat in pats.items():
        q = steps(pat); n = name.replace('_', ' ').strip(); L = []
        for j in range(bars):
            p = q[j % len(q)]; assert len(p) == 16, (name, p, len(p)); L += [(b0 + 4 * j + s / 4, 0, n, VEL[c], {}) for s, c in enumerate(p) if c in VEL]
        if L: P(sec, n, 'drum', L, lev[name], sw=sw)
def roll(sec, name, b0, b1, lev, step=lambda x: .25, a=.25, z=1., **o):
    L, b = [], b0
    while b < b1 - 1e-6: x = (b - b0) / (b1 - b0); L.append((b, 0, name, a + (z - a) * x ** 1.3, {})); b += step(x)
    P(sec, name + ' roll', 'drum', L, lev, **o)
def one(sec, name, b, lev, v=1., **o): P(sec, name + f' @{b}', 'drum', [(b, 0, name, v, {})] if not isinstance(b, (list, tuple)) else [(x, 0, name, v, {}) for x in b], lev, by='max', **o)
def timps(pr, pat='x.......x.......'):
    """Kettledrums on the bass note of the chord."""
    return [(b, 0, f'timp {38 + (m - 38) % 12}', v, {}) for b, l, m, v, o in bass(pr, pat.replace('x', 'r').replace('o', 'r'))]
def fx(sec, kind, b0, b1, lev, **o): P(sec, f'{kind} @{b0}', 'fx', [(b0, b1 - b0, kind, 1., o)], lev, by='max')
# ---- the theme (D major)
A = 'D5:3! E5:3 F#5:4! E5:2 D5:2 A5:2! | E5:3 F#5:3 E5:2 C#5:4 A4:2 B4:2 | C#5:3! E5:3 F#5:4! E5:2 C#5:2 E5:2 | D5:6! B4:2 D5:2 E5:2 F#5:2 A5:2'
A2_ = 'B5:3! A5:3 F#5:4! E5:2 D5:2 F#5:2 | E5:3 F#5:3 A5:6! F#5:2 E5:2 | F#5:3! E5:3 D5:2 E5:4 F#5:2 E5:2 |'
A2, A2B = A2_ + ' D5:12 A4:2 B4:2', A2_ + ' D5:8 -:2 D5:2 E5:2 F#5:2'
B1 = 'G5:6! ~F#5:2 E5:4 B4:4 | C#5:3 D5:3 E5:6! -:2 A4:2 | F#5:6! ~E5:2 C#5:4 A4:4 | B4:3 C#5:3 D5:6! -:2 D5:2'
B2 = 'E5:3! F#5:3 G5:4! F#5:2 E5:2 D5:2 | F#5:3! A5:3 A5:4! F#5:2 E5:2 C#5:2 | G5:3! A5:3 B5:4! A5:2 G5:2 F#5:2 |'
B2A, B2UP = B2 + ' A5:10! -:2 A4:2 B4:2', B2 + ' A5:8! D#5:2 F#5:2 B4:2 C#5:2'
CA, CA2, CB, CB2 = 'Gmaj7 A F#m7 Bm7', 'Gmaj7 A Em7:2 A7:2 D', 'Em7 A7 F#m7 Bm7', 'Em7 F#m7 Gmaj7 A7sus4:2 A:2'
ARP = [0, 2, 1, 3, 2, 4, 3, 1, 0, 2, 1, 3, 4, 3, 2, 1]; UPDOWN = [0, 1, 2, 3, 4, 5, 4, 3, 2, 3, 4, 5, 6, 5, 4, 2]
FLOOR = 'x...x...x...x...'; BACK = '....x.......x...'; OFF = '..x...x...x...x.'
# what every section is called, where it begins and ends, how loud the music is there (LUFS)
SECTIONS = dict(village=(0, 32, -20.3), beach=(32, 64, -19.5), orbit=(64, 92, -19.6), cliff0=(92, 96, -19.6), cliff=(96, 128, -20.2), out=(128, 136, -20), vertical=(136, 148, -19.6), canyon=(148, 164, -19.2), rain=(164, 176, -19.6), coast=(176, 188, -22), rise=(188, 198, -17.5), city=(198, 230, -11.8), metro1=(230, 246, -15.5), metro2=(246, 278, -14.8), metro3=(278, 294, -14), turn=(294, 300, -14.5), sights=(300, 332, -13.6), temple=(332, 340, -19.5), opera=(340, 348, -17), ferris=(348, 364, -15.2), start=(364, 372, -14.8), lift=(372, 380, -15.5), dive=(380, 386, -15),
    s1=(386, 402, -14), s2=(402, 418, -14), s3=(418, 434, -15.4), s4=(434, 450, -14.8), s5=(450, 466, -13.2), s6=(466, 482, -13.6), s7=(482, 498, -17.5), s8=(498, 514, -14.6), s9=(514, 530, -12.6), s10=(530, 546, -13), s11=(546, 562, -12.5), s12=(562, 584, -12), end=(584, 604, -16))
def write():
    PARTS.clear(); TONES.clear()
    # Until the city opens there is no drum and nothing hurries: the theme at half the speed, a guitar, a koto, a flute, and room for the sounds of the place
    # ==== village: a guitar that strolls, the koto hums the theme
    p = prog('Dadd9:8 A/C#:8 Bm7:8 Gmaj7:8', 0); t = [(-2, .95, 69, .5, {}), (-1, .95, 71, .54, {})] + mel(A, 0, v=.62, k=2); walk = [0, 2, 3, 4, 3, 2, 4, 3]
    P('village', 'koto', 'koto', t, 0, hum=.009, echo=.13, hall=.16); P('village', 'kalimba', 'kalimba', [n for n in mel(A, 0, 12, v=.5, k=2) if n[1] > 1.4], -10.5, echo=.3, hall=.2); P('village', 'flute', 'flute', [n for n in mel(A, 0, v=.5, k=2) if n[0] >= 16], -7, air=1.3, hall=.35, A=.12); P('village', 'nylon', 'nylon', finger(p, walk, v=.55), -6, hum=.007, hall=.08); P('village', 'strings', 'strings', hold(p[1:], 3, 66, .5, leg=1.), -10.5, A=1.1, R=.8, open=.42, hall=.3); P('village', 'cello', 'strings', roots(p[1:]), -11.5, A=.7, R=.7, open=.4, hall=.2)
    P('village', 'glock', 'glock', [(14.5, 2, 88, .4, {}), (15, 2, 85, .35, {}), (15.5, 3, 81, .4, {}), (29, 2, 90, .4, {}), (29.5, 2, 93, .35, {}), (30.5, 3, 86, .35, {})], -17, echo=.4, hall=.3)
    # ==== over the roofs and the beach: a flute, the traveller looks at the sea
    p = prog('Em7:8 A5:8 F#m7:8 Bm7:8', 32); P('beach', 'flute', 'flute', mel(B1, 32, v=.62, k=2), 0, air=1.2, hall=.28, echo=.12); P('beach', 'nylon', 'nylon', finger(p, walk, v=.5), -6, hum=.007, hall=.08); P('beach', 'harp', 'harp', [(b + .25 * i, 2.5, m, .38 + .02 * i, {}) for b, l, c in p for i, m in enumerate(above(c, 52, 8))], -8.5, hall=.25)
    P('beach', 'koto', 'koto', [(44.5, 1, 81, .5, {}), (45, 1, 83, .5, {}), (45.5, 1, 85, .52, {}), (46, 2, 88, .55, {}), (60, 1, 78, .5, {}), (60.5, 1, 81, .5, {}), (61, 1, 83, .52, {}), (61.5, 1, 86, .55, {}), (62, 2, 90, .55, {})], -7, hum=.008, echo=.2, hall=.2, pan=.2); P('beach', 'strings', 'strings', hold(p, 4, 67, .5, leg=1.), -8.5, A=.9, R=.8, open=.48, hall=.3); P('beach', 'cello', 'strings', roots(p), -10, A=.6, R=.7, open=.4, hall=.2)
    # ==== the village from above, over the hill: the same tune in the strings, wide and quiet
    p = prog('Gmaj7:8 A/G:8 Bm7:4 Em7:4 A7sus4:4', 64); m = mel('|'.join(A2_.split('|')[:3]), 64, v=.66, k=2) + mel('E5:14 -:2', 88, v=.55); P('orbit', 'violins', 'strings', m, 0, A=.16, R=.45, open=.95, hall=.3); P('orbit', 'flute', 'flute', m, -7, hall=.3); P('orbit', 'harp', 'harp', finger(p, [0, 2, 3, 4, 5, 4, 3, 2], v=.5), -6, hall=.22); P('orbit', 'horns', 'horns', hold(p, 3, 62, .5, leg=1.), -9.5, A=.5, R=.6, open=.7, hall=.3); P('orbit', 'strings', 'strings', hold(p, 4, 71, .5, leg=1.), -8.5, A=.8, R=.7, open=.5, hall=.3); P('orbit', 'cello', 'strings', roots(p), -8.5, A=.5, R=.6, open=.45, hall=.2)
    P('orbit', 'glock', 'glock', [(71, 2, 90, .4, {}), (71.5, 2, 93, .38, {}), (79, 2, 88, .4, {}), (79.5, 3, 93, .35, {}), (85, 2, 90, .4, {}), (85.5, 2, 95, .35, {}), (86.5, 3, 93, .35, {})], -14.5, echo=.35, hall=.3)
    # ==== the old quarter under the cliff: a bamboo flute, single notes of the koto, a wind chime, a bell far away
    p = prog('Bm7', 92); one('cliff0', 'odaiko', 92, -7, v=.6, hall=.8); P('cliff0', 'koto', 'koto', [(92 + .4 * i, 2.5, midi(x), .62 - .03 * i, {}) for i, x in enumerate('F#5 D5 C#5 B4 F#4 D4 B3'.split())], -1, hall=.25, echo=.2); P('cliff0', 'choir', 'choir oo', hold(p, 3, 66, .6, leg=1.), -6, A=.6, hall=.4); P('cliff0', 'shakuhachi', 'shakuhachi', mel('-:8 D5:3 ~E5:5', 92, v=.6), -2, hall=.45)
    p = prog('Bm7:8 Gmaj7:8 Em7:8 F#m7:8', 96); P('cliff', 'shakuhachi', 'shakuhachi', mel('F#5:8! G5:2 ~F#5:2 D5:4 | D5:6 ~C#5:2 B4:8 | B4:4 D5:4 E5:6 ~F#5:2 | ~C#5:13 -:3', 96, v=.66, k=2), 0, hall=.42, air=.8); P('cliff', 'koto', 'koto', finger(p, [0, None, 2, 3, None, 4, 3, None], v=.6), -4.5, hum=.01, hall=.2, echo=.18, pan=.2); P('cliff', 'choir', 'choir oo', hold(p, 3, 66, .55, leg=1.), -9.5, A=.9, hall=.4); P('cliff', 'cello', 'strings', roots(p), -9, A=.8, R=.8, open=.4, hall=.25); P('cliff', 'strings', 'strings', hold(p, 4, 67, .5, leg=1.), -12, A=1.2, R=.9, open=.4, hall=.3)
    P('cliff', 'wind chime', 'glock', [(b, 3, m, v, {}) for b, m, v in ((97.6, 90, .4), (98.1, 95, .3), (103.2, 93, .35), (109.4, 90, .4), (109.7, 97, .25), (116.3, 95, .35), (121.5, 90, .35), (122.2, 93, .3))], -15, hall=.4, echo=.2); P('cliff', 'bell', 'bonsho', [(beat_at(MARK['pagoda'] + .1), 6, 47, .8, {})], -11, by='max', hall=.6)
    p = prog('Gmaj7:4 A:4', 128); P('out', 'flute', 'flute', mel('B4:6 D5:6 F#5:4 | E5:14 -:2', 128, v=.6), 0, hall=.3, echo=.12); P('out', 'harp', 'harp', finger(p, [0, 2, 3, 4, 5, 4, 3, 2], v=.5), -5, hall=.22); P('out', 'strings', 'strings', hold(p, 4, 69, .55, leg=1.), -7, A=.7, R=.7, open=.5, hall=.3); P('out', 'cello', 'strings', roots(p), -9, A=.5, R=.6, open=.45, hall=.2)
    # ==== the vertical city at dusk: vibraphone and electric piano, the lights shimmer
    p = prog('Gmaj7:8 A:4 F#m7:8 Bm7:4 F#7sus4:2 F#7:2', 136); q = [x for x in p if x[0] < 148]; r = [x for x in p if x[0] >= 148]; m = mel('D5:6! E5:6 F#5:4 | F#5:4 E5:4 D5:4 A5:4 | E5:6! F#5:6 E5:4', 136, v=.62); n = mel('C#5:6! E5:6 F#5:4 | F#5:4 E5:4 C#5:4 E5:4 | D5:12! B4:4 | C#5:8 A#4:8', 148, v=.62)
    for sec, c, tune in (('vertical', q, m), ('canyon', r, n)): P(sec, 'vibes', 'vibes', tune, 0, hall=.22, echo=.22); P(sec, 'musicbox', 'musicbox', [(b, d, x + 12, v, o) for b, d, x, v, o in tune], -8, hall=.25, echo=.25); P(sec, 'epiano', 'epiano', comp(c, 'x-------o-------', 4, 66, .5, strum=.03), -6, echo=.1, hall=.12); P(sec, 'arp', 'arp', [(b, .45, m, v, o) for b, l, m, v, o in finger(c, [1, 4, 2, 5, 3, 6, 4, 2], hi=69, v=.55)], -11, open=.75, echo=.35, hall=.12); P(sec, 'pad', 'pad', hold(c, 4, 66, .5, leg=1.), -11, open=1., hall=.25); P(sec, 'cello', 'strings', roots(c), -9.5, A=.5, R=.6, open=.4, hall=.15)
    P('canyon', 'soft lead', 'soft lead', n, -9, open=.45, hall=.2); P('canyon', 'drops', 'drum', [(b, 0, 'drop', v, {}) for b, v in ((157.6, .5), (159.1, .35), (160.4, .6), (161.7, .4), (163.2, .5))], -14, hall=.5)
    # ==== neon in the rain
    p = prog('Gmaj7 F#7 Bm7', 164); m = mel('D5:6! E5:6 F#5:4 | E5:6! C#5:6 A#4:4 | B4:8! D5:4 F#5:4', 164, v=.62); P('rain', 'vibes', 'vibes', m, 0, hall=.25, echo=.28); P('rain', 'epiano', 'epiano', comp(p, 'x-----o---o-----', 4, 66, .5, strum=.03), -5, echo=.12, hall=.12); P('rain', 'soft lead', 'soft lead', m, -9, open=.45, hall=.2); P('rain', 'pad', 'pad', hold(p, 4, 66, .5, leg=1.), -10.5, hall=.25); P('rain', 'cello', 'strings', roots(p), -9, A=.4, R=.6, open=.4, hall=.15); P('rain', 'drops', 'drum', [(b, 0, 'drop', v, {}) for b, v in ((165.3, .5), (167.7, .35), (168.6, .55), (171.2, .4), (172.4, .5), (174.8, .35))], -14, hall=.5)
    p = prog('Gmaj7 A7sus4 A7sus4', 176); P('coast', 'piano', 'piano', arp(p[:2], [0, 2, 4, 6, 8, None, 6, None], 43, .5, 2, 3.) + mel('B4:4 D5:4 F#5:8 | G5:6 F#5:2 E5:8 | A5:16', 176, v=.64), 0, hall=.45); P('coast', 'piano high', 'piano', [(184, 4, 93, .4, {}), (184, 4, 45, .36, {})], -8, hall=.5); P('coast', 'pad', 'pad', hold(p[:2], 4, 71, .6), -6, hall=.3); P('coast', 'strings', 'strings', [(180, 7.2, 81, .5, {}), (180, 7.2, 76, .4, {})], -10, open=.5, hall=.4)
    # ==== the head turns, and there is the city
    prog('A7sus4:10', 188); fx('rise', 'swell', 188, 197, 0, notes=[45, 57, 62, 64, 67, 69, 74]); fx('rise', 'rise', 188, 197, -3); P('rise', 'choir', 'choir oo', [(188, 8.9, m, .75, dict(tv=2.2, a='u', b='a', A=3.0)) for m in (57, 62, 64, 69, 74)], -3, hall=.4, ramp=(1, 1), grow=9); P('rise', 'strings', 'strings', mel('-:8 E5:8 F#5:8 G5:4 A5:4 B5:4', 188, v=.9, whole=False) + mel('-:8 E4:8 F#4:8 G4:4 A4:4 B4:4', 188, v=.9, whole=False), -4, grow=8); roll('rise', 'snare', 190, 197, -3, step=lambda x: .5 if x < .45 else .25 if x < .8 else .125, a=.22); roll('rise', 'taiko', 188, 197, -4, step=lambda x: 1 if x < .3 else .5 if x < .7 else .25, a=.3); one('rise', 'timp 45', 188, -7, hall=.3)
    P('rise', 'pickup', 'lead', [(197, .46, 69, .85, {}), (197.5, .46, 71, .95, {})], 0, by='max', echo=.25, plate=.3); P('rise', 'pickup koto', 'koto', [(197, .46, 69, .9, {}), (197.5, .46, 71, .95, {})], -5, by='max'); fx('rise', 'reverse', 196.4, 198, -3)
    p = prog(CA + ' ' + CA2, 198); m = A + '|' + A2_ + ' D5:10! -:6'; full('city', p, m, 198, 8, 0)
    # the dive: the last bar falls
    for q in PARTS:  # nobody holds a note against the falling chord
        if q['sec'] == 'city' and q['inst'] not in ('drum', 'fx'): q['notes'] = [(b, min(l, 227 - b), m, v, o) for b, l, m, v, o in q['notes'] if b < 226.9]
        elif q['sec'] == 'city' and q['inst'] == 'drum': q['notes'] = [n for n in q['notes'] if n[0] < 228]
    fx('city', 'stop', 226.95, 229.8, -4, notes=[38, 50, 54, 57, 62, 66]); fx('city', 'fall', 222, 230, -5)
    # ==== under the streets: a deep beat, the joints of the rails, the bells of the stations; at the main station the departure tune is the theme
    p = prog('Bm7 Bm7 Gmaj7 A', 230); roll_ = 'r.rr.r.rr.rr.ro.'
    P('metro1', 'bass', 'bass', bass(p, roll_), -2.5, ramp=(.6, 1.1)); P('metro1', 'sub', 'sub', bass(p, 'r-----r-r-----r-'), -6); P('metro1', 'stab', 'stab', comp(p, '......x.........|......x......o..', 4, 69, .8, gate=1.), -6, echo=.5, hall=.25, open=.5); P('metro1', 'chime', 'chime', mel('A5:2 F#5:2 D5:2 E5:10', 234, v=.8), -4, by='max', hall=.35, echo=.2); P('metro1', 'arp', 'arp', arp(p, [0, None, 3, 1, None, 4, 2, None], 50, .7), -9, ramp=(.3, .8), echo=.35)
    drums('metro1', 230, 4, dict(deep_kick=-3, rail=-6, tick=-15, open_hat=-14, snap=-10), deep_kick=FLOOR, rail='x.o.....x.o.....', tick='o,x,o,x,o,x,o,x,', open_hat='................|................|..x...x...x...x.|..x...x...x...x.', snap='................|................|....x.......x...|....x.......x..o'); one('metro1', 'odaiko', 230, -2); roll('metro1', 'snare', 244, 246, -9)
    p = prog('Bm7 A/C# D Gmaj7 Bm7 Gmaj7 D A', 246); P('metro2', 'bass', 'bass', bass(p, roll_), -3.5); P('metro2', 'sub', 'sub', bass(p, 'r-----r-r-----r-'), -7); P('metro2', 'arp', 'arp', arp(p, UPDOWN, 57, .75), -4.5, ramp=(.7, 1.3), echo=.25); P('metro2', 'stab', 'stab', comp(p, '..x..x....x..x..', 4, 71, .75, gate=.8), -7, echo=.3); P('metro2', 'pad', 'pad', hold(p[:5], 4, 71, .6), -9); P('metro2', 'strings', 'strings', hold(p[5:], 5, 76, .75), -6, ramp=(.6, 1.1)); P('metro2', 'chime', 'chime', mel('D5:2 E5:2 A5:2 F#5:10', 257, v=.8), -3, by='max', hall=.35, echo=.2)
    P('metro2', 'lead', 'soft lead', mel('-:16 | -:16 | F#5:6! E5:2 D5:4 A4:4 | B4:6! D5:2 F#5:8 | -:16 | D5:3! E5:3 F#5:4! E5:2 D5:2 A5:2 | F#5:6! E5:2 D5:4 A5:4 | E5:3! F#5:3 E5:2 C#5:4 E5:4', 246, v=.75), -1, echo=.3)
    drums('metro2', 246, 8, dict(kick=-3.5, rail=-9, clap=-6, hat=-13, open_hat=-12, tick=-16), kick='|'.join([FLOOR] * 7) + '|x...x...x...x.x.', rail='x.o.....x.o.....', clap='....x.......x...|....x.......x..,', hat='x,ox,xo,x,ox,xoo', open_hat=OFF, tick='o,x,o,x,o,x,o,x,'); one('metro2', 'crash', [246, 266], -7); roll('metro2', 'snare', 270, 278, -7, step=lambda x: .5 if x < .5 else .25); fx('metro2', 'rise', 270, 278, -6)
    p = prog(CA, 278); P('metro3', 'chime', 'chime', mel(A, 278, v=.85), 0, hall=.25, echo=.25); P('metro3', 'musicbox', 'musicbox', mel(A, 278, 12, v=.7), -6, echo=.2); P('metro3', 'lead', 'soft lead', mel(A, 278, -12, v=.7), -6); P('metro3', 'bass', 'bass', bass(p, 'r.r.o.r.r.r.o.r.'), -3.5); P('metro3', 'sub', 'sub', bass(p, 'r--r--r-r--r--..'), -7); P('metro3', 'supersaw', 'supersaw', comp(p, 'x--x--x---x-x-x-', 4, 71, .7), -6, ramp=(.6, 1.1), duck=.7); P('metro3', 'strings', 'strings', hold(p, 5, 76, .8), -7.5); P('metro3', 'arp', 'arp', arp(p, UPDOWN, 62, .7), -9, echo=.2)
    drums('metro3', 278, 4, dict(kick=-3.5, rail=-9, clap=-5.5, hat=-13, open_hat=-11, ride=-15), kick=FLOOR, rail='x.o.....x.o.....', clap='....x.......x...', hat='x,ox,xo,x,ox,xoo', open_hat=OFF, ride='x.x.x.x.x.x.x.x.'); one('metro3', 'crash', 278, -6)
    # ==== a step up into F major
    p = prog('Bb/C:3 C7:3', 294); P('turn', 'brass', 'brass', hold(p, 4, 72, .85), -1, ramp=(.5, 1.2), grow=6); P('turn', 'strings', 'strings', hold(p, 5, 79, .85), -4, grow=6); P('turn', 'sub', 'sub', [(294, 5.4, 36, .9, {})], -6); P('turn', 'bass', 'bass', [(294 + .25 * i, .2, 36, .85, {}) for i in range(22)], -5, ramp=(.4, 1.3)); roll('turn', 'big snare', 294, 299.5, -3, step=lambda x: .5 if x < .45 else .25); roll('turn', 'taiko', 294, 299.5, -4, step=lambda x: .5 if x < .4 else .25); fx('turn', 'rise', 294, 299.6, -4); P('turn', 'kick', 'drum', [(294 + i, 0, 'kick', .85, {}) for i in range(5)], -4); P('turn', 'pickup', 'horns', [(299, .5, 60, .9, {}), (299.5, .5, 62, .95, {})], -2, by='max'); fx('turn', 'reverse', 297.5, 300, -4)
    # ==== the landmarks: the theme at half the speed, one chord for each of them
    p = prog('Bbmaj7 Bbmaj7/D C C/E Am7 A7 Dm7 Dm7/C', 300); m = mel(A, 300, 3, v=.88, k=2)
    P('sights', 'horns', 'horns', [(b, d, x - 12, v, o) for b, d, x, v, o in m], 0, hall=.25); P('sights', 'brass', 'brass', harmonize([(b, d, x - 12, v, o) for b, d, x, v, o in m], p, 1), -3.5, open=.8); P('sights', 'strings', 'strings', m, -2.5, hall=.25); P('sights', 'strings low', 'strings', hold(p, 4, 65, .75), -7.5); P('sights', 'choir', 'choir', hold(p, 4, 72, .7), -8.5, hall=.35); P('sights', 'arp', 'pluck', arp(p[:6], UPDOWN, 58, .7) + arp(p[6:], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 9, 10, 11, 12], 50, .85), -8.5, echo=.2)
    P('sights', 'bass', 'bass', bass(p, 'r--r--r-r-----o.', lo=33), -6.5); P('sights', 'sub', 'sub', bass(p, 'r-----r-r-------'), -6.5); P('sights', 'cello', 'strings', bass(p, 'r-------r-------', lo=36), -8, open=.5)
    drums('sights', 300, 8, dict(kick=-4.5, big_snare=-4.5, taiko=-7, odaiko=-6, shaker=-15, ride=-14.5, shime=-12), kick='x.....x.x.......|x.....x.x.x.....', big_snare='........x.......', taiko='x..x..x...x.x...|x..x..x...x.xxx.', odaiko='X...............', shaker='o,x,o,x,o,x,o,x,', ride='x.x.x.x.x.x.x.x.', shime='................|................|................|................|x.x,xx.,x.x,xxx,|x.x,xx.,x.x,xxx,|................|................'); one('sights', 'crash', [300, 308, 316, 324], -5); fx('sights', 'boom', 300, 304, -2, f=43.65)
    P('sights', 'koto', 'koto', [n for n in mel(A, 300, 3, k=2) if 316 <= n[0] < 324] + arp([x for x in p if 316 <= x[0] < 324], [0, 2, 3, 4], 53, .6), -5, by='gate', echo=.2); roll('sights', 'big snare', 328, 331.7, -5); fx('sights', 'rise', 326, 331.8, -6); P('sights', 'timp', 'drum', timps(p), -8.5, hall=.3)
    # dawn at the temple: one bell, one flute
    p = prog('Bbmaj7 Gm7', 332); P('temple', 'bell', 'bonsho', [(332, 8, 46, 1., {}), (338, 6, 46, .5, {})], -1, by='max', hall=.35); P('temple', 'shakuhachi', 'shakuhachi', mel('-:2 D5:4! ~C5:6 A4:4 | ~G4:4 ~F4:4 ~A4:8', 332, v=.9), 0, hall=.5); P('temple', 'pad', 'pad', hold(p, 5, 70, .6), -6, hall=.3); P('temple', 'koto', 'koto', mel('-:8 F5:2 A5:2 D6:4 | -:8 G5:2 Bb5:2 D6:4', 332, v=.6), -6, echo=.35, hall=.3); P('temple', 'sub', 'sub', [(332, 7.6, 34, .6, {})], -9); fx('temple', 'reverse', 338, 340, -8)
    p = prog('C C/Bb', 340); P('opera', 'violins', 'strings', mel('G5:6! A5:6 C6:4 | ~C6:8 ~A5:4 ~G5:4', 340, v=.9), 0, hall=.3); P('opera', 'soprano', 'soprano', mel('G5:6! A5:6 C6:4 | ~C6:8 ~A5:4 ~G5:4', 340, v=.9), -4, hall=.5); P('opera', 'strings', 'strings', hold(p, 5, 76, .75), -3, hall=.3); P('opera', 'cello', 'strings', bass(p, 'r-------r-------', lo=36), -7); P('opera', 'harp', 'harp', arp(p, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5, 4, 2], 48, .7), -5, hall=.2); P('opera', 'choir', 'choir oo', hold(p, 4, 72, .6), -7, hall=.4); roll('opera', 'timp 46', 344, 348, -9, a=.15, z=.8); one('opera', 'crash', 340, -11); P('opera', 'sub', 'sub', bass(p, 'r-------r-------'), -9)
    p = prog('Gm7 C7sus4 F F/A', 348); m = mel(A2_.split('|')[2], 348, 3, k=2) + mel('D5:8 F#5:4 A5:4 | A5:16', 356, 3, k=1); P('ferris', 'musicbox', 'musicbox', [(b, d, x + 12, v, o) for b, d, x, v, o in m], -1, echo=.25, hall=.15); P('ferris', 'strings', 'strings', m, -4, grow=5); P('ferris', 'pizz', 'pizz', comp(p, 'x...o.x...o.x.o.', 4, 72, .8, gate=.8), -6); P('ferris', 'glock', 'glock', arp(p, [5, None, 7, None, 6, None, 8, None], 65, .5), -11, echo=.2); P('ferris', 'pad', 'strings', hold(p, 5, 72, .7), -6, ramp=(.6, 1.2)); P('ferris', 'bass', 'bass', bass(p, 'r-----r-r---r-o.', lo=33), -6); P('ferris', 'sub', 'sub', bass(p, 'r-----r-r-------'), -7); P('ferris', 'horns', 'horns', [(356, 3.8, 65, .8, {}), (360, 3.8, 69, .85, {}), (356, 3.8, 60, .7, {}), (360, 3.8, 65, .7, {})], -4, grow=4)
    drums('ferris', 348, 4, dict(kick=-5, big_snare=-6, shaker=-14, tamb=-14, taiko=-8), kick='................|................|x.....x.x.......|x...x...x.x.x.x.', big_snare='................|................|........x.......|................', shaker='o,x,o,x,o,x,o,x,', tamb='....x.......x...', taiko='................|................|x..x..x...x.x...|x.x.x.x.xxxxxxxx'); one('ferris', 'crash', 356, -7); fx('ferris', 'rise', 358, 364, -6)
    # ==== the aircraft: everything pushes, then the wheels leave the ground and the beat stops
    p = prog('A7sus4 A7', 364); P('start', 'bass', 'bass', [(364 + .25 * i, .2, 33 + (12 if i % 4 == 3 else 0), .9, {}) for i in range(31)], -2.5, ramp=(.35, 1.5)); P('start', 'sub', 'sub', [(364, 7.6, 33, .9, {})], -6); P('start', 'spiccato', 'spiccato', arp(p, [0, 1, 2, 1], 57, .85) + arp(p, [3, 4, 5, 4], 57, .7), -4, ramp=(.7, 1.3)); P('start', 'brass', 'brass', harmonize(mel('A4:4! D5:4 E5:8! | E5:4! G5:4 A5:8!', 364, v=.9), p, 1), 0, hall=.2); P('start', 'strings', 'strings', hold(p, 5, 76, .8), -6, grow=5); roll('start', 'snare', 364, 371.6, -3.5, step=lambda x: .25 if x < .7 else .125, a=.35); P('start', 'kick', 'drum', [(364 + i, 0, 'kick', .9, {}) for i in range(4)] + [(368 + .5 * i, 0, 'kick', .9, {}) for i in range(7)], -3.5); roll('start', 'timp 45', 364, 371.6, -7, step=lambda x: .25); one('start', 'crash', 364, -6); fx('start', 'rise', 364, 371.7, -3); roll('start', 'taiko', 368, 371.6, -5)
    p = prog('Dadd9 G/D', 372); P('lift', 'strings', 'strings', mel('F#6:8! ~E6:4 ~D6:4 | B5:6! ~A5:2 B5:4 D6:4', 372, v=.85), 0, hall=.4); P('lift', 'lead', 'soft lead', mel('F#5:8! ~E5:4 ~D5:4 | B4:6! ~A4:2 B4:4 D5:4', 372, v=.8), -3, echo=.25, hall=.2); P('lift', 'pad', 'supersaw', hold(p, 5, 74, .7), -5, open=.6, hall=.2); P('lift', 'choir', 'choir', hold(p, 4, 74, .75), -5, hall=.45); P('lift', 'cello', 'strings', [(372, 3.9, 50, .8, {}), (372, 3.9, 57, .6, {}), (376, 3.9, 50, .8, {}), (376, 3.9, 59, .6, {})], -6, hall=.2); P('lift', 'harp', 'harp', arp(p, [0, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5, 4, 3, 2], 50, .7), -6, echo=.2, hall=.2); P('lift', 'sub', 'sub', [(372, 7.6, 38, .95, dict(drop=5))], -4); one('lift', 'crash', 372, -3); fx('lift', 'boom', 372, 376, 0); one('lift', 'ride', [372, 374, 376, 378], -12)
    p = prog('A7sus4:4 A:2', 380); P('dive', 'supersaw', 'supersaw', hold(p, 5, 74, .8), -3, ramp=(.4, 1.3), duck=.6); P('dive', 'arp', 'arp', arp(p, UPDOWN, 57, .8), -4, ramp=(.5, 1.3), echo=.2); P('dive', 'bass', 'bass', bass(p, 'r.r.r.r.r.r.r.r.'), -5); P('dive', 'sub', 'sub', [(380, 5, 33, .85, {})], -7); P('dive', 'kick', 'drum', [(380 + i, 0, 'kick', .85, {}) for i in range(5)], -4); roll('dive', 'snare', 380, 385, -4, step=lambda x: .5 if x < .4 else .25 if x < .8 else .125, a=.35); roll('dive', 'clap', 382, 385, -6, step=lambda x: .5 if x < .5 else .25); fx('dive', 'rise', 380, 385.6, -4); P('dive', 'pickup', 'steelpan', [(385, .45, 69, .85, {}), (385.5, .45, 71, .95, {})], 0, by='max', echo=.2); P('dive', 'strings', 'strings', mel('E5:8 F#5:4 G5:4 | A5:4', 380, v=.8, whole=False), -4, grow=4); fx('dive', 'reverse', 384.4, 386, -4)
    streets(); finale()
def full(sec, p, m, b0, bars, up, extra=True):
    """Everybody."""
    P(sec, 'lead', 'lead', mel(m, b0, up, v=.9), 0, echo=.16, plate=.2, duck=.15); P(sec, 'koto', 'koto', mel(m, b0, up, v=.9), -7, echo=.1); P(sec, 'glock', 'glock', mel(m, b0, up + 12, v=.6), -14, echo=.2); P(sec, 'supersaw', 'supersaw', comp(p, 'x--x--x---x-x-x-', 5, 73 + up, .85, gate=.98), -4, duck=.75); P(sec, 'supersaw low', 'supersaw', hold(p, 4, 62 + up, .75), -7.5, duck=.75, open=.7); P(sec, 'choir', 'choir', hold(p, 4, 74 + up, .8), -9.5, duck=.4, hall=.3); P(sec, 'pluck', 'pluck', arp(p, UPDOWN, 69 + up, .65), -11, echo=.2)
    P(sec, 'bass', 'bass', bass(p, 'r.r.o.r.r.r.o.r.'), -4, duck=.55); P(sec, 'reese', 'reese', bass(p, 'r-------r-------'), -9, duck=.6); P(sec, 'sub', 'sub', bass(p, 'r---r---r---r---'), -5.5, duck=.75); P(sec, 'guitar', 'steel', [(b, d, x, v, o) for b, d, r, v, o in bass(p, 'x.....x...x.....'.replace('x', 'r').replace('.', '-'), lo=33) for x in (r, r + 7, r + 12)], -8.5, amp=1)
    n = bars; a = [FLOOR] * n; c = [BACK] * n; a[3] = 'x...x...x...x.x.'; drums(sec, b0, n, dict(kick=-3, clap=-5.5, snare=-5.5, open_hat=-10, hat=-13.5, ride=-14, tamb=-15), kick='|'.join(a), clap='|'.join(c), snare='|'.join(c[:3] + ['....x.......x.xx'] + c[4:]), open_hat=OFF, hat='x,o,x,o,x,o,x,oo', ride='x.x.x.x.x.x.x.x.', tamb='..x...x...x...x.')
    one(sec, 'crash', [b0 + 8 * i for i in range((bars + 1) // 2)], -4); one(sec, 'odaiko', [b0, b0 + 8, b0 + 16][: (bars + 2) // 3], -4, hall=.3); fx(sec, 'boom', b0, b0 + 4, 0); P(sec, 'toms', 'drum', [(b0 + 14.5 + .25 * i, 0, f'tom{1 + i * 4 // 6}', .8 + .03 * i, {}) for i in range(6)], -5)
    if extra: P(sec, 'strings', 'strings', mel('D6:16 | C#6:16 | A5:8 C#6:8 | D6:8 F#6:8 | D6:16 | C#6:8 E6:8 | D6:8 C#6:8 | D6:16', b0, up, v=.8), -8, hall=.25)
def streets():
    s = [386 + 16 * i for i in range(12)]; end = lambda sec, b, lev=-8: (roll(sec, 'snare', b + 14, b + 16, lev, a=.35), fx(sec, 'rise', b + 10, b + 15.8, -7))
    # 1 虹岛, the holiday island: steel pan, ukulele, marimba
    b = s[0]; p = prog(CA, b); P('s1', 'steelpan', 'steelpan', mel(A, b, v=.88), 0, echo=.15); P('s1', 'whistle', 'whistle', mel(A, b, 12, v=.7), -7, echo=.15); P('s1', 'uke', 'uke', comp(p, 'x..xo.x.x..xo.x.', 4, 76, .8, strum=.022), -5.5, pan=-.25); P('s1', 'marimba', 'marimba', arp(p, ARP, 62, .7), -7, pan=.25); P('s1', 'ebass', 'ebass', bass(p, 'r..r..o.r..r..5.'), -5); P('s1', 'sub', 'sub', bass(p, 'r--r--..r--r--..'), -7); P('s1', 'strings', 'strings', hold(p, 4, 74, .6), -11)
    drums('s1', b, 4, dict(kick=-4, clap=-6.5, conga=-9, conga_lo=-10, shaker=-13, open_hat=-13, tamb=-14), kick=FLOOR, clap=BACK, conga='..x..,o...x..xo.', conga_lo='x.....x.x.......', shaker='o,x,o,x,o,x,o,x,', open_hat=OFF, tamb='....x.......x...'); one('s1', 'crash', b, -6); fx('s1', 'boom', b, b + 3, -5); end('s1', b)
    # 2 灰町市场, the market at the harbour: clarinet, accordion, the bells of the street musicians
    b = s[1]; p = prog(CA2, b); P('s2', 'clarinet', 'clarinet', mel(A2B, b, v=.88), 0, echo=.12); P('s2', 'koto', 'koto', mel(A2B, b, v=.8), -7); P('s2', 'accordion', 'accordion', comp(p, OFF, 4, 71, .8, gate=1.6), -6, pan=-.2); P('s2', 'pizz', 'pizz', arp(p, [0, None, 2, 1, None, 2, 3, None], 57, .85), -8, pan=.25); P('s2', 'ebass', 'ebass', bass(p, 'r...5...r...5.7.'), -3.5); P('s2', 'sub', 'sub', bass(p, 'r-..5-..r-..5-..'), -7)
    drums('s2', b, 4, dict(kick=-4.5, snare=-7, kane=-12, shime=-11, taiko_hi=-8, hat=-14, clap=-10), kick=FLOOR, snare='....x..,....x..,', kane='x.oxx.oxx.oxx.xx', shime='..x...x...x.x.x.', taiko_hi='x.......x..x....', hat='x,o,x,o,x,o,x,oo', clap=BACK); one('s2', 'crash', b, -7); end('s2', b)
    # 3 大岛团地, the housing estate: late morning, two-step, ocarina
    b = s[2]; p = prog(CB, b); P('s3', 'ocarina', 'ocarina', mel(B1, b, v=.85), 0, echo=.2, sw=.14); P('s3', 'epiano hi', 'epiano', mel(B1, b, v=.5), -8, sw=.14); P('s3', 'epiano', 'epiano', comp(p, 'x--.x-..x--..x-.', 5, 71, .72), -4, sw=.14); P('s3', 'nylon', 'nylon', arp(p, ARP, 57, .55), -9, pan=.3, sw=.14); P('s3', 'bass', 'bass', bass(p, 'r--..r..r-..o.r.'), -4.5, sw=.14); P('s3', 'sub', 'sub', bass(p, 'r--..r-.r--.....'), -5.5, sw=.14); P('s3', 'pad', 'pad', hold(p, 4, 72, .6), -9)
    drums('s3', b, 4, dict(kick=-4, snare=-7, snap=-8, hat=-13, shaker=-15, wood=-14), sw=.14, kick='x.........x.....|x.....x...x.....', snare='....x.......x...|....x..,....x...', snap=BACK, hat='x.oxx.oxx.oxx.ox', shaker='o,x,o,x,o,x,o,x,', wood='.......x......x.'); one('s3', 'splash', b, -9); end('s3', b, -11)
    # 4 龟泽, the old low town: koto, a bamboo flute, it gathers speed
    b = s[3]; p = prog(CB2, b); P('s4', 'koto', 'koto', mel(B2A, b, v=.9), 0, echo=.18); P('s4', 'shakuhachi', 'shakuhachi', mel(B2A, b, v=.75), -5, air=.6); P('s4', 'koto low', 'koto', arp(p, [0, 1, 2, 3], 50, .65), -8, pan=.3); P('s4', 'nylon', 'nylon', comp(p, 'x..xo.x.x..xo.x.', 4, 69, .7, strum=.02), -8, pan=-.3); P('s4', 'bass', 'bass', bass(p, 'r..r..r.r..r..o.'), -5); P('s4', 'ebass', 'ebass', bass(p, 'r..r..r.r..r..o.'), -6); P('s4', 'sub', 'sub', bass(p, 'r--r--r-r--r--..'), -7); P('s4', 'strings', 'strings', hold(p, 5, 74, .7), -8, ramp=(.6, 1.1), grow=3)
    drums('s4', b, 4, dict(kick=-4.5, clap=-7, shaker=-14, hat=-14, taiko_hi=-10, wood=-13), kick=FLOOR, clap='....x.......x...|....x.......x...|....x.......x...|....x...x.x.xxxx', shaker='o,x,o,x,o,x,o,x,', hat=OFF, taiko_hi='x..x..x.x..x..x.', wood='..x...x...x..xx.'); one('s4', 'crash', b, -8); end('s4', b, -7)
    # 5 押川商店街, the arcade: brass, clavinet, slap bass
    b = s[4]; p = prog('Gmaj7 A7 F#m7 Bm7', b); P('s5', 'brass', 'brass', harmonize(mel(A, b, v=.92, leg=.8), p, 2), 0, plate=.15); P('s5', 'clav', 'clav', comp(p, 'x.oo.xo.x.oo.xox', 3, 67, .75, gate=.55), -7.5, pan=-.3); P('s5', 'slap', 'slap', bass(p, 'r.or..r.o.r.r.o7'), -3.5); P('s5', 'sub', 'sub', bass(p, 'r-..r-..r-..r-..'), -7); P('s5', 'epiano', 'epiano', comp(p, '..x--.x-..x--.x-', 5, 72, .75), -7, pan=.2); P('s5', 'spiccato', 'spiccato', mel('-:16 | -:8 A5:1 B5:1 C#6:1 E6:1 A6:4! | -:16 | -:8 F#5:1 A5:1 B5:1 D6:1 F#6:4!', b, v=.9), -4, by='max', plate=.2)
    drums('s5', b, 4, dict(kick=-3.5, clap=-6, snare=-6, open_hat=-9.5, hat=-13, tamb=-13, conga=-12), kick=FLOOR, clap=BACK, snare='....x..,.,..x..,', open_hat=OFF, hat='x,o,x,o,x,o,x,oo', tamb='o,x,o,x,o,x,o,x,', conga='..o..x.,o.x..x.o'); one('s5', 'crash', b, -5); fx('s5', 'boom', b, b + 3, -4); P('s5', 'fill', 'drum', [(b + 14 + .25 * i, 0, f'tom{1 + i // 2}', .85, {}) for i in range(8)], -5); fx('s5', 'rise', b + 10, b + 15.8, -7)
    # 6 仓里, the street of storehouses: shamisen and big drums
    b = s[5]; p = prog(CA2, b); P('s6', 'shamisen', 'shamisen', mel(A2, b, v=.95), 0, echo=.1, hum=.003); P('s6', 'shamisen low', 'shamisen', mel(A2, b, -12, v=.8), -6, pan=-.2, hum=.006); P('s6', 'shinobue', 'shinobue', mel(A2, b, v=.8), -3.5, hall=.2); P('s6', 'koto', 'koto', arp(p, [0, 2, 3, 2, 4, 3, 2, 3], 57, .7), -8, pan=.3); P('s6', 'reese', 'reese', bass(p, 'r..r..r.r..r..o.'), -5.5, duck=.5); P('s6', 'sub', 'sub', bass(p, 'r--r--r-r--r--..'), -7); P('s6', 'strings', 'strings', hold(p, 4, 71, .7), -9)
    drums('s6', b, 4, dict(kick=-5, taiko=-3.5, odaiko=-6, shime=-10, kane=-14, clap=-9), kick=FLOOR, taiko='X..x..x.X.xx..x.|X..x..x.X.x.xxx.', odaiko='X.......X.......', shime='x.x,xxx,x.x,xxxx', kane='x...o.o.x...o.oo', clap=BACK); one('s6', 'crash', b, -7); roll('s6', 'taiko hi', b + 14, b + 16, -7, step=lambda x: .25); fx('s6', 'fall', b + 13, b + 16.5, -10)
    # 7 汤守温泉街, the hot springs: a music box, harp, drops of water
    b = s[6]; p = prog('Gmaj7 A/G F#m7 Bm7', b); P('s7', 'musicbox', 'musicbox', mel(A, b, 12, v=.8), 1.5, echo=.25, hall=.25); P('s7', 'vibes', 'vibes', mel(A, b, v=.6), -2.5, hall=.2); P('s7', 'harp', 'harp', arp(p, [0, 2, 4, 5, 6, 5, 4, 2], 50, .65), -5, hall=.2); P('s7', 'strings', 'strings', hold(p, 5, 74, .6), -7.5, open=.6, hall=.3); P('s7', 'sub', 'sub', bass(p, 'r-------r-----5-'), -5); P('s7', 'ebass', 'ebass', bass(p, 'r-------r-----5-'), -8)
    drums('s7', b, 4, dict(soft_kick=-7, snap=-10, shaker=-15, wood=-15), soft_kick='x.......x.......', snap='....x.......x...', shaker='o,o,o,o,o,o,o,o,', wood='......x..o......'); P('s7', 'drops', 'drum', [(b + x, 0, 'drop', v, {}) for x, v in ((1.75, .6), (3.25, .4), (5.5, .7), (7.75, .5), (9.25, .6), (11.5, .4), (13.75, .6))], -14, hall=.5); one('s7', 'splash', b, -10); roll('s7', 'snare', b + 12, b + 16, -10, a=.15); fx('s7', 'rise', b + 10, b + 15.8, -6)
    # 8 白庭: a string quartet and a harpsichord
    b = s[7]; p = prog(CA2, b); P('s8', 'violins', 'strings', mel(A2B, b, v=.92), 0, hall=.15); P('s8', 'violins hi', 'strings', mel(A2B, b, 12, v=.7), -8, hall=.2); P('s8', 'spiccato', 'spiccato', comp(p, 'x.o.x.o.x.o.x.o.', 4, 69, .85, gate=.7), -5, pan=.15); P('s8', 'harpsichord', 'harpsichord', arp(p, [0, 2, 4, 2, 3, 5, 3, 2], 57, .8), -7, pan=-.25); P('s8', 'cello', 'strings', bass(p, 'r.r.r.r.r.r.5.7.', lo=36), -4.5, open=.6); P('s8', 'sub', 'sub', bass(p, 'r---r---r---r---'), -8)
    drums('s8', b, 4, dict(kick=-5.5, snare=-8, tamb=-14, ), kick=FLOOR, snare='x..ox.oox..ox.xx', tamb=BACK); P('s8', 'timp', 'drum', timps(p, 'x.......x.....x.'), -8, hall=.25); one('s8', 'crash', b, -7); end('s8', b, -5); fx('s8', 'reverse', b + 14, b + 16, -5)
    # 9 丸台路, the business centre: saws and a chopped voice
    b = s[8]; p = prog(CB, b); P('s9', 'lead', 'lead', mel(B1, b, v=.9), -1, echo=.18, plate=.15, duck=.2); P('s9', 'chop', 'chop', mel(B1.replace(':6', ':3 -:3').replace('!', ''), b, v=.85) if False else mel(B1, b, v=.85), -5, echo=.2); P('s9', 'supersaw', 'supersaw', comp(p, 'x--x--x--x--x-x-', 5, 74, .9, gate=.9), -2.5, duck=.85); P('s9', 'bass', 'bass', bass(p, '..r-..r-..r-..rr'), -3.5, open=1.3); P('s9', 'reese', 'reese', bass(p, '..r-..r-..r-..r-'), -6); P('s9', 'sub', 'sub', bass(p, '.-r-.-r-.-r-.-r-'.replace('.-', '..')), -5); P('s9', 'pluck', 'pluck', arp(p, UPDOWN, 69, .7), -10, echo=.25)
    drums('s9', b, 4, dict(kick=-2, clap=-4.5, snare=-7, open_hat=-9.5, hat=-13, ride=-15), kick='x...x...x...x...|x...x...x...x...|x...x...x...x...|x...x...x...x.x.', clap=BACK, snare=BACK, open_hat=OFF, hat='x,ox,xo,x,ox,xoo', ride=OFF); one('s9', 'crash', [b, b + 8], -4); fx('s9', 'boom', b, b + 4, -1); end('s9', b)
    # 10 电气町: eight bits; the last bar leads a whole tone up
    b = s[9]; p = prog('Em7 F#m7 Gmaj7 A:2 B7:2', b); P('s10', 'chip', 'chip', mel(B2UP, b, v=.85), 0, echo=.14); P('s10', 'chip hi', 'chip2', mel(B2UP, b, 12, v=.6), -9); P('s10', 'chip arp', 'chip2', arp(p, [0, 1, 2, 3, 4, 3, 2, 1], 69, .7), -7, pan=.35, echo=.15); P('s10', 'chip arp2', 'chip2', arp(p, [2, 0, 1, 2], 57, .7), -9, pan=-.35); P('s10', 'bass', 'bass', bass(p, 'r.r.o.r.r.r.o.r.'), -4, open=1.2); P('s10', 'sub', 'sub', bass(p, 'r--.r--.r--.r--.'), -6); P('s10', 'supersaw', 'supersaw', hold(p, 5, 74, .8), -6, ramp=(.3, 1.2), duck=.7, grow=4)
    drums('s10', b, 4, dict(kick=-4, chip_kick=-9, noise_snare=-6, noise_hat=-12, open_hat=-12), kick=FLOOR, chip_kick=FLOOR, noise_snare='....x.......x...|....x.......x..o|....x.......x...|x.x.x.x.xxxxxxxx', noise_hat='x.o.x.oox.o.x.oo', open_hat=OFF); one('s10', 'crash', b, -6); roll('s10', 'snare', b + 8, b + 16, -7, step=lambda x: .5 if x < .5 else .25 if x < .85 else .125); fx('s10', 'rise', b + 8, b + 15.8, -4); fx('s10', 'reverse', b + 14, b + 16, -5)
    # 11 坂谷夜市, the night market: festival drums, flute, shamisen, in E major
    b = s[10]; p = prog(CA, b, 2); P('s11', 'shinobue', 'shinobue', mel(A, b, 2, v=.92), 0, echo=.12, hall=.12); P('s11', 'lead', 'lead', mel(A, b, 2, v=.8), -3, duck=.2, echo=.12); P('s11', 'shamisen', 'shamisen', arp(p, [2, 0, 1, 2, 3, 2, 1, 0], 57, .9), -5.5, pan=-.25); P('s11', 'koto', 'koto', arp(p, ARP, 64, .75), -8.5, pan=.3); P('s11', 'supersaw', 'supersaw', comp(p, 'x--x--x---x-x-x-', 5, 74, .85), -5, duck=.75); P('s11', 'bass', 'bass', bass(p, 'r.r.o.r.r.r.o.r.'), -4); P('s11', 'sub', 'sub', bass(p, 'r---r---r---r---'), -5.5, duck=.7)
    drums('s11', b, 4, dict(kick=-3.5, taiko=-3.5, odaiko=-6, shime=-9.5, kane=-11.5, clap=-6, open_hat=-11), kick=FLOOR, taiko='X..x..x.X.xx..x.|X..x..x.X.x.xxx.|X..x..x.X.xx..x.|X.x.x.x.xxxxxxxx', odaiko='X.......X.......', shime='x.x,xxx,x.x,xxxx', kane='x.ooxo.ox.ooxoox', clap=BACK, open_hat=OFF); one('s11', 'crash', [b, b + 8], -5); fx('s11', 'boom', b, b + 4, -2, f=41.2); P('s11', 'hey', 'chop', [(b + 1 + 2 * i, .35, 64, .9, dict(a='e', b='i')) for i in range(7)] + [(b + 1 + 2 * i, .35, 57, .9, dict(a='e', b='i')) for i in range(7)], -12, plate=.3); end('s11', b, -5)
def finale():
    # 12 歌门, everything at once, and the last climb over the river
    b = 562; p = prog('Gmaj7 A F#m7 Bm7 Em7 A7sus4:2', b, 2); m = 'B5:3! A5:3 F#5:4! E5:2 D5:2 F#5:2 | E5:3 F#5:3 A5:6! F#5:2 E5:2 | F#5:3! E5:3 C#5:4! E5:2 F#5:2 A5:2 | B5:3! A5:3 F#5:4! D5:2 E5:2 F#5:2 | G5:3! F#5:3 E5:4! D5:2 E5:2 F#5:2 | E5:4! A5:4!'
    P('s12', 'lead', 'lead', mel(m, b, 2, v=.92, whole=False), 0, echo=.14, plate=.18, duck=.15); P('s12', 'shinobue', 'shinobue', mel(m, b, 2, v=.8, whole=False), -6); P('s12', 'koto', 'koto', mel(m, b, 2, v=.9, whole=False), -8); P('s12', 'brass', 'brass', harmonize(mel(m, b, -10, v=.85, whole=False), p, 1), -6); P('s12', 'strings', 'strings', mel('D6:16 | C#6:8 E6:8 | C#6:16 | D6:8 F#6:8 | G6:8 E6:8 | D6:4 C#6:4', b, 2, v=.85, whole=False), -6.5, hall=.25); P('s12', 'choir', 'choir', hold(p, 5, 76, .85), -7.5, hall=.3); P('s12', 'supersaw', 'supersaw', comp(p[:5], 'x--x--x---x-x-x-', 5, 74, .88, gate=.98) + hold(p[5:], 5, 74, .88), -4, duck=.7); P('s12', 'supersaw low', 'supersaw', hold(p, 4, 64, .75), -8, open=.7, duck=.7); P('s12', 'pluck', 'pluck', arp(p, UPDOWN, 71, .7), -11, echo=.2)
    P('s12', 'bass', 'bass', bass(p, 'r.r.o.r.r.r.o.r.'), -4); P('s12', 'reese', 'reese', bass(p, 'r-------r-------'), -9); P('s12', 'sub', 'sub', bass(p, 'r---r---r---r---'), -5.5, duck=.7); P('s12', 'guitar', 'steel', [(x, d, y, v, o) for x, d, r, v, o in bass(p, 'r-----r---r-----', lo=33) for y in (r, r + 7, r + 12)], -7.5, amp=1)
    drums('s12', b, 5, dict(kick=-3, clap=-5.5, snare=-5.5, open_hat=-10, hat=-13.5, ride=-14, taiko=-7, kane=-15), kick='x...x...x...x...|x...x...x...x...|x...x...x...x...|x...x...x...x.x.|x...x...x...x...', clap=BACK, snare='....x.......x...|....x.......x...|....x.......x...|....x.......x.xx|....x.......xxxx', open_hat=OFF, hat='x,o,x,o,x,o,x,oo', ride='x.x.x.x.x.x.x.x.', taiko='X..x..x.X.xx..x.|X..x..x.X.x.xxx.', kane='x.ooxo.ox.ooxoox'); one('s12', 'crash', [b, b + 8, b + 16], -4); fx('s12', 'boom', b, b + 4, 0, f=41.2); roll("s12", "snare", 580, 583.5, -6.5, a=.3); roll("s12", "taiko", 578, 583.5, -7.5, a=.3); roll('s12', 'timp 47', 580, 583.5, -7.5, a=.3); fx('s12', 'rise', 574, 583.8, -5); fx('s12', 'reverse', 581.5, 584, -4); P('s12', 'toms', 'drum', [(576 + .5 * i, 0, f'tom{1 + i % 4}', .9, {}) for i in range(8)], -6)
    b = 584; p = [(b, 13., prog('Dadd9:14', b, 2)[0][2])]; P('end', 'strings', 'strings', hold(p, 6, 78, .85), -1, R=1.6, hall=.35, fade=9); P('end', 'choir', 'choir', hold(p, 5, 76, .85), -3, hall=.45, fade=8); P('end', 'brass', 'brass', [(b, 3.2, x, .85, {}) for x in (52, 59, 64, 68, 71)], -3, R=.8, fade=4, hall=.3); P('end', 'sub', 'sub', [(b, 6, 28, 1., dict(len=2.0))], -4); P('end', 'piano', 'piano', [(b, 10, x, .9, {}) for x in (40, 52, 59, 64, 68, 76)], -4, hall=.3); one('end', 'crash', b, -2); one('end', 'odaiko', b, -3, hall=.4); one('end', 'big snare', b, -3, hall=.3); one('end', 'kick', b, -3); one('end', 'timp 40', b, -5, hall=.3); fx('end', 'boom', b, b + 4, -2, f=41.2)
    e = MARK['end'] + .2; P('end', 'numbers', 'glock', [(beat_at(e + .42 + .16 * i), 2, x, .7 + .04 * i, {}) for i, x in enumerate((76, 80, 83, 88, 90, 92))], -5, by='max', hall=.3, echo=.15); P('end', 'numbers koto', 'koto', [(beat_at(e + .42 + .16 * i), 2, x - 12, .7, {}) for i, x in enumerate((76, 80, 83, 88, 90, 92))], -8, by='max', hall=.2)
    q = beat_at(280.55); P('end', 'last words', 'koto', [(q + x, d, y + 2, v, {}) for x, d, y, v in ((0, 1, 74, .8), (.8, 1, 76, .75), (1.65, 1.2, 78, .8), (2.7, .7, 76, .7), (3.3, .9, 74, .7), (4.1, 5, 81, .75))], -3, hall=.4, echo=.2); P('end', 'last words box', 'musicbox', [(q + x, d, y + 14, v, {}) for x, d, y, v in ((0, 1, 74, .6), (.8, 1, 76, .55), (1.65, 1.2, 78, .6), (2.7, .7, 76, .5), (3.3, .9, 74, .5), (4.1, 5, 81, .6))], -9, hall=.4)
if __name__ == '__main__':
    write(); n = sum(len(p['notes']) for p in PARTS); print(len(PARTS), 'parts,', n, 'notes'); miss = [k for k in SECTIONS if not any(p['sec'] == k for p in PARTS)]; print('sections without parts', miss)
