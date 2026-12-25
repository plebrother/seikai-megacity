// Tiny software canvas for debug maps and charts (no native modules).
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
export class Canvas {
  constructor(w, h, bg = 0xffffff) {
    this.w = w;
    this.h = h;
    this.d = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) this.put(i, bg, 1);
  }
  put(i, hex, a = 1) {
    const d = this.d,
      k = i * 4;
    d[k] += (((hex >> 16) & 255) - d[k]) * a;
    d[k + 1] += (((hex >> 8) & 255) - d[k + 1]) * a;
    d[k + 2] += ((hex & 255) - d[k + 2]) * a;
    d[k + 3] = 255;
  }
  dot(x, y, hex, a = 1) {
    x |= 0;
    y |= 0;
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.put(y * this.w + x, hex, a);
  }
  /** anti-aliased thick line in pixels */
  line(x0, y0, x1, y1, w, hex, a = 1) {
    const r = Math.max(0.5, w / 2),
      X0 = Math.max(0, Math.floor(Math.min(x0, x1) - r - 1)),
      X1 = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1) + r + 1)),
      Y0 = Math.max(0, Math.floor(Math.min(y0, y1) - r - 1)),
      Y1 = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1) + r + 1));
    const dx = x1 - x0,
      dy = y1 - y0,
      l2 = dx * dx + dy * dy || 1,
      k = Math.min(1, w);
    for (let y = Y0; y <= Y1; y++)
      for (let x = X0; x <= X1; x++) {
        const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2)),
          d = Math.hypot(x - x0 - dx * t, y - y0 - dy * t),
          c = Math.max(0, Math.min(1, r + 0.5 - d)) * k;
        if (c > 0) this.put(y * this.w + x, hex, c * a);
      }
  }
  poly(p, hex, a = 1) {
    let y0 = 1e9,
      y1 = -1e9;
    for (const q of p) {
      y0 = Math.min(y0, q[1]);
      y1 = Math.max(y1, q[1]);
    }
    for (let y = Math.max(0, Math.ceil(y0)); y <= Math.min(this.h - 1, y1); y++) {
      const xs = [];
      for (let i = 0, j = p.length - 1; i < p.length; j = i++)
        if (p[i][1] > y !== p[j][1] > y) xs.push(((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]);
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2)
        for (let x = Math.max(0, Math.ceil(xs[i])); x <= Math.min(this.w - 1, xs[i + 1]); x++)
          this.put(y * this.w + x, hex, a);
    }
  }
  disc(x, y, r, hex, a = 1) {
    this.line(x, y, x + 0.01, y, r * 2, hex, a);
  }
  save(file) {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    const p = new PNG({ width: this.w, height: this.h });
    p.data = Buffer.from(this.d.buffer);
    fs.writeFileSync(file, PNG.sync.write(p, { deflateLevel: 6 }));
  }
}
