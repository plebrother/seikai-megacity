"""Reads JPEG pictures (length, share, more; 4 bytes each; data) from stdin and writes them as one H.264 or HEVC file. Views with more = 1 are mixed with the following ones by their shares: encode.py <out.mp4> <fps> <cq>. CQ 0..51, smaller is better."""
import sys, struct
from fractions import Fraction
import numpy as np, cv2, av
out, fps, cq = sys.argv[1], int(float(sys.argv[2])), sys.argv[3]
I, box, st, n, held = sys.stdin.buffer, None, None, 0, None
def full(k):
    b = bytearray()
    while len(b) < k:
        p = I.read(k - len(b))
        if not p: return None
        b += p
    return bytes(b)
while True:
    h = full(12)
    if h is None: break
    size, share, more = struct.unpack('<IfI', h); d = full(size)
    if d is None: break
    im = cv2.imdecode(np.frombuffer(d, np.uint8), cv2.IMREAD_COLOR)
    if more or held is not None:
        held = (0 if held is None else held) + im.astype(np.float32) * share
        if more: continue
        im = np.clip(held + 0.5, 0, 255).astype(np.uint8); held = None
    if box is None:
        H, W = im.shape[:2]; big = W > 2000
        box = av.open(out, 'w', options={'movflags': '+faststart'})
        st = box.add_stream('hevc_nvenc' if big else 'h264_nvenc', rate=fps, options={'preset': 'p5', 'rc': 'vbr', 'cq': cq, 'b:v': '0', 'spatial-aq': '1'})
        st.width, st.height, st.pix_fmt, st.time_base = W, H, 'yuv420p', Fraction(1, fps); st.codec_context.gop_size = max(fps, 12)
        c = st.codec_context; c.color_range = 1; c.colorspace = 1; c.color_primaries = 1; c.color_trc = 1
        if big: c.codec_tag = 'hvc1'
    f = av.VideoFrame.from_ndarray(im, format='bgr24').reformat(format='yuv420p', dst_colorspace='ITU709', dst_color_range='MPEG'); f.colorspace = 1; f.color_range = 1; f.pts, f.time_base = n, Fraction(1, fps); n += 1
    for p in st.encode(f): box.mux(p)
if box:
    for p in st.encode(): box.mux(p)
    box.close()
print('encoded', n, 'frames', flush=True)
