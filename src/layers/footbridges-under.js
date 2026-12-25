// Pedestrian underpasses: two stairs in open wells behind the sidewalks, canopies, a tiled passage with murals below the road or railway.
// Local frame: z = u along the road, x = v to the left of it (record in footbridges-geom.js).
import { M } from '../../core/matids.js';
import { Rng, hash01 } from '../../core/rng.js';
import { flights } from './footbridges-geom.js';
import { on, line, bar, rod, steps, treads, slopeOf, textBoard, mix } from './footbridges-kit.js';

const TILE = [0xe6efee, 0xf0ebdc, 0xdfeaf2, 0xefe3dc, 0xe2ecd9],
  BAND = [0x4f9ac0, 0xd98b5a, 0x5ca58a, 0xc8705a, 0x6f8fc8],
  WALLS = [0xdfe2e0, 0xe5ddd0, 0xd2dade, 0xc98a6c],
  pick = (a, h) => a[Math.floor(h * a.length) % a.length],
  UP = 1.08,
  TH = 0.25;

export function underpass(r, lod, out) {
  const mb = out.mesh(),
    h = (k) => hash01(r.sd, k, 73),
    L = {
      tile: pick(TILE, h(1)),
      band: pick(BAND, h(2)),
      wall: pick(WALLS, h(3)),
      frame: pick([0x7f98a8, 0xf0f2f2, 0x6fa39a, 0xb8674f], h(4)),
      roof: h(5) < 0.5 ? 'glass' : 'metal',
      rail: 0xd9dfe3,
    };
  L.brick = L.wall === 0xc98a6c;
  mb.setSeed(r.sd & 255);
  on(mb, r.x, 0, r.z, r.ux, r.uz, () => {
    r.en.forEach((e, i) => well(mb, r, e, L, lod, i));
    if (lod === 0) rooms(mb, r, L);
  });
  if (lod) return;
  const W = (v, y, u) => [r.x + r.ux * u + r.uz * v, y, r.z + r.uz * u - r.ux * v],
    yaw = Math.atan2(r.ux, r.uz),
    solid = (v0, v1, u0, u1, y0, y1) => {
      const p = W((v0 + v1) / 2, 0, (u0 + u1) / 2);
      out.block({ x: p[0], z: p[2], yaw, w: Math.abs(v1 - v0), d: Math.abs(u1 - u0), y0, y1 });
    };
  for (const [u0, v0, u1, v1] of r.rm) out.walk([W(v0, r.f, u0), W(v1, r.f, u0), W(v1, r.f, u1), W(v0, r.f, u1)]);
  const lamps = [];
  for (const [u0, u1, a, b, y, vp] of r.en) {
    const d = Math.sign(u1 - u0),
      [v0, v1] = [Math.min(a, b), Math.max(a, b)],
      top = y + 0.08,
      F = flights(top - r.f);
    for (const [z0, y0, z1, y1, m] of F.parts)
      if (z1 - z0 > 0.05) {
        const s = m ? F.r / 2 : 0;
        out.walk([
          W(v0, top - y0 - s, u1 - d * z0),
          W(v0, top - y1 + s, u1 - d * z1),
          W(v1, top - y1 + s, u1 - d * z1),
          W(v1, top - y0 - s, u1 - d * z0),
        ]);
      }
    out.walk([
      W(Math.min(v0 - 0.4, vp), top, u1),
      W(Math.max(v1 + 0.4, vp), top, u1),
      W(Math.max(v1 + 0.4, vp), top, u1 + d * 1.7),
      W(Math.min(v0 - 0.4, vp), top, u1 + d * 1.7),
    ]);
    solid(v0 - TH, v0, u0 - d * TH, u1, r.f, y + UP);
    solid(v1, v1 + TH, u0 - d * TH, u1, r.f, y + UP);
    solid(v0, v1, u0 - d * TH, u0, r.ce, y + UP);
    const p = W((v0 + v1) / 2, y + 2.5, u1 - d * 0.8);
    lamps.push(...p.map((v) => +v.toFixed(2)));
  }
  out.extra('lamps', { d: lamps });
}
/** Stair well with parapets, coping, handrails, canopy and sign. */
function well(mb, r, [u0, u1, a, b, y, vp], L, lod, idx) {
  const d = Math.sign(u1 - u0),
    v0 = Math.min(a, b),
    v1 = Math.max(a, b),
    top = y + 0.08,
    run = Math.abs(u1 - u0),
    w = v1 - v0,
    k = w / 2,
    H = top - r.f,
    F = flights(H),
    P = slopeOf(F),
    S = line(P),
    low = y - 1.1;
  mb.push().translate((v0 + v1) / 2, 0, u1);
  if (d > 0) mb.rotateY(Math.PI); // now z runs down the stair, its top edge is z = 0
  const px = d > 0 ? -1 : 1,
    near = (vp - (v0 + v1) / 2) * px,
    box = (x0, y0, z0, x1, y1, z1, f) => mb.box(x0, y0, z0, x1, y1, z1, f),
    e = run + TH,
    co = L.brick ? M.BRICK : M.CONCRETE;
  if (lod === 2) {
    mb.use(L.wall, M.PLAIN);
    for (const s of [-1, 1]) box(s > 0 ? k : -k - TH, low, 0, s > 0 ? k + TH : -k, y + UP, e, 'xXYzZ');
    mb.use(0xb8c8d2, M.PLAIN);
    box(-k - 0.4, y + 2.7, -0.9, k + 0.4, y + 2.95, run + 0.3, 'xXyYzZ');
    mb.pop();
    return;
  }
  mb.use(L.wall, co);
  for (const s of [-1, 1]) {
    const x0 = s > 0 ? k : -k - TH,
      x1 = s > 0 ? k + TH : -k;
    box(x0, low, 0, x1, y + UP, e, s > 0 ? 'XzZ' : 'xzZ');
  }
  box(-k, r.ce, run, k, y + UP, e, 'zZ'); // outside of the walls and the wall above the passage
  mb.use(L.tile, M.TILE_SMALL);
  for (const s of [-1, 1])
    for (const [z0, y0, z1, y1] of F.parts) {
      if (z1 - z0 < 0.05) continue;
      const q = [
          [z0, top - y0 - F.r - 0.12],
          [z1, top - y1 - 0.12],
        ],
        x = s * k,
        A = [x, q[0][1], z0],
        B = [x, q[1][1], z1],
        C = [x, y + UP, z1],
        D = [x, y + UP, z0];
      s > 0 ? mb.quad(A, B, C, D) : mb.quad(B, A, D, C);
    }
  mb.use(0xeceeea, M.CONCRETE);
  for (const s of [-1, 1])
    box(
      s > 0 ? k - 0.04 : -k - TH - 0.04,
      y + UP,
      -0.05,
      s > 0 ? k + TH + 0.04 : -k + 0.04,
      y + UP + 0.09,
      e + 0.04,
      'xXyYzZ',
    );
  box(-k + 0.04, y + UP, run - 0.04, k - 0.04, y + UP + 0.085, e + 0.035, 'yYzZ');
  if (lod) {
    mb.use(0xc9ced2, M.PLAIN);
    bar(
      mb,
      S.map((q) => ({ ...q, y: q.y + top })),
      -k,
      k,
      0,
      0,
      't',
    );
  } else {
    mb.push().translate(0, top, 0);
    treads(mb, F, -k, k, 0xcfd3d4, M.CONCRETE, 0xe7c95a);
    mb.use(L.rail, M.PLAIN);
    for (const x of [-k + 0.1, 0, k - 0.1]) {
      bar(mb, S, x - 0.022, x + 0.022, 0.88, 0.925);
      for (const z of steps(0.4, run - 0.3, 2)) {
        let v = 0;
        for (let i = 1; i < P.length; i++)
          if (z <= P[i][0]) {
            const [p, q] = [P[i - 1], P[i]];
            v = p[1] + (q[1] - p[1]) * ((z - p[0]) / (q[0] - p[0] || 1));
            break;
          }
        rod(mb, x, v - 0.05, v + 0.89, z, 0.02, 4);
      }
    }
    mb.pop();
  }
  // threshold with a paved way to the sidewalk
  const n0 = Math.min(-k - 0.4, near),
    n1 = Math.max(k + 0.4, near);
  mb.use(0xd3d5d2, M.PAVING).box(n0, y - 0.8, -1.7, n1, top, 0, 'xXYz');
  mb.box(-k, top - 0.2, 0, k, top - 0.19, 0.005, '');
  if (!lod) mb.use(0xf0ce4a, M.PLAIN).box(-k + 0.1, top - 0.1, -0.7, k - 0.1, top + 0.022, -0.35, 'xXYzZ');
  // canopy
  const h0 = y + 2.62,
    z0 = -0.9,
    z1 = run + 0.2,
    X = k + TH / 2;
  mb.use(L.frame, M.PLAIN);
  for (const z of steps(0.15, run, lod ? 9 : 2.9))
    for (const s of [-1, 1]) rod(mb, s * X, y + UP + 0.05, h0 + 0.02, z, 0.055, lod ? 4 : 8);
  for (const s of [-1, 1]) box(s * X - 0.06, h0 - 0.02, z0, s * X + 0.06, h0 + 0.12, z1, 'xXyzZ');
  const N = lod ? 4 : 10,
    arc = Array.from({ length: N + 1 }, (_, i) => {
      const f = (i / N) * 2 - 1;
      return [f * (X + 0.32), h0 + 0.13 + (L.roof === 'glass' ? 0.5 : 0.26) * (1 - f * f)];
    });
  mb.use(
    L.roof === 'glass' ? 0xa9d3e8 : mix(L.frame, 0xffffff, 0.35),
    L.roof === 'glass' ? M.GLASS_ROOF : M.ROOF_METAL,
  );
  for (let i = 1; i <= N; i++) {
    const [p, q] = [arc[i - 1], arc[i]];
    mb.quad([p[0], p[1], z1], [q[0], q[1], z1], [q[0], q[1], z0], [p[0], p[1], z0]);
    mb.quad([p[0], p[1] - 0.05, z0], [q[0], q[1] - 0.05, z0], [q[0], q[1] - 0.05, z1], [p[0], p[1] - 0.05, z1]);
  }
  mb.use(L.frame, M.PLAIN);
  for (let i = 1; i <= N; i++) {
    const [p, q] = [arc[i - 1], arc[i]];
    for (const [z, f] of [
      [z1, 1],
      [z0, -1],
    ]) {
      const A = [p[0], p[1] - 0.12, z + f * 0.03],
        B = [q[0], q[1] - 0.12, z + f * 0.03],
        C = [q[0], q[1] + 0.03, z + f * 0.03],
        D = [p[0], p[1] + 0.03, z + f * 0.03];
      f > 0 ? mb.quad(A, B, C, D) : mb.quad(B, A, D, C);
      f > 0
        ? mb.quad([B[0], B[1], z], [A[0], A[1], z], [D[0], D[1], z], [C[0], C[1], z])
        : mb.quad([A[0], A[1], z], [B[0], B[1], z], [C[0], C[1], z], [D[0], D[1], z]);
    }
  }
  if (lod) {
    mb.pop();
    return;
  }
  for (const z of steps(0.15, run, 2.9)) box(-X + 0.06, h0 + 0.02, z - 0.04, X - 0.06, h0 + 0.1, z + 0.04, 'yYzZ');
  mb.use(0xfff1cf, M.EMISSIVE, 110);
  for (const z of steps(1, run - 1, 3.2)) box(-0.45, h0 - 0.06, z - 0.08, 0.45, h0 + 0.0, z + 0.08, 'xXyYzZ');
  mb.push()
    .translate(0, 0, z0 - 0.06)
    .rotateY(Math.PI);
  if (r.nm) textBoard(mb, r.nm, 0, h0 - 0.2, 0.42, 0.08, idx ? 0 : 1);
  mb.pop();
  mb.use(0x4f8fd0, M.PLAIN);
  box(X - 0.28, y + 1.45, -0.22, X + 0.28, y + 2.0, -0.17, 'xXyYzZ');
  mb.use(0xf6f7f5, M.PLAIN);
  for (let i = 0; i < 4; i++)
    box(X - 0.2 + i * 0.09, y + 1.52, -0.245, X - 0.12 + i * 0.09, y + 1.6 + i * 0.09, -0.22, 'xXyYz');
  mb.use(L.frame, M.PLAIN);
  rod(mb, X, y - 0.5, y + 2.02, -0.14, 0.03, 6);
  mb.pop();
}
/** Floor, ceiling and walls of the passage: union of the rooms on the grid of their borders. */
function rooms(mb, r, L) {
  const R = r.rm.map(([a, b, c, d]) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]),
    uq = (i) =>
      [...new Set(R.flatMap((q) => [q[i], q[i + 2]]))]
        .sort((a, b) => a - b)
        .filter((v, k, l) => !k || v - l[k - 1] > 1e-3),
    U = uq(0),
    V = uq(1),
    inside = (u, v) => R.some((q) => u > q[0] && u < q[2] && v > q[1] && v < q[3]),
    at = (i, j) =>
      i >= 0 && j >= 0 && i < U.length - 1 && j < V.length - 1 && inside((U[i] + U[i + 1]) / 2, (V[j] + V[j + 1]) / 2),
    rng = new Rng(r.sd + 5),
    { f, ce } = r,
    W = [];
  for (let i = 0; i < U.length - 1; i++)
    for (let j = 0; j < V.length - 1; j++) {
      if (!at(i, j)) continue;
      const [u0, u1, v0, v1] = [U[i], U[i + 1], V[j], V[j + 1]];
      mb.use(0xc9c2b6, M.PAVING).box(v0, f, u0, v1, f, u1, 'Y');
      mb.use(0xe9ecec, M.EMISSIVE, 70).box(v0, ce, u0, v1, ce, u1, 'y');
      if (!at(i, j - 1)) W.push([v0, u1, v0, u0]);
      if (!at(i, j + 1)) W.push([v1, u0, v1, u1]);
      if (!at(i - 1, j)) W.push([v0, u0, v1, u0]);
      if (!at(i + 1, j)) W.push([v1, u1, v0, u1]);
    } // walls with the room on the right side of the way
  const glow = (hex) => mb.use(mix(hex, 0x8a8f94, 0.2), M.EMISSIVE, 215);
  for (let [x0, z0, x1, z1] of W) {
    const gate = r.en.find(
      ([u0, , a, b]) =>
        Math.abs(z0 - u0) < 0.02 &&
        Math.abs(z1 - u0) < 0.02 &&
        Math.min(x0, x1) > Math.min(a, b) - 0.02 &&
        Math.max(x0, x1) < Math.max(a, b) + 0.02,
    );
    if (gate) continue;
    const l = Math.hypot(x1 - x0, z1 - z0);
    if (l < 0.05) continue;
    mb.push()
      .translate(x0, 0, z0)
      .rotateY(Math.atan2(z0 - z1, x1 - x0)); // x along the wall, +z into the room
    glow(L.tile);
    mb.box(0, f, 0, l, ce, 0, 'Z');
    glow(L.band);
    mb.box(0.0, f + 0.02, 0.02, l, f + 0.18, 0.02, 'Z');
    mb.box(0, ce - 0.42, 0.02, l, ce - 0.3, 0.02, 'Z');
    mb.use(0xcfd8dc, M.PLAIN);
    if (l > 3) mb.box(0.3, f + 0.85, 0.07, l - 0.3, f + 0.9, 0.11, 'xXyYzZ');
    if (l > 7) mural(mb, rng, 1, l - 1, f + 1.0, ce - 0.5, L, glow);
    mb.pop();
  }
  mb.use(0xfff6dc, M.EMISSIVE, 255);
  const [q] = R,
    c = (q[0] + q[2]) / 2;
  for (const v of steps(q[1] + 1.2, q[3] - 1.2, 3.6))
    mb.box(v - 0.6, ce - 0.09, c - 0.1, v + 0.6, ce, c + 0.1, 'xXyzZ');
  for (const [u0, v0, u1, v1] of R.slice(1))
    if (u1 - u0 > 6)
      for (const u of steps(u0 + 1.2, u1 - 1.2, 3.6))
        if (Math.abs(u - c) > 1.4)
          mb.box((v0 + v1) / 2 - 0.1, ce - 0.09, u - 0.6, (v0 + v1) / 2 + 0.1, ce, u + 0.6, 'xXyzZ');
}
/** Tile picture: hills or waves, sun, birds, fish, trees, houses in a frame. Every layer lies 2 cm in front of the last. */
function mural(mb, rng, x0, x1, y0, y1, L, glow) {
  const kind = rng.i(0, 2),
    h = y1 - y0,
    disc = (x, y, rad, z, n = 14) => {
      const p = Array.from({ length: n }, (_, i) => [
        x + Math.cos((i / n) * 6.2832) * rad,
        y + Math.sin((i / n) * 6.2832) * rad,
        z,
      ]);
      for (let i = 1; i < n - 1; i++) mb.tri(p[0], p[i], p[i + 1]);
    };
  glow(0xf4f3ec);
  mb.box(x0 - 0.08, y0 - 0.08, 0.02, x1 + 0.08, y1 + 0.08, 0.02, 'Z');
  glow([0xbfe0f2, 0xf6dcc0, 0x7fc0e0][kind]);
  mb.box(x0, y0, 0.042, x1, y1, 0.042, 'Z');
  glow(kind === 2 ? 0xe6f6fb : 0xf08a5a);
  disc(x0 + (x1 - x0) * rng.f(0.2, 0.8), y1 - h * 0.3, h * 0.17, 0.064, 18);
  const ridge = (base, amp, z, hex, k, ph) => {
    glow(hex);
    const n = Math.ceil((x1 - x0) / 0.5),
      Y = (x) => y0 + h * (base + amp * Math.sin(x * k + ph) + amp * 0.5 * Math.sin(x * k * 2.3 + ph * 2));
    for (let i = 0; i < n; i++) {
      const a = x0 + ((x1 - x0) * i) / n,
        b = x0 + ((x1 - x0) * (i + 1)) / n;
      mb.quad([a, y0, z], [b, y0, z], [b, Y(b), z], [a, Y(a), z]);
    }
    return Y;
  };
  const pal = [
    [0x7fb7d8, 0x8cc7a0, 0x5fa57a],
    [0xe0a184, 0xc97f7a, 0x8f6f92],
    [0x4a9fd0, 0x2f82bd, 0x1f6aa5],
  ][kind];
  ridge(0.52, 0.1, 0.086, pal[0], 0.7, rng.f(0, 6));
  const Y = ridge(0.34, 0.08, 0.108, pal[1], 1.1, rng.f(0, 6));
  for (let x = x0 + 0.8; x < x1 - 0.8; x += rng.f(1.1, 2.6)) {
    const s = h * rng.f(0.1, 0.17),
      y = Y(x);
    if (kind === 0) {
      glow(0x4f9a6a);
      mb.tri([x - s, y - 0.04, 0.13], [x + s, y - 0.04, 0.13], [x, y + s * 1.9, 0.13]);
    } else if (kind === 1) {
      glow(rng.pick([0xf4efe2, 0xead2b0]));
      mb.box(x - s, y - 0.05, 0.13, x + s, y + s, 0.13, 'Z');
      glow(0xb5614c);
      mb.tri([x - s * 1.25, y + s, 0.13], [x + s * 1.25, y + s, 0.13], [x, y + s * 1.8, 0.13]);
    } else {
      const v = y0 + h * rng.f(0.45, 0.8);
      glow(rng.pick([0xf2a65a, 0xf6d36a, 0xef7f73]));
      mb.quad([x - s, v, 0.13], [x, v - s * 0.5, 0.13], [x + s, v, 0.13], [x, v + s * 0.5, 0.13]);
      mb.tri([x + s * 0.8, v, 0.13], [x + s * 1.6, v - s * 0.5, 0.13], [x + s * 1.6, v + s * 0.5, 0.13]);
    }
  }
  ridge(0.14, 0.05, 0.152, pal[2], 1.6, rng.f(0, 6));
}
