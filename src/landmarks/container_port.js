// 东浜集装箱码头 Higashihama Terminal. +z is the quay on the open sea (south-west), -z the island with the main gate.
// The airport link road crosses the pad on a slant in the west: the terminal proper lies east of it, a depot for empty boxes and trailers with an entrance and an exit of its own west of it.
// Quay: eight cranes on rails 30 m apart; the booms over the feeder berth are down, the others are up because the big ship comes and goes beside them.
import { M } from '../../core/matids.js';
import { mixHex } from '../../core/plantkit.js';
import { halo, disc } from '../layers/night.kit.js';
import { C, prepare, block, door, mast, glim, lamp, spark, rail, tubeLight, ladder } from './power_station.js';
import {
  crane,
  rtg,
  straddle,
  reach,
  cont,
  txt,
  bar,
  BOX,
  LINES,
  CW,
  CH,
  L40,
  RTG,
  SEAZ,
  GAUGE,
  YEL,
  DARK,
  PALE,
  WHITE,
} from './container_port-cranes.js';

const PI = Math.PI,
  { max, min, round, hypot, cos, sin } = Math;
const X = 450,
  Z = 165,
  TAN = 0.1932,
  XL = (z) => -314.5 + TAN * (z + 15.5),
  XR = (z) => -344.1 + TAN * (z + 15.5); // borders of the road corridor
const ASPH = 0x9aa1ab,
  YARD = 0xa6abb1,
  QUAY = 0xc3ccd3,
  SLAB = 0xcfd3d3,
  LINE = 0xf8f8f4,
  REEF = [0xe9ecee, 0xdfe3e4, 0xc3d3dc, 0xd5dbd6, 0x9fc0d6],
  ROWS = [85, 54, 23, -8, -39, -70],
  COLS = [
    [-276, 16],
    [-50, 17],
    [188, 17],
  ],
  BASE = 0.04;
const HW = 0.045; // paint above the paving

/** Raised slab with sides. */
const slab = (mb, x0, z0, x1, z1, y, hex, mat = M.CONCRETE) => mb.use(hex, mat).box(x0, 0, z0, x1, y, z1);
/** Paint; markings that cross others take the higher plane. */
const paint = (mb, x0, z0, x1, z1, hex = LINE, y = HW) => mb.use(hex).box(x0, y, z0, x1, y, z1, 'Y');
const dash = (mb, x0, x1, z, step, len, hex) => {
  for (let x = x0; x + len <= x1; x += step) paint(mb, x, z - 0.08, x + len, z + 0.08, hex);
};

/** Paving in bands of one slanted field and the walls round it down below the water. */
function field(mb, xa, xb, bands) {
  bands.forEach(([z0, z1, hex, mat], i) => {
    mb.use(hex, mat).quad([xa(z1), 0, z1], [xb(z1), 0, z1], [xb(z0), 0, z0], [xa(z0), 0, z0]);
    mb.use(0xb9c2ca, M.CONCRETE)
      .quad([xa(z0), -8, z0], [xa(z1), -8, z1], [xa(z1), 0, z1], [xa(z0), 0, z0])
      .quad([xb(z1), -8, z1], [xb(z0), -8, z0], [xb(z0), 0, z0], [xb(z1), 0, z1]);
    if (!i) mb.quad([xb(z0), -8, z0], [xa(z0), -8, z0], [xa(z0), 0, z0], [xb(z0), 0, z0]);
    if (i === bands.length - 1) mb.quad([xa(z1), -8, z1], [xb(z1), -8, z1], [xb(z1), 0, z1], [xa(z1), 0, z1]);
  });
}
/** Truck ramp in front of a gate: from the border of the pad (a to b, the pad on the left) down to height y at distance d outside, where the footway of the street begins. */
function ramp(mb, a, b, d, y) {
  const l = hypot(b[0] - a[0], b[1] - a[1]),
    nx = (-(b[1] - a[1]) / l) * d,
    nz = ((b[0] - a[0]) / l) * d,
    A = [a[0] + nx, y, a[1] + nz],
    B = [b[0] + nx, y, b[1] + nz],
    p = [a[0], 0, a[1]],
    q = [b[0], 0, b[1]],
    lo = (v) => [v[0], -1.6, v[2]];
  mb.use(ASPH, M.ASPHALT).quad(A, B, q, p);
  mb.use(0xb9c2ca, M.CONCRETE).quad(lo(A), lo(B), B, A).quad(lo(B), lo(q), q, B).quad(lo(p), lo(A), A, p);
  return [A, B, q, p];
}
/** Mesh fence with posts through points [x, z]. */
function fence(mb, pts, lod) {
  if (lod > 1) return;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i],
      b = pts[i + 1],
      L = hypot(b[0] - a[0], b[1] - a[1]),
      n = round(L / 6),
      dx = (b[0] - a[0]) / L,
      dz = (b[1] - a[1]) / L;
    if (lod) {
      mb.use(0xb4c3cb);
      bar(mb, [a[0], 1.3, a[1]], [b[0], 1.3, b[1]], 0, 1, 0);
      continue;
    }
    mb.use(C.conc, M.CONCRETE).beam([a[0], 0.14, a[1]], [b[0], 0.14, b[1]], 0.26, 0.4);
    mb.use(0x9db0b8, M.MESH);
    bar(mb, [a[0], 1.28, a[1]], [b[0], 1.28, b[1]], 0, 0.92, 0);
    mb.use(0xc9d6dc).beam([a[0], 2.26, a[1]], [b[0], 2.26, b[1]], 0.08, 0.08, false);
    for (let k = 0; k <= n; k++) {
      const t = k / n,
        x = a[0] + (b[0] - a[0]) * t,
        z = a[1] + (b[1] - a[1]) * t;
      mb.use(0xc9d6dc).beam([x, 0.3, z], [x, 2.4, z], 0.12, 0.12, false);
      if (k < n)
        bar(mb, [x + dz * 0.02, 2.4, z - dx * 0.02], [x + dz * 0.45, 2.8, z - dx * 0.45], dx * 0.03, 0, dz * 0.03);
    }
  }
}
/** Heights of a block, bay by bay; top boxes at most. */
const heights = (r, nx, nz, top, full = 0.7, holes = 0.07) =>
  Array.from({ length: nx }, () => {
    const m = r.chance(holes) ? 0 : max(1, min(top, round(top * r.f(full - 0.32, full + 0.38))));
    return Array.from({ length: nz }, () => max(0, m - (r.chance(0.34) ? r.i(1, 2) : 0)));
  });
