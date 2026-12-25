// Ways down from the elevated walkways: stairs with landings and an escalator beside them, glass lifts; and the units of the hillside escalator.
import { M } from '../../core/matids.js';
import { hash01, hashN } from '../../core/rng.js';
import { sweep, rail, cap, frame } from './rail-path.js';
import { Way, STYLE, SLAB, steps, column, roof, minus } from './skywalks-deck.js';

const { PI, min, max, abs, hypot, ceil, round, sin, cos } = Math,
  LIGHT = [0xfff4d6, M.EMISSIVE, 70],
  STEEL = 0xc3ccd2,
  DARK = 0x55657e;
const bar = (mb, R, d, w, y0, y1, f) => rail(mb, R, d - w / 2, d + w / 2, y0, y1, f);

/** Escalator on way W between arcs a and b (level plates, one straight slope), middle at lateral d, w wide over all. Exports its line for the runtime. */
function escalator(mb, out, W, a, b, d, w, lod, up) {
  const A = W.at(a),
    B = W.at(b),
    hi = A.y > B.y ? 1 : -1,
    y0 = A.y,
    y1 = B.y,
    s0 = a + 1.15,
    s1 = b - 1.15,
    line = [
      { ...A, y: y0 + 0.02 },
      { ...W.at(s0), y: y0 + 0.02 },
      { ...W.at(s1), y: y1 + 0.02 },
      { ...B, y: y1 + 0.02 },
    ];
  if (s1 - s0 < 1.5) return;
  void hi;
  const h = w / 2;
  mb.use(0xe3e9ed, M.METAL_PANEL);
  sweep(mb, line, [
    [d - h, -0.9],
    [d - h, 0.24],
    [d - h + 0.16, 0.24],
  ]);
  sweep(mb, line, [
    [d + h - 0.16, 0.24],
    [d + h, 0.24],
    [d + h, -0.9],
    [d - h, -0.9],
  ]);
  for (const e of [0, 1])
    cap(mb, line, e, [
      [d - h, -0.9],
      [d - h, 0.1],
      [d + h, 0.1],
      [d + h, -0.9],
    ]);
  if (lod) {
    mb.use(DARK, M.PLAIN);
    sweep(mb, line, [
      [d - h + 0.16, 0.08],
      [d + h - 0.16, 0.08],
    ]);
    return;
  }
  mb.use(STEEL, M.METAL_PANEL);
  for (const [i, k] of [
    [0, 1],
    [2, 3],
  ])
    sweep(
      mb,
      [line[i], line[k]],
      [
        [d - h + 0.16, 0.06],
        [d + h - 0.16, 0.06],
      ],
    );
  const H = abs(y1 - y0),
    n = max(3, round(H / 0.24)),
    i0 = d - h + 0.16,
    i1 = d + h - 0.16;
  for (let i = 0; i < n; i++) {
    const p = s0 + ((s1 - s0) * i) / n,
      q = s0 + ((s1 - s0) * (i + 1)) / n,
      y = y0 + 0.08 + ((y1 - y0) * (y1 > y0 ? i + 1 : i)) / n,
      R = [
        { ...W.at(p), y },
        { ...W.at(q), y },
      ];
    mb.use(0x8693a2, M.PLAIN);
    sweep(mb, R, [
      [i0, 0],
      [i1, 0],
    ]);
    mb.use(0xd8b84e, M.PLAIN);
    cap(mb, R, y1 > y0 ? 0 : 1, [
      [i0, -H / n],
      [i0, 0],
      [i1, 0],
      [i1, -H / n],
    ]);
  }
  for (const x of [d - h + 0.08, d + h - 0.08]) {
    mb.use(0xbfe0f2, M.GLASS);
    bar(mb, line, x, 0.03, 0.24, 0.9, 'lr');
    mb.use(DARK, M.PLAIN);
    bar(mb, line, x, 0.09, 0.88, 0.97, 'tlrbae');
  }
  const P = (q, x) => [r3(q.x + q.nx * x), r3(q.y + 0.08), r3(q.z + q.nz * x)],
    from = up === y1 > y0 ? line : line.slice().reverse();
  out.extra('escalators', { a: P(from[1], d), b: P(from[2], d), v: 0.5, dir: 1 });
  for (let i = 1; i < line.length; i++)
    out.walk([P(line[i - 1], i0), P(line[i], i0), P(line[i], i1), P(line[i - 1], i1)]);
}
const r3 = (v) => round(v * 1000) / 1000;

