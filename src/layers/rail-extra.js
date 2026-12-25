// Line ends with buffer stops, the head building of terminals, exit signs in the street, country stations, playgrounds below viaducts, funiculars.
import { M } from '../../core/matids.js';
import { sweep, frame } from './rail-path.js';
import { C, deckTop, pick } from './rail-track.js';
import { board, nameRow, flight } from './rail-station.js';

const ev = (g, q) => (typeof g === 'function' ? g(q) : g),
  EDGE = 23880; // lines that leave the map have no end
const quad2 = (mb, a, b, c, d) => {
  mb.quad(a, b, c, d);
  mb.quad(d, c, b, a);
};

// ------------------------------------------------------------------------------------------------ ends of lines
/** Buffer stop on a track, facing trains that arrive in direction dir (1 = towards larger arcs). Origin of the frame: rail top. */
export function bufferStop(mb, q, d, dir, floor, lod) {
  frame(mb, q, d, 0, dir > 0 ? Math.PI : 0); // +z looks at the train
  mb.use(0xe8604f, M.PLAIN).box(-1.15, 0.72, -0.12, 1.15, 1.12, 0.12, 'xXyYzZ');
  if (lod) {
    mb.use(0x59657a, M.PLAIN).box(-0.8, floor, -0.35, 0.8, 0.72, -0.05, 'xXzZ');
    mb.pop();
    return;
  }
  mb.use(0xf6f4ee, M.PLAIN);
  for (const x of [-0.92, -0.18, 0.56]) {
    mb.quad([x, 0.72, 0.145], [x + 0.36, 0.72, 0.145], [x + 0.36, 1.12, 0.145], [x, 1.12, 0.145]);
  }
  mb.use(0x59657a, M.PLAIN);
  for (const x of [-0.62, 0.62]) {
    mb.box(x - 0.09, floor, -0.1, x + 0.09, 0.72, 0.08, 'xXzZ');
    mb.beam([x, 0.62, -0.1], [x, floor + 0.1, -1.35], 0.12, 0.14, false);
    mb.push()
      .translate(x, 0.92, 0.12)
      .rotateX(Math.PI / 2);
    mb.cyl(0, 0, 0, 0.17, 0.22, 10);
    mb.pop();
  }
  mb.use(0xff5a48, M.EMISSIVE, 160);
  for (const x of [-0.98, 0.98]) mb.box(x - 0.09, 1.16, -0.07, x + 0.09, 1.34, 0.1, 'xXYzZ');
  mb.use(0xb1a48f, M.WOOD).box(-1.2, -0.09, 0.35, 1.2, 0.2, 0.62, 'xXyYzZ');
  mb.pop();
}
/** True when the line stops at end e of the piece instead of running off the map. */
export function isEnd(P, e) {
  const q = P.at(e ? P.s1 - 0.01 : P.s0);
  return P.pc.nb?.[e] === '' && !P.pc.closedLine && Math.max(Math.abs(q.x), Math.abs(q.z)) < EDGE;
}
/** { e, st, from, to }: end e has a station whose platforms can be joined by a head building between the arcs from and to. */
export function headOf(P, e, kind) {
  if (!isEnd(P, e) || ['tram', 'monorail', 'funicular', 'freight', 'mountain'].includes(kind)) return null;
  const dir = e ? 1 : -1,
    end = e ? P.s1 : P.s0;
  for (const st of P.sta) {
    const a = st.c + (dir * st.len) / 2,
      room = (end - a) * dir;
    if (room > 9 && room < 46 && a > P.s0 - 1 && a < P.s1 + 1)
      return { e, st, dir, a: a + dir * 0.05, b: a + dir * Math.min(room - 0.6, 17), stop: a - dir * 2.2 };
  }
  return null;
}
/** Wall and fence across the tracks where a line ends. */
export function endWall(mb, P, e, wl, wr, elevated, kind, env, lod) {
  const dir = e ? 1 : -1,
    s = e ? P.s1 : P.s0,
    q = P.at(e ? s - 0.02 : s + 0.02),
    a = ev(wl, q),
    b = ev(wr, q),
    dt = deckTop(kind),
    z0 = Math.min(0, -dir * 0.26),
    z1 = Math.max(0, -dir * 0.26);
  frame(mb, q);
  mb.use(C.conc, M.CONCRETE);
  if (elevated) mb.box(-b + 0.26, dt, z0 - dir * 0.03, a - 0.26, 0.95, z1 - dir * 0.03, 'YzZ');
  else {
    let g = -1e9,
      l = 1e9;
    for (const d of [-b, 0, a])
      for (const u of [0.3, 2]) {
        const y = env.h(q.x + q.nx * d + q.hx * dir * u, q.z + q.nz * d + q.hz * dir * u) - q.y;
        g = Math.max(g, y);
        l = Math.min(l, y);
      }
    const top = Math.max(0.15, Math.min(9, g + 0.4));
    mb.box(-b, Math.min(-1.2, l - 0.7), z0, a, top, z1, 'xXYzZ');
    if (lod < 2) {
      mb.use(C.fence, M.MESH);
      quad2(
        mb,
        [-b, top + 0.05, -dir * 0.13],
        [a, top + 0.05, -dir * 0.13],
        [a, top + 1.25, -dir * 0.13],
        [-b, top + 1.25, -dir * 0.13],
      );
    }
  }
  mb.pop();
}
/** Concourse across the end of the tracks: floor at platform height, glazed front with ticket gates towards the platforms, flat roof with a clock. */
export function headHouse(mb, out, P, H, D, st, lat, kind, lod) {
  const m = (H.a + H.b) / 2,
    q = P.at(Math.max(P.s0 + 0.01, Math.min(P.s1 - 0.01, m))),
    a = ev(lat.wl, q) - 0.3,
    b = ev(lat.wr, q) - 0.3,
    hl = Math.abs(H.b - H.a) / 2,
    top = D.top,
    y1 = top + 4.3,
    dt = deckTop(kind),
    f = H.dir;
  if (hl < 4) return;
  frame(mb, q);
  mb.setSeed(D.h & 255);
  mb.use(D.floor, M.PAVING).box(-b, dt, -hl, a, top, hl, 'Y');
  mb.use(D.wall, M.CONCRETE).box(-b, dt, -hl, a, top, hl, 'xXzZ');
  const z0 = f > 0 ? -hl + 3.4 : -hl + 0.12,
    z1 = f > 0 ? hl - 0.12 : hl - 3.4;
  mb.facadeBox(
    -b + 0.12,
    z0,
    a - 0.12,
    z1,
    top,
    y1,
    { f: M.STORE_GLASS, b: M.STORE_GLASS, l: M.WIN_RIBBON, r: M.WIN_RIBBON },
    3.1,
    4.3,
    D.wall,
  );
  mb.use(D.hexRoof, M.ROOF_METAL).box(-b - 0.25, y1, -hl - 0.2, a + 0.25, y1 + 0.45, hl + 0.2, 'xXyYzZ');
  if (lod) {
    mb.pop();
    return;
  }
  for (const x of [-b + 0.5, (a - b) / 2, a - 0.5]) {
    const z = f > 0 ? -hl + 0.4 : hl - 0.4;
    mb.use(D.frameHex, M.PLAIN).box(x - 0.16, top, z - 0.16, x + 0.16, y1, z + 0.16, 'xXzZ');
  }
  mb.push();
  if (f > 0) mb.translate(0, 0, z0).rotateY(Math.PI);
  else mb.translate(0, 0, z1);
  const cx = ((a - b) / 2) * (f > 0 ? -1 : 1); // front towards the platforms
  mb.use(0x2f6fb5, M.PLAIN).box(
    cx - st.name.length / 2 - 1,
    top + 3.0,
    0.03,
    cx + st.name.length / 2 + 1,
    top + 4.1,
    0.16,
    'xXyYZ',
  );
  mb.push().translate(cx, 0, 0.19);
  nameRow(mb, st.name, 0.9, top + 3.55);
  mb.pop();
  mb.pop();
  mb.use(0xc9d4da, M.METAL_PANEL);
  for (let x = -b + 1.6; x < a - 1.2; x += 1.15)
    mb.box(x - 0.11, top, f > 0 ? z0 - 1.9 : z1 + 0.5, x + 0.11, top + 0.98, f > 0 ? z0 - 0.5 : z1 + 1.9);
  mb.pop();
  out.walk([
    P.pt(Math.min(H.a, H.b), -b, top),
    P.pt(Math.max(H.a, H.b), -b, top),
    P.pt(Math.max(H.a, H.b), a, top),
    P.pt(Math.min(H.a, H.b), a, top),
  ]);
}

