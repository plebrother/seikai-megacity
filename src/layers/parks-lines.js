// Hedges, walls, fences and nets along a line on the ground.
import { M } from '../../core/matids.js';
import { mixHex } from '../../core/plantkit.js';
/** H: { at(x, z) } height of the ground, p: [[x, z]...], kind and sizes from LINES of parks-kinds.js. solid: hedge or wall instead of posts and rails. */
export function wire(out, H, p, kind, h, w, hex, solid, lod) {
  const green = kind === 'hedge' || kind === 'low',
    mb = out.mesh('city');
  if (solid) {
    // one body along the line, following the ground
    const n = p.length,
      sh =
        kind === 'wall'
          ? [
              [-1, -0.35],
              [-1, h],
              [1, h],
              [1, -0.35],
            ]
          : [
              [-1, -0.3],
              [-0.9, h],
              [0.9, h],
              [1, -0.3],
            ];
    const at = p.map((q, i) => {
      const a = p[Math.max(0, i - 1)],
        b = p[Math.min(n - 1, i + 1)],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        nx = (a[1] - b[1]) / l,
        nz = (b[0] - a[0]) / l,
        y = H.at(q[0], q[1]);
      return sh.map(([u, v]) => [q[0] + (nx * u * w) / 2, y + v, q[1] + (nz * u * w) / 2]);
    });
    mb.use(hex, green ? M.LEAVES : kind === 'stone' ? M.STONE : kind === 'wall' ? M.PLASTER : M.CONCRETE);
    const top = green ? mixHex(hex, 0xb6e08c, 0.4) : hex;
    for (let i = 0; i + 1 < n; i++) {
      const A = at[i],
        B = at[i + 1];
      mb.color(green ? mixHex(hex, 0x3f8a58, 0.25) : hex);
      mb.quad(A[1], B[1], B[0], A[0]);
      mb.quad(B[2], A[2], A[3], B[3]);
      mb.color(top).quad(A[2], B[2], B[1], A[1]);
    }
    mb.color(hex);
    mb.quad(at[0][0], at[0][3], at[0][2], at[0][1]);
    const e = at[n - 1];
    mb.quad(e[1], e[2], e[3], e[0]);
    if (kind === 'wall' && lod === 0) {
      mb.use(0x6a7a90, M.ROOF_TILE);
      for (let i = 0; i + 1 < n; i++) {
        const Y = (q) => H.at(q[0], q[1]) + h,
          a = p[i],
          b = p[i + 1],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
          nx = ((b[1] - a[1]) / l) * 0.42,
          nz = (-(b[0] - a[0]) / l) * 0.42,
          R = [a, b].map((q) => [q[0], Y(q) + 0.32, q[1]]),
          F = [a, b].map((q) => [
            [q[0] + nx, Y(q) + 0.03, q[1] + nz],
            [q[0] - nx, Y(q) + 0.03, q[1] - nz],
          ]);
        mb.quad(F[0][0], F[1][0], R[1], R[0]);
        mb.quad(F[1][1], F[0][1], R[0], R[1]);
        mb.quad(F[0][1], F[1][1], F[1][0], F[0][0]);
        mb.tri(F[0][1], F[0][0], R[0]);
        mb.tri(F[1][0], F[1][1], R[1]);
      }
    }
    if (lod === 0)
      for (let i = 0; i + 1 < n; i += 2) {
        const a = p[i],
          b = p[Math.min(n - 1, i + 2)],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l > 0.5)
          out.block({
            x: (a[0] + b[0]) / 2,
            z: (a[1] + b[1]) / 2,
            yaw: Math.atan2(b[0] - a[0], b[1] - a[1]),
            w,
            d: l,
            y0: H.at(a[0], a[1]) - 0.3,
            y1: H.at(a[0], a[1]) + h,
          });
      }
    return;
  }
  const tall = h > 5,
    step = tall ? 9 : 2.6;
  let run = 0;
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i],
      b = p[i + 1],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.05) continue;
    const ya = H.at(a[0], a[1]),
      yb = H.at(b[0], b[1]),
      Q = (s, y) => [a[0] + (b[0] - a[0]) * s, ya + (yb - ya) * s + y, a[1] + (b[1] - a[1]) * s],
      n = Math.max(1, Math.round(l / step));
    mb.use(hex, M.PLAIN);
    if (tall) {
      for (let k = i ? 1 : 0; k <= n; k += lod === 2 ? n : 1) {
        const q = Q(k / n, 0);
        if (run++ % 1 === 0)
          mb.cyl(q[0], q[1] - 0.4, q[2], 0.14 + h * 0.006, h + 0.4, lod ? 3 : 6, { r1: 0.1, cap: lod === 0 });
      }
      if (lod < 2) for (const y of lod ? [h] : [h, h / 2]) mb.beam(Q(0, y), Q(1, y), 0.07, 0.07, false);
      for (const s of [1, -1]) {
        mb.use(mixHex(hex, 0xffffff, 0.25), M.MESH);
        const A = Q(0, 0.1),
          B = Q(1, 0.1),
          C = Q(1, h),
          D = Q(0, h),
          U = [
            [0, 0],
            [l, 0],
            [l, h],
            [0, h],
          ];
        if (s > 0) mb.quad(A, B, C, D, U);
        else mb.quad(B, A, D, C, [U[1], U[0], U[3], U[2]]);
      }
      mb.use(hex, M.PLAIN);
      if (lod === 0)
        out.block({
          x: (a[0] + b[0]) / 2,
          z: (a[1] + b[1]) / 2,
          yaw: Math.atan2(b[0] - a[0], b[1] - a[1]),
          w: 0.2,
          d: l,
          y0: ya - 0.3,
          y1: ya + h,
        });
      continue;
    }
    const wood = kind === 'bamboo' || kind === 'rope' || kind === 'rail',
      r = wood ? 0.06 : 0.035;
    mb.mat(wood ? M.WOOD : M.PLAIN);
    for (let k = i ? 1 : 0; k <= n; k++) {
      const q = Q(k / n, 0);
      mb.cbox(q[0], q[1] - 0.25, q[2], r * 2, h + 0.25 + (kind === 'iron' ? 0.08 : 0.04), r * 2);
    }
    const rails =
      kind === 'iron'
        ? [0.18, h - 0.12]
        : kind === 'rope'
          ? [h - 0.08]
          : kind === 'bamboo'
            ? [0.35, 0.75, h - 0.12]
            : [0.35, h - 0.06];
    for (const y of rails) mb.beam(Q(0, y), Q(1, y), 0.045, wood ? 0.07 : 0.045, false);
    if (kind === 'iron' || kind === 'fence') {
      const m = Math.max(2, Math.round(l / (kind === 'iron' ? 0.62 : 0.8)));
      for (let k = 1; k < m; k++) {
        const A = Q(k / m, rails[0]),
          y1 = rails[1] - rails[0];
        mb.box(
          A[0] - 0.014,
          A[1],
          A[2] - 0.014,
          A[0] + 0.014,
          A[1] + y1 + (kind === 'iron' ? 0.14 : 0),
          A[2] + 0.014,
          'xXzZ',
        );
      }
    }
    out.block({
      x: (a[0] + b[0]) / 2,
      z: (a[1] + b[1]) / 2,
      yaw: Math.atan2(b[0] - a[0], b[1] - a[1]),
      w: 0.15,
      d: l,
      y0: ya - 0.3,
      y1: ya + h,
    });
  }
}