export function stair(mb, out, it, lod) {
  const S = STYLE[it.d] || STYLE[1],
    p = it.p,
    n = p.length;
  if (n < 2) return;
  const W = new Way(p, it.va),
    L = W.L,
    h = it.w / 2,
    es = it.es || 0,
    x0 = es < 0 ? h - it.ws : -h,
    x1 = es > 0 ? -h + it.ws : h,
    V = W.v,
    yb = V[n - 1].y;
  if (lod > 1) {
    const R = W.run(0, L);
    mb.use(...S.fas);
    sweep(mb, R, [
      [-h, -0.5],
      [-h, 0.1],
    ]);
    sweep(mb, R, [
      [h, 0.1],
      [h, -0.5],
    ]);
    mb.use(0xd3d6d6, M.PAVING);
    sweep(mb, R, [
      [-h, 0.1],
      [h, 0.1],
    ]);
    return;
  }
  for (let i = 1; i < n; i++) {
    const a = V[i - 1].s,
      b = V[i].s;
    if (abs(V[i].y - V[i - 1].y) > 0.05) steps(mb, W, a, b, x0, x1, 0xd9dbda, S, lod);
    else {
      const R = W.run(a, b);
      mb.use(...S.fas);
      rail(mb, R, x0, x1, -SLAB, 0, 'lr');
      mb.use(...S.gird);
      rail(mb, R, x0, x1, -SLAB, 0, 'b');
      mb.use(...S.floor);
      sweep(mb, R, [
        [x0, 0],
        [x1, 0],
      ]);
      const g = it.g?.[i - 1];
      if (Number.isFinite(g) && V[i].y - g > 2.2) column(mb, out, W.at((a + b) / 2), (x0 + x1) / 2, g, 0, S, lod);
    }
  }
  // solid foot where nobody can walk below
  const k = V[n - 2],
    sl = (V[n - 1].s - k.s) / max(0.1, k.y - yb),
    s2 = max(k.s, L - sl * 2.1),
    R = W.run(s2, L - 0.02),
    dn = (q) => yb - 0.4 - q.y;
  mb.use(...S.fas);
  for (const [x, f] of [
    [x0 + 0.045, 0],
    [x1 - 0.045, 1],
  ])
    sweep(
      mb,
      R,
      f
        ? [
            [x, -SLAB + 0.05],
            [x, dn],
          ]
        : [
            [x, dn],
            [x, -SLAB + 0.05],
          ],
    );
  cap(mb, R, 0, [
    [x0 + 0.045, dn],
    [x0 + 0.045, -SLAB + 0.05],
    [x1 - 0.045, -SLAB + 0.05],
    [x1 - 0.045, dn],
  ]);
  for (const [x, sd] of [
    [x0 + 0.065, -1],
    [x1 - 0.065, 1],
  ]) {
    const Q = W.run(0.03, L - 0.05);
    if (S.rail === 'wall') {
      mb.use(0xe5d9c4, M.TILE_SMALL);
      bar(mb, Q, x, 0.1, 0.243, 0.96, lod ? 'tlr' : 'lrae');
      if (!lod) {
        mb.use(0xe3e6e4, M.CONCRETE);
        bar(mb, Q, x, 0.16, 0.94, 1.03, 'tlrbae');
      }
    } else {
      mb.use(S.hex, M.PLAIN);
      if (lod) {
        bar(mb, Q, x, 0.07, 0.6, 0.98, 'tlr');
        continue;
      }
      bar(mb, Q, x, 0.08, 0.96, 1.04, 'tlrbae');
      if (S.rail === 'glass' || S.rail === 'full') {
        mb.use(0xc3e2f3, M.GLASS);
        sweep(
          mb,
          Q,
          sd > 0
            ? [
                [x, 0.95],
                [x, 0.24],
              ]
            : [
                [x, 0.24],
                [x, 0.95],
              ],
        );
        mb.use(S.hex, M.PLAIN);
      } else for (const y of [0.42, 0.6, 0.78]) bar(mb, Q, x, 0.03, y, y + 0.04, 'tlr');
      for (let s = 0.1; s < L; s += 1.45) {
        frame(mb, W.at(min(s, L - 0.1)), x - sd * 0.055);
        mb.box(-0.028, 0.1, -0.028, 0.028, 0.98, 0.028, 'xXzZ');
        mb.pop();
      }
    }
  }
  if (es)
    escalator(
      mb,
      out,
      new Way([p[0], p[n - 1]], it.va, it.va),
      0.02,
      L - 0.3,
      es * (h - (it.w - it.ws) / 2),
      it.w - it.ws - 0.04,
      lod,
      hash01(it.s, 5) < 0.8,
    );
  if (S.roof !== 'none' && S.roof !== 'canopy')
    roof(mb, new Way([p[0], p[n - 1]], it.va), 0.32, L - 0.4, it.w, 'slab', S, lod);
  if (lod) return;
  for (let i = 1; i < n; i++) {
    const a = V[i - 1],
      b = V[i],
      g = (r, d) => [r.x + r.nx * d, r.y, r.z + r.nz * d];
    out.walk([g(a, x0 + 0.14), g(b, x0 + 0.14), g(b, x1 - 0.14), g(a, x1 - 0.14)]);
  }
  const c = W.at(L * 0.5);
  out.block({ x: c.x, z: c.z, yaw: c.yaw, w: it.w, d: 0.2, y0: yb - 0.3, y1: yb + 0.2 });
  const q = W.at(L - 0.35);
  out.inst(
    'sky_sign',
    q.x + q.nx * (x0 < 0 && x0 === -h ? -h + 0.06 : h - 0.06),
    yb,
    q.z + q.nz * (x0 === -h ? -h + 0.06 : h - 0.06),
    q.yaw,
    1,
    it.s & 255,
  );
}