// ------------------------------------------------------------------------------------------------ exits in the street
/** Slim pylon with the station name at every exit the planner gives. */
export function exitSigns(t, mb, env, color) {
  for (const st of t.meta.stations || []) {
    if (st.kind === 'under' || !st.name || !Array.isArray(st.exits)) continue;
    const home = t.inCell(st.x, st.z),
      inTile = (x, z) => x >= t.ox && x < t.ox + 500 && z >= t.oz && z < t.oz + 500;
    for (const e of st.exits) {
      if (!Number.isFinite(e?.x + e?.z) || !(inTile(e.x, e.z) ? t.inCell(e.x, e.z) : home)) continue;
      const y = env.roadAt(e.x, e.z, 1e9) ?? env.h(e.x, e.z);
      if (env.road(e.x, e.z, -2.4, 1e9)) continue; // in the roadway: no sign
      mb.push()
        .translate(e.x, y, e.z)
        .rotateY(e.yaw || 0);
      mb.use(0xe8ecee, M.METAL_PANEL).box(-0.09, -0.5, -0.09, 0.09, 3.9, 0.09, 'xXYzZ');
      mb.use(0x2f6fb5, M.PLAIN).box(-1.35, 2.75, -0.16, 1.35, 3.55, 0.16, 'xXyYzZ');
      const c = color(st);
      mb.use(c, M.PLAIN).box(-1.35, 2.57, -0.12, 1.35, 2.72, 0.12, 'xXyzZ');
      for (const r of [0, Math.PI]) {
        mb.push().rotateY(r).translate(0, 0, 0.19);
        {
          const two = e.name ? 0.16 : 0;
          nameRow(mb, st.name, Math.min(two ? 0.42 : 0.6, 2.5 / (st.name.length + 1)), 3.15 + two);
          if (two) nameRow(mb, e.name, 0.26, 2.96, '');
        }
        mb.pop();
      }
      mb.pop();
    }
  }
}

