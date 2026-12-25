"""Building blocks of the film music: oscillators, strings, bars, noise, filters, room, dynamics. Everything is calculated, no samples. Buffers are float64 arrays of shape (2, n) at 48 kHz (oscillators with sharp edges run at 96 kHz)."""
import math, numpy as np, numba as nb
from scipy import signal
SR = 48000; TAU = 2 * math.pi
jit = nb.njit(cache=True, fastmath=True, nogil=True)
hz = lambda m: 440.0 * 2 ** ((m - 69) / 12)
@jit
def blep(p, dt):
    if p < dt: x = p / dt; return x + x - x * x - 1.0
    if p > 1.0 - dt: x = (p - 1.0) / dt; return x * x + x + x + 1.0
    return 0.0
@jit
def rnd(s):  # xorshift, returns the new state; value = state / 2**31 - 1
    s ^= (s << 13) & 0xFFFFFFFF; s ^= s >> 17; s ^= (s << 5) & 0xFFFFFFFF; return s & 0xFFFFFFFF
@jit
def adsr(t, dur, A, D, S, R):
    a = min(t, dur); v = (1 - math.exp(-3.2 * a / A)) / 0.9592 if a < A else S + (1 - S) * math.exp(-(a - A) / D)
    return v if t <= dur else v * math.exp(-(t - dur) / R)
@jit
def saws(out, i0, sr, f0, f1, tg, dur, amp, A, D, S, R, nv, det, spread, seed, c0, c1, cA, cD, cS, res, four, vr, vd, vdel, drift, pulse, trem):
    """A stack of detuned saws (or pulses, pulse = width) through a low-pass whose cutoff follows its own envelope from c0 up to c1. f0 glides to f1 within about tg. det: cents to the outermost voice."""
    n = min(int((dur + 6 * R) * sr), out.shape[1] - i0); s = (seed * 2654435761 + 12345) & 0xFFFFFFFF or 1; ph = np.zeros(nv); dm = np.zeros(nv); gl = np.zeros(nv); gr = np.zeros(nv); lf = np.zeros(nv); lp = np.zeros(nv)
    for v in range(nv):
        for _ in range(3): s = rnd(s)
        ph[v] = s / 4294967296.0; x = 0.0 if nv == 1 else 2.0 * v / (nv - 1) - 1.0; x = math.copysign(abs(x) ** 1.25, x); s = rnd(s); dm[v] = 2 ** (det * (x + 0.06 * (s / 2147483648.0 - 1)) / 1200)
        p = spread * (x if min(v, nv - 1 - v) % 2 == 0 else -x); p = max(-1.0, min(1.0, p)); gl[v] = math.cos((p + 1) * math.pi / 4); gr[v] = math.sin((p + 1) * math.pi / 4); s = rnd(s); lf[v] = 0.12 + 0.5 * s / 4294967296.0; s = rnd(s); lp[v] = s / 4294967296.0 * 6.283
    g = amp / math.sqrt(nv); a1 = a2 = b1 = b2 = c1l = c2l = d1 = d2 = 0.0; k = 1.0 / res; step = 1.0 / sr; G = 0.0; h = 1.0; den = 1.0; fr = f1
    for i in range(n):
        t = i * step
        if i % 16 == 0:
            fr = f1 * (f0 / f1) ** math.exp(-t / tg) if tg > 0 else f1
            if vd > 0: fr *= 2 ** (vd * math.sin(6.2831853 * vr * t) * min(1.0, max(0.0, (t - vdel) / 0.25)) / 1200)
            e = adsr(t, dur, cA, cD, cS, R * 1.5); fc = min(c0 * (c1 / c0) ** e, sr * 0.42); G = math.tan(math.pi * fc / sr); den = 1.0 / (1.0 + G * (G + k))
            if drift > 0:
                for v in range(nv): lp[v] += 6.2831853 * lf[v] * 16 * step
        L = 0.0; Rr = 0.0
        for v in range(nv):
            dt = fr * dm[v] * step
            if drift > 0: dt *= 1.0 + drift * 0.000578 * math.sin(lp[v])
            p = ph[v] + dt
            if p >= 1.0: p -= 1.0
            ph[v] = p; y = 2.0 * p - 1.0 - blep(p, dt)
            if pulse > 0:
                q = p + pulse
                if q >= 1.0: q -= 1.0
                y = y - (2.0 * q - 1.0 - blep(q, dt))
            L += y * gl[v]; Rr += y * gr[v]
        v3 = L - a2; v1 = (a1 + G * v3) * den; v2 = a2 + G * v1; a1 = 2 * v1 - a1; a2 = 2 * v2 - a2; L = v2
        v3 = Rr - b2; v1 = (b1 + G * v3) * den; v2 = b2 + G * v1; b1 = 2 * v1 - b1; b2 = 2 * v2 - b2; Rr = v2
        if four:
            v3 = L - c2l; v1 = (c1l + G * v3) * den; v2 = c2l + G * v1; c1l = 2 * v1 - c1l; c2l = 2 * v2 - c2l; L = v2
            v3 = Rr - d2; v1 = (d1 + G * v3) * den; v2 = d2 + G * v1; d1 = 2 * v1 - d1; d2 = 2 * v2 - d2; Rr = v2
        e = adsr(t, dur, A, D, S, R) * g * min(1.0, (n - i) / (0.004 * sr))
        if trem > 0: e *= 1.0 - trem * (0.5 + 0.5 * math.sin(6.2831853 * vr * 1.03 * t))
        out[0, i0 + i] += L * e; out[1, i0 + i] += Rr * e
