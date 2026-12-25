"""look.py <film> <offset> <out.jpg> <cell width> <time> ... : the pictures before, at and after each time next to each other, plus the difference"""
import sys, av, numpy as np; from PIL import Image, ImageDraw
src=open('promo/frames.py',encoding='utf8').read(); g={}; exec("import numpy as np\n"+src[src.index('def true(f)'):src.index('box = av.open(src);')],g)
p,off,out,w=sys.argv[1],float(sys.argv[2]),sys.argv[3],int(sys.argv[4]); R=[]
for t in map(float,sys.argv[5:]):
    b=av.open(p); s=b.streams.video[0]; s.thread_type='AUTO'; k=round((t-off)*60); 
    if k>40: b.seek(int((k/60-0.6)*av.time_base))
    I=[]
    for f in b.decode(s):
        n=round(float(f.pts*s.time_base)*60)
        if n>=k-1: I.append(Image.fromarray(g['true'](f)).resize((w,w*9//16),Image.LANCZOS))
        if len(I)==3: break
    d=np.abs(np.asarray(I[1],np.int16)-np.asarray(I[0],np.int16)).max(2); I.append(Image.fromarray(np.clip(d*3,0,255).astype(np.uint8)).convert('RGB')); R.append((t,I))
S=Image.new('RGB',(4*(w+2),len(R)*(w*9//16+2))); D=ImageDraw.Draw(S)
for j,(t,I) in enumerate(R):
    for i,im in enumerate(I): S.paste(im,(i*(w+2),j*(w*9//16+2)))
    D.text((3,j*(w*9//16+2)+2),f'{t:.3f}',fill=(255,255,0))
S.save(out,quality=86); print(S.size)