// ------------------------------------------------------------------------------------------------ country station
/** Open steel footbridge between two platforms, for small stops: narrow deck, stairs down to both platforms. d0 > d1 = the lateral places of the stairs. */
export function footbridge(mb, out, P, D, Y, q, lod) {
  const L = Y.p.reduce((a, b) => (b.lo > a.lo ? b : a)),
    R = Y.p.reduce((a, b) => (b.lo < a.lo ? b : a));
  if (L === R) return;
  const y0 = 6.55,
    w = 1.7,
    dl = Math.min(L.hi - w - 0.5, L.lo + 3.2),
    dr = Math.max(R.lo + 0.5, R.hi - 3.2 - w),
    hex = pick([0x7fa89a, 0x8fb8dc, 0xb7a58c, 0xc9d2d4], D.h, 12);
  frame(mb, q);
  mb.use(hex, M.METAL_PANEL).box(dr, y0 - 0.5, -1.0, dl + w, y0, 1.0, 'xXyzZ');
  mb.use(0xb9c2c6, M.CONCRETE).box(dr, y0 - 0.5, -1.0, dl + w, y0, 1.0, 'Y');
  if (lod === 0) {
    mb.use(hex, M.PLAIN);
    for (const z of [-0.93, 0.93]) {
      for (const y of [0.55, 1.15])
        mb.box(
          dr + (z > 0 ? w : 0),
          y0 + y - 0.035,
          z - 0.035,
          dl + (z > 0 ? 0 : w),
          y0 + y + 0.035,
          z + 0.035,
          'xXyYzZ',
        );
      for (let x = dr + (z > 0 ? w : 0) + 0.05; x < dl + (z > 0 ? 0 : w); x += 1.3)
        mb.box(x - 0.03, y0, z - 0.03, x + 0.03, y0 + 1.11, z + 0.03, 'xXzZ');
    }
  } else {
    mb.use(hex, M.PLAIN);
    mb.box(dr, y0, -1.0, dl + w, y0 + 1.1, -0.92, 'zZY');
  }
  mb.use(hex, M.PLAIN);
  for (const x of [dr + w + 0.12, dl - 0.12])
    if (Math.abs(x) > 3.6) mb.box(x - 0.1, D.top, -0.72, x + 0.1, y0 - 0.5, -0.52, 'xXzZ');
  for (const x of [dl, dr]) flight(mb, out, P, q, x, w, 1.0, 1, y0, D.top, D, lod);
  mb.pop();
}

