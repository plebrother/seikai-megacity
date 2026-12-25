"""spots.py <film> <second at which it starts> <out.jpg> <from> <to> <workers>: finds dark or bright spots that exist in one single picture, for example invalid colours spread by the glow.
A spot is darker (brighter) than the picture before AND the one after, both moved to its place by optical flow, over a compact area. The sheet shows the 24 strongest in calm parts of the
picture, before, at and after. In fast flights the flow fails: birds, lattices, name boards and everything that rushes past close by is listed as well and is no fault."""
import sys, json, av, numpy as np, cv2, subprocess, os
def work(p, off, a, b):
    B = av.open(p); s = B.streams.video[0]; s.thread_type = 'AUTO'; fps = 60; R = []; F = []
    if a > 1: B.seek(int((a / fps - 0.6) * av.time_base))
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_ULTRAFAST); gx, gy = np.meshgrid(np.arange(960, dtype=np.float32), np.arange(540, dtype=np.float32))
    def warp(x, y):  # x moved onto y
        f = dis.calc(y, x, None); return cv2.remap(x, gx + f[..., 0], gy + f[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE), f
    for f in B.decode(s):
        k = round(float(f.pts * s.time_base) * fps)
        if k < a - 1: continue
        if k > b: break
        y = f.reformat(960, 540, 'gray').to_ndarray(); F.append((k, y))
        if len(F) < 3: continue
        F = F[-3:]; (_, u), (m, v), (_, w) = F; P, fp = warp(u, v); N, fn = warp(w, v); lo = np.minimum(P, N).astype(np.int16); hi = np.maximum(P, N).astype(np.int16); q = v.astype(np.int16)
        for sign, d in ((-1, lo - q), (1, q - hi)):
            d = cv2.blur(np.clip(d, 0, 255).astype(np.float32), (7, 7)); c = np.unravel_index(int(d.argmax()), d.shape); top = float(d[c])
            if top < 9: continue
            x, z = int(c[1]), int(c[0]); r = d[max(0, z - 14):z + 15, max(0, x - 14):x + 15]; area = int((r > top * 0.4).sum()); edge = float(np.concatenate([d[max(0, z - 22), max(0, x - 22):x + 23], d[min(539, z + 22), max(0, x - 22):x + 23]]).mean()); flow = float(np.hypot(*fp[z, x]))
            R.append([round(top, 1), round(off + m / fps, 3), x, z, sign, area, round(edge, 1), round(flow, 1)])
    return R
if __name__ == '__main__':
    p, off, out = sys.argv[1], float(sys.argv[2]), sys.argv[3]
    if sys.argv[4] == '-w': print(json.dumps(work(p, off, int(sys.argv[5]), int(sys.argv[6])))); sys.exit()
    fr, to, nw = float(sys.argv[4]), float(sys.argv[5]), int(sys.argv[6]); a, b = round((fr - off) * 60), round((to - off) * 60); L = np.linspace(a, b, nw * 3 + 1).astype(int); jobs = list(zip(L[:-1], L[1:])); run = []; R = []
    while jobs or run:
        while jobs and len(run) < nw: i, j = jobs.pop(0); run.append(subprocess.Popen([sys.executable, __file__, p, str(off), '-', '-w', str(i), str(j + 1)], stdout=subprocess.PIPE, text=True))
        q = run.pop(0); R += json.loads(q.communicate()[0].strip().splitlines()[-1])
    R = sorted({tuple(r[1:4]): r for r in R}.values(), key=lambda r: -r[0]); ui = lambda r: (r[2] > 795 and r[3] > 365) or (r[2] < 195 and r[3] > 445) or r[3] < 30
    Q = [r for r in R if r[6] < 3 and r[7] < 6 and 25 < r[2] < 935 and r[3] < 515 and not ui(r)]; D, L = [r for r in Q if r[4] < 0], [r for r in Q if r[4] > 0]; print(len(R), 'places,', len(D), 'dark and', len(L), 'bright ones in calm parts')
    for n, l in (('dark', D), ('bright', L)): print(n, '(strength, time, x, y in 960 x 540)', [(r[0], r[1], r[2], r[3]) for r in l[:14]])
    from PIL import Image, ImageDraw
    src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'frames.py'), encoding='utf8').read(); g = {}; exec('import numpy as np\n' + src[src.index('def true(f)'):src.index('box = av.open(src);')], g); S = Image.new('RGB', (3 * 636, 8 * 146)); T = ImageDraw.Draw(S)
    for j, (v, t, x, y, *_) in enumerate(D[:16] + L[:8]):
        B = av.open(p); s = B.streams.video[0]; s.thread_type = 'AUTO'; k = round((t - off) * 60); X, Y, i = (j % 3) * 636, (j // 3) * 146, 0; T.text((X + 2, Y + 1), f'{t:.2f} s  {x},{y}  strength {v}', fill=(255, 255, 0))
        if k > 40: B.seek(int((k / 60 - 0.6) * av.time_base))
        for f in B.decode(s):
            if round(float(f.pts * s.time_base) * 60) < k - 1: continue
            im = Image.fromarray(g['true'](f)); q = im.width / 960; x0, y0 = min(max(0, x - 80), 800), min(max(0, y - 50), 440); S.paste(im.crop((int(x0 * q), int(y0 * q), int((x0 + 160) * q), int((y0 + 100) * q))).resize((208, 130), Image.LANCZOS), (X + i * 210, Y + 14)); i += 1
            if i == 3: break
    S.save(out, quality=88)
