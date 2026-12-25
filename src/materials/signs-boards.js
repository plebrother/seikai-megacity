// Layouts of the horizontal boards (512 x 128). Each is (x, d, r): x 2D context with the slot at (0, 0),
// d = { n name, s secondary text, e extra text, i icons, p [board, lettering, accent, accent 2], f font, o options }, r Rng.
// Option letters: r icon on the right, u underline, k knocked back second style of the same layout.
import {
  rect,
  rr,
  disc,
  shape,
  line,
  grad,
  star,
  icon,
  iconNeon,
  text,
  name,
  edge,
  stripes,
  checker,
  rays,
  dots,
  scales,
  waveLine,
  bulbs,
  tube,
  tubeRect,
  grain,
  weather,
  screws,
  seal,
  mix,
  dark,
  light,
  on,
  paler,
} from './signs-draw.js';
const W = 512,
  H = 128;

export const BOARDS = {
  band(x, { n, s, i, p, f, o }) {
    // icon disc and name
    const [b, c, a, a2] = p,
      R = o.includes('r'),
      cx = R ? W - 64 : 64,
      x0 = R ? 14 : 124,
      x1 = R ? W - 124 : W - 14;
    rect(x, b, 0, 0, W, H);
    if (o.includes('k')) {
      rect(x, a, R ? W - 128 : 0, 0, 128, H);
    } else rect(x, a2, 0, H - 12, W, 12);
    disc(x, c, cx, o.includes('k') ? 64 : 59, 47);
    icon(x, i[0], cx, o.includes('k') ? 64 : 59, 66, b, a2, c);
    name(x, n, x0, x1, 47, 72, f, c);
    text(x, s, (x0 + x1) / 2, 99, x1 - x0, 23, 'lat', on(b, a, c));
  },
  split(x, { n, s, i, p, f, o }) {
    // slanted colour field
    const [b, c, a, a2] = p,
      R = o.includes('r');
    rect(x, b, 0, 0, W, H);
    shape(x, a, R ? [W, 0, W - 118, 0, W - 160, H, W, H] : [0, 0, 160, 0, 118, H, 0, H]);
    line(x, c, 5, R ? [W - 126, 0, W - 168, H] : [168, 0, 126, H]);
    const cx = R ? W - 66 : 66;
    icon(x, i[0], cx, 64, 88, on(a, a2, b), b, a);
    const x0 = R ? 12 : 172,
      x1 = R ? W - 172 : W - 12;
    name(x, n, x0, x1, 49, 76, f, c);
    text(x, s, (x0 + x1) / 2, 102, x1 - x0 - 8, 22, 'lat', c);
  },
  awning(x, { n, s, i, p, f }) {
    // striped shop awning over a pale board
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    const k = 32;
    for (let j = 0; j < 16; j++) {
      x.fillStyle = j & 1 ? a2 : a;
      x.fillRect(j * k, 0, k, 24);
      x.beginPath();
      x.arc(j * k + k / 2, 24, k / 2, 0, 3.1416);
      x.fill();
    }
    icon(x, i[0], 52, 84, 66, c, a, b);
    icon(x, i[1] || i[0], W - 52, 84, 66, c, a, b);
    name(x, n, 96, W - 96, 76, 58, f, c);
    text(x, s, W / 2, 115, 300, 18, 'lat', on(b, a, c));
  },
  circles(x, { n, s, i, p, f }) {
    // one disc per character
    const [b, c, a, a2] = p,
      k = n.length,
      q = Math.min(98, 380 / k),
      x0 = 118 + (384 - k * q) / 2;
    rect(x, b, 0, 0, W, H);
    icon(x, i[0], 60, 64, 88, a, a2, b);
    for (let j = 0; j < k; j++) disc(x, j & 1 ? a : c, x0 + (j + 0.5) * q, 52, q * 0.47);
    name(x, n, x0, x0 + k * q, 52, q * 0.72, f, b, { sp: 9 });
    text(x, s, x0 + (k * q) / 2, 113, 360, 21, 'lat', c);
  },
  chips(x, { n, s, i, p, f }) {
    // rocking colour tiles
    const [b, c, a, a2] = p,
      k = n.length,
      q = Math.min(88, 400 / k),
      x0 = (W - k * q) / 2 + 40,
      cols = [c, a, a2];
    rect(x, b, 0, 0, W, H);
    dots(x, light(b, 0.35), 0, 0, W, H, 34, 4);
    for (let j = 0; j < k; j++) {
      x.save();
      x.translate(x0 + (j + 0.5) * q, 51 + (j & 1 ? 4 : -4));
      x.rotate((j & 1 ? 1 : -1) * 0.09);
      rr(x, dark(b, 0.35), -q * 0.43 + 4, -q * 0.45 + 5, q * 0.88, q * 0.9, 12);
      rr(x, cols[j % 3], -q * 0.44, -q * 0.45, q * 0.88, q * 0.9, 12);
      text(x, n[j], 0, 0, q, q * 0.72, f, b);
      x.restore();
    }
    icon(x, i[0], (x0 - 6) / 2 + 2, 64, Math.min(84, x0 - 14), c, a, b);
    text(x, s, x0 + (k * q) / 2, 115, 380, 19, 'lat', c);
  },
  frame(x, { n, s, i, p, f, o }) {
    // classic double frame with notched corners
    const [b, c, a] = p;
    rect(x, b, 0, 0, W, H);
    x.lineJoin = 'miter';
    for (const [q, w, k] of [
      [7, 4, 14],
      [15, 2, 10],
    ])
      shape(
        x,
        a,
        [
          q + k,
          q,
          W - q - k,
          q,
          W - q - k,
          q + k,
          W - q,
          q + k,
          W - q,
          H - q - k,
          W - q - k,
          H - q - k,
          W - q - k,
          H - q,
          q + k,
          H - q,
          q + k,
          H - q - k,
          q,
          H - q - k,
          q,
          q + k,
          q + k,
          q + k,
        ],
        w,
      );
    const cut = o.includes('u');
    if (cut) {
      name(x, n, 40, W - 40, 50, 64, f, c);
      line(x, a, 2, [60, 90, 190, 90]);
      line(x, a, 2, [W - 190, 90, W - 60, 90]);
      icon(x, i[0], W / 2, 94, 34, a, c, b);
    } else {
      icon(x, i[0], 66, 64, 62, a, c, b);
      icon(x, i[1] || i[0], W - 66, 64, 62, a, c, b);
      name(x, n, 104, W - 104, 52, 62, f, c);
      text(x, s, W / 2, 97, 290, 20, 'ser', a);
    }
  },
  corp(x, { n, s, i, p, f, o }) {
    // clean corporate board
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    if (o.includes('k')) {
      rect(x, c, 0, 0, 14, H);
      rect(x, a, 14, 0, 6, H);
    } else {
      rect(x, c, 0, H - 12, W * 0.62, 12);
      rect(x, a, W * 0.62, H - 12, W * 0.38, 12);
    }
    icon(x, i[0], 74, 58, 80, c, a, b);
    name(x, n, 128, W - 14, 45, 64, f, c, { al: 'l' });
    line(x, a2, 2, [130, 80, W - 24, 80]);
    text(x, s, 130, 98, W - 156, 20, 'lat', dark(c, 0.2), { al: 'l' });
  },
  burst(x, { n, s, e, i, p, f }) {
    // sunburst and outlined bargain lettering
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rays(x, mix(b, a, 0.42), 76, 60, 560, 18, 0.1);
    star(x, a2, 76, 62, 14, 66, 52);
    star(x, a, 76, 62, 14, 58, 46);
    icon(x, i[0], 76, 62, 66, a2, b, a);
    name(x, n, 150, W - 10, 47, 76, f, c, { ow: 13, oc: a2 });
    rr(x, a, 160, 90, W - 176, 30, 15);
    text(x, s + (e ? '  ' + e : ''), 160 + (W - 176) / 2, 105, W - 200, 20, 'hei', a2);
  },
  bubble(x, { n, s, i, p, f }) {
    // speech bubble from a mascot
    const [b, c, a] = p,
      a2 = paler(c, p[3]);
    rect(x, b, 0, 0, W, H);
    dots(x, mix(b, a2, 0.35), 0, 0, W, H, 26, 1, 6);
    icon(x, i[0], 66, 68, 98, c, a, b);
    shape(x, a2, [118, 60, 156, 44, 156, 84]);
    rr(x, a2, 140, 10, W - 152, 108, 34);
    name(x, n, 158, W - 28, 50, 66, f, on(a2, b));
    text(x, s, 148 + (W - 160) / 2, 97, 310, 20, 'hei', dark(b, 0.35));
  },
  latin(x, { n, s, i, p, f, o }) {
    // large Latin word mark, small Chinese
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    if (o.includes('k')) {
      stripes(x, a2, 0, 0, W, 16, 26, 16);
      stripes(x, a2, 0, H - 16, W, 16, 26, 16);
    }
    const w = text(x, s, 22, 54, 380, 74, f, c, { al: 'l', sc: o.includes('k') ? null : a2, sx: 4, sy: 4 });
    icon(x, i[0], Math.min(W - 54, 22 + w + 62), 54, 78, a, c, b);
    rect(x, a, 24, 98, 46, 7);
    text(x, n, 82, 102, 340, 24, 'hei', c, { al: 'l' });
  },
  panel3(x, { n, s, e, i, p, f }) {
    // three fields: picture, name, hours
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rect(x, c, 0, 0, 116, H);
    rect(x, a, W - 104, 0, 104, H);
    icon(x, i[0], 58, 64, 88, b, a, c);
    name(x, n, 124, W - 112, 50, 66, f, c);
    text(x, s, 262, 99, 270, 20, 'hei', c);
    const [t, u] = (e || '24h 营业').split(' ');
    text(x, t, W - 52, 48, 92, 42, 'imp', b === '#FBFAF5' ? a2 : b);
    text(x, u || '', W - 52, 92, 88, 24, 'hei', b);
  },
  ribbon(x, { n, s, i, p, f }) {
    // folded ribbon
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rays(x, light(b, 0.18), W / 2, 64, 300, 22);
    shape(x, a2, [10, 38, 90, 38, 90, 112, 10, 112, 34, 75]);
    shape(x, a2, [W - 10, 38, W - 90, 38, W - 90, 112, W - 10, 112, W - 34, 75]);
    shape(x, dark(a2, 0.5), [64, 98, 90, 98, 90, 112]);
    shape(x, dark(a2, 0.5), [W - 64, 98, W - 90, 98, W - 90, 112]);
    rect(x, a, 64, 18, W - 128, 80);
    line(x, c, 2, [70, 25, W - 70, 25]);
    line(x, c, 2, [70, 91, W - 70, 91]);
    name(x, n, 78, W - 78, 58, 60, f, a2);
    text(x, s, W / 2, 113, 300, 18, 'lat', c);
    icon(x, i[0], 32, 20, 32, a, c, b);
    icon(x, i[0], W - 32, 20, 32, a, c, b);
  },
  wave(x, { n, s, i, p, f }) {
    // sea at the bottom
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    disc(x, a, W - 74, 56, 44);
    waveLine(x, mix(b, a2, 0.55), 84, W, H, 170, 9);
    waveLine(x, a2, 98, W, H, 128, 8, 2);
    icon(x, i[0], W - 74, 66, 92, c, a, b);
    name(x, n, 14, W - 136, 47, 74, f, c);
    text(x, s, 20, 113, 340, 19, 'lat', on(a2, light(a2, 0.85)), { al: 'l' });
  },
  stripe(x, { n, s, e, i, p, f, o }) {
    // name on top, telephone strip
    const [b, c, a, a2] = p,
      R = o.includes('r');
    rect(x, b, 0, 0, W, H);
    rect(x, a2, 0, 86, W, 42);
    rect(x, a, 0, 82, W, 5);
    const cx = R ? W - 50 : 50;
    icon(x, i[0], cx, 42, 68, c, a, b);
    name(x, n, R ? 12 : 94, R ? W - 94 : W - 12, 42, 66, f, c);
    icon(x, 'phone', 26, 107, 30, light(a2, 0.9), a2, a2);
    text(x, e || '03-5520-1187', 48, 107, 210, 27, 'imp', light(a2, 0.9), { al: 'l' });
    text(x, s, W - 16, 107, 220, 21, 'hei', a, { al: 'r' });
  },
  check(x, { n, s, i, p, f }) {
    // diner checks
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    checker(x, a2, 0, 0, W, 20, 10);
    checker(x, a2, 0, H - 20, W, 20, 10);
    x.beginPath();
    x.ellipse(W / 2, 64, 238, 55, 0, 0, 6.2832);
    x.fillStyle = a;
    x.fill();
    x.lineWidth = 5;
    x.strokeStyle = c;
    x.stroke();
    icon(x, i[0], 64, 64, 60, c, a2, a);
    icon(x, i[1] || i[0], W - 64, 64, 60, c, a2, a);
    name(x, n, 98, W - 98, 54, 56, f, on(a, c, a2));
    text(x, s, W / 2, 95, 260, 19, 'ser', on(a, c, a2));
  },
  menu(x, { n, s, e, i, p, f }) {
    // price list beside the name
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    const q = mix(a2, '#ffffff', 0.8);
    rr(x, q, 330, 10, 172, 108, 8);
    const L = (e || '').split(',');
    L.slice(0, 3).forEach((t, k) => {
      const [u, v] = t.split('=');
      text(x, u, 342, 32 + k * 32, 104, 23, 'hei', c, { al: 'l' });
      text(x, v, 492, 32 + k * 32, 44, 24, 'imp', on(q, a, c), { al: 'r' });
      if (k < 2) line(x, a, 1.5, [340, 48 + k * 32, 492, 48 + k * 32]);
    });
    icon(x, i[0], 50, 88, 58, a, c, b);
    name(x, n, 12, 322, 38, 62, f, c);
    text(x, s, 88, 94, 226, 24, 'hei', on(b, a, c), { al: 'l' });
  },
  scene(x, { n, s, i, p, f, o }) {
    // small painted landscape
    const [b, c, a, a2] = p;
    grad(x, b, mix(b, a, 0.55), 0, 0, W, H);
    disc(x, a, 392, 74, 44);
    shape(x, mix(b, a2, 0.45), [250, H, 330, 54, 372, 92, 420, 40, 512, 118, 512, H]);
    shape(x, a2, [200, H, 270, 100, 340, 112, 440, 92, 512, 112, 512, H]);
    if (o.includes('k'))
      for (let k = 0; k < 9; k++) {
        const h = 16 + ((k * 37) % 30);
        rect(x, a2, 296 + k * 24, H - h, 20, h);
        rect(x, a, 301 + k * 24, H - h + 5, 4, 5);
      }
    icon(x, i[0], 454, 40, 66, c, a, a2);
    name(x, n, 14, 370, 48, 74, f, c, { ow: 10, oc: a2 });
    text(x, s, 20, 106, 260, 22, 'lat', c, { al: 'l', ow: 5, oc: a2 });
  },
  seal(x, { n, s, i, p, f, e }) {
    // brush lettering on paper with a red seal
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    x.globalAlpha = 0.18;
    icon(x, i[0], 400, 60, 170, a2, a, b);
    x.globalAlpha = 1;
    name(x, n, 16, 416, 56, 92, f, c, { al: 'l' });
    seal(x, e || n[0], 464, 82, 58, a);
    text(x, s, 24, 113, 380, 20, 'hei', on(b, a2, c), { al: 'l' });
    line(x, a, 5, [0, 3, W, 3]);
  },
  pop(x, { n, s, i, p, f }) {
    // halftone pop art
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    dots(x, a, 0, 0, W, H, 20, 1, 9);
    shape(x, a2, [18, 24, W - 116, 8, W - 100, 92, 30, 108]);
    name(x, n, 36, W - 122, 58, 74, f, c, { sc: dark(a2, 0.5), sx: 5, sy: 5, tilt: 0.05 });
    star(x, a2, W - 56, 64, 11, 60, 44, 0.2);
    icon(x, i[0], W - 56, 64, 58, c, a, a2);
    text(x, s, 30, 117, 350, 18, 'lat', dark(b, 0.6), { al: 'l' });
  },
  ticket(x, { n, s, e, i, p, f }) {
    // admission ticket
    const [b, c, a, a2] = p;
    rect(x, a2, 0, 0, W, H);
    rr(x, b, 10, 10, W - 20, H - 20, 12);
    disc(x, a2, 10, 64, 18);
    disc(x, a2, W - 10, 64, 18);
    for (let k = 0; k < 7; k++) rect(x, a2, 398, 16 + k * 14, 4, 8);
    name(x, n, 88, 390, 48, 62, f, c);
    text(x, s, 239, 94, 280, 20, 'lat', a);
    icon(x, i[0], 58, 64, 54, a, c, b);
    x.save();
    x.translate(446, 64);
    x.rotate(-1.5708);
    text(x, e || 'No.0726', 0, 0, 92, 30, 'mono', a);
    x.restore();
  },
  pics(x, { n, s, i, p, f, o }) {
    // row of icons in tiles
    const [b, c, a, a2] = p,
      R = o.includes('r'),
      k = i.length;
    rect(x, b, 0, 0, W, H);
    for (let j = 0; j < k; j++) {
      const cx = (R ? W - k * 84 - 6 : 6) + (j + 0.5) * 84;
      rr(x, j & 1 ? a : a2, cx - 38, 22, 76, 84, 10);
      icon(x, i[j], cx, 64, 60, b, c, j & 1 ? a : a2);
    }
    const x0 = R ? 12 : k * 84 + 16,
      x1 = R ? W - k * 84 - 16 : W - 12;
    name(x, n, x0, x1, 48, 68, f, c);
    text(x, s, (x0 + x1) / 2, 100, x1 - x0, 21, 'hei', a);
  },
  way(x, { n, s, e, i, p, f }) {
    // direction board with a floor number
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    shape(x, a, [W - 150, 0, W - 58, 0, W - 8, 64, W - 58, H, W - 150, H]);
    text(x, e || '2F', W - 92, 64, 92, 72, 'imp', a2);
    icon(x, i[0], 48, 64, 72, c, a, b);
    name(x, n, 92, W - 158, 48, 66, f, c);
    text(x, s, 226, 99, 256, 21, 'hei', c);
  },
  neon(x, { n, s, i, p, f, o }) {
    // tube frame on a dark board
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    if (o.includes('k'))
      tube(
        x,
        a2,
        () => {
          x.moveTo(130, 12);
          x.lineTo(W - 34, 12);
          x.quadraticCurveTo(W - 10, 64, W - 34, 116);
          x.lineTo(130, 116);
        },
        4,
      );
    else {
      tubeRect(x, a, 10, 10, W - 20, H - 20, 22);
      tubeRect(x, a2, 20, 20, W - 40, H - 40, 14, 2);
    }
    iconNeon(x, i[0], 72, 64, o.includes('k') ? 96 : 72, a2, c);
    name(x, n, 122, W - 34, 52, 64, f, light(c, 0.55), { glow: c });
    text(x, s, 122 + (W - 156) / 2, 98, 320, 19, 'lat', light(a, 0.4));
  },
  bulbs(x, { n, s, i, p, f }) {
    // marquee
    const [b, c, a, a2] = p;
    rect(x, a2, 0, 0, W, H);
    rr(x, b, 24, 24, W - 48, H - 48, 8);
    bulbs(x, W, H, 12, 26, 6, a, '#fff6d8');
    name(x, n, 92, W - 92, 53, 54, f, c, { sc: a2, sx: 3, sy: 3 });
    icon(x, i[0], 62, 64, 52, a, c, b);
    icon(x, i[1] || i[0], W - 62, 64, 52, a, c, b);
    text(x, s, W / 2, 92, 280, 16, 'lat', a);
  },
  pixel(x, { n, s, i, p, f, r }) {
    // 8 bit
    const [b, c, a, a2] = p,
      cols = [c, a, a2];
    rect(x, b, 0, 0, W, H);
    for (let k = 0; k < 32; k++) {
      const h = [1, 2, 1, 3, 2, 1, 1, 2][(k * 5) % 8];
      for (let j = 0; j < h; j++) rect(x, mix(cols[(k + j) % 3], b, 0.25), k * 16, H - 16 * (j + 1), 15, 15);
    }
    rect(x, a2, 0, 0, W, 6);
    icon(x, i[0], 58, 54, 80, a, c, b);
    icon(x, i[0], W - 58, 54, 80, c, a, b);
    rect(x, b, 104, 14, W - 208, 74);
    name(x, n, 106, W - 106, 48, 60, f, c, { sc: a2, sx: 4, sy: 4 });
    rect(x, b, 150, 92, 212, 26);
    text(x, s, W / 2, 105, 200, 21, 'mono', a);
  },
  film(x, { n, s, i, p, f }) {
    // film strip
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    for (let k = 0; k < 20; k++) {
      rr(x, a2, k * 26 + 4, 6, 15, 12, 3);
      rr(x, a2, k * 26 + 4, H - 18, 15, 12, 3);
    }
    rect(x, a, 10, 26, 96, 76);
    icon(x, i[0], 58, 64, 66, b, a2, a);
    rect(x, c, 114, 26, W - 124, 76);
    name(x, n, 122, W - 18, 55, 54, f, b);
    text(x, s, 114 + (W - 124) / 2, 91, 350, 17, 'lat', b);
  },
  equal(x, { n, s, i, p, f, r }) {
    // equalizer bars
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    for (let k = 0; k < 32; k++) {
      const h = 14 + 66 * Math.abs(Math.sin(k * 0.55) * Math.cos(k * 0.23 + 0.5));
      for (let j = 0; j * 9 < h; j++) rect(x, mix(a, a2, Math.min(1, (j * 9) / 64)), k * 16 + 2, H - 9 - j * 9, 12, 6);
    }
    name(x, n, 98, W - 12, 46, 72, f, c, { ow: 12, oc: b });
    icon(x, i[0], 52, 50, 84, c, a, b);
    rect(x, b, 104, 92, 300, 26);
    text(x, s, 112, 105, 284, 20, 'lat', a, { al: 'l' });
  },
  wood(x, { n, s, i, p, f, o, r }) {
    // carved board
    const [b, c, a, a2] = p;
    grain(x, b, W, H, r, o.includes('k') ? 3 : 1);
    edge(x, a2, W, H, 0, 9);
    line(x, light(b, 0.45), 2, [10, 11, W - 10, 11]);
    if (o.includes('u')) {
      seal(x, i[0].length < 3 ? i[0] : n[0], W - 52, 66, 56, a);
      name(x, n, 24, W - 92, 64, 88, f, c, { sc: light(b, 0.35), sx: 2, sy: 3 });
    } else {
      icon(x, i[0], 60, 64, 78, a, c, b);
      name(x, n, 106, W - 22, 53, 74, f, c, { sc: light(b, 0.35), sx: 2, sy: 3 });
      text(x, s, 106 + (W - 128) / 2, 104, 330, 19, 'kai', c);
    }
  },
  noren(x, { n, s, i, p, f }) {
    // split curtain
    const [b, c, a, a2] = p,
      k = n.length,
      q = W / k;
    rect(x, a2, 0, 0, W, H);
    for (let j = 0; j < k; j++) {
      grad(x, b, dark(b, 0.22), j * q + 3, 12, q - 6, H - 12);
      rect(x, light(b, 0.15), j * q + 8, 14, 3, H - 14);
      disc(x, c, (j + 0.5) * q, 68, Math.min(q * 0.4, 47), 4);
    }
    rect(x, a, 0, 0, W, 9);
    rect(x, light(a, 0.4), 0, 1, W, 3);
    for (let j = 0; j < k * 2; j++) rect(x, dark(b, 0.1), ((j + 0.5) * W) / (k * 2) - 8, 4, 16, 14);
    name(x, n, 0, W, 68, 62, f, c, { sp: 9 });
  },
  lanterns(x, { n, s, i, p, f }) {
    // row of paper lanterns
    const [b, c, a, a2] = p,
      k = n.length,
      q = Math.min(96, (W - 20) / k),
      x0 = (W - k * q) / 2;
    rect(x, b, 0, 0, W, H);
    scales(x, light(b, 0.12), b, 0, 0, W, H, 26);
    line(x, a, 4, [0, 9, W, 9]);
    for (let j = 0; j < k; j++) {
      const cx = x0 + (j + 0.5) * q;
      rect(x, dark(b, 0.4), cx - 1.5, 9, 3, 12);
      x.beginPath();
      x.ellipse(cx, 66, q * 0.45, 45, 0, 0, 6.2832);
      x.fillStyle = j & 1 ? a2 : c;
      x.fill();
      x.strokeStyle = dark(j & 1 ? a2 : c, 0.18);
      x.lineWidth = 2;
      for (const t of [-26, -9, 9, 26]) {
        const w = q * 0.45 * Math.sqrt(1 - (t / 45) ** 2);
        line(x, x.strokeStyle, 2, [cx - w, 66 + t, cx + w, 66 + t]);
      }
      rr(x, a, cx - 17, 18, 34, 9, 2);
      rr(x, a, cx - 17, 105, 34, 9, 2);
    }
    for (let j = 0; j < k; j++) text(x, n[j], x0 + (j + 0.5) * q, 66, q, Math.min(62, q * 0.68), f, j & 1 ? c : b);
  },
  scroll(x, { n, s, i, p, f }) {
    // hand scroll
    const [b, c, a, a2] = p;
    rect(x, a2, 0, 0, W, H);
    scales(x, light(a2, 0.14), a2, 0, 0, W, H, 22);
    rect(x, b, 34, 16, W - 68, H - 32);
    for (const u of [26, W - 26]) {
      rr(x, a, u - 11, 4, 22, H - 8, 6);
      rr(x, light(a, 0.4), u - 7, 6, 5, H - 12, 2);
    }
    icon(x, i[0], 84, 64, 70, a, c, b);
    name(x, n, 124, W - 48, 56, 70, f, c);
    text(x, s, 124 + (W - 172) / 2, 99, 300, 20, 'kai', on(b, a, c));
  },
  plaque(x, { n, s, i, p, f }) {
    // lacquer board, gilded characters
    const [b, c, a, a2] = p;
    rect(x, c, 0, 0, W, H);
    edge(x, dark(c, 0.35), W, H, 0, 3);
    rr(x, b, 13, 13, W - 26, H - 26, 4);
    edge(x, mix(c, b, 0.45), W, H, 20, 2);
    for (const [q, w] of [
      [20, 20],
      [W - 20, 20],
      [20, H - 20],
      [W - 20, H - 20],
    ])
      disc(x, a, q, w, 8);
    name(x, n, 34, W - 34, s ? 57 : 65, s ? 72 : 80, f, c, { sc: dark(b, 0.6), sx: 2, sy: 4 });
    text(x, s, W / 2, 101, 380, 19, 'kai', on(b, a2, c));
  },
  haz(x, { n, s, e, i, p, f, o, r }) {
    // works board with hazard stripes
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rect(x, a, 0, 0, W, 18);
    stripes(x, c, 0, 0, W, 18, 40, 18);
    rect(x, a, 0, H - 18, W, 18);
    stripes(x, c, 0, H - 18, W, 18, 40, 18);
    icon(x, i[0], 60, 64, 72, c, a2, b);
    name(x, n, 106, 410, 52, 58, f, c);
    text(x, s, 110, 95, 296, 18, 'lat', c, { al: 'l' });
    rr(x, c, 418, 28, 84, 72, 6);
    text(x, e || 'B-3', 460, 64, 74, 44, 'imp', b);
    if (o.includes('w')) weather(x, W, H, r, 0.7);
  },
  metal(x, { n, s, e, i, p, f, o, r }) {
    // corrugated sheet, stencilled
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    for (let k = 0; k < 32; k++) {
      rect(x, mix(b, a2, 0.4), k * 16, 0, 6, H);
      rect(x, light(b, 0.22), k * 16 + 6, 0, 3, H);
    }
    name(x, n, 100, W - 16, 48, 72, f, c, { ow: 5, oc: mix(b, a2, 0.25) });
    icon(x, i[0], 54, 58, 78, a, c, b);
    text(x, s, 108, 104, 250, 23, 'lat', c, { al: 'l' });
    text(x, e || '', W - 18, 104, 140, 25, 'mono', on(b, a, c), { al: 'r' });
    weather(x, W, H, r, o.includes('w') ? 1 : 0.45);
  },
  tank(x, { n, s, e, i, p, f, o, r }) {
    // painted lettering on a plate with screws
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rect(x, a, 0, 80, W, 9);
    rect(x, a2, 0, 91, W, 5);
    screws(x, W, H, 13, b);
    const w = name(x, n, 30, 372, 43, 62, f, c, { al: 'l' });
    disc(x, c, W - 66, 62, 50);
    disc(x, b, W - 66, 62, 44);
    icon(x, i[0], W - 66, 62, 62, c, a, b);
    text(x, s, 32, 111, 340, 19, 'lat', c, { al: 'l' });
    if (o.includes('w')) weather(x, W, H, r, 0.85);
  },
};