/** Containers with their long side along x from the corner (x0, z0): only faces that can be seen. names: share of the long sides with lettering. */
function stacks(mb, lod, r, x0, z0, nx, nz, L, hf, pal = BOX, names = 0.12) {
  if (lod) {
    // bodies of a few bays, their long sides are patchworks of plain colours: the average of the container pattern turns brown far away
    const g = lod > 1 ? 1 : max(1, round((nx * L) / 42)),
      H = [],
      at = (i) => round((nx * i) / g);
    for (let i = 0; i < g; i++) {
      const a = hf.slice(at(i), at(i + 1)).flat();
      H.push(max(0, round(a.reduce((s, v) => s + v, 0) / a.length + 0.2)));
    }
    for (let i = 0; i < g; i++) {
      const t = H[i],
        a = x0 + at(i) * L,
        b = x0 + at(i + 1) * L,
        z1 = z0 + nz * CW,
        y = t * CH + BASE,
        c = () => r.pick(pal),
        cs = [c(), c(), c(), c(), c()];
      if (!t) continue;
      const u = lod > 1 ? 1 : 2,
        w = lod > 1 || t < 2 ? 1 : 2;
      for (let e = 0; e < 2; e++)
        for (let p = 0; p < u; p++)
          for (let q = 0; q < w; q++) {
            const p0 = a + ((b - a) * p) / u,
              p1 = a + ((b - a) * (p + 1)) / u,
              y0 = BASE + round((t * q) / w) * CH,
              y1 = BASE + round((t * (q + 1)) / w) * CH;
            mb.use(mixHex(c(), 0xb8bfc6, 0.12)).box(p0, y0, z0, p1, y1, z1, e ? 'Z' : 'z');
          }
      for (const [o, p, q, u, v] of [
        [H[i - 1] || 0, a, z0, a, z1],
        [H[i + 1] || 0, b, z1, b, z0],
      ])
        if (o < t) {
          const Y = o * CH + BASE;
          mb.use(cs[2]).quad([p, Y, q], [u, Y, v], [u, y, v], [p, y, q]);
        }
      const m = lod > 1 ? 1 : nz > 5 ? 3 : 2;
      for (let k = 0; k < m; k++)
        mb.use(mixHex(cs[2 + k], 0xb8bfc6, lod > 1 ? 0.45 : 0.2), M.CORRUGATED).box(
          a,
          y,
          z0 + (nz * CW * k) / m,
          b,
          y,
          z0 + (nz * CW * (k + 1)) / m,
          'Y',
        );
    }
    return;
  }
  const h = (i, j) => (i < 0 || j < 0 || i >= nx || j >= nz ? 0 : hf[i][j]);
  let last = r.pick(pal);
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++)
      for (let k = 0, n = h(i, j); k < n; k++) {
        if (r.chance(0.6)) last = r.pick(pal);
        const f =
            (h(i, j + 1) <= k ? 'f' : '') +
            (h(i, j - 1) <= k ? 'b' : '') +
            (h(i + 1, j) <= k ? 'r' : '') +
            (h(i - 1, j) <= k ? 'l' : '') +
            (k === n - 1 ? 't' : ''),
          q = r.next();
        if (!f) continue;
        const x = x0 + (i + 0.5) * L,
          z = z0 + (j + 0.5) * CW,
          y = BASE + k * CH;
        cont(mb, x, y, z, L, last, f);
        const nm = LINES[BOX.indexOf(last)];
        if (nm && q < names) {
          if (f.includes('f')) txt(mb, nm, x, y + 0.75, z + CW / 2, 1.05, 0, WHITE);
          if (f.includes('b')) txt(mb, nm, x, y + 0.75, z - CW / 2, 1.05, PI, WHITE);
        }
      }
}
/** Skeleton trailer without tractor, long side along z. */
function chassis(mb, x, z, hex) {
  mb.use(hex);
  for (const e of [-0.5, 0.5]) mb.box(x + e - 0.1, 0.82, z - 6.1, x + e + 0.1, 1.14, z + 6.1);
  for (const e of [-6, -2, 2.4, 6]) mb.box(x - 1.2, 0.86, z + e - 0.13, x + 1.2, 1.1, z + e + 0.13);
  mb.box(x - 0.9, 0, z + 3.6, x + 0.9, 0.8, z + 3.8, 'xXzZ');
  mb.use(0x475368);
  for (const s of [-1, 1]) mb.box(x + s * 0.95 - 0.27, 0.03, z - 5.6, x + s * 0.95 + 0.27, 0.95, z - 2.9);
}

