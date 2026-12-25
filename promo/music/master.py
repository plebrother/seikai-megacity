"""Music + the ambient sound of the program + effects = sound of the film. master.py <work folder> <folder of the ambient sounds>
Writes music.wav, ambience.wav (as they are heard in the film) and film.wav."""
import sys, json, math, numpy as np, soundfile as sf
from concurrent.futures import ThreadPoolExecutor
from scipy import signal
import dsp as D
from dsp import SR
W, A = sys.argv[1], sys.argv[2]; M = json.load(open(__file__.replace('master.py', 'marks.json')))['marks']; rd = lambda p: sf.read(p)[0].T
x = rd(W + '/raw.wav'); N = x.shape[1]; hz = lambda v: v
# ---- music: a touch of equalizer, wider above 300 Hz, compressor, rounded peaks, limiter
x = D.eq(x, ('hp', 26), ('peak', 88, 2.0, 1.0), ('peak', 170, 1.5, .8), ('peak', 720, -2.0, .9), ('high', 8500, -3.0), ('lp', 18500)); mid, side = (x[0] + x[1]) / 2, (x[0] - x[1]) / 2; side = D.eq(side[None], ('hp', 140), ('high', 350, 2.2))[0]; x = np.stack([mid + side, mid - side])
def glue(x, thr, ratio, att, rel): k = signal.sosfilt(D.rbj('hp', 90), x, axis=-1); r = np.sqrt(signal.lfilter([1 - math.exp(-1 / (.03 * SR))], [1, -math.exp(-1 / (.03 * SR))], (k ** 2).mean(0))); y, g = D.squeeze(np.stack([r, r]), thr, ratio, att, rel); return x * 10 ** (g / 20), g
x, g = glue(x, -16, 2.0, .02, .16)
def round_off(x, knee, top): a = np.abs(x); u = 10 ** (knee / 20); v = 10 ** (top / 20); return np.where(a > u, np.sign(x) * (u + (v - u) * np.tanh((a - u) / (v - u))), x)
def finish(x, want, ceil):  # louder in small steps until the loudness is right after the limiter
    gain = want - D.lufs(x)
    for _ in range(4): y, m = D.limit(round_off(x * 10 ** (gain / 20), -5, .5), ceil); l = D.lufs(y); gain += want - l
    return y, gain, m
music, gm, red = finish(x, -14.0, -1.2)
# ---- ambient sound: groups with their own gain (dB) and a fader that moves with the film
def ride(pts): t = np.arange(N) / SR; T, V = zip(*pts); return 10 ** (np.interp(t, T, V) / 20)
G = {  # until the city opens (90 s) the sounds of the place stand close behind the quiet music, afterwards they step back
    'sea': (15, [(0, 15), (1.2, 14), (6, 12), (14, 10), (18, 4), (22, 0), (26, -2), (29, -2), (32, 1), (60, 3), (90, 3), (94, 0), (285, 0)], ('hp', 60)), 'wind': (2, [(0, 6), (16, 6), (24, 4), (30, 2), (36, 0), (44, 0), (48, 8), (62, 6), (66, 0), (82, -2), (86, 6), (90, 6), (93.5, 0), (95, -4), (110, -4), (180, 0), (285, 0)], ('hp', 90)),
    'city': (4, [(0, 9), (2, 7), (16, 7), (20, 3), (84, 3), (90, 2), (94, 0), (285, 0)], ('hp', 110)), 'rain': (1.5, [(0, 0)], ('hp', 150)), 'train': (7, [(0, 0)], ('hp', 50)), 'nature': (15, [(0, 8), (14, 7), (18, 3), (52, 2), (55, -6), (66, -6), (68, 2), (84, 0), (285, 0)], ('hp', 250))}
def group(k): g, pts, q = G[k]; y = rd(f'{A}/{k}.wav')[:, :N]; y = D.eq(y, q) * 10 ** (g / 20) * ride(pts if len(pts) > 1 else pts * 2); return D.squeeze(y, -29, 6, .004, .25)[0] if k == 'nature' else y  # a bird close by must not drown the music
with ThreadPoolExecutor(6) as p: amb = sum(p.map(group, G))
amb = amb + rd(W + '/effects.wav')[:, :N]; f = np.ones(N); a, b = int(283.8 * SR), int(284.9 * SR); f[a:b] = np.cos(np.linspace(0, np.pi / 2, b - a)) ** 1.3; f[b:] = 0; f[: int(.03 * SR)] *= np.linspace(0, 1, int(.03 * SR)); amb, _ = D.limit(amb * f, -6); music = music * f
film, _ = D.limit(round_off(music + amb, -4, .5), -1.0); print(f'music {D.lufs(music):.1f} LUFS, true peak {D.peak4(music):.1f} dB, compressor {-g.min():.1f} dB at most, {-g.mean():.1f} dB on average, limiter {-20 * math.log10(red.min()):.1f} dB at most, active {100 * (red < .99).mean():.1f} % of the time | ambience {D.lufs(amb):.1f} LUFS | film {D.lufs(film):.1f} LUFS, true peak {D.peak4(film):.1f} dB')
for n, v in (('music', music), ('ambience', amb), ('film', film)): sf.write(f'{W}/{n}.wav', v.T, SR, subtype='PCM_24')
m, a = D.loud(music, 3, 5), D.loud(amb, 3, 5); print('every 5 s, music/ambience:', ' '.join(f'{5 * i}:{u:.0f}/{v:.0f}' for i, (u, v) in enumerate(zip(m, a))))
