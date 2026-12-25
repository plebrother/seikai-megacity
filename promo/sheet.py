import sys, os, json
from PIL import Image, ImageDraw, ImageFont
d, out, cols, cw = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
f = sorted(x for x in os.listdir(d) if x.endswith('.jpg')); N = json.load(open(os.path.join(d, 'names.json'), encoding='utf8')); ch = round(cw * 9 / 16); rows = (len(f) + cols - 1) // cols
S = Image.new('RGB', (cols * cw, rows * ch)); D = ImageDraw.Draw(S); F = ImageFont.truetype(r'C:\Windows\Fonts\msyh.ttc', 13)
for i, x in enumerate(f):
    X, Y = (i % cols) * cw, (i // cols) * ch; S.paste(Image.open(os.path.join(d, x)).convert('RGB').resize((cw - 3, ch - 3), Image.LANCZOS), (X, Y)); t = f'{i} {N[i]}'; w = D.textlength(t, font=F); D.rectangle([X, Y, X + w + 6, Y + 17], fill=(0, 0, 0)); D.text((X + 3, Y), t, font=F, fill=(255, 255, 255))
S.save(out, quality=86); print(out, S.size)
