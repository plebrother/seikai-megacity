// Layouts of the vertical blades (128 x 512). Signature and data as in signs-boards.js.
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
  textV,
  nameV,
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
  seal,
  arrow,
  mix,
  dark,
  light,
  on,
} from './signs-draw.js';
const W = 128,
  H = 512,
  C = 64;

export const BLADES = {
  top(x, { n, s, e, i, p, f }) {
    // icon head, name, foot strip
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rect(x, a2, 0, 0, W, 118);
    disc(x, c, C, 60, 48);
    icon(x, i[0], C, 60, 68, b, a, c);
    nameV(x, n, C, 128, 440, 98, f, c);
    rect(x, a, 0, 446, W, 66);
    text(x, s, C, 466, 116, 24, 'hei', on(a, a2, c, b));
    text(x, e || '2F', C, 493, 112, 25, 'imp', on(a, a2, c, b));
  },
  tiles(x, { n, s, i, p, f }) {
    // one tile per character
    const [b, c, a, a2] = p,
      k = n.length,
      q = Math.min(104, 396 / k),
      cols = [c, a, a2];
    rect(x, b, 0, 0, W, H);
    let y0 = 8 + (396 - k * q) / 2;
    for (let j = 0; j < k; j++) {
      rr(x, cols[j % 3], C - 53, y0 + j * q + 3, 106, q - 6, 10);
      text(x, n[j], C, y0 + (j + 0.5) * q, 100, Math.min(82, q * 0.86), f, b);
    }
    icon(x, i[0], C, 456, 84, c, a, b);
    text(x, s, C, 503, 118, 14, 'lat', c);
  },
  discs(x, { n, s, i, p, f }) {
    // round lamps
    const [b, c, a, a2] = p,
      k = n.length,
      q = Math.min(122, 388 / k);
    rect(x, b, 0, 0, W, H);
    const y0 = 112 + (392 - k * q) / 2;
    icon(x, i[0], C, 58, 90, c, a, b);
    for (let j = 0; j < k; j++) {
      disc(x, j & 1 ? a : c, C, y0 + (j + 0.5) * q, q * 0.47);
      text(x, n[j], C, y0 + (j + 0.5) * q, 90, q * 0.7, f, j & 1 ? a2 : b);
    }
  },
  side(x, { n, s, i, p, f }) {
    // Latin strip along the side
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rect(x, a, 0, 0, 34, H);
    textV(x, s, 17, H / 2, 480, 25, 'lat', on(a, a2, b));
    icon(x, i[0], 81, 54, 78, a, c, b);
    nameV(x, n, 81, 102, 502, 90, f, c);
  },
  burst(x, { n, s, i, p, f }) {
    // star head and outlined letters
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rays(x, mix(b, a, 0.4), C, 66, 520, 22);
    star(x, a2, C, 66, 12, 62, 47);
    star(x, a, C, 66, 12, 54, 41);
    icon(x, i[0], C, 66, 58, a2, b, a);
    nameV(x, n, C, 132, 470, 98, f, c, { ow: 12, oc: a2 });
    rr(x, a, 6, 474, W - 12, 32, 10);
    text(x, s, C, 490, 106, 22, 'hei', a2);
  },
  zig(x, { n, s, i, p, f }) {
    // rocking letters
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    dots(x, light(b, 0.3), 0, 0, W, H, 32, 5);
    rr(x, a2, 9, 9, W - 18, 398, 20);
    nameV(x, n, C, 18, 400, 92, f, c, { zig: 9, tilt: 0.13, cols: [c, a] });
    icon(x, i[0], C, 455, 88, a2, a, b);
    text(x, s, C, 502, 116, 14, 'lat', on(b, a2, c));
  },
  arch(x, { n, s, i, p, f }) {
    // door shaped panel
    const [b, c, a, a2] = p;
    rect(x, a, 0, 0, W, H);
    stripes(x, a2, 0, 0, W, H, 36, H);
    x.beginPath();
    x.moveTo(12, H - 12);
    x.lineTo(12, 66);
    x.arc(C, 66, 52, 3.1416, 0);
    x.lineTo(W - 12, H - 12);
    x.closePath();
    x.fillStyle = b;
    x.fill();
    x.strokeStyle = c;
    x.lineWidth = 4;
    x.stroke();
    icon(x, i[0], C, 66, 68, c, a, b);
    nameV(x, n, C, 110, 460, 84, f, c);
    text(x, s, C, 478, 90, 20, 'lat', c);
  },
  wave(x, { n, s, i, p, f }) {
    // sea foot
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    disc(x, a, C, 440, 50);
    waveLine(x, mix(b, a2, 0.5), 446, W, H, 90, 10);
    waveLine(x, a2, 470, W, H, 74, 8, 1.4);
    icon(x, i[0], C, 434, 84, c, a, b);
    nameV(x, n, C, 10, 384, 104, f, c);
    text(x, s, C, 497, 116, 17, 'lat', c);
  },
  lantern(x, { n, s, i, p, f }) {
    // one long paper lantern
    const [b, c, a, a2] = p;
    rect(x, a2, 0, 0, W, H);
    scales(x, light(a2, 0.12), a2, 0, 0, W, H, 22);
    rr(x, b, 6, 34, W - 12, H - 68, 44);
    for (let k = 0; k < 13; k++)
      line(x, dark(b, 0.16), 2, [
        k === 0 || k === 12 ? 16 : 7,
        70 + k * 31,
        k === 0 || k === 12 ? W - 16 : W - 7,
        70 + k * 31,
      ]);
    rr(x, a, 26, 12, W - 52, 28, 5);
    rr(x, a, 26, H - 40, W - 52, 28, 5);
    nameV(x, n, C, 52, s ? 420 : 456, 100, f, c);
    text(x, s, C, 442, 84, 28, 'kai', c);
  },
  flag(x, { n, s, i, p, f }) {
    // nobori banner
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rect(x, a, 0, 0, 12, H);
    for (let k = 0; k < 8; k++) rr(x, a2, 0, 14 + k * 66, 20, 20, 3);
    rect(x, a2, 20, 0, W - 20, 96);
    icon(x, i[0], 74, 48, 80, a, c, a2);
    nameV(x, n, 74, 102, 430, 98, f, c);
    rr(x, c, 26, 440, 96, 62, 8);
    name(x, s, 30, 118, 471, s.length > 1 ? 42 : 56, f, b);
  },
  check(x, { n, s, i, p, f }) {
    // checks and pictures
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    checker(x, a2, 0, 0, W, 32, 16);
    checker(x, a2, 0, H - 32, W, 32, 16);
    icon(x, i[0], C, 82, 78, a, c, b);
    nameV(x, n, C, 128, 390, 90, f, c);
    icon(x, i[1] || i[0], C, 434, 78, a, c, b);
  },
  gradv(x, { n, s, i, p, f }) {
    // evening gradient with a small skyline
    const [b, c, a, a2] = p;
    grad(x, b, a, 0, 0, W, H);
    for (let k = 0; k < 7; k++) {
      const h = 40 + ((k * k * 11 + k * 17) % 58);
      rect(x, a2, k * 19 - 2, H - h, 17, h);
      for (let j = 0; j < 3; j++) rect(x, a, k * 19 + 2, H - h + 8 + j * 14, 4, 6);
    }
    icon(x, i[0], C, 56, 82, c, a2, b);
    nameV(x, n, C, 104, 400, 96, f, c, { ow: 8, oc: a2 });
  },
  bars(x, { n, s, i, p, f }) {
    // diagonal colour bars
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    shape(x, a, [0, 0, W, 0, W, 60, 0, 150]);
    shape(x, a2, [0, 150, W, 60, W, 76, 0, 166]);
    shape(x, a, [0, H, 0, 452, W, 400, W, H]);
    shape(x, a2, [0, 452, 0, 440, W, 388, W, 400]);
    icon(x, i[0], 50, 52, 76, b, c, a);
    nameV(x, n, C, 128, 430, 96, f, c, { ow: 8, oc: b });
    text(x, s, C, 480, 112, 24, 'lat', b);
  },
  bulbs(x, { n, s, i, p, f }) {
    // marquee blade with an arrow
    const [b, c, a, a2] = p;
    rect(x, a2, 0, 0, W, H);
    rr(x, b, 22, 22, W - 44, H - 44, 10);
    bulbs(x, W, H, 11, 27, 6, a, '#fff6d8');
    icon(x, i[0], C, 62, 62, a, c, b);
    nameV(x, n, C, 98, 424, 76, f, c);
    arrow(x, a, C, 454, 26, 1.5708);
  },
  // Hong Kong style neon boards: dark sheet metal, bright tubes
  neon(x, { n, s, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    tubeRect(x, a, 9, 9, W - 18, H - 18, 26);
    iconNeon(x, i[0], C, 66, 76, a2, c);
    nameV(x, n, C, 112, 446, 90, f, light(c, 0.55), { glow: c });
    text(x, s, C, 474, 90, 26, 'hei', light(a, 0.45), { glow: a });
  },
  neon2(x, { n, s, i, p, f }) {
    // two colour letters between rails
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    for (const u of [10, 19]) {
      tube(
        x,
        u === 10 ? a : c,
        () => {
          x.moveTo(u, 12);
          x.lineTo(u, H - 12);
        },
        3,
      );
      tube(
        x,
        u === 10 ? a : c,
        () => {
          x.moveTo(W - u, 12);
          x.lineTo(W - u, H - 12);
        },
        3,
      );
    }
    nameV(x, n, C, 14, 404, 88, f, '#fff6ee', { glows: [c, a2] });
    iconNeon(x, i[0], C, 452, 74, a2, a);
  },
  neonarrow(x, { n, s, i, p, f }) {
    // arrow shaped tube
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    tube(
      x,
      a2,
      () => {
        x.moveTo(22, 12);
        x.lineTo(W - 22, 12);
        x.lineTo(W - 22, 432);
        x.lineTo(W - 8, 432);
        x.lineTo(C, 500);
        x.lineTo(8, 432);
        x.lineTo(22, 432);
        x.closePath();
      },
      5,
    );
    nameV(x, n, C, 26, 392, 72, f, light(c, 0.5), { glow: c });
    iconNeon(x, i[0], C, 438, 56, a, a);
  },
  neonround(x, { n, s, i, p, f }) {
    // discs of tube, one per character
    const [b, c, a, a2] = p,
      k = n.length,
      q = Math.min(118, 488 / k),
      y0 = (H - k * q) / 2;
    rect(x, b, 0, 0, W, H);
    for (let j = 0; j < k; j++) {
      const cy = y0 + (j + 0.5) * q,
        u = [c, a, a2][j % 3];
      tube(
        x,
        u,
        () => {
          x.moveTo(C + q * 0.44, cy);
          x.arc(C, cy, q * 0.44, 0, 6.2832);
        },
        4,
      );
      text(x, n[j], C, cy, 90, q * 0.6, f, light(u, 0.6), { glow: u });
    }
  },
  neonfill(x, { n, s, i, p, f }) {
    // lit box with tube outline letters
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rr(x, mix(b, c, 0.72), 12, 12, W - 24, H - 24, 14);
    tubeRect(x, a2, 12, 12, W - 24, H - 24, 14, 4);
    disc(x, b, C, 70, 45);
    iconNeon(x, i[0], C, 70, 64, a, a2);
    nameV(x, n, C, 120, 436, 90, f, '#fffaf0', { ow: 9, oc: b });
    text(x, s, C, 466, 88, 28, 'imp', a2);
  },
  neonsteps(x, { n, s, i, p, f }) {
    // stepped frame, HK pawn and restaurant style
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    tube(
      x,
      a,
      () => {
        for (const [u, v] of [
          [34, 10],
          [94, 10],
          [94, 26],
          [118, 26],
          [118, 486],
          [94, 486],
          [94, 502],
          [34, 502],
          [34, 486],
          [10, 486],
          [10, 26],
          [34, 26],
        ])
          x.lineTo(u, v);
        x.closePath();
      },
      4,
    );
    tubeRect(x, a2, 20, 38, 88, 74, 10, 3);
    iconNeon(x, i[0], C, 75, 56, c, a2);
    nameV(x, n, C, 118, 432, 86, f, light(c, 0.55), { glow: c });
    tubeRect(x, a2, 20, 440, 88, 36, 8, 3);
    text(x, s, C, 458, 76, 24, 'hei', light(a2, 0.5));
  },
  // offices and clinics
  floors(x, { n, s, e, i, p, f }) {
    // floor directory
    const [b, c, a, a2] = p,
      L = e.split(','),
      h = (H - 112) / L.length;
    rect(x, b, 0, 0, W, H);
    rect(x, c, 0, 0, W, 104);
    icon(x, i[0], C, 36, 54, b, a, c);
    name(x, n, 6, W - 6, 83, 28, f, b, { sp: 1.05 });
    L.forEach((t, k) => {
      const y = 108 + k * h,
        [u, v] = t.split('=');
      rr(x, k & 1 ? mix(b, a2, 0.4) : mix(b, a2, 0.18), 5, y + 2, W - 10, h - 5, 5);
      rr(x, a, 9, y + h / 2 - 16, 32, 31, 4);
      text(x, u, 25, y + h / 2 - 0.5, 28, 23, 'imp', b);
      text(x, v, 45, y + h / 2 - 1, 76, 30, 'hei', c, { al: 'l' });
    });
  },
  clinic(x, { n, s, e, i, p, f }) {
    // white with a symbol and hours
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    edge(x, c, W, H, 0, 7);
    icon(x, i[0], C, 62, 82, c, a, b);
    nameV(x, n, C, 112, 410, 88, f, c);
    rect(x, c, 7, 420, W - 14, 85);
    text(x, s, C, 442, 106, 25, 'hei', b);
    text(x, e || '9:00-18:30', C, 480, 104, 25, 'imp', on(c, light(a, 0.35), b));
  },
  corp(x, { n, s, i, p, f }) {
    // plain office blade
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rect(x, a, 0, 0, W, 10);
    rect(x, c, 0, 396, W, 116);
    nameV(x, n, C, 20, 386, 92, f, c);
    icon(x, i[0], C, 444, 72, b, a, c);
    text(x, s, C, 495, 112, 17, 'lat', b);
  },
  half(x, { n, s, i, p, f }) {
    // two colour halves
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rect(x, a, 0, 0, W, 160);
    shape(x, a, [0, 159, W, 159, C, 196]);
    icon(x, i[0], C, 66, 92, on(a, c, a2, b), b, a);
    text(x, s, C, 134, 114, 22, 'lat', on(a, c, a2, b));
    nameV(x, n, C, 200, 500, 92, f, c);
  },
  vert(x, { n, s, i, p, f }) {
    // large turned Latin, small Chinese
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    textV(x, s, 46, 196, 370, 84, 'lat', c);
    nameV(x, n, 107, 14, 380, 30, 'hei', a, { sp: 1.25 });
    rect(x, a, 0, 398, W, 114);
    icon(x, i[0], C, 455, 82, b, c, a);
  },
  // old town and temples
  plank(x, { n, s, i, p, f, r }) {
    const [b, c, a, a2] = p;
    grain(x, b, W, H, r, 1, 'y');
    edge(x, a2, W, H, 0, 8);
    rr(x, a2, 38, 10, 52, 12, 3);
    icon(x, i[0], C, 66, 70, a, c, b);
    nameV(x, n, C, 108, 426, 96, f, c, { sc: light(b, 0.35), sx: 2, sy: 3 });
    if (s) seal(x, s, C, 462, 58, a);
  },
  couplet(x, { n, s, i, p, f }) {
    // red paper couplet
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    edge(x, a, W, H, 7, 3);
    for (const y of [54, 458]) {
      shape(x, a, [C, y - 38, C + 38, y, C, y + 38, C - 38, y]);
      shape(x, b, [C, y - 31, C + 31, y, C, y + 31, C - 31, y]);
    }
    icon(x, i[0], C, 54, 38, a, c, b);
    icon(x, i[1] || i[0], C, 458, 38, a, c, b);
    nameV(x, n, C, 98, 414, 94, f, c);
  },
  gilt(x, { n, s, i, p, f }) {
    // lacquer with a gilded frame
    const [b, c, a, a2] = p;
    rect(x, c, 0, 0, W, H);
    edge(x, dark(c, 0.4), W, H, 0, 3);
    rr(x, b, 11, 11, W - 22, H - 22, 4);
    edge(x, mix(c, b, 0.4), W, H, 18, 2);
    icon(x, i[0], C, 64, 64, a, a2, b);
    nameV(x, n, C, 104, s ? 420 : 486, 88, f, c, { sc: dark(b, 0.6), sx: 2, sy: 3 });
    if (s) text(x, s, C, 456, 84, 32, 'li', on(b, a2, a));
  },
  ofuda(x, { n, s, i, p, f }) {
    // temple paper strip
    const [b, c, a, a2] = p;
    rect(x, a2, 0, 0, W, H);
    shape(x, b, [8, 34, 30, 8, W - 30, 8, W - 8, 34, W - 8, H - 8, 8, H - 8]);
    icon(x, i[0], C, 54, 58, a, c, b);
    line(x, c, 2, [18, 92, W - 18, 92]);
    nameV(x, n, C, 98, 410, 98, f, c);
    seal(x, s || n.slice(0, 2), C, 454, 76, a, b);
  },
  curtain(x, { n, s, i, p, f }) {
    // tall shop curtain on a rod
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    rect(x, dark(b, 0.2), C - 1, 330, 3, 190);
    rect(x, a, 0, 6, W, 11);
    for (let k = 0; k < 4; k++) rect(x, dark(b, 0.18), 10 + k * 31, 0, 15, 24);
    scales(x, mix(b, c, 0.55), b, 0, 402, W, 110, 26);
    disc(x, b, C, 76, 47);
    disc(x, c, C, 76, 47, 5);
    icon(x, i[0], C, 76, 58, c, a, b);
    nameV(x, n, C, 130, 396, 96, f, c);
  },
  stone(x, { n, s, i, p, f, r }) {
    // stone pillar, engraved
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, W, H);
    for (let k = 0; k < 90; k++) {
      x.globalAlpha = 0.25;
      disc(x, r.chance(0.5) ? a2 : light(b, 0.6), r.f(0, W), r.f(0, H), r.f(1.5, 6));
    }
    x.globalAlpha = 1;
    edge(x, a2, W, H, 0, 9);
    line(x, light(b, 0.6), 3, [9, 10, W - 9, 10]);
    nameV(x, n, C, 20, 410, 98, f, c, { sc: light(b, 0.7), sx: 2, sy: 3 });
    icon(x, i[0], C, 454, 72, a, c, b);
  },
};
