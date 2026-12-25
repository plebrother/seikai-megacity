// 瑞穗旋塔 (388 m): an ear of rice turned into a tower. Eighty one floor plates turn 2.3 degrees each round a straight core;
// perimeter columns lean with them. Two opposite corners are cut out all the way up: these helical grooves hold the sky
// gardens and carry the wind load off the faces. The outer skin runs on past the roof and ends in two spiral blades.
import { M } from '../../core/matids.js';
import { gardenTree } from '../../core/plantkit.js';
import {
  TAU,
  lerp,
  circle,
  inset,
  side,
  ring,
  hoop,
  blade,
  doors,
  drum,
  mast,
  bollardLight,
  seat,
  bed,
  bush,
  leaf,
  pad,
  bigTree,
  letters,
  nameWall,
  beacon,
  gantry,
  rock,
  parasol,
  kiosk,
  totem,
  banner,
} from './global_center.js';

const GL = 0xc4e4f8,
  FAR_GL = 0xc2d8ec,
  SLAB = 0xf6f3ea,
  GRAIN = 0xf0d894,
  FH = 4.1,
  Y0 = 20,
  N = 81,
  TWIST = (190 * Math.PI) / 180,
  G0 = 14,
  ROOF = Y0 + N * FH; // 352.1
const X = 0,
  Z = -8;
/** Overall size over the height: slim foot, a belly at a third, a pointed head, like a grain. */
const size = (t) => 0.9 + 0.2 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.08)) - 0.36 * Math.pow(t, 2.6);
const turn = (y) => TWIST * Math.max(0, (y - Y0) / (N * FH)) - 0.62;
/** Plan at height y: rounded square (superellipse) with two grooves. Point i keeps its place on every floor. */
function outline(y, n, off = 0) {
  const t = Math.max(0, Math.min(1.1, (y - Y0) / (N * FH))),
    s = 19.2 * size(t),
    a = turn(y),
    P = [];
  for (let i = 0; i < n; i++) {
    const q = (i / n) * TAU,
      c = Math.cos(q),
      d = Math.sin(q),
      r0 = s / Math.pow(Math.pow(Math.abs(c), 3.4) + Math.pow(Math.abs(d), 4.6), 1 / 4.6);
    const g = groove(i, n),
      r = r0 - g * s * 0.36 + off,
      w = q + a;
    P.push([X + Math.cos(w) * r, Z - Math.sin(w) * r]);
  }
  return P;
}
/** 1 inside a groove (centred on two opposite corners), 0 on the skin. */
function groove(i, n) {
  const f = ((i / n) * 2 + 0.75) % 1,
    d = Math.abs(f - 0.5) * 2;
  return d < 0.17 ? 1 : 0;
}
const gi = (i, n) => groove(i, n) || groove((i + 1) % n, n);

