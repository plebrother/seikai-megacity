// Contact sheet: node tools/sheet.mjs out.png a.png b.png ... [--cols 3] [--w 640]
import fs from 'node:fs';
import { PNG } from 'pngjs';
const A = process.argv.slice(2),
  f = [],
  o = { cols: 3, w: 640 };
for (let i = 0; i < A.length; i++)
  if (A[i].startsWith('--')) o[A[i].slice(2)] = +A[++i];
  else f.push(A[i]);
const out = f.shift(),
  I = f.map((p) => PNG.sync.read(fs.readFileSync(p))),
  W = o.w,
  H = Math.round((W * I[0].height) / I[0].width),
  C = Math.min(o.cols, I.length),
  R = Math.ceil(I.length / C),
  P = new PNG({ width: W * C, height: H * R });
I.forEach((im, k) => {
  const ox = (k % C) * W,
    oy = Math.floor(k / C) * H,
    sx = im.width / W,
    sy = im.height / H;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let r = 0,
        g = 0,
        b = 0,
        n = 0;
      for (let v = Math.floor(y * sy); v < Math.min(im.height, Math.max(Math.floor(y * sy) + 1, (y + 1) * sy)); v++)
        for (let u = Math.floor(x * sx); u < Math.min(im.width, Math.max(Math.floor(x * sx) + 1, (x + 1) * sx)); u++) {
          const q = (v * im.width + u) * 4;
          r += im.data[q];
          g += im.data[q + 1];
          b += im.data[q + 2];
          n++;
        }
      const q = ((oy + y) * P.width + ox + x) * 4;
      P.data[q] = r / n;
      P.data[q + 1] = g / n;
      P.data[q + 2] = b / n;
      P.data[q + 3] = 255;
    }
});
fs.writeFileSync(out, PNG.sync.write(P));
console.log('saved', out);
