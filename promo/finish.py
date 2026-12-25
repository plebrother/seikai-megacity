"""Puts the pieces of the recording together, lays the captions over them and encodes the film in parallel parts.
finish.py <out.mp4> <captions.json | none> <crf> <height | 0> <workers> <piece> [<piece> ...]
A piece is file.mp4@start or, to use only a part of it, file.mp4@start@from@to (seconds of the film). In the order of the film; where two pieces overlap, one is blended into the other."""
import sys, json, time, os, subprocess
from fractions import Fraction
import numpy as np, av
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import cv2
def font(px, w, serif=False):
    f = ImageFont.truetype(r'C:\Windows\Fonts\Noto%sSC-VF.ttf' % ('Serif' if serif else 'Sans'), px); f.set_variation_by_axes([w]); return f
def width(d, s, f, gap): return sum(d.textlength(c, font=f) for c in s) + gap * (len(s) - 1)
def layer(W, H, rows, bed=0):
    """rows: [text, size, weight, spacing, centre x, baseline y, serif] in units of a 1600 x 900 picture. White letters with a soft dark glow; bed = strength of the dark patch under a whole title."""
    k = W / 1600; ink = Image.new('L', (W, H), 0); d = ImageDraw.Draw(ink)
    for s, size, w, gap, cx, y, *serif in rows:
        f = font(round(size * k), w, bool(serif)); g = gap * k; x = cx * k - width(d, s, f, g) / 2
        for c in s: d.text((x, y * k), c, font=f, fill=255, anchor='ls'); x += d.textlength(c, font=f) + g
    b = ink.getbbox(); m = int((150 if bed else 46) * k); t = b; m = max(m, int(0.04 * (b[2] - b[0]))); b = (max(0, b[0] - m) & ~1, max(0, b[1] - m) & ~1, min(W, b[2] + m + 1) & ~1, min(H, b[3] + m + 1) & ~1); ink = ink.crop(b)
    glow = np.asarray(ink.filter(ImageFilter.GaussianBlur(15 * k)), np.float32) / 255; near = np.asarray(ink.filter(ImageFilter.GaussianBlur(2.6 * k)), np.float32) / 255; a = np.asarray(ink, np.float32) / 255
    dark = np.clip(glow * 1.25, 0, 0.62); dark = 1 - (1 - dark) * (1 - np.clip(near * 0.75, 0, 0.55))
    if bed:
        f = max(1, round(W / 480)); p = Image.new('L', (ink.width // f + 1, ink.height // f + 1), 0); g = 16 * k; ImageDraw.Draw(p).rounded_rectangle([(t[0] - b[0] - g) / f, (t[1] - b[1] - g) / f, (t[2] - b[0] + g) / f, (t[3] - b[1] + g) / f], radius=30 * k / f, fill=255)
        dark = 1 - (1 - dark) * (1 - bed * np.asarray(p.filter(ImageFilter.GaussianBlur(44 * k / f)).resize(ink.size, Image.BICUBIC), np.float32) / 255)
    half = lambda v: v.reshape(v.shape[0] // 2, 2, v.shape[1] // 2, 2).mean((1, 3)); return b, (a, half(a)), (dark, half(dark))
def rows(c):
    k = c['kind']
    if k == 'city': return [[c['text'], 430, 900, 26, 800, 575, 1], [c['sub'], 50, 700, 9, 800, 690]]  # the name of the city, as large as the picture allows
    if k == 'num': return [[c['text'], 66, 800, 2, c['x'], c['y']], [c['sub'], 25, 500, 3, c['x'], c['y'] + 42]]
    if k == 'note': return [[c['text'], 23, 500, 1.5, 800, c['y']]]
    if k == 'line': return [[c['text'], 26, 500, 3, 827, 846]]
    return [[c['text'], 33, 800, 6, 827, 846]] if not c['sub'] else [[c['text'], 33, 800, 6, 827, 820], [c['sub'], 19, 500, 2, 827, 850]]
FADE = {'city': (0.35, 0.45), 'num': (0.4, 0), 'note': (0.5, 0), 'dim': (0.8, 0), 'place': (0.25, 0.3), 'line': (0.4, 0.4)}  # seconds to appear and to disappear
DIM = {'city': 0.22, 'dim': 0.4}  # how much the whole picture gets darker behind it
soft = lambda t: 0 if t <= 0 else 1 if t >= 1 else t * t * (3 - 2 * t)
def info(p):
    b = av.open(p); s = b.streams.video[0]; r = (round(float(s.average_rate)), s.frames, s.width, s.height); b.close(); return r
class Piece:
    """Pictures of one recording by their number in the film."""
    def __init__(self, spec):
        q = spec.split('@'); self.path = q[0]; self.fps, self.n, self.W, self.H = info(self.path); self.i0 = round(float(q[1]) * self.fps); self.it = None
        self.a = max(self.i0, round(float(q[2]) * self.fps)) if len(q) > 2 and q[2] else self.i0; self.b = min(self.i0 + self.n, round(float(q[3]) * self.fps)) if len(q) > 3 and q[3] else self.i0 + self.n
    def get(self, n):
        k = n - self.i0
        if not self.a <= n < self.b: return None
        if self.it is None:
            self.box = av.open(self.path); v = self.box.streams.video[0]; v.thread_type = 'AUTO'
            if k > self.fps: self.box.seek(int((k / self.fps - 0.5) * av.time_base))
            self.it = self.box.decode(v); self.tb = v.time_base
        for f in self.it:
            if round(float(f.pts * self.tb) * self.fps) >= k: return f
        return None
def part(out, cap, crf, height, n0, n1, pieces):
    """Works on the brightness and colour planes themselves (BT.709, 16..235): going to RGB and back would change the colours of the pictures with a caption."""
    C = {'T': 1e9, 'list': []} if cap == 'none' else json.load(open(cap, encoding='utf8')); Q = [Piece(p) for p in pieces]; fps = Q[0].fps; W, H = (Q[0].W, Q[0].H) if not height else (height * 16 // 9, height); S = W * H
    box = av.open(out, 'w'); st = box.add_stream('libx264', rate=fps, options={'crf': crf, 'preset': 'medium', 'profile': 'high', 'x264-params': 'aq-mode=3:threads=8:colorprim=bt709:transfer=bt709:colormatrix=bt709'}); st.width, st.height, st.pix_fmt, st.time_base = W, H, 'yuv420p', Fraction(1, fps)
    q = st.codec_context; q.gop_size = fps * 2; q.color_range = 1; q.colorspace = 1; q.color_primaries = 1; q.color_trc = 1; lay = {}
    def fit(f): return f if (f.width, f.height) == (W, H) and f.format.name == 'yuv420p' else f.reformat(W, H, 'yuv420p', interpolation='LANCZOS')
    def flat(f): return fit(f).to_ndarray().ravel().astype(np.float32)
    def split(v): return v[:S].reshape(H, W), v[S: S + S // 4].reshape(H // 2, W // 2), v[S + S // 4:].reshape(H // 2, W // 2)
    for n in range(n0, n1):
        t = n / fps; F = [(p, p.get(n)) for p in Q if p.a <= n < p.b]; F = [(p, f) for p, f in F if f is not None]; on = [(i, c) for i, c in enumerate(C['list']) if c['t0'] <= t < c['t1']]; im = None
        if len(F) > 1: a, b = F[0], F[1]; e = soft((n - b[0].a + 1) / (a[0].b - b[0].a + 1)); im = flat(a[1]) * (1 - e) + flat(b[1]) * e
        black = soft((t - (C['T'] - 1.2)) / 1.0)
        if on or black:
            if im is None: im = flat(F[-1][1])
            pl = split(im)
            for i in [i for i in lay if i not in [j for j, _ in on]]: del lay[i]
            for i, c in on:
                fi, fo = FADE[c['kind']]; e = soft((t - c['t0']) / fi) * (soft((c['t1'] - t) / fo) if fo else 1)
                if c['kind'] in DIM:
                    for j, v in enumerate(pl): v += ((128 if j else 16) - v) * DIM[c['kind']] * e
                if c['kind'] == 'dim': continue
                if i not in lay: lay[i] = layer(W, H, rows(c), 0)
                (x0, y0, x1, y1), a, d = lay[i]
                if c['kind'] == 'city':  # grows slowly
                    z = 1 + 0.05 * (t - c['t0']) / (c['t1'] - c['t0']); warp = lambda v, h: cv2.warpAffine(v, np.float32([[z, 0, (1 - z) * (W / 2 - x0) / h], [0, z, (1 - z) * (H * 0.47 - y0) / h]]), (v.shape[1], v.shape[0]), flags=cv2.INTER_LINEAR); a, d = [warp(v, 1 + j) for j, v in enumerate(a)], [warp(v, 1 + j) for j, v in enumerate(d)]
                for j, v in enumerate(pl): k = 1 if j else 0; R = v[y0 >> k: y1 >> k, x0 >> k: x1 >> k]; R += ((128 if j else 16) - R) * d[k] * e; R += ((128 if j else 235) - R) * a[k] * e
            if black:
                for j, v in enumerate(pl): v += ((128 if j else 16) - v) * black
        g = fit(F[-1][1]) if im is None else av.VideoFrame.from_ndarray(np.clip(im + 0.5, 0, 255).astype(np.uint8).reshape(H * 3 // 2, W), format='yuv420p')
        g.colorspace = 1; g.color_range = 1; g.pts, g.time_base, g.pict_type = n - n0, Fraction(1, fps), 0
        for p in st.encode(g): box.mux(p)
    for p in st.encode(): box.mux(p)
    box.close()
def join(out, parts, fps):
    """The parts are transport streams (headers inside the stream), so they can be put behind each other without encoding again."""
    box = av.open(out, 'w', options={'movflags': '+faststart'}); st = None; at = 0
    for p, n in parts:
        I = av.open(p); v = I.streams.video[0]
        if st is None: st = box.add_stream_from_template(v)
        L = [k for k in I.demux(v) if k.dts is not None]; o = round(at / fps / v.time_base) - min(k.pts for k in L)
        for k in L: k.pts += o; k.dts += o; k.stream = st; box.mux(k)
        I.close(); at += n
    box.close()
if __name__ == '__main__':
    if sys.argv[1] == '--part': part(sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5]), int(sys.argv[6]), int(sys.argv[7]), sys.argv[8:]); sys.exit()
    out, cap, crf, height, workers, pieces = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5]), sys.argv[6:]; Q = [Piece(p) for p in pieces]; fps = Q[0].fps; assert all(p.fps == fps for p in Q), 'pieces with different rates'; A, N = min(p.a for p in Q), max(p.b for p in Q); K = workers * 3; E = [A + round((N - A) * i / K) for i in range(K + 1)]; jobs = [(f'{out}.{i}.ts', E[i], E[i + 1]) for i in range(K)]; run = []; t0 = time.time(); todo = list(jobs)
    while todo or run:
        while todo and len(run) < workers: p, a, b = todo.pop(0); run.append(subprocess.Popen([sys.executable, __file__, '--part', p, cap, crf, height, str(a), str(b), *pieces]))
        for r in run[:]:
            if r.poll() is not None:
                run.remove(r)
                if r.returncode: [q.kill() for q in run]; sys.exit('a part failed')
        time.sleep(0.2)
    join(out, [(p, b - a) for p, a, b in jobs], fps); [os.remove(p) for p, _, _ in jobs]; r = info(out); print(f'{out}: {r[1]} of {N - A} pictures, {r[1] / fps:.1f} s, {r[2]}x{r[3]}, {os.path.getsize(out) / 1e6:.0f} MB, {time.time() - t0:.0f} s of work')