function tower(mb, lod, rng) {
  const L0 = lod === 0;
  if (!L0) {
    const n = 32,
      K = 27,
      per = N / K;
    mb.setSeed(120);
    for (let k = 19; k < N; k += 20) {
      const y = Y0 + k * FH,
        O = outline(y, n, 0.5);
      mb.use(0xc6d5e4, M.METAL_PANEL);
      hoop(mb, O, O, y, y + FH, 'o', { skip: (i) => gi(i, n) });
    }
    for (let k = 0; k < K; k++) {
      const ya = Y0 + k * per * FH,
        yb = ya + per * FH,
        A = outline(ya, n),
        B = outline(yb, n);
      mb.color(FAR_GL);
      side(mb, A, ya, B, yb, { mat: M.CURTAIN_BLUE, nb: 2, nf: per, v0: k * per, soft: true, skip: (i) => gi(i, n) });
      mb.setSeed(120).color(0xbfe0bc);
      side(mb, A, ya, B, yb, { mat: M.CURTAIN_GRID, nb: 1, nf: per, v0: k * per, skip: (i) => !gi(i, n) });
      if (k % 3 === 0) {
        mb.setSeed(121).use(GRAIN, M.EMISSIVE, 0);
        A.forEach((p, i) => {
          const edge = groove((i + 1) % n, n) || groove((i + n - 1) % n, n);
          if (groove(i, n) || (!edge && i % 4)) return;
          const C2 = outline(Math.min(ROOF, yb + 2 * per * FH), n),
            q = C2[i],
            l = Math.hypot(p[0] - X, p[1] - Z);
          blade(
            mb,
            p[0],
            p[1],
            ya,
            q[0],
            q[1],
            Math.min(ROOF, yb + 2 * per * FH),
            (p[0] - X) / l,
            (p[1] - Z) / l,
            edge ? 1 : 0.6,
            edge ? 0.7 : 0.4,
            '',
          );
        });
      }
    }
    for (let k = 3; k < N; k += 6) {
      const y = Y0 + k * FH,
        P = outline(y, n, 0.2);
      for (let i = 0; i < n; i++)
        if (groove(i, n) && !groove((i + n - 1) % n, n)) {
          let j = i;
          while (groove((j + 1) % n, n)) j = (j + 1) % n;
          const m = (i + ((j - i + n) % n) / 2) % n,
            p = P[Math.floor(m)],
            q = P[Math.ceil(m) % n],
            x = lerp(X, (p[0] + q[0]) / 2, 1.05),
            z = lerp(Z, (p[1] + q[1]) / 2, 1.05);
          const a = P[(i + n - 1) % n],
            b = P[(j + 1) % n];
          mb.use(GRAIN, M.METAL_PANEL).quad(
            [a[0], y - 0.3, a[1]],
            [b[0], y - 0.3, b[1]],
            [b[0], y + 1.3, b[1]],
            [a[0], y + 1.3, a[1]],
          );
          mb.use(k % 4 ? 0x6fb45c : 0x5ba35a, M.LEAVES).sphere(x, y + 2.6, z, 2.3, 5, 3);
        }
    }
    return;
  }
  const n = 64;
  for (let k = 0; k < N; k++) {
    const y = Y0 + k * FH,
      P = outline(y, n),
      E = outline(y, n, 0.6),
      I = outline(y, n, -0.25),
      mech = k % 20 === 19,
      W = P;
    mb.setSeed(120);
    // vertical glass of this floor, slab edge with an overhang that shades it
    mb.color(mech ? 0xd8dfe2 : k % 20 === 0 ? 0xf2e6c4 : GL);
    side(mb, W, y + 0.38, W, y + FH - 0.3, {
      mat: mech ? M.LOUVER : M.CURTAIN_BLUE,
      nb: 1,
      nf: 1,
      v0: k,
      soft: true,
      skip: (i) => gi(i, n),
    });
    mb.color(0xdcefe0);
    side(mb, W, y + 0.38, W, y + FH - 0.3, {
      mat: M.CURTAIN_GRID,
      bay: 2,
      nf: 1,
      v0: k,
      u0: 90,
      skip: (i) => !gi(i, n),
    });
    mb.use(SLAB, M.CONCRETE);
    hoop(mb, E, I, y - 0.3, y + 0.38, 'otb', { soft: false, skip: (i) => gi(i, n) });
    // groove: slab reaches further out as a balcony, every third one is a garden
    const F = outline(y, n, 0.75).map((p, i) => {
        if (!groove(i, n)) return p;
        const s = 20.5 * size((y - Y0) / (N * FH)),
          v = garden(k) ? 0.2 : 0.07,
          d = [p[0] - X, p[1] - Z],
          l = Math.hypot(...d);
        return [p[0] + (d[0] / l) * s * v, p[1] + (d[1] / l) * s * v];
      }),
      gs = (i) => !gi(i, n);
    if (garden(k)) {
      mb.use(GRAIN, M.METAL_PANEL);
      hoop(mb, F, F, y - 0.3, y + 1.2, 'o', { skip: gs });
      const Q = F.map((p, i) => [
        lerp(p[0], I[i][0], groove(i, n) ? 0.09 : 0.4),
        lerp(p[1], I[i][1], groove(i, n) ? 0.09 : 0.4),
      ]);
      ring(mb, F, Q, y + 1.2, true, gs);
      hoop(mb, Q, Q, y + 0.38, y + 1.2, 'i', { skip: gs });
      mb.use(0x9ccd78, M.GRASS);
      ring(mb, Q, I, y + 0.38, true, gs);
      mb.use(SLAB, M.CONCRETE);
      ring(mb, F, I, y - 0.3, false, gs);
    } else {
      mb.use(SLAB, M.CONCRETE);
      hoop(mb, F, I, y - 0.3, y + 0.38, 'otb', { skip: gs });
    }
    if (garden(k)) {
      const g = leaf(rng);
      for (let i = 0; i < n; i++) {
        if (!groove(i, n)) continue;
        const p = F[i],
          q = I[i],
          first = !groove((i + n - 1) % n, n),
          last = !groove((i + 1) % n, n),
          u = first || last ? 0.4 : 0.35,
          x = lerp(p[0], q[0], u),
          z = lerp(p[1], q[1], u);
        if (!first && !last && i % 2)
          gardenTree(mb, x, y + 0.38, z, rng.f(4.4, 6.2), rng, 0, rng.chance(0.3) ? 'sakura' : 'round');
        else bush(mb, x, y + 0.3, z, rng.f(0.8, 1.2), g);
      }
    }
  }
  // leaning perimeter mullions: one line in four is a structural column in grain gold
  for (let i = 0; i < n; i++) {
    if (groove(i, n)) continue;
    const edge = groove((i + 1) % n, n) || groove((i + n - 1) % n, n),
      big = edge || i % 4 === 0;
    if (i % 2 && !big) continue;
    mb.setSeed(121).use(big ? GRAIN : SLAB, edge ? M.EMISSIVE : M.METAL_PANEL);
    const st = 2;
    for (let k = 0; k < N; k += st) {
      const ya = Y0 + k * FH,
        yb = Math.min(ROOF, ya + st * FH),
        p = outline(ya, n, 0.55)[i],
        q = outline(yb, n, 0.55)[i],
        l = Math.hypot(p[0] - X, p[1] - Z);
      blade(
        mb,
        p[0],
        p[1],
        ya,
        q[0],
        q[1],
        yb,
        (p[0] - X) / l,
        (p[1] - Z) / l,
        edge ? 0.8 : big ? 0.45 : 0.16,
        edge ? 0.9 : 0.55,
        '',
      );
    }
  }
}
const garden = (k) => k % 6 === 3;
/** Roof and the two blades that carry the spiral on to the point. */
function crown(mb, lod, rng) {
  const L0 = lod === 0,
    n = L0 ? 64 : 32,
    P = outline(ROOF, n),
    H = 388 - ROOF;
  mb.setSeed(122);
  mb.use(SLAB, M.CONCRETE);
  hoop(mb, outline(ROOF, n, 0.9), P, ROOF - 0.3, ROOF + 0.6, 'otb');
  mb.use(0xb9d3a8, M.ROOF_FLAT).poly(P, ROOF + 0.4);
  // each blade follows one half of the outline, its top edge climbs from the groove to the tip
  const h = (i) => {
      let f = ((((i / n) * 2 + 0.75) % 1) - 0.5) * 2;
      if (f < 0) f += 2;
      f = (f - 0.17) / (2 - 0.34);
      return 2.5 + (H - 3.5) * Math.pow(Math.max(0, Math.min(1, f)), 1.6);
    },
    m = L0 ? 7 : 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (gi(i, n)) continue;
    const hi = h(i),
      hj = h(j) < hi - H * 0.5 ? hi : h(j);
    for (let k = 0; k < m; k++) {
      const q = (idx, hh, s, o) => {
          const y = ROOF + 0.6 + hh * s,
            p = outline(y, n, o)[idx];
          return [p[0], y, p[1]];
        },
        s0 = k / m,
        s1 = (k + 1) / m,
        uv = [
          [i, k],
          [i + 1, k],
          [i + 1, k + 1],
          [i, k + 1],
        ];
      mb.color(0xfaf0cf).mat(M.CURTAIN_WARM, 18, 41);
      mb.quad(q(i, hi, s0, -0.1), q(j, hj, s0, -0.1), q(j, hj, s1, -0.1), q(i, hi, s1, -0.1), uv);
      mb.quad(q(j, hj, s0, -0.6), q(i, hi, s0, -0.6), q(i, hi, s1, -0.6), q(j, hj, s1, -0.6), [
        uv[1],
        uv[0],
        uv[3],
        uv[2],
      ]);
      if (L0 && i % 2 === 0) {
        const a = q(i, hi, s0, -0.1),
          b = q(i, hi, s1, -0.1),
          l = Math.hypot(a[0] - X, a[2] - Z);
        mb.use(SLAB, M.METAL_PANEL);
        blade(mb, a[0], a[2], a[1], b[0], b[2], b[1], (a[0] - X) / l, (a[2] - Z) / l, 0.2, 0.6, '');
      }
      if (k === m - 1) {
        const a = q(i, hi, 1, -0.35),
          b = q(j, hj, 1, -0.35);
        mb.use(GRAIN, M.EMISSIVE, 10).beam([a[0], a[1] + 0.3, a[2]], [b[0], b[1] + 0.3, b[2]], 1.5, 1.1);
      }
    }
  }
  if (!L0) return;
  mb.setSeed(123).color(0xe9f1f3);
  mb.push().translate(X, 0, Z);
  mb.facadeBox(-6, -6, 6, 6, ROOF + 0.4, ROOF + 8.4, M.LOUVER, 3, 4);
  mb.use(0xc9d2d6, M.ROOF_FLAT).box(-6.4, ROOF + 8.4, -6.4, 6.4, ROOF + 9, 6.4, 'xXyYzZ');
  gantry(mb, 0, ROOF + 9, 0, 1, 9);
  for (let i = 0; i < 6; i++) {
    const q = i * 1.05;
    bush(mb, Math.cos(q) * 9.2, ROOF + 0.4, Math.sin(q) * 9.2, 1, 0x7fbf63);
  }
  mb.pop();
  const tip = Math.max(...Array.from({ length: n }, (_, i) => (gi(i, n) ? 0 : h(i))));
  for (let i = 0; i < n; i++)
    if (h(i) === tip && !gi(i, n)) {
      const p = outline(ROOF + tip, n, -0.35)[i];
      beacon(mb, p[0], ROOF + tip + 1.4, p[1], 0.25);
    }
}
function lobby(mb, lod) {
  const L0 = lod === 0,
    n = L0 ? 64 : 32,
    P = outline(Y0, n),
    O = outline(Y0, n, 2.4),
    I = outline(Y0, n, -3.2).map((p, i) => (groove(i, n) ? [lerp(X, p[0], 1.25), lerp(Z, p[1], 1.25)] : p));
  mb.setSeed(125).color(0xc6e6f6);
  side(mb, I, 0, I, G0, { mat: M.CURTAIN_GRID, nb: 1, nf: 4, v0: 600, soft: false });
  // flared skirt: the skin sweeps out over the entrances like a husk
  mb.use(SLAB, M.STONE);
  hoop(mb, O, P, G0 + 1.2, Y0 - 0.3, '');
  side(mb, O, G0 + 1.4, P, Y0 - 0.3, { soft: false, mat: M.STONE });
  side(mb, O, G0, O, G0 + 1.4, { mat: M.STONE });
  ring(mb, O, I, G0, false);
  mb.use(0xfff0cf, M.EMISSIVE, 50);
  if (L0) {
    const a = outline(Y0, n, 1.2),
      b = outline(Y0, n, 0.8);
    ring(mb, a, b, G0 - 0.05, false);
  }
  const K = 16;
  for (let k = 0; k < K; k++) {
    const i = Math.round((k + 0.5) * (n / K)) % n,
      p = outline(Y0, n, 1.3)[i],
      q = outline(4, n, 3.2)[(i + n - (L0 ? 4 : 2)) % n];
    mb.use(k % 2 ? SLAB : GRAIN, M.STONE);
    if (L0) {
      mb.tube(
        [
          [q[0], 0, q[1]],
          [lerp(q[0], p[0], 0.55), G0 * 0.55, lerp(q[1], p[1], 0.55)],
          [p[0], G0 + 0.3, p[1]],
        ],
        0.62,
        10,
      );
      mb.use(0xb9c4c8, M.STONE).cyl(q[0], 0, q[1], 1.15, 0.4, 12);
    } else mb.beam([q[0], 0, q[1]], [p[0], G0, p[1]], 1.1, 1.1, false);
  }
  if (!L0) return;
  mb.use(0xe8f0f4, M.METAL_PANEL);
  const I2 = inset(I, -0.18);
  for (const y of [3.5, 7, 10.5]) hoop(mb, I2, I, y - 0.1, y + 0.1, 'otb');
  // entrance hall in front, glass drum with a domed leaf roof
  const zf = Z + 21;
  mb.color(0xd2ecf6);
  side(mb, circle(7, 24, X, zf - 2), 0, circle(7, 24, X, zf - 2), 6, {
    mat: M.CURTAIN_GRID,
    nb: 1,
    nf: 2,
    v0: 640,
    soft: true,
  });
  mb.use(GRAIN, M.METAL_PANEL).cyl(X, 6, zf - 2, 8.4, 0.5, 36, { capBottom: true, cap: false });
  mb.use(0xd2ecf2, M.GLASS_ROOF).cyl(X, 6.5, zf - 2, 8.4, 1.6, 36, { r1: 0.02, cap: false });
  doors(mb, X, zf + 4.6, 5, 3.4, 4, 0, SLAB);
  letters(mb, '瑞穗旋塔', X, 6.7, zf + 6.2, 1.7, { hex: 0xa8782c, glow: 60, depth: 0.2 });
  for (const s of [-1, 1])
    (mb
      .push()
      .translate(X, 0, zf - 2)
      .rotateY(s * 0.95),
      drum(mb, 0, 6.6, 1.4, 3),
      mb.pop());
}
/** Terraced paddies: curved beds stepping down round the tower, each with a bright rice green or a sheet of water. */
function grounds(mb, lod, rng, out) {
  const L0 = lod === 0;
  mb.setSeed(130);
  pad(mb, 90, 90, 0xe8e2d2, lod);
  const arc = (r0, r1, a0, a1, k = L0 ? 18 : 6) => {
    const P = [];
    for (let i = 0; i <= k; i++) {
      const a = lerp(a0, a1, i / k);
      P.push([X + Math.cos(a) * r1, Z - Math.sin(a) * r1]);
    }
    for (let i = k; i >= 0; i--) {
      const a = lerp(a0, a1, i / k);
      P.push([X + Math.cos(a) * r0, Z - Math.sin(a) * r0]);
    }
    return P;
  };
  const paddies = [
    [27, 31.4, -0.95, 0.75, 1.9, 0],
    [31.6, 35.6, -0.85, 0.62, 1.3, 1],
    [35.8, 40, -0.72, 0.5, 0.7, 2],
    [27, 31.4, 2.35, 4.1, 1.9, 1],
    [31.6, 35.6, 2.5, 3.98, 1.3, 2],
    [35.8, 40, 2.65, 3.86, 0.7, 0],
  ];
  for (const [r0, r1, a0, a1, h, kind] of paddies) {
    const P = arc(r0, r1, a0, a1),
      q = inset(P, 0.35);
    mb.use(0xd9cfb4, M.STONE);
    hoop(mb, P, q, 0, h, 'ot');
    if (L0) hoop(mb, q, q, h - 0.18, h, 'i');
    if (kind === 1) mb.use(0x7cc6ec, M.WATER_STILL).poly(q, h - 0.18);
    else mb.use(kind ? 0xe3cf6e : 0xa9d86c, M.GRASS).poly(q, h - 0.18);
    if (L0) {
      const R = (r0 + r1) / 2;
      if (kind !== 1) {
        mb.use(kind ? 0xecd77e : 0x97cf5e, M.LEAVES);
        for (const f of [-1.1, 0, 1.1]) {
          const S = arc(R + f - 0.22, R + f + 0.22, a0 + 0.06, a1 - 0.06, 18);
          mb.prism(S, h - 0.18, h + 0.5);
        }
      } else {
        mb.use(0x8ccf6a, M.LEAVES);
        for (let i = 0; i < 26; i++) {
          const a = lerp(a0 + 0.06, a1 - 0.06, i / 25);
          const x = X + Math.cos(a) * (R + (i % 3) - 1),
            z = Z - Math.sin(a) * (R + (i % 3) - 1);
          for (let q = 0; q < 5; q++) {
            const b = q * 1.26 + i,
              c = Math.cos(b),
              d = Math.sin(b),
              H = h + 0.62 - (q % 2) * 0.14,
              A = [x - d * 0.07, h - 0.18, z + c * 0.07],
              B = [x + d * 0.07, h - 0.18, z - c * 0.07],
              C = [x + c * 0.3, H, z + d * 0.3];
            mb.tri(A, C, B);
            mb.tri(B, C, A);
          }
        }
      }
    }
  }
  // back lane
  mb.use(0x9aa1ab, M.ASPHALT).box(-43, 0, -44.4, 43, lod ? 0.1 : 0.04, -38.8, lod ? 'Y' : 'xXzZY');
  if (L0) {
    mb.use(0xf8f8f4, M.PLAIN);
    for (let x = -40; x < 40; x += 6) mb.box(x, 0.04, -41.7, x + 3, 0.075, -41.55, 'Y');
    for (const x of [-6, 1, 22]) out.inst(x > 10 ? 'car_compact' : 'taxi', x, 0.04, -43.1, Math.PI / 2, 1, x + 9);
  }
  // front court: spiral inlay, round basins, trees
  const c = [0, 32];
  if (L0) {
    const S = (w) => {
        const A = [],
          B = [];
        for (let i = 0; i <= 60; i++) {
          const t = i / 60,
            a = t * TAU * 1.6 + 0.4,
            r = 1.6 + t * 7.2;
          A.push([c[0] + Math.cos(a) * (r + w), c[1] - Math.sin(a) * (r + w)]);
          B.push([c[0] + Math.cos(a) * r, c[1] - Math.sin(a) * r]);
        }
        return [A, B];
      },
      [A, B] = S(1);
    mb.use(0xe4c67c, M.PAVING);
    ring(mb, A, B, 0.03, true, null, true);
  }
  // field ripples: arcs of darker paving round the tower, kept clear of the inlay, the basins and the beds
  if (L0) {
    mb.use(0xd6c9ad, M.PAVING);
    const free = (x, z) =>
      Math.abs(x) < 44.4 &&
      z < 44.4 &&
      Math.hypot(x, z - 32) > 10.2 &&
      Math.hypot(Math.abs(x) - 33, z - 31) > 5.6 &&
      Math.hypot(Math.abs(x) - 20, z - 38.5) > 4.6 &&
      Math.hypot(Math.abs(x) - 41.5, z - 42) > 1.6 &&
      Math.hypot(Math.abs(x) - 30, z - 42.4) > 1.6 &&
      !(Math.abs(x) > 40 && (Math.abs(z - 10) < 1.6 || Math.abs(z - 20) < 1.6));
    for (let r = 28; r < 64; r += 3.6) {
      const n = Math.round(r * 1.4),
        a0 = -Math.PI / 2 - 0.86,
        st = 1.72 / n,
        S = [0, 1].map((k) =>
          Array.from({ length: n + 1 }, (_, i) => [
            X + Math.cos(a0 + st * i) * (r + k * 0.7),
            Z - Math.sin(a0 + st * i) * (r + k * 0.7),
          ]),
        );
      ring(
        mb,
        S[1],
        S[0],
        0.03,
        true,
        (i) => i < n && ![S[0][i], S[1][i], S[0][i + 1], S[1][i + 1]].every((p) => free(p[0], p[1])),
        true,
      );
    }
  }
  mb.use(0xb9c4c8, M.STONE).cyl(c[0], 0, c[1], 1.3, 0.5, L0 ? 16 : 6);
  // sculpture: a bowed ear of rice in gold
  const ear = [];
  for (let i = 0; i <= (L0 ? 16 : 6); i++) {
    const t = i / (L0 ? 16 : 6);
    ear.push([c[0] + 2.6 * t * t * t, 0.5 + (7.4 * Math.sin(t * 1.9)) / Math.sin(1.57), c[1] - 0.6 * t]);
  }
  mb.use(GRAIN, M.METAL_PANEL).tube(ear, 0.13, L0 ? 8 : 4);
  if (L0)
    for (let i = 7; i <= 16; i++)
      for (const s of [-1, 1]) {
        const p = ear[i];
        mb.push()
          .translate(p[0], p[1], p[2] + s * 0.28)
          .rotateZ(-0.5 - i * 0.05)
          .scale(0.7, 1.5, 0.7)
          .sphere(0, 0, 0, 0.3, 6, 5)
          .pop();
      }
  for (const [x, z, k] of [
    [-33, 31, 0],
    [33, 31, 1],
    [-20, 38.5, 1],
    [20, 38.5, 0],
  ]) {
    const R = k ? 4 : 5;
    if (k) {
      const f = circle(R, L0 ? 24 : 8, x, z),
        g = inset(f, 0.45);
      mb.use(0xe9e4d8, M.STONE);
      hoop(mb, f, g, 0, 0.5, L0 ? 'ot' : 't', { soft: true });
      if (L0) hoop(mb, g, g, 0.34, 0.5, 'i', { soft: true });
      mb.use(0x7cc6ec, M.WATER_STILL).poly(g, 0.34);
      if (L0) {
        mb.use(0xf4fbff, M.PLAIN);
        for (let i = 0; i < 5; i++)
          mb.cyl(x + Math.cos(i * 1.26) * 1.6, 0.34, z + Math.sin(i * 1.26) * 1.6, 0.08, 1.3, 5, { r1: 0.02 });
        rock(mb, x, 0.3, z, 0.7);
      }
    } else {
      bed(mb, circle(R, L0 ? 24 : 8, x, z), 0, 0.5, rng, lod, { n: 14 });
      bigTree(out, mb, 'tree_zelkova', x, z, 9.5, rng, lod, 0.38);
    }
  }
  for (const [x, z] of [
    [-41.5, -30],
    [-41.5, 10],
    [-41.5, 20],
    [41.5, -30],
    [41.5, 10],
    [41.5, 20],
    [-41.5, 42],
    [41.5, 42],
    [-30, 42.4],
    [30, 42.4],
  ]) {
    bigTree(out, mb, z > 5 && z < 25 ? 'tree_sakura' : 'tree_ginkgo', x, z, rng.f(7, 9), rng, lod);
    if (L0) {
      mb.use(0xa58d6c, M.SOIL).box(x - 0.9, 0, z - 0.9, x + 0.9, 0.03, z + 0.9, 'Y');
    }
  }
  if (!L0) return;
  nameWall(mb, -13.5, 23, 9, 2.6, '瑞穗旋塔', 'MIZUHO SPIRAL', { yaw: 0.35, ink: 0xa8782c });
  for (let i = 0; i < 8; i++) mast(mb, -35 + i * 10, 43.4, 5.4);
  for (let i = 0; i < 10; i++) {
    const a = Math.PI + (Math.PI * (i + 0.5)) / 10;
    seat(mb, c[0] + Math.cos(a) * 11, c[1] + 0.2 - Math.sin(a) * 10.6, 2, a + Math.PI / 2);
  }
  for (let i = 0; i < 16; i++) {
    const a = -0.95 + i * 0.12;
    bollardLight(mb, X + Math.cos(a) * 41.4, Z - Math.sin(a) * 41.4);
    bollardLight(mb, X - Math.cos(a - 0.3) * 41.4, Z - Math.sin(a - 0.3) * 41.4);
  }
  kiosk(mb, 31.5, 22, -0.7, 0xd9a441, 30);
  for (const [x, z, k] of [
    [26, 23.4, 0],
    [28.8, 19, 1],
    [24.4, 27.2, 1],
    [21.6, 23.6, 0],
  ])
    parasol(mb, x, z, k ? 0xf6efda : 0x9cc56a, 0, x);
  totem(mb, -24.5, 25, 0.6, 0xa8782c, 7);
  for (const x of [-25.6, -14.4, 14.4, 25.6]) banner(mb, x, 43, x % 2 ? 0xd9a441 : 0x7fae5a);
  for (let i = 0; i < 8; i++) out.inst('bicycle_parked', -38 + i * 0.7, 0, 38.6, 0, 1, i);
  for (const x of [-11, 12]) out.inst('bin', x, 0, 42);
}
export default {
  build(mb, lod, rng, { out }) {
    grounds(mb, lod, rng, out);
    lobby(mb, lod);
    tower(mb, lod, rng);
    crown(mb, lod, rng);
    out.block({ x: X, z: Z, yaw: 0, w: 32, d: 32, y0: 0, y1: ROOF });
  },
};