@jit
def string(out, i0, f, dur, vel, T60, bright, pos, seed, pan, bend, tbend, damp, buzz, sr):
    """A plucked string (Karplus and Strong, with a fractional delay): T60 seconds, bright 0..1, pos = place of the plectrum, bend = cents above the pitch at the start, damp = T60 after the end of the note, buzz = rattle of the shamisen."""
    n = min(int((dur + min(damp * 1.6, 3.5)) * sr), out.shape[1] - i0); M = int(sr / f * 1.2) + 8; buf = np.zeros(M); s = (seed * 2654435761 + 99) & 0xFFFFFFFF or 1; per = sr / f; w = 0; ex = int(per); lp = 0.0; l2 = 0.0; fc = min(9000.0, f * (1.5 + 12 * bright * bright * (0.4 + 0.6 * vel))); a = 1 - math.exp(-6.2831853 * fc / sr); a2 = 1 - math.exp(-6.2831853 * min(11000.0, 3.2 * fc) / sr); e = np.zeros(ex + 1)
    for i in range(ex): s = rnd(s); lp += a * ((s / 2147483648.0 - 1) * 0.30 + (0.42 * math.sqrt(ex) if i == 0 else 0.0) - lp); l2 += a2 * (lp - l2); e[i] = l2  # a tug at one place, and a little of the roughness of the plectrum
    m = 0.0
    for i in range(ex): m += e[i]
    m /= ex; rm = 0.0
    for i in range(ex): rm += (e[i] - m) ** 2
    rm = 0.33 / math.sqrt(rm / ex + 1e-12); m *= rm
    for i in range(ex): e[i] *= rm
    d = max(1, int(pos * per)); y1 = 0.0; b = 0.5 * (1 - bright) + 0.03; dc = 0.0; x1 = 0.0; g0 = 10 ** (-3.0 * per / sr / T60); g1 = 10 ** (-3.0 * per / sr / damp); gl = math.cos((pan + 1) * math.pi / 4) * vel; gr = math.sin((pan + 1) * math.pi / 4) * vel; soft = max(1, int(0.0006 * sr)); lagp = b / (1 - b)
    for i in range(n):
        t = i / sr; cur = per if bend == 0 else per * 2 ** (-bend * math.exp(-t / tbend) / 1200); D = cur - lagp - 1.0; D = max(2.0, D); j = int(D); fr = D - j
        # third-order interpolation between four stored values
        q0 = buf[(w - j + 1) % M]; q1 = buf[(w - j) % M]; q2 = buf[(w - j - 1) % M]; q3 = buf[(w - j - 2) % M]
        x = q1 + 0.5 * fr * (q2 - q0 + fr * (2 * q0 - 5 * q1 + 4 * q2 - q3 + fr * (3 * (q1 - q2) + q3 - q0)))
        y1 = (1 - b) * x + b * y1; v = y1 * (g0 if t < dur else g1)
        if i < ex: v += e[i] - m
        if i >= d and i - d < ex: v -= 0.9 * (e[i - d] - m)
        w = (w + 1) % M; buf[w] = v
        o = v
        if buzz > 0: o = v + buzz * (abs(v * 3.0) - 0.35 * v * v) * math.exp(-t * 5)
        z = o - x1 + 0.9975 * dc; x1 = o; dc = z; z *= min(1.0, (i + 1) / soft) * min(1.0, (n - i) / (0.02 * sr)); out[0, i0 + i] += z * gl; out[1, i0 + i] += z * gr