Object.assign(BOARDS, {
  dotmatrix(x, { n, s, i, p, f }) {
    // LED matrix board
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    name(x, n, 110, W - 116, 46, 74, f, c);
    icon(x, i[0], 58, 64, 84, a2, a, b);
    icon(x, 'camera', W - 58, 64, 84, a, a2, b);
    text(x, s, W / 2, 104, 280, 24, 'mono', a2);
    x.fillStyle = b;
    x.beginPath();
    for (let k = 4; k < W; k += 6) x.rect(k, 0, 1.6, H);
    for (let k = 4; k < H; k += 6) x.rect(0, k, W, 1.6);
    x.fill();
    edge(x, a, W, H, 0, 5);
  },
  corner(x, { n, s, i, p, f }) {
    // chalk board with drawn cup
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rr(x, a2, 9, 9, W - 18, H - 18, 6);
    x.beginPath();
    x.arc(76, 64, 46, 0.4, 6.1);
    x.lineWidth = 3;
    x.strokeStyle = a;
    x.stroke();
    icon(x, i[0], 78, 62, 62, c, a, a2);
    name(x, n, 136, W - 26, 49, 72, f, c);
    line(x, a, 2, [146, 88, 206, 88]);
    line(x, a, 2, [W - 92, 88, W - 32, 88]);
    text(x, s, 316, 103, 250, 21, 'scr', a);
    line(x, a, 2, [146, 88, W - 32, 88]);
  },
});
