// Compact extras of stage 74. Pieces of at most 80 m with coordinates in whole centimetres relative to the piece.
import { bbox, clipHalf, area } from '../../core/geo.js';
const cm = (v) => Math.round(v * 100);
/** wfront: { x, z, t: type, s: style, r: railing, q: seed, o: arc position, u: 1 below a bridge, g: openings of the railing in decimetres from the first station, n: stretches under low decks and beside columns, nothing stands there, a / b: 1 = the run ends here, zo: zone, p }.
 *  p per station: dx, dz, direction inland (1/1000 rad), level, foot, top, width, terrain at the back (walls); dx, dz, direction, level (natural banks);
 *  e per station: end of the ground behind the wall, height there, 1 = port apron, level for 15 m from the edge (only where the wall has such ground);
 *  dx, dz, direction, top, terrain left, terrain right (D: path on a dike). */
export function packRuns(W, crowns) {
  const out = [],
    cut = (P, n, put) => {
      for (let i = 0; i < P.length - 1;) {
        let j = i + 1;
        while (j < P.length - 1 && P[j + 1].s - P[i].s < n) j++;
        put(P.slice(i, j + 1), i === 0 ? 1 : 0, j === P.length - 1 ? 1 : 0);
        i = j;
      }
    };
  const put = (o, P, f, a, b, gaps, bare) => {
    const m = P[P.length >> 1],
      c = P.length > 2 ? m : { x: (P[0].x + P[1].x) / 2, z: (P[0].z + P[1].z) / 2 },
      x = Math.round(c.x * 10) / 10,
      z = Math.round(c.z * 10) / 10,
      p = [];
    for (const q of P) p.push(cm(q.x - x), cm(q.z - z), Math.round(Math.atan2(q.nz, q.nx) * 1000), ...f(q));
    const r = { x, z, ...o, o: Math.round(P[0].s * 100) / 100 };
    if (a) r.a = 1;
    if (b) r.b = 1;
    if (gaps) {
      const s0 = P[0].s,
        s1 = P[P.length - 1].s,
        g = gaps
          .filter((v) => v[1] > s0 + 0.1 && v[0] < s1 - 0.1)
          .flatMap((v) => [Math.round((Math.max(v[0], s0) - s0) * 10), Math.round((Math.min(v[1], s1) - s0) * 10)]);
      if (g.length) r.g = g;
    }
    if (bare?.length) {
      const s0 = P[0].s,
        s1 = P[P.length - 1].s,
        g = bare
          .filter((v) => v[1] > s0 && v[0] < s1)
          .flatMap((v) => [Math.round((Math.max(v[0], s0) - s0) * 10), Math.round((Math.min(v[1], s1) - s0) * 10)]);
      if (g.length) r.n = g;
    }
    r.p = p;
    if (o.t !== 'D' && P.some((q) => q.E > q.B + 0.01)) {
      r.e = P.flatMap((q) => [cm(q.E), cm(q.ye), q.port ? 1 : 0]);
    }
    out.push(r);
  };
  for (const r of W.runs)
    cut(r.P, 80, (P, a, b) =>
      put(
        { t: r.ty, s: r.style, r: r.rail, q: r.seed % 9973, zo: r.zo, ...(r.st ? { u: 1 } : {}) },
        P,
        (q) => [
          cm(q.lv),
          cm(q.foot),
          cm(q.y),
          cm(q.B),
          q.hit && q.tb < q.y ? Math.max(cm(q.tb), cm(q.y) - 60) : cm(q.tb),
        ],
        a,
        b,
        r.gaps,
        r.bare,
      ),
    );
  for (const r of W.soft)
    if (r.P.length > 1) cut(r.P, 80, (P) => put({ t: r.ty, q: (r.P[0].s | 0) % 9973 }, P, (q) => [cm(q.lv)], 0, 0));
  for (const P of crowns)
    cut(P, 80, (Q, a, b) => put({ t: 'D', q: (P[0].x | 0) & 1023 }, Q, (q) => [cm(q.y), cm(q.yl), cm(q.yr)], a, b));
  return out;
}
/** One record per tile the opening touches (10 m around it included), src names the writer. */
export function packHoles(L) {
  const out = [];
  for (const q of L) {
    const b = bbox(q),
      poly = q.map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]),
      t = (v) => Math.floor((v + 24000) / 500);
    for (let j = t(b.z0 - 10); j <= t(b.z1 + 10); j++)
      for (let i = t(b.x0 - 10); i <= t(b.x1 + 10); i++)
        if (i >= 0 && j >= 0 && i < 96 && j < 96)
          out.push({ x: i * 500 - 23750, z: j * 500 - 23750, src: 'water', poly });
  }
  return out;
}
/** Areas laid on the terrain, cut along the 250 m cells: { x, z, k: kind, p: [dx, dz, ...] }, x, z = middle of the cell. */
export function packDrapes(L) {
  const out = [];
  for (const { k, poly, q } of L) {
    const b = bbox(poly),
      c = (v) => Math.floor((v + 24000) / 250);
    for (let j = c(b.z0); j <= c(b.z1); j++)
      for (let i = c(b.x0); i <= c(b.x1); i++) {
        if (i < 0 || j < 0 || i > 191 || j > 191) continue;
        const x0 = i * 250 - 24000,
          z0 = j * 250 - 24000;
        let p = poly;
        p = clipHalf(p, x0, z0, 1, 0);
        if (p.length > 2) p = clipHalf(p, x0 + 250, z0, -1, 0);
        if (p.length > 2) p = clipHalf(p, x0, z0, 0, 1);
        if (p.length > 2) p = clipHalf(p, x0, z0 + 250, 0, -1);
        if (p.length < 3 || area(p) < 0.4) continue;
        const r = { x: x0 + 125, z: z0 + 125, k, p: p.flatMap((v) => [cm(v[0] - x0 - 125), cm(v[1] - z0 - 125)]) };
        if (q) r.q = q;
        out.push(r);
      }
  }
  return out;
}