@jit
def bars(out, i0, f, amp, rat, gain, t60, pan, trem, tdep, att, dur, damp):
    """Struck bars, bells, glasses: partials that die away each at its own pace."""
    T = 0.0
    for k in range(len(t60)): T = max(T, t60[k])
    n = min(int(min(T * 0.95, dur + damp) * SR), out.shape[1] - i0); gl = math.cos((pan + 1) * math.pi / 4) * amp; gr = math.sin((pan + 1) * math.pi / 4) * amp
    for k in range(len(rat)):
        w = 6.2831853 * f * rat[k] / SR
        if w > 2.8: continue
        c = 2 * math.cos(w); s1 = -math.sin(w); s2 = -math.sin(2 * w); d = 10 ** (-3.0 / (t60[k] * SR)); e = gain[k]
        for i in range(n):
            y = c * s1 - s2; s2 = s1; s1 = y; z = y * e; e *= d; t = i / SR
            if t < att: z *= t / att
            if tdep > 0: z *= 1 - tdep * (0.5 + 0.5 * math.sin(6.2831853 * trem * t))
            z *= min(1.0, (n - i) / 960.0)
            if t > dur: z *= math.exp(-(t - dur) / (damp * 0.3))
            out[0, i0 + i] += z * gl; out[1, i0 + i] += z * gr
@jit
def tines(out, i0, f, dur, vel, pan, R, wob):
    """Electric piano: two pairs of sines, one modulating the other. The harder the stroke, the brighter."""
    n = min(int((dur + 6 * R) * SR), out.shape[1] - i0); w = 6.2831853 * f / SR; T = 2.6 * (220 / f) ** 0.35; r = round(min(14.0, 6200 / f)); r = max(r, 3.0)
    for i in range(n):
        t = i / SR; a = min(1.0, t / 0.0015) * math.exp(-t / T); 
        if t > dur: a *= math.exp(-(t - dur) / R)
        a *= min(1.0, (n - i) / 480.0); m1 = (0.35 + 1.15 * vel) * math.exp(-t / 0.55) + 0.12; m2 = (0.10 + 0.55 * vel * vel) * math.exp(-t / 0.10)
        y = 0.82 * math.sin(w * i + m1 * math.sin(w * 1.0007 * i)) + 0.30 * math.sin(w * 1.0011 * i + m2 * math.sin(w * r * i)) + 0.10 * math.sin(2 * w * i) * math.exp(-t / 0.3)
        p = pan + wob * math.sin(6.2831853 * 4.6 * t + 0.7); z = y * a * vel; out[0, i0 + i] += z * math.cos((p + 1) * math.pi / 4); out[1, i0 + i] += z * math.sin((p + 1) * math.pi / 4)
@jit
def wind(out, i0, f0, f1, tg, dur, amp, A, R, breath, vr, vd, vdel, scoop, h2, h3, h4, h5, seed, pan, sr):
    """Flutes: a few harmonics that grow with the breath, noise around the tone, a scoop from below, vibrato that comes late."""
    n = min(int((dur + 6 * R) * sr), out.shape[1] - i0); s = (seed * 2654435761 + 7) & 0xFFFFFFFF or 1; ph = 0.0; a1 = a2 = b1 = b2 = 0.0; gl = math.cos((pan + 1) * math.pi / 4) * amp; gr = math.sin((pan + 1) * math.pi / 4) * amp; slow = 0.0
    for i in range(n):
        t = i / sr; e = adsr(t, dur, A, 0.6, 0.86, R); s = rnd(s); w = s / 2147483648.0 - 1; slow += 0.0004 * (w - slow); vib = min(1.0, max(0.0, (t - vdel) / 0.35)) * math.sin(6.2831853 * vr * t); c = vd * vib - scoop * math.exp(-t / 0.045) + slow * 260
        f = (f1 * (f0 / f1) ** math.exp(-t / tg) if tg > 0 else f1) * 2 ** (c / 1200); ph += f / sr
        if ph > 1: ph -= 1
        x = 6.2831853 * ph; b = e * (1 + 0.10 * vib); y = math.sin(x) + h2 * b * math.sin(2 * x) + h3 * b * b * math.sin(3 * x) + h4 * b * b * math.sin(4 * x) + h5 * b * b * b * math.sin(5 * x)
        G = math.tan(math.pi * min(f * 1.5, 0.4 * sr) / sr); k = 0.55; v3 = w - a2; v1 = (a1 + G * v3) / (1 + G * (G + k)); v2 = a2 + G * v1; a1 = 2 * v1 - a1; a2 = 2 * v2 - a2
        nz = v1 * breath * (1 + 2.6 * math.exp(-t / 0.035)); z = (y * b + nz * e) * min(1.0, (n - i) / (0.004 * sr)); out[0, i0 + i] += z * gl; out[1, i0 + i] += z * gr
