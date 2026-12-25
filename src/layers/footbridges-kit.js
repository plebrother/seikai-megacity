// Tools of the footbridge layer: bars swept along sections, walls along the outline of a deck, stairs, railings, texts.
import { M } from '../../core/matids.js';
import { cell, canWrite, wordIndex } from '../../core/roadsignatlas.js';
import { print, panel, letters } from '../props/signs3d.js';
import { flights, insetRing } from './footbridges-geom.js';

export const mix = (a, b, t) => {
  let o = 0;
  for (const s of [16, 8, 0]) o |= Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return o;
};
/** Runs fn with the origin at (x,y,z), local +z along the unit vector (dx,dz) and +x to the left of it. */
export function on(mb, x, y, z, dx, dz, fn) {
  mb.push().translate(x, y, z).rotateY(Math.atan2(dx, dz));
  fn();
  mb.pop();
}
/** Sections along local z: [[z, y]...] with +x to the left. */
export const line = (P) => P.map(([z, y]) => ({ x: 0, y, z, lx: 1, lz: 0 }));
/** Bar swept along sections { x, y, z, lx, lz (unit vector to the left) }: from x0 to x1 (left positive), lo to hi above the section height. faces: t b l r, s = start cap, e = end cap. */
export function bar(mb, S, x0, x1, lo, hi, faces = 'tblrse') {
  const P = (q, x, y) => [q.x + q.lx * x, q.y + y, q.z + q.lz * x],
    n = S.length;
  for (let i = 1; i < n; i++) {
    const a = S[i - 1],
      b = S[i];
    if (faces.includes('t')) mb.quad(P(a, x0, hi), P(b, x0, hi), P(b, x1, hi), P(a, x1, hi));
    if (faces.includes('b')) mb.quad(P(a, x1, lo), P(b, x1, lo), P(b, x0, lo), P(a, x0, lo));
    if (faces.includes('l')) mb.quad(P(b, x1, lo), P(a, x1, lo), P(a, x1, hi), P(b, x1, hi));
    if (faces.includes('r')) mb.quad(P(a, x0, lo), P(b, x0, lo), P(b, x0, hi), P(a, x0, hi));
  }
  if (faces.includes('s')) {
    const a = S[0];
    mb.quad(P(a, x1, lo), P(a, x0, lo), P(a, x0, hi), P(a, x1, hi));
  }
  if (faces.includes('e')) {
    const a = S[n - 1];
    mb.quad(P(a, x0, lo), P(a, x1, lo), P(a, x1, hi), P(a, x0, hi));
  }
}
/** Two-sided sheet standing on the sections at lateral place x. */
export function sheet(mb, S, x, lo, hi) {
  bar(mb, S, x, x, lo, hi, 'lr');
}
export const rod = (mb, x, y0, y1, z, r = 0.014, seg = 3) => mb.cyl(x, y0, z, r, y1 - y0, seg, { cap: false });
/** Even places between a and b at most `step` apart (both ends included). */
export const steps = (a, b, step) => {
  const n = Math.max(1, Math.ceil((b - a) / step - 0.01));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
};