// ------------------------------------------------------------------------------------------------ playground below a viaduct
/** Slide, swings, spring animals and a sandpit on the ground at height g0 (world), centre of the bay at q. */
export function playground(mb, q, g0, W, L, k) {
  frame(mb, q, 0, g0 - q.y);
  const s = k & 1 ? 1 : -1,
    z = L / 2 - 1.8,
    c = pick([0xe8604f, 0x3f86c9, 0x4fae78], k),
    c2 = pick([0xf2c33c, 0xf0862b, 0x55b8a6], k, 1);
  mb.use(c2, M.PLAIN);
  for (const x of [-0.45, 0.45])
    for (const v of [-0.4, 0.4])
      mb.box(
        s * (W - 2.2) + x - 0.04,
        0,
        v - z * 0.35 - 0.04,
        s * (W - 2.2) + x + 0.04,
        1.9,
        v - z * 0.35 + 0.04,
        'xXYzZ',
      );
  mb.use(0xf4f4f0, M.PLAIN).box(
    s * (W - 2.2) - 0.5,
    1.15,
    -z * 0.35 - 0.45,
    s * (W - 2.2) + 0.5,
    1.25,
    -z * 0.35 + 0.45,
    'xXyYzZ',
  ); // tower of the slide
  mb.use(c, M.PLAIN);
  {
    const x = s * (W - 2.2),
      a = -z * 0.35 + 0.45,
      b = a + 2.5;
    mb.beam([x, 1.17, a], [x, 0.28, b], 0.7, 0.08);
    for (const o of [-0.35, 0.35]) mb.beam([x + o, 1.3, a], [x + o, 0.4, b], 0.06, 0.26);
  }
  mb.use(c2, M.PLAIN);
  for (let i = 1; i < 5; i++)
    mb.box(
      s * (W - 2.2) - 0.4,
      i * 0.25 - 0.03,
      -z * 0.35 - 0.62,
      s * (W - 2.2) + 0.4,
      i * 0.25 + 0.03,
      -z * 0.35 - 0.56,
      'xXyYzZ',
    );
  {
    const x = -s * (W - 2.0),
      a = -1.6,
      b = 1.6;
    mb.use(c, M.PLAIN);
    for (const v of [a, b]) for (const o of [-0.7, 0.7]) mb.beam([x, 2.2, v], [x + o, 0, v], 0.07, 0.07, false);
    mb.beam([x, 2.2, a - 0.1], [x, 2.2, b + 0.1], 0.08, 0.08);
    for (const v of [-0.75, 0.75]) {
      mb.use(0x8f9aa8, M.PLAIN);
      for (const o of [-0.2, 0.2]) mb.box(x - 0.012, 0.45, v + o - 0.012, x + 0.012, 2.17, v + o + 0.012, 'xXzZ');
      mb.use(0x46536b, M.PLAIN).box(x - 0.12, 0.4, v - 0.24, x + 0.12, 0.45, v + 0.24, 'xXyYzZ');
    }
  }
  mb.use(0xe9dcc0, M.PLAIN).box(-1.1, 0, z - 2.2, 1.1, 0.2, z, 'Y');
  mb.use(c2, M.PLAIN).box(-1.25, 0, z - 2.35, 1.25, 0.32, z - 2.2);
  mb.box(-1.25, 0, z, 1.25, 0.32, z + 0.15);
  mb.box(-1.25, 0, z - 2.2, -1.1, 0.32, z, 'xXY');
  mb.box(1.1, 0, z - 2.2, 1.25, 0.32, z, 'xXY');
  for (const [x, h] of [
    [-0.8, 0xf4b8c8],
    [0.8, 0x9fd0ec],
  ]) {
    mb.use(0x8f9aa8, M.PLAIN);
    mb.cyl(x, 0, -z + 0.6, 0.09, 0.4, 8, { cap: false });
    mb.use(h, M.PLAIN);
    mb.sphere(x, 0.62, -z + 0.6, 0.26, 8, 6, { sy: 0.9 });
    mb.sphere(x, 0.95, -z + 0.9, 0.16, 8, 6);
  }
  mb.pop();
}