@jit
def throat(out, i0, f0, f1, tg, dur, amp, A, R, nv, det, spread, seed, F0, F1, BW, G5, tv, vr, vd, vdel, air):
    """Voices: pulses through five resonances. The resonances glide from the vowel F0 to the vowel F1 within tv."""
    n = min(int((dur + 6 * R) * SR), out.shape[1] - i0); step = 1.0 / SR; s0 = (seed * 2654435761 + 31) & 0xFFFFFFFF or 1
    for v in range(nv):
        s = s0
        for _ in range(3 + v): s = rnd(s)
        ph = s / 4294967296.0; s = rnd(s); x = 0.0 if nv == 1 else 2.0 * v / (nv - 1) - 1; dm = 2 ** (det * (x + 0.3 * (s / 2147483648.0 - 1)) / 1200); p = spread * (x if min(v, nv - 1 - v) % 2 == 0 else -x); gl = math.cos((p + 1) * math.pi / 4) * amp / math.sqrt(nv); gr = math.sin((p + 1) * math.pi / 4) * amp / math.sqrt(nv); s = rnd(s); vp = s / 4294967296.0 * 6.283; s = rnd(s); vq = vr * (0.92 + 0.16 * s / 4294967296.0); z1 = np.zeros(5); z2 = np.zeros(5); l1 = 0.0; gs = np.zeros(5); dn = np.zeros(5); ks = np.zeros(5); fr = f1; late = 0.018 * v / max(1, nv)
        for i in range(n):
            t = i * step
            if i % 24 == 0:
                fr = (f1 * (f0 / f1) ** math.exp(-t / tg) if tg > 0 else f1) * dm * 2 ** (vd * math.sin(6.2831853 * vq * t + vp) * min(1.0, max(0.0, (t - vdel) / 0.3)) / 1200); m = 1 - math.exp(-t / tv)
                for q in range(5): fc = F0[q] + (F1[q] - F0[q]) * m; g = math.tan(math.pi * fc / SR); gs[q] = g; ks[q] = BW[q] / fc; dn[q] = 1 / (1 + g * (g + ks[q]))
            dt = fr * step; ph += dt
            if ph >= 1: ph -= 1
            s = rnd(s); y = 2 * ph - 1 - blep(ph, dt); l1 += 0.30 * (y - l1); src = l1 + air * (s / 2147483648.0 - 1); o = 0.0
            for q in range(5):
                v3 = src - z2[q]; v1 = (z1[q] + gs[q] * v3) * dn[q]; v2 = z2[q] + gs[q] * v1; z1[q] = 2 * v1 - z1[q]; z2[q] = 2 * v2 - z2[q]; o += v1 * ks[q] * G5[q]
            e = adsr(max(0.0, t - late), dur, A, 0.5, 0.9, R) * min(1.0, (n - i) / 240.0); out[0, i0 + i] += o * e * gl; out[1, i0 + i] += o * e * gr