/** Solid pieces of an outline between its gates: cb(point at t for offset d, t0, t1, length, cut at start, cut at end). */
export function pieces(ring, G, cb) {
  const O = new Map(),
    at = (d) => {
      let r = O.get(d);
      if (!r) O.set(d, (r = insetRing(ring, d)));
      return r;
    },
    n = ring.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      l = Math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]),
      P = (t, d) => {
        const a = at(d)[i],
          b = at(d)[j];
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      };
    let s = 0;
    const cuts = [...(G?.[i] || []), [1, 1]];
    for (const [a, b] of cuts) {
      if ((a - s) * l > 0.06) cb(P, s, a, l, s > 0, a < 1, i);
      s = Math.max(s, b);
    }
  }
}
/** Wall along an outline between the offsets d0 (outside) and d1 (inside). faces: o i t b, e = ends at the gates. */
export function ringWall(mb, ring, G, d0, d1, y0, y1, faces = 'oite') {
  pieces(ring, G, (P, a, b, l, ca, cb) => {
    const v = (t, d, y) => {
      const q = P(t, d);
      return [q[0], y, q[1]];
    };
    if (faces.includes('o')) mb.quad(v(b, d0, y0), v(a, d0, y0), v(a, d0, y1), v(b, d0, y1));
    if (faces.includes('i')) mb.quad(v(a, d1, y0), v(b, d1, y0), v(b, d1, y1), v(a, d1, y1));
    if (faces.includes('t')) mb.quad(v(a, d0, y1), v(a, d1, y1), v(b, d1, y1), v(b, d0, y1));
    if (faces.includes('b')) mb.quad(v(b, d0, y0), v(b, d1, y0), v(a, d1, y0), v(a, d0, y0));
    if (faces.includes('e')) {
      if (ca) mb.quad(v(a, d0, y0), v(a, d1, y0), v(a, d1, y1), v(a, d0, y1));
      if (cb) mb.quad(v(b, d1, y0), v(b, d0, y0), v(b, d0, y1), v(b, d1, y1));
    }
  });
}
/** Railing on an outline. L: look { rail, hex, top, wood }. */
export function ringRail(mb, ring, G, y, L, lod, h = 1.15) {
  const kind = L.rail;
  if (kind === 'solid' || kind === 'tiled') {
    mb.use(L.wall, L.wallMat);
    ringWall(mb, ring, G, 0.03, 0.17, y - 0.02, y + h - 0.08, 'oie');
    mb.use(L.cap, M.CONCRETE);
    ringWall(mb, ring, G, 0, 0.2, y + h - 0.08, y + h, lod ? 'oite' : 'oitbe');
    if (lod === 0 && kind === 'tiled') {
      mb.use(L.top, M.PLAIN);
      ringWall(mb, ring, G, 0.07, 0.12, y + h + 0.12, y + h + 0.17, 'oitbe');
      posts(mb, ring, G, 0.095, 1.6, y + h, y + h + 0.12, 0.022, 5);
    }
    return;
  }
  if (kind === 'glass') {
    mb.use(L.hex, M.PLAIN);
    ringWall(mb, ring, G, 0.05, 0.13, y + h - 0.07, y + h, 'oitbe');
    mb.use(L.glass, M.GLASS);
    ringWall(mb, ring, G, 0.08, 0.1, y + 0.1, y + h - 0.1, 'oite');
    if (!lod) {
      mb.use(L.hex, M.PLAIN);
      ringWall(mb, ring, G, 0.04, 0.14, y - 0.01, y + 0.08, 'oite');
      posts(mb, ring, G, 0.09, 1.5, y, y + h - 0.05, 0.03, 4);
    }
    return;
  }
  if (lod) {
    mb.use(L.hex, M.MESH);
    ringWall(mb, ring, G, 0.1, 0.1, y + 0.08, y + h - 0.06, 'oi');
    mb.use(L.hex, M.PLAIN);
    ringWall(mb, ring, G, 0.05, 0.15, y + h - 0.07, y + h, 'oitb');
    ringWall(mb, ring, G, 0.07, 0.13, y - 0.01, y + 0.1, 'oit');
    return;
  }
  if (kind === 'wood') {
    mb.use(L.hex, M.WOOD);
    for (const [a, b, d0, d1] of [
      [h - 0.12, h, 0.03, 0.17],
      [0.66, 0.74, 0.06, 0.14],
      [0.2, 0.3, 0.06, 0.14],
    ])
      ringWall(mb, ring, G, d0, d1, y + a, y + b, 'oitbe');
    posts(mb, ring, G, 0.1, 1.5, y, y + h - 0.12, 0.055, 6);
    pieces(ring, G, (P, a, b) => {
      for (const t of [a, b]) {
        const e = 0.09 * Math.sign(b - a),
          q = P(t === a ? Math.min(b, a + e * 0.5) : t, 0.1);
        mb.use(L.hex, M.PLAIN).cyl(q[0], y - 0.05, q[1], 0.1, h + 0.2, 8, { cap: false });
        mb.use(0x3f4b45, M.PLAIN)
          .cyl(q[0], y + h + 0.15, q[1], 0.115, 0.12, 8, { cap: true, capBottom: true })
          .sphere(q[0], y + h + 0.36, q[1], 0.1, 8, 5);
      }
    });
    return;
  }
  mb.use(L.hex, M.PLAIN);
  ringWall(mb, ring, G, 0.05, 0.13, y + h - 0.06, y + h, 'oitbe');
  ringWall(mb, ring, G, 0.07, 0.11, y + 0.1, y + 0.15, 'oitb');
  ringWall(mb, ring, G, 0.04, 0.14, y - 0.01, y + 0.06, 'oite');
  posts(mb, ring, G, 0.09, 2, y, y + h - 0.05, 0.034, 4);
  posts(mb, ring, G, 0.09, L.bars || 0.19, y + 0.12, y + h - 0.05, 0.013, 3);
  if (L.hand) {
    mb.use(L.top, M.PLAIN);
    ringWall(mb, ring, G, 0.18, 0.225, y + 0.78, y + 0.825, 'oitbe');
  }
}
export function posts(mb, ring, G, d, step, y0, y1, r, seg) {
  pieces(ring, G, (P, a, b, l) => {
    const e = 0.05 / l;
    for (const t of steps(a + e, b - e, step / l)) {
      const q = P(t, d);
      rod(mb, q[0], y0, y1, q[1], r, seg);
    }
  });
}