export function lift(mb, out, it, lod) {
  const S = STYLE[it.d] || STYLE[1],
    a = it.w / 2,
    y0 = it.g - 0.35,
    y1 = it.y + 3.45,
    H = y1 - y0,
    yaw = Math.atan2(it.v[0], it.v[1]),
    F = it.y - y0,
    G = it.g - y0;
  mb.push().translate(it.x, y0, it.z).rotateY(yaw); // +z looks away from the platform, y = 0 at the foot
  if (lod > 1) {
    mb.use(0xa9d2ec, M.GLASS).box(-a, 0, -a, a, H, a, 'xXzZY');
    mb.pop();
    return;
  }
  mb.use(S.hex, M.METAL_PANEL);
  const c = 0.09,
    i = a - 0.05;
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      mb.box(
        x * (a - c) - c,
        0,
        z * (a - c) - c + (z < 0 ? 0.03 : 0),
        x * (a - c) + c,
        H - 0.2,
        z * (a - c) + c + (z < 0 ? 0.03 : 0),
        'xXzZ',
      );
  mb.box(-a - 0.1, H - 0.24, -a - 0.0, a + 0.1, H, a + 0.1, 'xXyYzZ');
  const lev = [G + 2.5, F - 0.35, F + 2.5];
  mb.use(0xa9d2ec, M.GLASS);
  for (const [f, y] of [
    ['x', 0],
    ['X', 0],
  ])
    mb.box(-i, y, -i, i, H - 0.22, i, f);
  mb.box(-i, G + 2.55, -i, i, H - 0.22, i, 'Z');
  mb.box(-i, 0, -i, i, F - 0.1, i, 'z');
  mb.box(-i, F + 2.4, -i, i, H - 0.22, i, 'z');
  if (!lod) {
    mb.use(S.hex, M.METAL_PANEL);
    for (const y of lev) mb.box(-a + 0.02, y, -a + 0.02, a - 0.02, y + 0.12, a - 0.02, 'xXyYzZ');
    for (const [z, y, t] of [
      [i, G + 0.15, 0],
      [-i, F, PI],
    ]) {
      mb.push().translate(0, y, z).rotateY(t);
      mb.use(0xd6dee4, M.METAL_PANEL);
      mb.box(-a + 0.2, 0, -0.06, a - 0.2, 2.35, 0.0, 'xXyYZ');
      mb.use(DARK, M.PLAIN).box(-0.012, 0.03, 0, 0.012, 2.3, 0.022, 'xXZ');
      mb.use(...LIGHT).box(-0.3, 2.39, -0.02, 0.3, 2.47, 0.05, 'xXyYZ');
      mb.pop();
    }
    const yc = G + 0.15 + (F - G - 0.4) * hash01(round(it.x), round(it.z));
    mb.use(0xf6efdc, M.PLAIN).box(-a + 0.25, yc, -a + 0.25, a - 0.25, yc + 2.3, a - 0.25);
    mb.use(0x9aa7b2, M.METAL_PANEL).box(-a - 0.05, 0, -a - 0.03, a + 0.05, G + 0.12, a + 0.05, 'xXzZ');
  }
  mb.pop();
  if (!lod) out.block({ x: it.x, z: it.z, yaw, w: it.w, d: it.w, y0, y1 });
}

