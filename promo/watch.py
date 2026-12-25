"""Looks for faults in a recording: watch.py <film.mp4> <out.json> [from] [to] [offset]. Follows the movement of the picture (optical flow) and reports
 - pictures shown twice, sudden jumps between two pictures (something pops in or out);
 - places that blink: different from the picture before and from the picture after, although those two agree (z-fighting, a surface that is missing in one picture)."""
import sys, json, av, cv2, numpy as np
src, out = sys.argv[1], sys.argv[2]; a = float(sys.argv[3]) if len(sys.argv) > 3 else 0; b = float(sys.argv[4]) if len(sys.argv) > 4 else 1e9; off = float(sys.argv[5]) if len(sys.argv) > 5 else 0
cv2.setNumThreads(1); box = av.open(src); st = box.streams.video[0]; st.thread_type = 'AUTO'; st.codec_context.thread_count = 3
if a > 1: box.seek(int((a - 0.6) * av.time_base))
W, H, C = 960, 540, 10; ui = np.ones((H, W), np.float32); ui[445:, :190] = 0; ui[360:, 800:] = 0; ui[:42] = 0
gx, gy = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32)); dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_FAST)
def warp(img, ref):
    f = dis.calc(ref, img, None); return cv2.remap(img, gx + f[..., 0], gy + f[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(np.float32), f
P = []; T = []; D = []; R = []; B = []
for f in box.decode(st):
    t = float(f.pts * st.time_base)
    if t < a - 0.02: continue
    if t >= b + 0.02: break
    g = f.reformat(W, H, 'gray', interpolation='AREA').to_ndarray(); P.append(np.ascontiguousarray(g)); T.append(t + off)
    if len(P) < 3: continue
    p, c, n = P[-3:]; P.pop(0); cf = c.astype(np.float32); wp, fl = warp(p, c); wn, _ = warp(n, c); x, y = cf - wp, cf - wn
    D.append((T[-2], float((np.abs(cf - p) * ui).mean()), float((np.abs(x) * ui).mean())))
    m = np.where(x * y > 0, np.minimum(np.abs(x), np.abs(y)), 0); m = np.where(np.abs(wp - wn) < 0.4 * m, m, 0) * ui
    edge = (gx + fl[..., 0] < 2) | (gx + fl[..., 0] > W - 3) | (gy + fl[..., 1] < 2) | (gy + fl[..., 1] > H - 3); m[edge] = 0
    q = m.reshape(H // C, C, W // C, C).mean((1, 3)); k = int(q.argmax()); B.append((round(float(q.max()), 2), round(T[-2], 3), (k % (W // C)) * C + C // 2, (k // (W // C)) * C + C // 2, round(float(q.sum()), 1)))
D = np.array(D); raw, res = D[:, 1], D[:, 2]; med = lambda v: np.array([np.median(v[max(0, i - 8): i + 9]) for i in range(len(v))]); mr, ms = med(raw), med(res)
twice = [round(float(t), 3) for t, d, m in zip(D[:, 0], raw, mr) if d < 0.02 and m > 0.12]; jump = [(round(float(t), 3), round(float(s), 2), round(float(m), 2)) for t, s, m in zip(D[:, 0], res, ms) if s > 2 * m + 0.7]
json.dump({'n': len(D) + 2, 'twice': twice, 'jump': jump, 'blink': sorted(B, reverse=True), 'time': [round(float(v), 4) for v in D[:, 0]], 'res': [round(float(v), 3) for v in res]}, open(out, 'w')); print(f'{a:.1f}-{T[-1] - off:.1f}: {len(D) + 2} pictures, change {raw.mean():.2f}, after following the movement {res.mean():.2f}; twice {len(twice)}, jumps {len(jump)}, strongest blink {max(B)[:4]}')
