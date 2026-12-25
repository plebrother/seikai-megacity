// Shims: faces of two independent works (a quay wall and a bridge, a railing and a plinth) that happen to lie in one plane. Every world has a
// few dozen of such coincidences and every build has others, therefore no layer can avoid them all. tools/shims.mjs measures them in the finished world and
// writes extras `shims`: { x, z (inside the tile), l: level of detail, b: bucket, p: [x, y, z] a point of the overlap, n: normal, m: material id, c: colour (number), s: metres }.
// The face with this material and colour at p moves by s along the normal, together with the pieces of the same plane around it. Cells without entries cost nothing.
const NEAR = 2.5,
  PLANE = 0.004;
/** m: { pos, idx, ni, col, mat } (positions relative to ox, oz). Returns the number of moved vertices. */
export function moveFace(m, w, ox, oz) {
  const P = m.pos,
    I = m.idx,
    [nx, ny, nz] = w.n,
    px = w.p[0] - ox,
    py = w.p[1],
    pz = w.p[2] - oz,
    V = new Set(),
    hit = [];
  for (let i = 0; i < m.ni; i += 3) {
    const a = I[i],
      k = a * 4;
    if (((m.col[k] << 16) | (m.col[k + 1] << 8) | m.col[k + 2]) !== w.c || m.mat[k] !== w.m) continue;
    const b = I[i + 1],
      c = I[i + 2];
    let out = false;
    for (let j = 0; j < 3 && !out; j++) {
      const p = j ? (j > 1 ? pz : py) : px,
        u = P[a * 3 + j],
        v = P[b * 3 + j],
        q = P[c * 3 + j];
      out = Math.min(u, v, q) > p + NEAR || Math.max(u, v, q) < p - NEAR;
    }
    if (out) continue;
    const x0 = P[a * 3],
      y0 = P[a * 3 + 1],
      z0 = P[a * 3 + 2],
      x1 = P[b * 3] - x0,
      y1 = P[b * 3 + 1] - y0,
      z1 = P[b * 3 + 2] - z0,
      x2 = P[c * 3] - x0,
      y2 = P[c * 3 + 1] - y0,
      z2 = P[c * 3 + 2] - z0,
      ux = y1 * z2 - z1 * y2,
      uy = z1 * x2 - x1 * z2,
      uz = x1 * y2 - y1 * x2,
      l = Math.hypot(ux, uy, uz);
    if (l < 1e-6 || (ux * nx + uy * ny + uz * nz) / l < 0.999) continue;
    const e = (ux * (px - x0) + uy * (py - y0) + uz * (pz - z0)) / l;
    if (Math.abs(e) > PLANE + 0.008) continue;
    hit.push([a, b, c, e]);
  }
  // several planes with the same look: the one that comes nearest to the measured point
  let best = Infinity;
  for (const h of hit) if (Math.abs(h[3]) < Math.abs(best)) best = h[3];
  for (const h of hit) if (Math.abs(h[3] - best) < PLANE) for (let j = 0; j < 3; j++) V.add(h[j]);
  for (const v of V) {
    P[v * 3] += nx * w.s;
    P[v * 3 + 1] += ny * w.s;
    P[v * 3 + 2] += nz * w.s;
  }
  return V.size;
}
/** Called after the last layer that draws works (night.js). */
export function shims(t, lod, out) {
  for (const w of t.meta.shims || [])
    if (w.l === lod) {
      const mb = out.m.get(w.b);
      if (mb?.ni) moveFace({ pos: mb.pos, idx: mb.idx, ni: mb.ni, col: mb.col, mat: mb.mat4 }, w, t.ox, t.oz);
    }
}
