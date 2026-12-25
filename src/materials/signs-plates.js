// Layouts of the square plates (256 x 256). Signature and data as in signs-boards.js.
import {
  rect,
  rr,
  disc,
  shape,
  line,
  clipped,
  star,
  icon,
  text,
  name,
  ringText,
  edge,
  rays,
  scales,
  waveLine,
  mix,
  dark,
  light,
  arrow,
} from './signs-draw.js';
const S = 256,
  C = 128;

export const PLATES = {
  letter(x, { n, s, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, S, S);
    edge(x, c, S, S, 10, 7, 18);
    if (n.length === 1) {
      text(x, n, C, 104, 200, 190, f, c);
      rect(x, c, 30, 196, 196, 36);
      text(x, s, C, 214, 180, 30, 'hei', b);
    } else {
      icon(x, i[0], C, 96, 140, c, a, b);
      text(x, n, C, 181, 210, 46, f, c);
      text(x, s, C, 220, 196, 24, 'hei', c);
    }
  },
  parking(x, { n, s, e, p }) {
    const [b, c, a, a2] = p;
    rect(x, c, 0, 0, S, S);
    rr(x, '#1f6fd6', 12, 12, 116, 150, 14);
    text(x, n, 70, 87, 100, 140, 'lat', '#ffffff');
    rr(x, b, 138, 12, 106, 150, 14);
    text(x, s, 191, 87, 96, 92, 'hei', c);
    arrow(x, '#e8483f', 50, 208, 34, 3.1416);
    text(x, e.split(' ')[1], 164, 208, 150, 58, 'imp', a2);
    edge(x, a2, S, S, 0, 6);
  },
  cross(x, { n, p }) {
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, S, S);
    edge(x, a2, S, S, 0, 10);
    for (const [k, u] of [
      [118, a2],
      [108, c],
    ]) {
      const w = k * 0.37;
      x.fillStyle = u;
      x.beginPath();
      x.roundRect(C - w, C - k, 2 * w, 2 * k, 10);
      x.roundRect(C - k, C - w, 2 * k, 2 * w, 10);
      x.fill();
    }
    text(x, n, C, C, 100, 92, 'hei', b);
  },
  round(x, { n, s, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, mix(b, '#ffffff', 0.72), 0, 0, S, S);
    disc(x, a2, C, C, 122);
    disc(x, b, C, C, 114);
    icon(x, i[0], C, 78, 100, c, a, b);
    name(x, n, 24, S - 24, 156, 54, f, c);
    text(x, s, C, 199, 150, 20, 'lat', a);
  },
  bands(x, { n, s, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, c, 0, 0, S, S);
    rect(x, b, 0, 0, S, 30);
    rect(x, a, 0, 34, S, 16);
    rect(x, b, 0, S - 30, S, 30);
    rect(x, a, 0, S - 50, S, 16);
    icon(x, i[0], 74, 108, 96, b, a, c);
    text(x, s, 180, 108, 112, 78, 'imp', b);
    name(x, n, 10, S - 10, 178, 50, f, a2);
  },
  slash(x, { n, s, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, S, S);
    shape(x, a, [0, 0, 190, 0, 0, 190]);
    line(x, c, 12, [206, -10, -10, 206]);
    icon(x, i[0], 70, 70, 112, a2, b, a);
    text(x, s, 192, 116, 116, 64, 'imp', c);
    rect(x, a2, 0, 176, S, 80);
    name(x, n, 8, S - 8, 217, 54, f, c);
  },
  tile(x, { n, s, e, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, S, S);
    rays(x, light(b, 0.2), C, 92, 260, 20);
    disc(x, c, C, 88, 72);
    icon(x, i[0], C, 88, 110, b, a, c);
    rect(x, a2, 0, 168, S, 88);
    name(x, n, 10, S - 10, 196, 50, f, c);
    text(x, `${s} ${e}`, C, 236, 230, 24, 'lat', a);
  },
  ring(x, { n, s, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, S, S);
    disc(x, c, C, C, 120, 5);
    disc(x, c, C, C, 82, 4);
    ringText(x, s, C, C, 101, 25, 'lat', a, 0, false, (6.05 * 101) / s.length);
    icon(x, i[0], C, 106, 92, c, a, b);
    name(x, n, 62, S - 62, 168, 36, f, c);
  },
  badge(x, { n, s, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, S, S);
    star(x, c, C, 92, 20, 90, 79);
    disc(x, a2, C, 92, 70, 3);
    icon(x, i[0], C, 92, 96, b === '#4FAEEA' ? a2 : dark(b, 0.35), a, c);
    name(x, n, 8, S - 8, 204, 56, f, c, { ow: 8, oc: a2 });
    text(x, s, C, 241, 220, 20, 'lat', c);
  },
  stamp(x, { n, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, c, 0, 0, S, S);
    rr(x, b, 14, 14, S - 28, S - 28, 26);
    rr(x, c, 25, 25, S - 50, S - 50, 18, 4);
    if (n.length === 1) {
      x.globalAlpha = 0.28;
      icon(x, i[0], C, C, 214, a, a, b);
      x.globalAlpha = 1;
      text(x, n, C, C, 170, 160, f, c);
    } else {
      icon(x, i[0], C, 82, 104, c, a, b);
      name(x, n, 34, S - 34, 178, 86, f, c);
    }
  },
  big(x, { n, s, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, S, S);
    scales(x, light(b, 0.1), b, 0, 0, S, S, 32);
    disc(x, c, C, 112, 98);
    text(x, n, C, 112, 160, 146, f, a2);
    icon(x, i[0], 220, 36, 58, a, c, b);
    text(x, s, C, 234, 230, 24, 'lat', a);
  },
  quad(x, { n, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, C, C);
    rect(x, c, C, 0, C, C);
    rect(x, a, 0, C, C, C);
    rect(x, a2, C, C, C, C);
    icon(x, i[0], 190, 60, 88, b, a, c);
    icon(x, i[1], 60, 194, 88, a2, b, a);
    disc(x, c, C, C, 62);
    text(x, n, C, C, 100, 88, f, a2);
  },
  hex(x, { n, s, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, a, 0, 0, S, S);
    const hx = (r) =>
      Array.from({ length: 6 }, (_, k) => [C + r * Math.sin(k * 1.0472), C - r * Math.cos(k * 1.0472)]).flat();
    shape(x, a2, hx(130));
    shape(x, b, hx(119));
    icon(x, i[0], C, 84, 92, c, a, b);
    name(x, n, 34, S - 34, 156, 50, f, c);
    text(x, s, C, 197, 120, 24, 'lat', a);
  },
  shield(x, { n, s, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, c, 0, 0, S, S);
    const sh = (k) => {
      x.beginPath();
      x.moveTo(18 + k, 22 + k);
      x.lineTo(238 - k, 22 + k);
      x.lineTo(238 - k, 140);
      x.quadraticCurveTo(230 - k, 206 - k, C, 246 - k * 1.3);
      x.quadraticCurveTo(26 + k, 206 - k, 18 + k, 140);
      x.closePath();
    };
    x.fillStyle = a;
    sh(0);
    x.fill();
    x.fillStyle = b;
    sh(9);
    x.fill();
    icon(x, i[0], C, 74, 78, a, c, b);
    name(x, n, 36, S - 36, 143, 50, f, c);
    text(x, s, C, 188, 130, 25, 'lat', a);
  },
  barber(x, { n, s, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, S, S);
    for (const u of [0, S - 52]) {
      rect(x, '#ffffff', u, 0, 52, S);
      clipped(
        x,
        () => x.rect(u, 0, 52, S),
        () => {
          for (let k = -1; k < 6; k++) {
            shape(x, c, [u, k * 64 + 52, u + 52, k * 64, u + 52, k * 64 + 20, u, k * 64 + 72]);
            shape(x, a, [u, k * 64 + 84, u + 52, k * 64 + 32, u + 52, k * 64 + 52, u, k * 64 + 104]);
          }
        },
      );
    }
    icon(x, i[0], C, 74, 116, a, c, b);
    name(x, n, 56, S - 56, 172, 66, f, c);
    text(x, s, C, 228, 136, 26, 'imp', a);
  },
  curtain(x, { n, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, S, S);
    for (const u of [84, 170]) rect(x, a2, u, 40, 4, S - 40);
    rect(x, '#b98a5e', 0, 10, S, 14);
    for (let k = 0; k < 6; k++) rect(x, a2, 12 + k * 42, 4, 22, 28);
    disc(x, c, C, 146, 92, 6);
    text(x, n, C, 150, 150, 128, f, c);
    icon(x, i[0], 40, 226, 44, a, c, b);
    icon(x, i[0], 216, 226, 44, a, c, b);
  },
  crest(x, { n, s, i, p, f }) {
    const [b, c, a, a2] = p;
    rect(x, b, 0, 0, S, S);
    clipped(
      x,
      () => x.arc(C, 112, 98, 0, 6.2832),
      () => {
        rect(x, '#8fd0f5', 0, 0, S, S);
        disc(x, '#ffd86b', 178, 66, 26);
        shape(x, '#ffffff', [40, 210, 112, 60, 184, 210]);
        waveLine(x, '#2f8fe0', 150, S, S, 90, 8);
        waveLine(x, a2, 176, S, S, 70, 6, 1);
      },
    );
    disc(x, c, C, 112, 98, 7);
    text(x, n, C, 114, 150, 122, f, '#ffffff', { ow: 14, oc: a2 });
    text(x, s, C, 233, 226, 27, 'lat', c);
  },
};
