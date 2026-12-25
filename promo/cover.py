"""A cover for the post: a picture (from still.mjs, or a frame of the film) with a title in one or two lines, both starting at the same left edge.
cover.py <picture> <out.jpg> <width> <left edge> <line>@<size>@<baseline> [<line>@<size>@<baseline> ...]   sizes and places in units of a 1600 x 900 picture"""
import sys, numpy as np
from PIL import Image, ImageDraw
from finish import layer, font, width
src, out, W, left = sys.argv[1], sys.argv[2], int(sys.argv[3]), float(sys.argv[4]); im = Image.open(src).convert('RGB'); w, h = im.size; d = ImageDraw.Draw(Image.new('L', (8, 8))); rows = []
for a in sys.argv[5:]: s, size, y = a.rsplit('@', 2); size, y = float(size), float(y); gap = size * 0.05; rows.append([s, size, 800, gap, left + width(d, s, font(round(size * 4), 800), gap * 4) / 8, y])
p = np.asarray(im, np.float32).copy(); c, ink, dark = layer(w, h, rows, 0); z = p[c[1]:c[3], c[0]:c[2]]; z *= 1 - dark[0][..., None]; z += (255 - z) * ink[0][..., None]
Image.fromarray(np.uint8(p + 0.5)).resize((W, round(W * h / w)), Image.LANCZOS).save(out, quality=94, subsampling=0); print(out, W, round(W * h / w))
