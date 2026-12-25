"""What can be measured in place of listening: loudness of every section, balance of the spectrum against pop records, dynamics, width, clicks, and whether the beat falls where the picture turns.
ears.py <file.wav> [picture.png]"""
import sys, json, numpy as np, soundfile as sf
from scipy import signal
import dsp as D, score as S
from tempo import T, PINS
SR = 48000; x, sr = sf.read(sys.argv[1]); x = x.T; assert sr == SR
REF = dict(zip((31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000), (-14, -8, -3, 0, 0, -.5, -2, -3, -3.5, -4, -5, -5.5, -6, -7, -8, -8.5, -9, -9.5, -10, -11, -12, -13, -14, -15.5, -17, -19.5, -23, -30)))
def thirds(y):
    f, p = signal.welch(y, SR, nperseg=16384, axis=-1); p = p.sum(0); return np.array([10 * np.log10(p[(f >= c / 2 ** (1 / 6)) & (f < c * 2 ** (1 / 6))].sum() * f[1] + 1e-12) for c in REF])
def main():
    print(f'length {x.shape[1] / SR:.3f} s, {D.lufs(x):.1f} LUFS, true peak {D.peak4(x):.1f} dB, samples at the limit {(np.abs(x) > .999).sum()}'); ref = np.array(list(REF.values())); k = [i for i, c in enumerate(REF) if 100 <= c <= 8000]
    a = thirds(x); print('spectrum against pop records (dB, mean of 100 Hz to 8 kHz = 0):', ' '.join(f'{c:g}:{v:+.0f}' for c, v in zip(REF, (a - a[k].mean()) - (ref - ref[k].mean()))))
    print('section      LUFS  loudest  crest  L/R  | deviation from pop records: 40-80, 100-250, 315-800, 1-2.5k, 3-6k, 8-12k')
    for n, (p, q, w) in S.SECTIONS.items():
        i, j = int(float(T(p)) * SR), min(x.shape[1], int(float(T(min(q, 604))) * SR)); y = x[:, i:j]; b = thirds(y); dv = (b - b[k].mean()) - (ref - ref[k].mean()); c = np.array(list(REF)); g = lambda lo, hi: dv[(c >= lo) & (c <= hi)].mean(); cor = np.corrcoef(y)[0, 1]
        print(f'{n:9s} {D.lufs(y):7.1f} {D.loud(y).max():7.1f} {20 * np.log10(np.abs(y).max() / np.sqrt((y ** 2).mean())):6.1f} {cor:5.2f}  | ' + ' '.join(f'{g(*r):+5.0f}' for r in ((40, 80), (100, 250), (315, 800), (1000, 2500), (3150, 6300), (8000, 12500))))
    d = np.abs(np.diff(x, 2, axis=1)).max(0); m = signal.convolve(d, np.ones(480) / 480, 'same'); i = np.where((d > .25) & (d > 25 * m))[0]; i = i[np.diff(i, prepend=-9999) > 4800]; print('clicks (single jumps far above their surroundings):', [round(v / SR, 2) for v in i[:20]] or 'none')
    e = D.loud(x, .1, .05); quiet = [round(.05 * v, 1) for v in np.where(e < -50)[0]]; print('below -50 LUFS at (s):', quiet[:4], '...', quiet[-4:] if quiet else '')
    # how sharp the loudness rises at the turning points
    z = signal.sosfilt(signal.butter(2, 30, 'high', fs=SR, output='sos'), x).astype(np.float32); f, t, Z = signal.stft(z.sum(0), SR, nperseg=2048, noverlap=2048 - 480); fl = np.maximum(0, np.diff(np.log1p(300 * np.abs(Z)), axis=1)).sum(0); fl = np.concatenate([[0], fl]); base = np.median(fl); out = []
    for b, s, w in PINS:
        i = int(s * 100); q = fl[max(0, i - 40):i + 41]; k2 = q.argmax(); out.append(f'{s:.1f}:{(k2 - min(i, 40)) * 10:+d}ms({q.max() / base:.0f}x)')
    print('strongest attack within 0.4 s of the turning points of the picture:', ' '.join(out))
    if len(sys.argv) > 2:
        import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
        fig, ax = plt.subplots(3, 1, figsize=(22, 13), gridspec_kw=dict(height_ratios=[1, 1.2, 3])); tt = np.arange(x.shape[1] // 480) * .01; pk = np.abs(x[:, :len(tt) * 480]).max(0).reshape(-1, 480).max(1); ax[0].fill_between(tt, pk, -pk, lw=0, color='#2f6f9f'); ax[0].set_xlim(0, tt[-1]); m1 = D.loud(x, 3, .25); m2 = D.loud(x, .4, .1); ax[1].plot(np.arange(len(m2)) * .1 + .2, m2, lw=.6, color='#bbbbbb'); ax[1].plot(np.arange(len(m1)) * .25 + 1.5, m1, lw=1.6, color='#c0392b'); ax[1].set_ylim(-45, -5); ax[1].set_xlim(0, tt[-1]); ax[1].grid(alpha=.3)
        f, t, Z = signal.stft(x.sum(0), SR, nperseg=8192, noverlap=8192 - 2400); lg = np.geomspace(30, 18000, 420); P = 20 * np.log10(np.abs(Z) + 1e-7) + 10 * np.log10(np.maximum(f, 20) / 1000)[:, None]; I = P[np.searchsorted(f, lg).clip(0, len(f) - 1)]; ax[2].imshow(I, origin='lower', aspect='auto', extent=(0, t[-1], 0, 420), cmap='magma', vmin=np.percentile(I, 99.7) - 62, vmax=np.percentile(I, 99.7)); fr = (50, 100, 200, 500, 1000, 2000, 5000, 10000); ax[2].set_yticks([np.searchsorted(lg, v) for v in fr], fr)
        for n, (p, q, w) in S.SECTIONS.items():
            for a_ in ax: a_.axvline(float(T(p)), color='#00aa88', lw=.6)
            ax[0].text(float(T(p)) + .2, .9 * pk.max(), n, fontsize=8, rotation=60, va='top')
        plt.tight_layout(); plt.savefig(sys.argv[2], dpi=72)
main()
