// Helpers shared by street.js, signals.js and the furniture layer.
/** Square beam between two points with outward faces. (MeshBuilder.beam in core emits its faces inside out, so street furniture uses this one.) */
export function beam(mb, a, b, w, h = w, ends = true) {
  let dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2];
  const L = Math.hypot(dx, dy, dz);
  if (L < 1e-5) return mb;
  dx /= L;
  dy /= L;
  dz /= L;
  let sx = dz,
    sz = -dx,
    sl = Math.hypot(sx, sz);
  if (sl < 1e-4) {
    sx = 1;
    sz = 0;
    sl = 1;
  }
  sx /= sl;
  sz /= sl;
  const ux = dy * sz,
    uy = dz * sx - dx * sz,
    uz = -dy * sx; // u = d x s
  const P = (p, s, u) => [
      p[0] + (sx * s * w) / 2 + (ux * u * h) / 2,
      p[1] + (uy * u * h) / 2,
      p[2] + (sz * s * w) / 2 + (uz * u * h) / 2,
    ],
    A = [P(a, -1, -1), P(a, 1, -1), P(a, 1, 1), P(a, -1, 1)],
    B = [P(b, -1, -1), P(b, 1, -1), P(b, 1, 1), P(b, -1, 1)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4,
      k = i % 2 ? h : w;
    mb.quad(A[i], A[j], B[j], B[i], [
      [0, 0],
      [k, 0],
      [k, L],
      [0, L],
    ]);
  }
  if (ends) {
    mb.quad(A[3], A[2], A[1], A[0]);
    mb.quad(B[0], B[1], B[2], B[3]);
  }
  return mb;
}
/** Runs a build function with the corrected beam in place, so that chained calls mb.use().beam() are right as well. */
export function withBeam(mb, f) {
  mb.beam = function (...a) {
    return beam(this, ...a);
  };
  try {
    f();
  } finally {
    delete mb.beam;
  }
}