function yard(mb, lod, r, S) {
  const near = !lod,
    { solid, inst, glow } = S;
  ROWS.forEach((zc, k) =>
    COLS.forEach(([x0, nx], c) => {
      const len = nx * L40,
        x1 = x0 + len,
        t = r.fork(`b${k}${c}`),
        kind =
          c === 2 && (k === 3 || k === 4)
            ? 'straddle'
            : k === 3 && c === 1
              ? 'reefer'
              : k === 5 && c === 0
                ? 'empty'
                : 'rtg';
      if (near) txt2(mb, 'ABC'[c] === 'B' ? `${k + 1}-2` : c ? `${k + 1}-3` : `${k + 1}-1`, x0 - 5.5, zc + 9);
      if (kind === 'rtg') {
        const hf = heights(t, nx, 6, 5, 0.68);
        if (near) {
          slab(mb, x0 - 0.5, zc - 11.2, x1 + 0.5, zc + 3.85, BASE, SLAB);
          for (const s of [-1, 1])
            slab(mb, x0 - 14 * (c ? 0.4 : 0.2), zc + s * RTG - 0.75, x1 + 4, zc + s * RTG + 0.75, 0.025, 0xd6d9d8);
          paint(mb, x0, zc + 4.35, x1, zc + 4.5, YEL);
          paint(mb, x0, zc + 10.75, x1, zc + 10.9, YEL);
        }
        stacks(mb, lod, t, x0, zc - 11, nx, 6, L40, hf);
        solid((x0 + x1) / 2, zc - 11 + 3 * CW, len, 6 * CW, 0, 9);
        const m = (k + c) % 2 === 0 || k === 4 ? 1 : 0;
        for (let i = 0; i < m; i++) {
          const x = x0 + len * t.f(0.18, 0.82),
            wg = (k + c) % 4 < 2,
            col = wg ? [0xf0f3ef, 0x3f9a78] : [YEL, 0xe9b23a],
            j = t.i(1, 4),
            busy = t.chance(0.7);
          if (lod > 1 && k % 2) continue;
          mb.push().translate(x, 0, zc);
          rtg(
            mb,
            lod,
            {
              hex: col[0],
              hex2: col[1],
              tz: busy ? -9.8 + CW * j : 6.4,
              ly: 14.6,
              box: busy ? t.pick(BOX) : 0,
              no: 1 + ((k * 3 + c) % 9),
            },
            near && shift(glow, x, zc),
          );
          mb.pop();
          for (const s of [-1, 1]) solid(x, zc + s * RTG, 10.6, 1.6, 0, 19);
          if (near) inst('truck_container', x + 4, zc + 7.6, k & 1 ? PI / 2 : -PI / 2, t);
        }
        if (near && t.chance(0.55))
          inst('truck_container', x0 + len * (m ? 0.04 : 0.6) + 9, zc + 7.6, k & 1 ? PI / 2 : -PI / 2, t);
      } else if (kind === 'empty') {
        if (near) slab(mb, x0 - 0.5, zc - 11.2, x1 + 0.5, zc + 11.2, BASE, SLAB);
        const hf = heights(t, nx, 9, 5, 0.86, 0);
        stacks(mb, lod, t, x0, zc - 11, nx, 9, L40, hf, BOX, 0.2);
        solid((x0 + x1) / 2, zc, len, 22, 0, 13);
      } else if (kind === 'reefer') {
        if (near) slab(mb, x0 - 0.5, zc - 11.2, x1 + 0.5, zc + 9.2, BASE, SLAB);
        for (let i = 0; i < 7; i++) {
          const a = x0 + i * 30;
          for (const e of [0, 14.9])
            stacks(mb, lod ? max(lod, 1) : 0, t, a + e, zc - 11, 1, 8, 12.4, heights(t, 1, 8, 4, 0.9, 0), REEF, 0);
          solid(a + 13.65, zc - 1.24, 27.3, 8 * CW, 0, 10.4);
          rack(mb, lod, a + 12.55, zc - 11, a + 14.75, zc + 8.52, glow);
        }
      } else if (k === 3) {
        // single rows for the straddle carriers, long side along z, over two rows of blocks
        const n = 50,
          over = new Set([6, 19, 33, 44]);
        if (near) slab(mb, x0 - 0.5, -51, x0 + len + 0.5, 1, BASE, SLAB);
        for (let i = 0; i < n; i += lod ? 5 : 1) {
          if (i % 13 === 12) continue;
          const x = x0 + 3 + i * 4.2,
            hf = heights(t, 4, 1, over.has(i) || t.chance(0.7) ? 2 : 3, 0.8, 0.1);
          mb.push()
            .translate(x, 0, -25)
            .rotateY(PI / 2);
          if (lod)
            stacks(
              mb,
              lod,
              t,
              -25,
              -CW * 3.4,
              4,
              7,
              L40,
              Array.from({ length: 4 }, () => Array(7).fill(lod > 1 ? 1 : t.i(1, 2))),
            );
          else stacks(mb, lod, t, -25, -CW / 2, 4, 1, L40, hf, BOX, 0.03);
          mb.pop();
          if (near) {
            solid(x, -25, CW, 50, 0, 6);
            if (over.has(i)) {
              const z = -25 + t.f(-14, 14);
              mb.push().translate(x, 0, z);
              straddle(mb, lod, { hex: i & 1 ? 0x3f78b5 : 0xe8703a, box: i % 3 ? t.pick(BOX) : 0, y: 5.75 });
              mb.pop();
            }
          }
        }
      }
    }),
  );
}
/** Block numbers on the ground, read from the sea side. */
const txt2 = (mb, s, x, z) => {
  mb.push()
    .translate(x, 0, z)
    .rotateX(-PI / 2);
  txt(mb, s, 0, 0, 0, 3.2, 0, LINE);
  mb.pop();
};
/** Glow bucket seen from the frame of a machine that stands at (x, z). */
const shift = (g, x, z) =>
  g
    ? new Proxy(g, {
        get: (o, k) =>
          k === 'v' ? (a, b, c, ...q) => o.v(a + x, b, c + z, ...q) : typeof o[k] === 'function' ? o[k].bind(o) : o[k],
      })
    : null;
/** Rack between two stacks of reefers: gratings, posts, sockets with pilot lamps. */
function rack(mb, lod, x0, z0, x1, z1, glow) {
  const H = 4 * CH;
  if (lod) {
    if (lod < 2) mb.use(0x8fa3b2).box(x0 + 0.1, 0, z0, x1 - 0.1, H, z1, 'YzZ');
    return;
  }
  const xm = (x0 + x1) / 2;
  mb.use(0x8b99a8);
  for (let i = 0; i <= 4; i++) {
    const z = z0 + 0.15 + ((z1 - z0 - 0.3) * i) / 4;
    for (const x of [x0 + 0.15, x1 - 0.15]) mb.cbox(x, BASE, z, 0.18, H + 0.9, 0.18, 'xXYzZ');
  }
  for (let k = 1; k <= 4; k++) {
    mb.use(0xaebbc6).box(x0 + 0.28, k * CH - 0.1, z0 - 0.7, x1 - 0.28, k * CH, z1 + 0.7, 'xXyYzZ');
    for (const z of [z0 - 0.62, z1 + 0.62])
      rail(
        mb,
        [
          [x0 + 0.3, k * CH, z],
          [x1 - 0.3, k * CH, z],
        ],
        YEL,
        1.05,
        3,
        true,
      );
  }
  mb.use(PALE).box(xm - 0.12, BASE, z0 + 0.3, xm + 0.12, H - 0.12, z1 - 0.3, 'xXzZ');
  for (let k = 0; k < 4; k++)
    for (let i = 0; i < 4; i++) {
      const z = z0 + 2.4 + i * 4.88,
        y = k * CH + 1.2;
      for (const s of [-1, 1]) {
        const u = xm + s * 0.12;
        mb.use(C.deep).box(u, y, z - 0.3, u + s * 0.16, y + 0.5, z + 0.3, s > 0 ? 'XYzZ' : 'xYzZ');
        mb.use((i + k * 3) % 5 ? 0x7af0a0 : 0xffb060, M.EMISSIVE, 120).box(
          u,
          y + 0.62,
          z - 0.12,
          u + s * 0.12,
          y + 0.78,
          z + 0.12,
          s > 0 ? 'XYzZ' : 'xYzZ',
        );
      }
    }
  ladder(mb, xm, z1 + 0.72, 0.2, H, 0);
  tubeLight(mb, xm, H + 0.6, z0 + 5, 3, 'z');
  tubeLight(mb, xm, H + 0.6, z1 - 5, 3, 'z');
  mb.use(0x8b99a8);
  for (const z of [z0 + 5, z1 - 5]) mb.cbox(xm, H, z, 0.12, 0.6, 0.12, 'xXzZ');
  if (glow) halo(glow, xm, H + 1, z0 + 5, 2.2, 0xfff0d0, 0.4);
}