/** Broken line of a stair measured from its top: [[z, y]...] through the start and end of every flight. */
export const slopeOf = (F) => [[0, 0], ...F.parts.map((p) => [p[2], -p[3]])];
const yOn = (P, z) => {
  for (let i = 1; i < P.length; i++)
    if (z <= P[i][0] || i === P.length - 1) {
      const [a, b] = [P[i - 1], P[i]],
        t = b[0] - a[0] > 1e-6 ? (z - a[0]) / (b[0] - a[0]) : 1;
      return a[1] + (b[1] - a[1]) * t;
    }
  return 0;
};
/** Treads and risers between x0 and x1, looking down from the top at the origin. */
export function treads(mb, F, x0, x1, hex, mat, edge) {
  for (const [z0, y0, z1, y1, m] of F.parts) {
    if (!m) {
      mb.use(hex, mat).box(x0, -y0, z0, x1, -y0, z1, 'Y');
      continue;
    }
    for (let i = 0; i < m; i++) {
      const z = z0 + i * 0.3,
        y = -(y0 + i * F.r),
        g = i || z0 ? 0 : 0.03; // the first riser stands 3 cm before the side of the deck
      mb.use(mix(hex, 0x7b8794, 0.18), M.PLAIN).box(x0, y - F.r, z + g, x1, y, z + g, 'Z');
      if (g) mb.use(hex, mat).box(x0, y, 0, x1, y, g, 'Y');
      if (i < m - 1) {
        mb.use(edge, M.PLAIN).box(x0, y - F.r, z + 0.25, x1, y - F.r, z + 0.3, 'Y');
        mb.use(hex, mat).box(x0, y - F.r, z + g, x1, y - F.r, z + 0.25, 'Y');
      }
    }
  }
}
/** Side railing of a stair or ramp along [[z, y]...] at lateral place x (thickness inwards). lift: how far the steps rise above the line. */
export function sideRail(mb, P, x, L, lod, lift = 0.2, h = 1.1) {
  const S = line(P),
    H = h + 0.1,
    sx = Math.sign(x) || 1,
    a = x - sx * 0.09,
    [x0, x1] = [Math.min(x, a), Math.max(x, a)],
    c = (x0 + x1) / 2,
    kind = L.rail;
  if (kind === 'solid' || kind === 'tiled') {
    mb.use(L.wall, L.wallMat);
    bar(mb, S, Math.min(x, x - sx * 0.13), Math.max(x, x - sx * 0.13), lift - 0.02, H - 0.08, 'lrse');
    mb.use(L.cap, M.CONCRETE);
    bar(mb, S, Math.min(x + sx * 0.03, x - sx * 0.16), Math.max(x + sx * 0.03, x - sx * 0.16), H - 0.08, H, 'tblrse');
    if (!lod) {
      mb.use(L.top, M.PLAIN);
      const g = x - sx * 0.22;
      bar(mb, S, g - 0.022, g + 0.022, 0.86, 0.905);
    }
    return;
  }
  mb.use(L.hex, kind === 'wood' ? M.WOOD : M.PLAIN);
  bar(mb, S, x0, x1, H - 0.07, H, lod ? 'tblr' : 'tblrse');
  if (lod) {
    mb.use(kind === 'glass' ? L.glass : L.hex, kind === 'glass' ? M.GLASS : M.MESH);
    sheet(mb, S, c, lift, H - 0.07);
    return;
  }
  const z1 = P[P.length - 1][0],
    put = (step, r, seg) => {
      for (const z of steps(0.05, z1 - 0.05, step))
        rod(mb, c, yOn(P, z) + lift - 0.05, yOn(P, z) + H - 0.05, z, r, seg);
    };
  if (kind === 'glass') {
    put(1.5, 0.03, 4);
    mb.use(L.glass, M.GLASS);
    sheet(mb, S, c, lift + 0.06, H - 0.1);
  } else if (kind === 'wood') {
    bar(mb, S, c - 0.03, c + 0.03, 0.6, 0.68, 'tblrse');
    put(1.5, 0.05, 6);
  } else {
    bar(mb, S, c - 0.02, c + 0.02, lift + 0.08, lift + 0.12, 'tblr');
    put(2, 0.032, 4);
    put(L.bars || 0.21, 0.012, 3);
  }
  if (kind !== 'wood') {
    mb.use(L.top, M.PLAIN);
    const g = c - sx * 0.1;
    bar(mb, S, g - 0.02, g + 0.02, 0.86, 0.9);
  }
}
/** Free standing stair from the edge of a deck: origin = middle of the top edge, z down the stair. H: height, base: how deep the foot reaches into the ground. */
export function stair(mb, H, w, bits, L, lod, base = 0.45) {
  const F = flights(H),
    P = slopeOf(F),
    S = line(P),
    k = w / 2;
  if (lod === 2) {
    mb.use(L.side, M.PLAIN);
    bar(mb, S, -k, k, -0.3, 0.75, 'tblr');
    return F;
  }
  if (lod === 1) {
    mb.use(L.step, M.PLAIN);
    bar(mb, S, -k + 0.1, k - 0.1, -0.2, 0.09, 'tb');
  } else treads(mb, F, -k + 0.1, k - 0.1, L.step, M.CONCRETE, L.edge);
  mb.use(L.side, L.sideMat);
  if (lod === 0) bar(mb, S, -k + 0.1, k - 0.1, -0.2, 0, 'b');
  for (const s of [-1, 1]) bar(mb, S, s > 0 ? k - 0.1 : -k, s > 0 ? k : 0.1 - k, -0.3, 0.2, lod ? 'tblr' : 'tblre');
  sideRail(mb, P, k - 0.01, L, lod);
  sideRail(mb, P, 0.01 - k, L, lod);
  if (lod === 0 && w > 2.4 && L.rail !== 'wood') {
    mb.use(L.top, M.PLAIN);
    bar(mb, S, -0.02, 0.02, 0.92, 0.96);
    for (const z of steps(0.4, F.run - 0.4, 2)) rod(mb, 0, yOn(P, z) - 0.02, yOn(P, z) + 0.93, z, 0.02, 4);
  }
  if (lod === 0 && bits & 1) {
    const x = w > 2.4 ? 0.5 : 0;
    const Q = [...S, { ...S[S.length - 1], z: F.run + 0.04 }];
    mb.use(0xb9c2c8, M.CONCRETE);
    bar(mb, Q, x - 0.2, x + 0.2, 0.05, 0.2, 'tlre');
    mb.use(0x9aa5ae, M.PLAIN);
    bar(mb, Q, x - 0.05, x + 0.05, 0.15, 0.221, 'tlr');
  } // ramp for pushing a bicycle
  for (const [z0, y0, z1, , m] of F.parts)
    if (!m && H - y0 > 1.7) {
      mb.use(L.side, L.sideMat);
      const zc = (z0 + z1) / 2;
      if (lod === 0 && !L.block)
        mb.cyl(0, -H - 1, zc, 0.13, H - y0 - 0.25 + 1, 10, { cap: false }).box(
          -k + 0.12,
          -y0 - 0.42,
          zc - 0.1,
          k - 0.12,
          -y0 - 0.21,
          zc + 0.1,
          'yzZxX',
        );
      else mb.box(-0.3, -H - 1, zc - 0.14, 0.3, -y0 - 0.21, zc + 0.14, 'xXzZ');
    }
  if (lod === 0) {
    mb.use(0xc6cbd0, M.CONCRETE).box(-k - 0.04, -H - base, F.run - 0.75, k + 0.04, -H + 0.12, F.run - 0.32, 'xXzY');
    mb.use(L.step, M.CONCRETE).box(
      -k - 0.12,
      -H - base,
      F.run - 0.02,
      k + 0.12,
      -H + (bits & 4 ? 0 : 0.028),
      F.run + (bits & 4 ? 1.3 : 0.05),
      'xXYZ',
    );
    if (!(bits & 4))
      mb.use(0xf0ce4a, M.PLAIN).box(-k + 0.1, -H - 0.1, F.run + 0.35, k - 0.1, -H + 0.045, F.run + 0.65, 'xXYzZ');
    else mb.use(0xf0ce4a, M.PLAIN).box(-k + 0.1, -H - 0.1, F.run + 0.35, k - 0.1, -H + 0.025, F.run + 0.65, 'xXYzZ');
  }
  if (bits & 2) {
    const r = L.roof;
    mb.use(r, M.METAL_PANEL);
    bar(mb, S, -k - 0.25, k + 0.25, 2.62, 2.74, 'tblrse');
    if (lod === 0) {
      mb.use(L.hex, M.PLAIN);
      for (const z of steps(0.15, F.run - 0.4, 3))
        for (const s of [-1, 1]) rod(mb, s * (k + 0.06), yOn(P, z) - 0.1, yOn(P, z) + 2.66, z, 0.05, 6);
      mb.use(0xfff1cf, M.EMISSIVE, 90);
      bar(mb, S, -0.07, 0.07, 2.56, 2.6, 'b');
    }
  }
  return F;
}
/** Text on a board facing +z, centred at (cx, cy). Returns its width. back: colour index of the sign atlas (0 blue, 1 green, 2 white, 3 yellow, 4 brown). */
export function textBoard(mb, str, cx, cy, size, z, back = 0) {
  if (!canWrite(str)) return 0;
  const w = [...str].length * size * 1.04 + size * 0.7,
    h = size * 1.5;
  mb.use(0xf4f6f5, M.PLAIN).box(
    cx - w / 2 - 0.05,
    cy - h / 2 - 0.05,
    z - 0.07,
    cx + w / 2 + 0.05,
    cy + h / 2 + 0.05,
    z,
    'xXyYzZ',
  );
  panel(mb, back, cx, cy, w, h, z + 0.022);
  letters(mb, str, cx, cy, size, z + 0.045);
  return w;
}
export function wordBoard(mb, word, cx, cy, w, z) {
  const r = cell.word(wordIndex(word));
  if (!r) return;
  const h = w / 4;
  mb.use(0xf4f6f5, M.PLAIN).box(
    cx - w / 2 - 0.04,
    cy - h / 2 - 0.04,
    z - 0.05,
    cx + w / 2 + 0.04,
    cy + h / 2 + 0.04,
    z,
    'xXyYzZ',
  );
  print(mb, r, cx, cy, w, h, z + 0.022);
}
