"""Contact sheet out of a film: frames.py <in.mp4> <out.jpg> <every s> [cols] [cell width] [from] [to] [offset for the labels]"""
import sys, av
from PIL import Image, ImageDraw, ImageFont
src, out, every = sys.argv[1], sys.argv[2], float(sys.argv[3]); cols = int(sys.argv[4]) if len(sys.argv) > 4 else 6; cw = int(sys.argv[5]) if len(sys.argv) > 5 else 320; a = float(sys.argv[6]) if len(sys.argv) > 6 else 0; b = float(sys.argv[7]) if len(sys.argv) > 7 else 1e9; off = float(sys.argv[8]) if len(sys.argv) > 8 else 0
import numpy as np
def true(f):
    """RGB with the matrix the film really has (BT.709); PyAV takes the older one for decoded pictures"""
    f = f if f.format.name == 'yuv420p' else f.reformat(format='yuv420p'); W, H = f.width, f.height; v = f.to_ndarray().ravel().astype(np.float32); y = (v[:W * H].reshape(H, W) - 16) * 1.16438; u, w = ((v[W * H + k * (W * H // 4): W * H + (k + 1) * (W * H // 4)].reshape(H // 2, W // 2) - 128).repeat(2, 0).repeat(2, 1) for k in (0, 1))
    return np.clip(np.stack([y + 1.79274 * w, y - 0.21325 * u - 0.53291 * w, y + 2.1124 * u], 2) + 0.5, 0, 255).astype(np.uint8)
box = av.open(src); st = box.streams.video[0]; st.thread_type = 'AUTO'; F = ImageFont.truetype(r'C:\Windows\Fonts\msyh.ttc', 13); L = []; nxt = a
if a > 2: box.seek(int((a - 1) * av.time_base))
for f in box.decode(st):
    t = float(f.pts * st.time_base)
    if t > b: break
    if t + 1e-6 >= nxt: L.append((t, Image.fromarray(true(f)).resize((cw, cw * 9 // 16), Image.LANCZOS))); nxt += every
ch = cw * 9 // 16 + 2; S = Image.new('RGB', (cols * (cw + 2), ((len(L) + cols - 1) // cols) * ch)); D = ImageDraw.Draw(S)
for i, (t, im) in enumerate(L):
    x, y = (i % cols) * (cw + 2), (i // cols) * ch; S.paste(im, (x, y)); s = f'{t + off:.1f}'; D.rectangle([x, y, x + D.textlength(s, font=F) + 5, y + 17], fill=(0, 0, 0)); D.text((x + 2, y), s, font=F, fill=(255, 255, 255))
S.save(out, quality=84); print(S.size, len(L))