/** Yellow edge, fenders, bollards, crane rails, lanes under the cranes, hatch covers. */
function quay(mb, lod, S) {
  const near = !lod,
    xa = XL(Z) + 1.5;
  for (const [a, b] of [
    [XL(Z), X],
    [-X, XR(Z)],
  ])
    mb.use(near ? YEL : 0xd9c57c, M.PLAIN).box(a + 0.2, -1.3, Z - 0.7, b - 0.2, 0.3, Z + 0.38, near ? 'xXyYzZ' : 'YZ');
  if (!near) return;
  for (const z of [SEAZ, SEAZ - GAUGE]) {
    slab(mb, xa + 6, z - 0.7, X - 4, z + 0.7, 0.025, 0x8f98a3);
    mb.use(0x6f7f92).box(xa + 6, 0.025, z - 0.06, X - 4, 0.075, z + 0.06);
    for (const x of [xa + 5.6, X - 3.6]) {
      mb.use(C.red).cbox(x, 0, z, 0.8, 1.3, 1, 'xXYzZ');
      solid0(S, x, z, 0.8, 1);
    }
  }
  for (let x = -268, i = 0; x < X - 4; x += 16, i++) {
    mb.use(0x4c5870);
    for (const y of [-2.7, -1.7])
      mb.push()
        .translate(x, y, Z + 0.3)
        .rotateX(PI / 2)
        .cyl(0, 0, 0, 0.42, 2.1, 8, { cap: false })
        .pop();
    mb.box(x - 1.1, -3.5, Z + 2.4, x + 1.1, -0.9, Z + 2.72, 'xXyYzZ');
    mb.use(YEL).box(x - 1.14, -1.2, Z + 2.36, x + 1.14, -0.7, Z + 2.76, 'xXyYzZ');
    mb.use(0x5f6f86)
      .cyl(x + 8, 0, Z - 2.1, 0.42, 0.42, 10, { r1: 0.27, cap: false })
      .cyl(x + 8, 0.42, Z - 2.1, 0.48, 0.2, 10, { cap: true, capBottom: true });
    if (i % 5 === 2) {
      mb.use(YEL);
      for (const e of [-0.25, 0.25]) mb.box(x + 5 + e - 0.05, -5, Z + 0.4, x + 5 + e + 0.05, 0.9, Z + 0.52, 'xXYzZ');
      for (let y = -4.4; y < 0.6; y += 0.5) mb.box(x + 4.8, y, Z + 0.43, x + 5.2, y + 0.06, Z + 0.49, 'yYZ');
    }
  }
  for (let x = -432; x < XR(Z) - 6; x += 18)
    mb.use(0x5f6f86)
      .cyl(x, 0, Z - 2.1, 0.42, 0.42, 10, { r1: 0.27, cap: false })
      .cyl(x, 0.42, Z - 2.1, 0.48, 0.2, 10, { cap: true, capBottom: true });
  for (const z of [134.5, 157]) paint(mb, xa + 8, z - 0.12, X - 8, z + 0.12, YEL);
  for (const z of [139, 143.5, 148, 152.5]) dash(mb, xa + 8, X - 8, z, 16, 9, LINE);
  [136.7, 141.2, 145.7, 150.2, 154.7].forEach((z, i) => {
    for (const x of [-150, 30, 230, 420]) {
      mb.push()
        .translate(x, 0, z)
        .rotateX(-PI / 2);
      txt(mb, i < 3 ? '>' : String(i + 1), 0, -1.1, 0, 2.2, 0, LINE);
      mb.pop();
    }
  });
  for (const [x, n, c] of [
    [-14, 3, 0x7f9a94],
    [28, 2, 0xc98468],
    [48, 4, 0x7f9a94],
    [92, 2, 0xc98468],
  ]) {
    for (let i = 0; i < n; i++)
      mb.use(mixHex(c, WHITE, 0.08 * (i & 1)), M.METAL_PANEL).box(
        x - 6 + i * 0.12,
        0.12 + i * 0.66,
        114 + i * 0.08,
        x + 6 - i * 0.1,
        0.66 + i * 0.66,
        122 - i * 0.12,
        'xXyYzZ',
      );
    mb.use(DARK)
      .cbox(x - 4, 0, 118, 0.4, 0.12, 7, 'xXzZ')
      .cbox(x + 4, 0, 118, 0.4, 0.12, 7, 'xXzZ');
    S.solid(x, 118, 12, 8, 0, 2.8);
  }
  for (const x of [-60, 140, 330]) {
    mb.use(YEL)
      .box(x - 6, 0.5, 116.6, x + 6, 0.9, 117, 'xXyYzZ')
      .box(x - 6, 0.5, 118.9, x + 6, 0.9, 119.3, 'xXyYzZ');
    for (const e of [-5.4, 0, 5.4]) mb.box(x + e - 0.25, 0.3, 116.3, x + e + 0.25, 0.86, 119.6, 'xXyYzZ');
    mb.use(DARK)
      .cbox(x - 5, 0, 118, 0.5, 0.3, 4, 'xXzZ')
      .cbox(x + 5, 0, 118, 0.5, 0.3, 4, 'xXzZ');
    S.solid(x, 118, 12, 4, 0, 0.9);
  } // spare spreaders
}
const solid0 = (S, x, z, w, d) => S.solid(x, z, w, d, 0, 1.3);
const CRANES = [
  { x: -232, hex: 0x7fa79f, truss: 1, up: 78, gy: 27, boom: 34, apex: 46, portal: 11, diag: 'X', tz: -14 },
  { x: -178, hex: 0x7fa79f, truss: 1, up: 78, gy: 27, boom: 34, apex: 46, portal: 11, diag: 'X', tz: -17 },
  { x: -92, hex: C.red, boomHex: C.red, band: C.bandW, up: 81, diag: 'V', tz: -15 },
  { x: 4, hex: C.red, band: C.bandW, up: 0, diag: 'V', tz: 20, ly: 23.5, box: BOX[1] },
  { x: 62, hex: 0x4f86bd, boomHex: 0x6fa3d6, up: 0, diag: 'N', portal: 14, tz: -12.5, ly: 9, box: BOX[0], apex: 58.5 },
  { x: 176, hex: C.red, band: C.bandW, up: 81, diag: 'V', tz: -12 },
  { x: 238, hex: 0x4f86bd, boomHex: 0x6fa3d6, up: 80, diag: 'N', portal: 14, tz: -17, apex: 58.5 },
  { x: 300, hex: 0xf0f2ee, boomHex: C.red, stay: C.red, house: 0xdfe6ea, up: 81, diag: 'X', tz: -14, portal: 13.5 },
];

