"""Lays a sound track under a finished film. The pictures are copied as they are, packet by packet; a sound track that the film already has is left out. mux.py <film.mp4> <sound.wav> <out.mp4>
Afterwards the new file is read again: the same pictures at the same times, and the sound where it belongs."""
import sys, time, hashlib, os, numpy as np, av, soundfile as sf
from fractions import Fraction
src, wav, out = sys.argv[1:4]; t0 = time.time(); a = av.open(src); v = a.streams.video[0]; x, sr = sf.read(wav, dtype='float32'); T = v.frames / float(v.average_rate); assert abs(len(x) / sr - T) < .02, (len(x) / sr, T)
o = av.open(out, 'w', options={'movflags': '+faststart'}); vo = o.add_stream_from_template(v, opaque=True); ao = o.add_stream('aac', rate=sr); ao.bit_rate = 320000; ao.layout = 'stereo'; ao.metadata['language'] = 'und'; h0 = hashlib.sha256(); n0 = 0; at = 0; S0 = []
def sound(until):
    global at
    while at < len(x) and at / sr <= until:
        y = x[at:at + 1024]; f = av.AudioFrame.from_ndarray(np.ascontiguousarray(y.T), format='fltp', layout='stereo'); f.sample_rate = sr; f.pts = at; f.time_base = Fraction(1, sr); at += len(y)
        for p in ao.encode(f): o.mux(p)
for p in a.demux(v):
    if p.dts is None: continue
    b = bytes(p); h0.update(b); n0 += 1; S0.append((float(p.pts * p.time_base), p.is_keyframe)); sound(float(p.dts * p.time_base) + .3); p.stream = vo; o.mux(p)
sound(1e9)
for p in ao.encode(None): o.mux(p)
o.close(); a.close()
b = av.open(out); q = b.streams.video[0]; h1 = hashlib.sha256(); S1 = []
for p in b.demux(q):
    if p.dts is None: continue
    h1.update(bytes(p)); S1.append((float(p.pts * p.time_base), p.is_keyframe))
b.close(); b = av.open(out); s = b.streams.audio[0]; L = []; first = None
for f in b.decode(s):
    if first is None: first = float(f.pts * f.time_base)
    L.append(f.to_ndarray())
y = np.concatenate(L, 1); k = int(94 * sr); u = x[k:k + sr * 4].mean(1); w = y[:, k - 4800:k + sr * 4 + 4800].mean(0); c = np.correlate(w[::1][: len(u) + 9600], u[: len(u)], 'valid') if False else np.fft.irfft(np.fft.rfft(w, 1 << 19) * np.conj(np.fft.rfft(u, 1 << 19)), 1 << 19)[:9601]; lag = int(np.argmax(c)) - 4800; m = min(y.shape[1], len(x)); d = y[:, max(0, lag):][:, :m - 2000].T - x[: m - 2000][: y.shape[1] - lag]
print(os.path.basename(out), f'| pictures {n0} -> {len(S1)}, data identical: {h0.digest() == h1.digest()}, times identical: {max(abs(i[0] - j[0]) for i, j in zip(S0, S1)) < 1e-4 and len(S0) == len(S1)} | sound {s.codec_context.name} {s.codec_context.bit_rate} bit/s {s.rate} Hz, starts {first:.4f} s, lag {lag / sr * 1000:.2f} ms, length {y.shape[1] / sr:.3f} s (film {T:.3f}), error of the coding {20 * np.log10(np.sqrt((d ** 2).mean()) / np.sqrt((x ** 2).mean())):.1f} dB, peak {20 * np.log10(np.abs(y).max()):.2f} dB | {os.path.getsize(out)} bytes, {time.time() - t0:.0f} s')
b.close()
