// Funicular car: four level compartments like stairs on a sloping frame. +z is the uphill end. grade = rise per metre the steps are made for;
// src/systems/trains.js tilts the car with the track, so the compartments stand level again.
import { M } from '../../core/matids.js';
import {
  C,
  FLAG,
  LAMP,
  TAIL,
  BLINDW,
  pane,
  profile,
  columns,
  body,
  endWall,
  front,
  onFront,
  bogie,
  dip,
  face,
  clamp,
} from './trains.kit.js';

const N = 4,
  STEP = 2.7,
  REAR = (p, flag) => [p[0], p[1], p[2], flag];
/** d: { low: paint below the windows, line, wall, top, roof }, len: length of the car on the slope */
export const funicular = (d, grade, len, base) => (mb, lod) => {
  const tilt = Math.atan(grade),
    pr = profile({ hw: 1.24, y0: 0.5, belt: 1.7, eave: 2.66, roof: 2.98, tilt: 0.03, tuck: 0.02, round: 2.8 }),
    at = (y) => (y < 1.2 ? d.low : y < 1.26 ? d.line : y < 2.36 ? d.wall : d.top),
    h = STEP / 2,
    y = (i) => (i - (N - 1) / 2 + 0.5) * STEP * grade + 0.12;
  const s = {
    pr,
    bands: [
      [1.2, d.low],
      [1.26, d.line],
      [2.36, d.wall],
      [2.8, d.top],
    ],
    win: [[1.32, 2.28]],
    floor: 0.62,
    dtop: 2.42,
    door: d.wall,
    leaf: 1,
    roof: d.roof,
    shoulder: d.top,
    U1: [-1, -0.6, 0.6, 1],
  };
  const f = {
    len: 0.42,
    ys: [pr.y0, 1.2, 1.26, 1.36, 2.32, pr.eave],
    ys1: [pr.y0, 1.26, 2.32, pr.eave],
    U1: s.U1,
    z: (u, v) => 0.42 - 0.2 * u * u - 0.16 * clamp((v - 1.3) / 1.6),
    w: () => 0.95,
    crease: 28,
    crown: d.top,
    cheek: at,
    paint: (u, v) => (v > 1.36 && v < 2.32 && Math.abs(u) < 0.9 ? pane() : at(v)),
  };
  // frame on the wheels, parallel to the rails
  for (const z of [-base / 2, base / 2]) bogie(mb, z, lod, { base: 1.5, r: 0.34, hw: 0.98, top: 0.7 });
  dip(mb, C.under);
  mb.box(-0.72, 0.36, -len / 2 + 0.75, 0.72, 0.56, len / 2 - 0.75, 'xXzZ');
  mb.push().rotateX(tilt);
  mb.setSeed(97); // from here on level: y up, z horizontal
  for (let i = 0; i < N; i++) {
    const z0 = (i - N / 2) * STEP,
      z1 = z0 + STEP,
      m = (z0 + z1) / 2,
      Y = y(i),
      low = z0 * grade + 0.6,
      bot = Y + pr.y0;
    mb.push().translate(0, Y, m);
    s.cols = columns(-h, h, { doors: [-0.72], dw: 0.86, unit: 1.4, pier: 0.16, skip: 0.16 });
    if (!lod) body(mb, s, -h, h, 0);
    else far(mb, s, h, at, d); // the same doors on both sides
    if (i) endWall(mb, s, -h, -1, lod, { bellows: 0, hex: d.top });
    if (i === N - 1) end(mb, s, f, h, lod, LAMP, TAIL, d);
    if (i === 0) {
      mb.push().rotateY(Math.PI);
      end(mb, s, f, h, lod, REAR(LAMP, FLAG.HEAD_R), REAR(TAIL, FLAG.TAIL_R), d);
      mb.pop();
    }
    if (!lod) {
      dip(mb, C.under2);
      mb.box(-0.3, pr.roof - 0.06, -0.35, 0.3, pr.roof + 0.09, 0.45, 'xXYzZ');
    }
    mb.pop();
    // skirt between the sloping frame and the level floor
    dip(mb, d.skirt);
    for (const x of [1.16, -1.16]) {
      const A = [x, low, z0],
        B = [x, z1 * grade + 0.6, z1],
        T = [x, bot, z0];
      if (x > 0) mb.tri(A, T, B);
      else mb.tri(A, B, T);
    }
    if (i === 0) face(mb, [-1.16, low, z0], [1.16, low, z0], [1.16, bot, z0], [-1.16, bot, z0], [0, 0, -1]);
  }
  mb.pop();
};
function end(mb, s, f, h, lod, head, tail, d) {
  const F = front(mb, s, h, f, lod);
  for (const x of [-0.72, 0.72]) {
    onFront(mb, F, x, 1.0, 0.26, 0.16, head, 0.05);
    onFront(mb, F, x, 0.78, 0.2, 0.08, tail, 0.05);
  }
  onFront(mb, F, 0, 2.5, 0.9, 0.16, BLINDW, 0.05);
  if (lod) return;
  onFront(mb, F, 0, 0.92, 0.42, 0.42, d.line, 0.04);
  for (const x of [-0.42, 0.42]) onFront(mb, F, x, 1.84, 0.05, 0.98, s.at?.(2) ?? d.wall, 0.03);
  dip(mb, C.dark);
  mb.box(-0.9, 0.3, h + 0.1, 0.9, 0.5, h + 0.36, 'xXyYZ');
}
/** One compartment from afar: a band of glass between two bands of paint. */
function far(mb, s, h, at, d) {
  const { pr } = s;
  for (const sg of [1, -1])
    for (const [a, b, p] of [
      [pr.y0, 1.3, d.low],
      [1.3, 2.28, pane()],
      [2.28, pr.eave, d.top],
    ]) {
      dip(mb, p);
      const X = (v) => sg * pr.x(v);
      face(mb, [X(a), a, -h], [X(a), a, h], [X(b), b, h], [X(b), b, -h], [sg, 0, 0]);
    }
  s.rows = [pr.y0, 1.3, 2.28, pr.eave];
  dip(mb, d.roof);
  const U = s.U1,
    w = pr.x(pr.eave);
  for (let i = 1; i < U.length; i++) {
    const a = [U[i - 1] * w, pr.top(U[i - 1])],
      b = [U[i] * w, pr.top(U[i])];
    face(mb, [a[0], a[1], -h], [b[0], b[1], -h], [b[0], b[1], h], [a[0], a[1], h], [0, 1, 0]);
  }
}