// ------------------------------------------------------------------------------------------------ hillside escalator
/** One covered unit on the stair street: a moving belt on a low plinth on one side, the stairs beside it, a curved translucent roof over both. */
export function unit(mb, out, it, lod) {
  const [A, B] = it.p,
    W = new Way([A, B]),
    L = W.L,
    sd = it.sd,
    h = it.w / 2,
    x = (d) => d,
    G = it.g || [],
    gy = (s) => {
      const t = max(0, min(G.length - 1.001, (s / L) * (G.length - 1))),
        i = t | 0;
      return G.length > 1 ? G[i] + (G[i + 1] - G[i]) * (t - i) : A[1];
    },
    S = STYLE[it.d === 2 ? 2 : 1],
    far = -sd * (it.rw - h),
    near = sd * (h + 0.16);
  void x;
  const N = max(1, ceil(L / 5)),
    R = [];
  for (let i = 0; i <= N; i++) {
    const q = W.at(0.05 + ((L - 0.1) * i) / N);
    q.gd = gy(q.s) - q.y;
    R.push(q);
  }
  mb.use(0xd4dadd, M.WALL_STAIN);
  if (lod < 2) {
    rail(mb, R, -h + 0.08, h - 0.08, (q) => q.gd - 0.5, lod ? -0.3 : -0.12, 'tlrae');
  }
  // roof: a quarter of a tube from the posts behind the belt over to the far side of the stairs
  const K = lod ? 3 : 7,
    prof = Array.from({ length: K + 1 }, (_, i) => {
      const t = i / K;
      return [near + (far - near) * t, 2.55 + 0.75 * sin((0.18 + 0.72 * t) * PI) - 0.25];
    }),
    up = sd > 0 ? prof.slice().reverse() : prof;
  const U = [W.at(0.1), W.at(L - 0.1)];
  if (lod > 1) {
    mb.use(0xcfe6f2, M.GLASS_ROOF);
    sweep(mb, U, [up[0], up[1], up[2], up[3]]);
    return;
  }
  const panel = 6;
  for (let s = 0.1; s < L - 0.5; s += panel) {
    const e = min(L - 0.1, s + panel - 0.12),
      Q = [W.at(s), W.at(e)];
    mb.use(round(s / panel) % 5 === 3 ? 0xf6dfe6 : 0xd6ebf5, M.GLASS_ROOF);
    sweep(mb, Q, up);
    if (!lod) {
      mb.use(0xe9f4f8, M.GLASS_ROOF);
      sweep(
        mb,
        Q,
        up
          .slice()
          .reverse()
          .map((q) => [q[0], q[1] - 0.05]),
      );
    }
  }
  mb.use(S.hex, M.METAL_PANEL);
  const n = max(1, round(L / 3));
  for (let i = 0; i <= (lod ? 0 : n); i++) {
    const s = 0.4 + ((L - 0.8) * i) / n,
      q = W.at(s),
      b = gy(s) - q.y - 0.3,
      F = (d, y) => W.pt(s, d, y);
    mb.beam(F(near, b), F(near, prof[0][1] - 0.04), 0.1, 0.1, false);
    for (let j = 1; j <= K; j++)
      mb.beam(F(prof[j - 1][0], prof[j - 1][1] - 0.1), F(prof[j][0], prof[j][1] - 0.1), 0.07, 0.09, false);
    if (i % 2 === 0) mb.beam(F(far + sd * 0.1, b), F(far + sd * 0.1, prof[K][1] - 0.1), 0.09, 0.09, false);
  }
  mb.use(S.hex, M.METAL_PANEL);
  const E = [W.at(0.15), W.at(L - 0.15)];
  bar(mb, E, near, 0.13, prof[0][1] - 0.16, prof[0][1] - 0.06, 'tlrbae');
  if (!lod) {
    mb.use(...LIGHT);
    bar(mb, E, near - sd * 0.22, 0.09, prof[0][1] - 0.14, prof[0][1] - 0.08, 'tlrb');
  }
  escalator(mb, out, W, 0, L, 0, it.w, lod, true);
  if (lod) return;
  for (let s = 5; s < L - 3; s += 17) {
    const q = W.at(s),
      d = near + sd * 0.0;
    if (hash01(it.s, round(s)) < 0.6)
      out.inst(
        'sky_ad',
        q.x + q.nx * (d - sd * 0.07),
        q.y,
        q.z + q.nz * (d - sd * 0.07),
        q.yaw - (sd * PI) / 2,
        1,
        hashN(it.s, round(s)) & 255,
      );
  }
}
void hypot;
void minus;
void cos;