/** Gates, offices, control tower, workshop, freight station, parking, fences, masts. */
function land(mb, lod, r, S) {
  const near = !lod,
    { solid, inst, glow } = S,
    B = (x0, z0, x1, z1, h, o) => {
      block(mb, x0, z0, x1, z1, 0, h, { lod, ...o });
      solid((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0, h);
    };
  // offices with the control tower
  B(318, -152, 366, -136, 15, { hex: 0xf1eee6, fac: M.WIN_RIBBON, bay: 3.4, fh: 3.75, roof: 0xa9c4d8 });
  const tx = 354,
    tz = -144,
    T = 40;
  mb.facadeBox(
    tx - 4.5,
    tz - 4.5,
    tx + 4.5,
    tz + 4.5,
    lod > 1 ? 0 : 15.05,
    T,
    { f: M.WIN_SMALL, b: M.WIN_SMALL, l: M.WIN_SMALL, r: M.WIN_SMALL },
    3,
    4,
    WHITE,
  );
  if (lod < 2) {
    const seg = lod ? 6 : 12;
    mb.use(C.deep).cyl(tx, T - 0.6, tz, 5.6, 1.6, seg, { r1: 7, capBottom: true });
    mb.use(0x8fc4e6, lod ? M.PLAIN : M.GLASS).cyl(tx, T + 1, tz, 6.6, 3.6, seg, { r1: 7.6, cap: false });
    mb.use(WHITE)
      .cyl(tx, T + 4.6, tz, 8.3, 0.7, seg, { capBottom: true })
      .cyl(tx, T + 5.3, tz, 3.2, 1.6, seg);
    if (near) {
      mb.use(0xb9c5cf).cyl(tx, T + 6.9, tz, 0.16, 8, 6, { r1: 0.06, cap: false });
      mb.use(PALE)
        .cbox(tx + 2, T + 6.9, tz, 0.2, 1.6, 0.2)
        .cbox(tx + 2, T + 8.5, tz, 3.2, 0.4, 0.3, 'xXyYzZ');
      spark(mb, tx, T + 14.9, tz, 0.45, 0xff4b3a, false);
      rail(
        mb,
        Array.from({ length: 13 }, (_, i) => [tx + cos((i * PI) / 6) * 8, T + 5.3, tz + sin((i * PI) / 6) * 8]),
        C.steel,
        1.05,
        5,
        true,
      );
      mb.use(0xffe9b8, M.EMISSIVE, 30).cyl(tx, T + 1.1, tz, 4.6, 3.2, 12, { cap: false });
    }
  }
  if (near) {
    txt(mb, '东浜', 332, 10.8, -136, 2.8, 0, C.deep);
    txt(mb, 'HIGASHIHAMA TERMINAL', 342, 11.6, -152, 2, PI, C.deep);
    mb.use(PALE).box(326, 3.4, -136, 336, 3.7, -132.6, 'xXyYZ');
    for (const x of [326.6, 335.4]) mb.use(C.steel).cbox(x, 0, -133, 0.24, 3.4, 0.24, 'xXzZ');
    mb.facade(327.5, -135.92, 334.5, -135.92, 0.02, 3.1, M.STORE_GLASS, 2.3, 3.1, 0xb5d8f2);
    for (const [x, z] of [
      [322, -146],
      [330, -147],
      [338, -145],
    ])
      mb.use(0xc3ced6, M.METAL_PANEL).cbox(x, 15.02, z, 3, 1.6, 2.4);
    slab(mb, 316, -134, 368, -130.6, 0.14, 0xd9d7d0, M.PAVING);
    for (let i = 0; i <= 18; i++) paint(mb, 319 + i * 2.6 - 0.06, -128, 319 + i * 2.6 + 0.06, -123);
    for (let i = 0; i < 18; i++)
      if (r.chance(0.62))
        inst(
          r.pick(['car_kei', 'car_compact', 'car_sedan', 'car_wagon', 'car_suv', 'van_delivery']),
          320.3 + i * 2.6,
          -125.5,
          r.chance(0.5) ? 0 : PI,
          r,
        );
  }
  // main gate: five lanes in, three out, islands with booths, roof
  const gx = (i) => 385 + i * 4.6;
  if (lod < 2) {
    mb.use(WHITE, M.METAL_PANEL).box(382, 6.4, -135, 424.8, 7.8, -121, 'xXyYzZ');
    mb.use(C.deep).box(381.7, 7.8, -135.3, 425.1, 8.1, -120.7, near ? 'xXyYzZ' : 'Y');
  }
  if (near) {
    txt(mb, 'HIGASHIHAMA TERMINAL', 403.4, 6.65, -135, 0.95, PI, C.deep);
    txt(mb, 'HIGASHIHAMA TERMINAL', 403.4, 6.65, -121, 0.95, 0, C.deep);
    for (let i = 0; i <= 8; i++) {
      const x = gx(i) - 0.6;
      slab(mb, x - 0.6, -137, x + 0.6, -119, 0.16, YEL);
      for (const z of [-133, -123]) mb.use(C.steel).cbox(x, 0.16, z, 0.36, 6.24, 0.36, 'xXzZ');
      if (i && i < 8) {
        mb.use(PALE, M.PLAIN).box(x - 0.5, 0.16, -130, x + 0.5, 1.1, -126.6, 'xXzZ');
        mb.use(0x9fd0e8, M.GLASS).box(x - 0.5, 1.1, -130, x + 0.5, 2.3, -126.6, 'xXzZ');
        mb.use(PALE).box(x - 0.58, 2.3, -130.2, x + 0.58, 2.7, -126.4, 'xXyYzZ');
      }
      solid(x, -128, 1.2, 18, 0, 6);
    }
    for (let i = 0; i < 8; i++) {
      const x = gx(i) + 1.7,
        go = i > 2,
        s = go ? -1 : 1,
        z = go ? -135 : -121,
        on = i !== 5;
      mb.use(DARK).box(x - 0.7, 5.2, z + s * 0.1, x + 0.7, 6.3, z + s * 0.4, 'xXyYzZ');
      const f = z + s * 0.44;
      mb.use(on ? 0x5fe08c : 0xff6a55, M.EMISSIVE, 130).box(x - 0.45, 5.4, f, x + 0.45, 6.1, f, s > 0 ? 'Z' : 'z');
      mb.use(i % 3 ? C.red : 0xf6f4ee).box(
        x - 1.5,
        1.02,
        go ? -124 : -132,
        x + 1.6,
        1.14,
        go ? -123.9 : -131.9,
        'xXyYzZ',
      );
      tubeLight(mb, x, 6.16, -128, 6, 'z');
      if (glow) halo(glow, x, 6, -128, 2.6, 0xfff0d0, 0.4);
    }
    for (const [x, z, y] of [
      [gx(0) + 1.7, -112, PI],
      [gx(4) + 1.7, -148, 0],
      [gx(6) + 1.7, -127, 0],
      [gx(6) + 1.7, -148, 0],
    ])
      inst('truck_container', x, z, y, r);
    mb.use(0xb9c5cf);
    for (const x of [391.5, 414.5]) mb.cbox(x, 0, -158, 0.5, 7.6, 0.5, 'xXzZ');
    mb.box(391.2, 7, -158.35, 414.8, 7.7, -157.65, 'xXyYzZ');
    for (let i = 0; i < 6; i++) mb.use(DARK).cbox(394 + i * 3.6, 6.5, -158, 0.5, 0.5, 0.7, 'xXyzZ');
    solid(391.5, -158, 0.5, 0.5, 0, 7);
    solid(414.5, -158, 0.5, 0.5, 0, 7);
    paint(mb, 402.9, -156, 403.1, -139);
    for (const x of [397.2, 408.8]) paint(mb, x - 0.08, -156, x + 0.08, -139);
  }
  // truck park
  if (near)
    for (const [z, y] of [
      [-151, 0],
      [-113.2, PI],
    ])
      for (let i = 0; i <= 24; i++) {
        const x = 196 + i * 4.6;
        paint(mb, x - 0.07, z - 8.7, x + 0.07, z + 8.7);
        if (i < 24 && r.chance(0.6))
          inst(
            r.pick(['truck_container', 'truck_container', 'truck_container', 'truck_trailer', 'truck_tanker']),
            x + 2.3,
            z,
            y,
            r,
          );
      }
  // workshop, fuel station
  B(66, -158, 150, -124, 14, { hex: 0xdde6ec, fac: M.METAL_PANEL, roof: 0x8fb59a });
  if (lod < 2)
    for (let i = 0; i < 3; i++)
      mb.use(0xa9cbe4, M.PLAIN).box(74 + i * 26, 14, -154, 88 + i * 26, 16, -128, near ? 'xXYzZ' : 'xXY');
  for (let i = 0; near && i < 6; i++) {
    const x = 74 + i * 13.6;
    door(mb, x, 0.02, -124, 9.4, 11, 0, i & 1 ? 0x8fb4cf : 0xe0a867);
    txt(mb, String(i + 1), x + 6.2, 8, -124, 1.6, 0, C.deep);
  }
  if (near) {
    txt(mb, '东浜', 58 + 25, 11.6 - 0.2, -158, 2, PI, C.deep);
    for (const [x, h, b] of [
      [82, 0xe8703a, 0],
      [102, 0x3f78b5, 0],
      [128, 0xe8703a, 0],
    ]) {
      mb.push().translate(x, 0, -112);
      straddle(mb, 0, { hex: h, box: b });
      mb.pop();
      solid(x, -112, 5, 10, 0, 12);
    }
  }
  if (lod < 2) {
    mb.use(WHITE).box(158, 5.4, -150, 186, 6.3, -138, 'xXyYzZ');
    mb.use(C.red).box(157.8, 5.7, -150.2, 186.2, 6, -137.8, near ? 'xXyYzZ' : 'zZ');
  }
  if (near)
    for (const x of [163, 172, 181]) {
      mb.use(C.steel).cbox(x, 0, -144, 0.5, 5.4, 0.5, 'xXzZ');
      slab(mb, x - 0.8, -148, x + 0.8, -140, 0.16, SLAB);
      for (const z of [-146.4, -141.6])
        mb.use(PALE).cbox(x, 0.16, z, 0.8, 1.7, 1.1).use(C.red).cbox(x, 1.86, z, 0.86, 0.3, 1.16);
      solid(x, -144, 1.6, 8, 0, 5);
      tubeLight(mb, x + 3, 5.18, -144, 3, 'z');
    }
  // container freight station with docks on the yard side
  B(-112, -158, 36, -122, 11.5, { hex: 0xe9ecee, fac: M.CORRUGATED, roof: 0x9fb4c4 });
  mb.use(C.deep).box(-112.2, 9, -122, 36.2, 10.4, -121.8, near ? 'xXyYZ' : 'Z');
  if (near) {
    txt(mb, 'HIGASHIHAMA TERMINAL', -38, 9.2, -121.8, 1, 0, WHITE);
    mb.use(C.conc, M.CONCRETE).box(-108, 0, -122, 10, 1.2, -120.6, 'xXYZ');
    for (let i = 0; i < 20; i++) {
      const x = -105 + i * 5.9;
      door(mb, x, 1.22, -122, 3, 3.6, 0, 0x8fb4cf);
      mb.use(0x475368);
      for (const s of [-1, 1]) mb.box(x + s * 1.1 - 0.15, 0.4, -120.6, x + s * 1.1 + 0.15, 1.1, -120.38, 'xXYyZ');
      if (r.chance(0.55)) inst(r.pick(['truck_container', 'truck_trailer', 'truck_wing']), x, -111.6, 0, r);
      paint(mb, x - 2.95 - 0.06, -120, x - 2.95 + 0.06, -103);
    }
    mb.facade(14, -121.95, 34, -121.95, 0.02, 8, M.WIN_RIBBON, 3.3, 4, 0xf1eee6);
    for (let i = 0; i < 9; i++)
      mb.use(0xd8e8f2, M.PLAIN).box(-104 + i * 15.4, 11.52, -150, -98 + i * 15.4, 11.85, -130, 'xXYzZ');
  }
  // empties with reach stackers, substation
  for (const z of [-158, -119]) {
    stacks(mb, lod, r.fork('e' + z), -300, z, 10, 6, L40, heights(r, 10, 6, 5, 0.85, 0), BOX, 0.2);
    solid(-237.5, z + 3 * CW, 125, 6 * CW, 0, 13);
  }
  for (const [x, z, a, c, y] of [
    [-270, -133.5, PI, BOX[2], 8.2],
    [-212, -128.5, 0, 0, 5],
  ]) {
    mb.push().translate(x, 0, z).rotateY(a);
    reach(mb, lod, { hex: a ? 0xe8703a : YEL, box: c, y });
    mb.pop();
    solid(x, z, 4.6, 10, 0, 4);
  }
  B(-160, -158, -140, -148, 5, { hex: 0xe9dcc6, fac: M.WIN_INDUSTRIAL, bay: 5, fh: 5 });
  if (near) {
    for (let i = 0; i < 3; i++) {
      const x = -156 + i * 7;
      mb.use(C.concD, M.CONCRETE).box(x - 2, 0, -142, x + 2, 0.5, -137);
      mb.use(0xa9c0b4, M.METAL_PANEL).box(x - 1.5, 0.5, -141, x + 1.5, 3.3, -138, 'xXYzZ');
      mb.use(C.steel)
        .box(x - 1.9, 0.9, -140.7, x - 1.5, 2.9, -138.3, 'xYyzZ')
        .box(x + 1.5, 0.9, -140.7, x + 1.9, 2.9, -138.3, 'XYyzZ');
      for (const e of [-0.9, 0, 0.9]) mb.use(0xc98468).cyl(x + e, 3.3, -139.5, 0.14, 1.1, 6);
      solid(x, -139.5, 4, 5, 0, 3.3);
    }
  }
  // depot west of the link road
  const w1 = r.fork('w');
  for (const z of [106, 141]) {
    stacks(mb, lod, w1, -428, z, 7, 6, L40, heights(w1, 7, 6, 5, 0.8, 0.05), BOX, 0.16);
    solid(-428 + 43.75, z + 3 * CW, 87.5, 6 * CW, 0, 13);
  }
  for (const z of [-75, -106]) {
    stacks(mb, lod, w1, -424, z, 8, 6, 6.25, heights(w1, 8, 6, 3, 0.7, 0.1), BOX, 0);
    solid(-399, z + 3 * CW, 50, 6 * CW, 0, 8);
  }
  mb.push().translate(-392, 0, 128).rotateY(0);
  reach(mb, lod, { hex: 0xe8703a, box: BOX[3], y: 6 });
  mb.pop();
  solid(-392, 128, 4.6, 10, 0, 4);
  B(-424, 48, -394, 62, 10.5, { hex: 0xf2e8da, fac: M.WIN_PUNCHED, bay: 3.2, fh: 3.5, roof: 0xb9745e });
  B(-424, -42, -372, -24, 8.5, { hex: 0xcfdce8, fac: M.METAL_PANEL, roof: 0x7fa3c0 });
  if (near) {
    txt(mb, '东浜', -409, 7.6, 62, 2, 0, C.deep);
    door(mb, -409, 0.02, 62, 3, 2.8, 0, 0x9fd0e8, M.STORE_GLASS);
    for (const z of [-42, -24])
      for (const x of [-414, -398, -382]) door(mb, x, 0.02, z, 5, 5.6, z > -30 ? 0 : PI, 0xe0a867);
    for (let i = 0; i <= 16; i++) {
      const x = -388 + i * 2.7;
      paint(mb, x - 0.06, 50, x + 0.06, 55);
      if (i < 16 && r.chance(0.6))
        inst(r.pick(['car_kei', 'car_compact', 'car_wagon', 'car_minivan', 'truck_kei']), x + 1.35, 52.5, 0, r);
    }
    for (const z of [-4, 24])
      for (let i = 0; i < 21; i++) {
        const x = -422 + i * 3.4;
        if (r.chance(0.16)) continue;
        chassis(mb, x, z, [0x6f8396, 0xc9543f, 0x3f78b5][(i >> 2) % 3]);
        if (r.chance(0.22)) {
          mb.push()
            .translate(x, 0, z)
            .rotateY(PI / 2);
          cont(mb, 0, 1.16, 0, 12.1, r.pick(BOX), 'fblrtu');
          mb.pop();
        }
        solid(x, z, 2.5, 12.4, 0, 1.2);
      }
    for (let i = 0; i < 9; i++) {
      const x = -422 + i * 4.6;
      paint(mb, x - 0.07, -137, x + 0.07, -119);
      if (i < 8 && r.chance(0.6)) inst(r.pick(['truck_container', 'truck_trailer']), x + 2.3, -128, 0, r);
    }
    for (const [z, y] of [
      [84, 1],
      [112, 1],
    ]) {
      mb.use(PALE).box(-444, 0.16, z - 1.4, -440, 2.7, z + 1.4 - 0.4 * y, 'xXzZ');
      slab(mb, -447, z - 1.8, -437, z + 1.4, 0.16, YEL);
      mb.use(0x9fd0e8, M.GLASS).box(-444.05, 1.2, z - 1.1, -439.95, 2.2, z + 0.7, 'xX');
      mb.use(C.deep).box(-444.4, 2.7, z - 1.8, -439.6, 3, z + 1.4, 'xXyYzZ');
      solid(-442, z - 0.2, 10, 3.2, 0, 3);
    }
  }
  // fences leave the gates free; the sea side stays open
  const e = 1.2;
  fence(
    mb,
    [
      [XL(Z) + e, Z - 1.2],
      [XL(-Z + e) + e, -Z + e],
      [394.6, -Z + e],
    ],
    lod,
  );
  fence(
    mb,
    [
      [411.6, -Z + e],
      [X - e, -Z + e],
      [X - e, Z - 1.2],
    ],
    lod,
  );
  fence(
    mb,
    [
      [-X + e, 92.6],
      [-X + e, 104.8],
    ],
    lod,
  );
  fence(
    mb,
    [
      [-X + e, 119.4],
      [-X + e, Z - 1.2],
    ],
    lod,
  );
  fence(
    mb,
    [
      [-X + e, 75.6],
      [-X + e, -Z + e],
      [XR(-Z + e) - e, -Z + e],
      [XR(Z) - e, Z - 1.2],
    ],
    lod,
  );
}
const MASTS = [
  [-288, 106.8],
  [-163, 100.6],
  [-63, 100.6],
  [56, 100.6],
  [175, 100.6],
  [300, 100.6],
  [441, 106],
  [-63, 8],
  [175, 8],
  [441, 0],
  [-63, -89],
  [56, -89],
  [175, -89],
  [300, -89],
  [441, -86],
  [-180, -89],
  [-120, -134],
  [192, -132],
  [374, -100],
  [-431, 98],
  [-431, -14],
  [-431, -82],
  [-431, 160],
];
function lights(mb, lod, S) {
  MASTS.forEach(([x, z], i) => {
    if (lod > 1) return;
    if (lod) {
      mb.use(0xb4c0ca).cyl(x, 0, z, 0.45, 35, 3, { r1: 0.25, cap: false });
      mast(mb, x, z, 34.6, 1, 0);
      return;
    }
    mb.use(YEL).cbox(x, 0, z, 2.2, 0.5, 2.2);
    mast(mb, x, z, 35, 0, 0.5);
    S.solid(x, z, 2.2, 2.2, 0, 35);
    if (!S.glow) return;
    halo(S.glow, x, 34.4, z, 9, 0xffeec8, 0.85);
    const p = Array.from({ length: 16 }, (_, k) => [x + cos((k / 8) * PI) * 34, z + sin((k / 8) * PI) * 34]).map(
      ([a, b]) => {
        const c = max(-Z + 0.5, min(Z - 0.9, b));
        return [
          max(
            a < XR(c) && x < -340 ? -X + 0.5 : x < -340 ? -X + 0.5 : XL(c) + 0.5,
            min(x < -340 ? XR(c) - 0.5 : X - 0.5, a),
          ),
          c,
        ];
      },
    );
    disc(
      S.glow,
      p,
      p.slice(1, -1).map((_, k) => [0, k + 1, k + 2]),
      0.2 + (i % 5) * 0.03,
      x,
      z,
      36,
      0xffe6b4,
      0.55,
    );
  });
  if (!lod)
    for (const [x, z, a] of [
      [322, -156, 0],
      [362, -121, PI],
      [-390, 70, 0],
      [-352, 70, 0],
      [380, -141, PI / 2],
    ]) {
      lamp(mb, x, z, 8, a, 0);
      S.solid(x, z, 0.5, 0.5, 0, 8);
    }
}

export default {
  build(mb, lod, rng, { out, landmark }) {
    prepare(mb);
    const near = !lod,
      Y = landmark?.y ?? 3.65,
      glow = near ? out.mesh('glow') : null;
    const S = {
      glow,
      solid: (x, z, w, d, y0, y1, yaw = 0) => {
        if (near) out.block({ x, z, yaw, w, d, y0, y1 });
      },
      inst: (id, x, z, yaw, r) => {
        if (near) out.inst(id, x, 0, z, yaw, 1, r.i(0, 9999));
      },
    };
    field(mb, XL, () => X, [
      [-Z, -100, ASPH, M.ASPHALT],
      [-100, 101.6, YARD, M.ASPHALT],
      [101.6, Z, QUAY, M.CONCRETE],
    ]);
    field(mb, () => -X, XR, [
      [-Z, 101.6, YARD, M.ASPHALT],
      [101.6, Z, QUAY, M.CONCRETE],
    ]);
    if (near) {
      // ramps at the gates: the streets round the pad lie 3.32 m above the sea, their footways 3.47 m
      const y = 3.495 - Y;
      for (const w of [
        ramp(mb, [411.6, -Z], [394.6, -Z], 2.85, y),
        ramp(mb, [-X, 76.4], [-X, 91.8], 2.5, y),
        ramp(mb, [-X, 105.6], [-X, 118.6], 3.5, 3.29 - Y),
      ])
        out.walk(w);
      for (const z of [-96, 107]) {
        dash(mb, XL(z) + 14, 402, z, 12, 6, LINE);
      }
      for (const z of [102.2, 111.8]) paint(mb, XL(z) + 12, z - 0.08, 434, z + 0.08);
      for (const x of [-436.5]) for (let z = -136; z < 70; z += 12) paint(mb, x - 0.08, z, x + 0.08, z + 6);
      for (let z = -88; z < 98; z += 12) paint(mb, 420, z, 420.16, z + 6);
      // the pad is closed to the public: slices with a point as short side carry walkers in walk mode but are no footway for the crowd
      const W = (...p) => out.walk(p.map(([x, z]) => [x, 0, z]));
      W([X, Z - 0.1], [X, Z], [XL(Z), Z], [XL(-Z), -Z]);
      W([XL(-Z), -Z], [XL(-Z) + 0.1, -Z], [X, -Z], [X, Z]);
      W([-X, -Z], [-X + 0.1, -Z], [XR(Z), Z], [-X, Z]);
      W([XR(Z), Z], [XR(Z) - 0.1, Z], [-X, -Z], [XR(-Z), -Z]);
    }
    quay(mb, lod, S);
    CRANES.forEach((c, i) => {
      mb.push().translate(c.x, 0, SEAZ);
      crane(mb, lod, { ...c, no: i + 1 }, near && shift(glow, c.x, SEAZ));
      mb.pop();
      for (const s of [-9, 9]) for (const z of [SEAZ, SEAZ - GAUGE]) S.solid(c.x + s, z, 7, 1.2, 0, 13);
      S.solid(c.x + 7, SEAZ - GAUGE - 3.8, 3.8, 6, 0, 27);
    });
    yard(mb, lod, rng.fork('yard'), S);
    land(mb, lod, rng.fork('land'), S);
    lights(mb, lod, S);
    if (near) {
      const r = rng.fork('road');
      for (const [x, z, s] of [
        [-205, 136.7, 1],
        [-130, 141.2, 1],
        [-40, 136.7, 1],
        [-20, 141.2, 1],
        [36, 141.2, 1],
        [118, 136.7, 1],
        [150, 145.7, 1],
        [225, 141.2, 1],
        [310, 136.7, 1],
        [330, 150.2, -1],
        [215, 154.7, -1],
        [104, 150.2, -1],
        [-60, 154.7, -1],
        [-150, 150.2, -1],
        [-120, 104.6, 1],
        [40, 104.6, 1],
        [250, 104.6, 1],
        [150, 109.4, -1],
        [-30, 109.4, -1],
        [340, 109.4, -1],
        [80, -98.4, 1],
        [-20, -93.6, -1],
        [260, -93.6, -1],
      ])
        S.inst('truck_container', x, z, (s * PI) / 2, r);
      for (const [x, z, a] of [
        [417.8, 40, PI],
        [422.4, -30, 0],
        [422.4, 70, 0],
        [417.8, -70, PI],
      ])
        S.inst('truck_container', x, z, a, r);
      for (const [x, z] of [
        [10, 159],
        [-2, 157.9],
        [70, 158.4],
        [56, 128],
        [330, -133.6],
        [331.5, -133.2],
        [-396, 65],
        [96, -118],
      ])
        S.inst('person_worker', x, z, r.f(0, 6), r);
      for (const [x, z, a] of [
        [-60, -101, 0.4],
        [20, -100, 2],
        [110, -119, 1],
        [-380, -20, 0.2],
      ])
        S.inst('forklift', x, z, a, r);
    }
  },
};