VOW = {k: np.array(v, float) for k, v in {'a': (800, 1180, 2850, 3500, 4950), 'o': (450, 800, 2830, 3500, 4950), 'u': (325, 700, 2700, 3500, 4950), 'e': (400, 1700, 2600, 3300, 4950), 'i': (290, 2150, 2950, 3500, 4950)}.items()}; BW = np.array([90., 110., 130., 150., 220.]); VG = np.array([1.0, 0.62, 0.42, 0.30, 0.16])
@jit
def svf(x, fc, res, mode, sr):
    """Filter with a cutoff that may move: fc has one value for every 32 samples. mode 0 low, 1 band, 2 high."""
    y = np.empty_like(x); k = 1 / res
    for c in range(x.shape[0]):
        a1 = a2 = 0.0; G = 0.0; d = 1.0
        for i in range(x.shape[1]):
            if i % 32 == 0: f = fc[min(i // 32, len(fc) - 1)]; G = math.tan(math.pi * min(f, 0.45 * sr) / sr); d = 1 / (1 + G * (G + k))
            v0 = x[c, i]; v3 = v0 - a2; v1 = (a1 + G * v3) * d; v2 = a2 + G * v1; a1 = 2 * v1 - a1; a2 = 2 * v2 - a2; y[c, i] = v2 if mode == 0 else v1 * k if mode == 1 else v0 - k * v1 - v2
    return y
@jit
def widen(x, base, depth, rate, mix):
    """Ensemble: three slowly moving short delays on each side."""
    M = 4096; n = x.shape[1]; y = np.empty_like(x)
    for c in range(2):
        b = np.zeros(M); 
        for i in range(n):
            b[i & 4095] = x[c, i]; o = 0.0
            for v in range(3):
                d = (base + depth * math.sin(6.2831853 * (rate * (1 + 0.13 * v) * i / SR + v / 3.0 + 0.25 * c))) * 0.001 * SR; j = int(d); f = d - j; o += b[(i - j) & 4095] * (1 - f) + b[(i - j - 1) & 4095] * f
            y[c, i] = x[c, i] * (1 - 0.5 * mix) + o * 0.45 * mix
    return y
@jit
def pingpong(x, T, fb, lo, hi, tail):
    """Echoes that jump from side to side. T seconds."""
    d = int(T * SR); n = x.shape[1] + tail; y = np.zeros((2, n)); L = np.zeros(d); R = np.zeros(d); p = 0; a = 1 - math.exp(-6.2831853 * hi / SR); b = 1 - math.exp(-6.2831853 * lo / SR); l1 = l2 = r1 = r2 = 0.0
    for i in range(n):
        u = 0.5 * (x[0, i] + x[1, i]) if i < x.shape[1] else 0.0; ol = L[p]; o = R[p]; y[0, i] = ol; y[1, i] = o; l1 += a * (ol - l1); l2 += b * (l1 - l2); r1 += a * (o - r1); r2 += b * (r1 - r2); L[p] = u + fb * (r1 - r2); R[p] = fb * (l1 - l2) if fb > 0 else 0.0; p += 1
        if p == d: p = 0
    return y
@jit
def follow(x, att, rel):
    """Peak follower of both channels."""
    n = x.shape[1]; y = np.empty(n); e = 0.0; a = math.exp(-1 / (att * SR)); r = math.exp(-1 / (rel * SR))
    for i in range(n): v = max(abs(x[0, i]), abs(x[1, i])); e = v + (e - v) * (a if v > e else r); y[i] = e
    return y
def squeeze(x, thr, ratio, att=0.01, rel=0.12, knee=6.0, make=0.0):
    e = 20 * np.log10(follow(x, att, rel) + 1e-9); o = e - thr; g = np.where(o <= -knee / 2, 0, np.where(o >= knee / 2, o, (o + knee / 2) ** 2 / (2 * knee))) * (1 / ratio - 1); return x * 10 ** ((g + make) / 20), g
def rbj(kind, f, g=0.0, q=0.707, sr=SR):
    A = 10 ** (g / 40); w = TAU * f / sr; c, s = math.cos(w), math.sin(w); a = s / (2 * q)
    if kind == 'peak': b = [1 + a * A, -2 * c, 1 - a * A]; d = [1 + a / A, -2 * c, 1 - a / A]
    elif kind == 'low': r = 2 * math.sqrt(A) * a; b = [A * ((A + 1) - (A - 1) * c + r), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - r)]; d = [(A + 1) + (A - 1) * c + r, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - r]
    elif kind == 'high': r = 2 * math.sqrt(A) * a; b = [A * ((A + 1) + (A - 1) * c + r), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - r)]; d = [(A + 1) - (A - 1) * c + r, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - r]
    elif kind == 'hp': b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; d = [1 + a, -2 * c, 1 - a]
    elif kind == 'lp': b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; d = [1 + a, -2 * c, 1 - a]
    return np.array([[v / d[0] for v in b] + [1.0, d[1] / d[0], d[2] / d[0]]])