// ------------------------------------------------------------------------------------------------ funicular
/** Track of a funicular: slab with sleepers, rails, cable on rollers in the middle and a flight of steps beside it. */
export function funicularTrack(mb, P, a, b, lod, lat) {
  if (lod === 2) return;
  const R = P.run(a, b, lat.step),
    g = P.k.g / 2,
    dt = -0.62,
    lo = lat.o[lat.n - 1],
    hi = lat.o[0],
    pl = (f, c) => (typeof f === 'function' ? (r) => f(r) + c : f + c);
  mb.use(C.slab, M.CONCRETE);
  sweep(mb, R, [
    [pl(lo, -1.05), dt],
    [pl(lo, -1.05), -0.24],
    [pl(hi, 1.05), -0.24],
    [pl(hi, 1.05), dt],
  ]);
  if (P.pc.st === 'G' || P.pc.st === 'U') {
    mb.use(C.gravel, M.GRAVEL);
    sweep(mb, R, [
      [pl(lo, -2.02), dt],
      [pl(lo, -1.05), dt],
    ]);
    sweep(mb, R, [
      [pl(hi, 1.05), dt],
      [pl(hi, 2.02), dt],
    ]);
  }
  if (lod) {
    mb.use(0xa89f98, M.PLAIN);
    for (const o of lat.o)
      sweep(mb, R, [
        [pl(o, -0.7), -0.1],
        [pl(o, 0.7), -0.1],
      ]);
    return;
  }
  for (const o of lat.o) {
    for (const sd of [g, -g]) {
      mb.use(C.steel, M.PLAIN);
      sweep(mb, R, [
        [pl(o, sd - 0.045), 0],
        [pl(o, sd + 0.045), 0],
      ]);
      mb.use(C.rust, M.PLAIN);
      sweep(mb, R, [
        [pl(o, sd - 0.045), -0.24],
        [pl(o, sd - 0.045), 0],
      ]);
      sweep(mb, R, [
        [pl(o, sd + 0.045), 0],
        [pl(o, sd + 0.045), -0.24],
      ]);
    }
    mb.use(0x4f5a6c, M.PLAIN);
    const c = (r) => ev(o, r);
    let p = null;
    for (const r of R) {
      const q = [r.x + r.nx * c(r), r.y - 0.06, r.z + r.nz * c(r)];
      if (p) mb.beam(p, q, 0.05, 0.05, false);
      p = q;
    }
  }
  const n = Math.max(1, Math.round((b - a) / 1.1));
  for (let i = 0; i < n; i++) {
    const q = P.at(a + ((i + 0.5) * (b - a)) / n);
    for (const o of lat.o) {
      frame(mb, q, ev(o, q));
      mb.rotateX(-Math.atan(q.g));
      mb.use(C.sleeper, M.PLAIN).box(-0.82, -0.23, -0.1, 0.82, -0.13, 0.1, 'xXYzZ');
      if (i % 9 === 4) mb.use(0xe8b84a, M.PLAIN).box(-0.16, -0.13, -0.05, 0.16, -0.075, 0.05, 'xXYzZ');
      mb.pop();
    }
  }
}
/** Steps for the staff between track and fence on the left side. */
export function funicularSteps(mb, P, a, b, lat, lod) {
  if (lod) return;
  const n = Math.max(1, Math.round((b - a) / 0.85));
  mb.use(0xd8d8d2, M.CONCRETE);
  for (let i = 0; i < n; i++) {
    const s = a + ((i + 0.5) * (b - a)) / n,
      q = P.at(s),
      d = ev(lat.o[0], q) + 1.12,
      h = Math.abs(q.g) * 0.86;
    frame(mb, q);
    mb.box(d, -0.62, -0.45, d + 0.72, -0.44 + h / 2, 0.45, 'xXYzZ');
    mb.pop();
  }
}
/** Stepped platforms on both sides of a funicular terminus and the station house at the upper end of them. */
export function funicularStation(mb, P, st, a, b, lod, lat, env, D, color) {
  const h = st.len / 2,
    n = Math.max(3, Math.round(st.len / 3.2)),
    l = st.len / n,
    up = Math.sign(P.at(Math.max(P.s0, Math.min(P.s1 - 0.01, st.c))).g || 1),
    w = Math.max(2.2, Math.min(3.4, (st.width || 10) / 2 - 1.9)),
    wood = pick([0xb98a5e, 0xa7775a, 0xc69a6b], D.h, 2);
  for (let i = 0; i < n; i++) {
    const s = st.c - h + (i + 0.5) * l;
    if (s < a || s >= b) continue;
    const q = P.at(s),
      o = ev(lat.o[0], q) + P.k.edge,
      y = P.k.pf;
    frame(mb, q);
    let low = -2;
    for (const d of [o + w, -o - w]) low = Math.min(low, env.h(q.x + q.nx * d, q.z + q.nz * d) - q.y - 1);
    for (const sd of [1, -1]) {
      const x0 = sd > 0 ? o : -o - w,
        x1 = x0 + w;
      mb.use(0xe3ded2, M.CONCRETE).box(x0, low, -l / 2, x1, y, l / 2, 'xXzZ');
      mb.use(D.floor, M.PAVING).box(x0, low, -l / 2, x1, y, l / 2, 'Y');
      if (lod) continue;
      mb.use(0xf0ce4a, M.PLAIN).box(
        sd > 0 ? x0 + 0.1 : x1 - 0.28,
        y,
        -l / 2 + 0.05,
        sd > 0 ? x0 + 0.28 : x1 - 0.1,
        y + 0.02,
        l / 2 - 0.05,
        'Y',
      );
      const xo = sd > 0 ? x1 - 0.1 : x0 + 0.1;
      mb.use(wood, M.PLAIN);
      for (const v of [0.5, 1.02]) mb.box(xo - 0.04, y + v, -l / 2, xo + 0.04, y + v + 0.09, l / 2, 'xXyYzZ');
      for (const z of [-l / 2 + 0.12, 0]) mb.box(xo - 0.05, y, z - 0.05, xo + 0.05, y + 1.2, z + 0.05, 'xXYzZ');
      const g = q.g * l;
      if (Math.abs(g) > 0.35)
        for (let k = 1; k < 4; k++) {
          const zz = up > 0 ? l / 2 - k * 0.3 : -l / 2 + (k - 1) * 0.3;
          mb.use(0xd9d9d4, M.CONCRETE).box(
            sd > 0 ? x0 + 0.9 : x0 + 0.3,
            y,
            zz,
            sd > 0 ? x1 - 0.3 : x1 - 0.9,
            y + (Math.abs(g) * (4 - k)) / 4,
            zz + 0.3,
            up > 0 ? 'xXYz' : 'xXYZ',
          );
        }
    } // small flight up to the next terrace
    if (i % 3 === 1) {
      const yr = y + 3.0 + Math.abs(q.g) * l;
      mb.use(0x8c5f4e, M.ROOF_TILE).box(-o - w - 0.5, yr, -l * 1.42, o + w + 0.5, yr + 0.18, l * 1.42, 'xXyYzZ');
      mb.use(wood, M.WOOD);
      for (const x of [o + w - 0.4, -o - w + 0.4])
        for (const z of [-0.3]) mb.box(x - 0.1, y, z - 0.1, x + 0.1, yr, z + 0.1, 'xXzZ');
      if (!lod)
        for (const sd of [1, -1]) {
          mb.push()
            .translate(sd * (o + w - 0.28), 0, 0)
            .rotateY((-sd * Math.PI) / 2);
          board(mb, st, y + 1.3, 1.7, color);
          mb.pop();
        }
    }
    mb.pop();
  }
}