def eq(x, *bands): return signal.sosfilt(np.vstack([rbj(*b) for b in bands]), x, axis=-1) if bands else x
def room(T, dark, pre=0.012, seed=1, size=1.0, bright=9000):
    """Impulse response of a room that never existed: a few early reflections, then noise that dies away faster at the top. T = seconds in the middle, dark = how much shorter the top is."""
    r = np.random.default_rng(seed); n = int((T * 1.25 + pre) * SR); out = np.zeros((2, n)); t = np.arange(n) / SR; edges = [60, 200, 500, 1200, 2800, 6000, bright, 14000]
    for c in range(2):
        w = r.standard_normal(n)
        for lo, hi, m in zip(edges[:-1], edges[1:], np.linspace(1.12, 1 - dark, len(edges) - 1)): out[c] += signal.sosfilt(signal.butter(2, [lo, hi], 'band', fs=SR, output='sos'), w) * 10 ** (-3 * t / (T * m)) * (1.0 if hi <= bright else 0.4)
        out[c] *= 1 - np.exp(-t / (0.012 * size)); e = r.uniform(0.004, 0.055, 14) * size
        for d in e: out[c, int(d * SR)] += r.choice([-1, 1]) * 2.2 * (1 - d / (0.07 * size)) 
    p = int(pre * SR); out = np.concatenate([np.zeros((2, p)), out[:, : n - p]], 1); return out / np.sqrt((out ** 2).sum(1, keepdims=True))
def conv(x, ir): return np.stack([signal.oaconvolve(x[c], ir[c])[: x.shape[1]] for c in range(2)])
def down(x): return signal.resample_poly(x, 1, 2, axis=-1, window=('kaiser', 9.0))
def soft(x, drive=1.0): return np.tanh(x * drive) / math.tanh(drive) if drive > 0 else x
# ---- loudness (ITU-R BS.1770)
K = np.vstack([[1.53512485958697, -2.69169618940638, 1.19839281085285, 1.0, -1.69065929318241, 0.73248077421585], [1.0, -2.0, 1.0, 1.0, -1.99004745483398, 0.99007225036621]])
def loud(x, win=0.4, hop=0.1):
    y = signal.sosfilt(K, x, axis=-1) ** 2; c = np.concatenate([[0], np.cumsum(y.sum(0))]); w, h = int(win * SR), int(hop * SR); i = np.arange(0, max(1, x.shape[1] - w + 1), h); return -0.691 + 10 * np.log10((c[np.minimum(i + w, x.shape[1])] - c[i]) / w + 1e-12)
def lufs(x):
    m = loud(x); a = m[m > -70]
    if len(a) == 0: return -99.0
    g = 10 * np.log10(np.mean(10 ** (a / 10))) - 10; b = a[a > g]; return float(10 * np.log10(np.mean(10 ** (b / 10))))
def peak4(x): return float(20 * np.log10(np.abs(signal.resample_poly(x, 4, 1, axis=-1)).max() + 1e-12))
def limit(x, ceil=-1.0, look=0.004, rel=0.09):
    """Looks ahead and turns down before a peak comes; peaks between the samples count too (four times finer)."""
    n = x.shape[1]; up = np.abs(signal.resample_poly(x, 4, 1, axis=-1)).max(0)[: 4 * n].reshape(n, 4).max(1); c = 10 ** (ceil / 20); g = np.minimum(1, c / np.maximum(up, 1e-9)); w = int(look * SR)
    from scipy.ndimage import minimum_filter1d; m = minimum_filter1d(g, 2 * w + 1); return x * smooth(m, w, rel), m
@jit
def recover(m, r):
    y = np.empty_like(m); e = 1.0
    for i in range(len(m)): e = m[i] if m[i] < e else m[i] + (e - m[i]) * r; y[i] = e
    return y
def smooth(m, w, rel):
    y = recover(m, math.exp(-1 / (rel * SR))); k = np.hanning(2 * (w // 2) + 3)[1:-1]; return signal.oaconvolve(np.pad(y, len(k) // 2, mode='edge'), k / k.sum(), mode='valid')
